"""make_chest.py: the same patient with the chest uncovered, as it is for putting the monitors on in an operating room.
   BLENDER_USER_RESOURCES=<people>/blender-user blender -b --factory-startup --python tools/people/make_chest.py -- SPEC.json OUT_DIR [SKIN.png]

Why: make_person.py removes everything the gown and the sheet hide, so the finished figure has no chest under its gown,
and an ECG electrode could only be drawn on the cloth (owner, 1 Dec 2026: "The ECG leads are not on the patient but on
top of the gown."). This script makes the SAME person again from the same SPEC (same body, same pose, same gown and
sheet, so the same faces are hidden), and writes what the first file lacks, as a second file the browser adds when the
patient is on the table (world/js/periop.js, bare()):

  chest        the skin make_person.py removed, from the neck opening down to under the lowered sheet: chest, upper
               belly, shoulders, upper arms. Its picture is cut from the same MakeHuman skin picture and brought to the
               finished figure's tone (measured where the two meet, from SKIN.png, the finished figure's own picture).
  sheet_low    the sheet drawn down to the waist (made as make_person.py makes the sheet).
  gown_fold    the gown, untied and folded down: a band of it showing above the sheet's edge.
  towel        women only: a terry towel laid across the chest, from under the collar bones to under the breasts (the
               lines are moved out to this body's own breasts as the base mesh marks them, and the cover is measured
               and written to <id>.chest.json), past the trunk's outline and hanging at both sides. A decision made
               here for a figure shown on a phone, not a clinical statement; world/js/body.js moves an electrode site
               that it would cover.

The head and the face are not made here, so the CC0 face-unit pack is not needed (PP_NO_FACE_UNITS). OUT_DIR receives
<id>.chest.raw.glb and <id>.chest.json (what was measured, and how far this body is from the finished figure's)."""
import bpy, os, sys, json, time
os.environ['PP_NO_FACE_UNITS'] = '1'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import pp_common as C
from scipy import ndimage as ndi
import pp_body as B
import pp_cloth as K
import pp_skin as SK
import pp_export as X

A = C.args_after_dashes()
SPEC = json.load(open(A[0])); OUT = A[1]; SKIN_PNG = A[2] if len(A) > 2 else None
os.makedirs(OUT, exist_ok=True)
PID = SPEC['id']; T0 = time.time()


def log(*a):
    print(f'[{PID} {time.time() - T0:5.1f}s]', *a, flush=True)


bpy.ops.wm.read_factory_settings(use_empty=True)

# ---------------------------------------------------------------- the person, lying down: as make_person.py sections 1 to 3
bm, inbody, quads, fuv, build = B.create_fitted_human(SPEC, log)
stand = C.mixed_coords(bm)
stand_h = float(stand[inbody, 2].max() - stand[inbody, 2].min())
S = float(SPEC['heightM']) / stand_h
arm, parts = B.add_rig_and_parts(bm, dict(SPEC, parts={}), log)      # no eyes, teeth, hair or beard: none of them is made here, and none moves the body
lab, pose = B.pose_supine(bm, arm, inbody, SPEC, S, log)
y_table = pose['y_table']
SINK = 0.008
C.set_keys(bm, ())
raw = C.deformed_coords(bm)
zs = raw[inbody, 2]
z_mid = 0.5 * (zs.max() + zs.min())


def lay(co):
    out = np.empty_like(co)
    out[:, 0] = co[:, 0] * S
    out[:, 1] = (co[:, 2] - z_mid) * S
    out[:, 2] = np.maximum((y_table - co[:, 1]) * S - SINK, 0.0)
    return out


P = lay(raw)
J = {b.name: lay(np.array([list(b.head)]))[0] for b in arm.pose.bones}
MM = float(SPEC['heightM'])
cloth = K.drape_patient(P, quads, lab, J, MM, seed=int(PID[1:]), log=log)
k = cloth['k']; grid = cloth['grid']
hidden = cloth['hidden']
keep_face = ~hidden[quads].all(1)                         # what make_person.py kept: the finished figure's `body` and `arms`

# ---------------------------------------------------------------- what is uncovered, and down to where
y_notch = cloth['y_notch']
y_low = y_notch - 0.39 * k                                 # the lowered sheet's edge: well below the lowest electrode site (world/js/body.js puts it 0.275 below the notch at 1.72 m), about at the navel
legs = lab['legs'][quads].mean(1) >= 0.5
cy = P[quads][:, :, 1].mean(1)

is_f = str(SPEC.get('sex', '')).upper().startswith('F') and float(SPEC.get('ageYears', 30)) >= 9
half_w_rows = np.array([np.abs(grid.xs[row >= 0]).max() if (row >= 0).any() else 0.0 for row in cloth['H_tl']])
towel = None
breast_w = C.group_weights(bm, {'breast.L', 'breast.R'})       # the base mesh's own marking of the breasts (the rig's two breast bones)
breast_v = np.nonzero((breast_w >= 0.5) & inbody)[0]
TOWEL_MARGIN = 0.02 * k                                       # how far past the marked breast the towel reaches, toward the feet and toward the head
if is_f:
    # from under the collar bones to under the breasts, across the whole front and past it at the sides. The two lines are the first attempt's
    # (0.245 and 0.062 of the body's scale below the notch), moved out where this body's own breasts, as marked on the base mesh, reach
    # further (owner, 1 Dec 2026: the first attempt left a breast uncovered on p52). Limits: the upper line stays 4.5 cm below the notch (the two
    # upper electrodes go above it), the lower line 5.5 cm above the folded gown (two electrodes go below it). A decision for the drawn figure.
    t_lo, t_hi = y_notch - 0.245 * k, y_notch - 0.062 * k
    if len(breast_v):
        t_lo = min(t_lo, float(P[breast_v, 1].min()) - TOWEL_MARGIN); t_hi = max(t_hi, float(P[breast_v, 1].max()) + TOWEL_MARGIN)
    towel = (max(t_lo, y_low + 0.04 * k + 0.055 * k), min(t_hi, y_notch - 0.045 * k))
low = K.lowered_drape(P, quads, lab, J, MM, cloth, y_low, seed=int(PID[1:]), towel=towel, log=log)
towel_cover = None
if towel:
    # measured, not assumed: every point of the marked breasts against the towel's outline seen from above (negative: outside it)
    if len(breast_v):
        inside = -grid.sample(low['towel_sdf'], P[breast_v, 0], P[breast_v, 1])
        towel_cover = {'breastPoints': int(len(breast_v)), 'outside': int((inside < 0).sum()), 'leastMarginMm': round(float(inside.min()) * 1000, 1),
                       'lineBelowBreastMm': round(float(P[breast_v, 1].min() - towel[0]) * 1000, 1), 'lineAboveBreastMm': round(float(towel[1] - P[breast_v, 1].max()) * 1000, 1)}
    else:
        towel_cover = {'breastPoints': 0, 'note': 'the base mesh carries no breast marking on this rig: not measured'}
    log(f'TOWEL lines {towel[0]:.3f} to {towel[1]:.3f} (notch {y_notch:.3f}); cover {towel_cover}')
# what the lowered sheet still hides is left out, by make_person.py's own rule for the sheet (skin more than 14 mm inside its outline is never seen; the arms lie on top of it)
arm_vertex = (lab['armL'] + lab['armR']) >= 0.5
deep_low = (grid.sample(low['sdf_sheet'], P[:, 0], P[:, 1]) < -0.014 * k) & ~arm_vertex
chest_face = ~keep_face & ~legs & ~deep_low[quads].all(1) & (cy > y_low - 0.2 * k)
chest_q = quads[chest_face]; chest_fuv = fuv[chest_face]
# Skin that a cloth lies on is kept under that cloth (owner's list, 2 Dec 2026: "skin flecks/flap beside the lowered sheet on heavy figures"): the sheet,
# the folded gown and the towel are coarser than the body, and where the body curves between two of their points its skin came through as
# flecks. Each point of this file's skin that is under one of them, seen from above, is held at least 3 mm below it. Only this file's copy of the
# points moves, only where cloth hides it, and never a point the finished figure's own skin shares (the seam stays shut).
P_skin = P.copy()
shared_v = np.intersect1d(np.unique(chest_q), np.unique(quads[keep_face]))
movable = np.zeros(len(P), bool); movable[np.unique(chest_q)] = True; movable[shared_v] = False
movable &= ~arm_vertex                                        # the arms lie ON the sheet
sunk = 0
for Hc, mc in ((low['H_sheet'], low['sheet_mask']), (low['H_fold'], low['fold_mask'])):
    inner = ndi.binary_erosion(mc, iterations=2)
    under_c = grid.sample(inner.astype(float), P[:, 0], P[:, 1]) > 0.99
    top_c = grid.sample(ndi.minimum_filter(np.where(mc, Hc, 9.0), size=5), P[:, 0], P[:, 1], order=1) - 0.003
    sel = movable & under_c & (P_skin[:, 2] > top_c)
    P_skin[sel, 2] = np.maximum(top_c[sel], 0.0); sunk += int(sel.sum())
log(f'UNDER CLOTH {sunk} points of this skin held under the sheet or the folded gown')
log(f'CHEST {int(chest_face.sum())} faces the gown and the sheet hid and the lowered sheet does not (notch {y_notch:.3f}, old sheet edge {cloth["y_top"]:.3f}, new {y_low:.3f})')

# ---------------------------------------------------------------- breathing: make_person.py's own movement
y_pelvis = 0.5 * (J['upperleg01.L'][1] + J['upperleg01.R'][1])
half_w = ndi.gaussian_filter1d(half_w_rows, grid.px(0.03 * k))
top_tl = ndi.gaussian_filter(np.maximum(cloth['H_tl'], 0), grid.px(0.02 * k))
BREATH = 0.015 * min(max(k, 0.45), 1.0)


def breathe(Pn):
    Pn = np.asarray(Pn, float)
    s = (Pn[:, 1] - y_pelvis) / (cloth['y_notch'] - y_pelvis)
    sm = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
    along = sm(-0.05, 0.6, s) * (1 - 0.72 * sm(0.72, 1.06, s)) * (1 - sm(1.06, 1.14, s))
    hw = np.maximum(np.interp(Pn[:, 1], grid.ys, half_w), 1e-3)
    across = 1 - sm(0.6, 1.02, np.abs(Pn[:, 0]) / hw)
    top = np.maximum(grid.sample(top_tl, Pn[:, 0], Pn[:, 1]), 0.02)
    height = np.clip(Pn[:, 2] / top, 0, 1) ** 0.7
    out = Pn.copy()
    out[:, 2] += BREATH * along * across * height
    return out


# ---------------------------------------------------------------- the chest's picture: the same skin picture, at the finished figure's tone
M = C.mpfb()
skin_mhmat = M.Asset.find_asset_absolute_path(SPEC['skin'], 'skins')
skin_png = None
for line in open(skin_mhmat, errors='replace'):
    if line.strip().startswith('diffuseTexture'):
        skin_png = os.path.join(os.path.dirname(skin_mhmat), line.split(None, 1)[1].strip())
src = X.load_rgba(skin_png)[:, :, :3]
sh_, sw_ = src.shape[:2]
u0, u1 = chest_fuv[:, :, 0].min(), chest_fuv[:, :, 0].max(); v0, v1 = chest_fuv[:, :, 1].min(), chest_fuv[:, :, 1].max()
PAD = 4.0
TW = int(min(1024, max(64, round((u1 - u0) * sw_)))); TH = int(min(1024, max(64, round((v1 - v0) * sh_))))
sx, sy = (TW - 2 * PAD) / max(u1 - u0, 1e-9), (TH - 2 * PAD) / max(v1 - v0, 1e-9)
yy, xx = np.mgrid[0:TH, 0:TW].astype(np.float64)
U = u0 + (xx + 0.5 - PAD) / sx; V = v1 - (yy + 0.5 - PAD) / sy
lin = SK.srgb_to_lin(SK.sample_image(src, U, V, order=3).clip(0, 1))      # as make_person.py takes the face's color from the same picture
# the tone: where the kept skin (the neck and the chest inside the neck opening) meets what is made here, the finished
# figure's picture and the source picture are compared, per color, in linear light
gain = np.ones(3); gain_arm = None; tone_from = 'none (no finished picture given): the source picture as it is'
if SKIN_PNG and os.path.exists(SKIN_PNG):
    SLOTS = {'hair': (0, 0, 1024, 608), 'lashes': (0, 608, 368, 192), 'eye': (368, 608, 192, 192), 'teeth': (560, 608, 176, 192), 'tongue': (736, 608, 96, 128),
             'beard': (832, 608, 192, 192), 'handL': (0, 800, 224, 224), 'handR': (224, 800, 224, 224), 'forearmL': (448, 800, 288, 112), 'forearmR': (448, 912, 288, 112)}
    island = SK.classify_islands(quads, fuv)
    is_arm_face = (lab['armL'][quads].mean(1) + lab['armR'][quads].mean(1)) >= 0.5
    layout = SK.SkinLayout(quads, fuv, keep_face, island, is_arm_face, SLOTS)
    fin = X.load_rgba(SKIN_PNG)[:, :, :3]
    kq = layout.quads
    near = (layout.which == 0) & ((lab['torso'][kq].mean(1) >= 0.5) | (lab['neck'][kq].mean(1) >= 0.5)) & (P[kq][:, :, 1].mean(1) < y_notch + 0.05 * k)
    if near.sum() >= 8:
        nu = layout.new_uv[near].mean(1); ou = fuv[layout.kept][near].mean(1)
        a_ = SK.srgb_to_lin(SK.sample_image(fin, nu[:, 0], nu[:, 1], order=1).clip(0, 1))
        b_ = SK.srgb_to_lin(SK.sample_image(src, ou[:, 0], ou[:, 1], order=1).clip(0, 1))
        gain = np.median(a_, 0) / np.maximum(np.median(b_, 0), 1e-4)
        tone_from = f'{int(near.sum())} faces of the kept neck and upper chest'
    # the forearms are in the finished figure's other picture, made a little differently: where this skin meets them (the upper arms) it takes their tone
    DET = os.path.join(os.path.dirname(SKIN_PNG), 'detail.png')
    fore = (layout.which == 1) & (lab['forearmL'][kq].mean(1) + lab['forearmR'][kq].mean(1) >= 0.5) & (lab['handL'][kq].mean(1) + lab['handR'][kq].mean(1) < 0.2)
    if os.path.exists(DET) and fore.sum() >= 8:
        det = X.load_rgba(DET)[:, :, :3]
        nu = layout.new_uv[fore].mean(1); ou = fuv[layout.kept][fore].mean(1)
        a_ = SK.srgb_to_lin(SK.sample_image(det, nu[:, 0], nu[:, 1], order=1).clip(0, 1))
        b_ = SK.srgb_to_lin(SK.sample_image(src, ou[:, 0], ou[:, 1], order=1).clip(0, 1))
        gain_arm = np.median(a_, 0) / np.maximum(np.median(b_, 0), 1e-4)
log(f'TONE gain {np.round(gain, 3).tolist()} from {tone_from}' + (f'; on the upper arms {np.round(gain_arm, 3).tolist()}, from the forearms' if gain_arm is not None else ''))
rng = np.random.default_rng(3000 + int(PID[1:]))
mott = SK.fractal((TH, TW), rng, (3.0, 9.0, 24.0), (0.5, 0.8, 1.0)) / 2.3
lin = lin * (1.0 + 0.022 * mott[..., None] * np.array([1.0, 0.2, -0.3]) + 0.012 * mott[..., None])
chest_uv = np.stack([(PAD + (chest_fuv[:, :, 0] - u0) * sx) / TW, 1.0 - (PAD + (v1 - chest_fuv[:, :, 1]) * sy) / TH], -1)

# soft shading per point (the browser does not compute it): the same two terms make_person.py paints into the face's picture
body_N = K.vertex_normals(P, quads)
upper = quads[~legs & (cy > y_low - 0.2 * k)]
tri_idx = np.concatenate([upper[:, [0, 1, 2]], upper[:, [0, 2, 3]]])
used_v = np.unique(chest_q)
occ = SK.vertex_occlusion(P, body_N, used_v, tri_idx, 0.055 * k, rng, rays=24)
shade = 1.0 - SPEC.get('occlusion', 0.5) * np.clip(1.0 - occ, 0, 1) ** 1.2
shade = shade * (1.0 - SPEC.get('topLight', 0.24) * np.clip(0.5 - 0.5 * body_N[:, 2], 0, 1) ** 1.3)
for _ in range(2):
    acc = np.zeros(len(shade)); cnt = np.zeros(len(shade))
    for i_ in range(4):
        np.add.at(acc, chest_q[:, i_], shade[chest_q[:, (i_ + 1) % 4]]); np.add.at(cnt, chest_q[:, i_], 1)
    shade = np.where(cnt > 0, 0.5 * shade + 0.5 * acc / np.maximum(cnt, 1), shade)
# along the line where this skin meets the finished figure's own, no shading is added: that skin's picture has its own
edge_v = np.intersect1d(used_v, np.unique(quads[keep_face]))
shade[edge_v] = 0.5 * shade[edge_v] + 0.5
# ... painted into the picture, as make_person.py does for the face (the building's own shader reads a point's stored color as something else)
tri_uv = np.concatenate([chest_uv[:, [0, 1, 2]], chest_uv[:, [0, 2, 3]]])
tri_px = np.stack([tri_uv[..., 0] * TW, (1 - tri_uv[..., 1]) * TH], -1)
arm_w = np.clip(lab['armL'] + lab['armR'], 0, 1)
per_v = np.stack([shade, arm_w], 1)
tri_sh = np.concatenate([per_v[chest_q[:, [0, 1, 2]]], per_v[chest_q[:, [0, 2, 3]]]]).astype(np.float32)
smap, hit = SK.rasterize(tri_px, tri_sh, TH, TW)
sh = ndi.gaussian_filter(SK.fill_outside(np.where(hit, smap[..., 0], 1.0).astype(np.float64), hit), 1.2)
aw = ndi.gaussian_filter(SK.fill_outside(np.where(hit, smap[..., 1], 0.0).astype(np.float64), hit), 2.0)[..., None]
lin = lin * (gain * (1 - aw) + (gain_arm if gain_arm is not None else gain) * aw)
lin = lin * np.stack([sh ** 0.6, sh ** 0.92, sh ** 1.0], -1)
# the same life in the color as the face's picture was given (make_person.py: the picture's own reds brought out by the figure's `saturation`)
mean_l = lin.mean(-1, keepdims=True)
lin = np.clip(mean_l + (lin - mean_l) * SPEC.get('saturation', 1.18), 0, None)

# -- where this skin meets the finished figure's own (round the neck opening, and at the elbows) the two pictures are made to agree, point by point.
#    Owner, 2 Dec 2026: "skin mismatch": one gain for the whole chest left a step along both seams, because the finished picture has its own shading
#    and its own life in the color there. At every shared point the finished picture's color and this picture's are compared (linear light, per
#    color); that ratio is carried into this skin, strongest at the seam and gone 12 cm (at 1.75 m) from it.
seam = {'points': 0}
relief_fade = 1.0
if SKIN_PNG and os.path.exists(SKIN_PNG):
    from scipy.spatial import cKDTree
    pics = {0: fin}
    if os.path.exists(DET):
        pics[1] = X.load_rgba(DET)[:, :, :3]
    cq = chest_q
    acc_t = np.zeros((len(P), 3)); cnt_t = np.zeros(len(P)); acc_m = np.zeros((len(P), 3)); cnt_m = np.zeros(len(P))
    is_shared = np.zeros(len(P), bool); is_shared[shared_v] = True
    for pic, img in pics.items():                             # the finished figure's color at each shared point: a little inside each of its faces there
        fsel = np.nonzero((layout.which == pic) & is_shared[kq].any(1))[0]
        if not len(fsel):
            continue
        uvf = layout.new_uv[fsel]; ctr = uvf.mean(1, keepdims=True); uvp = 0.7 * uvf + 0.3 * ctr
        col = SK.srgb_to_lin(SK.sample_image(img, uvp[..., 0].ravel(), uvp[..., 1].ravel(), order=1).clip(0, 1)).reshape(len(fsel), 4, 3)
        for c_ in range(4):
            vv = kq[fsel, c_]; m_ = is_shared[vv]
            np.add.at(acc_t, vv[m_], col[m_, c_]); np.add.at(cnt_t, vv[m_], 1)
    fsel = np.nonzero(is_shared[cq].any(1))[0]                # this picture's color at the same points
    uvf = chest_uv[fsel]; ctr = uvf.mean(1, keepdims=True); uvp = 0.7 * uvf + 0.3 * ctr
    mine = SK.sample_image(lin, uvp[..., 0].ravel(), uvp[..., 1].ravel(), order=1).reshape(len(fsel), 4, 3)
    for c_ in range(4):
        vv = cq[fsel, c_]; m_ = is_shared[vv]
        np.add.at(acc_m, vv[m_], mine[m_, c_]); np.add.at(cnt_m, vv[m_], 1)
    sv = np.nonzero((cnt_t > 0) & (cnt_m > 0))[0]
    if len(sv) >= 8:
        ratio = np.clip((acc_t[sv] / cnt_t[sv, None]) / np.maximum(acc_m[sv] / cnt_m[sv, None], 1e-4), 0.45, 2.2)
        tree = cKDTree(P[sv])
        nb = tree.query_ball_point(P[sv], 0.03 * k)           # evened out along the seam over 3 cm
        ratio = np.array([np.exp(np.log(ratio[i_]).mean(0)) for i_ in nb])
        kk = min(12, len(sv))
        dist, ind = tree.query(P[used_v], k=kk)
        cv = used_v
        wgt = np.exp(-(dist / (0.035 * k)) ** 2) + 1e-9
        near_ratio = np.exp((np.log(ratio[ind]) * wgt[..., None]).sum(1) / wgt.sum(1, keepdims=True))
        strength = np.exp(-(dist[:, 0] / (0.06 * k)) ** 2)[:, None]
        corr = np.ones((len(P), 3)); corr[cv] = np.exp(np.log(near_ratio) * strength)
        tri_c = np.concatenate([corr[cq[:, [0, 1, 2]]], corr[cq[:, [0, 2, 3]]]]).astype(np.float32)
        cmap, hit_c = SK.rasterize(tri_px, tri_c, TH, TW)
        cmap = np.stack([ndi.gaussian_filter(SK.fill_outside(np.where(hit_c, cmap[..., c_], 1.0).astype(np.float64), hit_c), 1.5) for c_ in range(3)], -1)
        lin = lin * cmap
        # toward the elbows the relief made below fades out: the finished figure's forearms have a plain surface, and a rough upper arm against a smooth forearm is a step too
        arm_seam = lab['forearmL'][sv] + lab['forearmR'][sv] + lab['armL'][sv] + lab['armR'][sv] >= 0.5
        if arm_seam.sum() >= 3:
            d_arm, _ = cKDTree(P[sv[arm_seam]]).query(P[used_v])
            fade_v = np.ones(len(P)); t_ = np.clip((d_arm - 0.02 * k) / (0.11 * k), 0, 1); fade_v[used_v] = t_ * t_ * (3 - 2 * t_)
            tri_f = np.concatenate([fade_v[cq[:, [0, 1, 2]]], fade_v[cq[:, [0, 2, 3]]]]).astype(np.float32)[..., None]
            fmap, hit_f = SK.rasterize(tri_px, tri_f, TH, TW)
            relief_fade = ndi.gaussian_filter(SK.fill_outside(np.where(hit_f, fmap[..., 0], 1.0).astype(np.float64), hit_f), 2.0)
        seam = {'points': int(len(sv)), 'ratioMedian': np.round(np.median(ratio, 0), 3).tolist(), 'ratioMin': np.round(ratio.min(0), 3).tolist(), 'ratioMax': np.round(ratio.max(0), 3).tolist()}
log(f'SEAM {seam}')

# -- the surface: the same making as the face's skin (make_person.py): pores a little darker, a little crispness, and a relief picture of the same
#    character (pores, fine unevenness, the picture's own dark lines as grooves), so the chest is not smoother than the face beside it
white = rng.standard_normal((TH, TW))
pores = ndi.gaussian_filter(white, 0.6) - ndi.gaussian_filter(white, 1.3); pores = np.minimum(pores / (pores.std() + 1e-9), 0.5)
fine_ = ndi.gaussian_filter(rng.standard_normal((TH, TW)), 2.0) - ndi.gaussian_filter(rng.standard_normal((TH, TW)), 4.5); fine_ /= fine_.std() + 1e-9
lum = SK.lin_to_srgb(lin.clip(0, 1)).mean(-1)
painted = lum - ndi.gaussian_filter(lum, 2.5); painted = np.clip(painted / (painted.std() + 1e-9), -3, 3)
relief = (0.45 * pores + 0.10 * fine_ + 0.14 * painted) * relief_fade
lin = lin * (1.0 + 0.04 * (np.minimum(pores, 0) * relief_fade)[..., None])
alb = SK.lin_to_srgb(lin).clip(0, 1)
alb = np.clip(alb + 0.28 * (alb - ndi.gaussian_filter(alb, (1.6, 1.6, 0))), 0, 1)
alb = SK.fill_outside(alb, hit)
nrm = SK.height_to_normal(relief, SPEC.get('reliefStrength', 0.16) * 0.6)      # a chest is looked at from further away than a face, and a 1 mm pixel is coarser than the face's: gentler
nrm[~hit] = (0.5, 0.5, 1.0)
TEX = os.path.join(OUT, PID + '_chest_tex'); os.makedirs(TEX, exist_ok=True)
X.save_png(os.path.join(TEX, 'chest.png'), alb)
X.save_png(os.path.join(TEX, 'chest_normal.png'), nrm)

# -- the towel's picture: terry (loops of pile), made here; an off-white hospital towel. Repeats every 11 cm (pp_cloth.laid_towel)
trng = np.random.default_rng(77)
TS = 256
loops = ndi.gaussian_filter(trng.standard_normal((TS, TS)), 1.1, mode='wrap') - ndi.gaussian_filter(trng.standard_normal((TS, TS)), 2.6, mode='wrap'); loops /= loops.std() + 1e-9
rows_ = np.sin(np.arange(TS)[:, None] * 2 * np.pi * 22 / TS) * 0.35 + np.sin(np.arange(TS)[None, :] * 2 * np.pi * 22 / TS) * 0.2      # the weave the pile stands in
pile = loops + rows_ + 0.5 * ndi.gaussian_filter(trng.standard_normal((TS, TS)), 6.0, mode='wrap') / 0.05
pile = (pile - pile.mean()) / (pile.std() + 1e-9)
t_alb = np.clip(np.array([0.86, 0.87, 0.85]) * (1.0 + 0.055 * np.clip(pile, -2.5, 2.0))[..., None], 0, 1)
X.save_png(os.path.join(TEX, 'terry.png'), t_alb)
X.save_png(os.path.join(TEX, 'terry_normal.png'), SK.height_to_normal(np.pad(pile, 1, mode='wrap'), 0.55)[1:-1, 1:-1])

# ---------------------------------------------------------------- the objects
for o in list(bpy.data.objects):
    o.hide_render = True; o.select_set(False)
img = bpy.data.images.load(os.path.join(TEX, 'chest.png'))
img_n = bpy.data.images.load(os.path.join(TEX, 'chest_normal.png'))
img_t = bpy.data.images.load(os.path.join(TEX, 'terry.png')); img_tn = bpy.data.images.load(os.path.join(TEX, 'terry_normal.png'))
gown_rgb = SPEC.get('gownColor', (0.60, 0.70, 0.78)); sheet_rgb = SPEC.get('sheetColor', (0.20, 0.42, 0.50))
MAT = {'skin_chest': X.make_material('skin_chest', image=img, normal=img_n, rough=0.56, normal_strength=1.0),      # the finished figure's own skin: 0.56, with its relief picture
       'gown': X.make_material('gown', color=gown_rgb, rough=0.9, two_sided=True),
       'drape': X.make_material('drape', color=sheet_rgb, rough=0.88, two_sided=True),
       'towel': X.make_material('towel', image=img_t, normal=img_tn, rough=0.96, two_sided=True, normal_strength=1.0)}
final = {}


def emit(name, Vn, F, UV, mat, morphs=()):
    ob = C.new_mesh_object(name, Vn, F, UV)
    ob.data.name = name
    ob.data.materials.append(MAT[mat])
    for mname, co in morphs:
        C.add_shape(ob, mname, co)
    final[name] = ob
    return ob


re = {int(o): n for n, o in enumerate(used_v)}
F = [tuple(re[int(i)] for i in f) for f in chest_q]
ob = emit('chest', P_skin[used_v], F, chest_uv.reshape(-1, 2), 'skin_chest', [('breathe', breathe(P_skin[used_v]))])
# the shared edge keeps the whole body's normals, so that light does not break where the two files meet
ob.data.normals_split_custom_set_from_vertices([tuple(float(c) for c in n) for n in body_N[used_v]])
sV, sF, sUV = low['sheet']
emit('sheet_low', sV, sF, sUV, 'drape', [('breathe', breathe(sV))])
gV, gF, gUV = low['fold']
emit('gown_fold', gV, gF, gUV, 'gown', [('breathe', breathe(gV))])
if 'towel' in low:
    tV, tF, tUV = low['towel']
    emit('towel', tV, tF, tUV, 'towel', [('breathe', breathe(tV))])

# ---------------------------------------------------------------- how far this body is from the finished figure's (they must be the same body)
def gl(v):
    return [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]


LM = {'chin': gl(P[991]), 'earL': gl(P[12038]), 'earR': gl(P[5439]), 'nose': gl(P[297]), 'forehead': gl(P[5192])}

tri_total = 0
for nm, o in final.items():
    o.hide_render = False; o.select_set(True)
    tri_total += sum(len(p.vertices) - 2 for p in o.data.polygons)
bpy.context.view_layer.objects.active = final['chest']
rawp = os.path.join(OUT, PID + '.chest.raw.glb')
bpy.ops.export_scene.gltf(filepath=rawp, export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_morph=True, export_morph_normal=False,
                          export_morph_tangent=False, export_tangents=False, export_image_format='AUTO', export_extras=False, export_try_sparse_sk=True,
                          export_draco_mesh_compression_enable=False, export_animations=False, export_skins=False,
                          export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=False)
X.patch_glb(rawp, {}, {'gown', 'drape', 'towel'})
log(f'EXPORT {rawp} {os.path.getsize(rawp) / 1e6:.2f} MB, {tri_total} triangles: ' + ', '.join(f'{n} {sum(len(p.vertices) - 2 for p in o.data.polygons)}' for n, o in final.items()))
json.dump({'id': PID, 'meshes': list(final.keys()), 'triangles': tri_total, 'landmarks': LM, 'sheetEdgeBelowNotchM': round(float(y_notch - y_low), 4), 'notchZ': round(float(-y_notch), 4),
           'towel': [round(float(-towel[1]), 4), round(float(-towel[0]), 4)] if towel else None, 'towelCover': towel_cover, 'seam': seam, 'underCloth': sunk, 'toneGain': np.round(gain, 4).tolist(), 'toneGainArms': np.round(gain_arm, 4).tolist() if gain_arm is not None else None, 'toneFrom': tone_from,
           'picture': [TW, TH]}, open(os.path.join(OUT, PID + '.chest.json'), 'w'), indent=1)
log('done')
