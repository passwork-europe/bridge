#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# App Store Connect refuses a build whose bundle name is already taken (ITMS-90129). The iOS app's CFBundleName is its
# PRODUCT_NAME, so it must stay "Passwork Bridge"; only the macOS file is called Bridge.app (sdk override), and
# CFBundleName is pinned for both. Run: apps/apple/Checks/bundle-name.sh
set -eu
pbx="$(cd "$(dirname "$0")/.." && pwd)/Bridge.xcodeproj/project.pbxproj"
[ "$(grep -c '^[[:space:]]*PRODUCT_NAME = "Passwork Bridge";' "$pbx")" -eq 2 ] || { echo "iOS PRODUCT_NAME of the app must be \"Passwork Bridge\" in both configurations" >&2; exit 1; }
[ "$(grep -c '"PRODUCT_NAME\[sdk=macosx\*\]" = Bridge;' "$pbx")" -eq 2 ] || { echo "macOS PRODUCT_NAME override must be Bridge in both configurations" >&2; exit 1; }
[ "$(grep -c 'INFOPLIST_KEY_CFBundleName = "Passwork Bridge";' "$pbx")" -eq 2 ] || { echo "CFBundleName must be pinned to \"Passwork Bridge\"" >&2; exit 1; }
echo "bundle names ok"
