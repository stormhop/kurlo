#!/usr/bin/env bash
set -euo pipefail

version="${1:?usage: publish-npm.sh VERSION [DIR]}"
root="${2:-release/npm}"
attempts=5
base_delay="${NPM_RETRY_DELAY:-20}"
temporary='E5[0-9]{2}|(TLOG|CA|TSA)_[A-Z_]*ERROR|ECONNRESET|ETIMEDOUT|EAI_AGAIN'

published() {
  npm view "$1@$version" version >/dev/null 2>&1
}

publish() {
  local dir="$1" name="$2" out attempt delay="$base_delay"
  for ((attempt = 1; attempt <= attempts; attempt++)); do
    if out="$(npm publish "$dir" --access public --tag latest 2>&1)"; then
      echo "$out"
      return 0
    fi
    echo "$out"
    if grep -qi "cannot publish over the previously published versions" <<<"$out" || published "$name"; then
      echo "$name@$version is already on npm"
      return 0
    fi
    grep -qE "$temporary" <<<"$out" || return 1
    [ "$attempt" -lt "$attempts" ] || break
    echo "::warning::$name: temporary npm error on attempt $attempt of $attempts; retrying in ${delay}s"
    sleep "$delay"
    delay=$((delay * 2))
  done
  return 1
}

for dir in "$root"/@kurlo/*-* "$root"/@kurlo/cli; do
  name="$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).name' "$dir/package.json")"
  if published "$name"; then
    echo "$name@$version is already on npm"
    continue
  fi
  case "$dir" in /* | ./*) ;; *) dir="./$dir" ;; esac
  publish "$dir" "$name"
done
