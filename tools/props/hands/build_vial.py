"""build_vial.py: a 20R injection vial with a vial-access adapter (a spike with a Luer-lock port, so a syringe is filled
without a needle), built to open, maker-neutral sizes. No brand, no real product's label.

   blender -b --factory-startup --python tools/props/hands/build_vial.py -- OUTDIR

Sizes: ISO 8362-1:2018 Table 1, row 20R (read from the standard's open preview; see the hands SOURCES notes): body 30 mm,
overall height 55 mm, body height to the shoulder 35 mm, neck flange 20 mm, flange height 10 mm, wall 1.2 mm. The adapter is
authored (approx.): a skirt over the 20 mm crimp and a female Luer port on the axis (6 % Luer: opening 4.27 to 4.315 mm,
outside at most 6.73 mm, depth at least 7.5 mm; ISO 594-1:1986 as reproduced in IS 3234-1).

Frame (meters, glTF, no axis turn): origin at the middle of the vial's height on its axis; +Z toward the stopper and adapter.
Nodes: vial_20r (root) > glass, cap (crimp, stopper, adapter), liquid (pivot at the inside of the shoulder; scale.z = fraction
left of a full 20 mL when the vial is held stopper-down), label (a curved quad on the -Y side; UV u along the axis from the
base (0) to the shoulder (1); the runtime paints the drug name and concentration), dock (empty at the mouth of the Luer port,
+Z pointing INTO the vial: the way a syringe tip moves as it docks)."""
import bpy, sys, os, math, json
from mathutils import Matrix, Vector
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'airway'))
import kit
from kit import MM
R90 = Matrix.Rotation(math.radians(90), 4, 'X'); TO = R90 @ Matrix.Diagonal((MM, MM, MM, 1))      # lathe space (mm, axis Y) -> asset space (m, axis Z)
V = dict(d=30.0, h=55.0, body_h=35.0, flange_d=20.0, flange_h=10.0, wall=1.2, bore=12.6, fill_ml=20.0)


def build(outdir):
    kit.reset(); h = V['h'] / 2; R = V['d'] / 2; w = V['wall']; yb, ys, yt = -h, -h + V['body_h'], h; yn = yt - V['flange_h']       # base, shoulder start, top, under the flange
    glass = kit.material('clear_glass_vial', rgb=(0.96, 0.975, 0.97), rough=0.03, transmission=1.0, ior=1.52, specular=0.5)
    alu = kit.material('crimp_aluminium', rgb=(0.72, 0.73, 0.74), rough=0.32, metal=1.0); rub = kit.M('rubber_grey'); pl = kit.M('plastic_white'); paper = kit.M('label_paper')
    liq = kit.material('liquid_drug', rgb=(0.93, 0.93, 0.90), rough=0.25)
    rn = 8.4                                                       # neck outside radius
    prof = kit.fillet([(0, yb + w + 0.8, 0), (R - w - 2.0, yb + w + 0.2, 1.5), (R - w, yb + w + 2.5, 2.0), (R - w, ys - 0.5, 2.5), (rn - w, ys + 5.5, 2.0), (V['bore'] / 2, yt - 1.0, 0.6), (V['bore'] / 2 + 0.3, yt, 0),
                        (V['flange_d'] / 2, yt, 0.8), (V['flange_d'] / 2, yn + 6.4, 0.8), (rn, yn + 5.6, 0.5), (rn, ys + 6.0, 1.5), (R, ys + 0.5, 3.0), (R, yb + 2.2, 2.2), (R - 2.4, yb, 1.2), (0, yb + 0.9, 0)], r=0.5, n=4)
    body = kit.lathe('glass_wall', prof, seg=64, mat=glass, sharp_deg=50)
    # crimp cap over the flange, its center open over the stopper; the adapter's skirt clips over it
    fr = V['flange_d'] / 2
    crimp = kit.lathe('crimp', kit.fillet([(5.0, yt + 0.25, 0), (fr + 0.35, yt + 0.25, 0.5), (fr + 0.35, yn + 5.8, 0.5), (rn + 0.5, yn + 5.2, 0.3), (rn + 0.5, yn + 5.6, 0), (fr, yn + 6.2, 0.3), (fr, yt, 0), (5.0, yt, 0)], r=0.3, n=2), seg=48, mat=alu, sharp_deg=50)
    stopper = kit.lathe('stopper', kit.fillet([(0, yt + 0.1, 0), (5.2, yt + 0.1, 0.3), (5.2, yt - 2.0, 0), (V['bore'] / 2 - 0.1, yt - 2.0, 0), (V['bore'] / 2 - 0.1, yt - 7.0, 0.6), (0, yt - 7.0, 0)], r=0.3, n=2), seg=40, mat=rub)
    ya = yt + 0.3                                                  # the adapter sits on the crimp
    skirt = kit.lathe('adapter_skirt', kit.fillet([(fr + 0.6, yn + 4.6, 0), (fr + 1.9, yn + 4.6, 0.5), (fr + 1.9, ya + 2.2, 1.0), (6.0, ya + 4.6, 1.2), (3.36, ya + 6.0, 0.6), (3.36, ya + 16.0, 0.2), (2.15, ya + 16.0, 0),
                                                   (2.05, ya + 7.0, 0), (1.0, ya + 6.0, 0), (1.0, ya + 1.0, 0), (fr + 0.6, ya + 0.6, 0.4)], r=0.3, n=2), seg=48, mat=pl, sharp_deg=50)
    lugs = [kit.box('lug%d' % k, (2.2, 1.3, 1.1), center=(0, ya + 15.2, sg * 3.7), bevel=0.25, seg=1, mat=pl) for k, sg in enumerate((-1, 1))]      # the Luer-lock ears
    vent = kit.lathe('vent', kit.fillet([(0, 0, 0), (2.6, 0, 0.3), (2.6, 4.0, 0.5), (0, 4.0, 0)], r=0.3, n=2), seg=24, mat=pl)                     # the air vent's filter housing, on the adapter's shoulder
    vent.data.transform(Matrix.Translation((8.2, ya + 2.2, 0)) @ Matrix.Rotation(math.radians(-90), 4, 'Z') @ Matrix.Translation((0, -1.0, 0)))
    # the drug: a column at the stopper end (the vial is drawn from upside down); pivot at the inside of the shoulder
    ri = R - w - 0.15; hl = V['fill_ml'] * 1000.0 / (math.pi * ri * ri)
    y1 = ys + 1.0; liquid = kit.lathe('liquid', kit.fillet([(0, y1, 0), (ri, y1, 0.8), (ri, y1 - hl, 0.2), (0, y1 - hl, 0)], r=0.3, n=2), seg=40, mat=liq)
    neckfill = kit.lathe('liquid_neck', kit.fillet([(0, y1 - 0.2, 0), (ri - 0.5, y1 - 0.2, 0), (rn - w - 0.2, ys + 5.6, 1.5), (V['bore'] / 2 - 0.2, yt - 7.2, 0.3), (0, yt - 7.2, 0)], r=0.3, n=2), seg=40, mat=liq)
    # label area: the runtime paints it
    lw, lh = 30.0, 52.0; rl = R + 0.1; span = lh / rl; yl0 = yb + 3.0
    def label_pt(u, v):
        th = span / 2 - span * v; y = yl0 + lw * u                     # lathe angle 0 -> -Y after the turn; u along the axis
        return (rl * math.sin(th), y, rl * math.cos(th))
    label = kit.grid('label', label_pt, 1, 20, mat=paper)
    for o in [body, crimp, stopper, skirt, vent, liquid, neckfill, label] + lugs: kit.xform(o, TO)
    item = kit.Item('vial_20r')
    item.part('glass', [body]); item.part('cap', [crimp, stopper, skirt, vent] + lugs)
    item.part('liquid', [liquid], pivot=(0, 0, y1 * MM)); item.part('liquid_neck', [neckfill]); item.part('label', [label])
    mouth = (ya + 16.0) * MM
    item.empty('dock', at=(0, 0, mouth), z=(0, 0, -1), y=(0, 1, 0))
    info = {'vial': 'ISO 8362-1 20R', 'body_d_m': V['d'] * MM, 'height_m': V['h'] * MM, 'flange_d_m': V['flange_d'] * MM, 'fill_mL': V['fill_ml'], 'liquid_column_m': round(hl * MM, 5), 'liquid_pivot_z_m': round(y1 * MM, 5),
            'dock_m': [0, 0, round(mouth, 5)], 'dock_axis_into_vial': [0, 0, -1], 'luer_depth_m': 0.0075, 'label_size_m': [lw * MM, lh * MM], 'label_center_m': [0, round(-rl * MM, 5), round((yl0 + lw / 2) * MM, 5)],
            'adapter': 'authored: vented vial-access spike with a female Luer-lock port; approx.', 'overall_with_adapter_m': round((mouth + h * MM), 5)}
    item.export(os.path.join(outdir, 'vial_20r.raw.glb'), extras={'vial': json.dumps(info)})
    json.dump(info, open(os.path.join(outdir, 'vial.raw.json'), 'w'), indent=1); print('VIAL', {k: kit.tris(o) for k, o in item.parts.items() if o.type == 'MESH'}, info)


if __name__ == '__main__':
    build(sys.argv[sys.argv.index('--') + 1])
