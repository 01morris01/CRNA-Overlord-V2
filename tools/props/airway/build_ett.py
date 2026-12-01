"""build_ett.py: an adult cuffed tracheal tube, size 7.5, with its stylet. Authored in Blender (the owner asked for it on
1 Dec 2026; no professional open model of a cuffed tube could be downloaded without a sign-in, see docs/pilot/PRODUCTION-ROADMAP.md).

   blender -b --factory-startup --python tools/props/airway/build_ett.py -- OUTDIR

What is from a standard and what is assumed (mm):
  ISO 5361 (tracheal tubes): designated size = inside diameter 7.5; radius of curvature 140 +-20 (the Magill curve);
    bevel 38 +-10 degrees to the long axis, opening to the left seen from the concave side; a Murphy eye opposite the bevel.
  ISO 5356-1: the 15 mm male conical connector (15.47 at 10 mm from the leading end, taper 1:40).
  Assumed (typical of adult PVC tubes, not measured from one maker's product): outside diameter 10.2, length 320, a
    high-volume low-pressure barrel cuff 42 long and 27 across when inflated whose distal shoulder is 22 from the tip, the
    pilot line leaving the tube 85 from the machine end, depth marks every 20 from 160 to 280 from the tip (lines only: no
    printed numerals), a vocal cord guide line 12 above the cuff, a 14 Fr (4.7) stylet. Faculty should say if any of it
    would mislead a student.

Frame (meters, glTF): origin = the machine end of the tube on its axis; the axis leaves along +Z and curves toward +Y (+Y is
the concave side, the patient's front when the tube is in place); +X is the patient's left.
Nodes: ett (root) > tube, marks, cuff (morph `inflate`: 0 = empty and gathered on the tube, 1 = inflated), pilot (line, valve
and pilot balloon; morph `inflate` on the balloon), connector, stylet (as inserted; remove it by hiding or moving the node).
Anchors: conn (the top of the 15 mm connector, +Z out of the tube), mouth (the axis at the 22 cm mark, +Z toward the tip),
tip, cuff_center, pilot_balloon, grip (where a hand holds it to pass it, +Z toward the tip), stylet_handle."""
import bpy, sys, os, math, json
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit, specs
from kit import MM

TAU = math.tau
ID, OD, LEN, RC = 7.5, 10.2, 320.0, 140.0
BEVEL = math.radians(38.0)
CUFF_LEN, CUFF_D, CUFF_TIP = 42.0, 27.0, 22.0            # cuff length, inflated diameter, distal shoulder to the tip
PILOT_EXIT = 85.0                                         # from the machine end
MARKS = [160, 180, 200, 220, 240, 260, 280]               # from the tip
C15 = specs.CONE15


def axis(s):
    """The tube's axis at distance s (mm) from the machine end: point, tangent, the normal toward the concave side (+Y at s=0), and +X."""
    th = s / RC
    return (Vector((0.0, RC * (1 - math.cos(th)), RC * math.sin(th))), Vector((0.0, math.sin(th), math.cos(th))), Vector((0.0, math.cos(th), -math.sin(th))), Vector((1.0, 0.0, 0.0)))


def at(s, r, a):
    """A point at radius r (mm) and angle a about the axis (a = 0 on the concave side, a = 90 degrees toward +X). Meters."""
    p, t, n, b = axis(s); return (p + n * (r * math.cos(a)) + b * (r * math.sin(a))) * MM


def surf(name, fn, nu, nv, mat, wrap_u=True, flip=False, smooth=True):
    """A parametric surface with its vertices in a known order ((nv + 1) rows of nu), so that shape keys can be written by index."""
    verts = [tuple(fn(i / nu, j / nv)) for j in range(nv + 1) for i in range(nu)]; faces = []
    for j in range(nv):
        for i in range(nu if wrap_u else nu - 1):
            a, b, c, d = j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i
            faces.append((a, d, c, b) if flip else (a, b, c, d))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    for p in me.polygons: p.use_smooth = smooth
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if mat: me.materials.append(mat)
    return o


def key(o, name, fn, nu, nv):
    if not o.data.shape_keys: o.shape_key_add(name='Basis')
    k = o.shape_key_add(name=name, from_mix=False)
    for j in range(nv + 1):
        for i in range(nu):
            k.data[j * nu + i].co = Vector(fn(i / nu, j / nv))
    return k


def tube_end(u):
    """Where the wall ends at the tip for angle u (0..1): the bevel is cut at 38 degrees to the axis and opens toward the
    patient's left (+X), so the wall is longest on the right (-X) and shortest on the left."""
    a = u * TAU; return LEN - (OD / math.tan(BEVEL)) * (1 + math.sin(a)) / 2


def build_tube(pvc):
    NU, NV = 40, 150
    def wall(r, off=0.0):
        def fn(u, v): s = v * tube_end(u); return at(s, r, u * TAU)
        return fn
    outer = surf('tube_outer', wall(OD / 2), NU, NV, pvc); inner = surf('tube_inner', wall(ID / 2), NU, NV, pvc, flip=True)
    def lip(u, v): return at(tube_end(u), ID / 2 + (OD - ID) / 2 * v, u * TAU)                # the cut face of the bevel
    def rim(u, v): return at(0.0, ID / 2 + (OD - ID) / 2 * v, u * TAU)
    o = kit.join('tube', [outer, inner, surf('tube_lip', lip, NU, 2, pvc), surf('tube_rim', rim, NU, 1, pvc, flip=True)])
    bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-6); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    # the Murphy eye: an oval hole through the wall on the right (-X), opposite the bevel's opening, 16 mm from the tip
    p, t, n, b = axis(LEN - 19.0); cut = kit.sweep('eye_cut', [tuple((p - b * 12.0) * MM), tuple((p - b * 1.0) * MM)], radius=2.6 * MM, seg=24, cap0=True, cap1=True)
    cut.scale = (1, 1, 1); M = Matrix.Translation(p * MM) @ Matrix.Diagonal((1, 1, 1, 1)); cut.data.transform(Matrix.Translation(-(p * MM)))
    stretch = Matrix.Identity(4); tt = Vector(t); stretch = Matrix.Translation(p * MM) @ (Matrix.Identity(3) + 0.9 * Matrix((tt * tt.x, tt * tt.y, tt * tt.z))).to_4x4(); cut.data.transform(stretch)      # 1.9 times longer along the tube
    m = o.modifiers.new('eye', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = cut; m.solver = 'EXACT'; kit.apply_mods(o); bpy.data.objects.remove(cut)
    for pl in o.data.polygons: pl.use_smooth = True
    return o


def build_marks(ink, blue):
    out = []
    for d in MARKS + [CUFF_TIP + CUFF_LEN + 12.0, CUFF_TIP + CUFF_LEN + 14.5]:                # depth lines, then the double vocal cord guide
        s0 = LEN - d; w = 0.55 if d in MARKS else 0.9
        def fn(u, v, s0=s0, w=w): a = (-0.30 + 0.60 * u) * TAU + math.pi; return at(s0 - w / 2 + w * v, OD / 2 + 0.03, a)      # a band over the convex side, where the print is read
        out.append(surf('mark', fn, 16, 1, ink, wrap_u=False))
    def line(u, v): a = math.pi + (-0.012 + 0.024 * u) * TAU; return at(2.0 + (LEN - 30.0) * v, OD / 2 + 0.03, a)      # the radiopaque line, full length, on the convex side
    out.append(surf('xray_line', line, 2, 120, blue, wrap_u=False))
    return kit.join('marks', out)


def cuff_fn(k):
    """The cuff's surface for inflation k (0 empty, 1 full). Empty: gathered close on the tube in soft pleats. Full: a barrel."""
    s1 = LEN - CUFF_TIP; s0 = s1 - CUFF_LEN
    def fn(u, v):
        s = s0 + CUFF_LEN * v; a = u * TAU; sh = min(1.0, v / 0.34, (1 - v) / 0.34); sh = math.sin(sh * math.pi / 2) ** 0.8              # rounded shoulders, bonded to the tube at both ends
        full = OD / 2 + 0.25 + (CUFF_D / 2 - OD / 2 - 0.25) * sh * (0.9 + 0.1 * math.sin(v * math.pi))
        flat = OD / 2 + 0.25 + sh * (0.9 + 0.75 * math.sin(a * 9 + v * 5.0) + 0.35 * math.sin(a * 4 - v * 9.0))
        return at(s, flat + (full - flat) * k, a)
    return fn


def build_cuff(mat):
    NU, NV = 72, 40; o = surf('cuff', cuff_fn(0.0), NU, NV, mat); key(o, 'inflate', cuff_fn(1.0), NU, NV); return o


def balloon_fn(k, origin, ax, up):
    """The pilot balloon: a flat oval pillow 30 x 15 mm, 3 mm thick when empty and 9 when full."""
    side = ax.cross(up).normalized()
    def fn(u, v):
        a = u * TAU; z = -15.0 + 30.0 * v; e = math.sin(v * math.pi) ** 0.55; th = (1.5 + 3.0 * k) * e; wd = 7.5 * e + 1.1
        return tuple((origin + ax * z + side * (wd * math.cos(a)) + up * (th * math.sin(a))) * MM)
    return fn


def build_pilot(pvc, blue, white):
    # the line: out of the wall on the left-front, alongside the tube toward the machine end, then free in a soft loop to the balloon
    p0 = at(PILOT_EXIT, OD / 2 + 0.2, math.radians(60)); p, t, n, b = axis(PILOT_EXIT)
    pts = [Vector(at(PILOT_EXIT + 18.0, OD / 2 - 0.4, math.radians(60))), Vector(p0), Vector(at(PILOT_EXIT - 22.0, OD / 2 + 7.0, math.radians(62))), Vector(at(PILOT_EXIT - 55.0, OD / 2 + 24.0, math.radians(70))),
           Vector(at(PILOT_EXIT - 70.0, OD / 2 + 52.0, math.radians(80))), Vector(at(PILOT_EXIT - 55.0, OD / 2 + 82.0, math.radians(86))), Vector(at(PILOT_EXIT - 30.0, OD / 2 + 100.0, math.radians(88)))]
    dense = []
    for i in range(len(pts) - 1):                                                              # Catmull-Rom through the points
        q0, q1, q2, q3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
        for k in range(10):
            x = k / 10; dense.append(0.5 * ((2 * q1) + (-q0 + q2) * x + (2 * q0 - 5 * q1 + 4 * q2 - q3) * x * x + (-q0 + 3 * q1 - 3 * q2 + q3) * x ** 3))
    dense.append(pts[-1]); line = kit.sweep('pilot_line', [tuple(q) for q in dense], radius=1.05 * MM, seg=10, mat=pvc)
    end = dense[-1] / MM; ax = (dense[-1] - dense[-4]).normalized(); up = Vector((1, 0, 0)) - ax * ax.x; up.normalize()
    c = end + ax * 16.0; NU, NV = 28, 20
    bal = surf('pilot_balloon_mesh', balloon_fn(0.0, c, ax, up), NU, NV, blue); key(bal, 'inflate', balloon_fn(1.0, c, ax, up), NU, NV)
    # the one-way valve: a short housing with a Luer socket, beyond the balloon
    v0 = c + ax * 15.0; prof = [(1.3, 0.0), (3.4, 0.6), (3.6, 6.0), (4.4, 6.4), (4.4, 9.0), (3.3, 9.4), (3.3, 16.0), (2.6, 16.4), (2.15, 16.4), (2.0, 10.0)]
    valve = kit.lathe('pilot_valve', [(r * MM, y * MM) for r, y in prof], seg=24, mat=white); kit.xform(valve, kit.look_matrix(tuple(v0 * MM), tuple(ax)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    return kit.join('pilot_line', [line, valve]), bal, c, ax, v0 + ax * 16.4


def build_connector(mat):
    """15 mm male cone, a flange with two flats to grip, and the barbed stem pushed into the tube. Along -Z from the origin (out of the tube)."""
    r10 = C15['d'] / 2; tp = C15['taper'] / 2; top = 31.0                                        # y here = distance out of the tube's end
    prof = [(ID / 2 + 0.05, -17.0), (ID / 2 + 0.25, -14.0), (ID / 2 + 0.05, -13.6), (ID / 2 + 0.3, -9.0), (ID / 2 + 0.05, -8.6), (ID / 2 + 0.3, -3.0), (ID / 2 + 0.3, 0.0),
            (OD / 2 + 1.6, 0.0), (OD / 2 + 3.2, 1.2), (OD / 2 + 3.2, 3.4), (r10 + tp * 17.0 + 0.2, 4.2), (r10 + tp * 17.0, 4.6), (r10 - tp * 10.0, top), (r10 - tp * 10.0 - 0.6, top + 0.5),
            (ID / 2 + 1.9, top + 0.5), (ID / 2 + 1.7, top - 1.0), (ID / 2 - 0.9, 3.0), (ID / 2 - 0.9, -17.0)]
    o = kit.lathe('connector', [(r * MM, y * MM) for r, y in prof], seg=48, mat=mat, sharp_deg=35)
    kit.xform(o, Matrix.Rotation(-math.pi / 2, 4, 'X'))                                         # +Y of the profile -> -Z (out of the tube)
    return o, top


def build_stylet(metal, sheath, top):
    """A malleable stylet as inserted: 15 mm short of the tip, along the axis, out through the connector, then bent over the connector's rim with a
    stop so it cannot advance."""
    path = [tuple(axis(s)[0] * MM) for s in [LEN - 15.0 - k * (LEN - 15.0) / 60 for k in range(61)]]            # tip end first, to the machine end
    out = [(0, 0, -z * MM) for z in (8.0, 16.0, 24.0, top + 4.0, top + 16.0)]
    bend = [(0, (1 - math.cos(a)) * 9.0 * MM, -(top + 16.0 + math.sin(a) * 9.0) * MM) for a in [k * math.pi / 2 / 8 for k in range(1, 9)]]
    tail = [(0, (9.0 + d) * MM, -(top + 25.0) * MM) for d in (8.0, 22.0, 34.0)]
    body = kit.sweep('stylet_body', path + out + bend + tail, radius=2.35 * MM, seg=14, mat=sheath, cap0=True, cap1=True)
    ring = kit.lathe('stylet_stop', [(2.4 * MM, -2.0 * MM), (5.2 * MM, -1.6 * MM), (5.6 * MM, 0), (5.2 * MM, 1.6 * MM), (2.4 * MM, 2.0 * MM)], seg=24, mat=metal)
    kit.xform(ring, Matrix.Translation((0, 0, -(top + 3.0) * MM)) @ Matrix.Rotation(-math.pi / 2, 4, 'X'))
    return kit.join('stylet', [body, ring]), (0, 43.0 * MM, -(top + 25.0) * MM)


def build(outdir):
    kit.reset()
    pvc = kit.material('ett_pvc', rgb=(0.93, 0.96, 0.97), rough=0.16, transmission=0.92, ior=1.47)
    cuffm = kit.material('ett_cuff', rgb=(0.95, 0.97, 0.98), rough=0.1, transmission=0.96, ior=1.47, double_sided=True)
    blue = kit.material('ett_blue', rgb=(0.09, 0.33, 0.69), rough=0.4)
    ink = kit.material('ett_print', rgb=(0.03, 0.03, 0.035), rough=0.55)
    white = kit.material('ett_connector', rgb=(0.9, 0.92, 0.93), rough=0.35, transmission=0.35, ior=1.5)
    metal = kit.material('stylet_metal', rgb=(0.72, 0.74, 0.76), rough=0.3, metal=1.0)
    sheath = kit.material('stylet_sheath', rgb=(0.86, 0.9, 0.93), rough=0.3, clearcoat=0.4)
    item = kit.Item('ett')
    item.part('tube', build_tube(pvc)); item.part('marks', build_marks(ink, blue)); item.part('cuff', build_cuff(cuffm))
    line, bal, bc, bax, vtop = build_pilot(pvc, blue, white); item.part('pilot', line); item.part('pilot_balloon_mesh', bal, parent='pilot')
    conn, top = build_connector(white); item.part('connector', conn)
    st, handle = build_stylet(metal, sheath, top); item.part('stylet', st)
    def frame(s, name, flip=False): p, t, n, b = axis(s); item.empty(name, at=tuple(p * MM), z=tuple(-t if flip else t), y=tuple(n))
    item.empty('conn', at=(0, 0, -(top + 0.5) * MM), z=(0, 0, -1), y=(0, 1, 0)); frame(LEN - 220.0, 'mouth'); frame(LEN - 6.0, 'tip'); frame(LEN - CUFF_TIP - CUFF_LEN / 2, 'cuff_center'); frame(LEN * 0.36, 'grip')
    item.empty('pilot_balloon', at=tuple(bc * MM), z=tuple(bax), y=(1, 0, 0)); item.empty('pilot_valve', at=tuple(vtop * MM), z=tuple(bax), y=(1, 0, 0)); item.empty('stylet_handle', at=handle, z=(0, 1, 0), y=(0, 0, -1))
    info = {'size_id_mm': ID, 'od_mm': OD, 'length_mm': LEN, 'radius_of_curvature_mm': RC, 'bevel_deg': 38, 'cuff': {'length_mm': CUFF_LEN, 'inflated_diameter_mm': CUFF_D, 'distal_shoulder_from_tip_mm': CUFF_TIP},
            'marks_from_tip_mm': MARKS, 'mouth_anchor_from_tip_mm': 220, 'connector_top_mm': top, 'morphs': {'cuff': 'inflate', 'pilot_balloon_mesh': 'inflate'},
            'tris': {k: kit.tris(o) for k, o in item.parts.items() if o.type == 'MESH'}, 'assumed': 'see the header of tools/props/airway/build_ett.py: what is from ISO 5361 / 5356-1 and what is assumed'}
    item.export(os.path.join(outdir, 'ett_75.raw.glb'), extras={'ett': json.dumps(info)})
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(outdir, 'ett_75.blend'))
    print('ETT', info)


if __name__ == '__main__':
    build(sys.argv[sys.argv.index('--') + 1])
