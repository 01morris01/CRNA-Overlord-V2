"""offline_check.py: verify that world/index.html reaches the sign-in screen with every CDN
dependency served locally — no non-localhost network requests, no console errors.

Blocks all requests to hostnames other than 127.0.0.1 / localhost using page.route and asserts:
  1. The sign-in screen (#gate section, visible) is shown.
  2. No requests were aborted/failed as external.
  3. No console errors were logged.

Usage:
  uv run --with playwright python3 tools/offline_check.py [PORT]

Requires the dev server running:
  python3 tools/dev_server.py PORT

Prints PASS or FAIL for each check and a summary PASS / FAIL at the end.
Exit code 0 = all pass, 1 = any failure."""
import sys, time
from playwright.sync_api import sync_playwright

PORT = sys.argv[1] if len(sys.argv) > 1 else "8098"
BASE = f"http://127.0.0.1:{PORT}"
URL  = BASE + "/world/"

results = []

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

    ctx.close()
    browser.close()

passed = sum(1 for r in results if r["pass"])
total  = len(results)
print()
if passed == total:
    print(f"PASS  {passed}/{total} checks passed — world loads without internet")
    sys.exit(0)
else:
    print(f"FAIL  {passed}/{total} checks passed")
    sys.exit(1)
