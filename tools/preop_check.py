"""preop_check.py: the pre-op assessment sheet at a bay, done in full on two patients, on an EMULATED phone.
     uv run --with playwright python3 tools/preop_check.py OUT_DIR tools/test-account.example.json PORT [p61,p65]

Owner's phone test, 28 Nov 2026 (docs: crna-builds overlord-pilot TASKS.md row 27): "The pre anesthesia assessment is hard to
navigate and only lets you scroll if you open in a new window. The pre op interview doesn't work ... I see no place to add a
preop assessment and it being graded." The bay's main button now opens world/js/preop_ui.js: chart, a scripted interview
answered from the chart (no AI key needed), an assessment form, and a graded debrief whose every criterion is labelled
sourced / engineering assumption / needs faculty.

At 871x553 landscape and 390x844 portrait (DPR 3, touch, mobile), in Chrome's emulation on this computer, for each of two
patients (pilot set: p61 and p65 by default; another set: the first two in its bays), with taps and typing:
  * the bay's first (white) button opens the sheet over the building, in this page: no iframe, no second window
  * every step's body scrolls inside itself with a touch swipe while the page itself stays put; nothing is wider than the screen
  * every visible control in the sheet is at least 44 x 44 CSS px; with safe areas set (bottom 34 px, sides 47 px) the head and
    foot controls stay clear of them
  * the interview says, before the first question, that the AI patient is off on this server when it is; every answer shown is
    the chart's own field (compared with world/js/preop_core.js answer() for the same chart); the airway exam shows the chart's
  * the assessment cannot be submitted half-filled and says what is missing; filled and submitted, the debrief shows the score,
    every criterion with its labels (all three kinds appear) and the sources; the attempt is in the save, reaches the server's
    copy of the save, and (pilot set) the server has the plan on record; the bay then says the assessment is in and the bedside
    decision (pilot set) or the operating room (other sets) is open
  * no console error and no failed request
Emulation is not a real device: it says nothing about iOS WebKit's own scrolling, a real keyboard, or a real notch.
Exit 0 only when every check passes. Results: OUT_DIR/preop_check.json and screenshots OUT_DIR/*.png."""
import sys, os, json, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8091"; WANT = sys.argv[4].split(",") if len(sys.argv) > 4 else None
ORIGIN = f"http://127.0.0.1:{PORT}"; B = ORIGIN + "/world/"; os.makedirs(OUT, exist_ok=True); R = []
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1"
WORLD = "window.__ov && __ov.world && __ov.places && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
def ok(name, cond, detail=""):
    R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:900]}); print(("PASS " if cond else "FAIL ") + name + ("" if cond else " :: " + str(detail)[:400]), flush=True); return bool(cond)
def api(path, token=None):
    req = urllib.request.Request(ORIGIN + path, headers={"authorization": "Bearer " + token} if token else {})
    try:
        with urllib.request.urlopen(req, timeout=15) as r: return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e: return e.code, {}
    except Exception as e: return 0, {"error": str(e)}

# every visible control in the sheet, with its size; controls smaller than 44 x 44 CSS px are listed
SMALL = """() => [...document.querySelectorAll('#preop button, #preop input, #preop textarea, #preop select, #preop summary, #preop a')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
  .map((e) => { const r = e.getBoundingClientRect(); return { t: (e.dataset.q || e.dataset.tab || e.dataset.f || e.name || e.textContent || e.tagName).trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) }; }).filter((x) => x.w < 44 || x.h < 44)"""
# what scrolls in the current step: the body, or (interview, wide) its two columns
SCROLLERS = """() => { const q = (s) => document.querySelector(s); const cand = ['#preop .pre-body', '#preop .pre-qs', '#preop .pre-log'].map(q).filter((e) => e && e.getClientRects().length);
  return cand.filter((e) => { const cs = getComputedStyle(e); return /(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 4; }).map((e) => { const r = e.getBoundingClientRect(); return { sel: e.classList.contains('pre-body') ? '#preop .pre-body' : '#preop .' + e.classList[0], x: r.left + r.width / 2, y: r.top + r.height * 0.7, h: r.height, top: e.scrollTop, max: e.scrollHeight - e.clientHeight }; }); }"""

def swipe(pg, cdp, label, tag):
    """A touch swipe up over each thing that should scroll in this step: it must move, and the page must not."""
    sc = pg.evaluate(SCROLLERS); moved = []
    for s in sc:
        cdp.send("Input.synthesizeScrollGesture", {"x": int(s["x"]), "y": int(s["y"]), "yDistance": -int(min(s["h"] * 0.5, 260)), "gestureSourceType": "touch", "speed": 900}); pg.wait_for_timeout(500)
        after = pg.evaluate("(sel) => document.querySelector(sel).scrollTop", s["sel"]); moved.append((s["sel"], s["top"], after))
    page = pg.evaluate("[document.scrollingElement.scrollTop, document.scrollingElement.scrollLeft, document.querySelector('#preop').getBoundingClientRect().top]")
    ok(f"{tag} {label}: what is taller than the screen scrolls inside itself with a touch swipe, and the page stays put", all(a > b for _, b, a in moved) and page == [0, 0, 0], {"moved": moved, "page": page})
    wide = pg.evaluate("() => { const e = document.getElementById('preop'); return [...e.querySelectorAll('*')].filter((x) => { const r = x.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).slice(0, 5).map((x) => x.className || x.tagName); }")
    ok(f"{tag} {label}: nothing in the sheet is wider than the screen", not wide and pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), wide)
    small = pg.evaluate(SMALL); ok(f"{tag} {label}: every visible control is at least 44 x 44 CSS px", not small, small[:8])
    return moved

def one_patient(pg, ctx, cdp, tag, pid, shot, token, setid):
    L = f"{tag} {pid}"
    pg.evaluate("(id) => __ov.periop.setBay(1, id)", pid); pg.wait_for_timeout(600)
    pg.evaluate("(id) => { const r = (__ov.state.game.or.preop || {})[id]; if (r) r.draft = null; }", pid)      # setup: a fresh draft (a second run with the same account starts from an empty form; attempts are kept)
    pg.evaluate("__ov.periop.open.bay1()"); pg.wait_for_timeout(700)
    before = pg.evaluate("(id) => ((__ov.state.game.or.preop || {})[id] || { attempts: [] }).attempts.length", pid)
    first = pg.evaluate("(() => { const b = document.querySelector('#wPlace button.row.go'); return b ? { m: b.dataset.m, text: b.innerText } : null; })()")
    shot("1-bay")
    ok(f"{L}: the bay's first button is the pre-op assessment", first and first["m"] == "preop", first)
    ok(f"{L}: the classic Student Workstation is still offered, as a second choice", pg.query_selector('#wPlace [data-m="desk"]') is not None)
    pages = len(ctx.pages)
    pg.tap('#wPlace [data-m="preop"]'); pg.wait_for_selector("#preop:not([hidden]) .pre-body", timeout=15000); pg.wait_for_timeout(500)
    ok(f"{L}: the sheet opens in this page over the building: no iframe, no new window, the building paused", len(ctx.pages) == pages and pg.query_selector("#preop iframe") is None and pg.evaluate("document.body.dataset.preop") == pid, {"pages": len(ctx.pages)})
    chart = pg.evaluate("(id) => import('/world/js/cases.js').then((m) => m.loadChart(id))", pid)
    # ---- 1. chart
    shot("2-chart")
    for sec in ["allergies", "meds", "labs", "notes"]:
        el = pg.query_selector(f'#preop .pre-sec[data-sec="{sec}"] summary')
        if el: el.tap(); pg.wait_for_timeout(150)
    seen = pg.evaluate("(id) => __ov.state.game.or.preop[id].draft.seen", pid)
    ok(f"{L}: chart sections open in place by tapping and are remembered as seen", all(s in seen for s in ["allergies", "meds", "labs"]), seen)
    swipe(pg, cdp, "chart", L); shot("3-chart-scrolled")
    # ---- 2. interview
    pg.tap('#preop [data-tab="interview"]'); pg.wait_for_timeout(400)
    pg.wait_for_function("document.querySelector('#preop .pre-ai').dataset.ai !== 'checking'", timeout=10000)
    ai = pg.evaluate("(() => { const x = document.querySelector('#preop .pre-ai'); return { ai: x.dataset.ai, text: x.innerText }; })()")
    feat = pg.evaluate("fetch('/api/features').then((r) => r.json()).catch(() => ({}))")
    if feat.get("patientChat") in ("local-model", "cloud"): ok(f"{L}: the AI patient is on this server and is offered as a labelled extra", ai["ai"] == "on" and "Extra" in ai["text"], ai)
    else: ok(f"{L}: before the first question the sheet says the AI patient is off on this server and why (J8), and that answers come from the chart", ai["ai"] == "off" and "off on this server" in ai["text"] and "J8" in ai["text"] and "from this patient's chart" in ai["text"], ai)
    asked = ["allergies", "npo", "meds", "anesthesia", "family", "history", "nurse"]
    for q in asked + ["__exam"]:
        pg.locator(f'#preop [data-q="{q}"]').tap(); pg.wait_for_timeout(250)
    shot("4-interview")
    shown = pg.evaluate("""async ([chart, ids]) => { const m = await import('/world/js/preop_core.js'); const lis = [...document.querySelectorAll('#preop .pre-turns > li')];
        return ids.map((id) => { const want = m.answer(chart, id); const li = lis.find((x) => x.querySelector('.pre-q') && x.querySelector('.pre-q').textContent === want.ask); return { id, ok: !!li && li.innerText.includes(want.text), want: want.text.slice(0, 80) }; }); }""", [chart, asked])
    ok(f"{L}: each of {len(asked)} questions is answered with the chart's own words, and the field is named", all(x["ok"] for x in shown) and pg.evaluate("[...document.querySelectorAll('#preop .pre-turns .pre-from')].length") >= len(asked), shown)
    exam = pg.evaluate("(() => { const e = document.querySelector('#preop .pre-turn.exam'); return e ? e.innerText : ''; })()")
    mp = (((chart or {}).get("preop") or {}).get("airway_exam") or {}).get("mallampati")
    ok(f"{L}: the airway exam shows the chart's recorded findings", (mp and ("Mallampati class" in exam and mp in exam)) or (not mp and "No airway exam is recorded" in exam), exam[:200])
    swipe(pg, cdp, "interview", L); shot("5-interview-scrolled")
    # ---- 3. assessment
    pg.tap('#preop [data-tab="assess"]'); pg.wait_for_timeout(400)
    ok(f"{L}: an empty assessment cannot be submitted, and the foot says what is missing", pg.evaluate("document.querySelector('#preop [data-pre=next]').disabled") and "Still needed" in pg.inner_text("#preop .pre-state"), pg.inner_text("#preop .pre-state"))
    al = [a[0] for a in (chart.get("allergies") or []) if isinstance(a, list)]; pre = chart.get("preop") or {}
    import re
    t = lambda s: " ".join(re.findall(r"\d{1,2}/\d{1,2}/\d{4} \d{4}", s or "")) or (s or "unknown")
    pg.fill('#preop [name="allergies"]', ", ".join(al) if al else "None known")
    pg.fill('#preop [name="npoSolids"]', t(pre.get("npo_solids"))); pg.fill('#preop [name="npoClears"]', t(pre.get("npo_clears")))
    pg.locator(f'#preop [data-f="mallampati"][data-v="{mp or "II"}"]').tap()
    rec = str(((pre.get("airway_exam") or {}).get("anticipated") or "No")).split()[0].rstrip(".,;")
    pg.locator(f'#preop [data-f="anticipated"][data-v="{rec if rec in ("No", "Possible", "Yes") else "No"}"]').tap()
    pg.locator('#preop [data-f="asa"][data-v="II"]').tap()
    shot("6-assessment")
    pg.fill('#preop [name="risks"]', "Aspiration risk from the fasting history and nausea. Postoperative nausea and vomiting risk.")
    pg.fill('#preop [name="plan"]', "General anesthesia with an endotracheal tube, rapid sequence induction, standard monitors, two antiemetics, PACU.")
    pg.wait_for_timeout(300)
    swipe(pg, cdp, "assessment", L); shot("7-assessment-filled")
    ok(f"{L}: filled, the submit button is live and the foot says it is ready", not pg.evaluate("document.querySelector('#preop [data-pre=next]').disabled") and "Ready to submit" in pg.inner_text("#preop .pre-state"), pg.inner_text("#preop .pre-state"))
    pg.locator("#preop [data-pre=next]").tap()
    pg.wait_for_selector('#preop .pre-body[data-view="debrief"] .pre-score', timeout=20000); pg.wait_for_timeout(500)
    # ---- 4. debrief
    shot("8-debrief")
    d = pg.evaluate("""(id) => { const a = __ov.state.game.or.preop[id].attempts; const l = a[a.length - 1]; const b = document.querySelector('#preop .pre-body');
        return { n: a.length, earned: l.earned, possible: l.possible, percent: l.percent, keyUsed: l.keyUsed, score: b.querySelector('.pre-score').innerText, kinds: [...new Set([...b.querySelectorAll('.pre-basis li')].map((x) => x.dataset.kind))].sort(),
          crit: [...b.querySelectorAll('.pre-crit')].map((c) => ({ id: c.dataset.crit, off: c.classList.contains('off'), found: c.querySelectorAll('[data-found=found]').length, missed: c.querySelectorAll('[data-found=missed]').length })), sources: b.querySelectorAll('.pre-src li').length,
          review: b.innerText.includes('Proposed scoring, unreviewed by faculty') }; }""", pid)
    ok(f"{L}: the submission is graded and kept as a new attempt in the save", d["n"] == before + 1 and d["possible"] > 0 and d["percent"] is not None, d)
    ok(f"{L}: the debrief shows the score as points and percent, says it is proposed scoring unreviewed by faculty", f"{d['earned']} of {d['possible']} points" in d["score"] and f"{d['percent']}%" in d["score"] and d["review"], d["score"][:200])
    ok(f"{L}: every criterion is labelled, and all three labels appear (sourced, engineering assumption, needs faculty), with a sources list", d["kinds"] == ["assumption", "faculty", "sourced"] and d["sources"] >= 4, {"kinds": d["kinds"], "sources": d["sources"]})
    byid = {c["id"]: c for c in d["crit"]}
    ok(f"{L}: what was found and what was missed are both shown (allergies and fasting found as typed from the chart; key-based risks graded{'' if d['keyUsed'] else ' or marked not graded'})",
       byid.get("allergies", {}).get("found", 0) >= 1 and byid.get("allergies", {}).get("missed", 1) == 0 and byid.get("fasting", {}).get("missed", 1) == 0 and (byid.get("risks", {}).get("off") is (not d["keyUsed"])), d["crit"])
    if setid == "pilot-original": ok(f"{L}: the draft key was released by the server after the submission and used", d["keyUsed"], d)
    swipe(pg, cdp, "debrief", L); shot("9-debrief-scrolled")
    # ---- back at the bay
    pg.tap("#preop [data-pre=close]"); pg.wait_for_timeout(700)
    pan = pg.evaluate("(() => { const E = document.getElementById('wPlace'); return { text: E.innerText, decs: [...E.querySelectorAll('[data-dec]')].map((b) => b.disabled), go: [...E.querySelectorAll('[data-m=go]')].map((b) => b.disabled) }; })()")
    shot("10-bay-after")
    ok(f"{L}: the bay says the assessment is in, with its score, and the next step is open", "Pre-op assessment submitted" in pan["text"] and (all(not x for x in pan["decs"]) and len(pan["decs"]) == 3 if setid == "pilot-original" else (not pan["go"] or not pan["go"][0])), {"decs": pan["decs"], "go": pan["go"], "text": pan["text"][:300]})
    # ---- the server's copies
    srv = None
    for _ in range(20):
        code, s = api("/api/sync/save?slot=world", token); srv = (((((s.get("data") or {}).get("game") or {}).get("or") or {}).get("preop") or {}).get(pid) or {})
        if len(srv.get("attempts") or []) >= before + 1: break
        pg.wait_for_timeout(700)
    ok(f"{L}: the attempt reached the server's copy of the save", len((srv or {}).get("attempts") or []) >= before + 1, len((srv or {}).get("attempts") or []))
    if setid == "pilot-original":
        code, rel = api("/api/pilot/released", token); ok(f"{L}: the server has the submission on record (the patient is released for this student)", pid in (rel.get("patients") or []), rel)

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    for tag, w, h in [("landscape-871x553", 871, 553), ("portrait-390x844", 390, 844)]:
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=3, is_mobile=True, has_touch=True, user_agent=UA, service_workers="block"); pg = ctx.new_page(); errs = []; bad = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" else None)
        pg.on("response", lambda r: bad.append((r.status, r.request.method, r.url)) if r.status >= 400 else None); pg.on("requestfailed", lambda r: bad.append(("FAILED", r.method, r.url)))
        # the account exists before the page signs in (registered here when registration is open; issued beforehand where it is closed), so the page's own sign-in never logs a refused attempt
        try: urllib.request.urlopen(urllib.request.Request(ORIGIN + "/api/sync/register", data=json.dumps({"username": ACC["username"], "password": ACC["password"]}).encode(), headers={"content-type": "application/json"}, method="POST"), timeout=15).read()
        except Exception: pass
        pg.goto(B + "blank.html"); pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); const r = await a.loginUser(u, p); if (!r.success) throw new Error('no session for ' + u); }""", [ACC["username"], ACC["password"]])
        pg.goto(B); pg.wait_for_function("document.body.dataset.screen === 'character' || document.body.dataset.screen === 'world'", timeout=120000)
        if pg.evaluate("document.body.dataset.screen") == "character": pg.wait_for_selector("#charGo", state="visible"); pg.wait_for_timeout(800); pg.tap("#charGo")
        pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_function("__ov.periop", timeout=120000); pg.evaluate("__ov.periop.ready"); pg.wait_for_timeout(1200)
        token = pg.evaluate("(() => { try { return JSON.parse(localStorage.getItem('hemodynamic_overlord_session')).token; } catch (e) { return null; } })()")
        setid = pg.evaluate("import('/core/contentSet.js').then((m) => m.contentSet()).then((s) => s.id)")
        ids = WANT or (["p61", "p65"] if setid == "pilot-original" else [x for x in pg.evaluate("__ov.periop.bays") if x][:2])
        # safe areas as an iPhone in landscape has them (bottom 34, sides 47): set on the variables the sheet reads
        pg.evaluate("document.documentElement.style.setProperty('--sab', '34px')")
        cdp = ctx.new_cdp_session(pg)
        for i, pid in enumerate(ids):
            n = [0]
            def shot(name, pid=pid):
                n[0] += 1; pg.screenshot(path=f"{OUT}/{tag}-{pid}-{name}.png")
            one_patient(pg, ctx, cdp, tag, pid, shot, token, setid)
            if i == 0:      # once per size, with the sheet open: the safe areas are clear
                pg.evaluate("__ov.periop.open.bay1()"); pg.wait_for_timeout(300); pg.tap('#wPlace [data-m="preop"]'); pg.wait_for_selector("#preop:not([hidden]) .pre-body", timeout=15000)
                pg.evaluate("document.getElementById('preop').style.setProperty('--sal', '47px'); document.getElementById('preop').style.setProperty('--sar', '47px')"); pg.wait_for_timeout(200)
                sa = pg.evaluate("(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const go = r('#preop [data-pre=next]'), x = r('#preop [data-pre=close]'), body = r('#preop .pre-body'), tab = r('#preop [data-tab=chart]'); return { goBottom: go.bottom, xRight: x.right, bodyLeft: body.left, bodyRight: body.right, tabLeft: tab.left, H: innerHeight, W: innerWidth }; })()")
                pg.wait_for_selector('#preop .pre-body[data-view="debrief"] .pre-score', timeout=10000)
                re_ = pg.evaluate("(id) => { const a = __ov.state.game.or.preop[id].attempts.at(-1); return { want: a.earned + ' of ' + a.possible + ' points', pct: a.percent, text: document.querySelector('#preop .pre-score').innerText }; }", pid)
                ok(f"{tag} {pid}: reopened, the sheet comes back at the debrief with the score recorded at submission", re_["want"] in re_["text"] and f"{re_['pct']}%" in re_["text"] and "not available" not in re_["text"], re_)
                ok(f"{tag}: with safe areas set (bottom 34, sides 47) the sheet's controls stay clear of them", sa["goBottom"] <= sa["H"] - 34 + 0.5 and sa["xRight"] <= sa["W"] - 47 + 0.5 and sa["bodyLeft"] >= 47 - 0.5 and sa["bodyRight"] <= sa["W"] - 47 + 0.5 and sa["tabLeft"] >= 47 - 0.5, sa)
                pg.screenshot(path=f"{OUT}/{tag}-safe-area.png"); pg.tap("#preop [data-pre=close]"); pg.wait_for_timeout(400)
                pg.evaluate("document.getElementById('preop').style.removeProperty('--sal'); document.getElementById('preop').style.removeProperty('--sar')")
        ok(f"{tag}: no console error and no failed request", not errs and not bad, {"errors": errs[:6], "requests": bad[:6]})
        ctx.close()
    b.close()
json.dump(R, open(f"{OUT}/preop_check.json", "w"), indent=1)
passed = sum(1 for r in R if r["pass"]); print(f"{passed} of {len(R)} checks passed (EMULATED phone; pre-op assessment sheet)")
sys.exit(0 if passed == len(R) else 1)
