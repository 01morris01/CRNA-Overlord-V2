/** xr_vent_panel.js: the ventilator's controls on the anesthesia machine, for hands and rays in an XR session (6 Dec 2026).
 *
 *  NOT SEEN ON A DEVICE. Run only in the emulator (tools/xr_room_check.py).
 *
 *  Until now the machine in the room let you turn the flow knobs, the vaporizer dials and the APL valve and press the bag/vent
 *  selector and the flush, but the ventilator's own settings (mode, tidal volume, rate, PEEP, inspiratory pressure) could be changed only in the
 *  page's flat sheets (the case panel's Machine tab, js/or_kit_ui.js), which a headset does not show. This puts a canvas screen in front of the
 *  machine's ventilator display with a button for every one of those settings.
 *
 *  One source of truth: every button calls the machine kit's own functions (js/or_machine.js: setMode, stepVent -> setVent), which call
 *  C.vent() in js/cases.js, the SAME function the flat tab's form and the flat sheet's minus and plus call, with the same step sizes and
 *  limits (or_machine.js VENT_STEPS, the numbers of the sheet's STEP table). The panel starts at whatever the engine has: no value, preset
 *  or suggestion is set or shown here that the engine did not report. What it reads is the engine's own snapshot (the same fields the machine
 *  model's own ventilator screen draws: js/clinical.js drawVent).
 *
 *  What the engine has and this panel has no control for: the engine's ventilator has no pressure limit (Pmax) setting; pressure support is
 *  switched off in C.vent (the engine's version ignores the patient's own breathing). Both are said, not hidden.
 *
 *  Shown and usable only while an XR session runs (world.xrOn). On the flat page nothing is drawn and the buttons are not things.
 *
 *  Text size: the panel is 0.48 m by 0.34 m, drawn 1280 by 907 (1 px = 0.375 mm). state().textDeg gives, for the place the case panel's
 *  "Machine" button stands you at, the visual angle of an em of each size of text.
 */
import * as THREE from 'three';

const W = 0.48, H = 0.34, PW = 1280, PH = 907, K = W / PW;
const INK = '#f4f4f2', DIM = '#9aa3a8', WARM = '#f0b45a', GLASS = 'rgba(5,8,11,.975)', LINE = 'rgba(255,255,255,.26)';
const FONT = (px, w = 500) => `${w} ${px}px "Inter Tight", system-ui, sans-serif`, MONO = (px) => `600 ${px}px ui-monospace, "SF Mono", Menlo, monospace`;
const MODES = [['BAG', 'bag, spontaneous'], ['VOLUME', 'volume control'], ['PRESSURE', 'pressure control']];
// a setting, its words, where the engine reports it, and the unit; the steps and limits come from the machine kit (VENT_STEPS)
const ROWS = [['tv', 'Tidal volume', 'mL', 'ventSetTV', 'set in volume mode'], ['rr', 'Rate', '/min', 'ventSetRR', 'set in both vent modes'], ['peep', 'PEEP', 'cmH₂O', 'ventSetPeep', 'set in both vent modes'], ['pi', 'Pressure', 'cmH₂O', 'ventSetPressure', 'above PEEP; pressure mode']];
const SHORT = { tv: 'Tidal volume', rr: 'Rate', peep: 'PEEP', pi: 'Pressure' };
const ROW_Y = (i) => 232 + i * 116, MODE_Y = 112, MODE_H = 96, BTN = 118;
const MINUS = [336, 0], PLUS = [660, 0];      // x of the minus and plus buttons (px); each BTN wide

const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); };
const num = (v, d = 0) => (Number.isFinite(+v) ? (+v).toFixed(d) : '--');

export function mountVentPanel({ world, hands, machine, periop = null }) {
  let ctx = null, mesh = null, canvas = null, g = null, tex = null, ids = [], hits = [], sig = '', center = new THREE.Vector3(), hov = null, placedFor = null, drawn = null;
  const snap = () => (machine.C ? machine.C.runner.snapshot() : null);

  function build() {
    canvas = document.createElement('canvas'); canvas.width = PW; canvas.height = PH; g = canvas.getContext('2d');
    tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, fog: false, side: THREE.DoubleSide })); mesh.name = 'xr_vent_panel'; mesh.renderOrder = 22; mesh.frustumCulled = false; mesh.visible = false;
    world.scene.add(mesh);
  }
  /** In front of the machine's own ventilator screen, facing the place you stand at the machine (the case's "worktop" view). */
  function place(c) {
    const cl = c.clinical, scr = cl && cl.screenIn ? cl.screenIn('vent', c.room) : null; if (!scr) return false;
    scr.updateWorldMatrix(true, false); const b = new THREE.Box3().setFromObject(scr), mid = b.getCenter(new THREE.Vector3()), nA = scr.geometry.attributes.normal, n = nA ? new THREE.Vector3().fromBufferAttribute(nA, 0).transformDirection(scr.matrixWorld) : new THREE.Vector3(1, 0, 0);
    let vs = null; try { vs = periop && periop.viewSpot ? periop.viewSpot('worktop') : null; } catch { /* the machine is not in place yet */ }
    const at = vs ? new THREE.Vector3(vs[0], 0, vs[1]) : mid.clone().addScaledVector(n, 1);
    n.y = 0; if (n.lengthSq() < 1e-6) n.set(1, 0, 0); n.normalize(); if (n.dot(at.clone().sub(mid).setY(0)) < 0) n.negate();
    // 0.2 m out from the screen (clear of the machine's own upper parts, which stood in front of a panel 7 cm out), centered a little above it: clear of the vaporizer dials below
    mesh.position.set(mid.x + n.x * 0.2, mid.y + 0.12, mid.z + n.z * 0.2); mesh.lookAt(at.x, mesh.position.y, at.z); mesh.updateMatrixWorld(true); center.copy(mesh.position); placedFor = at.clone();
    return true;
  }
  const px2local = (x, y, w, h) => ({ cx: ((x + w / 2) / PW - 0.5) * W, cy: (0.5 - (y + h / 2) / PH) * H, w: w * K, h: h * K });
  function addButton(id, x, y, w, h, label, get, verb, use) {
    const p = px2local(x, y, w, h), hit = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })); hit.position.set(p.cx, p.cy, 0.004); hit.name = id; mesh.add(hit); hits.push(hit);
    hands.add({ id, group: 'case', kind: 'press', obj: hit, reach: 1.8, label, get, verb, use, when: () => world.xrOn && !!mesh && mesh.visible }); ids.push(id);
  }
  function addAll() {
    MODES.forEach(([name, what], i) => { const w = 384, x = 40 + i * (w + 24); addButton(`mach:vent:mode${i}`, x, MODE_Y, w, MODE_H, `Mode: ${MODES[i][0].toLowerCase()}`, () => (machine.mode() === i ? 'now set' : null), () => (machine.mode() === i ? 'Press: set again' : `Set ${what}`), () => { const r = machine.setMode(i); return r && r.ok === false ? false : undefined; }); });
    ROWS.forEach(([k, name, unit, snapKey], i) => { const y = ROW_Y(i), get = () => { const s = snap(); return s ? `${num(s[snapKey])} ${unit}` : null; };
      for (const [dir, x0, word] of [[-1, MINUS[0], 'Less'], [1, PLUS[0], 'More']]) addButton(`mach:vent:${k}${dir < 0 ? '-' : '+'}`, x0, y + 6, BTN, 100, `${SHORT[k]}: ${word.toLowerCase()}`, get, () => `${word}, in steps of ${machine.steps.VENT[k][1]}`, () => { const r = machine.stepVent(k, dir); return r && r.ok === false ? false : undefined; }); });
  }
  function readouts(s) {
    const C = machine.C, vent = s.ventMode !== 0 && s.ventMode != null, gas = !!(C && C.mon && C.mon.gas && s.capnogramPresent);
    return [['Peak pressure', num(s.ppeak, 1), 'cmH₂O'], ['Minute ventilation', num(s.mv, 1), 'L/min'], [vent ? 'Tidal volume, measured' : 'Tidal volume, spontaneous', num(vent ? s.tv : s.spontaneousTV), 'mL'], ['Inspired O₂', num(s.fio2, 2), ''], ['EtCO₂ (gas line on)', gas ? num(s.etco2) : '--', 'mmHg']];
  }
  function draw() {
    const s = snap(); if (!s || !g) return; const hv = hov, key = JSON.stringify([s.ventMode, s.ventSetTV, s.ventSetRR, s.ventSetPeep, s.ventSetPressure, num(s.ppeak, 1), num(s.mv, 1), num(s.tv), num(s.fio2, 2), num(s.etco2), s.capnogramPresent, s.airwayDevice, num(s.o2Flow, 1), num(s.airFlow, 1), num(s.n2oFlow, 1), s.vaporizerAgent, num(s.vaporizer, 1), hv, !!(machine.C && machine.C.mon && machine.C.mon.gas)]); if (key === sig) return; sig = key; drawn = { mode: +s.ventMode || 0, tv: +s.ventSetTV, rr: +s.ventSetRR, peep: +s.ventSetPeep, pi: +s.ventSetPressure, readouts: readouts(s).map((q) => q.join(' ')) };
    g.clearRect(0, 0, PW, PH); g.fillStyle = GLASS; rr(g, 0, 0, PW, PH, 40); g.fill(); g.strokeStyle = LINE; g.lineWidth = 3; rr(g, 2, 2, PW - 4, PH - 4, 40); g.stroke(); g.textBaseline = 'alphabetic';
    const mode = +s.ventMode || 0, button = (id, x, y, w, h, label, { on = false, px = 46, sub = null } = {}) => { const hot = hv === id; g.fillStyle = on ? '#f4f4f2' : hot ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.08)'; rr(g, x, y, w, h, 18); g.fill(); g.strokeStyle = hot ? '#fff' : LINE; g.lineWidth = hot ? 5 : 2; rr(g, x, y, w, h, 18); g.stroke(); g.fillStyle = on ? '#0b0d10' : INK; g.font = FONT(px, 600); g.textAlign = 'center'; g.fillText(label, x + w / 2, y + h / 2 + px * 0.34 - (sub ? 14 : 0)); if (sub) { g.font = FONT(28); g.fillStyle = on ? '#333' : DIM; g.fillText(sub, x + w / 2, y + h / 2 + 34); } g.textAlign = 'left'; };
    g.fillStyle = DIM; g.font = FONT(36, 600); g.fillText('VENTILATOR', 40, 66); g.fillStyle = INK; g.font = FONT(44, 600); g.fillText(['Bag / spontaneous', 'Volume control', 'Pressure control'][mode] || `Mode ${mode}`, 290, 66);
    g.textAlign = 'right'; g.fillStyle = DIM; g.font = FONT(34); g.fillText(s.airwayDevice === 'intubated' ? 'tube in' : s.airwayDevice === 'mask' ? 'mask' : 'no device', PW - 40, 66); g.textAlign = 'left';
    MODES.forEach(([name, what], i) => { const w = 384; button(`mach:vent:mode${i}`, 40 + i * (w + 24), MODE_Y, w, MODE_H, name, { on: mode === i, px: 46, sub: what }); });
    ROWS.forEach(([k, name, unit, snapKey, note], i) => { const y = ROW_Y(i), used = (k === 'tv' && mode === 1) || (k === 'pi' && mode === 2) || k === 'rr' || k === 'peep'; g.globalAlpha = mode === 0 ? 0.55 : used ? 1 : 0.5; g.fillStyle = INK; g.font = FONT(42, 500); g.fillText(name, 40, y + 48); g.fillStyle = DIM; g.font = FONT(28); g.fillText(note, 40, y + 88);
      g.globalAlpha = 1; button(`mach:vent:${k}-`, MINUS[0], y + 6, BTN, 100, '−', { px: 64 }); g.fillStyle = INK; g.font = MONO(64); g.textAlign = 'center'; g.fillText(num(s[snapKey]), 336 + BTN + 98, y + 76); g.textAlign = 'left'; g.fillStyle = DIM; g.font = FONT(26); g.fillText(unit, 336 + BTN + 98 - 30, y + 106); button(`mach:vent:${k}+`, PLUS[0], y + 6, BTN, 100, '+', { px: 64 }); });
    // the engine's numbers on the right
    const x0 = 830; g.fillStyle = 'rgba(255,255,255,.06)'; rr(g, x0 - 24, 232, PW - x0 - 16, 458, 24); g.fill(); readouts(s).forEach(([lbl, val, unit], i) => { const y = 242 + i * 90; g.fillStyle = DIM; g.font = FONT(29); g.fillText(lbl, x0, y + 30); g.fillStyle = INK; g.font = MONO(50); g.fillText(val, x0, y + 78); g.fillStyle = DIM; g.font = FONT(29); g.fillText(unit, x0 + 20 + g.measureText(val).width, y + 78); });
    g.fillStyle = '#9fd0ff'; g.font = MONO(34); g.fillText(`O₂ ${num(s.o2Flow, 1)}   Air ${num(s.airFlow, 1)}   N₂O ${num(s.n2oFlow, 1)} L/min`, 40, 748); g.fillStyle = '#d6a3ff'; g.textAlign = 'right'; g.fillText(+s.vaporizer > 0 ? `${s.vaporizerAgent} ${num(s.vaporizer, 1)}%` : 'agent off', PW - 40, 748); g.textAlign = 'left';
    g.fillStyle = DIM; g.font = FONT(28); { const words = 'Same settings and steps as the page\'s Machine tab. The engine has no pressure limit setting, and pressure support is not offered. Flows, vaporizers, the APL valve and the bag / vent selector are the machine\'s own knobs.'.split(' '); let line = '', y = 796; for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > PW - 80 && line) { g.fillText(line, 40, y); y += 38; line = w; } else line = t; } if (line) g.fillText(line, 40, y); }
    tex.needsUpdate = true;
  }
  /** Where a button is in the room (its middle), for the emulated check to point at. */
  const whereOf = (id) => { const h = hits.find((q) => q.name === id); if (!h) return null; h.updateWorldMatrix(true, false); return h.getWorldPosition(new THREE.Vector3()).toArray(); };
  const textDeg = (dist) => { const d = (px) => +(2 * Math.atan(px * K / 2 / dist) * 180 / Math.PI).toFixed(2); return { distance: +dist.toFixed(3), label: d(42), value: d(64), readoutValue: d(50), readoutLabel: d(29), note: d(28), mode: d(46), buttonHeightDeg: d(100) }; };

  return {
    name: 'xrVentPanel',
    begin(c) { ctx = c; if (!mesh) build(); placedFor = null; sig = ''; },
    update() { if (!ctx || !mesh) return; const on = !!world.xrOn && !!machine.C; if (on && !ids.length) { if (!place(ctx)) return; addAll(); } mesh.visible = on && ids.length > 0 && !(ctx.run && ctx.run.sheet); if (!mesh.visible) return;      /* once the case has ended the debrief is read in the room: this panel is not drawn over it */ const h = hands.hover; hov = h && /^mach:vent:/.test(h.id) ? h.id : null; draw(); },
    end() { for (const id of ids) hands.remove(id); ids = []; for (const h of hits) { h.parent && h.parent.remove(h); h.geometry.dispose(); h.material.dispose(); } hits = []; if (mesh) mesh.visible = false; ctx = null; sig = ''; },
    whereOf,
    state(eye) { const d = eye ? new THREE.Vector3().fromArray(eye).distanceTo(center) : placedFor ? Math.hypot(placedFor.x - center.x, 1.6 - center.y, placedFor.z - center.z) : null; return { shown: !!(mesh && mesh.visible), drawn, ids: [...ids], at: mesh ? mesh.position.toArray().map((v) => +v.toFixed(3)) : null, size: [W, H], textDeg: d ? textDeg(d) : null, readouts: machine.C ? readouts(snap()).map((q) => q.join(' ')) : null }; },
  };
}
