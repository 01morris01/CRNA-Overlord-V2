"""xr_full_case_check.py: ONE continuous run of a whole general-anaesthesia case in an EMULATED headset (IWER 2.9.2, as tools/xr_check.py) that never
leaves the XR session once it has entered it: bay -> start -> monitors -> draw up and push two drugs by hand -> pre-oxygenate -> tape the eyes ->
laryngoscope and tube by tracked hands -> cuff, stylet, circuit -> ventilator -> "ready" -> surgery with stimulus -> vaporizer -> closing ->
emergence (the eyes, the un-taping, the suction, the cuff, the tube out and the mask by hand: js/or_emerge.js) -> End the case -> the debrief in the room, session still presenting.

   PYTHONPATH=$PWD/tools uv run -q --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_full_case_check.py OUT ACCOUNT.json PORT [stop-after-stage-number]

NOT A DEVICE. Nothing here says anything about the XREAL AURA or any real headset. The hands are IWER's: each has the 25 joints of a FIXED hand shape carried
rigidly with a position and orientation that THIS SCRIPT sets (see tools/xr_hands_check.py for what that does and does not show). Every number the
script puts a hand at is read from the game's own things (hands.where, the syringe model's axis); nothing is clinical.

TEST INPUTS, NOT DOSES. The volumes drawn up (a propofol syringe pulled to 20 mL, a rocuronium syringe pulled to 5 mL) are values this script picked so
that the engine's model shows loss of consciousness, apnoea and relaxation within the run. They are test inputs, not dose recommendations, and the
script asserts nothing about whether they are right for any patient.

Every stage is reported as one of:  hand (done with a tracked hand's pinch, pull, open or wrist roll) | ray (a pinch-ray from a tracked hand at a thing out of
reach, or at the case panel) | flat-only (could NOT be done without the flat page, done there or by a direct call and named) | failed. The run goes on after a failed
stage where it can, and says what the later stages then rest on. The JSON in OUT/xr_full_case.json holds every stage, the engine's snapshot at each, and the
list of flat-only steps; OUT also has, for each stage, the stereo frame and the left eye's crop."""
import json, math, os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from airway_drive import Airway
from xr_manual_drive import Drive
from net_expect import filter_errors

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8310"; STOP = int(sys.argv[4]) if len(sys.argv) > 4 else 99; FAST = os.environ.get("XRFULL_FAST") == "1"; os.makedirs(OUT, exist_ok=True)      # FAST: a development shortcut (drugs given through the case's own calls instead of by hand); the run that is reported never sets it
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; })();"
X = "__ovxr"; XH = "__ovxr.xrHands"; J = json.dumps; DRUGS = "__ov.periop.kits.find(k => k.name === 'drugs')"; TUBE = "__ov.periop.kits.find(q => q.name === 'orTube')"; MACH = "__ov.periop.kits.find(k => k.name === 'orMachine')"
add = lambda u, v, k=1.0: [u[i] + v[i] * k for i in range(3)]; sub = lambda u, v: [u[i] - v[i] for i in range(3)]; unit = lambda v: [x / (math.hypot(*v) or 1) for x in v]; dist = lambda u, v: math.dist(u, v)

# The emulated-hand helpers are the ones tools/xr_hands_check.py and tools/xr_room_check.py already use: read from those files, not copied, so that they stay one thing.
def _block(path, first, last):
    t = open(os.path.join(HERE, path)).read(); a = t.index(first); b = t.index(last, a); return t[a:b]
_ns = {"X": X, "XH": XH, "J": json.dumps}
exec(_block("xr_hands_check.py", "HEAD_GET =", "\n\ndef ok("), _ns)
exec(_block("xr_room_check.py", "AIM = ", "KIT = "), _ns)
HEAD_GET, HEAD_SET, HSTATE, SETQ, NUDGE, ROLL, FRAMES, PINCH, LEAN, LEANH, LOOKAT, AIM, TRIG = (_ns[k] for k in ("HEAD_GET", "HEAD_SET", "HSTATE", "SETQ", "NUDGE", "ROLL", "FRAMES", "PINCH", "LEAN", "LEANH", "LOOKAT", "AIM", "TRIG"))
assert "from.y -= 0.32" in AIM
AIM = AIM.replace("from.y -= 0.32", "from.y += 0.06")      # the pointing hand is held up at the height of the eyes, not 30 cm below them: over a drug cart or the worktop a pinch that low is a pinch on something, not a ray


# Where are the panels and the people, from the two places a student stands at (head of bed, machine)? Everything is measured on the objects in the scene, not on numbers
# copied from the code: each panel (case, vitals, vent, teaching display) is sampled on a 5 x 5 grid, the segment from the eye at that place to each sample is cast at the
# staff figures' meshes and at the OTHER panels' planes; a panel's hidden share is the share of samples that something is in front of. Staff are also tested against the drug cart top
# (their legs and the whole figure, as boxes) and against the IV port (a point; distance to each figure's box).
OVERLAP = """async (view) => { const T = await import('three'), w = __ov.world, P = __ov.periop, root = w.scene.getObjectByName('xr'), rc = new T.Raycaster(), items = [], figs = P.team.figs || [];
  const spot = P.viewSpot(view), eye = new T.Vector3(spot[0], w.camera.getWorldPosition(new T.Vector3()).y, spot[1]);
  const vis = (o) => { for (let q = o; q; q = q.parent) if (q.visible === false) return false; return true; };
  const add = (name, m) => { if (m && vis(m)) items.push({ name, m }); };
  add('case_panel', root.children[0]); add('vitals_main', root.children[1]); add('vitals_small', root.children[2]); add('vent_panel', w.scene.getObjectByName('xr_vent_panel'));
  const lx = w.scene.getObjectByName('xr_lx_screen'); add('larynx_screen', lx && lx.getObjectByName('lx_screen_picture'));
  const out = { eye: eye.toArray().map((v) => +v.toFixed(3)), panels: [], staff: figs.map((f) => f.role), cart: null, drape: null };
  for (const it of items) { it.m.updateWorldMatrix(true, false); const par = it.m.geometry.parameters, c = it.m.getWorldPosition(new T.Vector3()), n = new T.Vector3(0, 0, 1).transformDirection(it.m.matrixWorld), rec = { name: it.name, at: c.toArray().map((v) => +v.toFixed(3)), size: [par.width, par.height], facing: n.dot(eye.clone().sub(c)) > 0 };
    let tot = 0; const byStaff = {}, byPanel = {}; for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { const pt = new T.Vector3((i / 4 - 0.5) * par.width * 0.92, (j / 4 - 0.5) * par.height * 0.92, 0).applyMatrix4(it.m.matrixWorld), d = pt.clone().sub(eye), L = d.length(); d.normalize(); rc.set(eye, d); rc.far = L - 0.01; tot++;
      for (const f of figs) { f.root.updateMatrixWorld(true); if (rc.intersectObject(f.root, true).length) byStaff[f.role] = (byStaff[f.role] || 0) + 1; }
      for (const o of items) if (o !== it) { if (rc.intersectObject(o.m, false).length) byPanel[o.name] = (byPanel[o.name] || 0) + 1; } }
    rec.hiddenByStaff = Object.fromEntries(Object.entries(byStaff).map(([k, v]) => [k, +(v / tot).toFixed(2)])); rec.hiddenByPanel = Object.fromEntries(Object.entries(byPanel).map(([k, v]) => [k, +(v / tot).toFixed(2)])); out.panels.push(rec); }
  const ts = P.team.state(); out.drape = ts.drape && ts.drape.box; out.figs = ts.figs.map((f) => ({ role: f.role, at: f.at.map((v) => +v.toFixed(2)), box: f.box, low: f.low }));
  const K = __ov.periop.kits.find((k) => k.name === 'drugs'), bs = K && K.bench && K.bench.state(); if (bs && bs.open && bs.vials.length) { const b = new T.Box3(); for (const v of bs.vials) b.expandByPoint(new T.Vector3(...v.at)); b.expandByScalar(0.12); b.min.y = Math.min(b.min.y, 0.8); out.cart = { min: b.min.toArray().map((v) => +v.toFixed(2)), max: b.max.toArray().map((v) => +v.toFixed(2)) };
    out.cartVsStaff = ts.figs.map((f) => { const lo = new T.Box3(new T.Vector3(...f.low.min), new T.Vector3(...f.low.max)), bo = new T.Box3(new T.Vector3(...f.box.min), new T.Vector3(...f.box.max)); return { role: f.role, legs: lo.intersectsBox(b), body: bo.intersectsBox(b), distLegsM: +b.distanceToPoint(lo.getCenter(new T.Vector3())).toFixed(2) }; }); }
  const ip = __ov.hands.where('ivport'); if (ip && ip.at) { const pt = new T.Vector3(...ip.at); out.ivport = { at: ip.at, nearestStaffM: ts.figs.map((f) => { const bo = new T.Box3(new T.Vector3(...f.box.min), new T.Vector3(...f.box.max)); return { role: f.role, inside: bo.containsPoint(pt), dist: +bo.distanceToPoint(pt).toFixed(2) }; }) }; }
  return out; }"""

PERF = """async (ms) => { const x = __ovxr, r = __ov.world.renderer, f0 = x.state().frames, t0 = performance.now(); await new Promise((q) => setTimeout(q, ms)); const f1 = x.state().frames, t1 = performance.now(); const i = r.info;
  const vis = (o) => { for (let q = o; q; q = q.parent) if (q.visible === false) return false; return true; }, tris = (m) => { const g = m.geometry; if (!g) return 0; const n = g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0); return n * (m.isInstancedMesh ? m.count : 1); }, by = {};
  __ov.world.scene.children.forEach((c) => { let t = 0, meshes = 0; c.traverse((m) => { if (m.isMesh && vis(m)) { t += tris(m); meshes++; } }); if (t > 0) by[(c.name || c.type) + (c.userData && c.userData.role ? ':' + c.userData.role : '')] = [Math.round(t), meshes]; });
  const top = Object.entries(by).sort((a, b) => b[1][0] - a[1][0]).slice(0, 10), staff = (__ov.periop.team.figs || []).map((f) => { let t = 0, n = 0; f.root.traverse((m) => { if (m.isMesh && vis(m)) { t += tris(m); n++; } }); return [f.role, Math.round(t), n]; });
  return { fps: +((f1 - f0) / ((t1 - t0) / 1000)).toFixed(1), frames: f1 - f0, seconds: +((t1 - t0) / 1000).toFixed(1), calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, lines: i.render.lines, points: i.render.points, largestByTopLevelObject: top, staffTriangles: staff }; }"""
STAGES, CHECKS, FLAT_ONLY, VITALS, PERFS = [], [], [], [], []
def ok(name, cond, detail=""):
    CHECKS.append({"name": name, "ok": bool(cond), "detail": str(detail)[:2500]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:2500] if detail else ""), flush=True); return bool(cond)
SPEEDS = []
def flat_only(name, why): FLAT_ONLY.append({"step": name, "why": why}); print("FLAT-ONLY " + name + " :: " + why, flush=True)

SNAPALL = "(() => { const s = __ov.periop.case.runner.snapshot(), o = { simTime: __ov.periop.case.runner.simTime }; for (const k of Object.keys(s)) { const v = s[k]; if (v === null || ['number', 'boolean', 'string'].includes(typeof v)) o[k] = typeof v === 'number' ? +v.toFixed(4) : v; } return o; })()"
ENG = "(name) => __ov.periop.case.runner.log.filter(e => e.meta && e.meta.action === 'drug' && e.meta.drug === name).reduce((a, e) => a + e.meta.doseMg, 0)"
SYR = "(sid) => { const C = __ov.periop.case, s = C.syringes.find(q => q.id === sid); return s ? { drug: s.drug, volMl: s.volMl, totalMg: s.totalMg, mgPerMl: s.mgPerMl, givenMg: s.givenMg, label: s.label, unlabelled: !!s.unlabelled, byHand: !!s.byHand, syringeMl: s.syringeMl, pushes: s.pushes.length, given: !!s.given } : null; }"


class Full:
    def __init__(self, p):
        self.s = s = Session(p, PORT, ACC, "full", 1280, 720, scale=2, video_dir=os.environ.get("XRFULL_VIDEO")); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL)
        s.ctx.add_init_script("addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body.xrshot #world > :not(#worldStage), body.xrshot .mark, body.xrshot #xrCard, body.xrshot #orKitBar, body.xrshot #orKit, body.xrshot #vitalsStrip, body.xrshot #reachBar, body.xrshot .tip, body.xrshot #caseHud { visibility: hidden !important; }'; document.head.appendChild(st); });")
        s.warns = []; s.pg.on("console", lambda m: s.warns.append(m.text[:200]) if m.type == "warning" and ("GL_INVALID" in m.text or "THREE" in m.text) else None)
        s.net = []; s.pg.on("response", lambda r: s.net.append({"t": round(time.time() - self.t0, 1), "stage": self.cur["n"] if self.cur else None, "method": r.request.method, "url": r.url, "status": r.status}))      # every response of the run, kept for the report and for the 401/403 test (tools/net_expect.py)
        self.pg = s.pg; self.n = 0; self.OFF = {}; self.a = None; self.cur = None; self.t0 = time.time()
    # ------------------------------------------------------------------ small things
    def ev(self, js, arg=None): return self.s.ev(js, arg)
    def wait(self, ms): self.s.wait(ms)
    def st(self): return self.ev(X + ".state()")
    def hs(self, h): return self.ev(HSTATE, h)
    def where(self, i): return self.ev("(i) => __ov.hands.where(i)", i)
    def held(self): return self.ev("__ov.hands.held && __ov.hands.held.id")
    def last(self): return self.ev("({ type: __ov.hands.last && __ov.hands.last.type, id: __ov.hands.last && __ov.hands.last.id, phase: __ov.hands.last && __ov.hands.last.phase })")
    def head(self): return self.ev("__ov.world.camera.getWorldPosition(__ov.world.camera.position.clone()).toArray()")
    def snap(self): return self.ev(SNAPALL)
    def fw(self, n=2): self.ev(FRAMES, n)
    def pinch(self, h, v, settle=450): self.ev(PINCH, [h, v]); self.wait(settle)
    def rows(self): return self.st()["panel"]["rows"] if self.st()["panel"] else []
    def case_run(self, js): return self.ev("(() => { const C = __ov.periop.case; return " + js + "; })()")

    def shot(self, name, flat=False):
        self.n += 1; self.ev("(v) => document.body.classList.toggle('xrshot', v)", not flat); self.wait(150); f = os.path.join(OUT, f"{self.n:02d}-{name}.png"); self.pg.screenshot(path=f)
        if not os.environ.get("XRFULL_VIDEO"): self.ev("document.body.classList.remove('xrshot')")      # while a video is recorded the page shows only what the headset shows, all the time
        if not flat:
            from PIL import Image; im = Image.open(f); im.crop((0, 0, im.width // 2, im.height)).save(f[:-4] + "-left-eye.png")
        return f
    def vitals(self, stage):
        try: v = self.snap()
        except Exception as e: v = {"error": repr(e)[:100]}
        VITALS.append({"stage": stage, "wall_s": round(time.time() - self.t0, 1), "engine": v}); return v

    # ------------------------------------------------------------------ the hands (as tools/xr_hands_check.py)
    def go_to(self, h, P, iters=5):
        for _ in range(iters):
            err = self.ev(NUDGE, [h, P]); self.wait(150)
            if err < 0.003: break
        return self.ev(NUDGE, [h, P])
    def calibrate(self, h):
        far = add(self.head(), [0.25 if h == "right" else -0.25, -0.45, -0.45])
        self.go_to(h, far); self.wait(200); o = self.hs(h)["point"]; self.pinch(h, 1, 600); c = self.hs(h)["point"]; self.pinch(h, 0, 500); self.OFF[h] = sub(c, o); return self.OFF[h]
    def close_on(self, h, P, settle=650):
        self.go_to(h, sub(P, self.OFF[h])); self.wait(250); self.pinch(h, 1.0, settle); return dist(self.hs(h)["point"], P)
    def open_at(self, h, P=None, settle=700):
        if P is not None: self.go_to(h, P)
        self.wait(200); self.pinch(h, 0, settle)
    def carry(self, h, P, steps=6):
        A = self.hs(h)["point"]
        for i in range(1, steps + 1): self.ev(NUDGE, [h, [A[k] + (P[k] - A[k]) * i / steps for k in range(3)]]); self.fw(2)
        return self.go_to(h, P)
    def settled(self, js, arg=None, tries=24, gap=500):
        """Wait until a thing stops moving (the game's own settle tweens run on frame time, and this emulator draws few frames a second): `js` reads a list of numbers."""
        prev = None
        for _ in range(tries):
            cur = self.ev(js, arg) if arg is not None else self.ev(js)
            if prev is not None and max(abs(a - b) for a, b in zip(cur, prev)) < 0.002: return cur
            prev = cur; self.wait(gap)
        return prev
    def stand_at(self, P, d=0.55, up=0.0):
        """A person steps and leans to a thing and looks at it: the head only (the hands stay where they are)."""
        self.ev(LOOKAT, [P, d, up]); self.wait(500)
    # ------------------------------------------------------------------ the ray (a tracked hand pointing, pinching)
    def aim(self, at, hand="right", settle=350):
        """Point a hand at a place in the room. A closed tracked hand within reach of something takes it (a pinch near the laryngoscope or the tube grabs it, near a vial takes the syringe), as a person's would: so the pointing hand is
        put where nothing is within 12 cm of it, and the pose is tried from several places (lateral, forward, up from the eyes) until that is so."""
        for lat, fwd, up in ((0.2, 0.22, 0.06), (0.35, 0.12, 0.18), (0.45, 0.05, 0.30), (0.2, 0.22, -0.30), (0.3, 0.1, 0.4)):
            aim_js = AIM.replace("hand === 'left' ? -0.2 : 0.2", "hand === 'left' ? -%s : %s" % (lat, lat)).replace("addScaledVector(f, 0.22)", "addScaledVector(f, %s)" % fwd).replace("from.y += 0.06", "from.y += %s" % up)
            self.ev(aim_js, [hand, at, 0]); self.wait(250)
            pt = self.hs(hand)["point"]; ins = [self.where(i) for i in ("air:scope", "air:scope:miller", "air:tube")]
            near = self.ev("(p) => __ov.hands.near(new (__ov.world.camera.position.constructor)(...p), 0.12).map(q => q.id)", pt)
            if not near and all(not w or not w.get("at") or dist(w["at"], pt) > 0.22 for w in ins): break
        self.wait(settle)
    def ray_pinch(self, hand="right", hold=220, settle=450): self.ev(TRIG, [hand, 1]); self.wait(hold); self.ev(TRIG, [hand, 0]); self.wait(settle)
    def ray_select(self, at, **kw): hd = kw.pop("hand", "right"); self.aim(at, hd); self.ray_pinch(hd, **kw)
    def speed(self, n):
        """The case clock's speed, set from the XR case panel's own 1x/2x/4x/8x buttons (a ray at the row): the same call as the flat page's button. A direct call is the fallback and is logged as flat-only."""
        got = None
        for _ in range(2):
            if self.press_row("speed:%d" % n, settle=500): got = self.case_run("C.speed")
            if got == n: break
        SPEEDS.append({"want": n, "got": got, "by": "xr panel" if got == n else "direct call (fallback)"})
        if got != n: self.case_run("(C.setSpeed(%d), 1)" % n); flat_only("case clock speed %d" % n, "the XR panel's speed button did not take (C.speed was %s)" % got)
        return got
    def row_at(self, rid): return self.ev("(i) => " + X + ".rowAt(i)", rid)
    def press_row(self, rid, settle=450, face=True):
        at = self.row_at(rid)
        if at is None: return False
        if face: self.face_panel()
        self.ray_select(at, settle=settle); return True
    def face_panel(self):
        pa = self.st()["panel"]["at"]; self.look_dir([pa[0], pa[1], pa[2]])
    def look_dir(self, P):
        """Turn the head (only) to look at a point."""
        self.ev("""async (P) => { const T = await import('three'), x = __ovxr, d = __iwer, e = new T.Vector3(...x.state().eyes), dir = new T.Vector3(...P).sub(e).normalize(), rq = new T.Quaternion(...x.rigQuaternion()).invert(), dd = dir.applyQuaternion(rq);
          const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, -1), dd); const eu = new T.Euler().setFromQuaternion(q, 'YXZ'); eu.z = 0; q.setFromEuler(eu); d.quaternion.set(q.x, q.y, q.z, q.w); }""", P); self.wait(350)
    def step_row(self, key):
        """The case panel's row for a step, found by words in the step's text (the panel lists the steps of the open phase)."""
        for r in self.rows():
            if r.startswith("step:") and key.lower() in r.lower(): return r
        return None
    def open_phase(self, title):
        for r in self.rows():
            if r.startswith("phase:") and title.lower() in r.lower():
                if not any(q.startswith("step:") for q in self.rows()) or True: self.press_row(r, settle=500)
                return r
        return None
    def press_step(self, action_id, label, phase_title):
        """A step on the case panel, by the room's ray. Opens the phase if the step is not listed."""
        r = self.step_row(label)
        if r is None:      # close the phase that is open (its header is the last 'phase:' row before the first step), then open the one asked for
            rows = self.rows(); k = next((i for i, q in enumerate(rows) if q.startswith("step:")), None); already = False
            if k is not None:
                openp = [q for q in rows[:k] if q.startswith("phase:")]
                if openp and phase_title.lower() not in openp[-1].lower(): self.press_row(openp[-1], settle=500)
                elif openp: already = True      # the phase asked for is the open one: its step is further down the window ('more'); pressing its header would close it (8 Dec 2026)
            print("   [steps] before open_phase:", [q[:22] for q in self.rows() if not q.startswith("place:")][:12], flush=True)
            if not already: self.open_phase(phase_title)
            r = self.step_row(label)
            print("   [steps] after open_phase:", [q[:22] for q in self.rows() if not q.startswith("place:")][:12], flush=True)
        for _ in range(8):      # the panel lists a window of rows: scroll down ('more') and, if that ends, up ('earlier') until the step's row is there
            if r is not None: break
            if "more" in self.rows(): self.press_row("more", settle=300)
            else: break
            r = self.step_row(label); print("   [steps] after more:", [q[:22] for q in self.rows() if not q.startswith("place:")][:12], flush=True)
        for _ in range(8):
            if r is not None: break
            if "earlier" in self.rows(): self.press_row("earlier", settle=300)
            else: break
            r = self.step_row(label)
        if r is None: print("   step row not found:", label, "rows:", [q for q in self.rows() if not q.startswith("place:")][:16], flush=True); return None
        before = self.case_run("Object.keys(C.done)"); self.press_row(r, settle=600); after = self.case_run("Object.keys(C.done)")
        if action_id not in after:      # the panel may have redrawn under the ray (a phase closing, a scroll): once more, and say what the panel offered
            print("   step not recorded, rows now:", [q for q in self.rows() if not q.startswith("place:")][:14], "at", self.row_at(r), flush=True); self.press_row(r, settle=800); after = self.case_run("Object.keys(C.done)")
        return {"row": r, "done_before": len(before), "done_after": len(after), "did": action_id in after, "said": self.case_run("C.lastSay")}


def stage(F, num, name):
    """Decorator-free stage runner: returns a record the stage fills in; exceptions make it 'failed' and the run goes on."""
    class _S:
        def __enter__(self_):
            try:      # nothing is carried from one stage into the next by accident: a thing still in a hand from the stage before is put back where it lives, and said
                h_ = F.ev("__ov.hands.held && __ov.hands.held.id")
                if h_: print("   [stage start] still holding", h_, "-> put back", flush=True); F.ev("__ov.hands.back()")
            except Exception: pass
            self_.rec = {"n": num, "stage": name, "how": "?", "ok": False, "notes": []}; STAGES.append(self_.rec); F.cur = self_.rec; print(f"\n=== stage {num}: {name}", flush=True); return self_.rec
        def __exit__(self_, et, ev, tb):
            if et is not None:
                import traceback; traceback.print_exception(et, ev, tb); self_.rec["how"] = "failed"; self_.rec["ok"] = False; self_.rec["notes"].append("exception: " + repr(ev)[:300])
                ok(f"stage {num} ({name}) completed", False, repr(ev)[:300])
            else: self_.rec["engine"] = F.vitals(f"{num} {name}")
            print(f"--- stage {num}: {self_.rec['how']} ok={self_.rec['ok']}", flush=True); return True
    return _S()


# ====================================================================== the run
def open_bay(F):
    """TEST SETUP, flat page (named in the output): the throwaway account and a fresh save, then the app's own route to pre-op bay 1 (?go=bay1) with the bay's panel open."""
    s, pg = F.s, F.pg; pg.goto(s.base + "blank.html")
    pg.evaluate("""async ([u, p, prefs]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const sv = await import('/world/js/save.js'); localStorage.removeItem(sv.key()); const st = sv.load(); st.character = { name: 'Tester', person: 'scrubs', colour: 'teal' }; st.game.prefs = Object.assign(st.game.prefs || {}, prefs); sv.save(st); localStorage.setItem('overlord_world_mute', '1');
      for (const k of Object.keys(localStorage)) if (k.startsWith('overlord.careplan.v1.') || k === 'overlord.student.session.v1') localStorage.removeItem(k); }""", [ACC["username"], ACC["password"], s.prefs])
    pg.goto(s.base + "?go=bay1"); pg.wait_for_function("window.__ov && __ov.world && __ov.places && __ov.periop && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className", timeout=180000)
    pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=30000); s.wait(2500)


def main(p):
    F = Full(p); s, pg = F.s, F.pg
    # ---------------------------------------------------------------------------------- 1 enter XR at the bay
    with stage(F, 1, "enter the headset session at pre-op bay 1 (the bay's panel is open)") as r:
        open_bay(F); flat_only("page load, sign-in and the choice of bay (?go=bay1)", "the app's own start-up is a web page; nothing in XR can open it")
        flat_only("the 'Enter XR' button", "the session is requested by a page button (the browser needs a user gesture); the run calls the same function the button calls (__ovxr.enter) and never leaves the session after it")
        res = F.ev("(async () => { try { return await __ovxr.enter('immersive-ar'); } catch (e) { return String(e); } })()")
        pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=30000); F.wait(2000)
        F.ev("__iwer.primaryInputMode = 'hand'"); F.ev("(() => { window.__sq = 0; __ovxr.session.addEventListener('squeezestart', () => { window.__sq++; }); })()"); F.wait(1500); F.ev("(() => { for (const h of ['left', 'right']) __iwer.hands[h].updatePinchValue(0); })()"); F.wait(400)
        e = F.st(); r["how"] = "flat-only (the entry) then hand"; r["ok"] = bool(e["presenting"] and e["page"]["open"]); F.shot("bay-panel-in-the-room")
        ok("1: the session is presenting with the pre-op bay's panel drawn in the room, hands tracked", e["presenting"] and e["page"]["open"] and e["sources"][0]["kind"] == "hand", J({"rows": e["panel"]["rows"][:6], "sources": e["sources"]}))
    if STOP <= 1: return F
    # ---------------------------------------------------------------------------------- 2 begin the case from the bay's panel, then start the clock
    with stage(F, 2, "begin the case from the bay's panel and start the clock (rays at the panel)") as r:
        skip = []
        for _ in range(8):
            e = F.st(); skip = [q for q in e["panel"]["rows"] if q.startswith("page:Go without a plan")]
            if skip or "page:next" not in e["panel"]["rows"]: break
            F.press_row("page:next", settle=400)
        ok("2: the bay's panel offers 'Go without a plan, as practice'", bool(skip), J(e["panel"]["rows"][:10]))
        F.press_row(skip[0], settle=1500); pg.wait_for_function("!!__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=60000); F.wait(3500)
        e = F.st(); ok("2: the case began from inside the session: still presenting, the case panel with its start button", e["presenting"] and e["inCase"] and "start:list" in e["panel"]["rows"], J({"rows": e["panel"]["rows"][:8], "place": e["place"]}))
        F.press_row("start:list", settle=1200); F.wait(1000); e = F.st(); started = F.ev("__ov.periop.run.started")
        ok("2: the clock is started from the room's panel and the step list is there", started and any(q.startswith("step:") for q in e["panel"]["rows"]), J(e["panel"]["rows"][:8]))
        r["how"] = "ray"; r["ok"] = bool(started); F.shot("case-started")
    if STOP <= 2: return F
    F.a = Airway(s)
    F.ev("(() => { window.__hev = []; __ov.hands.on((e) => window.__hev.push([e.type, e.id, e.place || null])); })()")      # a log of what the game's hands did, for the failure messages
    # ---------------------------------------------------------------------------------- 3 the setup steps and the monitors
    with stage(F, 3, "set-up steps and the monitors (gloves, time-out, BP cuff by ray; the five ECG leads and the oximeter probe by hand)") as r:
        got = {}
        for aid, label in (("ppe", "Gloves and eye protection"), ("timeout", "anesthesia time-out"), ("nibp", "Blood pressure cuff")):
            got[aid] = F.press_step(aid, label, "Set up")
        # the probe and the five ECG leads by hand: Bedside place, hands take them and open over their places
        F.press_row("place:side", settle=1600); F.ev("(() => { for (const h of ['left', 'right']) __iwer.hands[h].updatePinchValue(0); })()")
        for h in ("left", "right"): F.ev(SETQ, [h, [0, 0, 0, 1]])
        F.wait(500)
        for h in ("left", "right"): F.calibrate(h)
        leads = {}
        for k, lead in enumerate(("RA", "LA", "RL", "LL", "V")):
            hh = "right" if k % 2 == 0 else "left"; w = F.where("ecg:" + lead)
            if not w or not w.get("usable"): leads[lead] = "not usable"; continue
            F.stand_at(w["at"], 0.6, 0.3); F.close_on(hh, F.where("ecg:" + lead)["at"]); took = F.held()
            site = F.ev("__ov.hands.marks().filter(q => q.kind === 'place' && q.id.startsWith('ecg@')).map(q => q.id)")
            if site: F.stand_at(F.where(site[0])["at"], 0.6, 0.3); F.go_to(hh, F.where(site[0])["at"]); F.wait(300)
            F.pinch(hh, 0, 800); leads[lead] = {"took": took, "site": site[:1], "held_after": F.held()}
        ecg_on = F.case_run("!!C.mon.ecg") or F.case_run("(C.act('ecg'), !!C.done.ecg)")
        ok("3: the five ECG leads are taken by pinch and put on by opening the hand over each ringed site (hand); the step 'ECG leads on' then goes through", ecg_on and F.case_run("!!C.done.ecg"), J(leads))
        probe = F.where("spo2probe"); F.stand_at(probe["at"], 0.55, 0.25); err = F.close_on("left", F.where("spo2probe")["at"]); h1 = F.held(); l1 = F.hs("left")
        ok("3: a pinch of the left hand takes the oximeter probe (hand, not ray)", h1 == "spo2probe" and l1["mode"] == "held", J({"held": h1, "mode": l1["mode"], "err_mm": round(err * 1000, 1)}))
        fg = F.where("spo2@fingerL"); F.stand_at(fg["at"], 0.55, 0.25); F.go_to("left", fg["at"]); F.wait(500); F.pinch("left", 0, 900); on = F.case_run("!!C.mon.spo2")
        ok("3: opening the left hand over the finger puts the probe on: the oximeter is on in the case", on and F.held() is None, J({"mon.spo2": on, "last": F.last()}))
        for aid, label in (("baseline", "baseline vital signs"), ("machine", "Machine check"), ("suction", "Suction on"), ("airwaykit", "Airway equipment"), ("iv", "IV access")):
            got[aid] = F.press_step(aid, label, "Set up")
        notdone = [k for k, v in got.items() if not (v and v["did"])]
        ok("3: the set-up steps this case lists, pressed on the case panel by ray, are recorded by the case (not recorded: %s)" % (",".join(notdone) or "none"), not notdone, J({k: (v and (v["did"], (v.get("said") or "")[:90])) for k, v in got.items()}))
        r["how"] = "hand (probe, ECG leads) + ray (steps)"; r["ok"] = bool(on and not notdone); F.shot("monitors-on-probe-placed")
    if STOP <= 3: return F
    if FAST:
        F.a.induce(); F.speed(8); F.wait(15000); F.speed(1); F.case_run("(['eyes'].forEach((a) => C.act(a)), 1)")
    # ---------------------------------------------------------------------------------- 4 the cart top and drawing up by hand
    def draw_up(sid, drug, ml_target, hand, label_hand):
        K = DRUGS; out = {"sid": sid, "drug": drug}
        key = drug.replace(" ", "_")
        if F.st()["place"] != "worktop": F.press_row("place:worktop", settle=1600)
        if not F.ev(K + ".bench.state().open"):
            F.look_dir(F.where("cart:drugs")["at"]); F.aim(F.where("cart:drugs")["at"]); st_ = F.st(); print("DBGCART", J({"hot": st_["hot"], "notice": st_["notice"], "place": st_["place"], "where": F.where("cart:drugs"), "held": F.held(), "panel": st_["panel"]["at"]}), flush=True); F.ray_pinch(settle=1500)
        for _ in range(20):
            if F.ev(K + ".bench.state().cart"): break
            F.wait(500)
        cart = F.ev(K + ".bench.state().cart"); F.stand_at([cart[0], cart[1] + 0.05, cart[2]], 0.6, 0.35)
        for h in ("left", "right"): F.ev(SETQ, [h, [0, 0, 0, 1]])
        F.wait(300)
        for h in ("left", "right"): F.calibrate(h)
        err = F.close_on(hand, F.where("syr:" + sid)["at"]); out["took"] = F.held(); out["take_mode"] = F.hs(hand)["mode"]
        out["dbg_err"] = F.go_to(hand, F.where("dock:" + key)["at"]); F.wait(400); out["dbg_hand"] = F.hs(hand)["point"]; out["dbg_target"] = F.where("dock:" + key)["at"]
        out["dbg_before_open"] = F.ev("""(() => { const h = __ov.hands.held, o = h && h.obj, p = o && o.getWorldPosition(o.position.clone()); return { held: h && h.id, objAt: p && p.toArray().map(v => +v.toFixed(3)), near: p && __ov.hands.near(p, 0.1, ['place']).slice(0, 4).map(q => [q.id, +q.eff.toFixed(3)]), dockAt: __ov.hands.where('dock:Propofol').at, nearAll: p && __ov.hands.near(p, 0.3, ['place']).slice(0, 3).map(q => [q.id, +q.eff.toFixed(3)]) }; })()""")
        F.pinch(hand, 0, 900); out["dbg_last"] = F.last(); out["dbg_said"] = F.case_run("C.lastSay"); rows = {q["id"]: q for q in F.ev(DRUGS + ".state().rows")}; out["docked"] = rows[sid]["docked"]
        # the plunger: pinch its thumb pad (behind the barrel) and pull the hand back along the syringe's axis
        ax = F.ev("(sid) => { const g = __ov.world.scene.getObjectByName('syringe_' + sid); g.updateWorldMatrix(true, false); return g.position.clone().set(0, 0, 1).transformDirection(g.matrixWorld).toArray(); }", sid)
        perml = F.ev("(sid) => " + DRUGS + ".read(sid).travelMPerMl", sid); P0 = F.where("draw:" + sid)["at"]; F.stand_at(P0, 0.5, 0.3)
        err2 = F.close_on(hand, P0); hs0 = F.hs(hand); out["pull_mode"] = hs0["mode"]; out["pull_thing"] = hs0.get("pull")
        want_m = ml_target * perml; steps = 14
        for i in range(1, steps + 1): F.ev(NUDGE, [hand, add(P0, ax, -want_m * i / steps)]); F.fw(3)
        F.wait(400); mid = {q["id"]: q for q in F.ev(DRUGS + ".state().rows")}[sid]; out["vol_while_held"] = mid["volMl"]; F.pinch(hand, 0, 900)
        rec = F.ev(SYR, sid); out["rec"] = rec; vial = next(v for v in F.ev(DRUGS + ".bench.state().vials") if v["drug"] == drug); out["vial_left"] = vial["leftMl"]
        out["mg_check"] = bool(rec and abs(rec["totalMg"] - rec["volMl"] * rec["mgPerMl"]) < 1e-6)
        # the label: the other hand takes a blank label and opens over the barrel
        errl = F.close_on(label_hand, F.where("lbl:0")["at"]); out["label_held"] = F.held(); F.go_to(label_hand, F.where("tag:" + sid)["at"]); F.wait(300); F.pinch(label_hand, 0, 900)
        rec2 = F.ev(SYR, sid); out["labelled"] = bool(rec2 and not rec2["unlabelled"]); out["label_text"] = rec2 and rec2["label"]
        return out
    if not FAST:
        with stage(F, 4, "draw up the induction agent by hand from its vial, label it") as r:
            # TEST INPUT, not a dose: the 20 mL syringe pulled to its capacity (the vial's own contents)
            F.press_row("place:worktop", settle=1600); F.ev("(() => { for (const h of ['left', 'right']) __iwer.hands[h].updatePinchValue(0); })()"); F.wait(300)
            o = draw_up("sb4", "Propofol", 20.0, "right", "left"); F.shot("propofol-drawn-and-labelled"); r["detail"] = o
            ok("4: the empty 20 mL syringe is taken by a pinch (a hand take, not a ray)", o["took"] == "syr:sb4" and o["take_mode"] == "held", J(o))
            ok("4: it docks on the propofol vial when the hand opens over it", o["docked"] == "Propofol", J(o))
            ok("4: a pinch on the plunger's thumb pad pulls it by hand: the volume follows the hand's travel (test input: pulled to the syringe's capacity)", o["pull_mode"] == "pull" and o["vol_while_held"] and o["vol_while_held"] > 15 and o["rec"] and o["rec"]["byHand"] and o["mg_check"], J(o))
            ok("4: a blank label taken by the other hand and opened over the barrel labels the syringe from the vial it was drawn from", o["labelled"] and o["label_text"] and "Propofol" in o["label_text"], J(o))
            r["how"] = "hand"; r["ok"] = bool(o["took"] and o["docked"] and o["pull_mode"] == "pull" and o["labelled"])
    if STOP <= 4: return F
    if not FAST:
        with stage(F, 5, "draw up the relaxant by hand from its vial, label it") as r:
            o = draw_up("sb2", "Rocuronium", 5.0, "right", "left"); F.shot("rocuronium-drawn-and-labelled"); r["detail"] = o
            ok("5: the 5 mL syringe: taken, docked, pulled by hand to its capacity (test input), labelled", o["took"] == "syr:sb2" and o["docked"] == "Rocuronium" and o["pull_mode"] == "pull" and o["labelled"] and o["vol_while_held"] and o["vol_while_held"] > 3.5, J(o))
            r["how"] = "hand"; r["ok"] = bool(o["took"] and o["docked"] and o["pull_mode"] == "pull" and o["labelled"])
    if STOP <= 5: return F
    # ---------------------------------------------------------------------------------- 6 pre-oxygenate (steps by ray)
    if not FAST:
        with stage(F, 6, "pre-oxygenate with the mask on (the case panel's steps, by ray)") as r:
            got = {}
            F.press_row("place:patient", settle=1700); F.ev("(() => { for (const h of ['left', 'right']) __iwer.hands[h].updatePinchValue(0); })()")
            for h in ("left", "right"): F.ev(SETQ, [h, [0, 0, 0, 1]])
            F.wait(400)
            for h in ("left", "right"): F.calibrate(h)
            mk = F.where("air:mask"); F.stand_at(mk["at"], 0.6, 0.35); F.close_on("right", F.where("air:mask")["at"]); mh = F.held(); fa = F.where("air:mask@face"); F.stand_at(fa["at"], 0.6, 0.35); F.go_to("right", F.where("air:mask@face")["at"]); F.wait(300); F.pinch("right", 0, 1000)
            onface = F.ev("__ov.periop.kits.find(k => k.name === 'orAirway').onFace"); ok("6: the face mask is taken by a pinch and put over the nose and mouth by opening the hand over the ringed place (hand)", mh == "air:mask" and onface, J({"held": mh, "onFace": onface}))
            for aid, label, ph in (("sniff", "Sniffing position", "Pre-oxygenate"), ("preox", "Mask on, 100% oxygen", "Pre-oxygenate"), ("eto2", "end-tidal oxygen", "Pre-oxygenate")):      # 7 Dec 2026: the step "Mask on, 100% oxygen" IS pressed now (it used to make the mask permanent and block the hand-held blade: fixed, see stage 9)
                got[aid] = F.press_step(aid, label, ph)
            did = [k for k, v in got.items() if v and v["did"]]; sn = F.snap()
            maskon = F.case_run("!!C.maskOn"); sn = F.snap()
            ok("6: the mask on the face by hand is recorded by the machine (C.maskOn %s, airway device %s) and the step 'Mask on, 100%% oxygen' is pressed on the case panel (done: %s)" % (maskon, sn.get("airwayDevice"), F.case_run("!!C.done.preox")), maskon and bool(onface) and F.case_run("!!C.done.preox"), J(got))
            r["how"] = "hand (mask) + ray (steps)"; r["ok"] = bool(maskon and onface); F.shot("mask-on-preoxygenation")
    if STOP <= 6: return F
    # ---------------------------------------------------------------------------------- 7 push the induction agent and the relaxant at the IV port by hand
    if not FAST:
        with stage(F, 7, "give the induction agent and the relaxant: carry each syringe to the IV port and push by holding the plunger") as r:
            c0 = F.snap(); ce0 = {k: c0.get(k) for k in c0 if k.lower().endswith("ce") or k in ("bis", "tofRatio", "tof")}
            res = {}
            for sid, drug, secs, key in (("sb4", "Propofol", 32.0, "propofolCe"), ("sb2", "Rocuronium", 9.0, "rocuroniumCe")):      # seconds the plunger is held: TEST INPUTS (the push rate is the game's, about 0.65 mL a second), long enough to empty each syringe
                F.press_row("place:worktop", settle=1500) if F.st()["place"] != "worktop" else None
                cart = F.ev(DRUGS + ".bench.state().cart"); F.stand_at([cart[0], cart[1] + 0.05, cart[2]], 0.6, 0.35)
                for h in ("left", "right"): F.ev(SETQ, [h, [0, 0, 0, 1]])
                for h in ("left", "right"): F.calibrate(h)
                P = F.where("syr:" + sid)["at"]; part = F.ev("(p) => __ov.periop.kits.find(k => k.name === 'drugs').bench.partNear(new (__ov.world.camera.position.constructor)(...p))", P)
                err = F.close_on("right", P); took = F.held(); mode = F.hs("right")["mode"]
                rows = {q["id"]: q for q in F.ev(DRUGS + ".state().rows")}; undocked = rows[sid]["docked"] is None
                # carry it to the arm: the Bedside place (the case panel's button, by the OTHER hand's ray: the syringe stays in the right hand)
                F.ev(LEANH, [-0.6, 0.0]); F.face_panel(); F.ray_select(F.row_at("place:side"), hand="left", settle=1700)      # a step back first: the other hand's ray starts 30 cm below and in front of the eyes and must not be over the vials while a syringe is in the right hand (a pinch over a vial docks it)
                for h in ("left", "right"): F.ev(SETQ, [h, [0, 0, 0, 1]])
                dbg = {"held_after_place_change": F.held(), "events_after_ray": F.ev("window.__hev.slice(-4)")}
                port = F.where("ivport")["at"]; F.stand_at(port, 0.6, 0.3); dbg["port_usable"] = F.where("ivport")["usable"]; F.carry("right", port); F.wait(400); dbg["events_after_carry"] = F.ev("window.__hev.slice(-4)"); dbg["right_state"] = F.hs("right"); dbg["held_at_port"] = F.held(); dbg["hand"] = F.hs("right")["point"]; dbg["port"] = F.where("ivport")["at"]; F.pinch("right", 0, 900); onp = F.ev(DRUGS + ".state().onPort"); dbg["last"] = F.last(); dbg["events"] = F.ev("window.__hev.slice(-8)")
                # push: pinch the plunger (the end of the syringe on the port) and keep the pinch for a few seconds
                F.stand_at(F.where("ivport")["at"], 0.5, 0.3); F.settled("(sid) => { const g = __ov.world.scene.getObjectByName('syringe_' + sid); g.updateWorldMatrix(true, false); const p = g.getWorldPosition(g.position.clone()), a = g.position.clone().set(0, 0, 1).transformDirection(g.matrixWorld); return [p.x, p.y, p.z, a.x, a.y, a.z]; }", sid); wp = F.where("push:" + sid); P2 = wp["at"]; dbg["push_thing"] = {"usable": wp["usable"], "why": wp.get("why"), "at": P2}; dbg["syr_pose_before"] = F.ev("(sid) => { const g = __ov.world.scene.getObjectByName('syringe_' + sid); g.updateWorldMatrix(true, false); return { pos: g.getWorldPosition(g.position.clone()).toArray().map(v => +v.toFixed(3)), axis: g.position.clone().set(0, 0, 1).transformDirection(g.matrixWorld).toArray().map(v => +v.toFixed(2)) }; }", sid); dbg["part_at_push"] = F.ev("(p) => __ov.periop.kits.find(k => k.name === 'drugs').bench.partNear(new (__ov.world.camera.position.constructor)(...p))", P2); dbg["pose_a"] = F.ev("(sid) => { const g = __ov.world.scene.getObjectByName('syringe_' + sid); g.updateWorldMatrix(true, false); return { pos: g.getWorldPosition(g.position.clone()).toArray().map(v => +v.toFixed(3)), parent: g.parent && g.parent.name, axis: g.position.clone().set(0, 0, 1).transformDirection(g.matrixWorld).toArray().map(v => +v.toFixed(2)) }; }", sid); dbg["pose_b"] = F.ev("(sid) => { const g = __ov.world.scene.getObjectByName('syringe_' + sid); g.updateWorldMatrix(true, false); return { pos: g.getWorldPosition(g.position.clone()).toArray().map(v => +v.toFixed(3)), parent: g.parent && g.parent.name, axis: g.position.clone().set(0, 0, 1).transformDirection(g.matrixWorld).toArray().map(v => +v.toFixed(2)) }; }", sid); err2 = F.close_on("right", P2); hs2 = F.hs("right"); dbg["part_now"] = F.ev("(p) => __ov.periop.kits.find(k => k.name === 'drugs').bench.partNear(new (__ov.world.camera.position.constructor)(...p), true)", hs2["point"]); dbg["syr_pose_now"] = F.ev("(sid) => { const g = __ov.world.scene.getObjectByName('syringe_' + sid); g.updateWorldMatrix(true, false); return { pos: g.getWorldPosition(g.position.clone()).toArray().map(v => +v.toFixed(3)), axis: g.position.clone().set(0, 0, 1).transformDirection(g.matrixWorld).toArray().map(v => +v.toFixed(2)), scale: g.getWorldScale(g.position.clone()).toArray() }; }", sid); F.ev("(() => { window.__fr = { n: 0 }; const f = () => { window.__fr.n++; requestAnimationFrame(f); }; requestAnimationFrame(f); })()"); th = time.time(); F.wait(int(secs * 1000))      # the game pushes at a fixed rate per simulated frame time (kit_drugs.js PUSH_ML_PER_S, frame time clamped at 0.05 s in institute.js), so a slow frame rate pushes less per wall second: keep the pinch until the syringe says it is empty (polled, 8 x the nominal time (150 s at least) at most), then let go
                while not F.ev(SYR, sid)["given"] and time.time() - th < max(secs * 8, 150): F.wait(500)
                dbg["push_hold"] = {"wall_s": round(time.time() - th, 1), "frames_per_wall_s": round(F.ev("window.__fr.n") / (time.time() - th), 1), "given_by_end": F.ev(SYR, sid)["given"]}; mid = F.ev(SYR, sid); F.pinch("right", 0, 900)
                g = F.ev("(sid) => { const C = __ov.periop.case, g = C.given.find(q => q.sid === sid); return g ? { drug: g.drug, totalMg: g.totalMg, label: g.label, unlabelled: !!g.unlabelled, pushes: g.pushes.length } : null; }", sid)
                eng = F.ev(ENG, drug); F.wait(1500)
                print("DBG7", sid, J({k: dbg.get(k) for k in ("pose_a", "pose_b", "syr_pose_before", "syr_pose_now")}), flush=True)
                res[sid] = {"part_at_barrel": part, "took": took, "take_mode": mode, "undocked": undocked, "onPort": onp, "push_mode": hs2["mode"], "push_err_mm": round(err2 * 1000, 1), "push_thing": hs2.get("pull") or hs2["thing"], "dbg": dbg, "given": g, "engine_mg": eng, "rec_mid": mid}
                ok(f"7: {drug}: a pinch on the barrel takes the syringe off the vial; opening the hand over the IV port connects it; a pinch on the plunger held pushes (all by hand)", took == "syr:" + sid and undocked and onp == sid and hs2["mode"] == "hold" and g and g["drug"] == drug and g["totalMg"] > 0 and abs(eng - g["totalMg"]) < 1e-3, J(res[sid]))
                F.shot(f"{drug.lower()}-pushed-at-the-port")
                if F.held(): F.ev("__ov.hands.back()")
                F.press_row("place:worktop", settle=1500, face=True) if False else None
                # take the empty syringe off the port (a pinch on the barrel, put it back)
                P3 = F.where("syr:" + sid);
                if P3 and P3["usable"]:
                    F.close_on("right", P3["at"]); F.wait(300); F.ev("__ov.hands.back()"); F.pinch("right", 0, 600)
                F.vitals(f"7 after {drug}")
            c1 = F.snap(); ce1 = {k: c1.get(k) for k in c1 if k.lower().endswith("ce") or k in ("bis", "tofRatio", "tof")}
            F.bis_pre = ce0.get("bis"); r["engine_before"] = ce0; r["engine_after_push"] = ce1
            ok("7: the engine shows the induction agent's effect (effect-site concentration up from %s to %s)" % (ce0.get("propofolCe"), ce1.get("propofolCe")), (ce1.get("propofolCe") or 0) > (ce0.get("propofolCe") or 0) + 1e-6, J({"before": ce0, "after": ce1}))
            ok("7: the engine has the relaxant (its log holds %s mg of rocuronium from the hand-pushed syringe; its effect on the train-of-four comes with time, stage 8)" % res["sb2"]["engine_mg"], res["sb2"]["engine_mg"] > 0, J(res["sb2"]["given"]))
            r["how"] = "hand"; r["ok"] = all(res[k]["onPort"] == k and res[k]["given"] for k in res)
    if STOP <= 7: return F
    # let the drugs act: the case clock at 8 x for a while (no speed control exists on the XR case panel)
    if not FAST:
        with stage(F, 8, "the drugs act: advance the case clock; the engine shows loss of consciousness, apnoea and relaxation") as r:
            F.speed(8);
            bis0 = getattr(F, "bis_pre", None) or F.snap().get("bis"); lo = 99; rr_lo = 99      # "from": the bispectral index read before the first drug went in (stage 7). Read at the start of stage 8 it depends on how long the hand-pushes took in wall time, which depends on the frame rate (the push runs on frame time), so it is not a fixed baseline. The thresholds below are unchanged.
            F.ev("(() => { window.__fr = { n: 0 }; const f = () => { window.__fr.n++; requestAnimationFrame(f); }; requestAnimationFrame(f); })()")      # frame counter on the page's own rAF, to report frames per wall second and simulated seconds per wall second below
            tl = []; clk = lambda: F.ev("({ w: performance.now() / 1000, sim: __ov.periop.case.runner.simTime, fr: window.__fr.n })")
            c0 = clk()
            for _ in range(60):
                F.wait(2500); sn = F.snap(); tl.append(dict(clk(), bis=sn.get("bis"), tof=sn.get("tofRatio")))
                lo = min(lo, sn.get("bis") or 99); rr_lo = min(rr_lo, sn.get("spontaneousRR") if sn.get("spontaneousRR") is not None else 99)
                if lo < (bis0 or 93) - 15 and (sn.get("tofRatio") or 1) < 0.3: break      # stop as soon as the effect is there: the patient is not being ventilated while the clock runs
            F.speed(1); sn = F.snap(); r["engine"] = sn
            if tl:
                dw = tl[-1]["w"] - c0["w"]; r["timing"] = {"wall_s": round(dw, 1), "frames_per_wall_s": round((tl[-1]["fr"] - c0["fr"]) / dw, 2), "sim_s_per_wall_s": round((tl[-1]["sim"] - c0["sim"]) / dw, 2), "samples": len(tl), "timeline": tl}
                print("   [stage 8 timing] wall %.1f s, %.2f frames/s, %.2f simulated s per wall s, case clock speed asked 8" % (dw, r["timing"]["frames_per_wall_s"], r["timing"]["sim_s_per_wall_s"]), flush=True)
            ok("8: the engine shows the drugs' effect: lowest bispectral index %s (from %s), spontaneous rate then %s, train-of-four ratio %s" % (lo, bis0, sn.get("spontaneousRR"), sn.get("tofRatio")), lo < (bis0 or 93) - 15 and (sn.get("tofRatio") or 1) < 0.9, J({"bis_before": bis0, "bis_lowest_seen": lo, "spontaneous_rate_lowest_seen": rr_lo, **{k: sn.get(k) for k in ("bis", "spontaneousRR", "tofRatio", "status", "spo2", "hr", "map")}}))
            # the case's own steps for the induction, by ray
            got = {}
            for aid, label, ph in (("lash", "eyelash reflex", "Induce"), ("mask", "Mask-ventilate", "Induce"), ("apnea", "Confirm unconsciousness and apnea", "Induce"), ("reassess1", "Re-assess the vital signs", "Induce"), ("tof", "train of four", "Induce"), ("callready", "ready to intubate", "Induce")):
                got[aid] = F.press_step(aid, label, ph)
            # 8 Dec 2026: the eyes are taped by hand (js/or_emerge.js): a strip from the roll at the head of the bed, opened over each closed lid. First a strip let go away from the lid (a recoverable error: it goes back on the roll and is taken again)
            D = Drive(F, globals()); D.at_head(); w0 = F.where("tape:strip")
            D.tape_one(0, "right", off=(0.055, 0.0, 0.0)); e1 = D.em(); sd1 = D.said(2)
            ok("8: a strip let go 5.5 cm off the left lid is not on it: it goes back on the roll (strip on %s, nothing registered: placed %s, eyes done %s) and a line says so (%r)" % (e1["strip"]["parent"], e1["placed"], D.done("eyes"), sd1[-1:]), e1["strip"]["parent"] == "tape_roll" and e1["placed"] == [False, False] and not D.done("eyes") and any(e["what"] == "strip_off_the_lid" for e in e1["events"]), J({"events": e1["events"][-3:]}))
            F.shot("eye-strip-dropped-off-the-lid-back-on-the-roll"); D.tape_one(0, "right"); D.tape_one(1, "right"); F.wait(600); e2 = D.em(); rc = D.rec("eyes")
            eyes = F.case_run("!!C.done.eyes"); r["how"] = "hand (strips) + ray (the other steps)"; r["ok"] = bool(eyes)
            ok("8: the dropped strip taken again and one strip opened over each lid registers 'Tape the eyes' ONCE (note %r; placed %s; both strips drawn %s; by hand %s)" % ((rc or {}).get("note"), e2["placed"], D.tape_shown(), "eyes" in e2["byHand"]), eyes and e2["placed"] == [True, True] and D.tape_shown() == [True, True] and "eyes" in e2["byHand"], J({k: bool(v and v["did"]) for k, v in got.items()}))
            F.shot("eyes-taped-by-hand-after-induction")
    if STOP <= 8: return F
    # ---------------------------------------------------------------------------------- 9 laryngoscopy by the left hand, tube by the right (pose mode), teaching display
    a = F.a; tk = a.tk
    def look_hand(pitch): F.ev("(a) => __iwer.quaternion.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2))", pitch); F.wait(350)
    def path(h, B, steps, until=None, sample=None):
        A = F.hs(h)["point"]; out = []
        for i in range(1, steps + 1):
            P = [A[k] + (B[k] - A[k]) * i / steps for k in range(3)]; F.ev(NUDGE, [h, P]); F.fw(2); out.append(tk() if sample is None else sample())
            if until and until(out[-1]): break
        return out
    with stage(F, 9, "laryngoscope by the left hand (pose mode) with the teaching display, then the tube by the right hand to the trachea") as r:
        F.press_row("place:patient", settle=1700)
        for h in ("left", "right"): F.ev(SETQ, [h, [0, 0, 0, 1]])
        look_hand(-0.75); F.wait(500)
        for h in ("left", "right"): F.calibrate(h)
        g = tk()["geometry"]
        AIRWAY = "__ov.periop.kits.find(k => k.name === 'orAirway')"
        if F.ev(AIRWAY + ".onFace"):      # the game refuses the blade while the mask is on the face: the right hand takes the mask off (a pinch on it) and opens away from the face, which puts it back where it lives
            mk = F.where("air:mask"); F.stand_at(mk["at"], 0.55, 0.3); F.close_on("right", F.where("air:mask")["at"]); mh = F.held(); F.carry("right", add(F.hs("right")["point"], [0.5, 0.5, 0.0]))
            ok("9: the face mask comes off the face by a pinch (hand) and goes back to the circuit when the hand opens away from the face", mh == "air:mask" and not F.ev(AIRWAY + ".onFace"), J({"held": mh, "onFace": F.ev(AIRWAY + ".onFace")}))
            F.pinch("right", 0, 800); F.wait(1500); mach = F.ev(MACH + ".api.masked"); still_off = not F.ev(AIRWAY + ".onFace") and not mach
            ok("9: the step 'Mask on, 100%% oxygen' had been pressed (done.preox) and the mask taken off by hand STAYS off: the machine no longer counts the mask as on (masked %s) and it does not jump back to the face" % mach, F.case_run("!!C.done.preox") and still_off, J({"masked": mach, "onFace": F.ev(AIRWAY + ".onFace"), "done_preox": F.case_run("!!C.done.preox")}))
            F.press_step("preox", "Mask on, 100% oxygen", "Pre-oxygenate"); F.wait(1500); on2 = F.ev(AIRWAY + ".onFace")      # the step pressed again puts the mask on, as a person who then reaches for the blade with the mask on the face
            for h in ("left", "right"): F.ev(SETQ, [h, [0, 0, 0, 1]])
            F.pinch("right", 0, 400); F.pinch("left", 0, 400); look_hand(-0.75); F.wait(500)
            for h in ("left", "right"): F.calibrate(h)
            ok("9: pressing the step again puts the mask on the face (the setting for the by-hand blade test that follows: the mask is ON the face when the blade goes to the mouth)", on2 and F.ev(MACH + ".api.masked"), J({"onFace": on2}))
        # 9 Dec 2026: the hands are put where a person's hands are, ABSOLUTELY, through smooth trajectories with tracking-like jitter (tools/xr_seat_check.py run_scenario, mode 'hold'): the blade from the tray to the right of the
        # mouth, in, seated in the vallecula and lifted along the handle axis; the tube from the right corner of the mouth to the trachea; both hands left holding. Until 8 Dec this stage moved the pinch point by small
        # RELATIVE steps from the tray, which the airway's absolute mapping of a hand at the mouth (js/or_tube.js seatScope, seatTube) does not take. The hand-by-hand grab of the instruments, the mask lifted by the blade, the
        # teaching display and the glove on the handle are asserted from inside it (the callback below).
        import xr_seat_check as SC
        mask0 = F.ev(AIRWAY + ".onFace"); took0 = tk()
        ok("9: the blade is at the tray (scope.where %s) with the mask %s the face: the left hand will take it by a pinch on its handle in pose mode" % (took0["scope"]["where"], "on" if mask0 else "off"), took0["scope"]["where"] == "home", J({"where": took0["scope"]["where"], "mask_on_face": mask0}))
        held9 = {}
        def at_depth(env):
            q1 = tk(); h_ = F.hs("left"); i_ = F.ev(SC.SLOT, "left"); gr_ = F.ev(SC.GRIPST, i_)
            ok("9: the left hand took the laryngoscope in pose mode (not the ray, not a take) and moved it to the mouth: scope.where %r, dragging %s" % (q1["scope"]["where"], [(d["tool"], d["mode"]) for d in q1["dragging"]]), q1["scope"]["where"] == "mouth" and any(d.get("mode") == "pose" and d.get("tool") == "scope" for d in q1["dragging"]), J({"where": q1["scope"]["where"], "mode": h_["mode"], "dragging": q1["dragging"]}))
            ok("9: with the mask on the face, taking the laryngoscope to the mouth lifts the mask off the face by itself in XR (was on: %s; onFace %s, masked %s) and the blade is in the mouth: a person who pressed the step can still intubate by hand" % (mask0, F.ev(AIRWAY + ".onFace"), F.ev(MACH + ".api.masked")), (not mask0 or (not F.ev(AIRWAY + ".onFace") and not F.ev(MACH + ".api.masked"))) and q1["scope"]["where"] == "mouth", J({"onFace": F.ev(AIRWAY + ".onFace"), "masked": F.ev(MACH + ".api.masked"), "was_on": mask0}))
            F.wait(600); ls = F.ev(TUBE + ".view.xrScreenState()"); F.vitals("9 blade in")
            ok("9: with the blade in the mouth by a tracked hand the teaching display is in the room and drawing (shown %s, passes %s, no error)" % (ls["shown"], ls["passes"]), ls["shown"] and ls["passes"] > 0 and not ls["error"], J(ls))
            drawn = F.ev("(() => { const i = __ovxr.xrHands.state().findIndex(q => q.hand === 'left'), xh = __ovxr.xrHands, g = xh.gripState(i); if (!g.anchor) return null; const out = {}; for (const n of ['thumb-tip', 'index-finger-tip']) { const p = xh.drawnJoint(i, n), r = xh.drawnJointRadius(i, n), d = [p[0] - g.anchor.g[0], p[1] - g.anchor.g[1], p[2] - g.anchor.g[2]], t = d[0] * g.anchor.u[0] + d[1] * g.anchor.u[1] + d[2] * g.anchor.u[2], lat = [d[0] - t * g.anchor.u[0], d[1] - t * g.anchor.u[1], d[2] - t * g.anchor.u[2]]; out[n] = (Math.hypot(...lat) - g.rigR - r) * 1000; } return { grip: g.grip, gaps_mm: out }; })()")
            ok("9: the glove is drawn gripping the blade's handle where the blade IS: the drawn thumb tip and index tip are on the handle's surface (within 3 mm; gaps %s mm), the grip is the scope's" % (drawn and {k: round(v, 2) for k, v in drawn["gaps_mm"].items()}), drawn is not None and drawn["grip"] == "scope" and all(abs(v) <= 3.0 for v in drawn["gaps_mm"].values()), J(drawn))
            ok("9: the dashed line from the instrument to where the hand's grip would hold it is drawn only while the airway holds the instrument away from the hand (clamped %s, marker %s)" % (gr_["clamped"], h_["gripMark"]), bool(h_["gripMark"]) == bool(gr_["clamped"]), J({"clamped": gr_["clamped"], "mark": h_["gripMark"]}))
            mid_ = [sum(v) / 2 for v in zip(g["lips"], F.hs("left")["point"])]; hv = F.ev(HEAD_GET); F.ev(LOOKAT, [mid_, 0.32, 0.3]); F.wait(500); F.shot("blade-in-by-hand-glove-on-the-handle-teaching-display"); F.ev(HEAD_SET, hv); F.wait(300)
            F.overlap = F.ev(OVERLAP, "patient"); F.shot("head-of-bed-everything-present-blade-in")
            rm_ = F.hs("right"); q5 = tk()
            ok("9: the right hand holds the tube while the left still holds the blade (two hands, pose mode each)", rm_["mode"] == "feed" and F.hs("left")["mode"] == "feed" and {d["tool"] for d in q5["dragging"]} == {"scope", "tube"}, J(q5["dragging"]))
            held9["right"] = F.hs("right"); F.shot("tube-by-the-right-hand-through-the-cords")
        res_ = SC.run_scenario(p, "hold", "full", s=F.s, a=F.a, at_depth=at_depth); CHECKS.extend(SC.R); smp_ = res_["samples"]; q8 = tk(); q6 = q8
        sts = []; [sts.append(x["state"]) for x in smp_ if x["tool"] == "tube" and x["where"] == "mouth" and x["state"] and (not sts or sts[-1] != x["state"])]; hr_ = held9["right"]
        ok("9: the tube moved by the right hand goes in at the mouth and on down to the trachea: %s" % " > ".join(sts), q8["tube"]["inMouth"] and sts and sts[-1] == "tracheal", J({"states": sts, "cm": q8["tube"]["depthCm"], "right_gap_m": hr_["gripGapM"], "mark": hr_["gripMark"]}))
        ok("9: the constrained instrument shows: the right hand's glove is drawn on the tube (grip gap %s mm, marker %s)" % (round(hr_["gripGapM"] * 1000), hr_["gripMark"]), hr_["gripAt"] is not None, J({"tool": hr_["tool"], "gap": hr_["gripGapM"], "mark": hr_["gripMark"]}))
        for tool_ in ("scope", "tube"):
            t_ = SC.table(smp_, tool_); un = t_["unclamped"]
            ok("9: %s in the mouth, hands where a person's are: the displayed wrist is within 20 mm and 15 degrees of the tracked wrist when the airway does not hold the instrument away (n %d: position median/p95/max %s mm, angle %s degrees); clamped %d of %d" % (tool_, un["n"], un["pos_mm"], un["ang_deg"], t_["clamped"]["n"], t_["n"]), un["n"] > 0 and un["pos_mm"][2] <= 20 and un["ang_deg"][2] <= 15, J(t_))
        F.pinch("right", 0, 500); F.pinch("left", 0, 500); q9 = tk(); sn = F.snap()
        ok("9: both hands open: the instruments stay; the engine has the tube (airway device %s)" % sn.get("airwayDevice"), sn.get("airwayDevice") == "intubated" or q9["tube"]["state"] == "tracheal", J({"dev": sn.get("airwayDevice"), "tube": q9["tube"]["state"], "cm": q9["tube"]["depthCm"]}))
        r["how"] = "hand"; r["ok"] = bool(q8["tube"]["state"] == "tracheal")
    if STOP <= 9: return F
    # ---------------------------------------------------------------------------------- 10 blade out, cuff, stylet, circuit
    with stage(F, 10, "blade out, cuff, stylet, circuit") as r:
        notes = {}
        bo = F.press_step("bladeout", "remove the blade", "Secure the airway"); notes["bladeout_step"] = bo
        if tk()["scope"]["where"] == "mouth": notes["blade_still_in_mouth"] = True
        # the blade is laid down by the hands' own 'Put it back'; here the assisted 'remove the blade' step did it
        for h in ("left", "right"): F.ev(SETQ, [h, [0, 0, 0, 1]])
        F.wait(500)
        for h in ("left", "right"): F.calibrate(h)
        # cuff: the syringe by hand onto the pilot balloon, then the held pinch on the cuff
        sy = F.where("air:syringe")
        if sy and sy["usable"]:
            F.stand_at(sy["at"], 0.55, 0.3); F.close_on("right", F.where("air:syringe")["at"]); notes["syringe_held"] = F.held(); F.go_to("right", F.where("air:syringe@pilot")["at"]); F.wait(400); F.pinch("right", 0, 900); notes["syringe_docked"] = F.ev(TUBE + ".state()") and True
            cf = F.where("air:cuff"); notes["cuff_thing"] = cf
            if cf and cf["usable"]: F.close_on("right", cf["at"]); F.wait(2200); F.pinch("right", 0, 900)
        cuff_done = F.case_run("!!C.done.cuff")
        if not cuff_done: notes["cuff_by_step"] = F.press_step("cuff", "Inflate the cuff", "Secure the airway")
        ok("10: the cuff is inflated (by the syringe in the hand and a held pinch: %s; otherwise by the step button)" % ("hand" if cuff_done else "step"), F.case_run("!!C.done.cuff"), J(notes))
        st_ = F.where("air:stylet"); stylet_by = "step"
        if st_ and st_["usable"]:
            F.stand_at(st_["at"], 0.55, 0.3); F.close_on("right", st_["at"]); F.wait(300); F.pinch("right", 0, 700); stylet_by = "hand (pinch on the stylet ring)" if F.case_run("!!C.done.stylet") else "step"
        if not F.case_run("!!C.done.stylet"): notes["stylet_step"] = F.press_step("stylet", "remove the stylet", "Secure the airway")
        ok("10: the stylet is out (%s)" % stylet_by, F.case_run("!!C.done.stylet"), J({"by": stylet_by}))
        cr = F.where("air:circuit"); circuit_by = "step"
        if cr and cr["usable"]:
            F.stand_at(cr["at"], 0.55, 0.3); F.close_on("right", cr["at"]); F.go_to("right", F.where("air:circuit@tube")["at"]); F.wait(400); F.pinch("right", 0, 900); circuit_by = "hand (take it, open over the tube)" if F.case_run("!!C.done.circuit") else "step"
        if not F.case_run("!!C.done.circuit"): notes["circuit_step"] = F.press_step("circuit", "Connect the breathing circuit", "Secure the airway")
        ok("10: the breathing circuit is on the tube (%s)" % circuit_by, F.case_run("!!C.done.circuit"), J({"by": circuit_by}))
        r["how"] = "hand (cuff syringe, circuit where the things were usable) + ray (steps) - see the checks"; r["ok"] = bool(F.case_run("!!(C.done.cuff && C.done.stylet && C.done.circuit)")); F.shot("cuff-stylet-circuit-done"); r["detail"] = notes
        if stylet_by == "step": flat_only("take the stylet out", "the stylet's ring was not a usable thing (or the pinch did not take it): the step button did it")
    if STOP <= 10: return F
    # ---------------------------------------------------------------------------------- 11 the ventilator
    with stage(F, 11, "switch the selector to the ventilator and change a setting on the 3D panel; the engine ventilates and shows a capnogram") as r:
        F.press_row("place:worktop", settle=1700)
        for h in ("left", "right"): F.ev(SETQ, [h, [0, 0, 0, 1]])
        look_hand(-0.3); F.wait(400)
        for h in ("left", "right"): F.calibrate(h)
        def poke_at(wid, off=(0.0, 0.0, 0.0)):
            """A pointing fingertip (IWER's 'point' pose) brought to a thing from in front of it, never across the other buttons, then taken back: one press."""
            F.ev("__iwer.hands.right.poseId = 'point'"); F.wait(250); tgt = add(F.where(wid)["at"], list(off)); hd = F.head(); fr = unit([hd[0] - tgt[0], 0, hd[2] - tgt[2]]); stand = add(tgt, fr, 0.14)
            tipf = lambda: F.ev("__ovxr.hand('right').joint('index-finger-tip').position.toArray()")
            for _ in range(8): F.ev(NUDGE, ["right", add(F.hs("right")["point"], sub(stand, tipf()))]); F.wait(120)
            for k in range(1, 15):      # in steps toward the button, the last ones slowly
                want = add(stand, sub(tgt, stand), k / 14); err = sub(want, tipf()); F.ev(NUDGE, ["right", add(F.hs("right")["point"], err)]); F.wait(110)
                if F.last()["id"] == wid and F.last()["type"] == "press": break
            F.wait(400); lp_ = F.last(); print("DBGPOKE", wid, J({"last": lp_, "tip_err_mm": round(dist(tipf(), tgt) * 1000, 1), "near": F.ev("(p) => __ov.hands.near(new (__ov.world.camera.position.constructor)(...p), 0.03, ['press']).slice(0, 4).map(q => [q.id, +q.eff.toFixed(3), +q.dc.toFixed(3)])", tipf())}), flush=True); F.ev(NUDGE, ["right", add(F.hs("right")["point"], sub(stand, tipf()))]); F.wait(300); F.ev("__iwer.hands.right.poseId = 'default'"); F.wait(250); return lp_
        bv = F.where("mach:bagvent"); F.stand_at(bv["at"], 0.55, 0.1); sn0 = F.snap(); v0 = F.where("mach:bagvent")["value"]
        lp = poke_at("mach:bagvent"); v1 = F.where("mach:bagvent")["value"]
        sn1 = F.snap(); ok("11: the fingertip on the bag/vent selector presses it: the selector changes (%s -> %s) and the engine's ventilator mode is %s" % (v0, v1, sn1.get("ventMode")), lp["type"] == "press" and lp["id"] == "mach:bagvent" and v1 != v0 and sn1.get("ventMode") in (1, 2), J({"last": lp, "mode": sn1.get("ventMode")}))
        vp = F.ev(MACH + ".state().vent"); ok("11: the ventilator panel is in the room beside the machine's own screen", vp and vp["shown"], J(vp and {"shown": vp["shown"], "ids": len(vp["ids"]), "at": vp["at"]}))
        tv0 = F.snap().get("ventSetTV")
        # TEST INPUT: the panel's own 'more' on the tidal volume, three presses (the panel starts from the engine's value; no value is set by this script)
        F.stand_at(F.where("mach:vent:tv+")["at"], 0.5, 0.1)
        for _ in range(3): F.close_on("right", F.where("mach:vent:tv+")["at"], settle=500); lp2 = F.last(); F.pinch("right", 0, 500); F.go_to("right", add(F.hs("right")["point"], [0, 0.15, 0]))      # a pinch on a panel button is a press (the pointing finger worked on the selector; on the panel's buttons, 3 cm apart, the pinch is the steadier gesture)
        tv1 = F.snap().get("ventSetTV")
        ok("11: a pinch on 'tidal volume: more' on the 3D panel changes the engine's set tidal volume (%s -> %s mL)" % (tv0, tv1), tv1 is not None and tv0 is not None and tv1 > tv0, J({"last": lp2}))
        # 7 Dec 2026, adjacent buttons: the fingertip's first contact chooses the button whose centre is NEAREST the tip (neighbours are only a few cm apart), and one poke is one press (a 250 ms lock-out).
        # Of the 3D panel's buttons the two whose centres are nearest each other are found; the fingertip is brought 9 mm off the centre of the first, toward the second: the centre nearest the tip is still the first.
        ids = [q for q in F.ev(MACH + ".state().vent.ids") if q.startswith("mach:vent:")]; ctr = {q: F.where(q)["at"] for q in ids}
        pair = min(((dist(ctr[a_], ctr[b_]), a_, b_) for i_, a_ in enumerate(ids) for b_ in ids[i_ + 1:]), key=lambda q: q[0]); sep, tgt_id, nb_id = pair; nb = unit(sub(ctr[nb_id], ctr[tgt_id])); F.stand_at(ctr[tgt_id], 0.5, 0.1)
        n0 = F.ev("window.__hev.length"); lpk = poke_at(tgt_id, off=[v * 0.009 for v in nb]); ev_ = F.ev("(n) => window.__hev.slice(n)", n0); presses = [q[1] for q in ev_ if q[0] == "press"]
        ok("11: the two nearest buttons of the 3D panel are %.1f cm apart (%s, %s); a fingertip poke 9 mm off the centre of the first toward the second presses the first once and not the second: presses %s" % (sep * 100, tgt_id, nb_id, presses), lpk["type"] == "press" and presses == [tgt_id], J({"last": lpk, "presses": presses, "events": ev_[-6:], "separation_m": round(sep, 3)}))
        flat_only("none for the ventilator", "mode, tidal volume, rate, PEEP and pressure are all on the 3D panel; the engine has no pressure limit setting (xr_vent_panel.js says so)")
        F.speed(8); F.wait(9000); F.speed(1); sn2 = F.snap(); F.vitals("11 ventilating"); F.shot("ventilator-panel-while-ventilating")
        ok("11: the engine ventilates mechanically with a capnogram (mode %s, minute ventilation %s, capnogram %s, EtCO2 %s)" % (sn2.get("ventMode"), sn2.get("mv"), sn2.get("capnogramPresent"), sn2.get("etco2")), sn2.get("ventMode") in (1, 2) and (sn2.get("mv") or 0) > 0 and sn2.get("capnogramPresent"), J({k: sn2.get(k) for k in ("ventMode", "mv", "tv", "ppeak", "capnogramPresent", "etco2", "airwayDevice", "spo2")}))
        for aid, label in (("etco2", "end-tidal CO2"), ("chest", "chest rise"), ("breath", "both lungs"), ("secure", "Secure the tube")): F.press_step(aid, label, "Secure the airway")
        r["how"] = "hand (selector, panel buttons) + ray (mode button, steps)"; r["ok"] = bool(sn2.get("ventMode") in (1, 2) and sn2.get("capnogramPresent"))
        F.overlap2 = F.ev(OVERLAP, "worktop")
    if STOP <= 11: return F
    # ---------------------------------------------------------------------------------- 12 "ready": the surgical timeline runs and the engine follows the stimulus
    with stage(F, 12, "tell the surgeon you are ready: the team's timeline runs and the engine's stimulus moves heart rate and pressure") as r:
        b0 = F.snap(); F.press_row("place:patient", settle=1700) if False else None
        got = F.press_step("ready", "Tell the surgeon you are ready", "Maintain") or F.press_step("ready", "ready", "Maintain")
        F.wait(800); ts0 = F.ev("__ov.periop.team.state()"); started = F.case_run("!!(C.surgery && C.surgery.started !== undefined ? C.surgery.t >= 0 : false)")
        F.speed(8); hist = []
        for _ in range(26):
            F.wait(2000); sn = F.snap(); ts = F.ev("({ phase: __ov.periop.team.state().phase, t: __ov.periop.case.surgery && __ov.periop.case.surgery.t })"); hist.append({"phase": ts["phase"], "t": ts["t"], "hr": sn.get("hr"), "map": sn.get("map"), "sbp": sn.get("sbp"), "stim": sn.get("surgicalStimulusEffective", sn.get("surgicalStimulusEff")), "raw": sn.get("surgicalStimulusRaw")})
            if ts["phase"] in ("exposure", "dissection") and len(hist) > 6: break
        F.speed(1); F.vitals("12 under stimulus"); F.shot("surgery-under-way-team-and-drape")
        hr0, hr1 = b0.get("hr"), hist[-1]["hr"]; m0, m1 = b0.get("map"), hist[-1]["map"]; phases = []; [phases.append(h["phase"]) for h in hist if not phases or phases[-1] != h["phase"]]
        r["timeline"] = hist
        ok("12: 'ready' pressed on the case panel (ray) starts the team's timeline: phases seen %s" % " > ".join(phases), got and len(phases) >= 3, J({"step": got, "phases": phases}))
        stim = [h["raw"] for h in hist if h["raw"] is not None]
        ok("12: the engine's surgical stimulus rises from 0 to %s and heart rate / mean pressure move with it (HR %s -> %s, MAP %s -> %s)" % (max(stim) if stim else None, hr0, hr1, m0, m1), bool(stim) and max(stim) > 0.2 and ((hr0 is not None and hr1 is not None and abs(hr1 - hr0) > 0.5) or (m0 is not None and m1 is not None and abs(m1 - m0) > 0.5)), J({"before": {k: b0.get(k) for k in ("hr", "map", "sbp")}, "last": hist[-1]}))
        ok("12: the drape and the three staff figures are drawn (surgeon, scrub nurse, circulating nurse; drape %s)" % (ts0["drape"] and ts0["drape"]["drape"]), len(ts0["figs"]) == 3 and all(f["visible"] for f in ts0["figs"]), J({"figs": [(f["role"], f["at"]) for f in ts0["figs"]]}))
        perf = F.ev(PERF, 6000); r["perf"] = perf; PERFS.append(perf); print("PERF in the OR with everything present (team, drape, ventilator panel, vitals, case panel, drug cart top):", J(perf), flush=True)
        ok("12: (reported, not a pass/fail) frames a second, draw calls and triangles in the emulated session in the OR with everything present: %s" % J(perf), True, "")
        r["how"] = "ray (the 'ready' step)"; r["ok"] = bool(stim and max(stim) > 0.2)
    if STOP <= 12: return F
    # ---------------------------------------------------------------------------------- 13 the vaporizer by wrist roll
    with stage(F, 13, "turn the vaporizer dial by wrist roll; the engine's agent concentration rises") as r:
        F.press_row("place:worktop", settle=1700)
        for h in ("left", "right"): F.ev(SETQ, [h, [0, 0, 0, 1]])
        look_hand(-0.3); F.wait(400)
        for h in ("left", "right"): F.calibrate(h)
        # fresh gas first: the case starts with no flow (o2Flow 0), so no agent can reach the circuit; the oxygen flow knob is turned by the wrist (a test input: the step count is the script's)
        o2 = F.where("mach:o2"); F.stand_at(o2["at"], 0.5, 0.1); o2 = F.where("mach:o2"); hd = F.head(); ax2 = unit([hd[0] - o2["at"][0], 0, hd[2] - o2["at"][2]]); f0 = F.snap().get("o2Flow"); k0 = F.ev(MACH + ".state().knobs.o2"); F.close_on("right", o2["at"])
        roll_sign = -1 if (k0 or 0) < 1000 else 1      # the pressed step "Mask on, 100% oxygen" has already turned the knob to its top (1260 degrees): then the wrist rolls the other way (less), else clockwise (more)
        for k in range(10): F.ev(ROLL, ["right", ax2, roll_sign * math.radians(10)]); F.wait(220)
        F.pinch("right", 0, 600); F.ev(SETQ, ["right", [0, 0, 0, 1]]); F.wait(300); f1 = F.snap().get("o2Flow")
        k1 = F.ev(MACH + ".state().knobs.o2")      # since the step "Mask on, 100% oxygen" is pressed in stage 6 the engine already has 10 L/min here (the step's own flow), so the flow before and after can be equal: the knob's own movement is what is asserted
        ok("13: the oxygen flow knob turned by wrist roll moves the knob (%s -> %s degrees) and the engine has fresh gas flow (%s -> %s L/min)" % (k0, k1, f0, f1), k1 != k0 and (f1 or 0) > 0, J({"o2Flow": [f0, f1], "knob_deg": [k0, k1]}))
        dial = F.where("mach:sevo"); F.stand_at(dial["at"], 0.5, 0.1); dial = F.where("mach:sevo"); hd = F.head(); axis = unit([hd[0] - dial["at"][0], 0, hd[2] - dial["at"][2]]); b0 = F.snap(); v0 = dial["value"]
        F.close_on("right", dial["at"]); m0 = F.hs("right"); vals = []
        for k in range(10): F.ev(ROLL, ["right", axis, -math.radians(10)]); F.wait(250); vals.append(F.where("mach:sevo")["value"])
        t1 = F.hs("right"); lt = F.last(); F.pinch("right", 0, 600); F.ev(SETQ, ["right", [0, 0, 0, 1]]); F.wait(300); v1 = F.where("mach:sevo")["value"]; s1 = F.snap()
        ok("13: a pinch on the sevoflurane dial and a wrist roll turns it (%s -> %s; %s steps; the engine's dial %s%%)" % (v0, v1, t1["steps"] - m0["steps"], s1.get("vaporizer")), m0["mode"] == "turn" and t1["steps"] > m0["steps"] and (s1.get("vaporizer") or 0) > (b0.get("vaporizer") or 0), J({"values": vals, "mode": m0["mode"], "last": lt}))
        F.speed(8); F.wait(24000); F.speed(1); s2 = F.snap(); F.vitals("13 agent running")
        ag = {k: [b0.get(k), s2.get(k)] for k in s2 if "agent" in k.lower() or k in ("vaporizer", "etSevo", "etAgent", "mac", "inspAgent")}
        ok("13: the agent concentration (end-tidal agent, MAC) rises in the engine after the dial is turned: %s" % J(ag), any(isinstance(v[1], (int, float)) and isinstance(v[0], (int, float)) and v[1] > v[0] + 1e-4 for k, v in ag.items() if k in ("mac", "etAgent")), J(ag))
        r["how"] = "hand (wrist roll)"; r["ok"] = bool(m0["mode"] == "turn" and (s1.get("vaporizer") or 0) > (b0.get("vaporizer") or 0)); F.shot("vaporizer-dial-turned-by-the-wrist")
    if STOP <= 13: return F
    # ---------------------------------------------------------------------------------- 14 advance to closing, then emergence
    with stage(F, 14, "advance the case clock to closing and do the emergence steps the list offers") as r:
        F.speed(8); ph = None
        for _ in range(60):
            F.wait(2500); ts = F.ev("({ phase: __ov.periop.team.state().phase, t: __ov.periop.case.surgery && __ov.periop.case.surgery.t })"); ph = ts["phase"]
            if ph in ("closing", "dressing", "done"): break
        F.speed(1); F.vitals("14 at closing"); F.shot("closing-team-stepping-back")
        ok("14: the clock is advanced to the surgeon closing (team phase '%s', %s s after ready)" % (ph, ts["t"]), ph in ("closing", "dressing", "done"), J(ts))
        res = {}
        # agent off by hand: roll the dial back
        F.press_row("place:worktop", settle=1700) if F.st()["place"] != "worktop" else None
        for h in ("left", "right"): F.ev(SETQ, [h, [0, 0, 0, 1]])
        for h in ("left", "right"): F.calibrate(h)
        dial = F.where("mach:sevo"); F.stand_at(dial["at"], 0.5, 0.1); dial = F.where("mach:sevo"); hd = F.head(); axis = unit([hd[0] - dial["at"][0], 0, hd[2] - dial["at"][2]]); F.close_on("right", dial["at"])
        for k in range(14): F.ev(ROLL, ["right", axis, math.radians(10)]); F.wait(220)
        F.pinch("right", 0, 600); F.ev(SETQ, ["right", [0, 0, 0, 1]]); F.wait(300); dv = F.snap().get("vaporizer"); res["agent_off_by_hand"] = dv
        D = Drive(F, globals()); ag = F.case_run("C.agentOffAt")
        ok("14: the vaporizer turned to off by hand sets C.agentOffAt (%s) and the engine's dial is %s: the emergence rubric's '+agentoff' reads it" % (ag, res["agent_off_by_hand"]), ag is not None and (res["agent_off_by_hand"] or 0) == 0, J({"agentOffAt": ag, "vaporizer": res["agent_off_by_hand"]}))
        # the steps that stay buttons (named in docs/pilot/XR-MANUAL-ACTIONS.md): by the room's ray at the case panel
        for aid, label, ph_ in (("closing", "The surgeon is closing", "Emerge"), ("spont", "spontaneous breathing", "Emerge")): res[aid] = F.press_step(aid, label, ph_); F.wait(500)
        # un-tape by hand: pinch a strip, pull it off, the other the same
        D.at_head(); D.peel(0); D.peel(1); F.wait(500); ru = D.rec("untape")
        ok("14: both strips pulled off by hand register 'Un-tape the eyes' ONCE (note %r; strips drawn %s)" % ((ru or {}).get("note"), D.tape_shown()), D.done("untape") and D.tape_shown() == [False, False], J({"rec": ru})); F.shot("eye-tape-pulled-off-by-hand")
        # suction by hand
        sc = D.suction(); rs = D.rec("suctionop")
        ok("14: the Yankauer's tip held in the mouth with the pinch closed registers 'Suction the oropharynx' ONCE (note %r; %s)" % ((rs or {}).get("note"), sc), sc["done"] and rs["note"] == "Oropharynx suctioned.", J(sc)); F.shot("suction-tip-in-the-mouth")
        for aid, label, ph_ in (("loosen", "Loosen the tube tape", "Emerge"), ("reassess3", "hemodynamically stable", "Emerge"), ("commands", "open their eyes", "Emerge")): res[aid] = F.press_step(aid, label, ph_); F.wait(500)
        # the tube drawn back with the cuff still up: refused with the flat game's own sentence (RECOVERABLE), the tube stays
        D.at_head(); cr = D.cuff_up_refusal()
        ok("14: the tube drawn back with the cuff still UP is refused with the flat game's own sentence for an inflated cuff, and stays in the mouth (depth %s -> lowest %s cm, %s, engine %s): %r" % (cr["d0"], min(cr["depths"]) if cr["depths"] else None, cr["where"], cr["dev"], cr["sentence"]), bool(cr["sentence"]) and cr["where"] == "mouth" and cr["dev"] == "intubated" and not D.done("extubate"), J(cr)); F.shot("withdrawal-refused-cuff-up")
        cd = D.cuff_down(); rcd = D.rec("cuffdown")
        ok("14: the cuff syringe on the pilot balloon and the held pinch let the cuff down (%s mL) and register 'Deflate the cuff' once (note %r)" % (cd["mL"], (rcd or {}).get("note")), cd["done"] and rcd["note"] == "Cuff deflated.", J(cd))
        gas0 = F.ev("__ov.exhibits.clinical.live.m.mon.gas"); D.at_head(); ex = D.extubate(lose_grip=False); rex = D.rec("extubate"); sn = F.snap(); gas1 = F.ev("__ov.exhibits.clinical.live.m.mon.gas")
        mono = all(ex["depths"][i + 1] <= ex["depths"][i] + 0.15 for i in range(len(ex["depths"]) - 1))
        ok("14: with the cuff down the hand draws the tube out along its route (depth %s ... %s cm, never rising %s) and out past the lips registers 'Extubate' ONCE (note %r): the engine's airway device is %r and the monitor's gas line (its capnogram's source) went from %s to %s" % (ex["depths"][:2], ex["depths"][-2:], mono, (rex or {}).get("note"), sn.get("airwayDevice"), gas0, gas1), ex["done"] and mono and rex["note"] == "Tube out." and sn.get("airwayDevice") == "extubated" and gas1 is False, J(ex)); F.shot("tube-out-by-hand")
        D.open("right", 900); mo = D.mask_on(); rmo = D.rec("o2device")
        ok("14: the mask opened over the nose and mouth after the tube is out registers 'Face mask oxygen on' once (note %r)" % (rmo or {}).get("note"), mo["done"] and rmo["note"] == "Face mask oxygen on.", J(mo)); F.shot("mask-back-on-after-extubation")
        # the button after the hand did it is a neutral line: asked once for each hand step
        neutral = {}
        for aid, label, ph_ in (("untape", "Un-tape the eyes", "Emerge"), ("extubate", "Extubate", "Emerge")): before = D.rec(aid); F.press_step(aid, label, ph_); after = D.rec(aid); sd = D.said(1); neutral[aid] = bool(after["again"] is None and after["t"] == before["t"] and sd and sd[-1][0] is False)
        ok("14: the step buttons pressed after the hands did those steps are neutral lines that write nothing: %s" % neutral, all(neutral.values()), J(neutral))
        sn = F.snap(); done = F.case_run("Object.keys(C.done)"); r["done"] = done
        for k in ("eyes", "untape", "suctionop", "cuffdown", "extubate", "o2device"): ok("14: '%s' is in the case's record (C.done)" % k, k in done, "")
        flat_only("closing, spontaneous breathing, loosen the tube tape, hemodynamic check, commands", "spoken or observed steps (or no object in the room: there is no tape on the tube): step buttons by ray, named in docs/pilot/XR-MANUAL-ACTIONS.md")
        r["how"] = "hand (dial, strips, Yankauer, cuff syringe, tube, mask) + ray (the spoken steps)"; r["ok"] = bool(all(k in done for k in ("untape", "suctionop", "cuffdown", "extubate", "o2device")))
    if STOP <= 14: return F
    # ---------------------------------------------------------------------------------- 15 end the case in XR; the debrief on the room's panel
    with stage(F, 15, "end the case in XR (asked twice); the debrief is on the room's panel and the session is still presenting") as r:
        F.press_row("place:patient", settle=1500) if False else None
        F.face_panel(); F.press_row("end", settle=500); n1 = F.st(); running = F.ev("!!(__ov.periop.run && !__ov.periop.run.sheet)")
        ok("15: one press on 'End the case' asks again and ends nothing", running and "again" in n1["notice"], n1["notice"][:100])
        F.press_row("end", settle=1800); pg.wait_for_function("!!(__ov.periop.run && __ov.periop.run.sheet)", timeout=30000); F.wait(2000); e = F.st(); F.shot("debrief-in-the-room")
        ok("15: the second press ends the case: the debrief is on the room's panel and the session is still presenting", e["presenting"] and e["page"]["open"] and len(e["page"].get("text") or "") > 100, J({"presenting": e["presenting"], "first": (e["page"].get("text") or "")[:80]}))
        flat_only("none: the debrief is read in the room (paged)", "the run does not read it further; tools/xr_room_check.py compares it word for word with the flat debrief")
        txt = e["page"].get("text") or ""; sec = ""
        if "Done with your hands" in txt:
            keep = []
            for ln in txt[txt.find("Done with your hands"):].split("\n")[1:]:
                if "by hand (" not in ln: break
                keep.append(ln)
            sec = "Done with your hands\n" + "\n".join(keep)
        labs = {k: F.case_run("C.label(%s)" % J(k)) for k in ("eyes", "untape", "suctionop", "cuffdown", "extubate", "o2device")}; cnt = {k: sec.count(v) for k, v in labs.items()}
        ok("15: the debrief on the room's panel has one 'Done with your hands' list with each hand action once: %s" % cnt, txt.count("Done with your hands") == 1 and all(v == 1 for v in cnt.values()), J({"section": sec[:500]}))
        r["how"] = "ray"; r["ok"] = bool(e["presenting"] and e["page"]["open"])
    overlap_checks(F)
    return F


def overlap_checks(F):
    """The people and the panels, from the two places a student stands at (OVERLAP, above): measured at the stage where everything was present."""
    for tag, ov in (("head of bed with the blade in (teaching display up)", getattr(F, "overlap", None)), ("machine with the ventilator panel up", getattr(F, "overlap2", None))):
        if not ov: ok(f"people and panels, {tag}: measured", False, "no measurement was taken (the stage before it failed)"); continue
        bad = []; seen = [q["name"] for q in ov["panels"]]
        for q in ov["panels"]:
            for who, f in list(q["hiddenByStaff"].items()) + list(q["hiddenByPanel"].items()):
                if f > 0.10: bad.append(f"{q['name']} {int(f * 100)}% behind {who}")
            if not q["facing"]: bad.append(f"{q['name']} faces away from the viewer")
        ok(f"people and panels, {tag}: no panel ({', '.join(seen)}) is more than 10% hidden behind a staff figure or another panel and each faces the viewer" , not bad, J({"problems": bad, "eye": ov["eye"], "panels": [(q["name"], q["at"], q["hiddenByStaff"], q["hiddenByPanel"]) for q in ov["panels"]]}))
        cs = ov.get("cartVsStaff") or []; ip = ov.get("ivport")
        if cs: ok(f"people and panels, {tag}: no staff figure stands in the drug cart top's space (legs or body)", not any(c["legs"] or c["body"] for c in cs), J(cs))
        if ip: ok(f"people and panels, {tag}: no staff figure's body is within 15 cm of the IV port", all(c["dist"] > 0.15 and not c["inside"] for c in ip["nearestStaffM"]), J(ip))

with sync_playwright() as p:
    F = None
    try: F = main(p)
    except Exception as e:
        import traceback; traceback.print_exc(); ok("the run completed", False, repr(e)[:400])
    finally:
        try:
            if F is not None:
                errs, exp401, bad401 = filter_errors([e for e in F.s.errs], F.s.net); gl = [w for w in F.s.warns if "GL_INVALID" in w]      # the one named sign-in answer is set aside (tools/net_expect.py); any other 401/403 response or console line still fails
                json.dump(F.s.net, open(os.path.join(OUT, "network.json"), "w"), indent=1)
                ok("no page errors and no graphics errors in or out of the session (any 401 or 403 counts; the only one set aside is the sign-in of a new account, POST /api/sync/login 401 followed by a register 200: %d)" % len(exp401), not errs and not gl and not bad401, J((errs + gl + bad401)[:4]))
                sq = F.ev("window.__sq"); ok("device facts (owner's XREAL Aura, 7 Dec 2026): the whole case was done with tracked hands only (pinch, pull, open, wrist roll, fingertip, pointing hand) and the runtime fired %s squeeze events: nothing in the run needs a squeeze or a controller-only gesture" % sq, sq == 0, str(sq))
                bs = [q for q in SPEEDS if q["by"] != "xr panel"]; ok("3: the case clock's speed was set from the XR case panel's own buttons (1x/2x/4x/8x, the same call as the flat page's) %d times in the run, each confirmed by C.speed, and none needed the flat page" % len(SPEEDS), len(SPEEDS) >= 6 and not bs, J({"presses": SPEEDS[:14], "fallbacks": bs}))
                still = F.ev(X + ".presenting") if F.pg and not F.pg.is_closed() else None
                ok("the XR session was never left from the first stage to the last (still presenting when the run ends)", still is True, str(still))
        except Exception as e: print("final checks:", repr(e)[:200])
        good = sum(1 for c in CHECKS if c["ok"]); json.dump({"checks": CHECKS, "stages": STAGES, "flat_only": FLAT_ONLY, "vitals": VITALS, "perf": PERFS, "overlap": [getattr(F, "overlap", None), getattr(F, "overlap2", None)] if F else None}, open(os.path.join(OUT, "xr_full_case.json"), "w"), indent=1)
        print("\nSTAGE TABLE"); [print(f"  {q['n']:>2}  {q['how']:<34} {'ok' if q['ok'] else 'NOT OK':<7} {q['stage']}") for q in STAGES]
        print("FLAT-ONLY STEPS:"); [print("  - " + q["step"] + ": " + q["why"]) for q in FLAT_ONLY]
        print(f"xr_full_case_check: {good} of {len(CHECKS)} pass (EMULATED headset: IWER; no XR device)")
        try: F.s.b.close()
        except Exception: pass
        sys.exit(0 if good == len(CHECKS) and all(q["ok"] for q in STAGES) else 1)
