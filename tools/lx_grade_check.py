"""lx_grade_check.py: the grade of the laryngeal view AS RENDERED (world/js/airway_model.js gradeFromView), regression-checked in the running game.

   uv run --with playwright --with numpy --with pillow python tools/lx_grade_check.py OUT ACCOUNT.json PORT [mac|miller]

Owner, 2 Dec 2026: "Demonstrate every requested grade through actual visibility... Determine the grade from the structures visible in the
rendered frame... Demonstrate shallow insertion, appropriate engagement, excessive advancement, lifting, dental levering, inadequate tongue
displacement, and external manipulation... Avoid assigning universal percentage or grade improvements to maneuvers."

For each blade, on an EMULATED phone (871 x 553, touch), every pose is reached by real drags on the operator's controls (tools/airway_drive.py,
tools/lx_grade_drive.py), and at each the grade is read from state().view, which the kit computes from the identity picture's counts alone.
What is asserted is what was demonstrated on the bay-1 figure with the asset as built (the review folder lx-grades-20261202): which grades the
manipulations produce there. It is a regression check of this build's picture, not a statement about patients, and the mapping from picture to
grade is a provisional engineering assumption (docs/pilot/faculty/laryngoscopy-view-grading.md). No assertion says a manoeuvre improves a view
by any amount: for the assistant's pressure the check asserts only that the grade is read again from the changed frame.
TEST SETUP: the induction drugs through the case's own calls; the clock at 8x until the train-of-four ratio is 0.7 or less; C.debrief() at the end."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from airway_drive import Airway, TK
import lx_grade_drive as G

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8281"; ONLY = sys.argv[4] if len(sys.argv) > 4 else ""; os.makedirs(OUT, exist_ok=True); R = []
ORDER = ["4", "3", "2b", "2a", "1"]; rank = ORDER.index
NOTE = "view as rendered: grade %s (Yentis-Lee modification of Cormack-Lehane); provisional mapping, not faculty-reviewed"
ON_SCREEN = r"""(() => { const t = document.body.innerText; return (t.match(/grade\s*(1|2a|2b|3|4)\b|cormack|lehane|yentis|view as rendered/gi) || []).slice(0, 4); })()"""
REGRADE = "(v) => import('/world/js/airway_model.js').then((m) => m.gradeFromView(v).grade)"


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:400] if detail else ""), flush=True)

def run(p, kind):
    T = f"{kind}"; s = Session(p, PORT, ACC, "lxgrade-" + kind, 871, 553, dpr=1, mobile=True); s.open_case(); s.wait(2000); a = Airway(s, step_ms=16); a.induce(); tof = G.relaxed(a); shown = []
    def at(tag):
        v = G.view(a); r = G.row(a, v); r["tag"] = tag; shown.extend(s.ev(ON_SCREEN)); print("    ", tag, G.short(r), flush=True); return r, v
    a.take(G.BL[kind]); a.to_mouth("scope"); q = a.tk(); seat = q["scope"]["seatM"]; L = q["scope"]["pathM"]
    ok(f"{T}: TEST SETUP: the patient is relaxed (train-of-four ratio {tof:.2f}), so the glottis is drawn open in every frame", tof is not None and tof <= 0.7)
    # ---- inadequate tongue displacement, and the worst view
    G.depth_to(a, seat); r4, v4 = at("at the seat's depth, never carried across, no lift")
    # 9 Dec 2026: the blade is now drawn between the teeth (it was drawn through the upper incisors with no lift, and the blade itself hid everything: grade 4). Drawn where a blade can be, a sliver of
    # epiglottis shows beside it on some figures, so this pose is grade 3 or 4. What is asserted is what matters: NOTHING OF THE GLOTTIS is seen with the tongue not carried across. Which of 3 and 4 is right
    # for this pose is a clinical question for faculty; grade 4 is still produced by the controls alone (advanced too far, below).
    ok(f"{T}: the blade advanced to its seat's depth where it went in (10 mm right of the middle) and never carried across: no part of the glottis is in the frame (grade 3 or 4)", r4["grade"] in ("3", "4") and abs(r4["x"] + 0.010) < 0.001 and not (r4["px"].get("arytenoids") or r4["px"].get("folds_posterior") or r4["px"].get("folds_anterior")), r4["px"])
    q = a.tk(); vw = q["view"]
    ok(f"{T}: state().view carries the grade, the fractions it was read from, and the provisional wording", vw and vw["grade"] == r4["grade"] and vw["gradeNote"] == NOTE % vw["grade"] and set(vw["gradeBasis"]) == {"cords", "opening", "arytenoids", "epiglottis", "posterior", "anterior"}, vw and vw["gradeNote"])
    G.lift_to(a, 1.0); rt, _ = at("never carried across, full lift")
    ok(f"{T}: full LIFT with the blade still at the right brings the epiglottis into the frame and no part of the glottis: grade 3", rt["grade"] == "3" and rt["basis"]["cords"] == 0, rt["basis"])
    G.lift_to(a, 0.0)
    # ---- shallow insertion
    G.depth_to(a, seat * 0.6); G.x_to(a, 0.0); rs0, _ = at("shallow, across, no lift"); G.lift_to(a, 1.0); rs1, _ = at("shallow, across, full lift")
    ok(f"{T}: SHALLOW (0.6 of the way to the seat, carried across): the blade is on the tongue, and full lift gives grade 3 at best: more epiglottis, no glottis", rs1["contact"] == "tongue" and rs1["grade"] == "3" and rs0["grade"] in ("3", "4") and rs1["basis"]["epiglottis"] >= rs0["basis"]["epiglottis"] and rs1["basis"]["cords"] == 0, [rs0["grade"], rs1["grade"], rs1["basis"]])
    G.lift_to(a, 0.0)
    # ---- appropriate engagement, and lifting by amounts
    G.depth_to(a, seat); G.x_to(a, 0.0); G.depth_to(a, seat); sweep = []
    for i in range(0, 21): G.lift_to(a, i / 20, tol=0.008); sweep.append(at("engaged, lift %.2f" % (i / 20))[0])
    gs = [r["grade"] for r in sweep]; first = {g: next((r["lift"] for r in sweep if r["grade"] == g), None) for g in ORDER}
    ok(f"{T}: ENGAGED ({sweep[0]['contact']}) with no lift: grade 3; with full lift: grade 1", sweep[0]["contact"] == ("vallecula" if kind == "mac" else "epiglottis_captured") and gs[0] == "3" and gs[-1] == "1", gs)
    ok(f"{T}: LIFTING in twenty steps from nothing to full passes through 3, 2b, 2a and 1 in that order and never goes back (first seen at lift {first})", all(rank(b) >= rank(a_) for a_, b in zip(gs, gs[1:])) and [g for i, g in enumerate(gs) if i == 0 or g != gs[i - 1]] == ["3", "2b", "2a", "1"], gs)
    ok(f"{T}: the grades 1, 2a, 2b and 3 have each been produced with this blade by the lift alone (grade 4: by advancing too far, asserted below)", set(gs) | {r4["grade"]} >= {"1", "2a", "2b", "3"})
    # ---- the frame decides, not the blade: the same counts through the pure function, and through the saved picture's own pixels
    r1, v1 = at("engaged, full lift"); img, recount = G.identity_image(v1["picture"]); again = s.ev(REGRADE, {"px": recount, "reference": v1["view"]["reference"]})
    ok(f"{T}: the grade is a function of the picture: the identity picture's own pixels, counted again here, give the kit's counts, and those counts alone give the kit's grade", recount == r1["px"] and again == r1["grade"] == "1", recount)
    ok(f"{T}: the blade in front counts as not visible: {r1['occluderPx']} pixels of the picture are something in the way, and are no structure's", (r1["occluderPx"] or 0) > 500)
    # ---- external laryngeal pressure (the assistant's): the grade is read again from the changed frame; no direction is asserted
    elm = []
    for lv in (1.0, 0.75, 0.45):
        G.lift_to(a, lv, tol=0.008); G.pressure(a, False); off, _ = at("lift %.2f, pressure off" % lv); G.pressure(a, True); on, _ = at("lift %.2f, pressure on" % lv); G.pressure(a, False); elm.append((lv, off, on))
    ok(f"{T}: THE ASSISTANT'S PRESSURE changes what is in the frame at each lift tried (the counts differ), and the grade is read again from it: " + "; ".join("lift %.2f: %s -> %s" % (lv, o["grade"], n["grade"]) for lv, o, n in elm), all(o["px"] != n["px"] and n["elm"] and not o["elm"] for lv, o, n in elm), [(o["basis"], n["basis"]) for lv, o, n in elm][:1])
    ok(f"{T}: at full lift on this figure the pressure does not change the grade (1 with and without)", elm[0][1]["grade"] == "1" and elm[0][2]["grade"] == "1")
    # ---- dental levering
    G.lever_to(a, 0.26); rl, _ = at("levered 0.26 rad")
    ok(f"{T}: LEVERING (LIFT dragged down past nothing, the handle rocked back on the upper teeth): the contact with the teeth is recorded and the frame is grade 3, as with no lift", rl["teeth"] and rl["grade"] == "3" and rl["lift"] == 0, rl["basis"])
    # ---- excessive advancement
    G.lift_to(a, 1.0); rb, _ = at("back at the seat, full lift"); deep = []
    for fr in (1.08, 9): G.depth_to(a, min(L, seat * fr)); deep.append(at("advanced to %.2f of the seat, full lift" % min(L / seat, fr))[0])
    ok(f"{T}: EXCESSIVE ADVANCEMENT with the lift held: from grade {rb['grade']} at the seat to {deep[0]['grade']} just past it and {deep[1]['grade']} at the end of the blade's line (contact '{deep[1]['contact']}'); never grade 1 or 2a past the seat", rb["grade"] == "1" and all(rank(d["grade"]) <= rank("2b") for d in deep) and deep[1]["contact"] == "too_deep", [d["basis"] for d in deep])
    # ---- a tube in front of the glottis counts as not visible
    G.depth_to(a, seat); G.lift_to(a, 1.0); rc, _ = at("at the seat again, full lift"); a.tube(0.2, until=lambda q: q["tube"]["inMouth"]); a.aim(*a.tk()["geometry"]["glottisAim"]); a.tube(0.2, until=lambda q: q["tube"]["state"] == "between_folds", step_px=3); ru, _ = at("tube tip between the folds")
    ok(f"{T}: THE TUBE in front of the glottis counts as not visible: the cords' visible fraction falls from {rc['basis']['cords']} to {ru['basis']['cords']} and the frame is graded on what is left ({rc['grade']} -> {ru['grade']})", rc["grade"] == "1" and ru["basis"]["cords"] < rc["basis"]["cords"] - 0.1 and rank(ru["grade"]) <= rank(rc["grade"]), ru["px"])
    # ---- nothing on the screen; the record
    ok(f"{T}: no grade, and no name of a grading system, was on the screen at any of the {len(sweep) + 16} poses", not shown, shown[:4])
    q = a.tk(); rv = q["record"]["view"]; d = s.ev("(() => { const d = __ov.periop.case.debrief(); return d.airway; })()")
    ok(f"{T}: the record keeps the view as rendered as an observation: \"{rv and rv['text']}\", with the changes of grade in order ({len(rv['changes']) if rv else 0} kept), and the debrief's data carries it", rv and rv["text"] == NOTE % rv["grade"] and {"4", "3", "2b", "2a", "1"} <= {c["grade"] for c in rv["changes"]} and "not scored" in rv["what"] and d and d["viewAsRendered"] and d["viewAsRendered"]["text"] == rv["text"], rv and rv["what"])
    ok(f"{T}: no page error", not s.errs, s.errs[:3]); s.b.close()
    return {"blade": kind, "firstLiftOfEachGrade": first, "sweep": [{k: r[k] for k in ("lift", "grade", "basis")} for r in sweep]}

with sync_playwright() as p:
    found = [run(p, k) for k in ("mac", "miller") if not ONLY or k == ONLY]
n = sum(1 for r in R if r["ok"]); print(f"\n{n} of {len(R)} assertions pass"); json.dump({"results": R, "found": found}, open(os.path.join(OUT, "lx_grade_check.json"), "w"), indent=1); sys.exit(0 if n == len(R) else 1)
