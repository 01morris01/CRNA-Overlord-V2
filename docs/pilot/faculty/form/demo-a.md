# form: Demonstration form A: 64 questions, 24 per sitting

> AI-drafted for this project; awaiting faculty review. Nothing on this page has been validated.

- Item: `demo-a` (form)
- Version (SHA-256 of the content): `f31d5ce5a148ae5f97dc1540564612a3624093054c83b3b59addcf7aeb1fd39d`
- Content files: `data/exam/forms.json`
- Sign-off record: `docs/pilot/faculty/signoffs/form--demo-a.json`

**Objective.** A sitting of the in-game practice exam that samples every learning objective the pilot teaches. A pool of 64 AI-drafted questions on the topics the game teaches. 14 of them, one per learning objective, are set aside for practice review and are never asked in a scored sitting; each scored sitting asks 24 of the other 50, spread evenly over the objectives. Offered only in a build whose pilot flag allows demonstration forms.

**On screen.** Demonstration form: questions not yet faculty-reviewed

## Expected responses

Each scored sitting asks 24 of the 50 scored questions (64 on the form less the practice questions): the objectives are taken in turn so none is asked more than once more than another, a question the learner has not been asked before comes first, and the order is shuffled (world/js/exam.js drawItems). The pass mark and the wait between sittings are game rules (world/js/wardrobe.js), owner to confirm.

| Objective | Questions in the pool |
|---|---|
| OBJ-AIR: Airway assessment before anesthesia | 3 |
| OBJ-CAP: Capnography: confirming the tube and reading the waveform | 6 |
| OBJ-EMERGE: Emergence and readiness for extubation | 3 |
| OBJ-INDUCT: Induction drug and relaxant dosing from the FDA label | 5 |
| OBJ-MACH: Pre-anesthesia machine checkout | 3 |
| OBJ-MH: Malignant hyperthermia: recognition and first steps | 4 |
| OBJ-MON: Standard monitoring during anesthesia | 7 |
| OBJ-NMB: Neuromuscular monitoring and reversal | 6 |
| OBJ-NPO: Pre-operative fasting | 3 |
| OBJ-PLEX: Brachial plexus: organization | 5 |
| OBJ-POS: Positioning and nerve protection | 5 |
| OBJ-PREOX: Pre-oxygenation | 5 |
| OBJ-REVERSAL: Reversal agent dosing from the FDA label | 4 |
| OBJ-RSI: Rapid sequence induction, aspiration risk and the failed first attempt | 5 |

## Known limitations

- Every question is AI-drafted and unreviewed; the form is a demonstration form and is offered only when the build allows it.
- Objectives with three questions in the pool repeat a question by the second or third sitting.
- Two sittings are not matched for difficulty: no item statistics exist.
- 14 of the questions are set aside for practice review and are never asked in a scored sitting (DEMO-AIR-003, P2-CAP-003, P2-EMERGE-003, P2-INDUCT-005, DEMO-MACH-003, P2-MH-004, P2-MON-004, P2-NMB-003, P2-NPO-003, P2-PLEX-002, P2-POS-002, P2-PREOX-002, P2-REVERSAL-004, P2-RSI-005).
- The rules for blanks, unfinished hand-ins, withdrawal, abandonment, repeats and practice review are in docs/pilot/EXAM-POLICY.md. Every one is a game rule, owner to confirm. For faculty: is withholding the answers to unanswered questions the teaching you want, and should a withdrawn sitting cost the wait?
- Not the National Certification Examination, not affiliated with the NBCRNA, and no predictor of any real examination.

## References

- Each question page lists its own references.
- Form version 1 (2026-11-22, AI-drafted): First form: all 24 demonstration items.
- Form version 2 (2026-11-24, AI-drafted): Pool of 64 items (the 24 demonstration items and the 40 of pilot set 2); each sitting draws 24, balanced by objective.
- Form version 3 (2026-11-25, AI-drafted): 14 items (one per objective) set aside for practice review; scored sittings draw from the other 50.
