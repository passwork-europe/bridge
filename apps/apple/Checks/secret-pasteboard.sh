#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# Checks what SecretPasteboard.swift does on the Mac: the text is on the clipboard and marked, it is gone after its
# lifetime, a later copy is left alone, and a second copy keeps its own time. Needs a Mac with the Swift toolchain; the
# clipboards it uses are private ones, never the person's own.
#   apps/apple/Checks/secret-pasteboard.sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# the file without the message handler, which needs the app's own types
sed '/^\/\/\/ The page.s way to that clipboard/,$d' "$here/../Bridge/SecretPasteboard.swift" > "$work/SecretPasteboard.swift"
cp "$here/SecretPasteboardCheck.swift" "$work/main.swift"
swiftc -o "$work/check" "$work/SecretPasteboard.swift" "$work/main.swift"
"$work/check"
