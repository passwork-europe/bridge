# Known defects

## Scope

Only observed gaps that are still open. This is not a work list and not an agreement to fix them. While an item stays here, the numbered specs describe the actual behaviour. A fixed item is deleted, not kept as closed. Numbers are not reused.

What `npm run check` covers is `05` "Commands". It does not cover the items below.

## Behaviour defects

### D1. Branch dev has no pipeline

`bitbucket-pipelines.yml` says `dev` has no pipeline. A push to `dev` does not run `npm run check` or e2e. Checks start when the commit reaches `next`, `main`, or a pull request.

### D2. The manual company deploy does not run the check step

The custom pipeline `deploy` in `bitbucket-pipelines.yml` builds an image and runs `internal/deploy/pipeline-deploy.sh`. It does not run the check step first. What that pipeline is for is `13` "What a push does".

## Checks that do not exist and must not be cited as if they did

- a check that spec prose matches the code, beyond the `values` fences, the `npm` lines, and the skill links that `scripts/check-docs-refs.mjs` already checks;
- a check that every route in `server/src/routes/` is listed in [docs/api.md](../api.md), or the reverse;
- a check that [docs/api.md](../api.md) error text matches `server/src/errors.ts`;
- a pipeline on branch `dev`;
- a check of Xcode Cloud start conditions (they are not in this repository);
- a live check that the public site is serving the latest `server/` tag.
