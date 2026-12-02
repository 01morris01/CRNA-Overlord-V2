"""lx_grade_drive.py: put the laryngoscope at a wanted place BY THE CONTROLS, and read the view as rendered.

Shared by tools/lx_grade_capture.py (review pictures) and tools/lx_grade_check.py (the regression check). Every movement is a
real touch dragged on the operator's controls through tools/airway_drive.py (BLADE, LIFT, the assistant's button): this file
only decides how far to drag, by reading the kit's state after every step and stopping when the instrument is where it was
asked to be. Nothing here sets the kit's state. The one call into the kit is viewNow(), which draws the identity picture
again NOW and returns its counts and the picture itself, so that a saved picture and its counts are of the same frame."""
from airway_drive import TK

BL = {"mac": "air:scope", "miller": "air:scope:miller"}
STRUCT = ["epiglottis", "arytenoids", "folds_posterior", "folds_anterior", "trachea", "esophagus"]


def _sc(q): return q["scope"]

def depth_to(a, m, tol=0.0006):
    """BLADE up or down until the blade is `m` metres along its line (0 = the lips)."""
    for step in (4, 2, 1):
        q = a.tk(); d = m - _sc(q)["depthM"]
        if abs(d) <= tol: break
        if d > 0: a.blade(m=d + 0.004, until=lambda q: _sc(q)["depthM"] >= m - tol / 2, step_px=step)
        else: a.blade(m=d - 0.004, until=lambda q: _sc(q)["depthM"] <= m + tol / 2 or not _sc(q)["inMouth"], step_px=step)
    return a.tk()

def x_to(a, x, tol=0.0004):
    """BLADE sideways until the blade is x metres from the middle (+ toward the patient's left)."""
    for step in (4, 2):
        q = a.tk(); d = x - _sc(q)["x"]
        if abs(d) <= tol: break
        if d > 0: a.blade(across_m=d + 0.003, until=lambda q: _sc(q)["x"] >= x - tol / 2, step_px=step)
        else: a.blade(across_m=d - 0.003, until=lambda q: _sc(q)["x"] <= x + tol / 2, step_px=step)
    return a.tk()

def lift_to(a, lift, tol=0.012):
    """LIFT up or down until the lift along the handle is `lift` (0..1 of the model's full travel). Any levering is undone first (the control does that itself)."""
    for step in (3, 1):
        q = a.tk(); sc = _sc(q); d = lift - sc["lift"]
        if abs(d) <= tol and sc["lever"] <= 0.001: break
        if d > 0 or sc["lever"] > 0.001: a.lift(d * 0.03 + 0.04, until=lambda q: _sc(q)["lever"] <= 0.0005 and _sc(q)["lift"] >= lift - tol / 2, step_px=step)
        else: a.lift(d * 0.03 - 0.002, until=lambda q: _sc(q)["lift"] <= lift + tol / 2, step_px=step)
    return a.tk()

def lever_to(a, rad, tol=0.006):
    """LIFT dragged down past nothing until the handle is rocked back `rad` radians on the upper teeth."""
    q = a.tk()
    if _sc(q)["lift"] > 0.001: lift_to(a, 0.0, tol=0.001)
    for step in (3, 1):
        q = a.tk(); d = rad - _sc(q)["lever"]
        if abs(d) <= tol: break
        if d > 0: a.lift(-(d / 13.0 + 0.004), until=lambda q: _sc(q)["lever"] >= rad - tol / 2, step_px=step)
        else: a.lift(-d / 13.0 + 0.0005, until=lambda q: _sc(q)["lever"] <= rad + tol / 2, step_px=step)
    return a.tk()

def pressure(a, on):
    """The assistant's button, pressed only when the state is not already the one asked for."""
    if bool(a.tk()["elm"]) != bool(on): a.pressure(); a.s.wait(250)
    return a.tk()

def relaxed(a, limit_s=240):
    """TEST SETUP: the clock at 8x until the engine's train-of-four ratio is 0.7 or less, so that the glottis is drawn as the model draws it relaxed
    (js/or_tube.js: above 0.7 the folds are drawn part closed) and every picture is of the same glottis. Returns the ratio."""
    tof = lambda: a.s.ev("__ov.periop.case.runner.snapshot().tofRatio")
    a.s.pg.click('#caseHud [data-speed="8"]'); a.s.wait(150)
    for _ in range(limit_s * 4):
        t = tof()
        if t is not None and t <= 0.7: break
        a.s.wait(250)
    a.s.pg.click('#caseHud [data-speed="1"]'); a.s.wait(300); return tof()

def view(a, settle=650):
    """Let the picture settle, then the counts of the identity picture drawn now, with the picture. None when the kit has no registration yet."""
    a.s.wait(settle); return a.s.ev(TK + ".viewNow()")

def reference(a):
    return a.s.ev(TK + ".viewNow({ reference: true })")

def row(a, v=None, **more):
    """One line of a manifest: where the blade is (the kit's own state), what the model says it touches, and the view as rendered."""
    v = v or view(a); q = a.tk(); sc = q["scope"]; b = q["blade"]; vw = (v or {}).get("view") or {}
    return dict({"blade": sc["blade"], "depthM": sc["depthM"], "depthOfSeat": sc["depth"], "x": sc["x"], "lift": sc["lift"], "lever": sc["lever"], "elm": q["elm"], "contact": b["contact"], "teeth": b["teeth"], "glottisOpen": b["glottisOpen"], "epiglottisMorph": b["epiglottis"],
                 "px": vw.get("px"), "fraction": vw.get("fraction"), "grade": vw.get("grade"), "basis": vw.get("gradeBasis"), "occluderPx": (v or {}).get("occluderPx"), "otherLiningPx": (v or {}).get("otherLiningPx")}, **more)

def short(r):
    p = r["px"] or {}
    return "%-7s d=%.3f(%.2f) x=%+.3f lift=%.2f lever=%.2f elm=%d %-20s grade=%-3s epi=%3d ary=%3d fp=%3d fa=%3d tr=%3d eso=%3d" % (r["blade"], r["depthM"], r["depthOfSeat"], r["x"], r["lift"], r["lever"], 1 if r["elm"] else 0, r["contact"], r["grade"], *[p.get(k, 0) for k in STRUCT])


# ---- the identity picture as a file: one flat colour per structure (the legend is PALETTE; the review notes repeat it)
PALETTE = {"nothing drawn": (38, 38, 44), "in the way (blade, tube, lips, teeth, the figure's tongue)": (0, 0, 0), "epiglottis": (240, 200, 40), "arytenoids": (240, 120, 30), "folds_posterior": (120, 220, 255), "folds_anterior": (40, 110, 255),
           "trachea": (60, 200, 90), "esophagus": (220, 60, 200), "other lining (pharynx, the lining's tissue side)": (120, 40, 40), "tongue (the lining's own)": (200, 120, 130), "palate and uvula": (150, 90, 160)}

def identity_image(pic, scale=2):
    """The kit's identity picture (px square, RGBA, rows bottom-up) as a PIL image in PALETTE's colours, and the counts made again here from the pixels."""
    import numpy as np
    from PIL import Image
    n = pic["px"]; a = np.array(pic["data"], dtype=np.uint8).reshape(n, n, 4)[::-1]; k = np.floor(a[..., 0] / 32.0 + 0.5).astype(int); drawn = a[..., 3] >= 128; blocked = drawn & (a[..., 2] < 20) & (k == 0)
    g = a[..., 1]; idx = np.where(~drawn, 0, np.where(blocked, 1, np.where((k >= 1) & (k <= 6), k + 1, np.where((k == 7) & (g > 200), 10, np.where((k == 7) & (g > 90), 9, 8))))); cols = np.array(list(PALETTE.values()), dtype=np.uint8); img = Image.fromarray(cols[idx], "RGB")
    counts = {s: int((idx == i + 2).sum()) for i, s in enumerate(STRUCT)}
    return (img.resize((n * scale, n * scale), Image.NEAREST) if scale != 1 else img), counts
