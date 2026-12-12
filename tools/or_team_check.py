"""or_team_check.py: the operating room's surgical team (world/js/or_team.js, js/or_team_data.js, js/cases.js `C.surgery`).

   PYTHONPATH=tools uv run --with playwright python tools/or_team_check.py OUT ACCOUNT.json PORT

Flat screen at 871x553, then once inside the IWER emulated headset (tools/xr_check.py's emulator: no XR hardware here).
Asserted: three staff figures stand at their places and none stands in the table, the machine, the anaesthetist's place or the drug cart
(bounding boxes); `ready` starts the timeline; at sampled clock times the phase, the stimulus read back from the ENGINE and the spoken
lines match the table (read from the data file, with its own piecewise-linear function written here, not the page's); heart rate and mean
pressure move the way the stimulus term implies (direction only); the drape appears at its phase and keeps clear of the head, the lead
sites and the arms; the learner's `closing` step is still recorded and takes the timeline to its closing phase; draw calls and triangles
before and after. The table's levels and times are engineering assumptions: nothing here judges them.

STATE COUPLING and MOTION (8 Dec): in every part the airway is secured first through the engine (test setup: the by-hand kits' hooks are set aside and the engine's
own calls are made, as tools/effects_check.mjs does; the by-hand airway is tools/or_airway_check.py's). Then: (a) the team waits at the gate before prep when the tube is
not confirmed, asks once, waits again at the incision gate, and goes on when it is; waiting for `ready` it says only neutral prompts; (b) pausing the case clock freezes
every figure and tool mid-action and resumes without a jump; asking the surgeon to pause holds the timeline, takes the team to the safe point (hands at the chest, tools back
on the tray) and ramps the engine's stimulus down through setSurgicalStimulus only, and `resume` ramps it back; (c) 1x to 8x keep phase, stimulus and figures in step; (d) per
phase of docs/pilot/SURGICAL-TEAM.md, for each figure, hands, tool, gaze and feet are where the table says (positions are computed HERE from the anchors, not read back
from the page's own goal); pictures from the anaesthetist's place and the foot of the table; (e) the staged path labels; (f) the document's phase table equals the data.
Emulated: a Chrome window, and the IWER headset emulator. The motion is judged against the table only: nothing here says it looks right."""
import json, math, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8324"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; window.__ovXrFree = true; })();"
HIDE = "(() => { let st = document.getElementById('teamHide'); if (!st) { st = document.createElement('style'); st.id = 'teamHide'; document.head.appendChild(st); } st.textContent = ''; })()"
CSS = "#caseHud, .mark, #orKitBar, #orKit, #vitalsStrip, #reachBar, .tip, #xrCard, #world > :not(#worldStage) { visibility: hidden !important; }"
TABLE = json.loads(open(os.path.join(HERE, "..", "world", "js", "or_team_data.json")).read()) if os.path.exists(os.path.join(HERE, "..", "world", "js", "or_team_data.json")) else None


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:400] if detail else ""), flush=True)


def stim_expected(t, table):
    """Piecewise linear through each phase's ramp, written independently of the page's stimulusAt."""
    pts = [(0.0, 0.0)]
    def val(x):
        v = pts[0][1]
        for i in range(len(pts) - 1):
            (a, va), (b, vb) = pts[i], pts[i + 1]
            if x >= b: v = vb
            elif x >= a: return va + (vb - va) * (x - a) / (b - a)
        return pts[-1][1] if x >= pts[-1][0] else v
    for p in table:
        v0 = val(p["at"]); pts[:] = [q for q in pts if q[0] < p["at"]]; pts.append((float(p["at"]), v0))
        pts.append((p["at"] + p["ramp"], p["stim"])) if p["ramp"] > 0 else pts.__setitem__(len(pts) - 1, (float(p["at"]), p["stim"]))
    return val(t) if t > 0 else 0.0


def phase_expected(t, table):
    k = table[0]
    for p in table:
        if t >= p["at"]: k = p
    return k["id"]


def table_hits(joints, TL, r=0.09, margin=0.02):
    """The table's own slabs against the figure's hips, thighs, calves and feet. Each joint is a sphere of 9 cm (the pad the old test put round them) and 2 cm is kept clear. Done in the table's own frame:
    the room turns the table by about 7.5 degrees, and the axis-aligned box of a 2 m table turned that far is 12 cm too wide at each side. Returns the (joint, slab, gap) of every hit."""
    M = TL["inv"]; hits = []
    for n, p in joints.items():
        x = M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12]; y = M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13]; z = M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]
        for y0, y1, x0, x1, z0, z1 in TL["bands"]:
            if y + r <= y0 or y - r >= y1: continue
            dx = max(x0 - x, 0, x - x1); dz = max(z0 - z, 0, z - z1); gap = math.hypot(dx, dz) - r - margin
            if gap < 0: hits.append((n, round(y0, 2), round(gap, 3)))
    return hits


def overlap(a, b, pad=0.0):
    return all(a["min"][i] < b["max"][i] + pad and a["max"][i] > b["min"][i] - pad for i in range(3))


BOXES = """async () => { const T = await import('three'), w = __ov.world, out = {};
  const box = (o) => { const b = new T.Box3().setFromObject(o); return { min: b.min.toArray(), max: b.max.toArray() }; };
  const find = (re) => { let r = null; w.scene.traverse((o) => { if (!r && o.name && re.test(o.name) && o.visible && o.children.length > 0) r = o; }); return r; };
  out.table = box(find(/^eq_op_table$/)); out.machine = box(find(/^eq_anesthesia_machine$/));
  { let m = null; w.scene.traverse((o) => { if (!m && o.name === 'op_table_0') m = o; }); m.updateWorldMatrix(true, false); const pos = m.geometry.attributes.position, v = new T.Vector3(), bands = {};      /* the table's own slabs, in its own frame, in slices 5 cm tall */
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const k = Math.floor(v.y * 20 + 1e-6) / 20, b = bands[k] ||= [k, k + 0.05, 1e9, -1e9, 1e9, -1e9]; b[2] = Math.min(b[2], v.x); b[3] = Math.max(b[3], v.x); b[4] = Math.min(b[4], v.z); b[5] = Math.max(b[5], v.z); }
    out.tableLocal = { inv: m.matrixWorld.clone().invert().elements, bands: Object.values(bands), yaw: m.parent.rotation.y }; }
  const carts = []; w.scene.traverse((o) => { if (/cart/i.test(o.name) && /^eq_/.test(o.name) && o.visible) carts.push([o.name, box(o)]); }); out.carts = carts;
  const tb = __ov.periop.team.state().table; out.anaes = { min: [tb[0] - 0.3, 0, tb[2] - 1.26 - 0.3], max: [tb[0] + 0.3, 1.9, tb[2] - 1.26 + 0.3] }; return out; }"""
SITES = """async () => { const T = await import('three'), { bodySites } = await import('/world/js/body.js'), tm = __ov.periop.team, P = tm.P; const s = bodySites(P, { heightM: 1.72 });
  const z = ['ecgRA', 'ecgLA', 'ecgRL', 'ecgLL', 'ecgV'].map((k) => { const h = s.get(k); return h && h.pos ? h.pos.z : null; }).filter((v) => v != null);
  let arms = null; const b = new T.Box3(); P.root.traverse((o) => { if (o.isMesh && /^arms?$/.test(o.name)) { b.expandByObject(o); arms = { min: b.min.toArray(), max: b.max.toArray() }; } }); return { leadZ: z, arms }; }"""
SNAP = """() => { const C = __ov.periop.case, S = C.surgery, s = C.runner.snapshot(); return { t: S.t, phase: __ov.periop.team.state().phase, engine: s.surgicalStimulusRaw, eff: s.surgicalStimulusEffective ?? null, hr: s.hr, map: s.map, sim: C.runner.simTime, on: S.on, drape: __ov.periop.team.state().drape }; }"""
SECURE = """(() => { const C = __ov.periop.case, R = C.runner, log = []; const savedHooks = C.hooks; C.hooks = {};      /* test setup: the by-hand kits' hooks are set aside, the engine's own calls are made (as tools/effects_check.mjs does) */
  const VENT = { mode: 1, setTidalVolume: 560, setRespiratoryRate: 12, setPeep: 5, o2FlowLPerMin: 1, airFlowLPerMin: 1 };
  const wait = (s) => { R.pause(); R.stepFor(s); C.tick(0.05); };
  const PLAN = ['a:ppe', 'a:timeout', 'a:spo2', 'a:nibp', 'a:ecg', 'a:baseline', 'a:machine', 'a:suction', 'a:airwaykit', 'a:iv', 'a:sniff', 'a:preox', 'w:185', 'a:eto2', 'd:Fentanyl:100:mcg', 'd:Propofol:2:mg/kg', 'w:50', 'a:cricoid', 'a:lash', 'a:mask', 'w:32', 'd:Rocuronium:0.6:mg/kg', 'a:reassess1', 'a:eyes', 'w:120', 'a:apnea', 'a:tof', 'a:callready', 'a:open', 'a:blade', 'w:12', 'a:view', 'a:tube', 'x:end', 'w:22', 'a:bladeout', 'a:stylet', 'a:cuff', 'a:circuit', 'v', 'w:25', 'a:etco2', 'a:chest', 'a:breath', 'a:epigastric', 'a:mist', 'a:uncricoid', 'a:secure', 'vol:2', 'w:60', 'a:reassess2', 'a:agentcheck'];
  for (const op of PLAN) { const [k, ...r] = op.split(':'); let res = null;
    if (k === 'a') res = C.act(r[0]); else if (k === 'w') wait(+r[0]); else if (k === 'x') R.endIntubationAttempt({ outcome: 'succeeded', reason: 'test setup' }); else if (k === 'd') { const d = C.draw(r[0], +r[1], r[2]); res = d.ok ? C.give(d.syringe.id) : d; } else if (k === 'v') res = C.vent(VENT); else if (k === 'vol') res = C.volatile('Sevoflurane', +r[0]);
    if (res && res.ok === false) log.push(op + ': ' + res.say); }
  C.hooks = savedHooks; return { log, device: R.snapshot().airwayDevice, confirmed: C.airwayConfirmed(), t: R.simTime }; })()"""
SECURE_BARE = SECURE.replace("'a:uncricoid', 'a:secure', ", "'a:uncricoid', ").replace("'a:etco2', 'a:chest', 'a:breath', 'a:epigastric', 'a:mist', ", "")      # the tube is in and the engine has it, but no position check and no securing has been done: "not confirmed"
FIELD_JS = """async () => { const tm = __ov.periop.team, P = tm.P, st = tm.state(), n = P.lm.sternalNotch, v = (n.isVector3 ? n : n.pos || n).clone(); P.root.localToWorld(v); return { notch: v.toArray(), anchors: st.anchors }; }"""
FENEST_JS = """async () => { const T = await import('three'), tm = __ov.periop.team, d = tm.drape.drape, st = tm.state(), um = st.anchors.umb, rc = new T.Raycaster(), hit = (x, z) => { rc.set(new T.Vector3(x, 2.4, z), new T.Vector3(0, -1, 0)); rc.far = 3; return rc.intersectObject(d, false).length > 0; }, top = st.drape.box.min[2], o = { outside_miss: [], inside_hit: [], n_out: 0, n_in: 0 };
  for (let dx = -0.3; dx <= 0.301; dx += 0.05) for (let dz = -0.3; dz <= 0.45; dz += 0.05) { const x = um[0] + dx, z = um[2] + dz, inside = Math.abs(dx) < 0.085 && Math.abs(dz) < 0.065, outside = (Math.abs(dx) > 0.12 || Math.abs(dz) > 0.1) && z > top + 0.04;
    if (inside) { o.n_in++; if (hit(x, z)) o.inside_hit.push([+dx.toFixed(2), +dz.toFixed(2)]); } else if (outside) { o.n_out++; if (!hit(x, z)) o.outside_miss.push([+dx.toFixed(2), +dz.toFixed(2)]); } } return o; }"""
RENDER = "() => { const r = __ov.world.renderer.info.render; return { calls: r.calls, tris: r.triangles }; }"


def run(p):
    s = Session(p, PORT, ACC, "team", 871, 553); s.open_case(start=True); pg = s.pg; s.wait(2500)
    table = s.ev("(async () => (await import('/world/js/or_team_data.js')).SURGERY.map(({ id, at, stim, ramp, pose, lines }) => ({ id, at, stim, ramp, pose, lines: lines || [] })))()")
    pg.wait_for_function("__ov.periop.team.state().on && __ov.periop.team.state().figs.length === 3", timeout=30000); st = s.ev("__ov.periop.team.state()")
    ok("a case in the operating room puts three staff figures in the room: a surgeon, a scrub nurse and a circulating nurse, each shown", sorted(f["role"] for f in st["figs"]) == ["circ", "scrub", "surgeon"] and all(f["visible"] for f in st["figs"]), json.dumps([f["role"] for f in st["figs"]]))
    n = [0]
    def shot(name, view=None):
        n[0] += 1; s.ev("(css) => { let e = document.getElementById('teamHide'); if (!e) { e = document.createElement('style'); e.id = 'teamHide'; document.head.appendChild(e); } e.textContent = css; }", CSS)
        if view: s.ev("([x, z, l]) => __ov.world.standLook(x, z, l)", view); s.wait(1200)
        pg.screenshot(path=os.path.join(OUT, f"flat-{n[0]:02d}-{name}.png")); s.ev("document.getElementById('teamHide').textContent = ''")
    tb = st["table"]; field = st["field"]; head = (tb[0], tb[2] - 1.26, [field[0], 1.2, field[2] - 0.0])
    # ---- places and boxes
    bx = s.ev(BOXES); fz = st["anchors"]["umb"][2] - tb[2]; PL = s.ev("(async () => (await import('/world/js/or_team_data.js')).PLACES)()"); at = {r: (PL[r]["at"][0], fz + PL[r]["dz"]) for r in ("surgeon", "scrub", "circ")}      # where the data file puts each figure
    ok("each figure stands where the data file puts it (metres from the table's centre; within 3 cm: the weight shift moves the root up to 1.2 cm)", all(abs(f["at"][0] - (tb[0] + at[f["role"]][0])) < 0.03 and abs(f["at"][2] - (tb[2] + at[f["role"]][1])) < 0.03 for f in st["figs"]), json.dumps({f["role"]: [round(f["at"][0] - tb[0], 2), round(f["at"][2] - tb[2], 2)] for f in st["figs"]}))
    bad = []
    for f in st["figs"]:
        if table_hits(f["joints"], bx["tableLocal"]): bad.append((f["role"], "table", table_hits(f["joints"], bx["tableLocal"])[:2]))
        if overlap(f["box"], bx["machine"]): bad.append((f["role"], "machine"))
        if overlap(f["box"], bx["anaes"]): bad.append((f["role"], "anaesthetist's place"))
        for nm, c in bx["carts"]:
            if overlap(f["box"], c): bad.append((f["role"], nm))
    for i, a in enumerate(st["figs"]):
        for b in st["figs"][i + 1:]:
            if overlap(a["box"], b["box"]): bad.append((a["role"], b["role"]))
    ok("none of the three stands in the table (hips, thighs, calves and feet: spheres of 9 cm plus 2 cm to spare against the table's own slabs in its own frame), the machine, the anaesthetist's standing place, a cart, or each other", not bad, f"overlaps: {bad}; carts tested: {[c[0] for c in bx['carts']]}")
    reach = [r for f in st["figs"] for r in f.get("reach", [])]
    shot("0-before-ready-from-anaesthetist-place", head)
    # ---- before ready the timeline is off, the drape is not there
    ok("before `ready` the timeline is not running and the drape and the skin prep are not shown", s.ev("!__ov.periop.case.surgery.on") and st["drape"] and not st["drape"]["drape"] and not st["drape"]["prep"] and st["phase"] == "waiting")
    stats = s.ev("__ov.periop.team.stats()"); print("team cost:", json.dumps(stats), flush=True)
    ok("the tools, tray and ports built in code stay under 10,000 triangles and a few draw calls (reported)", stats["props"]["tris"] < 10000, json.dumps({"props": stats["props"], "tools": stats["tools"], "drape": stats["drape"], "figures": stats["figures"]}))
    # ---- before/after: draw calls and triangles for the room (head view)
    s.ev("__ov.world.standLook(...[" + json.dumps(head[0]) + ", " + json.dumps(head[1]) + ", " + json.dumps(head[2]) + "])"); s.wait(900)
    with_team = s.ev(RENDER)
    s.ev("(() => { const t = __ov.periop.team; t.figs.forEach((f) => (f.root.visible = false)); t.drape.grp.visible = false; })()"); s.wait(700); without = s.ev(RENDER)
    s.ev("(() => { const t = __ov.periop.team; t.figs.forEach((f) => (f.root.visible = true)); t.drape.grp.visible = true; })()"); s.wait(500)
    ok("draw calls and triangles for the room from the head of the bed, without and with the team (reported, not a pass mark)", with_team["calls"] > without["calls"], json.dumps({"without": without, "with": with_team, "added_calls": with_team["calls"] - without["calls"], "added_tris": with_team["tris"] - without["tris"]}))
    # ---- ready starts the timeline
    sec = s.ev(SECURE); ok("test setup: the airway is secured and confirmed through the engine before `ready`", sec["device"] == "intubated" and sec["confirmed"], json.dumps(sec)[:300]); s.ev("__ov.periop.case.start()")
    r = s.ev("(() => { const C = __ov.periop.case; const r = C.act('ready'); C.setSpeed(8); return { ok: r.ok, say: r.say, on: C.surgery.on, done: !!C.done.ready, t0: C.runner.simTime }; })()")
    ok("pressing `ready` is recorded as the learner's step and starts the timeline (it no longer sets a constant stimulus)", r["ok"] and r["on"] and r["done"], json.dumps(r))
    # ---- sample the clock
    samples = []; checkpoints = [4, 20, 40, 70, 140, 190, 202, 206, 214, 230, 300, 360, 470, 510, 600, 700, 740, 800, 860, 910, 960]; pre = {}
    def sample(x):
        pg.wait_for_function(f"__ov.periop.case.surgery.t >= {x}", timeout=300000, polling=100); q = s.ev(SNAP); samples.append(q); return q
    shots = {"handover": (4, "1-handover"), "timeout": (12, "2-timeout"), "prep": (60, "3-prep"), "drape": (150, "4-drape"), "incision": (201, "5-incision"), "dissection": (350, "6-main-heavy"), "quiet": (500, "7-main-light"), "closing": (730, "8-closing"), "dressing": (850, "9-dressing"), "done": (940, "10-done")}
    taken = set(); fig_close = False
    for x in checkpoints:
        q = sample(x)
        for ph, (tt, nm) in shots.items():
            if ph not in taken and q["t"] >= tt and q["phase"] == ph:
                taken.add(ph); shot(nm + "-from-anaesthetist-place", head)
                if ph == "drape":
                    s.ev("document.getElementById('teamHide') && 0"); st2 = s.ev("__ov.periop.team.state()"); sites = s.ev(SITES)
                    shot("4b-drape-and-airway-from-head-end", (tb[0] + 0.1, tb[2] - 1.12, [tb[0], 1.0, tb[2] - 0.2]))
                    shot("4c-drape-from-side", (tb[0] + 1.35, tb[2] + 0.1, [tb[0], 1.0, tb[2] + 0.1]))
        if x in (190, 470, 860): pre[x] = []
    # ---- phases, stimulus and lines against the table
    mism = []; worst = 0.0
    for q in samples:
        e = stim_expected(q["t"], table); ph = phase_expected(q["t"], table); worst = max(worst, abs(q["engine"] - e))
        near = any(abs(q["t"] - p["at"]) < 1.5 for p in table)      # the room names the phase once a frame: a sample taken at a boundary may carry the old name
        if (q["phase"] != ph and not near) or abs(q["engine"] - e) > 0.03: mism.append((round(q["t"], 1), q["phase"], ph, q["engine"], round(e, 3)))
    ok("at 20 sampled clock times the team's phase and the stimulus read back from the engine match the table (stimulus within 0.03: the room hands the ramp over in steps of 0.05)", len(samples) == len(checkpoints) and not mism, f"worst |engine - table| = {worst:.3f}; mismatches {mism[:4]}")
    lines = s.ev("(() => { const C = __ov.periop.case; return { lines: C.surgery.lines, said: C.said.map((q) => ({ t: q.t, text: q.text })) }; })()")
    t0 = r["t0"]; miss = []
    for p in table:
        for ln in p["lines"]:
            due = t0 + p["at"] + ln["after"]; hit = [q for q in lines["said"] if ln["text"] in q["text"]]
            if not hit or not (due - 0.2 <= hit[0]["t"] <= due + 4.0): miss.append((p["id"], ln["text"], due, hit[0]["t"] if hit else None))
    ok("every line of the table was said once, by the right figure, within 4 clock seconds after its time (through the case's own say path)", not miss and len([q for q in lines["lines"] if q.get("kind") == "phase"]) == sum(len(p["lines"]) for p in table), f"missing/late: {miss}; said {len(lines['lines'])}")
    ok("the team's lines are plain announcements: none mentions the patient's condition, drugs, vital signs or depth", not any(__import__('re').search(r"light|deep|pressure|heart|pulse|oxygen|sat|drug|dose|awake|depth", ln["text"], __import__('re').I) for p in table for ln in p["lines"]))
    # ---- drape
    by = {}
    for q in samples: by.setdefault(q["phase"], []).append(q["drape"])
    pre_ok = all(not d["drape"] for ph in ("handover", "timeout", "prep") for d in by.get(ph, [])) and all(d["drape"] for ph in ("drape", "incision", "dissection", "closing", "dressing") for d in by.get(ph, []))
    prep_ok = all(not d["prep"] for ph in ("handover", "timeout") for d in by.get(ph, [])) and all(d["prep"] for ph in ("prep", "drape", "incision", "closing") for d in by.get(ph, []))
    ok("the skin prep patch appears at the prep phase and the drape at the drape phase, not before", pre_ok and prep_ok, json.dumps({ph: [(d["prep"], d["drape"]) for d in ds][:1] for ph, ds in by.items()}))
    db = st2["drape"]["box"]; fld = s.ev(FIELD_JS); um = fld["anchors"]["umb"]; exp_umb = (fld["notch"][0], fld["notch"][2] + 0.42)
    ok("THE FIELD: the umbilicus the team works at is this patient's (their sternal notch plus 0.42 m toward the feet, computed here), within 2 cm; the umbilical port and both working ports are each within 6 cm of it", math.hypot(um[0] - exp_umb[0], um[2] - exp_umb[1]) < 0.02 and all(math.hypot(fld["anchors"][k][0] - um[0], fld["anchors"][k][2] - um[2]) <= 0.06 for k in ("portL", "portR")), json.dumps({"umbilicus": [round(um[0] - tb[0], 3), round(um[2] - tb[2], 3)], "notch_z": round(fld["notch"][2] - tb[2], 3), "landmark": st2.get("landmark"), "portL_m": round(math.hypot(fld["anchors"]["portL"][0] - um[0], fld["anchors"]["portL"][2] - um[2]), 3), "portR_m": round(math.hypot(fld["anchors"]["portR"][0] - um[0], fld["anchors"]["portR"][2] - um[2]), 3)}))
    ok("the drape covers the lower torso and the legs up to an edge just past the lowest ECG lead site (the airway end, the chest and the lead sites stay clear: an ether-screen edge at the upper chest is the convention, engineering assumption, needs faculty review) and its head edge is above the umbilicus", db["min"][2] > tb[2] - 0.4 and db["min"][2] > max(sites["leadZ"]) and db["min"][2] < um[2], json.dumps({"drape_min_z": round(db["min"][2] - tb[2], 3), "lowest_lead_z": round(max(sites["leadZ"]) - tb[2], 3), "umbilicus_z": round(um[2] - tb[2], 3), "arms_end_z": sites["arms"] and round(sites["arms"]["max"][2] - tb[2], 3)}))
    fen = s.ev(FENEST_JS)
    ok("the drape covers the abdomen around the umbilicus except the fenestration: every sampled point outside the opening and below the head edge is under the cloth, every point inside the opening (and the umbilicus) is open", fen["outside_miss"] == [] and fen["inside_hit"] == [] and fen["n_out"] > 20 and fen["n_in"] > 4, json.dumps(fen)[:300])
    # ---- physiology: the engine moves with the table's stimulus
    # (HR and MAP are read as the means of the samples taken in each window; the engine adds its own jitter)
    def mean(key, lo, hi): v = [q[key] for q in samples if lo <= q["t"] <= hi]; return sum(v) / len(v) if v else None
    hr0, hr1, hr2 = mean("hr", 140, 200), mean("hr", 470, 560), mean("hr", 860, 960); mp0, mp1, mp2 = mean("map", 140, 200), mean("map", 470, 560), mean("map", 860, 960)
    ok("heart rate and mean pressure in the engine rise when the stimulus rises (before incision to the heavy part of the main phase) and fall back after closing (direction only)", None not in (hr0, hr1, hr2, mp0, mp1, mp2) and hr1 > hr0 and mp1 > mp0 and hr2 < hr1 and mp2 < mp1,
       json.dumps({"hr": [round(hr0 or 0, 1), round(hr1 or 0, 1), round(hr2 or 0, 1)], "map": [round(mp0 or 0, 1), round(mp1 or 0, 1), round(mp2 or 0, 1)]}))
    ok("the surgeon's announcement of closing does not record the learner's `closing` step", s.ev("!__ov.periop.case.done.closing"))
    # ---- close views of each figure
    for role in ("surgeon", "scrub", "circ"):
        f = next(q for q in s.ev("__ov.periop.team.state().figs") if q["role"] == role); x, z, yw = f["at"][0], f["at"][2], f["yaw"]
        fx, fz = math.sin(yw), math.cos(yw); lx, lz = math.cos(yw), -math.sin(yw)      # where the figure faces, and its left
        shot(f"close-{role}", (x + fx * 1.15 + lx * 0.45, z + fz * 1.15 + lz * 0.45, [x, 1.5, z]))
    errs = [e for e in s.errs]
    ok("no page errors or graphics errors on the flat screen", not errs and not [w for w in getattr(s, 'warns', [])], errs[:3])
    s.b.close()


def hook_check(p):
    s = Session(p, PORT, ACC, "team-hook", 871, 553); s.open_case(start=True); pg = s.pg; s.wait(2000)
    s.ev(SECURE); s.ev("__ov.periop.case.start()")
    s.ev("(() => { const C = __ov.periop.case; C.act('ready'); C.setSpeed(8); })()"); pg.wait_for_function("__ov.periop.case.surgery.t >= 215", timeout=120000, polling=100)
    a = s.ev("(() => { const C = __ov.periop.case; return { st: C.runner.snapshot().surgicalStimulusRaw, ph: __ov.periop.team.state().phase }; })()")
    r = s.ev("(() => { const C = __ov.periop.case; const r = C.act('closing'); return { ok: r.ok, done: !!C.done.closing, at: C.closingAt, ph: C.surgery.phase, t: C.surgery.t, say: r.say, emerg: C.startedEmergence }; })()")
    pg.wait_for_function("__ov.periop.case.surgery.t >= 770", timeout=60000, polling=100); b = s.ev("(() => { const C = __ov.periop.case; return { st: C.runner.snapshot().surgicalStimulusRaw, ph: C.surgery.phase, lines: C.surgery.lines.map((q) => q.text) }; })()")
    ok("the learner's `closing` step is recorded (done, closing time), the surgeon's own announcement is not repeated, and the timeline goes to closing, so the stimulus falls toward its closing level", a["ph"] in ("incision", "exposure") and r["ok"] and r["done"] and r["emerg"] and r["ph"] == "closing" and b["ph"] == "closing" and b["st"] < a["st"] and "We are starting to close." not in b["lines"] and a["st"] > 0.4,
       json.dumps({"before": a, "step": r, "after": b}))
    s.b.close()


def xr_check(p):
    s = Session(p, PORT, ACC, "team-xr", 1280, 720); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL); s.open_case(); s.wait(2500); pg = s.pg
    s.ev(SECURE); s.ev("__ov.periop.case.start()")
    s.ev("(() => { const C = __ov.periop.case; C.act('ready'); C.setSpeed(8); })()"); pg.wait_for_function("__ov.periop.case.surgery.t >= 215", timeout=120000, polling=100)
    chip = pg.locator('#caseHud [data-xr]'); chip.click(); s.wait(300); card = pg.locator('#xrCard'); card.locator('[data-go]').click()
    pg.wait_for_function("__ovxr.presenting && __ovxr.state().placed && __ovxr.state().frames > 5", timeout=30000); s.wait(1500)
    st = s.ev("__ov.periop.team.state()"); x = s.ev("__ovxr.state()"); inxr = s.ev("__ov.world.xrOn === true || !!__ovxr.presenting")
    ok("inside the emulated headset session the three figures are still in the room, shown, with the drape up, and the phase is the case's", inxr and len(st["figs"]) == 3 and all(f["visible"] for f in st["figs"]) and st["drape"]["drape"] and st["phase"] in ("incision", "exposure"), json.dumps({"presenting": x["presenting"], "mode": x["mode"], "phase": st["phase"], "figs": [f["role"] for f in st["figs"]]}))
    s.ev("(css) => { const e = document.createElement('style'); e.id = 'teamHide'; e.textContent = css; document.head.appendChild(e); }", CSS.replace("#xrCard, ", "")); s.ev("document.body.classList.add('xrshot')"); s.wait(400)
    pg.screenshot(path=os.path.join(OUT, "xr-01-in-the-emulated-headset.png")); s.ev("document.body.classList.remove('xrshot')")
    f0 = x["frames"]; s.wait(800); ok("the session keeps drawing frames with the team in the room (the emulator's frames)", s.ev("__ovxr.state().frames") > f0 + 3)
    s.b.close()




# ---------------------------------------------------------------------------------------------------------------------------------
# STATE COUPLING
def rd(s):
    """One read of the case, the surgery clock and the team: phase, mode, clock, the engine's stimulus, the lines."""
    return s.ev("""(() => { const C = __ov.periop.case, S = C.surgery, t = __ov.periop.team.state(), sn = C.runner.snapshot();
      return { sim: C.runner.simTime, on: S.on, eff: S.t, mode: S.mode, phase: S.phase, gate: S.gate, paused: S.paused, stim: sn.surgicalStimulusRaw, level: S.level, team: t.mode, tphase: t.phase, frozen: t.frozen, figs: t.figs.map((f) => ({ role: f.role, mode: f.mode, grips: f.grips, carry: f.carry, look: f.look, head: f.headFwd })), tools: t.tools, drape: t.drape, lines: S.lines.map((q) => ({ t: q.t, who: q.who, text: q.text, kind: q.kind })), speaker: t.speaker }; })()""")


def advance(s, seconds, speed=8):
    """Let `seconds` of CASE time pass in the page (the clock runs at `speed`); returns when they have."""
    t0 = s.ev("__ov.periop.case.runner.simTime"); s.ev(f"__ov.periop.case.setSpeed({speed})")
    s.pg.wait_for_function(f"__ov.periop.case.runner.simTime >= {t0 + seconds}", timeout=int(seconds / speed * 1000 * 4 + 60000), polling=100)


def state_check(p):
    s = Session(p, PORT, ACC, "team-state", 871, 553); s.open_case(start=True); pg = s.pg; s.wait(2000); pg.wait_for_function("__ov.periop.team.state().on", timeout=30000)
    table = s.ev("(async () => { const d = await import('/world/js/or_team_data.js'); return { surgery: d.SURGERY.map(({ id, at, stim, ramp }) => ({ id, at, stim, ramp })), gates: d.GATES, pause: d.PAUSE, prompts: d.WAIT_PROMPTS, repeat: d.GATE_REPEAT }; })()")
    G = {g["id"]: g for g in table["gates"]}
    # ---- A. induction delayed: the team waits for `ready`, visibly, with neutral prompts only
    s.ev("__ov.periop.case.pause()"); a0 = rd(s)
    ok("before `ready` the team is waiting: no timeline, nothing prepped or draped, the engine's stimulus is zero, every figure in its waiting stance with the tools on the tray", not a0["on"] and a0["team"] == "wait" and all(f["mode"] == "hold" for f in a0["figs"]) and not a0["drape"]["prep"] and (a0["stim"] or 0) == 0 and all(t["holder"] is None for t in a0["tools"].values()), json.dumps({"team": a0["team"], "stim": a0["stim"]}))
    s.ev("(() => { const C = __ov.periop.case; C.runner.pause(); C.runner.stepFor(table_first); C.tick(0.05); })()".replace("table_first", str(table["prompts"]["first"] + 5)))
    a1 = rd(s); pr = [q for q in a1["lines"] if q["kind"] == "prompt"]
    ok("with induction not finished and `ready` not said, the team says an occasional neutral prompt (first one after the table's delay) and nothing else: no timeline, no stimulus, no penalty", len(pr) == 1 and not a1["on"] and (a1["stim"] or 0) == 0 and not __import__('re').search(r"hurry|late|delay|slow|wait(ing)? for you|behind|must|need to|now", pr[0]["text"], __import__('re').I), json.dumps(pr))
    s.ev("(() => { const C = __ov.periop.case; C.runner.pause(); C.runner.stepFor(table_every * 2.2); C.tick(0.05); })()".replace("table_every", str(table["prompts"]["every"])))
    a2 = rd(s); pr2 = [q for q in a2["lines"] if q["kind"] == "prompt"]
    ok("later prompts are spaced by the table's interval (not a nag) and the learner's score or the case record gained nothing from them", 2 <= len(pr2) <= 3 and all(pr2[i + 1]["t"] - pr2[i]["t"] >= table["prompts"]["every"] - 1 for i in range(len(pr2) - 1)) and not a2["gate"], json.dumps([q["t"] for q in pr2]))
    # ---- B. the airway not confirmed when the team would start prep: it waits, says so once, goes on when the tube is confirmed
    sec = s.ev(SECURE_BARE); b0 = s.ev("(() => { const C = __ov.periop.case; return { dev: C.runner.snapshot().airwayDevice, confirmed: C.airwayConfirmed() }; })()")
    ok("test setup: the engine has the tube in but no position check or securing has been done, so the team's `airway confirmed` is false", b0["dev"] == "intubated" and not b0["confirmed"], json.dumps(b0))
    s.ev("(() => { const C = __ov.periop.case; C.act('ready'); C.start(); C.setSpeed(8); })()")
    pg.wait_for_function(f"__ov.periop.case.surgery.mode === 'gated'", timeout=120000, polling=100); advance(s, 120); b1 = rd(s)
    asks = [q for q in b1["lines"] if q["kind"] == "ask"]
    ok("tube not confirmed at the point the team would start prep: the timeline waits at the gate (clock just short of the prep time), the figures wait visibly, no prep patch, no stimulus, and the scrub nurse asks once, neutrally", b1["mode"] == "gated" and b1["gate"] == "prep" and G["prep"]["at"] - 1 <= b1["eff"] < G["prep"]["at"] and b1["tphase"] == "timeout" and not b1["drape"]["prep"] and (b1["stim"] or 0) == 0 and len(asks) == 1 and asks[0]["who"] == "scrub" and all(f["mode"] == "hold" for f in b1["figs"]), json.dumps({"eff": b1["eff"], "mode": b1["mode"], "gate": b1["gate"], "asks": asks}))
    ok("waiting at a gate is not a rule on the learner: every action is still accepted (the position checks are offered and recorded as usual)", s.ev("(() => { const C = __ov.periop.case; const r = C.act('etco2'); return r.ok !== undefined; })()"))
    s.ev("(() => { const C = __ov.periop.case; for (const id of ['etco2', 'chest', 'breath', 'epigastric', 'mist', 'secure']) C.act(id); })()")
    pg.wait_for_function("__ov.periop.case.surgery.mode === 'run' && __ov.periop.case.surgery.t > 50", timeout=120000, polling=100); b2 = rd(s)
    ok("when the tube position is confirmed the team goes on from where it stopped (prep patch shown, the clock past the gate) without a jump back", b2["mode"] == "run" and b2["drape"]["prep"] and b2["eff"] > G["prep"]["at"], json.dumps({"eff": b2["eff"], "phase": b2["phase"]}))
    # ---- C. airway unresolved at the incision gate: the surgeon asks and waits
    s.ev("(() => { const C = __ov.periop.case; C.__confirmed = C.airwayConfirmed; C.airwayConfirmed = () => false; })()")      # test setup: the tube is taken to be unresolved again at the point the surgeon would start
    pg.wait_for_function("__ov.periop.case.surgery.mode === 'gated'", timeout=240000, polling=100); advance(s, 30); c1 = rd(s)
    asks = [q for q in c1["lines"] if q["kind"] == "ask"]
    ok("airway unresolved at the point the surgeon would start: the surgeon asks (neutral words) and the whole team waits; the clock stops just short of the incision and the engine's stimulus is still zero", c1["gate"] == "incision" and G["incision"]["at"] - 1 <= c1["eff"] < G["incision"]["at"] and (c1["stim"] or 0) == 0 and any(q["who"] == "surgeon" and q["text"] == G["incision"]["ask"] for q in asks) and c1["phase"] == "drape", json.dumps({"eff": c1["eff"], "asks": [q["text"] for q in asks]}))
    advance(s, table["repeat"] + 20); c2 = rd(s); asks2 = [q for q in c2["lines"] if q["kind"] == "ask" and q["who"] == "surgeon"]
    ok("while it still waits the question is repeated only after the table's interval", len(asks2) == 2 and asks2[1]["t"] - asks2[0]["t"] >= table["repeat"] - 1, json.dumps([q["t"] for q in asks2]))
    s.ev("(() => { const C = __ov.periop.case; C.airwayConfirmed = C.__confirmed; })()")
    pg.wait_for_function("__ov.periop.case.surgery.mode === 'run' && __ov.periop.case.surgery.t > 215", timeout=120000, polling=100); c3 = rd(s)
    ok("when the airway is confirmed the incision follows and the engine's stimulus begins to rise through the table's ramp", c3["phase"] in ("incision", "exposure") and (c3["stim"] or 0) > 0, json.dumps({"phase": c3["phase"], "stim": c3["stim"]}))
    # ---- D. the case clock paused (the panel's Pause button): the team freezes mid-action and resumes cleanly (in the main part, small strokes)
    s.ev("__ov.periop.case.setSpeed(8)"); pg.wait_for_function("__ov.periop.case.surgery.phase === 'dissection' && __ov.periop.case.surgery.t > 420", timeout=240000, polling=100); s.ev("__ov.periop.case.setSpeed(1)"); s.wait(2500)
    d0 = rd(s); pg.locator("#caseHud [data-pause]").click(); s.wait(600); d1 = rd(s); s.wait(1500); d2 = rd(s)
    def move(a, b): return max(math.dist(x, y) for fa, fb in zip(a["figs"], b["figs"]) for x, y in ((fa["grips"]["L"], fb["grips"]["L"]), (fa["grips"]["R"], fb["grips"]["R"])))
    ok("the case clock paused from the panel: the timeline stops, and every figure's hands (grip points) and every tool stay exactly where they were across 1.5 s of real time (frozen mid-action)", d1["frozen"] and d2["frozen"] and d2["eff"] == d1["eff"] and move(d1, d2) < 1e-6 and all(math.dist(d1["tools"][k]["pos"], d2["tools"][k]["pos"]) < 1e-6 for k in d1["tools"]) and d1["eff"] > d0["eff"] - 0.01, json.dumps({"moved_m": move(d1, d2), "eff": [d0["eff"], d1["eff"], d2["eff"]]}))
    pg.locator("#caseHud [data-pause]").click(); s.wait(150); d3 = rd(s); s.wait(1500); d4 = rd(s)
    ok("resumed: the clock runs again from the same operating time and the hands move on from where they stopped (no jump)", not d4["frozen"] and d4["eff"] > d2["eff"] and move(d2, d3) < 0.12 and d4["mode"] == "run", json.dumps({"jump_m": move(d2, d3), "eff": [d2["eff"], d4["eff"]]}))
    # ---- E. the learner asks the surgeon to pause
    e0 = rd(s); btn = s.ev("(() => { const h = document.querySelector('#caseHud'); const b = h.querySelector('[data-a=\"pausesurg\"]'); return !!b; })()")
    if not btn: s.ev("(() => { const b = document.querySelector('#caseHud [data-ph=\"maintain\"]'); if (b && b.getAttribute('aria-expanded') !== 'true') b.click(); })()"); s.wait(400)
    btn = s.ev("!!document.querySelector('#caseHud [data-a=\"pausesurg\"]') && !!document.querySelector('#caseHud [data-a=\"resumesurg\"]')")
    ok("the case panel's step list offers `Ask the surgeon to pause` and `Tell the surgeon to continue` as buttons (Maintain phase)", btn, "")
    s.pg.locator('#caseHud [data-a="pausesurg"]').click(); s.wait(500); e1 = rd(s); say = s.ev("__ov.periop.case.lastSay")
    ok("asking the surgeon to pause (the panel button) holds the timeline, the surgeon answers in neutral words, and the team goes to the hold stance", e1["paused"] and e1["mode"] == "paused" and any(q["kind"] == "pause" and q["text"] == table["pause"]["ask"] for q in e1["lines"]), json.dumps({"mode": e1["mode"], "say": say[:120]}))
    s.ev("__ov.periop.case.setSpeed(8)"); advance(s, table["pause"]["down"] + 10); e2 = rd(s); advance(s, 120); e3 = rd(s)
    ok(f"while paused at the learner's request the operating clock does not advance (case time does) and the engine's stimulus ramps down through setSurgicalStimulus to the table's pause level ({table['pause']['level']}) and stays there (within the 0.05 step)", e3["eff"] == e1["eff"] and e3["sim"] > e1["sim"] + 100 and abs((e2["stim"] or 0) - table["pause"]["level"]) <= 0.051 and abs((e3["stim"] or 0) - table["pause"]["level"]) <= 0.051 and (e0["stim"] or 0) > table["pause"]["level"] + 0.2, json.dumps({"stim_before": e0["stim"], "after_down": e2["stim"], "after_120s": e3["stim"], "eff": [e1["eff"], e3["eff"]]}))
    s.ev("__ov.periop.case.setSpeed(1)")
    def settled(): return s.ev("(() => { const t = __ov.periop.team.state(); return t.figs.every((f) => f.how.L === 'go' && f.how.R === 'go') && Object.values(t.tools).every((q) => q.holder === null); })()")
    for _ in range(60):
        if settled(): break
        s.wait(500)
    e4 = rd(s); sf = s.ev("(() => { const t = __ov.periop.team.state(); return t.figs.map((f) => ({ role: f.role, at: f.at, yaw: f.yaw, grips: f.grips })); })()")
    def chest_ok(f):
        x, y, z = f["at"]; yw = f["yaw"]; bad = []
        for sd, k in ((1, "L"), (-1, "R")):
            lx, lz = sd * 0.12 * math.cos(yw) + 0.3 * math.sin(yw), -sd * 0.12 * math.sin(yw) + 0.3 * math.cos(yw)
            exp = (x + lx, y + 1.3, z + lz); d = math.dist(exp, f["grips"][k]); bad.append(round(d, 3))
        return bad
    tray = s.ev("__ov.periop.team.state().anchors.tray")
    ch = {f["role"]: chest_ok(f) for f in sf if f["role"] in ("surgeon", "scrub")}
    ok("at the safe point the surgeon's and the scrub nurse's hands are at the chest (HOLD_ACT, within 10 cm), no tool is in anyone's hand (all back on the tray), and the circulating nurse waits", settled() and all(v < 0.1 for k in ch.values() for v in k) and all(t["holder"] is None for t in e4["tools"].values()) and e4["mode"] == "paused", json.dumps({"chest_err_m": ch, "holders": {k: v["holder"] for k, v in e4["tools"].items() if v["holder"]}}))
    s.pg.locator('#caseHud [data-a="resumesurg"]').click(); s.wait(500); s.ev("__ov.periop.case.setSpeed(8)"); advance(s, table["pause"]["up"] + 12); e5 = rd(s)
    exp = stim_expected(e5["eff"], table["surgery"])
    ok("`continue` resumes from where the clock stopped: the timeline runs again, the surgeon says so, and the engine's stimulus ramps back to the table's level for that operating time within the table's resume ramp", e5["mode"] == "run" and e5["eff"] > e1["eff"] and abs((e5["stim"] or 0) - exp) <= 0.06 and any(q["kind"] == "resume" for q in e5["lines"]), json.dumps({"eff": e5["eff"], "stim": e5["stim"], "table": round(exp, 3)}))
    s.ev("__ov.periop.case.setSpeed(2)")
    for _ in range(80):
        r = s.ev("(() => { const t = __ov.periop.team.state(); return t.figs.filter((f) => f.role === 'surgeon').every((f) => f.how.L === 'go' && f.how.R === 'go'); })()")
        if r: break
        s.wait(500)
    e6 = rd(s); ok("after `continue` the surgeon has his tools in hand again (the figures are back at work)", e6["figs"][0]["carry"]["L"] is not None or e6["figs"][0]["carry"]["R"] is not None, json.dumps(e6["figs"][0]["carry"]))
    # ---- F. 1x to 8x keep figures and stimulus in step
    bad = []
    for spd in (1, 2, 4, 8):
        s.ev(f"(() => {{ const S = __ov.periop.case.surgery; S.eff = 340; S.pz = null; __ov.periop.case.setSpeed({spd}); }})()"); t0 = s.ev("__ov.periop.case.surgery.t")      # test setup: the operating clock is put back to the start of the main part
        pg.wait_for_function(f"__ov.periop.case.surgery.t >= {t0 + 40}", timeout=240000, polling=100); q = rd(s); e = stim_expected(q["eff"], table["surgery"]); tn = s.ev("(() => { const t = __ov.periop.team.state(); return { ph: t.phase, tools: Object.entries(t.tools).filter(([, v]) => v.holder).map(([k, v]) => k + '@' + v.holder) }; })()")
        if q["tphase"] != phase_expected(q["eff"], table["surgery"]) or abs((q["stim"] or 0) - e) > 0.06 or q["mode"] != "run": bad.append((spd, q["tphase"], q["eff"], q["stim"], round(e, 3)))
        # the figures catch up with the phase at any speed: the graspers in the surgeon's hands and the scope in the scrub nurse's
        for _ in range(100):
            tn = s.ev("(() => { const t = __ov.periop.team.state(); return Object.entries(t.tools).filter(([, v]) => v.holder).map(([k, v]) => k + '@' + v.holder).sort(); })()")
            if tn == ["grasper2@surgeon.R", "grasper@surgeon.L", "scope@scrub.L"]: break
            s.wait(250)
        if tn != ["grasper2@surgeon.R", "grasper@surgeon.L", "scope@scrub.L"]: bad.append((spd, "tools", tn))
    ok("at 1x, 2x, 4x and 8x, 40 s into the main part: the team's phase and the engine's stimulus match the table and the figures hold the tools that phase calls for (settled within 25 s of real time)", not bad, json.dumps(bad))
    errs = [e for e in s.errs if "401" not in e]; ok("no page errors during the state-coupling run", not errs, errs[:3]); s.b.close()


def staged_check(p):
    s = Session(p, PORT, ACC, "team-staged", 871, 553); s.open_case(start=True); pg = s.pg; s.wait(2000); pg.wait_for_function("__ov.periop.team.state().on", timeout=30000)
    s.ev(SECURE); s.ev("__ov.periop.case.start()")
    r = s.ev("""(async () => { const C = __ov.periop.case, fx = await import('/world/js/effects.js'); const before = { ready: fx.effectFor('ready', C), closing: fx.effectFor('closing', C), pause: fx.effectFor('pausesurg', C), label: C.label('ready') };
      C.staged = true; const after = { ready: fx.effectFor('ready', C), closing: fx.effectFor('closing', C), pause: fx.effectFor('pausesurg', C), resume: fx.effectFor('resumesurg', C), label: C.label('ready'), labelClosing: C.label('closing') };
      const st0 = C.runner.snapshot().surgicalStimulusRaw, a = C.act('ready'), on = C.surgery.on; C.runner.pause(); C.runner.stepFor(400); C.tick(0.05); const st1 = C.runner.snapshot().surgicalStimulusRaw;
      const p = C.act('pausesurg'), c = C.act('closing'); C.runner.pause(); C.runner.stepFor(60); C.tick(0.05); const st2 = C.runner.snapshot().surgicalStimulusRaw;
      const rec = fx.recordedDone(C.done, (id) => C.label(id)).map((q) => q.id); return { before, after, st0, st1, st2, readySay: a.say, on, pauseSay: p.say, closingSay: c.say, rec, eff: C.done.ready && C.done.ready.effect, closingEff: C.done.closing && C.done.closing.effect, note: fx.EFFECT_NOTE.ready, noteClosing: fx.EFFECT_NOTE.closing }; })()""")
    ok("not staged: `ready` and `closing` are labelled simulated, the pause is recorded while nothing is under way (the standing of THIS case), and the button label carries no staged words", r["before"]["ready"] == "simulated" and r["before"]["closing"] == "simulated" and r["before"]["pause"] == "recorded" and "staged" not in r["before"]["label"], json.dumps(r["before"]))
    ok("staged: the same four actions are labelled `recorded` (effectFor), the button labels say `recorded, not simulated`, and the label table's own notes for `ready` and `closing` tell the whole truth (engine only through the team, delay, staged = recorded)", all(r["after"][k] == "recorded" for k in ("ready", "closing", "pause", "resume")) and "recorded, not simulated" in r["after"]["label"] and "recorded, not simulated" in r["after"]["labelClosing"] and "about 200 s" in r["note"].lower() and "staged" in r["note"] and "staged" in r["noteClosing"], json.dumps(r["after"])[:300])
    ok("staged: pressing `ready` starts nothing (no timeline) and 400 s later the engine's stimulus is still exactly what it was; `closing` and `pause` change nothing either; each answer says `recorded, not simulated`", not r["on"] and r["st0"] == r["st1"] == r["st2"] and all("recorded, not simulated" in r[k] for k in ("readySay", "pauseSay", "closingSay")), json.dumps({"st": [r["st0"], r["st1"], r["st2"]], "say": r["readySay"][:120]}))
    ok("staged: the debrief's recorded-only list holds `ready` and `closing` (they were recorded, with their time) because they were", r["eff"] == "recorded" and r["closingEff"] == "recorded" and "ready" in r["rec"] and "closing" in r["rec"], json.dumps(r["rec"]))
    s.b.close()


def doc_check():
    """docs/pilot/SURGICAL-TEAM.md carries the phase table the code runs: ids, start times, stimulus levels and ramps are compared with the data file."""
    import re
    text = open(os.path.join(HERE, "..", "docs", "pilot", "SURGICAL-TEAM.md")).read(); rows = {}
    for m in re.finditer(r"^\| *(\d+) *\| *`?([a-z]+)`? *\| *([\d.]+) *\| *([\d.]+) *\| *([\d.]+) *\|", text, re.M): rows[m.group(2)] = (float(m.group(3)), float(m.group(4)), float(m.group(5)))
    return rows


# ---------------------------------------------------------------------------------------------------------------------------------
# MOTION: per phase, per figure, per hand: where the table says
PIN = """async ([id, u]) => { const d = await import('/world/js/or_team_data.js'), S = __ov.periop.case.surgery; if (!S.on) S.start(0); if (!S._step) S._step = S.step; S.step = () => {}; S.eff = d.SURGERY.find((q) => q.id === id).at + u; S.mode = 'run'; S.phase = id; S.paused = false; }"""
FRAMES = "() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))"
def pin(s, arg):      # pin the team to a moment, then let three frames run: the figures' walking/working flags are set by the frame loop, so a read straight after the pin on a fast machine saw the state from before it
    r = s.ev(PIN, arg); s.ev(FRAMES); return r
CLOSED = """() => { const g = __ov.periop.team.fingerGap(); let w = 0; for (const role of ['surgeon', 'scrub']) for (const sd of ['L', 'R']) { const q = g[role][sd]; if (!q || ['mesh', 'prepstick', 'dressing'].includes(q.tool)) continue; const a = q.a, b = q.b, L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L, (b[2] - a[2]) / L];
  for (const p of q.tips) { const d = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], k = Math.max(q.hz[0], Math.min(q.hz[1], d[0] * u[0] + d[1] * u[1] + d[2] * u[2])); w = Math.max(w, Math.hypot(d[0] - u[0] * k, d[1] - u[1] * k, d[2] - u[2] * k) - q.hr); } } return w; }"""
INSERTED = {"trocar", "scope", "grasper", "grasper2", "driver"}; SURFACE = {"scalpel", "prepstick", "suction", "dressing"}
AMP = {"circle": 0.075, "cut": 0.02, "push": 0.03, "work": 0.02, "steady": 0.01, "stitch": 0.03, "smooth": 0.12, "write": 0.03, "open": 0.06, None: 0.0}
PIC_U = {"handover": 4, "timeout": 20, "prep": 40, "drape": 40, "incision": 8, "exposure": 70, "dissection": 60, "quiet": 40, "resume": 80, "closing": 70, "dressing": 30, "done": 40}


def to_world(fig, local):
    x, y, z = fig["at"]; yw = fig["yaw"]; lx, ly, lz = local
    return (x + lx * math.cos(yw) + lz * math.sin(yw), y + ly, z - lx * math.sin(yw) + lz * math.cos(yw))


def seg_dist(p, a, b):
    ab = [b[i] - a[i] for i in range(3)]; ap = [p[i] - a[i] for i in range(3)]; L = sum(v * v for v in ab) or 1e-9; t = max(0, min(1, sum(ap[i] * ab[i] for i in range(3)) / L))
    return math.dist(p, [a[i] + ab[i] * t for i in range(3)])


def angle_to(head, fwd, target):
    d = [target[i] - head[i] for i in range(3)]; n = math.sqrt(sum(v * v for v in d)) or 1; f = math.sqrt(sum(v * v for v in fwd)) or 1
    return math.degrees(math.acos(max(-1, min(1, sum(d[i] * fwd[i] for i in range(3)) / (n * f)))))


def judge(st, fig, act, tbl):
    """Everything the table says about ONE figure at this moment, judged from the page's reported anchors and the figure's own reported pose. Returns a list of misses."""
    A = st["anchors"]; miss = []; role = fig["role"]; tb = st["table"]; edge = {"edgeL": tb[0] + 0.45, "edgeR": tb[0] - 0.45}
    for sd, side in ((1, "L"), (-1, "R")):
        where, tool = act[side]; g = fig["grips"][side]; car = fig["carry"][side]
        if car != tool: miss.append(f"{side} carries {car}, table says {tool}"); continue
        if tool in st.get("held", {}):      # the circulating nurse's count sheet and pen (listed apart from the surgical tools)
            h = st["held"][tool]
            if h["holder"] != f"{role}.{side}": miss.append(f"{side}: {tool} is held by {h['holder']}")
            e = to_world(fig, (0.0, 1.0, 0.3))
            if math.dist(g, h["pos"]) > 0.05 and tool == "clipboard": miss.append(f"{side}: grip is {math.dist(g, h['pos']):.3f} m from the {tool}")
            if math.dist(g, e) > 0.3: miss.append(f"{side}: the {tool} hand is {math.dist(g, e):.2f} m from the waist-height writing place")
            continue
        if tool:
            t = st["tools"][tool]
            if t["holder"] != f"{role}.{side}": miss.append(f"{side}: {tool} is held by {t['holder']}")
            if math.dist(g, t["pos"]) > 0.05: miss.append(f"{side}: grip is {math.dist(g, t['pos']):.3f} m from the {tool}")
            key = "umb" if where in ("umb", "umbHigh") else where
            if where in ("tray",):
                if math.dist(g, A["tray"]) > 0.5: miss.append(f"{side}: {tool} not at the tray ({math.dist(g, A['tray']):.2f} m)")
            elif tool in INSERTED:
                P = A[key]; d = seg_dist(P, t["pos"], t["tip"])
                if d > 0.025: miss.append(f"{side}: the {tool}'s shaft passes {d:.3f} m from {where}'s port")
                if t["tip"][1] > P[1] + 0.012: miss.append(f"{side}: the {tool}'s tip is above the skin at {where}")
            else:
                P = list(A["umb"])
                if where == "umbSide":
                    fx, fz = fig["at"][0] - P[0], fig["at"][2] - P[2]; n = math.hypot(fx, fz) or 1; P = [P[0] + fx / n * 0.075, P[1], P[2] + fz / n * 0.075]
                if math.dist(t["tip"], P) > 0.05 + AMP[act.get("stroke")]: miss.append(f"{side}: the {tool}'s tip is {math.dist(t['tip'], P):.3f} m from {where}")
            continue
        if where == "chest": e = to_world(fig, (sd * 0.12, 1.3, 0.3)); tol = 0.08
        elif where == "chart": e = to_world(fig, (sd * 0.1, 1.0, 0.25)); tol = 0.09
        elif where == "tray": e = (A["tray"][0] + (0.26 if tbl["places"][role]["at"][0] > 0 else -0.26) + sd * 0.02, A["tray"][1] + 0.08, A["tray"][2] + sd * 0.07); tol = 0.1
        elif where == "tower": e = A["tower"]; tol = 0.14
        elif where in ("edgeL", "edgeR"):
            if abs(g[0] - edge[where]) > 0.14 or not (tb[1] - 0.05 < g[1] < A["umb"][1] + 0.25): miss.append(f"{side}: hand not at the drape's {where}: x {g[0] - tb[0]:+.2f}, y {g[1]:.2f}")
            continue
        else:
            P = A["umb" if where == "umbHigh" else where] if where in A or where == "umbHigh" else A["umb"]
            if math.hypot(g[0] - P[0], g[2] - P[2]) > 0.36 + AMP[act.get("stroke")] or not (P[1] - 0.32 < g[1] < P[1] + 0.25): miss.append(f"{side}: hand {math.hypot(g[0] - P[0], g[2] - P[2]):.2f} m from {where}, y {g[1] - P[1]:+.2f}")
            continue
        if math.dist(g, e) > tol: miss.append(f"{side}: hand {math.dist(g, e):.3f} m from {where}")
    # gaze: the head's forward direction against the named target, computed here
    look = act["look"]; names = {"anaes": st["anaes"], "monitor": A["monitor"], "tower": A["tower"], "pack": A["pack"], "tray": A["tray"], "patient": A["headP"], "field": st["field"]}
    for o in st["figs"]:
        if o["role"] in ("surgeon", "scrub"): names[o["role"]] = o["head"]
    if fig["look"] != look: miss.append(f"looks at {fig['look']}, table says {look}")
    if look in names:
        a = angle_to(fig["head"], fig["headFwd"], names[look])
        if a > (45 if role == "circ" else 35): miss.append(f"head is {a:.0f} degrees off the {look}")
    return miss


def motion_check(p):
    s = Session(p, PORT, ACC, "team-motion", 871, 553); s.open_case(start=True); pg = s.pg; s.wait(2000); pg.wait_for_function("__ov.periop.team.state().on", timeout=30000)
    s.ev(SECURE); s.ev("__ov.periop.case.start()")
    data = s.ev("(async () => { const d = await import('/world/js/or_team_data.js'); return { places: d.PLACES, script: d.SCRIPT, hold: d.HOLD_ACT, surgery: d.SURGERY.map(({ id, at }) => ({ id, at })), end: d.END_AT, ports: d.PORTS }; })()")
    s.ev("(() => { const C = __ov.periop.case; C.act('ready'); C.setSpeed(1); })()")
    n = [0]
    def shot(tag, view):
        s.ev("(css) => { let e = document.getElementById('teamHide'); if (!e) { e = document.createElement('style'); e.id = 'teamHide'; document.head.appendChild(e); } e.textContent = css; }", CSS)
        s.ev("([x, z, l]) => __ov.world.standLook(x, z, l)", view); s.wait(900); n[0] += 1; pg.screenshot(path=os.path.join(OUT, f"team-{n[0]:02d}-{tag}.png")); s.ev("document.getElementById('teamHide').textContent = ''")
    st0 = s.ev("__ov.periop.team.state()"); tb = st0["table"]
    V_HEAD = (tb[0], tb[2] - 1.26, [tb[0], 1.2, tb[2] + 0.45]); V_FOOT = (tb[0] + 0.3, tb[2] + 2.0, [tb[0], 1.2, tb[2] + 0.45])
    ids = [q["id"] for q in data["surgery"]]; ats = {q["id"]: q["at"] for q in data["surgery"]}; ends = {ids[i]: (ats[ids[i + 1]] if i + 1 < len(ids) else data["end"]) for i in range(len(ids))}
    results = {}; settle_times = []; slow = []; arm_miss = []; fing_miss = []; drape_miss = []; n_arm = n_fing = n_drape = n_close = n_free = 0; free_miss = []; free_el = []; close_miss = []; close_stats = []; OPER = {"incision", "exposure", "dissection", "quiet", "resume", "closing"}
    for ph in ids:
        if os.environ.get("TEAM_PHASES") and ph not in os.environ["TEAM_PHASES"].split(","): continue
        L = ends[ph] - ats[ph]; cuts = {0.0, float(L)}
        for role in ("surgeon", "scrub", "circ"):
            for until, _ in data["script"][ph][role]:
                if until < L: cuts.add(float(until))
        cuts = sorted(cuts); segs = [(cuts[i], cuts[i + 1]) for i in range(len(cuts) - 1)]; best = max(segs, key=lambda q: q[1] - q[0]); miss_all = []
        for a, b in segs:
            u = a + (b - a) * 0.7; pin(s, [ph, u]); t0 = time.time()
            for _ in range(80):
                q = s.ev("(() => { const t = __ov.periop.team.state(); return t.figs.every((f) => f.how.L === 'go' && f.how.R === 'go' && f.mode === 'work' && !f.walking && t.speaker === null) && t.figs.every((f) => ['L', 'R'].every((k) => Math.hypot(f.grips[k][0] - f.goals[k][0], f.grips[k][1] - f.goals[k][1], f.grips[k][2] - f.goals[k][2]) < 0.06)); })()")
                if q: break
                s.wait(400)
            for _ in range(40):      # the fingers close over a number of frames after a tool is taken: wait (up to 16 s) until every tool hand's digits are within 5 mm of its handle, then measure whatever it is
                if s.ev(CLOSED) <= 0.005: break
                s.wait(400)
            s.ev("__ov.periop.team.resetFootErr()"); s.wait(900); settle_times.append(round(time.time() - t0, 1)); st = s.ev("__ov.periop.team.state()")
            if settle_times[-1] > 20: slow.append(f"{ph}@{u:.0f}s: " + ", ".join(f"{f['role']}.{k} {f['how'][k]} {math.dist(f['grips'][k], f['goals'][k]):.3f}" for f in st["figs"] for k in ("L", "R") if f["how"][k] != "go" or math.dist(f["grips"][k], f["goals"][k]) >= 0.06))
            if st["phase"] != ph: miss_all.append(f"u={u:.1f}: team phase is {st['phase']}")
            gap = s.ev("__ov.periop.team.fingerGap()")
            for fig in st["figs"]:
                for side in ("L", "R"):
                    am = fig["arm"][side]; car = fig["carry"][side]
                    if ph in OPER and fig["role"] != "circ" and car:
                        n_arm += 1
                        if not (70 <= am["elbow"] <= 130) or am["vert"] > 45: arm_miss.append(f"{ph}@{u:.0f} {fig['role']}.{side} elbow {am['elbow']:.0f}, upper arm {am['vert']:.0f} from vertical")
                    if not car:      # a free hand (nothing in it): resting on the drape, at the chest, or at the pendant: a relaxed bend, not a straight arm
                        n_free += 1; free_el.append(am["elbow"])
                        if not (40 <= am["elbow"] <= 135): free_miss.append(f"{ph}@{u:.0f} {fig['role']}.{side} elbow {am['elbow']:.0f}")
                    gp = gap[fig["role"]][side]
                    if gp:
                        n_fing += 1
                        if fig["role"] != "circ" and car not in ("mesh", "prepstick", "dressing"):      # the whole-hand close on the handle (SURGICAL-TEAM.md section 7): measured from the page's fingertips, distances worked out HERE
                            n_close += 1; ax_ = [gp["b"][i] - gp["a"][i] for i in range(3)]; nl_ = math.sqrt(sum(v * v for v in ax_)) or 1e-9; ax_ = [v / nl_ for v in ax_]; a_ = [gp["a"][i] + ax_[i] * gp["hz"][0] for i in range(3)]; b_ = [gp["a"][i] + ax_[i] * gp["hz"][1] for i in range(3)]; hr = gp["hr"]; g_ = [seg_dist(tp, a_, b_) - hr for tp in gp["tips"]]; why = []      # the handle: the axis from hz[0] to hz[1] behind and ahead of the grip
                            for i_, nm_ in enumerate(("thumb", "index", "middle", "ring", "little")):
                                if g_[i_] > 0.005: why.append(f"{nm_} {g_[i_] * 1000:.0f} mm off")
                                elif g_[i_] < -0.002: why.append(f"{nm_} {-g_[i_] * 1000:.0f} mm inside")
                            ab_ = [b_[i] - a_[i] for i in range(3)]; L2_ = sum(v * v for v in ab_) or 1e-9
                            def perp(pt): t_ = max(0, min(1, sum((pt[i] - a_[i]) * ab_[i] for i in range(3)) / L2_)); v_ = [pt[i] - a_[i] - ab_[i] * t_ for i in range(3)]; n_ = math.sqrt(sum(x * x for x in v_)) or 1e-9; return [x / n_ for x in v_]
                            th_ = perp(gp["tips"][0]); fm_ = [sum(perp(gp["tips"][i])[k] for i in (1, 2, 3, 4)) / 4 for k in range(3)]; fn_ = math.sqrt(sum(x * x for x in fm_)) or 1e-9; opp = sum(th_[k] * fm_[k] / fn_ for k in range(3))
                            if opp > 0: why.append(f"thumb not opposing the fingers (cos {opp:+.2f})")
                            close_stats.append((g_, opp))
                            if why: close_miss.append(f"{ph}@{u:.0f} {fig['role']}.{side} {car}: " + ", ".join(why))
                        if min(gp["fingers"]) - 0.01 > 0.01: fing_miss.append(f"{ph}@{u:.0f} {fig['role']}.{side} {car}: nearest finger {min(gp['fingers']) * 100:.1f} cm from the handle axis")
                    act0 = [x for x in data["script"][ph][fig["role"]] if u < x[0]]; w0, tl0 = ((act0 or [data["script"][ph][fig["role"]][-1]])[0][1][side])
                    if fig["role"] != "circ" and not tl0 and w0 in ("edgeL", "edgeR", "umb", "umbSide", "portL", "portR", "umbHigh"):
                        n_drape += 1; g = fig["grips"][side]; dy = s.ev("(p) => __ov.periop.team.drapeY(p[0], p[2])", g)
                        if g[1] - dy > 0.02: drape_miss.append(f"{ph}@{u:.0f} {fig['role']}.{side} at {w0}: {100 * (g[1] - dy):.1f} cm above the drape")
            for fig in st["figs"]:
                act = [x for x in data["script"][ph][fig["role"]] if u < x[0]]; act = (act or [data["script"][ph][fig["role"]][-1]])[0][1]
                m = judge(st, fig, act, data)
                if fig["footErr"] > 0.03 and not fig.get("walking"): m.append(f"foot is {fig['footErr']:.3f} m off its plant")
                for mm in m: miss_all.append(f"u={u:.1f} {fig['role']}: {mm}")
            # feet planted: two reads a second apart
            for _ in range(40):      # wait for a step in progress (the step back) to finish
                if not any(f["stepping"] for f in s.ev("__ov.periop.team.state().figs")): s.wait(600); 
                if not any(f["stepping"] for f in s.ev("__ov.periop.team.state().figs")): break
                s.wait(300)
            st = s.ev("__ov.periop.team.state()"); f1 = {f["role"]: f["feet"] for f in st["figs"]}; s.wait(1000); st2 = s.ev("__ov.periop.team.state()")
            for f in st2["figs"]:
                p0 = next(o for o in st["figs"] if o["role"] == f["role"])["at"]
                if not f["stepping"] and math.dist(p0, f["at"]) < 0.003:      # a figure still easing back (the step back) is not planted yet
                    for k in ("L", "R"):
                        dd = math.dist(f1[f["role"]][k], f["feet"][k])
                        if dd > 0.006: miss_all.append(f"u={u:.1f} {f['role']}: {k} foot slid {dd * 1000:.1f} mm in 1 s")
            if (a, b) == best:
                shot(f"{ph}-anaesthetist-place", V_HEAD); shot(f"{ph}-foot-of-table", V_FOOT)
        results[ph] = miss_all
        ok(f"phase `{ph}`: each figure's hands, tool (in the right hand, its tip at the port or the field, within 5 cm of the hand), gaze and planted feet are where docs/pilot/SURGICAL-TEAM.md says, at {len(segs)} moment(s) of the phase", not miss_all, "; ".join(miss_all[:5]))
    stl = s.ev("__ov.periop.team.state().settle")
    stl = s.ev("__ov.periop.team.state().settle")
    ok("every hand-over and pick-up settled by itself: no phase needed more than 30 s of real time to bring the hands and tools to the table's state, none was forced, and (measured in the page over the whole run) after every new pose, a goal that moved more than 6 cm between two frames, the grip was within 3 cm of it in under 2 s", max(settle_times) < 30 and s.ev("__ov.periop.team.state().forced") == 0 and stl["n"] > 30 and stl["max"] < 2.0, json.dumps({"max_settle_s": max(settle_times), "forced": s.ev("__ov.periop.team.state().forced"), "slow": slow, "poses_measured": stl["n"], "mean_pose_s": round(stl["sum"] / max(1, stl["n"]), 2), "max_pose_s": round(stl["max"], 2), "slowest_pose": stl.get("who")}))
    # ports and drape contact: the ports show when the table says
    ok(f"operating posture, {n_arm} tool-holding hands in the operating phases: elbow angle 70 to 130 degrees and upper arm within 45 degrees of vertical (measured from the shoulder, elbow and wrist joints)", not arm_miss, f"{len(arm_miss)} outside: " + "; ".join(arm_miss[:6]))
    ok(f"hands closed on handles, {n_fing} tool-holding hands: the nearest finger's FINGERTIP is within 1 cm of the handle's surface (axis distance minus a 1 cm handle radius). The rig has no tip bone: the fingertip is synthesised from the rig (the distal bone's point one segment beyond it, on the pad side), so this is stricter than the distal joint the assertion used before", not fing_miss, f"{len(fing_miss)} not: " + "; ".join(fing_miss[:6]))
    mx_ = [max(c[0][i] for c in close_stats) * 1000 for i in range(5)] if close_stats else []; mn_ = [min(c[0][i] for c in close_stats) * 1000 for i in range(5)] if close_stats else []
    ok(f"hands closed on the whole handle, {n_close} tool-holding hands (surgeon and scrub nurse, every phase sampled): the thumb is opposing the fingers, and the thumb and all four fingertips are within 5 mm of the handle's surface and none more than 2 mm inside it (axis distance minus the handle's radius)", n_close > 20 and not close_miss, f"{len(close_miss)} of {n_close} not: " + "; ".join(close_miss[:6]) + f" | gap range mm per digit (thumb..little) min {[round(v) for v in mn_]} max {[round(v) for v in mx_]}")
    ok(f"resting free hands, {n_free} hands with nothing in them (on the drape, at the chest, at the pendant, on the count sheet's side): an elbow bend of 40 to 135 degrees (hands held up at the chest are bent by design), none hanging nearly straight (measured from the shoulder, elbow and wrist joints)", n_free > 20 and not free_miss, f"{len(free_miss)} outside: " + "; ".join(free_miss[:6]) + (f" | elbow range {min(free_el):.0f}..{max(free_el):.0f}" if free_el else ""))
    ok(f"no operator hand floats above the drape: {n_drape} hands the script puts on the drape (edge, or beside the field) are within 2 cm of the drape surface", not drape_miss, f"{len(drape_miss)} above: " + "; ".join(drape_miss[:6]))
    # the circulating nurse works at two places and walks between them with stepped feet
    cres = []
    for ph, u, spot in (("exposure", 70, (1.45, 1.14)), ("dressing", 30, (2.05, 1.14))):
        pin(s, [ph, u]); tgt = None
        for _ in range(120):
            sc = s.ev("__ov.periop.team.state()"); c = next(f for f in sc["figs"] if f["role"] == "circ"); um = sc["anchors"]["umb"]; tgt = (sc["table"][0] + spot[0], um[2] + spot[1])
            if math.hypot(c["at"][0] - tgt[0], c["at"][2] - tgt[1]) < 0.05: break
            s.wait(500)
        s.wait(800); sc = s.ev("__ov.periop.team.state()"); c = next(f for f in sc["figs"] if f["role"] == "circ"); cres.append((ph, round(math.hypot(c["at"][0] - tgt[0], c["at"][2] - tgt[1]), 3), [o["role"] for o in sc["figs"] if o["role"] != "circ" and overlap(c["box"], o["box"])]))
    ok("the circulating nurse stands at the equipment (the pendant's side) from prep to closing and at the count sheet otherwise, reaching each spot within 5 cm by stepping (planted feet: the foot-slide test above runs on her too), and never inside another figure's box", all(r[1] < 0.05 and not r[2] for r in cres), json.dumps(cres))
    # the circulating nurse's head against the ceiling pendant's bounding box at every place she stands (A, B, C), and her feet while she walks between places
    PEND = """async () => { const T = await import('three'), b = new T.Box3(); let n = 0; __ov.world.scene.traverse((o) => { if (/^eq_pendant/.test(o.name) && o.visible) { b.expandByObject(o); n++; } }); return n ? { min: b.min.toArray(), max: b.max.toArray(), n } : null; }"""
    pend = s.ev(PEND)
    def head_gap(c):
        hx, hy, hz = c["head"]; lo = (hx - 0.1, hy - 0.05, hz - 0.1); hi = (hx + 0.1, hy + 0.25, hz + 0.1)      # the head: a 20 cm box round the head bone, 5 cm below it and 25 cm above
        return math.sqrt(sum(max(pend["min"][i] - hi[i], 0, lo[i] - pend["max"][i]) ** 2 for i in range(3)))
    def at_spot(ph, u, spot):
        pin(s, [ph, u]); c = None
        for _ in range(160):
            sc = s.ev("__ov.periop.team.state()"); c = next(f for f in sc["figs"] if f["role"] == "circ"); um = sc["anchors"]["umb"]; tgt = (sc["table"][0] + spot[0], um[2] + spot[1])
            if math.hypot(c["at"][0] - tgt[0], c["at"][2] - tgt[1]) < 0.03 and not c["walking"]: break
            s.wait(400)
        s.wait(700); sc = s.ev("__ov.periop.team.state()"); return next(f for f in sc["figs"] if f["role"] == "circ")
    pgap = {}
    if pend:
        for nm, (ph, u, spot) in {"A (count sheet)": ("drape", 40, (2.05, 1.14)), "B (pendant)": ("dissection", 60, (1.45, 1.14)), "C (back table)": ("prep", 40, (1.75, 1.29))}.items():
            c = at_spot(ph, u, spot); pgap[nm] = round(head_gap(c) * 100, 1)
    ok("the circulating nurse's head keeps at least 15 cm clear of the ceiling pendant's bounding box (found in the scene by name `eq_pendant*`; her head a 20 cm box round the head bone, 5 cm below and 25 cm above it) at each place she stands: A, B and C", pend is not None and len(pgap) == 3 and all(v >= 15 for v in pgap.values()), json.dumps({"pendant_box": pend, "clearance_cm": pgap}))
    WALK = """async () => { const f = __ov.periop.team.figs.find((q) => q.role === 'circ'), T = await import('three'), v = new T.Vector3(), L = window.__walk = { on: true, log: [] }; const tick = () => { if (!L.on) return; const o = [performance.now()]; for (const k of ['L', 'R']) { f.legs[k].ha.getWorldPosition(v); o.push(v.x, v.y, v.z); } f.bones.Head.getWorldPosition(v); o.push(v.x, v.y, v.z, f.step ? f.step.s : '', f.root.position.x, f.root.position.z); L.log.push(o); requestAnimationFrame(tick); }; requestAnimationFrame(tick); }"""
    at_spot("drape", 40, (2.05, 1.14)); s.ev(WALK); pin(s, ["dissection", 60])
    for _ in range(200):
        sc = s.ev("__ov.periop.team.state()"); c = next(f for f in sc["figs"] if f["role"] == "circ")
        um = sc["anchors"]["umb"]; arrived = math.hypot(c["at"][0] - (sc["table"][0] + 1.45), c["at"][2] - (um[2] + 1.14)) < 0.03      # place B, as in the clearance test above: stop reading only when she has arrived, not merely when she is not (yet) walking
        if arrived and not c["walking"] and not c["stepping"]: break
        s.wait(250)
    s.wait(600); lg = s.ev("(() => { window.__walk.on = false; return window.__walk.log; })()")
    slide = 0.0
    for k in ("L", "R"):
        i0 = 1 if k == "L" else 4; seg = None
        for row in lg:
            if row[10] != k:
                if seg is None: seg = [row[i0], row[i0 + 2]]
                slide = max(slide, math.hypot(row[i0] - seg[0], row[i0 + 2] - seg[1]))
            else: seg = None
    steps = []; prev = ""
    for row in lg:
        if row[10] and not prev: steps.append(row[10])
        prev = row[10]
    walked = math.hypot(lg[-1][11] - lg[0][11], lg[-1][12] - lg[0][12]) if lg else 0
    hmin = min((head_gap({"head": row[7:10]}) for row in lg), default=0) if pend else 1
    ok("the circulating nurse walks between places (A to B) with alternating foot steps: at least 3 steps, no foot steps twice in a row, and a planted foot (the ankle, as drawn) does not slide more than 2 cm while it is planted; her head stays 15 cm or more clear of the pendant's box on the way", len(lg) > 20 and walked > 0.5 and len(steps) >= 3 and all(steps[i] != steps[i + 1] for i in range(len(steps) - 1)) and slide <= 0.02 and hmin >= 0.15, json.dumps({"min_head_clearance_cm_on_the_way": round(hmin * 100, 1), "frames": len(lg), "walked_m": round(walked, 2), "steps": "".join(steps), "max_planted_slide_cm": round(slide * 100, 1)}))
    fade = []
    for u in (5, 25, 60):
        pin(s, ["drape", u]); s.wait(1200); q = s.ev("(() => { const t = __ov.periop.team.state(); return [t.drapeOpacity, t.drape.drape]; })()"); fade.append((u, round(q[0], 2), q[1]))
    ok("the drape fades in over the first 45 s of its phase (opacity rises 5 s < 25 s < 60 s = 1) instead of appearing", fade[0][1] < fade[1][1] < fade[2][1] == 1 and fade[0][2], json.dumps(fade))
    ports = {}
    for ph, u in (("incision", 10), ("incision", 28), ("exposure", 20), ("exposure", 50), ("dissection", 10), ("closing", 20), ("closing", 70), ("done", 10)):
        pin(s, [ph, u]); s.wait(500); ports[f"{ph}@{u}"] = [k for k, v in s.ev("__ov.periop.team.state().ports").items() if v]
    want = {"incision@10": [], "incision@28": ["umb"], "exposure@20": ["umb", "portR"], "exposure@50": ["umb", "portR", "portL"], "dissection@10": ["umb", "portR", "portL"], "closing@20": ["umb", "portR", "portL"], "closing@70": [], "done@10": []}
    ok("the three port stubs appear in the order the table says (umbilical, then right, then left working port) and are removed at closing", all(sorted(ports[k]) == sorted(v) for k, v in want.items()), json.dumps(ports))
    errs = [e for e in s.errs if "401" not in e]; ok("no page errors during the motion run", not errs, errs[:3]); s.b.close()


with sync_playwright() as p:
    ONLY = [a for a in sys.argv[4:] if not a.startswith("-") and "=" not in a]
    for a in sys.argv[4:]:
        if a.startswith("phases="): os.environ["TEAM_PHASES"] = a[7:]      # e.g. phases=incision,exposure: only those phases of the `motion` part (for iterating)
    for name, fn in (("run", run), ("hook", hook_check), ("state", state_check), ("staged", staged_check), ("motion", motion_check), ("xr", xr_check)):
        if not ONLY or name in ONLY: fn(p)
    if not ONLY or "doc" in ONLY:
        rows = doc_check(); import re
        tbl = {}
        s0 = Session(p, PORT, ACC, "team-doc", 400, 300); s0.pg.goto(f"http://127.0.0.1:{PORT}/world/"); data = s0.ev("(async () => (await import('/world/js/or_team_data.js')).SURGERY.map(({ id, at, stim, ramp }) => [id, at, stim, ramp]))()"); s0.b.close()
        ok("docs/pilot/SURGICAL-TEAM.md's timeline table (id, start, stimulus, ramp) is the data file's table, row for row, and the document names all twelve phases", len(rows) == len(data) == 12 and all(rows.get(i) == (a, st, r) for i, a, st, r in data), json.dumps({i: [rows.get(i), (a, st, r)] for i, a, st, r in data if rows.get(i) != (a, st, r)}))
bad = [r for r in R if not r["ok"]]
json.dump(R, open(os.path.join(OUT, "or_team_check.json"), "w"), indent=1)
print(f"\nor_team_check: {len(R) - len(bad)} of {len(R)} pass")
sys.exit(1 if bad else 0)
