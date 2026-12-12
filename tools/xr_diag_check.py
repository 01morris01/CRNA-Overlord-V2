"""xr_diag_check.py: the XR diagnostics (world/js/xr_diag.js, xr_settings.js, xr_calib.js, server/xrdiag.mjs), EMULATED.

   PYTHONPATH=$PWD/tools uv run -q --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_diag_check.py OUT ACCOUNT.json PORT

The headset is Meta's IWER 2.9.2 (tools/xr/iwer-2.9.2.min.js), as in tools/xr_check.py and tools/xr_hands_check.py. WHAT THIS SHOWS: the panel
carries every field (a number, or "unavailable: <reason>"); the log records a successful take, a failed pinch with the nearest thing and its
distance, a simulated tracking loss and its regain; a setting changed in developer mode changes what the hands do and is in the log, and a reset
undoes it; the calibration task runs to its end against emulated hands and stores its numbers and answers; the log goes to the game's own server
and is read back. WHAT IT DOES NOT SHOW: any number about a real device. The emulator's hand is a fixed pose carried rigidly, its frame times are a
desktop browser's, and it has no foveation, no GPU timer and no real tracking dropouts. The 'real' column of every measurement is the owner's first run.

The only test setup is what a body does: the emulated hand is put where a hand would be and pinched, the head is turned, and a hand's connection is
switched off and on (a tracking loss)."""
import json, math, os, sys, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8321"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; window.__ovXrFree = true; })();"
X = "__ovxr"; D = "__ovxr.diag"; J = json.dumps
add = lambda u, v, k=1.0: [u[i] + v[i] * k for i in range(3)]; sub = lambda u, v: [u[i] - v[i] for i in range(3)]; dist = lambda u, v: math.dist(u, v); unit = lambda v: [x / (math.hypot(*v) or 1) for x in v]

HEAD_GET = "(() => { const d = __iwer; return [d.position.x, d.position.y, d.position.z, d.quaternion.x, d.quaternion.y, d.quaternion.z, d.quaternion.w]; })()"
HEAD_SET = "(v) => { const d = __iwer; d.position.set(v[0], v[1], v[2]); d.quaternion.set(v[3], v[4], v[5], v[6]); }"
HSTATE = "(h) => __ovxr.xrHands.state().find(q => q.hand === h)"
NUDGE = """async ([hand, P]) => { const x = __ovxr, h = __iwer.hands[hand], s = __ovxr.xrHands.state().find(q => q.hand === hand), a = x.toDevice(P), b = x.toDevice(s.point); h.position.set(h.position.x + a[0] - b[0], h.position.y + a[1] - b[1], h.position.z + a[2] - b[2]); return Math.hypot(P[0] - s.point[0], P[1] - s.point[1], P[2] - s.point[2]); }"""
TIPTO = """async ([hand, P]) => { const x = __ovxr, h = __iwer.hands[hand], t = x.hand(hand).joint('index-finger-tip'); if (!t) return 9; const p = t.position.toArray(), a = x.toDevice(P), b = x.toDevice(p); h.position.set(h.position.x + a[0] - b[0], h.position.y + a[1] - b[1], h.position.z + a[2] - b[2]); return Math.hypot(P[0] - p[0], P[1] - p[1], P[2] - p[2]); }"""
SETQ = """async ([hand, qw]) => { const T = await import('three'), x = __ovxr, h = __iwer.hands[hand]; const qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(new T.Quaternion(...qw)); h.quaternion.set(qd.x, qd.y, qd.z, qd.w); }"""
ROLL = """async ([hand, axis, ang]) => { const T = await import('three'), x = __ovxr, h = __iwer.hands[hand], s = __ovxr.xrHands.state().find(q => q.hand === hand), rq = new T.Quaternion(...x.rigQuaternion()).invert();
  const ad = new T.Vector3(...axis).applyQuaternion(rq).normalize(), R = new T.Quaternion().setFromAxisAngle(ad, ang), P = new T.Vector3(...x.toDevice(s.point)), pos = new T.Vector3(h.position.x, h.position.y, h.position.z);
  pos.sub(P).applyQuaternion(R).add(P); h.position.set(pos.x, pos.y, pos.z); const q = new T.Quaternion(h.quaternion.x, h.quaternion.y, h.quaternion.z, h.quaternion.w).premultiply(R); h.quaternion.set(q.x, q.y, q.z, q.w); }"""
ORIENT = """async ([hand, to]) => { const T = await import('three'), x = __ovxr, d = __iwer, f = x.hand(hand).aim.position.clone(), t = new T.Vector3(...to);
  const qw = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(f, t, new T.Vector3(0, 1, 0))), rig = new T.Quaternion(...x.rigQuaternion()), qd = rig.clone().invert().multiply(qw), c = d.hands[hand]; c.quaternion.set(qd.x, qd.y, qd.z, qd.w); }"""
FRAMES = """async (n) => { let f = __ovxr.state().frames; const t0 = performance.now(); while (__ovxr.state().frames < f + n && performance.now() - t0 < 2000) await new Promise(r => setTimeout(r, 4)); }"""
PINCH = "([hand, v]) => { __iwer.hands[hand].updatePinchValue(v); }"
LEAN = """async ([fwd, down]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer; const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize();
  const a = x.toDevice([0, 0, 0]), b = x.toDevice(f.multiplyScalar(fwd).add(new T.Vector3(0, -down, 0)).toArray()); d.position.set(d.position.x + b[0] - a[0], d.position.y + b[1] - a[1], d.position.z + b[2] - a[2]); for (const h of ['left', 'right']) { const c = d.hands[h]; c.position.set(c.position.x + b[0] - a[0], c.position.y + b[1] - a[1], c.position.z + b[2] - a[2]); } }"""


def ok(name, cond, detail=""):
    R.append({"name": name, "pass": bool(cond), "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:700] if detail else ""), flush=True)


def get(path, token):
    rq = urllib.request.Request(f"http://127.0.0.1:{PORT}{path}", headers={"authorization": "Bearer " + token} if token else {})
    try:
        with urllib.request.urlopen(rq, timeout=20) as r: return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read().decode() or "{}")


def run(p):
    s = Session(p, PORT, ACC, "diag", 1280, 720, query="&xrdev=1"); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL)
    s.ctx.add_init_script("addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body.xrshot #world > :not(#worldStage), body.xrshot .mark, body.xrshot #xrCard, body.xrshot #orKitBar, body.xrshot #orKit, body.xrshot #vitalsStrip, body.xrshot #reachBar, body.xrshot .tip { visibility: hidden !important; }'; document.head.appendChild(st); });")
    s.open_case(); s.wait(1500); pg = s.pg; n = [0]
    import base64
    def face(name):
        """The diagnostics panel's own canvas (2000 x 1280), exactly as drawn: the emulator's window is too coarse to read text in."""
        d = s.ev("__ovxr.diag.png()"); open(os.path.join(OUT, f"face-{name}.png"), "wb").write(base64.b64decode(d.split(",", 1)[1]))
    def shot(name):
        n[0] += 1; s.ev("(v) => document.body.classList.toggle('xrshot', v)", True); s.wait(200); pg.screenshot(path=os.path.join(OUT, f"diag-{n[0]:02d}-{name}.png")); s.ev("document.body.classList.remove('xrshot')")
    st = lambda: s.ev(X + ".state()")
    hs = lambda h: s.ev(HSTATE, h)
    look = lambda pitch: (s.ev("(a) => __iwer.quaternion.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2))", pitch), s.wait(350))
    where = lambda i: s.ev("(i) => __ov.hands.where(i)", i)
    head = lambda: s.ev("__ov.world.camera.getWorldPosition(__ov.world.camera.position.clone()).toArray()")
    ev_log = lambda: s.ev(D + ".events()")
    last_of = lambda typ, **kw: next((e for e in reversed(ev_log()) if e["type"] == typ and all(e.get(k) == v for k, v in kw.items())), None)
    def fw(k=2): s.ev(FRAMES, k)
    def pinch(h, v, settle=450): s.ev(PINCH, [h, v]); s.wait(settle)
    def go_to(h, P, iters=4):
        for _ in range(iters):
            err = s.ev(NUDGE, [h, P]); s.wait(170)
            if err < 0.003: break
        return s.ev(NUDGE, [h, P])
    OFF = {}
    def calibrate_offsets(h):
        far = add(head(), [0.25 if h == "right" else -0.25, -0.45, -0.45]); go_to(h, far); s.wait(200); o = hs(h)["point"]; pinch(h, 1, 600); c = hs(h)["point"]; pinch(h, 0, 500); OFF[h] = sub(c, o)
    def close_on(h, P, v=1.0, settle=700):
        go_to(h, sub(P, OFF[h])); s.wait(250); pinch(h, v, settle)
    def close_at(h, P, settle=700):      # the pinch point brought ONTO P with the fingers most of the way together, then closed (the offset measured once at the start no longer holds by the time of the settings part since 11 Dec 2026; why was not found)
        go_to(h, sub(P, OFF[h])); pinch(h, 0.55, 250); go_to(h, P); pinch(h, 1.0, settle)
    def press_row(hand, rid, settle=900):
        """A hand's ray on a row of the diagnostics panel, then a pinch: the select acts when the pinch opens (as in tools/xr_hands_check.py)."""
        to = s.ev("(i) => __ovxr.diag.rowCenter(i)", rid)
        for _ in range(3): s.ev(ORIENT, [hand, to]); fw(3); s.wait(150)
        row = s.ev("(h) => __ovxr.rayRow(__ovxr.xrHands.state().findIndex(q => q.hand === h))", hand); pinch(hand, 1, settle); pinch(hand, 0, 700); return row

    # ------------------------------------------------------------------ enter, open the diagnostics from the case panel with a controller's trigger
    r = s.ev(X + ".enter('immersive-ar')"); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=20000); s.wait(2500); look(-0.05)
    c0 = st(); rows = c0["panel"]["rows"]
    ok("case panel: a 'Diagnostics' button is on it beside Leave XR, and the speed buttons are on it", "diag" in rows and "leave" in rows and "speed:1" in rows and "speed:8" in rows, J(rows))
    # the speed buttons are as tall as the place buttons: read the canvas rows through the case panel's own geometry (rowAt gives centres; compare the vertical spacing of two rows in the same strip)
    sz = s.ev("""(() => { const x = __ovxr, y = (id) => x.rowAt(id); const a = y('speed:1'), b = y('place:head'), p = y('pause'); return { speed: a, place: b, pause: p }; })()""")
    shot("case-panel-with-diagnostics-button")
    AIMC = """async ([hand, at]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer; const to = new T.Vector3(...at);
      const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize(); const r = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0)); const from = cam.position.clone().addScaledVector(r, 0.2).addScaledVector(f, 0.22); from.y -= 0.32;
      const qw = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(from, to, new T.Vector3(0, 1, 0))), qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qw), pd = x.toDevice(from.toArray()), hd = x.deviceHead(); pd[0] += d.position.x - hd[0]; pd[1] += d.position.y - hd[1]; pd[2] += d.position.z - hd[2];
      const c = d.primaryInputMode === 'hand' ? d.hands[hand] : d.controllers[hand]; c.position.set(pd[0], pd[1], pd[2]); c.quaternion.set(qd.x, qd.y, qd.z, qd.w); }"""
    TRIG = "([hand, v]) => { const d = __iwer; if (d.primaryInputMode === 'hand') d.hands[hand].updatePinchValue(v); else d.controllers[hand].updateButtonValue('trigger', v); }"
    s.ev(AIMC, ["right", s.ev("(i) => __ovxr.rowAt(i)", "diag")]); s.wait(500); s.ev(TRIG, ["right", 1]); s.wait(250); s.ev(TRIG, ["right", 0]); s.wait(900)
    ds = st()["diag"]
    ok("case panel: pointing at 'Diagnostics' and pulling the trigger opens the diagnostics panel in the room (a ray select on a row of the second panel)", ds and ds["open"] and ds["running"] and ds["rows"] and "tab:numbers" in ds["rows"], J({"open": ds and ds["open"], "code": ds and ds["code"]}))
    s.wait(3500)

    # ------------------------------------------------------------------ the numbers: every field is a value or "unavailable: <reason>"
    F = s.ev(D + ".fields()"); byl = {f["label"]: f for f in F}
    need = ["Commit", "Mode", "Blend mode", "Space · visibility", "Features", "Device", "Emulator", "Framebuffer", "Per eye", "Scale factor", "Fixed foveation", "Frame rate target", "Frame rate", "1% low", "Worst frame", "Stalls over 2x median", "CPU per frame", "Draw submit", "GPU frame time", "Draw calls · triangles", "Geometries · textures", "JS heap", "Tracked now", "Tracking loss", "Interactions", "Last failure", "Settings"]
    missing = [k for k in need if k not in byl]; blank = [k for k in need if k in byl and not byl[k]["value"].strip()]; badun = [k for k in need if k in byl and byl[k]["state"] == "unavailable" and (not byl[k]["value"].startswith("unavailable: ") or len(byl[k]["value"]) < 24)]
    ok("numbers: the panel carries every required field (session, display, timing, render, hands) and none is blank", not missing and not blank, J({"missing": missing, "blank": blank, "n": len(F)}))
    ok("numbers: every measurement the browser did not give reads 'unavailable: <reason>' with a reason", not badun, J({"bad": badun, "unavailable": {k: byl[k]["value"] for k in byl if byl[k]["state"] == "unavailable"}}))
    ok("numbers: the commit shown is the commit the server reports on /api/sync/health", byl["Commit"]["value"].startswith(json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/sync/health"))["commit"][:12]), byl["Commit"]["value"])
    ok("numbers: the mode is immersive-ar and the frame rate, 1% low, worst frame and stall count are numbers from the XR frame timestamps (an emulator's, not a device's)", byl["Mode"]["value"] == "immersive-ar" and all(byl[k]["state"] != "unavailable" for k in ["Frame rate", "1% low", "Worst frame", "Stalls over 2x median"]), J({k: byl[k]["value"] for k in ["Mode", "Frame rate", "1% low", "Worst frame", "Stalls over 2x median"]}))
    ok("numbers: draw calls and triangles are counted from the renderer (not zero) and the CPU figures say they are approximations", int(byl["Draw calls · triangles"]["value"].split()[0]) > 0 and "approximation" in byl["CPU per frame"]["value"] and "not GPU" in byl["Draw submit"]["value"], J({k: byl[k]["value"] for k in ["Draw calls · triangles", "CPU per frame", "Draw submit", "GPU frame time", "JS heap", "Framebuffer", "Per eye", "Fixed foveation"]}))
    shot("panel-numbers"); face("numbers")
    td = s.ev(D + ".textDeg")
    ok("numbers: body text is about 1 degree of visual angle at 1 m (36 px on a 2000 px, 1.0 m panel) and labels 0.86", 0.95 < td["body"] < 1.15 and 0.8 < td["label"] < 0.95, J(td))

    # ------------------------------------------------------------------ hands: a take, a failed pinch, a tracking loss
    s.ev("__ovxr.diag.close()"); s.ev("__iwer.primaryInputMode = 'hand'"); s.wait(1300); s.ev("(() => { for (const h of ['left', 'right']) __iwer.hands[h].updatePinchValue(0); })()"); s.wait(400)
    for h in ("left", "right"): calibrate_offsets(h)
    ok("hands: both hands tracked with joints; the pinch gap is read (open ~94 mm)", hs("left")["joints"] and hs("right")["joints"] and hs("left")["pinchMm"] > 80, J({"L": hs("left")["pinchMm"]}))
    s.ev(LEAN, [0.12, 0.1]); s.wait(400); look(-0.8); probe = where("spo2probe")["at"]
    close_on("left", probe); e_pinch = last_of("pinch", ok=True); e_take = last_of("game", what="take")
    ok("log: a successful take is recorded with the thing, the hand, the pinch gap and the distance from the pinch point to the thing", e_pinch and e_pinch["thing"] == "spo2probe" and e_pinch["mode"] == "held" and e_pinch["hand"] == "left" and isinstance(e_pinch["gapMm"], (int, float)) and isinstance(e_pinch["toTargetMm"], (int, float)) and e_take and e_take["id"] == "spo2probe", J({"pinch": e_pinch, "game": e_take}))
    pinch("left", 0, 900); e_rel = last_of("release", hand="left")
    ok("log: opening the hand records the release with the gap at which it fired and what became of the thing", e_rel and e_rel["mode"] == "held" and isinstance(e_rel["gapMm"], (int, float)) and e_rel["gapMm"] > 44 and e_rel["outcome"] in ("put-back",) or (e_rel and str(e_rel.get("outcome", "")).startswith("placed:")), J(e_rel))
    nF = s.ev(D + ".state().fails"); far = add(head(), [0, 0.55, 0]); close_on("right", far); e_fail = last_of("pinch", ok=False); pinch("right", 0, 500)
    ok("log: a pinch closed with nothing in reach is a FAILED interaction: the nearest thing and its distance, the gap and the reach are recorded", e_fail and e_fail["failed"] and e_fail["nearest"] and isinstance(e_fail["nearest"][0]["mm"], (int, float)) and e_fail["nearest"][0]["mm"] > 100 and isinstance(e_fail["gapMm"], (int, float)) and e_fail["reach"]["take"] == 0.07 and s.ev(D + ".state().fails") == nF + 1, J(e_fail))
    # a poke that came near a button and left without pressing it
    s.ev(LEAN, [0, 0]); s.ev("__ovxr.go('worktop')"); s.wait(1700); look(-0.3); s.ev(LEAN, [0.5, 0.12]); s.wait(500)
    for h in ("left", "right"): s.ev(SETQ, [h, [0, 0, 0, 1]])
    s.wait(300); s.ev("__iwer.hands.right.poseId = 'point'"); s.wait(300); bvp = where("mach:bagvent")["at"]
    def tip_to(P, k=14):
        for _ in range(k):
            e = s.ev(TIPTO, ["right", P]); s.wait(110)
            if e < 0.004: break
    nearb = lambda P: s.ev("(p) => __ov.hands.near(new (__ov.world.camera.position.constructor)(...p), 0.5, ['press']).filter(q => q.id === 'mach:bagvent').map(q => q.eff)[0]", P)
    miss_d = next((dd for dd in [x / 100 for x in range(3, 30)] if (nearb(add(bvp, [0, dd, 0])) or 0) > 0.026), 0.12)      # a fingertip whose distance from the button's edge is over the poke reach (14 mm) but inside 6 cm
    tip_to(add(bvp, [0, miss_d, 0])); s.wait(500); tip_to(add(bvp, [0, 0.30, 0])); s.wait(700); e_poke = last_of("poke", ok=False)
    ok("log: a pointing fingertip that came within 6 cm of a button and left without pressing it is a failed poke, with the button and the least distance reached", e_poke and e_poke["failed"] and e_poke["thing"] and isinstance(e_poke["toTargetMm"], (int, float)) and e_poke["toTargetMm"] < 60, J(e_poke))
    tip_to(bvp, 30); s.wait(600); e_pk = last_of("poke", ok=True)
    ok("log: and a poke that does press one is recorded with the button and the fingertip's distance from its centre", e_pk and e_pk["thing"] == "mach:bagvent" and isinstance(e_pk["toTargetMm"], (int, float)), J(e_pk))
    s.ev("__iwer.hands.right.poseId = 'default'"); s.wait(400)
    # a tracking loss: the left hand's source goes away and comes back
    nl = st()["diag"]["loss"]["n"]; s.ev("__iwer.hands.left.connected = false"); s.wait(900); mid = st()["diag"]["loss"]; s.ev("__iwer.hands.left.connected = true"); s.wait(1300); aft = st()["diag"]["loss"]
    e_lost = last_of("tracking-lost", hand="left"); e_back = last_of("tracking-regained", hand="left"); e_rm = last_of("input-removed"); e_add = last_of("input-added")
    ok("log: a simulated tracking loss of the left hand is recorded as lost (a failure) and regained with its duration, and the count and total lost time rise", e_lost and e_lost["failed"] and e_back and e_back["seconds"] > 0.5 and aft["n"] == nl + 1 and aft["totalS"] > 0.5, J({"lost": e_lost, "back": e_back, "loss": aft}))
    ok("log: the input source being removed and added is logged as well", e_rm is not None and e_add is not None, J({"removed": e_rm, "added": e_add}))
    s.ev(NUDGE, ["left", add(head(), [-0.25, -0.45, -0.45])]); s.wait(300)
    s.ev(D + ".setPage('events')"); s.ev(D + ".open()"); s.wait(600); face("events"); s.ev(D + ".close()")

    # ------------------------------------------------------------------ settings: a change alters what the hands do; reset undoes it; both are in the log
    S = "(await import('/world/js/xr_settings.js')).settings"
    s.ev(D + ".setPage('settings')"); s.ev(D + ".open()"); s.wait(700); look(-0.05); shot("panel-settings-not-in-developer-mode"); face("settings-off")
    off = s.ev("(async () => { const S = " + S + "; return { dev: S.dev, flag: S.urlFlag, set: S.set('take', 0.12), take: S.reach.take }; })()")
    ok("settings: with the URL flag but the switch OFF the defaults apply and a change is refused", off["flag"] and not off["dev"] and off["set"] is None and abs(off["take"] - 0.07) < 1e-9, J(off))
    s.ev(D + ".close()")
    s.ev(LEAN, [-0.5, -0.12]); s.ev("__ovxr.go('side')"); s.wait(1700); look(-0.8); s.ev(LEAN, [0.12, 0.1]); s.wait(400)
    for h in ("left", "right"): s.ev(SETQ, [h, [0, 0, 0, 1]])
    probe = where("spo2probe")["at"]; nearf = lambda P: s.ev("(p) => __ov.hands.near(new (__ov.world.camera.position.constructor)(...p), 0.5).filter(q => q.id === 'spo2probe').map(q => q.eff)[0]", P)
    off_d = None
    for dd in (0.10, 0.12, 0.14, 0.16, 0.18, 0.20):
        eff = nearf(add(probe, [0, dd, 0]))
        if eff is not None and 0.075 < eff < 0.115: off_d = (dd, eff); break
    P8 = add(probe, [0, off_d[0], 0]) if off_d else add(probe, [0, 0.15, 0])
    close_at("left", P8); e8 = last_of("pinch"); h8 = hs("left")["mode"]; pinch("left", 0, 700)
    ok("settings: at the default reach (7 cm) a pinch whose nearest edge of the probe is %.1f cm away takes nothing and is logged as a failed pinch" % ((off_d[1] if off_d else 0) * 100), off_d and e8 and e8["ok"] is False and h8 is None, J({"edge_m": off_d, "event": e8}))
    s.ev(D + ".setPage('settings')"); s.ev(D + ".open()"); s.wait(600)
    s.ev("(async () => { const S = " + S + "; S.setDev(true); })()"); s.wait(400); s.ev(D + ".setDirty()"); s.wait(700); shot("panel-settings-developer-mode"); face("settings-dev")
    for _ in range(11): s.ev(D + ".change('take', 1)")      # 5 mm a press: 0.07 to 0.125
    sv = s.ev("(async () => { const S = " + S + "; return { dev: S.dev, take: S.reach.take, active: S.active() }; })()")
    ok("settings: with the switch ON the reach can be raised from the panel's own handler, in 5 mm steps (take 0.07 -> %.3f), and the active values say it differs from the default" % sv["take"], sv["dev"] and abs(sv["take"] - 0.125) < 1e-6 and "take" in sv["active"]["differing"], J(sv["active"]))
    s.ev(D + ".close()"); close_at("left", P8); e8b = last_of("pinch"); h8b = hs("left")["mode"]; held = s.ev("__ov.hands.held && __ov.hands.held.id")
    ok("settings: the same pinch at the same place now takes the probe (the same hand, 12.5 cm reach): the settings change what the hands do", e8b and e8b["ok"] and e8b["thing"] == "spo2probe" and held == "spo2probe" and e8b["reach"]["take"] == 0.125, J(e8b))
    pinch("left", 0, 800)
    lg = s.ev(D + ".buildLog(false)"); sev = [e for e in lg["events"] if e["type"] == "setting"]
    ok("settings: the log carries the active settings, the defaults, which differ, and each change as an event with its old and new value", lg["settings"]["devMode"] and lg["settings"]["active"]["take"] == 0.125 and lg["settings"]["defaults"]["take"] == 0.07 and "take" in lg["settings"]["differing"] and len(sev) >= 11 and sev[0]["key"] == "take" and sev[0]["from"] == 0.07, J({"settings": lg["settings"], "n_events": len(sev)}))
    s.ev(D + ".setPage('settings')"); s.ev(D + ".open()"); s.wait(500)
    s.ev("(async () => { (" + S + ").reset(); })()"); s.ev(D + ".event('settings', { reset: true })"); sv2 = s.ev("(async () => { const S = " + S + "; return { take: S.reach.take, changed: S.changed() }; })()")
    s.ev(D + ".close()"); close_at("left", P8); e8c = last_of("pinch"); pinch("left", 0, 700)
    ok("settings: reset to defaults puts the reach back to 7 cm and the same pinch fails again", abs(sv2["take"] - 0.07) < 1e-9 and not sv2["changed"] and e8c["ok"] is False, J({"take": sv2["take"], "event": e8c["ok"]}))
    s.ev("(async () => { (" + S + ").setDev(false); })()")

    # ------------------------------------------------------------------ the calibration
    s.ev(LEAN, [-0.3, -0.1]); s.ev("__ovxr.go('patient')"); s.wait(1700); look(-0.3)
    for h in ("left", "right"): s.ev(SETQ, [h, [0, 0, 0, 1]])
    s.ev(D + ".setPage('calib')"); s.ev(D + ".open()"); s.wait(700); shot("panel-calibrate-start"); face("calibrate-start")
    go_to("right", add(head(), [0.2, -0.4, -0.5])); go_to("left", add(head(), [-0.2, -0.4, -0.5]))
    for h in ("left", "right"): s.ev(SETQ, [h, [0, 0, 0, 1]])
    s.wait(300)
    for h in ("left", "right"): calibrate_offsets(h)      # the closing offset is measured with the hand turned the way it will be used (level in the room)
    cal = s.ev(D + ".calib"); started = s.ev("__ovxr.diag.calib.start()"); s.wait(500)
    u = s.ev(D + ".calib.ui()"); tg = s.ev(D + ".calib.targets()")
    ok("calibration: it starts with a tracked hand, and nothing in the game is taken while it runs (the hands are captured)", started and u["running"] and u["part"] == "touch" and s.ev(D + ".captures()") and tg["ball"] is not None, J(u))
    shot("calibration-touch-1"); face("calibrate-running")
    R_ = lambda: tg["frame"]["right"]
    for k in range(5):
        tg = s.ev(D + ".calib.targets()"); P = tg["ball"]; off = [0.015 * v for v in tg["frame"]["right"]] if k == 1 else [0, 0, 0]
        for _ in range(5): s.ev(TIPTO, ["right", add(P, off)]); s.wait(110)
        if k == 2: shot("calibration-touch-3-fingertip-on-ball")
        s.wait(1100)
    touch = s.ev(D + ".calib.results().touch"); ok5 = len([t for t in touch if not t.get("timeout")]) == 5
    ok("calibration (a): five targets touched: each records the 3D error of the virtual fingertip, split right / up / forward", ok5 and all(isinstance(t["errMm"], (int, float)) for t in touch) and touch[0]["errMm"] < 10, J(touch[:2]))
    ok("calibration (a): the measurement sees a deliberate 15 mm offset to the right (target 2 reads %.1f mm right of the ball, error %.1f mm)" % (touch[1]["rightMm"], touch[1]["errMm"]), 10 < touch[1]["rightMm"] < 20 and 10 < touch[1]["errMm"] < 20, J(touch[1]))
    u = s.ev(D + ".calib.ui()"); ok("calibration (e): after the touches it asks 'Did the drawn fingertip sit on your real fingertip?' with the answers as big buttons", u["ask"] and u["part"] == "touch" and all(("ans:" + k) in s.ev(D + ".state().rows") for k in ["on", "short", "long", "left", "right", "above", "below"]), J(u))
    shot("calibration-ask-1"); face("calibrate-ask")
    rowname = press_row("left", "ans:short"); u2 = s.ev(D + ".calib.ui()"); ans = s.ev(D + ".calib.results().answers")
    ok("calibration (e): an answer is given by pointing and pinching the button on the panel and is stored (touch: Short)", ans.get("touch") == "short" and not u2["ask"], J({"row": rowname, "answers": ans, "ui": u2}))
    # b: pickup, twice
    for k in range(2):
        pinch("right", 0, 500); tg = s.ev(D + ".calib.targets()"); B, Pd = tg["small"], tg["pad"]
        close_on("right", B); s.wait(300); go_to("right", add(Pd, [0.01, 0, 0.0])); s.wait(300); pinch("right", 0, 900)
        if k == 0: shot("calibration-pickup")
    pk = s.ev(D + ".calib.results().pickup"); ok("calibration (b): two pickups: gap at grab, gap at release, how far the ball was from the pad's middle when let go", len(pk) >= 2 and all("dropErrMm" in q and "grabGapMm" in q and "releaseGapMm" in q for q in pk) and pk[0]["dropErrMm"] < 40 and pk[0]["grabGapMm"] < 25 and pk[0]["releaseGapMm"] > 44, J(pk))
    s.ev(D + ".calib.answer('on')")
    # c: release: pinch, hold 1.2 s, then open slowly in 0.05 steps
    for k in range(2):
        pinch("right", 0, 500); tg = s.ev(D + ".calib.targets()"); B = tg["small"]; close_on("right", B); s.wait(1400)
        for v in [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0.0]:
            pinch("right", v, 260)
            if s.ev(D + ".calib.ui().part") != "release" or len(s.ev(D + ".calib.results().release")) > k: break
        s.wait(300)
    rl = s.ev(D + ".calib.results().release"); ok("calibration (c): the slow open: the gap at which the release fired is recorded (threshold 45 mm) with the gap trace", len(rl) >= 2 and 44 < rl[0]["releaseGapMm"] < 70 and len(rl[0]["openingGapTraceMmByMs"]) > 5 and rl[0]["thresholdOpenMm"] == 45.0, J({k: rl[0][k] for k in rl[0] if k != "openingGapTraceMmByMs"}))
    s.ev(D + ".calib.answer('long')")
    # d: the dial
    for k, ang in enumerate((-45, 45, -90)):
        pinch("right", 0, 400); s.ev(SETQ, ["right", [0, 0, 0, 1]]); s.wait(300)
        tg = s.ev(D + ".calib.targets()"); Dl = tg["dial"]; close_on("right", Dl); s.wait(300)
        axis = [-tg["frame"]["fwd"][0], 0, -tg["frame"]["fwd"][2]]
        for _ in range(9): s.ev(ROLL, ["right", axis, math.radians(ang) / 9]); s.wait(130)
        s.wait(500)
        if k == 0: shot("calibration-dial")
        pinch("right", 0, 900)
    wr = s.ev(D + ".calib.results().wrist"); ok("calibration (d): three dial marks: the angle reached and its error against each mark", len(wr) == 3 and all("errDeg" in q for q in wr) and abs(wr[0]["errDeg"]) < 20 and abs(wr[1]["errDeg"]) < 20, J(wr))
    s.ev(D + ".calib.answer('left')"); s.wait(500)
    cs = s.ev(D + ".calib.summary()"); lg = s.ev(D + ".buildLog(false)")
    ok("calibration: it completes; the summary and every answer are stored and ride in the log with the active settings", s.ev(D + ".calib.done") and not s.ev(D + ".captures()") and lg["calibration"]["done"] and lg["calibration"]["results"]["answers"] == {"touch": "short", "pickup": "on", "release": "long", "wrist": "left"} and lg["calibration"]["summary"]["touch"]["done"] == 5 and "settings" in lg and any(e["type"] == "calib-done" for e in lg["events"]), J(cs))
    s.ev(D + ".setPage('calib')"); s.wait(700); shot("calibration-summary"); face("calibrate-summary")
    gq = s.ev(D + ".calib.results().touch[0]")

    # ------------------------------------------------------------------ the display page: presets and the legibility card
    s.ev("(async () => { (" + S + ").setDev(true); })()"); s.ev(D + ".setPage('display')"); s.ev(D + ".open()"); s.wait(800); shot("panel-display-presets-and-legibility"); face("display")
    s.ev(D + ".applyFoveation(0.5)"); s.wait(500); ef = last_of("display-preset")
    ok("presets: a foveation level is applied to the running session and the event says whether the layer accepted it (or why not)", ef and "accepted" in ef and (ef["accepted"] or (ef["why"] and len(ef["why"]) > 10)), J(ef))
    s.ev(D + ".answerLegibility(5)"); el = last_of("legibility")
    ok("presets: a legibility answer records the row, its size in px / mm / arcminutes at the measured distance, and the active scale, foveation and framebuffer", el and el["row"] == 5 and el["emPx"] == 17 and el["arcminAtDistance"] and el["distanceM"] and "fb" in el and "foveationLayer" in el, J(el))
    sc = s.ev("(async () => { const S = " + S + "; return [S.setScale(0.5), S.scale]; })()")
    lg1 = s.ev(D + ".buildLog(false)"); fb1 = lg1["display"]["layer"]
    ok("presets: a resolution scale preset is saved (developer mode) and the panel says it takes effect on the next entry", sc == [True, 0.5] and "next entry" in s.ev("(() => { return __ovxr.diag.fields().find(f => f.label === 'Scale factor').value; })()"), J({"fb_now": fb1}))

    # ------------------------------------------------------------------ export: to the game's own server and read back
    code = s.ev(D + ".code"); status = s.ev(D + ".send('button')"); s.wait(500)
    tk = s.ev("JSON.parse(localStorage.getItem('hemodynamic_overlord_session')).token"); sc_, back = get("/api/xr-diag/log?code=" + code, tk)
    ok("export: the log is posted to the game's own server and the panel shows the run code and the result", status["ok"] is True and code in status["text"] and sc_ == 200 and back["log"]["code"] == code, J({"status": status["text"], "http": sc_}))
    srv = back.get("log") or {}; loc = s.ev("(async () => { const m = await import('/world/js/xr_diag.js'); const l = m.readLastLog(); return l && { code: l.code, events: l.events.length, final: l.final }; })()")
    ok("export: what the server holds is what was sent: commit, mode, settings, events with the failed ones, samples; and the flat page can read the last log from this device", srv.get("build", {}).get("commit") == json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/sync/health"))["commit"] and srv["session"]["mode"] == "immersive-ar" and "settings" in srv and len(srv["events"]) > 20 and any(e.get("failed") for e in srv["events"]) and len(srv["samples"]) >= 5 and loc and loc["code"] == code, J({"events": len(srv.get("events", [])), "samples": len(srv.get("samples", [])), "local": loc}))
    txt = json.dumps(srv); pw = ACC["password"]
    ok("export: the log carries no account details: no password, no session token, no username, no display name", pw not in txt and tk not in txt and ACC["username"] not in txt and "Tester" not in txt and "authorization" not in txt.lower(), J({"bytes": len(txt)}))
    shot("panel-display-after-export")
    # leaving the session sends the final log by itself
    s.ev(X + ".leave()"); s.wait(2500); sc2, last = get("/api/xr-diag/log", tk)
    ok("export: leaving XR sends the final log on its own and the flat page can read it", sc2 == 200 and last["log"]["final"] is True and last["log"]["code"] == code and any(e["type"] == "session-end" for e in last["log"]["events"]), J({"http": sc2, "final": last["log"].get("final"), "n": len(last["log"].get("events", []))}))
    ok("no page errors", not [e for e in s.errs if "xr" in e.lower() or "diag" in e.lower() or "calib" in e.lower()], J(s.errs[:5]))
    # the flat page's view
    s.ev(X + ".openFlatDiag()"); s.wait(500); s.ev("(v) => document.body.classList.toggle('xrshot', v)", False); pg.screenshot(path=os.path.join(OUT, "diag-flat-page-last-run.png"))
    flat = s.ev("document.getElementById('xrDiagFlat') ? document.getElementById('xrDiagFlat').innerText : null")
    ok("flat page: after leaving XR the diagnostics card shows the last run's code and summary", flat and code in flat, (flat or "")[:300])
    # ------------------------------------------------------------------ the saved presets take effect when the session is entered again
    s.ev("document.getElementById('xrDiagFlat') && document.getElementById('xrDiagFlat').remove()")
    r2 = s.ev(X + ".enter('immersive-ar')"); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=20000); s.wait(2500)
    F2 = {f["label"]: f["value"] for f in s.ev(D + ".fields()")}; sd = s.ev(D + ".buildLog(false)"); code2 = s.ev(D + ".code")
    ok("presets: entering again with scale 0.5 and foveation 0.5 saved: the session is started with them (the panel says 'asked 0.50 (preset)'), a new run code is made and the settings event carries them", r2 and F2["Scale factor"].startswith("asked 0.50 (preset)") and code2 != code and sd["session"]["scaleAsked"] == 0.5 and sd["session"]["foveationAsked"] == 0.5 and any(e["type"] == "display-preset-at-start" and e["scale"] == 0.5 and e["foveation"] == 0.5 for e in sd["events"]) , J({"scale": F2["Scale factor"], "framebuffer": F2["Framebuffer"], "foveation": F2["Fixed foveation"], "was": s.ev(D + ".state().code"), "first_events": [e["type"] for e in sd["events"][:6]]}))
    ok("presets: what the layer then reports is recorded whether or not it followed (the emulator's layer is not resized by the scale factor: %s)" % F2["Framebuffer"], "Framebuffer" in F2 and F2["Framebuffer"], J(F2["Framebuffer"]))
    s.ev("(async () => { const S = (await import('/world/js/xr_settings.js')).settings; S.reset(); S.setDev(false); })()")
    s.ev(X + ".leave()"); s.wait(2000)
    return s


with sync_playwright() as p:
    s = run(p)
    n = sum(1 for r in R if r["pass"]); print(f"\n{n} of {len(R)} diagnostics checks pass"); json.dump(R, open(os.path.join(OUT, "xr_diag_check.json"), "w"), indent=1)
    s.close(); sys.exit(0 if n == len(R) else 1)
