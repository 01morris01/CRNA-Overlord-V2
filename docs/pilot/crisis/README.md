# Crisis drill checks

| Check | Command | What it holds |
|---|---|---|
| Engine: recovery, arrest, cooling, MH profile | `cd crisis-sim && npx vitest run test/crisis-recovery.test.js` | 18 tests |
| Drill: untreated deteriorates, correct treatment recovers, partial or wrong treatment does not, debrief names actions and times, labels match the engine | `cd crisis-sim && npx vitest run test/crisis-drill.test.js` | 29 tests |
| S8: every room action walked against the engine; table, labels, ordinary case has no crisis | `node tools/effects_check.mjs` | 13 checks |
| The drill through the real page, treated and untreated, plus the S8 labels in an ordinary case | `python3 tools/dev_server.py 8211` then `uv run --with playwright python3 tools/crisis_check.py OUT tools/test-account.example.json 8211` | 45 checks, about 9 minutes |
| Faculty packet | `uv run --with matplotlib python3 tools/crisis_packet.py malignant-hyperthermia` | regenerates `malignant-hyperthermia/PACKET.md` and three plots |
