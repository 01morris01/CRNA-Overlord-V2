"""build_people.py: build patient figures and keep assets/people/patients.json up to date.
   python3 tools/people/build_people.py p51 p52 p06 p54        (some patients)
   python3 tools/people/build_people.py --all                  (all 56)
   python3 tools/people/build_people.py --manifest             (only re-read the finished files and rewrite patients.json)
   python3 tools/people/build_people.py --chest --all          (only the uncovered chests, tools/people/make_chest.py: <id>.chest.glb for figures already built)
Options: --jobs N (how many at once, default 5), --keep-raw (do not delete the uncompressed files),
         --index PATH (or PEOPLE_INDEX=PATH): build a second set of patients from another schedule file with the fields
         id, age, sex, physiology{ageYears, sex, heightCm, weightKg}, e.g. data/pilot-original/index.json. Only that
         set's ids are built, and patients.json keeps every existing record untouched and gains the new ones.
For each patient: tools/people/patient_specs.py decides the looks, tools/people/make_person.py (in Blender) makes the
figure, tools/people/finish_people.sh compresses it into assets/people/patients/<id>.glb. Then every finished file is
opened again and measured (triangles, bytes, bounding box, morph targets), and patients.json is rewritten from those
measurements and from the landmarks that make_person.py recorded. A patient that fails is reported and left out; the
others are unaffected. Work files go to ~/Developer/overlord-asset-sources/people/work/build (outside the repository)."""
import os, sys, json, struct, subprocess, time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
PEOPLE = os.path.expanduser(os.environ.get('OVERLORD_PEOPLE', '~/Developer/overlord-asset-sources/people'))
WORK = os.path.join(PEOPLE, 'work', 'build')
OUT = os.path.join(REPO, 'assets', 'people', 'patients')
MANIFEST = os.path.join(REPO, 'assets', 'people', 'patients.json')
BLENDER = os.environ.get('BLENDER', '/Applications/Blender.app/Contents/MacOS/Blender')
sys.path.insert(0, HERE)
if '--index' in sys.argv:                                  # must be known before patient_specs decides which schedule to read
    os.environ['PEOPLE_INDEX'] = sys.argv[sys.argv.index('--index') + 1]
SECOND_SET = bool(os.environ.get('PEOPLE_INDEX', '').strip())
import patient_specs


def read_glb(path):
    """The table of contents of a .glb file (its JSON part)."""
    with open(path, 'rb') as f:
        d = f.read(20)
        n = struct.unpack_from('<I', d, 12)[0]
        return json.loads(f.read(n).decode('utf8'))


def measure(path):
    """What can be read from a finished file without decoding its geometry: size, triangles, extent, morph targets, names."""
    doc = read_glb(path)
    acc = doc['accessors']
    lo, hi = [1e9] * 3, [-1e9] * 3
    tris, morphs, meshes = 0, {}, []
    for node in doc['nodes']:
        if 'mesh' not in node:
            continue
        assert not any(k in node for k in ('rotation', 'scale', 'matrix')) and all(abs(v) < 1e-9 for v in node.get('translation', [0, 0, 0])), 'a node is not at the origin: ' + node.get('name', '?')
        m = doc['meshes'][node['mesh']]
        meshes.append(node.get('name', m.get('name')))
        for p in m['primitives']:
            a = acc[p['attributes']['POSITION']]
            lo = [min(x, y) for x, y in zip(lo, a['min'])]; hi = [max(x, y) for x, y in zip(hi, a['max'])]
            tris += acc[p['indices']]['count'] // 3
            if p.get('targets'):
                morphs[node.get('name')] = (m.get('extras') or {}).get('targetNames', [])
    mats = {m['name']: {'alphaMode': m.get('alphaMode', 'OPAQUE'), 'doubleSided': bool(m.get('doubleSided'))} for m in doc.get('materials', [])}
    tex = [(i.get('name'), i.get('mimeType'), doc['bufferViews'][i['bufferView']]['byteLength']) for i in doc.get('images', [])]
    return {'bytes': os.path.getsize(path), 'triangles': tris, 'bboxMin': [round(v, 4) for v in lo], 'bboxMax': [round(v, 4) for v in hi],
            'morphsByMesh': morphs, 'meshes': meshes, 'materials': mats, 'textures': tex, 'extensions': doc.get('extensionsUsed', [])}


def build_one(pid, spec, keep_raw):
    t0 = time.time()
    os.makedirs(WORK, exist_ok=True)
    sp = os.path.join(WORK, pid + '.spec.json')
    json.dump(spec, open(sp, 'w'), indent=1)
    env = dict(os.environ, BLENDER_USER_RESOURCES=os.path.join(PEOPLE, 'blender-user'))
    log = os.path.join(WORK, pid + '.log')
    with open(log, 'w') as lf:
        r = subprocess.run([BLENDER, '-b', '--factory-startup', '--python', os.path.join(HERE, 'make_person.py'), '--', sp, WORK], stdout=lf, stderr=subprocess.STDOUT, env=env)
    raw = os.path.join(WORK, pid + '.raw.glb')
    text = open(log, errors='replace').read()
    if r.returncode != 0 or 'Traceback' in text or not os.path.exists(raw) or f'[{pid}' not in text or 'done' not in text.split(f'[{pid}')[-1]:
        return pid, False, 'make_person failed:\n' + '\n'.join(text.strip().splitlines()[-12:])
    r = subprocess.run(['sh', os.path.join(HERE, 'finish_people.sh'), WORK, OUT, pid], capture_output=True, text=True)
    if r.returncode != 0:
        return pid, False, 'finish failed:\n' + (r.stdout + r.stderr)[-1200:]
    if not keep_raw:
        os.remove(raw)
    notes = [l.split('] ', 1)[1] for l in text.splitlines() if l.startswith(f'[{pid}') and any(k in l for k in ('BUILD', 'POSE', 'LIDS', 'JAW'))]
    return pid, True, f'{time.time() - t0:.0f}s  ' + ' | '.join(n[:95] for n in notes[:2])


def build_chest(pid, spec_fallback):
    """The uncovered chest of a figure that is already built (tools/people/make_chest.py): <id>.chest.glb beside <id>.glb.
    The spec is the one the figure was made from (kept in the work folder), so that it is the same body; that is then
    checked against the landmarks patients.json recorded for the figure, and a chest that is not the same body is refused."""
    t0 = time.time()
    sp = os.path.join(WORK, pid + '.spec.json')
    if not os.path.exists(sp):
        if spec_fallback is None:
            return pid, False, 'no spec'
        json.dump(spec_fallback, open(sp, 'w'), indent=1)
    skin = os.path.join(WORK, pid + '_tex', 'skin.png')
    env = dict(os.environ, BLENDER_USER_RESOURCES=os.path.join(PEOPLE, 'blender-user'))
    log = os.path.join(WORK, pid + '.chest.log')
    with open(log, 'w') as lf:
        r = subprocess.run([BLENDER, '-b', '--factory-startup', '--python', os.path.join(HERE, 'make_chest.py'), '--', sp, WORK, skin], stdout=lf, stderr=subprocess.STDOUT, env=env)
    raw, side = os.path.join(WORK, pid + '.chest.raw.glb'), os.path.join(WORK, pid + '.chest.json')
    text = open(log, errors='replace').read()
    if r.returncode != 0 or 'Traceback' in text or not os.path.exists(raw) or not os.path.exists(side) or 'done' not in text.split(f'[{pid}')[-1]:
        return pid, False, 'make_chest failed:\n' + '\n'.join(text.strip().splitlines()[-12:])
    s = json.load(open(side)); rec = json.load(open(MANIFEST)).get(pid) if os.path.exists(MANIFEST) else None
    if not rec:
        return pid, False, 'no record of the figure in patients.json'
    off = max(abs(a - b) for k, v in s['landmarks'].items() if k in rec['landmarks'] for a, b in zip(v, rec['landmarks'][k]))
    if off > 0.001:
        return pid, False, f'not the same body as the finished figure: a landmark is {off * 1000:.1f} mm away'
    r = subprocess.run(['sh', os.path.join(HERE, 'finish_people.sh'), WORK, OUT, pid + '.chest'], capture_output=True, text=True)
    if r.returncode != 0:
        return pid, False, 'finish failed:\n' + (r.stdout + r.stderr)[-1200:]
    os.remove(raw)
    tone = [l.split('] ', 1)[1] for l in text.splitlines() if l.startswith(f'[{pid}') and 'TONE' in l]
    return pid, True, f'{time.time() - t0:.0f}s  {os.path.getsize(os.path.join(OUT, pid + ".chest.glb"))} bytes, {s["triangles"]} triangles, landmarks within {off * 1000:.2f} mm' + (', towel' if s.get('towel') else '') + ' | ' + ' '.join(tone)[:110]


def write_manifest(specs):
    """patients.json: one record per finished file, keyed by patient id."""
    out = {}
    if SECOND_SET and os.path.exists(MANIFEST):               # a second set is added to the records already there; none of those is re-measured or rewritten
        out = {k: v for k, v in json.load(open(MANIFEST)).items() if k not in specs}
    for pid in sorted(specs):
        glb, side = os.path.join(OUT, pid + '.glb'), os.path.join(WORK, pid + '.json')
        if not (os.path.exists(glb) and os.path.exists(side)):
            continue
        s = json.load(open(side)); m = measure(glb)
        out[pid] = {'file': pid + '.glb', 'heightM': s['heightM'], 'sex': s['sex'], 'ageYears': s['ageYears'], 'source': s['source'],
                    'morphs': sorted({n for v in m['morphsByMesh'].values() for n in v}, key=['eyesClosed', 'jawOpen', 'breathe'].index),
                    'triangles': m['triangles'], 'bytes': m['bytes'], 'landmarks': s['landmarks'], 'headTiltDeg': s['headTiltDeg'],
                    'neckExtensionDeg': s['neckExtensionDeg'], 'headRestGapM': s['headRestGapM'], 'lyingLengthM': s['lyingLengthM'], 'jawOpenM': s['jawOpenM'], 'breatheRiseM': s['breatheRiseM'],
                    'meshes': m['meshes'], 'morphsByMesh': m['morphsByMesh'], 'bboxMin': m['bboxMin'], 'bboxMax': m['bboxMax'],
                    'bmi': s['build']['bmiReached'], 'note': s.get('note', '')}
    out = {k: out[k] for k in sorted(out)}
    os.makedirs(os.path.dirname(MANIFEST), exist_ok=True)
    json.dump(out, open(MANIFEST, 'w'), indent=1)
    return out


if __name__ == '__main__':
    args = sys.argv[1:]
    jobs = int(args[args.index('--jobs') + 1]) if '--jobs' in args else 5
    specs = patient_specs.build()
    skip = {args[args.index(o) + 1] for o in ('--jobs', '--index') if o in args}
    ids = sorted(specs) if '--all' in args else [a for a in args if a in specs and a not in skip]
    if '--chest' in args:                                      # only the uncovered chests; the figures and their records are left as they are, each record gains "chest"
        t0 = time.time(); done = []
        minors = [i for i in ids if float(specs[i].get('ageYears', 99)) < 18]      # a decision made here, not a clinical one: children are not shown with the chest uncovered; they keep the gown
        ids = [i for i in ids if i not in minors]
        if minors:
            print('left in their gowns (under 18): ' + ' '.join(minors))
        with ThreadPoolExecutor(max_workers=jobs) as ex:
            for pid, ok, msg in ex.map(lambda i: build_chest(i, specs.get(i)), ids):
                print(('ok   ' if ok else 'FAIL ') + pid, msg, flush=True)
                if ok:
                    done.append(pid)
        raw = open(MANIFEST).read(); man = json.loads(raw)
        for pid in done:
            man[pid]['chest'] = pid + '.chest.glb'
            side = json.load(open(os.path.join(WORK, pid + '.chest.json')))      # what make_chest.py measured: a woman's figure records how far the towel covers past the marked breasts
            if side.get('towelCover'):
                man[pid]['towelCover'] = side['towelCover']
        open(MANIFEST, 'w').write(json.dumps(man, indent=1) + ('\n' if raw.endswith('\n') else ''))
        print(f'{len(done)} of {len(ids)} chests in {time.time() - t0:.0f}s; patients.json: {sum(1 for v in man.values() if v.get("chest"))} of {len(man)} figures have one')
        sys.exit(0 if len(done) == len(ids) else 1)
    if ids and '--manifest' not in args:
        os.makedirs(OUT, exist_ok=True)
        t0 = time.time()
        with ThreadPoolExecutor(max_workers=jobs) as ex:
            for pid, ok, msg in ex.map(lambda i: build_one(i, specs[i], '--keep-raw' in args), ids):
                print(('ok   ' if ok else 'FAIL ') + pid, msg, flush=True)
        print(f'{len(ids)} patients in {time.time() - t0:.0f}s')
    man = write_manifest(specs)
    tb = [(v['triangles'], v['bytes']) for v in man.values()]
    if tb:
        print(f'patients.json: {len(man)} of {len(specs)} patients; triangles {min(t for t, _ in tb)}..{max(t for t, _ in tb)}; bytes {min(b for _, b in tb)}..{max(b for _, b in tb)}; total {sum(b for _, b in tb) / 1e6:.1f} MB')
