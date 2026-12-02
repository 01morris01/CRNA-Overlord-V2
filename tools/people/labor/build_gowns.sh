#!/bin/sh
# labor/build_gowns.sh PORT ACCOUNT.json [pose:state ...]: the labor patient's gowns, from the body as the running game poses it.
#   Needs a server on PORT serving this checkout (the poses are read from the game), Blender, and gltf-transform 4.5.1 in the npx
#   cache. Run from the repository root AFTER tools/people/labor/build.sh, and again whenever a pose in neuraxial_pose.js changes:
#   the game uses a gown file only when the body's joints are within 1 cm of the pose it was made for.
set -e
PORT="$1"; ACC="$2"; shift 2
PEOPLE="${OVERLORD_PEOPLE:-$HOME/Developer/overlord-asset-sources/people}"; W="$PEOPLE/work/labor"; mkdir -p "$W/gown" assets/people/labor
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
uv run -q --with playwright==1.65.2 python tools/people/labor/export_poses.py "$PORT" "$ACC" "$W/poses.json"
BLENDER_USER_RESOURCES="$PEOPLE/blender-user" nice -n 10 "$BLENDER" -b -t 6 --factory-startup --python tools/people/labor/gown.py -- "$W/poses.json" "$W/gown" "$@" > "$W/gown/log.txt" 2>&1 || { tail -30 "$W/gown/log.txt"; exit 1; }
grep '^\[labor gown\] wrote' "$W/gown/log.txt"
for f in "$W"/gown/gown_*.raw.glb; do
  n="$(basename "$f" .raw.glb)"
  npx --offline -y @gltf-transform/cli@4.5.1 webp "$f" "$W/gown/a.glb" --quality 85 > /dev/null
  npx --offline -y @gltf-transform/cli@4.5.1 draco "$W/gown/a.glb" "assets/people/labor/$n.glb" > /dev/null
  cp "$W/gown/$n.json" "assets/people/labor/$n.json"; rm -f "$W/gown/a.glb" "$f"
done
ls -l assets/people/labor/
