"""hands_evidence.py: pictures and video of the syringe task from the RUNNING game, for the owner to judge.
     uv run --with playwright --with pillow python3 tools/hands_evidence.py OUT_DIR tools/test-account.example.json [PORT] [device ...]
   Needs the dev server (python3 tools/dev_server.py PORT) and ffmpeg.

For each device class it walks the task through the real UI (tools/hands_drive.py says what is test setup) and writes:
  stills/<device>-<n>-<stage>-3840x2160.png   the learner's view. Desktop: the picture itself, rendered at 3840x2160 (a
                                              1920x1080 window at pixel ratio 2). Phone and tablet: the EMULATED screen
                                              at its own pixel ratio, set unscaled-or-reduced on a 3840x2160 sheet with a
                                              caption saying so. Every still's size is read back and checked.
  raw/<device>-<n>-<stage>.png                the same screen, as captured.
  closeups/<device>-<n>-<stage>-<what>.png    desktop only: the same instant drawn from a DIAGNOSTIC camera placed near the
                                              fingers, the thumb, each wrist and each elbow, and behind the shoulders (not
                                              the learner's view; in first person no body is drawn, so the arms end at the sleeve).
  video/<device>-syringe-task.mp4             desktop and phone-portrait: the whole interaction, recorded by the browser.
  manifest.json                               every file with its pixel size, and the measurements at each still.
Phone and tablet runs are Chrome emulation on this computer, not devices."""
import sys, json, os, base64, subprocess, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont
from hands_drive import Session, SHOW, KIT
OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8291"; ONLY = sys.argv[4:]
for d in ("stills", "raw", "closeups", "video", "_vid"): os.makedirs(f"{OUT}/{d}", exist_ok=True)
DEV = {"desktop": (1920, 1080, 2, False), "tablet-landscape": (1180, 820, 2, True), "tablet-portrait": (820, 1180, 2, True), "phone-landscape": (844, 390, 3, True), "phone-portrait": (390, 844, 3, True)}
MAN = {"made": "tools/hands_evidence.py", "note": "phone and tablet sizes are EMULATED in Chrome on this computer", "files": [], "stages": {}}
FONT = "/System/Library/Fonts/Supplemental/Arial.ttf"
def font(px):
    try: return ImageFont.truetype(FONT, px)
    except Exception: return ImageFont.load_default()

def note(path, kind, **more):
    im = Image.open(path); MAN["files"].append({"file": os.path.relpath(path, OUT), "kind": kind, "size": list(im.size), **more}); return im.size

def sheet(raw, out, tag, stage, w, h, dpr, caption):
    """An emulated screen on a 3840x2160 sheet: the capture at its own pixels when it fits, else reduced to fit; never enlarged beyond 2x."""
    im = Image.open(raw).convert("RGB"); W, H = 3840, 2160; pad = 60; room_w, room_h = W - 2 * pad - 1180, H - 2 * pad; k = min(room_w / im.width, room_h / im.height, 2.0)
    big = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS if k < 1 else Image.BICUBIC); can = Image.new("RGB", (W, H), (18, 20, 24)); can.paste(big, (pad, (H - big.height) // 2))
    d = ImageDraw.Draw(can); x = pad + big.width + 70; y = 140
    d.text((x, y), f"{tag}", font=font(64), fill=(244, 244, 242)); y += 90; d.text((x, y), f"EMULATED: Chrome window {w} x {h} CSS px at pixel ratio {dpr}", font=font(34), fill=(255, 138, 107)); y += 50
    d.text((x, y), f"captured {im.width} x {im.height} px, shown at {k:.2f}x", font=font(30), fill=(164, 168, 176)); y += 44; d.text((x, y), "not a real device", font=font(30), fill=(164, 168, 176)); y += 80
    d.text((x, y), stage, font=font(52), fill=(198, 243, 107)); y += 84
    for line in caption:
        for part in [line[i:i + 62] for i in range(0, len(line), 62)]: d.text((x, y), part, font=font(28), fill=(220, 222, 226)); y += 38
        y += 10
    can.save(out); return note(out, "still (emulated screen on a 3840x2160 sheet)", device=tag, stage=stage)

# the same instant from another camera: `at` and `from` are world points worked out in the page from the arm's own bones
DIAG = """(what) => { const kit = __ov.periop.kits.find(q => q.name === 'drugs'), sh = kit.show, w = __ov.world, r = w.renderer, cam0 = w.camera, V = cam0.position.constructor, A = sh.ARM;
  const P = (b) => b.getWorldPosition(new V()), right = new V().setFromMatrixColumn(cam0.matrixWorld, 0), up = new V(0, 1, 0), back = new V().setFromMatrixColumn(cam0.matrixWorld, 2), eye = cam0.getWorldPosition(new V());
  const mix = (a, b, c) => new V().addScaledVector(right, a).addScaledVector(up, b).addScaledVector(back, c);
  let syr = null; w.scene.traverse(o => { if (!syr && /^syringe_s/.test(o.name) && o.visible) syr = o; });
  const fl = syr && syr.getObjectByName('flange') ? P(syr.getObjectByName('flange')) : P(A.R.Wr), th = syr && syr.getObjectByName('thumb') ? P(syr.getObjectByName('thumb')) : fl;
  const ax = (i) => syr ? new V().setFromMatrixColumn(syr.matrixWorld, i).normalize() : new V(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0), sx = ax(0), sy = ax(1), sz = ax(2), dir = (a, b, c) => new V().addScaledVector(sx, a).addScaledVector(sy, b).addScaledVector(sz, c);      // the syringe's own axes: X along the flange wings, Y its scale side, Z to its tip
  const shots = { fingers: [fl, dir(0.15, 0.9, 0.45), 0.2, 30], fingersB: [fl, dir(-0.15, -0.9, 0.45), 0.2, 30], thumb: [th, dir(0.3, 0.85, -0.45), 0.17, 30], thumbB: [th, dir(-0.3, -0.85, -0.45), 0.17, 30], wristR: [P(A.R.Wr), mix(0.9, 0.5, 0.45), 0.34, 32], wristL: [P(A.L.Wr), mix(-0.9, 0.5, 0.45), 0.34, 32],
    elbowR: [P(A.R.F1), mix(0.85, 0.35, 0.1), 0.6, 40], elbowL: [P(A.L.F1), mix(-0.85, 0.35, 0.1), 0.6, 40], behind: [P(A.R.Wr).add(A.L.has ? P(A.L.Wr) : P(A.R.Wr)).multiplyScalar(0.5), null, 0, 62] };
  const s = shots[what]; if (!s || (what.endsWith('L') && !A.L.has)) return null; const cam = new cam0.constructor(s[3], r.domElement.width / r.domElement.height, 0.01, 30);
  if (what === 'behind') cam.position.copy(eye).addScaledVector(back, 0.55).addScaledVector(up, 0.42); else cam.position.copy(s[0]).addScaledVector(s[1].normalize(), s[2]);
  cam.up.set(0, 1, 0); cam.lookAt(s[0]); cam.updateMatrixWorld(); r.render(w.scene, cam); return r.domElement.toDataURL('image/png'); }"""

def stage_shot(s, tag, n, stage, w, h, dpr, close=False):
    s.ev(SHOW + ".freeze(true)"); s.wait(120)      # the arms' own motion is held still while this instant is captured from several cameras
    st = s.st(); m = s.ms(); raw = f"{OUT}/raw/{tag}-{n}-{stage}.png"; s.shot(raw); note(raw, "raw screen", device=tag, stage=stage)
    arms = m["arm"]; cap = [f"right arm: wrist {'extension' if arms['R']['ext'] >= 0 else 'flexion'} {abs(arms['R']['ext'])} deg, deviation {arms['R']['dev']} deg (+ radial), forearm {'pronation' if arms['R']['pron'] >= 0 else 'supination'} {abs(arms['R']['pron'])} deg, elbow {arms['R']['elbow']} deg" if arms.get("R") else "right arm not shown"]
    if arms.get("L"): cap.append(f"left arm: wrist {'extension' if arms['L']['ext'] >= 0 else 'flexion'} {abs(arms['L']['ext'])} deg, deviation {arms['L']['dev']} deg, forearm {'pronation' if arms['L']['pron'] >= 0 else 'supination'} {abs(arms['L']['pron'])} deg, elbow {arms['L']['elbow']} deg")
    g = m["gapsMm"]; cap.append("glove to syringe (mm): " + ", ".join(f"{k} {g[k]}" for k in ("indexToFlange", "indexToBarrel", "middleToFlange", "middleToBarrel", "thumbToPress") if k in g))
    for k in ("leftToVial", "leftToValve", "leftToBarrel", "leftToLabel"):
        if k in g: cap.append(f"{k} (mm): " + ", ".join(f"{q} {v}" for q, v in g[k].items() if q != "triangles"))
    cap.append(f"window {m['window']['rect']} of view {m['window']['view']}; hands " + str([m['boxes'][k]['hand'] for k in ('L', 'R') if m['boxes'].get(k)]) + f"; field of view {m['fov']} deg")
    if "syringe" in m: cap.append(f"syringe {m['syringe']['sizeMl']} mL shows {m['syringe']['shownMl']} mL")
    still = f"{OUT}/stills/{tag}-{n}-{stage}-3840x2160.png"
    if (w * dpr, h * dpr) == (3840, 2160): shutil.copy(raw, still); size = note(still, "still (the picture itself)", device=tag, stage=stage)
    else: size = sheet(raw, still, tag, stage, w, h, dpr, cap)
    assert tuple(size) == (3840, 2160), (still, size)
    MAN["stages"][f"{tag}-{n}-{stage}"] = {"state": {k: st[k] for k in ("stage", "phase", "pose", "fov", "fovBias")}, "arm": arms, "gapsMm": g, "window": m["window"], "boxes": m["boxes"], "syringe": m.get("syringe"), "caption": cap}
    if close:
        for what in ("fingers", "fingersB", "thumb", "thumbB", "wristR", "wristL", "elbowR", "elbowL", "behind"):
            data = s.ev(DIAG, what)
            if not data: continue
            p = f"{OUT}/closeups/{tag}-{n}-{stage}-{what}.png"; open(p, "wb").write(base64.b64decode(data.split(",", 1)[1])); note(p, "close-up from a diagnostic camera (not the learner's view)", device=tag, stage=stage, what=what)
    s.ev(SHOW + ".freeze(false)")

def run(p, tag, video=False):
    w, h, dpr, mob = DEV[tag]; vs = None
    if video: vs = {"desktop": (1920, 1080), "phone-portrait": (780, 1688)}.get(tag, (w, h))
    s = Session(p, PORT, ACC, tag, w, h, dpr, mob, video_dir=f"{OUT}/_vid/{tag}" if video else None, prefs={"quality": "high"}, query=os.environ.get("HANDS_QUERY", ""))      # HANDS_QUERY="&arms=review": the review-only arms (git-ignored files)
    if video: s.ctx.close(); s.ctx = s.b.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, is_mobile=mob, has_touch=mob, service_workers="block", record_video_dir=f"{OUT}/_vid/{tag}", record_video_size={"width": vs[0], "height": vs[1]}); s.pg = s.ctx.new_page()
    s0 = s.open_case(); close = (tag == "desktop") and not video; n = 0
    def shot(stage):
        nonlocal n; n += 1
        if not video: stage_shot(s, tag, n, stage, w, h, dpr, close)
    s.worktop(); s.draw("Propofol", 200, "mg")
    s.pg.wait_for_function(SHOW + ".state().phase === 'draw' && " + SHOW + ".state().settled.R && " + SHOW + ".state().settled.L", timeout=12000); shot("vial-docked")      # the start of the stroke: plunger home
    s.pg.wait_for_function(SHOW + ".state().phase === 'draw' && " + SHOW + ".state().drawnMl > 9 && " + SHOW + ".state().settled.R && " + SHOW + ".state().settled.L", timeout=12000); shot("drawing-up")
    s.pg.wait_for_function(SHOW + ".state().drawnMl > 18.5", timeout=12000); shot("drawn-full")      # the end of the stroke: the plunger's travel against the first two stills
    s.pg.wait_for_function(SHOW + ".state().phase === 'bring'", timeout=14000); s.wait(380); shot("label-coming")
    s.pg.wait_for_function(SHOW + ".state().phase === 'press'", timeout=8000); s.wait(220); shot("label-pressed")
    s.wait_gone(20000); s.wait(600); s.face("syr:s1"); s.press_at("syr:s1"); s.pg.wait_for_function(SHOW + ".state().settled.R", timeout=6000); s.wait(500 if video else 200); shot("in-hand")
    if video: s.wait(900)
    s.to_arm(); s.press_at("ivport"); s.pg.wait_for_function(SHOW + ".state().stage === 'port' && " + SHOW + ".state().settled.R && " + SHOW + ".state().settled.L", timeout=9000); s.wait(900 if video else 250); shot("at-the-port")
    q = s.where("push:s1"); s.hold_down(q); s.wait(6000 if video else 4000); shot("pushing"); s.hold_up();      # phone and tablet: a touch press-and-hold s.wait(1500 if video else 500)
    if video: s.ev("(() => { const w = __ov.world, P = w.P; w.standLook(P.x, P.z, [P.x - 3, 1.5, P.z - 0.2]); })()"); s.wait(2500)
    rec = s.rec("s1"); errs = list(s.errs); path = s.close()
    if video and path:
        mp4 = f"{OUT}/video/{tag}-syringe-task.mp4"; subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(path), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", mp4], check=True)
        pr = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,nb_frames,duration,avg_frame_rate", "-of", "json", mp4], capture_output=True, text=True); info = json.loads(pr.stdout)["streams"][0]
        MAN["files"].append({"file": os.path.relpath(mp4, OUT), "kind": "video (browser recording of the whole task" + ("; EMULATED phone" if mob else "") + ")", "device": tag, **info, "given": {k: rec[k] for k in ("givenMg", "engineMg", "recordMg")}})
    print(tag, "video" if video else "stills", "done; errors:", errs[:3], flush=True)

with sync_playwright() as p:
    for tag in DEV:
        if ONLY and tag not in ONLY: continue
        run(p, tag)
    for tag in ("desktop", "phone-portrait"):
        if ONLY and tag not in ONLY and "video" not in ONLY: continue
        run(p, tag, video=True)
json.dump(MAN, open(f"{OUT}/manifest.json", "w"), indent=1); shutil.rmtree(f"{OUT}/_vid", ignore_errors=True)
bad = [f for f in MAN["files"] if f["kind"].startswith("still") and f["size"] != [3840, 2160]]
print(len(MAN["files"]), "files;", sum(1 for f in MAN["files"] if f["kind"].startswith("still")), "stills, all 3840x2160:", not bad); sys.exit(1 if bad else 0)
