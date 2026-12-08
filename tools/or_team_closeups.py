"""or_team_closeups.py: close-up pictures of the gripping hands in the operating room's surgical team (world/js/or_team.js).

   PYTHONPATH=tools uv run --with playwright python tools/or_team_closeups.py OUT ACCOUNT.json PORT [phase ...]

For each of the surgeon's right hand, the surgeon's left hand and the scrub nurse's scope hand (her left), at the given phases (default `dissection`) the
camera is put 30 cm from the hand's grip point and a picture is taken from two angles: from the hand's outer side, and from the front and above (the patient's side of the
hand, looking back at it). The camera is placed by hooking the renderer (as tools/tube_stage_capture.py does): the page's own camera is not touched otherwise.
Printed and asserted for each picture: the camera-to-grip distance is 25 to 35 cm; and, from the page's fingertips, how far each digit's tip is from the handle's surface (mm).
Pictures are 1280x720. Emulated: a Chrome window. The motion and the team are the room's own code, pinned to a moment of the phase as tools/or_team_check.py does.
Nothing here says the pictures look right: they are for a person to look at."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3]; ARGS = [a for a in sys.argv[4:] if not a.startswith("-")] or ["dissection"]; PH = [a.replace("view:", "") for a in ARGS]; VIEW_ONLY = {a[5:] for a in ARGS if a.startswith("view:")}; os.makedirs(OUT, exist_ok=True); R = []
CSS = "#caseHud, .mark, #orKitBar, #orKit, #vitalsStrip, #reachBar, .tip, #xrCard, #world > :not(#worldStage) { visibility: hidden !important; }"
PIN = """async ([id, u]) => { const d = await import('/world/js/or_team_data.js'), S = __ov.periop.case.surgery; if (!S.on) S.start(0); if (!S._step) S._step = S.step; S.step = () => {}; S.eff = d.SURGERY.find((q) => q.id === id).at + u; S.mode = 'run'; S.phase = id; S.paused = false; }"""
CAM = """([role, side, ang, dist, fov]) => { const W = __ov.world, S = window.__cc || (window.__cc = {}); S.role = role; S.side = side; S.ang = ang; S.dist = dist; S.fov = fov;
  if (!S.on) { S.on = 1; const r = W.renderer, draw = r.render.bind(r); r.render = (sc, cam) => { if (S.role && cam === W.camera && sc === W.scene) { const f = __ov.periop.team.figs.find((q) => q.role === S.role), h = f && f.hand[S.side]; if (h) {
        const yw = f.root.rotation.y, fw = [Math.sin(yw), 0, Math.cos(yw)], lf = [Math.cos(yw), 0, -Math.sin(yw)], sd = S.side === 'L' ? 1 : -1, g = h.grip.toArray(), t = h.carry && __ov.periop.team.tools[h.carry], tip = t && t.tip ? t.tip.toArray() : null;
        let d = S.ang === 'side' ? [lf[0] * sd * 0.85 + fw[0] * 0.1, 0.35, lf[2] * sd * 0.85 + fw[2] * 0.1] : [fw[0] * 0.75 - lf[0] * sd * 0.1, 0.45, fw[2] * 0.75 - lf[2] * sd * 0.1]; const n = Math.hypot(...d); d = d.map((v) => v / n);
        S.keep = S.keep || { fov: cam.fov, near: cam.near }; cam.position.set(g[0] + d[0] * S.dist, g[1] + d[1] * S.dist, g[2] + d[2] * S.dist); cam.up.set(0, 1, 0); cam.lookAt(g[0], g[1] - 0.01, g[2]); cam.fov = S.fov; cam.near = 0.01; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); S.d = Math.hypot(cam.position.x - g[0], cam.position.y - g[1], cam.position.z - g[2]); } }
      else if (!S.role && S.keep && cam === W.camera) { cam.fov = S.keep.fov; cam.near = S.keep.near; cam.updateProjectionMatrix(); S.keep = null; } return draw(sc, cam); }; } }"""


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:400] if detail else ""), flush=True)


def seg_dist(p, a, b):
    ab = [b[i] - a[i] for i in range(3)]; ap = [p[i] - a[i] for i in range(3)]; L = sum(v * v for v in ab) or 1e-9; t = max(0, min(1, sum(ap[i] * ab[i] for i in range(3)) / L))
    return math.dist(p, [a[i] + ab[i] * t for i in range(3)])


def frame(pg):
    pg.evaluate("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))")


with sync_playwright() as p:
    s = Session(p, PORT, ACC, "closeups", 1280, 720); s.open_case(start=True); pg = s.pg; s.wait(2000); pg.wait_for_function("__ov.periop.team.state().on", timeout=30000)
    data = s.ev("(async () => { const d = await import('/world/js/or_team_data.js'); return { script: d.SCRIPT, surgery: d.SURGERY.map(({ id, at }) => ({ id, at })) }; })()")
    U = {"dissection": 60, "exposure": 70, "quiet": 40, "resume": 80, "closing": 70, "incision": 8}
    for ph in PH:
        s.ev(PIN, [ph, U.get(ph, 60)])
        for _ in range(80):
            if s.ev("(() => { const t = __ov.periop.team.state(); return t.figs.every((f) => f.how.L === 'go' && f.how.R === 'go' && f.mode === 'work' && !f.walking) && t.figs.every((f) => ['L', 'R'].every((k) => Math.hypot(f.grips[k][0] - f.goals[k][0], f.grips[k][1] - f.goals[k][1], f.grips[k][2] - f.goals[k][2]) < 0.06)); })()"): break
            s.wait(400)
        s.wait(900)
        s.ev("(css) => { let e = document.getElementById('teamHide'); if (!e) { e = document.createElement('style'); e.id = 'teamHide'; document.head.appendChild(e); } e.textContent = css; }", CSS)
        gap = s.ev("__ov.periop.team.fingerGap()")
        for tag, role, side in () if ph in VIEW_ONLY else (("surgeon-R", "surgeon", "R"), ("surgeon-L", "surgeon", "L"), ("scrub-L-scope", "scrub", "L")):
            gp = gap[role][side]
            for ang in ("side", "front"):
                s.ev(CAM, [role, side, ang, 0.30, 38]); frame(pg); frame(pg); d = s.ev("window.__cc.d"); fn = os.path.join(OUT, f"closeup-{ph}-{tag}-{ang}.png"); pg.screenshot(path=fn)
                digits = ""
                if gp: ax_ = [gp["b"][i] - gp["a"][i] for i in range(3)]; nl_ = math.sqrt(sum(v * v for v in ax_)) or 1e-9; ax_ = [v / nl_ for v in ax_]; g_ = [(seg_dist(tp, [gp["a"][i] + ax_[i] * gp["hz"][0] for i in range(3)], [gp["a"][i] + ax_[i] * gp["hz"][1] for i in range(3)]) - gp["hr"]) * 1000 for tp in gp["tips"]]; digits = " gap mm (thumb, index, middle, ring, little) " + ", ".join(f"{v:.1f}" for v in g_)
                ok(f"{ph} {tag} from the {ang}: camera 25 to 35 cm from the hand's grip point, picture {os.path.basename(fn)} taken", 0.25 <= d <= 0.35, f"{d * 100:.1f} cm; carries {gp['tool'] if gp else 'nothing (an empty hand)'};{digits}")
        s.ev("window.__cc && (window.__cc.role = null)"); frame(pg)
        st = s.ev("__ov.periop.team.state()"); tb = st["table"]; fld = st["field"]      # the two room views of tools/or_team_check.py, at 1280 x 720: the anaesthetist's place (head of the bed) and the foot of the table
        for nm, view in (("anaesthetist-place", (tb[0], tb[2] - 1.26, [fld[0], 1.2, fld[2]])), ("foot-of-table", (tb[0] + 0.3, tb[2] + 2.0, [tb[0], 1.2, tb[2] + 0.45]))):
            s.ev("([x, z, l]) => __ov.world.standLook(x, z, l)", list(view)); s.wait(1200); frame(pg); fn = os.path.join(OUT, f"view-{ph}-{nm}.png"); pg.screenshot(path=fn)
            ok(f"{ph}: the {nm} view taken, 1280 x 720 ({os.path.basename(fn)})", os.path.getsize(fn) > 20000 and pg.viewport_size == {"width": 1280, "height": 720}, f"{os.path.getsize(fn)} bytes")
    errs = [e for e in s.errs if "401" not in e]; ok("no page errors during the close-up run", not errs, errs[:3]); s.b.close()
bad = [r for r in R if not r["ok"]]; json.dump(R, open(os.path.join(OUT, "or_team_closeups.json"), "w"), indent=1)
print(f"\nor_team_closeups: {len(R) - len(bad)} of {len(R)} pass"); sys.exit(1 if bad else 0)
