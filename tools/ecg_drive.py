"""ecg_drive.py: put the five ECG leads on for a check that is about something else.

Since 1 Dec 2026 the operating room's ECG is five leads put on the chest by hand (world/js/or_ecg.js), and the step list's
"ECG leads on" (pressed, typed or spoken) no longer puts them on. A check that drives a whole case therefore puts the
leads on here: each lead is taken and put on the site of its own name through the hands' own call, hands.use(id), the
one the "In reach" row makes for a tap on its button (world/js/reach_bar.js). It does not aim at the picture; that, and
everything else about the leads, is tools/or_ecg_check.py's job. Where the kit is not running (no patient figure in the
room) the case's own action is used, as the step list does there.

   from ecg_drive import ecg_on, ecg_on_async
   ecg_on(page)             # sync Playwright; raises if the leads did not all go on
   await ecg_on_async(page)"""

ECG_ON = """async () => { const p = __ov.periop, C = p.case, k = p.kits.find(q => q.name === 'orEcg'), h = __ov.hands, nap = (ms) => new Promise(r => setTimeout(r, ms));
  if (!C) return { ok: false, why: 'no case' };
  if (!k || !k.things) { const r = C.act('ecg'); return { ok: !!r.ok, why: r.say, by: 'the step list (the lead kit is not running here)' }; }
  if (h.held) { h.back(); await nap(300); }
  for (const l of k.leads) { if (Object.values(k.state().placed).includes(l)) continue; h.use('ecg:' + l); if (!h.held || h.held.id !== 'ecg:' + l) return { ok: false, why: 'could not take the ' + l + ' lead: ' + (h.said || '') }; h.use('ecg@ecg' + l); await nap(120); }
  await nap(400); const s = k.state(); return { ok: s.allOn && s.trace && !!C.done.ecg, why: C.lastSay, by: 'hands', state: { placed: s.placed, allOn: s.allOn, trace: s.trace } }; }"""


def _check(r):
    if not r or not r.get("ok"): raise RuntimeError("the ECG leads did not go on: " + str(r))
    return r


def ecg_on(pg): return _check(pg.evaluate(ECG_ON))


async def ecg_on_async(pg): return _check(await pg.evaluate(ECG_ON))


# ---- with the pointer only, for a check that promises to call no page function to perform a step (pilot_journey_check.py)
_WHERE = """(i) => { const q = __ov.hands.where(i), ins = __ov.world.insets || { l: 0, t: 0, r: 0, b: 0 }; if (!q || !q.front || !q.usable) return q ? { ...q, inside: false } : null;
  const inside = q.x > ins.l + 14 && q.x < innerWidth - ins.r - 14 && q.y > ins.t + 14 && q.y < innerHeight - ins.b - 14, e = inside ? document.elementFromPoint(q.x, q.y) : null; return { ...q, inside: !!e && e.tagName === 'CANVAS' }; }"""
_STATE = "(() => { const k = __ov.periop.kits.find(q => q.name === 'orEcg'), C = __ov.periop.case; return { running: !!(k && k.things), st: k ? k.state() : null, held: __ov.hands.held ? __ov.hands.held.id : null, done: !!(C && C.done.ecg), said: C ? C.lastSay : '' }; })()"


def ecg_on_taps(pg, hud="#caseHud", back_to="patient"):
    """Stand at the panel's own "Bedside" place; for each lead, point at it and press F, then point at the ring of the site of
    its own name and press F (or click their buttons in the "In reach" row when they are outside the picture); stand back
    where you were. Page internals are
    read to know where a thing is on the screen; nothing is called to perform a step. Raises if the leads did not go on."""
    st = pg.evaluate(_STATE)
    if not st["running"]: pg.click(f'{hud} [data-a="ecg"]'); pg.wait_for_timeout(200); return {"by": "the step list (the lead kit is not running here)"}
    pg.click(f'{hud} [data-view="side"]'); pg.wait_for_timeout(1300)
    def touch(i):
        q = pg.evaluate(_WHERE, i)
        if q and q["inside"]: pg.mouse.move(q["x"], q["y"]); pg.wait_for_timeout(300); pg.keyboard.press("f"); pg.wait_for_timeout(600); return "picture"      # the pointer on the thing and the F key (js/hands.js): with mouse-look on, a click would turn the view instead
        pg.wait_for_timeout(400); b = pg.locator(f'#reachBar button[data-id="{i}"]')
        if b.count() and b.is_visible(): b.scroll_into_view_if_needed(); b.click(); pg.wait_for_timeout(600); return "row"
        raise RuntimeError(f"the ECG leads: {i} is neither in the picture nor offered in the row of things within reach")
    for l in ("RA", "LA", "RL", "LL", "V"):
        if l in (pg.evaluate(_STATE)["st"]["placed"] or {}).values(): continue
        touch("ecg:" + l)
        if pg.evaluate(_STATE)["held"] != "ecg:" + l: raise RuntimeError(f"the ECG leads: pointing at the {l} lead and pressing F did not pick it up")
        touch("ecg@ecg" + l)
    pg.wait_for_timeout(500); st = pg.evaluate(_STATE)
    if not (st["st"]["allOn"] and st["st"]["trace"] and st["done"]): raise RuntimeError("the ECG leads did not go on: " + str(st))
    if back_to: pg.click(f'{hud} [data-view="{back_to}"]'); pg.wait_for_timeout(900)
    return {"by": "pointer", "state": st["st"]["placed"]}
