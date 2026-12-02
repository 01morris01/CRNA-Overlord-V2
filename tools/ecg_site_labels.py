"""ecg_site_labels.py: the five electrode places marked on three different bodies, for faculty to look at.

   uv run --with playwright --with pillow python tools/ecg_site_labels.py OUT ACCOUNT.json PORT [id id id]

Each figure is laid on the operating table (world/js/periop.js swapFigure), the five leads are put on the places of their
own names, and the picture is taken from above the chest. Each place is then marked with its name, the rule the game used
(world/js/body.js; the same words as docs/pilot/faculty/ecg-lead-placement.md) and how far it was moved from its starting
point on this body. Every place is an AI estimate on a generated body: the picture says so on every panel. Writes
OUT/ecg-sites-review.png."""
import base64, io, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont
from hands_drive import Session
from ecg_drive import ECG_ON

OUT, ACC, PORT = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3]; IDS = sys.argv[4:] or ["p05", "p52", "p08"]; os.makedirs(OUT, exist_ok=True)
MAN = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "people", "patients.json")))
SHOT = """([eye, at, fov]) => { const w = __ov.world, T = __ov.periop.table, c = w.camera.clone(); c.clearViewOffset && c.clearViewOffset(); c.fov = fov; c.aspect = w.renderer.domElement.width / w.renderer.domElement.height; c.near = 0.02; c.updateProjectionMatrix(); c.position.set(T.x + eye[0], T.y + eye[1], T.z + eye[2]); c.up.set(0, 0, -1); c.lookAt(T.x + at[0], T.y + at[1], T.z + at[2]); c.updateMatrixWorld(true); w.renderer.render(w.scene, c);
  const k = __ov.periop.kits.find(q => q.name === 'orEcg'), W = w.renderer.domElement.width, H = w.renderer.domElement.height, px = (v) => { const q = v.clone().project(c); return [(q.x + 1) / 2 * W, (1 - q.y) / 2 * H]; }, P = __ov.periop.patient, st = k.state();
  const sites = {}; for (const id of k.sitesOf) { const s = k.sites.get(id); sites[id] = { px: px(s.pos), moved: s.moved, flatMm: s.flatMm, lead: st.placed[id] || null }; }
  return { img: w.renderer.domElement.toDataURL('image/png'), sites, notch: P.lm.sternalNotch ? px(P.root.localToWorld(P.lm.sternalNotch.clone())) : null, bare: st.bare, W, H }; }"""
NAME = {"ecgRA": ("RA  under the right clavicle", "10.5 cm right of the notch, 4.5 cm toward feet"), "ecgLA": ("LA  under the left clavicle", "10.5 cm left of the notch, 4.5 cm toward feet"),
        "ecgRL": ("RL  right lower chest wall", "10.0 cm right, 27.5 cm toward the feet"), "ecgLL": ("LL  left lower chest wall", "10.0 cm left, 27.5 cm toward feet; 5.5 cm clear of V"),
        "ecgV": ("V  left chest, about V5", "18.5 cm toward feet; where the chest wall faces up within 40 deg")}
try: F = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 17); FB = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 22); FS = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 14)
except Exception: F = FB = FS = ImageFont.load_default()
panels = []
with sync_playwright() as p:
    s = Session(p, PORT, ACC, "desktop", 1200, 1200); s.open_case(); s.wait(1500)
    for pid in IDS:
        if not s.ev("async (id) => __ov.periop.swapFigure(id)", pid): print(pid, "no figure"); continue
        s.wait(900); s.ev(ECG_ON); s.wait(1800); r = s.ev(SHOT, [[0, 1.05, -0.36], [0, 0, -0.36], 40])
        shot = Image.open(io.BytesIO(base64.b64decode(r["img"].split(",")[1]))).convert("RGB").resize((1000, 1000), Image.LANCZOS); sc = 1000 / r["W"]; MARG = 440; im = Image.new("RGB", (1000 + 2 * MARG, 1000), (18, 20, 24)); im.paste(shot, (MARG, 0)); g = ImageDraw.Draw(im); m = MAN.get(pid, {})
        g.rectangle([0, 0, im.width, 70], fill=(18, 20, 24)); g.text((14, 8), f"{pid}: {m.get('sex')}, {int(m.get('ageYears', 0))} y, {m.get('heightM')} m, BMI {m.get('bmi')}" + ("" if r["bare"] else "  (chest NOT uncovered)"), fill=(235, 238, 240), font=FB)
        g.text((14, 38), "Electrode places: AI ESTIMATE, NOT REVIEWED by faculty. Generated body. Distances at 1.72 m, scaled by charted height.", fill=(240, 200, 120), font=FS); g.text((14, 58), "Seen from above; the patient's left is on the picture's right. Not a statement that any place is right.", fill=(200, 205, 210), font=FS)
        if r["notch"]: x, y = MARG + r["notch"][0] * sc, r["notch"][1] * sc; g.line([x - 12, y, x + 12, y], fill=(255, 255, 255), width=2); g.line([x, y - 12, x, y + 12], fill=(255, 255, 255), width=2); g.text((x + 14, y - 22), "sternal notch (the figure's landmark)", fill=(255, 255, 255), font=FS)
        for id_, q in r["sites"].items():
            x, y = MARG + q["px"][0] * sc, q["px"][1] * sc; left = id_ in ("ecgRA", "ecgRL"); tx = 14 if left else im.width - MARG + 20; ty = y - 30 if id_ != "ecgV" else y - 70
            if id_ == "ecgLL": ty = y + 10
            g.ellipse([x - 26, y - 26, x + 26, y + 26], outline=(255, 215, 80), width=3); g.line([x + (-26 if left else 26), y, tx + (412 if left else -6), ty + 30], fill=(255, 215, 80), width=2)
            g.rectangle([tx - 6, ty - 4, tx + 412, ty + 66], fill=(18, 20, 24), outline=(90, 94, 100)); title, rule = NAME[id_]; mv = q["moved"]
            g.text((tx, ty), title + "  (AI estimate, not reviewed)", fill=(255, 215, 80), font=FS); g.text((tx, ty + 20), rule, fill=(230, 232, 235), font=FS)
            g.text((tx, ty + 40), ("this body: at its starting point" if mv and not any(mv) else f"this body: moved {abs(mv[0]) * 100:.0f} cm {'out' if (mv[0] > 0) == (not left) else 'in'}, {abs(mv[1]) * 100:.1f} cm toward the {'feet' if mv[1] > 0 else 'head'}" if mv else "this body: on the gown (no uncovered chest)") + (f"; flat to {q['flatMm']} mm" if q["flatMm"] is not None else ""), fill=(190, 196, 202), font=FS)
        panels.append(im); print(pid, json.dumps({k: [v["moved"], v["flatMm"]] for k, v in r["sites"].items()}), flush=True)
    s.b.close()
if panels:
    sheet = Image.new("RGB", (panels[0].width, sum(p.height for p in panels) + 12 * (len(panels) - 1)), (60, 64, 70)); y = 0
    for p in panels: sheet.paste(p, (0, y)); y += p.height + 12
    sheet.save(os.path.join(OUT, "ecg-sites-review.png")); print("wrote", os.path.join(OUT, "ecg-sites-review.png"), sheet.size)
