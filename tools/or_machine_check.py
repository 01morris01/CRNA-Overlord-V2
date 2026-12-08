"""or_machine_check.py: the anesthesia machine, the checkout, the bag and mask and the carts, on an EMULATED phone by touch.
     uv run --with playwright python3 tools/or_machine_check.py OUT_DIR tools/test-account.example.json [PORT]
   Needs a server from the checkout (python3 tools/dev_server.py PORT) or the pilot build.

Why (owner phone test, 28 Nov 2026, TASKS.md row 28): "The anesthesia machine buttons don't work, I can['t] turn up the o2 air or
n20 or anesthesia gasses. There is no bag mask option. I don't see my airway equipment, medications, emergency equipment, no
machine check." Causes found: nothing on the 3D machine could be touched (its knobs only mirrored the engine); the only
controls were typed fields in the case panel's Machine tab, inside a scroll area 50 px tall at 871 x 553 with the first field
below the bottom of the screen; that form had no nitrous oxide, flush, valve or bag; the case layer's bag (C.squeeze) and valve
(C.setApl) had no control at all; no cart in the room could be opened.

Size: Chrome's touch EMULATION at 871 x 553 landscape, DPR 3 (the owner's phone), then 390 x 844 portrait and 1280 x 800 desktop.
Emulation is not a real phone. Touches on the 3D machine are real touch events (CDP Input.dispatchTouchEvent), not script calls;
buttons are tapped with Playwright's touchscreen. Test setup (said where it happens): a fresh save, the patient in bay 1 taken
straight to the room, the step list chosen; standing places are chosen with the case panel's own buttons.

What it checks: each flowmeter, the vaporizer, the valve, the selector and the flush work by touch both on the 3D machine and
in the sheet, and the engine (C.runner.snapshot) and the room's displays (clinical.live) follow; the 3D controls show the
engine's values; the fifteen checkout items are recorded and press the case's own machine-check step; the bag and mask
pre-oxygenate from the flowmeters and squeezes become the engine's own mask ventilation; the airway cart, the drug drawer
and the emergency cart open from the room and from the bar, record what is taken and draw a drug; the debrief shows the
checkout; nothing overflows; no script errors. It checks that this works and is recorded, not how it looks."""
import sys, json, os
from auth_setup import ensure_account
import drug_ui      # the taps a student makes in the drug drawer (world/js/drug_drawer.js)
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8091"; B = f"http://127.0.0.1:{PORT}/world/"; R = []; os.makedirs(OUT, exist_ok=True)
def ok(name, cond, detail=""):
    R.append({"group": "or machine (EMULATED)", "pass": bool(cond), "check": name, "detail": str(detail)[:1200]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:220] if detail else ""), flush=True)
WORLD = "window.__ov && __ov.world && __ov.places && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
FITS = "(sel) => { const e = document.querySelector(sel); if (!e || e.hidden) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1; }"
S = "__ov.periop.case.runner.snapshot()"
MK = "__ov.periop.kits.find(q => q.name === 'orMachine')"
ENG = f"(() => {{ const s = {S}, L = __ov.exhibits.clinical.live; return {{ o2: s.o2Flow, air: s.airFlow, n2o: s.n2oFlow, fio2: +s.fio2.toFixed(3), agent: s.vaporizerAgent, dial: s.vaporizer, mode: s.ventMode, apl: __ov.periop.case.apl, shown: L ? {{ o2: L.m.s.o2Flow, air: L.m.s.airFlow, n2o: L.m.s.n2oFlow, dial: L.m.s.vaporizer }} : null, knobs: {MK}.state().knobs }}; }})()"
SMALL = "(() => { const bad = [...document.querySelectorAll('#orKit button, #orKitBar button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 40).map(b => b.textContent.trim().slice(0, 20)); return bad; })()"

FLOW_STEPS = [0, 0.2, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10]      # world/js/or_machine.js
def steps_up(v, n):
    for _ in range(n): v = next((q for q in FLOW_STEPS if q > v + 1e-9), FLOW_STEPS[-1])
    return v
def setup(pg, tap=None, errs=None):
    tap = tap or pg.tap
    ensure_account(B.split("/world/")[0], ACC)      # test setup over HTTP (tools/auth_setup.py): the page's sign-in is then never answered 401
    pg.goto(B + "blank.html"); pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'scrubs', colour: 'teal' }; (st.game.progress ||= {}).sawWelcome = true; s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC["username"], ACC["password"]])
    pg.goto(B + "?go=bay1"); pg.wait_for_function(WORLD + " && __ov.periop", timeout=180000); pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=30000); pg.wait_for_timeout(2000)   # test setup: the direct route to bay 1
    tap('#wPlace [data-m="skip"]'); pg.wait_for_function("__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=40000); pg.wait_for_timeout(1500)
    tap('#caseHud [data-start="list"]'); pg.wait_for_timeout(1200)

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    # ================================================================ the owner's phone, landscape
    ctx = b.new_context(viewport={"width": 871, "height": 553}, device_scale_factor=3, is_mobile=True, has_touch=True, service_workers="block"); pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" and "404" not in m.text else None)
    cdp = ctx.new_cdp_session(pg)
    shot = lambda n: pg.screenshot(path=f"{OUT}/{n}.jpg", type="jpeg", quality=85)
    def touch(kind, x, y): cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [] if kind == "touchEnd" else [{"x": x, "y": y, "id": 1}]})
    def drag(x, y, dx, steps=10):
        touch("touchStart", x, y); pg.wait_for_timeout(60)
        for i in range(1, steps + 1): touch("touchMove", x + dx * i / steps, y); pg.wait_for_timeout(30)
        touch("touchEnd", x + dx, y); pg.wait_for_timeout(300)
    def hold(x, y, ms): touch("touchStart", x, y); pg.wait_for_timeout(ms); touch("touchEnd", x, y); pg.wait_for_timeout(300)
    where = lambda i: pg.evaluate("(i) => __ov.hands.where(i)", i)
    eng = lambda: pg.evaluate(ENG)
    def tapsheet(sel): pg.locator("#orKit " + sel).first.tap(); pg.wait_for_timeout(250)
    setup(pg, None, errs)
    # ---- the cause, measured (not a pass/fail: the panel's layout belongs to pilot/or-monitors)
    pg.tap('#caseHud [data-tab="machine"]'); pg.wait_for_timeout(400)
    before = pg.evaluate("(() => { const b = document.querySelector('#caseHud .body'), r = b.getBoundingClientRect(), i = document.querySelector('#caseHud [name=o2]'), q = i && i.getBoundingClientRect(); return { scrollAreaPx: Math.round(r.height), o2FieldTop: q && Math.round(q.top), screen: innerHeight, n2oField: !!document.querySelector('#caseHud [name=n2o]'), openButton: !!document.querySelector('#caseHud [data-orkit]') }; })()")
    print("MEASURED case panel Machine tab at 871x553:", json.dumps(before)); shot("m00-case-panel-machine-tab")
    ok("the case panel's Machine tab now leads with a button that opens the machine sheet, and its form has a nitrous oxide field", before["openButton"] and before["n2oField"], json.dumps(before))
    ok("during a case the bar (Machine, Check, Bag, Airway, Drugs, Emergency) is on screen, every button at least 40 px tall", pg.evaluate(FITS, "#orKitBar") and pg.evaluate("[...document.querySelectorAll('#orKitBar button')].length === 6 && [...document.querySelectorAll('#orKitBar button')].every(b => b.getBoundingClientRect().height >= 40)"))
    # ---- the checkout, first, as before an induction
    pg.tap('#orKitBar [data-ok="check"]'); pg.wait_for_timeout(500); shot("m06-checkout")
    pg.evaluate("__ov.periop.case.vent({ mode: 1 })")   # test setup: the selector left on VENT, to see item 12 refuse
    pg.locator('#orKit [data-check="c12"]').scroll_into_view_if_needed(); pg.locator('#orKit [data-check="c12"]').tap(); pg.wait_for_timeout(300)
    ok("item 12 (pressure and leak test) refuses while the selector is on VENT and says how to set it", not pg.evaluate(f"!!{MK}.api.checked('c12')") and "vent" in pg.inner_text("#orKit .say").lower(), pg.inner_text("#orKit .say")[:160])
    pg.evaluate("__ov.periop.case.vent({ mode: 0 }); __ov.periop.case.setApl(30)")   # test setup: back to BAG, valve at 30
    pg.locator('#orKit [data-check="c14"]').scroll_into_view_if_needed(); pg.locator('#orKit [data-check="c14"]').tap(); pg.wait_for_timeout(300)
    ok("item 14 (document) refuses until items 1-13 are done", not pg.evaluate(f"!!{MK}.api.checked('c14')"), pg.inner_text("#orKit .say")[:120])
    for i in range(1, 16):
        loc = pg.locator(f'#orKit [data-check="c{i}"]'); loc.scroll_into_view_if_needed(); loc.tap(); pg.wait_for_timeout(200)
    sm = pg.evaluate(f"{MK}.api.checkoutSummary()"); shot("m07-checkout-done")
    ok("all fifteen checkout items are recorded, before induction, each in the engine's timeline", sm["done"] == 15 and sm["beforeInduction"] == 15 and pg.evaluate("__ov.periop.case.runner.log.filter(e => e.meta && e.meta.room === 'machine_checkout').length") == 15, json.dumps({k: sm[k] for k in ("done", "of", "beforeInduction")}))
    ok("finishing the checkout presses the case's own 'Machine check confirmed' step", pg.evaluate("!!__ov.periop.case.done.machine"))
    tapsheet("[data-close]")
    # ---- the sheet: each gas, by tapping
    pg.tap('#caseHud [data-orkit="machine"]'); pg.wait_for_timeout(500); shot("m01-machine-sheet")
    ok("the Machine tab's button opens the sheet on the machine; it fits the screen; no button under 40 px", pg.evaluate(FITS, "#orKit") and pg.evaluate("__ov.periop.orKit.state().tab === 'machine'") and not pg.evaluate(SMALL), pg.evaluate(SMALL))
    e0 = eng()
    for _ in range(6): tapsheet('[data-step="o2"][data-d="1"]')
    e1 = eng(); want = steps_up(e0["o2"], 6); ok(f"O2 + six taps: the engine's oxygen flow rises step by step ({e0['o2']} -> {want} L/min), inspired O2 goes to 100%, the room's displays and the 3D knob and bobbin follow", e1["o2"] == want and e1["fio2"] >= 0.99 and e1["shown"]["o2"] == want and e1["knobs"]["o2"] > 100 and e1["knobs"]["o2Bobbin"] > 1.21, json.dumps({"before": e0, "after": e1}))
    for _ in range(4): tapsheet('[data-step="air"][data-d="1"]')
    e2 = eng(); ok("Air + four taps: air flow 1.5 L/min, inspired O2 falls below 100%, the air knob turns", e2["air"] == 1.5 and e2["fio2"] < 0.95 and e2["knobs"]["air"] > 50, json.dumps(e2))
    for _ in range(4): tapsheet('[data-step="n2o"][data-d="1"]')
    e3 = eng(); ok("N2O + four taps: nitrous oxide 1.5 L/min in the engine, inspired O2 falls again", e3["n2o"] == 1.5 and e3["fio2"] < e2["fio2"], json.dumps(e3)); shot("m02-three-gases")
    for g in ("air", "n2o"):
        for _ in range(6): tapsheet(f'[data-step="{g}"][data-d="-1"]')
    e4 = eng(); ok("Air and N2O back to 0 with the minus buttons", e4["air"] == 0 and e4["n2o"] == 0 and e4["fio2"] >= 0.99, json.dumps(e4))
    for _ in range(5): tapsheet('[data-step="dial"][data-d="1"]')
    e5 = eng(); ok("Sevoflurane + five taps: the engine's vaporizer is sevoflurane 1%, the room's displays follow and the 3D dial reads 1 against its scale (70 degrees)", e5["agent"] == "Sevoflurane" and abs(e5["dial"] - 1) < 1e-6 and e5["shown"]["dial"] == e5["dial"] and e5["knobs"]["sevo"] == 70, json.dumps(e5))
    tapsheet('[data-agent="Isoflurane"]'); tapsheet('[data-step="dial"][data-d="1"]'); e6 = eng(); said = pg.inner_text("#orKit .say")
    ok("turning isoflurane on while sevoflurane is on is refused (one vaporizer at a time) and says why", e6["agent"] == "Sevoflurane" and "interlock" in said.lower(), said[:160])
    tapsheet("[data-agentoff]"); e7 = eng(); ok("'Vaporizer off' turns the agent off in the engine", e7["dial"] == 0, json.dumps(e7)); shot("m03-vaporizer")
    tapsheet('[data-mode="1"]'); m1 = eng()["mode"]
    # the bellows (owner, 1 Dec: "switching off and on the vent and see the bellows move"): sampled over two breaths on VENT, then on BAG
    bel = []; 
    for _ in range(24): bel.append(pg.evaluate(f"{MK}.state().bellows")); pg.wait_for_timeout(330)
    tapsheet('[data-mode="0"]'); m0 = eng()["mode"]; pg.wait_for_timeout(400); belBag = pg.evaluate(f"{MK}.state().bellows")
    ok("the selector buttons put the engine's ventilator on VENT (volume) and back to BAG", m1 == 1 and m0 == 0, f"{m1} {m0}")
    ex = [b["excursion"] for b in bel if b]; vt = max([b["vt"] for b in bel if b] or [0]); low_insp = [b["excursion"] for b in bel if b and b.get("inspiring")]
    ok("on VENT the bellows falls by the tidal volume during inspiration and rises again in expiration, following the engine's breath", bool(ex) and vt > 0 and (max(ex) - min(ex)) >= 0.7 * vt / 1500 and max(ex) > 0.97 and bool(low_insp) and all(b["mode"] == "vent" for b in bel if b), json.dumps({"range": [min(ex or [0]), max(ex or [0])], "vt_mL": vt, "expected_drop": round(vt / 1500, 3), "source": (bel[-1] or {}).get("source")}))
    ok("on BAG the ventilator stops and the bellows rests full", bool(belBag) and belBag["mode"] == "bag" and belBag["excursion"] == 1, json.dumps(belBag))
    sheet_y = pg.locator('#orKit [data-hold="flush"]').bounding_box(); o2b = eng()["o2"]
    touch("touchStart", sheet_y["x"] + sheet_y["width"] / 2, sheet_y["y"] + sheet_y["height"] / 2); pg.wait_for_timeout(1200); during = eng(); touch("touchEnd", 0, 0); pg.wait_for_timeout(400); after = eng()
    ok("holding the sheet's O2 flush adds 35 L/min of oxygen to the engine while held and puts the flow back on release", during["o2"] >= o2b + 34.9 and abs(after["o2"] - o2b) < 1e-6, json.dumps({"before": o2b, "during": during["o2"], "after": after["o2"]}))
    tapsheet("[data-close]")
    # ---- the 3D machine, by touch
    pg.tap('#caseHud [data-view="worktop"]'); pg.wait_for_timeout(2500); shot("m04-at-the-machine")
    seen = {i: where(i) for i in ("mach:o2", "mach:air", "mach:n2o", "mach:sevo", "mach:iso", "mach:apl", "mach:bagvent", "mach:flush")}
    ok("from the Machine place every control is on screen, in front and within reach", all(w and w["front"] and w["usable"] and 0 < w["x"] < 871 and 0 < w["y"] < 553 and w["dist"] <= w["reach"] for w in seen.values()), json.dumps({k: (v and [v["x"], v["y"], v["dist"]]) for k, v in seen.items()}))
    a0 = eng(); w = seen["mach:o2"]; drag(w["x"], w["y"], 70); a1 = eng()
    ok("dragging the green O2 knob sideways with a finger raises the engine's oxygen flow", a1["o2"] > a0["o2"], f"{a0['o2']} -> {a1['o2']}")
    drag(w["x"], w["y"], -70); a2 = eng(); ok("dragging it back lowers it", a2["o2"] < a1["o2"], f"{a1['o2']} -> {a2['o2']}")
    for gas in ("air", "n2o"):
        w = seen["mach:" + gas]; g0 = eng()[gas]; drag(w["x"], w["y"], 48); g1 = eng()[gas]
        ok(f"dragging the {gas} knob with a finger turns {gas} on in the engine", g1 > g0, f"{g0} -> {g1}"); drag(w["x"], w["y"], -150)
    w = seen["mach:sevo"]; drag(w["x"], w["y"], 64); s1 = eng(); ok("dragging the sevoflurane dial turns the engine's vaporizer on", s1["agent"] == "Sevoflurane" and s1["dial"] > 0, json.dumps(s1)); shot("m05-knobs-turned")
    drag(w["x"], w["y"], -200); ok("dragging it back turns it off", eng()["dial"] == 0)
    w = seen["mach:apl"]; p0 = eng()["apl"]; drag(w["x"], w["y"], -64); p1 = eng()["apl"]; ok("dragging the APL valve changes the valve the bag uses", p1 != p0, f"{p0} -> {p1}")
    w = seen["mach:o2"]; pg.touchscreen.tap(w["x"], w["y"]); pg.wait_for_timeout(500); t0 = eng()["o2"]; plus = pg.locator('.htip [data-turn="1"]')
    ok("a tap on a knob picks it: the tip names it and shows − and +", plus.count() == 1 and "oxygen" in pg.inner_text(".htip").lower(), pg.inner_text(".htip")[:100])
    if plus.count(): plus.tap(); pg.wait_for_timeout(300)
    ok("the tip's + raises the flow one step", eng()["o2"] > t0, f"{t0} -> {eng()['o2']}")
    w = seen["mach:bagvent"]; v0 = eng()["mode"]; pg.touchscreen.tap(w["x"], w["y"]); pg.wait_for_timeout(500); v1 = eng()["mode"]; pg.touchscreen.tap(w["x"], w["y"]); pg.wait_for_timeout(500)
    ok("a tap on the bag/vent selector switches the engine's ventilator mode, and a second tap switches it back", v1 != v0 and eng()["mode"] == v0, f"{v0} -> {v1} -> {eng()['mode']}")
    w = seen["mach:flush"]; f0 = eng()["o2"]; touch("touchStart", w["x"], w["y"]); pg.wait_for_timeout(1200); f1 = eng()["o2"]; touch("touchEnd", 0, 0); pg.wait_for_timeout(500); f2 = eng()["o2"]
    ok("holding the 3D flush button with a finger flushes oxygen while held and stops on release", f1 >= f0 + 34.9 and abs(f2 - f0) < 1e-6, f"{f0} -> {f1} -> {f2}")
    # ---- bag and mask
    pg.tap('#orKitBar [data-ok="bag"]'); pg.wait_for_timeout(400)
    for _ in range(14): tapsheet('[data-step="o2"][data-d="-1"]')
    tapsheet("[data-maskon]"); m = pg.evaluate("({ on: __ov.periop.case.maskOn, preox: !!__ov.periop.case.done.preox, mask: __ov.periop.props.maskG.visible })")
    ok("'Mask on the face' puts the mask on through the circuit (shown on the patient) without crediting pre-oxygenation while no oxygen flows", m["on"] and m["mask"] and not m["preox"], json.dumps(m))
    for _ in range(13): tapsheet('[data-step="o2"][data-d="1"]')
    pg.wait_for_timeout(1200); pre = pg.evaluate("(() => { const d = __ov.periop.case.done.preox; return d && d.note; })()")
    ok("with the mask on and the oxygen turned up to 10 L/min, the case records 'Mask on, 100% oxygen' from the flowmeters", bool(pre) and "flowmeters" in pre, pre)
    def squeeze_at():
        box = pg.locator('#orKit [data-hold="squeeze"]').bounding_box(); return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    moved = []
    for k in range(3):
        cx, cy = squeeze_at(); moved.append(round(cy)); hold(cx, cy, 900); pg.wait_for_timeout(3600)
    ok("the Squeeze button stays where it was under the finger while the readings change", len(set(moved)) == 1, moved)
    hb = pg.evaluate("(() => { const H = __ov.periop.case.hand; return { n: H.squeezes.length, last: H.last, episode: H.episode, ppv: __ov.periop.case.runner.a.ppvActive }; })()"); shot("m08-bag-mask")
    ok("three held squeezes reach the case's bag (C.squeeze) and become the engine's own mask ventilation", hb["n"] >= 3 and hb["last"] and hb["last"]["delivered"] > 100 and hb["episode"] and hb["ppv"], json.dumps(hb))
    tapsheet('[data-mode="1"]'); cx, cy = squeeze_at(); hold(cx, cy, 600); ok("squeezing with the selector on VENT is refused with the reason", "vent" in pg.inner_text("#orKit .say").lower(), pg.inner_text("#orKit .say")[:120]); tapsheet('[data-mode="0"]')
    # ---- the carts
    tapsheet("[data-close]"); pg.tap('#caseHud [data-view="patient"]'); pg.wait_for_timeout(2200)
    wa = where("cart:airway"); shot("m09-head-of-bed-carts")
    if wa and wa["front"] and 0 < wa["x"] < 871 and 0 < wa["y"] < 553: pg.touchscreen.tap(wa["x"], wa["y"]); pg.wait_for_timeout(600)
    else: pg.tap('#orKitBar [data-ok="airway"]'); pg.wait_for_timeout(600)
    ok("the airway cart opens (by a tap on the cart in the room when it is in view from the head of the bed, else from the bar)", pg.evaluate("__ov.periop.orKit.state().open && __ov.periop.orKit.state().tab === 'airway'"), json.dumps(wa))
    for i in ("mac3", "ett70", "stylet", "syr10", "yankauer"):
        loc = pg.locator(f'#orKit [data-pick="airway:{i}"]'); loc.scroll_into_view_if_needed(); loc.tap(); pg.wait_for_timeout(200)
    shot("m10-airway-cart"); d = pg.evaluate("({ kit: !!__ov.periop.case.done.airwaykit, suction: !!__ov.periop.case.done.suction })")
    ok("taking a blade, a tube, a stylet and the cuff syringe presses the case's 'Airway equipment checked' step; the Yankauer presses 'Suction on'", d["kit"] and d["suction"], json.dumps(d))
    pg.tap('#orKitBar [data-ok="drugs"]'); pg.wait_for_timeout(400); tapsheet('[data-drug="Propofol"]'); [tapsheet(q.replace("#orKit ", "")) for q in drug_ui.draw_taps("Propofol", 200, "mg")[1:-1]]; shot("m11-drug-drawer"); pg.locator('#orKit [data-draw="cart"]').tap(); pg.wait_for_timeout(600)      # the dose pad (world/js/drug_drawer.js): keypad, unit, "Draw up and label only"
    ok("the drug drawer draws propofol 200 mg into a labeled syringe through the case's own C.draw", pg.evaluate("__ov.periop.case.syringes.some(s => s.drug === 'Propofol' && Math.abs(s.totalMg - 200) < 1e-6)"), pg.inner_text("#orKit .say")[:120])
    we = where("cart:emergency")
    pg.tap('#orKitBar [data-ok="emergency"]'); pg.wait_for_timeout(400); shot("m12-emergency-cart")
    ok("the emergency cart is in the room as a thing you can open (difficult airway, code, MH)", bool(we) and we["usable"], json.dumps(we))
    pg.locator('#orKit [data-pick="emergency:bougie"]').tap(); pg.wait_for_timeout(700); pg.evaluate("document.querySelector('#orKit [data-pick=\"emergency:dant\"]').scrollIntoView()"); pg.wait_for_timeout(300); pg.locator('#orKit [data-pick="emergency:dant"]').tap(); pg.wait_for_timeout(500)
    ok("taking the bougie is recorded; dantrolene opens the drug drawer on dantrolene", pg.evaluate(f"{MK}.state().picks.includes('bougie') && __ov.periop.orKit.state().tab === 'drugs'") and "dantrolene" in pg.inner_text("#orKit .okb").lower())
    tapsheet("[data-close]")
    # ---- debrief
    pg.tap('#caseHud [data-end]'); pg.wait_for_function("!document.getElementById('wPlace').hidden && document.getElementById('wPlace').innerText.toLowerCase().includes('debrief')", timeout=20000); pg.wait_for_timeout(600)
    pg.evaluate("(() => { const h = [...document.querySelectorAll('#wPlace h3')].find(x => /Machine checkout/.test(x.textContent)); if (h) h.scrollIntoView(); })()"); pg.wait_for_timeout(300); shot("m13-debrief")
    txt = pg.evaluate("document.getElementById('wPlace').textContent"); last = pg.evaluate("__ov.periop.last && __ov.periop.last.orMachine")
    ok("the debrief shows the machine checkout (15 of 15 before induction, marked proposed and unreviewed), the carts and the bag", "Machine checkout" in txt and "15 of 15" in txt and "UNREVIEWED" in txt and "Taken from the carts" in txt and "squeeze" in txt.lower())
    ok("the attempt record carries the checkout, the picks and the bag", bool(last) and last["checkout"]["done"] == 15 and len(last["picks"]) >= 7 and last["squeezes"] >= 3, json.dumps(last)[:300])
    ok("phone landscape: no script errors", not errs, errs[:3]); ctx.close()
    # ================================================================ portrait phone and desktop: the sheet fits and a gas turns
    for tag, w, h, dpr, mob in [("portrait", 390, 844, 3, True), ("desktop", 1280, 800, 1, False)]:
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, is_mobile=mob, has_touch=mob, service_workers="block"); pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:300])); pg.on("console", lambda m: errs.append(m.text[:300]) if m.type == "error" and "404" not in m.text else None)
        click = (lambda s: pg.tap(s)) if mob else (lambda s: pg.click(s)); setup(pg, click, errs)
        ok(f"{tag}: the bar is on screen during the case", pg.evaluate(FITS, "#orKitBar"))
        click('#orKitBar [data-ok="machine"]'); pg.wait_for_timeout(500)
        for _ in range(3): click('#orKit [data-step="n2o"][data-d="1"]'); pg.wait_for_timeout(200)
        pg.screenshot(path=f"{OUT}/m20-{tag}-machine-sheet.jpg", type="jpeg", quality=85)
        ok(f"{tag}: the sheet fits, nothing overflows, no button under 40 px, and N2O + three times gives 1 L/min in the engine", pg.evaluate(FITS, "#orKit") and pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1") and not pg.evaluate(SMALL) and pg.evaluate(f"{S}.n2oFlow") == 1, pg.evaluate(SMALL))
        click('#orKitBar [data-ok="check"]'); pg.wait_for_timeout(300); pg.screenshot(path=f"{OUT}/m21-{tag}-checkout.jpg", type="jpeg", quality=85)
        ok(f"{tag}: no script errors", not errs, errs[:3]); ctx.close()
    b.close()
print(f"\n{sum(1 for r in R if r['pass'])} of {len(R)} checks pass"); json.dump(R, open(OUT + "/or-machine-results.json", "w"), indent=1)
sys.exit(0 if R and all(r["pass"] for r in R) else 1)
