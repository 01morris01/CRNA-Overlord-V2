// decision.js: the go / postpone / consult decision at the bedside, for the pilot content set. Rules and words only: no page.
//
// Before a patient is taken to the operating room the learner decides: proceed today, optimize first and postpone, or
// consult before deciding, and says why in their own words. The decision is recorded with the time. Then, and only then,
// the draft answer key's recommendation is set beside it.
//
// What this does NOT do: it does not mark the decision right or wrong. The keys are AI-drafted and no faculty member has
// reviewed them, and a go-or-delay call is clinical judgement. It reports three things as facts: which way the learner
// decided, which way the draft key points and its stated reason, and which of the key's chart findings the learner's own
// reasons name (plain word matching, said as such). The sources the key itself cites are listed so a statement can be
// followed to what supports it. Needs faculty judgement throughout.
//
// The game rule for progression (owner to confirm): a case counts toward the practice-exam requirement when it is taken
// to handover, whatever the decision was, because the count measures whole cases run and the keys are unreviewed. The
// decision, the reasons and whether they pointed the same way as the draft key are kept on the case record and shown in the
// debrief. A postponement or a consult is recorded and is not a case.
export const CHOICES = {
  proceed: { title: 'Proceed today', what: 'The anesthetic goes ahead today, as booked or with the changes in your plan.', record: 'proceed today' },
  postpone: { title: 'Optimize first and postpone', what: 'The case does not go ahead today. Say what has to be corrected, checked or arranged first.', record: 'optimize first and postpone' },
  consult: { title: 'Consult before deciding', what: 'Say who you want to hear from (the surgeon, a specialist, your supervising anesthetist) and what you would ask.', record: 'consult before deciding' },
};
export const MIN_REASON = 12;
export const DECISION_RULE = 'Game rule (owner to confirm): a case taken to handover counts toward the practice-exam requirement whatever you decided here. The decision, your reasons and how they compare with the draft key stay on the record. A postponement or a consult is recorded and is not a case.';
export const UNREVIEWED = 'The key is an AI draft that no faculty member has reviewed. This is a comparison for discussion, not a mark.';
const text = (v) => String(v ?? '').trim(), lower = (v) => text(v).toLowerCase();
/** Which way a key's recommendation points: 'postpone' for delay / postpone / hold / cancel wording, otherwise 'proceed'. null without a key. */
export function keyDirection(key) {
  const r = lower(key && key.decision && key.decision.recommendation); if (!r) return null;
  return /^(delay|postpone|hold|cancel)\b/.test(r) || (/\b(delay|postpone|cancel)\b/.test(r) && !/^proceed/.test(r)) ? 'postpone' : 'proceed';
}
/** Is the reason long enough to be a reason? */
export const reasonOk = (reasons) => text(reasons).replace(/\s+/g, ' ').length >= MIN_REASON;
/** The record kept for one decision. */
export function makeDecision(kind, reasons, { now = Date.now(), planned = false } = {}) {
  if (!CHOICES[kind]) throw new Error('unknown decision ' + kind);
  return { kind: 'pilot-' + kind, choice: CHOICES[kind].record, reasons: text(reasons).slice(0, 600), t: now, planned: !!planned, status: kind === 'proceed' ? 'recorded; the case may be taken to the operating room' : 'recorded, not simulated: no case today' };
}
const kindOf = (rec) => String((rec && rec.kind) || '').replace(/^pilot-/, '');
/** The learner's decision beside the draft key. { relation: 'same' | 'different' | 'consult' | 'no-key', keyDirection, keySays, keyWhy, line, mentioned, notMentioned, sources } */
export function compare(rec, key) {
  const kind = kindOf(rec), dir = keyDirection(key), flags = (key && key.redFlags) || [], said = ' ' + lower(rec && rec.reasons).replace(/[^a-z0-9.]+/g, ' ') + ' ';
  const hit = (f) => (f.keywords || []).some((k) => { const w = lower(k).replace(/[^a-z0-9.]+/g, ' ').trim(); return w && said.includes(' ' + w + ' '); });
  const mentioned = flags.filter(hit).map((f) => f.finding), notMentioned = flags.filter((f) => !hit(f)).map((f) => ({ finding: f.finding, severity: f.severity }));
  const sources = [...new Map((((key && key.provenance) || {}).sources || []).map((s) => [s.id, { id: s.id, citation: s.citation || '', url: s.url || '', usedFor: s.used_for || '' }])).values()];
  if (!dir) return { relation: 'no-key', keyDirection: null, keySays: '', keyWhy: '', line: 'There is no draft key for this patient, so there is nothing to set beside your decision.', mentioned, notMentioned, sources };
  const keySays = text(key.decision.recommendation), keyWhy = text(key.decision.rationale);
  const relation = kind === 'consult' ? 'consult' : kind === dir ? 'same' : 'different';
  const line = relation === 'same' ? 'Your decision and the draft key point the same way.'
    : relation === 'consult' ? `The draft key reaches a decision (${dir === 'postpone' ? 'not today' : 'proceed'}) without a consult. Whether a consult was the better first step here needs faculty judgement.`
    : `Your decision and the draft key point different ways: you chose to ${kind === 'proceed' ? 'proceed' : 'postpone'}, the key says ${dir === 'postpone' ? 'not today' : 'proceed'}.`;
  return { relation, keyDirection: dir, keySays, keyWhy, line, mentioned, notMentioned, sources };
}
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
/** The comparison as HTML, for the bay panel after deciding and for the debrief. `ran`: the case was run after this decision. */
export function comparisonHTML(rec, key, { ran = false } = {}) {
  const c = compare(rec, key), kind = kindOf(rec);
  const mine = `<p><b>Your decision:</b> ${esc(rec.choice)}. <b>Your reasons:</b> ${esc(rec.reasons)}</p>`;
  if (c.relation === 'no-key') return `<div data-decision="${esc(kind)}" data-relation="no-key">${mine}<p class="fine">${esc(c.line)}</p></div>`;
  const ranLine = ran && c.keyDirection === 'postpone' ? '<p data-ran-against-key><b>The case was run although the draft key recommends not going ahead today.</b> That was your choice to make here; the simulated patient was not changed by the condition the key is concerned about, so an uneventful case says nothing about whether proceeding was safe.</p>' : '';
  return `<div data-decision="${esc(kind)}" data-relation="${c.relation}" data-key="${c.keyDirection}">${mine}
    <p><b>The draft key:</b> ${esc(cap(c.keySays))}. ${esc(c.keyWhy)}</p><p data-relation-line>${esc(c.line)} ${esc(UNREVIEWED)}</p>${ranLine}
    ${c.mentioned.length || c.notMentioned.length ? `<p class="fine"><b>Chart findings the key lists</b> (matched against your reasons by words only, so a finding you described differently can show as not named):${c.mentioned.length ? ` named in your reasons: ${c.mentioned.map(esc).join('; ')}.` : ' none named in your reasons.'}${c.notMentioned.length ? ` Also on the key: ${c.notMentioned.map((f) => `${esc(f.finding)} (${esc(f.severity)})`).join('; ')}.` : ''}</p>` : ''}
    ${c.sources.length ? `<details><summary>What the key cites (${c.sources.length})</summary><ul class="plain">${c.sources.map((s) => `<li>${esc(s.citation || s.id)}${s.usedFor ? ` <span class="fine">Used for: ${esc(s.usedFor)}</span>` : ''}${/^https:\/\//.test(s.url) ? ` <span class="fine">${esc(s.url)}</span>` : ''}</li>`).join('')}</ul></details>` : ''}
    <p class="fine">${esc(DECISION_RULE)}</p></div>`;
}
/** The key's recommendation alone, for a case that was run with no decision on record. */
export function keyOnlyHTML(key) {
  const dir = keyDirection(key); if (!dir) return '<div data-decision="none" data-relation="no-key"><p class="fine">No decision was recorded before this case, and there is no draft key for this patient.</p></div>';
  return `<div data-decision="none" data-relation="none" data-key="${dir}"><p><b>No decision was recorded before this case</b> (it was run without a submitted plan).</p><p><b>The draft key:</b> ${esc(cap(text(key.decision.recommendation)))}. ${esc(text(key.decision.rationale))}</p>${dir === 'postpone' ? '<p data-ran-against-key><b>The case was run although the draft key recommends not going ahead today.</b> The simulated patient was not changed by the condition the key is concerned about, so an uneventful case says nothing about whether proceeding was safe.</p>' : ''}<p class="fine">${esc(UNREVIEWED)} ${esc(DECISION_RULE)}</p></div>`;
}
/** What goes on the case record: the decision with how it stood beside the key. */
export function decisionForRecord(rec, key) { if (!rec) return null; const c = compare(rec, key); return { kind: rec.kind, choice: rec.choice, reasons: rec.reasons, t: rec.t, planned: rec.planned, keyDirection: c.keyDirection, relation: c.relation }; }
