# Pull request

Copy into the pull request description. Remove a section only with a one-line reason. The licence line external contributors tick is only in `.github/PULL_REQUEST_TEMPLATE.md`. It is not repeated here.

## Title

**Specification:** path to the feature spec or the numbered spec

## What changed

Two to five sentences on the user-visible outcome, then the decision that mattered. Not a file list.

## States checked

| State | Status |
| --- | --- |
| State from the feature spec | checked or unaffected |

## How it was tested

The steps actually run. "Tested locally" is not an answer.

- [ ] `npm run check`
- [ ] `npm run e2e -w web` after `npm run build`, or "not required" with a reason
- [ ] The new test the tester skill required, or "not required" with a reason

## Security

- [ ] The security section of the spec this change names is answered (`04` "Review trigger", `04` "Secrets"). On a spec copied from `docs/templates/feature-spec.md` that section is 9. On a spec that follows `docs/specs/README.md` it is the security heading that spec uses, not section 9 by number |

## Specs

- [ ] Specs and skills updated, or no behaviour or convention changed (`.cursor/rules/docs-with-code.mdc`)

## Known defects

Name any item in `docs/specs/known-defects.md` this pull request fixes or makes worse. "None" is acceptable.
