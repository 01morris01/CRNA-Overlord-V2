"""goal_touch_check.py: on a touch screen the goal line (#wGoal, top left of the walking world) must not swallow gameplay
gestures, and its own buttons must still work. EMULATED phone and tablet (Chromium with touch), not real devices.
     uv run --with playwright python3 tools/goal_touch_check.py OUT_DIR [PORT]
   Needs a server: python3 tools/dev_server.py PORT, or node server/overlord-server.mjs (a throwaway account is made either way).

Test setup (said here): a new throwaway account signed in through core/auth.js on blank.html, with a character and the
first-visit card marked seen, so the world opens straight away. Everything after that is touch input sent through the
browser's own touch emulation (CDP Input.dispatchTouchEvent), which the page receives as pointer events, as on a phone.

What it checks, at 390x844 (phone, portrait) and 820x1180 (tablet, portrait):
  - the goal line is on screen with a button;
  - a point on the goal line's text is the picture underneath for input (document.elementFromPoint), the button is the button;
  - a one-finger drag that STARTS on the goal line's text turns the view (camera yaw changes by more than 0.2 rad);
  - the same drag started on open picture turns it too (so the first result is not a fluke of the scene);
  - a tap on the goal line's button does what the button says (the station it names opens: its panel, or for the plexus
    plinth the gallery exhibit).
Before 26 Nov 2026 (pilot/eng2) the goal line took every pointer event over its box, so the drag line failed: run this against
an older checkout to see it. Exit code 0 only when every line passes."""
import sys, os, json, time
from playwright.sync_api import sync_playwright

OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else "8091"
# Optional third argument: an account file ({"username","password"}) issued by the release harness. Staging runs with
# registration closed, so there the check must sign in with an issued account instead of registering its own.
ACCOUNT = json.load(open(sys.argv[3])) if len(sys.argv) > 3 else None; B = f"http://127.0.0.1:{PORT}/world/"; R = []
os.makedirs(OUT, exist_ok=True)
def ok(name, cond, detail=""):
    R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:400]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:300] if detail else ""), flush=True)
WORLD = "window.__ov && __ov.world && __ov.places && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
YAW = "(() => { const e = __ov.world.camera.matrixWorld.elements; return Math.atan2(-e[8], -e[10]); })()"      # where the eye looks, in the ground plane
SIZES = [("phone-portrait", 390, 844, 3), ("tablet-portrait", 820, 1180, 2)]
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"

def turned(a, b):
    import math
    d = (b - a + math.pi) % (2 * math.pi) - math.pi; return abs(d)

with sync_playwright() as p:
    br = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    for tag, w, h, dpr in SIZES:
        ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, is_mobile=True, has_touch=True, user_agent=UA, service_workers="block")
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        cdp = ctx.new_cdp_session(pg)
        def touch(kind, x=None, y=None):
            cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [] if kind == "touchEnd" else [{"x": x, "y": y, "id": 1, "radiusX": 4, "radiusY": 4, "force": 1}]})
        def drag(x0, y0, dx, steps=14, ms=16):
            touch("touchStart", x0, y0); pg.wait_for_timeout(40)
            for i in range(1, steps + 1): touch("touchMove", x0 + dx * i / steps, y0 + 2 * i / steps); pg.wait_for_timeout(ms)
            touch("touchEnd"); pg.wait_for_timeout(350)
        user, pw = (ACCOUNT["username"], ACCOUNT["password"]) if ACCOUNT else (f"goaltouch-{tag[:5]}-{int(time.time()) % 10**7}", "goal-touch-pass-1")
        pg.goto(B + "blank.html")
        pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) r = await a.registerUser(u, p); if (!r.success) throw new Error('no session for ' + u + ': registration closed and sign-in refused');
          const s = await import('/world/js/save.js'); const st = s.load(); st.character = { name: 'Tester', person: 'scrubs', colour: 'asmade' }; (st.game.progress ||= {}).sawWelcome = true; s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [user, pw])
        pg.goto(B); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_timeout(2500)
        if pg.locator('#wWelcome [data-w="close"]').count(): pg.locator('#wWelcome [data-w="close"]').first.click(); pg.wait_for_timeout(400)
        pg.wait_for_function("!document.getElementById('wGoal').hidden && document.querySelector('#wGoal button')", timeout=20000)
        G = pg.evaluate("""(() => { const g = document.getElementById('wGoal'), s = g.querySelector('span'), b = g.querySelector('button'), gr = g.getBoundingClientRect(), sr = s.getBoundingClientRect(), br = b.getBoundingClientRect();
          return { goal: [gr.left, gr.top, gr.right, gr.bottom].map(Math.round), text: [Math.round(sr.left + Math.min(40, sr.width / 3)), Math.round((sr.top + sr.bottom) / 2)], button: [Math.round((br.left + br.right) / 2), Math.round((br.top + br.bottom) / 2)], buttonSize: [Math.round(br.width), Math.round(br.height)], label: b.textContent, line: s.textContent.slice(0, 80) }; })()""")
        ok(f"{tag}: the goal line is on screen with a button", G["goal"][2] > G["goal"][0] and G["goal"][3] <= h, json.dumps(G))
        pg.screenshot(path=f"{OUT}/{tag}-goal.png")
        hit = pg.evaluate("([t, b]) => { const e = document.elementFromPoint(t[0], t[1]), f = document.elementFromPoint(b[0], b[1]); return { text: e ? (e.closest('#wGoal') ? 'wGoal' : e.tagName.toLowerCase() + (e.id ? '#' + e.id : '')) : null, button: f ? (f.closest('#wGoal button') ? 'goal button' : f.tagName) : null }; }", [G["text"], G["button"]])
        ok(f"{tag}: input on the goal line's text reaches the picture under it; the button is still the button", hit["text"] != "wGoal" and hit["button"] == "goal button", json.dumps(hit))
        y0 = pg.evaluate(YAW); drag(G["text"][0], G["text"][1], w * 0.35); y1 = pg.evaluate(YAW)
        ok(f"{tag}: a one-finger drag that starts on the goal line turns the view", turned(y0, y1) > 0.2, f"yaw {y0:.3f} -> {y1:.3f} rad")
        y2 = pg.evaluate(YAW); drag(w * 0.5, h * 0.45, -w * 0.35); y3 = pg.evaluate(YAW)
        ok(f"{tag}: the same drag on open picture turns the view (control)", turned(y2, y3) > 0.2, f"yaw {y2:.3f} -> {y3:.3f} rad")
        want = pg.evaluate("__ov.places.next().key"); touch("touchStart", *G["button"]); pg.wait_for_timeout(60); touch("touchEnd")
        # what the button names: a station's panel opens beside it, except the plexus plinth, whose station leaves the walking world for the gallery's exhibit (places.js plexus())
        try: pg.wait_for_function("(k) => (__ov.places.isOpen() && __ov.places.isOpenKey(k)) || (k === 'plexus' && document.body.dataset.screen === 'hall')", arg=want, timeout=20000)
        except Exception: pass
        opened = pg.evaluate("(k) => ({ open: __ov.places.isOpen(), key: k, isKey: k ? __ov.places.isOpenKey(k) : null, goalHidden: document.getElementById('wGoal').hidden, screen: document.body.dataset.screen, enabled: __ov.world.enabled, room: __ov.world.room, place: document.getElementById('wPlace').hidden })", want)
        ok(f"{tag}: a tap on the goal line's '{G['label']}' button opens what it names", (opened["open"] and opened["isKey"]) or (want == "plexus" and opened["screen"] == "hall"), json.dumps(opened))
        pg.screenshot(path=f"{OUT}/{tag}-after-tap.png")
        ok(f"{tag}: no page errors", not errs, json.dumps(errs[:3]))
        ctx.close()
    br.close()
json.dump(R, open(f"{OUT}/goal_touch_check.json", "w"), indent=1)
print(f"goal_touch_check: {sum(r['pass'] for r in R)} of {len(R)} pass (EMULATED touch)")
sys.exit(0 if R and all(r["pass"] for r in R) else 1)
