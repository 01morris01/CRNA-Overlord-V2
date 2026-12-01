/** The drug drawer: choosing a drug, entering a dose and drawing it up, sized for a thumb on a phone.
 *
 *  Why (owner's phone test, 1 Dec 2026): "The menus aren't easy to navigate especially with the drugs." Measured before this
 *  (tools/drug_flow_check.py; the before/after table is in the review folder): the case panel's Drugs tab was a drop-down of
 *  every drug in alphabetical order, a typed dose field that brings up the phone's keyboard, a unit drop-down and a Draw up
 *  button, inside a scroll area about 70 px tall on a phone held sideways; the machine sheet's drawer was one long
 *  alphabetical list. Here:
 *    - the room's own shelf (C.shelf) as large tiles, in order of the label colour classes (js/cases.js DRUG_CLASS), each
 *      with its colour, its concentration, and "recorded only" or "not available here" where that is so;
 *    - a tile opens the dose pad: the drug's concentration, the patient's weight, a keypad (no phone keyboard), the units;
 *    - one button draws up, labels and gives; the other draws up and labels only, so the syringe lies on the worktop for the
 *      hands (js/kit_drugs.js: pick it up, carry it to the IV port, press the plunger) or for a Give button later.
 *  The dose is always the student's: the pad starts empty for every drug, and nothing here proposes, presets or defaults a
 *  dose. The line under the dose is arithmetic on what was entered (dose x weight, / concentration), not advice. Every
 *  action goes through the case's own C.draw and C.give, so what is refused, recorded and scored is exactly what it was.
 *  Layout (tile and key sizes, grouping and order of the groups) is an engineering assumption, not reviewed by faculty.
 */
import { DRUG_CLASS } from './cases.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const ORDER = ['induction', 'benzo', 'opioid', 'relaxant', 'reversal', 'antagonist', 'pressor', 'anticholinergic', 'other'];
export const UNITS = ['mg', 'mcg', 'g', 'mg/kg', 'mcg/kg'];
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'];
const FACTOR = { mg: 1, mcg: 0.001, g: 1000 }, r3 = (v) => Math.round(v * 1000) / 1000;
const cls = (c) => DRUG_CLASS[c] || DRUG_CLASS.other;
const SHORT = { induction: 'Induction', benzo: 'Benzodiazepine', opioid: 'Opioid', relaxant: 'Relaxant', reversal: 'Reversal', antagonist: 'Antagonist', pressor: 'Vasopressor', anticholinergic: 'Anticholinergic', other: 'Other' };      // the tile's group caption; the full class name is on the pad and in the tile's spoken name
const swatch = (c) => `--c:${cls(c)[1]}`;
// a long name breaks at a syllable on a narrow tile, not at its last letter (soft hyphens: display only)
const BREAKS = ['choline', 'ephrine', 'pyrrolate', 'curonium', 'madex', 'stigmine', 'azolam', 'trolene', 'buterol'];
const soft = (n) => { const e = esc(n); if (n.length < 11) return e; const b = BREAKS.find((q) => n.toLowerCase().endsWith(q) && n.length > q.length + 2); return b ? e.slice(0, e.length - b.length) + '&shy;' + e.slice(e.length - b.length) : e; };

export const DRAWER_CSS = `
.ddw { container-type: inline-size; overflow-x: hidden; }
.dd h4.dh { margin: 4px 0 6px; }
.dd .syr { display: grid; grid-template-columns: 14px 1fr auto; gap: 10px; align-items: center; min-height: 48px; padding: 2px 0; font-size: 14px; }
.dd .syr > i { width: 14px; height: 28px; border-radius: 3px; background: var(--c); outline: 1px solid rgba(255,255,255,.25); } .dd .syr > i.st { background-image: repeating-linear-gradient(135deg, transparent 0 4px, #fff 4px 7px); }
.dd .syr button { min-height: 44px; min-width: 72px; border-radius: 12px; border: 1px solid #3fa26a; background: #2c6e49; color: #fff; font: 600 15px/1 'Inter Tight', system-ui, sans-serif; touch-action: manipulation; }
.dd .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(108px, 1fr)); gap: 6px; }
.dd .dt { position: relative; display: flex; min-width: 0; flex-direction: column; align-items: flex-start; justify-content: flex-end; gap: 1px; min-height: 56px; padding: 9px 9px 7px; border-radius: 12px; border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.07); color: var(--ink, #f4f4f2); text-align: left; touch-action: manipulation; font: 400 12px/1.2 'Inter Tight', system-ui, sans-serif; }
.dd .dt::before { content: ''; position: absolute; left: -1px; right: -1px; top: -1px; height: 6px; border-radius: 12px 12px 0 0; background: var(--c); } .dd .dt.st::before { background-image: repeating-linear-gradient(135deg, transparent 0 4px, #fff 4px 7px); }
.dd .dt b { font: 600 14px/1.15 'Inter Tight', system-ui, sans-serif; max-width: 100%; overflow-wrap: break-word; -webkit-hyphens: auto; hyphens: auto; } .dd .dt .k { position: relative; z-index: 1; font-size: 9.5px; letter-spacing: .05em; text-transform: uppercase; color: var(--dim, #a4a8b0); min-height: 12px; white-space: nowrap; pointer-events: none; } .dd .dt .cn { color: var(--dim, #a4a8b0); }
.dd .dt:disabled { opacity: .42; } .dd .dt.rec .cn { color: #ffcf7a; }
.dd.dose { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-areas: "ph" "amt" "units" "kp" "calc" "go"; gap: 6px; align-content: start; }
@container (min-width: 500px) { .dd.dose { grid-template-columns: minmax(0, 1fr) minmax(200px, 250px); grid-template-areas: "ph kp" "amt kp" "units kp" "calc kp" "go kp"; column-gap: 12px; } }
.dd .ph { grid-area: ph; display: grid; grid-template-columns: 44px 10px minmax(0, 1fr); gap: 8px; align-items: center; } .dd .ph b { display: block; font: 600 17px/1.15 'Inter Tight', system-ui, sans-serif; } .dd .ph span { display: block; font-size: 12px; color: var(--dim, #a4a8b0); }
.dd .ph > i { width: 10px; height: 34px; border-radius: 3px; background: var(--c); } .dd .ph > i.st { background-image: repeating-linear-gradient(135deg, transparent 0 4px, #fff 4px 7px); }
.dd .bk { min-height: 44px; min-width: 44px; border-radius: 12px; border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.07); color: var(--ink, #f4f4f2); font: 500 22px/1 'Inter Tight', system-ui, sans-serif; }
.dd .amt { grid-area: amt; display: flex; align-items: baseline; justify-content: flex-end; gap: 6px; min-height: 44px; padding: 4px 12px; border-radius: 12px; background: rgba(255,255,255,.06); font: 500 26px/1.4 ui-monospace, 'SF Mono', Menlo, monospace; } .dd .amt small { display: inline; margin: 0; font: 500 16px/1 'Inter Tight', system-ui, sans-serif; letter-spacing: 0; text-transform: none; color: var(--dim, #a4a8b0); } .dd .amt .ph0 { color: var(--dim, #a4a8b0); font: 400 15px/1 'Inter Tight', system-ui, sans-serif; margin-right: auto; align-self: center; }
.dd .units { grid-area: units; display: grid; grid-template-columns: repeat(5, minmax(44px, 1fr)); gap: 4px; }
.dd .units button, .dd .kp button { min-height: 44px; min-width: 44px; border-radius: 12px; border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.07); color: var(--ink, #f4f4f2); font: 500 14px/1 'Inter Tight', system-ui, sans-serif; touch-action: manipulation; padding: 0 2px; }
.dd .units button.on { background: #f4f4f2; color: #0b0d10; }
.dd .kp { grid-area: kp; display: grid; grid-template-columns: repeat(3, 1fr); grid-auto-rows: minmax(46px, 1fr); gap: 6px; } .dd .kp button { font: 500 21px/1 ui-monospace, 'SF Mono', Menlo, monospace; }
.dd .calc { grid-area: calc; margin: 0; min-height: 15px; font-size: 12px; color: var(--dim, #a4a8b0); }
.dd .go { grid-area: go; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; } .dd .go button { min-height: 48px; border-radius: 12px; border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.07); color: var(--ink, #f4f4f2); font: 600 14px/1.15 'Inter Tight', system-ui, sans-serif; padding: 4px 8px; touch-action: manipulation; } .dd .go button.hot { background: #2c6e49; border-color: #3fa26a; color: #fff; }
`;

/** A drawer over one case. getC() is the running case (js/cases.js); it is read at each call, never kept. */
export function makeDrawer({ getC }) {
  let sel = null, amt = '', unit = 'mg';
  const shelf = () => { const C = getC(); return C ? [...C.shelf.values()] : []; };
  const drug = () => { const C = getC(); return C && sel ? C.shelf.get(sel) : null; };
  function pick(name) { const C = getC(), d = C && name ? C.shelf.get(name) : null; if (!d || d.tier === 'refused') { sel = null; return false; } sel = name; amt = ''; unit = d.unit || 'mg'; return true; }
  function reset() { sel = null; amt = ''; unit = 'mg'; }

  function drawnHTML(C) { const drawn = C.syringes.filter((q) => !q.given); if (!drawn.length) return '';
    return `<h4 class="dh">Drawn up</h4>${drawn.map((q) => `<div class="syr"><i class="${cls(q.cls)[2] ? 'st' : ''}" style="${swatch(q.cls)}" title="${esc(cls(q.cls)[0])}"></i><span>${esc(q.label)}${q.volMl != null ? ` · ${+(q.volMl * (1 - q.givenMg / q.totalMg)).toFixed(1)} mL${q.givenMg ? ' left' : ''}` : ''}${q.tier === 'recorded' ? ' · recorded only' : ''}</span><button type="button" data-give="${q.id}">${q.givenMg ? 'Give the rest' : 'Give'}</button></div>`).join('')}
      <p class="fine">Or pick the syringe up from the worktop and push it at the IV port yourself.</p><h4 class="dh">The drawer</h4>`; }
  function tilesHTML() { const C = getC(); if (!C) return ''; const rank = (c) => { const i = ORDER.indexOf(c); return i < 0 ? 99 : i; }, all = shelf().sort((a, b) => rank(a.cls) - rank(b.cls) || a.name.localeCompare(b.name)); let last = null;
    return `<div class="dd">${drawnHTML(C)}<div class="tiles" role="list">${all.map((d) => { const first = d.cls !== last; last = d.cls;
      return `<button type="button" role="listitem" lang="en" class="dt${cls(d.cls)[2] ? ' st' : ''}${d.tier === 'recorded' ? ' rec' : ''}" style="${swatch(d.cls)}" data-drug="${esc(d.name)}"${d.tier === 'refused' ? ' disabled' : ''} aria-label="${esc(d.name)}, ${esc(cls(d.cls)[0])}${d.mgPerMl ? `, ${d.mgPerMl} mg per mL` : ''}${d.tier === 'recorded' ? ', recorded only' : d.tier === 'refused' ? ', not available here' : ''}"><span class="k">${first ? esc(SHORT[d.cls] || cls(d.cls)[0]) : ''}</span><b>${soft(d.name)}</b><span class="cn">${d.tier === 'refused' ? 'not available here' : d.tier === 'recorded' ? 'recorded only' : d.mgPerMl ? `${d.mgPerMl} mg/mL` : '&nbsp;'}</span></button>`; }).join('')}</div>
      <p class="fine">${C.weightKg} kg. Grouped and coloured by the syringe label classes (set from the labelling standard by an AI; not faculty-reviewed). Strengths from the US labels in data/world/formulary.json (not reviewed by faculty or a pharmacist). “Recorded only” drugs are written into the record with their time and change nothing in the simulated patient.${all.some((d) => d.tier === 'refused') ? ' Not available here, because the simulator cannot show what they do: ' + esc(all.filter((d) => d.tier === 'refused').map((d) => d.name).sort().join(', ')) + '.' : ''} Tile layout: an engineering assumption.</p></div>`; }
  function calcLine(C, d) { const a = +amt; if (!amt || !Number.isFinite(a) || a <= 0) return 'Enter the dose on the keypad. Whether a dose is right is yours to decide.';
    const perKg = /\/kg$/.test(unit), f = FACTOR[unit.replace('/kg', '')], mg = r3(a * f * (perKg ? C.weightKg : 1)), mgTxt = mg >= 1 || d.unit !== 'mcg' ? `${mg} mg` : `${r3(mg * 1000)} mcg`;
    const parts = []; if (perKg) parts.push(`${amt} ${unit} × ${C.weightKg} kg = ${mgTxt}`); if (d.mgPerMl) parts.push(`${perKg ? '' : mgTxt + ' '}at ${d.mgPerMl} mg/mL = ${r3(mg / d.mgPerMl)} mL`);
    return parts.length ? `${parts.join('; ')} (arithmetic on what you entered)` : 'Whether a dose is right is yours to decide.'; }
  function padHTML() { const C = getC(), d = drug(); if (!C || !d) return tilesHTML(); const c = cls(d.cls);
    return `<div class="dd dose"><div class="ph"><button type="button" class="bk" data-drug="" aria-label="Back to all the drugs">‹</button><i class="${c[2] ? 'st' : ''}" style="${swatch(d.cls)}"></i><div><b>${esc(d.name)}</b><span>${d.mgPerMl ? `${d.mgPerMl} mg/mL · ` : ''}${esc(c[0])} · patient ${C.weightKg} kg${d.tier === 'recorded' ? ' · recorded only: the simulator does not model it' : ''}</span></div></div>
      <output class="amt" aria-label="Dose">${amt ? esc(amt) : '<span class="ph0">Dose</span>'}<small>${esc(unit)}</small></output>
      <div class="units" role="group" aria-label="Unit">${UNITS.map((u) => `<button type="button" data-unit="${u}" class="${u === unit ? 'on' : ''}" aria-pressed="${u === unit}">${u}</button>`).join('')}</div>
      <div class="kp" role="group" aria-label="Keypad">${KEYS.map((k) => `<button type="button" data-key="${k}"${k === 'del' ? ' aria-label="Delete"' : ''}>${k === 'del' ? '⌫' : k}</button>`).join('')}</div>
      <p class="calc">${esc(calcLine(C, d))}</p>
      <div class="go"><button type="button" class="hot" data-draw="give">Draw up, label and give</button><button type="button" data-draw="cart">Draw up and label only</button></div></div>`; }
  const html = () => `<div class="ddw">${sel && drug() ? padHTML() : tilesHTML()}</div>`;

  function key(k) { if (k === 'del') { amt = amt.slice(0, -1); return; } if (k === '.') { if (!amt.includes('.')) amt = (amt || '0') + '.'; return; } if (/^\d$/.test(k) && amt.replace('.', '').length < 6) amt = amt === '0' ? k : amt + k; }
  /** A button in the drawer was pressed. Returns null if it is not the drawer's, else { act, r, give, done } where `done`
   *  means a syringe was drawn or given (the host closes the drawer so the room is seen), and r is the case's own reply. */
  function handle(b) { const C = getC(), d = b && b.dataset; if (!C || !d) return null;
    if (d.drug != null) { if (d.drug === '') { reset(); return { act: 'back' }; } const ok = pick(d.drug); return { act: 'pick', r: ok ? null : { ok: false, say: `${d.drug} is not available here.` } }; }
    if (d.key != null) { key(d.key); return { act: 'key' }; }
    if (d.unit != null) { if (UNITS.includes(d.unit)) unit = d.unit; return { act: 'unit' }; }
    if (d.draw) { if (!sel) return { act: 'draw', r: { ok: false, say: 'Choose a drug first.' } }; if (!amt || !(+amt > 0)) return { act: 'draw', r: { ok: false, say: 'Enter the dose on the keypad first.' } };
      const drawn = C.draw(sel, amt, unit); if (!drawn.ok) return { act: 'draw', r: drawn };
      const name = sel; reset(); if (d.draw !== 'give') return { act: 'draw', r: drawn, drawn, name, done: true };
      const given = C.give(drawn.syringe.id); return { act: 'give', r: given, drawn, given, name, done: true }; }
    if (d.give) { const r = C.give(d.give); return { act: 'give', r, done: !!r.ok }; }
    return null; }
  /** A physical keyboard (desktop): digits, the point, Backspace and Enter work on the open pad. */
  function keydown(e) { if (!sel) return false; if (/^[0-9.]$/.test(e.key)) { key(e.key); return true; } if (e.key === 'Backspace') { key('del'); return true; } return false; }
  return { html, handle, keydown, pick, reset, state: () => ({ sel, amt, unit }) };
}
