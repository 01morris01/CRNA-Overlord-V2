"""xr_lod_check.py: the syringes' level of detail in an EMULATED headset (IWER 2.9.2, as tools/xr_check.py), and the triangle count of the OR at one viewpoint with and without it.

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_lod_check.py OUT ACCOUNT.json PORT

What it asks: on the flat page every syringe is the full model; in the headset, with the drug cart top laid out, the syringes farther than 0.75 m from the eyes are drawn with a simplified
copy and the one in the hand (or within 0.6 m) with the full model; nothing on the cart is added or removed; the OR's triangle count at the SAME viewpoint (the head is not moved) is read
from the renderer's own counter (renderer.info.render.triangles: with two eyes the counter adds both) with the simplified copies switched off and on. NOT A DEVICE: nothing here says
how many frames a second the XREAL AURA (or any headset) would give."""
import io, json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8311"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; window.__ovXrFree = true; })();"
X = "__ovxr"; K = "__ov.periop.kits.find(k => k.name === 'drugs')"
AIM = """async ([hand, at, sweep]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer;
  const to = new T.Vector3(...(typeof at === 'string' ? __ov.hands.where(at).at : at));
  const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize(); const r = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0));
  const from = cam.position.clone().addScaledVector(r, hand === 'left' ? -0.2 : 0.2).addScaledVector(f, 0.22); from.y -= 0.32;
  const qw = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(from, to, new T.Vector3(0, 1, 0)));
  const qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qw), pd = x.toDevice(from.toArray()), hd = x.deviceHead(); pd[0] += d.position.x - hd[0]; pd[1] += d.position.y - hd[1]; pd[2] += d.position.z - hd[2];
  const c = d.primaryInputMode === 'hand' ? d.hands[hand] : d.controllers[hand]; c.position.set(pd[0], pd[1], pd[2]); c.quaternion.set(qd.x, qd.y, qd.z, qd.w); return from.toArray(); }"""
TRIG = "([hand, v]) => { const d = __iwer; if (d.primaryInputMode === 'hand') d.hands[hand].updatePinchValue(v); else d.controllers[hand].updateButtonValue('trigger', v); }"
HEADTO = """(at) => { const T = __ov.world.camera.position.constructor, x = __ovxr, d = __iwer; const e = new T(...x.state().eyes), dir = new T(...at).sub(e).normalize();
  const rq = new (__ov.world.camera.quaternion.constructor)(...x.rigQuaternion()).invert(), dd = dir.applyQuaternion(rq); const q = new (__ov.world.camera.quaternion.constructor)().setFromUnitVectors(new T(0, 0, -1), dd); d.quaternion.set(q.x, q.y, q.z, q.w); }"""
INFO = "(() => { const i = __ov.world.renderer.info; return { triangles: i.render.triangles, calls: i.render.calls }; })()"
def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": str(detail)[:1500]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:1500] if detail else ""), flush=True)

def run(p):
    s = Session(p, PORT, ACC, "lod", 3840, 1200);      # two eyes side by side, 1920 x 1200 each: a 1.5 cm stopper 0.8 m away is about 20 pixels
    s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL)
    s.ctx.add_init_script("addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body.xrshot #world > :not(#worldStage), body.xrshot .mark, body.xrshot #xrCard, body.xrshot #orKitBar, body.xrshot #orKit, body.xrshot #vitalsStrip, body.xrshot #reachBar, body.xrshot .tip { visibility: hidden !important; }'; document.head.appendChild(st); });")
    s.warns = []; s.pg.on("console", lambda m: s.warns.append(m.text[:200]) if m.type == "warning" and ("GL_INVALID" in m.text or "THREE" in m.text) else None)
    s.open_case(); s.wait(1500); pg = s.pg; n = [0]
    def shot(name):
        n[0] += 1; s.ev("(v) => document.body.classList.toggle('xrshot', v)", True); s.wait(150); pg.screenshot(path=os.path.join(OUT, f"lod-{n[0]:02d}-{name}.png")); s.ev("document.body.classList.remove('xrshot')")
    def aim(at, hand="right", settle=450): s.ev(AIM, [hand, at, 0]); s.wait(settle)
    def pull(hand="right", hold=250, settle=600): s.ev(TRIG, [hand, 1]); s.wait(hold); s.ev(TRIG, [hand, 0]); s.wait(settle)
    def tri():
        best = None
        for _ in range(5): s.wait(250); v = s.ev(INFO); best = v if best is None or v["triangles"] < best["triangles"] else best      # the lowest of five frames (a frame that also drew something transient is not the scene)
        return best
    # flat page: the cart top is laid out from the Drugs sheet's thing; every syringe is the full model
    for dr in (("Propofol", "200", "mg"), ("Rocuronium", "50", "mg"), ("Fentanyl", "100", "mcg")):
        try: s.draw(*dr); s.wait(600)      # test setup: three syringes with a drawn volume (the flat Drugs tab), so the XR reading below has volumes to read
        except Exception as e: print('draw failed', dr, repr(e)[:80])
    s.ev("__ov.hands.use('cart:bench')"); s.wait(2500); fl = s.ev(K + ".lod()")
    ok("flat: no simplified syringe: %d syringes, every one the full model (%s triangles in all); the simplifier may be loaded in idle time, but nothing is drawn simplified" % (len(fl["rows"]), fl["tris"]), len(fl["rows"]) >= 8 and all(r["state"] == "hi" for r in fl["rows"]) and not fl["xr"], json.dumps({"rows": len(fl["rows"]), "tris": fl["tris"]}))
    full_each = max(r["tris"] for r in fl["rows"])
    s.ev("__ov.hands.use('cart:bench')"); s.wait(300)
    pg.locator('#caseHud [data-xr]').click(); s.wait(300); pg.locator('#xrCard [data-go]').click(); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=20000); s.wait(2500)
    aim("cart:drugs"); pull(settle=1200); b = s.ev(K + ".state().bench"); cart = b["cart"]; s.ev(HEADTO, [cart[0], cart[1] + 0.05, cart[2]]); s.wait(600)
    s.ev(K + ".lodEnable(false)"); s.wait(1500); before = tri(); lb = s.ev(K + ".lod()"); shot("cart-top-full-model-everywhere")
    s.ev(K + ".lodEnable(true)")
    for _ in range(60):
        s.wait(1000); la = s.ev(K + ".lod()")
        if la["simplifier"] and all(r["state"] == "lo" or r["tris"] < 3000 for r in la["rows"]) and sum(1 for r in la["rows"] if r["state"] == "lo") >= 1: break
    s.wait(1500); after = tri(); la = s.ev(K + ".lod()"); shot("cart-top-far-syringes-simplified")
    lo = [r for r in la["rows"] if r["state"] == "lo"]; hi = [r for r in la["rows"] if r["state"] == "hi"]
    ok("xr: with the cart top laid out the syringes are the same %d as without the simplified copies (none added, none taken away), %d of them drawn simplified (%s triangles each at most) and %d the full model" % (len(la["rows"]), len(lo), max([r["tris"] for r in lo] or [0]), len(hi)), len(la["rows"]) == len(lb["rows"]) and len(lo) >= 1 and all(r["tris"] < 0.25 * full_each for r in lo), json.dumps({"rows": len(la["rows"]), "lo": len(lo), "hi": len(hi), "full_each": full_each, "lo_each": [r["tris"] for r in lo][:6], "hi_each": [r["tris"] for r in hi][:6]}))
    ok("xr: the OR's triangle count at the same viewpoint (head not moved; renderer.info.render.triangles, both eyes): %s with the full models, %s with the simplified copies" % (before["triangles"], after["triangles"]), after["triangles"] < before["triangles"] - 0.5 * len(lo) * full_each, json.dumps({"before": before, "after": after, "saved": before["triangles"] - after["triangles"], "scene_syringe_tris": [lb["tris"], la["tris"]]}))
    # the full model within reach and in the hand: pick up the syringe nearest the eyes
    cam = s.ev("__ov.world.camera.getWorldPosition(__ov.world.camera.position.clone()).toArray()")
    near = min(((s.ev("(id) => __ov.hands.where('syr:' + id)", r["id"]), r["id"]) for r in la["rows"]), key=lambda q: sum((a - b) ** 2 for a, b in zip(q[0]["at"], cam)))
    aim(near[0]["at"]); pull(hold=250, settle=800); aim("syr:" + near[1]) if False else None
    h = s.ev("__ov.hands.held && __ov.hands.held.id"); s.wait(1500); lh = s.ev(K + ".lod()"); row = next(r for r in lh["rows"] if r["id"] == near[1])
    ok("xr: the syringe taken in the hand is the full model (%s: %s, %s triangles)" % (near[1], row["state"], row["tris"]), h == "syr:" + near[1] and row["state"] == "hi" and row["tris"] > 0.8 * full_each, json.dumps({"held": h, "row": row}))

    # ---- the stopper dots (8 Dec 2026): SimplifyModifier leaves a few vertices of the rubber stopper with a normal pointing into the part: dark dots on a dark material.
    # (1) every simplified geometry's vertex normals agree with the faces that use them; (2) with the repair switched off the same audit finds the defect (so the assertion can fail);
    # (3) in the picture, at 0.85 m from a syringe the eyes would draw simplified, the simplified stopper has no dark pixels that the full model's stopper does not have.
    au = s.ev(K + ".lodAudit()"); bad_on = sum(q["lo"]["bad"] for q in au); weak_on = sum(q["lo"]["weak"] for q in au)
    ok("xr: no simplified part has a vertex normal that points into it (%d simplified parts, %d vertices checked, %d repaired)" % (len(au), sum(q["lo"]["verts"] for q in au), sum(max(q["fixed"], 0) for q in au)), len(au) >= 3 and bad_on == 0 and weak_on == 0, json.dumps([{"hi": q["hiTris"], "lo": q["loTris"], "fixed": q["fixed"], "bad": q["lo"]["bad"], "weak": q["lo"]["weak"]} for q in au]))
    def stopper_crop(tag):
        row = next(r for r in s.ev(K + ".lod()")["rows"] if r["state"] == "lo") if tag == "lo" else None
        sid = row["id"] if row else stopper_crop.sid; stopper_crop.sid = sid
        pt = s.ev("(id) => { let o = null; __ov.world.scene.traverse((q) => { if (!o && q.isMesh && q.material && q.material.name === 'rubber_stopper') { for (let a = q; a; a = a.parent) if (a.name === 'syringe_' + id) { o = q; return; } } }); return o ? o.getWorldPosition(o.position.clone()).toArray() : null; }", sid)
        return sid, pt
    stopper_crop.sid = None
    sid, pt = stopper_crop("lo")
    if pt:
        STAND = """([p, dist]) => { const T = __ov.world.camera.position.constructor, x = __ovxr, d = __iwer; const e = new T(...x.state().eyes), at = new T(...p); const h = new T(e.x - at.x, 0, e.z - at.z); if (h.length() < 0.05) h.set(0, 0, 1); h.normalize();
          const want = at.clone().addScaledVector(h, dist); want.y = at.y + 0.1; const a = x.toDevice(e.toArray()), b = x.toDevice(want.toArray()); d.position.set(d.position.x + b[0] - a[0], d.position.y + b[1] - a[1], d.position.z + b[2] - a[2]); }"""
        PROJ = "(p) => { const c = __ov.world.renderer.xr.getCamera().cameras[0], v = new (__ov.world.camera.position.constructor)(...p).project(c); return [v.x * 0.5 + 0.5, 0.5 - v.y * 0.5, v.z]; }"
        def crop(pt):
            f = s.ev(PROJ, pt); s.ev("document.body.classList.add('xrshot')"); s.wait(250); png = pg.screenshot(); s.ev("document.body.classList.remove('xrshot')")
            im = Image.open(io.BytesIO(png)).convert("L"); w, h = im.size; cx, cy = int(f[0] * w / 2), int(f[1] * h); cx = min(max(cx, 48), w // 2 - 48); cy = min(max(cy, 48), h - 48)
            return np.asarray(im.crop((cx - 48, cy - 48, cx + 48, cy + 48)), dtype=np.float32) / 255.0
        def dark_new(a_lo, a_hi): return round(float(((a_hi - a_lo) > 0.15).mean()), 5), int(((a_lo < 0.06)).sum()), int(((a_hi < 0.06)).sum())
        shots = {}
        for mode, rep in (("repair-on", True), ("repair-off", False)):
            s.ev(K + ".lodRepair(%s)" % ("true" if rep else "false")); s.ev(K + ".lodEnable(true)")
            for _ in range(60):
                s.wait(700); la2 = s.ev(K + ".lod()")
                if any(r["state"] == "lo" for r in la2["rows"]): break
            sid, pt = stopper_crop("lo"); s.ev(STAND, [pt, 0.85]); s.ev(HEADTO, pt); s.wait(1200); pt = stopper_crop("lo")[1] or pt; st_ = next(r for r in s.ev(K + ".lod()")["rows"] if r["id"] == sid)["state"]
            shots[mode] = (crop(pt), st_); s.ev(K + ".lodEnable(false)"); s.wait(1200); shots[mode + "-hi"] = (crop(pt), "hi"); s.ev(K + ".lodEnable(true)")
        for k, (a, st_) in shots.items(): Image.fromarray((a * 255).astype("uint8")).resize((480, 480), Image.NEAREST).save(os.path.join(OUT, f"lod-stopper-{k}.png"))
        on = dark_new(shots["repair-on"][0], shots["repair-on-hi"][0]); off = dark_new(shots["repair-off"][0], shots["repair-off-hi"][0]); au_off = s.ev(K + ".lodAudit()")
        ok("xr: the simplified stopper (syringe %s, state %s, 0.85 m) has no dark pixels the full model's does not: %.3f %% of the 96 x 96 crop around the stopper is darker than the full model by more than 0.15 (pixels under 0.06: %d against %d)" % (sid, shots["repair-on"][1], 100 * on[0], on[1], on[2]), shots["repair-on"][1] == "lo" and on[0] < 0.02, json.dumps({"repair_on": on, "repair_off": off}))
        ok("xr: with the repair switched off the normal audit finds the defect, so the assertion above can fail (%d vertices of %d simplified parts point into their part)" % (sum(q["lo"]["bad"] for q in au_off), len(au_off)), sum(q["lo"]["bad"] for q in au_off) > 0, json.dumps([{"lo": q["loTris"], "bad": q["lo"]["bad"], "weak": q["lo"]["weak"]} for q in au_off]))
        s.ev(K + ".lodRepair(true)"); s.ev(K + ".lodEnable(true)"); s.wait(500)
    else: ok("xr: a simplified syringe's stopper was found", False, "no rubber_stopper mesh in any simplified syringe")
    # ---- the vials: farther than 0.75 m the glass and cap are simplified, within reach the full model (17 vials of 13,264 triangles on the cart top)
    # the vials are simplified after the syringes (one new simplified geometry per tick, syringes first), so poll until every vial far from the eyes has settled; the assertion below is unchanged
    for _ in range(60):
        vl = s.ev(K + ".vialLod()")
        if vl["n"] >= 10 and vl["lo"] == vl["n"]: break
        s.wait(1000)
    vl = s.ev(K + ".vialLod()"); ok("xr: the vials on the cart top are drawn simplified when far (%d vials: %d simplified, %d full; %s triangles in all)" % (vl["n"], vl["lo"], vl["hi"], vl["tris"]), vl["n"] >= 10 and vl["lo"] >= 1 and vl["tris"] < 0.6 * vl["n"] * 13264, json.dumps(vl))
    shot("cart-top-vials-far-simplified")

    # ---- the printed scale (8 Dec 2026): in a session the barrel's scale is a generated texture with whole-mL numbers 4.5 mm tall, correct volumes per size; the reading at the stopper is checked against the volume in the record
    st = s.ev(K + ".state()"); drawn = [r for r in st["rows"] if r["left"] > 0.05 and not r["standIn"]]; reads = []
    for r in drawn:
        rd = s.ev("(id) => " + K + ".scaleReading(id)", r["id"])
        if rd: reads.append((r, rd))
    ok("xr: each syringe with a drawn volume reads, at the stopper, its volume within one graduation on the printed scale (%d syringes: sizes %s)" % (len(reads), sorted({r["sizeMl"] for r, _ in reads})), len(reads) >= 2 and all(rd["graded"] and abs(rd["scaleMl"] - r["left"]) <= rd["minorMl"] + 1e-6 for r, rd in reads), json.dumps([{"id": r["id"], "size": r["sizeMl"], "left": r["left"], "scale": rd["scaleMl"], "grad": rd["minorMl"], "label_every": rd["labelEvery"], "digit_mm": rd["digitMm"], "ticks": rd["ticks"]} for r, rd in reads]))
    import math
    digits = [rd["digitMm"] for _, rd in reads]; fov = s.ev("(() => { const c = __ov.world.renderer.xr.getCamera().cameras[0]; if (!c) return null; const m = c.projectionMatrix.elements; return [Math.atan((1 + m[8]) / m[0]) + Math.atan((1 - m[8]) / m[0]), c.viewport.z]; })()")
    pxdeg = (fov[1] / math.degrees(fov[0])) if fov else None; need = math.degrees(2 * math.atan(min(digits) / 2000 / 0.40)) if digits else 0
    ok("xr: the printed digits are at least 12 pixels tall at 0.40 m at the working guess of 20 pixels per degree (digit %.1f mm = %.2f degrees = %.1f px; this emulator's own px/deg at the eye is %s, the device's is for its diagnostics panel to say)" % (min(digits or [0]), need, need * 20, round(pxdeg, 1) if pxdeg else "unavailable"), need * 20 >= 12, json.dumps({"digits_mm": digits}))
    if reads:
        r0, rd0 = max(reads, key=lambda q: q[0]["sizeMl"]); sid = r0["id"]
        pt = s.ev("(id) => { let o = null; __ov.world.scene.traverse((q) => { if (o || !q.isMesh || !q.material || !/^ink_scale/.test(q.material.name)) return; for (let a = q; a; a = a.parent) { if (a.visible === false) return; if (a.name === 'syringe_' + id) { o = q; return; } } }); if (!o) return null; o.geometry.computeBoundingBox(); return o.localToWorld(o.geometry.boundingBox.getCenter(o.position.clone())).toArray(); }", sid)
        if pt:
            s.ev("([p, d]) => { const T = __ov.world.camera.position.constructor, x = __ovxr, dv = __iwer; const e = new T(...x.state().eyes), at = new T(...p), want = at.clone().add(new T(0, d * 0.9, d * 0.44)), a = x.toDevice(e.toArray()), b = x.toDevice(want.toArray()); dv.position.set(dv.position.x + b[0] - a[0], dv.position.y + b[1] - a[1], dv.position.z + b[2] - a[2]); }", [pt, 0.40]); s.ev(HEADTO, pt); s.wait(1500)
            f = s.ev("(p) => { const c = __ov.world.renderer.xr.getCamera().cameras[0], v = new (__ov.world.camera.position.constructor)(...p).project(c); return [v.x * 0.5 + 0.5, 0.5 - v.y * 0.5]; }", pt)
            s.ev("document.body.classList.add('xrshot')"); s.wait(300); png = pg.screenshot(); s.ev("document.body.classList.remove('xrshot')")
            im = Image.open(io.BytesIO(png)).convert("RGB"); w, h = im.size; cx, cy = int(f[0] * w / 2), int(f[1] * h); cx = min(max(cx, 360), w // 2 - 360); cy = min(max(cy, 200), h - 200); im.crop((cx - 360, cy - 200, cx + 360, cy + 200)).save(os.path.join(OUT, "lod-syringe-0.40m-graduations.png"))
            ok("xr: a close-up at 0.40 m frames syringe %s (%s mL, %.1f mL drawn) and is saved as lod-syringe-0.40m-graduations.png" % (sid, r0["sizeMl"], r0["left"]), True, "look at the picture: numbers and the stopper")
    # the same cart top with the head brought to 0.35 m: the vials within reach are the full model again (picture; the state is read, not asserted twice)
    s.ev(HEADTO, [cart[0], cart[1] + 0.05, cart[2]])
    s.ev("([p, d]) => { const T = __ov.world.camera.position.constructor, x = __ovxr, dv = __iwer; const e = new T(...x.state().eyes), want = new T(...p).add(new T(0, d * 0.7, d * 0.7)), a = x.toDevice(e.toArray()), b = x.toDevice(want.toArray()); dv.position.set(dv.position.x + b[0] - a[0], dv.position.y + b[1] - a[1], dv.position.z + b[2] - a[2]); }", [cart, 0.35])
    s.ev(HEADTO, [cart[0], cart[1] + 0.05, cart[2]])
    for _ in range(20):
        s.wait(500); vn = s.ev(K + ".vialLod()")
        if vn["hi"] >= 1: break
    shot("cart-top-vials-near-full"); print("INFO vials with the head at 0.35 m: %s" % json.dumps(vn), flush=True)
    # where the triangles are, at this viewpoint (the machine and the rest: reported, not changed)
    top = s.ev("""(() => { const sc = __ov.world.scene, out = [], seen = new Set(); const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
      const vis = (o) => { for (let q = o; q; q = q.parent) if (q.visible === false) return false; return true; };
      sc.children.forEach((c) => { let t = 0, m = 0, culled = 0, mats = new Set(); c.traverse((o) => { if (o.isMesh && vis(o)) { t += tri(o.geometry) * (o.isInstancedMesh ? o.count : 1); m++; if (o.frustumCulled) culled++; mats.add(Array.isArray(o.material) ? o.material.map((q) => q.uuid).join() : o.material.uuid); } }); if (t > 5000) out.push({ name: c.name || c.type, tris: Math.round(t), meshes: m, frustumCulled: culled, materials: mats.size }); });
      out.sort((a, b) => b.tris - a.tris); return out.slice(0, 10); })()""")
    print("TRIANGLES BY TOP-LEVEL OBJECT (visible meshes):", json.dumps(top), flush=True)
    errs = [e for e in s.errs]
    ok("no page errors and no graphics errors (any 401 or 403 counts)", not errs and not s.warns, json.dumps((errs + s.warns)[:4]))
    json.dump({"flat": fl, "before": before, "after": after, "top": top, "lod_before": lb, "lod_after": la}, open(os.path.join(OUT, "xr_lod.json"), "w"), indent=1)
    s.b.close()

with sync_playwright() as p:
    try: run(p)
    except Exception as e:
        import traceback; traceback.print_exc(); ok("the run completed", False, repr(e)[:400])
good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "xr_lod_check.json"), "w"), indent=1)
print(f"xr_lod_check: {good} of {len(R)} pass (EMULATED headset: IWER; no XR device)"); sys.exit(0 if good == len(R) else 1)
