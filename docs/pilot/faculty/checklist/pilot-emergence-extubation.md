# checklist: Emergence and awake extubation: practice checklist (AI-drafted, awaiting faculty review)

> AI-drafted for this project; awaiting faculty review. Nothing on this page has been validated.

- Item: `pilot-emergence-extubation` (checklist)
- Version (SHA-256 of the content): `f99516b9c483fdc955b33980cee68679be8f140c7007a1905c181f42a1e7b1ab`
- Content files: `data/pilot-original/checklists/pilot-emergence-extubation.json`, `data/pilot-original/checklists/pilot-emergence-extubation.sources.json`
- Sign-off record: `docs/pilot/faculty/signoffs/checklist--pilot-emergence-extubation.json`

**Objective.** Bring a low-risk adult from the end of surgery to a patent airway without the tube, breathing adequately, and hand over in recovery.

**Pass rule in the engine.** 85% of 22 points and every critical item fully performed. The engine accepts one pass rule only (85% and every critical item performed). Both the threshold and which items are critical need faculty judgement.

## Criteria

### 1. Confirm with the team that the procedure is ending before you begin to wake the patient.

- Item id: `emg-1` · scored by: room record
- Objective: Extubation is planned and timed with the team.
- Expected response (what earns full points): The surgeon is closing: confirm with the team. Some of these done earns partial credit; none earns zero.
- Basis: sourced
- Known limitation: none recorded
- References:
  - DAS-EXT-2012, Step 1: plan extubation; Basic algorithm image: An outline extubation plan should exist before induction and be reviewed before extubation; planning assesses airway risk factors and general risk factors. 'Low risk' means fasted, uncomplicated airway, no general risk factors. (https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x)
  - DAS-EXT-2012, Basic algorithm image, Step 2 box: Preparation optimises patient factors (cardiovascular, respiratory, metabolic/temperature, neuromuscular) and other factors (location, skilled help, monitoring, equipment). (https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x)

### 2. Turn off the anesthetic before the tube comes out.

- Item id: `emg-2` · scored by: engine rule emergence_stop_anesthetic
- Objective: Emergence requires the anesthetic to be stopped.
- Expected response (what earns full points): inhaled agent off. Some of these done earns partial credit; none earns zero.
- Basis: sourced
- Known limitation: Scored by the engine when the case is an emergence scenario; otherwise from the room record. When to stop relative to closure is not judged.
- References:
  - DAS-EXT-2012, Table 2, items 5-8: 5 antagonise residual neuromuscular block; 6 establish regular breathing and adequate spontaneous minute ventilation; 7 allow emergence to an awake state with eye-opening and obeying commands; 8 minimise head and neck movements. (https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x)
  - FDA-SEVOFLURANE, Clinical Pharmacology > Clinical Studies, Table 3: In adult comparative studies mean time to emergence was about 7.7 minutes and to response to command about 8.1 minutes (versus 9.1 and 9.7 with isoflurane). The label defines emergence as eye opening on verbal command. (https://api.fda.gov/drug/label.json?search=openfda.generic_name:%22sevoflurane%22&limit=3)

### 3. Check the train of four, antagonize a residual block, and do not extubate until the ratio is 0.9 or more.

- Item id: `emg-3` · **critical** · scored by: engine rule emergence_tof_and_reversal
- Objective: Recovery of neuromuscular function measured before extubation.
- Expected response (what earns full points): train of four checked; train-of-four ratio at least 0.9. Some of these done earns partial credit; none earns zero.
- Basis: sourced
- Known limitation: The simulator reports a ratio as a quantitative monitor would. Choice and dose of antagonist are not judged.
- References:
  - ASA-NMB-2023, Recommendations 1 and 2 (Strong, moderate evidence): When neuromuscular blocking drugs are given, clinical assessment alone is recommended against, and quantitative monitoring is recommended over qualitative assessment, to avoid residual blockade. (https://journals.lww.com/anesthesiology/fulltext/10.1097/aln.0000000000004379~2023-american-society-of-anesthesiologists-practice)
  - ASA-NMB-2023, Recommendation 3 (Strong, moderate evidence): When using quantitative monitoring, confirm a train-of-four ratio of 0.9 or more before extubation. (https://journals.lww.com/anesthesiology/fulltext/10.1097/aln.0000000000004379~2023-american-society-of-anesthesiologists-practice)
  - ASA-NMB-2023, Recommendation 6 (Strong, moderate evidence): Sugammadex is recommended over neostigmine at deep, moderate and shallow depths of block induced by rocuronium or vecuronium. (https://journals.lww.com/anesthesiology/fulltext/10.1097/aln.0000000000004379~2023-american-society-of-anesthesiologists-practice)
  - ASA-NMB-2023, Recommendation 7 (Conditional, low evidence): Neostigmine is suggested as a reasonable alternative to sugammadex at minimal depth of block. (https://journals.lww.com/anesthesiology/fulltext/10.1097/aln.0000000000004379~2023-american-society-of-anesthesiologists-practice)
  - DAS-EXT-2012, Step 2 (prepare) > neuromuscular factors: Neuromuscular block should be fully reversed; a nerve stimulator is recommended to ensure a train-of-four ratio of 0.9 or above. (https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x)

### 4. Suction the mouth and pharynx before the tube comes out.

- Item id: `emg-4` · scored by: room record
- Objective: Clearing secretions that would otherwise be aspirated.
- Expected response (what earns full points): Suction the oropharynx. Some of these done earns partial credit; none earns zero.
- Basis: sourced
- Known limitation: Depth of anesthesia at the moment of suction is not judged. Giving 100% oxygen before extubation (DAS-EXT-2012.f4) is not observed by this room and is not scored.
- References:
  - DAS-EXT-2012, Table 2. Sequence for 'low-risk' extubation in an awake patient, items 1-4: 1 give 100% oxygen through the breathing system; 2 suction oropharyngeal secretions, ideally under direct vision; 3 insert a bite block; 4 position the patient appropriately. (https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x)
  - DAS-EXT-2012, Step 3 > General considerations > Suction: Suction should be applied under direct vision, ideally with a laryngoscope, with the patient adequately deep. (https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x)

### 5. Remove the eye tape.

- Item id: `emg-5` · scored by: room record
- Objective: So that eye opening can be seen.
- Expected response (what earns full points): Un-tape the eyes. Some of these done earns partial credit; none earns zero.
- Basis: needs faculty judgement
- Known limitation: Rests on a published reader letter: needs faculty judgement.
- References:
  - APSF-EYE-2005, Preventive measures list: Place the pulse oximeter probe on the ring or little finger; use a properly sized mask that does not press on the eyes; remove eye tape gently at the end. (https://www.apsf.org/article/anesthesia-may-predispose-patients-to-corneal-abrasions/)

### 6. Assess breathing: regular, with adequate rate, tidal volume and minute ventilation.

- Item id: `emg-6` · **critical** · scored by: engine rule emergence_spontaneous_ventilation
- Objective: Adequate spontaneous ventilation before extubation.
- Expected response (what earns full points): Assess spontaneous breathing; rate, tidal volume and minute ventilation at the engine thresholds. Some of these done earns partial credit; none earns zero.
- Basis: engineering assumption
- Known limitation: The thresholds are the engine's: rate at least 8 per minute, tidal volume at least 5 mL/kg, minute ventilation at least 4 L/min. None of the three numbers comes from a source read here: engineering assumption, needs faculty judgement.
- References:
  - DAS-EXT-2012, Table 2, items 5-8: 5 antagonise residual neuromuscular block; 6 establish regular breathing and adequate spontaneous minute ventilation; 7 allow emergence to an awake state with eye-opening and obeying commands; 8 minimise head and neck movements. (https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x)
  - FDA-SUGAMMADEX, 5.3 Respiratory Function Monitoring During Recovery: Ventilatory support is mandatory until adequate spontaneous breathing and airway patency are assured; provide ventilation if block persists or recurs after extubation. (https://api.fda.gov/drug/label.json?search=openfda.generic_name:%22sugammadex%22&limit=3)

### 7. Wait until the patient opens their eyes and follows a command.

- Item id: `emg-7` · **critical** · scored by: room record
- Objective: An awake extubation.
- Expected response (what earns full points): Ask the patient to open their eyes and squeeze your hand; awake and following commands. Some of these done earns partial credit; none earns zero.
- Basis: sourced
- Known limitation: Deep extubation (DAS-EXT-2012.f13) is not offered or scored.
- References:
  - DAS-EXT-2012, Table 2, items 5-8: 5 antagonise residual neuromuscular block; 6 establish regular breathing and adequate spontaneous minute ventilation; 7 allow emergence to an awake state with eye-opening and obeying commands; 8 minimise head and neck movements. (https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x)

### 8. Check the patient is hemodynamically stable, with the oximeter reading 90% or more, before removing the tube.

- Item id: `emg-8` · scored by: room record
- Objective: Patient factors optimized before extubation.
- Expected response (what earns full points): Check the patient is hemodynamically stable; oximeter reading 90% or more when "Check the patient is hemodynamically stable" was done. Some of these done earns partial credit; none earns zero.
- Basis: engineering assumption
- Known limitation: Stability is not judged beyond the saturation floor: engineering assumption.
- References:
  - DAS-EXT-2012, Basic algorithm image, Step 2 box: Preparation optimises patient factors (cardiovascular, respiratory, metabolic/temperature, neuromuscular) and other factors (location, skilled help, monitoring, equipment). (https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x)
  - ASA-DAW-2022, Recommendations for Preparation for Difficult Airway Management: At a minimum, ASA basic monitoring standards are followed immediately before, during and after airway management of all patients. (https://journals.lww.com/anesthesiology/fulltext/10.1097/aln.0000000000004002~2022-american-society-of-anesthesiologists-practice)

### 9. Deflate the cuff and remove the tube.

- Item id: `emg-9` · scored by: room record
- Objective: The act of extubation.
- Expected response (what earns full points): Deflate the cuff; Extubate. Some of these done earns partial credit; none earns zero.
- Basis: sourced
- Known limitation: Positive pressure and timing with inspiration (DAS-EXT-2012.f6) are not modeled.
- References:
  - DAS-EXT-2012, Table 2, items 9-11: 9 apply positive pressure, deflate the cuff and remove the tube while the lung is near vital capacity; 10 give 100% oxygen by anaesthetic breathing system and confirm airway patency and adequate breathing; 11 continue oxygen by mask until recovery is complete. (https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x)

### 10. Give oxygen by face mask, keep the oximeter on, and confirm the airway is open and the patient is breathing.

- Item id: `emg-10` · **critical** · scored by: room record
- Objective: Oxygen and airway patency after extubation.
- Expected response (what earns full points): Face mask oxygen on; Check for airway obstruction; pulse oximeter on. Some of these done earns partial credit; none earns zero.
- Basis: sourced
- Known limitation: The simulator does not produce laryngospasm or obstruction after extubation in this case.
- References:
  - DAS-EXT-2012, Table 2, items 9-11: 9 apply positive pressure, deflate the cuff and remove the tube while the lung is near vital capacity; 10 give 100% oxygen by anaesthetic breathing system and confirm airway patency and adequate breathing; 11 continue oxygen by mask until recovery is complete. (https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x)
  - DAS-EXT-2012, Step 4: post-extubation care: Oxygen should be given during transfer to recovery; portable monitoring considered if recovery is distant or the patient unstable. (https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x)
  - ASA-DAW-2022, Recommendations for Preparation for Difficult Airway Management: When a difficult airway is known or suspected: position the patient properly, give supplemental oxygen before starting airway management and keep giving it whenever feasible throughout, including extubation. The recommendation says 'supplemental oxygen', not 'preoxygenation', and gives no duration or end-tidal target. (https://journals.lww.com/anesthesiology/fulltext/10.1097/aln.0000000000004002~2022-american-society-of-anesthesiologists-practice)

### 11. Confirm the patient is stable for transfer, go with them, and give a verbal report to the recovery nurse.

- Item id: `emg-11` · scored by: room record
- Objective: Accompanied transfer and handover.
- Expected response (what earns full points): Confirm the patient is stable for transfer; Hand over to the PACU nurse; oximeter reading 90% or more when "Confirm the patient is stable for transfer" was done. Some of these done earns partial credit; none earns zero.
- Basis: sourced
- Known limitation: The content of the report is not judged.
- References:
  - ASA-PACU-2024, Standard II: A patient transported to the PACU is accompanied by a member of the anesthesia care team who knows the patient's condition, with continual evaluation and treatment during transport appropriate to that condition. (https://www.asahq.org/standards-and-practice-parameters/standards-for-postanesthesia-care)
  - ASA-PACU-2024, Standard III: On arrival the patient is re-evaluated and the accompanying anesthesia care team member gives a verbal report to the responsible PACU nurse. (https://www.asahq.org/standards-and-practice-parameters/standards-for-postanesthesia-care)
  - AANA-STD-2019, Standard 11: Transfer of Care: Evaluate the patient and decide when transfer of responsibility to another qualified provider is appropriate; communicate the patient's condition and essential information for continuity of care. (https://issuu.com/aanapublishing/docs/standards_for_nurse_anesthesia_practice_2.23)
  - DAS-EXT-2012, Step 4 > Staffing and communication: A clear verbal handover and written instructions should be provided for recovery and the ward; trained staff nurse the patient until airway reflexes return. (https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/j.1365-2044.2012.07075.x)

