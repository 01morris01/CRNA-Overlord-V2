"""merge_poses.py: join the pose sets solved in separate Blender runs into one arms.raw.json (see build_task.sh).
   python3 -I tools/props/hands/merge_poses.py OUT.json BASE.json MORE.json [MORE.json ...]
Refuses when two runs were solved on different rest poses (the model was rebuilt between them)."""
import json, sys
out, base, more = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3:]
for p in more:
    d = json.load(open(p)); assert d['rest_local_quat'] == base['rest_local_quat'], 'rest pose differs: ' + p; base['poses'].update(d['poses'])
json.dump(base, open(out, 'w'), indent=1)
for n, P in sorted(base['poses'].items()):
    g = [k['gaps'] for k in P['keys'] if k.get('gaps')]
    if g: print('%-18s %3d keys  least clearance %.3f mm  contacts %.3f to %.3f mm' % (n, len(g), min(x['least_anywhere'] for x in g), min(min(v for c, v in x.items() if c != 'least_anywhere') for x in g), max(max(v for c, v in x.items() if c != 'least_anywhere') for x in g)))
print(len(base['poses']), 'poses,', sum(len(P['keys']) for P in base['poses'].values()), 'keys')
