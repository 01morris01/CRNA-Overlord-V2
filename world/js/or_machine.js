/** The anesthesia machine by hand: its flow knobs, vaporizer dials, APL valve, bag/vent selector and O2 flush, the bag and
 *  mask, and the pre-use checkout.
 *
 *  Until 28 Nov 2026 the machine's knobs in the room only turned to show the engine's settings (js/clinical.js): nothing on the
 *  machine could be touched, and the only controls were typed numbers in the case panel's Machine tab, below the fold of a
 *  50 px scroll area on a landscape phone, with no nitrous oxide, no flush, no valve and no bag. This kit makes the machine
 *  work. Every control here, on the 3D machine or in the phone-sized sheet (js/or_kit_ui.js), calls the SAME case functions the
 *  typed form calls (js/cases.js: C.vent, C.volatile, C.setApl, C.squeeze), so the engine, the ventilator display and the
 *  record follow whichever was used. No physiology is changed or added here.
 *
 *  The flowmeter bank, the O2 and air knobs, the sevoflurane dial, the APL valve, the bag/vent selector and the flush button
 *  are the project's own models already in the repo (assets/models/machine/controls.glb, built to fit the workstation by
 *  tools/props/airway/build_machine.py; see assets/models/machine/SOURCES.md). The nitrous oxide knob and the isoflurane dial
 *  are the workstation model's own (DGLENN43, CC BY 4.0). Where the controls model replaces part of the workstation, those
 *  triangles of the workstation are left out (the boxes are in controls.json "replaces").
 *
 *  What is an engineering assumption here (each also said in data/world/or-kit.json): the knob steps; the flush as 35 L/min of
 *  oxygen added while held with the vaporizer's output diluted in proportion; a held Squeeze as 600 mL per second; the
 *  pressure-and-leak test passing whenever the selector is on BAG and the valve is closed to 30 cmH2O or more.
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), D2R = Math.PI / 180;
const FLOW_STEPS = [0, 0.2, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10];      // what one click or one drag step of a flow knob moves between (L/min); the flowmeter's scale tops at 10
const DIAL_STEPS = { Sevoflurane: [0, 0.2, 0.4, 0.6, 0.8, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8], Isoflurane: [0, 0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.5, 2, 2.5, 3, 4, 5], Desflurane: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18] };
const VENT_STEPS = { tv: ['setTidalVolume', 50, 50, 1500, 'ventSetTV'], rr: ['setRespiratoryRate', 1, 4, 40, 'ventSetRR'], peep: ['setPeep', 1, 0, 20, 'ventSetPeep'], pi: ['setPressureAbovePeep', 1, 5, 40, 'ventSetPressure'] };      // [engine setting, step, lowest, highest, snapshot field]: the numbers of the flat sheet's STEP table (js/or_kit_ui.js), used by the 3D ventilator panel (js/xr_vent_panel.js)
const APL_STEPS = [1, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70];      // 1 = SP (fully open)
const GAS = { o2: ['o2FlowLPerMin', 'o2Flow', 'Oxygen'], air: ['airFlowLPerMin', 'airFlow', 'Air'], n2o: ['n2oFlowLPerMin', 'n2oFlow', 'Nitrous oxide'] };
const near = (list, v) => { let k = 0; for (let i = 0; i < list.length; i++) if (Math.abs(list[i] - v) < Math.abs(list[k] - v)) k = i; return k; };
const stepIn = (list, v, dir) => { const k = near(list, v), cur = list[k]; let n = k + Math.sign(dir); if (dir > 0 && v < cur - 1e-6) n = k; if (dir < 0 && v > cur + 1e-6) n = k; return list[Math.max(0, Math.min(list.length - 1, n))]; };
const lerpTable = (tab, x) => { const ks = Object.keys(tab).map(Number).sort((a, b) => a - b); if (x <= ks[0]) return tab[ks[0]]; for (let i = 1; i < ks.length; i++) if (x <= ks[i]) { const a = ks[i - 1], b = ks[i]; return tab[a] + (tab[b] - tab[a]) * (x - a) / (b - a); } return tab[ks.at(-1)]; };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export async function mountMachineKit({ world, hands, periop = null }) {
  const A = (p) => new URL('../../' + p, import.meta.url).href;
  const [gCtl, spec, DATA, gBel, bspec] = await Promise.all([world.loadModel('models/machine/controls.glb').catch(() => null), fetch(A('assets/models/machine/controls.json')).then((r) => r.json()).catch(() => null), fetch(A('data/world/or-kit.json')).then((r) => r.json()).catch(() => null),
    world.loadModel('models/machine/bellows.glb').catch(() => null), fetch(A('assets/models/machine/bellows.json')).then((r) => r.json()).catch(() => null)]);
  let VP = null; try { const { mountVentPanel } = await import('./xr_vent_panel.js'); VP = { make: mountVentPanel }; } catch (e) { console.warn('the ventilator panel for XR could not be loaded', e); }
  const SP = spec ? spec.controls : {}, BAG = (DATA && DATA.bag) || { squeezeMlPerSecond: 600, flushLPerMin: 35 };
  const fitted = new WeakMap();      // machine -> { ov, parts }
  let vent = null, ctx = null, C = null, mach = null, ov = null, parts = {}, own = {}, flush = null, squeezing = null, listeners = [], bel = null, belNow = { excursion: 1, mode: 'bag', phase: 0, vt: 0, source: 'rest' };
  const rec = () => (C.orKit ||= { checkout: {}, picks: [], flushes: [], squeezes: 0, delivered: 0, maskOnAt: null, maskOffAt: null, preoxFromFlowmeters: null });
  const snap = () => C.runner.snapshot(), T = () => C.runner.simTime;
  const changed = () => { for (const f of listeners) { try { f(); } catch (e) { /* a listener's own trouble */ } } if (ctx) ctx.dirty(false); };

  // ------------------------------------------------------------------ the controls model on the workstation
  /** Leave out the workstation's own triangles that lie wholly inside a box (machine-local), on a copy of the geometry. */
  function cut(mesh, boxes) { if (!mesh || !mesh.geometry || !boxes.length) return; const g = mesh.geometry.clone(), pos = g.attributes.position, idx = g.index ? g.index.array : null, n = idx ? idx.length : pos.count, keep = [], p = V();
    const inside = (i) => { p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix); return boxes.some((b) => p.x >= b[0][0] && p.y >= b[0][1] && p.z >= b[0][2] && p.x <= b[1][0] && p.y <= b[1][1] && p.z <= b[1][2]); };
    for (let t = 0; t < n; t += 3) { const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2; if (!(inside(a) && inside(b) && inside(c))) keep.push(a, b, c); }
    g.setIndex(keep); mesh.geometry = g; }
  function fit(m) { if (fitted.has(m)) return fitted.get(m); const f = { ov: null, parts: {}, own: {} }; fitted.set(m, f);
    m.children.forEach((k) => { const n = k.material && k.material.name; if (n === 'knob_nitrous') f.own.n2o = k; if (n === 'dial_isoflurane') f.own.iso = k; if (n === 'anesthesia_machine_body') f.own.body = k; if (n === 'anesthesia_machine_metal') f.own.metal = k; if (n === 'anesthesia_machine_buttons_knobs') f.own.buttons = k; });
    // the ventilator's bellows (assets/models/machine/bellows.glb, the project's own model, built 13 Nov to replace the workstation's opaque canister; never loaded until 1 Dec)
    if (gBel && bspec) { const b = gBel.scene.clone(true), t = bspec.machine_local_transform; b.name = 'machine_bellows'; b.position.fromArray(t.translation); b.quaternion.fromArray(t.rotation_xyzw); m.add(b);
      b.traverse((q) => { if (q.isMesh) { q.castShadow = false; q.material = Array.isArray(q.material) ? q.material.map((x) => x.clone()) : q.material.clone(); if (q.morphTargetDictionary && q.morphTargetDictionary[bspec.morph] != null) { f.bel = q; f.belIdx = q.morphTargetDictionary[bspec.morph]; } } });
      const byMat = (name) => m.children.find((k) => k.material && k.material.name === name);
      for (const [key, box] of Object.entries(bspec.hide_boxes_machine_local || {})) { const mesh = /machine_body/.test(key) ? byMat('anesthesia_machine_body') : /bag_and_tube_pump/.test(key) ? byMat('anesthesia_machine_bag_and_tube_pump') : null; if (mesh) cut(mesh, [box]); }
      f.bellows = b; }
    if (!gCtl || !spec) return f;
    const o = gCtl.scene.clone(true); o.name = 'machine_controls'; o.traverse((q) => { if (q.isMesh) { q.castShadow = false; q.material = q.material.clone(); } }); m.add(o); f.ov = o;
    o.traverse((q) => { if (q.name && SP[q.name] && !f.parts[q.name]) f.parts[q.name] = q; });
    for (const k of Object.values(f.parts)) k.userData.rest = { pos: k.position.clone(), quat: k.quaternion.clone() };
    // the workstation's own knobs and dial that the model replaces, and the triangles under the new flowmeters, valve, selector and flush button
    m.children.forEach((k) => { const n = k.material && k.material.name; if (n === 'knob_oxygen' || n === 'knob_air' || n === 'dial_sevoflurane') k.visible = false; });
    const R = spec.replaces || {}, boxesFor = (re) => Object.values(R).filter((r) => r.box && (r.meshes || []).some((s) => re.test(s))).map((r) => r.box);
    cut(f.own.body, boxesFor(/_3 \(body\)/)); cut(f.own.metal, boxesFor(/_4 \(metal\)/)); cut(f.own.buttons, boxesFor(/_1 \(buttons/));
    o.traverse((q) => { if (q.isMesh) q.material.envMapIntensity = 0.75; });
    return f; }

  // ------------------------------------------------------------------ what the controls do (one place for the 3D machine and the sheet)
  const api = {
    get C() { return C; }, data: DATA, steps: { FLOW_STEPS, DIAL_STEPS, APL_STEPS, VENT: VENT_STEPS },
    on(fn) { listeners.push(fn); return () => listeners.splice(listeners.indexOf(fn), 1); },
    flow(gas) { return +snap()[GAS[gas][1]] || 0; },
    setFlow(gas, v) { if (!C) return null; if (flush && gas === 'o2') return { ok: false, say: 'Let go of the flush first.' }; const r = C.vent({ [GAS[gas][0]]: Math.max(0, Math.min(10, +v)) }); changed(); return { ok: r.ok, say: `${GAS[gas][2]} ${(+api.flow(gas)).toFixed(1)} L/min.` }; },
    stepFlow(gas, dir) { return api.setFlow(gas, stepIn(FLOW_STEPS, api.flow(gas), dir)); },
    agent() { const s = snap(); return { agent: s.vaporizerAgent || 'Sevoflurane', dial: +s.vaporizer || 0 }; },
    setDial(agent, v) { if (!C) return null; const a = api.agent(); if (agent !== a.agent && a.dial > 0) { const r = { ok: false, say: `${a.agent} is on at ${a.dial}%. Turn it off first: the interlock lets only one vaporizer be on.` }; ctx.say(r.say, false); changed(); return r; }
      const r = C.volatile(agent, v); changed(); return r; },
    stepDial(agent, dir) { const a = api.agent(), cur = agent === a.agent ? a.dial : 0; return api.setDial(agent, stepIn(DIAL_STEPS[agent], cur, dir)); },
    apl() { return C ? C.apl : 30; },
    setApl(v) { if (!C) return null; const r = C.setApl(v); C.runner.logEvent('Machine', `APL valve ${v <= 1 ? 'fully open (SP)' : Math.round(C.apl) + ' cmH2O'}`, { room: 'machine' }); (C.machineLog ||= []).push({ t: T(), set: { apl: C.apl } }); changed(); return r; },
    stepApl(dir) { return api.setApl(stepIn(APL_STEPS, api.apl(), dir)); },
    mode() { return +snap().ventMode || 0; },
    setMode(m) { if (!C) return null; const r = C.vent({ mode: m }); changed(); return r; },
    toggleBagVent() { return api.setMode(api.mode() === 0 ? 1 : 0); },
    setVent(patch) { if (!C) return null; const r = C.vent(patch); changed(); return r; },
    /** One step of a ventilator setting up or down: the same arithmetic as the flat sheet's minus and plus (js/or_kit_ui.js). */
    stepVent(k, dir) { const t = VENT_STEPS[k]; if (!C || !t) return null; const [key, by, lo, hi, field] = t, cur = +snap()[field] || 0; return api.setVent({ [key]: Math.min(hi, Math.max(lo, Math.round((cur + dir * by) / by) * by)) }); },
    // ---- O2 flush: held. Real: 35-75 L/min of O2 to the common gas outlet, bypassing the vaporizers. Here: BAG.flushLPerMin added to the
    // simulator's fresh gas while held, and the vaporizer's dial scaled so its output is diluted by that gas. Both are put back on release.
    flushStart() { if (!C || flush) return; const s = snap(), fgf = (+s.o2Flow || 0) + (+s.airFlow || 0) + (+s.n2oFlow || 0), add = BAG.flushLPerMin || 35;
      flush = { t0: T(), w0: performance.now(), o2: +s.o2Flow || 0, dial: +s.vaporizer || 0 }; C.flushing = true; C.runner.setMachine({ o2FlowLPerMin: flush.o2 + add }); C.runner.v.vaporizerDial = fgf > 0 ? flush.dial * fgf / (fgf + add) : 0; changed(); },
    flushEnd() { if (!C || !flush) return; const f = flush; flush = null; C.flushing = false; C.runner.setMachine({ o2FlowLPerMin: f.o2 }); C.runner.v.vaporizerDial = f.dial; const secs = Math.max(0.1, (performance.now() - f.w0) / 1000);
      rec().flushes.push({ t: f.t0, s: +secs.toFixed(1) }); C.runner.logEvent('Machine', `O2 flush held ${secs.toFixed(1)} s`, { room: 'machine' }); ctx.say(`O₂ flush: ${secs.toFixed(1)} s.`); changed(); },
    get flushing() { return !!flush; },
    // ---- the bag and the mask through the circuit
    maskOn() { if (!C) return null; const s = snap(); if (s.airwayDevice === 'intubated') return ctx.say('The tube is in: the circuit is on the tube, not a mask.', false); if (s.intubationInProgress) return ctx.say('The blade is in.', false);
      if (s.airwayDevice === 'extubated') { try { C.runner.setAirwayDevice('mask'); } catch (e) { /* the engine keeps its own guard */ } }
      C.maskOn = true; C.maskLifted = false; rec().maskOnAt ??= T(); C.runner.logEvent('Airway', 'Face mask on, held with a seal, on the circuit', { room: 'machine' }); changed(); return ctx.say('Mask on the face, on the circuit, seal held. What it gives is what the flowmeters give.'); },
    maskOff() { if (!C) return null; C.maskOn = false; C.maskLifted = true;      /* taken off by hand stays off, also when the case's step "Mask on, 100% oxygen" had put it on (done.preox): see masked */ rec().maskOffAt = T(); C.runner.logEvent('Airway', 'Face mask off', { room: 'machine' }); changed(); return ctx.say('Mask off the face.'); },
    get masked() { return !!(C && (C.maskOn || (C.done.preox && !C.maskLifted && snap().airwayDevice === 'mask'))); },
    squeezeStart() { if (!C) return null; const s = snap(); if (s.ventMode !== 0) { squeezing = null; const r = ctx.say('The selector is on VENT: switch it to BAG to squeeze the bag.', false); changed(); return r; } squeezing = { w0: performance.now() }; return { ok: true }; },
    squeezeEnd() { if (!C || !squeezing) return null; const secs = (performance.now() - squeezing.w0) / 1000; squeezing = null; const ml = Math.min(1600, Math.max(0, secs * (BAG.squeezeMlPerSecond || 600)));
      const r = C.squeeze(ml); if (r.ok) { const k = rec(); k.squeezes++; k.delivered += r.delivered || 0; if (r.say) ctx.say(r.say, true); } else ctx.say(r.say, false); changed(); return { ...r, ml }; },
    get squeezing() { return !!squeezing; },
    lastBreath() { return C && C.hand ? C.hand.last : null; },
    episode() { return C && C.hand ? C.hand.episode : null; },
    // ---- the checkout (data/world/or-kit.json; 2008 ASA Recommendations for Pre-Anesthesia Checkout Procedures)
    items() { return (DATA && DATA.checkout && DATA.checkout.items) || []; },
    checked(id) { return C ? rec().checkout[id] || null : null; },
    inductionAt() { if (!C) return null; const g = C.given.length ? Math.min(...C.given.map((q) => q.t)) : null, a = C.agentOnAt ?? null; return g == null ? a : a == null ? g : Math.min(g, a); },
    check(id) { if (!C) return null; const it = api.items().find((q) => q.id === id); if (!it) return null; const s = snap(), k = rec(); let shows = it.shows, ok = true;
      if (id === 'c4') shows += ` On the patient now: ${['spo2', 'nibp', 'ecg'].filter((q) => C.mon[q]).map((q) => ({ spo2: 'pulse oximeter', nibp: 'blood pressure cuff', ecg: 'ECG' })[q]).join(', ') || 'nothing yet'}.`;
      if (id === 'c11') { const a = C.runner.v.absorbentRemaining; shows = `CO₂ absorbent: ${Number.isFinite(a) ? Math.round(a * 100) + '% left in the simulator' : 'not reported by the simulator'}.`; }
      if (id === 'c12') { const need = it.needs || {}; if (need.selectorBag && s.ventMode !== 0) { ok = false; shows = 'Cannot build pressure: the selector is on VENT. Switch it to BAG, close the APL valve to 30 cmH2O or more, then test.'; } else if (need.aplAtLeast && C.apl < need.aplAtLeast) { ok = false; shows = `Cannot build pressure: the APL valve is at ${C.apl <= 1 ? 'SP (open)' : Math.round(C.apl) + ' cmH2O'}. Close it to ${need.aplAtLeast} cmH2O or more, then test.`; } else shows = `Y-piece occluded, circuit filled to ${need.aplAtLeast || 30} cmH2O: it holds, no leak. Open the APL valve again before you bag the patient.`; }
      if (id === 'c14') { const need = (it.needs && it.needs.allBefore) || 13, missing = api.items().filter((q) => q.n <= need && !k.checkout[q.id]).map((q) => q.n); if (missing.length) { ok = false; shows = `Not yet: item${missing.length > 1 ? 's' : ''} ${missing.join(', ')} still to do.`; } }
      if (id === 'c15') shows = `Ventilator: ${['Bag / spontaneous', 'Volume control', 'Pressure control', 'Pressure support'][s.ventMode] || 'mode ' + s.ventMode}, Vt ${Math.round(s.ventSetTV)} mL, rate ${Math.round(s.ventSetRR)}, PEEP ${Math.round(s.ventSetPeep)}, Pinsp ${Math.round(s.ventSetPressure)}. Gas: O₂ ${(+s.o2Flow).toFixed(1)}, air ${(+s.airFlow).toFixed(1)}, N₂O ${(+s.n2oFlow).toFixed(1)} L/min. ${s.vaporizer > 0 ? s.vaporizerAgent + ' ' + s.vaporizer + '%' : 'Vaporizers off'}. APL ${C.apl <= 1 ? 'SP' : Math.round(C.apl) + ' cmH2O'}.`;
      if (!ok) { ctx.say(`Checkout ${it.n}: ${shows}`, false); changed(); return { ok, shows }; }
      if (!k.checkout[id]) { k.checkout[id] = { t: T(), n: it.n }; C.runner.logEvent('Machine checkout', `${it.n}. ${it.text}`, { room: 'machine_checkout', item: it.n }); }
      ctx.say(`Checkout ${it.n}: ${shows}`);
      if (api.items().every((q) => k.checkout[q.id]) && !C.done.machine) { C.act('machine'); ctx.dirty(); }      // the case's own "Machine check confirmed" step, recorded as the step list's button records it
      changed(); return { ok, shows }; },
    checkoutSummary() { if (!C) return null; const k = rec(), at = api.inductionAt(), items = api.items(), done = items.filter((q) => k.checkout[q.id]), before = done.filter((q) => at == null || k.checkout[q.id].t <= at);
      return { done: done.length, of: items.length, beforeInduction: before.length, inductionAt: at, items: items.map((q) => ({ n: q.n, done: k.checkout[q.id] ? Math.round(k.checkout[q.id].t) : null, before: !!k.checkout[q.id] && (at == null || k.checkout[q.id].t <= at) })) }; },
    pick(cart, item, extra = '') { if (!C) return null; const k = rec(); k.picks.push({ t: T(), cart, id: item.id, name: item.name }); C.runner.logEvent(cart === 'airway' ? 'Airway cart' : cart === 'emergency' ? 'Emergency cart' : 'Cart', `${item.name}${extra ? ' · ' + extra : ''}`, { room: 'cart', cart, item: item.id }); changed(); return k.picks.at(-1); },
    picked(cart, id) { return C ? rec().picks.some((q) => q.cart === cart && q.id === id) : false; },
  };

  // ------------------------------------------------------------------ the knobs as things your hands turn
  function things() { const m = mach, P = parts, f = fitted.get(m); if (!m) return;
    const turn = (id, obj, label, get, set, extra = {}) => obj && hands.add({ id, group: 'case', kind: 'turn', obj, pad: 0.034, reach: 1.5, px: 16, label, get, set, verb: 'Drag to turn', ...extra });
    turn('mach:o2', P.knob_o2, 'Oxygen flow control', () => `${api.flow('o2').toFixed(1)} L/min`, (n) => api.stepFlow('o2', n));
    turn('mach:air', P.knob_air, 'Air flow control', () => `${api.flow('air').toFixed(1)} L/min`, (n) => api.stepFlow('air', n));
    turn('mach:n2o', f.own.n2o, 'Nitrous oxide flow control', () => `${api.flow('n2o').toFixed(1)} L/min`, (n) => api.stepFlow('n2o', n));
    turn('mach:sevo', P.sevo_dial, 'Sevoflurane vaporizer', () => { const a = api.agent(); return a.agent === 'Sevoflurane' && a.dial > 0 ? `${a.dial}%` : 'off'; }, (n) => api.stepDial('Sevoflurane', n), { pad: 0.04 });
    turn('mach:iso', f.own.iso, 'Isoflurane vaporizer', () => { const a = api.agent(); return a.agent === 'Isoflurane' && a.dial > 0 ? `${a.dial}%` : 'off'; }, (n) => api.stepDial('Isoflurane', n), { pad: 0.04 });
    turn('mach:apl', P.apl_knob, 'APL valve', () => (api.apl() <= 1 ? 'SP, fully open' : `${Math.round(api.apl())} cmH2O`), (n) => api.stepApl(n), { pad: 0.03 });
    if (P.bag_vent_switch) hands.add({ id: 'mach:bagvent', group: 'case', kind: 'press', obj: P.bag_vent_switch, pad: 0.03, reach: 1.5, label: 'Bag / vent selector', get: () => (api.mode() === 0 ? 'BAG' : 'VENT'), verb: () => (api.mode() === 0 ? 'Switch to VENT' : 'Switch to BAG'), use: () => { api.toggleBagVent(); } });
    if (P.o2_flush) hands.add({ id: 'mach:flush', group: 'case', kind: 'hold', obj: P.o2_flush, pad: 0.026, reach: 1.5, label: 'O₂ flush', verb: 'Press and hold', get: () => (flush ? 'flushing' : null), start: () => api.flushStart(), end: () => api.flushEnd() });
    if (f.own.body && api.openSheet) hands.add({ id: 'mach:open', group: 'case', kind: 'press', obj: f.own.body, reach: 1.6, whileHolding: false, label: 'Anesthesia machine', verb: 'Open its controls', when: () => !world.xrOn, use: () => { api.openSheet('machine'); } }); }      /* in an XR session the controls are on the machine itself (js/xr_vent_panel.js); the flat sheet cannot be seen there */

  // ------------------------------------------------------------------ the controls show the engine
  const AX = { z: V(0, 0, 1), y: V(0, 1, 0), x: V(1, 0, 0) }, q1 = new THREE.Quaternion();
  const rot = (k, axis, deg) => { if (!k) return; k.userData.deg = deg; k.quaternion.copy(k.userData.rest.quat).multiply(q1.setFromAxisAngle(axis, deg * D2R)); };
  function show() { if (!C || !ov) return; const s = snap(), P = parts;
    for (const gas of ['o2', 'air']) { const fl = Math.min(10, +s[GAS[gas][1]] || 0); rot(P['knob_' + gas], AX.z, 1260 * Math.pow(fl / 10, 1 / 1.6)); }
    for (const gas of ['o2', 'air', 'n2o']) { const fl = Math.max(0, +s[GAS[gas][1]] || 0), fine = P[`bobbin_${gas}_fine`], coarse = P[`bobbin_${gas}_coarse`];
      if (fine) fine.position.y = 1.205 + 0.21 * Math.pow(Math.min(1, fl / 1), 0.85); if (coarse) coarse.position.y = 1.205 + 0.21 * Math.pow(Math.min(1, fl / 10), 0.8); }
    const sevoOn = s.vaporizerAgent === 'Sevoflurane' ? (flush ? flush.dial : +s.vaporizer || 0) : 0; if (P.sevo_dial && SP.sevo_dial) rot(P.sevo_dial, AX.z, lerpTable(SP.sevo_dial.angle_deg_for_percent, sevoOn));      /* during a flush the dial stays where the hand left it */
    if (P.apl_knob && SP.apl_knob) { const t = { ...SP.apl_knob.angle_deg_for_cmH2O }; t[1] = t.SP; delete t.SP; rot(P.apl_knob, AX.y, lerpTable(t, C.apl)); }
    if (P.bag_vent_switch && SP.bag_vent_switch) rot(P.bag_vent_switch, AX.x, s.ventMode === 0 ? SP.bag_vent_switch.positions_deg.BAG : SP.bag_vent_switch.positions_deg.VENT);
    if (P.o2_flush) P.o2_flush.position.z = P.o2_flush.userData.rest.pos.z - (flush ? 0.006 : 0); }

  /** Where the bellows is in this moment. Ascending bellows: full (top) at the end of expiration, falling by the tidal volume during inspiration
   *  (bellows.json: excursion 1 = full, contained mL = 1500 x excursion). On VENT it follows the engine's own breath: its breath phase when the
   *  patient is being ventilated, the ventilator's set rate otherwise; inspiration is 1/(1 + I:E) of each breath (as js ventilatorSystem.js);
   *  the volume is the measured tidal volume when the tube is on the circuit, the set one otherwise. On BAG the ventilator is off and the bellows
   *  rests full. Display only: nothing here changes the simulation. Engineering assumption: the shape of the fall (smooth) and of the rise
   *  (passive, fast then slow); that it rests full on BAG; that with nothing connected it still moves by the set volume. */
  function bellowsNow(s) { const v = C.runner.v || {}, p = C.runner.p || {}, onVent = s.ventMode !== 0 && s.ventMode != null;
    if (!onVent) return { excursion: 1, mode: 'bag', phase: 0, vt: 0, source: 'rest' };
    const connected = s.airwayDevice === 'intubated' && !!C.done.circuit, engine = !!p.isMechanicallyVentilated && typeof p._breathPhase === 'number';
    const rr = Math.max(1, +v.setRespiratoryRate || 12), phase = engine ? p._breathPhase : ((T() * rr / 60) % 1 + 1) % 1, ti = 1 / (1 + Math.max(0.2, +v.setIERatio || 2));
    const vt = Math.max(0, Math.min(1500, connected ? (+v.measuredTidalVolume || +v.setTidalVolume || 0) : (+v.setTidalVolume || 0))), drop = vt / 1500;
    let out; if (phase < ti) { const x = phase / ti; out = drop * x * x * (3 - 2 * x); } else { const x = (phase - ti) / (1 - ti); out = drop * Math.exp(-4.5 * x) * (1 - x) + 0; }
    return { excursion: +(1 - out).toFixed(4), mode: 'vent', phase: +phase.toFixed(3), vt: Math.round(vt), source: engine ? 'engine breath phase' : 'set rate', inspiring: phase < ti }; }

  const kit = { name: 'orMachine', api,
    begin(c) { ctx = c; if (VP && !vent) vent = VP.make({ world, hands, machine: api, periop }); try { vent && vent.begin(c); } catch (e) { console.warn('xr vent panel', e); } C = c.C; mach = c.machine; if (!C || !mach) return; const f = fit(mach); ov = f.ov; parts = f.parts; own = f.own; bel = f.bel ? { mesh: f.bel, i: f.belIdx } : null; rec(); things(); show(); changed(); },
    end() { try { vent && vent.end(); } catch (e) { console.warn('xr vent panel', e); } if (flush) api.flushEnd(); squeezing = null; for (const id of ['mach:o2', 'mach:air', 'mach:n2o', 'mach:sevo', 'mach:iso', 'mach:apl', 'mach:bagvent', 'mach:flush', 'mach:open']) hands.remove(id); if (ov) for (const k of Object.values(parts)) if (k.userData.rest) { k.position.copy(k.userData.rest.pos); k.quaternion.copy(k.userData.rest.quat); } ctx = null; C = null; mach = null; ov = null; },
    update() { if (!C || !ctx) return; show(); try { vent && vent.update(); } catch (e) { console.warn('xr vent panel', e); } const s = snap(), d = C.done, P = periop && periop.props;
      if (bel) { belNow = bellowsNow(s); bel.mesh.morphTargetInfluences[bel.i] = belNow.excursion; }
      // the mask through the circuit: the case's step "Mask on, 100% oxygen" (its own words) is recorded when the flowmeters give 100% oxygen
      if (C.maskOn && !d.preox && s.airwayDevice === 'mask' && !s.intubationInProgress && s.fio2 >= 0.995 && +s.o2Flow >= (BAG.preoxO2LPerMin || 10) - 1e-6) {      /* the simulator calls any oxygen-only flow 100%, even 0.2 L/min: the app's own pre-oxygenation flow is asked for too (or-kit.json bag.preoxNote) */ const k = rec(), at = T(); d.preox = { t: at, note: `mask on through the circuit, 100% oxygen at ${(+s.o2Flow).toFixed(1)} L/min from the flowmeters`, value: null, spo2: C.mon.spo2 ? Math.round(s.spo2) : null }; C.preoxAt ??= at; k.preoxFromFlowmeters = at; ctx.say(`Mask on, 100% oxygen: ${(+s.o2Flow).toFixed(1)} L/min from the flowmeters.`); ctx.dirty(); }
      if (s.airwayDevice !== 'mask' && C.maskOn) C.maskOn = false;
      if (P && P.maskG && C.maskOn && s.airwayDevice === 'mask' && !s.intubationInProgress) P.maskG.visible = true; },
    /** What went into the attempt record. */
    record() { if (!C || !C.orKit) return null; const k = C.orKit, sum = api.checkoutSummary(); return { checkout: { done: sum.done, of: sum.of, beforeInduction: sum.beforeInduction, items: sum.items.filter((q) => q.done != null).map((q) => q.n), scoring: 'proposed, unreviewed' }, picks: k.picks.map((q) => ({ t: Math.round(q.t), cart: q.cart, id: q.id })), flushes: k.flushes.length, squeezes: k.squeezes, maskOnAt: k.maskOnAt == null ? null : Math.round(k.maskOnAt), preoxFromFlowmeters: k.preoxFromFlowmeters != null }; },
    debriefHTML() { if (!C || !C.orKit) return ''; const k = C.orKit, sum = api.checkoutSummary(), esc = (x) => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;'), src = DATA && DATA.checkout ? DATA.checkout.source : null;
      const rows = api.items().map((q) => { const c = k.checkout[q.id], b = c && (sum.inductionAt == null || c.t <= sum.inductionAt); return `<li class="${c ? (b ? 'p2' : 'p1') : 'p0'}"><i>${q.n}</i><div><span>${esc(q.text)}</span><em>${c ? `done at ${mmss(c.t)}${b ? '' : ', after induction'}` : 'not done'}</em></div></li>`; }).join('');
      return `<h3>Machine checkout</h3><p class="sum"><b>${sum.beforeInduction} of ${sum.of}</b> done before induction${sum.inductionAt == null ? ' (no induction in this case)' : ` (induction at ${mmss(sum.inductionAt)})`}; ${sum.done} done in all.</p>
        <p class="fine">PROPOSED SCORING, UNREVIEWED: not part of the rubric score above and not a grade. Items from ${src ? esc(src.by.split(';')[0]) + ', ' + esc(src.title) : 'the 2008 ASA pre-anesthesia checkout'}. The simulation has no machine faults, so every item can only come out normal.</p><ol class="rub">${rows}</ol>
        ${k.picks.length ? `<h3>Taken from the carts</h3><ul class="plain log">${k.picks.map((q) => `<li><b>${mmss(q.t)}</b> ${esc(q.name)} <span class="fine">(${q.cart} cart)</span></li>`).join('')}</ul><p class="fine">Recorded only: the simulation does not model blade, tube or adjunct choice.</p>` : ''}
        <h3>Bag, mask and flush</h3><p class="fine">${k.maskOnAt != null ? `Mask on through the circuit at ${mmss(k.maskOnAt)}${k.preoxFromFlowmeters != null ? `; 100% oxygen from the flowmeters at ${mmss(k.preoxFromFlowmeters)}` : ''}. ` : 'The mask was not put on through the circuit. '}${k.squeezes} squeeze${k.squeezes === 1 ? '' : 's'} of the bag (${Math.round(k.delivered)} mL reached the patient in all). ${k.flushes.length ? `O₂ flush used ${k.flushes.length} time${k.flushes.length === 1 ? '' : 's'}.` : 'O₂ flush not used.'}</p>`; },
    state() { return { vent: vent ? vent.state() : null, bellows: bel ? { ...belNow } : null, fitted: !!ov, parts: Object.keys(parts), flushing: !!flush, apl: C ? C.apl : null, maskOn: !!(C && C.maskOn), checkout: C && C.orKit ? Object.keys(C.orKit.checkout) : [], picks: C && C.orKit ? C.orKit.picks.map((q) => q.id) : [], knobs: ov ? { o2: +(+parts.knob_o2.userData.deg || 0).toFixed(1), air: +(+parts.knob_air.userData.deg || 0).toFixed(1), sevo: +(+parts.sevo_dial.userData.deg || 0).toFixed(1), apl: +(+parts.apl_knob.userData.deg || 0).toFixed(1), o2Bobbin: +parts.bobbin_o2_coarse.position.y.toFixed(4) } : null }; },
  };
  return kit;
}
