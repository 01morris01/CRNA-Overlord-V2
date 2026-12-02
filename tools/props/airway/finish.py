"""finish.py: compress a raw export with gltf-transform and check it against what the runtime expects.

   python3 -I tools/props/airway/finish.py RAW.glb OUT.glb [--nodes a,b,c] [--max-tris 15000] [--max-bytes 2000000] [--tex 1024]
                                           [--pack-morphs 1 [--flat-normal-targets name,name] [--u8-attributes _NAME,...]] [--asset-json FILE]

--pack-morphs is for a large mesh with morph targets, which Draco leaves as plain floats and which force its bulky
order-keeping coding: the targets are taken off before compression and put back afterwards in Draco's vertex order as sparse,
quantized accessors (KHR_mesh_quantization: position deltas as normalized int16, 0.03 mm steps; normal deltas as normalized
int8, refitted where a surface turns too far for that range). Needs numpy and the Draco library that ships with Blender.
--flat-normal-targets drops the normal deltas of the named targets (a movement that hardly turns the surface).
--u8-attributes rewrites the named custom vertex attributes (floats in the raw export) as unsigned bytes.
--asset-json merges {"copyright": ..., "extras": {...}} into the file's `asset` (licence and attribution).

Draco geometry, WebP textures (at most --tex px), no simplification, and nothing joined, flattened, instanced or pruned (the
empties are anchors the runtime looks up by name). Prints triangles, bytes, node names, morph targets and the extensions used."""
import json, os, struct, subprocess, sys

def read_glb(path):
    with open(path, 'rb') as f:
        f.read(12); n, _ = struct.unpack('<II', f.read(8)); return json.loads(f.read(n))

def facts(path):
    d = read_glb(path); acc = d.get('accessors', []); tris = 0; morphs = {}
    for m in d.get('meshes', []):
        for p in m['primitives']:
            tris += (acc[p['indices']]['count'] if 'indices' in p else acc[p['attributes']['POSITION']]['count']) // 3
        names = (m.get('extras') or {}).get('targetNames')
        if names: morphs[m.get('name')] = names
    return {'triangles': tris, 'bytes': os.path.getsize(path), 'nodes': [n.get('name') for n in d.get('nodes', [])], 'morphs': morphs,
            'extensions': d.get('extensionsUsed', []), 'materials': [m.get('name') for m in d.get('materials', [])],
            'images': [(i.get('name'), i.get('mimeType')) for i in d.get('images', [])], 'animations': [a.get('name') for a in d.get('animations', [])],
            'skins': len(d.get('skins', []))}

def strip_suffix(path, names):
    """Blender needs unique object names, the runtime wants the same anchor name under each part: rename `in.001` -> `in`."""
    import re
    with open(path, 'rb') as fh: data = fh.read()
    n, _ = struct.unpack('<II', data[12:20]); doc = json.loads(data[20:20 + n]); rest = data[20 + n:]
    for node in doc.get('nodes', []):
        m = re.match(r'^(.*)\.\d{3}$', node.get('name', ''))
        if m and m.group(1) in names: node['name'] = m.group(1)
    js = json.dumps(doc, separators=(',', ':')).encode(); js += b' ' * ((4 - len(js) % 4) % 4)
    out = struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + len(rest)) + struct.pack('<II', len(js), 0x4E4F534A) + js + rest
    with open(path, 'wb') as fh: fh.write(out)


def _glb(path):
    with open(path, 'rb') as fh: data = fh.read()
    n, _ = struct.unpack('<II', data[12:20]); doc = json.loads(data[20:20 + n]); rest = data[20 + n:]; bn = struct.unpack('<I', rest[:4])[0] if rest else 0
    return doc, bytearray(rest[8:8 + bn])


def _write_glb(path, doc, blob):
    blob = bytes(blob) + b'\0' * ((4 - len(blob) % 4) % 4)
    if doc.get('buffers'): doc['buffers'][0]['byteLength'] = len(blob)
    js = json.dumps(doc, separators=(',', ':')).encode(); js += b' ' * ((4 - len(js) % 4) % 4)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + blob)


def set_asset(path, asset_json):
    doc, blob = _glb(path); add = json.load(open(asset_json)); a = doc.setdefault('asset', {})
    if add.get('copyright'): a['copyright'] = add['copyright']
    if add.get('extras'): a.setdefault('extras', {}).update(add['extras'])
    _write_glb(path, doc, blob)


_CT = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}; _NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def _read_accessor(doc, blob, i):
    import numpy as np
    acc = doc['accessors']; bvs = doc['bufferViews']
    def view(bi, dt, count, ncomp, off=0):
        bv = bvs[bi]; size = np.dtype(dt).itemsize * ncomp; st = bv.get('byteStride') or size; o = bv.get('byteOffset', 0) + off
        raw = np.frombuffer(bytes(blob[o:o + st * (count - 1) + size]), dtype=np.uint8); idx = (np.arange(count)[:, None] * st + np.arange(size)[None, :]).ravel()
        return np.frombuffer(raw[idx].tobytes(), dtype=dt).reshape(count, ncomp)
    a = acc[i]; n = _NC[a['type']]; out = np.zeros((a['count'], n), dtype=np.float64)
    if 'bufferView' in a: out[:] = view(a['bufferView'], _CT[a['componentType']], a['count'], n, a.get('byteOffset', 0))
    if 'sparse' in a:
        sp = a['sparse']; ii = view(sp['indices']['bufferView'], _CT[sp['indices']['componentType']], sp['count'], 1, sp['indices'].get('byteOffset', 0)).ravel()
        out[ii] = view(sp['values']['bufferView'], _CT[a['componentType']], sp['count'], n, sp['values'].get('byteOffset', 0))
    return out


def _append_view(doc, blob, arr):
    blob += b'\0' * ((4 - len(blob) % 4) % 4); doc['bufferViews'].append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': arr.nbytes}); blob += arr.tobytes(); return len(doc['bufferViews']) - 1


def u8_attributes(path, names):
    """Rewrite the named custom vertex attributes (exported as floats) as unsigned bytes, which Draco then keeps exactly."""
    import numpy as np
    doc, blob = _glb(path)
    for m in doc['meshes']:
        for p in m['primitives']:
            for k in names:
                if k in p['attributes']:
                    v = np.clip(np.round(_read_accessor(doc, blob, p['attributes'][k])), 0, 255).astype('u1'); bv = _append_view(doc, blob, np.ascontiguousarray(v.ravel()))
                    doc['accessors'].append({'bufferView': bv, 'componentType': 5121, 'count': len(v), 'type': 'SCALAR'}); p['attributes'][k] = len(doc['accessors']) - 1
    _write_glb(path, doc, blob)


def strip_morphs(raw, tmp):
    """Before compression: take the morph targets off every primitive that has them (kept in memory, in the file's vertex
    order) and give each vertex its own number in a custom attribute `_ORIG`. Without targets Draco may reorder the vertices
    (its edgebreaker coding, several times smaller than the order-keeping one it must use when targets are present);
    `_ORIG` comes back out of the Draco stream in the new order, which is how restore_morphs puts the targets back."""
    import numpy as np
    doc, blob = _glb(raw); saved = {}; dead = set()
    for m in doc['meshes']:
        for pi, p in enumerate(m['primitives']):
            if not p.get('targets'): continue
            n = doc['accessors'][p['attributes']['POSITION']]['count']; assert n < 65536, 'more than 65535 vertices'
            saved[(m.get('name'), pi)] = {'targets': [{k: _read_accessor(doc, blob, v) for k, v in t.items()} for t in p['targets']], 'weights': m.get('weights'), 'normal': _read_accessor(doc, blob, p['attributes']['NORMAL']) if 'NORMAL' in p['attributes'] else None, 'names': (m.get('extras') or {}).get('targetNames') or []}
            dead.update(v for t in p['targets'] for v in t.values()); del p['targets']; m.pop('weights', None)
            bv = _append_view(doc, blob, np.arange(n, dtype='<u2')); doc['accessors'].append({'bufferView': bv, 'componentType': 5123, 'count': n, 'type': 'SCALAR'}); p['attributes']['_ORIG'] = len(doc['accessors']) - 1
    # drop the accessors the targets used (the compressor is told not to prune, so it would carry them along)
    keep = [i for i in range(len(doc['accessors'])) if i not in dead]; re = {o: n for n, o in enumerate(keep)}; doc['accessors'] = [doc['accessors'][i] for i in keep]
    for m in doc['meshes']:
        for p in m['primitives']:
            p['attributes'] = {k: re[v] for k, v in p['attributes'].items()}
            if 'indices' in p: p['indices'] = re[p['indices']]
            for t in p.get('targets', []):
                for k in t: t[k] = re[t[k]]
    for a in doc.get('animations', []):
        for sm in a['samplers']: sm['input'] = re[sm['input']]; sm['output'] = re[sm['output']]
    for sk in doc.get('skins', []):
        if 'inverseBindMatrices' in sk: sk['inverseBindMatrices'] = re[sk['inverseBindMatrices']]
    _write_glb(tmp, doc, blob); return saved


def _draco_order(doc, blob, prim):
    """The original vertex number of each decoded Draco vertex, read from `_ORIG` with the Draco library Blender ships."""
    import numpy as np, shutil, glob
    from ctypes import cdll, c_void_p, c_bool, c_size_t, c_uint32, c_char_p, create_string_buffer
    ext = prim['extensions']['KHR_draco_mesh_compression']; bv = doc['bufferViews'][ext['bufferView']]; data = bytes(blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])
    exe = os.path.realpath(shutil.which('blender') or ''); libs = glob.glob('/Applications/Blender.app/Contents/Resources/*/scripts/addons_core/io_scene_gltf2/libextern_draco.*') + glob.glob(os.path.join(os.path.dirname(exe), '*', 'scripts', 'addons_core', 'io_scene_gltf2', 'libextern_draco.*'))
    if os.environ.get('BLENDER_DRACO_LIB'): libs = [os.environ['BLENDER_DRACO_LIB']]
    if not libs: raise SystemExit('the Draco library that ships with Blender was not found (set BLENDER_DRACO_LIB)')
    dll = cdll.LoadLibrary(libs[0])
    dll.decoderCreate.restype = c_void_p; dll.decoderCreate.argtypes = []; dll.decoderRelease.restype = None; dll.decoderRelease.argtypes = [c_void_p]
    dll.decoderDecode.restype = c_bool; dll.decoderDecode.argtypes = [c_void_p, c_void_p, c_size_t]; dll.decoderReadAttribute.restype = c_bool; dll.decoderReadAttribute.argtypes = [c_void_p, c_uint32, c_size_t, c_char_p]
    dll.decoderGetVertexCount.restype = c_uint32; dll.decoderGetVertexCount.argtypes = [c_void_p]; dll.decoderGetAttributeByteLength.restype = c_size_t; dll.decoderGetAttributeByteLength.argtypes = [c_void_p, c_uint32]
    dll.decoderCopyAttribute.restype = None; dll.decoderCopyAttribute.argtypes = [c_void_p, c_uint32, c_void_p]
    d = dll.decoderCreate()
    try:
        if not dll.decoderDecode(d, data, len(data)): raise SystemExit('Draco decode failed')
        aid = ext['attributes']['_ORIG']
        if not dll.decoderReadAttribute(d, aid, 5123, b'SCALAR'): raise SystemExit('Draco: _ORIG could not be read')
        buf = create_string_buffer(dll.decoderGetAttributeByteLength(d, aid)); dll.decoderCopyAttribute(d, aid, buf); order = np.frombuffer(buf.raw, dtype='<u2').astype(np.int64)
        assert len(order) == dll.decoderGetVertexCount(d)
    finally: dll.decoderRelease(d)
    return order


def restore_morphs(path, saved, flat=()):
    """After compression: put the morph targets back in Draco's vertex order, as sparse quantized accessors."""
    import numpy as np
    doc, blob = _glb(path); report = {}
    for m in doc['meshes']:
        for pi, p in enumerate(m['primitives']):
            sv = saved.get((m.get('name'), pi))
            if not sv: continue
            order = _draco_order(doc, blob, p); n = len(order)
            n0 = len(sv['targets'][0]['POSITION'])
            if sorted(set(order.tolist())) != list(range(n0)): raise SystemExit('Draco dropped vertices (%d decoded, %d distinct, %d original): the morph targets cannot be put back' % (n, len(set(order.tolist())), n0))
            for v in p['attributes'].values(): doc['accessors'][v]['count'] = n          # edgebreaker splits a few non-manifold vertices
            p['attributes'].pop('_ORIG'); p['extensions']['KHR_draco_mesh_compression']['attributes'].pop('_ORIG')
            p['targets'] = []
            for ti, t in enumerate(sv['targets']):
                name = sv['names'][ti] if ti < len(sv['names']) else str(ti); rep = report.setdefault(name, {'vertices': n}); tgt = {}
                for k, arr in t.items():
                    dlt = arr[order]
                    if k == 'POSITION': q = np.clip(np.round(dlt * 32767.0), -32767, 32767).astype('<i2'); ct = 5122
                    else:
                        # The format holds each component of a normal's change only within +-1, and a surface that turns far over
                        # needs more. Only the DIRECTION of base + change matters, so the change is rewritten as t * new - base,
                        # with t (at most 1) the largest that fits: at weight 1 the normal is exact, in between it lags a little.
                        n0 = sv['normal'][order]; n1 = n0 + dlt; n1 /= np.maximum(np.linalg.norm(n1, axis=1), 1e-9)[:, None]
                        with np.errstate(divide='ignore', invalid='ignore'):
                            lim = np.where(n1 > 1e-6, (1.0 + n0) / n1, np.where(n1 < -1e-6, (1.0 - n0) / -n1, np.inf))
                        tt = np.clip(lim.min(axis=1) * 0.98, 0.12, 1.0); dq = n1 * tt[:, None] - n0
                        q = np.clip(np.round(dq * 127.0), -127, 127).astype('i1'); ct = 5120; rep['normals_refit'] = int((tt < 0.999).sum()); rep['normals_refit_floor'] = int((tt <= 0.1201).sum())
                        if name in flat: q[:] = 0
                        q[np.abs(q).max(axis=1) < 3] = 0
                    idx = np.nonzero(np.abs(q).max(axis=1) > 0)[0]
                    if len(idx) == 0: idx = np.array([0])
                    rep['moved' if k == 'POSITION' else 'turned'] = int(len(idx))
                    iv = _append_view(doc, blob, idx.astype('<u2')); vv = _append_view(doc, blob, np.ascontiguousarray(q[idx]))
                    a = {'componentType': ct, 'normalized': True, 'count': n, 'type': 'VEC3', 'sparse': {'count': int(len(idx)), 'indices': {'bufferView': iv, 'componentType': 5123}, 'values': {'bufferView': vv}}}
                    if k == 'POSITION': a['min'] = [int(min(0, c)) for c in q.min(axis=0)]; a['max'] = [int(max(0, c)) for c in q.max(axis=0)]
                    doc['accessors'].append(a); tgt[k] = len(doc['accessors']) - 1
                p['targets'].append(tgt)
            if sv['weights'] is not None: m['weights'] = sv['weights']
            if sv['names']: m.setdefault('extras', {})['targetNames'] = sv['names']
    for key in ('extensionsUsed', 'extensionsRequired'):
        if 'KHR_mesh_quantization' not in doc.setdefault(key, []): doc[key].append('KHR_mesh_quantization')
    _write_glb(path, doc, blob); return report


def main():
    a = sys.argv[1:]; raw, out = a[0], a[1]; opts = {}
    i = 2
    while i < len(a): opts[a[i].lstrip('-')] = a[i + 1]; i += 2
    tex = opts.get('tex', '1024'); saved = None
    if opts.get('pack-morphs'): tmp = out + '.nomorph.glb'; saved = strip_morphs(raw, tmp); src = tmp
    else: src = raw
    if opts.get('u8-attributes'):
        assert saved is not None, '--u8-attributes needs --pack-morphs (it rewrites the temporary copy)'
        u8_attributes(src, [n for n in opts['u8-attributes'].split(',') if n])
    cmd = ['npx', '-y', '@gltf-transform/cli@4', 'optimize', src, out, '--compress', opts.get('compress', 'draco'), '--texture-compress', 'webp', '--texture-size', tex,
           '--simplify', 'false', '--join', 'false', '--flatten', 'false', '--instance', 'false', '--palette', 'false', '--prune', 'false', '--prune-attributes', 'false']
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: print(r.stdout[-3000:], r.stderr[-3000:]); raise SystemExit('gltf-transform failed')
    if opts.get('strip-suffix'):
        strip_suffix(out, set(opts['strip-suffix'].split(',')))
    packed = None
    if saved is not None: os.remove(src); packed = restore_morphs(out, saved, set(n for n in opts.get('flat-normal-targets', '').split(',') if n))
    if opts.get('asset-json'): set_asset(out, opts['asset-json'])
    f = facts(out); bad = []
    if packed is not None: f['packed_morphs'] = packed
    want = [n for n in opts.get('nodes', '').split(',') if n]
    for n in want:
        if n not in f['nodes']: bad.append('missing node ' + n)
    if f['triangles'] > int(opts.get('max-tris', 15000)): bad.append('%d triangles' % f['triangles'])
    if f['bytes'] > int(opts.get('max-bytes', 2_000_000)): bad.append('%d bytes' % f['bytes'])
    f['raw_bytes'] = os.path.getsize(raw); f['problems'] = bad
    print(json.dumps(f))
    if bad: print('PROBLEMS', bad)

if __name__ == '__main__':
    main()
