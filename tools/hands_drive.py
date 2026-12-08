"""hands_drive.py: shared steps for the checks and the evidence capture of the syringe task (draw up, label, push at the
IV port). Everything goes through the real UI of the running game; what is test setup is said where it happens.

   from hands_drive import Session
   with sync_playwright() as p:
       s = Session(p, port, acc, "phone", 390, 844, dpr=3, mobile=True); s.open_case(); s.worktop(); s.draw("Propofol", 200) ...

Emulation only: a Chrome window on this computer at a phone's or tablet's size with touch emulation. Not a real device."""
import json
import drug_ui
from auth_setup import ensure_account

WORLD = "window.__ov && __ov.world && __ov.places && __ov.periop && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
KIT = "__ov.periop.kits.find(q => q.name === 'drugs')"; SHOW = KIT + ".show"; H = "#caseHud"
DEVICES = {      # tag: (width, height, device pixel ratio, touch)
    "desktop": (1440, 900, 1, False), "desktop-wide": (1920, 1080, 1, False),
    "tablet-portrait": (820, 1180, 2, True), "tablet-landscape": (1180, 820, 2, True),
    "phone-portrait": (390, 844, 3, True), "phone-landscape": (844, 390, 3, True),
}
# what the engine, the case's record and the syringe say about one syringe (by id), read at the same moment
REC = """(sid) => { const C = __ov.periop.case, s = C.syringes.find(q => q.id === sid), kit = __ov.periop.kits.find(q => q.name === 'drugs'), row = kit.state().rows.find(r => r.id === sid);
  const eng = C.runner.log.filter(e => e.meta && e.meta.action === 'drug' && e.meta.drug === (s.engineName || s.drug)).reduce((a, e) => a + e.meta.doseMg, 0);
  const rec = C.given.filter(g => g.sid === sid).reduce((a, g) => a + g.totalMg, 0);
  return { sid, drug: s.drug, totalMg: s.totalMg, mgPerMl: s.mgPerMl, volMl: s.volMl, syringeMl: s.syringeMl, givenMg: +s.givenMg.toFixed(4), pushes: s.pushes.length, recordMg: +rec.toFixed(4), engineMg: +eng.toFixed(4), row, say: C.lastSay, simTime: C.runner.simTime }; }"""


class Session:
    def __init__(self, p, port, acc, tag, w, h, dpr=1, mobile=False, reduced=False, prefs=None, video_dir=None, query="", scale=None):
        self.tag, self.w, self.h, self.mobile, self.errs, self.glb = tag, w, h, mobile, [], []
        self.base = f"http://127.0.0.1:{port}/world/"; self.acc = acc; self.query = query
        self.b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
        kw = dict(viewport={"width": w, "height": h}, device_scale_factor=scale or dpr, is_mobile=mobile, has_touch=mobile, service_workers="block", reduced_motion="reduce" if reduced else "no-preference")
        if video_dir: kw.update(record_video_dir=video_dir, record_video_size={"width": w, "height": h})
        self.ctx = self.b.new_context(**kw); self.pg = pg = self.ctx.new_page()
        pg.on("pageerror", lambda e: self.errs.append(str(e)[:300]))
        pg.on("console", lambda m: self.errs.append("console: " + m.text[:300]) if (m.type == "error" and "404" not in m.text and "501" not in m.text) or (m.type == "warning" and "hands" in m.text) else None)
        pg.on("request", lambda r: self.glb.append(r.url) if "/models/hands/" in r.url and r.url.endswith(".glb") else None)
        self.prefs = dict({} if mobile else {"mouseLook": False}, **(prefs or {}))      # desktop: a click lands where the pointer is

    # ---- reading
    def ev(self, js, arg=None): return self.pg.evaluate(js, arg) if arg is not None else self.pg.evaluate(js)
    def st(self): return self.ev(SHOW + ".state()")
    def ms(self): return self.ev(SHOW + ".measure()")
    def kit(self): return self.ev(KIT + ".state()")
    def where(self, i): return self.ev("(i) => __ov.hands.where(i)", i)
    def rec(self, sid="s1"): return self.ev(REC, sid)
    def wait(self, ms): self.pg.wait_for_timeout(ms)
    def shot(self, path, **kw): self.pg.screenshot(path=path, **({"type": "jpeg", "quality": 90} if path.endswith(".jpg") else {}), **kw)

    # ---- acting
    def press_at(self, i, settle=700):
        q = self.where(i); self.pg.mouse.move(q["x"], q["y"]); self.wait(250)
        if self.mobile: self.pg.touchscreen.tap(q["x"], q["y"])
        else: self.pg.mouse.click(q["x"], q["y"])
        self.wait(settle); return q

    def hold_down(self, q):
        """Begin a press-and-hold at a screen point. Desktop: the mouse (moved there first, so the pointer is seen). Phone and
        tablet: a TOUCH (CDP Input.dispatchTouchEvent touchStart) with no hover before it, as on a real touch screen."""
        if self.mobile:
            if not getattr(self, "cdp", None): self.cdp = self.ctx.new_cdp_session(self.pg)
            self.cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": q["x"], "y": q["y"]}]})
        else: self.pg.mouse.move(q["x"], q["y"]); self.wait(300); self.pg.mouse.down()

    def hold_up(self):
        if self.mobile: self.cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        else: self.pg.mouse.up()

    def open_case(self, start=True):
        """Test setup: the throwaway account, a fresh save, a character, sound off. Then the app's own direct route to a running
        case in the operating room: ?go=bay1, "Go without a plan, as practice", "With the step list"."""
        ensure_account(self.base.split("/world/")[0], self.acc)      # test setup over HTTP, so the page's own sign-in is not answered 401 (tools/auth_setup.py)
        pg = self.pg; pg.goto(self.base + "blank.html")
        pg.evaluate("""async ([u, p, prefs]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
          const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'scrubs', colour: 'teal' }; st.game.prefs = Object.assign(st.game.prefs || {}, prefs); s.save(st); localStorage.setItem('overlord_world_mute', '1');
          for (const k of Object.keys(localStorage)) if (k.startsWith('overlord.careplan.v1.') || k === 'overlord.student.session.v1') localStorage.removeItem(k); }""", [self.acc["username"], self.acc["password"], self.prefs])
        pg.goto(self.base + "?go=bay1" + self.query); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=30000); self.wait(2000)
        pg.click('#wPlace [data-m="skip"]'); pg.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); self.wait(1500)
        if start: pg.click(f'{H} [data-start="list"]'); self.wait(1200)      # start=False: the patient is on the table and the clock has not started (tools/xr_check.py starts it from inside the session)
        return self.ev(f"(() => {{ const s = {SHOW}; return s ? s.state() : null; }})()")

    def worktop(self): self.pg.click(f'{H} [data-view="worktop"]'); self.wait(1500)

    def draw(self, drug="Propofol", amt="200", unit="mg"):
        pg = self.pg; pg.click(f'{H} [data-tab="drugs"]'); self.wait(250)      # the Drugs tab opens the drug drawer (world/js/drug_drawer.js)
        for q in drug_ui.draw_taps(drug, amt, unit): pg.click(q)      # its tile, the dose on the keypad, the unit, "Draw up and label only": the syringe goes to the worktop for the hands

    def wait_stage(self, stage, timeout=9000): self.pg.wait_for_function(SHOW + f".state().stage === '{stage}'", timeout=timeout)
    def wait_gone(self, timeout=12000): self.pg.wait_for_function(SHOW + ".state().stage === 'none' && !" + SHOW + ".state().shown.R && !" + SHOW + ".state().shown.L", timeout=timeout)

    def panel_top(self):
        return self.ev("(() => { const r = document.getElementById('caseHud').getBoundingClientRect(), c = document.querySelector('.hheld:not([hidden])'); return r.width > innerWidth * 0.7 ? Math.min(r.top, c ? c.getBoundingClientRect().top : 1e9) : innerHeight; })()")

    def face(self, thing_id):
        """Test setup, narrow screens: at the Machine stand the tray can be outside the open picture; turn to face a thing."""
        w0 = self.where(thing_id)
        if w0["x"] < 20 or w0["x"] > self.w - 20 or w0["y"] > self.panel_top() - 10 or w0["y"] < 10:
            self.ev("(a) => __ov.world.standLook(__ov.world.P.x, __ov.world.P.z, a)", w0["at"]); self.wait(900); return True
        return False

    def to_arm(self):
        """Test setup: stand beside the patient's right arm looking at the IV port (walking is checked by movement_check.py)."""
        port = self.where("ivport")["at"]; top = self.panel_top()
        for dy in (0, 0.15, 0.3, 0.45, 0.6):
            self.ev("([a, dy]) => __ov.world.standLook(a[0] - 0.5, a[2] + 0.15, [a[0], a[1] - dy, a[2]])", [port, dy]); self.wait(900)
            if self.where("ivport")["y"] < top - 40: break
        return port

    def close(self):
        v = self.pg.video; self.ctx.close(); self.b.close(); return v.path() if v else None


def results(R, out_path, what):
    n = sum(1 for r in R if r["pass"]); print(f"\n{n} of {len(R)} {what} pass"); json.dump(R, open(out_path, "w"), indent=1); return n == len(R)
