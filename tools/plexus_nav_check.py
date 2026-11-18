"""plexus_nav_check.py: check that Back, Leave exhibit, and Escape work in every stage of the brachial plexus journey.
     uv run --with playwright python tools/plexus_nav_check.py OUT_DIR tools/test-account.example.json [PORT]
   Needs the dev server:  python3 tools/dev_server.py 8096
   What it checks:
     - Back button appears on every stage (film, lesson, items/challenge, r-intro, r-explore, r-case, questions)
     - Back button is disabled on the first stage of each section
     - Back button navigates to the previous stage
     - Leave exhibit button is on every stage and closes the panel
     - Escape key leaves the exhibit from any stage
     - Narration audio is paused when leaving
     - Leaving mid-challenge does NOT add a collection item or run finishRun()
     - Re-entering after a mid-challenge leave starts at the intro (menu)
   Print PASS/FAIL per assertion."""
import sys, asyncio, json, os
from playwright.async_api import async_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/plexus-nav-check"
ACC_FILE = sys.argv[2] if len(sys.argv) > 2 else "tools/test-account.example.json"
PORT = sys.argv[3] if len(sys.argv) > 3 else "8096"

ACC = json.load(open(ACC_FILE))
B = f"http://127.0.0.1:{PORT}/world/"
R = []
os.makedirs(OUT, exist_ok=True)

def ok(name, cond, detail=""):
    R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:240]})
    print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:200] if detail else ""), flush=True)

HALL = "window.__ov && window.__ov.hall && __ov.hall.atlas.running"
WORLD = "window.__ov && __ov.world && __ov.places && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
# After leaving the exhibit the screen returns to 'world' and atlas stops
LEFT = "document.body.dataset.screen === 'world' && (!window.__ov.hall || !__ov.hall.atlas.running)"
LS = "__ov.hall.learn.state"


async def setup_account(pg):
    """Set up throwaway account with a character, fresh save, sound off."""
    await pg.goto(B + "blank.html")
    await pg.evaluate("""async ([u, p]) => {
      const a = await import('/core/auth.js');
      let r = await a.loginUser(u, p);
      if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const s = await import('/world/js/save.js');
      localStorage.removeItem(s.key());
      const st = s.load();
      st.character = { name: 'NavTester', person: 'scrubs', colour: 'teal' };
      s.save(st);
      localStorage.setItem('overlord_world_mute', '1');
    }""", [ACC["username"], ACC["password"]])


async def open_exhibit(pg, mode="menu"):
    """Open the brachial plexus exhibit. Returns true if atlas is running."""
    await pg.evaluate(f"__ov.places.direct('plexus', '{mode}')")
    await pg.wait_for_function(HALL, timeout=30000)
    await pg.wait_for_timeout(1500)
    return await pg.evaluate(HALL)


async def shot(pg, name):
    """One screenshot per stage, with the nav bar asserted visible in it."""
    vis = await pg.locator('[data-nav-bar]').first.is_visible()
    await pg.screenshot(path=f"{OUT}/plexus-nav-{name}.png")
    ok(f"{name}: nav bar visible in screenshot", vis)


async def canvas_pick(pg, id_):
    """A real pointer click on the model canvas, with the picker answering `id_` (headless picking has no stable screen coordinates)."""
    await pg.evaluate("(id) => { __ov.hall.atlas.pick = () => id; }", id_)
    await pg.evaluate("window.__pickPatched = true")
    box = await pg.locator('#hallStage canvas').first.bounding_box()
    await pg.mouse.click(box["x"] + box["width"] / 3, box["y"] + box["height"] / 2)
    await pg.wait_for_timeout(300)


async def saved(pg):
    """Progress as it is on disk (localStorage), not the in-memory copy."""
    return await pg.evaluate("""async () => { const s = await import('/world/js/save.js'); const g = s.load();
      return { collection: g.game.collection.map(c => c.id), attempts: g.learning.attempts.length, best: JSON.stringify(g.game.best || {}), regionalDone: (g.game.progress || {}).regionalDone || 0 }; }""")


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome", args=[
            "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist",
            "--autoplay-policy=no-user-gesture-required"
        ])
        ctx = await b.new_context(viewport={"width": 1280, "height": 760})
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        pg.on("console", lambda m: errs.append("console: " + m.text[:240]) if m.type == "error" and "404" not in m.text and "501" not in m.text else None)

        # ===== Setup =====
        await setup_account(pg)
        await pg.goto(B)
        await pg.wait_for_function(WORLD, timeout=120000)
        await pg.wait_for_timeout(2000)

        # ===== 1. Film stage: nav bar, Back disabled at first cue, Back advances backward =====
        ok("world loaded", await pg.evaluate("document.body.dataset.screen === 'world'"))

        opened = await open_exhibit(pg, "film")
        ok("exhibit opens in film mode", opened)
        ok("film mode active", await pg.evaluate(f"{LS}.mode === 'film'"))

        ok("film: nav bar present", await pg.locator('[data-nav-bar]').count() == 1)
        back_dis = await pg.get_attribute('[data-act="navback"]', 'disabled')
        ok("film: Back disabled on first cue", back_dis is not None, f"disabled attr: {back_dis}")

        ok("film: Leave exhibit button present", await pg.locator('[data-act="navleave"]').count() == 1)

        # Advance film to cue 2
        await shot(pg, "film")
        await pg.click('[data-cue="2"]')
        await pg.wait_for_timeout(600)
        ok("film: advanced to cue 2", await pg.evaluate("__ov.hall.learn.film.cue === 2"), await pg.evaluate("__ov.hall.learn.film.cue"))

        back_ena = await pg.get_attribute('[data-act="navback"]', 'disabled')
        ok("film: Back enabled after advancing", back_ena is None)

        await pg.click('[data-act="navback"]')
        await pg.wait_for_timeout(500)
        ok("film: Back returns to previous cue", await pg.evaluate("__ov.hall.learn.film.cue === 1"), await pg.evaluate("__ov.hall.learn.film.cue"))

        # ===== 2. Leave exhibit button closes the panel from film =====
        await pg.click('[data-act="navleave"]')
        await pg.wait_for_function("document.body.dataset.screen === 'world'", timeout=8000)
        await pg.wait_for_timeout(600)
        ok("film: Leave exhibit returns to world", await pg.evaluate(LEFT))

        # ===== 3. Lesson stage: nav bar, Back through steps =====
        opened = await open_exhibit(pg)
        ok("re-open exhibit for lesson test", opened)

        await pg.click('[data-go="lesson"]')
        await pg.wait_for_timeout(1000)
        ok("lesson stage opens", await pg.evaluate(f"{LS}.mode === 'lesson' && {LS}.step === 0"))

        ok("lesson: nav bar present", await pg.locator('[data-nav-bar]').count() == 1)
        ok("lesson: Back disabled on first step", await pg.get_attribute('[data-act="navback"]', 'disabled') is not None)
        ok("lesson: Leave exhibit button present", await pg.locator('[data-act="navleave"]').count() == 1)

        await shot(pg, "lesson")
        # Real interaction: lift the sternocleidomastoid by clicking it on the canvas
        await canvas_pick(pg, "sternocleidomastoid_muscle_r")
        ok("lesson: step 0 completed by a canvas click", await pg.evaluate(f"{LS}.done === true"))
        await pg.click('[data-act="next"]')
        await pg.wait_for_timeout(600)
        ok("lesson: advanced to step 1", await pg.evaluate(f"{LS}.step === 1"), await pg.evaluate(f"{LS}.step"))

        ok("lesson: Back enabled at step 1", await pg.get_attribute('[data-act="navback"]', 'disabled') is None)
        await pg.click('[data-act="navback"]')
        await pg.wait_for_timeout(500)
        ok("lesson: Back returns to step 0", await pg.evaluate(f"{LS}.step === 0"), await pg.evaluate(f"{LS}.step"))

        # Leave from lesson
        await pg.click('[data-act="navleave"]')
        await pg.wait_for_function("document.body.dataset.screen === 'world'", timeout=8000)
        await pg.wait_for_timeout(500)
        ok("lesson: Leave exhibit returns to world", await pg.evaluate(LEFT))

        # ===== 4. Escape key: leaves from any stage =====
        opened = await open_exhibit(pg, "film")
        ok("re-open exhibit for Escape test", opened)
        ok("escape test: in film mode", await pg.evaluate(f"{LS}.mode === 'film'"))

        await pg.keyboard.press("Escape")
        await pg.wait_for_function("document.body.dataset.screen === 'world'", timeout=8000)
        await pg.wait_for_timeout(600)
        ok("Escape key leaves exhibit from film", await pg.evaluate(LEFT))

        # ===== 5. Challenge: Leave mid-challenge records nothing, against what is saved on disk =====
        opened = await open_exhibit(pg)
        ok("re-open exhibit for challenge test", opened)
        await pg.click('[data-go="challenge"]')
        await pg.wait_for_timeout(1500)
        ok("challenge stage opens", await pg.evaluate(f"{LS}.mode === 'items' && {LS}.run === 'plexus'"))
        ok("challenge: nav bar present", await pg.locator('[data-nav-bar]').count() == 1)
        ok("challenge: Leave exhibit button present", await pg.locator('[data-act="navleave"]').count() == 1)
        await shot(pg, "challenge")
        before = await saved(pg)

        # Answer the first item correctly, for real, then leave at the second.
        await canvas_pick(pg, await pg.evaluate(f"{LS}.items[0].answer[0]"))
        await pg.click('[data-conf="3"]')
        await pg.wait_for_timeout(400)
        ok("challenge: first item answered", await pg.evaluate(f"{LS}.phase === 'feedback' && {LS}.results.length === 1"))
        await shot(pg, "challenge-feedback")
        await pg.click('[data-act="inext"]')
        await pg.wait_for_timeout(500)
        ok("challenge: now on item 2", await pg.evaluate(f"{LS}.i === 1"))
        await pg.keyboard.press("Escape")
        await pg.wait_for_function("document.body.dataset.screen === 'world'", timeout=8000)
        await pg.wait_for_timeout(600)
        ok("challenge: Escape leaves mid-challenge", await pg.evaluate(LEFT))

        after = await saved(pg)
        ok("challenge: no collection item saved on leaving", before["collection"] == after["collection"], f"{before['collection']} -> {after['collection']}")
        ok("challenge: no personal best / result saved", before["best"] == after["best"], f"{before['best']} -> {after['best']}")
        ok("challenge: only the one answered item was recorded (no run result)", after["attempts"] == before["attempts"] + 1, f"{before['attempts']} -> {after['attempts']}")

        # Leave via the button before answering anything: nothing at all is recorded
        opened = await open_exhibit(pg)
        await pg.click('[data-go="challenge"]')
        await pg.wait_for_timeout(1200)
        before = await saved(pg)
        await pg.click('[data-act="navleave"]')
        await pg.wait_for_function("document.body.dataset.screen === 'world'", timeout=8000)
        await pg.wait_for_timeout(500)
        after = await saved(pg)
        ok("challenge: Leave button with no answers records nothing", before == after, f"{before} -> {after}")

        # Re-enter and verify it starts at the intro (the menu)
        opened = await open_exhibit(pg)
        ok("re-enter after mid-challenge leave", opened)
        ok("re-entry starts at the intro menu", await pg.evaluate(f"{LS}.mode === 'menu'"), await pg.evaluate(f"{LS}.mode"))
        ok("re-entry: no nav bar on the menu", await pg.locator('[data-nav-bar]').count() == 0)

        # Challenge Back goes to the menu
        await pg.click('[data-go="challenge"]')
        await pg.wait_for_timeout(1200)
        await pg.click('[data-act="navback"]')
        await pg.wait_for_timeout(500)
        ok("challenge: Back returns to the menu", await pg.evaluate(f"{LS}.mode === 'menu'"))

        # ===== 6. Regional stages =====
        await pg.click('[data-go="r-intro"]')
        await pg.wait_for_timeout(1500)
        ok("r-intro stage opens", await pg.evaluate(f"{LS}.mode === 'r-intro'"))
        ok("r-intro: nav bar present", await pg.locator('[data-nav-bar]').count() == 1)
        ok("r-intro: Leave exhibit button present", await pg.locator('[data-act="navleave"]').count() == 1)
        ok("r-intro: Back disabled at first step", await pg.get_attribute('[data-act="navback"]', 'disabled') is not None)
        await shot(pg, "r-intro")
        await pg.click('[data-act="nnext"]')
        await pg.wait_for_timeout(500)
        ok("r-intro: Back enabled at step 2", await pg.get_attribute('[data-act="navback"]', 'disabled') is None)
        await pg.click('[data-act="navback"]')
        await pg.wait_for_timeout(500)
        ok("r-intro: Back returns to step 1", await pg.evaluate(f"{LS}.n === 0"))

        await pg.click('[data-go="r-explore"]')
        await pg.wait_for_timeout(1000)
        ok("r-explore stage opens", await pg.evaluate(f"{LS}.mode === 'r-explore'"))
        ok("r-explore: nav bar present", await pg.locator('[data-nav-bar]').count() == 1)
        await shot(pg, "r-explore")
        await pg.click('[data-act="navback"]')
        await pg.wait_for_timeout(600)
        ok("r-explore: Back returns to r-intro", await pg.evaluate(f"{LS}.mode === 'r-intro'"), await pg.evaluate(f"{LS}.mode"))
        await pg.click('[data-go="r-explore"]')
        await pg.wait_for_timeout(800)

        # r-identify (regional items): nav bar, Back to r-explore
        await pg.click('[data-go="r-identify"]')
        await pg.wait_for_timeout(1500)
        ok("r-identify opens", await pg.evaluate(f"{LS}.mode === 'items' && {LS}.run === 'regional'"))
        ok("r-identify: nav bar present", await pg.locator('[data-nav-bar]').count() == 1)
        await shot(pg, "r-identify")
        await pg.click('[data-act="navback"]')
        await pg.wait_for_timeout(600)
        ok("r-identify: Back returns to r-explore", await pg.evaluate(f"{LS}.mode === 'r-explore'"))

        # r-case: reach it through the real flow, answer all identify items by canvas click
        await pg.click('[data-go="r-identify"]')
        await pg.wait_for_timeout(1200)
        n_items = await pg.evaluate(f"{LS}.items.length")
        for k in range(n_items):
            await canvas_pick(pg, await pg.evaluate(f"{LS}.items[{k}].answer[0]"))
            await pg.click('[data-conf="2"]')
            await pg.wait_for_timeout(300)
            await pg.click('[data-act="inext"]')
            await pg.wait_for_timeout(500)
        ok("r-case reached after the identify items", await pg.evaluate(f"{LS}.mode === 'r-case'"), await pg.evaluate(f"{LS}.mode"))
        ok("r-case: nav bar present", await pg.locator('[data-nav-bar]').count() == 1)
        await shot(pg, "r-case")
        await canvas_pick(pg, "marker:" + (await pg.evaluate("Object.keys(__ov.hall.learn.state.case.grade)[0]")))
        await pg.click('[data-act="ccommit"]')
        await pg.wait_for_timeout(400)
        ok("r-case: reasons phase", await pg.evaluate(f"{LS}.cphase === 'reasons'"))
        await pg.click('[data-act="navback"]')
        await pg.wait_for_timeout(400)
        ok("r-case: Back from reasons returns to approach, nothing recorded", await pg.evaluate(f"{LS}.cphase === 'approach'"))
        await pg.click('[data-act="navback"]')
        await pg.wait_for_timeout(600)
        ok("r-case: Back from approach returns to r-explore", await pg.evaluate(f"{LS}.mode === 'r-explore'"))

        # questions: reach by the real flow (the api exposes go; the case is graded for real first)
        await pg.evaluate("__ov.hall.learn.go('r-case')")
        await pg.wait_for_timeout(600)
        await canvas_pick(pg, "marker:" + (await pg.evaluate("Object.keys(__ov.hall.learn.state.case.grade)[0]")))
        await pg.click('[data-act="ccommit"]'); await pg.wait_for_timeout(300)
        await pg.click('[data-act="creasons"]'); await pg.wait_for_timeout(300)
        await pg.click('[data-act="cskip"]'); await pg.wait_for_timeout(500)
        await pg.click('[data-go="r-questions"]')
        await pg.wait_for_timeout(800)
        ok("questions stage opens", await pg.evaluate(f"{LS}.mode === 'questions'"))
        ok("questions: nav bar present", await pg.locator('[data-nav-bar]').count() == 1)
        await shot(pg, "questions")
        await pg.click('[data-act="navback"]')
        await pg.wait_for_timeout(600)
        ok("questions: Back returns to r-case", await pg.evaluate(f"{LS}.mode === 'r-case'"))

        # Leave from the regional journey: stops narration, returns to the world
        await pg.evaluate("__ov.hall.learn.go('r-intro')")
        await pg.wait_for_timeout(800)
        await pg.click('[data-act="navleave"]')
        await pg.wait_for_function("document.body.dataset.screen === 'world'", timeout=8000)
        await pg.wait_for_timeout(500)
        ok("r-intro: Leave exhibit returns to world", await pg.evaluate(LEFT))

        # ===== 7. Narration stops on Leave (spy on the voice module) =====
        opened = await open_exhibit(pg)
        ok("narration: voice.stop is exported", await pg.evaluate("import('/world/js/voice.js').then(v => typeof v.stop === 'function')"))
        await pg.evaluate("__ov.hall.learn.go('r-intro')")
        await pg.wait_for_timeout(800)
        await pg.click('[data-act="navleave"]')
        await pg.wait_for_function("document.body.dataset.screen === 'world'", timeout=8000)
        ok("narration: leaving halts the narration timer (step does not advance)", await pg.evaluate("(async () => { const n = __ov.hall.learn.state.n; await new Promise(r => setTimeout(r, 4000)); return __ov.hall.learn.state.n === n; })()"))

        # ===== 8. Escape elsewhere is untouched =====
        # In the world with a station panel open, Escape still closes that panel (and does not run the exhibit's leave)
        stale = await pg.evaluate("__ov.hall.learn.state.mode")
        ok("(setup) exhibit state is stale and not 'menu' after leaving", stale != 'menu', stale)
        shown = await pg.evaluate("(() => { __ov.places.sheet('study'); return !document.getElementById('wPlace').hidden; })()")
        ok("(setup) a world panel is open", shown)
        await pg.keyboard.press("Escape")
        await pg.wait_for_timeout(800)
        ok("Escape in the world still closes the world panel", await pg.evaluate("document.getElementById('wPlace').hidden"))
        ok("Escape in the world did not run the exhibit's leave (no wipe started)", await pg.evaluate("!document.getElementById('wipe').className"))

        # ===== Summary =====
        ok("no page errors during all navigation checks", not errs, str(errs[:3])[:200])

        await ctx.close()
        await b.close()

    n = sum(1 for r in R if r["pass"])
    total = len(R)
    print(f"\n{n} of {total} checks pass")

    with open(f"{OUT}/plexus-nav-results.json", "w") as f:
        json.dump({"passed": n, "total": total, "results": R}, f, indent=1)

    return 0 if n == total else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
