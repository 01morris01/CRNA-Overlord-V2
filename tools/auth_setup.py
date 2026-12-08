"""auth_setup.py: test setup shared by the browser checks: make sure the throwaway account exists BEFORE the page signs in.

Why: the checks' page snippet signs in first and registers only when that fails ("loginUser, else registerUser"). On a server with a fresh
data folder the account does not exist yet, so that first POST /api/sync/login is answered 401 by design (server/store.mjs: unknown user,
"Wrong username or password."), and Chrome writes "Failed to load resource: ... 401 (Unauthorized)" to the console. That line used to be
waved through by string filters ("401" not in e). It came from the checks' own setup call (core/auth.js loginUser, run from blank.html
before the game page is loaded), not from the game's page code, and it only appears when the account does not exist (staging runs sign
in to an existing account: 200).

Now the setup asks the server from Python (urllib: no browser console line) and registers when the answer is 401. The page's own sign-in then
succeeds the first time, so NO 401/403 is expected anywhere in a run, and the checks count every one as an error. A session that expires,
a bad token on a save, a refused gated model: each shows up as a console error and fails the check.

   from auth_setup import ensure_account
   ensure_account(f"http://127.0.0.1:{port}", acc)      # -> "existing" | "registered"
"""
import json
import urllib.error
import urllib.request


def _post(origin, path, acc, timeout):
    req = urllib.request.Request(origin + path, data=json.dumps({"username": acc["username"], "password": acc["password"]}).encode(),
                                 headers={"content-type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r: return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e: return e.code, e.read().decode("utf-8", "replace")


def ensure_account(origin, acc, timeout=20):
    """Sign in over HTTP; when the server says 401 (no such account) register it. Anything else is raised, not hidden."""
    st, body = _post(origin, "/api/sync/login", acc, timeout)
    if st == 200: return "existing"
    if st != 401: raise RuntimeError(f"setup sign-in answered {st}: {body[:200]}")
    st, body = _post(origin, "/api/sync/register", acc, timeout)
    if st != 200: raise RuntimeError(f"setup registration answered {st}: {body[:200]}")
    return "registered"
