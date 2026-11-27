// neuraxial_kit_review.js: the kit-based spinal sequence DRAFT, for faculty and developer review only.
//
// The draft's content is not in the page or in any static file: it is fetched from /api/review/spinal-kit, which the server
// answers only for reviewer accounts named by the operator (server/review.mjs). This module holds no steps of its own, so a URL
// parameter, a console call or an edited save cannot show the draft to a student: without the server's answer there is nothing
// to show, and the offer in the procedure room is not drawn. Nothing done here is saved or scored; the students' spinal case
// (neuraxial_case.js) is unchanged.
const SESSION_KEY = 'hemodynamic_overlord_session';
const token = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')?.token || null; } catch (e) { return null; } };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function createKitReview() {
  let item = null, asked = null, tokenAsked = null;
  const api = { status: 'unknown' };
  /** Ask the server once per signed-in session. Resolves to the draft or null (and api.status says why). */
  api.load = async () => { const t = token(); if (!t) { api.status = 'signed-out'; item = null; return null; } if (asked && tokenAsked === t) return asked; tokenAsked = t;
    asked = (async () => { try { const h = { cache: 'no-store', headers: { authorization: 'Bearer ' + t } }, a = await fetch('/api/review/access', h), aj = await a.json().catch(() => null);
      // Ask whether this account reviews before asking for the draft: a student's browser then never requests it (no refused request in the console).
      if (!a.ok || !aj || !aj.ok) { api.status = 'unavailable'; item = null; return null; } if (!aj.signedIn) { api.status = 'signed-out'; item = null; return null; } if (!aj.reviewer) { api.status = 'not-reviewer'; item = null; return null; }
      const r = await fetch('/api/review/spinal-kit', { cache: 'no-store', headers: { authorization: 'Bearer ' + t } }), j = await r.json().catch(() => null);
      if (r.ok && j && j.ok && j.item) { item = j.item; api.status = 'reviewer'; return item; } api.status = r.status === 403 ? 'not-reviewer' : r.status === 401 ? 'signed-out' : 'unavailable'; item = null; return null; } catch (e) { api.status = 'unavailable'; item = null; return null; } })();
    return asked; };
  /** Draw the offer into the procedure room's panel, only when the server gave the draft to this account. */
  api.offer = async (panel) => { const d = await api.load(); if (!d || !panel || !panel.isConnected || panel.querySelector('.nx-kit-offer')) return false;
    const box = document.createElement('div'); box.className = 'nx-kit-offer'; box.innerHTML = `<h3>Faculty and developer review</h3><p class="fine">${esc(d.status)}</p><button class="row" data-kit-review><b>Try the kit-based draft sequence</b><span>A tray, then 15 steps with their sources, what would be recorded and the proposed scoring. Not saved.</span></button>`;
    panel.append(box); box.querySelector('[data-kit-review]').onclick = () => api.open(); return true; };
  api.open = () => { if (!item) return 'not available'; draw(item); return 'open'; };
  api.close = () => { const o = document.getElementById('nxKitReview'); if (o) o.remove(); };

  function trayPicture(tray, state) {
    if (state !== 'open') return `<svg viewBox="0 0 320 180" class="nx-kit-tray" role="img" aria-label="${esc(tray.name)}, ${state === 'closed' ? 'wrapped' : 'outer wrap open'}"><rect x="20" y="20" width="280" height="140" rx="8" fill="${state === 'closed' ? '#dfe6ec' : '#eef3f7'}" stroke="#7c8b96"/>${state === 'closed' ? '<path d="M20 20 L160 90 L300 20 M20 160 L160 90 L300 160" stroke="#9aa7b1" fill="none"/>' : '<rect x="40" y="36" width="240" height="108" rx="6" fill="#cfe3ef" stroke="#7c8b96"/><text x="160" y="96" text-anchor="middle" font-size="12" fill="#33424d">inner wrap (sterile)</text>'}<text x="160" y="176" text-anchor="middle" font-size="10" fill="currentColor">${state === 'closed' ? 'kit on the trolley, wrapped' : 'outer wrap opened away from you'}</text></svg>`;
    const cols = 4, w = 74, h = 58; return `<svg viewBox="0 0 ${cols * (w + 6) + 14} ${Math.ceil(tray.items.length / cols) * (h + 6) + 14}" class="nx-kit-tray" role="img" aria-label="${esc(tray.name)}, laid out">${tray.items.map(([kind, label], i) => { const x = 10 + (i % cols) * (w + 6), y = 10 + Math.floor(i / cols) * (h + 6); return `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="#f4f7f9" stroke="#8a98a3"/><text x="${x + w / 2}" y="${y + 13}" text-anchor="middle" font-size="8" font-weight="600" fill="#33424d">${esc(kind)}</text>${wrap(label, 18).slice(0, 4).map((ln, k) => `<text x="${x + w / 2}" y="${y + 25 + k * 9}" text-anchor="middle" font-size="7" fill="#33424d">${esc(ln)}</text>`).join('')}</g>`; }).join('')}</svg><p class="fine">${esc(tray.name)}: a drawing of the listed contents, not a photograph; the layout is not the maker's.</p>`; }
  const wrap = (s, n) => { const out = []; let line = ''; for (const w of String(s).split(' ')) { if ((line + ' ' + w).trim().length > n) { out.push(line.trim()); line = w; } else line += ' ' + w; } if (line.trim()) out.push(line.trim()); return out; };

  function draw(d) {
    api.close(); const o = document.createElement('div'); o.id = 'nxKitReview'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Kit-based spinal sequence, review draft');
    const st = { tray: 0, wrap: 'closed', done: [], log: [] }, src = (ids) => ids.map((k) => d.sources[k] ? `<a href="${esc(d.sources[k].url)}" target="_blank" rel="noopener">${esc(k)}</a>` : esc(k)).join(' · ');
    const paint = () => { const tray = d.trays[st.tray], next = d.steps.find((s) => !st.done.includes(s.id));
      o.innerHTML = `<div class="nx-kit-card"><p class="nx-kit-banner"><b>${esc(d.status)}</b> Sources opened ${esc(d.opened)}.</p>
        <div class="nx-kit-cols"><section><h3>The kit</h3><div class="seg">${d.trays.map((t, i) => `<button data-tray="${i}" class="${i === st.tray ? 'on' : ''}">${esc(t.id)}</button>`).join('')}</div>${trayPicture(tray, st.wrap)}
          ${st.wrap === 'closed' ? '<button class="row" data-wrap="outer"><b>Open the outer wrap</b></button>' : st.wrap === 'outer' ? '<button class="row" data-wrap="open"><b>Open the inner wrap</b></button>' : ''}
          <p class="fine">Kits differ: do not assume the drugs, antiseptic or needles of one are in another. Source: ${src([tray.source])}.</p>
          <h3>Steps in the game today (unchanged, still what students do)</h3><ol class="fine">${d.today.map(([, t]) => `<li>${esc(t)}</li>`).join('')}</ol></section>
        <section><h3>Draft sequence</h3><ol class="nx-kit-steps">${d.steps.map((s) => `<li class="${st.done.includes(s.id) ? 'done' : s === next ? 'on' : ''}" data-step="${esc(s.id)}"><b>${esc(s.text)}</b>
          <span class="nx-kit-kinds">${s.kinds.map((k) => `<i>${esc(k)}</i>`).join('')}</span>
          <dl><dt>On screen</dt><dd>${esc(s.interaction)}</dd><dt>Recorded</dt><dd>${esc(s.recorded)}</dd><dt>Proposed scoring</dt><dd>${esc(s.scoring)}</dd>${s.uncertainty ? `<dt>Uncertain</dt><dd>${esc(s.uncertainty)}</dd>` : ''}<dt>Sources</dt><dd>${src(s.sources)}</dd></dl>
          ${s === next ? `<button class="row go" data-do="${esc(s.id)}"><b>Do this step</b></button>` : ''}</li>`).join('')}</ol>
          ${st.done.length === d.steps.length ? `<p>All steps done. Recorded here only (not saved): <code>${esc(JSON.stringify(st.log))}</code></p>` : ''}
          <h3>Questions for faculty</h3><ol class="fine">${d.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ol></section></div>
        <button class="row" data-close><b>Close the review draft</b></button></div>`;
      o.querySelectorAll('[data-tray]').forEach((b) => (b.onclick = () => { st.tray = +b.dataset.tray; paint(); }));
      o.querySelectorAll('[data-wrap]').forEach((b) => (b.onclick = () => { st.wrap = b.dataset.wrap; st.log.push({ step: 'wrap-' + st.wrap, t: Date.now() }); paint(); }));
      o.querySelectorAll('[data-do]').forEach((b) => (b.onclick = () => { if (b.dataset.do === 'open' && st.wrap !== 'open') { st.wrap = 'open'; } st.done.push(b.dataset.do); st.log.push({ step: b.dataset.do, t: Date.now() }); paint(); }));
      o.querySelector('[data-close]').onclick = () => api.close(); };
    paint(); document.body.append(o);
  }
  return api;
}
