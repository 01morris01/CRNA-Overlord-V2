"""net_expect.py: which 401/403 answers a check may call expected, and which stay failures.

The one expected answer (named, not a pattern): POST /api/sync/login -> 401 on a data folder where the check's throwaway account does not exist yet.
That is the server's intended answer to a sign-in with an unknown user (server/overlord-server.mjs, the /api/sync/login branch: store.login returns
code 401, the page then registers the account and signs in again). It is expected ONLY when a successful POST /api/sync/register (200) follows it.
Every other 401/403 (another URL, another method, a second login 401, a login 401 with no register after it) is NOT expected.
Console text for a failed resource carries no URL, so console 401 lines are matched one for one against the expected responses."""
import re

EXPECTED = ("POST", "/api/sync/login", 401)
_CODE = re.compile(r"status of (40[13])\b")


def _path(url):
    return re.sub(r"^https?://[^/]+", "", url).split("?")[0]


def unexpected_denials(net):
    """net: list of dicts with method, url, status, in order. Returns (expected, unexpected) lists of the 401/403 responses."""
    exp, bad = [], []
    for i, r in enumerate(net):
        if r["status"] not in (401, 403): continue
        if (r["method"], _path(r["url"]), r["status"]) == EXPECTED and not exp \
                and any(q["method"] == "POST" and _path(q["url"]) == "/api/sync/register" and q["status"] == 200 for q in net[i + 1:]):
            exp.append(r)
        else: bad.append(r)
    return exp, bad


def filter_errors(errs, net):
    """Drop from the console errors as many 401 lines as there are expected responses; return (remaining errors, expected, unexpected responses)."""
    exp, bad = unexpected_denials(net)
    drop = len(exp); out = []
    for e in errs:
        m = _CODE.search(e)
        if m and m.group(1) == "401" and drop > 0: drop -= 1; continue
        out.append(e)
    return out, exp, bad
