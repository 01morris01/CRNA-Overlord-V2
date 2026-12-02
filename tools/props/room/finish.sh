#!/bin/sh
# finish.sh RAW_DIR OUT_DIR key ...: compress a room prop written by a tools/props/room build script for the browser.
#   RAW_DIR/<key>.raw.glb -> OUT_DIR/<key>.glb (pictures to WebP, geometry Draco; nothing merged, thinned or renamed), and <key>.json beside it.
set -e
RAW="$1"; OUT="$2"; shift 2
G="npx -y @gltf-transform/cli@4"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
mkdir -p "$OUT"
for key in "$@"; do
  $G webp "$RAW/$key.raw.glb" "$T/a.glb" --quality 90 > "$T/log" 2>&1 || { cat "$T/log"; exit 1; }
  $G optimize "$T/a.glb" "$OUT/$key.glb" --compress draco --texture-compress false --simplify false --join false --flatten false --instance false --palette false --prune-attributes false >> "$T/log" 2>&1 || { cat "$T/log"; exit 1; }
  cp "$RAW/$key.meta.json" "$OUT/$key.json"
  echo "$key $(wc -c < "$OUT/$key.glb" | tr -d ' ') bytes"
done
