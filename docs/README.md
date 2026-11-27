# Documentation

Everything written about Bridge lives in this folder. The [README](../README.md) at the root of the repository is the short introduction; this page is the index.

## Start here

- [self-hosting.md](self-hosting.md): run your own copy.
- [development.md](development.md): how to work on the code.
- [CONTRIBUTING.md](CONTRIBUTING.md): pull requests on GitHub, and the licence of a contribution.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md): how people are expected to behave.

## Security and cryptography

- [SECURITY.md](SECURITY.md): how to report a vulnerability.
- [encryption.md](encryption.md): the cryptography in use.
- [threat-model.md](threat-model.md): what is protected, from whom, and the known gaps.
- [post-quantum.md](post-quantum.md): the hybrid key exchange.
- [asvs.md](asvs.md): OWASP ASVS 5.0, requirement by requirement.

## How it is built

- [architecture.md](architecture.md): where the parts are and how they fit.
- [api.md](api.md): the HTTP contract.
- [format.md](format.md): byte layouts, labels and checks; [test-vectors.json](test-vectors.json) holds the vectors every client must pass.
- [decisions/](decisions/README.md): why the big, hard-to-reverse choices were made.
- [specs/](specs/README.md): what each feature must do, requirement by requirement.
- [design.md](design.md): design tokens and layout rules.
- [checklists.md](checklists.md): what to check before changing a given kind of thing.
- [map.md](map.md): generated map of components, messages, tokens and routes.
- [i18n/](i18n/README.md): languages, translation rules and a style guide per language.

## The official service

- [legal/privacy.md](legal/privacy.md): the privacy policy, the English source of `/privacy` on the site.
- [legal/responsible-use.md](legal/responsible-use.md): what Bridge may be used for, the English source of `/responsible-use`.

Both describe the service and apps run by Passwork; whoever runs their own copy writes their own.

## The rest

- [third-party.md](third-party.md): fonts, icons and dependencies under their own licences.
- [CHANGELOG.md](CHANGELOG.md): what each public release changed.

File names: the files GitHub and readers look for by name are in capitals (`README`, `CONTRIBUTING`, `SECURITY`, `CODE_OF_CONDUCT`, `CHANGELOG`); everything else is lower case with hyphens.
