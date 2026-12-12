/** xr.js: the operating room in an immersive WebXR session (first pass, 1 Dec 2026).
 *
 *  NOT SEEN ON A DEVICE. Everything here has run only in an emulator (Meta's IWER, tools/xr_check.py). What the owner's
 *  XREAL AURA offers (session modes, hands, a pointer, frame rate, whether black reads as clear) is to be confirmed on the
 *  device with world/xr-test.html first, then with this.
 *
 *  What it does
 *    - Asks the browser which immersive sessions it offers. If neither `immersive-ar` nor `immersive-vr` is offered, nothing
 *      is shown and nothing else in this file runs. Otherwise one "Enter XR" button: a row in the menu, and a chip in the
 *      case panel. It opens a small card (AR or VR, room on or off, your height or standing) with the button that enters.
 *    - AR is preferred when offered (see-through glasses). Optional features asked for: `local-floor`, `hand-tracking`,
 *      `dom-overlay` (root: #world, the game's HUD). Any of them may be refused; the session still starts. Without
 *      `local-floor` the `local` space is used and your eyes are put at standing height.
 *    - The session draws through three's `renderer.xr`. The building's own loop is driven by the session while it runs
 *      (world.xrLoop in js/institute.js) and goes back to the page's loop when it ends.
 *    - You stand where you stood: the place you were at becomes the point under your head, facing what you were facing, at
 *      1:1 scale. Moving your real head looks round. There is no walking with a stick. In a case, the five places (Head of
 *      bed, Monitor, Machine, Bedside, Door: periop.views) are discs on the floor and buttons on the panel; point and select
 *      to stand there. It is done by offsetting the session's reference space, so every position in the game stays in the
 *      room's own coordinates (the camera's position is still "where your eyes are in the room").
 *    - AR (any session whose blend mode is not opaque): the sky is never drawn, and by default the room's walls, floor and
 *      ceiling are not drawn either (the patient, table, machine, monitor and equipment always are). Chosen because a drawn
 *      room on see-through glasses hides the real room you are standing in and, on an additive display, its dark surfaces are
 *      clear anyway. The card has the switch ("Room: shown / hidden"); in VR the room is shown by default.
 *    - Pointing: each controller's or hand's target ray. The ray is given to js/hands.js (hands.aim), which decides what it
 *      is on exactly as it does for the mouse, so take / place / press / hold / turn are the game's own. Select (trigger or
 *      pinch) pressed and released is a click; held on a thing you hold (a bag, a plunger) it is a hold; held on a knob,
 *      sweeping the ray sideways turns it (one step for every 2.6 degrees). What you take rides on that hand's grip
 *      (hands.carry). Squeeze, or "Put it back" on the panel, returns it.
 *    - In the room, because the page's own panels are not visible in a headset:
 *        the vital signs, on a panel above the patient monitor and a small copy on the left wrist (or low in view when no
 *        left hand is tracked). The values are js/vitals_strip.js's own (the same gating: a channel is "--" until its sensor
 *        is on). Read-only.
 *        the case panel, beside where you stand: patient, clock, the last line said, the five places, what is in your hand,
 *        and the step list. It is read from the page's own case panel, and a select on a row is a click on that row's button
 *        in the page, so the two can never disagree. "Leave XR" is on it.
 *        rings on what the ray is on and on the places a held thing can go, and its name and what a select would do.
 *
 *  Text size (designed for 1.2 m, the distance the case panel is put at): the panel is 0.90 m by 0.62 m (41 by 29 degrees),
 *  drawn 1536 by 1056, so 1 px is 0.586 mm. Step text is 44 px: an em of 25.8 mm, 1.23 degrees of visual angle at 1.2 m
 *  (capital height about 18.5 mm, 0.88 degrees). The smallest text on it (a place button, a closed phase) is 32 px: 0.90
 *  degrees. The vitals numerals are 56 mm tall: 1.6 degrees at 2 m.
 *
 *  Not in XR (each is a flat panel of the page, invisible in a headset; opening one from XR closes it again and says so): the drug
 *  drawer and everything in the machine-and-carts sheet (the checkout, the carts), the "In reach" row, typing and speech ("say what you
 *  do", so a case run from memory), the full-screen monitor, the minus and plus on a knob's tip, the settings, and every station
 *  outside a case and a bay.
 *
 *  In XR since 6 Dec 2026 (still emulator only): the ventilator's mode and settings on the machine (js/xr_vent_panel.js, things in js/hands.js);
 *  "End the case" on the case panel (asked twice); and a flat panel of the page that holds nothing typed into (the debrief when a case ends,
 *  a pre-op bay's panel) drawn on the case panel's face, paged, with each of its buttons a row a ray can press (js/xr_debrief.js): the session
 *  stays. Leave XR and, on the debrief, "Back to the bay" (the page's own "Send the patient to recovery and clear the room", then the bay's
 *  station) are on it. A panel with something typed into (input, select, textarea) still ends the session so that the page can show it.
 *  The two-handed syringe task and the bag in the hand are drawn in front of your eyes (they follow the head), as on a screen.
 *
 *    - Your hands (js/xr_hands.js): tracked hands are drawn as a jointed glove (a stand-in at the grip for controllers); a pinch within reach of a thing
 *      takes, places, presses, holds or turns it with the hand itself (wrist roll for a knob), and a pinch at the laryngoscope or the tube feeds the
 *      hand's pose to the airway (js/or_manip.js). The ray stays for what is out of reach. Emulator only.
 *      Where the hand and the thing it holds part company the picture says so (6 Dec 2026, integration): the laryngoscope and the tube are moved by the hand's displacement and then held
 *      to the blade's path, so the glove is drawn gripping the instrument where it IS, and a faint dashed line runs from the instrument's grip to the real hand's pinch point when they are
 *      more than 3 cm apart. A pinch on a syringe on a vial is decided by WHERE it is along the syringe (js/drug_bench.js partNear): on the plunger's rod or thumb pad the plunger is
 *      pulled with the hand (the volume follows the hand's travel back along the syringe) and, with the syringe on the IV port, pushed for as long as the pinch is held; on the barrel the
 *      syringe is taken. Emulator only.
 *
 *    - Diagnostics (js/xr_diag.js, js/xr_calib.js, js/xr_settings.js, 8 Dec 2026, emulator only): a "Diagnostics" button on the case panel opens a second panel in the room with the numbers
 *      the session and the renderer give (or "unavailable: <reason>"), a log of events, the hand settings (developer mode), a hands-only calibration task and the resolution and
 *      foveation presets. The log is posted to the game's own server (server/xrdiag.mjs) and a copy kept on the device. Everything is read from the session and written to a log: it changes
 *      nothing in the game, except that the calibration task holds the hands to itself while it runs.
 *
 *  For other code (the laryngoscope and tube by hand): a small source of where each hand is.
 *      const h = xr.hand('left' | 'right')       // always an object; h.tracked is false when that hand is not there
 *      h.tracked     boolean   an input source of that handedness is connected and has a pose this frame
 *      h.kind        'controller' | 'hand' | 'gaze' | 'screen' | null
 *      h.selecting   boolean   trigger held, or fingers pinched
 *      h.squeezing   boolean
 *      h.ray         THREE.Ray              the target ray, in the room's coordinates (origin, unit direction)
 *      h.aim         { position, quaternion }   the target-ray pose (THREE.Vector3, THREE.Quaternion), room coordinates
 *      h.grip        { position, quaternion } | null   the grip pose (the palm, for a hand), room coordinates
 *      h.joint(name) { position, radius } | null       a hand joint by its WebXR name ('index-finger-tip'), hands only
 *    The objects are reused: copy what you keep. xr.presenting says whether a session is running; xr.on(fn) is called with
 *    'start' and 'end'.
 */
import * as THREE from 'three';
import { mirrorable, createPageView } from './xr_debrief.js';      // a flat panel of the page (the debrief, a bay's panel) read and drawn in the room, paged
import { mountXRHands } from './xr_hands.js';
import { LX_SCREEN } from './xr_lx_screen.js';      // the laryngoscopy teaching display, when it is up: the small vitals strip docks under it
import { createXRPerf } from './xr_perf.js';      // draw-cost reductions that apply only while a session runs (8 Dec 2026; tools/xr_profile.py, docs/pilot/XR-PERFORMANCE.md)
import { mountXRDiag, openFlatDiag } from './xr_diag.js';      // the diagnostics panel, the session log and the calibration task (8 Dec 2026)

const PREFS_KEY = 'overlord.xr.prefs.v1';
const PANEL = { w: 0.90, h: 0.62, pw: 1536, ph: 1056, dist: 1.2, y: 1.32, side: 0.66 };      // meters, pixels, meters, eye-ish height, radians to the side of where you face
const VIT = { w: 0.60, h: 0.176, pw: 1024, ph: 300 };
const TURN_STEP = 0.045;      // radians of sideways sweep for one step of a knob
const INK = '#f4f4f2', DIM = '#9aa3a8', WARM = '#f0b45a', GLASS = 'rgba(8,11,14,.86)', LINE = 'rgba(255,255,255,.22)';
const FONT = (px, w = 500) => `${w} ${px}px "Inter Tight", system-ui, sans-serif`, MONO = (px) => `600 ${px}px ui-monospace, "SF Mono", Menlo, monospace`;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const CSS = `
#xrCard { position: fixed; z-index: 8; right: 20px; top: calc(62px + var(--sat, 0px)); width: min(340px, calc(100vw - 24px)); padding: 16px; }
#xrCard h3 { font: 500 17px/1.2 'Inter Tight', system-ui, sans-serif; margin: 0 0 6px; } #xrCard p { margin: 6px 0; }
#xrCard .opt { display: flex; align-items: center; gap: 6px; margin-top: 10px; flex-wrap: wrap; } #xrCard .opt > span { flex: 0 0 62px; font-size: 12px; color: var(--dim, #b9c0c4); }
#xrCard .chip { min-height: 36px; } #xrCard .go { display: block; width: 100%; margin-top: 14px; padding: 12px; border-radius: 12px; border: 0; background: #fff; color: #000; font: 500 15px/1 'Inter Tight', system-ui, sans-serif; }
#xrCard .x { position: absolute; right: 10px; top: 8px; border: 0; background: none; color: inherit; font-size: 20px; padding: 6px 8px; }
@media (max-width: 820px) { #xrCard { right: 12px; left: 12px; width: auto; top: calc(56px + var(--sat, 0px)); } }
#xrLaunch { position: fixed; inset: 0; z-index: 8; display: grid; place-items: center; padding: 24px; background: #0b0d10; color: #eef3f5; overflow: auto; }
#xrLaunch .in { width: min(760px, 100%); display: grid; gap: 18px; text-align: center; } #xrLaunch h1 { font: 500 44px/1.1 'Inter Tight', system-ui, sans-serif; margin: 0; } #xrLaunch p { font-size: 20px; line-height: 1.45; margin: 0; color: #b9c0c4; }
#xrLaunch .big { display: block; width: 100%; min-height: 128px; padding: 22px; border: 0; border-radius: 22px; background: #fff; color: #000; font: 500 34px/1.15 'Inter Tight', system-ui, sans-serif; cursor: pointer; } #xrLaunch .big span { display: block; margin-top: 8px; font-size: 19px; font-weight: 400; color: #3a4146; }
#xrLaunch .big.two { min-height: 96px; background: none; color: #eef3f5; border: 1px solid rgba(255,255,255,.4); font-size: 26px; } #xrLaunch .big.two span { color: #b9c0c4; }
#xrLaunch .flat { justify-self: center; min-height: 44px; padding: 8px 16px; border: 0; background: none; color: #b9c0c4; font-size: 16px; text-decoration: underline; cursor: pointer; } #xrLaunch .err { color: #ffb4a8; font-size: 18px; min-height: 1em; }
#world:xr-overlay { background: transparent; } #world:xr-overlay #worldStage { visibility: hidden; }
`;

function loadPrefs() { try { return Object.assign({ mode: 'auto', room: 'auto', height: 'real' }, JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')); } catch { return { mode: 'auto', room: 'auto', height: 'real' }; } }
function savePrefs(p) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* a private window: the choice lasts for this visit */ } }

/** What this browser offers. Never throws; { xr: false } when there is no WebXR at all. */
export async function detectXR() {
  const out = { secure: !!globalThis.isSecureContext, xr: !!(globalThis.navigator && navigator.xr), ar: false, vr: false };
  if (!out.xr) return out;
  for (const [k, mode] of [['ar', 'immersive-ar'], ['vr', 'immersive-vr']]) { try { out[k] = !!(await navigator.xr.isSessionSupported(mode)); } catch { out[k] = false; } }
  return out;
}

/** Wrap text to a width; returns the lines (at most `max`, the last one ending in an ellipsis when cut). */
function wrap(g, text, width, max = 9) {
  const words = String(text || '').split(/\s+/).filter(Boolean), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width <= width || !cur) cur = t; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur);
  if (lines.length > max) { lines.length = max; let l = lines[max - 1]; while (l.length > 1 && g.measureText(l + '…').width > width) l = l.slice(0, -1); lines[max - 1] = l + '…'; }
  return lines;
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }

/** A flat panel in the room with a canvas for its face. */
function makePanel(w, h, pw, ph, renderer) {
  const canvas = document.createElement('canvas'); canvas.width = pw; canvas.height = ph; const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, fog: false })); mesh.renderOrder = 20; mesh.frustumCulled = false;
  return { canvas, g, tex, mesh, w, h, pw, ph, rows: [] };
}

export function mountXR({ world, hands, periop = null, places = null, clinical = () => null, monbig = () => null }) {
  const { renderer, scene, camera } = world, listeners = [];
  const support = { secure: false, xr: false, ar: false, vr: false, checked: false }, prefs = loadPrefs();
  let session = null, mode = null, baseRef = null, refType = null, seeThrough = false, roomHidden = false, kept = null, ctx = null, needPlace = false, placed = false, uncover = false, frames = 0, t = 0, pollT = 1, notice = '', noticeT = 0, lastSaid = '', granted = {}, overlay = null, lastError = '';
  const head = { pos: V3(), quat: new THREE.Quaternion(), ok: false }, W = new THREE.Matrix4(), Winv = new THREE.Matrix4(), tmp = V3(), tmp2 = V3(), tq = new THREE.Quaternion(), ray = new THREE.Ray(), caster = new THREE.Raycaster(), NOWHERE = new THREE.Ray(V3(0, -1000, 0), V3(0, -1, 0));
  const emit = (what) => { for (const f of listeners) { try { f(what); } catch (e) { console.warn('xr listener', e); } } };
  const say = (text) => { notice = text; noticeT = 6; };
  // A flat panel of the page that holds nothing typed into (the debrief when a case ends, a bay's panel) is drawn in the room (js/xr_debrief.js) and the session stays.
  const pageView = createPageView(); let endArmed = 0;
  const pageEl = () => { const E = document.getElementById('wPlace'); return E && !E.hidden && places && places.isOpen && places.isOpen() && mirrorable(E) ? E : null; };

  // ------------------------------------------------------------------ the page's side: one button, one card
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const modeFor = () => (prefs.mode === 'vr' && support.vr ? 'immersive-vr' : prefs.mode === 'ar' && support.ar ? 'immersive-ar' : support.ar ? 'immersive-ar' : 'immersive-vr');
  const roomShownFor = (see) => (prefs.room === 'show' ? true : prefs.room === 'hide' ? false : !see);
  function card() {
    let c = document.getElementById('xrCard'); if (c) { c.remove(); return; } if (!support.ar && !support.vr) return;
    c = document.createElement('div'); c.id = 'xrCard'; c.className = 'card'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Enter XR'); document.body.appendChild(c);
    const draw = () => { const m = modeFor(), ar = m === 'immersive-ar', room = roomShownFor(ar);
      c.innerHTML = `<button class="x" data-x aria-label="Close">&times;</button><h3>Enter XR</h3><p class="fine">Experimental, and not yet tried on glasses. ${periop && periop.case ? 'You will stand where you are standing now.' : 'A case is easiest to start here first: in XR you can look round, but the flat panels that start one are not visible.'}</p>
        ${support.ar && support.vr ? `<div class="opt"><span>View</span><button class="chip${ar ? ' on' : ''}" data-mode="ar">See-through (AR)</button><button class="chip${ar ? '' : ' on'}" data-mode="vr">Closed (VR)</button></div>` : `<p class="fine">This device offers ${support.ar ? 'see-through (AR)' : 'closed (VR)'} only.</p>`}
        <div class="opt"><span>Room</span><button class="chip${room ? ' on' : ''}" data-room="show">Shown</button><button class="chip${room ? '' : ' on'}" data-room="hide">Hidden</button></div>
        <div class="opt"><span>Height</span><button class="chip${prefs.height === 'real' ? ' on' : ''}" data-height="real">Mine</button><button class="chip${prefs.height === 'standing' ? ' on' : ''}" data-height="standing">Standing</button></div>
        <button class="go" data-go>Enter ${ar ? 'AR' : 'VR'}</button>
        <p class="fine">Point and pull the trigger, or pinch, to pick up, put down and press. Hold it for a bag or a plunger. Sweep sideways while holding to turn a knob. The floor discs and the panel's buttons move you between places. ${room ? '' : 'Room hidden: the patient and equipment are drawn, the walls and floor are not. '}Not in XR yet: the drug drawer, the machine checkout and carts, typing and speech.</p><p class="fine"><button class="chip" data-diag>XR diagnostics (last run)</button></p><p class="err" data-err>${lastError}</p>`; };
    draw();
    c.addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if ('x' in d) return c.remove(); if ('diag' in d) { openFlatDiag(); return; } if (d.mode) prefs.mode = d.mode; if (d.room) prefs.room = d.room; if (d.height) prefs.height = d.height;
      if ('go' in d) { b.disabled = true; const ok = await enter(modeFor()); if (ok) c.remove(); else draw(); return; }
      savePrefs(prefs); draw(); });
  }
  /** Put the button where it belongs: a row in the menu when the menu opens, a chip in the case panel's header. */
  function offer() {
    if (!support.ar && !support.vr) return;
    const menu = document.getElementById('menu');
    if (menu && !menu.querySelector('[data-xr]')) { const b = document.createElement('button'); b.className = 'row'; b.dataset.xr = '1'; b.innerHTML = `Enter XR<span class="sub">${support.ar ? 'AR' : ''}${support.ar && support.vr ? ' · ' : ''}${support.vr ? 'VR' : ''}</span>`; b.onclick = () => { menu.remove(); card(); };
      const before = menu.querySelector('[data-m="credits"]'); before ? menu.insertBefore(b, before) : menu.appendChild(b); }
    const hud = document.getElementById('caseHud'), top = hud && (hud.querySelector('header .top') || hud.querySelector('header'));
    if (top && !top.querySelector('[data-xr]')) { const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.dataset.xr = '1'; b.textContent = 'Enter XR'; b.onclick = (e) => { e.stopPropagation(); card(); }; top.appendChild(b); }
  }
  detectXR().then((s) => { Object.assign(support, s, { checked: true }); if (!support.ar && !support.vr) return;
    new MutationObserver(offer).observe(document.body, { childList: true }); const hud = document.getElementById('caseHud'); if (hud) new MutationObserver(offer).observe(hud, { childList: true, subtree: true }); offer(); launch(); });

  // ------------------------------------------------------------------ the front door on a headset (10 Dec 2026)
  // The owner's first run on the glasses stayed on the flat page: "Enter XR" was a chip in a corner, behind a case started from flat
  // panels. Where the browser offers an immersive session the page is now covered by one screen with one large button. Pressing it IS the
  // gesture the browser needs: the session starts, closed (VR) with the whole room drawn, and with no case running bay 1's patient is
  // taken to the operating room as unplanned practice (the bay panel's own button), so the first thing to pinch is "Start with the step list". Leaving the session brings this screen back. `?flat` in the address,
  // or "Use the flat page", keeps the page as it was. A driven browser (navigator.webdriver: the emulated checks, which set the flat page
  // up first) gets it only with `?xrapp`. NOT SEEN ON A DEVICE.
  const QS = new URLSearchParams(location.search); let launchOff = QS.has('flat') || (!!navigator.webdriver && !QS.has('xrapp')), launching = false;
  function launch() {
    let L = document.getElementById('xrLaunch'); if (launchOff || session || (!support.ar && !support.vr)) { if (L) L.remove(); return; } if (L) return;
    L = document.createElement('div'); L.id = 'xrLaunch'; L.setAttribute('role', 'dialog'); L.setAttribute('aria-label', 'Enter the operating room');
    L.innerHTML = `<div class="in"><h1>Operating room</h1><p>It opens around you at full size. Walk about, reach out and pinch to pick things up. Hands only.</p>
      ${support.vr ? '<button class="big" data-go="vr">Enter the operating room<span>Closed view: the whole room is drawn</span></button>' : ''}
      ${support.ar ? `<button class="big${support.vr ? ' two' : ''}" data-go="ar">${support.vr ? 'See-through' : 'Enter the operating room'}<span>The patient and equipment in your own room</span></button>` : ''}
      <p class="err" data-err></p><button class="flat" data-flat>Use the flat page</button></div>`;
    document.body.appendChild(L);
    L.addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b || launching) return;
      if ('flat' in b.dataset) { launchOff = true; L.remove(); return; }
      launching = true; prefs.mode = b.dataset.go; prefs.room = b.dataset.go === 'vr' ? 'show' : 'auto'; savePrefs(prefs);
      if (places && places.isOpen && places.isOpen() && !pageEl() && places.close) places.close();      // a note left open on the flat page would refuse the session
      const bay = !(periop && periop.case), ok = await enter(modeFor()); launching = false;
      if (!ok) { L.querySelector('[data-err]').textContent = lastError || 'The session did not start.'; return; }
      L.remove(); if (!bay) return;
      let n = 0, n1 = 0; const t = setInterval(() => { if (!session || ++n > 120) return clearInterval(t); if (!placed) return; if (periop && periop.case) return clearInterval(t);
        const E = pageEl(), skip = E && E.querySelector('[data-m="skip"]'); if (skip) { clearInterval(t); skip.click(); return; }      // the bay's own "Go without a plan, as practice": the patient is taken to the operating room
        if (!E && !n1) { n1 = 1; openBay(1); } }, 100); });
  }
  listeners.push((what) => { if (what === 'end') launch(); });

  // ------------------------------------------------------------------ things drawn in the room (made on first entry)
  let perfX = null, diagX = null, ventSeen = false, xh = null, root = null, casePanel = null, vitMain = null, vitSmall = null, tipPanel = null, rings = [], markers = [], ctrls = [], active = 1, sel = null, hot = null, caseSig = '', vitSig = '', tipSig = '', scroll = null, hoverRow = -1, vitDrawn = null, caseModelNow = null;
  const basic = (color, opacity = 1, extra = {}) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1 || !!extra.transparent, opacity, toneMapped: false, fog: false, depthTest: false, ...extra });
  /** Which sources count: while any hand is tracked, a source that is not a hand (the stray 'controller or pointer' the Aura reports beside the hands) is ignored. */
  function reclassify() { const anyHand = ctrls.some((q) => q.raw && q.raw.hand);
    for (const q of ctrls) { const want = q.raw && (!anyHand || q.raw.hand) ? q.raw : null; if (want === q.src && q.stray === (!!q.raw && !want)) continue; const becameStray = !!q.raw && !want;
      if (becameStray && q.src) { if (xh) xh.lost(q.i); if (sel && sel.i === q.i) endSelect(q.i, true); } q.src = want; q.stray = becameStray; if (!want) q.selecting = q.squeezing = false; } }
  function build() {
    root = new THREE.Group(); root.name = 'xr'; root.visible = false; scene.add(root);
    casePanel = makePanel(PANEL.w, PANEL.h, PANEL.pw, PANEL.ph, renderer); vitMain = makePanel(VIT.w, VIT.h, VIT.pw, VIT.ph, renderer);
    vitSmall = { mesh: new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26 * VIT.h / VIT.w), vitMain.mesh.material) }; vitSmall.mesh.renderOrder = 21; vitSmall.mesh.frustumCulled = false;
    tipPanel = makePanel(0.30, 0.085, 768, 218, renderer); tipPanel.mesh.material.depthTest = false; tipPanel.mesh.renderOrder = 40; tipPanel.mesh.visible = false;
    root.add(casePanel.mesh, vitMain.mesh, vitSmall.mesh, tipPanel.mesh);
    // FOUR slots, not two (7 Dec 2026, from the owner's XREAL Aura test page): that browser reports two tracked hands AND an extra 'controller or pointer' source, in an order we do not control;
    // with two slots a hand could be left without one. A non-hand source is IGNORED (c.src stays null, its select and squeeze do nothing) while any hand is tracked, so a stray pointer cannot take, drop or aim anything.
    for (let i = 0; i < 4; i++) {
      const c = { i, raw: null, stray: false, ray: renderer.xr.getController(i), grip: renderer.xr.getControllerGrip(i), hand: renderer.xr.getHand(i), src: null, selecting: false, squeezing: false };
      c.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V3(0, 0, 0), V3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, toneMapped: false, fog: false })); c.line.frustumCulled = false; c.ray.add(c.line);
      c.dot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), basic(0xffffff)); c.dot.renderOrder = 41; c.dot.visible = false; root.add(c.dot);
      c.palm = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), basic(0xf0b45a, 0.9)); c.grip.add(c.palm);      // where the hand is, when no controller model is drawn
      c.ray.addEventListener('connected', (e) => { c.raw = e.data || null; reclassify(); if (c.src && c.src.handedness === 'right') active = i; });
      c.ray.addEventListener('disconnected', () => { if (xh) xh.lost(i); if (sel && sel.i === i) endSelect(i, true); c.raw = null; c.src = null; c.stray = false; c.selecting = c.squeezing = false; reclassify(); });
      c.ray.addEventListener('selectstart', () => { if (c.src) startSelect(i); else if (c.stray) puckDown(i); }); c.ray.addEventListener('selectend', () => { if (!c.src && puck && puck.i === i) puckUp(i); endSelect(i, false); });      // the stray pointer beside two tracked hands (the puck) takes and presses nothing: it moves you
      c.ray.addEventListener('squeezestart', () => { if (!c.src) return; c.squeezing = true; if (xh && xh.begin(i, 'squeeze')) return; if (hands.held) { hands.back(); say('Put back.'); } }); c.ray.addEventListener('squeezeend', () => { c.squeezing = false; if (xh) xh.endSqueeze(i); });
      root.add(c.ray, c.grip, c.hand); ctrls.push(c);
    }
    try { perfX = createXRPerf({ world }); } catch (e) { console.warn('the XR draw-cost changes could not be set up', e); perfX = null; }
    try { diagX = mountXRDiag({ world, hands, root, getXR: () => api, getHands: () => xh, say, caseSteps: () => (caseModelNow && caseModelNow.steps) || null }); } catch (e) { console.warn('the XR diagnostics could not be set up', e); diagX = null; }
    xh = mountXRHands({ world, hands, root, ctrls, say, diag: diagX, input: () => { const k = periop && periop.kits && periop.kits.find((q) => q.name === 'orTube'); return k ? k.input : null; }, airway: () => (periop && periop.kits && periop.kits.find((q) => q.name === 'orTube')) || null, bench: () => { const k = periop && periop.kits && periop.kits.find((q) => q.name === 'drugs'); return k && k.bench ? k.bench : null; }, rayBusy: (i) => !!(sel && sel.i === i), onMiss: (i) => rayStart(i), rayOnButton })      // your hands drawn, and what they take hold of themselves: js/xr_hands.js
  }
  function ring() { const m = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 40), basic(0xffffff, 0.95, { side: THREE.DoubleSide })); m.renderOrder = 39; m.frustumCulled = false; root.add(m); return m; }

  // ------------------------------------------------------------------ where each hand is (for this file and for others)
  const handOut = { left: null, right: null };
  function handState(h) {
    const o = handOut[h] ||= { tracked: false, kind: null, selecting: false, squeezing: false, ray: new THREE.Ray(), aim: { position: V3(), quaternion: new THREE.Quaternion() }, grip: null, _grip: { position: V3(), quaternion: new THREE.Quaternion() }, joint: () => null };
    const c = session ? ctrls.find((q) => q.src && q.src.handedness === h) : null;
    if (!c || !c.ray.visible) { o.tracked = false; o.kind = c && c.src ? kindOf(c.src) : null; o.selecting = o.squeezing = false; o.grip = null; o.joint = () => null; return o; }
    c.ray.updateWorldMatrix(true, false); c.ray.matrixWorld.decompose(o.aim.position, o.aim.quaternion, tmp); o.ray.origin.copy(o.aim.position); o.ray.direction.set(0, 0, -1).applyQuaternion(o.aim.quaternion).normalize();
    if (c.grip.visible) { c.grip.updateWorldMatrix(true, false); c.grip.matrixWorld.decompose(o._grip.position, o._grip.quaternion, tmp); o.grip = o._grip; } else o.grip = null;
    o.tracked = true; o.kind = kindOf(c.src); o.selecting = c.selecting; o.squeezing = c.squeezing;
    o.joint = (name) => { const j = c.hand && c.hand.joints && c.hand.joints[name]; if (!j || !j.visible) return null; j.updateWorldMatrix(true, false); return { position: j.getWorldPosition(V3()), radius: j.jointRadius ?? null }; };
    return o;
  }
  const kindOf = (src) => (!src ? null : src.hand ? 'hand' : src.targetRayMode === 'tracked-pointer' ? 'controller' : src.targetRayMode === 'gaze' ? 'gaze' : src.targetRayMode === 'screen' ? 'screen' : src.targetRayMode || 'controller');

  // ------------------------------------------------------------------ entering and leaving
  async function enter(m) {
    if (session) return true; if (ending) return false; lastError = '';
    if (!navigator.xr) { lastError = 'This browser has no WebXR.'; return false; }
    if (places && places.isOpen && places.isOpen() && !pageEl()) { lastError = 'Close the panel that is open, then enter XR.'; return false; }
    if (!root) build();
    let s = null; const overlayRoot = document.getElementById('world');
    const tries = [{ optionalFeatures: ['local-floor', 'hand-tracking', 'dom-overlay'], domOverlay: { root: overlayRoot } }, { optionalFeatures: ['local-floor', 'hand-tracking'] }, { optionalFeatures: ['local-floor'] }, {}];      // a browser that rejects the whole request over one optional feature is asked again for less
    for (const init of tries) { try { s = await navigator.xr.requestSession(m, init); break; } catch (e) { lastError = `The ${m === 'immersive-ar' ? 'AR' : 'VR'} session did not start: ${e && e.message ? e.message : e}`; } }
    if (!s) return false; lastError = '';
    let type = null; for (const q of ['local-floor', 'local']) { try { await s.requestReferenceSpace(q); type = q; break; } catch { /* not offered: try the next */ } }
    if (!type) { lastError = 'The session offered no usable reference space.'; try { await s.end(); } catch { /* already gone */ } return false; }
    // The building's loop is handed to three's animation loop BEFORE the session is set: three stops the page's own loop when a
    // session starts, and starting it afterwards would leave both running. Nothing is drawn until the first head pose (covered).
    kept = { background: scene.background, fog: scene.fog, hidden: [] }; session = s; mode = m; refType = type; baseRef = null; frames = 0; head.ok = false; placed = false; needPlace = true; uncover = false; lift0 = null; floorWhy = null; gov = null;
    world.covered = true; world.onXRFrame = frame; world.xrLoop(true); lastSaid = hands.said || ''; notice = ''; noticeT = 0; s.addEventListener('end', ended);
    const pre = diagX ? diagX.beforeSession() : null;      // the resolution and foveation presets (developer mode) are set before three binds the layer
    // Multisampling (4 samples a pixel) is OFF in a headset unless the address says ?xrsmooth: at 1920 x 1200 an eye the glasses' frames were 55 to 97 ms with the page's own work done in 40 (physical log KKX-808), so the rest is the graphics chip, and four samples a pixel is the largest single thing it is asked for. Edges are rougher. AN EXPERIMENT: the next log says whether it helped. (three.js r170 has no switch for this: vendor/three@0.170.0.module.js carries a two-line local patch, marked there.)
    renderer.xr.overlordMSAA = /[?&]xrsmooth\b/.test(location.search); if (diagX) diagX.event('session-msaa', { on: renderer.xr.overlordMSAA });
    try { renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType(type); await renderer.xr.setSession(s); }
    catch (e) { lastError = 'The session could not be drawn: ' + (e && e.message ? e.message : e); session = null; kept = null; world.covered = false; world.onXRFrame = null; renderer.xr.enabled = false; world.xrLoop(false); try { await s.end(); } catch { /* already gone */ } return false; }
    if (session !== s) return false;      // it ended while it was starting
    baseRef = renderer.xr.getReferenceSpace();
    const feats = s.enabledFeatures ? [...s.enabledFeatures] : null; granted = { known: !!feats, 'local-floor': feats ? feats.includes('local-floor') : type === 'local-floor', 'hand-tracking': feats ? feats.includes('hand-tracking') : null, 'dom-overlay': feats ? feats.includes('dom-overlay') : null };
    overlay = s.domOverlayState ? s.domOverlayState.type : null;
    const blend = s.environmentBlendMode || renderer.xr.getEnvironmentBlendMode && renderer.xr.getEnvironmentBlendMode(); seeThrough = blend ? blend !== 'opaque' : m === 'immersive-ar';
    if (seeThrough) { scene.background = null; scene.fog = null; }      // the real room is the background
    setRoom(roomShownFor(seeThrough)); if (perfX) perfX.sessionStart({ seeThrough });
    document.getElementById('xrCard')?.remove(); document.getElementById('menu')?.remove(); if (document.pointerLockElement) document.exitPointerLock();
    document.body.dataset.xr = seeThrough ? 'ar' : 'vr'; root.visible = true; caseSig = vitSig = tipSig = ''; scroll = null; anchorOutside = false; emit('start');
    if (diagX) diagX.sessionStart({ session: s, mode: m, blend, refType: type, granted, overlay, seeThrough, scaleAsked: pre && pre.preset ? pre.scale : null });
    return true;
  }
  function setRoom(shown) {
    roomHidden = !shown; const a = world.arch; if (!a) return;
    for (const o of [...a.statics, a.ground]) { if (!o) continue; if (!shown && o.visible) { o.visible = false; kept.hidden.push(o); } }
    if (shown) { for (const o of kept.hidden) o.visible = true; kept.hidden = []; }
  }
  /** Room hidden: with no walls you would see through to the furniture of the rooms next door. Only what is in the room you are in is drawn. */
  function hideNeighbours() { const a = world.arch, here = (ctx && ctx.room) || world.P.room; if (!roomHidden || !a || !a.placed || !kept) return; for (const q of a.placed) if (q.room !== here && q.root.visible) { q.root.visible = false; kept.hidden.push(q.root); } }
  /** The session is over (Leave XR, the device's own way out, or the glasses taken off). The page is put back a moment later,
   *  not here: three's own handler for the same event must run first (it gives the picture its size back), and this one is
   *  registered before it. */
  let ending = false;
  function ended() {
    if (!session) return; unpinAll(); puck = null; keysDown.clear(); if (xh) xh.reset(); if (diagX) diagX.sessionEnd(); if (perfX) perfX.sessionEnd(); session.removeEventListener('end', ended); session = null; ending = true;
    setTimeout(() => { ending = false;
      try { hands.rayUp(); hands.aim(null); hands.carryOn(null); } catch (e) { console.warn('xr: hands', e); }
      sel = null; hot = null; root.visible = false; for (const c of ctrls) { c.selecting = c.squeezing = false; c.dot.visible = false; }
      if (kept) { scene.background = kept.background; scene.fog = kept.fog; for (const o of kept.hidden) o.visible = true; world.covered = false; kept = null; }
      roomHidden = false; delete document.body.dataset.xr; world.onXRFrame = null; renderer.xr.enabled = false; world.xrLoop(false); mode = null; baseRef = null; emit('end'); }, 0);
  }
  async function leave() { if (!session) return false; try { await session.end(); } catch (e) { ended(); } return true; }

  // ------------------------------------------------------------------ standing at a place
  /** Make the point under your head the place the game has you at (world.P), facing what the game has you facing, by
   *  offsetting the session's reference space. Your real height is kept when the floor is known, unless "Standing" is chosen. */
  function applyPlace() {
    const P = world.P, yaw = world.cam.yaw, right = tmp.set(1, 0, 0).applyQuaternion(head.quat), psi = Math.atan2(-right.z, right.x), theta = yaw + Math.PI - psi;
    const lift = liftNow();
    W.makeTranslation(P.x, lift, P.z).multiply(new THREE.Matrix4().makeRotationY(theta)).multiply(new THREE.Matrix4().makeTranslation(-head.pos.x, 0, -head.pos.z)); rigYaw = theta; setRig();
    needPlace = false; placed = true; lastP.set(P.x, 0, P.z); anchorPanels();
  }
  // THE FLOOR (11 Dec 2026, after the owner's first run in the glasses: "it made my height super high"; his hands were logged at 1.5 to 2.0 m). The glasses' own floor
  // ('local-floor') is an estimate and was wrong by about half a metre. So the room's floor is put under you by one number, the LIFT (metres added to the device's height), chosen once a session:
  //   1. a lift you set yourself before (Set floor, saved on this device), if it still gives a believable eye height;
  //   2. else the device's floor as it is, if your eyes are then between EYE_OK (1.35 to 1.90 m: a standing adult);
  //   3. else your eyes are put at standing height (the figure's eye height) and the panel says so.
  // "Set floor" on the case panel: stand straight, press it, and your eyes are at standing height from then on; "Lower me" and "Raise me" move you 2.5 cm a press. All three save.
  // ENGINEERING ASSUMPTIONS: the 1.35 to 1.90 m window, the 2.5 cm step, and that your eyes belong at the figure's eye height (your own stature is not asked).
  const EYE_OK = [1.35, 1.9], FLOOR_STEP = 0.025; let lift0 = null, floorWhy = null;
  const eyeTarget = () => (Number.isFinite(prefs.eyeM) ? prefs.eyeM : world.eyeHeight);
  function liftNow() { if (lift0 != null) return lift0; const y = head.pos.y, eye = eyeTarget(), floor = refType === 'local-floor';
    if (prefs.height === 'standing') { lift0 = eye - y; floorWhy = 'standing chosen'; }
    else if (floor && Number.isFinite(prefs.floorLift) && y + prefs.floorLift > 1.0 && y + prefs.floorLift < 1.95) { lift0 = prefs.floorLift; floorWhy = 'saved'; }
    else if (floor && y >= EYE_OK[0] && y <= EYE_OK[1]) { lift0 = 0; floorWhy = 'device'; }
    else { lift0 = eye - y; floorWhy = 'assumed'; say('Your height was set to standing: the glasses gave no usable floor. If it is wrong, stand straight and press Set floor on the panel.'); }
    if (diagX) diagX.event('floor', { why: floorWhy, deviceEyeM: +y.toFixed(3), liftM: +lift0.toFixed(3), eyeM: +(y + lift0).toFixed(3), refType });
    return lift0; }
  function floorTo(lift, why) { if (!session || !placed || !head.ok) return false; lift0 = lift; floorWhy = why; W.elements[13] = lift0; setRig(); if (refType === 'local-floor') { prefs.floorLift = +lift0.toFixed(3); savePrefs(prefs); }
    if (diagX) diagX.event('floor', { why, deviceEyeM: +head.pos.y.toFixed(3), liftM: +lift0.toFixed(3), eyeM: +(head.pos.y + lift0).toFixed(3), refType }); caseSig = ''; return true; }
  const setFloor = () => { if (floorTo(eyeTarget() - head.pos.y, 'set')) say(`Floor set: your eyes are at ${eyeTarget().toFixed(2)} m. Lower me and Raise me adjust it.`); };
  const nudgeFloor = (d) => { if (floorTo((lift0 || 0) + d, 'nudged')) say(`Eye height ${(head.pos.y + lift0).toFixed(2)} m.`); };

  /** Tell the session where the room is (W: the device's space to the room's). Every way of moving that is not your own legs ends here. */
  function setRig() { Winv.copy(W).invert(); const p = V3(), q = new THREE.Quaternion(); Winv.decompose(p, q, tmp2);
    renderer.xr.setReferenceSpace(baseRef.getOffsetReferenceSpace(new XRRigidTransform({ x: p.x, y: p.y, z: p.z, w: 1 }, { x: q.x, y: q.y, z: q.z, w: q.w }))); }

  // ------------------------------------------------------------------ moving: your legs, the puck, a stick, the keys (10 Dec 2026)
  // LEGS. The session is 1:1 with the floor, so a real step was always a step in the picture. What did not follow was the GAME: it
  // kept you at the place you last chose (world.P), so the room you were "in", the place marked as yours and where a panel was put
  // were where you had been, not where you were. Every frame now the game is told where your head is (syncGame): world.P and the
  // facing follow you, and the case's place becomes the one you have walked onto (within 0.7 m of its spot).
  // THE PUCK. NOT SEEN ON A DEVICE, and what the XREAL puck reports to a web page is not known: on 7 Dec the Aura's browser listed,
  // beside the two hands, one extra 'controller or pointer' source, and the flat device test saw a mouse and a keyboard. So three
  // routes are taken, whichever the device gives: (1) a source that is not a hand and has stick or touchpad axes: push forward or
  // back to glide where you look, flick left or right to turn 30 degrees; (2) a source that is not a hand and only presses (select):
  // a short press with its ray on the floor steps you there, a press held glides you where you look until it is let go; (3) the
  // arrow keys or W A S D. A glide stops at furniture and walls (the game's own free-floor test); your own legs are never stopped.
  const MOVE = { speed: 1.2, hold: 0.35, snap: Math.PI / 6, dead: 0.25, flick: 0.6 }, lastP = V3(), keysDown = new Set(); let rigYaw = 0, puck = null, snapArmed = true, moved = { glideM: 0, steps: 0, turns: 0, by: null };
  const eyesRoom = (out) => out.copy(head.pos).applyMatrix4(W);
  function shift(dx, dz, dyaw = 0) { const e = eyesRoom(V3());
    if (dyaw) { W.premultiply(new THREE.Matrix4().makeTranslation(-e.x, 0, -e.z)).premultiply(new THREE.Matrix4().makeRotationY(dyaw)).premultiply(new THREE.Matrix4().makeTranslation(e.x, 0, e.z)); rigYaw += dyaw; }
    if (dx || dz) W.premultiply(new THREE.Matrix4().makeTranslation(dx, 0, dz)); setRig(); lastP.set(e.x + dx, 0, e.z + dz); }
  function glide(sign, dt, by) { const f = V3(0, 0, -1).applyQuaternion(head.quat).transformDirection(W); f.y = 0; if (f.lengthSq() < 1e-4) return; f.normalize();
    const e = eyesRoom(V3()), dx = f.x * sign * MOVE.speed * dt, dz = f.z * sign * MOVE.speed * dt, ok = (x, z) => !world.free || world.free(x, z) || !world.free(e.x, e.z);
    if (ok(e.x + dx, e.z + dz)) shift(dx, dz); else if (ok(e.x + dx, e.z)) shift(dx, 0); else if (ok(e.x, e.z + dz)) shift(0, dz); else return; moved.glideM += Math.hypot(dx, dz); moved.by = by; }
  function floorStep(r, by) { if (r.direction.y > -0.05) return false; const k = -r.origin.y / r.direction.y; if (k < 0.3 || k > 10) return false; const at = r.at(k, V3()), f = world.nearestFree(at.x, at.z), e = eyesRoom(V3()); shift(f[0] - e.x, f[1] - e.z); moved.steps++; moved.by = by; if (diagX) diagX.event('move-step', { by, distM: +Math.hypot(f[0] - e.x, f[1] - e.z).toFixed(2) }); return true; }
  function turn(sgn, by) { shift(0, 0, -sgn * MOVE.snap); moved.turns++; moved.by = by; }
  function puckDown(i) { if (!session || !placed) return; puck = { i, t0: t, glid: false }; }
  function puckUp(i) { if (!puck || puck.i !== i) return; const k = puck; puck = null; if (k.glid) return; const c = ctrls[i]; if (c && c.ray.visible) floorStep(rayOf(c), 'press'); }
  addEventListener('keydown', (e) => { if (!session || e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key.toLowerCase(); if (['arrowup', 'arrowdown', 'w', 's'].includes(k)) { keysDown.add(k); e.preventDefault(); } else if (!e.repeat && ['arrowleft', 'a'].includes(k)) { turn(-1, 'keys'); e.preventDefault(); } else if (!e.repeat && ['arrowright', 'd'].includes(k)) { turn(1, 'keys'); e.preventDefault(); } });
  addEventListener('keyup', (e) => keysDown.delete(e.key.toLowerCase()));
  function moveFrame(dt) {
    if (!placed || !head.ok || needPlace) return;
    for (const q of ctrls) { const gp = q.raw && !q.raw.hand && q.raw.gamepad, a = gp && gp.axes; if (!a || a.length < 2) continue; let x = a[0], y = a[1]; if (a.length >= 4 && Math.hypot(a[2], a[3]) > Math.hypot(x, y)) { x = a[2]; y = a[3]; }
      if (Math.abs(y) > MOVE.dead && Math.abs(y) >= Math.abs(x)) glide(-y, dt, 'axes'); else if (Math.abs(x) > MOVE.flick) { if (snapArmed) { snapArmed = false; turn(Math.sign(x), 'axes'); } } else if (Math.abs(x) < 0.3) snapArmed = true; }
    if (puck && ctrls[puck.i] && ctrls[puck.i].raw && t - puck.t0 > MOVE.hold) { puck.glid = true; glide(1, dt, 'press'); } else if (puck && !(ctrls[puck.i] && ctrls[puck.i].raw)) puck = null;
    if (keysDown.has('arrowup') || keysDown.has('w')) glide(1, dt, 'keys'); if (keysDown.has('arrowdown') || keysDown.has('s')) glide(-1, dt, 'keys');
  }
  /** The game is told where you are. A jump of the game's own position that this file did not make (a case beginning, a bay opened) is a move to a place: you are stood there. */
  function syncGame() {
    if (!placed || !head.ok || needPlace) return; const P = world.P;
    if (Math.hypot(P.x - lastP.x, P.z - lastP.z) > 0.9) { needPlace = true; return; }
    const e = eyesRoom(tmp), right = tmp2.set(1, 0, 0).applyQuaternion(head.quat), yaw = rigYaw - Math.PI + Math.atan2(-right.z, right.x);
    P.x = e.x; P.z = e.z; P.vx = P.vz = 0; lastP.set(e.x, 0, e.z); world.cam.yaw = yaw; if ('yaw' in P) P.yaw = yaw;
    if (ctx && periop && periop.views && periop.viewSpot && frames % 15 === 0) { let bk = null, bd = 0.7; for (const [k] of periop.views) { try { const sp = periop.viewSpot(k), f = world.nearestFree(sp[0], sp[1]), d = Math.hypot(f[0] - e.x, f[1] - e.z); if (d < bd) { bd = d; bk = k; } } catch { /* the room is still arriving */ } }
      if (bk && periop.place !== bk) { periop.place = bk; caseSig = ''; } }
  }

  // ------------------------------------------------------------------ panels you can move (10 Dec 2026)
  // Point a hand's ray (or the puck's) at an empty part of the case panel, the diagnostics panel, the large vital signs or the
  // ventilator panel, pinch and hold, and it goes with the ray, turned to face you; nearer or further as the hand is drawn in or
  // pushed out. Let go and it stays there, in the room: it no longer follows you from place to place. "Put the panels back" on the
  // case panel undoes it. A pinch on a button still presses the button.
  const homes = new Map(), anyPinned = () => !!(casePanel && (casePanel.pinned || vitMain.pinned || homes.size));
  function unpinAll() { if (!casePanel) return; casePanel.pinned = vitMain.pinned = false; for (const [m, h] of homes) { m.position.copy(h.p); m.quaternion.copy(h.q); m.updateMatrixWorld(true); } homes.clear(); if (session && placed) anchorPanels(); caseSig = ''; }
  /** The movable panel a ray is on where it has no button: { mesh, holder, point, distance } or null. */
  function movableOn(r) {
    const ph = panelHit(r); if (ph) return ph.row ? null : { mesh: ph.P.mesh, holder: ph.P === casePanel ? casePanel : null, point: ph.ph.point.clone(), distance: ph.ph.distance };
    caster.ray.copy(r); caster.camera = camera; let best = null; const vent = world.scene.getObjectByName('xr_vent_panel');
    for (const [mesh, holder] of [[vitMain.mesh, vitMain], [vent, null]]) { if (!mesh || !mesh.visible) continue; const hit = caster.intersectObject(mesh, false)[0]; if (hit && (!best || hit.distance < best.distance)) best = { mesh, holder, point: hit.point.clone(), distance: hit.distance }; }
    return best;
  }
  function dragStart(i, mv) { const c = ctrls[i], r = rayOf(c); mv.mesh.updateWorldMatrix(true, false); if (!mv.holder && mv.mesh.name === 'xr_vent_panel' && !homes.has(mv.mesh)) homes.set(mv.mesh, { p: mv.mesh.position.clone(), q: mv.mesh.quaternion.clone() });
    return { mesh: mv.mesh, holder: mv.holder, local: mv.mesh.worldToLocal(mv.point.clone()), d0: mv.distance, h0: Math.max(0.12, r.origin.distanceTo(camera.position)), from: mv.mesh.position.clone() }; }
  function dragFrame(s) { const c = ctrls[s.i]; if (!c || !c.ray.visible) return; const r = rayOf(c), m = s.move, k = THREE.MathUtils.clamp((r.origin.distanceTo(camera.position) / m.h0) ** 2, 0.35, 3), at = r.at(THREE.MathUtils.clamp(m.d0 * k, 0.35, 6), V3());
    m.mesh.position.copy(at); m.mesh.lookAt(camera.position); m.mesh.position.sub(tmp.copy(m.local).applyQuaternion(m.mesh.quaternion)); m.mesh.updateMatrixWorld(true); }
  function dragEnd(s) { const m = s.move; if (m.holder) m.holder.pinned = true; caseSig = ''; if (diagX) diagX.event('panel-moved', { panel: m.mesh === casePanel.mesh ? 'case' : m.mesh === vitMain.mesh ? 'vitals' : m.mesh.name === 'xr_vent_panel' ? 'ventilator' : 'diagnostics', movedM: +m.mesh.position.distanceTo(m.from).toFixed(2) }); }
  function go(k) { if (!periop || !periop.case || !periop.setView) return false; periop.setView(k); needPlace = true; scroll = null; return true; }
  /** The case panel: 1.2 m from where you stand, to one side of where you face (the side further from the machine, the monitor and the patient), turned to you. */
  let anchorOutside = false;
  function anchorPanels() {
    const P = world.P, yaw = world.cam.yaw, keys = [];
    if (ctx) { try { const m = ctx.machine; if (m) keys.push(m.getWorldPosition(V3())); const scr = monitorScreen(); if (scr) keys.push(new THREE.Box3().setFromObject(scr).getCenter(V3())); if (ctx.TABLE) keys.push(V3(ctx.TABLE.x, 1, ctx.TABLE.z)); } catch { /* the room is still arriving */ } }
    let best = null, bestD = -1;
    // The ventilator panel (js/xr_vent_panel.js) stands over the machine's screen and, from the Machine place, can be in front of this panel: from there the case panel is put the other side of it, or turned further round, until the two are at least 0.62 rad apart as seen from where you stand (engineering assumption: half the case panel's width at 1.2 m is 0.37 rad, the ventilator panel's 0.23 rad at 1 m, and a margin).
    const vent = ctx ? world.scene.getObjectByName('xr_vent_panel') : null, vA = vent && vent.visible ? Math.atan2(vent.position.x - P.x, vent.position.z - P.z) : null, apart = (a) => { if (vA == null) return 9; let d = Math.abs(a - vA) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
    for (const wide of vA == null ? [PANEL.side] : [PANEL.side, 0.95, 1.25]) { for (const sgn of [1, -1]) { const a = yaw + sgn * (ctx ? wide : 0), at = V3(P.x + Math.sin(a) * PANEL.dist, PANEL.y, P.z + Math.cos(a) * PANEL.dist), d = keys.length ? Math.min(...keys.map((k) => Math.hypot(k.x - at.x, k.z - at.z))) : 1; if (apart(a) >= 0.62 && d > bestD + 0.05) { bestD = d; best = at; } } if (best) break; }
    if (!best) { const a = yaw + (ctx ? PANEL.side : 0); best = V3(P.x + Math.sin(a) * PANEL.dist, PANEL.y, P.z + Math.cos(a) * PANEL.dist); }
    ventSeen = !!(vent && vent.visible);
    if (!casePanel.pinned) { casePanel.mesh.position.copy(best); casePanel.mesh.lookAt(P.x, PANEL.y + 0.12, P.z); } anchorOutside = !ctx;
    anchorVitals();
  }
  const monitorScreen = () => { const cl = clinical(); try { return cl && (cl.screenIn ? cl.screenIn('monitor', (ctx && ctx.room) || 'or') : cl.screens && cl.screens.monitor) || null; } catch { return null; } };
  function anchorVitals() {
    const scr = ctx ? monitorScreen() : null; vitMain.mesh.visible = !!ctx; if (vitMain.pinned) return;
    if (scr) { scr.updateWorldMatrix(true, false); const b = new THREE.Box3().setFromObject(scr), c = b.getCenter(V3()), nA = scr.geometry.attributes.normal, n = nA ? V3().fromBufferAttribute(nA, 0).transformDirection(scr.matrixWorld) : V3(1, 0, 0); if (ctx.TABLE && n.dot(V3(ctx.TABLE.x - c.x, 0, ctx.TABLE.z - 1.3 - c.z)) < 0) n.negate(); n.y = 0; n.normalize();
      vitMain.mesh.position.set(c.x + n.x * 0.04, b.max.y + 0.06 + VIT.h / 2, c.z + n.z * 0.04); vitMain.mesh.lookAt(vitMain.mesh.position.x + n.x, vitMain.mesh.position.y, vitMain.mesh.position.z + n.z); }
    else if (ctx && ctx.TABLE) { vitMain.mesh.position.set(ctx.TABLE.x, 1.95, ctx.TABLE.z + 0.9); vitMain.mesh.lookAt(ctx.TABLE.x, 1.6, ctx.TABLE.z - 1.26); }
  }

  // ------------------------------------------------------------------ what the panels say
  const strip = () => (periop && periop.kits ? periop.kits.find((k) => k.name === 'vitalsStrip') : null);
  /** The vital signs exactly as js/vitals_strip.js has them ("--" for a channel whose sensor is not on). */
  function vitals() { const s = strip(); if (!s || !ctx) return null; try { return s.state().values; } catch { return null; } }
  function drawVitals() {
    const v = vitals(), sig = JSON.stringify(v); if (sig === vitSig) return; vitSig = sig; vitDrawn = v;
    const { g, pw, ph } = vitMain; g.clearRect(0, 0, pw, ph); g.fillStyle = 'rgba(4,7,10,.9)'; rr(g, 0, 0, pw, ph, 28); g.fill(); g.strokeStyle = LINE; g.lineWidth = 3; rr(g, 2, 2, pw - 4, ph - 4, 28); g.stroke();
    if (!v) { g.fillStyle = DIM; g.font = FONT(44); g.textAlign = 'center'; g.fillText('Vital signs: no case is running', pw / 2, ph / 2 + 14); vitMain.tex.needsUpdate = true; return; }
    const cells = [['HR', v.hr, '/min', '#3ee06a'], ['SpO₂', v.spo2, '%', '#4cc9ff'], ['NIBP', v.nibp, 'mmHg', '#e8edf0'], ['EtCO₂', v.etco2, 'mmHg', '#f2d24b'], ['RR', v.rr, '/min', '#f2d24b']]; if (v.agent) cells.push(['Agent', v.agent, 'et', '#d6a3ff']);
    const cw = pw / cells.length; g.textAlign = 'center';
    cells.forEach(([lbl, val, unit, col], i) => { const x = cw * i + cw / 2, off = /^--/.test(String(val)); g.globalAlpha = off ? 0.38 : 1; g.fillStyle = col; g.font = FONT(38, 600); g.fillText(lbl, x, 62);
      const big = String(val).length > 5 ? 64 : 96; g.font = MONO(big); g.fillText(String(val), x, 62 + 124 - (96 - big) / 3); g.font = FONT(30); g.globalAlpha = off ? 0.3 : 0.7; g.fillText(off ? 'not connected' : unit, x, 262); g.globalAlpha = 1;
      if (i) { g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(cw * i - 1, 30, 2, ph - 60); } });
    vitMain.tex.needsUpdate = true;
  }
  /** The case panel's content, read from the page's own case panel (#caseHud), so that the two never disagree. Each row that
   *  can be pressed carries the page element a press clicks. */
  function caseModel() {
    const H = document.getElementById('caseHud'), C = periop && periop.case, run = periop && periop.run, txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
    const held = hands.held ? (typeof hands.held.label === 'function' ? hands.held.label(null) : hands.held.label) || hands.held.id : null;
    const PE = pageEl(); if (PE) { const T = PE.textContent; return { page: true, el: PE, key: places.isOpenKey && places.isOpenKey('debrief') ? 'debrief' : 'panel', sig: T.length + ':' + T.slice(0, 80) + ':' + T.slice(-80) + ':' + PE.querySelectorAll('button.on').length, held, notice }; }
    if (!C || !run || !H) return { none: true, held, notice };
    const m = { speeds: [...H.querySelectorAll('[data-speed]')].map((b) => ({ n: +b.dataset.speed, on: b.classList.contains('on'), el: b })), pause: H.querySelector('[data-pause]') ? { text: txt(H.querySelector('[data-pause]')), on: H.querySelector('[data-pause]').classList.contains('on'), el: H.querySelector('[data-pause]') } : null, title: txt(H.querySelector('h2')), clock: txt(H.querySelector('#cClock')), started: !!run.started, place: periop.place, said: C.lastSay || txt(H.querySelector('#cSaid')) || '', held, notice, phases: [], steps: [], log: [], mode: run.mode, sheet: !!run.sheet, end: H.querySelector('[data-end]'), endLabel: txt(H.querySelector('[data-end]')) };
    if (run.sheet) return m;
    if (!run.started) { m.start = H.querySelector('[data-start="list"]'); m.brief = txt(H.querySelector('.body p')); return m; }
    const secs = [...H.querySelectorAll('.body section.ph')];
    if (!secs.length && run.mode === 'list' && !C.drill) { const tb = H.querySelector('[data-tab="steps"]'); if (tb && !tb.classList.contains('on')) tb.click(); }      // the step list is what the panel shows: bring the page's panel back to it
    for (const s of secs) { const hb = s.querySelector('.phh'), open = s.classList.contains('open'); m.phases.push({ title: txt(hb && hb.querySelector('b')), count: txt(hb && hb.querySelector('span')), open, cur: s.classList.contains('cur'), el: hb && hb.tagName === 'BUTTON' ? hb : null });
      if (open) for (const b of s.querySelectorAll('.acts button.do')) m.steps.push({ text: txt(b.querySelector('span')) || txt(b), did: b.classList.contains('did'), rec: !!b.dataset.fx, el: b }); }
    if (!secs.length) { for (const b of H.querySelectorAll('.body button.do')) m.steps.push({ text: txt(b.querySelector('span')) || txt(b), did: b.classList.contains('did'), rec: !!b.dataset.fx, el: b }); for (const li of H.querySelectorAll('.body .log li')) m.log.push(txt(li)); }
    return m;
  }
  function drawCase(force = false) {
    const m = caseModelNow = caseModel(), sig = JSON.stringify(m, (k, v) => (k === 'el' || k === 'start' || k === 'end' ? (v ? 1 : 0) : v)) + '|' + hoverRow + '|' + (scroll ?? 'a') + '|' + (endArmed ? 1 : 0) + '|' + pageView.pageNo; if (sig === caseSig && !force) return; caseSig = sig;
    const P = casePanel, { g, pw, ph } = P, rows = P.rows = []; g.clearRect(0, 0, pw, ph); g.fillStyle = GLASS; rr(g, 0, 0, pw, ph, 36); g.fill(); g.strokeStyle = LINE; g.lineWidth = 3; rr(g, 2, 2, pw - 4, ph - 4, 36); g.stroke(); g.textBaseline = 'alphabetic';
    const button = (x, y, w, h, label, fn, { on = false, px = 32, sub = null, id = label } = {}) => { const i = rows.length, hov = i === hoverRow; rows.push({ x, y, w, h, fn, id }); g.fillStyle = on ? '#f4f4f2' : hov ? 'rgba(255,255,255,.24)' : 'rgba(255,255,255,.07)'; rr(g, x, y, w, h, 16); g.fill(); g.strokeStyle = hov ? '#fff' : LINE; g.lineWidth = hov ? 4 : 2; rr(g, x, y, w, h, 16); g.stroke(); g.fillStyle = on ? '#0b0d10' : INK; g.font = FONT(px, 500); g.textAlign = 'center'; g.fillText(label, x + w / 2, y + h / 2 + px * 0.35 - (sub ? px * 0.45 : 0)); if (sub) { g.font = FONT(26); g.fillStyle = on ? '#333' : DIM; g.fillText(sub, x + w / 2, y + h / 2 + 30); } g.textAlign = 'left'; };
    if (m.page) { pageView.draw(P, { E: m.el, key: m.key, hoverRow, leave: () => { leave(); }, back: m.key === 'debrief' ? backToBay : null }); return; }
    const L = 36, LW = 560, RX = 640, RW = pw - RX - 36; let y = 72;
    // ---- left column: who, the clock, what was said, the places, your hand, leaving
    g.textAlign = 'left'; g.fillStyle = INK; g.font = FONT(44, 600); g.fillText(wrap(g, m.none ? 'No case is running' : m.title || 'The case', LW - 190, 1)[0] || '', L, y);
    if (m.clock) { g.font = MONO(48); g.textAlign = 'right'; g.fillText(m.clock, L + LW, y); g.textAlign = 'left'; }
    y += 30; g.fillStyle = 'rgba(255,255,255,.06)'; rr(g, L, y, LW, 262, 18); g.fill(); g.fillStyle = DIM; g.font = FONT(26, 600); g.fillText(m.none ? 'XR' : 'LAST SAID', L + 20, y + 40);
    g.fillStyle = INK; g.font = FONT(40); const saidText = m.none ? 'You can look round from here. A case is started from a pre-op bay: the button on the right takes you there.' : m.sheet ? 'The case has ended. The debrief is a flat panel: leave XR to read it.' : m.said || (m.started ? '' : m.brief || '');
    wrap(g, saidText, LW - 40, 4).forEach((l, i) => g.fillText(l, L + 20, y + 92 + i * 48)); y += 262;      // the box is 262 high (it was 300) so that the speed buttons can be as tall as the place buttons (8 Dec 2026)
    y += 18; g.font = FONT(30); g.fillStyle = m.notice ? WARM : DIM; wrap(g, m.notice || (m.none ? '' : 'Pinch to select. Pinch on nothing puts down what you hold. Pinch an empty part of a panel and drag to move it.'), LW, 3).forEach((l, i) => g.fillText(l, L, y + 30 + i * 38)); y += 3 * 38 + 14;
    if (!m.none && periop.views) { const n = periop.views.length, gap = 10, bw = (LW - gap * (n - 1)) / n; periop.views.forEach(([k, name], i) => button(L + i * (bw + gap), y, bw, 96, name.split(' ')[0], () => go(k), { on: m.place === k, px: 32, sub: name.split(' ').slice(1).join(' ') || null, id: 'place:' + k })); }
    y += 96 + 18;
    // the case clock's speed (the page's own buttons: [data-speed] is C.setSpeed(n), 1x 2x 4x 8x) and its pause button, clicked through the page's own elements so that it is the same call as on the flat page
    if (!m.none && m.started && !m.sheet && m.speeds && m.speeds.length) { const items = [...(m.pause ? [{ k: 'pause', label: m.pause.text || 'Pause', el: m.pause.el, on: m.pause.on }] : []), ...m.speeds.map((s) => ({ k: 'speed:' + s.n, label: s.n + '×', el: s.el, on: s.on }))], gap = 8, bw = (LW - gap * (items.length - 1)) / items.length;
      items.forEach((it, i) => button(L + i * (bw + gap), y, bw, 96, it.label, () => it.el.click(), { on: it.on, px: it.k === 'pause' ? 28 : 34, id: it.k })); y += 96 + 10; }      /* 96 high, like the place buttons: 56 was reported too small (8 Dec 2026) */
    if (m.held) { g.fillStyle = 'rgba(240,180,90,.14)'; rr(g, L, y, LW, 150, 18); g.fill(); g.fillStyle = WARM; g.font = FONT(26, 600); g.fillText('IN YOUR HAND', L + 20, y + 38); g.fillStyle = INK; g.font = FONT(36); g.fillText(wrap(g, m.held, LW - 40, 1)[0] || '', L + 20, y + 84); button(L + LW - 250, y + 96, 234, 46, 'Put it back', () => { hands.back(); }, { px: 28, id: 'back' }); }
    button(L, ph - 36 - 84, 168, 84, 'Leave XR', () => { leave(); }, { px: 30, id: 'leave' });
    if (m.end) button(L + 180, ph - 36 - 84, 200, 84, endArmed ? 'Press again' : m.endLabel || 'End the case', () => endCase(), { px: 30, on: !!endArmed, id: 'end' });
    if (diagX) button(L + 392, ph - 36 - 84, 168, 84, 'Diagnostics', () => { diagX.toggle(); caseSig = ''; }, { px: 30, on: diagX.open, id: 'diag' });      // the diagnostics panel (js/xr_diag.js)
    { const fy = ph - 36 - 84 - 76, pin = anyPinned(), n = pin ? 4 : 3, gap = 8, bw = (LW - gap * (n - 1)) / n;      // the floor (see liftNow) and, when a panel has been moved, the panels' undo
      button(L, fy, bw, 62, 'Set floor', () => setFloor(), { px: 26, id: 'floor:set' }); button(L + (bw + gap), fy, bw, 62, 'Lower me', () => nudgeFloor(-FLOOR_STEP), { px: 26, id: 'floor:down' }); button(L + 2 * (bw + gap), fy, bw, 62, 'Raise me', () => nudgeFloor(FLOOR_STEP), { px: 26, id: 'floor:up' });
      if (pin) button(L + 3 * (bw + gap), fy, bw, 62, 'Panels back', () => unpinAll(), { px: 26, id: 'unpin' }); }
    // ---- right column: the steps
    g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(RX - 22, 40, 2, ph - 80); let ry = 44;
    if (m.none || m.sheet) { g.fillStyle = DIM; g.font = FONT(36); wrap(g, m.sheet ? 'The debrief is not shown here: leave XR to read it.' : 'No case is running. Go to the pre-op bay to start one, or leave XR.', RW, 4).forEach((l, i) => g.fillText(l, RX, ry + 60 + i * 46));
      if (m.none) button(RX, ry + 280, RW, 110, 'Go to pre-op bay 1', () => openBay(1), { px: 40, sub: 'Its panel opens here: choose how to start', id: 'bay:1' }); }
    else if (!m.started) { g.fillStyle = INK; g.font = FONT(40); wrap(g, 'The clock has not started.', RW, 2).forEach((l, i) => g.fillText(l, RX, ry + 50 + i * 48)); ry += 90;
      if (m.start) button(RX, ry, RW, 120, 'Start with the step list', () => m.start.click(), { px: 40, sub: 'Recorded as assisted practice', id: 'start:list' }); ry += 150; g.fillStyle = DIM; g.font = FONT(30); wrap(g, 'Running a case from memory needs typing or speech, which XR does not have yet.', RW, 3).forEach((l, i) => g.fillText(l, RX, ry + 30 + i * 38)); }
    else {
      const stepH = (s) => { g.font = FONT(44); return Math.max(1, wrap(g, s.text, RW - 86, 2).length) * 50 + 22; }, headH = 56;
      const fixed = m.phases.length * headH, room = ph - 44 - 40 - fixed, hs = m.steps.map(stepH), total = hs.reduce((a, b) => a + b, 0); let from = 0, to = m.steps.length;
      if (total > room) { const firstUndone = Math.max(0, m.steps.findIndex((s) => !s.did)); from = Math.min(scroll ?? Math.max(0, firstUndone - 1), m.steps.length - 1); let used = 64 * 2; to = from; while (to < m.steps.length && used + hs[to] <= room) used += hs[to++]; if (to === from) to = from + 1; }
      const phaseRow = (p) => { const i = rows.length, hov = i === hoverRow; if (p.el) rows.push({ x: RX, y: ry, w: RW, h: headH - 6, fn: () => { scroll = null; p.el.click(); }, id: 'phase:' + p.title }); g.fillStyle = p.open ? 'rgba(255,255,255,.16)' : hov ? 'rgba(255,255,255,.2)' : 'rgba(255,255,255,.05)'; rr(g, RX, ry, RW, headH - 6, 12); g.fill(); g.fillStyle = p.cur ? WARM : INK; g.font = FONT(32, p.open ? 600 : 500); g.fillText(p.title, RX + 16, ry + 36); g.fillStyle = DIM; g.textAlign = 'right'; g.fillText(p.count, RX + RW - 16, ry + 36); g.textAlign = 'left'; ry += headH; };
      const stepRow = (s, h) => { const i = rows.length, hov = i === hoverRow; rows.push({ x: RX, y: ry, w: RW, h: h - 6, fn: () => s.el.click(), id: 'step:' + s.text }); g.fillStyle = hov ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.03)'; rr(g, RX, ry, RW, h - 6, 12); g.fill(); if (hov) { g.strokeStyle = '#fff'; g.lineWidth = 3; rr(g, RX, ry, RW, h - 6, 12); g.stroke(); }
        g.strokeStyle = s.did ? '#3ee06a' : 'rgba(255,255,255,.5)'; g.lineWidth = 4; rr(g, RX + 16, ry + 14, 40, 40, 8); g.stroke(); if (s.did) { g.beginPath(); g.moveTo(RX + 24, ry + 35); g.lineTo(RX + 33, ry + 45); g.lineTo(RX + 49, ry + 22); g.stroke(); }
        g.fillStyle = s.did ? DIM : INK; g.font = FONT(44); wrap(g, s.text, RW - 86, 2).forEach((l, k) => g.fillText(l, RX + 74, ry + 46 + k * 50)); ry += h; };
      if (!m.phases.length && !m.steps.length) { g.fillStyle = DIM; g.font = FONT(34); wrap(g, m.mode === 'memory' ? 'You are running this from memory: that needs typing or speech, which XR does not have yet. What you do with your hands is still recorded.' : 'The step list is not on the page\'s panel.', RW, 6).forEach((l, i) => g.fillText(l, RX, ry + 44 + i * 44)); ry += 290; g.fillStyle = INK; g.font = FONT(32); m.log.slice(-6).forEach((l) => { g.fillText(wrap(g, l, RW, 1)[0] || '', RX, ry); ry += 42; }); }
      if (!m.phases.length) m.steps.slice(from, to).forEach((s, i) => stepRow(s, hs[from + i]));
      for (const p of m.phases) { phaseRow(p); if (!p.open) continue;
        if (from > 0) { button(RX, ry, RW, 54, `▲ ${from} earlier`, () => { scroll = Math.max(0, from - 3); }, { px: 30, id: 'earlier' }); ry += 64; }
        m.steps.slice(from, to).forEach((s, i) => stepRow(s, hs[from + i]));
        if (to < m.steps.length) { button(RX, ry, RW, 54, `▼ ${m.steps.length - to} more`, () => { scroll = Math.min(m.steps.length - 1, to - 1); }, { px: 30, id: 'more' }); ry += 64; } }
    }
    P.tex.needsUpdate = true;
  }
  function drawTip(tip) {
    const sig = tip ? JSON.stringify(tip) : ''; if (sig === tipSig) return; tipSig = sig; if (!tip) return;
    const { g, pw, ph } = tipPanel; g.clearRect(0, 0, pw, ph); g.fillStyle = 'rgba(8,11,14,.9)'; rr(g, 0, 0, pw, ph, 30); g.fill(); g.textAlign = 'center'; g.fillStyle = INK; g.font = FONT(58, 600); g.fillText(wrap(g, tip.label, pw - 40, 1)[0] || '', pw / 2, 84);
    g.font = FONT(46); g.fillStyle = tip.far || tip.refused ? '#ff9a8c' : WARM; g.fillText(wrap(g, (tip.far ? 'Too far: choose a nearer place' : tip.verb) + (tip.value != null ? '  ·  ' + tip.value : ''), pw - 40, 1)[0] || '', pw / 2, 166); tipPanel.tex.needsUpdate = true;
  }

  /** "End the case": the page's own button, asked twice (a prompt, not a rule), so a stray select does not end a case. The debrief then opens in the room. */
  function endCase() { const H = document.getElementById('caseHud'), b = H && H.querySelector('[data-end]'); if (!b) return; const now = performance.now(); if (endArmed && now - endArmed < 6000) { endArmed = 0; caseSig = ''; b.click(); return; } endArmed = now; caseSig = ''; say('Press "End the case" again within 6 seconds to end it. The debrief opens here.'); }
  /** A pre-op bay: the world's own station for it, its panel opened (drawn here), and you stand where the world puts you. */
  function openBay(n) { try { world.open('bay' + n); needPlace = true; scroll = null; caseSig = ''; } catch (e) { console.warn('xr: bay', e); say('The bay could not be opened from here.'); } }
  /** After the debrief: the page's own "Send the patient to recovery and clear the room", then the bay the patient came from (bay 1 if none). */
  function backToBay() { const run = periop && periop.run, n = run && run.from >= 0 ? run.from + 1 : 1, E = pageEl(), b = E && E.querySelector('[data-m=leave]'); if (b) b.click(); else if (places && places.close) places.close(); setTimeout(() => openBay(n), 250); }

  // ------------------------------------------------------------------ the floor discs
  function buildMarkers() {
    for (const mk of markers) root.remove(mk.g); markers = []; if (!ctx || !periop || !periop.views || !periop.viewSpot) return;
    for (const [k, name] of periop.views) { const g = new THREE.Group(), disc = new THREE.Mesh(new THREE.CircleGeometry(0.2, 40), basic(0xf0b45a, 0.28, { depthTest: true, depthWrite: false })), rim = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.235, 48), basic(0xf0b45a, 0.95, { depthTest: true }));      /* on the floor, behind whatever stands on it: a disc hidden by the table is still on the panel as a button */ disc.rotation.x = rim.rotation.x = -Math.PI / 2; disc.renderOrder = rim.renderOrder = 30;
      const lab = makePanel(0.34, 0.085, 512, 128, renderer); lab.g.fillStyle = 'rgba(8,11,14,.88)'; rr(lab.g, 0, 0, 512, 128, 30); lab.g.fill(); lab.g.fillStyle = WARM; lab.g.font = FONT(64, 600); lab.g.textAlign = 'center'; lab.g.fillText(name, 256, 86); lab.tex.needsUpdate = true; lab.mesh.renderOrder = 31; lab.mesh.position.y = 0.3;
      g.add(disc, rim, lab.mesh); root.add(g); markers.push({ k, name, g, lab: lab.mesh, at: V3() }); }
    placeMarkers();
  }
  function placeMarkers() { for (const mk of markers) { try { const s = periop.viewSpot(mk.k), f = world.nearestFree(s[0], s[1]); mk.at.set(f[0], 0.25, f[1]); mk.g.position.set(f[0], 0.015, f[1]); } catch { /* the room is still arriving */ } } }

  // ------------------------------------------------------------------ pointing and selecting
  const panels = () => (diagX ? [casePanel, diagX.panel] : [casePanel]);
  /** The nearest visible panel (the case panel, or the diagnostics panel) a ray is on, and the row under it: { P, ph, i, row } or null. */
  function panelHit(r) { caster.ray.copy(r); caster.camera = camera; let best = null; for (const P of panels()) { if (!P.mesh.visible) continue; const ph = caster.intersectObject(P.mesh, false)[0]; if (ph && ph.uv && (!best || ph.distance < best.ph.distance)) best = { P, ph }; }
    if (!best) return null; const { P, ph } = best, px = ph.uv.x * P.pw, py = (1 - ph.uv.y) * P.ph, i = P.rows.findIndex((q) => px >= q.x && px <= q.x + q.w && py >= q.y && py <= q.y + q.h); return { P, ph, i, row: P.rows[i] || null }; }
  function rayOf(c) { c.ray.updateWorldMatrix(true, false); ray.origin.setFromMatrixPosition(c.ray.matrixWorld); ray.direction.set(0, 0, -1).transformDirection(c.ray.matrixWorld); return ray; }
  /** What the active ray is on: a row of the case panel, a thing (js/hands.js decides), or a floor disc. */
  function point() {
    const c = ctrls[active]; hot = null; if (!c || !c.src || !c.ray.visible) { hands.aim(NOWHERE); return null; }
    const r = rayOf(c); hands.aim(r);
    const ph = panelHit(r);
    if (ph) { hot = { type: 'panel', P: ph.P, row: ph.i, d: ph.ph.distance, at: ph.ph.point.clone() }; return hot; }
    if (diagX && diagX.captures()) { hands.aim(NOWHERE); return null; }      // the calibration task has the hands: nothing in the room is pointed at meanwhile
    const th = hands.pointed(); if (th) { hot = { type: 'thing', id: th.id, d: r.origin.distanceTo(tmp.fromArray(th.at)), at: V3().fromArray(th.at), far: th.far }; return hot; }
    let best = null, bd = 1e9; for (const mk of markers) { if (!mk.g.visible) continue; const along = tmp.copy(mk.at).sub(r.origin).dot(r.direction); if (along < 0.2) continue; const off = Math.sqrt(r.distanceSqToPoint(mk.at)); if (off < 0.3 && along < bd) { bd = along; best = mk; } }
    if (best) hot = { type: 'marker', k: best.k, d: bd, at: best.at.clone() };
    return hot;
  }
  /** The row of the case panel hand i's ray is on (its id), or null: a pinch from that hand presses it (js/xr_hands.js does not grab an instrument for it). */
  function rayRow(i) { const c = ctrls[i]; if (!c || !c.src || !c.ray.visible || !casePanel || !panels().some((P) => P.mesh.visible)) return null; const hit = panelHit(rayOf(c)); return hit && hit.row ? hit.row.id : null; }
  const rayOnButton = (i) => { if (rayRow(i) != null) return true; const c = ctrls[i]; return !!(c && c.src && c.ray.visible && casePanel && movableOn(rayOf(c))); };      // a button, or an empty part of a panel that can be moved: either way the pinch is the ray's
  function startSelect(i) {
    const c = ctrls[i]; if (!c || !session) return; c.selecting = true; if (xh && xh.begin(i, 'select')) return; rayStart(i); }
  function rayStart(i) {
    const c = ctrls[i]; if (!c || !session || sel) return; active = i; const h = point(); sel = { i, grab: null, dir: rayOf(c).direction.clone(), acc: 0 };
    const mv = movableOn(rayOf(c)); if (mv && (!h || h.type === 'marker' || (h.type === 'panel' && h.P.mesh === mv.mesh) || (h.type === 'thing' && mv.distance < h.d - 0.01))) { sel.move = dragStart(i, mv); return; }
    if (h && h.type === 'thing' && !hands.held && xh && xh.takeFar && c.src && c.src.hand && (h.id === 'air:tube' || h.id === 'air:scope' || h.id === 'air:scope:miller') && xh.takeFar(i, h.id)) { sel = null; say('In your hand: keep your fingers closed to hold it; open your hand to put it back.'); if (diagX) diagX.event('ray-select', { hand: c.src.handedness, hit: 'thing', id: h.id, distM: h.d ? +h.d.toFixed(2) : null, how: 'to the hand' }); return; }      /* a tracked hand's ray on the tube or the laryngoscope, as the fingers close: it goes into that hand's grip and is steered by the hand (js/xr_hands.js takeFar). Taken by the ray alone it rode rigidly on the hand: "it went through my hand ... I couldn't manipulate it" (owner, 11 Dec 2026) */
    if (h && h.type === 'thing') sel.grab = hands.rayDown();      // a bag or a plunger is held from now; a knob is taken hold of
    else if (!h && !hands.held && c.src && !c.src.hand) puckDown(i);      // a pointer that is not a hand, pressed on nothing: it moves you (see "moving")
  }
  function endSelect(i, lost) {
    const c = ctrls[i]; if (c) c.selecting = false; if (xh && xh.endSelect(i)) return; if (!sel || sel.i !== i) return; const s = sel; sel = null;
    if (s.move) { dragEnd(s); return; } if (puck && puck.i === i) { puckUp(i); return; }
    if (s.grab) { hands.rayUp(); return; } if (lost || !session) return;
    const h = point(); if (diagX && !(h && h.type === 'panel' && h.P === diagX.panel)) diagX.event('ray-select', { hand: c && c.src ? c.src.handedness : null, hit: h ? h.type : null, id: h ? (h.id || (h.type === 'panel' ? ((h.P || casePanel).rows[h.row] || {}).id : h.k) || null) : null, distM: h && h.d ? +h.d.toFixed(2) : null, holding: hands.held ? hands.held.id : null }, !h && !hands.held);      // for the log: a select by ray, and whether it was on anything
    if (!h) { if (hands.held) putDown(i); return; }
    if (h.type === 'panel') { const row = (h.P || casePanel).rows[h.row]; if (row) { try { row.fn(); } catch (e) { console.warn('xr: panel', e); } caseSig = ''; } return; }
    if (h.type === 'marker') { if (hands.held && hands.pointed()) hands.pick(); else go(h.k); return; }
    const before = hands.held; hands.pick();
    if (hands.held && hands.held !== before) hands.carryOn(c.grip.visible ? c.grip : c.ray, c.grip.visible ? [0, 0, 0] : [0, 0, -0.06]);      // what you took rides on the hand that took it
    flatGuard();
  }
  /** A pinch (or trigger) on nothing while something is in your hand PUTS IT DOWN (11 Dec 2026: on the glasses the mask and the laryngoscope "stuck to my hand"; the only way back was a button on the panel).
   *  If the ray passes near a ringed place that takes the thing (within 12 cm, or a fifth of the distance), it goes there; otherwise it goes back where it lives. Not when a tracked hand itself holds something (its own opening decides that).
   *  Not modeled: setting a thing down on any surface. ENGINEERING ASSUMPTION: the 12 cm. */
  function putDown(i) { const c = ctrls[i]; if (!hands.held) return; if (xh && ctrls.some((q) => xh.active(q.i))) { hands.pick(); return; }
    const r = c && c.src && c.ray.visible ? rayOf(c) : null; let best = null;
    if (r) for (const mk of hands.marks()) { if (mk.kind !== 'place' || mk.far) continue; const along = tmp.copy(mk.at).sub(r.origin).dot(r.direction); if (along < 0.05) continue; const off = Math.sqrt(r.distanceSqToPoint(mk.at)); if (off < Math.max(0.12, along * 0.2) && (!best || off < best.off)) best = { id: mk.id, off }; }
    const id = hands.held.id; if (best && hands.direct.act(best.id) && !(hands.held && hands.held.id === id)) { if (diagX) diagX.event('put-down', { thing: id, to: best.id, offMm: Math.round(best.off * 1000) }); return; }
    hands.back(); say('Put back where it lives.'); if (diagX) diagX.event('put-down', { thing: id, to: 'home' }); }
  /** In a headset a press on the patient monitor takes a blood pressure now (on the flat page it enlarges the monitor, which a headset cannot show). The reading is the engine's own pressure at this moment, at once: a real cuff takes about half a minute (not modeled). */
  /* 11 Dec 2026 (owner): a reading is asked for, and it takes its time, with the sound of the cuff. CUFF_S is how long from the press to the number: ENGINEERING ASSUMPTION (not a clinical value; a real monitor's time depends on the pressure). */
  const CUFF_S = 18; let cuffBusy = null, actx = null;
  function cuffSound(sec) { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); const t0 = actx.currentTime, up = Math.min(7, sec * 0.4), out = actx.createGain(); out.gain.value = 0.05; out.connect(actx.destination);
      const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(52, t0); o.frequency.linearRampToValueAtTime(64, t0 + up); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(1, t0 + 0.15); g.gain.setValueAtTime(1, t0 + up - 0.1); g.gain.linearRampToValueAtTime(0, t0 + up); const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; o.connect(lp); lp.connect(g); g.connect(out); o.start(t0); o.stop(t0 + up + 0.05);      // the pump
      const steps = Math.max(4, Math.floor((sec - up - 1) / 0.9)); for (let i = 0; i < steps; i++) { const t = t0 + up + 0.5 + i * 0.9, c = actx.createOscillator(), cg = actx.createGain(); c.type = 'square'; c.frequency.value = 900; cg.gain.setValueAtTime(0, t); cg.gain.linearRampToValueAtTime(0.5, t + 0.004); cg.gain.exponentialRampToValueAtTime(0.001, t + 0.05); c.connect(cg); cg.connect(out); c.start(t); c.stop(t + 0.07); }      // the valve letting the cuff down in steps
    } catch (e) { /* no sound */ } }
  world.xrSample = () => (xh && world.xrOn ? xh.sample() : []);      /* js/or_steps.js: where each tracked hand's pinch point and fingertip are */
  world.xrMonitorPress = () => { const C = periop && periop.case; if (!C || !C.cuffNow) { say('No case is running.'); return; } if (!C.mon || !C.mon.nibp) { say('The blood pressure cuff is not on the patient yet.'); return; } if (cuffBusy) { say('The cuff is still measuring.'); return; }
    const sec = /[?&]cufffast\b/.test(location.search) ? 0.4 : CUFF_S; say('Blood pressure: the cuff is inflating.'); cuffSound(sec); if (diagX) diagX.event('cuff-cycle', { seconds: sec }); cuffBusy = setTimeout(() => { cuffBusy = null; const C2 = periop && periop.case; if (!C2 || C2 !== C || !C2.cuffNow) return; const n = C2.cuffNow(); if (n) say(`Blood pressure ${n.sbp}/${n.dbp}, mean ${n.map}.`); }, sec * 1000); };
  /** The drug cart's top (js/drug_bench.js) is laid out as soon as a case runs in a headset: the way to it on the flat page is a sheet a headset cannot show, and the spot on the machine that opens it has no sign. */
  let benchT = 0; function benchOut(dt) { benchT -= dt; if (benchT > 0 || !ctx) return; benchT = 1; try { const k = periop && periop.kits && periop.kits.find((q) => q.name === 'drugs'), b = k && k.bench; if (b && !b.opened && periop.case) b.open(); } catch (e) { console.warn('xr: drug cart', e); }
    try { const run = periop && periop.run; if (periop && periop.case && run && !run.started && !periop.case.drill && periop.start && !/[?&]xrnostart\b/.test(location.search)) { periop.start('list'); if (diagX) diagX.event('case-autostart', {}); } } catch (e) { console.warn('xr: case start', e); } }      /* 11 Dec 2026: in the glasses the monitor showed nothing after the leads, the probe and the cuff were on, because the case's clock only starts at a button on the panel (pressed nine minutes in). In a headset the case starts by itself, with the step list. */

  /** A select can open one of the page's flat panels (the drug drawer, the machine sheet, the full-screen monitor, a station).
   *  None of them is visible in a headset, and an open one would stop the hands. Close it and say so. */
  function flatGuard() {
    let what = null;
    try { const mb = monbig(); if (mb && mb.open) { mb.hide(); what = 'The full-screen monitor'; } } catch { /* not there */ }
    try { const sh = document.getElementById('orKit'); if (sh && !sh.hidden) { const x = sh.querySelector('[data-close]'); if (periop && periop.orKit && periop.orKit.close) periop.orKit.close(); else if (x) x.click(); else sh.hidden = true; what = 'The drug drawer and the machine sheet'; } } catch { /* not there */ }
    if (what) say(`${what} is a flat panel of the page: not shown in XR yet. Leave XR to use it.`);
    if (world.covered && placed && !uncover) world.covered = false;
  }

  // ------------------------------------------------------------------ picture size that follows the frame rate (11 Dec 2026)
  // The owner's first run in the glasses logged 8 to 12 frames a second at 1920 x 1200 an eye. Whether the processor or the graphics chip is the limit cannot be read on the device (no GPU timer), so this TRIES: when the
  // median frame over 3 s is longer than SLOW it asks the browser to draw each eye into a smaller part of the same picture (XRView.requestViewportScale; nothing is rebuilt), one step at a time down to MIN. If a step did not make
  // frames at least 8% shorter, the limit is not the picture's size: the step is taken back and no more are tried this session. It never goes back up by itself (a picture that changes size back and forth is worse).
  // ENGINEERING ASSUMPTIONS: 30 ms, the 0.85 / 0.72 steps, 8%. Recorded in the log as 'view-scale'.
  // 11 Dec 2026, after the second run: the one try the first version made was judged over 3 s that held an 8 s freeze, and it locked itself for the session on that. Now a window counts only if it has 20 frames and none longer than 250 ms; nothing is tried in the first 20 s; a step that did not help is tried once more two minutes later before it is given up; the steps are 0.8 and 0.65.
  const GOV = { slow: 30, steps: [1, 0.8, 0.65], win: 3, wait: 20, minFrames: 20, hitch: 250, retryS: 120 }; let gov = null;
  function govern(dt, vp) { if (!gov) gov = { k: 0, t: 0, ms: [], last: performance.now(), base: null, locked: false, settle: GOV.wait, fails: 0, used: false }; const now = performance.now(), ms = now - gov.last; gov.last = now;
    const sc = GOV.steps[gov.k]; if (gov.k > 0) gov.used = true; if (gov.used) for (const v of vp.views) { if (v.requestViewportScale) v.requestViewportScale(sc); }      /* asked every frame once a step has been taken, so that a step taken back is asked for too */
    if (gov.locked || !placed) return; if (gov.settle > 0) { gov.settle -= ms / 1000; return; } gov.ms.push(ms); gov.t += ms / 1000; if (gov.t < GOV.win) return;
    const clean = gov.ms.length >= GOV.minFrames && !gov.ms.some((q) => q > GOV.hitch), med = gov.ms.sort((a, b) => a - b)[gov.ms.length >> 1]; gov.ms = []; gov.t = 0; if (!clean) return; const can = vp.views[0] && !!vp.views[0].requestViewportScale;
    if (gov.base != null) { const better = med < gov.base * 0.92; if (diagX) diagX.event('view-scale', { scale: sc, medianMs: +med.toFixed(1), beforeMs: +gov.base.toFixed(1), kept: better, tries: gov.fails + 1 }); gov.base = null; if (!better) { gov.k--; gov.fails++; if (gov.fails >= 2) gov.locked = true; else gov.settle = GOV.retryS; return; } gov.fails = 0; }
    if (med > GOV.slow && can && gov.k < GOV.steps.length - 1) { gov.base = med; gov.k++; gov.settle = 1; } }

  // ------------------------------------------------------------------ every XR frame (before the building steps and draws)
  function frame(dt, f) {
    if (!session) return; frames++; t += dt; if (diagX) diagX.frame(dt);      // first: the diagnostics time the frame from here
    if (uncover) { world.covered = false; uncover = false; }
    if (f && baseRef) { const vp = f.getViewerPose(baseRef); if (vp) { govern(dt, vp); const p = vp.transform.position, o = vp.transform.orientation; head.pos.set(p.x, p.y, p.z); head.quat.set(o.x, o.y, o.z, o.w); head.ok = true; } }
    if (needPlace && head.ok) { const first = !placed; applyPlace(); if (first) uncover = true; }      // the next frame is the first one drawn from the place
    else { syncGame(); moveFrame(dt); }
    for (const c of ctrls) { c.line.visible = !!c.src && c.i === active; c.palm.visible = !!c.src && c.grip.visible && !(xh && xh.drawn(c.i)); }
    reclassify(); if (xh) xh.frame(dt); benchOut(dt); if (perfX && perfX.tick) perfX.tick();
    if ((!ctrls[active] || !ctrls[active].src) && !sel) { const o = ctrls.findIndex((q) => q.src); if (o >= 0) active = o; }
    const h = point(), c = ctrls[active]; if (sel && sel.move) dragFrame(sel);
    // a knob in the hand: sweeping the ray sideways turns it
    if (sel && sel.grab && sel.grab.kind === 'turn' && ctrls[sel.i]) { const d = rayOf(ctrls[sel.i]).direction, right = tmp2.setFromMatrixColumn(camera.matrixWorld, 0); sel.acc += tmp.copy(d).sub(sel.dir).dot(right); sel.dir.copy(d); while (Math.abs(sel.acc) >= TURN_STEP) { const sgn = Math.sign(sel.acc); sel.acc -= sgn * TURN_STEP; hands.turn(sel.grab.id, sgn); } }
    // the ray, its end, and the row under it
    const len = h ? Math.max(0.05, h.d) : 2.5; if (c && c.src) c.line.scale.set(1, 1, len); for (const q of ctrls) q.dot.visible = false; if (c && c.src && h) { c.dot.visible = true; c.dot.position.copy(h.type === 'panel' ? h.at : rayOf(c).at(len, tmp)); c.dot.scale.setScalar(Math.max(1, len / 0.8)); }
    const hr = h && h.type === 'panel' && h.P === casePanel ? h.row : -1; if (hr !== hoverRow) { hoverRow = hr; caseSig = ''; } if (diagX) diagX.setHover(h && h.type === 'panel' && h.P === diagX.panel ? h.row : -1);
    // rings and words
    const marks = (hands.marks ? hands.marks() : []).filter((mk) => mk.hover || !/^bigscreen:/.test(mk.id)); let n = 0;      /* not the standing ring on each monitor screen: it invites a tap that opens the flat full-screen monitor, and the vitals panel is above it */
    for (const mk of marks) { const r = rings[n] ||= ring(); n++; r.visible = true; r.position.copy(mk.at); r.quaternion.copy(camera.quaternion); r.scale.setScalar(Math.max(0.03, Math.min(0.16, mk.r * 1.15))); r.material.color.set(mk.kind === 'place' ? 0xf0b45a : 0xffffff); r.material.opacity = mk.far ? 0.35 : mk.hover ? 1 : 0.8; }
    for (; n < rings.length; n++) rings[n].visible = false;
    const tip = h && h.type === 'thing' && hands.tip ? hands.tip() : h && h.type === 'marker' ? { label: (markers.find((q) => q.k === h.k) || {}).name || '', verb: 'Stand here' } : null; drawTip(tip); tipPanel.mesh.visible = !!tip;
    if (tip) { const d = Math.max(0.4, camera.position.distanceTo(h.at)); tipPanel.mesh.position.copy(h.at); tipPanel.mesh.position.y += 0.07 + 0.09 * d; tipPanel.mesh.quaternion.copy(camera.quaternion); tipPanel.mesh.scale.setScalar(d); }
    // the discs: not the one you stand on; their names face you
    for (const mk of markers) { mk.g.visible = !!ctx && periop.place !== mk.k; mk.lab.quaternion.copy(camera.quaternion); const hov = h && h.type === 'marker' && h.k === mk.k; mk.g.children[0].material.opacity = hov ? 0.6 : 0.28; }
    // the small copy of the vital signs: on the left wrist when a left hand is tracked, otherwise low in view (it follows the head loosely)
    const left = ctrls.find((q) => q.src && q.src.handedness === 'left' && q.ray.visible && q.i !== active), vs = vitSmall.mesh; vs.visible = !!ctx;
    if (vs.visible) { if (LX_SCREEN.group && LX_SCREEN.group.visible) { const G = LX_SCREEN.group, hS = 0.26 * VIT.h / VIT.w; vs.position.set(0, -(LX_SCREEN.bottomM + 0.012 + hS / 2), 0.002).applyQuaternion(G.quaternion).add(G.position); vs.quaternion.copy(G.quaternion); vs.userData.on = 'display'; }      /* 9 Dec 2026: while the teaching display is up the strip sits under it, in its plane: where you are looking, and never in front of the picture (riding the left wrist, which holds the laryngoscope at the mouth, it stood between the eye and the display once the head was raised: tools/xr_full_case_check.py) */
      else if (left) { (left.grip.visible ? left.grip : left.ray).getWorldPosition(vs.position); vs.position.y += 0.11; vs.quaternion.copy(camera.quaternion); vs.userData.on = 'wrist'; }
      else { const fwd = tmp.set(0, 0, -1).applyQuaternion(camera.quaternion); fwd.y = 0; if (fwd.lengthSq() < 0.01) fwd.set(0, 0, -1); fwd.normalize(); const want = tmp2.copy(camera.position).addScaledVector(fwd, 0.52); want.y -= 0.34; if (vs.userData.on !== 'low' || vs.position.distanceTo(want) > 0.28) { vs.position.copy(want); vs.userData.on = 'low'; } vs.lookAt(camera.position); } }
    if (noticeT > 0) { noticeT -= dt; if (noticeT <= 0) { notice = ''; caseSig = ''; } }
    if (hands.said && hands.said !== lastSaid) { lastSaid = hands.said; say(hands.said); }      // "step closer", "tap one of the rings": the hands' own words, which the page shows as a toast
    // One of the page's own panels is open (the debrief when a case ends, a station): it cannot be seen in a headset and closing
    // it from here could throw away what it holds. The session ends itself and the page shows the panel.
    if (placed && places && places.isOpen && places.isOpen() && !pageEl()) { leave(); return; }
    if (needPlace && !head.ok && frames > 120) { head.pos.set(0, refType === 'local-floor' ? 1.6 : 0, 0); head.quat.identity(); head.ok = true; }      // no head pose after two seconds: stand at the place anyway, sooner than stay dark
    if (endArmed && performance.now() - endArmed > 6000) { endArmed = 0; caseSig = ''; }
    pollT += dt; if (pollT > 0.2 || !caseSig) { pollT = 0; flatGuard(); hideNeighbours(); { const vp = ctx && world.scene.getObjectByName('xr_vent_panel'); if (placed && ctx && !!(vp && vp.visible) !== ventSeen) anchorPanels(); } if (!!ctx === anchorOutside && placed) anchorPanels(); drawCase(); drawVitals(); if (frames % 40 === 0) placeMarkers(); }
  }

  // ------------------------------------------------------------------ the case tells this file when it begins and ends
  if (periop && periop.kit) periop.kit({ name: 'xr', begin(c) { ctx = c; if (root) { buildMarkers(); if (session && placed) { anchorPanels(); needPlace = true; } } }, end() { ctx = null; if (root) { buildMarkers(); vitSig = caseSig = ''; } }, update() { if (session && ctx && !markers.length) buildMarkers(); },
    state: () => api.state() });

  const api = {
    support, prefs, detect: detectXR, enter: (m) => enter(m || modeFor()), leave, card, go,
    /** Where a hand is: see the top of this file. */
    hand: (h) => handState(h === 'left' ? 'left' : 'right'),
    /** Your hands drawn and what they take hold of (js/xr_hands.js): its state, for checks. */
    get xrHands() { return xh; }, get diag() { return diagX; }, get perf() { return perfX; }, openFlatDiag,
    get presenting() { return !!session || ending; }, get notice() { return notice; }, perf: () => (perfX ? perfX.state() : null), get session() { return session; },
    on(fn) { listeners.push(fn); return () => listeners.splice(listeners.indexOf(fn), 1); },
    setPref(k, v) { prefs[k] = v; savePrefs(prefs); if (session && k === 'room') setRoom(roomShownFor(seeThrough)); if (session && k === 'height') { lift0 = null; needPlace = true; } },
    /** A point of the room in the device's own (untransformed) space, and back: for the emulated check, which has to put a controller somewhere. */
    toDevice: (p) => V3().fromArray(p).applyMatrix4(Winv).toArray(), fromDevice: (p) => V3().fromArray(p).applyMatrix4(W).toArray(), rigQuaternion: () => new THREE.Quaternion().setFromRotationMatrix(W).toArray(), deviceHead: () => head.pos.toArray(),
    /** For checks and for the device test: what is running and what is on the panels. */
    state() { const c = ctrls[active];
      return { support: { ...support }, presenting: !!session || ending, mode, see: session ? (seeThrough ? 'see-through' : 'opaque') : null, blend: session ? session.environmentBlendMode || null : null, refType, granted: { ...granted }, overlay, frames, placed, roomHidden, hiddenMeshes: kept ? kept.hidden.length : 0, background: scene.background ? 'sky' : 'none',
        rigYaw: +rigYaw.toFixed(4), moved: { ...moved, glideM: +moved.glideM.toFixed(3) }, moving: sel && sel.move ? true : false, pinned: root ? { case: !!casePanel.pinned, vitals: !!vitMain.pinned, ventilator: homes.size > 0 } : null, panelPos: root ? { case: casePanel.mesh.position.toArray().map((v) => +v.toFixed(3)), vitals: vitMain.mesh.position.toArray().map((v) => +v.toFixed(3)) } : null,
        place: periop ? periop.place : null, inCase: !!ctx, P: [world.P.x, world.P.z], head: camera.position.toArray().map((v) => +v.toFixed(3)), eyes: head.ok ? V3().copy(head.pos).applyMatrix4(W).toArray().map((v) => +v.toFixed(3)) : null,      /* head: three's one camera for both eyes, which sits a few centimeters behind them; eyes: the point between the eyes as the device reports it */ facing: (() => { const f = V3(0, 0, -1).applyQuaternion(camera.quaternion); return [+f.x.toFixed(3), +f.y.toFixed(3), +f.z.toFixed(3)]; })(),
        sources: ctrls.filter((q) => q.src).map((q) => ({ slot: q.i, handedness: q.src.handedness, kind: kindOf(q.src), profiles: [...(q.src.profiles || [])], tracked: q.ray.visible, grip: q.grip.visible, active: q === c })),
        hot: hot ? { type: hot.type, id: hot.id || null, panel: hot.type === 'panel' ? (hot.P === casePanel ? 'case' : 'diag') : null, row: hot.type === 'panel' && (hot.P || casePanel).rows[hot.row] ? (hot.P || casePanel).rows[hot.row].id : null, k: hot.k || null } : null, selecting: !!sel, grab: sel && sel.grab ? sel.grab : null, held: hands.held ? hands.held.id : null, notice,
        panel: root ? { at: casePanel.mesh.position.toArray().map((v) => +v.toFixed(3)), rows: casePanel.rows.map((r) => r.id), said: caseModelNow ? caseModelNow.said || '' : '', steps: caseModelNow && caseModelNow.steps ? caseModelNow.steps.map((s) => ({ text: s.text, did: s.did })) : [], textDeg: { step: +(2 * Math.atan(44 * PANEL.w / PANEL.pw / 2 / PANEL.dist) * 180 / Math.PI).toFixed(2), smallest: +(2 * Math.atan(32 * PANEL.w / PANEL.pw / 2 / PANEL.dist) * 180 / Math.PI).toFixed(2) } } : null,
        vitals: root ? { drawn: vitDrawn, at: vitMain.mesh.position.toArray().map((v) => +v.toFixed(3)), shown: vitMain.mesh.visible, small: vitSmall.mesh.visible ? vitSmall.mesh.userData.on : null } : null,
        page: { ...pageView.state(), pagesText: pageView.pagesText(), open: !!pageEl(), textDeg: { body: +(2 * Math.atan(40 * PANEL.w / PANEL.pw / 2 / PANEL.dist) * 180 / Math.PI).toFixed(2), small: +(2 * Math.atan(32 * PANEL.w / PANEL.pw / 2 / PANEL.dist) * 180 / Math.PI).toFixed(2) } },
        diag: diagX ? diagX.state() : null, strays: ctrls.filter((q) => q.stray).map((q) => q.i), markers: markers.map((mk) => ({ k: mk.k, at: [+mk.at.x.toFixed(3), +mk.at.z.toFixed(3)], shown: mk.g.visible })), error: lastError }; },
    /** Where a row of the case panel is, in the room (its middle): for the emulated check to point at. */
    openBay, backToBay, endArmedNow: () => !!endArmed,
    /** For the emulated check only (IWER has no third source): put a made-up source in slot i (data = { handedness, profiles, targetRayMode, hand: null } or null to remove it) and fire one of its events. */
    testSource(i, data) { const c = ctrls[i]; if (!c) return false; c.ray.dispatchEvent(data ? { type: 'connected', data } : { type: 'disconnected' }); return true; },
    testEvent(i, type) { const c = ctrls[i]; if (!c) return false; c.ray.dispatchEvent({ type }); return true; },
    rayRow(i) { return rayRow(i); },
    /** For the emulated check: a point of a panel in the room (lx, ly in meters from its middle), a floor step along a made-up ray (the emulator's extra source has no pose), and the panels' own undo. */
    panelAt(name, lx = 0, ly = 0) { if (!root) return null; const m = name === 'vitals' ? vitMain.mesh : name === 'ventilator' ? world.scene.getObjectByName('xr_vent_panel') : casePanel.mesh; if (!m) return null; m.updateWorldMatrix(true, false); return m.localToWorld(V3(lx, ly, 0)).toArray(); },
    viewScale: () => (gov ? { scale: GOV.steps[gov.k], locked: gov.locked } : null), setFloor, nudgeFloor, floor: () => ({ why: floorWhy, liftM: lift0, eyeM: head.ok && lift0 != null ? head.pos.y + lift0 : null, deviceEyeM: head.ok ? head.pos.y : null }), putDown,
    testStep(o, d) { return floorStep(new THREE.Ray(V3().fromArray(o), V3().fromArray(d).normalize()), 'test'); }, unpinAll,
    rowAt(id) { if (!root) return null; const r = casePanel.rows.find((q) => q.id === id); if (!r) return null; casePanel.mesh.updateWorldMatrix(true, false); return casePanel.mesh.localToWorld(V3(((r.x + r.w / 2) / PANEL.pw - 0.5) * PANEL.w, (0.5 - (r.y + r.h / 2) / PANEL.ph) * PANEL.h, 0)).toArray(); },
  };
  window.__ovxr = api;
  return api;
}
