/** xr_diag.js: what is going on in the headset, readable in the room and kept as a log (8 Dec 2026). NOT SEEN ON A DEVICE: written
 *  against the emulator (tools/xr_diag_check.py). Whatever a number here says about a real device is for the first run on that device to show.
 *
 *  1. A DIAGNOSTICS PANEL in the room (opened from the case panel's "Diagnostics" button), pages: Numbers, Events, Settings, Calibrate, Display.
 *     Text size: the panel is 1.00 m by 0.64 m, drawn 2000 by 1280 (1 px = 0.5 mm), put 1.0 m in front of you. Body text is 36 px = 18 mm
 *     = 1.03 degrees of visual angle at 1 m; labels and notes are 30 px = 0.86 degrees. The XREAL Aura gives 1920 px across each eye; if its
 *     horizontal field of view is about 50 degrees that is about 38 px per degree, so a 36 px glyph em is about 40 device pixels (a capital
 *     about 28): above the 20 to 25 px that small text needs to stay legible in see-through glasses. The field of view is NOT yet measured:
 *     the Display page's legibility card is how the owner measures it.
 *  2. A SESSION LOG: events (timestamped, ring-buffered) and a once-a-second sample of the numbers the panel shows. Exported by POSTing it to
 *     the game's own server (server/xrdiag.mjs, signed in), because a headset cannot be relied on to download a file; a short code (KVN-482)
 *     names the run; the last log is kept on the device and can be read on the flat page (openFlatDiag). The log holds no account details.
 *  3. Every measurement the browser does not give is shown as "unavailable: <reason>", never blank.
 *  The settings the hands use (js/xr_settings.js) are adjustable here in developer mode only (?xrdev=1 in the address AND the switch on the Settings page).
 */
import * as THREE from 'three';
import { settings as S } from './xr_settings.js';
import { createCalibration, ANSWERS } from './xr_calib.js';

const SCHEMA = 'overlord-xr-diag/1', LAST_KEY = 'overlord.xr.lastlog.v1', SESSION_KEY = 'hemodynamic_overlord_session';
const PW = 2000, PH = 1280, PWM = 1.0, PHM = 0.64, DIST = 1.0;
const INK = '#f4f4f2', DIM = '#9aa3a8', WARM = '#f0b45a', BAD = '#ff9a8c', OKC = '#7ee08f', GLASS = 'rgba(8,11,14,.92)', LINE = 'rgba(255,255,255,.22)';
const FONT = (px, w = 500) => `${w} ${px}px "Inter Tight", system-ui, sans-serif`, MONO = (px) => `600 ${px}px ui-monospace, "SF Mono", Menlo, monospace`;
const BODY = 36, LABEL = 30;
const MAX_EVENTS = 3000, MAX_SAMPLES = 1500, MAX_BYTES = 1.6 * 1024 * 1024;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const newCode = () => { const r = (n) => Math.floor(Math.random() * n); return LETTERS[r(23)] + LETTERS[r(23)] + LETTERS[r(23)] + '-' + String(100 + r(900)); };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const r1 = (v) => (v == null || !Number.isFinite(v) ? null : +v.toFixed(1)), r2 = (v) => (v == null || !Number.isFinite(v) ? null : +v.toFixed(2));
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); };
function wrap(g, text, width, max = 6) {
  const words = String(text == null ? '' : text).split(/\s+/).filter(Boolean), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width <= width || !cur) cur = t; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur); if (lines.length > max) { lines.length = max; lines[max - 1] += '…'; } return lines.length ? lines : [''];
}
const token = () => { try { const s = JSON.parse(localStorage.getItem(SESSION_KEY)); return s && s.token ? s.token : null; } catch { return null; } };
const emulatorSeen = () => !!(globalThis.IWER || globalThis.__iwer);

/** The numbers an export or a panel needs that do not depend on a session: the build the server is running. */
let buildInfo = null, buildAsked = false;
export async function readBuild(force = false) {
  if (buildInfo && !force) return buildInfo; if (buildAsked && !force) return buildInfo; buildAsked = true;
  try { const r = await fetch('/api/sync/health', { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(); buildInfo = j && j.commit ? { commit: j.commit, branch: j.branch || null, started: j.started || null, instance: j.instance || null, source: '/api/sync/health' } : { unavailable: 'unavailable: /api/sync/health answered without a commit (the server could not read its own git head)' }; }
  catch (e) { buildInfo = { unavailable: 'unavailable: /api/sync/health did not answer (' + (e && e.message ? e.message : e) + '): a static host, or offline' }; }
  return buildInfo;
}

export function readLastLog() { try { const t = localStorage.getItem(LAST_KEY); return t ? JSON.parse(t) : null; } catch { return null; } }
function keepLast(log) { try { let t = JSON.stringify(log); if (t.length > 1.2e6) { const c = { ...log, samples: log.samples.filter((_, i) => i % 4 === 0), events: log.events.slice(-1200), trimmedForStorage: true }; t = JSON.stringify(c); } localStorage.setItem(LAST_KEY, t); return true; } catch { return false; } }

export function mountXRDiag({ world, hands, root, getXR, getHands, say = () => {}, caseSteps = () => null }) {
  const { renderer, camera } = world;
  const gl = (() => { try { return renderer.getContext(); } catch { return null; } })();
  // ---------------------------------------------------------------- the log
  let code = newCode(), t0 = performance.now(), events = [], samples = [], seq = 0, session = null, sess = null, running = false;
  const fails = { n: 0, last: null, other: 0 }, attempts = { n: 0 }, loss = { n: 0, ms: 0, L: 0, R: 0 }, lossOpen = { left: null, right: null }, seen = { left: false, right: false };
  const nowT = () => +((performance.now() - t0) / 1000).toFixed(3);
  function event(type, data = {}, failed = false) {
    const e = { t: nowT(), n: ++seq, type, ...data }; if (failed) { e.failed = true; if (['pinch', 'poke', 'game', 'hand-lost-holding'].includes(type)) { fails.n++; fails.last = { t: e.t, type, what: summarise(e) }; } else fails.other++; }
    events.push(e); if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS); dirty = true; return e;
  }
  const H = (h) => (h === 'left' ? 'L' : h === 'right' ? 'R' : '?');
  function summarise(e) {
    switch (e.type) {
      case 'pinch': return e.ok ? `${H(e.hand)} pinch ${e.mode}${e.thing ? ' ' + e.thing : ''} gap ${e.gapMm}mm to-target ${e.toTargetMm == null ? '?' : e.toTargetMm + 'mm'}` : `${H(e.hand)} PINCH on nothing: nearest ${e.nearest && e.nearest[0] ? e.nearest[0].id + ' ' + e.nearest[0].mm + 'mm' + (e.nearest[0].why ? ' (' + e.nearest[0].why + ')' : '') : 'none'} gap ${e.gapMm}mm${e.said ? ' said: ' + e.said : ''}`;
      case 'release': return `${H(e.hand)} release ${e.mode} ${e.thing || ''} gap ${e.gapMm}mm ${e.outcome || ''}${e.toPlaceMm != null ? ' ' + e.toPlaceMm + 'mm' : ''}${e.why && e.why !== 'open' ? ' (' + e.why + ')' : ''}`;
      case 'poke': return e.ok ? `${H(e.hand)} poke ${e.thing} ${e.toTargetMm}mm` : `${H(e.hand)} POKE missed ${e.thing || ''} ${e.toTargetMm}mm ${e.locked ? '(lock-out)' : ''}`;
      case 'game': return `${e.what} ${e.id || ''}${e.why ? ' why: ' + e.why : ''}${e.phase ? ' ' + e.phase : ''}`;
      case 'tracking-lost': return `${H(e.hand)} tracking LOST${e.holding ? ' while holding ' + e.holding : ''}`;
      case 'tracking-regained': return `${H(e.hand)} tracking back after ${e.seconds}s`;
      case 'stall': return `STALL ${e.ms}ms (median ${e.medianMs})${e.loading && e.loading.length ? ' loading ' + e.loading.join(', ') : ''}`;
      case 'case-step': return `case step: ${e.text}`;
      case 'setting': return `${e.key} ${e.from} -> ${e.to}${e.reset ? ' (reset)' : ''}`;
      default: { const s = JSON.stringify(Object.fromEntries(Object.entries(e).filter(([k]) => !['t', 'n', 'type', 'failed'].includes(k)))); return s.length > 120 ? s.slice(0, 117) + '…' : s; }
    }
  }
  // ---------------------------------------------------------------- measurements
  const ts = [];      // XR frame timestamps (ms), the session's own clock, last ~11 s
  const cb = [], rend = [];      // [t, ms] JS per frame (frame start to end of draw submit), time inside renderer.render
  let infoMark = -1, passN = 0, passPrev = 0, frameStart = 0, info = { calls: 0, triangles: 0, points: 0, lines: 0 }, infoFrame = { calls: 0, triangles: 0 }, stat = null, statAt = 0, frames = 0, lastStallAt = -9, gpu = { ext: null, reason: null, ms: [], q: [], tested: false, issued: 0, got: 0, disjoint: 0 }, stallsLogged = 0;
  const recent = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { recent.push({ name: e.name.split('?')[0].split('/').slice(-2).join('/'), start: e.startTime, end: e.responseEnd || e.startTime + e.duration, bytes: e.transferSize || e.encodedBodySize || 0 }); if (recent.length > 120) recent.shift(); } }).observe({ type: 'resource', buffered: false }); } catch { /* not offered */ }
  let longtaskOk = false; try { new PerformanceObserver((l) => { if (!running) return; for (const e of l.getEntries()) if (e.duration > 100) event('longtask', { ms: Math.round(e.duration) }); }).observe({ type: 'longtask', buffered: false }); longtaskOk = true; } catch { /* not offered */ }
  const pend = new Set(); if (typeof world.loadModel === 'function') { try { const lm = world.loadModel; world.loadModel = (p, ...a) => { const k = String(p).split('/').slice(-2).join('/'); pend.add(k); const r = lm.call(world, p, ...a); const d = () => pend.delete(k); if (r && r.then) r.then(d, d); else d(); return r; }; } catch { /* read-only */ } }
  function quant(a, q) { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))] : null; }
  function stats() {
    const now = performance.now(); if (stat && now - statAt < 250) return stat; statAt = now;
    const dts = []; for (let i = 1; i < ts.length; i++) if (ts[i] >= ts[ts.length - 1] - 10000) dts.push(ts[i] - ts[i - 1]);
    const win = (a) => a.filter((q) => q[0] >= now - 10000).map((q) => q[1]), mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null), c = win(cb), rn = win(rend);
    if (dts.length < 3) { stat = { n: dts.length, fps: null, low1: null, p99: null, worst: null, stalls: null, median: null, cbMean: mean(c), cbMax: c.length ? Math.max(...c) : null, rMean: mean(rn), rMax: rn.length ? Math.max(...rn) : null }; return stat; }
    const med = quant(dts, 0.5), p99 = quant(dts, 0.99), m = mean(dts); stat = { n: dts.length, fps: 1000 / m, low1: 1000 / p99, p99, worst: Math.max(...dts), stalls: dts.filter((d) => d > 2 * med).length, median: med, cbMean: mean(c), cbMax: c.length ? Math.max(...c) : null, rMean: mean(rn), rMax: rn.length ? Math.max(...rn) : null }; return stat;
  }
  function gpuInit() {
    if (gpu.tested) return; gpu.tested = true;
    try { const e = gl && gl.getExtension && (gl.getExtension('EXT_disjoint_timer_query_webgl2') || null); const e1 = !e && gl && gl.getExtension && gl.getExtension('EXT_disjoint_timer_query'); gpu.ext = e || null; gpu.reason = e ? null : e1 ? 'unavailable: only the WebGL 1 timer query (EXT_disjoint_timer_query) is exposed; this renderer is WebGL 2 and does not use it' : 'unavailable: EXT_disjoint_timer_query_webgl2 is not exposed by this browser (getExtension returned null)'; gpu.checked = e ? 'EXT_disjoint_timer_query_webgl2 present' : (gpu.reason.replace('unavailable: ', '')); }
    catch (err) { gpu.reason = 'unavailable: timer-query lookup threw (' + (err && err.message) + ')'; gpu.checked = gpu.reason; }
  }
  function gpuPoll() { if (!gpu.ext || !gpu.q.length) return; try { const q = gpu.q[0]; if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return; gpu.q.shift(); const bad = gl.getParameter(gpu.ext.GPU_DISJOINT_EXT); if (bad) gpu.disjoint++; else { gpu.got++; gpu.ms.push([performance.now(), gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6]); if (gpu.ms.length > 400) gpu.ms.shift(); } gl.deleteQuery(q); } catch (err) { gpu.ext = null; gpu.reason = 'unavailable: timer query failed (' + (err && err.message) + ')'; } }
  const origRender = Object.getOwnPropertyDescriptor(renderer, 'render');
  function wrapRender() {
    if (renderer.__diagWrapped) return; const proto = renderer.render.bind(renderer); renderer.__diagWrapped = true;
    renderer.render = function (...a) {
      if (!running) return proto(...a);
      const t1 = performance.now(); let q = null; if (gpu.ext && gpu.q.length < 3) { try { q = gl.createQuery(); gl.beginQuery(gpu.ext.TIME_ELAPSED_EXT, q); gpu.issued++; } catch { q = null; } }
      proto(...a); if (q) { try { gl.endQuery(gpu.ext.TIME_ELAPSED_EXT); gpu.q.push(q); } catch { /* the query could not end */ } }
      const t2 = performance.now(); rend.push([t2, t2 - t1]); if (rend.length > 800) rend.shift(); if (frameStart) { cb.push([t2, t2 - frameStart]); if (cb.length > 800) cb.shift(); }
      { const r = renderer.info.render; if (infoMark !== frames) { infoMark = frames; infoFrame = { calls: 0, triangles: 0 }; passPrev = passN; passN = 0; } passN++;      /* passN: render calls in the frame (a pool reflection, a screen drawn into its own target: each is a whole extra draw of the scene that the biggest-render counts above do not include) */ if (r.calls >= infoFrame.calls) infoFrame = { calls: r.calls, triangles: r.triangles, points: r.points, lines: r.lines }; }      /* the biggest render of the frame: the room, not a small screen drawn into its own target */ return undefined;
    };
  }
  function unwrapRender() { if (!renderer.__diagWrapped) return; delete renderer.render; if (origRender) Object.defineProperty(renderer, 'render', origRender); delete renderer.__diagWrapped; }

  function layerInfo() {
    const out = { unavailable: [] }; let L = null; try { L = renderer.xr.getBaseLayer(); } catch { /* none */ }
    if (!L) { out.unavailable.push('framebuffer: no XR layer is bound'); return out; }
    out.layerType = L.textureWidth !== undefined ? 'projection layer' : 'XRWebGLLayer'; out.fbW = L.framebufferWidth ?? L.textureWidth ?? null; out.fbH = L.framebufferHeight ?? L.textureHeight ?? null; out.fixedFoveationLayer = 'fixedFoveation' in L ? L.fixedFoveation : undefined;
    try { out.cameras = (renderer.xr.getCamera().cameras || []).map((c) => { if (!c.viewport) return null; const m = c.projectionMatrix.elements, deg = (r) => r * 180 / Math.PI, hf = deg(Math.atan((1 + m[8]) / m[0]) + Math.atan((1 - m[8]) / m[0])), vf = deg(Math.atan((1 + m[9]) / m[5]) + Math.atan((1 - m[9]) / m[5])); return { w: c.viewport.z, h: c.viewport.w, x: c.viewport.x, y: c.viewport.y, fovH: r1(hf), fovV: r1(vf), pxPerDegH: hf > 1 ? r1(c.viewport.z / hf) : null }; }); } catch { out.cameras = []; }
    try { if (typeof XRWebGLLayer !== 'undefined' && XRWebGLLayer.getNativeFramebufferScaleFactor && session) out.native = XRWebGLLayer.getNativeFramebufferScaleFactor(session); } catch { /* not offered */ }
    out.foveationThree = (() => { try { return renderer.xr.getFoveation(); } catch { return undefined; } })();
    return out;
  }
  function heap() { const m = performance.memory; return m ? { usedMb: +(m.usedJSHeapSize / 1048576).toFixed(1), limitMb: +(m.jsHeapSizeLimit / 1048576).toFixed(0) } : null; }
  function gpuName() { try { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : null; } catch { return null; } }
  const browserName = () => { const m = /(Chrome|Firefox|Safari|Edg)\/([\d.]+)/.exec(navigator.userAgent || ''); return m ? m[1] + ' ' + m[2].split('.')[0] : (navigator.userAgent || 'unknown').slice(0, 40); };

  // ---------------------------------------------------------------- hands: tracking loss
  function pollHands() {
    const xr = getXR(), xh = getHands(); if (!xr) return; const sm = xh ? xh.sample() : [];
    for (const h of ['left', 'right']) {
      const hs = xr.hand(h), present = !!hs.tracked && (!sm.length || hs.kind !== 'hand' || sm.some((s) => s.hand === h && s.ok));
      if (present) { seen[h] = true; if (lossOpen[h]) { const o = lossOpen[h], secs = +((performance.now() - o.at) / 1000).toFixed(2); loss.ms += performance.now() - o.at; lossOpen[h] = null; event('tracking-regained', { hand: h, seconds: secs }); } }
      else if (seen[h] && !lossOpen[h]) { const holding = xh ? (xh.state().find((q) => q.hand === h) || {}).thing || null : null; lossOpen[h] = { at: performance.now() }; loss.n++; loss[H(h)]++; event('tracking-lost', { hand: h, holding, kind: hs.kind }, true); }
    }
  }
  const lossTotalS = () => (loss.ms + ['left', 'right'].reduce((a, h) => a + (lossOpen[h] ? performance.now() - lossOpen[h].at : 0), 0)) / 1000;

  // ---------------------------------------------------------------- the numbers
  /** Where the frame's time went since the last sample, in ms a frame (js/institute.js perfSplit): xr = reading the head and hands and the XR panels, step = the room's own frame (its parts in `parts`), render = the draw calls as the page sees them. Reset on each read. */
  function splitNow() { const p = world.perfSplit; if (!p || !p.n) return null; const n = p.n, o = { xr: r2(p.xr / n), step: r2(p.step / n), render: r2(p.render / n), parts: {} }; for (const k in p.kits) { const v = p.kits[k] / n; if (v >= 0.05) o.parts[k] = r2(v); } p.n = 0; p.xr = p.step = p.render = 0; p.kits = {}; return o; }
  function measure() {
    const st = stats(), xr = getXR(), xh = getHands(); const L = layerInfo(), hp = heap();
    const gpuMs = gpu.ms.filter((q) => q[0] > performance.now() - 10000).map((q) => q[1]);
    const left = xr ? xr.hand('left') : { tracked: false }, right = xr ? xr.hand('right') : { tracked: false };
    const sm = xh ? xh.sample() : [];
    return { fps: st, layer: L, heap: hp, passes: passPrev || passN, quality: (world.prefs && world.prefs.quality) || null, calls: infoFrame.calls, tris: infoFrame.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs ? renderer.info.programs.length : null,
      gpuMs: gpuMs.length ? gpuMs.reduce((a, b) => a + b, 0) / gpuMs.length : null, gpuMax: gpuMs.length ? Math.max(...gpuMs) : null,
      handsL: !!left.tracked, handsR: !!right.tracked, jointsL: sm.some((s) => s.hand === 'left' && s.ok), jointsR: sm.some((s) => s.hand === 'right' && s.ok) };
  }
  function takeSample() {
    const m = measure(), st = m.fps; samples.push({ t: nowT(), fps: r1(st.fps), low1: r1(st.low1), worstMs: r1(st.worst), stalls: st.stalls, medianMs: r1(st.median), cbMs: r2(st.cbMean), cbMax: r1(st.cbMax), renderMs: r2(st.rMean), gpuMs: r2(m.gpuMs), calls: m.calls, tris: m.tris, passes: m.passes, geometries: m.geometries, textures: m.textures, programs: m.programs, heapMb: m.heap ? m.heap.usedMb : null, L: m.handsL ? 1 : 0, R: m.handsR ? 1 : 0, lossN: loss.n, lossS: r1(lossTotalS()), fails: fails.n, fb: m.layer.fbW ? m.layer.fbW + 'x' + m.layer.fbH : null, split: splitNow() });
    if (samples.length > MAX_SAMPLES) { const keep = samples.filter((_, i) => i % 2 === 0); samples.length = 0; samples.push(...keep); }
  }
  // ---------------------------------------------------------------- the panel's fields: every one is a value or "unavailable: <reason>"
  function fields() {
    const m = measure(), st = m.fps, L = m.layer, s = session, F = [], add = (sec, label, value, state = 'ok') => F.push({ sec, label, value: String(value), state: /^unavailable/.test(String(value)) ? 'unavailable' : state });
    const b = buildInfo || { unavailable: 'unavailable: the build has not been read yet' };
    add('SESSION', 'Commit', b.commit ? `${b.commit.slice(0, 12)}${b.branch ? ' · ' + b.branch : ''}` : b.unavailable);
    add('SESSION', 'Mode', sess ? sess.mode : 'unavailable: no session is running');
    add('SESSION', 'Blend mode', s && s.environmentBlendMode ? s.environmentBlendMode : 'unavailable: session.environmentBlendMode is not exposed');
    { const sp = sess && sess.refType, vs = s && s.visibilityState; add('SESSION', 'Space · visibility', sp && vs ? `${sp} · ${vs}` : sess ? `unavailable: ${!sp ? 'reference space not reported' : 'session.visibilityState is not exposed'}` : 'unavailable: no session'); }
    const g = sess ? sess.granted : null; add('SESSION', 'Features', g ? `hands ${g['hand-tracking'] === null ? '?' : g['hand-tracking'] ? 'yes' : 'no'} · floor ${g['local-floor'] ? 'yes' : 'no'} · overlay ${g['dom-overlay'] === null ? '?' : g['dom-overlay'] ? 'yes' : 'no'}` : 'unavailable: no session');
    { const gn = gpuName(), short = gn && (/ANGLE \([^,]+, ANGLE Metal Renderer: ([^,)]+)/.exec(gn) || [])[1]; add('SESSION', 'Device', `${browserName()} · ${gn ? short || gn : 'unavailable: WEBGL_debug_renderer_info not exposed'}`); }
    add('SESSION', 'Emulator', emulatorSeen() ? 'IWER emulator present: NOT a device' : 'none detected (a device, or one this page cannot see)', emulatorSeen() ? 'warn' : 'ok');
    const scaleAsked = sess ? sess.scaleAsked : null;
    add('DISPLAY', 'Framebuffer', L.fbW ? `${L.fbW} x ${L.fbH} (${L.layerType})` : 'unavailable: no XR layer is bound');
    const eye = L.cameras && L.cameras[0]; add('DISPLAY', 'Per eye', eye ? `${eye.w} x ${eye.h}${L.cameras.length > 1 ? ' · ' + L.cameras.length + ' views' : ''}${eye.fovH ? ` · fov ${eye.fovH} x ${eye.fovV} deg · ${eye.pxPerDegH} px/deg` : ''}` : 'unavailable: three reports no per-eye viewport');
    add('DISPLAY', 'Scale factor', `asked ${scaleAsked == null ? '1.00 (default)' : scaleAsked.toFixed(2) + ' (preset)'} · ${L.native ? 'native ' + L.native.toFixed(2) : 'native unavailable: getNativeFramebufferScaleFactor not offered'} · applies on the next entry`);
    add('DISPLAY', 'Fixed foveation', L.fixedFoveationLayer == null ? `unavailable: layer reports no fixedFoveation (three asked ${L.foveationThree ?? '?'})` : `layer ${L.fixedFoveationLayer} · three asked ${L.foveationThree}`);
    const fr = s && s.frameRate, sr = s && s.supportedFrameRates; add('DISPLAY', 'Frame rate target', fr ? `${fr} Hz${sr ? ' of ' + [...sr].join('/') : ''}` : 'unavailable: session.frameRate is not exposed' + (sr ? '' : ' (nor supportedFrameRates)'));
    add('RENDER', 'Draw calls · triangles', `${m.calls} · ${m.tris.toLocaleString('en-US')} per frame (all views, the biggest render) · ${m.passes} render passes a frame`);
    add('RENDER', 'Geometries · textures', `${m.geometries} · ${m.textures}${m.programs != null ? ' · ' + m.programs + ' programs' : ''} · page quality ${m.quality || 'unknown'}`);
    add('RENDER', 'JS heap', m.heap ? `${m.heap.usedMb} MB of ${m.heap.limitMb} MB limit` : 'unavailable: performance.memory is not exposed by this browser');
    add('TIMING (10 s)', 'Frame rate', st.fps == null ? 'unavailable: not enough frames yet' : `${st.fps.toFixed(1)} fps from XR frame timestamps`);
    add('TIMING (10 s)', '1% low', st.low1 == null ? 'unavailable: not enough frames yet' : `${st.low1.toFixed(1)} fps (p99 ${st.p99.toFixed(1)} ms)`);
    add('TIMING (10 s)', 'Worst frame', st.worst == null ? 'unavailable: not enough frames yet' : `${st.worst.toFixed(1)} ms`);
    add('TIMING (10 s)', 'Stalls over 2x median', st.stalls == null ? 'unavailable: not enough frames yet' : `${st.stalls} (median ${st.median.toFixed(1)} ms)`, st.stalls ? 'warn' : 'ok');
    add('TIMING (10 s)', 'CPU per frame', st.cbMean == null ? 'unavailable: no frame drawn yet' : `mean ${st.cbMean.toFixed(1)} · max ${st.cbMax.toFixed(1)} ms (approximation, JS only)`);
    add('TIMING (10 s)', 'Draw submit', st.rMean == null ? 'unavailable: no frame drawn yet' : `mean ${st.rMean.toFixed(1)} · max ${st.rMax.toFixed(1)} ms (renderer.render: CPU, not GPU)`);
    add('TIMING (10 s)', 'GPU frame time', gpu.ext ? (m.gpuMs == null ? `unavailable: timer query exposed but no result (issued ${gpu.issued}, answered ${gpu.got}, disjoint ${gpu.disjoint})` : `mean ${m.gpuMs.toFixed(2)} · max ${m.gpuMax.toFixed(2)} ms (timer query, both eyes)`) : gpu.reason || 'unavailable: not tested yet');
    add('HANDS', 'Tracked now', `left ${m.handsL ? 'yes' + (m.jointsL ? ' (joints)' : '') : 'NO'} · right ${m.handsR ? 'yes' + (m.jointsR ? ' (joints)' : '') : 'NO'}`);
    add('HANDS', 'Tracking loss', `${loss.n} events · ${lossTotalS().toFixed(1)} s lost (left ${loss.L}, right ${loss.R})`, loss.n ? 'warn' : 'ok');
    add('HANDS', 'Interactions', `${attempts.n} attempts · ${fails.n} failed`, fails.n ? 'warn' : 'ok');
    add('HANDS', 'Last failure', fails.last ? `${fails.last.t.toFixed(1)} s: ${fails.last.what}` : 'none yet');
    const a = S.active(); add('HANDS', 'Settings', a.differing.length ? `DEV: ${a.differing.map((k) => k + ' ' + a.active[k]).join(', ')}` : a.devMode ? 'developer mode, all at defaults' : 'defaults');
    return F;
  }

  // ---------------------------------------------------------------- the panel
  const canvas = document.createElement('canvas'); canvas.width = PW; canvas.height = PH; const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(PWM, PHM), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, fog: false })); mesh.name = 'xr_diag_panel'; mesh.renderOrder = 25; mesh.frustumCulled = false; mesh.visible = false; root.add(mesh);
  const panel = { mesh, rows: [], pw: PW, ph: PH, hover: -1 };
  const labelC = document.createElement('canvas'); labelC.width = 1280; labelC.height = 260; const lg = labelC.getContext('2d'); const labelTex = new THREE.CanvasTexture(labelC); labelTex.colorSpace = THREE.SRGBColorSpace;
  const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.13), new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, toneMapped: false, fog: false, depthTest: false })); labelMesh.renderOrder = 45; labelMesh.frustumCulled = false; labelMesh.visible = false; root.add(labelMesh);
  let open = false, page = 'numbers', dirty = true, drawnAt = 0, hoverRow = -1, labelSig = '', sendState = { text: 'not sent yet', ok: null, at: 0 }, eventScroll = 0, legib = null, presetNote = '', pendingEffect = null, sinceSample = 0, stepsSeen = null, stepPoll = 0, flash = '';
  const calib = createCalibration({ root, xh: { sample: () => (getHands() ? getHands().sample() : []) }, camera, S, log: (type, data, failed) => event(type, data, failed), say, prepare: () => { try { const xh = getHands(); if (xh) xh.reset(); if (hands.held) hands.back(); } catch { /* nothing held */ } }, onChange: () => { dirty = true; } });
  const placePanel = () => { const hp = camera.getWorldPosition(V3()), f = camera.getWorldDirection(V3()); f.y = 0; if (f.lengthSq() < 1e-4) f.set(0, 0, -1); f.normalize(); mesh.position.copy(hp).addScaledVector(f, DIST); mesh.position.y = hp.y - 0.05; mesh.lookAt(hp.x, mesh.position.y, hp.z); dirty = true; };
  const dev = () => S.dev;

  function button(x, y, w, h, label, fn, o = {}) {
    const i = panel.rows.length, hov = i === hoverRow && o.live !== false; panel.rows.push({ x, y, w, h, fn: o.live === false ? () => {} : fn, id: o.id || label });
    g.fillStyle = o.on ? '#f4f4f2' : hov ? 'rgba(255,255,255,.26)' : o.live === false ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.08)'; rr(g, x, y, w, h, 18); g.fill(); g.strokeStyle = hov ? '#fff' : LINE; g.lineWidth = hov ? 5 : 2; rr(g, x, y, w, h, 18); g.stroke();
    g.fillStyle = o.on ? '#0b0d10' : o.live === false ? '#5b6368' : INK; g.font = FONT(o.px || BODY, 500); g.textAlign = 'center'; const lines = wrap(g, label, w - 20, 2); const lh = (o.px || BODY) * 1.12;
    lines.forEach((l, k) => g.fillText(l, x + w / 2, y + h / 2 + (o.px || BODY) * 0.34 - ((lines.length - 1) * lh) / 2 + k * lh)); g.textAlign = 'left';
  }
  const TABS = [['numbers', 'Numbers'], ['events', 'Events'], ['settings', 'Settings'], ['calib', 'Calibrate'], ['display', 'Display']];
  function draw() {
    dirty = false; drawnAt = performance.now(); panel.rows = []; g.clearRect(0, 0, PW, PH); g.fillStyle = GLASS; rr(g, 0, 0, PW, PH, 44); g.fill(); g.strokeStyle = LINE; g.lineWidth = 4; rr(g, 2, 2, PW - 4, PH - 4, 44); g.stroke(); g.textBaseline = 'alphabetic';
    g.fillStyle = INK; g.font = FONT(46, 600); g.textAlign = 'left'; g.fillText('XR DIAGNOSTICS', 44, 70); g.font = FONT(LABEL, 500); g.fillStyle = emulatorSeen() ? BAD : DIM; g.fillText(emulatorSeen() ? 'EMULATED: not a device' : 'not yet seen on a device', 560, 68);
    g.textAlign = 'right'; g.fillStyle = WARM; g.font = MONO(58); g.fillText('RUN ' + code, PW - 44, 70); g.textAlign = 'left';
    const tw = (PW - 88 - 12 * (TABS.length - 1)) / TABS.length; TABS.forEach(([k, name], i) => button(44 + i * (tw + 12), 104, tw, 82, name, () => { page = k; dirty = true; }, { on: page === k, id: 'tab:' + k }));
    if (page === 'numbers') drawNumbers(); else if (page === 'events') drawEvents(); else if (page === 'settings') drawSettings(); else if (page === 'calib') drawCalib(); else drawDisplay();
    // the bottom bar
    const by = PH - 118; button(44, by, 380, 92, 'Send log', () => send('button'), { id: 'send' }); button(440, by, 420, 92, 'Bring panel to me', () => placePanel(), { id: 'bring' }); button(876, by, 250, 92, 'Close', () => api.close(), { id: 'close' });
    g.font = FONT(LABEL); g.fillStyle = sendState.ok === false ? BAD : sendState.ok ? OKC : DIM; wrap(g, flash || sendState.text, PW - 1160 - 44, 2).forEach((l, i) => g.fillText(l, 1160, by + 38 + i * 38));
    tex.needsUpdate = true;
  }
  function drawNumbers() {
    const F = fields(), cols = [{ x: 44, w: 920, secs: ['SESSION', 'DISPLAY', 'RENDER'] }, { x: 1036, w: 920, secs: ['TIMING (10 s)', 'HANDS'] }], LW = 290, VF = 34, LH = 38;
    for (const col of cols) { let y = 206; for (const sec of col.secs) { g.font = FONT(LABEL, 600); g.fillStyle = WARM; g.fillText(sec, col.x, y + 24); y += 34;
      for (const f of F.filter((q) => q.sec === sec)) { g.font = FONT(VF); const lines = wrap(g, f.value, col.w - LW - 6, 3), h = lines.length * LH + 8;
        g.font = FONT(LABEL - 3); g.fillStyle = DIM; g.fillText(f.label, col.x, y + 28); g.font = FONT(VF); g.fillStyle = f.state === 'unavailable' ? BAD : f.state === 'warn' ? WARM : INK; lines.forEach((l, i) => g.fillText(l, col.x + LW, y + 30 + i * LH)); y += h; }
      y += 8; } }
    g.font = FONT(LABEL - 4); g.fillStyle = DIM; wrap(g, 'CPU figures are JS time (frame start to the end of draw submit): an approximation, not GPU time.', 900, 2).forEach((l, i) => g.fillText(l, 1036, PH - 170 + i * 32));
  }
  function drawEvents() {
    const per = 21, list = events.slice().reverse(), from = Math.min(eventScroll, Math.max(0, list.length - per));
    g.font = FONT(LABEL - 2); g.fillStyle = DIM; g.fillText(`${events.length} events, newest first. Red = a failed interaction or a tracking loss.`, 44, 240); g.font = MONO(28);
    list.slice(from, from + per).forEach((e, i) => { g.fillStyle = e.failed ? BAD : INK; const s = `${e.t.toFixed(1).padStart(7)}s ${e.type.padEnd(17).slice(0, 17)} ${summarise(e)}`; g.fillText(s.length > 98 ? s.slice(0, 97) + '…' : s, 44, 292 + i * 38); });
    button(PW - 520, 208, 230, 58, '▲ newer', () => { eventScroll = Math.max(0, eventScroll - 10); dirty = true; }, { px: 28, id: 'ev-newer' }); button(PW - 276, 208, 232, 58, '▼ older', () => { eventScroll += 10; dirty = true; }, { px: 28, id: 'ev-older' });
  }
  function drawSettings() {
    const a = S.active(); g.font = FONT(BODY); g.fillStyle = INK;
    if (!S.urlFlag) { wrap(g, 'Developer mode is off. The adjusters appear only when the page was opened with ?xrdev=1 in its address, and then only with the switch on this page. The hands use the defaults below.', PW - 88, 4).forEach((l, i) => g.fillText(l, 44, 244 + i * 46)); drawActive(a, 470); return; }
    button(44, 208, 520, 84, 'Developer mode: ' + (S.toggle ? 'ON' : 'off'), () => { const before = S.dev; S.setDev(!S.toggle); event('dev-mode', { on: S.dev, was: before }); if (!S.dev) event('settings', S.active()); dirty = true; }, { on: S.toggle, id: 'dev-toggle' });
    g.font = FONT(LABEL); g.fillStyle = DIM; wrap(g, S.dev ? 'Changes act at once and are saved on this device. Each is in the log.' : 'Off: the defaults apply, whatever is saved here.', S.dev ? 800 : 1300, 2).forEach((l, i) => g.fillText(l, 600, 240 + i * 36));
    if (!S.dev) { drawActive(a, 330); return; }
    const keys = S.keys, colW = 944, rowH = 138; keys.forEach((k, i) => { const col = i < 6 ? 0 : 1, r = i % 6, x = 44 + col * (colW + 24), y = 308 + r * rowH, d = S.defs[k], v = S.value(k), changed = Math.abs(v - d[0]) > 1e-9, unit = d[4] === 'm' ? (v * 1000).toFixed(d[3] < 0.001 ? 1 : 0) + ' mm' : d[4] === 's' ? v.toFixed(2) + ' s' : v + ' deg';
      g.font = FONT(LABEL); g.fillStyle = changed ? WARM : DIM; g.fillText(d[6] + (changed ? '  (default ' + (d[4] === 'm' ? (d[0] * 1000) + ' mm' : d[0]) + ')' : ''), x, y + 28);
      button(x, y + 40, 130, 82, '−', () => change(k, -1), { px: 52, id: 'set-:' + k }); g.font = MONO(46); g.fillStyle = changed ? WARM : INK; g.textAlign = 'center'; g.fillText(unit, x + 130 + 160, y + 40 + 56); g.textAlign = 'left'; button(x + 130 + 320, y + 40, 130, 82, '+', () => change(k, 1), { px: 52, id: 'set+:' + k }); button(x + colW - 220, y + 40, 220, 82, 'Reset', () => { const from = S.value(k); S.reset(k); event('setting', { key: k, from, to: S.value(k), reset: true }); dirty = true; }, { px: 30, id: 'setr:' + k, live: changed }); });
    button(PW - 560, 208, 516, 84, 'Reset ALL to defaults', () => { S.reset(); event('settings', { ...S.active(), resetAll: true }); dirty = true; }, { px: 30, id: 'set-reset-all', live: S.changed().length > 0 || S.scale != null || S.foveation != null });
  }
  function change(k, dir) { const from = S.value(k), to = S.nudge(k, dir); if (to != null) { event('setting', { key: k, from, to, active: S.active().active }); dirty = true; } }
  function drawActive(a, y0) { g.font = FONT(LABEL + 2); S.keys.forEach((k, i) => { const col = i < 6 ? 0 : 1, r = i % 6, d = S.defs[k]; g.fillStyle = DIM; g.fillText(d[6], 44 + col * 968, y0 + r * 76); g.fillStyle = INK; g.fillText((d[4] === 'm' ? (a.active[k] * 1000).toFixed(1) + ' mm' : d[4] === 's' ? a.active[k] + ' s' : a.active[k] + ' deg') + ' (default)', 44 + col * 968, y0 + 34 + r * 76); }); if (a.storedButInactive.length) { g.fillStyle = WARM; g.fillText('Saved but not in use (developer mode is off): ' + a.storedButInactive.join(', '), 44, y0 + 480); } }
  function drawCalib() {
    const u = calib.ui(); g.fillStyle = INK; g.font = FONT(BODY);
    if (!u.running) {
      const lines = ['A two-minute task for tracked HANDS (no squeeze, no controllers). Nothing in the room is taken or pressed meanwhile.', 'a  Touch five glowing balls with your index fingertip.', 'b  Pinch a small ball, carry it to a pad, open your fingers.', 'c  Pinch it again and open your fingers as slowly as you can.', 'd  Turn a dial to three marks with your wrist.', 'After each part you say whether the DRAWN fingertip sat on your REAL fingertip.'];
      let yy = 244; lines.forEach((l, i) => { g.font = FONT(i ? BODY - 2 : BODY); g.fillStyle = i ? INK : WARM; const w = wrap(g, l, 1180, 3); w.forEach((q, k) => g.fillText(q, 44, yy + k * 44)); yy += w.length * 44 + 14; });
      const ok = (getHands() ? getHands().sample() : []).some((s) => s.ok); button(1280, 224, 676, 130, calib.done ? 'Run it again' : 'Start calibration', () => { if (calib.start()) { page = 'calib'; placeLabel(); } dirty = true; }, { px: 44, id: 'calib-start', live: ok });
      if (!ok) { g.font = FONT(LABEL); g.fillStyle = BAD; wrap(g, 'unavailable: no tracked hand with finger joints right now (a controller does not count). Hold a hand where the glasses can see it.', 676, 3).forEach((l, i) => g.fillText(l, 1280, 392 + i * 36)); }
      if (calib.done || Object.keys(calib.results().answers).length) drawCalibSummary(Math.max(700, yy + 60));
      return;
    }
    g.font = FONT(30); g.fillStyle = DIM; g.fillText(`step ${u.step} of ${u.of} · ${u.seconds} s in this step`, 44, 236); g.font = FONT(54, 600); g.fillStyle = INK; wrap(g, u.prompt, PW - 88, 3).forEach((l, i) => g.fillText(l, 44, 316 + i * 68));
    if (u.ask) { ANSWERS.forEach(([k, name], i) => { const col = i % 4, row = Math.floor(i / 4); button(44 + col * 486, 560 + row * 160, 462, 136, name, () => { calib.answer(k); placeLabel(); dirty = true; }, { px: 52, id: 'ans:' + k }); }); g.font = FONT(LABEL); g.fillStyle = DIM; wrap(g, 'Short = the drawn tip is nearer to you than your real one; Long = further away. Left, Right, Above, Below as you see them.', PW - 88, 2).forEach((l, i) => g.fillText(l, 44, 910 + i * 38)); }
    else { g.font = FONT(LABEL); g.fillStyle = DIM; wrap(g, 'Look at the glowing things in front of you, not at this panel. The same words are floating above them.', 1500, 2).forEach((l, i) => g.fillText(l, 44, 560 + i * 38)); }
    button(PW - 520, 1010, 476, 110, 'Stop calibration', () => { calib.stop('stopped by the person'); dirty = true; }, { px: 40, id: 'calib-stop' });
  }
  function drawCalibSummary(y) {
    const sm = calib.summary(), A = sm.answers, name = Object.fromEntries(ANSWERS); g.font = FONT(30, 600); g.fillStyle = WARM; g.fillText('RESULT', 44, y - 10); g.font = FONT(BODY - 3); g.fillStyle = INK;
    const L = [`a touch: ${sm.touch.done}/5 · mean error ${sm.touch.meanErrMm ?? 'n/a'} mm · worst ${sm.touch.worstMm ?? 'n/a'} mm · mean offset right ${sm.touch.meanRightMm ?? '?'} up ${sm.touch.meanUpMm ?? '?'} forward ${sm.touch.meanForwardMm ?? '?'} mm`, `b pickup: ${sm.pickup.done}/2 · gap at grab ${sm.pickup.meanGrabGapMm ?? 'n/a'} mm · gap at release ${sm.pickup.meanReleaseGapMm ?? 'n/a'} mm · drop error ${sm.pickup.meanDropErrMm ?? 'n/a'} mm`, `c release: ${sm.release.done}/2 · gap when release fired ${sm.release.meanReleaseGapMm ?? 'n/a'} mm (threshold ${sm.release.thresholdOpenMm} mm)`, `d wrist: ${sm.wrist.done}/3 · mean angle error ${sm.wrist.meanAbsErrDeg ?? 'n/a'} deg`, `Drawn fingertip on real one? touch: ${name[A.touch] || 'not asked'} · pickup: ${name[A.pickup] || 'not asked'} · release: ${name[A.release] || 'not asked'} · wrist: ${name[A.wrist] || 'not asked'}`];
    let yy = y + 36; L.forEach((l) => { const w = wrap(g, l, PW - 88, 2); w.forEach((q, k) => g.fillText(q, 44, yy + k * 40)); yy += w.length * 40 + 22; });
  }
  function placeLabel() { const u = calib.ui(); labelMesh.visible = u.running; if (!u.running) return; const t = calib.targets(); if (!t.frame) return; const p = V3(...t.frame.pos).addScaledVector(V3(...t.frame.fwd), 0.6); p.y += 0.24; labelMesh.position.copy(p); labelMesh.lookAt(t.frame.pos[0], p.y, t.frame.pos[2]); labelSig = ''; }
  function drawLabel() {
    const u = calib.ui(), sig = u.running ? u.prompt + u.step : ''; if (!u.running) { labelMesh.visible = false; return; } labelMesh.visible = true; if (sig === labelSig) return; labelSig = sig;
    lg.clearRect(0, 0, 1280, 260); lg.fillStyle = 'rgba(8,11,14,.9)'; rr(lg, 0, 0, 1280, 260, 36); lg.fill(); lg.fillStyle = INK; lg.font = FONT(48, 600); lg.textAlign = 'left'; wrap(lg, u.ask ? 'Answer on the panel: did the drawn fingertip sit on your real one?' : u.prompt, 1200, 3).forEach((l, i) => lg.fillText(l, 40, 78 + i * 62)); labelTex.needsUpdate = true;
  }
  // ---- the Display page: presets and the legibility card
  const ROWS = [34, 28, 24, 20, 17, 14, 12, 10];      // text sizes on the card in panel pixels (1 px = 0.5 mm on the panel)
  function drawDisplay() {
    const L = layerInfo(); g.font = FONT(30, 600); g.fillStyle = WARM; g.fillText('RESOLUTION AND FOVEATION', 44, 232);
    g.font = FONT(LABEL); g.fillStyle = DIM; g.fillText(`Now: ${L.fbW ? L.fbW + ' x ' + L.fbH : 'unavailable: no layer'} · foveation ${L.fixedFoveationLayer == null ? 'unavailable' : L.fixedFoveationLayer}`, 44, 270);
    if (!S.dev) { wrap(g, 'The presets are developer-mode only (?xrdev=1 in the address, and the switch on the Settings page). The legibility card is open to everyone: report the smallest row you can read with the setting you have.', 880, 6).forEach((l, i) => { g.font = FONT(LABEL + 2); g.fillStyle = INK; g.fillText(l, 44, 330 + i * 42); }); }
    else {
      g.font = FONT(LABEL); g.fillStyle = INK; g.fillText('Scale factor (next entry):', 44, 330); S.SCALES.forEach((v, i) => button(44 + (i % 3) * 296, 346 + Math.floor(i / 3) * 96, 280, 84, v == null ? 'default' : v.toFixed(2), () => { const was = S.scale; S.setScale(v); event('display-preset', { scale: v, was, note: 'takes effect when the next session is entered' }); presetNote = 'Scale ' + (v == null ? 'default' : v) + ' is saved. LEAVE XR and enter again for it to take effect.'; dirty = true; }, { on: S.scale === v, px: 34, id: 'scale:' + v }));
      g.fillText('Fixed foveation (now):', 44, 590); S.FOVEATIONS.forEach((v, i) => button(44 + (i % 3) * 296, 606 + Math.floor(i / 3) * 96, 280, 84, v == null ? 'default' : v.toFixed(2), () => applyFoveation(v), { on: S.foveation === v, px: 34, id: 'fov:' + v }));
      g.font = FONT(LABEL - 2); g.fillStyle = WARM; wrap(g, presetNote || 'Scale takes effect on the next session entry. Foveation acts on the running session if the layer supports it; the result is in the Events page.', 880, 4).forEach((l, i) => g.fillText(l, 44, 830 + i * 34));
    }
    // the card
    const X = 960, Y = 214; g.fillStyle = 'rgba(255,255,255,.05)'; rr(g, X, Y, 1000, 880, 20); g.fill(); g.font = FONT(30, 600); g.fillStyle = WARM; g.fillText('LEGIBILITY CARD (read it at 1 m)', X + 20, Y + 40);
    ROWS.forEach((px, i) => { g.fillStyle = INK; g.font = FONT(px, 500); g.fillText(`${i + 1}  Heparin 5,000 units/mL  0123456789`, X + 20, Y + 90 + i * 46); });
    // a syringe-marking-like scale at three sizes: 10 mL in 1 mL steps with fifths between
    [[22, 14], [14, 10], [10, 7]].forEach(([px, tl], k) => { const y = Y + 480 + k * 86; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(X + 30, y); g.lineTo(X + 30 + 900, y); g.stroke();
      for (let m = 0; m <= 10; m++) { const x = X + 30 + m * 90; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + tl); g.stroke(); if (m < 10) for (let q = 1; q < 5; q++) { g.beginPath(); g.moveTo(x + q * 18, y); g.lineTo(x + q * 18, y + tl * 0.55); g.stroke(); } g.font = FONT(px, 500); g.fillStyle = INK; g.textAlign = 'center'; g.fillText(String(m), x, y + tl + px + 2); g.textAlign = 'left'; }
      g.font = FONT(LABEL - 6); g.fillStyle = DIM; g.fillText(`scale ${'abc'[k]}: numerals ${px} px`, X + 700, y - 10); });
    g.font = FONT(LABEL); g.fillStyle = INK; g.fillText('Smallest row you can read clearly (row 1 is the largest):', X + 20, Y + 748);
    ROWS.concat([0]).forEach((v, i) => button(X + 10 + i * 109, Y + 764, 104, 84, i < ROWS.length ? String(i + 1) : 'none', () => answerLegibility(v ? i + 1 : 0), { px: 40, id: 'leg:' + (v ? i + 1 : 0), on: !!legib && legib.row === (v ? i + 1 : 0) }));
    if (legib) { g.font = FONT(LABEL - 4); g.fillStyle = OKC; g.textAlign = 'right'; g.fillText(`recorded: row ${legib.row || 'none'}`, X + 980, Y + 872); g.textAlign = 'left'; }
  }
  function answerLegibility(row) {
    const L = layerInfo(), d = camera.getWorldPosition(V3()).distanceTo(mesh.position), px = row ? ROWS[row - 1] : null, mm = px ? px * PWM / PW * 1000 : null;
    legib = { row }; event('legibility', { row, emPx: px, emMm: r2(mm), arcminAtDistance: mm ? r1(3438 * (mm / 1000) / d) : null, distanceM: r2(d), scaleFactor: sess ? sess.scaleAsked : null, scalePresetSaved: S.scale, foveationLayer: L.fixedFoveationLayer ?? null, fb: L.fbW ? L.fbW + 'x' + L.fbH : null, fps: r1(stats().fps) }); dirty = true;
  }
  function applyFoveation(v) {
    const was = S.foveation; S.setFoveation(v); let accepted = null, why = null, back = null;
    try { if (v != null) { renderer.xr.setFoveation(v); const L = layerInfo(); back = L.fixedFoveationLayer; accepted = back == null ? false : Math.abs(back - v) < 1e-6; why = back == null ? 'unavailable: the XR layer reports no fixedFoveation (the runtime does not apply it)' : accepted ? null : `the layer reports ${back}, not ${v} (the browser rounded or ignored it)`; } else { why = 'default: three keeps its own value (1.0) for the next session'; } } catch (e) { accepted = false; why = 'setFoveation threw: ' + (e && e.message); }
    event('display-preset', { foveation: v, was, layerReports: back ?? null, accepted, why }, accepted === false); presetNote = v == null ? 'Foveation preset cleared for the next session.' : accepted ? `Foveation ${v} accepted: the layer reports ${back}.` : `Foveation ${v} NOT accepted: ${why}`;
    pendingEffect = { at: performance.now(), label: 'foveation ' + v }; dirty = true;
  }

  // ---------------------------------------------------------------- sending the log
  function buildLog(final = false) {
    const m = measure(), st = m.fps, L = m.layer;
    const log = { schema: SCHEMA, code, final, createdAt: new Date().toISOString(), epochAtT0: Math.round(Date.now() - (performance.now() - t0)), emulator: emulatorSeen(),
      build: buildInfo || { unavailable: 'unavailable: the build was not read' }, page: { path: location.pathname, devFlag: S.urlFlag },
      device: { browser: browserName(), userAgent: (navigator.userAgent || '').slice(0, 300), gpu: gpuName() || 'unavailable: WEBGL_debug_renderer_info not exposed', cores: navigator.hardwareConcurrency ?? null, deviceMemoryGb: navigator.deviceMemory ?? 'unavailable: navigator.deviceMemory not exposed', devicePixelRatio: globalThis.devicePixelRatio ?? null },
      session: sess ? { ...sess, scaleAsked: sess.scaleAsked } : null, settings: S.active(), display: { scalePresetSaved: S.scale, foveationPresetSaved: S.foveation, layer: L },
      summary: { fps: r1(st.fps), low1: r1(st.low1), worstMs: r1(st.worst), stalls: st.stalls, medianMs: r1(st.median), cbMs: r2(st.cbMean), renderMs: r2(st.rMean), gpuMs: r2(m.gpuMs), calls: m.calls, tris: m.tris, trackingLoss: { events: loss.n, seconds: r1(lossTotalS()), left: loss.L, right: loss.R }, interactions: { attempts: attempts.n, failed: fails.n } },
      unavailable: unavailableList(m), calibration: { summary: calib.summary(), results: calib.results(), done: calib.done }, legibility: events.filter((e) => e.type === 'legibility'), events, samples };
    let text = JSON.stringify(log); if (text.length > MAX_BYTES) { log.samples = samples.filter((_, i) => i % 3 === 0); log.events = events.slice(-Math.floor(MAX_EVENTS / 2)); log.trimmed = true; }
    return log;
  }
  function unavailableList(m) {
    const f = fields().filter((q) => q.state === 'unavailable').map((q) => ({ what: q.label, why: q.value.replace(/^unavailable:\s*/, '') }));
    if (!longtaskOk) f.push({ what: 'long tasks', why: 'PerformanceObserver longtask is not offered' }); f.push({ what: 'GPU/compositor time and display latency', why: 'WebXR gives no frame-timing API beyond frame timestamps; timer queries are the only GPU timing and are listed above' }); f.push({ what: 'pose prediction error and per-joint tracking confidence', why: 'WebXR hand input exposes joint poses and radii only (no confidence value)' }); return f;
  }
  async function send(why = 'auto') {
    const log = buildLog(why === 'end'); keepLast(log); const tk = token();
    if (!tk) { sendState = { text: 'Kept on this device only: not signed in, so nothing was sent. Code ' + code, ok: false, at: Date.now() }; event('export', { ok: false, why: 'not signed in' }, true); dirty = true; return sendState; }
    sendState = { text: 'Sending...', ok: null, at: Date.now() }; dirty = true;
    try { const body = JSON.stringify(log); const r = await fetch('/api/xr-diag/log', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tk }, body }); const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) { sendState = { text: `Sent: code ${j.code} (${Math.round((j.bytes || body.length) / 1024)} KB). Name the run by this code.`, ok: true, at: Date.now(), id: j.id, code: j.code }; event('export', { ok: true, id: j.id, bytes: j.bytes, why }); }
      else { sendState = { text: `Not sent (${r.status}): ${j.error || 'the server refused it'}. Kept on this device. Code ${code}`, ok: false, at: Date.now() }; event('export', { ok: false, status: r.status, error: j.error || null }, true); } }
    catch (e) { sendState = { text: 'Not sent: ' + (e && e.message ? e.message : e) + '. Kept on this device. Code ' + code, ok: false, at: Date.now() }; event('export', { ok: false, error: String(e && e.message || e) }, true); }
    dirty = true; return sendState;
  }

  // ---------------------------------------------------------------- the session
  function onVisibility() { event('visibility', { state: session && session.visibilityState }); }
  function onSources(e) { const d = (s) => ({ handedness: s.handedness, kind: s.hand ? 'hand' : s.targetRayMode || 'controller', profiles: [...(s.profiles || [])].slice(0, 4), hasGrip: !!s.gripSpace, rayMode: s.targetRayMode || null, buttons: s.gamepad ? s.gamepad.buttons.length : null, axes: s.gamepad ? s.gamepad.axes.length : null })      /* rayMode, buttons, axes: what the puck is, for the first device run */; for (const s of e.added || []) event('input-added', d(s)); for (const s of e.removed || []) event('input-removed', d(s)); }
  let rafStop = false;
  function tick(time) { if (!session || rafStop) return; ts.push(time); if (ts.length > 1500) ts.splice(0, ts.length - 1200); try { session.requestAnimationFrame(tick); } catch { /* the session ended */ } }
  const gameEv = (ev) => { if (!running) return; const failed = ev.type === 'refused' || ev.type === 'missed'; if (ev.type === 'take' || ev.type === 'back' || ev.type === 'place' || ev.type === 'press' || ev.type === 'turn' || ev.type === 'hold' || failed) event('game', { what: ev.type, id: ev.id, group: ev.group, why: ev.why || null, place: ev.place || null, phase: ev.phase || null, steps: ev.steps ?? null, seconds: ev.seconds ?? null }, failed); if (failed) attempts.n++; };
  hands.on(gameEv);
  document.addEventListener('visibilitychange', () => { if (running) event('page-visibility', { state: document.visibilityState }); });

  let warned = false;
  function frame0(dt) {
      if (!running) return; frameStart = performance.now(); frames++; calib.frame(dt); pollHands(); gpuPoll();
      stepPoll += dt; if (stepPoll > 0.3) { stepPoll = 0; const sts = caseSteps(); if (sts) { const done = new Map(sts.map((q) => [q.text, q.did])); if (!stepsSeen) stepsSeen = new Map(done); else for (const [k, v] of done) { if (v && !stepsSeen.get(k)) { stepsSeen.set(k, true); event('case-step', { text: k, doneCount: [...stepsSeen.values()].filter(Boolean).length, shown: done.size }); } else if (!stepsSeen.has(k)) stepsSeen.set(k, v); } } }
      // stalls: a frame much longer than the median, with what was loading (resource entries overlapping it, models in flight)
      if (ts.length > 30) { const dt1 = ts[ts.length - 1] - ts[ts.length - 2], med = stats().median || 14; if (dt1 > Math.max(3 * med, 60) && ts[ts.length - 1] !== lastStallAt) { lastStallAt = ts[ts.length - 1]; const a = performance.now() - dt1 - 250, loading = recent.filter((r2_) => r2_.end > a && r2_.start < performance.now()).slice(-5).map((r2_) => r2_.name + (r2_.bytes ? ' ' + Math.round(r2_.bytes / 1024) + 'KB' : '')); event('stall', { ms: Math.round(dt1), medianMs: r1(med), loading, modelsPending: [...pend].slice(0, 5), calibrating: calib.running }); stallsLogged++; } }
      sinceSample += dt; if (sinceSample >= 1) { sinceSample = 0; takeSample(); }
      if (pendingEffect && performance.now() - pendingEffect.at > 10000) { const st = stats(); event('preset-effect', { after: pendingEffect.label, fps: r1(st.fps), low1: r1(st.low1), worstMs: r1(st.worst), stalls: st.stalls, cbMs: r2(st.cbMean), fb: layerInfo().fbW ? layerInfo().fbW + 'x' + layerInfo().fbH : null }); pendingEffect = null; }
      if (open) { if (dirty || performance.now() - drawnAt > 500) draw(); } drawLabel();
  }
  const api = {
    panel, calib, get open() { return open; }, get running() { return running; }, get code() { return code; }, get page() { return page; },
    captures: () => running && calib.captures(),
    /** Before three binds the layer: the resolution preset (developer mode) and the foveation preset. */
    beforeSession() {
      const sc = S.scale; try { renderer.xr.setFramebufferScaleFactor(sc == null ? 1.0 : sc); } catch (e) { console.warn('xr diag: scale', e); }
      if (S.foveation != null) { try { renderer.xr.setFoveation(S.foveation); } catch (e) { console.warn('xr diag: foveation', e); } }
      return { scale: sc == null ? 1.0 : sc, preset: sc != null, foveation: S.foveation };
    },
    async sessionStart({ session: s, mode, blend, refType, granted, overlay, seeThrough, scaleAsked }) {
      session = s; code = newCode(); t0 = performance.now(); events = []; samples = []; seq = 0; ts.length = 0; cb.length = 0; rend.length = 0; fails.n = 0; fails.other = 0; fails.last = null; attempts.n = 0; loss.n = 0; loss.ms = 0; loss.L = loss.R = 0; lossOpen.left = lossOpen.right = null; seen.left = seen.right = false; stat = null; frames = 0; gpu.ms.length = 0; gpu.q.length = 0; stepsSeen = null; legib = null; presetNote = ''; flash = ''; rafStop = false; infoFrame = { calls: 0, triangles: 0 };
      running = true; gpuInit(); wrapRender(); await readBuild(true);
      sess = { mode, blend: blend || null, refType, granted: { ...granted }, overlay: overlay || null, seeThrough: !!seeThrough, scaleAsked: scaleAsked ?? null, foveationAsked: S.foveation, enabledFeatures: s.enabledFeatures ? [...s.enabledFeatures] : 'unavailable: session.enabledFeatures not exposed', visibilityState: s.visibilityState ?? 'unavailable: not exposed', frameRate: s.frameRate ?? 'unavailable: session.frameRate not exposed', supportedFrameRates: s.supportedFrameRates ? [...s.supportedFrameRates] : 'unavailable: session.supportedFrameRates not exposed', gpuTimer: gpu.checked };
      s.addEventListener('visibilitychange', onVisibility); s.addEventListener('inputsourceschange', onSources); try { s.requestAnimationFrame(tick); } catch { /* not offered */ }
      for (const src of s.inputSources || []) event('input-added', { handedness: src.handedness, kind: src.hand ? 'hand' : src.targetRayMode, profiles: [...(src.profiles || [])].slice(0, 4), initial: true });
      event('session-start', { mode, blend: sess.blend, refType, granted: sess.granted, enabledFeatures: sess.enabledFeatures, frameRate: sess.frameRate, supportedFrameRates: sess.supportedFrameRates, layer: layerInfo(), commit: buildInfo && buildInfo.commit || null, emulator: emulatorSeen(), quality: (world.prefs && world.prefs.quality) || null, perf: (() => { try { return getXR() && getXR().perf ? getXR().perf.state() : null; } catch { return null; } })() });
      event('settings', S.active()); if (S.scale != null || S.foveation != null) event('display-preset-at-start', { scale: S.scale, foveation: S.foveation });
      dirty = true; sendState = { text: 'not sent yet', ok: null, at: 0 };
    },
    async sessionEnd() {
      if (!running) return; for (const h of ['left', 'right']) if (lossOpen[h]) { loss.ms += performance.now() - lossOpen[h].at; event('tracking-lost-at-end', { hand: h, seconds: +((performance.now() - lossOpen[h].at) / 1000).toFixed(2) }); lossOpen[h] = null; }
      event('session-end', { seconds: nowT() }); calib.stop('the session ended'); running = false; rafStop = true; try { session.removeEventListener('visibilitychange', onVisibility); session.removeEventListener('inputsourceschange', onSources); } catch { /* gone */ } session = null; mesh.visible = false; open = false; labelMesh.visible = false; unwrapRender();
      await send('end');
    },
    event, pinch(d) { attempts.n++; event('pinch', d, !d.ok); }, release(d) { event('release', d); }, poke(d) { attempts.n++; event('poke', d, !d.ok); }, turnStep(d) { event('turn-step', d); },
    toggle() { return open ? api.close() : api.open(); },
    open() { if (!running) return false; open = true; mesh.visible = true; placePanel(); event('panel', { open: true }); return true; },
    close() { open = false; mesh.visible = false; if (calib.running) calib.stop('panel closed'); labelMesh.visible = false; event('panel', { open: false }); return false; },
    setPage(p) { page = p; dirty = true; }, setHover(i) { if (i !== hoverRow) { hoverRow = i; panel.hover = i; dirty = true; } }, rowAt: (i) => panel.rows[i] || null,
    /** Where a row of the panel is, in the room (its middle): for the emulated check to point at. */
    rowCenter(id) { const r = panel.rows.find((q) => q.id === id); if (!r) return null; mesh.updateWorldMatrix(true, false); return mesh.localToWorld(V3(((r.x + r.w / 2) / PW - 0.5) * PWM, (0.5 - (r.y + r.h / 2) / PH) * PHM, 0)).toArray(); },
    frame(dt) { try { frame0(dt); } catch (e) { if (!warned) { warned = true; console.warn('xr diagnostics frame', e); } } },      // the diagnostics never stop the session's frame loop
    /** The panel's face as a picture (PNG data URL, 2000 x 1280): for the check's evidence, since the emulator's window is far too coarse to read text in. */
    png() { draw(); return canvas.toDataURL('image/png'); },
    applyFoveation, answerLegibility, change,
    send, buildLog, fields, measure, stats: () => stats(), summarise,
    state() { return { open, running, code, page, events: events.length, samples: samples.length, attempts: attempts.n, fails: fails.n, loss: { ...loss, totalS: lossTotalS() }, rows: panel.rows.map((r) => r.id), send: { ...sendState }, calib: calib.ui(), gpu: { ext: !!gpu.ext, reason: gpu.reason, checked: gpu.checked }, dev: S.dev, hover: hoverRow, label: labelMesh.visible, build: buildInfo, stallsLogged }; },
    textDeg: { body: +(2 * Math.atan(BODY * PWM / PW / 2 / DIST) * 180 / Math.PI).toFixed(2), label: +(2 * Math.atan(LABEL * PWM / PW / 2 / DIST) * 180 / Math.PI).toFixed(2) },
    events: () => events, samples: () => samples, setDirty() { dirty = true; },
  };
  readBuild();      // the commit the server is running, read once now
  return api;
}

/** The flat page's view of the diagnostics (not in a headset): the last log kept on this device, a fetch of the last log from the server, and the settings in developer mode. */
export function openFlatDiag() {
  let el = document.getElementById('xrDiagFlat'); if (el) { el.remove(); return; }
  el = document.createElement('div'); el.id = 'xrDiagFlat'; el.className = 'card'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'XR diagnostics');
  el.style.cssText = 'position:fixed;z-index:9;left:12px;right:12px;top:calc(56px + var(--sat,0px));max-width:760px;max-height:calc(100vh - 80px);overflow:auto;padding:16px;margin:0 auto;font:14px/1.4 system-ui,sans-serif';
  document.body.appendChild(el);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let shown = readLastLog(), note = '';
  const draw = () => {
    const l = shown, sm = l && l.summary;
    el.innerHTML = `<button data-x style="float:right;font-size:20px;border:0;background:none;color:inherit" aria-label="Close">&times;</button><h3 style="margin:0 0 6px">XR diagnostics</h3>
      <p>${l ? `Last run on this device: code <b>${esc(l.code)}</b>, ${esc(l.createdAt || '')}${l.emulator ? ' (EMULATOR)' : ''}. Commit ${esc(l.build && l.build.commit ? l.build.commit.slice(0, 12) : 'unavailable')}. Mode ${esc(l.session ? l.session.mode : 'none')}.` : 'No log on this device yet: enter XR, then open Diagnostics on the case panel.'}</p>
      ${sm ? `<p>${sm.fps ?? 'n/a'} fps · 1% low ${sm.low1 ?? 'n/a'} · worst ${sm.worstMs ?? 'n/a'} ms · stalls ${sm.stalls ?? 'n/a'} · tracking loss ${sm.trackingLoss.events} (${sm.trackingLoss.seconds} s) · failed interactions ${sm.interactions.failed} of ${sm.interactions.attempts}</p>` : ''}
      <p><button class="chip" data-fetch>Fetch the last log from the server</button> <button class="chip" data-send ${l ? '' : 'disabled'}>Send this one again</button> <button class="chip" data-raw ${l ? '' : 'disabled'}>Show the JSON</button></p>
      ${S.urlFlag ? `<p><label><input type="checkbox" data-dev ${S.toggle ? 'checked' : ''}> Developer mode (settings below act only while this is on)</label></p>${S.dev ? `<p>Reset: <button class="chip" data-reset>All settings to defaults</button></p><p>Resolution scale for the next entry: <select data-scale>${S.SCALES.map((v) => `<option value="${v ?? ''}" ${S.scale === v ? 'selected' : ''}>${v ?? 'default'}</option>`).join('')}</select> Foveation: <select data-fov>${S.FOVEATIONS.map((v) => `<option value="${v ?? ''}" ${S.foveation === v ? 'selected' : ''}>${v ?? 'default'}</option>`).join('')}</select></p>` : ''}` : '<p class="fine">Developer mode: open this page with ?xrdev=1 in the address.</p>'}
      <p class="fine">${esc(note)}</p><textarea data-json rows="10" style="width:100%;display:none;font:11px ui-monospace,monospace" readonly></textarea>`;
  };
  draw();
  el.addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if ('x' in d) return el.remove();
    if ('raw' in d) { const ta = el.querySelector('[data-json]'); ta.style.display = 'block'; ta.value = JSON.stringify(shown, null, 1); return; }
    if ('fetch' in d) { const tk = token(); if (!tk) { note = 'Not signed in: nothing to fetch.'; return draw(); } try { const r = await fetch('/api/xr-diag/log', { headers: { authorization: 'Bearer ' + tk } }), j = await r.json(); if (r.ok && j.ok) { shown = j.log; note = `Fetched the last log from the server: ${j.log.code}, received ${j.receivedAt}.`; } else note = 'The server has none: ' + (j.error || r.status); } catch (er) { note = 'Could not reach the server: ' + er.message; } return draw(); }
    if ('send' in d) { const tk = token(); if (!tk || !shown) { note = 'Not signed in.'; return draw(); } try { const r = await fetch('/api/xr-diag/log', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tk }, body: JSON.stringify(shown) }), j = await r.json(); note = r.ok && j.ok ? 'Sent: code ' + j.code : 'Not sent: ' + (j.error || r.status); } catch (er) { note = 'Not sent: ' + er.message; } return draw(); }
    if ('reset' in d) { S.reset(); note = 'All settings and presets are back to their defaults.'; return draw(); } });
  el.addEventListener('change', (e) => { const t = e.target; if (t.dataset.dev !== undefined) { S.setDev(t.checked); draw(); } else if (t.dataset.scale !== undefined) { S.setScale(t.value === '' ? null : +t.value); note = 'Saved. It takes effect when you next enter XR.'; draw(); } else if (t.dataset.fov !== undefined) { S.setFoveation(t.value === '' ? null : +t.value); note = 'Saved. It takes effect when you next enter XR.'; draw(); } });
}
