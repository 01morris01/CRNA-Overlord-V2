"""small_screen_check.py: the institute at phone and tablet sizes, in Chrome's touch EMULATION on this computer.
     uv run --with playwright python3 tools/small_screen_check.py OUT_DIR tools/test-account.example.json [PORT]
It checks that the layout fits, that the touch controls exist and move the walker, that the exhibits open, and that a
pre-op bay and a running case fit and respond.
Emulation is not a real device: it says nothing about a phone's graphics speed, memory, heat or real touch handling."""
import sys, json, os
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8091"; B = f"http://127.0.0.1:{PORT}/world/"; R = []; os.makedirs(OUT, exist_ok=True)
def ok(name, cond, detail=""):
    R.append({"group": "small-screen emulation", "pass": bool(cond), "check": name, "detail": str(detail)[:1200]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:160] if detail else ""), flush=True)
FITS = "(sel) => { const e = document.querySelector(sel); if (!e || e.hidden) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1; }"
# where your own hands and what they hold are on the screen, against the window they must stay in and the touch targets
HANDS_ON_SCREEN = """(() => { const m = %s.measure(), W = m.window.rect, inside = (b) => b && b[0] >= W[0] - 1 && b[1] >= W[1] - 1 && b[2] <= W[2] + 1 && b[3] <= W[3] + 1;
  const hands = ['L', 'R'].filter(k => m.boxes[k]).map(k => m.boxes[k].hand), things = ['syringe', 'vial'].filter(k => m.boxes[k]).map(k => m.boxes[k]), all = hands.concat(things), under = {}, blocked = [];
  const area = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  for (const sel of ['.mark', '#stick', '#lookstick', '#padAct', '.hheld:not([hidden])', '#caseHud']) { const e = document.querySelector(sel); if (!e || e.hidden || getComputedStyle(e).display === 'none') continue; const r = e.getBoundingClientRect(); if (r.width <= 0) continue; let a = 0; for (const b of all) a += area(b, [r.left, r.top, r.right, r.bottom]); if (a > 0) under[sel] = Math.round(a);
    const top = document.elementFromPoint((r.left + r.right) / 2, Math.min(innerHeight - 2, (r.top + r.bottom) / 2)); if (top && !(top === e || e.contains(top) || top.closest('#caseHud, .hheld, .mark'))) blocked.push(sel); }
  return { plan: %s.state().fit, inside: all.length >= 4 && all.every(inside), window: W, open: m.window.open, view: m.window.view, hands, things, fov: m.fov, under, blocked, kept: m.window.obstacles.map(o => o.sel) }; })()"""
WORLD = "window.__ov && __ov.world && __ov.places && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    for tag, w, h, dpr in [("phone", 390, 844, 3), ("tablet", 820, 1180, 2)]:
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, is_mobile=True, has_touch=True, user_agent=None, service_workers="block"); pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:200]) if m.type == "error" and "404" not in m.text else None)
        pg.goto(B + "blank.html"); pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
          const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); }""", [ACC["username"], ACC["password"]])   # test setup: signed in, no save
        pg.goto(B); pg.wait_for_selector("#charGo", state="visible"); pg.wait_for_timeout(2500); pg.screenshot(path=f"{OUT}/{tag}-1-character.jpg", type="jpeg", quality=85)
        ok(f"{tag}: the character screen fits, with the choices and the button on screen", pg.evaluate(FITS, "#charGo") and pg.evaluate(FITS, ".people") and pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        pg.tap('[data-person="coat"]'); pg.wait_for_timeout(1500); pg.tap("#charGo"); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_timeout(3500); pg.screenshot(path=f"{OUT}/{tag}-2-arrival.jpg", type="jpeg", quality=85)
        st = pg.evaluate("({q: __ov.world.prefs.quality, coarse: matchMedia('(hover: none) and (pointer: coarse)').matches, px: __ov.world.stats().pixels})")
        ok(f"{tag}: touch is detected and the lower-cost graphics are chosen by default", st["coarse"] and st["q"] == "low", json.dumps(st))
        ok(f"{tag}: the walking pad, the open button and the next-step line are on screen and nothing overflows", pg.evaluate(FITS, "#stick") and pg.evaluate(FITS, "#padAct") and pg.evaluate(FITS, "#wGoal") and pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        z0 = pg.evaluate("__ov.world.P.z"); r = pg.locator("#stick").bounding_box(); cx, cy = r["x"] + r["width"] / 2, r["y"] + r["height"] / 2
        pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx, cy - 46, steps=6); pg.wait_for_timeout(2200); pg.mouse.up(); pg.wait_for_timeout(300); z1 = pg.evaluate("__ov.world.P.z")
        ok(f"{tag}: pushing the pad forward walks toward the entrance", z1 < z0 - 2, f"moved {z0 - z1:.1f} m")
        # a first visit: the card with the thumb controls is over the upper part of the picture until it is closed
        card = pg.evaluate("(() => { const c = document.getElementById('wWelcome'); if (!c) return null; const r = c.getBoundingClientRect(), s = document.getElementById('stick').getBoundingClientRect(); return { fits: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, clear: r.bottom <= s.top || r.right <= s.left, thumbs: c.innerText.includes('Left thumb') }; })()")
        ok(f"{tag}: the first-visit card shows the thumb controls, fits the screen and leaves the walking pad free", bool(card) and card["fits"] and card["clear"] and card["thumbs"], json.dumps(card))
        if card: pg.tap('#wWelcome .row[data-w="close"]'); pg.wait_for_timeout(300)
        ok(f"{tag}: one tap on 'Look around first' closes the card", pg.evaluate("!document.getElementById('wWelcome')"))
        y0 = pg.evaluate("__ov.world.camera.rotation.y"); pg.mouse.move(w * 0.6, h * 0.35); pg.mouse.down(); pg.mouse.move(w * 0.3, h * 0.36, steps=8); pg.mouse.up(); pg.wait_for_timeout(300)
        ok(f"{tag}: dragging the picture turns the view", abs(pg.evaluate("__ov.world.camera.rotation.y") - y0) > 0.2)
        pg.tap("#wGoal [data-go]"); pg.wait_for_function("window.__ov && __ov.hall && __ov.hall.atlas.running", timeout=120000); pg.wait_for_timeout(3500); pg.screenshot(path=f"{OUT}/{tag}-3-film.jpg", type="jpeg", quality=85)
        ok(f"{tag}: 'Go there' opens the film; its caption, scrubber and controls are on screen", pg.evaluate("__ov.hall.learn.state.mode === 'film'") and pg.evaluate(FITS, "#hHead h1") and pg.evaluate(FITS, "#fRange") and pg.evaluate("getComputedStyle(document.querySelector('#hHead h1')).opacity === '1'"))
        pg.evaluate("__ov.hall.learn.go('challenge')"); pg.wait_for_timeout(2500); pg.screenshot(path=f"{OUT}/{tag}-4-challenge.jpg", type="jpeg", quality=85)   # test setup: jump to the challenge
        ok(f"{tag}: the challenge shows its question and the model, with the panel on screen", pg.evaluate(FITS, "#hHead h1") and pg.evaluate(FITS, "#hPanel"))
        pg.evaluate("__ov.hall.learn.go('menu')"); pg.wait_for_timeout(600); pg.tap('#hPanel [data-go="exit"]'); pg.wait_for_function(WORLD, timeout=60000); pg.wait_for_timeout(1500)
        pg.evaluate("__ov.places.direct('scan')"); pg.wait_for_function("window.__ov && __ov.scan && __ov.scan.running", timeout=120000); pg.wait_for_timeout(2500); pg.tap('#sPanel [data-go="explore"]'); pg.wait_for_timeout(1800); pg.screenshot(path=f"{OUT}/{tag}-5-scan.jpg", type="jpeg", quality=85)   # test setup: the direct route
        ok(f"{tag}: the scan exhibit shows the model, an active slice and its panel without overflow", pg.evaluate(FITS, "#sSlices figure.on canvas") and pg.evaluate(FITS, "#sPanel") and pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        # ---- pre-op holding and a case, at this size
        pg.goto(B + "?go=bay1"); pg.wait_for_function(WORLD + " && __ov.periop", timeout=180000); pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=30000); pg.wait_for_timeout(2500); pg.screenshot(path=f"{OUT}/{tag}-6-bay.jpg", type="jpeg", quality=85)   # test setup: the direct route
        ok(f"{tag}: a pre-op bay opens with its panel on screen and the patient in view above it", pg.evaluate(FITS, "#wPlace") and pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1") and pg.evaluate("document.querySelector('#wPlace [data-m=desk]') !== null"))
        pg.tap('#wPlace [data-m="skip"]'); pg.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); pg.wait_for_timeout(1500)
        ok(f"{tag}: the case brief fits, and the walking pad makes way for it", pg.evaluate(FITS, "#caseHud") and pg.evaluate("getComputedStyle(document.getElementById('stick')).display === 'none'"))
        pg.tap('#caseHud [data-start="list"]'); pg.wait_for_timeout(1200); pg.tap('#caseHud [data-a="spo2"]'); pg.wait_for_timeout(500); pg.tap('#caseHud [data-view="monitor"]'); pg.wait_for_timeout(1500); pg.screenshot(path=f"{OUT}/{tag}-7-case-monitor.jpg", type="jpeg", quality=85)
        box = pg.evaluate("(() => { const r = document.getElementById('caseHud').getBoundingClientRect(); return { top: r.top / innerHeight, w: r.width / innerWidth, tabs: [...document.querySelectorAll('#caseHud [data-tab], #caseHud [data-view]')].every(b => { const q = b.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth + 1 && q.height >= 26; }), spo2: __ov.periop.case.mon.spo2 }; })()")
        ok(f"{tag}: the running case's panel fits with every tab and view within reach, a tapped step registers, and part of the room stays in view", pg.evaluate(FITS, "#caseHud") and box["tabs"] and box["spo2"] and (box["top"] > 0.3 or box["w"] < 0.6) and pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), json.dumps(box))
        # ---- your own arms on the syringe task at this size (added 24 Nov 2026; tools/hands_check.py measures contact and joints)
        SHOWJS = "__ov.periop.kits.find(q => q.name === 'drugs').show"
        if pg.evaluate(f"!!({SHOWJS})"):
            pg.tap('#caseHud [data-view="worktop"]'); pg.wait_for_timeout(1500); pg.tap('#caseHud [data-tab="drugs"]'); pg.wait_for_timeout(300); pg.select_option("#caseHud [name=drug]", "Propofol"); pg.fill("#caseHud [name=amt]", "200"); pg.select_option("#caseHud [name=unit]", "mg"); pg.tap("#caseHud form[data-f=draw] button")
            pg.wait_for_function(f"{SHOWJS}.state().phase === 'draw' && {SHOWJS}.state().settled.R && {SHOWJS}.state().settled.L", timeout=12000); pg.wait_for_timeout(300); pg.screenshot(path=f"{OUT}/{tag}-7b-case-arms.jpg", type="jpeg", quality=85)
            hm = pg.evaluate(HANDS_ON_SCREEN % (SHOWJS, SHOWJS))
            ok(f"{tag}: drawing a syringe up shows your own arms with both hands, the syringe and the vial wholly inside the open picture (above the panel, inside the safe-area insets)", hm["inside"], json.dumps({k: hm[k] for k in ("window", "open", "view", "hands", "things", "fov", "plan")}))
            ok(f"{tag}: no touch target lies under a hand or the instrument, and each is still what a tap at its middle reaches", not hm["under"] and not hm["blocked"], json.dumps({"under": hm["under"], "blocked": hm["blocked"], "kept clear": hm["kept"]}))
            pg.wait_for_function(f"{SHOWJS}.state().stage === 'none' && !{SHOWJS}.state().shown.R", timeout=20000); pg.wait_for_timeout(400)
        pg.tap('#caseHud [data-end]'); pg.wait_for_function("!document.getElementById('wPlace').hidden && document.getElementById('wPlace').innerText.toLowerCase().includes('debrief')", timeout=20000); pg.wait_for_timeout(800); pg.screenshot(path=f"{OUT}/{tag}-8-debrief.jpg", type="jpeg", quality=85)
        ok(f"{tag}: the debrief fits and can be closed", pg.evaluate(FITS, "#wPlace") and pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")); pg.evaluate("document.querySelector('#wPlace [data-m=leave]').scrollIntoView()"); pg.tap('#wPlace [data-m="leave"]'); pg.wait_for_timeout(1500)
        ok(f"{tag}: no script errors", not errs, errs[:2]); ctx.close()
    b.close()
print(f"\n{sum(1 for r in R if r['pass'])} of {len(R)} emulation checks pass"); json.dump(R, open(OUT + "/small-screen-results.json", "w"), indent=1)
sys.exit(0 if R and all(r['pass'] for r in R) else 1)      # until 2026-11-23 this script exited 0 whatever it found
