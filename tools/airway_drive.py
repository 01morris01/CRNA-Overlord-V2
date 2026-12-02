"""airway_drive.py: the shared steps for intubating BY HAND in the operating room (world/js/or_tube.js, world/js/or_manip.js),
for every check that needs a tube put in the way a student now does it.

   from airway_drive import Airway
   a = Airway(session)            # a hands_drive.Session with a running case, at the head of the bed
   a.induce()                     # test setup, said as such: the induction drugs through the case's own calls
   a.intubate()                   # blade to the mouth, past the teeth, lift; tube to the mouth, past the glottis point; wait for the engine

Everything is a real press on the picture: on a phone a TOUCH (CDP Input.dispatchTouchEvent: touchStart, touchMove, touchEnd),
on a desktop the mouse. The driver looks at the picture the way a student does (where the blade's tip is, where the lips
are: the kit's state() gives both in the room, and the kit's own input.screenOf says where that is on the glass), drags toward
it in small steps, and reads the state after every step, so a check can assert what happened on the way and not only at the
end. Nothing here calls the case's actions for the airway: if dragging does not do it, the check fails.

Emulation only: a Chrome window at a phone's size with touch. Not a real device, and not a headset; pose() feeds the kit's
hand-input interface with a made-up tracked hand (what a WebXR source will feed) so that path is exercised too."""
import math

TK = "__ov.periop.kits.find(q => q.name === 'orTube')"
SN = "(() => { const C = __ov.periop.case, s = C.runner.snapshot(); return { dev: s.airwayDevice, prog: !!s.intubationInProgress, attempts: s.intubationAttemptCount, done: Object.keys(C.done), notes: { blade: (C.done.blade || {}).note || '', tube: (C.done.tube || {}).note || '' }, said: C.lastSay, t: s.t } })()"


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
    def clamp(self, x, y):
        x0, y0, x1, y1 = self.open_area(); return (max(x0 + 4, min(x1 - 4, x)), max(y0 + 4, min(y1 - 4, y)))
    def drag_by(self, dx, dy, steps=None, start=None, sample=None, until=None, lift=True, tag=""):
        """Put a finger down at `start` (default: a free point), move it by (dx, dy) in small steps, and let go. After every step `sample(state)`
        is appended to the trace; stops early when until(state) is true. If the finger would leave the open picture it is lifted, put down again
        where it began and the rest of the movement goes on from there (as a hand does on a small screen). Returns the list of states."""
        steps = steps or max(4, int(math.hypot(dx, dy) / 7)); sx, sy = start or self.free_point(); out = []; x, y = sx, sy; self.down(x, y); ux, uy = dx / steps, dy / steps
        for _ in range(steps):
            nx, ny = x + ux, y + uy
            if (nx, ny) != self.clamp(nx, ny): self.up(); x, y = sx, sy; self.down(x, y); nx, ny = x + ux, y + uy      # out of room: lift the finger and carry on from where it began
            x, y = nx, ny; self.move(x, y); st = self.tk(); out.append(st); self.trace.append((tag, sample(st) if sample else None))
            if until and until(st): break
        if lift: self.up()
        return out

    # ---- picking up
    def take(self, thing):
        """A tap on the thing where it lies in the open picture, otherwise its button in the "In reach" row. Returns how it was reached."""
        q = self.s.where(thing); x0, y0, x1, y1 = self.open_area(); how = None
        if q and q.get("front") and q.get("usable") and x0 + 10 < q["x"] < x1 - 10 and y0 + 10 < q["y"] < y1 - 10 and self.s.ev("([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && e.tagName === 'CANVAS'; }", [q["x"], q["y"]]):
            self.down(q["x"], q["y"]); self.up(); how = "picture"
        else:
            self.s.wait(350); b = self.pg.locator(f'#reachBar button[data-id="{thing}"]')
            if b.count() and b.is_visible(): b.scroll_into_view_if_needed(); b.tap() if self.s.mobile else b.click(); how = "in-reach row"
        self.s.wait(500); return how
    def put_back(self): self.s.ev("(() => { const b = document.querySelector('.hheld [data-back]'); if (b) b.click(); })()"); self.s.wait(500)

    # ---- the laryngoscope
    def to_mouth(self, tool, max_tries=4, sample=None):
        """Drag the tool you hold so that its tip comes to its place at the mouth: toward where the lips are on the glass, from where the tip is."""
        key = "lips" if tool == "scope" else "tubeLips"; out = []
        if self.tk()[tool]["where"] == "hand": out += self.drag_by(0, -6, steps=2, sample=sample, tag=tool + " out of the hand")      # the first touch of a drag takes it from your hand into the picture; then look where it is
        for _ in range(max_tries):
            st = self.tk(); t = st[tool]
            if t["inMouth"]: break
            a = self.screen(t["aim"]); b = self.screen(st["geometry"][key])
            out += self.drag_by(b["x"] - a["x"], b["y"] - a["y"], sample=sample, until=lambda q: q[tool]["inMouth"], tag=tool + " to the mouth")
        return out
    def push(self, tool, px, sample=None, until=None, start=None, tag=None, steps=None):
        """Away from you (up the glass) by px to advance; a negative px pulls back."""
        return self.drag_by(0, -px, steps=steps, sample=sample, until=until, start=start, tag=tag or (tool + (" in" if px > 0 else " back")))
    def lift(self, px, sample=None, until=None):
        """Press on the laryngoscope's handle and drag along it, as it is seen (toward its top)."""
        g = self.tk()["geometry"]["handle"]; (ax, ay), (bx, by) = g; L = math.hypot(bx - ax, by - ay) or 1; sx, sy = self.clamp(ax + (bx - ax) * 0.45, ay + (by - ay) * 0.45)
        return self.drag_by((bx - ax) / L * px, (by - ay) / L * px, start=(sx, sy), sample=sample, until=until, tag="lift")

    # ---- whole steps, for checks that only need the tube in
    def induce(self):
        """TEST SETUP: the induction drugs through the case's own calls, so that the engine allows laryngoscopy."""
        self.s.ev("(() => { const C = __ov.periop.case; for (const [d, mg] of [['Propofol', 200], ['Rocuronium', 50]]) { const r = C.draw(d, mg, 'mg'); if (r.ok) C.give(r.syringe.id); } })()"); self.s.wait(1200)
    def blade_in(self, lift=0.4):
        self.take("air:scope"); self.to_mouth("scope"); self.push("scope", 400, until=lambda q: q["scope"]["depth"] > 0.9); self.lift(200, until=lambda q: q["scope"]["lift"] >= lift); return self.tk()
    def tube_in(self, cm=21.0):
        self.take("air:tube"); self.to_mouth("tube"); self.push("tube", 900, until=lambda q: q["tube"]["depthCm"] >= cm); return self.tk()
    def wait_engine(self, fast=True, seconds=80):
        """TEST SETUP when fast: the clock at 8x while the engine's own attempt runs."""
        if fast: self.pg.click("#caseHud .spd button:last-child")
        for _ in range(seconds * 2):
            q = self.sn()
            if q["dev"] == "intubated" or not q["prog"]: break
            self.s.wait(500)
        if fast: self.pg.click("#caseHud .spd button:first-child")
        return self.sn()
    def blade_out(self):
        return self.push("scope", -500, until=lambda q: not q["scope"]["inMouth"])
    def intubate(self):
        self.blade_in(); self.tube_in(); r = self.wait_engine(); self.blade_out(); self.put_back(); return r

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
