"""tube_diag_view.py: the diagnostic side view of the airway through the midline (or the tube's own plane): the figure's skin and teeth, both tongues, the airway's lining
(epiglottis, folds, trachea, oesophagus), the DRAWN tube with its tip, its cuff span and the depth mark where it crosses the incisors, cut from the meshes as the game has drawn
them (kit.probe.section: js/or_tube_probe.js) and drawn here with PIL, so it shares no drawing code with the game.  Importable: draw(sec, frame, path, title, ...)."""
import json, math
from PIL import Image, ImageDraw, ImageFont

def _font(n):
    for f in ("/System/Library/Fonts/Helvetica.ttc", "/System/Library/Fonts/SFNS.ttf", "/Library/Fonts/Arial.ttf"):
        try: return ImageFont.truetype(f, n)
        except Exception: pass
    return ImageFont.load_default()

LAYER = [("skin", (150, 150, 150), 2), ("tongueFigure", (214, 120, 140), 2), ("lining", (140, 40, 40), 2), ("tongueAsset", (230, 150, 110), 2), ("palate", (190, 100, 160), 2), ("teeth", (245, 245, 235), 3)]

def draw(sec, fr, path, title, window=(-250, 25, -100, 45), px_per_mm=4.0, notes=None, sec_x_mm=None, legend=True):
    """window = (y_lo, y_hi, z_lo, z_hi) in mm of the asset frame. Anterior (+z) to the LEFT, cranial (+y) up."""
    y0, y1, z0, z1 = window; W = int((z1 - z0) * px_per_mm) + 40; H = int((y1 - y0) * px_per_mm) + 90
    img = Image.new("RGB", (W + (250 if legend else 0), H), (16, 20, 26)); d = ImageDraw.Draw(img); F, FS = _font(15), _font(12)
    X = lambda z: 20 + (z1 - z) * px_per_mm; Y = lambda y: 60 + (y1 - y) * px_per_mm
    def seg(S, col, w):
        for a, b, c, e in S: d.line([(X(b), Y(a)), (X(e), Y(c))], fill=col, width=w)
    for name, col, w in LAYER: seg(sec.get(name, []), col, w)
    # the tube: its silhouette in this projection (the centre line offset by its radius each side), the cuff span thicker
    cl = fr["centreline"]; r = fr.get("od_mm", 10.2) / 2
    def off(sign):
        out = []
        for i, p in enumerate(cl):
            a = cl[max(0, i - 1)]; b = cl[min(len(cl) - 1, i + 1)]; ty, tz = b[1] - a[1], b[2] - a[2]; n = math.hypot(ty, tz) or 1; ny, nz = -tz / n, ty / n
            out.append((X(p[2] + sign * nz * r), Y(p[1] + sign * ny * r)))
        return out
    for sg in (1, -1): d.line(off(sg), fill=(90, 200, 255), width=2)
    d.line([(X(p[2]), Y(p[1])) for p in cl], fill=(255, 255, 255), width=1)
    # tip, model tip, cuff span, depth mark
    tip = fr["drawn"]["tipCentre"]; mt = fr["model"]["tip"]
    if mt: d.ellipse([X(mt[2]) - 7, Y(mt[1]) - 7, X(mt[2]) + 7, Y(mt[1]) + 7], outline=(255, 90, 90), width=2)
    d.ellipse([X(tip[2]) - 4, Y(tip[1]) - 4, X(tip[2]) + 4, Y(tip[1]) + 4], fill=(80, 255, 120))
    tc = fr["drawn"]["teethCross"]
    if tc: p = tc["at"]; d.ellipse([X(p[2]) - 5, Y(p[1]) - 5, X(p[2]) + 5, Y(p[1]) + 5], outline=(255, 235, 60), width=3)
    A = fr["anatomy"]
    for k, col in (("glottis", (120, 200, 255)), ("carina", (255, 120, 200)), ("eso", (200, 160, 255)), ("epiTip", (255, 200, 120)), ("incU", (255, 255, 255)), ("incL", (255, 255, 255))):
        p = A.get(k); 
        if p: d.rectangle([X(p[2]) - 3, Y(p[1]) - 3, X(p[2]) + 3, Y(p[1]) + 3], outline=col); d.text((X(p[2]) + 8, Y(p[1]) - 6), {"glottis": "cords", "carina": "carina", "eso": "oesophageal inlet", "epiTip": "epiglottis tip", "incU": "upper incisor edge", "incL": "lower incisor edge (jaw)"}[k], fill=col, font=FS)
    # the cuff span on the centre line: the points at 22 mm and 64 mm from the tip, along the drawn centre line
    def at_from_tip(mm):
        acc = 0.0; pts = cl[::-1]
        for a, b in zip(pts, pts[1:]):
            seglen = math.dist(a, b)
            if acc + seglen >= mm: t = (mm - acc) / seglen; return [a[i] + (b[i] - a[i]) * t for i in range(3)]
            acc += seglen
        return pts[-1]
    c0, c1 = at_from_tip(22), at_from_tip(64); acc = [p for p in cl if (math.dist(p, c0) < 1e-9) or True]
    seg_pts = [q for q in cl if fr["drawn"]["tipCentre"] is not None]
    # cuff span drawn thick: the centre-line points whose arc distance from the tip lies in [22, 64] mm
    pts = cl[::-1]; run = 0.0; thick = []
    for i, p in enumerate(pts):
        if i: run += math.dist(pts[i - 1], p)
        if 22 <= run <= 64: thick.append((X(p[2]), Y(p[1])))
    if len(thick) > 1: d.line(thick, fill=(255, 170, 40), width=7)
    for mm_, lab in ((22, "cuff distal 22"), (64, "cuff proximal 64")):
        p = at_from_tip(mm_); d.ellipse([X(p[2]) - 4, Y(p[1]) - 4, X(p[2]) + 4, Y(p[1]) + 4], outline=(255, 170, 40), width=2); d.text((X(p[2]) + 10, Y(p[1]) - 6), lab + " mm from tip", fill=(255, 170, 40), font=FS)
    d.text((14, 8), title, fill=(235, 235, 235), font=F)
    if legend:
        m = fr["model"]; dr = fr["drawn"]
        side = [f"depth at teeth (model) {m['depthCm']} cm", f"state {m['state']}", f"drawn tip - model tip {dr['tipToModelTip_mm']} mm", f"mark at the incisors {tc['depth_mm'] / 10 if tc else None} cm",
                f"jaw {fr['jaw']}  opening {fr['teeth']['opening_mm']} mm", f"blade {fr['blade']}", f"section x = {sec_x_mm} mm"] + (notes or [])
        for i, t in enumerate(side): d.text((W + 8, 70 + i * 18), t, fill=(220, 220, 220), font=FS)
        leg = [("skin", (150, 150, 150)), ("figure tongue", (214, 120, 140)), ("airway lining", (140, 40, 40)), ("asset tongue", (230, 150, 110)), ("palate", (190, 100, 160)), ("teeth", (245, 245, 235)), ("tube outline", (90, 200, 255)), ("cuff", (255, 170, 40))]
        for i, (t, c) in enumerate(leg): d.rectangle([W + 8, 230 + i * 18, W + 20, 240 + i * 18], fill=c); d.text((W + 26, 228 + i * 18), t, fill=(220, 220, 220), font=FS)
        d.text((W + 8, 230 + len(leg) * 18 + 6), "green dot: drawn tip   red ring: model tip", fill=(220, 220, 220), font=FS)
        d.text((W + 8, 230 + len(leg) * 18 + 24), "yellow ring: tube at the incisor plane", fill=(220, 220, 220), font=FS)

    if path: img.save(path)
    return img


def draw_pair(secs, fr, path, title, window=(-250, 25, -100, 45), px_per_mm=3.2, notes=None, legend=True):
    """secs: [(section, x_mm), ...]: the same state cut at several planes side by side (the midline shows the epiglottis, folds, trachea and oesophagus; a plane 6 mm to the patient's right, where the tube lies in the mouth, shows what it passes beside)."""
    imgs = [draw(sec, fr, None, f"{title}  |  cut at x = {x:g} mm", window=window, px_per_mm=px_per_mm, notes=notes if i == 0 else None, sec_x_mm=x, legend=legend and i == len(secs) - 1) for i, (sec, x) in enumerate(secs)]
    W = sum(i.width for i in imgs); H = max(i.height for i in imgs); out = Image.new("RGB", (W, H), (16, 20, 26)); x = 0
    for i in imgs: out.paste(i, (x, 0)); x += i.width
    out.save(path); return path
