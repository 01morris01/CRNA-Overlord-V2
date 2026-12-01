"""build_ecg.py: five ECG lead ends (a foam electrode with the lead's snap clip on it), the yoke the five lead wires join
at, and a parking bar for the table's side. Authored in Blender (the owner, 1 Dec 2026: "I also don't see EKG lead
placement"; nothing is sourced).

   blender -b --factory-startup --python tools/props/airway/build_ecg.py -- OUTDIR

Colours and letters: the AHA convention used in the United States, RA white, LA black, RL green, LL red, V brown, with the
letters on each clip. The colour convention and everything below need faculty review.

Assumed (typical of disposable foam monitoring electrodes and snap leads, not measured from one maker's product), mm: a round
foam pad 38 across and 1.5 thick, a 4 snap stud, a clip body 18 x 7 x 28 with a strain relief, letters 8 high, a yoke
24 x 14 x 56. The parking bar (250 long, on a post clamped to the table's side) is a fixture made up for this room so that
the five leads have a place to wait within reach: it is not a model of a product.

Frame (meters, glTF). Each lead `lead_RA` ... `lead_V`: origin = the middle of the pad's skin side, +Y out of the skin, the
wire leaves along +Z; anchor `wire_RA` ... at the end of the strain relief (+Z along the wire). `holder`: origin = the middle
of the bar's top, the bar along Z, the post and clamp below; anchors `park_RA` ... (where each lead waits, +Y up),
`yoke_in_RA` ... (where each lead wire enters the yoke) and `yoke_trunk` (where the trunk cable leaves it). The wires and
the trunk cable are not in the file: js/or_ecg.js draws them."""
import bpy, sys, os, math, json
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from kit import MM

LEADS = [('RA', (0.90, 0.90, 0.88), 'dark'), ('LA', (0.03, 0.03, 0.035), 'light'), ('RL', (0.04, 0.42, 0.13), 'light'), ('LL', (0.70, 0.035, 0.035), 'light'), ('V', (0.30, 0.15, 0.06), 'light')]
PAD_R, PAD_T, CLIP = 19.0, 1.5, (18.0, 7.0, 28.0)
CLIP_Y = PAD_T + 2.0 + CLIP[1] / 2            # the clip sits on the stud, 2 above the foam
CLIP_Z = 5.0                                  # its middle, toward the wire
PARK_STEP, BAR = 48.0, (30.0, 6.0, 250.0)
YOKE_AT, YOKE = (38.0, -62.0, 0.0), (24.0, 14.0, 56.0)


def text(name, body, size, mat):
    cu = bpy.data.curves.new(name + '_cu', 'FONT'); cu.body = body; cu.size = size; cu.extrude = 0.25 * MM; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.resolution_u = 2
    o = bpy.data.objects.new(name + '_cu', cu); bpy.context.scene.collection.objects.link(o); dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o); me.name = name; me.materials.clear(); me.materials.append(mat)
    for p in me.polygons: p.use_smooth = False
    return kit._obj(name, me)


def build_lead(code, rgb, ink_kind, foam, steel, inks):
    body = kit.material('ecg_clip_' + code, rgb=rgb, rough=0.42)
    pad = kit.lathe('pad', [(0.0, 0.0), ((PAD_R - 0.4) * MM, 0.0), (PAD_R * MM, 0.4 * MM), (PAD_R * MM, (PAD_T - 0.3) * MM), ((PAD_R - 0.3) * MM, PAD_T * MM), (0.0, PAD_T * MM)], seg=32, mat=foam)
    stud = kit.lathe('stud', [(0.0, PAD_T * MM), (4.4 * MM, PAD_T * MM), (4.4 * MM, (PAD_T + 0.6) * MM), (2.0 * MM, (PAD_T + 0.9) * MM), (2.0 * MM, (PAD_T + 2.2) * MM)], seg=20, mat=steel)
    clip = kit.box('clip', tuple(v * MM for v in CLIP), center=(0, CLIP_Y * MM, CLIP_Z * MM), bevel=1.6 * MM, seg=2, mat=body)
    z0 = (CLIP_Z + CLIP[2] / 2 - 0.5) * MM
    relief = kit.lathe('relief', [(0.0, 0.0), (3.0 * MM, 0.0), (2.6 * MM, 4.0 * MM), (1.7 * MM, 10.0 * MM), (0.0, 10.0 * MM)], seg=14, mat=body)
    kit.xform(relief, Matrix.Translation((0, CLIP_Y * MM, z0)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))            # the profile's +Y -> +Z
    letters = text('letters', code, 8.0 * MM, inks[ink_kind])
    kit.xform(letters, Matrix.Translation((0, (CLIP_Y + CLIP[1] / 2) * MM, (CLIP_Z - 1.0) * MM)) @ Matrix.Rotation(-math.pi / 2, 4, 'X'))      # flat on the clip, read with the wire toward you
    return [pad, stud, clip, relief, letters], (0, CLIP_Y * MM, z0 + 10.0 * MM)


def build(outdir):
    kit.reset()
    foam = kit.material('ecg_foam', rgb=(0.86, 0.86, 0.84), rough=0.9); steel = kit.M('steel_satin'); grey = kit.M('plastic_lgrey'); dark = kit.M('plastic_grey')
    inks = {'dark': kit.material('ecg_print_dark', rgb=(0.03, 0.03, 0.035), rough=0.55), 'light': kit.material('ecg_print_light', rgb=(0.92, 0.92, 0.9), rough=0.55)}
    item = kit.Item('ecg_leads'); tris = {}
    for code, rgb, ink_kind in LEADS:
        parts, wire = build_lead(code, rgb, ink_kind, foam, steel, inks); o = item.part('lead_' + code, parts); tris[code] = kit.tris(o)
        item.empty('wire_' + code, at=wire, z=(0, 0, 1), y=(0, 1, 0), parent='lead_' + code)
    # the parking bar: a strip with five low seats, a post, a clamp for the table's side, and the yoke hung beside it
    bar = kit.box('bar', tuple(v * MM for v in BAR), center=(0, -BAR[1] / 2 * MM, 0), bevel=1.5 * MM, seg=2, mat=grey)
    post = kit.box('post', (10 * MM, 170 * MM, 20 * MM), center=(-6 * MM, (-BAR[1] - 85) * MM, 0), bevel=1.0 * MM, seg=1, mat=steel)
    clamp = kit.box('clamp', (34 * MM, 44 * MM, 44 * MM), center=(-16 * MM, (-BAR[1] - 160) * MM, 0), bevel=2.0 * MM, seg=2, mat=dark)
    arm = kit.box('arm', (YOKE_AT[0] * MM, 5 * MM, 12 * MM), center=(YOKE_AT[0] / 2 * MM, (YOKE_AT[1] - YOKE[1] / 2 - 2.5) * MM, 0), bevel=1.0 * MM, seg=1, mat=steel)
    yoke = kit.box('yoke', tuple(v * MM for v in YOKE), center=tuple(v * MM for v in YOKE_AT), bevel=2.0 * MM, seg=2, mat=dark)
    seats = []
    for i, (code, _, _) in enumerate(LEADS):
        z = (i - 2) * PARK_STEP * MM; s = kit.lathe('seat_' + code, [(0.0, 0.0), (9.0 * MM, 0.0), (8.0 * MM, 0.5 * MM), (0.0, 0.5 * MM)], seg=20, mat=dark); kit.xform(s, Matrix.Translation((0, 0, z))); seats.append(s)
    item.part('holder', [bar, post, clamp, arm, yoke] + seats); tris['holder'] = kit.tris(item.parts['holder'])
    for i, (code, _, _) in enumerate(LEADS):
        item.empty('park_' + code, at=(0, 0.5 * MM, (i - 2) * PARK_STEP * MM), z=(1, 0, 0), y=(0, 1, 0), parent='holder')
        item.empty('yoke_in_' + code, at=(YOKE_AT[0] * MM, (YOKE_AT[1] + YOKE[1] / 2) * MM, (i - 2) * 10.0 * MM), z=(0, 1, 0), y=(1, 0, 0), parent='holder')
    item.empty('yoke_trunk', at=(YOKE_AT[0] * MM, (YOKE_AT[1] - YOKE[1] / 2) * MM, 0), z=(0, -1, 0), y=(1, 0, 0), parent='holder')
    info = {'convention': 'AHA (United States): RA white, LA black, RL green, LL red, V brown', 'leads': [c for c, _, _ in LEADS], 'pad_diameter_mm': PAD_R * 2, 'park_step_mm': PARK_STEP, 'tris': tris,
            'assumed': 'see the header of tools/props/airway/build_ecg.py: every dimension is assumed, and the parking bar is a made-up fixture'}
    item.export(os.path.join(outdir, 'ecg_leads.raw.glb'), extras={'ecg': json.dumps(info)})
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(outdir, 'ecg_leads.blend'))
    print('ECG', info)


if __name__ == '__main__':
    build(sys.argv[sys.argv.index('--') + 1])
