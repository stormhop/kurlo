#!/usr/bin/env bash

set -euo pipefail

app="${1:?expected Kurlo.app}"
out="${2:?expected output directory}"
version="${3:?expected version}"
darwin="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

if [[ -n "${APPLE_SIGNING_KEYCHAIN:-}" ]]; then
  auth=(--key "${APPLE_API_KEY_PATH:?}" --key-id "${APPLE_API_KEY_ID:?}" --issuer "${APPLE_API_ISSUER_ID:?}")
  keychain="$APPLE_SIGNING_KEYCHAIN"
else
  auth=(--keychain-profile "${APPLE_NOTARY_PROFILE:-kurlo-notary}")
  keychain="$HOME/Library/Keychains/login.keychain-db"
fi

identity="${APPLE_SIGNING_IDENTITY:-$(security find-identity -v -p codesigning "$keychain" | awk '/"Developer ID Application: / {print $2}')}"
if [[ ! "$identity" =~ ^[0-9A-Fa-f]{40}$ ]]; then
  echo 'Expected one Developer ID Application identity. Set APPLE_SIGNING_IDENTITY to its SHA-1 fingerprint.' >&2
  exit 1
fi

ditto "$app" "$work/Kurlo.app"
app="$work/Kurlo.app"
standalone="$work/kurlo"
cp "$app/Contents/MacOS/kurlo" "$standalone"
codesign --force --timestamp --options runtime --identifier dev.kurlo.app --keychain "$keychain" --sign "$identity" "$standalone"
codesign --verify --strict "$standalone"
codesign --force --timestamp --options runtime --keychain "$keychain" --sign "$identity" "$app"
codesign --verify --deep --strict "$app"

dmg=""
if command -v create-dmg >/dev/null || [[ -n "${CI:-}" ]]; then
  dmg="$work/kurlo-$version-darwin-universal.dmg"
  "$darwin/make-dmg.sh" "$app" "$dmg" "Kurlo $version"
  codesign --force --timestamp --keychain "$keychain" --sign "$identity" "$dmg"
  submission="$dmg"
else
  submission="$work/submit.zip"
  ditto -c -k --keepParent "$app" "$submission"
fi

xcrun notarytool submit "$submission" "${auth[@]}" --output-format json > "$work/submission.json"
id="$(plutil -extract id raw -o - "$work/submission.json")"
echo "Waiting for notarization of $(basename "$submission") ($id)"
xcrun notarytool wait "$id" "${auth[@]}" --timeout 45m --output-format json > "$work/status.json"
status="$(plutil -extract status raw -o - "$work/status.json")"
if [[ "$status" != Accepted ]]; then
  echo "Notarization failed ($id): $status" >&2
  xcrun notarytool log "$id" "${auth[@]}" >&2
  exit 1
fi

if [[ -n "$dmg" ]]; then
  xcrun stapler staple "$dmg"
  xcrun stapler validate "$dmg"
  codesign --verify --strict "$dmg"
  spctl --assess --type open --context context:primary-signature --verbose "$dmg"
fi

xcrun stapler staple "$app"
xcrun stapler validate "$app"
binary="$out/kurlo-darwin-universal"
cp "$standalone" "$binary"
codesign --verify --strict "$binary"
ditto -c -k --keepParent "$app" "$binary.app.zip"
ditto -x -k "$binary.app.zip" "$work/unpacked"
unpacked="$work/unpacked/Kurlo.app"
codesign --verify --deep --strict "$unpacked"
xcrun stapler validate "$unpacked"
spctl --assess --type execute --verbose "$unpacked"

if [[ -n "$dmg" ]]; then
  mv "$dmg" "$out/"
else
  cp "$binary.app.zip" "$out/kurlo-$version-darwin-universal.zip"
fi
