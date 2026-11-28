"""bays_check.py: every scheduled patient (56 in the classic content set, 16 in the pilot set), brought to a bay, with every button the bay and the workstation offer.

     OVERLORD_PORT=8201 OVERLORD_DATA=/some/empty/dir node server/overlord-server.mjs
     uv run --with playwright python3 tools/bays_check.py OUT_DIR tools/test-account.example.json 8201

Roadmap J4 (docs/pilot/JOURNEY.md D4, D13): no button may lead a student working alone to a screen they cannot pass, each bay
must say exactly what will run (including when the room runs something plainer than what is booked), and a patient who is
chart-and-plan only must be called that.

For each patient, in a fresh account:
  1. the patient is put in bay 1 (through the building's own setBay; walking to the schedule board 56 times is not what is
     being checked) and the bay panel is opened
  2. the panel's buttons are compared with what world/js/offer.js says this patient is offered; a button nobody listed fails
  3. the Student Workstation is opened from the bay with a submitted care plan already stored (written with the workstation's
     own storage function) and the session at its last step: it must stop at the grade, show no "INTO THE OR" button, no
     step 6 and no instructor wait screen, and the bar over it must say what can be run
  4. a patient with a case: "Take to the operating room" is pressed, the brief must offer both ways to run it and a way back,
     and the way back must return the patient to holding. The endoscopy patient: each of the three decisions is pressed.
Whole cases are run to the end by tools/pilot_journey_check.py and tools/periop_check.py, not here.

Exit code 0 only when every check passes. A table of all 56 is written to OUT_DIR/bays.md (it names patients and booked
techniques from the mock charts, so it stays out of the repository)."""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pilot_journey_check import open_page, sign_in, api

KNOWN_M = {"preop", "desk", "go", "skip", "call", "back", "endo-run"}
PANEL = """() => { const E = document.getElementById('wPlace'); return { hidden: E.hidden, text: E.innerText, offer: [...E.querySelectorAll('[data-offer]')].map((x) => ({ tag: x.dataset.offer, text: x.innerText })),
  buttons: [...E.querySelectorAll('button')].map((b) => ({ m: b.dataset.m || null, seq: b.dataset.seq || null, endo: b.dataset.endo || null, dec: b.dataset.dec || null, x: 'x' in b.dataset, disabled: b.disabled, label: (b.querySelector('b') || b).innerText.trim() })) }; }"""
DESK = """() => { const d = document.getElementById('deskFrame').contentDocument; if (!d || !d.getElementById('student-next')) return null; const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const shown = d.querySelector('[data-step]:not([hidden])'), tab = d.querySelector('[data-step-tab="or"]'), next = d.getElementById('student-next');
  return { step: shown && shown.dataset.step, orTabVisible: vis(tab), nextVisible: vis(next), nextLabel: next.textContent.trim(), gate: d.getElementById('student-gate').textContent.trim(), title: d.getElementById('student-patient-title').textContent.trim(),
    visibleText: [...d.querySelectorAll('button, a, output, [data-step]:not([hidden]) p, [data-step]:not([hidden]) div')].filter(vis).map((e) => e.innerText || '').join(' | '),
    bar: document.getElementById('deskState').textContent, goVisible: !document.getElementById('deskGo').hidden }; }"""


def main():
    from playwright.sync_api import sync_playwright
    OUT = sys.argv[1]; ACC = dict(json.load(open(sys.argv[2]))); PORT = sys.argv[3] if len(sys.argv) > 3 else "8201"; ONLY = sys.argv[4].split(",") if len(sys.argv) > 4 else None
    ORIGIN = f"http://127.0.0.1:{PORT}"; B = ORIGIN + "/world/"; os.makedirs(OUT, exist_ok=True); R = []; rows = []
    # Where registration is closed the account (and a second one, "second") was issued on the server beforehand (tools/ops/release_candidate.py); use them as they are.
    if not ACC.get("issued"): ACC["username"] = ACC["username"] + "-bays-" + time.strftime("%m%d%H%M%S")
    def ok(name, cond, detail=""):
        R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:500]})
        if not cond: print("FAIL " + name + (" :: " + str(detail)[:400] if detail else ""), flush=True)
        return bool(cond)
    with sync_playwright() as p:
        b, ctx, pg = open_page(p, B, OUT); secs, err = sign_in(pg, B, ACC, create=True, name="Bays")
        if secs is None:
            secs, err = sign_in(pg, B, ACC, create=False)
        if not ok("an account is made and the building opens", secs is not None, err): sys.exit(1)
        pg.wait_for_function("__ov.periop", timeout=120000); pg.evaluate("__ov.periop.ready"); pg.wait_for_timeout(1500)
        sched = pg.evaluate("Object.values(__ov.periop.byId).map((p) => ({ id: p.id, an: p.anesthesia, room: p.room, supported: !!p.engineSupported, offer: __ov.periop.offer(p.id) }))")
        SET = pg.evaluate("import('/core/contentSet.js').then((m) => m.contentSet()).then((s) => s.id)")
        WANT = {"legacy": (56, {"case": 38, "decision": 1, "plan-only": 17}), "pilot-original": (16, {"case": 15, "plan-only": 1})}[SET]
        ok(f"the schedule of the '{SET}' content set holds {WANT[0]} patients", len(sched) == WANT[0], len(sched)); counts = {}
        for i, q in enumerate(sched):
            pid, o = q["id"], q["offer"]; kind = o["kind"]; counts[kind] = counts.get(kind, 0) + 1
            if ONLY and pid not in ONLY: continue
            t0 = time.time(); L = f"{pid} ({kind})"
            pg.evaluate("(id) => __ov.periop.setBay(1, id)", pid); pg.evaluate("__ov.periop.open.bay1()"); pg.wait_for_timeout(350)
            pan = pg.evaluate(PANEL); ms = [x["m"] for x in pan["buttons"] if x["m"]]; endo = [x["endo"] for x in pan["buttons"] if x["endo"]]
            ok(f"{L}: the bay panel has no button that is not on the list", all(x["m"] in KNOWN_M or x["seq"] or x["endo"] or x["dec"] or x["x"] for x in pan["buttons"]), pan["buttons"])
            ok(f"{L}: the bay says what this patient is offered", any(x["tag"] == o["tag"] for x in pan["offer"]) or kind == "decision", pan["offer"])
            stale = "Student Workstation's own operating-room step" in pan["text"]
            ok(f"{L}: the bay does not send the student to the workstation's operating-room step", not stale)
            if kind == "plan-only":
                ok(f"{L}: chart-and-plan only is said in those words, and no case is offered", "No case runs for this patient" in pan["text"] and "go" not in ms and "skip" not in ms and not endo, f"{ms} {pan['text'][:200]}")
            elif kind == "case":
                go = next((x for x in pan["buttons"] if x["m"] == "go"), None); decs = [x for x in pan["buttons"] if x["dec"]]
                if SET == "pilot-original":      # the pilot set asks for a recorded decision at the bedside before the operating room (world/js/decision.js)
                    ok(f"{L}: before a plan is in, the bedside decision is shown but cannot be made, no way to the operating room is offered, and 'go without a plan' is", go is None and len(decs) == 3 and all(x["disabled"] for x in decs) and "skip" in ms, f"{ms} {[(x['dec'], x['disabled']) for x in decs]}")
                else:
                    ok(f"{L}: 'Take to the operating room' is there and held back until a plan is in; 'go without a plan' is offered", go is not None and go["disabled"] and "skip" in ms, ms)
                txt = " ".join(x["text"] for x in pan["offer"])
                ok(f"{L}: the bay says what will run" + ("" if o["asBooked"] else ", what is booked, and what is not run"), ("What will run: " in txt) if o["asBooked"] else ("plainer than what is booked" in txt and "Not run here: " in txt and q["an"] in txt), txt[:300])
            else:
                ok(f"{L}: the three bedside decisions are offered and no case is offered before deciding", sorted(endo) == ["convert", "postpone", "sedation"] and "go" not in ms, f"{ms} {endo}")
            # ---- the workstation, with the plan already in and the session at its last step
            made = pg.evaluate("""async (id) => { const m = await import('/ui/carePlanSheet.js'), c = await import('/ui/studentChannel.js'); const now = new Date().toISOString();
                const cs = await (await import('/core/contentSet.js')).contentSet();      // the patients of whichever content set this server serves
                const get = (p) => fetch(p).then((r) => (r.ok ? r.json() : null)).catch(() => null), [pt, key] = await Promise.all([get('/' + cs.patients + '/' + id + '.json'), cs.id === 'legacy' ? get('/' + cs.keys + '/' + id + '.json') : null]);      // the pilot set's keys are not files; the plan is graded without one here
                const values = { asa: '2', decision: 'proceed', technique: 'GA with ETT', airwayPlanA: 'check entry', prob1_problem: 'check entry', prob1_implication: 'check entry', prob1_plan: 'check entry', prob2_problem: 'check entry', prob2_implication: 'check entry', prob2_plan: 'check entry', prob3_problem: 'check entry', prob3_implication: 'check entry', prob3_plan: 'check entry' };
                const grade = m.gradeCarePlan(values, key, pt);      // the workstation's own grader, so the stored record is one the workstation itself could have written
                m.saveStoredPlan(localStorage, id, { values, savedAt: now, submittedAt: now, grade, verdict: m.offlinePlanVerdict(grade, { meanness: 1 }), verdictSource: 'ai' });
                c.writeStudentSession(localStorage, { patientId: id, step: 'or', reviewed: { allergies: true, meds: true, labs: true, history: true, logistics: true, notes: true }, questions: 3, autoInterview: false, updatedAt: Date.now() }); return grade.completeness; }""", pid)
            ok(f"{L}: a care plan with the required items counts as complete for this patient", made == [], made)
            pg.evaluate("__ov.periop.open.bay1()"); pg.wait_for_timeout(200); pg.click('#wPlace [data-m="desk"]')
            try:
                pg.wait_for_function("""(id) => { const d = document.getElementById('deskFrame').contentDocument, s = d && d.querySelector('[data-step]:not([hidden])'); return !!s && s.dataset.step !== 'patient' && d.getElementById('student-patient-title').textContent !== 'Choose your patient'; }""", arg=pid, timeout=25000)
            except Exception: pass
            pg.wait_for_timeout(1300); d = pg.evaluate(DESK) or {}
            vt = (d.get("visibleText") or "")
            ok(f"{L}: the workstation stops at the grade; step 6 and INTO THE OR are not shown", d.get("step") == "grade" and not d.get("orTabVisible") and not d.get("nextVisible"), json.dumps({k: d.get(k) for k in ("step", "orTabVisible", "nextVisible", "nextLabel", "title")}))
            ok(f"{L}: nothing on the workstation mentions waiting for an instructor console", "instructor console" not in vt.lower() and "INTO THE OR" not in vt, vt[:200])
            ok(f"{L}: the workstation says this is the last step and points at the bar above", "last step here" in (d.get("gate") or ""), d.get("gate"))
            bar = d.get("bar") or ""
            ok(f"{L}: the bar over the workstation says what can be run, and offers the operating room only for a case", d.get("goVisible") == (kind == "case") and (("chart and plan only" in bar) if kind == "plan-only" else ("decide at the bedside" in bar) if kind == "decision" else "submitted" in bar.lower()), f"{bar!r} go {d.get('goVisible')}")
            if i < 3 or kind == "decision": pg.screenshot(path=f"{OUT}/bays-{pid}-workstation.png")
            moved = None
            if kind == "case":
                pg.click("#deskGo")
                try:
                    if SET == "pilot-original":      # the bar leads to the bedside: record a decision with reasons, then the way to the operating room is offered
                        pg.wait_for_selector("#wPlace [data-dec]:not([disabled])", timeout=15000); pg.fill("#wPlace [data-reasons]", "Checked by tools/bays_check.py: proceeding as planned."); pg.click('#wPlace [data-dec="proceed"]'); pg.wait_for_selector("#wPlace [data-decision]", timeout=10000)
                        ok(f"{L}: with the plan in, a decision with reasons is recorded at the bedside and only then is the operating room offered", pg.query_selector('#wPlace [data-m="go"]') is not None)
                        pg.click('#wPlace [data-m="go"]')
                    pg.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); pg.wait_for_timeout(500)
                    hud = pg.evaluate("(() => { const H = document.getElementById('caseHud'); return { list: !!H.querySelector('[data-start=list]'), memory: !!H.querySelector('[data-start=memory]'), back: !!H.querySelector('[data-back]'), room: __ov.world.room, text: H.innerText.slice(0, 160) }; })()")
                    ok(f"{L}: in the operating room the brief offers the step list, from memory, and a way back", hud["list"] and hud["memory"] and hud["back"] and hud["room"] == "or", json.dumps(hud))
                    pg.click("#caseHud [data-back]"); pg.wait_for_function("!__ov.periop.case && !document.getElementById('wipe').className", timeout=30000); pg.wait_for_timeout(400)
                    moved = pg.evaluate("(id) => __ov.periop.bays.includes(id)", pid); ok(f"{L}: 'send the patient back to holding' returns them to a bay, nothing recorded", moved and not pg.evaluate("(id) => !!(__ov.state.game.or.cases[id])", pid))
                    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
                except Exception as e:
                    ok(f"{L}: 'Take to the operating room' reaches the brief", False, str(e)[:200])
            else:
                pg.click("#deskBack"); pg.wait_for_timeout(400)
                if kind == "decision":
                    for choice in ("sedation", "postpone", "convert"):
                        pg.evaluate("__ov.periop.open.bay1()"); pg.wait_for_timeout(200); pg.click(f'#wPlace [data-endo="{choice}"]'); pg.wait_for_timeout(900); pan2 = pg.evaluate(PANEL); m2 = [x["m"] for x in pan2["buttons"] if x["m"]]
                        ok(f"{L}: decision '{choice}' is recorded and the panel has a way back" + (" and offers the endoscopy suite" if choice == "convert" else " and offers no case"), "back" in m2 and (("endo-run" in m2) == (choice == "convert")) and "Recorded" in pan2["text"], f"{m2} {pan2['text'][:160]}")
                    pg.click('#wPlace [data-m="endo-run"]')
                    try:
                        pg.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); pg.wait_for_timeout(500)
                        ok(f"{L}: the conversion reaches a brief in the endoscopy suite with a way back", pg.evaluate("__ov.world.room === 'endo' && !!document.querySelector('#caseHud [data-back]')"))
                        pg.click("#caseHud [data-back]"); pg.wait_for_function("!__ov.periop.case && !document.getElementById('wipe').className", timeout=30000)
                    except Exception as e: ok(f"{L}: the conversion reaches a brief", False, str(e)[:200])
                pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
            # leave the bays as they were for the next patient: bay 1 is reused, the others emptied of this one
            pg.evaluate("(id) => Promise.all(__ov.periop.bays.map((q, n) => (q === id && n > 0 ? __ov.periop.setBay(n + 1, null) : null)))", pid)
            fails = [r["check"] for r in R if not r["pass"] and r["check"].startswith(pid + " ")]
            rows.append((pid, q["room"], q["an"], kind, o["tag"], "; ".join(o["notRun"]), "FAIL: " + " / ".join(f.split(": ", 1)[1] for f in fails) if fails else "ok")); print(f"{'ok  ' if not fails else 'FAIL'} {pid} {kind:9} {o['tag']:26} {round(time.time() - t0, 1)} s", flush=True)
        ok(f"the answers add up for the '{SET}' set: {WANT[1]}", counts == WANT[1], counts)
        errs = [l for l in pg.log if l[0] in ("error", "pageerror")]; bad = sorted({(s, m, u.split("127.0.0.1:" + PORT)[-1]) for s, m, u in pg.net if isinstance(s, int) and s >= 400})
        if SET == "pilot-original":      # by design the pilot server answers 403 for a key that has not been released (core/pilotKey.js), and the browser logs that
            bad = [q for q in bad if not (q[0] == 403 and q[2].startswith("/api/pilot/key"))]; errs = [l for l in errs if "status of 403" not in l[1]]
        ok("no console errors and no failed requests across the whole schedule", not errs and not bad, f"{errs[:4]} {bad[:6]}")
        ctx.close(); b.close()
    with open(f"{OUT}/bays.md", "w") as f:
        f.write("| Patient | Room | Booked | Offered | Tag | Not run in the room | Check |\n|---|---|---|---|---|---|---|\n"); [f.write("| " + " | ".join(str(c).replace("|", "/") for c in r) + " |\n") for r in rows]
    n = sum(1 for r in R if r["pass"]); json.dump({"passed": n, "total": len(R), "results": R}, open(f"{OUT}/bays-results.json", "w"), indent=1)
    print(f"\n{n} of {len(R)} checks pass over {len(rows)} patients"); sys.exit(0 if n == len(R) else 1)


if __name__ == "__main__":
    main()
