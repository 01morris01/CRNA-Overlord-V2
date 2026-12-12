"""xr_launch_check.py: the headset's front door (world/js/xr.js launch()), EMULATED (IWER 2.9.2).

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 python tools/xr_launch_check.py OUT ACCOUNT.json PORT

NOT A DEVICE. What is shown: where the browser offers an immersive session the page is covered by one screen with one large button; a real
click on it (the user gesture) starts a closed (VR) session with the room drawn and hands asked for; with no case running bay 1's
patient is taken to the operating room (the bay panel's own 'Go without a plan, as practice'); moving the head 0.8 m moves the eyes 0.8 m in the room (walking is 1:1); leaving brings the screen back; `?flat`
keeps the flat page. Test setup, said as such: the throwaway account and a saved character are made over the page's own modules first
(sign-in and the first choice of character are flat pages), and `?xrapp` is in the address because a driven browser does not get the
screen without it (the other emulated checks set the flat page up before they enter)."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session, WORLD
from auth_setup import ensure_account

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8304"; os.makedirs(OUT, exist_ok=True); R = []
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js")
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); d.primaryInputMode = 'hand'; window.__iwer = d; window.__ovXrFree = true; })();"
def ok(name, cond, detail=""): R.append(bool(cond)); print(("ok   " if cond else "FAIL ") + name + (("  " + str(detail)) if detail else ""), flush=True)
COVER = "(() => { const L = document.getElementById('xrLaunch'); if (!L) return null; const r = L.getBoundingClientRect(), b = L.querySelector('[data-go=vr]'), q = b ? b.getBoundingClientRect() : null, top = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return { w: r.width, h: r.height, vw: innerWidth, vh: innerHeight, onTop: !!(top && L.contains(top)), btn: q ? [Math.round(q.width), Math.round(q.height)] : null, text: b ? b.firstChild.textContent.trim() : null }; })()"

with sync_playwright() as p:
    s = Session(p, PORT, ACC, "launch", 1280, 720, scale=2); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL); pg = s.pg
    ensure_account(s.base.split("/world/")[0], ACC); pg.goto(s.base + "blank.html")
    pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const m = await import('/world/js/save.js'); localStorage.removeItem(m.key()); const st = m.load(); st.character = { name: 'Tester', person: 'scrubs', colour: 'teal' }; m.save(st); localStorage.setItem('overlord_world_mute', '1'); localStorage.removeItem('overlord.xr.prefs.v1'); }""", [ACC["username"], ACC["password"]])
    pg.goto(s.base + "?xrapp=1"); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_function("window.__ovxr && __ovxr.support.checked", timeout=20000); s.wait(800)
    c = s.ev(COVER); pg.screenshot(path=os.path.join(OUT, "01-launch-screen.png"))
    ok("1: the page is covered by the launch screen, on top at the middle of the page", c and c["onTop"] and c["w"] >= c["vw"] and c["h"] >= c["vh"], json.dumps(c))
    ok("1: one large button says 'Enter the operating room' (at least 96 px tall)", c and c["text"] == "Enter the operating room" and c["btn"][1] >= 96, json.dumps(c and c["btn"]))
    pg.click('#xrLaunch [data-go="vr"]')      # a real click: the gesture the browser needs
    pg.wait_for_function("__ovxr.presenting && __ovxr.state().placed && __ovxr.state().frames > 5", timeout=30000); s.wait(1500); e = s.ev("__ovxr.state()")
    ok("2: one click started a closed (VR) session, placed, with the room drawn", e["presenting"] and e["mode"] == "immersive-vr" and e["see"] == "opaque" and not e["roomHidden"], json.dumps({k: e[k] for k in ("mode", "see", "roomHidden", "refType")}))
    ok("2: hands and the floor were granted (emulated)", e["granted"].get("hand-tracking") and e["granted"].get("local-floor"), json.dumps(e["granted"]))
    ok("2: the launch screen is gone while the session runs", s.ev("!document.getElementById('xrLaunch')"))
    pg.wait_for_function("!!__ov.periop.case && !document.getElementById('wipe').className && __ovxr.state().inCase", timeout=60000); s.wait(3500); e = s.ev("__ovxr.state()"); pg.screenshot(path=os.path.join(OUT, "02-in-the-operating-room.png"))
    ok("3: with no case running, bay 1's patient was taken to the operating room by itself: in a case, still presenting, and (since 11 Dec 2026) the case's clock already running with the step list on the room's panel", e["presenting"] and e["inCase"] and "start:list" not in e["panel"]["rows"] and any(q.startswith("step:") for q in e["panel"]["rows"]), json.dumps({"rows": e["panel"]["rows"][:24], "place": e["place"]}))
    ok("3: both hands are tracked as hands", sorted(q["handedness"] for q in e["sources"] if q["kind"] == "hand") == ["left", "right"], json.dumps([(q["handedness"], q["kind"]) for q in e["sources"]]))
    a = e["eyes"]; s.ev("(() => { __iwer.position.x += 0.8; })()"); s.wait(700); b = s.ev("__ovxr.state().eyes"); d = ((b[0] - a[0]) ** 2 + (b[2] - a[2]) ** 2) ** 0.5
    ok("4: a 0.8 m step of the head is a 0.8 m step in the room (within 2 cm)", abs(d - 0.8) < 0.02, f"{d:.3f} m")
    s.ev("__ovxr.leave()"); pg.wait_for_function("!__ovxr.presenting && !!document.getElementById('xrLaunch')", timeout=15000)
    ok("5: leaving the session brings the launch screen back", True)
    pg.click('#xrLaunch [data-flat]'); s.wait(300); ok("5: 'Use the flat page' removes it", s.ev("!document.getElementById('xrLaunch')"))
    pg.goto(s.base + "?xrapp=1&flat=1"); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_function("window.__ovxr && __ovxr.support.checked", timeout=20000); s.wait(800)
    ok("6: ?flat keeps the flat page (no launch screen), and Enter XR is still offered in the menu's module", s.ev("!document.getElementById('xrLaunch') && (__ovxr.support.vr || __ovxr.support.ar)"))
    m = pg.evaluate("fetch('app.webmanifest').then((r) => r.ok ? r.json() : null).catch(() => null)")
    ok("7: the app manifest is served and asks for a full-screen window", m and m.get("display") == "fullscreen", json.dumps(m and {k: m[k] for k in ("display", "start_url")}))
    s.b.close()
print(f"\n{sum(R)}/{len(R)} passed"); sys.exit(0 if all(R) else 1)
