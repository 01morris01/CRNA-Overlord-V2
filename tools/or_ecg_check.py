"""or_ecg_check.py: the ECG leads by hand in the operating room (js/or_ecg.js), on an EMULATED phone.

   uv run --with playwright python tools/or_ecg_check.py OUT ACCOUNT.json PORT

Owner, 1 Dec 2026: "I also don't see EKG lead placement."

Everything is done with taps, as a student would: the place is chosen in the case panel ("Bedside"), each lead is tapped
where it is in the picture or on its button in the "In reach" row, and put on a ringed site the same way. Two leads are put
on each other's sites on purpose. Emulation only: a Chrome window at a phone's size with touch. Not a real device.

What it does not check: whether the sites or the colours are right (they wait for faculty), and nothing about the trace's
shape (the simulation does not model where a lead is)."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8291"; os.makedirs(OUT, exist_ok=True); R = []
EK = "__ov.periop.kits.find(q => q.name === 'orEcg')"
SN = """(() => { const C = __ov.periop.case, live = __ov.exhibits.clinical.live, sh = C.sheet('induction'), it = sh ? sh.items.filter(q => (q.missing || []).some(m => /ECG/i.test(m))) : [];
  const strip = document.querySelector('#vitalsStrip, .vstrip, [data-vitals]');
  return { mon: !!C.mon.ecg, liveMon: !!(live && live.m && live.m.mon && live.m.mon.ecg), hr: live && live.m ? live.m.shown.hr : null, done: !!C.done.ecg, note: C.done.ecg ? C.done.ecg.note : null, said: C.lastSay || '', missingEcg: it.map(q => q.id), room: sh ? sh.items.filter(q => q.by === 'room').reduce((a, q) => a + (q.points || 0), 0) : null, x: __ov.world.P.x, z: __ov.world.P.z } })()"""
DEVICES = {"landscape-871x553": (871, 553, 3), "portrait-390x844": (390, 844, 3)}
SWAPPED = [("RA", "ecgLA"), ("LA", "ecgRA"), ("RL", "ecgRL"), ("LL", "ecgLL"), ("V", "ecgV")]      # RA and LA on each other's sites, on purpose
WORD = {"ecgRA": "right-clavicle", "ecgLA": "left-clavicle", "ecgRL": "right lower chest", "ecgLL": "left lower chest", "ecgV": "V5"}


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail) if detail else ""), flush=True)


def run(p, tag, w, h, dpr):
    s = Session(p, PORT, ACC, tag, w, h, dpr=dpr, mobile=True); s.open_case(); s.wait(2000); pg = s.pg; n = [0]
    def shot(name): n[0] += 1; pg.screenshot(path=os.path.join(OUT, f"{tag}-{n[0]:02d}-{name}.png"))
    sn = lambda: s.ev(SN); ek = lambda: s.ev(EK + ".state()"); held = lambda: s.ev("__ov.hands.held && __ov.hands.held.id")
    def back(): s.ev("(() => { const b = document.querySelector('.hheld [data-back]'); if (b) b.click(); })()"); s.wait(600)
    via = []
    def inside(i):
        q = s.where(i); ins = s.ev("__ov.world.insets"); ok_ = q and q.get("front") and 14 < q["x"] - ins["l"] and q["x"] < s.w - ins["r"] - 14 and 14 < q["y"] - ins["t"] and q["y"] < s.h - ins["b"] - 14
        return bool(ok_) and s.ev("([x, y]) => { const e = document.elementFromPoint(x, y); return e && e.tagName; }", [q["x"], q["y"]]) == "CANVAS"
    def use(i):
        """Take or put: a tap on it in the open picture, otherwise its button in the row of things within reach."""
        if inside(i): via.append((i, "picture")); s.press_at(i); return
        s.wait(350); b = pg.locator(f'#reachBar button[data-id="{i}"]')
        if b.count() and b.is_visible(): b.scroll_into_view_if_needed(); bb = b.bounding_box(); via.append((i, "row")); via.append((i, f"button {round(bb['width'])}x{round(bb['height'])}")); b.tap(); s.wait(700)
        else: via.append((i, "NOT OFFERED"))
    p0 = sn(); e0 = ek(); shot("start")
    ok(f"{tag}: before any lead is on there is no ECG trace, no lead is on the patient, and the kit is running with its five wires and trunk cable", e0 and e0["active"] and not p0["mon"] and not p0["liveMon"] and not p0["done"] and e0["placed"] == {} and not e0["allOn"] and all(e0["wires"]) and e0["trunk"], json.dumps({"mon": p0["mon"], "placed": e0 and e0["placed"], "wires": e0 and e0["wires"]}))
    # ---- the step list no longer puts the leads on for you
    pg.locator('#caseHud [data-a="ecg"]').scroll_into_view_if_needed(); pg.locator('#caseHud [data-a="ecg"]').tap(); s.wait(600); p1 = sn()
    ok(f"{tag}: 'ECG leads on' on the step list does not put the leads on: nothing is recorded, no trace, and the reason is said", not p1["mon"] and not p1["done"] and "by hand" in p1["said"] and "0 of 5" in p1["said"], p1["said"][:120])
    # ---- stand at the bedside (the panel's own place) and put the five on, two of them swapped
    pg.locator('#caseHud [data-view="side"]').tap(); s.wait(1400); pb = sn(); shot("bedside")
    for k, (lead, site) in enumerate(SWAPPED):
        use("ecg:" + lead); hk = held(); ring = s.where("ecg@" + site); shot(f"holding-{lead}") if k == 0 else None
        use("ecg@" + site); s.wait(700); pk = sn(); e = ek(); last = k == len(SWAPPED) - 1
        ok(f"{tag}: the {lead} lead is picked up, the site is ringed, and a tap puts it there: recorded as {lead} on {site}, said in words, " + ("and with the fifth on the trace appears" if last else f"{k + 1} of 5 on and still no trace"),
           hk == "ecg:" + lead and ring and ring["usable"] and held() is None and e["placed"].get(site) == lead and e["count"] == k + 1 and pk["mon"] == last and pk["liveMon"] == last and (last or (f"{lead} lead is on the {WORD[site]}" in pk["said"] and f"{k + 1} of 5" in pk["said"])),
           json.dumps({"held": hk, "placed": e["placed"], "trace": pk["mon"], "said": pk["said"][:90]}))
    s.wait(900); p5 = sn(); e5 = ek(); shot("five-on-swapped")
    ok(f"{tag}: with all five on the monitor has the ECG (the record's and the live monitor's channel are on, a heart rate shows)", e5["allOn"] and p5["mon"] and p5["liveMon"] and isinstance(p5["hr"], (int, float)) and p5["hr"] > 0, json.dumps({"allOn": e5["allOn"], "hr": p5["hr"]}))
    ok(f"{tag}: the swapped pair is recorded and said plainly, and 'correct' is false", e5["correct"] is False and sorted(q["lead"] for q in e5["wrong"]) == ["LA", "RA"] and "RA lead is on the left-clavicle site" in p5["said"] and "LA lead is on the right-clavicle site" in p5["said"] and "trace is unchanged" in p5["said"] and "RA, LA" in (p5["note"] or ""), json.dumps({"wrong": e5["wrong"], "said": p5["said"][:200]}))
    ok(f"{tag}: the ECG step is credited on the rubric: the case records 'ecg', and no rubric item is still waiting for the ECG", p5["done"] and p0["missingEcg"] and not p5["missingEcg"] and p5["room"] >= p0["room"], json.dumps({"before": p0["missingEcg"], "after": p5["missingEcg"], "room_points": [p0["room"], p5["room"]]}))
    far = [k for k, v in e5["at"].items() if not (0.9 < v[1] < 1.25)]
    ok(f"{tag}: each of the five electrodes is on the patient (between the mattress and the top of the chest), not on the bar or the floor", not far, json.dumps(e5["at"]))
    # ---- taking a lead off, and putting the pair right
    use("ecg:LA"); h6 = held(); p6 = sn(); e6 = ek(); shot("la-off")
    ok(f"{tag}: a tap on a lead that is on the patient takes it off: it is in your hand, its site is free, the trace is gone and that is said", h6 == "ecg:LA" and "ecgRA" not in e6["placed"] and e6["count"] == 4 and not p6["mon"] and not p6["liveMon"] and "LA lead off" in p6["said"] and "no ECG trace" in p6["said"], json.dumps({"held": h6, "placed": e6["placed"], "said": p6["said"][:90]}))
    back(); e7 = ek(); p7 = sn()
    ok(f"{tag}: Put it back returns the lead to the bar, and the step stays in the record as done when it was done", held() is None and e7["count"] == 4 and e7["at"]["LA"][1] < 1.08 and abs(e7["at"]["LA"][0] - e0["at"]["LA"][0]) < 0.01 and p7["done"] and not p7["mon"], json.dumps({"LA": e7["at"]["LA"], "home": e0["at"]["LA"]}))
    use("ecg:RA"); use("ecg@ecgRA"); s.wait(600); use("ecg:LA"); use("ecg@ecgLA"); s.wait(1200); p8 = sn(); e8 = ek(); shot("five-on")
    ok(f"{tag}: with RA and LA each moved to the site of its own name all five are on again, 'correct' is true and the trace is back", e8["allOn"] and e8["correct"] is True and e8["wrong"] == [] and p8["mon"] and p8["liveMon"] and e8["placed"] == {"ecgRA": "RA", "ecgLA": "LA", "ecgRL": "RL", "ecgLL": "LL", "ecgV": "V"}, json.dumps({"placed": e8["placed"], "said": p8["said"][:90]}))
    ok(f"{tag}: none of this moved you from the bedside, and laying the wires over the chest cost little", math.hypot(p8["x"] - pb["x"], p8["z"] - pb["z"]) < 0.05 and e8["drapeMs"] < 50, json.dumps({"moved_m": round(math.hypot(p8["x"] - pb["x"], p8["z"] - pb["z"]), 3), "drape_ms": e8["drapeMs"]}))
    ok(f"{tag}: every lead and every site was either tapped in the picture or offered in the row above the panel with a finger-sized button", not any(v == "NOT OFFERED" for _, v in via) and all(int(v.split("x")[1]) >= 44 for _, v in via if v.startswith("button ")), json.dumps(sorted(set(f"{i}: {v}" for i, v in via if not v.startswith("button ")))))
    pg.locator('#caseHud [data-view="patient"]').tap(); s.wait(1400); shot("five-on-head-of-bed")
    ok(f"{tag}: no page errors", not s.errs, json.dumps(s.errs[:4]))
    s.b.close()


with sync_playwright() as p:
    for tag, (w, h, dpr) in DEVICES.items():
        try: run(p, tag, w, h, dpr)
        except Exception as e: ok(f"{tag}: the run completed", False, repr(e)[:300])
good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "or_ecg_check.json"), "w"), indent=1)
print(f"or_ecg_check: {good} of {len(R)} pass (EMULATED phone)"); sys.exit(0 if good == len(R) else 1)
