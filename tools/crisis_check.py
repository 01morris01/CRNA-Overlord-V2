"""crisis_check.py: the malignant hyperthermia drill played through the real page to its debrief, treated and untreated.
     uv run --with playwright python3 tools/crisis_check.py OUT_DIR tools/test-account.example.json [PORT]
   Needs the dev server:  python3 tools/dev_server.py 8211
   What it is: a functional check that a drill is offered only from its own entries (the operating room station and the menu's
   study list), that it runs on the room's real controls (buttons, the drug form, the ventilator form, the say box), that the
   room's monitor follows the engine, that the debrief is built from what was done in this run, that recorded-only actions say
   "recorded, not simulated" in the action list and the debrief of a drill AND of an ordinary case, and that attempts are kept
   in the save.
   What it is not: a judgment of the clinical content, of the model's numbers (crisis-sim/test/crisis-*.test.js hold those),
   of how anything looks, or of any real device.
   Every action is a click, a key or typing. Page internals are read to confirm results, never to act, except where a line
   says "test setup". The simulated clock runs at the panel's own 8x setting; waits are on the patient's state."""
import sys, asyncio, json, os, shutil, glob, re
from playwright.async_api import async_playwright
OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8211"; B = f"http://127.0.0.1:{PORT}/world/"; R = []
os.makedirs(OUT, exist_ok=True)
def ok(name, cond, detail=""):
    R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:300]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:220] if detail else ""), flush=True)
WORLD = "window.__ov && __ov.world && __ov.places && __ov.periop && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
SNAP = "(() => { const C = __ov.periop.case; if (!C) return null; const s = C.runner.snapshot(), st = C.runner.crisisState(); return { t: Math.round(s.t), hr: Math.round(s.hr), spo2: Math.round(s.spo2), etco2: Math.round(s.etco2), temp: +s.temp.toFixed(1), mv: +s.mv.toFixed(1), vap: s.vaporizer, o2: s.o2Flow, air: s.airFlow, rr: s.ventSetRR, dev: s.airwayDevice, arrest: s.arrest, mh: st.mh.active, sev: +st.mh.severity.toFixed(2), ana: st.anaphylaxis.active, asev: +st.anaphylaxis.severity.toFixed(2), map: Math.round(s.map), sbp: Math.round(s.sbp), ppeak: Math.round(s.ppeak), cooling: st.cooling, onset: C.drill ? C.drill.onsetAt : null, ended: !!C.ended }; })()"
PIX = """(name) => { const o = __ov.exhibits.clinical.screens[name]; if (!o || !o.material.map) return null; const c = o.material.map.image, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 4) if (i % 388 === 0) h = (h * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) >>> 0; return h; }"""
HUD = "#caseHud"; PL = "#wPlace"; ID = "malignant-hyperthermia"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"])
        ctx = await b.new_context(viewport={"width": 1280, "height": 760}, record_video_dir=OUT + "/_vid", record_video_size={"width": 1280, "height": 760}, service_workers="block")
        pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append("console: " + m.text[:240]) if m.type == "error" and "404" not in m.text and "501" not in m.text else None)
        shot = lambda n: pg.screenshot(path=f"{OUT}/{n}.jpg", quality=88, type="jpeg"); S = lambda: pg.evaluate(SNAP)
        async def until(js, seconds=120):
            try: await pg.wait_for_function(js, timeout=seconds * 1000); return True
            except Exception: return False
        async def tab(t): await pg.click(f'{HUD} [data-tab="{t}"]'); await pg.wait_for_timeout(180)
        async def act(*ids):
            for i in ids:
                if await pg.evaluate("(document.querySelector('#caseHud .body') || {dataset: {}}).dataset.tab") != "steps": await tab("steps")
                await pg.click(f'{HUD} [data-a="{i}"]'); await pg.wait_for_timeout(220)
        async def said(): return await pg.inner_text(f"{HUD} #cSaid")
        async def panel_open(): await pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=10000); await pg.wait_for_timeout(500)
        # ---- test setup: the throwaway account, a fresh save, a character, sound off
        await pg.goto(B + "blank.html"); await pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
          const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'scrubs', colour: 'teal' }; s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC["username"], ACC["password"]])
        await pg.goto(B); await pg.wait_for_function(WORLD, timeout=120000); await pg.wait_for_function("__ov.exhibits && __ov.exhibits.hasClinical", timeout=120000); await pg.evaluate("__ov.periop.ready"); await pg.wait_for_timeout(2000); await pg.mouse.move(640, 380)
        # ================================================================ entry 1: the operating room station
        st = await pg.evaluate("(() => { const s = __ov.world.stations.find(q => q.key === 'or'); return [s.pos.x, s.pos.z, s.look ? s.look[0] : s.pos.x, s.look ? s.look[2] : s.pos.z - 1]; })()")
        await pg.evaluate("([x, z, lx, lz]) => __ov.world.standAt(x, z, lx, lz)", st); await pg.wait_for_timeout(900)          # test setup: stand on the operating room's ring
        await pg.keyboard.press("KeyE"); await panel_open(); txt = await pg.inner_text(PL)
        ok("the operating room station offers 'Crisis drills', said to be chosen and never hidden in an ordinary case", await pg.query_selector(f'{PL} [data-m="drills"]') is not None and "Crisis drills" in txt and "never hides one" in txt, txt.replace("\n", " ")[:120]); await shot("c01-or-station")
        await pg.click(f'{PL} [data-m="drills"]'); await pg.wait_for_selector(f'{PL} [data-drill="{ID}"]', timeout=10000); await pg.wait_for_timeout(400); txt = await pg.inner_text(PL)
        ok("the drill list says a drill starts only when chosen, and that checklists are AI-drafted and awaiting faculty review", "starts only when you choose it here" in txt and "never contain a hidden crisis" in txt and "AI-drafted and awaiting faculty review" in txt)
        ok("both drills are listed, and the list says a drill sets no pass mark and is not part of the stage record or the practice exam", await pg.query_selector(f'{PL} button[data-drill="anaphylaxis"]') is not None and "sets no pass mark" in txt and "not part of your stage record or the practice exam" in txt and "convention of the drill, not a clinical standard" in txt)
        ok("no attempt is shown before one is made", "No attempt yet." in await pg.inner_text(f'{PL} [data-drill-attempts="{ID}"]')); await shot("c02-drill-list")
        await pg.click(f"{PL} [data-x]"); await pg.wait_for_timeout(500)
        ok("stepping back from the list starts nothing", await pg.evaluate("__ov.periop.case === null"))
        # ================================================================ entry 2: the menu's study list
        await pg.click("#mark"); await pg.click('#menu [data-m="study"]'); await panel_open(); txt = await pg.inner_text(PL)
        ok("the menu's study list has 'Crisis drills' beside the operating room", await pg.query_selector(f'{PL} [data-d="drills"]') is not None and "A drill starts only when you choose it" in txt); await shot("c03-study-list")
        await pg.click(f'{PL} [data-d="drills"]'); await pg.wait_for_selector(f'{PL} [data-drill="{ID}"]', timeout=10000); room = await pg.evaluate("__ov.world.room")
        ok("it opens the same list, with you in the operating room", room == "or", room)
        # ================================================================ the drill, treated
        await pg.click(f'{PL} [data-drill="{ID}"]'); await pg.wait_for_selector(f"{HUD} [data-drill-brief]", timeout=60000); await pg.wait_for_timeout(1500); txt = await pg.inner_text(HUD)
        ok("the brief names an original fictional patient, the handover, and the review status, and says nothing will be announced", "Desmond Achterberg" in txt and "76 kg" in txt and "relieving a colleague" in txt and "ai-drafted, awaiting faculty review" in txt.lower() and "will not tell you when anything begins" in txt, txt.replace("\n", " ")[:160]); await shot("c04-brief")
        pr = await pg.inner_text(f"{HUD} [data-drill-protocol]"); ok("the brief says which protocol the drill teaches, that other sourced regimens are named in the debrief, that outcome and adherence are reported separately, and that time figures are conventions", "MHAUS" in pr and "names which source your regimen matches" in pr and "separately" in pr and "not a clinical standard" in pr and "awaiting faculty decision" in txt.lower(), pr[:200])
        va = await pg.inner_text(f"{HUD} [data-drill-variation]"); un = await pg.inner_text(f"{HUD} [data-drill-unresolved]")
        ok("the brief says each attempt's patient differs within stated bounds, and names the model assumptions not yet settled (arrest time, weight and CO2)", "differs a little, within stated bounds" in va and "engineering assumption" in va and "arrests is a clock in the model" in un and "depends on body weight" in un, va[:120])
        s = await S(); ok("before the clock starts the patient is intubated and ventilated on sevoflurane with no crisis running", s["dev"] == "intubated" and s["vap"] == 2 and s["mh"] is False and s["onset"] is None and 33 < s["etco2"] < 42, json.dumps(s))
        fig = await pg.evaluate("(() => { const p = __ov.periop.patient; return p ? { own: p.own, y: +p.root.position.y.toFixed(2), shown: p.root.parent === __ov.world.scene } : null; })()")
        ok("a figure is on the table (the shared stand-in: this fictional patient has no body of their own)", fig and fig["shown"] and fig["own"] is False, json.dumps(fig))
        await pg.click(f'{HUD} [data-start="list"]'); await pg.wait_for_selector(f'{HUD} [data-a="agentoff"]', timeout=8000); await pg.click(f'{HUD} [data-speed="8"]'); base = await S()
        btns = await pg.evaluate("""[...document.querySelectorAll('#caseHud .do')].map(b => ({ id: b.dataset.a, fx: b.dataset.fx, tag: (b.querySelector('i.fx') || {}).textContent || '' }))""")
        defn = await pg.evaluate("import('/world/js/crisis.js').then(m => m.loadDrill('malignant-hyperthermia')).then(d => d.actions.map(a => ({ id: a.id, fx: a.effect })))")
        want = {a["id"]: a["fx"] for a in defn}
        ok("the action list shows every action of the drill, and each recorded one carries the words 'recorded, not simulated'", all(any(q["id"] == k for q in btns) for k in want) and all((q["tag"] == "recorded, not simulated") == (want.get(q["id"], "reads") == "recorded") for q in btns) and sum(1 for q in btns if q["tag"]) == sum(1 for v in want.values() if v == "recorded"), f'{len(btns)} buttons, {sum(1 for q in btns if q["tag"])} tagged')
        ok("the Rubric tab is not offered in a drill (the checklist is shown in the debrief)", await pg.query_selector(f'{HUD} [data-tab="rubric"]') is None)
        await pg.click(f'{HUD} [data-view="monitor"]'); await pg.wait_for_timeout(1200); h0 = await pg.evaluate(PIX, "monitor"); await shot("c05-baseline-monitor")
        got = await until(f"(() => {{ const C = __ov.periop.case; return C && C.drill.onsetAt != null && C.runner.snapshot().etco2 >= {base['etco2']} + 7; }})()", 120); s = await S(); line = await said()
        ok("with nothing done, end-tidal CO2 rises on unchanged ventilation and the heart rate with it; the room says nothing", got and s["etco2"] >= base["etco2"] + 7 and s["hr"] > base["hr"] + 8 and abs(s["mv"] - base["mv"]) < 0.3 and "Handover taken" in line, f'{json.dumps(base)} -> {json.dumps(s)}')
        h1 = await pg.evaluate(PIX, "monitor"); ok("the room's monitor is redrawn from the engine as it changes", h0 is not None and h1 is not None and h0 != h1); await shot("c06-rising-etco2")
        await act("declare", "help"); line = await said(); ok("calling for help is done and says in the room that it is recorded, not simulated", "recorded, not simulated" in line and "MH cart" in line, line)
        await act("agentoff", "o2high"); await pg.wait_for_timeout(500); s = await S(); ok("the vaporizer is off and oxygen is at 10 L/min with air off, in the engine", s["vap"] == 0 and s["o2"] == 10 and s["air"] == 0, json.dumps(s))
        await act("hypervent"); t = await pg.evaluate("document.querySelector('#caseHud .body').dataset.tab"); ok("'Hyperventilate' opens the Machine tab instead of setting anything for you", t == "machine", t)
        await pg.fill(f"{HUD} [name=rr]", "26"); await pg.fill(f"{HUD} [name=tv]", "650"); await pg.click(f"{HUD} form[data-f=vent] button.on"); await pg.wait_for_timeout(300)
        await until(f"__ov.periop.case.runner.snapshot().mv > {base['mv']} * 2", 30); s = await S(); ok("the ventilator form raises minute ventilation in the engine to more than twice the start", s["mv"] > base["mv"] * 2 and s["rr"] == 26, json.dumps(s))
        await tab("drugs"); await pg.select_option(f"{HUD} [name=drug]", "Propofol"); await pg.fill(f"{HUD} [name=amt]", "1"); await pg.select_option(f"{HUD} [name=unit]", "mg/kg"); await pg.click(f"{HUD} form[data-f=draw] button"); await pg.wait_for_timeout(300); await pg.locator(f"{HUD} .syr", has_text="Propofol").locator("[data-give]").click(); await pg.wait_for_timeout(300)
        await act("surgeon", "charcoal"); await act("dantrolene"); t = await pg.evaluate("document.querySelector('#caseHud .body').dataset.tab"); ok("'Dantrolene' opens the Drugs tab without choosing a dose", t == "drugs", t)
        await pg.select_option(f"{HUD} [name=drug]", "Dantrolene"); await pg.fill(f"{HUD} [name=amt]", "2.5"); await pg.select_option(f"{HUD} [name=unit]", "mg/kg"); await pg.click(f"{HUD} form[data-f=draw] button"); await pg.wait_for_timeout(300)
        await pg.locator(f"{HUD} .syr", has_text="Dantrolene").locator("[data-give]").click(); await pg.wait_for_timeout(300); g = await pg.evaluate("__ov.periop.case.given.filter(q => q.drug === 'Dantrolene').map(q => q.totalMg)")
        vol = await pg.evaluate("__ov.periop.case.syringes.find(q => q.drug === 'Dantrolene').volMl")
        ok("dantrolene 2.5 mg/kg is drawn up for this patient's weight and given: 190 mg, 3.8 mL at the labelled 50 mg/mL", len(g) == 1 and abs(g[0] - 190) < 0.01 and abs(vol - 3.8) < 0.01, f"{g} {vol}"); await shot("c07-dantrolene-given")
        await pg.fill(f"{HUD} [name=q]", "send a blood gas"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(400); line = await said()
        ok("typed words reach the same actions: the blood gas gives the engine's PaCO2 and says what is not simulated", "PaCO2" in line and "not simulated" in line, line)
        await act("hyperk", "urine"); await pg.click(f'{HUD} [data-view="monitor"]')
        got = await until("(() => { const st = __ov.periop.case.runner.crisisState().mh; return !st.active && __ov.periop.case.drill.resolvedAt != null; })()", 240); s = await S()
        ok("after dantrolene with the agent off the engine reports the crisis controlled", got and s["mh"] is False and s["arrest"] is False, json.dumps(s))
        await until("__ov.periop.case.runner.snapshot().etco2 < 36", 120); await tab("machine"); await pg.fill(f"{HUD} [name=rr]", "13"); await pg.fill(f"{HUD} [name=tv]", "520"); await pg.click(f"{HUD} form[data-f=vent] button.on"); await pg.wait_for_timeout(300)
        await until("(() => { const C = __ov.periop.case, s = C.runner.snapshot(); return s.t - C.drill.resolvedAt > 240; })()", 90); s = await S(); await shot("c08-recovered-monitor")
        ok("four minutes on, with ventilation back at its starting settings, end-tidal CO2 and heart rate are near where they began", abs(s["etco2"] - base["etco2"]) < 8 and s["hr"] < base["hr"] + 15, f'{json.dumps(base)} -> {json.dumps(s)}')
        await act("handoff"); await pg.wait_for_selector(f"{PL} [data-drill-outcome]", timeout=15000); await pg.wait_for_timeout(700); txt = await pg.inner_text(PL); d = await pg.evaluate("__ov.periop.lastDrill")
        ok("handing over ends the drill and opens its debrief", await pg.get_attribute(f"{PL} [data-drill-outcome]", "data-drill-outcome") == "handover" and d["recovered"] is True, txt.replace("\n", " ")[:140])
        co = await pg.get_attribute(f"{PL} [data-drill-clinical]", "data-drill-clinical"); ad = await pg.inner_text(f"{PL} [data-drill-adherence]"); rg = await pg.get_attribute(f"{PL} [data-drill-regimen]", "data-drill-regimen"); sc = await pg.inner_text(f"{PL} [data-drill-scoring]"); low = txt.lower()
        ok("clinical outcome and protocol adherence are two headed reports, said not to be worked out from each other, and no pass mark is shown", co == "controlled" and "1. clinical outcome" in low and "2. protocol adherence" in low and "3. exercise timing" in low and "none is worked out from another" in low and "no pass mark is set" in low and "items met" in ad.lower() and "pass rule" not in low and "pass" not in d, f"{co} | {ad}")
        ok("the regimen is named by its source (MHAUS, the taught protocol), and the scoring is marked as awaiting a faculty decision with the option in force", rg == "mhaus" and "matches MHAUS, the protocol this drill teaches" in txt and "awaiting faculty decision" in sc.lower() and "Any regimen a cited source supports" in sc, f"{rg} | {sc[:120]}")
        ex = await pg.evaluate("Object.fromEntries([...document.querySelectorAll('#wPlace [data-explain]')].map(e => [e.dataset.explain, e.textContent]))"); cr = await pg.inner_text(f"{PL} [data-drill-criticality]"); vr = await pg.inner_text(f"{PL} [data-drill-variation]"); ur = await pg.inner_text(f"{PL} [data-drill-unresolved]"); tmg = await pg.inner_text(f"{PL} [data-drill-timing]")
        ok("each of the three sections opens with one plain sentence saying what it is", "What happened to the simulated patient" in ex.get("outcome", "") and "Which of the protocol's steps you carried out" in ex.get("adherence", "") and "How long each step took" in ex.get("timing", "") and "not clinical standards" in ex.get("timing", "") and all(v.count(".") <= 2 for v in ex.values()), json.dumps(ex)[:240])
        ok("criticality is shown under both options and marked as awaiting a faculty decision; the unresolved assumptions are flagged beside the outcome; the attempt's patient and seed are shown", "awaiting faculty decision" in cr and "Every cited source states it" in cr and "(in force)" in cr and "taught protocol" in cr and "4 of 4 met" in cr and "6 of 6 met" in cr and "arrests is a clock in the model" in ur and "seed" in vr and "x" in vr, cr[:200])
        ok("exercise timing lists recognition, agent off and first dose against the drill's conventions", all(k in tmg.lower() for k in ["recognition", "agent off", "first dose", "drill convention"]), tmg.replace("\n", " ")[:200])
        cv = await pg.inner_text(f"{PL} [data-drill-convention]"); tim = await pg.evaluate("[...document.querySelectorAll('#wPlace [data-timing]')].map(e => e.textContent)")
        ok("time figures are labelled as drill conventions, not clinical standards, beside the times and under each timed item", "drill conventions, not clinical standards" in cv and len(tim) >= 2 and all("A convention, not a clinical standard" in q for q in tim), cv[:100])
        ok("the debrief is marked AI-drafted, awaiting faculty review, and says it is not a grade", "AI-drafted, awaiting faculty review" in await pg.inner_text(f"{PL} [data-drill-review]") and "not a grade" in txt)
        tm = await pg.inner_text(f"{PL} [data-drill-times]")
        ok("it gives this run's own times: first cue, recognition, agent off, and the dantrolene dose by weight with its time", all(k in tm.lower() for k in ["first cue", "recognition", "agent off", "first dose"]) and "Dantrolene 190 mg (2.50 mg/kg for 76 kg)" in tm and "after the first monitor cue" in tm and "this drill's convention" in tm, tm.replace("\n", " ")[:300])
        ok("those times are the ones measured in this run, not fixed text", d["times"]["firstDoseFromFirstCueSec"] is not None and d["times"]["agentOffFromFirstCueSec"] < d["times"]["firstDoseFromFirstCueSec"] and f'{d["times"]["firstDoseFromFirstCueSec"] // 60}:{d["times"]["firstDoseFromFirstCueSec"] % 60:02d} after the first monitor cue' in tm, json.dumps(d["mmss"]))
        crit = await pg.evaluate("""[...document.querySelectorAll('#wPlace [data-crit]')].map(li => ({ id: li.dataset.crit, status: li.dataset.status, src: li.querySelectorAll('details a[href^="https://"]').length, quote: (li.querySelector('details p') || {}).textContent || '' }))""")
        ok("the checklist has 14 items, each with a quoted, linked source; this run meets every item except cooling, which was not required", len(crit) == 14 and all(c["src"] >= 1 and len(c["quote"]) > 30 for c in crit) and all(c["status"] == ("reported" if c["id"] == "mh-7" else "met") for c in crit if c["id"] != "mh-8") and next(c for c in crit if c["id"] == "mh-8")["status"] in ("not required", "met"), json.dumps([(c["id"], c["status"]) for c in crit]))
        tl = await pg.evaluate("""[...document.querySelectorAll('#wPlace [data-drill-timeline] li')].map(li => ({ fx: li.dataset.fx, text: li.textContent }))""")
        ok("the timeline names each thing done with its clock time, and every line says whether it was simulated", len(tl) >= 14 and all(re.match(r"\d+:\d\d ", q["text"]) for q in tl) and any("Call for help" in q["text"] and "recorded, not simulated" in q["text"] for q in tl) and any("Dantrolene" in q["text"] and q["fx"] == "simulated" for q in tl) and any("Turn the vaporizer off" in q["text"] and q["text"].rstrip().endswith("simulated") and "not simulated" not in q["text"] for q in tl), f"{len(tl)} lines")
        rec = await pg.inner_text(f"{PL} [data-drill-recorded]")
        ok("recorded-only actions are listed again under 'Recorded, not simulated'", all(k in rec for k in ["Call for help", "charcoal", "surgeon", "hyperkalemia", "urinary catheter", "Hand over"]), rec.replace("\n", " ")[:200])
        await shot("c09-debrief-treated"); await pg.evaluate("document.getElementById('wPlace').scrollTop = 520"); await pg.wait_for_timeout(300); await shot("c10-debrief-checklist"); await pg.evaluate("document.getElementById('wPlace').scrollTop = 1e6"); await pg.wait_for_timeout(300); await shot("c11-debrief-timeline")
        open(f"{OUT}/debrief-treated.txt", "w").write(txt); json.dump({k: v for k, v in d.items() if k != "series"}, open(f"{OUT}/debrief-treated.json", "w"), indent=1)
        sv = await pg.evaluate("import('/world/js/save.js').then(m => JSON.parse(localStorage.getItem(m.key())).game.or.drills['malignant-hyperthermia'].attempts)")
        ok("the attempt is in the save: outcome, times, dose and each checklist result", len(sv) == 1 and sv[0]["outcome"] == "handover" and sv[0]["recovered"] is True and sv[0]["times"]["firstDose"] == d["times"]["firstDoseFromFirstCueSec"] and sv[0]["dose"]["firstMgPerKg"] == 2.5 and len(sv[0]["checklist"]) == 14 and sv[0]["steps"] == "list" and sv[0]["scoring"] == "awaiting faculty decision" and sv[0]["clinicalOutcome"] == "controlled" and sv[0]["adherence"]["regimen"] == "mhaus" and "pass" not in sv[0] and isinstance(sv[0]["seed"], int) and sv[0]["seed"] > 0 and len(sv[0]["variation"]) == 4 and sv[0]["criticality"]["taught-protocol"] == "6/6", json.dumps(sv[0])[:260])
        att = await pg.evaluate("__ov.state.learning.attempts.filter(a => a.objective === 'drill.malignant-hyperthermia')"); due = await pg.evaluate("__ov.state.learning.due.filter(q => String(q.objective).startsWith('drill.')).length")
        prog = await pg.evaluate("JSON.stringify(__ov.state.game.progress || {}) + JSON.stringify(__ov.state.game.exam || {})")
        ok("a drill is not written to the learning record, the stage record or the exam: it is kept with the drills only", len(att) == 0 and due == 0 and "drill" not in prog.lower(), prog[:120])
        # ================================================================ the drill again, untreated, from memory
        await pg.click(f'{PL} [data-m="again"]'); await pg.wait_for_selector(f"{HUD} [data-drill-brief]", timeout=60000); await pg.wait_for_timeout(1200)
        await pg.click(f'{HUD} [data-start="memory"]'); await pg.wait_for_selector(f'{HUD} [data-speed="8"]', timeout=8000); await pg.click(f'{HUD} [data-speed="8"]'); await pg.click(f'{HUD} [data-view="monitor"]'); b2 = await S()
        ok("a second attempt starts from the same state as the first", b2["etco2"] == base["etco2"] and b2["hr"] == base["hr"] and b2["mh"] is False, f'{json.dumps(base)} / {json.dumps(b2)}')
        ok("run from memory, no action list is shown", await pg.query_selector(f'{HUD} [data-a="agentoff"]') is None)
        await until("__ov.periop.case && __ov.periop.case.runner.snapshot().temp >= 39", 200); s = await S(); await shot("c12-untreated-hot")
        ok("untreated, end-tidal CO2 and temperature keep rising", s["etco2"] > 75 and s["temp"] >= 39 and s["mh"] is True, json.dumps(s))
        got = await until("__ov.periop.case && __ov.periop.case.runner.snapshot().arrest", 420); await pg.wait_for_timeout(700); s = await S(); line = await said(); await shot("c13-untreated-arrest")
        ok("untreated, the simulated patient arrests, and the room says so and that resuscitation is not modeled", got and s["arrest"] is True and s["hr"] < 5 and "arrested" in line and "resuscitation is not modeled" in line, json.dumps(s) + " " + line[:80])
        await pg.wait_for_selector(f"{PL} [data-drill-outcome]", timeout=30000); await pg.wait_for_timeout(700); txt2 = await pg.inner_text(PL); d2 = await pg.evaluate("__ov.periop.lastDrill")
        ok("the drill ends by itself in a debrief that says the patient arrested, with nothing credited that was not done", await pg.get_attribute(f"{PL} [data-drill-outcome]", "data-drill-outcome") == "arrest" and "arrested" in txt2 and d2["clinicalOutcome"]["result"] == "arrest" and await pg.get_attribute(f"{PL} [data-drill-clinical]", "data-drill-clinical") == "arrest" and d2["times"]["recognitionAt"] is None and "The vaporizer was never turned off." in txt2 and "None given." in txt2 and "Nothing you did in this run was recorded-only." in txt2, txt2.replace("\n", " ")[:160])
        ok("the two debriefs differ where the runs differed", d2["peak"]["etco2"] > d["peak"]["etco2"] + 30 and d2["peak"]["temp"] > d["peak"]["temp"] + 2 and d2["criticalMet"] < d["criticalMet"], f'{d["peak"]} / {d2["peak"]}')
        await shot("c14-debrief-untreated"); open(f"{OUT}/debrief-untreated.txt", "w").write(txt2); json.dump({k: v for k, v in d2.items() if k != "series"}, open(f"{OUT}/debrief-untreated.json", "w"), indent=1)
        await pg.click(f'{PL} [data-m="leave"]'); await pg.wait_for_timeout(1200)
        sv = await pg.evaluate("import('/world/js/save.js').then(m => JSON.parse(localStorage.getItem(m.key())).game.or.drills['malignant-hyperthermia'].attempts)")
        ok("both attempts are kept, the second as unaided and ending in arrest; the room is cleared", len(sv) == 2 and sv[1]["outcome"] == "arrest" and sv[1]["steps"] == "memory" and sv[1]["recovered"] is False and await pg.evaluate("__ov.periop.case === null"), json.dumps([q["outcome"] for q in sv]))
        await pg.evaluate("__ov.periop.drills()"); await pg.wait_for_selector(f'{PL} [data-drill-attempts="{ID}"]', timeout=8000); a = await pg.inner_text(f'{PL} [data-drill-attempts="{ID}"]')          # test setup: reopen the list
        ok("the drill list now shows the attempts kept and the last result", "2 attempts kept" in a and "arrest" in a, a); await shot("c15-drill-list-after"); await pg.click(f"{PL} [data-x]"); await pg.wait_for_timeout(400)
        # ================================================================ the second drill: anaphylaxis, treated then untreated
        AID = "anaphylaxis"; await pg.evaluate("__ov.periop.drills()"); await pg.wait_for_selector(f'{PL} [data-drill="{AID}"]', timeout=8000)          # test setup: reopen the list
        await pg.click(f'{PL} [data-drill="{AID}"]'); await pg.wait_for_selector(f"{HUD} [data-drill-brief]", timeout=60000); await pg.wait_for_timeout(1500); txt = await pg.inner_text(HUD); pr = await pg.inner_text(f"{HUD} [data-drill-protocol]")
        ok("anaphylaxis: the brief names its own fictional patient, the antibiotic running, and the protocol it teaches", "Imogen Vasquez-Thorne" in txt and "Cefazolin" in txt and "international consensus" in pr and "not a clinical standard" in pr, txt.replace("\n", " ")[:140]); await shot("a01-brief")
        await pg.click(f'{HUD} [data-start="list"]'); await pg.wait_for_selector(f'{HUD} [data-a="stoptrigger"]', timeout=8000); await pg.click(f'{HUD} [data-speed="4"]'); ab = await S()
        await pg.click(f'{HUD} [data-view="monitor"]'); got = await until(f"(() => {{ const C = __ov.periop.case, s = C.runner.snapshot(); return C.drill.onsetAt != null && s.ppeak >= {ab['ppeak']} + 4 && s.hr >= {ab['hr']} + 10; }})()", 120); s = await S(); await shot("a02-first-signs")
        ok("anaphylaxis: with nothing done, airway pressure and heart rate rise and the pressure falls, unannounced", got and s["ana"] is True and s["map"] < ab["map"] - 5 and "Handover taken" in await said(), f'{json.dumps(ab)[:120]} -> {json.dumps(s)[:160]}')
        await act("declare", "help", "stoptrigger"); st = await pg.evaluate("__ov.periop.case.runner.crisisState().anaphylaxis.allergenStopped"); ok("anaphylaxis: stopping the cefazolin reaches the engine", st is True)
        await act("epinephrine"); await pg.select_option(f"{HUD} [name=drug]", "Epinephrine"); await pg.fill(f"{HUD} [name=amt]", "50"); await pg.select_option(f"{HUD} [name=unit]", "mcg"); await pg.click(f"{HUD} form[data-f=draw] button"); await pg.wait_for_timeout(300)
        await pg.locator(f"{HUD} .syr", has_text="Epinephrine").locator("[data-give]").click(); await pg.wait_for_timeout(300); await act("o2high", "fluid"); m0 = (await S())["map"]; extra = 0
        for _ in range(4):                                                      # the protocol: reassess two minutes after a bolus; 200 mcg if the pressure has not answered
            t = (await S())["t"]; await until(f"(() => {{ const s = __ov.periop.case.runner.snapshot(); return s.map > 65 || s.t > {t} + 120; }})()", 60)
            if (await S())["map"] > 65: break
            await tab("drugs"); await pg.select_option(f"{HUD} [name=drug]", "Epinephrine"); await pg.fill(f"{HUD} [name=amt]", "200"); await pg.select_option(f"{HUD} [name=unit]", "mcg"); await pg.click(f"{HUD} form[data-f=draw] button"); await pg.wait_for_timeout(250); await pg.locator(f"{HUD} .syr", has_text="Epinephrine").locator("[data-give]").click(); await pg.wait_for_timeout(250); extra += 1
        s = await S(); await shot("a03-after-epinephrine")
        ok("anaphylaxis: after 50 mcg of epinephrine IV, escalated to 200 mcg only if the pressure had not answered at two minutes, the mean pressure is above 65", s["map"] > 65 and s["arrest"] is False, f"{m0} -> {s['map']}, {extra} escalation dose(s) for this attempt's patient")
        await pg.click(f'{HUD} [data-speed="8"]'); got = await until("(() => { const C = __ov.periop.case; return C.drill.resolvedAt != null; })()", 200); await act("tryptase", "secondline", "legs", "surgeon"); await act("handoff")
        await pg.wait_for_selector(f"{PL} [data-drill-outcome]", timeout=15000); await pg.wait_for_timeout(700); atxt = await pg.inner_text(PL); da = await pg.evaluate("__ov.periop.lastDrill")
        ok("anaphylaxis treated: controlled; the first dose is matched to the consensus regimen, the taught protocol; one critical item, met", got and da["clinicalOutcome"]["result"] == "controlled" and await pg.get_attribute(f"{PL} [data-drill-regimen]", "data-drill-regimen") == "garvey" and "Epinephrine 50 mcg IV" in atxt and da["adherence"]["criticalMet"] == 1 and da["adherence"]["criticalTotal"] == 1 and next(c for c in da["checklist"] if c["id"] == "an-3")["status"] == "met", json.dumps(da["adherence"])[:200])
        ok("anaphylaxis: the debrief has the same two separate reports and the same labels", "1. clinical outcome" in atxt.lower() and "2. protocol adherence" in atxt.lower() and "ai-drafted, awaiting faculty review" in atxt.lower() and "awaiting faculty decision" in atxt.lower() and "drill conventions, not clinical standards" in atxt and "3. exercise timing" in atxt.lower() and "pressure and heart rate rise above where they started" in atxt)
        await shot("a04-debrief-treated"); open(f"{OUT}/anaphylaxis-debrief-treated.txt", "w").write(atxt); json.dump({k: v for k, v in da.items() if k != "series"}, open(f"{OUT}/anaphylaxis-debrief-treated.json", "w"), indent=1)
        await pg.click(f'{PL} [data-m="again"]'); await pg.wait_for_selector(f"{HUD} [data-drill-brief]", timeout=60000); await pg.wait_for_timeout(1200); await pg.click(f'{HUD} [data-start="memory"]'); await pg.wait_for_selector(f'{HUD} [data-speed="8"]', timeout=8000); await pg.click(f'{HUD} [data-speed="8"]'); await pg.click(f'{HUD} [data-view="monitor"]')
        got = await until("__ov.periop.case && __ov.periop.case.runner.snapshot().arrest", 200); await pg.wait_for_timeout(500); s = await S(); await shot("a05-untreated-arrest")
        await pg.wait_for_selector(f"{PL} [data-drill-outcome]", timeout=30000); await pg.wait_for_timeout(700); atxt2 = await pg.inner_text(PL); da2 = await pg.evaluate("__ov.periop.lastDrill")
        ok("anaphylaxis untreated: arrest some minutes after onset (the time varies with the attempt's patient), and the debrief credits nothing", got and da2["clinicalOutcome"]["result"] == "arrest" and 5 < (da2["times"]["arrestAt"] - da2["times"]["onsetAt"]) / 60 < 17 and da2["adherence"]["criticalMet"] == 0 and "None given." in atxt2, json.dumps(da2["adherence"])[:160])
        await shot("a06-debrief-untreated"); open(f"{OUT}/anaphylaxis-debrief-untreated.txt", "w").write(atxt2); await pg.click(f'{PL} [data-m="leave"]'); await pg.wait_for_timeout(1000)
        sva = await pg.evaluate("import('/world/js/save.js').then(m => JSON.parse(localStorage.getItem(m.key())).game.or.drills)")
        ok("both drills' attempts are in the save, each under its own id", len(sva["anaphylaxis"]["attempts"]) == 2 and len(sva["malignant-hyperthermia"]["attempts"]) == 2 and sva["anaphylaxis"]["attempts"][0]["clinicalOutcome"] == "controlled" and sva["anaphylaxis"]["attempts"][1]["clinicalOutcome"] == "arrest")
        # ================================================================ S8 in an ordinary case: the step list and the debrief
        tbl = await pg.evaluate("import('/world/js/effects.js').then(m => m.ACTION_EFFECT)")
        await pg.evaluate("(async () => { const pe = __ov.periop, e = Object.values(pe.byId).find(p => p.engineSupported && /^\\W*general/i.test(p.anesthesia || '') && !p.cnRubric); await pe.begin(e, { sequence: 'rsi', unplanned: true }); })()")          # test setup: an ordinary patient taken to the room without the walk
        await pg.wait_for_selector(f'{HUD} [data-start="list"]', timeout=60000); await pg.wait_for_timeout(800); await pg.click(f'{HUD} [data-start="list"]'); await pg.wait_for_timeout(500)
        ok("an ordinary case is not a drill and has no crisis running", await pg.evaluate("!__ov.periop.case.drill && __ov.periop.case.runner.activeComplications().length === 0"))
        seen = {}
        for ph in ["setup", "preox", "induce", "airway", "maintain", "emerge", "handover"]:
            if not await pg.query_selector(f'{HUD} [data-ph="{ph}"][aria-expanded="true"]'): await pg.click(f'{HUD} [data-ph="{ph}"]'); await pg.wait_for_timeout(200)
            for q in await pg.evaluate("""[...document.querySelectorAll('#caseHud .acts .do')].map(b => ({ id: b.dataset.a, tag: (b.querySelector('i.fx') || {}).textContent || '', title: b.title }))"""): seen[q["id"]] = q
            if ph == "airway": await shot("c16-ordinary-steps-tagged")
        bad = [k for k, q in seen.items() if (q["tag"] == "recorded, not simulated") != (tbl[k] == "recorded")]
        ok(f"in an ordinary case every step button was walked ({len(seen)} of {len(tbl)}) and each recorded-only step carries 'recorded, not simulated', no other does", len(seen) == len(tbl) and not bad and sum(1 for q in seen.values() if q["tag"]) == sum(1 for v in tbl.values() if v == "recorded"), f"{len(seen)} seen; wrong: {bad}")
        ok("every recorded-only step says what is not simulated when you point at it (cricoid pressure: the simulated patient is not affected)", "simulated patient is not affected" in seen["cricoid"]["title"] and all(len(q["title"]) > 20 for k, q in seen.items() if tbl[k] == "recorded"))
        await pg.click(f'{HUD} [data-ph="setup"]'); await pg.wait_for_timeout(200)
        for i in ["ppe", "timeout", "spo2"]: await pg.click(f'{HUD} [data-a="{i}"]'); await pg.wait_for_timeout(200)
        await pg.click(f"{HUD} [data-end]"); await pg.wait_for_selector(f"{PL} [data-recorded]", timeout=15000); await pg.wait_for_timeout(500); rec = await pg.inner_text(f"{PL} [data-recorded]"); n = await pg.evaluate("document.querySelectorAll('#wPlace [data-recorded] li[data-a]').length")
        ok("its debrief lists the recorded-only steps that were done (gloves, time-out) and not the simulated one (oximeter), and the recorded choices (unplanned, step list)", n == 2 and "Gloves" in rec and "time-out" in rec and "oximeter" not in rec.lower() and "Go without a care plan" in rec and "Step list shown" in rec and rec.lower().count("recorded, not simulated") >= 4, rec.replace("\n", " ")[:260])
        await pg.evaluate("document.querySelector('#wPlace [data-recorded]').scrollIntoView()"); await shot("c17-ordinary-debrief-recorded"); await pg.click(f'{PL} [data-m="leave"]'); await pg.wait_for_timeout(800)
        ok("no page error and no console error during the whole run", not errs, " | ".join(errs)[:300])
        await ctx.close(); await b.close()
        for f in glob.glob(OUT + "/_vid/*.webm"): shutil.move(f, OUT + "/crisis-drill.webm")
        shutil.rmtree(OUT + "/_vid", ignore_errors=True)
    json.dump(R, open(OUT + "/crisis-results.json", "w"), indent=1); n = sum(1 for r in R if r["pass"]); print(f"\n{n} of {len(R)} checks pass"); sys.exit(0 if n == len(R) else 1)
asyncio.run(main())
