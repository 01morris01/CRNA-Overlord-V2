import {
  DEFAULT_CONFIG, SimRunner, VentMode, ventName,
  GRADUAL_COMPLICATIONS, FLUID_TYPES,
} from '../crisis-sim/ui/simRunner.js';
import {
  COMPLICATION_OPTIONS,
  computeCustomDose,
  computeDrugDose,
  computeRegionalLidocaineDose,
  ENGINE_DRUGS,
  fio2FromFlows,
  flowsForFiO2,
  DRUG_ACTIONS,
  formatInstructorNmb,
  formatLidocaineSnapshot,
  formatMonitorSnapshot,
  formatRubricFlag,
  formatRubricStatus,
  LIDOCAINE_ROUTES,
  parsePatientConfig,
  PATIENT_PRESETS,
  RUBRIC_SCENARIO_ASSETS,
  RUBRIC_SCENARIOS,
  TEACHING_CASE_ASSETS,
  TEACHING_CASES,
  validateSimulationResult,
  VOLATILE_AGENTS,
} from './liveSimModel.js';
import {
  renderInstructorCaseShell,
  renderLearnerCaseShell,
} from './liveCaseModel.js';
import { createLiveCaseController } from './liveCaseView.js';
import { contentSet } from '../core/contentSet.js';
import { createPatientInterview } from './patientInterview.js';
import {
  createSimOperatorController,
  renderOperatorPanel,
  renderOperatorStrip,
} from './simOperatorView.js';
import { createLiveSimTransport, projectLearnerMonitorSnapshot } from './liveSimTransport.js';
import {
  buildInstructorPlanRecord,
  createCarePlanController,
  loadStoredPlan,
  renderCarePlanModal,
  saveStoredPlan,
} from './carePlanSheet.js';
import {
  buildBoothCaseProfile,
  buildChartInterviewGrounding,
  createMockOrController,
  renderChartModal,
  renderMockOrPanel,
} from './mockOrDay.js';
import {
  createStudentChannel,
  openWindowOnOtherScreen,
  readStudentSession,
  writeStudentSession,
} from './studentChannel.js';
import { bindLinkPanel, renderHostLinkPanel } from './remoteLinkView.js';
import { advanceSession, STEPS as STUDENT_STEPS } from './studentWorkflow.js';

let initialized = false;
let runner = null;
let caseController = null;
let patientInterview = null;
let simOperator = null;
let carePlan = null;
let mockOr = null;
let studentChannel = null;
let studentHeartbeat = null;
let remoteLink = null;
let studentMirror = null;
const STUDENT_STEP_LABELS = Object.freeze({
  patient: 'Patient', chart: 'Chart review', interview: 'Interview', plan: 'Care plan', grade: "Booth's grade", or: 'Into the OR',
});
let transport = null;
let latestSnapshot = null;
let view = null;
let launchSource = null;
let launchObserver = null;
let courseSelectorDisplay = null;
let selectedVolatileAgent = 'Sevoflurane';
let volatileSelectionDirty = false;
let latestRubricResult = null;
let latestRubricPresentationKey = null;
let latestRubricDebrief = null;
let clearRubricDraftsOnNextRender = false;
const machineFormDirty = new Set();
const preparedRubricPrintState = new WeakMap();

const patientFields = [
  ['weightKg', 'Weight', 'kg', 1],
  ['heightCm', 'Height', 'cm', 1],
  ['ageYears', 'Age', 'years', 1],
  ['baselineHR', 'Baseline HR', 'bpm', 1],
  ['baselineSystolic', 'Baseline SBP', 'mmHg', 1],
  ['baselineDiastolic', 'Baseline DBP', 'mmHg', 1],
  ['baselineSpO2', 'Baseline SpO₂', '%', 1],
  ['baselineRR', 'Baseline RR', '/min', 1],
  ['baselineTemp', 'Baseline temp', '°C', 0.1],
  ['baselineEtCO2', 'Baseline EtCO₂', 'mmHg', 1],
];

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '00:00';
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDrugLifecycleStatus(dose, result) {
  if (result.queued) {
    return {
      kind: 'info',
      message: `${dose.drugName}: ${dose.totalMg} mg total. DOSE QUEUED — RESUME TO ADVANCE.`,
    };
  }
  return {
    kind: 'success',
    message: `${dose.drugName}: ${dose.totalMg} mg total given — effect evolves with simulation time.`,
  };
}

export function formatPreoxygenationLifecycleStatus(result) {
  if (result.state === 'PAUSED') {
    return {
      kind: 'info',
      message: 'Preoxygenation set. RESUME TO ADVANCE OXYGEN STORES.',
    };
  }
  if (result.started) {
    return {
      kind: 'success',
      message: 'Preoxygenation started — oxygen stores evolve with simulation time.',
    };
  }
  return { kind: 'success', message: 'Preoxygenation continues.' };
}

export function deriveLifecyclePresentation(snapshot) {
  const lifecycle = snapshot.lifecycle
    || (snapshot.running ? 'RUNNING' : (snapshot.t > 0 ? 'PAUSED' : 'READY'));
  return {
    label: `${lifecycle} · ${snapshot.speed}× · ${String(snapshot.airwayDevice).toUpperCase()}`,
    startText: lifecycle === 'PAUSED' ? 'RESUME' : (lifecycle === 'RUNNING' ? 'RUNNING' : 'START'),
    startDisabled: lifecycle === 'RUNNING',
    pauseDisabled: lifecycle !== 'RUNNING',
  };
}

function fieldMarkup([name, label, unit, step]) {
  return `
    <label class="live-field" for="live-patient-${name}">
      <span>${label}</span>
      <span class="live-input-unit"><input id="live-patient-${name}" name="${name}" type="number" step="${step}" required><small>${unit}</small></span>
    </label>`;
}

function drugMarkup(group) {
  return DRUG_ACTIONS.filter((action) => action.group === group).map((action) => `
    <button class="live-dose-button" type="button" data-drug-action="${action.id}">
      <span>${escapeHtml(action.label)}</span>
      <small data-dose-preview="${action.id}">total — mg</small>
    </button>`).join('');
}

/* Complications that build over minutes get two buttons: REALISTIC (the
   physiology clock) and INSTANT (full severity now, to show the concept).
   The rest are abrupt in real life and keep one button. */
function complicationMarkup() {
  return COMPLICATION_OPTIONS.map((type) => {
    const label = escapeHtml(type.replaceAll(/([a-z])([A-Z])/g, '$1 $2'));
    if (!GRADUAL_COMPLICATIONS.includes(type)) {
      return `
    <div class="live-complication-row"><span>${label}</span><button type="button" class="live-complication-button" data-complication="${type}" data-onset="instant">START</button></div>`;
    }
    return `
    <div class="live-complication-row"><span>${label}</span><button type="button" class="live-complication-button" data-complication="${type}" data-onset="realistic" title="Builds over minutes, like the real thing">REALISTIC</button><button type="button" class="live-complication-button live-complication-instant" data-complication="${type}" data-onset="instant" title="Full severity now, to show the concept">INSTANT</button></div>`;
  }).join('');
}

/* Neuromuscular block in one place: the student's TOF check and the
   instructor's block-level shortcut (moved out of the rubric tab). */
export function renderNmbPanel() {
  return `
        <section id="live-nmb-panel" class="live-panel live-nmb-panel" aria-labelledby="live-nmb-heading">
          <h2 id="live-nmb-heading">Neuromuscular block · TOF</h2>
          <div class="live-tof-assessment">
            <button id="live-check-tof" type="button" class="live-primary">CHECK TOF</button>
            <output id="live-last-tof" aria-live="polite">No quantitative TOF check recorded.</output>
          </div>
          <section class="live-instructor-nmb" aria-labelledby="live-instructor-nmb-heading">
            <h3 id="live-instructor-nmb-heading">ADMINISTRATIVE SETUP · NMB TARGET</h3>
            <p>Instructor shortcut to set the block level. Not a student action and not scoreable. The engine equilibrates the single NMB state.</p>
            <div class="live-nmb-presets" role="group" aria-label="Administrative TOF ratio presets">
              ${['0', '0.25', '0.50', '0.70', '0.90', '1'].map((target) => `<button type="button" data-nmb-target="${target}">${target}</button>`).join('')}
            </div>
            <div class="live-nmb-custom">
              <label class="live-field" for="live-instructor-nmb-custom"><span>Custom target ratio · 0 to 1</span><input id="live-instructor-nmb-custom" type="number" value="0.70" min="0" max="1" step="0.01"></label>
              <button id="live-instructor-nmb-apply" type="button">APPLY TARGET</button>
            </div>
            <dl id="live-instructor-nmb-readback" class="live-nmb-readback">
              <div><dt>Target ratio</dt><dd id="live-nmb-target-ratio">—</dd></div>
              <div><dt>Actual ratio</dt><dd id="live-nmb-actual-ratio">—</dd></div>
              <div><dt>Actual TOF count</dt><dd id="live-nmb-tof-count">— / 4</dd></div>
              <div><dt>Effective blockade</dt><dd id="live-nmb-blockade">—</dd></div>
              <div><dt>Dominant source</dt><dd id="live-nmb-source">None</dd></div>
              <div><dt>Target status</dt><dd id="live-nmb-equilibrium">NO TARGET</dd></div>
            </dl>
          </section>
        </section>`;
}

const RUBRIC_SOURCE_LABELS = Object.freeze({
  ENGINE_OBSERVABLE: 'ENGINE OBSERVABLE',
  INSTRUCTOR_OBSERVED: 'INSTRUCTOR OBSERVED',
  UNSCOREABLE: 'UNSCOREABLE',
});

export function renderRubricItemMarkup(item = {}) {
  const source = RUBRIC_SOURCE_LABELS[item.scoringSource] ?? String(item.scoringSource ?? 'UNKNOWN');
  const status = String(item.status ?? 'pending').replaceAll('_', ' ').toUpperCase();
  const points = item.points === null || item.points === undefined ? '—' : `${item.points} / 2`;
  const evidence = item.evidence
    ? `Engine evidence · ${JSON.stringify(item.evidence)}`
    : (item.scoringSource === 'INSTRUCTOR_OBSERVED' && Number.isFinite(item.updatedAtSec)
      ? `Supporting trace — instructor scored at ${formatTime(item.updatedAtSec)}`
      : 'Evidence pending.');
  const scoreControls = item.scoringSource === 'INSTRUCTOR_OBSERVED' ? `
    <div class="live-rubric-score-controls" role="group" aria-label="Score item ${escapeHtml(item.displayNumber)}">
      <button type="button" data-rubric-item="${escapeHtml(item.id)}" data-rubric-points="2" aria-pressed="${item.points === 2}" aria-label="Score item ${escapeHtml(item.displayNumber)} performed, 2 points">2 · PERFORMED</button>
      <button type="button" data-rubric-item="${escapeHtml(item.id)}" data-rubric-points="1" aria-pressed="${item.points === 1}" aria-label="Score item ${escapeHtml(item.displayNumber)} partial, 1 point">1 · PARTIAL</button>
      <button type="button" data-rubric-item="${escapeHtml(item.id)}" data-rubric-points="0" aria-pressed="${item.points === 0}" aria-label="Score item ${escapeHtml(item.displayNumber)} not performed, 0 points">0 · NOT PERFORMED</button>
    </div>
    <label class="live-rubric-note"><span>Instructor note (optional)</span><input type="text" data-rubric-note="${escapeHtml(item.id)}" value="${escapeHtml(item.note ?? '')}" maxlength="500"></label>` : '';
  return `
    <li id="live-rubric-item-${escapeHtml(item.id)}" class="live-rubric-item" data-source="${escapeHtml(item.scoringSource)}" tabindex="-1">
      <div class="live-rubric-item-heading">
        <span class="live-rubric-number">${escapeHtml(item.displayNumber ?? '—')}${item.critical ? ' *' : ''}</span>
        <span class="live-rubric-source">${escapeHtml(source)}</span>
        <span class="live-rubric-points">${escapeHtml(points)} · ${escapeHtml(status)}</span>
      </div>
      <p class="live-rubric-literal">${escapeHtml(item.text ?? '')}</p>
      <p class="live-rubric-evidence">${escapeHtml(evidence)}</p>
      ${scoreControls}
    </li>`;
}

function printableJson(value) {
  const serialized = JSON.stringify(value, null, 2);
  return serialized === undefined ? '' : serialized;
}

function printSourceLabel(source) {
  return RUBRIC_SOURCE_LABELS[source] ?? String(source ?? 'UNKNOWN').replaceAll('_', ' ');
}

function renderPrintRecordTable({ title, className, records, columns }) {
  const safeRecords = Array.isArray(records) ? records : [];
  const rows = safeRecords.length === 0
    ? `<tr><td colspan="${columns.length + 2}">None</td></tr>`
    : safeRecords.map((record, index) => `
      <tr>
        <td>${index + 1}</td>
        ${columns.map(({ key, label }) => `<td data-label="${escapeHtml(label)}">${escapeHtml(record?.[key] ?? '—')}</td>`).join('')}
        <td data-label="Complete record"><pre>${escapeHtml(printableJson(record))}</pre></td>
      </tr>`).join('');
  return `
    <section class="live-print-appendix ${escapeHtml(className)}">
      <h2>${escapeHtml(title)}</h2>
      <table>
        <thead><tr><th scope="col">#</th>${columns.map(({ label }) => `<th scope="col">${escapeHtml(label)}</th>`).join('')}<th scope="col">Complete record</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </section>`;
}

export function renderPrintableRubric({ debrief, rubricMetadata, identity = {} } = {}) {
  const result = debrief?.rubricResult;
  if (!result || !Array.isArray(result.items)) {
    throw new TypeError('A finalized rubric debrief is required for printing');
  }
  if (!rubricMetadata || result.rubricId !== rubricMetadata.id) {
    throw new RangeError('Rubric print metadata does not match the finalized debrief');
  }

  const percent = Number(result.percentage);
  const formattedPercent = Number.isFinite(percent) ? `${percent.toFixed(1)}%` : '—';
  const itemById = new Map(result.items.map((item) => [item.id, item]));
  const omitted = (result.criticalItemsOmitted ?? [])
    .map((itemId) => itemById.get(itemId))
    .filter(Boolean);
  const omittedMarkup = omitted.length === 0
    ? '<p>None</p>'
    : `<ul>${omitted.map((item) => `<li>${escapeHtml(item.displayNumber)} · ${escapeHtml(item.text)}</li>`).join('')}</ul>`;
  const rubricRows = result.items.map((item) => {
    const points = Number(item.points);
    const awarded = (value) => points === value
      ? '<strong class="live-print-awarded">AWARDED</strong>'
      : '<span aria-label="Not awarded">—</span>';
    const status = String(item.status ?? '').replaceAll('_', ' ').toUpperCase();
    const evidence = item.evidence === null || item.evidence === undefined
      ? 'None'
      : `<pre>${escapeHtml(printableJson(item.evidence))}</pre>`;
    const consequence = item.observedConsequence === null || item.observedConsequence === undefined
      ? ''
      : `<div><strong>Observed consequence</strong><pre>${escapeHtml(printableJson(item.observedConsequence))}</pre></div>`;
    return `
      <tr class="live-print-rubric-row">
        <th scope="row">${escapeHtml(item.displayNumber ?? '—')}</th>
        <td><span class="live-print-critical">${item.critical ? 'CRITICAL' : 'NON-CRITICAL'}</span><div>${escapeHtml(item.text ?? '')}</div></td>
        <td>${escapeHtml(printSourceLabel(item.scoringSource))}</td>
        <td class="live-print-scale-cell">${awarded(2)}</td>
        <td class="live-print-scale-cell">${awarded(1)}</td>
        <td class="live-print-scale-cell">${awarded(0)}</td>
        <td><strong>${escapeHtml(points)} / 2 · ${escapeHtml(status)}</strong><div>Note: ${escapeHtml(item.note || 'None')}</div><div><strong>Evidence</strong>${evidence}</div>${consequence}</td>
      </tr>`;
  }).join('');
  const denominatorWarning = (rubricMetadata.discrepancies ?? [])
    .find(({ code }) => code === 'SOURCE_DENOMINATOR_MISMATCH');
  const warningMarkup = denominatorWarning
    ? `<p class="live-print-source-warning">Source header /${escapeHtml(rubricMetadata.sourceHeaderDenominator)}; encoded rubric ${escapeHtml(rubricMetadata.computedMaxPoints)} points across ${escapeHtml(rubricMetadata.sourceFootnoteScoredItems)} rows.</p>`
    : '';
  const passRule = `Passing requires at least ${escapeHtml(rubricMetadata.passRule?.minimumPercent ?? 85)}% overall AND every critical item performed (2 points).`;

  return `
    <article class="live-rubric-print-report" aria-labelledby="live-print-rubric-title">
      <p class="live-print-education-fence">Educational simulation. Not for clinical use.</p>
      <header class="live-print-header">
        <p>${escapeHtml(rubricMetadata.course)}</p>
        <h1 id="live-print-rubric-title">${escapeHtml(rubricMetadata.title)}</h1>
        <p>Rubric ID: ${escapeHtml(rubricMetadata.id)}</p>
        <p>Source: ${escapeHtml(rubricMetadata.sourceFile)}</p>
        ${warningMarkup}
      </header>
      <dl class="live-print-identity">
        <div><dt>Student</dt><dd id="live-print-student">${escapeHtml(identity.student ?? '')}</dd></div>
        <div><dt>Evaluator</dt><dd id="live-print-evaluator">${escapeHtml(identity.evaluator ?? '')}</dd></div>
        <div><dt>Date</dt><dd id="live-print-date">${escapeHtml(identity.date ?? '')}</dd></div>
      </dl>
      <section class="live-print-outcome" aria-label="Final rubric result">
        <p>FINAL RESULT</p><strong>${escapeHtml(result.outcome)}</strong>
        <span>${escapeHtml(result.rawPoints)} / ${escapeHtml(result.maxPoints)} · ${escapeHtml(formattedPercent)}</span>
      </section>
      <section class="live-print-omitted"><h2>Omitted critical items</h2>${omittedMarkup}</section>
      <section class="live-print-rubric-table-section">
        <h2>Scored rubric</h2>
        <table class="live-print-rubric-table">
          <thead><tr><th scope="col">Item</th><th scope="col">Literal criterion</th><th scope="col">Source</th><th scope="col">2 · PERFORMED</th><th scope="col">1 · PARTIAL</th><th scope="col">0 · NOT PERFORMED</th><th scope="col">Award / note / evidence</th></tr></thead>
          <tbody>${rubricRows}</tbody>
        </table>
      </section>
      <p class="live-print-pass-rule">${passRule}</p>
      ${warningMarkup}
      ${renderPrintRecordTable({
        title: 'Action timeline', className: 'live-print-actions',
        records: debrief.actionTimeline,
        columns: [{ key: 'tSec', label: 'Simulation second' }, { key: 'source', label: 'Source' }, { key: 'action', label: 'Action' }],
      })}
      ${renderPrintRecordTable({
        title: 'Physiologic trace', className: 'live-print-trace',
        records: debrief.physiologicTrace,
        columns: [{ key: 't', label: 'Simulation second' }],
      })}
      ${renderPrintRecordTable({
        title: 'Violation flags', className: 'live-print-violations',
        records: debrief.violationFlags,
        columns: [{ key: 'tSec', label: 'Simulation second' }, { key: 'displayNumber', label: 'Item' }, { key: 'triggerAction', label: 'Trigger' }],
      })}
      ${renderPrintRecordTable({
        title: 'Administrative actions', className: 'live-print-administrative',
        records: debrief.administrativeActions,
        columns: [{ key: 'tSec', label: 'Simulation second' }, { key: 'source', label: 'Source' }, { key: 'action', label: 'Action' }],
      })}
    </article>`;
}

/* Printable case sections.

   CONFIDENTIALITY: this surface is rendered from an explicit allowlist, never
   from a whole-record JSON dump. renderPrintRecordTable prints each record's
   complete JSON, which is safe for rubric records but NOT for case timeline
   records, since instructor_observation entries carry free-text notes and any
   future record could carry answer-key content. Every field below is named
   deliberately. Do not replace this with a generic record dump.

   Excluded on purpose, proven by test/case-print.test.js:
   - scoringGuidance and redFlags, even for released considerations;
   - unreleased considerations in any form;
   - undiscovered (missed) finding labels and significance, count only;
   - responses to assessment actions the learner never performed;
   - debrief teaching text that was never released. */
const CASE_TIMELINE_PRINT_FIELDS = Object.freeze(['tSec', 'sequence', 'kind', 'source']);
const TRAINING_BRANCH_ID = 'proceed_for_training';

function casePrintRows(records, columns, emptyLabel = 'None') {
  const safe = Array.isArray(records) ? records : [];
  if (safe.length === 0) {
    return `<tr><td colspan="${columns.length + 1}">${escapeHtml(emptyLabel)}</td></tr>`;
  }
  return safe.map((record, index) => `
      <tr>
        <td>${index + 1}</td>
        ${columns.map(({ key, label, fallback = '—' }) => `<td data-label="${escapeHtml(label)}">${escapeHtml(record?.[key] ?? fallback)}</td>`).join('')}
      </tr>`).join('');
}

function casePrintTable({ title, className, records, columns, emptyLabel }) {
  return `
    <section class="live-print-case-section ${escapeHtml(className)}">
      <h2>${escapeHtml(title)}</h2>
      <table>
        <thead><tr><th scope="col">#</th>${columns.map(({ label }) => `<th scope="col">${escapeHtml(label)}</th>`).join('')}</tr></thead>
        <tbody>${casePrintRows(records, columns, emptyLabel)}</tbody>
      </table>
    </section>`;
}

function casePlanSelectionRows(selections) {
  const entries = selections && typeof selections === 'object' ? Object.entries(selections) : [];
  if (entries.length === 0) return '<tr><td colspan="2">No plan submitted</td></tr>';
  return entries.map(([field, value]) => `
      <tr>
        <th scope="row">${escapeHtml(field)}</th>
        <td>${escapeHtml(Array.isArray(value) ? value.join(', ') : value)}</td>
      </tr>`).join('');
}

export function renderPrintableCase({ debrief, identity = {} } = {}) {
  const result = debrief?.caseResult;
  if (!result || typeof result !== 'object' || !result.assessment || !result.plan) {
    throw new TypeError('A finalized case debrief is required for printing');
  }

  const deferred = result.outcome === 'appropriately_deferred';
  const timeline = Array.isArray(result.eventTimeline) ? result.eventTimeline : [];
  const trainingActivated = timeline.some((entry) => (
    entry?.kind === 'case_flow_branch_activated'
    && typeof entry.branchId === 'string'
    && (entry.branchId === TRAINING_BRANCH_ID || entry.branchId.includes('training'))
  ));

  const outcomeLabel = deferred ? 'APPROPRIATELY DEFERRED' : 'COMPLETED';
  const deferredBanner = deferred
    ? '<p class="live-print-case-deferred">This case was appropriately deferred. Declining to proceed was the correct clinical disposition and is scored as a successful outcome.</p>'
    : '';
  const trainingBanner = trainingActivated
    ? '<p class="live-print-case-training">TRAINING-ONLY BRANCH. An instructor selected an educational counterfactual so the trainee could practice downstream management. This branch is NOT the recommended clinical disposition for this patient and must not be read as endorsing proceeding.</p>'
    : '';

  const missedCount = Array.isArray(result.assessment.missedFindings)
    ? result.assessment.missedFindings.length
    : 0;
  // Count only: naming a missed finding would print the answer key.
  const missedMarkup = `<p class="live-print-case-missed">Findings not discovered: ${escapeHtml(missedCount)}</p>`;

  const findingsSubmission = result.assessment.findingsSubmission;
  const submissionNotes = findingsSubmission?.notes
    ? `<p><strong>Learner summary</strong> ${escapeHtml(findingsSubmission.notes)}</p>`
    : '';

  return `
    <article class="live-case-print-report" aria-labelledby="live-print-case-title">
      <p class="live-print-education-fence">Educational simulation. Not for clinical use.</p>
      <header class="live-print-header">
        <h1 id="live-print-case-title">Preanesthesia Case Record</h1>
        <p>Case ID: ${escapeHtml(result.caseId)}</p>
        <p>Finalized at simulation second ${escapeHtml(result.finalizedAtSec)}</p>
      </header>
      <dl class="live-print-identity">
        <div><dt>Student</dt><dd>${escapeHtml(identity.student ?? '')}</dd></div>
        <div><dt>Evaluator</dt><dd>${escapeHtml(identity.evaluator ?? '')}</dd></div>
        <div><dt>Date</dt><dd>${escapeHtml(identity.date ?? '')}</dd></div>
      </dl>
      <section class="live-print-case-outcome" aria-label="Case outcome">
        <p>CASE OUTCOME</p><strong>${escapeHtml(outcomeLabel)}</strong>
        ${deferredBanner}
        ${trainingBanner}
      </section>
      ${casePrintTable({
        title: 'Assessment', className: 'live-print-case-assessment',
        records: result.assessment.actions,
        columns: [
          { key: 'tSec', label: 'Simulation second' },
          { key: 'stage', label: 'Stage' },
          { key: 'domain', label: 'Domain' },
          { key: 'prompt', label: 'Assessment performed' },
        ],
        emptyLabel: 'No assessment actions performed',
      })}
      ${casePrintTable({
        title: 'Findings discovered', className: 'live-print-case-findings',
        records: result.assessment.discoveredFindings,
        columns: [
          { key: 'learnerLabel', label: 'Finding' },
          { key: 'significance', label: 'Significance' },
        ],
        emptyLabel: 'No findings discovered',
      })}
      ${missedMarkup}
      ${submissionNotes}
      <section class="live-print-case-section live-print-case-plan">
        <h2>Anesthetic Plan</h2>
        <table><tbody>${casePlanSelectionRows(result.plan.selections)}</tbody></table>
        <p><strong>Rationale</strong> ${escapeHtml(result.plan.rationale || 'None recorded')}</p>
      </section>
      ${casePrintTable({
        title: 'Plan scoring', className: 'live-print-case-rules',
        records: result.plan.ruleResults,
        columns: [
          { key: 'id', label: 'Rule' },
          { key: 'status', label: 'Status' },
          { key: 'points', label: 'Points' },
        ],
        emptyLabel: 'No plan rules evaluated',
      })}
      ${casePrintTable({
        title: 'Event Timeline', className: 'live-print-case-timeline',
        records: timeline.map((entry) => Object.fromEntries(
          CASE_TIMELINE_PRINT_FIELDS.map((field) => [field, entry?.[field]]),
        )),
        columns: [
          { key: 'tSec', label: 'Simulation second' },
          { key: 'sequence', label: 'Seq' },
          { key: 'kind', label: 'Event' },
          { key: 'source', label: 'Source' },
        ],
        emptyLabel: 'No case events recorded',
      })}
      ${casePrintTable({
        title: 'Instructor Observations', className: 'live-print-case-observations',
        records: result.instructorObservations,
        columns: [
          { key: 'considerationId', label: 'Consideration' },
          { key: 'status', label: 'Status' },
          { key: 'note', label: 'Instructor note', fallback: '' },
        ],
        emptyLabel: 'No instructor observations recorded',
      })}
      ${casePrintTable({
        title: 'Released Teaching Feedback', className: 'live-print-case-feedback',
        records: result.releasedFeedback,
        columns: [
          { key: 'title', label: 'Topic' },
          { key: 'consideration', label: 'Teaching point' },
          { key: 'expectedResponse', label: 'Expected response' },
        ],
        emptyLabel: 'No teaching feedback released',
      })}
    </article>`;
}

function casePrintIdentity(documentRoot) {
  return {
    student: documentRoot?.getElementById?.('live-case-student')?.value ?? '',
    evaluator: documentRoot?.getElementById?.('live-case-evaluator')?.value ?? '',
    date: documentRoot?.getElementById?.('live-case-date')?.value ?? '',
  };
}

function setCasePrintStatus(documentRoot, message) {
  const status = documentRoot?.getElementById?.('live-case-print-status');
  if (status) status.textContent = message;
}

// Wires renderPrintableCase into a reachable instructor action, mirroring
// runRubricPrintAction. Refuses unless the case is finalized (so the debrief
// exists and is complete). The rendered markup is the scrubbed student record;
// confidentiality is proven in test/case-print.test.js and
// test/case-print-wiring.test.js.
export function runCasePrintAction({
  runner: liveRunner,
  documentRoot,
  printImpl = () => globalThis.print?.(),
} = {}) {
  if (!liveRunner?.isCaseFinalized?.()) {
    setCasePrintStatus(documentRoot, 'Finalize the case debrief before printing.');
    return { ok: false, reason: 'CASE_NOT_FINALIZED' };
  }
  const printDocument = documentRoot?.getElementById?.('live-case-print-document');
  if (!printDocument) return { ok: false, reason: 'CASE_PRINT_DOCUMENT_UNAVAILABLE' };
  // buildDebrief() composes rubric + case; it throws if a rubric is loaded but
  // not finalized. Degrade gracefully rather than letting the click handler
  // throw (broken button + console error).
  let debrief;
  try {
    debrief = liveRunner.buildDebrief();
  } catch (error) {
    const reason = error?.code ?? 'CASE_DEBRIEF_BUILD_FAILED';
    setCasePrintStatus(documentRoot, `Cannot print yet: ${reason}.`);
    return { ok: false, reason };
  }
  if (!debrief?.caseResult) return { ok: false, reason: 'CASE_DEBRIEF_UNAVAILABLE' };
  const markup = renderPrintableCase({ debrief, identity: casePrintIdentity(documentRoot) });
  printDocument.innerHTML = markup;
  printDocument.hidden = false;
  setCasePrintStatus(documentRoot, 'Finalized case record ready.');
  printImpl();
  return { ok: true, caseId: debrief.caseResult.caseId };
}

function rubricPrintIdentity(documentRoot) {
  return {
    student: documentRoot?.getElementById?.('live-rubric-student')?.value ?? '',
    evaluator: documentRoot?.getElementById?.('live-rubric-evaluator')?.value ?? '',
    date: documentRoot?.getElementById?.('live-rubric-date')?.value ?? '',
  };
}

export function resetRubricPrintState(documentRoot) {
  for (const id of ['live-rubric-student', 'live-rubric-evaluator', 'live-rubric-date']) {
    const input = documentRoot?.getElementById?.(id);
    if (input) input.value = '';
  }
  const status = documentRoot?.getElementById?.('live-rubric-print-status');
  if (status) status.textContent = 'Finalize the rubric to prepare its print document.';
  const printDocument = documentRoot?.getElementById?.('live-rubric-print-document');
  if (printDocument) {
    preparedRubricPrintState.delete(printDocument);
    if (printDocument.dataset) {
      delete printDocument.dataset.rubricPrintPrepared;
      delete printDocument.dataset.rubricPrintId;
    }
    printDocument.innerHTML = '';
    printDocument.hidden = true;
  }
}

function validatedRubricPrintContext({
  runner: liveRunner,
  debrief,
  documentRoot,
} = {}) {
  if (!liveRunner?.isRubricFinalized?.() || !debrief?.rubricResult) {
    return { ok: false, reason: 'RUBRIC_NOT_FINALIZED' };
  }
  const rubricMetadata = liveRunner.getRubricPrintMetadata();
  if (!rubricMetadata) return { ok: false, reason: 'RUBRIC_METADATA_UNAVAILABLE' };
  if (debrief.rubricResult.rubricId !== rubricMetadata.id) {
    throw new RangeError('Rubric print metadata does not match the finalized debrief');
  }
  const printDocument = documentRoot?.getElementById?.('live-rubric-print-document');
  if (!printDocument) return { ok: false, reason: 'PRINT_DOCUMENT_UNAVAILABLE' };
  return {
    ok: true, liveRunner, debrief, documentRoot, rubricMetadata, printDocument,
  };
}

function setRubricPrintStatus(documentRoot, message) {
  const status = documentRoot?.getElementById?.('live-rubric-print-status');
  if (status) status.textContent = message;
}

function updatePreparedRubricIdentity(printDocument, identity) {
  const entries = [
    ['#live-print-student', identity.student],
    ['#live-print-evaluator', identity.evaluator],
    ['#live-print-date', identity.date],
  ];
  const nodes = entries.map(([selector]) => printDocument.querySelector?.(selector) ?? null);
  if (nodes.some((node) => node === null)) return false;
  nodes.forEach((node, index) => { node.textContent = entries[index][1]; });
  return true;
}

function writeFinalizedRubricPrint(context) {
  const {
    debrief, documentRoot, rubricMetadata, printDocument,
  } = context;
  const markup = renderPrintableRubric({
    debrief,
    rubricMetadata,
    identity: rubricPrintIdentity(documentRoot),
  });
  printDocument.innerHTML = markup;
  printDocument.hidden = false;
  if (printDocument.dataset) {
    printDocument.dataset.rubricPrintPrepared = 'true';
    printDocument.dataset.rubricPrintId = rubricMetadata.id;
  }
  preparedRubricPrintState.set(printDocument, {
    debrief,
    rubricId: rubricMetadata.id,
  });
  setRubricPrintStatus(documentRoot, 'Finalized rubric print document prepared.');
  return { ok: true, reused: false, markup, rubricMetadata };
}

export function prepareFinalizedRubricPrint(options = {}) {
  const context = validatedRubricPrintContext(options);
  return context.ok ? writeFinalizedRubricPrint(context) : context;
}

export function runRubricPrintAction({
  runner: liveRunner,
  debrief,
  documentRoot,
  printImpl = () => globalThis.print?.(),
} = {}) {
  const context = validatedRubricPrintContext({
    runner: liveRunner, debrief, documentRoot,
  });
  if (!context.ok) return context;
  const { printDocument, rubricMetadata } = context;
  const preparedState = preparedRubricPrintState.get(printDocument);
  const markerMatches = printDocument.dataset?.rubricPrintPrepared === 'true'
    && printDocument.dataset?.rubricPrintId === rubricMetadata.id;
  const stateMatches = preparedState?.debrief === debrief
    && preparedState?.rubricId === rubricMetadata.id;
  let prepared;
  if (markerMatches && stateMatches && updatePreparedRubricIdentity(
    printDocument,
    rubricPrintIdentity(documentRoot),
  )) {
    setRubricPrintStatus(documentRoot, 'Finalized rubric print document ready.');
    prepared = { ok: true, reused: true, rubricMetadata };
  } else {
    prepared = writeFinalizedRubricPrint(context);
  }
  printImpl();
  return prepared;
}

export function renderRubricConsoleShell() {
  return `
    <aside class="live-panel live-rubric-panel" aria-labelledby="live-rubric-heading">
      <div class="live-rubric-header">
        <div><p class="live-eyebrow">LIVE ASSESSMENT</p><h2 id="live-rubric-heading">Carson-Newman rubric</h2></div>
        <span class="live-rubric-legend">* CRITICAL</span>
      </div>
      <div class="live-rubric-panel-scroll">
      <label class="live-field" for="live-rubric-scenario"><span>Approved scenario</span>
        <select id="live-rubric-scenario">${RUBRIC_SCENARIOS.map(({ id, label }) => `<option value="${id}">${escapeHtml(label)}</option>`).join('')}${TEACHING_CASES.map(({ id, label }) => `<option value="${id}">${escapeHtml(label)}</option>`).join('')}</select>
      </label>
      <button id="live-rubric-load" type="button" class="live-primary">LOAD SCENARIO</button>
      <output id="live-rubric-load-status" class="live-rubric-inline-status" aria-live="polite">No rubric scenario loaded.</output>

      <p class="live-help">Each scenario lives on a Mock OR patient labeled CN Rubric (p51 to p56). Loading here opens that patient with its chart and care plan; picking the patient from the schedule does the same.</p>
      <p class="live-help">The neuromuscular block shortcut moved to RUN THE PATIENT, under AIRWAY + DRUGS.</p>

      <section class="live-rubric-summary-section" aria-labelledby="live-rubric-summary-heading">
        <h3 id="live-rubric-summary-heading">Rubric summary</h3>
        <div id="live-rubric-summary" class="live-rubric-summary"><strong>NO RUBRIC</strong><span>Load an approved scenario to begin scoring.</span></div>
        <p id="live-rubric-source-warning" class="live-rubric-warning" role="alert" hidden></p>
      </section>
      <fieldset class="live-rubric-print-prep">
        <legend>Printable evaluation record</legend>
        <div class="live-rubric-print-fields">
          <label class="live-field" for="live-rubric-student"><span>Student</span><input id="live-rubric-student" type="text" autocomplete="name" maxlength="120"></label>
          <label class="live-field" for="live-rubric-evaluator"><span>Evaluator</span><input id="live-rubric-evaluator" type="text" autocomplete="name" maxlength="120"></label>
          <label class="live-field" for="live-rubric-date"><span>Date</span><input id="live-rubric-date" type="date"></label>
        </div>
        <output id="live-rubric-print-status" class="live-rubric-inline-status" aria-live="polite">Finalize the rubric to prepare its print document.</output>
      </fieldset>
      <section class="live-rubric-flag-section" aria-labelledby="live-rubric-flags-heading">
        <h3 id="live-rubric-flags-heading">Exact-text violation flags</h3>
        <ul id="live-rubric-flags" class="live-rubric-flags"><li>No violation flags.</li></ul>
      </section>
      <ol id="live-rubric-items" class="live-rubric-items" aria-label="Live literal rubric items"><li class="live-empty">Load an approved scenario to view literal rubric rows.</li></ol>
      <output id="live-rubric-finalization-status" class="live-rubric-finalization-status" aria-live="polite">Finalization unavailable until a rubric scenario is loaded.</output>
      <div class="live-rubric-actions">
        <button id="live-rubric-finalize" type="button" class="live-primary" disabled>FINALIZE DEBRIEF</button>
        <button id="live-rubric-print" type="button" disabled>PRINT RUBRIC</button>
      </div>
      </div>
    </aside>`;
}

export function applyInstructorRubricScore(liveRunner, { itemId, points, note = '' }) {
  return liveRunner.setInstructorScore({ itemId, points, note });
}

export function applyInstructorNmbTarget(liveRunner, value) {
  const targetTofRatio = Number(value);
  if (!Number.isFinite(targetTofRatio) || targetTofRatio < 0 || targetTofRatio > 1) {
    throw new RangeError('Administrative TOF target must be between 0 and 1');
  }
  return liveRunner.setInstructorNmbTarget({ targetTofRatio });
}

export function finalizeRubricDebrief(liveRunner, { pauseOnSuccess = false } = {}) {
  const finalized = liveRunner.finalizeRubric();
  if (!finalized.ok) return finalized;
  if (pauseOnSuccess) liveRunner.pause();
  return { ok: true, finalized, debrief: liveRunner.buildDebrief() };
}

function systemPrefersReducedMotion() {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
}

export function focusPendingRubricItem(documentRoot, itemId, {
  prefersReducedMotion = systemPrefersReducedMotion(),
} = {}) {
  if (!itemId) return null;
  const row = documentRoot?.getElementById?.(`live-rubric-item-${itemId}`) ?? null;
  if (!row) return null;
  row.scrollIntoView?.({
    block: 'center', behavior: prefersReducedMotion ? 'auto' : 'smooth',
  });
  const score = row.querySelector?.('[data-rubric-points]') ?? null;
  (score ?? row).focus?.();
  return row;
}

export function runRubricFinalizationAction({
  runner: liveRunner,
  documentRoot,
  onPending = () => {},
  onFinalized = () => {},
} = {}) {
  const result = finalizeRubricDebrief(liveRunner, { pauseOnSuccess: true });
  if (!result.ok) {
    focusPendingRubricItem(documentRoot, result.pendingItemIds?.[0]);
    onPending(result);
    return result;
  }
  onFinalized(result);
  return result;
}

const FINALIZED_CONSOLE_ALLOWED_CONTROL_IDS = new Set([
  'live-close',
  'live-open-display',
  'live-open-student',
  'live-rubric-print',
  'live-export',
  'live-rubric-scenario',
  'live-rubric-load',
  'live-reset',
  'live-rubric-student',
  'live-rubric-evaluator',
  'live-rubric-date',
]);

export function setRubricConsoleReadOnly(rootElement, readOnly) {
  const controls = rootElement?.querySelectorAll?.('button, input, select, textarea') ?? [];
  for (const control of controls) {
    if (FINALIZED_CONSOLE_ALLOWED_CONTROL_IDS.has(control.id)) continue;
    if (readOnly) {
      if (!Object.hasOwn(control.dataset, 'rubricLockPriorDisabled')) {
        control.dataset.rubricLockPriorDisabled = control.disabled ? 'true' : 'false';
      }
      control.disabled = true;
    } else if (Object.hasOwn(control.dataset, 'rubricLockPriorDisabled')) {
      control.disabled = control.dataset.rubricLockPriorDisabled === 'true';
      delete control.dataset.rubricLockPriorDisabled;
    }
  }
  if (rootElement?.dataset) rootElement.dataset.rubricReadOnly = String(readOnly);
}

export function applyFinalizedConsoleLock({ rootElement, runner: activeRunner } = {}) {
  if (!activeRunner?.isRubricFinalized?.()) return false;
  setRubricConsoleReadOnly(rootElement, true);
  return true;
}

export function bindRubricActionControls({
  rootElement,
  getRunner,
  onScore = () => {},
  onNmb = () => {},
  onError = () => {},
} = {}) {
  const runNmbTarget = (value) => {
    try {
      const status = applyInstructorNmbTarget(getRunner(), value);
      onNmb(status);
    } catch (error) {
      onError(error);
    }
  };

  rootElement?.querySelector?.('#live-rubric-items')?.addEventListener('click', (event) => {
    const scoreButton = event.target?.closest?.('[data-rubric-points]');
    if (!scoreButton) return;
    const itemId = scoreButton.dataset.rubricItem;
    const points = Number(scoreButton.dataset.rubricPoints);
    const note = [...(rootElement.querySelectorAll?.('[data-rubric-note]') ?? [])]
      .find((input) => input.dataset.rubricNote === itemId)?.value ?? '';
    try {
      const scored = applyInstructorRubricScore(getRunner(), { itemId, points, note });
      onScore(scored);
    } catch (error) {
      onError(error);
    }
  });

  for (const button of rootElement?.querySelectorAll?.('[data-nmb-target]') ?? []) {
    button.addEventListener('click', () => runNmbTarget(button.dataset.nmbTarget));
  }
  rootElement?.querySelector?.('#live-instructor-nmb-apply')?.addEventListener('click', () => {
    runNmbTarget(rootElement.querySelector?.('#live-instructor-nmb-custom')?.value);
  });
}

// The instructor console's scenario list is the classic content set's. A build set to another content set (data/world/pilot.json)
// must not request those files, so the load is refused in plain words before anything is fetched.
async function requireClassicContentSet() {
  const set = await contentSet();
  if (set.id !== 'legacy') throw new Error('This scenario belongs to the classic content set, which is not part of this build.');
}

export async function loadRubricScenarioAssets(liveRunner, scenarioId, fetchImpl = globalThis.fetch) {
  await requireClassicContentSet();
  const assets = RUBRIC_SCENARIO_ASSETS[scenarioId];
  if (!assets) throw new RangeError(`Unknown rubric scenario: ${scenarioId}`);
  if (typeof fetchImpl !== 'function') throw new TypeError('fetch implementation is required');
  const [scenarioResponse, rubricResponse] = await Promise.all([
    fetchImpl(assets.scenarioUrl),
    fetchImpl(assets.rubricUrl),
  ]);
  if (!scenarioResponse.ok || !rubricResponse.ok) {
    throw new Error(`Scenario assets unavailable (${scenarioResponse.status}/${rubricResponse.status})`);
  }
  const [scenario, rubric] = await Promise.all([
    scenarioResponse.json(),
    rubricResponse.json(),
  ]);
  const loaded = liveRunner.loadRubricScenario({ scenario, rubric });
  return { scenario, rubric, loaded };
}

export async function loadSelectedScenarioAssets(liveRunner, scenarioId, fetchImpl = globalThis.fetch) {
  await requireClassicContentSet();
  const caseAssets = TEACHING_CASE_ASSETS[scenarioId];
  if (!caseAssets) return loadRubricScenarioAssets(liveRunner, scenarioId, fetchImpl);
  if (typeof fetchImpl !== 'function') throw new TypeError('fetch implementation is required');
  const scenarioResponse = await fetchImpl(caseAssets.scenarioUrl);
  const rubricResponse = caseAssets.rubricUrl ? await fetchImpl(caseAssets.rubricUrl) : null;
  if (!scenarioResponse.ok || (rubricResponse !== null && !rubricResponse.ok)) {
    throw new Error(`Scenario assets unavailable (${scenarioResponse.status}/${rubricResponse?.status ?? '-'})`);
  }
  const scenario = await scenarioResponse.json();
  const rubric = rubricResponse === null ? null : await rubricResponse.json();
  const loaded = liveRunner.loadCaseScenario({ scenario, rubric });
  return { scenario, rubric, loaded };
}

function renderShell() {
  view.innerHTML = `
    <div class="live-education-fence" role="note">Educational simulation. Not for clinical use.</div>
    <header class="live-sim-header">
      <div>
        <p class="live-eyebrow">INSTRUCTOR CONSOLE</p>
        <h1>Live Anesthesia Simulation</h1>
        <p id="live-case-state" class="live-case-state">READY · 1×</p>
      </div>
      <div class="live-header-actions">
        <output id="live-sim-clock" class="live-sim-clock" aria-label="Simulation time">00:00</output>
        <button id="live-start" type="button" class="live-primary">START</button>
        <button id="live-pause" type="button">PAUSE</button>
        <button id="live-reset" type="button" class="live-danger-outline">RESET</button>
        <label class="live-field live-speed-field" for="live-speed"><span>Speed</span>
          <select id="live-speed"><option value="1">1×</option><option value="5">5×</option><option value="20">20×</option><option value="100">100×</option></select>
        </label>
      </div>
      <div class="live-header-actions live-header-links">
        <button id="live-open-display" type="button">OPEN DISPLAY</button>
        <button id="live-open-student" type="button">OPEN STUDENT SCREEN</button>
        <button id="live-export" type="button">END CASE + EXPORT DEBRIEF</button>
        <button id="live-close" type="button" class="live-secondary">BACK TO MAP</button>
      </div>
    </header>

    <div class="live-vitals" aria-label="Current engine-derived vitals">
      <div><span>HR</span><strong id="live-vital-hr">—</strong><small>bpm</small></div>
      <div class="live-vital-bp"><span>BP</span><strong id="live-vital-bp">—</strong><small>mmHg</small></div>
      <div><span>MAP</span><strong id="live-vital-map">—</strong><small>mmHg</small></div>
      <div><span>SpO₂</span><strong id="live-vital-spo2">—</strong><small>%</small></div>
      <div><span>EtCO₂</span><strong id="live-vital-etco2">—</strong><small>mmHg</small></div>
      <div class="live-vital-tof"><span>TOF</span><strong id="live-vital-tof">—</strong><small id="live-vital-tof-ratio">ratio —</small><button id="live-vital-tof-check" type="button" title="Check train of four now">CHECK</button></div>
    </div>

    ${renderOperatorStrip()}

    <div id="live-action-status" class="live-action-status" role="status" aria-live="polite">Controls ready.</div>

    <div class="live-console">
      <div class="live-console-main">
        <nav class="live-tabs" role="tablist" aria-label="Console sections">
          <button type="button" role="tab" data-console-tab="setup" aria-selected="true">1 · SETUP</button>
          <button type="button" role="tab" data-console-tab="run" aria-selected="false">2 · RUN THE PATIENT</button>
          <button type="button" role="tab" data-console-tab="scored" aria-selected="false">OPTIONAL · SCORED CHECK-OFFS</button>
        </nav>

        <div class="live-tab-panel" data-console-panel="setup" role="tabpanel">
          <p class="live-help live-tab-intro">Pick the patient, open the student screen, then press START. The student works through preop on their screen; you can move them ahead from here.</p>
          <div class="live-setup-grid">
            ${renderMockOrPanel()}
            ${renderStudentLinkPanel()}
          </div>
          <div id="live-setup-interview-slot" class="live-setup-interview-slot"></div>
          <details class="live-panel-details">
            <summary>Patient physiology (free play or custom patient)</summary>
        <section class="live-panel" aria-labelledby="live-patient-heading">
          <h2 id="live-patient-heading">Patient setup</h2>
          <p class="live-help">Applying setup rebuilds and resets the verified runner.</p>
          <label class="live-field" for="live-patient-preset"><span>Supported preset</span>
            <select id="live-patient-preset"><option value="">Custom</option>${PATIENT_PRESETS.map((preset) => `<option value="${preset.id}">${escapeHtml(preset.label)}</option>`).join('')}</select>
          </label>
          <form id="live-patient-form" class="live-form-grid" novalidate>
            ${patientFields.map(fieldMarkup).join('')}
            <label class="live-field" for="live-patient-sex"><span>Sex</span><select id="live-patient-sex" name="sex"><option>Male</option><option>Female</option></select></label>
            <button type="submit" class="live-primary live-form-submit">APPLY + RESET PATIENT</button>
          </form>
        </section>
          </details>
        </div>

        <div class="live-tab-panel" data-console-panel="run" role="tabpanel" hidden>
          <p class="live-help live-tab-intro">Booth carries out what the student orders out loud (switch it in the Booth panel). Use these for anything else. A wrong drug can be taken back for 2 minutes.</p>
          <nav class="live-subtabs" aria-label="Patient controls">
            <button type="button" data-run-tab="airway" aria-pressed="true">AIRWAY + DRUGS</button>
            <button type="button" data-run-tab="vent" aria-pressed="false">VENT + VOLATILE</button>
            <button type="button" data-run-tab="regional" aria-pressed="false">LIDOCAINE + LAST</button>
            <button type="button" data-run-tab="events" aria-pressed="false">STIMULUS + MANUAL EVENTS</button>
            <button type="button" data-run-tab="log" aria-pressed="false">RAW EVENT LOG</button>
          </nav>
          <div class="live-run-panel" data-run-panel="airway">
            <button id="live-preoxygenate" type="button" class="live-preox-button">PREOXYGENATE · 100% O₂</button>
        <section class="live-panel" aria-labelledby="live-airway-heading">
          <h2 id="live-airway-heading">Airway + respiratory drive</h2>
          <div class="live-button-row">
            <button type="button" data-airway="mask">MASK</button>
            <button type="button" data-airway="intubated">INTUBATE</button>
            <button type="button" data-airway="extubated">EXTUBATE</button>
          </div>
          <output id="live-intubation-state" class="live-help" aria-live="polite">No intubation attempts.</output>
          <div class="live-button-row">
            <button id="live-mask-ppv" type="button">MASK PPV · 30 SEC</button>
            <button id="live-cricoid-toggle" type="button" aria-pressed="false">APPLY CRICOID</button>
          </div>
          <label class="live-toggle" for="live-forced-apnea">
            <input id="live-forced-apnea" type="checkbox"><span>Forced apnea imposed</span>
          </label>
          <div class="live-drive-grid" aria-label="Engine respiratory drive contributions">
            <span>Forced <strong id="live-drive-forced">—</strong></span>
            <span>Drug <strong id="live-drive-drug">—</strong></span>
            <span>Complication <strong id="live-drive-complication">—</strong></span>
            <span>NMB capability <strong id="live-drive-muscle">—</strong></span>
          </div>
        </section>
        <section id="live-undo-panel" class="live-panel live-undo-panel" aria-labelledby="live-undo-heading">
          <h2 id="live-undo-heading">Pressed the wrong drug?</h2>
          <p class="live-help">Take a dose back within 2 minutes of sim time. It comes out of the patient as if it was never pushed. Reversal agents cannot be taken back.</p>
          <ol id="live-undo-list" class="live-undo-list"><li class="live-undo-empty">No recent doses.</li></ol>
        </section>
        <section class="live-panel live-custom-dose" aria-labelledby="live-custom-dose-heading">
          <h2 id="live-custom-dose-heading">Any drug, any dose</h2>
          <form id="live-custom-dose-form" class="live-custom-dose-form" novalidate>
            <label class="live-field"><span>Drug</span><select name="drug">${ENGINE_DRUGS.map((name) => `<option value="${name}">${name}</option>`).join('')}</select></label>
            <label class="live-field"><span>Dose</span><input name="amount" type="number" min="0" step="any" value="" placeholder="100" required></label>
            <label class="live-field"><span>Unit</span><select name="unit"><option value="mg">mg</option><option value="mcg">mcg</option><option value="mg/kg">mg/kg</option><option value="mcg/kg">mcg/kg</option></select></label>
            <button type="submit" class="live-primary">GIVE</button>
          </form>
        </section>
        <section id="live-fluids-panel" class="live-panel live-fluids-panel" aria-labelledby="live-fluids-heading">
          <h2 id="live-fluids-heading">IV fluids + blood</h2>
          <form id="live-fluid-form" class="live-fluid-form" novalidate>
            <label class="live-field"><span>Fluid</span><select name="type">${Object.entries(FLUID_TYPES).map(([id, fluid]) => `<option value="${id}">${escapeHtml(fluid.label)}</option>`).join('')}</select></label>
            <label class="live-field"><span>Bolus</span><span class="live-input-unit"><input name="volumeMl" type="number" value="500" min="50" max="5000" step="50"><small>mL</small></span></label>
            <label class="live-field"><span>Over</span><span class="live-input-unit"><input name="overMin" type="number" value="10" min="1" max="240" step="1"><small>min</small></span></label>
            <button type="submit" class="live-primary" data-fluid-action="bolus">GIVE BOLUS</button>
            <label class="live-field"><span>Maintenance</span><span class="live-input-unit"><input name="mlPerHr" type="number" value="100" min="0" max="2000" step="10"><small>mL/h</small></span></label>
            <button type="button" data-fluid-action="rate">SET RATE</button>
            <button type="button" class="live-secondary" data-fluid-action="stop">STOP ALL FLUIDS</button>
          </form>
          <output id="live-fluid-status" class="live-help" aria-live="polite">No fluids running. Total in: 0 mL.</output>
        </section>
${renderNmbPanel()}
        ${['Induction', 'Rescue', 'Emergence'].map((group) => `
          <section class="live-panel" aria-labelledby="live-${group.toLowerCase()}-heading">
            <h2 id="live-${group.toLowerCase()}-heading">${group} drugs</h2>
            <div class="live-dose-grid">${drugMarkup(group)}</div>
          </section>`).join('')}
          </div>
          <div class="live-run-panel" data-run-panel="vent" hidden>
        <section class="live-panel" aria-labelledby="live-machine-heading">
          <h2 id="live-machine-heading">Anesthesia machine</h2>
          <form id="live-machine-form" class="live-machine-grid">
            <label class="live-field"><span>Mode</span><select name="mode"><option value="0">Manual/Bag</option><option value="1">VCV</option><option value="2">PCV</option><option value="3">PSV</option></select></label>
            <label class="live-field"><span>TV</span><span class="live-input-unit"><input name="setTidalVolume" type="number" value="500" min="100" max="1200"><small>mL</small></span></label>
            <label class="live-field"><span>RR</span><span class="live-input-unit"><input name="setRespiratoryRate" type="number" value="12" min="1" max="40"><small>/min</small></span></label>
            <label class="live-field"><span>PEEP</span><span class="live-input-unit"><input name="setPeep" type="number" value="5" min="0" max="30"><small>cmH₂O</small></span></label>
            <label class="live-field"><span>PC above PEEP</span><span class="live-input-unit"><input name="setPressureAbovePeep" type="number" value="15" min="1" max="50"><small>cmH₂O</small></span></label>
            <label class="live-field"><span>Pressure support</span><span class="live-input-unit"><input name="setPressureSupport" type="number" value="10" min="0" max="40"><small>cmH₂O</small></span></label>
            <label class="live-field"><span>FiO₂</span><span class="live-input-unit"><input name="setFiO2" type="number" value="1" min="0.21" max="1" step="0.01"><small>fraction</small></span></label>
            <label class="live-field"><span>O₂ flow</span><span class="live-input-unit"><input name="o2FlowLPerMin" type="number" value="2" min="0" max="15" step="0.1"><small>L/min</small></span></label>
            <label class="live-field"><span>Air flow</span><span class="live-input-unit"><input name="airFlowLPerMin" type="number" value="0" min="0" max="15" step="0.1"><small>L/min</small></span></label>
            <label class="live-field"><span>N₂O flow</span><span class="live-input-unit"><input name="n2oFlowLPerMin" type="number" value="0" min="0" max="15" step="0.1"><small>L/min</small></span></label>
            <button type="submit" class="live-primary live-machine-submit">APPLY MACHINE SETTINGS</button>
          </form>
        </section>
        <section id="live-volatile-panel" class="live-panel live-volatile-panel" aria-labelledby="live-volatile-heading">
          <h2 id="live-volatile-heading">Volatile anesthetic</h2>
          <p class="live-help">Select an agent and dial, then apply. End-tidal concentration and MAC remain engine-derived.</p>
          <div class="live-kinetics-toggle" role="group" aria-label="Volatile uptake">
            <span>Uptake</span>
            <button type="button" data-agent-kinetics="physiologic" aria-pressed="true" title="Et rises over minutes and depends on fresh gas flow; washout takes minutes">REALISTIC</button>
            <button type="button" data-agent-kinetics="legacy" aria-pressed="false" title="Et follows the dial within seconds, to show the concept">INSTANT</button>
          </div>
          <div class="live-volatile-agents" role="group" aria-label="Volatile agent">
            <button type="button" data-volatile-agent="Sevoflurane" aria-pressed="true">SEVOFLURANE</button>
            <button type="button" data-volatile-agent="Desflurane" aria-pressed="false">DESFLURANE</button>
            <button type="button" data-volatile-agent="Isoflurane" aria-pressed="false">ISOFLURANE</button>
            <button id="live-volatile-off" type="button">AGENT OFF</button>
          </div>
          <div class="live-volatile-settings">
            <label class="live-field" for="live-volatile-dial"><span>Vaporizer dial</span><span class="live-input-unit"><input id="live-volatile-dial" type="number" value="2" min="0" max="18" step="0.1"><small>%</small></span></label>
            <button id="live-volatile-apply" type="button" class="live-primary">APPLY VOLATILE</button>
          </div>
          <dl class="live-volatile-readback">
            <div><dt>Selected</dt><dd id="live-volatile-current-agent">Sevoflurane</dd></div>
            <div><dt>Dial</dt><dd><span id="live-volatile-current-dial">0.0</span>%</dd></div>
            <div><dt>End tidal</dt><dd><span id="live-volatile-et">0.0</span>%</dd></div>
            <div><dt>MAC</dt><dd id="live-volatile-mac">0.00</dd></div>
          </dl>
        </section>
          </div>
          <div class="live-run-panel" data-run-panel="regional" hidden>
        <section id="live-lidocaine-panel" class="live-panel live-lidocaine-panel" aria-labelledby="live-lidocaine-heading">
          <h2 id="live-lidocaine-heading">Lidocaine</h2>
          <p class="live-help">Systemic and regional doses share one exposure model. Recommended-dose warnings remain advisory for deliberate toxicity exercises.</p>
          <div class="live-lidocaine-iv-grid">
            <button id="live-lidocaine-bolus" type="button" class="live-primary">IV BOLUS · 1.5 MG/KG</button>
            <label class="live-field" for="live-lidocaine-infusion-rate"><span>Infusion rate</span><span class="live-input-unit"><input id="live-lidocaine-infusion-rate" type="number" value="1.5" min="0.1" max="10" step="0.1"><small>mg/kg/hr</small></span></label>
            <button id="live-lidocaine-infusion-start" type="button">START / UPDATE INFUSION</button>
            <button id="live-lidocaine-infusion-stop" type="button" class="live-secondary">STOP INFUSION</button>
          </div>
          <fieldset class="live-regional-fieldset">
            <legend>Regional administration</legend>
            <div class="live-regional-grid">
              <label class="live-field" for="live-lidocaine-route"><span>Route</span><select id="live-lidocaine-route">${LIDOCAINE_ROUTES.map((route) => `<option value="${route.id}">${route.label}</option>`).join('')}</select></label>
              <label class="live-field" for="live-lidocaine-concentration"><span>Concentration</span><span class="live-input-unit"><input id="live-lidocaine-concentration" type="number" value="1.5" min="0.1" max="4" step="0.1" aria-describedby="live-lidocaine-dose-preview live-lidocaine-dose-warning"><small>%</small></span></label>
              <label class="live-field" for="live-lidocaine-volume"><span>Volume</span><span class="live-input-unit"><input id="live-lidocaine-volume" type="number" value="20" min="0.1" max="250" step="0.1" aria-describedby="live-lidocaine-dose-preview live-lidocaine-dose-warning"><small>mL</small></span></label>
              <label class="live-toggle live-regional-epinephrine" for="live-lidocaine-epinephrine"><input id="live-lidocaine-epinephrine" type="checkbox"><span>With epinephrine</span></label>
            </div>
            <output id="live-lidocaine-dose-preview" class="live-dose-calculation" aria-live="polite">300 mg · 4.29 mg/kg · max 300 mg</output>
            <p id="live-lidocaine-dose-warning" class="live-dose-warning" role="alert" hidden></p>
            <button id="live-lidocaine-regional-administer" type="button" class="live-primary">ADMINISTER REGIONAL LIDOCAINE</button>
          </fieldset>
          <dl class="live-readback-grid" aria-label="Current Lidocaine state">
            <div><dt>Total plasma</dt><dd><span id="live-lidocaine-total-level">0.00</span> mcg/mL</dd></div>
            <div><dt>Free plasma</dt><dd><span id="live-lidocaine-free-level">0.00</span> mcg/mL</dd></div>
            <div><dt>Effect site</dt><dd><span id="live-lidocaine-effect-level">0.00</span> mcg/mL</dd></div>
            <div><dt>Cumulative</dt><dd><span id="live-lidocaine-cumulative">0.0</span> mg</dd></div>
            <div><dt>Sensory block</dt><dd id="live-lidocaine-sensory">0%</dd></div>
            <div><dt>Motor block</dt><dd id="live-lidocaine-motor">0%</dd></div>
            <div><dt>Infusion</dt><dd id="live-lidocaine-infusion-state">OFF</dd></div>
            <div><dt>Toxicity</dt><dd id="live-lidocaine-toxicity" data-stage="none">NONE</dd></div>
          </dl>
        </section>
          <section id="live-lipid-panel" class="live-panel" aria-labelledby="live-lipid-heading">
            <h2 id="live-lipid-heading">LAST rescue · 20% lipid</h2>
            <p class="live-help">1.5 mL/kg bolus · 0.25 mL/kg/min infusion · cumulative cap 12 mL/kg.</p>
            <div class="live-rescue-actions">
              <button id="live-lipid-bolus" type="button" class="live-primary">GIVE 1.5 ML/KG BOLUS</button>
              <button id="live-lipid-infusion-start" type="button">START / DOUBLE INFUSION</button>
              <button id="live-lipid-infusion-stop" type="button">STOP INFUSION</button>
            </div>
            <dl class="live-readback-grid live-readback-compact">
              <div><dt>Cumulative</dt><dd><span id="live-lipid-cumulative">0.00</span> mL/kg</dd></div>
              <div><dt>Infusion</dt><dd id="live-lipid-infusion-state">OFF</dd></div>
            </dl>
          </section>
          </div>
          <div class="live-run-panel" data-run-panel="events" hidden>
          <section id="live-stimulus-panel" class="live-panel" aria-labelledby="live-stimulus-heading">
            <h2 id="live-stimulus-heading">Surgical stimulus</h2>
            <label class="live-field" for="live-stimulus-intensity"><span>Selected intensity · <output id="live-stimulus-selection" for="live-stimulus-intensity">0.00</output></span><input id="live-stimulus-intensity" type="range" value="0" min="0" max="1" step="0.05"></label>
            <div class="live-button-row">
              <button id="live-stimulus-apply" type="button" class="live-primary">APPLY STIMULUS</button>
              <button id="live-stimulus-off" type="button">STIMULUS OFF</button>
            </div>
            <dl class="live-readback-grid live-readback-compact">
              <div><dt>Raw</dt><dd id="live-stimulus-raw">0.00</dd></div>
              <div><dt>Effective</dt><dd id="live-stimulus-effective">0.00</dd></div>
            </dl>
          </section>
        <section class="live-panel" aria-labelledby="live-complication-heading">
          <h2 id="live-complication-heading">Start any complication by hand</h2>
          <p class="live-help">For events outside this case's plan. Booth explains each one in his panel as it starts. Use the event plan on the right for the case's own events.</p>
          <div class="live-complication-grid">${complicationMarkup()}</div>
        </section>
          </div>
          <div class="live-run-panel" data-run-panel="log" hidden>
        <section class="live-panel live-event-panel" aria-labelledby="live-events-heading">
          <div class="live-event-header"><h2 id="live-events-heading">Event log</h2><span>sim time</span></div>
          <ol id="live-event-log" class="live-event-log"><li class="live-empty">No events yet.</li></ol>
        </section>
          </div>
        </div>

        <div class="live-tab-panel" data-console-panel="scored" role="tabpanel" hidden>
          <p class="live-help live-tab-intro">Optional. Only needed for a formal check-off: a Carson-Newman rubric scenario scored line by line with a printable evaluation, or a scripted preanesthesia teaching case. Mock OR Day does not use this tab. Booth only talks (no events) while one of these is loaded.</p>
          ${renderLearnerCaseShell()}
          ${renderInstructorCaseShell()}
          ${renderRubricConsoleShell()}
        </div>
      </div>

      <aside class="live-console-booth" aria-label="Booth, the sim operator">
        ${renderOperatorPanel()}
      </aside>
    </div>
    <section id="live-rubric-print-document" class="live-rubric-print-document" aria-label="Printable finalized rubric" hidden></section>
    ${renderCarePlanModal()}
    ${renderChartModal()}`;
}

function renderStudentLinkPanel() {
  const advance = STUDENT_STEPS.filter((step) => step !== 'patient')
    .map((step) => `<button type="button" data-advance-step="${step}">${escapeHtml(STUDENT_STEP_LABELS[step])}</button>`).join('');
  return `
    <section id="student-link-panel" class="live-panel student-link-panel" aria-labelledby="student-link-heading">
      <h2 id="student-link-heading">Student screen</h2>
      <output id="student-link-status" class="student-link-status" data-state="none">No student screen connected. Open one below or from LIVE SIM, STUDENT SIM.</output>
      <dl class="student-link-grid">
        <div><dt>Patient</dt><dd id="student-link-patient">None</dd></div>
        <div><dt>Step</dt><dd id="student-link-step">None</dd></div>
        <div><dt>Questions</dt><dd id="student-link-questions">0</dd></div>
        <div><dt>Plan</dt><dd id="student-link-plan">Not submitted</dd></div>
      </dl>
      <div class="live-button-row"><button id="student-link-open" type="button">OPEN STUDENT SCREEN</button></div>
      <p class="live-help">Move the student to any step. Everything before it is filled in as if they did it correctly. Skipping past the care plan fills it from the answer key unless they already submitted their own.</p>
      <div class="student-link-advance" role="group" aria-label="Move the student to a step">${advance}</div>
      <div id="remote-link-host">${renderHostLinkPanel()}</div>
    </section>`;
}

function renderStudentMirror() {
  const status = document.getElementById('student-link-status');
  if (!status) return;
  const fresh = studentMirror && Date.now() - studentMirror.seenAt < 7000;
  status.dataset.state = fresh ? 'live' : (studentMirror ? 'stale' : 'none');
  status.textContent = fresh ? 'Student screen connected.' : (studentMirror ? 'Student screen not responding. It may be closed.' : 'No student screen connected. Open one below or from LIVE SIM, STUDENT SIM.');
  const m = studentMirror ?? {};
  setText('student-link-patient', m.patientId ? (mockOr?.getState().id === m.patientId ? mockOr.getState().label : m.patientId) : 'None');
  setText('student-link-step', m.step ? STUDENT_STEP_LABELS[m.step] : 'None');
  setText('student-link-questions', String(m.questions ?? 0));
  setText('student-link-plan', m.planSubmitted ? `Submitted${Number.isFinite(m.percent) ? `, ${m.percent}%` : ''}` : 'Not submitted');
  for (const button of document.querySelectorAll('[data-advance-step]')) {
    button.setAttribute('aria-current', String(button.dataset.advanceStep === m.step));
  }
}

function openStudentScreen() {
  const win = openWindowOnOtherScreen('/student.html', 'crnaStudentScreen');
  setStatus(win ? 'Student screen opened. With two screens, Chrome may ask to place it on the other one.' : 'The browser blocked the student window. Allow popups for this site.', win ? 'success' : 'error');
  return win;
}

/* Instructor moves the student to a step. Earlier steps count as done
   correctly; past the care plan, the answer key plan is filed unless the
   student already submitted their own. */
async function advanceStudent(step) {
  if (!STUDENT_STEPS.includes(step)) return { ok: false };
  let state = mockOr?.getState() ?? {};
  const patientId = state.active ? state.id : studentMirror?.patientId;
  if (!patientId) {
    setStatus('Load a Mock OR patient first, or have the student pick one.', 'error');
    return { ok: false, reason: 'no patient' };
  }
  if (!state.active || state.id !== patientId) {
    const select = document.getElementById('mockor-select');
    if (select) select.value = patientId;
    await mockOr?.load(patientId);
    state = mockOr?.getState() ?? {};
  }
  if (STUDENT_STEPS.indexOf(step) > STUDENT_STEPS.indexOf('plan')) {
    const existing = loadStoredPlan(globalThis.localStorage, patientId);
    if (!existing?.submittedAt) saveStoredPlan(globalThis.localStorage, patientId, buildInstructorPlanRecord(state.patient, state.answerKey));
    mockOr?.refreshPlan();
  }
  writeStudentSession(globalThis.localStorage, advanceSession(readStudentSession(globalThis.localStorage) ?? {}, patientId, step));
  studentChannel?.post({ type: 'instructor-advance', patientId, step });
  setStatus(`Student moved to ${STUDENT_STEP_LABELS[step]} for ${state.label ?? patientId}.`, 'success');
  return { ok: true, patientId, step };
}

function setStatus(message, kind = 'info') {
  const status = document.getElementById('live-action-status');
  if (!status) return;
  status.textContent = message;
  status.dataset.kind = kind;
}

function fillPatientForm(config) {
  const form = document.getElementById('live-patient-form');
  if (!form) return;
  for (const [key, value] of Object.entries(config)) {
    const control = form.elements.namedItem(key);
    if (control) control.value = String(value);
  }
  updateDosePreviews(config.weightKg);
  updateRegionalLidocainePreview(config.weightKg);
}

function updateDosePreviews(weightKg) {
  for (const action of DRUG_ACTIONS) {
    const preview = document.querySelector(`[data-dose-preview="${action.id}"]`);
    if (!preview) continue;
    try {
      const dose = computeDrugDose(action.id, Number(weightKg));
      preview.textContent = `total ${dose.totalMg.toLocaleString(undefined, { maximumFractionDigits: 3 })} mg`;
    } catch {
      preview.textContent = 'total — mg';
    }
  }
}

function updateRegionalLidocainePreview(weightKg = runner?.config.weightKg ?? DEFAULT_CONFIG.weightKg) {
  const route = document.getElementById('live-lidocaine-route');
  const concentration = document.getElementById('live-lidocaine-concentration');
  const volume = document.getElementById('live-lidocaine-volume');
  const epinephrine = document.getElementById('live-lidocaine-epinephrine');
  const preview = document.getElementById('live-lidocaine-dose-preview');
  const warning = document.getElementById('live-lidocaine-dose-warning');
  if (!route || !concentration || !volume || !epinephrine || !preview || !warning) return null;
  concentration.removeAttribute('aria-invalid');
  volume.removeAttribute('aria-invalid');
  try {
    const dose = computeRegionalLidocaineDose({
      route: route.value,
      concentrationPercent: Number(concentration.value),
      volumeMl: Number(volume.value),
      weightKg: Number(weightKg),
      epinephrine: epinephrine.checked,
    });
    preview.textContent = `${dose.totalMg.toFixed(1)} mg · ${dose.doseMgKg.toFixed(2)} mg/kg · max ${dose.maximumMg.toFixed(0)} mg`;
    warning.hidden = !dose.warning;
    warning.textContent = dose.warning || '';
    return dose;
  } catch (error) {
    preview.textContent = 'Enter a valid concentration, volume, and patient weight.';
    warning.hidden = false;
    warning.textContent = error.message;
    concentration.setAttribute('aria-invalid', 'true');
    volume.setAttribute('aria-invalid', 'true');
    return null;
  }
}

function setClinicalActionStatus(label, result) {
  if (!result.ok) {
    setStatus(result.reason, 'error');
    return;
  }
  if (result.queued) {
    setStatus(`${label} queued at paused simulation time — resume to advance physiology.`, 'info');
    return;
  }
  setStatus(`${label} recorded; effect evolves through the engine.`, 'success');
}

function renderEventLog() {
  const list = document.getElementById('live-event-log');
  if (!list || !runner) return;
  if (runner.log.length === 0) {
    list.innerHTML = '<li class="live-empty">No events yet.</li>';
    return;
  }
  list.innerHTML = runner.log.slice().reverse().map((entry) => `
    <li><time>${formatTime(entry.t)}</time><div><strong>${escapeHtml(entry.kind)}</strong><span>${escapeHtml(entry.detail)}</span></div></li>
  `).join('');
}

function setText(id, text) {
  const element = document.getElementById(id);
  if (element) element.textContent = text;
}

function renderVolatileSelection(agent) {
  selectedVolatileAgent = agent;
  for (const button of view.querySelectorAll('[data-volatile-agent]')) {
    button.setAttribute('aria-pressed', String(button.dataset.volatileAgent === agent));
  }
}

const MACHINE_DRAFT_FIELDS = Object.freeze({
  mode: 'ventMode',
  setTidalVolume: 'ventSetTV',
  setRespiratoryRate: 'ventSetRR',
  setPeep: 'ventSetPeep',
  setPressureAbovePeep: 'ventSetPressure',
  setPressureSupport: 'ventSetPressureSupport',
  setFiO2: 'ventSetFiO2',
  o2FlowLPerMin: 'o2Flow',
  airFlowLPerMin: 'airFlow',
  n2oFlowLPerMin: 'n2oFlow',
});

/* Keeps the machine form showing what the engine is actually set to.
   PREOXYGENATE and other buttons change FiO2 and flows behind the form; a
   stale form then put the patient back on 21% the next time anyone pressed
   APPLY MACHINE SETTINGS. Fields the instructor has edited since the last
   apply (dirty) and the field being typed in are left alone. Returns the
   names of the fields it updated. */
export function syncMachineFormFromSnapshot({ form, snapshot, dirty = new Set(), activeElement = null } = {}) {
  const updated = [];
  if (!form || !snapshot) return updated;
  for (const [controlName, snapshotKey] of Object.entries(MACHINE_DRAFT_FIELDS)) {
    const value = snapshot[snapshotKey];
    const control = form.elements?.namedItem?.(controlName);
    if (!control || !Number.isFinite(value) || dirty.has(controlName) || control === activeElement) continue;
    const next = String(Number(value.toFixed(4)));
    if (control.value !== next) {
      control.value = next;
      updated.push(controlName);
    }
  }
  return updated;
}

export function syncClinicalDraftControls({
  documentRoot,
  snapshot,
  onVolatileAgent = () => {},
} = {}) {
  const draft = {
    ventMode: snapshot?.ventMode,
    ventSetTV: snapshot?.ventSetTV,
    ventSetRR: snapshot?.ventSetRR,
    ventSetPeep: snapshot?.ventSetPeep,
    ventSetPressure: snapshot?.ventSetPressure,
    ventSetPressureSupport: snapshot?.ventSetPressureSupport,
    ventSetFiO2: snapshot?.ventSetFiO2,
    o2Flow: snapshot?.o2Flow,
    airFlow: snapshot?.airFlow,
    n2oFlow: snapshot?.n2oFlow,
    vaporizerAgent: snapshot?.vaporizerAgent,
    vaporizer: snapshot?.vaporizer,
  };
  // The engine stores settings as float32 (room air FiO2 reads back as
  // 0.2099999934). Writing that raw value under min="0.21" made the form
  // invalid, and the browser then silently refused APPLY MACHINE SETTINGS.
  const tidy = (value) => String(Number(value.toFixed(4)));
  const form = documentRoot?.getElementById?.('live-machine-form');
  for (const [controlName, snapshotKey] of Object.entries(MACHINE_DRAFT_FIELDS)) {
    const value = snapshot?.[snapshotKey];
    const control = form?.elements?.namedItem?.(controlName);
    if (control && Number.isFinite(value)) control.value = tidy(value);
  }
  const volatileDial = documentRoot?.getElementById?.('live-volatile-dial');
  if (volatileDial && Number.isFinite(snapshot?.vaporizer)) {
    volatileDial.value = tidy(snapshot.vaporizer);
  }
  if (typeof snapshot?.vaporizerAgent === 'string') {
    onVolatileAgent(snapshot.vaporizerAgent);
  }
  return Object.freeze(draft);
}

function syncCaseSetupControls(snapshot) {
  const draft = syncClinicalDraftControls({
    documentRoot: document,
    snapshot,
    onVolatileAgent: renderVolatileSelection,
  });
  volatileSelectionDirty = false;
  machineFormDirty.clear();
  return draft;
}

function renderInstructorNmb(snapshot) {
  const nmb = formatInstructorNmb(snapshot);
  setText('live-nmb-target-ratio', nmb.targetRatio);
  setText('live-nmb-actual-ratio', nmb.actualRatio);
  setText('live-nmb-tof-count', nmb.tofCount);
  setText('live-nmb-blockade', nmb.effectiveBlockade);
  setText('live-nmb-source', nmb.dominantSource);
  setText('live-nmb-equilibrium', nmb.equilibrium);
  const readback = document.getElementById('live-instructor-nmb-readback');
  if (readback) readback.dataset.state = nmb.equilibrium.toLowerCase().replace(' ', '-');
}

function boundedEvidenceValue(value, depth = 0) {
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') {
    return value.length <= 160 ? value : `${value.slice(0, 160)}#${value.length}`;
  }
  if (depth >= 4) {
    if (Array.isArray(value)) return { type: 'array', length: value.length };
    return { type: 'object', keyCount: Object.keys(value).length };
  }
  if (Array.isArray(value)) {
    const sample = value.length <= 4
      ? value
      : [...value.slice(0, 2), ...value.slice(-2)];
    return {
      type: 'array',
      length: value.length,
      sample: sample.map((entry) => boundedEvidenceValue(entry, depth + 1)),
    };
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return {
      type: 'object',
      keyCount: keys.length,
      entries: keys.slice(0, 24).map((key) => [
        key,
        boundedEvidenceValue(value[key], depth + 1),
      ]),
    };
  }
  return String(value);
}

function boundedEvidenceSignature(evidence) {
  const serialized = JSON.stringify(boundedEvidenceValue(evidence));
  let hash = 0x811c9dc5;
  for (let index = 0; index < serialized.length; index += 1) {
    hash ^= serialized.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${serialized.length}:${hash.toString(16).padStart(8, '0')}`;
}

export function buildRubricPresentationKey(result) {
  if (!result) return 'NO_RUBRIC';
  return JSON.stringify({
    rubricId: result.rubricId,
    rawPoints: result.rawPoints,
    maxPoints: result.maxPoints,
    percentage: result.percentage,
    finalized: result.finalized,
    outcome: result.outcome,
    pendingInstructorCount: result.pendingInstructorCount,
    pendingEngineCount: result.pendingEngineCount,
    pendingUnscoreableCount: result.pendingUnscoreableCount,
    items: result.items.map(({
      id, status, points, note, updatedAtSec, evidence,
    }) => ({
      id,
      status,
      points,
      note,
      updatedAtSec,
      evidence: boundedEvidenceSignature(evidence),
    })),
    violations: result.violations.map(({ itemId, tSec, triggerAction }) => ({
      itemId, tSec, triggerAction,
    })),
  });
}

function renderRubricResult(result) {
  const summary = document.getElementById('live-rubric-summary');
  const warning = document.getElementById('live-rubric-source-warning');
  const flags = document.getElementById('live-rubric-flags');
  const items = document.getElementById('live-rubric-items');
  const finalizationStatus = document.getElementById('live-rubric-finalization-status');
  const finalizeButton = document.getElementById('live-rubric-finalize');
  const printButton = document.getElementById('live-rubric-print');
  if (!result) {
    if (summary) summary.innerHTML = '<strong>NO RUBRIC</strong><span>Load an approved scenario to begin scoring.</span>';
    if (warning) { warning.hidden = true; warning.textContent = ''; }
    if (flags) flags.innerHTML = '<li>No violation flags.</li>';
    if (items) items.innerHTML = '<li class="live-empty">Load an approved scenario to view literal rubric rows.</li>';
    if (finalizationStatus) finalizationStatus.textContent = 'Finalization unavailable until a rubric scenario is loaded.';
    if (finalizeButton) finalizeButton.disabled = true;
    if (printButton) printButton.disabled = true;
    setRubricConsoleReadOnly(view, false);
    return;
  }

  const display = formatRubricStatus({
    ...result,
    denominatorWarnings: runner?.getRubricDiscrepancies() ?? [],
  });
  if (summary) {
    summary.innerHTML = `
      <strong>${escapeHtml(display.outcome)}</strong>
      <span>${escapeHtml(display.score)} · ${escapeHtml(display.percentage)}</span>
      <small>${escapeHtml(display.pendingMessage)}</small>`;
  }
  if (warning) {
    warning.hidden = display.warnings.length === 0;
    warning.textContent = display.warnings.join(' ');
  }
  if (flags) {
    flags.innerHTML = result.violations.length === 0
      ? '<li>No violation flags.</li>'
      : result.violations.map((flag) => {
        const formatted = formatRubricFlag(flag);
        return `<li><strong>${escapeHtml(formatted.label)}</strong><span>${escapeHtml(formatted.timing)}</span><small>Evidence · ${escapeHtml(formatted.evidence)}</small></li>`;
      }).join('');
  }
  if (items) {
    const draftNotes = clearRubricDraftsOnNextRender
      ? new Map()
      : new Map([...items.querySelectorAll('[data-rubric-note]')]
        .map((input) => [input.dataset.rubricNote, input.value]));
    items.innerHTML = result.items.map(renderRubricItemMarkup).join('');
    for (const input of items.querySelectorAll('[data-rubric-note]')) {
      if (draftNotes.has(input.dataset.rubricNote)) {
        input.value = draftNotes.get(input.dataset.rubricNote);
      }
    }
  }
  clearRubricDraftsOnNextRender = false;
  setRubricConsoleReadOnly(view, display.finalized);
  if (finalizationStatus) {
    finalizationStatus.textContent = display.finalized
      ? `FINALIZED · READ ONLY · ${display.outcome} · ${display.score} (${display.percentage}).`
      : display.pendingMessage;
  }
  if (finalizeButton) finalizeButton.disabled = display.finalized;
  if (printButton) printButton.disabled = !display.finalized;
}

function renderSnapshot(snapshot) {
  latestSnapshot = snapshot;
  const monitor = formatMonitorSnapshot(snapshot);
  const lifecycle = deriveLifecyclePresentation(snapshot);
  setText('live-sim-clock', formatTime(snapshot.t));
  setText('live-case-state', lifecycle.label);
  const startButton = document.getElementById('live-start');
  const pauseButton = document.getElementById('live-pause');
  if (startButton) {
    startButton.textContent = lifecycle.startText;
    startButton.disabled = lifecycle.startDisabled;
  }
  if (pauseButton) pauseButton.disabled = lifecycle.pauseDisabled;
  setText('live-vital-hr', monitor.hr);
  setText('live-vital-bp', monitor.bp);
  setText('live-vital-map', monitor.map);
  setText('live-vital-spo2', monitor.spo2);
  setText('live-vital-etco2', monitor.etco2);
  setText('live-vital-tof', monitor.tof);
  setText('live-vital-tof-ratio', `ratio ${monitor.tofRatio}`);
  const lastTofCheck = snapshot.lastTofCheck;
  setText(
    'live-last-tof',
    lastTofCheck
      ? `Last check ${lastTofCheck.count}/4 · ratio ${lastTofCheck.ratio.toFixed(2)} · ${formatTime(lastTofCheck.tSec)}`
      : 'No quantitative TOF check recorded.',
  );
  if (!volatileSelectionDirty && VOLATILE_AGENTS.some((entry) => entry.name === snapshot.vaporizerAgent)) {
    renderVolatileSelection(snapshot.vaporizerAgent);
  }
  const volatileDial = document.getElementById('live-volatile-dial');
  if (volatileDial && document.activeElement !== volatileDial && !volatileSelectionDirty) {
    volatileDial.value = String(snapshot.vaporizer);
  }
  syncMachineFormFromSnapshot({
    form: document.getElementById('live-machine-form'),
    snapshot,
    dirty: machineFormDirty,
    activeElement: document.activeElement,
  });
  setText('live-volatile-current-agent', snapshot.vaporizerAgent);
  setText('live-volatile-current-dial', Number(snapshot.vaporizer).toFixed(1));
  setText('live-volatile-et', Number(snapshot.etAgent).toFixed(1));
  setText('live-volatile-mac', Number(snapshot.mac).toFixed(2));
  const lidocaine = formatLidocaineSnapshot(snapshot);
  setText('live-lidocaine-total-level', lidocaine.totalLevel);
  setText('live-lidocaine-free-level', lidocaine.freeLevel);
  setText('live-lidocaine-effect-level', lidocaine.effectSite);
  setText('live-lidocaine-cumulative', lidocaine.cumulativeMg);
  setText('live-lidocaine-sensory', lidocaine.sensoryBlock);
  setText('live-lidocaine-motor', lidocaine.motorBlock);
  setText(
    'live-lidocaine-infusion-state',
    snapshot.lidocaineInfusionActive
      ? `${Number(snapshot.lidocaineInfusionRateMgKgHour).toFixed(1)} mg/kg/hr`
      : 'OFF',
  );
  setText('live-lidocaine-toxicity', lidocaine.toxicity);
  const toxicity = document.getElementById('live-lidocaine-toxicity');
  if (toxicity) toxicity.dataset.stage = snapshot.lidocaineToxicityStage;
  setText('live-stimulus-raw', lidocaine.stimulusRaw);
  setText('live-stimulus-effective', lidocaine.stimulusEffective);
  setText('live-lipid-cumulative', lidocaine.lipidCumulative);
  setText('live-lipid-infusion-state', snapshot.lipidInfusionActive ? 'RUNNING' : 'OFF');
  setText('live-drive-forced', Number(snapshot.forcedApneaContribution).toFixed(2));
  setText('live-drive-drug', Number(snapshot.drugDepressionContribution).toFixed(2));
  setText('live-drive-complication', Number(snapshot.complicationDriveContribution).toFixed(2));
  setText('live-drive-muscle', Number(snapshot.respiratoryMuscleCapability).toFixed(2));
  renderInstructorNmb(snapshot);
  const forcedApnea = document.getElementById('live-forced-apnea');
  if (forcedApnea) forcedApnea.checked = snapshot.forcedApnea;
  const latestAttempt = snapshot.intubationAttempts.at(-1);
  if (snapshot.intubationInProgress && latestAttempt) {
    const elapsed = Math.max(0, snapshot.t - latestAttempt.startTimeSec);
    const remaining = Math.max(0, latestAttempt.plannedDurationSec - elapsed);
    setText(
      'live-intubation-state',
      `ATTEMPT ${latestAttempt.attemptNumber} · ${remaining.toFixed(1)}s remaining · AIRWAY UNSECURED`,
    );
  } else if (latestAttempt?.outcome === 'succeeded') {
    setText(
      'live-intubation-state',
      `Attempt ${latestAttempt.attemptNumber} succeeded · tube secured · select ventilation`,
    );
  } else if (latestAttempt?.outcome === 'failed') {
    setText('live-intubation-state', `Attempt ${latestAttempt.attemptNumber} failed · mask airway retained`);
  } else {
    setText('live-intubation-state', 'No intubation attempts.');
  }
  const intubateButton = document.querySelector('[data-airway="intubated"]');
  if (intubateButton) intubateButton.disabled = snapshot.intubationInProgress || snapshot.airwayDevice !== 'mask';
  const ppvButton = document.getElementById('live-mask-ppv');
  if (ppvButton) {
    ppvButton.disabled = snapshot.ppvActive || snapshot.intubationInProgress || snapshot.airwayDevice !== 'mask';
    ppvButton.textContent = snapshot.ppvActive ? 'MASK PPV ACTIVE' : 'MASK PPV · 30 SEC';
  }
  const cricoidButton = document.getElementById('live-cricoid-toggle');
  if (cricoidButton) {
    cricoidButton.textContent = snapshot.cricoidPressureActive ? 'RELEASE CRICOID' : 'APPLY CRICOID';
    cricoidButton.setAttribute('aria-pressed', String(snapshot.cricoidPressureActive));
  }
  const rubricResult = runner?.getRubricStatus() ?? null;
  if (rubricResult !== latestRubricResult) {
    latestRubricResult = rubricResult;
    const presentationKey = buildRubricPresentationKey(rubricResult);
    if (presentationKey !== latestRubricPresentationKey) {
      latestRubricPresentationKey = presentationKey;
      renderRubricResult(rubricResult);
    }
  }
  caseController?.render();
  renderUndoList(snapshot);
  renderFluids(snapshot);
  applyFinalizedConsoleLock({ rootElement: view, runner });
  transport?.publishSnapshot(projectLearnerMonitorSnapshot(snapshot));
}

function ensureRunner() {
  if (runner) return runner;
  runner = new SimRunner();
  try {
    transport = createLiveSimTransport({ role: 'instructor' });
  } catch (error) {
    transport = null;
    setStatus(`Display sync unavailable: ${error.message}`, 'error');
  }
  // Booth, the sim operator, watches the same tick and event streams the
  // console renders. He acts only through the runner's public control surface.
  simOperator = createSimOperatorController({
    runner,
    root: document,
    getAnswerKey: () => (mockOr?.getState().active ? mockOr.getState().answerKey ?? null : null),
    getPlanGrade: () => {
      if (!mockOr?.getState().active) return null;
      const planStatus = carePlan?.status?.();
      return planStatus?.submitted ? planStatus.grade ?? null : null;
    },
    // Where the student is: the student screen reports its step.
    getStage: () => {
      const fresh = studentMirror && Date.now() - studentMirror.seenAt < 30000;
      return fresh ? { studentStep: studentMirror.step, studentStepLabel: STUDENT_STEP_LABELS[studentMirror.step] ?? studentMirror.step } : {};
    },
  });
  runner.onTick = (snapshot) => {
    renderSnapshot(snapshot);
    simOperator?.observe(snapshot);
  };
  runner.onEvent = (entry) => {
    renderEventLog();
    simOperator?.observeEvent(entry);
  };
  caseController = createLiveCaseController({
    runner,
    root: view,
    onChanged: ({ result } = {}) => {
      if (result && result.ok === false && result.reason) {
        setStatus(`Case control rejected: ${result.reason}`, 'error');
      }
    },
    onPrint: () => {
      const result = runCasePrintAction({ runner, documentRoot: document });
      if (result.ok) setStatus('Case record prepared for print.', 'success');
      else setStatus(`Case print unavailable: ${result.reason}`, 'error');
    },
  });
  patientInterview = createPatientInterview({
    runner,
    root: document,
    // A voice-discovered finding must refresh the workspace and monitor exactly
    // as clicking the assessment button would.
    onActionPerformed: () => { caseController?.render(); runner.emit(); },
  });
  initMockOr();
  renderAgentKinetics();
  runner.emit();
  fillPatientForm(runner.config);
  syncCaseSetupControls(runner.snapshot());
  renderEventLog();
  return runner;
}

let cnLoadToken = 0;

/* A Mock OR patient labeled CN Rubric carries a Carson-Newman rubric
   scenario or teaching case. The chart, care plan and chart interview stay
   the Mock OR ones; the scenario adds the scored check-offs (or the teaching
   case flow) on top, with the same physiology. */
async function loadCnScenarioForPatient(entry, patient) {
  const token = ++cnLoadToken;
  const { scenarioId, kind, title } = entry.cnRubric;
  const select = document.getElementById('live-rubric-scenario');
  if (select) select.value = scenarioId;
  setRubricLoadStatus(`Loading ${title} for ${entry.label}...`);
  try {
    const liveRunner = ensureRunner();
    const { scenario } = await loadSelectedScenarioAssets(liveRunner, scenarioId);
    if (token !== cnLoadToken || mockOr?.getState().id !== entry.id) return;
    latestRubricResult = null;
    latestRubricPresentationKey = null;
    latestRubricDebrief = null;
    clearRubricDraftsOnNextRender = true;
    resetRubricPrintState(document);
    caseController?.reset();
    transport?.setCaseBrief(null);
    patientInterview?.setGrounding?.(buildChartInterviewGrounding(patient));
    placeInterviewPanel('setup');
    fillPatientForm(liveRunner.config);
    syncCaseSetupControls(liveRunner.snapshot());
    liveRunner.logEvent('CN Rubric', `${title} attached to ${entry.label}`, { action: 'cn_rubric_attach', patientId: entry.id, scenarioId });
    renderEventLog();
    liveRunner.emit();
    const where = kind === 'teaching'
      ? 'The teaching case flow and its check-offs are live in OPTIONAL · SCORED CHECK-OFFS.'
      : 'Rubric scoring is live in OPTIONAL · SCORED CHECK-OFFS.';
    const note = entry.cnRubric.note ? ` ${entry.cnRubric.note}` : '';
    const disclosure = Array.isArray(scenario?.physiologyDisclosures) && scenario.physiologyDisclosures.length
      ? ` PHYSIOLOGY DISCLOSURE: ${scenario.physiologyDisclosures[0]}` : '';
    setRubricLoadStatus(`${title} attached to ${entry.label}.`, 'success');
    setStatus(`${entry.label} loaded with the ${title.replace(/^Carson-Newman /, 'CN ')}. ${where} Booth comments but does not inject while scoring runs.${note} Submit the care plan before START.${disclosure}`, 'success');
  } catch (error) {
    if (token !== cnLoadToken) return;
    setRubricLoadStatus(`Could not attach ${title}: ${error.message}`, 'error');
    setStatus(`${entry.label} loaded, but the CN scenario failed to load: ${error.message}. The patient still runs unscored.`, 'error');
  }
}

/* Mock OR Day: chart driven patients with a required care plan. */
function initMockOr() {
  carePlan = createCarePlanController({
    root: document,
    getMeanness: () => simOperator?.operator?.getSettings?.().meanness ?? 2,
    onOpenChart: (id) => mockOr?.openChart(id),
    onGraded: (planStatus) => {
      mockOr?.planUpdated(planStatus);
      if (planStatus?.submitted) applyBoothCaseProfile({ withFindings: true });
    },
  });
  mockOr = createMockOrController({
    root: document,
    carePlan,
    onLoadPatient: ({ entry, patient, config }) => {
      try {
        const parsed = parsePatientConfig(config);
        latestRubricDebrief = null;
        latestRubricPresentationKey = null;
        clearRubricDraftsOnNextRender = true;
        resetRubricPrintState(document);
        runner.applyConfig(parsed);
        caseController?.reset();
        transport?.setCaseBrief(null);
        patientInterview?.setGrounding?.(buildChartInterviewGrounding(patient));
        placeInterviewPanel('setup');
        fillPatientForm(runner.config);
        syncCaseSetupControls(runner.snapshot());
        renderEventLog();
        runner.logEvent('Mock OR', `${entry.label} loaded · ${entry.procedure}`, { action: 'mock_or_load', patientId: entry.id });
        runner.emit();
        setStatus(`${entry.label} loaded from the Mock OR schedule. Read the chart and submit the care plan before START.`, 'success');
        if (entry.cnRubric?.scenarioId) loadCnScenarioForPatient(entry, patient);
        return { ok: true };
      } catch (error) {
        setStatus(`Mock OR physiology rejected: ${error.message}`, 'error');
        return { ok: false, reason: error.message };
      }
    },
    onExit: () => {
      simOperator?.operator?.setCaseProfile?.(null);
      simOperator?.setCasePlan?.(null);
      patientInterview?.setGrounding?.(null);
      placeInterviewPanel('case');
      patientInterview?.setGrounding?.(null);
      setStatus('Left Mock OR Day. Free play.', 'info');
    },
    onStateChange: (state) => {
      const startButton = document.getElementById('live-start');
      if (startButton) startButton.dataset.mockorLocked = String(!mockOr?.gate().allowed);
      if (state.active) applyBoothCaseProfile({ withFindings: state.planSubmitted });
    },
  });
  mockOr.init().then(() => {
    // A student screen in this browser already picked a patient: follow it.
    const session = readStudentSession(globalThis.localStorage);
    const fresh = session && Date.now() - (session.updatedAt ?? 0) < 6 * 3600 * 1000;
    if (fresh && !mockOr.getState().active) mockOr.load(session.patientId);
  });
  initStudentLink();
}

/* The student works through preop and talks to Booth from their own screen
   (student.html, the monitor display). Booth's answers go back to that
   screen; his private notes stay here. */
function initStudentLink() {
  studentChannel = createStudentChannel({ role: 'console' });
  if (!studentChannel) return;
  // A student on another computer joins with the room code shown here.
  if (!remoteLink) {
    const host = document.getElementById('remote-link-host');
    if (host && typeof globalThis.BroadcastChannel === 'function') remoteLink = bindLinkPanel(host.firstElementChild, { role: 'host' });
  }
  const beat = () => {
    const state = mockOr?.getState() ?? {};
    studentChannel.post({
      type: 'console-state',
      patientId: state.active ? state.id : null,
      lifecycle: runner?.getLifecycleState?.() ?? null,
      simTimeSec: runner?.simTime ?? null,
    });
  };
  studentHeartbeat = setInterval(() => { beat(); renderStudentMirror(); }, 2000);
  studentChannel.subscribe(async (message) => {
    if (message.type === 'student-hello') beat();
    else if (message.type === 'student-load') {
      if (mockOr?.getState().id !== message.patientId) {
        const select = document.getElementById('mockor-select');
        if (select) select.value = message.patientId;
        await mockOr?.load(message.patientId);
        setStatus(`Student screen loaded ${mockOr?.getState().label ?? message.patientId}.`, 'success');
      }
      beat();
    } else if (message.type === 'student-plan') {
      if (mockOr?.getState().id !== message.patientId) await mockOr?.load(message.patientId);
      else mockOr?.refreshPlan();
      setStatus('Student submitted the care plan from their screen.', 'success');
      beat();
    } else if (message.type === 'student-state') {
      studentMirror = { ...message, seenAt: Date.now() };
      renderStudentMirror();
    } else if (message.type === 'student-booth') {
      const result = await simOperator?.respondToStudent(message.text);
      if (result?.reply) studentChannel.post({ type: 'booth-reply', replyTo: message.id, text: result.reply });
    }
  });
}

function applyBoothCaseProfile({ withFindings }) {
  const state = mockOr?.getState();
  if (!state?.active) return;
  const profile = buildBoothCaseProfile(state.entry, state.answerKey);
  // Chart findings stay out of Booth's mouth until the plan is in.
  simOperator?.operator?.setCaseProfile?.({ ...profile, hooks: withFindings ? profile.hooks : [] });
  // The event plan: only what the student missed fires on its own.
  const planStatus = carePlan?.status?.();
  simOperator?.setCasePlan?.({ answerKey: state.answerKey, grade: planStatus?.submitted ? planStatus.grade ?? null : null });
}

/* The interview panel lives in the teaching case workspace. For a Mock OR
   patient it moves to SETUP, where the instructor actually is; without a
   student screen, that is where the student interviews the patient or family. */
function placeInterviewPanel(where) {
  const panel = document.getElementById('live-patient-interview');
  if (!panel) return;
  const slot = where === 'setup'
    ? document.getElementById('live-setup-interview-slot')
    : document.getElementById('live-case-status');
  if (!slot) return;
  if (where === 'setup' && panel.parentElement !== slot) slot.append(panel);
  else if (where !== 'setup' && panel.previousElementSibling !== slot) slot.after(panel);
}

function mockOrBlocksStart() {
  const gate = mockOr?.gate();
  if (!gate || gate.allowed) return false;
  setStatus(gate.reason, 'error');
  if (mockOr?.getState().engineSupported !== false) carePlan?.open();
  return true;
}

function handleAirway(next) {
  const liveRunner = ensureRunner();
  let result;
  if (next === 'intubated') result = liveRunner.intubate();
  else if (next === 'extubated') result = liveRunner.extubate();
  else result = liveRunner.setAirwayDevice('mask');

  if (!result.ok) {
    setStatus(result.reason, 'error');
    return;
  }
  if (next === 'intubated') {
    setStatus(
      `Intubation attempt ${result.attemptNumber} started · ${result.plannedDurationSec}s unsupported laryngoscopy.`,
      'info',
    );
    liveRunner.emit();
    return;
  }
  if (next === 'mask' && result.changed) liveRunner.logEvent('Airway', 'Device → mask', { action: 'airway', device: 'mask' });
  setStatus(result.changed ? `Airway device: ${result.current}` : `Airway already ${result.current}`, 'success');
  liveRunner.emit();
}

/* The flowmeters and the FiO2 box move together, like a real machine: change
   a flow and the fraction follows; type a fraction and the O2 and air split
   changes at the same total flow. */
export function linkFiO2AndFlows(form, changed, eventType = 'input') {
  if (!form?.elements) return null;
  const field = (name) => form.elements.namedItem(name);
  const read = (name) => Number(field(name)?.value);
  if (['o2FlowLPerMin', 'airFlowLPerMin', 'n2oFlowLPerMin'].includes(changed)) {
    const fio2 = fio2FromFlows({ o2: read('o2FlowLPerMin'), air: read('airFlowLPerMin'), n2o: read('n2oFlowLPerMin') });
    if (fio2 !== null && field('setFiO2')) {
      field('setFiO2').value = String(Math.max(0.21, fio2));
      machineFormDirty.add('setFiO2');
    }
    return fio2;
  }
  if (changed === 'setFiO2' && eventType === 'change') {
    const target = read('setFiO2');
    if (!Number.isFinite(target)) return null;
    const flows = flowsForFiO2({ fio2: target, o2: read('o2FlowLPerMin'), air: read('airFlowLPerMin'), n2o: read('n2oFlowLPerMin') });
    field('o2FlowLPerMin').value = String(flows.o2);
    field('airFlowLPerMin').value = String(flows.air);
    machineFormDirty.add('o2FlowLPerMin');
    machineFormDirty.add('airFlowLPerMin');
    return flows;
  }
  return null;
}

function applyMachine(event) {
  event.preventDefault();
  const liveRunner = ensureRunner();
  const data = new FormData(event.currentTarget);
  const mode = Number(data.get('mode'));
  const patch = {
    setTidalVolume: Number(data.get('setTidalVolume')),
    setRespiratoryRate: Number(data.get('setRespiratoryRate')),
    setPeep: Number(data.get('setPeep')),
    setPressureAbovePeep: Number(data.get('setPressureAbovePeep')),
    setPressureSupport: Number(data.get('setPressureSupport')),
    setFiO2: Number(data.get('setFiO2')),
    o2FlowLPerMin: Number(data.get('o2FlowLPerMin')),
    airFlowLPerMin: Number(data.get('airFlowLPerMin')),
    n2oFlowLPerMin: Number(data.get('n2oFlowLPerMin')),
  };
  if (Object.values(patch).some((value) => typeof value === 'number' && !Number.isFinite(value))) {
    setStatus('Machine settings must be finite numbers.', 'error');
    return;
  }
  liveRunner.setVentMode(mode);
  liveRunner.setMachine(patch);
  machineFormDirty.clear();
  liveRunner.logEvent('Machine', `${ventName(mode)} · TV ${patch.setTidalVolume} · RR ${patch.setRespiratoryRate} · PEEP ${patch.setPeep}`);
  setStatus('Machine settings applied.', 'success');
  liveRunner.emit();
}

function applyPatient(event) {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    const config = parsePatientConfig(Object.fromEntries(new FormData(form)));
    latestRubricDebrief = null;
    latestRubricPresentationKey = null;
    clearRubricDraftsOnNextRender = true;
    resetRubricPrintState(document);
    const liveRunner = ensureRunner();
    liveRunner.applyConfig(config);
    caseController?.reset();
    syncCaseSetupControls(liveRunner.snapshot());
    updateDosePreviews(config.weightKg);
    updateRegionalLidocainePreview(config.weightKg);
    setStatus('Patient applied; runner reset.', 'success');
    renderEventLog();
  } catch (error) {
    setStatus(error.message, 'error');
  }
}

function giveCustomDrug(event) {
  event.preventDefault();
  const liveRunner = ensureRunner();
  const data = new FormData(event.currentTarget);
  try {
    const dose = computeCustomDose({ drugName: String(data.get('drug')), amount: Number(data.get('amount')), unit: String(data.get('unit')), weightKg: liveRunner.config.weightKg });
    const result = liveRunner.giveBolus(dose.drugName, dose.totalMg, `${dose.clinicalLabel} · ${dose.totalMg} mg total`);
    const status = formatDrugLifecycleStatus(dose, result);
    setStatus(status.message, status.kind);
  } catch (error) {
    setStatus(error.message, 'error');
  }
}

let lastUndoKey = '';
function renderUndoList(snapshot) {
  const list = document.getElementById('live-undo-list');
  if (!list) return;
  const doses = snapshot.undoableDoses ?? [];
  const key = doses.map((dose) => `${dose.id}:${Math.ceil(dose.secondsLeft / 10)}`).join('|');
  if (key === lastUndoKey) return;
  lastUndoKey = key;
  list.innerHTML = doses.length
    ? doses.map((dose) => `<li><span>${escapeHtml(dose.label)}</span><small>${dose.secondsLeft} s left</small><button type="button" class="live-danger-outline" data-undo-dose="${escapeHtml(dose.id)}">UNDO</button></li>`).join('')
    : '<li class="live-undo-empty">No recent doses.</li>';
}

let lastFluidKey = '';
function renderFluids(snapshot) {
  const out = document.getElementById('live-fluid-status');
  const fluids = snapshot.fluids;
  if (!out || !fluids) return;
  const running = fluids.lines.map((line) => (line.mode === 'rate'
    ? `${line.label} at ${line.mlPerHr} mL/h`
    : `${line.label} bolus, ${line.remainingMl} mL left`));
  const totals = Object.entries(fluids.byType).map(([type, ml]) => `${FLUID_TYPES[type]?.label ?? type} ${ml} mL`).join(', ');
  const text = `${running.length ? `Running: ${running.join('; ')}.` : 'No fluids running.'} Total in: ${fluids.totalMl} mL${totals ? ` (${totals})` : ''}.`;
  if (text === lastFluidKey) return;
  lastFluidKey = text;
  out.textContent = text;
}

function fluidAction(action) {
  const liveRunner = ensureRunner();
  const form = document.getElementById('live-fluid-form');
  if (!form) return;
  const data = new FormData(form);
  const type = String(data.get('type'));
  let result;
  if (action === 'bolus') result = liveRunner.giveFluid({ type, volumeMl: Number(data.get('volumeMl')), overMin: Number(data.get('overMin')) });
  else if (action === 'rate') result = liveRunner.setFluidRate({ type, mlPerHr: Number(data.get('mlPerHr')) });
  else result = liveRunner.stopFluid();
  setStatus(result.ok ? (result.detail ?? (action === 'stop' ? 'All fluids stopped.' : 'Fluid rate set.')) : result.reason, result.ok ? 'success' : 'error');
}

function giveDrug(actionId) {
  const liveRunner = ensureRunner();
  try {
    const dose = computeDrugDose(actionId, liveRunner.config.weightKg);
    const result = liveRunner.giveBolus(
      dose.drugName,
      dose.totalMg,
      `${dose.clinicalLabel} · ${dose.totalMg} mg total`,
    );
    const status = formatDrugLifecycleStatus(dose, result);
    setStatus(status.message, status.kind);
  } catch (error) {
    setStatus(error.message, 'error');
  }
}

function setRubricLoadStatus(message, kind = 'info') {
  const output = document.getElementById('live-rubric-load-status');
  if (!output) return;
  output.textContent = message;
  output.dataset.kind = kind;
}

async function loadSelectedRubricScenario() {
  const select = document.getElementById('live-rubric-scenario');
  const button = document.getElementById('live-rubric-load');
  const selectedId = select?.value;
  const assets = RUBRIC_SCENARIO_ASSETS[selectedId] ?? TEACHING_CASE_ASSETS[selectedId];
  if (!assets) {
    setRubricLoadStatus('Select an approved scenario or teaching case.', 'error');
    return;
  }
  // Every CN scenario now lives on a Mock OR patient labeled CN Rubric: load
  // that patient so the chart, care plan and interview come with it.
  const cnPatient = mockOr?.findByScenario?.(selectedId);
  if (cnPatient) {
    setRubricLoadStatus(`Opening ${cnPatient.label} from the Mock OR schedule...`);
    const mockSelect = document.getElementById('mockor-select');
    if (mockSelect) mockSelect.value = cnPatient.id;
    await mockOr.load(cnPatient.id);
    return;
  }
  if (button) button.disabled = true;
  if (select) select.disabled = true;
  setRubricLoadStatus('Loading and validating scenario assets…');
  try {
    const liveRunner = ensureRunner();
    const { loaded, scenario } = await loadSelectedScenarioAssets(liveRunner, selectedId);
    latestRubricResult = null;
    latestRubricPresentationKey = null;
    latestRubricDebrief = null;
    clearRubricDraftsOnNextRender = true;
    resetRubricPrintState(document);
    caseController?.reset();
    // Publish the learner-safe case brief (patient chart) to the anesthesia
    // display, or clear it for a rubric-only scenario.
    transport?.setCaseBrief(liveRunner.getLearnerCaseContext?.()?.learnerChart ?? null);
    // A teaching case or rubric scenario replaces any Mock OR patient.
    if (mockOr?.getState().active) mockOr.exit();
    // Ground the voice patient in the loaded case (or hide it for rubric-only).
    patientInterview?.setCase(scenario?.caseExperience ?? null);
    placeInterviewPanel('case');
    fillPatientForm(liveRunner.config);
    syncCaseSetupControls(liveRunner.snapshot());
    renderEventLog();
    liveRunner.emit();
    const selected = RUBRIC_SCENARIOS.find(({ id }) => id === selectedId)
      ?? TEACHING_CASES.find(({ id }) => id === selectedId);
    setRubricLoadStatus(`${selected?.label ?? selectedId} loaded and validated.`, 'success');
    // Surface physiology disclosures (e.g. the compressed MH timeline) to the
    // instructor before they run the case, per the disclosure decision.
    const disclosures = Array.isArray(scenario?.physiologyDisclosures)
      ? scenario.physiologyDisclosures : [];
    if (disclosures.length > 0) {
      setStatus(`Scenario loaded · ${loaded.scenarioId}. PHYSIOLOGY DISCLOSURE: ${disclosures[0]}`, 'success');
    } else {
      setStatus(`Scenario loaded · ${loaded.scenarioId}.`, 'success');
    }
  } catch (error) {
    setRubricLoadStatus(`Load failed; active case preserved. ${error.message}`, 'error');
    setStatus(`Scenario not loaded: ${error.message}`, 'error');
  } finally {
    if (button) button.disabled = false;
    if (select) select.disabled = false;
  }
}

function finalizeLiveRubric() {
  const liveRunner = ensureRunner();
  try {
    return runRubricFinalizationAction({
      runner: liveRunner,
      documentRoot: document,
      onPending: (result) => {
        const pendingCount = result.pendingItemIds?.length ?? 0;
        const message = result.reason === 'INSTRUCTOR_SCORES_PENDING'
          ? `${pendingCount} instructor observation${pendingCount === 1 ? '' : 's'} pending. Complete the highlighted rubric rows before finalization.`
          : `Finalization blocked: ${result.reason}.`;
        setText('live-rubric-finalization-status', message);
        setStatus(message, 'error');
      },
      onFinalized: (result) => {
        latestRubricDebrief = result.debrief;
        prepareFinalizedRubricPrint({
          runner: liveRunner,
          debrief: latestRubricDebrief,
          documentRoot: document,
        });
        latestRubricResult = null;
        latestRubricPresentationKey = null;
        liveRunner.emit();
        setStatus(`FINALIZED · READ ONLY · ${result.finalized.outcome}.`, 'success');
      },
    });
  } catch (error) {
    setStatus(`Finalization failed: ${error.message}`, 'error');
    return { ok: false, reason: error.message };
  }
}

// Instructor-console action. The exported JSON is the COMPLETE instructor
// debrief record: like rubricResult, caseResult intentionally names missed
// findings and scoring detail because the instructor debrief teaches from them.
// The student-facing artifact is renderPrintableCase, which scrubs that content
// (proven in test/case-print.test.js and test/case-confidentiality-regressions.js).
// These are two deliberate tiers; do not route this export to a learner surface.
function downloadDebrief() {
  const liveRunner = ensureRunner();
  liveRunner.pause();
  const rubricStatus = liveRunner.getRubricStatus();
  if (rubricStatus && !rubricStatus.finalized) {
    setStatus('Finalize the live rubric before exporting its debrief.', 'error');
    focusPendingRubricItem(
      document,
      rubricStatus.items.find((item) => item.scoringSource === 'INSTRUCTOR_OBSERVED' && item.points === null)?.id,
    );
    return;
  }
  if (!rubricStatus) {
    liveRunner.logEvent('Case', 'Ended for debrief export', { action: 'end_case' });
  }
  const result = latestRubricDebrief ?? liveRunner.buildDebrief();
  const validation = validateSimulationResult(result);
  if (!validation.ok) {
    setStatus(`Debrief invalid: ${[...validation.missing, ...validation.invalid].join(', ')}`, 'error');
    return;
  }
  const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `overlord-live-sim-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  setStatus('Debrief validated and exported.', 'success');
}

function showLiveSim() {
  document.getElementById('level-map')?.classList.remove('on');
  const courseSelector = document.getElementById('course-selector');
  if (courseSelector) {
    courseSelectorDisplay = courseSelector.style.display;
    courseSelector.style.display = 'none';
  }
  const game = document.getElementById('game');
  if (game) game.style.display = 'none';
  const splash = document.getElementById('splash');
  if (splash) splash.style.display = 'none';
  view.hidden = false;
  view.setAttribute('aria-hidden', 'false');
  view.classList.add('is-open');
  ensureRunner().emit();
  document.getElementById('live-start')?.focus();
}

function closeLiveSim() {
  runner?.pause();
  view.hidden = true;
  view.setAttribute('aria-hidden', 'true');
  view.classList.remove('is-open');
  const courseSelector = document.getElementById('course-selector');
  if (courseSelector && courseSelectorDisplay !== null) {
    courseSelector.style.display = courseSelectorDisplay;
    courseSelectorDisplay = null;
  }
  if (launchSource?.closest('#level-map')) {
    document.getElementById('level-map')?.classList.add('on');
  }
  launchSource?.focus();
}

function registerLaunchButton(button) {
  if (!button || button.dataset.liveSimBound === 'true') return;
  button.dataset.liveSimBound = 'true';
  button.addEventListener('click', (event) => {
    launchSource = event.currentTarget;
    openLaunchChooser();
  });
}

/* LIVE SIM asks who is at this screen: the student gets the workstation in
   its own window, the instructor gets the console, or both on one laptop
   with two screens. Both sides link up on their own. */
function renderLaunchChooser() {
  if (document.getElementById('live-launch-chooser')) return;
  const chooser = document.createElement('div');
  chooser.id = 'live-launch-chooser';
  chooser.className = 'live-launch-chooser';
  chooser.hidden = true;
  chooser.setAttribute('role', 'dialog');
  chooser.setAttribute('aria-modal', 'true');
  chooser.setAttribute('aria-labelledby', 'live-launch-title');
  chooser.innerHTML = `
    <div class="live-launch-card">
      <p class="live-eyebrow">LIVE ANESTHESIA SIM</p>
      <h2 id="live-launch-title">Who is at this screen?</h2>
      <div class="live-launch-options">
        <button type="button" data-launch="student"><strong>STUDENT SIM</strong><span>Pick the patient, review the chart, interview, write the care plan, then work the monitor and talk to Booth. Opens in its own window.</span></button>
        <button type="button" data-launch="instructor"><strong>INSTRUCTOR SIM</strong><span>The console: runs the patient and Booth, reads Booth's notes, sees the student's progress and can move them to any step.</span></button>
        <button type="button" data-launch="both"><strong>BOTH, ONE LAPTOP</strong><span>Console here, student window on your second screen. Everything links automatically.</span></button>
      </div>
      <button type="button" class="live-launch-cancel" data-launch="cancel">CANCEL</button>
    </div>`;
  document.body.append(chooser);
  chooser.addEventListener('click', (event) => {
    const choice = event.target.closest('[data-launch]')?.dataset.launch;
    if (!choice && event.target !== chooser) return;
    chooser.hidden = true;
    if (choice === 'student') openStudentScreen();
    else if (choice === 'instructor') showLiveSim();
    else if (choice === 'both') { showLiveSim(); openStudentScreen(); }
    else launchSource?.focus?.();
  });
  chooser.addEventListener('keydown', (event) => { if (event.key === 'Escape') { chooser.hidden = true; launchSource?.focus?.(); } });
}

function openLaunchChooser() {
  renderLaunchChooser();
  const chooser = document.getElementById('live-launch-chooser');
  chooser.hidden = false;
  chooser.querySelector('[data-launch="student"]')?.focus();
}

function ensureMenuLaunchButtons() {
  registerLaunchButton(document.getElementById('live-sim-launch'));

  const courseSelectorBody = document.querySelector('#course-selector > div');
  if (courseSelectorBody && !document.getElementById('live-sim-course-launch')) {
    const button = document.createElement('button');
    button.id = 'live-sim-course-launch';
    button.className = 'big-btn live-sim-menu-launch';
    button.type = 'button';
    button.textContent = 'LIVE ANESTHESIA SIM';
    courseSelectorBody.insertBefore(button, courseSelectorBody.children[1] ?? null);
  }
  registerLaunchButton(document.getElementById('live-sim-course-launch'));

  const hospitalBar = document.getElementById('hospital-bar');
  if (hospitalBar && !document.getElementById('hospital-live-sim-launch')) {
    const button = document.createElement('button');
    button.id = 'hospital-live-sim-launch';
    button.className = 'hm-btn-live live-sim-menu-launch';
    button.type = 'button';
    button.textContent = 'LIVE SIM';
    hospitalBar.insertBefore(button, hospitalBar.querySelector('.hm-btn-store'));
  }
  registerLaunchButton(document.getElementById('hospital-live-sim-launch'));
}

function observeMenuLaunchers() {
  ensureMenuLaunchButtons();
  const courseSelector = document.getElementById('course-selector');
  if (!courseSelector || typeof MutationObserver === 'undefined') return;
  launchObserver = new MutationObserver(ensureMenuLaunchButtons);
  launchObserver.observe(courseSelector, { childList: true, subtree: true });
}

const CONSOLE_TAB_KEY = 'overlord.console.tab.v1';

function renderAgentKinetics() {
  const mode = runner?.getAgentKinetics?.() ?? 'physiologic';
  for (const button of view?.querySelectorAll?.('[data-agent-kinetics]') ?? []) {
    button.setAttribute('aria-pressed', String(button.dataset.agentKinetics === mode));
  }
}

function showConsoleTab(tab) {
  if (!view) return;
  const panels = view.querySelectorAll('[data-console-panel]');
  if (![...panels].some((panel) => panel.dataset.consolePanel === tab)) return;
  for (const panel of panels) panel.hidden = panel.dataset.consolePanel !== tab;
  for (const button of view.querySelectorAll('[data-console-tab]')) {
    button.setAttribute('aria-selected', String(button.dataset.consoleTab === tab));
  }
  try { globalThis.localStorage?.setItem(CONSOLE_TAB_KEY, tab); } catch { /* storage blocked */ }
}

function showRunTab(tab) {
  if (!view) return;
  for (const panel of view.querySelectorAll('[data-run-panel]')) panel.hidden = panel.dataset.runPanel !== tab;
  for (const button of view.querySelectorAll('[data-run-tab]')) {
    button.setAttribute('aria-pressed', String(button.dataset.runTab === tab));
  }
}

function bindConsoleTabs() {
  for (const button of view.querySelectorAll('[data-console-tab]')) {
    button.addEventListener('click', () => showConsoleTab(button.dataset.consoleTab));
  }
  for (const button of view.querySelectorAll('[data-run-tab]')) {
    button.addEventListener('click', () => showRunTab(button.dataset.runTab));
  }
  let saved = null;
  try { saved = globalThis.localStorage?.getItem(CONSOLE_TAB_KEY); } catch { saved = null; }
  if (saved) showConsoleTab(saved);
}

function bindControls() {
  bindConsoleTabs();
  document.getElementById('live-close')?.addEventListener('click', closeLiveSim);
  document.getElementById('live-start')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    if (mockOrBlocksStart()) return;
    const previousState = liveRunner.getLifecycleState();
    liveRunner.start();
    const resumed = previousState === 'PAUSED';
    if (!resumed) showConsoleTab('run');
    liveRunner.logEvent('Case', resumed ? 'Simulation resumed' : 'Simulation started', {
      action: resumed ? 'resume' : 'start',
    });
    setStatus(resumed ? 'Simulation resumed.' : 'Simulation running.', 'success');
  });
  document.getElementById('live-pause')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    liveRunner.pause();
    liveRunner.logEvent('Case', 'Simulation paused', { action: 'pause' });
    setStatus('Simulation paused.');
  });
  document.getElementById('live-reset')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    latestRubricDebrief = null;
    latestRubricPresentationKey = null;
    clearRubricDraftsOnNextRender = true;
    resetRubricPrintState(document);
    const resetSnapshot = liveRunner.reset();
    caseController?.reset();
    liveRunner.logEvent('Case', 'Simulation reset', { action: 'reset' });
    fillPatientForm(liveRunner.config);
    syncCaseSetupControls(resetSnapshot);
    renderEventLog();
    liveRunner.emit();
    setStatus('Simulation reset.', 'success');
  });
  document.getElementById('live-speed')?.addEventListener('change', (event) => {
    const speed = Number(event.currentTarget.value);
    const liveRunner = ensureRunner();
    liveRunner.setSpeed(speed);
    liveRunner.logEvent('Case', `Speed → ${speed}×`, { action: 'speed', speed });
    liveRunner.emit();
  });
  document.getElementById('live-preoxygenate')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    if (mockOrBlocksStart()) return;
    const status = formatPreoxygenationLifecycleStatus(liveRunner.preoxygenate());
    setStatus(status.message, status.kind);
  });
  document.getElementById('live-rubric-load')?.addEventListener('click', loadSelectedRubricScenario);
  bindRubricActionControls({
    rootElement: view,
    getRunner: ensureRunner,
    onScore: (scored) => {
      latestRubricDebrief = null;
      ensureRunner().emit();
      setStatus(`Instructor score updated · item ${scored.displayNumber} · ${scored.points}/2.`, 'success');
    },
    onNmb: (status) => {
      setStatus(`Administrative NMB target set to TOF ratio ${status.targetTofRatio.toFixed(2)}.`, 'success');
    },
    onError: (error) => setStatus(`Rubric control failed: ${error.message}`, 'error'),
  });
  document.getElementById('live-rubric-finalize')?.addEventListener('click', finalizeLiveRubric);
  document.getElementById('live-rubric-print')?.addEventListener('click', () => {
    const result = runRubricPrintAction({
      runner: ensureRunner(),
      debrief: latestRubricDebrief,
      documentRoot: document,
      printImpl: () => window.print(),
    });
    if (!result.ok) {
      setStatus('Finalize the rubric before printing.', 'error');
    }
  });
  document.getElementById('live-export')?.addEventListener('click', downloadDebrief);
  document.getElementById('live-open-display')?.addEventListener('click', () => {
    window.open('/live-sim-display.html', 'crnaLiveSimDisplay', 'popup,width=1440,height=900');
    ensureRunner().emit();
    setStatus('Display opened; current snapshot published.', 'success');
  });
  document.getElementById('live-open-student')?.addEventListener('click', openStudentScreen);
  document.getElementById('student-link-open')?.addEventListener('click', openStudentScreen);
  document.getElementById('student-link-panel')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-advance-step]');
    if (button) advanceStudent(button.dataset.advanceStep);
  });
  document.getElementById('live-patient-form')?.addEventListener('submit', applyPatient);
  document.getElementById('live-machine-form')?.addEventListener('submit', applyMachine);
  for (const type of ['input', 'change']) {
    document.getElementById('live-machine-form')?.addEventListener(type, (event) => {
      if (event.target?.name) machineFormDirty.add(event.target.name);
      linkFiO2AndFlows(event.currentTarget, event.target?.name, type);
    });
  }
  document.getElementById('live-volatile-dial')?.addEventListener('input', () => {
    volatileSelectionDirty = true;
  });
  document.getElementById('live-volatile-apply')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const dialPercent = Number(document.getElementById('live-volatile-dial')?.value);
    const result = liveRunner.setVolatile({ agent: selectedVolatileAgent, dialPercent });
    if (!result.ok) {
      setStatus(result.reason, 'error');
      return;
    }
    volatileSelectionDirty = false;
    setStatus(`${result.agent} applied at ${result.dialPercent.toFixed(1)}%.`, 'success');
  });
  document.getElementById('live-volatile-off')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const result = liveRunner.setVolatile({ agent: selectedVolatileAgent, dialPercent: 0 });
    if (!result.ok) {
      setStatus(result.reason, 'error');
      return;
    }
    volatileSelectionDirty = false;
    const dial = document.getElementById('live-volatile-dial');
    if (dial) dial.value = '0';
    setStatus(`${result.agent} vaporizer turned off.`, 'success');
  });
  document.getElementById('live-lidocaine-bolus')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const result = liveRunner.giveLidocaineBolus({ doseMgPerKg: 1.5 });
    setClinicalActionStatus('Lidocaine 1.5 mg/kg IV bolus', result);
  });
  document.getElementById('live-lidocaine-infusion-start')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const rateMgPerKgHour = Number(document.getElementById('live-lidocaine-infusion-rate')?.value);
    const result = liveRunner.startLidocaineInfusion({ rateMgPerKgHour });
    setClinicalActionStatus(`Lidocaine infusion ${rateMgPerKgHour} mg/kg/hr`, result);
  });
  document.getElementById('live-lidocaine-infusion-stop')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const result = liveRunner.stopLidocaineInfusion();
    if (result.ok && !result.changed) setStatus('Lidocaine infusion is already off.', 'info');
    else setClinicalActionStatus('Lidocaine infusion stopped', result);
  });
  for (const id of [
    'live-lidocaine-route', 'live-lidocaine-concentration',
    'live-lidocaine-volume', 'live-lidocaine-epinephrine',
  ]) {
    document.getElementById(id)?.addEventListener('input', () => updateRegionalLidocainePreview());
    document.getElementById(id)?.addEventListener('change', () => updateRegionalLidocainePreview());
  }
  document.getElementById('live-lidocaine-regional-administer')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const dose = updateRegionalLidocainePreview(liveRunner.config.weightKg);
    if (!dose) {
      setStatus('Regional Lidocaine inputs are invalid.', 'error');
      return;
    }
    const result = liveRunner.administerRegionalLidocaine({
      route: dose.route,
      concentrationPercent: Number(document.getElementById('live-lidocaine-concentration')?.value),
      volumeMl: Number(document.getElementById('live-lidocaine-volume')?.value),
      epinephrine: document.getElementById('live-lidocaine-epinephrine')?.checked === true,
    });
    setClinicalActionStatus(
      `${dose.route} Lidocaine ${dose.totalMg.toFixed(1)} mg${dose.exceeded ? ' · ABOVE RECOMMENDATION' : ''}`,
      result,
    );
  });
  document.getElementById('live-stimulus-intensity')?.addEventListener('input', (event) => {
    setText('live-stimulus-selection', Number(event.currentTarget.value).toFixed(2));
  });
  document.getElementById('live-stimulus-apply')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const intensity = Number(document.getElementById('live-stimulus-intensity')?.value);
    const result = liveRunner.setSurgicalStimulus(intensity);
    setClinicalActionStatus(`Surgical stimulus ${intensity.toFixed(2)}`, result);
  });
  document.getElementById('live-stimulus-off')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const result = liveRunner.setSurgicalStimulus(0);
    const control = document.getElementById('live-stimulus-intensity');
    if (control) control.value = '0';
    setText('live-stimulus-selection', '0.00');
    if (result.ok && !result.changed) setStatus('Surgical stimulus is already off.', 'info');
    else setClinicalActionStatus('Surgical stimulus off', result);
  });
  document.getElementById('live-lipid-bolus')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const result = liveRunner.giveLipidEmulsionBolus();
    setClinicalActionStatus('20% lipid bolus', result);
  });
  document.getElementById('live-lipid-infusion-start')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const result = liveRunner.startLipidEmulsionInfusion();
    setClinicalActionStatus('20% lipid infusion', result);
  });
  document.getElementById('live-lipid-infusion-stop')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const result = liveRunner.stopLipidEmulsionInfusion();
    if (result.ok && !result.changed) setStatus('20% lipid infusion is already off.', 'info');
    else setClinicalActionStatus('20% lipid infusion stopped', result);
  });
  document.getElementById('live-patient-preset')?.addEventListener('change', (event) => {
    const preset = PATIENT_PRESETS.find((candidate) => candidate.id === event.currentTarget.value);
    if (preset) fillPatientForm({ ...DEFAULT_CONFIG, ...preset.config });
  });
  document.getElementById('live-patient-weightKg')?.addEventListener('input', (event) => {
    updateDosePreviews(event.currentTarget.value);
    updateRegionalLidocainePreview(event.currentTarget.value);
  });
  document.getElementById('live-forced-apnea')?.addEventListener('change', (event) => {
    const liveRunner = ensureRunner();
    liveRunner.setForcedApnea(event.currentTarget.checked);
    liveRunner.emit();
    setStatus(event.currentTarget.checked ? 'Forced apnea imposed.' : 'Forced apnea lifted.', 'success');
  });
  document.getElementById('live-vital-tof-check')?.addEventListener('click', () => document.getElementById('live-check-tof')?.click());
  for (const button of view.querySelectorAll('[data-agent-kinetics]')) {
    button.addEventListener('click', () => {
      const result = ensureRunner().setAgentKinetics(button.dataset.agentKinetics);
      renderAgentKinetics();
      setStatus(result.mode === 'legacy' ? 'Volatile uptake set to INSTANT: Et follows the dial within seconds (concept mode).' : 'Volatile uptake set to REALISTIC: Et rises over minutes with fresh gas flow.', 'success');
    });
  }
  document.getElementById('live-check-tof')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const record = liveRunner.checkTrainOfFour();
    setStatus(
      `TOF checked: ${record.count}/4 · ratio ${record.ratio.toFixed(2)} at ${formatTime(record.tSec)}.`,
      'success',
    );
  });
  document.getElementById('live-mask-ppv')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const result = liveRunner.deliverMaskVentilation({
      durationSeconds: 30,
      tidalVolumeMl: latestSnapshot?.ventSetTV || 500,
      respiratoryRate: latestSnapshot?.ventSetRR || 12,
      cricoidPressure: latestSnapshot?.cricoidPressureActive === true,
    });
    setStatus(
      result.ok
        ? `Mask PPV started · ${result.minuteVentilation.toFixed(1)} L/min for ${result.plannedDurationSec}s.`
        : result.reason,
      result.ok ? 'success' : 'error',
    );
    liveRunner.emit();
  });
  document.getElementById('live-cricoid-toggle')?.addEventListener('click', () => {
    const liveRunner = ensureRunner();
    const wasActive = latestSnapshot?.cricoidPressureActive === true;
    const result = wasActive
      ? liveRunner.releaseCricoidPressure()
      : liveRunner.applyCricoidPressure();
    setStatus(
      result.changed
        ? (wasActive ? 'Cricoid pressure released.' : 'Cricoid pressure applied.')
        : 'Cricoid pressure state unchanged.',
      'success',
    );
    liveRunner.emit();
  });

  for (const button of view.querySelectorAll('[data-airway]')) {
    button.addEventListener('click', () => handleAirway(button.dataset.airway));
  }
  for (const button of view.querySelectorAll('[data-volatile-agent]')) {
    button.addEventListener('click', () => {
      const metadata = VOLATILE_AGENTS.find((entry) => entry.name === button.dataset.volatileAgent);
      if (!metadata) return;
      volatileSelectionDirty = true;
      renderVolatileSelection(metadata.name);
      const dial = document.getElementById('live-volatile-dial');
      if (dial) dial.value = String(metadata.referenceDial);
    });
  }
  for (const button of view.querySelectorAll('[data-drug-action]')) {
    button.addEventListener('click', () => giveDrug(button.dataset.drugAction));
  }
  document.getElementById('live-custom-dose-form')?.addEventListener('submit', giveCustomDrug);
  document.getElementById('live-fluid-form')?.addEventListener('submit', (event) => { event.preventDefault(); fluidAction('bolus'); });
  for (const button of view.querySelectorAll('[data-fluid-action]:not([type=submit])')) {
    button.addEventListener('click', () => fluidAction(button.dataset.fluidAction));
  }
  document.getElementById('live-undo-list')?.addEventListener('click', (event) => {
    const id = event.target?.closest?.('[data-undo-dose]')?.dataset.undoDose;
    if (!id) return;
    const result = ensureRunner().undoDrug(id);
    setStatus(result.ok ? `${result.label} taken back.` : result.reason, result.ok ? 'success' : 'error');
  });
  for (const button of view.querySelectorAll('[data-complication]')) {
    button.addEventListener('click', () => {
      try {
        const result = ensureRunner().injectComplication(button.dataset.complication, { onset: button.dataset.onset ?? 'realistic' });
        setStatus(`${result.type} started (${result.onset === 'instant' ? 'instant, full severity now' : 'realistic, builds over minutes'}).`, 'success');
      } catch (error) {
        setStatus(error.message, 'error');
      }
    });
  }
}

export function initLiveSimView() {
  if (initialized) return;
  view = document.getElementById('live-sim-view');
  if (!view) return;
  initialized = true;
  renderShell();
  bindControls();
  observeMenuLaunchers();
  fillPatientForm(DEFAULT_CONFIG);
  window.showLiveSim = showLiveSim;
}

export { closeLiveSim, openLaunchChooser, showLiveSim };
