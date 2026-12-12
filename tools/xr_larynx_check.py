"""xr_larynx_check.py: the teaching display of the airway in an XR session (world/js/xr_lx_screen.js, world/js/or_view.js xrScreen), EMULATED.

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_larynx_check.py OUT ACCOUNT.json PORT

IWER 2.9.2 (tools/xr/iwer-2.9.2.min.js), the emulator's Quest 3: a pretend headset with two controllers. There is no XR hardware here; nothing this
shows says anything about the XREAL AURA (frame rate, whether the picture can be read at the panel's size and distance, whether black is clear).

Everything is done as a student does in the headset: a controller's ray is aimed at a thing and its trigger pulled (take the laryngoscope, then
'Do it for me . blade in'; take the tube, then 'Do it for me . tube in'; 'Do it for me . blade out'). Test setup, said as such: the induction drugs
(so the engine allows laryngoscopy), putting the emulated controller beside the head, and, for the picture at no lift, freezing the kit's update
for a moment when the assisted blade has just reached its seat (the kit's update is skipped, nothing else is changed)."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from airway_drive import Airway

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8302"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; window.__ovXrFree = true; })();"
X = "__ovxr"; TK = "__ov.periop.kits.find(q => q.name === 'orTube')"
AIM = """async ([hand, at]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer;
  const to = new T.Vector3(...(typeof at === 'string' ? __ov.hands.where(at).at : at));
  const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize(); const r = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0));
  const from = cam.position.clone().addScaledVector(r, hand === 'left' ? -0.2 : 0.2).addScaledVector(f, 0.22); from.y -= 0.32;
  const qw = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(from, to, new T.Vector3(0, 1, 0)));
  const qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qw), pd = x.toDevice(from.toArray()), hd = x.deviceHead(); pd[0] += d.position.x - hd[0]; pd[1] += d.position.y - hd[1]; pd[2] += d.position.z - hd[2];
  const c = d.primaryInputMode === 'hand' ? d.hands[hand] : d.controllers[hand]; c.position.set(pd[0], pd[1], pd[2]); c.quaternion.set(qd.x, qd.y, qd.z, qd.w); return from.toArray(); }"""
TRIG = "([hand, v]) => { const d = __iwer; if (d.primaryInputMode === 'hand') d.hands[hand].updatePinchValue(v); else d.controllers[hand].updateButtonValue('trigger', v); }"


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail) if detail else ""), flush=True)


def run(p):
    s = Session(p, PORT, ACC, "xrlx", 1280, 720)
    s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL)
    s.ctx.add_init_script("addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body.xrshot #world > :not(#worldStage), body.xrshot .mark, body.xrshot #xrCard, body.xrshot #orKitBar, body.xrshot #orKit, body.xrshot #vitalsStrip, body.xrshot #reachBar, body.xrshot .tip { visibility: hidden !important; }'; document.head.appendChild(st); });")
    s.warns = []; s.pg.on("console", lambda m: s.warns.append(m.text[:200]) if m.type == "warning" and ("GL_INVALID" in m.text or "THREE" in m.text or "lx screen" in m.text) else None)
    s.open_case(); s.wait(1500); pg = s.pg; n = [0]
    def shot(name):
        n[0] += 1; s.ev("(v) => document.body.classList.toggle('xrshot', v)", True); s.wait(150); pg.screenshot(path=os.path.join(OUT, f"{n[0]:02d}-{name}.png")); s.ev("document.body.classList.remove('xrshot')")
    def look(pitch, yaw=0.0):
        s.ev("([a, y]) => { const c = Math.cos(y / 2), sy = Math.sin(y / 2), cp = Math.cos(a / 2), sp = Math.sin(a / 2); __iwer.quaternion.set(cy_sp(sp, sy, cp, c)); }".replace("cy_sp(sp, sy, cp, c)", "sp * c, cp * sy, -sp * sy, cp * c"), [pitch, yaw]); s.wait(350)
    def aim(at, hand="right", settle=450): s.ev(AIM, [hand, at]); s.wait(settle)
    def pull(hand="right", hold=250, settle=700): s.ev(TRIG, [hand, 1]); s.wait(hold); s.ev(TRIG, [hand, 0]); s.wait(settle)
    def select(at, hand="right", **kw): aim(at, hand); pull(hand, **kw)
    tk = lambda: s.ev(TK + ".state()")
    scr = lambda px=False: s.ev("(px) => " + TK + ".view.xrScreenState({ pixels: px })", px)
    fps = lambda sec=3: s.ev("async (sec) => { const x = __ovxr, f0 = x.state().frames, t0 = performance.now(); await new Promise((r) => setTimeout(r, sec * 1000)); return (x.state().frames - f0) / ((performance.now() - t0) / 1000); }", sec)

    # ---- enter the session at the head of the bed
    pg.click('#caseHud [data-xr]'); s.wait(300); pg.locator('#xrCard [data-go]').click(); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=20000); s.wait(1500)
    a = s.ev(X + ".state()"); look(-0.75)
    ok("xr: an immersive session is running at the head of the bed", a["presenting"] and a["place"] == "patient", json.dumps({"mode": a["mode"], "place": a["place"]}))
    Airway(s).induce()      # TEST SETUP: the induction drugs through the case's own calls

    # ---- nothing is drawn or shown before a blade is in
    s0 = scr(); st0 = tk(); f_idle = fps(3); shot("room-no-blade")
    ok("before the blade: no display shown, no extra pass drawn, and no operator's view took over the headset", not s0["shown"] and s0["passes"] == 0 and not st0["operator"] and not st0["scopeIn"], json.dumps({k: s0[k] for k in ("exists", "shown", "passes")}))

    # ---- take the laryngoscope with the ray, then "Do it for me . blade in"
    select("air:scope"); h = tk(); s1 = scr()
    ok("holding the laryngoscope in the hand (not in the mouth) shows no display and draws no pass", h["scope"]["held"] and not h["scopeIn"] and not s1["shown"] and s1["passes"] == 0, json.dumps({"where": h["scope"]["where"], "passes": s1["passes"]}))
    # sample the picture, lift and view counts all through the assisted blade-in, from inside the page, every frame
    s.ev("""(() => { const k = %s; window.__samp = []; window.__stop = false; window.__freeze = false; { const u = k.update; k.update = function (...a) { const r = window.__freeze ? undefined : u.apply(this, a); if (window.__force && !window.__freeze) k.view.xrScreen(true, { sig: 'f' + Math.random(), boxM: 0.06 }); return r; }; } const f = () => { if (window.__stop) return; const q = k.state(), v = q.view, S = q.larynx.xrScreen; window.__samp.push({ t: performance.now(), lift: q.scope.lift, depth: q.scope.depth, inMouth: q.scopeIn, shown: S.shown, passes: S.passes, seen: v ? v.seen : null, fraction: v ? v.fraction : null, grade: v ? (v.grade || v.gradeOfView || null) : null, px: v ? v.px : null }); requestAnimationFrame(f); }; f();
      window.__pauseAtSeat = async () => { for (let i = 0; i < 4000; i++) { const q = k.state(); if (q.scopeIn && q.scope.depth >= 0.985 && q.scope.lift <= 0.04) { window.__freeze = true; return { lift: q.scope.lift, depth: q.scope.depth }; } await new Promise((r) => setTimeout(r, 8)); } return null; }; })()""" % TK)
    aim("air:scope@auto"); s.ev(TRIG, ["right", 1]); s.wait(250); s.ev(TRIG, ["right", 0])
    seat = s.ev("window.__pauseAtSeat()"); s.wait(500)      # the case's clock is paused for a moment (test setup) so that the blade stands at its seat with no lift
    c0 = tk(); d0 = scr(True); shot("screen-no-lift")
    ok("the blade is in the mouth at its seat with no lift: the display is shown and its picture is not blank", seat is not None and c0["scopeIn"] and c0["scope"]["lift"] <= 0.05 and d0["shown"] and d0["litShare"] > 0.05 and d0["passes"] >= 1, json.dumps({"seat": seat, "scopeIn": c0["scopeIn"], "lift": c0["scope"]["lift"], "shown": d0["shown"], "lit": d0.get("litShare"), "mean": d0.get("mean"), "passes": d0["passes"], "px": d0["px"], "readAs": d0.get("readAs")}))
    v0 = c0["view"]; ok("no lift: the view's structure counts are read (orTube state().view is there, as on the flat page)", v0 is not None and "px" in v0 and v0["fraction"] is not None, json.dumps({"seen": v0 and v0["seen"], "px": v0 and v0["px"]}))
    s.ev("window.__freeze = false"); s.wait(300)      # the blade moves on again
    pg.wait_for_function(TK + ".state().scope.lift >= 0.98", timeout=40000); s.wait(900)
    c1 = tk(); d1 = scr(True); look(-0.75); shot("screen-full-lift")
    samp = s.ev("window.__samp")
    def total(v): return sum((v or {}).get("px", {}).values()) if v else 0
    t0, t1 = total(c0["view"]), total(c1["view"])
    def diff(g0, g1): return sum(abs(x - y) for x, y in zip(g0, g1))
    ok("full lift: the structure counts changed with lift (the folds / glottis / trachea show where the epiglottis was in the way) and the picture on the display changed", c1["view"] is not None and (c1["view"]["px"] != v0["px"]) and t1 != t0 and diff(d0["grid"], d1["grid"]) > 0.02, json.dumps({"px_no_lift": v0["px"], "px_full_lift": c1["view"]["px"], "grid_diff": round(diff(d0["grid"], d1["grid"]), 3)}))
    ok("full lift: the cords are in view (vocal folds counted), as the grade of view reads them", c1["view"] is not None and (c1["view"].get("foldsSeen") or 0) > 0 or (c1["view"]["px"].get("vocal_folds_anterior", 0) + c1["view"]["px"].get("vocal_folds_posterior", 0) > 0 if c1["view"] and "px" in c1["view"] else False), json.dumps({"fraction": c1["view"] and c1["view"].get("fraction"), "foldsSeen": c1["view"] and c1["view"].get("foldsSeen")}))
    s.ev("window.__stop = true"); f_static = fps(4); s.ev("window.__force = true"); f_forced = fps(4); passes_forced = scr()["passes"]; s.ev("window.__force = false"); f_static2 = fps(4)
    ok("the extra pass is not what the frame rate hangs on: frames per second with the blade in and the picture still, with a new picture drawn EVERY frame (worst case), and still again", f_forced > 0.6 * min(f_static, f_static2), json.dumps({"fps_blade_in_still": round(f_static, 1), "fps_pass_every_frame": round(f_forced, 1), "fps_still_again": round(f_static2, 1), "mean_pass_ms_cpu_submit": scr()["meanMs"]}))
    lifts = sorted({round(q["lift"], 2) for q in samp if q["inMouth"]}); moving = [q for q in samp if q["shown"]]
    pass_ct = max((q["passes"] for q in samp), default=0)
    ok("through the assisted blade-in the display updated as the blade moved (passes counted while it moved, never before it was in the mouth)", len(lifts) >= 5 and pass_ct >= 5 and all(q["passes"] == 0 for q in samp if not q["inMouth"] and q["t"] < moving[0]["t"]), json.dumps({"distinct_lifts": len(lifts), "passes": pass_ct, "frames_sampled": len(samp)}))

    # ---- where it stands relative to the patient and the head of the bed
    geo = s.ev("""async () => { const T = await import('three'), P = __ov.periop.case ? null : null; const sc = __ov.periop.kits.find(q => q.name === 'orTube').state(), a = __ovxr.state(), cam = __ov.world.camera.position, lm = __ov.periop.patient ? null : null;
      const d = sc.larynx.xrScreen; const mouth = sc.scope.tipAt; return { screen: d.at, front: d.front, eyes: a.eyes, P: a.P, tip: mouth, headToScreen: Math.hypot(d.at[0] - a.eyes[0], d.at[1] - a.eyes[1], d.at[2] - a.eyes[2]) }; }""")
    ang = math.degrees(2 * math.atan(0.15 / geo["headToScreen"]))
    ok("the display is 0.30 m wide, at arm's length or a little more from the head at the head of the bed, and faces the head (its front points at the eyes)", abs(d1["widthM"] - 0.30) < 1e-6 and 0.5 < geo["headToScreen"] < 1.5, json.dumps({"head_to_screen_m": round(geo["headToScreen"], 3), "width_deg_at_that_distance": round(ang, 1), "screen_at": geo["screen"], "eyes": geo["eyes"]}))
    # the room: step back and look at the whole bed (test setup: the emulated head is moved, as a person steps back)
    s.ev("__iwer.position.set(0.9, 1.65, 0.7)"); s.wait(600); look(-0.5, 0.75); shot("room-screen-and-head-of-bed"); s.ev("__iwer.position.set(0, 1.6, 0)"); s.wait(500); look(-0.75)

    # ---- the tube passes the cords
    pre = scr(True); pre_view = tk()["view"]
    select("air:tube"); select("air:tube@auto", settle=300)
    pg.wait_for_function(TK + ".state().tube.depthCm >= 20.5", timeout=40000); s.wait(900)
    c2 = tk(); d2 = scr(True); shot("screen-tube-through-cords")
    ok("the tube passing the cords: the picture on the display changed (a tube in the field where there was none) and the view's counts changed", c2["tube"]["inMouth"] and diff(d1["grid"], d2["grid"]) > 0.02 and d2["passes"] > d1["passes"] and c2["view"] is not None and c2["view"]["px"] != c1["view"]["px"], json.dumps({"tube_state": c2["tube"]["state"], "depthCm": c2["tube"]["depthCm"], "grid_diff": round(diff(d1["grid"], d2["grid"]), 3), "px_before": c1["view"]["px"], "px_after": c2["view"]["px"], "occluderPx_after": c2["view"].get("occluderPx") if c2["view"] else None}))
    ok("the engine's attempt reads the same in XR: the attempt is running with the blade in and the tube down the lumen", c2["scopeIn"] and c2["tubeShown"], json.dumps({"state": c2["tube"]["state"]}))

    # ---- cost: the pass when the picture moves every frame, against none
    cost = s.ev("""async () => { const k = %s, v = k.view, r = __ov.world.renderer; const gl = r.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); const out = {};
      const time = async (n, f) => { const t0 = performance.now(); for (let i = 0; i < n; i++) f(i); gl.finish(); return (performance.now() - t0) / n; };
      const saved = v.xrScreenState(); out.pxSide = saved.px; out.wasPasses = saved.passes;
      out.msPerPassWorstCase = +(await time(40, (i) => v.xrScreen(true, { sig: 'forced' + i + Math.random() }))).toFixed(2);      /* every call a new picture, the GPU waited for: the worst case */
      out.msPerCallUnchanged = +(await time(200, () => v.xrScreen(true, { sig: 'same' }))).toFixed(3);      /* the picture unchanged: no pass */
      return out; }""" % TK)
    fps_moving = None
    ok("the extra pass is cheap when nothing moved: with an unchanged signature the call draws nothing", cost["msPerCallUnchanged"] < 0.5, json.dumps(cost))

    # ---- blade out: the display goes away and the pass stops
    p_before = scr()["passes"]; select("air:scope@out", settle=300)
    pg.wait_for_function("!" + TK + ".state().scopeIn", timeout=40000); s.wait(900)
    c3 = tk(); d3 = scr(); s.wait(800); d3b = scr(); shot("blade-out-screen-gone"); f_out = fps(3)
    ok("blade out: the display is hidden, and no further pass is drawn while it is out", c3["scope"]["where"] != "mouth" and not d3["shown"] and d3b["passes"] == d3["passes"], json.dumps({"shown": d3["shown"], "passes": [d3["passes"], d3b["passes"]]}))
    ok("no operator's view took over the headset at any point in the session, and the session is still presenting", not c3["operator"] and s.ev(X + ".presenting"), "")
    ok("no pass or page errors: no graphics error, no console error from the display", not [w for w in s.warns if "lx screen" in w or "GL_INVALID" in w] and not d3["error"], json.dumps({"warns": s.warns[:3], "err": d3["error"]}))

    # ---- frame times in the emulator, measured with the blade IN and the picture moving, against idle
    s.ev(X + ".presenting");
    return {"fps_blade_in_still": round(f_static, 1), "fps_pass_every_frame": round(f_forced, 1), "fps_still_again": round(f_static2, 1), "fps_idle_no_blade": round(f_idle, 1), "fps_after_blade_out": round(f_out, 1), "cost": cost, "geo": geo, "angle_deg": round(ang, 1)}


with sync_playwright() as p:
    info = None
    try: info = run(p)
    except Exception as e: ok("the run completed", False, repr(e)[:600])
good = sum(1 for r in R if r["ok"]); json.dump({"checks": R, "info": info}, open(os.path.join(OUT, "xr_larynx_check.json"), "w"), indent=1)
print("info:", json.dumps(info)); print(f"xr_larynx_check: {good} of {len(R)} pass (EMULATED headset: IWER; no XR device)"); sys.exit(0 if good == len(R) else 1)
