"""gate_check.py: on a server with registration closed, the sign-in card offers no way to create an account, an issued
account signs in, and the program (progression) sheet opens. Also: answer keys through the app's own module.

    uv run --with playwright==1.65.2 python3 tools/ops/gate_check.py BASE_URL OUT_DIR ACCOUNT.json

Real clicks and typing in a clean browser context. Exit 0 when every line passes."""
import sys, os, json
from playwright.sync_api import sync_playwright
BASE, OUT, ACC = sys.argv[1].rstrip("/"), sys.argv[2], json.load(open(sys.argv[3])); os.makedirs(OUT, exist_ok=True)
results = []
def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": str(detail)}); print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
WORLD = "window.__ov && __ov.world && __ov.places && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
with sync_playwright() as p:
    br = p.chromium.launch(headless=True, args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"]); ctx = br.new_context(viewport={"width": 1280, "height": 800}); pg = ctx.new_page()
    posts = []; pg.on("request", lambda r: posts.append(r.url) if r.method == "POST" and "/api/sync/register" in r.url else None)
    pg.goto(BASE + "/world/index.html"); pg.wait_for_selector("#gate:not([hidden])", timeout=60000)
    pg.wait_for_function("!/Checking/.test(document.getElementById('gateFine').textContent)", timeout=15000); pg.wait_for_timeout(800)
    h = pg.evaluate("fetch('/api/sync/health').then(r => r.json())")
    card = pg.inner_text("#gate"); buttons = pg.evaluate("Array.from(document.querySelectorAll('#gate button, #gate a')).filter(e => e.offsetParent !== null).map(e => e.textContent.trim())")
    check("the server says registration is closed", h.get("registration") == "closed", f"commit {str(h.get('commit'))[:7]}, content {(h.get('content') or {}).get('set')}")
    check("the sign-in card has no create-account control", pg.query_selector("#gReg") is None and not any("create" in b.lower() or "register" in b.lower() or "sign up" in b.lower() for b in buttons), f"visible controls: {buttons}")
    check("the card says who issues accounts", "issued by the person running" in card, card.replace("\n", " ")[-200:])
    pg.screenshot(path=f"{OUT}/gate-closed.png")
    # no keyboard route either: Enter in the form signs in, it does not register
    pg.fill("#gUser", "nobody-" + ACC["username"]); pg.fill("#gPass", "not-a-password"); pg.keyboard.press("Enter"); pg.wait_for_function("document.getElementById('gErr').textContent", timeout=15000)
    check("an unknown name is refused and no registration request is ever sent by the page", "Wrong username or password" in pg.inner_text("#gErr") and not posts, pg.inner_text("#gErr"))
    r = pg.evaluate("fetch('/api/sync/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'gate-check-x', password: 'abcdef12' }) }).then(async r => [r.status, (await r.json()).error])")
    check("a hand-made POST to the register route is refused", r[0] == 403, r)
    pg.fill("#gUser", ACC["username"]); pg.fill("#gPass", ACC["password"]); pg.click("#gateForm button[type=submit]")
    pg.wait_for_function("document.body.dataset.screen === 'character' || document.body.dataset.screen === 'world'", timeout=30000)
    if pg.evaluate("document.body.dataset.screen") == "character": pg.wait_for_timeout(1200); pg.click("#charGo")
    pg.wait_for_function(WORLD, timeout=240000); pg.wait_for_timeout(1500)
    check("the issued account signs in and reaches the building", True, ACC["username"])
    pg.click("#mark"); pg.wait_for_timeout(400); has = pg.query_selector('[data-m="program"]') is not None
    if has:
        pg.click('[data-m="program"]'); pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=10000); pg.wait_for_timeout(600); sheet = pg.inner_text("#wPlace")
        check("the program (progression) sheet opens from the menu and shows a stage", len(sheet) > 80, sheet.replace("\n", " ")[:160]); pg.screenshot(path=f"{OUT}/program-sheet.png")
    else: check("the program (progression) sheet opens from the menu and shows a stage", False, "no 'Your program' row in the menu")
    ex = pg.evaluate("""async () => { const t = JSON.parse(localStorage.getItem('hemodynamic_overlord_session')).token, H = { authorization: 'Bearer ' + t, 'content-type': 'application/json' };
      const st = await fetch('/api/exam/status', { headers: H }).then(r => r.json()).catch(() => null); if (!st) return null;
      const start = await fetch('/api/exam/start', { method: 'POST', headers: H, body: '{}' }); return { maySit: st.maySit, why: st.why, message: st.message, start: start.status }; }""")
    if ex is None: check("practice exam: what this build offers this account", False, "no /api/exam/status on this server")
    elif ex["maySit"]: check("practice exam: offered to this account (a sitting was requested by this check)", ex["start"] == 200, ex)
    else:
        sheet_now = pg.inner_text("#wPlace") if not pg.evaluate("document.getElementById('wPlace').hidden") else ""
        check("practice exam: not offered on this build, the server refuses a start and says why", ex["start"] >= 400 and bool(ex["message"] or ex["why"]), f"server: {ex['message'] or ex['why']} (start answered {ex['start']}); the program sheet says: {' '.join(l.strip() for l in sheet_now.splitlines() if 'exam' in l.lower())[:260] or '(no line about the exam)'}")
    k = pg.evaluate("""async () => { const m = await import('/core/pilotKey.js'); const base = 'data/pilot-original/answer-keys';
      const rel = await fetch('/api/pilot/released', { headers: { authorization: 'Bearer ' + JSON.parse(localStorage.getItem('hemodynamic_overlord_session')).token } }).then(r => r.json());
      const id = ['p70','p71','p72','p73','p74'].find((x) => !(rel.patients || []).includes(x)); const before = await m.status(base, id); const after = await m.keyAfterPlan(base, id, { note: 'gate check: test plan' });
      return { id, before: before.why, beforeKey: !!before.key, after: !!(after && after.redFlags) }; }""")
    check("core/pilotKey.js in the page: no key before a plan is recorded, the key after", k["before"] == "not-yet" and not k["beforeKey"] and k["after"], k)
    br.close()
bad = [r for r in results if not r["ok"]]; json.dump({"base": BASE, "account": ACC["username"], "results": results}, open(f"{OUT}/gate-check.json", "w"), indent=1)
print(f"\n{len(results) - len(bad)} of {len(results)} passed."); sys.exit(1 if bad else 0)
