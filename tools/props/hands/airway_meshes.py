"""airway_meshes.py: the airway items as the game draws them (vertices and triangles of every mesh, in each file's own glTF
root frame, meters), for the arm-pose solve (arm_airway.py). The .glb files are Draco-compressed, so Blender's importer reads
them; Blender's Z-up world is turned back to glTF's Y-up here.

   blender -b --factory-startup --python tools/props/hands/airway_meshes.py -- REPO OUTDIR
Writes OUTDIR/<file>.npz: for each mesh node N, N.V (n, 3) and N.F (m, 3); for the bag also bag.fill and bag.squeeze (the
morph targets' vertex offsets, glTF root frame)."""
import bpy, sys, os
import numpy as np

FILES = ['face_mask_adult', 'reservoir_bag_3l', 'laryngoscope_mac']


def to_gltf(a): return np.c_[a[:, 0], a[:, 2], -a[:, 1]]


def dump(path, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    bpy.context.view_layer.update(); data = {}
    for ob in bpy.data.objects:
        if ob.type != 'MESH': continue
        me = ob.data; M = np.array(ob.matrix_world); n = len(me.vertices)
        def world(co): co = np.c_[co, np.ones(len(co))] @ M.T; return to_gltf(co[:, :3])
        me.calc_loop_triangles(); F = np.array([t.vertices[:] for t in me.loop_triangles], np.int32)
        if me.shape_keys:
            kb = me.shape_keys.key_blocks; base = np.array([v.co[:] for v in kb[0].data]); data[ob.name + '.V'] = world(base)
            for k in kb[1:]: data[ob.name + '.' + k.name] = world(np.array([v.co[:] for v in k.data])) - world(base)
        else: data[ob.name + '.V'] = world(np.array([v.co[:] for v in me.vertices]))
        data[ob.name + '.F'] = F
        print('MESH', os.path.basename(path), ob.name, n, 'verts', len(F), 'tris', [k.name for k in me.shape_keys.key_blocks] if me.shape_keys else '')
    np.savez_compressed(out, **data)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:]; repo, outdir = argv[0], argv[1]; os.makedirs(outdir, exist_ok=True)
    for f in FILES: dump(os.path.join(repo, 'assets/models/airway', f + '.glb'), os.path.join(outdir, f + '.npz'))
