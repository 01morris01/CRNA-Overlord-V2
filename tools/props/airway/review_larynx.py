"""review_larynx.py: pictures of larynx_view.glb for review.

   blender -b --factory-startup --python tools/props/airway/review_larynx.py -- larynx_view.glb ZA_AIRWAY.blend OUTDIR [--quick]
   python3 -I tools/props/airway/review_larynx.py --sheet OUTDIR          (system Python + Pillow: lays the pictures out as sheet.png)

Cycles. The laryngoscopic pictures are taken from the file's `eye` anchor, looking along its -Z at the glottis through a
mouth-sized hole in a black card at the incisors (with a dark plate standing in for the blade on the tongue), lit by ONE spot lamp on the same line (110 mm from the glottis, just inside
the teeth), on a black world, so the light falls off into the trachea. Six of them: epiglottis_lift 0, 0.33,
0.66 and 1, then two that approximate Cormack-Lehane 2B (arytenoids only) and 1 (everything, with larynx_posterior).
Also closed.png (folds together) and two closer pictures (close_lift_000, close_lift_100). Then a three-quarter cutaway (the left half of the lining removed, the Z-Anatomy cartilages in place) and a view from
straight above the inlet. Nothing here says the model is accepted."""
import sys, os, json, math

PANELS = [('lift_000', 'epiglottis_lift 0', {'epiglottis_lift': 0.0, 'glottis_open': 1.0}),
          ('lift_033', 'epiglottis_lift 0.33', {'epiglottis_lift': 0.33, 'glottis_open': 1.0}),
          ('lift_066', 'epiglottis_lift 0.66', {'epiglottis_lift': 0.66, 'glottis_open': 1.0}),
          ('lift_100', 'epiglottis_lift 1', {'epiglottis_lift': 1.0, 'glottis_open': 1.0}),
          ('cl_2b', 'approx. Cormack-Lehane 2B (lift 0.5)', {'epiglottis_lift': 0.5, 'glottis_open': 1.0}),
          ('cl_1', 'approx. Cormack-Lehane 1 (lift 1, larynx_posterior 1)', {'epiglottis_lift': 1.0, 'glottis_open': 1.0, 'larynx_posterior': 1.0})]
EXTRA = [('closed', 'glottis_open 0 (lift 1)'), ('cutaway', 'cutaway: lining over Z-Anatomy cartilages'), ('topdown', 'from above the inlet (lift 0.32)')]


def sheet(out):
    from PIL import Image, ImageDraw, ImageFont
    F = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 20); FB = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', 26)
    S = 560; pad = 34; W = S * 3; H = 50 + 3 * (S + pad) + 8; im = Image.new('RGB', (W, H), (18, 18, 20)); d = ImageDraw.Draw(im)
    d.text((12, 10), 'larynx_view.glb: from the `eye` anchor, one co-axial spot lamp (Cycles). Unreviewed; not accepted.', font=FB, fill=(235, 235, 235))
    cells = [(n, t, '') for n, t, _ in PANELS] + [(n, t, '') for n, t in EXTRA]
    for i, (n, t, _) in enumerate(cells):
        x = (i % 3) * S; y = 50 + (i // 3) * (S + pad); f = os.path.join(out, n + '.png')
        if os.path.exists(f):
            p = Image.open(f).convert('RGB'); p.thumbnail((S - 8, S - 8)); im.paste(p, (x + (S - p.width) // 2, y + pad + (S - p.height) // 2))
        d.text((x + 8, y + 6), t, font=F, fill=(230, 230, 230))
    im.save(os.path.join(out, 'sheet.png')); print('SHEET', os.path.join(out, 'sheet.png'))
    three = [f for f in ('three_lift_000.png', 'three_lift_100.png', 'three_cl_1.png', 'three_closed.png') if os.path.exists(os.path.join(out, f))]
    if three:
        im = Image.new('RGB', (S * len(three), S + pad), (18, 18, 20)); d = ImageDraw.Draw(im)
        for i, f in enumerate(three):
            p = Image.open(os.path.join(out, f)).convert('RGB'); p.thumbnail((S, S)); im.paste(p, (i * S + (S - p.width) // 2, pad)); d.text((i * S + 8, 6), 'three.js r170: ' + f[6:-4], font=F, fill=(230, 230, 230))
        im.save(os.path.join(out, 'sheet_three.png')); print('SHEET', os.path.join(out, 'sheet_three.png'))


def render(glb, za, out, quick):
    import bpy, bmesh
    from mathutils import Vector, Matrix
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'METAL'; prefs.get_devices()
        for d in prefs.devices: d.use = True
        sc.cycles.device = 'GPU'
    except Exception as e: print('GPU not set', e)
    sc.cycles.samples = 24 if quick else 96; sc.cycles.use_denoising = True; sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    try: sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: sc.view_settings.look = 'None'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1)
    bpy.ops.import_scene.gltf(filepath=glb)
    ob = {o.name: o for o in bpy.data.objects}; root = ob['larynx_view']; muc = ob['mucosa']; keys = muc.data.shape_keys.key_blocks
    if os.environ.get('LARYNX_CLAY'):                # plain grey, to judge the shape without the textures
        cl = bpy.data.materials.new('clay'); cl.use_nodes = True; cl.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.6, 0.6, 0.6, 1); muc.data.materials.clear(); muc.data.materials.append(cl)
    bpy.context.view_layer.update()
    tr = root['z_anatomy_to_asset']; off = Vector((0, -tr['oy_mm'] * 0.001, -tr['oz_mm'] * 0.001))
    P = {n: ob[n].matrix_world.translation.copy() for n in ('eye', 'glottis_center', 'incisors_upper', 'incisors_lower', 'vallecula')}
    # Blender's importer turns a glTF node's own axes too: glTF +X, +Y, +Z of the anchor are the object's +X, +Z, -Y here
    E = ob['eye'].matrix_world.to_3x3().normalized(); right = E @ Vector((1, 0, 0)); up = E @ Vector((0, 0, 1)); view = E @ Vector((0, 1, 0))
    eye = Matrix((right, up, -view)).transposed().to_4x4(); eye.translation = P['eye']; axis = -view
    print('EYE looks at the glottis within %.2f degrees' % math.degrees(view.angle(P['glottis_center'] - P['eye'])))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.clip_start = 0.001; cam.data.clip_end = 5

    def set_keys(v):
        for k in keys[1:]: k.value = v.get(k.name, 0.0)
        if 'blade_standin' in bpy.data.objects: set_plate(v.get('epiglottis_lift', 0.0))

    def shot(name, size):
        sc.render.resolution_x, sc.render.resolution_y = size; sc.render.filepath = os.path.join(out, name + '.png'); bpy.ops.render.render(write_still=True); print('SHOT', sc.render.filepath)

    # ---- the laryngoscopic pictures
    spot = bpy.data.objects.new('lamp', bpy.data.lights.new('lamp', 'SPOT')); sc.collection.objects.link(spot)
    spot.data.spot_size = math.radians(70); spot.data.spot_blend = 0.5; spot.data.shadow_soft_size = 0.002; spot.data.energy = 0.26
    spot.matrix_world = Matrix.Translation(P['glottis_center'] + axis * 0.110) @ eye.to_3x3().to_4x4()
    # the black card with the mouth-sized hole: 46 mm wide, 36 mm high, centred on the line of sight at the incisors
    mouth = P['glottis_center'] + axis * (P['incisors_upper'] - P['glottis_center']).dot(axis)
    bm = bmesh.new(); n = 64; inner = []; outer = []
    for i in range(n):
        a = math.tau * i / n; inner.append(bm.verts.new(mouth + right * (0.023 * math.cos(a)) + up * (0.018 * math.sin(a)))); outer.append(bm.verts.new(mouth + right * (0.5 * math.cos(a)) + up * (0.5 * math.sin(a))))
    for i in range(n): bm.faces.new([inner[i], inner[(i + 1) % n], outer[(i + 1) % n], outer[i]])
    me = bpy.data.meshes.new('card'); bm.to_mesh(me); bm.free(); card = bpy.data.objects.new('card', me); sc.collection.objects.link(card)
    cm = bpy.data.materials.new('card'); cm.use_nodes = True; cm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0, 0, 0, 1); cm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1.0
    cm.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0.0; me.materials.append(cm)
    # a dark plate where a blade would lie on the tongue, from the top of the modelled tongue base out past the teeth: a
    # stand-in, so the top of the picture is not a view past the cut edge of the lining to its outside
    bmat = bpy.data.materials.new('blade_standin'); bmat.use_nodes = True; bb = bmat.node_tree.nodes['Principled BSDF']; bb.inputs['Base Color'].default_value = (0.03, 0.03, 0.035, 1); bb.inputs['Roughness'].default_value = 0.6
    v0 = Vector(root['anchors_at_lift_0']['vallecula']); v0 = root.matrix_world @ Vector((v0.x, -v0.z, v0.y)); pm = bpy.data.meshes.new('blade_standin'); plate = bpy.data.objects.new('blade_standin', pm); sc.collection.objects.link(plate)

    def set_plate(lift):                       # it follows the tongue base, which the lift carries forward
        v = v0.lerp(P['vallecula'], lift); lo = P['incisors_lower'] + (P['incisors_upper'] - P['incisors_lower']).normalized() * 0.012; d = (lo - v).normalized(); a0 = v + d * 0.034; a1 = lo + d * 0.03
        bm = bmesh.new(); bm.faces.new([bm.verts.new(p) for p in (a0 - right * 0.022, a0 + right * 0.022, a1 + right * 0.022, a1 - right * 0.022)]); bm.to_mesh(pm); bm.free()
        if not pm.materials: pm.materials.append(bmat)
    cam.matrix_world = eye; dist = (P['eye'] - mouth).length; cam.data.sensor_fit = 'HORIZONTAL'; cam.data.sensor_width = 36; cam.data.lens = 18 * dist / 0.015          # the frame is 30 mm wide at the incisors: inside the hole, about what a blade leaves
    sc.view_settings.exposure = 0.0
    S = 420 if quick else 800
    for name, _, v in PANELS: set_keys(v); shot(name, (S, S))
    set_keys({'epiglottis_lift': 1.0, 'glottis_open': 0.0}); shot('closed', (S, S))
    cam.data.lens *= 1.9; set_keys({'epiglottis_lift': 1.0, 'glottis_open': 1.0}); shot('close_lift_100', (S, S)); set_keys({'epiglottis_lift': 0.0, 'glottis_open': 1.0}); shot('close_lift_000', (S, S))

    # ---- from straight above the inlet (an endoscope's place), same lamp idea: light at the camera
    card.hide_render = True; plate.hide_render = True; set_keys({'epiglottis_lift': 0.32, 'glottis_open': 1.0})
    g = P['glottis_center']; c = g + Vector((0, 0.004, 0.046)); z = (c - (g + Vector((0, -0.002, 0)))).normalized(); x = Vector((-1, 0, 0)); y = z.cross(x)
    M = Matrix((x, y, z)).transposed().to_4x4(); M.translation = c; cam.matrix_world = M; cam.data.lens = 15; spot.matrix_world = M; spot.data.spot_size = math.radians(120); spot.data.energy = 0.06
    shot('topdown', (S * 4 // 3, S))

    # ---- cutaway: everything on the patient's left of the midline removed; the lining is drawn half clear so that the
    # cartilages behind it show, and in the cut itself each cartilage's section lies beside the lining's edge
    spot.hide_render = True
    with bpy.data.libraries.load(za) as (src, dst): dst.objects = [n for n in src.objects if n in ('ZA_Epiglottis', 'ZA_Arytenoid cartilage.l', 'ZA_Arytenoid cartilage.r', 'ZA_Corniculate cartilage.l', 'ZA_Corniculate cartilage.r', 'ZA_Cricoid cartilage', 'ZA_Thyroid cartilage', 'ZA_Hyoid bone', 'ZA_Trachea')]
    bone = bpy.data.materials.new('cart'); bone.use_nodes = True; bone.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.55, 0.60, 0.42, 1); bone.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.55

    def halve(o, x0):
        bm = bmesh.new(); bm.from_mesh(o.data); inv = o.matrix_world.inverted()
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=inv @ Vector((x0, 0, 0)), plane_no=inv.to_3x3() @ Vector((1, 0, 0)), clear_outer=True); bm.to_mesh(o.data); bm.free()
    for o in dst.objects:
        sc.collection.objects.link(o); o.matrix_world = Matrix.Translation(off); o.data.materials.clear(); o.data.materials.append(bone); halve(o, 0.0)
        for p in o.data.polygons: p.use_smooth = True
    dg = bpy.context.evaluated_depsgraph_get(); half = bpy.data.objects.new('half', bpy.data.meshes.new_from_object(muc.evaluated_get(dg))); sc.collection.objects.link(half); half.matrix_world = muc.matrix_world.copy(); halve(half, 0.0003)
    muc.hide_render = True
    if not os.environ.get('LARYNX_CLAY'):
        mm_ = half.data.materials[0].copy(); half.data.materials.clear(); half.data.materials.append(mm_); nt = mm_.node_tree; outn = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0]; srf = outn.inputs['Surface'].links[0].from_socket
        mix = nt.nodes.new('ShaderNodeMixShader'); tr_ = nt.nodes.new('ShaderNodeBsdfTransparent'); mix.inputs[0].default_value = 0.72; nt.links.new(tr_.outputs[0], mix.inputs[1]); nt.links.new(srf, mix.inputs[2]); nt.links.new(mix.outputs[0], outn.inputs['Surface'])
    for nme, loc, en, sz in (('key', (0.35, -0.30, 0.25), 9, 0.3), ('fill', (0.30, 0.3, 0.0), 4, 0.5), ('top', (0.1, -0.1, 0.5), 3, 0.4)):
        ld = bpy.data.lights.new(nme, 'AREA'); ld.size = sz; ld.energy = en; lo = bpy.data.objects.new(nme, ld); sc.collection.objects.link(lo)
        tgt = g + Vector((0, -0.01, 0.01)); lo.location = tgt + Vector(loc); lo.rotation_euler = (tgt - lo.location).to_track_quat('-Z', 'Y').to_euler()
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.05, 0.05, 0.055, 1)
    tgt = g + Vector((0, -0.016, 0.006)); cam.data.type = 'ORTHO'; cam.data.ortho_scale = 0.125; cam.location = tgt + Vector((0.40, -0.17, 0.10)); cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
    shot('cutaway', (S * 4 // 3, S))


if __name__ == '__main__':
    if '--sheet' in sys.argv: sheet(sys.argv[sys.argv.index('--sheet') + 1])
    else:
        a = sys.argv[sys.argv.index('--') + 1:]; os.makedirs(a[2], exist_ok=True); render(a[0], a[1], a[2], '--quick' in a)
