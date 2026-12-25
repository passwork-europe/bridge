# Contributing

This page is for anyone who wants to propose a change to Bridge on GitHub. It explains how Bridge is developed, how a pull request goes from proposal to release, what to check before you open one, and the licence your contribution is released under.

Thank you for helping. Before you start, read:

- [the development guide](development.md) for how to work on the code;
- [the architecture overview](architecture.md) for how the parts fit;
- the feature specs in [docs/specs/](specs/README.md) for what each feature must do;
- [the security policy](SECURITY.md) before you report anything that touches security.

## How Bridge is developed

Bridge is developed in a private repository. This repository is where we publish the source and receive proposals: every release arrives here as one commit, tagged `server/<version>`, `cli/<version>`, `macos/<version>` and `ios/<version>`. The Docker image of that release is `passwork/bridge:<version>`, built from exactly that tree.

So `main` here is the latest release, not a working branch. Base your pull request on `main`.

## How a pull request is handled

We do not merge pull requests on GitHub. A pull request is a proposal; an accepted change reaches `main` with a release.

```mermaid
flowchart TD
  A["You open a pull request against main"] --> B["We answer in the pull request and label it"]
  B -->|declined| C["We will not take it; the comment says why"]
  B -->|accepted-upstream| D["We bring the change into our repository: code review, analysis, full test pipeline"]
  D --> E["Published with the next release"]
  E --> F["We close the pull request with a comment naming the release and the commit"]
```

1. **You open a pull request** against `main`: what problem it solves, what you changed and how you tested it. For a large change, open an issue first, so that nobody spends a week on something we cannot take.
2. **We look at it here** and answer in the pull request. A label says where it stands:
   - `accepted-upstream`: the change is taken into our repository and will ship with a release;
   - `declined`: we will not take it; the comment says why.
3. **We bring an accepted change into our repository.** There it goes through our code review, analysis and the full test pipeline, like any change of ours. It may be adapted on the way: moved onto newer code, split, reworded, or partly rewritten to meet our requirements for security, tests, translations and documentation.
4. **It is published with the next release.** Then we close your pull request with a comment that names the release and the commit that contains the change. A closed pull request with that comment is the normal outcome of an accepted one; GitHub shows it as closed, not merged.
5. **You get the credit.** The release notes and the release commit list the pull request and its author (`#123 by @login`). When your code is included, the release commit also carries a `Co-authored-by` line with the name and e-mail of your commits, so GitHub counts the contribution.

Releases are not daily, so an accepted pull request may stay open, labelled `accepted-upstream`, until the next one. Once it carries that label, please do not push more commits to it: write a comment, or open a new pull request for a further change.

## Before you open a pull request

- Everything in the repository is English: code, comments, docs, commit messages.
- New interface text is short, plain English; headings have no trailing period. Every text goes through `t()` and is added to all ten catalogues in `web/src/i18n/messages/` (see [the translations guide](i18n/README.md), `docs/i18n/README.md`).
- Run `npm run check` before you open a pull request. It runs lint, typecheck, the copyright-year check, the source-character check, the SPDX check, the code-map check, the documentation-reference check, then the tests. For interface changes, also run `npm run e2e -w web` (it needs `npm run build`).
- Both themes, three widths (desktop, tablet, phone), `prefers-reduced-motion` and axe must stay clean.
- Secrets never go to logs, URLs (other than the fragment) or analytics.
- A change to a feature's behaviour changes its spec in `docs/specs/` too, and cites the requirement numbers it touches.
- One change per pull request, with tests.
- A security problem is never a pull request or a public issue: follow [the security policy](SECURITY.md).

## Licence

By opening a pull request you agree to two things: that your contribution is released under the AGPL-3.0-only (see [the LICENSE file](../LICENSE)), the same licence as the rest of Bridge, and that you have the right to submit it under that licence.

- Passwork receives it under that licence like everyone else, and you keep the copyright in your work.
- This holds when we adapt your change before it is published: the result is released under the same licence.
- There is no other agreement to sign.
