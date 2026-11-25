"""arm_review.py: quick pictures of the arms and of each solved pose with the thing it holds (EEVEE, studio light), for looking
at while authoring. Called by build_arms.py --review DIR, or alone on the saved .blend:
   blender -b ARMS.blend --python tools/props/hands/arm_review.py -- ARMS.raw.json OUTDIR [pose ...]
The held things are drawn from the same primitive shapes the contact solve uses (arm_poses.shapes), not from the game's models."""
import bpy, sys, os, math, json
import numpy as np
from mathutils import Matrix, Vector, Quaternion


def setup(res=(1100, 825)):
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
    sc.render.resolution_x, sc.render.resolution_y = res; sc.render.film_transparent = False; sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.57, 0.6, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
    for i, (loc, e) in enumerate((((0.5, -0.6, 0.9), 4.0), ((-0.7, -0.3, 0.4), 2.0), ((0.0, 0.8, 0.5), 2.0))):
        l = bpy.data.lights.new('l%d' % i, 'SUN'); l.energy = e; o = bpy.data.objects.new('l%d' % i, l); sc.collection.objects.link(o); o.rotation_euler = Vector(loc).to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('c'); cam.lens = 50; cam.clip_start = 0.01; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    return co


def look(co, target, d, dist, up=(0, 0, 1)):
    d = Vector(d).normalized(); co.location = Vector(target) + d * dist
    co.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()


def prim(sh, M, name):
    """Draw one solver shape (object frame) under the world matrix M."""
    mat = bpy.data.materials.get('rv_' + sh.get('mat', 'obj'))
    if not mat:
        mat = bpy.data.materials.new('rv_' + sh.get('mat', 'obj')); mat.use_nodes = True; b = mat.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = {'obj': (0.85, 0.87, 0.86, 1), 'dark': (0.08, 0.08, 0.09, 1), 'label': (0.9, 0.78, 0.1, 1), 'glass': (0.7, 0.8, 0.85, 1)}[sh.get('mat', 'obj')]; b.inputs['Roughness'].default_value = 0.4
    if sh['type'] == 'cyl':
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=sh['r'], depth=sh['z1'] - sh['z0']); o = bpy.context.object
        o.matrix_world = M @ Matrix.Translation((sh.get('c', (0, 0))[0], sh.get('c', (0, 0))[1], (sh['z0'] + sh['z1']) / 2))
    elif sh['type'] == 'plate':
        bpy.ops.mesh.primitive_cube_add(size=2); o = bpy.context.object; o.matrix_world = M @ Matrix.Translation((0, 0, sh['zc'])) @ Matrix.Diagonal((sh['a'], sh['b'], sh['half'], 1))
    else:
        bpy.ops.mesh.primitive_cube_add(size=2); o = bpy.context.object; o.matrix_world = M @ Matrix.Translation(sh['c']) @ Matrix.Diagonal((*sh['half'], 1))
    o.name = name; o.data.materials.append(mat); return o


def render(out, rigs, info, outdir, names=None):
    os.makedirs(outdir, exist_ok=True); co = setup(); import arm_poses
    def shot(path, target, d, dist):
        look(co, target, d, dist); bpy.context.scene.render.filepath = path; bpy.ops.render.render(write_still=True)
    for s_ in ('L', 'R'):
        ob, ao = out[s_]
        for pb in ao.pose.bones: pb.rotation_mode = 'QUATERNION'
    # the arms at rest
    for s_ in ('L', 'R'): out[s_][1].location = ((-0.25 if s_ == 'L' else 0.25), 0, 0)
    if not names: shot(os.path.join(outdir, 'rest_back.png'), (0, 0, 0.12), (0.2, 1, 0.3), 1.2); shot(os.path.join(outdir, 'rest_palm.png'), (0, 0, 0.12), (-0.2, -1, 0.3), 1.2)
    for s_ in ('L', 'R'): out[s_][1].location = (0, 0, 0)
    for name, P in info.get('poses', {}).items():
        if names and name not in names: continue
        s_ = P['side']; ob, ao = out[s_]; rig = rigs[s_]; out['R' if s_ == 'L' else 'L'][0].hide_render = True; ob.hide_render = False
        keys = P['keys']; pick = sorted(set([0, len(keys) // 2, len(keys) - 1]))
        for ki in pick:
            K = keys[ki]; made = []
            for pb in ao.pose.bones:
                n = pb.name[:-2]; i = rig.at[n]; q = K['q'].get(n)
                if q is None: pb.rotation_quaternion = Quaternion(); continue
                L = Quaternion((q[3], q[0], q[1], q[2])).to_matrix(); R0 = Matrix(rig.local[i][:3, :3].tolist()); pb.rotation_quaternion = (R0.inverted() @ L).to_quaternion()
            bpy.context.view_layer.update()
            Wm = Matrix(rig.rest[rig.at['wrist']].tolist()); G = Wm @ Matrix(np.array(K['grip'] or np.eye(4).ravel()).reshape(4, 4).tolist())
            for j, sh in enumerate(arm_poses.shapes(P['thing'], K.get('param')) if P['thing'] else []):
                if not sh.get('ghost'): made.append(prim(sh, G, 'rv%d' % j))
            c = G.translation
            for vi, (d, dist) in enumerate((((0.3 * rig.s, 0.9, 0.5), 0.42), ((-0.9 * rig.s, -0.2, 0.2), 0.42), ((0.1, -0.6, -0.8), 0.42), ((0.9 * rig.s, 0.1, 0.3), 0.42))):
                shot(os.path.join(outdir, '%s_k%02d_v%d.png' % (name, ki, vi)), tuple(c), d, dist)
            for o in made: bpy.data.objects.remove(o)
        out['R' if s_ == 'L' else 'L'][0].hide_render = False
