"""lx_blade_teeth_check.py: the laryngoscope is drawn BETWEEN the teeth, on a head that has been positioned, with its handle standing as a laryngoscope is held.

   uv run --with playwright --with numpy --with pillow python tools/lx_blade_teeth_check.py OUT ACCOUNT.json PORT [mac|miller]

Owner, 9 Dec 2026: "the blade isn't in the mouth"; "the blade goes in a scooping pattern on a real person and the left arm is lifting up at around a 1 o'clock position".
Measured that day on the build as it was: with the figure's head flat the line from the teeth to the vallecula dropped about 60 degrees into the bed, the handle lay 19 degrees
above the bed, and at full lift the blade was drawn up to 19 mm (Macintosh) and 20 mm (Miller) beyond the lower incisors' edge: through the lower teeth and the chin.

What is asserted (flat page, real drags on the operator's controls; tools/airway_drive.py, tools/lx_grade_drive.py):
  - the head: flat before anything; extended (js/or_tube.js HEADPOSE.SCOPE_DEG) on a pad while the laryngoscope is in the mouth; and that the airway asset went with it;
  - the blade against the teeth, read from the DRAWN blade's own triangles cut by the plane of the incisors' edges (js/or_tube_probe.js bladeTeeth: no code shared with
    the solver in js/or_tube.js scopeGeom, which works from an outline of the blade): at three depths on the way in and at no, half and full lift at the seat, no part of the
    blade is beyond either row of incisors; at the seat it is at least 1 mm from the lower incisors and leaves at least 8 mm under the upper incisors to look through;
  - the scoop: the handle rises as the blade goes in (the angle of the handle above the bed is greater at the seat than when the tip is a third of the way in);
  - the handle at the seat stands between 35 and 65 degrees above the bed, toward the patient's feet (the owner's "around 1 o'clock" is 60);
  - the lift carries the head: of the hand's travel along the handle only js/or_tube.js TEETH.LIFT_IN_HEAD_M (per blade) moves the blade in the head, the rest raises the head with it.

EMULATED, flat screen. Every number asserted is an ENGINEERING ASSUMPTION of this build's drawing (js/or_tube.js HEADPOSE, TEETH) and NEEDS FACULTY REVIEW; nothing here is a
statement about patients. Not seen on a headset. TEST SETUP: the induction drugs through the case's own calls."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from airway_drive import Airway
import lx_grade_drive as G

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8281"; ONLY = sys.argv[4] if len(sys.argv) > 4 else ""; os.makedirs(OUT, exist_ok=True); R = []
KP = "__ov.periop.kits.find(q => q.name === 'orTube').probe"
HEAD = "(() => { const t = " + KP + ".figure().headTilt; return t ? { ok: t.ok, deg: +t.deg.toFixed(2), padMm: +(t.padM * 1000).toFixed(1), shiftMm: +(Math.hypot(t.shift.x, t.shift.y, t.shift.z) * 1000).toFixed(2) } : null; })()"
SEEN = """(() => { const pr = """ + KP + """, P = pr.figure(), W = __ov.world, sc = W.scene, r = W.renderer, out = {}; const rd = (o) => ({ last: o.last, angleDeg: o.cos == null ? null : +(Math.acos(Math.max(-1, Math.min(1, o.cos))) * 180 / Math.PI).toFixed(1) });
  r.render(sc, W.camera); out.own = rd(pr.portalSeen()); const cam = W.camera.clone(), c = P.lm.mouth.clone(), V3 = c.constructor;
  for (const [k, d] of [['side', [-0.30, 0.08, 0.02]], ['feet', [0, 0.25, 0.30]]]) { cam.position.copy(P.root.localToWorld(c.clone().add(new V3(...d)))); cam.lookAt(P.root.localToWorld(c.clone())); cam.updateMatrixWorld(true); r.render(sc, cam); out[k] = rd(pr.portalSeen()); }
  r.render(sc, W.camera); return out; })()"""
POSE = "import('/world/js/or_tube.js').then((m) => ({ head: m.HEADPOSE, teeth: m.TEETH }))"


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:400] if detail else ""), flush=True)

def elev(sg):
    """The handle's angle above the bed (degrees) and whether it leans toward the feet, from the side view's own numbers (asset frame: the handle's axis, the room's up, the way to the feet)."""
    h = sg["h"]; up = sg["up"]; ft = sg["feet"]; nu = math.hypot(*up); nf = math.hypot(*ft); a = (h[0] * up[0] + h[1] * up[1]) / nu; f = (h[0] * ft[0] + h[1] * ft[1]) / nf
    return math.degrees(math.asin(max(-1, min(1, a)))), f > 0

def run(p, kind):
    T = kind; s = Session(p, PORT, ACC, "lxteeth-" + kind, 1280, 800, dpr=1, mobile=False); s.open_case(); s.wait(2000); a = Airway(s, step_ms=16); C = s.ev(POSE); rows = []
    h0 = s.ev(HEAD); ok(f"{T}: before anything is done the figure's head is as it was made (no turn, no pad)", h0 and h0["ok"] and h0["deg"] == 0 and h0["padMm"] == 0, h0)
    a.induce(); a.take(G.BL[kind]); a.to_mouth("scope"); s.wait(1500); q = a.tk(); seat = q["scope"]["seatM"]
    def at(tag):
        sg = s.ev(KP + ".sagittal()"); t = s.ev(KP + ".bladeTeeth()"); e, feet = elev(sg); r = {"tag": tag, "depth": round(sg["s"] / seat, 3), "lift": round(sg["lift"], 3), "jaw": round(sg["jaw"], 3), "fwdMm": a.tk().get("jawFwdMm"), "handleDeg": round(e, 1), "towardFeet": feet, "teeth": t, "head": s.ev(HEAD)}; rows.append(r); print("    ", tag, json.dumps(r)[:330], flush=True); return r
    h1 = s.ev(HEAD); ok(f"{T}: with the laryngoscope in the mouth the head is extended {C['head']['SCOPE_DEG']} degrees on a {C['head']['PAD_M'] * 1000:.0f} mm pad", h1 and abs(h1["deg"] - C["head"]["SCOPE_DEG"]) < 0.2 and abs(h1["padMm"] - C["head"]["PAD_M"] * 1000) < 0.5, h1)
    clear = lambda r: r["teeth"] is None or r["teeth"]["n"] == 0 or (r["teeth"]["aboveUpper_mm"] == 0 and r["teeth"]["belowLower_mm"] == 0)
    way = []
    for f in (0.33, 0.66):
        G.depth_to(a, seat * f); way.append(at(f"{f:.2f} of the way in, not carried across"))
    a.blade(across_m=0.02, until=lambda q: q["scope"]["x"] >= -0.0005); G.depth_to(a, seat); lifts = [at("at the seat, no lift")]
    for lf in (0.5, 1.0):
        G.lift_to(a, lf); lifts.append(at(f"at the seat, lift {lf}"))
    ok(f"{T}: on the way in ({', '.join(str(r['depth']) for r in way)} of the way) no part of the drawn blade is beyond either row of incisors", all(clear(r) for r in way), [r["teeth"] for r in way])
    ok(f"{T}: at the seat with no, half and full lift no part of the drawn blade is beyond either row of incisors (it was 19 to 20 mm beyond the lower incisors at full lift)", all(r["teeth"] and r["teeth"]["n"] > 0 and clear(r) for r in lifts), [r["teeth"] for r in lifts])
    ok(f"{T}: at the seat the blade is at least 1 mm from the lower incisors and at least 3 mm from the upper incisors at every lift, and at full lift leaves at least 8 mm under the upper incisors to look through ({[r['teeth'] and r['teeth']['clearUpper_mm'] for r in lifts]} mm)", all(r["teeth"] and r["teeth"]["clearLower_mm"] >= 1 and r["teeth"]["clearUpper_mm"] >= 3 for r in lifts) and lifts[-1]["teeth"]["clearUpper_mm"] >= 8, [r["teeth"] for r in lifts])
    # 10 Dec 2026 (owner: "the patient's face and neck looks abnormal"): the figure's jaw morph was being run to 1.5 and 1.9 times its range to make room. It is now held to what the figure can show, and the room comes from the jaw carried forward by the lift.
    ok(f"{T}: the figure's jaw morph is never run past {C['teeth']['JAW_LIFT']} of its range ({[r['jaw'] for r in way + lifts]}; it was run to 1.5 seated and 1.9 lifted), and the opening between the incisors stays under 36 mm ({[r['teeth'] and r['teeth']['opening_mm'] for r in lifts]})", all(r["jaw"] <= C["teeth"]["JAW_LIFT"] + 0.01 for r in way + lifts) and all(r["teeth"]["opening_mm"] < 36 for r in lifts), [r["jaw"] for r in way + lifts])
    ok(f"{T}: the lift carries the lower jaw forward: {lifts[0]['fwdMm']} mm with no lift, {lifts[-1]['fwdMm']} mm at full lift (js/or_tube.js TEETH.JAW_FWD_M = {C['teeth']['JAW_FWD_M'] * 1000:.0f} mm)", lifts[0]["fwdMm"] is not None and abs(lifts[0]["fwdMm"]) < 0.2 and abs(lifts[-1]["fwdMm"] - C["teeth"]["JAW_FWD_M"] * 1000) < 0.6, [r["fwdMm"] for r in lifts])
    seen = s.ev(SEEN); ok(f"{T}: the window into the throat is drawn for a camera in front of the mouth and NOT for one at the patient's side (it stood up out of the mouth as a dark red disc): from the page's own eye {seen['own']}, from 30 cm to the patient's right {seen['side']}, from above the chest {seen['feet']}", seen["own"]["last"] is True and seen["side"]["last"] is False and seen["feet"]["last"] is False, seen)
    ok(f"{T}: the lift opens the gap under the upper incisors (from {lifts[0]['teeth']['clearUpper_mm']} to {lifts[-1]['teeth']['clearUpper_mm']} mm) and the jaw with it ({lifts[0]['teeth']['opening_mm']} to {lifts[-1]['teeth']['opening_mm']} mm between the incisors)", lifts[-1]["teeth"]["clearUpper_mm"] > lifts[0]["teeth"]["clearUpper_mm"] + 3 and lifts[-1]["teeth"]["opening_mm"] > lifts[0]["teeth"]["opening_mm"] + 3)
    ok(f"{T}: the scoop: the handle rises as the blade goes in ({way[0]['handleDeg']} degrees above the bed a third of the way in, {lifts[0]['handleDeg']} at the seat)", lifts[0]["handleDeg"] > way[0]["handleDeg"] + 3, [r["handleDeg"] for r in way + lifts])
    ok(f"{T}: at the seat the handle stands between 35 and 65 degrees above the bed, toward the feet, at every lift ({[r['handleDeg'] for r in lifts]}; with the head flat it lay at 19, the Miller at 27)", all(35 <= r["handleDeg"] <= 65 and r["towardFeet"] for r in lifts), [r["handleDeg"] for r in lifts])
    travel = 30.0; kmm = C["teeth"]["LIFT_IN_HEAD_M"][kind] * 1000; inhead = kmm * (1 - math.exp(-travel / kmm)); sh = lifts[-1]["head"]["shiftMm"]
    ok(f"{T}: at full lift the head is carried {sh} mm along the handle with the blade (the hand's 30 mm less the {inhead:.1f} mm the blade moves in the head), and not at all with no lift", abs(sh - (travel - inhead)) < 1.0 and lifts[0]["head"]["shiftMm"] < 0.2, [r["head"] for r in lifts])
    ok(f"{T}: no page error", not s.errs, s.errs[:3]); s.b.close()
    return {"blade": kind, "rows": rows, "constants": C}

with sync_playwright() as p:
    found = [run(p, k) for k in ("mac", "miller") if not ONLY or k == ONLY]
n = sum(1 for r in R if r["ok"]); print(f"\n{n} of {len(R)} assertions pass"); json.dump({"results": R, "found": found}, open(os.path.join(OUT, "lx_blade_teeth_check.json"), "w"), indent=1); sys.exit(0 if n == len(R) else 1)
