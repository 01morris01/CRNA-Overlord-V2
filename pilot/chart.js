// chart.js: the pilot chart page. Reads ?patient=<id>, loads that chart from the active content set and shows it.
import { contentSet } from '../core/contentSet.js';
import { renderChart, esc } from './chartView.js';
const out = document.getElementById('chart'), id = new URLSearchParams(location.search).get('patient') || location.hash.slice(1);
const fail = (msg) => { out.innerHTML = `<p class="none" role="alert">${esc(msg)}</p>`; };
(async () => {
  if (!/^p\d{2}$/.test(id || '')) return fail('No patient was chosen. Open a chart from the pre-op bay or the Student Workstation.');
  try {
    const set = await contentSet(); if (set.chartViewer !== 'pilot/chart.html') return fail('This chart page belongs to the pilot content set, which is not the active set.');
    const r = await fetch(new URL(`../${set.patients}/${id}.json`, import.meta.url)); if (!r.ok) return fail(`There is no chart for ${id} in this build.`);
    const c = await r.json(); document.title = `${c.label} · chart`; out.innerHTML = renderChart(c); out.dataset.patient = c.id;
    if (location.hash && !/^#p\d{2}$/.test(location.hash)) document.querySelector(location.hash)?.scrollIntoView();
  } catch (e) { fail('The chart could not be loaded: ' + e.message); }
})();
