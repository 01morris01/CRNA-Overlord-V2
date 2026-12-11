/** Hands: the things in a room that you pick up, put somewhere, turn, press or hold.
 *
 *  A thing registers once with add(). Kinds:
 *    take   you pick it up; it rides in your hand until you put it on a place that takes it, or back where it lives
 *    place  somewhere a held thing can go (a finger, a hook, a port). It shows only while you hold something it takes
 *    press  one click does it (a switch, a button, a drawer, a patient's eyelid)
 *    turn   drag sideways, roll the wheel, or use the minus and plus in the tip (a knob, a dial)
 *    hold   press and keep pressing (a plunger, a bag); the thing is told how long you have held and when you let go
 *
 *  Nothing here knows any medicine. Each thing's own functions say what happens and what gets recorded; this file only
 *  finds what you are pointing at, says in words what a click would do, and carries what you hold. Walking is never taken
 *  away: you can hold a thing and walk, and X (or the button under its name) puts it back where it lives.
 *
 *  A ray instead of the screen pointer (an XR controller or a tracked hand: js/xr.js). Added beside the 2D path, which is unchanged:
 *    aim(ray | null)      while a ray (THREE.Ray, in the room's coordinates) is set, "what is pointed at" is decided by that ray
 *                         instead of the mouse or finger: hover, pick(), the rings. null gives the pointer back
 *    pointed()            what the ray (or the pointer) is on now, as where() describes it, or null
 *    pick()               unchanged: with a ray set it takes, places or presses what the ray is on
 *    rayDown() / rayUp()  the ray's button went down / came up: begins and ends a press-and-hold or a turn on what the ray is on
 *                         (rayDown returns { id, kind } when a hold or a turn began, else null); turn(id, steps) turns it
 *    carry(obj | null)    what you hold rides on this object (a controller's grip) instead of in front of your eyes; null undoes it
 *    marks() / tip()      the rings and the words the 2D layer draws, as data, for a layer that draws them in the room
    near(point, r) / direct   a hand in the room (js/xr_hands.js): what is within r of the hand's pinch point, and acting on it with no "step closer" (the hand is where the thing is)
 */
import * as THREE from 'three';

const V = () => new THREE.Vector3(), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const RANK = { hold: 2, turn: 1 }, TIE = 0.06;      // a control you hold or turn, within this many meters along the line of sight of the nearest thing: see find()
const KIND_WORD = { take: 'Pick up', place: 'Put it here', press: 'Use', turn: 'Turn', hold: 'Press and hold' };
const COARSE = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** How far (CSS px) from a ringed place a tap while holding something still means that place: the ring a finger can see is
 *  at least 44 px across, and a fingertip lands up to about a ring's width off on a phone (owner's phone test, 28 Nov 2026). */
const SNAP_PX = () => (COARSE() ? 64 : 36);
/** With a ray: how far off the ray's line a thing's middle may be and still be meant, as a slope (2 degrees; 3.4 for a ringed place). A hand-tracked ray shakes more than a mouse. */
const RAY_NEAR = 0.035, RAY_PLACE = 0.06, HAND_AT = [0.19, -0.17, -0.44];

export function mountHands({ world, sound = null, layer }) {
  const { camera, scene } = world, things = new Map(), listeners = [], ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), tmp = V(), tmp2 = V(), box = new THREE.Box3();
  if (!camera.parent) scene.add(camera);                      // what you hold is a child of your eyes
  const hand = new THREE.Group(); hand.name = 'hand'; hand.position.set(...HAND_AT); camera.add(hand);
  const tip = document.createElement('div'); tip.className = 'htip'; tip.hidden = true; const chip = document.createElement('div'); chip.className = 'hheld'; chip.hidden = true; const marks = document.createElement('div'); marks.className = 'hmarks'; layer.append(marks, tip, chip);
  const sfx = (n) => { try { sound && sound.sfx && sound.sfx(n); } catch { /* sound is optional */ } };
  let held = null, hover = null, picked = null, grab = null, pointer = { x: innerWidth / 2, y: innerHeight / 2, seen: false }, on = true, tweens = [], lastTip = '', aimRay = null, carrier = null;
  const emit = (type, thing, more = {}) => { const ev = { type, id: thing.id, group: thing.group, t: performance.now(), ...more }; api.last = ev; for (const f of listeners) { try { f(ev); } catch (e) { console.warn('hands listener', e); } } };

  // ------------------------------------------------------------------ registering
  /** Add a thing. Returns it. `obj` is what you see (and, unless `hit` is given, what the pointer must be over); a small or thin
   *  thing should give `pad` (meters) so that it can be caught without a surgeon's aim. */
  function add(t) {
    if (things.has(t.id)) remove(t.id);
    const th = { kind: 'press', group: 'room', reach: 1.5, pad: 0, when: () => true, ...t };
    if (th.obj && !th.home && th.kind === 'take') th.home = { parent: th.obj.parent, pos: th.obj.position.clone(), quat: th.obj.quaternion.clone(), scale: th.obj.scale.clone() };
    things.set(th.id, th); return th;
  }
  function remove(id) { const th = things.get(id); if (!th) return; if (held && held.id === id) letGo(false); if (hover === th) hover = null; if (picked === th) picked = null; things.delete(id); }
  function clear(group) { for (const th of [...things.values()]) if (th.group === group) remove(th.id); }
  const label = (th, withHeld = null) => (typeof th.label === 'function' ? th.label(withHeld) : th.label) || th.id;
  /** Where a thing is, in the room. */
  /* Asked several times a frame of every thing (the pointer, each hand, the rings): the answer is kept for the frame it was worked out in. On the glasses the boxes of some 150 things, measured four or five times a frame, were a good part of the frame (physical log KKX-808, 11 Dec 2026). */
  let frameNo = 0;
  function centre(th, out = V()) { if (!world.xrOn) return centre0(th, out);      /* kept for the frame in a headset only: on a flat screen a tap can move a thing and the next tap can come before the next frame */ if (th._cf === frameNo && th._cn !== undefined) return th._cn ? out.copy(th._c) : null; const r = centre0(th, out); th._cf = frameNo; th._cn = !!r; if (r) (th._c ||= V()).copy(r); return r; }
  function centre0(th, out) { if (th.at) { const p = th.at(); return p ? out.copy(p) : null; } if (!th.obj) return null; th.obj.updateWorldMatrix(true, true); box.setFromObject(th.obj); return box.isEmpty() ? th.obj.getWorldPosition(out) : box.getCenter(out); }
  const size = (th) => { if (!th.obj || th.at) return th.pad || 0.03; box.setFromObject(th.obj); return box.isEmpty() ? 0.03 : box.getSize(tmp2).length() / 2; };
  const usable = (th) => { if (!on) return false; if (th.kind === 'place') return !!held && !!th.takes && th.takes(held) && th.when(held); if (held && th !== held) return th.kind !== 'take' && th.when(held) && (th.whileHolding !== false); return th !== held && th.when(null); };

  // ------------------------------------------------------------------ what the pointer is on
  const eyeToScreen = (p) => { tmp.copy(p).project(camera); return { x: (tmp.x + 1) / 2 * innerWidth, y: (1 - tmp.y) / 2 * innerHeight, front: tmp.z < 1 && tmp.z > -1 }; };
  function find() {
    if (!on || !world.enabled) return null; if (aimRay) return findRay();
    const px = world.locked ? innerWidth / 2 : pointer.x, py = world.locked ? innerHeight / 2 : pointer.y; if (!world.locked && !pointer.seen) return null;
    ndc.set(px / innerWidth * 2 - 1, -(py / innerHeight) * 2 + 1); camera.updateMatrixWorld(); ray.setFromCamera(ndc, camera);
    let best = null, bestD = 1e9; const found = [];
    for (const th of things.values()) { if (!usable(th)) continue; const c = centre(th, tmp2); if (!c) continue; const d = c.distanceTo(camera.position); if (d > th.reach + 1.2) continue;
      // 1. the pointer is over the thing itself
      let hitD = null; if (th.obj && !th.at && th.obj.visible !== false) { const targets = th.hit ? [].concat(th.hit) : [th.obj]; const h = ray.intersectObjects(targets, true)[0]; if (h) hitD = h.distance; }
      // 2. or close enough to it on the screen (a finger-width for small things)
      if (hitD == null) { const s = eyeToScreen(c); if (!s.front) continue; const rpx = Math.max(th.kind === 'place' ? (COARSE() ? 30 : 26) : (COARSE() ? 22 : 16), (th.pad || 0) / Math.max(d, 0.2) * innerHeight * 0.9); if (Math.hypot(s.x - px, s.y - py) > rpx) continue; hitD = d + 0.02; }      /* on a touch screen a fingertip is about 44 px across: never less than that, and more for a place */
      th._d = d; found.push([th, hitD]); if (hitD < bestD) { bestD = hitD; best = th; } }
    // A control that is part of a bigger thing (the plunger of a syringe that is on the port, a dial on a machine) lies within
    // a few centimeters of that thing's own surface, and the pointer on the control is on both. Nearest-surface alone then
    // gave the click to the body: pressing the plunger took the syringe off the port and no drug was given
    // (docs/pilot/JOURNEY.md D5). Within TIE of the nearest, a thing you work with the pointer held down wins, then one you
    // turn. Everything else is still decided by which surface is nearest.
    if (best) { let rank = RANK[best.kind] ?? 0; for (const [th, hitD] of found) { const r = RANK[th.kind] ?? 0; if (hitD <= bestD + TIE && r > rank) { best = th; rank = r; } } }
    if (best) best._far = best._d > best.reach; return best;
  }

  /** The same question asked of a ray in the room (js/xr.js): the thing the ray passes through, or passes close to. */
  function findRay() {
    const o = aimRay.origin, dv = aimRay.direction; ray.set(o, dv); ray.camera = camera; let best = null, bestD = 1e9; const found = [];
    for (const th of things.values()) { if (!usable(th)) continue; const c = centre(th, tmp2); if (!c) continue; const d = c.distanceTo(camera.position); if (d > th.reach + 1.2) continue;
      let hitD = null; if (th.obj && !th.at && th.obj.visible !== false) { const targets = th.hit ? [].concat(th.hit) : [th.obj]; const h = ray.intersectObjects(targets, true)[0]; if (h) hitD = h.distance; }
      if (hitD == null) { const along = tmp.copy(c).sub(o).dot(dv); if (along <= 0.02) continue; const off = Math.sqrt(Math.max(0, tmp.lengthSq() - along * along)); if (off > Math.max(th.pad || 0, along * (th.kind === 'place' ? RAY_PLACE : RAY_NEAR))) continue; hitD = along + 0.02; }
      th._d = d; found.push([th, hitD]); if (hitD < bestD) { bestD = hitD; best = th; } }
    if (best) { let rank = RANK[best.kind] ?? 0; for (const [th, hitD] of found) { const r = RANK[th.kind] ?? 0; if (hitD <= bestD + TIE && r > rank) { best = th; rank = r; } } }      // the same tie as find(): a control you hold or turn wins over the body it is part of
    if (best) best._far = best._d > best.reach; return best;
  }
  /** The ray's button went down: a press-and-hold or a turn begins on what the ray is on. */
  function rayDown() { if (!on || !world.enabled || !aimRay) return null; const th = find(); if (!th || th._far) return null;
    if (th.kind === 'hold') { const no = th.why && th.why(held); if (no) { say(no); sfx('no'); return null; } grab = { th, t: 0, id: 'ray', ray: true, moved: 0 }; th.start && th.start(held); emit('hold', th, { phase: 'start' }); return { id: th.id, kind: 'hold' }; }
    if (th.kind === 'turn') { picked = th; grab = { th, t: 0, id: 'ray', ray: true, moved: 0, x: 0, acc: 0, turn: true }; return { id: th.id, kind: 'turn' }; }
    return null; }

  /** While holding something: the ringed place nearest the pointer on the screen, within SNAP_PX of its ring's edge, or null. */
  function nearestPlace() {
    if (!held || !on || !world.enabled || aimRay) return null; let best = null, bestPx = 1e9;
    for (const th of things.values()) { if (th.kind !== 'place' || !usable(th)) continue; const c = centre(th, tmp2); if (!c) continue; const d = c.distanceTo(camera.position); if (d > th.reach + 1.2) continue; const s = eyeToScreen(c); if (!s.front) continue;
      const px = Math.hypot(s.x - pointer.x, s.y - pointer.y) - ringR(th, d); if (px < SNAP_PX() && px < bestPx) { bestPx = px; best = th; th._d = d; } }
    if (best) best._far = best._d > best.reach; return best;
  }
  /** The radius (CSS px) of the ring drawn round a thing; on a touch screen a place's ring is never smaller than a fingertip. */
  const ringR = (th, d) => Math.max(th.kind === 'place' && COARSE() ? 22 : 9, Math.min(46, size(th) / Math.max(d, 0.25) * innerHeight * 0.62));

  // ------------------------------------------------------------------ taking, placing, putting back
  const HOLD = { pos: [0, 0, 0], rot: [0.2, -0.5, 0.1], scale: 1 };
  function tween(obj, to, seconds, done) { const from = { pos: obj.position.clone(), quat: obj.quaternion.clone(), scale: obj.scale.clone() }; tweens.push({ obj, from, to, t: 0, dur: Math.max(0.001, world.prefs.motion ? seconds : 0.001), done }); }
  function take(th) { if (held) return false; if (th.onTake && th.onTake() === false) return false; held = th; const o = th.obj; if (o) { const h = { ...HOLD, ...(th.hand || {}) }; hand.attach(o); tween(o, { pos: new THREE.Vector3(...h.pos), quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(...h.rot)), scale: new THREE.Vector3(1, 1, 1).multiplyScalar(h.scale).multiply(th.home.scale) }, 0.2); } sfx('tap'); emit('take', th); if (th.holdHint && document.body.dataset.case != null && matchMedia('(max-width: 820px), (max-height: 600px) and (min-width: 821px)').matches) say(th.holdHint); /* a narrow screen's chip has no room for the hint: say it once */ return true; }
  /** Put what you hold back where it lives (or leave it in place when `home` is false: a module has already moved it). */
  function letGo(home = true) { if (!held) return; const th = held; held = null; const o = th.obj; if (o && home && th.home && th.home.parent) { th.home.parent.attach(o); tween(o, { pos: th.home.pos, quat: th.home.quat, scale: th.home.scale }, 0.22); } if (home) { th.onBack && th.onBack(); emit('back', th); } }
  function place(pl) { const th = held; if (!th) return false; const r = pl.put(th); if (r === false) return false; if (held === th) held = null; sfx('ok'); emit('place', th, { place: pl.id }); return true; }
  /** Move a thing's object to a parent and pose with the same easing the hand uses (for modules placing things). */
  function settle(obj, parent, { pos = [0, 0, 0], rot = [0, 0, 0], quat = null, scale = null } = {}, seconds = 0.22, done = null) { parent.attach(obj); tween(obj, { pos: new THREE.Vector3(...pos), quat: quat || new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), scale: scale ? new THREE.Vector3(...[].concat(scale, scale, scale).slice(0, 3)) : obj.scale.clone() }, seconds, done); }

  // ------------------------------------------------------------------ doing
  function act(th, e = null) { frameNo++;
    if (!th || !usable(th)) return false;
    if (th._far) { say(`${label(th, held)}: step closer.`); return true; }
    const no = th.why && th.why(held); if (no) { say(no); sfx('no'); emit('refused', th, { why: no }); return true; }
    if (th.kind === 'take') return take(th);
    if (th.kind === 'place') return place(th);
    if (th.kind === 'press') { const r = th.use && th.use(held); sfx(r === false ? 'no' : 'tap'); emit('press', th); return true; }
    if (th.kind === 'turn') { picked = th; return true; }                                 // a click chooses the knob; the wheel, a drag or the tip's buttons turn it
    return true;
  }
  function turn(th, steps) { if (!th || th.kind !== 'turn' || !usable(th) || th._far) return; const no = th.why && th.why(held); if (no) { say(no); return; } th.set(steps); sfx('tick'); emit('turn', th, { steps }); }
  const say = (text) => { api.said = text; world.toast && world.toast(esc(text), 3.2); };

  // pointer: a press on a knob or a plunger belongs to the hands, not to looking round
  function onGrab(e) {
    if (!on || !world.enabled) return false; pointer.x = e.clientX; pointer.y = e.clientY; pointer.seen = true; const th = find(); if (!th || th._far) return false;
    if (e.button === 2) return false;
    if (th.kind === 'hold') { const no = th.why && th.why(held); if (no) { say(no); sfx('no'); return true; } grab = { th, t: 0, id: e.pointerId, moved: 0 }; th.start && th.start(held); emit('hold', th, { phase: 'start' }); return true; }
    if (th.kind === 'turn') { picked = th; grab = { th, t: 0, id: e.pointerId, moved: 0, x: e.clientX, acc: 0, turn: true }; return true; }
    return false;
  }
  function endGrab() { if (!grab) return; const g = grab; grab = null; if (!g.turn) { g.th.end && g.th.end(g.t); emit('hold', g.th, { phase: 'end', seconds: g.t }); } }
  addEventListener('pointerup', endGrab); addEventListener('pointercancel', endGrab); addEventListener('blur', endGrab);
  addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.seen = true;
    if (grab && grab.turn && !grab.ray) { const dx = world.locked ? e.movementX : e.clientX - grab.x; grab.x = e.clientX; grab.acc += dx; grab.moved += Math.abs(dx); const per = grab.th.px || 14; while (Math.abs(grab.acc) >= per) { const s = Math.sign(grab.acc); grab.acc -= s * per; turn(grab.th, s); } } });
  world.renderer.domElement.addEventListener('wheel', (e) => { const th = picked && usable(picked) ? picked : (hover && hover.kind === 'turn' ? hover : null); if (!th || !on || !world.enabled) return; e.preventDefault(); e.stopImmediatePropagation(); turn(th, e.deltaY < 0 ? 1 : -1); }, { passive: false, capture: true });
  addEventListener('keydown', (e) => { if (!on || !world.enabled || e.metaKey || e.ctrlKey || e.altKey || (e.target.closest && e.target.closest('input, textarea, select'))) return; const k = e.key.toLowerCase();
    if (k === 'x' && held) { letGo(true); e.preventDefault(); } else if (k === 'f' && hover) { act(hover); e.preventDefault(); } else if ((k === '[' || k === '-') && picked) turn(picked, -1); else if ((k === ']' || k === '=' || k === '+') && picked) turn(picked, 1); });
  chip.addEventListener('click', (e) => { if (e.target.closest('[data-back]')) letGo(true); });
  tip.addEventListener('click', (e) => { const b = e.target.closest('[data-turn]'); if (b && picked) turn(picked, +b.dataset.turn); });

  // ------------------------------------------------------------------ each frame
  function update(dt) { frameNo++;
    if (!carrier) { const ins = world.insets || { r: 0, b: 0 }, w = innerWidth || 1, h = innerHeight || 1; const left = !!(held && held.hand && held.hand.side === 'L'); hand.position.x = left ? -Math.min(0.19, Math.tan(camera.fov * Math.PI / 360) * camera.aspect * -HAND_AT[2] * 0.62) + ((ins.l || 0) / w) * 0.5 : 0.19 - (ins.r / w) * 0.5;      /* a thing whose hold says side 'L' (the laryngoscope) is carried at the lower left, as in the left hand, and on a narrow upright picture no farther out than the picture's left edge allows (it used to be carried outside the picture there); everything else at the lower right */ hand.position.y = -0.17 + (ins.b / h) * 0.35; }      // keep what you hold out from under a panel that covers part of the screen
    for (let i = tweens.length - 1; i >= 0; i--) { const w = tweens[i]; w.t = Math.min(1, w.t + dt / w.dur); const k = w.t * w.t * (3 - 2 * w.t); w.obj.position.lerpVectors(w.from.pos, w.to.pos, k); w.obj.quaternion.slerpQuaternions(w.from.quat, w.to.quat, k); w.obj.scale.lerpVectors(w.from.scale, w.to.scale, k); if (w.t >= 1) { tweens.splice(i, 1); w.done && w.done(); } }
    if (grab && !grab.turn) { grab.t += dt; grab.th.hold && grab.th.hold(dt, grab.t); }
    hover = grab ? grab.th : find(); if (picked && (!usable(picked) || (centre(picked, tmp2) && tmp2.distanceTo(camera.position) > picked.reach + 0.6))) picked = null;
    const shown = hover || picked;
    // the tip: what this is and what a click does
    let html = ''; if (shown && on) { const th = shown, no = !th._far && th.why ? th.why(held) : null, verb = th._far ? 'Step closer' : no || (typeof th.verb === 'function' ? th.verb(held) : th.verb) || KIND_WORD[th.kind], val = th.get ? th.get() : null;
      html = `<b>${esc(label(th, held))}</b><span class="${th._far || no ? 'no' : ''}">${esc(verb)}</span>${val != null ? `<i>${esc(val)}</i>` : ''}${th.kind === 'turn' && !th._far && picked === th ? '<em><button data-turn="-1" aria-label="Less">&minus;</button><button data-turn="1" aria-label="More">+</button></em>' : ''}`; }
    if (html !== lastTip) { tip.innerHTML = html; lastTip = html; tip.hidden = !html; }
    if (html) { const lock = world.locked || (picked && shown === picked && !hover); let x = lock ? innerWidth / 2 : pointer.x + 16, y = lock ? innerHeight / 2 + 22 : pointer.y + 18; if (lock && picked && !hover) { const c = centre(picked, tmp2), s = c && eyeToScreen(c); if (s && s.front) { x = s.x + 18; y = s.y + 14; } } const ti = world.insets || { r: 0, b: 0 }, tw = Math.max(tip.offsetWidth, tip.scrollWidth) || 240, tht = tip.offsetHeight || 40;      /* kept in the part of the screen a panel leaves free, so its − and + are never under the case panel */
      tip.style.transform = `translate(${Math.round(Math.max(8, Math.min(innerWidth - (ti.r || 0) - tw - 8, x)))}px, ${Math.round(Math.max(8, Math.min(innerHeight - (ti.b || 0) - tht - 8, y)))}px)`; tip.classList.toggle('mid', !!lock && !picked); }
    world.renderer.domElement.style.cursor = hover && !hover._far && on ? 'pointer' : '';
    // what you hold, and where it can go
    const ch = held ? `<small>In your hand</small><b>${esc(label(held))}</b><span>${esc(held.holdHint || 'Click where it goes.')}</span><button data-back>Put it back <kbd>X</kbd></button>` : ''; if (chip.dataset.h !== ch) { chip.dataset.h = ch; chip.innerHTML = ch; chip.hidden = !ch; }
    let n = 0; const want = []; if (on && world.enabled) { for (const th of things.values()) { if (!usable(th)) continue; if (th.kind === 'place' || th === hover || (th.mark && th.mark(held))) want.push(th); } }
    for (const th of want) { const c = centre(th, tmp2); if (!c) continue; const d = c.distanceTo(camera.position); if (d > th.reach + 2.5) continue; const s = eyeToScreen(c); if (!s.front) continue; let m = marks.children[n]; if (!m) { m = document.createElement('i'); marks.append(m); } n++;
      const r = ringR(th, d); m.style.transform = `translate(${Math.round(s.x - r)}px, ${Math.round(s.y - r)}px)`; m.style.width = m.style.height = `${Math.round(r * 2)}px`; m.className = (th === hover ? 'on ' : '') + (th.kind === 'place' ? 'place ' : '') + (d > th.reach ? 'far' : ''); }
    while (marks.children.length > n) marks.lastChild.remove();
  }

  const api = {
    add, remove, clear, take: (id) => take(things.get(id)), use: (id) => act(things.get(id)),      /* use: the same as a tap on the thing (js/reach_bar.js, for things outside the picture) */ back: () => letGo(true), release: () => letGo(false), settle, turn: (id, steps) => turn(things.get(id), steps), say, hand, last: null, said: '',
    get held() { return held; }, get hover() { return hover; }, get picked() { return picked; }, get things() { return things; }, get busy() { return !!grab; },
    /** Switch the hands off (a panel is open) or on. */
    enable(v) { on = !!v; if (!on) { endGrab(); picked = null; } },
    on(fn) { listeners.push(fn); return () => listeners.splice(listeners.indexOf(fn), 1); },
    /** A click (or a tap) on the picture: true when a thing took it. */
    pick(e) { if (!on) return false; if (e) { pointer.x = e.clientX; pointer.y = e.clientY; pointer.seen = true; } const th = find() || (held ? nearestPlace() : null);
      if (!th) { if (picked) { picked = null; return true; } if (held && world.enabled) { say(`${label(held)}: tap one of the rings to put it there, or Put it back.`); sfx('no'); emit('missed', held); return true; } return false; }      /* holding something, a tap that misses never walks you off: tap-to-walk is for empty hands (owner's phone test: placing the probe walked the student round the room) */
      return act(th, e); },
    grab: onGrab,
    /** For a module that moves a thing itself while it is in your hand (js/or_tube.js: the laryngoscope and the tube, moved by hand).
     *  peek(e): what a press at this point of the picture would be on, without doing anything ({ id, kind, far } or null).
     *  carry(id): the thing is in your hand from now on, and the hands neither move it nor finish moving it (any easing of its object is dropped);
     *  Put it back, X and release() work on it as on anything taken. No onTake is called: the module has already decided. */
    peek(e) { if (!on || !world.enabled) return null; pointer.x = e.clientX; pointer.y = e.clientY; pointer.seen = true; const th = find(); return th ? { id: th.id, kind: th.kind, far: !!th._far } : null; },
    carry(id) { const th = things.get(id); if (!th || (held && held !== th)) return false; tweens = tweens.filter((w) => w.obj !== th.obj); if (held !== th) { held = th; sfx('tap'); emit('take', th); } return true; },
    // ---- a ray instead of the pointer (see the top of this file)
    aim(r) { if (!r) { aimRay = null; return; } (aimRay ||= new THREE.Ray()).copy(r); },
    get aimed() { return !!aimRay; },
    pointed() { const th = find(); return th ? { ...api.where(th.id), far: !!th._far } : null; },
    rayDown, rayUp: endGrab,
    // ---- a hand in the room instead of a ray (js/xr_hands.js): a tracked hand or a held grip acts on what is within reach of the HAND, not of the eyes
    /** The usable things whose body, or ringed place, is within r meters of a point of the room (a hand's pinch point), nearest first:
     *  [{ id, kind, eff }]. eff is the distance to the thing's edge (its size is allowed for up to 6 cm; a place is a ring of its pad). A control you
     *  hold or turn within TIE of the nearest beats it, as in find(). kinds: optional list of kinds to consider. */
    near(p, r = 0.06, kinds = null) { if (!on || !world.enabled) return []; const out = [], c = V(), b = new THREE.Box3();
      for (const th of things.values()) { if (kinds && !kinds.includes(th.kind)) continue; if (!usable(th) || (th.obj && !th.at && th.obj.visible === false)) continue; const m = centre(th, c); if (!m) continue;
        let grow = th.at ? th.pad || 0.02 : th.pad || 0; if (th.obj && !th.at) { b.setFromObject(th.obj); if (!b.isEmpty()) grow = Math.max(grow, Math.min(b.getSize(V()).length() / 2, 0.06)); }
        const dc = m.distanceTo(p), eff = Math.max(0, dc - grow), rank = RANK[th.kind] ?? 0; if (eff <= r) out.push({ id: th.id, kind: th.kind, eff, dc, score: Math.max(0, dc - Math.min(grow, 0.02)) - rank * 0.008 }); }      /* nearest middle first (a little slack for a big thing); a control you hold or turn gets 8 or 16 mm of preference, so a plunger beats the syringe it is part of but a switch beside a knob is not lost to it */
      out.sort((a, b2) => a.score - b2.score || a.dc - b2.dc); return out; },      /* within the 2 cm that score ignores, the nearer middle wins (vials stand 5 cm apart) */
    /** Act on a thing with the hand itself (no "step closer": the hand is where the thing is). take / place / press as a click does; hold(id) begins
     *  a press-and-hold and returns { id, kind } (end it with rayUp()); turnOn(id) chooses a knob and turnBy(id, steps) turns it; turnOff() lets go of it. */
    /** XR (11 Dec 2026): the hand opened with something in it and no ringed place within the ordinary reach. The nearest place that takes it within r meters of the point gets it (a syringe let go a hand's width from the port went back to the cart: owner's glasses run). Returns the place's id or null. */
    dropNear(p, r = 0.22) { if (!held || !on || !world.enabled) return null; let best = null, bd = r; const c = V(); for (const th of things.values()) { if (th.kind !== 'place' || !usable(th)) continue; const m = centre0(th, c); if (!m) continue; const d = m.distanceTo(p) / (th.pull || 1); if (d < bd) { bd = d; best = th; } } if (!best) return null; best._far = false;      /* pull: a place that is meant more often than its neighbours (the IV port beside the tray) counts as nearer by this factor */ const id = held.id; return act(best) && !(held && held.id === id) ? best.id : null; },
    direct: {
      act(id) { const th = things.get(id); if (!th || !usable(th)) return false; th._far = false; return act(th); },
      hold(id) { const th = things.get(id); if (!th || !usable(th) || th.kind !== 'hold') return null; th._far = false; const no = th.why && th.why(held); if (no) { say(no); sfx('no'); return null; } grab = { th, t: 0, id: 'hand', ray: true, moved: 0 }; th.start && th.start(held); emit('hold', th, { phase: 'start' }); return { id: th.id, kind: 'hold' }; },
      turnOn(id) { const th = things.get(id); if (!th || th.kind !== 'turn' || !usable(th)) return false; picked = th; return true; },
      turnBy(id, steps) { const th = things.get(id); if (!th) return; th._far = false; turn(th, steps); },
      turnOff() { if (picked && picked.kind === 'turn') picked = null; },
    },
    carryOn(obj, pos = [0, 0, 0]) { carrier = obj || null; (carrier || camera).add(hand); hand.position.set(...(carrier ? pos : HAND_AT)); hand.quaternion.identity(); },
    marks() { const out = []; if (!on || !world.enabled) return out; for (const th of things.values()) { if (!usable(th) || !(th.kind === 'place' || th === hover || (th.mark && th.mark(held)))) continue; const c = centre(th, V()); if (!c) continue; const d = c.distanceTo(camera.position); if (d > th.reach + 2.5) continue; out.push({ id: th.id, kind: th.kind, at: c, r: Math.max(th.pad || 0, size(th)), far: d > th.reach, hover: th === hover }); } return out; },
    tip() { const th = hover || picked; if (!th || !on) return null; const no = !th._far && th.why ? th.why(held) : null; return { id: th.id, kind: th.kind, label: label(th, held), verb: th._far ? 'Step closer' : no || (typeof th.verb === 'function' ? th.verb(held) : th.verb) || KIND_WORD[th.kind], value: th.get ? th.get() : null, far: !!th._far, refused: !!no }; },
    /** Where a thing is on the screen, for checks and for pointing a learner at it. */
    where(id) { const th = things.get(id); if (!th) return null; const c = centre0(th, V()); if (!c) return { id, usable: false }; const s = eyeToScreen(c), d = c.distanceTo(camera.position), no = th.why ? th.why(held) : null; return { id, kind: th.kind, label: label(th, held), x: Math.round(s.x), y: Math.round(s.y), front: s.front, dist: +d.toFixed(3), reach: th.reach, usable: usable(th), why: no || null, at: c.toArray().map((v) => +v.toFixed(3)), value: th.get ? th.get() : null }; },
    list(group = null) { return [...things.values()].filter((t) => !group || t.group === group).map((t) => api.where(t.id)); },
    update,
  };
  return api;
}
