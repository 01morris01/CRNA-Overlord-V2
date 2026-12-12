"""xr_profile.py: a repeatable profile of the full operating-room case in an EMULATED XR session (IWER 2.9.2, as tools/xr_check.py).

   PYTHONPATH=$PWD/tools uv run -q --offline --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_profile.py OUT ACCOUNT.json PORT [--tag before] [--quick] [--no-vr] [--no-throttle]

What it does (the scene is the whole case: patient, machine, carts, suction, three staff figures, drape, the drug bench laid out with its
syringes and vials, the room's panels), at four fixed viewpoints (head of bed, at the machine, at the cart top, room overview):
  * renderer.info per frame (draw calls, triangles, programs, geometries, textures) and an estimate of texture and geometry bytes
  * a per-object-group table (meshes, materials, programs, draw calls per view, triangles, transparent, skinned and bones, shadow casters, texture bytes)
  * CPU split: groups switched off one at a time, JS frame time and draw submit re-measured (median of N frames each); shadows off; transparent meshes off;
    skinned meshes off; the frame's GPU tail (gl.finish() after the last render)
  * the same with the browser's CPU throttled 4x and 6x (CDP Emulation.setCPUThrottlingRate): an APPROXIMATION of a phone-class CPU. It slows the page's main
    thread only. It is not a measurement of the XREAL Aura's CPU, its GPU driver, or its GPU.
  * loading: wall time from the page request to the case running and from "enter XR" to the first frames, per-asset fetch times and sizes, long tasks
  * memory: JS heap, estimated texture and geometry bytes
Writes OUT/profile-<tag>.json and OUT/profile-<tag>.md. NOT A DEVICE: this Mac's CPU and Apple GPU, ANGLE/Metal, emulated views; whatever the
frame times say here, the Adreno 831 is the owner's to measure with the diagnostics panel (the fields named in the conclusion)."""
import json, math, os, statistics, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

A = [a for a in sys.argv[1:] if not a.startswith("--")]; FL = [a for a in sys.argv[1:] if a.startswith("--")]
OUT = A[0]; ACC = json.load(open(A[1])); PORT = A[2] if len(A) > 2 else "8326"; os.makedirs(OUT, exist_ok=True)
TAG = sys.argv[sys.argv.index("--tag") + 1] if "--tag" in sys.argv else "run"
XRPERF = sys.argv[sys.argv.index("--xrperf") + 1] if "--xrperf" in sys.argv else None      # --xrperf off|refl,cheap,merge,vial: which XR draw-cost changes (js/xr_perf.js, js/kit_drugs.js) are on; none given: the build's default
NOTOG = "--no-toggles" in FL      # skip the group-by-group sweeps: the before/after runs of each change need only the viewpoint numbers
RATES = [int(x) for x in sys.argv[sys.argv.index("--rates") + 1].split(",")] if "--rates" in sys.argv else [4, 6]
QUICK = "--quick" in FL; NOVR = "--no-vr" in FL; NOTHR = "--no-throttle" in FL
QUAL = sys.argv[sys.argv.index("--quality") + 1] if "--quality" in sys.argv else "high"      # the page picks "low" on a touch device ((hover: none) and (pointer: coarse)); the owner's device may or may not match it: run both
HERE = os.path.dirname(os.path.abspath(__file__)); IWER = os.path.join(HERE, "xr", "iwer-2.9.2.min.js"); PAGEJS = open(os.path.join(HERE, "xr_profile_page.js")).read()
FULL = "(() => { const d = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); d.installRuntime({ forceInstall: true }); d.position.set(0, 1.6, 0); window.__iwer = d; window.__ovXrFree = true; })();"
OBS = """(() => { window.__lt = []; window.__res = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch (e) {} })();"""
X = "__ovxr"; N = 40 if QUICK else 120
HEADTO = """(at) => { const T = __ov.world.camera.position.constructor, x = __ovxr, d = __iwer; const e = new T(...x.state().eyes), dir = new T(...at).sub(e).normalize();
  const Q = __ov.world.camera.quaternion.constructor, rq = new Q(...x.rigQuaternion()).invert(), dd = dir.applyQuaternion(rq); const q = new Q().setFromUnitVectors(new T(0, 0, -1), dd); d.quaternion.set(q.x, q.y, q.z, q.w); }"""
LOOKDOWN = "(a) => __iwer.quaternion.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2))"
R = {"tag": TAG, "quality": QUAL, "xrperf": XRPERF, "emulated": True, "note": "EMULATED headset (IWER) on this Mac; not a device result", "viewpoints": {}, "throttle": {}, "costs": {}, "vr": {}}


def log(*a): print(*a, flush=True)


def run(p):
    s = Session(p, PORT, ACC, "prof", 1280, 720, query="&q=" + QUAL + ("&xrperf=" + XRPERF if XRPERF else "")); s.ctx.add_init_script(path=IWER); s.ctx.add_init_script(FULL); s.ctx.add_init_script(OBS)
    s.ctx.add_init_script("addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = 'body.xrshot #world > :not(#worldStage), body.xrshot .mark, body.xrshot #xrCard, body.xrshot #orKitBar, body.xrshot #orKit, body.xrshot #vitalsStrip, body.xrshot #reachBar, body.xrshot .tip { visibility: hidden !important; }'; document.head.appendChild(st); });")
    pg = s.pg; cdp = s.ctx.new_cdp_session(pg)
    thr = lambda rate: cdp.send("Emulation.setCPUThrottlingRate", {"rate": rate})
    t0 = time.time(); s.open_case(); s.wait(2500); t_case = time.time() - t0
    s.ev("(src) => { (0, eval)(src); }", PAGEJS) if False else pg.add_script_tag(content=PAGEJS); pg.wait_for_function('window.__prof', timeout=20000)
    # ---- loading, as the page saw it (resource timing for the whole load; long tasks since navigation)
    res = s.ev("""performance.getEntriesByType('resource').map(e => ({ n: e.name.replace(location.origin, '').split('?')[0], start: Math.round(e.startTime), dur: Math.round(e.duration), bytes: e.transferSize || e.encodedBodySize || 0, dec: e.decodedBodySize || 0, type: e.initiatorType }))""")
    lt = s.ev("window.__lt")
    big = sorted(res, key=lambda q: -(q["dec"] or q["bytes"]))[:15]; slow = sorted(res, key=lambda q: -q["dur"])[:10]
    R["loading"] = {"flat_page_to_case_running_s": round(t_case, 1), "requests": len(res), "total_MB": round(sum(q["dec"] or q["bytes"] for q in res) / 1048576, 1), "largest": big, "slowest": slow,
                    "long_tasks_over_50ms": {"count": len(lt), "total_ms": sum(q[1] for q in lt), "worst_ms": max([q[1] for q in lt] or [0]), "longest5": sorted(lt, key=lambda q: -q[1])[:5]},
                    "world_load_log": s.ev("__ov.world.loadLog || null"), "note": "fetch time from resource timing; the engine's own per-asset parse log (world.loadLog) when present; the time for the emulator is not a phone's network"}
    # ---- enter XR (AR first: the owner's default), timing the first frames
    def enter(mode):
        t = time.time(); lt0 = s.ev("window.__lt.length"); s.ev(f"{X}.enter('{mode}')"); pg.wait_for_function(f"{X}.presenting && {X}.state().placed && {X}.state().frames > 5", timeout=60000); dt = time.time() - t
        s.wait(2500); lt1 = s.ev("window.__lt.slice(%d)" % lt0)
        return {"enter_to_first_frames_s": round(dt, 2), "long_tasks": {"count": len(lt1), "total_ms": sum(q[1] for q in lt1), "worst_ms": max([q[1] for q in lt1] or [0])}}
    R["loading"]["enter_ar"] = enter("immersive-ar")
    # the drug bench laid out on the cart top (test setup: the same call the drawer's select makes in a session), so syringes and vials are present
    s.ev("__ov.hands.use('cart:drugs')"); s.wait(4000)
    cart = s.ev("(() => { const K = __ov.periop.kits.find(k => k.name === 'drugs'); const b = K.state().bench; return b && b.cart ? b.cart : null; })()")
    table_pos = s.ev("(() => { const t = __ov.periop.table; return t && t.x !== undefined ? [t.x, 1.0, t.z] : null; })()")
    mach = s.ev("(() => { const o = __ov.world.scene.getObjectByName('eq_anesthesia_machine'), v = o.getWorldPosition(o.position.clone()); return [v.x, v.y + 1.0, v.z]; })()")
    VPS = [("head of bed", "patient", table_pos), ("at the machine", "worktop", mach), ("at the cart top", "worktop", cart), ("room overview", "door", table_pos), ("head of bed, head down 43 deg", "patient", None)]      # the first: looking at the patient from the head of the bed; the last: the posture of the first baseline run (pitched 0.75 rad toward the floor beside the table)

    def to_vp(vp):
        name, place, look = vp; s.ev("__iwer.quaternion.set(0, 0, 0, 1)"); s.wait(500); s.ev(f"{X}.go('{place}')"); s.wait(900)
        pg.wait_for_function(f"{X}.state().placed && {X}.state().place === '{place}'", timeout=20000); s.wait(500)
        if look is None: s.ev(LOOKDOWN, -0.75)
        else: s.ev(HEADTO, [look[0], look[1] + (0.05 if name == "at the cart top" else 0), look[2]])
        s.wait(1500)

    s.ev("__prof.install()"); s.ev("__prof.rebuild()")
    R["lights"] = s.ev("__prof.lights()"); R["renderer"] = s.ev("__prof.renderer()")

    def measure(n=N, finish=True): return s.ev("(a) => __prof.frames(a[0], 12, a[1])", [n, finish])

    # ---- warm: every viewpoint once, so shader compiles and texture uploads are not in the numbers
    for vp in VPS: to_vp(vp); measure(30)
    # ---- 1x: every viewpoint, groups, totals
    for vp in VPS:
        to_vp(vp); base = measure(); inf = s.ev("__prof.infoNow()"); tab = s.ev("__prof.table()"); tot = s.ev("__prof.sceneTotals()")
        R["viewpoints"][vp[0]] = {"baseline_1x": base, "info": inf, "groups": tab, "scene": tot}
        log(f"[{vp[0]}] 1x js {base['jsMs']} ms rend {base['rendMs']} tail {base['tailMs']} main-pass calls {base['calls']} tris {base['tris']}; all {base['renders']} passes calls {base['sumCalls']} tris {base['sumTris']}; programs {inf['programs']}")
    # ---- CPU split by group, at every viewpoint (1x)
    for vp in ([] if NOTOG else VPS if not QUICK else VPS[:1]):
        to_vp(vp); V = R["viewpoints"][vp[0]]; base = V["baseline_1x"]; V["toggle_1x"] = {}
        for g in s.ev("__prof.groupNames()"):
            s.ev("(g) => __prof.setGroups([g], false)", g); s.wait(150); m = measure(60); s.ev("__prof.restore()")
            V["toggle_1x"][g] = {**m, "d_js": round(base["jsMs"] - m["jsMs"], 2), "d_rend": round(base["rendMs"] - m["rendMs"], 2), "d_total": round(base["totalMs"] - m["totalMs"], 2), "d_calls": base["sumCalls"] - m["sumCalls"], "d_tris": base["sumTris"] - m["sumTris"]}
        log(f"[{vp[0]}] toggled {len(V['toggle_1x'])} groups")
    # ---- costs at the head of bed: shadows, transparency, skinning
    to_vp(VPS[0]); base = R["viewpoints"][VPS[0][0]]["baseline_1x"]; C = R["costs"]
    s.ev("__prof.shadowAuto(false)"); s.wait(300); C["shadow_map_not_redrawn_1x"] = measure(); s.ev("__prof.shadowAuto(true)")      # the shadow pass skipped (turning shadowMap.enabled off would recompile every program, so it is not used)
    n = s.ev("__prof.hideTransparent()"); s.wait(200); C["transparent_off_1x"] = {**measure(), "meshes_hidden": n}; s.ev("__prof.restore()")
    n = s.ev("__prof.hideSkinned()"); s.wait(200); C["skinned_off_1x"] = {**measure(), "meshes_hidden": n}; s.ev("__prof.restore()")
    C["baseline_1x"] = base
    # ---- throttled
    if not NOTHR:
        for rate in RATES:
            thr(rate); s.wait(1200); T = R["throttle"][f"{rate}x"] = {"viewpoints": {}}
            for vp in VPS:
                to_vp(vp); T["viewpoints"][vp[0]] = measure(60 if QUICK else 90); log(f"[{vp[0]}] {rate}x js {T['viewpoints'][vp[0]]['jsMs']} ms frame {T['viewpoints'][vp[0]]['frameMs']} ms")
            to_vp(VPS[0]); T["toggle_head"] = {}; tb = T["viewpoints"][VPS[0][0]]
            for g in ([] if NOTOG else s.ev("__prof.groupNames()")):
                s.ev("(g) => __prof.setGroups([g], false)", g); s.wait(150); m = measure(40); s.ev("__prof.restore()"); T["toggle_head"][g] = {**m, "d_js": round(tb["jsMs"] - m["jsMs"], 2), "d_rend": round(tb["rendMs"] - m["rendMs"], 2)}
            s.ev("__prof.shadowAuto(false)"); s.wait(300); T["shadows_off"] = measure(40); s.ev("__prof.shadowAuto(true)")
            thr(1)
    # ---- VR: the room's shell is drawn (in AR it is not, by default)
    if not NOVR:
        s.ev(f"{X}.leave()"); s.wait(2500); s.ev("__prof.install()")
        try:
            R["vr"]["enter"] = enter("immersive-vr"); s.ev("__prof.install()"); s.ev("__prof.rebuild()")
            for vp in (VPS[0], VPS[3]):
                to_vp(vp); b = measure(); inf = s.ev("__prof.infoNow()"); tab = s.ev("__prof.table()")
                shell = [q for q in tab if q["group"].startswith("room shell")]
                s.ev("(g) => __prof.setGroups(g, false)", [q["group"] for q in shell]); s.wait(200); nb = measure(); s.ev("__prof.restore()")
                R["vr"][vp[0]] = {"baseline_1x": b, "info": inf, "groups": tab, "shell_off": nb, "d_calls_shell": b["calls"] - nb["calls"], "d_tris_shell": b["tris"] - nb["tris"], "d_js_shell": round(b["jsMs"] - nb["jsMs"], 2)}
                log(f"[VR {vp[0]}] js {b['jsMs']} calls {b['calls']} tris {b['tris']} shell tris {b['tris'] - nb['tris']}")
        except Exception as e: R["vr"]["error"] = repr(e)[:300]
    R["errors"] = s.errs[:6]; json.dump(R, open(os.path.join(OUT, f"profile-{TAG}.json"), "w"), indent=1)
    s.b.close()




def md():
    L = [f"# XR profile: {TAG} (page quality {QUAL}) (EMULATED headset, IWER; this Mac, not a device)", ""]
    L += ["| viewpoint | render passes | calls main pass | triangles main pass | calls all passes | triangles all passes | programs | geometries | textures | JS ms 1x | draw submit ms 1x | GPU tail ms 1x | JS ms 4x | JS ms 6x | frame ms 6x |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for k, v in R["viewpoints"].items():
        b = v["baseline_1x"]; i = v["info"]; t4 = R["throttle"].get("4x", {}).get("viewpoints", {}).get(k, {}); t6 = R["throttle"].get("6x", {}).get("viewpoints", {}).get(k, {})
        L.append(f"| {k} | {b['renders']:.0f} | {b['calls']:.0f} | {b['tris']:,.0f} | {b['sumCalls']:.0f} | {b['sumTris']:,.0f} | {i['programs']} | {i['geometries']} | {i['textures']} | {b['jsMs']} | {b['rendMs']} | {b['tailMs']} | {t4.get('jsMs', '')} | {t6.get('jsMs', '')} | {t6.get('frameMs', '')} |")
    for k, v in R["viewpoints"].items():
        L += ["", f"## Groups at {k} (visible meshes; draws are per view, multiply by 2 for both eyes)", "", "| group | meshes | materials | programs | draws/view | triangles | transparent | skinned (bones) | casters | textures (MB) | geometry MB | JS ms saved if off (1x) | draw submit ms saved | calls saved | tris saved |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
        tg = v.get("toggle_1x", {})
        for g in v["groups"]:
            t = tg.get(g["group"], {})
            L.append(f"| {g['group']} | {g['meshes']} | {g['materials']} | {g['programs']} | {g['drawsPerView']} | {g['tris']:,} | {g['transparentMeshes']} | {g['skinnedMeshes']} ({g['bones']}) | {g['casters']} | {g['textures']} ({g['texMB']}) | {g['geoMB']} | {t.get('d_js', '')} | {t.get('d_rend', '')} | {t.get('d_calls', '')} | {t.get('d_tris', '')} |")
        sc = v["scene"]; L += ["", f"Scene totals: {sc['meshesInScene']} meshes ({sc['meshesVisible']} visible), {sc['geometries']} geometries, {sc['materials']} materials, {sc['textures']} textures = about {sc['textureMB']} MB uncompressed GPU (estimate from image size, 4 bytes a pixel, mips x4/3), geometry about {sc['geometryMB']} MB, JS heap {sc['jsHeapMB']} MB."]
    L += ["", "## Cost tests at the head of bed (1x)", "", "| test | JS ms | draw submit ms | GPU tail ms | calls (all passes) | triangles (all passes) |", "|---|---|---|---|---|---|"]
    for k, v in R["costs"].items(): L.append(f"| {k} | {v['jsMs']} | {v['rendMs']} | {v['tailMs']} | {v['sumCalls']:.0f} | {v['sumTris']:,.0f} |")
    for rate, T in R["throttle"].items():
        L += ["", f"## CPU throttled {rate} (approximation of a phone-class CPU; slows this page's main thread only), head of bed: groups switched off", "", "| group | JS ms | frame ms | JS ms saved | draw submit ms saved |", "|---|---|---|---|---|"]
        tb = T["viewpoints"]["head of bed"]; L.append(f"| (all on) | {tb['jsMs']} | {tb['frameMs']} | | |")
        for g, m in sorted(T["toggle_head"].items(), key=lambda kv: -kv[1]["d_js"]): L.append(f"| {g} | {m['jsMs']} | {m['frameMs']} | {m['d_js']} | {m['d_rend']} |")
        if "shadows_off" in T: L.append(f"| shadows off | {T['shadows_off']['jsMs']} | {T['shadows_off']['frameMs']} | {round(tb['jsMs'] - T['shadows_off']['jsMs'], 2)} | {round(tb['rendMs'] - T['shadows_off']['rendMs'], 2)} |")
    if R["vr"].get("head of bed"):
        L += ["", "## VR (room shell drawn)", "", "| viewpoint | calls | triangles | JS ms | shell calls | shell triangles | JS ms saved without shell |", "|---|---|---|---|---|---|---|"]
        for k in ("head of bed", "room overview"):
            v = R["vr"].get(k)
            if v: L.append(f"| {k} | {v['baseline_1x']['calls']:.0f} | {v['baseline_1x']['tris']:,.0f} | {v['baseline_1x']['jsMs']} | {v['d_calls_shell']:.0f} | {v['d_tris_shell']:,.0f} | {v['d_js_shell']} |")
    ld = R["loading"]; L += ["", "## Loading and memory", "", f"flat page to case running: {ld['flat_page_to_case_running_s']} s; {ld['requests']} requests, {ld['total_MB']} MB decoded; long tasks over 50 ms: {ld['long_tasks_over_50ms']}; enter AR to first frames: {ld.get('enter_ar')}", "", "| largest requests | decoded KB | fetch ms |", "|---|---|---|"]
    for q in ld["largest"][:10]: L.append(f"| {q['n']} | {round((q['dec'] or q['bytes']) / 1024)} | {q['dur']} |")
    L += ["", "Lights: " + json.dumps(R["lights"]), "", "Renderer: " + json.dumps(R["renderer"]), ""]
    open(os.path.join(OUT, f"profile-{TAG}.md"), "w").write("\n".join(L))


with sync_playwright() as p:
    try: run(p)
    except Exception:
        import traceback; traceback.print_exc(); R["failed"] = True; json.dump(R, open(os.path.join(OUT, f"profile-{TAG}.json"), "w"), indent=1)
if not R.get("failed") and R["viewpoints"]: md(); log("wrote", os.path.join(OUT, f"profile-{TAG}.md"))
sys.exit(1 if R.get("failed") else 0)
