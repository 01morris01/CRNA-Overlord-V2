"""hands_check.py: the learner's own gloved hands on one task (draw up, label, push at the IV port), through the real UI.
     uv run --with playwright==1.65.2 python3 tools/hands_check.py OUT_DIR tools/test-account.example.json [PORT]
   Needs the dev server:  python3 tools/dev_server.py 8243

What it does: signs in with the throwaway account, takes the bay-1 patient to the operating room by the app's own direct
route (?go=bay1, "Go without a plan, as practice", "With the step list"), stands at the machine (the panel's Machine button),
draws propofol 200 mg up in the Drugs tab's own form, picks the syringe up, connects it to the IV port and holds the plunger.
Clicks and presses are real input at the screen position of the thing (desktop: the preference mouseLook is false so that a
click lands where the pointer is; phone and tablet: touch emulation). Test setup, said where it happens: the stand next to
the patient's right arm is set with world.standLook (walking is checked by movement_check.py).

What it checks: the model loaded once; the hands are in the picture only while a syringe is being prepared, held, or
pressed; the pose names at each stage; the distance between glove and syringe (mm, from the skinned vertices: negative means
the glove is inside the thing); that the thumb moves as far as the plunger does and the case's record (C.given) and the
engine's log hold the dose; reduced motion by the OS setting and by the world preference; the hands' boxes on the screen
against the controls at phone, tablet and desktop sizes; no console errors.
What it does not check: whether the grip looks right to a clinician (the owner's review), frame rate, a real device.
Exit code: non-zero when any line fails."""
import sys, json, os
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8243"; B = f"http://127.0.0.1:{PORT}/world/"; R = []; os.makedirs(OUT, exist_ok=True)
GAP_MM = 3.5          # the most a fingertip may stand off from, or be inside, what it holds
CENTRE_PX = 22        # half the side of the square round the centre pick dot that a held syringe's hand must stay out of
def ok(name, cond, detail=""):
    R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:600]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:420] if detail else ""), flush=True)
WORLD = "window.__ov && __ov.world && __ov.places && __ov.periop && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
KIT = "__ov.periop.kits.find(q => q.name === 'drugs')"; SHOW = KIT + ".show"; H = "#caseHud"
REC = """(() => { const C = __ov.periop.case, s = C.syringes[0]; const eng = C.runner.log.filter(e => e.meta && e.meta.action === 'drug' && e.meta.drug === 'Propofol').reduce((a, e) => a + e.meta.doseMg, 0);
  return { givenMg: +s.givenMg.toFixed(3), pushes: s.pushes.length, record: C.given.filter(g => g.sid === s.id).reduce((a, g) => a + g.totalMg, 0), engineMg: +eng.toFixed(3), say: C.lastSay }; })()"""
# what of the hands' boxes lies over each control (px2), and whether each control is still the thing a tap at its middle reaches
OVER = """(boxes) => { const area = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), out = { controls: {}, covered: [] };
  const hud = document.getElementById('caseHud'), hr = hud && !hud.hidden ? hud.getBoundingClientRect() : null, clip = (b) => { if (!b) return null; if (!hr) return b; const c = b.slice();
    if (hr.width > innerWidth * 0.7) c[3] = Math.min(c[3], hr.top); else c[2] = Math.min(c[2], hr.left); return c[2] > c[0] && c[3] > c[1] ? c : null; };      // the part of a hand that is in the open picture, not behind the case panel
  const els = [['#stick', document.getElementById('stick')], ['#lookstick', document.getElementById('lookstick')], ['#padAct', document.getElementById('padAct')], ...[...document.querySelectorAll('#caseHud button, #caseHud select, #caseHud input, .hheld button')].map((e, i) => ['panel:' + (e.textContent || e.name || i).trim().slice(0, 18), e])];
  for (const [name, e] of els) { if (!e || getComputedStyle(e).display === 'none' || e.closest('[hidden]')) continue; const r = e.getBoundingClientRect(); if (r.width <= 0 || r.bottom < 0 || r.top > innerHeight) continue; const rb = [r.left, r.top, r.right, r.bottom]; let a = 0; for (const b of Object.values(boxes)) if (b) a += area(b, rb);
    if (a > 0) { out.controls[name] = Math.round(a); const top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); if (!(top === e || e.contains(top) || (top && top.closest('#caseHud, .hheld') && name.startsWith('panel:')))) out.covered.push(name); } }
  const c = [innerWidth / 2 - %d, innerHeight / 2 - %d, innerWidth / 2 + %d, innerHeight / 2 + %d]; out.centrePx2 = 0; out.open = {}; for (const [k, b] of Object.entries(boxes)) { const o = clip(b); out.open[k] = o; if (o) out.centrePx2 += Math.round(area(o, c)); }
  out.view = [innerWidth, innerHeight]; return out; }""" % (CENTRE_PX, CENTRE_PX, CENTRE_PX, CENTRE_PX)

def run(p, tag, w, h, dpr=1, mobile=False, reduced=False, prefs=None, full=False):
    b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, is_mobile=mobile, has_touch=mobile, service_workers="block", reduced_motion="reduce" if reduced else "no-preference")
    pg = ctx.new_page(); errs = []; glb = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append("console: " + m.text[:300]) if (m.type == "error" and "404" not in m.text and "501" not in m.text) or (m.type == "warning" and "hands" in m.text) else None)
    pg.on("request", lambda r: glb.append(r.url) if r.url.endswith("hands_gloved.glb") else None)
    shot = lambda n: pg.screenshot(path=f"{OUT}/{tag}-{n}.jpg", type="jpeg", quality=88)
    st = lambda: pg.evaluate(SHOW + ".state()"); ms = lambda: pg.evaluate(SHOW + ".measure()"); kit = lambda: pg.evaluate(KIT + ".state()"); where = lambda i: pg.evaluate("(i) => __ov.hands.where(i)", i)
    def press_at(i):
        q = where(i); pg.mouse.move(q["x"], q["y"]); pg.wait_for_timeout(250)
        if mobile: pg.touchscreen.tap(q["x"], q["y"])
        else: pg.mouse.click(q["x"], q["y"])
        pg.wait_for_timeout(700); return q
    # ---- test setup: the throwaway account, a fresh save, a character, sound off; desktop: clicks land where the pointer is
    allprefs = dict({} if mobile else {"mouseLook": False}, **(prefs or {}))
    pg.goto(B + "blank.html"); pg.evaluate("""async ([u, p, prefs]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'scrubs', colour: 'teal' }; st.game.prefs = Object.assign(st.game.prefs || {}, prefs); s.save(st); localStorage.setItem('overlord_world_mute', '1');
      for (const k of Object.keys(localStorage)) if (k.startsWith('overlord.careplan.v1.') || k === 'overlord.student.session.v1') localStorage.removeItem(k); }""", [ACC["username"], ACC["password"], allprefs])
    pg.goto(B + "?go=bay1"); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=30000); pg.wait_for_timeout(2000)
    pg.click('#wPlace [data-m="skip"]'); pg.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); pg.wait_for_timeout(1500)
    pg.click(f'{H} [data-start="list"]'); pg.wait_for_timeout(1200)
    s0 = pg.evaluate(f"(() => {{ const s = {SHOW}; return s ? s.state() : null; }})()"); room = pg.evaluate("__ov.world.P.room")
    ok(f"{tag}: a case is running in the operating room and the hands model is loaded, once", s0 and s0["loaded"] and room == "or" and len(glb) == 1, f"room {room}; requests for hands_gloved.glb: {len(glb)}")
    if not s0: ctx.close(); b.close(); return
    inscene = pg.evaluate("(() => { let n = 0, culled = 0; const names = []; __ov.world.scene.traverse(o => { if (/^hand_[LR]$/.test(o.name)) { names.push(o.name); o.traverse(q => { if (q.isSkinnedMesh) { n++; if (q.frustumCulled) culled++; } }); } }); return { names, skinned: n, culled }; })()")
    ok(f"{tag}: both hands are in the scene (hand_L, hand_R) and nothing of them is shown before anything is held", sorted(inscene["names"]) == ["hand_L", "hand_R"] and not s0["shown"]["L"] and not s0["shown"]["R"] and s0["stage"] == "none", json.dumps({**inscene, "stage": s0["stage"], "shown": s0["shown"]}))
    if full: ok(f"{tag}: cost while shown: 4 draw calls and 20,592 triangles (two skinned meshes a hand, never frustum-culled); the thumb is solved over the plunger's whole stroke", s0["calls"] == 4 and s0["tris"] == 20592 and inscene["skinned"] == 4 and inscene["culled"] == 0 and s0["thumbSolve"]["worstMissMm"] <= GAP_MM, json.dumps({k: s0[k] for k in ("calls", "tris", "thumbSolve")}))
    ok(f"{tag}: reduced motion is {'on' if (reduced or allprefs.get('motion') is False) else 'off'} as this run intends", s0["calm"] == bool(reduced or allprefs.get("motion") is False), f"calm {s0['calm']}; OS setting {reduced}; world.prefs.motion {allprefs.get('motion', True)}")
    calm = s0["calm"]
    # ---- 1. draw up, at the worktop
    pg.click(f'{H} [data-view="worktop"]'); pg.wait_for_timeout(1500)
    pg.click(f'{H} [data-tab="drugs"]'); pg.wait_for_timeout(250); pg.select_option(f"{H} [name=drug]", "Propofol"); pg.fill(f"{H} [name=amt]", "200"); pg.select_option(f"{H} [name=unit]", "mg"); pg.click(f"{H} form[data-f=draw] button")
    pg.wait_for_timeout(140); a = st(); pg.wait_for_timeout(700 if not calm else 300); bmid = st(); pg.wait_for_timeout(700 if not calm else 100); c = st(); m = ms(); shot("1-drawing-up")
    said = pg.evaluate("__ov.periop.case.lastSay")
    ok(f"{tag}: drawing up in the Drugs tab shows both hands: right syringe_hold, left on the vial (laryngoscope_grip), the vial at the tip", "drawn up" in said.lower() and c["stage"] == "draw" and c["pose"] == {"L": "laryngoscope_grip", "R": "syringe_hold"} and c["shown"]["L"] and c["shown"]["R"] and c["vial"], json.dumps({"say": said, "stage": c["stage"], "pose": c["pose"], "vial": c["vial"]}))
    if calm: ok(f"{tag}: reduced motion: no crossfade (the pose is whole 0.14 s after the draw) and no plunger travel (the thumb is at the drawn volume at once)", a["fade"]["R"] == 1 and a["fade"]["L"] == 1 and abs(a["thumbAtMm"] - c["thumbAtMm"]) < 0.01 and a["thumbAtMm"] > 60, json.dumps({"fade@0.14s": a["fade"], "thumbMm": [a["thumbAtMm"], bmid["thumbAtMm"], c["thumbAtMm"]]}))
    else: ok(f"{tag}: the poses crossfade (part-way 0.14 s after the draw, whole by 1.5 s) and the plunger travels back with the thumb on it", 0 < a["fade"]["R"] < 1 and c["fade"]["R"] == 1 and a["thumbAtMm"] < bmid["thumbAtMm"] <= c["thumbAtMm"], json.dumps({"fade@0.14s": a["fade"], "thumbMm": [a["thumbAtMm"], bmid["thumbAtMm"], c["thumbAtMm"]]}))
    g = m["gapsMm"]; sy = m.get("syringe", {})
    if full: ok(f"{tag}: scale: the room's syringe barrel measures 16.6 mm across, the size the model's pose was made for (the model is not rescaled)", abs(sy.get("barrelOdMm", 0) - 16.6) < 0.1 and pg.evaluate("(() => { let ok = true; __ov.world.scene.traverse(o => { if (/^hand_[LR]$/.test(o.name)) { const s = new (o.scale.constructor)(); o.matrixWorld.decompose(new (o.position.constructor)(), new (o.quaternion.constructor)(), s); if (Math.abs(s.x - 1) > 1e-4 || Math.abs(s.y - 1) > 1e-4 || Math.abs(s.z - 1) > 1e-4) ok = false; } }); return ok; })()"), json.dumps(sy))
    def gaps_ok(g, left=None): return all(abs(g.get(k, 99)) <= GAP_MM for k in ("indexToBarrel", "middleToBarrel", "thumbToPlunger")) and (left is None or (left in g and abs(g[left]["thumb"]) <= GAP_MM and abs(g[left]["fingers"]) <= GAP_MM))
    ok(f"{tag}: drawing up: glove to syringe and glove to vial within {GAP_MM} mm (negative: inside)", gaps_ok(g, "leftToVial"), json.dumps(g))
    # ---- 2. label
    pg.wait_for_function(SHOW + ".state().stage === 'label'", timeout=6000); pg.wait_for_timeout(500); d = st(); m = ms(); shot("2-labeling"); lab = pg.evaluate(f"(() => {{ let v = null; __ov.world.scene.traverse(o => {{ if (o.name === 'label' && o.parent && /^syringe_/.test(o.parent.name)) v = o.visible; }}); return v; }})()")
    ok(f"{tag}: labeling: the left hand changes to pinch on the barrel, the right keeps the syringe, the vial is gone and the label is on", d["pose"] == {"L": "pinch", "R": "syringe_hold"} and not d["vial"] and lab is True and gaps_ok(m["gapsMm"], "leftToBarrel"), json.dumps({"pose": d["pose"], "label": lab, "gaps": m["gapsMm"]}))
    pg.wait_for_function(SHOW + ".state().stage === 'none' && !" + SHOW + ".state().shown.R && !" + SHOW + ".state().shown.L", timeout=8000); pg.wait_for_timeout(500); e = st(); k0 = kit(); w0 = where("syr:s1")
    ok(f"{tag}: then the syringe is on the tray and the hands have left the picture", e["stage"] == "none" and not e["shown"]["L"] and not e["shown"]["R"] and len(k0["rows"]) == 1 and not k0["rows"][0]["connected"] and abs(w0["at"][1] - 0.915) < 0.03, json.dumps({"shown": e["shown"], "syringe at": w0["at"]}))
    # ---- 3. pick up
    if w0["x"] < 20 or w0["x"] > w - 20 or w0["y"] > pg.evaluate("(document.getElementById('caseHud').getBoundingClientRect().width > innerWidth * 0.7 ? document.getElementById('caseHud').getBoundingClientRect().top : innerHeight)") - 10:      # test setup, narrow screens: at the Machine stand the tray is outside the open picture, so turn to face it
        pg.evaluate("(a) => __ov.world.standLook(__ov.world.P.x, __ov.world.P.z, a)", w0["at"]); pg.wait_for_timeout(900); ok(f"{tag}: (reported) at the Machine stand the tray is outside the open picture at this size; the check turns to face it", True, json.dumps({"syringe on screen before": [w0["x"], w0["y"]], "after": [where("syr:s1")[k] for k in ("x", "y")]}))
    press_at("syr:s1"); pg.wait_for_timeout(500); f = st(); m = ms(); shot("3-in-hand"); held = pg.evaluate("__ov.hands.held && __ov.hands.held.id"); ov = pg.evaluate(OVER, m["boxes"])
    ok(f"{tag}: picked up: the right hand alone holds it (syringe_hold), glove to syringe within {GAP_MM} mm", held == "syr:s1" and f["stage"] == "hold" and f["pose"] == {"L": None, "R": "syringe_hold"} and f["shown"]["R"] and not f["shown"]["L"] and gaps_ok(m["gapsMm"]), json.dumps({"held": held, "pose": f["pose"], "gaps": m["gapsMm"]}))
    ok(f"{tag}: in hand: the hand is clear of the centre pick dot's {CENTRE_PX * 2} px square, no control is covered, and the forearm's cut end and the camera's near plane are out of the picture", ov["centrePx2"] == 0 and not ov["covered"] and not m["cut"].get("R", {}).get("inFrame") and (m["nearMm"].get("R") or 1e9) > m["cameraNearMm"], json.dumps({"box": m["boxes"].get("R"), "open": ov["open"].get("R"), "in the open picture": bool(ov["open"].get("R")), "view": ov["view"], "under controls px2": ov["controls"], "covered": ov["covered"], "nearest glove mm": m["nearMm"].get("R"), "near plane mm": m["cameraNearMm"]}))
    # ---- 4. to the arm (test setup: stand beside the right arm), connect, aim at the plunger
    port = where("ivport")["at"]; top = pg.evaluate("(() => { const r = document.getElementById('caseHud').getBoundingClientRect(), c = document.querySelector('.hheld:not([hidden])'); return r.width > innerWidth * 0.7 ? Math.min(r.top, c ? c.getBoundingClientRect().top : 1e9) : innerHeight; })()")      # narrow screens: the case panel, and the 'In your hand' chip above it, cover the lower picture
    for dy in (0, 0.15, 0.3, 0.45, 0.6):      # test setup: stand beside the right arm, looking at the port; where the case panel covers the lower picture, look lower so the port is in the open part
        pg.evaluate("([a, dy]) => __ov.world.standLook(a[0] - 0.5, a[2] + 0.15, [a[0], a[1] - dy, a[2]])", [port, dy]); pg.wait_for_timeout(900)
        if where("ivport")["y"] < top - 40: break
    press_at("ivport"); k1 = kit(); q = where("push:s1"); pg.mouse.move(q["x"], q["y"]); pg.wait_for_timeout(900); h1 = st(); m1 = ms(); hov = pg.evaluate("__ov.hands.hover && __ov.hands.hover.id")
    ok(f"{tag}: connected to the IV port; aiming at the plunger shows the right hand on the syringe and the left at the port (pinch)", k1["onPort"] == "s1" and hov == "push:s1" and h1["stage"] == "port" and h1["pose"] == {"L": "pinch", "R": "syringe_hold"} and gaps_ok(m1["gapsMm"], "leftToPort"), json.dumps({"hover": hov, "dist": q["dist"], "pose": h1["pose"], "gaps": m1["gapsMm"]}))
    # ---- 5. push: real press on the plunger, 3 s
    r0 = pg.evaluate(REC); pg.mouse.down(); pg.wait_for_timeout(1500); h2 = st(); pg.wait_for_timeout(1500); h3 = st(); m3 = ms(); k3 = kit(); shot("4-pushing"); ov3 = pg.evaluate(OVER, m3["boxes"]); pg.mouse.up(); pg.wait_for_timeout(700); r1 = pg.evaluate(REC); h4 = st(); m4 = ms(); k4 = kit()
    ok(f"{tag}: D5: pressing the plunger keeps the syringe on the port and gives drug: the syringe, the case's record (C.given) and the engine's log agree", k4["onPort"] == "s1" and 8 <= r1["givenMg"] <= 22 and r1["pushes"] >= 3 and abs(r1["record"] - r1["givenMg"]) < 1e-3 and abs(r1["engineMg"] - r1["givenMg"]) < 1e-3 and r0["givenMg"] == 0 and "pushed" in r1["say"], json.dumps(r1))
    ml = 20 - k4["rows"][0]["left"]; travel = 60.0 * ml / 20; moved = h1["thumbAtMm"] - h4["thumbAtMm"]
    ok(f"{tag}: while pressed the right hand is syringe_push; after it the thumb has moved as far as the plunger did (60 mm x mL given / 20 mL), and is on it within {GAP_MM} mm", h3["stage"] == "push" and h3["pose"]["R"] == "syringe_push" and abs(moved - travel) < 0.3 and travel > 2 and abs(m4["gapsMm"].get("thumbToPlunger", 1e9)) <= GAP_MM, json.dumps({"mL given": round(ml, 3), "plunger travel mm": round(travel, 2), "thumb moved mm": round(moved, 2), "thumb gap after mm": m4["gapsMm"].get("thumbToPlunger")}))
    if calm: ok(f"{tag}: reduced motion: the hand is still while the plunger is pressed (the thumb is set when the press ends)", h2["thumbAtMm"] == h3["thumbAtMm"] == h1["thumbAtMm"] and h2["fade"]["R"] == 1 and h4["thumbAtMm"] < h3["thumbAtMm"] and k3["rows"][0]["left"] < 19.5, json.dumps({"thumbMm before/1.5 s/3 s/after": [h1["thumbAtMm"], h2["thumbAtMm"], h3["thumbAtMm"], h4["thumbAtMm"]], "gap during mm": m3["gapsMm"].get("thumbToPlunger", 1e9)}))
    else: ok(f"{tag}: the thumb travels with the plunger during the press, in contact within {GAP_MM} mm", h1["thumbAtMm"] > h2["thumbAtMm"] > h3["thumbAtMm"] and abs(m3["gapsMm"].get("thumbToPlunger", 1e9)) <= GAP_MM, json.dumps({"thumbMm before/1.5 s/3 s": [h1["thumbAtMm"], h2["thumbAtMm"], h3["thumbAtMm"]], "gap during mm": m3["gapsMm"].get("thumbToPlunger", 1e9)}))
    ok(f"{tag}: at the port no control is covered; the forearms' cut ends and the near plane are out of the picture (the centre dot is on the plunger here, under the thumb, by design)", not ov3["covered"] and not any(v["inFrame"] for v in m3["cut"].values()) and min([v for v in m3["nearMm"].values() if v] or [1e9]) > m3["cameraNearMm"], json.dumps({"boxes": m3["boxes"], "open": ov3["open"], "view": ov3["view"], "under controls px2": ov3["controls"], "covered": ov3["covered"], "forearms m": {k: v["forearmM"] for k, v in m3["cut"].items()}, "wrist bend deg": m3["wristBendDeg"]}))
    # ---- 6. look away: the hands leave
    pg.mouse.move(8, h * 0.3); pg.wait_for_timeout(1400); z = st()
    ok(f"{tag}: looking away from the syringe, the hands leave the picture", z["stage"] == "none" and not z["shown"]["L"] and not z["shown"]["R"], json.dumps(z["shown"]))
    if full:      # the setting that hides them
        pg.evaluate("__ov.world.setPref('hands', false)"); press_at("syr:s1"); pg.wait_for_timeout(500); y = st(); held = pg.evaluate("__ov.hands.held && __ov.hands.held.id")
        ok(f"{tag}: with world.prefs.hands off the syringe is still picked up and no hands are drawn", held == "syr:s1" and not y["shown"]["R"] and not y["shown"]["L"], json.dumps({"held": held, "shown": y["shown"]})); pg.evaluate("__ov.world.setPref('hands', true)")
    ok(f"{tag}: no console errors", not errs, json.dumps(errs[:4])); ctx.close(); b.close()

with sync_playwright() as p:
    run(p, "desktop", 1440, 900, full=True)
    run(p, "phone", 390, 844, dpr=3, mobile=True)
    run(p, "tablet", 820, 1180, dpr=2, mobile=True)
    run(p, "reduced-os", 1280, 800, reduced=True)
    run(p, "reduced-pref", 1280, 800, prefs={"motion": False})
n = sum(1 for r in R if r["pass"]); print(f"\n{n} of {len(R)} hands checks pass"); json.dump(R, open(OUT + "/hands-results.json", "w"), indent=1)
sys.exit(0 if n == len(R) else 1)
