"""xr_closeups.py: pictures at working distance (about 40 cm) and the room's lighting, in an EMULATED headset (IWER 2.9.2, as tools/xr_check.py).

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_closeups.py OUT ACCOUNT.json PORT TAG [--quality low] [--no-close] [--no-light]

Close-ups: the head is put 0.40 m from a drug label, a syringe's graduations, the laryngoscope blade, the tube's cuff, the vaporizer dial, the
ventilator panel and the monitor's numbers, looking at it, and the emulator's picture (3840 x 1200 window, both eyes drawn into it, 1920 x 1200 each) is cropped around the
middle (720 x 405, JPEG). Beside each crop: its mean luminance and the share of near-black pixels. What a crop shows is for a person to read: the file
says what was aimed at, not whether it is legible.
Lighting: head of bed, at the machine and at the cart top, in AR (alpha-blend: nothing drawn is black in the emulator, see-through on a device) and VR,
each a full-frame JPEG with the same numbers. NOT A DEVICE: this Mac's GPU, the emulator's picture, 1280 x 720 rather than 1920 x 1200 an eye."""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright
from hands_drive import Session

A = [a for a in sys.argv[1:] if not a.startswith("--")]; OUT = A[0]; ACC = json.load(open(A[1])); PORT = A[2]; TAG = A[3]; os.makedirs(OUT, exist_ok=True)
QUAL = sys.argv[sys.argv.index("--quality") + 1] if "--quality" in sys.argv else "high"
XRPERF = sys.argv[sys.argv.index("--xrperf") + 1] if "--xrperf" in sys.argv else None      # off, or a list of refl,cheap,merge,vial: which XR draw-cost changes are on (none given: all)
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; window.__ovXrFree = true; })();"
X = "__ovxr"
HEADTO = """(at) => { const T = __ov.world.camera.position.constructor, x = __ovxr, d = __iwer; const e = new T(...x.state().eyes), dir = new T(...at).sub(e).normalize();
  const Q = __ov.world.camera.quaternion.constructor, rq = new Q(...x.rigQuaternion()).invert(), dd = dir.applyQuaternion(rq); const q = new Q().setFromUnitVectors(new T(0, 0, -1), dd); d.quaternion.set(q.x, q.y, q.z, q.w); }"""
# the head 0.40 m from a world point, on the side the head is on now (horizontally), a little above it; then look at it
STAND = """([p, dist, up, nrm]) => { const T = __ov.world.camera.position.constructor, x = __ovxr, d = __iwer; const e = new T(...x.state().eyes), at = new T(...p);
  const h = new T(e.x - at.x, 0, e.z - at.z); if (h.length() < 0.05) h.set(0, 0, 1); h.normalize(); let want = at.clone().addScaledVector(h, dist); want.y = at.y + up;
  if (nrm) { const n = new T(...nrm).normalize(); if (n.dot(new T(e.x - at.x, e.y - at.y, e.z - at.z)) < 0) n.negate(); want = at.clone().addScaledVector(n, dist); if (want.y < 0.3) { want.y = 0.3; } }      /* a thing with a face (a label, a screen): the head goes on the side it faces */
  const a = x.toDevice(e.toArray()), b = x.toDevice(want.toArray()); d.position.set(d.position.x + b[0] - a[0], d.position.y + b[1] - a[1], d.position.z + b[2] - a[2]); }"""
FIND = {      # what to aim at: a function body returning a world point (or null)
    "drug-label-vial": "(() => { let o = null; __ov.world.scene.traverse((q) => { if (!o && /^vial_/.test(q.name) && q.visible) o = q; }); const l = o && o.getObjectByName('label'); if (!l) return null; l.updateWorldMatrix(true, false); l.geometry.computeBoundingBox(); const c = l.geometry.boundingBox.getCenter(l.position.clone()), n = l.geometry.attributes.normal; const w = l.localToWorld(c.clone()); const nn = n ? new (l.position.constructor)(n.getX(0), n.getY(0), n.getZ(0)).transformDirection(l.matrixWorld) : null; return { p: w.toArray(), n: nn ? nn.toArray() : null }; })()",
    "syringe-graduations": "(() => { let o = null; __ov.world.scene.traverse((q) => { if (o || !q.isMesh || !q.material || !/^ink_scale/.test(q.material.name)) return; for (let a = q; a; a = a.parent) { if (a.visible === false) return; if (/^syringe_/.test(a.name)) { o = q; return; } } }); return o ? o.getWorldPosition(o.position.clone()).toArray() : null; })()",
    "laryngoscope-blade": "(() => { let o = null; __ov.world.scene.traverse((q) => { if (!o && q.name === 'laryngoscope' && q.visible) o = q; }); const b = o && (o.getObjectByName('blade_1') || o); return b ? b.getWorldPosition(b.position.clone()).toArray() : null; })()",
    "tube-cuff": "(() => { let o = null; __ov.world.scene.traverse((q) => { if (!o && q.isMesh && q.material && q.material.name === 'ett_cuff') o = q; }); return o ? o.getWorldPosition(o.position.clone()).toArray() : null; })()",
    "vaporizer-dial": "(() => { const w = __ov.hands.where('mach:sevo'); return w && w.at ? w.at : null; })()",
    "ventilator-panel": "(() => { const o = __ov.world.scene.getObjectByName('xr_vent_panel'); return o ? o.getWorldPosition(o.position.clone()).toArray() : null; })()",
    "monitor-numbers": "(() => { const m = __ov.exhibits.clinical.screenIn('monitor', 'or'); if (!m) return null; m.updateWorldMatrix(true, false); m.geometry.computeBoundingBox(); const c = m.geometry.boundingBox.getCenter(m.position.clone()), w = m.localToWorld(c.clone()), n = m.geometry.attributes.normal; const nn = n ? new (m.position.constructor)(n.getX(0), n.getY(0), n.getZ(0)).transformDirection(m.matrixWorld) : null; return { p: w.toArray(), n: nn ? nn.toArray() : null }; })()",
}
R = {"tag": TAG, "quality": QUAL, "xrperf": XRPERF, "emulated": True, "closeups": {}, "lighting": {}}


def log(*a): print(*a, flush=True)


def stats(img):
    a = np.asarray(img.convert("L"), dtype=np.float32) / 255.0
    d = a[a > 0.07]      # drawn pixels: the emulator background (nothing drawn: near black here, see-through on a device) is about 0.047
    return {"meanLuma": round(float(a.mean()), 4), "nearBlack": round(float((a < 0.05).mean()), 4), "bright": round(float((a > 0.6).mean()), 4), "drawnShare": round(float(d.size / a.size), 4), "drawnMeanLuma": round(float(d.mean()) if d.size else 0, 4), "drawnDimShare": round(float((d < 0.15).mean()) if d.size else 0, 4)}


def run(p):
    s = Session(p, PORT, ACC, "close", 3840, 1200, query="&q=" + QUAL + ("&xrperf=" + XRPERF if XRPERF else ""));      # two eyes side by side, 1920 x 1200 each: the owner's measured per-eye size
    s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL)
    s.ctx.add_init_script("addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body.xrshot #world > :not(#worldStage), body.xrshot .mark, body.xrshot #xrCard, body.xrshot #orKitBar, body.xrshot #orKit, body.xrshot #vitalsStrip, body.xrshot #reachBar, body.xrshot .tip { visibility: hidden !important; }'; document.head.appendChild(st); });")
    pg = s.pg; s.open_case(); s.wait(2500)

    def enter(mode):
        s.ev(f"{X}.enter('{mode}')")
        try: pg.wait_for_function(f"{X}.presenting && {X}.state().placed && {X}.state().frames > 5", timeout=60000)
        except Exception: log("enter failed:", json.dumps({k: v for k, v in s.ev(f"{X}.state()").items() if k in ("presenting", "mode", "placed", "frames", "error", "support", "granted")}), s.errs[:3]); raise
        s.wait(2500)
    def to(place, look=None, pitch=None):
        s.ev("__iwer.quaternion.set(0, 0, 0, 1); __iwer.position.set(0, 1.6, 0)"); s.wait(400); s.ev(f"{X}.go('{place}')"); s.wait(900); pg.wait_for_function(f"{X}.state().placed && {X}.state().place === '{place}'", timeout=20000); s.wait(400)
        if pitch is not None: s.ev("(a) => __iwer.quaternion.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2))", pitch)
        if look: s.ev(HEADTO, look)
        s.wait(1400)
    def snap(path, crop=None):
        s.ev("document.body.classList.add('xrshot')"); s.wait(250); pg.screenshot(path=path + ".png"); s.ev("document.body.classList.remove('xrshot')")
        im = Image.open(path + ".png").convert("RGB"); os.remove(path + ".png")
        if crop: w, h = im.size; cw, ch = crop; cx = w // 4; im = im.crop((cx - cw // 2, (h - ch) // 2, cx + cw // 2, (h + ch) // 2))      # the middle of the LEFT eye, at native pixels
        else: im = im.resize((im.size[0] // 2, im.size[1] // 2), Image.LANCZOS)
        im.save(path + ".jpg", quality=84 if crop else 72); return im
    enter("immersive-ar"); s.ev("__ov.hands.use('cart:drugs')"); s.wait(4500)      # test setup: lay the drug bench out, as the drawer's select does in a session
    if "--no-close" not in sys.argv:
        to("worktop", pitch=-0.3)
        for name, js in FIND.items():
            pt = s.ev(js); nrm = None
            if isinstance(pt, dict): pt, nrm = pt["p"], pt["n"]
            if not pt: R["closeups"][name] = {"found": False}; log("not found", name); continue
            s.ev(STAND, [pt, 0.40, 0.08, nrm]); s.wait(500); s.ev(HEADTO, pt); s.wait(1600)
            eyes = s.ev(f"{X}.state().eyes"); d = float(np.linalg.norm(np.array(eyes) - np.array(pt)))
            im = snap(os.path.join(OUT, f"close-{TAG}-{name}"), crop=(720, 405)); R["closeups"][name] = {"found": True, "dist_m": round(d, 3), **stats(im)}; log(name, R["closeups"][name])
            to("worktop", pitch=-0.3)
    if "--no-light" not in sys.argv:
        for mode in ("immersive-ar", "immersive-vr"):
            if mode == "immersive-vr":
                s.ev(f"{X}.leave()"); s.wait(2500); enter("immersive-vr"); s.ev("__ov.hands.use('cart:drugs')") if False else None
            tag = "ar" if mode == "immersive-ar" else "vr"
            cart = s.ev("(() => { const K = __ov.periop.kits.find(k => k.name === 'drugs'); const b = K.state().bench; return b && b.cart ? b.cart : null; })()")
            tab = s.ev("(() => { const t = __ov.periop.table; return t && t.x !== undefined ? [t.x, 0.95, t.z] : null; })()")
            mach = s.ev("(() => { const o = __ov.world.scene.getObjectByName('eq_anesthesia_machine'), v = o.getWorldPosition(o.position.clone()); return [v.x, v.y + 1.0, v.z]; })()")
            for name, place, look, pitch in (("head-of-bed", "patient", tab, None), ("machine", "worktop", mach, None), ("cart", "worktop", cart, None)):
                to(place, look, pitch); im = snap(os.path.join(OUT, f"light-{TAG}-{tag}-{name}")); R["lighting"][f"{tag}-{name}"] = stats(im); log(tag, name, R["lighting"][f"{tag}-{name}"])
    R["errors"] = s.errs[:5]; s.b.close()


with sync_playwright() as p:
    try: run(p)
    except Exception:
        import traceback; traceback.print_exc(); R["failed"] = True
json.dump(R, open(os.path.join(OUT, f"closeups-{TAG}.json"), "w"), indent=1)
sys.exit(1 if R.get("failed") else 0)
