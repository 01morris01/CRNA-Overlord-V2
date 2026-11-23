// credits.js: the credits and licences a person using the app can read. One renderer, two homes: the "Credits" sheet in
// the menu (world/js/places.js) and the standalone page world/credits.html, which needs no sign-in.
// The words come from data/world/credits.json. assets/LICENSES.md is the full record; tools/credits_check.mjs fails when a
// licence there that requires attribution has no entry here, so the two cannot drift apart silently.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const safeUrl = (u) => (typeof u === 'string' && /^(https?:\/\/|\.\.\/)/.test(u) ? u : '');
let cache = null;
export async function loadCredits(base = '../') {
  if (!cache) { const r = await fetch(base + 'data/world/credits.json'); if (!r.ok) throw new Error('credits ' + r.status); cache = await r.json(); }
  return cache;
}
function item(it) {
  const src = safeUrl(it.source), lic = safeUrl(it.licenceUrl);
  const licence = lic ? `<a href="${esc(lic)}" target="_blank" rel="noopener">${esc(it.licence)}</a>` : esc(it.licence);
  return `<li class="credit"><b>${src ? `<a href="${esc(src)}" target="_blank" rel="noopener">${esc(it.title)}</a>` : esc(it.title)}</b>`
    + `<span>${esc(it.creator)}${it.sourceNote ? ', ' + esc(it.sourceNote) : ''}. ${licence}.</span>`
    + (it.usedIn ? `<span>Used for: ${esc(it.usedIn)}.</span>` : '')
    + (it.changes ? `<span>Changed: ${esc(it.changes)}</span>` : '') + '</li>';
}
/** The whole credits view as HTML. `heading` is h2 inside the world's panel and h1 on the standalone page. */
export function creditsHTML(data, { heading = 'h2' } = {}) {
  const sections = data.sections.map((s) => `<h3>${esc(s.heading)}</h3>${s.intro ? `<p class="fine">${esc(s.intro)}</p>` : ''}<ul class="credits">${s.items.map(item).join('')}</ul>`).join('');
  return `<small>Credits</small><${heading}>Whose work this is.</${heading}><p>${esc(data.fictional)}</p>${sections}<p class="fine">${esc(data.notExam)}</p>`;
}
