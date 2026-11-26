"""hands_check.py: the learner's own arms on one task (draw up, label, push at the IV port), through the real UI.
     uv run --with playwright python3 tools/hands_check.py OUT_DIR tools/test-account.example.json [PORT] [only-tag ...]
   Needs the dev server:  python3 tools/dev_server.py PORT

Every size is a Chrome window on this computer; the phone and tablet sizes are EMULATED (viewport, pixel ratio, touch), not
real devices. Test setup is said in tools/hands_drive.py (throwaway account, the app's direct route to a running case, the
stand beside the right arm set with world.standLook).

What it measures, at each stage (draw, label, in hand, at the port, pushing) and each size:
  - contact: the distance from the SKINNED glove vertices to the nearest triangle of the real syringe, vial and valve meshes
    (mm; negative = the glove is inside the part). Named contacts must be within CONTACT_MM of the surface and nothing may be
    inside by more than INSIDE_MM.
  - joints: wrist flexion / extension, radial / ulnar deviation, forearm pronation / supination, elbow flexion, against the
    hard limits handshow.js states (LIMIT), and that each wrist is within the arm's reach of its shoulder.
  - framing: the boxes on the screen of each hand (wrist to fingertips), the syringe and the vial, against the window the
    hands are meant to stay in (the open picture less safe-area insets less controls), and that no control is under a hand.
  - the arm: the elbow and the upper arm exist (two-bone solve), and the cut end of the upper arm is out of the picture.
  - reduced motion (OS setting, and the world preference): no travel, no crossfade.
  - the dose: record and engine agree after a push (tools/syringe_truth_check.py reads every step).
What it does not check: whether the grip looks right to a clinician (the owner's review), frame rate, a real device.
Exit code: non-zero when any line fails."""
import sys, json, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session, SHOW, KIT, DEVICES, results
OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8291"; ONLY = sys.argv[4:]; R = []; os.makedirs(OUT, exist_ok=True)
CONTACT_MM = 1.0      # a named contact must be within this of the surface
INSIDE_MM = 0.05      # and nothing of the glove may be inside a part by more than this (mesh compression steps are about 0.05 mm)
def ok(name, cond, detail=""):
    R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:900]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:560] if detail else ""), flush=True)
# is any control under a hand's box, and is each control still what a tap at its middle reaches?
UNDER = """(boxes) => { const area = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), out = { under: {}, blocked: [] };
  const els = [['.mark', document.querySelector('.mark')], ['#stick', document.getElementById('stick')], ['#lookstick', document.getElementById('lookstick')], ['#padAct', document.getElementById('padAct')], ['.hheld', document.querySelector('.hheld:not([hidden])')], ['#caseHud', document.getElementById('caseHud')]];
  for (const [name, e] of els) { if (!e || e.hidden || getComputedStyle(e).display === 'none') continue; const r = e.getBoundingClientRect(); if (r.width <= 0) continue; const rb = [r.left, r.top, r.right, r.bottom]; let a = 0; for (const b of boxes) if (b) a += area(b, rb); if (a > 0) out.under[name] = Math.round(a);
    const top = document.elementFromPoint((r.left + r.right) / 2, Math.min(innerHeight - 2, (r.top + r.bottom) / 2)); if (top && !(top === e || e.contains(top) || top.closest('#caseHud, .hheld, .mark'))) out.blocked.push(name); } return out; }"""

def inside(box, rect, tol=1): return box is not None and box[0] >= rect[0] - tol and box[1] >= rect[1] - tol and box[2] <= rect[2] + tol and box[3] <= rect[3] + tol
def limits_ok(arm, L):
    if arm is None: return True
    return arm["reach"] and -L["flex"] - 0.5 <= arm["ext"] <= L["ext"] + 0.5 and -L["ulnar"] - 0.5 <= arm["dev"] <= L["radial"] + 0.5 and -L["sup"] - 0.5 <= arm["pron"] <= L["pron"] + 0.5 and arm["elbow"] <= L["elbow"] + 0.5
def right_contacts(g): return all(g.get(k) is not None and -INSIDE_MM <= g[k] <= CONTACT_MM for k in ("indexToFlange", "indexToBarrel", "middleToFlange", "middleToBarrel", "thumbToPress")) and g.get("rightLeastToBarrel", -9) >= -INSIDE_MM and g.get("rightLeastToPlunger", -9) >= -INSIDE_MM
def left_contacts(g, key, parts): return key in g and all(g[key].get(k) is not None and -INSIDE_MM <= g[key][k] <= CONTACT_MM for k in parts) and g[key]["least"] >= -INSIDE_MM

def stage_checks(s, tag, name, m, st, left=None, need_fit=True):
    """The lines every stage shares: contacts, joints, framing, controls, the arm leaving the picture."""
    g = m["gapsMm"]; L = st["limits"]; arms = m["arm"]; W = m["window"]["rect"]; bx = m["boxes"]
    ok(f"{tag}: {name}: right hand on the real syringe mesh: index and middle on the flange's front and on the barrel, thumb on the press, each within {CONTACT_MM} mm and nothing inside it", right_contacts(g), json.dumps({k: v for k, v in g.items() if not isinstance(v, dict)}))
    if left: ok(f"{tag}: {name}: left hand on the real {left[2]} mesh: {', '.join(left[1])} within {CONTACT_MM} mm and nothing inside it", left_contacts(g, left[0], left[1]), json.dumps(g.get(left[0])))
    ok(f"{tag}: {name}: wrists, forearms and elbows inside the stated limits, and each wrist within reach of its shoulder", limits_ok(arms["R"], L) and limits_ok(arms["L"], L) and arms["R"] is not None, json.dumps({"R": arms["R"], "L": arms["L"], "limits": L}))
    hands = [bx[k]["hand"] for k in ("L", "R") if bx.get(k)]; things = [bx[k] for k in ("syringe", "vial") if bx.get(k)]
    fits = all(inside(b, W) for b in hands + things)
    ok(f"{tag}: {name}: both hands (wrist to fingertips) and the instrument are inside the window (open picture less safe-area insets less controls)" + ("" if need_fit else " [reported: here the learner chooses where to look]"), fits or not need_fit,
       json.dumps({"window": W, "open picture": m["window"]["open"], "view": m["window"]["view"], "hands": hands, "things": things, "fov": m["fov"], "plan": m.get("fit"), "inside": fits}))
    u = s.ev(UNDER, hands + things)
    ok(f"{tag}: {name}: no control lies under a hand or the instrument, and every control is still what a tap at its middle reaches", not u["under"] and not u["blocked"], json.dumps({"controls under the hands (px2)": u["under"], "blocked": u["blocked"], "controls kept clear": [o["sel"] for o in m["window"]["obstacles"]]}))
    arm_ok = all((not bx[k]["shoulderEndInPicture"]) and bx[k]["nearMm"] > m["cameraNearMm"] for k in ("L", "R") if bx.get(k))
    ok(f"{tag}: {name}: each arm runs out of the picture (the cut end under the sleeve is never in it) and nothing is nearer than the camera's near plane", arm_ok, json.dumps({k: {q: bx[k][q] for q in ("elbow", "elbowInPicture", "shoulderEndInPicture", "armVertsOutsidePct", "nearMm")} for k in ("L", "R") if bx.get(k)}))

def settle(s, cond="true", timeout=6000):
    s.pg.wait_for_function(f"(() => {{ const t = {SHOW}.state(); return t.settled.R && t.settled.L && ({cond}); }})()", timeout=timeout); s.wait(120)

def run(p, tag, w, h, dpr=1, mobile=False, reduced=False, prefs=None, full=False):
    s = Session(p, PORT, ACC, tag, w, h, dpr, mobile, reduced, prefs); s0 = s.open_case(); room = s.ev("__ov.world.P.room"); shot = lambda n: s.shot(f"{OUT}/{tag}-{n}.jpg")
    ok(f"{tag}: a case is running in the operating room; the arms model is loaded once and its rest pose is the one the poses were solved on", s0 and s0["loaded"] and room == "or" and len(s.glb) == 1 and s0["restQuatError"] < 1e-4, f"room {room}; requests {[u.split('/')[-1] for u in s.glb]}; model {s0 and s0['model']}; rest-pose difference {s0 and s0['restQuatError']}")
    if not s0: s.close(); return
    calm = s0["calm"]; ok(f"{tag}: reduced motion is {'on' if (reduced or (prefs or {}).get('motion') is False) else 'off'} as this run intends", calm == bool(reduced or (prefs or {}).get("motion") is False), f"calm {calm}")
    ok(f"{tag}: nothing of the arms is shown before anything is held", not s0["shown"]["L"] and not s0["shown"]["R"] and s0["stage"] == "none", json.dumps(s0["shown"]))
    if full:
        ok(f"{tag}: cost while shown: 6 draw calls (three materials an arm), under 26,000 triangles, never frustum-culled", s0["calls"] == 6 and s0["tris"] < 26000 and s.ev("(() => { let n = 0; __ov.world.scene.traverse(o => { if (/^arm_[LR]$/.test(o.name)) o.traverse(q => { if (q.isSkinnedMesh && q.frustumCulled) n++; }); }); return n; })()") == 0, json.dumps({"calls": s0["calls"], "tris": s0["tris"]}))
        need = ["push_20ml", "draw_20ml", "push_10ml", "draw_10ml", "push_5ml", "draw_5ml", "push_3ml", "draw_3ml", "vial", "valve", "label_carry", "label_press_20ml", "rest_L", "rest_R"]
        ok(f"{tag}: every pose the task needs is in arms.json", all(n in s0["poses"] for n in need), json.dumps([n for n in need if n not in s0["poses"]]))
    # ---- 1. draw up, at the worktop
    s.worktop(); s.draw("Propofol", 200, "mg"); s.wait(140); a = s.st(); said = s.ev("__ov.periop.case.lastSay")
    if calm: s.wait(350)
    else: s.pg.wait_for_function(SHOW + ".state().phase === 'draw' && " + SHOW + ".state().drawnMl > 6", timeout=9000); settle(s)
    c = s.st(); m = s.ms(); shot("1-drawing-up")
    ok(f"{tag}: drawing up in the Drugs tab shows both arms: right draw_20ml (thumb under the rim of the press), left on the vial, the vial docked on the syringe", "drawn up" in said.lower() and c["stage"] == "draw" and c["pose"] == {"L": "vial", "R": "draw_20ml"} and c["shown"]["L"] and c["shown"]["R"] and c["vial"], json.dumps({"say": said, "stage": c["stage"], "phase": c["phase"], "pose": c["pose"], "vial": c["vial"]}))
    if calm: ok(f"{tag}: reduced motion: the stage is whole at once (0.14 s after the draw both arms are settled) and the plunger is at its drawn volume at once", a["settled"]["R"] and a["settled"]["L"] and a["drawnMl"] == 20, json.dumps({"settled@0.14s": a["settled"], "drawn mL@0.14s": a["drawnMl"]}))
    else:
        d2 = None
        for _ in range(20):
            s.wait(150); d2 = s.st()
            if d2["phase"] != "draw" or d2["drawnMl"] > c["drawnMl"] + 3: break
        ok(f"{tag}: the plunger comes back with the thumb on it: the volume shown rises during the draw (the syringe starts empty)", a["drawnMl"] is not None and a["drawnMl"] < 1 and 6 < c["drawnMl"] < 20 and d2["drawnMl"] > c["drawnMl"], json.dumps({"mL @0.14 s": a["drawnMl"], "mid": c["drawnMl"], "later": d2["drawnMl"]}))
    stage_checks(s, tag, "drawing up", m, c, left=("leftToVial", ("thumb", "index", "middle"), "vial"))
    if not calm:      # the right hand rides back with the plunger: the framing must hold at the end of the stroke too (added 26 Nov 2026)
        s.pg.wait_for_function(SHOW + ".state().drawnMl > 18.5", timeout=9000); z = s.st(); mz = s.ms(); bz = mz["boxes"]; Wz = mz["window"]["rect"]
        hz = [bz[k]["hand"] for k in ("L", "R") if bz.get(k)]; tz = [bz[k] for k in ("syringe", "vial") if bz.get(k)]
        ok(f"{tag}: drawing up, end of the stroke: both hands and the instrument are still inside the window", z["stage"] == "draw" and len(hz) == 2 and all(inside(b, Wz) for b in hz + tz), json.dumps({"drawn mL": z["drawnMl"], "stage": z["stage"], "window": Wz, "hands": hz, "things": tz, "plan": mz.get("fit")}))
    # ---- 2. label
    if calm: s.pg.wait_for_function(SHOW + ".state().phase === 'calmLabel'", timeout=8000); s.wait(200)
    else:
        s.pg.wait_for_function(SHOW + ".state().phase === 'bring' && " + SHOW + ".state().pose.L === 'label_carry'", timeout=14000); s.ev(SHOW + ".freeze(true)"); b1 = s.st(); shot("2a-label-coming"); s.ev(SHOW + ".freeze(false)")      # held still while read: a slow frame (a plan) can otherwise carry a short phase past the reading
        ok(f"{tag}: labeling: the left hand brings the label (label_carry) while the right keeps the syringe with its thumb now behind the press", b1["pose"]["L"] == "label_carry" and b1["pose"]["R"] == "push_20ml" and b1["strip"] and not b1["vial"], json.dumps({"pose": b1["pose"], "strip": b1["strip"], "vial": b1["vial"]}))
        s.pg.wait_for_function(SHOW + ".state().phase === 'press'", timeout=8000); s.ev(SHOW + ".freeze(true)")
    d = s.st(); m = s.ms(); shot("2-labeling"); lab = s.ev(KIT + ".read('s1').labelOn"); s.ev(SHOW + ".freeze(false)")
    ok(f"{tag}: labeling: the left thumb presses the label on the barrel (label_press), and the label is on the syringe", d["stage"] == "label" and d["pose"]["L"] == "label_press" and d["pose"]["R"] == "push_20ml" and lab is True, json.dumps({"stage": d["stage"], "phase": d["phase"], "pose": d["pose"], "label on": lab}))
    stage_checks(s, tag, "labeling", m, d, left=("leftToBarrel", ("thumb", "index"), "syringe"))
    s.wait_gone(); s.wait(500); e = s.st(); k0 = s.kit(); w0 = s.where("syr:s1")
    ok(f"{tag}: then the syringe is on the tray, full and labeled, and the arms have left the picture", e["stage"] == "none" and not e["shown"]["L"] and not e["shown"]["R"] and len(k0["rows"]) == 1 and not k0["rows"][0]["connected"] and abs(w0["at"][1] - 0.915) < 0.03 and abs(k0["rows"][0]["left"] - 20) < 1e-6, json.dumps({"shown": e["shown"], "syringe at": w0["at"], "left mL": k0["rows"][0]["left"], "fov bias": e["fovBias"]}))
    # ---- 3. pick up
    if s.face("syr:s1"): ok(f"{tag}: (reported) at the Machine stand the tray is outside the open picture at this size; the check turns to face it", True, json.dumps([s.where("syr:s1")[k] for k in ("x", "y")]))
    s.press_at("syr:s1"); settle(s); f = s.st(); m = s.ms(); shot("3-in-hand"); held = s.ev("__ov.hands.held && __ov.hands.held.id")
    ok(f"{tag}: picked up: the right arm alone holds it (push_20ml)", held == "syr:s1" and f["stage"] == "hold" and f["pose"] == {"L": None, "R": "push_20ml"} and f["shown"]["R"] and not f["shown"]["L"], json.dumps({"held": held, "pose": f["pose"]}))
    stage_checks(s, tag, "in hand", m, f)
    # ---- 4. to the arm, connect
    s.to_arm(); s.press_at("ivport"); s.wait(500); settle(s, "t.stage === 'port'", 8000); k1 = s.kit(); h1 = s.st(); m1 = s.ms(); shot("4-at-the-port")
    ok(f"{tag}: connected to the IV port: the left hand has the valve up off the arm on its line, the right holds the syringe on it", k1["onPort"] == "s1" and k1["valveLifted"] and h1["stage"] == "port" and h1["pose"] == {"L": "valve", "R": "push_20ml"} and h1["engaged"], json.dumps({"kit": {k: k1[k] for k in ("onPort", "valveLifted")}, "pose": h1["pose"]}))
    stage_checks(s, tag, "at the port", m1, h1, left=("leftToValve", ("thumb", "index"), "valve"), need_fit=True)
    # ---- 5. push: a real press on the plunger, 3 s
    q = s.where("push:s1"); r0 = s.rec("s1"); s.hold_down(q); s.wait(200); hov = s.ev("__ov.hands.hover && __ov.hands.hover.id"); s.wait(1300); h2 = s.st(); s.wait(1500); h3 = s.st(); m3 = s.ms(); k3 = s.kit(); shot("5-pushing"); s.hold_up(); s.wait(700); r1 = s.rec("s1"); h4 = s.st(); m4 = s.ms(); k4 = s.kit()      # phone and tablet: a touch press-and-hold, no hover before it (26 Nov)
    ok(f"{tag}: pressing the plunger keeps the syringe on the port and gives drug: the syringe, the case's record and the engine's log agree", hov == "push:s1" and k4["onPort"] == "s1" and 8 <= r1["givenMg"] <= 22 and r1["pushes"] >= 3 and abs(r1["recordMg"] - r1["givenMg"]) < 1e-6 and abs(r1["engineMg"] - r1["givenMg"]) < 1e-6 and r0["givenMg"] == 0 and "pushed" in r1["say"], json.dumps({k: r1[k] for k in ("givenMg", "pushes", "recordMg", "engineMg", "say")}))
    ml = 20 - k4["rows"][0]["left"]; travel = 3.4792 * ml; moved = h1["thumbAtMm"] - h4["thumbAtMm"]
    ok(f"{tag}: after the press the thumb has moved as far as the plunger did (3.479 mm per mL on the 20 mL syringe)", h3["stage"] == "push" and abs(moved - travel) < 0.05 and travel > 2, json.dumps({"mL given": round(ml, 3), "plunger travel mm": round(travel, 3), "thumb moved mm": round(moved, 3)}))
    if calm: ok(f"{tag}: reduced motion: the arm is still while the plunger is pressed (the thumb is set again when the press ends)", h2["thumbAtMm"] == h3["thumbAtMm"] == h1["thumbAtMm"] and h4["thumbAtMm"] < h3["thumbAtMm"] and k3["rows"][0]["left"] < 19.5, json.dumps({"thumb mm before / 1.5 s / 3 s / after": [h1["thumbAtMm"], h2["thumbAtMm"], h3["thumbAtMm"], h4["thumbAtMm"]]}))
    else:
        ok(f"{tag}: the thumb travels with the plunger during the press", h1["thumbAtMm"] > h2["thumbAtMm"] > h3["thumbAtMm"], json.dumps({"thumb mm before / 1.5 s / 3 s": [h1["thumbAtMm"], h2["thumbAtMm"], h3["thumbAtMm"]]}))
        stage_checks(s, tag, "pushing (during the press)", m3, h3, left=("leftToValve", ("thumb", "index"), "valve"))
    stage_checks(s, tag, "after the push", m4, h4, left=("leftToValve", ("thumb", "index"), "valve"))
    # ---- 6. look away: the arms leave and the valve goes back on the arm
    s.ev("(() => { const w = __ov.world, P = w.P; w.standLook(P.x, P.z, [P.x - 3, 1.5, P.z - 0.2]); })()"); s.wait(1800); z = s.st(); kz = s.kit()
    ok(f"{tag}: looking away from the port, the arms leave the picture and the valve lies back on the arm with the syringe on it", z["stage"] == "none" and not z["shown"]["L"] and not z["shown"]["R"] and not kz["valveLifted"] and kz["onPort"] == "s1", json.dumps({"shown": z["shown"], "valve lifted": kz["valveLifted"], "on port": kz["onPort"]}))
    s.wait(4600); z2 = s.st(); base_fov = s.ev("__ov.world.prefs.fov")
    ok(f"{tag}: any widening of the field of view for the task is given back within 5 s of the arms leaving (it was {max(h1['fovBias'], c['fovBias'])} degrees at most here)", z2["fovBias"] == 0 and abs(z2["fov"] - base_fov) < 0.6, json.dumps({"fov bias while drawing / at the port / after": [c["fovBias"], h1["fovBias"], z2["fovBias"]], "fov now": z2["fov"], "preference": base_fov}))
    if full:
        s.to_arm(); s.wait(600); s.ev("__ov.world.setPref('hands', false)"); s.wait(700); y = s.st(); ok(f"{tag}: with world.prefs.hands off no arms are drawn at the port and the syringe stays connected", not y["shown"]["R"] and not y["shown"]["L"] and s.kit()["onPort"] == "s1", json.dumps(y["shown"])); s.ev("__ov.world.setPref('hands', true)")
    ok(f"{tag}: no console errors", not s.errs, json.dumps(s.errs[:4])); s.close()

RUNS = [("desktop", dict(full=True)), ("tablet-landscape", {}), ("tablet-portrait", {}), ("phone-landscape", {}), ("phone-portrait", {})]
with sync_playwright() as p:
    for tag, kw in RUNS:
        if ONLY and tag not in ONLY: continue
        w, h, dpr, mob = DEVICES[tag]; run(p, tag, w, h, dpr, mob, **kw)
    if not ONLY or "reduced-os" in ONLY: run(p, "reduced-os", 1280, 800, reduced=True)
    if not ONLY or "reduced-pref" in ONLY: run(p, "reduced-pref", 1280, 800, prefs={"motion": False})
sys.exit(0 if results(R, OUT + "/hands-results.json", "hands checks") else 1)
