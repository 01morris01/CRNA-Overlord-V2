/** xr_settings.js: the tunable numbers of the hands in XR, in one place (8 Dec 2026). NOT SEEN ON A DEVICE.
 *
 *  Every distance, threshold and lock-out that js/xr_hands.js used to hold as a constant is here, with its default (the value the
 *  game shipped with, an ENGINEERING ASSUMPTION that needs real hands to tune). Outside developer mode the defaults apply, whatever
 *  is stored. Developer mode needs BOTH the page's URL flag (?xrdev=1) and the switch on the diagnostics panel (js/xr_diag.js);
 *  inside it the stored values apply and can be changed, one at a time or reset. Values are kept per device in localStorage (a
 *  private window: they last for the visit). The live objects below (reach, pinch, misc) are what xr_hands.js reads each frame,
 *  so a change acts at once. The log (js/xr_diag.js) carries active() and the defaults.
 */
const KEY = 'overlord.xr.settings.v1';
const DEFS = {      // key: [default, min, max, step, unit, group, label]
  take:       [0.07, 0.02, 0.20, 0.005, 'm', 'reach', 'Grab reach: things you pick up'],
  other:      [0.05, 0.02, 0.15, 0.005, 'm', 'reach', 'Reach: buttons, knobs, places to put things'],
  place:      [0.10, 0.03, 0.25, 0.005, 'm', 'reach', 'Reach: opening a hand over a ringed place'],
  instrument: [0.06, 0.02, 0.20, 0.005, 'm', 'reach', 'Reach: laryngoscope and tube'],
  poke:       [0.014, 0.005, 0.04, 0.001, 'm', 'reach', 'Poke: fingertip into a button'],
  grace:      [0.30, 0.05, 1.5, 0.05, 's', 'reach', 'A lost hand keeps what it holds for'],
  close:      [0.025, 0.010, 0.045, 0.001, 'm', 'pinch', 'Pinch closes under'],
  open:       [0.045, 0.030, 0.090, 0.001, 'm', 'pinch', 'Pinch opens over'],
  pokeLock:   [0.25, 0.05, 1.0, 0.05, 's', 'misc', 'Poke lock-out: one poke is one press'],
  deliberate: [0.03, 0.01, 0.08, 0.005, 'm', 'misc', 'A pinch this close to a grip is a grab, not a button'],
  rollStepDeg: [20, 5, 60, 1, 'deg', 'misc', 'Wrist roll for one step of a knob'],
  graspClose: [0.85, 0.5, 1.2, 0.01, '', 'misc', 'Grasp closed under (mean fingertip-to-palm / hand size): holding an instrument by a fist'],
  graspOpen:  [1.00, 0.7, 1.5, 0.01, '', 'misc', 'Grasp open over (both this and the pinch must be open to let go)'],
  lossHold:   [1.5, 0.3, 4, 0.1, 's', 'misc', 'A lost hand holding an instrument: the instrument waits this long'],
  lossNear:   [0.25, 0.05, 0.6, 0.01, 'm', 'misc', 'A returning hand re-attaches if within this of where it was lost'],
  returnDebounce: [0.25, 0.0, 1.0, 0.05, 's', 'misc', 'A returned hand is judged open only after this long'],
  blend:      [0.12, 0.03, 0.5, 0.01, 's', 'misc', 'Grab and release blend of the displayed hand and instrument'],
  gripFeed:   [0.035, 0.015, 0.08, 0.005, 'm', 'misc', 'Pinch within this of an instrument grip takes it'],
};
export const KEYS = Object.keys(DEFS);
export const reach = {}, pinch = {}, misc = {};      // live objects, mutated in place
const group = { reach, pinch, misc };
const stored = {}; let flag = false, toggle = false;
const listeners = [];
try { flag = /[?&]xrdev=1(&|$)/.test(location.search); } catch { /* no page */ }
try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const k of KEYS) if (typeof o.values?.[k] === 'number') stored[k] = o.values[k]; toggle = !!o.dev; } catch { /* nothing stored */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ values: stored, dev: toggle })); } catch { /* a private window */ } };
const clamp = (k, v) => Math.min(DEFS[k][2], Math.max(DEFS[k][1], v));
function apply() { const dev = flag && toggle; for (const k of KEYS) group[DEFS[k][5]][k] = dev && k in stored ? stored[k] : DEFS[k][0]; for (const f of listeners) { try { f(); } catch (e) { console.warn('xr settings listener', e); } } }

export const settings = {
  reach, pinch, misc, defs: DEFS, keys: KEYS,
  get urlFlag() { return flag; }, get toggle() { return toggle; }, get dev() { return flag && toggle; },
  /** The switch on the diagnostics panel: only has an effect where the URL flag is present. */
  setDev(v) { toggle = !!v; save(); apply(); return flag && toggle; },
  value(k) { const g = group[DEFS[k][5]]; return g[k]; },
  /** Change one value (developer mode only). Returns the stored value, or null when refused. */
  set(k, v) { if (!DEFS[k] || !(flag && toggle) || !Number.isFinite(+v)) return null; stored[k] = clamp(k, +v); save(); apply(); return stored[k]; },
  nudge(k, dir) { if (!DEFS[k]) return null; const s = DEFS[k][3], v = Math.round((settings.value(k) + dir * s) / s) * s; return settings.set(k, +v.toFixed(4)); },
  reset(k = null) { if (k) delete stored[k]; else { for (const q of KEYS) delete stored[q]; delete stored.scale; delete stored.fov; } save(); apply(); },
  /** Values that differ from the defaults, as stored (whether or not developer mode makes them live). */
  changed() { return KEYS.filter((k) => k in stored && Math.abs(stored[k] - DEFS[k][0]) > 1e-9); },
  /** For the log: the values the hands are using right now, the defaults, and whether developer mode made any of them differ. */
  active() { const a = {}, d = {}; for (const k of KEYS) { a[k] = +settings.value(k).toFixed(4); d[k] = DEFS[k][0]; } return { devMode: flag && toggle, urlFlag: flag, active: a, defaults: d, differing: KEYS.filter((k) => Math.abs(a[k] - d[k]) > 1e-9), storedButInactive: flag && toggle ? [] : settings.changed() }; },
  on(f) { listeners.push(f); },
  // ---- display presets (developer mode; take effect on the next session entry, the foveation also on the running one)
  SCALES: [null, 0.5, 0.75, 1.0, 1.25, 1.5], FOVEATIONS: [null, 0, 0.25, 0.5, 1],
  get scale() { return flag && toggle && stored.scale !== undefined ? stored.scale : null; },
  get foveation() { return flag && toggle && stored.fov !== undefined ? stored.fov : null; },
  setScale(v) { if (!(flag && toggle)) return false; if (v == null) delete stored.scale; else stored.scale = +v; save(); return true; },
  setFoveation(v) { if (!(flag && toggle)) return false; if (v == null) delete stored.fov; else stored.fov = +v; save(); return true; },
};
// the stored display presets ride in the same record: read them with the values
try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); if (typeof o.values?.scale === 'number') stored.scale = o.values.scale; if (typeof o.values?.fov === 'number') stored.fov = o.values.fov; } catch { /* nothing stored */ }
apply();
