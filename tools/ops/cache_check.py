"""cache_check.py: does a browser that visited an older build keep serving files the pilot export leaves out?

    uv run --with playwright==1.65.2 python3 tools/ops/cache_check.py OUT_DIR [PORT]      (PORT default 8252)

One browser profile kept on disk, one origin (http://127.0.0.1:PORT), three servers in turn, all started here:
  1. the WHOLE CHECKOUT. The classic app (index.html) registers /sw.js, which precaches its shell. The profile now holds a
     service worker and a cache for this origin, as a student's browser would after the earlier whole-checkout staging build.
  2. the PILOT EXPORT with the cache-clearing worker switched off (OVERLORD_EXPORT_SW=off): the export as it was before
     2026-11-24. The same profile visits again. Expected and shown: the old worker is still in charge and still answers
     for files that are not in the export.
  3. the PILOT EXPORT as it is now. The same profile visits again. The old worker must be replaced, every cache deleted,
     no registration left, and the same files must answer 404 from the server. The saved session must still be there.
Exit code 0 when step 2 reproduces the problem and step 3 removes it."""
import sys, os, json, time, subprocess, tempfile, shutil, urllib.request
from playwright.sync_api import sync_playwright

OUT = sys.argv[1]; PORT = sys.argv[2] if len(sys.argv) > 2 else "8252"; os.makedirs(OUT, exist_ok=True)
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
B = f"http://127.0.0.1:{PORT}"; results = []
def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": str(detail)}); print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
work = os.path.realpath(tempfile.mkdtemp(prefix="overlord-cache-check-")); export = os.path.join(work, "site"); profile = os.path.join(work, "profile")
subprocess.run(["node", "tools/pilot_export.mjs", export], cwd=ROOT, check=True, capture_output=True)
def server(root, extra=None):
    env = {**os.environ, "OVERLORD_PORT": PORT, "OVERLORD_HTTPS_PORT": "0", "OVERLORD_DATA": os.path.join(work, "data"), "OVERLORD_ROOT": root, "OVERLORD_TLS_CERT": "", "OVERLORD_TLS_KEY": "", **(extra or {})}
    for k in ("OVERLORD_CONTENT_SET", "OVERLORD_INSTANCE", "OVERLORD_PROTECTED"): env.pop(k, None)
    p = subprocess.Popen(["node", os.path.join(ROOT, "server", "overlord-server.mjs")], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(50):
        try: return p, json.loads(urllib.request.urlopen(B + "/api/sync/health", timeout=2).read())
        except Exception: time.sleep(0.2)
    p.kill(); raise SystemExit("the server did not start")
def stop(p):
    p.terminate()
    try: p.wait(timeout=10)
    except Exception: p.kill()
STATE = """async (paths) => { const regs = await navigator.serviceWorker.getRegistrations(), keys = await caches.keys(); let entries = [];
  for (const k of keys) { const c = await caches.open(k); entries = entries.concat((await c.keys()).map((r) => new URL(r.url).pathname)); }
  const got = {}; for (const p of paths) { try { const r = await fetch(p, { cache: 'default' }); got[p] = r.status; await r.arrayBuffer(); } catch (e) { got[p] = 'error'; } }
  return { registrations: regs.length, controller: !!navigator.serviceWorker.controller, caches: keys, cached: entries.length, entries, got, session: !!localStorage.getItem('hemodynamic_overlord_session'), marker: localStorage.getItem('cache_check_marker') }; }"""
# files the classic worker precaches that the export leaves out
OLD = ["/index.html", "/app.js", "/legacy/legacy.js", "/core/nodeConfig.js", "/ui/regionalBlocks.data.js", "/core/questionEngine.js"]
try:
    with sync_playwright() as pw:
        # ---- 1. the whole checkout
        srv, h = server(ROOT)
        ctx = pw.chromium.launch_persistent_context(profile, headless=True); pg = ctx.new_page()
        pg.goto(B + "/index.html"); pg.wait_for_function("navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => true)", timeout=60000)
        pg.wait_for_function("caches.keys().then(async (k) => k.length > 0 && (await (await caches.open(k[0])).keys()).length > 20)", timeout=120000)
        pg.evaluate("localStorage.setItem('cache_check_marker', 'kept'); localStorage.setItem('hemodynamic_overlord_session', JSON.stringify({ userId: 'cache-check', displayName: 'cache-check' }))")
        pg.reload(); pg.wait_for_timeout(1500)
        s1 = pg.evaluate(STATE, OLD); in_cache = [p for p in OLD if p in s1["entries"]]
        check("1. whole checkout: the classic app registered its worker and filled a cache", s1["registrations"] == 1 and s1["cached"] > 20, f"content {h['content']['set']}; cache {s1['caches']}, {s1['cached']} entries; of the files the export leaves out, cached: {in_cache}")
        ctx.close(); stop(srv)
        # ---- 2. the export without the cache-clearing worker (as it was)
        srv, h = server(export, {"OVERLORD_EXPORT_SW": "off"})
        direct = {p: urllib.request.urlopen(urllib.request.Request(B + p), timeout=5).status if False else None for p in OLD}
        def code(p):
            try: return urllib.request.urlopen(B + p, timeout=5).status
            except urllib.error.HTTPError as e: return e.code
        direct = {p: code(p) for p in OLD}
        ctx = pw.chromium.launch_persistent_context(profile, headless=True); pg = ctx.new_page()
        pg.goto(B + "/student.html"); pg.wait_for_timeout(4000)      # a page that does not carry the sign-in card's own cleanup (world/js/gate.js)
        s2 = pg.evaluate(STATE, OLD); still = [p for p in OLD if s2["got"].get(p) == 200]
        check("2. export, worker fix off: the server itself refuses the excluded files", h["content"]["set"] == "pilot-export" and all(v == 404 for v in direct.values()), f"asked without a browser: {direct}")
        check("2. REPRODUCED: the same browser still gets them, from the old worker's cache", s2["registrations"] == 1 and len(still) > 0, f"worker registrations {s2['registrations']}, caches {s2['caches']}; answered 200 in the browser: {still}")
        ctx.close(); stop(srv)
        # ---- 3. the export as it is now
        srv, h = server(export)
        ctx = pw.chromium.launch_persistent_context(profile, headless=True); pg = ctx.new_page()
        pg.goto(B + "/student.html")                                 # first the server's side alone: /sw.js now answers with the cache-clearing worker
        t0 = time.time(); gone = None; by = "the replacement worker from /sw.js (no page code involved)"; n = 0
        while time.time() - t0 < 75:
            n += 1
            if n % 16 == 0:
                try: pg.goto(B + ("/student.html" if time.time() - t0 < 40 else "/world/index.html"))      # each visit lets the browser check /sw.js again; after 40 s, the sign-in page's own cleanup
                except Exception: pass
                if time.time() - t0 >= 40: by = "the sign-in page's own cleanup (world/js/gate.js); the browser had not yet re-checked /sw.js"
            try:
                st = pg.evaluate("navigator.serviceWorker.getRegistrations().then(async (r) => ({ r: r.length, c: (await caches.keys()).length }))")
                if st["r"] == 0 and st["c"] == 0: gone = round(time.time() - t0, 1); break
            except Exception: pass                                   # the page is being reloaded by the new worker
            pg.wait_for_timeout(500)
        pg.wait_for_timeout(1500); pg.wait_for_load_state("load")
        pg.goto(B + "/world/index.html"); pg.wait_for_timeout(2500)      # the reload a person does, or the one the new worker asks for
        s3 = pg.evaluate(STATE, OLD)
        check("3. export now: the old worker is gone and every cache is deleted", gone is not None and s3["registrations"] == 0 and s3["caches"] == [], f"{gone} s after opening the page, by {by}; registrations {s3['registrations']}, caches {s3['caches']}")
        check("3. the excluded files are gone from this browser: each answers 404", all(v == 404 for v in s3["got"].values()), str(s3["got"]))
        check("3. the saved session and other local data were not cleared", s3["session"] and s3["marker"] == "kept")
        pg.goto(B + "/world/index.html"); pg.wait_for_timeout(2500); s4 = pg.evaluate(STATE, OLD)
        check("3. a second visit stays clean (no worker comes back, nothing cached)", s4["registrations"] == 0 and s4["caches"] == [] and all(v == 404 for v in s4["got"].values()))
        pg.screenshot(path=os.path.join(OUT, "cache-check-after.png")); ctx.close(); stop(srv)
finally:
    subprocess.run(["pkill", "-f", f"OVERLORD_PORT={PORT}"], capture_output=True); shutil.rmtree(work, ignore_errors=True)
bad = [r for r in results if not r["ok"]]
json.dump({"origin": B, "results": results}, open(os.path.join(OUT, "cache-check.json"), "w"), indent=1)
print(f"\n{len(results) - len(bad)} of {len(results)} passed."); sys.exit(1 if bad else 0)
