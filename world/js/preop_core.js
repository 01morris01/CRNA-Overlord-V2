// preop_core.js: the pre-anesthesia assessment at a pre-op bay, without a page. The scripted interview (questions answered
// from the patient's own chart), the assessment form's shape, and the proposed scoring. world/js/preop_ui.js draws it.
//
// Nothing clinical is invented here. Every interview answer is a field of the patient's chart, quoted, with the field named
// under it. The scoring compares what the student wrote with two things only: the patient's chart (allergies, fasting times,
// the recorded airway exam) and the patient's draft answer key (ASA class, risks, plan items), which the server releases
// after the assessment is on record. Each criterion carries its standing, item by item:
//   sourced     the reason the criterion exists is in a public document, cited in SOURCES (the citation was checked; where
//               the wording of the document was not re-read for this build, the note says so)
//   assumption  an engineering assumption of this build (e.g. "matched by name", "matched by keyword")
//   faculty     needs faculty: a judgment the draft key or this build makes that a faculty reviewer must confirm
// All of it is PROPOSED scoring, unreviewed by faculty. It is not an NBCRNA, NCE or program rubric.

export const REVIEW_LINE = 'Proposed scoring, unreviewed by faculty. Not a program rubric and not an NBCRNA or NCE rule.';

/** Public documents the criteria point at. `checked` says what was verified for this build (2026-11-28). */
export const SOURCES = {
  'asa-basic': { cite: 'American Society of Anesthesiologists. Basic Standards for Preanesthesia Care. Committee on Practice Parameters; original approval Oct 14, 1987; last amended Oct 15, 2025.', url: 'https://www.asahq.org/standards-and-practice-parameters/basic-standards-for-preanesthesia-care', checked: 'Page read: it lists reviewing the record; an interview and focused examination covering medical history, previous anesthetic experiences and medical therapy; tests; preoperative medications; consent.' },
  'asa-advisory': { cite: 'Apfelbaum JL, Connis RT, Nickinovich DG, et al. Practice advisory for preanesthesia evaluation: an updated report by the ASA Task Force on Preanesthesia Evaluation. Anesthesiology. 2012;116(3):522-538. doi:10.1097/ALN.0b013e31823c1067', url: 'https://pubmed.ncbi.nlm.nih.gov/22273990/', checked: 'Citation checked on PubMed; the full text was not re-read for this build.' },
  'asa-ps': { cite: 'American Society of Anesthesiologists. Statement on ASA Physical Status Classification System (asahq.org; now redirected to a 2026 copy in Anesthesiology Open).', url: 'https://www.asahq.org/standards-and-practice-parameters/statement-on-asa-physical-status-classification-system', checked: 'The current text could not be read for this build (journal paywall): the class names I to VI and the E suffix are given as commonly published; faculty to confirm against the current statement.' },
  'asa-fasting-2017': { cite: 'Practice Guidelines for Preoperative Fasting and the Use of Pharmacologic Agents to Reduce the Risk of Pulmonary Aspiration (ASA Task Force). Anesthesiology. 2017;126(3):376-393. doi:10.1097/ALN.0000000000001452', url: 'https://pubmed.ncbi.nlm.nih.gov/28045707/', checked: 'Citation checked on PubMed; the fasting intervals are not used by this scoring.' },
  'asa-fasting-2023': { cite: 'Joshi GP, Abdelmalak BB, et al. 2023 ASA Practice Guidelines for Preoperative Fasting: a modular update. Anesthesiology. 2023;138(2):132-151. doi:10.1097/ALN.0000000000004381', url: 'https://pubmed.ncbi.nlm.nih.gov/36629465/', checked: 'Citation checked on PubMed; the fasting intervals are not used by this scoring.' },
  'asa-airway-2022': { cite: 'Apfelbaum JL, Hagberg CA, Connis RT, et al. 2022 American Society of Anesthesiologists Practice Guidelines for Management of the Difficult Airway. Anesthesiology. 2022;136(1):31-81. doi:10.1097/ALN.0000000000004002', url: 'https://pubmed.ncbi.nlm.nih.gov/34762729/', checked: 'Citation checked on PubMed; its recommendation wording on pre-procedure airway evaluation was not re-read for this build.' },
  'mallampati-1985': { cite: 'Mallampati SR, Gatt SP, Gugino LD, et al. A clinical sign to predict difficult tracheal intubation: a prospective study. Can Anaesth Soc J. 1985;32(4):429-434. doi:10.1007/BF03011357', url: 'https://pubmed.ncbi.nlm.nih.gov/4027773/', checked: 'Citation checked on PubMed. The charts use four classes (I to IV), the later modification usually credited to Samsoon and Young (Anaesthesia 1987); that citation could not be checked for this build.' },
};

// ---------------------------------------------------------------- reading a chart
const S = (v) => (v == null ? '' : String(v).trim());
const row = (r) => (Array.isArray(r) ? r.map(S).filter(Boolean).join(' · ') : S(r));
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const lower = (s) => S(s).toLowerCase();
export const allergiesOf = (c) => list(c && c.allergies).map((a) => (Array.isArray(a) ? { name: S(a[0]), reaction: S(a[1]), severity: S(a[2]) } : typeof a === 'string' ? { name: S(a), reaction: '', severity: '' } : { name: S(a && (a.allergen || a.name)), reaction: S(a && a.reaction), severity: S(a && a.severity) })).filter((a) => a.name && !/^(nkda|none|no known)/i.test(a.name));
export const airwayOf = (c) => (c && c.preop && c.preop.airway_exam && typeof c.preop.airway_exam === 'object' ? c.preop.airway_exam : null);
const CLASS = ['I', 'II', 'III', 'IV', 'V', 'VI'];
/** "IIIE", "3", "II E", "ASA 2" -> { n: 1..6, e: bool } or null. */
export function parseAsa(v) { const s = S(v).toUpperCase().replace(/^ASA\s*/, '').replace(/\s+/g, ''); const m = s.match(/^(VI|IV|V|III|II|I|[1-6])(E?)$/); if (!m) return null; const n = /^\d$/.test(m[1]) ? +m[1] : CLASS.indexOf(m[1]) + 1; return n ? { n, e: m[2] === 'E' } : null; }
export const asaText = (a) => (a ? CLASS[a.n - 1] + (a.e ? 'E' : '') : '');
/** The 24-hour clock times written in a chart field ("10/26/2026 1830 dinner" -> ["1830"]). */
export const timesIn = (s) => (S(s).match(/(?<![\d/])([01]\d|2[0-3])[0-5]\d(?!\d)/g) || []);

// ---------------------------------------------------------------- the scripted interview
// Each question is answered by a field of the chart. `who` is who answers: the patient, or the pre-op nurse (for what a nurse
// recorded). `ask` is the words on the button; `say` turns the chart into the reply; `from` names the field shown under it.
// A question whose field is empty gets an honest reply that the chart holds nothing, never an invented one.
const ofPatient = (c) => S(c && (c.preferred_name || (c.name || '').split(',').slice(-1)[0])).split(' ')[0] || 'The patient';
export const QUESTIONS = [
  { id: 'allergies', who: 'patient', topic: 'allergies', ask: 'Are you allergic to any medicine, latex, food or tape? What happened?', from: 'Allergies',
    say: (c) => { const a = allergiesOf(c); return a.length ? a.map((x) => `${x.name}${x.reaction ? ': ' + x.reaction.charAt(0).toLowerCase() + x.reaction.slice(1) : ''}${x.severity ? ', ' + x.severity.toLowerCase() : ''}`).join('. ') + '.' : 'No allergies that I know of.'; } },
  { id: 'npo', who: 'patient', topic: 'fasting', ask: 'When did you last eat, and when did you last drink anything?', from: 'Pre-op: last solids, last clear liquids',
    say: (c) => { const p = (c && c.preop) || {}; return p.npo_solids || p.npo_clears ? `Last food: ${S(p.npo_solids) || 'not recorded'}. Last drink: ${S(p.npo_clears) || 'not recorded'}.` : null; } },
  { id: 'meds', who: 'patient', topic: 'medications', ask: 'What medicines do you take, and when was your last dose?', from: 'Home medications',
    say: (c) => { const m = list(c && c.home_meds); return m.length ? m.map((r) => Array.isArray(r) ? `${S(r[0])}, ${S(r[1])}${r[3] ? '; last taken ' + S(r[3]) : ''}${r[4] ? ' (' + S(r[4]).charAt(0).toLowerCase() + S(r[4]).slice(1) + ')' : ''}` : row(r)).join('. ') + '.' : 'I do not take any medicines at home.'; } },
  { id: 'anesthesia', who: 'patient', topic: 'previous anesthetics', ask: 'Have you had an anesthetic before? Did anything go wrong?', from: 'Anesthesia history',
    say: (c) => { const h = list(c && c.anesthesia_history); return h.length ? h.map((r) => Array.isArray(r) ? `${S(r[0])}: ${S(r[1])}, ${S(r[2])}${r[3] ? '. Problems: ' + S(r[3]) : ''}` : row(r)).join('. ') + '.' : 'No, I have never had an anesthetic.'; } },
  { id: 'family', who: 'patient', topic: 'family history', ask: 'Has anyone in your family had a problem with an anesthetic?', from: 'Family history',
    say: (c) => { const f = list(c && c.history && c.history.family).map(row); const an = f.filter((x) => /anesth|anaesth|hyperthermia|rigid|malignant/i.test(x)); return (an.length ? an : f).join('. ') + (f.length ? '.' : '') || null; } },
  { id: 'history', who: 'patient', topic: 'medical history', ask: 'What medical conditions do you have?', from: 'Problem list and past medical history',
    say: (c) => { const p = list(c && c.history && c.history.pmh).map(row); return p.length ? p.join('. ') + '.' : null; } },
  { id: 'surgery', who: 'patient', topic: 'surgical history', ask: 'What operations have you had?', from: 'Past surgical history',
    say: (c) => { const p = list(c && c.history && c.history.psh).map(row); return p.length ? p.join('. ') + '.' : 'I have never had an operation.'; } },
  { id: 'activity', who: 'patient', topic: 'activity', ask: 'What do you do day to day? Can you climb a flight of stairs?', from: 'Social history: occupation, other',
    say: (c) => { const s = (c && c.history && c.history.social) || {}; const t = [s.occupation, s.other].map(S).filter(Boolean); return t.length ? t.join('. ') + '.' : null; } },
  { id: 'habits', who: 'patient', topic: 'tobacco, alcohol, drugs', ask: 'Do you smoke, drink alcohol, or use any drugs?', from: 'Social history: tobacco, alcohol, drugs',
    say: (c) => { const s = (c && c.history && c.history.social) || {}; const t = [['Tobacco', s.tobacco], ['Alcohol', s.alcohol], ['Drugs', s.drugs]].filter((x) => S(x[1])).map((x) => `${x[0]}: ${S(x[1])}`); return t.length ? t.join('. ') + '.' : null; } },
  { id: 'pregnancy', who: 'patient', topic: 'pregnancy', ask: 'Could you be pregnant? When was your last period?', from: 'Obstetric history', only: (c) => /^f/i.test(S(c && c.sex)),
    say: (c) => S(c && c.history && c.history.ob) || null },
  { id: 'teeth', who: 'patient', topic: 'teeth and piercings', ask: 'Any loose teeth, crowns, dentures or piercings in your mouth?', from: 'Airway exam: dentition, other; pre-op checklist',
    say: (c) => { const a = airwayOf(c) || {}, j = list(c && c.preop && c.preop.checklist).filter((r) => /jewel|pierc|dentur|teeth/i.test(row(r))).map(row); const t = [a.dentition, a.other].map(S).filter(Boolean).concat(j); return t.length ? t.join('. ') + '.' : null; } },
  { id: 'nurse', who: 'nurse', topic: 'nursing assessment', ask: 'Nurse, how has the patient been since arriving?', from: 'Pre-op nursing note',
    say: (c) => S(c && c.preop && c.preop.nursing_note) || null },
  { id: 'checklist', who: 'nurse', topic: 'checklist and IV', ask: 'Nurse, is the pre-op checklist done? Is the IV working?', from: 'Pre-op checklist; IV',
    say: (c) => { const p = (c && c.preop) || {}, t = list(p.checklist).map(row); if (p.iv) t.push('IV: ' + S(p.iv)); return t.length ? t.join('. ') + '.' : null; } },
];
/** The questions this patient can be asked (pregnancy only where the chart says female). */
export const questionsFor = (c) => QUESTIONS.filter((q) => !q.only || q.only(c));
/** One reply: { id, who, speaker, text, from, empty }. */
export function answer(c, id) {
  const q = QUESTIONS.find((x) => x.id === id); if (!q) return null;
  let text = null; try { text = q.say(c); } catch (e) { text = null; }
  const empty = !S(text);
  return { id, who: q.who, speaker: q.who === 'nurse' ? 'Pre-op nurse' : ofPatient(c), ask: q.ask, from: q.from,
    text: empty ? (q.who === 'nurse' ? 'Nothing about that is written in the chart.' : 'The chart holds nothing on this, so this patient has no scripted answer.') : S(text), empty };
}
/** The airway exam as the chart records it, as rows to show, or null when the chart has none. */
export function airwayExam(c) {
  const a = airwayOf(c); if (!a) return null;
  const L = [['Mallampati class', a.mallampati], ['Thyromental distance', a.tmd], ['Mouth opening', a.mouth_opening], ['Neck movement', a.neck], ['Teeth', a.dentition], ['Other', a.other], ['Difficult airway anticipated (recorded)', a.anticipated]];
  return { rows: L.filter((r) => S(r[1])).map((r) => [r[0], S(r[1])]), examined: S(a.examined) };
}

// ---------------------------------------------------------------- the form
export const FORM = Object.freeze({ allergies: '', npoSolids: '', npoClears: '', mallampati: '', anticipated: '', airwayNotes: '', asa: '', asaE: false, risks: '', plan: '' });
export const MIN_TEXT = 20;
/** What still stops a submit, in words; [] when the form can be submitted. */
export function missing(f) {
  const m = [];
  if (!S(f.allergies)) m.push('allergies (write "none known" if there are none)');
  if (!S(f.npoSolids) || !S(f.npoClears)) m.push('last solids and last clear liquids');
  if (!f.mallampati) m.push('Mallampati class');
  if (!f.anticipated) m.push('whether a difficult airway is anticipated');
  if (!parseAsa(f.asa)) m.push('ASA physical status class');
  if (S(f.risks).length < MIN_TEXT) m.push(`risks you found (at least ${MIN_TEXT} characters)`);
  if (S(f.plan).length < MIN_TEXT) m.push(`your anesthetic plan (at least ${MIN_TEXT} characters)`);
  return m;
}

// ---------------------------------------------------------------- the proposed scoring
const B = {
  sourced: (src, text) => ({ kind: 'sourced', src, text }),
  assumption: (text) => ({ kind: 'assumption', text }),
  faculty: (text) => ({ kind: 'faculty', text }),
};
const ANT = ['no', 'possible', 'yes'];
const antOf = (v) => { const s = lower(v); return s.startsWith('yes') ? 2 : s.startsWith('possible') || s.startsWith('maybe') ? 1 : s.startsWith('no') ? 0 : -1; };
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A keyword counts where a word starts with it ("aspirat" finds "aspiration"; "rsi" does not find "persistent"). */
export const hasWord = (text, kw) => !!S(kw) && new RegExp('(^|[^a-z0-9])' + reEsc(lower(kw))).test(lower(text));
const nameHit = (text, name) => { const words = lower(name).split(/[^a-z0-9]+/).filter((w) => w.length >= 4); return words.length ? words.some((w) => lower(text).includes(w)) : lower(text).includes(lower(name)); };

/**
 * Score one submitted assessment.
 *   chart     the patient's chart
 *   key       the patient's draft answer key, or null when it was not released (then the key's criteria are "not graded")
 *   form      the submitted form (FORM's fields)
 *   asked     ids of the interview questions asked
 *   examined  whether the airway exam was done
 * Returns { criteria, earned, possible, percent, keyUsed } where each criterion is
 *   { id, title, graded, why?, basis: [{ kind, src?, text }], items: [{ label, earned, points, found, detail }] }.
 */
export function gradeAssessment({ chart, key = null, form, asked = [], examined = false }) {
  const f = { ...FORM, ...(form || {}) }, C = [], A = new Set(asked);
  const crit = (id, title, basis, items, graded = true, why = '') => C.push({ id, title, basis, items, graded, why });
  const item = (label, ok, points, detail = '') => ({ label, points, earned: ok === true ? points : ok === false ? 0 : Math.round(ok * points * 10) / 10, found: ok === true ? 'found' : ok === false ? 'missed' : 'partly', detail });

  // 1. the interview covered what the ASA basic standard names, plus what this build adds
  crit('interview', 'The interview covered the history', [B.sourced('asa-basic', 'The ASA Basic Standards for Preanesthesia Care name an interview that discusses previous anesthetic experiences and medical therapy.'), B.assumption('Asking about allergies, fasting and family anesthetic problems is added by this build; credit is for asking the scripted question, not for how.')], [
    item('Asked about previous anesthetics', A.has('anesthesia'), 1), item('Asked about medicines (medical therapy)', A.has('meds'), 1),
    item('Asked about allergies', A.has('allergies'), 1), item('Asked when they last ate and drank', A.has('npo'), 1), item('Asked about family anesthetic problems', A.has('family'), 1)]);

  // 2. allergies written down match the chart
  const al = allergiesOf(chart);
  crit('allergies', 'Allergies recorded as the chart has them', [B.sourced('asa-basic', 'The standard asks for a review of the available medical record.'), B.assumption('Each allergy is matched by name (any word of four letters or more). With none on the chart, "none", "no known" or "NKDA" counts.')],
    al.length ? al.map((a) => item(`${a.name}${a.reaction ? ' (' + a.reaction + ')' : ''}`, nameHit(f.allergies, a.name), 1)) : [item('No known allergies written as such', /\b(none|nkda|no known|nka)\b/i.test(f.allergies), 1)]);

  // 3. fasting times written down match the chart
  const p = (chart && chart.preop) || {}, ts = timesIn(p.npo_solids), tc = timesIn(p.npo_clears);
  const fasting = [];
  if (ts.length) fasting.push(item(`Last solids: ${S(p.npo_solids)}`, ts.some((t) => S(f.npoSolids).includes(t)), 1, `Credited when your entry contains ${ts.join(' or ')}.`));
  if (tc.length) fasting.push(item(`Last clear liquids: ${S(p.npo_clears)}`, tc.some((t) => S(f.npoClears).includes(t)), 1, `Credited when your entry contains ${tc.join(' or ')}.`));
  crit('fasting', 'Fasting times recorded as the chart has them', [B.sourced('asa-fasting-2023', 'Fasting status bears on aspiration risk (ASA fasting guidelines, 2017 and the 2023 update).'), B.assumption('Only that the times match the chart is scored; whether the fast is long enough is left to the risks you write, scored against the key.')], fasting, fasting.length > 0, fasting.length ? '' : 'The chart gives no fasting time to compare with.');

  // 4. airway: examined, Mallampati and anticipated difficulty as recorded
  const ax = airwayOf(chart), mp = ax && parseAsa(String(ax.mallampati || '').replace(/^class\s*/i, '')), mine = parseAsa(f.mallampati), ra = ax ? antOf(ax.anticipated) : -1, ma = antOf(f.anticipated);
  crit('airway', 'Airway assessed', [B.sourced('asa-airway-2022', 'Airway evaluation before airway management (ASA difficult airway guidelines, 2022); a focused examination (ASA basic standard).'), B.sourced('mallampati-1985', 'The Mallampati sign.'), B.assumption('Your Mallampati class is compared with the exam recorded in the chart, which this build treats as what you would have found.'), B.faculty('"Possible" difficulty is a judgment: one step away from the recorded call earns half.')], ax ? [
    item('Examined the airway at the bedside', !!examined, 1),
    item(`Mallampati class (recorded: ${S(ax.mallampati) || 'not recorded'})`, mp && mine ? mp.n === mine.n : false, 1),
    item(`Difficult airway anticipated (recorded: ${S(ax.anticipated) || 'not recorded'})`, ra < 0 || ma < 0 ? false : ra === ma ? true : Math.abs(ra - ma) === 1 ? 0.5 : false, 1)] : [], !!ax, ax ? '' : 'This chart has no recorded airway exam to compare with.');

  // 5-7. what needs the draft key: ASA class, risks, plan
  const k = key && typeof key === 'object' ? key : null, notKey = 'Not graded: the draft answer key is not available here (signed out, or the server has not released it).';
  const ka = k && k.asa && parseAsa(k.asa.suggested), sa = parseAsa(f.asa);
  crit('asa', 'ASA physical status', [B.sourced('asa-ps', 'The ASA Physical Status Classification System (classes I to VI; E for an emergency).'), B.faculty('The comparison class is the draft key\'s, AI-drafted and unreviewed' + (k && k.asa && /faculty/i.test(k.asa.rationale || '') ? '; the key itself says this one needs faculty judgement.' : '.')), B.assumption('One class away earns half the class points.')],
    ka ? [item(`Class (key: ${asaText({ n: ka.n, e: false })})`, sa ? (sa.n === ka.n ? true : Math.abs(sa.n - ka.n) === 1 ? 0.5 : false) : false, 2, k.asa.rationale ? 'Key rationale: ' + S(k.asa.rationale) : ''), item(`Emergency modifier E (key: ${ka.e ? 'yes' : 'no'})`, sa ? sa.e === ka.e : false, 1)] : [], !!ka, ka ? '' : notKey);
  const text = `${f.risks}\n${f.plan}\n${f.airwayNotes}`;
  const flags = (k && Array.isArray(k.redFlags) ? k.redFlags : []).filter((r) => r && r.finding);
  crit('risks', 'Risks found', [B.faculty('The risks are the draft key\'s red flags, AI-drafted and unreviewed. A major or critical one is worth 2 points, a minor one 1.'), B.assumption('Found means your risks, plan or airway notes contain one of the key\'s own keywords for it. A faculty reader may credit wording the keywords miss, or not credit a keyword used wrongly.')],
    flags.map((r) => { const kw = (r.keywords || []).find((w) => hasWord(text, w)); return item(S(r.finding), !!kw, /major|critical/i.test(r.severity || '') ? 2 : 1, kw ? `Matched on "${kw}".` : `Evidence in the chart: ${S(r.evidence)}`); }), flags.length > 0, flags.length ? '' : notKey);
  const plan = (k && Array.isArray(k.planItems) ? k.planItems : []).filter((x) => x && x.item);
  crit('plan', 'Plan covers the key\'s plan items', [B.faculty('The plan items are the draft key\'s, AI-drafted and unreviewed.'), B.assumption('Matched by the key\'s keywords in your plan, risks or airway notes; one point each.')],
    plan.map((x) => { const kw = (x.keywords || []).find((w) => hasWord(text, w)); return item(`${x.domain ? x.domain.charAt(0).toUpperCase() + x.domain.slice(1) + ': ' : ''}${S(x.item)}`, !!kw, 1, kw ? `Matched on "${kw}".` : ''); }), plan.length > 0, plan.length ? '' : notKey);

  let earned = 0, possible = 0;
  for (const c of C) if (c.graded) for (const it of c.items) { earned += it.earned; possible += it.points; }
  earned = Math.round(earned * 10) / 10;
  return { criteria: C, earned, possible, percent: possible ? Math.round((100 * earned) / possible) : null, keyUsed: !!k, review: REVIEW_LINE };
}
