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
 *  gown is a second file made by tools/people/make_chest.py), and each site is then looked for on skin only. Each pad is
 *  laid on the plane of the skin under it (js/body.js seat) and rides the chest as it breathes. A figure that has no such
 *  file (the posable one, p25) keeps its gown, and there the electrode is still drawn on the cloth: said in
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
const PLACE_WORD = { ecgRA: 'Under the right clavicle', ecgLA: 'Under the left clavicle', ecgRL: 'Right lower chest wall', ecgLL: 'Left lower chest wall', ecgV: 'Left chest at V5' };      // the ring's name: where it is, not which lead belongs there
const BAR = [0.334, 0.07, -0.64];      // the parking bar's top, meters from the table center at the table's top: beside the patient's left shoulder, its clamp against the table's edge (until 1 Dec 2026 it stood 3.4 cm clear of the table and looked as if it floated)
const TABLE_HALF = 0.305, SLACK = 1.12, LIFT = 0.0045;      // the table top's half width under the chest (measured 0.30); how much longer a lead wire is than the straight way; how far a wire's middle lies above what it rests on
const MONITOR = [-0.62, 1.29, 0.03];      // machine-local: under the patient monitor, where the oximeter's cable and the cuff's hose also start (js/bedside.js)

export async function mountEcg({ world, hands }) {
  const g = await world.loadModel('models/monitor/ecg_leads.glb');
  const root = new THREE.Group(); root.name = 'ecg_leads'; const holder = g.scene.getObjectByName('holder'), lead = {}, park = {}, yokeIn = {}, wireAt = {}, wires = {};
  for (const l of ECG_LEADS) { lead[l] = g.scene.getObjectByName('lead_' + l); wireAt[l] = g.scene.getObjectByName('wire_' + l); park[l] = g.scene.getObjectByName('park_' + l); yokeIn[l] = g.scene.getObjectByName('yoke_in_' + l); park[l].add(lead[l]); lead[l].position.set(0, 0, 0); lead[l].quaternion.identity(); }
  const yokeTrunk = g.scene.getObjectByName('yoke_trunk'); root.add(holder);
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
  function onto(l, id, fast = false) { const s = sites && sites.get(id), P = ctx.P; if (!s) return false; const y = s.normal.clone().normalize(), to = yokeIn[l].getWorldPosition(V()).sub(s.pos); to.addScaledVector(y, -to.dot(y)); if (to.lengthSq() < 1e-8) to.set(0, 0, 1); const z = to.normalize(), x = new THREE.Vector3().crossVectors(y, z).normalize();
    const q = P.root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)));
    // the pad rides the chest: where it is with the breath out, and how far a full breath carries it (js/body.js breathAt)
    const br = s.breath, now = br ? s.local.clone().addScaledVector(br.delta, (br.mesh.morphTargetInfluences[br.index] || 0) - br.at) : s.local.clone(); rest[l] = { base: br ? s.local.clone().addScaledVector(br.delta, -br.at) : s.local.clone(), br, quat: q.clone() };
    if (fast) { P.root.add(lead[l]); lead[l].position.copy(now); lead[l].quaternion.copy(q); lead[l].scale.setScalar(1); settling[l] = 0; } else { const until = settling[l] = performance.now() + 6000; hands.settle(lead[l], P.root, { pos: now.toArray(), quat: q, scale: 1 }, 0.22, () => { if (settling[l] === until) settling[l] = 0; }); } return true; }      /* its wire is laid once it has arrived (the hand's own word that it has; on a slow phone the movement takes as many frames as it needs) */
  /** Every lead that is on the patient and has arrived: at its place for this moment of the breath. */
  function ride() { if (!ctx || !ctx.P) return; const now = performance.now(); for (const l of ECG_LEADS) { const r = rest[l]; if (!r || !st.at[l] || lead[l].parent !== ctx.P.root || settling[l] > now) continue; lead[l].position.copy(r.base); if (r.br) lead[l].position.addScaledVector(r.br.delta, r.br.mesh.morphTargetInfluences[r.br.index] || 0); lead[l].quaternion.copy(r.quat); lead[l].scale.setScalar(1); } }      /* and lying as it was laid: a lead taken and put down in one breath (the row's buttons, tools/ecg_drive.py) was still on its way to the hand, and that movement's last word could leave it on edge */
  function toPark(l, fast = false) { if (fast) { park[l].add(lead[l]); lead[l].position.set(0, 0, 0); lead[l].quaternion.identity(); lead[l].scale.setScalar(1); } else hands.settle(lead[l], park[l], { pos: [0, 0, 0], rot: [0, 0, 0], scale: 1 }, 0.25); }
  /** The fifth lead is on: the case's own 'ecg' (once the hook lets it through), then what is where, in words. */
  function complete() { const r = C.mon.ecg ? { ok: true } : ctx.act('ecg'); if (r.ok === false) return false; const w = wrong(), where = ECG_LEADS.map((l) => `${l} on ${SITE_WORD[st.at[l]]}`).join(', ');
    if (C.done.ecg) C.done.ecg.note = `Five leads by hand: ${where}${w.length ? ' (not on the site of its own name: ' + w.join(', ') + '; recorded, no effect in the simulation)' : ''}`;
    C.runner.logEvent('Monitoring', `ECG leads on by hand: ${where}`, { room: 'monitor' });
    ctx.say(w.length ? `All five leads on: rhythm showing. Not on the site of its own name: ${w.map((l) => isOn(l, st.at[l])).join('; ')}. Recorded only: the simulation does not model where a lead is, so the trace is unchanged.` : 'All five leads on, each on the site of its own name: rhythm showing.'); return true; }
  function off(l) { const s = st.at[l]; if (!s) return; st.at[l] = null; const had = !!C.mon.ecg; if (had) { C.mon.ecg = false; C.runner.logEvent('Monitoring', `${l} ECG lead taken off: no ECG trace`, { room: 'monitor' }); } ctx.say(had ? `${l} lead off the ${SITE_WORD[s]} site: no ECG trace until all five leads are on.` : `${l} lead off the ${SITE_WORD[s]} site (${count()} of 5 on).`); }

  // ---- wires
  /** What a wire would come to rest on under a point of the room: the highest drawn surface of the patient there, or the table's top, with how far a full breath lifts it. Null where there is nothing (beside the table). */
  const boxes = new Map(), felt = new Map();      // what has been felt already, by 6 mm squares of the room: the wires share most of their way, and a wire is let fall in several rounds
  function floorAt(x, z) { const key = Math.round(x / 0.006) * 100003 + Math.round(z / 0.006); if (felt.has(key)) return felt.get(key); const f = feel(x, z); felt.set(key, f); return f; }
  function feel(x, z) { let y = null, by = 0, k = 1; const Tb = tableV();
    if (Math.abs(x - Tb.x) <= TABLE_HALF + 0.012 && z > Tb.z - 0.98 && z < Tb.z + 1.1) y = Tb.y;
    const list = body.filter((o) => { let b = boxes.get(o); if (!b) { b = new THREE.Box3().setFromObject(o).expandByScalar(0.02); boxes.set(o, b); } return x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z; });
    if (list.length) { ray.set(ta.set(x, 2.2, z), DOWN); ray.near = 0; ray.far = 2; const h = ray.intersectObjects(list, false)[0];
      if (h && (y == null || h.point.y > y)) { y = h.point.y; if (h.face) k = 1 / Math.max(0.3, Math.abs(tb.copy(h.face.normal).transformDirection(h.object.matrixWorld).y)); const o = h.object, i = o.morphTargetDictionary && o.morphTargetDictionary.breathe, ma = i != null && o.geometry.morphAttributes.position && o.geometry.morphAttributes.position[i]; if (ma && h.face) { const w = o.morphTargetInfluences[i] || 0, d = (ma.getY(h.face.a) + ma.getY(h.face.b) + ma.getY(h.face.c)) / 3; by = d; y -= d * w; } } }      /* the figure lies flat, so its own up is the room's; the height is kept for the breath out */
    return y == null ? null : { y, by, k }; }      /* k: on a slope (the side of a shoulder or an arm) a wire held clear of the surface is that much higher than the point under it */
  const tube = (mesh, pts) => { mesh.geometry.dispose(); mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4), Math.max(16, pts.length * 5), mesh.userData.r, 6); };
  function run(mesh, a, b, mode, pts) { const u = mesh.userData; if (u.mode === mode && u.a.distanceToSquared(a) < 1e-7 && u.b.distanceToSquared(b) < 1e-7) return false; u.mode = mode; u.a.copy(a); u.b.copy(b); tube(mesh, pts()); return true; }
  /** A lead wire from an electrode on the patient to the yoke, laid: a chain of points a little longer than the straight way, let fall (each point down, the links kept to
   *  their length, nothing below what is under it), in a few rounds. Returns the points with, for each, its height with the breath out and how far a full breath lifts it. */
  function lay(a, dir, b) { const t0 = performance.now(), p1 = a.clone().addScaledVector(dir, 0.022), pe = b.clone().add(V(0.004, 0.024, 0)), span = p1.distanceTo(pe), n = Math.max(8, Math.min(30, Math.round(span * SLACK / 0.024))), link = span * SLACK / n, r = wires.RA.userData.r;
    const P = [], F = []; for (let i = 0; i <= n; i++) { P.push(p1.clone().lerp(pe, i / n)); F.push(null); }
    const w = breathW, need = (f) => (f ? f.y + f.by * w + (r + LIFT) * f.k : -9), reach = link * 0.42;
    /** What is under a point of the wire and under the wire a centimeter either way along it: the highest of the three, so the wire stays up until it is past an edge (the side of an arm) and does not cut the corner. */
    const under = (q, qa, qb) => { let f = floorAt(q.x, q.z); for (const o of [qa, qb]) { if (!o) continue; const d = tb.subVectors(o, q); d.y = 0; const l = d.length(); if (l < 1e-5) continue; const g = floorAt(q.x + d.x / l * reach, q.z + d.z / l * reach); if (need(g) > need(f)) f = g; } return f; };
    const floors = () => { for (let i = 1; i < n; i++) F[i] = under(P[i], P[i - 1], P[i + 1]); };
    for (let round = 0; round < 4; round++) { floors();
      for (let it = 0; it < 26; it++) { for (let i = 1; i < n; i++) { P[i].y -= 0.0035; }
        for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const A = P[i], B = P[i + 1], d = tb.subVectors(B, A), len = d.length() || 1e-6, e = (len - link) / len, fa = i === 0 ? 0 : (i + 1 === n ? 1 : 0.5), fb = i + 1 === n ? 0 : (i === 0 ? 1 : 0.5); A.addScaledVector(d, e * fa); B.addScaledVector(d, -e * fb); }
        for (let i = 1; i < n; i++) { const f = F[i]; if (f) { const y = need(f); if (P[i].y < y) P[i].y = y; } } } }
    floors(); const out = [{ p: a.clone(), y0: a.y, by: 0 }, { p: p1.clone(), y0: p1.y, by: 0 }], put = (q, f) => { let by = 0; if (f) { const y = need(f); if (q.y < y) q.y = y; if (q.y - y < 0.01) by = f.by; } out.push({ p: q, y0: q.y - by * w, by }); };
    for (let i = 1; i <= n; i++) { const m = P[i - 1].clone().lerp(P[i], 0.5); if (i < n) put(m, under(m, P[i - 1], P[i])); if (i < n) put(P[i], F[i]); }      /* and the middle of each link, so that a wire lying over a shoulder or an arm follows its curve between two points and does not cut through it */
    out.push({ p: pe.clone(), y0: pe.y, by: 0 }, { p: b.clone(), y0: b.y, by: 0 }); drapeMs = performance.now() - t0; return out; }
  /** The laid wire as it is at this moment of the breath: its first two points follow the electrode, the points lying on the chest rise with it. */
  function drawLaid(l) { const L = laid[l], a = wireAt[l].getWorldPosition(V()), dir = V(0, 0, 1).applyQuaternion(wireAt[l].getWorldQuaternion(tq)).normalize(), w = breathW;
    tube(wires[l], L.pts.map((q, i) => (i === 0 ? a : i === 1 ? a.clone().addScaledVector(dir, 0.022) : V(q.p.x, q.y0 + q.by * w, q.p.z)))); wires[l].userData.a.copy(a); wires[l].userData.b.copy(L.b); }
  function runLead(l) { const a = wireAt[l].getWorldPosition(V()), b = yokeIn[l].getWorldPosition(V()), on = !!(st && st.at[l]) && lead[l].parent === (ctx.P && ctx.P.root) && !(settling[l] > performance.now()), dir = V(0, 0, 1).applyQuaternion(wireAt[l].getWorldQuaternion(tq)).normalize();
    if (on) { const L = laid[l]; if (!L || L.site !== st.at[l] || L.b.distanceToSquared(b) > 1e-7) { laid[l] = { site: st.at[l], b: b.clone(), pts: lay(a, dir, b), w: -9 }; wires[l].userData.mode = 'on'; } if (Math.abs(laid[l].w - breathW) > 0.02) { laid[l].w = breathW; drawLaid(l); } return; }
    laid[l] = null;
    run(wires[l], a, b, 'free', () => { const p = [a, a.clone().addScaledVector(dir, 0.02)]; const d = a.distanceTo(b), mid = a.clone().lerp(b, 0.5); mid.y = Math.min(a.y, b.y) - 0.05 - 0.12 * Math.min(1, d); mid.x = Math.max(mid.x, b.x) + 0.02; p.push(a.clone().addScaledVector(dir, 0.05).add(V(0, -0.02, 0)), mid, b.clone().add(V(0.035, 0.03, 0)));      /* waiting or in your hand: a loop hanging outside the bar */
      p.push(b.clone().add(V(0, 0.022, 0)), b); return p; }); }
  function runTrunk() { const m = ctx.machine, a = yokeTrunk.getWorldPosition(V()); let b; if (m) { m.updateMatrixWorld(true); b = m.localToWorld(V(...MONITOR)); } else b = V(a.x + 0.05, 0.02, a.z - 0.6);
    run(trunk, a, b, 'trunk', () => { const mid = a.clone().lerp(b, 0.5); mid.y = Math.max(0.12, Math.min(a.y, b.y) - 0.45); return [a, a.clone().add(V(0, -0.05, 0)), a.clone().lerp(mid, 0.5).add(V(0.02, -0.12, 0)), mid, b.clone().lerp(mid, 0.3).add(V(0, -0.05, 0)), b.clone().add(V(0, -0.06, 0.02)), b]; }); }

  const kit = { name: 'orEcg', leads: ECG_LEADS, sitesOf: SITES, get patientRoot() { return ctx && ctx.P ? ctx.P.root : null; },      /* for the checks that measure against the figure (tools/or_ecg_check.py) */
    begin(c) { ctx = c; C = c.C; ensure(); stand(c.room); st = C.ecgKit ||= { at: {} }; for (const l of ECG_LEADS) { st.at[l] = null; toPark(l, true); laid[l] = null; rest[l] = null; settling[l] = 0; } boxes.clear(); felt.clear();
      const P = c.P; sites = P ? bodySites(P, { heightM: (c.entry.physiology && c.entry.physiology.heightCm ? c.entry.physiology.heightCm / 100 : 1.72) }) : null; kit.sites = sites; body = [];
      if (P) { P.root.updateMatrixWorld(true); P.root.traverse((o) => { if (!o.isMesh || o.visible === false) return; for (let q = o; q && q !== P.root; q = q.parent) if (/lead_|tracheal|mask|probe|cuff|laryngoscope|syringe|circuit|hair|lash|brow/i.test(q.name)) return; body.push(o); }); }
      if (!hands || !sites || !SITES.every((id) => sites.get(id))) { T = null; kit.things = null; return; }      /* no figure to put them on: the step list keeps its one tap */
      c.own('ecg');
      if (C.mon.ecg) for (const l of ECG_LEADS) { st.at[l] = INFO[l].own; onto(l, INFO[l].own, true); }      /* a case handed over with the monitors on (emergence): each lead where its name says */
      C.hooks.ecg = () => (allOn() ? null : { ok: false, say: `The ECG leads go on by hand: take each of the five from the bar at the table's side and put it on the chest (${count()} of 5 on).` });
      T = {};
      for (const l of ECG_LEADS) { const th = T[l] = hands.add({ id: 'ecg:' + l, group: 'case', kind: 'take', obj: lead[l], pad: 0.028, reach: 1.45, hand: { pos: [0, 0.01, 0], rot: [1.15, 0.25, 0] }, home: { parent: park[l], pos: V(), quat: new THREE.Quaternion(), scale: V(1, 1, 1) },
        label: () => (st.at[l] ? `${l} lead, ${INFO[l].colour}, on the ${SITE_WORD[st.at[l]]} site` : `${l} lead, ${INFO[l].colour}`), verb: () => (st.at[l] ? 'Take it off' : 'Pick up'), holdHint: 'Put it on a ringed place on the chest.', onTake: () => { off(l); return true; }, onBack: () => { st.at[l] = null; } }); th.lead = l; }
      for (const id of SITES) hands.add({ id: 'ecg@' + id, group: 'case', kind: 'place', pad: 0.03, reach: 1.45, at: () => sites.get(id) && sites.get(id).pos, label: () => PLACE_WORD[id], verb: 'Put it here', takes: (h) => !!h && !!h.lead && T[h.lead] === h, when: () => !placed()[id],
        put: (h) => { const l = h.lead; if (placed()[id]) return false; if (!onto(l, id)) return false; st.at[l] = id; if (hands.said === h.holdHint) { hands.said = ''; if (world.toast) world.toast('', 0); }      /* on a phone the hint for what you hold is a notice (js/hands.js take): it is no longer true once the lead is on, and it stayed up for three seconds after the last one */ if (allOn()) { if (!complete()) { st.at[l] = null; toPark(l); return true; } } else c.say(`${isOn(l, id)} (${count()} of 5 on).`); return true; } });
      kit.things = T; },
    end() { if (C && C.hooks && C.hooks.ecg) delete C.hooks.ecg; for (const l of ECG_LEADS) { toPark(l, true); laid[l] = null; rest[l] = null; } boxes.clear(); felt.clear(); ctx = null; C = null; st = null; sites = null; T = null; kit.things = null; body = []; if (inRoom) { const Tb = world.level.stations.or.table; holder.position.set(Tb[0] + BAR[0], 0.9 + BAR[1], Tb[1] + BAR[2]); world.move(root, { at: V(Tb[0], 1.0, Tb[1] - 0.3), room: 'or' }); } },
    /** The patient has been moved or re-posed: the sites are found again and the leads that are on follow them. */
    repose() { if (!ctx || !st || !sites) return; sites.clear(); boxes.clear(); felt.clear(); for (const l of ECG_LEADS) laid[l] = null; for (const l of ECG_LEADS) if (st.at[l] && !(hands.held && T && hands.held === T[l])) onto(l, st.at[l], true); },
    update() { if (!ctx || !st) return; const held = hands && hands.held;
      // the record has the ECG on and not every lead is on (the case was handed over so, or its record was set elsewhere): each missing lead is shown on a free site, its own if that is free
      if (T && C.mon.ecg && !allOn()) { for (const l of ECG_LEADS) { if (st.at[l] || (held && held === T[l])) continue; const used = placed(), id = !used[INFO[l].own] ? INFO[l].own : SITES.find((s) => !used[s]); if (id) { st.at[l] = id; onto(l, id); } } }
      const bm = body.find((o) => o.morphTargetDictionary && o.morphTargetDictionary.breathe != null); breathW = bm ? bm.morphTargetInfluences[bm.morphTargetDictionary.breathe] || 0 : 0; ride();
      root.updateMatrixWorld(true); for (const l of ECG_LEADS) { lead[l].updateWorldMatrix(true, true); runLead(l); } runTrunk(); },
    state() { if (!st) return null; const p = placed(), w = wrong(); return { placed: p, allOn: allOn(), correct: allOn() && !w.length, count: count(), wrong: w.map((l) => ({ lead: l, site: st.at[l] })), active: !!T, trace: !!(C && C.mon.ecg), credited: !!(C && C.done.ecg), drapeMs: +drapeMs.toFixed(1), bare: !!(ctx && ctx.P && ctx.P.isBare), on: Object.fromEntries(SITES.map((id) => [id, sites && sites.get(id) ? sites.get(id).on : null])),
      at: Object.fromEntries(ECG_LEADS.map((l) => [l, lead[l].getWorldPosition(V()).toArray().map((v) => +v.toFixed(3))])), wires: ECG_LEADS.map((l) => !!(wires[l].geometry.attributes.position && wires[l].geometry.attributes.position.count)), trunk: !!(trunk.geometry.attributes.position && trunk.geometry.attributes.position.count) }; },
  };
  return kit;
}
