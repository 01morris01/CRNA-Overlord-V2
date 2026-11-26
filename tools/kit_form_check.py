"""kit_form_check.py: the hand-held drug kit in a running case, driven from the Drugs tab's own form, with the mouse free (mouseLook off).
     uv run --with playwright python3 tools/kit_form_check.py OUT_DIR tools/test-account.example.json [PORT]
   Needs the dev server:  python3 tools/dev_server.py PORT

Written on pilot/hands 24 Nov 2026 as kit_check.py; renamed when pilot/integration brought its own rewrite of kit_check.py
(captured mouse, endoscopy route), which is kept as is. This one complements it: the draw goes through the Drugs form and
clicks land where the pointer is. Test setup (said in tools/hands_drive.py): a fresh save with the throwaway account;
the bay-1 patient taken to the operating room by the app's own direct route; the preference mouseLook off so a click lands
where the pointer is; the stand beside the right arm set with world.standLook (walking is checked by movement_check.py).
Everything after that is real input: the Drugs tab's own form, clicks on the syringe and the port, the mouse button held on
the plunger, X to put it back.

What it checks: the syringe is drawn through the form and lands on the tray; it is picked up and the chip says what it holds;
the port accepts it; holding the plunger gives drug in parts while held and nothing after release; a second hold gives only
the new part; the case record equals what the engine was given; taking it off and pressing X puts it back on the tray,
partly used. It checks that this works and is recorded truthfully, not how it looks (tools/hands_check.py measures the arms;
tools/syringe_truth_check.py reads the syringe against the engine at every step).
Exit code: non-zero when any line fails."""
import sys, json, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session, results
OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8091"; R = []; os.makedirs(OUT, exist_ok=True)
def ok(name, cond, detail=""):
    R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:400]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:300] if detail else ""), flush=True)

with sync_playwright() as p:
    s = Session(p, PORT, ACC, "kit", 1280, 800); st0 = s.open_case()
    ok("a case is running and the drugs kit is mounted", s.ev("!!__ov.periop.case") and s.kit() is not None, json.dumps(s.kit()))
    s.worktop(); s.draw("Propofol", 200, "mg"); s.wait(700); said = s.ev("__ov.periop.case.lastSay")
    ok("the Drugs tab's form draws propofol 200 mg as 20 mL at 10 mg/mL (strength from the US label in data/world/formulary.json)", "drawn up" in said.lower() and "20 mL" in said, said)
    if st0: s.wait_gone(20000)
    s.wait(500); st = s.kit(); w = s.where("syr:s1"); s.shot(f"{OUT}/k01-worktop.jpg")
    ok("the drawn syringe is on the tray, not connected, with 20.0 mL in it", st and len(st["rows"]) == 1 and not st["rows"][0]["connected"] and abs(st["rows"][0]["left"] - 20) < 1e-6 and abs(w["at"][1] - 0.915) < 0.03, json.dumps({"kit": st, "at": w["at"]}))
    s.face("syr:s1"); w = s.press_at("syr:s1"); held = s.ev("__ov.hands.held && __ov.hands.held.id"); chip = s.pg.inner_text(".hheld") if s.pg.query_selector(".hheld:not([hidden])") else ""
    ok("clicking the syringe picks it up; the chip names the drug", held == "syr:s1" and "propofol" in chip.lower(), json.dumps({"where": [w["x"], w["y"]], "held": held, "chip": chip[:120]})); s.shot(f"{OUT}/k02-holding.jpg")
    port = s.where("ivport"); ok("the IV port is on the patient (right antecubital)", port and port.get("at") is not None and "antecubital" in port["label"], json.dumps(port))
    s.to_arm(); s.shot(f"{OUT}/k03-at-the-arm.jpg"); w = s.press_at("ivport"); st = s.kit()
    ok("clicking the port connects the syringe", st and st["onPort"] == "s1" and st["rows"][0]["connected"], json.dumps({"where": [w["x"], w["y"]], "kit": st})); s.wait(900); s.shot(f"{OUT}/k04-connected.jpg")
    r0 = s.rec("s1"); w = s.where("push:s1"); ok("the plunger can be reached once connected", w and w.get("usable") and r0["givenMg"] == 0, json.dumps(w))
    s.pg.mouse.move(w["x"], w["y"]); s.wait(400); hov = s.ev("__ov.hands.hover && __ov.hands.hover.id"); s.pg.mouse.down(); s.wait(3000); s.shot(f"{OUT}/k05-pushing.jpg"); s.pg.mouse.up(); s.wait(600)
    r1 = s.rec("s1"); s.wait(2000); r1b = s.rec("s1")
    ok("holding the plunger 3 s gives about 1.5 mL (15 mg) in several parts; the engine got exactly what the record says", hov == "push:s1" and 10 <= r1["givenMg"] <= 20 and r1["pushes"] >= 3 and abs(r1["engineMg"] - r1["givenMg"]) < 1e-6 and abs(r1["recordMg"] - r1["givenMg"]) < 1e-6, json.dumps({k: r1[k] for k in ("givenMg", "pushes", "engineMg", "recordMg")}))
    ok("after the button is released nothing more is given", r1b["givenMg"] == r1["givenMg"] and r1b["engineMg"] == r1["engineMg"], json.dumps({k: r1b[k] for k in ("givenMg", "engineMg")}))
    w = s.where("push:s1"); s.pg.mouse.move(w["x"], w["y"]); s.wait(300); s.pg.mouse.down(); s.wait(2000); s.pg.mouse.up(); s.wait(600); r2 = s.rec("s1"); part = r2["givenMg"] - r1b["givenMg"]
    ok("a second 2 s hold adds only the new part (about 10 mg); record and engine still agree", 6 <= part <= 14 and abs(r2["engineMg"] - r2["givenMg"]) < 1e-6, json.dumps({"second_part_mg": round(part, 3), "givenMg": r2["givenMg"], "engineMg": r2["engineMg"]}))
    ok("the case says what was pushed and what is left", "ml pushed" in r2["say"].lower() and "left" in r2["say"].lower(), r2["say"])
    w = s.press_at("syr:s1"); held = s.ev("__ov.hands.held && __ov.hands.held.id"); ok("clicking the syringe on the port takes it off into the hand", held == "syr:s1", json.dumps([w["x"], w["y"]]))
    s.pg.keyboard.press("x"); s.wait(900); st = s.kit(); held = s.ev("__ov.hands.held && __ov.hands.held.id")
    ok("X puts it back on the tray, partly used, not connected", held is None and st["rows"][0]["connected"] is False and st["onPort"] is None and 17 < st["rows"][0]["left"] < 18.8, json.dumps(st))
    s.worktop(); s.shot(f"{OUT}/k06-back-on-tray.jpg")
    ok("no page errors", not s.errs, json.dumps(s.errs[:6])); s.close()
sys.exit(0 if results(R, OUT + "/kit_check.json", "kit checks") else 1)
