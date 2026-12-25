# passwork-bridge

[![PyPI](https://img.shields.io/pypi/v/passwork-bridge?label=pypi)](https://pypi.org/project/passwork-bridge/)

Command-line client for [Passwork Bridge](https://bridge.passwork.pro), the free, open source (AGPL-3.0) zero-knowledge service for one-time secrets.

```
$ echo "s3cret-password" | passwork-bridge send
https://bridge.passwork.pro/b/4fXk…#Qm9…
```

The secret is encrypted on your machine with AES-256-GCM, under a key derived from a link key that lives only in the part of the link after `#`, which is never sent to the server. The format is [docs/format.md](https://github.com/passwork-europe/bridge/blob/main/docs/format.md) (version 3). The link is compatible with the web and Apple clients, and opens a limited number of times before it is gone.

## Install

```
pipx install passwork-bridge
```

Python 3.11 or newer, on Linux, macOS or Windows. The command is `passwork-bridge` (not `bridge`, which is the iproute2 tool on Linux).

## Use

```
echo "secret" | passwork-bridge send          # prints the link; standard input keeps the secret out of shell history
echo "secret" | passwork-bridge send --ttl 1h --views 3   # expires in an hour, opens up to 3 times
echo "https://…/b/<id>#<key>" | passwork-bridge get   # opens a link read from standard input and prints the secret (spends a view)
passwork-bridge send                          # on a terminal, asks for the secret with hidden typing
passwork-bridge send < secret.txt             # a file of UTF-8 text, at most 50 KB
```

Options for `send`: `--ttl` (`30m`, `1h`, `1d`; default `1d`, the server caps it), `--views` (default 1), `--server` or `$BRIDGE_SERVER` (default `https://bridge.passwork.pro`). `get` takes the server from the link. The link is printed on standard output, messages go to standard error.

| Exit status | Meaning |
|---|---|
| 0 | done |
| 1 | the server refused, could not be reached or sent something a Bridge does not send, or the link does not open |
| 2 | wrong use: an unknown option, an empty or too long secret, a secret or link on the command line, something that is not a Bridge link, a bridge with no text |
| 130 | interrupted |

## Your own server

`--server https://bridge.example.com` (or `BRIDGE_SERVER`) sends to a [self-hosted](https://github.com/passwork-europe/bridge/blob/main/docs/self-hosting.md) Bridge, also one under a path (`https://example.com/bridge`). Plain `http` is accepted only for `localhost`, `127.0.0.1` and `::1`. Redirects are not followed.

The certificate is checked against the system's trust store. For a private certificate authority, point `SSL_CERT_FILE` at a file with its certificate in PEM (or `SSL_CERT_DIR` at a directory of them). A proxy is taken from `HTTPS_PROXY`, and `NO_PROXY` lists hosts that skip it. On macOS, a Python from python.org needs its "Install Certificates" step once.

## What it protects, and what it does not

The secret and the link (it carries the key) are never taken from the command line, where `ps` and shell history would show them: both come from standard input, and `send` asks with hidden typing on a terminal. A secret or link given as an argument is refused.

Whatever the server sends is treated as untrusted. A message that does not open, or a gap in the order of messages, is reported. When the secret is printed to a terminal, control characters in it (escape sequences, clipboard writes, bidirectional overrides) are written out as `\x1b` and the like instead of being sent to the terminal; the server's error messages are always written out that way, on one line. Piped to a file or another program, the secret is printed as it is, in UTF-8.

Python cannot overwrite a string, so the secret stays in the process's memory until it exits; the process is short. Anything that can read the terminal, the pipe or the memory of this process can read the secret. The threat model of the whole service is in [docs/threat-model.md](https://github.com/passwork-europe/bridge/blob/main/docs/threat-model.md), and security reports go to [SECURITY.md](https://github.com/passwork-europe/bridge/blob/main/docs/SECURITY.md).

This version sends text. Files and chats are in the web and Apple apps. The post-quantum key exchange used to pair two devices is not part of a link, so it is not needed here.

## Develop

```
pip install -e '.[test,lint]'
pytest                      # the shared test vectors and the CLI against a fake server
ruff check . && mypy && bandit -q -r src
```
