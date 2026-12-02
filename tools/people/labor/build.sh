#!/bin/sh
# labor/build.sh: the labor patient's figure, from nothing to assets/people/labor/dalia.glb. Run from the repository root.
#   sh tools/people/labor/build.sh
# Needs Blender with the MakeHuman add-on in <people>/blender-user (tools/people/install_packs.py) and gltf-transform 4.5.1 in the
# npx cache. The face-unit pack is not needed (PP_NO_FACE_UNITS=1): this figure stores no face shapes.
set -e
PEOPLE="${OVERLORD_PEOPLE:-$HOME/Developer/overlord-asset-sources/people}"; W="$PEOPLE/work/labor"; mkdir -p "$W" assets/people/labor
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
PP_NO_FACE_UNITS=1 BLENDER_USER_RESOURCES="$PEOPLE/blender-user" nice -n 10 "$BLENDER" -b --factory-startup --python tools/people/labor/make_figure.py -- "$W" > "$W/make.log" 2>&1 || { tail -20 "$W/make.log"; exit 1; }
grep '^\[dalia' "$W/make.log"
npx --offline -y @gltf-transform/cli@4.5.1 webp "$W/dalia.raw.glb" "$W/a.glb" --quality 88 --effort 80 | tail -1
npx --offline -y @gltf-transform/cli@4.5.1 draco "$W/a.glb" assets/people/labor/dalia.glb | tail -1
rm -f "$W/a.glb"; cp "$W/dalia.json" assets/people/labor/dalia.json
ls -l assets/people/labor/dalia.glb
