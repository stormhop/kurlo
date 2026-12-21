#!/usr/bin/env bash
set -euo pipefail

command="${1:?usage: publish-release.sh check|publish TAG [DIR NOTES]}"
tag="${2:?missing tag}"
repo="${UPDATE_REPOSITORY:?missing UPDATE_REPOSITORY}"

release_state() {
  local out
  if out="$(gh release view "$tag" --repo "$repo" --json isDraft --jq .isDraft 2>&1)"; then
    case "$out" in
      true) echo draft ;;
      false) echo published ;;
      *) echo "unexpected release state: $out" >&2; return 1 ;;
    esac
  elif grep -qi "release not found" <<<"$out"; then
    echo missing
  else
    echo "$out" >&2
    return 1
  fi
}

state="$(release_state)"

case "$command" in
  check)
    if [ "$state" = published ]; then
      echo "::error::$tag is already published. Re-run only the failed jobs of its original run, or release a new version."
      exit 1
    fi
    ;;
  publish)
    dir="${3:?missing release directory}"
    notes="${4:?missing notes file}"
    channel=(--prerelease=false --latest=true)
    case "$tag" in *-*) channel=(--prerelease --latest=false) ;; esac
    case "$state" in
      published)
        echo "::notice::$tag is already published; its files stay unchanged."
        ;;
      draft)
        gh release upload "$tag" "$dir"/* --repo "$repo" --clobber
        gh release edit "$tag" --repo "$repo" --verify-tag --title "$tag" --notes-file "$notes" --draft=false "${channel[@]}"
        ;;
      missing)
        gh release create "$tag" "$dir"/* --repo "$repo" --verify-tag --title "$tag" --notes-file "$notes" "${channel[@]}"
        ;;
    esac
    ;;
  *)
    echo "unknown command: $command" >&2
    exit 1
    ;;
esac
