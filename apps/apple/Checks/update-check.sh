#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# Checks what Bridge/SoftwareUpdate.swift decides from an appcast: the newest release of a feed, and whether it is newer than
# the installed build (the check of «Check for Updates…» in a copy of the app that has no Sparkle). Needs the Swift toolchain.
#   apps/apple/Checks/update-check.sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# only the rules, which need nothing but Foundation
sed '/^\/\/ --- end of the rules/,$d' "$here/../Bridge/SoftwareUpdate.swift" > "$work/SoftwareUpdate.swift"
cp "$here/UpdateCheck.swift" "$work/main.swift"
swiftc -o "$work/check" "$work/SoftwareUpdate.swift" "$work/main.swift"
"$work/check"
