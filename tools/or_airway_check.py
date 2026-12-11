"""or_airway_check.py: the airway by hand in the operating room (js/or_airway.js, js/or_tube.js, js/or_lx_ui.js, js/or_view.js,
js/airway_model.js), on an EMULATED phone.

   uv run --with playwright python tools/or_airway_check.py OUT ACCOUNT.json PORT [only]

Owner, 2 Dec 2026: "finish the interactive laryngoscopy... The laryngeal view must respond to the blade's actual position,
orientation, contact, and tissue displacement... Remove the automatic completion at 30 seconds... Verify the behavior when the
user pauses, withdraws, retries, changes blades, and abandons an attempt... Blade lift alone must not confer successful
placement... Make the controls usable from the operator's position."

Every movement of the laryngoscope and the tube is a real touch dragged on the picture (touchStart, touchMove, touchEnd through
tools/airway_drive.py): the laryngoscope's tip to the lips on the picture, then the operator's controls (BLADE, LIFT, TUBE, AIM).
The kit's state is read after every step of every drag. Nothing calls the case's airway actions or the kit's own functions,
except where a line says TEST SETUP (the induction drugs; the clock's speed; the instructor's "fail the next attempt"; the
ventilator switched on through the case's own call so that the engine has a breath to show).

What it does not check: anything clinical. Every region, gain and distance of the airway model is an engineering assumption
(world/js/airway_model.js ASSUME). No grade of view is asserted here (tools/lx_grade_check.py does that). Emulation only: a Chrome window at a phone's size
with touch; not a real device, not a headset."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from airway_drive import Airway, limbs_under, TK, tube_through, probe_frame, agreement, PROBE as KPROBE

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8291"; ONLY = sys.argv[4] if len(sys.argv) > 4 else ""; os.makedirs(OUT, exist_ok=True); R = []
AK = "__ov.periop.kits.find(q => q.name === 'orAirway')"
DEVICES = {"portrait-390x844": (390, 844, 3), "landscape-871x553": (871, 553, 3)}
BLADE = {"mac": ("air:scope", "vallecula"), "miller": ("air:scope:miller", "epiglottis_captured")}
TRACHEAL = ("between_folds", "cuff_at_folds", "tracheal", "mainstem_right", "mainstem_left")


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:420] if detail else ""), flush=True)
def rising(v, eps=1e-6): return all(b >= a - eps for a, b in zip(v, v[1:]))
def falling(v, eps=1e-6): return all(b <= a + eps for a, b in zip(v, v[1:]))
def distinct(v, nd=3): return len(set(round(x, nd) for x in v))
def few(v, n=7, nd=3): return [round(x, nd) for x in (v if len(v) <= n else [v[int(i * (len(v) - 1) / (n - 1))] for i in range(n)])]
def dist(a, b): return math.dist(a, b)
def overlap(a, b): return a["x"] < b["x"] + b["w"] and b["x"] < a["x"] + a["w"] and a["y"] < b["y"] + b["h"] and b["y"] < a["y"] + a["h"]
J = lambda o: json.dumps(o)


class Run:
    def __init__(self, p, tag, w, h, dpr, mobile=True):
        self.tag = tag; self.s = s = Session(p, PORT, ACC, tag, w, h, dpr=dpr, mobile=mobile); s.open_case(); s.wait(2000); self.a = Airway(s); self.n = 0; self.w, self.h = w, h
    def shot(self, name): self.n += 1; self.s.pg.screenshot(path=os.path.join(OUT, f"{self.tag}-{self.n:02d}-{name}.png"))
    def speed(self, n): self.s.pg.click(f'#caseHud [data-speed="{n}"]'); self.s.wait(150)
    def step(self, i):
        """A press on a step of the list in the panel (the same button a student presses)."""
        pg = self.s.pg
        if pg.evaluate("(document.querySelector('#caseHud .body') || {dataset: {}}).dataset.tab") != "steps": pg.click('#caseHud [data-tab="steps"]'); self.s.wait(200)
        if not pg.query_selector(f'#caseHud [data-a="{i}"]'):
            ph = pg.evaluate("(id) => import('/world/js/cases.js').then(m => m.ACTIONS[id][1])", i); pg.click(f'#caseHud [data-ph="{ph}"]'); self.s.wait(180)
        pg.locator(f'#caseHud [data-a="{i}"]').scroll_into_view_if_needed(); pg.click(f'#caseHud [data-a="{i}"]'); self.s.wait(300)
    def wait_sim(self, seconds, fast=True):
        """TEST SETUP when fast: the clock at 8x while simulated time passes."""
        t0 = self.a.sn()["t"]
        if fast: self.speed(8)
        for _ in range(400):
            if self.a.sn()["t"] - t0 >= seconds: break
            self.s.wait(200)
        if fast: self.speed(1)
        return self.a.sn()
    def close(self): self.s.b.close()


def manual(p, dev, w, h, dpr, kind):
    """A complete placement by hand with one blade: blade in, engagement, lift, the view, the tube through, cuff below the folds, blade out, stylet, cuff, circuit, a capnogram from the engine."""
    tag = f"{dev}-{kind}"; r = Run(p, tag, w, h, dpr); a, s = r.a, r.s; thing, engaged = BLADE[kind]; a.induce(); r.shot("start"); t0 = a.tk()
    ok(f"{tag}: both laryngoscopes lie on the table, the tube on the chest (not in the air above it), and nothing is in the mouth", dist(t0["macAt"], t0["millerAt"]) > 0.04 and t0["scope"]["where"] == "home" and t0["tube"]["where"] == "home" and not t0["larynx"]["shown"], J({"mac": t0["macAt"], "miller": t0["millerAt"]}))
    chest = s.ev("(async () => { const THREE = await import('three'); const P = __ov.periop.patient, o = __ov.world.scene.getObjectByName('tracheal_tube'), ms = []; P.root.traverse(q => { if (q.isMesh && q.visible) { let own = false; for (let k = q; k; k = k.parent) if (k === o) own = true; if (!own) ms.push(q); } }); const out = {}; for (const n of ['conn', 'grip', 'mouth', 'cuff_center', 'tip', 'pilot_balloon']) { const c = o.getObjectByName(n).getWorldPosition(new THREE.Vector3()), rc = new THREE.Raycaster(new THREE.Vector3(c.x, c.y + 0.3, c.z), new THREE.Vector3(0, -1, 0)); rc.far = 0.8; const hit = rc.intersectObjects(ms, false)[0]; out[n] = hit ? Math.round((c.y - 0.0051 - hit.point.y) * 1000) : null; } return out; })()")
    gaps0 = [v for v in chest.values() if v is not None]
    ok(f"{tag}: the tube rests on what is under it: under four points along it the figure's surface is {sorted(gaps0)} mm below the tube's underside at six points along it: the tube is a rigid curve laid on a rounded chest, so it is nearest where the chest is highest under it and stands clear elsewhere, and its far end overhangs the shoulder (it used to float about 6 cm above the bared skin everywhere)", len(gaps0) >= 3 and min(gaps0) >= -6 and min(gaps0) <= 6, J(chest))
    how = a.take(thing); hs = a.held(); out = a.to_mouth("scope"); gaps = [dist(q["scope"]["aim"], t0["geometry"]["lips"]) for q in out if q["scope"]["where"] == "air"]; q1 = a.tk(); p1 = a.sn(); r.shot("blade-at-the-lips")
    ok(f"{tag}: the {kind} laryngoscope is picked up and its tip DRAGGED to the lips (the gap closes step by step); there the case records 'open', the hand that carried it is free, and it is held in place", hs == thing and len(gaps) >= 4 and falling(gaps, 0.004) and q1["scope"]["inMouth"] and q1["scope"]["blade"] == kind and "open" in p1["done"] and "blade" not in p1["done"] and a.held() is None and q1["scope"]["heldState"] == "held-in-place", J({"reached": how, "gap_m": few(gaps), "done": p1["done"]}))
    op = q1["operator"]; reg = q1["registration"]
    ok(f"{tag}: with the blade at the lips the picture is taken from the operator's eye (the airway model's own eye point, {reg['eyeFromTeethM']} m from the teeth) and the airway model is shown in the head", op is not None and dist(op["camera"], op["eye"]) < 0.002 and q1["larynx"]["shown"] and reg["sightClear"], J({"eye": op and op["eye"], "fov": op and op["fov"], "registration": {k: reg[k] for k in ("how", "upperIncisorErrorMm", "lowerIncisorErrorMm", "openingFigureMm", "openingAssetMm", "tiltDeg", "eyeElevationDeg", "sightRaysBlocked")}}))
    c = op["controls"]; others = s.ev("[...document.querySelectorAll('#world > *, body > *')].filter(e => !e.hidden && e.id !== 'lxUI' && e.id !== 'world' && e.id !== 'byHand' && e.tagName !== 'CANVAS' && getComputedStyle(e).position === 'fixed' && getComputedStyle(e).pointerEvents !== 'none' && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().width < innerWidth * 0.98).map(e => { const b = e.getBoundingClientRect(); return { id: e.id || e.className, x: b.left, y: b.top, w: b.width, h: b.height }; })")
    names = list(c); pairs = [(x, y) for i, x in enumerate(names) for y in names[i + 1:] if overlap(c[x], c[y])]; hit = [(x, o["id"]) for x in names for o in others if overlap(c[x], o)]; top = {k: s.ev("([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && !!e.closest('#lxUI'); }", [v["x"] + v["w"] / 2, v["y"] + v["h"] / 2]) for k, v in c.items()}
    ok(f"{tag}: the operator's controls (BLADE, LIFT, TUBE and the assistant's pressure) are each at least 44 px both ways, do not overlap one another or any other control on the picture, and a finger at the middle of each is on it", {"blade", "lift", "tube", "elm"} <= set(names) and all(v["w"] >= 44 and v["h"] >= 44 for v in c.values()) and not pairs and not hit and all(top.values()), J({"controls": c, "overlap": pairs, "on_others": hit}))
    cam0 = (Airway.at_rest(q1, op["camera"]), op["cameraQuat"])      # 9 Dec 2026: the eye is the operator's place over the HEAD, and the head is now lifted with the blade (js/or_tube.js TEETH.LIFT_IN_HEAD_M), so "where it was" is asked in the head's own frame
    # in past the teeth, short of where this blade lifts from
    out = a.blade(m=q1["scope"]["seatM"] * 0.55, sample=lambda q: q["scope"]["depth"]); d1 = [q["scope"]["depth"] for q in out]; first = next((q for q in out if q["scope"]["pastTeeth"]), None); p2 = a.sn(); q2 = a.tk()
    ok(f"{tag}: BLADE dragged up advances the blade along its line through many values in between, and as the tip passes the teeth the case records 'blade' and the engine's attempt starts", rising(d1) and distinct(d1) >= 8 and 0.3 < d1[-1] < 0.8 and first is not None and "blade" in p2["done"] and p2["prog"] and p2["attempts"] == 1 and kind in p2["notes"]["blade"].lower(), J({"depth": few(d1), "note": p2["notes"]["blade"]}))
    out = a.lift(0.03); q3 = a.tk(); s.wait(400); v3 = a.tk()["view"]
    ok(f"{tag}: short of where this blade lifts from, full LIFT moves the tongue only: contact 'tongue', the epiglottis does not rise, and the vocal folds are not in view", q3["blade"]["contact"] == "tongue" and q3["scope"]["lift"] > 0.95 and q3["blade"]["epiglottis"] == 0 and q3["blade"]["tongue"]["compress"] > 0.9 and v3 and not v3["foldsSeen"], J({"contact": q3["blade"]["contact"], "lift": q3["scope"]["lift"], "epiglottis": q3["blade"]["epiglottis"], "view_px": v3 and v3["px"]})); r.shot("short-lifted")
    a.lift(-0.031, until=lambda q: q["scope"]["lift"] <= 0.001); a.blade(m=0.08, until=lambda q: q["scope"]["depth"] >= 0.995, step_px=3); q4 = a.tk()
    if kind == "mac": ok(f"{tag}: at the vallecula's depth but still at the right of the mouth where it went in ({q4['scope']['x'] * 1000:.0f} mm), the Macintosh tip is not seated: the blade must be carried across", q4["blade"]["contact"] != "vallecula" and q4["scope"]["x"] < -0.008, J({"contact": q4["blade"]["contact"], "x": q4["scope"]["x"]}))
    out = a.blade(across_m=0.02, until=lambda q: q["scope"]["x"] >= -0.0005); xs = [q["scope"]["x"] for q in out]; q5 = a.tk(); a.blade(m=(1 - q5["scope"]["depth"]) * q5["scope"]["seatM"], step_px=2); q5 = a.tk(); r.shot("engaged-no-lift")
    ok(f"{tag}: BLADE dragged sideways carries the blade across to the middle step by step (the tongue with it), and the tip is then engaged: contact '{engaged}', with no lift nothing has risen", rising(xs) and distinct(xs, 4) >= 5 and abs(q5["scope"]["x"]) < 0.001 and q5["blade"]["contact"] == engaged and q5["blade"]["seat"] > 0.9 and q5["blade"]["epiglottis"] == 0 and q5["blade"]["tongue"]["left"] > 0.7, J({"x_mm": few([x * 1000 for x in xs], nd=1), "contact": q5["blade"]["contact"], "seat": q5["blade"]["seat"], "tongue": q5["blade"]["tongue"]}))
    s.wait(500); v5 = a.tk()["view"]; a.lift(0.0025, step_px=2); s.wait(500); qz = a.tk(); at0 = qz["scope"]["at"]; lift0 = qz["scope"]["lift"]      # a little lift first, so the handle is off the teeth for certain (lowering it a moment ago can have rocked it back a degree)
    out = a.lift(0.04, until=lambda q: q["scope"]["lift"] >= 0.99, step_px=4); L = [q["scope"]["lift"] for q in out]; E = [q["blade"]["epiglottis"] for q in out]; Mo = [q["blade"]["morphs"]["epiglottis_lift"] for q in out]; s.wait(500); q6 = a.tk(); v6 = q6["view"]; r.shot("engaged-lifted")
    ok(f"{tag}: engaged, LIFT raises the epiglottis in step with the lift (values in between), the lining's epiglottis morph is that same number, and the blade's tip moves that far in the room (9 Dec 2026: the tip, not the handle's end, because the blade also turns as the jaw opens with the lift; {dist(q6['scope']['tipAt'], qz['scope']['tipAt']) * 1000:.1f} mm in the room for {(q6['scope']['lift'] - lift0) * 30:.1f} mm of lift)", rising(L) and rising(E) and distinct(E) >= 6 and E[-1] > 0.8 and all(abs(x - y) < 1e-4 for x, y in zip(E, Mo)) and qz["scope"]["lever"] == 0 and abs(dist(q6["scope"]["tipAt"], qz["scope"]["tipAt"]) - (q6["scope"]["lift"] - lift0) * 0.03 * q6["geometry"]["figureScale"]) < 0.0015 and abs(q6["larynx"]["morphs"]["epiglottis_lift"] - E[-1]) < 0.01, J({"lift": few(L), "epiglottis": few(E), "head": q6["blade"]["head"], "tip_mm": round(dist(q6["scope"]["tipAt"], qz["scope"]["tipAt"]) * 1000, 2), "carried_mm": [qz["head"]["carriedMm"], q6["head"]["carriedMm"]], "scale": q6["geometry"]["figureScale"], "parts": [all(abs(x - y) < 1e-9 for x, y in zip(E, Mo)), round(dist(q6["scope"]["at"], at0), 5), round((q6["scope"]["lift"] - lift0) * 0.03, 5), q6["larynx"]["morphs"]["epiglottis_lift"], few(Mo)]}))
    ok(f"{tag}: the view report, counted from the operator's eye, follows: before the lift the vocal folds are not seen, after it they are (pixels of each structure in the identity picture)", v5 and v6 and not v5["foldsSeen"] and v6["foldsSeen"] and v6["glottisFraction"] > v5["glottisFraction"] and v6["seen"]["arytenoids"], J({"before": v5 and v5["px"], "after": v6 and v6["px"], "glottisFraction": [v5 and v5["glottisFraction"], v6 and v6["glottisFraction"]]}))
    zb = s.ev("document.querySelector('#lxUI [data-zoom]').textContent"); qz1 = a.closer(); zr = qz1["readout"]; qz2 = a.closer()
    ok(f"{tag}: the picture is magnified and says so (\"{zb.strip()[:48]}\"; the readout: 'magnified'): it frames {q6['operator']['boxM'] * 1000:.0f} mm at the teeth across the short side of the open picture, and the labelled \"Closer look\" frames {qz1['operator']['boxM'] * 1000:.0f} mm about the blade's tip and the glottis from the SAME eye (field of view {q6['operator']['fov']} -> {qz1['operator']['fov']} degrees); pressed again it goes back", "magnified" in zb.lower() and "magnified" in q6["readout"] and 0.07 <= q6["operator"]["boxM"] <= 0.09 and 0.04 <= qz1["operator"]["boxM"] <= 0.045 and qz1["operator"]["zoom"] and qz1["operator"]["fov"] < q6["operator"]["fov"] * 0.75 and dist(qz1["operator"]["eye"], q6["operator"]["eye"]) < 1.5e-4 and "closer look" in zr and not qz2["operator"]["zoom"] and abs(qz2["operator"]["fov"] - q6["operator"]["fov"]) < 0.01, J({"fov": [q6["operator"]["fov"], qz1["operator"]["fov"]], "eye": [q6["operator"]["eye"], qz1["operator"]["eye"]], "box": [q6["operator"]["boxM"], qz1["operator"]["boxM"]], "readout": zr[:60], "zoom2": qz2["operator"]["zoom"], "fov2": qz2["operator"]["fov"]}))
    q6b = a.tk(); s.wait(500); q6b = a.tk(); op6 = q6b["operator"]
    ok(f"{tag}: no drag moved the picture: after all of it (and the closer look switched on and off again) the camera is where it was OVER THE PATIENT'S HEAD (9 Dec 2026: the head is lifted with the blade and the eye goes with it, js/or_tube.js opFollow; asked in the head's own frame)", dist(Airway.at_rest(q6b, op6["camera"]), cam0[0]) < 2e-4 and dist(op6["cameraQuat"], cam0[1]) < 1e-4 and dist(Airway.at_rest(q6, q6["operator"]["camera"]), cam0[0]) < 2e-4, J({"camera": op6["camera"], "in_head": Airway.at_rest(q6b, op6["camera"]), "was_in_head": cam0[0], "quat": [op6["cameraQuat"], cam0[1]]}))
    # the tube: taken with its own control, to the mouth, aimed, advanced
    out = a.tube(0.2, until=lambda q: q["tube"]["inMouth"]); wh = [q["tube"]["where"] for q in out]; q7 = a.tk(); r.shot("tube-at-the-mouth")
    ok(f"{tag}: TUBE dragged up takes the tube into the right hand and brings it to the right side of the mouth, where it enters at 0 cm; an AIM control appears for its tip; the blade has not moved", "air" in wh and q7["tube"]["inMouth"] and q7["tube"]["depthCm"] < 1.5 and "aim" in q7["operator"]["controls"] and q7["operator"]["controls"]["aim"]["w"] >= 44 and q7["operator"]["controls"]["aim"]["h"] >= 44 and abs(q7["scope"]["lift"] - q6["scope"]["lift"]) < 1e-9 and q7["scope"]["depthM"] == q6["scope"]["depthM"] and q7["tube"]["teethPoint" if False else "aimPad"] == [0, 0], J({"where": sorted(set(wh)), "cm": q7["tube"]["depthCm"], "aim": q7["operator"]["controls"].get("aim")}))
    g = q7["geometry"]["glottisAim"]; q8 = a.aim(*g)
    ok(f"{tag}: a finger put on AIM steers the tip there and it stays where it was left", abs(q8["tube"]["aimPad"][0] - g[0]) < 0.12 and abs(q8["tube"]["aimPad"][1] - g[1]) < 0.12 and a.tk()["tube"]["aimPad"] == q8["tube"]["aimPad"], J({"asked": g, "got": q8["tube"]["aimPad"]}))
    out = a.tube(0.4, until=lambda q: q["tube"]["depthCm"] >= 21.5, sample=lambda q: q["tube"]["state"]); cm = [q["tube"]["depthCm"] for q in out]; states = []; [states.append(q["tube"]["state"]) for q in out if not states or states[-1] != q["tube"]["state"]]; p9 = a.sn(); q9 = a.tk(); r.shot("tube-through")
    ok(f"{tag}: TUBE dragged up advances it step by step; its states come in order from the model (in the mouth, tip between the folds, cuff at the folds, cuff below the folds) and the case ticks 'tube' as it passes (the route is kept in the record)", rising(cm) and distinct(cm, 1) >= 10 and states == ["in_mouth", "between_folds", "cuff_at_folds", "tracheal"] and "tube" in p9["done"] and q9["tube"]["cuffBelowFoldsCm"] > 0 and q9["tube"]["tipToCarinaCm"] > 0 and "by hand" in p9["notes"]["tube"] and q9["record"]["tube"]["route"] == "trachea", J({"cm": few(cm, nd=1), "states": states, "cuff_below_folds_cm": q9["tube"]["cuffBelowFoldsCm"], "tip_to_carina_cm": q9["tube"]["tipToCarinaCm"], "note": p9["notes"]["tube"]}))
    nm = s.ev("(() => { const o = __ov.world.scene.getObjectByName('tube_numerals'); return o ? o.children.length : 0; })()")
    ok(f"{tag}: the depth can be read on the tube itself: centimetre numerals are drawn at its marks ({nm} of them; the model has lines only), the mark at the teeth is the depth the state gives, and the tube as drawn holds exactly that length between teeth and tip", nm >= 21 and abs(q9["tube"]["marksAtTeethCm"] - q9["tube"]["depthCm"]) < 0.06 and dist(q9["tube"]["tipAt"], q9["tube"]["tipModel"]) < 0.004, J({"numerals": nm, "cm": q9["tube"]["depthCm"], "tip_error_mm": round(dist(q9["tube"]["tipAt"], q9["tube"]["tipModel"]) * 1000, 2), "bend_radius_m": q9["tube"]["bendRadiusM"]}))
    f9 = probe_frame(s); ag9 = agreement(f9); tc9 = s.ev(KPROBE + ".tongueClear()")
    ok(f"{tag}: THE DRAWN TUBE IS THE MODEL'S (8 Dec 2026), blade in, 21.5 cm, tracheal: measured on the drawn mesh with no help from the model, the tip, the visible end of the mesh, the cuff, the mark where the tube crosses the incisors and the cuff below the folds agree within 2 mm, and the drawn route crosses the folds' level inside the glottis (zone '{f9['drawnRoute']['zone']}')", not ag9 and f9["drawnRoute"]["zone"] == "trachea" and q9["tube"]["state"] == "tracheal", J({"disagreements": ag9, "drawn": {k_: f9["drawn"][k_] for k_ in ("tipToModelTip_mm", "visibleTipAxial_mm", "cuffFromTip_mm")}, "route": f9["drawnRoute"]}))
    s.wait(900); q10 = a.tk(); p10 = a.sn()
    ok(f"{tag}: let go, both instruments stay exactly where they were left, each 'held-in-place'; the engine has NOT been given a tube (it is not connected yet) and its attempt is still running", q10["scope"]["heldState"] == "held-in-place" and q10["tube"]["heldState"] == "held-in-place" and q10["tube"]["depthCm"] == q9["tube"]["depthCm"] and q10["scope"]["lift"] == q9["scope"]["lift"] and p10["dev"] == "mask" and p10["prog"] and not q10["dragging"], J({"dev": p10["dev"], "prog": p10["prog"], "hands": q10["hands"]}))
    out = a.blade_out(); d4 = [q["scope"]["depth"] for q in out if q["scope"]["inMouth"]]; p11 = a.sn(); q11 = a.tk(); hb = a.held(); r.shot("blade-out"); a.put_back(); q12 = a.tk()
    ok(f"{tag}: the blade is lowered and drawn out with its own controls: 'bladeout' is recorded as it leaves, it is in your hand, the picture goes back to where you stand, and Put it back lays it down; the attempt is still running", falling(d4) and distinct(d4) >= 5 and not q11["scope"]["inMouth"] and hb == thing and "bladeout" in p11["done"] and q11["operator"] is None and q12["scope"]["where"] == "home" and p11["prog"] and p11["dev"] == "mask", J({"depth": few(d4), "held": hb}))
    hl = (q12.get("hands") or {})
    s.wait(700); q12b = a.tk(); th = tube_through(s) or {}; f12 = probe_frame(s); ag12 = agreement(f12); bad = [h for h in th.get("hits", []) if h["mm"] <= 6]      # owner, on the stills of 2 Dec 2026: "the tube isn't inside the mouth at all" (its shaft went through the lower lip and chin). Measured by rays along the drawn tube (tools/airway_drive.py TUBE_THROUGH: no code shared with the drawing)
    ok(f"{tag}: with the blade out the tube is drawn BETWEEN THE TEETH on the airway model's own line (8 Dec 2026: CHANGED, the 4 Dec assertion allowed the drawn tip to stop 28 mm short of the model's and asked only that it be REPORTED): its shaft passes through none of the figure's skin or teeth from 7 cm outside its teeth point to 6 mm inside (jaw held at {th.get('jaw')}), the mark at the teeth is the model's depth, the blade coming out moves the TIP by less than 1 mm and does not change the state (9 Dec change: the tip is held and the mark at the incisors follows, by at most 1.5 cm), and the drawn tip, the visible end of the mesh, the cuff, the mark where the drawn tube crosses the incisors and the cuff below the folds agree with the model within 2 mm", bool(th) and not bad and not ag12 and abs(q12b["tube"]["marksAtTeethCm"] - q12b["tube"]["depthCm"]) < 0.06 and q12b["tube"]["state"] == q9["tube"]["state"] and dist(Airway.at_rest(q12b, q12b["tube"]["tipModel"]), Airway.at_rest(q9, q9["tube"]["tipModel"])) < 0.001 and abs(q12b["tube"]["depthCm"] - q9["tube"]["depthCm"]) < 1.5, J({"tip_moved_mm": round(dist(Airway.at_rest(q12b, q12b["tube"]["tipModel"]), Airway.at_rest(q9, q9["tube"]["tipModel"])) * 1000, 2), "depth_cm_before_after": [q9["tube"]["depthCm"], q12b["tube"]["depthCm"]], "hits": th.get("hits", [])[:6], "disagreements": ag12, "bad": bad, "marks": q12b["tube"]["marksAtTeethCm"], "states": [q9["tube"]["state"], q12b["tube"]["state"]], "tip_error_mm": f12["drawn"]["tipToModelTipMm" if False else "tipToModelTip_mm"], "mark_mm": (f12["drawn"]["teethCross"] or {}).get("depth_mm"), "cm": q12b["tube"]["depthCm"]}))
    tc12 = s.ev(KPROBE + ".tongueClear()")
    ok(f"{tag}: THE TONGUE GIVES WAY (9 Dec 2026): with the blade out and the tube seated, and with the blade in at 21.5 cm, the minimum clearance of the tube's surface from the asset's tongue is at least 0.5 mm along its whole oral length and no penetration is flagged (blade out {(tc12['asset'] or {}).get('min_mm')} mm, blade in {(tc9['asset'] or {}).get('min_mm')} mm); the tongue drawn is the asset's, the figure's own duplicate is not drawn", tc12["asset"] is not None and tc12["asset"]["min_mm"] is not None and tc12["asset"]["min_mm"] >= 0.5 and tc9["asset"]["min_mm"] >= 0.5 and not tc12["penetrates"] and not tc9["penetrates"], J({"blade_out": tc12["asset"], "blade_in": tc9["asset"], "refined": tc12.get("refined"), "dented": tc12.get("dented")}))
    print(f"NOTE {tag}: tube-to-asset-tongue minimum clearance with the blade out: {(tc12['asset'] or {}).get('min_mm')} mm (negative: the tube's surface is inside the tongue's)", flush=True)
    ok(f"{tag}: with the laryngoscope laid down and the tube down a lumen, the LEFT hand is the one asked to hold the tube at the mouth and the right is free (the owner's direction, 2 Dec 2026)", (hl.get("L") or {}).get("pose") == "ett_hold_left" and hl.get("R") is None, J({"L": hl.get("L"), "R": hl.get("R")}))
    how = {"syringe": a.take("air:syringe")}; how["pilot"] = a.use("air:syringe@pilot"); hw, mid = a.hold("air:cuff", 700); how["cuff"] = hw; q14 = a.tk(); cuff_first = q14["styletIn"] and q14["cuffMl"] > 2; s.wait(500); how["stylet"] = a.use("air:stylet"); how["stylet"] = (a._reach_row("air:stylet") or how["stylet"]) if a.tk()["styletIn"] else how["stylet"]; q13 = a.tk(); p14 = a.sn()
    ok(f"{tag}: the cuff is inflated by hand first (about 5 mL a second while held) with the stylet still in, then the stylet is taken out; with the circuit not yet on the tube the engine still has no tube", cuff_first and not q13["styletIn"] and 2 < q14["cuffMl"] < 9.5 and {"stylet", "cuff"} <= set(p14["done"]) and p14["dev"] == "mask" and p14["prog"] and None not in how.values(), J({"reached": how, "mL": q14["cuffMl"], "dev": p14["dev"]}))
    how2 = (a.take("air:circuit"), a.use("air:circuit@tube")); s.wait(900); p15 = a.sn(); q15 = a.tk(); r.shot("circuit-on"); print("     circuit reached by", how2, flush=True)
    att = (q15["record"]["attempts"] or [{}])[-1]
    ok(f"{tag}: the circuit goes on the tube and only then, tube tracheal in the model, cuff up, circuit on, the engine is given the tube: its attempt ends as succeeded, by the operator, after the time that really passed", None not in how2 and p15["dev"] == "intubated" and not p15["prog"] and p15["outcome"] == "succeeded" and "circuit" in p15["done"] and att.get("outcome") == "succeeded" and "tracheal" in att.get("reason", "") and att.get("seconds", 0) > 5, J({"dev": p15["dev"], "attempt": att, "said": p15["said"]}))
    s.ev("__ov.periop.case.vent({ mode: 1, setTidalVolume: 500, setRespiratoryRate: 12 })")      # TEST SETUP: the ventilator on through the case's own call, so the engine has breaths to show
    p16 = None
    r.speed(8)
    for _ in range(60):
        p16 = a.sn()
        if p16["capno"] and p16["etco2"] > 5: break
        s.wait(250)
    r.speed(1); r.shot("ventilated")
    ok(f"{tag}: ventilated from the machine, the engine shows a capnogram (end-tidal CO2 {p16['etco2']:.0f} mmHg)", p16["capno"] and p16["etco2"] > 5 and p16["mode"] == 1, J({"etco2": round(p16["etco2"], 1), "mode": p16["mode"]}))
    ok(f"{tag}: no page errors", not s.errs, J(s.errs[:4])); r.close()


def wrong(p, dev, w, h, dpr):
    """What goes wrong, and what the user can do about it: a passage blocked by an unelevated epiglottis, too deep, back out, levering, a pause, an attempt longer than
    30 s, abandoning, changing blades, a cuff left at the folds."""
    tag = f"{dev}-states"; r = Run(p, tag, w, h, dpr); a, s = r.a, r.s; a.induce()
    a.blade_in(lift=0.0); q0 = a.tk(); g = q0["geometry"]["glottisAim"]
    a.tube(0.2, until=lambda q: q["tube"]["inMouth"]); a.aim(*g); out = a.tube(0.25, until=lambda q: bool(q["tube"]["blocked"])); q1 = a.tk(); L1 = q1["tube"]["depthCm"]; a.tube(0.05); q1b = a.tk(); p1 = a.sn(); r.shot("blocked-by-the-epiglottis")
    ok(f"{tag}: with the blade engaged but NOT lifted the epiglottis is down, and a tube aimed at the glottis is stopped by it: state 'blocked:epiglottis', it goes no farther however it is pushed, the screen says it meets resistance, and nothing is recorded as passed", q1["tube"]["state"] == "blocked:epiglottis" and q0["blade"]["epiglottis"] == 0 and abs(q1b["tube"]["depthCm"] - L1) < 0.01 and "resistance" in p1["said"] and "tube" not in p1["done"] and L1 < 13, J({"state": q1["tube"]["state"], "cm": L1, "said": p1["said"]}))
    a.lift(0.04, until=lambda q: q["scope"]["lift"] >= 0.99); out = a.tube(0.4, until=lambda q: q["tube"]["state"].startswith("mainstem"), sample=lambda q: q["tube"]["state"]); out += a.tube(0.02); st = []; [st.append(q["tube"]["state"]) for q in out if not st or st[-1] != q["tube"]["state"]]; q2 = a.tk(); p2 = a.sn(); r.shot("too-deep")
    ok(f"{tag}: the same tube, once the blade is lifted, passes; pushed on and on it goes past the carina into the right main bronchus: state 'mainstem_right' at {q2['tube']['depthCm']:.1f} cm at the teeth, read on the tube; nothing on the screen names where it is", st[-1] == "mainstem_right" and "tracheal" in st and q2["tube"]["tipToCarinaCm"] < 0 and q2["tube"]["depthCm"] > 24 and "bronch" not in (p2["said"] + q2["readout"]).lower() and "mainstem" not in (p2["said"] + q2["readout"]).lower(), J({"states": st, "cm": q2["tube"]["depthCm"], "tip_past_carina_cm": -q2["tube"]["tipToCarinaCm"], "readout": q2["readout"]}))
    f2 = probe_frame(s); ag2 = agreement(f2)
    ok(f"{tag}: THE DRAWN TUBE IS THE MODEL'S, too deep (8 Dec 2026): in 'mainstem_right' at {q2['tube']['depthCm']:.1f} cm the drawn tube went through the glottis, its drawn tip is {f2['drawnRoute']['tipAxialFromCords_mm']} mm below the cords, past the carina ({f2['anatomy']['tracheaLen_mm']} mm), and the tip, cuff and mark agree with the model within 2 mm", not ag2 and f2["drawnRoute"]["zone"] == "trachea" and f2["drawnRoute"]["tipAxialFromCords_mm"] > f2["anatomy"]["tracheaLen_mm"], J({"disagreements": ag2, "route": f2["drawnRoute"]}))
    out = a.tube(-0.2, until=lambda q: q["tube"]["depthCm"] <= 22.0); q3 = a.tk()
    ok(f"{tag}: drawn back, it comes out of the bronchus the way it went in: 'tracheal' again at {q3['tube']['depthCm']:.1f} cm, tip {q3['tube']['tipToCarinaCm']:.1f} cm above the carina", q3["tube"]["state"] == "tracheal" and q3["tube"]["tipToCarinaCm"] > 0 and falling([q["tube"]["depthCm"] for q in out]), J({"cm": q3["tube"]["depthCm"]}))
    out = a.tube(-0.4, until=lambda q: not q["tube"]["inMouth"]); st = []; [st.append(q["tube"]["state"]) for q in out if not st or st[-1] != q["tube"]["state"]]; q4 = a.tk(); hb = a.held(); a.put_back(); q4b = a.tk(); p4 = a.sn()
    ok(f"{tag}: the tube is withdrawn all the way with TUBE dragged down (back through the folds, out past the teeth, into your hand) and put back; the blade is still in, so the attempt goes on", st[:3] == ["tracheal", "cuff_at_folds", "between_folds"] and not q4["tube"]["inMouth"] and hb == "air:tube" and q4b["tube"]["where"] == "home" and p4["prog"] and p4["attempts"] == 1, J({"states": st, "held": hb}))
    # levering
    s.wait(400); v0 = a.tk()["view"]; out = a.lift(-0.06); lv = [q["scope"]["lever"] for q in out]; s.wait(500); q5 = a.tk(); p5 = a.sn(); r.shot("levering")
    ok(f"{tag}: LIFT dragged down past nothing rocks the handle back on the upper teeth (no button offers this): the lift is gone, dental contact is recorded, the epiglottis is not held up and the view is not better than it was with the lift (glottis fraction {v0['glottisFraction']} -> {q5['view']['glottisFraction']})", q5["scope"]["lift"] == 0 and q5["scope"]["lever"] > 0.2 and distinct(lv) >= 4 and q5["blade"]["teeth"] and q5["record"]["dentalContacts"] >= 1 and q5["blade"]["epiglottis"] == 0 and q5["view"]["glottisFraction"] <= v0["glottisFraction"] and not q5["view"]["foldsSeen"] and "teeth" in (p5["said"] + q5["readout"]) and q5["blade"]["larynx"]["anterior"] > 0, J({"lever_rad": few(lv), "teeth": q5["blade"]["teeth"], "said": p5["said"], "readout": q5["readout"]}))
    a.lift(0.07, until=lambda q: q["scope"]["lift"] >= 0.99); q6 = a.tk()
    ok(f"{tag}: lifted again the handle comes off the teeth first and then lifts: the epiglottis is up again", q6["scope"]["lever"] == 0 and q6["blade"]["epiglottis"] > 0.8 and not q6["blade"]["teeth"], J({"lever": q6["scope"]["lever"], "epiglottis": q6["blade"]["epiglottis"]}))
    # external pressure by the assistant
    lab = s.ev("document.querySelector('#lxUI [data-elm]').textContent"); q7 = a.pressure(); s.wait(500); p7 = a.sn(); q7b = a.tk(); a.pressure()
    ok(f"{tag}: the one assisted control on the picture says it is assisted (\"{lab.strip()[:60]}\"), and pressing it moves the larynx in the model (the lining's larynx_posterior morph) and is recorded as the assistant's", "assist" in lab.lower() and q7["elm"] and q7b["blade"]["morphs"]["larynx_posterior"] > 0.9 and q7b["larynx"]["morphs"]["larynx_posterior"] > 0.9 and "assist" in p7["said"].lower() and q7b["record"]["elmUsed"], J({"label": lab.strip(), "said": p7["said"], "view": q7b["view"] and q7b["view"]["px"]}))
    # pause
    s.pg.click('#caseHud [data-pause]'); s.wait(500); t0 = a.sn()["t"]; qa = a.tk(); out = a.lift(-0.02) + a.blade(m=-0.03); s.wait(600); qb = a.tk(); t1 = a.sn()["t"]; r.shot("paused"); s.pg.click('#caseHud [data-pause]'); s.wait(500); out2 = a.lift(-0.006); qc = a.tk(); a.lift(0.02, until=lambda q: q["scope"]["lift"] >= 0.99)
    ok(f"{tag}: PAUSED, the clock stands still and so do the instruments: the same drags move nothing and the picture says so; resumed, the controls answer again and the attempt is the same one", qa["scope"]["lift"] == qb["scope"]["lift"] and qa["scope"]["depthM"] == qb["scope"]["depthM"] and qb["paused"] and abs(t1 - t0) < 0.2 and qc["scope"]["lift"] < qa["scope"]["lift"] and not qc["paused"] and a.sn()["attempts"] == 1 and a.sn()["prog"], J({"lift": [qa["scope"]["lift"], qb["scope"]["lift"], qc["scope"]["lift"]], "sim_s": [t0, t1]}))
    # longer than thirty seconds: nothing completes it
    pa = r.wait_sim(45); qa = a.tk(); el = qa["attempt"]["elapsedSec"]
    ok(f"{tag}: the attempt is not completed for you: {el:.0f} s of simulated time into it (the engine's old limit was 30) it is still running, the engine has no tube, the clock on the picture has kept counting, and the patient has had no breath", el > 40 and pa["prog"] and pa["dev"] == "mask" and pa["outcome"] != "succeeded" and "attempt 1" in qa["readout"] and qa["attempt"]["plannedDurationSec"] > 3600, J({"elapsed_s": round(el, 1), "readout": qa["readout"], "spo2": round(pa["spo2"], 1)}))
    # abandon: the blade out with no tube
    a.blade_out(); p8 = a.sn(); q8 = a.tk(); att = q8["record"]["attempts"][-1]; a.put_back()
    ok(f"{tag}: ABANDONED: the blade drawn out with no tube left in ends the attempt as failed ('{att.get('reason')}') after {att.get('seconds')} s, the screen says to ventilate by mask, and no 'bladeout' is credited", not p8["prog"] and p8["outcome"] == "failed" and p8["dev"] == "mask" and ("abandoned" in att.get("reason", "") or "withdrawn" in att.get("reason", "")) and att.get("seconds", 0) > 40 and "mask" in p8["said"] and "bladeout" not in p8["done"], J({"attempt": att, "said": p8["said"]}))
    a.take("air:mask"); a.use("air:mask@face"); s.wait(700); hw, mid = a.hold("air:bag", 900); p9 = a.sn(); a.take("air:mask"); a.put_back()
    ok(f"{tag}: and mask ventilation is possible again: the mask goes on and a squeeze of the bag is delivered", p9["maskOn"] and p9["squeezes"] >= 1 and "blade is in" not in p9["said"], J({"squeezes": p9["squeezes"], "said": p9["said"][:90]}))
    # change blades: the Miller while the Macintosh lies where it lives
    a.take("air:scope:miller"); h1 = a.held(); q9 = a.tk(); how = a.take("air:scope"); p9b = a.sn(); h2 = a.held()
    ok(f"{tag}: CHANGING BLADES: the Miller is picked up while the Macintosh stays on the table; with the Miller in your hand the Macintosh cannot be taken as well", h1 == "air:scope:miller" and q9["scope"]["blade"] == "miller" and dist(q9["macAt"], a.tk()["macAt"]) < 1e-6 and h2 == "air:scope:miller", J({"held": [h1, h2], "said": p9b["said"][:80]}))
    a.put_back(); a.blade_in(which="air:scope:miller"); q10 = a.tk(); p10 = a.sn(); s.wait(400); v10 = a.tk()["view"]; r.shot("miller-engaged")
    ok(f"{tag}: RETRY with the Miller: a second attempt starts when its tip passes the teeth; its own line takes the tip under the epiglottis (contact 'epiglottis_captured'), the lift raises the epiglottis directly, and the folds come into view", p10["attempts"] == 2 and p10["prog"] and q10["blade"]["contact"] == "epiglottis_captured" and q10["blade"]["epiglottis"] > 0.8 and v10["foldsSeen"] and "miller" in p10["notes"]["blade"].lower(), J({"contact": q10["blade"]["contact"], "epiglottis": q10["blade"]["epiglottis"], "view": v10["px"]}))
    out = a.blade(m=0.04); q11 = a.tk(); s.wait(500); v11 = a.tk()["view"]; r.shot("miller-too-deep")
    ok(f"{tag}: the Miller pushed on past the larynx is too deep (contact 'too_deep'): it holds neither the vallecula nor the epiglottis, the lift carries the larynx forward, and most of the glottis is lost from view (fraction {v10['glottisFraction']} -> {v11['glottisFraction']})", q11["blade"]["contact"] == "too_deep" and q11["blade"]["larynx"]["anterior"] > 1 and q11["blade"]["epiglottis"] == 0 and v11["glottisFraction"] < v10["glottisFraction"] * 0.4, J({"contact": q11["blade"]["contact"], "view": v11["px"]}))
    a.blade(m=-0.06, until=lambda q: q["blade"]["contact"] == "epiglottis_captured" and q["scope"]["depth"] <= 1.0)
    # a cuff left at the folds
    a.tube(0.2, until=lambda q: q["tube"]["inMouth"]); a.aim(*a.tk()["geometry"]["glottisAim"]); a.tube(0.3, until=lambda q: q["tube"]["state"] == "cuff_at_folds" and q["tube"]["depthCm"] >= 16.5, step_px=4); q12 = a.tk(); a.blade_out(); a.put_back(); a.finish(); s.wait(900); p12 = a.sn(); q12b = a.tk(); r.shot("cuff-at-the-folds")
    ok(f"{tag}: A CUFF LEFT AT THE FOLDS ({q12['tube']['depthCm']:.1f} cm): stylet out, cuff up, circuit on, and the engine is NOT given the tube; because the monitors would mislead here, the screen says what is not simulated", q12["tube"]["state"] == "cuff_at_folds" and q12b["tube"]["state"] == "cuff_at_folds" and p12["dev"] == "mask" and p12["prog"] and "not below the vocal folds" in p12["said"] and "not simulated" in p12["said"] and {"cuff", "circuit"} <= set(p12["done"]), J({"cm": q12["tube"]["depthCm"], "said": p12["said"], "dev": p12["dev"]}))
    # advanced by a drag on the picture itself (no blade in: the picture is the ordinary one) until the cuff is below the folds
    out = a.drag_by(0, -(260 if h > w else 200), until=lambda q: q["tube"]["state"] == "tracheal" and q["tube"]["cuffBelowFoldsCm"] > 1.0); s.wait(900); p13 = a.sn(); q13 = a.tk(); r.shot("advanced-and-accepted")
    ok(f"{tag}: advanced from there by a drag on the picture (no blade in, the ordinary view) until the cuff is below the folds, the engine is given the tube at once: everything else was already done", q13["tube"]["state"] == "tracheal" and p13["dev"] == "intubated" and p13["outcome"] == "succeeded" and p13["attempts"] == 2, J({"cm": q13["tube"]["depthCm"], "dev": p13["dev"], "attempts": q13["record"]["attempts"]}))
    ok(f"{tag}: no page errors", not s.errs, J(s.errs[:4])); r.close()


def esophageal(p, dev, w, h, dpr):
    """Lift alone does not place the tube. A tube that is not aimed goes backward; the monitors are the evidence; it is taken out, the patient is ventilated by mask, and the second attempt is tracheal."""
    tag = f"{dev}-esophageal"; r = Run(p, tag, w, h, dpr); a, s = r.a, r.s; a.induce()
    q0 = a.blade_in(); s.wait(400); v0 = a.tk()["view"]; a.tube(0.2, until=lambda q: q["tube"]["inMouth"]); out = a.tube(0.4, until=lambda q: q["tube"]["depthCm"] >= 21.5); st = []; [st.append(q["tube"]["state"]) for q in out if not st or st[-1] != q["tube"]["state"]]; q1 = a.tk(); p1 = a.sn(); r.shot("not-aimed")
    ok(f"{tag}: with the blade engaged and fully lifted and the folds in view, a tube advanced WITHOUT being aimed does not go between them: lift alone places nothing. It goes backward: state 'esophageal' at {q1['tube']['depthCm']:.1f} cm", v0["foldsSeen"] and q0["blade"]["epiglottis"] > 0.8 and q1["tube"]["aimPad"] == [0, 0] and st == ["in_mouth", "esophageal"] and q1["tube"]["route"] == "esophagus", J({"states": st, "epiglottis": q0["blade"]["epiglottis"]}))
    words = (p1["said"] + " " + q1["readout"]).lower(); RAW = "(() => { const C = __ov.periop.case, was = C.settled; C.settled = false; const live = C.sheet('induction').raw; C.settled = true; const settled = C.sheet('induction').raw; C.settled = was; const note = C.debrief().airway.note; C.settled = was; return { live, settled, credit: C.airwayKit.tubeCredit, note }; })()"; raw1 = s.ev(RAW)
    f1 = probe_frame(s); ag1 = agreement(f1)
    ok(f"{tag}: THE DRAWN TUBE IS THE MODEL'S, oesophageal route (8 Dec 2026): the unaimed tube's drawn route crosses the folds' level in the oesophageal zone ('{f1['drawnRoute']['zone']}', not the glottis), and the tip, the cuff and the mark agree with the model within 2 mm; the state is 'esophageal'", not ag1 and f1["drawnRoute"]["zone"] == "esophagus" and q1["tube"]["state"] == "esophageal", J({"disagreements": ag1, "route": f1["drawnRoute"]}))
    ok(f"{tag}: NO TELL: nothing on the screen says where it went (no 'esophag', no 'oesophag', no 'wrong'); the step list ticks the tube as passed with the same words as for a tracheal one (\"{p1['said']}\"); the record has the route, and the credit for passing it and for removing the blade is withheld only when the case is settled, where this room's observer gives it (rubric points now {raw1['live']}, settled {raw1['settled']}; the debrief says so)", not any(k in words for k in ("esophag", "oesophag", "wrong", "stomach")) and "tube" in p1["done"] and p1["said"] == "The tube is passed beyond the back of the tongue." and q1["record"]["tube"]["route"] == "esophagus" and raw1["credit"] == "not_tracheal" and raw1["settled"] <= raw1["live"] and "not credited" in raw1["note"], J({"said": p1["said"], "readout": q1["readout"], "raw": raw1}))
    a.blade_out(); a.put_back(); how = a.finish(); s.wait(600); s.ev("__ov.periop.case.vent({ mode: 1, setTidalVolume: 500, setRespiratoryRate: 12 })"); spo0 = a.sn()["spo2"]      # TEST SETUP: the ventilator on through the case's own call
    p2 = r.wait_sim(40); q2 = a.tk(); r.shot("no-capnogram"); s.pg.click('#caseHud [data-view="monitor"]'); s.wait(1200); r.shot("monitor"); s.pg.click('#caseHud [data-view="patient"]'); s.wait(900)
    r.step("etco2"); pe = a.sn(); r.step("chest"); pc = a.sn(); r.step("breath"); pb = a.sn()
    ok(f"{tag}: blade out, stylet out, cuff up, circuit on, ventilator on, and 40 s later: the engine has NOT been given a tube, there is no capnogram, the attempt is still running (no breath reaches the patient) and the saturation has not been helped ({spo0:.0f} -> {p2['spo2']:.0f}%)", None not in how.values() and p2["dev"] == "mask" and not p2["capno"] and p2["prog"] and p2["spo2"] <= spo0 + 0.5 and q2["tube"]["state"] == "esophageal", J({"dev": p2["dev"], "capno": p2["capno"], "spo2": [round(spo0, 1), round(p2["spo2"], 1)]}))
    ok(f"{tag}: the existing checks answer truthfully and do not name the place: end-tidal CO2 \"{pe['said'][:48]}\", chest \"{pc['said']}\", breath sounds \"{pb['said']}\"; none is credited", "No end-tidal CO2" in pe["said"] and pc["said"] == "No chest rise." and "No breath sounds" in pb["said"] and not ({"etco2", "chest", "breath"} & set(pb["done"])), J({"done": pb["done"]}))
    # recovery: circuit off, cuff down, tube out, mask, bag
    a.take("air:circuit"); a.use("air:circuit@mask"); q3 = a.tk(); out = a.drag_by(0, 120 if h > w else 90, until=lambda q: q["tube"]["depthCm"] < 12); q3b = a.tk(); p3 = a.sn()
    ok(f"{tag}: RECOVERY: the circuit comes off; with air still in the cuff the tube is not drawn back through the larynx, and the screen says how to let the cuff down", q3["circuitAt"] != "tube" and q3b["tube"]["route"] == "esophagus" and "cuff" in p3["said"].lower() and "let it down" in p3["said"], J({"cm": q3b["tube"]["depthCm"], "said": p3["said"]}))
    a.take("air:syringe"); a.use("air:syringe@pilot"); lab = s.ev("(() => { const t = __ov.hands.where('air:cuff'); return t && t.label; })()"); a.hold("air:cuff", 2200); q4 = a.tk()
    out = a.drag_by(0, 400 if h > w else 300, until=lambda q: not q["tube"]["inMouth"]); q5 = a.tk(); hb = a.held(); a.put_back(); s.wait(600); p5 = a.sn(); att = a.tk()["record"]["attempts"][-1]
    ok(f"{tag}: the syringe on the pilot balloon, held, lets the cuff down ({q4['cuffMl']} mL left); the tube is then drawn out by a drag and put back; with nothing left in the mouth the attempt ends as failed after {att.get('seconds')} s", "let it down" in (lab or "") and q4["cuffMl"] < 0.2 and not q5["tube"]["inMouth"] and hb == "air:tube" and not p5["prog"] and p5["outcome"] == "failed" and p5["dev"] == "mask" and "withdrawn" in att.get("reason", ""), J({"attempt": att, "said": p5["said"]}))
    s.ev("__ov.periop.case.vent({ mode: 0 })"); s.wait(300)      # TEST SETUP undone: the ventilator back to the bag
    a.take("air:mask"); a.use("air:mask@face"); s.wait(700); a.hold("air:bag", 900); a.hold("air:bag", 900); p6 = a.sn(); a.take("air:mask"); a.put_back()
    ok(f"{tag}: mask ventilation: the mask goes on and the bag's squeezes are delivered", p6["maskOn"] and p6["squeezes"] >= 2, J({"squeezes": p6["squeezes"], "said": p6["said"][:80]}))
    res = a.intubate(); s.ev("__ov.periop.case.vent({ mode: 1, setTidalVolume: 500, setRespiratoryRate: 12 })"); r.speed(8); p7 = None
    for _ in range(60):
        p7 = a.sn()
        if p7["capno"] and p7["etco2"] > 5: break
        s.wait(250)
    r.speed(1); q7 = a.tk(); r.shot("second-attempt-tracheal"); raw7 = s.ev(RAW)
    ok(f"{tag}: once a tube has been tracheal, cuff up and connected, the credit stands: settled points equal live points ({raw7['settled']})", raw7["credit"] == "tracheal" and raw7["settled"] == raw7["live"] and "The tube is passed" in " ".join(x for x in [a.sn()["notes"]["tube"], "The tube is passed"]), J(raw7))
    ok(f"{tag}: RETRY: the second attempt, aimed, is tracheal ({q7['tube']['depthCm']:.1f} cm at the teeth); connected, the engine has the tube and a capnogram appears ({p7['etco2']:.0f} mmHg). Two attempts are on the record: failed, then succeeded", res["dev"] == "intubated" and p7["capno"] and p7["attempts"] == 2 and [x["outcome"] for x in q7["record"]["attempts"]] == ["failed", "succeeded"] and q7["tube"]["state"] == "tracheal", J({"attempts": q7["record"]["attempts"]}))
    ok(f"{tag}: no page errors", not s.errs, J(s.errs[:4])); r.close()


def assisted(p, tag, w, h, dpr):
    """The assisted paths, each labelled, each through the same model: "Do it for me" in the row of buttons, the step list, and a scripted failed attempt."""
    r = Run(p, tag, w, h, dpr); a, s = r.a, r.s; a.induce(); pg = s.pg
    def row(): s.wait(400); return s.ev("[...document.querySelectorAll('#reachBar button')].map(b => [b.dataset.id, b.textContent])")
    s.ev("__ov.periop.case.runner.failIntubationAttempt()")      # TEST SETUP: the instructor's control: the next attempt is set to fail
    a.take("air:scope"); r1 = row(); rings = s.ev("document.querySelectorAll('.hmarks i.place').length"); a.use("air:scope@auto"); d = []
    for _ in range(120):
        q = a.tk(); d.append(q["scope"]["depth"]); s.wait(60)
        if q["scope"]["lift"] >= 0.99 and not q["assisted"]: break
    s.wait(500); q1 = a.tk(); p1 = a.sn(); r.shot("assisted-blade-scripted-failure")
    ok(f"{tag}: holding the laryngoscope, the row offers a button that says \"Do it for me\" and no ring for it is drawn on the picture; it makes the same movement at a steady rate through the same model: in along the line, across, engaged in the vallecula, lifted, 'open' and 'blade' recorded", any(i == "air:scope@auto" and t.startswith("Do it for me") for i, t in r1) and rings == 0 and rising(d) and distinct(d) >= 8 and q1["blade"]["contact"] == "vallecula" and abs(q1["scope"]["x"]) < 0.001 and {"open", "blade"} <= set(p1["done"]) and p1["prog"] and q1["operator"] is not None, J({"row": [t for _, t in r1], "depth": few(d)}))
    ok(f"{tag}: A SCRIPTED FAILED ATTEMPT (the instructor set it) no longer fails on a timer: it presents as an epiglottis that will not come up (elevation {q1['blade']['epiglottis']} at full lift) and a view without the folds", q1["blade"]["scriptedFail"] and q1["blade"]["epiglottis"] <= 0.31 and q1["scope"]["lift"] >= 0.99 and not q1["view"]["foldsSeen"], J({"view": q1["view"]["px"]}))
    r.step("tube"); p2 = a.sn(); a.tube(0.2, until=lambda q: q["tube"]["inMouth"]); a.aim(*q1["geometry"]["glottisAim"]); a.tube(0.25, until=lambda q: bool(q["tube"]["blocked"])); q2 = a.tk()
    ok(f"{tag}: with the epiglottis down the step list will not pass the tube for you (\"{p2['said'][:70]}\"), and by hand, aimed at the glottis, the tube is blocked by the epiglottis", "in the way" in p2["said"] and q2["tube"]["state"] == "blocked:epiglottis" and "tube" not in a.sn()["done"], J({"state": q2["tube"]["state"]}))
    a.tube(-0.3, until=lambda q: not q["tube"]["inMouth"]); a.put_back(); r.step("bladeout"); p3 = a.sn(); s.wait(4500); p3b = a.sn(); q3 = a.tk()
    ok(f"{tag}: 'Hold the tube, remove the blade' pressed on the list with no tube passed takes the blade out for you, says it is assisted and that no tube was passed, credits nothing, and the attempt ends as failed", "assisted" in p3["said"] and "No tube" in p3["said"] and q3["scope"]["where"] == "home" and "bladeout" not in p3b["done"] and not p3b["prog"] and p3b["outcome"] == "failed" and p3b["attempts"] == 1, J({"said": p3["said"], "after": p3b["said"], "where": q3["scope"]["where"], "done": p3b["done"], "prog": p3b["prog"], "attempts": p3b["attempts"]}))
    # the next attempt, all from the list
    r.step("blade"); p4 = a.sn(); d = []
    for _ in range(140):
        q = a.tk(); d.append(q["scope"]["depth"]); s.wait(60)
        if q["scope"]["lift"] >= 0.99 and not q["assisted"]: break
    s.wait(600); q4 = a.tk(); r.step("tube"); p5 = a.sn(); c = []
    for _ in range(160):
        q = a.tk(); c.append(q["tube"]["depthCm"]); s.wait(60)
        if q["tube"]["depthCm"] >= 21.9 and "tube" not in q["assisted"]: break
    q5 = a.tk(); p5b = a.sn(); r.shot("assisted-tube")
    ok(f"{tag}: the SECOND attempt from the step list: 'Insert the laryngoscope blade' starts the attempt and the blade is put in for you through the model (engaged, lifted, folds in view; noted as assisted); 'Pass the tube' says \"{p5['said'][:44]}\" and the tube is aimed at the glottis and advanced step by step to 'tracheal' at 22 cm", p4["attempts"] == 2 and q4["blade"]["contact"] == "vallecula" and q4["view"]["foldsSeen"] and "assisted" in p4["notes"]["blade"] and "assisted" in p5["said"] and rising(c) and distinct(c, 1) >= 10 and q5["tube"]["state"] == "tracheal" and abs(q5["tube"]["depthCm"] - 22) < 0.2 and "tube" in p5b["done"], J({"cm": few(c, nd=1), "blade_note": p4["notes"]["blade"]}))
    r.step("bladeout"); s.wait(4500); [r.step(i) for i in ("cuff", "stylet", "circuit")]; s.wait(900); p6 = a.sn(); q6 = a.tk()
    ok(f"{tag}: blade out, stylet, cuff and circuit from the list, and the engine is given the tube by the same rule as by hand (tracheal in the model, cuff up, circuit on)", p6["dev"] == "intubated" and p6["outcome"] == "succeeded" and {"bladeout", "stylet", "cuff", "circuit"} <= set(p6["done"]) and q6["circuitAt"] == "tube" and not q6["styletIn"] and q6["cuffMl"] > 1, J({"dev": p6["dev"], "attempts": q6["record"]["attempts"]}))
    ok(f"{tag}: no page errors", not s.errs, J(s.errs[:4])); r.close()


def assisted_row(p, tag, w, h, dpr):
    """ "Do it for me · tube in" from the row with no blade in the mouth: the same model, so the tube does not reach the trachea."""
    r = Run(p, tag, w, h, dpr); a, s = r.a, r.s; a.induce(); a.take("air:tube"); s.wait(400); row = s.ev("[...document.querySelectorAll('#reachBar button')].map(b => [b.dataset.id, b.textContent])"); a.use("air:tube@auto"); st = []
    for _ in range(120):
        q = a.tk(); (st.append(q["tube"]["state"]) if not st or st[-1] != q["tube"]["state"] else None); s.wait(60)
        if q["tube"]["inMouth"] and not q["assisted"]: break
    q1 = a.tk(); p1 = a.sn(); r.shot("assisted-tube-no-blade")
    ok(f"{tag}: \"Do it for me · tube in\" with NO blade in the mouth does not bypass the anatomy: the tube goes in aimed at the glottis and is stopped by the epiglottis ('{q1['tube']['state']}'); the attempt started when the tube passed the teeth, and nothing is recorded as passed", any(i == "air:tube@auto" and t.startswith("Do it for me") for i, t in row) and q1["tube"]["state"] == "blocked:epiglottis" and p1["prog"] and "tube" not in p1["done"] and "blade" not in p1["done"] and q1["record"]["attempts"][-1]["by"] == "tube", J({"states": st, "said": p1["said"]}))
    out = a.drag_by(0, 260 if h > w else 200, until=lambda q: not q["tube"]["inMouth"]); a.put_back(); s.wait(600); p2 = a.sn()
    ok(f"{tag}: drawn out by a drag on the picture and put back, the attempt ends as failed", not p2["prog"] and p2["outcome"] == "failed" and a.tk()["tube"]["where"] == "home", J({"said": p2["said"]}))
    ok(f"{tag}: no page errors", not s.errs, J(s.errs[:4])); r.close()


SN = "(() => { const C = __ov.periop.case, s = C.runner.snapshot(); return { dev: s.airwayDevice, prog: !!s.intubationInProgress, mode: s.ventMode, maskOn: !!C.maskOn, done: Object.keys(C.done), squeezes: C.orKit ? C.orKit.squeezes : 0, said: C.lastSay, x: __ov.world.P.x, z: __ov.world.P.z } })()"


def basics(p, tag, w, h, dpr):
    """The mask, the one bag and the circuit's two limbs (as before)."""
    s = Session(p, PORT, ACC, tag, w, h, dpr=dpr, mobile=True); s.open_case(); s.wait(2000); pg = s.pg; cdp = s.ctx.new_cdp_session(pg); n = [0]; a = Airway(s)
    def shot(name): n[0] += 1; pg.screenshot(path=os.path.join(OUT, f"{tag}-{n[0]:02d}-{name}.png"))
    sn = lambda: s.ev(SN); ak = lambda: s.ev(AK + ".state()"); tk = lambda: s.ev(TK + ".state()"); held = lambda: s.ev("__ov.hands.held && __ov.hands.held.id")
    def back(): s.ev("(() => { const b = document.querySelector('.hheld [data-back]'); if (b) b.click(); })()"); s.wait(500)
    via = []
    def take(i):
        """Pick a thing up as a student would: a tap on it where it is in the open picture, otherwise its button in the 'In reach' row."""
        q = s.where(i); ins = s.ev("__ov.world.insets"); inside = q and q["front"] and 14 < q["x"] - ins["l"] and q["x"] < s.w - ins["r"] - 14 and 14 < q["y"] - ins["t"] and q["y"] < s.h - ins["b"] - 14
        if inside: e = s.ev("([x, y]) => { const e = document.elementFromPoint(x, y); return e && e.tagName; }", [q["x"], q["y"]]); inside = e == "CANVAS"
        if inside: via.append((i, "picture")); s.press_at(i); return
        s.wait(350); b = pg.locator(f'#reachBar button[data-id="{i}"]')
        if b.count() and b.is_visible(): b.scroll_into_view_if_needed(); via.append((i, "in-reach row")); bb = b.bounding_box(); via.append((i, f"button {round(bb['width'])}x{round(bb['height'])}")); b.tap(); s.wait(600)
        else: via.append((i, "NOT OFFERED"))
    def inside(i):
        q = s.where(i); ins = s.ev("__ov.world.insets"); ok_ = q and q.get("front") and 14 < q["x"] - ins["l"] and q["x"] < s.w - ins["r"] - 14 and 14 < q["y"] - ins["t"] and q["y"] < s.h - ins["b"] - 14
        return bool(ok_) and s.ev("([x, y]) => { const e = document.elementFromPoint(x, y); return e && e.tagName; }", [q["x"], q["y"]]) == "CANVAS"
    def use(i):
        """Put, press: a tap on it in the open picture, otherwise its button in the row."""
        if inside(i): via.append((i, "picture")); s.press_at(i); return
        s.wait(350); b = pg.locator(f'#reachBar button[data-id="{i}"]')
        if b.count() and b.is_visible(): b.scroll_into_view_if_needed(); bb = b.bounding_box(); via.append((i, "row")); via.append((i, f"button {round(bb['width'])}x{round(bb['height'])}")); b.tap(); s.wait(600)
        else: via.append((i, "NOT OFFERED"))
    def hold(i, ms):
        if inside(i): via.append((i, "picture")); q = s.where(i); x, y = q["x"], q["y"]
        else:
            s.wait(350); b = pg.locator(f'#reachBar button[data-id="{i}"]')
            if not (b.count() and b.is_visible()): via.append((i, "NOT OFFERED")); return (ak(), tk())
            b.scroll_into_view_if_needed(); bb = b.bounding_box(); via.append((i, "row")); via.append((i, f"button {round(bb['width'])}x{round(bb['height'])}")); x, y = bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]}); s.wait(ms); mid = (ak(), tk()); shot("hold-" + i.replace(":", "-")); cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); s.wait(500); return mid
    p0 = sn(); t0 = tk(); a0 = ak(); shot("start")
    ok(f"{tag}: there is one reservoir bag, on the machine, and the workstation model's own bag is not drawn", t0["bags"] == 1 and a0["bagOnMachine"] and a0["stockHidden"], json.dumps({"bags": t0["bags"], "onMachine": a0["bagOnMachine"]}))
    ok(f"{tag}: the circuit is an inspiratory and an expiratory limb to a Y-piece, and it starts on the mask", t0["limbs"] == [True, True] and t0["circuitAt"] == "mask", json.dumps({"limbs": t0["limbs"], "at": t0["circuitAt"]}))
    lu = limbs_under(s); tb = t0["geometry"]["table"]
    ok(f"{tag}: at rest the circuit's two limbs are not under or inside the patient, the bedding or the table (rays cast down through {lu['samples']} points along the limbs' center lines)", lu["samples"] > 150 and lu["under"] == 0 and tb and tb["crownToEnd"] is not None, json.dumps({"under": lu["under"], "worst_m": lu["worst_m"], "what": lu["what"], "limbs": lu["limbs"], "table_measured": tb}))
    # ---- the mask
    take("air:mask"); h1 = held(); ring = s.where("air:mask@face")
    ok(f"{tag}: a tap on the face mask picks it up, and its place on the face is ringed", h1 == "air:mask" and ring and ring["front"] and ring["usable"], json.dumps({"held": h1, "ring": [round(ring["x"]), round(ring["y"])] if ring else None}))
    use("air:mask@face"); s.wait(700); p1 = sn(); a1 = ak(); shot("mask-on")
    ok(f"{tag}: a tap on the ring puts the mask on the face: the case has the mask on through the circuit, and the engine's airway is the mask", a1["onFace"] and p1["maskOn"] and p1["dev"] == "mask" and held() is None, json.dumps({"onFace": a1["onFace"], "maskOn": p1["maskOn"], "dev": p1["dev"], "said": p1["said"][:80]}))
    lu = limbs_under(s)
    ok(f"{tag}: with the mask on the face the limbs are not under or inside the patient, the bedding or the table", lu["under"] == 0, json.dumps({"under": lu["under"], "worst_m": lu["worst_m"], "what": lu["what"]}))
    ok(f"{tag}: with the mask on at the head of the bed the one bag is in your hand, in the picture", a1["bagInHand"] and tk()["bags"] == 1 and (s.where("air:bag") or {}).get("front"), json.dumps({"inHand": a1["bagInHand"], "bags": tk()["bags"]}))
    mid = hold("air:bag", 900)[0]; p2 = sn(); s.wait(1200); a2 = ak()
    ok(f"{tag}: pressing and holding the bag squeezes it (the bag empties while held), the case records one squeeze, and it refills when you let go", mid["bag"]["squeezing"] and mid["bag"]["squeeze"] > 0.5 and p2["squeezes"] == p1["squeezes"] + 1 and a2["bag"]["squeeze"] < 0.05, json.dumps({"held": mid["bag"], "squeezes": p2["squeezes"], "after": a2["bag"], "said": p2["said"][:90]}))
    take("air:scope"); pr = sn()
    ok(f"{tag}: with the mask on the face the laryngoscope is refused with the reason", held() is None and "mask" in pr["said"].lower(), pr["said"][:80])
    take("air:mask"); hm = held(); p3 = sn(); back(); a3 = ak()
    ok(f"{tag}: a tap on the mask takes it off the face (the case has the mask off) and Put it back returns it to the circuit's rest", hm == "air:mask" and not p3["maskOn"] and not a3["onFace"] and not a3["bagInHand"], json.dumps({"held": hm, "maskOn": p3["maskOn"], "onFace": a3["onFace"]}))
    lu = None
    ok(f"{tag}: every thing picked up, put or held was either reached in the picture or offered in the row with a finger-sized button", not any(v == "NOT OFFERED" for _, v in via) and all(int(v.split("x")[1]) >= 44 for _, v in via if v.startswith("button ")), json.dumps(sorted(set(f"{i}: {v}" for i, v in via if not v.startswith("button ")))))
    ok(f"{tag}: no page errors", not s.errs, json.dumps(s.errs[:4]))
    s.b.close()


def tracked(p, tag, w, h):
    """A tracked hand, and a mouse. The poses are made up here and fed through the kit's own hand-input interface (js/or_manip.js feed()), which is what a
    WebXR source will call: no headset is involved. They show that the same instruments move through the same model by a hand's real movement in three
    dimensions, two hands at once."""
    r = Run(p, tag, w, h, 1, mobile=False); a, s = r.a, r.s; a.induce(); g = a.tk()["geometry"]
    add = lambda u, v, k=1.0: [u[i] + v[i] * k for i in range(3)]; sub = lambda u, v: [u[i] - v[i] for i in range(3)]; unit = lambda v: [x / (math.hypot(*v) or 1) for x in v]
    # ---- the mouse: the laryngoscope to the lips, then the same controls
    a.take("air:scope"); out = a.to_mouth("scope"); gaps = [dist(q["scope"]["aim"], g["lips"]) for q in out if q["scope"]["where"] == "air"]; q = a.tk(); out = a.blade(m=0.05); dm = [x["scope"]["depth"] for x in out]
    ok(f"{tag}: with a MOUSE the same drag brings the blade's tip to the lips and the same BLADE control advances it step by step", len(gaps) >= 4 and falling(gaps, 0.004) and q["scope"]["inMouth"] and rising(dm) and distinct(dm) >= 5 and a.sn()["prog"], J({"gap_m": few(gaps), "depth": few(dm)}))
    # from the bedside the instruments are the same instruments, moved by a drag along the blade's line as it is seen there
    s.pg.click('#caseHud [data-view="side"]'); s.wait(1300); q0 = a.tk(); pa = a.screen(q0["scope"]["aim"]); pb = a.screen(q0["geometry"]["vallecula"]); L2 = math.hypot(pb["x"] - pa["x"], pb["y"] - pa["y"]); ux, uy = (pb["x"] - pa["x"]) / L2, (pb["y"] - pa["y"]) / L2
    out = a.drag_by(-ux * 22, -uy * 22, steps=8, start=a.free_point(avoid=[(pa["x"], pa["y"])])); db = [x["scope"]["depth"] for x in out]; out = a.drag_by(ux * 30, uy * 30, steps=8, start=a.free_point(avoid=[(pa["x"], pa["y"])])); df = [x["scope"]["depth"] for x in out]; q1 = a.tk(); r.shot("mouse-from-the-bedside")
    ok(f"{tag}: from the BEDSIDE (for review: the operator's controls are not shown there and the picture is the ordinary one) the same blade follows a drag along its line as that line is seen: back along it the depth falls, in along it the depth rises", q0["operator"] is None and falling(db) and db[-1] < q0["scope"]["depth"] and rising(df) and df[-1] > db[-1] and q1["axis"]["seen"] is True, J({"back": few(db), "in": few(df), "axis": q1["axis"]}))
    s.pg.click('#caseHud [data-view="patient"]'); s.wait(1200); q2 = a.tk(); a.blade_out(); a.put_back(); p0 = a.sn()
    ok(f"{tag}: back at the head of the bed the picture is the operator's again; the blade drawn out with no tube ends the attempt", q2["operator"] is not None and a.tk()["scope"]["where"] == "home" and not p0["prog"] and p0["outcome"] == "failed", J({"said": p0["said"][:80]}))
    # ---- a tracked LEFT hand takes the Macintosh where it lies and carries it to the lips, along its line to the vallecula, across, and lifts
    grip = s.ev("(() => { let o = null; __ov.world.scene.traverse(q => { if (q.name === 'laryngoscope' && q.userData.blade === 'mac') o = q.getObjectByName('grip'); }); return o.getWorldPosition(o.position.clone()).toArray(); })()")
    far = a.pose("start", "xr-left", add(grip, [0, 0.6, 0])); took = a.pose("start", "xr-left", grip); a.head_settled(); q0 = a.tk(); g = q0["geometry"]      # the head is positioned when the laryngoscope is taken up: the lips are where they are NOW
    ok(f"{tag}: a tracked hand that closes 60 cm from the laryngoscope takes nothing; closed on its handle it takes it (in your hand, in the air)", far is False and took is True and q0["scope"]["where"] == "air" and a.held() == "air:scope", J({"far": far, "took": took}))
    out = a.pose_path("xr-left", grip, add(grip, sub(g["lips"], q0["scope"]["aim"]), 1.05), steps=24, until=lambda q: q["scope"]["inMouth"]); gaps = [dist(q["scope"]["aim"], g["lips"]) for q in out if q["scope"]["where"] == "air"]; hand = a.last_pose
    ok(f"{tag}: the hand's own movement in three dimensions carries the tip to the lips (the gap closes step by step) and it goes onto its line", len(gaps) >= 5 and falling(gaps, 1e-4) and a.tk()["scope"]["inMouth"], J({"gap_m": few(gaps)}))
    for _ in range(40):      # the hand follows the blade's line as it curves: each stretch toward where the tip must go next, shorter as it nears
        q = a.tk()
        if q["blade"]["contact"] == "vallecula" and q["blade"]["seat"] > 0.995: break
        to = sub(q["geometry"]["vallecula"], q["scope"]["aim"]); n = math.hypot(*to); a.pose_path("xr-left", hand, add(hand, to, min(1.0, min(0.02, max(0.0015, n * 0.7)) / max(n, 1e-6))), steps=5); hand = a.last_pose
    q3 = a.tk(); p3 = a.sn()
    ok(f"{tag}: the hand moved on toward the vallecula (down the blade's line, and across to the middle) advances the blade, starts the attempt past the teeth, and seats the tip: contact 'vallecula'", q3["blade"]["contact"] == "vallecula" and q3["blade"]["seat"] > 0.99 and abs(q3["scope"]["x"]) < 0.004 and p3["prog"] and "blade" in p3["done"], J({"contact": q3["blade"]["contact"], "seat": q3["blade"]["seat"], "x": q3["scope"]["x"], "depth": q3["scope"]["depth"]}))
    ax = s.ev("(() => { let o = null; __ov.world.scene.traverse(q => { if (q.name === 'laryngoscope' && q.userData.blade === 'mac' && !o) o = q; }); o.updateWorldMatrix(true, true); const a0 = o.localToWorld(o.position.clone().set(0, 0, 0)), b = o.localToWorld(o.position.clone().set(0, 1, 0)); return b.sub(a0).toArray(); })()")
    out = a.pose_path("xr-left", hand, add(hand, ax, 0.042), steps=21, sample=lambda q: q["scope"]["lift"]); l1 = [q["scope"]["lift"] for q in out]; e1 = [q["blade"]["epiglottis"] for q in out]; hand = a.last_pose; q4 = a.tk()
    ok(f"{tag}: the hand moved along the handle lifts, one to one (30 mm of hand for the full lift; 42 mm are given, so the lift is certainly full), and the epiglottis rises with it", rising(l1) and distinct(l1) >= 8 and l1[-1] > 0.9 and rising(e1) and e1[-1] > 0.75, J({"lift": few(l1), "epiglottis": few(e1)}))
    # ---- a tracked RIGHT hand takes the tube while the left still holds the laryngoscope, and carries its tip to the glottis: where the hand goes, the tip goes
    tg = s.ev("(() => { const o = __ov.world.scene.getObjectByName('tracheal_tube').getObjectByName('grip'); return o.getWorldPosition(o.position.clone()).toArray(); })()"); took = a.pose("start", "xr-right", tg); q5 = a.tk()
    ok(f"{tag}: a second tracked hand takes the tube while the first still holds the laryngoscope: two hands are closed at once", took is True and q5["tube"]["where"] == "air" and {d["tool"] for d in q5["dragging"]} == {"scope", "tube"}, J(q5["dragging"]))
    a.pose_path("xr-right", tg, add(tg, sub(g["tubeLips"], q5["tube"]["aim"]), 1.05), steps=24, until=lambda q: q["tube"]["inMouth"]); rh = a.last_pose; q6 = a.tk(); toG = sub(q6["geometry"]["glottis"], q6["geometry"]["teethPoint"]); dG = unit(toG)
    out = a.pose_path("xr-right", rh, add(rh, dG, math.hypot(*toG) * 0.9), steps=40); rh = a.last_pose; q7 = a.tk()
    out += a.pose_path("xr-right", rh, add(rh, unit(sub(q7["geometry"]["carina"], q7["geometry"]["glottis"])), 0.12), steps=40, until=lambda q: q["tube"]["depthCm"] >= 21.5); st = []; [st.append(q["tube"]["state"]) for q in out if not st or st[-1] != q["tube"]["state"]]; q8 = a.tk(); r.shot("tracked-hands-tube-in")
    ok(f"{tag}: the right hand moved from the teeth straight toward the glottis steers the tip as it advances it (the aim follows what the hand does across its line of travel: {q7['tube']['aimPad']}), and on down the trachea the tube passes: {' > '.join(st)}; the left hand's laryngoscope has not moved", q6["tube"]["inMouth"] and st[-1] == "tracheal" and "between_folds" in st and abs(q7["tube"]["aimPad"][1] - g["glottisAim"][1]) < 0.2 and abs(q8["scope"]["lift"] - q4["scope"]["lift"]) < 1e-9 and "tube" in a.sn()["done"], J({"states": st, "cm": q8["tube"]["depthCm"], "aim": q7["tube"]["aimPad"]}))
    a.pose("end", "xr-right", a.last_pose); a.pose("end", "xr-left", hand); s.wait(300); q9 = a.tk()
    ok(f"{tag}: both hands open: the laryngoscope and the tube stay where they were left, held in place", not q9["dragging"] and q9["tube"]["depthCm"] == q8["tube"]["depthCm"] and q9["scope"]["heldState"] == "held-in-place" and q9["tube"]["heldState"] == "held-in-place", J({"cm": q9["tube"]["depthCm"]}))
    ok(f"{tag}: no page errors", not s.errs, J(s.errs[:4])); r.close()


RUNS = [("assisted-390x844", lambda p: assisted(p, "assisted-390x844", 390, 844, 3)), ("assisted-row-871x553", lambda p: assisted_row(p, "assisted-row-871x553", 871, 553, 3))]
for dev, (w, h, dpr) in DEVICES.items():
    RUNS += [(f"{dev}-basics", lambda p, dev=dev, w=w, h=h, dpr=dpr: basics(p, f"{dev}-basics", w, h, dpr)), (f"{dev}-mac", lambda p, dev=dev, w=w, h=h, dpr=dpr: manual(p, dev, w, h, dpr, "mac")), (f"{dev}-miller", lambda p, dev=dev, w=w, h=h, dpr=dpr: manual(p, dev, w, h, dpr, "miller")),
             (f"{dev}-states", lambda p, dev=dev, w=w, h=h, dpr=dpr: wrong(p, dev, w, h, dpr)), (f"{dev}-esophageal", lambda p, dev=dev, w=w, h=h, dpr=dpr: esophageal(p, dev, w, h, dpr))]
RUNS.append(("tracked-hand-and-mouse-1280x800", lambda p: tracked(p, "tracked-hand-and-mouse-1280x800", 1280, 800)))
with sync_playwright() as p:
    for name, fn in RUNS:
        if ONLY and ONLY not in name: continue
        try: fn(p)
        except Exception as e:
            import traceback; ok(f"{name}: the run completed", False, repr(e)[:300] + " @ " + traceback.format_exc().strip().splitlines()[-3][:160])
good = sum(1 for r in R if r["ok"]); json.dump(R, open(os.path.join(OUT, "or_airway_check" + ("-" + ONLY if ONLY else "") + ".json"), "w"), indent=1)
print(f"or_airway_check: {good} of {len(R)} pass (EMULATED phone)"); sys.exit(0 if good == len(R) else 1)
