/** Within reach, out of the picture: a row of buttons for the things you could pick up from where you stand but cannot see.
 *
 *  On a phone held upright the picture from the head of the bed shows the patient's face and little else: the mask, the
 *  laryngoscope, the tube, the syringe, the oximeter probe and the cuff all lie beside the head or on the chest, within an
 *  arm's reach and outside the frame (measured 1 Dec 2026: every one of them off the 390 px wide picture). A tap on a button
 *  here is the same as a tap on the thing (js/hands.js take): it comes to your hand, and you put it on the ring you can see.
 *  Nothing appears here that you can see and tap in the picture, or that is out of reach, or while your hands are full.
 */
const CSS = `
#reachBar { position: fixed; z-index: 5; left: calc(8px + env(safe-area-inset-left, 0px)); top: calc(56px + var(--sat, 0px)); display: flex; align-items: center; gap: 6px; max-width: calc(100vw - 16px - env(safe-area-inset-left, 0px)); overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; pointer-events: auto; }
#reachBar::-webkit-scrollbar { display: none; } #reachBar[hidden] { display: none; }
#reachBar small { flex: none; font: 600 10.5px/1.1 'Inter Tight', system-ui, sans-serif; letter-spacing: .08em; text-transform: uppercase; color: var(--dim, #b9c0c4); background: var(--glass, rgba(12,14,18,.74)); padding: 6px 8px; border-radius: 10px; }
#reachBar button[data-hold] { touch-action: none; user-select: none; -webkit-user-select: none; }
#reachBar button { flex: none; min-height: 44px; padding: 0 12px; border-radius: 22px; border: 1px solid var(--line, rgba(255,255,255,.16)); background: var(--glass, rgba(12,14,18,.74)); color: var(--ink, #f4f4f2); font: 500 13.5px/1 'Inter Tight', system-ui, sans-serif; white-space: nowrap; backdrop-filter: blur(10px); }
/* a phone held upright: along the bottom of the picture, just above the case sheet (at the top it lay over things in the picture and took their taps: or_monitors_check, 1 Dec) */
@media (max-width: 820px) { body[data-case] #reachBar { top: auto; bottom: calc(var(--sheet, 56%) + 38px + var(--sab, 0px)); } body[data-case]:has(#reachBar:not([hidden])) #world .soundcap, body[data-case]:has(#reachBar:not([hidden])) #world .prompt { bottom: calc(var(--sheet, 56%) + 92px + var(--sab, 0px)); } body[data-case]:has(#reachBar:not([hidden])) .hheld { bottom: calc(var(--sheet, 56%) + 90px + var(--sab, 0px)); } }      /* above the vitals row (js/vitals_strip.js); the sound caption, the prompt and the card for what you hold rise above the row while it shows */
/* a phone held sideways: above the machine bar at the bottom, left of the case panel (the top of the picture is the patient's hands) */
@media (max-height: 600px) and (min-width: 821px) { #reachBar { top: auto; bottom: calc(58px + var(--sab, 0px)); left: calc(10px + env(safe-area-inset-left, 0px)); max-width: calc(100vw - min(400px, 46vw) - 36px - env(safe-area-inset-left, 0px)); } }
`;
const ARM = 1.05;      // meters: an arm's length. The hands' own reach is more generous (a step and a stretch, up to 1.6 m); with that, the row at the machine listed everything at the head of the bed and lay over the APL valve (or_machine_check, 1 Dec)
export function mountReachBar({ world, hands, periop = null }) {
  /** Your hands are on the syringe task (drawing up, labeling, at the port): the row would lie where they are drawn and take the plunger's taps (hands_check, 1 Dec). */
  const handsBusy = () => { try { const k = periop && periop.kits.find((q) => q.name === 'drugs'), st = k && k.show && k.show.state(); return !!st && !!st.stage && st.stage !== 'none'; } catch (e) { return false; } };
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const bar = document.createElement('div'); bar.id = 'reachBar'; bar.hidden = true; bar.setAttribute('aria-label', 'Within reach, out of the picture'); (document.getElementById('world') || document.body).appendChild(bar);
  let ctx = null, sig = '', t = 0; const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  // a tap on a button is a tap on the thing; a button for a thing you press and hold (the bag, the cuff's syringe) is pressed and held
  let holding = null; const endHold = () => { if (!holding) return; const th = holding; holding = null; th.end && th.end(); sig = ''; };
  bar.addEventListener('pointerdown', (e) => { const b = e.target.closest('button[data-hold]'); if (!b || !ctx) return; const th = hands.things.get(b.dataset.id); if (!th) return; const no = th.why && th.why(hands.held); if (no) { hands.say(no); return; } e.preventDefault(); holding = th; th.start && th.start(hands.held); });
  addEventListener('pointerup', endHold); addEventListener('pointercancel', endHold); addEventListener('blur', endHold); bar.addEventListener('contextmenu', (e) => e.preventDefault());
  bar.addEventListener('click', (e) => { const b = e.target.closest('button[data-id]'); if (!b || !ctx || b.dataset.hold != null) return; hands.use(b.dataset.id); sig = ''; draw(); });
  function offPicture(w) { const ins = world.insets || { l: 0, t: 0, r: 0, b: 0 }, m = 14; if (!w.front || w.x < (ins.l || 0) + m || w.x > innerWidth - (ins.r || 0) - m || w.y < (ins.t || 0) + m || w.y > innerHeight - (ins.b || 0) - m) return true; for (const [dx, dy] of [[0, 0], [0, 18], [0, -18], [18, 0], [-18, 0]]) { const e = document.elementFromPoint(w.x + dx, w.y + dy); if (e && e.tagName !== 'CANVAS') return true; } return false; }      /* a finger's width round it too: a ring whose middle is two pixels clear of the card for what you hold cannot be tapped (the V5 site on an upright phone, 1 Dec: the tap fell on "Put it back") */      /* in the picture but under a control (the machine bar, the menu button, or this row itself): a tap there would never reach it. A thing under this row used to count as in the picture: it was then offered and withdrawn by turns, four times a second (the ECG leads' sites on an upright phone, 1 Dec) */
  /** Empty hands: the things to pick up, press or hold. Something in your hand: the places it can go. Only what is in reach and outside the picture. */
  function draw() { if (!ctx || !world.enabled || handsBusy()) { if (!bar.hidden) { bar.hidden = true; bar.innerHTML = ''; sig = ''; } return; } if (holding) return;
    const held = hands.held, kinds = held ? ['place', 'hold'] : ['take', 'press', 'hold'];
    const list = hands.list('case').filter((w) => w && kinds.includes(w.kind) && w.usable && !w.why && w.dist != null && w.dist <= Math.min(w.reach || 1.5, ARM) && offPicture(w)), s = (held ? held.id : '') + '>' + list.map((w) => w.id + ':' + w.label).join('|');
    if (s === sig) return; sig = s; bar.hidden = !list.length; bar.innerHTML = list.length ? `<small>${held ? 'Put it' : 'In reach'}</small>` + list.map((w) => `<button data-id="${esc(w.id)}"${w.kind === 'hold' ? ' data-hold' : ''}>${esc(String(w.label).split(/[,:(]/)[0].trim())}${w.kind === 'hold' ? ' · hold' : ''}</button>`).join('') : ''; }
  return { name: 'reachBar', begin(c) { ctx = c; sig = ''; }, end() { ctx = null; bar.hidden = true; sig = ''; }, update(dt) { t += dt || 0.016; if (t < 0.25) return; t = 0; draw(); }, state() { return { shown: !bar.hidden, items: [...bar.querySelectorAll('button')].map((b) => b.dataset.id) }; } };
}
