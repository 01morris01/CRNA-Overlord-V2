# Crisis drill checks

| Check | Command | What it holds |
|---|---|---|
| Engine: recovery, arrest, cooling, timed MH rule | `cd crisis-sim && npx vitest run test/crisis-recovery.test.js` | 19 tests |
| Engine: timed anaphylaxis rule (dose, route, repeat and infusion, trigger, grade, fluids) | `cd crisis-sim && npx vitest run test/crisis-anaphylaxis.test.js` | 16 tests; 14 would fail on the original rule, 2 pin it |
| Both drills: untreated deteriorates, correct treatment recovers, partial or wrong treatment does not, regimens matched to sources, adherence and outcome separate, labels match the engine | `cd crisis-sim && npx vitest run test/crisis-drill.test.js` | 59 tests |
| S8: every room action walked against the engine; both drills' actions | `node tools/effects_check.mjs` | 16 checks |
| Sensitivity grid and its direction checks | `node tools/crisis_sensitivity.mjs` | about 250 runs, 24 checks, about one minute |
| Both drills through the real page, treated and untreated, plus the S8 labels in an ordinary case | `python3 tools/dev_server.py 8211` then `uv run --with playwright python3 tools/crisis_check.py OUT tools/test-account.example.json 8211` | about 12 minutes |
| Anaphylaxis response surface | `node tools/crisis_surface.mjs` | about 520 engine runs, three minutes |
| Faculty packets | `uv run --with matplotlib python3 tools/crisis_packet.py all` | regenerates both `PACKET.md` files and their plots |
