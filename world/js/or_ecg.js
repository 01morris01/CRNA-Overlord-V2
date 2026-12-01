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
 *  generated body, set by an AI from ordinary bedside descriptions, and have NOT been reviewed by faculty. On a patient in
 *  a gown under a sheet the site is found on the gown or the sheet, so that is where the electrode is drawn: the figure is
 *  not undressed for it. Colours and letters follow the AHA convention used in the United States (RA white, LA black,
 *  RL green, LL red, V brown); that convention as drawn here also waits for faculty review.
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
const BAR = [0.37, 0.07, -0.64];      // the parking bar's top, meters from the table center at the mattress top: beside the patient's left shoulder, just outside the mattress
const MONITOR = [-0.62, 1.29, 0.03];      // machine-local: under the patient monitor, where the oximeter's cable and the cuff's hose also start (js/bedside.js)

export async function mountEcg({ world, hands }) {
  const g = await world.loadModel('models/monitor/ecg_leads.glb');
  const root = new THREE.Group(); root.name = 'ecg_leads'; const holder = g.scene.getObjectByName('holder'), lead = {}, park = {}, yokeIn = {}, wireAt = {}, wires = {};
  for (const l of ECG_LEADS) { lead[l] = g.scene.getObjectByName('lead_' + l); wireAt[l] = g.scene.getObjectByName('wire_' + l); park[l] = g.scene.getObjectByName('park_' + l); yokeIn[l] = g.scene.getObjectByName('yoke_in_' + l); park[l].add(lead[l]); lead[l].position.set(0, 0, 0); lead[l].quaternion.identity(); }
  const yokeTrunk = g.scene.getObjectByName('yoke_trunk'); root.add(holder);
  const wire = (name, r, colour) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: colour, roughness: 0.55 })); m.name = name; m.userData.r = r; m.userData.a = V(9, 9, 9); m.userData.b = V(9, 9, 9); m.userData.mode = ''; m.frustumCulled = false; root.add(m); return m; };
  for (const l of ECG_LEADS) wires[l] = wire('lead_wire_' + l, 0.0013, INFO[l].wire); const trunk = wire('ecg_trunk', 0.003, 0x4a4f55);
  root.traverse((q) => { if (q.isMesh) q.castShadow = false; });

  let ctx = null, C = null, st = null, sites = null, inRoom = false, T = null, body = [], drapeMs = 0; const settling = {};      // a lead on its way to a site: its wire is laid over the chest once it has arrived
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
    if (fast) { P.root.add(lead[l]); lead[l].position.copy(s.local); lead[l].quaternion.copy(q); lead[l].scale.setScalar(1); } else { settling[l] = performance.now() + 320; hands.settle(lead[l], P.root, { pos: s.local.toArray(), quat: q, scale: 1 }, 0.22); } return true; }
  function toPark(l, fast = false) { if (fast) { park[l].add(lead[l]); lead[l].position.set(0, 0, 0); lead[l].quaternion.identity(); lead[l].scale.setScalar(1); } else hands.settle(lead[l], park[l], { pos: [0, 0, 0], rot: [0, 0, 0], scale: 1 }, 0.25); }
  /** The fifth lead is on: the case's own 'ecg' (once the hook lets it through), then what is where, in words. */
  function complete() { const r = C.mon.ecg ? { ok: true } : ctx.act('ecg'); if (r.ok === false) return false; const w = wrong(), where = ECG_LEADS.map((l) => `${l} on ${SITE_WORD[st.at[l]]}`).join(', ');
    if (C.done.ecg) C.done.ecg.note = `Five leads by hand: ${where}${w.length ? ' (not on the site of its own name: ' + w.join(', ') + '; recorded, no effect in the simulation)' : ''}`;
    C.runner.logEvent('Monitoring', `ECG leads on by hand: ${where}`, { room: 'monitor' });
    ctx.say(w.length ? `All five leads on: rhythm showing. Not on the site of its own name: ${w.map((l) => isOn(l, st.at[l])).join('; ')}. Recorded only: the simulation does not model where a lead is, so the trace is unchanged.` : 'All five leads on, each on the site of its own name: rhythm showing.'); return true; }
  function off(l) { const s = st.at[l]; if (!s) return; st.at[l] = null; const had = !!C.mon.ecg; if (had) { C.mon.ecg = false; C.runner.logEvent('Monitoring', `${l} ECG lead taken off: no ECG trace`, { room: 'monitor' }); } ctx.say(had ? `${l} lead off the ${SITE_WORD[s]} site: no ECG trace until all five leads are on.` : `${l} lead off the ${SITE_WORD[s]} site (${count()} of 5 on).`); }

  // ---- wires
  /** The highest drawn surface of the patient under a point (room frame), or null. Used to lay a wire over the chest and not through it. */
  function topAt(x, z) { if (!body.length) return null; ray.set(ta.set(x, 2.2, z), DOWN); ray.far = 2; const h = ray.intersectObjects(body, false)[0]; return h ? h.point.y : null; }
  function run(mesh, a, b, mode, pts) { const u = mesh.userData; if (u.mode === mode && u.a.distanceToSquared(a) < 1e-7 && u.b.distanceToSquared(b) < 1e-7) return false; u.mode = mode; u.a.copy(a); u.b.copy(b); const p = pts(); mesh.geometry.dispose(); mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p, false, 'catmullrom', 0.4), Math.max(16, p.length * 6), u.r, 6); return true; }
  function runLead(l) { const a = wireAt[l].getWorldPosition(V()), b = yokeIn[l].getWorldPosition(V()), on = !!(st && st.at[l]) && lead[l].parent === (ctx.P && ctx.P.root) && !(settling[l] > performance.now()), dir = V(0, 0, 1).applyQuaternion(wireAt[l].getWorldQuaternion(tq)).normalize();
    run(wires[l], a, b, on ? 'on' : 'free', () => { const p = [a, a.clone().addScaledVector(dir, 0.02)];
      if (on) { const t0 = performance.now(), a2 = a.clone().addScaledVector(dir, 0.035), b2 = b.clone().add(V(0.03, 0.05, 0)), n = Math.max(3, Math.min(14, Math.round(a2.distanceTo(b2) / 0.03)));      /* laid over whatever of the patient is between the electrode and the yoke: 14 mm above the drawn surface, looked up every 3 cm */
        for (let i = 0; i <= n; i++) { const q = a2.clone().lerp(b2, i / n), top = topAt(q.x, q.z); if (top != null) q.y = Math.max(q.y, top + 0.014); p.push(q); } drapeMs = performance.now() - t0; }
      else { const d = a.distanceTo(b), mid = a.clone().lerp(b, 0.5); mid.y = Math.min(a.y, b.y) - 0.05 - 0.12 * Math.min(1, d); mid.x = Math.max(mid.x, b.x) + 0.02; p.push(a.clone().addScaledVector(dir, 0.05).add(V(0, -0.02, 0)), mid, b.clone().add(V(0.035, 0.03, 0))); }      /* waiting or in your hand: a loop hanging outside the bar */
      p.push(b.clone().add(V(0, 0.022, 0)), b); return p; }); }
  function runTrunk() { const m = ctx.machine, a = yokeTrunk.getWorldPosition(V()); let b; if (m) { m.updateMatrixWorld(true); b = m.localToWorld(V(...MONITOR)); } else b = V(a.x + 0.05, 0.02, a.z - 0.6);
    run(trunk, a, b, 'trunk', () => { const mid = a.clone().lerp(b, 0.5); mid.y = Math.max(0.12, Math.min(a.y, b.y) - 0.45); return [a, a.clone().add(V(0, -0.05, 0)), a.clone().lerp(mid, 0.5).add(V(0.02, -0.12, 0)), mid, b.clone().lerp(mid, 0.3).add(V(0, -0.05, 0)), b.clone().add(V(0, -0.06, 0.02)), b]; }); }

  const kit = { name: 'orEcg', leads: ECG_LEADS, sitesOf: SITES,
    begin(c) { ctx = c; C = c.C; ensure(); stand(c.room); st = C.ecgKit ||= { at: {} }; for (const l of ECG_LEADS) { st.at[l] = null; toPark(l, true); }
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
        put: (h) => { const l = h.lead; if (placed()[id]) return false; if (!onto(l, id)) return false; st.at[l] = id; if (allOn()) { if (!complete()) { st.at[l] = null; toPark(l); return true; } } else c.say(`${isOn(l, id)} (${count()} of 5 on).`); return true; } });
      kit.things = T; },
    end() { if (C && C.hooks && C.hooks.ecg) delete C.hooks.ecg; for (const l of ECG_LEADS) toPark(l, true); ctx = null; C = null; st = null; sites = null; T = null; kit.things = null; body = []; if (inRoom) { const Tb = world.level.stations.or.table; holder.position.set(Tb[0] + BAR[0], 0.9 + BAR[1], Tb[1] + BAR[2]); world.move(root, { at: V(Tb[0], 1.0, Tb[1] - 0.3), room: 'or' }); } },
    /** The patient has been moved or re-posed: the sites are found again and the leads that are on follow them. */
    repose() { if (!ctx || !st || !sites) return; sites.clear(); for (const l of ECG_LEADS) if (st.at[l] && !(hands.held && T && hands.held === T[l])) onto(l, st.at[l], true); },
    update() { if (!ctx || !st) return; const held = hands && hands.held;
      // the record has the ECG on and not every lead is on (the case was handed over so, or its record was set elsewhere): each missing lead is shown on a free site, its own if that is free
      if (T && C.mon.ecg && !allOn()) { for (const l of ECG_LEADS) { if (st.at[l] || (held && held === T[l])) continue; const used = placed(), id = !used[INFO[l].own] ? INFO[l].own : SITES.find((s) => !used[s]); if (id) { st.at[l] = id; onto(l, id); } } }
      root.updateMatrixWorld(true); for (const l of ECG_LEADS) { lead[l].updateWorldMatrix(true, true); runLead(l); } runTrunk(); },
    state() { if (!st) return null; const p = placed(), w = wrong(); return { placed: p, allOn: allOn(), correct: allOn() && !w.length, count: count(), wrong: w.map((l) => ({ lead: l, site: st.at[l] })), active: !!T, trace: !!(C && C.mon.ecg), credited: !!(C && C.done.ecg), drapeMs: +drapeMs.toFixed(1),
      at: Object.fromEntries(ECG_LEADS.map((l) => [l, lead[l].getWorldPosition(V()).toArray().map((v) => +v.toFixed(3))])), wires: ECG_LEADS.map((l) => !!(wires[l].geometry.attributes.position && wires[l].geometry.attributes.position.count)), trunk: !!(trunk.geometry.attributes.position && trunk.geometry.attributes.position.count) }; },
  };
  return kit;
}
