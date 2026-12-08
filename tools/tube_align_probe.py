"""tube_align_probe.py: where does the code put the tube's tip, cuff and teeth mark, in each of its places, at a set of insertion depths.

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/tube_align_probe.py OUT ACCOUNT.json PORT [mac|miller] [tag]

Owner, 8 Dec 2026: "Investigate the tube-tip discrepancy before changing dimensions. Check the mesh origin, scale, transforms, centerline, visible tip,
collision tip, cuff, and anatomical placement calculations."

For each blade, in the game's operating room on an EMULATED desktop browser (not a device), the laryngoscope and the tube are brought into the mouth by real
drags (tools/airway_drive.py), then the tube is moved through the SAME function the controls call (kit.probe.moveTube; js/or_tube_probe.js) in 2 mm steps, and at each
depth the probe reads, in the airway asset's frame and in millimetres:
  model    the tip the airway model decided on (route, state, depth, cuff below the folds, tip to carina)
  drawn    the drawn tube: the centre line's end (what the code calls the tip for drawing), the end face's long-side vertex (what the eye sees), the tip anchor node,
           the cuff's span and the depth mark where the drawn centre line crosses the plane through the incisors' edges, and WHERE between the edges it crosses
  tongue   the clearance of the drawn tube from the asset's tongue and from the figure's, and whether its centre line is on the tissue side of either
in three states: 'blade in' (jaw held wide by the blade), 'blade out' (jaw at the tube's hold), and 'withdrawn' (the tube drawn back with the blade out).
Prints one table per state and writes <tag>-<blade>.json. Clinical content: none; every distance is the game's own or an engineering assumption (airway_model.js ASSUME)."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from airway_drive import Airway, tube_through, agreement
from tube_diag_view import draw

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8322"; BL = sys.argv[4] if len(sys.argv) > 4 else "mac"; TAG = sys.argv[5] if len(sys.argv) > 5 else "probe"; os.makedirs(OUT, exist_ok=True)      # (tools/tube_stage_capture.py imports fr, go_to, pic, row from here with the same arguments)
WHICH = {"mac": "air:scope", "miller": "air:scope:miller"}[BL]
KP = "__ov.periop.kits.find(q => q.name === 'orTube').probe"
DEPTHS = [float(x) for x in os.environ.get("PROBE_DEPTHS", "4,8,11,13,15,17,19,21,22,24").split(",")]


def fr(s, tongue=False):
    q = s.ev(f"(() => {{ const f = {KP}.frame(); return f; }})()")
    if tongue: q["through"] = tube_through(s); q["tongue"] = s.ev(f"(() => {KP}.tongueClear())()")
    return q


def row(q, label):
    m, d = q["model"], q["drawn"]; tc = d["teethCross"] or {}
    return (f"{label:>10} L={m['L_mm']:6.1f} {m['state'][:14]:14} | tip drawn-model {d['tipToModelTip_mm']:6.2f}  mesh end (axial) {d['visibleTipAxial_mm']:6.2f} | cuff drawn {d['cuffFromTip_mm']} | "
            f"mark@teeth drawn {tc.get('depth_mm')} vs model {m['L_mm']:.1f}  between edges {tc.get('betweenEdges')} | jaw {q['jaw']} opening {q['teeth']['opening_mm']} R {q['bendR_mm']}")


def pic(s, q, name, x_mm=None, window=(-250, 25, -100, 45)):
    """The diagnostic side view for the state the probe is in now (cut at the tube's own lateral place unless x_mm is given)."""
    x = 0.0 if x_mm is None else x_mm
    q["od_mm"] = 10.2; sec = s.ev(f"{KP}.section({x / 1000.0})"); draw(sec, q, os.path.join(OUT, f"{TAG}-{BL}-{name}-diag.png"), f"{TAG} {BL} {name}", window=window, sec_x_mm=x)


def go_to(s, cm, step=2.0, cap=500):
    """Advance (or withdraw) the tube by the kit's own moveTube until the model's depth at the teeth is cm (or it stops: blocked, end of route)."""
    for _ in range(cap):
        cur = s.ev(f"{KP}.frame().model.L_mm") / 10.0
        if abs(cur - cm) < 0.06: break
        d = max(-step, min(step, (cm - cur) * 10.0)) / 1000.0; s.ev(f"{KP}.moveTube({d})");
        if abs(s.ev(f"{KP}.frame().model.L_mm") / 10.0 - cur) < 1e-3: break


def run(p):
    s = Session(p, PORT, ACC, TAG, 1280, 800, dpr=1, mobile=False); s.open_case(); s.wait(2000); a = Airway(s); res = {"blade": BL, "in": [], "out": [], "withdrawn": []}
    a.induce(); a.blade_in(which=WHICH)
    if os.environ.get("PROBE_BLADE"):
        res["blade_contacts"] = {}; res["blade_contacts"]["lift_1"] = fr(s)["bladeInfo"]; a.lift(-0.04, until=lambda q: q["scope"]["lift"] <= 0.02); s.wait(500); res["blade_contacts"]["lift_0"] = fr(s)["bladeInfo"]
        a.lift(0.04, until=lambda q: q["scope"]["lift"] >= 0.98); s.wait(500)
        for k_, v_ in res["blade_contacts"].items(): print(f"blade {BL} {k_}: contact {v_['contact']} seat {v_['seat']} epiglottis {v_['epiglottis']} tip->macSeat {v_['toMacSeat_mm']} mm, tip->millerSeat {v_['toMillerSeat_mm']} mm, tip->epiglottis tip now {v_['toEpiglottisTipNow_mm']} mm, along mouth axis {v_['alongMouthAxis_mm']} mm, tongue {v_['tongue']}", flush=True)
    a.tube(0.2, until=lambda q: q["tube"]["inMouth"]); g = a.tk()["geometry"]["glottisAim"]; a.aim(*g); s.wait(400)
    res["registration"] = {k: v for k, v in (a.tk().get("registration") or {}).items() if k in ("openingFigureMm", "openingAssetMm", "lowerIncisorsFigure", "upperIncisors", "how", "tiltDeg")}
    print(f"\n=== {BL}: blade in (jaw held by the blade) ===", flush=True)
    for cm in DEPTHS:
        go_to(s, cm); q = fr(s, tongue=True); res["in"].append(q)
        print(row(q, f"{cm:g} cm"), "| state", q["model"]["state"], flush=True)
        if q["model"]["state"].startswith("blocked") and cm > 12: break
    last_cm = res["in"][-1]["model"]["L_mm"] / 10
    if os.environ.get("PROBE_PICS"): pic(s, res["in"][-1], "blade-in")
    a.blade_out(); s.wait(800); a.put_back(); s.wait(500)
    if os.environ.get("PROBE_NOSEAT"): s.ev("import('/world/js/or_tube.js').then(m => { m.SHOW.SEAT = false; })"); s.wait(500)
    print(f"\n=== {BL}: blade out, tube seated between the teeth (same depth {last_cm:.1f} cm) ===", flush=True)
    for cm in sorted(set([last_cm] + [d for d in DEPTHS if d <= last_cm]), reverse=True):
        go_to(s, cm); s.wait(150); q = fr(s, tongue=True); res["out"].append(q); print(row(q, f"{cm:g} cm"), flush=True)
    if os.environ.get("PROBE_PICS"): pic(s, res["out"][0], "blade-out"); pic(s, res["out"][0], "blade-out-mouth", window=(-90, 30, -40, 45))
    if os.environ.get("PROBE_MORPHSWEEP"):
        for cm in (6.0, 9.0, 12.0, 17.0):
            go_to(s, cm); s.wait(300)
            r = s.ev(f"{KP}.morphSweep([[0,0],[0.5,0],[1,0],[0,1],[0.5,1],[1,1]])")
            print(f"depth {cm}: " + "; ".join(f"c{x['compress']} l{x['left']}: {x['asset'] and x['asset']['min_mm']}" for x in r), flush=True)
    if os.environ.get("PROBE_AIMSWEEP"):
        print("\n=== aim sweep (blade out; asset tongue clearance with the tongue yielding to the tube) ===", flush=True)
        g = a.tk()["geometry"]["glottisAim"]
        for cm in (6.0, 9.0, 11.0):
            for aim in ((0, 0), (0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, 1), tuple(g)):
                s.ev(f"{KP}.setAim({aim[0]}, {aim[1]})"); go_to(s, cm); s.wait(400); q = fr(s, tongue=True); t = q["tongue"]["asset"] or {}
                print(f"depth {cm} aim {aim}: state {q['model']['state']:16} tongue min clearance {t.get('min_mm')} mm (near samples {t.get('samplesNear')})", flush=True)
    if os.environ.get("PROBE_JAWSWEEP"):
        print("\n=== bite sweep (blade out, tube at 22 cm): rays along the shaft at 0.9 and at 1.3 of its radius (1.3 = 1.5 mm clear of the surface) against skin and teeth ===", flush=True)
        for side, below in ((0.008, 0.006), (0.0, 0.006), (0.015, 0.006), (0.008, 0.010), (0.020, 0.006)):
            s.ev(f"import('/world/js/or_tube.js').then(m => {{ m.SHOW.TUBE_SEAT_SIDE_M = {side}; m.SHOW.TUBE_SEAT_BELOW_M = {below}; }})")
            for jw in (0.6, 0.8, 1.0, 1.1, 1.2, 1.3, 1.4):
                s.ev(f"import('/world/js/or_tube.js').then(m => {{ m.SHOW.JAW_TUBE = {jw}; }})"); s.wait(900); q = fr(s)
                h9 = tube_through(s, rim=0.9) or {}; h13 = tube_through(s, rim=1.3) or {}
                t9 = [h for h in h9.get("hits", []) if h["what"] == "teeth"]; t13 = [h for h in h13.get("hits", []) if h["what"] == "teeth"]
                print(f"side {side} below {below} jaw {jw}: opening {q['teeth']['opening_mm']} mm; teeth hits rim0.9 {len(t9)}, rim1.3 {len(t13)}; other (skin) hits {len(h13.get('hits', [])) - len(t13)}", flush=True)
    # ---- the agreement checks: every row of insertion (blade in) and of the same depths blade out and drawn back
    fails = []; n = 0
    for k in ("in", "out"):
        for q in res[k]:
            n += 1; ag = agreement(q); st = q["model"]["state"]; label = f"{BL} blade {'in' if k == 'in' else 'out'} {q['model']['L_mm'] / 10:g} cm {st}"
            if ag: fails.append((label, ag))
            print(("FAIL " if ag else "PASS ") + label + (" :: " + "; ".join(ag) if ag else " :: tip, mesh end, cuff, mark, cuff below folds and the drawn route's zone agree with the model"), flush=True)
            t = (q.get("tongue") or {}).get("asset") or {}
            if t.get("min_mm") is not None and t["min_mm"] < -0.5: print(f"NOTE {label}: tube surface {-t['min_mm']} mm inside the asset tongue's surface (penetration flag)", flush=True)
    res["agreement"] = {"rows": n, "failed": len(fails), "failures": fails}
    json.dump(res, open(os.path.join(OUT, f"{TAG}-{BL}.json"), "w"), indent=1); s.b.close()
    print(f"tube_align_probe {BL}: {n - len(fails)} of {n} rows agree (EMULATED browser)", flush=True)
    if fails: sys.exit(1)


def run_remove(p):
    """Taking the blade out must not move the tube in the airway: at each depth, a fresh session, blade in, tube to that depth, the tip and state read, the blade out, read again."""
    out = []; bad = 0
    for cm in (19.0, 21.0, 22.0, 24.0):
        s = Session(p, PORT, ACC, TAG, 1280, 800, dpr=1, mobile=False); s.open_case(); s.wait(2000); a = Airway(s)
        a.induce(); a.blade_in(which=WHICH); a.tube(0.2, until=lambda q: q["tube"]["inMouth"]); a.aim(*a.tk()["geometry"]["glottisAim"]); s.wait(300); go_to(s, cm); s.wait(300)
        f0 = fr(s); a.blade_out(); s.wait(1500); f1 = fr(s)
        mv = math.dist(f0["model"]["tip"], f1["model"]["tip"]); mvd = math.dist(f0["drawn"]["tipCentre"], f1["drawn"]["tipCentre"]); same = f0["model"]["state"] == f1["model"]["state"]
        ok = mv < 1.0 and mvd < 1.0 and same; bad += (not ok)
        print(("PASS " if ok else "FAIL ") + f"{BL} {cm:g} cm: removing the blade moved the model's tip {mv:.2f} mm and the drawn tip {mvd:.2f} mm; state {f0['model']['state']} -> {f1['model']['state']}; the mark at the incisors {f0['model']['L_mm'] / 10:.1f} -> {f1['model']['L_mm'] / 10:.1f} cm (cuff below folds {f0['model']['cuffBelowFolds_mm']} -> {f1['model']['cuffBelowFolds_mm']} mm)", flush=True); s.b.close()
    print(f"tube_align_probe remove {BL}: {4 - bad} of 4 pass (EMULATED browser)", flush=True)
    if bad: sys.exit(1)


if __name__ == "__main__":
    with sync_playwright() as p: (run_remove(p) if os.environ.get("PROBE_REMOVE") else run(p))
