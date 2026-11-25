# case: Emergence with a residual block (pilot)

> AI-drafted for this project; awaiting faculty review. Nothing on this page has been validated.

- Item: `pilot_emergence_001` (case)
- Version (SHA-256 of the content): `1641cc84f8fb17cfdcc52fbbf6bd78a50bc7c7d7713a4a1b41af88a4a3823dd6`
- Content files: `data/pilot-original/scenarios/pilot_emergence_001.json`
- Sign-off record: `docs/pilot/faculty/signoffs/case--pilot_emergence_001.json`

**Objective.** Bring a low-risk adult from the end of surgery to a patent airway without the tube, breathing adequately, and hand over in recovery.

**What it is.** An intubated, ventilated adult at the end of surgery with a train-of-four ratio below 0.9. The learner stops the anesthetic, measures, antagonizes and extubates awake. Scored against the checklist `pilot-emergence-extubation` (see its own page).

## Expected responses

- 1. Confirm with the team that the procedure is ending before you begin to wake the patient.
- 2. Turn off the anesthetic before the tube comes out.
- 3. Check the train of four, antagonize a residual block, and do not extubate until the ratio is 0.9 or more. (critical)
- 4. Suction the mouth and pharynx before the tube comes out.
- 5. Remove the eye tape.
- 6. Assess breathing: regular, with adequate rate, tidal volume and minute ventilation. (critical)
- 7. Wait until the patient opens their eyes and follows a command. (critical)
- 8. Check the patient is hemodynamically stable, with the oximeter reading 90% or more, before removing the tube.
- 9. Deflate the cuff and remove the tube.
- 10. Give oxygen by face mask, keep the oximeter on, and confirm the airway is open and the patient is breathing. (critical)
- 11. Confirm the patient is stable for transfer, go with them, and give a verbal report to the recovery nurse.

## Teaching points shown in the debrief

- A train-of-four ratio of 0.9 or more is confirmed before extubation.
- Adequate breathing and an awake patient come before the tube is removed.
- Oxygen and a verbal handover follow.

## Engine thresholds this case sets (engineering assumptions unless a checklist reference says otherwise)

- `weightKg`: 70
- `tofRecoveryRatio`: 0.9
- `spontaneousRrMin`: 8
- `spontaneousTvMinMlPerKg`: 5
- `spontaneousMvMin`: 4
- `reversalDrugs`: ["Sugammadex","Neostigmine"]
- starting state: {"instructorNmbTarget":{"targetTofRatio":0.5},"preconditioningDurationSeconds":600}; {"oxygenOn":true,"fio2":0.5,"ventMode":"vcv","airway":"ett","ivAccess":"20g peripheral","vaporizerDial":2,"vaporizerAgent":"Sevoflurane","tidalVolume":450,"respiratoryRate":12,"peep":5}

## Known limitations

- No complication is scripted and no intubation attempt is scripted to fail.
- In the building the patient profile in this file is replaced by the scheduled patient's own age, sex, size and chart vital signs; comorbidities do not change the simulated physiology.
- Whether a drug, dose or setting suited the patient is not judged.
- The simulator's physiology is described, with its known defects, in docs/pilot/ENGINE.md.

## References

- DAS-EXT-2012: Popat M, Mitchell V, Dravid R, Patel A, Swampillai C, Higgs A. Difficult Airway Society Guidelines for the management of tracheal extubation. Anaesthesia 2012;67(3):318-340. https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x
- FDA-SEVOFLURANE: Sevoflurane, USP (inhalation) - FDA prescribing information (Baxter Healthcare Corporation), SPL set id 22700993-851a-48aa-941e-1d2b6b04081f, label effective 2025-04-30. https://api.fda.gov/drug/label.json?search=openfda.generic_name:%22sevoflurane%22&limit=3
- ASA-NMB-2023: Thilen SR, Weigel WA, Todd MM, et al. 2023 American Society of Anesthesiologists Practice Guidelines for Monitoring and Antagonism of Neuromuscular Blockade. Anesthesiology 2023;138(1):13-41. https://journals.lww.com/anesthesiology/fulltext/10.1097/aln.0000000000004379~2023-american-society-of-anesthesiologists-practice
- APSF-EYE-2005: Okwuone CO. Anesthesia May Predispose Patients to Corneal Abrasions (letter to the editor). APSF Newsletter 2005;20(3), Fall 2005. https://www.apsf.org/article/anesthesia-may-predispose-patients-to-corneal-abrasions/
- FDA-SUGAMMADEX: Sugammadex injection - FDA prescribing information (Zydus Pharmaceuticals USA Inc. (generic of Bridion)), SPL set id 21028965-598b-4cfa-a614-5c28ed40306a, label effective 2026-07-02. https://api.fda.gov/drug/label.json?search=openfda.generic_name:%22sugammadex%22&limit=3
- ASA-DAW-2022: Apfelbaum JL, Hagberg CA, Connis RT, et al. 2022 American Society of Anesthesiologists Practice Guidelines for Management of the Difficult Airway. Anesthesiology 2022;136(1):31-81. https://journals.lww.com/anesthesiology/fulltext/10.1097/aln.0000000000004002~2022-american-society-of-anesthesiologists-practice
- ASA-PACU-2024: American Society of Anesthesiologists. Standards for Postanesthesia Care. Approved October 27, 2004; last amended October 23, 2024. https://www.asahq.org/standards-and-practice-parameters/standards-for-postanesthesia-care
- AANA-STD-2019: American Association of Nurse Anesthesiology. Standards for Nurse Anesthesia Practice. Revised by the AANA Board of Directors February 2019 (copyright 2019); copy published by AANA on Issuu 23 February 2023. https://issuu.com/aanapublishing/docs/standards_for_nurse_anesthesia_practice_2.23
