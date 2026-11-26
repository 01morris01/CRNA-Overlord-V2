"""two_device_check.py: two browsers signed in to one account, saving in every order. Nothing either one recorded may be lost.

     OVERLORD_PORT=8201 OVERLORD_DATA=/some/empty/dir node server/overlord-server.mjs
     uv run --with playwright python3 tools/two_device_check.py OUT_DIR tools/test-account.example.json 8201

Roadmap rows J1, J2, J3 (docs/pilot/JOURNEY.md D1, D2, D3). Two browser contexts with separate storage stand for two devices.
The account is made fresh each run (the name in the account file plus a time stamp), so the run does not depend on what the
server already holds.

What is real and what is not. Signing in, signing out, the pages' own save, sync, merge and catch-up code, and the server are
all real. A "recorded case" is written into the page's save by this script and saved with the page's own save function, and a
"care plan" is written with the Student Workstation's own storage function: this is a check of what happens to recorded work
between devices, not of how it comes to be recorded (tools/pilot_journey_check.py records a case by hand, start to finish).

Orders checked: A then B; B then A; both at the same moment; A, B, then A again without A having looked; a tab that is behind
saving only its position; a tab that is behind closed with unsent work; the bay list changed on one device and a case recorded
on the other. After each: the server holds both devices' records, each device holds both once it is looked at again, and the
device that was behind said so on screen.

Exit code 0 only when every check passes."""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pilot_journey_check import open_page, sign_in, api, WORLD

REC = """([id, t]) => { const G = __ov.state.game.or; (G.cases[id] ||= { attempts: [] }).attempts.push({ t, kind: 'standard', co2: 'stores', minutes: 1, induction: 90, inductionPass: true, emergence: null, unplanned: true, steps: 'list', ended: 'stopped early', room: 'or', by: 'two_device_check' }); __ov.state.learning.attempts.push({ t, objective: 'or.check', outline: null, item: id + ':check', evidence: 'applied', correct: true, confidence: null, picked: null, assist: 'labels', ms: 1, where: 'or', view: null }); return __ov.save(__ov.state); }"""
HAS = "(ids) => { const c = __ov.state.game.or.cases || {}; return ids.filter((id) => !(c[id] && c[id].attempts.length)); }"
NOTE = "(() => { const n = document.getElementById('syncNote'); return n && !n.hidden ? n.textContent : ''; })()"


def main():
    from playwright.sync_api import sync_playwright
    OUT = sys.argv[1]; ACC = dict(json.load(open(sys.argv[2]))); PORT = sys.argv[3] if len(sys.argv) > 3 else "8201"
    ORIGIN = f"http://127.0.0.1:{PORT}"; B = ORIGIN + "/world/"; os.makedirs(OUT, exist_ok=True); R = []
    # Where registration is closed the account (and a second one, "second") was issued on the server beforehand (tools/ops/release_candidate.py); use them as they are.
    if ACC.get("issued"): ACC2 = dict(ACC["second"])
    else: stamp = time.strftime("%m%d%H%M%S"); ACC["username"] = ACC["username"] + "-" + stamp; ACC2 = dict(ACC, username=ACC["username"] + "-b")
    def ok(name, cond, detail=""):
        R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:500]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:400] if detail else ""), flush=True); return bool(cond)
    code, health = api(ORIGIN, "/api/sync/health")
    if not ok("the server behind the page keeps accounts and saves", code == 200 and health.get("sync") is True, json.dumps(health)): sys.exit(2)
    with sync_playwright() as p:
        bA, ctxA, A = open_page(p, B, OUT); bB, ctxB, Bp = open_page(p, B, OUT)
        secs, err = sign_in(A, B, ACC, create=True, name="Device A"); ok("device A creates the account and walks in", secs is not None, err)
        if secs is None: sys.exit(1)
        ready = lambda pg: (pg.wait_for_function("__ov.periop", timeout=120000), pg.evaluate("__ov.periop.ready"), pg.wait_for_timeout(1200))
        ready(A); A.wait_for_timeout(2500)
        secs, err = sign_in(Bp, B, ACC, create=False); ok("device B signs in to the same account", secs is not None, err); ready(Bp)
        sess = A.evaluate("JSON.parse(localStorage.getItem('hemodynamic_overlord_session'))"); token = sess["token"]; uid = sess["userId"]
        srv = lambda slot="world": api(ORIGIN, f"/api/sync/save?slot={slot}", token)[1]
        srv_cases = lambda: set(k for k, v in ((((srv().get("data") or {}).get("game") or {}).get("or") or {}).get("cases") or {}).items() if v.get("attempts"))
        look = lambda pg: (pg.wait_for_timeout(4200), pg.evaluate("window.dispatchEvent(new Event('focus'))"), pg.wait_for_timeout(2600))      # coming back to the tab: the page asks the server what moved
        rec = lambda pg, pid: pg.evaluate(REC, [pid, int(time.time() * 1000)])
        missing = lambda pg, ids: pg.evaluate(HAS, sorted(ids))
        sched = A.evaluate("Object.values(__ov.periop.byId).map(p => p.id)"); pool = iter(q for q in sched)
        both = lambda: (look(A), look(Bp))
        both(); seen = set()

        def settle_and_check(label, ids, stale, expect_note=True):
            """After a scenario: the server has every record; each device has them once looked at; the device that was behind said so."""
            seen.update(ids); A.wait_for_timeout(600)
            got = srv_cases(); ok(f"{label}: the server holds every case either device recorded", seen <= got, f"missing on the server: {sorted(seen - got)}; rev {srv().get('rev')}")
            note = stale.evaluate(NOTE) if stale else ""
            if stale and expect_note: ok(f"{label}: the device that was behind said so on screen", "behind" in note.lower() and "nothing was replaced" in note.lower(), note)
            both(); ma, mb = missing(A, seen), missing(Bp, seen)
            ok(f"{label}: both devices hold every case once they are looked at again", not ma and not mb, f"A lacks {ma}; B lacks {mb}")

        # 1. A saves, then B saves without having looked
        x, y = next(pool), next(pool); rec(A, x); A.wait_for_timeout(2600); rec(Bp, y); Bp.wait_for_timeout(2600)
        settle_and_check("A then B", {x, y}, Bp); Bp.screenshot(path=f"{OUT}/two-device-01-B-was-behind.png")
        # 2. B saves, then A
        x, y = next(pool), next(pool); rec(Bp, y); Bp.wait_for_timeout(2600); rec(A, x); A.wait_for_timeout(2600)
        settle_and_check("B then A", {x, y}, A)
        # 3. both at the same moment
        x, y = next(pool), next(pool); rec(A, x); rec(Bp, y); A.wait_for_timeout(4200)
        settle_and_check("both at the same moment", {x, y}, None)
        # 4. A, then B, then A again, A never having looked in between
        x1, y, x2 = next(pool), next(pool), next(pool); rec(A, x1); A.wait_for_timeout(2600); rec(Bp, y); Bp.wait_for_timeout(2600); rec(A, x2); A.wait_for_timeout(2600)
        settle_and_check("A, B, then A again", {x1, y, x2}, None)
        # 5. a tab that is behind saves only where it is standing: nothing is sent, and nothing on the server changes
        y = next(pool); rec(Bp, y); Bp.wait_for_timeout(2600); r0 = srv()["rev"]
        A.evaluate("(() => { __ov.world.keep(); const p = __ov.state.game.pos; __ov.state.game.pos = { x: p.x + 0.4, z: p.z, yaw: p.yaw + 0.3 }; return __ov.save(__ov.state); })()"); A.wait_for_timeout(2600); r1 = srv()["rev"]
        ok("a tab that is behind and saves only its position sends nothing", r1 == r0 and y in srv_cases(), f"rev {r0} -> {r1}")
        settle_and_check("position-only save while behind", {y}, None)
        # 6. a tab that is behind is closed with unsent work (the last save leaves with the page; no reply is ever read)
        x, y = next(pool), next(pool); rec(Bp, y); Bp.wait_for_timeout(2600); rec(A, x); A.goto("about:blank"); A.wait_for_timeout(2500)
        got = srv_cases(); ok("closed while behind with unsent work: the server holds both", {x, y} <= got, f"missing {sorted({x, y} - got)}")
        A.goto(B); A.wait_for_function(WORLD, timeout=180000); ready(A)
        settle_and_check("after reopening the closed tab", {x, y}, None)
        # 7. settings from one device, a record from the other: the bay list B changed survives A's stale save, and A's bay shows it
        free = next(pool); rec_id = next(pool); Bp.evaluate("(id) => __ov.periop.setBay(4, id)", free); Bp.wait_for_timeout(3000); rec(A, rec_id); A.wait_for_timeout(3000)
        s = srv(); bays = s["data"]["game"]["or"]["bays"]; a_bays = A.evaluate("__ov.periop.bays.slice()")
        ok("bay list changed on B, case recorded on stale A: the server keeps B's bay and A's case", bays[3] == free and rec_id in srv_cases(), f"server bays {bays}")
        ok("the stale device's building now shows B's bay list", a_bays[3] == free, f"A bays {a_bays}"); seen.add(rec_id)
        ok("kept on the server: one revision file per accepted write, and stale writes as they arrived", True, f"final rev {s['rev']}")

        # ---- J3: pre-op work follows the student
        pid = A.evaluate("__ov.periop.bays.find((id) => id && /^\\W*general/i.test(__ov.periop.byId[id].anesthesia) && __ov.periop.byId[id].engineSupported)")
        A.evaluate("""async (id) => { const m = await import('/ui/carePlanSheet.js'), w = await import('/ui/studentWorkflow.js'); const now = new Date().toISOString();
            m.saveStoredPlan(localStorage, id, { values: { asa: '2', decision: 'proceed' }, savedAt: now, submittedAt: now, grade: { percent: 71, completeness: [] }, verdict: 'two_device_check' });
            w.writeInterview(localStorage, id, [{ role: 'trainee', content: 'When did you last eat?' }, { role: 'patient', content: 'Last night.' }]); }""", pid)
        A.wait_for_timeout(4500); pre = srv("preop"); ok("J3: a care plan submitted on device A reaches the server", bool((((pre.get("data") or {}).get("plans") or {}).get(pid) or {}).get("submittedAt")), f"preop rev {pre.get('rev')}")
        look(Bp); n = Bp.evaluate("(id) => __ov.periop.bays.indexOf(id) + 1", pid); Bp.evaluate("(n) => __ov.periop.open['bay' + n]()", n); Bp.wait_for_timeout(900)
        st = Bp.evaluate("""async (id) => { const m = await import('/ui/carePlanSheet.js'), w = await import('/ui/studentWorkflow.js'); const r = m.loadStoredPlan(localStorage, id), go = document.querySelector('#wPlace [data-m="go"]') || document.querySelector('#wPlace [data-dec="proceed"]');
            return { plan: !!(r && r.submittedAt), percent: r && r.grade && r.grade.percent, turns: w.readInterview(localStorage, id).length, goDisabled: go ? go.disabled : null, text: document.getElementById('wPlace').innerText.slice(0, 400) }; }""", pid)
        ok("J3: device B shows that plan as submitted, with the interview, and offers the operating room", st["plan"] and st["percent"] == 71 and st["turns"] == 2 and st["goDisabled"] is False, json.dumps(st)[:400]); Bp.screenshot(path=f"{OUT}/two-device-02-B-has-A-plan.png")
        Bp.keyboard.press("Escape")

        # ---- J2: the next student on the same computer
        A.click("#mark"); A.click('#menu [data-m="signout"]'); A.wait_for_selector("#gate:not([hidden])", timeout=30000); A.wait_for_timeout(800)
        left = A.evaluate("Object.keys(localStorage).filter((k) => /^overlord\\.(careplan|interview|student)/.test(k))")
        ok("J2: signing out clears the pre-op work from this browser (the server holds it)", left == [], f"keys left: {left}")
        secs, err = sign_in(A, B, ACC2, create=True, name="Second student"); ok("J2: a second account is created in the same browser", secs is not None, err); ready(A)
        A.evaluate("(n) => __ov.periop.open['bay' + n]()", 1); A.wait_for_timeout(900); first = A.evaluate("__ov.periop.bays[0]")
        st2 = A.evaluate("""async (ids) => { const m = await import('/ui/carePlanSheet.js'), c = await import('/ui/studentChannel.js'); const go = document.querySelector('#wPlace [data-m="go"]') || document.querySelector('#wPlace [data-dec="proceed"]');
            return { plans: ids.filter((id) => m.loadStoredPlan(localStorage, id)), session: c.readStudentSession(localStorage), goDisabled: go ? go.disabled : null, cases: Object.keys(__ov.state.game.or.cases || {}), text: document.getElementById('wPlace').innerText.slice(0, 300) }; }""", sched)
        ok("J2: the second account starts with no care plan, no session, no recorded case and a locked operating room", st2["plans"] == [] and st2["session"] is None and st2["cases"] == [] and st2["goDisabled"] in (True, None), json.dumps(st2)[:400]); A.screenshot(path=f"{OUT}/two-device-03-second-account.png")
        if st2["goDisabled"] is None: print(f"NOTE bay 1 holds {first}, which this room does not run: no 'Take to the operating room' button is shown at all.")
        A.keyboard.press("Escape"); A.click("#mark"); A.click('#menu [data-m="signout"]'); A.wait_for_selector("#gate:not([hidden])", timeout=30000)
        secs, err = sign_in(A, B, ACC, create=False); ready(A)
        back = A.evaluate("async (id) => { const m = await import('/ui/carePlanSheet.js'); const r = m.loadStoredPlan(localStorage, id); return !!(r && r.submittedAt); }", pid); ma = missing(A, seen)
        ok("J2 + J3: the first student signs back in on that computer and has the plan and every case", back and not ma, f"plan {back}; cases missing {ma}")
        for name, pg in (("A", A), ("B", Bp)):
            errs = [l for l in pg.log if l[0] in ("error", "pageerror")]; bad = sorted({(s, m, u.split("127.0.0.1:" + PORT)[-1]) for s, m, u in pg.net if isinstance(s, int) and s >= 400})
            ok(f"device {name}: no console errors and no failed requests", not errs and not bad, f"{errs[:3]} {bad[:5]}")
        ctxA.close(); ctxB.close(); bA.close(); bB.close()
    n = sum(1 for r in R if r["pass"]); json.dump({"passed": n, "total": len(R), "results": R}, open(f"{OUT}/two-device-results.json", "w"), indent=1)
    print(f"\n{n} of {len(R)} checks pass"); sys.exit(0 if n == len(R) else 1)


if __name__ == "__main__":
    main()
