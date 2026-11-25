// chartView.js: turns one chart (the shape in docs/pilot/content/CHART-SHAPE.md) into the page a learner reads.
// Written new for the pilot build; it shows exactly what the file holds and adds nothing clinical. No network, no DOM:
// renderChart returns a string, so the same code is checked in Node (tools/pilot_chart.test.mjs).
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const table = (head, rows, cls = '') => (rows && rows.length ? `<table class="${cls}"><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((_, i) => `<td>${esc(r[i])}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="none">None recorded.</p>');
const dl = (pairs) => `<dl>${pairs.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
const list = (items) => (items && items.length ? `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="none">None recorded.</p>');
const sec = (id, title, body) => `<section id="${id}" aria-labelledby="${id}-h"><h2 id="${id}-h">${esc(title)}</h2>${body}</section>`;
export const SECTIONS = [['summary', 'Summary'], ['history', 'History'], ['meds', 'Medications'], ['labs', 'Labs'], ['studies', 'Studies'], ['notes', 'Notes'], ['vitals', 'Vitals'], ['orders', 'Orders and consents'], ['preop', 'Pre-op holding']];
function labs(l) {
  if (!l || !(l.cols || []).length) return '<p class="none">No lab results.</p>' + (l && (l.other || []).length ? '<h3>Other results</h3>' + table(['Date', 'Test', 'Result', 'Note'], l.other) : '');
  const rows = (l.rows || []).filter((r) => l.cols.some((c) => c.vals && c.vals[r.key] && c.vals[r.key][0] !== ''));
  let group = null; const body = rows.map((r) => { const g = r.group !== group ? `<tr class="group"><th colspan="${l.cols.length + 2}" scope="colgroup">${esc(group = r.group)}</th></tr>` : '';
    return g + `<tr><th scope="row">${esc(r.name)}${r.unit ? ` <small>${esc(r.unit)}</small>` : ''}</th>${l.cols.map((c) => { const v = (c.vals && c.vals[r.key]) || ['', '']; return `<td${v[1] ? ` class="flag" data-flag="${esc(v[1])}"` : ''}>${esc(v[0])}${v[1] ? ` <b>${esc(v[1])}</b>` : ''}</td>`; }).join('')}<td class="ref">${esc(r.ref)}</td></tr>`; }).join('');
  return `<table class="labs"><thead><tr><th scope="col">Test</th>${l.cols.map((c) => `<th scope="col">${esc(c.dt)}${c.comment ? `<small>${esc(c.comment)}</small>` : ''}</th>`).join('')}<th scope="col">Reference</th></tr></thead><tbody>${body}</tbody></table><p class="fine">H = above and L = below the reference range shown.</p>`
    + ((l.other || []).length ? '<h3>Other results</h3>' + table(['Date', 'Test', 'Result', 'Note'], l.other) : '');
}
/** The whole chart as HTML. */
export function renderChart(c) {
  const k = c.case || {}, h = c.history || {}, s = h.social || {}, p = c.preop || {}, a = p.airway_exam || {}, bb = c.blood_bank || {}, pv = c.provenance || {};
  const allergies = (c.allergies || []).length ? c.allergies.map((r) => `${r[0]} (${r[1]}${r[2] ? ', ' + r[2] : ''})`).join('; ') : 'No known allergies';
  const banner = `<header class="banner"><div><h1>${esc(c.name)}</h1><p>${esc(c.age)} ${esc(c.sex)} · DOB ${esc(c.dob)} · MRN ${esc(c.mrn)}${c.preferred_name ? ` · goes by ${esc(c.preferred_name)}` : ''}</p></div>
    <div><p><b>${esc(c.room)}</b> at <b>${esc(c.time)}</b> · ${esc(k.short || k.procedure)}</p><p>${esc(c.ht_cm)} cm · ${esc(c.wt_kg)} kg · BMI ${esc(c.bmi)} · Code status: ${esc(c.code_status)}</p></div>
    <p class="allergy${(c.allergies || []).length ? ' has' : ''}"><b>Allergies:</b> ${esc(allergies)}</p>${c.isolation ? `<p class="iso"><b>Isolation:</b> ${esc(c.isolation)}</p>` : ''}${c.interpreter ? `<p class="iso"><b>Interpreter needed:</b> ${esc(c.language)}</p>` : ''}</header>`;
  const nav = `<nav aria-label="Chart sections">${SECTIONS.map(([id, t]) => `<a href="#${id}">${esc(t)}</a>`).join('')}</nav>`;
  const body = [
    sec('summary', 'Summary', `<h3>Scheduled procedure</h3>${dl([['Procedure', k.procedure], ['Side', k.laterality], ['Service', k.service], ['Surgeon', k.surgeon], ['Assistant', k.assistant], ['Indication', k.indication], ['Expected duration', k.duration_min != null ? k.duration_min + ' min' : ''], ['Anesthesia requested', k.anesthesia_requested], ['Position', k.position], ['Disposition', k.dispo], ['Blood', k.blood], ['Equipment', k.equipment], ['Implants', k.implants], ['Surgeon notes', k.surgeon_notes], ['Add-on case', k.add_on ? 'Yes' : 'No'], ['Scheduled on', k.scheduled_on]])}
      <h3>Problem list</h3>${table(['Problem', 'Since', 'Status'], c.problems)}<h3>Allergies</h3>${table(['Allergen', 'Reaction', 'Severity'], c.allergies)}
      <h3>Patient</h3>${dl([['Language', c.language], ['Primary care', c.pcp], ['Insurance', c.insurance], ['Emergency contact', c.emergency_contact], ['Advance directives', c.directives]])}`),
    sec('history', 'History', `<h3>Medical history</h3>${list(h.pmh)}<h3>Surgical history</h3>${table(['Procedure', 'Year', 'Note'], h.psh)}<h3>Anesthesia history</h3>${table(['When', 'Procedure', 'Technique', 'Problems'], c.anesthesia_history)}
      <h3>Family history</h3>${list(h.family)}<h3>Social history</h3>${dl([['Tobacco', s.tobacco], ['Alcohol', s.alcohol], ['Other substances', s.drugs], ['Occupation', s.occupation], ['Living situation', s.living], ['Other', s.other]])}${h.ob ? `<h3>Obstetric history</h3><p>${esc(h.ob)}</p>` : ''}
      <h3>Immunizations</h3>${table(['Vaccine', 'Date'], h.immunizations)}<h3>Encounters</h3>${table(['Date', 'Type', 'Clinician', 'Summary'], c.encounters)}`),
    sec('meds', 'Medications', `<h3>Home medications</h3>${table(['Medication', 'Directions', 'For', 'Last dose', 'Note'], c.home_meds)}<h3>Given or due in pre-op holding</h3>${table(['Medication', 'Time', 'Status', 'By'], c.mar)}<h3>Stopped</h3>${table(['Medication', 'Stopped', 'Reason'], c.discontinued)}`),
    sec('labs', 'Labs', labs(c.labs)),
    sec('studies', 'Studies', `<h3>Cardiology</h3>${table(['Date', 'Study', 'Result'], c.cardiology)}<h3>Imaging</h3>${table(['Date', 'Study', 'Result'], c.imaging)}`),
    sec('notes', 'Notes', (c.notes || []).length ? c.notes.slice().reverse().map((n) => `<article class="note"><h3>${esc(n[1])}</h3><p class="by">${esc(n[0])} · ${esc(n[2])}, ${esc(n[3])}</p><p>${esc(n[4])}</p></article>`).join('') : '<p class="none">No notes.</p>'),
    sec('vitals', 'Vitals', table(['Time', 'BP', 'HR', 'RR', 'SpO2 %', 'Temp C', 'Pain', 'Where'], c.vitals)),
    sec('orders', 'Orders and consents', `<h3>Orders</h3>${table(['Order', 'Time', 'Status', 'By'], c.orders)}<h3>Consents</h3>${table(['Consent', 'Status', 'Note'], c.consents)}<h3>Blood bank</h3>${dl([['Type', bb.abo_rh], ['Antibody screen', bb.antibody_screen], ['Units', bb.units], ['Notes', bb.notes], ['Specimen expires', bb.specimen_expires]])}`),
    sec('preop', 'Pre-op holding', `${dl([['Arrived', p.arrived], ['Last solid food', p.npo_solids], ['Last clear liquid', p.npo_clears], ['IV', p.iv], ['Glucose', p.glucose]])}<h3>Airway examination</h3>${dl([['Mallampati', a.mallampati], ['Thyromental distance', a.tmd], ['Mouth opening', a.mouth_opening], ['Neck', a.neck], ['Dentition', a.dentition], ['Other', a.other], ['Anticipated difficulty', a.anticipated], ['Examined', a.examined]])}
      <h3>Checklist</h3>${table(['Item', 'Status'], p.checklist)}<h3>Nursing note</h3><p>${esc(p.nursing_note)}</p>`),
  ].join('');
  const foot = `<footer><p><b>Fictional patient.</b> ${esc(pv.author || 'AI-drafted for this project')}${pv.date ? `, ${esc(pv.date)}` : ''}; draft for faculty review, not validated teaching content. ${esc(pv.statement || '')}</p></footer>`;
  return banner + nav + `<main>${body}</main>` + foot;
}
