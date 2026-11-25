"""walk_common.py: the pieces the walking checks share (tools/rooms_check.py, kit_check.py, clinical_check.py, pilot_journey_check.py).
The page questions (STATE, GRID, SLAB, SEE), the route planner, a Walker that drives the keys the building takes today
(W A S D, Q and R) and a Pointer that drives the mouse the way it works today (captured, with a dot in the middle).
Nothing here teleports the player. tools/movement_check.py keeps its own older walker and sets the drag-to-look preference."""
import math, time, heapq
import numpy as np
from scipy import ndimage as ndi
R = 0.24                                   # the walker's radius in the walking code
STATE = """(() => { const w = __ov.world, d = new (w.camera.position.constructor)(); w.camera.getWorldDirection(d); return { x: w.P.x, z: w.P.z, yaw: Math.atan2(d.x, d.z), pitch: Math.asin(Math.max(-1, Math.min(1, d.y))), room: w.room, enabled: w.enabled, first: w.firstPerson, speed: w.P.speed, eye: w.camera.position.toArray() }; })()"""
GRID = """([x0, z0, x1, z1, st]) => { const w = __ov.world, nx = Math.round((x1 - x0) / st), nz = Math.round((z1 - z0) / st); let s = ''; for (let k = 0; k < nz; k++) { let row = ''; for (let i = 0; i < nx; i++) row += w.free(x0 + (i + 0.5) * st, z0 + (k + 0.5) * st) ? '1' : '0'; s += row; } return { nx, nz, s }; }"""
# what is visible in a slab of the room, seen from straight above: nothing here asks the walking code anything
SLAB = """async ([x0, z0, x1, z1, px, lo, hi, soft]) => { const THREE = await import('three'), w = __ov.world, r = w.renderer, scene = w.scene, W = Math.round((x1 - x0) / px), H = Math.round((z1 - z0) / px);
  const cam = new THREE.OrthographicCamera(-(x1 - x0) / 2, (x1 - x0) / 2, (z1 - z0) / 2, -(z1 - z0) / 2, 0, hi - lo); cam.position.set((x0 + x1) / 2, hi, (z0 + z1) / 2); cam.up.set(0, 0, -1); cam.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2); cam.updateMatrixWorld(true);
  const rt = new THREE.WebGLRenderTarget(W, H), white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), hid = [], re = new RegExp(soft, 'i');
  scene.traverse((o) => { if (o.isMesh && o.visible && re.test(o.name + ' ' + ((o.material && o.material.name) || ''))) { o.visible = false; hid.push(o); } if ((o.isLine || o.isPoints || o.isSprite) && o.visible) { o.visible = false; hid.push(o); } });
  const keep = { bg: scene.background, om: scene.overrideMaterial, rt: r.getRenderTarget(), cc: r.getClearColor(new THREE.Color()), ca: r.getClearAlpha(), tm: r.toneMapping, sh: r.shadowMap.autoUpdate };
  scene.background = null; scene.overrideMaterial = white; r.setRenderTarget(rt); r.setClearColor(0x000000, 1); r.toneMapping = THREE.NoToneMapping; r.shadowMap.autoUpdate = false; r.clear(); r.render(scene, cam);
  const buf = new Uint8Array(W * H * 4); r.readRenderTargetPixels(rt, 0, 0, W, H, buf);
  scene.background = keep.bg; scene.overrideMaterial = keep.om; r.setRenderTarget(keep.rt); r.setClearColor(keep.cc, keep.ca); r.toneMapping = keep.tm; r.shadowMap.autoUpdate = keep.sh; for (const o of hid) o.visible = true; rt.dispose(); white.dispose();
  let s = ''; for (let k = 0; k < H; k++) { const row = H - 1 - k; let line = ''; for (let i = 0; i < W; i++) line += buf[(row * W + i) * 4] > 60 ? '1' : '0'; s += line; }      /* the picture's top row is the smallest z; rows are read bottom up */
  return { nx: W, nz: H, s }; }"""
# is a point in the room inside the clear part of the window, and is it the first visible thing along the line from the eye?
SEE = """async ([pts, tol]) => { const THREE = await import('three'), w = __ov.world, cam = w.camera, hud = document.getElementById('caseHud'), place = document.getElementById('wPlace'); cam.updateMatrixWorld(true);
  let L = 0, T = 0, Rr = innerWidth, Bb = innerHeight; for (const el of [hud, place]) { if (!el || el.hidden || !el.offsetParent) continue; const q = el.getBoundingClientRect(); if (q.width < 4) continue; if (q.height > innerHeight * 0.6 && q.left > innerWidth * 0.4) Rr = Math.min(Rr, q.left); else if (q.width > innerWidth * 0.8 && q.top > innerHeight * 0.3) Bb = Math.min(Bb, q.top); }
  const meshes = []; w.scene.traverseVisible((o) => { if (o.isMesh && o.material && o.material.opacity !== 0) meshes.push(o); }); const ray = new THREE.Raycaster(); const out = [];
  for (const p of pts) { const v = new THREE.Vector3(...p), s = v.clone().project(cam), sx = (s.x + 1) / 2 * innerWidth, sy = (1 - s.y) / 2 * innerHeight, dir = v.clone().sub(cam.position), dist = dir.length(); dir.normalize(); ray.set(cam.position, dir); ray.far = dist + 0.5; ray.near = 0.05;
    const hits = ray.intersectObjects(meshes, false).filter((h) => !(h.object.material.transparent && h.object.material.opacity < 0.5)); const h = hits[0];
    out.push({ sx: Math.round(sx), sy: Math.round(sy), inView: s.z < 1 && sx > L + 12 && sx < Rr - 12 && sy > T + 12 && sy < Bb - 12, clear: !h || h.distance > dist - tol, first: h ? [h.object.name || h.object.parent.name, +h.distance.toFixed(3)] : null, dist: +dist.toFixed(3) }); }
  return { clearRect: [L, T, Rr, Bb], out }; }"""

# what is drawn between two heights, from the triangles themselves: a wall face seen edge-on from above still marks the floor it stands on.
# This does not use the walking code's boxes; it reads the meshes the renderer draws.
TRIS = """([x0, z0, x1, z1, px, lo, hi, soft]) => { const w = __ov.world, W = Math.round((x1 - x0) / px), H = Math.round((z1 - z0) / px), g = new Uint8Array(W * H), re = new RegExp(soft, 'i'), V = w.camera.position.constructor, a = new V(), b = new V(), c = new V();
  const mark = (x, z) => { const i = Math.floor((x - x0) / px), k = Math.floor((z - z0) / px); if (i >= 0 && i < W && k >= 0 && k < H) g[k * W + i] = 1; };
  const seg = (p, q) => { const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / (px / 2))); for (let t = 0; t <= n; t++) mark(p.x + (q.x - p.x) * t / n, p.z + (q.z - p.z) * t / n); };
  const cut = (p, q, y) => { const t = (y - p.y) / (q.y - p.y); return new V(p.x + (q.x - p.x) * t, y, p.z + (q.z - p.z) * t); };
  w.scene.traverseVisible((o) => { if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes.position || re.test(o.name + ' ' + ((o.material && o.material.name) || ''))) return; const m = o.material; if (m && (m.opacity === 0 || m.visible === false)) return;
    o.updateWorldMatrix(true, false); const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count;
    o.geometry.computeBoundingBox && (o.geometry.boundingBox || o.geometry.computeBoundingBox()); const B = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); if (B.max.y < lo || B.min.y > hi || B.max.x < x0 || B.min.x > x1 || B.max.z < z0 || B.min.z > z1) return;
    for (let t = 0; t + 2 < n; t += 3) { const ia = I ? I.getX(t) : t, ib = I ? I.getX(t + 1) : t + 1, ic = I ? I.getX(t + 2) : t + 2; a.fromBufferAttribute(P, ia).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, ib).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(P, ic).applyMatrix4(o.matrixWorld);
      const ys = [a.y, b.y, c.y]; if (Math.max(...ys) < lo || Math.min(...ys) > hi) continue;
      // the part of the triangle inside the band, as the segments where it crosses the band's edges and its own edges inside the band
      const pts = []; for (const [p, q] of [[a, b], [b, c], [c, a]]) { if (p.y >= lo && p.y <= hi) pts.push(p.clone()); for (const y of [lo, hi]) if ((p.y - y) * (q.y - y) < 0) pts.push(cut(p, q, y)); }
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) seg(pts[i], pts[j]); } });
  let s = ''; for (let i = 0; i < g.length; i++) s += g[i] ? '1' : '0'; return { nx: W, nz: H, s }; }"""

def ang(a): return math.atan2(math.sin(a), math.cos(a))

def to_grid(d): return np.frombuffer(d["s"].encode(), dtype=np.uint8).reshape(d["nz"], d["nx"]) == 49

def plan(free, clear, st, a, b, x0, z0):
    """The way from a to b over the free cells, keeping to the middle where there is a middle. Returns points in meters, or None."""
    nz, nx = free.shape; cell = lambda p: (min(nz - 1, max(0, int((p[1] - z0) / st))), min(nx - 1, max(0, int((p[0] - x0) / st))))
    def snap(c):
        if free[c]: return c
        best = None
        for dk in range(-8, 9):
            for di in range(-8, 9):
                q = (c[0] + dk, c[1] + di)
                if 0 <= q[0] < nz and 0 <= q[1] < nx and free[q] and (best is None or dk * dk + di * di < best[0]): best = (dk * dk + di * di, q)
        return best[1] if best else None
    s, g = snap(cell(a)), snap(cell(b))
    if s is None or g is None: return None
    cost = 1 + 0.5 / (0.06 + clear)                      # near things costs more than open floor
    dist = {s: 0.0}; prev = {}; pq = [(0.0, s)]; nb = [(-1, 0, 1), (1, 0, 1), (0, -1, 1), (0, 1, 1), (-1, -1, 1.4142), (-1, 1, 1.4142), (1, -1, 1.4142), (1, 1, 1.4142)]
    while pq:
        f, c = heapq.heappop(pq)
        if c == g: break
        dc = dist[c]
        if f - math.hypot(c[0] - g[0], c[1] - g[1]) > dc + 1e-9: continue
        for dk, di, wgt in nb:
            q = (c[0] + dk, c[1] + di)
            if not (0 <= q[0] < nz and 0 <= q[1] < nx) or not free[q]: continue
            if dk and di and not (free[c[0] + dk, c[1]] and free[c[0], c[1] + di]): continue
            nd = dc + wgt * cost[q]
            if nd < dist.get(q, 1e18): dist[q] = nd; prev[q] = c; heapq.heappush(pq, (nd + math.hypot(q[0] - g[0], q[1] - g[1]), q))
    if g not in dist: return None
    path = [g]
    while path[-1] != s: path.append(prev[path[-1]])
    path.reverse()
    def sees(p, q):                                    # a straight line with a little room either side
        n = int(max(abs(q[0] - p[0]), abs(q[1] - p[1])) * 2) + 1
        for i in range(n + 1):
            k = int(round(p[0] + (q[0] - p[0]) * i / n)); j = int(round(p[1] + (q[1] - p[1]) * i / n))
            if not free[k, j] or clear[k, j] < min(0.10, clear[p], clear[q]) - 1e-6: return False
        return True
    out = [path[0]]; i = 0
    while i < len(path) - 1:
        j = len(path) - 1
        while j > i + 1 and not sees(path[i], path[j]): j -= 1
        out.append(path[j]); i = j
    return [(x0 + (c[1] + 0.5) * st, z0 + (c[0] + 0.5) * st) for c in out]

class Walker:
    """Real keys only, as the building takes them today: W and S walk forward and back, A and D step sideways, Q turns left and
    R turns right (the arrow keys walk and step like W A S D; they no longer turn). st() reads where you are; go() plans a
    route on the walking code's own floor map and walks it. Nothing is teleported.

    Until 2026-11-23 this class turned with ArrowLeft and ArrowRight, which had become sideways steps, so every check built
    on it walked into walls and reported the rooms as unreachable (docs/pilot/CHECKS.md)."""
    def __init__(self, pg, bounds):
        self.pg, self.bounds, self.snags, self.trail, self.metres, self.seconds = pg, bounds, [], [], 0.0, 0.0
    def st(self): return self.pg.evaluate(STATE)
    def turn_to(self, yaw, tol=0.05, timeout=7.0):
        """Q for a left turn, R for a right turn, whichever is shorter."""
        pg = self.pg; held = None; t0 = time.time()
        try:
            while time.time() - t0 < timeout:
                e = ang(yaw - self.st()["yaw"])
                if abs(e) < tol: break
                want = "KeyQ" if e > 0 else "KeyR"
                if held != want:
                    if held: pg.keyboard.up(held)
                    pg.keyboard.down(want); held = want
                pg.wait_for_timeout(8 if abs(e) < 0.35 else 30)
        finally:
            if held: pg.keyboard.up(held)
        return abs(ang(yaw - self.st()["yaw"]))
    def walk_to(self, x, z, near=0.3, label=""):
        """Face the point, then hold W and steer with Q and R as you go: the same walk the old arrow-key walker made, on the keys
        that turn today. Steering by turning keeps to the planned line; stepping sideways instead cut corners into door frames."""
        pg = self.pg; s = self.st(); d = math.hypot(x - s["x"], z - s["z"])
        if d < near: return True
        self.turn_to(math.atan2(x - s["x"], z - s["z"]))
        pg.keyboard.down("KeyW"); held = None; t0 = time.time(); mark = (s["x"], s["z"], t0); ok = False; last = (s["x"], s["z"])
        try:
            while time.time() - t0 < d / 0.9 + 5:
                s = self.st(); self.trail.append((s["x"], s["z"])); self.metres += math.hypot(s["x"] - last[0], s["z"] - last[1]); last = (s["x"], s["z"])
                dx, dz = x - s["x"], z - s["z"]; d = math.hypot(dx, dz)
                if d < near: ok = True; break
                e = ang(math.atan2(dx, dz) - s["yaw"])
                if abs(e) > 1.3: break
                want = None if abs(e) < 0.05 else ("KeyQ" if e > 0 else "KeyR")
                if want != held:
                    if held: pg.keyboard.up(held)
                    if want: pg.keyboard.down(want)
                    held = want
                now = time.time()
                if math.hypot(s["x"] - mark[0], s["z"] - mark[1]) > 0.1: mark = (s["x"], s["z"], now)
                elif now - mark[2] > 1.3: self.snags.append({"at": [round(s["x"], 2), round(s["z"], 2)], "toward": [round(x, 2), round(z, 2)], "on": label}); break
                pg.wait_for_timeout(16)
        finally:
            if held: pg.keyboard.up(held)
            pg.keyboard.up("KeyW")
        self.seconds += time.time() - t0; pg.wait_for_timeout(260)
        return ok
    def grid(self, a, b, fine=None):
        """A 4 cm map when both ends are inside `fine` (x0, z0, x1, z1), else 8 cm over the whole level."""
        inside = lambda q: fine and fine[0] <= q[0] <= fine[2] and fine[1] <= q[1] <= fine[3]
        (x0, z0, x1, z1), step = (tuple(fine), 0.04) if inside(a) and inside(b) else (tuple(self.bounds), 0.08)
        g = to_grid(self.pg.evaluate(GRID, [x0, z0, x1, z1, step])); return g, ndi.distance_transform_edt(g) * step, step, x0, z0
    def go(self, x, z, label, near=0.3, fine=None):
        for attempt in range(4):
            s = self.st(); g, cl, step, x0, z0 = self.grid((s["x"], s["z"]), (x, z), fine); path = plan(g, cl, step, (s["x"], s["z"]), (x, z), x0, z0)
            if path is None: return False
            done = True
            for i, (px, pz) in enumerate(path[1:]):
                last = i == len(path) - 2
                if not self.walk_to(px, pz, near if last else 0.34, label): done = False; break
            s = self.st()
            if done or math.hypot(x - s["x"], z - s["z"]) < near + 0.1: return True
        return False
    def to_station(self, key, label=None):
        """Walk to a station's ring. Returns (arrived, the prompt text on screen, seconds)."""
        pos = self.pg.evaluate("(k) => { const s = __ov.world.stations.find((q) => q.key === k); return s && [s.pos.x, s.pos.z]; }", key)
        if not pos: return False, "", 0
        t0 = time.time(); ok = self.go(pos[0], pos[1], label or key, near=0.25); self.pg.wait_for_timeout(500)
        return ok, self.pg.inner_text("#wPrompt").strip(), round(time.time() - t0, 1)
    def moved(self, key, ms=550):
        pg = self.pg; s1 = self.st(); pg.keyboard.down(key); pg.wait_for_timeout(ms); pg.keyboard.up(key); pg.wait_for_timeout(300); s2 = self.st(); dx, dz = s2["x"] - s1["x"], s2["z"] - s1["z"]; f = (math.sin(s1["yaw"]), math.cos(s1["yaw"])); l = (math.cos(s1["yaw"]), -math.sin(s1["yaw"]))
        return {"fwd": dx * f[0] + dz * f[1], "left": dx * l[0] + dz * l[1], "dyaw": ang(s2["yaw"] - s1["yaw"])}
    def spin(self, key, ms=700):
        pg = self.pg; a = self.st(); pg.keyboard.down(key); pg.wait_for_timeout(ms); pg.keyboard.up(key); pg.wait_for_timeout(120); b = self.st()
        return ang(b["yaw"] - a["yaw"]), math.hypot(b["x"] - a["x"], b["z"] - a["z"])


# Where a point in the room is on the screen (read only). Used to aim at a part of a thing rather than its middle.
def SCREEN_OF(point_js):
    return "(() => { const p = " + point_js + "; if (!p) return null; const c = __ov.world.camera, v = new (c.position.constructor)(p[0], p[1], p[2]).project(c); return { x: Math.round((v.x + 1) / 2 * innerWidth), y: Math.round((1 - v.y) / 2 * innerHeight), front: v.z < 1 && v.z > -1 }; })()"


class Pointer:
    """The mouse, as the building takes it today: one click on the picture captures it, after that moving it turns your head and
    a click acts on whatever is under the dot in the middle of the view. A panel opening gives the pointer back.

    aim() turns the head with real mouse movement until a thing registered with the hands (world/js/hands.js) sits under the
    dot; given a page expression instead of a thing's id (SCREEN_OF), it aims at that point. Where things are on screen is
    READ from the page; nothing is set. Works the same from an async
    Playwright page through AsyncPointer below."""
    def __init__(self, pg, size):
        self.pg, self.w, self.h, self.x, self.y = pg, size[0], size[1], size[0] / 2, size[1] / 2
    def locked(self): return bool(self.pg.evaluate("__ov.world.locked"))
    def capture(self):
        """Click the picture once (the canvas, clear of every panel). Returns whether the browser gave the capture."""
        if self.locked(): return True
        self.x, self.y = self.w / 2, self.h / 2; self.pg.mouse.move(self.x, self.y); self.pg.mouse.down(); self.pg.mouse.up(); self.pg.wait_for_timeout(500); return self.locked()
    def release(self):
        """Esc gives the pointer back. An automated Chrome does not pass Esc to a pointer lock, so the page's own exit is called
        when Esc did not do it; that is the one place a page function stands in for a key."""
        if not self.locked(): return True
        self.pg.keyboard.press("Escape"); self.pg.wait_for_timeout(250)
        if self.locked(): self.pg.evaluate("document.exitPointerLock()"); self.pg.wait_for_timeout(250)
        return not self.locked()
    def look(self, dx, dy=0, steps=6):
        """Move the captured mouse by (dx, dy) pixels: the view turns right and down for positive values."""
        for i in range(steps):
            self.x += dx / steps; self.y += dy / steps; self.pg.mouse.move(self.x, self.y)
        self.pg.wait_for_timeout(60)
    def aim(self, thing, tol=7, tries=40):
        """Turn the head until the thing is under the dot. Returns its hands.where() record, with 'off' (pixels from the dot)."""
        if not self.capture(): return None
        w = None; last = None; stuck = 0; backs = 0
        for _ in range(tries):
            w = self.pg.evaluate(thing) if thing.lstrip().startswith("(") else self.pg.evaluate("(i) => __ov.hands.where(i)", thing)
            if not w or w.get("x") is None: return w
            ex, ey = w["x"] - self.w / 2, w["y"] - self.h / 2; w["off"] = round(math.hypot(ex, ey), 1)
            if not w.get("front"): self.look(260, 0); continue           # it is behind you: turn round
            if w["off"] <= tol: return w
            # the head tilts only so far: a thing at your feet cannot be brought under the dot from where you stand. Step back (S) and try again.
            stuck = stuck + 1 if last is not None and abs(w["off"] - last) < 1.5 else 0; last = w["off"]
            if stuck >= 3 and backs < 6: self.pg.keyboard.down("KeyS"); self.pg.wait_for_timeout(180); self.pg.keyboard.up("KeyS"); self.pg.wait_for_timeout(250); backs += 1; stuck = 0; continue
            cap = lambda v: max(-140, min(140, v * 0.55))                 # about the mouse travel that turns the head by that much; closed loop, so only roughly
            self.look(cap(ex), cap(ey), steps=3)
        return w
    def click(self, thing=None):
        """A click with the mouse captured: acts on what is under the dot. With a thing named, aims at it first."""
        w = self.aim(thing) if thing else None
        self.pg.mouse.down(); self.pg.mouse.up(); self.pg.wait_for_timeout(450); return w
    def hold(self, thing, seconds):
        """Aim at a thing, press the button, keep it pressed for the time given, let go."""
        w = self.aim(thing); self.pg.mouse.down(); self.pg.wait_for_timeout(int(seconds * 1000)); self.pg.mouse.up(); self.pg.wait_for_timeout(500); return w


class AsyncPointer:
    """Pointer for a check written with Playwright's async API. Same moves, same reading of the page."""
    def __init__(self, pg, size):
        self.pg, self.w, self.h, self.x, self.y = pg, size[0], size[1], size[0] / 2, size[1] / 2
    async def locked(self): return bool(await self.pg.evaluate("__ov.world.locked"))
    async def capture(self):
        if await self.locked(): return True
        self.x, self.y = self.w / 2, self.h / 2; await self.pg.mouse.move(self.x, self.y); await self.pg.mouse.down(); await self.pg.mouse.up(); await self.pg.wait_for_timeout(500); return await self.locked()
    async def release(self):
        if not await self.locked(): return True
        await self.pg.keyboard.press("Escape"); await self.pg.wait_for_timeout(250)
        if await self.locked(): await self.pg.evaluate("document.exitPointerLock()"); await self.pg.wait_for_timeout(250)
        return not await self.locked()
    async def look(self, dx, dy=0, steps=6):
        for i in range(steps):
            self.x += dx / steps; self.y += dy / steps; await self.pg.mouse.move(self.x, self.y)
        await self.pg.wait_for_timeout(60)
    async def aim(self, thing, tol=7, tries=40):
        if not await self.capture(): return None
        w = None; last = None; stuck = 0; backs = 0
        for _ in range(tries):
            w = await (self.pg.evaluate(thing) if thing.lstrip().startswith("(") else self.pg.evaluate("(i) => __ov.hands.where(i)", thing))
            if not w or w.get("x") is None: return w
            ex, ey = w["x"] - self.w / 2, w["y"] - self.h / 2; w["off"] = round(math.hypot(ex, ey), 1)
            if not w.get("front"): await self.look(260, 0); continue
            if w["off"] <= tol: return w
            stuck = stuck + 1 if last is not None and abs(w["off"] - last) < 1.5 else 0; last = w["off"]
            if stuck >= 3 and backs < 6: await self.pg.keyboard.down("KeyS"); await self.pg.wait_for_timeout(180); await self.pg.keyboard.up("KeyS"); await self.pg.wait_for_timeout(250); backs += 1; stuck = 0; continue
            cap = lambda v: max(-140, min(140, v * 0.55))
            await self.look(cap(ex), cap(ey), steps=3)
        return w
    async def click(self, thing=None):
        w = await self.aim(thing) if thing else None
        await self.pg.mouse.down(); await self.pg.mouse.up(); await self.pg.wait_for_timeout(450); return w
    async def hold(self, thing, seconds):
        w = await self.aim(thing); await self.pg.mouse.down(); await self.pg.wait_for_timeout(int(seconds * 1000)); await self.pg.mouse.up(); await self.pg.wait_for_timeout(500); return w

def truth(pg, rect, soft="tube|hose|bag|cable|wire|cord|strap|circuit"):
    """Compare what stops you (the walking code's grid) with what you can see at body height (a render from above). 2 cm cells."""
    x0, z0, x1, z1 = rect; px = 0.02
    free = to_grid(pg.evaluate(GRID, [x0, z0, x1, z1, px]))
    low = to_grid(pg.evaluate(SLAB, [x0, z0, x1, z1, px, 0.07, 1.6, soft])) | to_grid(pg.evaluate(TRIS, [x0, z0, x1, z1, px, 0.07, 1.6, soft]))      # seen from above, or a drawn face standing in the band
    body = to_grid(pg.evaluate(SLAB, [x0, z0, x1, z1, px, 0.3, 1.5, soft])) | to_grid(pg.evaluate(TRIS, [x0, z0, x1, z1, px, 0.3, 1.5, soft]))
    d_low = ndi.distance_transform_edt(~low) * px; d_body = ndi.distance_transform_edt(~body) * px
    inner = np.zeros_like(free); m = int(0.3 / px); inner[m:-m, m:-m] = True
    nogo = ~free & inner; over = np.where(nogo, d_low - R, 0); bad_over = over > 0.10
    through = free & inner & (d_body < R - 0.10)
    return {"free": free, "px": px, "max_over": float(over.max()), "closed_m2": float(bad_over.sum()) * px * px, "through_m2": float(through.sum()) * px * px, "low": low, "body": body, "bad_over": bad_over, "through": through}

def widest_way(free, px, rect, a, b):
    """The narrowest gap between things on the widest way from a to b (meters, your own width included), or None."""
    x0, z0 = rect[0], rect[1]; clear = ndi.distance_transform_edt(free) * px
    def patch(q):
        ck, ci = int((q[1] - z0) / px), int((q[0] - x0) / px); rad = int(0.5 / px); kk, ii = np.ogrid[:free.shape[0], :free.shape[1]]; disc = free & ((kk - ck) ** 2 + (ii - ci) ** 2 <= rad * rad)
        if not disc.any(): return None
        lab, _ = ndi.label(disc); ks, is_ = np.nonzero(disc); n = np.argmin((ks - ck) ** 2 + (is_ - ci) ** 2); return lab == lab[ks[n], is_[n]]
    A, D = patch(a), patch(b)
    if A is None or D is None: return None
    lab, _ = ndi.label(free)
    if not ((set(np.unique(lab[A])) & set(np.unique(lab[D]))) - {0}): return None
    lo, hi = 0.0, 1.5
    for _i in range(12):
        mid = (lo + hi) / 2; lab, _ = ndi.label(clear >= mid)
        if (set(np.unique(lab[A])) & set(np.unique(lab[D]))) - {0}: lo = mid
        else: hi = mid
    return round(2 * (R + lo), 2)
