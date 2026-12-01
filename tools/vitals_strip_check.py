"""vitals_strip_check.py: the always-visible vitals during a case (js/vitals_strip.js), on EMULATED phones.

   uv run --with playwright python tools/vitals_strip_check.py OUT ACCOUNT.json PORT

Owner, 1 Dec 2026: "monitors aren't easy to read". The strip must show what the in-room monitor shows and nothing it would
not: a channel whose sensor is not on the patient reads "--". The expected values here are worked out from the case's own
record of which sensors are on (C.mon) and the engine's snapshot, not from the strip's code. Sensors are put on through the
case's own actions (test setup, said where it happens). Emulation only. Not a real device."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from ecg_drive import ecg_on      # the five ECG leads, put on by hand (world/js/or_ecg.js)

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8291"; os.makedirs(OUT, exist_ok=True); R = []
DEVICES = {"landscape-871x553": (871, 553), "landscape-844x390": (844, 390), "portrait-390x844": (390, 844)}
VK = "__ov.periop.kits.find(q => q.name === 'vitalsStrip')"
READ = """(() => { const el = document.getElementById('vitalsStrip'); if (!el || el.hidden) return { shown: false }; const v = {}; for (const ch of el.querySelectorAll('.vs-ch')) v[ch.querySelector('.vs-lbl').textContent.trim()] = { text: ch.querySelector('.vs-val').textContent.trim(), dim: ch.querySelector('.vs-lbl').classList.contains('vs-dim'), px: parseFloat(getComputedStyle(ch.querySelector('.vs-val')).fontSize), lpx: parseFloat(getComputedStyle(ch.querySelector('.vs-lbl')).fontSize) };
  const r = el.getBoundingClientRect(), hit = (sel) => [...document.querySelectorAll(sel)].filter((e) => { if (e === el || e.hidden || e.closest('[hidden]')) return false; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top; }).length;
  const over = {}; for (const sel of ['.mark', '#orKitBar', '#reachBar', '.hheld', '#wToast.on', '.soundcap', '#caseHud']) { const n = hit(sel); if (n) over[sel] = n; }
  const C = __ov.periop.case, s = C.runner.snapshot();
  let tapH = 0; { const cx = (r.left + r.right) / 2; let top = r.top; while (top > 0 && el.contains(document.elementFromPoint(cx, top - 2)) ) top -= 2; tapH = Math.round(r.bottom - top); }      /* the height a tap is taken over at the strip's middle (a slim row may reach above itself) */
  return { shown: true, v, tapH, rect: [r.left, r.top, r.right, r.bottom].map(Math.round), over, inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, mon: { ...C.mon }, snap: { hr: s.hr, spo2: s.spo2, etco2: s.etco2, rr: s.rr, capno: !!s.capnogramPresent, pulse: s.pulseSignal !== false } }; })()"""


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail) if detail else ""), flush=True)


def run(p, tag, w, h):
    s = Session(p, PORT, ACC, tag, w, h, dpr=3, mobile=True); s.open_case(); s.wait(2500); pg = s.pg
    a = s.ev(READ); pg.screenshot(path=os.path.join(OUT, f"{tag}-1-no-sensors.png"))
    ok(f"{tag}: in a running case the strip is shown, wholly on screen", a.get("shown") and a.get("inView"), json.dumps(a.get("rect")))
    ok(f"{tag}: before any sensor is on the patient every channel reads '--' with a dim label", a.get("shown") and all(c["text"].startswith("--") and c["dim"] for c in a["v"].values()) and not any(a["mon"].get(k) for k in ("spo2", "nibp", "ecg")), json.dumps({k: c["text"] for k, c in a.get("v", {}).items()}))
    ok(f"{tag}: numbers are at least 20 px (NIBP's pair at least 16), labels at least 10.5, and the strip takes taps over at least 44 px", a.get("shown") and all(c["px"] >= (16 if k == "NIBP" else 20) and c["lpx"] >= 10.5 for k, c in a["v"].items()) and a["tapH"] >= 44 and a["rect"][2] - a["rect"][0] >= 44, json.dumps({k: c["px"] for k, c in a.get("v", {}).items()}))
    ok(f"{tag}: the strip lies on none of the menu button, the machine bar, the in-reach row, the notice, the caption or the case panel", a.get("shown") and not a["over"], json.dumps(a.get("over")))
    s.ev("__ov.periop.case.act('spo2')"); s.wait(1500); b = s.ev(READ)      # test setup: the oximeter on, through the case's own action
    ok(f"{tag}: with the oximeter on, SpO2 and HR show the engine's values as the monitor rounds them, and NIBP, EtCO2 and RR still read '--'", b["mon"].get("spo2") and abs(int(b["v"]["SpO₂"]["text"]) - b["snap"]["spo2"]) <= 1 and abs(int(b["v"]["HR"]["text"]) - b["snap"]["hr"]) <= 2 and not b["v"]["SpO₂"]["dim"] and b["v"]["NIBP"]["text"].startswith("--") and b["v"]["EtCO₂"]["text"] == "--" and b["v"]["RR"]["text"] == "--", json.dumps({"strip": {k: c["text"] for k, c in b["v"].items()}, "engine": {k: round(v, 1) if isinstance(v, float) else v for k, v in b["snap"].items()}}))
    s.ev("(() => { const C = __ov.periop.case; C.act('nibp'); })()"); ecg_on(s.pg)      # test setup: the cuff and the leads
    for _ in range(40):
        c = s.ev(READ)
        if not c["v"]["NIBP"]["text"].startswith("--"): break
        s.wait(1000)
    ok(f"{tag}: with the cuff on, NIBP shows a pressure once the monitor has a reading", c["mon"].get("nibp") and "/" in c["v"]["NIBP"]["text"] and not c["v"]["NIBP"]["text"].startswith("--"), c["v"]["NIBP"]["text"])
    s.ev("__ov.hands.take('spo2probe')"); s.wait(800); d = s.ev(READ); pg.screenshot(path=os.path.join(OUT, f"{tag}-2-holding.png"))
    ok(f"{tag}: taking the probe off blanks SpO2 again, and with it in your hand the strip still lies on nothing", d["v"]["SpO₂"]["text"] == "--" and not d["over"], json.dumps({"spo2": d["v"]["SpO₂"]["text"], "over": d["over"]}))
    s.ev("__ov.hands.back()"); s.wait(600)
    r = s.ev(READ)["rect"]; pg.touchscreen.tap((r[0] + r[2]) / 2, (r[1] + r[3]) / 2); s.wait(900); big = s.ev("!!(__ov.monbig && __ov.monbig.open)"); pg.screenshot(path=os.path.join(OUT, f"{tag}-3-monitor.png"))
    ok(f"{tag}: a tap on the strip opens the full-screen monitor", big, str(big))
    ok(f"{tag}: no page errors", not s.errs, json.dumps(s.errs[:4]))
    s.b.close()


with sync_playwright() as p:
    for tag, (w, h) in DEVICES.items():
        try: run(p, tag, w, h)
        except Exception as e: ok(f"{tag}: the run completed", False, repr(e)[:300])
good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "vitals_strip_check.json"), "w"), indent=1)
print(f"vitals_strip_check: {good} of {len(R)} pass (EMULATED phone)"); sys.exit(0 if good == len(R) else 1)
