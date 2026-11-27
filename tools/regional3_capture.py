"""regional3_capture.py: matched 3840x2160 stills of the labor-room patient for the owner's review of the arms and the gown.
     uv run --with playwright==1.65.2 python3 tools/regional3_capture.py OUT_DIR tools/test-account.example.json PORT [ROOM]
   ROOM is labor (default) or procedure. Every still is taken from a fixed camera given relative to the room's stretcher or bed
   (the same numbers on every branch), with the case panel hidden and the camera inset cleared, so a before and an after
   taken by this script on two commits are at the same camera, frame and pose. A build without setGown (081e3bb) has no ties: its
   "tied" stills are its own gown with the hip sheet off, its "open" stills with the sheet on. Poses are set through the body's own API
   (set, setWrap, and setGown where the branch has it); the case is started only so the body is loaded in the room."""
import sys, json, os
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3]; ROOM = sys.argv[4] if len(sys.argv) > 4 else "labor"
B = f"http://127.0.0.1:{PORT}/world/"; os.makedirs(OUT, exist_ok=True)
WORLD = "window.__ov && __ov.world && __ov.places && __ov.neuraxial && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
KIND = "labor" if ROOM == "labor" else "spinal"
# camera offsets from the stretcher/bed centre (x, y, z) and the point looked at (dx, y, dz): the learner stands on the -x side
VIEWS = {
    "supine-front": ([-1.55, 1.85, 0.55], [0.0, 0.85, 0.0], 46),
    "sitting-front": ([1.9, 1.35, 0.25], [0.0, 1.05, 0.0], 40),
    "sitting-back": ([-1.6, 1.35, 0.15], [0.0, 1.05, 0.0], 40),
    "sitting-side": ([0.05, 1.3, 2.1], [0.0, 1.0, 0.0], 40),
    "sitting-back-close": ([-0.95, 1.2, 0.05], [0.0, 1.05, 0.0], 36),
    "sitting-arms": ([1.2, 1.1, 0.9], [0.0, 0.95, 0.0], 38),
    "lateral-back": ([-1.6, 1.45, 0.1], [0.0, 0.9, 0.0], 44),
    "lateral-front": ([1.6, 1.45, 0.1], [0.0, 0.9, 0.0], 44),
}
SIT = ["sitting-front", "sitting-back", "sitting-side", "sitting-back-close", "sitting-arms"]
SHOTS = [("supine", "tied", ["supine-front"]), ("sitting", "tied", SIT), ("sitting", "open", SIT),
         ("lateral", "tied", ["lateral-back", "lateral-front"]), ("lateral", "open", ["lateral-back", "lateral-front"])]
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=2, service_workers="block").new_page()
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(B + "blank.html"); pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'coat', colour: 'asmade' }; Object.assign(st.game.prefs ||= {}, { mouseLook: false, quality: 'high' }); s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC["username"], ACC["password"]])
    pg.goto(B + f"?go={ROOM}"); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_timeout(3000)
    pg.locator(f'#wPlace [data-a="start"][data-arg="{KIND}"]').first.click(); pg.wait_for_function("__ov.neuraxial.case && __ov.neuraxial.body()", timeout=90000); pg.wait_for_timeout(2500)
    pg.add_style_tag(content="#wPlace, #nxMarks, .hud, #hud { visibility: hidden !important; }")
    hasGown = pg.evaluate("typeof __ov.neuraxial.body().setGown === 'function'")
    for pose, gown, views in SHOTS:
        pg.evaluate("""async ([pose, gown, room]) => { const b = __ov.neuraxial.body(); b.resetNeedle(); b.setCrestLine(false); b.set(pose, -1); if (b.setGown) await b.setGown(gown); else b.setWrap(gown === 'open'); }""", [pose, gown, ROOM])
        for v in views:
            eye, at, fov = VIEWS[v]
            pg.evaluate("""([room, eye, at, fov]) => { const st = __ov.world.stations.find(s => s.key === room); __ov.world.inset(0, 0, 0, 0);
              __ov.world.view([st.table[0] + eye[0], eye[1], st.table[1] + eye[2]], [st.table[0] + at[0], at[1], st.table[1] + at[2]], fov, 0); }""", [ROOM, eye, at, fov])
            pg.wait_for_timeout(1400); pg.screenshot(path=f"{OUT}/{ROOM}-{pose}-{gown}-{v}-4k.png")
    # the stretcher: head-down 12 degrees (care of a high block), and the rail beside the legs while sitting
    pg.evaluate("""([room]) => { const b = __ov.neuraxial.body(), st = __ov.world.stations.find((s) => s.key === room); let piece = null, d = 9;
      __ov.world.scene.traverse((o) => { if (/^eq_stretcher/.test(o.name) && !/^eq_stretcher/.test(o.parent.name)) { const q = Math.hypot(o.position.x - st.table[0], o.position.z - st.table[1]); if (q < d) { d = q; piece = o; } } });
      window.__piece = piece; b.resetNeedle(); b.set('supine', -1); if (b.setGown) b.setGown('tied'); else b.setWrap(false); b.setTilt(12, piece); }""", [ROOM])
    for v, eye, at, fov in [("tilt-side", [-1.9, 1.0, 0.15], [0.0, 0.55, -0.2], 50), ("tilt-base", [-1.4, 0.55, 0.9], [0.0, 0.35, 0.0], 50)]:
        pg.evaluate("""([room, eye, at, fov]) => { const st = __ov.world.stations.find(s => s.key === room); __ov.world.inset(0, 0, 0, 0); __ov.world.view([st.table[0] + eye[0], eye[1], st.table[1] + eye[2]], [st.table[0] + at[0], at[1], st.table[1] + at[2]], fov, 0); }""", [ROOM, eye, at, fov])
        pg.wait_for_timeout(1400); pg.screenshot(path=f"{OUT}/{ROOM}-supine-headdown12-{v}-4k.png")
    pg.evaluate("""() => { const b = __ov.neuraxial.body(); b.setTilt(0, window.__piece); b.set('sitting', -1); if (b.setGown) b.setGown('open'); else b.setWrap(true); if (b.setRail) b.setRail(window.__piece, true); }""")
    for v, eye, at, fov in [("rail-legs", [1.5, 0.95, 0.9], [0.0, 0.75, 0.0], 44)]:
        pg.evaluate("""([room, eye, at, fov]) => { const st = __ov.world.stations.find(s => s.key === room); __ov.world.inset(0, 0, 0, 0); __ov.world.view([st.table[0] + eye[0], eye[1], st.table[1] + eye[2]], [st.table[0] + at[0], at[1], st.table[1] + at[2]], fov, 0); }""", [ROOM, eye, at, fov])
        pg.wait_for_timeout(1600); pg.screenshot(path=f"{OUT}/{ROOM}-sitting-{v}-4k.png")
    print(json.dumps({"hasGown": hasGown, "errors": errs}))
    b.close()
