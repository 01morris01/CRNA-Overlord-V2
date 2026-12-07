/** xr_debrief.js: a flat panel of the page (the debrief when a case ends, a bay's panel) read and drawn in the room, paged, for an XR
 *  session (6 Dec 2026). NOT SEEN ON A DEVICE: run only in the emulator (tools/xr_room_check.py).
 *
 *  Why: a headset does not show the page's own panels, and the first XR pass ended the session whenever one opened, so the debrief could
 *  be read. Now the session stays and this draws the panel's own content on the case panel's canvas (js/xr.js), and each button of the
 *  panel becomes a row a ray can press: a press is a click on the page's own button, so what happens is what the page does.
 *
 *  What is read: the text and the buttons of the panel element (#wPlace), in the order they are on the page, nothing added: headings,
 *  paragraphs, list items (the rubric's rows with their notes), buttons (title and the line under it), and the contents of a <details>
 *  (the engine's timeline, which the page folds away: here it is the last pages). The panel can be mirrored only if it holds nothing
 *  typed into (no input, select, textarea, canvas, iframe): otherwise the session ends so that the page can show it, as before.
 *
 *  Long content is paged: Previous, Next, First, Last, and "page n of m". Each page holds the lines that fit; a line is never cut.
 *
 *  Text size: body 40 px on a panel 0.90 m wide drawn 1536 px wide (1 px = 0.586 mm): an em of 23.4 mm, 1.12 degrees at the panel's 1.2 m.
 *  Headings 48 px, the notes under rubric rows and the small print 32 px (0.90 degrees), the footer buttons 32 px.
 */
const INK = '#f4f4f2', DIM = '#9aa3a8', WARM = '#f0b45a', LINE = 'rgba(255,255,255,.22)';
const FONT = (px, w = 500) => `${w} ${px}px "Inter Tight", system-ui, sans-serif`;
const SIZE = { body: 40, head: 48, sub: 32, kick: 30 }, X0 = 48, CW = 1440, TOP = 56, BOTTOM = 880, LH = 1.3;
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); };
const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

/** Can this panel be drawn in the room? (Nothing in it is typed into.) */
export const mirrorable = (E) => !!E && !E.hidden && !E.querySelector('input, select, textarea, canvas, iframe, video, audio, form');

/** The panel's content as blocks, in page order: { k: 'kick'|'head'|'p'|'fine'|'li'|'btn', text, n?, sub?, el? } */
export function readBlocks(E) {
  const out = [], push = (b) => { if (b.text || b.k === 'btn') out.push(b); };
  const visit = (el) => {
    for (const n of el.childNodes) {
      if (n.nodeType === 3) { const t = n.textContent.replace(/\s+/g, ' ').trim(); if (t) push({ k: 'p', text: t }); continue; }
      if (n.nodeType !== 1) continue; const tag = n.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') continue;
      if (tag === 'SMALL') push({ k: 'kick', text: txt(n) });
      else if (/^H[1-6]$/.test(tag)) push({ k: 'head', text: txt(n), level: +tag[1] });
      else if (tag === 'P') push({ k: n.classList.contains('fine') || n.classList.contains('offer') ? 'fine' : 'p', text: txt(n) });
      else if (tag === 'LI') { const i = n.querySelector(':scope > i'), d = n.querySelector(':scope > div'), span = d && d.querySelector(':scope > span'), em = d && d.querySelector(':scope > em');
        if (i && d && span) { push({ k: 'li', n: txt(i), text: txt(span) }); if (em) push({ k: 'fine', text: txt(em), indent: true }); } else push({ k: 'li', text: txt(n) }); }
      else if (tag === 'BUTTON') { const b = n.querySelector('b'), sp = n.querySelector('span'); const title = txt(b) || txt(n), sub = b && sp ? txt(sp) : ''; push({ k: 'btn', text: title + (sub ? ' ' + sub : ''), title, sub, el: n, on: n.classList.contains('on'), disabled: n.disabled }); }
      else if (tag === 'DETAILS') { const sm = n.querySelector(':scope > summary'); if (sm) push({ k: 'head', text: txt(sm), level: 3 }); const rest = document.createElement('div'); for (const c of n.children) if (c !== sm) rest.appendChild(c.cloneNode(true)); visit(rest); }
      else if (tag === 'OL' || tag === 'UL' || tag === 'DIV' || tag === 'SECTION' || tag === 'SPAN' || tag === 'B' || tag === 'EM' || tag === 'I' || tag === 'A') {
        if (tag === 'DIV' && n.classList.contains('seg') ) { visit(n); continue; }
        if (n.children.length || tag === 'DIV') visit(n); else { const t = txt(n); if (t) push({ k: 'p', text: t }); } }
      else { const t = txt(n); if (t) push({ k: 'p', text: t }); }
    }
  };
  visit(E); return out;
}
const liveButtons = (E) => [...E.querySelectorAll('button')];

function wrapLines(g, text, width) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width <= width || !cur) cur = t; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur); return lines.length ? lines : [''];
}

export function createPageView() {
  let sigC = '', pages = [], pageNo = 0, laidFor = '', all = '';
  /** Lay the blocks out in pages (cached by content). Each page is a list of { y, kind, lines, block, h }. */
  function layout(g, blocks, key) {
    if (key === laidFor) return; laidFor = key; pages = [[]]; let y = TOP; all = blocks.map((b) => b.text).join('\n');
    const room = (h) => { if (y + h > BOTTOM && pages.at(-1).length) { pages.push([]); y = TOP; } };
    blocks.forEach((b, bi) => {
      const px = b.k === 'head' ? SIZE.head : b.k === 'fine' ? SIZE.sub : b.k === 'kick' ? SIZE.kick : SIZE.body, weight = b.k === 'head' ? 600 : 500, indent = b.k === 'li' ? 84 : b.indent ? 84 : 0, lh = Math.round(px * LH);
      g.font = FONT(px, weight);
      if (b.k === 'btn') { g.font = FONT(38, 600); const tl = wrapLines(g, b.title, CW - 60); g.font = FONT(30, 500); const sl = b.sub ? wrapLines(g, b.sub, CW - 60) : [], h = 24 + tl.length * 46 + sl.length * 38 + 16; room(h + 14); pages.at(-1).push({ y, kind: 'btn', tl, sl, h, block: b, bi }); y += h + 14; return; }
      const lines = wrapLines(g, b.text, CW - indent), h = lines.length * lh + (b.k === 'head' ? 26 : b.k === 'fine' ? 8 : 14);
      if (b.k === 'head' || b.k === 'kick') { const next = blocks[bi + 1]; if (next) room(h + 2 * lh); else room(h); } else room(Math.min(h, lh * 3));      // a heading is not left alone at the foot of a page
      if (y + h > BOTTOM && pages.at(-1).length && lines.length > 1) { /* a long paragraph goes on whole to the next page when it fits there, else it runs on: lines are never cut */ if (h <= BOTTOM - TOP) { pages.push([]); y = TOP; } }
      pages.at(-1).push({ y, kind: b.k, lines, px, weight, indent, lh, block: b, bi, h }); y += h;
    });
    if (pageNo >= pages.length) pageNo = pages.length - 1;
  }
  return {
    get pageNo() { return pageNo; }, get pageCount() { return pages.length; },
    set(n) { pageNo = Math.max(0, Math.min(pages.length - 1, n)); }, step(d) { pageNo = Math.max(0, Math.min(pages.length - 1, pageNo + d)); },
    /** All the text laid out, in page order, as the check compares it with the page's own. */
    text: () => all, pagesText: () => pages.map((p) => p.map((it) => (it.block && it.block.n ? it.block.n + ' ' : '') + (it.kind === 'btn' ? it.tl.concat(it.sl) : it.lines).join(' ')).join(' ')).join(' '),
    /** Draw the panel's content into P (the case panel: { g, pw, ph, rows, tex }). `opts`: { E, key, hoverRow, leave, back } */
    draw(P, opts) {
      const { g, pw, ph, rows } = P, E = opts.E, blocks = readBlocks(E), live = liveButtons(E);
      for (const b of blocks) if (b.k === 'btn') b.el = live.find((q) => q === b.el) || live.find((q) => txt(q) === txt(b.el)) || b.el;      // a button read from a folded <details> is a copy: the page's own is found by its words
      const key = (opts.key || '') + '|' + blocks.map((b) => b.k + ':' + b.text).join('\u0001'); if (key !== sigC) { sigC = key; pageNo = 0; laidFor = ''; } layout(g, blocks, key); for (const pg of pages) for (const it of pg) it.block = blocks[it.bi];      // the page may have been drawn again with the same words: its buttons are new elements
      g.textBaseline = 'alphabetic'; g.textAlign = 'left';
      const page = pages[pageNo] || [];
      for (const it of page) {
        if (it.kind === 'btn') { const x = X0, w = CW, i = rows.length, hov = i === opts.hoverRow, b = it.block; rows.push({ x, y: it.y, w, h: it.h, id: 'page:' + (b.title || b.text).slice(0, 40), fn: () => { if (b.el && !b.el.disabled) b.el.click(); } });
          g.fillStyle = b.on ? '#f4f4f2' : hov ? 'rgba(255,255,255,.24)' : 'rgba(255,255,255,.08)'; rr(g, x, it.y, w, it.h, 16); g.fill(); g.strokeStyle = hov ? '#fff' : LINE; g.lineWidth = hov ? 4 : 2; rr(g, x, it.y, w, it.h, 16); g.stroke();
          g.globalAlpha = b.disabled ? 0.45 : 1; g.fillStyle = b.on ? '#0b0d10' : INK; g.font = FONT(38, 600); it.tl.forEach((l, k) => g.fillText(l, x + 30, it.y + 52 + k * 46)); g.fillStyle = b.on ? '#333' : DIM; g.font = FONT(30); it.sl.forEach((l, k) => g.fillText(l, x + 30, it.y + 52 + it.tl.length * 46 - 6 + 30 + k * 38 - 12)); g.globalAlpha = 1; continue; }
        g.font = FONT(it.px, it.weight); g.fillStyle = it.kind === 'head' ? INK : it.kind === 'fine' || it.kind === 'kick' ? DIM : INK;
        if (it.kind === 'kick') g.fillStyle = WARM;
        if (it.block.n) { g.fillStyle = DIM; g.font = FONT(SIZE.sub, 600); g.fillText(it.block.n, X0, it.y + it.px); g.font = FONT(it.px, it.weight); g.fillStyle = INK; }
        it.lines.forEach((l, k) => g.fillText(l, X0 + it.indent, it.y + it.px + k * it.lh));
      }
      // the footer: leaving, paging, going back
      const y = ph - 36 - 96, h = 96, n = pages.length; let x = X0; const add = (w, label, fn, id, { on = false, off = false, px = 34 } = {}) => { const i = rows.length, hov = i === opts.hoverRow && !off; if (!off) rows.push({ x, y, w, h, fn, id }); g.globalAlpha = off ? 0.35 : 1; g.fillStyle = on ? '#f4f4f2' : hov ? 'rgba(255,255,255,.24)' : 'rgba(255,255,255,.07)'; rr(g, x, y, w, h, 16); g.fill(); g.strokeStyle = hov ? '#fff' : LINE; g.lineWidth = hov ? 4 : 2; rr(g, x, y, w, h, 16); g.stroke(); g.fillStyle = on ? '#0b0d10' : INK; g.font = FONT(px, 500); g.textAlign = 'center'; g.fillText(label, x + w / 2, y + h / 2 + px * 0.34); g.textAlign = 'left'; g.globalAlpha = 1; x += w + 14; };
      add(220, 'Leave XR', opts.leave, 'leave');
      add(96, '⏮', () => { pageNo = 0; }, 'page:first', { off: pageNo === 0 }); add(176, '◀ Previous', () => { pageNo = Math.max(0, pageNo - 1); }, 'page:prev', { off: pageNo === 0 });
      g.fillStyle = DIM; g.font = FONT(32); g.textAlign = 'center'; g.fillText(`page ${pageNo + 1} of ${n}`, x + 100, y + h / 2 + 11); g.textAlign = 'left'; x += 200 + 14;
      add(176, 'Next ▶', () => { pageNo = Math.min(n - 1, pageNo + 1); }, 'page:next', { off: pageNo >= n - 1 }); add(96, '⏭', () => { pageNo = n - 1; }, 'page:last', { off: pageNo >= n - 1 });
      if (opts.back) add(CW + X0 - x, 'Back to the bay', opts.back, 'back-to-bay', { on: false, px: 34 });
      g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 2; g.beginPath(); g.moveTo(X0, y - 18); g.lineTo(X0 + CW, y - 18); g.stroke();
      P.tex.needsUpdate = true;
    },
    state: () => ({ page: pageNo + 1, of: pages.length, text: all }),
  };
}
