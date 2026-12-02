"""build_larynx.py: the adult upper airway as it is seen down a laryngoscope blade: one continuous mucosal lining from the
tongue base to the trachea, built over the Z-Anatomy laryngeal cartilages. An ASSET only; nothing here drives the game.

   blender -b --factory-startup --python tools/props/airway/build_larynx.py -- ZA_AIRWAY.blend TEXDIR OUTDIR
   python3 -I tools/props/airway/finish.py OUTDIR/larynx_view.raw.glb assets/models/airway/larynx_view.glb --pack-morphs 1 \
          --flat-normal-targets larynx_posterior --asset-json OUTDIR/larynx_view.asset.json --max-tris 60000 --max-bytes 600000

ZA_AIRWAY.blend is the small working file made once by extract_larynx_source.py from Z-Anatomy's Startup.blend.

LICENCE: derived from Z-Anatomy / BodyParts3D, so larynx_view.glb is CC BY-SA 4.0 (see assets/models/airway/LICENSE-larynx_view.txt).

WHAT IS FROM WHERE
  Cited (Cooper, "Airway Management", Anesthesia for Medical Students ch. 2; Merck Manual Professional, "Tracheal
  Intubation"): the epiglottis sits just caudal to the tongue base with the vallecula in front of it; lifting there raises
  the epiglottis and shows the arytenoids and posterior commissure, the vocal folds and the vestibular folds; the vocal
  folds make a triangle with its apex at the anterior commissure and its base between the corniculate cartilages; the
  oesophageal inlet lies behind the arytenoids. Nothing else in this file is a clinical claim.
  Z-Anatomy (measured, true scale and place): the cartilage framework the lining is drawn over (epiglottis, arytenoid,
  corniculate, thyroid, cricoid), the trachea's size and slope, the hyoid, the back wall of the pharynx, the upper incisors.
  The cartilages themselves are NOT in the exported file (they would be hidden under the lining); the build prints how
  much of each lies inside the modelled tissue.
  Known departures the check reports: about a third of the hyoid's vertices and a few of the thyroid's lie in front of
  the drawn tongue base and vallecula, because the tongue base is drawn where a blade holds it (a real blade moves the
  hyoid with it; the skeleton here is not moved); a tenth of each arytenoid shows through at glottis_open 1 (see below).
  ENGINEERING / ARTISTIC ASSUMPTIONS (larynx_field.py has the numbers): every soft-tissue thickness and shape (tongue base
  as a blade would hold it, vallecula and its folds, aryepiglottic folds, cuneiform and corniculate tubercles, arytenoid
  mounds, vestibular folds, ventricle, vocal folds, subglottis, tracheal ring pitch, piriform recesses, the oesophageal
  slit), all colours and textures (generated here, no photographs), the three movements, the head extension that stands
  in for the sniffing position, the mouth opening and the eye point.

FRAME (metres, glTF axes, exported with no axis conversion): origin = the midpoint of the upper incisors' edge, with the
head extended (see larynx_field.HEAD_EXT). The patient is in the ANATOMICAL position (upright): +Y toward the top of the
head, +Z toward the patient's front, +X toward the patient's left. Lay the node down for a supine patient.

NODES  larynx_view (root) > mucosa (the lining; morph targets below; double-sided, so from outside the airway you see the
       back of the lining, not through it), trachea_cap (a dark disc closing the cut trachea)
MORPHS on `mucosa`, each 0..1:
  epiglottis_lift   0 = the epiglottis fallen back over the inlet, hiding the glottis from `eye`; 1 = lifted forward against
                    the tongue base, which the blade carries forward with it. In between the leaf is up to ~12 % short
                    (a straight-line blend of a rotation).
  glottis_open      0 = vocal folds together in the midline; 1 = apart. The abduction is ASSUMED: at 1 the vocal processes
                    are 3.8 mm from the midline, wider than the Z-Anatomy arytenoids' own place (about 2.5 mm), which the
                    lining matches near 0.6. The cartilages are not moved; only the lining is.
  larynx_posterior  the whole larynx carried 3 mm back and 3 mm toward the head, as by pressure on the front of the neck
                    (the back wall of the pharynx, the tongue base and the lower trachea stay).
ANCHORS (empties; +Z as stated, else the frame's axes): vallecula and epiglottis_tip (both at epiglottis_lift = 1; the
  lift = 0 places are in the root extras), glottis_center (+Z up the airway, out of the glottis), anterior_commissure,
  posterior_commissure, arytenoid_l, arytenoid_r (the corniculate tubercles, glottis_open = 1), esophagus_inlet,
  trachea_axis (+Z down the trachea), incisors_upper, incisors_lower (mouth open 40 mm), eye (-Z toward the glottis, +Y
  toward the patient's front, so the epiglottis is at the top of the picture)."""
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Vector, Matrix
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import kit, larynx_field as L

ATTRIBUTION = ['Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0', 'BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan']
LICENSE = 'CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)'
GRID = 0.5                    # mm
TARGET_TRIS = 34000
CUT_TOP, CUT_BOTTOM = 69.0, -60.0
CARTILAGES = ['Epiglottis', 'Arytenoid cartilage.l', 'Arytenoid cartilage.r', 'Corniculate cartilage.l', 'Corniculate cartilage.r', 'Cricoid cartilage',
              'Thyroid cartilage', 'Hyoid bone', 'Trachea']


def srgb(r, g, b): return np.array([c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in (r, g, b)])


def za_verts(name):
    o = bpy.data.objects['ZA_' + name]; a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); a = a.reshape(-1, 3) * 1000.0
    a[:, 2] -= L.Z0; return a


def load_za(blend):
    want = ['ZA_' + n for n in CARTILAGES + ['Upper medial incisor.l', 'Upper medial incisor.r']]
    with bpy.data.libraries.load(blend) as (src, dst): dst.objects = [n for n in src.objects if n in want]
    inc = np.concatenate([za_verts('Upper medial incisor.l'), za_verts('Upper medial incisor.r')]); edge = inc[inc[:, 2] < inc[:, 2].min() + 0.5]
    return (float(edge[:, 1].mean()), float(inc[:, 2].min()))


def cartilage_check():
    """How much of each Z-Anatomy cartilage lies inside the modelled tissue (it all should, bar the trachea's inner face)."""
    out = {}
    for n in CARTILAGES:
        v = za_verts(n); v = v[(v[:, 2] > CUT_BOTTOM) & (v[:, 2] < CUT_TOP)]
        f = L.tissue(v[:, 0], v[:, 1], v[:, 2]); out[n] = {'verts': int(len(v)), 'in_air_pct': round(100.0 * float((f > 0).mean()), 1), 'worst_mm': round(float(f.max()), 2)}
        print('CARTILAGE %-26s %5d verts, %5.1f %% outside the tissue, worst %.2f mm into the air' % (n, len(v), out[n]['in_air_pct'], out[n]['worst_mm']))
    return out


def mesh_lining():
    v, q = L.surface_nets(L.tissue, (-21.5, -78.0, CUT_BOTTOM - 4), (21.5, 8.0, CUT_TOP + 3), GRID)
    me = bpy.data.meshes.new('mucosa'); me.from_pydata(v.tolist(), [], q.tolist()); me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    # keep the one surface that holds the glottis; drop stray bubbles
    seen = set(); best = []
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
    for co, no in (((0, 0, CUT_TOP), (0, 0, 1)), ((0, 0, CUT_BOTTOM), (0, 0, -1))):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True, dist=1e-4)
    inner = [x for x in bm.verts if not x.is_boundary]
    bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('mucosa', me); bpy.context.scene.collection.objects.link(o)
    n0 = sum(len(p.vertices) - 2 for p in me.polygons)
    m = o.modifiers.new('dec', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = min(1.0, TARGET_TRIS / n0); m.use_collapse_triangulate = True
    kit.apply_mods(o)
    for old in [x for x in bpy.data.meshes if x.users == 0]: bpy.data.meshes.remove(old)
    o.data.name = 'mucosa'
    for p in o.data.polygons: p.use_smooth = True
    print('LINING %d triangles before, %d after' % (n0, len(o.data.polygons)))
    return o


def coords(o):
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); return a.reshape(-1, 3)


def paint(o, P):
    """Vertex colours for the bake: `col` (linear RGB) and `aux` (R roughness, G how much vessel shows, B how lumpy)."""
    x, y, Z = P[:, 0], P[:, 1], P[:, 2]; R = L.regions(x, y, Z); n = len(x)
    def mix(c, tgt, w): return c * (1 - w[:, None]) + np.asarray(tgt)[None, :] * w[:, None]
    col = np.tile(srgb(0.78, 0.36, 0.34), (n, 1))
    col = mix(col, srgb(0.70, 0.29, 0.29), R['tongue'])
    col = mix(col, srgb(0.86, 0.50, 0.46), 0.45 * R['mound'])
    col = mix(col, srgb(0.87, 0.58, 0.50), 0.5 * R['leaf'])
    col = mix(col, srgb(0.93, 0.83, 0.66), 0.6 * R['rim'])
    col = mix(col, srgb(0.86, 0.60, 0.56), 0.6 * R['subglottis'])
    col = mix(col, srgb(0.76, 0.40, 0.38), R['trachea'])
    col = mix(col, srgb(0.90, 0.76, 0.68), 0.8 * R['ring'])
    col = mix(col, srgb(0.42, 0.10, 0.10), 0.7 * R['recess'])
    col = mix(col, srgb(0.95, 0.93, 0.88), R['cord'])
    col = col * (1.0 - 0.72 * R['depth'])[:, None]
    rough = 0.24 + 0.22 * R['tongue'] - 0.08 * R['cord'] - 0.04 * R['leaf'] + 0.10 * R['depth']
    vess = np.clip(1.0 - R['cord'] - 0.6 * R['rim'] - 0.5 * R['tongue'] - 0.7 * R['depth'], 0.0, 1.0) * (1.0 + 0.4 * R['leaf'])
    lump = R['tongue']
    for name, data in (('col', np.concatenate([col, np.ones((n, 1))], axis=1)), ('aux', np.stack([rough, np.clip(vess, 0, 1), lump, np.ones(n)], axis=1))):
        a = o.data.color_attributes.new(name, 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', data.astype(np.float32).ravel())
    return R


def bake(o, texdir, sizes={'color': 1024, 'rough': 512, 'normal': 768}):
    """Bake colour, roughness and a tangent-space normal map from generated noise: mottling, faint vessels, wet fine relief."""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 8; sc.cycles.use_denoising = False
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
    mott = noise(0.30); fine = noise(1.5, 2.0); warp = noise(0.10, 2.0)
    def vessels(scale, width, gate_scale):
        # wandering lines: the level lines of a warped noise, broken up by a second noise
        add = node('ShaderNodeVectorMath', operation='ADD'); sc_ = node('ShaderNodeVectorMath', operation='SCALE'); sc_.inputs['Scale'].default_value = 9.0
        Lk(warp.outputs[1], sc_.inputs[0]); Lk(mm, add.inputs[0]); Lk(sc_.outputs['Vector'], add.inputs[1])
        v = node('ShaderNodeTexNoise'); v.inputs['Scale'].default_value = scale; v.inputs['Detail'].default_value = 1.5; v.inputs['Roughness'].default_value = 0.45; Lk(add.outputs['Vector'], v.inputs['Vector'])
        line = math_('SUBTRACT', 1.0, math_('MINIMUM', math_('DIVIDE', math_('ABSOLUTE', math_('SUBTRACT', v.outputs[0], 0.5)), width), 1.0))
        gate = noise(gate_scale, 1.0); cl = node('ShaderNodeClamp'); Lk(math_('MULTIPLY', math_('SUBTRACT', gate.outputs[0], 0.5), 8.0), cl.inputs['Value'])
        return math_('MULTIPLY', math_('POWER', line, 1.5), cl.outputs[0])
    v1 = vessels(0.085, 0.016, 0.07); v2 = vessels(0.21, 0.022, 0.11)
    vess = math_('MULTIPLY', math_('MINIMUM', math_('ADD', v1, math_('MULTIPLY', v2, 0.75)), 1.0), sep.outputs['Green'])
    # colour
    k = math_('ADD', 0.86, math_('MULTIPLY', mott.outputs[0], 0.28)); sv = node('ShaderNodeVectorMath', operation='SCALE'); Lk(col.outputs['Color'], sv.inputs[0]); Lk(k, sv.inputs['Scale'])
    mixc = node('ShaderNodeMix', data_type='RGBA'); Lk(math_('MULTIPLY', vess, 0.62), mixc.inputs[0]); Lk(sv.outputs['Vector'], mixc.inputs[6]); mixc.inputs[7].default_value = (*srgb(0.42, 0.05, 0.06), 1)
    # roughness
    rgh = math_('ADD', sep.outputs['Red'], math_('MULTIPLY', math_('SUBTRACT', fine.outputs[0], 0.5), 0.14))
    # relief
    pap = node('ShaderNodeTexVoronoi', feature='SMOOTH_F1'); pap.inputs['Scale'].default_value = 0.55; Lk(mm, pap.inputs['Vector'])
    h = math_('ADD', math_('ADD', math_('MULTIPLY', fine.outputs[0], 0.22), math_('MULTIPLY', mott.outputs[0], 0.12)), math_('ADD', math_('MULTIPLY', vess, 0.10), math_('MULTIPLY', math_('MULTIPLY', pap.outputs['Distance'], -0.35), sep.outputs['Blue'])))
    bump = node('ShaderNodeBump'); bump.inputs['Distance'].default_value = 0.0004; bump.inputs['Strength'].default_value = 1.0; Lk(h, bump.inputs['Height'])
    em = node('ShaderNodeEmission'); img_node = node('ShaderNodeTexImage'); N.active = img_node
    o.data.materials.clear(); o.data.materials.append(m)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    out = {}
    for name, cs, kind, src in (('color', 'sRGB', 'EMIT', mixc.outputs[2]), ('rough', 'Non-Color', 'EMIT', rgh), ('normal', 'Non-Color', 'NORMAL', None)):
        im = bpy.data.images.new('larynx_' + name, sizes[name], sizes[name], alpha=False); im.colorspace_settings.name = cs; img_node.image = im
        for l in list(outn.inputs['Surface'].links): nt.links.remove(l)
        if kind == 'EMIT': Lk(src, em.inputs['Color']); Lk(em.outputs[0], outn.inputs['Surface'])
        else: Lk(bump.outputs['Normal'], b.inputs['Normal']); Lk(b.outputs[0], outn.inputs['Surface'])
        bpy.ops.object.bake(type=kind, margin=max(6, sizes[name] // 90), use_clear=True)
        path = os.path.join(texdir, 'larynx_%s.png' % name); im.filepath_raw = path; im.file_format = 'PNG'; im.save(); out[name] = path; bpy.data.images.remove(im)
    o.data.materials.clear(); bpy.data.materials.remove(m)
    for a in ('col', 'aux'): o.data.color_attributes.remove(o.data.color_attributes[a])
    return out


def build(blend, texdir, outdir):
    kit.reset(); os.makedirs(texdir, exist_ok=True)
    inc = load_za(blend); S = L.sight(inc); U = S['upper']
    def G(p):                 # anat (x, y, Z) mm -> the asset frame, metres
        return Vector((p[0], p[2] - U[1], -(p[1] - U[0]))) * 0.001
    def Gd(d): return Vector((d[0], d[2], -d[1]))
    print('SIGHT upper incisors (y, Z) %s; line of sight %.1f degrees from the anatomical vertical' % (np.round(U, 1), S['alpha']))
    check = cartilage_check()
    o = mesh_lining(); P = coords(o).copy()                          # anat mm, the modelled pose: folds apart, leaf as Z-Anatomy has it
    paint(o, P)
    o.data.transform(Matrix(((0.001, 0, 0, 0), (0, 0, 0.001, -U[1] * 0.001), (0, -0.001, 0, U[0] * 0.001), (0, 0, 0, 1))))
    bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(80), island_margin=0.006, area_weight=0.0); bpy.ops.object.mode_set(mode='OBJECT')
    tex = bake(o, texdir)
    mat = kit.material('mucosa_wet', rgb=(1, 1, 1), rough=1.0, specular=0.6, clearcoat=0.55, clearcoat_rough=0.07,
                       base_tex=kit.image(tex['color'], 'sRGB'), rough_tex=kit.image(tex['rough'], 'Non-Color'), normal_tex=kit.image(tex['normal'], 'Non-Color'), normal_strength=1.0, double_sided=True)
    o.data.materials.append(mat)

    # ---- the three movements, as displacements of the modelled pose
    x, y, Z = P[:, 0], P[:, 1], P[:, 2]
    fy, fz = L.move_epiglottis(x, y, Z, False); ly, lz = L.move_epiglottis(x, y, Z, True); cx = L.move_glottis_closed(x, y, Z); py, pz = L.move_posterior(x, y, Z)
    zero = np.zeros_like(x)
    def D(dx, dy, dz): return np.stack([dx, dz, -dy], axis=1) * 0.001
    B = coords(o) + D(cx, fy, fz)                                    # exported rest shape: folds together, epiglottis fallen
    o.shape_key_add(name='Basis'); o.data.shape_keys.key_blocks['Basis'].data.foreach_set('co', B.ravel()); o.data.vertices.foreach_set('co', B.ravel())
    for name, d in (('epiglottis_lift', D(zero, ly - fy, lz - fz)), ('glottis_open', D(-cx, zero, zero)), ('larynx_posterior', D(zero, py, pz))):
        k = o.shape_key_add(name=name, from_mix=False); k.data.foreach_set('co', (B + d).ravel()); k.slider_min, k.slider_max = 0.0, 1.0
    o.data.update()

    # ---- the dark end of the trachea
    yb = 0.5 * (L.tab(CUT_BOTTOM, L.LUMEN, 1) + L.tab(CUT_BOTTOM, L.LUMEN, 2)); c0 = G((0, yb, CUT_BOTTOM - 0.6))
    cap = kit.lathe('trachea_cap', [(0.0, 0.0), (0.016, 0.0)], seg=24, mat=kit.material('trachea_dark', rgb=(0.012, 0.004, 0.004), rough=0.9), sharp_deg=None)
    for p in cap.data.polygons:
        if p.normal.y < 0: p.flip()
    cap.data.transform(Matrix.Translation(c0))

    item = kit.Item('larynx_view'); item.part('mucosa', o); item.part('trachea_cap', cap)
    # ---- anchors
    def moved(p, lifted):
        a = np.array([[p[0]], [p[1]], [p[2]]], dtype=float); dy, dz = L.move_epiglottis(a[0], a[1], a[2], lifted); return (p[0], p[1] + float(dy[0]), p[2] + float(dz[0]))
    tip = (0.0, float(L.leaf_y(0.0, L.LEAF_TOP - 0.6)), L.LEAF_TOP - 0.2); val = (0.0, 0.5 * (L.y_tongue(L.VALL_Z + 2.5) + float(L.leaf_y(0.0, L.VALL_Z + 2.5)) - 1.6), L.VALL_Z + 2.5)
    ary = lambda s: (s * L.CORNICULATE[0], L.CORNICULATE[1], L.CORNICULATE[2] + 2.3)
    trz = -18.0; trc = (0.0, 0.5 * (L.tab(trz, L.LUMEN, 1) + L.tab(trz, L.LUMEN, 2)), trz); trd = Gd((0.0, L.TR_DRIFT, -1.0)).normalized()
    front = (0, 0, 1)
    A = {'vallecula': G(moved(val, True)), 'epiglottis_tip': G(moved(tip, True)), 'glottis_center': G((0, L.GLOTTIS[0], L.GLOTTIS[1])),
         'anterior_commissure': G((0, L.Y_AC, 0.4)), 'posterior_commissure': G((0, L.Y_PC, 0.4)), 'arytenoid_l': G(ary(1)), 'arytenoid_r': G(ary(-1)),
         'esophagus_inlet': G((0, -2.0, 6.5)), 'trachea_axis': G(trc), 'incisors_upper': G((0, U[0], U[1])), 'incisors_lower': G((0, S['lower'][0], S['lower'][1])),
         'eye': G((0, S['eye'][0], S['eye'][1]))}
    out_dir = Gd((0, S['out'][0], S['out'][1])).normalized()
    for name, at in A.items():
        if name == 'eye': item.empty(name, at=tuple(at), z=tuple(out_dir), y=front, size=0.02)
        elif name == 'trachea_axis': item.empty(name, at=tuple(at), z=tuple(trd), y=front)
        elif name == 'glottis_center': item.empty(name, at=tuple(at), z=(0, 1, 0), y=front)
        else: item.empty(name, matrix=Matrix.Translation(at))
    r4 = lambda v: [round(float(c), 5) for c in v]
    cx_ary = float(L.move_glottis_closed(np.array([ary(1)[0]]), np.array([ary(1)[1]]), np.array([ary(1)[2]]))[0])
    extras = {'license': LICENSE, 'attribution': ATTRIBUTION,
              'derived_from': 'Z-Anatomy Startup.blend (https://github.com/Z-Anatomy/Models-of-human-anatomy): cartilage framework at true scale; all soft tissue modelled over it (assumptions, see tools/props/airway/build_larynx.py)',
              'frame': 'metres, glTF axes; origin = midpoint of the upper incisors edge (head extended %g degrees); patient in the anatomical position: +Y cranial, +Z anterior, +X patient left' % L.HEAD_EXT,
              'morphs': {'epiglottis_lift': '0 fallen back over the inlet, 1 lifted with the tongue base', 'glottis_open': '0 folds together, 1 apart', 'larynx_posterior': '0..1 = 3 mm back and 3 mm cranial'},
              'anchors': {k: r4(v) for k, v in A.items()},
              'anchors_at_lift_0': {'vallecula': r4(G(moved(val, False))), 'epiglottis_tip': r4(G(moved(tip, False)))},
              'arytenoid_closed_dx_m': round(cx_ary * 0.001, 5),
              'sight_line_deg_from_vertical': round(S['alpha'], 1),
              'z_anatomy_to_asset': {'note': 'asset = ((x, z, -y)_za_mm - (0, oz, -oy)) / 1000', 'oy_mm': round(float(U[0]), 3), 'oz_mm': round(float(U[1] + L.Z0), 3)},
              'cartilage_check': check, 'not_clinically_reviewed': True}
    os.makedirs(outdir, exist_ok=True); raw = os.path.join(outdir, 'larynx_view.raw.glb')
    item.export(raw, extras=extras)
    json.dump({'copyright': 'CC BY-SA 4.0. ' + '; '.join(ATTRIBUTION), 'extras': {'license': LICENSE, 'attribution': ATTRIBUTION, 'title': 'larynx_view: adult upper airway lining (Overlord)'}},
              open(os.path.join(outdir, 'larynx_view.asset.json'), 'w'))
    print('BUILT', raw, kit.stats([o, cap]), 'triangles')


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]; build(a[0], a[1], a[2])
