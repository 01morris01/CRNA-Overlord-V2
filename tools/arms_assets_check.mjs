// arms_assets_check.mjs: the files the syringe task's arms depend on, checked without a browser.
//   node tools/arms_assets_check.mjs
// Fails (exit 1) when: a pose the game asks for (the syringe task's and the airway's) is missing from assets/models/hands/arms.json; a pose key's solved contact
// is farther than 1 mm from the surface or any vertex was inside the thing held; syringe keys are farther apart than 1.3 mm
// of plunger travel or do not cover the whole stroke; the arms model lacks a bone or a mesh; a syringe model's travel per mL
// is not its own bore's; the vial or the IV port lacks a node the game looks up.
import { readFileSync } from 'node:fs';
const root = new URL('..', import.meta.url), R = [];
const ok = (name, cond, detail = '') => { R.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + String(detail).slice(0, 300) : '')); };
const glb = (p) => { const b = readFileSync(new URL(p, root)), n = b.readUInt32LE(12); return JSON.parse(b.subarray(20, 20 + n).toString('utf8')); };
const tris = (j) => j.meshes.reduce((a, m) => a + m.primitives.reduce((q, p) => q + (p.indices != null ? j.accessors[p.indices].count : j.accessors[p.attributes.POSITION].count) / 3, 0), 0);

const arms = JSON.parse(readFileSync(new URL('assets/models/hands/arms.json', root), 'utf8')), syr = JSON.parse(readFileSync(new URL('assets/models/airway/syringes.json', root), 'utf8')).sizes;
const need = ['rest_L', 'rest_R', 'vial', 'valve', 'label_carry', ...['3ml', '5ml', '10ml', '20ml'].flatMap((s) => ['push_' + s, 'draw_' + s, 'label_press_' + s]), 'mask_ce', 'laryngoscope_grip', 'bag_squeeze', 'ett_pencil', 'ett_hold_left'];
ok('arms.json has every pose the game asks for', need.every((n) => arms.poses[n]), need.filter((n) => !arms.poses[n]).join(', '));
const HAND = ['metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4', ...[1, 2, 3, 4, 5].flatMap((f) => [1, 2, 3].map((j) => `finger${f}-${j}`))];
let worstFar = 0, worstNear = 9, bad = [], nkeys = 0;
for (const [name, P] of Object.entries(arms.poses)) for (const k of P.keys) { nkeys++; for (const b of HAND) if (!k.q[b] || k.q[b].length !== 4) bad.push(name + ': no rotation for ' + b);
  if (!k.gaps || !Object.keys(k.gaps).length) continue; for (const [c, v] of Object.entries(k.gaps)) { if (c === 'least_anywhere') { worstNear = Math.min(worstNear, v); if (v < 0) bad.push(`${name} ${k.mL ?? ''}: inside by ${-v} mm`); } else { worstFar = Math.max(worstFar, v); if (v < 0 || v > 1) bad.push(`${name} ${k.mL ?? ''}: ${c} ${v} mm`); } } }
ok(`every one of the ${nkeys} pose keys has all hand bones, each named contact within 1 mm of the surface and no vertex inside the thing held`, !bad.length, bad.length ? bad.slice(0, 4).join('; ') : `farthest contact ${worstFar} mm, least clearance ${worstNear} mm`);
for (const s of ['3ml', '5ml', '10ml', '20ml']) for (const mode of ['push', 'draw']) { const ks = arms.poses[mode + '_' + s]?.keys || [], ps = ks.map((k) => k.param), gaps = ps.slice(1).map((p, i) => p - ps[i]), span = ps.length ? ps[ps.length - 1] - ps[0] : 0, stroke = syr[s].capacity_mL * syr[s].travel_m_per_mL;
  ok(`${mode}_${s}: keys in order, no more than 1.3 mm of plunger travel apart, covering the whole ${(stroke * 1000).toFixed(1)} mm stroke`, ks.length > 5 && gaps.every((g) => g > 0 && g <= 0.0013) && Math.abs(span - stroke) < 2e-4, `${ks.length} keys, widest step ${(Math.max(...gaps) * 1000).toFixed(2)} mm, span ${(span * 1000).toFixed(2)} mm`); }
{ const ks = arms.poses.bag_squeeze?.keys || [], ps = ks.map((k) => k.param), steps = ps.slice(1).map((p, i) => p - ps[i]);
  ok('bag_squeeze: keys in order from squeeze weight 0 to 1, no more than 0.05 apart', ks.length > 10 && ps[0] === 0 && ps[ps.length - 1] === 1 && steps.every((d) => d > 0 && d <= 0.0501), `${ks.length} keys`); }
for (const side of ['L', 'R']) ok(`arms.json records the rest pose of arm ${side} the poses were solved on`, arms.rest_local_quat?.[side] && ['upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist', ...HAND].every((b) => arms.rest_local_quat[side][b]));

const g = glb('assets/models/hands/arms_gloved.glb'), names = new Set(g.nodes.map((n) => n.name));
ok('arms_gloved.glb has both arms, every bone, two skins and under 26,000 triangles', ['arm_L', 'arm_R', 'sleeve_arm_L', 'sleeve_arm_R', ...['L', 'R'].flatMap((s) => ['upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist', ...HAND].map((b) => `${b}.${s}`))].every((n) => names.has(n)) && g.skins.length === 2 && tris(g) < 26000, `${tris(g)} triangles, ${g.skins.length} skins, ${g.animations ? g.animations.length : 0} clips`);
for (const [k, v] of Object.entries(syr)) { const per = 1e-6 / (Math.PI * (v.inside_diameter_m / 2) ** 2), j = glb('assets/models/airway/' + v.file), ex = j.nodes.map((n) => n.extras && n.extras.syringe).find(Boolean), info = ex ? JSON.parse(ex) : {};
  ok(`syringe ${k}: travel per mL is 1 mL over its own bore's area, in syringes.json and in the model file; nodes barrel, plunger, label, tip, flange, thumb`, Math.abs(v.travel_m_per_mL / per - 1) < 0.002 && Math.abs((info.travel_m_per_mL || 0) / per - 1) < 0.002 && info.capacity_mL === v.capacity_mL && ['barrel', 'plunger', 'label', 'tip', 'flange', 'thumb'].every((n) => j.nodes.some((q) => q.name === n)), `${v.travel_m_per_mL} m/mL; bore ${v.inside_diameter_m} m gives ${per.toFixed(7)}`); }
ok('there is a 20 mL syringe model (a 20 mL dose is no longer drawn in the 10 mL one)', !!syr['20ml'] && syr['20ml'].capacity_mL === 20);
{ const j = glb('assets/models/airway/vial_20r.glb'); ok('vial_20r.glb has glass, cap, liquid, label and dock', ['glass', 'cap', 'liquid', 'liquid_neck', 'label', 'dock', 'vial_20r'].every((n) => j.nodes.some((q) => q.name === n))); }
{ const j = glb('assets/models/airway/iv_port.glb'), ex = j.nodes.map((n) => n.extras && n.extras.iv_port).find(Boolean), info = ex ? JSON.parse(ex) : {}, tp = info.tube_path || {};
  ok('iv_port.glb has catheter, extension, clamp, valve, port and the line\'s centerline in its extras', ['catheter', 'extension', 'clamp', 'valve', 'port'].every((n) => j.nodes.some((q) => q.name === n)) && (tp.points_m || []).length > 8 && tp.tail_in_valve_m && tp.radius_m > 0, `${(tp.points_m || []).length} points, line ${tp.length_m} m`); }
const n = R.filter(Boolean).length; console.log(`\narms_assets_check: ${n} of ${R.length} pass`); process.exit(n === R.length ? 0 : 1);
