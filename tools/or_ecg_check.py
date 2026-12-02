"""or_ecg_check.py: the ECG leads by hand in the operating room (js/or_ecg.js), on an EMULATED phone.

   uv run --with playwright python tools/or_ecg_check.py OUT ACCOUNT.json PORT

Owner, 1 Dec 2026: "I also don't see EKG lead placement."

Everything is done with taps, as a student would: the place is chosen in the case panel ("Bedside"), each lead is tapped
where it is in the picture or on its button in the "In reach" row, and put on a ringed site the same way. Two leads are put
on each other's sites on purpose. Emulation only: a Chrome window at a phone's size with touch. Not a real device.

Owner, 1 Dec 2026, on the first pictures: "it looks like the mask and tubing is going through the patient or under them" and
"The ECG leads are not on the patient but on top of the gown." So this check also MEASURES, in the running game
(tools/fit_measure.js): the chest is uncovered and each electrode is on skin (within 3 mm of it, lying flat, no cloth over
it), at two moments of the breath; the resting mask, the circuit's end and limbs and the bedside cables are nowhere inside
the patient or below the table's top; no lead wire is inside the patient or the mask, and each one hangs (is not taut).

Owner, 2 Dec 2026: "resolve the reported 16 mm floating electrode ... and missing head support". Added: the drawn foam of
each electrode measured against the skin at the breath out and at a full breath in (tools/ecg_fit_measure.js: middle within
1 mm, rim within 3 mm), the wires at both moments, the foam head support (shown, head not moved, head not through it, clear
of what is kept on the head plate), the waiting leads' loops clear of the bar's post and clamp, and the wording on the
ringed places. EVERY figure is measured by tools/ecg_fit_sweep.py; this check measures the case's own patient.

What it does not check: whether the sites or the colours are right (they wait for faculty), and nothing about the trace's
shape (the simulation does not model where a lead is)."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8291"; os.makedirs(OUT, exist_ok=True); R = []
EK = "__ov.periop.kits.find(q => q.name === 'orEcg')"
_js = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fit_measure.js")).read(); MEASURE = _js[_js.index("*/") + 2:].strip()      # what is where, measured against the figure and the table
_js2 = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "ecg_fit_measure.js")).read(); FIT = _js2[_js2.index("*/") + 2:].strip()      # the drawn foam of each electrode against the skin, the wires, the head support (2 Dec 2026)
SN = """(() => { const C = __ov.periop.case, live = __ov.exhibits.clinical.live, sh = C.sheet('induction'), it = sh ? sh.items.filter(q => (q.missing || []).some(m => /ECG/i.test(m))) : [];
  const strip = document.querySelector('#vitalsStrip, .vstrip, [data-vitals]');
  return { mon: !!C.mon.ecg, liveMon: !!(live && live.m && live.m.mon && live.m.mon.ecg), hr: live && live.m ? live.m.shown.hr : null, done: !!C.done.ecg, note: C.done.ecg ? C.done.ecg.note : null, said: C.lastSay || '', missingEcg: it.map(q => q.id), room: sh ? sh.items.filter(q => q.by === 'room').reduce((a, q) => a + (q.points || 0), 0) : null, x: __ov.world.P.x, z: __ov.world.P.z } })()"""
DEVICES = {"landscape-871x553": (871, 553, 3), "portrait-390x844": (390, 844, 3)}
SWAPPED = [("RA", "ecgLA"), ("LA", "ecgRA"), ("RL", "ecgRL"), ("LL", "ecgLL"), ("V", "ecgV")]      # RA and LA on each other's sites, on purpose
WORD = {"ecgRA": "right-clavicle", "ecgLA": "left-clavicle", "ecgRL": "right lower chest", "ecgLL": "left lower chest", "ecgV": "V5"}


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail) if detail else ""), flush=True)


def run(p, tag, w, h, dpr):
    s = Session(p, PORT, ACC, tag, w, h, dpr=dpr, mobile=True); s.open_case(); s.wait(2000); pg = s.pg; n = [0]
    def shot(name): n[0] += 1; pg.screenshot(path=os.path.join(OUT, f"{tag}-{n[0]:02d}-{name}.png"))
    sn = lambda: s.ev(SN); ek = lambda: s.ev(EK + ".state()"); held = lambda: s.ev("__ov.hands.held && __ov.hands.held.id")
    def back(): s.ev("(() => { const b = document.querySelector('.hheld [data-back]'); if (b) b.click(); })()"); s.wait(600)
    via = []
    def inside(i):
        q = s.where(i); ins = s.ev("__ov.world.insets"); ok_ = q and q.get("front") and 14 < q["x"] - ins["l"] and q["x"] < s.w - ins["r"] - 14 and 14 < q["y"] - ins["t"] and q["y"] < s.h - ins["b"] - 14
        return bool(ok_) and s.ev("([x, y]) => [[0, 0], [0, 18], [0, -18], [18, 0], [-18, 0]].every(([dx, dy]) => { const e = document.elementFromPoint(x + dx, y + dy); return e && e.tagName === 'CANVAS'; })", [q["x"], q["y"]])      # clear of every control by a finger's width, as js/reach_bar.js judges it
    def use(i):
        """Take or put: a tap on it in the open picture, otherwise its button in the row of things within reach."""
        if inside(i): via.append((i, "picture")); s.press_at(i); return
        s.wait(350); b = pg.locator(f'#reachBar button[data-id="{i}"]')
        if b.count() and b.is_visible(): b.scroll_into_view_if_needed(); bb = b.bounding_box(); via.append((i, "row")); via.append((i, f"button {round(bb['width'])}x{round(bb['height'])}")); b.tap(); s.wait(700)
        else: via.append((i, "NOT OFFERED"))
    p0 = sn(); e0 = ek(); shot("start"); m0 = s.ev(MEASURE)
    ok(f"{tag}: on the table the patient's chest is uncovered: the gown and the full sheet are not drawn, skin is (the chest), and the site of every electrode is found on skin", e0 and e0["bare"] and "chest" in m0["patientMeshes"] and not ({"gown", "sheet"} & set(m0["patientMeshes"])) and all(v == "chest" or v == "body" for v in e0["on"].values()), json.dumps({"drawn": m0["patientMeshes"], "sites_on": e0 and e0["on"]}))
    clear = lambda q: q and q["underPatient"] == 0 and q["belowTable"] == 0
    ok(f"{tag}: the mask where it waits is wholly on the table, no point of it inside the patient or below the table's top; the same for the circuit's end on it",
       clear(m0.get("mask")) and m0["mask"]["overTable"] == m0["mask"]["n"] and clear(m0.get("circuitEnd")), json.dumps({"mask": m0.get("mask"), "circuitEnd": m0.get("circuitEnd")}))
    ok(f"{tag}: neither limb of the circuit, nor the oximeter's cable, nor the cuff's hose passes through the patient or the table", all(clear(m0.get(k)) for k in ("limb_inspiratory", "limb_expiratory")) and all(clear(q) for q in m0.get("bedsideCables", [])) and len(m0.get("bedsideCables", [])) == 2,
       json.dumps({k: [m0[k]["underPatient"], m0[k]["deepestMm"], m0[k]["belowTable"]] for k in ("limb_inspiratory", "limb_expiratory")} | {"cables": [[q["underPatient"], q["deepestMm"], q["belowTable"]] for q in m0.get("bedsideCables", [])]}))
    f0 = s.ev(FIT); sup = f0.get("support") or {}; st_ = sup.get("state") or {}
    ok(f"{tag}: the head lies on a foam head support: it is shown, the head was not moved for it (0 mm, 0 degrees), the table is under all of it, and no point of its top is above the underside of the head over it (0.5 mm allowed where the head itself lies on the plate)",
       st_.get("shown") and st_.get("headMoved") == {"mm": 0, "deg": 0} and sup.get("onPlate") and sup.get("pointsUnderHead", 0) > 50 and sup.get("headInFoamMm") is not None and sup["headInFoamMm"] <= 0.5 and sup.get("pointsBelowTable") == 0, json.dumps({k: sup.get(k) for k in ("box", "onPlate", "pointsUnderHead", "headInFoamMm", "hairInFoamMm", "pointsBelowTable")} | {"scale": st_.get("scale"), "pressedMm": st_.get("mostPressedMm")}))
    ok(f"{tag}: the head support touches none of the things kept on the head plate (the resting mask, the oximeter probe, the cuff, the laryngoscope, the syringe)", sup.get("touches") == [], json.dumps(sup.get("touches")))
    ok(f"{tag}: while the leads wait on the bar, no wire of theirs passes through the bar, its post, the yoke or the clamp", len(f0.get("parked", {})) == 5 and all(q["inside"] == 0 for q in f0["parked"].values()), json.dumps(f0.get("parked")))
    tips = s.ev("__ov.hands.list('case').filter(w => w.id.startsWith('ecg@')).map(w => w.label)") if s.ev("typeof __ov.hands.list === 'function'") else []
    ok(f"{tag}: the names on the five ringed places say they are estimates and do not say a place is right", len(tips) == 5 and all("estimate" in t.lower() for t in tips) and not any(w in t.lower() for t in tips for w in ("correct", "right place", "proper")), json.dumps(tips))
    ok(f"{tag}: the bar the leads wait on is clamped to the table: its upper jaw lies on the table's top", m0.get("clamp") and m0["clamp"]["onTable"] and -1 <= m0["clamp"]["gapMm"] <= 4, json.dumps(m0.get("clamp")))
    ok(f"{tag}: before any lead is on there is no ECG trace, no lead is on the patient, and the kit is running with its five wires and trunk cable", e0 and e0["active"] and not p0["mon"] and not p0["liveMon"] and not p0["done"] and e0["placed"] == {} and not e0["allOn"] and all(e0["wires"]) and e0["trunk"], json.dumps({"mon": p0["mon"], "placed": e0 and e0["placed"], "wires": e0 and e0["wires"]}))
    # ---- the step list no longer puts the leads on for you
    pg.locator('#caseHud [data-a="ecg"]').scroll_into_view_if_needed(); pg.locator('#caseHud [data-a="ecg"]').tap(); s.wait(600); p1 = sn()
    ok(f"{tag}: 'ECG leads on' on the step list does not put the leads on: nothing is recorded, no trace, and the reason is said", not p1["mon"] and not p1["done"] and "by hand" in p1["said"] and "0 of 5" in p1["said"], p1["said"][:120])
    # ---- stand at the bedside (the panel's own place) and put the five on, two of them swapped
    pg.locator('#caseHud [data-view="side"]').tap(); s.wait(1400); pb = sn(); shot("bedside")
    for k, (lead, site) in enumerate(SWAPPED):
        use("ecg:" + lead); hk = held(); ring = s.where("ecg@" + site); shot(f"holding-{lead}") if k == 0 else None
        use("ecg@" + site); s.wait(700); pk = sn(); e = ek(); last = k == len(SWAPPED) - 1
        ok(f"{tag}: the {lead} lead is picked up, the site is ringed, and a tap puts it there: recorded as {lead} on {site}, said in words, " + ("and with the fifth on the trace appears" if last else f"{k + 1} of 5 on and still no trace"),
           hk == "ecg:" + lead and ring and ring["usable"] and held() is None and e["placed"].get(site) == lead and e["count"] == k + 1 and pk["mon"] == last and pk["liveMon"] == last and (last or (f"{lead} lead is on the {WORD[site]}" in pk["said"] and f"{k + 1} of 5" in pk["said"])),
           json.dumps({"held": hk, "placed": e["placed"], "trace": pk["mon"], "said": pk["said"][:90]}))
    t5 = s.ev("(document.getElementById('wToast').classList.contains('on') ? document.getElementById('wToast').textContent : '')")
    ok(f"{tag}: once the last lead is on, the notice 'Put it on a ringed place on the chest' is gone", "ringed place" not in t5, t5[:80])
    s.wait(900); p5 = sn(); e5 = ek(); shot("five-on-swapped")
    ok(f"{tag}: with all five on the monitor has the ECG (the record's and the live monitor's channel are on, a heart rate shows)", e5["allOn"] and p5["mon"] and p5["liveMon"] and isinstance(p5["hr"], (int, float)) and p5["hr"] > 0, json.dumps({"allOn": e5["allOn"], "hr": p5["hr"]}))
    ok(f"{tag}: the swapped pair is recorded and said plainly, and 'correct' is false", e5["correct"] is False and sorted(q["lead"] for q in e5["wrong"]) == ["LA", "RA"] and "RA lead is on the left-clavicle site" in p5["said"] and "LA lead is on the right-clavicle site" in p5["said"] and "trace is unchanged" in p5["said"] and "RA, LA" in (p5["note"] or ""), json.dumps({"wrong": e5["wrong"], "said": p5["said"][:200]}))
    ok(f"{tag}: the ECG step is credited on the rubric: the case records 'ecg', and no rubric item is still waiting for the ECG", p5["done"] and p0["missingEcg"] and not p5["missingEcg"] and p5["room"] >= p0["room"], json.dumps({"before": p0["missingEcg"], "after": p5["missingEcg"], "room_points": [p0["room"], p5["room"]]}))
    f5 = s.ev(FIT); far = [k for k, q in f5["leads"].items() if q["centerMm"] is None or abs(q["centerMm"]) > 3 or q["onMesh"] not in ("chest", "body")]      # against THIS figure's own skin: until 2 Dec 2026 a fixed band of heights (0.9 to 1.25 m), which a large body's lower chest is above
    ok(f"{tag}: each of the five electrodes is on the patient, not on the bar or the floor: the middle of each pad is within 3 mm of this figure's own skin", len(f5["leads"]) == 5 and not far, json.dumps({k: [q["centerMm"], q["onMesh"], q["at"][1]] for k, q in f5["leads"].items()}))
    # ---- taking a lead off, and putting the pair right
    use("ecg:LA"); h6 = held(); p6 = sn(); e6 = ek(); shot("la-off")
    ok(f"{tag}: a tap on a lead that is on the patient takes it off: it is in your hand, its site is free, the trace is gone and that is said", h6 == "ecg:LA" and "ecgRA" not in e6["placed"] and e6["count"] == 4 and not p6["mon"] and not p6["liveMon"] and "LA lead off" in p6["said"] and "no ECG trace" in p6["said"], json.dumps({"held": h6, "placed": e6["placed"], "said": p6["said"][:90]}))
    back(); e7 = ek(); p7 = sn()
    ok(f"{tag}: Put it back returns the lead to the bar, and the step stays in the record as done when it was done", held() is None and e7["count"] == 4 and e7["at"]["LA"][1] < 1.08 and abs(e7["at"]["LA"][0] - e0["at"]["LA"][0]) < 0.01 and p7["done"] and not p7["mon"], json.dumps({"LA": e7["at"]["LA"], "home": e0["at"]["LA"]}))
    use("ecg:RA"); use("ecg@ecgRA"); s.wait(600); use("ecg:LA"); use("ecg@ecgLA"); s.wait(1200); p8 = sn(); e8 = ek(); shot("five-on")
    ok(f"{tag}: with RA and LA each moved to the site of its own name all five are on again, 'correct' is true and the trace is back", e8["allOn"] and e8["correct"] is True and e8["wrong"] == [] and p8["mon"] and p8["liveMon"] and e8["placed"] == {"ecgRA": "RA", "ecgLA": "LA", "ecgRL": "RL", "ecgLL": "LL", "ecgV": "V"}, json.dumps({"placed": e8["placed"], "said": p8["said"][:90]}))
    # ---- measured: each electrode on skin and lying flat, at two moments of the breath; the wires laid, through nothing
    s.wait(900); mA = s.ev(MEASURE); s.wait(1300); mB = s.ev(MEASURE)
    def on_skin(q): return q["skinMm"] is not None and abs(q["skinMm"]) <= 3 and q["onMesh"] in ("chest", "body") and q["clothBetweenMm"] is None and q["coveredBy"] is None
    def flat(q): return all(v is not None and abs(v) <= 5 for v in q["rimMm"])
    ok(f"{tag}: each of the five electrodes is on the SKIN: its center within 3 mm of the skin under it, no gown, sheet or towel between them or over it", len(mA["leads"]) == 5 and all(on_skin(q) for q in mA["leads"].values()),
       json.dumps({k: [q["skinMm"], q["onMesh"], q["coveredBy"]] for k, q in mA["leads"].items()}))
    ok(f"{tag}: each electrode lies flat: six points round its rim are each within 5 mm of the skin (none stands on edge)", all(flat(q) for q in mA["leads"].values()), json.dumps({k: q["rimMm"] for k, q in mA["leads"].items()}))
    ok(f"{tag}: a moment later in the breath they are still on the skin and flat (they ride the chest)", all(on_skin(q) and flat(q) for q in mB["leads"].values()), json.dumps({k: [q["skinMm"], max(abs(v) for v in q["rimMm"] if v is not None)] for k, q in mB["leads"].items()}))
    fA = s.ev(FIT, 0); fB = s.ev(FIT, 1)      # the breath out, and a full breath in (the figure is put there and the kit follows, tools/ecg_fit_measure.js)
    def fits(q): return q["centerMm"] is not None and abs(q["centerMm"]) <= 1 and q["rimMaxMm"] is not None and abs(q["rimMaxMm"]) <= 3 and not q["coveredBy"] and not q["clothUnder"] and q["onMesh"] in ("chest", "body") and (q["clipInMm"] or 0) <= 0.5
    ok(f"{tag}: measured on the drawn foam, breath out and full breath in: each pad's middle is within 1 mm of the skin and every point of its rim within 3 mm, no cloth over or under it, the snap and clip not in the skin", all(len(m["leads"]) == 5 and all(fits(q) for q in m["leads"].values()) for m in (fA, fB)),
       json.dumps({k: [fA["leads"][k]["centerMm"], fA["leads"][k]["rimMaxMm"], fB["leads"][k]["centerMm"], fB["leads"][k]["rimMaxMm"], fA["leads"][k]["flatRimMm"] and max(abs(v) for v in fA["leads"][k]["flatRimMm"] if v is not None)] for k in fA["leads"]}))
    ok(f"{tag}: at both moments no lead wire is inside the patient, below the table's top, in the resting mask or in the head support (0.5 mm allowed)", all(len(m["wires"]) == 5 and all(q["inPatient"] == 0 and q["belowTable"] == 0 and q["inMask"] == 0 and q["inHeadSupport"] == 0 for q in m["wires"].values()) for m in (fA, fB)),
       json.dumps({k: [q["inPatient"], q["deepestMm"], q["belowTable"], q["inMask"], q["inHeadSupport"]] for m in (fA, fB) for k, q in m["wires"].items() if q["inPatient"] or q["belowTable"] or q["inMask"] or q["inHeadSupport"]}))
    ok(f"{tag}: no lead wire passes through the patient, the table or the resting mask", len(mA["wires"]) == 5 and all(q["underPatient"] == 0 and q["belowTable"] == 0 and q["inMask"] == 0 for m in (mA, mB) for q in m["wires"].values()),
       json.dumps({k: [q["underPatient"], q["deepestMm"], q["belowTable"], q["inMask"]] for k, q in mA["wires"].items()}))
    ok(f"{tag}: the lead wires are laid, not stretched: each hangs at least 2 cm below the straight line between its ends, and part of each rests on the patient or the table", all(q["sagMm"] >= 20 for q in mA["wires"].values()) and all(q["restingShare"] >= 0.08 for q in fA["wires"].values()),
       json.dumps({k: [mA["wires"][k]["sagMm"], fA["wires"][k]["restingShare"], mA["wires"][k]["restingShare"]] for k in mA["wires"]}))      # resting: within 8 mm of the surface measured SQUARE to it (tools/ecg_fit_measure.js). The earlier count (12 mm straight up, the third number) called a wire lying down a steep side "in the air": 0.05 on a large figure whose wires lie on the towel's hanging end and the side of the shoulder
    ok(f"{tag}: none of this moved you from the bedside, and laying the wires over the chest cost little", math.hypot(p8["x"] - pb["x"], p8["z"] - pb["z"]) < 0.05 and e8["drapeMs"] < 50, json.dumps({"moved_m": round(math.hypot(p8["x"] - pb["x"], p8["z"] - pb["z"]), 3), "drape_ms": e8["drapeMs"]}))
    ok(f"{tag}: every lead and every site was either tapped in the picture or offered in the row above the panel with a finger-sized button", not any(v == "NOT OFFERED" for _, v in via) and all(int(v.split("x")[1]) >= 44 for _, v in via if v.startswith("button ")), json.dumps(sorted(set(f"{i}: {v}" for i, v in via if not v.startswith("button ")))))
    pg.locator('#caseHud [data-view="patient"]').tap(); s.wait(1400); shot("five-on-head-of-bed")
    ok(f"{tag}: no page errors", not s.errs, json.dumps(s.errs[:4]))
    s.b.close()


with sync_playwright() as p:
    for tag, (w, h, dpr) in DEVICES.items():
        try: run(p, tag, w, h, dpr)
        except Exception as e: ok(f"{tag}: the run completed", False, repr(e)[:300])
good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "or_ecg_check.json"), "w"), indent=1)
print(f"or_ecg_check: {good} of {len(R)} pass (EMULATED phone)"); sys.exit(0 if good == len(R) else 1)
