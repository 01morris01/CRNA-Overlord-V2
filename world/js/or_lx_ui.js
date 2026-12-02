/** or_lx_ui.js: the operator's controls for laryngoscopy, on the picture. Used by js/or_tube.js while the blade is in the mouth and
 *  you stand at the head of the bed (the operator's view).
 *
 *  One finger, one control per movement, each with its own finger-sized place and its own live read-out. Nothing here decides
 *  anything: each control reports a movement to js/or_tube.js, which moves the real instrument through the airway model, and
 *  shows back what the instrument then did.
 *
 *    LEFT HAND (the laryngoscope)                                   RIGHT HAND (the tube)
 *      BLADE  drag up: advance along the mouth; down: withdraw        TUBE   drag up: advance; down: withdraw
 *             drag sideways: carry the blade (and the tongue) across  AIM    where the tip is steered: up is toward the patient's
 *      LIFT   drag up: lift along the handle. Dragged DOWN past               front (the top of the picture), sideways is sideways.
 *             nothing it rocks the handle back toward the upper               It stays where you leave it.
 *             teeth (levering): no button offers that; it is a
 *             mistake you can make.
 *    CLOSER LOOK  one button: the picture, already magnified, is magnified further about the blade's tip and the glottis. The picture
 *               changes only when the blade enters the mouth and when this is pressed, never during a drag.
 *    ASSISTANT  one button: external pressure on the larynx, applied by an assistant (labelled as assisted).
 *
 *  LETTING GO. A control you let go of leaves the instrument exactly where it is, held by that hand: its caption says "held".
 *  Nothing springs back. "Put it back" is the card for what you hold (js/hands.js) or drawing the instrument out past the lips.
 *
 *  The gains (how far the instrument moves for a pixel of finger) are in GAIN: engineering choices, not anatomy.
 */
export const GAIN = { bladeMPerPx: 0.0005, sweepMPerPx: 0.00022, liftMPerPx: 0.0003, tubeMPerPx: 0.0009 };
const CSS = `
#lxUI { position: fixed; inset: 0; z-index: 6; pointer-events: none; font: 600 10.5px/1.15 'Inter Tight', system-ui, sans-serif; color: var(--ink, #f4f4f2); }
#lxUI[hidden] { display: none; }
#lxUI .lxp, #lxUI button { position: absolute; pointer-events: auto; touch-action: none; user-select: none; -webkit-user-select: none; box-sizing: border-box; border-radius: 14px; border: 1px solid rgba(255,255,255,.22); background: rgba(12,14,18,.62); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); overflow: hidden; }
#lxUI .lxp.on { border-color: #ffd36a; background: rgba(40,34,14,.7); }
#lxUI .lxp b { position: absolute; left: 0; right: 0; top: 5px; text-align: center; letter-spacing: .08em; font-size: 10.5px; }
#lxUI .lxp i { position: absolute; left: 0; right: 0; bottom: 4px; text-align: center; font-style: normal; font-weight: 500; font-size: 10px; color: var(--dim, #c4cace); font-variant-numeric: tabular-nums; }
#lxUI .lxp u { position: absolute; left: 0; right: 0; top: 19px; text-align: center; text-decoration: none; font-weight: 500; font-size: 9px; white-space: nowrap; color: var(--dim, #c4cace); }
#lxUI .track { position: absolute; left: 50%; top: 34px; bottom: 20px; width: 6px; margin-left: -3px; border-radius: 3px; background: rgba(255,255,255,.14); }
#lxUI .fill { position: absolute; left: 0; right: 0; bottom: 0; border-radius: 3px; background: #7fd1ff; }
#lxUI .knob { position: absolute; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 9px; background: #f4f4f2; box-shadow: 0 0 0 2px rgba(0,0,0,.35); }
#lxUI .lever .fill { background: #ff8a5c; top: 0; bottom: auto; }
#lxUI .zero { position: absolute; left: 22%; right: 22%; height: 2px; background: rgba(255,255,255,.5); }
#lxUI .aim .cross:before, #lxUI .aim .cross:after { content: ''; position: absolute; background: rgba(255,255,255,.16); }
#lxUI .aim .cross:before { left: 50%; top: 20px; bottom: 6px; width: 1px; } #lxUI .aim .cross:after { top: calc(50% + 7px); left: 6px; right: 6px; height: 1px; }
#lxUI button { font: inherit; color: inherit; padding: 0 8px; white-space: nowrap; font-size: 10px; min-height: 44px; text-align: left; line-height: 1.2; }
#lxUI button small { display: block; font-weight: 500; font-size: 9.5px; color: var(--dim, #c4cace); letter-spacing: .04em; text-transform: uppercase; }
#lxUI button[aria-pressed="true"] { border-color: #7fd1ff; background: rgba(14,34,44,.78); }
#lxUI .paused { position: absolute; left: 50%; transform: translateX(-50%); padding: 6px 12px; border-radius: 10px; background: rgba(12,14,18,.8); font-size: 12px; }
`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function mountLxUI({ host = document.body, world }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'lxUI'; el.hidden = true; el.setAttribute('aria-label', 'Laryngoscopy controls'); host.appendChild(el);
  el.innerHTML = `
    <div class="lxp blade" data-pad="blade" role="slider" aria-label="Blade: drag up to advance, down to withdraw, sideways to carry it across"><b>BLADE</b><u>↑ in · ↓ out · ↔</u><div class="track"><div class="fill"></div></div><div class="knob"></div><i></i></div>
    <div class="lxp lift" data-pad="lift" role="slider" aria-label="Lift: drag up to lift along the handle"><b>LIFT</b><u>↑ lift</u><div class="track"><div class="fill"></div></div><div class="zero"></div><div class="knob"></div><i></i></div>
    <div class="lxp tube" data-pad="tube" role="slider" aria-label="Tube: drag up to advance, down to withdraw"><b>TUBE</b><u>↑ in · ↓ out</u><div class="track"><div class="fill"></div></div><div class="knob"></div><i></i></div>
    <div class="lxp aim" data-pad="aim" role="slider" aria-label="Aim the tube's tip: up is toward the patient's front"><b>AIM TIP</b><div class="cross"></div><div class="knob"></div><i></i></div>
    <button data-zoom aria-pressed="false"><small>Magnified picture</small><span>Closer look (magnified): off</span></button>
    <button data-elm aria-pressed="false"><small>Assisted · by an assistant</small><span>Larynx pressure: off</span></button>
    <div class="paused" hidden>Paused: the instruments stay where they are</div>`;
  const pads = Object.fromEntries([...el.querySelectorAll('.lxp')].map((p) => [p.dataset.pad, p])), elm = el.querySelector('[data-elm]'), zoom = el.querySelector('[data-zoom]'), paused = el.querySelector('.paused'), drags = new Map();
  const api = { el, pads, on: { blade: null, lift: null, tube: null, aim: null, elm: null, zoom: null, start: null, end: null }, active: () => [...drags.values()].map((d) => d.pad), enabled: true,
    get shown() { return !el.hidden; },
    show(on) { if (el.hidden === !on) return; el.hidden = !on; if (!on) { for (const [, d] of drags) { pads[d.pad].classList.remove('on'); api.on.end && api.on.end(d.pad); } drags.clear(); } },
    /** Lay the controls out in the open part of the picture (what the case panel and the rows of buttons leave). */
    layout(open) { const { x0, y0, x1, y1 } = open, row = 50, h = y1 - y0 - row, w = x1 - x0, pw = 72, gap = 8, tall = clamp(Math.round((h - 20) * 0.56), 96, 150), low = clamp(h - tall - 20, 84, 118);
      const put = (p, x, y, ww, hh) => { Object.assign(p.style, { left: Math.round(x) + 'px', top: Math.round(y) + 'px', width: Math.round(ww) + 'px', height: Math.round(hh) + 'px' }); };
      put(pads.blade, x0 + 6, y0 + 6, pw, tall); put(pads.lift, x0 + 6, y0 + 6 + tall + gap, pw, low); put(pads.tube, x1 - 6 - pw, y0 + 6, pw, tall); put(pads.aim, x1 - 6 - Math.max(pw, low), y0 + 6 + tall + gap, Math.max(pw, low), low);
      const bw = Math.min(230, (w - 18) / 2); put(zoom, x0 + 6, y1 - row + 3, bw, 44); put(elm, x1 - 6 - bw, y1 - row + 3, bw, 44);      /* the two buttons along the bottom edge, where the picture shows the upper lip and nose: the middle of the picture is the mouth and stays clear */
      paused.style.top = Math.round(y0 + 10) + 'px'; },
    /** Show what the instruments are doing: depth 0..1, sweep -1..1 (toward the patient's left), lift 0..1, lever 0..1, tube cm and limit, aim [-1..1, -1..1]. */
    set(s) { const k = (p) => p.querySelector('.knob'), f = (p) => p.querySelector('.fill'), cap = (p, t) => { const i = p.querySelector('i'); if (i.textContent !== t) i.textContent = t; }, T = (p) => p.querySelector('.track');
      const yOf = (p, v) => { const t = T(p); return t.offsetTop + t.offsetHeight * (1 - clamp(v, 0, 1)); };
      for (const [name, p] of Object.entries(pads)) { const on = !!s[name + 'Shown']; if (p.hidden === on) p.hidden = !on; }
      if (!pads.blade.hidden) { f(pads.blade).style.height = (clamp(s.depth, 0, 1) * 100).toFixed(1) + '%'; k(pads.blade).style.top = yOf(pads.blade, s.depth) + 'px'; k(pads.blade).style.left = (50 - clamp(s.sweep, -1, 1) * 32).toFixed(1) + '%'; cap(pads.blade, s.bladeCaption || ''); }
      if (!pads.lift.hidden) { const t = T(pads.lift), z = t.offsetTop + t.offsetHeight * 0.72, up = t.offsetHeight * 0.72, dn = t.offsetHeight * 0.28, lv = clamp(s.lever, 0, 1), lf = clamp(s.lift, 0, 1); pads.lift.classList.toggle('lever', lv > 0);
        pads.lift.querySelector('.zero').style.top = z + 'px'; const fl = f(pads.lift); if (lv > 0) { fl.style.top = (z - t.offsetTop) + 'px'; fl.style.bottom = 'auto'; fl.style.height = (dn * lv) + 'px'; } else { fl.style.top = 'auto'; fl.style.bottom = (t.offsetHeight - (z - t.offsetTop)) + 'px'; fl.style.height = (up * lf) + 'px'; }
        k(pads.lift).style.top = (lv > 0 ? z + dn * lv : z - up * lf) + 'px'; k(pads.lift).style.left = '50%'; cap(pads.lift, s.liftCaption || ''); }
      if (!pads.tube.hidden) { f(pads.tube).style.height = (clamp(s.tubeFrac, 0, 1) * 100).toFixed(1) + '%'; k(pads.tube).style.top = yOf(pads.tube, s.tubeFrac) + 'px'; k(pads.tube).style.left = '50%'; cap(pads.tube, s.tubeCaption || ''); }
      if (!pads.aim.hidden) { const p = pads.aim, a = s.aim || [0, 0], w = p.clientWidth, h = p.clientHeight, top = 20, bot = 6; k(p).style.left = (w / 2 - clamp(a[0], -1, 1) * (w / 2 - 12)) + 'px'; k(p).style.top = (top + (h - top - bot) / 2 + 7 - clamp(a[1], -1, 1) * ((h - top - bot) / 2 - 10) - 7) + 'px'; cap(p, s.aimCaption || ''); }
      if (elm.hidden === !!s.elmShown) elm.hidden = !s.elmShown; const on = !!s.elm; if ((elm.getAttribute('aria-pressed') === 'true') !== on) { elm.setAttribute('aria-pressed', String(on)); elm.querySelector('span').textContent = 'Larynx pressure: ' + (on ? 'on' : 'off'); }
      { const zo = !!s.zoom; if ((zoom.getAttribute('aria-pressed') === 'true') !== zo) { zoom.setAttribute('aria-pressed', String(zo)); zoom.querySelector('span').textContent = 'Closer look (magnified): ' + (zo ? 'on' : 'off'); } }
      if (paused.hidden === !!s.paused) paused.hidden = !s.paused; },
    /** Where each control is on the glass (CSS px), for checks. */
    rects() { const out = {}; for (const [k, p] of Object.entries({ ...pads, elm, zoom })) { if (p.hidden || el.hidden) continue; const r = p.getBoundingClientRect(); out[k] = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; } return out; },
  };
  el.addEventListener('pointerdown', (e) => { const p = e.target.closest('.lxp'); if (!p || p.hidden || !api.enabled) return; e.preventDefault(); e.stopPropagation(); const pad = p.dataset.pad; if ([...drags.values()].some((d) => d.pad === pad)) return;
    drags.set(e.pointerId, { pad, x: e.clientX, y: e.clientY }); p.classList.add('on'); try { p.setPointerCapture(e.pointerId); } catch (err) { /* a synthetic press has no pointer to capture */ } api.on.start && api.on.start(pad); if (pad === 'aim') aimAt(p, e); });
  const aimAt = (p, e) => { const r = p.getBoundingClientRect(), top = 20, bot = 6, cx = r.left + r.width / 2, cy = r.top + top + (r.height - top - bot) / 2; api.on.aim && api.on.aim(clamp(-(e.clientX - cx) / (r.width / 2 - 12), -1, 1), clamp(-(e.clientY - cy) / ((r.height - top - bot) / 2 - 10), -1, 1)); };
  addEventListener('pointermove', (e) => { const d = drags.get(e.pointerId); if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY; if (!api.enabled) return;
    if (d.pad === 'blade') api.on.blade && api.on.blade(-dy * GAIN.bladeMPerPx, -dx * GAIN.sweepMPerPx); else if (d.pad === 'lift') api.on.lift && api.on.lift(-dy * GAIN.liftMPerPx); else if (d.pad === 'tube') api.on.tube && api.on.tube(-dy * GAIN.tubeMPerPx); else if (d.pad === 'aim') aimAt(pads.aim, e); });
  const up = (e) => { const d = drags.get(e.pointerId); if (!d) return; drags.delete(e.pointerId); pads[d.pad].classList.remove('on'); api.on.end && api.on.end(d.pad); };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  elm.addEventListener('click', (e) => { e.preventDefault(); if (api.enabled && api.on.elm) api.on.elm(); });
  zoom.addEventListener('click', (e) => { e.preventDefault(); if (api.on.zoom) api.on.zoom(); });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  return api;
}
