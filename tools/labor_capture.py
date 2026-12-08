"""labor_capture.py: stills of the labor patient from the running game, for the owner's review of the body, the gown and
whether she is the same person at every step.
     uv run --with playwright==1.65.2 python3 tools/labor_capture.py OUT_DIR ACCOUNT.json PORT [PREFIX]
   Needs a server (the checkout or a pilot export). 1920x1080, device pixel ratio 1, PNG.
What is taken: the labor room before a case (the door panel and the figure on the bed), the brief (lying, gown tied), sitting
for the needle (the panel's own back view, then from the learner's side, her other side, the front and a three-quarter view
with the panel hidden), lying on the side (a second case), and lying back afterwards. The views with the panel hidden are test views: the
game never shows them. The case is started with a chosen seed (epidural variant). Also written: PREFIXidentity.json, what the
panel and the room said about who she is at each step, and which figure file was on the bed."""
import sys, json, os
from playwright.sync_api import sync_playwright
from auth_setup import ensure_account
OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3]; PRE = sys.argv[4] if len(sys.argv) > 4 else ""; B = f"http://127.0.0.1:{PORT}/world/"; os.makedirs(OUT, exist_ok=True)
WORLD = "window.__ov && __ov.world && __ov.places && __ov.neuraxial && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
P = "#wPlace"; K = "__ov.neuraxial.case"
WHO = """(() => { const nx = __ov.neuraxial, E = document.getElementById('wPlace'), b = nx.body() || (nx.bodies && nx.bodies.labor && nx.bodies.labor.tilt.visible ? nx.bodies.labor : null), f = nx.figure && nx.figure.labor;      /* at the door no case is open: the room's own posed body, if it is the one on the bed */ const files = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /people\\/.*\\.glb/.test(n)).map((n) => n.replace(/^.*\\/assets\\//, ''));
  return { panelHead: E && !E.hidden ? (E.querySelector('small') || {}).innerText : null, standInLines: E ? [...E.querySelectorAll('.nx-standin-labor, .nx-standin-tag, .nx-standin, .nx-figure-note')].map((x) => x.innerText) : [], doorFigure: f ? f.file : null, posedBody: b ? (b.file || 'people/hero/p25_lod1.glb') : null, pose: b ? b.pose : null, gown: b ? b.gownFit : null, chart: nx.case ? { name: nx.case.patient.name, age: nx.case.patient.age, profile: nx.case.patient.profile } : null, figureFilesLoaded: [...new Set(files)] }; })()"""
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1, service_workers="block").new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type in ("error", "warning") and "404" not in m.text else None)
    ensure_account(B.split("/world/")[0], ACC)      # test setup over HTTP (tools/auth_setup.py)
    pg.goto(B + "blank.html"); pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'coat', colour: 'asmade' }; Object.assign(st.game.prefs ||= {}, { mouseLook: false, quality: 'high' }); s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC["username"], ACC["password"]])
    pg.goto(B + "?go=labor"); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_timeout(4000); who = {}
    def still(name, hide=False):
        if hide: pg.evaluate("document.getElementById('wPlace').style.visibility = 'hidden'; const m = document.getElementById('nxMarks'); if (m) m.style.visibility = 'hidden'")
        pg.wait_for_timeout(1100); pg.screenshot(path=f"{OUT}/{PRE}{name}.png")
        if hide: pg.evaluate("document.getElementById('wPlace').style.visibility = ''; const m = document.getElementById('nxMarks'); if (m) m.style.visibility = ''")
    def a(action, arg=None): pg.locator(f'{P} [data-a="{action}"]' + (f'[data-arg="{arg}"]' if arg is not None else '')).first.click(); pg.wait_for_timeout(350)
    def view(off, look, fov=40):
        pg.evaluate("([off, look, fov]) => { const st = __ov.world.stations.find(s => s.key === 'labor'); __ov.world.view([st.table[0] + off[0], off[1], st.table[1] + off[2]], [st.table[0] + look[0], look[1], st.table[1] + look[2]], fov, 0); }", [off, look, fov]); pg.wait_for_timeout(500)
    who["door"] = pg.evaluate(WHO); still("01-door")
    view([-1.7, 1.85, 0.75], [0, 0.85, -0.25], 42); still("02-door-figure", True); view([0.1, 2.75, -0.2], [0, 0.7, -0.3], 46); still("03-door-figure-above", True)
    view([-0.75, 1.6, -0.5], [0, 1.08, -1.1], 30); still("04-door-face", True)
    seed = pg.evaluate("(async () => { const m = await import('/world/js/neuraxial_case.js'); for (let s = 1; s < 400; s++) if (m.variantFor('labor', s) === 'epidural') return s; })()")
    pg.evaluate(f"__ov.neuraxial.testSeed({seed})"); pg.locator(f'{P} [data-a="start"][data-arg="labor"]').click(); pg.wait_for_function(f"{K} && {K}.kind === 'labor' && __ov.neuraxial.body()", timeout=90000); pg.wait_for_timeout(3000)
    who["brief"] = pg.evaluate(WHO); still("05-brief")
    view([-1.7, 1.85, 0.75], [0, 0.85, -0.25], 42); still("06-brief-figure", True); view([0.1, 2.75, -0.2], [0, 0.7, -0.3], 46); still("07-brief-figure-above", True); view([-0.75, 1.6, -0.5], [0, 1.08, -1.1], 30); still("08-brief-face", True)
    view([2.6, 1.0, -0.2], [0, 0.9, -0.25], 44); still("09-brief-side-low", True)
    a("monitors"); a("begin"); a("position", "sitting"); pg.wait_for_timeout(2500); who["sitting"] = pg.evaluate(WHO); still("10-sitting-panel-back")
    for name, off, look, fov in [("11-sitting-back", [-1.9, 1.3, 0.0], [0, 1.1, 0], 40), ("12-sitting-side-a", [0.15, 1.25, 2.1], [0.15, 1.1, 0], 40), ("13-sitting-side-b", [0.15, 1.25, -2.1], [0.15, 1.1, 0], 40),
                                 ("14-sitting-front", [2.2, 1.3, 0.0], [0, 1.1, 0], 40), ("15-sitting-threequarter", [1.6, 1.5, 1.5], [0.1, 1.1, 0], 40), ("16-sitting-arms-close", [1.1, 1.35, 0.75], [0.25, 1.05, 0], 36), ("17-sitting-back-close", [-1.0, 1.2, 0.25], [0, 1.1, 0], 36)]:
        view(off, look, fov); still(name, True)
    # a second case, positioned on the side through the panel's own button; then lying back as after the block (the body's own call:
    # the case's later steps are not needed for a picture of the pose)
    pg.evaluate("__ov.neuraxial.end()"); pg.evaluate("__ov.places.close(); __ov.world.open('labor')"); pg.wait_for_timeout(1500)
    pg.evaluate(f"__ov.neuraxial.testSeed({seed})"); pg.locator(f'{P} [data-a="start"][data-arg="labor"]').click(); pg.wait_for_function(f"{K} && {K}.kind === 'labor' && __ov.neuraxial.body()", timeout=90000); pg.wait_for_timeout(2000)
    a("monitors"); a("begin"); a("position", "lateral"); pg.wait_for_timeout(2500); who["lateral"] = pg.evaluate(WHO)
    view([-1.7, 1.5, 0.0], [0, 0.85, 0], 40); still("18-lateral-back", True); view([1.7, 1.5, 0.0], [0, 0.85, 0], 40); still("19-lateral-front", True); view([0.25, 2.7, 0.05], [0, 0.7, 0], 46); still("19b-lateral-above", True)
    pg.evaluate("(async () => { const b = __ov.neuraxial.body(); b.set('supine'); await b.setGown('tied'); })()"); pg.wait_for_timeout(1500); who["supine"] = pg.evaluate(WHO)
    view([-1.7, 1.85, 0.75], [0, 0.85, -0.25], 42); still("20-after-lying", True); view([2.6, 1.0, -0.2], [0, 0.9, -0.25], 44); still("21-after-lying-side-low", True); view([0.1, 2.75, -0.2], [0, 0.7, -0.3], 46); still("22-after-lying-above", True)
    who["errors"] = errs; json.dump(who, open(f"{OUT}/{PRE}identity.json", "w"), indent=1); b.close()
print(json.dumps(who, indent=1)[:6000])
