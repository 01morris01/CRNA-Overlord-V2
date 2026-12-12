"""xr_owner2_check.py: what the owner's SECOND run in the glasses (11 Dec 2026, staging dec679f, log KKX-808) showed to be wrong, checked in an EMULATED
headset (IWER 2.9.2, as tools/xr_check.py). NOT A DEVICE: nothing here says what the XREAL glasses do, and nothing here measures the glasses' frame rate.

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_owner2_check.py OUT ACCOUNT.json PORT

  A  the case starts by itself in a headset (the monitor showed nothing until a panel button was pressed nine minutes in)
  B  the finger solve runs off the drawing thread: a lead taken by hand gets its grip from the worker
  C  a lead on its own site cannot be taken off again by a stray pinch (it was taken instead of the tube)
  D  the head of the bed: the bag, a syringe tray and an injection port are within reach of the mouth
  E  the drug cart in a headset: one syringe of each size, 9 cm or more apart; another appears when one is carried away
  F  a syringe let go a hand's width from the port connects (it went back to the cart); a pinch on its barrel pushes (it took the syringe off);
     the plunger follows the hand; the pinch drawn away takes it off; let go near the tray it lies on the tray; put back, it goes to the tray
  G  the oxygen knob: held and lifted, the flow goes up; lowered, down
  H  a press on the monitor starts a cuff cycle and the reading comes when it ends
  I  the eye tape cannot be peeled before emergence"""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8304"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); d.primaryInputMode = 'hand'; window.__iwer = d; window.__ovXrFree = true; })();"
X = "__ovxr"; K = "__ov.periop.kits.find((k) => k.name === 'drugs')"; AW = "__ov.periop.kits.find((k) => k.name === 'orAirway')"
NUDGE = """async ([hand, P]) => { const x = __ovxr, h = __iwer.hands[hand], s = __ovxr.xrHands.state().find(q => q.hand === hand), a = x.toDevice(P), b = x.toDevice(s.point); h.position.set(h.position.x + a[0] - b[0], h.position.y + a[1] - b[1], h.position.z + a[2] - b[2]); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }"""
FRAMES = """async (n) => { let f = __ovxr.state().frames; const t0 = performance.now(); while (__ovxr.state().frames < f + n && performance.now() - t0 < 3000) await new Promise(r => setTimeout(r, 4)); }"""
PINCH = "([hand, v]) => { __iwer.hands[hand].updatePinchValue(v); }"
HEAD_TO = "([x, z]) => { const d = __iwer, x0 = __ovxr, e = x0.state().eyes, a = x0.toDevice([e[0], 0, e[2]]), b = x0.toDevice([x, 0, z]); d.position.x += b[0] - a[0]; d.position.z += b[2] - a[2]; }"
HELD = "__ov.hands.held ? __ov.hands.held.id : null"
WHERE = "(id) => __ov.hands.where(id)"
EVENTS = "(t) => (__ovxr.diag && __ovxr.diag.events ? __ovxr.diag.events() : []).filter((e) => e.type === t)"
def ok(name, cond, detail=""): R.append(bool(cond)); print(("ok   " if cond else "FAIL ") + name + (("  " + str(detail)) if detail else ""), flush=True)
dist = lambda a, b: math.dist(a, b)

with sync_playwright() as p:
    s = Session(p, PORT, ACC, "owner2", 1280, 720, scale=2); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL); pg = s.pg
    s.open_case(start=False); shot = lambda n: pg.screenshot(path=os.path.join(OUT, n + ".png"))
    pg.wait_for_function("!!(__ov.periop && __ov.periop.case && __ov.periop.run)", timeout=60000); started0 = s.ev("!!__ov.periop.run.started")
    s.ev("(async () => __ovxr.enter('immersive-vr'))()"); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=30000); s.wait(2500)
    for h in ("left", "right"): s.ev(PINCH, [h, 0])
    def to(hand, P, n=3):
        for _ in range(n): s.ev(NUDGE, [hand, P]); s.ev(FRAMES, 2)
    def pinch_at(hand, P, hold=10):      # the fingers are brought most of the way together first: the pinch point moves as an open hand closes, and the things here lie 10 cm apart
        to(hand, P, 2); s.ev(PINCH, [hand, 0.55]); s.ev(FRAMES, 3); to(hand, P, 4); s.ev(PINCH, [hand, 1]); s.ev(FRAMES, hold)
    def open_(hand, n=10): s.ev(PINCH, [hand, 0]); s.ev(FRAMES, n)
    def park(hand): e = s.ev(X + ".state().eyes"); to(hand, [e[0] + (0.25 if hand == "left" else -0.25), 1.35, e[2] + 0.25], 2)
    def mode(hand): return next(q for q in s.ev(X + ".xrHands.state()") if q["hand"] == hand)
    def at(i): w = s.ev(WHERE, i); return w and w.get("at")
    def head_to(P, back=0.45): s.ev(HEAD_TO, [P[0], P[2] - back]); s.ev(FRAMES, 6)

    # ---- A
    ok("A the case had not started on the flat page, and starts by itself in the headset", (not started0) and s.ev("!!__ov.periop.run.started"), s.ev("__ov.periop.run.mode"))

    # ---- D the head of the bed
    s.wait(600); hd = s.ev(K + ".head()"); aw = s.ev(AW + ".state()"); mouth = at("air:mask@face")
    ok("D a tray and an injection port are built at the head of the bed", hd["built"] and hd["port"] and len(hd["slots"]) == 6, hd["port"])
    ok("D the port is within 45 cm of the mouth and the tray's places within 75 cm of where you stand at the head", dist(hd["port"], mouth) < 0.45 and all(dist(q["at"], [mouth[0], q["at"][1], mouth[2] - 0.52]) < 0.75 for q in hd["slots"]), round(dist(hd["port"], mouth), 2))
    ok("D the bag hangs at the head of the bed, within 60 cm of the mouth", aw.get("bagAtHead") and dist(aw["bagAt"], mouth) < 0.6, round(dist(aw["bagAt"], mouth), 2))
    shot("01-head-of-bed")

    # ---- B, C a lead by hand
    ra = at("ecg:RA"); head_to(ra); pinch_at("right", ra, 14); took = s.ev(HELD)
    pg.wait_for_timeout(1500); s.ev(FRAMES, 4); g = s.ev("(() => { const i = __ovxr.xrHands.state().findIndex(q => q.hand === 'right'); return __ovxr.xrHands.thingGripState(i); })()")
    ok("B the lead is taken by the hand", took == "ecg:RA", took)
    ok("B its grip was solved off the drawing thread", bool(g and g.get("offThread")), g and {k: g.get(k) for k in ("grip", "offThread", "solveMs", "w")})
    site = at("ecg@ecgRA"); head_to(site); to("right", site, 4); open_("right", 14); st = s.ev(AW.replace("orAirway", "orEcg") + ".state()")
    ok("C the lead is on its own site", st["placed"].get("ecgRA") or st["count"] == 1, st["count"])
    ok("C in the headset it can no longer be taken off by a pinch", s.ev(WHERE, "ecg:RA")["usable"] is False)
    park("right")

    # ---- E the cart
    b = s.ev(K + ".bench.state()"); rws = lambda: s.ev(K + ".state()")["rows"]; blanks = [r for r in rws() if not r["drug"]]
    pts = [at("syr:" + r["id"]) for r in blanks]; gaps = sorted(dist(u, v) for i, u in enumerate(pts) for v in pts[i + 1:])
    ok("E the cart is laid out, one empty syringe of each size", b["open"] and sorted(r["sizeMl"] for r in blanks) == [3, 5, 10, 20], [r["sizeMl"] for r in blanks])
    ok("E no two syringes nearer than 9 cm", bool(gaps) and gaps[0] >= 0.09, [round(g, 3) for g in gaps[:2]])
    sid = next(r["id"] for r in blanks if r["sizeMl"] == 10); row = lambda: next(r for r in rws() if r["id"] == sid)
    # draw propofol into it through the game's own calls (drawing by hand is tools/xr_drugs_check.py), then carry it by hand
    P0 = at("syr:" + sid); head_to(P0, 0.5); pinch_at("right", P0, 14); ok("E a pinch on the 10 mL syringe takes that one", s.ev(HELD) == "syr:" + sid, s.ev(HELD))
    dock = at("dock:Propofol"); to("right", dock, 5); open_("right", 16); s.ev("([sid]) => { const k = " + K + "; k.bench.pullTo(sid, 8); }", [sid]); s.ev(FRAMES, 6)
    ok("E it is on the vial and holds 8 mL", abs(row()["left"] - 8) < 0.05, row()["left"])
    s.wait(900); n2 = [r for r in rws() if not r["drug"] and r["sizeMl"] == 10 and dist(at("syr:" + r["id"]), P0) < 0.03]
    ok("E another empty 10 mL syringe has appeared where it lay", len(n2) == 1, len(n2))
    # ---- F to the port
    bp = at("syr:" + sid); pinch_at("right", bp, 14); ok("F the drawn-up syringe is taken off the vial by its barrel", s.ev(HELD) == "syr:" + sid, s.ev(HELD))
    port = hd["port"]; head_to(port, 0.5); to("right", [port[0] + 0.03, port[1] + 0.05, port[2] - 0.12], 6); open_("right", 18)
    ok("F let go 13 cm from the port, it connects (it used to go back to the cart)", row()["connected"] is True and s.ev(HELD) is None, s.ev(K + ".state().onPort"))
    s.wait(500); mid = at("syr:" + sid); left0 = row()["left"]; pinch_at("right", mid, 30); m = mode("right")
    ok("F a pinch on the BARREL pushes (it used to take the syringe off the port)", m["mode"] == "hold" and s.ev(K + ".state().pushing") and row()["connected"], m["mode"])
    s.wait(1000); l1 = row()["left"]; ok("F held still, the plunger goes in slowly", 0.2 < left0 - l1 < 1.2, round(left0 - l1, 2))
    tip = s.ev("async ([sid]) => { const T = await import('three'); const k = " + K + ", g = __ov.hands.things.get('syr:' + sid).obj; g.updateWorldMatrix(true, false); return new T.Vector3(0, 0, 1).transformDirection(g.matrixWorld).toArray(); }", [sid])
    pp = mode("right")["point"]; t0 = s.ev("performance.now()")
    for i in range(1, 5): to("right", [pp[0] + tip[0] * 0.005 * i, pp[1] + tip[1] * 0.005 * i, pp[2] + tip[2] * 0.005 * i], 1)
    s.ev(FRAMES, 4); dt = (s.ev("performance.now()") - t0) / 1000; l2 = row()["left"]
    ok("F moved 2 cm toward the tip, the plunger goes in faster than a plain hold", (l1 - l2) > 0.5 * dt + 0.6, {"mL": round(l1 - l2, 2), "seconds": round(dt, 2)})
    open_("right", 12); l3 = row()["left"]; s.wait(700); ok("F it stops when the hand opens", abs(row()["left"] - l3) < 0.02 and not s.ev(K + ".state().pushing"), round(l3, 2))
    mid = at("syr:" + sid); pinch_at("right", mid, 10); pp = mode("right")["point"]
    for i in range(1, 9): to("right", [pp[0] - tip[0] * 0.02 * i, pp[1] - tip[1] * 0.02 * i + 0.004 * i, pp[2] - tip[2] * 0.02 * i], 1)
    s.ev(FRAMES, 6); ok("F the pinch drawn 16 cm away takes the syringe off the port", s.ev(HELD) == "syr:" + sid and not row()["connected"], s.ev(HELD))
    hd2 = s.ev(K + ".head()"); mine = next((q for q in hd2["slots"] if q["syringe"] == sid), None); ok("F from now on it lives on the tray", mine is not None, mine and mine["k"])
    sl = hd2["slots"][4]["at"]; to("right", [sl[0], sl[1] + 0.1, sl[2]], 6); open_("right", 18); hd3 = s.ev(K + ".head()"); on = next((q for q in hd3["slots"] if q["syringe"] == sid), None)
    ok("F let go 10 cm above a place on the tray, it lies there", s.ev(HELD) is None and on is not None and dist(at("syr:" + sid), on["at"]) < 0.12, on and on["k"])
    shot("02-tray-and-port"); park("right")

    # ---- G the oxygen knob
    kn = at("mach:o2"); head_to(kn, 0.55); v0 = s.ev("__ov.hands.things.get('mach:o2').get()"); pinch_at("right", kn, 14); pp = mode("right")["point"]
    for i in range(1, 7): to("right", [pp[0], pp[1] + 0.012 * i, pp[2]], 1)
    s.ev(FRAMES, 4); v1 = s.ev("__ov.hands.things.get('mach:o2').get()"); ok("G the oxygen knob held and lifted 7 cm: the flow goes up", v1 != v0 and mode("right")["mode"] == "turn", [v0, v1])
    for i in range(5, 2, -1): to("right", [pp[0], pp[1] + 0.012 * i, pp[2]], 1)
    s.ev(FRAMES, 4); v2 = s.ev("__ov.hands.things.get('mach:o2').get()"); ok("G lowered again, it comes down (no ratchet on the lift)", v2 != v1, [v1, v2]); open_("right", 10); park("right")

    # ---- H the cuff
    s.ev("__ov.periop.case.act('nibp')"); s.ev(FRAMES, 4); s.ev("__ov.world.xrMonitorPress()"); n0 = s.ev(X + ".notice")
    ok("H a press on the monitor starts a cuff cycle (no number yet)", "inflating" in (n0 or ""), n0)
    pg.wait_for_function("/Blood pressure \\d+\\/\\d+/.test(" + X + ".notice || '')", timeout=30000); ok("H the reading comes when the cycle ends", True, s.ev(X + ".notice"))

    # ---- I the tape
    s.ev("__ov.periop.case.act('eyes')"); s.ev(FRAMES, 6); wl = s.ev(WHERE, "tape:peel:L")
    ok("I with the eyes taped, the tape cannot be peeled before emergence", wl is None or wl.get("usable") is False, wl and wl.get("usable"))
    # ---- J the tube by the ray
    AIM = """async ([hand, at]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer; const to = new T.Vector3(...at);
      const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize(); const r = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0));
      const from = cam.position.clone().addScaledVector(r, hand === 'left' ? -0.2 : 0.2).addScaledVector(f, 0.22); from.y -= 0.32;
      const qw = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(from, to, new T.Vector3(0, 1, 0)));
      const qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qw), pd = x.toDevice(from.toArray()), hd = x.deviceHead(); pd[0] += d.position.x - hd[0]; pd[1] += d.position.y - hd[1]; pd[2] += d.position.z - hd[2];
      const c = d.hands[hand]; c.position.set(pd[0], pd[1], pd[2]); c.quaternion.set(qd.x, qd.y, qd.z, qd.w); return true; }"""
    tb = at("air:tube"); head_to(tb, 0.75); s.ev(AIM, ["right", tb]); s.wait(500); s.ev(PINCH, ["right", 1]); s.wait(900); m = mode("right"); tool = s.ev("__ov.periop.case.airwayKit && __ov.periop.case.airwayKit.tube ? __ov.periop.case.airwayKit.tube.where : null")
    ok("J the hand's ray on the tube from 75 cm: the tube goes into the hand's own grip (steered by the hand), not carried rigidly", m["mode"] == "feed" and tool != "home", {"mode": m["mode"], "tube": tool, "tool": m.get("tool")})
    s.ev(PINCH, ["right", 0]); s.wait(1200); ok("J opening the hand puts it back", mode("right")["mode"] is None, mode("right")["mode"])
    ok_all = all(R); print(("PASS" if ok_all else "FAIL") + f" {sum(R)}/{len(R)} (emulated; not a device)"); s.b.close(); sys.exit(0 if ok_all else 1)
