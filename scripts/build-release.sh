#!/usr/bin/env bash
set -euo pipefail

version="${1:?version is required}"
output="${2:-release-artifacts}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
case "$output" in
  /*) output_dir="$output" ;;
  *) output_dir="$root/$output" ;;
esac
repository="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}"
image_reference="${IMAGE_REFERENCE:?IMAGE_REFERENCE is required}"
image_digest="${IMAGE_DIGEST:?IMAGE_DIGEST is required}"
updater_dir="${UPDATER_BUNDLE_DIR:?UPDATER_BUNDLE_DIR is required}"
updater_version="${UPDATER_BUNDLE_VERSION:?UPDATER_BUNDLE_VERSION is required}"
[[ "$updater_version" == "$(tr -d '[:space:]' < "$root/.release/servitor.version")" ]] || { echo 'Servitor pin mismatch' >&2; exit 6; }

[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?$ ]] || exit 2
[[ -f "$updater_dir/install.sh" && -f "$updater_dir/updater-linux-amd64" && \
   -f "$updater_dir/systemd/updater.service" && -f "$updater_dir/release-trust/updater.pem" && \
   -f "$updater_dir/release-trust/neptune.pem" && -f "$updater_dir/release-trust/gryphon.pem" ]] || {
  echo "Verified Servitor install bundle is incomplete" >&2
  exit 3
}

mkdir -p "$output_dir"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
cp "$root/compose.yaml" "$root/compose.production.yaml" "$root/compose.updater.yaml" \
  "$root/.env.example" "$root/install.sh" \
  "$root/nginx.security.conf" "$stage/"
cp -R "$updater_dir" "$stage/updater"
helper_root="${HOST_HELPER_BUNDLE_DIR:-$root/.release-inputs/helpers}"
mkdir -p "$stage/helpers/servitor-backup"
for member in "servitor-$updater_version-linux-amd64.tar.gz" servitor-release-linux-amd64.json servitor-release-linux-amd64.json.sig.json; do
  test -f "$helper_root/servitor-backup/$member"
  cp "$helper_root/servitor-backup/$member" "$stage/helpers/servitor-backup/"
done
find "$stage/updater" -type f -name '*.sh' -exec chmod 0755 {} +
chmod 0755 "$stage/install.sh" "$stage/updater/updater-linux-amd64"
sed -i \
  -e "s|^KERNEL_VERSION=.*|KERNEL_VERSION=$version|" \
  -e "s|^KERNEL_IMAGE=.*|KERNEL_IMAGE=${image_reference}@${image_digest}|" \
  "$stage/.env.example"

bundle="$output_dir/kernel-${version}-compose.tar.gz"
tar -czf "$bundle" -C "$stage" .
bundle_sha="$(sha256sum "$bundle" | awk '{print $1}')"
cat > "$output_dir/kernel-release.json" <<EOF
{
  "schema_version": 1,
  "service": "kernel",
  "version": "$version",
  "channel": "stable",
  "image": {
    "reference": "$image_reference",
    "digest": "$image_digest"
  },
  "compose_bundle": {
    "url": "https://github.com/${repository}/releases/download/kernel-v${version}/kernel-${version}-compose.tar.gz",
    "sha256": "$bundle_sha"
  },
  "minimum_updater_version": "$updater_version",
  "database_schema": 1,
  "release_notes_url": "https://github.com/${repository}/releases/tag/kernel-v${version}"
}
EOF
