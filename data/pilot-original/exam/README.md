# Pilot set 2: items for the in-game practice exam

Forty original multiple-choice items (`items/pilot-set-2.json`), six new objectives (`objectives-2.json`) and the sources they cite (`sources-2.json`), in the schemas of `data/exam/schema/` on branch `pilot/progression`.

**Nothing here is faculty-reviewed.** Every item is `AI-drafted` and `draft-unreviewed`. Each was written from open primary sources (ASA, DAS, MHAUS, FDA labels on DailyMed, StatPearls) loaded on 2026-11-23. No question bank, review book or textbook was used.

Check: `node tools/pilot_exam_check.mjs` and `node --test tools/pilot_exam.test.mjs`.

## Merging into `data/exam/` once `pilot/progression` lands

1. Copy `items/pilot-set-2.json` to `data/exam/items/` and add `"items/pilot-set-2.json"` to the `items` list of `data/exam/index.json`.
2. Append the six entries of `objectives-2.json` to `data/exam/objectives.json`.
3. Append to `data/exam/sources.json` each entry of `sources-2.json` whose `id` is not already there (eight ids are shared and name the same document).
4. Run `node tools/exam_check.mjs`. No form lists these items yet; a demonstration form must carry the demonstration label, and a reviewed form may hold only faculty-approved items.
