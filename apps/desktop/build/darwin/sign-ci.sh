#!/usr/bin/env bash

set -euo pipefail

umask 077
work="$(mktemp -d)"
keychain="$work/signing.keychain-db"
search_list=()
while IFS= read -r entry; do
  entry="${entry#"${entry%%[![:space:]]*}"}"
  entry="${entry%\"}"
  search_list+=("${entry#\"}")
done < <(security list-keychains -d user)
cleanup() {
  security list-keychains -d user -s "${search_list[@]}" || true
  security delete-keychain "$keychain" || true
  rm -rf "$work"
}
trap cleanup EXIT
password="$(openssl rand -hex 32)"
printf '%s' "${APPLE_CERTIFICATE_BASE64:?}" | base64 -D > "$work/signing.p12"
printf '%s' "${APPLE_API_KEY_BASE64:?}" | base64 -D > "$work/notary.p8"
unset APPLE_CERTIFICATE_BASE64 APPLE_API_KEY_BASE64
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 7200 "$keychain"
security list-keychains -d user -s "$keychain" "${search_list[@]}"
security unlock-keychain -p "$password" "$keychain"
security import "$work/signing.p12" -k "$keychain" -P "${APPLE_CERTIFICATE_PASSWORD:?}" -T /usr/bin/codesign
unset APPLE_CERTIFICATE_PASSWORD
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
curl -fsSL https://www.apple.com/certificateauthority/DeveloperIDG2CA.cer -o "$work/G2.cer"
echo "f16cd3c54c7f83cea4bf1a3e6a0819c8aaa8e4a1528fd144715f350643d2df3a  $work/G2.cer" | shasum -a 256 -c -
security add-certificates -k "$keychain" "$work/G2.cer"
umask 022
APPLE_SIGNING_KEYCHAIN="$keychain" APPLE_API_KEY_PATH="$work/notary.p8" \
  "$(dirname "$0")/sign-release.sh" "$@"
