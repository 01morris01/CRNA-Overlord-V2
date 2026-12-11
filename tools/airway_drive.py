"""airway_drive.py: the shared steps for laryngoscopy and intubation BY HAND in the operating room (world/js/or_tube.js,
world/js/or_lx_ui.js, world/js/or_manip.js), for every check that needs a tube put in the way a student now does it.

   from airway_drive import Airway
   a = Airway(session)            # a hands_drive.Session with a running case, at the head of the bed
   a.induce()                     # test setup, said as such: the induction drugs through the case's own calls
   a.intubate()                   # blade to the mouth, in, across, lift; tube in, aimed, through; blade out; cuff, stylet, circuit

Everything is a real press on the picture: on a phone a TOUCH (CDP Input.dispatchTouchEvent), on a desktop the mouse. The
laryngoscope is picked up and its tip dragged to the lips on the picture; from there the picture is the operator's view and
the instruments are moved with the controls on it (BLADE, LIFT, TUBE, AIM): the driver puts a finger on a control and drags,
in small steps, reading the kit's state after every step. Nothing here calls the case's actions or the kit's functions for
the airway: if dragging does not do it, the check fails.

Emulation only: a Chrome window at a phone's size with touch. Not a real device, and not a headset; pose() feeds the kit's
hand-input interface with a made-up tracked hand (what a WebXR source will feed) so that path is exercised too."""
import math

TK = "__ov.periop.kits.find(q => q.name === 'orTube')"
SN = "(() => { const C = __ov.periop.case, s = C.runner.snapshot(); return { dev: s.airwayDevice, prog: !!s.intubationInProgress, attempts: s.intubationAttemptCount, outcome: s.lastIntubationOutcome, done: Object.keys(C.done), notes: { blade: (C.done.blade || {}).note || '', tube: (C.done.tube || {}).note || '' }, said: C.lastSay, t: s.t, capno: !!s.capnogramPresent, etco2: s.etco2, spo2: s.spo2, mode: s.ventMode, maskOn: !!C.maskOn, squeezes: C.orKit ? C.orKit.squeezes : 0 } })()"
GAIN = {"blade": 0.0005, "sweep": 0.00022, "lift": 0.0003, "tube": 0.0009}      # metres of instrument per pixel of finger (world/js/or_lx_ui.js GAIN)


class Airway:
    def __init__(self, s, step_ms=22):
        self.s, self.pg, self.step_ms, self.trace = s, s.pg, step_ms, []
        self.cdp = s.ctx.new_cdp_session(s.pg) if s.mobile else None

    # ---- reading
    def tk(self): return self.s.ev(TK + ".state()")
    def sn(self): return self.s.ev(SN)
    def held(self): return self.s.ev("__ov.hands.held && __ov.hands.held.id")
    def screen(self, p): return self.s.ev("(p) => " + TK + ".input.screenOf({ x: p[0], y: p[1], z: p[2] })", p)
    def open_area(self):
        """The part of the picture a finger can reach: inside the panel's insets."""
        i = self.s.ev("__ov.world.insets"); return (i["l"] + 6, i["t"] + 6, self.s.w - i["r"] - 6, self.s.h - i["b"] - 6)
    def free_point(self, prefer=None, avoid=None):
        """A point of the open picture that is on the picture itself and on no thing a tap would take (so a press there is a press on nothing):
        where a student would put a finger down to move the tool they hold. Scans outward from `prefer`."""
        self.s.wait(320)      # the "In reach" row redraws four times a second: let it settle, and keep clear of where it shows (the bottom of the open picture)
        x0, y0, x1, y1 = self.open_area(); px, py = prefer or ((x0 + x1) / 2, y0 + (y1 - y0) * 0.5)
        st = self.tk() or {}; g = st.get("geometry") or {}; h = g.get("handle") if (st.get("scope") or {}).get("inMouth") else None      # not on the laryngoscope in the mouth: a press on it moves it (its handle lifts)
        avoid = list(avoid or []) + ([(h[0][0] + (h[1][0] - h[0][0]) * k / 6, h[0][1] + (h[1][1] - h[0][1]) * k / 6) for k in range(-2, 8)] if h else [])
        cands = sorted(((x, y) for x in range(int(x0) + 24, int(x1) - 20, 28) for y in range(int(y0) + 70, int(y1) - 120, 28)), key=lambda q: math.hypot(q[0] - px, q[1] - py))
        for x, y in cands:
            if avoid and any(math.hypot(x - ax, y - ay) < 64 for ax, ay in avoid): continue
            if self.s.ev("([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && e.tagName === 'CANVAS' && !__ov.hands.peek({ clientX: x, clientY: y }); }", [x, y]): return (x, y)
        raise RuntimeError("no free point of the picture to put a finger on")

    # ---- a finger (or the mouse)
    def down(self, x, y):
        self.at = (x, y)
        if self.cdp: self.cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
        else: self.pg.mouse.move(x, y); self.s.wait(60); self.pg.mouse.down()
        self.s.wait(self.step_ms)
    def move(self, x, y):
        self.at = (x, y)
        if self.cdp: self.cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y}]})
        else: self.pg.mouse.move(x, y)
        self.s.wait(self.step_ms)
    def up(self):
        if self.cdp: self.cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        else: self.pg.mouse.up()
        self.s.wait(120)
    def tap(self, x, y): self.down(x, y); self.up()
    def clamp(self, x, y):
        x0, y0, x1, y1 = self.open_area(); return (max(x0 + 4, min(x1 - 4, x)), max(y0 + 4, min(y1 - 4, y)))
    def drag_by(self, dx, dy, steps=None, start=None, sample=None, until=None, lift=True, tag="", wrap=True):
        """Put a finger down at `start` (default: a free point), move it by (dx, dy) in small steps, and let go. After every step `sample(state)`
        is appended to the trace; stops early when until(state) is true. If the finger would leave the open picture it is lifted, put down again
        where it began and the rest of the movement goes on from there (as a hand does on a small screen). Returns the list of states."""
        steps = steps or max(4, int(math.hypot(dx, dy) / 7)); sx, sy = start or self.free_point(); out = []; x, y = sx, sy; self.down(x, y); ux, uy = dx / steps, dy / steps
        for _ in range(steps):
            nx, ny = x + ux, y + uy
            if wrap and (nx, ny) != self.clamp(nx, ny): self.up(); x, y = sx, sy; self.down(x, y); nx, ny = x + ux, y + uy      # out of room: lift the finger and carry on from where it began
            x, y = nx, ny; self.move(x, y); st = self.tk(); out.append(st); self.trace.append((tag, sample(st) if sample else None))
            if until and until(st): break
        if lift: self.up()
        return out

    # ---- picking up, putting, pressing, holding: a tap on the thing where it is in the open picture, otherwise its button in the "In reach" row
    def _inside(self, thing):
        q = self.s.where(thing); x0, y0, x1, y1 = self.open_area()
        if q and q.get("front") and q.get("usable") and not (x0 + 10 < q["x"] < x1 - 10 and y0 + 10 < q["y"] < y1 - 10):
            # 10 Dec 2026: a thing whose middle is just past the edge of the open picture (the circuit on the mask, in landscape, 18 px under the panel) still shows part of itself. A finger goes on the part that shows:
            # the nearest point inside the picture, if a tap THERE is a tap on that same thing (the hands' own answer). Otherwise it is not on the picture.
            cx, cy = max(x0 + 12, min(x1 - 12, q["x"])), max(y0 + 12, min(y1 - 12, q["y"]))
            if abs(cx - q["x"]) <= 36 and abs(cy - q["y"]) <= 36 and self.s.ev("([x, y, id]) => { const e = document.elementFromPoint(x, y), h = e && e.tagName === 'CANVAS' ? __ov.hands.peek({ clientX: x, clientY: y }) : null; return !!h && (h.id === id || (h.thing && h.thing.id === id)); }", [cx, cy, thing]): q = dict(q, x=cx, y=cy)
        return q if q and q.get("front") and q.get("usable") and x0 + 10 < q["x"] < x1 - 10 and y0 + 10 < q["y"] < y1 - 10 and self.s.ev("([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && e.tagName === 'CANVAS'; }", [q["x"], q["y"]]) else None
    def take(self, thing):
        """Returns how it was reached: 'picture', 'in-reach row', or None when it was not offered."""
        q = self._inside(thing); how = None
        if q: self.tap(q["x"], q["y"]); how = "picture"
        else:
            self.s.wait(350); b = self.pg.locator(f'#reachBar button[data-id="{thing}"]')
            if b.count() and b.is_visible():
                b.scroll_into_view_if_needed(); bb = b.bounding_box(); self.last_button = (round(bb["width"]), round(bb["height"])); b.tap() if self.s.mobile else b.click(); how = "in-reach row"
        self.s.wait(550); return how
    use = take
    def hold(self, thing, ms):
        """Press and hold; returns (how, the kit's state while held)."""
        q = self._inside(thing); how = "picture"
        if q: x, y = q["x"], q["y"]
        else:
            self.s.wait(350); b = self.pg.locator(f'#reachBar button[data-id="{thing}"]')
            if not (b.count() and b.is_visible()): return (None, self.tk())
            b.scroll_into_view_if_needed(); bb = b.bounding_box(); x, y = bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2; how = "in-reach row"
        self.down(x, y); self.s.wait(ms); mid = self.tk(); self.up(); self.s.wait(450); return (how, mid)
    def _reach_row(self, thing):
        b = self.pg.locator(f'#reachBar button[data-id="{thing}"]')
        if b.count() and b.is_visible():
            b.scroll_into_view_if_needed(); b.tap() if self.s.mobile else b.click(); self.s.wait(550); return "in-reach row"
        return None
    def put_back(self): self.s.ev("(() => { const b = document.querySelector('.hheld [data-back]'); if (b) b.click(); })()"); self.s.wait(500)

    # ---- the laryngoscope to the lips: dragged on the picture
    def to_mouth(self, tool, max_tries=4, sample=None):
        """Drag the tool you hold so that its tip comes to its place at the mouth: toward where the lips are on the glass, from where the tip is."""
        key = "lips" if tool == "scope" else "tubeLips"; out = []
        if self.tk()[tool]["where"] == "hand": out += self.drag_by(0, -6, steps=2, sample=sample, tag=tool + " out of the hand")      # the first touch of a drag takes it from your hand into the picture; then look where it is
        for _ in range(max_tries):
            st = self.tk(); t = st[tool]
            if t["inMouth"]: break
            a = self.screen(t["aim"]); b = self.screen(st["geometry"][key])
            out += self.drag_by(b["x"] - a["x"], b["y"] - a["y"], sample=sample, until=lambda q: q[tool]["inMouth"], tag=tool + " to the mouth")
        self.s.wait(900); self.head_settled(); return out      # the picture goes to the operator's eye
    def head_settled(self, limit_ms=6000):
        """Wait until the figure's head has finished moving to where the kit wants it (js/or_tube.js HEADPOSE: it is extended when the laryngoscope is picked up)."""
        for _ in range(limit_ms // 100):
            h = self.tk().get("head")
            if not h or h["settled"]: return h
            self.s.wait(100)
        return self.tk().get("head")
    @staticmethod
    def at_rest(q, p):
        """A room point drawn on the head now, taken to where it was with the head as the figure was made (state().head.toRest, column-major): for asking whether something moved IN the head."""
        h = q.get("head"); e = h and h.get("toRest")
        if not e: return list(p)
        return [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]]

    # ---- the operator's controls (the picture is the operator's view): a finger on a control, dragged
    def controls(self): return (self.tk().get("operator") or {}).get("controls") or {}
    def pad(self, name, dx=0, dy=0, sample=None, until=None, tag=None, step_px=6, at=None):
        """A finger put on the control `name` and dragged by (dx, dy) px in steps of about step_px, then lifted. The finger may travel beyond the control's
        edge (it keeps the control), but never off the glass: a long movement is made in several strokes, as a thumb does it."""
        out = []; left_x, left_y = dx, dy
        while abs(left_x) > 0.5 or abs(left_y) > 0.5:
            c = self.controls().get(name)
            if not c: raise RuntimeError("the control '%s' is not on the picture" % name)
            sx, sy = at or (c["x"] + c["w"] / 2, c["y"] + c["h"] / 2 + (c["h"] * 0.25 if (left_y < 0 and not at) else -c["h"] * 0.2 if (left_y > 0 and not at) else 0))
            room_y = (sy - 8) if left_y < 0 else (self.s.h - 8 - sy); room_x = (sx - 8) if left_x < 0 else (self.s.w - 8 - sx)
            mx = max(-room_x, min(room_x, left_x)); my = max(-room_y, min(room_y, left_y)); mx = max(-150, min(150, mx)); my = max(-150, min(150, my)); n = max(2, int(math.hypot(mx, my) / step_px)); stop = False
            self.down(sx, sy)
            for i in range(1, n + 1):
                self.move(sx + mx * i / n, sy + my * i / n); st = self.tk(); out.append(st); self.trace.append((tag or name, sample(st) if sample else None))
                if until and until(st): stop = True; break
            self.up(); left_x -= mx; left_y -= my
            if stop: break
        return out
    def blade(self, m=0.0, across_m=0.0, **kw):
        """BLADE: advance by m metres (negative withdraws); carry it across by across_m (positive toward the patient's left, the picture's left)."""
        return self.pad("blade", dx=-across_m / GAIN["sweep"], dy=-m / GAIN["blade"], **kw)
    def lift(self, m, **kw):
        """LIFT: m metres along the handle; negative lowers it and, past nothing, rocks the handle back on the upper teeth."""
        return self.pad("lift", dy=-m / GAIN["lift"], **kw)
    def tube(self, m, **kw): return self.pad("tube", dy=-m / GAIN["tube"], **kw)
    def aim(self, left, forward):
        """AIM: a finger put down on the pad where the tip is to be steered (left and forward, each -1..1) and lifted."""
        c = self.controls()["aim"]; top, bot = 20, 6; cx = c["x"] + c["w"] / 2; cy = c["y"] + top + (c["h"] - top - bot) / 2
        self.tap(cx - left * (c["w"] / 2 - 12), cy - forward * ((c["h"] - top - bot) / 2 - 10)); return self.tk()
    def closer(self):
        """The "Closer look (magnified)" button."""
        c = self.controls()["zoom"]; self.tap(c["x"] + c["w"] / 2, c["y"] + c["h"] / 2); self.s.wait(600); return self.tk()
    def pressure(self):
        c = self.controls()["elm"]; self.tap(c["x"] + c["w"] / 2, c["y"] + c["h"] / 2); return self.tk()

    # ---- whole steps, for checks that only need the tube in
    def induce(self):
        """TEST SETUP: the induction drugs through the case's own calls, so that the engine allows laryngoscopy."""
        self.s.ev("(() => { const C = __ov.periop.case; for (const [d, mg] of [['Propofol', 200], ['Rocuronium', 50]]) { const r = C.draw(d, mg, 'mg'); if (r.ok) C.give(r.syringe.id); } })()"); self.s.wait(1200)
    def blade_in(self, lift=1.0, which="air:scope"):
        """Pick the laryngoscope up, bring its tip to the lips, advance it to where this blade lifts from, carry it to the middle, and lift."""
        self.take(which); self.to_mouth("scope"); q = self.tk()
        self.blade(m=q["scope"]["seatM"] * 0.6); self.blade(across_m=0.02, until=lambda q: q["scope"]["x"] >= -0.0005)
        self.blade(m=0.08, until=lambda q: q["scope"]["depth"] >= 0.995, step_px=3); q = self.tk(); self.blade(m=(1 - q["scope"]["depth"]) * q["scope"]["seatM"], step_px=2)
        if lift > 0: self.lift(0.04, until=lambda q: q["scope"]["lift"] >= lift - 0.02)
        return self.tk()
    def tube_in(self, cm=21.5, aim=None):
        """Take the tube with the TUBE control, bring it to the mouth, aim its tip, and advance it."""
        self.tube(0.2, until=lambda q: q["tube"]["inMouth"]); g = self.tk()["geometry"]["glottisAim"]; self.aim(*(aim or g))
        self.tube(0.4, until=lambda q: q["tube"]["depthCm"] >= cm or q["tube"]["blocked"]); return self.tk()
    def blade_out(self):
        r = self.lift(-0.04, until=lambda q: q["scope"]["lift"] <= 0.02) + self.blade(m=-0.3, until=lambda q: not q["scope"]["inMouth"]); self.s.wait(900); return r
    def finish(self, cuff_ms=700):
        """Syringe on the pilot balloon and held (cuff up), then the stylet out, then the circuit onto the tube (the order the owner directed, 2 Dec 2026). Returns how each was reached."""
        how = {"syringe": self.take("air:syringe")}; how["pilot"] = self.use("air:syringe@pilot"); how["cuff"] = self.hold("air:cuff", cuff_ms)[0]; self.s.wait(500); how["stylet"] = self.use("air:stylet")
        if self.tk()["styletIn"]: how["stylet"] = self._reach_row("air:stylet") or how["stylet"]      # the ring may stand where a press on the picture lands on something else (the tube now lies 1 cm farther out with the blade out): the same step from the "In reach" row
        how["circuit"] = self.take("air:circuit"); how["onto"] = self.use("air:circuit@tube"); self.s.wait(700); return how
    def wait_engine(self, seconds=20):
        for _ in range(seconds * 4):
            q = self.sn()
            if q["dev"] == "intubated" or not q["prog"]: break
            self.s.wait(250)
        return self.sn()
    def intubate(self, which="air:scope"):
        self.blade_in(which=which); self.tube_in(); self.blade_out(); self.put_back(); self.finish(); return self.wait_engine()

    # ---- a tracked hand (what a WebXR source will feed): poses through the kit's own hand-input interface
    def pose(self, kind, hand_id, pos):
        return self.s.ev("([kind, id, p]) => { const cam = __ov.world.camera, o = cam.getWorldPosition(cam.position.clone()), d = [p[0] - o.x, p[1] - o.y, p[2] - o.z], n = Math.hypot(...d) || 1; return " + TK + ".input.feed(kind, { id, hand: id.endsWith('left') ? 'left' : 'right', ray: { origin: [o.x, o.y, o.z], dir: d.map(v => v / n) }, pose: { pos: p, quat: [0, 0, 0, 1] } }); }", [kind, hand_id, pos])
    def pose_path(self, hand_id, a, b, steps=20, sample=None, until=None, tag="pose"):
        out = []
        for i in range(1, steps + 1):
            p = [a[k] + (b[k] - a[k]) * i / steps for k in range(3)]; self.pose("move", hand_id, p); self.s.wait(self.step_ms); st = self.tk(); out.append(st); self.trace.append((tag, sample(st) if sample else None)); self.last_pose = p
            if until and until(st): break
        return out


# ---- the circuit's two limbs: are they under or inside anything? Measured, not eyeballed: rays are cast straight down through points along each
# limb's own center line (the centers of its rings), from 1.2 m above. Anything whose surface is above the limb's underside at that point has
# the limb under it or inside it. The machine (the limbs end under its shelf, at its ports), the cables at the table's side, and the airway's
# own things are left out; what remains is the patient, what the patient lies on, and the table.
LIMBS_UNDER = r"""(async () => { const THREE = await import('three'); const sc = __ov.world.scene, rc = new THREE.Raycaster(); rc.far = 3; const R = 0.0115;
  const skip = (o) => { for (let p = o; p; p = p.parent) if (/^limb_|circuit_end|face_mask|reservoir_bag|laryngoscope|tracheal_tube|cuff_syringe|eq_anesthesia_machine|bedside_cables/.test(p.name)) return true; return false; };
  const named = (o) => { const n = []; for (let p = o; p && n.length < 3; p = p.parent) n.push(p.name || p.type); return n.join(' < '); };
  const targets = []; sc.traverse((o) => { if (o.isMesh && o.visible && !skip(o)) targets.push(o); }); const out = { samples: 0, under: 0, worst_m: 0, what: {}, limbs: [] };
  for (const nm of ['limb_inspiratory', 'limb_expiratory']) { const m = sc.getObjectByName(nm), pos = m.geometry.attributes.position, per = 13, rings = pos.count / per; let under = 0, n = 0, len = 0, prev = null, minY = 9;
    for (let i = 0; i < rings; i++) { const c = new THREE.Vector3(); for (let j = 0; j < 12; j++) c.add(new THREE.Vector3().fromBufferAttribute(pos, i * per + j)); c.multiplyScalar(1 / 12); m.localToWorld(c); if (prev) len += prev.distanceTo(c); prev = c.clone(); minY = Math.min(minY, c.y); n++;
      rc.set(new THREE.Vector3(c.x, c.y + 1.2, c.z), new THREE.Vector3(0, -1, 0)); const hits = rc.intersectObjects(targets, false).filter((h) => h.point.y > c.y - R + 0.002 && h.point.y < c.y + 1.19);
      if (hits.length) { under++; out.worst_m = Math.max(out.worst_m, +(hits[0].point.y - (c.y - R)).toFixed(3)); for (const h of hits.slice(0, 1)) out.what[named(h.object)] = (out.what[named(h.object)] || 0) + 1; } }
    out.samples += n; out.under += under; out.limbs.push({ name: nm, samples: n, under, length_m: +len.toFixed(2), lowest_m: +minY.toFixed(2) }); }
  return out; })()"""


def limbs_under(s):
    """How many of the points along the two limbs have the patient, the bedding or the table above them. See LIMBS_UNDER."""
    return s.ev(LIMBS_UNDER)


# ---- the tube at the mouth: does its shaft pass through the figure's skin or teeth on the way in? Measured, not eyeballed, and with no code shared with
# the drawing (world/js/or_tube.js tubePose): the tube's centre line is rebuilt here from the tube object's own matrix and the bend radii, kink and length the
# state reports, and rays are cast along it (the centre and eight lines round it at `rim` of the tube's radius) from `out_m` outside the teeth point to
# `in_m` inside it, against the figure's body and teeth as they are drawn at that moment (jaw morph included; front faces only, as the skin is drawn).
# The figure's tongue is counted apart: the tube does pass through its surface inside the mouth (the tongue does not move aside: a stated simplification).
TUBE_THROUGH = r"""async ([out_m, in_m, rim]) => { const THREE = await import('three'); const K = __ov.periop.kits.find(q => q.name === 'orTube'), st = K.state(), tb = st.tube; if (!tb || tb.where !== 'mouth') return null;
  const tube = __ov.world.scene.getObjectByName('tracheal_tube'), root = tube.parent, R = tb.bendRadiusM, Rn = tb.outerRadiusM, SK = tb.kinkM, LEN = tb.len_mm / 1000, L = tb.marksAtTeethCm / 100, r = tb.od_mm / 2000 * rim; tube.updateWorldMatrix(true, false);
  const solid = [], tongue = []; root.traverse((o) => { if (!o.isMesh || !o.visible) return; for (let q = o; q && q !== root; q = q.parent) if (/^(laryngoscope|tracheal_tube|airway_view)/.test(q.name)) return; if (/^tongue/i.test(o.name)) tongue.push(o); else if (/^(body|head|teeth)/i.test(o.name) || o.isSkinnedMesh) solid.push(o); });
  // the centre line is rebuilt here from the numbers the state reports: the tube's own arc (radius Rn) from the machine end to the teeth (SK), then a circle of radius R continuing it (same tangent, same side): written out again here, not read from the drawing's code
  const cl = (s) => { if (s <= SK || R === Rn) { const th = s / Rn; return { y: Rn * (1 - Math.cos(th)), z: Rn * Math.sin(th), ty: Math.sin(th), tz: Math.cos(th) }; } const th = SK / Rn, cy = Rn * (1 - Math.cos(th)), cz = Rn * Math.sin(th), ty = Math.sin(th), tz = Math.cos(th), ny = Math.cos(th), nz = -Math.sin(th), ph = (s - SK) / R;
    return { y: cy + R * Math.sin(ph) * ty + R * (1 - Math.cos(ph)) * ny, z: cz + R * Math.sin(ph) * tz + R * (1 - Math.cos(ph)) * nz, ty: Math.cos(ph) * ty + Math.sin(ph) * ny, tz: Math.cos(ph) * tz + Math.sin(ph) * nz }; };
  const P = (s, a) => { const g = cl(s), c = new THREE.Vector3(0, g.y, g.z); if (a != null) { const n = new THREE.Vector3(0, g.tz, -g.ty).multiplyScalar(-1); c.addScaledVector(n, Math.cos(a) * r).x += Math.sin(a) * r; } return c.applyMatrix4(tube.matrixWorld); };
  const rc = new THREE.Raycaster(), s0 = LEN - L, hits = [], tg = []; let lines = 0;
  for (const a of [null, 0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k == null ? null : k * Math.PI / 4))) { lines++; for (let s = s0 - out_m; s < s0 + in_m; s += 0.002) { const p = P(s, a), q = P(s + 0.002, a), d = q.clone().sub(p), far = d.length(); rc.set(p, d.normalize()); rc.far = far;
      const h = rc.intersectObjects(solid, false)[0]; if (h) hits.push({ mm: Math.round((s - s0) * 1000), what: h.object.name, line: a == null ? 'centre' : Math.round(a * 180 / Math.PI) }); const t = rc.intersectObjects(tongue, false)[0]; if (t) tg.push(Math.round((s - s0) * 1000)); } }
  const teeth = P(s0), tip = P(LEN); return { lines, hits, firstTongue_mm: tg.length ? Math.min(...tg) : null, teethPointDrawn: teeth.toArray(), tipDrawn: tip.toArray(), jaw: st.jaw, figureMeshes: solid.map((o) => o.name) }; }"""


def tube_through(s, out_m=0.07, in_m=0.012, rim=0.9):
    """What of the figure (skin, teeth) the tube's shaft passes through between `out_m` outside its teeth point and `in_m` inside. See TUBE_THROUGH."""
    return s.ev(TUBE_THROUGH, [out_m, in_m, rim])


# ---- the drawn tube against the model (kit.probe, js/or_tube_probe.js): one number each for the tip, the cuff, the depth mark and where the drawn route went
PROBE = "__ov.periop.kits.find(q => q.name === 'orTube').probe"


def probe_frame(s):
    """Every place the code puts the tip, the cuff and the teeth mark, measured on the drawn meshes (js/or_tube_probe.js frame())."""
    return s.ev(PROBE + ".frame()")


def agreement(f, tol=2.0):
    """The failures (a list of strings; empty when all agree) of: the drawn tip against the model's, the visible end of the mesh against the tube's length, the drawn cuff against the tube's own dimensions
    and against the model's cuff-below-the-folds, the mark where the drawn tube crosses the incisors against the depth the state reports, and the model's tube state against where the DRAWN route crosses the folds' level
    (the zone test of airway_model.js run on the mesh's own crossing). `tol` in millimetres."""
    m, d, r = f["model"], f["drawn"], f["drawnRoute"]; bad = []
    if d["tipToModelTip_mm"] is not None and d["tipToModelTip_mm"] > tol: bad.append(f"drawn tip {d['tipToModelTip_mm']} mm from the model's tip")
    if d["visibleTipAxial_mm"] is not None and abs(d["visibleTipAxial_mm"]) > tol: bad.append(f"visible end of the mesh {d['visibleTipAxial_mm']} mm from the tube's length")
    cf = d["cuffFromTip_mm"]
    if cf and (abs(cf[0] - 22) > tol or abs(cf[1] - 64) > tol): bad.append(f"drawn cuff {cf} mm from the tip, the tube's own dimensions say [22, 64]")
    tc = d["teethCross"]
    if not tc or abs(tc["depth_mm"] - m["L_mm"]) > tol: bad.append(f"mark at the incisors {tc and tc['depth_mm']} mm against the reported depth {m['L_mm']} mm")
    if m["cuffBelowFolds_mm"] is not None and r.get("cuffBelowFoldsDrawn_mm") is not None and abs(m["cuffBelowFolds_mm"] - r["cuffBelowFoldsDrawn_mm"]) > tol: bad.append(f"cuff below the folds: model {m['cuffBelowFolds_mm']} mm, drawn {r['cuffBelowFoldsDrawn_mm']} mm")
    st = m["state"]; want = "trachea" if st in ("between_folds", "cuff_at_folds", "tracheal") or st.startswith("mainstem") else "esophagus" if st == "esophageal" else None
    if want and r.get("zone") != want: bad.append(f"state {st}: the drawn route crosses the folds' level in zone {r.get('zone')} (expected {want})")
    if st.startswith("mainstem") and r["tipAxialFromCords_mm"] < f["anatomy"]["tracheaLen_mm"]: bad.append(f"state {st}: the drawn tip is {r['tipAxialFromCords_mm']} mm below the cords, short of the carina at {f['anatomy']['tracheaLen_mm']} mm")
    if st in ("between_folds", "cuff_at_folds", "tracheal") and r["tipFromTrachealAxis_mm"] > tol + 2: bad.append(f"state {st}: the drawn tip is {r['tipFromTrachealAxis_mm']} mm off the tracheal axis")
    return bad
