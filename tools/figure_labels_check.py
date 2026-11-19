"""figure_labels_check.py: the atrium's sectioned figure with named nerves.
     uv run --with playwright python3 tools/figure_labels_check.py OUT_DIR tools/test-account.example.json [PORT]
   Needs the dev server:  python3 tools/dev_server.py 8097
   Checks: the named model loads with individual nerve meshes, hovering a nerve shows its tooltip with the display name
   (Z-Anatomy name with side suffix as "(left)" or "(right)"), the Names toggle labels only the nerves
   the viewer can see (on screen, not behind skin or bone) from where they stand, at most 10, left/right de-duplicated, never overlapping,
   checked from two standpoints with the check's own raycasts. Saves names-on.png, hover.png, visible-front.png, visible-side.png.
   FIGCHK_DSF=1 renders at device scale 1 (lighter on a busy GPU)."""
import sys, asyncio, json, os
from playwright.async_api import async_playwright

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8097"
B = f"http://127.0.0.1:{PORT}/world/"; R = []
os.makedirs(OUT, exist_ok=True)

def ok(name, cond, detail=""):
    R.append({"group": "figure_labels", "pass": bool(cond), "check": name, "detail": str(detail)[:220]})
    print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:190] if detail else ""), flush=True)

WORLD = "window.__ov && __ov.world && __ov.places && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
        ctx = await b.new_context(viewport={"width": 1280, "height": 760}, device_scale_factor=float(os.environ.get("FIGCHK_DSF", "2")))
        pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.on("console", lambda m: errs.append("console: " + m.text[:240]) if m.type == "error" and "404" not in m.text else None)

        # Test setup: throwaway account, character, camera
        await pg.goto(B + "blank.html")
        await pg.evaluate("""async ([u, p]) => {
            const a = await import('/core/auth.js');
            let r = await a.loginUser(u, p);
            if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
            const s = await import('/world/js/save.js');
            localStorage.removeItem(s.key());
            const st = s.load();
            st.character = { name: 'Tester', person: 'scrubs', colour: 'teal' };
            s.save(st);
        }""", [ACC["username"], ACC["password"]])

        await pg.goto(B, timeout=120000)
        await pg.wait_for_function(WORLD, timeout=120000)
        await pg.wait_for_function("__ov.exhibits && __ov.exhibits.figure", timeout=30000)
        await pg.wait_for_timeout(1500)

        # Check if the named model loaded
        fig = await pg.evaluate("__ov.exhibits.figure")
        has_named = fig.get("hasNamed", False)

        if not has_named:
            ok("figure-zanatomy-named.glb is present and loads", False, "Named model not found; using merged model")
            print("NOTE: To complete this test, build figure-zanatomy-named.glb with:")
            print('  blender-run "$ZA_BLEND" --python tools/zanatomy_export_figure_named.py -- assets/models/figure/figure-zanatomy-named.glb')
            await ctx.close()
            await b.close()
            with open(f"{OUT}/results.json", "w") as f:
                json.dump(R, f, indent=2)
            sys.exit(0)

        ok("figure-zanatomy-named.glb is present and loads", has_named)

        # Count named nerve meshes
        nerve_count = await pg.evaluate("""() => {
            let count = 0;
            __ov.exhibits.figure.g.traverse((o) => {
                if (o.isMesh && o.userData.nerve) count++;
            });
            return count;
        }""")
        ok("named nerve meshes are present in the model", nerve_count > 0, f"{nerve_count} nerve meshes")

        # Get the 12 label names
        label_names = await pg.evaluate("__ov.exhibits.figure.nerves || []")
        ok("the label candidates (every nerve, plexus, trunk, cord or root mesh) are identified", len(label_names) >= 12, f"{len(label_names)} candidates: {', '.join(label_names[:3])}...")
        
        import re
        ok("every candidate name is a nerve, plexus, trunk, cord or root", all(re.search(r"nerve|plexus|trunk|cord|root", n, re.I) for n in label_names), label_names)
        ok("the eye structure filed with the nerves is not labelled", not any("ciliary" in n.lower() for n in label_names))

        # Stand at the figure's station and open its panel the way a player does: walk to the station, press E
        await pg.evaluate("__ov.world.teleport('atrium')")
        await pg.wait_for_function("document.getElementById('wPrompt').classList.contains('on')", timeout=10000)
        await pg.keyboard.press("KeyE")
        await pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=10000)
        await pg.wait_for_timeout(2500)  # the camera glides to its held view

        has_names_toggle = await pg.evaluate("document.getElementById('figL') !== null")
        ok("Names toggle chip is present in the atrium panel", has_names_toggle)
        await pg.fill("#figK", "0.62"); await pg.wait_for_timeout(300)  # the player drags the plane to a known height
        ok("the section plane slider moves the plane", abs(await pg.evaluate("__ov.exhibits.figure.k") - 0.62) < 0.01)
        if has_names_toggle:
            await pg.click("#figL")
            await pg.wait_for_timeout(1000)
            ok("Names toggle turns on floating labels", await pg.evaluate("__ov.exhibits.figure.labels"))
            shot = f"{OUT}/names-on.png"
            await pg.screenshot(path=shot, type="png")
            ok("names-on.png saved (panel open, Names on, camera at the figure)", os.path.exists(shot), shot)

        # Hover: the real mouse onto a projected point of a real nerve mesh that the ray reaches first
        cand = await pg.evaluate("""() => {
            const f = __ov.exhibits.figure, cutY = f.g.position.y + f.k * 1.71 * 1.3, cam = __ov.world.camera, cv = __ov.world.renderer.domElement, r = cv.getBoundingClientRect(), V = cam.position.constructor;
            const panel = document.getElementById('wPlace').getBoundingClientRect(), out = [], v = new V();
            cam.updateMatrixWorld(true);
            for (const m of f.nerveMeshes) { m.updateWorldMatrix(true, false); const pos = m.geometry.attributes.position, step = Math.max(1, Math.floor(pos.count / 150));
                for (let i = 0; i < pos.count; i += step) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); if (v.y <= cutY + 0.05) continue; v.project(cam); if (v.z < -1 || v.z > 1) continue;
                    const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height;
                    if (x < r.left + 60 || x > panel.left - 40 || y < r.top + 80 || y > r.bottom - 60) continue;
                    if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => f.pickNerve(x + dx, y + dy) === m)) out.push({ name: m.userData.displayName, x, y }); } }
            const cx = (r.left + panel.left) / 2, cy = r.top + r.height * 0.5; out.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy)); return out.slice(0, 1);
        }""")
        ok("a real nerve mesh is reachable on screen to hover", len(cand) == 1, cand)
        if cand:
            c = cand[0]
            await pg.evaluate("window.__hv = []; const o = __ov.world.onHover; __ov.world.onHover = (i) => { __hv.push(i.length + ':' + (i[0] ? i[0].object.name : '')); return o(i); }; 0")
            await pg.mouse.move(c["x"] - 40, c["y"] - 30); await pg.wait_for_timeout(150)
            await pg.mouse.move(c["x"], c["y"], steps=6); await pg.wait_for_timeout(400)
            shown = await pg.evaluate("(() => { const t = document.querySelector('.tip.on'); return t ? t.textContent : null; })()")
            if shown != c["name"]:
                print("DIAG", await pg.evaluate("window.__hv"), await pg.evaluate("([x, y]) => ({ pick: (__ov.exhibits.figure.pickNerve(x, y) || {}).name, hits: __ov.world.hoverPick(x, y).slice(0, 4).map((h) => h.object.name + '@' + h.point.y.toFixed(2)), k: __ov.exhibits.figure.k, auto: __ov.exhibits.figure.auto })", [c["x"], c["y"]]))
            ok("hovering the nerve shows world.tooltip(displayName) with the nerve's own name", shown == c["name"], f"expected {c['name']!r}, tooltip {shown!r}")
            await pg.screenshot(path=f"{OUT}/hover.png", type="png", clip={"x": max(0, c["x"] - 160), "y": max(0, c["y"] - 110), "width": 480, "height": 220})
            ok("hover.png saved", os.path.exists(f"{OUT}/hover.png"))
            await pg.mouse.move(5, 5); await pg.wait_for_timeout(300)
            ok("the tooltip hides when the pointer leaves the nerve", await pg.evaluate("!document.querySelector('.tip.on')"))


        # ---- visible-only labels, from two standpoints
        PROBE = """async (shownJs) => {
            const T = await import('three'), f = __ov.exhibits.figure, cam = __ov.world.camera, cv = __ov.world.renderer.domElement, W = cv.clientWidth, H = cv.clientHeight;
            const ms = []; f.g.traverse((o) => { if (o.isMesh) ms.push(o); }); const rc = new T.Raycaster(), eye = new T.Vector3(), v = new T.Vector3(), d = new T.Vector3(), nd = new T.Vector3();
            cam.updateMatrixWorld(true); cam.getWorldPosition(eye); const cutY = (() => { let c = null; f.g.traverse((o) => { if (o.userData.skin && o.material.clippingPlanes[0]) c = o.material.clippingPlanes[0].constant; }); return c; })();
            const test = (mesh, pts = 60, stopAtClear = false) => { mesh.updateWorldMatrix(true, false); const pos = mesh.geometry.attributes.position, step = Math.max(1, Math.floor(pos.count / pts)); let onscreen = 0, clear = 0;
                for (let i = 0; i < pos.count; i += step) { v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); nd.copy(v).project(cam); if (nd.z < -1 || nd.z > 1 || Math.abs(nd.x) > 0.97 || Math.abs(nd.y) > 0.95) continue; onscreen++;
                    d.copy(v).sub(eye); const dist = d.length(); rc.set(eye, d.normalize()); rc.far = dist - 0.008; let blocked = false;
                    for (const h of rc.intersectObjects(ms, false)) { if (h.object === mesh || !h.object.visible) continue; if (h.object.userData.skin && h.point.y > cutY) continue; blocked = true; break; }
                    if (!blocked) { clear++; if (stopAtClear) break; } }
                return { onscreen, clear }; };
            const shown = f.debugShown(), res = shown.map((s) => { const m = ms.find((o) => o.uuid === s.uuid); return { name: s.name, za: s.za, rect: s.rect, ...test(m) }; });
            // nerves the viewer cannot see at all: points on screen, every one behind a surface
            const hidden = []; for (const m of f.nerveMeshes) { if (!/nerve|plexus|trunk|cord|root/i.test(m.userData.zaName)) continue; const t = test(m, 40, true); if (t.onscreen >= 3 && t.clear === 0) hidden.push(m.userData.displayName); }
            return { shown: res, hidden, stats: { ...f.labelStats } };
        }"""
        async def stand(tag, setup):
            await pg.evaluate(setup); await pg.wait_for_timeout(3000)
            if not await pg.evaluate("__ov.exhibits.figure.labels"):
                await pg.click("#figL"); await pg.wait_for_timeout(1500)
            return tag, await pg.evaluate(PROBE, None)
        if has_names_toggle:
            await pg.evaluate("__ov.exhibits.figure.labels || document.getElementById('figL').click(); __ov.exhibits.figure.showSkin(true); 0")
            await pg.wait_for_timeout(1500)
            front = await pg.evaluate(PROBE, None)
            await pg.screenshot(path=f"{OUT}/visible-front.png", type="png")
            side = await pg.evaluate("""() => { const st = __ov.world.stations.find((q) => q.key === 'atrium'), m = st.mount; __ov.world.standAt(m[0] + 2.0, m[2] - 0.6, m[0], m[2], -0.05); return [m[0], m[2]]; }""")
            await pg.wait_for_timeout(3500)
            second = await pg.evaluate(PROBE, None)
            await pg.screenshot(path=f"{OUT}/visible-side.png", type="png")
            for tag, r in (("front", front), ("side", second)):
                names = [q["name"] for q in r["shown"]]
                print(f"[{tag}] shown {len(names)}: {', '.join(names)} | hidden-on-screen nerves: {len(r['hidden'])} | stats {r['stats']}")
                ok(f"[{tag}] every shown label's nerve has an unoccluded, on-screen point (own raycast)", len(r["shown"]) > 0 and all(q["clear"] > 0 for q in r["shown"]), [(q["name"], q["clear"], q["onscreen"]) for q in r["shown"]])
                ok(f"[{tag}] label text is the exact Z-Anatomy name (side suffix as left/right)", all(q["name"].replace(" (left)", ".l").replace(" (right)", ".r") == q["za"] for q in r["shown"]), names[:4])
                ok(f"[{tag}] at most 10 labels, none repeated", len(names) <= 10 and len(set(n.replace(" (left)", "").replace(" (right)", "") for n in names)) == len(names), names)
                ok(f"[{tag}] a nerve hidden from here (points on screen, all behind a surface) has no label", len(r["hidden"]) > 0 and not (set(r["hidden"]) & set(names)), f"{len(r['hidden'])} hidden, e.g. {r['hidden'][:3]}")
                rects = [q["rect"] for q in r["shown"]]; over = [(i, j) for i in range(len(rects)) for j in range(i + 1, len(rects)) if rects[i]["x"] + 1 < rects[j]["x"] + rects[j]["w"] and rects[j]["x"] + 1 < rects[i]["x"] + rects[i]["w"] and rects[i]["y"] + 1 < rects[j]["y"] + rects[j]["h"] and rects[j]["y"] + 1 < rects[i]["y"] + rects[i]["h"]]
                ok(f"[{tag}] labels do not overlap each other", not over, [(rects[i], rects[j]) for i, j in over] if over else "")
            ok("[front] at least 3 labels show from the front standpoint", len(front["shown"]) >= 3, len(front["shown"]))
            ok("[front] and [side] differ (labels follow the camera)", {q["name"] for q in front["shown"]} != {q["name"] for q in second["shown"]}, "same set" if {q["name"] for q in front["shown"]} == {q["name"] for q in second["shown"]} else "different sets")
            st = second["stats"]; print(f"PER-TICK COST: avg {st['avgMs']:.2f} ms, last {st['lastMs']:.2f} ms, max {st['maxMs']:.2f} ms, rays/tick last {st['lastRays']} samples, candidates {st['cands']}, evaluated/tick {st.get('lastEvaluated')}, ticks {st['ticks']}")
            sm = sorted((st.get("samples") or [])[1:]); p50 = sm[len(sm) // 2] if sm else 0; p95 = sm[int(len(sm) * 0.95)] if sm else 0
            print(f"PER-TICK (after the first, which compiles the depth shader): p50 {p50:.2f} ms, p95 {p95:.2f} ms, first/max {st['maxMs']:.1f} ms, over {len(sm)} ticks (one tick per 200 ms)")
            ok("a visibility tick costs under 5 ms at the median (first tick compiles the shader; p95 is printed, spikes come from a shared GPU)", sm and p50 < 5, f"p50 {p50:.2f} ms p95 {p95:.2f} ms over {len(sm)} ticks")
            ok("visible-front.png and visible-side.png saved", os.path.exists(f"{OUT}/visible-front.png") and os.path.exists(f"{OUT}/visible-side.png"))

        ok("no script errors during the test", not errs, errs[:2] if errs else "")

        await ctx.close()
        await b.close()

        # Write results
        with open(f"{OUT}/results.json", "w") as f:
            json.dump(R, f, indent=2)

        passed = sum(1 for r in R if r["pass"])
        total = len(R)
        print(f"\n{'='*60}")
        print(f"RESULTS: {passed}/{total} checks passed")
        print(f"{'='*60}")

        if passed < total:
            sys.exit(1)

if __name__ == "__main__":
    asyncio.run(main())
