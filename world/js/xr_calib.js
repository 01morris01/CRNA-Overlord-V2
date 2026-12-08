/** xr_calib.js: a two-minute calibration task for tracked hands (8 Dec 2026). EMULATED ONLY: written against the emulator (tools/xr_diag_check.py).
 *
 *  Why: the drawn hand is built from the joints the headset reports, and nothing in the browser says whether those joints sit where the
 *  person's real fingers are (see-through glasses show both). The task puts a few things in the air and records, in the room's own
 *  numbers, where the virtual fingertip was when the person says it touched, and then asks the person whether the drawn fingertip sat on
 *  their real one. Hands only (no squeeze, no controller), and nothing in the game is taken, pressed or turned while it runs
 *  (xr_hands.js asks captures()).
 *
 *    a  touch      five glowing balls at different heights and depths, one at a time: put the index fingertip on it and hold still.
 *                  Recorded: the 3D error (mm) between the virtual fingertip and the ball's middle, and its split into right / up / forward
 *                  of where the person faces.
 *    b  pickup     pinch a small ball, carry it to a pad, open the fingers. Recorded: the gap between the fingertips at the grab and at the
 *                  release, the distance from the pinch point to the ball at the grab, and how far from the pad's middle it was let go.
 *    c  release    pinch the ball, then open the fingers as slowly as you can. Recorded: the gap at which the release fired (the game's own
 *                  threshold, js/xr_settings.js, is what decides) and the gap trace while opening.
 *    d  wrist      pinch a dial and turn the wrist to each of three marks, then open. Recorded: the angle error at each.
 *    e  after each part: "Did the drawn fingertip sit on your real fingertip?" On it / Short / Long / Left / Right / Above / Below / Can't tell.
 *
 *  Every distance and angle here is measured by this file from the joints the runtime reports; nothing is judged clinically.
 */
import * as THREE from 'three';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const ANSWERS = [['on', 'On it'], ['short', 'Short'], ['long', 'Long'], ['left', 'Left'], ['right', 'Right'], ['above', 'Above'], ['below', 'Below'], ['unsure', 'Can\'t tell']];
const TOUCH_AT = [[0, -0.30, 0.40], [0.20, -0.20, 0.50], [-0.20, -0.20, 0.50], [0, -0.05, 0.55], [0.10, -0.45, 0.36]];      // [right, up, forward] of the head's own position and facing, meters (ENGINEERING ASSUMPTION: within an arm's length)
const CONTACT = 0.03, DWELL = 0.5, TIMEOUT = 25, GRAB = 0.04, DIAL_GRAB = 0.06, PAD_OK = 0.12;
const DIAL_MARKS = [45, -45, 90];

export function createCalibration({ root, xh, camera, S, log = () => {}, say = () => {}, prepare = () => {}, onChange = () => {} }) {
  const M = (c, o = 1, ex = {}) => new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, toneMapped: false, fog: false, ...ex });
  const grp = new THREE.Group(); grp.name = 'xr-calib'; grp.visible = false; root.add(grp);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.02, 20, 14), M(0xf0b45a)); ball.renderOrder = 36; const halo = new THREE.Mesh(new THREE.RingGeometry(0.026, 0.031, 36), M(0xffffff, 0.9, { side: THREE.DoubleSide })); halo.renderOrder = 36; ball.add(halo);
  const small = new THREE.Mesh(new THREE.SphereGeometry(0.015, 20, 14), M(0xf0b45a)); small.renderOrder = 36;
  const pad = new THREE.Group(); { const d = new THREE.Mesh(new THREE.CircleGeometry(0.045, 36), M(0x3ee06a, 0.35, { side: THREE.DoubleSide })), r = new THREE.Mesh(new THREE.RingGeometry(0.045, 0.052, 40), M(0x3ee06a, 0.95, { side: THREE.DoubleSide })); d.renderOrder = r.renderOrder = 35; pad.add(d, r); pad.rotation.x = -Math.PI / 2; }
  const dial = new THREE.Group(); const dialFace = new THREE.Mesh(new THREE.CircleGeometry(0.06, 40), M(0x20262b, 0.9, { side: THREE.DoubleSide })), dialRim = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.066, 48), M(0xffffff, 0.9, { side: THREE.DoubleSide })), needle = new THREE.Mesh(new THREE.PlaneGeometry(0.008, 0.055), M(0xf0b45a, 1, { side: THREE.DoubleSide })), mark = new THREE.Mesh(new THREE.PlaneGeometry(0.012, 0.018), M(0x3ee06a, 1, { side: THREE.DoubleSide }));
  dialFace.renderOrder = 34; dialRim.renderOrder = needle.renderOrder = mark.renderOrder = 36; needle.position.z = 0.001; mark.position.z = 0.001; needle.geometry.translate(0, 0.0275, 0); mark.geometry.translate(0, 0.072, 0); dial.add(dialFace, dialRim, needle, mark);
  grp.add(ball, small, pad, dial);

  let frameO = null;      // where the person was and which way they faced when the task began
  const at = (r) => V3().copy(frameO.pos).addScaledVector(frameO.right, r[0]).addScaledVector(V3(0, 1, 0), r[1]).addScaledVector(frameO.fwd, r[2]);
  const toFrame = (p) => { const d = V3().copy(p).sub(frameO.pos); return [d.dot(frameO.right), d.y, d.dot(frameO.fwd)]; };
  const mm = (v) => +(v * 1000).toFixed(1);
  const S0 = () => ({ results: { touch: [], pickup: [], release: [], wrist: [], answers: {} } });
  let R = S0().results, running = false, steps = [], idx = -1, cur = null, t = 0, startedAt = 0, done = false, doneAt = 0, label = '';
  const closedSt = new Map();      // per hand: is the pinch closed (with the game's own hysteresis)
  const live = () => xh.sample().filter((q) => q.ok);
  function closedOf(q) { const was = closedSt.get(q.hand) || false, now = q.gap != null && (was ? q.gap < S.pinch.open : q.gap < S.pinch.close); closedSt.set(q.hand, now); return now; }

  // ---- the steps
  function touchStep(n) {
    let dwell = 0, minD = 9, acc = V3(), nacc = 0, hand = null, target = null;
    return { part: 'touch', prompt: `Touch the glowing ball with your INDEX FINGERTIP and hold still (${n + 1} of 5).`,
      begin() { target = at(TOUCH_AT[n]); ball.position.copy(target); ball.visible = true; ball.material.color.set(0xf0b45a); small.visible = pad.visible = dial.visible = false; halo.quaternion.copy(camera.quaternion); },
      update(dt, H) {
        let best = null; for (const q of H) { const d = q.tip.distanceTo(target); if (!best || d < best.d) best = { d, q }; }
        if (best && best.d < CONTACT) { dwell += dt; minD = Math.min(minD, best.d); hand = best.q.hand; if (dwell > 0.2) { acc.add(best.q.tip); nacc++; } ball.material.color.set(0x3ee06a); }
        else { dwell = 0; acc.set(0, 0, 0); nacc = 0; ball.material.color.set(0xf0b45a); }
        if (dwell >= DWELL && nacc) { const m = acc.multiplyScalar(1 / nacc), e = V3().copy(m).sub(target); R.touch.push({ n: n + 1, hand, errMm: mm(e.length()), minMm: mm(minD), rightMm: mm(e.dot(frameO.right)), upMm: mm(e.y), forwardMm: mm(e.dot(frameO.fwd)), target: toFrame(target).map((v) => mm(v)), seconds: +t.toFixed(1) }); log('calib-touch', R.touch[R.touch.length - 1]); return true; }
        if (t > TIMEOUT) { R.touch.push({ n: n + 1, timeout: true, minMm: minD < 9 ? mm(minD) : null }); log('calib-touch', R.touch[R.touch.length - 1], true); return true; }
        return false; } };
  }
  function pickStep(kind, n) {
    // kind 'pickup' (carry to the pad) or 'release' (hold, then open slowly)
    let phase = 'seek', g = null, att = 0, heldFor = 0, trace = [], minGap = 9, from = null, to = null; const lastPt = V3();      // lastPt: where the fingertips last met (opening spreads the thumb from the finger and moves the pinch point a few centimeters: the game places from here too, js/xr_hands.js closedAt)
    const side = n % 2 ? -1 : 1;
    return { part: kind, get prompt() { return kind === 'pickup' ? (phase === 'seek' ? `Pinch the small ball, carry it to the green pad, then open your fingers (${n + 1} of 2).` : 'Carry it to the pad and open your fingers.') : (phase === 'seek' ? `Pinch the small ball and keep it (${n + 1} of 2).` : heldFor < 1 ? 'Hold it...' : 'Now open your fingers as SLOWLY as you can.'); },
      begin() { from = at([0.12 * side, -0.25, 0.42]); to = at([-0.12 * side, -0.25, 0.42]); small.position.copy(from); small.visible = true; small.material.color.set(0xf0b45a); pad.position.copy(to); pad.visible = kind === 'pickup'; ball.visible = dial.visible = false; },
      update(dt, H) {
        if (phase === 'seek') { for (const q of H) { if (closedOf(q) && q.point.distanceTo(small.position) < GRAB) { g = { hand: q.hand, off: V3().copy(small.position).sub(q.point), grabErr: q.point.distanceTo(small.position), gap: q.gap }; lastPt.copy(q.point); phase = 'held'; heldFor = 0; trace = []; minGap = q.gap; small.material.color.set(0x3ee06a); break; } } }
        else { const q = H.find((x) => x.hand === g.hand);
          if (!q) { if ((g.lostFor = (g.lostFor || 0) + dt) > 0.6) { R[kind].push({ n: n + 1, hand: g.hand, lost: true }); log('calib-' + kind, R[kind][R[kind].length - 1], true); return true; } return false; } g.lostFor = 0;
          if (q.gap < S.pinch.open) lastPt.copy(q.point); small.position.copy(lastPt).add(g.off); heldFor += dt; minGap = Math.min(minGap, q.gap); if (trace.length < 400) trace.push([Math.round(t * 1000), mm(q.gap)]);
          const open = q.gap > S.pinch.open; if (!open) closedSt.set(q.hand, true);
          if (open) { closedSt.set(q.hand, false); const drop = small.position.distanceTo(to), e = V3().copy(small.position).sub(to);
            const rec = { n: n + 1, hand: g.hand, attempt: att + 1, grabGapMm: mm(g.gap), grabErrMm: mm(g.grabErr), minGapMm: mm(minGap), releaseGapMm: mm(q.gap), heldSeconds: +heldFor.toFixed(2) };
            if (kind === 'pickup') { Object.assign(rec, { dropErrMm: mm(drop), dropRightMm: mm(e.dot(frameO.right)), dropForwardMm: mm(e.dot(frameO.fwd)), dropUpMm: mm(e.y) }); }
            else { rec.openingGapTraceMmByMs = trace.filter((_, i) => i % 2 === 0).slice(-160); rec.thresholdOpenMm = mm(S.pinch.open); }
            R[kind].push(rec); log('calib-' + kind, { ...rec, openingGapTraceMmByMs: undefined }); att++;
            if (kind === 'pickup' && drop > PAD_OK && att < 3) { phase = 'seek'; g = null; small.material.color.set(0xf0b45a); say('Too far from the pad: pick it up and try again.'); return false; }
            if (kind === 'release' && heldFor < 0.6 && att < 3) { phase = 'seek'; g = null; small.material.color.set(0xf0b45a); return false; }
            return true; } }
        if (t > 60) { R[kind].push({ n: n + 1, timeout: true }); log('calib-' + kind, R[kind][R[kind].length - 1], true); return true; } return false; } };
  }
  function dialStep(n) {
    let phase = 'seek', g = null, hist = [], ang = 0; const target = DIAL_MARKS[n], axisOf = () => V3().copy(frameO.fwd).negate();      // the dial faces you: its axis is toward the head, horizontal
    return { part: 'wrist', get prompt() { return phase === 'seek' ? `Pinch the dial, turn your wrist until the needle is on the green mark (${target > 0 ? 'clockwise' : 'anticlockwise'}), then open (${n + 1} of 3).` : 'Turn until the needle is on the green mark, then open your fingers.'; },
      begin() { dial.position.copy(at([0, -0.15, 0.45])); dial.lookAt(frameO.pos.x, dial.position.y, frameO.pos.z); dial.visible = true; needle.rotation.z = 0; mark.rotation.z = -target * Math.PI / 180; ball.visible = small.visible = pad.visible = false; ang = 0; },
      update(dt, H) {
        if (phase === 'seek') { for (const q of H) { if (closedOf(q) && q.point.distanceTo(dial.position) < DIAL_GRAB) { g = { hand: q.hand, q0: q.quat.clone(), last: 0, acc: 0, gap: q.gap, err: q.point.distanceTo(dial.position) }; phase = 'held'; hist = []; ang = 0; needle.rotation.z = 0; break; } } }
        else { const q = H.find((x) => x.hand === g.hand); if (!q) { if ((g.lostFor = (g.lostFor || 0) + dt) > 0.6) { R.wrist.push({ n: n + 1, hand: g.hand, lost: true }); log('calib-wrist', R.wrist[R.wrist.length - 1], true); return true; } return false; } g.lostFor = 0;
          const ax = axisOf(), q2 = q.quat.clone().multiply(g.q0.clone().invert()); let a = 2 * Math.atan2(q2.x * ax.x + q2.y * ax.y + q2.z * ax.z, q2.w), d = a - g.last; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; g.last += d; g.acc += d; ang = -g.acc * 180 / Math.PI;      // clockwise seen from the front is positive, as for the knobs (js/xr_hands.js)
          needle.rotation.z = -ang * Math.PI / 180; hist.push([t, ang, q.gap]); while (hist.length && hist[0][0] < t - 0.6) hist.shift();
          if (q.gap > S.pinch.open) { closedSt.set(q.hand, false); const ref = hist.find((h2) => h2[0] >= t - 0.35 && h2[2] < S.pinch.open) || hist[0] || [0, ang], a0 = ref[1];
            if (Math.abs(a0) < 8) { phase = 'seek'; g = null; say('Turn the dial first, then open.'); return false; }
            const rec = { n: n + 1, hand: g.hand, targetDeg: target, angleDeg: +a0.toFixed(1), errDeg: +(a0 - target).toFixed(1), angleAtOpenDeg: +ang.toFixed(1), grabGapMm: mm(g.gap), grabErrMm: mm(g.err), releaseGapMm: mm(q.gap) }; R.wrist.push(rec); log('calib-wrist', rec); return true; } }
        if (t > 60) { R.wrist.push({ n: n + 1, timeout: true }); log('calib-wrist', R.wrist[R.wrist.length - 1], true); return true; } return false; } };
  }
  const askStep = (part, name) => ({ part, ask: true, prompt: `After ${name}: did the drawn fingertip sit on your real fingertip?`, begin() { ball.visible = small.visible = pad.visible = dial.visible = false; }, update() { return false; }, answer(key) { R.answers[part] = key; log('calib-answer', { part, answer: key }); return true; } });
  function build() { return [...[0, 1, 2, 3, 4].map(touchStep), askStep('touch', 'touching'), pickStep('pickup', 0), pickStep('pickup', 1), askStep('pickup', 'picking up'), pickStep('release', 0), pickStep('release', 1), askStep('release', 'opening your hand'), dialStep(0), dialStep(1), dialStep(2), askStep('wrist', 'turning the dial')]; }

  function advance() { idx++; t = 0; if (idx >= steps.length) return finish(); cur = steps[idx]; cur.begin(); onChange(); }
  function finish() { running = false; done = true; doneAt = Date.now(); grp.visible = false; cur = null; const sm = summary(); log('calib-done', sm); say('Calibration done.'); onChange(); }
  const mean = (a) => (a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : null);
  function summary() { const T = R.touch.filter((x) => !x.timeout), P = R.pickup.filter((x) => !x.lost && !x.timeout), Re = R.release.filter((x) => !x.lost && !x.timeout), W = R.wrist.filter((x) => !x.lost && !x.timeout);
    return { touch: { done: T.length, of: 5, meanErrMm: mean(T.map((x) => x.errMm)), worstMm: T.length ? Math.max(...T.map((x) => x.errMm)) : null, meanRightMm: mean(T.map((x) => x.rightMm)), meanUpMm: mean(T.map((x) => x.upMm)), meanForwardMm: mean(T.map((x) => x.forwardMm)) },
      pickup: { done: P.length, meanGrabGapMm: mean(P.map((x) => x.grabGapMm)), meanReleaseGapMm: mean(P.map((x) => x.releaseGapMm)), meanDropErrMm: mean(P.map((x) => x.dropErrMm)) },
      release: { done: Re.length, meanReleaseGapMm: mean(Re.map((x) => x.releaseGapMm)), thresholdOpenMm: mm(S.pinch.open) },
      wrist: { done: W.length, of: 3, meanAbsErrDeg: mean(W.map((x) => Math.abs(x.errDeg))) }, answers: { ...R.answers } }; }

  const api = {
    get running() { return running; }, get done() { return done; }, results: () => R, summary,
    captures: () => running,
    start() {
      const H = live(); if (!H.length) { say('Calibration needs a tracked hand with finger joints: none is tracked.'); log('calib-refused', { why: 'unavailable: no tracked hand with finger joints' }, true); return false; }
      prepare(); const fwd = camera.getWorldDirection(V3()); fwd.y = 0; if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1); fwd.normalize(); frameO = { pos: camera.getWorldPosition(V3()), fwd, right: V3(-fwd.z, 0, fwd.x) };
      R = S0().results; closedSt.clear(); steps = build(); idx = -1; running = true; done = false; startedAt = Date.now(); grp.visible = true; log('calib-start', { settings: S.pinch && { closeMm: mm(S.pinch.close), openMm: mm(S.pinch.open) } }); advance(); return true; },
    stop(why = 'stopped') { if (!running) return; running = false; grp.visible = false; log('calib-stopped', { why, atStep: idx, summary: summary() }, true); cur = null; onChange(); },
    answer(key) { if (!running || !cur || !cur.ask) return false; if (cur.answer(key)) advance(); return true; },
    frame(dt) { if (!running || !cur) return; t += dt; ball.children[0].quaternion.copy(camera.quaternion); if (cur.update(dt, live())) advance(); },
    ui() { return { running, done, step: idx + 1, of: steps.length, part: cur ? cur.part : null, ask: !!(cur && cur.ask), prompt: cur ? cur.prompt : '', seconds: +t.toFixed(0), startedAt }; },
    /** where the things are, for the emulated check */
    targets() { return { ball: ball.visible ? ball.position.toArray() : null, small: small.visible ? small.position.toArray() : null, pad: pad.visible ? pad.position.toArray() : null, dial: dial.visible ? dial.position.toArray() : null, frame: frameO ? { pos: frameO.pos.toArray(), fwd: frameO.fwd.toArray(), right: frameO.right.toArray() } : null }; },
    reset() { R = S0().results; done = false; },
  };
  return api;
}
