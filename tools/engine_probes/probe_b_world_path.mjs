// probe_b_world_path.mjs: what the 3D room's case layer hands to the monitor, from the real world/js/cases.js. READ-ONLY.
// Drives one scheduled adult (p07) through the room's own calls and prints, at each moment, the engine value, what C.tick() returns
// as "shown", and whether the capnogram trace is fed. Also: inspired oxygen before any oxygen is given.
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { REPO, table, csv, r } from './lib.mjs';
const store = new Map(); globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const fetchImpl = async (u) => { try { const t = readFileSync(fileURLToPath(new URL(u))); return { ok: true, status: 200, json: async () => JSON.parse(t) }; } catch (e) { return { ok: false, status: 404, json: async () => null }; } };
const { loadSchedule, createCase } = await import(pathToFileURL(`${REPO}/world/js/cases.js`).href);
const sched = await loadSchedule(fetchImpl), e = sched.find((p) => p.id === 'p07');
const C = await createCase(e, { sequence: 'standard', fetchImpl }), R = C.runner, rows = [];
const wait = (s) => { R.pause(); R.stepFor(s); let m; for (let i = 0; i < 240; i++) m = C.tick(0.05); return m; };      // 12 s of display frames (engine not advanced) so the 6 s trace history holds at least one breath at any rate above 5/min
const note = (what, m) => { const s = m.s, co2 = m.wave.co2, peak = co2.length ? Math.max(...co2) : 0; rows.push({ t: r(m.t, 0), what, 'engine PaCO2 (not in snapshot)': r(R.p.paCO2, 1), 'engine EtCO2': r(s.etco2, 1), 'engine capnogramPresent': s.capnogramPresent, 'room gas line (mon.gas)': m.mon.gas, 'monitor EtCO2 shown': m.mon.gas && s.capnogramPresent ? Math.round(s.etco2) : '--', 'monitor RR shown': m.mon.gas && s.capnogramPresent ? Math.round(s.rr) : '--', 'capnogram trace peak (0..1 = etco2/50)': r(peak, 2), 'engine SpO2': r(s.spo2, 0), 'monitor SpO2 shown': Number.isFinite(m.shown.spo2) ? Math.round(m.shown.spo2) : '--', 'engine FiO2': r(s.fio2, 2), 'engine EtO2 %': r(s.eto2, 0), airway: s.airwayDevice, ventMode: s.ventMode, 'vent display MV': r(s.mv, 1) }); };
console.log(`patient ${e.label}: ${C.weightKg} kg, CO2 rule ${C.co2}, O2 flow at start ${R.v.o2FlowLPerMin} L/min, air ${R.v.airFlowLPerMin}`);
note('case created, nothing connected', wait(2));
note('after 60 s untouched', wait(60));
for (const id of ['ppe', 'timeout', 'spo2', 'nibp', 'ecg', 'baseline']) C.act(id); note('monitors on (no mask yet)', wait(10));
C.act('preox'); note('mask on, 100% O2 (preox) +30 s', wait(30)); note('preox +180 s', wait(150));
const f = C.draw('Fentanyl', 100, 'mcg'), p = C.draw('Propofol', 2, 'mg/kg'), roc = C.draw('Rocuronium', 0.6, 'mg/kg'); C.give(f.syringe.id); C.give(p.syringe.id); C.give(roc.syringe.id);
note('induction drugs +60 s (no ventilation)', wait(60)); note('+120 s (apneic, mask on)', wait(60));
C.act('blade'); note('laryngoscopy (blade in) +20 s', wait(20)); note('attempt over +20 s', wait(20));
note('tube in, circuit NOT connected, still manual +30 s', wait(30));
C.act('circuit'); C.vent({ mode: 1 }); note('circuit connected, VCV +60 s', wait(60)); C.volatile('Sevoflurane', 2); note('sevo 2 % +300 s', wait(300));
C.vent({ setRespiratoryRate: 6 }); note('rate 6 for 5 min (hypoventilated)', wait(300));
C.vent({ setRespiratoryRate: 12 }); note('rate 12 for 5 min', wait(300));
console.log(table(rows, Object.keys(rows[0]))); csv('B_world_monitor_path.csv', rows);
const d = C.debrief(); console.log('\ndebrief keys:', Object.keys(d).join(', ')); console.log('debrief carbon dioxide content: co2 =', JSON.stringify(d.co2), '| lowestSpo2 =', d.lowestSpo2, '| any CO2 value field:', Object.keys(d).filter((k) => /co2|etco2|paco2/i.test(k)).join(',') || 'only the rule name');
console.log('debrief log entries mentioning CO2:', d.log.filter((q) => /co2|CO₂/i.test(q.kind + q.detail)).map((q) => `${q.at} ${q.kind}: ${q.detail}`).join(' | ') || 'none');
C.dispose();
