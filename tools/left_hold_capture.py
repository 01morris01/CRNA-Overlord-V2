"""left_hold_capture.py: pictures of the left hand steadying the tracheal tube at the mouth (world/js/or_tube.js `leftOnTube`,
pose `ett_hold_left` in assets/models/hands/arms.json), on an EMULATED phone, upright and on its side.

   PYTHONPATH=$PWD/tools uv run -q --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/left_hold_capture.py OUT ACCOUNT.json PORT [device]

For each device the tube is put in by hand (tools/airway_drive.py: real touches on the picture), then a picture is saved at:
  01 blade-out          the laryngoscope just drawn out and still carried (the right hand still has the tube)
  02 laid-down          the laryngoscope laid down: the left hand on the tube at the mouth
  03 syringe-on-pilot   the syringe on the pilot balloon
  04 cuff-up            after the cuff has been filled
  05 stylet-out         the stylet taken out
  06 circuit-on         the breathing circuit on the tube's connector
and OUT/left-hold.json records, per picture, what handshow says of each arm (asked pose, shown, ok, wrist angles).

It makes pictures and a record; it asserts nothing. Where the hand lies on the tube and face is an engineering assumption
(see tools/props/hands/arm_airway.py `ett_hold_left`): it needs faculty review. Emulation only, not a real device."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from airway_drive import Airway, TK

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8291"; ONLY = sys.argv[4] if len(sys.argv) > 4 else ""; os.makedirs(OUT, exist_ok=True)
DEVICES = {"portrait-390x844-miller": (390, 844, 3, "air:scope:miller"), "landscape-871x553-mac": (871, 553, 3, "air:scope")}
REC = {}


def capture(p, tag, w, h, dpr, which):
    s = Session(p, PORT, ACC, tag, w, h, dpr=dpr, mobile=True); s.open_case(); s.wait(2000); a = Airway(s); n = [0]
    def shot(name, settle=900):
        s.wait(settle); n[0] += 1; f = f"{tag}-{n[0]:02d}-{name}.png"; s.pg.screenshot(path=os.path.join(OUT, f)); q = a.tk()
        REC[f] = {"hands": q.get("hands"), "held": a.held(), "scope": q["scope"]["where"], "tube": {k: q["tube"].get(k) for k in ("where", "state", "depthCm")}, "cuffMl": q.get("cuffMl"), "styletIn": q.get("styletIn")}
        print(f, json.dumps(REC[f]), flush=True)
    a.induce(); a.blade_in(which=which); a.tube_in(); a.blade_out(); shot("blade-out")
    a.put_back(); shot("laid-down", 1500)
    a.take("air:syringe"); a.use("air:syringe@pilot"); shot("syringe-on-pilot")
    a.hold("air:cuff", 700); shot("cuff-up")
    a.use("air:stylet"); shot("stylet-out")
    a.take("air:circuit"); a.use("air:circuit@tube"); shot("circuit-on", 1500)
    REC[tag + " errors"] = s.errs; s.b.close()


with sync_playwright() as p:
    for tag, (w, h, dpr, which) in DEVICES.items():
        if ONLY and ONLY not in tag: continue
        capture(p, tag, w, h, dpr, which)
json.dump(REC, open(os.path.join(OUT, "left-hold.json"), "w"), indent=1)
