"""xr_manual_drive.py: the tracked-hand sequences for the eyes and the emergence (world/js/or_emerge.js), shared by tools/xr_manual_check.py (the guards, in a short
case that is handed over intubated) and tools/xr_full_case_check.py (the continuous run, induction to debrief). EMULATED hands (IWER 2.9.2): not a device.

  D = Drive(F, g)     F: the Full session of tools/xr_full_case_check.py; g: that module's globals (NUDGE, ROLL, LOOKAT, add, sub, unit, dist, ok, J ...)

Every method moves the hands the way a person's would (the pinch point is carried to a thing, the fingers close, the hand moves, the fingers open) and reads the
game's own state after; none of them calls a case action or a kit function to make the thing happen."""
import math

EM = "__ov.periop.kits.find(k => k.name === 'orEmerge')"
TUBE = "__ov.periop.kits.find(q => q.name === 'orTube')"


class Drive:
    def __init__(self, F, g):
        self.F, self.g = F, g
        self.ok, self.J = g["ok"], g["J"]
        self.add, self.sub, self.unit, self.dist = g["add"], g["sub"], g["unit"], g["dist"]
        self.pics = False      # set to a callable (name) -> None to take a close picture from the operator's side at the marked moments (the head only moves)

    # ------------------------------------------------------------------ reading
    def em(self): return self.F.ev(EM + ".state()")
    def done(self, step=None):
        d = self.F.case_run("Object.keys(C.done)")
        return d if step is None else step in d
    def rec(self, step): return self.F.case_run("C.done[%s] ? { note: C.done[%s].note, keys: Object.keys(C.done[%s]).sort(), again: C.done[%s].again ?? null, t: C.done[%s].t } : null" % ((self.J(step),) * 5))
    def said(self, n=3): return self.F.case_run("C.said.slice(-%d).map(q => [q.ok, q.text])" % n)
    def tape_shown(self): return self.F.ev("__ov.periop.props.eyeTape.shown")
    def snap(self): return self.F.snap()
    def tk(self): return self.F.ev(TUBE + ".state()")
    def grip(self): return self.F.ev("(() => " + TUBE + ".gripOf('tube').toArray())()")

    def closeup(self, P, name, d=0.3, up=0.22):
        """A picture of what the hands are doing at P, from where the operator would lean in (the head only; the hands stay where they are), then the head goes back."""
        if not self.pics: return
        F = self.F; hv = F.ev(self.g["HEAD_GET"]); F.ev(self.g["LOOKAT"], [P, d, up]); F.wait(500); self.pics(name); F.ev(self.g["HEAD_SET"], hv); F.wait(300)

    # ------------------------------------------------------------------ the hands
    def reset_hands(self):
        F = self.F
        F.ev("(() => { for (const h of ['left', 'right']) __iwer.hands[h].updatePinchValue(0); })()")
        for h in ("left", "right"): F.ev(self.g["SETQ"], [h, [0, 0, 0, 1]])
        F.wait(400)
    def at_head(self):
        """The head of the bed (the room's own place button, by ray), hands reset and calibrated: what every sequence starts from."""
        F = self.F
        F.press_row("place:patient", settle=1700); self.reset_hands()
        for h in ("left", "right"): F.calibrate(h)
    def look(self, P, d=0.5, up=0.3): self.F.ev(self.g["LOOKAT"], [P, d, up]); self.F.wait(500)
    def path(self, h, B, steps, until=None, sample=None, fw=2):
        F = self.F; A = F.hs(h)["point"]; out = []
        for i in range(1, steps + 1):
            P = [A[k] + (B[k] - A[k]) * i / steps for k in range(3)]; F.ev(self.g["NUDGE"], [h, P]); F.fw(fw); out.append(sample() if sample else None)
            if until and until(out[-1]): break
        return out
    def open(self, h="right", settle=800): self.F.pinch(h, 0, settle)

    # ------------------------------------------------------------------ the eyes
    def lids(self): return self.em()["lids"]
    def take_strip(self, h="right"):
        s = self.em(); self.look(s["kit"]["roll"], 0.45, 0.3); s = self.em(); roll = self.F.where("tape:strip")
        self.F.close_on(h, roll["at"]); return self.F.held()
    def drop_strip_at(self, P, h="right", settle=1000):
        """Carry the held strip's pinch point to P and open the hand there."""
        self.F.carry(h, P); self.F.wait(300); self.closeup(P, "eye-tape-strip-held-over-the-lid", 0.26, 0.2); self.F.pinch(h, 0, settle); self.closeup(P, "eye-tape-strip-on-the-lid", 0.26, 0.2)
    def tape_one(self, k, h="right", off=(0.0, 0.0, 0.0), settle=1000):
        """Take a strip from the roll and open the hand over lid k (off: metres, to miss it on purpose)."""
        held = self.take_strip(h); lid = self.lids()[k]; self.look(lid, 0.4, 0.3)
        self.drop_strip_at(self.add(lid, list(off)), h, settle); return held

    # ------------------------------------------------------------------ pulling a strip off
    def peel(self, k, pull=0.09, steps=6, h="right"):
        """Pinch the strip on lid k, pull the hand straight up away from the eye by `pull` metres, open. pull=0 is a brief pinch with no pull."""
        lid = self.lids()[k]; self.look(lid, 0.4, 0.3); self.F.close_on(h, self.F.where("tape:peel:" + "LR"[k])["at"]); held = self.F.held()
        if pull: self.path(h, self.add(self.F.hs(h)["point"], [0, pull * 0.55, 0]), max(1, steps // 2)); self.closeup(lid, "eye-tape-pinched-and-being-pulled", 0.26, 0.2); self.path(h, self.add(self.F.hs(h)["point"], [0, pull * 0.45, 0]), max(1, steps - steps // 2))
        self.F.wait(400); self.open(h, 900); return held

    # ------------------------------------------------------------------ the Yankauer
    def take_yank(self, h="right"):
        s = self.em(); self.look(s["kit"]["yank"], 0.45, 0.3); self.F.close_on(h, self.F.where("suction:yankauer")["at"]); self.F.wait(500); return self.F.held()
    def tip_to(self, P, h="right"):
        """Move the held Yankauer so that its TIP is at P (the tip's offset from the pinch point is read live)."""
        for _ in range(3):
            tip = self.em()["kit"]["tip"]; pt = self.F.hs(h)["point"]; d = self.sub(tip, pt)
            self.path(h, self.sub(P, d), 4); self.F.wait(500)
        return self.dist(self.em()["kit"]["tip"], P)

    # ------------------------------------------------------------------ the tube out
    def grab_tube(self, h="right"):
        g = self.grip(); self.look(g, 0.45, 0.3); self.F.close_on(h, self.grip()); self.F.wait(300); return self.F.hs(h)
    def pull_tube(self, h="right", step=0.012, max_steps=40, until=None):
        """Draw the hand back along the tube's own route (the model's line from the carina up to the glottis, then out through the teeth): small steps, the tube's state read after each."""
        out = []; F = self.F
        for _ in range(max_steps):
            q = self.tk(); g = q["geometry"]; m = q["tube"]
            if m["where"] != "mouth": break
            if m["depthCm"] > 5: dv = self.unit(self.sub(g["glottis"], g["carina"]))
            else: dv = self.unit(self.sub(g["teethPoint"], g["glottis"]))
            self.path(h, self.add(F.hs(h)["point"], dv, step), 1); out.append((m["depthCm"], m["state"], m["where"]))
            if until and until(q): break
        return out

    # ------------------------------------------------------------------ whole sequences, as the continuous run uses them
    def suction(self, h="right", wait_s=40):
        """Take the Yankauer, put its tip in the mouth, keep the pinch closed until the step registers (or wait_s seconds), open. Returns what was read."""
        F = self.F; held = self.take_yank(h); mouth = self.em()["mouth"]; e = self.tip_to(mouth, h); got = False
        self.closeup(mouth, "yankauer-tip-in-the-mouth", 0.3, 0.22)
        for _ in range(int(wait_s * 2)):
            F.wait(500)
            if self.done("suctionop"): got = True; break
        self.open(h, 900); return {"held": held, "tip_mm": round(e * 1000), "done": got}
    def cuff_up_refusal(self, h="right"):
        """With the cuff up: grip the tube and draw it back. The flat game's sentence for an inflated cuff is the answer and the tube stays. Opens the hand."""
        F = self.F; self.grab_tube(h); d0 = self.tk()["tube"]["depthCm"]; out = self.pull_tube(h, step=0.012, max_steps=14); q1 = self.tk(); sd = self.said(10)
        self.open(h, 1000); return {"d0": d0, "depths": [o[0] for o in out], "where": q1["tube"]["where"], "dev": self.snap().get("airwayDevice"), "sentence": [t for okk, t in sd if "cuff has air in it" in t][:1], "events": [e["what"] for e in self.em()["events"]][-3:]}
    def cuff_down(self, h="right"):
        """The cuff syringe onto the pilot balloon and the held pinch until the cuff is down."""
        F = self.F; self.reset_hands()
        for hh in ("left", "right"): F.calibrate(hh)
        sy = F.where("air:syringe"); F.stand_at(sy["at"], 0.55, 0.3); F.close_on(h, F.where("air:syringe")["at"]); hs_ = F.held(); F.go_to(h, F.where("air:syringe@pilot")["at"]); F.wait(400); F.pinch(h, 0, 900)
        dock = F.case_run("[C.airwayKit.syringeDocked, C.airwayKit.letDown, C.airwayKit.cuffMl]"); self.closeup(F.where("air:syringe@pilot")["at"], "cuff-syringe-on-the-pilot-balloon", 0.32, 0.2); F.close_on(h, F.where("air:cuff")["at"]); mids = []
        for _ in range(40):
            F.wait(400); mids.append(F.case_run("+C.airwayKit.cuffMl.toFixed(1)"))
            if mids[-1] <= 0.2: break
        F.pinch(h, 0, 1000); F.wait(600); return {"held": hs_, "dock": dock, "mL": mids[:8], "done": self.done("cuffdown")}
    def extubate(self, h="right", lose_grip=True):
        """Grip the tube and draw it out along its route; part-way the hand is lost for 1.8 s (tracking) and comes back; the re-grab goes on until the tube is out past the lips."""
        F = self.F; self.grab_tube(h); d0 = self.tk()["tube"]["depthCm"]; seq = self.pull_tube(h, step=0.012, max_steps=14, until=lambda q: q["tube"]["depthCm"] < d0 - 4.5); mid = self.tk()["tube"]["depthCm"]; lost = None; self.closeup(self.grip(), "tube-drawn-part-way-out-by-the-hand", 0.34, 0.2)
        if lose_grip:
            F.ev("__iwer.hands.%s.connected = false" % h); F.wait(1800); q2 = self.tk(); lost = {"depth": [mid, q2["tube"]["depthCm"]], "where": q2["tube"]["where"], "dev": self.snap().get("airwayDevice"), "done": self.done("extubate")}
            F.ev("__iwer.hands.%s.connected = true" % h); F.wait(1500); F.pinch(h, 0, 800); self.reset_hands(); F.calibrate(h); self.grab_tube(h); lost["regrab_depth"] = self.tk()["tube"]["depthCm"]
        seq2 = self.pull_tube(h, step=0.012, max_steps=40, until=lambda q: q["tube"]["where"] != "mouth" or self.done("extubate")); F.wait(800); dep = [o[0] for o in seq + seq2]
        return {"d0": d0, "mid": mid, "lost": lost, "depths": dep, "dev": self.snap().get("airwayDevice"), "done": self.done("extubate")}
    def mask_on(self, h="right"):
        F = self.F; self.reset_hands()
        for hh in ("left", "right"): F.calibrate(hh)
        mk = F.where("air:mask"); F.stand_at(mk["at"], 0.6, 0.35); F.close_on(h, F.where("air:mask")["at"]); mh = F.held(); fa = F.where("air:mask@face"); F.stand_at(fa["at"], 0.6, 0.35); F.go_to(h, F.where("air:mask@face")["at"]); F.wait(300); F.pinch(h, 0, 1000); F.wait(800)
        self.closeup(F.where("air:mask@face")["at"], "mask-back-over-the-nose-and-mouth", 0.4, 0.25); return {"held": mh, "done": self.done("o2device")}
