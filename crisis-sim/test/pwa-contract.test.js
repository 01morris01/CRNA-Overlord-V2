import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '../..');
const sw = readFileSync(resolve(root, 'sw.js'), 'utf8');

const requiredAppShellEntries = [
  '/live-sim-display.html',
  '/assets/css/live-sim.css',
  '/assets/css/live-sim-display.css',
  '/ui/liveSimView.js',
  '/ui/liveSimDisplay.js',
  '/ui/liveWaveformRenderer.js',
  '/ui/liveSimModel.js',
  '/ui/liveSimTransport.js',
  '/crisis-sim/ui/simRunner.js',
  '/crisis-sim/sim/index.js',
  '/crisis-sim/sim/float32.js',
  '/crisis-sim/sim/simRandom.js',
  '/crisis-sim/sim/patientPhysiology.js',
  '/crisis-sim/sim/drugSystem.js',
  '/crisis-sim/sim/lidocaineSystem.js',
  '/crisis-sim/sim/neuromuscularModel.js',
  '/crisis-sim/sim/airwayProcedureSystem.js',
  '/crisis-sim/sim/ventilatorSystem.js',
  '/crisis-sim/sim/simulationCore.js',
  '/crisis-sim/sim/scenario/scenarioManager.js',
  '/crisis-sim/sim/scenario/scenarioLoader.js',
  '/crisis-sim/sim/scenario/scenarioState.js',
  '/crisis-sim/sim/scenario/scenarioScoring.js',
  '/crisis-sim/sim/scenario/scenarioDebrief.js',
  '/crisis-sim/sim/scenario/rubricLoader.js',
  '/crisis-sim/sim/scenario/rubricScoringSession.js',
  '/crisis-sim/sim/scenario/rubricRules.js',
  '/crisis-sim/sim/scenario/rubricDebrief.js',
  '/crisis-sim/sim/scenario/actionLogger.js',
  '/crisis-sim/sim/scenario/actionCatalog.js',
  '/data/rubrics/carson-newman-standard-iv-induction.json',
  '/data/rubrics/carson-newman-rsi-induction.json',
  '/data/rubrics/carson-newman-anesthesia-emergence.json',
  '/crisis-sim/sim/scenarios/standard_iv_healthy_001.json',
  '/crisis-sim/sim/scenarios/rsi_full_stomach_001.json',
  '/crisis-sim/sim/scenarios/emergence_residual_block_001.json',
  '/crisis-sim/sim/scenarios/rsi_failed_first_attempt_001.json',
  // Preanesthesia case feature: browser-loaded UI + runtime modules and assets.
  '/ui/liveCaseView.js',
  '/ui/liveCaseModel.js',
  '/ui/patientInterview.js',
  // Booth, the sim operator.
  '/ui/simOperator.js',
  '/ui/simOperatorView.js',
  '/ui/simScript.js',
  '/ui/interviewParticipants.js',
  // Mock OR Day: care plan sheet, chart picker, schedule index.
  '/ui/carePlanSheet.js',
  '/ui/mockOrDay.js',
  '/data/mock-or-day/index.json',
  // Student workstation and talking to Booth.
  '/student.html',
  '/assets/css/student.css',
  '/ui/studentWorkflow.js',
  '/ui/boothDock.js',
  '/ui/boothStudent.js',
  '/ui/studentChannel.js',
  '/crisis-sim/sim/scenario/caseContract.js',
  '/crisis-sim/sim/scenario/caseSession.js',
  '/crisis-sim/sim/scenario/caseFlowSession.js',
  '/crisis-sim/sim/scenario/caseProjections.js',
  '/crisis-sim/sim/scenario/caseDebrief.js',
  '/crisis-sim/sim/scenario/casePhysiologyInputs.js',
  '/crisis-sim/sim/scenarios/cn_preassessment_lap_chole_001.json',
  '/crisis-sim/sim/scenarios/cn_preassessment_npo_mh_001.json',
];

function appShellEntries() {
  const literal = sw.match(/const APP_SHELL = \[([\s\S]*?)\n\];/)?.[1] ?? '';
  return [...literal.matchAll(/'([^']+)'/g)].map(([, entry]) => entry);
}

describe('live simulation PWA contract', () => {
  it('bumps the service worker version for installed clients', () => {
    expect(sw).toContain("const CACHE_VERSION = 'v75-save-merge-2026-11-24';");      // bumped with the save merge: a client on the old core/sync.js would write a stale copy back
    expect(sw).not.toContain("const CACHE_VERSION = 'v74-program-2026-11-22';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v73-labels-optin-2026-11-18';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v72-twin-stick-2026-11-18';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v71-save-sync-2026-11-17';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v70-complete-model-care-plans-2026-10-20';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v65-voices-timing-2026-10-19';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v64-interview-proxy-2026-10-19';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v63-vent-form-sync-2026-10-18';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v62-booth-instructor-desk-2026-10-18';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v60-student-workstation-2026-10-18';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v59-mock-or-day-2026-10-14';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v58-sim-operator-booth-2026-10-14';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v57-voice-patient-interview-2026-07-26';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v61-instructor-student-sim-2026-10-18';");
    expect(sw).toContain('v75-save-merge');
    expect(sw).not.toContain("const CACHE_VERSION = 'v69-drugs-fluids-booth-orders-2026-10-20';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v68-remote-link-2026-10-20';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v67-cn-rubric-patients-2026-10-20';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v66-onset-tof-2026-10-19';");
    expect(sw).toContain("'/hospital-map.js?v=48'");
    expect(sw).not.toContain("const CACHE_VERSION = 'v56-anesthesia-case-brief-2026-07-26';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v55-preanesthesia-ultrasound-2026-07-22';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v54-preanesthesia-cases-2026-07-20';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v53-ultrasound-trainer-2026-07-22';");
    expect(sw).not.toContain("const CACHE_VERSION = 'v53-rubric-debrief-2026-07-17';");
    expect(sw).not.toContain('v52-live-sim-lidocaine-2026-07-15');
  });

  it('pre-caches every live view and browser engine dependency', () => {
    for (const entry of requiredAppShellEntries) {
      expect(sw, `missing ${entry}`).toContain(`'${entry}'`);
    }
  });

  it('resolves every app-shell URL to a local file so cache installation cannot abort', () => {
    const entries = appShellEntries();
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      const pathname = entry.split('?')[0];
      const localPath = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
      expect(existsSync(resolve(root, localPath)), `${entry} -> ${localPath}`).toBe(true);
    }
    const normalized = entries.map((entry) => entry.split('?')[0]);
    expect(new Set(normalized).size).toBe(normalized.length);
  });

  // The save-sync API. The fetch strategy below is cache-first, so a cached GET of a save slot would be
  // served for the life of the cache and a second device's progress would never arrive. The worker has to
  // decline these requests outright, which is a behaviour worth a test rather than a comment.
  it('leaves the sync API entirely to the network', () => {
    const listeners = new Map();
    runInNewContext(sw, {
      caches: { open: async () => { throw new Error('the cache must not be consulted for /api/'); } },
      fetch: async () => { throw new Error('the worker must not fetch /api/ itself'); },
      self: {
        addEventListener: (type, listener) => listeners.set(type, listener),
        skipWaiting: () => {},
        clients: { claim: async () => {} },
        location: { origin: 'https://overlord.test' },
      },
      URL,
    });
    const fetchListener = listeners.get('fetch');
    for (const path of ['/api/sync/health', '/api/sync/save?slot=world', '/api/sync/me']) {
      let responded = false;
      fetchListener({
        request: { method: 'GET', url: 'https://overlord.test' + path },
        respondWith: () => { responded = true; },
      });
      expect(responded, `${path} was answered by the service worker`).toBe(false);
    }
  });

  it('precaches the sync client alongside the auth module that imports it', () => {
    // core/auth.js is in the app shell and now imports core/sync.js. If the import is not precached too,
    // an offline first load resolves auth.js from the cache and then fails on a module it cannot fetch.
    expect(sw).toContain("'/core/sync.js'");
  });

  it('evicts only prior Overlord caches while preserving unrelated Cache Storage entries', async () => {
    const listeners = new Map();
    const deleted = [];
    runInNewContext(sw, {
      caches: {
        keys: async () => [
          'overlord-v75-save-merge-2026-11-24',
          'overlord-v74-program-2026-11-22',
          'overlord-v73-labels-optin-2026-11-18',
          'overlord-v72-twin-stick-2026-11-18',
          'overlord-v71-save-sync-2026-11-17',
          'overlord-v70-complete-model-care-plans-2026-10-20',
          'overlord-v65-voices-timing-2026-10-19',
          'overlord-v64-interview-proxy-2026-10-19',
          'overlord-v63-vent-form-sync-2026-10-18',
          'overlord-v62-booth-instructor-desk-2026-10-18',
          'overlord-v61-instructor-student-sim-2026-10-18',
          'overlord-v60-student-workstation-2026-10-18',
          'overlord-v59-mock-or-day-2026-10-14',
          'overlord-v58-sim-operator-booth-2026-10-14',
          'overlord-v57-voice-patient-interview-2026-07-26',
          'overlord-v56-anesthesia-case-brief-2026-07-26',
          'overlord-v55-preanesthesia-ultrasound-2026-07-22',
          'overlord-v54-preanesthesia-cases-2026-07-20',
          'overlord-v52-live-sim-lidocaine-2026-07-15',
          'workbox-precache-v1',
          'hospital-offline-data',
        ],
        delete: async (key) => { deleted.push(key); return true; },
      },
      self: {
        addEventListener: (type, listener) => listeners.set(type, listener),
        skipWaiting: () => {},
        clients: { claim: async () => {} },
      },
      URL,
    });
    let activation;
    listeners.get('activate')({ waitUntil: (promise) => { activation = promise; } });
    await activation;
    expect(deleted).toEqual([
      'overlord-v74-program-2026-11-22',
      'overlord-v73-labels-optin-2026-11-18',
      'overlord-v72-twin-stick-2026-11-18',
      'overlord-v71-save-sync-2026-11-17',
      'overlord-v70-complete-model-care-plans-2026-10-20',
      'overlord-v65-voices-timing-2026-10-19',
      'overlord-v64-interview-proxy-2026-10-19',
      'overlord-v63-vent-form-sync-2026-10-18',
      'overlord-v62-booth-instructor-desk-2026-10-18',
      'overlord-v61-instructor-student-sim-2026-10-18',
      'overlord-v60-student-workstation-2026-10-18',
      'overlord-v59-mock-or-day-2026-10-14',
      'overlord-v58-sim-operator-booth-2026-10-14',
      'overlord-v57-voice-patient-interview-2026-07-26',
      'overlord-v56-anesthesia-case-brief-2026-07-26',
      'overlord-v55-preanesthesia-ultrasound-2026-07-22',
      'overlord-v54-preanesthesia-cases-2026-07-20',
      'overlord-v52-live-sim-lidocaine-2026-07-15',
    ]);
  });
});
