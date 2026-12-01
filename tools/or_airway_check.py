"""or_airway_check.py: the airway by hand in the operating room (js/or_airway.js, js/or_tube.js), on an EMULATED phone.

   uv run --with playwright python tools/or_airway_check.py OUT ACCOUNT.json PORT

Owner, 1 Dec 2026: "I couldn't manually grab the face mask", "Nor could I see an animation to bag mask", "I couldn't grab a
stylet and intubate", "There should only be one bag. and then inspiratory and expiratory limb that hooks up to a mask and then
you take it off after intubation to hook to the ETT. I should be able to inflate the cuff as well on the ETT."

Everything is done through the picture with taps and holds, as a student would. What is test setup is said where it happens
(the induction drugs are given through the case's own calls, so that the engine allows laryngoscopy; the clock is set to 8x
while the engine's own attempt runs). Emulation only: a Chrome window at a phone's size with touch. Not a real device."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8291"; os.makedirs(OUT, exist_ok=True); R = []
AK = "__ov.periop.kits.find(q => q.name === 'orAirway')"; TK = "__ov.periop.kits.find(q => q.name === 'orTube')"
SN = "(() => { const C = __ov.periop.case, s = C.runner.snapshot(); return { dev: s.airwayDevice, prog: !!s.intubationInProgress, mode: s.ventMode, maskOn: !!C.maskOn, done: Object.keys(C.done), squeezes: C.orKit ? C.orKit.squeezes : 0, said: C.lastSay, x: __ov.world.P.x, z: __ov.world.P.z } })()"
DEVICES = {"landscape-871x553": (871, 553, 3), "portrait-390x844": (390, 844, 3)}


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail) if detail else ""), flush=True)


def run(p, tag, w, h, dpr):
    s = Session(p, PORT, ACC, tag, w, h, dpr=dpr, mobile=True); s.open_case(); s.wait(2000); pg = s.pg; cdp = s.ctx.new_cdp_session(pg); n = [0]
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
    # ---- the mask
    take("air:mask"); h1 = held(); ring = s.where("air:mask@face")
    ok(f"{tag}: a tap on the face mask picks it up, and its place on the face is ringed", h1 == "air:mask" and ring and ring["front"] and ring["usable"], json.dumps({"held": h1, "ring": [round(ring["x"]), round(ring["y"])] if ring else None}))
    use("air:mask@face"); s.wait(700); p1 = sn(); a1 = ak(); shot("mask-on")
    ok(f"{tag}: a tap on the ring puts the mask on the face: the case has the mask on through the circuit, and the engine's airway is the mask", a1["onFace"] and p1["maskOn"] and p1["dev"] == "mask" and held() is None, json.dumps({"onFace": a1["onFace"], "maskOn": p1["maskOn"], "dev": p1["dev"], "said": p1["said"][:80]}))
    ok(f"{tag}: with the mask on at the head of the bed the one bag is in your hand, in the picture", a1["bagInHand"] and tk()["bags"] == 1 and (s.where("air:bag") or {}).get("front"), json.dumps({"inHand": a1["bagInHand"], "bags": tk()["bags"]}))
    mid = hold("air:bag", 900)[0]; p2 = sn(); s.wait(1200); a2 = ak()
    ok(f"{tag}: pressing and holding the bag squeezes it (the bag empties while held), the case records one squeeze, and it refills when you let go", mid["bag"]["squeezing"] and mid["bag"]["squeeze"] > 0.5 and p2["squeezes"] == p1["squeezes"] + 1 and a2["bag"]["squeeze"] < 0.05, json.dumps({"held": mid["bag"], "squeezes": p2["squeezes"], "after": a2["bag"], "said": p2["said"][:90]}))
    take("air:scope"); pr = sn()
    ok(f"{tag}: with the mask on the face the laryngoscope is refused with the reason", held() is None and "mask" in pr["said"].lower(), pr["said"][:80])
    take("air:mask"); hm = held(); p3 = sn(); back(); a3 = ak()
    ok(f"{tag}: a tap on the mask takes it off the face (the case has the mask off) and Put it back returns it to the circuit's rest", hm == "air:mask" and not p3["maskOn"] and not a3["onFace"] and not a3["bagInHand"], json.dumps({"held": hm, "maskOn": p3["maskOn"], "onFace": a3["onFace"]}))
    # ---- test setup: induction through the case's own calls, so the engine allows laryngoscopy
    s.ev("(() => { const C = __ov.periop.case; for (const [d, mg] of [['Propofol', 200], ['Rocuronium', 50]]) { const r = C.draw(d, mg, 'mg'); if (r.ok) C.give(r.syringe.id); } })()"); s.wait(1200)
    # ---- the laryngoscope and the tube
    take("air:scope"); hs = held(); use("air:scope@mouth"); s.wait(700); p4 = sn(); t4 = tk(); shot("blade-in")
    ok(f"{tag}: the laryngoscope is picked up and put to the mouth: the case records 'open' and 'blade', the engine's attempt starts, and the screen says the view is not drawn", hs == "air:scope" and "open" in p4["done"] and "blade" in p4["done"] and p4["prog"] and t4["scopeIn"] and "not drawn" in p4["said"], json.dumps({"prog": p4["prog"], "said": p4["said"][:120]}))
    take("air:scope"); p5 = sn()
    ok(f"{tag}: taking the blade out before the tube is in is refused", held() is None and p5["prog"] and tk()["scopeIn"], p5["said"][:80])
    take("air:tube"); ht = held(); use("air:tube@mouth"); s.wait(700); p6 = sn(); t6 = tk(); shot("tube-passed")
    ok(f"{tag}: the tube (stylet in) is picked up and passed at the mouth: the case records 'tube' and the tube is shown in place with its stylet", ht == "air:tube" and "tube" in p6["done"] and t6["tubeShown"] and t6["styletIn"], json.dumps({"held": ht, "tube": "tube" in p6["done"], "shown": t6["tubeShown"], "said": p6["said"][:70]}))
    pg.click("#caseHud .spd button:last-child")      # test setup: 8x while the engine's own attempt runs
    for _ in range(160):
        if sn()["dev"] == "intubated" or not sn()["prog"]: break
        s.wait(500)
    pg.click("#caseHud .spd button:first-child"); p7 = sn(); shot("intubated")
    ok(f"{tag}: the engine's attempt ends with the tube in (the outcome is the engine's own)", p7["dev"] == "intubated", json.dumps({"dev": p7["dev"], "said": p7["said"][:80]}))
    take("air:circuit"); hc = held(); use("air:circuit@tube"); s.wait(500); p8 = sn(); back()
    ok(f"{tag}: with the stylet still in, the circuit is refused on the tube with the reason", hc == "air:circuit" and "stylet" in p8["said"].lower() and "circuit" not in p8["done"], p8["said"][:80])
    take("air:scope"); s.wait(400); p9 = sn(); hb = held(); back()
    ok(f"{tag}: a tap on the laryngoscope takes the blade out: the case records 'bladeout'", hb == "air:scope" and "bladeout" in p9["done"] and not tk()["scopeIn"], p9["said"][:60])
    use("air:stylet"); s.wait(500); p10 = sn(); t10 = tk(); shot("stylet-out")
    ok(f"{tag}: a tap on the stylet takes it out: the case records 'stylet' and the tube is shown without it", "stylet" in p10["done"] and not t10["styletIn"], p10["said"][:60])
    take("air:syringe"); hy = held(); use("air:syringe@pilot"); s.wait(600); t11 = tk()
    ok(f"{tag}: the syringe is picked up and put on the pilot balloon", hy == "air:syringe" and t11["syringeDocked"] and held() is None, json.dumps({"held": hy, "docked": t11["syringeDocked"]}))
    midc = hold("air:cuff", 600)[1]; p12 = sn(); t12 = tk()
    ok(f"{tag}: pressing and holding the syringe inflates the cuff (about 5 mL a second): the volume rises while held, the case records 'cuff' with the volume, and the screen says the simulation has no cuff pressure", 2 < t12["cuffMl"] < 9.5 and midc["cuffMl"] > 1.5 and "cuff" in p12["done"] and "no cuff pressure" in p12["said"] and not t12["syringeDocked"], json.dumps({"mid_mL": midc["cuffMl"], "mL": t12["cuffMl"], "said": p12["said"][:90]}))
    take("air:circuit"); hc2 = held(); use("air:circuit@tube"); s.wait(800); p13 = sn(); t13 = tk(); shot("circuit-on-tube")
    ok(f"{tag}: the circuit's elbow is taken off the mask and put on the tube: the case records 'circuit' and both limbs follow", hc2 == "air:circuit" and "circuit" in p13["done"] and t13["circuitAt"] == "tube" and t13["limbs"] == [True, True], json.dumps({"at": t13["circuitAt"], "said": p13["said"][:60]}))
    ok(f"{tag}: there is still one bag, and none of this moved you", t13["bags"] == 1 and math.hypot(p13["x"] - p0["x"], p13["z"] - p0["z"]) < 0.05, json.dumps({"bags": t13["bags"], "moved_m": round(math.hypot(p13["x"] - p0["x"], p13["z"] - p0["z"]), 3)}))
    ok(f"{tag}: every thing picked up picked up, put, pressed or held was either reached in the picture or offered in the row above the panel with a finger-sized button", not any(v == "NOT OFFERED" for _, v in via) and all(int(v.split("x")[1]) >= 44 for _, v in via if v.startswith("button ")), json.dumps(sorted(set(f"{i}: {v}" for i, v in via if not v.startswith("button ")))))
    ok(f"{tag}: no page errors", not s.errs, json.dumps(s.errs[:4]))
    s.b.close()


with sync_playwright() as p:
    for tag, (w, h, dpr) in DEVICES.items():
        try: run(p, tag, w, h, dpr)
        except Exception as e: ok(f"{tag}: the run completed", False, repr(e)[:300])
good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "or_airway_check.json"), "w"), indent=1)
print(f"or_airway_check: {good} of {len(R)} pass (EMULATED phone)"); sys.exit(0 if good == len(R) else 1)
