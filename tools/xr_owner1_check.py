"""xr_owner1_check.py: what the owner's first run in the glasses (11 Dec 2026, staging 0f577e5, log BKR-114) showed to be wrong, checked in an EMULATED headset
(IWER 2.9.2, as tools/xr_check.py). NOT A DEVICE: nothing here says what the XREAL glasses do.

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_owner1_check.py OUT ACCOUNT.json PORT

  A  the floor: a device that reports the eyes 2.1 m up (the owner's hands were logged at 1.5 to 2.0 m) is put at standing height; Lower me / Raise me / Set floor; the setting is saved
  B  the drugs: the drug cart's top is laid out by itself in a headset, with a sign; the airway and emergency carts say where the drugs are instead of opening a sheet nobody can see
  C  putting down: a pinch on nothing puts back what the ray took; a pinch near a ringed place puts it there
  D  the reservoir bag stays on the machine with the mask on the face (it was fixed in front of the eyes)
  E  a press on the patient monitor takes a blood pressure
  F  through the launch screen: the pool's mirror is not drawn in the operating room"""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session, WORLD
from auth_setup import ensure_account

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8304"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 2.1, 0); d.primaryInputMode = 'hand'; window.__iwer = d; window.__ovXrFree = true; })();"
X = "__ovxr"
AIM = """async ([hand, at]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer; const to = new T.Vector3(...at);
  const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize(); const r = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0));
  const from = cam.position.clone().addScaledVector(r, hand === 'left' ? -0.2 : 0.2).addScaledVector(f, 0.22); from.y -= 0.32;
  const qw = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(from, to, new T.Vector3(0, 1, 0)));
  const qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qw), pd = x.toDevice(from.toArray()), hd = x.deviceHead(); pd[0] += d.position.x - hd[0]; pd[1] += d.position.y - hd[1]; pd[2] += d.position.z - hd[2];
  const c = d.hands[hand]; c.position.set(pd[0], pd[1], pd[2]); c.quaternion.set(qd.x, qd.y, qd.z, qd.w); return true; }"""
PINCH = "([hand, v]) => { __iwer.hands[hand].updatePinchValue(v); }"
HEAD_TO = "([x, z]) => { const d = __iwer, x0 = __ovxr, e = x0.state().eyes, a = x0.toDevice([e[0], 0, e[2]]), b = x0.toDevice([x, 0, z]); d.position.x += b[0] - a[0]; d.position.z += b[2] - a[2]; }"
HELD = "__ov.hands.held ? __ov.hands.held.id : null"
def ok(name, cond, detail=""): R.append(bool(cond)); print(("ok   " if cond else "FAIL ") + name + (("  " + str(detail)) if detail else ""), flush=True)

with sync_playwright() as p:
    s = Session(p, PORT, ACC, "owner1", 1280, 720, scale=2); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL); pg = s.pg
    s.open_case(); st = lambda: s.ev(X + ".state()"); shot = lambda n: pg.screenshot(path=os.path.join(OUT, n + ".png"))
    s.ev("localStorage.removeItem('overlord.xr.prefs.v1')"); eye = s.ev("__ov.world.eyeHeight")
    def enter(): s.ev("(async () => __ovxr.enter('immersive-vr'))()"); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=30000); s.wait(1500); [s.ev(PINCH, [h, 0]) for h in ("left", "right")]
    def click(hand, at, wait=700): s.ev(AIM, [hand, at]); s.wait(350); s.ev(PINCH, [hand, 1]); s.wait(250); s.ev(PINCH, [hand, 0]); s.wait(wait)
    enter()
    # ---- A the floor
    f = s.ev(X + ".floor()"); e = st()["eyes"]
    ok("A: a device that reports the eyes at 2.10 m is not believed: you are put at standing eye height, and the panel says so", f["why"] == "assumed" and abs(f["deviceEyeM"] - 2.1) < 0.01 and abs(e[1] - eye) < 0.01 and "standing" in s.ev(X + ".notice"), json.dumps({"floor": f, "eyesY": e[1], "standing": eye}))
    rows = st()["panel"]["rows"]; ok("A: the case panel has Set floor, Lower me and Raise me", all(k in rows for k in ("floor:set", "floor:down", "floor:up")), json.dumps([r for r in rows if r.startswith("floor")]))
    s.ev(X + ".nudgeFloor(-0.025)"); s.wait(300); e2 = st()["eyes"]; ok("A: Lower me lowers your eyes 2.5 cm", abs((e[1] - e2[1]) - 0.025) < 0.002, f"{e[1]:.3f} -> {e2[1]:.3f}")
    s.ev("(() => { __iwer.position.y -= 0.3; })()"); s.wait(400); low = st()["eyes"][1]; s.ev(X + ".setFloor()"); s.wait(400); e3 = st()["eyes"]; saved = s.ev("JSON.parse(localStorage.getItem('overlord.xr.prefs.v1')).floorLift")
    ok("A: Set floor puts your eyes at standing height wherever the device has them (here 30 cm lower), and saves the correction", abs(low - (e2[1] - 0.3)) < 0.01 and abs(e3[1] - eye) < 0.01 and abs(saved - (eye - 1.8)) < 0.01, json.dumps({"before": low, "after": e3[1], "savedLift": saved}))
    s.ev(X + ".leave()"); pg.wait_for_function("!" + X + ".presenting", timeout=15000); s.wait(600); enter(); f2 = s.ev(X + ".floor()")
    ok("A: the next session uses the saved correction", f2["why"] == "saved" and abs(f2["liftM"] - saved) < 1e-6 and abs(st()["eyes"][1] - eye) < 0.01, json.dumps(f2))
    # ---- B the drugs
    pg.wait_for_function("__ov.periop.kits.find((k) => k.name === 'drugs').bench.opened", timeout=8000); s.wait(1200); b = s.ev("__ov.periop.kits.find((k) => k.name === 'drugs').bench.state()")
    sign = s.ev("(() => { const o = __ov.world.scene.getObjectByName('drug_cart_sign'); return o ? { vis: o.visible, y: +o.getWorldPosition(o.position.clone()).y.toFixed(3) } : null; })()")
    ok("B: in a headset the drug cart's top is laid out by itself (vials, empty syringes, labels), with a sign over it", b["open"] and len(b["vials"]) >= 10 and sign and sign["vis"] and 1.1 < sign["y"] < 1.5, json.dumps({"vials": len(b["vials"]), "cart": b["cart"], "sign": sign}))
    for cart in ("cart:emergency", "cart:airway"):
        s.ev("(id) => { __ov.hands.use(id); }", cart); s.wait(500)
        ok(f"B: {cart} in a headset opens no flat sheet and says where the drugs are", s.ev("document.getElementById('orKit').hidden") and "small cart to the right of the anesthesia machine" in s.ev(X + ".notice"), s.ev(X + ".notice"))
    s.ev(HEAD_TO, [b["cart"][0] + 0.0, b["cart"][2] + 0.0]); s.wait(300); mk = next(m for m in st()["markers"] if m["k"] == "worktop"); s.ev(HEAD_TO, mk["at"]); s.wait(900); s.ev(AIM, ["right", b["cart"]]); s.wait(500); shot("01-drug-cart-from-the-machine")
    # ---- C putting down
    pt = next(m for m in st()["markers"] if m["k"] == "patient"); s.ev(HEAD_TO, pt["at"]); s.wait(900)
    s.ev("(() => { const b = document.querySelector('[data-start=\"list\"]'); if (b) b.click(); })()"); s.wait(1500)
    w = s.ev("__ov.hands.where('air:mask')"); click("right", w["at"]); h1 = s.ev(HELD)
    ok("C: a pinch with the ray on the mask takes it", h1 == "air:mask", json.dumps({"held": h1, "mask": w}))
    up = [w["at"][0], w["at"][1] + 1.6, w["at"][2]]; click("right", up, 900); h2 = s.ev(HELD); back = s.ev("__ov.hands.where('air:mask').at")
    ok("C: a pinch on nothing puts it back where it lives (it used to stay in the hand and say 'tap one of the rings')", h2 is None and math.dist(back, w["at"]) < 0.03 and "Put back" in s.ev(X + ".notice"), json.dumps({"held": h2, "moved": round(math.dist(back, w["at"]), 3), "notice": s.ev(X + ".notice")}))
    click("right", w["at"]); face = s.ev("__ov.hands.where('air:mask@face')"); near = [face["at"][0] + 0.07, face["at"][1] + 0.03, face["at"][2]]; click("right", near, 1200); A = s.ev("__ov.periop.kits.find((k) => k.name === 'orAirway').state()")
    ok("C: holding it, a pinch whose ray passes 7 cm from the ringed place on the face puts the mask on the face", s.ev(HELD) is None and A["onFace"], json.dumps({"held": s.ev(HELD), "onFace": A["onFace"]}))
    # ---- D the bag
    d = math.dist(st()["eyes"], face["at"]); ok("D: with the mask on and your head within a metre of the face, the reservoir bag is not fixed in front of your eyes: it hangs at the head of the bed (since the second run; on the machine's arm it was 1.4 m from the face)", d < 1.05 and A.get("bagAtHead") and not A["bagInHand"], json.dumps({"headToFaceM": round(d, 2), "bagAtHead": A.get("bagAtHead"), "bagInHand": A["bagInHand"]}))
    # ---- E blood pressure
    s.ev("__ov.hands.use('bigscreen:monitor@or')"); s.wait(400); n0 = s.ev(X + ".notice"); ok("E: a press on the patient monitor before the cuff is on says the cuff is not on (and opens no flat screen)", "cuff is not on" in n0, n0)
    s.ev("__ov.periop.case.act('nibp')"); s.wait(2500); t0 = s.ev("__ov.periop.case.nibp.t"); s.ev("__ov.hands.use('bigscreen:monitor@or')"); pg.wait_for_function("/Blood pressure \\d+\\/\\d+/.test(" + X + ".notice || '')", timeout=30000); n1 = s.ev(X + ".notice"); nb = s.ev("__ov.periop.case.nibp")      # since the second run the reading comes at the end of a cuff cycle (18 s), not at once
    ok("E: with the cuff on, a press on the monitor takes a blood pressure: after the cuff's cycle, a new reading in the case's record, read out on the panel", nb["t"] > t0 and f"{nb['sbp']}/{nb['dbp']}" in n1, json.dumps({"t": [t0, nb["t"]], "notice": n1}))
    s.ev(AIM, ["right", s.ev("__ov.hands.where('bigscreen:monitor@or').at")]); s.wait(500); tip = s.ev("__ov.hands.tip()"); ok("E: pointing at the monitor says what a pinch will do", tip and tip["verb"] == "Take a blood pressure now", json.dumps(tip))
    shot("02-head-of-bed-mask-on"); s.b.close()
    # ---- F through the launch screen
    s = Session(p, PORT, ACC, "owner1b", 1280, 720, scale=2); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL.replace("2.1", "1.6")); pg = s.pg
    ensure_account(s.base.split("/world/")[0], ACC); pg.goto(s.base + "blank.html")
    pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const m = await import('/world/js/save.js'); localStorage.removeItem(m.key()); const st = m.load(); st.character = { name: 'Tester', person: 'scrubs', colour: 'teal' }; m.save(st); localStorage.setItem('overlord_world_mute', '1'); localStorage.removeItem('overlord.xr.prefs.v1'); }""", [ACC["username"], ACC["password"]])
    pg.goto(s.base + "?xrapp=1"); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_function("window.__ovxr && __ovxr.support.checked", timeout=20000); s.wait(800)
    pg.click('#xrLaunch [data-go="vr"]'); pg.wait_for_function("__ovxr.presenting && __ovxr.state().placed && __ovxr.state().frames > 5", timeout=30000); r0 = s.ev("__ov.world.P.room")
    pg.wait_for_function("!!__ov.periop.case && !document.getElementById('wipe').className && __ovxr.state().inCase", timeout=60000); s.wait(6500)
    refl = s.ev("(() => { let n = 0, vis = 0; __ov.world.scene.traverse((o) => { if (o.isReflector) { n++; if (o.visible) vis++; } }); return { n, vis, room: __ov.world.P.room, perf: __ovxr.perf() }; })()")
    ok("F: entered from the launch screen (the session begins at the entrance), the pool's mirror is not drawn once you are in the operating room", refl["room"] == "or" and refl["vis"] == 0 and (refl["n"] == 0 or refl["perf"]["reflectorsHidden"] == refl["n"]), json.dumps({"startedIn": r0, "room": refl["room"], "mirrors": refl["n"], "drawn": refl["vis"], "why": refl["perf"]["hiddenReason"], "texFreed": refl["perf"]["texFreed"]}))
    f = s.ev(X + ".floor()"); ok("F: a device whose floor gives a standing eye height (1.60 m) is believed as it is", f["why"] == "device" and f["liftM"] == 0, json.dumps(f))
    ok("F: the drug cart is laid out here too", s.ev("__ov.periop.kits.find((k) => k.name === 'drugs').bench.opened"))
    shot("03-operating-room-from-launch"); s.b.close()
print(f"\n{sum(R)}/{len(R)} passed"); sys.exit(0 if all(R) else 1)
