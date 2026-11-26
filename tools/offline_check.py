"""offline_check.py: the pages a student uses load with every outside host blocked: no request leaves this server, the
fonts and libraries they name are really there, and nothing is logged as an error.

Blocks all requests to hostnames other than 127.0.0.1 / localhost using page.route, then opens:
  1. world/index.html        the building: the sign-in screen is shown
  2. student.html            the Student Workstation: the schedule of 56 loads and its three font families are usable
  3. mock-or-day/ehr.html    the chart the workstation shows: it renders a patient and its two font families are usable
  4. index.html              the classic app: its sign-in form is shown, and three.js r128 and Leaflet 1.9.4 are loaded
For each: no outside request was attempted, and no console error. (2 to 4 were added on 2026-11-23, when their fonts and
libraries were copied into vendor/: docs/pilot/JOURNEY.md D15.)

Usage:
  uv run --with playwright python3 tools/offline_check.py [PORT]

Requires the dev server running:
  python3 tools/dev_server.py PORT

Prints PASS or FAIL for each check and a summary PASS / FAIL at the end.
Exit code 0 = all pass, 1 = any failure."""
import json, sys, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

PORT = sys.argv[1] if len(sys.argv) > 1 else "8098"
BASE = f"http://127.0.0.1:{PORT}"
URL  = BASE + "/world/"

results = []

# A pilot export (the staging build) carries the pilot content set only: no classic app, no mock-OR-day chart page, and a
# schedule of the pilot patients (data/pilot-original/index.json), not the classic 56. On an export those two pages must
# answer 404, and the workstation must list exactly the pilot schedule.
def _get(path):
    try:
        with urllib.request.urlopen(BASE + path, timeout=10) as r: return r.status, r.read()
    except urllib.error.HTTPError as e: return e.code, b""
    except Exception: return None, b""
_c, _h = _get("/api/sync/health")
try: EXPORT = (json.loads(_h or b"{}").get("content") or {}).get("set") == "pilot-export"
except Exception: EXPORT = False
SCHEDULE = 56
if EXPORT:
    _c, _i = _get("/data/pilot-original/index.json")
    try: SCHEDULE = len(json.loads(_i)["patients"])
    except Exception: SCHEDULE = -1

def ok(name, cond, detail=""):
    status = "PASS" if cond else "FAIL"
    results.append({"check": name, "pass": bool(cond), "detail": str(detail)[:300]})
    suffix = f" :: {str(detail)[:200]}" if detail else ""
    print(f"{status} {name}{suffix}", flush=True)

blocked_external = []
console_errors   = []

def handle_route(route):
    req = route.request
    url = req.url
    # Allow anything on 127.0.0.1 or localhost (the dev server)
    if "127.0.0.1" in url or url.startswith("http://localhost"):
        route.continue_()
    else:
        blocked_external.append(url)
        route.abort()

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(
        viewport={"width": 1280, "height": 800},
        service_workers="block",
    )
    page = ctx.new_page()

    # Intercept ALL outgoing requests
    page.route("**/*", handle_route)

    # Collect console errors (not warnings, not info)
    page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
    page.on("pageerror", lambda err: console_errors.append(str(err)))

    page.goto(URL, timeout=30000)

    # Wait for the sign-in screen: the #gate section should become visible.
    # main.js: screen('gate') is called by the boot flow after checking session.
    # We wait for body.dataset.screen to be set (boot -> gate transition)
    try:
        page.wait_for_function(
            "document.getElementById('gate') && !document.getElementById('gate').hidden",
            timeout=20000,
        )
        gate_visible = True
    except Exception as e:
        gate_visible = False
        console_errors.append(f"Timeout waiting for gate: {e}")

    ok("sign-in screen is visible (#gate section shown)", gate_visible)
    ok("no external requests were attempted", not blocked_external, blocked_external[:5])
    ok("no console errors", not console_errors, console_errors[:3])

    # ---- the classic pages (student.html, the chart, the classic app), each in a fresh page with the same block
    def visit(name, path, ready, facts, timeout=30000):
        """Open one page with outside hosts blocked. `ready` is a page expression to wait for; `facts` a page expression that returns
        { label: true/false } for what must be true once it is ready."""
        ext, errs = [], []
        pg = ctx.new_page()
        pg.route("**/*", lambda route: route.continue_() if ("127.0.0.1" in route.request.url or route.request.url.startswith("http://localhost")) else (ext.append(route.request.url), route.abort()))
        pg.on("console", lambda msg: errs.append(msg.text) if msg.type == "error" else None)
        pg.on("pageerror", lambda err: errs.append(str(err)))
        pg.goto(BASE + path, timeout=timeout)
        try: pg.wait_for_function(ready, timeout=timeout); up = True
        except Exception as e: up = False; errs.append(f"Timeout waiting for {name}: {str(e)[:120]}")
        ok(f"{name}: the page comes up", up)
        try: pg.evaluate("document.fonts.ready.then(() => true)"); got = pg.evaluate(facts) if up else {}
        except Exception as e: got = {"the page could be asked": False}; errs.append(str(e)[:200])
        for label, val in got.items(): ok(f"{name}: {label}", val)
        ok(f"{name}: no external requests were attempted", not ext, sorted(set(ext))[:5])
        ok(f"{name}: no console errors", not errs, errs[:3])
        pg.close()

    FONT = lambda fams: "{" + ", ".join(f"'the {f} font is loaded from this server': document.fonts.check('16px \"{f}\"') && [...document.fonts].some((x) => x.family.replace(/[\"\']/g, '') === '{f}' && x.status === 'loaded')" for f in fams) + "}"
    visit("student workstation", "/student.html",
          "document.querySelectorAll('#student-schedule [data-patient]').length > 0",
          "(async () => { for (const f of ['Antonio', 'Inter', 'JetBrains Mono']) await document.fonts.load('600 16px \"' + f + '\"'); return Object.assign({ 'the schedule lists %d patients%s': document.querySelectorAll('#student-schedule [data-patient]').length === %d }, " % (SCHEDULE, " (the pilot set)" if EXPORT else "", SCHEDULE) + FONT(["Antonio", "Inter", "JetBrains Mono"]) + "); })()")
    if EXPORT:
        for name, path in (("patient chart", "/mock-or-day/ehr.html"), ("classic app", "/index.html")):
            code, _ = _get(path); ok(f"{name}: not in the pilot export ({path} answers 404, by design)", code == 404, f"answered {code}")
    if not EXPORT: visit("patient chart", "/mock-or-day/ehr.html",
          "document.body && document.body.innerText.length > 400",
          "(async () => { for (const f of ['Source Sans 3', 'IBM Plex Mono']) await document.fonts.load('400 16px \"' + f + '\"'); return " + FONT(["Source Sans 3", "IBM Plex Mono"]) + "; })()")
    if not EXPORT: visit("classic app", "/index.html",
          "window.THREE && window.L && document.readyState === 'complete'",
          "(async () => { for (const f of ['Antonio', 'Bebas Neue', 'Inter', 'JetBrains Mono']) await document.fonts.load('400 16px \"' + f + '\"').catch(() => {}); return Object.assign({ 'three.js r128 is loaded from this server': window.THREE && String(THREE.REVISION) === '128', 'Leaflet 1.9.4 is loaded from this server': window.L && L.version === '1.9.4', 'the sign-in form or the app is shown': !!document.querySelector('input, button') }, " + FONT(["Antonio", "Bebas Neue", "Inter"]) + "); })()")

    ctx.close()
    browser.close()

passed = sum(1 for r in results if r["pass"])
total  = len(results)
print()
if passed == total:
    print(f"PASS  {passed}/{total} checks passed: the building, the workstation, the chart and the classic app load without internet")
    sys.exit(0)
else:
    print(f"FAIL  {passed}/{total} checks passed")
    sys.exit(1)
