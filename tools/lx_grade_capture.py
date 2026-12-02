"""lx_grade_capture.py: review pictures of the laryngeal view at each grade the rendered frame maps to, and of what each manoeuvre does to it.

   uv run --with playwright --with numpy --with pillow python tools/lx_grade_capture.py OUT ACCOUNT.json PORT [stills|videos|all] [mac|miller] [landscape|portrait]

Everything is reached by real touch drags on the operator's controls on an EMULATED phone (tools/airway_drive.py, tools/lx_grade_drive.py): the
blade is advanced, carried across, lifted, levered and pushed on by BLADE and LIFT, and the assistant's pressure is the assistant's button. Nothing
sets the kit's state. At every pose: the screen as it is (PNG at device pixels, ratio 3); the same frame with the page's controls and text hidden
and cropped to the operator's picture (clean/); the identity picture the counts were made from (identity/, colours in lx_grade_drive.PALETTE); and
in manifest.json the blade's place, the counts, the fractions and the grade that js/airway_model.js gradeFromView read from them.

TEST SETUP, said as such: the induction drugs through the case's own calls; the clock at 8x until the engine's train-of-four ratio is 0.7 or less
(so the glottis is drawn relaxed in every picture); the page's own controls hidden by a style for the clean copy of each picture.
The grade is never on the screen: the videos' captions are put on afterwards by ffmpeg, in a strip added under the picture.
Not a real device. Nothing here signs anything off, and the mapping from picture to grade is provisional and unreviewed."""
import json, os, random, shutil, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont
from hands_drive import Session
from airway_drive import Airway, TK
import lx_grade_drive as G

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3]; WHAT = sys.argv[4] if len(sys.argv) > 4 else "all"; ONLY_BLADE = sys.argv[5] if len(sys.argv) > 5 else ""; ONLY_DEV = sys.argv[6] if len(sys.argv) > 6 else ""
for d in ("", "identity", "clean"): os.makedirs(os.path.join(OUT, d), exist_ok=True)
DEVICES = {"landscape-871x553": (871, 553), "portrait-390x844": (390, 844)}; MAN = []
LABEL = {"mac": "Macintosh", "miller": "Miller"}
# where on the LIFT each grade was found on this figure (tools/lx_grade_check.py finds them again by search; here they are only where to stop for a picture)
LIFT_FOR = {"mac": {"3": 0.15, "2b": 0.45, "2a": 0.78, "1": 1.0}, "miller": {"3": 0.15, "2b": 0.45, "2a": 0.64, "1": 1.0}}
HIDE = """(on) => { const c = document.querySelector('canvas'); let st = document.getElementById('lxCaptureHide'); if (!on) { if (st) st.remove(); return; }
  const keep = new Set(); for (let e = c; e; e = e.parentElement) keep.add(e); for (const e of document.body.querySelectorAll('*')) if (!keep.has(e)) e.setAttribute('data-lxhide', ''); for (const e of keep) e.removeAttribute('data-lxhide');
  st = document.createElement('style'); st.id = 'lxCaptureHide'; st.textContent = '[data-lxhide] { visibility: hidden !important; }'; document.head.appendChild(st); }"""


class Cap:
    def __init__(self, p, dev, kind):
        w, h = DEVICES[dev]; self.dev, self.kind, self.tag = dev, kind, f"{dev}-{kind}"; self.s = s = Session(p, PORT, ACC, self.tag, w, h, dpr=3, mobile=True); s.open_case(); s.wait(2000); self.a = a = Airway(s); a.induce(); self.tof = G.relaxed(a); self.n = 0
        a.take(G.BL[kind]); a.to_mouth("scope"); q = a.tk(); self.seat = q["scope"]["seatM"]; self.path = q["scope"]["pathM"]
        r = G.reference(a); self.ref = r["reference"]; G.identity_image(r["picture"])[0].save(os.path.join(OUT, "identity", f"{self.tag}-00-reference-fully-exposed.png"))
        MAN.append({"file": None, "identity": f"identity/{self.tag}-00-reference-fully-exposed.png", "device": dev, "blade": kind, "sequence": "reference", "label": "the reference: the lining alone, epiglottis fully lifted, nothing in the mouth (what each fraction is taken against)", "counts": self.ref, "tofRatio": self.tof})
    def shot(self, seq, name, how, closer=False):
        """One pose: the screen, the clean crop, the identity picture, the counts and the grade. `closer`: also the "Closer look (magnified)" of the same pose."""
        a, s = self.a, self.s; self.n += 1; base = f"{self.tag}-{self.n:02d}-{seq}-{name}"; v = G.view(a); r = G.row(a, v); img, recount = G.identity_image(v["picture"])
        s.pg.screenshot(path=os.path.join(OUT, base + ".png")); img.save(os.path.join(OUT, "identity", base + "-identity.png"))
        rect = a.tk()["operator"]["rect"]; s.ev(HIDE, True); s.wait(120); tmp = os.path.join(OUT, "clean", base + ".full.png"); s.pg.screenshot(path=tmp); s.ev(HIDE, False)
        im = Image.open(tmp); im.crop((int(rect["x0"] * 3), int(rect["y0"] * 3), int(rect["x1"] * 3), int(rect["y1"] * 3))).save(os.path.join(OUT, "clean", base + "-clean.png")); os.remove(tmp)
        e = dict(r, file=base + ".png", clean=f"clean/{base}-clean.png", identity=f"identity/{base}-identity.png", device=self.dev, sequence=seq, label=name.replace("-", " "), manipulation=how, countsFromSavedIdentityPicture=recount, identityMatchesCounts=recount == r["px"], reference=self.ref, closer=None)
        if closer:
            a.closer(); s.wait(500); s.pg.screenshot(path=os.path.join(OUT, base + "-closer.png")); e["closer"] = base + "-closer.png"; e["closerGrade"] = (G.view(a, 200)["view"] or {}).get("grade"); a.closer(); s.wait(300)
        MAN.append(e); print(G.short(r), "|", base, flush=True); return r
    def close(self): print(self.tag, "errors", self.s.errs[:3], flush=True); self.s.b.close()


def landscape(p, dev, kind):
    c = Cap(p, dev, kind); a, seat, L, B = c.a, c.seat, c.path, LABEL[kind]; LF = LIFT_FOR[kind]
    # shallow insertion: the blade in to six tenths of the way to where it lifts from, carried to the middle
    G.depth_to(a, seat * 0.6); G.x_to(a, 0.0); c.shot("shallow", "no-lift", "BLADE: advanced to 0.6 of the way to this blade's seat, carried to the middle; no lift")
    G.lift_to(a, 1.0); c.shot("shallow", "full-lift", "LIFT: full lift along the handle, the blade still short"); G.lift_to(a, 0.0)
    # inadequate tongue displacement: at the seat's depth but never carried across (it is where it went in, at the right)
    G.x_to(a, -0.010); G.depth_to(a, seat); c.shot("tongue", "not-carried-across-no-lift", "BLADE: advanced to the seat's depth where it went in, 10 mm to the patient's right of the middle; not carried across; no lift", closer=True)
    G.lift_to(a, 1.0); c.shot("tongue", "not-carried-across-full-lift", "LIFT: full lift with the blade still at the right")
    G.x_to(a, -0.005); c.shot("tongue", "carried-half-way-full-lift", "BLADE sideways: carried half way to the middle (5 mm right of it), lift held")
    G.x_to(a, 0.0); G.depth_to(a, seat); G.lift_to(a, 1.0)
    # appropriate engagement with full lift; then the lift let down in steps, the assistant's pressure off and on at each
    c.shot("lift", "100", "BLADE: carried to the middle at the seat (" + ("the vallecula" if kind == "mac" else "under the epiglottis") + "); LIFT: full", closer=True)
    G.pressure(a, True); c.shot("pressure", "lift-100-on", "the assistant's button pressed: external pressure on the larynx (assisted)", closer=True); G.pressure(a, False)
    for lv in (0.9, LF["2a"], 0.6, LF["2b"], 0.3):
        G.lift_to(a, lv, tol=0.008); c.shot("lift", "%03d" % round(lv * 100), "LIFT let down to %.2f of full, the blade at its seat" % lv, closer=lv in (LF["2a"], LF["2b"]))
        G.pressure(a, True); c.shot("pressure", "lift-%03d-on" % round(lv * 100), "the assistant's button pressed at this lift"); G.pressure(a, False)
    for lv in (LF["3"], 0.0):
        G.lift_to(a, lv, tol=0.008); c.shot("lift", "%03d" % round(lv * 100), "LIFT let down to %.2f of full, the blade at its seat" % lv, closer=lv == LF["3"])
    # dental levering: with no lift, the LIFT control dragged on down rocks the handle back on the upper teeth
    for rad in (0.13, 0.26, 0.39): G.lever_to(a, rad); c.shot("lever", "%02d-hundredths-rad" % round(rad * 100), "LIFT dragged down past nothing: the handle rocked back %.2f rad on the upper teeth (no lift)" % rad)
    # excessive advancement: lifted again at the seat, then pushed on
    G.lift_to(a, 1.0); c.shot("deep", "at-the-seat-full-lift", "LIFT: full again at the seat (the picture before the blade is pushed on)")
    for fr, nm in ((1.08, "8-percent-past"), (1.18, "18-percent-past"), (9, "to-the-end-of-its-line")):
        G.depth_to(a, min(L, seat * fr)); c.shot("deep", nm + "-full-lift", "BLADE: advanced past the seat (%s), lift held full" % nm.replace("-", " "))
    G.lift_to(a, 0.0); c.shot("deep", "to-the-end-of-its-line-no-lift", "LIFT let down to nothing with the blade at the end of its line"); c.close()


def portrait(p, dev, kind):
    """The five grade examples only (plain and closer look)."""
    c = Cap(p, dev, kind); a, seat, LF = c.a, c.seat, LIFT_FOR[kind]
    G.depth_to(a, seat); c.shot("tongue", "not-carried-across-no-lift", "BLADE: advanced to the seat's depth where it went in, 10 mm to the patient's right of the middle; not carried across; no lift", closer=True)
    G.x_to(a, 0.0); G.depth_to(a, seat)
    for g in ("3", "2b", "2a", "1"): G.lift_to(a, LF[g], tol=0.008); c.shot("lift", "%03d" % round(LF[g] * 100), "BLADE at its seat in the middle; LIFT at %.2f of full" % LF[g], closer=True)
    c.close()


# ---- the two recordings: from the blade at the lips to the best view, by the controls; the grade is sampled in the page while it is recorded and captioned afterwards
SAMPLER = "(() => { window.__lxLog = []; window.__lxT = setInterval(() => { try { const q = " + TK + ".state(); __lxLog.push([performance.now(), q.view ? q.view.grade : null, q.scope.inMouth, q.blade.pastTeeth === undefined ? q.scope.pastTeeth : q.scope.pastTeeth, q.operator ? q.operator.zoom : false]); } catch (e) {} }, 100); })()"

def font(size):
    for f in ("/System/Library/Fonts/Helvetica.ttc", "/System/Library/Fonts/Supplemental/Arial.ttf"):
        if os.path.exists(f): return ImageFont.truetype(f, size)
    return ImageFont.load_default()

def strip(w, h, line1, lines, path):
    """The caption strip: the grade large, then the small lines, each wrapped to the strip's width."""
    im = Image.new("RGB", (w, h), (14, 16, 20)); d = ImageDraw.Draw(im); d.text((10, 6), line1, font=font(21), fill=(245, 245, 242)); f = font(12); y = 34
    for text in lines:
        cur = ""
        for word in text.split():
            if d.textlength((cur + " " + word).strip(), font=f) > w - 20: d.text((10, y), cur, font=f, fill=(170, 180, 186)); y += 15; cur = word
            else: cur = (cur + " " + word).strip()
        if cur: d.text((10, y), cur, font=f, fill=(170, 180, 186)); y += 15
    im.save(path)

def video(p, kind, dev):
    w, h = DEVICES[dev]; name = f"{'1' if kind == 'mac' else '2'}-{LABEL[kind].lower()}-view-from-worst-to-best-{dev.split('-')[0]}"; vd = os.path.join(OUT, "_video_" + kind); os.makedirs(vd, exist_ok=True)
    s = Session(p, PORT, ACC, name, w, h, dpr=2, mobile=True, video_dir=vd); t_page = time.monotonic(); s.open_case(); s.wait(1500); a = Airway(s, step_ms=34); a.induce(); tof = G.relaxed(a); phases = []
    def ph(text): phases.append((time.monotonic() - t_page, text))
    s.ev(SAMPLER); sync = (time.monotonic() - t_page, s.ev("performance.now()")); t0 = time.monotonic() - t_page
    ph("the blade taken up and its tip brought to the lips"); a.take(G.BL[kind]); a.to_mouth("scope"); q = a.tk(); seat = q["scope"]["seatM"]
    ph("BLADE: advanced along its line, where it went in at the right of the tongue"); G.depth_to(a, seat); s.wait(1200)
    ph("BLADE sideways: carried across to the middle"); G.x_to(a, 0.0); G.depth_to(a, seat); s.wait(1200)
    for lv in (0.15, 0.3, 0.45, 0.6, 0.7, 0.8, 0.9, 1.0): ph("LIFT along the handle: %d%% of the model's full travel" % round(lv * 100)); a.lift(0.04, until=lambda q: q["scope"]["lift"] >= lv - 0.006, step_px=1); s.wait(900)
    s.wait(800); ph("Closer look (magnified): the same pose"); a.closer(); s.wait(2600); t1 = time.monotonic() - t_page
    log = s.ev("window.__lxLog"); errs = s.errs[:3]; path = s.close(); raw = os.path.join(OUT, name + ".webm"); shutil.move(path, raw); shutil.rmtree(vd, ignore_errors=True)
    # captions: one strip per run of the same (grade, phase); times from the page's clock, brought to the recording's by the sync point
    off = sync[0] - sync[1] / 1000.0; ev = sorted([(t / 1000.0 + off, "g", g if (inm and past) else None) for t, g, inm, past, z in log] + [(t, "p", x) for t, x in phases]); segs = []; g = None; phs = ""
    for t, k, v in ev:
        if k == "g": g = v
        else: phs = v
        key = (g, phs)
        if not segs or segs[-1][2] != key: segs.append([t, None, key])
    for i, sg in enumerate(segs): sg[1] = segs[i + 1][0] if i + 1 < len(segs) else t1
    segs = [sg for sg in segs if sg[1] > t0 and sg[0] < t1 and sg[1] - sg[0] > 0.05]; H = 84 if w > 600 else 116; W = w + (w % 2); pngs = []
    for i, (ta, tb, (gr, phs)) in enumerate(segs):
        f = os.path.join(OUT, f"_cap_{kind}_{i}.png"); pngs.append(f)
        strip(W, H, ("view as rendered: grade %s" % gr) if gr else "blade not yet past the teeth: no grade", (["Yentis-Lee modification of Cormack-Lehane; provisional mapping, not faculty-reviewed."] if gr else []) + ["Now: " + phs, "Caption added after capture; it is not on the game's screen."], f)
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-ss", "%.2f" % t0, "-t", "%.2f" % (t1 - t0), "-i", raw]
    for f in pngs: cmd += ["-i", f]
    Hv = h + (h % 2); fc = [f"[0:v]pad={W}:{Hv + H}:0:0:color=0x0e1014[v0]"]
    for i, (ta, tb, _) in enumerate(segs): fc.append(f"[v{i}][{i + 1}:v]overlay=0:{Hv}:enable='between(t,{max(0, ta - t0):.2f},{tb - t0:.2f})'[v{i + 1}]")
    mp4 = os.path.join(OUT, name + ".mp4"); cmd += ["-filter_complex", ";".join(fc), "-map", f"[v{len(segs)}]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-r", "25", "-movflags", "+faststart", mp4]; r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode == 0 and os.path.getsize(mp4) > 10000: os.remove(raw)
    else: print("ffmpeg", r.stderr[-600:])
    for f in pngs: os.remove(f)
    MAN.append({"file": name + ".mp4", "device": dev, "blade": kind, "sequence": "recording", "seconds": round(t1 - t0, 1), "tofRatio": tof, "captions": [{"from": round(ta - t0, 2), "to": round(tb - t0, 2), "grade": k[0], "doing": k[1]} for ta, tb, k in segs], "gradesInOrder": [k for i, k in enumerate([sg[2][0] for sg in segs]) if i == 0 or k != segs[i - 1][2][0]], "errors": errs,
                "captionNote": "captions were added after capture by ffmpeg in a strip under the picture; the grade is never on the game's screen. Grade sampled in the page every 0.1 s from the kit's state (itself counted every 0.2 s)"})
    print(name, MAN[-1]["seconds"], MAN[-1]["gradesInOrder"], errs, flush=True)


with sync_playwright() as p:
    for kind in ("mac", "miller"):
        if ONLY_BLADE and kind != ONLY_BLADE: continue
        if WHAT in ("all", "stills"):
            for dev in DEVICES:
                if ONLY_DEV and ONLY_DEV not in dev: continue
                try: (landscape if dev.startswith("landscape") else portrait)(p, dev, kind)
                except Exception as e: print("FAILED", dev, kind, repr(e)[:400], flush=True)
        if WHAT in ("all", "videos"):
            try: video(p, kind, "portrait-390x844" if kind == "mac" else "landscape-871x553")
            except Exception as e: print("FAILED video", kind, repr(e)[:400], flush=True)
part = "-".join(x for x in (WHAT, ONLY_BLADE, ONLY_DEV) if x); json.dump(MAN, open(os.path.join(OUT, f"manifest-part-{part}.json"), "w"), indent=1)
