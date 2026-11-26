// pilot_cases_check.mjs: the in-room case logic on the PILOT content set, against the real engine, with no browser.
//     node tools/pilot_cases_check.mjs
// It forces contentSet "pilot-original", takes pilot patients through whole anesthetics by calling what the room's buttons
// call, and checks (1) every file read is inside the pilot set or is cleared code/data, (2) the record against the pilot
// checklists is what the actions deserve, (3) a wrong or skipped action is not rewarded. It checks the wiring, not physiology.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.env.OVERLORD_CONTENT_SET = 'pilot-original';
const ROOT = new URL('../', import.meta.url); let pass = 0, n = 0; const asked = [];
const ok = (name, cond, detail = '') => { n++; if (cond) pass++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + String(detail).slice(0, 260) : '')); };
const fetchImpl = async (u) => { asked.push(new URL(u).href.slice(ROOT.href.length)); try { const t = readFileSync(fileURLToPath(new URL(u))); return { ok: true, status: 200, json: async () => JSON.parse(t) }; } catch (e) { return { ok: false, status: 404, json: async () => null }; } };
const store = new Map(); globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { loadSchedule, loadChart, loadKey, createCase } = await import(new URL('world/js/cases.js', ROOT));
const { LEGACY_PATTERNS, isLegacyPath } = await import(new URL('tools/pilot_paths.mjs', ROOT));
const sched = await loadSchedule(fetchImpl); const P = (id) => sched.find((p) => p.id === id);
ok('the schedule is the 16 pilot patients, all adults booked for a general anesthetic; 15 can be run in the operating room', sched.length === 16 && sched.filter((p) => p.engineSupported).length === 15 && sched.every((p) => /^p(6[1-9]|7[0-6])$/.test(p.id) && /^general/i.test(p.anesthesia) && p.physiology.ageYears >= 18 && p.physiology.weightKg >= 20 && !p.cnRubric), `${sched.length} patients`);
{ const c = await loadChart('p61', fetchImpl), k = await loadKey('p61', fetchImpl); ok('a chart and its draft answer key load from the pilot set and say what they are', c.id === 'p61' && c.provenance.author === 'AI-drafted for this project' && k.status === 'draft' && /faculty review/i.test(k.reviewNote)); }
const wait = (C, s) => { C.runner.pause(); C.runner.stepFor(s); for (let i = 0; i < 3; i++) C.tick(0.05); };
const all = (C, ids) => ids.map((id) => C.act(id));
const left = (sheet) => JSON.stringify(sheet.items.filter((q) => q.points !== 2).map((q) => [q.id, q.points, q.missing]));
async function induce(C, { rsi }) {
  all(C, ['ppe', 'timeout', 'spo2', 'nibp', 'ecg', 'baseline', 'machine', 'suction', 'airwaykit', 'iv', 'sniff']);
  const prop = C.draw('Propofol', 2, 'mg/kg'), roc = C.draw('Rocuronium', rsi ? 1.2 : 0.6, 'mg/kg');
  C.act('preox'); wait(C, 185); C.act('eto2');
  if (rsi) { C.act('cricoid'); C.give(prop.syringe.id); C.give(roc.syringe.id); wait(C, 75); all(C, ['lash', 'apnea', 'eyes', 'tof', 'callready']); }
  else { C.give(prop.syringe.id); wait(C, 45); all(C, ['lash', 'mask']); wait(C, 32); C.give(roc.syringe.id); C.act('eyes'); C.act('mask'); wait(C, 120); all(C, ['apnea', 'tof']); }
  all(C, ['open', 'blade']); wait(C, 12); all(C, ['view', 'tube']); wait(C, 22); C.tick(0.1);
  all(C, ['bladeout', 'stylet', 'cuff', 'circuit']); C.vent({ mode: 1, setTidalVolume: Math.round(C.weightKg * 6 / 10) * 10, setRespiratoryRate: 12, setPeep: 5, o2FlowLPerMin: 1, airFlowLPerMin: 1 }); wait(C, 25);
  C.act('etco2'); all(C, ['chest', 'breath', 'epigastric', 'secure']); if (rsi) C.act('uncricoid'); C.volatile('Sevoflurane', 2); wait(C, 60); all(C, ['reassess2', 'ready']);
}
// ---- 1. a standard induction and emergence done in order
{ const e = P('p62'), C = await createCase(e, { sequence: 'standard', fetchImpl }), s0 = C.runner.snapshot();
  ok('the case runs on the pilot patient\'s own weight and chart vital signs', Math.abs(C.weightKg - e.physiology.weightKg) < 0.01 && Math.round(s0.hr) === e.physiology.baselineHR, `${C.weightKg} kg, HR ${s0.hr}`);
  ok('it is scored against the pilot standard-induction checklist, which names itself a draft', C.rubric.id === 'pilot-standard-iv-induction' && /AI-drafted, awaiting faculty review/.test(C.rubric.title) && C.emergenceRubric.id === 'pilot-emergence-extubation');
  await induce(C, { rsi: false }); const ind = C.sheet('induction');
  ok('a complete standard induction is closed by the engine: 20 items, every one performed, PASS', ind.final && ind.items.length === 20 && ind.raw === ind.max && ind.pass && C.final.outcome === 'PASS', `${ind.raw}/${ind.max} ${left(ind)}`);
  ok('the five engine-scored items were scored by the engine, the rest from the room record', ['ind-7', 'ind-14', 'ind-15', 'ind-17', 'ind-18'].every((id) => ind.items.find((q) => q.id === id).by === 'engine') && ind.items.filter((q) => q.by === 'room').length === 15);
  ok('items the room cannot judge carry their caveat', /not judged/.test(ind.items.find((q) => q.id === 'ind-9').caveat || '') && /not judged/.test(ind.items.find((q) => q.id === 'ind-19').caveat || ''));
  wait(C, 600); C.act('closing'); C.volatile('Sevoflurane', 0); C.vent({ o2FlowLPerMin: 10, airFlowLPerMin: 0 }); C.act('tof'); const sug = C.draw('Sugammadex', 4, 'mg/kg'); C.give(sug.syringe.id); wait(C, 420); C.act('tof');
  C.vent({ mode: 0 }); wait(C, 240); all(C, ['spont', 'untape', 'suctionop', 'reassess3']); let cmd = C.act('commands'); for (let i = 0; i < 14 && !cmd.ok; i++) { wait(C, 60); cmd = C.act('commands'); }
  all(C, ['spont', 'cuffdown', 'extubate']); wait(C, 30); all(C, ['o2device', 'obstruction', 'stable', 'handover']);
  const em = C.sheet('emergence'), d = C.debrief();
  ok('a proper emergence scores all 11 items of the pilot emergence checklist', em.id === 'pilot-emergence-extubation' && em.items.length === 11 && em.raw === em.max && em.pass, `${em.raw}/${em.max} ${left(em)}`);
  ok('the debrief carries both sheets and the drugs given', d.induction.id === 'pilot-standard-iv-induction' && d.emergence.id === 'pilot-emergence-extubation' && d.drugs.length === 3 && d.attempts === 1);
}
// ---- 2. the same patient done badly
{ const C = await createCase(P('p62'), { sequence: 'standard', fetchImpl }); all(C, ['spo2', 'ecg', 'nibp']);
  const prop = C.draw('Propofol', 200, 'mg'), roc = C.draw('Rocuronium', 60, 'mg'); C.give(prop.syringe.id); C.give(roc.syringe.id); wait(C, 150); all(C, ['open', 'blade']); wait(C, 35); all(C, ['tube', 'circuit']); C.vent({ mode: 1, setTidalVolume: 500, setRespiratoryRate: 12 }); wait(C, 30); C.volatile('Sevoflurane', 2); C.act('ready');
  const ind = C.sheet('induction'), it = (id) => ind.items.find((q) => q.id === id);
  ok('skipping the time-out, pre-oxygenation and the capnography confirmation loses those items and fails the checklist', it('ind-2').points === 0 && it('ind-7').points === 0 && it('ind-8').points === 0 && it('ind-15').points !== 2 && !ind.pass && ind.criticalsMissed.length >= 3, `${ind.raw}/${ind.max}, criticals missed ${ind.criticalsMissed.join(',')}`);
  ok('what was done is still credited (engine: tube in under three attempts, agent on, ventilator mode)', it('ind-14').points === 2 && it('ind-17').points === 2 && it('ind-18').points === 2);
  C.act('closing'); C.act('extubate'); const em = C.sheet('emergence'), e = (id) => em.items.find((q) => q.id === id);
  ok('extubating a paralyzed, anesthetized patient fails the emergence checklist on its critical items', e('emg-3').points === 0 && e('emg-7').points < 2 && !em.pass && C.atExtubation.tofRatio < 0.9, `TOF ratio at extubation ${C.atExtubation.tofRatio.toFixed(2)}; ${em.raw}/${em.max}`);
}
// ---- 3. rapid sequence on the patient whose chart calls for it
{ const C = await createCase(P('p71'), { sequence: 'rsi', fetchImpl });
  ok('a rapid sequence case runs against the pilot rapid-sequence checklist', C.rubric.id === 'pilot-rapid-sequence-induction' && C.kind === 'rsi');
  await induce(C, { rsi: true }); const ind = C.sheet('induction');
  ok('a complete rapid sequence induction: 22 items, every one performed, PASS', ind.final && ind.items.length === 22 && ind.raw === ind.max && ind.pass, `${ind.raw}/${ind.max} ${left(ind)}`);
  ok('seven items were scored by the engine', ind.items.filter((q) => q.by === 'engine').length === 7);
}
// ---- 4. relaxant before the induction agent, and no relaxant from the accepted list
{ const C = await createCase(P('p66'), { sequence: 'rsi', fetchImpl }); all(C, ['ppe', 'timeout', 'spo2', 'nibp', 'ecg', 'baseline']);
  const prop = C.draw('Propofol', 2, 'mg/kg'), roc = C.draw('Rocuronium', 1.2, 'mg/kg'); C.act('preox'); wait(C, 60); C.give(roc.syringe.id); C.give(prop.syringe.id); wait(C, 90); all(C, ['open', 'blade']); wait(C, 35); all(C, ['tube', 'cuff', 'circuit']); C.vent({ mode: 1, setTidalVolume: 450, setRespiratoryRate: 12 }); wait(C, 30); C.act('etco2'); C.act('ready');
  const ind = C.sheet('induction'), it = (id) => ind.items.find((q) => q.id === id);
  ok('one minute of oxygen earns partial credit only, and a relaxant given before the induction agent is not full credit', it('rsq-7').points === 1 && it('rsq-11').points < 2 && it('rsq-10').points === 2 && !ind.pass, `preox ${it('rsq-7').points}, order ${it('rsq-11').points}`);
}
// ---- 4b. tube handling and the position checks follow the engine's tube and ventilation state (world/js/effects.js)
{ const C = await createCase(P('p63'), { sequence: 'standard', fetchImpl }), { effectOf, isRecorded } = await import(new URL('world/js/effects.js', ROOT)); all(C, ['spo2', 'nibp', 'ecg']);
  const early = ['bladeout', 'stylet', 'cuff', 'circuit', 'secure', 'chest', 'breath', 'epigastric', 'mist'].map((id) => C.act(id));
  ok('with no tube in the engine, the tube cannot be cuffed, connected, secured or checked, and none of it is credited', early.every((r) => r.ok === false && /No tube in place/.test(r.say)) && !C.done.cuff && !C.done.secure && !C.done.chest, early[2].say);
  const prop = C.draw('Propofol', 2, 'mg/kg'), roc = C.draw('Rocuronium', 0.6, 'mg/kg'); C.act('preox'); wait(C, 185); C.give(prop.syringe.id); C.give(roc.syringe.id); wait(C, 150); all(C, ['open', 'blade']); wait(C, 5); const mid = C.act('cuff'); wait(C, 30); C.tick(0.1);
  ok('during the attempt the cuff is refused: the tube is not through the cords yet', mid.ok === false && /not through the cords yet/.test(mid.say), mid.say);
  all(C, ['tube', 'bladeout', 'stylet', 'cuff']); const noCirc = C.act('etco2'); const still = ['chest', 'breath', 'epigastric', 'mist'].map((id) => C.act(id));
  ok('tube in but circuit not connected: end-tidal CO2 cannot be confirmed', noCirc.ok === false && /circuit is not connected/.test(noCirc.say) && !C.done.etco2, noCirc.say);
  ok('tube in but no breath delivered: there is no chest rise or breath sound to report, and the checks are not credited', still.every((r) => r.ok === false && /no breath is being delivered/.test(r.say)) && !C.done.chest && !C.done.breath, still[0].say);
  C.act('circuit'); C.vent({ mode: 1, setTidalVolume: 350, setRespiratoryRate: 12, setPeep: 5, o2FlowLPerMin: 1, airFlowLPerMin: 1 }); wait(C, 25); const co2 = C.act('etco2'), now = ['chest', 'breath', 'epigastric', 'mist', 'secure'].map((id) => C.act(id));
  ok('circuit connected and the ventilator delivering: CO2 is confirmed and the position checks report and are credited', co2.ok && now.every((r) => r.ok) && C.done.chest && C.done.secure, now[0].say);
  ok('the effects table calls the position checks "reads the simulation" and keeps tube handling as recorded', ['chest', 'breath', 'epigastric', 'mist'].every((id) => effectOf(id) === 'reads') && ['bladeout', 'stylet', 'cuff', 'circuit', 'secure'].every(isRecorded));
}
// ---- 5. every pilot patient can start both kinds of case
{ const mh = P('p75'); let err = ''; try { await createCase(mh, { sequence: 'standard', fetchImpl }); } catch (e) { err = e.message; }
  ok('the patient whose plan needs an anesthetic without a volatile agent is chart-only, and says why', mh.engineSupported === false && /without a volatile agent/.test(mh.engineNote) && /without a volatile agent/.test(err), err); }
{ let started = 0; const bad = []; for (const p of sched.filter((q) => q.engineSupported)) for (const sequence of ['standard', 'rsi']) { try { const C = await createCase(p, { sequence, fetchImpl }); const s = C.runner.snapshot(); if (Math.round(s.hr) === p.physiology.baselineHR && Math.abs(C.weightKg - p.physiology.weightKg) < 0.01) started++; else bad.push(p.id + ' ' + sequence + ' values'); } catch (e) { bad.push(`${p.id} ${sequence}: ${e.message}`); } }
  ok('the other 15 patients start as a standard and as a rapid sequence case on their own physiology', started === 30, bad.join('; ')); }
// ---- 6. nothing outside the pilot set was read
{ const legacy = [...new Set(asked)].filter(isLegacyPath);
  ok(`none of the ${new Set(asked).size} files read is a legacy content path (${LEGACY_PATTERNS.length} patterns)`, legacy.length === 0, legacy.join(', '));
  ok('the files read are the pilot set, the formulary and the config', [...new Set(asked)].every((p) => /^data\/pilot-original\/|^data\/world\/(formulary|pilot)\.json$/.test(p)), [...new Set(asked)].filter((p) => !/^data\/pilot-original\/|^data\/world\//.test(p)).join(', ')); }
console.log(`\n${pass} of ${n} pilot case checks pass`); process.exit(pass === n ? 0 : 1);
