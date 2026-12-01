"""write_json.py: the runtime copy of the arms' poses (assets/models/hands/arms.json) from what build_arms.py solved.
   python3 -I tools/props/hands/write_json.py RAWDIR REPO
Fails (exit 1) when a pose key did not reach its contacts: a named contact farther than 1 mm, or any vertex inside the thing."""
import json, os, sys
raw, repo = sys.argv[1], sys.argv[2]; review = len(sys.argv) > 3 and sys.argv[3] == 'review'      # review: the owner's MetaHuman arms, into the git-ignored review folder
src = 'arms_review.raw.json' if review else 'arms.raw.json'; dst = os.path.join(repo, 'assets/_lookdev/owner_arms_review/arms_review.json' if review else 'assets/models/hands/arms.json')
d = json.load(open(os.path.join(raw, src))); bad = []
for name, P in d['poses'].items():
    for k in P['keys']:
        g = k.get('gaps') or {}
        for c, v in g.items():
            if c == 'least_anywhere':
                if v < 0.0: bad.append((name, k.get('mL'), c, v))
            elif not (0.0 <= v <= 1.0): bad.append((name, k.get('mL'), c, v))
d['made_by'] = 'tools/props/hands/build_arms.py (arm_poses.py); do not edit by hand'
d['pose_key'] = ('param: m from the flange center to the rear face of the thumb press (syringe poses), the squeeze morph weight 0..1 (bag_squeeze); q: each hand bone local rotation (x, y, z, w) as the glTF node stores it; '
                 'grip: the held thing frame in the wrist bone frame, row-major (mask_ce: face_mask_adult root = seat; laryngoscope_grip: laryngoscope_mac `grip`; bag_squeeze: reservoir_bag_3l `squeeze_center`; ett_pencil: the tube frame in arm_airway.py); gaps: mm reached by the solve')
json.dump(d, open(dst, 'w'), separators=(',', ':'))
print('wrote', os.path.basename(dst) + ':', len(d['poses']), 'poses,', sum(len(P['keys']) for P in d['poses'].values()), 'keys;', os.path.getsize(dst), 'bytes')
if bad: print('NOT AT CONTACT:', bad); sys.exit(1)
