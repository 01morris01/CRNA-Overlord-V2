"""pilot_content_path_check.py: the student path on the PILOT content set, in a browser, with a network-level proof that no
legacy content was requested.

     node tools/pilot_export.mjs SITE_DIR
     OVERLORD_ROOT=SITE_DIR OVERLORD_PORT=8231 OVERLORD_DATA=/some/empty/dir node server/overlord-server.mjs
     uv run --with playwright --with numpy --with scipy python3 tools/pilot_content_path_check.py OUT_DIR tools/test-account.example.json 8231

Pre-op bay -> chart -> interview -> care plan -> operating-room case (standard induction, emergence) -> debrief, with the
page's own controls (the walker, sign-in and case-panel helpers are tools/pilot_journey_check.py's). Every request the
browser makes, from the page and from every frame inside it, is recorded. The run fails if any request path matches a
legacy content pattern (tools/pilot_paths.mjs), or is on the private list when this machine has it, or if any of the
app's own files answers 404. It also checks that what is on screen says the content is AI-drafted and not faculty-reviewed.
It checks what happens and what is requested; it does not check clinical content or how anything looks."""
import sys, os, json, re, time, subprocess
from urllib.parse import urlparse, unquote
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from pilot_journey_check import Walker, open_page, sign_in, Case, api, HUD
from walk_common import STATE

def patterns():
    js = "import('./tools/pilot_paths.mjs').then(m => { const l = m.privateDenyList(); console.log(JSON.stringify({ re: m.LEGACY_PATTERNS.map(r => r.source), pending: Object.keys(m.PENDING), priv: l ? l.paths : null })); })"
    return json.loads(subprocess.run(["node", "-e", js], cwd=os.path.dirname(HERE), capture_output=True, text=True, check=True).stdout)

def main():
    from playwright.sync_api import sync_playwright
    OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8231"; PID = sys.argv[4] if len(sys.argv) > 4 else "p62"
    ORIGIN = f"http://127.0.0.1:{PORT}"; B = ORIGIN + "/world/"; os.makedirs(OUT, exist_ok=True); R = []; NOTES = []
    def ok(name, cond, detail=""):
        R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:500]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:320] if detail else ""), flush=True); return bool(cond)
    def note(t): NOTES.append(t); print("NOTE " + t, flush=True)
    P = patterns(); LEG = [re.compile(s) for s in P["re"]]
    is_pending = lambda p: any(p.startswith(k) if k.endswith("/") else p == k for k in P["pending"])
    on_priv = lambda p: bool(P["priv"]) and any(p.startswith(d) if d.endswith("/") else p == d for d in P["priv"])
    code, health = api(ORIGIN, "/api/sync/health")
    if not ok("the server keeps accounts and saves", code == 200 and health.get("sync") is True, json.dumps(health)): sys.exit(2)
    code, cfg = api(ORIGIN, "/data/world/pilot.json")
    if not ok("the build being served is set to the pilot content set", code == 200 and cfg.get("contentSet") == "pilot-original", json.dumps(cfg)[:120]): sys.exit(2)
    with sync_playwright() as p:
        b, ctx, A = open_page(p, B, OUT, video=True); REQ = []; RESP = []
        # the care plan's storage key carries the signed-in user (core/userScope.js); the page is asked for it the way the app builds it
        ctx.add_init_script("window.PLAN_KEY = (id) => { let u = null; try { u = JSON.parse(localStorage.getItem('hemodynamic_overlord_session')).userId; } catch (e) {} return 'overlord.careplan.v1.' + (u ? 'u.' + encodeURIComponent(String(u)).replace(/\\./g, '%2E') + '.' : '') + id; };")
        ctx.on("request", lambda r: REQ.append(r.url)); ctx.on("response", lambda r: RESP.append((r.status, r.url)))
        shot = lambda n: A.screenshot(path=f"{OUT}/{n}.png")
        secs, err = sign_in(A, B, ACC, create=True, name="Pilot")
        if secs is None: secs, err = sign_in(A, B, ACC, create=False)
        if not ok("sign in and walk in", secs is not None, err): sys.exit(1)
        A.wait_for_function("__ov.exhibits && __ov.exhibits.hasClinical && __ov.periop", timeout=120000); A.evaluate("__ov.periop.ready"); A.wait_for_timeout(1500)
        sched = A.evaluate("Object.values(__ov.periop.byId).map(p => ({ id: p.id, label: p.label, an: p.anesthesia }))"); bays = A.evaluate("__ov.periop.bays.slice()"); by = {q["id"]: q for q in sched}
        ok("the schedule in the building is the 16 pilot patients", len(sched) == 16 and all(re.match(r"^p(6[1-9]|7[0-6])$", q["id"]) for q in sched), f"{len(sched)} patients, bays {bays}")
        ok("the four bays start with pilot patients", len(bays) == 4 and all(x in by for x in bays) and PID in bays, str(bays))
        fig = A.evaluate("(id) => { const r = __ov.periop.people[id]; return r ? { file: r.file, standInFor: r.standInFor || null } : null; }", PID)
        ok("the patient has a body, and it is recorded as a stand-in", bool(fig and fig["file"] and fig["standInFor"]), json.dumps(fig))
        n = bays.index(PID) + 1; W = Walker(A, A.evaluate("__ov.world.level.bounds")); okw, prompt, s1 = W.to_station(f"bay{n}"); here = W.st()
        ok(f"walk to bay {n} of pre-op holding", okw and here["room"] == "preop", f"{s1} s, prompt {prompt!r}, snags {W.snags}")
        A.keyboard.press("KeyE"); A.wait_for_function("!document.getElementById('wPlace').hidden", timeout=8000); A.wait_for_timeout(1300); txt = A.inner_text("#wPlace"); who = by[PID]["label"]
        ok("E opens the bay and names the pilot patient", who.lower() in txt.lower(), txt.replace("\n", " ")[:220]); shot("01-bay")
        ok("the bay says what the case is scored against: a practice checklist, AI-drafted", "program" not in txt.lower(), txt.replace("\n", " ")[-260:])
        # ---- the chart
        A.click('#wPlace [data-m="desk"]'); A.wait_for_function("!document.getElementById('desk').hidden", timeout=8000); F = A.frame_locator("#deskFrame"); F.locator("#student-patient-title").wait_for(timeout=20000)
        A.wait_for_function("(n) => { const d = document.getElementById('deskFrame').contentDocument; return d && d.getElementById('student-patient-title') && d.getElementById('student-patient-title').textContent.toLowerCase().includes(n); }", arg=who.lower(), timeout=20000); A.wait_for_timeout(1500)
        chart = next((f for f in A.frames if "/pilot/chart.html" in f.url), None)
        ok("the chart in the workstation is the pilot chart page for this patient", bool(chart) and f"patient={PID}" in chart.url, chart.url if chart else [f.url for f in A.frames])
        if chart:
            chart.wait_for_selector("#chart[data-patient]", timeout=15000); ct = chart.inner_text("body"); name = A.evaluate("(id) => __ov.periop.byId[id].name", PID)
            ok("the chart shows the patient, nine sections and that it is a fictional, AI-drafted draft", name in ct and chart.locator("section").count() == 9 and "Fictional patient" in ct and "draft for faculty review" in ct, ct[:160].replace("\n", " "))
            ok("the chart has labs, home medications, an airway examination and notes filled in", chart.locator("#labs table.labs tbody tr").count() > 8 and chart.locator("#meds table tbody tr").count() > 0 and "Mallampati" in ct and chart.locator("#notes article").count() >= 2)
        shot("02-chart")
        boxes = F.locator("[data-review]")
        for i in range(boxes.count()): boxes.nth(i).check()
        F.locator("#student-next").click(); A.wait_for_timeout(700)
        for i, q in enumerate(["When did you last eat or drink anything?", "Do you have any allergies to medications?", "What medicines do you take, and did you take them today?"]):
            F.locator("#patient-interview-input").fill(q); F.locator("#patient-interview-send").click()
            try: A.wait_for_function("(n) => document.getElementById('deskFrame').contentDocument.getElementById('student-interview-count').textContent.trim().startsWith(String(n))", arg=i + 1, timeout=25000)
            except Exception: pass
            A.wait_for_timeout(600)
        tr = F.locator("#patient-interview-transcript").inner_text(); cnt = F.locator("#student-interview-count").inner_text(); shot("03-interview")
        facts = A.evaluate("(id) => fetch('/data/pilot-original/patients/' + id + '.json').then(r => r.json()).then(c => ({ meds: c.home_meds.map(r => r[0].split(' ')[0].toLowerCase()), allergies: c.allergies.map(r => r[0].toLowerCase()) }))", PID)
        ok("three interview questions are answered from this patient's own chart", cnt.strip().startswith("3") and any(m in tr.lower() for m in facts["meds"]), cnt + " | " + tr.replace("\n", " ")[-300:])
        F.locator("#student-next").click(); A.wait_for_timeout(900)
        KIND = "(n) => { const d = document.getElementById('deskFrame').contentDocument, e = d.querySelector('[name=\"' + n + '\"]'); return e ? { tag: e.tagName, opts: e.tagName === 'SELECT' ? [...e.options].map(o => o.value) : null, page: e.closest('[data-cp-page]') && e.closest('[data-cp-page]').dataset.cpPage } : null; }"
        def fill(name, value):
            k = A.evaluate(KIND, name)
            if not k: return False
            F.locator(f'[data-cp-tab="{k["page"]}"]').click(); A.wait_for_timeout(120); e = F.locator(f'[name="{name}"]').first
            if k["tag"] == "SELECT": e.select_option(value if value in k["opts"] else next(o for o in k["opts"] if o))
            else: e.fill(value)
            return True
        fill("asa", "2"); fill("decision", "proceed"); fill("technique", "General anesthesia with an endotracheal tube"); fill("airwayPlanA", "Direct laryngoscopy, 8.0 cuffed tube; beard may make the mask seal harder")
        for i, (pr, im, pl) in enumerate([("Hypertension, blood pressure raised this morning", "Swings in blood pressure at induction", "Titrate induction, vasopressor ready"), ("Took lisinopril this morning", "Hypotension after induction", "Phenylephrine drawn up"), ("Laparoscopy", "Raised airway pressure and CO2 absorption", "Controlled ventilation, follow end-tidal CO2")], 1):
            fill(f"prob{i}_problem", pr); fill(f"prob{i}_implication", im); fill(f"prob{i}_plan", pl)
        F.locator("#student-next").click()
        try: A.wait_for_function("(id) => { const r = JSON.parse(localStorage.getItem(PLAN_KEY(id)) || 'null'); return r && r.submittedAt; }", arg=PID, timeout=30000); sub = True
        except Exception: sub = False
        A.wait_for_timeout(1500); grade = A.evaluate("(id) => { const r = JSON.parse(localStorage.getItem(PLAN_KEY(id)) || 'null'); return r && r.grade && { percent: r.grade.percent, flags: r.grade.redFlags.length, items: r.grade.planItems.length, decision: r.grade.decision }; }", PID); shot("04-plan")
        ok("the care plan is submitted and graded against the pilot draft answer key", sub and grade and grade["flags"] >= 3 and grade["items"] >= 5, json.dumps(grade)[:300])
        sheet = A.evaluate("document.getElementById('deskFrame').contentDocument.body.innerText"); ok("the graded sheet says its key is a draft for faculty review", "draft for faculty review" in sheet.lower(), "")
        # ---- the operating room
        # ---- the decision at the bedside (world/js/decision.js): proceed / postpone / consult, with reasons, then the draft key beside it
        bar = A.inner_text("#deskGo") if A.is_visible("#deskGo") else ""; A.click("#deskGo") if bar else A.click("#deskBack"); A.wait_for_timeout(1200)
        if not A.is_visible("#wPlace [data-dec]"): A.keyboard.press("KeyE"); A.wait_for_timeout(1200)
        bed = A.inner_text("#wPlace"); decs = A.eval_on_selector_all("#wPlace [data-dec]", "els => els.map(e => [e.dataset.dec, e.disabled])")
        ok("with the plan in, the bedside asks for a decision (proceed, postpone, consult) and reasons, and offers no way to the operating room before one is recorded", "bedside" in bar.lower() and decs == [["proceed", False], ["postpone", False], ["consult", False]] and A.query_selector('#wPlace [data-m="go"]') is None and "draft answer key is shown only after you decide" in bed, f"{bar!r} {decs}")
        A.click('#wPlace [data-dec="proceed"]'); A.wait_for_timeout(700); ok("a decision without reasons is not recorded", A.query_selector("#wPlace [data-decision]") is None and not A.evaluate("(id) => ((__ov.state.game.or.decisions || {})[id] || []).length", PID))
        A.fill("#wPlace [data-reasons]", "Blood pressure is raised but he has no symptoms; he took his lisinopril, so I will have a vasopressor ready and proceed."); A.click('#wPlace [data-dec="proceed"]'); A.wait_for_selector("#wPlace [data-decision]", timeout=8000); cmp = A.inner_text("#wPlace"); rel = A.get_attribute("#wPlace [data-decision]", "data-relation"); shot("04b-decision")
        ok("after deciding, the draft key is set beside the decision as a comparison, not a mark, with the game rule for counting the case", rel == "same" and "Your decision and the draft key point the same way" in cmp and "no faculty member has reviewed" in cmp and "counts toward the practice-exam requirement whatever you decided" in cmp and "matched against your reasons by words only" in cmp and not re.search(r"\b(incorrect|wrong|well done|good choice)\b", cmp.lower()), cmp.replace("\n", " ")[:260])
        A.click('#wPlace [data-m="go"]')
        A.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); A.wait_for_timeout(1500); brief = A.inner_text(HUD); shot("05-or-brief")
        st = A.evaluate("({ room: __ov.world.room, kind: __ov.periop.case.kind, rubric: __ov.periop.case.rubric.id, em: __ov.periop.case.emergenceRubric.id, unplanned: __ov.periop.run.unplanned })")
        ok("the case is in the operating room against the pilot checklists, as a planned case", st["room"] == "or" and st["rubric"] == "pilot-standard-iv-induction" and st["em"] == "pilot-emergence-extubation" and not st["unplanned"], json.dumps(st))
        ok("the brief says the checklist is a draft and not faculty-reviewed", "not faculty-reviewed" in brief.lower(), brief.replace("\n", " ")[:200])
        C = Case(A); A.click(f'{HUD} [data-start="list"]'); A.wait_for_timeout(1200)
        C.act("ppe", "timeout", "spo2", "nibp", "ecg", "baseline", "machine", "suction", "airwaykit", "iv"); C.draw("Propofol", 2, "mg/kg"); C.draw("Rocuronium", 0.6, "mg/kg")
        A.click(f'{HUD} [data-speed="8"]'); C.act("sniff", "preox"); g1 = C.until("(() => { const s = __ov.periop.case.runner.snapshot(); return s.eto2 > 90 && s.t > 185; })()", 120); C.act("eto2")
        C.give("Propofol"); g2 = C.until("__ov.periop.case.runner.snapshot().status >= 2", 90); C.act("lash", "mask"); C.give("Rocuronium"); ga = C.until("(() => { const s = __ov.periop.case.runner.snapshot(); return s.status >= 2 && (!s.spont || s.spontaneousMV < 0.5); })()", 90); C.act("apnea", "eyes")
        g3 = C.until("(() => { const s = __ov.periop.case.runner.snapshot(); return s.tof === 0 || s.tofRatio === 0; })()", 120); C.act("tof", "open", "blade"); A.wait_for_timeout(700)
        C.act("view"); gb = C.until("(() => { const q = __ov.periop.kits.find(q => q.name === 'orTube').state(); return q.scope.inMouth && q.scope.lift > 0.98 && !q.assisted.length; })()", 40); C.act("tube"); gt = C.until("(() => { const q = __ov.periop.kits.find(q => q.name === 'orTube').state(); return q.tube.state === 'tracheal' && !q.assisted.length; })()", 40); C.act("stylet", "cuff", "circuit"); g4 = gb and gt and C.until("__ov.periop.case.runner.snapshot().airwayDevice === 'intubated'", 90); C.act("bladeout")      # the room's laryngoscopy is by hand now (js/or_tube.js): the list's steps make the same movements for you; the engine is given the tube once it is tracheal in the airway model, cuff up, circuit on
        C.vent(mode=1, tv=550, rr=12, peep=5, o2=1, air=1); A.fill(f"{HUD} [name=dial]", "2"); A.click(f"{HUD} form[data-f=agent] button.on"); A.wait_for_timeout(300)
        g5 = C.until("(() => { const s = __ov.periop.case.runner.snapshot(); return s.capnogramPresent && s.etco2 > 20 && s.ventMode === 1; })()", 90); C.act("etco2", "chest", "breath", "epigastric", "secure", "reassess2"); shot("06-intubated")
        C.tab("rubric"); A.wait_for_timeout(300); rb0 = A.inner_text(HUD); A.click(f"{HUD} [data-seerubric]") if A.query_selector(f"{HUD} [data-seerubric]") else None; A.wait_for_timeout(400); rb = A.inner_text(HUD); shot("07-checklist-tab")
        ok("the checklist tab shows the pilot criteria in their own words", "Confirm tracheal placement with a continuous end-tidal carbon dioxide waveform" in rb, rb.replace("\n", " ")[:160])
        C.act("ready"); A.wait_for_timeout(500)
        ind = A.evaluate("(() => { const sh = __ov.periop.case.sheet('induction'); return { id: sh.id, n: sh.items.length, final: sh.final, percent: sh.percent, pass: sh.pass, notFull: sh.items.filter(q => q.points !== 2).map(q => [q.id, q.points, q.missing]) }; })()")
        ok("induction closes against the 20-item pilot checklist, every item performed", g1 and g2 and ga and g3 and g4 and g5 and ind["final"] and ind["n"] == 20 and ind["percent"] == 100 and ind["pass"], json.dumps(ind))
        C.act("closing"); C.tab("machine"); A.click(f"{HUD} [data-agentoff]"); C.vent(o2=10, air=0); C.act("tof"); C.draw("Sugammadex", 4, "mg/kg"); C.give("Sugammadex")
        e1 = C.until("__ov.periop.case.runner.snapshot().tofRatio >= 0.9", 150); C.act("tof"); C.vent(mode=0)
        e2 = C.until("(() => { const s = __ov.periop.case.runner.snapshot(); return s.spont && s.spontaneousRR >= 8 && s.spontaneousTV >= 5 * __ov.periop.case.weightKg && s.spontaneousMV >= 4; })()", 300); C.act("spont", "untape", "suctionop", "reassess3")
        e3 = C.until("__ov.periop.case.runner.snapshot().status === 0", 300); C.act("commands", "cuffdown", "extubate"); A.wait_for_timeout(600); C.act("o2device", "obstruction", "stable"); C.act("handover")
        A.wait_for_function("!document.getElementById('wPlace').hidden && document.getElementById('wPlace').innerText.toLowerCase().includes('debrief')", timeout=20000); A.wait_for_timeout(900); deb = A.inner_text("#wPlace"); shot("08-debrief"); open(f"{OUT}/debrief.txt", "w").write(deb)
        em = A.evaluate("(() => { const sh = __ov.periop.case.sheet('emergence'); return { id: sh.id, n: sh.items.length, percent: sh.percent, pass: sh.pass, notFull: sh.items.filter(q => q.points !== 2).map(q => [q.id, q.points, q.missing]) }; })()"); last = A.evaluate("__ov.periop.last")
        ok("emergence, extubation and handover end in a debrief; the 11-item pilot emergence checklist is complete", e1 and e2 and e3 and em["n"] == 11 and em["percent"] == 100 and em["pass"] and last and last["ended"] == "handover", json.dumps(em) + " " + json.dumps(last)[:160])
        ok("the debrief names both pilot checklists and says the content is AI-drafted, awaiting faculty review", deb.lower().count("practice checklist (ai-drafted, awaiting faculty review)") >= 2 and "standard intravenous induction" in deb.lower() and "emergence and awake extubation" in deb.lower() and "program's rubric" not in deb.lower(), deb.replace("\n", " ")[:220])
        dblock = A.evaluate("(() => { const d = document.querySelector('#wPlace [data-decision]'); return d ? { kind: d.dataset.decision, relation: d.dataset.relation, text: d.innerText } : null; })()")
        ok("the debrief repeats the decision, the reasons and the draft key's recommendation, and the case record keeps them", bool(dblock) and dblock["kind"] == "proceed" and dblock["relation"] == "same" and "vasopressor ready" in dblock["text"] and last.get("decision", {}).get("relation") == "same" and last["decision"]["keyDirection"] == "proceed", json.dumps(last.get("decision"))[:200])
        # ---- a patient whose draft key says not today (p69): postpone, consult, then proceed and stop the case early
        A.click('#wPlace [data-m="leave"]'); A.wait_for_timeout(3500); D = "p69"
        A.evaluate("(id) => localStorage.setItem(PLAN_KEY(id), JSON.stringify({ values: { decision: 'delay' }, submittedAt: Date.now(), grade: { percent: 0 } }))", D)      # test setup: a submitted plan for the second patient, so the walk through the workstation is not repeated
        okw, prompt, s2 = W.to_station("bay1"); A.keyboard.press("KeyE"); A.wait_for_function("!document.getElementById('wPlace').hidden", timeout=8000); A.wait_for_timeout(900)
        A.click('#wPlace [data-m="call"]'); A.wait_for_selector(f'#wPlace [data-p="{D}"]', timeout=8000); A.click(f'#wPlace [data-p="{D}"]'); A.wait_for_timeout(1500)
        if not A.is_visible("#wPlace [data-dec]"): A.keyboard.press("KeyE"); A.wait_for_timeout(1200)
        def decide(kind, why):
            A.fill("#wPlace [data-reasons]", why); A.click(f'#wPlace [data-dec="{kind}"]'); A.wait_for_selector("#wPlace [data-decision]", timeout=8000); A.wait_for_timeout(300)
            return {"relation": A.get_attribute("#wPlace [data-decision]", "data-relation"), "key": A.get_attribute("#wPlace [data-decision]", "data-key"), "go": A.query_selector('#wPlace [data-m="go"]') is not None, "nocase": A.query_selector("#wPlace [data-nocase]") is not None, "text": A.inner_text("#wPlace")}
        r1 = decide("postpone", "Potassium is 6.1 with peaked T waves on the ECG; this is elective, so correct the potassium first."); shot("09-postpone")
        ok(f"walk back to pre-op holding and bring {D} to a bay; postponing is recorded, starts no case, and points the same way as the draft key", okw and r1["relation"] == "same" and r1["key"] == "postpone" and r1["nocase"] and not r1["go"] and "No case today" in r1["text"] and "named in your reasons" in r1["text"], r1["text"].replace("\n", " ")[:200])
        A.click('#wPlace [data-m="back"]'); A.wait_for_timeout(600); r2 = decide("consult", "I would ask nephrology whether the potassium can be corrected today and what level they accept.")
        ok("a consult is recorded as not simulated, starts no case, and the comparison says a consult needs faculty judgement", r2["relation"] == "consult" and r2["nocase"] and not r2["go"] and "are not simulated" in r2["text"] and "needs faculty judgement" in r2["text"])
        A.click('#wPlace [data-m="back"]'); A.wait_for_timeout(600); r3 = decide("proceed", "The surgeon wants to go ahead today and the patient is fasted and feels well."); shot("10-proceed-against-key")
        ok("proceeding where the key says not today is allowed, and is described as a difference, not an error", r3["relation"] == "different" and r3["go"] and "point different ways" in r3["text"] and not re.search(r"\b(incorrect|wrong|mistake|unsafe)\b", r3["text"].lower()))
        hist = A.evaluate("(id) => (__ov.state.game.or.decisions[id] || []).map(d => d.kind)", D); ok("every decision is kept, in order", hist == ["pilot-postpone", "pilot-consult", "pilot-proceed"], str(hist))
        A.click('#wPlace [data-m="go"]'); A.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); A.wait_for_timeout(1200)
        A.click(f'{HUD} [data-start="list"]'); A.wait_for_timeout(900); C.act("ppe", "timeout"); A.click(f"{HUD} [data-end]"); A.wait_for_function("!document.getElementById('wPlace').hidden && document.getElementById('wPlace').innerText.toLowerCase().includes('debrief')", timeout=20000); A.wait_for_timeout(700)
        d2 = A.inner_text("#wPlace"); against = A.query_selector("#wPlace [data-ran-against-key]") is not None; last2 = A.evaluate("__ov.periop.last"); shot("11-debrief-against-key"); open(f"{OUT}/debrief-against-key.txt", "w").write(d2)
        ok("the debrief of that case says what the key recommended and why, that the case was run all the same, and that an uneventful case proves nothing about it", against and "Case stopped" in d2 and "says nothing about whether proceeding was safe" in d2 and "potassium" in d2.lower() and last2["decision"]["relation"] == "different" and last2["decision"]["keyDirection"] == "postpone" and last2["ended"] == "stopped early", json.dumps(last2.get("decision"))[:200])
        # ---- the lessons speak in this build: the recordings are there, their words are the captions, and one plays
        A.click('#wPlace [data-m="leave"]'); A.wait_for_timeout(2500)
        nar = A.evaluate("""(async () => { const V = await import('/world/js/voice.js'), P = await import('/world/data/plexus.js'), R = await import('/world/data/regional.js'); const info = await V.loadVoice(); const caps = [...P.FILM.cues.map(c => c.say), ...R.NARRATION.map(n => n.say)];
          const files = await Promise.all(info.clips.map(c => fetch('/assets/audio/narration/' + c.file).then(r => [r.status, r.headers.get('content-type') || '', +(r.headers.get('content-length') || 0)])));
          const used = V.say(P.FILM.cues[0].say); await new Promise(r => setTimeout(r, 1800)); const speaking = V.speaking(); V.stop();
          return { clips: info.clips.length, voice: V.voiceName(), captions: caps.length, allRecorded: caps.every(t => V.recorded(t)), wordsAreCaptions: info.clips.every(c => caps.includes(c.text)), files, used, speaking }; })()""")
        ok("the lessons speak: 15 recordings are served, every caption has its recording with the same words, and a film line plays as audio", nar["clips"] == 15 and nar["allRecorded"] and nar["wordsAreCaptions"] and all(f[0] == 200 and "audio" in f[1] for f in nar["files"]) and nar["used"] and nar["speaking"], json.dumps({k: v for k, v in nar.items() if k != "files"}))
        A.wait_for_timeout(1500)
        # ---- the network record
        paths = sorted({unquote(urlparse(u).path).lstrip("/") for u in REQ if u.startswith(ORIGIN)}); ext = sorted({urlparse(u).netloc for u in REQ if not u.startswith(ORIGIN) and urlparse(u).scheme in ("http", "https")})
        json.dump({"requests": len(REQ), "paths": paths, "otherHosts": ext}, open(f"{OUT}/network.json", "w"), indent=1)
        legacy = [q for q in paths if any(r.search(q) for r in LEG)]; priv = [q for q in paths if on_priv(q) and not is_pending(q)]; pend = [q for q in paths if is_pending(q)]
        ok(f"of {len(REQ)} requests ({len(paths)} distinct paths on this server), none matches a legacy content pattern ({len(LEG)} patterns)", not legacy, ", ".join(legacy[:10]))
        ok(f"none is on the private list ({len(P['priv'])} entries)" if P["priv"] else "private list not on this machine: SKIPPED (committed patterns only)", not priv, ", ".join(priv[:10]))
        print("     pending items requested (allowed, named): " + (", ".join(pend) or "none"), flush=True)
        ok("the pilot set was what was loaded: its schedule, this patient's chart, both checklists, the scenario, the room map", all(q in paths for q in ["data/pilot-original/index.json", f"data/pilot-original/patients/{PID}.json", "data/pilot-original/checklists/pilot-standard-iv-induction.json", "data/pilot-original/checklists/pilot-emergence-extubation.json", "data/pilot-original/scenarios/pilot_standard_induction_001.json", "data/pilot-original/checklists/room-map.json", "pilot/chart.html", "data/world/pilot.json"]))
        keyfiles = sorted({(s, unquote(urlparse(u).path)) for s, u in RESP if "/answer-keys/" in u}); keyapi = [(s, urlparse(u).query) for s, u in RESP if "/api/pilot/key" in u]; planapi = [s for s, u in RESP if "/api/pilot/plan" in u]
        first = {}; [first.setdefault(q, s) for s, q in keyapi]
        ok("answer keys were never served as files: each came from the server's key route, refused (403) before the plan or decision was on record and given (200) after", all(s in (403, 404) for s, _ in keyfiles) and first.get(f"patient={PID}") == 403 and (200, f"patient={PID}") in keyapi and (200, "patient=p69") in keyapi and len(planapi) >= 4 and all(s == 200 for s in planapi), f"files {keyfiles}; key route {keyapi[:8]}; plan route {planapi}")
        missing = sorted({(s, unquote(urlparse(u).path)) for s, u in RESP if u.startswith(ORIGIN) and s in (404, 403, 500)}); app404 = [m for m in missing if not m[1].startswith("/api/") and not is_pending(m[1].lstrip("/")) and "/answer-keys/" not in m[1]]; pend404 = [m for m in missing if is_pending(m[1].lstrip("/"))]; api404 = [m for m in missing if m[1].startswith("/api/") and not m[1].startswith("/api/pilot/")]
        ok("no file the app asked for was missing from the export", not app404, json.dumps(app404)[:400])
        if pend404: note(f"Pending items left out of this export were asked for and answered 404 (the page carries on without them): {pend404}")
        if api404: note(f"Server routes the page called that this server does not have (the page falls back to its built-in behavior): {api404}")
        if ext: note(f"Requests left this server for: {ext}")
        errs = [e for e in A.log if e[0] in ("pageerror", "error") and "/api/" not in e[1] and "favicon" not in e[1]]; ok("no page error", not [e for e in errs if e[0] == "pageerror"], json.dumps(errs[:4])[:400])
        if errs: note(f"console errors: {json.dumps(errs[:6])[:500]}")
        ctx.close(); b.close()
    passed = sum(1 for r in R if r["pass"]); json.dump({"results": R, "notes": NOTES, "patient": PID}, open(f"{OUT}/pilot-content-path-results.json", "w"), indent=1)
    print(f"\n{passed} of {len(R)} pilot content path checks pass"); sys.exit(0 if passed == len(R) else 1)

if __name__ == "__main__": main()
