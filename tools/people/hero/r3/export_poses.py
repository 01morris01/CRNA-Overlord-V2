"""r3/export_poses.py: runs r3/export_poses.js in the game page and writes the posed body to JSON for the Blender gown script.
     uv run --with playwright==1.65.2 python3 tools/people/hero/r3/export_poses.py PORT OUT.json"""
import sys, json, os
from playwright.sync_api import sync_playwright
PORT, OUT = sys.argv[1], sys.argv[2]; HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
ACC = json.load(open(os.path.join(ROOT, 'tools', 'test-account.example.json')))
WORLD = "window.__ov && __ov.world && __ov.places && __ov.neuraxial && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": 1280, "height": 720}, service_workers="block").new_page()
    pg.goto(f"http://127.0.0.1:{PORT}/world/blank.html"); pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'coat', colour: 'asmade' }; s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC["username"], ACC["password"]])
    pg.goto(f"http://127.0.0.1:{PORT}/world/?go=labor"); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_timeout(2000)
    pg.locator('#wPlace [data-a="start"][data-arg="labor"]').first.click(); pg.wait_for_function("__ov.neuraxial.case && __ov.neuraxial.body()", timeout=90000); pg.wait_for_timeout(1000)
    res = pg.evaluate("async () => {" + open(os.path.join(HERE, 'export_poses.js')).read() + "}")
    json.dump(res, open(OUT, 'w')); print({k: len(v['frames']) for k, v in res['poses'].items()}, [m['name'] + ':' + str(m['count']) for m in res['meshes']])
    b.close()
