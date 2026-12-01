"""drug_flow_check.py: how many touches, screens and scrolls it takes to give a drug during an OR case, on EMULATED phones.
     uv run --with playwright python3 tools/drug_flow_check.py OUT_DIR tools/test-account.example.json [PORT]
   Needs a server from the checkout (python3 tools/dev_server.py PORT) or the pilot build.

Why (owner's phone test, 1 Dec 2026): "The menus aren't easy to navigate especially with the drugs." Measured on the build
before the drug drawer (pilot/integration 8b4d09c), the cheapest way to give propofol 150 mg was 8 or 9 touches (dose digits
counted), 3 or 4 screens (a system picker and the system keyboard among them) and 1 to 4 scrolls; on a phone held sideways
(844 x 390) the Drugs tab's form sat in a scroll area about 70 px tall. The drug drawer (world/js/drug_drawer.js) is meant to
make each of these tasks: open the drawer (one tap), the drug's tile, the dose on the keypad, one button; no scroll.

What it does, at 844 x 390 and 871 x 553 (phone held sideways) and 390 x 844 (upright), DPR 3, touch emulation: from a running
case with the step list, it does each task below by TAPS on the page (Playwright's touchscreen), the way a student would,
counting every tap (each keypad digit is a tap), every change of screen (the view the next tap is in differs from the last),
and every scroll (a target that was not wholly visible: off the screen, clipped by its scroll area or under something else).
It asserts the counts below, that the drug was given and recorded (the case's record C.given and the engine's own log hold the
dose), that every control tapped is at least 44 x 44 px, and that the drawer's controls (tiles, then the dose pad) are all on
the screen with none smaller than 44 px and none overlapping another control (world/js/device_test_core.js controlChecks, the
device test's own rule), with nothing in the drawer needing a scroll. It also checks the slower path stays: "Draw up and label
only" leaves the syringe on the cart (and the worktop, for the hands) and a Give in the drawer gives it; and that the pad
starts empty for every drug (no preset or suggested dose). Emulation is not a real phone: the system keyboard and pickers do not
appear in emulation, which is one reason the drawer has its own keypad. It checks what works and is counted, not how it looks;
screenshots of every step are in OUT_DIR for a person to look at."""
import sys, json, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session

OUT = sys.argv[1]; ACC = json.load(open(sys.argv[2])); PORT = sys.argv[3] if len(sys.argv) > 3 else "8091"; os.makedirs(OUT, exist_ok=True); R = []
def ok(name, cond, detail=""):
    R.append({"group": "drug flow (EMULATED)", "pass": bool(cond), "check": name, "detail": str(detail)[:1200]}); print(("PASS " if cond else "FAIL ") + name + (" :: " + str(detail)[:240] if detail else ""), flush=True)

SIZES = [("phone-landscape-844x390", 844, 390), ("phone-landscape-871x553", 871, 553), ("phone-portrait-390x844", 390, 844)]
# task: (drug, digits, unit, the way in, expected taps (digits included), screens, scrolls)
TASKS = [("propofol", "Propofol", "150", "mg", "tab", 6, 2, 0),
         ("succinylcholine", "Succinylcholine", "100", "mg", "tab", 6, 2, 0),
         ("ephedrine", "Ephedrine", "10", "mg", "tab", 5, 2, 0),
         ("epinephrine-emergency-cart", "Epinephrine", "10", "mcg", "emergency", 5, 2, 0)]
CART_PICK = {"Epinephrine": "epi", "Atropine": "atro", "Dantrolene": "dant"}
DD = "#orKit"
VIS = """(sel) => { const e = document.querySelector(sel); if (!e) return { exists: false }; const r = e.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const on = r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1; let clipped = false;
  for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(s.overflowY + s.overflowX)) { const q = p.getBoundingClientRect(); if (r.top < q.top - 1 || r.bottom > q.bottom + 1 || r.left < q.left - 1 || r.right > q.right + 1) { clipped = true; break; } } }
  const top = on && !clipped ? document.elementFromPoint(cx, cy) : null, covered = !!top && !(e === top || e.contains(top) || top.contains(e));
  return { exists: true, w: Math.round(r.width), h: Math.round(r.height), on, clipped, covered, coveredBy: covered ? String(top.id || top.className || top.tagName) : '', visible: on && !clipped && !covered }; }"""
VIEW = """(sel) => { const e = document.querySelector(sel); if (!e) return 'none'; const k = __ov.periop.orKit;
  if (e.closest('#orKit')) { const t = k.state().tab; return 'sheet:' + t + (t === 'drugs' ? (k.state().drawer.sel ? ':pad' : ':tiles') : ''); }
  if (e.closest('#caseHud')) return 'panel:' + (document.querySelector('#caseHud .body') || {}).dataset?.tab; return 'room'; }"""
# the drawer's controls as the device test sees them: every button in the open sheet, the bar's buttons and the case panel's
# buttons a finger can reach (their centre is not under the sheet); device_test_core.controlChecks judges them
CONTROLS = """async () => { const core = await import('/world/js/device_test_core.js'), sheet = document.getElementById('orKit'), out = [], hidden = [];
  const reach = (b) => { const r = b.getBoundingClientRect(); if (!r.width || !r.height) return false; const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === b || b.contains(t)); };
  const clipped = (b) => { const r = b.getBoundingClientRect(), q = sheet.querySelector('.okb').getBoundingClientRect(); return r.top < q.top - 1 || r.bottom > q.bottom + 1; };
  sheet.querySelectorAll('.okb button').forEach((b, i) => { if (!b.offsetParent) return; if (clipped(b)) { hidden.push(b.textContent.trim().slice(0, 24)); return; } const r = b.getBoundingClientRect(); out.push({ id: 'drawer:' + (b.dataset.drug || b.dataset.key || b.dataset.unit || b.dataset.draw || b.dataset.give || b.textContent.trim().slice(0, 16)) + '#' + i, rect: { x: r.left, y: r.top, w: r.width, h: r.height }, interactive: !b.disabled }); });
  document.querySelectorAll('#orKit header button, #orKitBar button, #caseHud button').forEach((b, i) => { if (!b.offsetParent || !reach(b)) return; const r = b.getBoundingClientRect(); out.push({ id: (b.closest('#orKitBar') ? 'bar:' : b.closest('#orKit') ? 'sheet:' : 'panel:') + (b.dataset.ok || b.dataset.tab || b.textContent.trim().slice(0, 16)) + '#' + i, rect: { x: r.left, y: r.top, w: r.width, h: r.height }, interactive: true }); });
  const res = core.controlChecks(out, { w: innerWidth, h: innerHeight }); res.needScroll = hidden; return res; }"""
GIVEN = "(d) => { const C = __ov.periop.case; return { rec: C.given.filter(g => g.drug === d).map(g => +g.totalMg.toFixed(4)), eng: +C.runner.log.filter(e => e.meta && e.meta.action === 'drug' && e.meta.drug === d).reduce((a, e) => a + e.meta.doseMg, 0).toFixed(4), say: C.lastSay }; }"
MG = {"mg": 1, "mcg": 0.001, "g": 1000}


class Count:
    def __init__(self, s, size, task):
        self.s, self.size, self.task = s, size, task; self.taps = self.screens = self.scrolls = 0; self.small, self.notes, self.view, self.n = [], [], None, 0
    def tap(self, sel, what):
        v = self.s.ev(VIS, sel)
        if not v.get("exists"): raise RuntimeError(f"{what}: {sel} is not on the page")
        if not v["visible"]:
            self.scrolls += 1; self.notes.append(f"{what}: {'off the screen' if not v['on'] else 'clipped by its scroll area' if v['clipped'] else 'under ' + v['coveredBy']}")
            self.s.pg.locator(sel).first.scroll_into_view_if_needed(); self.s.wait(250); v = self.s.ev(VIS, sel)
        if v["w"] < 44 or v["h"] < 44: self.small.append(f"{what} {v['w']}x{v['h']}")
        view = self.s.ev(VIEW, sel)
        if self.view is not None and view != self.view: self.screens += 1
        self.view = view; self.n += 1; self.s.shot(f"{OUT}/{self.size}-{self.task}-{self.n:02d}-{what}.jpg")
        box = self.s.pg.locator(sel).first.bounding_box(); self.s.pg.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2); self.taps += 1; self.s.wait(260)
    def row(self): return {"size": self.size, "task": self.task, "taps": self.taps, "screens": self.screens, "scrolls": self.scrolls, "small": self.small, "notes": self.notes}


rows = []
with sync_playwright() as p:
    for size, w, h in SIZES:
        s = Session(p, PORT, ACC, "phone", w, h, dpr=3, mobile=True); s.open_case(); s.wait(600); s.errs.clear()      # test setup: the first sign-in of an account not yet registered answers 401 before it registers
        for task, drug, digits, unit, way, e_taps, e_screens, e_scrolls in TASKS:
            c = Count(s, size, task)
            if way == "tab": c.tap('#caseHud [data-tab="drugs"]', "drugs-tab")
            else: c.tap('#orKitBar [data-ok="emergency"]', "bar-emergency")
            if way == "tab":
                st = s.ev(CONTROLS); s.shot(f"{OUT}/{size}-{task}-tiles.jpg")
                ok(f"{size} {task}: the drawer's tiles are all on the screen without scrolling, none under 44 px, none overlapping a control", st["ok"] and not st["needScroll"], {k2: st[k2] for k2 in ("offscreen", "small", "overlaps", "needScroll", "checked")})
                c.tap(f'{DD} [data-drug="{drug}"]', "tile")
            else: c.tap(f'{DD} [data-pick="emergency:{CART_PICK[drug]}"]', "cart-item")
            pad = s.ev("__ov.periop.orKit.state().drawer"); ok(f"{size} {task}: the pad opens on {drug} with no dose in it (nothing preset or suggested)", pad["sel"] == drug and pad["amt"] == "" and s.ev(f"document.querySelector('{DD} .amt').textContent.trim()") == "Dose" + pad["unit"], pad)
            st = s.ev(CONTROLS); s.shot(f"{OUT}/{size}-{task}-pad.jpg")
            ok(f"{size} {task}: the dose pad is all on the screen without scrolling, none under 44 px, none overlapping a control", st["ok"] and not st["needScroll"], {k2: st[k2] for k2 in ("offscreen", "small", "overlaps", "needScroll", "checked")})
            for d in digits: c.tap(f'{DD} [data-key="{d}"]', f"key-{'point' if d == '.' else d}")
            if pad["unit"] != unit: c.tap(f'{DD} [data-unit="{unit}"]', "unit")
            c.tap(f'{DD} [data-draw="give"]', "draw-label-give"); s.wait(500); s.shot(f"{OUT}/{size}-{task}-given.jpg")
            g = s.ev(GIVEN, drug); want = round(float(digits) * MG[unit], 4); r = c.row(); rows.append(r)
            ok(f"{size} {task}: given and recorded: the case's record and the engine's log both hold {digits} {unit}", g["rec"] == [want] and abs(g["eng"] - want) < 1e-6, g)
            ok(f"{size} {task}: {r['taps']} taps (digits counted), {r['screens']} screens, {r['scrolls']} scrolls; expected {e_taps}, {e_screens}, {e_scrolls}", (r["taps"], r["screens"], r["scrolls"]) == (e_taps, e_screens, e_scrolls), r)
            ok(f"{size} {task}: every control tapped is at least 44 x 44 px", not r["small"], r["small"])
            ok(f"{size} {task}: the drawer has closed so the room is seen", s.ev("!__ov.periop.orKit.state().open"), s.ev("__ov.periop.orKit.state()"))
        # the slower path: draw up and label only (the syringe goes on the cart and the worktop, for the hands), then Give in the drawer
        c = Count(s, size, "propofol-draw-then-give"); c.tap('#caseHud [data-tab="drugs"]', "drugs-tab"); c.tap(f'{DD} [data-drug="Propofol"]', "tile")
        for d in "50": c.tap(f'{DD} [data-key="{d}"]', f"key-{d}")
        c.tap(f'{DD} [data-draw="cart"]', "draw-label-only"); s.wait(500)
        sy = s.ev("__ov.periop.case.syringes.filter(q => q.drug === 'Propofol' && !q.given).map(q => ({ id: q.id, mg: q.totalMg }))")
        kit = s.ev("(() => { const k = __ov.periop.kits.find(q => q.name === 'drugs'); return k ? k.state().rows.map(r => r.id) : null; })()")
        ok(f"{size} draw up and label only: the syringe is on the cart, not given, and the hands' kit has it on the worktop", len(sy) == 1 and abs(sy[0]["mg"] - 50) < 1e-6 and kit is not None and sy[0]["id"] in kit, {"syringes": sy, "kit rows": kit})
        c.tap('#caseHud [data-tab="drugs"]', "drugs-tab-again"); c.tap(f'{DD} .syr [data-give="{sy[0]["id"] if sy else "s0"}"]', "give"); s.wait(400)
        g = s.ev(GIVEN, "Propofol"); r = c.row(); rows.append(r)
        ok(f"{size} draw up only, then Give from the drawer: given and recorded; {r['taps']} taps, {r['screens']} screens, {r['scrolls']} scrolls (expected 7, 4, 0)", 50 in g["rec"] and (r["taps"], r["screens"], r["scrolls"]) == (7, 4, 0), {"given": g, "row": r})
        # a dose the engine refuses is refused, and the drawer stays open on the pad to say so
        s.pg.locator('#caseHud [data-tab="drugs"]').first.tap(); s.wait(300); s.pg.locator(f'{DD} [data-drug="Propofol"]').first.tap(); s.wait(200)
        for d in "5000": s.pg.locator(f'{DD} [data-key="{d}"]').first.tap(); s.wait(80)
        s.pg.locator(f'{DD} [data-draw="give"]').first.tap(); s.wait(300); st = s.ev("__ov.periop.orKit.state()")
        ok(f"{size} a dose far outside the engine's range is refused at the draw-up, the reply is shown, the pad stays open", st["open"] and st["drawer"]["sel"] == "Propofol" and s.ev("__ov.periop.case.given.filter(g => g.drug === 'Propofol').length") == 2 and "outside" in s.pg.inner_text("#orKit .say").lower(), {"state": st, "say": s.pg.inner_text("#orKit .say")})
        s.shot(f"{OUT}/{size}-refused.jpg"); s.ev("__ov.periop.orKit.close()")
        ok(f"{size}: no script errors", not s.errs, s.errs[:5]); s.close()

json.dump(rows, open(os.path.join(OUT, "counts.json"), "w"), indent=1)
n = sum(1 for r in R if r["pass"]); print(f"\n{n} of {len(R)} drug flow checks pass"); json.dump(R, open(os.path.join(OUT, "results.json"), "w"), indent=1)
sys.exit(0 if n == len(R) else 1)
