"""pilot_journey_check.py: the path one student takes on a first day, end to end, against the REAL server (accounts + save sync).

     OVERLORD_PORT=8192 OVERLORD_DATA=/some/empty/dir node server/overlord-server.mjs
     uv run --with playwright --with numpy --with scipy python3 tools/pilot_journey_check.py OUT_DIR tools/test-account.example.json 8192 [DATA_DIR]

What it does, with the page's own controls (typing, clicks, W A S D and Q; nothing is teleported and no page function is called to
perform a step):
  device A  create the account at the sign-in card -> choose a character -> walk in -> walk from the forecourt to pre-op holding
            -> open a bay with E -> open the Student Workstation -> tick the chart review, ask three interview questions, fill the
            required care-plan items, submit -> take the patient to the operating room -> run the standard induction and the
            emergence with the step list -> handover -> debrief -> send the patient to recovery
  server    the save's revision is read back from the server (GET /api/sync/save) and, when DATA_DIR is given, from the files on disk
  device B  a second browser context with empty storage signs in with the same account: is the case there, and what is not?
  reverse   device A's tab is closed, device B changes something, device A opens again: does it arrive?
  conflict  both devices are open; B records a case; A, which has not reloaded, saves something ordinary: B's case must still be
            there (saves are merged, not replaced: core/merge.js), and A must be told it was behind

Since 2026-11-23 the steps that were only reported are checked: the pre-op work reaches the server and the second device, the
submit button says what is missing, the debrief does not contradict itself, and neither device logs a console error, a failed
request or a request to an outside host.

Page internals are READ to know where things are (station positions, the walking code's floor map for route planning, the
patient's state for waits) and to confirm results. They are never used to perform a step. The simulated clock is run at the
panel's own 8x setting. A video of device A is recorded.

This is a check of what happens, not of clinical content and not of how it looks. Exit code 0 means every step that was
expected to work did; the things a new student would stumble on are printed as NOTE lines and written to the results file."""
import sys, os, json, math, time, urllib.request
import drug_ui      # the taps a student makes in the drug drawer (world/js/drug_drawer.js)
from ecg_drive import ecg_on_taps      # the five ECG leads, put on by hand (world/js/or_ecg.js)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from walk_common import STATE, GRID, plan, to_grid, ang
from scipy import ndimage as ndi

WORLD = "window.__ov && __ov.world && __ov.places && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
CHROME = ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]      # no autoplay flag: sound must start the way it does for a student


class Walker:
    """The current key scheme: W/S walk, A/D step sideways, Q turns left (there is no key that turns right; the mouse does that).
    go() plans on the walking code's own floor map and walks the route with those keys only."""
    def __init__(self, pg, bounds):
        self.pg, self.bounds, self.snags, self.metres, self.seconds = pg, bounds, [], 0.0, 0.0
    def st(self): return self.pg.evaluate(STATE)
    def turn_to(self, yaw, tol=0.09, timeout=9.0):
        """Q only: a left turn, however far round that is."""
        pg = self.pg; t0 = time.time(); held = False
        try:
            while time.time() - t0 < timeout:
                e = ang(yaw - self.st()["yaw"])
                if abs(e) < tol: break
                if not held: pg.keyboard.down("KeyQ"); held = True
                pg.wait_for_timeout(8 if abs(e) < 0.5 else 40)
        finally:
            if held: pg.keyboard.up("KeyQ")
        return abs(ang(yaw - self.st()["yaw"]))
    def walk_to(self, x, z, near=0.3, label="", face=True):
        pg = self.pg; s = self.st(); d = math.hypot(x - s["x"], z - s["z"])
        if d < near: return True
        if face and d > 0.9: self.turn_to(math.atan2(x - s["x"], z - s["z"]), tol=0.2)
        held = set(); t0 = time.time(); mark = (s["x"], s["z"], t0); ok = False; last = (s["x"], s["z"])
        try:
            while time.time() - t0 < d / 0.8 + 6:
                s = self.st(); self.metres += math.hypot(s["x"] - last[0], s["z"] - last[1]); last = (s["x"], s["z"])
                dx, dz = x - s["x"], z - s["z"]; d = math.hypot(dx, dz)
                if d < near: ok = True; break
                f = (dx * math.sin(s["yaw"]) + dz * math.cos(s["yaw"])) / d; l = (dx * math.cos(s["yaw"]) - dz * math.sin(s["yaw"])) / d
                want = set()
                if f > 0.38: want.add("KeyW")
                elif f < -0.38: want.add("KeyS")
                if l > 0.38: want.add("KeyA")
                elif l < -0.38: want.add("KeyD")
                for k in held - want: pg.keyboard.up(k)
                for k in want - held: pg.keyboard.down(k)
                held = want; now = time.time()
                if math.hypot(s["x"] - mark[0], s["z"] - mark[1]) > 0.1: mark = (s["x"], s["z"], now)
                elif now - mark[2] > 1.5: self.snags.append({"at": [round(s["x"], 2), round(s["z"], 2)], "toward": [round(x, 2), round(z, 2)], "on": label}); break
                pg.wait_for_timeout(16)
        finally:
            for k in held: pg.keyboard.up(k)
        self.seconds += time.time() - t0; pg.wait_for_timeout(260); return ok
    def go(self, x, z, label, near=0.3):
        for _ in range(4):
            s = self.st(); x0, z0, x1, z1 = self.bounds; step = 0.08
            g = to_grid(self.pg.evaluate(GRID, [x0, z0, x1, z1, step])); cl = ndi.distance_transform_edt(g) * step
            path = plan(g, cl, step, (s["x"], s["z"]), (x, z), x0, z0)
            if path is None: return False
            done = True
            for i, (px, pz) in enumerate(path[1:]):
                if not self.walk_to(px, pz, near if i == len(path) - 2 else 0.34, label): done = False; break
            s = self.st()
            if done or math.hypot(x - s["x"], z - s["z"]) < near + 0.1: return True
        return False
    def to_station(self, key, label=None):
        """Walk to a station's ring. Returns (arrived, the prompt text on screen, seconds)."""
        pos = self.pg.evaluate("(k) => { const s = __ov.world.stations.find((q) => q.key === k); return s && [s.pos.x, s.pos.z, s.look[0], s.look[2]]; }", key)
        if not pos: return False, "", 0
        t0 = time.time(); ok = self.go(pos[0], pos[1], label or key, near=0.25); self.pg.wait_for_timeout(500)
        return ok, self.pg.inner_text("#wPrompt").strip(), round(time.time() - t0, 1)


def open_page(p, base, out=None, video=False, viewport=(1440, 900)):
    b = p.chromium.launch(channel="chrome", args=CHROME)
    kw = {"viewport": {"width": viewport[0], "height": viewport[1]}, "service_workers": "block"}
    if video: kw.update(record_video_dir=out + "/_vid", record_video_size={"width": viewport[0], "height": viewport[1]})
    ctx = b.new_context(**kw); pg = ctx.new_page(); pg.log = []; pg.net = []
    pg.on("pageerror", lambda e: pg.log.append(("pageerror", str(e)[:300], pg.url)))
    pg.on("console", lambda m: pg.log.append((m.type, m.text[:300], (m.location or {}).get("url", ""))) if m.type in ("error", "warning") else None)
    pg.on("response", lambda r: pg.net.append((r.status, r.request.method, r.url)))
    pg.on("requestfailed", lambda r: pg.net.append(("FAILED", r.method, r.url)))
    return b, ctx, pg


def sign_in(pg, base, acc, create=False, name=None):
    """The sign-in card, as a person uses it. Returns seconds from pressing the button to the building being walkable."""
    pg.goto(base); pg.wait_for_selector("#gate:not([hidden])", timeout=30000); pg.wait_for_timeout(700)
    pg.fill("#gUser", acc["username"]); pg.fill("#gPass", acc["password"]); t0 = time.time()
    # Where registration is closed the card has no "Create account" button (world/js/gate.js): the account was issued beforehand, so sign in.
    pg.click("#gReg" if create and pg.query_selector("#gReg") else "#gateForm button[type=submit]")
    pg.wait_for_function("!document.getElementById('gate') || document.getElementById('gate').hidden || document.getElementById('gErr').textContent", timeout=30000)
    err = pg.inner_text("#gErr") if pg.is_visible("#gate") else ""
    if err: return None, err
    pg.wait_for_function("document.body.dataset.screen === 'character' || document.body.dataset.screen === 'world'", timeout=30000)
    if pg.evaluate("document.body.dataset.screen") == "character":
        pg.wait_for_timeout(1500)
        if name: pg.fill("#cName", name)
        pg.click("#charGo")
    pg.wait_for_function(WORLD, timeout=180000); return round(time.time() - t0, 1), ""


def api(base_origin, path, token=None, method="GET", body=None):
    req = urllib.request.Request(base_origin + path, method=method, data=json.dumps(body).encode() if body is not None else None, headers={"content-type": "application/json", **({"authorization": "Bearer " + token} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=15) as r: return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"{}")


SNAP = "(() => { const C = __ov.periop.case; if (!C) return null; const s = C.runner.snapshot(); return { t: Math.round(s.t), hr: Math.round(s.hr), spo2: Math.round(s.spo2), eto2: Math.round(s.eto2), etco2: Math.round(s.etco2), dev: s.airwayDevice, status: s.status, tofRatio: +s.tofRatio.toFixed(2), mode: s.ventMode, say: C.lastSay }; })()"
HUD = "#caseHud"


class Case:
    """The case panel's own controls, pressed with the mouse and typed into (the same moves tools/periop_check.py makes)."""
    def __init__(self, pg): self.pg = pg
    def until(self, js, seconds=120):
        try: self.pg.wait_for_function(js, timeout=seconds * 1000); return True
        except Exception: return False
    def tab(self, t): self.pg.click(f'{HUD} [data-tab="{t}"]'); self.pg.wait_for_timeout(180)
    def act(self, *ids):
        pg = self.pg
        if pg.evaluate("(document.querySelector('#caseHud .body') || {dataset: {}}).dataset.tab") != "steps": self.tab("steps")
        for i in ids:
            if i == "ecg": ecg_on_taps(pg, HUD); continue      # the leads go on by hand: the Bedside place, then the pointer on each lead and on its ring with the F key (tools/ecg_drive.py)
            if not pg.query_selector(f'{HUD} [data-a="{i}"]'):
                for ph in pg.eval_on_selector_all(f"{HUD} [data-ph]", "els => els.map(e => e.dataset.ph)"):      # look in each folded phase, as a student would
                    pg.click(f'{HUD} [data-ph="{ph}"]'); pg.wait_for_timeout(160)
                    if pg.query_selector(f'{HUD} [data-a="{i}"]'): break
            pg.click(f'{HUD} [data-a="{i}"]'); pg.wait_for_timeout(200)
    def draw(self, drug, amount, unit):
        pg = self.pg; self.tab("drugs"); [pg.click(q) for q in drug_ui.draw_taps(drug, amount, unit)]; pg.wait_for_timeout(220)
    def give(self, label): self.tab("drugs"); self.pg.locator(drug_ui.give_row(label), has_text=label).locator("[data-give]").click(); self.pg.wait_for_timeout(220)
    def vent(self, **kw):
        pg = self.pg; self.tab("machine")
        for k, v in kw.items():
            if k == "mode": pg.select_option(f"{HUD} [name=mode]", str(v))
            else: pg.fill(f"{HUD} [name={k}]", str(v))
        pg.click(f"{HUD} form[data-f=vent] button.on"); pg.wait_for_timeout(220)
    def snap(self): return self.pg.evaluate(SNAP)


def main():
    from playwright.sync_api import sync_playwright
    OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8192"; DATA = sys.argv[4] if len(sys.argv) > 4 else None
    ORIGIN = f"http://127.0.0.1:{PORT}"; B = ORIGIN + "/world/"; os.makedirs(OUT, exist_ok=True); R = []; NOTES = []; T = {}
    def ok(name, cond, detail=""):
        R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:400]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:300] if detail else ""), flush=True); return bool(cond)
    def note(text): NOTES.append(text); print("NOTE " + text, flush=True)
    code, health = api(ORIGIN, "/api/sync/health")
    if not ok("the server behind the page keeps accounts and saves", code == 200 and health.get("sync") is True, json.dumps(health)): sys.exit(2)
    if health.get("commit") is None: note("/api/sync/health reports commit null: the server reads .git/HEAD as a file, which a git worktree does not have (server/overlord-server.mjs readGitHead).")
    with sync_playwright() as p:
        bA, ctxA, A = open_page(p, B, OUT, video=True); shot = lambda pg, n: pg.screenshot(path=f"{OUT}/{n}.png")
        # ------------------------------------------------------------ 1. the sign-in card
        A.goto(B); A.wait_for_selector("#gate:not([hidden])", timeout=30000); A.wait_for_timeout(900); fine = A.inner_text("#gateFine"); shot(A, "01-sign-in")
        ok("the sign-in card says, before a password is typed, that progress is kept on the server", "server" in fine.lower() and "follow you" in fine.lower(), fine)
        secs, err = sign_in(A, B, ACC, create=True, name="Pilot")
        if secs is None and "taken" in err.lower() or (secs is None and err): note(f"'Create account' answered: {err!r}; signing in instead (the account already exists on this server)."); secs, err = sign_in(A, B, ACC, create=False)
        if secs is None: ok("create the account, choose a character and walk in", False, err); sys.exit(1)
        A.wait_for_function("__ov.periop", timeout=120000); A.wait_for_timeout(600)
        card = A.evaluate("(() => { const c = document.getElementById('wWelcome'); return c ? c.innerText : ''; })()")
        ok("create the account, choose a character and walk in; a first-visit card shows the controls and offers 'See a patient'", secs is not None and "W A S D" in card and "Q and R" in card and "See a patient" in card, f"{secs} s from the button to a walkable building; card: {card[:90]!r}"); T["first entry s"] = secs
        A.wait_for_function("__ov.exhibits && __ov.exhibits.hasClinical && __ov.periop", timeout=120000); A.evaluate("__ov.periop.ready"); A.wait_for_timeout(1500); shot(A, "02-arrival")
        sess = A.evaluate("JSON.parse(localStorage.getItem('hemodynamic_overlord_session'))"); token = sess.get("token"); uid = sess.get("userId")
        ok("the session carries a server token (this is a synced account, not a browser-only one)", bool(token), f"user {uid}")
        goal = A.inner_text("#wGoal").replace("\n", " "); st0 = A.evaluate(STATE)
        note(f"On arrival the one-line goal reads: {goal!r}.")
        W = Walker(A, A.evaluate("__ov.world.level.bounds"))
        # ------------------------------------------------------------ 2. on foot to pre-op holding
        bays = A.evaluate("__ov.periop.bays.slice()"); sched = A.evaluate("Object.values(__ov.periop.byId).map(p => ({ id: p.id, label: p.label, an: p.anesthesia, room: p.room, time: p.time, proc: p.procedure }))"); by = {q["id"]: q for q in sched}
        okw, prompt, s1 = W.to_station("bay1"); here = W.st(); T["walk forecourt to bay 1 s"] = s1
        ok("walk from the forecourt to bay 1 of pre-op holding with W A S D and Q", okw and here["room"] == "preop", f"{s1} s, {round(W.metres, 1)} m walked, room {here['room']}, prompt {prompt!r}, snags {W.snags}"); shot(A, "03-preop-bay1")
        A.keyboard.press("KeyE"); A.wait_for_function("!document.getElementById('wPlace').hidden", timeout=8000); A.wait_for_timeout(1300); txt = A.inner_text("#wPlace"); pid = bays[0]; who = by[pid]["label"].replace("CN Rubric · ", "")
        ok("E opens the bay and names the patient", who.lower() in txt.lower(), txt.replace("\n", " ")[:200]); shot(A, "04-bay-panel")
        # The pilot content set asks for a decision at the bedside (proceed / postpone / consult, world/js/periop.js pilotChoices) in place of
        # the classic set's single "Take ... to the operating room" button. Either way nothing that starts a case may be live before a plan is in.
        PILOT_BAY = A.query_selector('#wPlace [data-dec]') is not None
        if PILOT_BAY:
            held = A.evaluate("[...document.querySelectorAll('#wPlace [data-dec]')].map((b) => [b.dataset.dec, b.disabled])")
            ok("without a care plan the bedside decisions (proceed, postpone, consult) are held back", held and all(d for _, d in held), json.dumps(held))
        else:
            go_dis = A.get_attribute('#wPlace [data-m="go"]', "disabled"); ok("without a care plan 'Take ... to the operating room' is held back", go_dis is not None)
        # ------------------------------------------------------------ 3. the Student Workstation: chart, interview, care plan
        t0 = time.time(); A.click('#wPlace [data-m="desk"]'); A.wait_for_function("!document.getElementById('desk').hidden", timeout=8000); F = A.frame_locator("#deskFrame")
        F.locator("#student-patient-title").wait_for(timeout=20000); A.wait_for_function("(n) => { const d = document.getElementById('deskFrame').contentDocument; return d && d.getElementById('student-patient-title') && d.getElementById('student-patient-title').textContent.toLowerCase().includes(n); }", arg=who.split(". ")[-1].lower(), timeout=20000)
        T["'Open the chart' to the chart on screen s"] = round(time.time() - t0, 1); A.wait_for_timeout(1200); step = A.evaluate("document.getElementById('deskFrame').contentDocument.querySelector('[data-step]:not([hidden])').dataset.step"); shot(A, "05-workstation-chart")
        ok("the Student Workstation opens over the building on this patient, at the chart", step == "chart", f"step {step}")
        boxes = F.locator("[data-review]"); n = boxes.count()
        for i in range(n): boxes.nth(i).check()
        F.locator("#student-next").click(); A.wait_for_timeout(700); shot(A, "06-workstation-interview")
        asked = []
        for q in ["When did you last eat or drink anything?", "Do you have any allergies to medications?", "Have you or anyone in your family had a problem with anesthesia?"]:
            F.locator("#patient-interview-input").fill(q); F.locator("#patient-interview-send").click()
            try: A.wait_for_function("(n) => document.getElementById('deskFrame').contentDocument.getElementById('student-interview-count').textContent.trim().startsWith(String(n))", arg=len(asked) + 1, timeout=25000)
            except Exception: pass
            A.wait_for_timeout(600); asked.append(q)
        tr = F.locator("#patient-interview-transcript").inner_text(); cnt = F.locator("#student-interview-count").inner_text(); shot(A, "07-interview-answers"); istat = F.locator("#patient-interview-status").inner_text().strip()
        if istat: note(f"The interview's own status line reads: {istat!r}")
        ok("three typed interview questions are answered and counted", cnt.strip().startswith("3"), cnt + " | " + tr.replace("\n", " ")[-260:])
        F.locator("#student-next").click(); A.wait_for_timeout(900); shot(A, "08-care-plan-empty")
        F.locator("#student-next").click(); A.wait_for_timeout(1200)      # SUBMIT PLAN with nothing filled in: what does the page say?
        gate = A.evaluate("(() => { const d = document.getElementById('deskFrame').contentDocument; return { step: d.querySelector('[data-step]:not([hidden])').dataset.step, text: (d.querySelector('.cp-missing, #careplan-result, #student-gate') || {}).innerText || '' }; })()")
        PLANKEY = A.evaluate("(id) => import('/core/userScope.js').then((m) => m.planKey(localStorage, id))", pid)      # the plan's own storage key: it carries the user id
        vis = A.evaluate("(() => { const d = document.getElementById('deskFrame').contentDocument, H = d.defaultView.innerHeight, out = []; for (const e of d.querySelectorAll('.cp-missing, .cp-status, #student-gate')) { const r = e.getBoundingClientRect(), t = e.innerText.trim(); if (t) out.push({ cls: e.className || e.id, text: t.slice(0, 140), top: Math.round(r.top), inView: e.offsetParent !== null && r.bottom > 0 && r.top < H }); } return { H, docH: d.documentElement.scrollHeight, out }; })()"); shot(A, "08b-empty-submit-result")
        seen = [q for q in vis["out"] if q["inView"] and ("asa" in q["text"].lower())]; off = [q for q in vis["out"] if not q["inView"] and "asa" in q["text"].lower() and q["top"] > 0]
        ok("an empty care plan is not accepted, and what is missing is said in the window, beside the button", gate["step"] == "plan" and bool(seen) and "still needed" in " ".join(q["text"].lower() for q in seen), json.dumps({"step": gate["step"], "in view": [q["text"] for q in seen], "window": vis["H"]})[:300])
        F.locator('[data-cp-tab="page1"]').click(); A.wait_for_timeout(300)
        KIND = "(n) => { const d = document.getElementById('deskFrame').contentDocument, e = d.querySelector('[name=\"' + n + '\"]'); return e ? { tag: e.tagName, opts: e.tagName === 'SELECT' ? [...e.options].map(o => o.value) : null, page: e.closest('[data-cp-page]') && e.closest('[data-cp-page]').dataset.cpPage } : null; }"
        def fill(name, value):
            k = A.evaluate(KIND, name)
            if not k: return False
            F.locator(f'[data-cp-tab="{k["page"]}"]').click(); A.wait_for_timeout(120); e = F.locator(f'[name="{name}"]').first
            if k["tag"] == "SELECT": e.select_option(value if value in k["opts"] else next(o for o in k["opts"] if o))
            else: e.fill(value)
            return True
        fill("asa", "2"); fill("decision", "proceed"); fill("technique", "GA with ETT"); fill("airwayPlanA", "Direct laryngoscopy, Mac 3, 7.5 cuffed tube")
        for i, (pr, im, pl) in enumerate([("Laparoscopy with pneumoperitoneum", "Higher airway pressures, CO2 absorption", "Controlled ventilation, watch end-tidal CO2"), ("Postoperative nausea risk", "Volatile and opioid exposure", "Two antiemetics"), ("Positioning", "Nerve injury", "Pad pressure points")], 1):
            fill(f"prob{i}_problem", pr); fill(f"prob{i}_implication", im); fill(f"prob{i}_plan", pl)
        shot(A, "09-care-plan-filled"); F.locator("#student-next").click()
        try: A.wait_for_function("(k) => { const r = JSON.parse(localStorage.getItem(k) || 'null'); return r && r.submittedAt; }", arg=PLANKEY, timeout=30000); sub = True
        except Exception: sub = False
        A.wait_for_timeout(1500); bar = A.inner_text("#deskState"); shot(A, "10-booth-grade"); T["workstation minutes (scripted, minimal answers)"] = round((time.time() - t0) / 60, 1)
        grade = A.evaluate("(k) => { const r = JSON.parse(localStorage.getItem(k) || 'null'); return r && { percent: r.grade && r.grade.percent, source: r.verdictSource, verdict: (r.verdict || '').slice(0, 160) }; }", PLANKEY)
        said = A.evaluate("(() => { const d = document.getElementById('deskFrame').contentDocument, t = (id) => (d.getElementById(id) || {}).innerText || ''; return { who: t('patient-interview-kind'), graded: t('student-grade-kind'), pending: d.body.innerText.includes('Booth is reading your plan') }; })()")
        note(f"The interview says: {said['who']!r}. The grade says: {said['graded']!r}. 'Booth is reading your plan' on screen: {said['pending']}.")
        ok("the care plan is submitted with the five required items and graded", sub and "submitted" in bar.lower(), f"{bar} | {json.dumps(grade)}")
        calls = sorted({(s, m, u.split("127.0.0.1:" + PORT)[-1]) for s, m, u in A.net if "/api/" in u and "/api/sync" not in u and "/api/world" not in u})
        note(f"Routes outside sync that the Student Workstation called: {calls} (it asks /api/features once and does not call what this server says it lacks).")
        # ------------------------------------------------------------ 4. to the operating room
        go_btn = A.is_visible("#deskGo")
        if PILOT_BAY:
            ok("with the plan in, the workstation's bar offers 'Back to the bedside to decide'", go_btn and "decide" in A.inner_text("#deskGo").lower(), A.inner_text("#deskGo") if go_btn else "no #deskGo")
            A.click("#deskGo") if go_btn else A.click("#deskBack"); A.wait_for_timeout(1200)
            if A.is_hidden("#wPlace"): A.keyboard.press("KeyE"); A.wait_for_timeout(1200)
            A.fill("#wPlace [data-reasons]", "Fasted, airway assessed, plan in for the obesity and reflux risk."); A.click('#wPlace [data-dec="proceed"]')
            A.wait_for_selector('#wPlace [data-m="go"]', timeout=20000); shot(A, "10b-decided-proceed")
            ok("deciding 'Proceed today' with reasons records it and then offers the operating room", A.get_attribute('#wPlace [data-m="go"]', "disabled") is None, A.inner_text("#wPlace").replace("\n", " ")[:200])
            t_or = time.time(); A.click('#wPlace [data-m="go"]')
        else:
            ok("with the plan in, the workstation's bar offers 'Take to the operating room'", go_btn)
            t_or = time.time(); A.click("#deskGo") if go_btn else A.click("#deskBack")
            if not go_btn: A.wait_for_timeout(900); A.click('#wPlace [data-m="go"]')
        A.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); T["'Take to the operating room' to the brief s"] = round(time.time() - t_or, 1); A.wait_for_timeout(1500); shot(A, "11-or-brief")
        st = A.evaluate("({ room: __ov.world.room, kind: __ov.periop.case.kind, unplanned: __ov.periop.run.unplanned, started: __ov.periop.run.started })")
        ok("the patient is on the table in the operating room and the brief is up (you are placed there; the walk is skipped)", st["room"] == "or" and not st["unplanned"] and not st["started"], json.dumps(st))
        # ------------------------------------------------------------ 5. the whole case, with the step list
        C = Case(A); t_case = time.time(); A.click(f'{HUD} [data-start="list"]'); A.wait_for_timeout(1200)
        C.act("ppe", "timeout", "spo2", "nibp", "ecg"); A.wait_for_timeout(1200); A.click(f'{HUD} [data-view="monitor"]'); A.wait_for_timeout(1100); shot(A, "12-monitor-connected"); A.click(f'{HUD} [data-view="patient"]'); A.wait_for_timeout(700)
        C.act("baseline", "machine", "suction", "airwaykit", "iv"); C.draw("Propofol", 2, "mg/kg"); C.draw("Fentanyl", 100, "mcg"); C.draw("Rocuronium", 0.6, "mg/kg")
        A.click(f'{HUD} [data-speed="8"]'); C.act("sniff", "preox"); g1 = C.until("(() => { const s = __ov.periop.case.runner.snapshot(); return s.eto2 > 90 && s.t > 185; })()", 120); C.act("eto2")
        C.give("Fentanyl"); C.give("Propofol"); g2 = C.until("__ov.periop.case.runner.snapshot().status >= 2", 90); C.act("lash", "mask", "apnea"); C.give("Rocuronium"); C.act("reassess1", "eyes")
        g3 = C.until("(() => { const s = __ov.periop.case.runner.snapshot(); return s.tof === 0 || s.tofRatio === 0; })()", 120); C.act("tof", "open", "blade"); A.wait_for_timeout(700); shot(A, "13-laryngoscopy")
        C.act("view"); gb = C.until("(() => { const q = __ov.periop.kits.find(q => q.name === 'orTube').state(); return q.scope.inMouth && q.scope.lift > 0.98 && !q.assisted.length; })()", 40); C.act("tube"); gt = C.until("(() => { const q = __ov.periop.kits.find(q => q.name === 'orTube').state(); return q.tube.state === 'tracheal' && !q.assisted.length; })()", 40); C.act("stylet", "cuff", "circuit"); g4 = gb and gt and C.until("__ov.periop.case.runner.snapshot().airwayDevice === 'intubated'", 90); C.act("bladeout")      # the room's laryngoscopy is by hand now (js/or_tube.js): the list's steps make the same movements for you; the engine is given the tube once it is tracheal in the airway model, cuff up, circuit on
        C.vent(mode=1, tv=480, rr=12, peep=5, o2=1, air=1); A.fill(f"{HUD} [name=dial]", "2"); A.click(f"{HUD} form[data-f=agent] button.on"); A.wait_for_timeout(300)
        g5 = C.until("(() => { const s = __ov.periop.case.runner.snapshot(); return s.capnogramPresent && s.etco2 > 20 && s.ventMode === 1; })()", 90); C.act("etco2", "chest", "breath", "epigastric", "secure", "reassess2", "agentcheck"); shot(A, "14-intubated-ventilated"); C.act("ready"); A.wait_for_timeout(500)
        ind = A.evaluate("(() => { const sh = __ov.periop.case.sheet('induction'); return { final: sh.final, percent: sh.percent, pass: sh.pass }; })()")
        ok("induction: monitors, pre-oxygenation, drugs, laryngoscopy, tube, ventilator, 'ready' closes the rubric", g1 and g2 and g3 and g4 and g5 and ind["final"], json.dumps(ind))
        C.act("closing"); C.tab("machine"); A.click(f"{HUD} [data-agentoff]"); C.vent(o2=10, air=0); C.act("tof"); C.draw("Sugammadex", 4, "mg/kg"); C.give("Sugammadex")
        e1 = C.until("__ov.periop.case.runner.snapshot().tofRatio >= 0.9", 150); C.act("tof"); C.vent(mode=0)
        e2 = C.until("(() => { const s = __ov.periop.case.runner.snapshot(); return s.spont && s.spontaneousRR >= 8 && s.spontaneousTV >= 5 * __ov.periop.case.weightKg; })()", 240); C.act("spont", "untape", "suctionop", "loosen", "reassess3")
        e3 = C.until("__ov.periop.case.runner.snapshot().status === 0", 300); C.act("commands", "cuffdown", "extubate"); A.wait_for_timeout(600); C.act("o2device", "obstruction", "stable"); shot(A, "15-extubated"); C.act("handover")
        A.wait_for_function("!document.getElementById('wPlace').hidden && document.getElementById('wPlace').innerText.toLowerCase().includes('debrief')", timeout=20000); A.wait_for_timeout(900); deb = A.inner_text("#wPlace"); shot(A, "16-debrief"); last = A.evaluate("__ov.periop.last")
        open(f"{OUT}/debrief.txt", "w").write(deb); short = A.evaluate("(() => { const C = __ov.periop.case, out = {}; for (const k of ['induction', 'emergence']) { const sh = C.sheet(k); if (sh) out[k] = { percent: sh.percent, raw: sh.raw, max: sh.max, pass: sh.pass, criticalsMissed: sh.criticalsMissed, passRule: sh.passRule, notFull: sh.items.filter(q => q.points !== 2).map(q => ({ n: q.n, critical: q.critical, points: q.points, by: q.by, missing: q.missing, text: q.text.split('\\n')[0] })) }; } return out; })()")
        clash = [k for k, sh in (short or {}).items() if sh["pass"] and sh["criticalsMissed"] and (sh["passRule"] or {}).get("requireEveryCriticalPerformed")]
        clash_text = "meets the pass rule" in deb and "Critical items not fully performed" in deb.split("Drugs given")[0] and bool(clash)
        T["case wall-clock minutes at 8x (scripted)"] = round((time.time() - t_case) / 60, 1); T["case simulated minutes"] = last and last.get("minutes")
        ok("emergence, extubation and handover end in a debrief with both rubrics, and no sheet says it passed beside a critical item not performed", e1 and e2 and e3 and "case complete" in deb.lower() and last and last["ended"] == "handover" and not clash and not clash_text, f"contradicting sheets: {clash}; " + json.dumps({k: [v['percent'], v['pass'], v['criticalsMissed']] for k, v in (short or {}).items()}) + " " + json.dumps(last)[:160])
        A.click('#wPlace [data-m="leave"]'); A.wait_for_timeout(3500); shot(A, "17-room-cleared")
        # ------------------------------------------------------------ 6. did the save land on the server?
        A.wait_for_timeout(2500); code, srv = api(ORIGIN, "/api/sync/save?slot=world", token); cases = (((srv.get("data") or {}).get("game") or {}).get("or") or {}).get("cases") or {}
        ok("the server holds the world save with this case in it", code == 200 and srv.get("rev", 0) > 0 and pid in cases, f"rev {srv.get('rev')}, updatedAt {srv.get('updatedAt')}, cases {list(cases)}, attempts {len((cases.get(pid) or {}).get('attempts', []))}"); T["server rev after the case"] = srv.get("rev")
        code2, app = api(ORIGIN, "/api/sync/save?slot=app", token)
        if DATA and os.path.isdir(DATA):
            files = [os.path.join(dp, f) for dp, _, fs in os.walk(DATA) for f in fs]; note(f"On disk under the data directory: {sorted(os.path.relpath(f, DATA) for f in files)[:12]}")
        code3, pre = api(ORIGIN, "/api/sync/save?slot=preop", token); pd = pre.get("data") or {}; splan = (pd.get("plans") or {}).get(pid) or {}; sturns = (pd.get("interviews") or {}).get(pid) or []; ssess = pd.get("session") or {}
        ok("the server holds the pre-op work too: the submitted care plan, the interview and the chart-review ticks", code3 == 200 and bool(splan.get("submittedAt")) and sum(1 for q in sturns if q.get("role") == "trainee") >= 3 and len([k for k, v in (ssess.get("reviewed") or {}).items() if v]) == 6, f"pre-op slot rev {pre.get('rev')}; plan submitted {bool(splan.get('submittedAt'))}; interview turns {len(sturns)}; ticks {ssess.get('reviewed')}")
        # ------------------------------------------------------------ 7. a second device
        bB, ctxB, Bp = open_page(p, B, OUT); secsB, errB = sign_in(Bp, B, ACC, create=False); T["second device sign-in to walkable s"] = secsB
        ok("a second, clean browser signs in with the same account", secsB is not None, f"{secsB} s; {errB}")
        Bp.wait_for_function("__ov.periop", timeout=120000); Bp.evaluate("__ov.periop.ready"); Bp.wait_for_timeout(1500); shot(Bp, "18-device-B-arrival")
        seen = Bp.evaluate("(id) => { const g = __ov.state.game, c = (g.or && g.or.cases && g.or.cases[id]) || null; return { case: !!c, attempts: c ? c.attempts.length : 0, induction: c ? c.attempts.at(-1).induction : null, character: __ov.state.character, attemptsLog: __ov.state.learning.attempts.length, plan: null, bays: __ov.periop.bays.slice(), visits: __ov.state.visits }; }", pid)
        seen["plan"] = Bp.evaluate("async (id) => { const m = await import('/ui/carePlanSheet.js'), w = await import('/ui/studentWorkflow.js'); const r = m.loadStoredPlan(localStorage, id); return r ? { submitted: !!r.submittedAt, percent: r.grade && r.grade.percent, interviewTurns: w.readInterview(localStorage, id).length } : null; }", pid)
        ok("device B shows the finished case, the character, the learning record and the submitted care plan with its interview, without being told anything", seen["case"] and seen["attempts"] >= 1 and seen["character"] and seen["attemptsLog"] >= 2 and bool(seen["plan"]) and seen["plan"]["submitted"] and seen["plan"]["interviewTurns"] >= 6, json.dumps(seen)[:400])
        Wb = Walker(Bp, Bp.evaluate("__ov.world.level.bounds")); okb, pr, sb = Wb.to_station("schedule"); Bp.keyboard.press("KeyE"); Bp.wait_for_function("!document.getElementById('wPlace').hidden", timeout=8000); Bp.wait_for_timeout(1000)
        row = Bp.inner_text(f'#wPlace [data-p="{pid}"]'); ok("on device B the schedule board marks that patient done", "done" in row.lower(), row.replace("\n", " ")); shot(Bp, "19-device-B-schedule")
        # ------------------------------------------------------------ 8. the reverse direction, handed over cleanly: A's tab is closed first
        reopen = lambda pg: (pg.goto(B), pg.wait_for_function(WORLD, timeout=180000), pg.wait_for_function("__ov.periop", timeout=60000), pg.evaluate("__ov.periop.ready"), pg.wait_for_timeout(1500))
        srv_now = lambda: api(ORIGIN, "/api/sync/save?slot=world", token)[1]; srv_bays = lambda d: d["data"]["game"]["or"]["bays"]; srv_cases = lambda d: {k: len(v["attempts"]) for k, v in (d["data"]["game"]["or"].get("cases") or {}).items()}
        A.goto(ORIGIN + "/world/blank.html"); A.wait_for_timeout(2500); r0 = srv_now()["rev"]      # leaving the page is what closing the tab does: the last save is flushed
        other = next(q["id"] for q in sched if q["id"] not in Bp.evaluate("__ov.periop.bays.slice()") and q["an"].lower().startswith("general") and q["id"] != pid)
        Bp.click('#wPlace [data-bay="4"]'); Bp.click(f'#wPlace [data-p="{other}"]'); Bp.wait_for_timeout(4500); s3 = srv_now()
        ok("device B's change (a different patient brought to bay 4) reaches the server", s3["rev"] > r0 and srv_bays(s3)[3] == other, f"rev {r0} -> {s3['rev']}; bays {srv_bays(s3)}")
        reopen(A); afterA = A.evaluate("__ov.periop.bays.slice()")
        ok("reverse direction, A closed before B worked: A opens again and shows B's change", afterA[3] == other, f"A bays {afterA}; server rev {srv_now()['rev']}"); shot(A, "20-device-A-sees-B-change")
        # ------------------------------------------------------------ 9. both devices open at once: B records a case, A (idle, stale) then saves anything at all
        Bp.keyboard.press("Escape"); Bp.wait_for_timeout(400); p2 = Bp.evaluate("__ov.periop.bays[1]"); okb2, _, _ = Wb.to_station("bay2"); Bp.keyboard.press("KeyE"); Bp.wait_for_function("!document.getElementById('wPlace').hidden", timeout=8000); Bp.wait_for_timeout(900)
        Bp.click('#wPlace [data-m="skip"]'); Bp.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); Bp.wait_for_timeout(1000)
        Cb = Case(Bp); Bp.click(f'{HUD} [data-start="list"]'); Bp.wait_for_timeout(900); Cb.act("ppe", "timeout", "spo2"); Bp.click(f"{HUD} [data-end]")
        Bp.wait_for_function("!document.getElementById('wPlace').hidden && document.getElementById('wPlace').innerText.toLowerCase().includes('debrief')", timeout=20000); Bp.wait_for_timeout(700); Bp.click('#wPlace [data-m="leave"]'); Bp.wait_for_timeout(5000)
        sB = srv_now(); ok("device B records a case (unplanned, stopped early) and the server has it", p2 in srv_cases(sB), f"rev {sB['rev']}; cases on the server {srv_cases(sB)}"); shot(Bp, "21-device-B-recorded-case")
        # A has been open the whole time and has not reloaded. It now does one ordinary thing that saves: opens the schedule board and steps back.
        okA, _, _ = W.to_station("schedule"); A.keyboard.press("KeyE"); A.wait_for_function("!document.getElementById('wPlace').hidden", timeout=8000); A.wait_for_timeout(700); A.keyboard.press("Escape"); A.wait_for_timeout(5000)
        sA = srv_now(); lost_live = p2 not in srv_cases(sA)
        ok("both open: B's recorded case is still on the server after A (stale, never reloaded) saves", not lost_live, f"rev {sB['rev']} -> {sA['rev']}; cases on the server now {srv_cases(sA)}")
        try: A.wait_for_function("(() => { const n = document.getElementById('syncNote'); return n && n.textContent; })()", timeout=70000)      # A is visible and idle: it asks the server every 45 s
        except Exception: pass
        told = A.evaluate("(() => { const n = document.getElementById('syncNote'); return n ? n.textContent : ''; })()"); a_has = A.evaluate("(id) => !!(__ov.state.game.or.cases || {})[id]", p2)
        reopen(Bp); b_view = Bp.evaluate("(id) => ({ has: !!(__ov.state.game.or.cases || {})[id], stash: Object.keys(localStorage).filter(k => k.startsWith('hemodynamic_overlord_stash_')), toast: document.getElementById('wToast').innerText })", p2); shot(Bp, "22-device-B-after-reload")
        ok("both open: after B reloads, B still shows the case it recorded", b_view["has"], json.dumps(b_view))
        kept = []
        if DATA and os.path.isdir(os.path.join(DATA, "conflicts")):
            for f in sorted(os.listdir(os.path.join(DATA, "conflicts"))):
                try: d = json.load(open(os.path.join(DATA, "conflicts", f))); kept.append((f, p2 in (((d.get("data") or {}).get("game") or {}).get("or") or {}).get("cases", {})))
                except Exception: pass
        revs = sorted(f for f in os.listdir(os.path.join(DATA, "revisions")) if "__world__" in f) if DATA and os.path.isdir(os.path.join(DATA, "revisions")) else None
        ok("both open: the device that was behind is told so, now holds B's case itself, and the server kept its revisions", "behind" in told.lower() and "nothing was replaced" in told.lower() and a_has and (revs is None or len(revs) >= 3), f"A was told: {told!r}; A holds B's case: {a_has}; revision files for this slot on disk: {None if revs is None else len(revs)}; stale writes kept as they arrived: {len(kept)}")
        note(f"Conflict rule as it ran: saves are merged (core/merge.js; the server merges a write that was behind and keeps every revision). {'B’s recorded case was LOST' if lost_live else 'B’s case survived A’s stale save'}.")
        # ------------------------------------------------------------ what the pages said to the console and the network
        for name, pg in (("A", A), ("B", Bp)):
            errs = [l for l in pg.log if l[0] in ("error", "pageerror")]; bad = sorted({(s, m, u.split("127.0.0.1:" + PORT)[-1]) for s, m, u in pg.net if s == "FAILED" or (isinstance(s, int) and s >= 400)} - {("FAILED", "PUT", "/api/sync/save?slot=world"), ("FAILED", "GET", "/api/sync/save?slot=world"), ("FAILED", "GET", "/api/sync/save?slot=app"), ("FAILED", "PUT", "/api/sync/save?slot=app")}, key=str)
            ext = sorted({u.split("/")[2] for s, m, u in pg.net if u.startswith("http") and "127.0.0.1" not in u})
            ok(f"device {name}: no console errors, no failed requests and no request to an outside host on the whole path", not errs and not bad and not ext, f"{len(errs)} console errors {errs[:2]}; failed or 4xx/5xx: {bad[:8]}; hosts other than this server: {ext}")
            json.dump({"console": pg.log, "bad": bad, "external": ext}, open(f"{OUT}/device-{name}-log.json", "w"), indent=1)
        vid = A.video; ctxA.close(); ctxB.close(); bA.close(); bB.close()
        try: os.replace(vid.path(), f"{OUT}/journey-device-A.webm"); os.rmdir(OUT + "/_vid")
        except Exception as e: print("video", e)
    n = sum(1 for r in R if r["pass"]); json.dump({"passed": n, "total": len(R), "timings": T, "results": R, "notes": NOTES}, open(f"{OUT}/pilot-journey-results.json", "w"), indent=1)
    print(f"\n{n} of {len(R)} steps pass; timings {json.dumps(T)}"); sys.exit(0 if n == len(R) else 1)


if __name__ == "__main__":
    main()
