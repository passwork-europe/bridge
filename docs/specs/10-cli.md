# 10 — Command-line client

## Scope

This spec owns the command-line client's commands and where it lives. It does not own the web client's cryptography (`04` "Cryptography") or the server's HTTP catalogue (`08` "Changing the contract").

## Commands

The package is `cli/`. The parser in `cli/src/passwork_bridge/cli.py` (`build_parser`) registers two commands:

| Command | What it does |
| --- | --- |
| `send` | Encrypts on this machine and prints the link. The key leaves the machine only inside the link |
| `get` | Opens a link and prints the secret. It spends one view |

The version string is `__version__` in `cli/src/passwork_bridge/__init__.py`. It is not one of the four `package.json` versions. Publishing is a `cli/` tag, as `13` "What a push does" says.

The GitHub jobs that install and test the client are `13` "What a push does".

## What this spec does not cover

- Flag-by-flag help text — `passwork-bridge send --help` and `passwork-bridge get --help`
- The web flow — the feature specs

## Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | None | | |
