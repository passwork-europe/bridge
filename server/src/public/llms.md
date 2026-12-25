# Passwork Bridge

> Free, open-source (AGPL-3.0-only) one-time sharing of passwords, secrets, files, and private chats. The key stays in the link fragment (`#`). The server stores ciphertext. There is no account.

This file is a short map for tools that look for `/llms.txt`. It is not an access control. It does not grant access to any bridge, and it does not promise that a crawler will index the site. `robots.txt` asks crawlers to skip `/b/` only. A bridge page and `/api/` also send `X-Robots-Tag: noindex, nofollow`.

Paths that start with `/` are on the server that served this file.

## Pages on this server

- [Home](/): the app.
- [Cases](/cases): what people use it for.
- [For developers](/developers): the HTTP API, as the site explains it.
- [For AI agents](/agents): how an assistant may use the `passwork-bridge` command, and when it must not. The same text is [agents.md](/agents.md).
- [Longer guide](/llms-full.txt).

<!-- official -->
- [Privacy](/privacy): what Passwork's service stores. Not served on a self-hosted copy.
- [Responsible use](/responsible-use): what that service is for. Not served on a self-hosted copy.
<!-- /official -->

## The project

- [Source](https://github.com/passwork-europe/bridge): the repository.
- [passwork-bridge on PyPI](https://pypi.org/project/passwork-bridge/): the command-line client for text. The command is `passwork-bridge`, not `bridge`. Python 3.11 or newer.
- [API](https://github.com/passwork-europe/bridge/blob/main/docs/api.md): the HTTP contract.
- [Data format](https://github.com/passwork-europe/bridge/blob/main/docs/format.md): version 3. What the link key is, and where a copy goes, is that document.
- [Test vectors](https://github.com/passwork-europe/bridge/blob/main/docs/test-vectors.json): the vectors every client must match.
- [Self-hosting](https://github.com/passwork-europe/bridge/blob/main/docs/self-hosting.md): how to run a copy. Reading that page does not approve the copy for a person's secret.
- [Security policy](https://github.com/passwork-europe/bridge/blob/main/docs/SECURITY.md): how to report a vulnerability.

Passwork's public site is [bridge.passwork.pro](https://bridge.passwork.pro/). The client's default is that host only when `BRIDGE_SERVER` is unset, and only a person who asked for Passwork's Bridge has approved it. An inherited `BRIDGE_SERVER`, this file's host, or a self-hosted copy is not approval. An ordinary link is not the hybrid exchange used to pair a second device: that exchange is not part of the link.
