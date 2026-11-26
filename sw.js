const CACHE_VERSION = 'v75-save-merge-2026-11-24';
const CACHE_NAME = `overlord-${CACHE_VERSION}`;

const APP_SHELL = [
  '/', '/index.html', '/app.js', '/legacyShim.js', '/legacy/legacy.js',
  '/world-map.js', '/hospital-map.js?v=48', '/course-map-3d.js', '/vendor/GLTFLoader.r128.js',
  '/core/state.js', '/core/auth.js', '/core/sync.js', '/core/gameEngine.js',
  '/core/questionEngine.js', '/core/answerGrading.js', '/core/nodeConfig.js',
  '/core/voss.js', '/core/dailyMission.js', '/core/recallGrader.js',
  '/ui/gameUI.js', '/ui/menus.js',
  '/ui/reviewMode.js', '/ui/sceneRegistry.js', '/assets/css/tokens.css',
  '/ui/ultrasoundTrainerView.js', '/ui/regionalBlocksView.js', '/ui/regionalBlocks.data.js',
  '/assets/css/ultrasound-trainer.css', '/assets/css/regional-blocks.css',
  '/live-sim-display.html', '/assets/css/live-sim.css', '/assets/css/live-sim-display.css',
  '/ui/liveSimView.js', '/ui/liveSimDisplay.js', '/ui/liveWaveformRenderer.js',
  '/ui/liveSimModel.js', '/ui/liveSimTransport.js',
  '/ui/liveCaseView.js', '/ui/liveCaseModel.js', '/ui/patientInterview.js',
  '/ui/simOperator.js', '/ui/simOperatorView.js', '/ui/simScript.js', '/ui/interviewParticipants.js',
  '/ui/carePlanSheet.js', '/ui/modelCarePlan.js', '/ui/modelPlanSpecs.js', '/core/contentSet.js', '/core/pilotKey.js', '/data/world/pilot.json', '/ui/mockOrDay.js', '/data/mock-or-day/index.json',
  '/student.html', '/assets/css/student.css', '/ui/studentWorkflow.js', '/ui/boothDock.js',
  '/ui/boothStudent.js', '/ui/studentChannel.js', '/ui/remoteLink.js', '/ui/remoteLinkView.js', '/ui/boothOrders.js', '/ui/speechAssembler.js',
  '/assets/css/remote-link.css',
  '/crisis-sim/ui/simRunner.js',
  '/crisis-sim/sim/index.js', '/crisis-sim/sim/float32.js', '/crisis-sim/sim/simRandom.js',
  '/crisis-sim/sim/patientPhysiology.js', '/crisis-sim/sim/supportedPopulation.js', '/crisis-sim/sim/drugSystem.js',
  '/crisis-sim/sim/lidocaineSystem.js',
  '/crisis-sim/sim/neuromuscularModel.js',
  '/crisis-sim/sim/airwayProcedureSystem.js',
  '/crisis-sim/sim/ventilatorSystem.js', '/crisis-sim/sim/simulationCore.js',
  '/crisis-sim/sim/scenario/scenarioManager.js', '/crisis-sim/sim/scenario/scenarioLoader.js',
  '/crisis-sim/sim/scenario/scenarioState.js', '/crisis-sim/sim/scenario/scenarioScoring.js',
  '/crisis-sim/sim/scenario/scenarioDebrief.js',
  '/crisis-sim/sim/scenario/rubricLoader.js',
  '/crisis-sim/sim/scenario/rubricScoringSession.js',
  '/crisis-sim/sim/scenario/rubricRules.js',
  '/crisis-sim/sim/scenario/rubricDebrief.js',
  '/crisis-sim/sim/scenario/caseContract.js',
  '/crisis-sim/sim/scenario/caseSession.js',
  '/crisis-sim/sim/scenario/caseFlowSession.js',
  '/crisis-sim/sim/scenario/caseProjections.js',
  '/crisis-sim/sim/scenario/caseDebrief.js',
  '/crisis-sim/sim/scenario/casePhysiologyInputs.js',
  '/crisis-sim/sim/scenario/actionLogger.js',
  '/crisis-sim/sim/scenario/actionCatalog.js',
  '/data/rubrics/carson-newman-standard-iv-induction.json',
  '/data/rubrics/carson-newman-rsi-induction.json',
  '/data/rubrics/carson-newman-anesthesia-emergence.json',
  '/crisis-sim/sim/scenarios/standard_iv_healthy_001.json',
  '/crisis-sim/sim/scenarios/rsi_full_stomach_001.json',
  '/crisis-sim/sim/scenarios/emergence_residual_block_001.json',
  '/crisis-sim/sim/scenarios/rsi_failed_first_attempt_001.json',
  '/crisis-sim/sim/scenarios/cn_preassessment_lap_chole_001.json',
  '/crisis-sim/sim/scenarios/cn_preassessment_npo_mh_001.json',
  '/data/recall-questions.js',
  '/data/recall-questions-atoms.js',
  '/manifest.json',
  // vendored on 2026-11-23 so the classic pages load with no internet (tools/vendor_fetch.py, vendor/README.md)
  '/vendor/three.r128.min.js', '/vendor/leaflet@1.9.4/leaflet.min.js', '/vendor/leaflet@1.9.4/leaflet.min.css',
  '/vendor/fonts/classic.css', '/vendor/fonts/antonio-latin-1.woff2', '/vendor/fonts/antonio-latin-ext-0.woff2', '/vendor/fonts/bebas-neue-latin-1.woff2', '/vendor/fonts/bebas-neue-latin-ext-0.woff2', '/vendor/fonts/inter-latin-1.woff2', '/vendor/fonts/inter-latin-ext-0.woff2', '/vendor/fonts/jetbrains-mono-latin-1.woff2', '/vendor/fonts/jetbrains-mono-latin-ext-0.woff2',
  // modules the pages above came to depend on in the same change
  '/core/merge.js', '/core/userScope.js', '/core/preop.js', '/core/preopWatch.js', '/ui/serverFeatures.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys
        .filter((k) => k.startsWith('overlord-') && k !== CACHE_NAME)
        .map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // The sync API must never be cached, and must never be answered from a cache. The strategy below is
  // cache-first, so a cached GET of a save slot would be served for the life of the cache: the save on
  // another device would change and this one would keep reading the first answer it ever got. Leaving
  // these requests to the network entirely is the only safe thing to do with them.
  if (url.pathname.startsWith('/api/')) return;

  if (url.pathname.startsWith('/data/questions/')) {
    event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(event.request).then((cached) => {
        const networkPromise = fetch(event.request).then((response) => {
          // A gated file (server/gated.mjs: cast, garments, narration behind sign-in) is never kept here: the cache would outlive the session.
          if (response.ok && url.origin === self.location.origin && !response.headers.get('x-overlord-gated')) {
            cache.put(event.request, response.clone());
          }
          return response;
        }).catch(() => cached);
        return cached || networkPromise;
      })
    )
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
