"""xr_manual_check.py: the eyes and the emergence BY HAND in an EMULATED headset (IWER 2.9.2; not a device), and the guards on each (world/js/or_emerge.js).

   PYTHONPATH=$PWD/tools uv run -q --with playwright==1.65.2 --with numpy --with scipy --with pillow python tools/xr_manual_check.py OUT ACCOUNT.json PORT [stop-after-section]

Two short cases, one browser each, never leaving the XR session once in it (sections 1-6 in a case HANDED OVER asleep and intubated, bay 4: kind 'emergence', so that the
tube, the cuff and the tape are already in place; section 7 in a case from bay 1 for the eye tape). Setup that is not a hand (the page, the sign-in, the bay's panel, the
step buttons of the steps that stay buttons) is named. What each section asserts:

  1 eyes' tape: a strip from the roll; one dropped away from the lid goes back to the roll and can be taken again; one on each lid registers `eyes` once; the button after is a neutral line
  2 un-tape: a brief pinch, a short pull and a wrist roll do nothing; two strips pulled off register `untape` once
  3 suction: the Yankauer's tip away from the mouth, or in it for less than the dwell, registers nothing; held in the mouth while pinched registers `suctionop` once
  4 cuff: a tube drawn back with the cuff up is refused with the flat game's own sentence (recoverable); the cuff syringe lets the cuff down and registers `cuffdown` once
  5 extubation: grip lost mid-withdrawal leaves the tube where it is and a re-grab continues; out past the lips registers `extubate` once, the engine's airway device and the capnogram follow
  6 the mask: put back over the nose and mouth after the tube is out registers `o2device`; agent off by the dial registers C.agentOffAt
  8 the same state everywhere: the XR panel's step rows, the monitor's snapshot, the case record, the debrief list each hand action once

Nothing here is a clinical rule: every assertion is that a hand action did what the step's own button does, once, and not otherwise."""
import json, math, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
_src = open(os.path.join(HERE, "xr_full_case_check.py")).read()
exec(compile(_src[:_src.index("def main(p):")], "xr_full_case_check.py (prelude)", "exec"), globals())      # the session, the hand helpers and the stage runner: one definition, read from the continuous run's file
from xr_manual_drive import Drive
SECTION_STOP = int(sys.argv[4]) if len(sys.argv) > 4 else 99


def shot(F, name):
    """A picture of the left eye only (the stereo frame is deleted to keep the folder small)."""
    f = F.shot(name);
    try: os.remove(f)
    except OSError: pass
    return f[:-4] + "-left-eye.png"


def open_bay_n(F, n):
    s, pg = F.s, F.pg; pg.goto(s.base + "blank.html")
    pg.evaluate("""async ([u, p, prefs]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const sv = await import('/world/js/save.js'); localStorage.removeItem(sv.key()); const st = sv.load(); st.character = { name: 'Tester', person: 'scrubs', colour: 'teal' }; st.game.prefs = Object.assign(st.game.prefs || {}, prefs); sv.save(st); localStorage.setItem('overlord_world_mute', '1');
      for (const k of Object.keys(localStorage)) if (k.startsWith('overlord.careplan.v1.') || k === 'overlord.student.session.v1') localStorage.removeItem(k); }""", [ACC["username"], ACC["password"], s.prefs])
    pg.goto(s.base + "?go=bay%d" % n); pg.wait_for_function("window.__ov && __ov.world && __ov.places && __ov.periop && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className", timeout=180000)
    pg.wait_for_function("!document.getElementById('wPlace').hidden", timeout=30000); s.wait(2500)


def begin_in_xr(F, bay):
    """TEST SETUP (named): the page and the bay, the headset session, then the bay's panel by ray: 'Go without a plan', and the clock's start button by ray."""
    s, pg = F.s, F.pg; open_bay_n(F, bay)
    F.ev("(async () => { try { return await __ovxr.enter('immersive-ar'); } catch (e) { return String(e); } })()")
    pg.wait_for_function(X + ".presenting && " + X + ".state().placed && " + X + ".state().frames > 5", timeout=30000); F.wait(2000)
    F.ev("__iwer.primaryInputMode = 'hand'"); F.ev("(() => { window.__sq = 0; __ovxr.session.addEventListener('squeezestart', () => { window.__sq++; }); })()"); F.wait(1500); F.ev("(() => { for (const h of ['left', 'right']) __iwer.hands[h].updatePinchValue(0); })()"); F.wait(400)
    skip = []
    for _ in range(8):
        e = F.st(); skip = [q for q in e["panel"]["rows"] if q.startswith("page:Go without a plan")]
        if skip or "page:next" not in e["panel"]["rows"]: break
        F.press_row("page:next", settle=400)
    F.press_row(skip[0], settle=1500); pg.wait_for_function("!!__ov.periop.case && !document.getElementById('wipe').className && !document.getElementById('caseHud').hidden", timeout=60000); F.wait(3500)
    F.press_row("start:list", settle=1200); F.wait(1000); return F.ev("__ov.periop.run.started")


def run_emergence(p):
    F = Full(p); s = F.s; D = Drive(F, globals()); res = {}; D.pics = lambda name: shot(F, "x-" + name)
    started = begin_in_xr(F, 4); kind = F.case_run("C.kind")
    ok("0: a case handed over asleep and intubated (kind %s) started from inside the XR session; the tube is the engine's (%s), the cuff is up in the room, the tape is on" % (kind, F.snap().get("airwayDevice")), started and kind == "emergence" and F.snap().get("airwayDevice") == "intubated", J({"done": D.done()}))
    F.a = Airway(s); F.ev("(() => { window.__hev = []; __ov.hands.on((e) => window.__hev.push([e.type, e.id, e.place || null])); })()")
    D.at_head(); K0 = D.em()
    ok("0: the emergence kit's things are in the room and usable in XR: tape strips on both lids to pull, the Yankauer; and the roll's strip is NOT offered (the case was handed over taped)", all(F.where(i) and F.where(i)["usable"] for i in ("tape:peel:L", "tape:peel:R", "suction:yankauer")) and not F.where("tape:strip")["usable"], J({i: (F.where(i) or {}).get("usable") for i in ("tape:peel:L", "tape:peel:R", "tape:strip", "suction:yankauer")}))
    ok("0: the strips are drawn on both lids (the room's fit) before anything is touched: shown %s" % D.tape_shown(), D.tape_shown() == [True, True], J(D.tape_shown()))
    shot(F, "00-head-of-bed-tape-on-roll-and-yankauer")

    # ------------------------------------------------------------------------------------------------ 2 un-tape
    with stage(F, 2, "un-tape by hand: guards, then two strips pulled off") as r:
        # a brief pinch on a strip, opened with no movement
        D.peel(0, pull=0, h="right"); st1 = D.em()
        ok("2: a brief pinch on the strip with no pull does nothing: not recorded, nothing removed, both strips still drawn, and the let-go is in the record (events %s)" % [e["what"] for e in st1["events"]][-3:], not D.done("untape") and st1["removed"] == [False, False] and D.tape_shown() == [True, True] and any(e["what"] == "peel_let_go" for e in st1["events"]), J({"done": D.done(), "removed": st1["removed"], "shown": D.tape_shown()}))
        # a short pull (2 cm) then open
        D.peel(0, pull=0.02, steps=2, h="right"); st1 = D.em()
        ok("2: a short pull (2 cm, under the 5 cm the strip needs) and open leaves the strip on", not D.done("untape") and st1["removed"] == [False, False] and D.tape_shown() == [True, True], J({"removed": st1["removed"], "shown": D.tape_shown()}))
        # a wrist roll over the strip with the hand open, and a pinch in empty air with a roll
        lid = D.lids()[0]; F.go_to("right", D.add(lid, [0, 0.03, 0]))
        for k in range(8): F.ev(ROLL, ["right", [0, 1, 0], math.radians(15)]); F.wait(120)
        F.ev(SETQ, ["right", [0, 0, 0, 1]]); F.wait(300); st1 = D.em()
        ok("2: a wrist roll with the hand over the strip (nothing pinched) does nothing", not D.done("untape") and st1["removed"] == [False, False], J({"removed": st1["removed"]}))
        # a ray press on an unrelated step of the case panel
        F.face_panel(); got = F.press_step("spont", "spontaneous breathing", "Emerge"); st1 = D.em()
        ok("2: a ray press on the panel's step 'Assess spontaneous breathing' (unrelated) records that step only: un-tape, suction, cuff, extubate are not in the record", got and got["did"] and not any(D.done(x) for x in ("untape", "suctionop", "cuffdown", "extubate")), J(D.done()))
        D.at_head()
        # a ray (a pointing hand's pinch-ray) at the strip takes it into the "hand" in front of the eyes: it is not on the strip, so no pull can follow; nothing is registered, and it goes back when put back
        F.ray_select(D.lids()[1], hand="right"); hr = F.held(); F.wait(1500); sr = D.em(); F.ev("__ov.hands.back()"); F.wait(600); sr2 = D.em()
        ok("8b: a ray at the strip (held %s) cannot pull it off: still held 1.5 s later, nothing removed (%s), un-tape not recorded; put back, the strip stays on (shown %s)" % (hr, sr["removed"], D.tape_shown()), sr["removed"] == [False, False] and not D.done("untape") and sr2["removed"] == [False, False] and D.tape_shown() == [True, True], J({"held": hr, "removed": sr["removed"], "done": D.done()}))
        for h_ in ("left", "right"): F.ev(SETQ, [h_, [0, 0, 0, 1]])
        D.at_head()
        # the pull itself
        D.peel(0, pull=0.09, steps=6, h="right"); sA = D.em()
        ok("2: pinch the strip on lid L and pull it 9 cm away: that strip is off (removed %s), the other is still on, and the step is NOT yet recorded (two strips)" % sA["removed"], sA["removed"] == [True, False] and not D.done("untape") and D.tape_shown() == [False, True], J({"removed": sA["removed"], "shown": D.tape_shown(), "events": [e["what"] for e in sA["events"]][-4:]}))
        shot(F, "02-one-strip-pulled-off")
        D.peel(1, pull=0.09, steps=6, h="right"); sB = D.em(); F.wait(600)
        ok("2: the second strip pulled off registers 'Un-tape the eyes' ONCE (C.done.untape, note %r), neither strip is drawn, and the lids are no longer held shut by tape" % (D.rec("untape") or {}).get("note"), D.done("untape") and sB["removed"] == [True, True] and D.tape_shown() == [False, False], J({"rec": D.rec("untape"), "byHand": sB["byHand"], "shown": D.tape_shown()}))
        shot(F, "03-both-strips-off")
        n0 = F.case_run("C.said.length"); a0 = D.rec("untape")
        bt = F.press_step("untape", "Un-tape the eyes", "Emerge"); a1 = D.rec("untape"); sd = D.said(1)
        ok("2: pressing the step 'Un-tape the eyes' after doing it by hand gives a neutral line and records nothing new (no second time stamp: again %s; line %r)" % (a1 and a1["again"], sd[-1] if sd else None), a1 and a1["again"] is None and a1["t"] == a0["t"] and sd and sd[-1][0] is False and "already done by hand" in sd[-1][1], J({"before": a0, "after": a1, "said": sd}))
        ok("2: the strips cannot be taken a second time (nothing to pinch: the things are not usable)", not F.where("tape:peel:L")["usable"] and not F.where("tape:peel:R")["usable"], J({"L": F.where("tape:peel:L")["usable"], "R": F.where("tape:peel:R")["usable"]}))
        # same kind of record as the button's: the keys of an entry written by a button step (Loosen the tube tape: a step that stays a button) are the entry's keys here
        lb = F.press_step("loosen", "Loosen the tube tape", "Emerge"); kb = D.rec("loosen"); ku = D.rec("untape")
        ok("2: the record written by hand has the same fields as one a step button writes (%s vs %s)" % (ku["keys"], kb["keys"]), ku["keys"] == kb["keys"], J({"hand": ku, "button": kb}))
        r["how"] = "hand (pinch, pull)"; r["ok"] = bool(D.done("untape"))
    if SECTION_STOP <= 2: return F
    # ------------------------------------------------------------------------------------------------ 3 suction
    with stage(F, 3, "suction the oropharynx by hand: guards, then the tip held in the mouth") as r:
        D.at_head(); held = D.take_yank("right"); s0 = D.em(); mouth = s0["mouth"]
        ok("3: a pinch on the Yankauer takes it (held %s)" % held, held == "suction:yankauer", J({"held": held}))
        far = D.add(mouth, [0.0, 0.0, -0.20]); e1 = D.tip_to(far); F.wait(3500); s1 = D.em()
        ok("3: the tip held 20 cm from the mouth for 3.5 s registers nothing (dwell %s s, tip %s mm off the target)" % (s1["dwell"], round(e1 * 1000)), not D.done("suctionop") and s1["dwell"] == 0, J({"dwell": s1["dwell"], "tip": s1["kit"]["tip"], "mouth": mouth}))
        s2 = D.em(); d0 = D.sub(s2["kit"]["tip"], F.hs("right")["point"]); D.path("right", D.sub(mouth, d0), 2, fw=1); e2 = D.dist(D.em()["kit"]["tip"], mouth)      # one quick movement into the mouth (the offset was read while the tip was far)
        d2 = D.em()["dwell"]; D.open("right", 900); s3 = D.em(); held2 = F.held()
        ok("3: the tip put into the mouth (%s mm from its middle, dwell was %s s) and the hand opened BEFORE the dwell: nothing recorded, the Yankauer is back where it lives (held %s), dwell reset to %s" % (round(e2 * 1000), d2, held2, s3["dwell"]), not D.done("suctionop") and not held2 and s3["dwell"] == 0, J({"done": D.done(), "held": held2, "events": [e["what"] for e in s3["events"]][-4:]}))
        D.at_head(); D.take_yank("right"); e3 = D.tip_to(mouth); D.closeup(mouth, "yankauer-tip-in-the-mouth", 0.3, 0.22)
        t0 = time.time(); dw = []
        for _ in range(60):
            F.wait(500); q = D.em(); dw.append(q["dwell"])
            if D.done("suctionop"): break
        s4 = D.em()
        ok("3: held in the mouth with the pinch closed (dwell read %s) registers 'Suction the oropharynx' once (C.done.suctionop, note %r, by hand %s)" % (dw[:6], (D.rec("suctionop") or {}).get("note"), s4["byHand"].get("suctionop")), D.done("suctionop") and "suctionop" in s4["byHand"], J({"rec": D.rec("suctionop"), "tip_mm": round(e3 * 1000), "waited_s": round(time.time() - t0, 1)}))
        F.wait(2500); a1 = D.rec("suctionop"); n_ev = [e["what"] for e in D.em()["events"]].count("step")
        ok("3: held on in the mouth for more seconds it does not register again (one 'step' event for suction: %s; no 'again' stamp: %s)" % ([e for e in D.em()["events"] if e.get("step") == "suctionop"], a1["again"]), a1["again"] is None and len([e for e in D.em()["events"] if e["what"] == "step" and e.get("step") == "suctionop"]) == 1, J(a1))
        D.open("right", 900); held3 = F.held()
        bt = F.press_step("suctionop", "Suction the oropharynx", "Emerge"); a2 = D.rec("suctionop"); sd = D.said(1)
        ok("3: the button after the hand did it is a neutral line and writes nothing (again %s; %r); the Yankauer is back where it lives (held %s)" % (a2["again"], sd[-1], held3), a2["again"] is None and sd[-1][0] is False and not held3, J({"rec": a2, "said": sd}))
        r["how"] = "hand (pinch, dwell in the mouth)"; r["ok"] = bool(D.done("suctionop"))
    if SECTION_STOP <= 3: return F
    # ------------------------------------------------------------------------------------------------ 4 cuff
    with stage(F, 4, "the cuff: a refused withdrawal with the cuff up (recoverable), then the cuff let down by the syringe") as r:
        D.at_head(); h0 = D.grab_tube("right"); q0 = D.tk(); d0 = q0["tube"]["depthCm"]
        ok("4: a pinch at the tube's grip takes the tube in pose mode (hand mode %s, dragging %s) at %s cm, cuff up (%s mL in the room)" % (h0["mode"], [d.get("tool") for d in q0["dragging"]], d0, F.case_run("C.airwayKit.cuffMl")), h0["mode"] == "feed" and any(d.get("tool") == "tube" for d in q0["dragging"]), J({"mode": h0["mode"], "dragging": q0["dragging"]}))
        out = D.pull_tube("right", step=0.012, max_steps=14); q1 = D.tk(); sd = D.said(8); dmin = min(o[0] for o in out) if out else None
        cuffsay = [t for okk, t in sd if "cuff has air in it" in t]
        ok("4: drawing the tube back with the cuff still up is REFUSED with the flat game's own sentence for an inflated cuff, and the tube stays in the mouth (depth %s -> lowest %s cm, still %s, engine %s): the sentence is %r" % (d0, dmin, q1["tube"]["where"], D.snap().get("airwayDevice"), cuffsay[:1]), bool(cuffsay) and q1["tube"]["where"] == "mouth" and D.snap().get("airwayDevice") == "intubated" and not D.done("extubate"), J({"depths": out[:14], "said": sd}))
        ok("4: that refusal is in the room's record as an event (withdraw_refused_cuff_up) with how it is recovered: %s" % [e for e in D.em()["events"] if e["what"].startswith("withdraw")][:2], any(e["what"] == "withdraw_refused_cuff_up" for e in D.em()["events"]), J(D.em()["events"][-4:]))
        D.closeup(D.grip(), "tube-drawn-back-refused-cuff-up", 0.34, 0.2)
        D.open("right", 1000); q2 = D.tk()
        ok("4: opening the hand leaves the tube where it is (RECOVERED: nothing lost, depth %s cm, engine %s)" % (q2["tube"]["depthCm"], D.snap().get("airwayDevice")), q2["tube"]["where"] == "mouth" and abs(q2["tube"]["depthCm"] - q1["tube"]["depthCm"]) < 0.3 and D.snap().get("airwayDevice") == "intubated", J({"depth": [q1["tube"]["depthCm"], q2["tube"]["depthCm"]]}))
        # the syringe onto the pilot balloon, then the held pinch to let the cuff down
        D.reset_hands()
        for h in ("left", "right"): F.calibrate(h)
        sy = F.where("air:syringe"); F.stand_at(sy["at"], 0.55, 0.3); F.close_on("right", F.where("air:syringe")["at"]); hs_ = F.held(); F.go_to("right", F.where("air:syringe@pilot")["at"]); F.wait(400); F.pinch("right", 0, 900)
        dock = F.case_run("[C.airwayKit.syringeDocked, C.airwayKit.letDown, C.airwayKit.cuffMl]")
        ok("4: the cuff syringe is taken (%s) and opened over the pilot balloon: docked, in let-down mode (docked/letDown/mL %s)" % (hs_, dock), hs_ == "air:syringe" and dock[0] and dock[1], J(dock))
        D.closeup(F.where("air:syringe@pilot")["at"], "cuff-syringe-on-the-pilot-balloon", 0.32, 0.2); cf = F.where("air:cuff"); F.close_on("right", cf["at"]); cd0 = F.case_run("C.airwayKit.cuffMl"); mids = []
        for _ in range(40):
            F.wait(400); mids.append(F.case_run("+C.airwayKit.cuffMl.toFixed(1)"))
            if mids[-1] <= 0.2: break
        part_done = D.done("cuffdown")
        F.pinch("right", 0, 1000); F.wait(600); cd1 = F.case_run("C.airwayKit.cuffMl"); rc = D.rec("cuffdown"); es = D.em()
        ok("4: the held pinch on the cuff syringe lets the cuff down (%s -> %s mL: %s) and registers 'Deflate the cuff' ONCE when it is down (not while it was still going down: %s; note %r)" % (cd0, cd1, mids[:8], part_done, (rc or {}).get("note")), cd1 <= 0.2 and D.done("cuffdown") and not part_done and "cuffdown" in es["byHand"], J({"rec": rc, "byHand": es["byHand"]}))
        bt = F.press_step("cuffdown", "Deflate the cuff", "Emerge"); a2 = D.rec("cuffdown"); sd = D.said(1)
        ok("4: the button after the hand did it is a neutral line and writes nothing (again %s; %r)" % (a2["again"], sd[-1]), a2["again"] is None and a2["t"] == rc["t"] and sd[-1][0] is False, J({"rec": a2, "said": sd}))
        r["how"] = "hand (pinch on the tube, cuff syringe)"; r["ok"] = bool(D.done("cuffdown"))
    if SECTION_STOP <= 4: return F
    # ------------------------------------------------------------------------------------------------ 5 extubation
    with stage(F, 5, "extubation by hand: a grip lost mid-withdrawal, a re-grab, out past the lips") as r:
        gas0 = F.ev("__ov.exhibits.clinical.live.m.mon.gas"); D.at_head(); D.grab_tube("right"); q0 = D.tk(); depth0 = q0["tube"]["depthCm"]; seq = D.pull_tube("right", step=0.012, max_steps=14, until=lambda q: q["tube"]["depthCm"] < depth0 - 4.5); F.wait(500); q1 = D.tk(); mid = q1["tube"]["depthCm"]      # 9 Dec 2026: the airway now maps the gripping hand ABSOLUTELY, so the tube settles to where the hand is a few frames after its last step (js/or_tube.js seatTube); read it when it has
        ok("5: with the cuff down the tube FOLLOWS the hand: depth %s -> %s cm (the model's own depth at the teeth), still in the mouth, the engine still has it (%s), nothing recorded yet" % (depth0, mid, D.snap().get("airwayDevice")), mid < depth0 - 2 and q1["tube"]["where"] == "mouth" and D.snap().get("airwayDevice") == "intubated" and not D.done("extubate"), J({"seq": seq}))
        D.closeup(D.grip(), "tube-drawn-part-way-out-by-the-hand", 0.34, 0.2)
        # tracking lost: the hand goes (device reports no hand), longer than the grace
        F.ev("__iwer.hands.right.connected = false"); F.wait(1800); q2 = D.tk(); hs2 = F.hs("right")
        ok("5: tracking of the gripping hand is lost for 1.8 s: the tube is left where it was (%s -> %s cm), in the mouth, not extubated, nothing recorded (RECOVERABLE; this hand's mode %s)" % (mid, q2["tube"]["depthCm"], hs2["mode"] if hs2 else None), abs(q2["tube"]["depthCm"] - mid) < 0.3 and q2["tube"]["where"] == "mouth" and D.snap().get("airwayDevice") == "intubated" and not D.done("extubate"), J({"depth": [mid, q2["tube"]["depthCm"]], "hand": hs2 and hs2["mode"]}))
        F.ev("__iwer.hands.right.connected = true"); F.wait(1500); F.pinch("right", 0, 800); D.reset_hands(); F.calibrate("right")
        D.grab_tube("right"); q3 = D.tk()
        ok("5: the hand comes back and re-grabs the tube at its grip: it is held again (mode %s) at the same depth (%s cm)" % (F.hs("right")["mode"], q3["tube"]["depthCm"]), F.hs("right")["mode"] == "feed" and abs(q3["tube"]["depthCm"] - mid) < 0.3, J({"depth": q3["tube"]["depthCm"]}))
        seq2 = D.pull_tube("right", step=0.012, max_steps=40, until=lambda q: q["tube"]["where"] != "mouth" or D.done("extubate")); F.wait(800); q4 = D.tk(); sn = D.snap(); dep = [o[0] for o in seq + seq2]
        mono = all(dep[i + 1] <= dep[i] + 0.15 for i in range(len(dep) - 1))
        ok("5: the re-grab continues the withdrawal; the depth falls as the hand goes (%s ... %s cm, never rising: %s) until the tube is out past the lips: the engine's airway device is %r" % (dep[:3], dep[-3:], mono, sn.get("airwayDevice")), mono and sn.get("airwayDevice") == "extubated", J({"dep": dep, "dev": sn.get("airwayDevice"), "tube": q4["tube"]["where"]}))
        D.closeup(D.em()["mouth"], "tube-out-hand-open", 0.34, 0.22)
        re = D.rec("extubate"); es = D.em(); lg = F.case_run("C.runner.log.filter(e => /Extubated/.test(e.detail || e.text || '')).length"); live = F.ev("(() => { const m = __ov.exhibits.clinical.live.m; return { cap: m.s.capnogramPresent, gas: m.mon.gas, dev: m.s.airwayDevice, etco2: m.s.etco2 }; })()")
        ok("5: out past the lips registers 'Extubate' ONCE (C.done.extubate note %r; C.atExtubation %s; by hand %s), the engine's log has one extubation line (%s)" % ((re or {}).get("note"), F.case_run("!!C.atExtubation"), es["byHand"].get("extubate"), lg), D.done("extubate") and re["note"] == "Tube out." and F.case_run("!!C.atExtubation") and lg == 1, J({"rec": re, "log_n": lg}))
        ok("5: the monitor follows the engine, as it does for the button: the airway device is %s on the monitor's model and its gas line (the capnogram's source: a sealed mask or a connected circuit) went from %s to %s, so the monitor's capnogram is drawn no more (the engine's own capnogramPresent, %s, is minute ventilation above 0.3 and is not the monitor's)" % (live["dev"], gas0, live["gas"], live["cap"]), live["dev"] == "extubated" and gas0 is True and live["gas"] is False, J({"before": gas0, "after": live}))
        D.open("right", 1000); F.wait(800); q5 = D.tk()
        ok("5: opening the hand lays the drawn-out tube on its tray (tube %s, held %s): nothing stays in the air" % (q5["tube"]["where"], F.held()), q5["tube"]["where"] == "home" and not F.held(), J({"tube": q5["tube"]["where"], "held": F.held()}))
        bt = F.press_step("extubate", "Extubate", "Emerge"); a2 = D.rec("extubate"); sd = D.said(1); lg2 = F.case_run("C.runner.log.filter(e => /Extubated/.test(e.detail || e.text || '')).length")
        ok("5: the 'Extubate' button after the hand did it is a neutral line and adds nothing (again %s; %r; engine extubation lines %s)" % (a2["again"], sd[-1], lg2), a2["again"] is None and sd[-1][0] is False and lg2 == 1, J({"rec": a2, "said": sd}))
        r["how"] = "hand (grip, withdraw)"; r["ok"] = bool(D.done("extubate"))
    if SECTION_STOP <= 5: return F
    # ------------------------------------------------------------------------------------------------ 6 mask back on; agent off
    with stage(F, 6, "the mask back on with oxygen; the vaporizer dial to off") as r:
        D.reset_hands()
        for h in ("left", "right"): F.calibrate(h)
        mk = F.where("air:mask"); F.stand_at(mk["at"], 0.6, 0.35); F.close_on("right", F.where("air:mask")["at"]); mh = F.held(); fa = F.where("air:mask@face"); F.stand_at(fa["at"], 0.6, 0.35); F.go_to("right", F.where("air:mask@face")["at"]); F.wait(300); F.pinch("right", 0, 1000); F.wait(800)
        rc = D.rec("o2device"); sn = D.snap(); D.closeup(F.where("air:mask@face")["at"], "mask-back-over-the-nose-and-mouth", 0.4, 0.25)
        ok("6: the mask taken and opened over the nose and mouth after the tube is out registers 'Face mask oxygen on' ONCE (note %r; airway device %s; O2 flow %s L/min)" % ((rc or {}).get("note"), sn.get("airwayDevice"), sn.get("o2Flow")), mh == "air:mask" and D.done("o2device") and rc["note"] == "Face mask oxygen on." and sn.get("airwayDevice") == "mask", J({"rec": rc, "held": mh}))
        bt = F.press_step("o2device", "Face mask oxygen on", "Hand over"); a2 = D.rec("o2device"); sd = D.said(1)
        ok("6: the button after the hand did it is a neutral line (again %s; %r)" % (a2["again"], sd[-1]), a2["again"] is None and sd[-1][0] is False, J({"rec": a2, "said": sd}))
        # the vaporizer dial to off, by wrist roll (the dial is already a hand thing: this asserts what it registers)
        F.press_row("place:worktop", settle=1700); D.reset_hands()
        for h in ("left", "right"): F.calibrate(h)
        dial = F.where("mach:sevo"); F.stand_at(dial["at"], 0.5, 0.1); dial = F.where("mach:sevo"); hd = F.head(); axis = unit([hd[0] - dial["at"][0], 0, hd[2] - dial["at"][2]]); v0 = dial["value"]; ag0 = F.case_run("C.agentOffAt"); vap0 = F.snap().get("vaporizer")
        F.close_on("right", dial["at"])
        if (vap0 or 0) > 0:
            for k in range(18): F.ev(ROLL, ["right", axis, math.radians(10)]); F.wait(220)      # a positive roll turns the dial down (stage 13 of the continuous run turns it up with the negative)
        else:      # handed over with the vaporizer at 0: up a little, then back to off
            for k in range(3): F.ev(ROLL, ["right", axis, -math.radians(10)]); F.wait(220)
            for k in range(5): F.ev(ROLL, ["right", axis, math.radians(10)]); F.wait(220)
        F.pinch("right", 0, 700); F.wait(500); v1 = F.where("mach:sevo")["value"]; ag1 = F.case_run("C.agentOffAt")
        ok("6: the vaporizer dial turned to off by a pinch and a wrist roll sets C.agentOffAt (%s -> %s; dial %s -> %s; engine vaporizer %s -> %s), which the emergence rubric reads (+agentoff)" % (ag0, ag1, v0, v1, vap0, F.snap().get("vaporizer")), ag1 is not None and (F.snap().get("vaporizer") or 0) == 0, J({"agentOffAt": [ag0, ag1], "dial": [v0, v1]}))
        r["how"] = "hand (mask, dial)"; r["ok"] = bool(D.done("o2device") and ag1 is not None)
    if SECTION_STOP <= 6: return F
    # ------------------------------------------------------------------------------------------------ 8 the same state in the panel, the record and the debrief
    with stage(F, 8, "the same state in the XR panel, the monitor, the record and the debrief") as r:
        # the steps that stay buttons (named): closing, the haemodynamic check, the commands, the obstruction check, the stability call, the handover
        for aid, label, ph_ in (("closing", "The surgeon is closing", "Emerge"), ("reassess3", "hemodynamically stable", "Emerge"), ("commands", "open their eyes", "Emerge"), ("obstruction", "airway obstruction", "Hand over"), ("stable", "stable for transfer", "Hand over")):
            F.press_step(aid, label, ph_); F.wait(300)
        mine = ("untape", "suctionop", "cuffdown", "extubate", "o2device"); steps = F.st()["panel"]["steps"]; did = {q["text"]: q["did"] for q in steps}
        lab = {i: F.case_run("C.label(%s)" % J(i)) for i in mine}
        shown = {i: did.get(lab[i]) for i in mine if lab[i] in did}
        ok("8: the XR case panel ticks the steps the hands did, as it ticks the button's (listed on the open phase: %s)" % shown, bool(shown) and all(shown.values()), J({"panel_steps": steps[:14], "labels": lab}))
        done = D.done(); es = D.em()
        ok("8: every hand action is in C.done exactly as the case record keeps it, and in the kit's own list once each: %s" % sorted(es["byHand"]), all(i in done for i in mine) and sorted(es["byHand"]) == sorted(mine), J({"done": done, "byHand": es["byHand"]}))
        n_ev = {i: len([e for e in es["events"] if e["what"] == "step" and e.get("step") == i]) for i in mine}
        ok("8: each was registered once in the kit's event record: %s" % n_ev, all(v == 1 for v in n_ev.values()), J(n_ev))
        F.press_step("handover", "Hand over to the PACU nurse", "Hand over"); F.pg.wait_for_function("!!(__ov.periop.run && __ov.periop.run.sheet)", timeout=40000); F.wait(2500); e = F.st(); txt = (e["page"].get("text") or "")
        sec = ""
        if "Done with your hands" in txt:
            lines = txt[txt.find("Done with your hands"):].split("\n")[1:]; keep = []
            for ln in lines:
                if "by hand (" not in ln: break
                keep.append(ln)
            sec = "Done with your hands\n" + "\n".join(keep)      # the list only: the lines that say 'by hand ('
        cnt = {i: sec.count(lab[i]) for i in mine}
        ok("8: the debrief (read on the room's panel, session still presenting) has one 'Done with your hands' list with each hand action once: %s; 'by hand (' appears %s times" % (cnt, sec.count("by hand (")), e["presenting"] and txt.count("Done with your hands") == 1 and all(v == 1 for v in cnt.values()) and sec.count("by hand (") == len(mine), J({"len": len(txt), "head": txt[:120], "sec": sec[:400]}))
        em = F.case_run("(() => { const s = C.sheet('emergence'); return s ? s.items.map(q => [q.id || q.step || q.text, q.points ?? q.score ?? null, q.done ?? q.performed ?? null]).slice(0, 14) : null; })()")
        F.shot("debrief") if False else None; shot(F, "09-debrief-in-the-room")
        r["how"] = "ray (panel, debrief)"; r["ok"] = bool(e["presenting"])
    return F


def run_eyes(p):
    """The eye tape in a standard case (bay 1): taking a strip, dropping it away from the lid (recoverable), placing one on each lid."""
    F = Full(p); s = F.s; D = Drive(F, globals()); D.pics = lambda name: shot(F, "x-" + name)
    started = begin_in_xr(F, 1); F.a = Airway(s)
    ok("7: a standard induction case started from inside the XR session (kind %s)" % F.case_run("C.kind"), started and F.case_run("C.kind") == "standard", "")
    D.at_head(); K0 = D.em()
    ok("7: the roll's strip is offered (usable) and no tape is on the face yet (shown %s)" % D.tape_shown(), F.where("tape:strip")["usable"] and D.tape_shown() == [False, False] and not D.done("eyes"), J({"where": F.where("tape:strip")}))
    shot(F, "10-tape-roll-at-the-head-of-the-bed")
    with stage(F, 7, "tape the eyes by hand: guards, a dropped strip, one strip on each lid") as r:
        # unrelated gestures first
        lid = D.lids()[0]; F.go_to("right", D.add(lid, [0, 0.04, 0]))
        for k in range(8): F.ev(ROLL, ["right", [0, 1, 0], math.radians(15)]); F.wait(120)
        F.ev(SETQ, ["right", [0, 0, 0, 1]]); F.wait(300); D.at_head(); got = F.press_step("sniff", "Sniffing position", "Pre-oxygenate")
        ok("7: a wrist roll over the lid and a ray press on an unrelated step ('Sniffing position') do not tape the eyes", got and got["did"] and not D.done("eyes") and D.em()["placed"] == [False, False], J({"done": D.done(), "placed": D.em()["placed"]}))
        # a brief pinch on the strip and open at once
        held = D.take_strip("right"); D.open("right", 900); s1 = D.em()
        ok("7: a brief pinch on the strip, opened where it was, leaves it on the roll and records nothing (held %s; placed %s; strip parent %s)" % (held, s1["placed"], s1["strip"]["parent"]), held == "tape:strip" and s1["placed"] == [False, False] and not D.done("eyes") and s1["strip"]["parent"] == "tape_roll" and not F.held(), J({"events": [e["what"] for e in s1["events"]]}))
        # (b) dropped away from the lid: 5.5 cm to the side (a place is near, the tape is not on the lid), then far away
        D.tape_one(0, "right", off=(0.055, 0.0, 0.0)); s2 = D.em(); sd = D.said(2)
        ok("7: a strip carried to the lid and let go 5.5 cm off it is NOT on the lid: it goes back on the roll (strip parent %s, held %s), nothing is recorded (placed %s, eyes done %s), a line says so: %r" % (s2["strip"]["parent"], F.held(), s2["placed"], D.done("eyes"), sd[-1:]), s2["strip"]["parent"] == "tape_roll" and not F.held() and s2["placed"] == [False, False] and not D.done("eyes") and any(e["what"] == "strip_off_the_lid" for e in s2["events"]), J({"events": s2["events"][-3:], "said": sd}))
        shot(F, "11-tape-dropped-off-the-lid-back-on-the-roll")
        D.tape_one(0, "right", off=(0.0, 0.18, 0.12)); s3 = D.em()
        ok("7: a strip let go far from either lid (18 cm up, 12 cm along) is put back on the roll too (placed %s, held %s)" % (s3["placed"], F.held()), s3["strip"]["parent"] == "tape_roll" and not F.held() and s3["placed"] == [False, False] and any(e["what"] == "strip_dropped" for e in s3["events"]), J({"events": [e["what"] for e in s3["events"]][-4:]}))
        w = F.where("tape:strip"); held = D.take_strip("right"); F.pinch("right", 0, 700)
        ok("7: the dropped strip can be taken again from the roll (usable %s, held %s)" % (w["usable"], held), w["usable"] and held == "tape:strip", J({"held": held}))
        # one strip on lid L
        D.tape_one(0, "right"); s4 = D.em(); F.wait(500)
        ok("7: a strip opened over the left lid is on it (placed %s) and drawn by the room's fit (tape shown %s); 'Tape the eyes' is NOT recorded after one strip" % (s4["placed"], D.tape_shown()), s4["placed"] == [True, False] and D.tape_shown() == [True, False] and not D.done("eyes"), J({"placed": s4["placed"], "shown": D.tape_shown(), "fit": F.ev("__ov.periop.props.eyeTape.fit.map(q => q && [q.onSkin, q.of])")}))
        shot(F, "12-one-strip-on-the-left-lid")
        D.tape_one(1, "right"); s5 = D.em(); F.wait(600); rc = D.rec("eyes")
        ok("7: the strip on the second lid registers 'Tape the eyes' ONCE (C.done.eyes note %r; both strips shown %s; lids closed %s)" % ((rc or {}).get("note"), D.tape_shown(), F.ev("__ov.periop.props.eyeTape.eyesClosed")), D.done("eyes") and s5["placed"] == [True, True] and D.tape_shown() == [True, True] and "eyes" in s5["byHand"] and rc["note"] == "Eyes taped closed.", J({"rec": rc, "shown": D.tape_shown()}))
        shot(F, "13-both-lids-taped")
        ok("7: nothing more to take: the strip is not offered again (usable %s) and the lids are not places any more" % F.where("tape:strip")["usable"], not F.where("tape:strip")["usable"] and not F.where("tape@L")["usable"], "")
        bt = F.press_step("eyes", "Tape the eyes", "Induce"); a2 = D.rec("eyes"); sd = D.said(1)
        ok("7: the button 'Tape the eyes' after the hands did it is a neutral line and writes nothing (again %s; %r)" % (a2["again"], sd[-1]), a2["again"] is None and a2["t"] == rc["t"] and sd[-1][0] is False, J({"rec": a2, "said": sd}))
        r["how"] = "hand (strip from the roll, open over the lid)"; r["ok"] = bool(D.done("eyes"))
    ok("7: no page errors", not F.s.errs, J(F.s.errs[:3]))
    return F


with sync_playwright() as p:
    F = None
    try:
        F = run_emergence(p)
        if SECTION_STOP >= 7:
            try: F.s.b.close()
            except Exception: pass
            F = run_eyes(p)
    except Exception as e:
        import traceback; traceback.print_exc(); ok("the run completed", False, repr(e)[:400])
    finally:
        try:
            if F is not None:
                errs = [e for e in F.s.errs]; gl = [w for w in F.s.warns if "GL_INVALID" in w]
                ok("no page errors and no graphics errors (any 401 or 403 counts)", not errs and not gl, J((errs + gl)[:4]))
                sq = F.ev("window.__sq"); ok("the whole run used tracked hands only: the runtime fired %s squeeze events" % sq, sq == 0, str(sq))
        except Exception as e: print("final checks:", repr(e)[:200])
        good = sum(1 for c in CHECKS if c["ok"]); json.dump({"checks": CHECKS, "stages": STAGES}, open(os.path.join(OUT, "xr_manual.json"), "w"), indent=1)
        print(f"xr_manual_check: {good} of {len(CHECKS)} pass (EMULATED headset: IWER; no XR device)")
        try: F.s.b.close()
        except Exception: pass
        sys.exit(0 if good == len(CHECKS) else 1)
