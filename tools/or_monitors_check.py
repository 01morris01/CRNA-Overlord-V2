"""or_monitors_check.py: placing the monitors, reading them, the world's panels on a phone, and what the operating room costs
to draw. EMULATED phone (Chromium touch emulation, device pixel ratio 3) at the owner's real sizes: 871 x 553 landscape and
390 x 844 portrait, each with a 34 px bottom safe area set by test setup (the emulator reports none). Not a real phone.
     uv run --with playwright python3 tools/or_monitors_check.py OUT_DIR tools/test-account.example.json [PORT]
   Needs a server: python3 tools/dev_server.py PORT (or node server/overlord-server.mjs; then pass an issued account file).

Test setup (said here): a throwaway account (or the given one) with a fresh save and a character, sound off, then the app's own
direct route to a case in the operating room (?go=bay1, "Go without a plan", "With the step list"). Every tap after that is a
touch through the browser's touch emulation (CDP Input.dispatchTouchEvent).

What it checks, at each size (owner's phone test, 28 Nov 2026, pilot/or-monitors):
  placing   - holding the oximeter probe, a tap 34 px off a fingertip ring clips it on and does not move you;
            - holding the cuff, a tap far from any ring keeps it in your hand, moves you nowhere and says to tap a ring;
            - during a case a tap on the floor moves you nowhere and says how to move (owner, 1 Dec: taps that missed walked you across the room).
  panels    - the device-test page's own controls check (world/js/device_test_core.js controlChecks, the same list of controls)
              passes with a panel and a notice up, with the case brief, with the running case, and holding something;
            - every button and field in the case panel, the place panel and the held-item chip is at least 44 x 44 px;
            - the case panel's step list has at least 150 px of its own, its first step is wholly on screen and is what a tap
              at its middle reaches.
  monitor   - a tap on the monitor's screen in the room fills the screen with the monitor and the ventilator, drawn on canvases
              of (CSS size x device pixel ratio) pixels; the room is not drawn while it is up; a tap closes it.
  cost      - on the lower-cost graphics, no frame draws the scene a second time for clear plastic (no transmission pass), and
              the draw calls at the head of the bed are fewer than with ?noclear (the old path);
            - where the court is left undrawn from the operating room, drawing it changes no pixel of the view.
  thumbs    - the walking stick has a dead zone (a 10% push does nothing) and a full push is the same top speed as before.
  frames    - the Student Workstation frame's page scrolls inside itself with a one-finger drag (on touch, its body is the
              scroll area: world/js/frame_scroll.js), and its own scroll-to-top still works.
Exit code 0 only when every line passes."""
import sys, os, json, time, math
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ecg_drive import ecg_on      # the five ECG leads, put on by hand (world/js/or_ecg.js)

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])) if len(sys.argv) > 2 and sys.argv[2].endswith(".json") else None
PORT = next((a for a in sys.argv[2:] if a.isdigit()), "8091"); B = f"http://127.0.0.1:{PORT}/world/"; R = []; os.makedirs(OUT, exist_ok=True)
SAB = 34
def ok(name, cond, detail=""):
    R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:900]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:300] if detail else ""), flush=True)
WORLD = "window.__ov && __ov.world && __ov.places && __ov.periop && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1"
STATE = "(() => { const w = __ov.world; return { x: w.P.x, z: w.P.z, room: w.room, held: __ov.hands.held && __ov.hands.held.id }; })()"
CTRL = """async (sab) => { const { controlChecks } = await import('/world/js/device_test_core.js');
  const CONTROLS = [['stick', true], ['lookstick', true], ['padAct', true], ['mark', true], ['wPrompt', false], ['wGoal', false], ['wToast', false], ['wCaption', false], ['wPlace', true], ['caseHud', true]], list = [];      /* the list world/device-test.html uses */
  for (const [id, interactive] of CONTROLS) { const el = document.getElementById(id); if (!el) continue; const cs = getComputedStyle(el), r = el.getBoundingClientRect(); if (el.hidden || cs.display === 'none' || cs.visibility === 'hidden' || r.width < 2 || r.height < 2 || (!interactive && !el.textContent.trim())) continue; list.push({ id, interactive, rect: { x: r.left, y: r.top, w: r.width, h: r.height } }); }
  const res = controlChecks(list, { w: innerWidth, h: innerHeight }, { safe: { top: 0, right: 0, bottom: sab, left: 0 } });
  const small = []; for (const b of document.querySelectorAll('#caseHud button, #caseHud input, #caseHud select, #wPlace button, #wPlace input, .hheld:not([hidden]) button, #mark')) { const r = b.getBoundingClientRect(), cs = getComputedStyle(b); if (!r.width || cs.visibility === 'hidden' || cs.display === 'none' || b.closest('[hidden]')) continue; if (r.width < 43.5 || r.height < 43.5) small.push([b.textContent.trim().slice(0, 24) || b.name || b.id, Math.round(r.width), Math.round(r.height)]); }
  return { ok: res.ok, overlaps: res.overlaps, small: res.small, offscreen: res.offscreen, underInset: res.underInset, visible: list.map((c) => c.id), smallInside: small }; }"""
STEPS = """(sab) => { const H = document.getElementById('caseHud'), b = H.querySelector('.body'), r = b.getBoundingClientRect(), d = b.querySelector('[data-a]'); if (!d) return { body: Math.round(r.height), first: null };
  const q = d.getBoundingClientRect(), e = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
  return { body: Math.round(r.height), first: [Math.round(q.left), Math.round(q.top), Math.round(q.width), Math.round(q.height)], inside: q.top >= r.top - 1 && q.bottom <= r.bottom + 1 && q.bottom <= innerHeight - sab, reaches: !!e && (e === d || d.contains(e)) }; }"""

def session(p, w, h, tag, query=""):
    br = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=3, is_mobile=True, has_touch=True, user_agent=UA, service_workers="block")
    pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:200])); pg.on("console", lambda m: errs.append("console: " + m.text[:200]) if m.type == "error" and "404" not in m.text and "501" not in m.text else None)
    cdp = ctx.new_cdp_session(pg)
    def touch(kind, x=None, y=None): cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [] if kind == "touchEnd" else [{"x": x, "y": y, "id": 1, "radiusX": 6, "radiusY": 6, "force": 1}]})
    pg.touch = touch
    def tap(x, y): touch("touchStart", x, y); pg.wait_for_timeout(50); touch("touchMove", x + 2, y + 1); pg.wait_for_timeout(50); touch("touchEnd")      # a fingertip rolls a little
    def tap_sel(sel):
        pg.evaluate("(s) => document.querySelector(s).scrollIntoView({ block: 'nearest' })", sel); pg.wait_for_timeout(150); r = pg.locator(sel).first.bounding_box(); tap(r["x"] + r["width"] / 2, r["y"] + r["height"] / 2)
    user, pw = (ACC["username"], ACC["password"]) if ACC else (f"ormon-{tag}-{int(time.time()) % 10**7}", "or-monitors-pass-1")
    pg.goto(B + "blank.html")
    pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { r = await a.registerUser(u, p); if (r.success) r = await a.loginUser(u, p); } if (!r.success) throw new Error('no session for ' + u);
      const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'scrubs', colour: 'teal' }; (st.game.progress ||= {}).sawWelcome = true; s.save(st); localStorage.setItem('overlord_world_mute', '1');
      for (const k of Object.keys(localStorage)) if (k.startsWith('overlord.careplan.v1.') || k === 'overlord.student.session.v1') localStorage.removeItem(k); }""", [user, pw])
    pg.goto(B + "?go=bay1" + query); pg.wait_for_function(WORLD, timeout=180000)
    pg.evaluate("(b) => { const s = document.createElement('style'); s.textContent = ':root { --sab: ' + b + 'px !important; }'; document.head.append(s); }", SAB)      # test setup: the phone's 34 px bottom safe area
    pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=30000); pg.wait_for_timeout(1500)
    return br, pg, cdp, tap, tap_sel, errs

def start_case(pg, tap_sel):
    tap_sel('#wPlace [data-m="skip"]'); pg.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); pg.wait_for_timeout(1200)

with sync_playwright() as p:
    for tag, w, h in [("landscape-871x553", 871, 553), ("portrait-390x844", 390, 844)]:
        br, pg, cdp, tap, tap_sel, errs = session(p, w, h, tag[:4]); touch = pg.touch
        # ---------------------------------------------------------------- panels: the bay panel with a notice over the room
        pg.evaluate("__ov.world.toast('Welcome, Tester. The building is open.', 6)"); pg.wait_for_timeout(400); pg.screenshot(path=f"{OUT}/{tag}-1-bay-panel.png")
        c = pg.evaluate(CTRL, SAB); ok(f"{tag}: with the bay panel and a notice up, the device-test controls check passes", c["ok"], json.dumps(c))
        ok(f"{tag}: every button in the bay panel is at least 44 x 44 px", not c["smallInside"], json.dumps(c["smallInside"]))
        start_case(pg, tap_sel); pg.screenshot(path=f"{OUT}/{tag}-2-case-brief.png")
        c = pg.evaluate(CTRL, SAB); ok(f"{tag}: with the case brief up, the device-test controls check passes", c["ok"], json.dumps(c))
        tap_sel('#caseHud [data-start="list"]'); pg.wait_for_timeout(1500); pg.screenshot(path=f"{OUT}/{tag}-3-case-steps.png")
        c = pg.evaluate(CTRL, SAB); ok(f"{tag}: with the case running, the device-test controls check passes", c["ok"], json.dumps(c))
        ok(f"{tag}: every button and field in the running case's panel is at least 44 x 44 px", not c["smallInside"], json.dumps(c["smallInside"]))
        st = pg.evaluate(STEPS, SAB); ok(f"{tag}: the step list has at least 150 px of its own; its first step is wholly on screen and a tap at its middle reaches it", st["body"] >= 150 and st["first"] and st["inside"] and st["reaches"], json.dumps(st))
        # ---------------------------------------------------------------- placing: the probe, a tap 34 px off its ring
        def on_screen(ids):      # stand where the case panel's own buttons put you until each thing is in the open part of the picture (above or beside the panel)
            for v in ("patient", "side", "worktop"):
                hud = pg.evaluate("(() => { const r = document.getElementById('caseHud').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()")
                qs = [pg.evaluate("(i) => __ov.hands.where(i)", i) for i in ids]
                cur = pg.evaluate("(() => { const b = document.querySelector('#caseHud [data-view].on'); return b ? b.dataset.view : 'as opened'; })()")
                if all(q and q["front"] and 12 < q["x"] < w - 12 and 12 < q["y"] < h - SAB - 12 and not (hud[0] - 6 < q["x"] < hud[2] + 6 and hud[1] - 6 < q["y"] < hud[3] + 6) for q in qs): return cur, qs
                tap_sel(f'#caseHud [data-view="{v}"]'); pg.wait_for_timeout(1500)
            return None, qs
        view, (q,) = on_screen(["spo2probe"]); s0 = pg.evaluate(STATE); tap(q["x"], q["y"]); pg.wait_for_timeout(700)
        ok(f"{tag}: a tap on the oximeter probe picks it up", pg.evaluate(STATE)["held"] == "spo2probe", json.dumps({"stood at": view, **q}))
        c = pg.evaluate(CTRL, SAB); ok(f"{tag}: holding it, the device-test controls check passes and the chip's button is finger-sized", c["ok"] and not c["smallInside"], json.dumps(c))
        def look_toward(i):      # what a student does when a ring is out of the picture: drag the picture (one finger) until it is in the open part
            sx = sy = 1.0; last = None
            for _ in range(10):
                hud = pg.evaluate("(() => { const r = document.getElementById('caseHud').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()")
                ox1, oy1 = (hud[0], h - SAB) if hud[1] < h * 0.3 else (w, hud[1]); cx, cy = ox1 / 2, oy1 / 2; q = pg.evaluate("(i) => __ov.hands.where(i)", i)
                if q and q["front"] and 30 < q["x"] < ox1 - 30 and 30 < q["y"] < oy1 - 30: return True
                ex, ey = (q["x"] - cx, q["y"] - cy) if q["front"] else (w, 0)
                if last and q["front"] and last[2]: sx = -sx if abs(ex) > abs(last[0]) + 2 else sx; sy = -sy if abs(ey) > abs(last[1]) + 2 else sy      # the picture went the wrong way: drag the other way
                last = (ex, ey, q["front"]); dx, dy = -ex / 2.95 * sx, -ey / 2.95 * sy; k = min(1, (min(ox1, oy1) * 0.4) / max(1, math.hypot(dx, dy))); dx, dy = dx * k, dy * k
                touch("touchStart", cx, cy); pg.wait_for_timeout(40)
                for n in range(1, 13): touch("touchMove", cx + dx * n / 12, cy + dy * n / 12); pg.wait_for_timeout(16)
                touch("touchEnd"); pg.wait_for_timeout(300)
            return False
        if not on_screen(["spo2@fingerL"])[0] and not on_screen(["spo2@fingerR"])[0]: tap_sel('#caseHud [data-view="side"]'); pg.wait_for_timeout(1500); look_toward("spo2@fingerR")
        view2 = pg.evaluate("document.querySelector('#caseHud [data-view].on') ? document.querySelector('#caseHud [data-view].on').dataset.view : ''"); s0 = pg.evaluate(STATE)
        sites = [pg.evaluate("(i) => __ov.hands.where(i)", i) for i in ("spo2@fingerR", "spo2@fingerL")]; site = next((x for x in sites if x and x["front"] and x["usable"] and 30 < x["x"] < w - 30 and 30 < x["y"] < h - 30), None) or next(x for x in sites if x and x["front"])
        off = 34 / math.sqrt(2); tx, ty = min(w - 4, max(4, site["x"] + off)), min(h - 4, max(4, site["y"] + off))
        pg.screenshot(path=f"{OUT}/{tag}-4-holding-probe.png"); tap(tx, ty); pg.wait_for_timeout(1500); s1 = pg.evaluate(STATE); on = pg.evaluate("__ov.periop.case.mon.spo2")
        ok(f"{tag}: holding the probe, a tap 34 px off a fingertip ring clips it on there and does not move you", on and s1["held"] is None and math.hypot(s1["x"] - s0["x"], s1["z"] - s0["z"]) < 0.05, json.dumps({"stood at": [view, view2], "ring": [site["id"], site["x"], site["y"]], "tap": [round(tx), round(ty)], "moved_m": round(math.hypot(s1["x"] - s0["x"], s1["z"] - s0["z"]), 3), "spo2_on": on}))
        # ---------------------------------------------------------------- placing: the cuff, a tap far from any ring
        q = pg.evaluate("__ov.hands.where('nibpcuff')"); cx, cy = min(w - 6, max(6, q["x"])), min(h - 6, max(6, q["y"])); tap(cx, cy); pg.wait_for_timeout(700)
        if pg.evaluate(STATE)["held"] != "nibpcuff": pg.evaluate("__ov.hands.take('nibpcuff')"); pg.wait_for_timeout(300)      # test setup if the cuff lies off the screen's edge at this size
        rings = [pg.evaluate("(i) => __ov.hands.where(i)", i) for i in ("nibp@armL", "nibp@armR")]; hud = pg.evaluate("(() => { const r = document.getElementById('caseHud').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()")
        far = None
        for fx in [x / 20 * w for x in range(1, 20)]:
            for fy in [y / 20 * h for y in range(2, 19)]:
                if hud[0] - 4 <= fx <= hud[2] + 4 and hud[1] - 4 <= fy <= hud[3] + 4: continue
                if all(math.hypot(fx - r["x"], fy - r["y"]) > 140 for r in rings if r) and pg.evaluate("([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && e.tagName === 'CANVAS'; }", [fx, fy]): far = (fx, fy); break
            if far: break
        s0 = pg.evaluate(STATE); tap(*far); pg.wait_for_timeout(1500); s1 = pg.evaluate(STATE); said = pg.evaluate("__ov.hands.said")
        ok(f"{tag}: holding the cuff, a tap far from any ring keeps it in your hand, moves you nowhere and says to tap a ring", s1["held"] == "nibpcuff" and math.hypot(s1["x"] - s0["x"], s1["z"] - s0["z"]) < 0.05 and "ring" in (said or "") and not pg.evaluate("__ov.periop.case.mon.nibp"), json.dumps({"tap": [round(far[0]), round(far[1])], "moved_m": round(math.hypot(s1["x"] - s0["x"], s1["z"] - s0["z"]), 3), "said": said}))
        pg.evaluate("__ov.hands.back()"); pg.wait_for_timeout(500)
        # ---------------------------------------------------------------- the monitor, enlarged
        for a in ("spo2", "nibp"): pg.evaluate(f"__ov.periop.case.act('{a}')")
        ecg_on(pg)      # test setup: the sensors on, so the screens show numbers
        tap_sel('#caseHud [data-view="monitor"]'); pg.wait_for_timeout(2200); pg.screenshot(path=f"{OUT}/{tag}-5-monitor-view.png")
        s0 = pg.evaluate(STATE); q = pg.evaluate("__ov.hands.where('bigscreen:monitor@or')"); tap(q["x"], q["y"]); pg.wait_for_timeout(1200)
        big = pg.evaluate("(() => { const m = __ov.monbig; const f0 = __ov.world.renderer.info.render.frame; return new Promise((res) => setTimeout(() => res({ open: m.open, size: m.size, roomFrames: __ov.world.renderer.info.render.frame - f0, cover: (() => { const r = m.el.getBoundingClientRect(); return [r.width, r.height]; })() }), 600)); })()")
        pg.screenshot(path=f"{OUT}/{tag}-6-monitor-enlarged.png"); sz = big["size"] or {}; dpr = (sz.get("dpr") or 0)
        sharp = bool(sz) and all(abs(sz["px"][k][0] - round(sz["css"][k][0] * dpr)) <= 2 for k in ("mon", "vent"))
        ok(f"{tag}: a tap on the monitor's screen fills the screen with the monitor and ventilator, drawn at CSS size x device pixel ratio, and the room is not drawn meanwhile", big["open"] and sharp and big["roomFrames"] == 0 and big["cover"][0] >= w - 1 and sz["css"]["mon"][0] >= 0.42 * w, json.dumps({**big, "monitor_in_room_css_px": q}))
        tap(w / 2, h / 2); pg.wait_for_timeout(600); s1 = pg.evaluate(STATE)
        ok(f"{tag}: a tap closes it and nothing moved you", not pg.evaluate("__ov.monbig.open") and not pg.evaluate("__ov.world.covered") and math.hypot(s1["x"] - s0["x"], s1["z"] - s0["z"]) < 0.05)
        # ---------------------------------------------------------------- what it costs to draw
        tap_sel('#caseHud [data-view="patient"]'); pg.wait_for_timeout(1500)
        cost = pg.evaluate("""async () => { const r = __ov.world.renderer, orig = r.setRenderTarget.bind(r), seen = []; r.setRenderTarget = (t, ...a) => { if (t && !t.isWebGLCubeRenderTarget && !/shadow/i.test((t.texture && t.texture.name) || '') && t.samples > 0) seen.push([t.width, t.height, t.samples]); return orig(t, ...a); };
          await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res)))); r.setRenderTarget = orig; let clear = 0; __ov.world.scene.traverseVisible((o) => { for (const m of [].concat(o.material || [])) if (m && m.transmission > 0) clear++; });
          return { transmissionPasses: seen.length, clearMaterialsWithTransmission: clear, calls: r.info.render.calls, tris: r.info.render.triangles, quality: __ov.world.prefs.quality }; }""")
        cull = pg.evaluate("__ov.world.courtCull()")
        ok(f"{tag}: on the lower-cost graphics no frame draws the scene again for clear plastic (no transmission pass)", cost["quality"] == "low" and cost["transmissionPasses"] == 0 and cost["clearMaterialsWithTransmission"] == 0, json.dumps(cost))
        ok(f"{tag}: where the court is left undrawn from the operating room, drawing it changes no pixel of this view", cull["differ"] == 0, json.dumps(cull))
        # ---------------------------------------------------------------- thumbs
        tc = pg.evaluate("[0.1, 0.25, 0.5, 0.75, 1].map((m) => +(__ov.world.thumbCurve(m, 0) * m).toFixed(3))")
        ok(f"{tag}: the walking stick does nothing at a 10% push, rises gently, and reaches the same top speed at a full push", tc[0] == 0 and tc[1] < 0.15 and tc[2] < 0.5 and abs(tc[4] - 1) < 1e-6, f"share of top speed (2.05 m/s) at 10/25/50/75/100% push: {tc} (before: [0.1, 0.25, 0.5, 0.75, 1])")
        # ---------------------------------------------------------------- empty hands, during a case: a tap on the floor moves you nowhere and says how to move (from the door, where the floor is open)
        tap_sel('#caseHud [data-view="door"]'); pg.wait_for_timeout(1500); hud = pg.evaluate("(() => { const r = document.getElementById('caseHud').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()")
        fl = pg.evaluate("""async (hud) => { const THREE = await import('three'), w = __ov.world, c = w.camera; for (let d = 1.0; d <= 7; d += 0.25) for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, x = w.P.x + Math.cos(a) * d, z = w.P.z + Math.sin(a) * d; if (!w.free(x, z) || w.roomAt(x, 1, z) === 'outside') continue; let clear = true; for (let t = 0.3; t <= 1; t += 0.05) if (!w.free(w.P.x + (x - w.P.x) * t, w.P.z + (z - w.P.z) * t)) clear = false; if (!clear) continue;      /* a straight walk with nothing in the way */
            const v = new THREE.Vector3(x, 0, z).project(c), sx = (v.x + 1) / 2 * innerWidth, sy = (1 - v.y) / 2 * innerHeight; if (v.z >= 1 || sx < 20 || sy < 20 || sx > innerWidth - 20 || sy > innerHeight - 60) continue; if (sx > hud[0] - 30 && sx < hud[2] + 30 && sy > hud[1] - 30 && sy < hud[3] + 30) continue; { const vs = document.getElementById('vitalsStrip'), b = vs && !vs.hidden ? vs.getBoundingClientRect() : null; if (b && sx > b.left - 30 && sx < b.right + 30 && sy > b.top - 30 && sy < b.bottom + 30) continue; }      /* and of the vitals strip, by the same margin */      /* clear of the panel by more than a fingertip: the browser's touch adjustment gives a tap near a button to the button */
            const e = document.elementFromPoint(sx, sy); if (!e || e.tagName !== 'CANVAS') continue; if (__ov.hands.list().some((t) => t.front && t.usable && Math.hypot(t.x - sx, t.y - sy) < 70)) continue; return [sx, sy, x, z]; } return null; }""", hud)
        if fl:
            s0 = pg.evaluate(STATE); tap(fl[0], fl[1]); pg.wait_for_timeout(2600); s1 = pg.evaluate(STATE); mv = math.hypot(s1["x"] - s0["x"], s1["z"] - s0["z"]); said = pg.evaluate("document.getElementById('wToast') ? document.getElementById('wToast').textContent : ''")
            ok(f"{tag}: with empty hands during a case, a tap on open floor moves you nowhere and says to use the places in the panel", mv < 0.05 and "places in the panel" in said, json.dumps({"tap": [round(fl[0]), round(fl[1])], "floor": [round(fl[2], 2), round(fl[3], 2)], "moved_m": round(mv, 2), "said": said[:120]}))
        else: ok(f"{tag}: with empty hands during a case, a tap on open floor moves you nowhere and says to use the places in the panel", False, "no open floor on screen from here")
        ok(f"{tag}: no page errors", not errs, json.dumps(errs[:3])); br.close()
        before_calls = None
        # ---------------------------------------------------------------- the old path, for the draw-call comparison (A/B in one run)
        br, pg, cdp, tap, tap_sel, errs = session(p, w, h, tag[:4] + "b", "&noclear&noportal"); start_case(pg, tap_sel); tap_sel('#caseHud [data-start="list"]'); pg.wait_for_timeout(2500)
        old = pg.evaluate("new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res({ calls: __ov.world.renderer.info.render.calls, tris: __ov.world.renderer.info.render.triangles }))))"); br.close()
        ok(f"{tag}: at the head of the bed the operating room takes fewer draw calls than on the old path (?noclear&noportal)", cost["calls"] < 0.75 * old["calls"], json.dumps({"now": [cost["calls"], cost["tris"]], "old path": [old["calls"], old["tris"]]}))
        # ---------------------------------------------------------------- the workstation frame scrolls with a finger
        br, pg, cdp, tap, tap_sel, errs = session(p, w, h, tag[:4] + "d")
        if pg.locator('#wPlace [data-m="desk"]').count():
            tap_sel('#wPlace [data-m="desk"]'); pg.wait_for_function("(() => { const f = document.getElementById('deskFrame'); try { return !document.getElementById('desk').hidden && f.contentDocument && f.contentDocument.readyState === 'complete' && f.contentDocument.body && f.contentDocument.body.children.length > 2; } catch { return false; } })()", timeout=60000); pg.wait_for_timeout(2500)
            fr = pg.evaluate("(() => { const f = document.getElementById('deskFrame'), d = f.contentDocument, b = d.body, r = f.getBoundingClientRect(); return { styled: !!d.getElementById('ovFrameScroll'), overflow: getComputedStyle(b).overflowY, sh: b.scrollHeight, ch: b.clientHeight, rect: [r.left, r.top, r.width, r.height] }; })()")
            x0, y0 = fr["rect"][0] + fr["rect"][2] / 2, fr["rect"][1] + fr["rect"][3] * 0.7
            cdp.send("Input.synthesizeScrollGesture", {"x": x0, "y": y0, "yDistance": -int(fr["rect"][3] * 0.45), "gestureSourceType": "touch", "speed": 900}); pg.wait_for_timeout(900)
            top = pg.evaluate("document.getElementById('deskFrame').contentDocument.body.scrollTop"); pg.screenshot(path=f"{OUT}/{tag}-7-workstation-scrolled.png")
            ok(f"{tag}: the workstation frame's page scrolls inside itself with a one-finger drag (its body is the scroll area on touch)", fr["styled"] and fr["overflow"] == "auto" and fr["sh"] > fr["ch"] and top > 40, json.dumps({**fr, "scrollTop_after_drag": top}))
            pg.evaluate("document.getElementById('deskFrame').contentWindow.scrollTo({ top: 0 })"); pg.wait_for_timeout(300)
            ok(f"{tag}: the framed page's own scroll-to-top still takes it to the top", pg.evaluate("document.getElementById('deskFrame').contentDocument.body.scrollTop") < 2)
        else: ok(f"{tag}: the bay panel offers the workstation", False, "no [data-m=desk] button")
        ok(f"{tag}: no page errors (workstation)", not [e for e in errs if "deskFrame" not in e], json.dumps(errs[:3])); br.close()
json.dump(R, open(f"{OUT}/or_monitors_check.json", "w"), indent=1)
print(f"or_monitors_check: {sum(r['pass'] for r in R)} of {len(R)} pass (EMULATED phone)")
sys.exit(0 if R and all(r["pass"] for r in R) else 1)
