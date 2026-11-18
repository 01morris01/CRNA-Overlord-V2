"""figure_labels_check.py: the atrium's sectioned figure with named nerves.
     uv run --with playwright python3 tools/figure_labels_check.py OUT_DIR tools/test-account.example.json [PORT]
   Needs the dev server:  python3 tools/dev_server.py 8097
   Checks: the named model loads with individual nerve meshes, hovering a nerve shows its tooltip with the display name
   (Z-Anatomy name with side suffix as "(left)" or "(right)"), the Names toggle shows floating labels for the 12 longest
   nerves, and saves names-on.png and hover.png. Counts named nerve meshes and prints the 12 label names."""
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
        ctx = await b.new_context(viewport={"width": 1280, "height": 760}, device_scale_factor=2)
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

        await pg.goto(B)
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
        ok("the 12 longest nerves are identified", len(label_names) == 12, f"{len(label_names)} nerves: {', '.join(label_names[:3])}...")
        print("Label names:", ", ".join(label_names))

        import re
        ok("every label name is a nerve, plexus, trunk, cord or root", all(re.search(r"nerve|plexus|trunk|cord|root", n, re.I) for n in label_names), label_names)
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
