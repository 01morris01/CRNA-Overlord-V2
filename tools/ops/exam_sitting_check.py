"""exam_sitting_check.py: one full practice-exam sitting on a RUNNING server, through the page and through the API.

    uv run --with playwright==1.65.2 python3 tools/ops/exam_sitting_check.py BASE_URL OUT_DIR ACCOUNT_UI.json ACCOUNT_API.json

For a server that offers the demonstration form (staging deployed with -DemoExam on). Two issued accounts are needed.

FIXTURE, stated plainly: an account may sit only when its save holds six tasks and ten cases. Doing that by hand takes
hours, so each account's world save is replaced through the server's own save route with the exam-eligible save that
tools/progression_check.py builds from task and case records with the game's own rules (eligible_fixture). Whatever those
two accounts had saved is overwritten. The server then works out eligibility itself from the records in that save.
Everything after the fixture is real: the page's own buttons for account 1, plain HTTP calls for account 2.

  page  sign in -> menu -> Your program -> the exam -> the demonstration label -> begin -> 24 questions answered with the
        first option -> finish -> check -> hand in -> result -> review with keys and rationales -> the attempt on record
  API   status -> start (questions carry no key, rationale or reference) -> a second start is refused (one open sitting)
        -> submit -> score and review for that sitting -> the same hand-in again returns the same result -> a different
        hand-in is refused -> review by id -> another account asking for that sitting gets nothing -> the wait or the
        closed exam is now reported by status
Exit 0 when every line passes."""
import sys, os, json, re, subprocess, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

BASE, OUT = sys.argv[1].rstrip("/"), sys.argv[2]; A1, A2 = json.load(open(sys.argv[3])), json.load(open(sys.argv[4])); os.makedirs(OUT, exist_ok=True)
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
results = []
def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": str(detail)}); print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({str(detail)[:420]})" if detail != "" else ""), flush=True)
def api(path, method="GET", token=None, body=None):
    h = {"content-type": "application/json"}
    if token: h["authorization"] = "Bearer " + token
    req = urllib.request.Request(BASE + path, method=method, headers=h, data=None if body is None and method == "GET" else json.dumps(body or {}).encode())
    try:
        with urllib.request.urlopen(req, timeout=30) as r: t = r.read().decode(); return r.status, json.loads(t), t
    except urllib.error.HTTPError as e:
        t = e.read().decode()
        try: return e.code, json.loads(t), t
        except Exception: return e.code, {}, t
LEAK = re.compile(r'"(rationale|key|references)"\s*:')

# the fixture builder is the progression check's own function, taken from its source so the two cannot drift apart
src = open(os.path.join(ROOT, "tools", "progression_check.py"), encoding="utf-8").read()
m = re.search(r"^def eligible_fixture\(\):.*?(?=^# =====)", src, re.S | re.M); ns = {"json": json, "ROOT": ROOT, "subprocess": subprocess}; exec(m.group(0), ns)
def make_eligible(acc):
    st, lg, _ = api("/api/sync/login", "POST", body=acc); assert st == 200, f"{acc['username']} cannot sign in: {lg}"
    tok = lg["token"]; _, cur, _ = api("/api/sync/save?slot=world", token=tok)
    fx = ns["eligible_fixture"](); fx["character"]["name"] = acc["username"]
    st, put, _ = api("/api/sync/save?slot=world", "PUT", token=tok, body={"baseRev": cur.get("rev", 0), "data": fx}); assert st == 200, put
    return tok

h = api("/api/sync/health")[1]
print(f"=== practice-exam sitting on {BASE}: commit {str(h.get('commit'))[:7]} on {h.get('branch')}, content {(h.get('content') or {}).get('set')}, demoExam {h.get('demoExam')}, registration {h.get('registration')} ===")
check("the server says demonstration forms are on for this instance", h.get("demoExam") is True, f"health.demoExam = {h.get('demoExam')}")
flags = api("/data/world/pilot.json")[1]
check("the page is told the same, and that the operator set it, not the build", flags.get("allowDemoExam") is True and "operator" in str(flags.get("allowDemoExamSetBy")), {k: flags.get(k) for k in ("contentSet", "allowDemoExam", "allowDemoExamSetBy")})

# ---------------------------------------------------------------- through the API (account 2)
t2 = make_eligible(A2); t1 = make_eligible(A1)
st, s0, raw = api("/api/exam/status", token=t2)
check("API: FIXTURE save in place; the server works out eligibility itself and offers a sitting", st == 200 and s0.get("maySit") is True, f"maySit {s0.get('maySit')} why {s0.get('why')}; eligibility {json.dumps(s0.get('eligibility'))[:200]}")
st, sit, raw = api("/api/exam/start", "POST", token=t2)
q = sit.get("sitting") or sit; items = q.get("items") or q.get("questions") or []; order = q.get("order") or [it.get("id") for it in items]
check("API: start issues a sitting with its questions and no key, rationale or reference in the answer", st == 200 and len(order) >= 10 and not LEAK.search(raw), f"status {st}; sitting {str(q.get('id'))[:12]}..., form {q.get('form')}, {len(order)} questions; label: {q.get('label') or sit.get('label') or ''}")
sid = q.get("id")
st2, again, raw2 = api("/api/exam/start", "POST", token=t2)
check("API: a second start does not open a second sitting", (st2 >= 400) or ((again.get("sitting") or again).get("id") == sid), f"status {st2} {again.get('why') or 'same sitting returned'}")
st, o, _ = api(f"/api/exam/review?sitting={sid}", token=t2)
check("API: no review of a sitting before it is handed in", st != 200, f"status {st} {o.get('why')}")
opts = {}
for it in items:
    if isinstance(it, dict) and it.get("id"): opts[it["id"]] = it.get("options") or []
answers = {qid: "a" for qid in order}      # the server takes letters a-e (server/exam.mjs clean)
bodies = [{"sitting": sid, "answers": answers}, {"id": sid, "answers": answers}, {"sitting": {"id": sid, "answers": answers}}]
res = None
for b in bodies:
    st, res, raw = api("/api/exam/submit", "POST", token=t2, body=b)
    if st == 200: sent = b; break
check("API: hand-in is scored by the server and answers with the result and the review for this sitting", st == 200 and LEAK.search(raw) and ("percent" in raw or "score" in raw), f"status {st}; {json.dumps({k: v for k, v in res.items() if k in ('percent', 'score', 'pass', 'correct', 'of', 'why', 'error')})}")
if st == 200:
    st3, res3, raw3 = api("/api/exam/submit", "POST", token=t2, body=sent)
    same = lambda a, b: all(a.get(k) == b.get(k) for k in ("percent", "pass", "score", "correct"))
    check("API: the same hand-in sent again returns the recorded result, nothing new", st3 == 200 and same(res, res3), f"status {st3}")
    other = json.loads(json.dumps(sent)); (other["sitting"]["answers"] if isinstance(other.get("sitting"), dict) else other["answers"]).update({order[0]: "b", order[1]: "b"})
    st4, res4, _ = api("/api/exam/submit", "POST", token=t2, body=other)
    check("API: a different hand-in for the recorded sitting is refused or answered with the first result", st4 >= 400 or same(res, res4), f"status {st4} {res4.get('why') or ''}")
    st5, rev, raw5 = api(f"/api/exam/review?sitting={sid}", token=t2)
    check("API: the review of the recorded sitting is available to its owner", st5 == 200 and LEAK.search(raw5), f"status {st5}, {len(raw5)} bytes")
    st6, x, raw6 = api(f"/api/exam/review?sitting={sid}", token=t1)
    check("API: another account asking for that sitting gets nothing", st6 != 200 and not LEAK.search(raw6), f"status {st6} {x.get('why')}")
    st7, at, _ = api("/api/exam/attempts", token=t2); st8, s8, _ = api("/api/exam/status", token=t2)
    check("API: the attempt is on the server's record and the next sitting is governed by it", st7 == 200 and len(at.get("attempts") or []) == 1 and s8.get("maySit") is False, f"attempts {len(at.get('attempts') or [])}; status now: {s8.get('why')} {s8.get('message') or ''}")

# ---------------------------------------------------------------- through the page (account 1)
WORLD = "window.__ov && __ov.world && __ov.places && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
with sync_playwright() as p:
    br = p.chromium.launch(headless=True, args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]); ctx = br.new_context(viewport={"width": 1280, "height": 860}); pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
    pg.goto(BASE + "/world/index.html"); pg.wait_for_selector("#gate:not([hidden])", timeout=60000); pg.wait_for_timeout(800)
    pg.fill("#gUser", A1["username"]); pg.fill("#gPass", A1["password"]); pg.click("#gateForm button[type=submit]")
    pg.wait_for_function("document.body.dataset.screen === 'character' || document.body.dataset.screen === 'world'", timeout=30000)
    if pg.evaluate("document.body.dataset.screen") == "character": pg.wait_for_timeout(1200); pg.click("#charGo")
    pg.wait_for_function(WORLD, timeout=240000); pg.wait_for_timeout(1500)
    pg.click("#mark"); pg.wait_for_timeout(400); pg.click('[data-m="program"]')
    pg.wait_for_function("(() => { const e = document.querySelector('#wPlace [data-exam]'); return !!e && e.dataset.exam !== 'loading'; })()", timeout=30000); sheet = pg.inner_text("#wPlace")
    check("page: Your program shows the stage and an open practice exam", "exam" in sheet.lower() and pg.query_selector('#wPlace [data-m="exam"]') is not None, " ".join(sheet.split())[:200]); pg.screenshot(path=f"{OUT}/exam-program-sheet.png")
    pg.click('#wPlace [data-m="exam"]'); pg.wait_for_function("(() => { const e = document.getElementById('exam'); return e && !e.hidden && e.dataset.screen !== 'loading'; })()", timeout=30000); intro = pg.inner_text("#exam"); pg.screenshot(path=f"{OUT}/exam-intro.png")
    check("page: the form carries its label 'Demonstration form: questions not yet faculty-reviewed', and nothing calls it the NCE", "Demonstration form: questions not yet faculty-reviewed" in intro and " NCE" not in intro, " ".join(intro.split())[:260])
    pg.click('#exam [data-x="begin"]'); pg.wait_for_function("document.getElementById('exam').dataset.screen === 'question'", timeout=15000)
    qtxt = pg.inner_text("#exam"); pg.screenshot(path=f"{OUT}/exam-question.png"); n = 0; leaked = False
    for i in range(80):
        if pg.evaluate("document.getElementById('exam').dataset.screen") != "question": break
        first = pg.query_selector('#exam [data-opt]')
        if first: first.click(); n += 1; pg.wait_for_timeout(80)
        leaked = leaked or any(w in pg.inner_text("#exam main").lower() for w in ("rationale", "correct answer", "incorrect"))
        nxt = pg.query_selector('#exam [data-x="next"]:not([disabled])')
        if nxt: nxt.click(); pg.wait_for_timeout(80)
        else: break
    check("page: every question answered with the page's own buttons, and no answer or rationale shown while sitting", n >= 10 and not leaked, f"{n} questions answered; the label is on the question screen: {'Demonstration form' in qtxt}")
    pg.click('#exam [data-x="finish"]'); pg.wait_for_function("document.getElementById('exam').dataset.screen === 'check'", timeout=15000); chk = pg.inner_text("#exam")
    pg.click('#exam [data-x="submit"]'); pg.wait_for_function("document.getElementById('exam').dataset.screen === 'result'", timeout=20000); pg.wait_for_timeout(600); res_txt = pg.inner_text("#exam"); pg.screenshot(path=f"{OUT}/exam-result.png")
    check("page: hand-in ends on a result scored by the server", "%" in res_txt, " ".join(res_txt.split())[:240])
    pg.click('#exam [data-x="review"]'); pg.wait_for_function("document.getElementById('exam').dataset.screen === 'review'", timeout=15000); rev_n = pg.evaluate("document.querySelectorAll('#exam .rev > li').length"); rev_txt = pg.inner_text("#exam"); pg.screenshot(path=f"{OUT}/exam-review.png")
    check("page: the review lists the sitting's questions with their answers and rationales", rev_n >= 10 and len(rev_txt) > 2000, f"{rev_n} questions in the review, {len(rev_txt)} characters")
    tok = pg.evaluate("JSON.parse(localStorage.getItem('hemodynamic_overlord_session')).token")
    st, at, _ = api("/api/exam/attempts", token=tok)
    check("page: the sitting is on the server's record for this account", st == 200 and len(at.get("attempts") or []) == 1, json.dumps((at.get("attempts") or [{}])[0])[:220])
    check("no script errors on the page during the sitting", not errs, "; ".join(errs[:3]))
    br.close()
bad = [r for r in results if not r["ok"]]; json.dump({"base": BASE, "health": h, "accounts": [A1["username"], A2["username"]], "fixture": "eligible save from tools/progression_check.py eligible_fixture, written through PUT /api/sync/save", "results": results}, open(f"{OUT}/exam-sitting-check.json", "w"), indent=1)
print(f"\n{len(results) - len(bad)} of {len(results)} passed."); sys.exit(1 if bad else 0)
