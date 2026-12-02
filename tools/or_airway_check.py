"""or_airway_check.py: the airway by hand in the operating room (js/or_airway.js, js/or_tube.js, js/or_manip.js), on an EMULATED phone.

   uv run --with playwright python tools/or_airway_check.py OUT ACCOUNT.json PORT

Owner, 1 Dec 2026: "I couldn't manually grab the face mask", "Nor could I see an animation to bag mask", "I couldn't grab a
stylet and intubate", "There should only be one bag. and then inspiratory and expiratory limb that hooks up to a mask and then
you take it off after intubation to hook to the ETT. I should be able to inflate the cuff as well on the ETT." And of the first
build of the laryngoscope and tube (tap a ring, it jumps into place): "I should have this build where I can move the blade and
move the ETT not just press a button and it does it for me. This should be like VR games are but a website and be made to work
on the X real glasses."

The mask, the bag, the stylet, the syringe and the circuit are taps and holds on the picture. THE LARYNGOSCOPE AND THE TUBE ARE
DRAGGED with real touch events (touchStart, touchMove, touchEnd through tools/airway_drive.py): the blade's tip to the lips, in
past the teeth, the handle for lift; the tube's tip to the mouth and in until its cuff is past the glottis point. The state is
read after every step of every drag and the values in between are asserted, not only where things end. Nothing calls the case's
airway actions: they must come from the movement. A third run feeds made-up tracked-hand poses (what a WebXR hand or controller
will send) through the same interface, and drags once with a mouse.

What is test setup is said where it happens (the induction drugs are given through the case's own calls, so that the engine
allows laryngoscopy; the clock is set to 8x while the engine's own attempt runs). Emulation only: a Chrome window at a phone's
size with touch. Not a real device, not a headset.

What it does not check: anything clinical. The paths, the glottis point and every distance are engineering assumptions that
wait for faculty; depth and lift are recorded and not scored."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from airway_drive import Airway, limbs_under

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8291"; os.makedirs(OUT, exist_ok=True); R = []
AK = "__ov.periop.kits.find(q => q.name === 'orAirway')"; TK = "__ov.periop.kits.find(q => q.name === 'orTube')"
SN = "(() => { const C = __ov.periop.case, s = C.runner.snapshot(); return { dev: s.airwayDevice, prog: !!s.intubationInProgress, mode: s.ventMode, maskOn: !!C.maskOn, done: Object.keys(C.done), notes: { blade: (C.done.blade || {}).note || '', tube: (C.done.tube || {}).note || '' }, squeezes: C.orKit ? C.orKit.squeezes : 0, said: C.lastSay, x: __ov.world.P.x, z: __ov.world.P.z } })()"
DEVICES = {"landscape-871x553": (871, 553, 3), "portrait-390x844": (390, 844, 3)}
NO_VIEW = "Without a view the tube's path is not simulated in this build."


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail) if detail else ""), flush=True)
def rising(v, eps=1e-6): return all(b >= a - eps for a, b in zip(v, v[1:]))
def falling(v, eps=1e-6): return all(b <= a + eps for a, b in zip(v, v[1:]))
def distinct(v, nd=3): return len(set(round(x, nd) for x in v))
def biggest_step(v): return max([abs(b - a) for a, b in zip(v, v[1:])] or [0])
def few(v, n=7, nd=3): return [round(x, nd) for x in (v if len(v) <= n else [v[int(i * (len(v) - 1) / (n - 1))] for i in range(n)])]
def dist(a, b): return math.dist(a, b)

def run(p, tag, w, h, dpr):
    s = Session(p, PORT, ACC, tag, w, h, dpr=dpr, mobile=True); s.open_case(); s.wait(2000); pg = s.pg; cdp = s.ctx.new_cdp_session(pg); n = [0]; a = Airway(s)
    def shot(name): n[0] += 1; pg.screenshot(path=os.path.join(OUT, f"{tag}-{n[0]:02d}-{name}.png"))
    sn = lambda: s.ev(SN); ak = lambda: s.ev(AK + ".state()"); tk = lambda: s.ev(TK + ".state()"); held = lambda: s.ev("__ov.hands.held && __ov.hands.held.id")
    def back(): s.ev("(() => { const b = document.querySelector('.hheld [data-back]'); if (b) b.click(); })()"); s.wait(500)
    via = []
    def take(i):
        """Pick a thing up as a student would: a tap on it where it is in the open picture, otherwise its button in the 'In reach' row."""
        q = s.where(i); ins = s.ev("__ov.world.insets"); inside = q and q["front"] and 14 < q["x"] - ins["l"] and q["x"] < s.w - ins["r"] - 14 and 14 < q["y"] - ins["t"] and q["y"] < s.h - ins["b"] - 14
        if inside: e = s.ev("([x, y]) => { const e = document.elementFromPoint(x, y); return e && e.tagName; }", [q["x"], q["y"]]); inside = e == "CANVAS"
        if inside: via.append((i, "picture")); s.press_at(i); return
        s.wait(350); b = pg.locator(f'#reachBar button[data-id="{i}"]')
        if b.count() and b.is_visible(): b.scroll_into_view_if_needed(); via.append((i, "in-reach row")); bb = b.bounding_box(); via.append((i, f"button {round(bb['width'])}x{round(bb['height'])}")); b.tap(); s.wait(600)
        else: via.append((i, "NOT OFFERED"))
    def inside(i):
        q = s.where(i); ins = s.ev("__ov.world.insets"); ok_ = q and q.get("front") and 14 < q["x"] - ins["l"] and q["x"] < s.w - ins["r"] - 14 and 14 < q["y"] - ins["t"] and q["y"] < s.h - ins["b"] - 14
        return bool(ok_) and s.ev("([x, y]) => { const e = document.elementFromPoint(x, y); return e && e.tagName; }", [q["x"], q["y"]]) == "CANVAS"
    def use(i):
        """Put, press: a tap on it in the open picture, otherwise its button in the row."""
        if inside(i): via.append((i, "picture")); s.press_at(i); return
        s.wait(350); b = pg.locator(f'#reachBar button[data-id="{i}"]')
        if b.count() and b.is_visible(): b.scroll_into_view_if_needed(); bb = b.bounding_box(); via.append((i, "row")); via.append((i, f"button {round(bb['width'])}x{round(bb['height'])}")); b.tap(); s.wait(600)
        else: via.append((i, "NOT OFFERED"))
    def hold(i, ms):
        if inside(i): via.append((i, "picture")); q = s.where(i); x, y = q["x"], q["y"]
        else:
            s.wait(350); b = pg.locator(f'#reachBar button[data-id="{i}"]')
            if not (b.count() and b.is_visible()): via.append((i, "NOT OFFERED")); return (ak(), tk())
            b.scroll_into_view_if_needed(); bb = b.bounding_box(); via.append((i, "row")); via.append((i, f"button {round(bb['width'])}x{round(bb['height'])}")); x, y = bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]}); s.wait(ms); mid = (ak(), tk()); shot("hold-" + i.replace(":", "-")); cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); s.wait(500); return mid
    p0 = sn(); t0 = tk(); a0 = ak(); shot("start")
    ok(f"{tag}: there is one reservoir bag, on the machine, and the workstation model's own bag is not drawn", t0["bags"] == 1 and a0["bagOnMachine"] and a0["stockHidden"], json.dumps({"bags": t0["bags"], "onMachine": a0["bagOnMachine"]}))
    ok(f"{tag}: the circuit is an inspiratory and an expiratory limb to a Y-piece, and it starts on the mask", t0["limbs"] == [True, True] and t0["circuitAt"] == "mask", json.dumps({"limbs": t0["limbs"], "at": t0["circuitAt"]}))
    lu = limbs_under(s); tb = t0["geometry"]["table"]
    ok(f"{tag}: at rest the circuit's two limbs are not under or inside the patient, the bedding or the table (rays cast down through {lu['samples']} points along the limbs' center lines)", lu["samples"] > 150 and lu["under"] == 0 and tb and tb["crownToEnd"] is not None, json.dumps({"under": lu["under"], "worst_m": lu["worst_m"], "what": lu["what"], "limbs": lu["limbs"], "table_measured": tb}))
    # ---- the mask
    take("air:mask"); h1 = held(); ring = s.where("air:mask@face")
    ok(f"{tag}: a tap on the face mask picks it up, and its place on the face is ringed", h1 == "air:mask" and ring and ring["front"] and ring["usable"], json.dumps({"held": h1, "ring": [round(ring["x"]), round(ring["y"])] if ring else None}))
    use("air:mask@face"); s.wait(700); p1 = sn(); a1 = ak(); shot("mask-on")
    ok(f"{tag}: a tap on the ring puts the mask on the face: the case has the mask on through the circuit, and the engine's airway is the mask", a1["onFace"] and p1["maskOn"] and p1["dev"] == "mask" and held() is None, json.dumps({"onFace": a1["onFace"], "maskOn": p1["maskOn"], "dev": p1["dev"], "said": p1["said"][:80]}))
    lu = limbs_under(s)
    ok(f"{tag}: with the mask on the face the limbs are not under or inside the patient, the bedding or the table", lu["under"] == 0, json.dumps({"under": lu["under"], "worst_m": lu["worst_m"], "what": lu["what"]}))
    ok(f"{tag}: with the mask on at the head of the bed the one bag is in your hand, in the picture", a1["bagInHand"] and tk()["bags"] == 1 and (s.where("air:bag") or {}).get("front"), json.dumps({"inHand": a1["bagInHand"], "bags": tk()["bags"]}))
    mid = hold("air:bag", 900)[0]; p2 = sn(); s.wait(1200); a2 = ak()
    ok(f"{tag}: pressing and holding the bag squeezes it (the bag empties while held), the case records one squeeze, and it refills when you let go", mid["bag"]["squeezing"] and mid["bag"]["squeeze"] > 0.5 and p2["squeezes"] == p1["squeezes"] + 1 and a2["bag"]["squeeze"] < 0.05, json.dumps({"held": mid["bag"], "squeezes": p2["squeezes"], "after": a2["bag"], "said": p2["said"][:90]}))
    take("air:scope"); pr = sn()
    ok(f"{tag}: with the mask on the face the laryngoscope is refused with the reason", held() is None and "mask" in pr["said"].lower(), pr["said"][:80])
    take("air:mask"); hm = held(); p3 = sn(); back(); a3 = ak()
    ok(f"{tag}: a tap on the mask takes it off the face (the case has the mask off) and Put it back returns it to the circuit's rest", hm == "air:mask" and not p3["maskOn"] and not a3["onFace"] and not a3["bagInHand"], json.dumps({"held": hm, "maskOn": p3["maskOn"], "onFace": a3["onFace"]}))
    # ---- test setup: induction through the case's own calls, so the engine allows laryngoscopy
    s.ev("(() => { const C = __ov.periop.case; for (const [d, mg] of [['Propofol', 200], ['Rocuronium', 50]]) { const r = C.draw(d, mg, 'mg'); if (r.ok) C.give(r.syringe.id); } })()"); s.wait(1200)
    # ---- the laryngoscope and the tube, BY HAND: every movement below is a touch dragged on the picture
    dep = lambda q: q["scope"]["depth"]; lif = lambda q: q["scope"]["lift"]; cm = lambda q: q["tube"]["depthCm"]
    # the tube with no blade in the mouth: its tip is brought to the mouth and it does not go in
    how_t0 = a.take("air:tube"); via.append(("air:tube", how_t0 or "NOT OFFERED")); r = a.to_mouth("tube", max_tries=2); q = a.tk(); pn = sn(); shot("tube-refused-no-blade")
    ok(f"{tag}: with no blade in the mouth the tube, dragged to the mouth, does not go in: the screen says \"{NO_VIEW}\" and the case has no 'tube'", how_t0 and r and not q["tube"]["inMouth"] and q["tube"]["where"] == "air" and pn["said"] == NO_VIEW and "tube" not in pn["done"] and not pn["prog"], json.dumps({"reached": how_t0, "where": q["tube"]["where"], "said": pn["said"], "done": pn["done"]}))
    a.put_back(); q = a.tk()
    ok(f"{tag}: Put it back returns the tube to the chest", q["tube"]["where"] == "home" and held() is None, q["tube"]["where"])
    # the blade: taken, its tip dragged to the lips
    how_s = a.take("air:scope"); via.append(("air:scope", how_s or "NOT OFFERED")); hs = held(); g = a.tk()["geometry"]; shot("scope-in-hand")
    r = a.to_mouth("scope"); gaps = [dist(q["scope"]["aim"], g["lips"]) for q in r if q["scope"]["where"] == "air"]; q1 = a.tk(); p4 = sn(); s.wait(500); jaw1 = a.tk()["jaw"]; shot("blade-at-the-lips")
    ok(f"{tag}: the laryngoscope is picked up and its tip is DRAGGED to the lips: on the way it is in the air and the gap to the lips closes step by step (no jump)", hs == "air:scope" and len(gaps) >= 5 and falling(gaps, 0.004) and gaps[0] > 0.04 and biggest_step(gaps) < 0.05, json.dumps({"reached": how_s, "steps": len(r), "gap_m": few(gaps)}))
    ok(f"{tag}: at the lips the blade is on its path at depth 0, the case records 'open' (and not yet 'blade'), the mouth opens, and the hand that carried it is free", q1["scope"]["inMouth"] and q1["scope"]["depth"] == 0 and "open" in p4["done"] and "blade" not in p4["done"] and not p4["prog"] and jaw1 > 0.5 and held() is None, json.dumps({"depth": q1["scope"]["depth"], "done": p4["done"], "jaw": jaw1, "said": p4["said"][:50]}))
    # in past the teeth: pushing away from you advances it
    teeth = g["teeth"]; r = a.push("scope", 70 if h > w else 45, sample=dep); d1 = [dep(q) for q in r]; first_in = next((q for q in r if q["scope"]["pastTeeth"]), None); p5 = sn(); q2 = a.tk(); shot("blade-half-in")
    ok(f"{tag}: pushing the finger away advances the blade along its path: depth rises through many values in between and stops where the finger stops", len(d1) >= 5 and rising(d1) and distinct(d1) >= 5 and 0.3 < d1[-1] < 0.98 and biggest_step(d1) < 0.2, json.dumps({"depth": few(d1), "axis": q2["axis"]}))
    ok(f"{tag}: when the tip passes the teeth the case records 'blade' (by hand), the engine's attempt starts, and the screen says the view is not drawn", first_in is not None and "blade" in p5["done"] and p5["prog"] and p5["notes"]["blade"] == "by hand" and "not drawn" in p5["said"] and "not drawn" in q2["readout"], json.dumps({"teeth": teeth, "depth_at": first_in and dep(first_in), "said": p5["said"][:110], "readout": q2["readout"]}))
    s.wait(900); q3 = a.tk()
    ok(f"{tag}: let go, the blade stays where it was left, in the mouth, with nothing in your hand", q3["scope"]["inMouth"] and abs(dep(q3) - d1[-1]) < 1e-6 and dist(q3["scope"]["at"], a.tk()["scope"]["at"]) < 1e-4 and held() is None and q3["scope"]["held"], json.dumps({"depth": dep(q3), "held_by_hands": held()}))
    # it cannot come out while the engine's attempt runs; pulling back withdraws it as far as the lips
    r = a.push("scope", -(120 if h > w else 90), sample=dep); d2 = [dep(q) for q in r]; p6 = sn(); q4 = a.tk()
    ok(f"{tag}: pulling back withdraws it step by step; at the lips it is refused while the attempt runs (\"hold the view\") and stays in the mouth", falling(d2) and distinct(d2) >= 4 and d2[-1] == 0 and q4["scope"]["inMouth"] and "hold the view" in p6["said"] and p6["prog"] and "bladeout" not in p6["done"], json.dumps({"depth": few(d2), "said": p6["said"][:60]}))
    r = a.push("scope", 400, sample=dep, until=lambda q: dep(q) >= 0.9); d3 = [dep(q) for q in r]; p7a = sn(); attempts0 = a.sn()["attempts"]
    ok(f"{tag}: pushed in again it advances as before, and passing the teeth a second time does not start a second attempt", rising(d3) and d3[-1] >= 0.9 and attempts0 == 1 and p7a["prog"], json.dumps({"depth": few(d3), "attempts": attempts0}))
    # the tube with the blade in but no lift: it goes in and stops at the glottis point
    q5 = a.tk(); blade0 = (dep(q5), lif(q5), q5["scope"]["at"]); how_t = a.take("air:tube"); via.append(("air:tube", how_t or "NOT OFFERED")); ht = held(); shot("tube-in-hand")
    r = a.to_mouth("tube"); gaps = [dist(q["tube"]["aim"], g["tubeLips"]) for q in r if q["tube"]["where"] == "air"]; q6 = a.tk(); shot("tube-at-the-lips")
    ok(f"{tag}: the tube is picked up and its tip is DRAGGED to the right side of the mouth (the gap closes step by step); there it is on its path at 0 cm", ht == "air:tube" and len(gaps) >= 5 and falling(gaps, 0.004) and q6["tube"]["inMouth"] and cm(q6) < 0.3 and g["tubeLips"][0] < g["lips"][0], json.dumps({"reached": how_t, "steps": len(r), "gap_m": few(gaps), "cm": cm(q6), "right_of_middle_m": round(g["lips"][0] - g["tubeLips"][0], 4)}))
    r = a.push("tube", 500, sample=cm, until=lambda q: "Without a view" in (q["readout"] + sn()["said"])); c1 = [cm(q) for q in r]; reads = [q["readout"] for q in r]; p7 = sn(); q7 = a.tk(); shot("tube-stopped-no-lift")
    ok(f"{tag}: pushed in with the blade in but NO lift, the tube advances step by step and the depth at the teeth shown on screen changes with it", rising(c1) and distinct(c1, 1) >= 5 and biggest_step(c1) < 5 and len(set(reads)) >= 5 and f"Tube {cm(q7):.1f} cm" in q7["readout"], json.dumps({"cm": few(c1, nd=1), "readouts": len(set(reads)), "readout": q7["readout"][:60]}))
    ok(f"{tag}: with no lift it stops at the glottis point and is not passed: the screen says \"{NO_VIEW}\", the case has no 'tube', nothing else is made up", abs(cm(q7) - 13.0) < 0.05 and not q7["tube"]["pastCords"] and p7["said"] == NO_VIEW and "tube" not in p7["done"] and p7["dev"] != "intubated", json.dumps({"cm": cm(q7), "said": p7["said"], "done": p7["done"]}))
    s.wait(350); q8 = a.tk(); lag = max(abs(q["tube"]["depthCm"] - q["tube"]["depthCmState"]) for q in r)
    ok(f"{tag}: the depth shown is measured on the tube's own anchors as it is drawn: at rest it equals the kit's own state, and while moving it trails it by under 1 cm (the picture is eased over a few frames)", abs(q8["tube"]["depthCm"] - q8["tube"]["depthCmState"]) < 0.02 and lag < 1.0, json.dumps({"at_rest_cm": [q8["tube"]["depthCm"], q8["tube"]["depthCmState"]], "worst_while_moving_cm": round(lag, 2)}))
    ok(f"{tag}: while the tube was moved the blade stayed exactly where the left hand had it", abs(dep(q8) - blade0[0]) < 1e-6 and abs(lif(q8) - blade0[1]) < 1e-6 and dist(q8["scope"]["at"], blade0[2]) < 5e-4, json.dumps({"depth": [blade0[0], dep(q8)], "moved_m": round(dist(q8["scope"]["at"], blade0[2]), 5)}))
    # the lift: a press on the handle, dragged along it
    at0 = q8["scope"]["at"]; jaw0 = q8["jaw"]; tube0 = cm(q8); r = a.lift(60 if h > w else 40, sample=lif); l1 = [lif(q) for q in r]; s.wait(400); q9 = a.tk(); shot("blade-in-lifted")
    ok(f"{tag}: a press on the handle dragged along it lifts: lift rises through values in between, the laryngoscope moves along its handle, the jaw rises, and depth and the tube do not move", len(l1) >= 4 and rising(l1) and distinct(l1) >= 4 and 0.15 < l1[-1] and abs(dep(q9) - blade0[0]) < 1e-6 and dist(q9["scope"]["at"], at0) > 0.004 and q9["jaw"] > jaw0 + 0.03 and abs(cm(q9) - tube0) < 0.01 and q9["view"], json.dumps({"lift": few(l1), "moved_mm": round(dist(q9["scope"]["at"], at0) * 1000, 1), "jaw": [jaw0, q9["jaw"]], "axis": q9["axis"]}))
    # now the tube passes
    r = a.push("tube", 500, sample=cm, until=lambda q: cm(q) >= 21.0); c2 = [cm(q) for q in r]; passed = next((q for q in r if q["tube"]["pastCords"]), None); p8a = sn(); q10 = a.tk(); shot("tube-at-depth")
    ok(f"{tag}: with the blade in and lifted the tube advances past the glottis point: depth rises step by step, and the case records 'tube' when the cuff has passed it (the depth and the lift are kept in the record, not scored)", rising(c2) and distinct(c2, 1) >= 5 and c2[-1] >= 21.0 and passed is not None and passed["tube"]["depthCmState"] >= g["pastCm"] - 0.01 and "tube" in p8a["done"] and "recorded, not scored" in p8a["notes"]["tube"] and q10["tubeShown"] and q10["styletIn"] and q10["record"]["tube"]["by"] == "hand", json.dumps({"cm": few(c2, nd=1), "passed_at_cm": passed and passed["tube"]["depthCmState"], "pastCm": g["pastCm"], "note": p8a["notes"]["tube"], "record": q10["record"]["tube"]}))
    r = a.push("tube", -(60 if h > w else 40), sample=cm); c3 = [cm(q) for q in r]; r2 = a.push("tube", 300, sample=cm, until=lambda q: cm(q) >= 21.5); c4 = [cm(q) for q in r2]; s.wait(350); left = cm(a.tk()); p8b = sn(); shot("tube-in")
    ok(f"{tag}: withdrawing works: pulled back the tube comes out step by step, pushed again it goes back in, and the case's one 'tube' record is not repeated", falling(c3) and distinct(c3, 1) >= 4 and c3[-1] < c2[-1] - 1.5 and rising(c4) and c4[-1] >= 21.5 and p8b["done"].count("tube") == 1, json.dumps({"back": few(c3, nd=1), "in": few(c4, nd=1)}))
    r = a.wait_engine(); p7 = sn(); q11 = a.tk(); shot("intubated")
    ok(f"{tag}: the engine's attempt ends with the tube in (the outcome is the engine's own), and the tube is where the hand left it", p7["dev"] == "intubated" and abs(cm(q11) - left) < 0.01 and q11["tubeShown"], json.dumps({"dev": p7["dev"], "cm": cm(q11), "said": p7["said"][:80]}))
    take("air:circuit"); hc = held(); use("air:circuit@tube"); s.wait(500); p8 = sn(); back()
    ok(f"{tag}: with the stylet still in, the circuit is refused on the tube with the reason", hc == "air:circuit" and "stylet" in p8["said"].lower() and "circuit" not in p8["done"], p8["said"][:80])
    r = a.blade_out(); d4 = [dep(q) for q in r if q["scope"]["inMouth"]]; s.wait(400); p9 = sn(); q12 = a.tk(); hb = held(); shot("blade-out"); a.put_back(); q13 = a.tk()
    ok(f"{tag}: the blade is taken out by dragging it back past the lips: depth falls step by step, the case records 'bladeout' as it leaves, it is in your hand, and Put it back lays it down", falling(d4) and distinct(d4) >= 4 and not q12["scope"]["inMouth"] and hb == "air:scope" and "bladeout" in p9["done"] and q13["scope"]["where"] == "home" and not q13["scopeIn"], json.dumps({"depth": few(d4), "held": hb, "said": p9["said"][:60]}))
    # the tube itself, once the engine has it in: a press on the tube still moves it, but not out
    qa = a.tk(); pa = a.screen(qa["tube"]["at"]); pb = a.screen(qa["geometry"]["tubeLips"]); mid = (pa["x"] * 0.45 + pb["x"] * 0.55, pa["y"] * 0.45 + pb["y"] * 0.55); r = a.drag_by(0, 200 if h > w else 140, start=a.clamp(*mid), sample=cm); c5 = [cm(q) for q in r]; pz = sn()
    ok(f"{tag}: once the engine has the tube in, pulling the tube itself back stops with the cuff past the glottis point and says that taking it out is the case's own step", falling(c5) and abs(c5[-1] - g["pastCm"]) < 0.05 and a.tk()["tubeShown"] and "Extubate" in pz["said"] and pz["dev"] == "intubated", json.dumps({"cm": few(c5, nd=1), "said": pz["said"][:70]}))
    a.drag_by(0, -(60 if h > w else 40), start=a.clamp(*mid), until=lambda q: cm(q) >= 21.8); s.wait(300)      # and back in to about where it was (at its shallowest the connector is under the top row of buttons on an upright phone)
    use("air:stylet"); s.wait(500); p10 = sn(); t10 = tk(); shot("stylet-out")
    ok(f"{tag}: a tap on the stylet takes it out: the case records 'stylet' and the tube is shown without it", "stylet" in p10["done"] and not t10["styletIn"], p10["said"][:60])
    take("air:syringe"); hy = held(); use("air:syringe@pilot"); s.wait(600); t11 = tk()
    ok(f"{tag}: the syringe is picked up and put on the pilot balloon", hy == "air:syringe" and t11["syringeDocked"] and held() is None, json.dumps({"held": hy, "docked": t11["syringeDocked"]}))
    midc = hold("air:cuff", 600)[1]; p12 = sn(); t12 = tk()
    ok(f"{tag}: pressing and holding the syringe inflates the cuff (about 5 mL a second): the volume rises while held, the case records 'cuff' with the volume, and the screen says the simulation has no cuff pressure", 2 < t12["cuffMl"] < 9.5 and midc["cuffMl"] > 1.5 and "cuff" in p12["done"] and "no cuff pressure" in p12["said"] and not t12["syringeDocked"], json.dumps({"mid_mL": midc["cuffMl"], "mL": t12["cuffMl"], "said": p12["said"][:90]}))
    take("air:circuit"); hc2 = held(); use("air:circuit@tube"); s.wait(800); p13 = sn(); t13 = tk(); shot("circuit-on-tube")
    ok(f"{tag}: the circuit's elbow is taken off the mask and put on the tube: the case records 'circuit' and both limbs follow", hc2 == "air:circuit" and "circuit" in p13["done"] and t13["circuitAt"] == "tube" and t13["limbs"] == [True, True], json.dumps({"at": t13["circuitAt"], "said": p13["said"][:60]}))
    lu = limbs_under(s)
    ok(f"{tag}: on the tube the limbs are not under or inside the patient, the bedding or the table", lu["under"] == 0, json.dumps({"under": lu["under"], "worst_m": lu["worst_m"], "what": lu["what"]}))
    ok(f"{tag}: there is still one bag, and none of this moved you", t13["bags"] == 1 and math.hypot(p13["x"] - p0["x"], p13["z"] - p0["z"]) < 0.05, json.dumps({"bags": t13["bags"], "moved_m": round(math.hypot(p13["x"] - p0["x"], p13["z"] - p0["z"]), 3)}))
    ok(f"{tag}: every thing picked up picked up, put, pressed or held was either reached in the picture or offered in the row above the panel with a finger-sized button", not any(v == "NOT OFFERED" for _, v in via) and all(int(v.split("x")[1]) >= 44 for _, v in via if v.startswith("button ")), json.dumps(sorted(set(f"{i}: {v}" for i, v in via if not v.startswith("button ")))))
    ok(f"{tag}: no page errors", not s.errs, json.dumps(s.errs[:4]))
    s.b.close()




def tracked(p, tag, w, h):
    """A tracked hand, and a mouse. The poses are made up here and fed through the kit's own hand-input interface (js/or_manip.js feed()),
    which is what a WebXR source will call: no headset is involved. They show that the same tools move by a hand's real movement in three
    dimensions, two hands at once, with the same actions and refusals."""
    s = Session(p, PORT, ACC, tag, w, h, dpr=1, mobile=False); s.open_case(); s.wait(2000); a = Airway(s); sn = lambda: s.ev(SN); n = [0]
    def shot(name): n[0] += 1; s.pg.screenshot(path=os.path.join(OUT, f"{tag}-{n[0]:02d}-{name}.png"))
    dep = lambda q: q["scope"]["depth"]; lif = lambda q: q["scope"]["lift"]; cm = lambda q: q["tube"]["depthCm"]; add = lambda u, v, k=1.0: [u[i] + v[i] * k for i in range(3)]; sub = lambda u, v: [u[i] - v[i] for i in range(3)]
    a.induce(); g = a.tk()["geometry"]
    # ---- the mouse: the same drag as a finger
    a.take("air:scope"); r = a.to_mouth("scope"); gaps = [dist(q["scope"]["aim"], g["lips"]) for q in r if q["scope"]["where"] == "air"]; r2 = a.push("scope", 16, steps=6, until=lambda q: dep(q) > 0.08); dm = [dep(q) for q in r2]; q = a.tk()
    ok(f"{tag}: with a MOUSE the same drag brings the blade's tip to the lips and advances it step by step (from the head of the bed, where the path runs away from you: pushing away advances)", len(gaps) >= 4 and falling(gaps, 0.004) and q["scope"]["inMouth"] and rising(dm) and distinct(dm) >= 2 and 0 < dm[-1] < g["teeth"] and q["axis"]["seen"] is False, json.dumps({"gap_m": few(gaps), "depth": few(dm), "axis": q["axis"]}))
    # from the bedside the path lies across the line of sight: the drag follows the path as it is seen
    s.pg.click('#caseHud [data-view="side"]'); s.wait(1200); pa = a.screen(g["lips"]); pb = a.screen(g["bladePath2cm"]); L2 = math.hypot(pb["x"] - pa["x"], pb["y"] - pa["y"]); ux, uy = (pb["x"] - pa["x"]) / L2, (pb["y"] - pa["y"]) / L2; d0 = dep(a.tk())
    r3 = a.drag_by(-ux * 0.006 * L2 / 0.02, -uy * 0.006 * L2 / 0.02, steps=6, sample=dep); db = [dep(q) for q in r3]; r4 = a.drag_by(ux * 0.011 * L2 / 0.02, uy * 0.011 * L2 / 0.02, steps=6, sample=dep); df = [dep(q) for q in r4]; q = a.tk(); shot("mouse-from-the-bedside")
    ok(f"{tag}: from the BEDSIDE the same blade follows the drag along its path as the path is seen there: drawn back along it the depth falls, pushed in along it the depth rises", L2 > 8 and falling(db) and db[-1] < d0 and rising(df) and df[-1] > db[-1] + 0.06 and q["axis"]["seen"] is True and df[-1] < g["teeth"], json.dumps({"path_2cm_px": round(L2, 1), "back": few(db), "in": few(df), "axis": q["axis"]}))
    s.pg.click('#caseHud [data-view="patient"]'); s.wait(1000)
    r = a.push("scope", -400, until=lambda q: not q["scope"]["inMouth"]); a.put_back(); q = a.tk(); p0 = sn()
    ok(f"{tag}: pulled back past the lips before the teeth it comes out with no 'blade' and no 'bladeout' recorded, and goes back where it lives", q["scope"]["where"] == "home" and "blade" not in p0["done"] and "bladeout" not in p0["done"] and not p0["prog"], json.dumps({"where": q["scope"]["where"], "done": p0["done"]}))
    # ---- a tracked LEFT hand takes the laryngoscope where it lies and carries it to the lips
    q = a.tk(); grip = s.ev("(() => { const o = __ov.world.scene.getObjectByName('laryngoscope').getObjectByName('grip'); return o.getWorldPosition(o.position.clone()).toArray(); })()")
    far = a.pose("start", "xr-left", add(grip, [0, 0.6, 0])); took = a.pose("start", "xr-left", grip); q0 = a.tk()
    ok(f"{tag}: a tracked hand that closes 60 cm from the laryngoscope takes nothing; closed on its handle it takes it (it is in your hand, in the air)", far is False and took is True and q0["scope"]["where"] == "air" and a.held() == "air:scope", json.dumps({"far": far, "took": took, "where": q0["scope"]["where"]}))
    tip = q0["scope"]["aim"]; r = a.pose_path("xr-left", grip, add(grip, sub(g["lips"], tip), 1.05), steps=24, until=lambda q: q["scope"]["inMouth"]); gaps = [dist(q["scope"]["aim"], g["lips"]) for q in r if q["scope"]["where"] == "air"]; q1 = a.tk(); hand = a.last_pose
    ok(f"{tag}: the hand's own movement in three dimensions carries the tip to the lips (the gap closes step by step) and it goes onto its path", len(gaps) >= 5 and falling(gaps, 1e-4) and q1["scope"]["inMouth"] and "open" in sn()["done"], json.dumps({"gap_m": few(gaps)}))
    # along the path: the tangent and the handle's line, from two points of each, read from the room
    ax = s.ev("(() => { const o = __ov.world.scene.getObjectByName('laryngoscope'); o.updateWorldMatrix(true, true); const a = o.localToWorld(o.position.clone().set(0, 0, 0)), b = o.localToWorld(o.position.clone().set(0, 1, 0)), t = o.getObjectByName('blade_tip').getWorldPosition(o.position.clone()); return { handle: b.sub(a).toArray(), hinge: a.toArray(), tip: t.toArray() }; })()")
    into = sub(ax["tip"], ax["hinge"]); L = math.hypot(*into); into = [v / L for v in into]; r = a.pose_path("xr-left", hand, add(hand, into, 0.09), steps=24, sample=dep); d1 = [dep(q) for q in r]; hand = a.last_pose; p1 = sn()
    ok(f"{tag}: moving the hand into the mouth along the blade advances it step by step and, past the teeth, the case records 'blade' and the attempt starts", rising(d1) and distinct(d1) >= 8 and d1[-1] > 0.5 and "blade" in p1["done"] and p1["prog"], json.dumps({"depth": few(d1)}))
    ax = s.ev("(() => { const o = __ov.world.scene.getObjectByName('laryngoscope'); o.updateWorldMatrix(true, true); const a = o.localToWorld(o.position.clone().set(0, 0, 0)), b = o.localToWorld(o.position.clone().set(0, 1, 0)); return b.sub(a).toArray(); })()")
    r = a.pose_path("xr-left", hand, add(hand, ax, 0.02), steps=12, sample=lif); l1 = [lif(q) for q in r]; hand = a.last_pose; dl = dep(a.tk())
    ok(f"{tag}: moving the hand up and away along the handle lifts, step by step, one to one (20 mm of hand for two thirds of the 30 mm of lift) with little change of depth", rising(l1) and distinct(l1) >= 6 and 0.5 < l1[-1] < 0.8 and abs(dl - d1[-1]) < 0.12, json.dumps({"lift": few(l1), "depth": [d1[-1], dl]}))
    # ---- a tracked RIGHT hand takes the tube while the left still holds the laryngoscope
    tg = s.ev("(() => { const o = __ov.world.scene.getObjectByName('tracheal_tube').getObjectByName('grip'); return o.getWorldPosition(o.position.clone()).toArray(); })()"); took = a.pose("start", "xr-right", tg); q2 = a.tk(); blade0 = (dep(q2), lif(q2))
    ok(f"{tag}: a second tracked hand takes the tube while the first still holds the laryngoscope: two hands are closed at once", took is True and q2["tube"]["where"] == "air" and len(q2["dragging"]) == 2 and {d["tool"] for d in q2["dragging"]} == {"scope", "tube"}, json.dumps(q2["dragging"]))
    r = a.pose_path("xr-right", tg, add(tg, sub(g["tubeLips"], q2["tube"]["aim"]), 1.05), steps=24, until=lambda q: q["tube"]["inMouth"]); rh = a.last_pose; q3 = a.tk()
    tan = s.ev("(() => { const k = " + TK + "; const st = k.state(); return st.geometry; })()"); down = sub(g["glottis"], g["tubeLips"]); Ld = math.hypot(*down); down = [v / Ld for v in down]
    r = a.pose_path("xr-right", rh, add(rh, down, 0.34), steps=60, sample=cm, until=lambda q: cm(q) >= 21.0); c1 = [cm(q) for q in r]; p2 = sn(); q4 = a.tk(); shot("tracked-hands-tube-in")
    ok(f"{tag}: the right hand's movement carries the tube to the mouth and down its path past the glottis point (depth rises step by step, 'tube' recorded) while the left hand's laryngoscope does not move", q3["tube"]["inMouth"] and rising(c1) and distinct(c1, 1) >= 8 and c1[-1] >= 21.0 and "tube" in p2["done"] and abs(dep(q4) - blade0[0]) < 1e-6 and abs(lif(q4) - blade0[1]) < 1e-6, json.dumps({"cm": few(c1, nd=1), "blade": [blade0, [dep(q4), lif(q4)]]}))
    s.wait(300); left = cm(a.tk()); a.pose("end", "xr-right", a.last_pose); a.pose("end", "xr-left", hand); s.wait(300); q5 = a.tk()
    ok(f"{tag}: both hands open: the laryngoscope and the tube stay where they were left", not q5["dragging"] and abs(cm(q5) - left) < 0.01 and abs(dep(q5) - blade0[0]) < 1e-6 and q5["scope"]["inMouth"] and q5["tube"]["inMouth"], json.dumps({"cm": cm(q5), "depth": dep(q5)}))
    ok(f"{tag}: no page errors", not s.errs, json.dumps(s.errs[:4]))
    s.b.close()


def for_me(p, tag, w, h, dpr):
    """The fallback for someone who cannot drag: "Do it for me", offered only in the row of buttons, labelled, never as a ring on the picture.
    It makes the same movement along the same path at a steady rate, with the same actions and the same refusals."""
    s = Session(p, PORT, ACC, tag, w, h, dpr=dpr, mobile=True); s.open_case(); s.wait(2000); a = Airway(s); sn = lambda: s.ev(SN); pg = s.pg
    dep = lambda q: q["scope"]["depth"]; cm = lambda q: q["tube"]["depthCmState"]
    def row(): s.wait(400); return s.ev("[...document.querySelectorAll('#reachBar button')].map(b => [b.dataset.id, b.textContent, document.querySelector('#reachBar small').textContent])")
    def tap(i): b = pg.locator(f'#reachBar button[data-id="{i}"]'); b.scroll_into_view_if_needed(); b.tap(); s.wait(150)
    def watch(fn, until, n=60):
        out = []
        for _ in range(n):
            q = a.tk(); out.append(fn(q)); s.wait(60)
            if until(q): break
        return out
    a.induce(); a.take("air:tube"); r0 = row(); rings = s.ev("document.querySelectorAll('.hmarks i.place').length"); w0 = s.where("air:tube@auto"); tap("air:tube@auto"); s.wait(300); p0 = sn(); q0 = a.tk(); a.put_back()
    ok(f"{tag}: holding the tube, the row offers a button that says \"Do it for me\" and there is no ring for it on the picture; with no blade in, it is refused with the same sentence", any(i == "air:tube@auto" and t.startswith("Do it for me") for i, t, _ in r0) and not w0["front"] and rings == 0 and p0["said"] == NO_VIEW and not q0["tube"]["inMouth"] and "tube" not in p0["done"], json.dumps({"row": [t for _, t, _ in r0], "rings": rings, "said": p0["said"]}))
    a.take("air:scope"); r1 = row(); tap("air:scope@auto"); d = watch(dep, lambda q: dep(q) >= 0.999 and q["scope"]["lift"] >= 0.499); p1 = sn(); q1 = a.tk()
    ok(f"{tag}: \"Do it for me\" for the blade moves it along the same path at a steady rate (depth passes through the values in between), with 'open' and 'blade' recorded as it goes", any(i == "air:scope@auto" for i, _, _ in r1) and rising(d) and distinct(d) >= 6 and d[-1] >= 0.999 and biggest_step(d) < 0.35 and "open" in p1["done"] and "blade" in p1["done"] and p1["prog"] and abs(q1["scope"]["lift"] - 0.5) < 0.01, json.dumps({"depth": few(d), "lift": q1["scope"]["lift"], "row": [t for _, t, _ in r1]}))
    a.take("air:tube"); row(); tap("air:tube@auto"); c = watch(cm, lambda q: cm(q) >= 21.99, n=90); p2 = sn()
    ok(f"{tag}: \"Do it for me\" for the tube moves it down its path to its 22 cm mark step by step, and 'tube' is recorded when the cuff passes the glottis point", rising(c) and distinct(c, 1) >= 8 and abs(c[-1] - 22) < 0.02 and "tube" in p2["done"], json.dumps({"cm": few(c, nd=1)}))
    a.wait_engine(); r3 = row(); tap("air:scope@out"); d2 = watch(dep, lambda q: not q["scope"]["inMouth"]); s.wait(600); p3 = sn(); q3 = a.tk()
    ok(f"{tag}: once the tube is in, \"Do it for me\" takes the blade out along its path, 'bladeout' is recorded and it is laid down", any(i == "air:scope@out" and t.startswith("Do it for me") for i, t, _ in r3) and falling(d2) and "bladeout" in p3["done"] and q3["scope"]["where"] == "home" and p3["dev"] == "intubated", json.dumps({"depth": few(d2), "where": q3["scope"]["where"]}))
    ok(f"{tag}: no page errors", not s.errs, json.dumps(s.errs[:4]))
    s.b.close()


with sync_playwright() as p:
    try: for_me(p, "do-it-for-me-390x844", 390, 844, 3)
    except Exception as e: ok("do-it-for-me-390x844: the run completed", False, repr(e)[:300])
    for tag, (w, h, dpr) in DEVICES.items():
        try: run(p, tag, w, h, dpr)
        except Exception as e: ok(f"{tag}: the run completed", False, repr(e)[:300])
    try: tracked(p, "tracked-hand-and-mouse-1280x800", 1280, 800)
    except Exception as e: ok("tracked-hand-and-mouse-1280x800: the run completed", False, repr(e)[:300])
good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "or_airway_check.json"), "w"), indent=1)
print(f"or_airway_check: {good} of {len(R)} pass (EMULATED phone)"); sys.exit(0 if good == len(R) else 1)
