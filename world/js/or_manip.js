/** A hand in the room: the one interface everything moved by hand consumes (js/or_tube.js: the laryngoscope and the tracheal tube).
 *
 *  Nothing that moves a tool reads a touch, a mouse or a controller. It reads HAND TARGETS from this module:
 *
 *    target = {
 *      id:     'pointer' | 'xr-left' | 'xr-right' | any string     one per hand; several can be active at once
 *      ray:    { origin: Vector3, dir: Vector3 }                    in the room (world), dir normalized. ALWAYS present
 *      pose:   { pos: Vector3, quat: Quaternion } | null            in the room. A tracked hand or controller (6 degrees of freedom) gives this
 *      screen: { x, y } | null                                      CSS px. Only a pointer on the glass gives this
 *      held:   { g, u, gl, ul, m } | null                              ONLY a tracked hand in XR (js/xr_hands.js, 9 Dec 2026): where the hand's own grip would hold the instrument NOW, as a point g
 *                                                                   and an axis u in the room, and the same two in the instrument's own frame (gl, ul). While an instrument is in the mouth
 *                                                                   js/or_tube.js maps this ABSOLUTELY (absScope, absTube); without it (pointer, controller, the checks' own feeds) nothing changes
 *      hand:   'left' | 'right' | null                              which hand, when the source knows
 *    }
 *
 *  A source calls   input.feed('start' | 'move' | 'end' | 'cancel', target)   once when the hand closes (finger down, trigger or pinch),
 *  on every movement while it is closed, and when it opens. feed('start') returns true when a consumer took the hand; until then
 *  moves are ignored. Vectors may be given as arrays ([x, y, z], [x, y, z, w]); they are copied.
 *
 *  A consumer sets   input.claim = (target) => boolean   (asked at 'start': do you take this hand?) and listens with
 *  input.on((type, target, prev) => ...) where prev is that hand's target at the previous event (null at 'start').
 *
 *  Sources:
 *    the pointer (in this file). One finger or the mouse on the picture. It has no depth: it gives a ray through the finger
 *      and the finger's place on the glass, and the consumer decides what the movement means (js/or_tube.js: movement on a plane
 *      facing you while a tool is in the air; along the tool's path once it is in the mouth). With the mouse locked for looking
 *      round, the ray stays under a point that the mouse moves from the middle of the picture.
 *    WebXR (js/xr_hands.js, 6 Dec 2026, emulator only; it was the part marked "not written yet" here: a pinch of a tracked hand, or the squeeze of a controller, at the laryngoscope or the tube feeds 'xr-left' / 'xr-right' with the pinch point as pose.pos). On each XR frame, for each input source with a grip or a hand:
 *        input.feed(type, { id: 'xr-' + src.handedness, hand: src.handedness, ray: { origin, dir } from the target-ray space,
 *                           pose: { pos, quat } from the grip space (or the wrist / index-thumb pinch point of a tracked hand) })
 *      with 'start' on selectstart / squeezestart (or a pinch closing), 'move' every frame while closed, 'end' on selectend.
 *      A consumer given a pose uses the hand's real movement in three dimensions and needs no plane and no rule about where
 *      on the glass the finger began; tools/or_airway_check.py drives the laryngoscope and the tube with such poses through
 *      feed() so that this path is exercised before any headset is.
 *
 *  The pointer reaches this module through the world's own hook for a press on the picture (world.onGrab, js/institute.js),
 *  ahead of the hands' press-and-hold and of looking round: a press that a consumer claims is neither.
 */
import * as THREE from 'three';

const vec = (v) => (v && v.isVector3 ? v.clone() : new THREE.Vector3(...(v || [0, 0, 0])));
const quat = (q) => (q && q.isQuaternion ? q.clone() : new THREE.Quaternion(...(q || [0, 0, 0, 1])));

export function mountHandInput({ world }) {
  const cam = world.camera, el = world.renderer.domElement, rc = new THREE.Raycaster(), ndc = new THREE.Vector2(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const active = new Map(), listeners = [];      // id -> the hand's last target
  let pid = null, virt = null;      // the pointer in use; with the mouse locked, the point it has moved to
  const norm = (t) => ({ id: String(t.id || 'pointer'), hand: t.hand || null, ray: { origin: vec(t.ray && t.ray.origin), dir: vec(t.ray && t.ray.dir).normalize() }, pose: t.pose ? { pos: vec(t.pose.pos), quat: quat(t.pose.quat) } : null, screen: t.screen ? { x: +t.screen.x, y: +t.screen.y } : null, pointerType: t.pointerType || null, want: t.want ? { tool: String(t.want.tool), blade: t.want.blade || null } : null, held: t.held ? { g: vec(t.held.g), u: vec(t.held.u).normalize(), gl: vec(t.held.gl), ul: vec(t.held.ul).normalize(), m: t.held.m ? Array.from(t.held.m) : null } : null });
  const emit = (type, t, prev) => { for (const f of listeners) { try { f(type, t, prev); } catch (e) { console.warn('hand input', e); } } };

  const api = {
    claim: null,
    on(fn) { listeners.push(fn); return () => listeners.splice(listeners.indexOf(fn), 1); },
    get busy() { return active.size > 0; }, active: (id) => active.get(id) || null,
    feed(type, raw) { const t = norm(raw), prev = active.get(t.id) || null;
      if (type === 'start') { if (prev) { active.delete(t.id); emit('cancel', prev, prev); } if (!api.claim || !api.claim(t)) return false; active.set(t.id, t); emit('start', t, null); return true; }
      if (!prev) return false; if (type === 'move') { active.set(t.id, t); emit('move', t, prev); return true; }
      active.delete(t.id); emit(type === 'cancel' ? 'cancel' : 'end', t, prev); return true; },
    /** The ray through a point of the picture (CSS px), in the room. */
    rayAt(x, y) { ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); cam.updateMatrixWorld(); rc.setFromCamera(ndc, cam); return { origin: rc.ray.origin.clone(), dir: rc.ray.direction.clone() }; },
    /** Where a point of the room is on the picture (CSS px). */
    screenOf(p) { tmp.copy(p).project(cam); return { x: (tmp.x + 1) / 2 * innerWidth, y: (1 - tmp.y) / 2 * innerHeight, front: tmp.z < 1 && tmp.z > -1 }; },
    /** CSS px that one meter across your line of sight covers at a point of the room. */
    pxPerMeter(p) { const a = api.screenOf(p); tmp2.set(1, 0, 0).applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion())).multiplyScalar(0.05).add(p); const b = api.screenOf(tmp2); return Math.hypot(b.x - a.x, b.y - a.y) / 0.05; },
    /** The pointer source: a press on the picture (from world.onGrab). True when a consumer took it. */
    pointerDown(e) { if (pid !== null || e.button === 2) return false; virt = world.locked ? { x: innerWidth / 2, y: innerHeight / 2 } : null; const x = virt ? virt.x : e.clientX, y = virt ? virt.y : e.clientY;
      if (!api.feed('start', { id: 'pointer', ray: api.rayAt(x, y), screen: { x, y }, pointerType: e.pointerType })) return false; pid = e.pointerId; try { if (!world.locked) el.setPointerCapture(pid); } catch (err) { /* a synthetic press has no pointer to capture */ } return true; },
  };
  const at = (e) => { if (virt) { virt.x = Math.max(0, Math.min(innerWidth, virt.x + (e.movementX || 0))); virt.y = Math.max(0, Math.min(innerHeight, virt.y + (e.movementY || 0))); return virt; } return { x: e.clientX, y: e.clientY }; };
  addEventListener('pointermove', (e) => { if (pid === null || e.pointerId !== pid) return; const p = at(e); api.feed('move', { id: 'pointer', ray: api.rayAt(p.x, p.y), screen: { x: p.x, y: p.y }, pointerType: e.pointerType }); });
  const up = (type) => (e) => { if (pid === null || (e.pointerId != null && e.pointerId !== pid)) return; const prev = active.get('pointer'); pid = null; if (prev) api.feed(type, prev); };
  addEventListener('pointerup', up('end')); addEventListener('pointercancel', up('cancel')); addEventListener('blur', up('cancel'));
  return api;
}

/** A circle a rigid arc slides along: the tracheal tube is one circular arc (ISO 5361's radius of curvature), so turned about its own
 *  center it follows itself exactly. Model frame of assets/models/airway/ett_75.glb (tools/props/airway/build_ett.py): the arc lies in
 *  the model's YZ plane from the machine end at the origin (tangent +Z), center (0, R, 0). arcFrame(s, R) is the frame on the arc at
 *  s meters from the machine end: +Z along the tube toward the tip, +Y toward the center of the curve. */
export function arcFrame(s, R, out = new THREE.Matrix4()) { const th = s / R, c = Math.cos(th), sn = Math.sin(th); return out.set(1, 0, 0, 0, 0, c, sn, R * (1 - c), 0, -sn, c, R * sn, 0, 0, 0, 1); }

/** The distance (px) from a point of the picture to a line of points of the picture. */
export function pxToLine(x, y, pts) { let best = 1e9; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy, k = L ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L)) : 0; best = Math.min(best, Math.hypot(x - a.x - k * dx, y - a.y - k * dy)); } return best; }
