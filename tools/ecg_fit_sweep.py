"""ecg_fit_sweep.py: the five ECG electrodes on EVERY patient figure that has an uncovered chest, measured on the table.

   uv run --with playwright --with pillow python tools/ecg_fit_sweep.py OUT ACCOUNT.json PORT [id ...] [--shots] [--endo]

--endo: the same on the endoscopy suite's stretcher (the other room a case can run in; the figures lie supine there too).

Owner, 2 Dec 2026: "resolve the reported 16 mm floating electrode ... Verify electrode contact across the supported bodies
and poses." One case is opened in the operating room; then each figure in turn is laid on the table in place of the case's
own (world/js/periop.js swapFigure, a call made for this check), the five leads are put on the sites of their own names
through the hands' own call (tools/ecg_drive.py), and tools/ecg_fit_measure.js measures the drawn pads and wires at the
breath out, at a full breath in, half way, and at whatever moment the running game is in.

The limits used for PASS/FAIL here are fit limits for the drawing, set by the owner's brief (center within 1 mm of the skin,
every rim point within 3 mm, no cloth over or under a pad, no wire inside the patient, the table, the mask or the head
support). They say nothing about whether a site is the right place: that waits for faculty.

Writes OUT/ecg_fit_sweep.json (everything measured), OUT/ecg_fit_sweep.md (the table) and, with --shots, a picture of each
figure from above and from the patient's left."""
import base64, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from ecg_drive import ECG_ON

A = [a for a in sys.argv[1:] if not a.startswith("--")]; SHOTS = "--shots" in sys.argv; ENDO = "--endo" in sys.argv
OUT = A[0]; ACC = json.load(open(A[1])); PORT = A[2] if len(A) > 2 else "8272"; ONLY = A[3:]; os.makedirs(OUT, exist_ok=True)
HERE = os.path.dirname(os.path.abspath(__file__)); _js = open(os.path.join(HERE, "ecg_fit_measure.js")).read(); MEASURE = _js[_js.index("*/") + 2:].strip()
MAN = json.load(open(os.path.join(HERE, "..", "assets", "people", "patients.json")))
try: HERO = set(json.load(open(os.path.join(HERE, "..", "assets", "people", "hero", "index.json")))["ids"])
except Exception: HERO = set()
IDS = ONLY or sorted(k for k, v in MAN.items() if v.get("chest") and k not in HERO)      # a figure the game shows as its posable "hero" file (p25) keeps its own gown there: its uncovered chest file is not used, and it is not measured here
SHOT = """([eye, at, fov]) => { const w = __ov.world, c = w.camera.clone(); c.clearViewOffset && c.clearViewOffset(); c.fov = fov; c.aspect = w.renderer.domElement.width / w.renderer.domElement.height; c.near = 0.02; c.updateProjectionMatrix(); c.position.set(...eye); c.up.set(0,1,0); c.lookAt(...at); c.updateMatrixWorld(true); w.renderer.render(w.scene, c); return w.renderer.domElement.toDataURL('image/jpeg', 0.9); }"""
VIEWS = {"above": ([0, 1.25, 0.13], [0, 0, 0.131], 36), "left": ([0.95, 0.62, 0.45], [0, 0.1, 0.1], 34)}      # from the table's center at its top
LIM = {"center": 1.0, "rim": 3.0}


def bad_lead(q):
    why = []
    if q["centerMm"] is None or abs(q["centerMm"]) > LIM["center"]: why.append(f"center {q['centerMm']}")
    if q["rimMaxMm"] is None or abs(q["rimMaxMm"]) > LIM["rim"]: why.append(f"rim {q['rimMaxMm']}")
    if q["coveredBy"]: why.append("under " + q["coveredBy"])
    if q["clothUnder"]: why.append("on " + q["clothUnder"])
    if q["onMesh"] not in ("chest", "body"): why.append(f"on {q['onMesh']}")
    return why


def bad_wire(q): return [f"{k} {q[k]}" + (f" ({q['deepestMm']} mm)" if k == "inPatient" else "") for k in ("inPatient", "belowTable", "inMask", "inHeadSupport") if q[k]]


def main():
    res = {}
    with sync_playwright() as p:
        s = Session(p, PORT, ACC, "desktop", 1440, 900); pg = s.pg
        if ENDO:      # the same figures on the endoscopy suite's stretcher: a case converted to general anesthesia there, started as tools/endo_check.py starts it
            pg.goto(s.base + "blank.html"); pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); } const sv = await import('/world/js/save.js'); localStorage.removeItem(sv.key()); const st = sv.load(); st.character = { name: 'Tester', person: 'scrubs', colour: 'teal' }; st.game.prefs = Object.assign(st.game.prefs || {}, { mouseLook: false }); sv.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC["username"], ACC["password"]])
            from hands_drive import WORLD
            pg.goto(s.base); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_function("__ov.exhibits && __ov.exhibits.hasClinical", timeout=120000); pg.evaluate("__ov.periop.ready"); s.wait(1500)
            eid = pg.evaluate("Object.values(__ov.periop.byId).find((e) => /^endo/i.test(e.room || '') && e.engineSupported).id"); pg.evaluate("(id) => __ov.periop.setBay(2, id)", eid); s.wait(2500); pg.evaluate("__ov.world.open('bay2')"); s.wait(1200)
            pg.click('#wPlace [data-endo="convert"]'); s.wait(1200); pg.click('#wPlace [data-m="endo-run"]'); pg.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); s.wait(1500)
            print("room:", s.ev("__ov.periop.room"), flush=True)
        else: s.open_case(); s.wait(1500)
        T = s.ev("__ov.periop.table.toArray()")
        for pid in IDS:
            r = s.ev("async (id) => __ov.periop.swapFigure(id)", pid)
            if not r: res[pid] = {"error": "no figure"}; print(pid, "no figure", flush=True); continue
            s.wait(700); on = s.ev(ECG_ON); s.wait(1500); ms = []
            for wv in (0, 1, 0.5, None): ms.append(s.ev(MEASURE, wv) if wv is not None else s.ev(MEASURE)); s.wait(250)      # the breath out, full in, half way, and wherever the running game has it
            ms = [m for m in ms if m]
            if not ms or not on.get("ok"): res[pid] = {"error": "leads not on: " + str(on)[:200], "bare": r.get("bare")}; print(pid, res[pid], flush=True); continue
            lo = min(ms, key=lambda m: m["breath"] or 0); hi = max(ms, key=lambda m: m["breath"] or 0); fails = {}
            for m in ms:
                for l, q in m["leads"].items():
                    for wv in bad_lead(q): fails.setdefault(l, set()).add(wv.split(" ")[0])
                for l, q in m["wires"].items():
                    for wv in bad_wire(q): fails.setdefault(l + " wire", set()).add(wv.split(" ")[0])
            worst = {l: {"center": max((abs(m["leads"][l]["centerMm"]) if m["leads"][l]["centerMm"] is not None else 99) for m in ms), "rim": max((abs(m["leads"][l]["rimMaxMm"]) if m["leads"][l]["rimMaxMm"] is not None else 99) for m in ms),
                         "flatRim": max(max((abs(v) if v is not None else 99) for v in m["leads"][l]["flatRimMm"]) for m in ms), "tilt": max((m["leads"][l]["tiltDeg"] or 0) for m in ms), "clipIn": max((m["leads"][l]["clipInMm"] or 0) for m in ms),
                         "wireIn": max(m["wires"][l]["deepestMm"] for m in ms) if l in ms[0]["wires"] else None} for l in ms[0]["leads"]}
            st = s.ev("__ov.periop.kits.find(q => q.name === 'orEcg').state()")
            sup = ms[0].get("support") or {}; supbad = [] if (sup and sup.get("onPlate") and (sup.get("headInFoamMm") or 0) <= 0.5 and not sup.get("touches") and not sup.get("pointsBelowTable")) else ["head support: " + json.dumps({k: sup.get(k) for k in ("onPlate", "headInFoamMm", "touches", "pointsBelowTable")})]
            if supbad: fails["head support"] = set(supbad)
            res[pid] = {"table": ms[0].get("table"), "support": sup, "sex": MAN.get(pid, {}).get("sex"), "age": MAN.get(pid, {}).get("ageYears"), "bmi": MAN.get(pid, {}).get("bmi"), "bare": r.get("bare"), "breaths": [lo["breath"], hi["breath"]], "out": lo, "in": hi, "worst": worst, "fails": {k: sorted(v) for k, v in fails.items()}, "sitesOn": st and st.get("on"), "sites": st and st.get("sites"), "errs": s.errs[-2:]}
            print(pid, res[pid]["sex"], "bmi", res[pid]["bmi"], "breath", res[pid]["breaths"], "| " + " ".join(f"{l} c{w['center']} r{w['rim']} t{w['tilt']}" for l, w in worst.items()), "| FAIL " + json.dumps(res[pid]["fails"]) if fails else "| ok", flush=True)
            if SHOTS:
                for name, (eye, at, fov) in VIEWS.items():
                    d = s.ev(SHOT, [[T[0] + eye[0], T[1] + eye[1], T[2] - 0.45 + eye[2]], [T[0] + at[0], T[1] + at[1], T[2] - 0.45 + at[2]], fov]); open(os.path.join(OUT, f"{pid}-{name}.jpg"), "wb").write(base64.b64decode(d.split(",")[1]))
        s.b.close()
    json.dump(res, open(os.path.join(OUT, "ecg_fit_sweep.json"), "w"), indent=1)
    rows = ["| figure | sex | BMI | lead | center mm (worst) | rim mm (worst) | rigid-disc rim mm | tilt deg | clip in skin mm | wire in patient mm | result |", "|---|---|---|---|---|---|---|---|---|---|---|"]; nbad = 0
    for pid, r in res.items():
        if "error" in r: rows.append(f"| {pid} | | | | | | | | | | {r['error']} |"); nbad += 1; continue
        for l, wv in r["worst"].items():
            f = r["fails"].get(l, []) + [("wire " + x) for x in r["fails"].get(l + " wire", [])]
            rows.append(f"| {pid} | {r['sex']} | {r['bmi']} | {l} | {wv['center']} | {wv['rim']} | {wv['flatRim']} | {wv['tilt']} | {wv['clipIn']} | {wv['wireIn']} | {'FAIL: ' + ', '.join(f) if f else 'ok'} |")
        nbad += 1 if r["fails"] else 0
    open(os.path.join(OUT, "ecg_fit_sweep.md"), "w").write(f"ECG electrode fit, {len(res)} figures, each at several moments of a breath (worst shown). Limits: center {LIM['center']} mm, rim {LIM['rim']} mm. Fit of the drawing only; not a statement about the sites.\n\n" + "\n".join(rows) + "\n")
    print(f"ecg_fit_sweep: {len(res) - nbad} of {len(res)} figures inside the limits"); return 0 if nbad == 0 else 1


sys.exit(main())
