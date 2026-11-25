# Sedation and CO2 workstream: exact blocker and what stays tracked

**Status: blocked by a provider safeguard, not by the code.** Roadmap rows S2, S3 (model parts), V2 and the breathing parts of S9.

## What was blocked, exactly
- 13 Nov 2026: a literature review for the breathing model (run by an Opus 5.5 worker) was stopped by Anthropic's safeguards with the flag `[bio]`.
- 23 Nov 2026: a Fable 5.2 worker assigned "sedation as a runnable case, the 21 unsourced parameters, three breathing defects, CO2 display and the CO2 faculty packet" was stopped by the same safeguard (`[bio]`, request id req_011ChKKtuaznDiaEkJeDGnkv) at the moment it moved from the engine layer to the room layer. Its branch `pilot/sedation-co2` holds no commits.
- The boundary as observed: tasks that combine sedative/opioid dose-response on breathing with implementation work were refused. Reading, running and reporting on the existing code (the engine trace of 22 Nov, the crisis work, the neuraxial model's breathing effect at high block) were not refused.
- The lead session is under the same safeguard and has not attempted the work by hand or rephrased it.

## What exists and is preserved
- The engine already models spontaneous rate, tidal volume, drug depression, apnea and recovery; an experimental sedation layer (airway obstruction, oxygen by cannula, CO2 response) is merged and switched on by nothing. Details with file:line and probe runs: `docs/pilot/ENGINE.md` sections A, B, H; probes in `tools/engine_probes/` (re-runnable).
- Five expected-failure tests pin the open behaviour (`crisis-sim/test/sedation-evidence.test.js`, `sedation-experimental.test.js`, `co2-kinetics.test.js`).
- Three CO2 worked cases for both rules as time series: `tools/engine_probes/co2/`.
- The endoscopy "proceed as booked: sedation" choice remains recorded and not run, and says so on screen.

## Open questions for faculty (unchanged by the block)
1. Which CO2 rule to teach (the 'stores' rule settles a resting adult about 5 mmHg low).
2. Total body weight or ideal body weight for dead space and CO2 production (the 139 kg example).
3. The 21 unsourced parameters of the sedation layer: each needs a source or a faculty value.
4. Whether propofol alone should be able to produce apnea in the default engine, and remifentanil's effect on breathing (tracked, currently none).
5. Spontaneous rate under full neuromuscular block (currently stays at baseline).

## Route to finish
- A person (faculty or developer), or a different model in a new session, takes the work order in `~/Developer/crna-builds/overlord-pilot/AGENT_BRIEF.md` history ("Sedation and CO2 work") with ENGINE.md as the starting point.
- Until then: permitted regression checks continue (the suites above run on every integration), the capnogram clipping at 50 mmHg and PaCO2 display remain listed as display work, and no new sedation physiology is added by this workstream.
