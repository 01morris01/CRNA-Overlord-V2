"""auth_setup_check.py: proves the shared sign-in setup (tools/auth_setup.py) leaves no 401 in a clean run AND that a real auth failure is still caught.

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/auth_setup_check.py OUT ACCOUNT.json PORT

Run against a server with a fresh data folder (the account does not exist yet). Emulation only: a Chrome window on this computer.
  1 clean run: setup registers over HTTP, the page signs in first time; the page logs NO console error, no 401/403 response at all.
  2 auth broken mid-run (the saved session token is swapped for one the server does not know, as when a session expires):
    the game's own sync call is answered 401 and the check's error list then holds that console line, so any check using hands_drive.Session fails.
  3 a second sign-in with a wrong password is also seen (a second 401 is not absorbed by anything)."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from auth_setup import ensure_account

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8325"; os.makedirs(OUT, exist_ok=True); R = []


def ok(name, cond, detail=""):
    R.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail) if detail else ""), flush=True)


with sync_playwright() as p:
    s = Session(p, PORT, ACC, "d", 1280, 720); refused = []
    s.pg.on("response", lambda r: refused.append((r.request.method, r.url.split(PORT)[-1], r.status)) if r.status in (401, 403) else None)
    ok("setup helper: first call registers the account on a fresh data folder or finds it", ensure_account(f"http://127.0.0.1:{PORT}", ACC) in ("registered", "existing"))
    s.open_case()
    ok("clean run: no console error, no page error", not s.errs, s.errs[:3])
    ok("clean run: the page saw no 401 or 403 response at all", not refused, refused)
    # 2: the session expires mid-run
    s.errs.clear(); n0 = len(refused)
    r = s.ev("""async () => { const a = await import('/core/auth.js'); const k = 'overlord_session'; const key = Object.keys(localStorage).find(q => { try { return JSON.parse(localStorage.getItem(q)).token } catch (e) { return false } });
      if (!key) return { err: 'no session key' }; const o = JSON.parse(localStorage.getItem(key)); o.token = 'expired-token-not-known-to-the-server'; localStorage.setItem(key, JSON.stringify(o));
      const sy = await import('/core/sync.js'); const out = {}; for (const f of Object.keys(sy)) out[f] = typeof sy[f]; return { key, fns: Object.keys(out) }; }""")
    ok("test setup found the stored session", "key" in r, r)
    s.ev("import('/core/auth.js').then(a => a.syncSession({ running: true })).then(r => JSON.stringify(r)).catch(e => 'threw ' + e)")      # the game's own sync with the stale token
    s.wait(800)
    ok("expired session: the game's own sync call reached the server and was refused 401", len(refused) > n0 and refused[n0][2] == 401, refused[n0:])
    ok("expired session: the check's error list now holds the 401 console line (so the check fails)", any("401" in e for e in s.errs), s.errs[:3])
    ok("expired session: the refused request is a sync GET", len(refused) > n0 and refused[n0][0] == "GET" and "/api/sync/" in refused[n0][1], refused[n0:])
    # 3: a second failure is not absorbed
    s.errs.clear()
    s.ev("fetch('/api/sync/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: %s, password: 'not-the-password' }) }).then(r => r.status)" % json.dumps(ACC["username"])); s.wait(400)
    s.ev("fetch('/api/sync/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: %s, password: 'not-the-password' }) }).then(r => r.status)" % json.dumps(ACC["username"])); s.wait(400)
    ok("two further 401s are two error lines", sum("401" in e for e in s.errs) == 2, s.errs)
    s.close()
print(f"{sum(R)}/{len(R)}"); sys.exit(0 if all(R) else 1)
