"""xr_move_check.py: moving in the headset and moving the panels (world/js/xr.js, 10 Dec 2026), EMULATED (IWER 2.9.2).

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 python tools/xr_move_check.py OUT ACCOUNT.json PORT

NOT A DEVICE. Nothing here says what the XREAL puck reports to a web page. What is shown, against a faithful WebXR API:
  A  legs: a step of the head is the same step of the game's position and facing; walking onto a place's spot makes it your place
  B  panels: a pinch on an empty part of the case panel, held while the ray moves, moves the panel; it stays through a change of
     place; a pinch on a button still presses it; "Put the panels back" undoes it; the large vital signs move the same way
  C  a source that is not a hand: stick or touchpad axes glide and turn; a held press glides; a short press on the floor steps there
     (through a made-up ray: the emulator's extra source has no pose); a glide into the operating table stops; the arrow keys
Test setup, said as such: the case is opened with the page's own flat route (hands_drive.Session.open_case) and the session entered
with the function the page's button calls. The extra source is made up (xr.testSource): IWER has two hands and no third source."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8304"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); d.primaryInputMode = 'hand'; window.__iwer = d; window.__ovXrFree = true; })();"
X = "__ovxr"
AIM = """async ([hand, at]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer; const to = new T.Vector3(...at);
  const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize(); const r = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0));
  const from = cam.position.clone().addScaledVector(r, hand === 'left' ? -0.2 : 0.2).addScaledVector(f, 0.22); from.y -= 0.32;
  const qw = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(from, to, new T.Vector3(0, 1, 0)));
  const qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qw), pd = x.toDevice(from.toArray()), hd = x.deviceHead(); pd[0] += d.position.x - hd[0]; pd[1] += d.position.y - hd[1]; pd[2] += d.position.z - hd[2];
  const c = d.hands[hand]; c.position.set(pd[0], pd[1], pd[2]); c.quaternion.set(qd.x, qd.y, qd.z, qd.w); return true; }"""
PINCH = "([hand, v]) => { __iwer.hands[hand].updatePinchValue(v); }"
HEAD_TO = "([x, z]) => { const d = __iwer, x0 = __ovxr, e = x0.state().eyes, a = x0.toDevice([e[0], 0, e[2]]), b = x0.toDevice([x, 0, z]); d.position.x += b[0] - a[0]; d.position.z += b[2] - a[2]; }"
def ok(name, cond, detail=""): R.append(bool(cond)); print(("ok   " if cond else "FAIL ") + name + (("  " + str(detail)) if detail else ""), flush=True)
dist = lambda a, b: math.dist(a, b)

with sync_playwright() as p:
    s = Session(p, PORT, ACC, "move", 1280, 720, scale=2); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL); pg = s.pg
    s.open_case(); st = lambda: s.ev(X + ".state()"); shot = lambda n: pg.screenshot(path=os.path.join(OUT, n + ".png"))
    s.ev("(async () => __ovxr.enter('immersive-vr'))()"); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=30000); s.wait(1500)
    for h in ("left", "right"): s.ev(PINCH, [h, 0])
    # ---- A legs
    a = st(); s.ev("(() => { __iwer.position.x += 0.5; __iwer.position.z += 0.3; })()"); s.wait(600); b = st()
    step = dist([a["eyes"][0], a["eyes"][2]], [b["eyes"][0], b["eyes"][2]]); gp = dist(b["P"], [b["eyes"][0], b["eyes"][2]])
    ok("A: a 0.58 m step of the head is a 0.58 m step in the room", abs(step - math.hypot(0.5, 0.3)) < 0.02, f"{step:.3f} m")
    ok("A: the game's own position is where your head is (within 2 cm), before it was the place's spot", gp < 0.02 and dist(a["P"], b["P"]) > 0.5, f"game to head {gp:.3f} m; game moved {dist(a['P'], b['P']):.3f} m")
    mk = next(m for m in b["markers"] if m["k"] == "monitor"); s.ev(HEAD_TO, mk["at"]); s.wait(900); c = st()
    ok("A: walking onto the Monitor spot makes Monitor your place (it was Head of bed), with no jump of the picture", c["place"] == "monitor" and a["place"] == "patient" and dist([c["eyes"][0], c["eyes"][2]], mk["at"]) < 0.03, json.dumps({"place": [a["place"], c["place"]], "eyes": c["eyes"]}))
    s.ev(HEAD_TO, [a["eyes"][0], a["eyes"][2]]); s.wait(900); c = st(); ok("A: walking back makes Head of bed your place again", c["place"] == "patient", c["place"])
    # ---- B panels
    p0 = st()["panelPos"]["case"]; blank = s.ev(X + ".panelAt('case', -0.30, 0.285)"); s.ev(AIM, ["right", blank]); s.wait(400)
    ok("B: the ray is on the case panel where it has no button", st()["hot"] and st()["hot"]["panel"] == "case" and st()["hot"]["row"] is None, json.dumps(st()["hot"]))
    shot("01-before-move"); s.ev(PINCH, ["right", 1]); s.wait(400); mv = st()["moving"]
    to = [blank[0], blank[1] + 0.25, blank[2]]; eyes = st()["eyes"]; side = [-(blank[2] - eyes[2]), (blank[0] - eyes[0])]; n = math.hypot(*side); to = [blank[0] + side[0] / n * 0.7, blank[1] + 0.2, blank[2] + side[1] / n * 0.7]
    for k in range(1, 7): s.ev(AIM, ["right", [blank[i] + (to[i] - blank[i]) * k / 6 for i in range(3)]]); s.wait(120)
    s.wait(300); s.ev(PINCH, ["right", 0]); s.wait(500); e = st(); p1 = e["panelPos"]["case"]; shot("02-after-move")
    ok("B: a held pinch on it takes hold of the panel", mv is True)
    ok("B: the panel went with the ray (0.5 m or more) and stays where it was let go, marked as moved", dist(p0, p1) > 0.5 and e["pinned"]["case"] and not e["moving"], f"moved {dist(p0, p1):.2f} m")
    ok("B: the case panel offers 'Put the panels back'", "unpin" in e["panel"]["rows"], json.dumps(e["panel"]["rows"][-5:]))
    s.ev(X + ".go('worktop')"); s.wait(1200); e = st(); ok("B: after a change of place the moved panel is where it was put", dist(e["panelPos"]["case"], p1) < 0.01 and e["place"] == "worktop", f"{dist(e['panelPos']['case'], p1):.3f} m")
    s.ev(X + ".go('patient')"); s.wait(1200)
    row = s.ev(X + ".rowAt('unpin')"); s.ev(AIM, ["right", row]); s.wait(300); s.ev(PINCH, ["right", 1]); s.wait(250); s.ev(PINCH, ["right", 0]); s.wait(700); e = st()
    ok("B: a pinch on a button still presses it: 'Put the panels back' returns the panel to its own place", not e["pinned"]["case"] and dist(e["panelPos"]["case"], p1) > 0.3 and "unpin" not in e["panel"]["rows"], json.dumps({"pinned": e["pinned"], "back": round(dist(e["panelPos"]["case"], p0), 2)}))
    v0 = e["panelPos"]["vitals"]; vc = s.ev(X + ".panelAt('vitals', 0, 0)"); s.ev(AIM, ["right", vc]); s.wait(300); s.ev(PINCH, ["right", 1]); s.wait(400)
    for k in range(1, 6): s.ev(AIM, ["right", [vc[0], vc[1] - 0.08 * k, vc[2]]]); s.wait(120)
    s.ev(PINCH, ["right", 0]); s.wait(500); e = st(); ok("B: the large vital signs move the same way (0.25 m or more) and stay", dist(v0, e["panelPos"]["vitals"]) > 0.25 and e["pinned"]["vitals"], f"moved {dist(v0, e['panelPos']['vitals']):.2f} m")
    s.ev(X + ".unpinAll()"); s.wait(400); ok("B: put back, the vital signs are over the monitor again", dist(v0, st()["panelPos"]["vitals"]) < 0.01)
    # ---- C a source that is not a hand
    s.ev(AIM, ["right", [eyes[0], 3.0, eyes[2]]]); s.wait(200)      # the hand's ray off everything
    s.ev(X + ".go('door')"); s.wait(1500); a = st()
    SRC = "(axes) => __ovxr.testSource(2, { handedness: 'none', profiles: ['generic-touchpad'], targetRayMode: 'tracked-pointer', hand: null, gamepad: { axes, buttons: [] } })"
    s.ev(SRC, [0, -1]); s.wait(1000); s.ev(SRC, [0, 0]); s.wait(300); b = st(); g = dist([a["eyes"][0], a["eyes"][2]], [b["eyes"][0], b["eyes"][2]])
    f = a["facing"]; along = ((b["eyes"][0] - a["eyes"][0]) * f[0] + (b["eyes"][2] - a["eyes"][2]) * f[2]) / max(1e-6, math.hypot(f[0], f[2]))
    ok("C: beside two tracked hands the extra source is not used as a hand (a stray)", 2 in b["strays"], json.dumps(b["strays"]))
    ok("C: its axes pushed forward for a second glide you about 1.2 m the way you look", 0.8 < g < 1.6 and along > 0.9 * g, f"{g:.2f} m, {along:.2f} m along the facing")
    ok("C: the game's position went with you", dist(b["P"], [b["eyes"][0], b["eyes"][2]]) < 0.03, json.dumps(b["P"]))
    y0 = b["rigYaw"]; s.ev(SRC, [1, 0]); s.wait(600); y1 = st()["rigYaw"]; s.ev(SRC, [0, 0]); s.wait(200); s.ev(SRC, [-1, 0]); s.wait(300); y2 = st()["rigYaw"]; s.ev(SRC, [0, 0]); s.wait(200)
    ok("C: a flick right turns you 30 degrees once (not once a frame), a flick left turns you back", abs((y0 - y1) - math.pi / 6) < 0.01 and abs(y2 - y0) < 0.01, f"{math.degrees(y0 - y1):.1f} then {math.degrees(y2 - y1):.1f} degrees")
    a = st(); s.ev(X + ".testEvent(2, 'selectstart')"); s.wait(1200); s.ev(X + ".testEvent(2, 'selectend')"); s.wait(300); b = st(); g = dist([a["eyes"][0], a["eyes"][2]], [b["eyes"][0], b["eyes"][2]])
    ok("C: its press, held 1.2 s, glides you (about 1 m) and takes or presses nothing", 0.6 < g < 1.5 and b["held"] is None and b["moved"]["by"] == "press", f"{g:.2f} m")
    e = st(); tgt = [e["eyes"][0] - e["facing"][0] * 0.8, e["eyes"][2] - e["facing"][2] * 0.8]; free = s.ev("([x, z]) => __ov.world.nearestFree(x, z)", tgt)
    r = s.ev("([o, d]) => __ovxr.testStep(o, d)", [[e["eyes"][0], 1.5, e["eyes"][2]], [free[0] - e["eyes"][0], -1.5, free[1] - e["eyes"][2]]]); s.wait(400); b = st()
    ok("C: a step along a ray that meets the floor stands you on that spot", r and dist([b["eyes"][0], b["eyes"][2]], free) < 0.03, json.dumps({"to": free, "eyes": b["eyes"]}))
    s.ev(X + ".go('patient')"); s.wait(1500); a = st()
    s.ev(SRC, [0, -1]); s.wait(3000); s.ev(SRC, [0, 0]); s.wait(300); b = st(); g = dist([a["eyes"][0], a["eyes"][2]], [b["eyes"][0], b["eyes"][2]]); fr = s.ev("([x, z]) => __ov.world.free(x, z)", [b["eyes"][0], b["eyes"][2]])
    ok("C: three seconds of glide from the head of the bed towards the table (3.6 m asked) stops at the table: you end on free floor, less than 1 m on", fr and g < 1.0, f"{g:.2f} m; free floor: {fr}"); shot("03-glide-stopped")
    s.ev(X + ".testSource(2, null)"); s.wait(200); a = st(); pg.keyboard.down("ArrowDown"); s.wait(700); pg.keyboard.up("ArrowDown"); s.wait(300); b = st(); g = dist([a["eyes"][0], a["eyes"][2]], [b["eyes"][0], b["eyes"][2]])
    ok("C: the down arrow held 0.7 s glides you backwards", 0.4 < g < 1.2 and b["moved"]["by"] == "keys", f"{g:.2f} m")
    s.ev(X + ".leave()"); pg.wait_for_function("!" + X + ".presenting", timeout=15000); s.b.close()
print(f"\n{sum(R)}/{len(R)} passed (EMULATED headset: IWER; no XR device)"); sys.exit(0 if all(R) else 1)
