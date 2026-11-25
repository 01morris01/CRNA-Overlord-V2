"""neuraxial_check.py: the procedure room (spinal case, rising block), the labor room (labor epidural) and the regional bay,
through the real UI.
     uv run --with playwright==1.65.2 python3 tools/neuraxial_check.py OUT_DIR tools/test-account.example.json [PORT]
   Needs the dev server:  python3 tools/dev_server.py 8241

Every step is a click on the panel's own buttons and drawings (the spaces on the back, the test points on the body). Test
setup, said here: the account is signed in and given a character without the character screen; the rooms are reached by the
app's own direct routes (?go=procedure, ?go=labor, ?go=bay), walking being checked elsewhere; the clock is advanced with the
panel's own "Let 5 minutes pass" button. The model's own level is read from __ov.neuraxial.case.truth() only to compare with
what the screen showed. What it does not check: whether the content is clinically right (faculty), or a real device.
Exit code: non-zero when any line fails."""
import sys, json, os
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8241"; B = f"http://127.0.0.1:{PORT}/world/"; R = []; os.makedirs(OUT, exist_ok=True)
def ok(name, cond, detail=""):
    R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:500]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:300] if detail else ""), flush=True)
WORLD = "window.__ov && __ov.world && __ov.places && __ov.neuraxial && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
P = "#wPlace"; K = "__ov.neuraxial.case"
ORDER = ["S1", "L5", "L4", "L3", "T10", "T6", "T4", "T2", "T1", "C8", "C7", "C6"]
def run(tag, w, h, dpr, mobile):
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, is_mobile=mobile, has_touch=mobile, service_workers="block"); pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" and "404" not in m.text and "401" not in m.text else None)   # 401: the setup's first sign-in attempt on a server with no such account yet
        pg.goto(B + "blank.html"); pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
          const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'coat', colour: 'asmade' }; (st.game.prefs ||= {}).mouseLook = false; s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC["username"], ACC["password"]])
        tap = (lambda sel: pg.tap(sel)) if mobile else (lambda sel: pg.click(sel))
        def press(sel):
            pg.locator(sel).first.scroll_into_view_if_needed(); (pg.locator(sel).first.tap() if mobile else pg.locator(sel).first.click()); pg.wait_for_timeout(140)
        def a(action, arg=None): press(f'{P} [data-a="{action}"]' + (f'[data-arg="{arg}"]' if arg is not None else ''))
        said = lambda: pg.evaluate(f"document.querySelector('#nxSaid').innerText")
        stage = lambda: pg.evaluate(f"{K} && {K}.stage")
        fits = lambda: pg.evaluate("(() => { const r = document.getElementById('wPlace').getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1; })()")
        def shot(name): pg.screenshot(path=f"{OUT}/{tag}-{name}.jpg", type="jpeg", quality=82)
        def go(where): pg.goto(B + "?go=" + where); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=30000); pg.wait_for_timeout(2500)
        def level():
            top = "none"; pg.evaluate(f"document.querySelectorAll('{P} .nx-fold')[0].open = true")
            for seg in ORDER:
                a("testPoint", seg); t = said()
                if "does not feel cold" not in t.split("\n")[-1]: break
                top = seg
            pg.select_option("#nxDeclare", top); a("declare"); return top

        # ---------------- the procedure room: a whole spinal
        go("procedure"); txt = pg.inner_text(P); shot("procedure-0-door")
        ok(f"{tag}: the procedure room says what works, what is approximated and what is not built, and offers two cases", "WORKS" in txt.upper() and "engineering assumptions" in txt and "Central line placement is not built" in txt and pg.locator(f'{P} [data-a=start]').count() == 2, txt[:120])
        a("start", "spinal"); pg.wait_for_function(f"{K} && {K}.stage === 'brief'"); pg.wait_for_timeout(2500); shot("procedure-1-brief")
        ok(f"{tag}: the case opens at the stretcher with a figure on it and a fictional adult in the title", pg.evaluate("!!__ov.neuraxial.figure.procedure && __ov.world.room === 'procedure'") and "fictional" in pg.inner_text(P).lower() and "58 y" in pg.inner_text(P).lower())
        ok(f"{tag}: the panel fits the screen", fits())
        a("begin"); ok(f"{tag}: it will not begin before the monitors are on", stage() == "brief" and "monitors on" in said().lower(), said()[-90:])
        a("monitors"); a("coload"); a("begin"); ok(f"{tag}: monitors on shows live numbers on the panel", stage() == "position" and pg.evaluate("+document.getElementById('nxHr').textContent > 40"))
        a("position", "supine"); ok(f"{tag}: lying on the back is refused for the needle", stage() == "position"); a("position", "sitting")
        shot("procedure-2-landmarks"); press(f'{P} .nx-hit[data-arg="L1-2"]'); ok(f"{tag}: tapping L1-2 on the drawing is refused with the reason", stage() == "landmarks" and "spinal cord" in said(), said()[-110:])
        a("palpate"); ok(f"{tag}: palpating the crests draws the line and gives the sourced numbers", "86.7%" in pg.inner_text(P) and pg.locator(f"{P} .nx-svg line").count() == 1); shot("procedure-3-crests")
        press(f'{P} .nx-hit[data-arg="L3-4"]'); ok(f"{tag}: L3-4 is accepted", stage() == "sterile")
        for sid in ["hat", "gloves", "prep", "drape", "tray"]: a("sterile", sid)
        a("local", "3"); ok(f"{tag}: local goes to the engine's lidocaine record", stage() == "needle" and pg.evaluate(f"{K}.runner.l.regionalHistory.length === 1"))
        a("checkCsf"); ok(f"{tag}: no fluid before the needle is in", "nothing flows" in said().lower())
        for i in range(8): a("advance")
        shot("procedure-4-needle"); ok(f"{tag}: eight named layers, in the cited order", pg.locator(f"{P} .nx-layers li").count() == 8 and "Ligamentum flavum" in pg.inner_text(f"{P} .nx-layers") and pg.inner_text(f"{P} .nx-layers li:last-child").startswith("8. Subarachnoid"))
        a("checkCsf"); ok(f"{tag}: fluid at the endpoint opens the dose", stage() == "dose" and "7.5 mg for lower-extremity" in pg.inner_text(P)); shot("procedure-5-dose")
        a("inject", "7.5"); ok(f"{tag}: the dose is given to the engine's intrathecal route", stage() == "care" and pg.evaluate(f"{K}.runner.nx.hasIntrathecalBlock"))
        a("wait", "5"); a("lie", "supine"); a("wait", "5"); top = level(); truth = pg.evaluate(f"{K}.truth()"); shot("procedure-6-level")
        ok(f"{tag}: cold on the body finds the model's level", top == truth["point"] and top != "none", f"screen {top}; model {truth['sensorySegment']}")
        ok(f"{tag}: tested points are colored on the drawing", pg.evaluate(f"[...document.querySelectorAll('{P} .nx-body .nx-hit circle')].filter(c => c.getAttribute('fill') === '#1f6fb2').length") >= 1)
        pg.evaluate(f"document.querySelectorAll('{P} .nx-fold')[1].open = true"); a("motorTest"); a("declareBromage", str(truth["bromage"])); a("cuff"); a("surgeon")
        mon = pg.evaluate("(() => { const cl = __ov.exhibits.clinical, st = __ov.world.stations.find(s => s.key === 'procedure'); const sp = Object.values(cl.spots).find(s => Math.hypot(s.at.x - st.table[0], s.at.z - st.table[1]) < 4.5 && s.data); return sp ? sp.data : null; })()")
        ok(f"{tag}: the room's own monitor shows the engine, marked live and simulated", mon and mon.get("live") and abs(mon["hr"] - pg.evaluate(f"{K}.now().hr")) <= 2, json.dumps(mon)[:160])
        t0 = pg.evaluate(f"{K}.now().t"); pg.wait_for_timeout(2200); t1 = pg.evaluate(f"{K}.now().t"); ok(f"{tag}: the patient's clock runs while the panel is open", 1.2 < t1 - t0 < 4, f"{t1 - t0:.1f} s")
        press(f'{P} [data-speed="60"]'); pg.wait_for_timeout(1500); t2 = pg.evaluate(f"{K}.now().t"); ok(f"{tag}: the 60x clock runs faster", t2 - t1 > 40, f"{t2 - t1:.0f} s"); press(f'{P} [data-speed="1"]')
        a("wait", "60"); a("wait", "60"); a("wait", "60"); a("wait", "5"); top2 = level(); ok(f"{tag}: three hours on, the block has regressed on the body", ORDER.index(top2) < ORDER.index(top) if top2 != "none" else True, f"{top} -> {top2}")
        a("finish"); pg.wait_for_timeout(600); shot("procedure-7-debrief"); txt = pg.inner_text(P)
        ok(f"{tag}: the debrief shows the timeline plot, the actions, the level table and the checklist", pg.locator("#nxPlot svg path").count() == 3 and pg.locator(f"{P} .nx-acts li").count() > 15 and pg.locator(f"{P} .nx-table tr").count() >= 3 and pg.locator("#nxCheck li").count() == 14)
        ok(f"{tag}: the debrief says it is practice evidence, an AI draft, and not faculty-reviewed", "not a grade" in txt.lower() and "AI draft" in txt and "No faculty member has reviewed" in txt)
        saved = pg.evaluate("(async () => { const s = await import('/world/js/save.js'); const st = s.load(); return { n: st.game.neuraxial.attempts.length, last: st.game.neuraxial.attempts.at(-1), learn: st.learning.attempts.filter(q => q.objective.startsWith('neuraxial.')).length, done: st.game.progress.spinalDone }; })()")
        ok(f"{tag}: the attempt is saved under the account with its checklist, and in the learning record", saved["n"] == 1 and saved["last"]["kind"] == "spinal" and saved["last"]["doseMg"] == 7.5 and len(saved["last"]["checklist"]) == 14 and saved["learn"] == 2 and saved["done"] is True, f"{saved['last']['met']} of {saved['last']['of']}, peak {saved['last']['peakSegment']}")
        ok(f"{tag}: the only item not met is the space, because L1-2 was tried first", [c["id"] for c in saved["last"]["checklist"] if c["met"] is False] == ["space"], json.dumps([c for c in saved["last"]["checklist"] if c["met"] is False]))

        # ---------------- the rising block: recognition tied to the level
        a("again"); pg.wait_for_function(f"{K} && {K}.kind === 'spinal' && {K}.stage === 'brief'"); a("monitors"); press(f"{P} [data-x]"); pg.wait_for_timeout(500); tA = pg.evaluate(f"{K}.now().t"); pg.wait_for_timeout(1200); tB = pg.evaluate(f"{K}.now().t")
        pg.evaluate("__ov.world.open('procedure')"); pg.wait_for_timeout(600); ok(f"{tag}: stepping back pauses the patient's clock and the station resumes the same case", abs(tB - tA) < 0.01 and stage() == "brief" and pg.locator("#nxHr").count() == 1, f"{tB - tA:.2f} s while away")
        pg.evaluate(f"{K}.act('finish')"); pg.evaluate("__ov.places.close()"); pg.wait_for_timeout(300); pg.evaluate("__ov.world.open('procedure')"); pg.wait_for_timeout(600)
        if pg.locator(f"{P} [data-a=again]").count(): pg.evaluate("__ov.places.close()"); pg.wait_for_timeout(300); pg.evaluate("__ov.world.open('procedure')"); pg.wait_for_timeout(600)
        a("start", "rising"); pg.wait_for_function(f"{K} && {K}.kind === 'rising'"); pg.wait_for_timeout(1500); shot("rising-0")
        ok(f"{tag}: the rising case starts in care, head-down, with a block already present", stage() == "care" and pg.evaluate(f"{K}.now().position") == "head_down" and pg.evaluate(f"{K}.truth().sensoryLevel") > 8)
        first = level(); a("lie", "supine"); helped = False
        for i in range(14):
            a("wait", "1"); v = pg.evaluate(f"({{...{K}.now(), hypo: {K}.S.hypoAt !== null}})")
            if v["hypo"]: a("treat", "ephedrine" if v["hr"] < 62 else "phenylephrine")
            if v["hr"] < 50: a("treat", "atropine")
            if v["signs"] and not helped: helped = True; shot("rising-1-signs"); level(); a("help"); a("oxygen"); a("treat", "fluid")
            if v["rr"] < 6: a("assist")
        sign_txt = pg.evaluate(f"{K}.log.filter(e => e.kind === 'patient').map(e => e.text).join(' | ')"); hi = pg.evaluate(f"({{highAt: {K}.S.highAt, level: {K}.truth().sensoryLevel, peak: {K}.S.peak}})")
        ok(f"{tag}: the patient reports tingling hands or difficult breathing only once the model's level is at or above T1", helped and hi["highAt"] is not None and hi["peak"] >= 21 and ("deep breath" in sign_txt or "tingling" in sign_txt), sign_txt[:160])
        a("finish"); pg.wait_for_timeout(500); shot("rising-2-debrief"); c = {q["id"]: q["met"] for q in pg.evaluate("(async () => { const s = await import('/world/js/save.js'); return s.load().game.neuraxial.attempts.at(-1).checklist; })()")}
        ok(f"{tag}: recognizing and treating the high block is credited from the timeline", c.get("high") is True and c.get("hypotension") is True and c.get("tilt") is True, json.dumps(c))
        pg.evaluate("__ov.places.close()")

        # ---------------- the labor room
        go("labor"); txt = pg.inner_text(P); shot("labor-0-door")
        ok(f"{tag}: the labor room states that no fetal physiology is modeled, at the door", "No fetal physiology is modeled" in txt and "adult" in txt)
        a("start", "labor"); pg.wait_for_function(f"{K} && {K}.kind === 'labor'"); pg.wait_for_timeout(2500); shot("labor-1-brief")
        ok(f"{tag}: the labor case opens at the bed with an adult patient and repeats the fetal statement", "29 y" in pg.inner_text(P).lower() and "No fetal physiology is modeled" in pg.inner_text(P) and pg.evaluate("__ov.world.room === 'labor' && !!__ov.neuraxial.figure.labor") and pg.evaluate(f"{K}.patient.profile.ageYears >= 18"))
        a("monitors"); a("begin"); a("position", "sitting"); a("palpate"); press(f'{P} .nx-hit[data-arg="L3-4"]')
        for sid in ["hat", "gloves", "prep", "drape", "tray"]: a("sterile", sid)
        a("local", "3"); a("lossOfResistance"); ok(f"{tag}: loss of resistance is not found before the ligament", stage() == "needle")
        for i in range(6): a("advance")
        a("lossOfResistance"); ok(f"{tag}: loss of resistance at the sixth layer opens the catheter step", stage() == "catheter"); a("thread"); a("aspirate"); shot("labor-2-test")
        ok(f"{tag}: the test-dose step explains why an intravascular catheter is not offered", "intravascular catheter is not offered" in pg.inner_text(P))
        a("testDose"); a("wait", "1"); a("testCheck", "hr"); a("wait", "1"); a("wait", "1"); a("wait", "1"); a("testCheck", "legs"); ok(f"{tag}: the first attempt's catheter is epidural: legs move after the test dose", "lifts both legs" in said(), said()[-100:]); a("readTest", "epidural")
        for i in range(3): a("bolus", "0.125,5"); a("wait", "5")
        a("wait", "5"); a("wait", "5"); a("cuff"); lt = level(); tr = pg.evaluate(f"{K}.truth()"); shot("labor-3-level")
        ok(f"{tag}: three 5 mL increments give a level on the body that matches the model", lt == tr["point"] and lt in ("T10", "T6"), f"screen {lt}; model {tr['sensorySegment']}")
        if pg.evaluate(f"{K}.S.hypoAt !== null && {K}.S.hypoTreatedAt === null"): a("treat", "phenylephrine")
        a("finish"); pg.wait_for_timeout(500); shot("labor-4-debrief"); sv = pg.evaluate("(async () => { const s = await import('/world/js/save.js'); const st = s.load(); return { a: st.game.neuraxial.attempts.at(-1), n: st.game.neuraxial.attempts.length, done: st.game.progress.laborEpiduralDone }; })()")
        ok(f"{tag}: the labor attempt is saved with every applicable item met", sv["a"]["kind"] == "labor" and sv["a"]["met"] == sv["a"]["of"] and sv["done"] is True and sv["n"] >= 3, f"{sv['a']['met']} of {sv['a']['of']}")
        ok(f"{tag}: no fetal value is in the saved record or on the debrief", "fetal heart" not in pg.inner_text(P).lower() and "fetal" not in json.dumps(sv["a"]).lower())
        a("again"); pg.wait_for_function(f"{K} && {K}.stage === 'brief'"); ok(f"{tag}: the second labor attempt hides a catheter in the cerebrospinal fluid", pg.evaluate(f"{K}.catheter") == "intrathecal"); pg.evaluate(f"{K}.act('finish')"); pg.evaluate("__ov.places.close()")

        # ---------------- the regional bay
        go("bay"); txt = pg.inner_text(P); shot("bay-0")
        ok(f"{tag}: the bay has a figure on the stretcher and shows the recorded picture with its source, licence and 'not live'", pg.evaluate("!!__ov.neuraxial.figure.regional") and "Recorded image" in txt and "Beals" in txt and "CC BY 4.0" in txt and "not live" in txt and pg.evaluate("document.getElementById('nxUs').naturalWidth") == 588)
        ok(f"{tag}: the unit's screen in the room carries the recorded picture, not the probe-in-air drawing", pg.evaluate("!!__ov.exhibits.clinical.recorded && __ov.exhibits.clinical.recorded.img.naturalWidth === 588"))
        pilot = pg.evaluate("(async () => (await (await import('/core/contentSet.js')).contentSet()).id)()") == "pilot-original"
        ok(f"{tag}: the clip trainer follows the content set (absent, with the reason, on the pilot set; offered on the classic set)", (pg.locator(f"{P} [data-m=us]").count() == 0 and "licence of its clips could not be established" in txt and pg.evaluate("__ov.neuraxial.content.trainer") is False) if pilot else (pg.locator(f"{P} [data-m=us]").count() == 1 and pg.evaluate("__ov.neuraxial.content.trainer") is True), "pilot-original" if pilot else "legacy")
        ok(f"{tag}: no probe-handling assessment is claimed", "no probe handling is assessed" in txt)
        press(f"{P} [data-m=lab]"); ok(f"{tag}: the authors' labels can be shown", "labeled" in pg.get_attribute("#nxUs", "src")); pg.wait_for_timeout(300); shot("bay-1-labeled")
        press(f"{P} [data-m=seq]"); pg.wait_for_function("document.body.dataset.screen === 'hall' && !document.getElementById('wipe').className", timeout=60000); pg.wait_for_timeout(3500); shot("bay-2-sequence")
        st = pg.evaluate("({ bay: document.body.dataset.bay, worldShown: !document.getElementById('world').hidden, hallLeft: document.getElementById('hall').getBoundingClientRect().left, where: __ov.hall.learn.where, head: document.getElementById('hHead').innerText.slice(0, 40) })")
        ok(f"{tag}: the sequence opens at the stretcher: the room stays on screen" + (" beside the model" if w >= 900 else " behind the model (narrow screen: the model covers it)"), st["bay"] == "1" and st["worldShown"] and st["where"] == "regional" and (st["hallLeft"] > w * 0.3 if w >= 900 else True), json.dumps(st))
        pg.keyboard.press("Escape"); pg.wait_for_function(WORLD, timeout=60000); pg.wait_for_timeout(800)
        ok(f"{tag}: leaving the sequence returns to the room with the split removed", pg.evaluate("!document.body.dataset.bay && document.getElementById('hall').hidden"))
        ok(f"{tag}: no console errors", not errs, " | ".join(errs[:3])); b.close()
run("desktop", 1440, 900, 1, False)
if "--all" in sys.argv: run("tablet", 820, 1180, 2, True); run("phone", 390, 844, 3, True)
json.dump(R, open(f"{OUT}/neuraxial-results.json", "w"), indent=1); n = sum(r["pass"] for r in R); print(f"neuraxial_check: {n} of {len(R)} pass"); sys.exit(0 if n == len(R) else 1)
