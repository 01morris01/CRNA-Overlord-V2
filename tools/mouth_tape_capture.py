"""mouth_tape_capture.py: pictures and checks of two things in the operating room, on an EMULATED phone upright and on its side:

  1. the tracheal tube at the mouth once the laryngoscope is out (world/js/or_tube.js `tubeSeat`, SHOW.JAW_TUBE / TUBE_SEAT_*);
  2. the tape over the closed eyes from the `eyes` step until `untape` (world/js/periop.js `fitTape`, TAPE).

   PYTHONPATH=$PWD/tools uv run -q --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/mouth_tape_capture.py OUT ACCOUNT.json PORT [only]

Owner, on the stills of 2 Dec 2026 (review/handoff-20261202/left-hand-v2): "the tube isn't inside the mouth at all" and "the eyes
should already be taped except for before extubation".

What it does, per device: the induction drugs are given through the case's own calls (TEST SETUP, as in tools/airway_drive.py
induce()); the induction steps the case's own list has among `lash`, `apnea`, `reassess1`, `eyes`, `tof`, `callready` are pressed in the step list, as a
student presses them (`eyes` must be there);
the tube is put in by hand (real touches); the laryngoscope is drawn out and laid down; cuff, stylet, circuit. Pictures:
  01 eyes-taped            head of the bed, tape on, before laryngoscopy
  02 tube-held             head of the bed, laryngoscope laid down, the left hand on the tube, tape on
  side                     (landscape only, tube held) the camera moved to the patient's right side, level with the mouth; nothing hidden
  three-quarter-mouth      (landscape only, tube held) the camera moved close above the right side of the forehead, looking into the mouth
  three-quarter-eyes       (landscape only, tube held) the camera moved close above the crown's right side, looking at the taped lids
  circuit-on               head of the bed, cuff up, stylet out, circuit on, tape on
  untaped                  head of the bed after `untape` is pressed in the step list
and, landscape only, a case that is handed over asleep and intubated (bay 4, kind 'emergence'): at the start (tape on), and after `untape`.
The moved-camera pictures are made by setting the game's own camera before each frame is drawn (a test hook in this file only).

Checks (PASS/FAIL lines, exit code): the tape follows eyes/untape and nothing else; both strips lie on skin; the lids are closed
under it; the tube's shaft passes through no skin or teeth on its way in (tools/airway_drive.py TUBE_THROUGH: rays along the drawn
tube, no code shared with the drawing); the mark at the teeth is the model's depth.

Tape placement, jaw opening and the tube's drawn line at the mouth are ENGINEERING ASSUMPTIONS that need faculty review. Nothing
here is clinical content. Emulation only, not a real device."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session, WORLD, H
from airway_drive import Airway, tube_through, probe_frame, agreement

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8293"; ONLY = sys.argv[4] if len(sys.argv) > 4 else ""; os.makedirs(OUT, exist_ok=True)
DEVICES = {"portrait-390x844-miller": (390, 844, 3, "air:scope:miller"), "landscape-871x553-mac": (871, 553, 3, "air:scope")}
BAY = int(os.environ.get("MOUTH_BAY", "1"))      # which pre-op bay's patient is taken to the room (1: the standard induction the owner's stills show; 2 and 3 are other figures; 4 is the handed-over case)
REC, R = {}, []
TAPE = "__ov.periop.props.eyeTape"
# the tape as it is on the glass: where each strip's middle is drawn, and where the figure's eye landmark is drawn (CSS px)
TAPE_PX = """(() => { const P = __ov.periop, W = __ov.world, cam = W.camera, cv = W.renderer.domElement, r = cv.getBoundingClientRect(), out = []; for (const t of P.props.tapes) { const f = t.userData.fit; if (!f || !t.parent) { out.push(null); continue; } const v = t.parent.localToWorld(t.position.clone().set(...f.centre)).project(cam); out.push([Math.round(r.left + (v.x + 1) / 2 * r.width), Math.round(r.top + (1 - v.y) / 2 * r.height), v.z < 1]); } return out; })()"""
# TEST HOOK: the game's camera put where this file says before each frame of the room is drawn. pos/look are relative to the tube's teeth point (metres, room axes).
CAM = """([pos, look, fov]) => { const W = __ov.world, S = window.__capcam || (window.__capcam = {}); const K = __ov.periop.kits.find(q => q.name === 'orTube'), g = K.state().geometry, t = g.teethPoint || g.lips;
  S.pos = pos && [t[0] + pos[0], t[1] + pos[1], t[2] + pos[2]]; S.look = look && [t[0] + look[0], t[1] + look[1], t[2] + look[2]]; S.fov = fov;
  if (!S.on) { S.on = 1; const r = W.renderer, draw = r.render.bind(r); r.render = (sc, cam) => { if (S.pos && cam === W.camera && sc === W.scene) { S.keep = S.keep || { fov: cam.fov, near: cam.near }; cam.position.set(...S.pos); cam.up.set(0, 1, 0); cam.lookAt(...S.look); cam.fov = S.fov; cam.near = 0.01; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); } else if (!S.pos && S.keep && cam === W.camera) { cam.fov = S.keep.fov; cam.near = S.keep.near; cam.updateProjectionMatrix(); S.keep = null; } return draw(sc, cam); }; } return true; }"""
VIEWS = {"side": ([-0.30, 0.04, 0.02], [0, -0.01, 0.02], 22), "three-quarter-mouth": ([-0.15, 0.17, -0.16], [0, -0.01, 0.02], 22), "three-quarter-eyes": ([-0.12, 0.2, -0.24], [0, 0, -0.095], 24)}


def ok(name, cond, detail=""):
    R.append({"name": name, "ok": bool(cond), "detail": detail}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:520] if detail else ""), flush=True)
J = json.dumps


def step(s, i):
    """A press on a step of the list in the panel (the same button a student presses): as tools/or_airway_check.py Run.step."""
    pg = s.pg
    if pg.evaluate("(document.querySelector('#caseHud .body') || {dataset: {}}).dataset.tab") != "steps": pg.click('#caseHud [data-tab="steps"]'); s.wait(200)
    if not pg.query_selector(f'#caseHud [data-a="{i}"]'):
        ph = pg.evaluate("(id) => import('/world/js/cases.js').then(m => m.ACTIONS[id][1])", i); pg.click(f'#caseHud [data-ph="{ph}"]'); s.wait(180)
    pg.locator(f'#caseHud [data-a="{i}"]').scroll_into_view_if_needed(); pg.click(f'#caseHud [data-a="{i}"]'); s.wait(350)


def listed(s, phase):
    """The step ids the list shows for a phase (the case's own list: not every case has every step)."""
    pg = s.pg
    if pg.evaluate("(document.querySelector('#caseHud .body') || {dataset: {}}).dataset.tab") != "steps": pg.click('#caseHud [data-tab="steps"]'); s.wait(200)
    q = "(ph) => import('/world/js/cases.js').then(m => [...document.querySelectorAll('#caseHud [data-a]')].map(b => b.dataset.a).filter(i => (m.ACTIONS[i] || [])[1] === ph))"
    for _ in range(4):      # the list opens one phase at a time, and moves on by itself as the case does: press the phase's heading until its steps are there
        have = pg.evaluate(q, phase)
        if have: return have
        pg.click(f'#caseHud [data-ph="{phase}"]'); s.wait(350)
    return pg.evaluate(q, phase)


def tape(s): return s.ev(TAPE)
def shown(q): return bool(q) and all(q["shown"])
def hidden(q): return bool(q) and not any(q["shown"])
def on_skin(q): return bool(q) and all(f and f["onSkin"] == f["of"] for f in q["fit"])


def open_bay(s, n):
    """Test setup, as hands_drive.Session.open_case but for any bay: the throwaway account, a fresh save, then the app's own direct route to a running case."""
    pg = s.pg; pg.goto(s.base + "blank.html")
    pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const m = await import('/world/js/save.js'); localStorage.removeItem(m.key()); const st = m.load(); st.character = { name: 'Tester', person: 'scrubs', colour: 'teal' }; m.save(st); localStorage.setItem('overlord_world_mute', '1');
      for (const k of Object.keys(localStorage)) if (k.startsWith('overlord.careplan.v1.') || k === 'overlord.student.session.v1') localStorage.removeItem(k); }""", [ACC["username"], ACC["password"]])
    pg.goto(s.base + f"?go=bay{n}"); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=30000); s.wait(2000)
    pg.click('#wPlace [data-m="skip"]'); pg.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); s.wait(1500)
    pg.click(f'{H} [data-start="list"]'); s.wait(1200)


def capture(p, tag, w, h, dpr, which):
    s = Session(p, PORT, ACC, tag, w, h, dpr=dpr, mobile=True); (s.open_case() if BAY == 1 else open_bay(s, BAY)); s.wait(2000); a = Airway(s); n = [0]; wide = w > h
    def shot(name, settle=900):
        s.wait(settle); n[0] += 1; f = f"{tag}-{n[0]:02d}-{name}.png"; s.pg.screenshot(path=os.path.join(OUT, f)); q = a.tk()
        REC[f] = {"tape": tape(s), "tapeOnGlass": s.ev(TAPE_PX), "jaw": q.get("jaw"), "scope": q["scope"]["where"], "tube": {k: q["tube"].get(k) for k in ("where", "state", "depthCm", "marksAtTeethCm", "drawn")}, "done": a.sn()["done"]}
        print(f, J({k: REC[f][k] for k in ("jaw", "tube")}), flush=True); return REC[f]
    t0 = tape(s); a.induce(); have = listed(s, "induce"); pressed = []; REC[tag + " induce steps listed"] = have; print("induce steps in this case's list:", have, flush=True)
    for i in ("lash", "apnea", "reassess1"):
        if i in have: step(s, i); pressed.append(i)
    t1 = tape(s); step(s, "eyes"); pressed.append("eyes"); s.wait(400); t2 = tape(s)
    for i in ("tof", "callready"):
        if i in have: step(s, i); pressed.append(i)
    r1 = shot("eyes-taped")
    ok(f"{tag}: no tape before the `eyes` step (induction drugs given; pressed in the list: {', '.join(pressed)}), and both strips shown as soon as `eyes` is pressed in the step list; the lids are closed under them", hidden(t0) and hidden(t1) and shown(t2) and t2["on"] and t2["eyesClosed"] == 1, J({"before": t1["shown"], "after": t2["shown"], "eyesClosed": t2["eyesClosed"], "steps": r1["done"]}))
    ok(f"{tag}: each strip lies on the figure's skin at every point of its grid, placed from the figure's own eye landmarks, and both are on the glass from the head of the bed", on_skin(t2) and all(q and q[2] and 0 < q[0] < w and 0 < q[1] < h for q in r1["tapeOnGlass"]), J({"fit": t2["fit"], "px": r1["tapeOnGlass"]}))
    a.blade_in(which=which); t3 = tape(s); a.tube_in(); q9 = a.tk(); a.blade_out(); a.put_back(); r2 = shot("tube-held", 1500); th = tube_through(s) or {}; fq = probe_frame(s); ag = agreement(fq); seat = {"k": 1 if (fq["jaw"] >= 1.15) else 0}; bad = [x for x in th.get("hits", []) if x["mm"] <= 6]
    ok(f"{tag}: laryngoscopy is not refused and nothing is scored for the tape; it stays on through laryngoscopy and intubation", shown(t3) and shown(r2["tape"]) and q9["tube"]["inMouth"], J({"tube": q9["tube"]["state"], "cm": q9["tube"]["depthCm"]}))
    ok(f"{tag}: with the blade out the tube is drawn between the teeth: from 7 cm outside its teeth point to 6 mm inside, its shaft (centre line and eight lines round it at 0.9 of its radius) passes through none of the figure's skin or teeth; jaw held at {th.get('jaw')} (8 Dec 2026: the tube is drawn on the airway model's own line, no longer displaced)", bool(th) and not bad and seat.get("k", 0) > 0.98, J({"hits": th.get("hits", [])[:8], "tongue_first_mm": th.get("firstTongue_mm"), "meshes": th.get("figureMeshes")}))
    ok(f"{tag}: the mark at the teeth is still the model's depth ({r2['tube']['depthCm']} cm, {r2['tube']['state']}, state unchanged by the blade coming out; the depth follows the new entry by under 1.5 cm, the tip does not move); the drawn tip, the visible end of the mesh, the cuff and the mark at the incisors agree with the model within 2 mm (8 Dec 2026: this assertion used to ask only that the 28 mm the drawn tip stopped short be reported)", abs(r2["tube"]["marksAtTeethCm"] - r2["tube"]["depthCm"]) < 0.06 and abs(r2["tube"]["depthCm"] - q9["tube"]["depthCm"]) < 1.5 and r2["tube"]["state"] == q9["tube"]["state"] and not ag, J({"disagreements": ag, "tip_mm": fq["drawn"]["tipToModelTip_mm"]}))
    REC[tag + " through"] = th
    if wide:
        for name, v in VIEWS.items(): s.ev(CAM, list(v)); shot(name, 700)
        s.ev(CAM, [None, None, 0]); s.wait(500)
    a.finish(); a.wait_engine(); r3 = shot("circuit-on", 1500); th3 = tube_through(s) or {}
    ok(f"{tag}: cuff up, stylet out, circuit on: the engine has the tube ({a.sn()['dev']}), the tape is still on, and the shaft still passes through no skin or teeth", a.sn()["dev"] == "intubated" and shown(r3["tape"]) and not [x for x in th3.get("hits", []) if x["mm"] <= 6], J({"hits": th3.get("hits", [])[:6]}))
    step(s, "untape"); s.wait(500); r7 = shot("untaped")
    ok(f"{tag}: `untape` pressed in the step list takes both strips off; the tube is still in", hidden(r7["tape"]) and not r7["tape"]["on"] and "untape" in r7["done"] and r7["tube"]["where"] == "mouth", J({"shown": r7["tape"]["shown"], "eyesClosed": r7["tape"]["eyesClosed"]}))
    ok(f"{tag}: no page errors", not s.errs, J(s.errs[:4])); REC[tag + " errors"] = s.errs; s.b.close()


def handed_over(p, tag, w, h, dpr):
    """A case handed over asleep and intubated (bay 4: kind 'emergence'): the tape is on from the start until `untape`."""
    s = Session(p, PORT, ACC, tag, w, h, dpr=dpr, mobile=True); pg = s.pg; open_bay(s, 4)
    s.wait(1800); kind = s.ev("__ov.periop.case.kind"); t0 = tape(s); f = f"{tag}-08-handed-over-taped.png"; pg.screenshot(path=os.path.join(OUT, f)); REC[f] = {"tape": t0, "kind": kind, "tapeOnGlass": s.ev(TAPE_PX)}
    ok(f"{tag}: a case handed over asleep and intubated (kind '{kind}') has the tape on from the start, lids closed, strips on skin", kind == "emergence" and shown(t0) and t0["eyesClosed"] == 1 and on_skin(t0), J({"shown": t0["shown"], "fit": t0["fit"]}))
    step(s, "untape"); s.wait(900); t1 = tape(s); f = f"{tag}-09-handed-over-untaped.png"; pg.screenshot(path=os.path.join(OUT, f)); REC[f] = {"tape": t1}
    ok(f"{tag}: `untape` pressed in the step list takes both strips off", hidden(t1) and not t1["on"], J({"shown": t1["shown"]}))
    ok(f"{tag}: no page errors", not s.errs, J(s.errs[:4])); REC[tag + " errors"] = s.errs; s.b.close()


with sync_playwright() as p:
    for tag, (w, h, dpr, which) in DEVICES.items():
        if ONLY and ONLY not in tag: continue
        try: capture(p, tag, w, h, dpr, which)
        except Exception as e:
            import traceback; ok(f"{tag}: the run completed", False, repr(e)[:300] + " @ " + traceback.format_exc().strip().splitlines()[-3][:160])
    if not ONLY or ONLY in "handed-over":
        try: handed_over(p, "landscape-871x553", 871, 553, 3)
        except Exception as e:
            import traceback; ok("handed-over: the run completed", False, repr(e)[:300] + " @ " + traceback.format_exc().strip().splitlines()[-3][:160])
json.dump({"pictures": REC, "checks": R}, open(os.path.join(OUT, "mouth-tape.json"), "w"), indent=1)
good = sum(1 for r in R if r["ok"]); print(f"mouth_tape_capture: {good} of {len(R)} pass (EMULATED phone)"); sys.exit(0 if good == len(R) else 1)
