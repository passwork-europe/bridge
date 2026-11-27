# SPDX-License-Identifier: AGPL-3.0-only
"""A minimal client for the Bridge HTTP API (docs/api.md); standard library only."""

import json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from . import __version__

DEFAULT_SERVER = "https://bridge.passwork.pro"
TIMEOUT_SECONDS = 30
LOOPBACK = {"localhost", "127.0.0.1", "::1"}
# A claim holds at most 1000 messages of at most 256 KiB each (the server's defaults), as base64url in JSON.
MAX_ANSWER_BYTES = 300 * 1024 * 1024
MAX_ERROR_BYTES = 64 * 1024


class ApiError(Exception):
    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


def normalize_server(server: str) -> str:
    """Accepts https URLs, and http only for loopback (a secret never leaves in clear text)."""
    parsed = urllib.parse.urlsplit(server.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ApiError(f"Not a server address: {server!r}.")
    if parsed.scheme == "http" and parsed.hostname not in LOOPBACK:
        raise ApiError("Refusing to talk to a server over plain http; use https.")
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ApiError("The server address must not carry credentials, a query or a fragment.")
    return f"{parsed.scheme}://{parsed.netloc}{parsed.path.rstrip('/')}"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args: Any, **kwargs: Any) -> None:
        return None


_opener = urllib.request.build_opener(_NoRedirect)


class Client:
    def __init__(self, server: str = DEFAULT_SERVER) -> None:
        self.server = normalize_server(server)

    def _call(self, method: str, path: str, body: dict[str, Any] | None = None, token: str | None = None) -> Any:
        headers = {"user-agent": f"passwork-bridge-cli/{__version__}", "accept": "application/json"}
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["content-type"] = "application/json"
        if token is not None:
            headers["authorization"] = f"Bearer {token}"
        request = urllib.request.Request(f"{self.server}/api{path}", data=data, headers=headers, method=method)
        try:
            with _opener.open(request, timeout=TIMEOUT_SECONDS) as response:
                raw = response.read(MAX_ANSWER_BYTES + 1)
        except urllib.error.HTTPError as error:
            raise ApiError(_message(error), error.code) from None
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            raise ApiError(f"Could not reach {self.server}: {getattr(error, 'reason', error)}") from None
        if len(raw) > MAX_ANSWER_BYTES:
            raise ApiError("The server's answer is larger than a Bridge sends.")
        try:
            return json.loads(raw) if raw else None
        except ValueError:
            raise ApiError("The server sent an answer that is not valid JSON.") from None

    def create_bridge(self, ttl_seconds: int, max_views: int) -> dict[str, Any]:
        return _object(self._call("POST", "/bridges", {"ttlSeconds": ttl_seconds, "maxViews": max_views, "mode": "secret"}))

    def post_text(self, bridge_id: str, owner_token: str, message_id: str, ciphertext: str) -> Any:
        path = f"/bridges/{urllib.parse.quote(bridge_id, safe='')}/messages"
        return self._call("POST", path, {"id": message_id, "kind": "text", "body": ciphertext}, owner_token)

    def delete_bridge(self, bridge_id: str, owner_token: str) -> None:
        self._call("DELETE", f"/bridges/{urllib.parse.quote(bridge_id, safe='')}", token=owner_token)

    def claim(self, bridge_id: str) -> dict[str, Any]:
        return _object(self._call("POST", f"/bridges/{urllib.parse.quote(bridge_id, safe='')}/claims"))


def _object(answer: Any) -> dict[str, Any]:
    if not isinstance(answer, dict):
        raise ApiError("The server's answer is not what a Bridge sends.")
    return answer


def _message(error: urllib.error.HTTPError) -> str:
    try:
        body = json.loads(error.read(MAX_ERROR_BYTES))
        if isinstance(body, dict) and isinstance(body.get("message"), str):
            return f"{body['message']} (HTTP {error.code})"
    except ValueError:
        pass
    return f"The server answered HTTP {error.code}."
