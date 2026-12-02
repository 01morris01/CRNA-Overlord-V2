/** vitals_strip.js: a compact, always-visible vitals strip during an OR case (phone first).
 *
 *  Why: on a phone held upright or sideways the in-room patient monitor is a small screen in the 3D world; a full-screen
 *  view exists (monitor_big.js) but requires a deliberate tap to reach. During a case the learner needs the numbers at
 *  a glance. This strip shows the same values the in-room monitor shows, from the same source, with the same
 *  "not connected" rule (owner test, 1 Dec 2026: "monitors aren't easy to read").
 *
 *  What it shows:
 *    HR   — from ECG if mon.ecg, else from oximeter if mon.spo2; "--" if neither is on
 *    SpO₂ — if mon.spo2 and pulseSignal is not false; "--" otherwise
 *    NIBP — systolic/diastolic and mean; time since last reading in minutes; "--" if no reading yet or cuff not on
 *    EtCO₂ — if mon.gas AND capnogramPresent (the gas line rule in clinical.js / periop.js); "--" otherwise
 *    RR   — same gate as EtCO₂ (the monitor only shows RR when gas is on)
 *    Agent — when the agent gate is met and etAgent > 0.04 or vaporizer > 0 (matches clinical.js line 45)
 *
 *  Colours match clinical.js: HR/ECG green #3ee06a, SpO₂ cyan #4cc9ff (red #ff5a4c when low), NIBP white
 *  #e8edf0, EtCO₂/RR yellow #f2d24b, agent purple #d6a3ff.
 *
 *  Placement (must not overlap .mark, #orKitBar, #reachBar, .hheld, #wToast, #wCaption, .case):
 *    phone landscape  (max-height: 600px and min-width: 821px): top of the picture, right of the .mark
 *                     button (which moves to left:10px during a case) and left of .case (width min(400px, 46vw))
 *    phone portrait   (max-width: 820px): directly above the bottom sheet (--sheet: 56%), full width; .hheld
 *                     moves above the strip in portrait (see CSS below)
 *    desktop/tablet   (default): top-left, below #orKitBar (which starts at top:8px + sat and is ~40px tall)
 *
 *  Tap: opens the existing full-screen monitor via __ov.monbig.show() (monitor_big.js).
 */

const CSS = `
/* ---- vitals strip ---- */
#vitalsStrip {
  position: fixed; z-index: 5; display: flex; align-items: center; gap: 0;
  background: rgba(4,7,10,.82); backdrop-filter: blur(10px);
  border: 1px solid rgba(255,255,255,.12); border-radius: 12px;
  overflow: hidden; cursor: pointer; pointer-events: auto;
  touch-action: manipulation; user-select: none; -webkit-user-select: none;
  min-height: 44px;
}
#vitalsStrip[hidden] { display: none; }
/* each channel */
#vitalsStrip .vs-ch {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 4px 10px; gap: 1px; border-right: 1px solid rgba(255,255,255,.08);
}
#vitalsStrip .vs-ch:last-child { border-right: 0; }
#vitalsStrip .vs-lbl {
  font: 600 10.5px/1 'Inter Tight', system-ui, sans-serif;
  letter-spacing: .07em; text-transform: uppercase; opacity: .72;
}
#vitalsStrip .vs-lbl.vs-dim { opacity: .32; }
#vitalsStrip .vs-val {
  font: 600 20px/1 ui-monospace, 'SF Mono', Menlo, monospace;
  font-variant-numeric: tabular-nums; letter-spacing: -.01em;
}
#vitalsStrip .vs-sub {
  font: 500 10.5px/1 'Inter Tight', system-ui, sans-serif;
  opacity: .58; white-space: nowrap;
}

/* phone portrait: a row directly above the case sheet, full width; the held-item card sits above it (and above the in-reach row when that shows: js/reach_bar.js) */
@media (max-width: 820px) {
  #vitalsStrip { left: 0; right: 0; bottom: calc(var(--sheet, 56%) + var(--sab, 0px)); border-radius: 0; border-left: 0; border-right: 0; border-bottom: 0; justify-content: space-around; }
  /* one slim line (label beside the number): the picture above the sheet is small, and three stacked lines left no room for the hands and the
     syringe during a push (hands_check, 1 Dec). The row is 28 px; its tap area reaches 20 px above it, so it is still a fingertip tall. */
  #vitalsStrip { min-height: 28px; overflow: visible; } #vitalsStrip::before { content: ''; position: absolute; left: 0; right: 0; top: -20px; height: 20px; }
  #vitalsStrip .vs-ch { flex-direction: row; align-items: baseline; gap: 4px; padding: 3px 4px; border-right: 0; } #vitalsStrip .vs-sub { display: none; }
  body[data-case]:has(#vitalsStrip:not([hidden])) .hheld { bottom: calc(var(--sheet, 56%) + 36px + var(--sab, 0px)); }
  body[data-case]:has(#vitalsStrip:not([hidden])) #world .soundcap, body[data-case]:has(#vitalsStrip:not([hidden])) #world .prompt { bottom: calc(var(--sheet, 56%) + 42px + var(--sab, 0px)); }
}
/* phone landscape: a narrow column down the right edge of the picture, beside the case panel. Not along the top: the top of the picture from the
   head of the bed is the patient's hands and the rings for the probe and the cuff (release check of 28 Nov), and the menu button is at the top left. */
@media (max-height: 600px) and (min-width: 821px) {
  #vitalsStrip { flex-direction: column; align-items: stretch; top: calc(8px + var(--sat, 0px)); right: calc(min(400px, 46vw) + 16px + env(safe-area-inset-right, 0px)); width: 62px; border-radius: 10px; }
  #vitalsStrip .vs-ch { padding: 3px 2px; border-right: 0; border-bottom: 1px solid rgba(255,255,255,.08); } #vitalsStrip .vs-ch:last-child { border-bottom: 0; }
  #vitalsStrip .vs-sub { display: none; } #vitalsStrip .vs-lbl { font-size: 10.5px; }
}
/* desktop / tablet: top-left, below the machine bar */
@media (min-width: 821px) and (min-height: 601px) { #vitalsStrip { left: calc(8px + env(safe-area-inset-left, 0px)); top: calc(56px + var(--sat, 0px)); } }
`;

/** Round a snapshot value the same way clinical.js does (num(v, 0) → toFixed(0)). */
const fmtNum = (v) => (Number.isFinite(v) ? Math.round(v).toString() : '--');

export function mountVitalsStrip({ world, periop }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);

  const el = document.createElement('div'); el.id = 'vitalsStrip'; el.hidden = true;
  el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'Vitals — tap to enlarge monitor');
  (document.getElementById('world') || document.body).appendChild(el);

  // tap opens the full-screen monitor (monitor_big.js exposes __ov.monbig)
  el.addEventListener('click', () => { try { window.__ov && window.__ov.monbig && window.__ov.monbig.show(); } catch (e) { /* monbig not ready */ } });

  let ctx = null, lastM = null;
  let lastText = '';    // the full text key; DOM is only touched when this changes
  let throttle = 0;    // seconds since last refresh; cap at 4 per second

  function channels(m) {
    // Mirror the in-room monitor's rules from clinical.js drawMonitor (lines 38-45) exactly.
    const s = m.s, mon = m.mon;

    // HR: ECG if on, else SpO₂ pulse if on; "--" if neither
    const hrOn = mon.ecg || mon.spo2;
    const hr = hrOn ? fmtNum((m.shown || s).hr) : '--';      /* m.shown: the steadied values the monitor prints (cases.js) */
    const hrColor = '#3ee06a';

    // SpO₂: only when spo2 on and pulseSignal is not false
    const spo2On = mon.spo2 && s.pulseSignal !== false;
    const spo2 = spo2On ? fmtNum((m.shown || s).spo2) : '--';
    const spo2Low = mon.spo2 && (m.shown || s).spo2 < 90;
    const spo2Color = spo2Low ? '#ff5a4c' : '#4cc9ff';

    // NIBP: show when cuff was on; a reading needs m.nibp (the last completed cycle)
    const nibp = m.nibp;
    const nibpOn = mon.nibp;
    let nibpTop = '--/--', nibpSub = nibpOn ? 'cycling' : 'no cuff';
    if (nibp) { nibpTop = `${nibp.sbp}/${nibp.dbp}`; nibpSub = `(${nibp.map}) ${Math.max(0, Math.round((m.t - nibp.t) / 60))}m`; }

    // Gas (EtCO₂, RR, agent): gas line rule from clinical.js line 38
    const gas = mon.gas && s.capnogramPresent;
    const etco2 = gas ? fmtNum(s.etco2) : '--';
    const rr = gas ? fmtNum(s.rr) : '--';

    // Agent: clinical.js line 45 — gas AND (etAgent > 0.04 or vaporizer > 0)
    const agentOn = gas && (s.etAgent > 0.04 || s.vaporizer > 0);
    const agentName = agentOn ? (String(s.vaporizerAgent || s.agent || 'Agent').slice(0, 4).toUpperCase()) : null;
    const agentVal = agentOn ? (Number.isFinite(s.etAgent) ? s.etAgent.toFixed(1) : '--') + '%' : null;

    return { hr, hrOn, hrColor, spo2, spo2On, spo2Color, nibpTop, nibpSub, nibpOn: !!nibpOn, etco2, rr, gas, agentOn, agentName, agentVal };
  }

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

  function render(m) {
    const ch = channels(m);

    // Build a text key so the DOM is not touched unless something changed.
    const key = [ch.hr, ch.spo2, ch.nibpTop, ch.nibpSub, ch.etco2, ch.rr, ch.agentOn ? ch.agentVal : ''].join('|');
    if (key === lastText) return;
    lastText = key;

    const dim = (on) => on ? '' : ' vs-dim';

    const html = [
      `<div class="vs-ch"><span class="vs-lbl${dim(ch.hrOn)}" style="color:${ch.hrColor}">HR</span><span class="vs-val" style="color:${ch.hrColor}">${esc(ch.hr)}</span><span class="vs-sub" style="color:${ch.hrColor}">/min</span></div>`,
      `<div class="vs-ch"><span class="vs-lbl${dim(ch.spo2On)}" style="color:${ch.spo2Color}">SpO₂</span><span class="vs-val" style="color:${ch.spo2Color}">${esc(ch.spo2)}</span><span class="vs-sub" style="color:${ch.spo2Color}">%</span></div>`,
      `<div class="vs-ch"><span class="vs-lbl${dim(ch.nibpOn)}" style="color:#e8edf0">NIBP</span><span class="vs-val" style="color:#e8edf0;font-size:16px">${esc(ch.nibpTop)}</span><span class="vs-sub" style="color:#e8edf0">${esc(ch.nibpSub)}</span></div>`,
      `<div class="vs-ch"><span class="vs-lbl${dim(ch.gas)}" style="color:#f2d24b">EtCO₂</span><span class="vs-val" style="color:#f2d24b">${esc(ch.etco2)}</span><span class="vs-sub" style="color:#f2d24b">mmHg</span></div>`,
      `<div class="vs-ch"><span class="vs-lbl${dim(ch.gas)}" style="color:#f2d24b">RR</span><span class="vs-val" style="color:#f2d24b">${esc(ch.rr)}</span><span class="vs-sub" style="color:#f2d24b">/min</span></div>`,
      ch.agentOn ? `<div class="vs-ch"><span class="vs-lbl" style="color:#d6a3ff">${esc(ch.agentName)}</span><span class="vs-val" style="color:#d6a3ff">${esc(ch.agentVal)}</span><span class="vs-sub" style="color:#d6a3ff">et%</span></div>` : ''
    ].join('');

    el.innerHTML = html;
  }

  function stateValues(m) {
    if (!m) return { hr: '--', spo2: '--', nibp: '--', etco2: '--', rr: '--', agent: null };
    const ch = channels(m);
    return { hr: ch.hr, spo2: ch.spo2, nibp: ch.nibpTop, etco2: ch.etco2, rr: ch.rr, agent: ch.agentOn ? ch.agentVal : null };
  }

  // Whether the strip should be visible: data-case must be set AND the case clock has started.
  function shouldShow() {
    if (!document.body.dataset.case) return false;
    if (!periop || !periop.case || !periop.run || !periop.run.started) return false;
    return true;
  }

  return {
    name: 'vitalsStrip',
    begin(c) { ctx = c; lastText = ''; },
    end() { ctx = null; lastM = null; el.hidden = true; lastText = ''; },
    update(dt, m, live) {
      throttle += dt || 0.016;
      const show = shouldShow();
      if (!show) { if (!el.hidden) { el.hidden = true; lastText = ''; } return; }
      if (el.hidden) { el.hidden = false; lastText = ''; }
      // Refresh at most 4 times a second (0.25 s), and only when the monitor frame is live.
      if (m) lastM = m; if (!m || throttle < 0.25) return;
      throttle = 0;
      render(m);
    },
    state() { const r = el.getBoundingClientRect(); return { shown: !el.hidden, rect: [r.left, r.top, r.right, r.bottom].map(Math.round), values: stateValues(lastM) }; }
  };
}
