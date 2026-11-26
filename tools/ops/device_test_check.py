"""device_test_check.py: does world/device-test.html do its job? An EMULATED run, and it says so in what it stores.

    uv run --with playwright==1.65.2 python3 tools/ops/device_test_check.py BASE_URL OUT_DIR [--data DATA_DIR] [--resolve HOST=IP] [--account FILE.json]

Opens the device-test page in a phone-sized touch context (and once more in a tablet-sized one), signs in through the game's
own sign-in card inside the frame, walks, answers the steps, presses Send, and then checks what the page recorded and what the
server stored: the EMULATED label, device and build facts, load time, per-room frame statistics, the control-fit check, and
that the result arrived (201 with an id; with --data, the JSON file itself is read back).

This checks the test page, not the game: the steps it marks "worked" are the ones the page saw happen in this automated run.
Exit code 0 when every line passes."""
import sys, os, json, time, glob
from playwright.sync_api import sync_playwright

args = sys.argv[1:]
def opt(name):
    return args[args.index(name) + 1] if name in args else None
BASE = args[0].rstrip("/"); OUT = args[1]; DATA = opt("--data"); RESOLVE = opt("--resolve"); ACC = opt("--account")
os.makedirs(OUT, exist_ok=True)
acct = json.load(open(ACC)) if ACC else {"username": "devtest-%d" % int(time.time()), "password": "devtest-pass-%d" % (int(time.time()) % 100000)}
CHROME = ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] + ([f"--host-resolver-rules=MAP {RESOLVE.split('=')[0]} {RESOLVE.split('=')[1]}"] if RESOLVE else [])
results = []
def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": str(detail)}); print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)

DEVICES = [("phone-portrait", {"viewport": {"width": 390, "height": 844}, "device_scale_factor": 3, "is_mobile": True, "has_touch": True,
                               "user_agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"}),
           ("tablet-landscape", {"viewport": {"width": 1180, "height": 820}, "device_scale_factor": 2, "is_mobile": True, "has_touch": True,
                                 "user_agent": "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"})]

with sync_playwright() as p:
    br = p.chromium.launch(headless=True, args=CHROME)
    first = True
    for label, dev in DEVICES:
        print(f"--- {label} (EMULATED: Chromium with a {label} viewport and touch; not a real device) ---", flush=True)
        ctx = br.new_context(ignore_https_errors=not RESOLVE, **dev); pg = ctx.new_page(); logs = []
        pg.on("console", lambda m: logs.append(m.text) if m.type == "error" else None)
        pg.goto(f"{BASE}/world/device-test.html"); pg.wait_for_selector("#sheet h1")
        check(f"{label}: the page labels the run EMULATED on screen", "EMULATED RUN" in pg.inner_text("#sheet"))
        fr = pg.frame_locator("#game"); g = pg.frames[1] if len(pg.frames) > 1 else None
        fr.locator("#gUser").wait_for(timeout=60000)
        pg.click("#hide")                                                     # the panel is over the sign-in card
        fr.locator("#gUser").fill(acct["username"]); fr.locator("#gPass").fill(acct["password"])
        if first and not ACC and fr.locator("#gReg").count(): fr.locator("#gReg").click()      # an issued account (--account) signs in; so does any account where registration is closed
        else: fr.locator("#gateForm button[type=submit]").click()
        g = [f for f in pg.frames if f != pg.main_frame][0]
        g.wait_for_function("document.body.dataset.screen !== 'gate'", timeout=30000)
        if g.evaluate("document.body.dataset.screen") == "character":
            g.wait_for_timeout(1500); fr.locator("#charGo").click()
        t0 = time.time()
        g.wait_for_function("window.__ov && __ov.world && __ov.places && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className", timeout=240000)
        check(f"{label}: the game reaches the walking world inside the frame", True, f"{time.time() - t0:.0f} s after the character screen")
        pg.wait_for_timeout(2500)
        # A new account gets the first-visit card (world/js/welcome.js) over the middle of the picture; a person closes it first, so does this check.
        if fr.locator('#wWelcome [data-w="close"]').count(): fr.locator('#wWelcome [data-w="close"]').first.click(); g.wait_for_timeout(400)
        check(f"{label}: the first-visit card can be closed and leaves the picture clear", fr.locator("#wWelcome").count() == 0)
        # walk: keyboard W in the frame (the touch sticks are checked for fit, not driven here)
        # Click the picture where nothing lies over it (the goal line, #wGoal, sits across the upper middle on a phone), to give the frame the keyboard.
        spot = g.evaluate("""() => { const s = document.getElementById('worldStage'); for (const fy of [0.33, 0.5, 0.6, 0.7, 0.25, 0.4]) for (const fx of [0.5, 0.35, 0.65]) { const x = Math.round(innerWidth * fx), y = Math.round(innerHeight * fy), e = document.elementFromPoint(x, y); if (e && (e === s || s.contains(e))) { const r = s.getBoundingClientRect(); return { x: x - r.left, y: y - r.top }; } } return null; }""")
        check(f"{label}: an open part of the picture can be clicked to walk (nothing covers all of it)", spot is not None, spot)
        fr.locator("#worldStage").click(position=spot or {"x": dev["viewport"]["width"] // 2, "y": dev["viewport"]["height"] // 3}, force=spot is None); g.wait_for_timeout(300)
        for key in ("KeyW", "KeyS", "KeyW"):
            pg.keyboard.down(key); pg.wait_for_timeout(2200); pg.keyboard.up(key)
        pg.wait_for_timeout(8000)                                           # frames to measure, and time for the save to reach the server
        R = pg.evaluate("window.__deviceTest.R"); auto = {s["id"]: s["auto"] for s in pg.evaluate("(() => { const out = []; document.querySelector('#pill').click(); return window.__deviceTest.R.steps || []; })()")} if False else None
        pg.click("#pill"); pg.wait_for_selector("#sheet h1")
        seen = pg.evaluate("Array.from(document.querySelectorAll('ol.steps li')).map(li => li.innerText.replace(/\\n/g, ' '))")
        check(f"{label}: sign-in, walk-in and movement were seen by the page", sum("seen" in s for s in seen[:3]) == 3, "; ".join(seen[:3]))
        # answer: the three the page saw are marked worked, the rest "not tried"
        for i in range(10):
            pg.click(f"ol.steps li[data-i='{i}']")
            pg.click("button[data-v='worked']" if i < 3 else "button[data-v='not tried']"); pg.wait_for_timeout(250)
        pg.click("#send"); pg.wait_for_function("window.__deviceTest.lastSent && /final/.test(window.__deviceTest.lastSent.text || '')", timeout=20000)
        sent = pg.evaluate("window.__deviceTest.lastSent"); R = pg.evaluate("window.__deviceTest.R")
        json.dump(R, open(f"{OUT}/device-test-{label}.json", "w"), indent=1); pg.screenshot(path=f"{OUT}/device-test-{label}.png")
        check(f"{label}: the server accepted the result", sent.get("ok") and sent.get("id"), sent.get("text"))
        check(f"{label}: stored as emulated, with the reason", R["emulated"] is True and len(R["emulatedWhy"]) >= 1 and "EMULATED" in R["label"], "; ".join(R["emulatedWhy"]))
        check(f"{label}: device and browser recorded", R["device"]["screen"]["dpr"] == dev["device_scale_factor"] and R["device"]["touchPoints"] > 0 and R["device"]["gpu"].get("renderer"), f"{R['device']['viewport']}, {R['device']['gpu'].get('renderer')}")
        b = R["build"] or {}
        check(f"{label}: build recorded (commit, branch, instance, content set)", len(b.get("commit") or "") == 40 and b.get("branch") and b.get("instance") and b.get("contentSet"), f"{(b.get('commit') or '')[:7]} {b.get('branch')} {b.get('instance')} {b.get('contentSet')}")
        check(f"{label}: load time and transfer size recorded", (R["load"].get("signInToWorldMs") or 0) > 0 and (R["load"].get("transferredMB") or 0) >= 0 and R["load"].get("requests", 0) > 10, f"{R['load'].get('signInToWorldMs')} ms, {R['load'].get('transferredMB')} MB, {R['load'].get('requests')} requests")
        rooms = R["frames"].get("byRoom") or {}
        check(f"{label}: frame statistics recorded per room", any((v.get("frames") or 0) > 100 and v.get("fps") for v in rooms.values()), ", ".join(f"{k}: {v['fps']} fps median, p95 {v['p95Ms']} ms over {v['seconds']} s" for k, v in rooms.items()))
        c = R["controls"]
        check(f"{label}: the control-fit check ran and saw the touch controls", len(c) >= 1 and {"stick", "lookstick", "padAct"} <= set(c[0]["visible"]), f"visible: {c[0]['visible'] if c else None}; ok: {c[0]['ok'] if c else None}; overlaps: {c[0]['overlaps'] if c else None}; offscreen: {c[0]['offscreen'] if c else None}; small: {c[0]['small'] if c else None}; pill covers: {c[0]['testPillCovers'] if c else None}")
        check(f"{label}: orientation recorded", R["orientation"].get("initial"), R["orientation"].get("initial"))
        check(f"{label}: movement measured in metres with the input kind", (R["steps"][2]["auto"].get("metres") or 0) > 3 and "keyboard" in R["inputs"], f"{R['steps'][2]['auto'].get('metres')} m, inputs {R['inputs']}")
        check(f"{label}: steps the page did not see are not reported as seen", all(not s["auto"]["seen"] for s in R["steps"] if s["id"] in ("narration", "debrief", "heavy")), "")
        if first:
            saved = [s for s in R["steps"] if s["id"] == "save"][0]["auto"]
            check(f"{label}: the save reaching the server was seen", saved.get("seen"), json.dumps(saved))
        if DATA:
            files = sorted(glob.glob(os.path.join(DATA, "device-tests", "*.json")))
            mine = [json.load(open(f)) for f in files]; mine = [m for m in mine if m["report"].get("runId") == R["runId"]]
            last = mine[-1] if mine else {}
            check(f"{label}: the result is a JSON file under the data directory, stamped by the server", bool(mine) and last["userId"] == acct["username"].lower() and last["report"]["emulated"] is True and len(last.get("commit") or "") == 40, f"{len(mine)} file(s) for this run in {DATA}/device-tests")
        check(f"{label}: no console errors from the test page or the game", len(logs) == 0, "; ".join(logs[:3]))
        ctx.close(); first = False
    br.close()
bad = [r for r in results if not r["ok"]]
json.dump({"base": BASE, "emulated": True, "account": acct["username"], "results": results}, open(f"{OUT}/device-test-check.json", "w"), indent=1)
print(f"\n{len(results) - len(bad)} of {len(results)} passed (EMULATED run; account {acct['username']}).")
sys.exit(1 if bad else 0)
