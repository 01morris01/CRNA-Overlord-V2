#!/bin/sh
# build_all.sh: rebuild every airway, hands and machine asset from its sources (see each build_*.py) and compress it.
#   sh tools/props/airway/build_all.sh
set -e
REPO=$(cd "$(dirname "$0")/../../.." && pwd); T=$REPO/tools/props/airway
SRC=${OVERLORD_SOURCES:-$HOME/Developer/overlord-asset-sources}; W=$SRC/work/props-airway; TEX=$W/tex; RAW=$W/raw
A=$REPO/assets/models/airway; M=$REPO/assets/models/machine; HD=$REPO/assets/models/hands; MO=$REPO/assets/models/monitor
mkdir -p "$TEX" "$RAW" "$W/blend" "$A" "$M" "$HD" "$MO"
B="blender -b --factory-startup --python"
python3 -I "$T/textures.py" "$TEX" > /dev/null
$B "$T/build_syringes.py" -- "$TEX" "$RAW"
$B "$T/build_mask.py" -- "$RAW"
$B "$T/build_bag.py" -- "$RAW"
$B "$T/build_laryngoscope.py" -- "$TEX" "$RAW"
$B "$T/build_circuit.py" -- "$RAW"
$B "$T/build_ett.py" -- "$RAW"
$B "$T/build_ecg.py" -- "$RAW"
$B "$T/build_iv.py" -- "$SRC/sourcing/69f883fdc4b54b51aca2864eb4b9c646/69f883fdc4b54b51aca2864eb4b9c646.glb" "$RAW"
$B "$T/build_face_items.py" -- "$RAW"
$B "$T/build_machine.py" -- "$TEX" "$RAW"
# the airway lining seen down the blade (CC BY-SA 4.0: from Z-Anatomy), done after the finishing loop below because it reads
# the two FINISHED laryngoscopes to seat each blade and shape the tongue under it. The small working files are extracted
# once; Z-Anatomy's own file is only ever opened with factory settings and its scripts switched off.
LX=$SRC/work/larynx-view; mkdir -p "$LX/tex" "$LX/raw"
[ -f "$LX/za_airway.blend" ] && [ -f "$LX/za_mouth.blend" ] || blender -b --factory-startup --disable-autoexec "$SRC/sourcing/z-anatomy-20261201/Z-Anatomy/Startup.blend" --python "$T/extract_larynx_source.py" -- "$LX/za_airway.blend" "$LX/za_mouth.blend"
BLENDER_USER_RESOURCES=$SRC/people/blender-user $B "$T/build_hands.py" -- "$TEX" "$RAW" "$W/blend/hands_posed.blend"
F="python3 -I $T/finish.py"
for k in 3ml 5ml 10ml; do $F "$RAW/syringe_$k.raw.glb" "$A/syringe_$k.glb" --nodes syringe_$k,barrel,plunger,tip,label; done
$F "$RAW/face_mask_adult.raw.glb" "$A/face_mask_adult.glb" --nodes mask,dome,cushion,connector,seat,port
$F "$RAW/reservoir_bag_3l.raw.glb" "$A/reservoir_bag_3l.glb" --nodes reservoir_bag_3l,bag,neck
$F "$RAW/laryngoscope_mac.raw.glb" "$A/laryngoscope_mac.glb" --nodes laryngoscope,handle,blade,grip,hinge,blade_tip
$F "$RAW/laryngoscope_miller.raw.glb" "$A/laryngoscope_miller.glb" --nodes laryngoscope,handle,blade,lamp,grip,hinge,blade_tip --max-tris 16000 --max-bytes 80000
$F "$RAW/circuit_parts.raw.glb" "$A/circuit_parts.glb" --nodes elbow,y_piece,filter,in,out,exp --strip-suffix in,out,exp --max-tris 30000
$F "$RAW/ett_75.raw.glb" "$A/ett_75.glb" --nodes ett,tube,marks,cuff,pilot,pilot_balloon_mesh,connector,stylet,conn,mouth,tip,cuff_center,pilot_balloon,pilot_valve,grip,stylet_handle --max-tris 40000
$F "$RAW/ecg_leads.raw.glb" "$MO/ecg_leads.glb" --nodes lead_RA,lead_LA,lead_RL,lead_LL,lead_V,wire_RA,wire_LA,wire_RL,wire_LL,wire_V,holder,park_RA,park_LA,park_RL,park_LL,park_V,yoke_in_RA,yoke_in_LA,yoke_in_RL,yoke_in_LL,yoke_in_V,yoke_trunk --max-tris 20000 --max-bytes 300000
$F "$RAW/iv_port.raw.glb" "$A/iv_port.glb" --nodes iv_port,catheter,extension,port --max-tris 15100
$F "$RAW/bite_block.raw.glb" "$A/bite_block.glb" --nodes bite_block,block,strap
$F "$RAW/nasal_cannula_capno.raw.glb" "$A/nasal_cannula_capno.glb" --nodes nasal_cannula_capno,prongs,loopL,loopR
$F "$RAW/bellows.raw.glb" "$M/bellows.glb" --nodes bellows_assembly,bellows,housing --max-tris 30000
$F "$RAW/controls.raw.glb" "$M/controls.glb" --nodes controls,knob_o2,knob_air,sevo_dial,apl_knob,bag_vent_switch,o2_flush --max-tris 30000
mv "$RAW/bellows.json" "$RAW/controls.json" "$M/" 2>/dev/null || true
$F "$RAW/hands_gloved.raw.glb" "$HD/hands_gloved.glb" --nodes hands_gloved,hand_L,hand_R,glove_L,glove_R --max-tris 22000
$B "$T/build_larynx.py" -- "$LX/za_airway.blend" "$LX/za_mouth.blend" "$LX/tex" "$LX/raw"
$F "$LX/raw/larynx_view.raw.glb" "$A/larynx_view.glb" --nodes larynx_view,mucosa,teeth_upper,teeth_lower,vallecula,epiglottis_tip,glottis_center,anterior_commissure,posterior_commissure,arytenoid_l,arytenoid_r,esophagus_inlet,trachea_axis,incisors_upper,incisors_lower,eye,uvula,tongue_tip,tongue_base,carina,bronchus_r,bronchus_l,esophagus_axis,vocal_process_l,vocal_process_r,cricoid_posterior,mac_tip_seat,miller_tip_seat --max-tris 90000 --max-bytes 1200000 --tex 2048 --pack-morphs 1 --flat-normal-targets larynx_posterior --u8-attributes _STRUCTURE --asset-json "$LX/raw/larynx_view.asset.json"
cp "$TEX/corrugated_normal.png" "$A/corrugated_normal.png"
python3 -I "$T/write_json.py" "$RAW" "$REPO"
