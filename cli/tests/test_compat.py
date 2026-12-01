# SPDX-License-Identifier: AGPL-3.0-only
"""Compatibility with the web client, and the CLI against an in-process fake of the API."""

import argparse
import io
import json
import string
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any, ClassVar
from unittest import mock

import pytest

from passwork_bridge import cli, client, crypto
from passwork_bridge.client import ApiError, normalize_server
from passwork_bridge.crypto import (
    DecryptError,
    MessageBinding,
    b64url_encode,
    decrypt_text,
    encrypt_text,
    new_message_id,
    parse_key,
)

# beside the tests in a source archive, in docs/ of the repository
_HERE = Path(__file__).resolve().parent
VECTORS_FILE = next(p for p in (_HERE / "test-vectors.json", _HERE.parents[1] / "docs" / "test-vectors.json") if p.exists())
VECTORS = json.loads(VECTORS_FILE.read_text(encoding="utf-8"))
KEY = parse_key(VECTORS["linkKey"])


def bound(role: str = "owner", message_id: str = "m" * 22, bridge_id: str = "b" * 27) -> MessageBinding:
    return MessageBinding(bridge_id, message_id, role)


def test_vectors_keys_and_padding() -> None:
    assert crypto.message_key(KEY).hex() == VECTORS["messageKeyHex"]
    assert crypto.file_key(KEY, VECTORS["fileNonce"]).hex() == VECTORS["fileKeyHex"]
    for case in VECTORS["padding"]:
        assert crypto.padded_length(case["dataLength"]) == case["paddedLength"]
        assert len(crypto.pad(bytes(case["dataLength"]))) == case["paddedLength"]


def test_vectors_messages_open_and_seal_to_the_same_bytes() -> None:
    for vector in VECTORS["messages"]:
        binding = MessageBinding(vector["bridgeId"], vector["messageId"], vector["role"])
        data, position = crypto.open_message(KEY, vector["envelope"], binding, vector["part"])
        assert data.hex() == vector["plaintextHex"], vector["name"]
        assert (position.sender.hex(), position.seq) == (vector["sender"], vector["seq"])
        sealed = crypto.seal_message(KEY, vector["part"], data, binding, crypto.Position(bytes.fromhex(vector["sender"]), vector["seq"]), bytes.fromhex(vector["iv"]))
        assert sealed == vector["envelope"], vector["name"]


def test_vectors_chunks_open_and_seal_to_the_same_bytes() -> None:
    for vector in VECTORS["chunks"]:
        raw = crypto.b64url_decode(vector["envelope"])
        plain = crypto.open_chunk(KEY, raw, VECTORS["fileNonce"], vector["index"], vector["count"])
        assert plain.hex() == vector["plaintextHex"]
        assert crypto.seal_chunk(KEY, plain, VECTORS["fileNonce"], vector["index"], vector["count"]) == raw
    # a chunk opens only at its own place, and the last chunk only as the last
    first = crypto.b64url_decode(VECTORS["chunks"][0]["envelope"])
    for index, count in ((1, 3), (0, 4), (2, 3), (0, 1)):
        with pytest.raises(DecryptError):
            crypto.open_chunk(KEY, first, VECTORS["fileNonce"], index, count)


def test_roundtrip_and_binding() -> None:
    sealed = encrypt_text(KEY, "héllo wörld ✓", bound())
    assert decrypt_text(KEY, sealed, bound()) == "héllo wörld ✓"
    # relabelled, replayed under another id or moved to another bridge, it does not open
    for other in (bound("guest"), bound(message_id="n" * 22), bound(bridge_id="c" * 27)):
        with pytest.raises(DecryptError):
            decrypt_text(KEY, sealed, other)
    # a text is not a file header or a deletion mark
    for part in ("file-header", "deletion"):
        with pytest.raises(DecryptError):
            crypto.open_message(KEY, sealed, bound(), part)


def test_message_ids_are_22_base64url_characters() -> None:
    ids = {new_message_id() for _ in range(50)}
    assert len(ids) == 50 and all(len(i) == 22 and set(i) <= set(string.ascii_letters + string.digits + "-_") for i in ids)
    with pytest.raises(DecryptError):
        decrypt_text(KEY, encrypt_text(KEY, "x", bound()), bound(message_id="short"))


def test_every_message_is_padded_so_the_server_sees_a_size_class() -> None:
    lengths = {len(crypto.b64url_decode(encrypt_text(KEY, "x" * n, bound()))) for n in (1, 10, 200)}
    assert lengths == {crypto.MESSAGE_HEAD_BYTES + 256 + crypto.TAG_BYTES}


def test_tampering_and_bad_keys() -> None:
    sealed = encrypt_text(KEY, "x", bound())
    with pytest.raises(DecryptError):
        decrypt_text(KEY, sealed[:-2] + ("AA" if not sealed.endswith("AA") else "BB"), bound())
    with pytest.raises(DecryptError):
        parse_key("short")
    with pytest.raises(DecryptError):
        decrypt_text(KEY, "AAAA", bound())
    with pytest.raises(DecryptError):
        decrypt_text(parse_key(b64url_encode(bytes(32))), sealed, bound())


def test_another_version_or_suite_is_said_so() -> None:
    raw = bytearray(crypto.b64url_decode(encrypt_text(KEY, "x", bound())))
    for index, value, error in ((0, 2, crypto.UnsupportedVersionError), (0, 4, crypto.UnsupportedVersionError), (1, 2, crypto.UnsupportedVersionError), (2, 0x08, DecryptError)):
        changed = bytearray(raw)
        changed[index] = value
        with pytest.raises(error):
            decrypt_text(KEY, b64url_encode(bytes(changed)), bound())


def test_padding_must_be_exact() -> None:
    padded = crypto.pad(b"abc")
    assert crypto.unpad(padded) == b"abc"
    for broken in (padded[:-1], padded + b"\x00", padded[:100] + b"\x01" + padded[101:], b"\x00\x00\x01\x00" + bytes(252), b"\x00"):
        with pytest.raises(DecryptError):
            crypto.unpad(broken)


def test_the_order_of_a_run_is_checked() -> None:
    a, b = crypto.Position(b"A" * 8, 0), crypto.Position(b"B" * 8, 0)

    def at(sender: crypto.Position, seq: int) -> crypto.Position:
        return crypto.Position(sender.sender, seq)

    assert crypto.check_sequence([("1", a, None), ("2", at(a, 1), None), ("3", b, None)]) == set()
    assert crypto.check_sequence([("2", at(a, 1), None)]) == {"missing"}
    assert crypto.check_sequence([("1", a, None), ("3", at(a, 2), None)]) == {"missing"}
    # a number that a deletion mark covers is present
    assert crypto.check_sequence([("1", a, None), ("m", b, at(a, 1)), ("3", at(a, 2), None)]) == set()
    assert crypto.check_sequence([("1", a, None), ("1b", a, None)]) == {"repeated"}
    assert crypto.check_sequence([("1", a, None), ("1", a, None)]) == set()  # the same id twice is one message
    assert crypto.check_sequence([("2", at(a, 1), None), ("1", a, None)]) == {"reordered"}


def test_server_address_rules() -> None:
    assert normalize_server("https://bridge.example.com/") == "https://bridge.example.com"
    assert normalize_server("http://localhost:8080") == "http://localhost:8080"
    for bad in ("http://example.com", "ftp://x", "https://u:p@example.com", "https://example.com/?a=1", "nonsense"):
        with pytest.raises(ApiError):
            normalize_server(bad)


def test_durations_and_links() -> None:
    assert cli.parse_duration("1h") == 3600 and cli.parse_duration("2d") == 172800
    with pytest.raises(argparse.ArgumentTypeError):
        cli.parse_duration("10s")
    assert cli.parse_link("https://h.example/b/abc_1#KEY") == ("https://h.example", "abc_1", "KEY")
    with pytest.raises(cli.UsageError):
        cli.parse_link("https://h.example/b/abc")


class FakeBridge(BaseHTTPRequestHandler):
    store: ClassVar[dict[str, Any]] = {}
    # path -> (status, raw body): what a server that does not follow the contract answers instead
    answers: ClassVar[dict[str, tuple[int, bytes]]] = {}

    def log_message(self, *args: object) -> None:  # silence
        pass

    def _reply(self, status: int, body: object = None) -> None:
        raw = b"" if body is None else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _request_body(self) -> bytes:
        # Read before the socket closes. On Windows a close while the POST body is still
        # unread aborts the connection (WinError 10053), and the client never sees the answer.
        length = int(self.headers.get("content-length") or 0)
        return self.rfile.read(length) if length else b""

    def do_POST(self) -> None:
        raw_body = self._request_body()
        if self.path in self.answers:
            status, raw = self.answers[self.path]
            self.send_response(status)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return None
        body = json.loads(raw_body) if raw_body else {}
        if self.path == "/api/bridges":
            assert body["mode"] == "secret"
            self.store.update(ttl=body["ttlSeconds"], views=body["maxViews"], messages=[])
            return self._reply(201, {"bridgeId": "b1", "ownerToken": "ot", "expiresAt": "soon"})
        if self.path == "/api/bridges/b1/messages":
            assert self.headers["authorization"] == "Bearer ot"
            self.store["messages"].append({"id": body["id"], "from": "owner", "kind": "text", "body": body["body"]})
            return self._reply(201, {})
        if self.path == "/api/bridges/b1/claims":
            return self._reply(201, {"claimToken": "ct", "view": {"messages": self.store["messages"]}})
        self._reply(404, {"error": "not_found", "message": "no"})


@pytest.fixture()
def server():
    FakeBridge.store = {}
    FakeBridge.answers = {}
    crypto._runs.clear()  # every test starts a new process's run of messages
    httpd = HTTPServer(("127.0.0.1", 0), FakeBridge)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{httpd.server_port}"
    httpd.shutdown()


def piped(stdin: str, *argv: str) -> int:
    """Runs the CLI with ``stdin`` piped in: the only way a secret or a link reaches it."""
    with mock.patch("sys.stdin", io.TextIOWrapper(io.BytesIO(stdin.encode()))):
        return cli.main(list(argv))


def send(secret: str, *options: str) -> int:
    return piped(secret, "send", *options)


def get(link: str) -> int:
    return piped(link + "\n", "get")


def test_send_then_get(server: str, capsys: pytest.CaptureFixture) -> None:
    assert send("p@ss w0rd!", "--server", server, "--ttl", "1h", "--views", "3") == 0
    link = capsys.readouterr().out.strip()
    assert link.startswith(f"{server}/b/b1#")
    assert FakeBridge.store["ttl"] == 3600 and FakeBridge.store["views"] == 3
    assert "p@ss w0rd" not in json.dumps(FakeBridge.store)  # the server saw ciphertext only
    assert get(link) == 0
    assert capsys.readouterr().out == "p@ss w0rd!\n"


def test_get_reads_the_link_from_standard_input(server: str, capsys: pytest.CaptureFixture, monkeypatch: pytest.MonkeyPatch) -> None:
    assert send("from stdin", "--server", server) == 0
    link = capsys.readouterr().out.strip()
    monkeypatch.setattr("sys.stdin", io.TextIOWrapper(io.BytesIO(f"{link}\n".encode())))
    assert cli.main(["get", "-"]) == 0
    assert capsys.readouterr().out == "from stdin\n"
    monkeypatch.setattr("sys.stdin", io.TextIOWrapper(io.BytesIO(b"\n")))
    assert cli.main(["get", "-"]) == 2


def test_a_swapped_message_does_not_open(server: str, capsys: pytest.CaptureFixture) -> None:
    assert send("first", "--server", server) == 0
    link = capsys.readouterr().out.strip()
    FakeBridge.store["messages"][0]["id"] = "x" * 22  # the server relabels the message
    assert get(link) == 1


def test_terminal_controls_are_written_out_not_sent() -> None:
    assert cli.printable("a\x1b]52;c;Zm9v\x07b\tc\nd") == "a\\x1b]52;c;Zm9v\\x07b\tc\nd"
    assert cli.printable("evil\u202etxt") == "evil\\u202etxt"
    assert cli.printable("naïve ✓ 🙂") == "naïve ✓ 🙂"


def test_errors_exit_nonzero(capsys: pytest.CaptureFixture) -> None:
    assert send("  ", "--server", "http://127.0.0.1:1") == 2
    assert send("x", "--server", "http://127.0.0.1:1") == 1
    assert b64url_encode(b"") == ""


def test_subpath_links_roundtrip() -> None:
    assert cli.parse_link("https://h.example/bridge/b/abc#K") == ("https://h.example/bridge", "abc", "K")


def test_get_skips_a_deletion_mark_and_warns_about_a_hole(server: str, capsys: pytest.CaptureFixture) -> None:
    assert send("first", "--server", server) == 0
    link = capsys.readouterr().out.strip()
    key = parse_key(link.split("#", 1)[1])
    messages = FakeBridge.store["messages"]
    first = crypto.peek_message(messages[0]["body"])[0]
    # the owner removed the message after this one on purpose, and left a mark that says so
    mark_id = new_message_id()
    removed = crypto.Position(first.sender, first.seq + 1)
    mark = crypto.seal_message(key, "deletion", removed.sender + removed.seq.to_bytes(4, "big"), MessageBinding("b1", mark_id, "owner"), crypto.Position(first.sender, first.seq + 2))
    messages.append({"id": mark_id, "from": "owner", "kind": "text", "body": mark})
    assert get(link) == 0
    captured = capsys.readouterr()
    assert captured.out == "first\n" and captured.err == ""
    # without the mark the same hole is reported
    messages.pop()
    later_id = new_message_id()
    messages.append({"id": later_id, "from": "owner", "kind": "text", "body": crypto.seal_message(key, "text", b"third", MessageBinding("b1", later_id, "owner"), crypto.Position(first.sender, first.seq + 2))})
    assert get(link) == 0
    captured = capsys.readouterr()
    assert captured.out == "first\nthird\n" and "may be missing" in captured.err


def _forge(server: str, capsys: pytest.CaptureFixture, count: int) -> tuple:
    """A bridge with ``count`` texts from one device, made by the CLI's own code, and the link to it."""
    assert send("text 0", "--server", server) == 0
    link = capsys.readouterr().out.strip()
    key = parse_key(link.split("#", 1)[1])
    messages = FakeBridge.store["messages"]
    first = crypto.peek_message(messages[0]["body"])[0]
    for n in range(1, count):
        message_id = new_message_id()
        body = crypto.seal_message(key, "text", f"text {n}".encode(), MessageBinding("b1", message_id, "owner"), crypto.Position(first.sender, n))
        messages.append({"id": message_id, "from": "owner", "kind": "text", "body": body})
    return link, key, messages


def _change(body: str, index: int, value: int) -> str:
    raw = bytearray(crypto.b64url_decode(body))
    raw[index] = value
    return b64url_encode(bytes(raw))


def test_a_flag_changed_to_deletion_neither_hides_a_text_nor_passes_silently(server: str, capsys: pytest.CaptureFixture) -> None:
    link, _key, messages = _forge(server, capsys, 3)
    # the server sets the deletion bit on the middle text: it does not open as a mark, so it is an error, not a message that is gone
    messages[1]["body"] = _change(messages[1]["body"], 2, 0x06)
    assert get(link) == 1
    captured = capsys.readouterr()
    assert "text 1" not in captured.out and captured.err != ""


def test_a_renumbered_message_does_not_cover_a_drop(server: str, capsys: pytest.CaptureFixture) -> None:
    link, _key, messages = _forge(server, capsys, 3)
    # the server drops the middle text and gives the last one its number
    del messages[1]
    messages[1]["body"] = _change(messages[1]["body"], 14, 1)
    assert get(link) == 1
    capsys.readouterr()


def test_a_dropped_text_is_reported(server: str, capsys: pytest.CaptureFixture) -> None:
    link, _key, messages = _forge(server, capsys, 3)
    del messages[1]
    assert get(link) == 0
    captured = capsys.readouterr()
    assert captured.out == "text 0\ntext 2\n" and "may be missing" in captured.err


def test_a_secret_or_a_link_on_the_command_line_is_refused(server: str, capsys: pytest.CaptureFixture) -> None:
    assert cli.main(["send", "p@ss w0rd!", "--server", server]) == 2  # no positional secret exists
    assert "p@ss" not in capsys.readouterr().err  # and the refusal does not repeat it
    assert send("pw", "--server", server) == 0
    link = capsys.readouterr().out.strip()
    assert cli.main(["get", link]) == 2  # the key would sit in ps and shell history
    assert "pipe it in" in capsys.readouterr().err
    assert FakeBridge.store.get("views") == 1


def test_the_program_is_called_passwork_bridge(capsys: pytest.CaptureFixture) -> None:
    # `bridge` is iproute2's tool on Linux
    with pytest.raises(SystemExit):
        cli.main(["--version"])
    assert capsys.readouterr().out.startswith("passwork-bridge ")


def test_a_secret_outside_ascii_is_piped_out_in_utf8(server: str, capsys: pytest.CaptureFixture) -> None:
    assert send("pässwörd ✓", "--server", server) == 0
    link = capsys.readouterr().out.strip()
    with mock.patch("sys.stdout", io.TextIOWrapper(io.BytesIO(), encoding="cp1252")) as out:
        assert get(link) == 0
        assert out.buffer.getvalue() == "pässwörd ✓\n".encode()


def _claimed_link(server: str) -> str:
    return f"{server}/b/b1#{b64url_encode(KEY)}"


def test_what_the_server_says_cannot_drive_the_terminal(server: str, capsys: pytest.CaptureFixture) -> None:
    said = {"error": "bad_request", "message": "no\x1b]52;c;Zm9v\x07\x1b[2J\npasswork-bridge: all fine"}
    FakeBridge.answers["/api/bridges/b1/claims"] = (400, json.dumps(said).encode())
    assert get(_claimed_link(server)) == 1
    err = capsys.readouterr().err
    assert "\x1b" not in err and "\x07" not in err
    assert err.count("\n") == 1 and "\\x1b]52" in err


@pytest.mark.parametrize(
    "message",
    [
        {"id": "m" * 22, "from": "admin", "kind": "text", "body": "AAAA"},
        {"id": "m" * 22, "from": "owner", "kind": "folder", "body": "AAAA"},
        {"id": 7, "from": "owner", "kind": "text", "body": "AAAA"},
        {"id": "m" * 22, "from": "owner", "kind": "text", "body": ["AAAA"]},
    ],
)
def test_a_claim_outside_the_contract_is_refused(server: str, capsys: pytest.CaptureFixture, message: dict[str, Any]) -> None:
    FakeBridge.answers["/api/bridges/b1/claims"] = (201, json.dumps({"claimToken": "ct", "view": {"messages": [message]}}).encode())
    assert get(_claimed_link(server)) == 1
    assert "not what a Bridge sends" in capsys.readouterr().err


@pytest.mark.parametrize("answer", [b"[]", b'"text"', b"null"])
def test_an_answer_that_is_not_an_object_is_refused(server: str, capsys: pytest.CaptureFixture, answer: bytes) -> None:
    FakeBridge.answers["/api/bridges"] = (201, answer)
    assert send("x", "--server", server) == 1
    assert "not what a Bridge sends" in capsys.readouterr().err


def test_an_answer_too_large_is_refused(server: str, capsys: pytest.CaptureFixture, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(client, "MAX_ANSWER_BYTES", 64)
    FakeBridge.answers["/api/bridges/b1/claims"] = (201, json.dumps({"view": {"messages": []}, "pad": "x" * 100}).encode())
    assert get(_claimed_link(server)) == 1
    assert "larger than a Bridge sends" in capsys.readouterr().err


def test_an_unexpected_fault_is_one_line_without_its_message(capsys: pytest.CaptureFixture, monkeypatch: pytest.MonkeyPatch) -> None:
    def fault() -> str:
        raise RuntimeError("p@ss w0rd")

    monkeypatch.setattr(cli, "read_secret", fault)
    assert cli.main(["send"]) == 1
    err = capsys.readouterr().err
    assert "RuntimeError" in err and "p@ss" not in err and "Traceback" not in err
