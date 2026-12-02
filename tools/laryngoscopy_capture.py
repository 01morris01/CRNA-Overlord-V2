"""laryngoscopy_capture.py: review pictures and videos of the hands-on laryngoscopy, made by real touch drags on an EMULATED phone.

   uv run --with playwright python tools/laryngoscopy_capture.py OUT ACCOUNT.json PORT [stills|videos] [part of one video's name]

Stills (PNG at the device's own pixels, ratio 3): each stage from the operator's eye, for both blades and both phone sizes, with the kit's state at each
picture in captures.json. Videos (Playwright's recording, then ffmpeg to H.264 when it is installed): a complete manual attempt with each blade, and an
oesophageal passage with its recovery. Everything is driven through tools/airway_drive.py; TEST SETUP is the induction and the ventilator switched on
through the case's own calls, and the clock's speed. Not a real device; not an acceptance of anything."""
import json, os, subprocess, shutil, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from airway_drive import Airway

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3]; WHAT = sys.argv[4] if len(sys.argv) > 4 else "all"; PICK = sys.argv[5] if len(sys.argv) > 5 else ""; os.makedirs(OUT, exist_ok=True)
DEVICES = {"portrait-390x844": (390, 844), "landscape-871x553": (871, 553)}; BL = {"mac": "air:scope", "miller": "air:scope:miller"}; CAP = {}
VENT = "__ov.periop.case.vent({ mode: 1, setTidalVolume: 500, setRespiratoryRate: 12 })"


def keep(a, q=None):
    q = q or a.tk(); return {"scope": {k: q["scope"][k] for k in ("blade", "depth", "x", "lift", "lever", "heldState")}, "blade": {k: q["blade"][k] for k in ("contact", "teeth", "epiglottis", "larynx", "head")}, "tube": {k: q["tube"][k] for k in ("state", "depthCm", "aimPad", "cuffBelowFoldsCm", "tipToCarinaCm", "heldState")}, "view": q["view"] and {"px": q["view"]["px"], "seen": q["view"]["seen"]}, "elm": q["elm"]}


def stills(p, dev, w, h, kind):
    tag = f"{dev}-{kind}"; s = Session(p, PORT, ACC, tag, w, h, dpr=3, mobile=True); s.open_case(); s.wait(2000); a = Airway(s); a.induce(); n = [0]
    def shot(name):
        s.wait(700); n[0] += 1; f = f"{tag}-{n[0]:02d}-{name}.png"; s.pg.screenshot(path=os.path.join(OUT, f)); CAP[f] = keep(a); print(f, flush=True)
    a.take(BL[kind]); a.to_mouth("scope"); shot("blade-at-the-lips"); q = a.tk()
    a.blade(m=q["scope"]["seatM"] * 0.55); shot("in-short-of-engagement"); a.lift(0.03); shot("short-lifted-tongue-only"); a.lift(-0.031, until=lambda q: q["scope"]["lift"] <= 0.001)
    a.blade(m=0.08, until=lambda q: q["scope"]["depth"] >= 0.995, step_px=3); shot("at-depth-still-at-the-right"); a.blade(across_m=0.02, until=lambda q: q["scope"]["x"] >= -0.0005); q = a.tk(); a.blade(m=(1 - q["scope"]["depth"]) * q["scope"]["seatM"], step_px=2); shot("engaged-no-lift")
    a.lift(0.04, until=lambda q: q["scope"]["lift"] >= 0.5); shot("engaged-half-lift"); a.lift(0.04, until=lambda q: q["scope"]["lift"] >= 0.99); shot("engaged-full-lift"); a.closer(); shot("closer-look-full-lift"); a.pressure(); shot("closer-look-with-external-pressure"); a.pressure(); a.closer()
    a.tube(0.2, until=lambda q: q["tube"]["inMouth"]); shot("tube-at-the-mouth-not-aimed"); a.aim(*a.tk()["geometry"]["glottisAim"]); a.tube(0.2, until=lambda q: q["tube"]["depthCm"] >= 9); shot("tube-aimed-9cm")
    a.tube(0.2, until=lambda q: q["tube"]["state"] == "between_folds", step_px=3); shot("tip-between-the-folds"); a.closer(); shot("closer-look-tip-between-the-folds"); a.closer(); a.tube(0.2, until=lambda q: q["tube"]["state"] == "cuff_at_folds" and q["tube"]["depthCm"] >= 17, step_px=3); shot("cuff-at-the-folds")
    a.tube(0.2, until=lambda q: q["tube"]["depthCm"] >= 21.5, step_px=3); shot("cuff-below-the-folds")
    s.pg.click('#caseHud [data-view="side"]'); s.wait(1200); shot("from-the-bedside"); s.pg.click('#caseHud [data-view="patient"]'); s.wait(1300)
    a.lift(-0.09); shot("levering-on-the-teeth"); print(tag, "errors", s.errs[:3]); s.b.close()


def wrong_stills(p, dev, w, h):
    tag = f"{dev}-wrong"; s = Session(p, PORT, ACC, tag, w, h, dpr=3, mobile=True); s.open_case(); s.wait(2000); a = Airway(s); a.induce(); n = [0]
    def shot(name):
        s.wait(700); n[0] += 1; f = f"{tag}-{n[0]:02d}-{name}.png"; s.pg.screenshot(path=os.path.join(OUT, f)); CAP[f] = keep(a); print(f, flush=True)
    a.blade_in(lift=0.0); a.tube(0.2, until=lambda q: q["tube"]["inMouth"]); a.aim(*a.tk()["geometry"]["glottisAim"]); a.tube(0.25, until=lambda q: bool(q["tube"]["blocked"])); shot("blocked-by-the-unelevated-epiglottis")
    a.tube(-0.3, until=lambda q: q["tube"]["depthCm"] < 2); a.lift(0.04, until=lambda q: q["scope"]["lift"] >= 0.99); a.aim(0, 0); a.tube(0.3, until=lambda q: q["tube"]["depthCm"] >= 21); shot("not-aimed-posterior-passage")
    a.tube(-0.3, until=lambda q: q["tube"]["depthCm"] < 2); a.aim(*a.tk()["geometry"]["glottisAim"]); a.tube(0.4, until=lambda q: q["tube"]["state"].startswith("mainstem")); a.tube(0.01); shot("advanced-too-far")
    a.tube(-0.4, until=lambda q: not q["tube"]["inMouth"]); a.put_back(); a.blade(m=0.05); shot("mac-pushed-past-the-vallecula"); print(tag, "errors", s.errs[:3]); s.b.close()


def video(p, name, w, h, fn):
    vd = os.path.join(OUT, "_video_" + name); os.makedirs(vd, exist_ok=True); s = Session(p, PORT, ACC, name, w, h, dpr=2, mobile=True, video_dir=vd); s.open_case(); s.wait(1500); a = Airway(s, step_ms=30); a.induce(); t0 = a.sn()["t"]; fn(s, a); s.wait(1500); CAP[name + ".mp4"] = {"attempts": a.tk()["record"]["attempts"], "end": a.sn(), "errors": s.errs[:3]}
    path = s.close(); dst = os.path.join(OUT, name + ".webm"); shutil.move(path, dst); shutil.rmtree(vd, ignore_errors=True)
    if shutil.which("ffmpeg"):
        mp4 = os.path.join(OUT, name + ".mp4"); r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", dst, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", mp4])
        if r.returncode == 0 and os.path.getsize(mp4) > 10000: os.remove(dst)
    print(name, CAP[name + ".mp4"]["attempts"], flush=True)

def speed(s, n): s.pg.click(f'#caseHud [data-speed="{n}"]'); s.wait(150)
def confirm(s, a):
    s.ev(VENT); s.pg.click('#caseHud [data-view="monitor"]'); speed(s, 4)
    for _ in range(60):
        q = a.sn(); s.wait(250)
        if q["capno"] and q["etco2"] > 5: break
    speed(s, 1); s.wait(2500); s.pg.click('#caseHud [data-view="patient"]'); s.wait(1500)
def full(which):
    def run(s, a): a.blade_in(which=which); s.wait(600); a.tube_in(); s.wait(600); a.blade_out(); a.put_back(); a.finish(); a.wait_engine(); confirm(s, a)
    return run
def eso(s, a):
    a.blade_in(); s.wait(500); a.tube(0.2, until=lambda q: q["tube"]["inMouth"]); a.tube(0.4, until=lambda q: q["tube"]["depthCm"] >= 21.5); s.wait(600); a.blade_out(); a.put_back(); a.finish(); s.ev(VENT); s.pg.click('#caseHud [data-view="monitor"]'); speed(s, 4); s.wait(6000); speed(s, 1); s.pg.click('#caseHud [data-view="patient"]'); s.wait(1200)
    a.take("air:circuit"); a.use("air:circuit@mask"); a.take("air:syringe"); a.use("air:syringe@pilot"); a.hold("air:cuff", 2200); a.drag_by(0, 400, until=lambda q: not q["tube"]["inMouth"]); a.put_back(); s.wait(800)
    a.take("air:mask"); a.use("air:mask@face"); s.wait(700); a.hold("air:bag", 900); a.hold("air:bag", 900); a.hold("air:bag", 900); a.take("air:mask"); a.put_back(); a.intubate(); confirm(s, a)


with sync_playwright() as p:
    if WHAT in ("all", "stills"):
        for dev, (w, h) in DEVICES.items():
            for kind in ("mac", "miller"):
                try: stills(p, dev, w, h, kind)
                except Exception as e: print("FAILED", dev, kind, repr(e)[:300])
            try: wrong_stills(p, dev, w, h)
            except Exception as e: print("FAILED", dev, "wrong", repr(e)[:300])
    if WHAT in ("all", "videos"):
        for name, w, h, fn in [("1-macintosh-complete-attempt-portrait", 390, 844, full("air:scope")), ("2-miller-complete-attempt-landscape", 871, 553, full("air:scope:miller")), ("3-esophageal-passage-and-recovery-portrait", 390, 844, eso)]:
            if PICK and PICK not in name: continue
            try: video(p, name, w, h, fn)
            except Exception as e: print("FAILED", name, repr(e)[:300])
json.dump(CAP, open(os.path.join(OUT, f"captures-{WHAT}{("-" + PICK) if PICK else ""}.json"), "w"), indent=1)
