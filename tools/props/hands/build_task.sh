#!/bin/sh
# build_task.sh: rebuild everything the syringe task's arms need: the arms model, every pose, the 20 mL syringe, the vial
# and the IV port, and the airway poses (mask_ce, laryngoscope_grip, bag_squeeze, ett_pencil, ett_hold_left; arm_airway.py) solved against
# the airway models as built (airway_meshes.py reads them first). Six Blender runs solve the poses side by side.
#   sh tools/props/hands/build_task.sh            the shippable arms (MakeHuman, CC0)
#   sh tools/props/hands/build_task.sh review BODY.glb   REVIEW-ONLY arms from an owner MetaHuman export, into assets/_lookdev/owner_arms_review/ (git-ignored)
set -e
REPO=$(cd "$(dirname "$0")/../../.." && pwd); T=$REPO/tools/props/hands; A=$REPO/tools/props/airway
SRC=${OVERLORD_SOURCES:-$HOME/Developer/overlord-asset-sources}; W=$SRC/work/props-hands; F="python3 -I $A/finish.py"
if [ "$1" = review ]; then
  R=$W/review_mh; OUT=$REPO/assets/_lookdev/owner_arms_review; mkdir -p "$R" "$OUT"
  for s in 20ml 10ml 5ml 3ml; do blender -b --factory-startup --python "$T/build_arms_review.py" -- "$2" "$R/raw_$s" --only push_$s,draw_$s,label_press_$s > "$R/build_$s.log" 2>&1 & done
  blender -b --factory-startup --python "$T/build_arms_review.py" -- "$2" "$R/raw_L" --only vial,valve,label_carry,rest_L,rest_R > "$R/build_L.log" 2>&1 &
  wait
  python3 -I "$T/merge_poses.py" "$R/arms_review.raw.json" "$R/raw_L/arms_review.raw.json" "$R"/raw_20ml/arms_review.raw.json "$R"/raw_10ml/arms_review.raw.json "$R"/raw_5ml/arms_review.raw.json "$R"/raw_3ml/arms_review.raw.json
  $F "$R/raw_L/arms_review.raw.glb" "$OUT/arms_review.glb" --nodes arm_L,arm_R,sleeve_arm_L,sleeve_arm_R --max-tris 40000 --max-bytes 6000000
  python3 -I "$T/write_json.py" "$R" "$REPO" review
  exit 0
fi
mkdir -p "$W/raw" "$REPO/assets/models/hands"
python3 -I "$A/textures.py" "$SRC/work/props-airway/tex" syringe > /dev/null
blender -b --factory-startup --python "$A/build_syringes.py" -- "$SRC/work/props-airway/tex" "$W/raw"
blender -b --factory-startup --python "$T/build_vial.py" -- "$W/raw"
blender -b --factory-startup --python "$A/build_iv.py" -- "$SRC/sourcing/69f883fdc4b54b51aca2864eb4b9c646/69f883fdc4b54b51aca2864eb4b9c646.glb" "$W/raw"
blender -b --factory-startup --python "$T/airway_meshes.py" -- "$REPO" "$W/airway"
export BLENDER_USER_RESOURCES=$SRC/people/blender-user ARM_AIRWAY_MESHES=$W/airway
for s in 20ml 10ml 5ml 3ml; do mkdir -p "$W/tex_$s"; blender -b --factory-startup --python "$T/build_arms.py" -- "$W/tex_$s" "$W/raw_$s" --only push_$s,draw_$s,label_press_$s > "$W/build_$s.log" 2>&1 & done
mkdir -p "$W/tex_L"; blender -b --factory-startup --python "$T/build_arms.py" -- "$W/tex_L" "$W/raw_L" --only vial,valve,label_carry,rest_L,rest_R > "$W/build_L.log" 2>&1 &
mkdir -p "$W/tex_A"; blender -b --factory-startup --python "$T/build_arms.py" -- "$W/tex_A" "$W/raw_A" --only mask_ce,laryngoscope_grip,bag_squeeze,ett_pencil,ett_hold_left > "$W/build_A.log" 2>&1 &
wait
python3 -I "$T/merge_poses.py" "$W/raw/arms.raw.json" "$W/raw_L/arms.raw.json" "$W"/raw_20ml/arms.raw.json "$W"/raw_10ml/arms.raw.json "$W"/raw_5ml/arms.raw.json "$W"/raw_3ml/arms.raw.json "$W"/raw_A/arms.raw.json
$F "$W/raw_L/arms_gloved.raw.glb" "$REPO/assets/models/hands/arms_gloved.glb" --nodes arms_gloved,arm_L,arm_R,sleeve_arm_L,sleeve_arm_R --max-tris 26000
$F "$W/raw/syringe_20ml.raw.glb" "$REPO/assets/models/airway/syringe_20ml.glb" --nodes syringe_20ml,barrel,plunger,tip,label
$F "$W/raw/vial_20r.raw.glb" "$REPO/assets/models/airway/vial_20r.glb" --nodes vial_20r,glass,cap,liquid,liquid_neck,label,dock
$F "$W/raw/iv_port.raw.glb" "$REPO/assets/models/airway/iv_port.glb" --nodes iv_port,catheter,extension,clamp,valve,port --max-tris 15100
python3 -I "$T/write_json.py" "$W/raw" "$REPO"
node "$REPO/tools/arms_assets_check.mjs"
echo "syringes.json: the 20ml entry is merged by hand from $W/raw/syringes.raw.json (tools/props/airway/write_json.py would also rewrite hands.json)"
