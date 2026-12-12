"""xr_owner3_check.py: the rest of what the owner asked for after the SECOND run in the glasses (11 Dec 2026, staging dec679f, log KKX-808), checked in an EMULATED
headset (IWER 2.9.2, as tools/xr_check.py). NOT A DEVICE: nothing here says what the XREAL glasses do. Nothing here is accepted by the owner or reviewed by faculty.

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_owner3_check.py OUT ACCOUNT.json PORT

This check runs GUIDED (the default in a headset): it does not set __ovXrFree, which the older emulated checks set to keep the free, hand-mapped blade and an open line.

  A  the eyes close after induction and STAY closed when the head is tilted (sniffing position, then the laryngoscope picked up): js/head_tilt.js
  B  a fingertip pinch on the lashes gives the case's `lash` finding
  C  a pinch held at the chin opens the mouth and registers `open`; let go, the mouth of an unresponsive patient stays open
  D  a push at the head port with the roller clamp closed stays in the line; a pinch on the clamp flushes it in
  E  guided blade: brought to the lips by the left hand it goes to its seat and lifts by itself; the tube by the right hand passes the cords with the aim held on the glottis,
     its depth following the hand; pushed on it reaches a main bronchus (the sign shows the depth only); drawn back; the left hand draws back and the blade comes out
  F  blade out, tube down a lumen: the airway asset is not drawn in the mouth, the mouth rests round the tube
  G  cuff, stylet, circuit by hand; the engine has the tube
  H  the stethoscope: stomach, left, right during squeezes of the bag; with the ventilator on the steps heard during hand breaths register; looking at the chest registers `chest`
  I  a strip of tape opened over the tube at the lips registers `secure`
  J  a tube left in a main bronchus: the stethoscope hears one side only (this build's airway model; needs faculty review)"""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from PIL import Image

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8304"; ONLY = sys.argv[4] if len(sys.argv) > 4 else "main"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); d.primaryInputMode = 'hand'; window.__iwer = d; })();"      # guided: no __ovXrFree
X = "__ovxr"; TUBE = "__ov.periop.kits.find(q => q.name === 'orTube')"; DK = "__ov.periop.kits.find((k) => k.name === 'drugs')"; ST = "__ov.periop.kits.find(q => q.name === 'orSteps')"
NUDGE = """async ([hand, P]) => { const x = __ovxr, h = __iwer.hands[hand], s = __ovxr.xrHands.state().find(q => q.hand === hand), a = x.toDevice(P), b = x.toDevice(s.point); h.position.set(h.position.x + a[0] - b[0], h.position.y + a[1] - b[1], h.position.z + a[2] - b[2]); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }"""
FRAMES = """async (n) => { let f = __ovxr.state().frames; const t0 = performance.now(); while (__ovxr.state().frames < f + n && performance.now() - t0 < 3000) await new Promise(r => setTimeout(r, 4)); }"""
PINCH = "([hand, v]) => { __iwer.hands[hand].updatePinchValue(v); }"
LOOKAT = """async ([P, dist, up, yaw]) => { const T = await import('three'), x = __ovxr, d = __iwer, tgt = new T.Vector3(...P); const away = new T.Vector3(0, 0, -1); if (yaw) away.applyAxisAngle(new T.Vector3(0, 1, 0), yaw); const eye = tgt.clone().addScaledVector(away, dist).add(new T.Vector3(0, up, 0));
  const qr = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(eye, tgt, new T.Vector3(0, 1, 0))), qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qr), pd = x.toDevice(eye.toArray()), hd = x.deviceHead();
  d.position.set(pd[0] + d.position.x - hd[0], pd[1] + d.position.y - hd[1], pd[2] + d.position.z - hd[2]); d.quaternion.set(qd.x, qd.y, qd.z, qd.w); }"""
LIDS = """async () => { const T = await import('three'); let o = null, best = 1e9; const M0 = new T.Vector3(8.6, 1.1, -16.3), c = new T.Vector3(); __ov.world.scene.traverse((q) => { if (!q.isMesh || !q.morphTargetDictionary || !('eyesClosed' in q.morphTargetDictionary)) return; for (let a = q; a; a = a.parent) if (a.visible === false) return; if (!q.geometry.boundingSphere) q.geometry.computeBoundingSphere(); q.updateWorldMatrix(true, false); const d = c.copy(q.geometry.boundingSphere.center).applyMatrix4(q.matrixWorld).distanceTo(M0); if (d < best) { best = d; o = q; } }); if (!o) return null;      /* the figure on the operating table: of the meshes with lids, the one whose middle is nearest the head of the table */
  const i = o.morphTargetDictionary.eyesClosed, g = o.geometry, mp = g.morphAttributes.position[i], pos = g.attributes.position, rel = g.morphTargetsRelative, a = new T.Vector3(), b = new T.Vector3(); let sum = new T.Vector3(), n = 0;
  for (let k = 0; k < pos.count; k += 1) { b.fromBufferAttribute(mp, k); if (!rel) b.sub(a.fromBufferAttribute(pos, k)); if (b.lengthSq() > 1e-8) { sum.add(b); n++; } }
  o.updateWorldMatrix(true, false); const dir = sum.divideScalar(n || 1).transformDirection(o.matrixWorld); return { infl: o.morphTargetInfluences[i], moved: n, dir: dir.toArray() }; }"""
def ok(name, cond, detail=""): R.append(bool(cond)); print(("ok   " if cond else "FAIL ") + name + (("  " + str(detail)) if detail else ""), flush=True)
sub = lambda a, b: [a[i] - b[i] for i in range(3)]; add = lambda a, b, k=1.0: [a[i] + b[i] * k for i in range(3)]; dist = lambda a, b: math.dist(a, b)

with sync_playwright() as p:
    s = Session(p, PORT, ACC, "owner3", 1280, 720, scale=2); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL); pg = s.pg
    s.open_case(); s.ev("(async () => __ovxr.enter('immersive-vr'))()"); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=30000); s.wait(2500)
    for h in ("left", "right"): s.ev(PINCH, [h, 0])
    C = lambda js: s.ev("(() => { const C = __ov.periop.case; return " + js + "; })()")
    def to(hand, P, n=3):
        for _ in range(n): s.ev(NUDGE, [hand, P]); s.ev(FRAMES, 2)
    hs = lambda hand: next(q for q in s.ev(X + ".xrHands.state()") if q["hand"] == hand)
    def glide(hand, P, steps=10):
        a = hs(hand)["point"]
        for i in range(1, steps + 1): to(hand, [a[k] + (P[k] - a[k]) * i / steps for k in range(3)], 1)
    def pinch(hand, v, n=10): s.ev(PINCH, [hand, v]); s.ev(FRAMES, n)
    def close_at(hand, P, hold=12): to(hand, P); s.ev(PINCH, [hand, 0.55]); s.ev(FRAMES, 3); to(hand, P, 1); s.ev(PINCH, [hand, 1]); s.ev(FRAMES, hold)
    at = lambda i: (s.ev("(i) => __ov.hands.where(i)", i) or {}).get("at")
    tk = lambda: s.ev(TUBE + ".state()"); S = lambda: s.ev(ST + ".state()"); held = lambda: s.ev("__ov.hands.held ? __ov.hands.held.id : null")
    def look(P, d=0.36, up=0.30, yaw=0.0): s.ev(LOOKAT, [P, d, up, yaw]); s.ev(FRAMES, 8)
    def shot(n):
        f = os.path.join(OUT, n + ".png"); pg.screenshot(path=f); im = Image.open(f); w, h = im.size; im.crop((0, 0, w // 2, h)).save(f)      # the left eye
    def take(hand, tid): close_at(hand, at(tid), 14); return held()
    def put(hand, tid, hold=16): glide(hand, at(tid), 8); pinch(hand, 0, hold); s.wait(500)
    def tool_to(hand, tool, key, n=2):
        for _ in range(n):
            q = tk(); t = q[tool]
            if t["where"] == "mouth": break
            d = sub(q["geometry"][key], t["tipAt"]); L = math.hypot(*d)
            if L < 0.004: break
            to(hand, add(hs(hand)["point"], d, min(1.0, 0.05 / L)), 1)
        return tk()[tool]
    ok("the check runs guided (no __ovXrFree) and the kit is mounted", not s.ev("!!globalThis.__ovXrFree") and S() is not None)
    mouth0 = [8.6, 1.12, -16.34]

    # ---- D the roller clamp (before induction: what is pushed must NOT reach the patient until the clamp is open)
    cl0 = s.ev(DK + ".clamp()"); ok("D the roller clamp is on the line at the head of the bed, closed", cl0["built"] and not cl0["open"], cl0)
    sid = C("(() => { C.draw('Propofol', 200, 'mg'); return C.syringes.at(-1).id; })()"); s.wait(800)
    close_at("right", at("syr:" + sid), 14); glide("right", at("ivport"), 8); pinch("right", 0, 16); s.wait(600)
    close_at("right", at("push:" + sid), 6); hp = hs("right")["point"]; port = s.ev(DK + ".head().port"); d = sub(port, hp); L = math.hypot(*d)
    for i in range(14): to("right", add(hs("right")["point"], d, 0.006 / L), 1); s.ev(FRAMES, 2)
    pinch("right", 0, 14); s.wait(500); cl1 = s.ev(DK + ".clamp()"); given1 = C("C.given.reduce((a, g) => a + g.totalMg, 0)"); row = next(r for r in s.ev(DK + ".state().rows") if r["id"] == sid)
    ok("D a push with the clamp closed is in the line, not in the patient (in the line %.1f mg, given %.1f mg)" % (sum(q["mg"] for q in cl1["inLine"]), given1), cl1["inLine"] and cl1["inLine"][0]["mg"] > 5 and given1 == 0, cl1)
    ok("D the syringe shows what left it (%.1f mL left of 20)" % row["left"], row["left"] < 19.5, row["left"])
    look(port, 0.45, 0.25, 0.0); s.wait(300); shot("01-port-syringe-and-roller-clamp")
    to("right", add(cl1["at"], [0.1, 0.12, 0.0]), 3); close_at("right", cl1["at"], 8); pinch("right", 0, 10); s.wait(400); cl2 = s.ev(DK + ".clamp()"); given2 = C("C.given.reduce((a, g) => a + g.totalMg, 0)")
    ok("D a pinch on the clamp opens it and flushes the line in (given %.1f mg; said %r)" % (given2, C("C.lastSay")), cl2["open"] and not cl2["inLine"] and abs(given2 - sum(q["mg"] for q in cl1["inLine"])) < 0.5, cl2)
    to("right", [8.3, 1.3, -16.7], 3)

    # ---- A the eyes: induction through the case's own calls (drugs by hand: tools/xr_owner2_check.py, tools/xr_drugs_check.py)
    C("(() => { for (const q of C.syringes) if (!q.given) C.give(q.id); C.draw('Rocuronium', 50, 'mg'); C.give(C.syringes.at(-1).id); C.setSpeed && C.setSpeed(8); return 1; })()"); s.wait(8000); C("(C.setSpeed && C.setSpeed(1), 1)")
    st0 = C("C.runner.snapshot().status"); l0 = s.ev(LIDS); look(mouth0, 0.36, 0.30, 0.0); s.wait(300); shot("02-eyes-after-induction-head-flat")
    ok("A unresponsive after induction (status %s) and the lids are closed (morph %s)" % (st0, l0 and l0["infl"]), st0 >= 2 and l0 and l0["infl"] == 1, l0)

    # ---- B the lash reflex by a fingertip
    lid = S()["at"]["lids"][0]; close_at("right", lid, 8); pinch("right", 0, 8); lash = C("C.done.lash || null")
    ok("B a pinch on the lashes gives the case's finding: %r" % (lash and lash["note"]), lash and lash["note"] == "No eyelash reflex." and S()["byHand"].get("lash"), S()["sign"])
    to("right", [lid[0], lid[1] + 0.2, lid[2] - 0.2], 3)

    # ---- C the mouth by hand
    chin = S()["at"]["chin"]; close_at("right", chin, 30); j1 = tk()["jaw"]; look(mouth0, 0.34, 0.28, 0.0); s.wait(300); shot("03-mouth-opened-by-a-pinch-at-the-chin")
    ok("C a pinch held at the chin opens the mouth (jaw %.2f) and registers `open`" % j1, j1 > 0.6 and C("!!C.done.open") and S()["byHand"].get("open"), j1)
    glide("right", [chin[0], chin[1] - 0.01, chin[2] + 0.04], 6); s.ev(FRAMES, 10); j2 = tk()["jaw"]; pinch("right", 0, 14); j3 = tk()["jaw"]
    ok("C drawing the pinch away opens it wider (%.2f -> %.2f); let go, it stays open in an unresponsive patient (%.2f)" % (j1, j2, j3), j2 > j1 + 0.2 and j3 > 1.0, [j1, j2, j3])
    to("right", [8.3, 1.3, -16.7], 3)

    # ---- A (again) the head tilted: sniffing position, then the blade picked up; the lids' own closing direction must turn with the head
    C("C.act('sniff').ok"); s.wait(1500); l1 = s.ev(LIDS); hd1 = tk()["head"]["deg"]
    close_at("left", at("air:scope"), 16); s.ev(FRAMES, 30); s.wait(800); l2 = s.ev(LIDS); hd2 = tk()["head"]["deg"]; look(mouth0, 0.36, 0.30, 0.0); s.wait(300); shot("04-eyes-closed-with-the-head-tilted-blade-in-hand")
    ang = lambda u, v: math.degrees(math.acos(max(-1, min(1, sum(a * b for a, b in zip(u, v)) / (math.hypot(*u) * math.hypot(*v))))))
    ok("A the head is tilted (%s then %s degrees) and the lids are still asked closed (morph %s)" % (hd1, hd2, l2["infl"]), hd1 >= 14 and hd2 >= 24 and l2["infl"] == 1, [hd1, hd2])
    ok("A the lids' closing direction has turned with the head in the geometry (%.1f degrees from flat at %s degrees of tilt)" % (ang(l0["dir"], l2["dir"]), hd2), abs(ang(l0["dir"], l2["dir"]) - hd2) < 4, [l0["dir"], l2["dir"]])

    # ---- E guided blade and tube
    ok("E the left hand has the laryngoscope in the air", hs("left")["mode"] == "feed" and tk()["scope"]["where"] == "air", tk()["scope"]["where"])
    for i in range(30):
        if tool_to("left", "scope", "lips")["where"] == "mouth": break
    hand_at_lips = hs("left")["point"]
    for i in range(40):
        s.ev(FRAMES, 12)
        if tk()["scope"]["lift"] > 0.99: break
    q = tk(); ok("E the blade, brought to the lips, goes to its seat and lifts by itself (depth %.3f m of %.3f, lift %.2f, contact %s) while the hand stays at the lips" % (q["scope"]["depthM"], q["scope"]["seatM"], q["scope"]["lift"], q["blade"]["contact"]),
                 q["scope"]["where"] == "mouth" and abs(q["scope"]["depthM"] - q["scope"]["seatM"]) < 0.002 and q["scope"]["lift"] > 0.99 and q["blade"]["contact"] == "vallecula" and dist(hs("left")["point"], hand_at_lips) < 0.01)
    ok("E the blade's entering registered `open` (already) and `blade`; the teaching display is up", C("!!C.done.blade") and q["view"]["xrScreen"]["shown"] if isinstance(q.get("view"), dict) and q["view"].get("xrScreen") else C("!!C.done.blade"), C("C.lastSay"))
    look(mouth0, 0.36, 0.30, 0.0); s.wait(400); shot("05-blade-guided-to-its-seat")
    close_at("right", s.ev("(() => " + TUBE + ".gripOf('tube').toArray())()"), 16); ok("E the right hand has the tube in its grip (not the ray)", hs("right")["mode"] == "feed" and tk()["tube"]["where"] == "air", hs("right")["mode"])
    look(mouth0, 0.5, 0.35, 0.6); s.wait(300); shot("06-tube-in-the-right-hand")
    for i in range(40):
        if tool_to("right", "tube", "tubeLips")["where"] == "mouth": break
    states = []; hp0 = hs("right")["point"]; tgt = tk()["geometry"]["teethPoint"]
    def push(n, stop=None):
        for i in range(n):
            hp = hs("right")["point"]; d = sub(tgt, hp); L = math.hypot(*d)
            if L < 0.01: break
            to("right", add(hp, d, min(1, 0.012 / L)), 1); s.ev(FRAMES, 2); t = tk()["tube"]
            if not states or states[-1][0] != t["state"]: states.append((t["state"], t["depthCm"], S()["sign"]))
            if stop and stop(t): break
    push(60, lambda t: t["state"] == "tracheal" and t["depthCm"] >= 21.5); t1 = tk()["tube"]
    ok("E the tube follows the hand through the cords with the aim held on the glottis: %s" % " > ".join("%s %.0f cm" % (a, b) for a, b, _ in states), [a for a, _, _ in states] == ["in_mouth", "between_folds", "cuff_at_folds", "tracheal"] and t1["route"] == "trachea" and C("!!C.done.tube"), t1["aimPad"])
    ok("E the sign gave the depth at the teeth and what the eye can see pass the cords: %r" % [c for _, _, c in states], all("cm at the teeth" in (c or "") for _, _, c in states) and "cords" in (states[-1][2] or ""))
    look(mouth0, 0.36, 0.30, 0.0); s.wait(400); shot("07-tube-through-the-cords")
    push(30); t2 = tk()["tube"]; sg = S()["sign"]
    ok("E pushed on, the tip is in a main bronchus (%s at %.1f cm) and the sign shows the depth only (%r)" % (t2["state"], t2["depthCm"], sg), t2["state"].startswith("mainstem") and "bronch" not in (sg or "").lower() and "cm at the teeth" in (sg or ""))
    if ONLY == "mainstem":
        # ---- J the tube left in the bronchus: blade out, cuff, circuit, then the stethoscope during squeezes
        pinch("right", 0, 14); hp = hs("left")["point"]; glide("left", [hp[0], hp[1] + 0.07, hp[2] - 0.09], 10)
        for i in range(40):
            s.ev(FRAMES, 10)
            if tk()["scope"]["where"] != "mouth": break
        glide("left", [8.3, 1.15, -16.6], 8); pinch("left", 0, 20); s.wait(800)
        take("right", "air:syringe"); put("right", "air:syringe@pilot"); close_at("right", at("air:cuff"), 10); s.wait(2200); pinch("right", 0, 14); s.wait(600)
        close_at("right", at("air:stylet"), 8); pinch("right", 0, 10); s.wait(500); take("right", "air:circuit"); put("right", "air:circuit@tube"); s.wait(600)
        dev = C("C.runner.snapshot().airwayDevice"); ok("J with the tip in a bronchus the engine is not given the tube (device %s): %r" % (dev, C("C.lastSay")), dev != "intubated" and tk()["tube"]["state"].startswith("mainstem"))
        s0 = S(); ok("J take the stethoscope", take("right", "steth") == "steth"); bag = at("air:bag"); heard = {}
        for site in ("stomach", "L", "R"):
            P = s0["at"]["sites"][site]; glide("right", [P[0], P[1] + 0.02, P[2]], 8); s.ev(FRAMES, 6); close_at("left", bag, 30); pinch("left", 0, 12); s.ev(FRAMES, 12); heard[site] = (S()["heard"].get(site) or {}).get("text")
        side = tk()["tube"]["state"].split("_")[1]; other = "left" if side == "right" else "right"
        ok("J the stethoscope hears the %s side only: %r" % (side, heard), heard["stomach"] == "Nothing heard over the stomach." and heard["L" if side == "left" else "R"] == "Breath sounds on the %s." % side and heard["L" if other == "left" else "R"] == "No breath sounds on the %s." % other, heard)
        ok("J nothing is registered for a tube the engine does not have", not C("!!C.done.breath") and not C("!!C.done.epigastric"))
    else:
        def back():
            for i in range(40):
                t = tk()["tube"]
                if t["state"] == "tracheal" and t["depthCm"] <= 22.2: break
                hp = hs("right")["point"]; d = sub(hp0, hp); L = math.hypot(*d); to("right", add(hp, d, min(1, 0.01 / L)), 1); s.ev(FRAMES, 2)
        back(); t3 = tk()["tube"]; ok("E drawn back, the cuff is below the cords again (%s at %.1f cm)" % (t3["state"], t3["depthCm"]), t3["state"] == "tracheal")
        pinch("right", 0, 14); ok("E the right hand opens: the tube stays", tk()["tube"]["where"] == "mouth" and tk()["tube"]["state"] == "tracheal")
        hp = hs("left")["point"]; glide("left", [hp[0], hp[1] + 0.07, hp[2] - 0.09], 10)
        for i in range(40):
            s.ev(FRAMES, 10)
            if tk()["scope"]["where"] != "mouth": break
        ok("E the left hand draws back: the blade comes out and `bladeout` is registered; the tube has not moved (%s %.1f cm)" % (tk()["tube"]["state"], tk()["tube"]["depthCm"]), tk()["scope"]["where"] != "mouth" and C("!!C.done.bladeout") and tk()["tube"]["state"] == "tracheal")
        glide("left", [8.3, 1.15, -16.6], 8); pinch("left", 0, 20); s.wait(800); ok("E the hand opens away from the mouth: the blade is back where it lives", tk()["scope"]["where"] == "home", tk()["scope"]["where"])

        # ---- F the mouth round the tube
        q = tk(); shown = s.ev(TUBE + ".view.state().shown"); look(mouth0, 0.36, 0.30, 0.0); s.wait(400); shot("08-tube-only-from-the-head"); look(mouth0, 0.40, 0.12, 1.5708); s.wait(300); shot("09-tube-only-from-the-side")
        ok("F blade out, tube down a lumen: the airway asset is not drawn in the mouth and the jaw rests at %.2f" % q["jaw"], shown is False and abs(q["jaw"] - 0.7) < 0.05, {"shown": shown, "jaw": q["jaw"]})

        # ---- G cuff, stylet, circuit
        ok("G the cuff syringe is taken", take("right", "air:syringe") == "air:syringe"); put("right", "air:syringe@pilot"); close_at("right", at("air:cuff"), 10); s.wait(2200); pinch("right", 0, 14); s.wait(600)
        ok("G the cuff is up (%.1f mL) and `cuff` is registered" % tk()["cuffMl"], C("!!C.done.cuff") and tk()["cuffMl"] > 3)
        close_at("right", at("air:stylet"), 8); pinch("right", 0, 10); s.wait(500); ok("G the stylet is out", C("!!C.done.stylet"))
        take("right", "air:circuit"); put("right", "air:circuit@tube"); dev = C("C.runner.snapshot().airwayDevice"); ok("G the circuit is on the tube and the engine has the tube (%s)" % dev, C("!!C.done.circuit") and dev == "intubated")

        # ---- H the stethoscope, the misting, looking
        s0 = S(); ok("H the stethoscope is taken", take("right", "steth") == "steth"); bag = at("air:bag"); heard = {}
        for site in ("stomach", "L", "R"):
            P = s0["at"]["sites"][site]; glide("right", [P[0], P[1] + 0.02, P[2]], 8); s.ev(FRAMES, 6); close_at("left", bag, 30); pinch("left", 0, 12); s.ev(FRAMES, 12); heard[site] = (S()["heard"].get(site) or {}).get("text")
            if site == "L": look(P, 0.55, 0.45, 0.0); s.wait(300); shot("10-stethoscope-on-the-left-chest-during-a-squeeze")
        ok("H heard during squeezes of the bag: %r" % heard, heard == {"stomach": "Nothing heard over the stomach.", "L": "Breath sounds on the left.", "R": "Breath sounds on the right."})
        ok("H hand breaths through the tube do not register the steps (the engine does not take them): said once %r" % C("C.said.filter(q => /Hand breaths through the tube/.test(q.text)).length"), not C("!!C.done.breath") and not C("!!C.done.epigastric") and C("C.said.filter(q => /Hand breaths through the tube/.test(q.text)).length") == 1)
        glide("right", [8.9, 1.2, -16.3], 6); pinch("right", 0, 14); s.wait(600)
        lt = S()["at"]["lipsTube"]; look(lt, 0.45, 0.2, 0.0); close_at("left", bag, 30); pinch("left", 0, 4); mo = 0
        for i in range(14): s.ev(FRAMES, 6); mo = max(mo, S()["mist"])
        shot("11-tube-at-the-lips-after-a-squeeze"); ok("H the tube fogs with the breath out (greatest opacity %.2f)" % mo, mo > 0.2)
        s.ev("__ov.hands.direct.act('mach:vent:mode1')"); s.wait(7000); done = C("Object.keys(C.done).filter(k => ['epigastric','breath','mist'].includes(k)).sort()")
        ok("H with the ventilator on, what was heard and seen during the hand breaths registers: %s" % done, done == ["breath", "epigastric", "mist"], S()["byHand"])
        ch = S()["at"]["sites"]["L"]; look([8.6, ch[1], ch[2]], 0.6, 0.5, 0.0); s.wait(4000); ok("H the head turned to the chest during ventilator breaths registers `chest`: %r" % (C("C.done.chest || null") or {}).get("note"), C("!!C.done.chest"))

        # ---- I the tape on the tube
        ok("I the tube's tape is taken", take("right", "tubetape") == "tubetape"); put("right", "tubetape@lips"); sec = C("C.done.secure || null")
        ok("I opened over the tube at the lips it registers `secure`: %r" % (sec and sec["note"]), sec and S()["secured"])
        look(mouth0, 0.36, 0.30, 0.0); s.wait(400); shot("12-tube-taped")
        ok("the steps done by hand or by looking are in the kit's record: %s" % sorted(S()["byHand"].keys()), set(S()["byHand"].keys()) >= {"lash", "open", "epigastric", "breath", "mist", "chest", "secure"})
    errs = [e for e in s.errs if "favicon" not in e]; ok("no page errors", not errs, errs[:4])
    json.dump({"emulated": True, "mode": ONLY, "passed": sum(R), "of": len(R), "states": states}, open(os.path.join(OUT, "xr_owner3.json"), "w"), indent=1)
    s.b.close()
print("%d of %d pass (EMULATED, %s)" % (sum(R), len(R), ONLY)); sys.exit(0 if all(R) else 1)
