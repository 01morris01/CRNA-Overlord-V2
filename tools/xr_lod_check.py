"""xr_lod_check.py: the syringes' level of detail in an EMULATED headset (IWER 2.9.2, as tools/xr_check.py), and the triangle count of the OR at one viewpoint with and without it.

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_lod_check.py OUT ACCOUNT.json PORT

What it asks: on the flat page every syringe is the full model; in the headset, with the drug cart top laid out, the syringes farther than 0.75 m from the eyes are drawn with a simplified
copy and the one in the hand (or within 0.6 m) with the full model; nothing on the cart is added or removed; the OR's triangle count at the SAME viewpoint (the head is not moved) is read
from the renderer's own counter (renderer.info.render.triangles: with two eyes the counter adds both) with the simplified copies switched off and on. NOT A DEVICE: nothing here says
how many frames a second the XREAL AURA (or any headset) would give."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8311"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; })();"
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
    s = Session(p, PORT, ACC, "lod", 1280, 720); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL)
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
    s.ev("__ov.hands.use('cart:bench')"); s.wait(2500); fl = s.ev(K + ".lod()")
    ok("flat: no simplified syringe: %d syringes, every one the full model (%s triangles in all), no simplifier loaded" % (len(fl["rows"]), fl["tris"]), len(fl["rows"]) >= 8 and all(r["state"] == "hi" for r in fl["rows"]) and not fl["simplifier"] and not fl["xr"], json.dumps({"rows": len(fl["rows"]), "tris": fl["tris"]}))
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
    # where the triangles are, at this viewpoint (the machine and the rest: reported, not changed)
    top = s.ev("""(() => { const sc = __ov.world.scene, out = [], seen = new Set(); const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
      const vis = (o) => { for (let q = o; q; q = q.parent) if (q.visible === false) return false; return true; };
      sc.children.forEach((c) => { let t = 0, m = 0, culled = 0, mats = new Set(); c.traverse((o) => { if (o.isMesh && vis(o)) { t += tri(o.geometry) * (o.isInstancedMesh ? o.count : 1); m++; if (o.frustumCulled) culled++; mats.add(Array.isArray(o.material) ? o.material.map((q) => q.uuid).join() : o.material.uuid); } }); if (t > 5000) out.push({ name: c.name || c.type, tris: Math.round(t), meshes: m, frustumCulled: culled, materials: mats.size }); });
      out.sort((a, b) => b.tris - a.tris); return out.slice(0, 10); })()""")
    print("TRIANGLES BY TOP-LEVEL OBJECT (visible meshes):", json.dumps(top), flush=True)
    errs = [e for e in s.errs if "401" not in e]
    ok("no page errors and no graphics errors (the one 401 line of a fresh data folder is not counted)", not errs and not s.warns, json.dumps((errs + s.warns)[:4]))
    json.dump({"flat": fl, "before": before, "after": after, "top": top, "lod_before": lb, "lod_after": la}, open(os.path.join(OUT, "xr_lod.json"), "w"), indent=1)
    s.b.close()

with sync_playwright() as p:
    try: run(p)
    except Exception as e:
        import traceback; traceback.print_exc(); ok("the run completed", False, repr(e)[:400])
good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "xr_lod_check.json"), "w"), indent=1)
print(f"xr_lod_check: {good} of {len(R)} pass (EMULATED headset: IWER; no XR device)"); sys.exit(0 if good == len(R) else 1)
