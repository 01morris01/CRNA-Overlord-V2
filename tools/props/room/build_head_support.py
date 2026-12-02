"""build_head_support.py: a foam head support for the operating table: a block of foam with a dish for the back of the head.
   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/props/room/build_head_support.py -- OUT_DIR
   then: sh tools/props/room/finish.sh OUT_DIR assets/models/room head_support

Owner, 2 Dec 2026: "missing head support": the patient's head lay on the bare steel head plate.

What it is: a rounded block of open-cell foam with a dish cut into its top for the back of the head, the rim lower toward
the neck. EVERY DIMENSION IS ASSUMED (chosen to sit under the generated figures' heads; not measured from any maker's
product): 220 mm across, 250 mm along the table, 50 mm high at the rim, 22 mm high at the neck side, the dish 170 x 190 mm.
No claim is made about head height, neck angle or any position for airway work; the figure's head is NOT moved for it.
In the game (world/js/or_head.js) the dish is pressed down to the head that lies in it, point by point, as foam gives
under a head, so the head rests on it without passing through it; this file is the foam before anyone lies on it.

Frame (meters, glTF, +Y up, exported without axis conversion as tools/props/bedside/kit.py does): the origin is on the
table under the middle of the dish, -Z toward the top of the head, +Z toward the feet. One mesh, `head_support_foam`, under
the node `head_support`. The game takes the points whose normal faces up as the top (the points that may be pressed
down). Material `foam_headrest` with a small repeating relief picture made here."""
import bpy, bmesh, math, os, sys, json
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'bedside'))
import kit

OUT = kit.args()[0]; os.makedirs(OUT, exist_ok=True)
MM = 0.001
W, L, H_RIM, H_NECK, H_MIN = 220 * MM, 250 * MM, 50 * MM, 22 * MM, 7 * MM      # across, along, rim height, rim height at the neck side, foam left under the middle of the dish
DISH_A, DISH_B = 85 * MM, 95 * MM                                               # the dish's half axes, across and along
CORNER, EDGE = 38 * MM, 9 * MM                                                  # the block's corner radius seen from above; the rounding of its top edge
NX, NZ = 44, 50
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1.0, max(0.0, (x - a) / (b - a))))


def inside(x, z):
    """Distance inside the block's outline seen from above (a rounded rectangle), negative outside."""
    qx, qz = abs(x) - (W / 2 - CORNER), abs(z) - (L / 2 - CORNER)
    return CORNER - (math.hypot(max(qx, 0), max(qz, 0)) + min(max(qx, qz), 0))


def top(x, z):
    rim = H_RIM - (H_RIM - H_NECK) * sm(0.02, 0.105, z)                         # lower toward the neck
    r = math.hypot(x / DISH_A, z / DISH_B)
    h = H_MIN + (rim - H_MIN) * sm(0.0, 1.0, r) ** 1.15                          # the dish
    d = inside(x, z)
    if d < EDGE:                                                                # the top edge is rounded
        t = max(0.0, d) / EDGE
        h -= EDGE * (1 - math.sqrt(max(0.0, 1 - (1 - t) ** 2)))
    return max(h, 0.004)


item = kit.Item('head_support', 'Foam head support for the operating table (dimensions assumed)', source={'title': 'Foam head support', 'author': 'built for this project (tools/props/room/build_head_support.py)', 'licence': 'project work, no third-party geometry', 'url': None, 'via': None})      # (begins with an empty scene)
bm = bmesh.new()
col = bm.loops.layers.color.new('Col')
uvl = bm.loops.layers.uv.new('UVMap')
# a net over the outline: a square net squeezed onto the rounded rectangle, so its outer ring lies on the outline
grid = {}
for i in range(NX + 1):
    for j in range(NZ + 1):
        u, v = -1 + 2 * i / NX, -1 + 2 * j / NZ
        x, z = u * W / 2, v * L / 2
        d = inside(x, z)
        if d < 0:                                                               # pull a corner point in onto the outline
            cx, cz = math.copysign(W / 2 - CORNER, x), math.copysign(L / 2 - CORNER, z)
            ln = math.hypot(x - cx, z - cz); x, z = cx + (x - cx) * CORNER / ln, cz + (z - cz) * CORNER / ln
        grid[i, j] = (x, z)
tv = {k: bm.verts.new((x, top(x, z), z)) for k, (x, z) in grid.items()}
bv = {k: bm.verts.new((x * 0.985, 0.0, z * 0.985)) for k, (x, z) in grid.items() if k[0] in (0, NX) or k[1] in (0, NZ)}
faces_top, faces_side = [], []
for i in range(NX):
    for j in range(NZ):
        faces_top.append(bm.faces.new((tv[i, j], tv[i, j + 1], tv[i + 1, j + 1], tv[i + 1, j])))
ring = [(i, 0) for i in range(NX)] + [(NX, j) for j in range(NZ)] + [(i, NZ) for i in range(NX, 0, -1)] + [(0, j) for j in range(NZ, 0, -1)]
for a, b in zip(ring, ring[1:] + ring[:1]):
    faces_side.append(bm.faces.new((tv[a], tv[b], bv[b], bv[a])))
faces_side.append(bm.faces.new([bv[k] for k in reversed(ring)]))               # the underside
bm.normal_update()
if sum(f.normal.y for f in faces_top) < 0:
    for f in bm.faces: f.normal_flip()
    bm.normal_update()
for f in bm.faces:
    is_top = f in set(faces_top)
    for lp in f.loops:
        y = lp.vert.co.y
        lp[col] = (1.0, 1.0, 1.0, 1.0) if is_top else (0.0, 1.0, 1.0, 1.0)
        lp[uvl].uv = (lp.vert.co.x * 9.0, lp.vert.co.z * 9.0) if abs(f.normal.y) > 0.5 else ((math.atan2(lp.vert.co.z, lp.vert.co.x) / math.tau) * 6.0, y * 9.0)

# the foam's relief: open cells, a picture that repeats (11 cm)
rng = np.random.default_rng(5)
N = 128


def blur(a, s):
    f = np.fft.fft2(a); ky = np.fft.fftfreq(N)[:, None]; kx = np.fft.fftfreq(N)[None, :]
    return np.real(np.fft.ifft2(f * np.exp(-2 * (math.pi * s) ** 2 * (kx * kx + ky * ky))))


cells = blur(rng.standard_normal((N, N)), 1.0) - blur(rng.standard_normal((N, N)), 2.4); cells = np.minimum(cells / cells.std(), 0.6)
gy, gx = np.gradient(cells); nx_, ny_, nz_ = -gx * 0.9, gy * 0.9, np.ones_like(cells); ln = np.sqrt(nx_ ** 2 + ny_ ** 2 + nz_ ** 2)
px = np.stack([nx_ / ln * 0.5 + 0.5, ny_ / ln * 0.5 + 0.5, nz_ / ln * 0.5 + 0.5, np.ones_like(cells)], -1)[::-1]
img = bpy.data.images.new('foam_relief', N, N, alpha=False); img.pixels = px.astype(np.float32).ravel().tolist(); img.filepath_raw = os.path.join(OUT, 'foam_relief.png'); img.file_format = 'PNG'; img.save()
img = bpy.data.images.load(os.path.join(OUT, 'foam_relief.png')); img.colorspace_settings.name = 'Non-Color'
m = bpy.data.materials.new('foam_headrest'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (0.20, 0.27, 0.40, 1); b.inputs['Roughness'].default_value = 0.96; b.inputs['Metallic'].default_value = 0.0      # a blue-grey foam (assumed)
t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 1.0
nt.links.new(t.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])

o = item.add('head_support_foam', bm, m, smooth=50, weighted=False)
item.export(OUT, assumed={'width_mm': W / MM, 'length_mm': L / MM, 'rim_height_mm': H_RIM / MM, 'neck_side_height_mm': H_NECK / MM, 'dish_mm': [2 * DISH_A / MM, 2 * DISH_B / MM], 'foam_under_dish_mm': H_MIN / MM},
            note='Every dimension is assumed; not a statement about head height or neck position. world/js/or_head.js presses the dish down to the head that lies in it.')
