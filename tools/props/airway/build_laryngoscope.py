"""build_laryngoscope.py: medium (C-cell) knurled handle with a Macintosh 4 blade and, as a second file, the same handle
with a Miller 3 (straight) blade; fiberoptic ("green system") light on both.
Authored: the open laryngoscope found (CarlosBe0305, CC BY) was checked and not used, see SOURCES.md.

   blender -b --factory-startup --python tools/props/airway/build_laryngoscope.py -- TEXDIR OUTDIR
   (writes OUTDIR/laryngoscope_mac.raw.glb and OUTDIR/laryngoscope_miller.raw.glb)

Frame (meters, glTF), the same in both files so the runtime can swap one for the other: origin = the hinge pin center; +Y up
the handle; the open blade runs along +Z (forward) from the heel. The side of the blade that lifts the tongue faces the handle
side (+Y); the web and flange are on the +X side (the user's left when looking along the blade) and hang away from the handle
(-Y). Macintosh: the tip curves toward the handle side (+Y), the hollow of the curve facing the handle (fixed 2026-12-01: the
first build had the blade mirrored, tip curving away from the handle). Miller: straight, the last part of the tip turned up
toward +Y (the "beak"); the flange curls round under the spatula into a partial tube that is open on -X (the user's right).
Nodes: laryngoscope (root) > handle, blade (pivot on the hinge pin) > lamp; empties hinge,
grip (left-hand grip: on the handle axis low near the blade, +Y up the handle, +Z toward the blade), blade_tip (child of
blade, +Z along the tip). Fold: rotate `blade` about its local X; 0 = open (90 degrees to the handle), -90 deg = folded
along the front of the handle.

Miller 3 dimensions (specs.MILLER3), each with where it comes from:
  overall length 195 mm (heel back face to tip)      Teleflex Rusch single-use Miller 3 table "OVERALL LENGTH 195.0 mm"; Bound Tree "195 x 13mm"
  length inside base to tip 172 mm                   Welch Allyn laryngoscope brochure SM4051 Rev B (2013), Miller size 3 (built: 171 mm, the 24 mm heel block of the Mac file is kept)
  inside vertical measure 11 mm (lumen height)       same Welch Allyn table, Miller size 3
  distal (tip) width 13.5 mm                         Teleflex Rusch single-use Miller 3 table "DISTAL WIDTH 13.5 mm"
  ASSUMED (no published number found; shaped from general knowledge of the blade, not measured from a product or drawing):
  sheet thickness 1.5 mm (as the Mac), width at the heel 14.5 mm, lumen height tapering from 11 mm to 7.5 mm before the flange
  ends, flange ending 28 mm short of the tip, flange return 60 % of the width, corner radii of the section, the beak (50 mm
  radius through 26 degrees: about 5 mm rise over the last 22 mm), a half-round tip whose edge thickens to 2.5 mm, the heel block
  (11.4 mm tall, sitting on top of the spatula, lumen open at the back), the light guide (3.4 mm, on the left wall, lens 62 mm
  short of the tip) and the spatula sitting 10 mm below the pin. The handle is the Mac file's handle, unchanged."""
import bpy, bmesh, sys, os, math, json
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit, specs
from kit import MM

T = 1.5            # blade sheet thickness (mm)


def spine(n=90):
    """Blade spine in the YZ plane (mm): from the heel's front face forward (+Z), nearly straight, then curving down."""
    pts = [Vector((0, -24.0, 9.0))]; ang = math.radians(-2.0); L = 141.0; ds = L / n
    for k in range(n):
        s = (k + 0.5) / n; kappa = (1 / 900.0) + (1 / 175.0 - 1 / 900.0) * min(1.0, max(0.0, (s - 0.12) / 0.5)) ** 1.3
        ang -= kappa * ds
        pts.append(pts[-1] + Vector((0, math.sin(ang), math.cos(ang))) * ds)
    return pts


def section(s):
    """Blade cross-section at s (0 heel .. 1 tip) as a closed polygon in (x, v) mm: v toward the handle side.
    Spatula to the right (-X), web on the left, flange lip curling further left (+X)."""
    W = 17.5 - 4.5 * s ** 1.2                                   # spatula width
    hw = 19.0 * (1 - min(1.0, s / 0.86) ** 1.6) if s < 0.86 else 0.0      # web height, gone before the tip
    F = 8.5 * (1 - min(1.0, s / 0.86) ** 1.3) if s < 0.86 else 0.0
    xr, xl = -W / 2, W / 2
    pts = [(xr, -0.6, 1.2), (xr + 2.5, 0.0, 3.0), (xl - 1.0, 0.0, 2.5 if hw > 1 else 1.0)]
    if hw > 0.8:
        pts += [(xl + 0.6, hw * 0.5, 0), (xl + 1.2, hw, min(2.5, hw * 0.4)), (xl + 1.2 + F, hw - 0.9 - 0.15 * F, 0)]
    path = kit.fillet(pts, r=1.5, n=3)
    # thicken: offset the open path by T toward -v (under side) to make a closed outline
    import numpy as np
    P = [Vector(p) for p in path]; N = []
    for i in range(len(P)):
        a = P[max(0, i - 1)]; b = P[min(len(P) - 1, i + 1)]; t = (b - a).normalized(); N.append(Vector((t.y, -t.x)))
    under = [P[i] + N[i] * T for i in range(len(P))]
    poly = [tuple(p) for p in P] + [tuple(p) for p in reversed(under)]
    return poly


def resample(poly, n):
    """Resample a closed polygon to n points by arc length (so every station has the same vertex count)."""
    pts = [Vector(p) for p in poly] + [Vector(poly[0])]; d = [0.0]
    for i in range(1, len(pts)): d.append(d[-1] + (pts[i] - pts[i - 1]).length)
    out = []; L = d[-1]; j = 0
    for k in range(n):
        t = L * k / n
        while d[j + 1] < t: j += 1
        f = (t - d[j]) / max(1e-9, d[j + 1] - d[j]); out.append(pts[j].lerp(pts[j + 1], f))
    return out


def blade_mesh(mat, nsec=64, nring=64):
    sp = spine(nsec); T_, N_, B_ = [], [], []
    for i in range(len(sp)):
        a = sp[max(0, i - 1)]; b = sp[min(len(sp) - 1, i + 1)]; t = (b - a).normalized(); x = Vector((1, 0, 0)); v = t.cross(x).normalized()    # v: in-plane normal toward +Y side
        if v.y < 0: v = -v
        T_.append(t); N_.append(v)
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap'); rings = []
    for i, p in enumerate(sp):
        s = i / (len(sp) - 1)
        poly = resample(section(s), nring)
        # rounded tip: the last 6 % of the blade narrows into a bead
        k = max(0.0, (s - 0.94) / 0.06)
        ring = []
        for q in poly:
            x, v = q.x, q.y
            if k > 0:
                x *= math.sqrt(max(0.02, 1 - k ** 2.2)); v = v * (1 - 0.3 * k) + 0.8 * k
            ring.append(bm.verts.new(tuple((p + Vector((x, 0, 0)) + N_[i] * v) * MM)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for j in range(nring):
            f = bm.faces.new([rings[i][j], rings[i][(j + 1) % nring], rings[i + 1][(j + 1) % nring], rings[i + 1][j]])
            for l, t in zip(f.loops, [(j / nring, i / nsec), ((j + 1) / nring, i / nsec), ((j + 1) / nring, (i + 1) / nsec), (j / nring, (i + 1) / nsec)]): l[uvl].uv = t
    for ring, flip in ((rings[0], True), (rings[-1], False)):
        c = bm.verts.new(tuple(sum((v.co for v in ring), Vector()) / len(ring)))
        for j in range(nring):
            tri = [c, ring[j], ring[(j + 1) % nring]]
            if flip: tri = tri[::-1]
            f = bm.faces.new(tri)
            for l in f.loops: l[uvl].uv = (0.5, 0.5)
    me = bpy.data.meshes.new('blade_body'); bm.to_mesh(me); bm.free(); kit.finish_mesh(me, 50); me.materials.append(mat)
    return kit._obj('blade_body', me), sp, N_, T_


def heel(mat, height=24.0):
    """The hook-on heel: a block on the blade's proximal end with a slot that takes the handle's hinge pin (at the origin).
    Its top face is at y = 0 and it hangs `height` mm below the pin."""
    o = kit.box('heel', (15.0 * MM, height * MM, 24.0 * MM), center=(0, -height / 2 * MM, 4.0 * MM), bevel=1.2 * MM, seg=3, mat=mat)
    # the slot: a U notch from the top-back, centered on the pin
    cut = kit.lathe('slot', [(3.2, -10), (3.2, 10)], seg=24, cap0=True, cap1=True); kit.xform(cut, Matrix.Diagonal((MM, MM, MM, 1)) @ Matrix.Rotation(math.radians(90), 4, 'Z'))
    cut2 = kit.box('slot2', (20 * MM, 7.0 * MM, 14 * MM), center=(0, 0.0, -7 * MM), bevel=0)
    for c in (cut, cut2):
        b = o.modifiers.new('s', 'BOOLEAN'); b.object = c; b.operation = 'DIFFERENCE'; b.solver = 'EXACT'; kit.apply_mods(o); bpy.data.objects.remove(c)
    kit.finish_mesh(o.data, 35)
    # fiber light guide: from the heel's top-front along the web under the flange to a lens at mid-blade
    return o


def light_guide(sp, N_, mat_tube, mat_lens):
    i0, i1 = 4, int(len(sp) * 0.52); path = []
    for i in range(i0, i1 + 1):
        s = i / (len(sp) - 1); W = 17.5 - 4.5 * s ** 1.2; hw = 19.0 * (1 - min(1.0, s / 0.86) ** 1.6)
        path.append(tuple((sp[i] + Vector((W / 2 - 3.0, 0, 0)) + N_[i] * min(hw * 0.55, 8.5)) * MM))
    tube = kit.sweep('guide', path, radius=1.7 * MM, seg=14, mat=mat_tube, cap0=True)
    end = Vector(path[-1]); d = (Vector(path[-1]) - Vector(path[-2])).normalized()
    lens = kit.sweep('lens', [tuple(end), tuple(end + d * 1.2 * MM)], radius=1.75 * MM, seg=18, mat=mat_lens, cap1=True)
    return tube, lens, end + d * 1.2 * MM, d


def handle_parts(steel, chrome, knurl_mat, lens_mat):
    """Hinge head (fork with the pin bar) and the knurled C-cell handle with its end cap."""
    R = specs.LARYNGOSCOPE['handle_d'] / 2
    head = kit.box('head', (22.0 * MM, 27.0 * MM, 22.0 * MM), center=(0, 8.5 * MM, 0), bevel=1.5 * MM, seg=3, mat=chrome)
    cut = kit.box('fork', (16.4 * MM, 12.0 * MM, 30 * MM), center=(0, 0.0, 0), bevel=0)
    b = head.modifiers.new('f', 'BOOLEAN'); b.object = cut; b.operation = 'DIFFERENCE'; b.solver = 'EXACT'; kit.apply_mods(head); bpy.data.objects.remove(cut); kit.finish_mesh(head.data, 35)
    pin = kit.lathe('pin', kit.fillet([(0, -11.2, 0), (2.9, -11.2, 0.4), (2.9, 11.2, 0.4), (0, 11.2, 0)], r=0.4), seg=24, mat=steel)
    kit.xform(pin, Matrix.Diagonal((MM, MM, MM, 1)) @ Matrix.Rotation(math.radians(-90), 4, 'Z'))       # pin along X
    neck = kit.lathe('neck', kit.fillet([(9.5, 21.5, 0), (11.0, 22.5, 0.8), (11.0, 25.5, 0.8), (R - 0.4, 27.0, 0.8), (R, 28.5, 0.6), (R, 33.0, 0)], r=0.6, n=3), seg=56, mat=chrome, sharp_deg=45)
    knurled = kit.lathe('knurled', [(R + 0.05, 33.0), (R + 0.05, 137.0)], seg=56, mat=knurl_mat, uv_scale=None)
    # knurl UVs: u around x 11 tiles (8 mm tiles on an 88 mm circumference), v along in 8 mm tiles
    for l in knurled.data.uv_layers.active.data: l.uv = (l.uv[0] * 11.0, l.uv[1] * (104.0 / 8.0))
    band = kit.lathe('band', kit.fillet([(R, 137.0, 0), (R, 141.0, 0.6), (R - 0.6, 142.0, 0.4), (R - 0.6, 143.0, 0.0), (R - 0.2, 143.4, 0.3), (R - 0.2, 155.0, 1.5), (R - 2.5, 157.5, 2.0), (0, 158.0, 0)], r=0.6, n=3), seg=56, mat=chrome, sharp_deg=45)
    for o in (neck, knurled, band): kit.xform(o, Matrix.Diagonal((MM, MM, MM, 1)))
    # green-system light window on the head's front face, where the blade's light guide meets it
    win = kit.sweep('window', [(0, 9.0 * MM, 11.0 * MM), (0, 9.0 * MM, 11.25 * MM)], radius=2.2 * MM, seg=18, mat=lens_mat, cap1=True)
    return [head, pin, neck, knurled, band], win


def materials(texdir):
    steel = kit.material('steel_blade', rgb=(0.72, 0.73, 0.74), rough=0.17, metal=1.0)
    chrome = kit.material('chrome_handle', rgb=(0.86, 0.87, 0.88), rough=0.07, metal=1.0)
    knurl_tex = kit.image(os.path.join(texdir, 'knurl_normal.png'), colorspace='Non-Color')
    knurl_mat = kit.material('chrome_knurl', rgb=(0.82, 0.83, 0.84), rough=0.24, metal=1.0, normal_tex=knurl_tex, normal_strength=0.65)
    tube_mat = kit.material('light_guide', rgb=(0.68, 0.69, 0.70), rough=0.22, metal=1.0)
    lamp_mat = kit.material('lamp_led', rgb=(0.9, 0.9, 0.88), rough=0.1, emission=(1.0, 0.96, 0.88), emission_strength=6.0)
    green = kit.material('green_band', rgb=(0.05, 0.42, 0.18), rough=0.35)
    return dict(steel=steel, chrome=chrome, knurl=knurl_mat, tube=tube_mat, lamp=lamp_mat, green=green)


def add_handle(item, m):
    """The handle node, shared by every blade: hinge head with the pin, neck with the green ring, knurled body, end cap."""
    hp, win = handle_parts(m['steel'], m['chrome'], m['knurl'], m['lamp'])
    # a green ring on the handle neck marks the green (fiberoptic) system (ISO 7376)
    gr = kit.lathe('green_ring', [(11.05, 22.6), (11.05, 25.4)], seg=48, mat=m['green']); kit.xform(gr, Matrix.Diagonal((MM, MM, MM, 1)))
    return item.part('handle', hp + [win, gr])


def add_anchors(item, tip, tdir):
    """hinge and grip (the same in every file) and blade_tip (child of blade, +Z along the tip); tip in mm."""
    item.empty('hinge', at=(0, 0, 0), z=(0, 0, 1), y=(0, 1, 0))
    item.empty('blade_tip', at=tuple(tip * MM), z=tuple(tdir), y=(0, 1, 0), parent='blade')
    item.empty('grip', at=(0, 0.062, 0), z=(0, 0, 1), y=(0, 1, 0))


def build_mac(texdir, outdir):
    kit.reset()
    m = materials(texdir); steel, tube_mat, lamp_mat = m['steel'], m['tube'], m['lamp']
    item = kit.Item('laryngoscope')
    add_handle(item, m)
    body, sp, N_, T_ = blade_mesh(steel)
    hl = heel(steel)
    tube, lens, lens_pt, lens_dir = light_guide(sp, N_, tube_mat, lamp_mat)
    # The blade above is drawn with its tip curving away from the handle and its web rising toward it: the wrong way up.
    # On a real Macintosh blade the curve's hollow faces the handle (the tip bends toward the handle side) and the web and
    # flange rise away from it, with the flange still on the user's left. Mirror the blade body and its light guide (not the
    # heel, whose slot must stay on the pin) across the plane y = MIRROR_Y, which keeps the spatula next to the pin.
    MY = -14.0
    Mi = Matrix.Translation((0, MY * MM, 0)) @ Matrix.Diagonal((1, -1, 1, 1)) @ Matrix.Translation((0, -MY * MM, 0))
    for o in (body, tube, lens): kit.xform(o, Mi)
    mir = lambda v: Vector((v.x, 2 * MY - v.y, v.z))
    sp = [mir(q) for q in sp]; lens_pt = Vector((lens_pt.x, 2 * MY * MM - lens_pt.y, lens_pt.z))
    blade = item.part('blade', [body, hl, tube], pivot=(0, 0, 0))
    lamp = item.part('lamp', [lens], parent='blade', pivot=tuple(lens_pt))
    tip = sp[-1]; tdir = (sp[-1] - sp[-3]).normalized()
    add_anchors(item, tip, tdir)
    chord = (sp[-1] - mir(Vector((0, -24.0, -8.0)))).length
    info = {'blade': 'Macintosh 4 (adult large)', 'blade_length_heel_to_tip_mm': round(chord, 1), 'handle_diameter_mm': specs.LARYNGOSCOPE['handle_d'],
            'handle_length_mm': 158.0, 'fold': 'rotate blade about local X: 0 open, -90 deg folded', 'lamp': 'material lamp_led, emissive; set emissiveIntensity 0 when folded',
            'tris': {k: kit.tris(o) for k, o in item.parts.items() if o.type == 'MESH'}}
    item.export(os.path.join(outdir, 'laryngoscope_mac.raw.glb'), extras={'laryngoscope': json.dumps(info)})
    print('LARYNGOSCOPE', info)


# ---------------------------------------------------------------------------------------------- Miller 3 (straight blade)
def miller_spine_at(a, S):
    """Point, tangent and tongue-side normal (mm) of the spatula's tongue surface at arc length a from the heel's back face:
    straight along +Z, then the beak: an arc that turns up toward the handle side (+Y)."""
    if a <= S['Ls']:
        return Vector((0, S['y0'], S['z0'] + a)), Vector((0, 0, 1)), Vector((0, 1, 0))
    ph = (a - S['Ls']) / S['beak_r']
    return (Vector((0, S['y0'] + S['beak_r'] * (1 - math.cos(ph)), S['z0'] + S['Ls'] + S['beak_r'] * math.sin(ph))),
            Vector((0, math.sin(ph), math.cos(ph))), Vector((0, math.cos(ph), -math.sin(ph))))


def miller_shape(a, S):
    """Outside width W and outside channel height H (mm) at arc length a."""
    L = S['Ltot']; W = S['heel_w'] + (S['tip_w'] - S['heel_w']) * a / L
    a0, a1, a2 = S['heel_len'], L - S['fade_from_tip'], L - S['wall_end_from_tip']
    if a <= a0: H = S['H0']
    elif a <= a1: H = S['H0'] + (S['H1'] - S['H0']) * (a - a0) / (a1 - a0)
    elif a < a2:
        t = (a - a1) / (a2 - a1); H = S['H1'] * (1 - t * t * (3 - 2 * t))
    else: H = 0.0
    return W, H


N_TOP, N_A1, N_WALL, N_A2, N_RET, N_CAP = 5, 4, 2, 6, 3, 3


def miller_section(W, H, T, ret_frac):
    """Closed outline of the blade's cross-section in (x, u) mm, always the same number of points. u = 0 is the tongue surface
    (it faces the handle side); the sheet runs from the right edge (-X, the open side) across the spatula to the left (+X),
    turns down the left wall (-u, away from the handle), round the bottom and back toward the right as the flange's return:
    a C that is open on the right. Where H is small (toward the tip) the wall and return unroll into the flat spatula."""
    clamp = lambda v: max(0.0, min(1.0, v))
    Hc = max(0.0, H - T)                                        # wall height on the sheet's centerline
    r1 = max(0.8, min(3.5 - T / 2, 0.4 * Hc)); al1 = math.radians(90) * clamp(Hc / 2.0)
    r2 = max(0.8, min(6.0 - T / 2, 0.5 * Hc)); al2 = math.radians(90) * clamp((Hc - 2.0) / 2.0)
    wall = max(0.02, Hc - r1 - r2) if Hc >= 2.0 else 0.02
    ret = max(0.02, (ret_frac * W - r2 - T / 2) * clamp((Hc - 4.0) / 4.0))
    top = W - T - r1
    pos = Vector((-W / 2 + T / 2, -T / 2)); th = 0.0; cl = [(pos.copy(), th)]
    def line(length, n):
        nonlocal pos
        d = Vector((math.cos(th), math.sin(th)))
        for k in range(n): pos = pos + d * (length / n); cl.append((pos.copy(), th))
    def arc(r, ang, n):
        nonlocal pos, th
        for k in range(n):
            c = pos + Vector((math.sin(th), -math.cos(th))) * r; th -= ang / n
            pos = c - Vector((math.sin(th), -math.cos(th))) * r; cl.append((pos.copy(), th))
    line(top, N_TOP); arc(r1, al1, N_A1); line(wall, N_WALL); arc(r2, al2, N_A2); line(ret, N_RET)
    left = lambda t: Vector((-math.sin(t), math.cos(t)))
    outer = [p + left(t) * (T / 2) for p, t in cl]; inner = [p - left(t) * (T / 2) for p, t in cl]
    def cap(p, t, a_from):                                      # half-round sheet edge, from outer to inner (end) or inner to outer (start)
        out = []
        for k in range(1, N_CAP + 1):
            b = a_from - math.pi * k / (N_CAP + 1); out.append(p + Vector((math.cos(b), math.sin(b))) * (T / 2))
        return out
    pe, te = cl[-1]; ps, ts = cl[0]
    return outer + cap(pe, te, te + math.pi / 2) + inner[::-1] + cap(ps, ts, ts - math.pi / 2)


def miller_stations(S):
    """Arc lengths of the cross-sections: few where the blade is a plain extrusion, close where it changes; the last ones
    are the rounded tip, returned as (a, k) with k = 0..1 through the tip rounding."""
    L = S['Ltot']; a1, a2 = L - S['fade_from_tip'], L - S['wall_end_from_tip']; tip0 = L - S['tip_round']
    out = []
    def run(x0, x1, step):
        n = max(1, round((x1 - x0) / step))
        for k in range(n): out.append((x0 + (x1 - x0) * k / n, 0.0))
    run(0.0, S['heel_len'], 12.0); run(S['heel_len'], a1, 10.0); run(a1, a2, 2.0); run(a2, S['Ls'], 2.5); run(S['Ls'], tip0, 1.6)
    n = 8
    for k in range(n + 1):
        t = math.radians(90) * k / n; out.append((tip0 + S['tip_round'] * math.sin(t), k / n))
    return out


def miller_blade_mesh(mat, S):
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap'); rings = []; st = miller_stations(S); T = S['T']
    for a, k in st:
        p, t, nrm = miller_spine_at(a, S); W, H = miller_shape(a, S)
        sx = max(0.04, math.cos(math.radians(90) * k))                                 # half-round tip in plan
        e = min(1.0, k / 0.45); bead = 1 + S['tip_bead'] * e * e * (3 - 2 * e)          # the edge of the tip thickens into a bead ...
        su = max(0.2, bead * math.sqrt(max(0.0, 1 - max(0.0, (k - 0.45) / 0.55) ** 2)))   # ... and rounds off in profile
        ring = []
        for q in miller_section(W, H, T, S['ret_frac']):
            x = q.x * sx; u = -T / 2 + (q.y + T / 2) * su
            ring.append(bm.verts.new(tuple((p + Vector((x, 0, 0)) + nrm * u) * MM)))
        rings.append(ring)
    nr = len(rings[0]); ns = len(rings) - 1
    for i in range(ns):
        v0, v1 = st[i][0] / S['Ltot'], st[i + 1][0] / S['Ltot']
        for j in range(nr):
            f = bm.faces.new([rings[i][j], rings[i][(j + 1) % nr], rings[i + 1][(j + 1) % nr], rings[i + 1][j]])
            for l, uv in zip(f.loops, [(j / nr, v0), ((j + 1) / nr, v0), ((j + 1) / nr, v1), (j / nr, v1)]): l[uvl].uv = uv
    for ring in (rings[0], rings[-1]):
        c = bm.verts.new(tuple(sum((v.co for v in ring), Vector()) / nr))
        for j in range(nr):
            f = bm.faces.new([c, ring[j], ring[(j + 1) % nr]])
            for l in f.loops: l[uvl].uv = (0.5, 0.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('blade_body'); bm.to_mesh(me); bm.free(); kit.finish_mesh(me, 50); me.materials.append(mat)
    return kit._obj('blade_body', me)


def miller_light_guide(S, mat_tube, mat_lens):
    """Fiber light guide: out of the heel block, down through the spatula and along the inside of the left wall to a lens."""
    rg = S['guide_d'] / 2; T = S['T']; a_end = S['Ltot'] - S['lens_from_tip']; a_in = S['heel_len'] + 8.0; path = []
    def track(a):
        p, t, nrm = miller_spine_at(a, S); W, H = miller_shape(a, S)
        return p + Vector((W / 2 - T - rg + 0.3, 0, 0)) + nrm * -(T + rg + 1.2)
    w0 = track(a_in); n = 8
    for k in range(n):                                          # inside the block, easing down onto the wall
        f = k / n; e = f * f * (3 - 2 * f); z = 4.0 + (w0.z - 4.0) * f
        path.append(Vector((w0.x, -6.0 + (w0.y + 6.0) * e, z)))
    a = a_in
    while a < a_end - 1e-6: path.append(track(a)); a += 8.0
    path.append(track(a_end))
    path = [tuple(q * MM) for q in path]
    tube = kit.sweep('guide', path, radius=rg * MM, seg=14, mat=mat_tube, cap0=True)
    end = Vector(path[-1]); d = (Vector(path[-1]) - Vector(path[-2])).normalized()
    lens = kit.sweep('lens', [tuple(end), tuple(end + d * 1.2 * MM)], radius=(rg + 0.05) * MM, seg=18, mat=mat_lens, cap1=True)
    return tube, lens, end + d * 1.2 * MM


def build_miller(texdir, outdir):
    kit.reset()
    S = dict(specs.MILLER3); S['z0'] = -8.0                               # the heel block's back face, as in the Mac file
    S['H0'] = S['inside_h'] + 2 * S['T']; S['H1'] = S['inside_h_distal'] + 2 * S['T']
    be = math.radians(S['beak_deg'])
    S['Ls'] = S['overall'] - S['beak_r'] * math.sin(be)                   # straight part, so that the tip is `overall` from the heel's back
    S['Ltot'] = S['Ls'] + S['beak_r'] * be
    m = materials(texdir)
    item = kit.Item('laryngoscope')
    add_handle(item, m)
    body = miller_blade_mesh(m['steel'], S)
    hl = heel(m['steel'], height=S['heel_h'])
    tube, lens, lens_pt = miller_light_guide(S, m['tube'], m['lamp'])
    item.part('blade', [body, hl, tube], pivot=(0, 0, 0))
    item.part('lamp', [lens], parent='blade', pivot=tuple(lens_pt))
    tip, tdir, _ = miller_spine_at(S['Ltot'], S)
    add_anchors(item, tip, tdir)
    info = {'blade': 'Miller 3 (adult)', 'blade_length_heel_to_tip_mm': round(tip.z - S['z0'], 1), 'blade_length_inside_base_to_tip_mm': round(tip.z - 16.0, 1),
            'tip_width_mm': S['tip_w'], 'lumen_height_mm': S['inside_h'], 'tip_rise_mm': round(tip.y - S['y0'], 1), 'flange': 'left (+X); channel open on the right (-X)',
            'handle_diameter_mm': specs.LARYNGOSCOPE['handle_d'], 'handle_length_mm': 158.0, 'fold': 'rotate blade about local X: 0 open, -90 deg folded',
            'lamp': 'material lamp_led, emissive; set emissiveIntensity 0 when folded',
            'tris': {k: kit.tris(o) for k, o in item.parts.items() if o.type == 'MESH'}}
    item.export(os.path.join(outdir, 'laryngoscope_miller.raw.glb'), extras={'laryngoscope': json.dumps(info)})
    print('LARYNGOSCOPE', info)


def build(texdir, outdir):
    build_mac(texdir, outdir)
    build_miller(texdir, outdir)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:]; build(argv[0], argv[1])
