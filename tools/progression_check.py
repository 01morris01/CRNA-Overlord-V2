"""progression_check.py: four students through the school-progression loop, end to end against the sync server.
     uv run --with playwright python3 tools/progression_check.py OUT_DIR [PORT] [a,b,c,d]
   Needs the sync server (not the plain dev server), with demonstration exam forms switched on for this local run:
     echo '{ "allowDemoExam": true }' > data/world/pilot.local.json
     OVERLORD_PORT=8199 OVERLORD_DATA=<a scratch folder> node server/overlord-server.mjs

   a  A new student: registers, makes a character, does the six tasks required before clinicals (the clinical scrubs
      unlock), runs the cases the practice exam asks for, becomes eligible, sits the exam and passes (the full selection
      unlocks). EVERYTHING in this scenario is done through the page: keys, clicks and typing. Nothing is seeded.
   b  A returning student whose save was written by the code before the wardrobe and program existed
      (tools/fixtures/world-save-pre-wardrobe.json, made by tools/make_old_save.mjs from the old code). FIXTURE: the
      account and that save are put on the server through its own API, as the old app would have left them. Signing in
      and everything after it is through the page.
   c  Fail, see the wait, retry after the wait, pass. FIXTURE: an account whose save is already exam-eligible
      (built by world/js/program.js from task and case records) is put on the server through its API. The two sittings
      and everything around them are through the page. The clock is moved forward with the browser's own clock control
      (Playwright page.clock); the page's code is not touched.
   d  Two devices. FIXTURE: the same exam-eligible account as c. Device A chooses scrubs at the mirror, starts a sitting
      and is put down part-way with its tab left open. Device B (a second, clean browser context) signs in, finds the
      sitting, finishes it and passes. Device A's stale tab then carries on, and must not undo any of it.

   What it is: a functional check of the progression rules as a learner meets them, of what the server ends up holding,
   and that each unlock happens once. What it is not: a judgment of any question's clinical accuracy (every question is
   AI-drafted and marked draft-unreviewed), of how anything looks, or of real devices.
   Page internals are read to learn what the right answer or the right structure is and to confirm results. They are
   not used to perform an action, with one stated exception in scenario c: during the wait the sheet rightly offers no
   button for the exam, so the exam's own gate is opened by calling it, to show that it refuses too. The save is never
   written from this script after a scenario's stated fixture."""
import sys, asyncio, json, os, time, urllib.request, urllib.error, pathlib
import drug_ui      # the taps a student makes in the drug drawer (world/js/drug_drawer.js)
from playwright.async_api import async_playwright
from ecg_drive import ecg_on_async      # the five ECG leads, put on by hand (world/js/or_ecg.js)

OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else "8199"; ONLY = (sys.argv[3] if len(sys.argv) > 3 else "a,b,c,d").split(",")
ORIGIN = f"http://127.0.0.1:{PORT}"; B = ORIGIN + "/world/"; ROOT = pathlib.Path(__file__).resolve().parent.parent
os.makedirs(OUT, exist_ok=True); R = []; RUN = str(int(time.time()) % 1000000); PW = "pilot-" + RUN + "-pw"      # test accounts: local server only, throwaway
SC_NOW = "a"
def ok(name, cond, detail=""):
    R.append({"scenario": SC_NOW, "pass": bool(cond), "check": name, "detail": str(detail)[:300]}); print(("PASS " if cond else "FAIL ") + f"[{SC_NOW}] " + name + (" :: " + str(detail)[:220] if detail else ""), flush=True); return bool(cond)

# ---------------------------------------------------------------- the server, asked directly (to confirm, and for the stated fixtures)
def api(path, method="GET", token=None, body=None):
    req = urllib.request.Request(ORIGIN + path, method=method, data=json.dumps(body).encode() if body is not None else None, headers={**({"authorization": "Bearer " + token} if token else {}), **({"content-type": "application/json"} if body is not None else {})})
    try:
        with urllib.request.urlopen(req, timeout=20) as r: return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"null")
def server_save(user):
    """What the server holds for this account now (a fresh sign-in, then a read of the world slot)."""
    _, lg = api("/api/sync/login", "POST", body={"username": user, "password": PW}); st, sv = api("/api/sync/save?slot=world", token=lg["token"]); api("/api/sync/logout", "POST", token=lg["token"]); return sv
def seed_account(user, save):
    """FIXTURE: register an account on the server and store a world save for it, through the server's own API."""
    st, reg = api("/api/sync/register", "POST", body={"username": user, "password": PW}); assert st == 200 and reg["ok"], reg
    st, put = api("/api/sync/save?slot=world", "PUT", token=reg["token"], body={"baseRev": 0, "data": save}); assert st == 200 and put["ok"], put; api("/api/sync/logout", "POST", token=reg["token"])

WORLD = "window.__ov && __ov.world && __ov.places && __ov.periop && __ov.program && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
HALL = "window.__ov && window.__ov.hall && __ov.hall.atlas.running"; LS = "__ov.hall.learn.state"; SCN = "__ov.scan"; SCS = "__ov.scan.state"; HUD = "#caseHud"
FIND = """(id) => { const a = __ov.hall.atlas, p = a.parts.get(id), r = a.renderer.domElement.getBoundingClientRect(); if (!p) return null; const v = p.samples[0].clone();
  for (const s of p.samples) { v.copy(s).project(a.camera); if (v.z > 1) continue; const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height; if (x < r.left + 8 || x > r.right - 380 || y < r.top + 170 || y > r.bottom - 90) continue; if (a.pick({ clientX: x, clientY: y }) === id) return [x, y]; } return null; }"""
PROGRAM = """(() => { const E = document.getElementById('wPlace'); if (E.hidden || !E.querySelector('[data-stage]')) return null; const q = (s) => [...E.querySelectorAll(s)];
  return { stage: E.querySelector('[data-stage]').dataset.stage, stages: Object.fromEntries(q('[data-stage-id]').map(s => [s.dataset.stageId, { reached: s.dataset.reached === '1', text: s.querySelector('header em').innerText, reqs: Object.fromEntries([...s.querySelectorAll('[data-req]')].map(r => [r.dataset.req, { done: r.dataset.done === '1', text: r.innerText.replace(/\\s+/g, ' ') }])) }])),
    unlocks: Object.fromEntries(q('[data-unlock]').map(u => [u.dataset.unlock, { held: u.dataset.held === '1', text: u.innerText }])), items: Object.fromEntries(q('[data-item]').map(i => [i.dataset.item, { held: i.dataset.held === '1', wearable: i.dataset.wearable === '1', text: i.innerText.replace(/\\s+/g, ' ') }])),
    exam: (E.querySelector('[data-exam]') || { dataset: {} }).dataset.exam || null, examText: (E.querySelector('[data-exam]') || {}).innerText || '', attempts: q('[data-attempt]').map(a => a.innerText.replace(/\\s+/g, ' ')), text: E.innerText }; })()"""
SAVE = "(() => { const g = __ov.state.game; return { stage: Object.keys(g.program.milestones).filter(k => g.program.milestones[k]), unlocks: g.program.unlocks.map(u => [u.id, u.milestone, u.at, !!u.seenAt]), tier: g.wardrobe, attempts: g.nce.attempts.map(a => ({ id: a.id, t: a.t, correct: a.correct, total: a.total, percent: a.percent, pass: a.pass, form: a.form, formStatus: a.formStatus })), passedAt: g.nce.passedAt, sitting: g.program.sitting && { id: g.program.sitting.id, answered: Object.keys(g.program.sitting.answers).length, order: g.program.sitting.order, answers: g.program.sitting.answers }, collection: g.collection.map(c => c.id), cases: Object.fromEntries(Object.entries((g.or || {}).cases || {}).map(([k, v]) => [k, v.attempts.map(a => [a.kind, a.steps, a.ended, a.inductionPass, a.emergencePass])])), character: __ov.state.character }; })()"
PHRASE = {"ppe": "gloves and eye protection on", "timeout": "time out", "spo2": "pulse oximeter on", "nibp": "blood pressure cuff on", "ecg": "ecg leads on", "baseline": "baseline vitals", "machine": "machine check", "suction": "suction on", "airwaykit": "airway equipment checked", "iv": "iv access confirmed", "sniff": "sniffing position", "preox": "preoxygenate", "eto2": "end tidal oxygen", "cricoid": "cricoid pressure on", "lash": "check the lash reflex", "mask": "mask ventilate", "apnea": "unconscious and apneic", "reassess1": "reassess the vitals", "reassess2": "reassess the vitals", "reassess3": "reassess the vitals", "eyes": "tape the eyes", "tof": "train of four", "callready": "ready to intubate", "open": "open the mouth", "blade": "insert the blade", "view": "i see the cords", "tube": "pass the tube", "bladeout": "remove the blade", "stylet": "remove the stylet", "cuff": "inflate the cuff", "circuit": "connect the circuit", "etco2": "end tidal co2", "chest": "watch the chest rise", "breath": "listen to both lungs", "epigastric": "listen over the stomach", "mist": "misting in the tube", "uncricoid": "release cricoid", "secure": "secure the tube", "agentcheck": "end tidal agent", "ready": "surgeon, we are ready", "closing": "the surgeon is closing", "spont": "spontaneous breathing", "untape": "untape the eyes", "suctionop": "suction the oropharynx", "loosen": "loosen the tape", "commands": "squeeze my hand", "cuffdown": "deflate the cuff", "extubate": "extubate", "o2device": "face mask oxygen on", "obstruction": "check for airway obstruction", "stable": "stable for transfer", "handover": "hand over to pacu"}
TOWER = ["p08", "p15", "p40", "p32", "p33", "p47", "p22", "p20", "p23", "p29", "p05", "p10", "p28", "p06"]      # general-anesthesia patients other than the four check-off patients, shortest cases first

class Student:
    """One browser context: one device in one learner's hands."""
    def __init__(self, browser, tag, user):
        self.b, self.tag, self.user, self.errs, self.n, self.toasts = browser, tag, user, [], 0, []
    async def start(self, clock=False):
        self.ctx = await self.b.new_context(viewport={"width": 1280, "height": 760}, service_workers="block")      # the classic app's service worker would serve yesterday's files to this check
        await self.ctx.add_init_script("try { localStorage.setItem('overlord_world_mute', '1'); } catch (e) {}")      # test setup: sound off, so nothing is spoken or bought
        self.pg = pg = await self.ctx.new_page()
        if clock: await pg.clock.install()
        pg.on("pageerror", lambda e: self.errs.append(str(e)[:300])); pg.on("console", lambda m: self.errs.append("console: " + m.text[:240]) if m.type == "error" and "404" not in m.text and "501" not in m.text and "409" not in m.text else None)
        await pg.expose_function("__seeToast", lambda t: self.toasts.append(t))
        await pg.add_init_script("addEventListener('DOMContentLoaded', () => { const t = document.getElementById('wToast'); if (t) new MutationObserver(() => { if (t.classList.contains('on') && t.innerText && t.innerText !== t._seen) { t._seen = t.innerText; window.__seeToast(t.innerText); } }).observe(t, { attributes: true, childList: true, subtree: true }); });")      # reads the toasts a learner is shown; changes nothing
        return self
    async def shot(self, name):
        self.n += 1; await self.pg.screenshot(path=f"{OUT}/{self.tag}-{self.n:02d}-{name}.jpg", quality=84, type="jpeg")
    async def world(self, timeout=180000):
        await self.pg.wait_for_function(WORLD, timeout=timeout); await self.pg.wait_for_function("__ov.exhibits && __ov.exhibits.hasClinical", timeout=timeout); await self.pg.evaluate("__ov.periop.ready"); await self.pg.wait_for_timeout(1200)
    async def synced(self, seconds=12):
        """Wait until this browser has nothing unsent (it reads the sync layer's own bookkeeping)."""
        try: await self.pg.wait_for_function("(u) => { const m = JSON.parse(localStorage.getItem('hemodynamic_overlord_sync_' + u + '_world') || 'null'); return !!m && m.dirtyAt === null; }", arg=self.user.lower(), timeout=seconds * 1000); return True
        except Exception: return False
    # ---- the gate and the mirror
    async def register(self, name, person=None, colour=None):
        pg = self.pg; await pg.goto(B); await pg.wait_for_selector("#gUser", state="visible", timeout=30000); fine = await pg.inner_text("#gateFine")
        await pg.fill("#gUser", self.user); await pg.fill("#gPass", PW); await pg.click("#gReg"); await pg.wait_for_function("document.body.dataset.screen === 'character'", timeout=30000); await pg.wait_for_timeout(2200); return fine
    async def sign_in(self):
        pg = self.pg; await pg.goto(B); await pg.wait_for_selector("#gUser", state="visible", timeout=30000); await pg.fill("#gUser", self.user); await pg.fill("#gPass", PW); await pg.click("#gateForm button[type=submit]")
    async def reload(self):
        await self.pg.goto(B); await self.world()
    # ---- the menu, the program sheet
    async def menu(self, row):
        pg = self.pg
        if await pg.evaluate("!document.getElementById('wPlace').hidden"): await pg.keyboard.press("Escape"); await pg.wait_for_timeout(350)
        await pg.click("#mark"); await pg.wait_for_selector("#menu", timeout=5000); await pg.click(f'#menu [data-m="{row}"]'); await pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=20000); await pg.wait_for_timeout(500)
    async def program(self, shot=None):
        await self.menu("program"); await self.pg.wait_for_function("(() => { const e = document.querySelector('#wPlace [data-exam]'); return !!e && e.dataset.exam !== 'loading'; })()", timeout=20000); p = await self.pg.evaluate(PROGRAM)
        if shot: await self.shot(shot)
        return p
    async def close_panel(self):
        if await self.pg.evaluate("!document.getElementById('wPlace').hidden"): await self.pg.keyboard.press("Escape"); await self.pg.wait_for_timeout(400)
    async def study(self, key, mode=""):
        await self.menu("study"); await self.pg.click(f'#wPlace [data-d="{key}"][data-mode="{mode}"] >> nth=0')
    async def mirror(self):
        """Your program -> Go to the mirror. Returns what the color row offers."""
        pg = self.pg; await self.program(); await pg.click('#wPlace [data-m="mirror"]'); await pg.wait_for_function("document.body.dataset.screen === 'character'", timeout=20000); await pg.wait_for_timeout(1800)
    async def colours(self):
        return await self.pg.evaluate("Object.fromEntries([...document.querySelectorAll('#charForm [data-colour]')].map(b => [b.dataset.colour, { locked: b.disabled, on: b.classList.contains('on'), title: b.title }]))")
    # ---- the plexus exhibit, the regional series, the airway exhibit
    async def click_structure(self, id_):
        pg = self.pg
        for view in [None, "lateral", "posterior", "anterolateral", "superior", "whole"]:
            if view: await pg.click(f'[data-view="{view}"]'); await pg.wait_for_timeout(1500)
            for _ in range(2):
                pt = await pg.evaluate(f"({FIND})('{id_}')")
                if pt: await pg.mouse.move(pt[0], pt[1], steps=5); await pg.wait_for_timeout(150); await pg.mouse.click(pt[0], pt[1]); await pg.wait_for_timeout(330); return True
                await pg.wait_for_timeout(450)
        return False
    async def muscles(self, on):
        if await self.pg.evaluate("__ov.hall.atlas.layerIsOn('muscle')") != on: await self.pg.click('[data-layer="muscle"]'); await self.pg.wait_for_timeout(550)
    async def hall_items(self):
        """Answer every item of an identification round correctly, by clicking the structure on the model."""
        pg = self.pg; n = await pg.evaluate(f"{LS}.items.length"); right = 0
        for i in range(n):
            await pg.wait_for_timeout(1300); ans = await pg.evaluate(f"{LS}.items[{LS}.i].answer")
            await self.muscles(await pg.evaluate(f"__ov.hall.atlas.parts.get('{ans[0]}').layer") == "muscle"); got = await self.click_structure(ans[0])
            if not got and len(ans) > 1: got = await self.click_structure(ans[1])
            await pg.click('[data-conf="3"]'); await pg.wait_for_timeout(1300); right += "not" not in (await pg.inner_text("#hPanel .verdict")).lower(); await pg.click('[data-act="inext"]')
        await pg.wait_for_timeout(1300); return right, n
    async def leave_exhibit(self, sel='[data-go="exit"]'):
        await self.pg.click(sel); await self.world()
    async def plexus_challenge(self):
        pg = self.pg; await self.study("plexus", "challenge"); await pg.wait_for_function(HALL, timeout=120000); await pg.wait_for_function(f"{LS}.items && {LS}.items.length > 0", timeout=20000); await pg.wait_for_timeout(2000)
        r = await self.hall_items(); await self.shot("plexus-result"); await self.leave_exhibit(); return r
    async def regional_series(self):
        pg = self.pg; await self.study("regional_case", "r-intro"); await pg.wait_for_function(HALL, timeout=120000); await pg.wait_for_timeout(2500)
        await pg.click('[data-act="nplay"]'); await pg.click('#hPanel [data-go="r-explore"]'); await pg.wait_for_timeout(1500)
        for k in ["interscalene", "supraclavicular", "infraclavicular", "axillary"]: await pg.click(f'[data-level="{k}"]'); await pg.wait_for_timeout(1300)
        await pg.click('#hPanel [data-go="r-identify"]'); await pg.wait_for_timeout(1000); ident = await self.hall_items(); await pg.wait_for_timeout(1300)
        case = await pg.evaluate(f"({{id: {LS}.case.id, best: Object.keys({LS}.case.grade).find(k => {LS}.case.grade[k][0] === 'best'), truths: {LS}.case.reasons.map(r => r[1])}})")
        chosen = False
        for view in ["anterolateral", "lateral", "whole"]:
            await self.muscles(False); await pg.click(f'[data-view="{view}"]'); await pg.wait_for_timeout(1600)
            pt = await pg.evaluate(f"(() => {{ const m = __ov.hall.atlas.markerScreen('{case['best']}'); return [m.x, m.y]; }})()"); await pg.mouse.click(pt[0], pt[1]); await pg.wait_for_timeout(500)
            if await pg.evaluate(f"{LS}.chosen") == case["best"]: chosen = True; break
        await pg.click('[data-act="ccommit"]'); await pg.wait_for_timeout(500)
        for i, t in enumerate(case["truths"]):
            if t: await pg.click(f'[data-reason="{i}"]'); await pg.wait_for_timeout(180)
        await pg.click('[data-act="creasons"]'); await pg.wait_for_timeout(500); await pg.fill("#why", "It covers the surgical site and avoids what this patient cannot afford."); await pg.click('[data-act="cexplain"]'); await pg.wait_for_timeout(1300); await pg.click('[data-self="1"]'); await pg.wait_for_timeout(400)
        await pg.click('#hPanel [data-go="r-questions"]'); await pg.wait_for_timeout(900); good = 0; nq = await pg.evaluate(f"{LS}.qs.length")
        for _ in range(nq):
            q = await pg.evaluate(f"({{type: {LS}.qs[{LS}.q].type, correct: {LS}.qs[{LS}.q].correct}})")
            if q["type"] == "match":
                for i, c in enumerate(q["correct"]): await pg.select_option(f'[data-match="{i}"]', str(c)); await pg.wait_for_timeout(200)
            else:
                for o in q["correct"]: await pg.click(f'[data-opt="{o}"]'); await pg.wait_for_timeout(200)
            await pg.click('[data-act="qsubmit"]'); await pg.wait_for_timeout(700); good += "correct" in (await pg.inner_text("#hPanel .verdict")).lower(); await pg.click('[data-act="qnext"]'); await pg.wait_for_timeout(500)
        await pg.wait_for_timeout(900); await self.shot("regional-result"); await self.leave_exhibit(); return ident, chosen, good, nq
    async def airway_round(self):
        pg = self.pg; await self.study("airway", ""); await pg.wait_for_function(f"window.__ov && {SCN} && {SCN}.running", timeout=120000); await pg.wait_for_timeout(2500)
        await pg.click('[data-go="items"]'); await pg.wait_for_timeout(1500); items = await pg.evaluate(f"{SCS}.items.map(q => [q.id, q.on])"); right = 0
        async def spot(sid, on):
            if on == "slice":
                ax = await pg.evaluate(f"{SCS}.axis")
                for nudge in [0, 1, 1, 1, -4, -1, -1, -1, 8, 1]:
                    if nudge:
                        await pg.focus("#scPos")
                        for _ in range(abs(nudge)): await pg.keyboard.press("ArrowRight" if nudge > 0 else "ArrowLeft")
                        await pg.wait_for_timeout(250)
                    pt = await pg.evaluate(f"{SCN}.findOnSlice('{ax}', '{sid}')")
                    if pt: return pt
                return None
            for v in [None, "left", "front", "right", "back", "above"]:
                if v: await pg.click(f'[data-view="{v}"]'); await pg.wait_for_timeout(1300)
                pt = await pg.evaluate(f"{SCN}.spot3d('{sid}')")
                if pt: return pt
            for g in ["bone", "muscle", "vessel"]:
                if await pg.evaluate(f"{SCN}.records['{sid}'].group") != g: await pg.click(f'[data-group="{g}"]'); await pg.click(f'[data-group="{g}"]'); await pg.wait_for_timeout(700)
                pt = await pg.evaluate(f"{SCN}.spot3d('{sid}')")
                if pt: return pt
            return None
        for i, (sid, on) in enumerate(items):
            await pg.wait_for_timeout(1300); pt = await spot(sid, on)
            if not pt: pt = [500, 400]      # nothing found to click: a miss, as it would be for a learner
            await pg.mouse.click(pt[0], pt[1]); await pg.wait_for_timeout(500)
            if not await pg.query_selector('[data-conf="3"]'): await pg.mouse.click(pt[0] + 3, pt[1] + 3); await pg.wait_for_timeout(500)
            await pg.click('[data-conf="3"]'); await pg.wait_for_timeout(1100); right += "not" not in (await pg.inner_text("#sPanel .verdict")).lower(); await pg.click('[data-act="inext"]')
        await pg.wait_for_timeout(1300); await self.shot("airway-result"); await pg.click('#sPanel [data-go="exit"]'); await self.world(); return right, len(items)
    # ---- the operating room
    async def snap(self): return await self.pg.evaluate("(() => { const C = __ov.periop.case; if (!C) return null; const s = C.runner.snapshot(); return { t: Math.round(s.t), spo2: Math.round(s.spo2), eto2: Math.round(s.eto2), etco2: Math.round(s.etco2), dev: s.airwayDevice, status: s.status, tofRatio: +s.tofRatio.toFixed(2), mode: s.ventMode, say: C.lastSay }; })()")
    async def until(self, js, seconds=150):
        try: await self.pg.wait_for_function(js, timeout=seconds * 1000); return True
        except Exception: return False
    async def tab(self, t):
        await self.pg.click(f'{HUD} [data-tab="{t}"]'); await self.pg.wait_for_timeout(160)
    async def do(self, mode, *ids):
        """Do steps: with the step list, by pressing each step's button; from memory, by typing each one in plain words."""
        pg = self.pg
        if await pg.evaluate("(document.querySelector('#caseHud .body') || {dataset: {}}).dataset.tab") != "steps": await self.tab("steps")
        for i in ids:
            if i == "ecg": await ecg_on_async(pg); continue      # with the list or from memory, the leads go on by hand (tools/ecg_drive.py)
            if mode == "memory": await pg.fill(f"{HUD} [name=q]", PHRASE[i]); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(230)
            else:
                if not await pg.query_selector(f'{HUD} [data-a="{i}"]'):
                    ph = await pg.evaluate("(id) => import('/world/js/cases.js').then(m => m.ACTIONS[id][1])", i); await pg.click(f'{HUD} [data-ph="{ph}"]'); await pg.wait_for_timeout(150)
                try: await pg.click(f'{HUD} [data-a="{i}"]', timeout=12000)
                except Exception:      # a busy page can take the click and not answer in time: what counts is whether the room recorded the step
                    if not await pg.evaluate("(id) => !!(__ov.periop.case && __ov.periop.case.done[id])", i): raise
                await pg.wait_for_timeout(190)
    async def draw(self, drug, amount, unit):
        pg = self.pg; await self.tab("drugs"); [await pg.click(q) for q in drug_ui.draw_taps(drug, amount, unit)]; await pg.wait_for_timeout(200)
    async def give(self, label):
        await self.tab("drugs"); await self.pg.locator(drug_ui.give_row(label), has_text=label).locator("[data-give]").first.click(); await self.pg.wait_for_timeout(200)
    async def vent(self, **kw):
        pg = self.pg; await self.tab("machine")
        for k, v in kw.items():
            if k == "mode": await pg.select_option(f"{HUD} [name=mode]", str(v))
            else: await pg.fill(f"{HUD} [name={k}]", str(v))
        await pg.click(f"{HUD} form[data-f=vent] button.on"); await pg.wait_for_timeout(200)
    async def bring(self, pid, bay=3):
        """Pre-op holding's schedule board: bring a patient of the day to a bay."""
        pg = self.pg; await self.study("schedule", ""); await pg.wait_for_selector("#wPlace #ptFilter", timeout=20000); await pg.click(f'#wPlace [data-bay="{bay}"]'); await pg.click(f'#wPlace [data-p="{pid}"]'); await pg.wait_for_timeout(2600); await self.close_panel()
    async def case(self, pid, mode, rsi=False, to_handover=True):
        """Take a waiting patient into the operating room and run the anesthetic. Returns the record the room saved."""
        pg = self.pg; await self.study("or", ""); await pg.wait_for_selector(f'#wPlace [data-in="{pid}"]', timeout=30000); await pg.click(f'#wPlace [data-in="{pid}"]')
        await pg.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=60000); await pg.wait_for_timeout(1200)
        await pg.click(f'{HUD} [data-start="{mode}"]'); await pg.wait_for_timeout(900); d = lambda *ids: self.do(mode, *ids)
        await d("ppe", "timeout", "spo2", "nibp", "ecg", "baseline", "machine", "suction", "airwaykit", "iv"); await self.draw("Propofol", 2, "mg/kg")
        if rsi: await self.draw("Succinylcholine", 1.5, "mg/kg")
        else: await self.draw("Fentanyl", 100, "mcg"); await self.draw("Rocuronium", 0.6, "mg/kg")
        await pg.click(f'{HUD} [data-speed="8"]'); await d("sniff", "preox")
        # three minutes counted from when the patient is actually breathing oxygen: the mask now goes on by hand (js/or_airway.js) and the circuit takes a few breaths to reach it, so "185 s since the case began" came up short of the rubric's three minutes
        await self.until("(() => { const s = __ov.periop.case.runner.snapshot(); if (s.fio2 >= 0.99 && window.__preoxT0 == null) window.__preoxT0 = s.t; return window.__preoxT0 != null && s.eto2 > 90 && s.t > window.__preoxT0 + 185; })()"); await pg.evaluate("window.__preoxT0 = null"); await d("eto2")
        if rsi:
            await self.give("Propofol"); await d("cricoid"); await self.give("Succinylcholine"); await self.until("(() => { const s = __ov.periop.case.runner.snapshot(); return s.status >= 2 && (s.tof === 0 || s.tofRatio === 0 || s.t > 0); })()"); await pg.wait_for_timeout(7600)      # a minute of the patient's time at 8x for the relaxant
            await d("apnea", "reassess1", "eyes", "callready")
        else:
            await self.give("Fentanyl"); await self.give("Propofol"); await self.until("__ov.periop.case.runner.snapshot().status >= 2"); await d("lash", "mask", "apnea"); await self.give("Rocuronium"); await d("reassess1", "eyes")
            await self.until("(() => { const s = __ov.periop.case.runner.snapshot(); return s.tof === 0 || s.tofRatio === 0; })()", 200); await d("tof")
        await pg.click(f'{HUD} [data-speed="1"]')      # the instruments move in real time (by hand, or made for you from the list): laryngoscopy is done with the clock at 1x, as a student does it; at 8x a few seconds of it are a minute of apnea
        for attempt in range(3):      # the room's laryngoscopy is by hand now (js/or_tube.js): the list's steps make the same movements for you; the engine is given the tube once it is tracheal in the airway model, cuff up, circuit on
            await d("open", "blade"); await self.until("(() => { const q = __ov.periop.kits.find(q => q.name === 'orTube').state(); return q.scope.inMouth && q.scope.lift > 0.98 && !q.assisted.length; })()", 40); await d("view")
            if await pg.evaluate("__ov.periop.kits.find(q => q.name === 'orTube').state().blade.scriptedFail"):      # a scripted failed attempt: the epiglottis will not come up; the blade comes out and the attempt ends as failed
                await d("bladeout"); await self.until("(() => { const C = __ov.periop.case; return C.lastAttempt && !C.runner.snapshot().intubationInProgress && __ov.periop.kits.find(q => q.name === 'orTube').state().scope.where === 'home'; })()", 60); await pg.wait_for_timeout(300); continue
            await d("tube"); await self.until("(() => { const q = __ov.periop.kits.find(q => q.name === 'orTube').state(); return q.tube.state === 'tracheal' && !q.assisted.length; })()", 40); await d("stylet", "cuff", "circuit"); await self.until("__ov.periop.case.runner.snapshot().airwayDevice === 'intubated'", 60); await pg.wait_for_timeout(300)
            if (await self.snap())["dev"] == "intubated": break
        await d("bladeout"); await pg.wait_for_timeout(3000); await pg.click(f'{HUD} [data-speed="8"]'); await self.vent(mode=1, tv=480, rr=12, peep=5, o2=1, air=1); await pg.fill(f"{HUD} [name=dial]", "2"); await pg.click(f"{HUD} form[data-f=agent] button.on"); await pg.wait_for_timeout(250)
        await self.until("(() => { const s = __ov.periop.case.runner.snapshot(); return s.capnogramPresent && s.etco2 > 20 && s.ventMode === 1; })()", 90)
        await d("etco2", "chest", "breath", "epigastric", *(["mist", "uncricoid"] if rsi else []), "secure", "reassess2", "agentcheck", "ready"); await pg.wait_for_timeout(400)
        if to_handover:
            await d("closing"); await self.tab("machine"); await pg.click(f"{HUD} [data-agentoff]"); await self.vent(o2=10, air=0); await d("tof"); await self.draw("Sugammadex", 4, "mg/kg"); await self.give("Sugammadex")
            await self.until("__ov.periop.case.runner.snapshot().tofRatio >= 0.9", 150); await d("tof"); await self.vent(mode=0)
            await self.until("(() => { const s = __ov.periop.case.runner.snapshot(); return s.spont && s.spontaneousRR >= 8 && s.spontaneousTV >= 5 * __ov.periop.case.weightKg; })()", 200); await d("spont", "untape", "suctionop", "loosen", "reassess3")
            await self.until("__ov.periop.case.runner.snapshot().status === 0", 300); await d("commands", "cuffdown", "extubate"); await pg.wait_for_timeout(700); await d("o2device", "obstruction", "stable", "handover")
        else:
            self.not_full = await pg.evaluate("(() => { try { return __ov.periop.case.sheet('induction').items.filter(q => q.points !== 2).map(q => [q.n, q.points, q.by, String(q.text || '').slice(0, 70), q.missing || null]); } catch (e) { return String(e); } })()")      # for the report: what the room has not seen fully performed, before the rubric is closed
            await pg.click(f"{HUD} [data-end]")      # the check-off is the induction: the case is ended once the rubric is closed
        await pg.wait_for_function("!document.getElementById('wPlace').hidden && document.getElementById('wPlace').innerText.toLowerCase().includes('debrief')", timeout=30000); await pg.wait_for_timeout(800)
        last = await pg.evaluate("__ov.periop.last"); return last
    async def leave_case(self):
        await self.pg.click('#wPlace [data-m="leave"]'); await self.pg.wait_for_timeout(2600)
    # ---- the in-game practice exam
    async def open_exam(self):
        """Your program -> the exam's button. Returns the exam screen that came up."""
        pg = self.pg; await self.program(); await pg.click('#wPlace [data-m="exam"]'); await pg.wait_for_function("(() => { const e = document.getElementById('exam'); return e && !e.hidden && e.dataset.screen !== 'loading'; })()", timeout=20000); await pg.wait_for_timeout(300); return await pg.get_attribute("#exam", "data-screen")
    async def exam_text(self): return await self.pg.inner_text("#exam")
    async def answer_questions(self, keys, right, count=None, start_wrong=False):
        """Answer `count` questions from where the sitting stands (all that are left when None): the first `right` of them
        correctly and the rest with a wrong option. Each answer is a click on an option, then Next."""
        pg = self.pg; done = 0; seen = []; feedback = False
        while True:
            prog = await pg.get_attribute("#exam [data-progress]", "data-progress"); i, n = [int(x) for x in prog.split("/")]; item = await pg.get_attribute("#exam .stem", "data-item"); seen.append(item)
            opts = await pg.evaluate("[...document.querySelectorAll('#exam [data-opt]')].map(b => b.dataset.opt)"); pick = keys[item] if done < right else next(o for o in opts if o != keys[item])
            await pg.click(f'#exam [data-opt="{pick}"]'); await pg.wait_for_timeout(120); txt = (await pg.inner_text("#exam main")).lower(); feedback = feedback or any(w in txt for w in ["correct answer", "your answer", "incorrect", "rationale", "why."]); done += 1
            if (count is not None and done >= count) or i == n: break
            await pg.click('#exam [data-x="next"]'); await pg.wait_for_timeout(120)
        return seen, feedback

async def exam_keys(pg):
    """The answer key and form, read from the bank the page serves (so the script can play a learner who knows, or does not know, the answer)."""
    return await pg.evaluate("(async () => { const j = (f) => fetch('/data/exam/' + f, { cache: 'no-store' }).then(r => r.json()); const idx = await j('index.json'), items = (await Promise.all(idx.items.map(j))).flatMap(f => f.items), forms = (await j(idx.forms)).forms; return { keys: Object.fromEntries(items.map(i => [i.id, i.key])), form: forms[0], status: Object.fromEntries(items.map(i => [i.id, i.reviewStatus])), objectives: Object.fromEntries(items.map(i => [i.id, i.objectives])) }; })()")

def eligible_fixture():
    """FIXTURE for c and d: an exam-eligible save, built by the real rules from task and case records (node, world/js/program.js)."""
    import subprocess
    js = """const P = await import('./world/js/program.js'), W = await import('./world/js/wardrobe.js'); const T0 = Date.now() - 9 * 86400000, DAY = 86400000;
      const a = (t, kind, more = {}) => ({ t, kind, co2: 'stores', minutes: 24, induction: kind === 'emergence' ? null : 96, inductionPass: kind === 'emergence' ? null : true, emergence: 100, emergencePass: true, unplanned: true, steps: 'memory', rubricOpened: false, ended: 'handover', lowestSpo2: 98, attempts: 1, room: 'or', decision: null, positions: [], ...more });
      const s = { v: 3, createdAt: T0, lastSeen: T0 + 8 * DAY, visits: 9, character: { name: 'Fixture', person: 'tunic', colour: 'teal' }, game: { pos: null, prefs: null, rewards: [], collection: ['plexus-specimen', 'regional-patch', 'airway-sections'].map((id, i) => ({ id, at: T0 + (i + 1) * DAY, from: 'fixture' })), cases: {}, notes: {}, best: {}, progress: { sawStudio: true, regionalDone: 1, sawPreop: true }, lessonDone: true, filmDone: true,
        or: { cases: { p51: { attempts: [a(T0 + 4 * DAY, 'standard')] }, p52: { attempts: [a(T0 + 4 * DAY + 3600000, 'rsi', { emergence: null, emergencePass: null, ended: 'stopped early' })] } }, seq: {}, co2: 'stores' } }, learning: { objectives: {}, attempts: [], due: [] }, settings: { shareStanding: false } };
      P.settleProgram(s, T0 + 4 * DAY + 3700000); P.markSeen(s, 'clinical-scrubs', T0 + 4 * DAY + 3800000);
      ['p08', 'p15', 'p40', 'p32', 'p33', 'p47', 'p22', 'p20', 'p23', 'p29'].slice(0, W.NCE.casesToSit).forEach((id, i) => { s.game.or.cases[id] = { attempts: [a(T0 + 5 * DAY + i * 3600000, 'standard', { steps: 'list' })] }; });
      P.settleProgram(s, T0 + 6 * DAY); console.log(JSON.stringify(s));"""
    return json.loads(subprocess.run(["node", "--input-type=module", "-e", js], cwd=ROOT, capture_output=True, text=True, check=True).stdout)

# ================================================================ a: a new student, everything through the page
async def scenario_a(browser):
    global SC_NOW; SC_NOW = "a"; user = "Avery" + RUN; s = await Student(browser, "a", user).start(); pg = s.pg; t_start = time.time()
    fine = await s.register("Avery"); ok("registering at the gate creates an account kept on this server (the gate says so)", "server" in fine.lower() and api("/api/sync/health")[1]["users"] >= 1, fine[:90])
    await pg.click('[data-person="scrubs"]'); await pg.wait_for_timeout(1500); col = await s.colours(); await s.shot("mirror-new-student")
    ok("a new student sees every scrubs color at the mirror, locked, each with the reason", all(col[k]["locked"] for k in ["ceil", "navy", "teal", "wine", "graphite"]) and not col["asmade"]["locked"] and "clinicals begin" in col["navy"]["title"] and "pass the in-game practice exam" in col["wine"]["title"], json.dumps({k: v["title"] for k, v in col.items()})[:220])
    await pg.click('[data-colour="navy"]', force=True); await pg.wait_for_timeout(300); col2 = await s.colours(); ok("clicking a locked color does nothing", col2["asmade"]["on"] and not col2["navy"]["on"])
    await pg.click('[data-person="tunic"]'); await pg.wait_for_timeout(1200); await pg.click('[data-colour="teal"]'); await pg.fill("#cName", "Avery"); await pg.click("#charGo"); await s.world(); await s.shot("arrival")
    keys = await exam_keys(pg); ok("the build offers a demonstration form only because the local pilot flag is on", (await pg.evaluate("fetch('/data/world/pilot.json').then(r => r.json())"))["allowDemoExam"] is False and (await pg.evaluate("fetch('/data/world/pilot.local.json').then(r => r.ok ? r.json() : {})")).get("allowDemoExam") is True and keys["form"]["status"] == "demo")
    bad = await pg.evaluate("(async (P) => { const m = await import('/world/js/cases.js'); return Object.entries(P).filter(([id, p]) => { const got = m.matchAction(p, { extubated: id === 'o2device' }); return got !== id && !(got === 'reassess' && id.startsWith('reassess')); }).map(([id]) => id); })", PHRASE)
    ok("every plain-words phrase this script types from memory is understood as the step it means", bad == [], bad)
    p = await s.program("program-sim-center"); n_cases = await pg.evaluate("import('/world/js/wardrobe.js').then(m => m.NCE.casesToSit)")
    ok("Your program opens from the menu: stage Simulation Center, six tasks not done, each named", p and p["stage"] == "sim-center" and len(p["stages"]["clinicals"]["reqs"]) == 6 and not any(r["done"] for r in p["stages"]["clinicals"]["reqs"].values()), json.dumps(list(p["stages"]["clinicals"]["reqs"].keys())))
    ok("the sheet says what unlocks next and shows the whole wardrobe: scrubs and crest locked with the reason, nothing hidden", not p["unlocks"]["clinical-scrubs"]["held"] and "Merriwether clinical scrubs" in p["unlocks"]["clinical-scrubs"]["text"] and len(p["items"]) == 11 and not p["items"]["scrubs-base-navy"]["held"] and "clinicals begin" in p["items"]["scrubs-base-navy"]["text"] and "pass the in-game practice exam" in p["items"]["scrubs-jogger-navy"]["text"], p["items"]["scrubs-base-navy"]["text"])
    ok("the exam is closed and says what opens it; the sheet says these are game rules, not NBCRNA rules", p["exam"] == "locked" and "game rule, owner to confirm" in p["text"] and "not the National Certification Examination" in p["text"] and "None of it is a requirement of the NBCRNA" in p["text"], p["examText"][:120])
    ok("there is no way into the exam from the sheet before eligibility", await pg.query_selector('#wPlace [data-m="exam"]') is None)
    await s.close_panel()
    # ---- the six tasks before clinicals
    right, n = await s.plexus_challenge(); st = await pg.evaluate(SAVE)
    ok("task 1: the brachial plexus is identified without labels, in the gallery, by clicking the model", right >= 6 and "plexus-specimen" in st["collection"], f"{right} of {n}")
    ident, chosen, good, nq = await s.regional_series(); st = await pg.evaluate(SAVE)
    ok("task 3: the regional series is completed (levels, identification, a case chosen and explained, questions)", "regional-patch" in st["collection"] and chosen, f"identify {ident}, questions {good} of {nq}")
    right, n = await s.airway_round(); st = await pg.evaluate(SAVE)
    ok("task 2: the airway and neck are identified on the model and the scan", right >= 6 and "airway-sections" in st["collection"], f"{right} of {n}")
    p = await s.program("program-three-of-six"); reqs = p["stages"]["clinicals"]["reqs"]
    ok("the sheet shows three of six done, each with the record and date that satisfied it, and the stage unchanged", p["stage"] == "sim-center" and [k for k, r in reqs.items() if r["done"]] == ["plexus", "airway", "regional"] and all("from your collection" in reqs[k]["text"] and "Done " in reqs[k]["text"] for k in ["plexus", "airway", "regional"]), reqs["plexus"]["text"][:140])
    await s.close_panel(); s.toasts.clear()
    bays = await pg.evaluate("__ov.periop.bays.slice()"); ok("the two check-off patients are waiting in pre-op holding", "p51" in bays and "p52" in bays, bays)
    last = await s.case("p51", "memory"); await s.shot("checkoff-standard-debrief"); st = await pg.evaluate(SAVE)
    ok("check-off: a standard induction run from memory (every step typed in plain words) passes the program's rubric, through emergence to handover", last["kind"] == "standard" and last["steps"] == "memory" and not last["rubricOpened"] and last["inductionPass"] is True and last["emergencePass"] is True and last["ended"] == "handover", json.dumps({k: last[k] for k in ["induction", "emergence", "steps", "ended", "unplanned"]}))
    ok("five of six: still the Simulation Center, nothing unlocked, no announcement", st["stage"] == [] and st["unlocks"] == [] and not any("Unlocked" in t for t in s.toasts), s.toasts[-2:])
    await s.leave_case(); last = await s.case("p52", "memory", rsi=True, to_handover=False); await pg.wait_for_timeout(900); await s.shot("checkoff-rsi-debrief"); st = await pg.evaluate(SAVE)
    ok("check-off: a rapid sequence induction from memory passes the program's own rubric", last["kind"] == "rsi" and last["steps"] == "memory" and last["inductionPass"] is True, json.dumps({**{k: last[k] for k in ["induction", "steps", "ended"]}, "not_fully_performed_before_closing": getattr(s, "not_full", None)}))
    ok("the sixth task begins clinicals at that moment: a dated milestone and exactly one unlock, the clinical scrubs", st["stage"] == ["clinicals"] and [u[:2] for u in st["unlocks"]] == [["clinical-scrubs", "clinicals"]] and st["tier"]["clinicalAt"] == st["unlocks"][0][2], json.dumps(st["unlocks"]))
    ok("the learner is told once, in words", sum("Unlocked: Merriwether clinical scrubs" in t for t in s.toasts) == 1, [t[:70] for t in s.toasts if "Unlocked" in t])
    await s.leave_case(); await pg.wait_for_timeout(1500)
    p = await s.program("program-clinicals"); reqs = p["stages"]["clinicals"]["reqs"]
    ok("Your program: stage Clinicals, all six done with evidence (the check-offs name the patient and that it was from memory)", p["stage"] == "clinicals" and all(r["done"] for r in reqs.values()) and "patient p51" in reqs["standard"]["text"] and "from memory" in reqs["standard"]["text"] and "patient p52" in reqs["rsi"]["text"] and "patient p51" in reqs["emergence"]["text"], reqs["rsi"]["text"][:160])
    it = p["items"]; ok("wardrobe: the two clinical colors are held and wearable today; the crest is earned but shown as not yet wearable; the rest stay locked", p["unlocks"]["clinical-scrubs"]["held"] and it["scrubs-base-ceil"]["wearable"] and it["scrubs-base-navy"]["wearable"] and it["school_crest"]["held"] and not it["school_crest"]["wearable"] and "Earned, not yet wearable" in it["school_crest"]["text"] and not it["scrubs-base-teal"]["held"], it["school_crest"]["text"])
    ok(f"the next stage needs {n_cases} cases and none is counted yet (check-off patients do not count)", p["stages"]["nce-eligible"]["reqs"]["cases"]["done"] is False and f"0 of {n_cases}" in p["stages"]["nce-eligible"]["reqs"]["cases"]["text"] and p["exam"] == "locked", p["stages"]["nce-eligible"]["reqs"]["cases"]["text"][:120])
    await s.mirror(); await pg.click('[data-person="scrubs"]'); await pg.wait_for_timeout(1500); col = await s.colours(); await s.shot("mirror-clinicals")
    ok("at the mirror the clinical colors can now be chosen and the graduate colors still cannot", not col["ceil"]["locked"] and not col["navy"]["locked"] and col["teal"]["locked"] and col["wine"]["locked"] and col["graphite"]["locked"], json.dumps({k: v["locked"] for k, v in col.items()}))
    await pg.click('[data-colour="navy"]'); await pg.wait_for_timeout(700); await pg.click("#charGo"); await s.world(); st = await pg.evaluate(SAVE)
    ok("choosing navy scrubs is saved as worn, and the figure in the building is that person in that color", st["character"] == {"name": "Avery", "person": "scrubs", "colour": "navy"} and st["tier"]["outfit"] == "scrubs-base-navy", json.dumps(st["character"])); await s.shot("walking-in-navy")
    # ---- clinical cases
    done = []
    for pid in TOWER:
        if len(done) >= n_cases: break
        await s.bring(pid); last = await s.case(pid, "list"); good = last["ended"] == "handover"; await s.leave_case()
        if len(done) % 3 == 2: await s.reload()      # a learner closes and reopens the page now and then; it also keeps one long-lived page from slowing down
        if good: done.append(pid)
        st = await pg.evaluate(SAVE); print(f"   case {pid}: {last['ended']}, induction {last['induction']}%, emergence {last['emergence']}%; counted {len(done)} of {n_cases}; stage {st['stage']}", flush=True)
        if len(done) == n_cases - 1:
            p = await s.program("program-one-case-short"); ok(f"one case short ({n_cases - 1} of {n_cases}): still Clinicals, the exam still closed", p["stage"] == "clinicals" and p["exam"] == "locked" and f"{n_cases - 1} of {n_cases}" in p["stages"]["nce-eligible"]["reqs"]["cases"]["text"], p["stages"]["nce-eligible"]["reqs"]["cases"]["text"][:100]); await s.close_panel()
    st = await pg.evaluate(SAVE)
    ok(f"{n_cases} whole cases on {n_cases} different patients, each run in the operating room with the step list to handover", len(done) == n_cases and all(st["cases"][q][-1][2] == "handover" for q in done), done)
    ok("that makes the learner practice-exam eligible: a milestone, not a reward (still exactly one unlock)", st["stage"] == ["clinicals", "nce-eligible"] and len(st["unlocks"]) == 1 and sum("Unlocked" in t for t in s.toasts) == 1, json.dumps(st["stage"]))
    p = await s.program("program-eligible"); ok("Your program: Practice-exam eligible, the cases listed by patient and date, and the exam open with the demonstration label", p["stage"] == "nce-eligible" and p["exam"] == "open" and "Demonstration form: questions not yet faculty-reviewed" in p["examText"] and all(q in p["stages"]["nce-eligible"]["reqs"]["cases"]["text"] for q in done[:3]), p["examText"][:160])
    # ---- the exam
    scr = await s.open_exam(); txt = await s.exam_text(); await s.shot("exam-rules")
    ok("the exam opens on its rules: named an in-game practice exam, labeled a demonstration form, with the disclaimer", scr == "intro" and "In-game practice exam" in txt and "Demonstration form: questions not yet faculty-reviewed" in txt and "not the National Certification Examination" in txt and "not affiliated with or endorsed by the NBCRNA" in txt and "does not predict" in txt and "No feedback" in txt and "75%" in txt, txt[:120].replace("\n", " "))
    ok("nothing on the exam screen calls it the NCE", " NCE" not in txt.replace("nce-eligible", ""))
    await pg.click('#exam [data-x="begin"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'question'", timeout=8000); await s.shot("exam-question")
    one = await pg.evaluate("({ stems: document.querySelectorAll('#exam .stem').length, opts: document.querySelectorAll('#exam [data-opt]').length, demo: !!document.querySelector('#exam [data-demo]'), disc: !!document.querySelector('#exam [data-disclaimer]'), prog: document.querySelector('#exam [data-progress]').dataset.progress })")
    ok("one question at a time, with the demonstration label and the disclaimer on the screen", one["stems"] == 1 and one["opts"] >= 3 and one["demo"] and one["disc"] and one["prog"] == f"1/{(keys['form'].get('draw') or {}).get('count', len(keys['form']['items']))}", json.dumps(one))
    seen, feedback = await s.answer_questions(keys["keys"], right=21)
    ok("24 different questions drawn from the form's pool are asked once each, and no feedback is shown during the sitting", len(seen) == 24 and len(set(seen)) == 24 and set(seen) <= set(keys["form"]["items"]) and not feedback, f"{len(seen)} questions of {len(keys['form']['items'])}")
    await pg.click('#exam [data-x="finish"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'check'", timeout=8000); chk = await s.exam_text(); await s.shot("exam-check")
    ok("before scoring, a check: how many are answered, and that submitting is final", "24 of 24 answered" in chk and "records it once" in chk)
    await pg.click('#exam [data-x="submit"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'result'", timeout=8000); await pg.wait_for_timeout(500); res = await pg.evaluate("({ result: document.querySelector('#exam [data-result]').dataset.result, percent: +document.querySelector('#exam [data-result]').dataset.percent, unlocked: (document.querySelector('#exam [data-unlocked]') || { dataset: {} }).dataset.unlocked || '', objs: [...document.querySelectorAll('#exam [data-obj]')].map(r => r.innerText.replace(/\\s+/g, ' ')), text: document.getElementById('exam').innerText })"); await s.shot("exam-passed")
    ok("the score is shown against the pass mark: 21 of 24, 87%, passed", res["result"] == "pass" and res["percent"] == 87 and "21 of 24" in res["text"] and "pass mark is 75%" in res["text"], res["text"][:160].replace("\n", " "))
    ok("with a breakdown by objective that adds up", len(res["objs"]) == len({o for v in keys["objectives"].values() for o in v[:1]}) and sum(int(o.split(" of ")[0].split()[-1]) for o in res["objs"]) == 21, res["objs"][:3])
    ok("the first pass unlocks the full scrub selection, and says so", res["unlocked"] == "full-scrubs" and "Unlocked: The full scrub selection" in res["text"])
    await pg.click('#exam [data-x="review"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'review'", timeout=8000); rev = await pg.evaluate("({ n: document.querySelectorAll('#exam .rev > li').length, ok: document.querySelectorAll('#exam .rev > li[data-ok=\"1\"]').length, why: document.querySelectorAll('#exam .rev .why').length, refs: [...document.querySelectorAll('#exam .rev .refs')].every(r => r.querySelector('a[href^=\"https://\"]')), keys: document.querySelectorAll('#exam .rev li.key').length, meta: document.querySelector('#exam .rev .meta').innerText })"); await s.shot("exam-review")
    ok("review: all 24 questions with the answer chosen, the correct answer, a rationale and a linked reference, each marked draft-unreviewed", rev["n"] == 24 and rev["ok"] == 21 and rev["why"] == 24 and rev["refs"] and rev["keys"] == 24 and "draft-unreviewed" in rev["meta"], json.dumps(rev))
    await pg.click('#exam [data-x="close"]'); await pg.wait_for_timeout(1500); p = await pg.evaluate(PROGRAM); await s.shot("program-graduate"); st = await pg.evaluate(SAVE)
    ok("the result is recorded once, with the form and its demonstration status", len(st["attempts"]) == 1 and st["attempts"][0]["pass"] and st["attempts"][0]["correct"] == 21 and st["attempts"][0]["form"] == "demo-a" and st["attempts"][0]["formStatus"] == "demo", json.dumps(st["attempts"]))
    ok("the save holds exactly two unlocks, each tied to its own milestone and dated with it", [u[:2] for u in st["unlocks"]] == [["clinical-scrubs", "clinicals"], ["full-scrubs", "graduate"]] and st["unlocks"][1][2] == st["tier"]["graduateAt"] and st["stage"] == ["clinicals", "nce-eligible", "graduate"], json.dumps(st["unlocks"]))
    ok("Your program: Graduate, nothing locked in the wardrobe, the exam closed with its history", p and p["stage"] == "graduate" and all(i["held"] for i in p["items"].values()) and p["exam"] == "passed" and len(p["attempts"]) == 1 and "passed" in p["attempts"][0], p["attempts"])
    ok("items with no model yet are shown as earned but not yet wearable, not hidden", "Earned, not yet wearable" in p["items"]["scrubs-jogger-navy"]["text"] and "Earned, not yet wearable" in p["items"]["scrubs-jacket-navy"]["text"] and p["items"]["scrubs-base-wine"]["wearable"])
    await pg.click('#wPlace [data-m="mirror"]'); await pg.wait_for_function("document.body.dataset.screen === 'character'", timeout=20000); await pg.wait_for_timeout(1800); col = await s.colours()
    ok("at the mirror every scrubs color can now be chosen", not any(v["locked"] for v in col.values()), json.dumps({k: v["locked"] for k, v in col.items()})); await pg.click('[data-colour="wine"]'); await pg.wait_for_timeout(700); await s.shot("mirror-graduate"); await pg.click("#charGo"); await s.world()
    ok("the full selection was announced on the result screen, so it is not announced a second time in the building", sum("Unlocked: The full scrub selection" in t for t in s.toasts) == 0 and st["unlocks"][1][3] is True, [t[:60] for t in s.toasts if "Unlocked" in t])
    ok("this browser has sent everything to the server", await s.synced(), "")
    sv = server_save(user)["data"]; ok("the server holds the same record: graduate, one attempt, two unlocks, wine scrubs worn", [u["id"] for u in sv["game"]["program"]["unlocks"]] == ["clinical-scrubs", "full-scrubs"] and len(sv["game"]["nce"]["attempts"]) == 1 and sv["game"]["program"]["milestones"]["graduate"] and sv["character"]["colour"] == "wine" and sv["game"]["wardrobe"]["outfit"] == "scrubs-base-wine", json.dumps(sv["game"]["program"]["unlocks"]))
    s.toasts.clear(); await s.reload(); await pg.wait_for_timeout(2500); st2 = await pg.evaluate(SAVE)
    ok("after a reload nothing is unlocked again and nothing is announced again", st2["unlocks"] == [[u[0], u[1], u[2], True] for u in st["unlocks"]] and len(st2["attempts"]) == 1 and not any("Unlocked" in t for t in s.toasts), s.toasts)
    p = await s.program(); ok("the exam is closed to a graduate: the sheet says passed and offers no way to sit again", p["exam"] == "passed" and await pg.query_selector('#wPlace [data-m="exam"]') is None, p["examText"][:100]); await s.close_panel()
    ok("no page errors in the whole journey", not s.errs, json.dumps(s.errs[:4])[:280]); print(f"   scenario a took {round((time.time() - t_start) / 60)} minutes", flush=True); await s.ctx.close()

# ================================================================ b: a returning student with an older save
async def scenario_b(browser):
    global SC_NOW; SC_NOW = "b"; user = "Blake" + RUN; old = json.load(open(ROOT / "tools/fixtures/world-save-pre-wardrobe.json"))
    ok("FIXTURE: the save was written by the code before the wardrobe existed (no wardrobe, no program, no exam fields)", old["v"] == 3 and all(k not in old["game"] for k in ["wardrobe", "program", "nce"]) and "look" not in old)
    seed_account(user, old); s = await Student(browser, "b", user).start(); pg = s.pg
    await s.sign_in(); await s.world(); await pg.wait_for_timeout(2500); await s.shot("arrival"); st = await pg.evaluate(SAVE)
    ok("signing in brings the old save down and it loads straight into the building, with the saved character", st["character"] == old["character"] and await pg.evaluate("__ov.state.v") == 3, json.dumps(st["character"]))
    hist = await pg.evaluate("({ col: __ov.state.game.collection.map(c => [c.id, c.at]), attempts: __ov.state.learning.attempts.length, notes: __ov.state.game.notes, cases: Object.keys(__ov.state.game.or.cases).length, visits: __ov.state.visits })")
    ok("history is kept: the collection with its dates, every answer, the notes, every case on record", [c for c in hist["col"] if not c[0].startswith("coat")] == [[c["id"], c["at"]] for c in old["game"]["collection"]] and hist["attempts"] == len(old["learning"]["attempts"]) and hist["notes"] == old["game"]["notes"] and hist["cases"] == len(old["game"]["or"]["cases"]), json.dumps(hist)[:200])
    ok("the record already met the six tasks, so the student lands in Clinicals, with the clinical scrubs unlocked once", st["stage"] == ["clinicals"] and [u[:2] for u in st["unlocks"]] == [["clinical-scrubs", "clinicals"]], json.dumps(st["unlocks"]))
    ok("and is told once", sum("Unlocked: Merriwether clinical scrubs" in t for t in s.toasts) == 1, [t[:60] for t in s.toasts])
    p = await s.program("program-migrated"); reqs = p["stages"]["clinicals"]["reqs"]
    ok("Your program shows Clinicals, the six tasks done with their original October dates as evidence", p["stage"] == "clinicals" and all(r["done"] for r in reqs.values()) and "Oct 21, 2026" in reqs["plexus"]["text"] and "Oct 25, 2026" in reqs["standard"]["text"] and "patient p51" in reqs["standard"]["text"], reqs["standard"]["text"][:150])
    c = p["stages"]["nce-eligible"]["reqs"]["cases"]; ok("the four tower cases already on record count toward the exam (4 of 10); the case stopped early and the check-off patients do not", "4 of 10" in c["text"] and not c["done"] and all(q in c["text"] for q in ["p05", "p08", "p12", "p17"]) and "p21" not in c["text"].split("One per patient")[0] and p["exam"] == "locked", c["text"][:150])
    await pg.click('#wPlace [data-m="mirror"]'); await pg.wait_for_function("document.body.dataset.screen === 'character'", timeout=20000); await pg.wait_for_timeout(1800); col = await s.colours(); await s.shot("mirror-kept-look")
    ok("the saved look (scrubs in teal, a graduate color) still loads and is kept, marked as kept from before; wine is locked; navy is open", col["teal"]["on"] and not col["teal"]["locked"] and "Kept from before" in col["teal"]["title"] and col["wine"]["locked"] and not col["navy"]["locked"], json.dumps({k: [v["locked"], v["on"]] for k, v in col.items()}))
    await pg.click("#charGo"); await s.world(); st = await pg.evaluate(SAVE); ok("keeping it changes nothing", st["character"] == old["character"] and st["tier"]["outfit"] is None)
    ok("this browser has sent the migrated save to the server", await s.synced()); sv = server_save(user)
    ok("the server now holds the migrated save: same version number, history intact, the milestone and the one unlock written", sv["data"]["v"] == 3 and sv["rev"] >= 2 and sv["data"]["game"]["program"]["milestones"]["clinicals"]["at"] > 0 and len(sv["data"]["game"]["program"]["unlocks"]) == 1 and len(sv["data"]["learning"]["attempts"]) == len(old["learning"]["attempts"]) and sv["data"]["game"]["or"]["cases"] == old["game"]["or"]["cases"], f"rev {sv['rev']}")
    s.toasts.clear(); at = st["unlocks"][0][2]; await s.reload(); await pg.wait_for_timeout(2500); st2 = await pg.evaluate(SAVE)
    ok("a reload does not unlock or announce it again, and the milestone keeps its date", len(st2["unlocks"]) == 1 and st2["unlocks"][0][2] == at and not any("Unlocked" in t for t in s.toasts), s.toasts)
    ok("no page errors", not s.errs, json.dumps(s.errs[:4])[:280]); await s.ctx.close()

# ================================================================ c: fail, wait, retry, pass
async def scenario_c(browser):
    global SC_NOW; SC_NOW = "c"; user = "Casey" + RUN; fx = eligible_fixture()
    ok("FIXTURE: an exam-eligible account (six tasks, ten cases, clinical scrubs already unlocked and seen), never sat", [m for m, v in fx["game"]["program"]["milestones"].items() if v] == ["clinicals", "nce-eligible"] and fx["game"]["nce"]["attempts"] == [] and len(fx["game"]["program"]["unlocks"]) == 1)
    seed_account(user, fx); s = await Student(browser, "c", user).start(clock=True); pg = s.pg
    await s.sign_in(); await s.world(); keys = await exam_keys(pg); POOL = [q for q in keys["form"]["items"] if q not in (keys["form"].get("practice") or [])]; N = (keys["form"].get("draw") or {}).get("count", len(POOL)); OBJ = lambda q: keys["objectives"][q][0]; per = lambda order: {o: sum(1 for q in order if OBJ(q) == o) for o in sorted({OBJ(q) for q in POOL})}
    scr = await s.open_exam(); await pg.click('#exam [data-x="begin"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'question'", timeout=8000)
    seen, feedback = await s.answer_questions(keys["keys"], right=5, count=5); sit0 = (await pg.evaluate(SAVE))["sitting"]; await pg.wait_for_timeout(300)
    c0 = per(sit0["order"]); ok(f"the sitting asks {N} of the {len(POOL)} questions on the form: all different, every objective present, none asked more than once more than another", N == 24 and len(sit0["order"]) == N and len(set(sit0["order"])) == N and set(sit0["order"]) <= set(POOL) and min(c0.values()) >= 1 and max(c0.values()) - min(c0.values()) <= 1, json.dumps(c0))
    await s.reload(); p = await s.program("program-after-refresh-mid-sitting")      # a refresh in the middle of the sitting
    ok("a refresh mid-sitting: nothing is scored or recorded, and Your program offers to resume (5 of 24 answered)", p["exam"] == "resume" and "5 of 24 answered" in p["examText"] and (await pg.evaluate(SAVE))["attempts"] == [], p["examText"][:110])
    await pg.click('#wPlace [data-m="exam"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'intro'", timeout=20000); await pg.click('#exam [data-x="resume"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'question'", timeout=8000)
    here = await pg.evaluate("({ prog: document.querySelector('#exam [data-progress]').dataset.progress, item: document.querySelector('#exam .stem').dataset.item, picked: (document.querySelector('#exam .opt.on') || { dataset: {} }).dataset.opt || null })"); sit1 = (await pg.evaluate(SAVE))["sitting"]
    ok("it resumes on the question it was left on, with the same order and the answers kept", sit1 == sit0 and here["prog"] == "5/24" and here["item"] == seen[-1] and here["picked"] == sit0["answers"][seen[-1]], json.dumps(here))
    await pg.click('#exam [data-x="next"]'); more, feedback2 = await s.answer_questions(keys["keys"], right=12, count=17); seen = seen + more; feedback = feedback or feedback2
    ok("first sitting: 22 of 24 answered (17 right), two left blank, no feedback along the way", scr == "intro" and len(seen) == 22 and len(set(seen)) == 22 and not feedback)
    await pg.click('#exam [data-x="next"]'); await pg.click('#exam [data-x="next"]'); await pg.click('#exam [data-x="finish"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'check'", timeout=8000); chk = await s.exam_text(); await s.shot("check-unanswered")
    ok("the check before submitting names the unanswered questions and says they count as wrong", "22 of 24 answered" in chk and "2 unanswered" in chk and "count as wrong" in chk)
    ok("with questions unanswered there is no plain submit: handing in unfinished is a separate, stated confirmation", await pg.query_selector('#exam [data-x="submit"]') is None and await pg.query_selector('#exam [data-x="unfinished"]') is not None)
    await pg.click('#exam [data-x="unfinished"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'confirm-unfinished'", timeout=8000); cf = await s.exam_text(); await s.shot("confirm-unfinished")
    ok("the confirmation says what handing in unfinished costs: wrong, answers not shown, recorded once, and that it is a game rule", "2 questions are unanswered" in cf and "counts as wrong" in cf and "will not be shown the answer" in cf and "game rule, owner to confirm" in cf, cf[:200].replace("\n", " "))
    t_fail = await pg.evaluate("Date.now()"); await pg.click('#exam [data-x="submit-unfinished"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'result'", timeout=8000); await pg.wait_for_timeout(400)
    res = await pg.evaluate("({ result: document.querySelector('#exam [data-result]').dataset.result, percent: +document.querySelector('#exam [data-result]').dataset.percent, next: +(document.querySelector('#exam [data-next]') || { dataset: {} }).dataset.next, text: document.getElementById('exam').innerText })"); await s.shot("failed")
    ok("17 of 24 is 70%: not passed, against the 75% mark", res["result"] == "fail" and res["percent"] == 70 and "17 of 24" in res["text"] and "Not passed" in res["text"], res["text"][:140].replace("\n", " "))
    ok("the result screen gives the time the next sitting opens: twenty hours on", abs(res["next"] - (t_fail + 20 * 3600000)) < 5000 and "20 hours between sittings" in res["text"], res["next"] - t_fail)
    await pg.click('#exam [data-x="review"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'review'", timeout=8000); blank = await pg.evaluate("[...document.querySelectorAll('#exam .rev > li')].filter(l => l.innerText.includes('left this one unanswered')).length"); held = await pg.evaluate("({ withheld: document.querySelectorAll('#exam .rev [data-withheld]').length, keys: document.querySelectorAll('#exam .rev li.key').length, why: document.querySelectorAll('#exam .rev .why').length })")
    ok("review is available after a fail too; the two left blank are marked and their answers and rationales are not shown", blank == 2 and held == {"withheld": 2, "keys": 22, "why": 22}, json.dumps(held))
    await pg.click('#exam [data-x="close"]'); await pg.wait_for_timeout(1200); p = await pg.evaluate(PROGRAM); st = await pg.evaluate(SAVE); await s.shot("program-wait")
    ok("the attempt is in the history; the stage and the unlocks are unchanged", len(st["attempts"]) == 1 and not st["attempts"][0]["pass"] and st["stage"] == ["clinicals", "nce-eligible"] and len(st["unlocks"]) == 1 and st["passedAt"] is None, json.dumps(st["attempts"]))
    ok("Your program shows the wait and offers no way to sit", p["exam"] == "wait" and "20 hours between sittings" in p["examText"] and await pg.query_selector('#wPlace [data-m="exam"]') is None, p["examText"][:140])
    await s.close_panel(); await pg.clock.fast_forward("19:30:00"); await pg.wait_for_timeout(600)
    p = await s.program(); ok("nineteen and a half hours later (clock moved forward): still waiting", p["exam"] == "wait", p["examText"][:100]); await s.close_panel()
    scr = await pg.evaluate("__ov.program.exam.open().then(() => document.getElementById('exam').dataset.screen)"); txt = await s.exam_text()      # the sheet offers no button during the wait, so the gate itself is asked
    ok("and the exam's own gate refuses, with the time", scr == "closed" and "20 hours between sittings" in txt, txt[:160].replace("\n", " ")); await pg.click('#exam [data-x="close"]'); await pg.wait_for_timeout(600); await s.close_panel()
    await pg.clock.fast_forward("00:31:00"); await pg.wait_for_timeout(600); p = await s.program("program-wait-over")
    ok("twenty hours and a minute after the fail the exam is open again", p["exam"] == "open" and await pg.evaluate("Date.now()") - t_fail > 20 * 3600000, p["examText"][:100])
    await pg.click('#wPlace [data-m="exam"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'intro'", timeout=20000); await pg.click('#exam [data-x="begin"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'question'", timeout=8000)
    seen2, feedback = await s.answer_questions(keys["keys"], right=18); await pg.click('#exam [data-x="finish"]'); await pg.click('#exam [data-x="submit"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'result'", timeout=8000); await pg.wait_for_timeout(400)
    res = await pg.evaluate("({ result: document.querySelector('#exam [data-result]').dataset.result, percent: +document.querySelector('#exam [data-result]').dataset.percent, unlocked: (document.querySelector('#exam [data-unlocked]') || { dataset: {} }).dataset.unlocked || '' })"); await s.shot("passed-second-sitting")
    first = sit0["order"]; c2 = per(seen2); rep = [q for q in seen2 if q in first]; avoidable = [q for q in rep if [x for x in POOL if OBJ(x) == OBJ(q) and x not in first and x not in seen2]]
    ok("second sitting: 18 of 24, exactly the pass mark, passed", res["result"] == "pass" and res["percent"] == 75, res)
    ok("second sitting: a new selection from the pool, again balanced by objective; a question is repeated only where its objective had no unasked question left", len(seen2) == N and len(set(seen2)) == N and set(seen2) <= set(POOL) and sorted(seen2) != sorted(first) and min(c2.values()) >= 1 and max(c2.values()) - min(c2.values()) <= 1 and not avoidable, f"{len(rep)} repeated ({rep}); avoidable {avoidable}; {json.dumps(c2)}")
    ok("the first pass unlocks the full selection", res["unlocked"] == "full-scrubs"); await pg.click('#exam [data-x="close"]'); await pg.wait_for_timeout(1200); st = await pg.evaluate(SAVE); p = await pg.evaluate(PROGRAM); await s.shot("program-graduate")
    ok("both attempts are kept in order (fail, then pass); the unlock happened exactly once, at graduation", [a["pass"] for a in st["attempts"]] == [False, True] and [u[:2] for u in st["unlocks"]] == [["clinical-scrubs", "clinicals"], ["full-scrubs", "graduate"]] and st["stage"] == ["clinicals", "nce-eligible", "graduate"] and len(p["attempts"]) == 2, json.dumps(st["unlocks"]))
    ok("sent to the server", await s.synced()); sv = server_save(user)["data"]; ok("the server holds two attempts and two unlocks", len(sv["game"]["nce"]["attempts"]) == 2 and len(sv["game"]["program"]["unlocks"]) == 2 and sv["game"]["nce"]["passedAt"])
    await s.reload(); st2 = await pg.evaluate(SAVE); ok("after a reload: still two attempts, two unlocks, graduate", len(st2["attempts"]) == 2 and len(st2["unlocks"]) == 2 and st2["stage"][-1] == "graduate")
    ok("no page errors", not s.errs, json.dumps(s.errs[:4])[:280]); await s.ctx.close()

# ================================================================ d: two devices
async def scenario_d(browser):
    global SC_NOW; SC_NOW = "d"; user = "Devon" + RUN; fx = eligible_fixture(); seed_account(user, fx)
    ok("FIXTURE: the same exam-eligible account as scenario c, on the server", True)
    A = await Student(browser, "dA", user).start(); a = A.pg; await A.sign_in(); await A.world(); keys = await exam_keys(a)
    # mid-progression on device A: a wardrobe choice and the start of a sitting
    await A.mirror(); await a.click('[data-person="scrubs"]'); await a.wait_for_timeout(1500); await a.click('[data-colour="navy"]'); await a.wait_for_timeout(600); await a.click("#charGo"); await A.world()
    await A.open_exam(); await a.click('#exam [data-x="begin"]'); await a.wait_for_function("document.getElementById('exam').dataset.screen === 'question'", timeout=8000)
    seenA, _ = await A.answer_questions(keys["keys"], right=9, count=9); stA = await a.evaluate(SAVE); await A.shot("deviceA-sitting-interrupted")
    ok("device A: navy scrubs chosen, a sitting begun, nine questions answered, then put down with the tab left open", stA["character"]["colour"] == "navy" and stA["sitting"]["answered"] == 9 and len(stA["attempts"]) == 0, stA["sitting"]["id"])
    ok("device A's work reaches the server while its tab stays open", await A.synced())
    sv = server_save(user)["data"]; ok("the server holds the sitting in progress and no attempt", sv["game"]["program"]["sitting"]["id"] == stA["sitting"]["id"] and len(sv["game"]["program"]["sitting"]["answers"]) == 9 and sv["game"]["nce"]["attempts"] == [])
    # device B: a second, clean browser context
    Bd = await Student(browser, "dB", user).start(); b = Bd.pg; await Bd.sign_in(); await Bd.world(); await b.wait_for_timeout(2000); stB = await b.evaluate(SAVE); await Bd.shot("deviceB-arrival")
    ok("device B (a clean browser) signs in to the same stage, the same character in navy, and is not told again about scrubs unlocked earlier", stB["stage"] == ["clinicals", "nce-eligible"] and stB["character"] == stA["character"] and stB["tier"]["outfit"] == "scrubs-base-navy" and not any("Unlocked" in t for t in Bd.toasts), Bd.toasts)
    p = await Bd.program("deviceB-program-resume"); ok("Your program on device B says a sitting is in progress, 9 of 24, and offers to resume it", p["exam"] == "resume" and "9 of 24 answered" in p["examText"], p["examText"][:120])
    await b.click('#wPlace [data-m="exam"]'); await b.wait_for_function("document.getElementById('exam').dataset.screen === 'intro'", timeout=20000); txt = await Bd.exam_text(); ok("the exam opens on the waiting sitting, not a new one", "Your sitting is waiting" in txt and "9 of 24 answered" in txt and await b.query_selector('#exam [data-x="begin"]') is None)
    await b.click('#exam [data-x="resume"]'); await b.wait_for_function("document.getElementById('exam').dataset.screen === 'question'", timeout=8000); here = await b.evaluate("({ prog: document.querySelector('#exam [data-progress]').dataset.progress, item: document.querySelector('#exam .stem').dataset.item, picked: (document.querySelector('#exam .opt.on') || { dataset: {} }).dataset.opt || null })"); sitB = (await b.evaluate(SAVE))["sitting"]; await Bd.shot("deviceB-resumed")
    ok("it resumes where device A stopped: the same sitting, the same question order, the nine answers kept", sitB["id"] == stA["sitting"]["id"] and sitB["order"] == stA["sitting"]["order"] and sitB["answers"] == stA["sitting"]["answers"] and here["item"] == seenA[-1] and here["picked"] == stA["sitting"]["answers"][seenA[-1]] and here["prog"] == "9/24", json.dumps(here))
    await b.click('#exam [data-x="next"]'); rest, feedback = await Bd.answer_questions(keys["keys"], right=13)
    ok("device B answers the remaining fifteen (thirteen right), with no feedback", len(rest) == 15 and not feedback and not set(rest) & set(seenA))
    await b.click('#exam [data-x="finish"]'); await b.click('#exam [data-x="submit"]'); await b.wait_for_function("document.getElementById('exam').dataset.screen === 'result'", timeout=8000); await b.wait_for_timeout(400)
    res = await b.evaluate("({ result: document.querySelector('#exam [data-result]').dataset.result, percent: +document.querySelector('#exam [data-result]').dataset.percent, attempt: document.querySelector('#exam [data-result]').dataset.attempt, unlocked: (document.querySelector('#exam [data-unlocked]') || { dataset: {} }).dataset.unlocked || '' })"); await Bd.shot("deviceB-passed")
    ok("scored across both devices' answers: 22 of 24, 91%, passed, and the full selection unlocks on device B", res["result"] == "pass" and res["percent"] == 91 and res["attempt"] == stA["sitting"]["id"] and res["unlocked"] == "full-scrubs", res)
    await b.click('#exam [data-x="close"]'); await b.wait_for_timeout(1000); await Bd.mirror(); await b.click('[data-colour="graphite"]'); await b.wait_for_timeout(600); await b.click("#charGo"); await Bd.world(); stB = await b.evaluate(SAVE)
    ok("device B then wears a graduate color", stB["character"]["colour"] == "graphite" and stB["tier"]["outfit"] == "scrubs-base-graphite"); ok("device B's work reaches the server", await Bd.synced())
    # device A again: its tab was open the whole time and still shows question 9 of a sitting that no longer exists
    still = await a.evaluate("({ screen: document.getElementById('exam').dataset.screen, sitting: !!__ov.state.game.program.sitting, attempts: __ov.state.game.nce.attempts.length })")
    ok("device A's tab is stale: it still shows the sitting and knows of no attempt", still["screen"] == "question" and still["sitting"] and still["attempts"] == 0, json.dumps(still))
    await a.click('#exam [data-x="next"]'); await a.click(f'#exam [data-opt="a"]'); await A.shot("deviceA-stale-answer")      # the learner picks the old tab back up and answers question 10
    got = await A.until("__ov.state.game.nce.attempts.length === 1 && !__ov.state.game.program.sitting", 25); await a.wait_for_timeout(800); stA2 = await a.evaluate(SAVE); note = await a.evaluate("({ screen: document.getElementById('exam').dataset.screen, notice: (document.querySelector('#exam [data-notice]') || {}).innerText || '' })"); await A.shot("deviceA-learns-of-the-result")
    ok("when the stale tab saves, it learns what device B did instead of undoing it: the sitting is closed, the recorded attempt and both unlocks arrive", got and [a_["id"] for a_ in stA2["attempts"]] == [stA["sitting"]["id"]] and stA2["attempts"][0]["correct"] == 22 and [u[0] for u in stA2["unlocks"]] == ["clinical-scrubs", "full-scrubs"] and stA2["stage"][-1] == "graduate", json.dumps(stA2["unlocks"]))
    ok("and the stale exam screen says so, showing the recorded result rather than carrying on", note["screen"] == "result" and "submitted on another device" in note["notice"], note["notice"])
    await a.click('#exam [data-x="close"]'); await a.wait_for_timeout(1500); ok("device A is not told a second time about either unlock (each was announced once, on the device where it happened)", not any("Unlocked" in t for t in A.toasts), [t[:50] for t in A.toasts])
    ok("device A's work reaches the server", await A.synced(20)); sv = server_save(user)["data"]
    ok("the server ends with one attempt (the pass, 22 of 24), two unlocks, no sitting, graduate", [x["id"] for x in sv["game"]["nce"]["attempts"]] == [stA["sitting"]["id"]] and sv["game"]["nce"]["attempts"][0]["correct"] == 22 and [u["id"] for u in sv["game"]["program"]["unlocks"]] == ["clinical-scrubs", "full-scrubs"] and sv["game"]["program"]["sitting"] is None and sv["game"]["program"]["milestones"]["graduate"], json.dumps(sv["game"]["program"]["unlocks"]))
    ok("the unlock dates on the server are the dates device B wrote, not rewritten by device A", [u[2] for u in stB["unlocks"]] == [u["at"] for u in sv["game"]["program"]["unlocks"]])
    for dev, S_ in [("A", A), ("B", Bd)]:
        S_.toasts.clear(); await S_.reload(); await S_.pg.wait_for_timeout(2000); st = await S_.pg.evaluate(SAVE); p = await S_.program(f"device{dev}-program-after-reload")
        ok(f"device {dev} after a reload: graduate, one attempt, two unlocks, nothing announced again, exam closed", st["stage"][-1] == "graduate" and len(st["attempts"]) == 1 and len(st["unlocks"]) == 2 and p["stage"] == "graduate" and p["exam"] == "passed" and not any("Unlocked" in t for t in S_.toasts), S_.toasts)
        await S_.close_panel()
    await A.mirror(); col = await A.colours(); ok("after unlock, device A's mirror offers every scrubs color", not any(v["locked"] for v in col.values()), json.dumps({k: [v["locked"], v["on"]] for k, v in col.items()})); await a.click("#charGo"); await A.world()
    # another account cannot reach this one's progress through the sync API
    other = "Mallory" + RUN; _, reg = api("/api/sync/register", "POST", body={"username": other, "password": PW}); tok = reg["token"]; leaks = []
    for path in ["/api/sync/save?slot=world", f"/api/sync/save?slot=world&user={user.lower()}", f"/api/sync/save?slot=world&userId={user.lower()}", f"/api/sync/save?slot={user.lower()}/world"]:
        st_, r = api(path, token=tok); leaks.append((st_, r.get("rev"), "full-scrubs" in json.dumps(r)))
    st_, w = api(f"/api/sync/save?slot=world&user={user.lower()}", "PUT", token=tok, body={"baseRev": 0, "userId": user.lower(), "data": {"v": 3, "game": {"program": {"v": 1, "milestones": {}, "unlocks": []}, "nce": {"attempts": [], "passedAt": None}}}}); after = server_save(user)
    ok("a second account's session cannot read this account's progress, and a write aimed at it lands only in its own slot", all((c == 200 and rev == 0 and not leak) or c == 400 for c, rev, leak in leaks) and st_ == 200 and len(after["data"]["game"]["program"]["unlocks"]) == 2 and after["data"]["game"]["nce"]["passedAt"], json.dumps(leaks))
    ok("no page errors on either device", not A.errs and not Bd.errs, json.dumps((A.errs + Bd.errs)[:4])[:280]); await A.ctx.close(); await Bd.ctx.close()

# ================================================================ e: a pilot export, where the server holds the answers and scores the sitting
async def scenario_e(browser):
    """Run against a server whose root is a pilot EXPORT with allowDemoExam on (not the checkout):
         node tools/pilot_export.mjs SITE; set "allowDemoExam": true in SITE/data/world/pilot.json; OVERLORD_ROOT=SITE ... node server/overlord-server.mjs
         uv run --with playwright python3 tools/progression_check.py OUT PORT e
       FIXTURE: the exam-eligible save of c and d. The script plays a learner who knows the answers: the keys are read from the
       repository's own files, because this server does not serve them."""
    global SC_NOW; SC_NOW = "e"; user = "Emery" + RUN; fx = eligible_fixture(); seed_account(user, fx)
    disk = [i for f in json.loads((ROOT / "data/exam/index.json").read_text())["items"] for i in json.loads((ROOT / "data/exam" / f).read_text())["items"]]; KEYS = {i["id"]: i["key"] for i in disk}
    s = await Student(browser, "e", user).start(); pg = s.pg; await s.sign_in(); await s.world()
    served = await pg.evaluate("(async () => { const j = (f) => fetch('/data/exam/' + f, { cache: 'no-store' }).then(r => r.text()); const idx = JSON.parse(await j('index.json')); const texts = await Promise.all(idx.items.map(j)); return { files: idx.items.length, held: texts.every(t => JSON.parse(t).keysHeld === true), leak: texts.some(t => /\"key\"\\s*:|\"rationale\"|\"references\"/.test(t)), items: texts.reduce((n, t) => n + JSON.parse(t).items.length, 0) }; })()")
    ok("the build serves the questions without their keys, rationales or references", served["held"] and not served["leak"] and served["items"] == len(disk), json.dumps(served))
    anon = await pg.evaluate("Promise.all(['/api/exam/attempts', '/api/exam/review?sitting=sabc12345'].map(u => fetch(u).then(r => r.status)))"); ok("signed out, the exam routes answer 401", anon == [401, 401], anon)
    scr = await s.open_exam(); txt = await s.exam_text(); ok("the rules say the sitting is scored by the server", scr == "intro" and await pg.query_selector("#exam [data-held]") is not None and "Scored by the server" in txt)
    await pg.click('#exam [data-x="begin"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'question'", timeout=8000); sid = (await pg.evaluate(SAVE))["sitting"]["id"]
    early = await pg.evaluate("(id) => { const t = JSON.parse(localStorage.getItem('hemodynamic_overlord_session')).token; return fetch('/api/exam/review?sitting=' + id, { headers: { authorization: 'Bearer ' + t } }).then(async r => [r.status, /rationale|\"key\"/.test(await r.text())]); }", sid)
    ok("mid-sitting, the signed-in student asking for this sitting's review gets nothing", early == [404, False], early)
    seen, feedback = await s.answer_questions(KEYS, right=18); local = await pg.evaluate("(() => { const b = __ov.program && __ov.state.game.program.sitting; return !!b; })()")
    await pg.click('#exam [data-x="finish"]'); await pg.click('#exam [data-x="submit"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'result'", timeout=15000); await pg.wait_for_timeout(500)
    res = await pg.evaluate("({ result: document.querySelector('#exam [data-result]').dataset.result, percent: +document.querySelector('#exam [data-result]').dataset.percent, text: document.getElementById('exam').innerText })"); await s.shot("server-scored")
    ok("handed in, the server scores it: 18 of 24, 75%, passed, with no feedback along the way", res["result"] == "pass" and res["percent"] == 75 and "18 of 24" in res["text"] and not feedback and len(seen) == 24, res["text"][:120].replace("\n", " "))
    await pg.click('#exam [data-x="review"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'review' && document.querySelectorAll('#exam .rev > li').length > 0", timeout=15000)
    rev = await pg.evaluate("({ n: document.querySelectorAll('#exam .rev > li').length, ok: document.querySelectorAll('#exam .rev > li[data-ok=\"1\"]').length, why: document.querySelectorAll('#exam .rev .why').length, keys: document.querySelectorAll('#exam .rev li.key').length, refs: document.querySelectorAll('#exam .rev .refs a').length })"); await s.shot("server-review")
    ok("the review comes from the server: 24 questions, 18 right, each with its key, rationale and a linked reference", rev["n"] == 24 and rev["ok"] == 18 and rev["why"] == 24 and rev["keys"] == 24 and rev["refs"] >= 24, json.dumps(rev))
    await pg.click('#exam [data-x="close"]'); await pg.wait_for_timeout(1500); st = await pg.evaluate(SAVE); await s.synced()
    _, lg = api("/api/sync/login", "POST", body={"username": user, "password": PW}); code, rec = api("/api/exam/attempts", token=lg["token"]); code2, again = api("/api/exam/review?sitting=" + sid, token=lg["token"])
    ok("the save and the server's own record agree: one attempt, 18 of 24, passed, the same sitting", len(st["attempts"]) == 1 and st["attempts"][0]["id"] == sid and st["attempts"][0]["correct"] == 18 and code == 200 and len(rec["attempts"]) == 1 and rec["attempts"][0]["id"] == sid and rec["attempts"][0]["correct"] == 18 and rec["attempts"][0]["pass"] is True, json.dumps(rec)[:200])
    ok("the review of a recorded sitting can be fetched again by its owner", code2 == 200 and len(again["review"]) == 24)
    ok("no page error in scenario e", not [e for e in s.errs if "405" not in e and "401" not in e], s.errs[:3]); await s.ctx.close()

# ================================================================ f, g, h: integrity of the server-run exam (same export server as e)
def new_account(tag, save="eligible"):
    """FIXTURE: an account on the server with a stored save: 'eligible' (records that meet the rule), 'claimed' (milestones set, nothing behind them) or None."""
    user = tag + RUN; st, reg = api("/api/sync/register", "POST", body={"username": user, "password": PW}); assert st == 200, reg
    data = eligible_fixture() if save else None
    if save == "claimed":      # the same save with every supporting record removed: the milestones and dates still say "eligible"
        data["game"]["collection"] = []; data["game"]["or"]["cases"] = {}
    if data is not None: st, put = api("/api/sync/save?slot=world", "PUT", token=reg["token"], body={"baseRev": 0, "data": data}); assert st == 200, put
    return user, reg["token"]
LEAK = lambda v: any(w in json.dumps(v) for w in ['"key"', '"rationale"', '"supports"'])

async def scenario_f(browser):
    """Direct API requests, no page: what the server refuses whatever a client sends. FIXTURES: three accounts as described on each line."""
    global SC_NOW; SC_NOW = "f"; disk = [i for f in json.loads((ROOT / "data/exam/index.json").read_text())["items"] for i in json.loads((ROOT / "data/exam" / f).read_text())["items"]]; KEYS = {i["id"]: i["key"] for i in disk}
    _, t_none = new_account("Fnone", None); _, t_claim = new_account("Fclaim", "claimed"); ua, ta = new_account("Fann"); ub, tb = new_account("Fbo")
    r = [api("/api/exam/start", "POST", token=t, body=b) for t, b in [(t_none, {}), (t_claim, {}), (t_claim, {"eligible": True, "stage": "nce-eligible", "form": "demo-a"})]]
    ok("ineligible start through the API: no save, and a save that only claims eligibility, are refused 403 with no sitting", all(c == 403 and j["why"] == "not-eligible" and "sitting" not in j for c, j in r), [(c, j.get("why")) for c, j in r])
    ok("the refusal says what the server counted in the stored records: 0 of 6 tasks, 0 of 10 cases", r[1][1]["eligibility"]["tasksDone"] == 0 and r[1][1]["eligibility"]["cases"] == 0, r[1][1]["eligibility"])
    c, a = api("/api/exam/start", "POST", token=ta, body={"id": "smine0000001", "order": ["DEMO-MON-001"]}); sit = a["sitting"]
    ok("an eligible account gets a sitting the server made: its id, 24 drawn questions, no answer in the response", c == 200 and sit["id"] != "smine0000001" and len(sit["order"]) == 24 and len(set(sit["order"])) == 24 and not LEAK(a), sit["id"])
    answers = {q: KEYS[q] for q in sit["order"]}
    forged = [api("/api/exam/submit", "POST", token=t, body=b) for t, b in [(tb, {"id": sit["id"], "answers": answers}), (tb, {"id": "s" + "a" * 24, "answers": answers}), (ta, {"id": "s" + "b" * 24, "answers": answers}), (tb, {"sitting": {"id": "sforged000001", "form": "demo-a", "order": sit["order"], "itemVersions": sit["itemVersions"], "formVersion": sit["formVersion"]}, "answers": answers})]]
    ok("another student's sitting, a made-up id and a client-built sitting are refused the same way (404), with no answers", all(c == 404 and j["why"] == "no-sitting" and not LEAK(j) for c, j in forged), [(c, j.get("why")) for c, j in forged])
    c, w = api("/api/exam/withdraw", "POST", token=tb, body={"id": sit["id"]}); c2, rv = api("/api/exam/review?sitting=" + sit["id"], token=ta)
    ok("another student cannot withdraw it, and its owner cannot review it while it is open", c == 404 and c2 == 404 and not LEAK(rv))
    wrong = {q: next(o["id"] for o in next(i for i in disk if i["id"] == q)["options"] if o["id"] != KEYS[q]) for q in sit["order"]}; first = dict(list(answers.items())[:16] + list(wrong.items())[16:])
    c, one = api("/api/exam/submit", "POST", token=ta, body={"id": sit["id"], "answers": first}); c2, same = api("/api/exam/submit", "POST", token=ta, body={"id": sit["id"], "answers": first}); c3, diff = api("/api/exam/submit", "POST", token=ta, body={"id": sit["id"], "answers": answers})
    ok("handed in once: 16 of 24; the same hand-in again returns the same result; a better one is refused and the first is returned", c == 200 and one["attempt"]["correct"] == 16 and c2 == 200 and same.get("repeated") and same["attempt"] == one["attempt"] and c3 == 409 and diff["why"] == "already-recorded" and diff["first"]["attempt"]["correct"] == 16, (c, c2, c3))
    c, att = api("/api/exam/attempts", token=ta); c2, again = api("/api/exam/start", "POST", token=ta, body={})
    ok("one attempt on the server's record, and the wait is enforced by the server", len(att["attempts"]) == 1 and att["attempts"][0]["percent"] == 66 and c2 == 409 and again["why"] == "wait", again.get("why"))
    api("/api/sync/logout", "POST", token=ta); c, out = api("/api/exam/review?sitting=" + sit["id"], token=ta); ok("the token replayed after sign-out is refused", c == 401 and not LEAK(out), c)

async def to_check(pg):
    """From wherever the sitting stands, walk to the check screen with the page's own Next button."""
    for _ in range(40):
        if await pg.get_attribute("#exam", "data-screen") == "check": return
        if await pg.query_selector('#exam [data-x="finish"]'): await pg.click('#exam [data-x="finish"]')
        elif await pg.query_selector('#exam [data-x="next"]'): await pg.click('#exam [data-x="next"]')
        await pg.wait_for_timeout(120)

async def scenario_g(browser):
    """Two tabs, then two devices, handing in the same sitting at the same moment. FIXTURE: two eligible accounts."""
    global SC_NOW; SC_NOW = "g"; disk = [i for f in json.loads((ROOT / "data/exam/index.json").read_text())["items"] for i in json.loads((ROOT / "data/exam" / f).read_text())["items"]]; KEYS = {i["id"]: i["key"] for i in disk}
    RES = "({ result: document.querySelector('#exam [data-result]').dataset.result, percent: +document.querySelector('#exam [data-result]').dataset.percent, attempt: document.querySelector('#exam [data-result]').dataset.attempt, notice: !!document.querySelector('#exam [data-notice]'), unlocked: (document.querySelector('#exam [data-unlocked]') || { dataset: {} }).dataset.unlocked || '' })"
    # ---- two tabs of one browser, the same answers
    user, tok = new_account("Gtabs"); s = await Student(browser, "g-tab", user).start(); pg = s.pg; await s.sign_in(); await s.world(); await s.open_exam(); await pg.click('#exam [data-x="begin"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'question'", timeout=15000)
    await s.answer_questions(KEYS, right=18); await s.synced(); pg2 = await s.ctx.new_page(); await pg2.goto(B); await pg2.wait_for_function(WORLD, timeout=180000); await pg2.wait_for_timeout(1500)
    await pg2.evaluate("__ov.program.exam.open()"); await pg2.wait_for_function("document.getElementById('exam').dataset.screen === 'intro'", timeout=20000); t2 = await pg2.inner_text("#exam"); await pg2.click('#exam [data-x="resume"]'); await to_check(pg2); await to_check(pg)
    ok("the second tab finds the same sitting waiting, all 24 answered", "24 of 24 answered" in t2 and "24 of 24 answered" in await pg2.inner_text("#exam"), t2[:80].replace("\n", " "))
    await asyncio.gather(pg.click('#exam [data-x="submit"]'), pg2.click('#exam [data-x="submit"]'))
    for q in (pg, pg2): await q.wait_for_function("document.getElementById('exam').dataset.screen === 'result'", timeout=20000)
    a, b = await pg.evaluate(RES), await pg2.evaluate(RES); c, att = api("/api/exam/attempts", token=tok); await pg.screenshot(path=f"{OUT}/g-tab-1.jpg", type="jpeg", quality=80); await pg2.screenshot(path=f"{OUT}/g-tab-2.jpg", type="jpeg", quality=80)
    ok("two tabs submit together: both show the same result (18 of 24, passed) for the same sitting, and the server has exactly one attempt", a["percent"] == b["percent"] == 75 and a["attempt"] == b["attempt"] and a["result"] == b["result"] == "pass" and len(att["attempts"]) == 1 and att["attempts"][0]["id"] == a["attempt"], json.dumps([a, b]))
    for q in (pg, pg2): await q.click('#exam [data-x="close"]')
    await pg.wait_for_timeout(2500); await s.synced(); sv = server_save(user)["data"]["game"]
    ok("the reward is given once: one attempt in the saved progress, the full selection unlocked exactly once", len(sv["nce"]["attempts"]) == 1 and [u["id"] for u in sv["program"]["unlocks"]].count("full-scrubs") == 1, [u["id"] for u in sv["program"]["unlocks"]]); await s.ctx.close()
    # ---- two devices, different answers on each
    user, tok = new_account("Gdev"); A = await Student(browser, "g-devA", user).start(); await A.sign_in(); await A.world(); await A.open_exam(); await A.pg.click('#exam [data-x="begin"]'); await A.pg.wait_for_function("document.getElementById('exam').dataset.screen === 'question'", timeout=15000)
    await A.answer_questions(KEYS, right=20); await A.synced(); Bd = await Student(browser, "g-devB", user).start(); await Bd.sign_in(); await Bd.world(); await Bd.pg.evaluate("__ov.program.exam.open()"); await Bd.pg.wait_for_function("document.getElementById('exam').dataset.screen === 'intro'", timeout=20000); await Bd.pg.click('#exam [data-x="resume"]')
    first_item = await Bd.pg.get_attribute("#exam .stem", "data-item"); cur = await Bd.pg.evaluate("(document.querySelector('#exam .opt.on') || { dataset: {} }).dataset.opt || null"); other = next(o for o in await Bd.pg.evaluate("[...document.querySelectorAll('#exam [data-opt]')].map(b => b.dataset.opt)") if o != cur); await Bd.pg.click(f'#exam [data-opt="{other}"]')      # device B changes one answer
    await to_check(Bd.pg); await to_check(A.pg); await asyncio.gather(A.pg.click('#exam [data-x="submit"]'), Bd.pg.click('#exam [data-x="submit"]'))
    for q in (A.pg, Bd.pg): await q.wait_for_function("document.getElementById('exam').dataset.screen === 'result'", timeout=20000)
    a, b = await A.pg.evaluate(RES), await Bd.pg.evaluate(RES); c, att = api("/api/exam/attempts", token=tok); await A.shot("race"); await Bd.shot("race")
    ok("two devices race with different answers: one result is recorded, both devices show that same score, and the one that lost is told", a["percent"] == b["percent"] == att["attempts"][0]["percent"] and a["attempt"] == b["attempt"] and len(att["attempts"]) == 1 and (a["notice"] or b["notice"]) and not (a["notice"] and b["notice"]), json.dumps([a, b, att["attempts"][0]["percent"]]))
    for q in (A.pg, Bd.pg): await q.click('#exam [data-x="close"]')
    await A.pg.wait_for_timeout(2500); await A.synced(); await Bd.synced(); sv = server_save(user)["data"]["game"]
    ok("after both devices have saved, the progress holds that sitting once, with the recorded score", len(sv["nce"]["attempts"]) == 1 and sv["nce"]["attempts"][0]["percent"] == att["attempts"][0]["percent"], [(x["id"], x["percent"]) for x in sv["nce"]["attempts"]])
    ok("no page error in scenario g", not [e for e in A.errs + Bd.errs + s.errs if "401" not in e and "405" not in e], (A.errs + Bd.errs + s.errs)[:3]); await A.ctx.close(); await Bd.ctx.close()

async def scenario_h(browser):
    """Through the interface: an ineligible account, a blank hand-in, a withdrawal, practice review. FIXTURES: one claimed-only account, two eligible accounts."""
    global SC_NOW; SC_NOW = "h"
    # ---- a save that claims eligibility: the page's own sheet believes it, the server does not
    user, tok = new_account("Hclaim", "claimed"); s = await Student(browser, "h-claim", user).start(); pg = s.pg; await s.sign_in(); await s.world()
    scr = await pg.evaluate("__ov.program.exam.open().then(() => document.getElementById('exam').dataset.screen)"); txt = await s.exam_text(); await s.shot("refused-by-server")
    ok("a save that only claims eligibility is refused by the server, which says what its records show", scr == "closed" and await pg.query_selector('#exam [data-by="server"][data-closed="not-eligible"]') is not None and "0 of 6 tasks" in txt and "0 of 10 cases" in txt and await pg.query_selector('#exam [data-x="begin"]') is None, txt[:200].replace("\n", " "))
    await pg.click('#exam [data-x="practice"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'practice'", timeout=15000); pr = await pg.evaluate("({ n: document.querySelectorAll('#exam .rev > li').length, keys: document.querySelectorAll('#exam .rev li.key').length, why: document.querySelectorAll('#exam .rev .why').length, text: document.querySelector('#exam [data-practice]').innerText, items: [...document.querySelectorAll('#exam .rev > li')].map(l => l.dataset.item) })"); await s.shot("practice-review")
    forms = json.loads((ROOT / "data/exam/forms.json").read_text())["forms"][0]; c, att = api("/api/exam/attempts", token=tok)
    ok("practice review is open to anyone signed in: the set-aside questions with answers and rationales, labeled as not a sitting, nothing recorded", pr["n"] == len(forms["practice"]) and pr["keys"] == pr["n"] and pr["why"] == pr["n"] and sorted(pr["items"]) == sorted(forms["practice"]) and "Not a sitting" in pr["text"] and "nothing is recorded" in pr["text"] and "game rule, owner to confirm" in pr["text"] and att == {"ok": True, "attempts": [], "closed": [], "open": None}, json.dumps({k: v for k, v in pr.items() if k != "items"})[:200])
    await s.ctx.close()
    # ---- a blank hand-in
    user, tok = new_account("Hblank"); s = await Student(browser, "h-blank", user).start(); pg = s.pg; await s.sign_in(); await s.world(); await s.open_exam(); await pg.click('#exam [data-x="begin"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'question'", timeout=15000)
    order = (await pg.evaluate(SAVE))["sitting"]["order"]; ok("no question of the sitting is a practice-review question", not set(order) & set(forms["practice"]) and len(order) == 24)
    await to_check(pg); chk = await s.exam_text(); ok("nothing answered: the check screen offers only 'hand in unfinished'", "0 of 24 answered" in chk and await pg.query_selector('#exam [data-x="submit"]') is None)
    await pg.click('#exam [data-x="unfinished"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'confirm-unfinished'", timeout=8000); await pg.click('#exam [data-x="submit-unfinished"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'result'", timeout=20000)
    res = await pg.evaluate("({ result: document.querySelector('#exam [data-result]').dataset.result, percent: +document.querySelector('#exam [data-result]').dataset.percent })"); await pg.click('#exam [data-x="review"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'review' && document.querySelectorAll('#exam .rev > li').length > 0", timeout=15000)
    rev = await pg.evaluate("({ n: document.querySelectorAll('#exam .rev > li').length, withheld: document.querySelectorAll('#exam .rev [data-withheld]').length, keys: document.querySelectorAll('#exam .rev li.key').length, why: document.querySelectorAll('#exam .rev .why').length, refs: document.querySelectorAll('#exam .rev .refs a').length, text: document.getElementById('exam').innerText })"); await s.shot("blank-review")
    ok("a blank hand-in: scored 0, not passed, and the review shows no answer, rationale or reference for any of the 24", res == {"result": "fail", "percent": 0} and rev["n"] == 24 and rev["withheld"] == 24 and rev["keys"] == 0 and rev["why"] == 0 and rev["refs"] == 0 and "correct answer" not in rev["text"], json.dumps({k: v for k, v in rev.items() if k != "text"}))
    c, rv = api("/api/exam/review?sitting=" + (await pg.evaluate(SAVE))["attempts"][0]["id"], token=tok); ok("asked directly, the server's review of that sitting holds no answers either", c == 200 and not LEAK(rv))
    await pg.click('#exam [data-x="close"]'); await pg.wait_for_timeout(800); scr = await pg.evaluate("__ov.program.exam.open().then(() => document.getElementById('exam').dataset.screen)"); ok("and the wait applies", scr == "closed" and await pg.query_selector('#exam [data-closed="wait"]') is not None); await s.ctx.close()
    # ---- withdrawing
    user, tok = new_account("Hwith"); s = await Student(browser, "h-with", user).start(); pg = s.pg; await s.sign_in(); await s.world(); await s.open_exam(); await pg.click('#exam [data-x="begin"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'question'", timeout=15000); sid = (await pg.evaluate(SAVE))["sitting"]["id"]
    await pg.click('#exam [data-opt="a"]'); await pg.click('#exam [data-x="withdraw"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'confirm-withdraw'", timeout=8000); cw = await s.exam_text(); await s.shot("confirm-withdraw")
    ok("withdrawing is confirmed on its own screen, which states the rule: no score, no answers, the wait applies, 72 hours left open is the same", "closed without a score" in cw and "No answers are shown" in cw and "20-hour wait" in cw and "72 hours" in cw and "game rule, owner to confirm" in cw, cw[:160].replace("\n", " "))
    await pg.click('#exam [data-x="withdraw-yes"]'); await pg.wait_for_function("document.getElementById('exam').dataset.screen === 'closed'", timeout=20000); after = await s.exam_text(); st = await pg.evaluate(SAVE); c, att = api("/api/exam/attempts", token=tok); c2, late = api("/api/exam/submit", "POST", token=tok, body={"id": sid, "answers": {}, "unfinished": True}); await s.shot("withdrawn")
    ok("withdrawn: no sitting left, no attempt recorded, nothing shown, the server lists it as withdrawn, and the wait is on screen", st["sitting"] is None and st["attempts"] == [] and att["attempts"] == [] and [x["how"] for x in att["closed"]] == ["withdrawn"] and "withdrawn" in after.lower() and "correct answer" not in after and await pg.query_selector('#exam [data-closed="wait"]') is not None, after[:160].replace("\n", " "))
    ok("a hand-in sent for the withdrawn sitting afterwards is refused, with no answers", c2 == 409 and late["why"] == "withdrawn" and not LEAK(late))
    ok("no page error in scenario h", not [e for e in s.errs if "401" not in e and "405" not in e and "403" not in e], s.errs[:3]); await s.ctx.close()

async def main():
    st, h = api("/api/sync/health"); assert st == 200 and h.get("sync"), "the sync server is not answering on " + ORIGIN
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"])
        for name, fn in [("a", scenario_a), ("b", scenario_b), ("c", scenario_c), ("d", scenario_d), ("e", scenario_e), ("f", scenario_f), ("g", scenario_g), ("h", scenario_h)]:
            if name not in ONLY: continue
            t = time.time()
            try: await fn(browser)
            except Exception as e:
                import traceback; traceback.print_exc(); ok(f"scenario {name} ran to the end", False, repr(e)[:280])
                for c in browser.contexts:
                    for pg in c.pages:
                        try: await pg.screenshot(path=f"{OUT}/{name}-FAILED-{int(time.time()) % 10000}.jpg", quality=80, type="jpeg")
                        except Exception: pass
                    await c.close()
            print(f"scenario {name}: {round(time.time() - t)} s", flush=True)
        await browser.close()
    n = sum(1 for r in R if r["pass"]); by = {s: [sum(1 for r in R if r["scenario"] == s and r["pass"]), sum(1 for r in R if r["scenario"] == s)] for s in sorted({r["scenario"] for r in R})}
    json.dump({"run": RUN, "port": PORT, "passed": n, "total": len(R), "by_scenario": by, "results": R}, open(f"{OUT}/progression-results-{'-'.join(ONLY)}.json", "w"), indent=1)
    print(f"\n{n} of {len(R)} checks pass  " + "  ".join(f"{s}: {v[0]}/{v[1]}" for s, v in by.items())); sys.exit(0 if n == len(R) else 1)
if __name__ == "__main__": asyncio.run(main())
