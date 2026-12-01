#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# Xcode Cloud runs this after it clones the repository, before it builds (it looks for `ci_scripts` next to the Xcode
# project). The app bundles the web client (`Bridge/web`, kept out of git), so the client is built here and copied in
# by `sync-web.mjs`, which also writes the version and the build number the archive carries (Config/Version.xcconfig).
set -eu

repo="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$repo"

# The web build needs Node 22 (package.json "engines"); Xcode Cloud's images have Homebrew, not Node.
if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  brew install node@22
  PATH="$(brew --prefix node@22)/bin:$PATH"
  export PATH
fi
node --version

npm ci --ignore-scripts
npm run build -w web
node apps/apple/sync-web.mjs
sh apps/apple/Checks/bundle-name.sh
