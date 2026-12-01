"""twin_stick_check.py: the world's two-stick controls on touch, WASD/arrows + mouse on desktop, and a game controller.
     uv run --with playwright python tools/twin_stick_check.py OUT_DIR tools/test-account.example.json [PORT]
   Needs the dev server:  python3 tools/dev_server.py PORT

  Touch (iPad-sized, real touch events through the browser's own input pipeline, two fingers at once):
     the right stick turns the view (right = look right, down = look down) without moving you; the left stick walks; both together do both;
     letting go recentres a stick; a stick that is let go stops its motion; the sticks vanish when a panel holds the camera.
  Desktop: ArrowUp walks like W, ArrowLeft/Right step sideways and do not turn; a fresh profile looks by mouse, an explicit 'off' stays off;
     the pointer is captured, the mouse turns the view, the centre dot shows, Esc lets go, and opening a station gives the cursor back.
  Controller: a stubbed standard-mapping pad: left stick walks, right stick looks, a resting thumb inside the dead zone does nothing."""
import sys, json, os, math
from playwright.sync_api import sync_playwright

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = next((a for a in sys.argv[3:] if a.isdigit()), "8091")
B = f"http://127.0.0.1:{PORT}/world/"; os.makedirs(OUT, exist_ok=True)
results = []
def check(name, ok, detail=""):
    results.append({"check": name, "ok": bool(ok), "detail": detail}); print(("  ok   " if ok else "  FAIL ") + name + (" :: " + str(detail) if detail else ""), flush=True)
ang = lambda a: math.atan2(math.sin(a), math.cos(a))
STATE = "(() => { const w = __ov.world; return { x: w.P.x, z: w.P.z, yaw: w.cam.yaw, pitch: w.cam.pitch, enabled: w.enabled, locked: w.locked, ml: w.prefs.mouseLook }; })()"
dist = lambda a, b: math.hypot(a["x"] - b["x"], a["z"] - b["z"])

def fresh(pg, prefs=None):
    """A throwaway account and a new save, so the walk starts where a new student starts. `prefs` is what the saved profile already holds."""
    pg.goto(B + "blank.html")
    pg.evaluate("""async ([u, p, prefs]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'tunic', colour: 'ceil' };
      if (prefs) st.game.prefs = prefs; s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC["username"], ACC["password"], prefs])
    pg.goto(B); pg.wait_for_function("window.__ov && __ov.world && document.getElementById('veil').classList.contains('off')", timeout=180000); pg.wait_for_timeout(2500)

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    errs = []

    # ================================================================ touch: an iPad
    ctx = b.new_context(viewport={"width": 1180, "height": 820}, device_scale_factor=1, has_touch=True, is_mobile=True, service_workers="block")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)[:300])); cdp = ctx.new_cdp_session(pg)
    fresh(pg); st = lambda: pg.evaluate(STATE)
    def touch(kind, pts): cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in pts.items()]})
    def centre(sel): r = pg.locator(sel).bounding_box(); return r["x"] + r["width"] / 2, r["y"] + r["height"] / 2, r["width"] / 2
    shown = lambda sel: pg.evaluate("(s) => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); return getComputedStyle(e).display !== 'none' && r.width > 0; }", sel)
    knob = lambda sel: pg.evaluate("(s) => document.querySelector(s + ' i').style.transform", sel)
    check("iPad: the world takes touch input (coarse pointer)", pg.evaluate("matchMedia('(hover: none) and (pointer: coarse)').matches"))
    check("iPad: both sticks are on screen in the world", shown("#stick") and shown("#lookstick"))
    lx, ly, lr = centre("#stick"); rx, ry, rr = centre("#lookstick")
    check("iPad: walk stick bottom-left, look stick bottom-right", lx < 590 and rx > 590 and abs(ly - ry) < 2, f"walk at ({lx:.0f},{ly:.0f}), look at ({rx:.0f},{ry:.0f}), ring radius {lr:.0f}px")
    check("iPad: the Open button is clear of the look stick", pg.evaluate("""() => { const a = document.getElementById('padAct').getBoundingClientRect(), s = document.getElementById('lookstick').getBoundingClientRect(); return a.bottom <= s.top || a.top >= s.bottom || a.right <= s.left || a.left >= s.right; }"""))
    pg.mouse.move(10, 10); pg.wait_for_timeout(200); a = st()
    # right stick: deflect right and hold
    touch("touchStart", {1: (rx, ry)}); touch("touchMove", {1: (rx + rr * 0.9, ry)}); pg.wait_for_timeout(600); b1 = st(); k = knob("#lookstick")
    check("right stick right: the view turns right (yaw falls) and you do not move", ang(b1["yaw"] - a["yaw"]) < -0.4 and dist(a, b1) < 0.02 and abs(b1["pitch"] - a["pitch"]) < 0.02, f"turned {math.degrees(ang(b1['yaw'] - a['yaw'])):.0f} degrees, pitch changed {math.degrees(b1['pitch'] - a['pitch']):.1f}, moved {dist(a, b1) * 100:.1f} cm")
    check("the knob follows the thumb", "translate" in k and not k.startswith("translate(0px, 0px)"), k)
    touch("touchMove", {1: (rx + rr * 0.9, ry + rr * 0.9)}); pg.wait_for_timeout(100); c1 = st(); pg.wait_for_timeout(500); c2 = st()
    check("right stick down: the view tilts down", c2["pitch"] < c1["pitch"] - 0.1, f"pitch {math.degrees(c1['pitch']):.0f} to {math.degrees(c2['pitch']):.0f} degrees")
    touch("touchMove", {1: (rx + rr * 0.9, ry - rr * 0.9)}); pg.wait_for_timeout(3000); d1 = st()
    check("pitch stops at its limit going up (0.9 rad)", abs(d1["pitch"] - 0.9) < 0.01, f"{d1['pitch']:.3f}")
    touch("touchMove", {1: (rx, ry + rr)}); pg.wait_for_timeout(3000); d2 = st()
    check("pitch stops at its limit going down (-1.25 rad)", abs(d2["pitch"] + 1.25) < 0.01, f"{d2['pitch']:.3f}")
    touch("touchMove", {1: (rx + rr * 0.3, ry)}); pg.wait_for_timeout(300); y0 = st()["yaw"]; pg.wait_for_timeout(500); y1 = st()["yaw"]
    touch("touchMove", {1: (rx + rr * 0.9, ry)}); pg.wait_for_timeout(300); y2 = st()["yaw"]; pg.wait_for_timeout(500); y3 = st()["yaw"]
    check("a stick is a speed: a small push turns slowly, a full push turns faster", abs(ang(y3 - y2)) > 2 * abs(ang(y1 - y0)) > 0, f"light push {math.degrees(abs(ang(y1 - y0))):.0f} deg per half second, full push {math.degrees(abs(ang(y3 - y2))):.0f}")
    touch("touchEnd", {}); pg.wait_for_timeout(100); e1 = st(); pg.wait_for_timeout(400); e2 = st()
    check("letting go recentres the knob and the view stops", knob("#lookstick") in ("", "none") and abs(ang(e2["yaw"] - e1["yaw"])) < 0.005, f"knob '{knob('#lookstick')}', drift {math.degrees(abs(ang(e2['yaw'] - e1['yaw']))):.2f} degrees")
    # left stick: walk forward
    pg.evaluate("__ov.world.cam.pitch = -0.1"); a = st()
    touch("touchStart", {1: (lx, ly)}); touch("touchMove", {1: (lx, ly - lr * 0.9)}); pg.wait_for_timeout(800); b1 = st(); touch("touchEnd", {}); pg.wait_for_timeout(300)
    fwd = (b1["x"] - a["x"]) * math.sin(a["yaw"]) + (b1["z"] - a["z"]) * math.cos(a["yaw"])
    check("left stick up: you walk the way you face, and the view stays put", fwd > 0.6 and abs(ang(b1["yaw"] - a["yaw"])) < 0.01, f"walked {fwd:.2f} m forward, turned {math.degrees(abs(ang(b1['yaw'] - a['yaw']))):.1f} degrees")
    s = st(); pg.wait_for_timeout(400); check("letting go the left stick stops you", dist(s, st()) < 0.03 and knob("#stick") in ("", "none"))
    # both thumbs
    a = st()
    touch("touchStart", {1: (lx, ly), 2: (rx, ry)}); touch("touchMove", {1: (lx, ly - lr * 0.9), 2: (rx - rr * 0.9, ry)}); pg.wait_for_timeout(800); b1 = st()
    fwd = (b1["x"] - a["x"]) * math.sin(a["yaw"]) + (b1["z"] - a["z"]) * math.cos(a["yaw"])
    check("both thumbs at once: you walk and the view turns left together", dist(a, b1) > 0.6 and ang(b1["yaw"] - a["yaw"]) > 0.4, f"moved {dist(a, b1):.2f} m, turned left {math.degrees(ang(b1['yaw'] - a['yaw'])):.0f} degrees")
    touch("touchMove", {1: (lx, ly - lr * 0.9), 2: (rx, ry)}); pg.wait_for_timeout(300)
    # lift only the left finger: the right one keeps turning
    cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": lx, "y": ly - lr * 0.9, "id": 1}, {"x": rx + rr * 0.9, "y": ry, "id": 2}]}); pg.wait_for_timeout(200)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": [{"x": lx, "y": ly - lr * 0.9, "id": 1}]}); pg.wait_for_timeout(500); z1 = st(); pg.wait_for_timeout(500); z2 = st()
    check("lifting the left thumb stops the walking while the right stick keeps turning", dist(z1, z2) < 0.05 and abs(ang(z2["yaw"] - z1["yaw"])) > 0.3, f"moved {dist(z1, z2) * 100:.0f} cm, turned {math.degrees(abs(ang(z2['yaw'] - z1['yaw']))):.0f} degrees in the next half second")
    touch("touchEnd", {})
    # drag-to-look on the picture still works outside the sticks
    pg.wait_for_timeout(300); a = st(); touch("touchStart", {1: (590, 300)}); touch("touchMove", {1: (520, 300)}); touch("touchMove", {1: (440, 270)}); touch("touchEnd", {}); pg.wait_for_timeout(200); b1 = st()
    check("dragging the picture still looks round, away from the sticks", abs(ang(b1["yaw"] - a["yaw"])) > 0.2 and dist(a, b1) < 0.02, f"turned {math.degrees(ang(b1['yaw'] - a['yaw'])):.0f} degrees")
    # tap the floor to walk
    pg.evaluate("__ov.world.cam.pitch = -0.5"); pg.wait_for_timeout(300); a = st()
    goal = pg.evaluate("""async () => { const THREE = await import('three'), c = __ov.world.camera, r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(590 / innerWidth * 2 - 1, -(640 / innerHeight) * 2 + 1), c); const t = -r.ray.origin.y / r.ray.direction.y; const p = r.ray.origin.clone().addScaledVector(r.ray.direction, t); return { x: p.x, z: p.z }; }""")
    touch("touchStart", {1: (590, 640)}); touch("touchEnd", {}); pg.wait_for_timeout(1500); b1 = st(); miss = math.hypot(b1["x"] - goal["x"], b1["z"] - goal["z"]); far = math.hypot(a["x"] - goal["x"], a["z"] - goal["z"])
    check("tapping the floor still walks you there, and you stop where you tapped instead of sliding past it", dist(a, b1) > 0.3 and miss < 0.2, f"walked {dist(a, b1):.2f} m toward a spot {far:.2f} m away; stopped {miss:.2f} m from it")
    pg.evaluate("__ov.world.cam.pitch = -0.1"); pg.wait_for_timeout(400)
    pg.screenshot(path=f"{OUT}/ipad-two-sticks.png")
    # the sticks must leave when a panel holds the camera
    st_key = pg.evaluate("__ov.world.stations[0].key"); pg.evaluate("(k) => __ov.world.open(k)", st_key); pg.wait_for_timeout(1800)
    panel = pg.evaluate("!document.getElementById('wPlace').hidden")
    check("a panel that holds the camera hides both sticks", (not panel) or (not shown("#stick") and not shown("#lookstick")), f"panel open: {panel}, walk visible: {shown('#stick')}, look visible: {shown('#lookstick')}")
    check("the world is held (not enabled) while the panel is open", not st()["enabled"])
    pg.screenshot(path=f"{OUT}/ipad-panel-open.png")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(900)
    check("closing the panel brings both sticks back", shown("#stick") and shown("#lookstick") and st()["enabled"])
    # a phone, to be sure nothing collides
    pg.set_viewport_size({"width": 390, "height": 760}); pg.wait_for_timeout(600)
    ov = pg.evaluate("""() => { const q = (s) => document.querySelector(s).getBoundingClientRect(), a = q('#stick'), c = q('#lookstick'), d = q('#padAct'); const hit = (x, y) => !(x.right <= y.left || x.left >= y.right || x.bottom <= y.top || x.top >= y.bottom); return { sticks: hit(a, c), act: hit(d, c), inside: a.left >= 0 && c.right <= innerWidth }; }""")
    check("phone width: the sticks and the Open button do not overlap and stay on screen", not ov["sticks"] and not ov["act"] and ov["inside"], str(ov))
    pg.screenshot(path=f"{OUT}/phone-two-sticks.png")
    ctx.close()

    # ================================================================ desktop: a fresh profile
    ctx = b.new_context(viewport={"width": 1440, "height": 810}, device_scale_factor=1, service_workers="block"); pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    fresh(pg); st = lambda: pg.evaluate(STATE)
    check("desktop: a fresh profile looks by mouse by default", st()["ml"] is True)
    check("desktop: the touch sticks are not shown", not pg.evaluate("getComputedStyle(document.getElementById('stick')).display !== 'none'"))
    def hold(key, ms=600):
        a = st(); pg.keyboard.down(key); pg.wait_for_timeout(ms); pg.keyboard.up(key); pg.wait_for_timeout(250); b1 = st()
        return {"fwd": (b1["x"] - a["x"]) * math.sin(a["yaw"]) + (b1["z"] - a["z"]) * math.cos(a["yaw"]), "left": (b1["x"] - a["x"]) * math.cos(a["yaw"]) - (b1["z"] - a["z"]) * math.sin(a["yaw"]), "dyaw": abs(ang(b1["yaw"] - a["yaw"]))}
    for key, want, nm in (("KeyW", "fwd+", "W"), ("ArrowUp", "fwd+", "ArrowUp"), ("KeyS", "fwd-", "S"), ("ArrowDown", "fwd-", "ArrowDown"), ("KeyA", "left+", "A"), ("ArrowLeft", "left+", "ArrowLeft"), ("KeyD", "left-", "D"), ("ArrowRight", "left-", "ArrowRight")):
        m = hold(key); ax, sg = ("fwd", 1) if want.startswith("fwd") else ("left", 1); sg = 1 if want.endswith("+") else -1; other = "left" if ax == "fwd" else "fwd"
        check(f"desktop: {nm} {'walks forward' if want == 'fwd+' else 'walks back' if want == 'fwd-' else 'steps left' if want == 'left+' else 'steps right'} and does not turn you", sg * m[ax] > 0.5 and abs(m[other]) < 0.08 and m["dyaw"] < 0.01, f"{ax} {m[ax]:+.2f} m, {other} {m[other]:+.2f} m, turned {math.degrees(m['dyaw']):.1f} degrees")
    a = st(); pg.keyboard.down("ArrowUp"); pg.keyboard.down("ShiftLeft"); pg.wait_for_timeout(600); pg.keyboard.up("ArrowUp"); pg.keyboard.up("ShiftLeft"); pg.wait_for_timeout(250); s_slow = dist(a, st()); a = st(); pg.keyboard.down("ArrowUp"); pg.wait_for_timeout(600); pg.keyboard.up("ArrowUp"); pg.wait_for_timeout(250); s_fast = dist(a, st())
    check("desktop: Shift still slows you down", s_slow < s_fast * 0.8, f"slow {s_slow:.2f} m, normal {s_fast:.2f} m")
    # the pointer: capture, look, centre dot, Esc
    pg.mouse.move(720, 405); pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(700); lk = st()["locked"]
    if not lk: print("  note: pointer lock was not granted by this browser session")
    check("desktop: one click on the picture captures the mouse", lk, f"locked={lk}")
    if lk:
        check("desktop: the centre dot is visible while captured", pg.evaluate("getComputedStyle(document.getElementById('reticle')).display") == "block")
        a = st(); pg.mouse.move(820, 365, steps=1); pg.mouse.move(920, 325, steps=1); pg.wait_for_timeout(200); b1 = st()
        check("desktop: moving the mouse turns the view without a button held", abs(ang(b1["yaw"] - a["yaw"])) > 0.05 or abs(b1["pitch"] - a["pitch"]) > 0.02, f"yaw {math.degrees(ang(b1['yaw'] - a['yaw'])):.1f}, pitch {math.degrees(b1['pitch'] - a['pitch']):.1f} degrees")
        pg.screenshot(path=f"{OUT}/desktop-crosshair.png")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
        if st()["locked"]: pg.evaluate("document.exitPointerLock()"); print("  note: this automated Chrome does not let the Esc key release a pointer lock (the browser does that itself); released with exitPointerLock() instead")
        pg.wait_for_timeout(300)
        check("desktop: when the browser lets the mouse go, the world follows and the centre dot hides", (not st()["locked"]) and pg.evaluate("getComputedStyle(document.getElementById('reticle')).display") == "none")
        pg.mouse.move(720, 405); pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(400)
    key = pg.evaluate("__ov.world.stations[0].key"); pg.evaluate("(k) => __ov.world.open(k)", key); pg.wait_for_timeout(1800)
    check("desktop: opening a station gives the mouse back (no stuck capture over a panel)", not st()["locked"], f"locked={st()['locked']}, panel open={pg.evaluate('!document.getElementById(\"wPlace\").hidden')}")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(800)
    # typing in a field must not walk
    pg.evaluate("(() => { const i = document.createElement('input'); i.id = 'tmpin'; i.style.cssText = 'position:fixed;left:10px;top:10px;z-index:99'; document.body.appendChild(i); i.focus(); })()"); a = st()
    pg.keyboard.type("wasd"); pg.keyboard.down("ArrowUp"); pg.wait_for_timeout(500); pg.keyboard.up("ArrowUp"); b1 = st()
    check("desktop: typing in a field does not walk you", dist(a, b1) < 0.02 and pg.evaluate("document.getElementById('tmpin').value") == "wasd", f"moved {dist(a, b1) * 100:.1f} cm")
    pg.evaluate("document.getElementById('tmpin').remove()")
    # a gamepad, stubbed
    pg.evaluate("""() => { window.__axes = [0, 0, 0, 0]; navigator.getGamepads = () => [{ connected: true, mapping: 'standard', axes: window.__axes, buttons: [], index: 0, id: 'stub pad' }]; }""")
    pg.mouse.move(1200, 700); pg.wait_for_timeout(300); a = st()
    pg.evaluate("window.__axes = [0.1, -0.1, 0.12, 0.1]"); pg.wait_for_timeout(600); b1 = st()
    check("gamepad: sticks resting inside the dead zone do nothing", dist(a, b1) < 0.01 and abs(ang(b1["yaw"] - a["yaw"])) < 0.002 and abs(b1["pitch"] - a["pitch"]) < 0.002, f"moved {dist(a, b1) * 100:.2f} cm, yaw {math.degrees(ang(b1['yaw'] - a['yaw'])):.3f}")
    pg.evaluate("window.__axes = [0, -1, 0, 0]"); pg.wait_for_timeout(700); c1 = st(); pg.evaluate("window.__axes = [0, 0, 0, 0]"); pg.wait_for_timeout(300)
    fwd = (c1["x"] - b1["x"]) * math.sin(b1["yaw"]) + (c1["z"] - b1["z"]) * math.cos(b1["yaw"])
    check("gamepad: left stick up walks forward", fwd > 0.5 and abs(ang(c1["yaw"] - b1["yaw"])) < 0.01, f"walked {fwd:.2f} m")
    pg.wait_for_timeout(500); a = st(); pg.evaluate("window.__axes = [0, 0, 1, 0]"); pg.wait_for_timeout(600); d1 = st(); pg.evaluate("window.__axes = [0, 0, 0, 0]")
    check("gamepad: right stick right turns the view right, without moving", ang(d1["yaw"] - a["yaw"]) < -0.4 and dist(a, d1) < 0.02, f"turned {math.degrees(ang(d1['yaw'] - a['yaw'])):.0f} degrees")
    a = st(); pg.evaluate("window.__axes = [0, 0, 0, 1]"); pg.wait_for_timeout(500); d1 = st(); pg.evaluate("window.__axes = [0, 0, 0, 0]")
    check("gamepad: right stick down looks down", d1["pitch"] < a["pitch"] - 0.3, f"pitch {math.degrees(a['pitch']):.0f} to {math.degrees(d1['pitch']):.0f} degrees")
    pg.evaluate("__ov.world.cam.pitch = -0.1")
    ctx.close()

    # ================================================================ desktop: a saved 'off' stays off
    ctx = b.new_context(viewport={"width": 1440, "height": 810}, device_scale_factor=1, service_workers="block"); pg = ctx.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    fresh(pg, {"mouseLook": False}); st = lambda: pg.evaluate(STATE)
    check("desktop: an explicit saved 'off' stays off", st()["ml"] is False)
    pg.mouse.move(720, 405); pg.mouse.down(); pg.mouse.up()
    for _ in range(30):
        pg.wait_for_timeout(500); q1 = st(); pg.wait_for_timeout(500)
        if dist(q1, st()) < 0.001: break
    check("desktop: and a click does not capture the mouse", not st()["locked"])
    a = st(); pg.mouse.move(520, 420); pg.mouse.down(); pg.mouse.move(400, 390, steps=8); pg.mouse.up(); pg.wait_for_timeout(150); b1 = st()
    check("desktop: with it off, dragging the picture still looks round", abs(ang(b1["yaw"] - a["yaw"])) > 0.3 and dist(a, b1) < 0.02, f"turned {math.degrees(ang(b1['yaw'] - a['yaw'])):.0f} degrees")
    ctx.close(); b.close()

check("no page errors", not errs, "; ".join(errs[:3]))
bad = [r for r in results if not r["ok"]]; print(f"\n{len(results) - len(bad)} of {len(results)} checks passed"); json.dump(results, open(f"{OUT}/twin_stick_check.json", "w"), indent=1); sys.exit(1 if bad else 0)
