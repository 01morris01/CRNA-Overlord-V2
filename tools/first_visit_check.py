"""first_visit_check.py: what a new student is shown on arrival, and four small truths.

     OVERLORD_PORT=8201 OVERLORD_DATA=/some/empty/dir node server/overlord-server.mjs
     uv run --with playwright python3 tools/first_visit_check.py OUT_DIR tools/test-account.example.json 8201

Roadmap J7 (docs/pilot/JOURNEY.md D7) and defects D12, D14, D16. A fresh account each run, real typing, clicks and keys.
  J7   on first arrival a card shows the controls for a keyboard and mouse (and, on a touch screen, for thumbs) and offers
       "See a patient"; it does not take the keys or the camera; the goal line offers a patient from the start; R turns right
       and Q turns left; "See a patient" leads to a bay with a patient in it; the card does not come back on the next visit
       and Settings can bring it back
  D14  the collection and the record say where they are kept as it really is for this server (on the server, not "in this browser")
  D16  reloading in the middle of a case asks first; with no case running it does not
  D12  the regional narration plays every line to its end with sound on (no recording is stopped before it finishes)
Page internals are read to confirm results; the one line marked "test setup" uses a page function to skip a walk.
Exit code 0 only when every check passes."""
import sys, os, json, time, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pilot_journey_check import sign_in, api, WORLD
from walk_common import STATE, ang

def main():
    from playwright.sync_api import sync_playwright
    OUT = sys.argv[1]; ACC = dict(json.load(open(sys.argv[2]))); PORT = sys.argv[3] if len(sys.argv) > 3 else "8201"
    ORIGIN = f"http://127.0.0.1:{PORT}"; B = ORIGIN + "/world/"; os.makedirs(OUT, exist_ok=True); R = []
    # Where registration is closed the account (and a second one, "second") was issued on the server beforehand (tools/ops/release_candidate.py); use them as they are.
    if ACC.get("issued"): ACC2 = dict(ACC.get("second") or ACC)
    else: ACC["username"] = ACC["username"] + "-first-" + time.strftime("%m%d%H%M%S"); ACC2 = dict(ACC, username=ACC["username"] + "-t")
    def ok(name, cond, detail=""):
        R.append({"pass": bool(cond), "check": name, "detail": str(detail)[:500]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:360] if detail else ""), flush=True); return bool(cond)
    synced = api(ORIGIN, "/api/sync/health")[1].get("sync") is True
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"])
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, service_workers="block"); pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" else None)
        secs, err = sign_in(pg, B, ACC, create=True, name="Newcomer")
        if not ok("a new account walks in", secs is not None, err): sys.exit(1)
        pg.wait_for_function("__ov.periop", timeout=120000); pg.evaluate("__ov.periop.ready"); pg.wait_for_timeout(1200)
        # ---- J7
        card = pg.evaluate("(() => { const c = document.getElementById('wWelcome'); if (!c) return null; const r = c.getBoundingClientRect(); return { text: c.textContent.replace(/\\s+/g, ' '), inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, routes: [...c.querySelectorAll('[data-w]')].map((x) => x.dataset.w) }; })()"); pg.screenshot(path=f"{OUT}/first-visit-01-card.png")
        t = (card or {}).get("text", "")
        ok("J7: on first arrival a card is on screen, whole, with the keyboard and mouse controls", bool(card) and card["inView"] and all(k in t for k in ["W A S D", "Mouse", "click the picture once", "Q and R", "open what you are standing at", "Esc"]), t.replace("\n", " ")[:300])
        ok("J7: the card also holds the touch controls, and offers 'See a patient' first", "Left thumb" in t and "Right thumb" in t and (card or {}).get("routes", [None, None])[1] == "patient" and "See a patient" in t, (card or {}).get("routes"))
        goal = pg.evaluate("(() => { const g = document.getElementById('wGoal'); return { hidden: g.hidden, text: g.innerText, alt: !!g.querySelector('[data-alt]'), go: !!g.querySelector('[data-go]') }; })()")
        ok("J7: the goal line is still shown beside the card and offers a patient from the start, as well as the plinth", not goal["hidden"] and goal["alt"] and goal["go"] and "see a patient" in goal["text"].lower() and "plinth" in goal["text"].lower(), goal["text"].replace("\n", " "))
        st = lambda: pg.evaluate(STATE)
        def key(k, ms=600): a = st(); pg.keyboard.down(k); pg.wait_for_timeout(ms); pg.keyboard.up(k); pg.wait_for_timeout(250); c = st(); return ang(c["yaw"] - a["yaw"]), math.hypot(c["x"] - a["x"], c["z"] - a["z"])
        dq, mq = key("KeyQ"); dr, mr = key("KeyR"); dw, mw = key("KeyW", 500)
        ok("J7: with the card open the keys still work: Q turns left, R turns right, W walks", dq > 0.6 and dr < -0.6 and mq < 0.05 and mr < 0.05 and mw > 0.4 and abs(dw) < 0.02, f"Q {math.degrees(dq):.0f} deg, R {math.degrees(dr):.0f} deg, W {mw:.2f} m")
        ok("J7: the card is still there after walking (it does not vanish on the first key)", pg.evaluate("!!document.getElementById('wWelcome')"))
        pg.click('#wWelcome [data-w="patient"]'); pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=15000); pg.wait_for_timeout(1000)
        at = pg.evaluate("({ room: __ov.world.room, text: document.getElementById('wPlace').innerText.slice(0, 200), card: !!document.getElementById('wWelcome'), desk: !!document.querySelector('#wPlace [data-m=\"desk\"]'), seen: !!__ov.state.game.progress.sawWelcome })"); pg.screenshot(path=f"{OUT}/first-visit-02-see-a-patient.png")
        ok("J7: 'See a patient' leads to a pre-op bay with a patient and the chart button; the card is gone and remembered as seen", at["room"] == "preop" and at["desk"] and not at["card"] and at["seen"] and "BAY" in at["text"].upper(), json.dumps(at)[:260])
        pg.keyboard.press("Escape"); pg.wait_for_timeout(2600)
        # ---- D14
        pg.evaluate("__ov.world.open('collection')"); pg.wait_for_function("!document.getElementById('wPlace').hidden && document.getElementById('wPlace').innerText.includes('Your collection')", timeout=15000); col = pg.inner_text("#wPlace"); pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
        pg.click("#mark"); pg.click('#menu [data-m="record"]'); pg.wait_for_function("!document.getElementById('wPlace').hidden && document.getElementById('wPlace').innerText.includes('Your record')", timeout=15000); rec = pg.inner_text("#wPlace"); pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
        want = "on this institute" if synced else "in this browser only"
        ok("D14: the collection and the record say where they are kept as it really is on this server", want in col and want in rec and "Kept in this browser under your account" not in col, f"server keeps accounts: {synced}; collection: ...{col[-230:]!r}")
        # ---- the card does not come back; Settings brings it back
        pg.goto(B); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_function("__ov.periop", timeout=60000); pg.evaluate("__ov.periop.ready"); pg.wait_for_timeout(1500)
        again = pg.evaluate("!!document.getElementById('wWelcome')"); pg.click("#mark"); pg.click('#menu [data-m="settings"]'); pg.wait_for_timeout(600); pg.click("#sHelp"); pg.wait_for_timeout(500)
        ok("J7: the card does not come back on the next visit, and Settings brings it back", not again and pg.evaluate("!!document.getElementById('wWelcome')"))
        pg.click('#wWelcome [data-w="close"]'); pg.wait_for_timeout(300)
        # ---- D16
        dialogs = []; mode = {"accept": False}
        def on_dialog(d): dialogs.append(d.type); (d.accept() if mode["accept"] else d.dismiss())
        pg.on("dialog", on_dialog)
        pg.evaluate("__ov.places.close()"); pg.reload(); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_function("__ov.periop", timeout=60000); pg.evaluate("__ov.periop.ready"); pg.wait_for_timeout(1200)
        ok("D16: with no case running, a reload does not ask anything", dialogs == [], dialogs)
        pid = pg.evaluate("__ov.periop.bays.find((id) => id && __ov.periop.offer(id).kind === 'case')"); n = pg.evaluate("(id) => __ov.periop.bays.indexOf(id) + 1", pid)
        pg.evaluate("(n) => __ov.world.open('bay' + n)", n); pg.wait_for_timeout(900)      # test setup: stand at the bay without the walk
        pg.click('#wPlace [data-m="skip"]'); pg.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); pg.wait_for_timeout(800)
        pg.click('#caseHud [data-start="list"]'); pg.wait_for_timeout(900); pg.click('#caseHud [data-a="ppe"]'); pg.wait_for_timeout(400)
        try: pg.reload(timeout=6000)
        except Exception: pass
        pg.wait_for_timeout(800); still = pg.evaluate("!!(window.__ov && __ov.periop && __ov.periop.case && __ov.periop.run.started)")
        ok("D16: reloading in the middle of a case asks first, and staying keeps the case", dialogs == ["beforeunload"] and still, f"dialogs {dialogs}; case still running {still}")
        pg.click("#caseHud [data-end]"); pg.wait_for_function("!document.getElementById('wPlace').hidden && document.getElementById('wPlace').innerText.toLowerCase().includes('debrief')", timeout=20000); pg.wait_for_timeout(500)
        n0 = len(dialogs); mode["accept"] = True; pg.reload(); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_function("__ov.periop", timeout=60000); pg.evaluate("__ov.periop.ready"); pg.wait_for_timeout(1000)
        ok("D16: once the case has ended and is recorded, a reload is not held up", len(dialogs) == n0 and pg.evaluate("(id) => !!(__ov.state.game.or.cases[id])", pid), dialogs)
        # ---- D12: every regional narration line plays to its end
        pg.add_init_script("""(() => { const cut = (window.__cuts = []), pause = HTMLMediaElement.prototype.pause, play = HTMLMediaElement.prototype.play; window.__played = [];
          HTMLMediaElement.prototype.play = function () { if (/audio\\/narration\\//.test(this.src) && !this.__seen) { this.__seen = true; window.__played.push(this); } return play.apply(this, arguments); };
          HTMLMediaElement.prototype.pause = function () { if (/audio\\/narration\\//.test(this.src) && !this.ended && this.duration && this.currentTime > 0 && this.currentTime < this.duration - 0.05) cut.push({ file: this.src.split('/').pop(), at: +this.currentTime.toFixed(2), of: +this.duration.toFixed(2) }); return pause.apply(this, arguments); }; })()""")
        pg.goto(B + "?go=regional&mode=r-intro"); pg.wait_for_function("document.body.dataset.screen === 'hall' && document.getElementById('veil').classList.contains('off')", timeout=180000); pg.wait_for_timeout(2500)
        lines = pg.evaluate("import('/world/data/regional.js').then((m) => m.NARRATION.length)")
        if pg.inner_text('[data-act="nplay"]').strip().lower() != "pause": pg.click('[data-act="nplay"]')      # the explanation starts by itself on a first visit; press Play only if it has not
        t0 = time.time()
        try: pg.wait_for_function("(n) => window.__played.length >= n && window.__played.every((a) => a.ended)", arg=lines, timeout=200000)
        except Exception: pass
        pg.wait_for_timeout(1500)
        res = pg.evaluate("({ cuts: window.__cuts, played: window.__played.map((a) => ({ file: a.src.split('/').pop(), ended: a.ended, dur: +a.duration.toFixed(2), muted: a.muted })) })"); pg.screenshot(path=f"{OUT}/first-visit-03-narration.png")
        ok(f"D12: all {lines} regional narration lines started with sound on and played to their end; none was stopped part-way", len(res["played"]) == lines and all(q["ended"] and not q["muted"] for q in res["played"]) and not res["cuts"], f"{round(time.time() - t0)} s; stopped early: {res['cuts']}; first line {res['played'][:1]}")
        ok("no console errors on the way", not errs, errs[:4])
        ctx.close()
        # ---- the same card on a touch screen
        ctx = b.new_context(viewport={"width": 820, "height": 1180}, device_scale_factor=2, has_touch=True, is_mobile=True, service_workers="block"); pg = ctx.new_page()
        secs, err = sign_in(pg, B, ACC2, create=True, name="Tablet"); pg.wait_for_function("__ov.periop", timeout=120000); pg.wait_for_timeout(1500)
        c2 = pg.evaluate("(() => { const c = document.getElementById('wWelcome'); if (!c) return null; const r = c.getBoundingClientRect(), s = document.getElementById('stick').getBoundingClientRect(), first = c.querySelector('.keys dt'); return { first: first && first.innerText, inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, overStick: !(r.bottom <= s.top || r.top >= s.bottom || r.right <= s.left || r.left >= s.right), text: c.innerText.slice(0, 200) }; })()"); pg.screenshot(path=f"{OUT}/first-visit-04-touch.png")
        ok("J7: on a touch screen the card leads with the thumb controls, fits the screen and does not cover the walking stick", bool(c2) and c2["first"] == "Left thumb" and c2["inView"] and not c2["overStick"], json.dumps(c2)[:260])
        ctx.close(); b.close()
    n = sum(1 for r in R if r["pass"]); json.dump({"passed": n, "total": len(R), "results": R}, open(f"{OUT}/first-visit-results.json", "w"), indent=1)
    print(f"\n{n} of {len(R)} checks pass"); sys.exit(0 if n == len(R) else 1)

if __name__ == "__main__":
    main()
