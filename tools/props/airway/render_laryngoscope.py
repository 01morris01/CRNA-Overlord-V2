"""render_laryngoscope.py: review pictures of a finished laryngoscope file, alone and next to a second one.

   blender -b --factory-startup --python tools/props/airway/render_laryngoscope.py -- SUBJECT.glb OTHER.glb OUTDIR
   python3 -I tools/props/airway/render_laryngoscope.py OUTDIR          (writes the caption strip under each picture; needs Pillow)

Cycles, a neutral grey backdrop seen only by the camera, a graded studio environment seen only by the metal, and three soft
lights that travel with the camera (key above-left, fill right, rim behind), so the polished shapes read from every side.
Coordinates below are the file's own glTF frame in meters (+Y up the handle, +Z along the blade, +X the user's left)."""
import sys, os, json, math
try:
    import bpy
    from mathutils import Vector, Matrix
except ImportError:
    bpy = None


def g2b(p): return Vector((p[0], -p[2], p[1]))             # glTF frame -> Blender's (the importer turns +Y up into +Z up)


def scene_setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 96; sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'; sc.render.film_transparent = False
    w = bpy.data.worlds.new('studio'); sc.world = w; w.use_nodes = True; nt = w.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld'); mix = nt.nodes.new('ShaderNodeMixShader'); lp = nt.nodes.new('ShaderNodeLightPath')
    env = nt.nodes.new('ShaderNodeBackground'); cam = nt.nodes.new('ShaderNodeBackground'); cam.inputs[0].default_value = (0.36, 0.37, 0.38, 1)
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); mp = nt.nodes.new('ShaderNodeMapRange'); ramp = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], mp.inputs[0]); mp.inputs[1].default_value = -1; mp.inputs[2].default_value = 1
    nt.links.new(mp.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements; e[0].position = 0.0; e[0].color = (0.02, 0.02, 0.025, 1); e[1].position = 1.0; e[1].color = (0.9, 0.9, 0.9, 1)
    for pos, v in ((0.42, 0.06), (0.52, 0.30), (0.75, 0.55)):
        el = ramp.color_ramp.elements.new(pos); el.color = (v, v, v * 1.02, 1)
    nt.links.new(ramp.outputs[0], env.inputs[0]); env.inputs[1].default_value = 0.9
    nt.links.new(lp.outputs['Is Camera Ray'], mix.inputs[0]); nt.links.new(env.outputs[0], mix.inputs[1]); nt.links.new(cam.outputs[0], mix.inputs[2]); nt.links.new(mix.outputs[0], out.inputs[0])
    c = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(c); sc.camera = c
    lights = []
    for name, size in (('key', 0.5), ('fill', 0.7), ('rim', 0.35)):
        L = bpy.data.objects.new(name, bpy.data.lights.new(name, 'AREA')); L.data.size = size; sc.collection.objects.link(L); lights.append(L)
    return sc, c, lights


def load(path, offset=(0, 0, 0)):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path); new = [o for o in bpy.data.objects if o not in before]
    for o in new:
        if o.parent is None: o.location = o.location + g2b(offset)
    return new


def shoot(sc, cam, lights, out, name, eye, target, up, ortho=None, lens=70, res=(1600, 1000), caption=''):
    """eye, target, up in the glTF frame. ortho = picture width in meters (None: perspective with `lens`)."""
    e, t, u = g2b(eye), g2b(target), g2b(up); f = (t - e).normalized(); r = f.cross(u).normalized(); u2 = r.cross(f)
    M = Matrix((r, u2, -f)).transposed().to_4x4(); M.translation = e; cam.matrix_world = M
    cam.data.type = 'ORTHO' if ortho else 'PERSP'
    if ortho: cam.data.ortho_scale = ortho
    else: cam.data.lens = lens
    cam.data.clip_start = 0.01; cam.data.clip_end = 10
    d = 0.75
    for L, (dx, dy, dz, watts) in zip(lights, ((-0.55, 0.65, 0.55, 26), (0.75, 0.05, 0.6, 7), (0.35, 0.5, -0.75, 16))):
        p = t + (r * dx + u2 * dy - f * dz).normalized() * d; L.location = p
        L.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler(); L.data.energy = watts
    sc.render.resolution_x, sc.render.resolution_y = res; sc.render.filepath = os.path.join(out, name + '.png')
    bpy.ops.render.render(write_still=True)
    return {'file': name + '.png', 'caption': caption}


def main_blender(subject, other, out):
    os.makedirs(out, exist_ok=True); sc, cam, lights = scene_setup(); caps = []
    load(subject)
    S = lambda *a, **k: caps.append(shoot(sc, cam, lights, out, *a, **k))
    C = (0, 0.066, 0.088)                                   # middle of the whole instrument
    S('01-side-from-right', (-1, C[1], C[2]), C, (0, 1, 0), ortho=0.25, res=(1600, 1280), caption='Side, seen from the user\'s right (the open side of the channel). Handle up, tip to the right.')
    S('02-side-from-left', (1, C[1], C[2]), C, (0, 1, 0), ortho=0.25, res=(1600, 1280), caption='Side, seen from the user\'s left (the closed wall of the flange). Tip to the left.')
    B = (0, -0.008, 0.09)                                   # middle of the blade
    S('03-top-from-handle-side', (0, 1, B[2]), (0, 0, B[2]), (1, 0, 0), ortho=0.24, res=(1600, 520), caption='Top (looking down the handle onto the tongue side of the blade). User\'s left is up, tip to the right.')
    S('04-underside', (0, -1, B[2]), (0, 0, B[2]), (-1, 0, 0), ortho=0.24, res=(1600, 520), caption='Underside (the side away from the handle): the flange curling under the spatula. User\'s left is down, tip to the right.')
    S('05-front-from-tip', (0, -0.004, 1), (0, -0.004, 0), (0, 1, 0), ortho=0.085, res=(1200, 1100), caption='Along the blade from the tip toward the heel. User\'s LEFT is on the RIGHT of this picture: the flange wall is on the right, the channel opens to the left.')
    S('06-along-blade-from-heel-users-view', (0, -0.004, -1), (0, -0.004, 0), (0, 1, 0), ortho=0.085, res=(1200, 1100), caption='Along the blade from behind the heel (the user\'s line of sight). User\'s left is on the left: flange wall on the left, channel open to the right.')
    S('07-three-quarter-right', (-0.30, 0.16, 0.36), (0, 0.035, 0.085), (0, 1, 0), lens=85, res=(1600, 1280), caption='Three-quarter view from the user\'s right and above, toward the open channel.')
    S('08-three-quarter-left-below', (0.26, -0.16, 0.38), (0, 0.02, 0.085), (0, 1, 0), lens=85, res=(1600, 1280), caption='Three-quarter view from the user\'s left and below: the closed flange wall and the upturned tip.')
    S('09-heel-close-from-right', (-1, 0.0, 0.012), (0, 0.0, 0.012), (0, 1, 0), ortho=0.085, res=(1400, 1100), caption='Heel on the hinge pin, from the user\'s right.')
    S('10-heel-close-three-quarter', (-0.12, -0.10, -0.16), (0, -0.004, 0.012), (0, 1, 0), lens=110, res=(1400, 1100), caption='Heel, fork and the open back of the channel, from behind, right and below.')
    S('11-tip-close-from-right', (-1, -0.008, 0.15), (0, -0.008, 0.15), (0, 1, 0), ortho=0.11, res=(1600, 640), caption='Tip from the user\'s right: where the flange runs out, the lens, and the upturn.')
    if other:
        load(other, offset=(0, 0, -0.27))
        S('12-side-by-side-with-mac-side', (-1, C[1], -0.035), (0, C[1], -0.035), (0, 1, 0), ortho=0.50, res=(2200, 1000), caption='From the user\'s right, same scale. Left: Macintosh 4. Right: Miller 3.')
        for o in bpy.data.objects:
            if o.parent is None and o.type == 'EMPTY' and abs(o.location.y - 0.27) < 1e-6: o.location = g2b((0.11, 0, 0))
        S('13-side-by-side-with-mac-three-quarter', (-0.42, 0.27, 0.64), (0.055, 0.055, 0.075), (0, 1, 0), lens=70, res=(1800, 1300), caption='Same scale. Nearer the camera: Miller 3. Behind it: Macintosh 4.')
    json.dump(caps, open(os.path.join(out, 'captions.json'), 'w'), indent=1)


def main_captions(out):
    from PIL import Image, ImageDraw, ImageFont
    font = None
    for f in ('/System/Library/Fonts/Helvetica.ttc', '/System/Library/Fonts/Supplemental/Arial.ttf'):
        if os.path.exists(f): font = ImageFont.truetype(f, 26); break
    for c in json.load(open(os.path.join(out, 'captions.json'))):
        p = os.path.join(out, c['file']); im = Image.open(p).convert('RGB'); w, h = im.size
        if im.info.get('captioned'): continue
        words = c['caption'].split(); lines = ['']; dr = ImageDraw.Draw(im)
        for wd in words:
            if dr.textlength((lines[-1] + ' ' + wd).strip(), font=font) > w - 36: lines.append('')
            lines[-1] = (lines[-1] + ' ' + wd).strip()
        strip = Image.new('RGB', (w, h + 22 + 32 * len(lines)), (24, 26, 28)); strip.paste(im, (0, 0))
        for k, ln in enumerate(lines): ImageDraw.Draw(strip).text((18, h + 12 + 32 * k), ln, fill=(235, 235, 235), font=font)
        from PIL import PngImagePlugin
        meta = PngImagePlugin.PngInfo(); meta.add_text('captioned', '1'); strip.save(p, pnginfo=meta)


if __name__ == '__main__':
    if bpy:
        a = sys.argv[sys.argv.index('--') + 1:]; main_blender(a[0], a[1] if len(a) > 2 else None, a[-1])
    else:
        main_captions(sys.argv[1])
