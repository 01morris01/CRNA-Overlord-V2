"""credits_view_check.py: the credits must be readable in the running build, by a person, in both of their homes.
     uv run --with playwright python tools/credits_view_check.py OUT_DIR tools/test-account.example.json [PORT]
   Needs the dev server:  python3 tools/dev_server.py 8193
   Checks, with real clicks:
     - world/credits.html shows the required CC BY 3.0 line and every equipment author, without signing in
     - the sign-in screen links to it
     - signed in, the mark opens the menu, "Credits" opens the sheet, and the same line is visible on screen
     - the sheet scrolls to its end and closes with "Step back" """
import sys, asyncio, json, os, re
from playwright.async_api import async_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/credits-check"
ACC = json.load(open(sys.argv[2] if len(sys.argv) > 2 else "tools/test-account.example.json"))
PORT = sys.argv[3] if len(sys.argv) > 3 else "8193"
B = f"http://127.0.0.1:{PORT}/world/"
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
MD = open(os.path.join(ROOT, "assets", "LICENSES.md"), encoding="utf-8").read()
MUST = " ".join(m.strip() for m in re.findall(r"^> (.+)$", MD, re.M))
AUTHORS = [a.split(" (")[0] for a in re.findall(r'^\| "[^|]+\| ([^|]+?) \| https://sketchfab', MD, re.M)]
NEED = ["Lee Perry-Smith", "CC BY 3.0", "Morgan McGuire", "Wasserthal", "Z-Anatomy", "Database Center for Life Science", "TheGiwi", "Nofil.Khan"] + AUTHORS
R = []; os.makedirs(OUT, exist_ok=True)
def ok(name, cond, detail=""):
    R.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:200] if detail else ""), flush=True)
WORLD = "window.__ov && __ov.world && __ov.places && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(args=["--use-angle=metal", "--enable-gpu"]); ctx = await br.new_context(viewport={"width": 1280, "height": 800}); pg = await ctx.new_page()
        # 1. the standalone page, signed out
        await pg.goto(B + "credits.html"); await pg.wait_for_selector("li.credit")
        text = await pg.inner_text("#credits")
        ok("page: required line parts all visible", all(n in text for n in NEED), [n for n in NEED if n not in text])
        ok("page: equipment authors found in the record", len(AUTHORS) >= 13, len(AUTHORS))
        ok("page: licence links present", await pg.locator('#credits a[href^="https://creativecommons.org/licenses/"]').count() >= 15)
        await pg.screenshot(path=f"{OUT}/credits-page.png", full_page=True)
        # 2. the sign-in screen links to it
        await pg.goto(B + "index.html"); await pg.wait_for_selector("#gate:not([hidden])", timeout=30000)
        link = pg.locator('#gate a[href="credits.html"]'); ok("gate: link to the credits is visible", await link.is_visible())
        await link.click(); await pg.wait_for_selector("li.credit"); ok("gate: the link opens the credits", "credits.html" in pg.url)
        # 3. signed in: mark -> Credits
        await pg.goto(B + "blank.html")
        await pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
          const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'CreditsTester', person: 'scrubs', colour: 'teal' }; s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC["username"], ACC["password"]])
        await pg.goto(B + "index.html"); await pg.wait_for_function(WORLD, timeout=90000); await pg.wait_for_timeout(800)
        await pg.click("#mark"); row = pg.locator('#menu [data-m="credits"]'); ok("menu: a Credits row is offered", await row.is_visible())
        await row.click(); await pg.wait_for_selector("#wPlace li.credit", timeout=15000)
        t = await pg.inner_text("#wPlace"); ok("sheet: required names all present", all(n in t for n in NEED), [n for n in NEED if n not in t])
        first = pg.locator("#wPlace li.credit").first; ok("sheet: the Perry-Smith credit is on screen", await first.is_visible() and "Lee Perry-Smith" in await first.inner_text())
        await pg.screenshot(path=f"{OUT}/credits-sheet.png")
        await pg.evaluate("document.getElementById('wPlace').scrollTop = 1e6"); await pg.wait_for_timeout(200)
        x = pg.locator("#wPlace [data-x]"); ok("sheet: Step back reachable at the end", await x.is_visible())
        await x.click(); await pg.wait_for_timeout(300); ok("sheet: closes", await pg.evaluate("document.getElementById('wPlace').hidden"))
        ok("sheet: the wide layout is released", not await pg.evaluate("document.getElementById('wPlace').classList.contains('wide')"))
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); await pg.wait_for_timeout(300); ok("no page errors", not errs, errs)
        await br.close()
    print(f"credits_view_check: {sum(R)} of {len(R)} pass"); sys.exit(0 if all(R) else 1)
asyncio.run(main())
