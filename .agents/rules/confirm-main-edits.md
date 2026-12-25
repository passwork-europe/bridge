# Confirm changes on main

`main` is protected. What a push runs is `13` "What a push does".

1. If the checkout is `main`, or the command would commit or push `main`, stop.
2. Recommend a feature branch.
3. Wait for an explicit yes that names `main`.

A previous release, a green pipeline, or a recipe is not that yes. Never force-push and never rewrite history. The check is `git status` and `git log` before any push.
