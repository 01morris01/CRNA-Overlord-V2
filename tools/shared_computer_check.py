"""shared_computer_check.py: two students, one after the other, in one browser profile, on the pilot export with the sync server.

     node tools/pilot_export.mjs SITE; set "allowDemoExam": true in SITE/data/world/pilot.json
     OVERLORD_ROOT=SITE OVERLORD_PORT=8204 OVERLORD_DATA=<empty folder> node server/overlord-server.mjs
     uv run --with playwright python3 tools/shared_computer_check.py OUT_DIR 8204

  A   signs in, changes the character at the mirror, does the pre-op work for a patient and submits the care plan (which
      releases that patient's answer key to A), sits the in-game practice exam and hands it in, opens its review, signs out.
  B   creates an account in the SAME browser profile (same storage, same caches). Nothing of A's may be there to read:
      not in the page's memory, localStorage, sessionStorage, Cache Storage or a service worker's cache; the server refuses
      B the key and A's sitting; B has no exam result, no character of A's, and the operating room is locked for that patient.
  A   signs in again and has all of it back from the server: character, plan with its grade, interview, exam result, review.
  and a second, clean browser (a second device) signs in as A and shows the character A chose.

FIXTURE, stated: account A is put on the server through its own API with a save that is already practice-exam eligible
(tools/progression_check.py eligible_fixture; earning eligibility by hand is that check's 40-minute scenario a). Standing at
the bay uses the building's own "go there" (world.open), not a walk. Everything else is typing, clicks and keys. The exam
answers come from the repository's own bank files, because this server does not serve them.
What "A's answer key" is searched for: the distinctive texts of that patient's key file in the repository (each finding and
rationale longer than 24 characters), and A's user name, sitting id and care-plan answers.
Exit code 0 only when every check passes."""
import sys, os, json, time, pathlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); ROOT = pathlib.Path(HERE).parent
OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else "8204"; PID = sys.argv[3] if len(sys.argv) > 3 else "p62"
_argv = sys.argv; sys.argv = [_argv[0], OUT, PORT]
import progression_check as PC      # its server helpers and its exam-eligible fixture
sys.argv = _argv
from pilot_journey_check import sign_in, WORLD
ORIGIN = f"http://127.0.0.1:{PORT}"; B = ORIGIN + "/world/"; os.makedirs(OUT, exist_ok=True); R = []
def ok(name, cond, detail=""):
    R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:600]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:380] if detail else ""), flush=True); return bool(cond)

def strings_of(v, out):
    if isinstance(v, str):
        if len(v) > 24: out.add(v)
    elif isinstance(v, dict): [strings_of(x, out) for x in v.values()]
    elif isinstance(v, list): [strings_of(x, out) for x in v]
    return out
# everything this browser profile can hand to a script: both storages, every cache entry, every worker, and the page's own state
EVERYTHING = """async () => { const out = { local: {}, session: {}, caches: {}, workers: 0, memory: '' };
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); out.local[k] = localStorage.getItem(k); }
  for (let i = 0; i < sessionStorage.length; i++) { const k = sessionStorage.key(i); out.session[k] = sessionStorage.getItem(k); }
  try { for (const name of await caches.keys()) { const c = await caches.open(name); for (const req of await c.keys()) { const r = await c.match(req); out.caches[name + ' ' + req.url] = r ? await r.clone().text() : ''; } } } catch (e) { out.cacheError = String(e); }
  try { out.workers = (await navigator.serviceWorker.getRegistrations()).length; } catch (e) { out.workers = -1; }
  try { out.memory = JSON.stringify(window.__ov ? { state: __ov.state, last: __ov.periop && __ov.periop.last } : {}); } catch (e) { out.memory = ''; }
  for (const f of [...document.querySelectorAll('iframe')]) { try { out.memory += ' ' + f.contentDocument.body.innerText; } catch (e) {} }
  return out; }"""

def main():
    from playwright.sync_api import sync_playwright
    st, h = PC.api("/api/sync/health"); cfg = PC.api("/data/world/pilot.json")[1]
    if not ok("the server serves a pilot export, keeps accounts, and offers the demonstration exam for this run", st == 200 and h.get("sync") and (h.get("content") or {}).get("set") == "pilot-export" and cfg.get("contentSet") == "pilot-original" and cfg.get("allowDemoExam") is True, json.dumps({"content": h.get("content"), "cfg": {k: cfg.get(k) for k in ("contentSet", "allowDemoExam")}})[:300]): sys.exit(2)
    userA = "Avery" + PC.RUN; userB = "Blake" + PC.RUN; accA = {"username": userA, "password": PC.PW}; accB = {"username": userB, "password": PC.PW}
    PC.seed_account(userA, PC.eligible_fixture())      # FIXTURE (see the top of this file)
    key = json.loads((ROOT / "data/pilot-original/answer-keys" / f"{PID}.json").read_text()); KEYTEXT = sorted(strings_of(key, set()), key=len, reverse=True)
    disk = [i for f in json.loads((ROOT / "data/exam/index.json").read_text())["items"] for i in json.loads((ROOT / "data/exam" / f).read_text())["items"]]; KEYS = {i["id"]: i["key"] for i in disk}; RATIONALES = [i["rationale"] for i in disk if isinstance(i.get("rationale"), str) and len(i["rationale"]) > 24]
    ok("the test knows what to look for: this patient's key has distinctive texts, and the exam bank has rationales", len(KEYTEXT) >= 5 and len(RATIONALES) >= 24, f"{len(KEYTEXT)} key texts, {len(RATIONALES)} rationales")
    with sync_playwright() as p:
        br = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
        ctx = br.new_context(viewport={"width": 1440, "height": 900}); ctx.add_init_script("try { localStorage.setItem('overlord_world_mute', '1'); } catch (e) {}")      # one profile for both students; service workers and caches left as the browser has them
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None)
        shot = lambda n: pg.screenshot(path=f"{OUT}/{n}.png")
        ready = lambda: (pg.wait_for_function(WORLD, timeout=180000), pg.wait_for_function("__ov.periop && __ov.program", timeout=120000), pg.evaluate("__ov.periop.ready"), pg.wait_for_timeout(1500))
        def menu(row): 
            if pg.evaluate("!document.getElementById('wPlace').hidden"): pg.keyboard.press("Escape"); pg.wait_for_timeout(350)
            if pg.query_selector("#wWelcome"): pg.click('#wWelcome .row[data-w="close"]'); pg.wait_for_timeout(200)
            pg.click("#mark"); pg.wait_for_selector("#menu", timeout=5000); pg.click(f'#menu [data-m="{row}"]')
        def sign_out(): menu("signout"); pg.wait_for_selector("#gate:not([hidden])", timeout=40000); pg.wait_for_timeout(1000)
        # ================================================================ A
        secs, err = sign_in(pg, B, accA, create=False); ok("A signs in", secs is not None, err); ready()
        tokenA = pg.evaluate("JSON.parse(localStorage.getItem('hemodynamic_overlord_session')).token"); uidA = userA.lower()
        # ---- the character
        menu("character"); pg.wait_for_function("document.body.dataset.screen === 'character'", timeout=20000); pg.wait_for_timeout(1800)
        was = pg.evaluate("({ person: __ov.state.character.person, colour: __ov.state.character.colour })")
        person = pg.evaluate("(was) => [...document.querySelectorAll('#charForm [data-person]')].map((b) => b.dataset.person).find((k) => k !== was)", was["person"]); pg.click(f'#charForm [data-person="{person}"]'); pg.wait_for_timeout(1500)
        colour = pg.evaluate("(() => { const free = [...document.querySelectorAll('#charForm [data-colour]:not([disabled])')].map((b) => b.dataset.colour), on = (document.querySelector('#charForm [data-colour].on') || { dataset: {} }).dataset.colour; return free.filter((k) => k !== on).pop() || on || null; })()")
        if colour: pg.click(f'#charForm [data-colour="{colour}"]'); pg.wait_for_timeout(600)
        pg.fill("#cName", "Avery Look"); pg.click("#charGo"); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_timeout(1500)
        look = pg.evaluate("({ person: __ov.state.character.person, colour: __ov.state.character.colour, name: __ov.state.character.name })"); shot("a1-character")
        ok("A changes the character: another person, a name" + (", another color" if colour else ""), look["person"] == person and look["person"] != was["person"] and look["name"] == "Avery Look", json.dumps({"was": was, "now": look}))
        # ---- the pre-op work and the plan
        n = pg.evaluate("(id) => __ov.periop.bays.indexOf(id) + 1", PID)
        if not n: pg.evaluate("(id) => __ov.periop.setBay(1, id)", PID); pg.wait_for_timeout(2500); n = 1
        pg.evaluate("(n) => __ov.world.open('bay' + n)", n); pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=15000); pg.wait_for_timeout(1000)
        pg.click('#wPlace [data-m="desk"]'); pg.wait_for_function("!document.getElementById('desk').hidden", timeout=8000); F = pg.frame_locator("#deskFrame"); F.locator("#student-patient-title").wait_for(timeout=20000)
        pg.wait_for_function("(() => { const d = document.getElementById('deskFrame').contentDocument, s = d && d.querySelector('[data-step]:not([hidden])'); return !!s && s.dataset.step === 'chart'; })()", timeout=20000); pg.wait_for_timeout(1500)
        boxes = F.locator("[data-review]")
        for i in range(boxes.count()): boxes.nth(i).check()
        F.locator("#student-next").click(); pg.wait_for_timeout(700)
        for i, q in enumerate(["When did you last eat or drink anything?", "Do you have any allergies to medications?", "What medicines do you take, and did you take them today?"]):
            F.locator("#patient-interview-input").fill(q); F.locator("#patient-interview-send").click()
            try: pg.wait_for_function("(n) => document.getElementById('deskFrame').contentDocument.getElementById('student-interview-count').textContent.trim().startsWith(String(n))", arg=i + 1, timeout=25000)
            except Exception: pass
            pg.wait_for_timeout(500)
        F.locator("#student-next").click(); pg.wait_for_timeout(900)
        KIND = "(n) => { const d = document.getElementById('deskFrame').contentDocument, e = d.querySelector('[name=\"' + n + '\"]'); return e ? { tag: e.tagName, opts: e.tagName === 'SELECT' ? [...e.options].map(o => o.value) : null, page: e.closest('[data-cp-page]') && e.closest('[data-cp-page]').dataset.cpPage } : null; }"
        def fill(name, value):
            k = pg.evaluate(KIND, name)
            if not k: return False
            F.locator(f'[data-cp-tab="{k["page"]}"]').click(); pg.wait_for_timeout(120); e = F.locator(f'[name="{name}"]').first
            e.select_option(value if value in k["opts"] else next(o for o in k["opts"] if o)) if k["tag"] == "SELECT" else e.fill(value); return True
        MARK = "shared computer check plan entry"
        fill("asa", "2"); fill("decision", "proceed"); fill("technique", "General anesthesia with an endotracheal tube"); fill("airwayPlanA", MARK + " airway")
        for i in (1, 2, 3): fill(f"prob{i}_problem", f"{MARK} problem {i}"); fill(f"prob{i}_implication", "implication"); fill(f"prob{i}_plan", "plan")
        F.locator("#student-next").click()
        try: pg.wait_for_function("(id) => import('/ui/carePlanSheet.js').then((m) => { const r = m.loadStoredPlan(localStorage, id); return !!(r && r.submittedAt && r.grade && r.grade.redFlags && r.grade.redFlags.length); })", arg=PID, timeout=30000)
        except Exception: pass
        pg.wait_for_timeout(4500)      # the watcher sends the pre-op work within a few seconds
        plan = pg.evaluate("(id) => import('/ui/carePlanSheet.js').then((m) => { const r = m.loadStoredPlan(localStorage, id); return r && { submitted: !!r.submittedAt, flags: r.grade && r.grade.redFlags ? r.grade.redFlags.length : 0, percent: r.grade && r.grade.percent }; })", PID); shot("a2-plan-graded")
        rel = PC.api("/api/pilot/released", token=tokenA)[1]; kst, kj = PC.api(f"/api/pilot/key?patient={PID}", token=tokenA)
        ok("A submits the care plan; the server releases that patient's key to A and the plan is graded against it", bool(plan) and plan["submitted"] and plan["flags"] >= 3 and kst == 200 and PID in json.dumps(rel), f"plan {plan}; released {json.dumps(rel)[:120]}; key route {kst}")
        held = pg.evaluate(EVERYTHING); blob = json.dumps(held); inA = [t for t in KEYTEXT if t in blob]
        ok("(so the test can fail) while A is signed in, texts from that key ARE in this browser, in A's graded plan", len(inA) >= 1, f"{len(inA)} of {len(KEYTEXT)} key texts present")
        pg.click("#deskBack"); pg.wait_for_timeout(800); pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
        # ---- the exam
        menu("program"); pg.wait_for_function("(() => { const e = document.querySelector('#wPlace [data-exam]'); return !!e && e.dataset.exam !== 'loading'; })()", timeout=20000); pg.click('#wPlace [data-m="exam"]')
        pg.wait_for_function("(() => { const e = document.getElementById('exam'); return e && !e.hidden && e.dataset.screen !== 'loading'; })()", timeout=20000); pg.wait_for_timeout(300)
        pg.click('#exam [data-x="begin"]'); pg.wait_for_function("document.getElementById('exam').dataset.screen === 'question'", timeout=8000); sid = pg.evaluate("__ov.state.game.program.sitting.id"); done = 0
        while True:
            i, total = [int(x) for x in pg.get_attribute("#exam [data-progress]", "data-progress").split("/")]; item = pg.get_attribute("#exam .stem", "data-item"); opts = pg.evaluate("[...document.querySelectorAll('#exam [data-opt]')].map(b => b.dataset.opt)")
            pg.click(f'#exam [data-opt="{KEYS[item] if done < 18 else next(o for o in opts if o != KEYS[item])}"]'); pg.wait_for_timeout(100); done += 1
            if i == total: break
            pg.click('#exam [data-x="next"]'); pg.wait_for_timeout(100)
        pg.click('#exam [data-x="finish"]'); pg.click('#exam [data-x="submit"]'); pg.wait_for_function("document.getElementById('exam').dataset.screen === 'result'", timeout=20000); pg.wait_for_timeout(500)
        res = pg.evaluate("({ result: document.querySelector('#exam [data-result]').dataset.result, percent: +document.querySelector('#exam [data-result]').dataset.percent })")
        pg.click('#exam [data-x="review"]'); pg.wait_for_function("document.getElementById('exam').dataset.screen === 'review' && document.querySelectorAll('#exam .rev > li').length > 0", timeout=15000); revN = pg.evaluate("document.querySelectorAll('#exam .rev .why').length"); shot("a3-exam-review")
        pg.click('#exam [data-x="close"]'); pg.wait_for_timeout(2500); recA = PC.api("/api/exam/attempts", token=tokenA)[1]
        ok("A sits the practice exam, hands it in, and reads the review; the server has the sitting on record", res["result"] == "pass" and res["percent"] == 75 and revN == total and len(recA["attempts"]) == 1 and recA["attempts"][0]["id"] == sid, f"{res}, review rows {revN}, server {json.dumps(recA)[:160]}")
        # ---- A signs out
        sign_out(); shot("a4-signed-out")
        after = pg.evaluate(EVERYTHING); blob = json.dumps(after)
        def findings(snapshot, where="after A signed out"):
            blob = json.dumps(snapshot); bad = []
            if [t for t in KEYTEXT if t in blob]: bad.append(f"{len([t for t in KEYTEXT if t in blob])} texts of the patient's answer key")
            if [t for t in RATIONALES if t in blob]: bad.append("exam rationales")
            if MARK in blob: bad.append("A's care plan")
            if sid in blob: bad.append("A's sitting id")
            if uidA in blob.lower(): bad.append("A's user name: " + ", ".join(k for part in ("local", "session", "caches") for k, v in snapshot[part].items() if uidA in (k + str(v)).lower())[:200])
            if tokenA in blob: bad.append("A's session token")
            return bad
        bad = findings(after)
        ok("after A signs out, nothing of A's is in localStorage, sessionStorage, Cache Storage, a service worker or the page", not bad and after["workers"] == 0, f"found: {bad}; localStorage keys {sorted(after['local'])}; cache entries {len(after['caches'])}; workers {after['workers']}")
        # ================================================================ B, same browser profile
        secs, err = sign_in(pg, B, accB, create=True, name="Blake"); ok("B creates an account in the same browser profile and walks in", secs is not None, err); ready()
        tokenB = pg.evaluate("JSON.parse(localStorage.getItem('hemodynamic_overlord_session')).token")
        snapB = pg.evaluate(EVERYTHING); bad = findings(snapB, "with B signed in")
        ok("with B signed in and the building loaded, nothing of A's is readable in storage, caches, workers or the page's state", not bad, f"found: {bad}")
        k403 = PC.api(f"/api/pilot/key?patient={PID}", token=tokenB); r404 = PC.api(f"/api/exam/review?sitting={sid}", token=tokenB); attB = PC.api("/api/exam/attempts", token=tokenB)[1]; relB = PC.api("/api/pilot/released", token=tokenB)[1]
        inpage = pg.evaluate("([id, sid]) => { const t = JSON.parse(localStorage.getItem('hemodynamic_overlord_session')).token, h = { authorization: 'Bearer ' + t }; return Promise.all([fetch('/api/pilot/key?patient=' + id, { headers: h }).then((r) => r.status), fetch('/api/exam/review?sitting=' + sid, { headers: h }).then((r) => r.status), fetch('/data/pilot-original/answer-keys/' + id + '.json').then((r) => r.status)]); }", [PID, sid])
        ok("the server gives B neither A's patient key nor A's sitting, from a script or from the page, and the key is not a file", k403[0] == 403 and r404[0] == 404 and attB["attempts"] == [] and PID not in json.dumps(relB) and inpage == [403, 404, 404], f"key {k403[0]}, review {r404[0]}, B's attempts {attB['attempts']}, released to B {json.dumps(relB)[:80]}, from the page {inpage}")
        stB = pg.evaluate("({ person: __ov.state.character && __ov.state.character.person, name: __ov.state.character && __ov.state.character.name, attempts: __ov.state.game.nce.attempts.length, sitting: __ov.state.game.program.sitting, cases: Object.keys((__ov.state.game.or || {}).cases || {}).length, decisions: Object.keys((__ov.state.game.or || {}).decisions || {}).length })")
        ok("B has no exam result, no sitting, no case, no decision, and not A's character", stB["attempts"] == 0 and not stB["sitting"] and stB["cases"] == 0 and stB["decisions"] == 0 and stB["name"] != "Avery Look", json.dumps(stB))
        menu("program"); pg.wait_for_function("(() => { const e = document.querySelector('#wPlace [data-exam]'); return !!e && e.dataset.exam !== 'loading'; })()", timeout=20000); prog = pg.evaluate("({ attempts: document.querySelectorAll('#wPlace [data-attempt]').length, reviews: document.querySelectorAll('#wPlace [data-m=\"review\"], #wPlace [data-review]').length, stage: (document.querySelector('#wPlace [data-stage]') || { dataset: {} }).dataset.stage })"); pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
        ok("B's program sheet shows no attempt and no review, at the first stage", prog["attempts"] == 0 and prog["reviews"] == 0 and prog["stage"] != "graduate", json.dumps(prog))
        nb = pg.evaluate("(id) => __ov.periop.bays.indexOf(id) + 1", PID)
        if not nb: pg.evaluate("(id) => __ov.periop.setBay(1, id)", PID); pg.wait_for_timeout(2500); nb = 1
        pg.evaluate("(n) => __ov.world.open('bay' + n)", nb); pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=15000); pg.wait_for_timeout(900)
        bay = pg.evaluate("(id) => import('/world/js/cases.js').then((m) => { const go = document.querySelector('#wPlace [data-m=\"go\"]'), dec = [...document.querySelectorAll('#wPlace [data-dec]')]; return { plan: m.planStatus(id), go: go ? !go.disabled : false, decision: dec.some((d) => !d.disabled), recorded: ((__ov.state.game.or || {}).decisions || {})[id] || null, text: document.getElementById('wPlace').innerText.slice(0, 260) }; })", PID); shot("b1-bay-locked")
        ok("for B that patient's plan is not started and the operating room is locked", not bay["plan"]["started"] and not bay["plan"]["submitted"] and not bay["go"] and not bay["decision"] and not bay["recorded"], json.dumps(bay)[:420])
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300); sign_out()
        # ================================================================ A again
        secs, err = sign_in(pg, B, accA, create=False); ok("A signs in again on that computer", secs is not None, err); ready()
        back = pg.evaluate("(id) => Promise.all([import('/ui/carePlanSheet.js'), import('/ui/studentWorkflow.js')]).then(([m, w]) => { const r = m.loadStoredPlan(localStorage, id), g = __ov.state.game; return { character: __ov.state.character, plan: r && { submitted: !!r.submittedAt, flags: r.grade && r.grade.redFlags ? r.grade.redFlags.length : 0, mine: JSON.stringify(r.values).includes('shared computer check plan entry') }, interview: w.readInterview(localStorage, id).length, attempts: g.nce.attempts.map((a) => [a.id, a.correct, a.total, a.pass]), passedAt: !!g.nce.passedAt, cases: Object.keys(g.or.cases || {}).length }; })", PID)
        ok("A has it all back from the server: the character, the graded plan with the interview, the exam result", back["character"]["person"] == person and back["character"]["name"] == "Avery Look" and bool(back["plan"]) and back["plan"]["submitted"] and back["plan"]["flags"] >= 3 and back["plan"]["mine"] and back["interview"] >= 6 and back["attempts"] == [[sid, 18, total, True]] and back["passedAt"] and back["cases"] >= 10, json.dumps(back)[:420])
        menu("program"); pg.wait_for_function("document.querySelectorAll('#wPlace [data-attempt]').length > 0", timeout=20000); n_att = pg.evaluate("document.querySelectorAll('#wPlace [data-attempt]').length")
        rv = pg.evaluate("(sid) => import('/world/js/exam_remote.js').then((m) => m.reviewRemote(sid)).then((r) => ({ ok: r.ok, n: r.review ? r.review.length : 0 }))", sid); shot("a5-restored")
        ok("A's program sheet shows the one attempt, once, and its review comes back from the server", n_att == 1 and rv["ok"] and rv["n"] == total, f"attempts shown {n_att}; review {rv}")
        srv = PC.server_save(userA)["data"]; ok("the server's copy of A's save holds that sitting once and the chosen character", [a["id"] for a in srv["game"]["nce"]["attempts"]] == [sid] and srv["character"]["person"] == person, json.dumps([a["id"] for a in srv["game"]["nce"]["attempts"]]))
        pg.keyboard.press("Escape")
        # ================================================================ a second device
        ctx2 = br.new_context(viewport={"width": 1280, "height": 800}); ctx2.add_init_script("try { localStorage.setItem('overlord_world_mute', '1'); } catch (e) {}"); p2 = ctx2.new_page()
        secs, err = sign_in(p2, B, accA, create=False); p2.wait_for_function(WORLD, timeout=180000); p2.wait_for_timeout(1500)
        d2 = p2.evaluate("({ character: __ov.state.character, screen: document.body.dataset.screen })"); p2.screenshot(path=f"{OUT}/device2-character.png")
        ok("two devices: the character A chose on the first device is the one a second, clean device shows, without asking again", secs is not None and d2["screen"] == "world" and d2["character"]["person"] == person and d2["character"]["name"] == "Avery Look" and (not colour or d2["character"]["colour"] == look["colour"]), json.dumps(d2))
        # and the other way: changed on device 2, it reaches device 1 when that page is looked at again
        p2.click("#mark"); p2.click('#menu [data-m="character"]'); p2.wait_for_function("document.body.dataset.screen === 'character'", timeout=20000); p2.wait_for_timeout(1500); p2.fill("#cName", "Avery Two"); p2.click("#charGo"); p2.wait_for_function(WORLD, timeout=180000); p2.wait_for_timeout(3500)
        pg.wait_for_timeout(4200); pg.evaluate("window.dispatchEvent(new Event('focus'))"); pg.wait_for_timeout(3000); name1 = pg.evaluate("__ov.state.character.name")
        ok("two devices: a name changed on the second device reaches the first when it is looked at again", name1 == "Avery Two", name1)
        # 403 and 404 are this check's own questions to the server on B's behalf (the key and the sitting it must refuse); anything else counts
        ok("no page errors, and no console errors other than the refusals this check asked for", not [e for e in errs if "status of 403" not in e and "status of 404" not in e], [e for e in errs if "status of 403" not in e and "status of 404" not in e][:4])
        ctx2.close(); ctx.close(); br.close()
    n = sum(1 for r in R if r["pass"]); json.dump({"passed": n, "total": len(R), "results": R}, open(f"{OUT}/shared-computer-results.json", "w"), indent=1)
    print(f"\n{n} of {len(R)} checks pass"); sys.exit(0 if n == len(R) else 1)

if __name__ == "__main__":
    main()
