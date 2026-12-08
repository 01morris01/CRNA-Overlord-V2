"""neuraxial_check.py: the procedure room (spinal case, rising block), the labor room (labor epidural) and the regional bay,
through the real UI, on the posed body.
     uv run --with playwright==1.65.2 --with numpy --with scipy python3 tools/neuraxial_check.py OUT_DIR tools/test-account.example.json [PORT] [--all] [--no-walk]
   Needs a server: python3 tools/dev_server.py 8241 (the checkout: classic content set), or the real server on a pilot export
   (OVERLORD_ROOT=<export> OVERLORD_PORT=8242 OVERLORD_DATA=<scratch> node server/overlord-server.mjs: pilot content set).

How the rooms are reached: at the desktop size the walker walks from the entrance to each room's station with W A S D and Q
(the route is planned on the walking code's own floor map, as tools/pilot_journey_check.py does) and presses E. At the tablet
and phone sizes (--all) the rooms are reached by the app's own direct routes (?go=procedure ...), touch walking being checked
by small_screen_check.py. --no-walk uses the direct routes at the desktop size too.

Every step is a click or tap on the panel's own buttons or on the markers laid over the body in the picture. Test setup, said
here: the account is signed in and given a character without the character screen; what an attempt holds is chosen for the
check with the console call __ov.neuraxial.testSeed(n) before the room's own start button is pressed (one part of the check
starts a case with no seed chosen and reads back the seed the app drew); the clock is advanced with the panel's own "Let n
minutes pass" buttons. The model's level, the body's joints and the camera are READ to compare with what the screen showed.
What it does not check: whether the content is clinically right (faculty), how the body looks (the owner), or a real device.
Exit code: non-zero when any line fails."""
import sys, json, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from auth_setup import ensure_account
OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = next((a for a in sys.argv[3:] if a.isdigit()), "8241"); B = f"http://127.0.0.1:{PORT}/world/"; R = []; os.makedirs(OUT, exist_ok=True)
WALK = "--no-walk" not in sys.argv
def ok(name, cond, detail=""):
    R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:500]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:300] if detail else ""), flush=True)
WORLD = "window.__ov && __ov.world && __ov.places && __ov.neuraxial && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
P = "#wPlace"; K = "__ov.neuraxial.case"; NX = "__ov.neuraxial"
ORDER = ["S1", "L5", "L4", "L3", "L2", "L1", "T12", "T11", "T10", "T9", "T8", "T7", "T6", "T5", "T4", "T3", "T2", "T1", "C8", "C7", "C6", "C5", "C4", "C3"]
SEEDS = """(async () => { const m = await import('/world/js/neuraxial_case.js'), out = {}; for (const kind of ['spinal', 'labor']) for (let s = 1; s < 400; s++) { const v = m.variantFor(kind, s); out[kind + ':' + v] ??= s; } return out; })()"""
BODY = """(() => { const b = __ov.neuraxial.body(); if (!b) return null; const W = (n) => { const o = b.poser.bones.get(n) || b.root.getObjectByName(n.replace(/\\./g, '')); const p = new (b.root.position.constructor)(); o.getWorldPosition(p); return [p.x, p.y, p.z]; };
  const hipL = W('upperleg01.L'), hipR = W('upperleg01.R'), c7 = W('neck01'), knee = W('lowerleg01.L'), foot = W('foot.L'), head = W('head');
  return { pose: b.pose, tilt: b.tiltDeg, hipY: (hipL[1] + hipR[1]) / 2, c7Y: c7[1], kneeY: knee[1], footY: foot[1], headY: head[1], trunkRise: c7[1] - (hipL[1] + hipR[1]) / 2, needle: b.needle.visible ? b.needleAt : null, view: __ov.neuraxial.view(), marks: __ov.neuraxial.marks() }; })()"""
def run(tag, w, h, dpr, mobile, walk):
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, is_mobile=mobile, has_touch=mobile, service_workers="block"); pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" and "404" not in m.text else None)
        ensure_account(B.split("/world/")[0], ACC)      # test setup over HTTP (tools/auth_setup.py)
        pg.goto(B + "blank.html"); pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
          const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'coat', colour: 'asmade' }; (st.game.prefs ||= {}).mouseLook = false; s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC["username"], ACC["password"]])
        def press(sel):
            loc = pg.locator(sel).first; loc.scroll_into_view_if_needed(); (loc.tap() if mobile else loc.click()); pg.wait_for_timeout(130)
        def a(action, arg=None): press(f'{P} [data-a="{action}"]' + (f'[data-arg="{arg}"]' if arg is not None else ''))
        def mark(mid):
            loc = pg.locator(f'#nxMarks [data-mark="{mid}"]'); (loc.tap() if mobile else loc.click()); pg.wait_for_timeout(160)
        said = lambda: pg.evaluate("document.querySelector('#nxSaid').innerText")
        stage = lambda: pg.evaluate(f"{K} && {K}.stage")
        body = lambda: pg.evaluate(BODY)
        unreachable = []; reached = [0]
        def reach(name):
            """Small screens: every control on the panel (outside a closed fold, which opens from its own visible summary) is shown, lies
            inside the screen once scrolled to, and is the element a tap at its center lands on. The drawing and the plot fit the panel."""
            bad = pg.evaluate("""(() => { const E = document.getElementById('wPlace'); if (!E || E.hidden) return []; const out = [];
              const ctl = [...E.querySelectorAll('button, select, input, summary, a[href]')].filter((el) => !el.closest('details:not([open]) > :not(summary)') && !(el.tagName !== 'SUMMARY' && el.closest('details:not([open])')));
              for (const el of ctl) { const id = (el.dataset.a || el.dataset.m || el.dataset.view || el.id || el.tagName) + (el.dataset.arg ? ':' + el.dataset.arg : '');
                if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') { out.push(id + ' not shown'); continue; }
                el.scrollIntoView({ block: 'center', inline: 'nearest' }); const r = el.getBoundingClientRect();
                if (r.width < 1 || r.height < 1) { out.push(id + ' has no size'); continue; }
                if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) { out.push(`${id} outside the screen (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)})`); continue; }
                const q = el.getClientRects()[0], hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);      /* first box: a link that wraps has a hole in the middle of its whole rectangle */ if (!hit || !(hit === el || el.contains(hit) || hit.contains(el) && hit.tagName === 'LABEL')) out.push(id + ' covered by ' + (hit ? hit.tagName + '.' + hit.className : 'nothing')); }
              for (const g of E.querySelectorAll('svg, canvas, img')) { const r = g.getBoundingClientRect(), pr = E.getBoundingClientRect(); if (r.width && (r.left < pr.left - 1 || r.right > pr.right + 1)) out.push('picture wider than the panel: ' + (g.id || g.className.baseVal || g.className || g.tagName)); }
              E.scrollTop = 0; return out; })()""")
            reached[0] += 1; unreachable.extend(f"{name}: {b}" for b in bad)
        def shot(name):
            pg.wait_for_timeout(700)
            if w < 900: reach(name)
            pg.screenshot(path=f"{OUT}/{tag}-{name}.jpg", type="jpeg", quality=82)
        def enter(key, go):
            """Reach a room's station: on foot with E at the desktop size, by the direct route otherwise."""
            if walk:
                from pilot_journey_check import Walker
                if pg.evaluate("document.body.dataset.screen") != "world" or not pg.evaluate(WORLD): pg.goto(B); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_timeout(2500)
                if pg.evaluate("__ov.places.isOpen()"): pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
                L = pg.evaluate("__ov.world.level.bounds"); wk = Walker(pg, [L[0], L[1], L[2], L[3]] if isinstance(L, list) else [L["x0"], L["z0"], L["x1"], L["z1"]])
                arrived, prompt, secs = wk.to_station(key); pg.wait_for_timeout(400); pg.keyboard.press("e"); pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=20000); pg.wait_for_timeout(1500)
                ok(f"{tag}: walked to the {key} station with W A S D and Q, pressed E, and the panel opened", arrived and pg.evaluate("__ov.places.isOpen()"), f"{wk.metres:.0f} m in {secs} s; prompt '{prompt[:40]}'")
            else:
                pg.goto(B + "?go=" + go); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=30000); pg.wait_for_timeout(2500)
        def reopen(key): pg.evaluate(f"__ov.places.close(); __ov.world.open('{key}')"); pg.wait_for_timeout(700)
        def begin(kind, seed):
            pg.evaluate(f"{NX}.testSeed({seed})"); a("start", kind); pg.wait_for_function(f"{K} && {K}.kind === '{kind}' && {NX}.body()", timeout=60000); pg.wait_for_timeout(2200)
        def setup(pos="sitting", space="L3-4", by_marks=True):
            a("monitors"); a("begin"); a("position", pos); pg.wait_for_timeout(900)
            if by_marks: mark("crestL"); mark("space:" + space)
            else: a("palpate"); pg.evaluate(f"document.querySelector('{P} .nx-fold').open = true"); press(f'{P} .nx-hit[data-arg="{space}"]')
            for sid in ["hat", "gloves", "prep", "drape", "tray"]: a("sterile", sid)
            a("local", "3")
        def needle(to, wrong_first=False):
            """Advance to a depth, naming each checkpoint (a wrong name first when asked). Returns how many checkpoints were asked."""
            asked = 0
            while pg.evaluate(f"{K}.S.depth") < to:
                a("advance")
                if pg.locator("#nxQuiz").count():
                    asked += 1; right = pg.evaluate(f"(async () => (await import('/world/data/neuraxial.js')).LAYERS[{K}.S.depth][0])()")
                    if wrong_first: a("nameLayer", "Skin")
                    a("nameLayer", right)
            return asked
        def level(sides=("L", "R")):
            top = "none"
            for seg in ORDER:
                pg.select_option("#nxPoint", seg); res = []
                for sd in sides: a("testAt", sd); res.append("does not feel cold" in said().split("\n")[-1] or "feels dull" in said().split("\n")[-1])
                if not all(res): break
                top = seg
            pg.select_option("#nxDeclare", top); a("declare"); return top
        saved = lambda: pg.evaluate("(async () => { const s = await import('/world/js/save.js'); const st = s.load(); return { n: (st.game.neuraxial.attempts || []).length, last: (st.game.neuraxial.attempts || []).at(-1) || null, current: st.game.neuraxial.current || null, learn: st.learning.attempts.filter(q => q.objective.startsWith('neuraxial.')).length, progress: st.game.progress }; })()")
        panel_low = lambda: pg.evaluate("(() => { const r = document.getElementById('wPlace').getBoundingClientRect(); return { top: r.top / innerHeight, fits: r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1 }; })()")
        shown_marks = lambda: pg.evaluate("[...document.querySelectorAll('#nxMarks button')].filter(b => b.style.display !== 'none').map(b => b.dataset.mark)")

        # ---------------- the procedure room
        enter("procedure", "procedure"); seeds = pg.evaluate(SEEDS); cset = pg.evaluate("(async () => (await (await import('/core/contentSet.js')).contentSet()).id)()")
        txt = pg.inner_text(P); shot("procedure-0-door")
        ok(f"{tag}: [{cset}] the procedure room says what works, what is approximated and what is not built, and offers two cases", "WORKS" in txt.upper() and "engineering assumptions" in txt and "Central line placement is not built" in txt and pg.locator(f'{P} [data-a=start]').count() == 2)
        booked = pg.evaluate("Object.values(__ov.periop.byId).filter(e => /^\\W*(spinal|subarachnoid)/i.test(e.anesthesia || '')).map(e => e.id)")
        off = pg.locator(f"{P} [data-notoffered]").all_inner_texts(); offered = pg.locator(f"{P} [data-sched]").count()
        ok(f"{tag}: [{cset}] every scheduled patient booked for a spinal is either offered or shown as not offered with the reason", offered + len(off) == len(booked) and all("not offered here" in t.lower() and len(t) > 60 for t in off), f"{len(booked)} booked: {offered} offered, {len(off)} not offered" + (": " + off[0].replace("\n", " ")[:150] if off else ""))
        if cset == "legacy": ok(f"{tag}: the scheduled cesarean patient is not offered the spinal model, and the reason names pregnancy", any("pregnancy" in t for t in off), (off or [""])[0][-160:])
        # --- an unseeded start: the app draws the seed and keeps it. The body's data is held back 4 s (a slow connection): the case's
        # panel must replace the door panel at once, and the patient's clock must not run until the body is there.
        pg.evaluate("(() => { const f = window.fetch; window.__nxSlow = f; window.fetch = (u, o) => (String(u).includes('/people/hero/p25.json') ? new Promise((r) => setTimeout(r, 4000)).then(() => f(u, o)) : f(u, o)); })()")
        a("start", "spinal"); pg.wait_for_timeout(600)
        early = pg.evaluate(f"({{starts: document.querySelectorAll('{P} [data-a=start]').length, clock: !!document.querySelector('{P} #nxClock'), stage: document.getElementById('wPlace').dataset.nxStage || null, body: !!{NX}.body(), t: {K} && {K}.runner ? {K}.now().t : null}})")
        pg.wait_for_timeout(1500); t2 = pg.evaluate(f"({{body: !!{NX}.body(), t: {K}.now().t}})"); pg.evaluate("window.fetch = window.__nxSlow")
        ok(f"{tag}: while the body is still loading the case's own panel is already up (no start buttons left) and the patient's clock waits", early["starts"] == 0 and early["clock"] and early["stage"] == "brief" and not early["body"] and not t2["body"] and t2["t"] == early["t"], json.dumps({**early, "later": t2}))
        pg.wait_for_function(f"{K} && {NX}.body()", timeout=60000); pg.wait_for_timeout(1500); cur = saved()["current"]; drawn = pg.evaluate(f"({{seed: {K}.seed, variant: {K}.variant}})")
        ok(f"{tag}: starting from the room's own button draws a seed, keeps it in the save, and the variant follows from it alone", cur and cur["seed"] == drawn["seed"] and cur["chosen"] is False and pg.evaluate(f"(async () => (await import('/world/js/neuraxial_case.js')).variantFor('spinal', {drawn['seed']}))()") == drawn["variant"], json.dumps(drawn))
        ok(f"{tag}: nothing on the panel says which variant was drawn", not any(wd in pg.inner_text(P).lower() for wd in ["variant", "failed", "spreads high", "typical block"]))
        pg.evaluate(f"{NX}.end()"); reopen("procedure")
        # --- a whole spinal, the typical block
        begin("spinal", seeds["spinal:typical"]); shot("spinal-1-brief"); bd = body()
        ok(f"{tag}: the case opens with the posed body lying flat on the stretcher, in the procedure room", bd and bd["pose"] == "supine" and abs(bd["trunkRise"]) < 0.2 and pg.evaluate("__ov.world.room === 'procedure'") and "fictional" in pg.inner_text(P).lower())
        ok(f"{tag}: the panel fits the screen" + (" and keeps to the lower part of it" if w < 900 else ""), panel_low()["fits"] and (panel_low()["top"] > 0.45 if w < 900 else True), json.dumps(panel_low()))
        a("begin"); ok(f"{tag}: it will not begin before the monitors are on", stage() == "brief"); a("monitors"); a("coload"); a("begin")
        a("position", "supine"); ok(f"{tag}: lying on the back is refused for the needle", stage() == "position"); ok(f"{tag}: the position step says the body is a stand-in", "stand-in" in pg.inner_text(P))
        a("position", "sitting"); pg.wait_for_timeout(1200); bd = body(); shot("spinal-2-sitting-back")
        ok(f"{tag}: choosing sitting sits the body up on the stretcher edge: trunk upright, hips on the mattress, knees bent over the side", bd["pose"] == "sitting" and bd["trunkRise"] > 0.4 and 0.75 < bd["hipY"] < 1.0 and bd["footY"] < bd["kneeY"] - 0.25 and bd["headY"] > bd["c7Y"], json.dumps({k: round(v, 2) for k, v in bd.items() if isinstance(v, float)}))
        ok(f"{tag}: the camera is behind the patient and the back carries two crest markers and four unnamed space markers", bd["view"] == "back" and sorted(bd["marks"]) == sorted(["crestL", "crestR", "space:L1-2", "space:L2-3", "space:L3-4", "space:L4-5"]) and len(shown_marks()) == 6 and all("L" not in t for t in pg.locator('#nxMarks .gap').all_inner_texts()), f"shown {len(shown_marks())}")
        gy = pg.evaluate("(() => { const b = __ov.neuraxial.body().back(); return { l45: b.gaps['L4-5'].y, l34: b.gaps['L3-4'].y, l12: b.gaps['L1-2'].y, crest: (b.crestL.y + b.crestR.y) / 2, l4: b.sp.L4.y, l5: b.sp.L5.y, l3: b.sp.L3.y }; })()")
        ok(f"{tag}: on the back the spaces run upward from L4-5 to L1-2 and the crest line lies at L4, between the L4-5 and L3-4 spaces", gy["l45"] < gy["l34"] < gy["l12"] and gy["l45"] < gy["crest"] < gy["l34"] and abs(gy["crest"] - gy["l4"]) < 0.03, json.dumps({k: round(v, 3) for k, v in gy.items()}))
        mark("space:L1-2"); ok(f"{tag}: tapping the highest space on the body is refused with the reason", stage() == "landmarks" and "spinal cord" in said())
        mark("crestR"); ok(f"{tag}: tapping a crest marker palpates: the line is drawn on the body and the sourced numbers appear", pg.evaluate(f"{K}.S.crests") and "86.7%" in pg.inner_text(P)); shot("spinal-3-crests")
        mark("space:L3-4"); ok(f"{tag}: tapping the L3-4 marker on the body is accepted", stage() == "sterile" and pg.evaluate(f"{K}.S.space") == "L3-4")
        for sid in ["hat", "gloves", "prep", "drape", "tray"]: a("sterile", sid)
        a("local", "3"); pg.wait_for_timeout(900); bd = body()
        ok(f"{tag}: the needle step shows a needle at the chosen space in a close view, not yet in the skin", stage() == "needle" and bd["needle"] and bd["needle"]["gapName"] == "L3-4" and bd["needle"]["mm"] < 0 and bd["view"] == "needle")
        a("advance"); a("advance"); d1 = body()["needle"]["mm"]; a("advance"); d2 = body()["needle"]["mm"]; shot("spinal-4-needle-checkpoint")
        ok(f"{tag}: advancing moves the 3D needle deeper and the depth readout follows", d2 > d1 > 0 and f"Tip {round(d2)} mm" in pg.inner_text("#nxDepth"), f"{d1} -> {d2} mm")
        ok(f"{tag}: at a checkpoint the layer must be named: no advance button, eight choices, and no layer name on the panel yet", pg.locator("#nxQuiz").count() == 1 and pg.locator(f'{P} [data-a="advance"]').count() == 0 and pg.locator(f'{P} [data-a="nameLayer"]').count() == 8 and pg.inner_text(f"{P} .nx-layers").count("Not named yet") == 3)
        a("nameLayer", "Skin"); ok(f"{tag}: a wrong name is recorded and asked again", pg.locator("#nxQuiz").count() == 1 and pg.evaluate(f"{K}.S.layerAnswers.length") == 1 and "It is not" in said())
        a("nameLayer", "Supraspinous ligament"); ok(f"{tag}: the right name is shown on the panel and the needle can go on", pg.locator("#nxQuiz").count() == 0 and "Supraspinous ligament" in pg.inner_text(f"{P} .nx-layers"))
        asked = 1 + needle(7)
        ok(f"{tag}: three checkpoints are asked on the way to the subarachnoid space", asked == 3 and pg.evaluate(f"{K}.S.depth") == 7, asked)
        a("checkCsf"); ok(f"{tag}: free flow of fluid at the endpoint opens the dose", stage() == "dose" and "7.5 mg for lower-extremity" in pg.inner_text(P)); a("inject", "12")
        ok(f"{tag}: the dose is given to the engine's intrathecal route", stage() == "care" and pg.evaluate(f"{K}.runner.nx.hasIntrathecalBlock"))
        a("wait", "1"); a("lie", "supine"); pg.wait_for_timeout(1500); bd = body(); shot("spinal-5-supine")
        ok(f"{tag}: laying the patient flat lays the body flat and puts the sensory test points on it, both sides", bd["pose"] == "supine" and abs(bd["trunkRise"]) < 0.2 and len(bd["marks"]) == 48 and bd["view"].startswith("exam"))
        a("wait", "5"); a("wait", "5"); press(f'{P} [data-view="examTrunk"]'); pg.wait_for_timeout(1000); shown = shown_marks(); shot("spinal-6-exam-trunk")
        ok(f"{tag}: the chest-and-abdomen view shows the trunk points of both sides clear of the panel", sum(1 for m in shown if m.startswith("pt:T")) >= (10 if w >= 900 else 8), f"{len(shown)} shown")
        truth = pg.evaluate(f"{K}.truth()"); below = ORDER[:ORDER.index(truth['point']) + 1] if truth["point"] != "none" else []; above = ORDER[ORDER.index(truth['point']) + 2:] if truth["point"] != "none" else ORDER
        lo = next((m for m in shown if m.split(":")[1] in below), None); hi = next((m for m in shown if m.split(":")[1] in above), None)
        if lo: mark(lo)
        c_lo = pg.get_attribute(f'#nxMarks [data-mark="{lo}"]', "class") if lo else ""; t_lo = said().split("\n")[-1]
        if hi: mark(hi)
        c_hi = pg.get_attribute(f'#nxMarks [data-mark="{hi}"]', "class") if hi else ""; t_hi = said().split("\n")[-1]
        ok(f"{tag}: a point on the body below the model's level feels blocked and one above it feels normal, and the markers take the result", "blocked" in c_lo and "normal" in c_hi and "does not feel cold" in t_lo and "Cold, the same" in t_hi, f"model {truth['sensorySegment']}; {lo} then {hi}")
        top = level(); truth = pg.evaluate(f"{K}.truth()"); decl = pg.evaluate(f"{K}.S.declared.at(-1)")
        ok(f"{tag}: testing both sides up the body finds the model's own segment, not a coarse one", top == truth["point"] == truth["sensorySegment"] and decl["tested"] and decl["right"], f"screen {top}; model {truth['sensorySegment']} ({truth['sensoryLevel']:.1f})")
        a("motorTest"); a("declareBromage", str(truth["bromage"])); a("cuff"); a("surgeon")
        t0 = pg.evaluate(f"{K}.now().t"); pg.wait_for_timeout(2200); t1 = pg.evaluate(f"{K}.now().t"); ok(f"{tag}: the patient's clock runs while the panel is open", 1.2 < t1 - t0 < 4, f"{t1 - t0:.1f} s")
        mon = pg.evaluate("(() => { const cl = __ov.exhibits.clinical, st = __ov.world.stations.find(s => s.key === 'procedure'); const sp = Object.values(cl.spots).find(s => Math.hypot(s.at.x - st.table[0], s.at.z - st.table[1]) < 4.5 && s.data); return sp ? sp.data : null; })()")
        ok(f"{tag}: the room's own monitor shows the engine, marked live and simulated", mon and mon.get("live") and abs(mon["hr"] - pg.evaluate(f"{K}.now().hr")) <= 2)
        for _ in range(3): a("wait", "60")
        top2 = level(); ok(f"{tag}: a repeat check three hours on finds the block lower on the body (regression from the engine)", top2 == "none" or ORDER.index(top2) < ORDER.index(top), f"{top} -> {top2}")
        a("finish"); pg.wait_for_timeout(600); shot("spinal-7-debrief"); txt = pg.inner_text(P); sv = saved()
        ok(f"{tag}: the debrief shows what the attempt held, the needle checkpoints, the plot, the actions, the level table and 16 checklist items", "What this attempt held" in txt and "A typical block" in txt and pg.locator("#nxLayers").count() == 1 and pg.locator("#nxPlot svg path").count() == 3 and pg.locator("#nxCheck li").count() == 16 and pg.locator(f"{P} .nx-table tr").count() >= 3)
        ok(f"{tag}: the debrief says it is practice evidence, an AI draft and not faculty-reviewed", "not a grade" in txt.lower() and "AI draft" in txt and "No faculty member has reviewed" in txt)
        ok(f"{tag}: the attempt is saved with its seed, its variant and its checklist; only the refused space costs an item", sv["last"]["kind"] == "spinal" and sv["last"]["seed"] == seeds["spinal:typical"] and sv["last"]["variant"] == "typical" and sv["last"]["doseMg"] == 12 and len(sv["last"]["checklist"]) == 16 and [c["id"] for c in sv["last"]["checklist"] if c["met"] is False] == ["space"], f"{sv['last']['met']} of {sv['last']['of']}; not met {[c['id'] for c in sv['last']['checklist'] if c['met'] is False]}")
        ok(f"{tag}: the debrief fits: it scrolls inside the panel and nothing spills sideways", panel_low()["fits"] and pg.evaluate("(() => { const e = document.getElementById('wPlace'); return e.scrollHeight > e.clientHeight ? getComputedStyle(e).overflowY !== 'visible' : true; })()"))
        # --- the block that does not develop, recognized by examination
        a("again"); pg.wait_for_function(f"{K} && {K}.stage === 'brief'"); pg.evaluate(f"{NX}.end()"); reopen("procedure"); begin("spinal", seeds["spinal:failed"]); setup("lateral"); bd = body(); shot("failed-1-lateral")
        ok(f"{tag}: choosing the side-lying position lays the body on its side", bd["pose"] == "lateral" and abs(bd["trunkRise"]) < 0.25 and stage() == "needle")
        needle(7); a("checkCsf"); a("inject", "7.5"); a("lie", "supine"); a("wait", "5"); a("wait", "5"); none = level(); a("motorTest"); a("declareBromage", "0"); a("failedTold"); a("finish"); pg.wait_for_timeout(500); sv = saved(); c = {q["id"]: q["met"] for q in sv["last"]["checklist"]}
        ok(f"{tag}: a block that did not develop is found on the body as no block, and recognizing it is what is credited", none == "none" and sv["last"]["variant"] == "failed" and c["failed"] is True and c["levelRight"] is True and "did not develop" in pg.inner_text("#nxVariant"), json.dumps({k: c[k] for k in ("failed", "level", "levelRight", "motor", "recovery")}))
        pg.evaluate(f"{NX}.end()"); reopen("procedure")
        # --- the rising block: tilt on the body, recognition from the level
        begin("rising", 5); pg.wait_for_timeout(1500); bd = body(); pc = pg.evaluate("(() => { const cl = __ov.exhibits.clinical, st = __ov.world.stations.find(s => s.key === 'procedure'); const k = Object.entries(cl.pieces).filter(([n]) => /^eq_stretcher/.test(n)).map(([, o]) => o).sort((a, b) => Math.hypot(a.position.x - st.table[0], a.position.z - st.table[1]) - Math.hypot(b.position.x - st.table[0], b.position.z - st.table[1]))[0]; const q = (k.userData.nxTop || k).quaternion; return 2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180 / Math.PI; })()"); shot("rising-0-head-down")
        ok(f"{tag}: the rising case opens head-down: the body and the stretcher are tilted with the head lower than the feet", stage() == "care" and bd["pose"] == "supine" and bd["tilt"] == 12 and bd["headY"] < bd["footY"] - 0.1 and pc > 5 and bd["view"] == "tilt", f"head {bd['headY']:.2f} m, feet {bd['footY']:.2f} m, stretcher turned {pc:.0f} degrees")
        first = level(); a("lie", "supine"); pg.wait_for_timeout(900); bd = body(); ok(f"{tag}: leveling the stretcher levels the body in the picture", bd["tilt"] == 0 and abs(bd["headY"] - bd["footY"]) < 0.15)
        a("lie", "head_up"); pg.wait_for_timeout(600); bu = body(); a("lie", "supine"); ok(f"{tag}: head-up tilt raises the head above the feet", bu["tilt"] == -12 and bu["headY"] > bu["footY"] + 0.1)
        helped = False
        for i in range(14):
            a("wait", "1"); v = pg.evaluate(f"({{...{K}.now(), hypo: {K}.S.hypoAt !== null, sbp0: {K}.S.baseline.sbp}})")
            if v["hypo"] and v["sbp"] < 0.8 * v["sbp0"]: a("treat", "ephedrine" if v["hr"] < 62 else "phenylephrine")
            if v["hr"] < 50: a("treat", "atropine")
            if v["signs"] and not helped: helped = True; shot("rising-1-signs"); level(); a("help"); a("oxygen"); a("treat", "fluid")
            if v["rr"] < 6: a("assist")
        sign_txt = pg.evaluate(f"{K}.log.filter(e => e.kind === 'patient').map(e => e.text).join(' | ')"); hi = pg.evaluate(f"({{highAt: {K}.S.highAt, peak: {K}.S.peak, eph: {K}.S.ephedrineMg, maxMap: Math.max(...{K}.samples.map(q => q.map)), map0: {K}.S.baseline.dbp + ({K}.S.baseline.sbp - {K}.S.baseline.dbp) / 3}})")
        ok(f"{tag}: the patient reports difficult breathing or tingling hands only once the model's level is at or above T1", helped and hi["highAt"] is not None and hi["peak"] >= 21 and ("deep breath" in sign_txt or "tingling" in sign_txt), sign_txt[:150])
        ok(f"{tag}: treating only while the pressure is low does not drive the pressure far above baseline", hi["maxMap"] < 1.25 * hi["map0"], f"highest MAP {hi['maxMap']} (baseline {hi['map0']:.0f}); ephedrine {hi['eph']} mg")
        a("finish"); pg.wait_for_timeout(500); shot("rising-2-debrief"); sv = saved(); c = {q["id"]: q["met"] for q in sv["last"]["checklist"]}
        ok(f"{tag}: recognizing and treating the high block is credited from the timeline, and the debrief says the model is extrapolating", c.get("high") is True and c.get("hypotension") is True and c.get("tilt") is True and "Outside the model's range" in pg.inner_text("#nxVariant"), json.dumps(c))
        pg.evaluate(f"{NX}.end(); __ov.places.close()")

        # ---------------- the labor room: the FIRST labor attempt on this save draws a catheter in the cerebrospinal fluid
        enter("labor", "labor"); txt = pg.inner_text(P); shot("labor-0-door")
        ok(f"{tag}: the labor room states that no fetal physiology is modeled, at the door", "No fetal physiology is modeled" in txt and "adult" in txt)
        ok(f"{tag}: no labor attempt exists yet on this save", pg.evaluate("__ov.state.game.neuraxial.attempts.filter(q => q.kind === 'labor').length") == 0)
        begin("labor", seeds["labor:intrathecal"]); shot("labor-1-brief")
        ok(f"{tag}: the labor case opens at the bed with an adult patient and repeats the fetal statement", "29 y" in pg.inner_text(P).lower() and "No fetal physiology is modeled" in pg.inner_text(P) and pg.evaluate("__ov.world.room === 'labor'") and pg.evaluate(f"{K}.patient.profile.ageYears >= 18"))
        ok(f"{tag}: the first labor attempt can hold the catheter in the cerebrospinal fluid, from its seed", pg.evaluate(f"{K}.catheter") == "intrathecal" and pg.evaluate(f"{K}.seed") == seeds["labor:intrathecal"])
        setup("sitting", by_marks=(w >= 900)); bd = body(); shot("labor-2-needle"); ok(f"{tag}: sitting for the epidural sits the body on the bed edge, and the needle is the epidural needle", bd["pose"] == "sitting" and bd["trunkRise"] > 0.4 and bd["needle"]["kind"] == "epidural")
        a("lossOfResistance"); ok(f"{tag}: loss of resistance is not found before the ligament", stage() == "needle")
        asked = needle(5); a("lossOfResistance"); shot("labor-3-catheter"); ok(f"{tag}: two checkpoints are asked, then loss of resistance at the epidural space opens the catheter step", asked == 2 and stage() == "catheter")
        a("thread", "5"); ok(f"{tag}: the needle cannot come out while the catheter tip is still inside it (the button is disabled)", pg.locator(f'{P} [data-a="needleOut"]').is_disabled() and pg.evaluate(f"{K}.S.needleOut") is False)
        a("thread", "5"); a("thread", "1"); a("thread", "-1"); cath = pg.inner_text("#nxCath").replace("\n", " "); ok(f"{tag}: the catheter is threaded by marks: 10 cm at the hub with the needle at 5 cm leaves 5 cm in the space", "10 cm" in cath and "in the space: 5 cm" in cath, cath)
        a("needleOut"); a("aspirate"); asp = said().split("\n")[-1]; ok(f"{tag}: aspiration gives an equivocal return of clear fluid (it does not announce the answer)", "clear fluid" in asp and "could be saline" in asp, asp)
        a("testDose"); a("wait", "1"); a("testCheck", "hr"); a("wait", "1"); a("wait", "1"); a("wait", "1"); a("testCheck", "legs"); legs = said().split("\n")[-1]; eng = pg.evaluate(f"({{block: {K}.runner.nx.hasIntrathecalBlock && {K}.runner.nx.isBlocked('S1'), bromage: {K}.truth().bromage}})")
        ok(f"{tag}: the test dose response is the engine's: drug in the cerebrospinal fluid gives numb buttocks within minutes, and heavy legs only if the model's motor block has begun", "numb" in legs and eng["block"] and (("cannot lift" in legs) == (eng["bromage"] >= 1)), legs)
        a("readTest", "intrathecal"); a("wait", "5"); a("finish"); pg.wait_for_timeout(500); shot("labor-4-debrief"); sv = saved(); c = {q["id"]: q["met"] for q in sv["last"]["checklist"]}
        ok(f"{tag}: recognition is what is scored: reading the test dose correctly and giving no bolus is credited, on the first attempt", sv["last"]["kind"] == "labor" and sv["last"]["variant"] == "intrathecal" and c["testRead"] is True and c["test"] is True and c["increments"] is True and c["depth"] is True and c["aspirate"] is True and sv["progress"].get("laborEpiduralDone") is True, json.dumps(c))
        ok(f"{tag}: no fetal value is in the saved record or on the debrief", "fetal heart" not in pg.inner_text(P).lower() and "fetal" not in json.dumps(sv["last"]).lower())
        # --- the epidural catheter: increments and a level on the body
        a("again"); pg.wait_for_function(f"{K} && {K}.stage === 'brief'"); pg.evaluate(f"{NX}.end()"); reopen("labor"); begin("labor", seeds["labor:epidural"]); setup("sitting", by_marks=False); needle(5); a("lossOfResistance"); a("thread", "5"); a("thread", "5"); a("needleOut"); a("aspirate")
        ok(f"{tag}: the test-dose step explains why an intravascular catheter is not offered", "intravascular catheter is not offered" in pg.inner_text(P))
        a("testDose"); a("wait", "1"); a("testCheck", "hr"); a("wait", "1"); a("wait", "1"); a("wait", "1"); a("testCheck", "legs"); ok(f"{tag}: an epidural catheter leaves the legs moving after the test dose", "lifts both legs" in said()); a("readTest", "epidural")
        for i in range(3): a("bolus", "0.125,5"); a("wait", "5")
        a("wait", "5"); a("wait", "5"); a("lie", "supine"); a("cuff"); lt = level(); tr = pg.evaluate(f"{K}.truth()"); shot("labor-5-level")
        ok(f"{tag}: three 5 mL increments give a level on the body that is the model's own segment", lt == tr["point"] == tr["sensorySegment"] and lt in ("T12", "T11", "T10", "T9", "T8"), f"screen {lt}; model {tr['sensorySegment']}")
        if pg.evaluate(f"{K}.S.hypoAt !== null && {K}.S.hypoTreatedAt === null"): a("treat", "phenylephrine")
        a("finish"); pg.wait_for_timeout(500); sv = saved(); ok(f"{tag}: the epidural attempt is saved with every applicable item met", sv["last"]["variant"] == "epidural" and sv["last"]["met"] == sv["last"]["of"], f"{sv['last']['met']} of {sv['last']['of']}; not met {[c['id'] for c in sv['last']['checklist'] if c['met'] is False]}")
        pg.evaluate(f"{NX}.end(); __ov.places.close()")

        # ---------------- the regional bay
        enter("regional", "bay"); txt = pg.inner_text(P); shot("bay-0")
        ok(f"{tag}: the bay has a figure on the stretcher and shows the recorded picture with its source, licence and 'not live'", pg.evaluate("!!__ov.neuraxial.figure.regional") and "Recorded image" in txt and "Beals" in txt and "CC BY 4.0" in txt and "not live" in txt and pg.evaluate("document.getElementById('nxUs').naturalWidth") == 588)
        ok(f"{tag}: the unit's screen in the room carries the recorded picture, not the probe-in-air drawing", pg.evaluate("!!__ov.exhibits.clinical.recorded && __ov.exhibits.clinical.recorded.img.naturalWidth === 588"))
        pilot = cset == "pilot-original"
        ok(f"{tag}: [{cset}] the clip trainer follows the content set (absent, with the reason, on the pilot set; offered on the classic set)", (pg.locator(f"{P} [data-m=us]").count() == 0 and "licence of its clips could not be established" in txt and pg.evaluate("__ov.neuraxial.content.trainer") is False) if pilot else (pg.locator(f"{P} [data-m=us]").count() == 1 and pg.evaluate("__ov.neuraxial.content.trainer") is True))
        ok(f"{tag}: no probe-handling assessment is claimed", "no probe handling is assessed" in txt)
        press(f"{P} [data-m=lab]"); ok(f"{tag}: the authors' labels can be shown", "labeled" in pg.get_attribute("#nxUs", "src"))
        press(f"{P} [data-m=seq]"); pg.wait_for_function("document.body.dataset.screen === 'hall' && !document.getElementById('wipe').className", timeout=60000); pg.wait_for_timeout(3500); shot("bay-2-sequence")
        st = pg.evaluate("(() => { const r = document.getElementById('hall').getBoundingClientRect(); return { bay: document.body.dataset.bay, worldShown: !document.getElementById('world').hidden, left: r.left, top: r.top, where: __ov.hall.learn.where }; })()")
        ok(f"{tag}: the sequence opens at the stretcher and the room stays on screen: beside the model on a wide screen, above it on a narrow one", st["bay"] == "1" and st["worldShown"] and st["where"] == "regional" and (st["left"] > w * 0.3 if w >= 900 else st["top"] > h * 0.25), json.dumps(st))
        pg.keyboard.press("Escape"); pg.wait_for_function(WORLD, timeout=60000); pg.wait_for_timeout(800)
        ok(f"{tag}: leaving the sequence returns to the room with the split removed", pg.evaluate("!document.body.dataset.bay && document.getElementById('hall').hidden"))
        if w < 900: ok(f"{tag}: under 900 px every control on the panel is shown, reachable by scrolling and not covered, and the drawings and the plot fit, at each of the {reached[0]} steps photographed", reached[0] >= 15 and not unreachable, "; ".join(unreachable[:6]))
        ok(f"{tag}: no console errors", not errs, " | ".join(errs[:3])); b.close()
ONLY = next((a.split("=", 1)[1].split(",") for a in sys.argv if a.startswith("--only=")), None)      # --only=phone,tablet: those sizes alone
SIZES = [("desktop", 1440, 900, 1, False, WALK)] + ([("tablet", 820, 1180, 2, True, False), ("phone", 390, 844, 3, True, False)] if "--all" in sys.argv or ONLY else [])
for sz in SIZES:
    if not ONLY or sz[0] in ONLY: run(*sz)
json.dump(R, open(f"{OUT}/neuraxial-results.json", "w"), indent=1); n = sum(r["pass"] for r in R); print(f"neuraxial_check: {n} of {len(R)} pass"); sys.exit(0 if n == len(R) else 1)
