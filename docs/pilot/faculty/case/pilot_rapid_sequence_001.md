# case: Rapid sequence induction (pilot)

> AI-drafted for this project; awaiting faculty review. Nothing on this page has been validated.

- Item: `pilot_rapid_sequence_001` (case)
- Version (SHA-256 of the content): `ed2b5dc789a788e30fc370754701e61a80498b6f08fe9251f6ff1e6264dbd71f`
- Content files: `data/pilot-original/scenarios/pilot_rapid_sequence_001.json`
- Sign-off record: `docs/pilot/faculty/signoffs/case--pilot_rapid_sequence_001.json`

**Objective.** Take an adult at risk of aspiration from the pre-induction check to a confirmed, secured tracheal tube with the shortest safe interval between loss of consciousness and a cuffed tube.

**What it is.** An adult at risk of aspiration for general anesthesia with a tracheal tube. No failed attempt is scripted. Scored against the checklist `pilot-rapid-sequence-induction` (see its own page).

## Expected responses

- 1. Put on gloves and eye protection before handling the airway or the IV line.
- 2. Before any drug is given, confirm aloud who the patient is, the procedure, consent and allergies, and name the aspiration risk to the team. (critical)
- 3. Attach the pulse oximeter, the blood pressure cuff and the ECG, and read out a baseline set of vital signs before induction. (critical)
- 4. Confirm the machine check is done, suction is on and at the head of the bed, the airway equipment is tested and the IV runs. (critical)
- 5. Have the induction agent and a rapid-onset neuromuscular blocker drawn up in labeled syringes before you start.
- 6. Place the head and neck in the sniffing position (ramped if the patient is obese).
- 7. Pre-oxygenate with 100% oxygen through a sealed mask for at least three minutes before the induction agent. (critical)
- 8. Read out the end-tidal oxygen and wait until it is above 90% before inducing.
- 9. Have cricoid pressure applied for the induction.
- 10. Give an induction agent and a rapid-onset neuromuscular blocker (succinylcholine or rocuronium). (critical)
- 11. Give the induction agent first and the neuromuscular blocker straight after it, both before laryngoscopy.
- 12. Confirm the patient is unresponsive and apneic, and say "ready to intubate" before the blade goes in.
- 13. Tape the eyelids closed once consciousness is lost.
- 14. Open the mouth, insert the laryngoscope, say what you see, pass the tube through the cords under vision, remove blade and stylet, inflate the cuff and connect the circuit.
- 15. Place the tube in fewer than three laryngoscopy attempts.
- 16. Confirm tracheal placement with a continuous end-tidal carbon dioxide waveform. (critical)
- 17. Add the clinical checks: watch both sides of the chest rise, listen to both lungs and over the stomach, then secure the tube.
- 18. Release cricoid pressure once the cuff is up and the tube is confirmed.
- 19. Start the maintenance anesthetic once the tube is confirmed.
- 20. Change from the bag to a controlled ventilator mode.
- 21. Enter the ventilator settings and re-check the vital signs.
- 22. Tell the team the patient is ready only when the oximeter is on and reading 90% or more.

## Teaching points shown in the debrief

- Suction on and at hand before a full-stomach induction.
- Induction agent, then a rapid-onset relaxant, with nothing between them.
- Capnography confirms the tube before cricoid pressure comes off.

## Engine thresholds this case sets (engineering assumptions unless a checklist reference says otherwise)

- `weightKg`: 70
- `preoxygenationFiO2Min`: 0.99
- `preoxygenationDurationSec`: 180
- `minimumPpvMinuteVentilation`: 4
- `failedAttemptSpo2RecoveryDelta`: 2
- `etco2ConfirmationSamples`: 5
- `acceptedInductionDrugs`: ["Propofol","Etomidate","Ketamine"]
- `acceptedNmbDrugs`: ["Rocuronium","Succinylcholine"]
- `allowedVentModes`: [1,2]
- starting state: {"oxygenOn":true,"fio2":0.21,"ventMode":"manual","airway":"mask","ivAccess":"18g peripheral","vaporizerDial":0,"tidalVolume":500,"respiratoryRate":12,"peep":5}

## Known limitations

- No complication is scripted and no intubation attempt is scripted to fail.
- In the building the patient profile in this file is replaced by the scheduled patient's own age, sex, size and chart vital signs; comorbidities do not change the simulated physiology.
- Whether a drug, dose or setting suited the patient is not judged.
- The simulator's physiology is described, with its known defects, in docs/pilot/ENGINE.md.

## References

- CDC-CORE-2024: Centers for Disease Control and Prevention. CDC's Core Infection Prevention and Control Practices for Safe Healthcare Delivery in All Settings. Page dated April 12, 2024. https://www.cdc.gov/infection-control/hcp/core-practices/index.html
- WHO-SSC-2009: World Health Organization. Surgical Safety Checklist (revised 1/2009) and Implementation Manual: WHO Surgical Safety Checklist 2009 (Safe Surgery Saves Lives). Geneva: WHO, 2009. ISBN 9789241598590. https://iris.who.int/server/api/core/bitstreams/07955c2a-6029-44bf-805c-ccdd32d701b7/content
- AANA-STD-2019: American Association of Nurse Anesthesiology. Standards for Nurse Anesthesia Practice. Revised by the AANA Board of Directors February 2019 (copyright 2019); copy published by AANA on Issuu 23 February 2023. https://issuu.com/aanapublishing/docs/standards_for_nurse_anesthesia_practice_2.23
- ASA-MON-2025: American Society of Anesthesiologists, Committee on Practice Parameters. Standards for Basic Anesthetic Monitoring. Originally approved October 21, 1986; last amended October 15, 2025. https://www.asahq.org/standards-and-practice-parameters/standards-for-basic-anesthetic-monitoring
- APSF-CHECKOUT-2008: Feldman JM, Olympio MA, Martin D, Striker A. New Guidelines Available for Pre-Anesthesia Checkout. APSF Newsletter, Spring 2008 (posted March 10, 2008). Secondary report, written by task-force members, of the ASA 'Recommendations for Pre-Anesthesia Checkout Procedures (2008)'. https://www.apsf.org/article/new-guidelines-available-for-pre-anesthesia-checkout/
- ASA-DAW-2022: Apfelbaum JL, Hagberg CA, Connis RT, et al. 2022 American Society of Anesthesiologists Practice Guidelines for Management of the Difficult Airway. Anesthesiology 2022;136(1):31-81. https://journals.lww.com/anesthesiology/fulltext/10.1097/aln.0000000000004002~2022-american-society-of-anesthesiologists-practice
- DAS-2015: Frerk C, Mitchell VS, McNarry AF, et al. Difficult Airway Society 2015 guidelines for management of unanticipated difficult intubation in adults. Br J Anaesth 2015;115(6):827-848. https://pmc.ncbi.nlm.nih.gov/articles/PMC4650961/
- ASA-LABEL-2025: American Society of Anesthesiologists, Committee on Equipment and Facilities. Statement on Labeling of Pharmaceuticals Used in the Practice of Anesthesiology. Approved October 27, 2004; last amended October 15, 2025. https://www.asahq.org/standards-and-practice-parameters/statement-on-labeling-of-pharmaceuticals-for-use-in-anesthesiology
- TANOUBI-2009: Tanoubi I, Drolet P, Donati F. Optimizing preoxygenation in adults. Can J Anesth 2009;56(6):449-466. https://link.springer.com/article/10.1007/s12630-009-9084-z
- FDA-SUCCINYLCHOLINE: Anectine (succinylcholine chloride) injection - FDA prescribing information (Sandoz Inc), SPL set id 04a4e6f5-6fa1-42e1-a3f9-21fca7786b15, label effective 2023-11-29. https://api.fda.gov/drug/label.json?search=openfda.generic_name:%22succinylcholine+chloride%22&limit=3
- FDA-ROCURONIUM: Rocuronium bromide injection - FDA prescribing information (Fresenius Kabi USA, LLC), SPL set id 04c9812d-5aa3-4949-ad02-c618028f1bb0, label effective 2026-08-02. https://api.fda.gov/drug/label.json?search=openfda.generic_name:%22rocuronium+bromide%22&limit=3
- APSF-EYE-2005: Okwuone CO. Anesthesia May Predispose Patients to Corneal Abrasions (letter to the editor). APSF Newsletter 2005;20(3), Fall 2005. https://www.apsf.org/article/anesthesia-may-predispose-patients-to-corneal-abrasions/
- APSF-EYE-2026: Pyatetsky D, Baqai J. Perioperative Corneal Abrasions from an Ophthalmologist's Perspective (letter). APSF Newsletter, posted June 29, 2026. doi 10.66881/apsf.2026N017. https://www.apsf.org/article/perioperative-corneal-abrasions-from-an-ophthalmologists-perspective/
- FDA-SEVOFLURANE: Sevoflurane, USP (inhalation) - FDA prescribing information (Baxter Healthcare Corporation), SPL set id 22700993-851a-48aa-941e-1d2b6b04081f, label effective 2025-04-30. https://api.fda.gov/drug/label.json?search=openfda.generic_name:%22sevoflurane%22&limit=3
