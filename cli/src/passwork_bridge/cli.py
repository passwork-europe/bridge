# SPDX-License-Identifier: AGPL-3.0-only
"""``passwork-bridge send`` and ``passwork-bridge get``: encrypt on this machine, hand the server ciphertext only."""

import argparse
import getpass
import os
import re
import sys
import unicodedata
import urllib.parse
from collections.abc import Sequence

from . import __version__
from .client import DEFAULT_SERVER, ApiError, Client
from .crypto import (
    ROLES,
    DecryptError,
    MessageBinding,
    b64url_encode,
    check_sequence,
    decrypt_text,
    encrypt_text,
    generate_key,
    new_message_id,
    open_deletion,
    open_message,
    parse_key,
    peek_message,
)

PROG = "passwork-bridge"
ISSUES = "https://github.com/passwork-europe/bridge/issues"
MAX_TEXT_BYTES = 50 * 1024  # what the web client accepts
DURATION = re.compile(r"^(\d+)([smhd]?)$")
UNITS = {"": 1, "s": 1, "m": 60, "h": 3600, "d": 86400}
BRIDGE_PATH = re.compile(r"^(.*)/b/([A-Za-z0-9_-]+)$")
SEALED_FIELD = {"text": "body", "file": "header"}  # docs/api.md, the claim's messages
NOT_A_BRIDGE = "The server's answer is not what a Bridge sends."


class UsageError(Exception):
    pass


def parse_duration(text: str) -> int:
    match = DURATION.match(text.strip().lower())
    if match is None:
        raise argparse.ArgumentTypeError("use a number with s, m, h or d, for example 30m, 1h, 1d")
    seconds = int(match.group(1)) * UNITS[match.group(2)]
    if seconds < 60:
        raise argparse.ArgumentTypeError("at least 1 minute")
    return seconds


def parse_views(text: str) -> int:
    if not text.isdigit() or int(text) < 1:
        raise argparse.ArgumentTypeError("a whole number, 1 or more")
    return int(text)


def parse_link(link: str) -> tuple[str, str, str]:
    """Splits ``https://host/b/<id>#<key>`` into the server, the bridge id and the encoded key."""
    parsed = urllib.parse.urlsplit(link.strip())
    match = BRIDGE_PATH.match(parsed.path)
    if not parsed.scheme or not parsed.netloc or match is None or not parsed.fragment:
        raise UsageError("That is not a Bridge link (https://host/b/<id>#<key>).")
    return f"{parsed.scheme}://{parsed.netloc}{match.group(1)}", match.group(2), parsed.fragment


def read_link(argument: str | None) -> str:
    """The link from standard input. An argument is refused: the link carries the key, and arguments show in shell history and ``ps``."""
    if argument not in (None, "-"):
        raise UsageError(f"Do not put the link on the command line, it carries the key: pipe it in, e.g. echo \"$LINK\" | {PROG} get")
    if argument is None and sys.stdin.isatty():
        line = getpass.getpass("Link: ")
        if not line.strip():
            raise UsageError("No link given.")
        return line
    try:
        line = sys.stdin.buffer.readline().decode("utf-8")
    except UnicodeDecodeError:
        raise UsageError("Standard input is not valid UTF-8.") from None
    if not line.strip():
        raise UsageError("Standard input holds no link.")
    return line


# Characters that can rewrite the terminal or the order of what is read, besides newline and tab: C0 and C1 controls
# (escape sequences, OSC 52 clipboard writes, hidden text) and the bidirectional overrides that make text read backwards.
_BIDI = {*range(0x202A, 0x202F), *range(0x2066, 0x206A)}


def printable(text: str, keep: str = "\n\t") -> str:
    """The text with terminal control characters written out (``\\x1b``), so a secret cannot drive the terminal.

    What the server says goes through it with ``keep=""``: one line, so it cannot pass for a line of this program."""
    out = []
    for char in text:
        if char in keep or (unicodedata.category(char) != "Cc" and ord(char) not in _BIDI):
            out.append(char)
        else:
            out.append(char.encode("unicode_escape").decode("ascii"))
    return "".join(out)


def write_secret(text: str) -> None:
    """A terminal gets the text with its controls written out; a pipe or a file gets it as it is, in UTF-8 whatever the
    locale (a Windows pipe would otherwise use the code page and fail on characters outside it)."""
    if sys.stdout.isatty():
        print(printable(text))
    else:
        sys.stdout.flush()
        sys.stdout.buffer.write(text.encode() + b"\n")
        sys.stdout.buffer.flush()


def read_secret() -> str:
    """The secret from standard input, or hidden typing on a terminal; never from an argument (shell history, ``ps``)."""
    if sys.stdin.isatty():
        text = getpass.getpass("Secret: ")
    else:
        try:
            text = sys.stdin.buffer.read().decode("utf-8")
        except UnicodeDecodeError:
            raise UsageError("Standard input is not valid UTF-8.") from None
        if text.endswith("\n"):
            text = text[:-1]
            if text.endswith("\r"):
                text = text[:-1]
    if not text.strip():
        raise UsageError("The secret is empty.")
    if len(text.encode()) > MAX_TEXT_BYTES:
        raise UsageError(f"The secret is longer than {MAX_TEXT_BYTES // 1024} KB.")
    return text


def send(args: argparse.Namespace) -> int:
    text = read_secret()
    client = Client(args.server)
    key = generate_key()
    created = client.create_bridge(args.ttl, args.views)
    try:
        bridge_id, owner_token, expires_at = created["bridgeId"], created["ownerToken"], created["expiresAt"]
    except (KeyError, TypeError):
        raise ApiError("The server's answer is missing fields.") from None
    if not all(isinstance(field, str) for field in (bridge_id, owner_token, expires_at)):
        raise ApiError(NOT_A_BRIDGE)
    try:
        # the ciphertext is bound to the bridge and the message, so it is made once the bridge exists
        message_id = new_message_id()
        client.post_text(bridge_id, owner_token, message_id, encrypt_text(key, text, MessageBinding(bridge_id, message_id, "owner")))
    except BaseException:
        try:
            client.delete_bridge(bridge_id, owner_token)
        except ApiError:
            pass
        raise
    link = f"{client.server}/b/{urllib.parse.quote(bridge_id, safe='')}#{b64url_encode(key)}"
    print(link)
    if sys.stderr.isatty():
        views = "view" if args.views == 1 else "views"
        print(f"Opens {args.views} {views}, then it is gone. Expires {printable(expires_at, keep='')}.", file=sys.stderr)
    return 0


def get(args: argparse.Namespace) -> int:
    server, bridge_id, encoded_key = parse_link(read_link(args.link))
    key = parse_key(encoded_key)
    client = Client(server)
    try:
        messages = client.claim(bridge_id)["view"]["messages"]  # spends one view; the answer already holds what the bridge holds
        listed = [(m["id"], m["from"], m["kind"], m[SEALED_FIELD[m["kind"]]]) for m in messages]
    except (KeyError, TypeError):
        raise ApiError(NOT_A_BRIDGE) from None
    if not all(isinstance(field, str) for entry in listed for field in entry) or any(role not in ROLES for _, role, _, _ in listed):
        raise ApiError(NOT_A_BRIDGE)
    # docs/format.md §5: every writing device's messages must run from 0 without a hole; a number the owner removed on
    # purpose is covered by a deletion mark, which is not a text. Only what opens counts: the place of a message is the one
    # that was authenticated, and a mark is skipped only once it has opened, so a flag or a number changed on the way leaves
    # a hole (and a text that does not decrypt), not a message that is gone.
    entries = []
    marks = set()
    for message_id, role, kind, envelope in listed:
        binding = MessageBinding(bridge_id, message_id, role)
        try:
            if kind != "text":
                place = open_message(key, envelope, binding, "file-header")[1]
                removes = None
            elif peek_message(envelope)[1]:
                place, removes = open_deletion(key, envelope, binding)
                marks.add(message_id)
            else:
                place = open_message(key, envelope, binding, "text")[1]
                removes = None
        except DecryptError:
            continue
        entries.append((message_id, place, removes))
    if check_sequence(entries):
        print("warning: a message may be missing, repeated or out of order: the server could have removed or moved it.", file=sys.stderr)
    texts = [(i, e) for i, role, kind, e in listed if kind == "text" and role == "owner" and i not in marks]
    if not texts:
        raise UsageError("This bridge holds no text.")
    for message_id, body in texts:
        write_secret(decrypt_text(key, body, MessageBinding(bridge_id, message_id, "owner")))
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog=PROG, description="Share a secret as a one-time, end-to-end encrypted link.")
    parser.add_argument("--version", action="version", version=f"{PROG} {__version__}")
    commands = parser.add_subparsers(dest="command", required=True)

    server_help = f"Bridge server (default: $BRIDGE_SERVER or {DEFAULT_SERVER})"
    sender = commands.add_parser("send", help="encrypt a secret and print its link", description="Encrypts on this machine and prints the link; the key never leaves it except inside the link.")
    sender.add_argument("--ttl", type=parse_duration, default=86400, metavar="TIME", help="lifetime, such as 30m, 1h, 1d (default 1d; the server caps it)")
    sender.add_argument("--views", type=parse_views, default=1, metavar="N", help="how many times it can be opened (default 1)")
    sender.add_argument("--server", default=os.environ.get("BRIDGE_SERVER", DEFAULT_SERVER), help=server_help)
    sender.set_defaults(run=send)

    reader = commands.add_parser("get", help="open a link and print the secret (spends one view)")
    reader.add_argument("link", nargs="?", help=argparse.SUPPRESS)  # only "-" is accepted: the link carries the key and is read from standard input
    reader.set_defaults(run=get)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args, stray = build_parser().parse_known_args(argv)
    if stray:
        # Said without the value: it may be a secret, and argparse would print it.
        print(f"{PROG}: the secret and the link are read from standard input, never from the command line (see `{PROG} --help`).", file=sys.stderr)
        return 2
    try:
        return int(args.run(args))
    except (UsageError, ApiError, DecryptError) as error:
        # an ApiError may carry the server's own words
        print(f"{PROG}: {printable(str(error), keep='')}", file=sys.stderr)
        return 2 if isinstance(error, UsageError) else 1
    except KeyboardInterrupt:
        return 130
    except Exception as error:
        # The message is left out: it may quote the server's answer or a piece of the secret.
        print(f"{PROG}: unexpected {type(error).__name__}; please report it at {ISSUES}", file=sys.stderr)
        return 1
