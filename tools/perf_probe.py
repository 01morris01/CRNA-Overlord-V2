"""perf_probe.py: where the institute stutters, room by room, measured with the ordinary controls.
     uv run --with playwright --with numpy --with scipy --with pillow python3 tools/perf_probe.py walk  OUT.json tools/test-account.example.json [PORT]
     uv run --with playwright --with numpy --with scipy --with pillow python3 tools/perf_probe.py shots OUT_DIR  tools/test-account.example.json [PORT]
     uv run --with numpy --with pillow python3 tools/perf_probe.py diff  BEFORE_DIR AFTER_DIR
   Needs the dev server:  python3 tools/dev_server.py PORT

walk:  loads the world in a VISIBLE Chrome window (a hidden one does not pace frames), then walks forecourt -> court (the
       sectioned figure) -> anatomy gallery -> block bay -> operating room -> studio with W and the arrow keys (routes planned
       on the walking code's own floor map; nothing teleports). For each room it records:
         - renderer.info summed over every render of a frame (the sun and spot shadow passes and the pool's mirror included),
           programs, geometries and textures held
         - the shadow setup: which lights cast, map sizes, whether the shadow map is redrawn every frame
         - frame-to-frame times over 5 s standing in the room (median, p95, worst), and JS long tasks in that window
         - the walk in: the worst frame, frames over 50 ms, long tasks, shader compiles/links, texture and geometry-buffer uploads
           (counted at the WebGL calls themselves) from leaving the last stop until standing at this one
         - JS heap at each stop (Chrome's performance.memory) and per-frame calls to traverse(), raycasts, clone(), etc.
       Frame times depend on the power state and whatever else the machine is doing; compare runs on one machine only.
shots: the same six rooms from fixed camera bookmarks with the walker hidden, the loop paused and animated things set to a fixed
       time, read back from the canvas as PNG. Run before and after a change, then `diff`.
A/B:   PROBE_QUERY="?nokeep" (shadow maps redrawn in full every frame, as before) and/or "&nowarm" (no warm-up) runs the old paths.
diff:  max and mean absolute difference per channel (0-255) for each pair, and the share of pixels that differ by more than 2 and 8."""
import sys, json, os, math, time, platform, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

MODE = sys.argv[1]
if MODE == "diff":
    import numpy as np
    from PIL import Image
    A, B = sys.argv[2], sys.argv[3]; out = {}
    for f in sorted(os.listdir(A)):
        if not f.endswith(".png") or not os.path.exists(os.path.join(B, f)): continue
        a = np.asarray(Image.open(os.path.join(A, f)).convert("RGB")).astype(np.int16); b = np.asarray(Image.open(os.path.join(B, f)).convert("RGB")).astype(np.int16)
        if a.shape != b.shape: out[f] = {"error": f"size {a.shape} vs {b.shape}"}; continue
        d = np.abs(a - b); px = d.max(axis=2)
        out[f] = {"max": int(d.max()), "mean": round(float(d.mean()), 4), "px_over_2_pct": round(float((px > 2).mean() * 100), 3), "px_over_8_pct": round(float((px > 8).mean() * 100), 3)}
        if d.max(): Image.fromarray(np.clip(px * 8, 0, 255).astype(np.uint8)).save(os.path.join(B, "diff-" + f))
        print(f, json.dumps(out[f]), flush=True)
    json.dump(out, open(os.path.join(B, "diff.json"), "w"), indent=1); sys.exit(0)

from playwright.sync_api import sync_playwright
OUT = sys.argv[2]; ACC = json.load(open(sys.argv[3])); PORT = sys.argv[4] if len(sys.argv) > 4 else "8093"; B = f"http://127.0.0.1:{PORT}/world/"; QS = os.environ.get("PROBE_QUERY", "")      # extra query string for the world page, for A/B runs
W_, H_ = 1440, 900

# Installed before any page script: frame times, long tasks, and the WebGL calls that stall (compiles, links, texture uploads).
INIT = r"""(() => { const H = window.__perf = { frames: [], long: [], rooms: [], gl: { compile: [], link: [], progq: [], tex: [], buf: [] }, info: [] };
  let last = 0; const f = (t) => { if (last) H.frames.push([+t.toFixed(1), +(t - last).toFixed(2)]); last = t;
    const w = window.__ov && window.__ov.world; if (w) { const r = w.renderer; if (r.info.autoReset) r.info.autoReset = false; else { const i = r.info.render; H.info.push([+t.toFixed(1), i.calls, i.triangles]); if (H.info.length > 4000) H.info.splice(0, 2000); } r.info.reset();
      const room = w.room; if (!H.rooms.length || H.rooms[H.rooms.length - 1][1] !== room) H.rooms.push([+t.toFixed(1), room, r.info.programs ? r.info.programs.length : 0]); }
    requestAnimationFrame(f); }; requestAnimationFrame(f);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) H.long.push([+e.startTime.toFixed(1), +e.duration.toFixed(1)]); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) { if (!C) continue; const p = C.prototype;
    const wrap = (n, list) => { const o = p[n]; if (!o) return; p[n] = function (...a) { const t = performance.now(), r = o.apply(this, a); H.gl[list].push([+t.toFixed(1), +(performance.now() - t).toFixed(2)]); return r; }; };
    wrap('compileShader', 'compile'); wrap('linkProgram', 'link'); wrap('getProgramParameter', 'progq'); wrap('bufferData', 'buf'); for (const n of ['texImage2D', 'texSubImage2D', 'texStorage2D', 'compressedTexImage2D', 'texImage3D', 'texSubImage3D']) wrap(n, 'tex'); } })();"""
# Counts of calls that should not be happening every frame, installed on the shared three.js module once the world is up.
COUNTERS = r"""async () => { const T = await import('three'), C = window.__cnt = {}; const wrap = (proto, n, key) => { const o = proto[n]; proto[n] = function (...a) { C[key] = (C[key] || 0) + 1; return o.apply(this, a); }; };
  wrap(T.Object3D.prototype, 'traverse', 'traverse'); wrap(T.Object3D.prototype, 'traverseVisible', 'traverseVisible'); wrap(T.Raycaster.prototype, 'intersectObject', 'raycast'); wrap(T.Raycaster.prototype, 'intersectObjects', 'raycastMany');
  wrap(T.BufferGeometry.prototype, 'computeVertexNormals', 'computeVertexNormals'); wrap(T.BufferGeometry.prototype, 'clone', 'geometry.clone'); wrap(T.Material.prototype, 'clone', 'material.clone'); wrap(T.Object3D.prototype, 'clone', 'object.clone');
  wrap(T.Box3.prototype, 'setFromObject', 'Box3.setFromObject'); wrap(T.Vector3.prototype, 'clone', 'Vector3.clone'); wrap(T.WebGLRenderer.prototype, 'render', 'renderer.render'); wrap(T.Object3D.prototype, 'updateWorldMatrix', 'updateWorldMatrix');
  const mx = window.__mixers = new Set(), up = T.AnimationMixer.prototype.update; T.AnimationMixer.prototype.update = function (dt) { mx.add(this); return up.call(this, dt); };
  let tx = 0; const d = Object.getOwnPropertyDescriptor(T.Texture.prototype, 'needsUpdate'); Object.defineProperty(T.Texture.prototype, 'needsUpdate', { set(v) { if (v) C['texture.needsUpdate'] = (C['texture.needsUpdate'] || 0) + 1; d.set.call(this, v); }, configurable: true }); return true; }"""
SHADOWS = r"""(() => { const w = __ov.world, r = w.renderer, out = { enabled: r.shadowMap.enabled, type: r.shadowMap.type, autoUpdate: r.shadowMap.autoUpdate, lights: [] }; let casters = 0, skinnedNoCull = 0, meshes = 0;
  w.scene.traverse((o) => { if (o.isLight && o.castShadow) out.lights.push({ type: o.type, map: o.shadow.mapSize.toArray(), name: o.name || '' }); if (o.isMesh) { meshes++; if (o.castShadow) casters++; if (o.isSkinnedMesh && !o.frustumCulled) skinnedNoCull++; } });
  return { ...out, casterMeshes: casters, meshes, skinnedNotCulled: skinnedNoCull }; })()"""
SAMPLE = r"""async (ms) => { const H = __perf, t0 = performance.now(), c0 = { ...(window.__cnt || {}) }, h0 = performance.memory ? performance.memory.usedJSHeapSize : 0; let hmax = h0, hmin = h0;
  const iv = setInterval(() => { if (performance.memory) { const h = performance.memory.usedJSHeapSize; hmax = Math.max(hmax, h); hmin = Math.min(hmin, h); } }, 50);
  await new Promise((r) => setTimeout(r, ms)); clearInterval(iv); const t1 = performance.now();
  const fr = H.frames.filter((f) => f[0] > t0 && f[0] <= t1).map((f) => f[1]), s = [...fr].sort((a, b) => a - b), q = (p) => s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0;
  const n = fr.length || 1, c1 = window.__cnt || {}, per = {}; for (const k of Object.keys(c1)) { const v = (c1[k] - (c0[k] || 0)) / n; if (v) per[k] = +v.toFixed(2); }
  const info = H.info.filter((x) => x[0] > t0 && x[0] <= t1), w = __ov.world, r = w.renderer, med = (a) => { const z = [...a].sort((x, y) => x - y); return z.length ? z[Math.floor(z.length / 2)] : 0; };
  const st = w.stats();
  return { frames: fr.length, median_ms: q(0.5), p95_ms: q(0.95), worst_ms: s.length ? s[s.length - 1] : 0, over_25: fr.filter((v) => v > 25).length, over_50: fr.filter((v) => v > 50).length,
    long_tasks: H.long.filter((l) => l[0] > t0 && l[0] <= t1).length, long_ms: +H.long.filter((l) => l[0] > t0 && l[0] <= t1).reduce((a, l) => a + l[1], 0).toFixed(0),
    draw_calls: med(info.map((x) => x[1])), triangles: med(info.map((x) => x[2])), main_pass_calls_stat: st.calls, script_ms_median: st.cpuMs, script_ms_p95: st.cpuP95,
    programs: r.info.programs.length, geometries: r.info.memory.geometries, textures: r.info.memory.textures,
    tex_uploads: H.gl.tex.filter((g) => g[0] > t0 && g[0] <= t1).length, links: H.gl.link.filter((g) => g[0] > t0 && g[0] <= t1).length,
    heap_mb: +(h0 / 1e6).toFixed(1), heap_swing_mb: +((hmax - hmin) / 1e6).toFixed(1), per_frame: per, room: w.room }; }"""
WINDOW = r"""([a, b]) => { const H = __perf, inw = (x) => x[0] >= a && x[0] <= b, fr = H.frames.filter(inw).map((f) => f[1]), sum = (l) => +l.filter(inw).reduce((s, x) => s + x[1], 0).toFixed(1);
  return { frames: fr.length, worst_ms: fr.length ? Math.max(...fr) : 0, over_50: fr.filter((v) => v > 50).length, over_100: fr.filter((v) => v > 100).length, long_tasks: H.long.filter(inw).length, long_ms: sum(H.long), long_max: Math.max(0, ...H.long.filter(inw).map((l) => l[1])),
    compiles: H.gl.compile.filter(inw).length, links: H.gl.link.filter(inw).length, link_query_ms: sum(H.gl.progq), tex_uploads: H.gl.tex.filter(inw).length, tex_ms: sum(H.gl.tex), buffer_uploads: H.gl.buf.filter(inw).length, buffer_ms: sum(H.gl.buf) }; }"""

ROUTE = [   # room, where to stand, what to face (three.js meters)
    ("forecourt", (0.9, 12.6), (0.0, 0.0)),
    ("court", (0.9, -4.9), (0.0, -6.9)),           # the sectioned figure
    ("gallery", (0.0, -24.6), (0.0, -27.5)),
    ("regional", (-6.6, -15.3), (-9.3, -13.6)),    # the block bay
    ("or", (6.6, -14.4), (8.8, -16.2)),
    ("studio", (6.6, -5.6), (8.6, -8.0)),
]
SHOTS = [("forecourt", "arrival"), ("court", "court"), ("gallery", "gallery"), ("regional", "bay"), ("or", "or"), ("studio", "studio"), ("court-walker", "court", [0.4, -6, 3.14]), ("gallery-walker", "gallery", [0.4, -25.4, 3.14])]      # with you in shot: your shadow over the kept ones


def setup(pg, motion):
    pg.goto(B + "blank.html")
    pg.evaluate("""async ([u, p, motion]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Probe', person: 'scrubs', colour: 'navy' }; st.game.prefs = { quality: 'high', motion }; s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC["username"], ACC["password"], motion])
    t0 = time.time(); pg.goto(B + QS)
    pg.wait_for_function("window.__ov && __ov.world && __ov.places && __ov.periop && document.getElementById('veil').classList.contains('off') && !document.getElementById('wipe').className", timeout=240000)
    ready = time.time() - t0
    pg.wait_for_function("__ov.exhibits && __ov.exhibits.hasClinical", timeout=120000); pg.evaluate("__ov.periop.ready"); return ready


with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=False, args=[f"--window-size={W_},{H_ + 90}", "--window-position=30,30", "--enable-precise-memory-info", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling"])
    ctx = b.new_context(viewport={"width": W_, "height": H_}, device_scale_factor=2, service_workers="block"); pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.add_init_script(INIT)
    power = subprocess.run(["pmset", "-g", "batt"], capture_output=True, text=True).stdout.strip().splitlines()
    if MODE == "shots":
        os.makedirs(OUT, exist_ok=True); setup(pg, False); pg.evaluate(COUNTERS); pg.wait_for_timeout(8000)
        for room, view, *who in SHOTS:
            pg.evaluate("([v, p]) => __ov.world.bookmark(v, p ? { person: p } : {})", [view, who[0] if who else None]); pg.wait_for_timeout(2500)
            url = pg.evaluate("""() => { const w = __ov.world; w.pause(); w.water.time.value = 0; for (const m of window.__mixers || []) m.setTime(0); const f = __ov.exhibits.figure; if (f) f.set(0.62);
              w.renderer.shadowMap.needsUpdate = true; w.renderer.render(w.scene, w.camera); const u = w.renderer.domElement.toDataURL('image/png'); w.resume(); return u; }""")
            import base64; open(os.path.join(OUT, f"{room}.png"), "wb").write(base64.b64decode(url.split(",", 1)[1])); print("shot", room, flush=True)
        json.dump({"power": power, "errors": errs}, open(os.path.join(OUT, "meta.json"), "w"), indent=1); b.close(); sys.exit(0)

    from walk_common import Walker, to_grid, GRID
    from scipy import ndimage as ndi
    ready = setup(pg, True)
    res = {"power": power, "machine": {"cpu": subprocess.run(["sysctl", "-n", "machdep.cpu.brand_string"], capture_output=True, text=True).stdout.strip(), "os": platform.platform()}, "browser": "Chrome " + b.version,
           "seconds_to_usable": round(ready, 1), "gpu": pg.evaluate("(() => { const g = __ov.world.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()"), "rooms": {}}
    # everything up to now is loading: what it cost on the main thread
    res["loading"] = pg.evaluate(WINDOW, [0, 1e12])
    pg.wait_for_timeout(6000)     # the furniture, the equipment and the people arrive after the first frame
    res["after_load"] = pg.evaluate(WINDOW, [0, 1e12])
    pg.evaluate(COUNTERS); res["shadows"] = pg.evaluate(SHADOWS)
    LV = pg.evaluate("({ bounds: __ov.world.level.bounds })"); bx = LV["bounds"]
    # the floor map is asked for once, before anything is measured (it is a long task of its own)
    g = to_grid(pg.evaluate(GRID, [bx[0], bx[1], bx[2], bx[3], 0.08])); cache = (g, ndi.distance_transform_edt(g) * 0.08, 0.08, bx[0], bx[1])
    class W(Walker):
        def grid(self, a, b, fine=None): return cache
    wk = W(pg, bx)
    pg.wait_for_timeout(1500)
    for room, at, look in ROUTE:
        t_start = pg.evaluate("performance.now()"); prog0 = pg.evaluate("__ov.world.renderer.info.programs.length")
        if room != "forecourt":
            ok = wk.go(at[0], at[1], f"to the {room}", near=0.35)
        else: ok = True
        s = wk.st(); wk.turn_to(math.atan2(look[0] - s["x"], look[1] - s["z"])); pg.wait_for_timeout(300)
        t_end = pg.evaluate("performance.now()")
        rooms = pg.evaluate("__perf.rooms"); entry = next((r for r in rooms if r[1] == room and r[0] >= t_start - 50), None)
        win = pg.evaluate(WINDOW, [t_start, t_end])      # the whole way in from the last room: what you see through a door is drawn (and compiled) before you are in
        steady = pg.evaluate(SAMPLE, 5000)
        res["rooms"][room] = {"reached": ok and wk.st()["room"] == room, "entry": win, "programs_before": prog0, "programs_at_entry": entry[2] if entry else None, "steady": steady, "walk_seconds": round((t_end - t_start) / 1000, 1)}
        print(room, "reached" if res["rooms"][room]["reached"] else "NOT REACHED (" + wk.st()["room"] + ")", "| entry worst", win["worst_ms"], "ms, >50ms", win["over_50"], "links", win["links"], "tex", win["tex_uploads"], "long", win["long_tasks"],
              "| steady med", steady["median_ms"], "p95", steady["p95_ms"], "calls", steady["draw_calls"], "tris", steady["triangles"], "programs", steady["programs"], "long", steady["long_tasks"], flush=True)
        print("   per frame:", json.dumps(steady["per_frame"]), flush=True)
    res["whole_walk"] = pg.evaluate(WINDOW, [0, 1e12]); res["snags"] = wk.snags; res["errors"] = errs
    res["long_tasks_all"] = pg.evaluate("__perf.long"); res["room_log"] = pg.evaluate("__perf.rooms")
    json.dump(res, open(OUT, "w"), indent=1); print("saved", OUT, res["gpu"], power[0], flush=True)
    b.close()
