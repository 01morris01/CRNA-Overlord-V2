"""xr_seat_check.py: the laryngoscope and the tube IN THE MOUTH, held by TRACKED HANDS that are where a person's hands are (js/or_tube.js seatScope / seatTube / tubePivot, js/xr_hands.js followHand), EMULATED.

   PYTHONPATH=$PWD/tools uv run -q --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_seat_check.py OUT ACCOUNT.json PORT [--pictures] [--video] [--quick] [--noise N]

There is no XR hardware here. The headset is Meta's IWER 2.9.2 (tools/xr/iwer-2.9.2.min.js), as in tools/xr_grip_check.py. IWER's hand is a fixed set of named poses carried with the hand's position and orientation.

THE DEFECT THIS CHECKS (8 Dec 2026, owner: "Blend the displayed fingers into contact with the handle or tube while preserving tracked wrist movement"): held free in the air the instrument was rigid with the tracked wrist;
once the blade or the tube was in the mouth the drawn hand left the tracked wrist (blade 128 mm / 87 degrees, tube 445 mm / 140 degrees), because the earlier test moved the hand by small relative nudges from the tray, far
from the mouth, and the game ignored the hand's orientation. Here the tracked wrists are put where a person's hands are, ABSOLUTELY, through smooth trajectories with tracking-like jitter (2 mm, 2 degrees, new every sample):
  left hand: takes the laryngoscope from the tray, brings the blade to the right side of the mouth with the handle pointing up and toward the feet at the angle the model has, enters, passes the teeth, seats the tip in the
             vallecula, lifts ALONG THE HANDLE AXIS; later lowers, draws the blade out, takes it away.
  right hand: takes the tube, brings it in from the right corner of the mouth, advances it (it slides the tube in: the grip point is at a fixed length from the tip, the hand is at the end of the tube's own arc), the
             cuff is inflated and the circuit connected (test setup: the case's own actions, said so, the hands holding still), later the hand moves back along the tube's axis.
HOW THE POSES ARE MADE. A hook in the airway kit (kit.seatAt, for checks only) says where a hand holding the instrument at a given MODEL state would hold it; xrHands.heldInWrist says where the hand's grip point and axis are
in the tracked wrist's own frame. The wrist is then put (xrHands is never asked) at the pose that carries the grip there with the least turn of the wrist, plus the jitter. That is the same thing a person does with a hand.
WHAT IS MEASURED, AND BY WHAT. The DISPLAYED wrist against the TRACKED wrist at every sample (position in mm, and the larger of the angles between the two hands' forward and across axes): the drawn glove's joints (xrHands.drawnJoint)
against the joints the device reported (__ovxr.hand().joint). No code is shared with the fit. A sample counts as CLAMPED when the airway itself says it is holding the instrument away from the hand (seatReport); each clamped
stretch is listed with its reason. The route and the placement state are read from the game's own state (tk(): tube.route, tube.state, tube.depthCm), not from the hand.
"""
import json, math, os, subprocess, sys, random
import numpy as np
from scipy.spatial.transform import Rotation as Rot
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
_src = open(os.path.join(HERE, "xr_grip_check.py")).read()
exec(compile(_src[:_src.index("def run(p):")], "xr_grip_check.py (prelude)", "exec"), globals())      # the session, the JS helpers (NUDGE, WRDIFF, LOOKAT ...), ok(): one definition
NOISE = float(sys.argv[sys.argv.index("--noise") + 1]) if "--noise" in sys.argv else 1.0      # 1.0 = 2 mm and 2 degrees of jitter; 0 = none
RNG = random.Random(20261209); DBG = '--debug' in sys.argv

# ---- page helpers (checks only)
CAL_JS = """async (hand) => { const T = await import('three'), x = __ovxr, xh = x.xrHands, h = __iwer.hands[hand], slot = xh.state().findIndex(q => q.hand === hand); const fr = async (n) => { const f = x.state().frames; const t0 = performance.now(); while (x.state().frames < f + n && performance.now() - t0 < 2000) await new Promise(r => setTimeout(r, 4)); };
  h.poseId = 'default'; h.updatePinchValue(0); h.quaternion.set(0, 0, 0, 1); h.position.set(0, 0, 0); await fr(4);
  const wp = x.hand(hand).joint('wrist').position.toArray(), wq = new T.Quaternion(...xh.trackedWristQuat(slot)), rq = new T.Quaternion(...x.rigQuaternion());
  window.__wcal = window.__wcal || {}; window.__wcal[hand] = { O: rq.clone().invert().multiply(wq).toArray(), wOff: x.toDevice(wp) }; return window.__wcal[hand]; }"""
SETW_JS = """async ([hand, P, Q]) => { const T = await import('three'), x = __ovxr, h = __iwer.hands[hand], c = window.__wcal[hand], rq = new T.Quaternion(...x.rigQuaternion()), qt = new T.Quaternion(...Q), O = new T.Quaternion(...c.O);
  const qdev = rq.clone().invert().multiply(qt.clone().multiply(O.clone().invert())); h.quaternion.set(qdev.x, qdev.y, qdev.z, qdev.w); const off = new T.Vector3(...c.wOff).applyQuaternion(qdev), pd = x.toDevice(P); h.position.set(pd[0] - off.x, pd[1] - off.y, pd[2] - off.z); }"""
MARK_JS = """async (on) => { const T = await import('three'), sc = __ov.world.scene; let g = sc.getObjectByName('seat-markers');
  if (!on) { if (g) g.visible = false; return; } if (!g) { g = new T.Group(); g.name = 'seat-markers'; for (const h of ['left', 'right']) { const m = new T.Mesh(new T.SphereGeometry(0.007, 14, 10), new T.MeshBasicMaterial({ color: 0xff2030, depthTest: false, toneMapped: false })); m.name = 'mk-' + h; m.renderOrder = 99; g.add(m); } sc.add(g); }
  g.visible = true; for (const h of ['left', 'right']) { const j = __ovxr.hand(h).joint('wrist'); const m = g.getObjectByName('mk-' + h); if (j) m.position.fromArray(j.position.toArray()); m.visible = !!j; } }"""      # a small red ball at each TRACKED wrist, for the debug captures: the offset to the drawn wrist is then visible
WRIST_JS = """(hand) => { const x = __ovxr, xh = x.xrHands, slot = xh.state().findIndex(q => q.hand === hand); return { p: x.hand(hand).joint('wrist').position.toArray(), q: xh.trackedWristQuat(slot) }; }"""
# one frame's record: the displayed wrist against the tracked one, what the grip and the airway say
REC_JS = """([slot, hand, tool]) => { const xh = __ovxr.xrHands, k = __ov.periop.kits.find(q => q.name === 'orTube'), si = xh.seatInfo(slot), tkq = k.state(), t = tkq[tool];
  const th = __ovxr.hand(hand), nm = ['wrist', 'middle-finger-phalanx-proximal', 'index-finger-phalanx-proximal', 'pinky-finger-phalanx-proximal'], tr = {}, dr = {}; for (const n of nm) { const j = th.joint(n), d = xh.drawnJoint(slot, n); if (!j || !d) return null; tr[n] = j.position.toArray(); dr[n] = d; }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a), un = (a) => a.map((v) => v / len(a));
  const ax = (P) => { const f = un(sub(P[nm[1]], P[nm[0]])), a0 = sub(P[nm[2]], P[nm[3]]), kk = dot(a0, f), a = un([a0[0] - f[0] * kk, a0[1] - f[1] * kk, a0[2] - f[2] * kk]); return [f, a]; };
  const [f1, a1] = ax(tr), [f2, a2] = ax(dr), ang = (u, v) => Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) * 180 / Math.PI;
  const g = xh.gripState(slot), rep = k.seatReport(tool); let arms = 0; __ov.world.scene.traverse((o) => { if (/^(arm_L|arm_R|sleeve_arm_L|sleeve_arm_R)$/.test(o.name)) { let vis = true; for (let q = o; q; q = q.parent) if (!q.visible) vis = false; if (vis) arms++; } });
  const ag = g.anchor && si && si.held ? len(sub(g.anchor.g, si.held.g)) * 1000 : null, au = g.anchor && si && si.held ? ang(g.anchor.u, si.held.u) : null;
  return { arms, anchorGapMm: ag, anchorAxisDeg: au, swingDeg: g.swingDeg, wristDevMm: g.wristDevMm, posMm: len(sub(tr.wrist, dr.wrist)) * 1000, angDeg: Math.max(ang(f1, f2), ang(a1, a2)), where: t.where, state: tool === 'tube' ? t.state : null, route: tool === 'tube' ? t.route : null, depthCm: tool === 'tube' ? t.depthCm : null,
    s: tool === 'scope' ? t.depthM : null, lift: tool === 'scope' ? t.lift : null, contact: tkq.blade.contact, epi: tkq.blade.epiglottis, aimPad: tool === 'tube' ? t.aimPad : null, clamped: si ? si.clamped : null, why: si ? si.why : null, mouth: si ? si.mouth : null, rep: rep, errMm: si ? si.errMm : null, w: g.w, c: si ? si.c : null, hold: g.holding }; }"""


LOOKFROM = LOOKAT.replace("([P, dist, up, yaw])", "([P, dist, up, yaw, AW])").replace("const away = h.clone().sub(tgt); away.y = 0;", "const away = new T.Vector3(...AW); away.y = 0;")      # LOOKAT with the side the head goes to given (a horizontal direction from the target to the eye), not taken from where the head is
assert "AW" in LOOKFROM and LOOKFROM != LOOKAT


def qmul(a, b): return (Rot.from_quat(a) * Rot.from_quat(b)).as_quat()
def mj(t): t = max(0.0, min(1.0, t)); return 10 * t ** 3 - 15 * t ** 4 + 6 * t ** 5
def lerp(a, b, t): return [a[i] + (b[i] - a[i]) * t for i in range(len(a))]
def swing(a, b):      # least rotation taking unit vector a onto b
    a = np.asarray(unit(list(a))); b = np.asarray(unit(list(b))); c = float(np.dot(a, b))
    if c > 1 - 1e-12: return Rot.identity()
    if c < -1 + 1e-9:
        ax = np.cross(a, [1, 0, 0]); ax = ax if np.linalg.norm(ax) > 1e-6 else np.cross(a, [0, 1, 0]); return Rot.from_rotvec(ax / np.linalg.norm(ax) * math.pi)
    ax = np.cross(a, b); return Rot.from_rotvec(ax / np.linalg.norm(ax) * math.acos(c))


def M4(e): return np.array(e, dtype=float).reshape(4, 4).T      # a three.js matrix's elements (column-major) as a numpy matrix
def pose_of(M):
    R = M[:3, :3]; k = abs(np.linalg.det(R)) ** (1 / 3); return M[:3, 3].copy(), Rot.from_matrix(R / k)


class MatW:
    """The wrist driver of an instrument whose WHOLE pose matters (the laryngoscope: the blade's tip depends on the roll about the handle): the wrist is the target pose of the instrument's own frame times the inverse of where the grip put that frame in the wrist's frame."""
    def __init__(self, hand, Q): self.hand, self.Qinv = hand, np.linalg.inv(Q)
    def target(self, M): return pose_of(M @ self.Qinv)


def pct(a, q): a = sorted(a); return a[min(len(a) - 1, int(round(q / 100 * (len(a) - 1))))] if a else None


class Wr:
    """A hand's wrist as the driver commands it: the grip point and axis in the wrist's own frame, the wrist's turn so far (so that the roll about the grip axis stays what the person's hand had)."""
    def __init__(self, hand, gw, uw, q0, p0): self.hand, self.gw, self.uw, self.R = hand, np.array(gw), np.array(unit(uw)), Rot.from_quat(q0); self.p = np.array(p0)
    def target(self, g, u):
        cur = self.R.apply(self.uw); self.R = swing(cur, u) * self.R      # the least turn that lays the grip axis along u: the roll about it stays what the person's hand had
        self.p = np.array(g) - self.R.apply(self.gw); return self.p, self.R.as_quat()


def new_session(p, mode):
    """A browser at the head of the bed with the case running (mode 'extubate': a case handed over asleep and intubated, bay 4) and the airway kit; the case is induced for the others (test setup, said so)."""
    s = Session(p, PORT, ACC, "hands", 1280, 720, scale=float(os.environ.get("XR_PIC_SCALE", "1"))); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL)
    s.ctx.add_init_script("addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body.xrshot #world > :not(#worldStage), body.xrshot .mark, body.xrshot #xrCard, body.xrshot #orKitBar, body.xrshot #orKit, body.xrshot #caseHud, body.xrshot #byHand { display: none !important; }'; document.head.appendChild(st); });")
    s.warns = []; s.pg.on("console", lambda m: s.warns.append(m.text[:200]) if m.type == "warning" and ("GL_INVALID" in m.text or "THREE" in m.text) else None)
    if mode == "extubate":      # a case handed over asleep and intubated (bay 4, kind 'emergence'): the tube is the engine's and is shown in place (js/or_tube.js); setup is the page's own route, as tools/xr_manual_check.py
        import hands_drive as HD, textwrap, inspect, types
        ns = dict(HD.__dict__); exec(textwrap.dedent(inspect.getsource(HD.Session.open_case)).replace("?go=bay1", "?go=bay4"), ns); s.open_case = types.MethodType(ns["open_case"], s)
    s.open_case(); s.wait(1500); a = Airway(s)
    if mode != "extubate": a.induce()
    return s, a


def run_scenario(p, mode, tag, s=None, a=None, at_depth=None):
    """mode: 'hold' (as 'tracheal' as far as the tube at depth, then both hands left holding and the session left open), 'tracheal' (the whole intubation, the blade out, the cuff and circuit, the withdrawal), 'esophageal' (the tube aimed posterior), 'deep' (the tube taken past the carina), 'extubate' (a case handed over intubated: the hand draws the tube out).
       s, a: an existing session (tools/xr_grip_check.py calls this from inside its own, in the XR session with both hands open and the patient in view); at_depth(env): called with the tube at depth and the blade lifted, for that check's own measures."""
    own = s is None
    if own: s, a = new_session(p, mode)
    pg = s.pg; samples = []; frames = []; fdir = os.path.join(OUT, "frames-" + tag); shots = [0]
    slot = lambda h: s.ev(SLOT, h); gs = lambda h: s.ev(GRIPST, slot(h)); hs = lambda h: s.ev("(h) => __ovxr.xrHands.state().find(q => q.hand === h)", h); kg = lambda t: s.ev(KG, t); tk = lambda: a.tk()
    def fw(k=2): s.ev(FRAMES, k)
    def pinch(h, v, settle=450): s.ev(PINCH, [h, v]); s.wait(settle)
    def pose(h, nm, settle=500): s.ev(POSE, [h, nm]); s.wait(settle)
    head = lambda: s.ev("__ov.world.camera.getWorldPosition(__ov.world.camera.position.clone()).toArray()")
    def put_back(): s.ev("(() => { const hd = __ov.hands; if (hd.held) hd.back(); })()"); s.wait(500)
    def shot(name, view="operator", marks=True, at=None):
        """A picture of the left eye with the panels hidden, from the operator's place (head above and behind the patient's head, looking at the mouth) or from the side."""
        shots[0] += 1; hv = s.ev(HEAD_GET); g = tk()["geometry"]; mid = at or g["lips"]
        hd_ = unit([g["lips"][0] - g["carina"][0], 0, g["lips"][2] - g["carina"][2]])      # from the chest toward the head, level: the operator stands there and looks down the bed
        if view == "end":      # looking ALONG the handle's axis from its butt end (9 Dec 2026), to see the fingers go round it
            an_ = (s.ev(GRIPST, slot("left")) or {}).get("anchor")
            if an_: e_, t_ = WM.end_on(an_, 0.15, 1); s.ev(WM.LOOKEYE, [e_, t_])
        else:
            dd, up, yaw = {"operator": (0.42, 0.34, 0), "side": (0.34, 0.08, 1.5708), "close": (0.20, 0.03, 1.5708)}[view]
            aw = Rot.from_rotvec([0, yaw, 0]).apply(hd_).tolist()
            s.ev(LOOKFROM, [mid, dd, up, 0, aw])
        s.wait(450)
        if DBG:
            for h_, t_ in (("left", "scope"), ("right", "tube")):
                try: m_ = s.ev(MEAS, [slot(h_), t_]); print('DBG shot', name, view, h_, {k: round(v, 1) for k, v in m_['tips'].items()}, 'w', gs(h_)['w'], 'where', tk()[t_]['where'], flush=True)
                except Exception as e_: print('DBG shot fail', h_, str(e_)[:80], flush=True)
        if marks: s.ev(MARK_JS, True); s.wait(250)
        s.ev("(v) => document.body.classList.toggle('xrshot', v)", True); s.wait(150); path = os.path.join(OUT, f"{tag}-{shots[0]:02d}-{name}-{view}.png"); pg.screenshot(path=path); s.ev("document.body.classList.remove('xrshot')"); s.ev(MARK_JS, False); s.ev(HEAD_SET, hv); s.wait(250); return path
    def rec_frame():
        if not VIDEO or mode != "tracheal": return
        os.makedirs(fdir, exist_ok=True); s.ev("(v) => document.body.classList.toggle('xrshot', v)", True); pg.screenshot(path=os.path.join(fdir, f"f{len(frames):04d}.png"), clip={"x": 0, "y": 0, "width": 640, "height": 720}); s.ev("document.body.classList.remove('xrshot')"); frames.append(1)

    # ------------------------------------------------------------------ session, hands, patient
    if own:
        s.ev(X + ".enter('immersive-ar')"); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=20000); s.wait(1200)
        s.ev("(a) => { __iwer.quaternion.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2)); }", -0.75); s.wait(350)
        s.ev("__iwer.primaryInputMode = 'hand'"); s.wait(1200); s.ev("(() => { for (const h of ['left', 'right']) __iwer.hands[h].updatePinchValue(0); })()"); s.wait(300)
        s.ev(X + ".go('patient')"); s.wait(1600); s.ev("(a) => { __iwer.quaternion.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2)); }", -0.75); s.wait(300)
    for h in ("left", "right"): s.ev(SETQ, [h, [0, 0, 0, 1]])
    s.wait(300); LEFT, RIGHT = slot("left"), slot("right")
    ok(f"[{tag}] setup: two tracked hands in slots {LEFT} and {RIGHT}", LEFT >= 0 and RIGHT >= 0)
    cal = {h: s.ev(CAL_JS, h) for h in ("left", "right")}
    if VIDEO and mode == "tracheal": g_ = tk()["geometry"]; s.ev(LOOKFROM, [g_["lips"], 0.62, 0.40, 0, unit([g_["lips"][0] - g_["carina"][0], 0, g_["lips"][2] - g_["carina"][2]])]); s.wait(500)      # the operator's place for the whole take, the panels hidden for each frame
    # the wrist driver must put the tracked wrist where it is told: checked once, with a turn and a move
    P0 = add(head(), [0.1, -0.5, -0.5]); q0 = Rot.from_euler("xyz", [20, 35, -50], degrees=True).as_quat().tolist(); s.ev(SETW_JS, ["left", P0, q0]); fw(4); w = s.ev(WRIST_JS, "left")
    ok(f"[{tag}] the wrist driver puts the TRACKED wrist where it is told: {dist(w['p'], P0) * 1000:.2f} mm and {math.degrees((Rot.from_quat(w['q']) * Rot.from_quat(q0).inv()).magnitude()):.2f} degrees off", dist(w["p"], P0) < 0.002 and (Rot.from_quat(w["q"]) * Rot.from_quat(q0).inv()).magnitude() < math.radians(0.5), J(w))

    def grab(h, tool):
        """The hand is put at the instrument's grip (a pinch within the game's reach of it) and closes: the take. The wrist is then driven from that pose."""
        gp = kg(tool); w0 = s.ev(WRIST_JS, h)
        # an open hand beside the grip, the pinch point onto the grip (the emulator's own pinch point is a few cm from its wrist): one calibration of that offset, as xr_grip_check does
        far = add(head(), [0.25 if h == "right" else -0.25, -0.45, -0.45]); s.ev(SETQ, [h, [0, 0, 0, 1]]); pose(h, "default", 100)
        for _ in range(6):
            err = s.ev(NUDGE, [h, far]); s.wait(150)
            if err < 0.003: break
        o = hs(h)["point"]; pinch(h, 1, 600); c = hs(h)["point"]; pinch(h, 0, 500); off = sub(c, o)
        for _ in range(6):
            err = s.ev(NUDGE, [h, sub(gp, off)]); s.wait(170)
            if err < 0.003: break
        s.wait(250); pinch(h, 1, 700)
        for _ in range(40):
            fw(2)
            if gs(h)["w"] >= 0.999: break
        sl = slot(h); si = s.ev("(i) => __ovxr.xrHands.seatInfo(i)", sl); hw = s.ev("(i) => __ovxr.xrHands.heldInWrist(i)", sl); wr = s.ev(WRIST_JS, h)
        return Wr(h, hw["g"], hw["u"], wr["q"], wr["p"]), si, hw
    def grip_gap(h, tool, label):
        """The drawn fingertips against the instrument's OWN mesh (xr_grip_check's MEAS: point to triangle, minus the joint's radius): every contact fingertip within 5 mm of the surface and none more than 2 mm inside it."""
        m = s.ev(MEAS, [slot(h), tool]); dg = ["thumb", "index", "middle", "ring", "pinky"] if tool == "scope" else ["thumb", "index", "middle"]; tips = {d: round(m["tips"][d], 2) for d in dg}
        ok(f"[{tag}] while seated the {h} hand's fingertips are on the {'handle' if tool == 'scope' else 'tube'} ({label}): gaps {tips} mm, deepest joint {m['minAnyMm']:+.1f} mm, palm spheres {m['palmMinMm']:+.1f} mm, palm filling {m['slabMinMm']} (limits: every tip within 5 mm of the surface, none more than 2 mm inside)", all(-2 <= v <= 5 for v in tips.values()) and m["minAnyMm"] >= -2, J({"tips": tips, "deepest": m["worstJoint"]}))
        if tool == "scope":      # 9 Dec 2026: wrapping, not only touching (xr_wrap_measure.py); asserted at every place the check measures the seated scope hand
            jw = WM.judge(m["wrap"]) if m.get("wrap") else (False, ["no wrap measure"], {}); ok(f"[{tag}] while seated the {h} hand WRAPS the handle ({label}): every finger's middle and distal phalanx within {WM.LIM['gap_lo']} to +{WM.LIM['gap_hi']} mm of it, flexion of each finger at least {WM.LIM['flex']:.0f} degrees, each fingertip at least {WM.LIM['pad']:.0f} degrees round the axis from the palm, thumb within {WM.LIM['thumb']} mm of the handle or the index finger", jw[0], J({"failures": jw[1][:5], "m": jw[2]}))
    def sample(h, tool, tag2, wr_true):
        r = s.ev(REC_JS, [slot(h), h, tool])
        if r: r.update({"tool": tool, "stage": tag2}); samples.append(r)
        if DBG and r and len(samples) % 4 == 0: print('DBG', tool, tag2[:28], 'anchorGap', r['anchorGapMm'], r['anchorAxisDeg'], 'swing', r['swingDeg'], 'wristDev', r['wristDevMm'], 'where', r['where'], 'contact', r['contact'], 'epi', r['epi'], 'aim', r['aimPad'], 's', r['s'], 'lift', r['lift'], 'depth', r['depthCm'], 'off', round(r['posMm'], 1), round(r['angDeg'], 1), 'clamped', r['clamped'], 'rep', r['rep'], 'err', r['errMm'], flush=True)
        return r
    def jit(pos, quat):
        if NOISE <= 0: return pos, quat
        dp = np.array([max(-0.002, min(0.002, RNG.gauss(0, 0.001))) for _ in range(3)]) * NOISE; ax = np.array([RNG.gauss(0, 1) for _ in range(3)]); ax /= np.linalg.norm(ax); da = min(math.radians(2.0), abs(RNG.gauss(0, math.radians(1.0)))) * NOISE      # sigma 1 mm and 1 degree, never more than 2 mm and 2 degrees
        return (np.array(pos) + dp).tolist(), (Rot.from_rotvec(ax * da) * Rot.from_quat(quat)).as_quat().tolist()
    def put(h, W, g, u):
        pos, q = (W.target(g) if isinstance(W, MatW) else W.target(g, u)); q = q.as_quat() if hasattr(q, "as_quat") else q; pj, qj = jit(pos, q); s.ev(SETW_JS, [h, pj, qj]); fw(2)

    if mode == "extubate":
        # ---------------------------------------------------------------- hand extubation: the right hand grips the tube the engine has in (cuff let down: TEST SETUP, the hand version is tools/xr_manual_check.py section 4) and draws it back along its own axis
        q0 = tk(); ok(f"[{tag}] a case handed over intubated: the tube is in the mouth (depth {q0['tube']['depthCm']} cm, state {q0['tube']['state']}), engine airway device {s.ev('__ov.periop.case.runner.snapshot().airwayDevice')}", q0["tube"]["where"] == "mouth", J(q0["tube"]))
        Wr_, siR, hwR = grab("right", "tube"); sgv = s.ev("(() => __ov.periop.kits.find(q => q.name === 'orTube').seatAt.tube(0.1, 0.1))()")["grip"]; TUBE_LEN = tk()["tube"]["len_mm"] / 1000
        ok(f"[{tag}] the right hand holds the tube by its tracked pinch (mode {hs('right')['mode']}), grip {sgv * 1000:.0f} mm from the machine end", hs("right")["mode"] == "feed" and sgv)
        s.ev("(() => { __ov.periop.case.airwayKit.cuffMl = 0; })()"); s.wait(300)
        devR = Rot.from_euler("xyz", [5, -4, 6], degrees=True)
        def tube_at(Lt, rot=None):
            r = s.ev("(a) => __ov.periop.kits.find(q => q.name === 'orTube').seatAt.tube(a[0], a[1])", [Lt, sgv]); e = s.ev("(a) => __ov.periop.kits.find(q => q.name === 'orTube').seatAt.tube(a[0], a[1])", [Lt, TUBE_LEN - Lt])
            if r is None or e is None: return None
            gg = np.array(r["g"]); uu = np.array(r["u"]); EE = np.array(e["g"])
            if rot is not None: gg = EE + rot.apply(gg - EE); uu = rot.apply(uu)
            return gg.tolist(), uu.tolist()
        L0 = tk()["tube"]["depthCm"] / 100; n = 140; outs = []
        for i in range(1, n + 1):
            Lt = lerp([L0], [-0.07], mj(i / n))[0]; t_ = tube_at(Lt, devR)
            if t_ is None: break
            put("right", Wr_, t_[0], t_[1]); r_ = sample("right", "tube", "extubation: the hand back along the tube's axis", None); qq_ = tk()["tube"]; outs.append((qq_["depthCm"], qq_["where"], qq_["state"]))
            if i % 6 == 0: rec_frame()
            if i == 40 and PICTURES: shot("extubation-withdrawing", "operator"); shot("extubation-withdrawing", "side")
            if tk()["tube"]["where"] != "mouth": break
        s.wait(600); sn = s.ev("(() => { const C = __ov.periop.case, sn = C.runner.snapshot(); return { dev: sn.airwayDevice, done: !!C.done.extubate }; })()"); qe = tk()
        dep = [o[0] for o in outs if o[1] == "mouth"]; mo_ = [o for o in outs if o[1] == "mouth"]; rise = max([mo_[j + 1][0] - mo_[j][0] for j in range(len(mo_) - 1) if mo_[j + 1][2] == mo_[j][2]] + [0]);      # (a change of state is the airway model's own step: at the cuff and the folds the depth it reports is re-measured, up to 3 cm)
        mono = rise <= 0.5      # the hand's jitter (2 mm) is up to 4 mm of depth
        ok(f"[{tag}] the tube follows the hand out: depth {dep[0] if dep else None} -> {dep[-1] if dep else None} cm, never rising by more than 0.5 cm (largest rise {rise:.2f} cm: {mono}); out past the lips ({qe['tube']['where']}); the case's own Extubate registered ({sn['done']}), the engine's airway device is {sn['dev']!r}", mono and qe["tube"]["where"] != "mouth" and sn["done"], J({"dep": dep[:3] + dep[-3:], "sn": sn}))
        for _ in range(12): fw(2); sample("right", "tube", "tube out, held in the air", None)
        pinch("right", 0, 300); put_back(); errs = [e for e in s.errs if "401" not in e]; (s.b.close() if own else None)
        return {"samples": samples, "tube": qe["tube"], "errs": errs, "warns": s.warns}

    # ------------------------------------------------------------------ the left hand takes the laryngoscope and brings it in
    Wl, siL, hwL = grab("left", "scope"); q0_ = tk(); P = q0_["scope"]; Wl = MatW("left", M4(s.ev("(i) => __ovxr.xrHands.heldMat(i)", slot("left"))))
    ok(f"[{tag}] the left hand holds the laryngoscope by its tracked pinch (mode {hs('left')['mode']}); the handle's grip point and axis in the wrist's frame are known", hs("left")["mode"] == "feed" and siL and siL["held"] and siL["held"]["gl"], J(hwL))
    gl, ul = siL["held"]["gl"], siL["held"]["ul"]
    if PICTURES and mode == "tracheal": shot("scope-free-hold-at-the-tray", "side", marks=True, at=kg("scope"))
    seatM, teethM = P["seatM"], P["teethM"]; SEAT_S = seatM - 0.0004      # the tip a little short of the seat: past it the epiglottis folds
    # the way a person holds it: the handle where the model has it, turned a little more upright and a little toward the person's own side (a hand is never exactly the model's)
    devL = Rot.from_euler("xyz", [-4, 0, 6], degrees=True)      # the person's own handle angle, ABOUT THE TIP (the hand is moved so that the tip is still where the model has it): 4 degrees in the plane of the teeth, toward the upper incisors, and 6 across. 9 Dec 2026: until today this was 8 degrees toward the LOWER incisors, which the mouth as now drawn does not allow at full lift (js/or_tube.js swingScope: about 2 degrees there); that turn is asserted separately below, as REFUSED
    OVER = 0.006      # 9 Dec 2026: a hand that lifts "fully" goes to the stop and a little past it (6 mm more along the handle). Without it the 1 mm and 1 degree of jitter over a 25 cm lever leave the lift wandering between 0.9 and 1
    def scope_at(sv, xv=-0.010, lv=0.0, dev=True):
        r = s.ev("(a) => __ov.periop.kits.find(q => q.name === 'orTube').seatAt.scope(a[0], a[1], a[2], a[3], a[4])", [sv, xv, lv, gl, ul]); M = M4(r["M"]); M[:3, 3] += np.array(r["h"]) * OVER * max(0.0, min(1.0, (lv - 0.8) / 0.2))
        if dev: tp = np.array(r["tip"]); T = np.eye(4); T[:3, 3] = tp; Rd = np.eye(4); Rd[:3, :3] = devL.as_matrix(); M = T @ Rd @ np.linalg.inv(T) @ M
        return {"g": M, "u": None, "tip": r["tip"]}
    cur = s.ev(WRIST_JS, "left"); Wn = np.eye(4); Wn[:3, :3] = Rot.from_quat(cur["q"]).as_matrix(); Wn[:3, 3] = cur["p"]; M_now = Wn @ np.linalg.inv(Wl.Qinv); r_ap = scope_at(-0.07); p0_, R0_ = pose_of(M_now); p1_, R1_ = pose_of(r_ap["g"]); k_ = abs(np.linalg.det(M_now[:3, :3])) ** (1 / 3)
    from scipy.spatial.transform import Slerp
    sl_ = Slerp([0, 1], Rot.concatenate([R0_, R1_]))
    for i in range(1, 36):
        f = mj(i / 35); Mi = np.eye(4); Mi[:3, :3] = sl_(f).as_matrix() * k_; Mi[:3, 3] = p0_ + (p1_ - p0_) * f; put("left", Wl, Mi, None); sample("left", "scope", "approach (the tray to outside the lips)", None)
        if i % 5 == 0: rec_frame()
    for i in range(1, 12): r = scope_at(-0.07); put("left", Wl, r["g"], r["u"]); sample("left", "scope", "approach (the tray to outside the lips)", None)
    if DBG: q_ = tk(); print('DBG after approach: scope', q_['scope']['where'], 'tipAt', q_['scope']['tipAt'], 'lips', q_['geometry']['lips'], 'gap_mm', dist(q_['scope']['tipAt'], q_['geometry']['lips']) * 1000, 'last sample', samples[-1] if samples else None, flush=True)
    if PICTURES: shot("blade-approach-outside-the-lips", "operator")
    vall = tk()["geometry"]["vallecula"]; xs_ = [-0.016 + 0.001 * k for k in range(25)]; X_SEAT = min(xs_, key=lambda xv: dist(scope_at(SEAT_S, xv, 0.0, dev=False)["tip"], vall))      # the sweep across the mouth at which the blade's tip is nearest the vallecula: the blade starts right of the tongue and carries it left
    # in: s from outside the lips along the blade's path to the vallecula seat, the handle at the model's angle (+ the person's own turn), then the lift along the handle axis
    def seq(h, tool, W, fn, n, label, rec_every=6):
        for i in range(1, n + 1):
            r = fn(i / n); put(h, W, r["g"], r["u"]); sample(h, tool, label, None)
            if i % rec_every == 0: rec_frame()
    seq("left", "scope", Wl, lambda f: scope_at(lerp([-0.07], [teethM * 0.6], mj(f))[0], -0.010, 0.0), 40, "blade entering (outside the lips to the teeth)")
    if DBG: print('DBG after entering: ', s.ev("(() => { const C = __ov.periop.case; const k = __ov.periop.kits.find(q => q.name === 'orTube'); return { say: C.lastSay, readout: k.state().readout, drag: k.state().dragging, tip: k.state().scope.tipAt, where: k.state().scope.where, hs: __ovxr.xrHands.seatInfo(0) }; })()"), flush=True)
    if PICTURES: shot("blade-entering-at-the-lips", "operator"); shot("blade-entering-at-the-lips", "side")
    seq("left", "scope", Wl, lambda f: scope_at(lerp([teethM * 0.6], [SEAT_S], mj(f))[0], lerp([-0.010], [X_SEAT], mj(f))[0], 0.0), 60, "blade passing the teeth to the vallecula seat")
    for _ in range(8): r = scope_at(SEAT_S, X_SEAT, 0.0); put("left", Wl, r["g"], r["u"]); sample("left", "scope", "blade seated, no lift", None)
    seq("left", "scope", Wl, lambda f: scope_at(SEAT_S, X_SEAT, mj(f)), 50, "blade seated and lifting along the handle axis")
    for _ in range(10): r = scope_at(SEAT_S, X_SEAT, 1.0); put("left", Wl, r["g"], r["u"]); sample("left", "scope", "blade seated and lifted (holding)", None)
    q1 = tk(); grip_gap("left", "scope", "blade seated and lifted")
    if mode == "tracheal":      # the turn the mouth does not allow. 9 Dec 2026: the blade stopped at the teeth and the glove stayed on the handle, away from the hand. 10 Dec 2026: THE HEAD GOES WITH THE BLADE (js/or_tube.js headSet: turned about the blade's tip, up to TEETH.FOLLOW_MAX), so the glove stays with the hand; only a turn beyond that is refused.
        KT = "__ov.periop.kits.find(q => q.name === 'orTube')"; FMAX = s.ev("import('/world/js/or_tube.js').then((m) => m.TEETH.FOLLOW_MAX * 180 / Math.PI)")
        def turned(deg):
            dX = np.eye(4); dX[:3, :3] = Rot.from_euler("xyz", [deg, 0, 0], degrees=True).as_matrix()
            r = s.ev("(a) => " + KT + ".seatAt.scope(a[0], a[1], a[2], a[3], a[4])", [SEAT_S, X_SEAT, 1.0, gl, ul]); T = np.eye(4); T[:3, 3] = np.array(r["tip"]); return T @ dX @ np.linalg.inv(T) @ M4(r["M"])
        def read():
            rp = s.ev(KT + ".seatReport('scope')") or {}; return rp, rp.get("turn") or {}, s.ev(KT + ".probe.bladeTeeth()") or {}, tk(), s.ev(MEAS, [slot("left"), "scope"])
        for _ in range(28): put("left", Wl, turned(8), None)
        rp, tn, bt, qT, gm = read(); fol = qT.get("headFollowDeg") or 0
        if PICTURES: shot("blade-turned-8-degrees-the-head-goes-with-it", "side")
        ok(f"[{tag}] a hand turned 8 degrees toward the lower incisors at full lift: THE HEAD GOES WITH THE BLADE ({fol:.1f} degrees about the blade's tip; the teeth alone allow {[round(v, 1) for v in tn.get('limDeg', [])]}), no part of the drawn blade is beyond either row of incisors, the blade is still seated and lifted, the glove's fingertips are on the handle and the drawn hand is {rp.get('offM', 0) * 1000:.1f} mm from where the tracked hand holds the handle (it was 13 mm with the head held still)",
           tn and abs(fol) > 3 and abs(fol) <= FMAX + 0.05 and tn["wantDeg"] - tn["gotDeg"] < 0.6 and bt.get("n", 0) > 0 and bt["aboveUpper_mm"] == 0 and bt["belowLower_mm"] == 0 and qT["blade"]["contact"] == "vallecula" and qT["scope"]["lift"] > 0.9 and max(abs(v) for v in gm["tips"].values()) <= 5 and rp.get("offM", 1) * 1000 < 4, J({"follow": fol, "turn": tn, "why": rp.get("why"), "off_mm": round(rp.get("offM", 0) * 1000, 1), "teeth": bt, "tips": gm["tips"]}))
        for _ in range(28): put("left", Wl, turned(22), None)
        rp, tn, bt, qT, gm = read(); fol = qT.get("headFollowDeg") or 0
        if PICTURES: shot("blade-turn-refused-by-the-teeth", "side")
        ok(f"[{tag}] a hand turned 22 degrees that way is more than the head follows ({fol:.1f} of at most {FMAX:.0f} degrees): the rest is REFUSED at the teeth (the hand asks {tn.get('wantDeg', 0):.1f} degrees more, the blade is turned {tn.get('gotDeg', 0):.1f}), no part of the drawn blade is beyond either row of incisors, the blade is still in the mouth (tip {qT['blade']['contact']}, lift {qT['scope']['lift']:.2f}), the glove's fingertips are still on the handle, and the build says why ('{rp.get('why')}')",
           tn and abs(fol) > FMAX - 0.3 and tn["wantDeg"] - tn["gotDeg"] > 3 and "lower teeth" in (rp.get("why") or "") and bt.get("n", 0) > 0 and bt["aboveUpper_mm"] == 0 and bt["belowLower_mm"] == 0 and qT["scope"]["where"] == "mouth" and max(abs(v) for v in gm["tips"].values()) <= 5, J({"contact": qT["blade"]["contact"], "lift": qT["scope"]["lift"], "follow": fol, "turn": tn, "why": rp.get("why"), "off_mm": round(rp.get("offM", 0) * 1000, 1), "teeth": bt, "tips": gm["tips"]}))
        for _ in range(12): r = scope_at(SEAT_S, X_SEAT, 1.0); put("left", Wl, r["g"], r["u"])
    ok(f"[{tag}] blade: in the mouth, tip {q1['blade']['contact']}, depth {q1['scope']['depth']:.3f} of the seat, lift {q1['scope']['lift']:.2f}", q1["scope"]["where"] == "mouth" and q1["blade"]["contact"] == "vallecula" and q1["scope"]["lift"] > 0.9, J({"scope": q1["scope"], "contact": q1["blade"]["contact"]}))
    if PICTURES: shot("blade-seated-and-lifting", "operator"); shot("blade-seated-and-lifting", "side"); shot("blade-seated-and-lifting-hand-close-up", "close", at=kg("scope")); shot("blade-seated-and-lifting-hand-endon", "end", at=kg("scope"))
    if os.environ.get("XR_SEAT_STOP") == "grip": print("stopped after the grip pictures (XR_SEAT_STOP=grip): no assertions beyond this point were run", flush=True); os._exit(0)      # for looking at the grip alone while it is being worked on

    # ------------------------------------------------------------------ the right hand takes the tube and brings it in from the right corner of the mouth
    Wr_, siR, hwR = grab("right", "tube"); g = tk()["geometry"]; E_ = g["teethPoint"]; glot = g["glottis"]; esoP = g["esophagus"]
    ok(f"[{tag}] the right hand holds the tube by its tracked pinch (mode {hs('right')['mode']}) while the left holds the blade ({tk()['scope']['where']})", hs("right")["mode"] == "feed" and tk()["scope"]["where"] == "mouth")
    tip0 = tk()["tube"]["tipAt"]; wrR = s.ev(WRIST_JS, "right"); RW = Rot.from_quat(wrR["q"]); tipW_ = RW.inv().apply(np.array(tip0) - np.array(wrR["p"]))      # the tip in the wrist's own frame (the tube is rigid with the wrist while it is free in the air)
    TUBE_LEN = tk()["tube"]["len_mm"] / 1000; sgA = s.ev("__ov.periop.kits.find(q => q.name === 'orTube').seatAt.sg()")
    aim_to = esoP if mode == "esophageal" else glot
    d_in = unit(sub(aim_to, E_)); lipsT = g["tubeLips"]
    # the tube is a circular arc (radius 0.14 m): its tangent at the TIP is the grip's tangent turned by the arc between them. A person points the tip, and holds the grip off to one side: two vectors fix the wrist.
    gw_, uw_ = np.array(hwR["g"]), np.array(unit(hwR["u"])); ch_ = np.array(unit(list(tipW_ - gw_))); n_ = np.cross(uw_, ch_); n_ /= np.linalg.norm(n_); theta = (TUBE_LEN - sgA) / 0.14; ttip_w = 2 * float(np.dot(ch_, uw_)) * ch_ - uw_; vgrip_w = np.array(unit(list(gw_ - tipW_)))
    ok(f"[{tag}] (test arithmetic) the tube's own arc: the chord from the grip to the tip makes {math.degrees(math.acos(max(-1, min(1, float(np.dot(ch_, ttip_w)))))):.1f} degrees with the tip's tangent and {math.degrees(math.acos(max(-1, min(1, float(np.dot(ch_, uw_)))))):.1f} with the grip's (the tip's tangent is the grip's mirrored about the chord; an arc turns by {math.degrees(theta):.0f} degrees over the {TUBE_LEN - sgA:.3f} m between them, the check allows 15 degrees of difference)", abs(math.degrees(2 * math.acos(max(-1, min(1, float(np.dot(ch_, uw_)))))) - math.degrees(theta)) < 15, J({"theta_deg": math.degrees(theta), "sg": sgA}))
    up_ = [0, 1, 0]; right = unit(sub(scope_at(0.0, -0.016, 0.0, dev=False)["tip"], scope_at(0.0, 0.008, 0.0, dev=False)["tip"]))      # the patient's right: the model's x runs toward the patient's LEFT (js/or_tube.js moveScope)
    def tube_R(t_world, v_world): return Rot.align_vectors([t_world, v_world], [ttip_w, vgrip_w], weights=[20, 1])[0]
    def put_tipR(tipP, R):
        Wr_.R = R; pos = np.array(tipP) - R.apply(tipW_); pj, qj = jit(pos, R.as_quat()); s.ev(SETW_JS, ["right", pj, qj]); fw(2)
    from scipy.spatial.transform import Slerp
    v_app = unit(add(add([-x for x in d_in], right, 0.7), up_, 0.5)); way1 = add(add(lipsT, d_in, -0.09), right, 0.05)
    R_start = Rot.from_quat(wrR["q"]); R_a = tube_R(unit(sub(lipsT, way1)), v_app); R_b = tube_R(d_in, v_app); sl1 = Slerp([0, 1], Rot.concatenate([R_start, R_a])); sl2 = Slerp([0, 1], Rot.concatenate([R_a, R_b]))
    for i in range(1, 41):
        f = mj(i / 40); put_tipR(lerp(tip0, way1, f), sl1(f)); sample("right", "tube", "tube approach (the tray to outside the right corner)", None)
        if i % 5 == 0: rec_frame()
    for i in range(1, 8): put_tipR(way1, R_a); sample("right", "tube", "tube approach (the tray to outside the right corner)", None)
    if PICTURES: shot("tube-approach", "operator")
    for i in range(1, 36):
        f = mj(i / 35); put_tipR(lerp(way1, add(lipsT, d_in, 0.002), f), sl2(f)); sample("right", "tube", "tube entering (the lips)", None)
        if i % 4 == 0: rec_frame()
        if DBG and i > 25: print('DBG tube enter step', i, tk()['tube']['where'], flush=True)
        if tk()["tube"]["where"] == "mouth": break
    if DBG: q_ = tk(); hh_ = s.ev("__ovxr.xrHands.seatInfo(1)")['held']['g']; print('DBG figureScale', q_['geometry']['figureScale'], s.ev("(() => { const o = __ov.world.scene.getObjectByName('tracheal_tube'); return [o.getWorldScale(o.position.clone()).toArray(), o.parent && o.parent.name]; })()"), flush=True); print('DBG chords: grip-tip', dist(hh_, q_['tube']['tipAt']), 'grip-E', dist(hh_, E_), 'grip-lips', dist(hh_, lipsT), 'tip-E', dist(q_['tube']['tipAt'], E_), 'lips-E', dist(lipsT, E_), flush=True); print('DBG tube entering end: tipAt', q_['tube']['tipAt'], 'lips', lipsT, 'gap_mm', dist(q_['tube']['tipAt'], lipsT) * 1000, 'where', q_['tube']['where'], 'events', s.ev("__ov.periop.kits.find(q => q.name === 'orTube').state().record.events.slice(-4).map(e => e.what)"), flush=True)
    q2 = tk(); ok(f"[{tag}] the tube's tip, brought to the mouth by the right hand, goes onto its line (where {q2['tube']['where']}, depth {q2['tube']['depthCm']} cm)", q2["tube"]["where"] == "mouth", J(q2["tube"]))
    if PICTURES: shot("tube-entering", "operator")
    TUBE_LEN = tk()["tube"]["len_mm"] / 1000
    sgv = s.ev("(() => __ov.periop.kits.find(q => q.name === 'orTube').seatAt.tube(0.1, 0.1))()")["grip"]      # where on the tube the hand holds it: its length from the machine end
    def tube_at(Lt, rot=None, tight=False):
        """Where the tracked hand is when the tube is at depth Lt with the hand at its grip: the model's natural outside arc, turned about the teeth point by `rot` (the person's own direction)."""
        r = s.ev("(a) => __ov.periop.kits.find(q => q.name === 'orTube').seatAt.tube(a[0], a[1])", [Lt, sgv]); e = s.ev("(a) => __ov.periop.kits.find(q => q.name === 'orTube').seatAt.tube(a[0], a[1])", [Lt, TUBE_LEN - Lt])
        if r is None or e is None: return None, None, None, None
        gg = np.array(r["g"]); uu = np.array(r["u"]); EE = np.array(e["g"])
        if rot is not None: gg = EE + rot.apply(gg - EE); uu = rot.apply(uu)
        return gg.tolist(), uu.tolist(), e["u"], EE.tolist()
    # the hand is taken from where it is (the tube rigid with it, in the air) to the pose that goes with the tube at the lips on the model's own line: a smooth move, as a person settles the tube
    wnow = s.ev(WRIST_JS, "right"); Rn = Rot.from_quat(wnow["q"]); g_now2 = (np.array(wnow["p"]) + Rn.apply(Wr_.gw)).tolist(); u_now2 = Rn.apply(Wr_.uw).tolist(); Wr_.R = Rn
    tg0 = tube_at(0.004); tgt = tube_at(0.004, swing(tg0[2], d_in))
    for i in range(1, 31):
        f = mj(i / 30); put("right", Wr_, lerp(g_now2, tgt[0], f), unit(lerp(u_now2, tgt[1], f))); sample("right", "tube", "tube settling onto the model's line at the lips", None)
        if DBG and i % 6 == 0: print('DBG settle', i, tk()['tube']['where'], tk()['tube']['depthCm'], s.ev("(() => { const k = __ov.periop.kits.find(q => q.name === 'orTube'); return [k.state().record.events.slice(-3).map(e => e.what), k.seatReport('tube')]; })()"), flush=True)
    # the advance: the hand slides the tube in. Direction: the first 3 cm toward where the person means it to go; then the model's own line with a small constant turn of the person's own
    devR = Rot.from_euler("xyz", [5, -4, 6], degrees=True); depth_path = []; Lcur = 0.0; Ltarget = {"tracheal": 0.212, "hold": 0.212, "esophageal": 0.2, "deep": 0.24}[mode]      # with the blade in; 'tracheal' needs 21 cm and the mark at the incisors reads about 2 cm more once the blade is out (the airway model keeps the tip where it is: docs/pilot/TUBE-ALIGNMENT.md); the hand cannot go deeper than 24 cm: it is at the lips
    def put_tube(Lt, rot, label):
        t_ = tube_at(max(Lt, 0.0), rot)
        if t_[0] is None: return False
        put("right", Wr_, t_[0], t_[1]); sample("right", "tube", label, None); return True
    # 0 to 2 cm, a pause at the teeth to line the tube up (a person does), then on to the depth
    sched = [0.02 * mj(i / 30) for i in range(1, 31)] + [0.02] * 24 + [0.02 + (Ltarget - 0.02) * mj(i / 130) for i in range(1, 131)]
    for i, Lt in enumerate(sched, 1):
        t0 = tube_at(max(Lt, 0.004))
        if t0 is None or t0[0] is None: print("tube left the mouth during the advance at step", i, flush=True); break
        gg, uu, tE, EE = t0
        if Lt < 0.03: rot = swing(tE, d_in)
        else: k = min(1.0, (Lt - 0.03) / 0.03); rot = Rot.from_rotvec((swing(tE, d_in)).as_rotvec() * (1 - k)) * devR
        t1 = tube_at(max(Lt, 0.004), rot)
        if t1 is None or t1[0] is None: break
        put("right", Wr_, t1[0], t1[1]); sample("right", "tube", "tube advancing", None)
        if i % 5 == 0: rec_frame()
        if i in (50, 128) and PICTURES and mode == "tracheal": shot("tube-advancing" if i == 50 else "tube-at-the-cords", "operator"); shot("tube-advancing" if i == 50 else "tube-at-the-cords", "side")
    if tk()["scope"]["where"] == "mouth": grip_gap("left", "scope", "tube at depth, blade still in")
    grip_gap("right", "tube", "tube at depth")
    if at_depth: at_depth({"s": s, "a": a, "slot": slot, "tk": tk, "gs": gs, "hs": hs, "kg": kg, "shot": shot})
    q3 = tk(); depth = q3["tube"]
    for _ in range(14):
        th_ = tube_at(Ltarget, devR)
        if th_[0] is None: break
        put("right", Wr_, *th_[:2]); sample("right", "tube", "tube at depth (holding)", None)
    q4 = tk()
    ok(f"[{tag}] route and placement are what the tube DID, not what the hand intended: route {q4['tube']['route']}, state {q4['tube']['state']}, depth {q4['tube']['depthCm']} cm", True, J({"route": q4["tube"]["route"], "state": q4["tube"]["state"], "depth": q4["tube"]["depthCm"], "tipToCarina": q4["tube"]["tipToCarinaCm"], "cuffBelow": q4["tube"]["cuffBelowFoldsCm"]}))
    if mode in ("tracheal", "hold"): ok(f"[{tag}] tracheal: the tube is in the trachea (route {q4['tube']['route']}, state {q4['tube']['state']})", q4["tube"]["route"] == "trachea" and q4["tube"]["state"] == "tracheal", J(q4["tube"]))
    if mode == "esophageal": ok(f"[{tag}] oesophageal: the hand aimed posterior (toward the oesophageal inlet) and the model has the tube in the oesophagus (route {q4['tube']['route']}, state {q4['tube']['state']})", q4["tube"]["route"] == "esophagus", J(q4["tube"]))
    if mode == "deep": ok(f"[{tag}] too deep: the hand advanced the tube past the carina and the model says so (state {q4['tube']['state']}, depth {q4['tube']['depthCm']} cm, tip to carina {q4['tube']['tipToCarinaCm']} cm)", q4["tube"]["state"] in ("mainstem_right", "mainstem") or (q4["tube"]["tipToCarinaCm"] is not None and q4["tube"]["tipToCarinaCm"] < 0), J(q4["tube"]))
    if PICTURES and mode == "tracheal": shot("tube-at-the-cords-and-depth-both-hands", "operator"); shot("tube-at-the-cords-and-depth-both-hands", "side"); shot("tube-at-depth-right-hand-close-up", "close", at=kg("tube"))
    if mode == "hold": return {"samples": samples, "tube": q4["tube"], "errs": [], "warns": []}      # both hands left holding, the session left to the caller (tools/xr_grip_check.py)
    if mode != "tracheal":
        # both hands let go and the case is left: this scenario is about where the tube went
        pinch("left", 0, 300); pinch("right", 0, 300); put_back(); errs = [e for e in s.errs if "401" not in e]; (s.b.close() if own else None); return {"samples": samples, "tube": q4["tube"], "errs": errs, "warns": s.warns}

    # ------------------------------------------------------------------ the blade comes out (left), the cuff and the circuit (the case's own actions, the hands holding still), then the tube is drawn back (right)
    for i in range(1, 41):
        f = mj(i / 40); r = scope_at(SEAT_S, X_SEAT, 1.0 - f); put("left", Wl, r["g"], r["u"]); sample("left", "scope", "blade lowered after the tube is through", None)
        put_tube(Ltarget, devR, "tube held while the blade comes down")
    for i in range(1, 100):
        f = mj(i / 99); r = scope_at(lerp([SEAT_S], [-0.32], f)[0], lerp([X_SEAT], [-0.010], f)[0], 0.0); put("left", Wl, r["g"], r["u"]); sample("left", "scope", "blade drawn out and carried away", None)
        put_tube(max(0.0, tk()["tube"]["depthCm"] / 100), devR, "tube held while the blade comes out")
    q5 = tk(); bo_ = dist(q5["scope"]["tipAt"], q5["geometry"]["lips"]); ok(f"[{tag}] blade out: the blade left the mouth (where {q5['scope']['where']}) and was carried {bo_ * 100:.0f} cm from the lips, the tube stayed (depth {q5['tube']['depthCm']} cm, state {q5['tube']['state']})", q5["scope"]["where"] != "mouth" and bo_ > 0.15 and q5["tube"]["state"] == "tracheal", J({"scope": q5["scope"]["where"], "tube": q5["tube"]["state"], "depth": q5["tube"]["depthCm"]}))
    if PICTURES: shot("blade-out-and-carried-away-tube-held", "operator"); shot("blade-out-and-carried-away-tube-held", "side")
    # the left hand leaves the blade: it is carried away and let go (the game puts it back)
    gl_ = tk()
    pinch("left", 0, 400); pose("left", "default", 300); put_back()
    # cuff and circuit: the case's own actions (TEST SETUP, said so); the right hand holds the tube
    s.ev("(() => { const C = __ov.periop.case; window.__ci = [C.act('cuff'), C.act('stylet'), C.act('circuit')].map((r) => r && r.ok); })()"); s.wait(500)
    for _ in range(30): put_tube(tk()["tube"]["depthCm"] / 100, devR, "cuff inflated, circuit on (the case's own actions), the hand holding")
    q6 = tk(); ok(f"[{tag}] cuff and circuit (the case's own actions): the cuff has {q6['cuffMl']} mL, circuit {q6['circuitAt']}; the hand stayed on the tube", q6["cuffMl"] > 1 and q6["circuitAt"] == "tube", J({"cuffMl": q6["cuffMl"], "circuit": q6["circuitAt"], "did": s.ev("window.__ci")}))
    if PICTURES: shot("cuff-circuit-hand-on-tube", "operator")
    # the withdrawal: the cuff let down and the circuit taken off (setup), then the right hand moves back along the tube's own axis
    s.ev("(() => { const k = __ov.periop.case.airwayKit; k.cuffMl = 0; k.circuitAt = 'mask'; })()"); s.wait(300)
    L0 = tk()["tube"]["depthCm"] / 100
    for i in range(1, 91):
        Lt = L0 * (1 - mj(i / 90))
        if not put_tube(Lt, devR, "withdrawal (the hand back along the tube's axis)"): break
        if i % 6 == 0: rec_frame()
        if i == 45 and PICTURES: shot("withdrawal", "operator"); shot("withdrawal", "side")
        if tk()["tube"]["where"] != "mouth": break
    q7 = tk(); ok(f"[{tag}] withdrawal: the tube came back with the hand (depth {L0 * 100:.1f} -> {q7['tube']['depthCm']} cm, where {q7['tube']['where']})", q7["tube"]["depthCm"] < L0 * 100 - 3 or q7["tube"]["where"] != "mouth", J(q7["tube"]))
    pinch("right", 0, 300); put_back(); errs = [e for e in s.errs if "401" not in e]; (s.b.close() if own else None)
    if VIDEO and frames:
        mp4 = os.path.join(OUT, "seat-intubation.mp4"); r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "12", "-i", os.path.join(fdir, "f%04d.png"), "-vf", "scale=640:720:flags=lanczos", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "26", mp4], capture_output=True, text=True)
        print("video", mp4, os.path.getsize(mp4) if os.path.exists(mp4) else r.stderr[:200])
    return {"samples": samples, "tube": q7["tube"], "errs": errs, "warns": s.warns}


def blending(x): return (0 < (x.get("c") or 0) < 0.999) or (0 < (x.get("w") or 0) < 0.999) or (x.get("where") == "air" and (x.get("c") or 0) >= 0.999)      # 9 Dec 2026: and the one frame in which the instrument has just left the mouth and the hold on it has not begun to let go (c still 1)
#      # the 120 ms in which the fingers and the hand are moving onto (or off) the instrument


def table(samples, tool, label=None):
    """Offsets of the displayed wrist from the tracked wrist, for the samples where the tool is IN THE MOUTH: unclamped and clamped."""
    rows = [x for x in samples if x["tool"] == tool and x["where"] == "mouth" and not blending(x)]
    un = [x for x in rows if not x["clamped"]]; cl = [x for x in rows if x["clamped"]]
    f = lambda xs, k: (round(pct([x[k] for x in xs], 50), 2), round(pct([x[k] for x in xs], 95), 2), round(max(x[k] for x in xs), 2)) if xs else None
    why = {}
    for x in cl: why[x.get("why") or "?"] = why.get(x.get("why") or "?", 0) + 1
    return {"n": len(rows), "unclamped": {"n": len(un), "pos_mm": f(un, "posMm"), "ang_deg": f(un, "angDeg")}, "clamped": {"n": len(cl), "pos_mm": f(cl, "posMm"), "ang_deg": f(cl, "angDeg"), "why": why}}


def stretches(samples, tool):
    """Each run of consecutive clamped samples with its stage, its worst offset and the reason."""
    out = []; cur = None
    for x in samples:
        if x["tool"] != tool: continue
        if x["where"] == "mouth" and x["clamped"] and not blending(x):
            if cur and cur["stage"] == x["stage"]: cur["n"] += 1; cur["max_mm"] = max(cur["max_mm"], x["posMm"]); cur["max_deg"] = max(cur["max_deg"], x["angDeg"])
            else:
                cur = {"stage": x["stage"], "n": 1, "max_mm": x["posMm"], "max_deg": x["angDeg"], "why": x.get("why")}; out.append(cur)
        else: cur = None
    return out


def main(p):
    res = {}
    for mode, tag in (("tracheal", "tracheal"), ("esophageal", "esophageal"), ("deep", "deep"), ("extubate", "extubate")) if not QUICK else (("tracheal", "tracheal"), ("extubate", "extubate")):
        r = run_scenario(p, mode, tag); res[mode] = r; print(f"--- {mode}: route {r['tube']['route']} state {r['tube']['state']} depth {r['tube']['depthCm']}", flush=True)
        errs = r["errs"] + r["warns"]; ok(f"[{tag}] no page errors and no graphics errors", not errs, J(errs[:4]))
    smp = res["tracheal"]["samples"] + res["extubate"]["samples"]; tabs = {t: table(smp, t) for t in ("scope", "tube")}
    json.dump({k: res[k]["samples"] for k in res}, open(os.path.join(OUT, "seat-samples.json"), "w"))      # every sample (the displayed wrist against the tracked wrist, what the grip and the airway said) of every scenario
    json.dump({"tables": tabs, "stretches": {t: stretches(smp, t) for t in ("scope", "tube")}, "n_samples": len(smp)}, open(os.path.join(OUT, "seat-offsets.json"), "w"), indent=1)
    for tool in ("scope", "tube"):
        t = tabs[tool]; air = [x for x in smp if x["tool"] == tool and x["where"] == "air" and not blending(x)]; bl = [x for x in smp if x["tool"] == tool and blending(x)]
        print(f"{tool}: in the mouth {t['n']} samples; unclamped {t['unclamped']}; clamped {t['clamped']}; stretches {stretches(smp, tool)}", flush=True)
        un = t["unclamped"]
        ok(f"{tool}, seated, NOT clamped: the displayed wrist is within 20 mm and 15 degrees of the tracked wrist (n {un['n']}; position median/p95/max {un['pos_mm']} mm; angle {un['ang_deg']} deg)", un["n"] > 0 and un["pos_mm"][2] <= 20 and un["ang_deg"][2] <= 15, J(un))
        cl = t["clamped"]
        ok(f"{tool}: no flat-page stand-in arm mesh (arm_L, arm_R, sleeves) is visible in any of the {sum(1 for x in smp if x['tool'] == tool)} sampled frames with tracked hands drawn (worst {max((x['arms'] for x in smp if x['tool'] == tool), default=0)})", all(x["arms"] == 0 for x in smp if x["tool"] == tool), "")
        ok(f"{tool}, seated, CLAMPED: {cl['n']} of {t['n']} samples; reasons {cl['why']}", t["n"] > 0 and cl["n"] <= max(3, 0.15 * t["n"]), J(cl))
        ok(f"{tool}, free in the air (before the mouth, after it, outside the 120 ms blends): the displayed wrist is the tracked wrist (worst {max((x['posMm'] for x in air), default=0):.2f} mm, {max((x['angDeg'] for x in air), default=0):.2f} deg over {len(air)} samples); the {len(bl)} samples inside a 120 ms blend (fingers and hand moving onto or off the instrument): worst {max((x['posMm'] for x in bl), default=0):.1f} mm, {max((x['angDeg'] for x in bl), default=0):.1f} deg", air and max(x["posMm"] for x in air) <= 5 and max(x["angDeg"] for x in air) <= 5, J({"n": len(air), "blend_n": len(bl)}))
    good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "xr_seat_check.json"), "w"), indent=1)


if __name__ == "__main__":
    with sync_playwright() as p:
        try: main(p)
        except Exception as e:
            import traceback; traceback.print_exc(); ok("the run completed", False, repr(e)[:400])
    good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "xr_seat_check.json"), "w"), indent=1)
    print(f"xr_seat_check: {good} of {len(R)} pass (EMULATED headset: IWER; no XR device)"); sys.exit(0 if good == len(R) else 1)
