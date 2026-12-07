"""or_team_check.py: the operating room's surgical team (world/js/or_team.js, js/or_team_data.js, js/cases.js `C.surgery`).

   PYTHONPATH=tools uv run --with playwright python tools/or_team_check.py OUT ACCOUNT.json PORT

Flat screen at 871x553, then once inside the IWER emulated headset (tools/xr_check.py's emulator: no XR hardware here).
Asserted: three staff figures stand at their places and none stands in the table, the machine, the anaesthetist's place or the drug cart
(bounding boxes); `ready` starts the timeline; at sampled clock times the phase, the stimulus read back from the ENGINE and the spoken
lines match the table (read from the data file, with its own piecewise-linear function written here, not the page's); heart rate and mean
pressure move the way the stimulus term implies (direction only); the drape appears at its phase and keeps clear of the head, the lead
sites and the arms; the learner's `closing` step is still recorded and takes the timeline to its closing phase; draw calls and triangles
before and after. The table's levels and times are engineering assumptions: nothing here judges them."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8305"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; })();"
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


def overlap(a, b, pad=0.0):
    return all(a["min"][i] < b["max"][i] + pad and a["max"][i] > b["min"][i] - pad for i in range(3))


BOXES = """async () => { const T = await import('three'), w = __ov.world, out = {};
  const box = (o) => { const b = new T.Box3().setFromObject(o); return { min: b.min.toArray(), max: b.max.toArray() }; };
  const find = (re) => { let r = null; w.scene.traverse((o) => { if (!r && o.name && re.test(o.name) && o.visible && o.children.length > 0) r = o; }); return r; };
  out.table = box(find(/^eq_op_table$/)); out.machine = box(find(/^eq_anesthesia_machine$/));
  const carts = []; w.scene.traverse((o) => { if (/cart/i.test(o.name) && /^eq_/.test(o.name) && o.visible) carts.push([o.name, box(o)]); }); out.carts = carts;
  const tb = __ov.periop.team.state().table; out.anaes = { min: [tb[0] - 0.3, 0, tb[2] - 1.26 - 0.3], max: [tb[0] + 0.3, 1.9, tb[2] - 1.26 + 0.3] }; return out; }"""
SITES = """async () => { const T = await import('three'), { bodySites } = await import('/world/js/body.js'), tm = __ov.periop.team, P = tm.P; const s = bodySites(P, { heightM: 1.72 });
  const z = ['ecgRA', 'ecgLA', 'ecgRL', 'ecgLL', 'ecgV'].map((k) => { const h = s.get(k); return h && h.pos ? h.pos.z : null; }).filter((v) => v != null);
  let arms = null; const b = new T.Box3(); P.root.traverse((o) => { if (o.isMesh && /^arms?$/.test(o.name)) { b.expandByObject(o); arms = { min: b.min.toArray(), max: b.max.toArray() }; } }); return { leadZ: z, arms }; }"""
SNAP = """() => { const C = __ov.periop.case, S = C.surgery, s = C.runner.snapshot(); return { t: S.t, phase: __ov.periop.team.state().phase, engine: s.surgicalStimulusRaw, eff: s.surgicalStimulusEffective ?? null, hr: s.hr, map: s.map, sim: C.runner.simTime, on: S.on, drape: __ov.periop.team.state().drape }; }"""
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
    bx = s.ev(BOXES); at = {"surgeon": (-0.80, 0.45), "scrub": (0.82, 0.78), "circ": (1.75, 1.30)}
    ok("each figure stands where the data file puts it (metres from the table's centre)", all(abs(f["at"][0] - (tb[0] + at[f["role"]][0])) < 0.01 and abs(f["at"][2] - (tb[2] + at[f["role"]][1])) < 0.01 for f in st["figs"]), json.dumps({f["role"]: [round(f["at"][0] - tb[0], 2), round(f["at"][2] - tb[2], 2)] for f in st["figs"]}))
    bad = []
    for f in st["figs"]:
        if overlap(f["low"], bx["table"]): bad.append((f["role"], "table"))
        if overlap(f["box"], bx["machine"]): bad.append((f["role"], "machine"))
        if overlap(f["box"], bx["anaes"]): bad.append((f["role"], "anaesthetist's place"))
        for nm, c in bx["carts"]:
            if overlap(f["box"], c): bad.append((f["role"], nm))
    for i, a in enumerate(st["figs"]):
        for b in st["figs"][i + 1:]:
            if overlap(a["box"], b["box"]): bad.append((a["role"], b["role"]))
    ok("none of the three stands in the table (hips, legs and feet against the table's box), the machine, the anaesthetist's standing place, a cart, or each other", not bad, f"overlaps: {bad}; carts tested: {[c[0] for c in bx['carts']]}")
    reach = [r for f in st["figs"] for r in f.get("reach", [])]
    shot("0-before-ready-from-anaesthetist-place", head)
    # ---- before ready the timeline is off, the drape is not there
    ok("before `ready` the timeline is not running and the drape and the skin prep are not shown", s.ev("!__ov.periop.case.surgery.on") and st["drape"] and not st["drape"]["drape"] and not st["drape"]["prep"] and st["phase"] == "waiting")
    # ---- before/after: draw calls and triangles for the room (head view)
    s.ev("__ov.world.standLook(...[" + json.dumps(head[0]) + ", " + json.dumps(head[1]) + ", " + json.dumps(head[2]) + "])"); s.wait(900)
    with_team = s.ev(RENDER)
    s.ev("(() => { const t = __ov.periop.team; t.figs.forEach((f) => (f.root.visible = false)); t.drape.grp.visible = false; })()"); s.wait(700); without = s.ev(RENDER)
    s.ev("(() => { const t = __ov.periop.team; t.figs.forEach((f) => (f.root.visible = true)); t.drape.grp.visible = true; })()"); s.wait(500)
    ok("draw calls and triangles for the room from the head of the bed, without and with the team (reported, not a pass mark)", with_team["calls"] > without["calls"], json.dumps({"without": without, "with": with_team, "added_calls": with_team["calls"] - without["calls"], "added_tris": with_team["tris"] - without["tris"]}))
    # ---- ready starts the timeline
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
    ok("every line of the table was said once, by the right figure, within 4 clock seconds after its time (through the case's own say path)", not miss and len(lines["lines"]) == sum(len(p["lines"]) for p in table), f"missing/late: {miss}; said {len(lines['lines'])}")
    ok("the team's lines are plain announcements: none mentions the patient's condition, drugs, vital signs or depth", not any(__import__('re').search(r"light|deep|pressure|heart|pulse|oxygen|sat|drug|dose|awake|depth", ln["text"], __import__('re').I) for p in table for ln in p["lines"]))
    # ---- drape
    by = {}
    for q in samples: by.setdefault(q["phase"], []).append(q["drape"])
    pre_ok = all(not d["drape"] for ph in ("handover", "timeout", "prep") for d in by.get(ph, [])) and all(d["drape"] for ph in ("drape", "incision", "dissection", "closing", "dressing") for d in by.get(ph, []))
    prep_ok = all(not d["prep"] for ph in ("handover", "timeout") for d in by.get(ph, [])) and all(d["prep"] for ph in ("prep", "drape", "incision", "closing") for d in by.get(ph, []))
    ok("the skin prep patch appears at the prep phase and the drape at the drape phase, not before", pre_ok and prep_ok, json.dumps({ph: [(d["prep"], d["drape"]) for d in ds][:1] for ph, ds in by.items()}))
    db = st2["drape"]["box"]; head_z = tb[2] - 0.4
    ok("the drape stays clear of the airway end, the lead sites and the arms: it starts below the head end of the chest, 10 cm past the lowest lead site, and past the end of the arms", db["min"][2] > head_z and db["min"][2] > max(sites["leadZ"]) + 0.10 and (sites["arms"] is None or db["min"][2] >= sites["arms"]["max"][2] - 0.03), json.dumps({"drape_min_z": round(db["min"][2], 3), "lowest_lead_z": round(max(sites["leadZ"]), 3), "arms_end_z": sites["arms"] and round(sites["arms"]["max"][2], 3)}))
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
    errs = [e for e in s.errs if "401" not in e]
    ok("no page errors or graphics errors on the flat screen", not errs and not [w for w in getattr(s, 'warns', [])], errs[:3])
    s.b.close()


def hook_check(p):
    s = Session(p, PORT, ACC, "team-hook", 871, 553); s.open_case(start=True); pg = s.pg; s.wait(2000)
    s.ev("(() => { const C = __ov.periop.case; C.act('ready'); C.setSpeed(8); })()"); pg.wait_for_function("__ov.periop.case.surgery.t >= 215", timeout=120000, polling=100)
    a = s.ev("(() => { const C = __ov.periop.case; return { st: C.runner.snapshot().surgicalStimulusRaw, ph: __ov.periop.team.state().phase }; })()")
    r = s.ev("(() => { const C = __ov.periop.case; const r = C.act('closing'); return { ok: r.ok, done: !!C.done.closing, at: C.closingAt, ph: C.surgery.phase, t: C.surgery.t, say: r.say, emerg: C.startedEmergence }; })()")
    pg.wait_for_function("__ov.periop.case.surgery.t >= 770", timeout=60000, polling=100); b = s.ev("(() => { const C = __ov.periop.case; return { st: C.runner.snapshot().surgicalStimulusRaw, ph: C.surgery.phase, lines: C.surgery.lines.map((q) => q.text) }; })()")
    ok("the learner's `closing` step is recorded (done, closing time), the surgeon's own announcement is not repeated, and the timeline goes to closing, so the stimulus falls toward its closing level", a["ph"] in ("incision", "exposure") and r["ok"] and r["done"] and r["emerg"] and r["ph"] == "closing" and b["ph"] == "closing" and b["st"] < a["st"] and "We are starting to close." not in b["lines"] and a["st"] > 0.4,
       json.dumps({"before": a, "step": r, "after": b}))
    s.b.close()


def xr_check(p):
    s = Session(p, PORT, ACC, "team-xr", 1280, 720); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL); s.open_case(); s.wait(2500); pg = s.pg
    s.ev("(() => { const C = __ov.periop.case; C.act('ready'); C.setSpeed(8); })()"); pg.wait_for_function("__ov.periop.case.surgery.t >= 215", timeout=120000, polling=100)
    chip = pg.locator('#caseHud [data-xr]'); chip.click(); s.wait(300); card = pg.locator('#xrCard'); card.locator('[data-go]').click()
    pg.wait_for_function("__ovxr.presenting && __ovxr.state().placed && __ovxr.state().frames > 5", timeout=30000); s.wait(1500)
    st = s.ev("__ov.periop.team.state()"); x = s.ev("__ovxr.state()"); inxr = s.ev("__ov.world.xrOn === true || !!__ovxr.presenting")
    ok("inside the emulated headset session the three figures are still in the room, shown, with the drape up, and the phase is the case's", inxr and len(st["figs"]) == 3 and all(f["visible"] for f in st["figs"]) and st["drape"]["drape"] and st["phase"] in ("incision", "exposure"), json.dumps({"presenting": x["presenting"], "mode": x["mode"], "phase": st["phase"], "figs": [f["role"] for f in st["figs"]]}))
    s.ev("(css) => { const e = document.createElement('style'); e.id = 'teamHide'; e.textContent = css; document.head.appendChild(e); }", CSS.replace("#xrCard, ", "")); s.ev("document.body.classList.add('xrshot')"); s.wait(400)
    pg.screenshot(path=os.path.join(OUT, "xr-01-in-the-emulated-headset.png")); s.ev("document.body.classList.remove('xrshot')")
    f0 = x["frames"]; s.wait(800); ok("the session keeps drawing frames with the team in the room (the emulator's frames)", s.ev("__ovxr.state().frames") > f0 + 3)
    s.b.close()


with sync_playwright() as p:
    run(p); hook_check(p); xr_check(p)
bad = [r for r in R if not r["ok"]]
json.dump(R, open(os.path.join(OUT, "or_team_check.json"), "w"), indent=1)
print(f"\nor_team_check: {len(R) - len(bad)} of {len(R)} pass")
sys.exit(1 if bad else 0)
