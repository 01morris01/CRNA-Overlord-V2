"""review_larynx.py: review pictures and the line-of-sight (anterior commissure) analysis for larynx_view.glb.

   blender -b --factory-startup --python tools/props/airway/review_larynx.py -- larynx_view.glb ZA_AIRWAY.blend ZA_MOUTH.blend OUTDIR [--old OLD.glb] [--only 01,02,...] [--quick]
   python3 -I tools/props/airway/review_larynx.py --sheet OUTDIR     (system Python + Pillow: captions and the combined pictures)

Cycles. Unless a caption says otherwise every picture is taken from the file's `eye` anchor (350 mm from the mouth) along
its -Z, with ONE spot lamp at the eye on the same line, on a black world, with the REAL laryngoscope models seated by the
`blade_pose` matrices in the file's extras. `epiglottis_lift_mid` is always driven as 4t(1-t).
Parts (--only): 01 scale and camera, 02 commissure pictures, rays (writes commissure_rays.json), 03 / 03mac / 03miller
progressions, 04 morphs, ix (writes intersections.txt), 05 cutaway, 06 from above. Panels go to OUTDIR/panels; --sheet lays
them out as 01-scale-camera.png .. 06-topdown.png and sheet.png. Nothing here says the model is accepted."""
import sys, os, json, math

HERE = os.path.dirname(os.path.abspath(__file__))
REST = {'mouth_open': 1.0}
MAC = {'mouth_open': 1.0, 'tongue_compress': 1.0, 'tongue_left': 1.0, 'glottis_open': 1.0}
MIL = {'mouth_open': 1.0, 'tongue_compress': 1.0, 'glottis_open': 1.0}
# (caption, weights, blade, blade pulled out mm, frame width at the incisors mm)
PROG = {'mac': [('1 mouth: lips, teeth, tongue at rest (no blade); frame 110 mm wide at the teeth', dict(REST), None, 0, 110),
                ('2 tongue: Macintosh blade entering on the tongue (70 mm short of its seat); frame 80 mm', dict(REST, tongue_compress=0.35, tongue_left=0.5), 'mac', 70, 80),
                ('3 uvula and pillars: blade 42 mm short, tongue part compressed and swept left; frame 60 mm', dict(REST, tongue_compress=0.7, tongue_left=0.9), 'mac', 42, 60),
                ('4 the tip of the epiglottis appears: blade 16 mm short; frame 45 mm', dict(MAC), 'mac', 16, 45),
                ('5 engagement: tip in the vallecula, epiglottis_lift 0.4; frame 34 mm', dict(MAC, epiglottis_lift=0.4), 'mac', 0, 34),
                ('6 lifted: epiglottis_lift 1; frame 34 mm', dict(MAC, epiglottis_lift=1.0), 'mac', 0, 34)],
        'miller': [('1 mouth: lips, teeth, tongue at rest (no blade); frame 110 mm wide at the teeth', dict(REST), None, 0, 110),
                   ('2 tongue: Miller blade entering in the midline (80 mm short of its seat); frame 80 mm', dict(REST, tongue_compress=0.4), 'miller', 80, 80),
                   ('3 uvula and pillars: blade 50 mm short, tongue_compress 0.75; frame 60 mm', dict(REST, tongue_compress=0.75), 'miller', 50, 60),
                   ('4 the tip of the epiglottis appears: blade 22 mm short; frame 45 mm', dict(MIL), 'miller', 22, 45),
                   ('5 engagement: tip under the epiglottis, epiglottis_lift 0.4; frame 34 mm', dict(MIL, epiglottis_lift=0.4), 'miller', 0, 34),
                   ('6 lifted: epiglottis_lift 1; frame 34 mm', dict(MIL, epiglottis_lift=1.0), 'miller', 0, 34)]}
MORPHS = [('epiglottis_lift', dict(MAC), 'mac', 34), ('epiglottis_down', dict(MAC), 'mac', 34), ('glottis_open', dict(MAC, epiglottis_lift=1.0, glottis_open=0.0), 'mac', 24),
          ('larynx_posterior', dict(MAC, epiglottis_lift=1.0), 'mac', 24), ('mouth_open', {}, None, 110), ('tongue_compress', dict(REST), None, 80), ('tongue_left', dict(REST, tongue_compress=1.0), None, 80)]
COMBOS = [('lift 0.5 + compress 0.5 + left 0.5 + mouth 0.5 + glottis 0.5 (no blade drawn)', {'epiglottis_lift': 0.5, 'tongue_compress': 0.5, 'tongue_left': 0.5, 'mouth_open': 0.5, 'glottis_open': 0.5}, None, 60),
          ('lift 1 + larynx_posterior 1 + glottis 0.5 (Mac)', dict(MAC, epiglottis_lift=1.0, larynx_posterior=1.0, glottis_open=0.5), 'mac', 24),
          ('epiglottis_down 1 + compress 1 + left 1 (Mac tip too deep)', dict(MAC, epiglottis_down=1.0), 'mac', 34)]


def font(sz, bold=False):
    from PIL import ImageFont
    return ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial%s.ttf' % (' Bold' if bold else ''), sz)


def grid(out, name, title, cells, cols, notes=()):
    """cells: [(panel file, caption)] laid out at ORIGINAL resolution under a title, with wrapped notes at the bottom."""
    from PIL import Image, ImageDraw
    import textwrap
    ims = [(Image.open(os.path.join(out, 'panels', f)).convert('RGB') if os.path.exists(os.path.join(out, 'panels', f)) else Image.new('RGB', (1600, 1600), (40, 0, 0)), c) for f, c in cells]
    if not ims: return None
    cw = max(i.width for i, _ in ims); ch = max(i.height for i, _ in ims); cap = 92; rows = (len(ims) + cols - 1) // cols
    F = font(30); FB = font(40, True); wrap = int(cols * cw / 17); lines = [l for n in notes for l in textwrap.wrap(n, wrap) + ['']]
    W = cols * cw; H = 70 + rows * (ch + cap) + len(lines) * 38 + 20; im = Image.new('RGB', (W, H), (18, 18, 20)); d = ImageDraw.Draw(im)
    d.text((16, 12), title, font=FB, fill=(240, 240, 240))
    for i, (p, c) in enumerate(ims):
        x = (i % cols) * cw; y = 70 + (i // cols) * (ch + cap); im.paste(p, (x + (cw - p.width) // 2, y + cap))
        for k, l in enumerate(textwrap.wrap(c, int(cw / 16))[:2]): d.text((x + 12, y + 8 + k * 38), l, font=F, fill=(230, 230, 230))
    y = 70 + rows * (ch + cap) + 8
    for l in lines: d.text((16, y), l, font=F, fill=(215, 215, 200)); y += 38
    im.save(os.path.join(out, name)); print('WROTE', os.path.join(out, name), im.size)
    return im


def sheet(out):
    from PIL import Image
    f = os.path.join(out, 'panels', 'notes.json'); N = json.load(open(f)) if os.path.exists(f) else {}
    f = os.path.join(out, 'notes_text.json'); T = json.load(open(f)) if os.path.exists(f) else {}
    made = [grid(out, '01-scale-camera.png', '01 scale, camera, perspective, lighting. Unreviewed; not accepted.', N.get('01', []), 3, T.get('01', [])),
            grid(out, '02-commissure.png', '02 the anterior commissure: what the eye can reach (numbers in commissure.md). Unreviewed; not accepted.', N.get('02', []), 3, T.get('02', []))]
    for k in ('mac', 'miller'):
        made.append(grid(out, '03-progression-%s.png' % k, '03 from the lips to the best view, %s blade (real model), from the eye anchor. Unreviewed; not accepted.' % ('Macintosh 4' if k == 'mac' else 'Miller 3'),
                         [('prog_%s_%d.png' % (k, i + 1), PROG[k][i][0]) for i in range(6)], 3))
    cells = []
    for m, _, _, _ in MORPHS:
        for v in (0, 0.5, 1): cells.append(('morph_%s_%03d.png' % (m, int(v * 100)), '%s %g' % (m, v)))
    for i, c in enumerate(COMBOS): cells.append(('combo_%d.png' % i, 'combination: ' + c[0]))
    made.append(grid(out, '04-morphs.png', '04 each morph at 0 / 0.5 / 1 and three combinations (see intersections.txt). Unreviewed; not accepted.', cells, 3, T.get('04', [])))
    made.append(grid(out, '05-cutaway.png', '05 sagittal cutaway: the lining (patient-left half removed, part clear) over the Z-Anatomy skeleton, head turned 40 degrees. Unreviewed; not accepted.',
                     [('cutaway.png', 'green: eye to the middle of the glottis; cyan: eye to the anterior commissure. Rest tongue, mouth_open 1, epiglottis fallen; no blade.'),
                      ('cutaway_mac.png', 'the same with the Macintosh blade seated: tongue_compress 1, tongue_left 1, epiglottis_lift 1')], 2))
    made.append(grid(out, '06-topdown.png', '06 from above the inlet (an endoscope place, 46 mm above the folds), lamp at the camera. Unreviewed; not accepted.',
                     [('topdown.png', 'epiglottis_lift 0.5, glottis_open 1'), ('topdown_closed.png', 'epiglottis_lift 0.5, glottis_open 0.15')], 2))
    three = os.path.join(out, '07-three.png')
    if os.path.exists(three): made.append(Image.open(three).convert('RGB'))
    S = 1500; tiles = []
    for im in made:
        if im is None: continue
        t = im.copy(); t.thumbnail((S, 100000)); tiles.append(t)
    H = sum(t.height for t in tiles); sh = Image.new('RGB', (S, H), (18, 18, 20)); y = 0
    for t in tiles: sh.paste(t, (0, y)); y += t.height
    sh.save(os.path.join(out, 'sheet.png')); print('WROTE', os.path.join(out, 'sheet.png'), sh.size)


def render(glb, za, out, only, quick, old):
    import bpy, bmesh
    from mathutils import Vector, Matrix
    from mathutils.bvhtree import BVHTree
    sys.path.insert(0, HERE); import larynx_field as L
    P_ = os.path.join(out, 'panels'); os.makedirs(P_, exist_ok=True); nf = os.path.join(P_, 'notes.json')
    notes = json.load(open(nf)) if os.path.exists(nf) else {}
    want = lambda k: (not only) or k in only
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'METAL'; prefs.get_devices()
        for d in prefs.devices: d.use = True
        sc.cycles.device = 'GPU'
    except Exception as e: print('GPU not set', e)
    sc.cycles.samples = 16 if quick else 72; sc.cycles.use_denoising = True; sc.view_settings.view_transform = 'AgX'
    try: sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: sc.view_settings.look = 'None'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0, 0, 0, 1)
    S = 640 if quick else 1600

    def imp(path):
        before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path); new = [o for o in bpy.data.objects if o not in before]
        return {o.name.split('.')[0]: o for o in new}, new
    ob, new_objs = imp(glb); root = ob['larynx_view']; muc = ob['mucosa']; keys = muc.data.shape_keys.key_blocks; tl = ob.get('teeth_lower')
    if os.environ.get('LARYNX_CLAY'):
        cl = bpy.data.materials.new('clay'); cl.use_nodes = True; cl.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.6, 0.6, 0.6, 1); muc.data.materials.clear(); muc.data.materials.append(cl)
    bpy.context.view_layer.update()
    C4 = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))        # glTF axes -> the importer's
    blades = {}
    for kind in ('mac', 'miller'):
        b, objs = imp(os.path.join(HERE, '..', '..', '..', 'assets', 'models', 'airway', 'laryngoscope_%s.glb' % kind)); blades[kind] = (b['laryngoscope'], objs)
    pose = {k: {l: Matrix([list(v[l])[i * 4:i * 4 + 4] for i in range(4)]) for l in ('lift_0', 'lift_1')} for k, v in root['blade_pose'].to_dict().items()}
    Pn = {n: ob[n].matrix_world.translation.copy() for n in ob if ob[n].type == 'EMPTY'}
    E = ob['eye'].matrix_world.to_3x3().normalized(); right = E @ Vector((1, 0, 0)); up = E @ Vector((0, 0, 1)); view = E @ Vector((0, 1, 0))
    eyeM = Matrix((right, up, -view)).transposed().to_4x4(); eyeM.translation = Pn['eye']
    dist_inc = abs((Pn['incisors_upper'] - Pn['eye']).dot(view))
    print('EYE looks at the glottis within %.2f degrees; eye to incisors %.1f mm, to glottis %.1f mm' % (math.degrees(view.angle(Pn['glottis_center'] - Pn['eye'])), 1000 * dist_inc, 1000 * (Pn['eye'] - Pn['glottis_center']).length))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.clip_start = 0.001; cam.data.clip_end = 5; cam.data.sensor_fit = 'HORIZONTAL'; cam.data.sensor_width = 36
    spot = bpy.data.objects.new('lamp', bpy.data.lights.new('lamp', 'SPOT')); sc.collection.objects.link(spot); spot.data.shadow_soft_size = 0.004

    def set_keys(v):
        t = v.get('epiglottis_lift', 0.0)
        for k in keys[1:]: k.value = v.get(k.name, 0.0)
        if 'epiglottis_lift_mid' in keys: keys['epiglottis_lift_mid'].value = 4 * t * (1 - t)
        if tl: tl.data.shape_keys.key_blocks['mouth_open'].value = v.get('mouth_open', 0.0)

    def set_blade(kind, lift=1.0, out_mm=0.0):
        for k, (r, objs) in blades.items():
            for o in objs: o.hide_render = (k != kind)
            if k == kind:
                a, b = pose[k]['lift_0'], pose[k]['lift_1']; M = Matrix.LocRotScale(a.translation.lerp(b.translation, lift), a.to_quaternion().slerp(b.to_quaternion(), lift), None)
                r.matrix_world = C4 @ M @ Matrix.Translation((0, 0, -out_mm * 0.001)) @ C4.inverted()

    def eye_cam(width_mm, aim=None, energy=6.0):
        M = eyeM.copy()
        if aim is not None:
            z = (Pn['eye'] - aim).normalized(); x = up.cross(z).normalized(); y = z.cross(x); M = Matrix((x, y, z)).transposed().to_4x4(); M.translation = Pn['eye']
        cam.data.type = 'PERSP'; cam.matrix_world = M; cam.data.lens = 36.0 * dist_inc / (width_mm * 0.001); spot.matrix_world = M
        spot.data.spot_size = max(math.radians(4.0), 2.6 * math.atan(width_mm * 0.0005 / dist_inc)); spot.data.spot_blend = 0.35; spot.data.energy = energy; spot.hide_render = False

    def shot(name, size=None):
        sc.render.resolution_x, sc.render.resolution_y = size or (S, S); sc.render.filepath = os.path.join(P_, name); bpy.ops.render.render(write_still=True); print('SHOT', name)

    def view_eye(name, wts, blade, out_mm, width, aim=None):
        set_keys(wts); set_blade(blade, wts.get('epiglottis_lift', 0.0), out_mm); eye_cam(width, aim); shot(name)

    aim_mouth = Pn['incisors_upper'].lerp(Pn['incisors_lower'], 0.5)
    # ------------------------------------------------------------------ 03 progressions
    for kind in ('mac', 'miller'):
        if not (want('03' + kind) or (only and '03' in only) or not only): continue
        for i, (cap, wts, blade, out_mm, width) in enumerate(PROG[kind]):
            view_eye('prog_%s_%d.png' % (kind, i + 1), wts, blade, out_mm, width, aim_mouth if width > 70 else None)
    # ------------------------------------------------------------------ 04 morphs
    if want('04'):
        for m, base, blade, width in MORPHS:
            for v in (0.0, 0.5, 1.0):
                wts = dict(base); wts[m] = v; view_eye('morph_%s_%03d.png' % (m, int(v * 100)), wts, blade, 0, width, aim_mouth if width > 70 else None)
        for i, (cap, wts, blade, width) in enumerate(COMBOS): view_eye('combo_%d.png' % i, wts, blade, 0, width)
    # ------------------------------------------------------------------ 01 scale and camera
    if want('01'):
        cells = []; best = dict(MAC, epiglottis_lift=1.0)
        if old:
            for o in new_objs: o.hide_render = True
            set_blade(None); oo, old_objs = imp(old); ok = oo['mucosa'].data.shape_keys.key_blocks
            for k in ok[1:]: k.value = {'epiglottis_lift': 1.0, 'glottis_open': 1.0}.get(k.name, 0.0)
            bpy.context.view_layer.update(); Eo = oo['eye'].matrix_world; eo = Eo.translation.copy(); E3 = Eo.to_3x3().normalized()
            Mo = Matrix((E3 @ Vector((1, 0, 0)), E3 @ Vector((0, 0, 1)), -(E3 @ Vector((0, 1, 0))))).transposed().to_4x4(); Mo.translation = eo
            # the real Macintosh blade in the new file's seated attitude, its tip moved to the old file's vallecula anchor
            r, objs = blades['mac']; M = C4 @ pose['mac']['lift_1'] @ C4.inverted(); tipo = [o for o in objs if o.name.split('.')[0] == 'blade_tip'][0]
            for o in objs: o.hide_render = False
            r.matrix_world = M; bpy.context.view_layer.update(); r.matrix_world = Matrix.Translation(oo['vallecula'].matrix_world.translation - tipo.matrix_world.translation) @ M
            # the old file had no mouth: a black card with a 46 x 36 mm hole at the incisors stands in for it
            mouth = oo['glottis_center'].matrix_world.translation + (-(E3 @ Vector((0, 1, 0)))) * (oo['incisors_upper'].matrix_world.translation - oo['glottis_center'].matrix_world.translation).dot(-(E3 @ Vector((0, 1, 0))))
            bm = bmesh.new(); n = 64; inner = []; outer = []; rr = E3 @ Vector((1, 0, 0)); uu = E3 @ Vector((0, 0, 1))
            for i in range(n):
                a = math.tau * i / n; inner.append(bm.verts.new(mouth + rr * (0.023 * math.cos(a)) + uu * (0.018 * math.sin(a)))); outer.append(bm.verts.new(mouth + rr * (0.5 * math.cos(a)) + uu * (0.5 * math.sin(a))))
            for i in range(n): bm.faces.new([inner[i], inner[(i + 1) % n], outer[(i + 1) % n], outer[i]])
            me = bpy.data.meshes.new('card'); bm.to_mesh(me); bm.free(); card = bpy.data.objects.new('card', me); sc.collection.objects.link(card)
            cm = bpy.data.materials.new('card'); cm.use_nodes = True; cb = cm.node_tree.nodes['Principled BSDF']; cb.inputs['Base Color'].default_value = (0, 0, 0, 1); cb.inputs['Specular IOR Level'].default_value = 0.0; cb.inputs['Roughness'].default_value = 1.0; me.materials.append(cm)
            do = abs((oo['incisors_upper'].matrix_world.translation - eo).dot(E3 @ Vector((0, 1, 0)))); go = (oo['glottis_center'].matrix_world.translation - eo).length
            for nm, width in (('old_eye_110.png', 110), ('old_eye_34.png', 34)):
                cam.data.type = 'PERSP'; cam.matrix_world = Mo; cam.data.lens = 36.0 * do / (width * 0.001); spot.matrix_world = Mo; spot.data.spot_size = max(math.radians(4.0), 2.6 * math.atan(width * 0.0005 / do)); spot.data.spot_blend = 0.35; spot.data.energy = 5.0; shot(nm)
            cells += [('old_eye_110.png', 'BEFORE (the 20261201 file) from its eye (%.0f mm from the teeth, %.0f mm from the glottis); real Mac blade at its vallecula; a card with a mouth-sized hole; frame 110 mm at the teeth' % (do * 1000, go * 1000)),
                      ('old_eye_34.png', 'BEFORE, same eye, frame 34 mm at the teeth (%.1f degrees): lift 1, folds apart, no outside pressure' % math.degrees(2 * math.atan(0.017 / do)))]
            for o in old_objs + [card]: bpy.data.objects.remove(o)
            for o in new_objs: o.hide_render = False
        g = (Pn['eye'] - Pn['glottis_center']).length
        view_eye('new_eye_110.png', best, 'mac', 0, 110, aim_mouth); view_eye('new_eye_34.png', best, 'mac', 0, 34)
        cells += [('new_eye_110.png', 'NOW from the eye anchor (%.0f mm from the teeth, %.0f mm from the glottis); real Mac blade seated, lift 1; frame 110 mm at the teeth (%.1f degrees)' % (dist_inc * 1000, g * 1000, math.degrees(2 * math.atan(0.055 / dist_inc)))),
                  ('new_eye_34.png', 'NOW, same eye, frame 34 mm at the teeth (%.1f degrees): the magnified view' % math.degrees(2 * math.atan(0.017 / dist_inc)))]
        set_keys(best); set_blade('mac', 1.0, 0); c = Pn['glottis_center'] - view * 0.045; M = eyeM.copy(); M.translation = c
        cam.data.type = 'PERSP'; cam.matrix_world = M; cam.data.lens = 36.0 * 0.045 / 0.034; spot.matrix_world = M; spot.data.spot_size = math.radians(75); spot.data.energy = 0.05; shot('new_close_45mm.png')
        cells += [('new_close_45mm.png', 'NOW, NOT from the eye: camera and lamp 45 mm from the glottis on the same line, 41 degree lens: the framing of reference Figures 1 and 4A')]
        notes['01'] = cells; json.dump(notes, open(nf, 'w'), indent=1)
    # ------------------------------------------------------------------ 06 from above
    if want('06'):
        set_blade(None); g = Pn['glottis_center']; c = g + Vector((0, 0.004, 0.046)); z = (c - (g + Vector((0, -0.002, 0)))).normalized(); x = Vector((-1, 0, 0)); y = z.cross(x)
        M = Matrix((x, y, z)).transposed().to_4x4(); M.translation = c; cam.data.type = 'PERSP'; cam.matrix_world = M; cam.data.lens = 15; spot.matrix_world = M; spot.data.spot_size = math.radians(120); spot.data.spot_blend = 0.5; spot.data.energy = 0.06; spot.hide_render = False
        set_keys({'epiglottis_lift': 0.5, 'glottis_open': 1.0, 'mouth_open': 1.0}); shot('topdown.png', (S, S * 3 // 4))
        set_keys({'epiglottis_lift': 0.5, 'glottis_open': 0.15, 'mouth_open': 1.0}); shot('topdown_closed.png', (S, S * 3 // 4))

    # ------------------------------------------------------------------ rays
    def tree_of(objs):
        dg = bpy.context.evaluated_depsgraph_get(); V = []; F = []; tag = []
        for o in objs:
            e = o.evaluated_get(dg); me = e.to_mesh(); n0 = len(V); Mw = o.matrix_world; V += [Mw @ v.co for v in me.vertices]; me.calc_loop_triangles()
            ids = [int(round(d.value)) for d in me.attributes['_STRUCTURE'].data] if (o is muc and '_STRUCTURE' in me.attributes) else None
            for t in me.loop_triangles:
                F.append(tuple(n0 + i for i in t.vertices)); tag.append(L.IDS[ids[t.vertices[0]]] if ids else ('laryngoscope ' + o.name.split('.')[0] if o not in new_objs else o.name.split('.')[0]))
            e.to_mesh_clear()
        return BVHTree.FromPolygons(V, F), tag

    def targets(post=0.0):
        sh = Vector((0, 0.003 * post, 0.003 * post)); T = {}          # larynx_posterior: 3 mm back and up (importer axes: +y back, +z up)
        ac = Pn['anterior_commissure']; pc = Pn['posterior_commissure']; vl = Pn['vocal_process_l']; vr = Pn['vocal_process_r']
        T['anterior_commissure'] = ac + sh; T['fold_mid_l'] = ac.lerp(vl, 0.5) + sh; T['fold_mid_r'] = ac.lerp(vr, 0.5) + sh; T['vocal_process_l'] = vl + sh; T['vocal_process_r'] = vr + sh
        T['posterior_commissure'] = pc + sh; T['arytenoid_l'] = Pn['arytenoid_l'] + sh; T['arytenoid_r'] = Pn['arytenoid_r'] + sh
        T['_axis'] = [ac.lerp(pc, i / 20.0) + sh for i in range(21)]
        return T

    def cast(tree, tag, eye, p, only_below=None):
        d = (p - eye); n = d.length; d = d / n; o = eye
        for _ in range(60):
            loc, nor, idx, dist = tree.ray_cast(o, d, n - (o - eye).length - 0.0012)
            if loc is None: return None
            if only_below is not None and loc.z > only_below: o = loc + d * 0.0004; continue
            return (tag[idx], 1000.0 * (loc - p).length)
        return None

    def eye_for(ext=None, clear=None):
        """The eye for another head turn or another clearance under the upper incisors (analysis only; the lining stays)."""
        e0, c0 = L.HEAD_EXT, L.SIGHT_CLEAR
        L.HEAD_EXT = e0 if ext is None else ext; L.SIGHT_CLEAR = c0 if clear is None else clear; S2 = L.sight(); L.HEAD_EXT, L.SIGHT_CLEAR = e0, c0
        return Vector((0.0, S2['eye'][0] - L.U_M[0], S2['eye'][1] - L.U_M[1])) * 0.001                                   # importer axes: (x, y - Uy, Z - Uz)

    if want('rays'):
        rows = []
        def run(label, wts, blade, eye=None, post=0.0, larynx_only=False, group=''):
            set_keys(dict(wts, larynx_posterior=post)); set_blade(blade, wts.get('epiglottis_lift', 0.0), 0); bpy.context.view_layer.update()
            objs = [muc] + [o for o in (ob.get('teeth_upper'), tl) if o] + ([o for o in blades[blade][1] if o.type == 'MESH'] if blade else [])
            tree, tag = tree_of(objs); T = targets(post); e = eye or Pn['eye']; lim = (Pn['glottis_center'].z + 0.045) if larynx_only else None
            r = {'group': group, 'label': label, 'blade': blade or 'none', 'weights': {k: v for k, v in wts.items() if v}, 'larynx_posterior': post}
            for k, p in T.items():
                if k == '_axis': continue
                h = cast(tree, tag, e, p, lim); r[k] = 'visible' if h is None else 'blocked by %s %.1f mm in front of it' % h
            vis = [cast(tree, tag, e, p, lim) is None for p in T['_axis']]; r['glottic_axis_visible_pct'] = round(100.0 * sum(vis) / len(vis))
            r['hidden_length_behind_commissure_mm'] = round(next((i for i, v in enumerate(vis) if v), 21) * (L.Y_PC - L.Y_AC) / 20.0, 1)
            rows.append(r); print('RAY', json.dumps(r)); return r
        for t in (0.0, 0.25, 0.5, 0.75, 1.0): run('epiglottis_lift %.2f' % t, dict(MAC, epiglottis_lift=t), 'mac', group='A lift, Macintosh seated (tongue_compress 1, tongue_left 1, mouth 45 mm)')
        for t in (0.0, 0.5, 1.0): run('epiglottis_lift %.2f' % t, dict(MIL, epiglottis_lift=t), 'miller', group='B lift, Miller seated (tongue_compress 1, mouth 45 mm)')
        for c in (0.0, 0.5, 1.0): run('tongue_compress and tongue_left %.1f' % c, dict(MAC, epiglottis_lift=1.0, tongue_compress=c, tongue_left=c), None, group='C tongue displacement at lift 1 (no blade drawn)')
        for m in (0.0, 0.5, 1.0): run('mouth_open %.1f (%.0f mm)' % (m, 20 + 25 * m), dict(MAC, epiglottis_lift=1.0, mouth_open=m), None, group='D mouth opening at lift 1, tongue pressed (no blade drawn)')
        for lift, p in ((1.0, 0.5), (1.0, 1.0), (0.75, 1.0), (0.5, 1.0)): run('lift %.2f, larynx_posterior %.1f' % (lift, p), dict(MAC, epiglottis_lift=lift), 'mac', post=p, group='E pressure on the larynx from outside (Macintosh seated)')
        for ext in (25.0, 30.0, 35.0, 40.0, 45.0, 50.0):
            for t in (0.5, 0.75, 1.0): run('head turn %g degrees, lift %.2f' % (ext, t), dict(MAC, epiglottis_lift=t), None, eye=eye_for(ext=ext), larynx_only=True, group='F head turn: the eye moved to where that turn would put it; only the larynx, vallecula and tongue base may block')
        for cl in (2.0, 4.0, 10.0, 16.0):
            for t in (0.75, 1.0): run('eye line %g mm clear of the upper incisors, lift %.2f' % (cl, t), dict(MAC, epiglottis_lift=t), None, eye=eye_for(clear=cl), larynx_only=True, group='G how close under the upper incisors the eye looks (the earlier build used 10 mm); same restriction as F')
        json.dump(rows, open(os.path.join(out, 'commissure_rays.json'), 'w'), indent=1)
    # ------------------------------------------------------------------ 05 cutaway and the 02 pictures
    if want('05') or want('02'):
        spot.hide_render = True; tr = root['z_anatomy_to_asset'].to_dict(); off = Vector((0, -tr['oy_mm'] * 0.001, -tr['oz_mm'] * 0.001))
        NECK = ['Epiglottis', 'Arytenoid cartilage.l', 'Arytenoid cartilage.r', 'Corniculate cartilage.l', 'Corniculate cartilage.r', 'Cricoid cartilage', 'Thyroid cartilage', 'Hyoid bone', 'Trachea',
                'Axis (C2)', 'Vertebra C3', 'Vertebra C4', 'Vertebra C5', 'Vertebra C6']
        HEAD = ['Maxilla.l', 'Maxilla.r', 'Palatine bone.l', 'Palatine bone.r']; JAW = ['Mandible']
        for blend in za:
            with bpy.data.libraries.load(blend) as (src, dst): dst.objects = [n for n in src.objects if n[3:] in NECK + HEAD + JAW and n not in bpy.data.objects]
        bone = bpy.data.materials.new('cart'); bone.use_nodes = True; bone.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.55, 0.60, 0.42, 1); bone.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.55

        def turn(piv, deg): p = Vector((0, piv[0] * 0.001, piv[1] * 0.001)); return Matrix.Translation(p) @ Matrix.Rotation(-math.radians(deg), 4, 'X') @ Matrix.Translation(-p)

        def halve(o, x0):
            bm = bmesh.new(); bm.from_mesh(o.data); inv = o.matrix_world.inverted()
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=inv @ Vector((x0, 0, 0)), plane_no=inv.to_3x3() @ Vector((1, 0, 0)), clear_outer=True); bm.to_mesh(o.data); bm.free()
        skel = []
        for n in NECK + HEAD + JAW:
            o = bpy.data.objects.get('ZA_' + n)
            if not o: continue
            sc.collection.objects.link(o); M = Matrix.Identity(4)
            if n in JAW: M = turn(tr['jaw_pivot_head_yz_mm'], -tr['jaw_deg'][1])
            if n in HEAD + JAW: M = turn(tr['head_pivot_yz_mm'], tr['head_turn_deg']) @ M
            o.matrix_world = Matrix.Translation(off) @ M; o.data.materials.clear(); o.data.materials.append(bone); halve(o, 0.0)
            for p in o.data.polygons: p.use_smooth = True
            skel.append(o)
        emis = {}

        def line(a, b, col, r=0.00035):
            if col not in emis:
                m = bpy.data.materials.new('line'); m.use_nodes = True; nt = m.node_tree; e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*col, 1); e.inputs['Strength'].default_value = 2.0
                nt.links.new(e.outputs[0], [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0].inputs['Surface']); emis[col] = m
            bm = bmesh.new(); d = b - a; bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=r, radius2=r, depth=d.length); me = bpy.data.meshes.new('ln'); bm.to_mesh(me); bm.free()
            o = bpy.data.objects.new('ln', me); sc.collection.objects.link(o); o.matrix_world = Matrix.Translation((a + b) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4(); me.materials.append(emis[col]); return o
        lights = []
        for nme, loc, en, sz in (('key', (0.6, -0.25, 0.25), 16, 0.5), ('fill', (0.5, 0.35, -0.1), 7, 0.6)):
            ld = bpy.data.lights.new(nme, 'AREA'); ld.size = sz; ld.energy = en; lo = bpy.data.objects.new(nme, ld); sc.collection.objects.link(lo); lights.append(lo)
            tgt = Pn['glottis_center'] + Vector((0, -0.03, 0.03)); lo.location = tgt + Vector(loc); lo.rotation_euler = (tgt - lo.location).to_track_quat('-Z', 'Y').to_euler()
        bg.inputs['Color'].default_value = (0.05, 0.05, 0.055, 1)
        dx = Vector((0.0005, 0, 0)); far = Pn['incisors_upper'] + (Pn['eye'] - Pn['incisors_upper']).normalized() * 0.05 + dx
        GRN, CYN, YEL = (0.1, 1.0, 0.1), (0.0, 0.9, 1.0), (1.0, 0.9, 0.0)

        def cut(name, wts, blade, tgt, scale, rays, size):
            set_keys(wts); set_blade(blade, wts.get('epiglottis_lift', 0.0), 0); bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); tmp = []
            half = bpy.data.objects.new('half', bpy.data.meshes.new_from_object(muc.evaluated_get(dg))); sc.collection.objects.link(half); half.matrix_world = muc.matrix_world.copy(); halve(half, 0.0003); tmp.append(half)
            if not os.environ.get('LARYNX_CLAY'):
                mm_ = half.data.materials[0].copy(); half.data.materials.clear(); half.data.materials.append(mm_); nt = mm_.node_tree; outn = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0]; srf = outn.inputs['Surface'].links[0].from_socket
                mix = nt.nodes.new('ShaderNodeMixShader'); tr_ = nt.nodes.new('ShaderNodeBsdfTransparent'); mix.inputs[0].default_value = 0.8; nt.links.new(tr_.outputs[0], mix.inputs[1]); nt.links.new(srf, mix.inputs[2]); nt.links.new(mix.outputs[0], outn.inputs['Surface'])
            muc.hide_render = True
            for a, b, col in rays: tmp.append(line(a, b, col))
            cam.data.type = 'ORTHO'; cam.data.ortho_scale = scale; cam.location = tgt + Vector((0.6, 0, 0)); cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler(); shot(name, size)
            for o in tmp: bpy.data.objects.remove(o)
            muc.hide_render = False
        two = [(far, Pn['glottis_center'] + dx, GRN), (far, Pn['anterior_commissure'] + dx, CYN)]
        mid = Pn['incisors_upper'].lerp(Pn['carina'], 0.5) + Vector((0, 0.012, 0.0))
        if want('05'):
            cut('cutaway.png', dict(REST), None, mid, 0.30, two, (S, S * 5 // 4)); cut('cutaway_mac.png', dict(MAC, epiglottis_lift=1.0), 'mac', mid, 0.30, two, (S, S * 5 // 4))
        if want('02'):
            lar = Pn['glottis_center'] + Vector((0, -0.016, 0.020)); cells = []; three_ = two + [(far, Pn['posterior_commissure'] + dx, YEL)]
            for nm, wts, cap in (('cm_cut_050.png', dict(MAC, epiglottis_lift=0.5), 'sagittal cut, Mac seated, epiglottis_lift 0.5. Cyan: eye to the anterior commissure; green: to the middle of the glottis; yellow: to the posterior commissure'),
                                 ('cm_cut_100.png', dict(MAC, epiglottis_lift=1.0), 'sagittal cut, Mac seated, epiglottis_lift 1 (the Z-Anatomy hyoid, olive, is NOT moved with the tongue base)')):
                cut(nm, wts, 'mac', lar, 0.095, three_, (S, S)); cells.append((nm, cap))
            for o in skel + lights: o.hide_render = True
            bg.inputs['Color'].default_value = (0, 0, 0, 1)
            for nm, wts, cap in (('cm_eye_050.png', dict(MAC, epiglottis_lift=0.5), 'from the eye, frame 24 mm at the teeth: Mac, epiglottis_lift 0.5'), ('cm_eye_075.png', dict(MAC, epiglottis_lift=0.75), 'from the eye: Mac, epiglottis_lift 0.75'),
                                 ('cm_eye_100.png', dict(MAC, epiglottis_lift=1.0), 'from the eye: Mac, epiglottis_lift 1, no outside pressure'), ('cm_eye_100p.png', dict(MAC, epiglottis_lift=1.0, larynx_posterior=1.0), 'from the eye: Mac, epiglottis_lift 1, larynx_posterior 1')):
                view_eye(nm, wts, 'mac', 0, 24); cells.append((nm, cap))
            notes['02'] = cells; json.dump(notes, open(nf, 'w'), indent=1)
    # ------------------------------------------------------------------ self-intersection
    if want('ix'):
        res = []; weld = {}; wid = []
        for v in muc.data.vertices:                                  # the file splits vertices along texture seams: weld by rest position
            k = (round(v.co.x * 2e5), round(v.co.y * 2e5), round(v.co.z * 2e5)); wid.append(weld.setdefault(k, len(weld)))

        def check(label, wts):
            set_keys(wts); bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); ev = muc.evaluated_get(dg); me = ev.to_mesh(); me.calc_loop_triangles()
            V = [v.co.copy() for v in me.vertices]; F = [tuple(t.vertices) for t in me.loop_triangles]; W = [set(wid[i] for i in f) for f in F]; tree = BVHTree.FromPolygons(V, F, epsilon=0.0); pairs = tree.overlap(tree)
            bad = [(a, b) for a, b in pairs if a < b and not (W[a] & W[b])]
            ids = [int(round(d.value)) for d in me.attributes['_STRUCTURE'].data] if '_STRUCTURE' in me.attributes else None; where = {}
            for a, b in bad:
                k = ' x '.join(sorted({L.IDS[ids[F[a][0]]], L.IDS[ids[F[b][0]]]})) if ids else '?'; where[k] = where.get(k, 0) + 1
            if bad and os.environ.get('LARYNX_IX_WHERE'):
                import numpy as np
                c = np.array([[(V[F[a][0]][k] + V[F[a][1]][k] + V[F[a][2]][k]) / 3 for k in range(3)] for a, b in bad]) * 1000.0; c[:, 1] += L.U_M[0]; c[:, 2] += L.U_M[1]
                print('   where (anat x, y, Z; 5/50/95 %%): %s' % np.round(np.percentile(c, [5, 50, 95], axis=0), 1).tolist())
            ev.to_mesh_clear(); res.append((label, len(bad), where)); print('IX %-70s %5d %s' % (label, len(bad), json.dumps(where)[:230]))
        check('rest shape', {})
        for m in ('epiglottis_lift', 'epiglottis_down', 'glottis_open', 'larynx_posterior', 'mouth_open', 'tongue_compress'):
            for v in (0.25, 0.5, 0.75, 1.0): check('%s %.2f' % (m, v), {m: v})
        for v in (0.25, 0.5, 0.75, 1.0): check('tongue_left %.2f (with tongue_compress 1, mouth_open 1)' % v, {'tongue_left': v, 'tongue_compress': 1.0, 'mouth_open': 1.0})
        for lab, wts in [(c[0], c[1]) for c in COMBOS] + [('Mac seated: mouth 1, compress 1, left 1, lift %.2f' % t, dict(MAC, epiglottis_lift=t)) for t in (0.0, 0.25, 0.5, 0.75, 1.0)] + \
                [('Miller seated: mouth 1, compress 1, lift %.2f' % t, dict(MIL, epiglottis_lift=t)) for t in (0.0, 0.5, 1.0)] + \
                [('mouth 0 + compress 1 + left 1', {'tongue_compress': 1.0, 'tongue_left': 1.0}), ('mouth 0 + lift 1', {'epiglottis_lift': 1.0}), ('mouth 0.5 + compress 0.5', {'mouth_open': 0.5, 'tongue_compress': 0.5}),
                 ('lift 1 + posterior 1 + glottis 0', {'epiglottis_lift': 1.0, 'larynx_posterior': 1.0}), ('down 1 + posterior 1', {'epiglottis_down': 1.0, 'larynx_posterior': 1.0}), ('down 0.5 + glottis 1', {'epiglottis_down': 0.5, 'glottis_open': 1.0}),
                 ('tongue_left 1 without compress (not a meant pose)', {'mouth_open': 1.0, 'tongue_left': 1.0}), ('lift 0.5 + down 0.5 (not a meant pose)', {'epiglottis_lift': 0.5, 'epiglottis_down': 0.5})]:
            check(lab, wts)
        with open(os.path.join(out, 'intersections.txt'), 'w') as f:
            f.write('Self-intersection of the lining (mucosa) by pose: pairs of triangles that cross and share no vertex (BVH overlap, zero tolerance).\nepiglottis_lift_mid is driven as 4t(1-t) throughout. The names are the _STRUCTURE ids of the two triangles of each pair.\n\n')
            for lab, n, where in res: f.write('%-74s %6d   %s\n' % (lab, n, json.dumps(where) if n else ''))
        print('WROTE intersections.txt')


if __name__ == '__main__':
    if '--sheet' in sys.argv: sheet(sys.argv[sys.argv.index('--sheet') + 1])
    else:
        a = sys.argv[sys.argv.index('--') + 1:]; os.makedirs(a[3], exist_ok=True)
        only = a[a.index('--only') + 1].split(',') if '--only' in a else None; old = a[a.index('--old') + 1] if '--old' in a else None
        render(a[0], a[1:3], a[3], only, '--quick' in a, old)
