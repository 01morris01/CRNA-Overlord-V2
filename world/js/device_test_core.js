// device_test_core.js: the arithmetic behind world/device-test.html, kept apart from the page so it can be tested.
// No DOM here. Nothing in this file judges anyone: it turns frame times and rectangles into numbers.

/** Frame-time statistics from a list of frame intervals in milliseconds. */
export function frameStats(intervals) {
  const a = Array.from(intervals).filter((v) => Number.isFinite(v) && v > 0).sort((x, y) => x - y);
  if (!a.length) return { frames: 0, seconds: 0, medianMs: null, p95Ms: null, worstMs: null, fps: null, over33Pct: null, over50Pct: null };
  const q = (p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
  const total = a.reduce((s, v) => s + v, 0);
  const r1 = (v) => Math.round(v * 10) / 10;
  return {
    frames: a.length, seconds: r1(total / 1000), medianMs: r1(q(0.5)), p95Ms: r1(q(0.95)), worstMs: r1(a[a.length - 1]),
    fps: r1(1000 / q(0.5)), meanFps: r1(1000 * a.length / total),
    over33Pct: r1(100 * a.filter((v) => v > 33.4).length / a.length), over50Pct: r1(100 * a.filter((v) => v > 50).length / a.length),
  };
}

/**
 * The slowest stretch of at least `windowMs` in a run of frame intervals: the "sustained" figure. A single long frame
 * is a hitch; a slow twenty seconds is a device that cannot hold the scene. Returns the stats of the window with the
 * lowest mean frame rate, or null when the run is shorter than one window.
 */
export function worstWindow(intervals, windowMs = 20000) {
  const a = Array.from(intervals).filter((v) => Number.isFinite(v) && v > 0);
  let best = null, start = 0, sum = 0;
  for (let end = 0; end < a.length; end++) {
    sum += a[end];
    while (sum - a[start] >= windowMs) { sum -= a[start]; start++; }
    if (sum >= windowMs) {
      const meanFps = 1000 * (end - start + 1) / sum;
      if (!best || meanFps < best.meanFps) best = { meanFps, start, end };
    }
  }
  if (!best) return null;
  return { ...frameStats(a.slice(best.start, best.end + 1)), windowMs };
}

const area = (r) => Math.max(0, r.w) * Math.max(0, r.h);
export function intersection(a, b) {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x, h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/**
 * Do the on-screen controls fit this screen?
 *   controls: [{ id, rect: {x, y, w, h}, interactive: bool }]  (only the ones that are visible)
 *   viewport: { w, h }, safe: { top, right, bottom, left } insets in CSS pixels
 * Reports controls that leave the viewport or sit under a safe-area inset, pairs that overlap (only pairs where at
 * least one is interactive: a caption over a caption is not a control problem), and interactive controls smaller
 * than `minTarget` on a side (44 px is the usual floor for a finger).
 */
export function controlChecks(controls, viewport, { safe = { top: 0, right: 0, bottom: 0, left: 0 }, minTarget = 44, slack = 1 } = {}) {
  const out = { checked: controls.length, offscreen: [], underInset: [], overlaps: [], small: [] };
  const round = (r) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });
  for (const c of controls) {
    const r = c.rect;
    if (r.x < -slack || r.y < -slack || r.x + r.w > viewport.w + slack || r.y + r.h > viewport.h + slack) out.offscreen.push({ id: c.id, rect: round(r) });
    else if (c.interactive && (r.y < safe.top - slack || r.x < safe.left - slack || r.x + r.w > viewport.w - safe.right + slack || r.y + r.h > viewport.h - safe.bottom + slack)) out.underInset.push({ id: c.id, rect: round(r) });
    if (c.interactive && (r.w < minTarget - slack || r.h < minTarget - slack)) out.small.push({ id: c.id, w: Math.round(r.w), h: Math.round(r.h) });
  }
  for (let i = 0; i < controls.length; i++) for (let k = i + 1; k < controls.length; k++) {
    const a = controls[i], b = controls[k];
    if (!a.interactive && !b.interactive) continue;
    if (a.contains === b.id || b.contains === a.id) continue;          // a panel and the button inside it
    const x = intersection(a.rect, b.rect);
    if (x && area(x) > 4) out.overlaps.push({ a: a.id, b: b.id, px: Math.round(area(x)), pctOfSmaller: Math.round(100 * area(x) / Math.max(1, Math.min(area(a.rect), area(b.rect)))) });
  }
  out.ok = !out.offscreen.length && !out.underInset.length && !out.overlaps.length && !out.small.length;
  return out;
}

/** Is this a real hand-held device or a browser pretending? Said plainly, with the reason, and stored with the result. */
export function emulation({ webdriver = false, userAgent = '', param = null, maxTouchPoints = 0, uaMobile = null } = {}) {
  const why = [];
  if (webdriver) why.push('the browser is driven by automation (navigator.webdriver)');
  if (/HeadlessChrome|Playwright|Puppeteer/i.test(userAgent)) why.push('headless or automated browser in the user agent');
  if (param === '1' || param === 'true') why.push('the link says emulated=1');
  // a phone user agent on a machine with no touch screen is a desktop browser's device toolbar
  if (/iPhone|iPad|Android/i.test(userAgent) && maxTouchPoints === 0) why.push('a phone or tablet user agent with no touch screen');
  return { emulated: why.length > 0, why };
}

/** The steps the tester walks through, in order. `auto` is filled by the page; `verdict` by the person. */
export const STEPS = [
  { id: 'signin', title: 'Sign in', ask: 'Sign in with the test account you were given.' },
  { id: 'load', title: 'Walk in', ask: 'Choose a character if asked, then wait for the building to load.' },
  { id: 'movement', title: 'Move', ask: 'Walk and look around: a few steps forward, a turn, a few steps back.' },
  { id: 'orientation', title: 'Turn the device', ask: 'Turn the device to the other orientation, wait two seconds, and turn it back. (On a computer: mark this "not tried".)' },
  { id: 'clinical', title: 'One clinical interaction', ask: 'Walk to pre-op holding and open a patient bay or a piece of equipment (the Open button, or E on a keyboard).' },
  { id: 'narration', title: 'Narration', ask: 'With the sound on, open something that speaks (the gallery film or a regional station). Mark "worked" only if you HEARD it.' },
  { id: 'heavy', title: 'Heaviest scene, 30 seconds', ask: 'Go into the operating room, stand at the head of the bed, and look around for 30 seconds. The count runs by itself.' },
  { id: 'debrief', title: 'Debrief', ask: 'Run a case to its debrief. This takes several minutes; mark "not tried" if you are not doing it now.' },
  { id: 'save', title: 'Save', ask: 'Nothing to press: the page watches for your progress reaching the server.' },
  { id: 'resume', title: 'Resume', ask: 'Press "Reload the game" below. You should come back signed in, as the same character, with your progress.' },
];

/** What is left: steps with no verdict yet. A result with unfinished steps is still sent and says so. */
export function summarize(steps) {
  const count = (v) => steps.filter((s) => s.verdict === v).length;
  return { total: steps.length, worked: count('worked'), failed: count('failed'), notTried: count('not tried'), unanswered: steps.filter((s) => !s.verdict).length,
    autoSeen: steps.filter((s) => s.auto && s.auto.seen).length, disagreements: steps.filter((s) => s.verdict === 'worked' && s.auto && s.auto.seen === false).map((s) => s.id) };
}
