"""xr_check.py: the operating room in a WebXR session (world/js/xr.js) and the device-test page (world/xr-test.html), EMULATED.

   uv run --with playwright python tools/xr_check.py OUT ACCOUNT.json PORT

There is no XR hardware here. The headset is Meta's Immersive Web Emulation Runtime (IWER 2.9.2, MIT; tools/xr/iwer-2.9.2.min.js is
build/iwer.min.js of the npm package `iwer@2.9.2`, sha256 954dbf377dd0dd19..., its licence beside it; injected into the test's
own browser page and never served to students: the server does not serve tools/): a pretend headset with two controllers or two hands whose
poses and buttons the test sets. Three devices are run:
  full      both immersive-ar and immersive-vr, a known floor, hand tracking, no page overlay (the emulator's Quest 3)
  bare      immersive-vr only, no known floor, no hand tracking: what "refused" looks like
  none      plain Chrome with no headset: the ordinary site

What this shows: the game's XR code path runs against a faithful WebXR API. What it cannot show: anything about the owner's
XREAL AURA (which session modes, hands or a pointer, frame rate, whether black is clear, whether text is readable). Those are
the device's to answer, with world/xr-test.html first.

Everything in the session is done as a student would: a controller is aimed at a thing and its trigger pulled. The only test
setup is putting the emulated controller where a hand would be (there is no hand) and opening the case (hands_drive.Session)."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8291"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; })();"
BARE = """(() => { const c = { ...IWER.metaQuest3, name: 'Bare VR', supportedSessionModes: ['inline', 'immersive-vr'], supportedFeatures: ['viewer', 'local'] };
  const d = new IWER.XRDevice(c, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.25, 0); window.__iwer = d; })();"""
X = "__ovxr"
# put an emulated controller (or hand) beside the head and aim its ray at a point of the room; `at` may be a point or a thing's id
AIM = """async ([hand, at, sweep]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer;
  const to = new T.Vector3(...(typeof at === 'string' ? __ov.hands.where(at).at : at));
  const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize(); const r = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0));
  const from = cam.position.clone().addScaledVector(r, hand === 'left' ? -0.2 : 0.2).addScaledVector(f, 0.22); from.y -= 0.32;
  const qw = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(from, to, new T.Vector3(0, 1, 0)));
  if (sweep) qw.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), sweep));
  const qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qw), pd = x.toDevice(from.toArray()), hd = x.deviceHead(); pd[0] += d.position.x - hd[0]; pd[1] += d.position.y - hd[1]; pd[2] += d.position.z - hd[2];      /* the emulator sets poses from its floor; the session's space may start elsewhere (a 'local' space starts at the eyes) */
  const c = d.primaryInputMode === 'hand' ? d.hands[hand] : d.controllers[hand]; c.position.set(pd[0], pd[1], pd[2]); c.quaternion.set(qd.x, qd.y, qd.z, qd.w); return from.toArray(); }"""
TRIG = "([hand, v]) => { const d = __iwer; if (d.primaryInputMode === 'hand') d.hands[hand].updatePinchValue(v); else d.controllers[hand].updateButtonValue('trigger', v); }"
MON = "(() => { const C = __ov.periop.case; return { spo2: !!C.mon.spo2, ecg: !!C.mon.ecg, nibp: !!C.mon.nibp, gas: !!C.mon.gas, said: C.lastSay || '' }; })()"
# lean: move the emulated head, as a person leans over the table (meters forward along where you face, and down)
LEAN = """async ([fwd, down]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer; const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize();
  const a = x.toDevice([0, 0, 0]), b = x.toDevice(f.multiplyScalar(fwd).add(new T.Vector3(0, -down, 0)).toArray()); d.position.set(d.position.x + b[0] - a[0], d.position.y + b[1] - a[1], d.position.z + b[2] - a[2]); }"""
NUM = lambda v: isinstance(v, str) and v.replace(".", "").isdigit()


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail) if detail else ""), flush=True)


def session(p, tag, boot):
    s = Session(p, PORT, ACC, tag, 1280, 720)
    if boot: s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(boot)
    s.ctx.add_init_script("addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body.xrshot #world > :not(#worldStage), body.xrshot .mark, body.xrshot #xrCard, body.xrshot #orKitBar, body.xrshot #orKit, body.xrshot #vitalsStrip, body.xrshot #reachBar, body.xrshot .tip { visibility: hidden !important; }'; document.head.appendChild(st); });")
    s.warns = []; s.pg.on("console", lambda m: s.warns.append(m.text[:200]) if m.type == "warning" and ("GL_INVALID" in m.text or "THREE" in m.text) else None)
    return s


def full(p):
    s = session(p, "full", FULL); s.open_case(); s.wait(1500); pg = s.pg; n = [0]
    def shot(name, flat=False):      # in a session the page's flat panels are hidden for the picture: a headset does not show them (the emulator's window does)
        n[0] += 1; s.ev("(v) => document.body.classList.toggle('xrshot', v)", not flat); s.wait(120); pg.screenshot(path=os.path.join(OUT, f"full-{n[0]:02d}-{name}.png")); s.ev("document.body.classList.remove('xrshot')")
    def look(pitch): s.ev("(a) => __iwer.quaternion.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2))", pitch); s.wait(350)      # tip the emulated head down (radians), as a person looks at the table
    st = lambda: s.ev(X + ".state()")
    def aim(at, hand="right", sweep=0, settle=450): s.ev(AIM, [hand, at, sweep]); s.wait(settle)
    def pull(hand="right", hold=250, settle=600): s.ev(TRIG, [hand, 1]); s.wait(hold); s.ev(TRIG, [hand, 0]); s.wait(settle)
    def select(at, hand="right", **kw): aim(at, hand); pull(hand, **kw)
    base = s.ev("(() => { const w = __ov.world, c = w.renderer.domElement; return { canvas: [c.width, c.height], fov: w.camera.fov, prefFov: w.prefs.fov, statics: w.arch.statics.filter(o => o.visible).length, bg: !!w.scene.background, fog: !!w.scene.fog, handOn: __ov.hands.hand.parent === w.camera, P: [w.P.x, w.P.z], here: w.arch.placed.filter(q => q.room === 'or' && q.root.visible).length }; })()")

    # ---- the button: where the browser offers a session, and only there
    s0 = st(); chip = pg.locator('#caseHud [data-xr]'); pg.click('#mark'); s.wait(300); menu_row = pg.locator('#menu [data-xr]').count(); pg.click('#mark'); s.wait(200)
    ok("full: the browser offers both views, so one 'Enter XR' button is shown: a chip in the case panel and a row in the menu", s0["support"]["ar"] and s0["support"]["vr"] and chip.count() == 1 and chip.is_visible() and menu_row == 1 and not s0["presenting"], json.dumps(s0["support"]))
    chip.click(); s.wait(300); card = pg.locator('#xrCard'); go_text = card.locator('[data-go]').inner_text() if card.count() else ""; shot("card", flat=True)
    ok("full: the button opens a card with the choice of view, room and height; see-through (AR) is chosen first when it is offered", card.count() == 1 and "AR" in go_text and card.locator('[data-mode="vr"]').count() == 1 and card.locator('[data-room]').count() == 2 and card.locator('[data-height]').count() == 2, go_text)

    # ---- entering
    card.locator('[data-go]').click(); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=20000); s.wait(1200); a = st(); look(-0.75); shot("entered-ar-head-of-bed")
    f0 = a["frames"]; s.wait(1000); f1 = st()["frames"]
    ok("full: 'Enter AR' starts an immersive-ar session and the building is drawn by the session's own frames", a["presenting"] and a["mode"] == "immersive-ar" and a["see"] == "see-through" and f1 > f0 + 3 and pg.locator('#xrCard').count() == 0, json.dumps({"mode": a["mode"], "blend": a["blend"], "frames_in_1s": f1 - f0}))
    ok("full: optional features are reported as granted or refused, and a refused one (the page overlay) does not stop the session", a["granted"]["known"] and a["granted"]["local-floor"] is True and a["granted"]["hand-tracking"] is True and a["granted"]["dom-overlay"] is False and a["refType"] == "local-floor" and a["overlay"] is None, json.dumps(a["granted"]))
    face = s.ev("__ov.periop.viewSpot('patient')"); want = math.atan2(face[2][0] - a["P"][0], face[2][2] - a["P"][1]); got = math.atan2(a["facing"][0], a["facing"][2]); dyaw = abs(math.atan2(math.sin(got - want), math.cos(got - want)))
    ok("full: you stand at the case's place (Head of bed): your head is over the game's own spot, facing the patient, at your own height", a["place"] == "patient" and math.hypot(a["eyes"][0] - a["P"][0], a["eyes"][2] - a["P"][1]) < 0.005 and math.hypot(a["P"][0] - base["P"][0], a["P"][1] - base["P"][1]) < 0.01 and dyaw < 0.1 and abs(a["eyes"][1] - 1.6) < 0.005, json.dumps({"eyes": a["eyes"], "P": a["P"], "yaw_off_rad": round(dyaw, 3)}))
    s.ev("__iwer.position.set(0.3, 1.45, 0)"); s.wait(500); b = st(); moved = math.dist(a["eyes"], b["eyes"]); s.ev("__iwer.position.set(0, 1.6, 0)"); s.wait(400)
    ok("full: scale is 1:1 and real head movement moves the view: the head moved 0.335 m in the device's space and 0.335 m in the room, and the game's own position went with it across the floor (the head went 0.3 m sideways and 0.15 m down, so 0.3 m; 10 Dec 2026: until then it stayed at the place's spot)", abs(moved - math.hypot(0.3, 0.15)) < 0.01 and abs(math.hypot(b["P"][0] - a["P"][0], b["P"][1] - a["P"][1]) - 0.3) < 0.02 and math.hypot(b["P"][0] - b["eyes"][0], b["P"][1] - b["eyes"][2]) < 0.02, json.dumps({"moved_m": round(moved, 3), "game_moved_m": round(math.hypot(b["P"][0] - a["P"][0], b["P"][1] - a["P"][1]), 3)}))
    room = s.ev("(() => { const w = __ov.world, here = w.arch.placed.filter(q => q.room === 'or'), other = w.arch.placed.filter(q => q.room !== 'or'); return { statics: w.arch.statics.filter(o => o.visible).length, ground: w.arch.ground.visible, bg: !!w.scene.background, here: here.filter(q => q.root.visible).length, hereAll: here.length, other: other.filter(q => q.root.visible).length, patient: !!(__ov.periop.patient && __ov.periop.patient.root.visible) }; })()")
    ok("full: in AR the sky is not drawn and, by default, neither are the walls, floor and ceiling or other rooms' furniture; the patient and everything in the operating room are", a["roomHidden"] and a["background"] == "none" and room["statics"] == 0 and not room["ground"] and room["other"] == 0 and room["here"] >= base["here"] and room["here"] == room["hereAll"] and room["here"] > 5 and room["patient"], json.dumps({**room, "beforeSession": base["here"]}))      # 11 Dec 2026: in a headset the drug cart's top is laid out by itself (js/xr.js benchOut), so more things stand in the room than before the session: everything that is in the room is drawn, and nothing that was there is missing
    s.ev(X + ".setPref('room', 'show')"); s.wait(500); r2 = s.ev("__ov.world.arch.statics.filter(o => o.visible).length"); shot("ar-room-shown"); s.ev(X + ".setPref('room', 'auto')"); s.wait(500); r3 = s.ev("__ov.world.arch.statics.filter(o => o.visible).length")
    ok("full: the room switch works while in the session: shown draws the building again, hidden removes it", r2 == base["statics"] and r3 == 0, json.dumps({"shown": r2, "hidden": r3, "of": base["statics"]}))
    ok("full: both controllers are seen with their handedness and profiles, and xr.hand() gives each one's ray and grip in the room", len(a["sources"]) == 2 and {q["handedness"] for q in a["sources"]} == {"left", "right"} and all(q["kind"] == "controller" and q["profiles"] for q in a["sources"])
       and s.ev("(() => { const h = __ovxr.hand('right'), l = __ovxr.hand('left'), c = __ov.world.camera.position; return h.tracked && l.tracked && h.kind === 'controller' && !h.selecting && h.grip && h.ray.origin.distanceTo(c) < 1.2 && Math.abs(h.ray.direction.length() - 1) < 1e-6 && l.aim.position.distanceTo(h.aim.position) > 0.2; })()"), json.dumps([[q["handedness"], q["profiles"][0]] for q in a["sources"]]))

    # ---- the panels in the room
    pn = a["panel"]; dpan = math.hypot(pn["at"][0] - a["P"][0], pn["at"][2] - a["P"][1])
    ok("full: the case panel floats 1.2 m from where you stand with the last line said, the five places, the step list and 'Leave XR'; step text is 1.23 degrees tall at that distance", abs(dpan - 1.2) < 0.02 and "leave" in pn["rows"] and sum(1 for q in pn["rows"] if q.startswith("place:")) == 5 and sum(1 for q in pn["rows"] if q.startswith("step:")) >= 3 and len(pn["said"]) > 5 and pn["textDeg"]["step"] >= 1.2 and pn["textDeg"]["smallest"] >= 0.85, json.dumps({"dist": round(dpan, 3), "said": pn["said"][:60], "steps": len(pn["steps"]), "deg": pn["textDeg"]}))
    dom_steps = s.ev("[...document.querySelectorAll('#caseHud .ph.open .acts button.do')].map(b => [b.querySelector('span').textContent.trim(), b.classList.contains('did')])")
    ok("full: the steps on the room's panel are the page's own step list, in order, with the same done marks", [[q["text"], q["did"]] for q in pn["steps"]] == dom_steps[:len(pn["steps"])] and len(dom_steps) > 0, json.dumps(pn["steps"][:3]))
    v0 = a["vitals"]; mscr = s.ev("(async () => { const T = await import('three'), m = __ov.exhibits.clinical.screenIn('monitor', 'or'); m.updateWorldMatrix(true, false); const b = new T.Box3().setFromObject(m); return [(b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2]; })()")
    ok("full: the vital signs panel is fixed just above the patient monitor, a small copy rides the left wrist, and before any sensor is on every channel is blank", v0["shown"] and v0["small"] == "wrist" and math.hypot(v0["at"][0] - mscr[0], v0["at"][2] - mscr[2]) < 0.12 and 0 < v0["at"][1] - mscr[1] < 0.3 and v0["drawn"] == {"hr": "--", "spo2": "--", "nibp": "--/--", "etco2": "--", "rr": "--", "agent": None}, json.dumps(v0["drawn"]))

    # ---- a ray takes a thing and places it
    aim("spo2probe"); h1 = st(); tip = s.ev("__ov.hands.tip()"); shot("ray-on-probe")
    ok("full: the right controller's ray on the oximeter probe is the game's own pointing: the probe is what is pointed at, ringed, and named with what a select does", h1["hot"] and h1["hot"]["type"] == "thing" and h1["hot"]["id"] == "spo2probe" and s.ev("__ov.hands.hover && __ov.hands.hover.id") == "spo2probe" and tip and tip["label"] == "Pulse oximeter probe" and tip["verb"] == "Pick up" and any(q["id"] == "spo2probe" and q["hover"] for q in s.ev("__ov.hands.marks().map(q => ({ id: q.id, hover: q.hover }))")), json.dumps(tip))
    pull(); h2 = st(); grip0 = s.ev("(() => { const T = __ov.hands.held, g = __ovxr.hand('right').grip; return T && g ? T.obj.getWorldPosition(g.position.clone().set(0, 0, 0)).distanceTo(g.position) : null; })()")
    aim([a["P"][0] + 0.5, 1.3, a["P"][1] + 0.6]); s.wait(500); grip1 = s.ev("(() => { const T = __ov.hands.held, g = __ovxr.hand('right').grip; return T && g ? T.obj.getWorldPosition(g.position.clone().set(0, 0, 0)).distanceTo(g.position) : null; })()"); shot("probe-in-hand")
    ok("full: pulling the trigger takes it: the probe is in your hand, rides on the controller's grip and follows it when the hand moves", h2["held"] == "spo2probe" and grip0 is not None and grip0 < 0.25 and grip1 is not None and grip1 < 0.12 and s.ev("__ov.hands.last.type") == "take", json.dumps({"held": h2["held"], "from_grip_m": [grip0, grip1]}))
    rings = s.ev("__ov.hands.marks().filter(q => q.kind === 'place').map(q => q.id)"); m0 = s.ev(MON)
    aim("spo2@fingerL"); pull(settle=700); far = st(); m_far = s.ev(MON)
    ok("full: from the head of the bed the finger is out of reach (1.56 m from your eyes; the reach is 1.45 m), exactly as on the flat page: the select is refused, said on the panel, and the probe stays in your hand", far["held"] == "spo2probe" and not m_far["spo2"] and "step closer" in far["notice"], far["notice"])
    s.ev(LEAN, [0.3, 0.1]); s.wait(500)      # lean over the table, as a person does: the real head is what reach is measured from
    select("spo2@fingerL", settle=1200); h3 = st(); m1 = s.ev(MON); shot("probe-placed"); s.ev(LEAN, [-0.3, -0.1]); s.wait(400)
    ok("full: the places it can go are ringed, and a select on the left index finger puts it there: nothing in the hand, the oximeter is on in the case's record, and it is said", "spo2@fingerL" in rings and "spo2@fingerR" in rings and not m0["spo2"] and h3["held"] is None and m1["spo2"] and s.ev("__ov.hands.last.type") == "place" and len(m1["said"]) > 5 and m1["said"] != m0["said"], json.dumps({"rings": rings, "said": m1["said"][:90]}))
    pg.wait_for_function("(() => { const v = " + X + ".state().vitals.drawn; return v && /^[0-9]+$/.test(v.spo2); })()", timeout=15000); both = s.ev("(() => { const a = __ov.periop.kits.find(k => k.name === 'vitalsStrip').state().values; return [__ovxr.state().vitals.drawn, a]; })()"); v1, strip = both; shot("vitals-after-oximeter")
    ok("full: with the oximeter on, the room's vitals panel shows SpO2 and the pulse rate and nothing else: blood pressure, EtCO2 and the respiratory rate stay blank until their sensors are on. It reads the same as the page's vitals strip", NUM(v1["spo2"]) and NUM(v1["hr"]) and v1["nibp"] == "--/--" and v1["etco2"] == "--" and v1["rr"] == "--" and v1["agent"] is None and NUM(strip["spo2"]) and abs(int(v1["spo2"]) - int(strip["spo2"])) <= 1 and abs(int(v1["hr"]) - int(strip["hr"])) <= 2 and [strip[k] for k in ("nibp", "etco2", "rr", "agent")] == [v1[k] for k in ("nibp", "etco2", "rr", "agent")], json.dumps({"room": v1, "page": strip}))
    pn2 = st()["panel"]
    ok("full: the panel's last line is what the case just said", pn2["said"] == m1["said"], pn2["said"][:90])

    # ---- a ray press on the panel: a step, as on the page
    step = next((q for q in pn2["steps"] if not q["did"]), None); sid = "step:" + step["text"]; at = s.ev("(i) => " + X + ".rowAt(i)", sid)
    aim(at); h4 = st(); pull(settle=900); pn3 = st()["panel"]; done_dom = s.ev("(t) => [...document.querySelectorAll('#caseHud .acts button.do')].filter(b => b.querySelector('span').textContent.trim() === t).map(b => b.classList.contains('did'))[0]", step["text"]); shot("step-pressed")
    ok("full: a select on a step of the room's panel is a press on that step: it is done in the case, on the page's panel and on the room's", h4["hot"] and h4["hot"]["type"] == "panel" and h4["hot"]["row"] == sid and done_dom is True and any(q["text"] == step["text"] and q["did"] for q in pn3["steps"]), json.dumps({"step": step["text"], "hot": h4["hot"]}))

    # ---- teleport: a floor disc, then a panel button
    mk = {q["k"]: q for q in a["markers"]}
    ok("full: the five places are discs on the floor at the game's own spots; the one you stand on is not shown", len(mk) == 5 and not mk["patient"]["shown"] and all(mk[k]["shown"] for k in ("monitor", "worktop", "side", "door")), json.dumps({k: v["at"] for k, v in mk.items()}))
    aim([mk["worktop"]["at"][0], 0.25, mk["worktop"]["at"][1]]); h5 = st(); shot("ray-on-machine-disc"); pull(settle=1200); look(-0.3); t1 = st(); spot = s.ev("__ov.periop.viewSpot('worktop')"); want = math.atan2(spot[2][0] - t1["P"][0], spot[2][2] - t1["P"][1]); got = math.atan2(t1["facing"][0], t1["facing"][2]); dyaw = abs(math.atan2(math.sin(got - want), math.cos(got - want))); shot("at-machine")
    ok("full: pointing at the Machine disc and selecting stands you there at once: the game's place, your head and where you face all change, with no gliding", h5["hot"] and h5["hot"]["type"] == "marker" and h5["hot"]["k"] == "worktop" and t1["place"] == "worktop" and math.hypot(t1["P"][0] - mk["worktop"]["at"][0], t1["P"][1] - mk["worktop"]["at"][1]) < 0.02 and math.hypot(t1["eyes"][0] - t1["P"][0], t1["eyes"][2] - t1["P"][1]) < 0.005 and dyaw < 0.1 and abs(t1["eyes"][1] - 1.6) < 0.005, json.dumps({"P": t1["P"], "eyes": t1["eyes"], "yaw_off": round(dyaw, 3)}))
    ok("full: the panel came with you (1.2 m from the new place) and the Machine disc is now the hidden one", abs(math.hypot(t1["panel"]["at"][0] - t1["P"][0], t1["panel"]["at"][2] - t1["P"][1]) - 1.2) < 0.02 and not {q["k"]: q for q in t1["markers"]}["worktop"]["shown"] and {q["k"]: q for q in t1["markers"]}["patient"]["shown"])

    # ---- at the machine: press, hold, turn, with the ray
    bv0 = s.ev("__ov.hands.where('mach:bagvent')"); select("mach:bagvent", settle=800); bv1 = s.ev("__ov.hands.where('mach:bagvent')"); last = s.ev("({ type: __ov.hands.last.type, id: __ov.hands.last.id })")
    ok("full: a select on the bag / vent selector presses it: the game records the press and the selector changes", bv0["usable"] and last == {"type": "press", "id": "mach:bagvent"} and bv1["value"] != bv0["value"], json.dumps({"before": bv0["value"], "after": bv1["value"]}))
    aim("mach:flush"); s.ev(TRIG, ["right", 1]); s.wait(1500); mid = st(); sel = s.ev(X + ".hand('right').selecting"); s.ev(TRIG, ["right", 0]); s.wait(700); last = s.ev("({ type: __ov.hands.last.type, id: __ov.hands.last.id, phase: __ov.hands.last.phase, seconds: __ov.hands.last.seconds })"); flushes = s.ev("__ov.periop.case.runner.log.filter(e => /O2 flush held/.test(JSON.stringify(e))).length")
    ok("full: holding the trigger on the oxygen flush is a press-and-hold for as long as it is held, and the flush is written in the case's log", mid["grab"] == {"id": "mach:flush", "kind": "hold"} and sel is True and last["type"] == "hold" and last["id"] == "mach:flush" and last["phase"] == "end" and 0.8 < last["seconds"] < 3 and flushes == 1, json.dumps(last))
    o0 = s.ev("__ov.hands.where('mach:o2').value"); aim("mach:o2"); s.ev(TRIG, ["right", 1]); s.wait(400); g = st()["grab"]
    for k in range(1, 7): aim("mach:o2", sweep=-0.03 * k, settle=160)      # the ray swept 10 degrees to your right while held
    s.ev(TRIG, ["right", 0]); s.wait(600); o1 = s.ev("__ov.hands.where('mach:o2').value"); turns = s.ev("__ov.hands.last.type"); shot("o2-turned")
    ok("full: holding the trigger on the oxygen flow control and sweeping the ray sideways turns it, a step at a time", g == {"id": "mach:o2", "kind": "turn"} and o0 != o1 and turns == "turn", json.dumps({"before": o0, "after": o1}))

    # ---- the drug drawer in a headset: no flat sheet, the drug cart's top is laid out in the room instead (world/js/drug_bench.js; tools/xr_drugs_check.py does the drawing up)
    select("cart:drugs", settle=900); fg = st(); sheet_hidden = s.ev("document.getElementById('orKit').hidden"); bench_open = s.ev("__ov.periop.kits.find(k => k.name === 'drugs').bench.state().open")
    ok("full: selecting the drug drawer (it used to open a flat sheet, invisible in a headset, which was closed again with a notice) now opens no flat sheet and gives no flat-panel notice: the drug cart's top, with its vials, syringes and labels, is laid out in the room", sheet_hidden and "flat panel" not in fg["notice"] and s.ev("__ov.hands.last.id") == "cart:drugs" and bench_open, fg["notice"])

    # ---- the other way to move: a place button on the panel; and hands instead of controllers
    s.ev("__iwer.primaryInputMode = 'hand'"); s.wait(900); hs = st(); joint = s.ev("(() => { const j = __ovxr.hand('right').joint('index-finger-tip'); return j ? j.position.toArray() : null; })()")
    ok("full: with tracked hands instead of controllers the sources are hands, each with a ray, and finger joints can be read", len(hs["sources"]) == 2 and all(q["kind"] == "hand" for q in hs["sources"]) and s.ev(X + ".hand('right').kind") == "hand" and joint is not None, json.dumps([[q["handedness"], q["kind"], q["profiles"][:1]] for q in hs["sources"]]))
    at = s.ev("(i) => " + X + ".rowAt(i)", "place:side"); aim(at, settle=600); h6 = st(); pull(hold=350, settle=1300); look(-0.55); t2 = st(); shot("bedside-by-pinch")
    ok("full: a pinch is a select: aimed at 'Bedside' on the panel, it stands you at the bedside", h6["hot"] and h6["hot"]["row"] == "place:side" and t2["place"] == "side" and math.hypot(t2["eyes"][0] - t2["P"][0], t2["eyes"][2] - t2["P"][1]) < 0.005 and math.hypot(t2["P"][0] - mk["side"]["at"][0], t2["P"][1] - mk["side"]["at"][1]) < 0.02, json.dumps({"place": t2["place"], "P": t2["P"]}))
    s.ev("__iwer.primaryInputMode = 'controller'"); s.wait(700)

    # ---- leaving
    at = s.ev("(i) => " + X + ".rowAt(i)", "leave"); aim(at, settle=600); pull(settle=1500); pg.wait_for_function("!" + X + ".presenting", timeout=10000); s.wait(1500)
    e = st(); after = s.ev("(() => { const w = __ov.world, c = w.renderer.domElement; return { canvas: [c.width, c.height], fov: +w.camera.fov.toFixed(2), prefFov: w.prefs.fov, statics: w.arch.statics.filter(o => o.visible).length, bg: !!w.scene.background, fog: !!w.scene.fog, handOn: __ov.hands.hand.parent === w.camera, aimed: __ov.hands.aimed, xr: document.body.dataset.xr || null, enabled: w.renderer.xr.enabled, xrOn: w.xrOn, covered: w.covered, f: w.renderer.info.render.frame, proj: +(1 / Math.tan(w.camera.fov * Math.PI / 360) - w.camera.projectionMatrix.elements[5]).toFixed(4), P: [w.P.x, w.P.z], place: __ov.periop.place, inDom: c.isConnected && !!c.closest('#worldStage') }; })()"); s.wait(700); f2 = s.ev("__ov.world.renderer.info.render.frame"); shot("left-xr", flat=True)
    ok("full: 'Leave XR' on the panel ends the session and the ordinary site is back: the same picture size, field of view, sky and building, the page's own loop drawing, the pointer and the hand as before", not e["presenting"] and after["canvas"] == base["canvas"] and abs(after["fov"] - after["prefFov"]) < 0.5 and after["statics"] == base["statics"] and after["bg"] and after["fog"] == base["fog"] and after["handOn"] and not after["aimed"] and after["xr"] is None and not after["enabled"] and not after["xrOn"] and not after["covered"] and after["inDom"] and abs(after["proj"]) < 0.001 and f2 > after["f"] + 3, json.dumps(after))
    ok("full: you are where XR left you (the bedside), and the case kept running", after["place"] == "side" and math.hypot(after["P"][0] - t2["P"][0], after["P"][1] - t2["P"][1]) < 0.01 and s.ev("!!(__ov.periop.case && __ov.periop.run.started && !__ov.periop.run.sheet)"))
    q = s.press_at("nibpcuff"); held = s.ev("__ov.hands.held && __ov.hands.held.id"); hp = s.ev("(() => { const o = __ov.hands.held && __ov.hands.held.obj; return o ? o.parent === __ov.hands.hand && __ov.hands.hand.parent === __ov.world.camera : false; })()"); shot("flat-again-cuff-taken", flat=True)
    ok("full: back on the flat page a click with the mouse picks a thing up as it always did (the blood pressure cuff, in front of your eyes)", held == "nibpcuff" and hp, json.dumps({"held": held}))
    s.ev("(() => { const b = document.querySelector('.hheld [data-back]'); if (b) b.click(); })()"); s.wait(500)

    # ---- the closed view (VR), chosen in the card
    pg.locator('#caseHud [data-xr]').click(); s.wait(300); pg.locator('#xrCard [data-mode="vr"]').click(); s.wait(200); vr_text = pg.locator('#xrCard [data-go]').inner_text(); pg.locator('#xrCard [data-go]').click(); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=20000); s.wait(1200); v = st(); shot("entered-vr-bedside")
    ok("full: the card's switch to the closed view enters immersive-vr: opaque, the sky and the whole room drawn by default, standing where you stood", "VR" in vr_text and v["mode"] == "immersive-vr" and v["see"] == "opaque" and v["background"] == "sky" and not v["roomHidden"] and s.ev("__ov.world.arch.statics.filter(o => o.visible).length") == base["statics"] and v["place"] == "side" and math.hypot(v["eyes"][0] - v["P"][0], v["eyes"][2] - v["P"][1]) < 0.005, json.dumps({"mode": v["mode"], "see": v["see"]}))
    # ---- the case ends while you are in the session (test setup: the page's own "End the case"; the room's own button is checked in tools/xr_room_check.py).
    # Changed 6 Dec 2026: the session no longer ends itself; the debrief is drawn on the room's panel (js/xr_debrief.js) and Leave XR there ends the session.
    s.ev("document.querySelector('#caseHud [data-end]').click()"); pg.wait_for_function(X + ".state().page.open", timeout=15000); s.wait(1500); e = st(); shot("case-ended-debrief-in-the-room")
    ok("full: when the case ends during a session the session STAYS: the debrief is drawn on the room's panel, with its own paging, 'Leave XR' and 'Back to the bay'", e["presenting"] and e["page"]["open"] and "Debrief" in e["page"]["text"] and "leave" in e["panel"]["rows"] and "back-to-bay" in e["panel"]["rows"], json.dumps({"presenting": e["presenting"], "pages": e["page"]["of"], "rows": e["panel"]["rows"][:6]}))
    at = s.ev("(i) => " + X + ".rowAt(i)", "leave"); aim(at, settle=600); pull(settle=1500); pg.wait_for_function("!" + X + ".presenting", timeout=10000); s.wait(1200)
    deb = s.ev("(() => { const e = document.getElementById('wPlace'); return { shown: !e.hidden, text: e.textContent.slice(0, 40), xrOn: __ov.world.xrOn, bg: !!__ov.world.scene.background }; })()"); shot("left-xr-debrief-on-the-page", flat=True)
    ok("full: 'Leave XR' on the debrief panel ends the session and the debrief is on the page to read", deb["shown"] and "Debrief" in deb["text"] and not deb["xrOn"] and deb["bg"], json.dumps(deb))
    gl = [w for w in s.warns if "GL_INVALID" in w]
    ok("full: no page errors and no graphics errors in or out of the session", not s.errs and not gl, json.dumps((s.errs + gl)[:4]))
    s.b.close()


def bare(p):
    s = session(p, "bare", BARE); s.open_case(start=False); s.wait(1500); pg = s.pg; st = lambda: s.ev(X + ".state()")      # the patient is on the table; the clock has not started
    s0 = st(); pg.locator('#caseHud [data-xr]').click(); s.wait(300); txt = pg.locator('#xrCard').inner_text(); modes = pg.locator('#xrCard [data-mode]').count()
    ok("bare: a device that offers only the closed view gets the button, and the card says closed (VR) only, with no choice to make", not s0["support"]["ar"] and s0["support"]["vr"] and modes == 0 and "closed (VR) only" in txt and "Enter VR" in txt, json.dumps(s0["support"]))
    pg.locator('#xrCard [data-go]').click(); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=20000); s.wait(1200); a = st(); eye = s.ev("__ov.world.eyeHeight"); s.ev("document.body.classList.add('xrshot')"); s.ev("__iwer.quaternion.set(Math.sin(-0.35), 0, 0, Math.cos(-0.35))"); s.wait(400); pg.screenshot(path=os.path.join(OUT, "bare-01-vr-no-floor.png")); s.ev("document.body.classList.remove('xrshot')")
    ok("bare: with the floor and hand tracking refused the session still starts, on the 'local' space, and says what was refused", a["presenting"] and a["mode"] == "immersive-vr" and a["refType"] == "local" and a["granted"]["local-floor"] is False and a["granted"]["hand-tracking"] is False, json.dumps({"ref": a["refType"], "granted": a["granted"]}))
    ok("bare: with no known floor your eyes are put at the game's standing height (the device's own height, 1.25 m here, would mean nothing), over the place, and the controllers still point", abs(a["eyes"][1] - eye) < 0.005 and math.hypot(a["eyes"][0] - a["P"][0], a["eyes"][2] - a["P"][1]) < 0.005 and len(a["sources"]) == 2, json.dumps({"eyes": a["eyes"], "eye": round(eye, 3)}))
    pn = a["panel"]; at = s.ev("(i) => " + X + ".rowAt(i)", "start:list")
    ok("bare: before the clock starts the room's panel says so and offers the step list; running from memory is said to need typing or speech", "start:list" in pn["rows"] and not any(q.startswith("step:") for q in pn["rows"]) and not s.ev("__ov.periop.run.started") and at is not None, json.dumps(pn["rows"]))
    s.ev(AIM, ["right", at, 0]); s.wait(500); s.ev(TRIG, ["right", 1]); s.wait(250); s.ev(TRIG, ["right", 0]); s.wait(1500); b = st()
    ok("bare: a select on 'Start with the step list' starts the case's clock from inside the session, and the panel becomes the step list", s.ev("__ov.periop.run.started && __ov.periop.run.mode") == "list" and sum(1 for q in b["panel"]["rows"] if q.startswith("step:")) >= 3 and "start:list" not in b["panel"]["rows"], json.dumps(b["panel"]["rows"][:9]))
    s.ev(AIM, ["right", "spo2probe", 0]); s.wait(500); s.ev(TRIG, ["right", 1]); s.wait(250); s.ev(TRIG, ["right", 0]); s.wait(700)
    ok("bare: and the ray takes a thing there too", st()["held"] == "spo2probe")
    s.ev(X + ".leave()"); pg.wait_for_function("!" + X + ".presenting", timeout=10000); s.wait(800)
    ok("bare: no page errors", not s.errs and not [w for w in s.warns if "GL_INVALID" in w], json.dumps(s.errs[:4]))
    s.b.close()


def none(p):
    s = session(p, "none", None); s.open_case(); s.wait(1500); pg = s.pg
    sup = s.ev(X + ".support"); pg.click('#mark'); s.wait(300); rows = pg.locator('#menu [data-xr]').count(); menu = pg.locator('#menu .row').count(); pg.click('#mark')
    ok("none: an ordinary browser with no headset is offered nothing: no XR button in the case panel or the menu, no card, and the session cannot be entered", sup["checked"] and not sup["ar"] and not sup["vr"] and pg.locator('[data-xr]').count() == 0 and rows == 0 and menu >= 8 and pg.locator('#xrCard').count() == 0 and s.ev("document.body.dataset.xr === undefined && !__ov.world.xrOn && !__ov.world.renderer.xr.enabled && !__ov.hands.aimed"), json.dumps(sup))
    ok("none: no page errors", not s.errs, json.dumps(s.errs[:4]))
    s.b.close()


def testpage(p):
    b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]); errs = []
    for tag, boot in (("emulated", FULL), ("plain", None)):
        ctx = b.new_context(viewport={"width": 1100, "height": 1400}, service_workers="block"); pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)[:200])); pg.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" else None)
        if boot: ctx.add_init_script(path=IWER); ctx.add_init_script(boot)
        pg.goto(f"http://127.0.0.1:{PORT}/world/xr-test.html?t=12"); pg.wait_for_function("window.__xrtest && window.__xrtest.before.secure !== undefined && !/Checking/.test(document.getElementById('t1').textContent)", timeout=20000); pg.wait_for_timeout(500)
        bf = pg.evaluate("window.__xrtest.before"); t1 = pg.inner_text("#t1"); pg.screenshot(path=os.path.join(OUT, f"testpage-{tag}-1.png"), full_page=True)
        if not boot:
            ok("test page, plain browser: says in words that the address is secure, WebXR is present but neither view is offered, and both test buttons are off", bf["secure"] and bf["ar"] is False and bf["vr"] is False and pg.is_disabled("#goAR") and pg.is_disabled("#goVR") and "neither view" in pg.inner_text("#status") and "Secure address: yes" in pg.input_value("#out"), t1.replace("\n", " ")[:160]); ctx.close(); continue
        ok("test page, emulated headset: before anything is started it reports a secure address, WebXR present, both views offered, and marks the run as emulated", bf["secure"] and bf["xr"] and bf["ar"] and bf["vr"] and bf["emulated"] and "emulated" in t1 and not pg.is_disabled("#goAR") and not pg.is_disabled("#goVR"), t1.replace("\n", " ")[:160])
        pg.click("#goVR"); pg.wait_for_timeout(3000); pg.evaluate("(() => { const d = __iwer; d.position.set(0.1, 1.6, 0.05); d.controllers.right.position.set(0.2, 1.3, -0.3); d.controllers.right.updateButtonValue('trigger', 1); })()"); pg.wait_for_timeout(400); pg.evaluate("__iwer.controllers.right.updateButtonValue('trigger', 0)"); pg.screenshot(path=os.path.join(OUT, "testpage-emulated-2-running.png"))
        pg.wait_for_function("window.__xrtest.tests.length && /finished/.test(document.getElementById('status').textContent)", timeout=30000); T = pg.evaluate("window.__xrtest.tests[0]"); out = pg.input_value("#out"); res = pg.inner_text("#res"); pg.screenshot(path=os.path.join(OUT, "testpage-emulated-3-results.png"), full_page=True)
        ok("test page: the closed-view test ran its tiny scene, measured frames a second over ten seconds, and ended by itself", T["started"] and not T["error"] and T["fps"] and T["fps"] > 1 and T["seconds"] >= 12 and T["frames"] > 20, json.dumps({"fps": T["fps"], "worst_ms": T["worstMs"], "frames": T["frames"], "seconds": T["seconds"]}))
        ok("test page: it lists the features granted, the reference spaces, the inputs seen with handedness and profiles, the select it saw and the picture size", T["granted"] is not None and "hand-tracking" in T["granted"] and T["spaces"]["local-floor"] and T["spaces"]["local"] and len(T["inputs"]) == 2 and all(i["profiles"] for i in T["inputs"]) and T["selects"] >= 1 and T["blend"] == "opaque" and T["eye"] and T["headMoved"] > 0.05, json.dumps({"granted": T["granted"], "spaces": T["spaces"], "inputs": [[i["handedness"], i["kind"]] for i in T["inputs"]], "selects": T["selects"], "eye": T["eye"]}))
        font = pg.evaluate("Math.min(...[...document.querySelectorAll('#res td b, #t1 td b')].map(e => parseFloat(getComputedStyle(e).fontSize)))")
        ok("test page: the answers are large (26 px) and in plain words, and the same results are in the text box to copy", font >= 26 and "Frames a second" in res and "Hands, controllers or pointers seen" in res and "CLOSED (VR) TEST" in out and f"Frames a second over the first 10 s (nine cubes): {T['fps']}" in out and "Inputs seen: [" in out and "NOTE: automated or emulated browser" in out, out.split("\n")[0])
        ctx.close()
    ok("test page: no page errors", not errs, json.dumps(errs[:4])); b.close()


with sync_playwright() as p:
    for fn in (full, bare, none, testpage):
        try: fn(p)
        except Exception as e: ok(f"{fn.__name__}: the run completed", False, repr(e)[:400])
good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "xr_check.json"), "w"), indent=1)
print(f"xr_check: {good} of {len(R)} pass (EMULATED headset: IWER; no XR device)"); sys.exit(0 if good == len(R) else 1)
