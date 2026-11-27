# SPDX-License-Identifier: AGPL-3.0-only
"""Bridge's zero-knowledge primitives, version 3 of the format (docs/format.md), byte-compatible with ``web/src/crypto/``.

The 32-byte link key never encrypts: an AES-256-GCM key for messages is derived from it with HKDF-SHA-256, and one more
for the chunks of each file. A message is padded to a size class, sealed in an envelope
``version ‖ suite ‖ flags ‖ sender ‖ seq ‖ iv ‖ ciphertext ‖ tag`` and bound, through additional data with length-prefixed
fields, to its bridge, its own id, the side that wrote it, its kind and its place in its writer's run, so a relay that
replays it under another id, moves it to another bridge or relabels its side gets nothing out of it.
"""

import base64
import binascii
import os
import secrets
import struct
from collections.abc import Iterable
from dataclasses import dataclass

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

VERSION = 3
SUITE_AES_GCM = 1
FLAG_LAST_CHUNK = 0x01
FLAG_PADDED = 0x02
FLAG_DELETION = 0x04
FLAGS_KNOWN = FLAG_LAST_CHUNK | FLAG_PADDED | FLAG_DELETION

IV_BYTES = 12
TAG_BYTES = 16
KEY_BYTES = 32
SENDER_BYTES = 8
SEQ_BYTES = 4
HEAD_BYTES = 3
MESSAGE_HEAD_BYTES = HEAD_BYTES + SENDER_BYTES + SEQ_BYTES + IV_BYTES
CHUNK_OVERHEAD = HEAD_BYTES + TAG_BYTES

PAD_BUCKETS = (256, 1024, 4096)
MESSAGE_KEY_INFO = b"passwork-bridge/v3/key/message"
FILE_KEY_INFO = b"passwork-bridge/v3/key/file"
MESSAGE_LABEL = b"passwork-bridge/message"
FILE_CHUNK_LABEL = b"passwork-bridge/file"

ROLES = {"owner": 1, "guest": 2}
PARTS = {"text": 1, "file-header": 2, "deletion": 3}
_ALPHABET = set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_")


class DecryptError(Exception):
    """The ciphertext or the key in the link is not valid."""


class UnsupportedVersionError(DecryptError):
    """It was made by another version or suite of Bridge: a different client, not a wrong key."""


def b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def b64url_decode(text: str) -> bytes:
    try:
        text.encode("ascii")
        raw = base64.b64decode(
            text.replace("-", "+").replace("_", "/") + "=" * (-len(text) % 4),
            validate=True,
        )
    except (UnicodeEncodeError, binascii.Error) as error:
        raise DecryptError("Invalid base64url encoding.") from error
    if b64url_encode(raw) != text:
        raise DecryptError("Invalid base64url encoding.")
    return raw


def generate_key() -> bytes:
    return secrets.token_bytes(KEY_BYTES)


def parse_key(encoded: str) -> bytes:
    try:
        key = b64url_decode(encoded)
    except DecryptError as error:
        raise DecryptError("The link is malformed or the encryption key is missing.") from error
    if len(key) != KEY_BYTES:
        raise DecryptError("The link is malformed or the encryption key is missing.")
    return key


# ------------------------------------------------------------------ subkeys


def _hkdf(link_key: bytes, info: bytes) -> bytes:
    return HKDF(algorithm=hashes.SHA256(), length=KEY_BYTES, salt=None, info=info).derive(link_key)


def message_key(link_key: bytes) -> bytes:
    return _hkdf(link_key, MESSAGE_KEY_INFO)


def file_key(link_key: bytes, nonce: str) -> bytes:
    return _hkdf(link_key, FILE_KEY_INFO + b"\x00" + nonce.encode("ascii"))


# ------------------------------------------------------------------ padding


def _padme(n: int) -> int:
    exponent = n.bit_length() - 1
    mantissa_bits = exponent.bit_length()
    zero_bits = exponent - mantissa_bits
    mask = (1 << zero_bits) - 1
    return (n + mask) & ~mask


def padded_length(length: int) -> int:
    needed = 4 + length
    for bucket in PAD_BUCKETS:
        if needed <= bucket:
            return bucket
    return _padme(needed)


def pad(data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + data + bytes(padded_length(len(data)) - 4 - len(data))


def unpad(padded: bytes) -> bytes:
    if len(padded) < 4:
        raise DecryptError("Invalid padding.")
    (length,) = struct.unpack(">I", padded[:4])
    if length > len(padded) - 4 or padded_length(length) != len(padded) or any(padded[4 + length :]):
        raise DecryptError("Invalid padding.")
    return padded[4 : 4 + length]


# --------------------------------------------------------------- the envelope


def _lp(data: bytes) -> bytes:
    if len(data) > 0xFFFF:
        raise DecryptError("A field is too long.")
    return struct.pack(">H", len(data)) + data


@dataclass(frozen=True)
class MessageBinding:
    """What a message's ciphertext is bound to besides the key (docs/format.md §2.1)."""

    bridge_id: str
    message_id: str
    role: str


@dataclass(frozen=True)
class Position:
    """A writing device's random name on a bridge, and the place of a message in its run."""

    sender: bytes
    seq: int


_runs: dict[str, tuple[bytes, int]] = {}


def reserve_position(bridge_id: str) -> Position:
    """The place of the next message this process writes to ``bridge_id``."""
    sender, next_seq = _runs.get(bridge_id, (secrets.token_bytes(SENDER_BYTES), 0))
    _runs[bridge_id] = (sender, next_seq + 1)
    return Position(sender, next_seq)


def new_message_id() -> str:
    """22 base64url characters (128 random bits), chosen by the sender because the ciphertext is bound to it."""
    return secrets.token_urlsafe(16)


def _check_id(message_id: str) -> None:
    if len(message_id) != 22 or not set(message_id) <= _ALPHABET:
        raise DecryptError("Invalid message id.")


def message_flags(part: str) -> int:
    return FLAG_PADDED | FLAG_DELETION if part == "deletion" else FLAG_PADDED


def message_aad(binding: MessageBinding, part: str, flags: int, position: Position) -> bytes:
    _check_id(binding.message_id)
    return (
        MESSAGE_LABEL
        + bytes([0, VERSION, SUITE_AES_GCM, flags])
        + _lp(binding.bridge_id.encode())
        + _lp(binding.message_id.encode())
        + bytes([ROLES[binding.role], PARTS[part]])
        + position.sender
        + struct.pack(">I", position.seq)
    )


def seal_message(
    link_key: bytes,
    part: str,
    data: bytes,
    binding: MessageBinding,
    position: Position | None = None,
    iv: bytes | None = None,
) -> str:
    """A message as base64url. ``iv`` is for the test vectors only: a real caller never passes one."""
    position = position or reserve_position(binding.bridge_id)
    iv = iv or os.urandom(IV_BYTES)
    flags = message_flags(part)
    sealed = AESGCM(message_key(link_key)).encrypt(iv, pad(data), message_aad(binding, part, flags, position))
    head = bytes([VERSION, SUITE_AES_GCM, flags]) + position.sender + struct.pack(">I", position.seq)
    return b64url_encode(head + iv + sealed)


def check_head(data: bytes, minimum: int) -> int:
    if len(data) < HEAD_BYTES:
        raise DecryptError("Invalid ciphertext length: too short.")
    if data[0] != VERSION:
        raise UnsupportedVersionError("This was made with a different version of Bridge, or was altered on the way. Update Bridge and open the link again.")
    if data[1] != SUITE_AES_GCM:
        raise UnsupportedVersionError("This was made with an encryption suite this version of Bridge does not know.")
    if data[2] & ~FLAGS_KNOWN:
        raise DecryptError("Invalid ciphertext: unknown flags.")
    if len(data) < minimum:
        raise DecryptError("Invalid ciphertext length: too short.")
    return data[2]


def open_message(link_key: bytes, encoded: str, binding: MessageBinding, part: str) -> tuple[bytes, Position]:
    data = b64url_decode(encoded)
    flags = check_head(data, MESSAGE_HEAD_BYTES + TAG_BYTES)
    if flags != message_flags(part):
        raise DecryptError("The message could not be decrypted: wrong key or altered data.")
    position = Position(data[3 : 3 + SENDER_BYTES], struct.unpack(">I", data[11:15])[0])
    iv = data[15 : 15 + IV_BYTES]
    try:
        padded = AESGCM(message_key(link_key)).decrypt(iv, data[MESSAGE_HEAD_BYTES:], message_aad(binding, part, flags, position))
    except InvalidTag as error:
        raise DecryptError("The message could not be decrypted: wrong key or altered data.") from error
    return unpad(padded), position


def encrypt_text(key: bytes, text: str, binding: MessageBinding, position: Position | None = None) -> str:
    return seal_message(key, "text", text.encode(), binding, position)


def decrypt_text(key: bytes, encoded: str, binding: MessageBinding) -> str:
    data, _ = open_message(key, encoded, binding, "text")
    try:
        return data.decode()
    except UnicodeDecodeError as error:
        raise DecryptError("Invalid text.") from error


# ------------------------------------------------------------------- chunks


def chunk_iv(index: int, last: bool) -> bytes:
    return bytes(7) + struct.pack(">I", index) + bytes([1 if last else 0])


def chunk_aad(nonce: str, index: int, count: int, flags: int) -> bytes:
    return FILE_CHUNK_LABEL + bytes([0, VERSION, SUITE_AES_GCM, flags]) + _lp(nonce.encode()) + struct.pack(">II", index, count)


def seal_chunk(link_key: bytes, plain: bytes, nonce: str, index: int, count: int) -> bytes:
    last = index == count - 1
    flags = FLAG_LAST_CHUNK if last else 0
    sealed = AESGCM(file_key(link_key, nonce)).encrypt(chunk_iv(index, last), plain, chunk_aad(nonce, index, count, flags))
    return bytes([VERSION, SUITE_AES_GCM, flags]) + sealed


def open_chunk(link_key: bytes, data: bytes, nonce: str, index: int, count: int) -> bytes:
    flags = check_head(data, CHUNK_OVERHEAD)
    last = index == count - 1
    if flags != (FLAG_LAST_CHUNK if last else 0):
        raise DecryptError("The chunk could not be decrypted: wrong key or altered data.")
    try:
        return AESGCM(file_key(link_key, nonce)).decrypt(chunk_iv(index, last), data[HEAD_BYTES:], chunk_aad(nonce, index, count, flags))
    except InvalidTag as error:
        raise DecryptError("The chunk could not be decrypted: wrong key or altered data.") from error


# ------------------------------------------------------- order and deletion


def peek_message(encoded: str) -> tuple[Position, bool]:
    """Who wrote a message envelope, in which place, and whether it is a deletion mark; nothing here is authenticated."""
    data = b64url_decode(encoded)
    flags = check_head(data, MESSAGE_HEAD_BYTES + TAG_BYTES)
    return Position(data[3 : 3 + SENDER_BYTES], struct.unpack(">I", data[11:15])[0]), bool(flags & FLAG_DELETION)


def open_deletion(link_key: bytes, encoded: str, binding: MessageBinding) -> tuple[Position, Position]:
    """The authenticated place of a deletion mark, and the place of the message it removes."""
    data, place = open_message(link_key, encoded, binding, "deletion")
    if len(data) != SENDER_BYTES + SEQ_BYTES:
        raise DecryptError("Invalid deletion mark.")
    return place, Position(data[:SENDER_BYTES], struct.unpack(">I", data[SENDER_BYTES:])[0])


def check_sequence(entries: Iterable[tuple[str, Position, Position | None]]) -> set[str]:
    """``entries`` are (id, place, place it removes if it is a deletion mark) in list order. Returns 'missing', 'repeated'
    and 'reordered' as found: each writing device's numbers must run from 0 without a hole, a repeat or a step backwards,
    and a number a deletion mark covers counts as present."""
    problems: set[str] = set()
    seen_ids: set[str] = set()
    last: dict[bytes, int] = {}
    present: dict[bytes, set[int]] = {}
    for entry_id, place, removes in entries:
        if entry_id in seen_ids:
            continue
        seen_ids.add(entry_id)
        have = present.setdefault(place.sender, set())
        if place.seq in have:
            problems.add("repeated")
        elif place.seq < last.get(place.sender, -1):
            problems.add("reordered")
        have.add(place.seq)
        last[place.sender] = max(last.get(place.sender, -1), place.seq)
        if removes is not None:
            present.setdefault(removes.sender, set()).add(removes.seq)
    for numbers in present.values():
        if numbers and set(range(max(numbers) + 1)) - numbers:
            problems.add("missing")
    return problems
