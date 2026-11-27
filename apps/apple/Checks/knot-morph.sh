#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# Checks that KnotMorph draws the mark for any colour, a grey one included (the menu bar icon's crash in 0.32.26). Needs the Swift toolchain.
#   apps/apple/Checks/knot-morph.sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# the file is AppKit-only in the app (#if os(macOS)); the check needs only CoreGraphics
sed -e 's/^#if os(macOS)$//' -e '$d' "$here/../Bridge/KnotMorph.swift" | sed 's/^import AppKit$/import CoreGraphics/' > "$work/KnotMorph.swift"
cp "$here/KnotMorphCheck.swift" "$work/main.swift"
swiftc -o "$work/check" "$work/KnotMorph.swift" "$work/main.swift"
"$work/check"
