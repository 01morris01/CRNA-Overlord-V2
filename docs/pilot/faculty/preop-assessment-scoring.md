# Pre-anesthesia assessment at a pre-op bay: proposed scoring (unreviewed by faculty)

Branch `pilot/preop2`, 28 Nov 2026. Code: `world/js/preop_core.js` (interview answers and scoring), `world/js/preop_ui.js` (the sheet),
`world/preop.css`. Checks: `node --test tools/preop.test.mjs` (no browser), `tools/preop_check.py` (EMULATED phone, two patients).

**Standing.** Everything below is proposed scoring written for this build. It has not been reviewed by faculty. It is not a program
rubric and not an NBCRNA or NCE rule. The comparison values for ASA class, risks and plan come from the pilot set's draft answer
keys (AI-drafted, `reviewStatus: draft`), which the server releases to a student only after that student's assessment is on record.

## What the student does

1. **Chart.** Ten sections of the patient's chart (case, allergies, history, home medications, given in hospital, vital signs,
   laboratory, studies, notes, orders/consents/blood bank), opened in place. Sections opened are recorded, not scored.
2. **Interview.** Fixed questions to the patient and the pre-op nurse. Each answer is a field of the chart, quoted, with the field
   named under it; a question the chart cannot answer says so. "Examine the airway" shows the chart's recorded airway exam.
   No AI is used. Where the server has an AI patient, the Student Workstation's free conversation is offered as a labelled extra.
3. **Assessment.** Allergies; last solids and last clear liquids; Mallampati class; difficult airway anticipated (No / Possible /
   Yes); airway notes; ASA physical status (I to VI, E); risks found; plan. All but airway notes are required.
4. **Debrief.** Each criterion with its labels, what was found and what was missed, the points, and the sources.

## Criteria

Labels: **S** sourced (the reason for the criterion is in the cited document); **A** engineering assumption; **F** needs faculty.

| # | Criterion | Points | How it is scored | Labels |
|---|---|---|---|---|
| 1 | The interview covered the history | 5 (1 each) | Asked the scripted question on previous anesthetics; medicines; allergies; last food and drink; family anesthetic problems | S [1] for previous anesthetics and medical therapy; A for the other three and for "credit for asking" |
| 2 | Allergies recorded as the chart has them | 1 per allergy | Each chart allergy's name (any word of 4+ letters) in the student's allergy field; with none on the chart, "none", "no known", "NKA" or "NKDA" | S [1] (review of the record); A (matching by name) |
| 3 | Fasting times recorded as the chart has them | 1 each | The 24-hour times in the chart's last-solids and last-clears fields appear in the student's entries | S [4][5] (fasting status bears on aspiration risk); A (only agreement with the chart is scored, not adequacy) |
| 4 | Airway assessed | 3 | Examined at the bedside (1); Mallampati class equals the chart's recorded class (1); anticipated difficulty equals the recorded call (1), one step away earns 0.5 | S [6] [1] [7]; A (the recorded exam is treated as what the student found); F (the half point for one step away) |
| 5 | ASA physical status | 3 | Class equals the key's (2), one class away (1); E modifier equals the key's (1) | S [3]; F (the key's class is a draft; several keys say themselves that their class needs faculty judgement); A (half credit) |
| 6 | Risks found | 2 per major/critical red flag, 1 per minor | Any of the key's own keywords for that red flag appears at the start of a word in the student's risks, plan or airway notes | F (the red flags are the draft key's); A (keyword matching) |
| 7 | Plan covers the key's plan items | 1 each | Same keyword rule against the key's plan items | F; A |

Criteria 5 to 7 are shown as "not graded" when the key is not available (signed out, or a copy with no key).
Score = points earned / points available across graded criteria. Every submission is kept; the debrief shows earlier percentages.

## Sources (citation checked 28 Nov 2026; what was and was not re-read)

1. American Society of Anesthesiologists. Basic Standards for Preanesthesia Care. Last amended Oct 15, 2025. https://www.asahq.org/standards-and-practice-parameters/basic-standards-for-preanesthesia-care (page read).
2. Apfelbaum JL, et al. Practice advisory for preanesthesia evaluation. Anesthesiology 2012;116(3):522-538. doi:10.1097/ALN.0b013e31823c1067 (citation only).
3. ASA Statement on ASA Physical Status Classification System (asahq.org; now redirected to a 2026 copy in Anesthesiology Open). The current text could not be read (paywall); class names as commonly published. **Faculty to confirm.**
4. ASA Practice Guidelines for Preoperative Fasting. Anesthesiology 2017;126(3):376-393. doi:10.1097/ALN.0000000000001452 (citation only).
5. Joshi GP, et al. 2023 ASA Practice Guidelines for Preoperative Fasting: modular update. Anesthesiology 2023;138(2):132-151. doi:10.1097/ALN.0000000000004381 (citation only).
6. Apfelbaum JL, et al. 2022 ASA Practice Guidelines for Management of the Difficult Airway. Anesthesiology 2022;136(1):31-81. doi:10.1097/ALN.0000000000004002 (citation only; recommendation wording not re-read).
7. Mallampati SR, et al. A clinical sign to predict difficult tracheal intubation. Can Anaesth Soc J 1985;32(4):429-434. doi:10.1007/BF03011357. The charts use four classes (the Samsoon and Young 1987 modification; that citation was not checked).

## Questions for faculty

- Are these the right seven criteria for a student pre-anesthesia assessment, and are the weights sensible?
- Should the interview be scored on what was asked at all (criterion 1), or only on what the assessment shows?
- Criterion 4 treats the chart's recorded airway exam as the student's own finding. Is that acceptable for practice, or should
  the exam be presented differently (images, or findings withheld until the student chooses what to examine)?
- ASA class: is half credit for one class away right? Several draft keys (for example p61) say their own class needs faculty judgement.
- Keyword matching (criteria 6 and 7) can miss correct wording and credit a keyword used wrongly. Is it acceptable as practice
  feedback, with the found/missed list shown, until a reviewer reads submissions?
- Fasting: only agreement with the chart is scored. Should the adequacy of the fast against the ASA intervals be its own criterion?
