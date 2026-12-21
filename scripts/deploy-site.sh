#!/usr/bin/env bash
set -euo pipefail

command="${1:?usage: deploy-site.sh publish DIST|rollback PREVIOUS RELEASE_DIR|finish}"
site_root="${SITE_ROOT:?missing SITE_ROOT}"
host="${DEPLOY_HOST:?missing DEPLOY_HOST}"
ssh_command="${DEPLOY_SSH:-ssh}"

remote() {
  $ssh_command "$host" bash -s
}

switch_to() {
  remote <<REMOTE
set -euo pipefail
test -f '$1/index.html'
ln -sfn '$1' '$site_root/current.tmp'
mv -Tf '$site_root/current.tmp' '$site_root/current'
REMOTE
}

case "$command" in
  publish)
    dist="${2:?missing build directory}"
    release_dir="$site_root/releases/$(date -u +%Y%m%d%H%M%S)"
    previous="$(remote <<<"mkdir -p '$release_dir' && { readlink '$site_root/current' || true; }")"
    rsync -az --delete --rsh="$ssh_command" --link-dest="$site_root/current" "$dist/" "$host:$release_dir/"
    printf 'previous=%s\nrelease-dir=%s\n' "$previous" "$release_dir" >> "${GITHUB_OUTPUT:-/dev/stdout}"
    switch_to "$release_dir"
    echo "published $release_dir"
    ;;
  rollback)
    previous="${2-}"
    release_dir="${3:?missing release directory}"
    if [ -z "$previous" ]; then
      echo "::error::there is no earlier version to return to"
      exit 1
    fi
    switch_to "$previous"
    remote <<<"rm -rf '$release_dir'"
    echo "::warning::the new version failed its checks; returned to $previous"
    ;;
  finish)
    remote <<REMOTE
set -euo pipefail
cd '$site_root/releases'
current="\$(basename "\$(readlink '$site_root/current')")"
ls -1 | { grep '^[0-9]' || true; } | { grep -vxF "\$current" || true; } | sort -r | tail -n +${KEEP_RELEASES:-5} | while read -r old; do rm -rf "./\$old"; done
REMOTE
    ;;
  *)
    echo "unknown command: $command" >&2
    exit 1
    ;;
esac
