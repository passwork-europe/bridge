# 13 — Environments

## Scope

This spec owns what a push or a tag runs. Commands are `05` "Commands". Private host steps stay in `internal/docs/RELEASING.md` and are not copied here. Self-hosting a copy is [docs/self-hosting.md](../self-hosting.md).

## What a push does

| Ref | Where | What runs |
| --- | --- | --- |
| Branch `next`, branch `main`, any pull request | `bitbucket-pipelines.yml` | The default image is `node:22`. The check step runs `bash scripts/storage-deps.sh`, then `npm ci`, then `npm run audit:prod`, then `npm run check` with `MINIO_ENDPOINT`, `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` set, then `npx vitest run --config internal/demo/vitest.config.ts`. Four e2e steps run beside it, each with `E2E_FONT_HINTING=none`. No image and no deploy. On `main`, a step may skip when `internal/ci/verified.mjs` says the commit is already green on `next` |
| Custom pipeline `deploy` | `bitbucket-pipelines.yml` | The image step, then `internal/deploy/pipeline-deploy.sh`. The check step is not in this pipeline. This is the company host, not the public site |
| Custom pipelines `release-ios` and `release-mac-app-store` | `bitbucket-pipelines.yml` | Hand-started, on a self-hosted Mac runner. They run `apps/apple/ci_scripts/runner_release.sh` with `ios` or `mas`. A push to `main` does not start them |
| Branch `dev` | `bitbucket-pipelines.yml` | No pipeline. See `docs/specs/known-defects.md` |
| Push to `main`, pull request, tag `server/**`, tag `cli/**` | `.github/workflows/ci.yml` | Job `check` uses Node 22. It runs `npm ci`, then `sudo bash scripts/storage-deps.sh`, then `npm run audit:prod`, then `npm run check` with `MINIO_ENDPOINT`, `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` set. It does not run the demo Vitest config. Jobs `e2e`, `cli`, and `cli-package` run beside `check`. Each e2e job sets `E2E_FONT_HINTING=none`. Job `docker` waits for those four, then builds and runs `docker/check-image.sh`. Dependabot is skipped |
| Tag `server/<version>` | `.github/workflows/ci.yml` | The docker job also pushes `passwork/bridge:<version>` and `passwork/bridge:latest` when the tag equals `server/package.json` and the root `package.json`. The `deploy` job then runs `doctl apps create-deployment` |
| Tag `cli/<version>` | `.github/workflows/ci.yml` | The `pypi` job publishes with trusted publishing. No API token is stored in the workflow |
| Tag `macos/<version>` or `ios/<version>` | GitHub | The publish script creates the tag. The workflow's `on.push.tags` is `server/**` and `cli/**`, so those tags do not start it. The store upload is the hand-started pipeline above |

A push to Bitbucket `main` does not deploy the public site. A push to GitHub `main` builds a CI image and does not push it to Docker Hub. The public site moves when a `server/` tag is pushed.

The rule for `main` is `.agents/rules/confirm-main-edits.md`.

Rollback of the public site is another `server/` tag that passes the same jobs. Do not force-move a tag unless the user asked. The publish script that creates those tags is `internal/publish/publish-github.sh`. Its flags are that script's `--help` text; this spec does not copy them.

## What this spec does not cover

- SSH variables and the company host's disk size — `internal/docs/RELEASING.md`
- Compose for a self-hosted copy — `docker/compose.yaml` and [docs/self-hosting.md](../self-hosting.md)

## Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | Whether the GitHub `deploy` job's secrets are set on the public repository | Whoever holds the GitHub secrets | The workflow fails the step when they are empty. This spec does not claim they are present |
