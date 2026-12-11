/** ECG leads by hand: five lead wires, each ending in a snap electrode, that you put on the patient's chest one at a time.
 *
 *  Owner, phone retest of 1 Dec 2026: "I also don't see EKG lead placement". Until then the ECG was one tap on the step
 *  list ('ECG leads on', js/cases.js) and nothing was put on the patient.
 *
 *  The five leads wait on a parking bar at the table's side (the patient's left, within an arm's reach of both the head of
 *  the bed and the Bedside place). Same grammar as the oximeter probe (js/bedside.js): take a lead, the free electrode
 *  sites are ringed on the chest, put it on one. ANY lead goes on ANY free site: the kit records which lead is on which
 *  site and says it in plain words. A lead that is on the patient can be taken off again.
 *
 *  Where the sites are: js/body.js works them out on the figure (ecgRA, ecgLA, ecgRL, ecgLL, ecgV). They are estimates on a
 *  generated body, set by an AI from ordinary bedside descriptions, and have NOT been reviewed by faculty. Colours and
 *  letters follow the AHA convention used in the United States (RA white, LA black, RL green, LL red, V brown); that
 *  convention as drawn here also waits for faculty review.
 *
 *  Electrodes go on skin (owner, 1 Dec 2026: "The ECG leads are not on the patient but on top of the gown"). On the table
 *  the patient's chest is uncovered (js/periop.js setBare: the gown folded down, the sheet at the waist; the skin under the
 *  gown is a second file made by tools/people/make_chest.py), and each site is then looked for on skin only: a place that
 *  carries the whole pad, flat to 4 mm, with no cloth over it (js/body.js). The pad's snap and clip are laid on the plane
 *  of the skin there; its FOAM BENDS to the skin, point by point, and each point rides its own bit of chest as it breathes
 *  (2 Dec 2026: a rigid disc stood 3 to 5 mm off curved skin at its rim, and up to 29 mm where the place had been pushed
 *  onto the flank). Measured on every adult figure by tools/ecg_fit_sweep.py. A figure that is not shown uncovered (the
 *  posable one, p25, and the six under 18) keeps its gown, and there the electrode is still drawn on the cloth: said in
 *  docs/pilot/PRODUCTION-ROADMAP.md.
 *
 *  The lead wires are laid, not stretched: each is a little longer than the straight way from its electrode to the yoke
 *  and is let fall onto whatever is under it (the chest, the shoulder, the arm, the table) before it drops off the table's
 *  edge to the yoke. A display only: no physics runs after it has settled, except that the part lying on the chest rises
 *  and falls with it.
 *
 *  What it does to the case:
 *    - Only when all five sites hold a lead does the kit call the case's own action 'ecg' (the one the step list
 *      presses), so the trace, the record and the rubric follow from the leads being on.
 *    - While this kit is running, the step list's 'ECG leads on' (and the same words spoken or typed) does not put the
 *      leads on for you: the case's action is held back with the reason until five leads are on the patient (the case's
 *      own hook for an action, C.hooks, js/cases.js). Where the kit is not running (no figure, no hands) the step list
 *      works as before.
 *    - Taking a lead off blanks the ECG channel (C.mon.ecg = false, as taking the oximeter probe off blanks its channel
 *      in js/bedside.js) until five are on again. The step stays in the record as done at the time it was first done.
 *    - A lead on a site that is not its own is RECORDED AND SAID, nothing more: the simulation has no electrodes, only
 *      the values, so the trace is the same wherever the leads are. Nothing is scored on it here.
 *
 *  The electrodes, clips, yoke and parking bar are the project's own Blender model (tools/props/airway/build_ecg.py,
 *  assets/models/monitor/ecg_leads.glb; every dimension assumed, the parking bar a made-up fixture). Made in code here: the
 *  five lead wires to the yoke and the trunk cable from the yoke toward the monitor on the machine.
 */
import * as THREE from 'three';
import { bodySites } from './body.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const ECG_LEADS = ['RA', 'LA', 'RL', 'LL', 'V'];
const INFO = {      // the lead's own site (js/body.js), its AHA colour in words, the wire's colour
  RA: { own: 'ecgRA', colour: 'white', wire: 0xdcdcd6 }, LA: { own: 'ecgLA', colour: 'black', wire: 0x16171a }, RL: { own: 'ecgRL', colour: 'green', wire: 0x147a2c },
  LL: { own: 'ecgLL', colour: 'red', wire: 0xb01414 }, V: { own: 'ecgV', colour: 'brown', wire: 0x5a2f14 } };
const SITES = ECG_LEADS.map((l) => INFO[l].own);
const SITE_WORD = { ecgRA: 'right-clavicle', ecgLA: 'left-clavicle', ecgRL: 'right lower chest', ecgLL: 'left lower chest', ecgV: 'V5 (left chest)' };      // as said: "LA lead is on the right-clavicle site"
const PLACE_WORD = { ecgRA: 'Under the right clavicle (estimated place)', ecgLA: 'Under the left clavicle (estimated place)', ecgRL: 'Right lower chest wall (estimated place)', ecgLL: 'Left lower chest wall (estimated place)', ecgV: 'Left chest, about V5 (estimated place)' };      // the ring's name: where it is, not which lead belongs there. Each says it is an estimate: the places are an AI's, on a generated body, not reviewed by faculty (docs/pilot/faculty/ecg-lead-placement.md)
const BAR = [0.334, 0.07, -0.64];      // the parking bar's top, meters from the table center at the table's top: beside the patient's left shoulder, its clamp against the table's edge (until 1 Dec 2026 it stood 3.4 cm clear of the table and looked as if it floated)
const TABLE_HALF = 0.305, SLACK = 1.12, LIFT = 0.0025;      // the table top's half width under the chest (measured 0.30); how much longer a lead wire is than the straight way; how far a wire's middle lies above what it rests on
const MONITOR = [-0.62, 1.29, 0.03];      // machine-local: under the patient monitor, where the oximeter's cable and the cuff's hose also start (js/bedside.js)

export async function mountEcg({ world, hands }) {
  const g = await world.loadModel('models/monitor/ecg_leads.glb');
  const root = new THREE.Group(); root.name = 'ecg_leads'; const holder = g.scene.getObjectByName('holder'), lead = {}, park = {}, yokeIn = {}, wireAt = {}, wires = {};
  for (const l of ECG_LEADS) { lead[l] = g.scene.getObjectByName('lead_' + l); wireAt[l] = g.scene.getObjectByName('wire_' + l); park[l] = g.scene.getObjectByName('park_' + l); yokeIn[l] = g.scene.getObjectByName('yoke_in_' + l); park[l].add(lead[l]); lead[l].position.set(0, 0, 0); lead[l].quaternion.identity(); }
  const yokeTrunk = g.scene.getObjectByName('yoke_trunk'); root.add(holder);
  // The foam of each electrode, made again here so that it can bend (the model's pad is a rigid lathe of three rings): the same disc, 38 mm across and 1.5 mm thick with the
  // same chamfer, as six rings of 24 points on the skin side and six on the outer side. On the bar and in the hand it is flat. On the patient each point of the skin side
  // is laid on the skin found under it (js/body.js feel) and the outer side follows 1.5 mm above; each point then rides its own bit of chest through the breath.
  const RINGS = [0, 0.004, 0.008, 0.012, 0.0155, 0.0186], SEG = 24, PAD_T = 0.0015, SKIN_GAP = 0.0002, BEND_MAX = 0.007, foam = {};
  for (const l of ECG_LEADS) { let old = null; lead[l].traverse((o) => { if (o.isMesh && /foam/i.test((o.material && o.material.name) || '')) old = o; }); if (!old) continue;
    const n = 1 + (RINGS.length - 1) * SEG, pos = new Float32Array(n * 2 * 3), under = new Float32Array(n * 2), xz = [[0, 0]], idx = []; for (let j = 1; j < RINGS.length; j++) for (let i = 0; i < SEG; i++) { const a = i / SEG * Math.PI * 2; xz.push([Math.cos(a) * RINGS[j], Math.sin(a) * RINGS[j]]); }
    const at = (j, i) => (j === 0 ? 0 : 1 + (j - 1) * SEG + ((i % SEG) + SEG) % SEG);
    for (let i = 0; i < SEG; i++) { idx.push(0, at(1, i), at(1, i + 1)); idx.push(n, n + at(1, i + 1), n + at(1, i)); for (let j = 1; j < RINGS.length - 1; j++) { const a = at(j, i), b = at(j, i + 1), c = at(j + 1, i), d = at(j + 1, i + 1); idx.push(a, c, d, a, d, b); idx.push(n + a, n + d, n + c, n + a, n + b, n + d); }
      const a = at(RINGS.length - 1, i), b = at(RINGS.length - 1, i + 1); idx.push(a, n + a, n + b, a, n + b, b); }      /* the skin side faces -y, the outer side +y, and the rim between them */
    for (let v = 0; v < n; v++) under[v] = 1; const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('under', new THREE.BufferAttribute(under, 1)); geo.setIndex(idx);
    const m = old.material.clone(); m.side = THREE.DoubleSide; const mesh = new THREE.Mesh(geo, m); mesh.name = old.name; mesh.position.copy(old.position); mesh.quaternion.copy(old.quaternion); mesh.frustumCulled = false; old.parent.add(mesh); old.parent.remove(old); old.geometry.dispose();
    foam[l] = { mesh, n, xz, a0: new Float32Array(n * 3), a1: new Float32Array(n * 3), w: -9, bent: false, maxBend: 0 }; flatten(l); }
  /** The pad's points written for this moment of the breath: each point of the skin side where it was laid, moved by its own bit of chest; the outer side 1.5 mm above. */
  function drawFoam(l, w) { const f = foam[l]; if (!f) return; const p = f.mesh.geometry.attributes.position, n = f.n, rim = (RINGS.length - 2) * SEG + 1;
    for (let v = 0; v < n; v++) { const x = f.a0[v * 3] + f.a1[v * 3] * w, y = f.a0[v * 3 + 1] + f.a1[v * 3 + 1] * w, z = f.a0[v * 3 + 2] + f.a1[v * 3 + 2] * w, last = v >= rim; p.setXYZ(v, x, y + (last ? 0.0003 : 0), z); p.setXYZ(n + v, last ? x * 0.985 : x, y + PAD_T - SKIN_GAP, last ? z * 0.985 : z); }
    p.needsUpdate = true; f.mesh.geometry.computeVertexNormals(); f.w = w; }
  function flatten(l) { const f = foam[l]; if (!f) return; for (let v = 0; v < f.n; v++) { f.a0[v * 3] = f.xz[v][0]; f.a0[v * 3 + 1] = 0; f.a0[v * 3 + 2] = f.xz[v][1]; } f.a1.fill(0); f.bent = false; f.maxBend = 0; drawFoam(l, 0); }
  /** The foam laid on the skin at a site: `x`, `y`, `z` the pad's own axes in the room (y out of the skin), `q` the pad's turn in the figure's frame, `s` the site. */
  function conform(l, s, x, y, z, q) { const f = foam[l], P = ctx.P; if (!f || !sites || !sites.feel) return; const qi = q.clone().invert(), rq = P.root.getWorldQuaternion(new THREE.Quaternion()).invert(), dc = s.breath ? s.breath.delta : V(), at0 = s.breath ? s.breath.at : 0, t = V(); let most = 0;
    for (let v = 0; v < f.n; v++) { const [px, pz] = f.xz[v], h = sites.feel(t.copy(s.pos).addScaledVector(x, px).addScaledVector(z, pz), y, 0.02); let d = h ? h.d : 0; d = Math.max(-BEND_MAX, Math.min(BEND_MAX, d)); most = Math.max(most, Math.abs(d));
      // how this point moves against the pad's middle over a breath, in the pad's own frame
      const rel = h && h.breath ? h.breath.delta.clone().sub(dc).applyQuaternion(qi) : V(), now = V(px, d + SKIN_GAP, pz), a = h && h.breath ? h.breath.at : at0;
      f.a1[v * 3] = rel.x; f.a1[v * 3 + 1] = rel.y; f.a1[v * 3 + 2] = rel.z; f.a0[v * 3] = now.x - rel.x * a; f.a0[v * 3 + 1] = now.y - rel.y * a; f.a0[v * 3 + 2] = now.z - rel.z * a; }
    f.bent = true; f.maxBend = most; drawFoam(l, breathW); void rq; }
  // The bar's clamp, made here (as made-up as the bar): a jaw over the table's edge and one under it with its screw, so the bar is seen to be held by the table and not to float beside it.
  // Measured on the table 1 Dec 2026: its edge beside the shoulder is 0.30 m from the center line, its top slab runs from the top down 3.6 cm.
  { const grey = new THREE.MeshStandardMaterial({ color: 0x6f757b, roughness: 0.55, metalness: 0.1 }), steel = new THREE.MeshStandardMaterial({ color: 0xb9c0c4, roughness: 0.3, metalness: 0.85 }), box = (w, h, d, x, y, z, m = grey) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.name = 'bar_clamp'; holder.add(b); return b; };
    const e = TABLE_HALF - 0.0035 - BAR[0], top = -BAR[1];      /* the table's edge and its top, in the holder's own frame (x toward the patient's left) */
    box(0.03, 0.006, 0.05, e - 0.011, top + 0.0032, 0); box(0.012, 0.062, 0.05, e + 0.006, top - 0.022, 0); box(0.03, 0.008, 0.05, e - 0.011, top - 0.049, 0); box(0.05, 0.014, 0.03, e + 0.03, top - 0.03, 0);      /* upper jaw on the table, the back of the clamp, lower jaw, and the arm out to the post */
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 10), steel); screw.position.set(e - 0.012, top - 0.064, 0); screw.name = 'bar_clamp'; holder.add(screw); const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.007, 14), grey); knob.position.set(e - 0.012, top - 0.081, 0); knob.name = 'bar_clamp'; holder.add(knob); }
  const wire = (name, r, colour) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: colour, roughness: 0.55 })); m.name = name; m.userData.r = r; m.userData.a = V(9, 9, 9); m.userData.b = V(9, 9, 9); m.userData.mode = ''; m.frustumCulled = false; root.add(m); return m; };
  for (const l of ECG_LEADS) wires[l] = wire('lead_wire_' + l, 0.0013, INFO[l].wire); const trunk = wire('ecg_trunk_cable', 0.003, 0x4a4f55);
  root.traverse((q) => { if (q.isMesh) q.castShadow = false; });

  let ctx = null, C = null, st = null, sites = null, inRoom = false, T = null, body = [], drapeMs = 0, breathW = 0, laidAt = -9; const settling = {}, laid = {}, rest = {};      // a lead on its way to a site: its wire is laid over the chest once it has arrived
  const ray = new THREE.Raycaster(), DOWN = V(0, -1, 0), tq = new THREE.Quaternion(), ta = V(), tb = V();
  const tableV = () => (ctx ? ctx.TABLE : V(world.level.stations.or.table[0], 0.9, world.level.stations.or.table[1]));
  function ensure() { if (inRoom) return; inRoom = true; const Tb = world.level.stations.or.table; world.place(root, { at: V(Tb[0], 1.0, Tb[1] - 0.3), room: 'or', envI: 0.5, shadow: false }); }
  function stand(room) { const Tb = tableV(); holder.position.set(Tb.x + BAR[0], Tb.y + BAR[1], Tb.z + BAR[2]); holder.updateMatrixWorld(true); world.move(root, { at: V(Tb.x, 1.0, Tb.z - 0.3), room: room || 'or' }); }
  const placed = () => { const o = {}; if (st) for (const l of ECG_LEADS) if (st.at[l]) o[st.at[l]] = l; return o; };
  const count = () => (st ? ECG_LEADS.filter((l) => st.at[l]).length : 0), allOn = () => count() === ECG_LEADS.length, wrong = () => (st ? ECG_LEADS.filter((l) => st.at[l] && st.at[l] !== INFO[l].own) : []);
  const isOn = (l, s) => `${l} lead is on the ${SITE_WORD[s]} site`;
  /** A lead on a site: the pad flat on the surface found there, the wire leaving toward the yoke. */
  function onto(l, id, fast = false) { const s = sites && sites.get(id), P = ctx.P; if (!s) return false; const y = s.normal.clone().normalize(), to = yokeIn[l].getWorldPosition(V()).sub(s.pos); to.addScaledVector(y, -to.dot(y)); if (to.lengthSq() < 1e-8) to.set(0, 0, 1); const z = to.normalize();
    // the clip reaches 3 cm past the pad's middle, the way the wire leaves: where that end would lie under cloth (the hanging edge of the towel beside the place), the pad is turned
    // about its own axis, as little as clears it, and the wire leaves that way and then goes round to the yoke
    if (sites.clothOver) { const z0 = z.clone(), free = (d) => !sites.clothOver(ta.copy(s.pos).addScaledVector(d, 0.03).addScaledVector(y, 0.004), y) && !sites.clothOver(tb.copy(s.pos).addScaledVector(d, 0.046).addScaledVector(y, 0.004), y);
      for (const deg of [0, 25, -25, 50, -50, 75, -75, 100, -100, 130, -130, 180]) { const d = z0.clone().applyAxisAngle(y, deg * Math.PI / 180); if (free(d)) { z.copy(d); break; } } }
    const x = new THREE.Vector3().crossVectors(y, z).normalize();
    const q = P.root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)));
    // the pad rides the chest: where it is with the breath out, and how far a full breath carries it (js/body.js breathAt)
    const br = s.breath, now = br ? s.local.clone().addScaledVector(br.delta, (br.mesh.morphTargetInfluences[br.index] || 0) - br.at) : s.local.clone(); rest[l] = { base: br ? s.local.clone().addScaledVector(br.delta, -br.at) : s.local.clone(), br, quat: q.clone() };
    conform(l, s, x, y, z, q);
    relay();      /* the other leads' wires are laid again: this electrode is now something they lie over */
    if (fast) { P.root.add(lead[l]); lead[l].position.copy(now); lead[l].quaternion.copy(q); lead[l].scale.setScalar(1); settling[l] = 0; } else { const until = settling[l] = performance.now() + 6000; hands.settle(lead[l], P.root, { pos: now.toArray(), quat: q, scale: 1 }, 0.22, () => { if (settling[l] === until) settling[l] = 0; }); } return true; }      /* its wire is laid once it has arrived (the hand's own word that it has; on a slow phone the movement takes as many frames as it needs) */
  /** Every lead that is on the patient and has arrived: at its place for this moment of the breath. */
  function ride() { if (!ctx || !ctx.P) return; const now = performance.now(); for (const l of ECG_LEADS) { const r = rest[l]; if (!r || !st.at[l] || lead[l].parent !== ctx.P.root || settling[l] > now) continue; lead[l].position.copy(r.base); if (r.br) lead[l].position.addScaledVector(r.br.delta, r.br.mesh.morphTargetInfluences[r.br.index] || 0); lead[l].quaternion.copy(r.quat); lead[l].scale.setScalar(1); const f = foam[l]; if (f && f.bent && Math.abs(f.w - breathW) > 0.01) drawFoam(l, breathW); } }      /* and lying as it was laid: a lead taken and put down in one breath (the row's buttons, tools/ecg_drive.py) was still on its way to the hand, and that movement's last word could leave it on edge */
  function toPark(l, fast = false) { flatten(l); if (fast) { park[l].add(lead[l]); lead[l].position.set(0, 0, 0); lead[l].quaternion.identity(); lead[l].scale.setScalar(1); } else hands.settle(lead[l], park[l], { pos: [0, 0, 0], rot: [0, 0, 0], scale: 1 }, 0.25); }
  /** The fifth lead is on: the case's own 'ecg' (once the hook lets it through), then what is where, in words. */
  function complete() { const r = C.mon.ecg ? { ok: true } : ctx.act('ecg'); if (r.ok === false) return false; const w = wrong(), where = ECG_LEADS.map((l) => `${l} on ${SITE_WORD[st.at[l]]}`).join(', ');
    if (C.done.ecg) C.done.ecg.note = `Five leads by hand: ${where}${w.length ? ' (not on the site of its own name: ' + w.join(', ') + '; recorded, no effect in the simulation)' : ''}`;
    C.runner.logEvent('Monitoring', `ECG leads on by hand: ${where}`, { room: 'monitor' });
    ctx.say(w.length ? `All five leads on: rhythm showing. Not on the site of its own name: ${w.map((l) => isOn(l, st.at[l])).join('; ')}. Recorded only: the simulation does not model where a lead is, so the trace is unchanged.` : 'All five leads on, each on the site of its own name: rhythm showing.'); return true; }
  function off(l) { const s = st.at[l]; if (!s) return; st.at[l] = null; flatten(l); relay(); const had = !!C.mon.ecg; if (had) { C.mon.ecg = false; C.runner.logEvent('Monitoring', `${l} ECG lead taken off: no ECG trace`, { room: 'monitor' }); } ctx.say(had ? `${l} lead off the ${SITE_WORD[s]} site: no ECG trace until all five leads are on.` : `${l} lead off the ${SITE_WORD[s]} site (${count()} of 5 on).`); }

  // ---- wires
  /** What a wire would come to rest on under a point of the room: the highest drawn surface of the patient there, or the table's top, with how far a full breath lifts it. Null where there is nothing (beside the table). */
  const boxes = new Map(), felt = new Map();      // what has been felt already, by 6 mm squares of the room: the wires share most of their way, and a wire is let fall in several rounds
  const CELL = 0.006, node = (i, j) => { const key = i * 100003 + j; if (felt.has(key)) return felt.get(key); const f = feel(i * CELL, j * CELL); felt.set(key, f); return f; };
  /** ... between the four felt points round it (a wire lying on a slope took the height of the nearest felt point and could be millimeters inside the skin); at an edge, where one of the four has nothing under it, the highest of the others. */
  function floorAt(x, z) { const i = Math.floor(x / CELL), j = Math.floor(z / CELL), u = x / CELL - i, v = z / CELL - j, q = [node(i, j), node(i + 1, j), node(i, j + 1), node(i + 1, j + 1)], wt = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
    if (q.every(Boolean)) { const lo = Math.min(...q.map((f) => f.y)), hi = Math.max(...q.map((f) => f.y)); const kk = Math.max(...q.map((f) => f.k)), slope = CELL * 1.5 * Math.sqrt(Math.max(0, kk * kk - 1)) + 0.002; if (hi - lo < 0.02) return { y: hi - lo > slope ? hi : q.reduce((a, f, n) => a + f.y * wt[n], 0), by: q.reduce((a, f, n) => a + f.by * wt[n], 0), k: Math.max(...q.map((f) => f.k)) }; }      /* where the four differ by more than the slope of the surface there accounts for, there is a step between them (a towel's edge) and the highest is taken: as across a larger step (the edge of an arm, of the table). Otherwise the height between them: taking the highest on every slope held the wires centimeters off a large body's sides (pilot set, 2 Dec 2026) */
    let best = null; for (const f of q) if (f && (!best || f.y > best.y)) best = f; return best; }
  /** Where each electrode that is on the patient lies (its own frame, as it will lie once it has arrived), for the wires of the others. Made again whenever a lead is put on or taken off. */
  let padList = null;
  function pads() { if (padList) return padList; padList = []; if (!ctx || !ctx.P || !st) return padList; const P = ctx.P, rq = P.root.getWorldQuaternion(new THREE.Quaternion());
    for (const l of ECG_LEADS) { const r = rest[l]; if (!st.at[l] || !r) continue; const p = r.base.clone();      /* with the breath out, as the heights felt are */ const m = new THREE.Matrix4().compose(P.root.localToWorld(p), rq.clone().multiply(r.quat), V(1, 1, 1)); padList.push({ lead: l, inv: m.invert() }); } return padList; }
  const relay = () => { felt.clear(); padList = null; for (const l of ECG_LEADS) laid[l] = null; };
  /** The figure as it is drawn now, made once for the wires' many rays (js/body.js patch does the same for the electrodes): each mesh with the breath's movement in it. */
  let baked = null, bakedW = 0;
  function bake() { const v = V(); baked = []; bakedW = breathW; for (const o of body) { const g = o.geometry, pa = g.attributes.position; if (!pa || !g.index || o.isSkinnedMesh) { baked.push(o); continue; } const pos = new Float32Array(pa.count * 3); for (let i = 0; i < pa.count; i++) { o.getVertexPosition(i, v); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; }
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.setIndex(g.index); const m = new THREE.Mesh(bg, o.material); m.userData.src = o; m.matrixAutoUpdate = false; m.matrixWorld.copy(o.matrixWorld); baked.push(m); } }
  function feel(x, z) { let y = null, by = 0, k = 1; const Tb = tableV();
    if (Math.abs(x - Tb.x) <= TABLE_HALF + 0.012 && z > Tb.z - 0.98 && z < Tb.z + 1.1) y = Tb.y;
    if (!baked) bake(); const list = baked.filter((o) => { let b = boxes.get(o); if (!b) { o.geometry.computeBoundingBox(); b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).expandByScalar(0.02); boxes.set(o, b); } return x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z; });
    if (list.length) { ray.set(ta.set(x, 2.2, z), DOWN); ray.near = 0; ray.far = 2; const h = ray.intersectObjects(list, false)[0];
      if (h && (y == null || h.point.y > y)) { y = h.point.y; if (h.face) k = 1 / Math.max(0.3, Math.abs(tb.copy(h.face.normal).transformDirection(h.object.matrixWorld).y)); const o = h.object.userData.src || h.object, i = o.morphTargetDictionary && o.morphTargetDictionary.breathe, ma = i != null && o.geometry.morphAttributes.position && o.geometry.morphAttributes.position[i]; if (ma && h.face) { const w = h.object.userData.src ? bakedW : (o.morphTargetInfluences[i] || 0), d = (ma.getY(h.face.a) + ma.getY(h.face.b) + ma.getY(h.face.c)) / 3; by = d; y -= d * w; } } }      /* the figure lies flat, so its own up is the room's; the height is kept for the breath out */
    // ... and an electrode that is already on the patient there: a wire that crosses it lies over its clip (about a centimeter above the skin), or over its foam, and not through them
    if (y != null) { for (const q of pads()) { ta.set(x, y, z).applyMatrix4(q.inv); if (Math.abs(ta.y) > 0.03) continue; if (Math.abs(ta.x) < 0.0115 && ta.z > -0.0115 && ta.z < 0.033) { y += 0.0115; break; } if (Math.hypot(ta.x, ta.z) < 0.0205) { y += 0.002; break; } } }
    return y == null ? null : { y, by, k }; }      /* k: on a slope (the side of a shoulder or an arm) a wire held clear of the surface is that much higher than the point under it */
  const tube = (mesh, pts, per = 5) => { mesh.geometry.dispose(); mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4), Math.max(16, Math.round(pts.length * per)), mesh.userData.r, 6); };
  function run(mesh, a, b, mode, pts) { const u = mesh.userData; if (u.mode === mode && u.a.distanceToSquared(a) < 1e-7 && u.b.distanceToSquared(b) < 1e-7) return false; u.mode = mode; u.a.copy(a); u.b.copy(b); tube(mesh, pts()); return true; }
  /** A lead wire from an electrode on the patient to the yoke, laid: a chain of points a little longer than the straight way, let fall (each point down, the links kept to
   *  their length, nothing below what is under it), in a few rounds. Returns the points with, for each, its height with the breath out and how far a full breath lifts it. */
  function lay(a, dir, b) { const t0 = performance.now(), p1 = a.clone().addScaledVector(dir, 0.014), pe = b.clone().add(V(0.004, 0.024, 0)), span = p1.distanceTo(pe), n = Math.max(8, Math.min(30, Math.round(span * SLACK / 0.024))), link = span * SLACK / n, r = wires.RA.userData.r;
    const P = [], F = []; for (let i = 0; i <= n; i++) { P.push(p1.clone().lerp(pe, i / n)); F.push(null); }
    const w = breathW, need = (f) => (f ? f.y + f.by * w + (r + LIFT) * f.k : -9), reach = Math.min(0.004, link * 0.42);      /* (a centimeter either way until 2 Dec 2026: on a steep side that lifted the wire 2 cm; the wire as drawn is gone over every 5 mm below) */
    { const f1 = floorAt(p1.x, p1.z); if (f1 && p1.y < need(f1)) p1.y = need(f1); }      /* the wire's stiff first run out of the clip: where it would run into something beside the pad (the hanging edge of a towel), it bends up over it */
    /** What is under a point of the wire and under the wire a centimeter either way along it: the highest of the three, so the wire stays up until it is past an edge (the side of an arm) and does not cut the corner. */
    const under = (q, qa, qb) => { let f = floorAt(q.x, q.z); for (const o of [qa, qb]) { if (!o) continue; const d = tb.subVectors(o, q); d.y = 0; const l = d.length(); if (l < 1e-5) continue; const g = floorAt(q.x + d.x / l * reach, q.z + d.z / l * reach); if (need(g) > need(f)) f = g; } return f; };
    const floors = () => { for (let i = 1; i < n; i++) F[i] = under(P[i], P[i - 1], P[i + 1]); };
    for (let round = 0; round < 4; round++) { floors();
      for (let it = 0; it < 26; it++) { for (let i = 1; i < n; i++) { P[i].y -= 0.0035; }
        for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const A = P[i], B = P[i + 1], d = tb.subVectors(B, A), len = d.length() || 1e-6, e = (len - link) / len, fa = i === 0 ? 0 : (i + 1 === n ? 1 : 0.5), fb = i + 1 === n ? 0 : (i === 0 ? 1 : 0.5); A.addScaledVector(d, e * fa); B.addScaledVector(d, -e * fb); }
        for (let i = 1; i < n; i++) { const f = F[i]; if (f) { const y = need(f); if (P[i].y < y) P[i].y = y; } } } }
    floors(); const out = [{ p: a.clone(), y0: a.y, by: 0 }, { p: p1.clone(), y0: p1.y, by: 0 }], put = (q, f) => { let by = 0; if (f) { const y = need(f); if (q.y < y) q.y = y; if (q.y - y < 0.05) by = f.by;      /* a point of the wire over the chest rises and falls with it, also where it hangs a little above it (it was left behind and the chest came up through it) */  } out.push({ p: q, y0: q.y - by * w, by }); };
    for (let i = 1; i <= n; i++) { const m = P[i - 1].clone().lerp(P[i], 0.5); if (i < n) put(m, under(m, P[i - 1], P[i])); if (i < n) put(P[i], F[i]); }      /* and the middle of each link, so that a wire lying over a shoulder or an arm follows its curve between two points and does not cut through it */
    out.push({ p: pe.clone(), y0: pe.y, by: 0 }, { p: b.clone(), y0: b.y, by: 0 });
    // ... and the wire as it will be DRAWN (a curve through those points) is gone over once more, every 5 mm of it: wherever the curve between two points dips under what
    // it lies on (the round of a shoulder, the edge of a towel), it is lifted onto it. The drawn wire is then a curve through these close points.
    const cv = new THREE.CatmullRomCurve3(out.map((q) => V(q.p.x, q.y0 + q.by * w, q.p.z)), false, 'catmullrom', 0.4), m = Math.max(12, Math.min(160, Math.round(cv.getLength() / 0.005))), fine = [out[0], out[1]], endAt = out.length - 2;
    for (let i = 1; i < m; i++) { const q = cv.getPoint(i / m); if (q.distanceTo(a) < 0.02 || q.distanceTo(out[1].p) < 0.004 || q.distanceTo(pe) < 0.004) continue;      /* (its own clip is not something it lies over) */ const f = floorAt(q.x, q.z); let by = 0; if (f) { const y = need(f); if (q.y < y) q.y = y; if (q.y - y < 0.05) by = f.by;      /* a point of the wire over the chest rises and falls with it, also where it hangs a little above it (it was left behind and the chest came up through it) */  } fine.push({ p: q, y0: q.y - by * w, by }); }
    // the lifting leaves corners: evened out three times (each point toward the middle of its neighbors, never below what it lies on)
    for (let it = 0; it < 3; it++) for (let i = 3; i < fine.length - 1; i++) { const a = fine[i - 1], q = fine[i], c = fine[i + 1], f = floorAt(q.p.x, q.p.z), ya = a.y0 + a.by * w, yc = c.y0 + c.by * w; let y = 0.5 * (q.y0 + q.by * w) + 0.25 * (ya + yc); if (f) y = Math.max(y, need(f)); q.y0 = y - q.by * w; }
    fine.push(out[endAt], out[endAt + 1]); drapeMs = performance.now() - t0; return fine; }
  /** The laid wire as it is at this moment of the breath: its first two points follow the electrode, the points lying on the chest rise with it. */
  function drawLaid(l) { const L = laid[l], a = wireAt[l].getWorldPosition(V()), dir = V(0, 0, 1).applyQuaternion(wireAt[l].getWorldQuaternion(tq)).normalize(), w = breathW;
    tube(wires[l], L.pts.map((q, i) => (i === 0 ? a : i === 1 ? a.clone().add(L.off1) : V(q.p.x, q.y0 + q.by * w, q.p.z))), 1.5); wires[l].userData.a.copy(a); wires[l].userData.b.copy(L.b); }
  function runLead(l) { const a = wireAt[l].getWorldPosition(V()), b = yokeIn[l].getWorldPosition(V()), on = !!(st && st.at[l]) && lead[l].parent === (ctx.P && ctx.P.root) && !(settling[l] > performance.now()), dir = V(0, 0, 1).applyQuaternion(wireAt[l].getWorldQuaternion(tq)).normalize();
    if (on) { const L = laid[l]; if (!L || L.site !== st.at[l] || L.b.distanceToSquared(b) > 1e-7) { const pts = lay(a, dir, b); laid[l] = { site: st.at[l], b: b.clone(), pts, off1: pts[1].p.clone().sub(a), w: -9 }; wires[l].userData.mode = 'on'; } if (Math.abs(laid[l].w - breathW) > 0.02) { laid[l].w = breathW; drawLaid(l); } return; }
    laid[l] = null;
    // waiting on the bar or in your hand: a loop that hangs OUTSIDE the bar (the side away from the table) and comes to the yoke's socket from the outside. Until 2 Dec 2026 the
    // loop came down onto the socket from above, along the post's own face, and the curve through its points cut into the post and the clamp.
    run(wires[l], a, b, 'free', () => { const out = V(1, 0, 0).applyQuaternion(holder.getWorldQuaternion(tq)), d = a.distanceTo(b), k = ECG_LEADS.indexOf(l), drop = 0.07 + 0.1 * Math.min(1, d) + 0.006 * k, p = [a, a.clone().addScaledVector(dir, 0.02)];
      const clear = (q) => { const o = q.clone().sub(b).dot(out); if (o < 0.03) q.addScaledVector(out, 0.03 - o); return q; };      /* nothing of the loop nearer the post than 3 cm, except its last run into the socket */
      p.push(clear(a.clone().addScaledVector(dir, 0.045).add(V(0, -0.025, 0))), clear(a.clone().lerp(b, 0.5).add(V(0, -drop, 0)).addScaledVector(out, 0.03)), clear(a.clone().lerp(b, 0.85).add(V(0, -drop * 0.8, 0)).addScaledVector(out, 0.02)), b.clone().addScaledVector(out, 0.034).add(V(0, -0.012, 0)), b.clone().addScaledVector(out, 0.012), b); return p; }); }
  function runTrunk() { const m = ctx.machine, a = yokeTrunk.getWorldPosition(V()); let b; if (m) { m.updateMatrixWorld(true); b = m.localToWorld(V(...MONITOR)); } else b = V(a.x + 0.05, 0.02, a.z - 0.6);
    run(trunk, a, b, 'trunk', () => { const mid = a.clone().lerp(b, 0.5); mid.y = Math.max(0.12, Math.min(a.y, b.y) - 0.45); return [a, a.clone().add(V(0, -0.05, 0)), a.clone().lerp(mid, 0.5).add(V(0.02, -0.12, 0)), mid, b.clone().lerp(mid, 0.3).add(V(0, -0.05, 0)), b.clone().add(V(0, -0.06, 0.02)), b]; }); }

  /** Where a place's RING is drawn and pressed: on its site, unless that would put it on top of another free ring in the picture.
   *  On a large body seen from the bedside, the two lower-chest places and the chest one lie almost behind one another (pilot set, 2 Dec 2026: three rings in a
   *  heap, 23 px apart, and a tap on one put the lead on another: the hands give a press to the nearest thing within a finger's width). The free rings are
   *  spread in the picture until their centers are RING_APART px apart, each moved as little as that needs, and the ring is drawn there, beside its site.
   *  The lead still goes ON the site (onto), not where the ring is. Not done with a ray in hand (XR): there the rings are in the room, not in a picture. */
  const RING_APART = 50; let ringsAt = null, ringsT = -1; const ringCam = new THREE.Matrix4();
  function ringAt(id) { const s0 = sites && sites.get(id); if (!s0) return null; if (hands.aimed || world.renderer.xr.isPresenting) return s0.pos; const cam = world.camera, now = performance.now();
    if (!ringsAt || now - ringsT > 120 || !ringCam.equals(cam.matrixWorld)) { ringsT = now; ringCam.copy(cam.matrixWorld); ringsAt = {}; const used = placed(), list = [];
      for (const i of SITES) { const q = sites.get(i); if (!q) continue; ringsAt[i] = q.pos; if (used[i]) continue; const v = q.pos.clone().project(cam); if (v.z > 1 || v.z < -1) continue; list.push({ i, pos: q.pos, x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, x0: 0, y0: 0, z: v.z }); }
      for (const q of list) { q.x0 = q.x; q.y0 = q.y; }
      for (let it = 0; it < 24; it++) { let moved = false; for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) { const A = list[a], B = list[b]; let dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy); if (d >= RING_APART) continue; if (d < 0.5) { dx = 0; dy = 1; d = 1; } const push = (RING_APART - d) / 2 + 0.5; A.x -= dx / d * push; A.y -= dy / d * push; B.x += dx / d * push; B.y += dy / d * push; moved = true; } if (!moved) break; }
      for (const q of list) { if (Math.hypot(q.x - q.x0, q.y - q.y0) < 0.5) continue; ringsAt[q.i] = V(q.x / innerWidth * 2 - 1, 1 - q.y / innerHeight * 2, q.z).unproject(cam); } }      /* the same depth as the site, moved across the picture */
    return ringsAt[id] || s0.pos; }
  const kit = { name: 'orEcg', leads: ECG_LEADS, sitesOf: SITES, get patientRoot() { return ctx && ctx.P ? ctx.P.root : null; },      /* for the checks that measure against the figure (tools/or_ecg_check.py) */
    begin(c) { ctx = c; C = c.C; ensure(); stand(c.room); st = C.ecgKit ||= { at: {} }; for (const l of ECG_LEADS) { st.at[l] = null; toPark(l, true); laid[l] = null; rest[l] = null; settling[l] = 0; } boxes.clear(); felt.clear(); baked = null; padList = null;
      const P = c.P; sites = P ? bodySites(P, { heightM: (c.entry.physiology && c.entry.physiology.heightCm ? c.entry.physiology.heightCm / 100 : 1.72) }) : null; kit.sites = sites; body = [];
      if (P) { P.root.updateMatrixWorld(true); P.root.traverse((o) => { if (!o.isMesh || o.visible === false) return; for (let q = o; q && q !== P.root; q = q.parent) if (/lead_|tracheal|mask|probe|cuff|laryngoscope|syringe|circuit|hair|lash|brow/i.test(q.name)) return; body.push(o); }); const hs = world.scene.getObjectByName('head_support'); if (hs) hs.traverse((o) => { if (o.isMesh && o.visible) body.push(o); }); }      /* and the foam under the head: a wire that crosses it lies on it */
      if (!hands || !sites || !SITES.every((id) => sites.get(id))) { T = null; kit.things = null; return; }      /* no figure to put them on: the step list keeps its one tap */
      c.own('ecg');
      if (C.mon.ecg) for (const l of ECG_LEADS) { st.at[l] = INFO[l].own; onto(l, INFO[l].own, true); }      /* a case handed over with the monitors on (emergence): each lead where its name says */
      C.hooks.ecg = () => (allOn() ? null : { ok: false, say: `The ECG leads go on by hand: take each of the five from the bar at the table's side and put it on the chest (${count()} of 5 on).` });
      T = {};
      for (const l of ECG_LEADS) { const th = T[l] = hands.add({ id: 'ecg:' + l, group: 'case', kind: 'take', obj: lead[l], pad: 0.028, reach: 1.45, hand: { pos: [0, 0.01, 0], rot: [1.15, 0.25, 0] }, home: { parent: park[l], pos: V(), quat: new THREE.Quaternion(), scale: V(1, 1, 1) },
        label: () => (st.at[l] ? `${l} lead, ${INFO[l].colour}, on the ${SITE_WORD[st.at[l]]} site` : `${l} lead, ${INFO[l].colour}`), verb: () => (st.at[l] ? 'Take it off' : 'Pick up'), holdHint: 'Put it on a ringed place on the chest.', when: () => !(world.xrOn && st && st.at[l] && (st.at[l] === INFO[l].own || allOn()) && C && !C.startedEmergence && C.kind !== 'emergence'),      /* in a headset a lead that is on stays on until emergence: a hand reaching for the tube took a lead off instead (owner's glasses run, 11 Dec 2026) */ onTake: () => { off(l); return true; }, onBack: () => { st.at[l] = null; } }); th.lead = l; }
      for (const id of SITES) hands.add({ id: 'ecg@' + id, group: 'case', kind: 'place', pad: 0.03, reach: 1.45, at: () => ringAt(id), label: () => PLACE_WORD[id], verb: 'Put it here', takes: (h) => !!h && !!h.lead && T[h.lead] === h, when: () => !placed()[id],
        put: (h) => { const l = h.lead; if (placed()[id]) return false; if (!onto(l, id)) return false; st.at[l] = id; if (hands.said === h.holdHint) { hands.said = ''; if (world.toast) world.toast('', 0); }      /* on a phone the hint for what you hold is a notice (js/hands.js take): it is no longer true once the lead is on, and it stayed up for three seconds after the last one */ if (allOn()) { if (!complete()) { st.at[l] = null; toPark(l); return true; } } else c.say(`${isOn(l, id)} (${count()} of 5 on).`); return true; } });
      kit.things = T; },
    end() { if (C && C.hooks && C.hooks.ecg) delete C.hooks.ecg; for (const l of ECG_LEADS) { toPark(l, true); laid[l] = null; rest[l] = null; } boxes.clear(); felt.clear(); baked = null; padList = null; ctx = null; C = null; st = null; sites = null; T = null; kit.things = null; body = []; if (inRoom) { const Tb = world.level.stations.or.table; holder.position.set(Tb[0] + BAR[0], 0.9 + BAR[1], Tb[1] + BAR[2]); world.move(root, { at: V(Tb[0], 1.0, Tb[1] - 0.3), room: 'or' }); } },
    /** The patient has been moved or re-posed: the sites are found again and the leads that are on follow them. */
    repose() { if (!ctx || !st || !sites) return; sites.clear(); boxes.clear(); felt.clear(); baked = null; padList = null; for (const l of ECG_LEADS) laid[l] = null; for (const l of ECG_LEADS) if (st.at[l] && !(hands.held && T && hands.held === T[l])) onto(l, st.at[l], true); },
    update() { if (!ctx || !st) return; const held = hands && hands.held;
      // the record has the ECG on and not every lead is on (the case was handed over so, or its record was set elsewhere): each missing lead is shown on a free site, its own if that is free
      if (T && C.mon.ecg && !allOn()) { for (const l of ECG_LEADS) { if (st.at[l] || (held && held === T[l])) continue; const used = placed(), id = !used[INFO[l].own] ? INFO[l].own : SITES.find((s) => !used[s]); if (id) { st.at[l] = id; onto(l, id); } } }
      const bm = body.find((o) => o.morphTargetDictionary && o.morphTargetDictionary.breathe != null); breathW = bm ? bm.morphTargetInfluences[bm.morphTargetDictionary.breathe] || 0 : 0; ride();
      root.updateMatrixWorld(true); for (const l of ECG_LEADS) { lead[l].updateWorldMatrix(true, true); runLead(l); } runTrunk(); },
    state() { if (!st) return null; const p = placed(), w = wrong(); return { placed: p, allOn: allOn(), correct: allOn() && !w.length, count: count(), wrong: w.map((l) => ({ lead: l, site: st.at[l] })), active: !!T, trace: !!(C && C.mon.ecg), credited: !!(C && C.done.ecg), drapeMs: +drapeMs.toFixed(1), sites: Object.fromEntries(SITES.map((id) => { const q = sites && sites.get(id); return [id, q ? { flatMm: q.flatMm ?? null, moved: q.moved || null, tried: q.tried || 0, local: q.local.toArray().map((v) => +v.toFixed(4)) } : null]; })), bend: Object.fromEntries(ECG_LEADS.map((l) => [l, foam[l] ? +(foam[l].maxBend * 1000).toFixed(1) : null])), bare: !!(ctx && ctx.P && ctx.P.isBare), on: Object.fromEntries(SITES.map((id) => [id, sites && sites.get(id) ? sites.get(id).on : null])),
      at: Object.fromEntries(ECG_LEADS.map((l) => [l, lead[l].getWorldPosition(V()).toArray().map((v) => +v.toFixed(3))])), wires: ECG_LEADS.map((l) => !!(wires[l].geometry.attributes.position && wires[l].geometry.attributes.position.count)), trunk: !!(trunk.geometry.attributes.position && trunk.geometry.attributes.position.count) }; },
  };
  return kit;
}
