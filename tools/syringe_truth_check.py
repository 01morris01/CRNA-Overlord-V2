"""syringe_truth_check.py: does what the syringe SHOWS agree with what the ENGINE receives, at every step?
     uv run --with playwright python3 tools/syringe_truth_check.py OUT_DIR tools/test-account.example.json [PORT]
   Needs the dev server:  python3 tools/dev_server.py PORT

Read on one side, from the 3D model itself (kit_drugs.js read(id)): where the stopper stands against the model's own printed
scale (plunger offset / the model's travel per mL), the words on the label, whether the label is on. Read on the other side:
the case's record (C.syringes, C.given) and the engine's own drug log (C.runner.log, summed per drug).
Steps, all through the real UI (desktop 1440x900; test setup is said in tools/hands_drive.py): draw up propofol 200 mg; a
partial push (3 s on the plunger); the rest of it (held until the syringe is empty); a second syringe (fentanyl 100 mcg in a
3 mL syringe) drawn and pushed whole.
Allowed difference while the plunger is moving: what has left the syringe but is still waiting for its next hand-over to the
case, at most 0.25 s of pushing (kit_drugs.js FLUSH_S) plus one frame. At rest the difference must be zero.
Exit code: non-zero when any line fails."""
import sys, json, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session, KIT, SHOW, results
OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8291"; R = []; os.makedirs(OUT, exist_ok=True)
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SYR = json.load(open(REPO + "/assets/models/airway/syringes.json"))["sizes"]
def ok(name, cond, detail=""):
    R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:900]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:520] if detail else ""), flush=True)
# both sides at one moment
BOTH = """(sid) => { const kit = __ov.periop.kits.find(q => q.name === 'drugs'), C = __ov.periop.case, s = C.syringes.find(q => q.id === sid), shown = kit.read(sid);
  const eng = C.runner.log.filter(e => e.meta && e.meta.action === 'drug' && e.meta.drug === (s.engineName || s.drug)).reduce((a, e) => a + e.meta.doseMg, 0), rec = C.given.filter(g => g.sid === sid).reduce((a, g) => a + g.totalMg, 0);
  return { shown, engineMg: eng, recordMg: rec, syringe: { totalMg: s.totalMg, givenMg: s.givenMg, volMl: s.volMl, mgPerMl: s.mgPerMl, syringeMl: s.syringeMl, unit: s.unit, label: s.label, given: s.given, pushes: s.pushes.length }, pushing: kit.state().pushing, t: performance.now() }; }"""
PEND_MAX_ML = 0.5 * 0.25 + 0.5 * 0.05      # mL: FLUSH_S of pushing at the kit's 0.5 mL/s, plus up to 50 ms of frame

def agree(b):
    """mg that has left the syringe as the model shows it, against engine + pending. Returns (difference mg, pending mL)."""
    sh = b["shown"]; left_shown_mg = sh["shownMl"] * sh["record"]["mgPerMl"]; out_shown = b["syringe"]["totalMg"] - left_shown_mg
    return out_shown - (b["engineMg"] + sh["record"]["pendingMg"]), sh["record"]["pendingMg"] / sh["record"]["mgPerMl"]

with sync_playwright() as p:
    s = Session(p, PORT, ACC, "truth", 1440, 900); s.open_case(); both = lambda sid: s.ev(BOTH, sid)
    # ---------------------------------------------------------------- 1. draw up
    s.worktop(); s.draw("Propofol", 200, "mg"); seq = []
    for i in range(60):
        s.wait(150); b = both("s1"); seq.append(b)
        if b["shown"]["drawing"] is None and len(seq) > 3: break
    during = [q for q in seq if q["shown"]["drawing"] in ("draw",)]; vols = [q["shown"]["shownMl"] for q in during]
    ok("draw-up: while the plunger comes back the volume at the stopper's line rises and never passes the drawn volume; nothing has reached the engine or the record", len(vols) >= 4 and all(b2 >= a2 - 1e-6 for a2, b2 in zip(vols, vols[1:])) and vols[-1] > vols[0] + 5 and max(vols) <= 20.0001 and all(q["engineMg"] == 0 and q["recordMg"] == 0 and q["syringe"]["givenMg"] == 0 for q in seq),
       json.dumps({"samples while drawing": len(vols), "shown mL": [round(v, 2) for v in vols[:: max(1, len(vols) // 8)]], "phases seen": sorted(set(str(q["shown"]["drawing"]) for q in seq))}))
    s.wait_gone(); s.wait(400); b = both("s1"); sh = b["shown"]; sy = b["syringe"]; s.shot(f"{OUT}/truth-1-drawn.jpg")
    idm = SYR["20ml"]["inside_diameter_m"]; per = 1e-6 / (math.pi * (idm / 2) ** 2)
    ok("drawn: the syringe model is the 20 mL one and its scale is its own bore: travel per mL equals 1 mL / (pi r^2) for the inside diameter in syringes.json", sh["model"] == "syringe_20ml" and abs(sh["travelMPerMl"] / per - 1) < 0.002, json.dumps({"model": sh["model"], "travel m/mL": sh["travelMPerMl"], "from the bore": round(per, 7), "inside diameter m": idm}))
    ok("drawn: the stopper stands at 20.0 mL, the case's record says 20 mL of 200 mg at 10 mg/mL, and the engine has received nothing", abs(sh["shownMl"] - 20) < 1e-4 and sy["volMl"] == 20 and sy["totalMg"] == 200 and sy["mgPerMl"] == 10 and b["engineMg"] == 0 and b["recordMg"] == 0, json.dumps({"shown mL": sh["shownMl"], "shown mg": sh["shownMg"], "record": sh["record"], "engine mg": b["engineMg"]}))
    ok("drawn: the label is on and says the drug, its concentration with units and the drawn volume, the same values the record holds", sh["labelOn"] and sh["label"]["drug"] == "Propofol" and sh["label"]["conc"] == f"{sy['mgPerMl']:g} mg/mL" and sh["label"]["vol"] == f"{sy['volMl']:g} mL", json.dumps(sh["label"]))
    # ---------------------------------------------------------------- 2. partial push
    s.face("syr:s1"); s.press_at("syr:s1"); s.to_arm(); s.press_at("ivport"); s.wait(900); q = s.where("push:s1"); s.pg.mouse.move(q["x"], q["y"]); s.wait(500)
    b0 = both("s1"); s.pg.mouse.down(); seq = []
    for i in range(18): s.wait(160); seq.append(both("s1"))
    s.shot(f"{OUT}/truth-2-partial-push.jpg"); s.pg.mouse.up(); s.wait(700); b1 = both("s1")
    diffs = [agree(q) for q in seq]; worst = max(abs(d[0]) for d in diffs); pend = max(d[1] for d in diffs)
    ok("partial push, every sample while the plunger moves: (drawn - shown) equals engine + pending to 0.01 mg, and pending is never more than 0.25 s of pushing", b0["engineMg"] == 0 and worst < 0.01 and pend <= PEND_MAX_ML and seq[-1]["engineMg"] > 5 and all(q["pushing"] for q in seq[:-1]),
       json.dumps({"samples": len(seq), "worst difference mg": round(worst, 5), "most pending mL": round(pend, 4), "allowed pending mL": PEND_MAX_ML, "shown mL": [round(q["shown"]["shownMl"], 2) for q in seq[::4]], "engine mg": [round(q["engineMg"], 2) for q in seq[::4]]}))
    d1, p1 = agree(b1); given = b1["syringe"]["givenMg"]
    ok("partial push, after letting go: the syringe shows exactly what is left; engine = record = syringe.givenMg; nothing pending", abs(d1) < 1e-4 and p1 == 0 and abs(b1["engineMg"] - given) < 1e-9 and abs(b1["recordMg"] - given) < 1e-9 and 8 < given < 22 and abs(b1["shown"]["shownMl"] - (20 - given / 10)) < 1e-4,
       json.dumps({"shown mL": b1["shown"]["shownMl"], "given mg": given, "engine mg": b1["engineMg"], "record mg": b1["recordMg"], "parts": b1["syringe"]["pushes"]}))
    s.wait(1500); b1b = both("s1"); ok("nothing more is given after the press ends", b1b["engineMg"] == b1["engineMg"] and b1b["shown"]["shownMl"] == b1["shown"]["shownMl"], json.dumps({"engine mg": b1b["engineMg"]}))
    # ---------------------------------------------------------------- 3. the rest of it
    q = s.where("push:s1"); s.pg.mouse.move(q["x"], q["y"]); s.wait(400); s.pg.mouse.down(); seq = []; t_need = b1["shown"]["shownMl"] / 0.5
    for i in range(int(t_need / 0.5) + 14):
        s.wait(500); bb = both("s1"); seq.append(bb)
        if bb["syringe"]["given"] and not bb["pushing"]: break
    s.pg.mouse.up(); s.wait(700); b2 = both("s1"); s.shot(f"{OUT}/truth-3-full-push.jpg"); diffs = [agree(q) for q in seq]; worst = max(abs(d[0]) for d in diffs)
    ok("full push: at every sample the syringe and the engine agree to 0.01 mg; at the end the stopper is at 0 mL and engine = record = 200 mg", worst < 0.01 and abs(b2["shown"]["shownMl"]) < 1e-4 and abs(b2["engineMg"] - 200) < 1e-6 and abs(b2["recordMg"] - 200) < 1e-6 and b2["syringe"]["given"],
       json.dumps({"samples": len(seq), "worst difference mg": round(worst, 5), "seconds held": round(len(seq) * 0.5, 1), "expected seconds (mL left / 0.5 mL per s)": round(t_need, 1), "shown mL at end": b2["shown"]["shownMl"], "engine mg": b2["engineMg"], "record mg": b2["recordMg"]}))
    held_s = len(seq) * 0.5; ok("push duration follows the dose: emptying took the volume left divided by 0.5 mL/s, within 1.5 s", abs(held_s - t_need) <= 1.5, json.dumps({"held s": held_s, "volume left / rate s": round(t_need, 2)}))
    # ---------------------------------------------------------------- 4. a second syringe
    s.press_at("syr:s1"); s.pg.keyboard.press("x"); s.wait(800)                      # the empty syringe comes off and is discarded
    s.worktop(); s.draw("Fentanyl", 100, "mcg"); s.wait(600); mid = both("s2"); s.wait_gone(20000); s.wait(400); c0 = both("s2"); a0 = both("s1") if s.ev("__ov.periop.case.syringes.some(q => q.id === 's1')") else None
    sh = c0["shown"]; sy = c0["syringe"]; exp_ml = sy["volMl"]
    ok("second syringe drawn: its own model and scale; the stopper at the drawn volume; the label says fentanyl with its concentration in mcg/mL; engine has none of it", sh["model"] == f"syringe_{sy['syringeMl']}ml" and abs(sh["shownMl"] - exp_ml) < 1e-4 and sh["label"]["drug"] == "Fentanyl" and "mcg/mL" in (sh["label"]["conc"] or "") and c0["engineMg"] == 0,
       json.dumps({"model": sh["model"], "shown mL": sh["shownMl"], "record": {k: sy[k] for k in ("totalMg", "volMl", "mgPerMl", "syringeMl", "unit")}, "label": sh["label"], "engine mg": c0["engineMg"]}))
    s.face("syr:s2"); s.press_at("syr:s2"); s.to_arm(); s.press_at("ivport"); s.wait(900); q = s.where("push:s2"); s.pg.mouse.move(q["x"], q["y"]); s.wait(400); s.pg.mouse.down(); seq = []
    for i in range(int(exp_ml / 0.5 / 0.25) + 16):
        s.wait(250); bb = both("s2"); seq.append(bb)
        if bb["syringe"]["given"] and not bb["pushing"]: break
    s.pg.mouse.up(); s.wait(700); c1 = both("s2"); s.shot(f"{OUT}/truth-4-second-syringe.jpg"); diffs = [agree(q) for q in seq]; worst = max(abs(d[0]) for d in diffs)
    prop = s.ev("__ov.periop.case.runner.log.filter(e => e.meta && e.meta.action === 'drug' && e.meta.drug === 'Propofol').reduce((a, e) => a + e.meta.doseMg, 0)")
    ok("second syringe pushed whole: agreement at every sample; engine = record = its whole dose; the first drug's total in the engine is unchanged", worst < 1e-4 and abs(c1["shown"]["shownMl"]) < 1e-4 and abs(c1["engineMg"] - sy["totalMg"]) < 1e-9 and abs(c1["recordMg"] - sy["totalMg"]) < 1e-9 and abs(prop - 200) < 1e-6,
       json.dumps({"worst difference mg": worst, "engine mg (fentanyl)": c1["engineMg"], "record mg": c1["recordMg"], "dose mg": sy["totalMg"], "engine mg (propofol)": prop}))
    ok("no console errors", not s.errs, json.dumps(s.errs[:4])); s.close()
    # ---------------------------------------------------------------- 5. the push on an upright phone, by TOUCH (added 26 Nov 2026 after RC 20261124-2252: on
    # integration's earlier hands a 390x844 run gave hover null at the port and 0 mg). EMULATED: Chrome at 390x844, pixel ratio 3, touch.
    # The hold is a real touch (CDP Input.dispatchTouchEvent: touchStart, held, touchEnd), not a mouse button.
    s = Session(p, PORT, ACC, "truth-phone", 390, 844, dpr=3, mobile=True); s.open_case(); both = lambda sid: s.ev(BOTH, sid); cdp = s.ctx.new_cdp_session(s.pg)
    s.worktop(); s.draw("Propofol", 200, "mg"); s.wait_stage("draw", 12000); s.wait_gone(30000); s.wait(400); s.face("syr:s1"); s.press_at("syr:s1"); s.to_arm(); s.press_at("ivport"); s.wait(900)
    q = s.where("push:s1"); top = s.panel_top(); k0 = s.ev(KIT + ".state()"); b0 = both("s1")
    ok("phone (emulated): connected at the port, the plunger's press point is inside the open picture (above the case panel) and usable", k0["onPort"] == "s1" and q and q.get("usable") and 0 < q["x"] < 390 and 0 < q["y"] < top, json.dumps({"plunger at px": [q and q["x"], q and q["y"]], "panel top": top, "usable": q and q.get("usable"), "on port": k0["onPort"]}))
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": q["x"], "y": q["y"]}]}); seq = []
    for i in range(18): s.wait(160); seq.append(both("s1"))
    grab = s.ev("__ov.hands.busy"); cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); s.wait(700); b1 = both("s1"); s.shot(f"{OUT}/truth-5-phone-touch-push.jpg")
    diffs = [agree(x) for x in seq]; worst = max(abs(d[0]) for d in diffs); given = b1["syringe"]["givenMg"]; k1 = s.ev(KIT + ".state()")
    ok("phone (emulated): a 3 s touch on the plunger keeps the syringe on the port and gives drug in parts; at every sample (drawn - shown) = engine + pending to 0.01 mg; after the touch ends engine = record = syringe.givenMg and the stopper shows what is left",
       b0["engineMg"] == 0 and k1["onPort"] == "s1" and 8 < given < 22 and b1["syringe"]["pushes"] >= 3 and worst < 0.01 and abs(b1["engineMg"] - given) < 1e-9 and abs(b1["recordMg"] - given) < 1e-9 and abs(b1["shown"]["shownMl"] - (20 - given / 10)) < 1e-4,
       json.dumps({"given mg": given, "engine mg": b1["engineMg"], "record mg": b1["recordMg"], "shown mL": b1["shown"]["shownMl"], "parts": b1["syringe"]["pushes"], "worst difference mg": round(worst, 5), "on port": k1["onPort"], "busy while held": grab}))
    ok("phone (emulated): no console errors", not s.errs, json.dumps(s.errs[:4])); s.close()
sys.exit(0 if results(R, OUT + "/syringe-truth-results.json", "syringe truth checks") else 1)
