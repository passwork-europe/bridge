# 11 — Apple clients

## Scope

This spec owns what the Apple shell is in this repository. The file table, the local build steps, and the store listing text are [apps/apple/README.md](../../apps/apple/README.md). This spec does not copy them.

## The project

`apps/apple/Bridge.xcodeproj` is one project for iPhone, iPad and Mac. The web build is copied in by `apps/apple/sync-web.mjs`, which `npm run build:apple` runs after `npm run build -w web`. The shell does not implement the cryptography; the page does, as `04` "Cryptography" points.

The marketing version of a binary comes from the root `package.json` version. `apps/apple/Config/Version.xcconfig` is gitignored and written by the sync script.

Listing text is [apps/apple/README.md](../../apps/apple/README.md) under "App Store". This spec does not copy it. A push to `main` does not upload a build. The hand-started pipelines that do are `13` "What a push does".

## What this spec does not cover

- Human Interface Guidelines — `.claude/skills/apple-ios-design/SKILL.md`
- The download window on the site — [docs/specs/features/download-window.md](features/download-window.md)

## Open questions

| # | Question | Owner | Answer |
| --- | --- | --- | --- |
| 1 | Whether an Xcode Cloud workflow still starts when `main` changes | Whoever can open App Store Connect | Not declared in this repository |
