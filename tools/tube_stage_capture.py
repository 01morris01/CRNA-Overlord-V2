"""tube_stage_capture.py: pictures and a short video of the tube at each stage, for each blade, from the operator's viewpoint and as a diagnostic side view.

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/tube_stage_capture.py OUT ACCOUNT.json PORT [mac|miller]

Per blade, in the operating room on an EMULATED desktop browser (1280 x 800; not a device, not a headset): the laryngoscope and the tube are brought in by real drags (tools/airway_drive.py), then the tube is moved through the
kit's own moveTube (js/or_tube_probe.js) in 1 cm steps. At each of the stages
   1 blade in, before the tube   2 tube at the cords (tip between the folds)   3 cuff just past the cords   4 final depth (22 cm)   5 blade out, tube seated between the teeth   6 withdrawal half way
two pictures are made: the game's own picture (the operator's view while the blade is in the mouth; the head of the bed, moved close to the mouth, once it is out) and the diagnostic side view (tools/tube_diag_view.py: the drawn meshes cut
by the midline plane, tube, tongue, epiglottis, cords, trachea, oesophagus, with the tip, the cuff and the depth mark where the tube crosses the incisors). The video steps the tube in and out in 1 cm steps with both views side by side.
Every picture is of the game as drawn; the section is cut from the same meshes. Nothing here is clinical content."""
import json, os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from PIL import Image
import tube_align_probe as P
from tube_diag_view import draw, draw_pair
from hands_drive import Session
from airway_drive import Airway

OUT, PORT, BL = P.OUT, P.PORT, P.BL; KP = P.KP
CAM = P_CAM = """([pos, look, fov]) => { const W = __ov.world, S = window.__capcam || (window.__capcam = {}); const K = __ov.periop.kits.find(q => q.name === 'orTube'), g = K.state().geometry, t = g.teethPoint || g.lips;
  S.pos = pos && [t[0] + pos[0], t[1] + pos[1], t[2] + pos[2]]; S.look = look && [t[0] + look[0], t[1] + look[1], t[2] + look[2]]; S.fov = fov;
  if (!S.on) { S.on = 1; const r = W.renderer, draw = r.render.bind(r); r.render = (sc, cam) => { if (S.pos && cam === W.camera && sc === W.scene) { S.keep = S.keep || { fov: cam.fov, near: cam.near }; cam.position.set(...S.pos); cam.up.set(0, 1, 0); cam.lookAt(...S.look); cam.fov = S.fov; cam.near = 0.01; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); } else if (!S.pos && S.keep && cam === W.camera) { cam.fov = S.keep.fov; cam.near = S.keep.near; cam.updateProjectionMatrix(); S.keep = null; } return draw(sc, cam); }; } }"""
HEAD_VIEW = ([0.0, 0.34, -0.42], [0.0, -0.03, 0.02], 26)      # the operator at the head of the bed, above the crown, looking into the mouth (room axes relative to the teeth point)
WIN = (-250, 25, -100, 45); MOUTH = (-130, 30, -60, 45)


def shot(s, name, blade_in):
    """The game's own picture: the operator's view while the blade is in the mouth; the head of the bed, close to the mouth, when it is out."""
    s.ev(CAM, [None, None, 0] if blade_in else list(HEAD_VIEW)); s.wait(900); f = os.path.join(OUT, f"{BL}-{name}-view.png"); s.pg.screenshot(path=f); return f


def stage(s, a, tag, blade_in, cm, sec_cache):
    P.go_to(s, cm); s.wait(500); q = P.fr(s); q["od_mm"] = 10.2
    key = "in" if blade_in else "out"
    if key not in sec_cache: sec_cache[key] = [(s.ev(f"{KP}.section({x / 1000.0})"), x) for x in (0.0, -6.0)]
    f1 = shot(s, tag, blade_in); f2 = os.path.join(OUT, f"{BL}-{tag}-diag.png"); draw_pair(sec_cache[key], q, f2, f"{BL}: {tag.replace('-', ' ')}", window=WIN)
    print(P.row(q, tag), flush=True); return q, f1, f2


def video(frames, out, fps=5):
    d = os.path.join(OUT, "_frames"); os.makedirs(d, exist_ok=True)
    for i, (v, g) in enumerate(frames):
        a = Image.open(v).convert("RGB"); b = Image.open(g).convert("RGB"); h = 720; a = a.resize((int(a.width * h / a.height), h)); b = b.resize((int(b.width * h / b.height), h)); c = Image.new("RGB", (a.width + b.width, h)); c.paste(a, (0, 0)); c.paste(b, (a.width, 0)); c.save(os.path.join(d, f"f{i:04d}.png"))
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-i", os.path.join(d, "f%04d.png"), "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-crf", "26", "-pix_fmt", "yuv420p", out], check=True)
    for f in os.listdir(d): os.remove(os.path.join(d, f))
    os.rmdir(d)


def run(p):
    s = Session(p, PORT, P.ACC, "stage-" + BL, 1280, 800, dpr=1, mobile=False); s.open_case(); s.wait(2000); a = Airway(s); sec = {}; rec = {}
    a.induce(); a.blade_in(which=P.WHICH); a.tube(0.2, until=lambda q: q["tube"]["inMouth"]); a.aim(*a.tk()["geometry"]["glottisAim"]); s.wait(500)
    q, v, g = stage(s, a, "1-blade-in-before-tube", True, 0.5, sec); rec["1"] = q
    # cm of the stages from the model's own distances: at the cords (between the folds), the cuff just past them, final depth
    lg = None; vids = []
    P.go_to(s, 13.0); q = P.fr(s); lg = q["model"]["L_mm"] / 10
    cuff_past = None
    for cm in [x / 10 for x in range(130, 230, 2)]:
        P.go_to(s, cm); qq = P.fr(s); cb = qq["model"].get("cuffBelowFolds_mm")
        if cb is not None and cb >= 0: cuff_past = cm; break
    P.go_to(s, 0.5)
    q, v, g = stage(s, a, "2-tube-at-the-cords", True, 13.4, sec); rec["2"] = q
    q, v, g = stage(s, a, "3-cuff-just-past-the-cords", True, cuff_past or 19.2, sec); rec["3"] = q
    q, v, g = stage(s, a, "4-final-depth", True, 22.0, sec); rec["4"] = q
    # video, insertion with the blade in: from 0.5 to 22 cm in 1 cm steps
    frames = []; P.go_to(s, 0.5)
    for cm in [0.5] + [float(c) for c in range(1, 23)]:
        P.go_to(s, cm); s.wait(250); q = P.fr(s); q["od_mm"] = 10.2; fi = os.path.join(OUT, "_v.png"); s.ev(CAM, [None, None, 0]); s.pg.screenshot(path=fi); fg = os.path.join(OUT, "_g.png"); draw_pair(sec["in"], q, fg, f"{BL}: blade in, tube {cm:g} cm", window=WIN, px_per_mm=2.0, legend=False); frames.append((os.path.join(OUT, f"_v{len(frames):03d}.png"), os.path.join(OUT, f"_g{len(frames):03d}.png"))); os.replace(fi, frames[-1][0]); os.replace(fg, frames[-1][1])
    a.blade_out(); s.wait(800); a.put_back(); s.wait(600); sec.pop("out", None)
    q, v, g = stage(s, a, "5-blade-out-seated", False, 22.0, sec); rec["5"] = q
    for cm in [22.0] * 3 + [float(c) for c in range(21, 7, -1)]:
        P.go_to(s, cm); s.wait(250); q = P.fr(s); q["od_mm"] = 10.2; s.ev(CAM, list(HEAD_VIEW)); s.wait(300); fi = os.path.join(OUT, "_v.png"); s.pg.screenshot(path=fi); fg = os.path.join(OUT, "_g.png"); draw_pair(sec["out"], q, fg, f"{BL}: blade out, tube {cm:g} cm (withdrawing)", window=WIN, px_per_mm=2.0, legend=False); frames.append((os.path.join(OUT, f"_v{len(frames):03d}.png"), os.path.join(OUT, f"_g{len(frames):03d}.png"))); os.replace(fi, frames[-1][0]); os.replace(fg, frames[-1][1])
    P.go_to(s, 22.0); q, v, g = stage(s, a, "6-withdrawal-half-way", False, 11.0, sec); rec["6"] = q
    video(frames, os.path.join(OUT, f"{BL}-insertion-and-withdrawal.mp4"))
    for v_, g_ in frames: os.remove(v_); os.remove(g_)
    json.dump(rec, open(os.path.join(OUT, f"{BL}-stages.json"), "w"), indent=1); s.b.close()


if __name__ == "__main__":
    with sync_playwright() as p: run(p)
