"""xr_room_check.py: running a whole case without leaving the headset, EMULATED (IWER 2.9.2, the same emulator as tools/xr_check.py).

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_room_check.py OUT ACCOUNT.json PORT

NOT A DEVICE. Nothing here says anything about the owner's XREAL AURA. What is shown: the code path of world/js/xr_vent_panel.js (the
ventilator's controls on the machine), world/js/xr_debrief.js and the case panel's "End the case" in world/js/xr.js, run against a faithful
WebXR API with controllers whose rays are aimed and whose triggers are pulled, as xr_check.py does.

Test setup, said as such: the case is opened with the page's own routes (hands_drive.Session), induced and intubated BY HAND on the flat
page (tools/airway_drive.py) before the session is entered, because laryngoscopy has its own check (or_airway_check.py) and a tube in is
what a capnogram needs. Everything after "entering the headset" is a ray and a trigger.

The window is 1280 x 720 CSS px at a device scale of 2: the emulator draws both eyes side by side (2560 x 1440 pictures), and each picture is
also saved as its left eye alone (-left-eye.png, 1280 x 1440) for reading text.

Two sessions:
  A  the ventilator panel (each control, one source of truth with the flat tab, bag -> vent produces mechanical ventilation and a
     capnogram), the whole step list pressed in XR (every step, every phase), the case ended, the debrief in the room, Leave XR
  B  "End the case" on the case panel (asked twice), the debrief paged and compared with the flat one, Back to the bay, and a new case
     begun from the bay's panel without leaving the session"""
import json, math, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from airway_drive import Airway

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8304"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; window.__ovXrFree = true; })();"
X = "__ovxr"
AIM = """async ([hand, at, sweep]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer;
  const to = new T.Vector3(...(typeof at === 'string' ? __ov.hands.where(at).at : at));
  const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize(); const r = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0));
  const from = cam.position.clone().addScaledVector(r, hand === 'left' ? -0.2 : 0.2).addScaledVector(f, 0.22); from.y -= 0.32;
  const qw = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(from, to, new T.Vector3(0, 1, 0)));
  if (sweep) qw.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), sweep));
  const qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qw), pd = x.toDevice(from.toArray()), hd = x.deviceHead(); pd[0] += d.position.x - hd[0]; pd[1] += d.position.y - hd[1]; pd[2] += d.position.z - hd[2];
  const c = d.primaryInputMode === 'hand' ? d.hands[hand] : d.controllers[hand]; c.position.set(pd[0], pd[1], pd[2]); c.quaternion.set(qd.x, qd.y, qd.z, qd.w); return from.toArray(); }"""
TRIG = "([hand, v]) => { const d = __iwer; if (d.primaryInputMode === 'hand') d.hands[hand].updatePinchValue(v); else d.controllers[hand].updateButtonValue('trigger', v); }"
SNAP = "(() => { const C = __ov.periop.case, s = C.runner.snapshot(), p = C.runner.p; return { mode: s.ventMode, tv: s.ventSetTV, rr: s.ventSetRR, peep: s.ventSetPeep, pi: s.ventSetPressure, mv: s.mv, mechMV: s.mechanicalMV, tvMeas: s.tv, ppeak: s.ppeak, dev: s.airwayDevice, capno: !!s.capnogramPresent, etco2: s.etco2, mechVent: !!p.isMechanicallyVentilated, t: s.t, fio2: s.fio2, o2: s.o2Flow, air: s.airFlow }; })()"
KIT = "__ov.periop.kits.find(k => k.name === 'orMachine')"


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:600] if detail else ""), flush=True)


def norm(t): return re.sub(r"\s+", "", t or "")


class Run:
    def __init__(self, p, tag, start=True):
        self.s = s = Session(p, PORT, ACC, tag, 1280, 720, scale=2); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL)
        s.ctx.add_init_script("addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body.xrshot #world > :not(#worldStage), body.xrshot .mark, body.xrshot #xrCard, body.xrshot #orKitBar, body.xrshot #orKit, body.xrshot #vitalsStrip, body.xrshot #reachBar, body.xrshot .tip, body.xrshot #wPlace, body.xrshot #caseHud { visibility: hidden !important; }'; document.head.appendChild(st); });")
        s.warns = []; s.pg.on("console", lambda m: s.warns.append(m.text[:200]) if m.type == "warning" and ("GL_INVALID" in m.text or "THREE" in m.text) else None)
        s.open_case(start=start); s.wait(1500); self.pg = s.pg; self.n = 0; self.tag = tag
    def st(self): return self.s.ev(X + ".state()")
    def shot(self, name, flat=False):
        self.n += 1; self.s.ev("(v) => document.body.classList.toggle('xrshot', v)", not flat); self.s.wait(150); f = os.path.join(OUT, f"{self.tag}-{self.n:02d}-{name}.png"); self.pg.screenshot(path=f); self.s.ev("document.body.classList.remove('xrshot')")
        if not flat:      # the emulator draws both eyes side by side in the window: the left eye alone, at the same pixel density, for reading
            from PIL import Image; im = Image.open(f); im.crop((0, 0, im.width // 2, im.height)).save(f[:-4] + "-left-eye.png")
    def look(self, pitch): self.s.ev("(a) => __iwer.quaternion.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2))", pitch); self.s.wait(350)
    def face(self, point, dist=None):
        """Move the emulated head to `dist` metres from a point of the room (level with it, along the line from where you stand) and turn it to look at it (a person leaning in to read)."""
        self.s.ev("""async ([pt, dist]) => { const T = await import('three'), x = __ovxr, d = __iwer, e = new T.Vector3(...x.state().eyes), p = new T.Vector3(...pt);
          if (dist) { const h = p.clone().sub(e); h.y = 0; const L = h.length(); if (L > dist) { const mv = h.normalize().multiplyScalar(L - dist); mv.y = p.y - e.y; const a = x.toDevice([0, 0, 0]), b = x.toDevice(mv.toArray()); d.position.set(d.position.x + b[0] - a[0], d.position.y + b[1] - a[1], d.position.z + b[2] - a[2]); } }
          await new Promise((r) => setTimeout(r, 300)); const e2 = new T.Vector3(...x.state().eyes), dir = p.clone().sub(e2).normalize(), rq = new T.Quaternion(...x.rigQuaternion()).invert(), dd = dir.applyQuaternion(rq);
          const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, -1), dd); const eu = new T.Euler().setFromQuaternion(q, 'YXZ'); eu.z = 0; q.setFromEuler(eu); d.quaternion.set(q.x, q.y, q.z, q.w); }""", [point, dist]); self.s.wait(600)
    def aim(self, at, hand="right", sweep=0, settle=350): self.s.ev(AIM, [hand, at, sweep]); self.s.wait(settle)
    def pull(self, hand="right", hold=220, settle=450): self.s.ev(TRIG, [hand, 1]); self.s.wait(hold); self.s.ev(TRIG, [hand, 0]); self.s.wait(settle)
    def select(self, at, **kw): self.aim(at, kw.pop("hand", "right"), settle=kw.pop("aim_settle", 350)); self.pull(**kw)
    def row(self, rid):
        return self.s.ev("(i) => " + X + ".rowAt(i)", rid)
    def press_row(self, rid, **kw):
        at = self.row(rid)
        if at is None: return False
        self.select(at, **kw); return True
    def enter(self):
        pg = self.pg; pg.locator('#caseHud [data-xr]').click(); self.s.wait(300); pg.locator('#xrCard [data-go]').click()
        pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=20000); self.s.wait(1200)
    def sim(self): return self.s.ev(SNAP)


def clamp_step(cur, by, lo, hi, d): return min(hi, max(lo, round((cur + d * by) / by) * by))


def session_a(p):
    r = Run(p, "A"); s, pg = r.s, r.pg
    # ---- test setup: induce and intubate by hand on the flat page (tools/airway_drive.py), then the clock stays at 1x
    a = Airway(s); a.induce(); res = a.intubate(); t0 = r.sim()
    ok("A setup: the tube is in by hand on the flat page (the engine has it, the circuit is on)", res["dev"] == "intubated" and t0["dev"] == "intubated", json.dumps({"dev": res["dev"], "attempts": res["attempts"]}))
    r.enter(); a0 = r.st()
    ok("A: the session is entered (AR) at the case's place", a0["presenting"] and a0["mode"] == "immersive-ar" and a0["inCase"], json.dumps({"place": a0["place"]}))
    # ---- stand at the machine: the panel's Machine button
    r.press_row("place:worktop", settle=1300); r.look(-0.3); s.wait(500); a1 = r.st(); vp0 = s.ev(KIT + ".state().vent")
    pn = a1["panel"]
    ok("A: standing at the Machine place the ventilator panel is in the room, in front of the machine's own ventilator screen, with a button for each mode and each setting's less and more", a1["place"] == "worktop" and vp0["shown"] and len(vp0["ids"]) == 11 and all(i in vp0["ids"] for i in ["mach:vent:mode0", "mach:vent:mode1", "mach:vent:mode2", "mach:vent:tv-", "mach:vent:tv+", "mach:vent:rr-", "mach:vent:rr+", "mach:vent:peep-", "mach:vent:peep+", "mach:vent:pi-", "mach:vent:pi+"]), json.dumps(vp0["ids"]))
    # text size in degrees at the standing position
    eyes = a1["eyes"]; cx = vp0["at"]; d = math.dist(eyes, cx)
    st_deg = s.ev("(d) => { const K = 0.48 / 1280, f = (px) => +(2 * Math.atan(px * K / 2 / d) * 180 / Math.PI).toFixed(2); return { label42px: f(42), value64px: f(64), readout50px: f(50), readoutLabel29px: f(29), note28px: f(28), button100px: f(100) }; }", d)
    r.shot("vent-panel-at-the-machine")
    ok("A: text size on the ventilator panel at the standing position is reported (distance from the eyes to the panel's middle)", 0.5 < d < 1.8, json.dumps({"eyes_to_panel_m": round(d, 3), "em_deg": st_deg}))
    # the panel starts at whatever the engine has
    e0 = r.sim(); dr = vp0["drawn"]
    ok("A: the panel starts at the engine's own settings (mode, tidal volume, rate, PEEP, pressure above PEEP): nothing is preset or suggested", dr and dr["mode"] == e0["mode"] and dr["tv"] == e0["tv"] and dr["rr"] == e0["rr"] and dr["peep"] == e0["peep"] and dr["pi"] == e0["pi"], json.dumps({"drawn": {k: dr[k] for k in ("mode", "tv", "rr", "peep", "pi")} if dr else None, "engine": {k: e0[k] for k in ("mode", "tv", "rr", "peep", "pi")}}))
    # one source of truth: the step table is the flat sheet's own
    src = open(os.path.join(HERE, "..", "world", "js", "or_kit_ui.js")).read(); m = re.search(r"const STEP = (\{[^;]*\}), SNAPK", src)
    sheet_tbl = {k: [a_, int(b_), int(c_), int(d_)] for k, a_, b_, c_, d_ in re.findall(r"(\w+): \['(\w+)', (\d+), (\d+), (\d+)\]", m.group(1))}
    kit_tbl = s.ev(KIT + ".api.steps.VENT"); same = set(sheet_tbl) == set(kit_tbl) and all(kit_tbl[k][:4] == v for k, v in sheet_tbl.items())
    ok("A: the panel's step sizes and limits are the flat sheet's own STEP table (read from js/or_kit_ui.js): same setting names, steps, lowest and highest", same, json.dumps({"sheet": sheet_tbl, "kit": {k: v[:4] for k, v in kit_tbl.items()}}))
    # ---- each control, by a ray and a trigger
    LIM = {"tv": ("tv", 50, 50, 1500), "rr": ("rr", 1, 4, 40), "peep": ("peep", 1, 0, 20), "pi": ("pi", 1, 5, 40)}; allok = True; log = []
    r.face(vcx := vp0["at"], 0.7); r.shot("vent-panel-reading-distance")
    r.aim("mach:vent:tv+"); tip = s.ev("__ov.hands.tip()"); h = r.st()["hot"]; r.shot("ray-on-tidal-volume-more")
    ok("A: a ray on the tidal volume's More button is the game's own pointing: the thing is named with what a select does and the value it holds", h and h["type"] == "thing" and h["id"] == "mach:vent:tv+" and tip and "Tidal volume" in tip["label"] and tip["value"] and "mL" in tip["value"], json.dumps(tip))
    for k in ("tv", "rr", "peep", "pi"):
        for dr_, sgn in ((1, "+"), (-1, "-")):
            before = r.sim(); r.select(f"mach:vent:{k}{sgn}", settle=450); after = r.sim(); want = clamp_step(before[k], LIM[k][1], LIM[k][2], LIM[k][3], dr_); shown = s.ev(KIT + ".state().vent.drawn")
            good = after[k] == want and shown[k] == after[k]; allok &= good; log.append([k + sgn, before[k], after[k], want, shown[k]])
            if k == "tv" and sgn == "+": r.shot("setting-changed-tidal-volume-550")
    ok("A: each of the eight less / more buttons changes the matching engine setting by the flat sheet's step and the panel shows the new value (setting, before, after, expected, drawn)", allok, json.dumps(log))
    # a limit: from one step above the lowest PEEP, two presses of Less: it stops at the lowest and does not go on (test setup: the engine is set there)
    s.ev("__ov.periop.case.vent({ setPeep: 1 })"); s.wait(300); r.select("mach:vent:peep-", settle=450); p1 = r.sim()["peep"]; r.select("mach:vent:peep-", settle=450); p2 = r.sim()["peep"]
    ok("A: at the lowest value of a setting a press of Less leaves it there (PEEP 1 -> 0 -> 0), the engine's own limit as the sheet has", p1 == 0 and p2 == 0, json.dumps([p1, p2]))
    s.ev("__ov.periop.case.vent({ setPeep: 5 })"); s.wait(300)
    # modes
    ml = []; goodm = True
    for md in (2, 1, 0):
        r.select(f"mach:vent:mode{md}", settle=500); e = r.sim(); shown = s.ev(KIT + ".state().vent.drawn"); g = e["mode"] == md and shown["mode"] == md; goodm &= g; ml.append([md, e["mode"], shown["mode"]])
    ok("A: the three mode buttons (bag, volume, pressure) set the engine's ventilator mode and the panel shows it (asked, engine, drawn)", goodm, json.dumps(ml))
    # ---- bag -> vent with settings made on the panel: mechanical ventilation, a capnogram, a minute volume
    pre = r.sim(); r.select("mach:vent:tv+", settle=400); r.select("mach:vent:rr+", settle=400); r.select("mach:vent:peep+", settle=400); mid = r.sim()
    ok("A: before the switch the selector is on BAG (mode 0), the engine reports no mechanical minute ventilation, and the settings were just made with the panel's buttons", mid["mode"] == 0 and mid["mechMV"] in (0, None) or mid["mechMV"] == 0, json.dumps({k: mid[k] for k in ("mode", "tv", "rr", "peep", "mv", "mechMV", "mechVent")}))
    r.select("mach:vent:mode1", settle=600); r.shot("vent-mode-volume")
    t_end = s.ev("performance.now()") + 60000; got = None
    while s.ev("performance.now()") < t_end:
        e = r.sim()
        if e["mode"] == 1 and e["mv"] and e["mv"] > 0 and e["capno"] and e["etco2"] > 5 and e["mechVent"]: got = e; break
        s.wait(1000)
    ok("A: with the settings from the 3D panel and the selector on VENT the engine ventilates the patient mechanically: minute ventilation above 0, a capnogram present and an end-tidal CO2 with the tube in (mode, set volume, rate, PEEP, measured minute volume L/min, measured volume mL, EtCO2)", got is not None, json.dumps({k: (got or e)[k] for k in ("mode", "tv", "rr", "peep", "mv", "tvMeas", "capno", "etco2", "mechVent")}))
    vd = s.ev(KIT + ".state().vent.drawn"); r.shot("vent-running-readouts")
    ok("A: and the panel's readouts are the engine's numbers: peak pressure, minute ventilation and measured volume as drawn on it", got is not None and vd and any(f"{got['mv']:.1f}" in x for x in vd["readouts"]) and any(f"{got['ppeak']:.1f}" in x for x in vd["readouts"]), json.dumps(vd["readouts"] if vd else None))
    # the machine body no longer offers the flat sheet in XR
    wb = s.ev("__ov.hands.where('mach:open')")
    ok("A: in the session the machine's body does not offer 'Open its controls' (a flat sheet): the controls are on the machine", wb is None or not wb["usable"], json.dumps(wb and {k: wb[k] for k in ("usable",)}))
    # wide shot: from behind and above, the panels and where you stand (a marker for where the anaesthetist stands is added for the picture only)
    s.ev("__iwer.position.set(0, 1.6, 0)"); s.ev("__iwer.quaternion.set(0, 0, 0, 1)"); r.look(-0.3); s.wait(500)
    s.ev("""async () => { const T = await import('three'), w = __ov.world, m = new T.Mesh(new T.CylinderGeometry(0.14, 0.14, 1.65, 24), new T.MeshBasicMaterial({ color: 0xff2bd6, transparent: true, opacity: 0.35, depthTest: true })); m.name = 'check_marker_anaesthetist'; m.position.set(w.P.x, 0.825, w.P.z); w.scene.add(m); }""")
    s.ev("""async () => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer; const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize();
      const a = x.toDevice([0, 0, 0]), rt = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0)).multiplyScalar(1.3), b = x.toDevice(f.multiplyScalar(-2.2).add(rt).add(new T.Vector3(0, 0.5, 0)).toArray()); d.position.set(d.position.x + b[0] - a[0], d.position.y + b[1] - a[1], d.position.z + b[2] - a[2]); }""")
    vm = vd and s.ev(KIT + ".state().vent.at"); r.face([vm[0], vm[1] - 0.25, vm[2]]); s.wait(500); r.shot("wide-from-beside-and-behind-the-anaesthetist")
    sp = s.ev("(() => [__ov.world.P.x, __ov.world.P.z])()"); cp = a1["panel"]["at"]; vpa = vd and s.ev(KIT + ".state().vent.at")
    ok("A: wide shot taken from 2.2 m behind, 1.3 m to the right and 0.5 m above where the anaesthetist stands at the machine (picture only; the magenta column is a marker the check adds at the standing place)", True, json.dumps({"stand": sp, "case_panel": cp, "vent_panel": vpa}))
    s.ev("(() => { const m = __ov.world.scene.getObjectByName('check_marker_anaesthetist'); if (m) m.parent.remove(m); })()")
    s.ev("__iwer.position.set(0, 1.6, 0)"); s.ev("__iwer.quaternion.set(0, 0, 0, 1)"); s.wait(500); r.look(-0.3)
    # ---- the whole step list, in XR: every phase, every step
    CAP = "(() => { window.__clicks = []; document.getElementById('caseHud').addEventListener('click', (e) => { const b = e.target.closest('button[data-a]'); if (b && e.isTrusted === false) window.__clicks.push(b.dataset.a); }, true); })()"
    s.ev(CAP); s.ev("document.querySelector('#caseHud [data-speed=\"8\"]').click()")
    phases = [q for q in r.st()["panel"]["rows"] if q.startswith("phase:")]; res = []; every_ok = True; allsteps = 0
    for ph in phases:
        title = ph[6:]; r.press_row(ph, settle=500)
        # what the page lists for this phase (a header pressed while its phase is open closes it: pressed again it opens)
        DOMQ = "[...document.querySelectorAll('#caseHud section.ph.open .acts button.do')].map(b => [b.dataset.a, b.querySelector('span').textContent.trim()])"
        dom = s.ev(DOMQ)
        if not dom: r.press_row(ph, settle=500); dom = s.ev(DOMQ)
        if not dom: res.append([title, 0, 0, "phase did not open"]); every_ok = False; continue
        for _ in range(12):
            if "earlier" in r.st()["panel"]["rows"]: r.press_row("earlier", settle=300)
            else: break
        seen = {}; texts0 = {t for _, t in dom}
        for attempt in range(4):      # a step can send the page's panel to another tab for a moment (the machine check opens the Machine tab): the room's panel is read again after it comes back
            for _ in range(12):
                if "earlier" in r.st()["panel"]["rows"]: r.press_row("earlier", settle=300)
                else: break
            guard = 0; empty = 0
            while guard < 40:
                guard += 1; rows = r.st()["panel"]["rows"]; steps = [q for q in rows if q.startswith("step:") and q not in seen]
                if not steps:
                    if "more" in rows: r.press_row("more", settle=400); continue
                    if empty < 2 and not any(q.startswith("step:") for q in rows): empty += 1; s.wait(700); continue
                    break
                for sid in steps:
                    if r.press_row(sid, settle=350): seen[sid] = 1
                rows = r.st()["panel"]["rows"]
                if "more" in rows: r.press_row("more", settle=400)
                else: break
            if texts0 <= {k[5:] for k in seen}: break
            if not any(q.startswith("step:") for q in r.st()["panel"]["rows"]) and "phase:" + title in r.st()["panel"]["rows"]:
                dom2 = s.ev(DOMQ)
                if not dom2: r.press_row(ph, settle=500)
        texts = {t for _, t in dom}; hit = {k[5:] for k in seen}; miss = sorted(texts - hit); allsteps += len(texts); res.append([title, len(texts), len(texts) - len(miss), miss[:3]]); every_ok &= not miss
        if r.s.ev("!!(__ov.periop.run.sheet)"): break
    clicks = s.ev("window.__clicks.length")
    ok("A: every step of every phase of the step list was reached and pressed from the room's panel (phase, steps listed on the page, steps pressed; later phases opened with their own header rows, later steps reached by the panel's 'more' row)", every_ok and allsteps >= 30 and clicks >= allsteps - 3, json.dumps({"phases": res, "page_clicks": clicks}))
    dup = s.ev("(() => { const t = [...document.querySelectorAll('#caseHud .acts button.do')].map(b => b.dataset.a); return t.length - new Set(t).size; })()")
    ended = s.ev("!!(__ov.periop.run && __ov.periop.run.sheet)")
    # ---- the case ends (by the handover step, or by the panel's own button): the session stays
    if not ended:
        r.press_row("end", settle=400); n1 = r.st(); armed = n1["notice"]; still = s.ev("!!(__ov.periop.run && !__ov.periop.run.sheet)")
        ok("A: 'End the case' on the panel is asked twice: the first press only says so (a prompt), the case is still running", still and "again" in armed, armed[:120])
        r.press_row("end", settle=1500)
    pg.wait_for_function("!!(__ov.periop.run && __ov.periop.run.sheet)", timeout=20000); s.wait(1500); e = r.st()
    ok("A: the case ended in the session and the session is still presenting (it used to end itself so the page could show the debrief)", e["presenting"] and e["page"]["open"] and e["mode"] == "immersive-ar", json.dumps({"presenting": e["presenting"], "page_open": e["page"]["open"], "ended_by": "handover" if ended else "End the case"}))
    debrief_checks(r, "A")
    r.press_row("leave", settle=1500); pg.wait_for_function("!" + X + ".presenting", timeout=10000); s.wait(1200)
    ok("A: 'Leave XR' on the debrief panel ends the session and the debrief is on the page", not r.st()["presenting"] and s.ev("!document.getElementById('wPlace').hidden && /Debrief/.test(document.getElementById('wPlace').textContent)"))
    gl = [w for w in s.warns if "GL_INVALID" in w]; ok("A: no page errors and no graphics errors", not s.errs and not gl, json.dumps((s.errs + gl)[:4])); s.b.close()


def debrief_checks(r, tag):
    s = r.s; e0 = r.st()
    if e0["place"] != "patient": r.press_row("place:patient", settle=1400); e0 = r.st()      # the vent panel is behind you there: the debrief is read from the head of the bed
    s.ev("__iwer.position.set(0, 1.6, 0)"); r.face([e0["panel"]["at"][0], e0["panel"]["at"][1] + 0.1, e0["panel"]["at"][2]], 0.85); e = r.st(); pg_ = e["page"]; dom = s.ev("document.getElementById('wPlace').textContent"); r.shot("debrief-page-1")
    ok(f"{tag}: the debrief is on a panel in the room: paged, with Previous / Next / First / Last, 'Leave XR' and 'Back to the bay'", pg_["open"] and pg_["of"] >= 2 and all(i in e["panel"]["rows"] for i in ("leave", "page:next", "back-to-bay")), json.dumps({"page": pg_["page"], "of": pg_["of"], "rows": e["panel"]["rows"][:10]}))
    # page through it: every page is reached by presses of Next
    seen = [pg_["page"]]; guard = 0
    while guard < 60:
        guard += 1; e = r.st()
        if e["page"]["page"] >= e["page"]["of"]: break
        r.press_row("page:next", settle=350, aim_settle=300); e2 = r.st(); seen.append(e2["page"]["page"])
        if e2["page"]["page"] == e["page"]["page"]: break
    r.shot("debrief-last-page"); e = r.st(); pt = e["page"]["pagesText"]
    ok(f"{tag}: Next goes through every page in order to the last ({e['page']['of']} pages) and Previous / First go back", seen == list(range(1, e["page"]["of"] + 1)), json.dumps(seen[:30]))
    r.press_row("page:prev", settle=400); b = r.st()["page"]["page"]; r.press_row("page:first", settle=400); f = r.st()["page"]["page"]
    ok(f"{tag}: Previous goes back one page and First goes to page 1", b == e["page"]["of"] - 1 and f == 1, json.dumps([b, f]))
    ok(f"{tag}: the debrief in the room is the page's own debrief: the text of the flat panel and the text laid out over all the pages of the room's are the same, word for word (whitespace ignored; {len(norm(dom))} characters)", norm(dom) == norm(pt) and len(norm(dom)) > 500, json.dumps({"flat_len": len(norm(dom)), "room_len": len(norm(pt)), "flat_start": dom[:80].strip(), "first_diff": next((i for i, (x, y) in enumerate(zip(norm(dom), norm(pt))) if x != y), None)}))
    deg = e["page"]["textDeg"]; ok(f"{tag}: text size of the debrief panel at 1.2 m: body 40 px = {deg['body']} degrees an em, notes and footer 32 px = {deg['small']} degrees", deg["body"] > 1.0 and deg["small"] > 0.85, json.dumps(deg))


def session_b(p):
    r = Run(p, "B"); s, pg = r.s, r.pg
    r.enter(); a0 = r.st(); rows = a0["panel"]["rows"]
    ok("B: the case panel in the room has an 'End the case' button beside 'Leave XR'", "end" in rows and "leave" in rows, json.dumps(rows[-6:]))
    n_before = len(s.ev("__ov.periop.case.runner.log"))
    pa = a0["panel"]["at"]; r.face([pa[0], pa[1] + 0.1, pa[2]]); r.shot("case-panel-with-end-button"); r.press_row("end", settle=500); n1 = r.st(); running = s.ev("!!(__ov.periop.run && !__ov.periop.run.sheet)")
    ok("B: one select on 'End the case' does not end it: the panel says to press again", running and "again" in n1["notice"] and n1["presenting"], n1["notice"][:120])
    s.wait(7000); r.select("leave", aim_settle=1) if False else None
    r.press_row("end", settle=400); s.wait(7000); still = s.ev("!!(__ov.periop.run && !__ov.periop.run.sheet)")
    ok("B: a second select after more than 6 seconds is a first select again (the prompt expired): the case still runs", still, "")
    r.press_row("end", settle=400); r.press_row("end", settle=1800)
    pg.wait_for_function("!!(__ov.periop.run && __ov.periop.run.sheet)", timeout=20000); s.wait(1500); e = r.st()
    ok("B: two selects within 6 seconds end the case, and the session is still presenting with the debrief on the room's panel", e["presenting"] and e["page"]["open"] and e["page"]["text"].lower().find("case stopped") >= 0 or e["page"]["text"].lower().find("case complete") >= 0, json.dumps({"presenting": e["presenting"], "first": e["page"]["text"][:60]}))
    debrief_checks(r, "B")
    # back to the bay, and a new case from the bay's panel, without leaving
    r.press_row("back-to-bay", settle=2500); e = r.st(); s.wait(1000); e = r.st(); r.shot("bay-panel-in-the-room")
    isbay = s.ev("!document.getElementById('wPlace').hidden && __ov.places.isOpenKey('bay1')"); room = s.ev("__ov.world.P.room")
    ok("B: 'Back to the bay' sends the patient on, stands you at the pre-op bay, opens its panel in the room, and the session stays", e["presenting"] and not s.ev("!!__ov.periop.case") and isbay and e["page"]["open"] and room != "or", json.dumps({"presenting": e["presenting"], "room": room, "bay_open": isbay, "rows": e["panel"]["rows"][:8]}))
    skip = []
    for _ in range(8):
        e = r.st(); skip = [q for q in e["panel"]["rows"] if q.startswith("page:Go without a plan")]
        if skip or "page:next" not in e["panel"]["rows"]: break
        r.press_row("page:next", settle=400)
    ok("B: the bay's panel is drawn with its own buttons as rows, among them 'Go without a plan, as practice'", bool(skip), json.dumps(e["panel"]["rows"][:10]))
    if skip:
        r.press_row(skip[0], settle=1500); pg.wait_for_function("!!__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=60000); s.wait(3500); e = r.st(); r.shot("new-case-from-the-bay-in-xr")
        ok("B: a press on it begins a new case from inside the session: still presenting, the case panel back with its step list or its start button, the case's place under your head", e["presenting"] and e["inCase"] and not e["page"]["open"] and ("start:list" in e["panel"]["rows"] or any(q.startswith("step:") for q in e["panel"]["rows"])) and math.hypot(e["eyes"][0] - e["P"][0], e["eyes"][2] - e["P"][1]) < 0.01, json.dumps({"inCase": e["inCase"], "place": e["place"], "rows": e["panel"]["rows"][:8], "eyes": e["eyes"], "P": e["P"]}))
        r.press_row("start:list", settle=1200); e = r.st(); ok("B: and the clock is started from the room's panel: the step list is there", s.ev("__ov.periop.run.started") and any(q.startswith("step:") for q in e["panel"]["rows"]), "")
    r.press_row("leave", settle=1500); pg.wait_for_function("!" + X + ".presenting", timeout=10000)
    gl = [w for w in s.warns if "GL_INVALID" in w]; ok("B: no page errors and no graphics errors", not s.errs and not gl, json.dumps((s.errs + gl)[:4])); s.b.close()


with sync_playwright() as p:
    for fn in (session_a, session_b):
        try: fn(p)
        except Exception as ex:
            import traceback; traceback.print_exc(); ok(f"{fn.__name__}: the run completed", False, repr(ex)[:500])
good = sum(1 for q in R if q["ok"]); json.dump(R, open(os.path.join(OUT, "xr_room_check.json"), "w"), indent=1)
print(f"xr_room_check: {good} of {len(R)} pass (EMULATED headset: IWER; no XR device)"); sys.exit(0 if good == len(R) else 1)
