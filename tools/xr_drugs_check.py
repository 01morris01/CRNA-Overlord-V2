"""xr_drugs_check.py: drawing up drugs BY HAND at the drug cart's top (world/js/drug_bench.js), on the flat screen with the pointer and in an
EMULATED headset (IWER 2.9.2, as tools/xr_check.py) with controller rays and with tracked hands (pinch).

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_drugs_check.py OUT ACCOUNT.json PORT [flat|xr]

What it does, as a student would: take an empty syringe, put it on a vial, press and hold the plunger to draw, let go, label it, carry it to the IV
port, press and hold the plunger to push; and reads, at each step, what the case's record (C.syringes, C.given, the engine's log, the engine's
effect-site concentration) and the kit say. Test setup, said where it happens: the throwaway account, opening the case, standing at the machine or the
arm (world.standLook), speeding the case clock after a push so that the monitor has time to change, turning the sensors on for the picture of the monitor.
Not hardware: nothing here says anything about the XREAL Aura or any real device. Every volume and concentration is the existing data's (data/world/formulary.json), unreviewed."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8303"; ONLY = sys.argv[4] if len(sys.argv) > 4 else ""; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; window.__ovXrFree = true; })();"
X = "__ovxr"; K = "__ov.periop.kits.find(k => k.name === 'drugs')"
AIM = """async ([hand, at, sweep]) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, d = __iwer;
  const to = new T.Vector3(...(typeof at === 'string' ? __ov.hands.where(at).at : at));
  const f = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize(); const r = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0));
  const from = cam.position.clone().addScaledVector(r, hand === 'left' ? -0.2 : 0.2).addScaledVector(f, 0.22); from.y -= 0.32;
  const qw = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(from, to, new T.Vector3(0, 1, 0)));
  if (sweep) qw.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), sweep));
  const qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qw), pd = x.toDevice(from.toArray()), hd = x.deviceHead(); pd[0] += d.position.x - hd[0]; pd[1] += d.position.y - hd[1]; pd[2] += d.position.z - hd[2];
  const c = d.primaryInputMode === 'hand' ? d.hands[hand] : d.controllers[hand]; c.position.set(pd[0], pd[1], pd[2]); c.quaternion.set(qd.x, qd.y, qd.z, qd.w); return from.toArray(); }"""
TRIG = "([hand, v]) => { const d = __iwer; if (d.primaryInputMode === 'hand') d.hands[hand].updatePinchValue(v); else d.controllers[hand].updateButtonValue('trigger', v); }"
SYR = "(sid) => { const C = __ov.periop.case, s = C.syringes.find(q => q.id === sid); return s ? { drug: s.drug, volMl: s.volMl, totalMg: s.totalMg, mgPerMl: s.mgPerMl, givenMg: s.givenMg, label: s.label, unlabelled: !!s.unlabelled, byHand: !!s.byHand, syringeMl: s.syringeMl, pushes: s.pushes.length, given: s.given, tier: s.tier, unit: s.unit } : null; }"
GIV = "(sid) => { const C = __ov.periop.case, g = C.given.find(q => q.sid === sid); return g ? { drug: g.drug, totalMg: g.totalMg, label: g.label, unlabelled: !!g.unlabelled, pushes: g.pushes.length, doseIds: g.doseIds.length } : null; }"
ENG = "(name) => __ov.periop.case.runner.log.filter(e => e.meta && e.meta.action === 'drug' && e.meta.drug === name).reduce((a, e) => a + e.meta.doseMg, 0)"
SNAP = "(k) => __ov.periop.case.runner.snapshot()[k]"
HEADTO = """async (at) => { const T = await import('three'), x = __ovxr, cam = __ov.world.camera, to = new T.Vector3(...(typeof at === 'string' ? __ov.hands.where(at).at : at)); const qw = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(cam.position.clone(), to, new T.Vector3(0, 1, 0)));
  const qd = new T.Quaternion(...x.rigQuaternion()).invert().multiply(qw); __iwer.quaternion.set(qd.x, qd.y, qd.z, qd.w); }"""      # test setup: turn the emulated head toward a point or a thing, as a person turns their head
TIPPT = "(sid) => { const g = __ov.world.scene.getObjectByName('syringe_' + sid), tp = g.getObjectByName('tip'), p = tp.getWorldPosition(g.position.clone()), d = g.position.clone().set(0, 0, -1).transformDirection(g.matrixWorld); return p.addScaledVector(d, 0.03).toArray(); }"      # a point on the front of the barrel, away from the thumb rest (the ray picks the plunger over the body when both are near the line)
PUSHPT = "(sid) => { const g = __ov.world.scene.getObjectByName('syringe_' + sid), th = __ov.hands.where('push:' + sid).at, d = g.position.clone().set(0, 0, -1).transformDirection(g.matrixWorld); return g.position.clone().fromArray(th).addScaledVector(d, 0.008).toArray(); }"      # (0.03 until 11 Dec 2026; in a headset the syringe now lies at the head of the bed pointing at you, and a line to a point 3 cm past the rest passed the rest by more than its 14 mm) the end of the plunger, a little beyond the thumb rest: the line then misses the barrel (a ray that crosses the barrel first can be taken for the barrel)
VIT = "(() => __ov.periop.kits.find(k => k.name === 'vitalsStrip').state().values)()"
MONPT = "(async () => { const T = await import('three'), m = __ov.exhibits.clinical.screenIn('monitor', 'or'); m.updateWorldMatrix(true, false); return new T.Box3().setFromObject(m).getCenter(new T.Vector3()).toArray(); })()"
CE = {"Propofol": "propofolCe", "Midazolam": "midazolamCe", "Fentanyl": "fentanylCe", "Ketamine": "ketamineCe"}


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:700] if detail else ""), flush=True)


def rows(s): return {r["id"]: r for r in s.ev(K + ".state()")["rows"]}
def bstate(s): return s.ev(K + ".state()")["bench"]
def vial(s, drug): return next(v for v in bstate(s)["vials"] if v["drug"] == drug)
def close(a, b, tol=1e-6): return a is not None and b is not None and abs(a - b) <= tol
def tenths(v): return abs(v * 10 - round(v * 10)) < 1e-6


def flat(p):
    s = Session(p, PORT, ACC, "flat", 871, 553); s.open_case(); s.worktop(); pg = s.pg; n = [0]
    def shot(name): n[0] += 1; pg.screenshot(path=os.path.join(OUT, f"flat-{n[0]:02d}-{name}.png"))
    held = lambda: s.ev("__ov.hands.held && __ov.hands.held.id")
    def tap(i, settle=700):      # a real click (mouse) at where the thing is on the screen; the thing must be in the picture and not under the case panel
        w = s.where(i); assert w and w["front"] and 0 < w["x"] < 455 and 0 < w["y"] < 553, (i, w); return s.press_at(i, settle)
    def holdpress(i, secs, mid=None):
        q = s.where(i); assert q and q["usable"], (i, q); s.hold_down(q); s.wait(int(secs * 1000 / 2)); m = mid() if mid else None; s.wait(int(secs * 1000 / 2)); s.hold_up(); s.wait(700); return m

    # ---- the cart top is asked for from the Drugs sheet
    s.ev("__ov.hands.use('cart:bench')"); s.wait(2500); b = bstate(s); shot("cart-top-with-vials-and-syringes")      # the same as a tap on the thing (js/reach_bar.js does this for things outside the picture: the machine's drawer front is under the bottom edge at this size)
    ok("flat: the thing on the machine's drawer front ('Drug cart top') lays the cart top out beside the machine and turns to face it; the Drugs sheet is untouched", b["open"] and b["cart"] and s.ev("document.getElementById('orKit').hidden") and s.ev("__ov.hands.where('cart:bench').label") == "Drug cart top: vials and syringes", json.dumps({"cart": b["cart"]}))
    form = s.ev("fetch('/data/world/formulary.json').then(r => r.json())"); want = {d["name"]: d["syringe"]["mgPerMl"] for d in form["drugs"] if d.get("syringe") and d["syringe"].get("mgPerMl")}
    got = {v["drug"]: v["mgPerMl"] for v in b["vials"]}; rs = rows(s)
    sizes = sorted(r["sizeMl"] for r in rs.values() if r["blank"])
    ok("flat: one vial for each drug the formulary gives a concentration for, with exactly that concentration (nothing added); two empty syringes of each size with a model (3, 5, 10, 20 mL); blank labels", got == want and len(got) == 17 and sizes == [3, 3, 5, 5, 10, 10, 20, 20] and b["labels"] == 1 and all(v["fillMl"] == 20 and v["leftMl"] == 20 for v in b["vials"]), json.dumps({"vials": len(got), "sizes": sizes, "labels": b["labels"], "missing": sorted(set(want) ^ set(got))}))
    ok("flat: the empty syringes are in no record yet (nothing drawn is nothing recorded): the case's C.syringes is empty", s.ev("__ov.periop.case.syringes.length") == 0)

    # ---- 1. take an empty 10 mL syringe, put it on the midazolam vial, hold the plunger back
    tap("syr:sb3"); h1 = held(); tap("dock:Midazolam", 900); r1 = rows(s)["sb3"]; w = s.where("draw:sb3")
    ok("flat: a click takes the empty 10 mL syringe into the hand; a click on the midazolam vial (ringed while the hand is full) docks it: the syringe stands on the vial, the plunger can be held", h1 == "syr:sb3" and held() is None and r1["docked"] == "Midazolam" and w["usable"] and r1["blank"], json.dumps({"held": h1, "row": r1["docked"], "draw_usable": w["usable"]}))
    mid = {}
    def midshot(): shot("syringe-docked-part-drawn"); return rows(s)["sb3"]
    m = holdpress("draw:sb3", 3.4, midshot); r2 = rows(s)["sb3"]; s.wait(900); r3 = rows(s)["sb3"]; rec = s.ev(SYR, "sb3"); vl = vial(s, "Midazolam")
    V = r2["volMl"]
    ok("flat: pressing and holding the plunger draws at a steady rate and letting go stops: a volume V (to 0.1 mL) is in the syringe, it did not change after release, and the syringe is in the case's record with that drug", V and 1.5 < V < 4.5 and tenths(V) and r3["volMl"] == V and m is not None and 0 < m["volMl"] < V and rec and rec["drug"] == "Midazolam" and rec["byHand"], json.dumps({"V": V, "mid_draw": m and m["volMl"], "after_release": r3["volMl"]}))
    ok("flat: the record's mg is V x the data's concentration (1 mg/mL), the syringe size is 10 mL, the vial lost exactly V mL, and the plunger and readout show the same V to 0.1 mL", rec and close(rec["totalMg"], V * 1.0, 1e-9) and rec["syringeMl"] == 10 and rec["mgPerMl"] == 1 and close(vl["leftMl"], 20 - V, 1e-6) and r2["readout"][1] == f"{V:.1f} mL" and close(s.ev(K + ".read('sb3').shownMl"), V, 0.02), json.dumps({"rec": rec, "vial_left": vl["leftMl"], "readout": r2["readout"]}))
    ok("flat: with no label placed the syringe is unlabelled: the record says so and its readout names no drug", rec and rec["unlabelled"] and r2["unlabelled"] and r2["readout"][0] == "UNLABELLED" and "Midazolam" not in " ".join(r2["readout"]) and s.ev(K + ".read('sb3').labelOn") is False, json.dumps(r2["readout"]))

    # ---- 2. the label
    tap("lbl:0"); hl = held(); tap("tag:sb3", 800); r4 = rows(s)["sb3"]; rec2 = s.ev(SYR, "sb3"); shot("labelled-syringe-on-the-vial")
    ok("flat: a blank label is taken and put on the barrel: the syringe is labelled with the words of the drug it was drawn from, the label shows on the barrel, the readout names the drug, mg and mL", hl == "lbl:0" and rec2 and not rec2["unlabelled"] and rec2["label"] == f"Midazolam {V:g} mg" and not r4["unlabelled"] and r4["readout"][0] == "Midazolam" and r4["readout"][1] == f"{V:.1f} mL" and r4["readout"][2] == f"{V:g} mg" and s.ev(K + ".read('sb3').labelOn") is True, json.dumps({"label": rec2 and rec2["label"], "readout": r4["readout"]}))
    ok("flat: the roll supplies another blank label where one was taken", bstate(s)["labels"] == 1)

    # ---- 3. capacity: a 3 mL syringe held back for five seconds stops at 3.0 mL, and says it is full
    tap("syr:sb1"); tap("dock:Fentanyl", 900); holdpress("draw:sb1", 8.0); rc = rows(s)["sb1"]; vf = vial(s, "Fentanyl"); said = s.ev("__ov.periop.case.said.slice(-3).map(q => q.text)")
    ok("flat: the capacity limit holds: held back for 8 s a 3 mL syringe stops at 3.0 mL (fentanyl, 0.05 mg/mL = 0.15 mg), the vial is down 3.0 mL, and it says the syringe is full", close(rc["volMl"], 3.0, 1e-9) and close(rc["totalMg"], 0.15, 1e-9) and close(vf["leftMl"], 17.0, 1e-6) and any("full" in q for q in said), json.dumps({"V": rc["volMl"], "mg": rc["totalMg"], "vial": vf["leftMl"], "said": said}))
    # the tracked-hand call: the distance the plunger is drawn back sets the volume (the XR layer calls pullBy); and the vial limit
    s.ev("__ov.hands.use('syr:sb4')"); s.ev("__ov.hands.use('dock:Sugammadex')"); s.wait(500); perml = s.ev(K + ".read('sb4')") if False else None
    pm = s.ev("(() => { const r = " + K + ".state().rows.find(q => q.id === 'sb4'); return r ? r.docked : null; })()")
    got = s.ev("(() => { const b = " + K + ".bench; const row = " + K + "; return b.pullBy('sb4', 0.0348 * 1.0); })()")      # 0.0348 m of plunger travel on the 20 mL model (0.003476 m/mL) is 10.0 mL
    r5 = rows(s)["sb4"]; pk = s.ev("(() => { const r = " + K + ".read('sb4'); return r.travelMPerMl; })()")
    got2 = s.ev("" + K + ".bench.pullTo('sb4', 20)"); r6 = rows(s)["sb4"]; vv = vial(s, "Sugammadex")
    ok("flat: a tracked hand's pull (the distance the plunger is drawn back) sets the volume the same way: a 20 mL syringe pulled back 10 mL's worth of travel holds 10.0 mL, and pulled to the end holds its capacity 20.0 mL; the vial is down by the same", pm == "Sugammadex" and abs(got - 0.0348 / pk) < 0.06 and close(r6["volMl"], 20.0, 1e-9) and close(vv["leftMl"], 0.0, 1e-6), json.dumps({"docked": pm, "pullBy_mL": got, "travel_m_per_mL": pk, "after_pullTo20": r6["volMl"], "vial_left": vv["leftMl"]}))
    # a second 20 mL syringe on the emptied vial: nothing can be drawn (the vial is empty), nothing is refused otherwise
    s.ev("__ov.hands.use('syr:sb4')"); s.ev("__ov.hands.back()"); s.wait(500); s.ev("__ov.hands.use('syr:sb8')"); s.ev("__ov.hands.use('dock:Sugammadex')"); s.wait(500); g3 = s.ev(K + ".bench.pullTo('sb8', 5)"); r7 = rows(s)["sb8"]; said = s.ev("__ov.periop.case.said.slice(-3).map(q => q.text)")
    ok("flat: the vial limit holds: a second syringe on the emptied sugammadex vial draws nothing, stays a blank (not in the record), and it says the vial is empty", r7["docked"] == "Sugammadex" and r7["blank"] and r7["volMl"] == 0 and (g3 in (0, None) or g3 == 0) and any("empty" in q for q in said) and s.ev("__ov.periop.case.syringes.some(q => q.id === 'sb8')") is False, json.dumps({"v": r7["volMl"], "said": said}))
    s.ev("__ov.hands.use('syr:sb8')"); s.ev("__ov.hands.back()"); s.wait(400)

    # ---- 4. flat-tab parity: a syringe drawn in the flat Drugs tab sits in the same state beside the hand-drawn ones
    s.ev("__ov.hands.back && 0"); s.draw("Etomidate", "20", "mg"); s.wait(1500); rs = rows(s); fr = next((r for r in rs.values() if r["drug"] == "Etomidate"), None); fs = s.ev(SYR, fr["id"]) if fr else None
    keys = set(fs) if fs else set(); hs = s.ev(SYR, "sb3")
    ok("flat: the flat Drugs tab still draws a syringe, and it and a hand-drawn one are the same kind of row in the same state (same record fields, both rows in the kit, mg = volume x concentration)", fr and fs and set(hs) == keys and not fr["blank"] and close(fs["totalMg"], 20, 1e-9) and close(fs["volMl"], 10.0, 1e-9) and fr["id"] != "sb3" and "sb3" in rows(s), json.dumps({"flat_row": fr and fr["id"], "volMl": fs and fs["volMl"]}))

    # ---- 5. the labelled syringe is taken off the vial, carried to the IV port, connected and pushed by holding the plunger
    s.worktop(); s.ev(K + ".bench.open({ look: true })"); s.wait(1200); tap("syr:sb3", 800); off = rows(s)["sb3"]["docked"]; v_after = vial(s, "Midazolam")
    ok("flat: a click on the docked syringe takes it off the vial into the hand (and what was drawn stays in it)", held() == "syr:sb3" and off is None and v_after["docked"] is None and close(rows(s)["sb3"]["volMl"], V), json.dumps({"held": held(), "docked": off}))
    s.to_arm(); s.press_at("ivport", 900); k1 = s.ev(K + ".state()"); s.wait(2500)
    ok("flat: at the arm a click on the IV port connects it", k1["onPort"] == "sb3", json.dumps({"onPort": k1["onPort"]}))
    m0 = s.ev(SNAP, "midazolamCe"); bis0 = s.ev(SNAP, "bis"); q = s.where("push:sb3"); s.hold_down(q); s.wait(1500); mid_push = shot("pushing-at-the-port"); s.wait(1500); s.hold_up(); s.wait(1200)
    g = s.ev(GIV, "sb3"); e = s.ev(ENG, "Midazolam"); recp = s.ev(SYR, "sb3"); s.wait(3000); m1 = s.ev(SNAP, "midazolamCe")
    ok("flat: holding the plunger pushes: the case's given list shows midazolam and its mg, the engine's own log holds the same mg, and the engine's effect-site concentration rises", g and g["drug"] == "Midazolam" and 0.5 < g["totalMg"] < V and close(g["totalMg"], recp["givenMg"], 1e-6) and close(e, g["totalMg"], 1e-3) and m1 > m0 + 1e-6 and g["pushes"] >= 3 and not g["unlabelled"], json.dumps({"given_mg": g and g["totalMg"], "engine_mg": e, "ce_before": m0, "ce_after": m1}))
    # the picture of the monitor afterwards (test setup: sensors on so that the strip reads, the case clock 8 x for a while)
    s.ev("(() => { const C = __ov.periop.case; for (const a of ['spo2', 'ecg', 'nibp']) C.act(a); C.speed = 8; })()"); s.wait(12000); s.ev("__ov.periop.setView('monitor')"); s.wait(1500); shot("monitor-after-the-push")
    bis1 = s.ev(SNAP, "bis"); s.ev("__ov.periop.case.speed = 1")
    ok("flat: and the engine's state moved after the push (the bispectral index is below where it was before; midazolam Ce is above zero)", bis1 < bis0 - 0.05 and m1 > 0, json.dumps({"bis_before": round(bis0, 2), "bis_after": round(bis1, 2)}))

    # ---- 6. an unlabelled syringe is drawn and pushed: the engine gets what is in it, and the record says it was unlabelled
    s.worktop(); s.ev("__ov.hands.back && 0"); s.ev("(() => { __ov.hands.release(); })()")
    # put the port syringe away first
    s.to_arm(); s.press_at("syr:sb3", 500); s.ev("__ov.hands.back()"); s.wait(500)
    s.worktop(); s.ev(K + ".bench.open({ look: true })"); s.wait(1200); tap("syr:sb2"); tap("dock:Propofol", 900); holdpress("draw:sb2", 2.6); ru = rows(s)["sb2"]; recu = s.ev(SYR, "sb2"); tap("syr:sb2", 800)
    ok("flat: an unlabelled 5 mL syringe drawn from the propofol vial by the same press and hold: V mL, mg = V x 10 mg/mL, still unlabelled, taken off the vial", recu and recu["drug"] == "Propofol" and 1 < recu["volMl"] <= 3.8 and tenths(recu["volMl"]) and close(recu["totalMg"], recu["volMl"] * 10, 1e-9) and recu["unlabelled"] and recu["syringeMl"] == 5 and held() == "syr:sb2", json.dumps(recu))
    v_before = s.ev(VIT); p0 = s.ev(SNAP, "propofolCe"); s.to_arm(); s.press_at("ivport", 900); s.wait(2000); q = s.where("push:sb2"); s.hold_down(q); s.wait(3000); s.hold_up(); s.wait(1500)
    g2 = s.ev(GIV, "sb2"); e2 = s.ev(ENG, "Propofol"); s.wait(3500); p1 = s.ev(SNAP, "propofolCe"); rr = s.ev(SYR, "sb2")
    ok("flat: pushing the unlabelled syringe gives the engine what is really in it (propofol mg in the given list and the engine's log, effect-site concentration up) and the record says it was unlabelled; no score or refusal was added", g2 and g2["drug"] == "Propofol" and g2["totalMg"] > 5 and close(e2, g2["totalMg"], 1e-3) and p1 > p0 + 1e-6 and g2["unlabelled"] and rr["unlabelled"] and "nlabel" in g2["label"], json.dumps({"given": g2, "engine_mg": e2, "ce": [p0, p1]}))
    shot("unlabelled-pushed"); s.ev("__ov.periop.case.speed = 8"); s.wait(14000); s.ev("__ov.periop.case.speed = 1"); s.ev("__ov.periop.setView('monitor')"); s.wait(1500); v_after = s.ev(VIT); shot("monitor-after-the-propofol-push")
    ok("flat: (reported, not a pass/fail: vital signs on the vitals strip before the propofol push, and 14 s of case time at 8 x after it)", True, json.dumps({"before": v_before, "after": v_after}))
    gl = [w for w in s.errs]; ok("flat: no page errors", not gl, json.dumps(gl[:4])); s.b.close()


def session(p, boot):
    s = Session(p, PORT, ACC, "xr", 1280, 720)
    s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(boot)
    s.ctx.add_init_script("addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body.xrshot #world > :not(#worldStage), body.xrshot .mark, body.xrshot #xrCard, body.xrshot #orKitBar, body.xrshot #orKit, body.xrshot #vitalsStrip, body.xrshot #reachBar, body.xrshot .tip { visibility: hidden !important; }'; document.head.appendChild(st); });")
    s.warns = []; s.pg.on("console", lambda m: s.warns.append(m.text[:200]) if m.type == "warning" and ("GL_INVALID" in m.text or "THREE" in m.text) else None); return s


def xr(p):
    s = session(p, FULL); s.open_case(); s.wait(1500); pg = s.pg; n = [0]
    def shot(name):
        n[0] += 1; s.ev("(v) => document.body.classList.toggle('xrshot', v)", True); s.wait(150); pg.screenshot(path=os.path.join(OUT, f"xr-{n[0]:02d}-{name}.png")); s.ev("document.body.classList.remove('xrshot')")
    st = lambda: s.ev(X + ".state()")
    def aim(at, hand="right", sweep=0, settle=450): s.ev(AIM, [hand, at, sweep]); s.wait(settle)
    def pull(hand="right", hold=250, settle=600): s.ev(TRIG, [hand, 1]); s.wait(hold); s.ev(TRIG, [hand, 0]); s.wait(settle)
    def select(at, hand="right", **kw): aim(at, hand); pull(hand, **kw)
    held = lambda: s.ev("__ov.hands.held && __ov.hands.held.id")
    def hold_on(at, secs, hand="right", mid=None):
        aim(at, hand); h = s.ev("__ov.hands.pointed() && __ov.hands.pointed().id"); s.ev(TRIG, [hand, 1]); s.wait(int(secs * 500)); m = mid() if mid else None; s.wait(int(secs * 500)); s.ev(TRIG, [hand, 0]); s.wait(700); return h, m
    def look(at): s.ev(HEADTO, at); s.wait(400)

    pg.locator('#caseHud [data-xr]').click(); s.wait(300); pg.locator('#xrCard [data-go]').click(); pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=20000); s.wait(2500)
    # test setup: the head tipped down toward the cart top, as a person looks at it
    b0 = bstate(s); select("cart:drugs", settle=1200); fg = st(); b = bstate(s); cart = b["cart"]; look([cart[0], cart[1] + 0.2, cart[2]]); shot("headset-at-the-bed-cart-top-laid-out")
    ok("xr: the cart top is laid out by itself in a headset (since 11 Dec 2026: js/xr.js benchOut; before, only a select on the machine's drug drawer did it); a select on the drug drawer leaves it laid out (17 vials, 4 empty syringes: one of each size, another put out when one is taken; a blank label), opens no flat sheet and gives no flat-panel notice", b0["open"] and b["open"] and len(b["vials"]) == 17 and sum(1 for r in rows(s).values() if r["blank"]) == 4 and b["labels"] == 1 and s.ev("document.getElementById('orKit').hidden") and "flat panel" not in fg["notice"] and s.ev("__ov.hands.last.id") == "cart:drugs", json.dumps({"cart": b["cart"], "notice": fg["notice"], "open": [b0["open"], b["open"]], "vials": len(b["vials"]), "blank": sum(1 for r in rows(s).values() if r["blank"]), "labels": b["labels"], "last": s.ev("__ov.hands.last.id"), "cam": s.ev("__ov.world.camera.getWorldPosition(__ov.world.camera.position.clone()).toArray().map(v => +v.toFixed(2))")}))

    # ---- the draw, by controller ray
    select("syr:sb3"); s.wait(300); h1 = held(); GRIPJS = "(() => { const T = __ov.hands.held, h = __ov.hands.hand; return T && T.obj.parent === h && h.parent !== __ov.world.camera ? T.obj.getWorldPosition(h.position.clone()).distanceTo(h.getWorldPosition(h.position.clone())) : null; })()"
    grip = s.ev(GRIPJS)
    for _ in range(24):      # the take settles the syringe into the hand over about 0.2 s of FRAME time: wait on the condition (near the grip), not on a fixed sleep (the 3080 read 0.94 m after a fixed 500 ms)
        if grip is not None and grip < 0.4: break
        s.wait(250); grip = s.ev(GRIPJS)
    # carried by a controller (the hand group rides it, not the head), and where the syringe is, from it (m)
    aim("dock:Midazolam"); ring = [q["id"] for q in s.ev("__ov.hands.marks().map(q => ({ id: q.id }))")]; shot("syringe-in-hand-vial-ringed"); pull(settle=900); r1 = rows(s)["sb3"]
    ok("xr: the ray takes an empty 10 mL syringe (it rides the controller's grip); the vials are ringed while the hand is full, and a select on the midazolam vial docks it", h1 == "syr:sb3" and grip is not None and grip < 0.4 and "dock:Midazolam" in ring and r1["docked"] == "Midazolam" and held() is None, json.dumps({"held": h1, "grip_m": grip, "docked": r1["docked"], "rings": len(ring)}))
    def mid_shot(): shot("syringe-docked-part-drawn"); return rows(s)["sb3"]
    h, m = hold_on("draw:sb3", 3.4, mid=mid_shot); r2 = rows(s)["sb3"]; s.wait(800); r3 = rows(s)["sb3"]; rec = s.ev(SYR, "sb3"); vl = vial(s, "Midazolam"); V = r2["volMl"]; sel = None
    ok("xr: the trigger held on the plunger draws at a steady rate and releasing stops: V mL (0.1) is drawn, the record has midazolam with mg = V x 1 mg/mL, the vial is down by V", h == "draw:sb3" and V and 1.5 < V < 4.5 and tenths(V) and r3["volMl"] == V and m and 0 < m["volMl"] < V and rec and rec["drug"] == "Midazolam" and close(rec["totalMg"], V, 1e-9) and close(vl["leftMl"], 20 - V, 1e-6), json.dumps({"V": V, "mid": m and m["volMl"], "rec": rec, "vial": vl["leftMl"]}))
    ok("xr: unlabelled, its readout beside the syringe names no drug and shows the volume to 0.1 mL", rec["unlabelled"] and r2["readout"][0] == "UNLABELLED" and r2["readout"][1] == f"{V:.1f} mL" and s.ev("__ov.world.scene.getObjectByName('readouts').children.filter(o => o.visible).length") >= 1, json.dumps(r2["readout"]))
    select("lbl:0"); hl = held(); select("tag:sb3", settle=800); r4 = rows(s)["sb3"]; rec2 = s.ev(SYR, "sb3"); shot("labelled-syringe")
    ok("xr: a blank label taken with the ray and put on the barrel with another select: the syringe is labelled from the vial it was drawn from, and the readout reads its drug, mL and mg", hl == "lbl:0" and not rec2["unlabelled"] and rec2["label"] == f"Midazolam {V:g} mg" and r4["readout"] == ["Midazolam", f"{V:.1f} mL", f"{V:g} mg"], json.dumps({"label": rec2["label"], "readout": r4["readout"], "cam": s.ev("__ov.world.camera.getWorldPosition(__ov.world.camera.position.clone()).toArray().map(v => +v.toFixed(2))")}))
    # ---- to the port and push (from the head of the bed: the port is within reach)
    select(s.ev(TIPPT, "sb3"), settle=800); off = held(); look("ivport"); aim("ivport"); pull(settle=1200); k1 = s.ev(K + ".state()"); s.wait(1500); m0 = s.ev(SNAP, "midazolamCe"); bis0 = s.ev(SNAP, "bis")
    ok("xr: a select on the docked syringe takes it off the vial; a select on the IV port connects it", off == "syr:sb3" and k1["onPort"] == "sb3", json.dumps({"held": off, "onPort": k1["onPort"], "cam": s.ev("__ov.world.camera.getWorldPosition(__ov.world.camera.position.clone()).toArray().map(v => +v.toFixed(2))")}))
    aim(s.ev(PUSHPT, "sb3")); dbg = {"pointed": s.ev("__ov.hands.pointed() && __ov.hands.pointed().id"), "held0": held(), "w0": s.ev("__ov.hands.where('push:sb3')")}; s.ev(TRIG, ["right", 1]); s.wait(1600); dbg["held1"] = held(); dbg["last"] = s.ev("__ov.hands.last"); dbg["xh"] = s.ev("__ovxr.xrHands.state().map(q => [q.hand, q.mode, q.kind])"); shot("pushing-at-the-port"); s.wait(1600); s.ev(TRIG, ["right", 0]); s.wait(1200); g = s.ev(GIV, "sb3"); e = s.ev(ENG, "Midazolam"); recp = s.ev(SYR, "sb3"); s.wait(3500); m1 = s.ev(SNAP, "midazolamCe")
    ok("xr: the trigger held on the plunger pushes: the given list shows midazolam and its mg, the engine log holds the same mg, and the effect-site concentration rises", g and g["drug"] == "Midazolam" and 0.5 < g["totalMg"] < V and close(e, g["totalMg"], 1e-3) and close(g["totalMg"], recp["givenMg"], 1e-6) and m1 > m0 + 1e-6 and not g["unlabelled"], json.dumps({"given_mg": g and g["totalMg"], "engine_mg": e, "ce": [m0, m1], "where": s.ev("__ov.hands.where('push:sb3')"), "cam": s.ev("__ov.world.camera.getWorldPosition(__ov.world.camera.position.clone()).toArray()"), "k": {q: s.ev(K + ".state()").get(q) for q in ("onPort", "head")}, "dbg": dbg}))
    s.ev("(() => { const C = __ov.periop.case; for (const a of ['spo2', 'ecg', 'nibp']) C.act(a); C.speed = 8; })()"); s.wait(10000); s.ev("__ov.periop.case.speed = 1"); bis1 = s.ev(SNAP, "bis"); look(s.ev(MONPT)); shot("monitor-after-the-push")
    ok("xr: and the engine's state moved after the push (bispectral index below where it was)", bis1 < bis0 - 0.05, json.dumps({"before": round(bis0, 2), "after": round(bis1, 2)}))
    # ---- capacity in XR (3 mL syringe)
    select(s.ev(TIPPT, "sb3"), settle=800); s.ev("__ov.hands.back()"); s.wait(500)
    select("syr:sb1"); select("dock:Fentanyl", settle=900); hold_on("draw:sb1", 8.0); rc = rows(s)["sb1"]; said = s.ev("__ov.periop.case.said.slice(-3).map(q => q.text)")
    ok("xr: the capacity limit holds with the ray too: the 3 mL syringe held back 8 s stops at 3.0 mL (fentanyl: 0.15 mg) and says it is full", close(rc["volMl"], 3.0, 1e-9) and close(rc["totalMg"], 0.15, 1e-9) and any("full" in q for q in said), json.dumps({"V": rc["volMl"], "said": said}))
    # ---- an unlabelled syringe, by tracked hands (pinch): take, dock, hold, off, port, push
    s.ev("__iwer.primaryInputMode = 'hand'"); s.wait(900)
    select("syr:sb2"); select("dock:Propofol", settle=900); hold_on("draw:sb2", 2.6); ru = rows(s)["sb2"]; recu = s.ev(SYR, "sb2"); shot("hand-drawn-unlabelled")
    ok("xr, tracked hands: a pinch takes the 5 mL syringe, a pinch docks it on the propofol vial, a held pinch on the plunger draws V mL (mg = V x 10 mg/mL) and the syringe is unlabelled", recu and recu["drug"] == "Propofol" and 1 < recu["volMl"] <= 3.8 and close(recu["totalMg"], recu["volMl"] * 10, 1e-9) and recu["unlabelled"] and st()["sources"][0]["kind"] == "hand", json.dumps(recu))
    select(s.ev(TIPPT, "sb2"), settle=800); look("ivport"); aim("ivport"); pull(settle=1200); p0 = s.ev(SNAP, "propofolCe"); aim(s.ev(PUSHPT, "sb2")); s.ev(TRIG, ["right", 1]); s.wait(3000); s.ev(TRIG, ["right", 0]); s.wait(1500)
    g2 = s.ev(GIV, "sb2"); e2 = s.ev(ENG, "Propofol"); s.wait(3500); p1 = s.ev(SNAP, "propofolCe"); shot("unlabelled-pushed")
    ok("xr, tracked hands: pushing the unlabelled syringe gives the engine the propofol that is in it (given list, engine log, effect-site concentration up); the record says unlabelled", g2 and g2["drug"] == "Propofol" and g2["totalMg"] > 5 and close(e2, g2["totalMg"], 1e-3) and p1 > p0 + 1e-6 and g2["unlabelled"], json.dumps({"given": g2, "engine_mg": e2, "ce": [p0, p1], "onPort": s.ev(K + ".state().onPort"), "held": held(), "last": s.ev("__ov.hands.last"), "said": s.ev("__ov.hands.said")}))
    ok("xr: no page errors and no graphics errors", not s.errs and not [w for w in s.warns if "GL_INVALID" in w], json.dumps((s.errs + s.warns)[:4]))
    s.b.close()


with sync_playwright() as p:
    for fn in ((flat, xr) if not ONLY else ((flat,) if ONLY == "flat" else (xr,))):
        try: fn(p)
        except Exception as e:
            import traceback; traceback.print_exc(); ok(f"{fn.__name__}: the run completed", False, repr(e)[:400])
good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "xr_drugs_check.json"), "w"), indent=1)
print(f"xr_drugs_check: {good} of {len(R)} pass (EMULATED; no XR device)"); sys.exit(0 if good == len(R) else 1)
