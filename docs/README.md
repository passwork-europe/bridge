# Documentation

Working on the repository with an assistant: [AGENTS.md](../AGENTS.md). Which file owns a fact is [AGENTS.md](../AGENTS.md) under "Ownership".

## For people

The longer guides live in this folder: how to run it, how it is built, how it protects what you send, and what each feature must do. The short introductions are the [README](../README.md) at the root, [cli/README.md](../cli/README.md), and [apps/apple/README.md](../apps/apple/README.md). This page is the index. Feature behaviour is the table on [Feature specs](specs/README.md). The numbered specs `01`–`14` are the reading order in [AGENTS.md](../AGENTS.md).

**Where to begin**

| You want to | Read |
|---|---|
| Run your own copy | [Self-hosting](self-hosting.md) |
| Work on the code | [Development](development.md), then [Contributing](CONTRIBUTING.md) |
| Report a vulnerability | [Security policy](SECURITY.md) |
| Decide whether to trust Bridge | [Threat model](threat-model.md), [Encryption notice](encryption.md), [OWASP ASVS 5.0](asvs.md) |
| Write another client | [API](api.md), [Data format](format.md) and [the test vectors](test-vectors.json) |
| Tell an assistant how to use the command-line client | [For AI agents](agents.md). On a running server the same text is `/agents` and `/agents.md`. A short map is `/llms.txt`; a longer guide is `/llms-full.txt`. Neither file is an access control. |
| Change a feature | its spec in [Feature specs](specs/README.md), then [Checklists](checklists.md) and [the code map](map.md) |

## Start here

| Page | What it covers |
|---|---|
| [self-hosting.md](self-hosting.md) | Run your own copy. |
| [development.md](development.md) | How to work on the code. |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Pull requests on GitHub, and the licence of a contribution. |
| [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | How people are expected to behave. |

## Security and cryptography

| Page | What it covers |
|---|---|
| [SECURITY.md](SECURITY.md) | How to report a vulnerability. |
| [encryption.md](encryption.md) | The cryptography in use. |
| [threat-model.md](threat-model.md) | What is protected, from whom, and the known gaps. |
| [post-quantum.md](post-quantum.md) | The hybrid key exchange. |
| [asvs.md](asvs.md) | OWASP ASVS 5.0, requirement by requirement. |

## How it is built

| Page | What it covers |
|---|---|
| [architecture.md](architecture.md) | Where the parts are and how they fit. |
| [api.md](api.md) | The HTTP contract. |
| [format.md](format.md) | Byte layouts, labels and checks; [test-vectors.json](test-vectors.json) holds the vectors every client must pass. |
| [decisions/](decisions/README.md) | Why the big, hard-to-reverse choices were made. |
| [specs/](specs/README.md) | What each feature must do, requirement by requirement. |
| [templates/feature-spec.md](templates/feature-spec.md) | The shape of a feature spec. The filled example is [download-window.md](specs/features/download-window.md). |
| [templates/pull-request.md](templates/pull-request.md) | What a pull request says. |
| [design.md](design.md) | Design tokens and layout rules. |
| [checklists.md](checklists.md) | What to check before changing a given kind of thing. |
| [map.md](map.md) | A generated map of components, messages, tokens and routes. |
| [i18n/](i18n/README.md) | Languages, translation rules and a style guide per language. |

## The official service

| Page | What it covers |
|---|---|
| [legal/privacy.md](legal/privacy.md) | The privacy policy, the English source of `/privacy` on the site. |
| [legal/responsible-use.md](legal/responsible-use.md) | What Bridge may be used for, the English source of `/responsible-use`. |

> **Note:** Both describe the service and apps run by Passwork; whoever runs their own copy writes their own.

## The rest

| Page | What it covers |
|---|---|
| [third-party.md](third-party.md) | Fonts, icons and dependencies under their own licences. |
| [CHANGELOG.md](CHANGELOG.md) | What each public release changed. |

**File names.** The files GitHub and readers look for by name are in capitals (`README`, `CONTRIBUTING`, `SECURITY`, `CODE_OF_CONDUCT`, `CHANGELOG`); everything else is lower case with hyphens.
