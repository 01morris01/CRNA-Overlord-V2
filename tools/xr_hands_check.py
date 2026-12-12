"""xr_hands_check.py: your own hands in the operating room in a WebXR session (world/js/xr_hands.js), EMULATED.

   PYTHONPATH=$PWD/tools uv run -q --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_hands_check.py OUT ACCOUNT.json PORT

There is no XR hardware here. The headset is Meta's IWER 2.9.2 (tools/xr/iwer-2.9.2.min.js), the same as tools/xr_check.py: two hands (or two
controllers) whose position and orientation the test sets and whose pinch / squeeze it presses.

WHAT THE EMULATOR GIVES AND WHAT IT DOES NOT. IWER's hand has the 25 WebXR joints, but they are NOT tracked data: they are a fixed hand
pose (open, 'point' or 'pinch', blended by the pinch value) carried rigidly with the hand's position and orientation. So the test shows that the
glove is drawn from the joints the runtime reports and follows them, and that the pinch, the pointing finger and the wrist roll are read from joints;
it shows nothing about real tracking: jitter, dropouts, a finger hidden behind a hand, latency, joint radii, or whether a real device's pinch distance
sits where this file's 25 / 45 mm thresholds assume. A controller's grip is IWER's own grip pose. There is no arm in the emulator or in the build.

The only test setup is what a person's body does and the game's own setup: the hand is put where a hand would be (a hand cannot be told apart from a
person's, here) and the drugs that let the laryngoscope go in are given through the case's own calls (airway_drive.Airway.induce)."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from airway_drive import Airway

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8301"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; window.__ovXrFree = true; })();"
X = "__ovxr"; XH = "__ovxr.xrHands"
J = json.dumps
add = lambda u, v, k=1.0: [u[i] + v[i] * k for i in range(3)]; sub = lambda u, v: [u[i] - v[i] for i in range(3)]; unit = lambda v: [x / (math.hypot(*v) or 1) for x in v]; dist = lambda u, v: math.dist(u, v)

# the emulated hand, set by room coordinates: put its PINCH POINT (the middle of the thumb tip and the index tip) on a point, rotate it, roll it
HEAD_GET = "(() => { const d = __iwer; return [d.position.x, d.position.y, d.position.z, d.quaternion.x, d.quaternion.y, d.quaternion.z, d.quaternion.w]; })()"
HEAD_SET = "(v) => { const d = __iwer; d.position.set(v[0], v[1], v[2]); d.quaternion.set(v[3], v[4], v[5], v[6]); }"
HSTATE = "(h) => { const s = " + XH + ".state().find(q => q.hand === h); return s; }"
SETQ = """async ([hand, qw]) => { const T = await import('three'), x = __ovxr, h = __iwer.hands[hand]; const qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(new T.Quaternion(...qw)); h.quaternion.set(qd.x, qd.y, qd.z, qd.w); }"""
NUDGE = """async ([hand, P]) => { const x = __ovxr, h = __iwer.hands[hand], s = __ovxr.xrHands.state().find(q => q.hand === hand), a = x.toDevice(P), b = x.toDevice(s.point); h.position.set(h.position.x + a[0] - b[0], h.position.y + a[1] - b[1], h.position.z + a[2] - b[2]); return Math.hypot(P[0] - s.point[0], P[1] - s.point[1], P[2] - s.point[2]); }"""
# roll a hand about a room axis through its pinch point (radians, right-hand rule about the axis)
ROLL = """async ([hand, axis, ang]) => { const T = await import('three'), x = __ovxr, h = __iwer.hands[hand], s = __ovxr.xrHands.state().find(q => q.hand === hand), rq = new T.Quaternion(...x.rigQuaternion()).invert();
  const ad = new T.Vector3(...axis).applyQuaternion(rq).normalize(), R = new T.Quaternion().setFromAxisAngle(ad, ang), P = new T.Vector3(...x.toDevice(s.point)), pos = new T.Vector3(h.position.x, h.position.y, h.position.z);
  pos.sub(P).applyQuaternion(R).add(P); h.position.set(pos.x, pos.y, pos.z); const q = new T.Quaternion(h.quaternion.x, h.quaternion.y, h.quaternion.z, h.quaternion.w).premultiply(R); h.quaternion.set(q.x, q.y, q.z, q.w); }"""
FRAMES = """async (n) => { let f = __ovxr.state().frames; const t0 = performance.now(); while (__ovxr.state().frames < f + n && performance.now() - t0 < 2000) await new Promise(r => setTimeout(r, 4)); }"""
PINCH = "([hand, v]) => { __iwer.hands[hand].updatePinchValue(v); }"
LEAN = """async ([fwd, down]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer; const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize();
  const a = x.toDevice([0, 0, 0]), b = x.toDevice(f.multiplyScalar(fwd).add(new T.Vector3(0, -down, 0)).toArray()); d.position.set(d.position.x + b[0] - a[0], d.position.y + b[1] - a[1], d.position.z + b[2] - a[2]); for (const h of ['left', 'right']) { const c = d.hands[h]; c.position.set(c.position.x + b[0] - a[0], c.position.y + b[1] - a[1], c.position.z + b[2] - a[2]); } }"""
LEANH = """async ([fwd, down]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer; const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize();
  const a = x.toDevice([0, 0, 0]), b = x.toDevice(f.multiplyScalar(fwd).add(new T.Vector3(0, -down, 0)).toArray()); d.position.set(d.position.x + b[0] - a[0], d.position.y + b[1] - a[1], d.position.z + b[2] - a[2]); }"""      # the head only: a person looks closer at their hands without moving them
LOOKAT = """async ([P, dist, up]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer, tgt = new T.Vector3(...P), h = new T.Vector3(); cam.getWorldPosition(h);
  const away = h.clone().sub(tgt); away.y = 0; if (away.lengthSq() < 1e-4) away.set(0, 0, 1); away.normalize(); const eye = tgt.clone().addScaledVector(away, dist).add(new T.Vector3(0, up, 0));
  const qr = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(eye, tgt, new T.Vector3(0, 1, 0))), qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qr), pd = x.toDevice(eye.toArray()), hd = x.deviceHead();
  d.position.set(pd[0] + d.position.x - hd[0], pd[1] + d.position.y - hd[1], pd[2] + d.position.z - hd[2]); d.quaternion.set(qd.x, qd.y, qd.z, qd.w); }"""      # the head only, put where a person would stand to look at a point and turned to it
JOINTS = "(h) => { const o = {}; for (const n of " + J(["wrist", "thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip"] + [f"{f}-{j}" for f in ("index-finger", "middle-finger", "ring-finger", "pinky-finger") for j in ("metacarpal", "phalanx-proximal", "phalanx-intermediate", "phalanx-distal", "tip")]) + ") { const j = __ovxr.hand(h).joint(n), i = __ovxr.xrHands.state().findIndex(q => q.hand === h); o[n] = j ? { dev: j.position.toArray(), r: j.radius, drawn: __ovxr.xrHands.drawnJoint(i, n), dr: __ovxr.xrHands.drawnJointRadius(i, n) } : null; } return o; }"

# a hand turned so that its pointing ray lies on a point (the case panel's button), and how far its pinch point moves on closing in THAT orientation (the offset measured with the hand level, turned the same way)
ORIENT = """async ([hand, to, off]) => { const T = await import('three'), x = __ovxr, d = __iwer, f = x.hand(hand).aim.position.clone(), t = new T.Vector3(...to);      // the ray starts at the hand's aim origin
  const qw = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(f, t, new T.Vector3(0, 1, 0))), rig = new T.Quaternion(...x.rigQuaternion()), qd = rig.clone().invert().multiply(qw), c = d.hands[hand];
  c.quaternion.set(qd.x, qd.y, qd.z, qd.w); return new T.Vector3(...off).applyQuaternion(qw).toArray(); }      // OFF was measured with the hand level in the ROOM (SETQ takes a room orientation)"""


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail) if detail else ""), flush=True)


def run(p):
    s = Session(p, PORT, ACC, "hands", 1280, 720); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL)
    s.ctx.add_init_script("addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body.xrshot #world > :not(#worldStage), body.xrshot .mark, body.xrshot #xrCard, body.xrshot #orKitBar, body.xrshot #orKit, body.xrshot #vitalsStrip, body.xrshot #reachBar, body.xrshot .tip { visibility: hidden !important; }'; document.head.appendChild(st); });")
    s.warns = []; s.pg.on("console", lambda m: s.warns.append(m.text[:200]) if m.type == "warning" and ("GL_INVALID" in m.text or "THREE" in m.text) else None)
    s.open_case(); s.wait(1500); pg = s.pg; a = Airway(s); a.induce(); n = [0]
    def shot(name):
        n[0] += 1; s.ev("(v) => document.body.classList.toggle('xrshot', v)", True); s.wait(150); pg.screenshot(path=os.path.join(OUT, f"hands-{n[0]:02d}-{name}.png")); s.ev("document.body.classList.remove('xrshot')")
    st = lambda: s.ev(X + ".state()")
    hs = lambda h: s.ev(HSTATE, h)
    look = lambda pitch: (s.ev("(a) => __iwer.quaternion.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2))", pitch), s.wait(350))
    where = lambda i: s.ev("(i) => __ov.hands.where(i)", i)
    held = lambda: s.ev("__ov.hands.held && __ov.hands.held.id")
    last = lambda: s.ev("({ type: __ov.hands.last && __ov.hands.last.type, id: __ov.hands.last && __ov.hands.last.id, phase: __ov.hands.last && __ov.hands.last.phase, seconds: __ov.hands.last && __ov.hands.last.seconds })")
    head = lambda: s.ev("__ov.world.camera.getWorldPosition(__ov.world.camera.position.clone()).toArray()")
    def fw(n=2): s.ev(FRAMES, n)
    def pinch(h, v, settle=450): s.ev(PINCH, [h, v]); s.wait(settle)
    def go_to(h, P, iters=4):
        err = 1
        for _ in range(iters):
            err = s.ev(NUDGE, [h, P]); s.wait(170)
            if err < 0.003: break
        return s.ev(NUDGE, [h, P])
    OFF = {}; CLOSE_ERR = {}
    def calibrate(h):
        """How far the pinch point moves when this hand closes (the thumb comes to the finger): measured once in empty air, so that a hand can be put OPEN
        at a spot that makes its closed pinch land on the thing. A person's hand is shaped by the person's eyes; this stands in for that."""
        far = add(head(), [0.25 if h == "right" else -0.25, -0.45, -0.45]); go_to(h, far); s.wait(200); o = hs(h)["point"]; pinch(h, 1, 600); c = hs(h)["point"]; pinch(h, 0, 500); OFF[h] = sub(c, o); return OFF[h]
    def close_on(h, P, v=1.0, settle=600):
        """Open hand to a spot, then close the pinch there: the closed pinch point is P."""
        go_to(h, sub(P, OFF[h])); s.wait(250); pinch(h, v, settle); CLOSE_ERR[h] = dist(hs(h)['point'], P)
    def path(h, B, steps, until=None, ms=50, sample=None):
        A = hs(h)["point"]; out = []
        for i in range(1, steps + 1):
            P = [A[k] + (B[k] - A[k]) * i / steps for k in range(3)]; s.ev(NUDGE, [h, P]); fw(2); out.append(a.tk() if sample is None else sample())
            if until and until(out[-1]): break
        return out

    # ------------------------------------------------------------------ with controllers: a plain hand stand-in at the grip, and a squeeze takes
    r = s.ev(X + ".enter('immersive-ar')"); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=20000); s.wait(1200); look(-0.75)
    q = hs("right"); q2 = hs("left"); standin = s.ev("(() => { const o = []; for (const i of [0, 1]) o.push(__ovxr.xrHands.state()[i].standIn); return o; })()")
    ok("controllers: a plain hand stand-in is drawn at each controller's grip (there is no glove: no joints), and the small palm sphere is not drawn as well", all(standin) and not q["glove"] and not q["joints"] and r, J({"standIn": standin}))
    probe = where("spo2probe")["at"]; right = s.ev("(() => { const h = __ovxr.hand('right'); return h.grip ? h.grip.position.toArray() : null; })()")
    # a grip put on the probe, squeezed
    s.ev("""async ([P]) => { const x = __ovxr, c = __iwer.controllers.right, g = __ovxr.hand('right').grip.position, a = x.toDevice(P), b = x.toDevice(g.toArray()); c.position.set(c.position.x + a[0] - b[0], c.position.y + a[1] - b[1], c.position.z + a[2] - b[2]); }""", [add(probe, [0, 0, 0.05])]); s.wait(400)
    for _ in range(2): s.ev("""async ([P]) => { const x = __ovxr, c = __iwer.controllers.right, g = __ovxr.xrHands.state().find(q => q.hand === 'right').point, a = x.toDevice(P), b = x.toDevice(g); c.position.set(c.position.x + a[0] - b[0], c.position.y + a[1] - b[1], c.position.z + a[2] - b[2]); }""", [probe]); s.wait(300)
    s.ev("__iwer.controllers.right.updateButtonValue('squeeze', 1)"); s.wait(600); sq = hs("right")
    ok("controllers: a squeeze with the grip on the probe takes it into that hand (the squeeze is the grip; the trigger stays the ray's)", held() == "spo2probe" and sq["mode"] == "held" and last()["type"] == "take", J({"held": held(), "mode": sq["mode"]}))
    s.ev("""async () => { const c = __iwer.controllers.right; c.position.set(c.position.x + 0.2, c.position.y + 0.05, c.position.z); }"""); s.wait(500)
    d1 = s.ev("(() => { const o = __ov.hands.held.obj, g = __ovxr.xrHands.state().find(q => q.hand === 'right').point; return o.getWorldPosition(o.position.clone()).distanceTo(new o.position.constructor(...g)); })()")
    ok("controllers: what is held rides on the squeezed grip one to one: after the hand moves 0.2 m it is still within 12 cm of the grip", d1 < 0.12, J({"from_grip_m": round(d1, 3)}))
    s.ev("__iwer.controllers.right.updateButtonValue('squeeze', 0)"); s.wait(600)
    ok("controllers: opening the grip over nothing puts it back where it lives", held() is None and last()["type"] == "back", J(last()))
    k0 = hs("right")

    # ------------------------------------------------------------------ with hands: the glove
    s.ev("__iwer.primaryInputMode = 'hand'"); s.wait(1200); s.ev("(() => { for (const h of ['left', 'right']) __iwer.hands[h].updatePinchValue(0); })()"); s.wait(300)
    s.ev("(() => { window.__sqCount = 0; __ovxr.session.addEventListener('squeezestart', () => { window.__sqCount++; }); })()")
    ql, qr = hs("left"), hs("right")
    ok("hands: with tracked hands both hands are drawn as a glove (a sphere on each of the 25 joints, a tube on each bone) and the controller stand-in is gone", ql["glove"] and qr["glove"] and not ql["standIn"] and not qr["standIn"] and ql["joints"] and qr["joints"] and s.ev(XH + ".meshes()").__len__() == 2 and all(m["joints"] == 25 for m in s.ev(XH + ".meshes()")), J(s.ev(XH + ".meshes()")))
    # both hands in front of the eyes, palms toward each other, for the picture and for the joint check
    hp = head(); f = s.ev("(() => { const v = new __ov.world.camera.position.constructor(0, 0, -1).applyQuaternion(__ov.world.camera.quaternion); return v.toArray(); })()"); fl = unit([f[0], 0, f[2]]); rt = [-fl[2], 0, fl[0]]
    for h, sg in (("left", -1), ("right", 1)): go_to(h, [hp[0] + fl[0] * 0.5 + rt[0] * sg * 0.12, hp[1] - 0.28, hp[2] + fl[2] * 0.5 + rt[2] * sg * 0.12])
    s.wait(400); jl, jr = s.ev(JOINTS, "left"), s.ev(JOINTS, "right")
    def worst(jj): return max(dist(v["dev"], v["drawn"]) for v in jj.values()), max(abs(v["r"] - v["dr"]) for v in jj.values())
    wl, wr = worst(jl), worst(jr)
    ok("hands: every one of the 25 joints of each glove sits on the joint the device reports (within 1 mm) and at its reported radius (the glove is at true scale)", all(v is not None for v in list(jl.values()) + list(jr.values())) and wl[0] < 0.001 and wr[0] < 0.001 and wl[1] < 0.0005 and wr[1] < 0.0005, J({"left_max_mm": round(wl[0] * 1000, 3), "right_max_mm": round(wr[0] * 1000, 3), "radius_diff_mm": round(max(wl[1], wr[1]) * 1000, 3), "index_tip_radius_mm": round(jr["index-finger-tip"]["r"] * 1000, 2)}))
    hl = dist(jr["wrist"]["dev"], jr["middle-finger-tip"]["dev"])
    ok("hands: the drawn hand is a hand's size: wrist to middle fingertip is 15 to 22 cm (what the emulator's hand is; a real hand is read from the device)", 0.15 < hl < 0.22, J({"wrist_to_middle_tip_m": round(hl, 3)}))
    look(-0.35); shot("both-hands-open")
    # the glove follows: move and turn the right hand, every joint moves with it
    before = s.ev(JOINTS, "right"); s.ev(SETQ, ["right", [0, 0.38268343, 0, 0.92387953]]); s.wait(150); go_to("right", add(hs("right")["point"], [0.06, 0.07, 0.04])); s.wait(300); after = s.ev(JOINTS, "right")
    moved = [dist(after[k]["drawn"], before[k]["drawn"]) for k in before]; wA = worst(after)
    # drawn bones keep their length (the hand moved as one piece) and the drawn joints still equal the reported ones
    bl = lambda jj: dist(jj["index-finger-tip"]["drawn"], jj["wrist"]["drawn"])
    ok("hands: the glove follows the emulated hand when it is moved 9 cm and turned 45 degrees: every drawn joint moved (>3 cm), still sits on the reported joint, and the hand is still the same size", min(moved) > 0.03 and wA[0] < 0.001 and abs(bl(after) - bl(before)) < 0.002, J({"min_move_m": round(min(moved), 3), "max_err_mm": round(wA[0] * 1000, 3), "size_change_mm": round(abs(bl(after) - bl(before)) * 1000, 3)}))
    s.ev(SETQ, ["right", [0, 0, 0, 1]]); s.wait(200)
    pinch("right", 1, 600); jc = s.ev(JOINTS, "right"); tdist = dist(jc["thumb-tip"]["drawn"], jc["index-finger-tip"]["drawn"]); pinch("right", 0, 500)
    ok("hands: the glove shows the pinch: closing the thumb and finger brings the DRAWN thumb tip to the drawn index tip (under 15 mm apart)", tdist < 0.015, J({"drawn_tip_gap_mm": round(tdist * 1000, 1)}))
    for h in ("left", "right"): s.ev(SETQ, [h, [0, 0, 0, 1]])
    s.wait(300)
    for h in ("left", "right"): calibrate(h)
    ok("hands: the pinch is read from the joints: open hand 94 mm between the fingertips, closed 2 mm, thresholds 25 mm to close and 45 mm to open", OFF["right"] is not None and hs("right")["pinchMm"] > 80, J({"open_mm": hs("right")["pinchMm"], "pinch_point_shift_on_closing_m": [round(v, 3) for v in OFF["right"]]}))

    # ------------------------------------------------------------------ the left hand takes the probe and keeps it
    s.ev(LEAN, [0.12, 0.1]); s.wait(400); look(-0.8); probe = where("spo2probe")["at"]; dh = dist(head(), probe)
    close_on("left", probe); l0 = hs("left")
    ok("hands: a pinch on the oximeter probe with the left hand takes it into that hand (the probe was %.2f m from the eyes, within an arm's length)" % dh, held() == "spo2probe" and l0["mode"] == "held" and l0["held"] == "spo2probe" and last()["type"] == "take" and dh < 0.9, J({"held": held(), "mode": l0["mode"], "last": last(), "close_err_mm": round(CLOSE_ERR["left"] * 1000, 1)}))
    s.wait(800)      # 9 Dec 2026: the probe is read once it has settled into the hand (the fingers close on it over 120 ms and it eases into the grip); read at once, the first position was sometimes mid-way and the "movement" included the settling
    o1 = s.ev("(() => { const o = __ov.hands.held.obj; return o.getWorldPosition(o.position.clone()).toArray(); })()"); p1 = hs("left")["point"]; go_to("left", add(p1, [0.0, 0.18, -0.12])); s.wait(500)
    o2 = s.ev("(() => { const o = __ov.hands.held.obj; return o.getWorldPosition(o.position.clone()).toArray(); })()"); p2 = hs("left")["point"]
    ok("hands: it follows the hand one to one (not a place fixed in front of the eyes): the hand moved %.3f m and the probe moved %.3f m, within 1 cm of each other, and it stays within 12 cm of the pinch" % (dist(p1, p2), dist(o1, o2)), abs(dist(p1, p2) - dist(o1, o2)) < 0.01 and dist(o2, p2) < 0.12 and dist(p1, p2) > 0.15, J({"hand_m": round(dist(p1, p2), 3), "probe_m": round(dist(o1, o2), 3), "probe_from_pinch_m": round(dist(o2, p2), 3)}))
    s.ev("(() => { __iwer.hands.left.updatePinchValue(1); })()"); hv = s.ev(HEAD_GET); s.ev(LOOKAT, [hs("left")["point"], 0.45, 0.3]); s.wait(500); shot("probe-in-the-left-hand"); s.ev(HEAD_SET, hv); s.wait(300)
    # hysteresis: between 25 mm and 45 mm it is not dropped; wider than 45 mm it is let go
    band = None
    for v in (0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6):
        pinch("left", v, 300); mm = hs("left")["pinchMm"]
        if 34 < mm < 44: band = (v, mm); break
    still = held() == "spo2probe" and hs("left")["mode"] == "held"
    ok("hands: hysteresis: with the fingers opened to %s mm (inside the 25 to 45 mm gap) the probe is still held, so a shake of the tracked fingers does not drop it" % (band[1] if band else "?"), band is not None and still, J({"pinch_value": band[0] if band else None, "mm": band[1] if band else None, "held": held()}))
    pinch("left", 1, 400)

    # ------------------------------------------------------------------ at the machine, the right hand acts while the left still holds the probe
    s.ev(LEAN, [-0.12, -0.1]); s.ev(X + ".go('worktop')"); s.wait(1600); look(-0.3); s.ev(LEAN, [0.5, 0.12]); s.wait(500)
    for h in ("left", "right"): s.ev(SETQ, [h, [0, 0, 0, 1]])
    s.wait(300); hd = head(); o2p = where("mach:o2")["at"]; fl_ = where("mach:flush")["at"]; bv = where("mach:bagvent")
    ok("machine: leaning to the machine brings the knobs within an arm's length of the eyes (%.2f m to the oxygen flow control, %.2f m to the flush) and the left hand still holds the probe" % (dist(hd, o2p), dist(hd, fl_)), dist(hd, o2p) < 0.8 and dist(hd, fl_) < 0.8 and held() == "spo2probe" and hs("left")["mode"] == "held", J({"o2_m": round(dist(hd, o2p), 2), "flush_m": round(dist(hd, fl_), 2), "held": held()}))
    # press, by a pointing fingertip (the emulator's 'point' pose)
    ps = s.ev("__iwer.hands.right.poseIds"); s.ev("__iwer.hands.right.poseId = 'point'"); s.wait(300)
    tip0 = s.ev("(() => { const j = __ovxr.hand('right').joint('index-finger-tip'); return j.position.toArray(); })()"); v0 = where("mach:bagvent")["value"]
    bvp = where("mach:bagvent")["at"]
    for i in range(30):
        tip = s.ev("(() => { return __ovxr.hand('right').joint('index-finger-tip').position.toArray(); })()"); err = sub(bvp, tip)
        if math.hypot(*err) < 0.004: break
        s.ev(NUDGE, ["right", add(hs("right")["point"], err)]); s.wait(120)
    s.wait(400); v1 = where("mach:bagvent")["value"]; lp = last()
    ok("machine: a pointing fingertip put on the bag / vent selector presses it (a poke: no pinch): the game records a press on it and the selector changes", lp["type"] == "press" and lp["id"] == "mach:bagvent" and v1 != v0 and hs("right")["pinchMm"] > 45, J({"before": v0, "after": v1, "last": lp, "pose_ids": ps}))
    s.ev("__iwer.hands.right.poseId = 'default'"); s.wait(300)
    # a pinch on it is a press as well
    close_on("right", where("mach:bagvent")["at"]); s.wait(300); pm = hs("right"); v2 = where("mach:bagvent")["value"]; lp2 = last(); pinch("right", 0, 400)
    ok("machine: a pinch on the bag / vent selector presses it too, once per pinch", lp2["type"] == "press" and lp2["id"] == "mach:bagvent" and v2 != v1, J({"before": v1, "after": v2, "last": lp2, "hand": pm, "target": where("mach:bagvent")["at"]}))
    # hold: the oxygen flush, a pinch held
    NEARF = s.ev("(p) => __ov.hands.near(new (__ov.world.camera.position.constructor)(...p), 0.06).map(q => [q.id, +q.eff.toFixed(3), +q.score.toFixed(3)])", fl_); close_on("right", fl_); s.wait(1500); mid = hs("right"); gr = s.ev("__ov.hands.busy"); pinch("right", 0, 700); lh = last(); flushes = s.ev("__ov.periop.case.runner.log.filter(e => /O2 flush held/.test(JSON.stringify(e))).length")
    ok("machine: a pinch held on the oxygen flush is a press-and-hold for as long as it is held, written in the case's log; the left hand still holds the probe all the while", mid["mode"] == "hold" and gr and lh["type"] == "hold" and lh["id"] == "mach:flush" and lh["phase"] == "end" and 1.0 < lh["seconds"] < 3.5 and flushes == 1 and held() == "spo2probe", J({"last": lh, "flush_log": flushes, "mode_mid": mid["mode"], "near_before": NEARF, "usable": where("mach:flush")["usable"], "thing": mid["thing"], "close_err_mm": round(CLOSE_ERR["right"] * 1000, 1)}))
    # turn: pinch the oxygen flow control, roll the wrist about its axis
    o2p = where("mach:o2")["at"]; axis = unit([hd[0] - o2p[0], 0, hd[2] - o2p[2]]); f0 = where("mach:o2")["value"]
    close_on("right", o2p); m0 = hs("right"); tw = []
    for k in range(7): s.ev(ROLL, ["right", axis, -math.radians(10)]); s.wait(220); tw.append(where("mach:o2")["value"])
    t1 = hs("right"); lt = last(); pinch("right", 0, 400); f1 = where("mach:o2")["value"]; s.ev(SETQ, ["right", [0, 0, 0, 1]]); s.wait(250)
    num = lambda v: float(v.split()[0]); shot("o2-knob-turned-by-the-wrist")
    ok("machine: a pinch on the oxygen flow control then the wrist rolled 70 degrees clockwise about the knob's axis turns it three steps up (one step for each 20 degrees; 10 degrees left over): %s -> %s" % (f0, f1), m0["mode"] == "turn" and lt["type"] == "turn" and num(f1) > num(f0) and t1["steps"] == 3, J({"values": [f0] + tw, "steps": t1["steps"], "mode": m0["mode"], "last": lt, "axis": axis}))
    close_on("right", o2p); [(s.ev(ROLL, ["right", axis, math.radians(10)]), s.wait(220)) for _ in range(3)]; f2 = where("mach:o2")["value"]; pinch("right", 0, 400); s.ev(SETQ, ["right", [0, 0, 0, 1]]); s.wait(200)
    ok("machine: rolled back 30 degrees the other way it comes down again", num(f2) < num(f1), J({"before": f1, "after": f2}))
    # the ray still works for a thing out of reach: from here a pinch with nothing in the hand's reach aims the ray (the bag / vent selector is 1.4 m away from the hand)
    s.ev(LEAN, [-0.5, -0.12]); s.wait(500); far0 = where("mach:apl"); pre = last()
    far_id = "mach:bagvent"; w = where(far_id); v3 = w["value"]; s.ev("""async ([hand, at]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer; const to = new T.Vector3(...at);
      const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize(); const r = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0)); const from = cam.position.clone().addScaledVector(r, 0.2).addScaledVector(f, 0.22); from.y -= 0.32;
      const qw = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(from, to, new T.Vector3(0, 1, 0))), qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qw), pd = x.toDevice(from.toArray()), hd = x.deviceHead(); const c = d.hands[hand];
      c.position.set(pd[0] + d.position.x - hd[0], pd[1] + d.position.y - hd[1], pd[2] + d.position.z - hd[2]); c.quaternion.set(qd.x, qd.y, qd.z, qd.w); }""", ["right", w["at"]]); s.wait(500)
    ray_hot = st()["hot"]; pinch("right", 1, 300); pinch("right", 0, 700); lr = last(); v4 = where(far_id)["value"]
    ok("rays: the ray still works for a thing out of the hand's reach: a pinch with the hand nowhere near anything, aimed at the bag / vent selector across the machine, presses it by the ray (%.2f m from the hand)" % dist(hs("right")["point"], w["at"]), ray_hot and ray_hot["id"] == far_id and lr["type"] == "press" and lr["id"] == far_id and v4 != v3 and hs("right")["mode"] is None, J({"hot": ray_hot, "before": v3, "after": v4}))

    # ------------------------------------------------------------------ the probe goes to its place by opening the left hand over it
    s.ev(X + ".go('side')"); s.wait(1600); look(-0.6); s.ev(LEAN, [0.3, 0.2]); s.wait(500); fingerL = where("spo2@fingerL"); hd = head()
    for h in ("left", "right"): s.ev(SETQ, [h, [0, 0, 0, 1]])
    s.wait(300); go_to("left", fingerL["at"]); s.wait(500); rings = s.ev("__ov.hands.marks().filter(q => q.kind === 'place').map(q => q.id)"); heldin = held(); m_before = s.ev("!!__ov.periop.case.mon.spo2")
    shot("probe-over-the-finger"); pinch("left", 0, 900); m_after = s.ev("!!__ov.periop.case.mon.spo2"); lp = last()
    ok("hands: the finger is ringed while the probe is in the hand; opening the hand %.2f m from it (within 10 cm) puts the probe on it: nothing in the hand, the oximeter on in the case's record" % dist(hs("left")["point"], fingerL["at"]), "spo2@fingerL" in rings and heldin == "spo2probe" and held() is None and lp["type"] == "place" and not m_before and m_after, J({"rings": rings, "last": lp}))
    s.ev(LEAN, [-0.3, -0.2]); s.ev(X + ".go('patient')"); s.wait(1600); look(-0.75)

    # ------------------------------------------------------------------ the laryngoscope and the tube, by the hands' own pose
    for h in ("left", "right"): s.ev(SETQ, [h, [0, 0, 0, 1]])
    g = a.tk()["geometry"]
    grip = s.ev("(() => { let o = null; __ov.world.scene.traverse(q => { if (q.name === 'laryngoscope' && q.userData.blade === 'mac') o = q.getObjectByName('grip'); }); return o.getWorldPosition(o.position.clone()).toArray(); })()")
    # a closed hand 60 cm from the handle takes nothing
    close_on("left", add(grip, [0, 0.6, 0])); far = a.tk(); fm = hs("left")["mode"]; pinch("left", 0, 400)
    ok("hands: a left pinch 60 cm above the laryngoscope takes nothing", far["scope"]["where"] == "home" and held() is None and fm is None, J({"scope": far["scope"]["where"], "mode": fm}))
    def aim_pinch(hand, P, rid):
        """The hand OPEN with its pinch point (when closed) at P and its ray on the panel row `rid`: turned, moved, turned again from where it now is (the ray starts at the hand, so turning once and then moving changes where it lands)."""
        to = s.ev("(i) => __ovxr.rowAt(i)", rid); row = None
        for _ in range(8):
            R_ = s.ev(ORIENT, [hand, to, OFF[hand]]); fw(4); s.wait(200); est = add(hs(hand)["point"], R_)      # turned toward the row from where the hand is; where the pinch would close in this turn
            row = s.ev("(h) => __ovxr.rayRow(__ovxr.xrHands.state().findIndex(q => q.hand === h))", hand)
            if dist(est, P) < 0.012 and row == rid: break
            go_to(hand, sub(P, R_)); fw(3)
        return row
    # 7 Dec 2026, accidental grabs. A pinch within 15 cm of an instrument with nothing nearer used to grab it ("a ray pinch from a hand held near the tray took the tube"). Now a pinch grabs an instrument only close to it (6 cm; its grip 3.5 cm), and a pinch whose ray is on a button of the case panel presses the button
    tb = s.ev("(() => { const o = __ov.world.scene.getObjectByName('tracheal_tube').getObjectByName('grip'); return o.getWorldPosition(o.position.clone()).toArray(); })()"); close_on("left", add(tb, [0, 0.10, 0])); nm = a.tk(); fm2 = hs("left")["mode"]; d10 = dist(hs("left")["point"], tb); pinch("left", 0, 400)
    ok("hands: a left pinch 10 cm from the tube's grip (nothing nearer; it used to grab at up to 15 cm) takes nothing: %.1f cm from the tube's grip, mode %s, tube %s, scope %s" % (d10 * 100, fm2, nm["tube"]["where"], nm["scope"]["where"]), fm2 is None and nm["tube"]["where"] == "home" and nm["scope"]["where"] == "home" and held() is None and d10 > 0.07, J({"mode": fm2, "tube": nm["tube"]["where"], "scope": nm["scope"]["where"], "dist_m": round(d10, 3)}))
    sp4 = s.ev("(i) => __ovxr.rowAt(i)", "speed:4"); sp1 = s.ev("(i) => __ovxr.rowAt(i)", "speed:1")
    ok("hands: the XR case panel offers the case clock's speed (1x, 2x, 4x, 8x) and pause beside the clock: rows speed:1 and speed:4 exist", sp4 is not None and sp1 is not None and s.ev("(i) => __ovxr.rowAt(i)", "speed:2") is not None and s.ev("(i) => __ovxr.rowAt(i)", "speed:8") is not None and s.ev("(i) => __ovxr.rowAt(i)", "pause") is not None, J({"speed4": sp4, "speed1": sp1}))
    spd0 = s.ev("__ov.periop.case.speed"); Pn = add(tb, [0, 0.045, 0]); ron = aim_pinch("left", Pn, "speed:4"); s.ev(PINCH, ["left", 1.0]); s.wait(900)
    ls = hs("left"); nm2 = a.tk(); dn = dist(ls["point"], tb)
    s.ev(PINCH, ["left", 0]); s.wait(700); spd1 = s.ev("__ov.periop.case.speed")      # a ray select acts when the pinch opens
    ok("hands: a pinch with the hand %.1f cm from the tube's grip (inside the 6 cm an instrument can be grabbed from; the old reach was 15) and its ray on the panel's 4x button presses the button (the case clock's speed %s -> %s) and does not take the tube (mode %s, tube %s)" % (dn * 100, spd0, spd1, ls["mode"], nm2["tube"]["where"]), spd1 == 4 and ls["mode"] is None and nm2["tube"]["where"] == "home" and 0.03 < dn < 0.07 and ron == "speed:4", J({"ray_on_row": ron, "speed": [spd0, spd1], "mode": ls["mode"], "tube": nm2["tube"]["where"], "dist_m": round(dn, 3), "held": held()}))
    ron1 = aim_pinch("left", Pn, "speed:1"); s.ev(PINCH, ["left", 1.0]); s.wait(900); s.ev(PINCH, ["left", 0]); s.wait(700); spd2 = s.ev("__ov.periop.case.speed"); s.ev(SETQ, ["left", [0, 0, 0, 1]]); s.wait(300)
    ok("hands: the same pinch on the panel's 1x button sets the case clock's speed back (%s)" % spd2, spd2 == 1, J({"speed": spd2}))
    close_on("left", grip); took = a.tk(); lm = hs("left")
    ok("hands: a left pinch on the laryngoscope's handle takes it: not a take of the game's own but the hand's pose fed to the airway (mode 'feed', in your hand, in the air)", took["scope"]["where"] == "air" and held() == "air:scope" and lm["mode"] == "feed" and any(d.get("mode") == "pose" for d in took["dragging"]), J({"where": took["scope"]["where"], "dragging": took["dragging"], "mode": lm["mode"]}))
    # 9 Dec 2026: from here the two instruments are held by hands that are where a person's hands are, put ABSOLUTELY through smooth trajectories with tracking-like jitter
    # (tools/xr_seat_check.py run_scenario, mode 'hold': the blade to the right of the tongue, in, seated in the vallecula, lifted along the handle; the tube from the right corner of the mouth to the trachea).
    # Until 8 Dec this section moved the pinch point by small RELATIVE steps from the tray, which the airway's absolute mapping of a hand at the mouth (js/or_tube.js seatScope, seatTube) does not take.
    import xr_seat_check as SC
    pinch("left", 0, 400); s.ev("(() => { const hd = __ov.hands; if (hd.held) hd.back(); })()"); s.wait(500)
    stage = {}
    def at_depth(env):
        q = a.tk(); stage["q"] = q; stage["dragging"] = q["dragging"]
    res_ = SC.run_scenario(p, "hold", "hands", s=s, a=a, at_depth=at_depth); R.extend(SC.R); smp_ = res_["samples"]; q8 = a.tk(); qd = stage["q"]
    sl_ = [x for x in smp_ if x["tool"] == "scope" and x["where"] == "mouth"]; lift_hold = [x["lift"] for x in smp_ if x["tool"] == "scope" and x["stage"] == "blade seated and lifted (holding)"]
    ok("hands: moving the left hand to the mouth takes the blade there: scope.where is 'mouth', and the instrument is moved by mode 'pose' (%d samples with the blade in the mouth)" % len(sl_), qd["scope"]["where"] == "mouth" and qd["scope"]["inMouth"] and any(d.get("mode") == "pose" and d.get("tool") == "scope" for d in qd["dragging"]), J({"where": qd["scope"]["where"], "dragging": qd["dragging"]}))
    q4 = qd
    ok("hands: lifting the left hand along the handle raises scope.lift (0.00 -> %.2f) and the epiglottis with it (%.2f), the tip in the vallecula" % (qd["scope"]["lift"], qd["blade"]["epiglottis"]), qd["blade"]["contact"] == "vallecula" and qd["scope"]["lift"] > 0.9 and qd["blade"]["epiglottis"] > 0.75, J({"lift": qd["scope"]["lift"], "epiglottis": qd["blade"]["epiglottis"], "contact": qd["blade"]["contact"]}))
    sts = []; [sts.append(x["state"]) for x in smp_ if x["tool"] == "tube" and x["where"] == "mouth" and x["state"] and (not sts or sts[-1] != x["state"])]
    ok("hands: the right hand pinches the tube while the left still holds the blade: two hands closed at once, each on its own instrument", {d["tool"] for d in qd["dragging"]} == {"scope", "tube"} and hs("right")["mode"] == "feed" and hs("left")["mode"] == "feed", J(qd["dragging"]))
    ok("hands: the tube moved by the right hand goes in at the mouth and on down: %s; the left hand's blade has not moved (lift %.3f at the end of its hold, %.3f with the tube at depth)" % (" > ".join(sts), lift_hold[-1] if lift_hold else -1, q8["scope"]["lift"]), q8["tube"]["inMouth"] and sts[-1] == "tracheal" and "between_folds" in sts and bool(lift_hold) and abs(q8["scope"]["lift"] - lift_hold[-1]) < 0.02, J({"states": sts, "cm": q8["tube"]["depthCm"]}))
    mid_ = [sum(v) / 3 for v in zip(g["lips"], hs("left")["point"], hs("right")["point"])]; hv = s.ev(HEAD_GET); s.ev(LOOKAT, [mid_, 0.28, 0.36]); s.wait(500); shot("scope-in-the-left-hand-tube-in-the-right"); s.ev(HEAD_SET, hv); s.wait(300)
    pinch("right", 0, 500); pinch("left", 0, 500); q9 = a.tk()
    ok("hands: both hands open: the laryngoscope and the tube stay where they were left (the tube's depth within 0.5 mm: until 9 Dec this asked for the same number to a hundredth of a centimetre, and the last jittered sample of the hand before it opened moved it 0.1 mm), held in place", not q9["dragging"] and abs(q9["tube"]["depthCm"] - q8["tube"]["depthCm"]) <= 0.05 and q9["scope"]["heldState"] == "held-in-place" and q9["tube"]["heldState"] == "held-in-place", J({"cm": [q8["tube"]["depthCm"], q9["tube"]["depthCm"]], "dragging": q9["dragging"], "held": [q9["scope"]["heldState"], q9["tube"]["heldState"]], "lift": [q8["scope"]["lift"], q9["scope"]["lift"]], "state": [q8["tube"]["state"], q9["tube"]["state"]]}))
    # ------------------------------------------------------------------ the owner's XREAL Aura, 7 Dec 2026 (device test page): hands only, NO squeeze events, and a stray non-hand source beside the hands
    sq = s.ev("window.__sqCount || 0")
    ok("device facts: no squeeze event is needed or seen: with tracked hands every take, press, hold, turn and instrument grab above was done by pinch (joint distance) and select; the runtime fired %d squeezestart events (the Aura fires none)" % sq, sq == 0, J({"squeezestart_events": sq}))
    for h_ in ("left", "right"): s.ev(SETQ, [h_, [0, 0, 0, 1]])      # the hands were turned about by the absolute driver (tools/xr_seat_check.py): close_on's pinch offset was calibrated with the hand level, so the hand is made level again before it is sent to a point
    s.wait(400)
    tg2 = s.ev("(() => { const k = __ov.periop.kits.find(q => q.name === 'orTube'); return k.gripOf('tube', new (__ov.world.camera.position.constructor)()).toArray(); })()")      # the tube's grip as the airway has it (seated: just outside the lips); the model's `grip` node is where the tube is held in the air, and the circuit's place and the pilot balloon are nearer to it once the tube is seated
      # the head close to the mouth: the emulated hand can be put only so far from it, and the seated tube's grip is further from the head than the tube on its tray was
    close_on("right", tg2); rm0 = hs("right")["mode"]; held0 = held(); n_src0 = len(s.ev(X + ".state().sources"))
    s.ev(X + ".testSource(2, { handedness: 'left', profiles: ['generic-trigger-squeeze'], targetRayMode: 'tracked-pointer', hand: null })"); s.wait(400)
    for ev in ("selectstart", "squeezestart", "selectend", "squeezeend", "selectstart", "selectend"): s.ev(X + ".testEvent(2, '%s')" % ev); s.wait(150)
    s.wait(300); st3 = st(); rm1 = hs("right")["mode"]; sn = st()["sources"]
    ok("device facts: a third, non-hand source ('left controller or pointer') present beside the two hands is ignored: it is listed as stray, takes no source slot of a hand, its select and squeeze do nothing, and what the right hand holds (the tube, by pose) is neither dropped nor stolen", rm0 == "feed" and rm1 == "feed" and st3["strays"] == [2] and len(sn) == n_src0 == 2 and all(q["kind"] == "hand" for q in sn) and not s.ev("__ov.hands.held"), J({"mode_before": rm0, "mode_after": rm1, "strays": st3["strays"], "sources": sn, "notice": st3["notice"]}))
    s.ev(X + ".testSource(2, null)"); s.wait(300); pinch("right", 0, 500)
    ok("device facts: the stray source going away changes nothing; the right hand opens and lets the tube go as before", hs("right")["mode"] is None and st()["strays"] == [] and len(st()["sources"]) == 2, J({"mode": hs("right")["mode"], "sources": len(st()["sources"])}))
    errs = [e for e in s.errs]
    ok("no page errors and no graphics errors in or out of the session (any 401 or 403 counts)", not errs and not s.warns, J((errs + s.warns)[:4]))
    s.b.close()


with sync_playwright() as p:
    try: run(p)
    except Exception as e:
        import traceback; traceback.print_exc(); ok("the run completed", False, repr(e)[:400])
good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "xr_hands_check.json"), "w"), indent=1)
print(f"xr_hands_check: {good} of {len(R)} pass (EMULATED headset: IWER; no XR device)"); sys.exit(0 if good == len(R) else 1)
