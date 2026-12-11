/** The operating room's kit within reach of a phone: the machine sheet, the pre-use checkout, the bag and mask, and the
 *  airway, drug and emergency carts.
 *
 *  The owner's phone test (28 Nov 2026, 871 x 553 landscape) found the machine controls unusable and no airway equipment,
 *  drugs, emergency equipment or machine check to be seen. The case panel's Machine and Drugs tabs hold typed forms in a
 *  scroll area that measured 50 px tall at that size (tools/or_machine_check.py records it). This adds, without changing that
 *  panel's layout (another stream owns it):
 *    - a row of buttons at the top left while a case runs: Machine, Check, Bag, Airway, Drugs, Emergency;
 *    - one sheet that opens from those buttons, from the Machine tab, or by tapping the machine or a cart in the room, with
 *      buttons at least 44 px for every control; every button calls the same function the 3D machine calls (js/or_machine.js),
 *      which calls the case's own functions (js/cases.js);
 *    - the carts in the room (the supply cart at the head of the table as the airway cart, the emergency cart in the corner,
 *      and the machine's drawers as the drug cart) open their part of the sheet when tapped.
 *  Contents and their labels (sourced / engineering assumption / needs faculty) are in data/world/or-kit.json.
 */
import * as THREE from 'three';
import { makeDrawer, DRAWER_CSS } from './drug_drawer.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const TAG = { sourced: 'sourced', 'engineering assumption': 'assumption', 'needs faculty': 'needs faculty' };
const tag = (l) => (l ? `<i class="okt ${l === 'sourced' ? 's' : l === 'needs faculty' ? 'f' : 'a'}">${esc(TAG[l] || l)}</i>` : '');
const TABS = [['drugs', 'Drugs'], ['emergency', 'Emergency'], ['machine', 'Machine'], ['check', 'Check'], ['bag', 'Bag'], ['airway', 'Airway']];      // drugs first: on a phone held upright the bar scrolls sideways and its last buttons are off the screen (owner's phone test, 1 Dec 2026)
const CSS = `
#orKitBar { position: fixed; z-index: 5; left: calc(8px + env(safe-area-inset-left, 0px)); top: calc(8px + var(--sat, 0px)); display: flex; flex-wrap: wrap; gap: 6px; max-width: calc(100vw - 190px - env(safe-area-inset-left, 0px)); pointer-events: auto; }      /* clear of the wordmark at the top right */
#orKitBar[hidden], #orKit[hidden] { display: none; }
#orKitBar button { min-height: 44px; min-width: 44px; padding: 0 12px; border-radius: 20px; border: 1px solid var(--line, rgba(255,255,255,.16)); background: var(--glass, rgba(12,14,18,.74)); color: var(--ink, #f4f4f2); font: 500 14px/1 'Inter Tight', system-ui, sans-serif; backdrop-filter: blur(10px); }
#orKitBar button.on { background: #f4f4f2; color: #0b0d10; }
/* a phone held sideways: the top of the picture shows the patient's hands and the rings for the probe and the cuff, so while a case runs the bar is one row along the bottom, left of the case panel (the walking sticks are hidden during a case), and the card for what you hold rises above it (world.css .hheld) */
@media (max-height: 600px) and (min-width: 821px) { body[data-case] #orKitBar { top: auto; bottom: calc(8px + var(--sab, 0px)); left: calc(10px + env(safe-area-inset-left, 0px)); flex-wrap: nowrap; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; max-width: calc(100vw - min(400px, 46vw) - 36px - env(safe-area-inset-left, 0px)); } body[data-case] #orKitBar::-webkit-scrollbar { display: none; } body[data-case] #orKitBar button { flex: none; padding: 0 10px; font-size: 13.5px; white-space: nowrap; } body[data-case]:has(#orKitBar:not([hidden])) .hheld { bottom: calc(14px + 52px + var(--sab, 0px)); } }
/* a phone held upright: one row that scrolls sideways, so it never wraps down over the monitor; the menu button keeps the top right */
@media (max-width: 820px) { #orKitBar { flex-wrap: nowrap; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; max-width: calc(100vw - 84px - env(safe-area-inset-left, 0px)); padding-right: 2px; } #orKitBar::-webkit-scrollbar { display: none; } #orKitBar button { flex: none; padding: 0 10px; font-size: 13.5px; white-space: nowrap; } }
#orKit { position: fixed; z-index: 6; right: calc(8px + env(safe-area-inset-right, 0px)); top: calc(8px + var(--sat, 0px)); bottom: calc(8px + var(--sab, 0px)); width: min(400px, calc(100vw - 16px)); display: flex; flex-direction: column; border-radius: 18px; background: rgba(12,14,18,.92); color: var(--ink, #f4f4f2); font: 400 14.5px/1.35 'Inter Tight', system-ui, sans-serif; box-shadow: 0 10px 40px rgba(0,0,0,.4); backdrop-filter: blur(12px); }
@media (max-aspect-ratio: 1/1) { #orKit { left: calc(8px + env(safe-area-inset-left, 0px)); width: auto; top: auto; height: min(64vh, calc(100vh - 80px)); } }
#orKit header { display: flex; align-items: center; gap: 6px; padding: 8px 8px 6px; border-bottom: 1px solid var(--line, rgba(255,255,255,.16)); }
#orKit nav { display: flex; gap: 4px; overflow-x: auto; flex: 1; scrollbar-width: none; }
#orKit nav button, #orKit .x { min-height: 44px; padding: 0 11px; border-radius: 12px; border: 0; background: transparent; color: var(--dim, #a4a8b0); font: 500 14px/1 'Inter Tight', system-ui, sans-serif; white-space: nowrap; }
#orKit nav button.on { background: rgba(255,255,255,.12); color: var(--ink, #f4f4f2); }
#orKit .x { flex: none; min-width: 44px; color: var(--ink, #f4f4f2); font-size: 20px; }
#orKit .okb { flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; padding: 8px 12px 14px; }
#orKit h4 { margin: 12px 0 6px; font: 600 11.5px/1.2 'Inter Tight', system-ui, sans-serif; letter-spacing: .1em; text-transform: uppercase; color: var(--dim, #a4a8b0); }
#orKit .r { display: grid; grid-template-columns: 1fr 44px 76px 44px; align-items: center; gap: 6px; min-height: 48px; }
#orKit .r b { font-weight: 500; } #orKit .r output { text-align: center; font: 500 15px/1 ui-monospace, 'SF Mono', Menlo, monospace; }
#orKit button.s, #orKit button.big, #orKit button.it, #orKit .seg button { min-height: 44px; min-width: 44px; border-radius: 12px; border: 1px solid var(--line, rgba(255,255,255,.16)); background: rgba(255,255,255,.07); color: var(--ink, #f4f4f2); font: 500 16px/1 'Inter Tight', system-ui, sans-serif; touch-action: manipulation; }
#orKit button.big { width: 100%; margin: 6px 0; font-size: 15px; padding: 10px 12px; text-align: left; } #orKit button.big.hot { background: #2c6e49; border-color: #3fa26a; }
#orKit button.big[data-hold] { text-align: center; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; } #orKit button.big.held { background: #f4f4f2; color: #0b0d10; }
#orKit .seg { display: flex; gap: 6px; flex-wrap: wrap; margin: 4px 0; } #orKit .seg button { flex: 1; font-size: 14px; padding: 0 8px; } #orKit .seg button.on { background: #f4f4f2; color: #0b0d10; }
#orKit .live { margin: 4px 0; padding: 8px 10px; border-radius: 12px; background: rgba(255,255,255,.05); font: 500 13.5px/1.45 ui-monospace, 'SF Mono', Menlo, monospace; }
#orKit .fine { color: var(--dim, #a4a8b0); font-size: 12.5px; margin: 6px 0; }
#orKit ol.ck { list-style: none; margin: 0; padding: 0; } #orKit ol.ck li { display: grid; grid-template-columns: 26px 1fr; gap: 6px; padding: 8px 0; border-bottom: 1px solid rgba(255,255,255,.07); }
#orKit ol.ck li > i { font: 600 13px/1.6 ui-monospace, Menlo, monospace; color: var(--dim, #a4a8b0); font-style: normal; } #orKit ol.ck li.done > i { color: #c6f36b; }
#orKit ol.ck button { margin-top: 6px; min-height: 40px; padding: 0 14px; border-radius: 11px; border: 1px solid var(--line, rgba(255,255,255,.16)); background: rgba(255,255,255,.07); color: var(--ink, #f4f4f2); font: 500 14px/1 'Inter Tight', system-ui, sans-serif; }
#orKit ol.ck li.done button { border-color: #c6f36b; color: #c6f36b; } #orKit ol.ck .find { display: block; color: var(--dim, #a4a8b0); font-size: 12.5px; margin-top: 4px; } #orKit ol.ck .find.no { color: var(--miss, #ff8a6b); }
#orKit button.it { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 8px; margin: 5px 0; padding: 8px 12px; text-align: left; font-size: 14.5px; } #orKit button.it.on { border-color: #c6f36b; } #orKit button.it.on::after { content: 'taken'; color: #c6f36b; font-size: 12px; }
#orKit .okt { font-style: normal; font-size: 10.5px; letter-spacing: .04em; padding: 2px 6px; border-radius: 6px; margin-left: 6px; white-space: nowrap; } #orKit .okt.s { background: rgba(198,243,107,.16); color: #c6f36b; } #orKit .okt.a { background: rgba(255,255,255,.1); color: #c9ccd2; } #orKit .okt.f { background: rgba(255,138,107,.16); color: #ff8a6b; }
#orKit form.dose { display: grid; grid-template-columns: 1fr 86px; gap: 6px; margin: 8px 0; } #orKit form.dose input, #orKit form.dose select { min-height: 44px; border-radius: 11px; border: 1px solid var(--line, rgba(255,255,255,.16)); background: rgba(255,255,255,.06); color: var(--ink, #f4f4f2); font: 500 16px/1 'Inter Tight', system-ui, sans-serif; padding: 0 10px; } #orKit form.dose button { grid-column: 1 / -1; }
/* the drug drawer (js/drug_drawer.js) wants room: on a phone held sideways it spans the screen above the bar; held upright it rises higher */
@media (max-height: 600px) and (min-width: 821px) { body[data-case] #orKit[data-tab="drugs"] { left: calc(8px + env(safe-area-inset-left, 0px)); width: auto; bottom: calc(60px + var(--sab, 0px)); } body[data-case] #orKit[data-tab="drugs"] header { padding-top: 4px; padding-bottom: 4px; } body[data-case] #orKit[data-tab="drugs"] .okb { padding-top: 6px; padding-bottom: 8px; } }
@media (max-aspect-ratio: 1/1) { #orKit[data-tab="drugs"] { height: min(74vh, calc(100vh - 72px)); } }
#orKit .say { margin: 6px 0 0; padding: 8px 10px; border-left: 3px solid #c6f36b; background: rgba(255,255,255,.04); border-radius: 8px; font-size: 13.5px; } #orKit .say.no { border-color: #ff8a6b; }
`;

export async function mountOrKitUI({ world, hands, periop, machine }) {
  const M = machine.api, DATA = M.data || {}, st = document.createElement('style'); st.id = 'orKitStyle'; st.textContent = CSS; document.head.append(st);
  const bar = document.createElement('div'); bar.id = 'orKitBar'; bar.hidden = true; bar.setAttribute('aria-label', 'Machine and carts');
  bar.innerHTML = TABS.map(([k, n]) => `<button type="button" data-ok="${k}">${n}</button>`).join('');
  const sheet = document.createElement('section'); sheet.id = 'orKit'; sheet.hidden = true; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'Machine and carts');
  sheet.innerHTML = `<header><nav>${TABS.map(([k, n]) => `<button type="button" data-tab="${k}">${n}</button>`).join('')}</nav><button type="button" class="x" data-close aria-label="Close">×</button></header><div class="okb"></div><p class="say" hidden></p>`;
  document.body.append(bar, sheet);
  const body = sheet.querySelector('.okb'), sayEl = sheet.querySelector('.say');
  let pressing = false; sheet.addEventListener('pointerdown', () => { pressing = true; }, true); addEventListener('pointerup', () => { pressing = false; }, true); addEventListener('pointercancel', () => { pressing = false; }, true);
  let ctx = null, C = null, tab = 'machine', agentUI = null, dirtyT = 0, wantPaint = false, held = null, things = [];
  const snap = () => C.runner.snapshot();
  const drawer = makeDrawer({ getC: () => C }); st.textContent += DRAWER_CSS;
  const said = (r) => { if (!r || !r.say) return; sayEl.hidden = false; sayEl.textContent = r.say; sayEl.classList.toggle('no', r.ok === false); };

  // ------------------------------------------------------------------ what each tab shows
  const num = (v, d = 1) => (Number.isFinite(+v) ? (+v).toFixed(d) : '–');
  const row = (label, key, value) => `<div class="r"><b>${label}</b><button type="button" class="s" data-step="${key}" data-d="-1" aria-label="Less ${esc(label)}">−</button><output>${value}</output><button type="button" class="s" data-step="${key}" data-d="1" aria-label="More ${esc(label)}">+</button></div>`;
  function machineHTML() { const s = snap(), a = M.agent(), ag = agentUI || a.agent, fgf = (+s.o2Flow) + (+s.airFlow) + (+s.n2oFlow), mode = +s.ventMode;
    return `<h4>Flowmeters</h4>${row('O₂', 'o2', num(s.o2Flow) + ' L')}${row('Air', 'air', num(s.airFlow) + ' L')}${row('N₂O', 'n2o', num(s.n2oFlow) + ' L')}
      <div class="live">Fresh gas ${num(fgf)} L/min · inspired O₂ ${Math.round(+s.fio2 * 100)}%</div>
      <button type="button" class="big${M.flushing ? ' held' : ''}" data-hold="flush">Press and hold: O₂ flush</button>
      <h4>Vaporizer</h4><div class="seg">${['Sevoflurane', 'Isoflurane', 'Desflurane'].map((n) => `<button type="button" data-agent="${n}" class="${n === ag ? 'on' : ''}">${({ Sevoflurane: 'Sevo', Isoflurane: 'Iso', Desflurane: 'Des' })[n]}${a.agent === n && a.dial > 0 ? ' ' + a.dial + '%' : ''}</button>`).join('')}</div>
      ${row(ag, 'dial', ag === a.agent ? (a.dial > 0 ? a.dial + '%' : 'off') : 'off')}<div class="seg"><button type="button" data-agentoff>Vaporizer off</button></div>
      <h4>Breathing system</h4><div class="seg"><button type="button" data-mode="0" class="${mode === 0 ? 'on' : ''}">BAG</button><button type="button" data-mode="1" class="${mode === 1 ? 'on' : ''}">VENT · volume</button><button type="button" data-mode="2" class="${mode === 2 ? 'on' : ''}">VENT · pressure</button></div>
      ${row('APL valve', 'apl', M.apl() <= 1 ? 'SP' : Math.round(M.apl()))}${row('Vt mL', 'tv', Math.round(s.ventSetTV))}${row('Rate', 'rr', Math.round(s.ventSetRR))}${row('PEEP', 'peep', Math.round(s.ventSetPeep))}${row('Pinsp', 'pi', Math.round(s.ventSetPressure))}
      <p class="fine">The same controls are on the machine itself: from the Machine place, drag a knob or dial sideways, or tap it and use − and +; hold the green flush button. Nitrous oxide here only dilutes the oxygen: the simulator gives it no anesthetic effect. Desflurane has no vaporizer on this machine's model. The flush (35 L/min added while held) and the knob steps are engineering assumptions ${tag('engineering assumption')}.</p>`; }
  function checkHTML() { const sum = M.checkoutSummary(), src = (DATA.checkout || {}).source || {};
    return `<p class="fine">${sum.done} of ${sum.of} done${sum.inductionAt != null ? `, ${sum.beforeInduction} before induction` : ''}. Items: ${esc(src.title || '2008 ASA pre-anesthesia checkout')} ${tag('sourced')}. What each shows here ${tag('engineering assumption')}: the simulation has no machine faults. Scoring is a proposal, unreviewed ${tag('needs faculty')}.</p>
      <ol class="ck">${M.items().map((q) => { const c = M.checked(q.id); return `<li class="${c ? 'done' : ''}"><i>${q.n}</i><div>${esc(q.text)} <span class="fine">(${esc(q.when)})</span><br><button type="button" data-check="${q.id}">${c ? 'Done ✓ check again' : q.id === 'c12' ? 'Test' : q.id === 'c14' ? 'Document' : q.id === 'c15' ? 'Confirm' : 'Check'}</button>${c && c.say ? `<span class="find">${esc(c.say)}</span>` : ''}</div></li>`; }).join('')}</ol>`; }
  function bagHTML() { const s = snap(), last = M.lastBreath(), ep = M.episode(), masked = M.masked;
    return `${s.airwayDevice === 'intubated' ? '<p class="fine">The tube is in: hand ventilation through a tube is not in this simulation yet. Use the ventilator.</p>' : masked ? '<button type="button" class="big" data-maskoff>Take the mask off</button>' : '<button type="button" class="big hot" data-maskon>Mask on the face (circuit, seal held)</button>'}
      <button type="button" class="big${M.squeezing ? ' held' : ''}" data-hold="squeeze">Press and hold: squeeze the bag</button>
      <div class="live" style="min-height: 7.4em">Airway: ${s.airwayDevice === 'intubated' ? 'tube in' : masked ? 'mask on the face, on the circuit' : 'nothing on the face'} · selector ${+s.ventMode === 0 ? 'BAG' : 'VENT'} · APL ${M.apl() <= 1 ? 'SP' : Math.round(M.apl()) + ' cmH2O'}<br>Fresh gas O₂ ${num(s.o2Flow)} air ${num(s.airFlow)} N₂O ${num(s.n2oFlow)} · inspired O₂ ${Math.round(+s.fio2 * 100)}%<br>${C.mon.spo2 ? `SpO₂ ${Math.round(C.disp && Number.isFinite(C.disp.spo2) ? C.disp.spo2 : s.spo2)}%` : 'SpO₂ —'}${s.capnogramPresent ? ` · EtCO₂ ${Math.round(s.etco2)}` : ''}${ep ? `<br>Bagging about ${Math.round(ep.rate)}/min, ${Math.round(ep.tv)} mL a breath` : ''}${last ? `<br>Last squeeze: ${Math.round(last.ml)} mL, ${Math.round(last.delivered)} mL to the patient, peak ${Math.round(last.peak)} cmH2O` : ''}</div>
      ${row('APL valve', 'apl', M.apl() <= 1 ? 'SP' : Math.round(M.apl()))}${row('O₂', 'o2', num(s.o2Flow) + ' L')}<div class="seg"><button type="button" data-mode="0" class="${+s.ventMode === 0 ? 'on' : ''}">BAG</button><button type="button" data-mode="1" class="${+s.ventMode !== 0 ? 'on' : ''}">VENT</button></div>
      <p class="fine">Pre-oxygenation: put the mask on and turn the oxygen up; the case's step "Mask on, 100% oxygen" is recorded when the flowmeters give oxygen only at ${(DATA.bag || {}).preoxO2LPerMin || 10} L/min or more (the app's own pre-oxygenation flow; needs faculty). Each squeeze is ${(DATA.bag || {}).squeezeMlPerSecond || 600} mL for each second held ${tag('engineering assumption')}; the valve decides how much reaches the patient, and two or more squeezes in a row become the simulator's own mask ventilation at the rate and size you give (js/cases.js). Mask leak is not modeled. The self-inflating bag is in the emergency cart; ventilating with it is not modeled separately.</p>`; }
  function airwayHTML() { const A = DATA.airwayCart || { items: [] }, groups = [...new Set(A.items.map((q) => q.group))];
    return `<p class="fine">${esc(A.note || '')}</p>${groups.map((g) => `<h4>${esc(g)}</h4>${A.items.filter((q) => q.group === g).map((q) => `<button type="button" class="it${M.picked('airway', q.id) ? ' on' : ''}" data-pick="airway:${q.id}"><span>${esc(q.name)}${tag(q.label)}</span></button>`).join('')}`).join('')}
      <p class="fine">${esc(A.rubricLink || '')}</p><p class="fine">The case's own steps: airway equipment ${C.done.airwaykit ? 'checked ✓' : 'not yet checked'}; suction ${C.done.suction ? 'on ✓' : 'not yet on'}.</p>`; }
  const benchOf = () => ((periop.kits || []).find((k) => k.name === 'drugs') || {}).bench;      // the cart top with the vials and syringes (js/drug_bench.js)
  const drugsHTML = () => drawer.html();      // the drug drawer: js/drug_drawer.js
  function emergencyHTML() { const E = DATA.emergencyCart || { groups: [] }, drugs = E.groups.flatMap((g) => g.items.filter((q) => q.does === 'draw').map((q) => ({ ...q, group: g })));
    const item = (q) => `<button type="button" class="it${M.picked('emergency', q.id) ? ' on' : ''}" data-pick="emergency:${q.id}"><span>${esc(q.name)}${q.tagHtml || ''} <span class="fine">${q.does === 'draw' ? (C.shelf.get(q.drug) && C.shelf.get(q.drug).tier !== 'refused' ? 'draw up' : 'not on this shelf') : esc(q.does)}</span></span></button>`;
    // the cart's drugs first, each from its own drawer of the cart (named beside it), so a drug is not below the airway kit
    return `<p class="fine">${esc(E.note || '')}</p>${drugs.length ? `<h4>Drugs on this cart</h4>${drugs.map((q) => item({ ...q, name: `${q.name} · ${q.group.title}`, tagHtml: tag(q.group.label) })).join('')}` : ''}${E.groups.map((g) => `<h4>${esc(g.title)} ${tag(g.label)}</h4>${g.items.filter((q) => q.does !== 'draw').map(item).join('')}<p class="fine">${esc(g.source)}</p>`).join('')}`; }
  const HTML = { machine: machineHTML, check: checkHTML, bag: bagHTML, airway: airwayHTML, drugs: drugsHTML, emergency: emergencyHTML };
  function paint() { wantPaint = false; if (sheet.hidden || !C) return; const a = document.activeElement; if (a && sheet.contains(a) && /^(INPUT|SELECT)$/.test(a.tagName)) return; const y = body.scrollTop, same = body.dataset.tab === tab;
    try { body.innerHTML = HTML[tab](); } catch (e) { body.innerHTML = `<p class="fine">${esc(e.message)}</p>`; } body.dataset.tab = tab; sheet.dataset.tab = tab; body.scrollTop = same ? y : 0;
    sheet.querySelectorAll('nav [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab)); bar.querySelectorAll('[data-ok]').forEach((b) => b.classList.toggle('on', !sheet.hidden && b.dataset.ok === tab)); }
  /** The readings change under a still sheet: only the live boxes and the values are rewritten, never the buttons, so a tap that
   *  has begun is never lost to a repaint (a tap is a press and a release on the SAME element). */
  function refresh() { if (sheet.hidden || !C || body.dataset.tab !== tab) return; const t = document.createElement('div'); try { t.innerHTML = HTML[tab](); } catch (e) { return; }
    for (const sel of ['.live', 'output', '.okt']) { const a = body.querySelectorAll(sel), b = t.querySelectorAll(sel); if (a.length !== b.length) { if (!pressing) paint(); return; } a.forEach((el, i) => { if (el.innerHTML !== b[i].innerHTML) el.innerHTML = b[i].innerHTML; }); } }
  function open(t = tab) { if (!C) return; tab = TABS.some(([k]) => k === t) ? t : 'machine'; sheet.hidden = false; sayEl.hidden = true; paint(); }
  function close() { sheet.hidden = true; drawer.reset();      // the drawer opens on its tiles next time, never on a dose half entered
    bar.querySelectorAll('[data-ok]').forEach((b) => b.classList.remove('on')); }
  M.openSheet = open;
  M.on(() => { wantPaint = true; });

  // ------------------------------------------------------------------ input
  bar.addEventListener('click', (e) => { const b = e.target.closest('[data-ok]'); if (!b) return; if (!sheet.hidden && tab === b.dataset.ok) close(); else open(b.dataset.ok); });
  const STEP = { tv: ['setTidalVolume', 50, 50, 1500], rr: ['setRespiratoryRate', 1, 4, 40], peep: ['setPeep', 1, 0, 20], pi: ['setPressureAbovePeep', 1, 5, 40] }, SNAPK = { tv: 'ventSetTV', rr: 'ventSetRR', peep: 'ventSetPeep', pi: 'ventSetPressure' };
  sheet.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !C) return; const d = b.dataset; let r = null;
    if ('close' in d) return close(); if (d.tab) { tab = d.tab; sayEl.hidden = true; return paint(); }
    if (tab === 'drugs' && b.closest('.ddw')) { const q = drawer.handle(b); if (!q) return; if (q.done) return drew(q); if (q.r) said(q.r); else if (q.act === 'pick' || q.act === 'back') sayEl.hidden = true; return paint(); }
    if (d.step) { const k = d.step, dir = +d.d; if (k === 'o2' || k === 'air' || k === 'n2o') r = M.stepFlow(k, dir); else if (k === 'dial') r = M.stepDial(agentUI || M.agent().agent, dir); else if (k === 'apl') r = M.stepApl(dir); else if (STEP[k]) { const [key, by, lo, hi] = STEP[k], cur = +snap()[SNAPK[k]] || 0; r = M.setVent({ [key]: Math.min(hi, Math.max(lo, Math.round((cur + dir * by) / by) * by)) }); } }
    else if (d.agent) { agentUI = d.agent; }
    else if ('agentoff' in d) { const a = M.agent(); r = M.setDial(a.agent, 0); }
    else if (d.mode != null) r = M.setMode(+d.mode);
    else if (d.check) { const q = M.check(d.check); if (q && q.ok) { const c = M.checked(d.check); if (c) c.say = q.shows; } r = q ? { ok: q.ok, say: q.shows } : null; }
    else if ('maskon' in d) r = M.maskOn(); else if ('maskoff' in d) r = M.maskOff();
    else if (d.pick) { const [cart, id] = d.pick.split(':'); r = pick(cart, id); }
    else return;
    if (r) said(r); paint(); });
  /** A syringe was drawn up or given from the drawer: the case's own reply is said, and the drawer closes so the room is seen
   *  (the hands draw it up and label it on the worktop, js/kit_drugs.js; the monitor shows what the drug does). */
  function drew(q) { ctx.syringes(); ctx.dirty(); said(q.r); if (q.drawn) M.pick('drugs', { id: 'draw:' + q.name, name: `${q.name} drawn up: ${q.drawn.syringe ? q.drawn.syringe.label : ''}` });
    if (q.r && q.r.say && world.toast) world.toast(esc(q.r.say), 4); close(); }
  addEventListener('keydown', (e) => { if (sheet.hidden || tab !== 'drugs' || !C || e.metaKey || e.ctrlKey || e.altKey || (e.target.closest && e.target.closest('input, textarea, select'))) return; if (drawer.keydown(e)) { e.preventDefault(); e.stopImmediatePropagation(); paint(); } }, true);      // a computer's keyboard on the open dose pad (capture: the room's own number keys change where you stand)
  // the two buttons you hold: pressed on the button, let go anywhere (the sheet repaints while you hold)
  sheet.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-hold]'); if (!b || !C) return; e.preventDefault(); held = b.dataset.hold; b.classList.add('held'); const r = held === 'flush' ? M.flushStart() : M.squeezeStart(); if (r && r.ok === false) { said(r); held = null; b.classList.remove('held'); } });
  const letGo = () => { if (!held) return; const h = held; held = null; const r = h === 'flush' ? M.flushEnd() : M.squeezeEnd(); if (r && r.say) said(r); wantPaint = true; };
  addEventListener('pointerup', letGo); addEventListener('pointercancel', letGo); addEventListener('blur', letGo);
  sheet.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });

  function pick(cart, id) { if (cart === 'airway') { const it = ((DATA.airwayCart || {}).items || []).find((q) => q.id === id); if (!it) return null; M.pick('airway', it);
      if (it.kind === 'suction' && !C.done.suction) { C.act('suction'); ctx.dirty(); }
      const A = (DATA.airwayCart || {}).items || [], has = (kind) => A.some((q) => q.kind === kind && M.picked('airway', q.id));
      if (!C.done.airwaykit && has('blade') && has('tube') && has('stylet') && has('syringe')) { const r = C.act('airwaykit'); ctx.dirty(); return r; }
      return { ok: true, say: `${it.name}: taken. Recorded; the simulation does not model it.` }; }
    if (cart === 'emergency') { let it = null; for (const g of (DATA.emergencyCart || {}).groups || []) { it = g.items.find((q) => q.id === id) || it; } if (!it) return null;
      if (it.does === 'draw') { const sh = C.shelf.get(it.drug); M.pick('emergency', it, 'opened in the drug drawer'); if (sh && sh.tier !== 'refused') { drawer.pick(it.drug); tab = 'drugs'; return { ok: true, say: `${it.drug}: choose the dose and draw it up.` }; } return { ok: false, say: `${it.drug} is not on this room's shelf.` }; }
      M.pick('emergency', it); return { ok: true, say: `${it.name}: ${it.does}.` }; }
    return null; }

  // ------------------------------------------------------------------ the carts in the room
  /** In a headset a cart's drawers (flat sheets of the page) cannot be shown. Say so, and say where the drugs are: laid out on the drug cart beside the machine. */
  function xrCart(name) { const bn = benchOf(); if (bn && !bn.opened) bn.open(); hands.say(`${name}'s drawers are not built for the headset yet. The vials, syringes and labels are on the small cart to the right of the anesthesia machine.`); }
  function cartThings() { const cl = ctx.clinical, room = ctx.room, P = cl && cl.pieces ? Object.entries(cl.pieces) : [], find = (re) => (P.find(([n, k]) => re.test(n) && k.userData.room === room) || [])[1];
    const sup = find(/^eq_supply_cart/), em = find(/^eq_emergency_cart/), m = ctx.machine;
    if (sup) things.push(hands.add({ id: 'cart:airway', group: 'case', kind: 'press', obj: sup, reach: 3.0, whileHolding: false, label: 'Airway cart', verb: 'Open it', use: () => (world.xrOn ? xrCart('The airway cart') : open('airway')) }));
    if (em) things.push(hands.add({ id: 'cart:emergency', group: 'case', kind: 'press', obj: em, reach: 3.8, whileHolding: false, label: 'Emergency cart: difficult airway, code, MH', verb: 'Open it', use: () => (world.xrOn ? xrCart('The emergency cart') : open('emergency')) }));
    if (m) { const at = new THREE.Vector3(0.4, 0.66, 0.3); things.push(hands.add({ id: 'cart:drugs', group: 'case', kind: 'press', at: () => m.localToWorld(at.clone()), pad: 0.12, reach: 1.8, whileHolding: false, label: 'Drug drawer', verb: 'Open it', use: () => { const bn = benchOf(); if (world.xrOn && bn) bn.open(); else open('drugs'); } })); } }      // in a headset the flat sheet cannot be seen: the drawer lays the cart top out instead

  const kit = { name: 'orKitUI', open, close, get tab() { return tab; },
    begin(c) { ctx = c; C = c.C; if (!C) return; periop.orKit = kit; tab = 'machine'; drawer.reset(); agentUI = null; things = []; cartThings(); },
    end() { for (const t of things) hands.remove(t.id); things = []; close(); bar.hidden = true; ctx = null; C = null; held = null; },
    update(dt) { if (!C || !ctx) return; const hud = document.getElementById('caseHud'), show = !!(ctx.run && ctx.run.started && hud && !hud.hidden); if (bar.hidden === show) bar.hidden = !show; if (!show && !sheet.hidden) close();
      dirtyT += dt; if (!sheet.hidden && !held && !pressing) { if (wantPaint) { dirtyT = 0; paint(); } else if (dirtyT > 0.4) { dirtyT = 0; refresh(); } } },
    state() { return { open: !sheet.hidden, tab, bar: !bar.hidden, drawer: drawer.state() }; } };
  periop.orKit = kit;
  return kit;
}
