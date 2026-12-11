/** monitor_big.js: the patient monitor and the ventilator display, enlarged to the whole screen and drawn at the device's own
 *  resolution.
 *
 *  Why: on a phone the room is drawn on the lower-cost graphics at one pixel per CSS pixel, and from the "Monitor" stand the
 *  monitor's screen is about 130 x 115 of those pixels (EMULATED 871 x 553 landscape, 28 Nov 2026), while its picture is drawn at
 *  560 x 500: the numbers come out a few device pixels high, blurred and grainy. Here the same drawing (js/clinical.js
 *  drawMonitor and drawVent, the same engine numbers, the same traces) is made again on canvases sized to the screen times the
 *  device pixel ratio, so every line and digit is sharp.
 *
 *  How you open it: tap (or click) the monitor's or the ventilator's screen in the room. Tap anywhere, the Close button or
 *  Escape closes it. While it covers the screen the room is not drawn (the case keeps running), so it costs less than the room.
 *  Nothing clinical is decided here: it only draws what the case already shows.
 */
import { standby, drawMonitor, drawVent } from './clinical.js';

const MON = { w: 560, h: 500 }, VENT = { w: 320, h: 320 }, ROOMS = ['or', 'endo', 'procedure', 'labor', 'regional'];

export function mountMonitorBig({ world, hands, clinical, layer }) {
  const box = document.createElement('div'); box.className = 'monbig'; box.id = 'monBig'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Patient monitor and ventilator, enlarged');
  box.innerHTML = '<header><b>Patient monitor · Ventilator</b><span>Drawn from the simulated patient. Tap anywhere to close.</span><button type="button" data-close>Close</button></header><div class="screens"><canvas data-k="mon" aria-label="Patient monitor"></canvas><canvas data-k="vent" aria-label="Ventilator display"></canvas></div>';
  layer.append(box);
  const cv = { mon: box.querySelector('[data-k=mon]'), vent: box.querySelector('[data-k=vent]') }, S = {}, api = { open: false, size: null, drawMs: [], things: [] };
  let t = 0, fast = 1, kept = null;

  /** Lay the two screens out in what is left of the screen under the header and inside the safe area, as large as they fit. */
  function layout() {
    const wrap = box.querySelector('.screens'), r = wrap.getBoundingClientRect(), W = Math.max(1, r.width), H = Math.max(1, r.height), gap = 10, dpr = Math.min(3, window.devicePixelRatio || 1);
    const side = W / H > 1.15, k = side ? Math.min((W - gap) / (MON.w + VENT.w * MON.h / VENT.h), H / MON.h) : Math.min(W / MON.w, (H - gap) / (MON.h + VENT.h * MON.w / VENT.w));
    const mw = MON.w * k, mh = MON.h * k, vw = side ? VENT.w * mh / VENT.h : mw, vh = side ? mh : VENT.h * mw / VENT.w; wrap.classList.toggle('side', side);
    for (const [key, w, h, base] of [['mon', mw, mh, MON], ['vent', vw, vh, VENT]]) { const c = cv[key], px = Math.round(w * dpr), py = Math.round(h * dpr); c.style.width = Math.round(w) + 'px'; c.style.height = Math.round(h) + 'px'; if (c.width !== px || c.height !== py) { c.width = px; c.height = py; }
      const g = c.getContext('2d'); S[key] = { c, g, w: base.w, h: base.h, k: px / base.w, ky: py / base.h }; }
    api.size = { css: { mon: [Math.round(mw), Math.round(mh)], vent: [Math.round(vw), Math.round(vh)] }, px: { mon: [cv.mon.width, cv.mon.height], vent: [cv.vent.width, cv.vent.height] }, dpr };
  }
  function draw() {
    const L = clinical() && clinical().live, t0 = performance.now();
    for (const key of ['mon', 'vent']) { const s = S[key]; if (!s) continue; s.g.setTransform(s.k, 0, 0, s.ky, 0, 0);
      if (!L) standby(s, key === 'mon' ? 'PATIENT MONITOR' : 'VENTILATOR'); else if (key === 'mon') drawMonitor(s, L, Math.floor(t * 2) % 2 === 0); else drawVent(s, L); }
    api.drawMs.push(performance.now() - t0); if (api.drawMs.length > 120) api.drawMs.shift();
  }
  function open() { if (api.open) return; api.open = true; armed = false; box.hidden = false; kept = document.activeElement; world.covered = true; layout(); draw(); fast = 0; box.querySelector('[data-close]').focus({ preventScroll: true }); }
  function close() { if (!api.open) return; api.open = false; box.hidden = true; world.covered = false; if (kept && kept.focus) try { kept.focus({ preventScroll: true }); } catch { /* gone */ } }
  // closes on a tap that began on it: the click a browser makes after the tap that opened it (on the room's picture) must not shut it again
  let armed = false; box.addEventListener('pointerdown', () => { armed = true; }); box.addEventListener('click', (e) => { if (armed || e.target.closest('[data-close]')) close(); armed = false; });
  addEventListener('keydown', (e) => { if (api.open && (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); close(); } });
  addEventListener('resize', () => { if (api.open) { layout(); draw(); } });
  // the case panel's "Monitor" stand says once how to read the screens close up (the stand itself is js/periop.js's)
  let told = false; document.addEventListener('click', (e) => { if (told || !e.target.closest || !e.target.closest('#caseHud [data-view="monitor"], #caseHud [data-view="worktop"]')) return; told = true; setTimeout(() => world.toast && world.toast('Tap a screen to see it full size.', 4), 900); });

  /** The screens in the rooms, as things you can tap. Found once the equipment is in (it loads after the building). */
  function register() {
    const cl = clinical(); if (!cl || !cl.has || !cl.screenIn || !hands) return false;
    for (const room of ROOMS) for (const [kind, word] of [['monitor', 'Patient monitor'], ['vent', 'Ventilator display']]) { const mesh = cl.screenIn(kind, room); if (!mesh) continue;
      api.things.push(hands.add({ id: `bigscreen:${kind}@${room}`, group: 'room', kind: 'press', obj: mesh, reach: 5, label: word, verb: () => (world.xrOn && kind === 'monitor' ? 'Take a blood pressure now' : 'Enlarge'), when: () => world.P.room === room, mark: () => !!(cl.live && (cl.live.room || 'or') === room), use: () => { if (world.xrOn && kind === 'monitor' && world.xrMonitorPress) { world.xrMonitorPress(); return true; } open(); return true; } })); }
    return true;
  }
  let registered = register();
  api.update = (dt) => { if (!registered) registered = register(); if (!api.open) return; t += dt; fast += dt; if (fast > (world.prefs.motion ? 1 / 20 : 0.5)) { fast = 0; draw(); } };
  Object.assign(api, { show: open, hide: close, el: box });
  return api;
}
