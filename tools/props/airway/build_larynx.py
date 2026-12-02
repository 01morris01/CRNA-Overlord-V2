"""build_larynx.py: the adult airway as it is seen down a laryngoscope blade: ONE continuous lining from the lips to the first
of both main bronchi (mouth, tongue, palate and uvula, pillars, pharynx, vallecula, epiglottis, laryngeal inlet, glottis,
trachea, carina, and the shut oesophagus behind the cricoid), built over the Z-Anatomy skeleton, with Z-Anatomy's own
teeth standing in it. An ASSET only; nothing here drives the game.

   blender -b --factory-startup --python tools/props/airway/build_larynx.py -- ZA_AIRWAY.blend ZA_MOUTH.blend TEXDIR OUTDIR [--grid 0.5]
   python3 -I tools/props/airway/finish.py OUTDIR/larynx_view.raw.glb assets/models/airway/larynx_view.glb --pack-morphs 1 ... (see build_all.sh)

The two .blend files are the small working files made once by extract_larynx_source.py from Z-Anatomy's Startup.blend.
The two laryngoscopes (assets/models/airway/laryngoscope_mac.glb, laryngoscope_miller.glb) are read to seat each blade
and to shape the tongue under it; build them first.

LICENCE: derived from Z-Anatomy / BodyParts3D, so larynx_view.glb is CC BY-SA 4.0 (see assets/models/airway/LICENSE-larynx_view.txt).

WHAT IS FROM WHERE
  Cited (Cooper, "Airway Management", Anesthesia for Medical Students ch. 2; Merck Manual Professional, "Tracheal
  Intubation"): the epiglottis sits just caudal to the tongue base with the vallecula in front of it; a curved blade goes
  in on the right of the tongue, which is deflected left and compressed forward, its tip in the vallecula; lifting there
  raises the epiglottis and shows the arytenoids and posterior commissure, the vocal folds and the vestibular folds; the
  vocal folds make a triangle with its apex at the anterior commissure and its base between the corniculate cartilages;
  the oesophageal inlet lies behind the arytenoids; pressure on the larynx from outside can improve the view. Nothing else
  in this file is a clinical claim.
  Z-Anatomy (measured, true scale and place): the laryngeal cartilages, hyoid, trachea, the carina and the directions of the
  main bronchi, the cervical spine's front, the incisor edges, both dental arches, the teeth themselves (cut at the gum and
  thinned), the hard palate's midline, where the soft palate and uvula hang.
  ENGINEERING / ARTISTIC ASSUMPTIONS (larynx_field.py has the numbers): the head turn standing in for the sniffing position
  (40 degrees at the atlanto-occipital joint), the jaw's pivot and its 20 and 45 mm openings, the eye 350 mm from the mouth,
  EVERY soft-tissue shape and thickness, every colour and texture (generated here, no photographs), and every movement.
  The lining is not a clinical model and has not been clinically reviewed.

FRAME (metres, glTF axes, exported with no axis conversion): origin = the midpoint of the upper incisors' edge, with the
head turned back. The patient is in the ANATOMICAL position (upright): +Y toward the top of the head, +Z toward the
patient's front, +X toward the patient's left. Lay the node down for a supine patient.

NODES  larynx_view (root) > mucosa (the lining; morph targets below; single material, double-sided), teeth_upper,
       teeth_lower (morph target mouth_open, the same movement as the lining's), and the anchors.
MORPHS on `mucosa`, each 0..1 (the rest shape is: mouth open 20 mm, tongue at rest, epiglottis fallen back, folds together):
  epiglottis_lift      0 = the epiglottis fallen back over the inlet; 1 = lifted forward against the tongue base, which is
                       carried forward with it (16 to 25 mm at the hyoid's level: ASSUMED, not cited).
  epiglottis_lift_mid  the in-between corrective of the lift: ALWAYS set it to 4 * t * (1 - t) where t = epiglottis_lift
                       (0 at both ends, 1 at t = 0.5). With it the leaf turns on an arc; without it the leaf is ~12 % short
                       mid-way.
  epiglottis_down      1 = the leaf pressed 9 degrees further back over the inlet (a blade tip too deep, or one that
                       missed the vallecula). Use with epiglottis_lift 0. A small movement: 6 mm at the tip.
  glottis_open         0 = vocal folds together in the midline; 1 = apart (3.8 mm from the midline at the vocal processes:
                       ASSUMED, wider than the Z-Anatomy arytenoids' own place, which the lining matches near 0.6).
  larynx_posterior     the whole larynx carried 3 mm back and 3 mm toward the head, as by pressure on the front of the neck.
  mouth_open           0 = 20 mm between the incisor edges, 1 = 45 mm (set the same weight on teeth_lower).
  tongue_compress      1 = the tongue pressed forward off the line of sight by a blade in the MIDLINE (shaped under the
                       Miller blade seated at `miller_tip_seat`), bulging either side of it.
  tongue_left          with tongue_compress 1: 1 = the tongue as the Macintosh blade leaves it (shaped under that blade
                       seated at `mac_tip_seat`): flat under the spatula, heaped on the patient's left of the flange.
ANCHORS (empties; +Z as stated, else the frame's axes). Those that move with the lift are given at epiglottis_lift = 1 and
  again in the root extras at lift 0: vallecula, epiglottis_tip, mac_tip_seat (where a Macintosh tip sits in the
  vallecula), miller_tip_seat (on the laryngeal face of the epiglottis, 9 mm from its tip). glottis_center (+Z up the
  airway, out of the glottis), anterior_commissure, posterior_commissure, arytenoid_l, arytenoid_r (the corniculate
  tubercles, glottis_open = 1), vocal_process_l, vocal_process_r (glottis_open = 1), esophagus_inlet, esophagus_axis (+Z
  down the oesophagus), cricoid_posterior (the lining over the back of the cricoid lamina), trachea_axis (+Z down the
  trachea), carina, bronchus_r, bronchus_l (+Z down each bronchus), incisors_upper, incisors_lower (mouth_open 1; the
  mouth_open 0 place is in the extras), uvula (its tip), tongue_tip, tongue_base (tongue at rest, mouth_open 1), eye (-Z
  toward the glottis, +Y toward the patient's front, so the epiglottis is at the top of the picture).
STRUCTURE IDS: every vertex of `mucosa` carries the custom attribute _STRUCTURE (unsigned byte): an index into the root
  extras' `structure_ids` list (id_other, id_epiglottis, id_arytenoids, id_folds_posterior, id_folds_anterior, id_trachea,
  id_esophagus_inlet, id_tongue, id_palate_uvula). Same mesh, so it deforms with the same morphs; three.js exposes it as
  geometry.attributes._structure (read it with a `flat` varying in a visibility pass: review_larynx_three.html does)."""
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Vector, Matrix
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import kit, larynx_field as L

ATTRIBUTION = ['Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0', 'BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan']
LICENSE = 'CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)'
TARGET_TRIS = 48000
TOOTH_TRIS = 230
BOX = ((-49.5, -128.0, -134.0), (49.5, 10.0, 152.0))
CARTILAGES = ['Epiglottis', 'Arytenoid cartilage.l', 'Arytenoid cartilage.r', 'Corniculate cartilage.l', 'Corniculate cartilage.r', 'Cricoid cartilage',
              'Thyroid cartilage', 'Hyoid bone', 'Trachea']
TEETH = ['medial incisor', 'lateral incisor', 'canine', 'first premolar', 'second premolar', 'first molar tooth', 'second molar tooth']
U = L.U_M


def srgb(r, g, b): return np.array([c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in (r, g, b)])


def G(p):                     # anat (x, y, Z) mm -> the asset frame, metres
    return Vector((p[0], p[2] - U[1], -(p[1] - U[0]))) * 0.001


def Gd(d): return Vector((d[0], d[2], -d[1]))


def GA(P): return np.stack([P[:, 0], P[:, 2] - U[1], -(P[:, 1] - U[0])], axis=1) * 0.001


def za_verts(name):
    o = bpy.data.objects['ZA_' + name]; a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); a = a.reshape(-1, 3) * 1000.0
    a[:, 2] -= L.Z0; return a


def load_za(blends):
    for blend in blends:
        with bpy.data.libraries.load(blend) as (src, dst): dst.objects = [n for n in src.objects if n not in bpy.data.objects]
    inc = np.concatenate([za_verts('Upper medial incisor.l'), za_verts('Upper medial incisor.r')]); edge = inc[inc[:, 2] < inc[:, 2].min() + 0.5]
    u = (float(edge[:, 1].mean()), float(inc[:, 2].min()))
    inc = np.concatenate([za_verts('Lower medial incisor.l'), za_verts('Lower medial incisor.r')]); edge = inc[inc[:, 2] > inc[:, 2].max() - 0.5]
    lo = (float(edge[:, 1].mean()), float(inc[:, 2].max()))
    assert max(abs(u[0] - L.INC_U[0]), abs(u[1] - L.INC_U[1]), abs(lo[0] - L.INC_L[0]), abs(lo[1] - L.INC_L[1])) < 0.3, ('incisor edges moved', u, lo)
    return u, lo


def cartilage_check():
    """How much of each Z-Anatomy cartilage lies inside the modelled tissue (it all should, bar the trachea's inner face)."""
    out = {}
    for n in CARTILAGES:
        v = za_verts(n); v = v[(v[:, 2] > -110.0) & (v[:, 2] < 70.0)]
        f = L.tissue(v[:, 0], v[:, 1], v[:, 2]); out[n] = {'verts': int(len(v)), 'in_air_pct': round(100.0 * float((f > 0).mean()), 1), 'worst_mm': round(float(f.max()), 2)}
        print('CARTILAGE %-26s %5d verts, %5.1f %% outside the tissue, worst %.2f mm into the air' % (n, len(v), out[n]['in_air_pct'], out[n]['worst_mm']))
    return out


# ---------------------------------------------------------------------------------------------- the blades
def blade_points(kind):
    """Vertices of a finished laryngoscope's blade in its own glTF frame (mm), and its tip (mm)."""
    f = os.path.join(HERE, '..', '..', '..', 'assets', 'models', 'airway', 'laryngoscope_%s.glb' % kind); before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(f)); bpy.context.view_layer.update(); new = [o for o in bpy.data.objects if o not in before]; pts = []; tip = None
    for o in new:
        if o.name.split('.')[0] == 'blade_tip': t = o.matrix_world.translation; tip = np.array([t.x, t.z, -t.y]) * 1000.0
        if o.type == 'MESH' and o.name.split('.')[0] in ('blade', 'lamp'):
            a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); a = a.reshape(-1, 3); M = np.array(o.matrix_world); a = a @ M[:3, :3].T + M[:3, 3]
            pts.append(np.stack([a[:, 0], a[:, 2], -a[:, 1]], axis=1) * 1000.0)
    for o in new: bpy.data.objects.remove(o)
    return np.concatenate(pts), tip


def seat_blade(pts, tip, seat, xwin, target, roof_only=None):
    """Turn the blade about its tip (held at `seat`, anat y, Z) in the sagittal plane until its sight-side face clears the
    line from the eye to the ANTERIOR COMMISSURE (the front edge of what the eye must reach) by `target` mm. Returns (posed points in anat, (forward, handle) unit vectors, degrees from the line)."""
    S = L.S_; ac = np.array([L.Y_AC, 0.4]); out = S['eye'] - ac; reach = float(np.linalg.norm(S['mouth'] - ac)); out /= np.linalg.norm(out); d_in = -out; na = np.array([d_in[1], -d_in[0]])
    if na[0] > 0: na = -na                                       # toward the patient's front
    best = None
    for al in np.arange(-40.0, 40.01, 0.25):
        c, s = math.cos(math.radians(al)), math.sin(math.radians(al)); f = np.array([d_in[0] * c - d_in[1] * s, d_in[0] * s + d_in[1] * c]); h = np.array([f[1], -f[0]])
        if h[0] > 0: h = -h
        loc = pts - tip; yz = seat[None, :] + loc[:, 1:2] * h[None, :] + loc[:, 2:3] * f[None, :]
        along = (yz - ac[None, :]) @ out; sd = (yz - ac[None, :]) @ na
        m = (np.abs(loc[:, 0]) < xwin) & (along > 0) & (along < reach + 12.0)
        if roof_only is not None: m &= pts[:, 1] > roof_only
        v = float(sd[m].min()) if m.any() else 99.0
        if best is None or abs(v - target) < best[0]: best = (abs(v - target), al, f, h, yz, v)
    _, al, f, h, yz, v = best
    return np.concatenate([(pts[:, 0] - tip[0])[:, None], yz], axis=1), (f, h), al, v


def blade_table(P, heap_left):
    """The largest radius (about the tongue's axis) the seated blade leaves the tongue, on a (theta, x) grid."""
    tg = np.arange(-20.0, 200.01, 2.0); xg = np.arange(-34.0, 34.01, 1.0); R = np.full((len(tg), len(xg)), 200.0)
    r, th = L.tongue_polar(P[:, 1], P[:, 2]); i = np.round((th - tg[0]) / 2.0).astype(int); j = np.round(P[:, 0] - xg[0]).astype(int)
    ok = (i >= 0) & (i < len(tg)) & (j >= 0) & (j < len(xg)) & (r < 95.0)
    np.minimum.at(R, (i[ok], j[ok]), r[ok] - 1.0)
    for _ in range(80):                                            # beside and beyond the blade the tongue rises away from it
        for ax, step in ((0, 0.9), (1, 0.6)):
            for sh in (1, -1):
                N = np.roll(R, sh, axis=ax) + (0.22 if (heap_left and ax == 1 and sh == -1) else step)       # Mac: the tongue is held to the left, so it stays low on the right
                if ax == 0: N[0 if sh == 1 else -1, :] = 200.0
                else: N[:, 0 if sh == 1 else -1] = 200.0
                R = np.minimum(R, N)
    for _ in range(12):
        Rp = np.pad(R, 1, mode='edge'); R = (Rp[:-2, 1:-1] + Rp[2:, 1:-1] + Rp[1:-1, :-2] + Rp[1:-1, 2:] + 4 * R) / 8.0
    return tg, xg, R


def pose_matrix(tip_local, seat, f, h):
    """glTF node matrix (asset frame, metres) of a laryngoscope root seated with its blade tip at `seat` (anat y, Z)."""
    X = Gd((1, 0, 0)); Y = Gd((0, h[0], h[1])); Zv = Gd((0, f[0], f[1])); t = G((0.0, seat[0], seat[1])) - (X * tip_local[0] + Y * tip_local[1] + Zv * tip_local[2]) * 0.001
    M = Matrix((X, Y, Zv)).transposed().to_4x4(); M.translation = t; return M


# ---------------------------------------------------------------------------------------------- the lining
def mesh_lining(grid):
    v, q = L.surface_nets(L.tissue, BOX[0], BOX[1], grid)
    t, a = L.mouth_plane(v[:, 1], v[:, 2]); fo = L.face_out(v[:, 0], v[:, 1], v[:, 2])
    fb = L.face_back(t); dead = ((np.abs(fo) < 1.3) & (a < fb + 0.4)) | (a < fb - 1.0) & (np.abs(fo) < 3.0)
    for k in range(3): dead |= (v[:, k] < BOX[0][k] + 0.8 * grid) | (v[:, k] > BOX[1][k] - 0.8 * grid)
    me = bpy.data.meshes.new('mucosa'); me.from_pydata(v.tolist(), [], q.tolist()); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(dead)[0]], context='VERTS')
    seen = set(); best = []                                       # keep the one surface that holds the glottis; drop stray bubbles
    for s in bm.verts:
        if s.index in seen: continue
        comp = [s]; seen.add(s.index); i = 0
        while i < len(comp):
            for e in comp[i].link_edges:
                o = e.other_vert(comp[i])
                if o.index not in seen: seen.add(o.index); comp.append(o)
            i += 1
        if len(comp) > len(best): best = comp
    keep = set(x.index for x in best); bmesh.ops.delete(bm, geom=[x for x in bm.verts if x.index not in keep], context='VERTS')
    inner = [x for x in bm.verts if not x.is_boundary]
    bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    nb = sum(1 for e in bm.edges if e.is_boundary)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('mucosa', me); bpy.context.scene.collection.objects.link(o)
    n0 = sum(len(p.vertices) - 2 for p in me.polygons)
    m = o.modifiers.new('dec', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = min(1.0, TARGET_TRIS / n0); m.use_collapse_triangulate = True
    kit.apply_mods(o)
    for old in [x for x in bpy.data.meshes if x.users == 0]: bpy.data.meshes.remove(old)
    o.data.name = 'mucosa'
    for p in o.data.polygons: p.use_smooth = True
    print('LINING %d triangles before, %d after; %d boundary edges before thinning (the one cut edge behind the face)' % (n0, len(o.data.polygons), nb))
    return o


def coords(o):
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); return a.reshape(-1, 3)


def paint(o, P):
    """Vertex colours for the bake: `col` (linear RGB) and `aux` (R roughness, G how much vessel shows, B papillae)."""
    x, y, Z = P[:, 0], P[:, 1], P[:, 2]; R = L.regions(x, y, Z); n = len(x)
    def mix(c, tgt, w): return c * (1 - w[:, None]) + np.asarray(tgt)[None, :] * w[:, None]
    col = np.tile(srgb(0.66, 0.24, 0.25), (n, 1))                       # pharyngeal wall: the deeper red
    col = mix(col, srgb(0.74, 0.33, 0.33), R['pillar'])
    col = mix(col, srgb(0.78, 0.37, 0.38), R['soft'])
    col = mix(col, srgb(0.88, 0.64, 0.60), R['hard'])
    col = mix(col, srgb(0.86, 0.53, 0.53), R['gum'] * (1 - R['hard'] * 0.4))
    col = mix(col, srgb(0.70, 0.33, 0.33), R['tbase'])
    col = mix(col, srgb(0.82, 0.50, 0.49), R['papil'])
    col = mix(col, srgb(0.88, 0.56, 0.52), 0.75 * R['mound'])
    col = mix(col, srgb(0.66, 0.24, 0.25), 0.8 * R['vestib'])
    col = mix(col, srgb(0.85, 0.56, 0.49), 0.6 * R['leaf'])
    col = mix(col, srgb(0.92, 0.76, 0.62), 0.8 * R['lar_face'])
    col = mix(col, srgb(0.95, 0.88, 0.72), 0.6 * R['rim'])
    col = mix(col, srgb(0.86, 0.60, 0.56), 0.6 * R['subglottis'])
    col = mix(col, srgb(0.80, 0.44, 0.42), R['trachea'])
    col = mix(col, srgb(0.93, 0.84, 0.76), 0.85 * R['ring'])
    col = mix(col, srgb(0.40, 0.10, 0.10), 0.62 * R['recess'])
    col = mix(col, srgb(0.955, 0.945, 0.90), R['cord'])
    col = mix(col, srgb(0.94, 0.90, 0.76), 0.6 * R['vproc'])
    col = mix(col, srgb(0.70, 0.36, 0.36), R['lip'])
    col = mix(col, srgb(0.80, 0.62, 0.52), R['skin'])
    col = col * (1.0 - 0.80 * R['depth'])[:, None]
    wet = np.clip(R['vall'] + R['piri'] + R['postc'] + 0.6 * R['mound'] * L.ss(4.0, 2.0, np.abs(x)), 0, 1)       # where saliva pools
    rough = 0.30 + 0.20 * R['papil'] + 0.06 * R['tbase'] - 0.12 * R['cord'] - 0.05 * R['leaf'] + 0.10 * R['depth'] + 0.06 * R['hard'] + 0.12 * R['lip'] + 0.30 * R['skin'] - 0.20 * wet
    edge = 1.0 - (1.0 - L.ss(0.2, 3.0, L.leaf_edge(x, Z))) * R['leaf']
    vess = np.clip(1.0 - R['cord'] - 0.85 * R['rim'] - R['papil'] - 0.55 * R['tbase'] - 0.75 * R['hard'] - R['skin'] - R['lip'] - 0.6 * R['gum'] - 0.8 * R['depth'] - 0.7 * R['ring'], 0.0, 1.0) * edge
    for name, data in (('col', np.concatenate([col, np.ones((n, 1))], axis=1)), ('aux', np.stack([np.clip(rough, 0.04, 1), vess, R['papil'], np.ones(n)], axis=1))):
        a = o.data.color_attributes.new(name, 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', data.astype(np.float32).ravel())
    return R, vess


# ---------------------------------------------------------------------------------------------- vessels
def grow_vessels(P, vis_vert, seed=7):
    """Branching vessel trees that run ON the lining: walkers step along the surface (re-projected onto the zero of the
    field each step), wander, branch twice, and thin toward their ends and wherever the lining shows no vessels (the free
    edge of the epiglottis, the vocal folds). Returns a list of (points (n,3) anat mm, normals, half-widths mm, strength)."""
    rng = np.random.default_rng(seed); e = 0.15
    def grad(p):
        g = np.empty_like(p)
        for k in range(3):
            d = np.zeros(3); d[k] = e; g[:, k] = L.tissue(*(p + d).T) - L.tissue(*(p - d).T)
        return g / np.maximum(np.linalg.norm(g, axis=1), 1e-9)[:, None]
    def project(p):
        for _ in range(2):
            f = L.tissue(*p.T); p = p - (f / 0.8)[:, None] * grad(p) * 0.8
        return p
    def walk(p, d, steps, step, wander):
        n = len(p); pts = np.empty((steps, n, 3)); nrm = np.empty((steps, n, 3)); k = np.zeros(n); p = project(p)
        for i in range(steps):
            g = grad(p); d = d - (d * g).sum(axis=1)[:, None] * g; d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
            k = 0.86 * k + wander * rng.standard_normal(n); c, s = np.cos(k)[:, None], np.sin(k)[:, None]; d = d * c + np.cross(g, d) * s
            pts[i] = p; nrm[i] = g; p = project(p + d * step)
        return pts, nrm
    def vis(p):
        Rg = L.regions(*p.T); x, y, Z = p.T
        edge = 1.0 - (1.0 - L.ss(0.2, 3.0, L.leaf_edge(x, Z))) * Rg['leaf']
        return np.clip(1.0 - Rg['cord'] - 0.85 * Rg['rim'] - Rg['papil'] - 0.55 * Rg['tbase'] - 0.75 * Rg['hard'] - Rg['skin'] - Rg['lip'] - 0.6 * Rg['gum'] - 0.8 * Rg['depth'] - 0.7 * Rg['ring'], 0.0, 1.0) * edge
    out = []
    w = vis_vert * (P[:, 2] > -100.0); idx = rng.choice(len(P), size=120, replace=False, p=w / w.sum()); p0 = P[idx].copy(); d0 = rng.standard_normal((len(idx), 3))
    gens = [(p0, d0, np.full(len(idx), 0.26), 170, 0.85)]
    for gen, (steps_next, per, shrink) in enumerate(((95, 3, 0.58), (45, 2, 0.55), (0, 0, 0))):
        p, d, w0, steps, strength = gens[gen]; pts, nrm = walk(p, d, steps, 0.36, 0.028 + 0.014 * gen)
        taper = (1.0 - 0.72 * np.linspace(0, 1, steps) ** 1.3)[:, None]; v = vis(pts.reshape(-1, 3)).reshape(steps, -1)
        hw = w0[None, :] * taper * (0.25 + 0.75 * v)
        for j in range(pts.shape[1]): out.append((pts[:, j], nrm[:, j], hw[:, j], strength * v[:, j]))
        if not steps_next: break
        bi = rng.integers(8, steps - 12, size=(per, pts.shape[1])); pj = np.tile(np.arange(pts.shape[1]), per); bi = bi.ravel()
        bp = pts[bi, pj]; tang = pts[np.minimum(bi + 1, steps - 1), pj] - pts[bi, pj]; n = nrm[bi, pj]
        ang = np.radians(rng.uniform(28, 62, len(bp))) * rng.choice([-1, 1], len(bp)); bd = tang * np.cos(ang)[:, None] + np.cross(n, tang) * np.sin(ang)[:, None]
        gens.append((bp, bd, hw[bi, pj] * shrink / np.maximum(0.25 + 0.75 * v[bi, pj], 0.3) * 1.0, steps_next, strength * 0.85))
    return out


def vessel_ribbons(paths):
    """The trees as flat ribbons lying 0.05 mm proud of the lining (asset frame), their strength in a colour attribute."""
    V = []; F = []; C = []
    for pts, nrm, hw, st in paths:
        t = np.gradient(pts, axis=0); b = np.cross(nrm, t); b /= np.maximum(np.linalg.norm(b, axis=1), 1e-9)[:, None]
        l = pts + nrm * 0.05 - b * hw[:, None]; r = pts + nrm * 0.05 + b * hw[:, None]; n0 = len(V) // 1; base = sum(len(a) for a in V)
        V.append(np.concatenate([l, r])); m = len(pts)
        for i in range(m - 1): F.append((base + i, base + i + 1, base + m + i + 1, base + m + i))
        C.append(np.concatenate([st, st]))
    V = np.concatenate(V); C = np.concatenate(C); me = bpy.data.meshes.new('vessels'); me.from_pydata(GA(V).tolist(), [], F); me.update()
    a = me.color_attributes.new('s', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.repeat(C[:, None], 4, axis=1).astype(np.float32).ravel())
    o = bpy.data.objects.new('vessels', me); bpy.context.scene.collection.objects.link(o)
    m = bpy.data.materials.new('vessels'); m.use_nodes = True; nt = m.node_tree; at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 's'; em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(at.outputs['Color'], em.inputs['Color']); nt.links.new(em.outputs[0], [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0].inputs['Surface']); me.materials.append(m)
    return o


# ---------------------------------------------------------------------------------------------- textures
def bake(o, ribbons, texdir, sizes={'color': 2048, 'rough': 512, 'normal': 1024, 'vessel': 2048}):
    """Bake colour, roughness and a tangent-space normal map from the painted regions and generated noise (mottling,
    tongue papillae, wet fine relief), and the vessel trees from their ribbons; then lay the vessels into the colour."""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 6; sc.cycles.use_denoising = False
    m = bpy.data.materials.new('bake'); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; Lk = nt.links.new; b = N['Principled BSDF']; outn = N['Material Output']
    def node(t, **kw):
        n = N.new(t)
        for k, v in kw.items(): setattr(n, k, v)
        return n
    def math_(op, a, b_=None, c=None):
        n = node('ShaderNodeMath', operation=op)
        for i, v in enumerate((a, b_, c)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: Lk(v, n.inputs[i])
        return n.outputs[0]
    tc = node('ShaderNodeTexCoord'); mp = node('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1000, 1000, 1000); Lk(tc.outputs['Object'], mp.inputs['Vector']); mm = mp.outputs['Vector']
    def noise(scale, detail=3.0, rough=0.55):
        n = node('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough; Lk(mm, n.inputs['Vector']); return n
    col = node('ShaderNodeAttribute', attribute_name='col'); aux = node('ShaderNodeAttribute', attribute_name='aux'); sep = node('ShaderNodeSeparateColor'); Lk(aux.outputs['Color'], sep.inputs['Color'])
    mott = noise(0.22); blot = noise(0.07, 2.0); fine = noise(1.6, 2.0); pool = noise(0.35, 1.0)
    pap = node('ShaderNodeTexVoronoi', feature='SMOOTH_F1'); pap.inputs['Scale'].default_value = 1.15; Lk(mm, pap.inputs['Vector'])           # filiform papillae, ~0.9 mm
    fung = node('ShaderNodeTexVoronoi', feature='F1'); fung.inputs['Scale'].default_value = 0.34; Lk(mm, fung.inputs['Vector'])              # the scattered larger, redder ones
    dots = math_('MULTIPLY', math_('SUBTRACT', 1.0, math_('MINIMUM', math_('DIVIDE', fung.outputs['Distance'], 0.22), 1.0)), sep.outputs['Blue'])
    # colour: mottle and broad blotches, papillae paler at their tips, fungiform dots redder
    k = math_('ADD', math_('ADD', 0.80, math_('MULTIPLY', mott.outputs[0], 0.26)), math_('MULTIPLY', blot.outputs[0], 0.14))
    k = math_('ADD', k, math_('MULTIPLY', math_('MULTIPLY', math_('SUBTRACT', 0.45, pap.outputs['Distance']), 0.30), sep.outputs['Blue']))
    sv = node('ShaderNodeVectorMath', operation='SCALE'); Lk(col.outputs['Color'], sv.inputs[0]); Lk(k, sv.inputs['Scale'])
    mixc = node('ShaderNodeMix', data_type='RGBA'); Lk(math_('MULTIPLY', dots, 0.5), mixc.inputs[0]); Lk(sv.outputs['Vector'], mixc.inputs[6]); mixc.inputs[7].default_value = (*srgb(0.74, 0.22, 0.22), 1)
    # roughness: fine variation, and smoother patches where fluid would sit
    rgh = math_('ADD', sep.outputs['Red'], math_('ADD', math_('MULTIPLY', math_('SUBTRACT', fine.outputs[0], 0.5), 0.16), math_('MULTIPLY', math_('SUBTRACT', pool.outputs[0], 0.55), 0.22)))
    # relief
    h = math_('ADD', math_('ADD', math_('MULTIPLY', fine.outputs[0], 0.20), math_('MULTIPLY', mott.outputs[0], 0.14)), math_('MULTIPLY', math_('MULTIPLY', pap.outputs['Distance'], -0.85), sep.outputs['Blue']))
    h = math_('ADD', h, math_('MULTIPLY', dots, 0.30))
    bump = node('ShaderNodeBump'); bump.inputs['Distance'].default_value = 0.0004; bump.inputs['Strength'].default_value = 1.0; Lk(h, bump.inputs['Height'])
    em = node('ShaderNodeEmission'); img_node = node('ShaderNodeTexImage'); N.active = img_node
    o.data.materials.clear(); o.data.materials.append(m)
    out = {}; px = {}
    for name, cs, kind, src in (('color', 'sRGB', 'EMIT', mixc.outputs[2]), ('rough', 'Non-Color', 'EMIT', rgh), ('normal', 'Non-Color', 'NORMAL', None), ('vessel', 'Non-Color', 'S2A', None)):
        im = bpy.data.images.new('larynx_' + name, sizes[name], sizes[name], alpha=False, float_buffer=(name in ('color', 'vessel'))); im.colorspace_settings.name = 'Linear Rec.709' if name == 'color' else cs; img_node.image = im
        for l in list(outn.inputs['Surface'].links): nt.links.remove(l)
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        if kind == 'EMIT': Lk(src, em.inputs['Color']); Lk(em.outputs[0], outn.inputs['Surface']); bpy.ops.object.bake(type='EMIT', margin=max(6, sizes[name] // 90), use_clear=True)
        elif kind == 'NORMAL': Lk(bump.outputs['Normal'], b.inputs['Normal']); Lk(b.outputs[0], outn.inputs['Surface']); bpy.ops.object.bake(type='NORMAL', margin=max(6, sizes[name] // 90), use_clear=True)
        else:
            em.inputs['Color'].default_value = (0, 0, 0, 1); Lk(em.outputs[0], outn.inputs['Surface']); ribbons.select_set(True)
            bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=0.00030, max_ray_distance=0.00060, margin=2, use_clear=True)
        if name in ('color', 'vessel'):
            a = np.empty(sizes[name] * sizes[name] * 4, dtype=np.float32); im.pixels.foreach_get(a); px[name] = a.reshape(sizes[name], sizes[name], 4)
        if name == 'vessel':                                       # lay the trees into the colour: a darker, redder line, soft at its edges
            v = np.clip(px['vessel'][:, :, 0], 0, 1); vp = np.pad(v, 1, mode='edge'); v = 0.5 * v + 0.125 * (vp[:-2, 1:-1] + vp[2:, 1:-1] + vp[1:-1, :-2] + vp[1:-1, 2:])
            c = px['color']; a_ = (0.66 * v)[:, :, None]; c[:, :, :3] = c[:, :, :3] * (1 - a_) + c[:, :, :3] * np.array([0.50, 0.13, 0.15])[None, None, :] * a_
            im2 = bpy.data.images.new('larynx_color_f', sizes['color'], sizes['color'], alpha=False, float_buffer=True); im2.colorspace_settings.name = 'Linear Rec.709'; im2.pixels.foreach_set(c.ravel())
            sc.view_settings.view_transform = 'Standard'; path = os.path.join(texdir, 'larynx_color.png'); im2.file_format = 'PNG'; im2.save_render(path); out['color'] = path; bpy.data.images.remove(im2)
            print('VESSELS cover %.1f %% of the texture' % (100.0 * float((v > 0.2).mean())))
        elif name != 'color':
            path = os.path.join(texdir, 'larynx_%s.png' % name); im.filepath_raw = path; im.file_format = 'PNG'; im.save(); out[name] = path
        if name != 'color': bpy.data.images.remove(im)
    o.data.materials.clear(); bpy.data.materials.remove(m)
    for a in ('col', 'aux'): o.data.color_attributes.remove(o.data.color_attributes[a])
    return out


# ---------------------------------------------------------------------------------------------- teeth
def teeth(enamel):
    """Z-Anatomy's teeth, cut off 3 mm inside the gum and thinned, turned with the head (upper) or with the open jaw (lower).
    Returns (teeth_upper, teeth_lower); the lower set's rest shape is the 20 mm opening, with a mouth_open target."""
    out = []
    for jaw, arch in (('Upper', L.ARCH_U), ('Lower', L.ARCH_L)):
        parts = []
        for kind in TEETH:
            for side in ('l', 'r'):
                src = bpy.data.objects['ZA_%s %s.%s' % (jaw, kind, side)]; bm = bmesh.new(); bm.from_mesh(src.data)
                yc = float(np.mean([v.co.y for v in bm.verts])) * 1000.0; lev = float(np.interp(yc, [r[0] for r in arch], [r[2] for r in arch])) + (3.0 if jaw == 'Upper' else -3.0)
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, (lev + L.Z0) * 0.001), plane_no=(0, 0, 1 if jaw == 'Upper' else -1), clear_outer=True)
                bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])          # the right-hand teeth are mirror copies: their faces come inside out
                me = bpy.data.meshes.new('tooth'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('tooth', me); bpy.context.scene.collection.objects.link(o)
                n0 = sum(len(p.vertices) - 2 for p in me.polygons); m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = min(1.0, TOOTH_TRIS / max(n0, 1)); m.use_collapse_triangulate = True; kit.apply_mods(o); parts.append(o)
        o = kit.join('teeth_' + jaw.lower(), parts); v = coords(o) * 1000.0; v[:, 2] -= L.Z0
        def place(phi):
            y, Z = (v[:, 1], v[:, 2]) if jaw == 'Upper' else L.from_jaw(v[:, 1], v[:, 2], phi)
            y, Z = L.from_head(y, Z); return GA(np.stack([v[:, 0], y, Z], axis=1))
        B = place(L.PHI_MIN); o.data.vertices.foreach_set('co', B.ravel())
        if jaw == 'Lower':
            o.shape_key_add(name='Basis'); k = o.shape_key_add(name='mouth_open', from_mix=False); k.data.foreach_set('co', place(L.PHI_MAX).ravel()); k.slider_min, k.slider_max = 0.0, 1.0; k.value = 0.0
        o.data.materials.clear(); o.data.materials.append(enamel)
        for p in o.data.polygons: p.use_smooth = True
        o.data.update(); out.append(o)
    return out


def build(blends, texdir, outdir, grid):
    kit.reset(); os.makedirs(texdir, exist_ok=True)
    mac_pts, mac_tip = blade_points('mac'); mil_pts, mil_tip = blade_points('miller')
    load_za(blends); S = L.S_
    print('SIGHT upper incisors (y, Z) %s, lower (45 mm) %s; line of sight %.1f degrees from the anatomical vertical; mouth point to glottis %.1f mm; jaw angles %.1f / %.1f degrees' % (np.round(U, 1), np.round(S['lower'], 1), S['alpha'], S['incisors_to_glottis'], L.PHI_MIN, L.PHI_MAX))

    def moved(p, t):
        a = np.array([[p[0]], [p[1]], [p[2]]], dtype=float); dy, dz = L.move_epiglottis(a[0], a[1], a[2], t); return (p[0], p[1] + float(dy[0]), p[2] + float(dz[0]))
    # ---- seat the blades (at full lift) and shape the tongue under each
    zt = L.LEAF_TOP - 9.0
    tip = (0.0, float(L.leaf_y(0.0, L.LEAF_TOP - 0.6)), L.LEAF_TOP - 0.2); val = (0.0, 0.5 * (L.y_tongue(L.VALL_Z + 2.5) + float(L.leaf_y(0.0, L.VALL_Z + 2.5)) - 1.6), L.VALL_Z + 2.5)
    mac_seat = (0.0, val[1] - 0.3, L.VALL_Z + 3.4); mil_seat = (0.0, float(L.leaf_y(0.0, zt)) + 2.4, zt)
    poses = {}; blade_report = {}
    for kind, pts, btip, seat, xwin, target, roof in (('mac', mac_pts, mac_tip, mac_seat, 6.0, 1.0, None), ('miller', mil_pts, mil_tip, mil_seat, 2.5, 1.0, -13.5)):
        poses[kind] = {}
        for lift in (1.0, 0.0):
            s = moved(seat, lift); Pb, (f, h), al, v = seat_blade(pts, btip, np.array(s[1:]), xwin, target, roof)
            poses[kind]['lift_%d' % lift] = [round(float(c), 6) for r in pose_matrix(btip, np.array(s[1:]), f, h) for c in r]
            if lift == 1.0:
                L.BLADE[kind] = blade_table(Pb, kind == 'mac'); blade_report[kind] = {'degrees_from_eye_to_commissure_line': al, 'clear_of_that_line_mm': round(v, 2)}
                print('BLADE %-6s seated at lift 1: turned %.2f degrees from the eye-to-anterior-commissure line, its sight-side face %.2f mm in front of that line' % (kind, al, v))
    check = cartilage_check()
    o = mesh_lining(grid); P = coords(o).copy()                      # anat mm, the modelled pose
    x, y, Z = P[:, 0], P[:, 1], P[:, 2]
    R, vess = paint(o, P); ids = L.structure_id(x, y, Z, R)
    o.data.transform(Matrix(((0.001, 0, 0, 0), (0, 0, 0.001, -U[1] * 0.001), (0, -0.001, 0, U[0] * 0.001), (0, 0, 0, 1))))
    bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(80), island_margin=0.004, area_weight=0.0); bpy.ops.object.mode_set(mode='OBJECT')
    paths = grow_vessels(P, vess); rib = vessel_ribbons(paths); print('VESSELS %d paths, %d ribbon quads' % (len(paths), len(rib.data.polygons)))
    tex = bake(o, rib, texdir); bpy.data.objects.remove(rib)
    mat = kit.material('mucosa_wet', rgb=(1, 1, 1), rough=1.0, specular=0.6, clearcoat=0.55, clearcoat_rough=0.07,
                       emission=(0.5, 0.05, 0.04), emission_strength=0.03,      # a little red glow in the shadows stands in for light scattered under the surface
                       base_tex=kit.image(tex['color'], 'sRGB'), rough_tex=kit.image(tex['rough'], 'Non-Color'), normal_tex=kit.image(tex['normal'], 'Non-Color'), normal_strength=1.0, double_sided=True)
    o.data.materials.append(mat)
    a = o.data.attributes.new('_STRUCTURE', 'FLOAT', 'POINT'); a.data.foreach_set('value', ids.astype(np.float32))

    # ---- the movements, as displacements of the modelled pose (anat mm), then the rest shape and the targets
    zero = np.zeros_like(x)
    E = {t: L.move_epiglottis(x, y, Z, t) for t in (-1.0, 0.0, 0.5, 1.0)}; cx = L.move_glottis_closed(x, y, Z); py, pz = L.move_posterior(x, y, Z)
    wj = L.jaw_weight(x, y, Z); jy, jz = L.move_jaw(x, y, Z, L.PHI_MIN); jy = jy * wj; jz = jz * wj
    tmy, tmz = L.move_tongue(x, y, Z, 'miller'); tcy, tcz = L.move_tongue(x, y, Z, 'mac')
    def D(dx, dy, dz): return np.stack([dx, dz, -dy], axis=1) * 0.001
    B = coords(o) + D(cx, E[0.0][0] + jy, E[0.0][1] + jz)
    o.shape_key_add(name='Basis'); o.data.shape_keys.key_blocks['Basis'].data.foreach_set('co', B.ravel()); o.data.vertices.foreach_set('co', B.ravel())
    targets = (('epiglottis_lift', D(zero, E[1.0][0] - E[0.0][0], E[1.0][1] - E[0.0][1])),
               ('epiglottis_lift_mid', D(zero, E[0.5][0] - 0.5 * (E[0.0][0] + E[1.0][0]), E[0.5][1] - 0.5 * (E[0.0][1] + E[1.0][1]))),
               ('epiglottis_down', D(zero, E[-1.0][0] - E[0.0][0], E[-1.0][1] - E[0.0][1])),
               ('glottis_open', D(-cx, zero, zero)), ('larynx_posterior', D(zero, py, pz)), ('mouth_open', D(zero, -jy, -jz)),
               ('tongue_compress', D(zero, tmy, tmz)), ('tongue_left', D(zero, tcy - tmy, tcz - tmz)))
    for name, d in targets:
        k = o.shape_key_add(name=name, from_mix=False); k.data.foreach_set('co', (B + d).ravel()); k.slider_min, k.slider_max = 0.0, 1.0; k.value = 0.0
        print('MORPH %-20s moves %5d vertices, at most %.1f mm' % (name, int((np.abs(d).max(axis=1) > 3e-5).sum()), 1000.0 * float(np.linalg.norm(d, axis=1).max())))
    o.data.update()
    tu, tl = teeth(kit.material('enamel', rgb=tuple(srgb(0.88, 0.85, 0.76)), rough=0.24, specular=0.5, clearcoat=0.35, clearcoat_rough=0.1))

    item = kit.Item('larynx_view'); item.part('mucosa', o); item.part('teeth_upper', tu); item.part('teeth_lower', tl)
    # ---- anchors
    ary = lambda s: (s * L.CORNICULATE[0], L.CORNICULATE[1], L.CORNICULATE[2] + 2.0)
    trz = -18.0; trc = (0.0, 0.5 * (L.tab(trz, L.LUMEN, 1) + L.tab(trz, L.LUMEN, 2)), trz); trd = Gd((0.0, L.TR_DRIFT, -1.0)).normalized()
    ez = -24.0; ec = (0.0, 0.5 * (L.tab(ez, L.YA, 1) + L.tab(ez, L.PW, 1)) + float(L.drift(ez)), ez)
    cr = (0.0, float(L.tab(-7.0, L.YA, 1)) * 0.0 + (-14.7 + 13.4), -7.0)
    ty, tz = L.TONGUE_C[0] + L._e0[0] * float(L.tongue_rest(np.array([2.0]), np.array([0.0]))[0]), L.TONGUE_C[1] + L._e0[1] * float(L.tongue_rest(np.array([2.0]), np.array([0.0]))[0])
    th_b = np.radians(140.0 * L.TK); rb = float(L.tongue_rest(np.array([140.0 * L.TK]), np.array([0.0]))[0]); bdir = L._e0 * math.cos(th_b) + L._n0 * math.sin(th_b)
    uv = L.from_head(*L.UVULA[1]); car = (L.CARINA[0], L.CARINA[1] - 1.5, L.TRACHEA_END + 6.0 - 7.0)
    A = {'vallecula': G(moved(val, 1.0)), 'epiglottis_tip': G(moved(tip, 1.0)), 'mac_tip_seat': G(moved(mac_seat, 1.0)), 'miller_tip_seat': G(moved(mil_seat, 1.0)),
         'glottis_center': G((0, L.GLOTTIS[0], L.GLOTTIS[1])), 'anterior_commissure': G((0, L.Y_AC, 0.4)), 'posterior_commissure': G((0, L.Y_PC, 0.4)),
         'arytenoid_l': G(ary(1)), 'arytenoid_r': G(ary(-1)), 'vocal_process_l': G((L.XV, L.Y_VP, 0.4)), 'vocal_process_r': G((-L.XV, L.Y_VP, 0.4)),
         'esophagus_inlet': G((0, 0.0, -1.0)), 'esophagus_axis': G(ec), 'cricoid_posterior': G(cr), 'trachea_axis': G(trc), 'carina': G(car),
         'incisors_upper': G((0, U[0], U[1])), 'incisors_lower': G((0, S['lower'][0], S['lower'][1])), 'uvula': G((0.0, float(uv[0]) + 0.5, float(uv[1]) - 2.6)),
         'tongue_tip': G((0.0, ty, tz)), 'tongue_base': G((0.0, L.TONGUE_C[0] + bdir[0] * rb, L.TONGUE_C[1] + bdir[1] * rb)), 'eye': G((0, S['eye'][0], S['eye'][1]))}
    front = (0, 0, 1); out_dir = Gd((0, S['out'][0], S['out'][1])).normalized(); axes = {'eye': out_dir, 'trachea_axis': trd, 'glottis_center': Vector((0, 1, 0)), 'esophagus_axis': Gd((0.0, 0.25, -1.0)).normalized()}
    for side in ('r', 'l'):
        c, d = L.bronchus_axis(side); A['bronchus_' + side] = G(tuple(c + d * 20.0)); axes['bronchus_' + side] = Gd(tuple(d)).normalized()
    for name, at in A.items():
        if name in axes: item.empty(name, at=tuple(at), z=tuple(axes[name]), y=front, size=0.02 if name == 'eye' else 0.01)
        else: item.empty(name, matrix=Matrix.Translation(at))
    r4 = lambda v: [round(float(c), 5) for c in v]
    cx_ary = float(L.move_glottis_closed(np.array([ary(1)[0]]), np.array([ary(1)[1]]), np.array([ary(1)[2]]))[0])
    cx_vp = float(L.move_glottis_closed(np.array([L.XV]), np.array([L.Y_VP]), np.array([0.4]))[0])
    meas = measurements()
    extras = {'license': LICENSE, 'attribution': ATTRIBUTION,
              'derived_from': 'Z-Anatomy Startup.blend (https://github.com/Z-Anatomy/Models-of-human-anatomy): skeleton, cartilages and teeth at true scale; all soft tissue modelled over them (assumptions, see tools/props/airway/build_larynx.py)',
              'frame': 'metres, glTF axes; origin = midpoint of the upper incisors edge (head turned back %g degrees); patient in the anatomical position: +Y cranial, +Z anterior, +X patient left' % L.HEAD_EXT,
              'morphs': {'epiglottis_lift': '0 fallen back over the inlet, 1 lifted with the tongue base', 'epiglottis_lift_mid': 'corrective: always 4*t*(1-t) with t = epiglottis_lift',
                         'epiglottis_down': '1 = pushed back and down over the inlet (use with lift 0)', 'glottis_open': '0 folds together, 1 apart', 'larynx_posterior': '0..1 = 3 mm back and 3 mm cranial',
                         'mouth_open': '0 = 20 mm, 1 = 45 mm between the incisor edges (also on teeth_lower)', 'tongue_compress': '1 = pressed forward under a midline (Miller) blade',
                         'tongue_left': 'with tongue_compress 1: 1 = as the Macintosh blade leaves it, swept to the patient left'},
              'anchors': {k: r4(v) for k, v in A.items()},
              'anchors_at_lift_0': {'vallecula': r4(G(moved(val, 0.0))), 'epiglottis_tip': r4(G(moved(tip, 0.0))), 'mac_tip_seat': r4(G(moved(mac_seat, 0.0))), 'miller_tip_seat': r4(G(moved(mil_seat, 0.0)))},
              'incisors_lower_at_mouth_open_0': r4(G((0, S['lower_min'][0], S['lower_min'][1]))),
              'arytenoid_closed_dx_m': round(cx_ary * 0.001, 5), 'vocal_process_closed_dx_m': round(cx_vp * 0.001, 5),
              'sight_line_deg_from_vertical': round(S['alpha'], 1), 'eye_to_mouth_m': L.EYE_DIST * 0.001,
              'blade_pose': poses, 'blade_pose_note': 'node matrices (16 numbers, row-major, this frame) that seat laryngoscope_mac.glb / laryngoscope_miller.glb roots with the blade tip at mac_tip_seat / miller_tip_seat, at epiglottis_lift 1 and 0',
              'blade_seating': blade_report, 'structure_ids': L.IDS, 'structure_attribute': '_STRUCTURE (per vertex of mucosa, index into structure_ids)',
              'measurements_mm': {k: {'value': [float(c) for c in v[:-1]], 'source': v[-1]} for k, v in meas.items()},
              'z_anatomy_to_asset': {'note': 'NECK structures only: asset = ((x, z, -y)_za_mm - (0, oz, -oy)) / 1000', 'oy_mm': round(float(U[0]), 3), 'oz_mm': round(float(U[1] + L.Z0), 3),
                                     'head_turn_deg': L.HEAD_EXT, 'head_pivot_yz_mm': [L.AO_PIVOT[0], L.AO_PIVOT[1] + L.Z0], 'jaw_pivot_head_yz_mm': [L.JAW_PIVOT[0], L.JAW_PIVOT[1] + L.Z0], 'jaw_deg': [round(L.PHI_MIN, 2), round(L.PHI_MAX, 2)]},
              'cartilage_check': check, 'not_clinically_reviewed': True}
    os.makedirs(outdir, exist_ok=True); raw = os.path.join(outdir, 'larynx_view.raw.glb')
    for k, v in extras.items(): item.root[k] = v
    bpy.ops.object.select_all(action='DESELECT')
    for ob in [item.root] + list(item.root.children_recursive): ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=True, export_yup=False, export_apply=True, export_extras=True, export_morph=True, export_morph_normal=True,
                              export_morph_tangent=False, export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT', export_cameras=False, export_lights=False,
                              export_animations=False, export_skins=True, export_image_format='AUTO', export_try_sparse_sk=False, export_attributes=True)
    json.dump({'copyright': 'CC BY-SA 4.0. ' + '; '.join(ATTRIBUTION), 'extras': {'license': LICENSE, 'attribution': ATTRIBUTION, 'title': 'larynx_view: adult airway lining from the lips to the main bronchi (Overlord)'}},
              open(os.path.join(outdir, 'larynx_view.asset.json'), 'w'))
    json.dump(meas, open(os.path.join(outdir, 'larynx_view.measurements.json'), 'w'), indent=1)
    print('MEASUREMENTS', json.dumps(meas)); print('BUILT', raw, kit.stats([o, tu, tl]), 'triangles')


def measurements():
    """The distances the scale was checked by (mm), each with where it comes from."""
    S = L.S_; ep = za_verts('Epiglottis'); tr = za_verts('Trachea'); hy = za_verts('Hyoid bone'); hb = hy[np.abs(hy[:, 0]) < 5]
    s = tr[np.abs(tr[:, 2] + 60.0) < 2.0]; ac = np.array([L.Y_AC, 0.4]); val = np.array([L.VALL[0], L.VALL[1]])
    cr = za_verts('Cricoid cartilage'); th = za_verts('Thyroid cartilage')
    return {'upper_incisors_to_glottis_centre': [round(float(np.linalg.norm(S['upper'] - S['glottis'])), 1), 'Z-Anatomy skeleton with the ASSUMED 40 degree head turn'],
            'upper_incisors_to_vallecula_floor': [round(float(np.linalg.norm(S['upper'] - val)), 1), 'same; the vallecula floor level is assumed (hyoid body level)'],
            'upper_incisors_to_anterior_commissure': [round(float(np.linalg.norm(S['upper'] - ac)), 1), 'same; the commissure is the inside of the Z-Anatomy thyroid angle'],
            'upper_incisors_to_carina': [round(float(np.hypot(S['upper'][0] - L.CARINA[1], S['upper'][1] - L.CARINA[2])), 1), 'same; carina from Z-Anatomy'],
            'glottis_length_commissure_to_commissure': [round(L.Y_PC - L.Y_AC, 1), 'from Z-Anatomy: thyroid angle to the front of the interarytenoid tissue'],
            'membranous_fold_length': [round(L.Y_VP - L.Y_AC, 1), 'from Z-Anatomy: thyroid angle to the tip of the arytenoid vocal process'],
            'glottis_width_at_vocal_processes_open': [round(2 * L.XV, 1), 'ASSUMED abduction'],
            'epiglottis_cartilage_width': [round(float(ep[:, 0].max() - ep[:, 0].min()), 1), 'from Z-Anatomy'], 'epiglottis_cartilage_height': [round(float(ep[:, 2].max() - ep[:, 2].min()), 1), 'from Z-Anatomy'],
            'epiglottis_width_with_lining': [round(2 * max(r[1] for r in L.LEAF_HW), 1), 'Z-Anatomy plus 0.5 mm of lining (assumed)'],
            'trachea_outer_width_and_depth': [round(float(s[:, 0].max() - s[:, 0].min()), 1), round(float(s[:, 1].max() - s[:, 1].min()), 1), 'from Z-Anatomy, 60 mm below the folds'],
            'trachea_lumen_width_and_depth': [round(2 * 8.6, 1), round(float(L.tab(-60.0, L.LUMEN, 2) - L.tab(-60.0, L.LUMEN, 1)), 1), 'modelled inside it (wall thickness assumed)'],
            'glottis_to_carina': [round(-L.CARINA[2], 1), 'from Z-Anatomy'], 'cricoid_ring_inner_width': [round(float(cr[np.abs(cr[:, 2] + 10) < 1.5][:, 0].max() * 2), 1), 'from Z-Anatomy (outer; the lumen is drawn inside it)'],
            'hyoid_body_back_surface_y_and_levels': [round(float(hb[:, 1].max()), 1), round(float(hb[:, 2].min()), 1), round(float(hb[:, 2].max()), 1), 'from Z-Anatomy (y back of body; Z bottom, top above the folds)'],
            'thyroid_notch_to_chin_head_turned': [round(float(np.hypot(th[np.abs(th[:, 0]) < 1.5][:, 1].min() - L.from_head(*L.from_jaw(-73.7, 22.3, L.PHI_MIN))[0], 5.4 - L.from_head(*L.from_jaw(-73.7, 22.3, L.PHI_MIN))[1])), 1), 'Z-Anatomy thyroid and mandible with the assumed head turn, mouth 20 mm'],
            'mouth_opening': [L.OPEN_MIN, L.OPEN_MAX, 'ASSUMED'], 'eye_to_mouth': [L.EYE_DIST, 'ASSUMED (30 to 40 cm)'], 'eye_to_glottis': [round(L.EYE_DIST + S['incisors_to_glottis'], 1), 'follows'],
            'line_of_sight_from_neck_vertical_deg': [round(S['alpha'], 1), 'follows from the head turn'], 'head_turn_deg': [L.HEAD_EXT, 'ASSUMED']}


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]; grid = float(a[a.index('--grid') + 1]) if '--grid' in a else 0.5
    if os.environ.get('LARYNX_TRIS'): TARGET_TRIS = int(os.environ['LARYNX_TRIS'])
    build(a[:2], a[2], a[3], grid)
