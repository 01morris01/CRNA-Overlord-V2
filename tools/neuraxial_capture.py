"""neuraxial_capture.py: 3840x2160 stills and MP4 clips of the three things the owner reviews: the sitting pose, the needle
interaction and the sensory examination, from the running game.
     uv run --with playwright==1.65.2 python3 tools/neuraxial_capture.py OUT_DIR tools/test-account.example.json [PORT]
   Needs ffmpeg and a server (python3 tools/dev_server.py 8241). The page is 1920x1080 at a device pixel ratio of 2, so every
   frame is 3840x2160. A clip is a run of such frames taken while the panel's own buttons and the body's markers are used,
   joined at 6 frames a second: it shows the steps, not the frame rate. The case is started with a chosen seed (typical block)."""
import sys, json, os, subprocess, shutil
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8241"; B = f"http://127.0.0.1:{PORT}/world/"; os.makedirs(OUT, exist_ok=True)
WORLD = "window.__ov && __ov.world && __ov.places && __ov.neuraxial && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
P = "#wPlace"; K = "__ov.neuraxial.case"
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=2, service_workers="block").new_page()
    pg.goto(B + "blank.html"); pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'coat', colour: 'asmade' }; Object.assign(st.game.prefs ||= {}, { mouseLook: false, quality: 'high' }); s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC["username"], ACC["password"]])
    pg.goto(B + "?go=procedure"); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_timeout(3000)
    seed = pg.evaluate("(async () => { const m = await import('/world/js/neuraxial_case.js'); for (let s = 1; s < 400; s++) if (m.variantFor('spinal', s) === 'typical') return s; })()")
    clip = {"name": None, "n": 0}
    def frames(k=1, wait=120):
        for _ in range(k):
            if clip["name"]: pg.screenshot(path=f"{OUT}/_{clip['name']}/{clip['n']:04d}.jpg", type="jpeg", quality=88); clip["n"] += 1
            pg.wait_for_timeout(wait)
    def start(name): clip.update(name=name, n=0); shutil.rmtree(f"{OUT}/_{name}", ignore_errors=True); os.makedirs(f"{OUT}/_{name}")
    def end():
        name = clip["name"]; clip["name"] = None
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "6", "-i", f"{OUT}/_{name}/%04d.jpg", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-vf", "scale=3840:2160", f"{OUT}/{name}.mp4"], check=True); shutil.rmtree(f"{OUT}/_{name}")
    def still(name): pg.wait_for_timeout(900); pg.screenshot(path=f"{OUT}/{name}.png")
    def a(action, arg=None, k=3): pg.locator(f'{P} [data-a="{action}"]' + (f'[data-arg="{arg}"]' if arg is not None else '')).first.click(); frames(k)
    def mark(mid, k=3): pg.locator(f'#nxMarks [data-mark="{mid}"]').click(); frames(k)
    pg.evaluate(f"__ov.neuraxial.testSeed({seed})"); pg.locator(f'{P} [data-a="start"][data-arg="spinal"]').click(); pg.wait_for_function(f"{K} && __ov.neuraxial.body()", timeout=60000); pg.wait_for_timeout(2500)
    # ---- 1. the sitting pose
    start("sitting-pose"); frames(4); a("monitors"); a("begin"); a("position", "sitting", 8); still("sitting-pose-back-4k")
    for v in ["whole", "back"]:
        pg.evaluate(f"(v) => {{ const b = __ov.neuraxial.body(), V = b.views()[v]; __ov.world.view(V.eye, V.look, V.fov, 0.6); }}", v); frames(8)
        if v == "whole": still("sitting-pose-room-4k")
    # a view from the front and the side, to show the whole pose (the panel never uses these)
    for name, off in [("front", [2.0, 1.45, 0.7]), ("side", [0.2, 1.3, 2.3])]:
        pg.evaluate("(off) => { const st = __ov.world.stations.find(s => s.key === 'procedure'); __ov.world.view([st.table[0] + off[0], off[1], st.table[1] + off[2]], [st.table[0], 1.15, st.table[1]], 46, 0.6); }", off); frames(8); still(f"sitting-pose-{name}-4k")
    pg.evaluate("(() => { const b = __ov.neuraxial.body(), V = b.views().back; __ov.world.view(V.eye, V.look, V.fov, 0.6); })()"); frames(6)
    mark("crestL", 5); still("landmarks-crest-line-4k"); mark("space:L3-4", 5); end()
    # ---- 2. the needle
    for sid in ["hat", "gloves", "prep", "drape", "tray"]: a("sterile", sid, 0)
    start("needle-interaction"); a("local", "3", 8); still("needle-at-skin-4k")
    while pg.evaluate(f"{K}.S.depth") < 7:
        a("advance", None, 5)
        if pg.locator("#nxQuiz").count():
            if pg.evaluate(f"{K}.S.depth") == 2: still("needle-checkpoint-4k"); a("nameLayer", "Skin", 5)
            a("nameLayer", pg.evaluate(f"(async () => (await import('/world/data/neuraxial.js')).LAYERS[{K}.S.depth][0])()"), 5)
    still("needle-subarachnoid-4k"); a("checkCsf", None, 6); a("inject", "12", 6); end()
    # ---- 3. the sensory examination
    a("lie", "supine", 0); a("wait", "5", 0); a("wait", "5", 0); start("sensory-examination"); frames(6); still("sensory-whole-body-4k")
    pg.locator(f'{P} [data-view="examTrunk"]').click(); frames(8)
    order = ["T12", "T11", "T10", "T9", "T8", "T7", "T6", "T5", "T4"]
    for seg in order:
        for sd in ("L", "R"):
            if pg.locator(f'#nxMarks [data-mark="pt:{seg}:{sd}"]').is_visible(): mark(f"pt:{seg}:{sd}", 2)
    still("sensory-trunk-4k"); pg.locator(f'{P} [data-view="examLegs"]').click(); frames(8)
    for seg in ["L2", "L3"]:
        for sd in ("L", "R"):
            if pg.locator(f'#nxMarks [data-mark="pt:{seg}:{sd}"]').is_visible(): mark(f"pt:{seg}:{sd}", 2)
    still("sensory-legs-4k"); pg.locator(f'{P} [data-view="exam"]').click(); frames(6); a("lie", "head_down", 14); still("tilt-head-down-4k"); a("lie", "head_up", 14); still("tilt-head-up-4k"); a("lie", "supine", 8); end()
    # ---- 4. the rising-block case: it opens head-down (the tilt is the case's, not chosen here); the learner levels and then raises the head
    pg.evaluate("__ov.neuraxial.end()"); pg.evaluate("__ov.places.close(); __ov.world.open('procedure')"); pg.wait_for_timeout(900)
    pg.evaluate("__ov.neuraxial.testSeed(5)"); pg.locator(f'{P} [data-a="start"][data-arg="rising"]').click(); pg.wait_for_function(f"{K} && {K}.kind === 'rising' && __ov.neuraxial.body()", timeout=60000); pg.wait_for_timeout(2500)
    start("rising-block-tilt"); frames(10); still("rising-head-down-4k"); a("wait", "1", 6); a("lie", "supine", 14); still("rising-level-4k"); a("lie", "head_up", 14); still("rising-head-up-4k"); end()
    # ---- 5. the labor epidural: sitting on the bed edge, loss of resistance, the catheter threaded by its marks, the needle out
    pg.evaluate("__ov.neuraxial.end()"); pg.evaluate("__ov.places.close(); __ov.world.open('labor')"); pg.wait_for_timeout(1500)
    eseed = pg.evaluate("(async () => { const m = await import('/world/js/neuraxial_case.js'); for (let s = 1; s < 400; s++) if (m.variantFor('labor', s) === 'epidural') return s; })()")
    pg.evaluate(f"__ov.neuraxial.testSeed({eseed})"); pg.locator(f'{P} [data-a="start"][data-arg="labor"]').click(); pg.wait_for_function(f"{K} && {K}.kind === 'labor' && __ov.neuraxial.body()", timeout=60000); pg.wait_for_timeout(2500)
    a("monitors", None, 0); a("begin", None, 0); start("epidural-catheter"); a("position", "sitting", 10); still("epidural-sitting-4k"); mark("crestL", 4); mark("space:L3-4", 5)
    for sid in ["hat", "gloves", "prep", "drape", "tray"]: a("sterile", sid, 0)
    a("local", "3", 6)
    while pg.evaluate(f"{K}.S.depth") < 5:
        a("advance", None, 5)
        if pg.locator("#nxQuiz").count(): a("nameLayer", pg.evaluate(f"(async () => (await import('/world/data/neuraxial.js')).LAYERS[{K}.S.depth][0])()"), 5)
    still("epidural-needle-4k"); a("lossOfResistance", None, 6); still("epidural-lor-4k")
    for cm in ["5", "5"]: a("thread", cm, 6)
    still("epidural-catheter-threaded-4k"); a("needleOut", None, 8); still("epidural-catheter-fixed-4k"); a("aspirate", None, 6); end()
    b.close()
print("wrote", sorted(f for f in os.listdir(OUT) if f.endswith((".png", ".mp4"))))
