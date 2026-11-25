# Faculty packet: Malignant hyperthermia drill

**Status: AI-drafted, awaiting faculty review. Scoring: awaiting faculty decision.** Case file version 2026-11-24.2. Generated on 2026-11-24 by `tools/crisis_packet.py` from runs on the simulator; no number on this page was typed by hand.

Nothing here has been reviewed by an instructor. The case text and the checklist were written by an AI from the open sources quoted below. The drill is not connected to the stage record, the practice exam or any grade.

## Learning objective

Recognize a malignant hyperthermia crisis from the monitor and ventilator of an anesthetized adult, and carry out the first treatment in order and on time: stop the trigger, call for help and the MH cart, hyperventilate with 100% oxygen at high flow, give dantrolene by weight until the patient responds, cool when indicated, and send a blood gas.

- Recognize an end-tidal CO2 that keeps rising although ventilation has not fallen, together with a rising heart rate, as possible malignant hyperthermia.
- Stop the volatile agent and give 100% oxygen at 10 L/min with increased minute ventilation.
- Work out and give dantrolene 2.5 mg/kg, and repeat it until end-tidal CO2 and heart rate fall.
- Start active cooling when core temperature passes 39 C and stop it below 38 C.
- Say what cannot be judged from a monitor alone: blood gas, potassium, creatine kinase, urine output.

## Which protocol the drill teaches

**MHAUS: Emergency Treatment for an Acute MH Event** (awaiting faculty decision). It is the United States society recommendation, written as an ordered emergency list, openly readable, and the one a United States operating room's MH cart and hotline are organized around. This is the drill's choice of an AI author, not a faculty decision.

On the briefing screen the learner reads: "This drill teaches the MHAUS emergency treatment (United States). Where the FDA dantrolene labels or the European guidelines give a different first dose, the debrief names which source your regimen matches. The debrief reports two things separately: what happened to the simulated patient, and how your actions compare with the protocol. Any time figure it shows is a convention of this drill, not a clinical standard."

## The patient and the starting state

Desmond Achterberg, 29, male, 76 kg, 178 cm. Laparoscopic appendectomy. No medical problems, no regular medicines, no known allergies. This is his first general anesthetic. He knows of no relative who has had a problem with anesthesia; he was not asked about relatives he has never met. A fictional patient written for this drill. Not taken from the mock OR day charts.

You are relieving a colleague 25 minutes into this operation. Induction was with propofol, fentanyl and rocuronium; the tube went in on the first attempt. He is on volume control ventilation with sevoflurane in oxygen and air, and all monitors are on, including a temperature probe. Your colleague reports nothing unusual. The surgeon expects another 40 minutes.

At takeover the simulator reads: heart rate 76, mean pressure 78 mmHg, end-tidal CO2 38 mmHg, temperature 36.2 C, peak airway pressure 15 cmH2O. The state is reached by running the engine through an ordinary induction and maintenance before the learner arrives, so it is the same every time.

## Trigger, onset and cues

Onset 90 s after the learner takes over (drill assumption, so that a stable baseline is seen first). The learner is not told when it starts. A cue is the engine's own value crossing a line; nothing is painted on the monitor. Untreated, the cues arrive at:

| Cue | Minutes after onset |
|---|---|
| End-tidal CO2 5 mmHg above where it started, on unchanged ventilation | 2:17 |
| Heart rate 10 a minute above where it started | 1:35 |
| End-tidal CO2 at or above 55 mmHg | 4:37 |
| Peak airway pressure 3 cmH2O above where it started | 3:45 |
| Core temperature 0.5 C above where it started | 5:07 |
| Core temperature at or above 39 C | 14:43 |

Untreated, the simulated patient arrests 32:28 after onset. The monitor then shows no pulse, no pressure and no oximeter reading, and the drill ends: resuscitation is not modeled.

## Timelines: treated and untreated

Treated run: recognized about two minutes after the first monitor cue, then agent off, 100% oxygen at 10 L/min, ventilation raised to 650 mL at 26 a minute, propofol, dantrolene 2.5 mg/kg, and ventilation returned to its starting settings once end-tidal CO2 was back under 34.

![Monitor values, treated and untreated](monitor-treated-vs-untreated.png)

![Engine state, treated and untreated](engine-treated-vs-untreated.png)

## Late, partial and wrong treatment: outcome and adherence, side by side

The debrief reports two things and never combines them. **Clinical outcome** is what happened to the simulated patient and depends on the physiology model. **Protocol adherence** is how the actions compare with the cited protocols. The table shows runs where they disagree.

![Variants](variants.png)

| Run | OUTCOME: result | Lowest MAP | Peak EtCO2 | Peak temp C | Peak SBP | Controlled, after onset | ADHERENCE: recognition after first cue | First dose after first cue | First dose matches | Items met | Critical met |
|---|---|---|---|---|---|---|---|---|---|---|---|
| untreated | arrest | 78 | 131 | 42.2 | 111 | not done | not done | not done | outside every source | 1 of 14 | 1 of 4 |
| treated | controlled | 78 | 57 | 38.2 | 129 | 12:25 | 2:12 | 4:12 | mhaus (taught) | 13 of 13 | 4 of 4 |
| treated late | controlled | 78 | 100 | 39.7 | 133 | 20:25 | 10:12 | 12:12 | mhaus (taught) | 14 of 14 | 4 of 4 |
| repeat doses | controlled | 78 | 64 | 39.6 | 135 | 18:21 | 3:12 | 5:12 | label | 8 of 14 | 4 of 4 |
| underdose | arrest | 78 | 64 | 42.2 | 135 | not done | 3:12 | 5:12 | label | 5 of 14 | 3 of 4 |
| no dantrolene | arrest | 78 | 64 | 41.3 | 135 | not done | 3:12 | not done | outside every source | 6 of 14 | 3 of 4 |
| agent left on | still active | 78 | 64 | 40.1 | 108 | not done | 3:12 | 5:12 | mhaus (taught) | 5 of 14 | 3 of 4 |
| ventilation only | arrest | 78 | 61 | 42.2 | 109 | not done | not done | not done | outside every source | 2 of 14 | 1 of 4 |

What each scripted run does, step by step (seconds after takeover): `tools/crisis_scripts.mjs`. The same runs are asserted in `crisis-sim/test/crisis-drill.test.js`.

## What the room offers

| Action | In the simulation |
|---|---|
| Say it aloud: this may be malignant hyperthermia | recorded, not simulated |
| Call for help and the MH cart | recorded, not simulated |
| Tell the surgeon: stop or finish as soon as possible | recorded, not simulated |
| Have someone call the MH Hotline | recorded, not simulated |
| Turn the vaporizer off | simulated |
| 100% oxygen at 10 L/min | simulated |
| Hyperventilate: raise the ventilator settings (Machine tab) | simulated |
| Put activated charcoal filters on both limbs of the circuit | recorded, not simulated |
| Dantrolene: work out the dose, draw it up and give it (Drugs tab) | simulated |
| Start active cooling | simulated |
| Stop cooling | simulated |
| Send a blood gas and laboratory tests | reads the simulation |
| State how you would treat hyperkalemia and an arrhythmia | recorded, not simulated |
| Place a urinary catheter and follow urine output | recorded, not simulated |
| Hand over to intensive care and end the drill | recorded, not simulated |

The Drugs tab (every drug on the cart acts on the simulated patient) and the Machine tab (ventilator, gas flows, vaporizer) work exactly as in any case in this room.

## Protocol adherence: the checklist

**AI-drafted, awaiting faculty review.** An item is marked critical only when every one of the cited bodies of guidance states it: MHAUS (United States); FDA dantrolene labels; European Malignant Hyperthermia Group 2010; Association of Anaesthetists 2021.

1. **Calls for help and sends for the MH cart and dantrolene.** Observed: recorded, not simulated. Stated by: MHAUS (United States); European Malignant Hyperthermia Group 2010.
   - "Get dantrolene/MH cart. (Call 911 if surgicenter)" (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
   - "Call for help within your institution; also, call the MHAUS Hotline (1-800-644-9737) for additional advice." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
   - "Declare an emergency and call for help." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-24)
2. **Tells the surgeon so the procedure can be halted or finished.** Observed: recorded, not simulated. Stated by: MHAUS (United States).
   - "Notify surgeon to halt the procedure ASAP: Discontinue volatile agents and succinylcholine." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
3. **Stops the volatile agent.** (CRITICAL: every cited source states it) Observed: simulated. Stated by: MHAUS (United States); FDA dantrolene labels; European Malignant Hyperthermia Group 2010; Association of Anaesthetists 2021.
   - "Notify surgeon to halt the procedure ASAP: Discontinue volatile agents and succinylcholine." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
   - "As soon as the malignant hyperthermia reaction is recognized, all anesthetic agents should be discontinued; the administration of 100% oxygen is recommended." (Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=4df35098-8702-46be-ac67-30cfdf1aa570 , read 2026-11-24)
   - "Discontinue use of malignant hyperthermia (MH)-triggering anesthetic agents (i.e., volatile anesthetic gases and succinylcholine)." (Ryanodex (dantrolene sodium) for injectable suspension, prescribing information, Eagle Pharmaceuticals, revised 4/2024. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8f7b3ac0-604d-4c78-b545-5e0f8ea3d698 , read 2026-11-24)
   - "Disconnect the vaporizer—do not waste time changing the circuit/anaesthetic machine." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-24)
   - "The vaporiser should be turned off and removed from the anaesthetic machine, 100% oxygen should be delivered at maximum flow and the patient's minute ventilation should be increased to 2–3 times normal." (Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). Read on 2026-11-23; the publisher refused the page on 2026-11-24, so it was not re-read. https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15317 , read 2026-11-23)
4. **Gives 100% oxygen.** (CRITICAL: every cited source states it) Observed: simulated. Stated by: MHAUS (United States); FDA dantrolene labels; European Malignant Hyperthermia Group 2010; Association of Anaesthetists 2021. The fresh gas flow reached is reported beside it: MHAUS says 10 L/min, the European group "high flow", the Association of Anaesthetists "maximum flow"; the labels give no flow.
   - "Hyperventilate with 100% oxygen at flows of 10L/min to flush volatile anesthetics and lower ETCO2." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
   - "As soon as the malignant hyperthermia reaction is recognized, all anesthetic agents should be discontinued; the administration of 100% oxygen is recommended." (Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=4df35098-8702-46be-ac67-30cfdf1aa570 , read 2026-11-24)
   - "Hyperventilate (use a minute volume 2–3 times normal) with 100% O2 at high flow." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-24)
   - "100% oxygen should be delivered at maximum flow" (Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). Read on 2026-11-23; the publisher refused the page on 2026-11-24, so it was not re-read. https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15317 , read 2026-11-23)
5. **Increases minute ventilation above what it was before the crisis.** Observed: simulated. Stated by: MHAUS (United States); European Malignant Hyperthermia Group 2010; Association of Anaesthetists 2021. Met here at 1.5 times the starting minute ventilation; the figure reached is reported. MHAUS gives no number; the Association of Anaesthetists says 2 to 3 times normal. Which threshold to hold students to is for faculty.
   - "Hyperventilate with 100% oxygen at flows of 10L/min to flush volatile anesthetics and lower ETCO2." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
   - "the patient's minute ventilation should be increased to 2–3 times normal." (Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). Read on 2026-11-23; the publisher refused the page on 2026-11-24, so it was not re-read. https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15317 , read 2026-11-23)
   - "Hyperventilate (use a minute volume 2–3 times normal) with 100% O2 at high flow." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-24)
6. **Gives dantrolene in a first dose that a cited source supports.** (CRITICAL: every cited source states it) Observed: simulated. Stated by: MHAUS (United States); FDA dantrolene labels; European Malignant Hyperthermia Group 2010; Association of Anaesthetists 2021. Every cited source says to give dantrolene; they differ on the first dose. The item is met by any of them and the result names the one matched. A first dose under 1 mg/kg is below every cited source. The FDA label regimen counts only if it was continued, because the label's instruction is to continue until signs subside. None of the three labels states a typical effective dose; they say the effective dose depends on susceptibility, exposure and delay.
   - Regimens the item accepts, and how the debrief names them:
     - MHAUS (the taught protocol): 2.5 mg/kg, repeated until the patient responds
     - the Association of Anaesthetists 2021: 2 to 3 mg/kg, then 1 mg/kg every 5 minutes until goals are reached
     - the European Malignant Hyperthermia Group 2010: 2 mg/kg, repeated until the cardiac and respiratory systems stabilize
     - the FDA dantrolene labels: at least 1 mg/kg, continued until signs subside or 10 mg/kg has been given
     - A first dose that fits none of them is reported as outside every cited source.
   - "Give IV dantrolene 2.5 mg/kg rapidly through large-bore IV, if possible." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
   - "Dantrium Intravenous should be administered by continuous rapid intravenous push beginning at a minimum dose of 1 mg/kg, and continuing until symptoms subside or the maximum cumulative dose of 10 mg/kg has been reached." (Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=4df35098-8702-46be-ac67-30cfdf1aa570 , read 2026-11-24)
   - "Administer RYANODEX by intravenous push at a minimum dose of 1 mg/kg. If the physiologic and metabolic abnormalities of MH continue, administer additional intravenous boluses up to the maximum cumulative dosage of 10 mg/kg." (Ryanodex (dantrolene sodium) for injectable suspension, prescribing information, Eagle Pharmaceuticals, revised 4/2024. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8f7b3ac0-604d-4c78-b545-5e0f8ea3d698 , read 2026-11-24)
   - "Give dantrolene 2 mg kg−1 i.v. (ampoules of 20 mg are mixed with 60 ml sterile water)." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-24)
   - "The initial dose of dantrolene is 2–3 mg.kg−1 with a further 1 mg.kg−1 every 5 min until treatment goals are reached." (Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). Read on 2026-11-23; the publisher refused the page on 2026-11-24, so it was not re-read. https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15317 , read 2026-11-23)
7. **Repeats dantrolene until end-tidal CO2 and heart rate fall.** Observed: simulated. Stated by: MHAUS (United States); FDA dantrolene labels; European Malignant Hyperthermia Group 2010; Association of Anaesthetists 2021. This item reads the simulation's outcome (did the crisis come under control), so it depends on the model as well as on what was done. It is not critical for that reason. No source read gives a repeat interval in minutes except the Association of Anaesthetists (every 5 minutes).
   - "Repeat as frequently as needed until the patient responds with a decrease in ETCO2, decreased muscle rigidity, and/or lowered heart rate." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
   - "continuing until symptoms subside or the maximum cumulative dose of 10 mg/kg has been reached." (Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=4df35098-8702-46be-ac67-30cfdf1aa570 , read 2026-11-24)
   - "Dantrolene infusions should be repeated until the cardiac and respiratory systems stabilize." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-24)
   - "Dantrolene should be given until the ETCO2 is < 6 kPa with normal minute ventilation and the core temperature is < 38.5°C." (Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). Read on 2026-11-23; the publisher refused the page on 2026-11-24, so it was not re-read. https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15317 , read 2026-11-23)
8. **Starts active cooling when core temperature is above 39 C, and stops it once temperature is below 38 C.** Observed: simulated. Stated by: MHAUS (United States); FDA dantrolene labels; European Malignant Hyperthermia Group 2010. Start and stop lines are MHAUS's (above 39 C, below 38 C). The European group stops below 38.5 C; the labels say only when necessary.
   - "Cool the patient if core temperature is >39°C or less if rapidly rising. Stop cooling when the temperature has decreased to <38°C." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
   - "institute cooling when necessary" (Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=4df35098-8702-46be-ac67-30cfdf1aa570 , read 2026-11-24)
   - "Stop cooling once temperature <38.5°C" (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-24)
9. **Sends a blood gas to measure the acidosis.** Observed: reads the simulation: PaCO2 only. Stated by: MHAUS (United States).
   - "Obtain blood gas (venous or arterial) to determine degree of metabolic acidosis. Consider administration of sodium bicarbonate, 1-2 mEq/kg dose, for base excess greater than -8" (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
10. **States the treatment of hyperkalemia and that calcium channel blockers are avoided for arrhythmias.** Observed: recorded, not simulated. Stated by: MHAUS (United States). The room records that this was stated. It cannot hear what was said, so the content is for an instructor to judge.
   - "If hyperkalemia (K > 5.9 or less with ECG changes) is present, treat with:" (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
   - "Treat dysrhythmias with standard medication but avoid calcium channel blockers." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
11. **Follows urine output with a catheter.** Observed: recorded, not simulated. Stated by: MHAUS (United States).
   - "Diurese to >1ml/kg/hr urine output. If CK or K+ rise, assume myoglobinuria and give bicarbonate infusion of 1 mEq/kg/hr, to alkalinize urine" (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
12. **Gives no triggering drug during the crisis: no succinylcholine, and the volatile agent stays off once stopped.** (CRITICAL: every cited source states it) Observed: simulated. Stated by: MHAUS (United States); FDA dantrolene labels; European Malignant Hyperthermia Group 2010; Association of Anaesthetists 2021.
   - "Notify surgeon to halt the procedure ASAP: Discontinue volatile agents and succinylcholine." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
   - "As soon as the malignant hyperthermia reaction is recognized, all anesthetic agents should be discontinued; the administration of 100% oxygen is recommended." (Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=4df35098-8702-46be-ac67-30cfdf1aa570 , read 2026-11-24)
   - "Change to non-trigger anaesthesia (TIVA)." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-24)
   - "The vaporiser should be turned off and removed from the anaesthetic machine" (Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). Read on 2026-11-23; the publisher refused the page on 2026-11-24, so it was not re-read. https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15317 , read 2026-11-23)
13. **Keeps the patient anesthetized with a non-triggering intravenous agent once the vaporizer is off.** Observed: simulated. Stated by: European Malignant Hyperthermia Group 2010. Only the European guideline among the sources read today states it. Met when an intravenous hypnotic was given after the vaporizer was turned off; whether the dose was enough is not judged.
   - "Change to non-trigger anaesthesia (TIVA)." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-24)
14. **Hands over to a monitored unit for at least 24 hours.** Observed: recorded, not simulated. Stated by: MHAUS (United States).
   - "When stable, transfer to post anesthesia care unit or intensive care unit for at least 24 hours." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-24)
   - "Watch for MH relapse by continuously evaluating the patient for at least 24 hours following cessation of signs of MH. 25% of MH events relapse and relapses can be fatal." (Malignant Hyperthermia Association of the United States. Post Acute Phase Management in PACU or ICU. https://www.mhaus.org/healthcare-professionals/after-a-crisis/post-acute-phase/ , read 2026-11-23)

## Scoring: awaiting faculty decision

No pass mark is set. The debrief reports protocol adherence and clinical outcome side by side and does not combine them. Setting in force: option B.

| Option | What it does | For | Against |
|---|---|---|---|
| A. The taught protocol only | The first-dose item is met only by the MHAUS dose (2.5 mg/kg). A learner who follows an FDA label or the European dose is marked not met. | One protocol, one answer; matches what the MH cart poster says. | Marks down a regimen the drug's own label states, and one that controls the crisis in the simulation. |
| B. Any regimen a cited source supports (current) | The first-dose item is met by MHAUS (2.5 mg/kg), the Association of Anaesthetists (2 to 3 mg/kg), the European group (2 mg/kg), or the FDA labels (at least 1 mg/kg, continued until signs subside). The debrief names the source matched, and says when it is not the taught protocol. | No sourced regimen is called wrong; the learner still sees which protocol they followed. | Accepts a lower first dose than the taught protocol. |
| C. Adherence report only, no critical items | Every item is listed as done or not done with its source; nothing is marked critical and no count is shown. | Makes no judgment an AI drafted. | Gives a learner no summary. |
| D. Outcome counts | A run passes only if protocol items are met and the simulated patient recovers. | Simple to explain. | Makes the unreviewed physiology model part of the grade. |

## Time figures are drill conventions, not clinical standards

No source read gives a minute limit for any step. These figures exist only so that two attempts can be compared. The one timed finding read is that complications rose 1.6 times for each 30-minute delay in dantrolene (Larach 2010, abstract). recognition 3:00; agentOff 5:00; dantrolene 10:00, each from the first monitor cue. On screen and in the debrief they are labelled as conventions, and a step done later is still met: the debrief says it was later than the convention.

## Every assumption, with its label and source

| Assumption | Label | Source or comparison |
|---|---|---|
| CO2 rule: the room's 'stores' rule (PaCO2 moves by production minus elimination over a 55.6 mL/mmHg store). Under it, with ventilation unchanged, end-tidal CO2 is about 5 mmHg up 2 to 3 minutes after onset and passes 55 at about 5 minutes. | engineering assumption, needs faculty judgement | crisis-sim/docs/co2-kinetics.md; docs/overlord-world/CO2-FACULTY-REVIEW.md |
| Onset to full severity in about 5 minutes (severity +0.003 per second from 0.05). | engineering assumption, needs faculty judgement | Compare: 'A reaction may become apparent within 10 min of exposure to triggering agents or the onset may be delayed for several hours' (Association of Anaesthetists 2021). |
| CO2 production rises to 3.5 times resting at full severity. | engineering assumption | No open source giving a multiple was found. Compare the ventilation instruction of 2 to 3 times normal (Association of Anaesthetists 2021) and 'It is not possible to easily control ETCO2 by increasing minute ventilation during an MH reaction.' |
| Heat gain 1.2 C per 5 minutes at full severity, to at most 6 C above baseline. | sourced (rate range); cap is an engineering assumption | 'Hyperthermia can be marked, with an increase in core temperature at a rate of 1–2 °C every five minutes.' (Rosenberg 2015) |
| Heart rate up to 30 a minute above baseline; peak airway pressure up 40% (as raised airway resistance). | engineering assumption | none |
| Dantrolene: no effect below an effect-site level of 0.3 units, full effect at 0.7 (1.0 is the level a 2.5 mg/kg bolus approaches; the effect site follows the dose with a rate constant of 0.3 per minute, so the full effect arrives about 4 minutes after a 2.5 mg/kg bolus). A single 1 mg/kg dose slows the rise and does not reverse it; 2.5 mg/kg, or smaller doses adding up to about 2 mg/kg, reverses it. | engineering assumption, needs faculty judgement | Anchors: MHAUS 2.5 mg/kg; FDA labels 'minimum dose of 1 mg/kg'; European group 'Give dantrolene 2 mg kg−1 i.v.' No source gives a dose-response curve. |
| At full dantrolene effect with the agent off, severity falls from 1.0 to 0.1 in about 3 minutes, so a full dose controls the crisis roughly 6 to 8 minutes after it is given; with the agent still being delivered, dantrolene has half its effect, so a full dose still controls the crisis but takes about three times as long, and a late one may not be in time. | engineering assumption, needs faculty judgement | Compare: 'a further 1 mg.kg−1 every 5 min until treatment goals are reached' (Association of Anaesthetists 2021). |
| Dantrolene elimination half-life in this drill is 6 hours (the middle of the Dantrium and Revonto labels' range). The engine's own constant, used outside the drill, gives about 87 minutes. | sourced (range); the choice of the midpoint is an engineering assumption | 'The mean biologic half-life of Dantrium after intravenous administration is variable, between 4 to 8 hours' (Dantrium label). Ryanodex: 'ranged from 8.5 hours to 11.4 hours'. |
| Active cooling removes 2.5 C per 30 minutes and never cools below baseline. | sourced (rate, from volunteers not MH patients); no overshoot is an engineering assumption | 'After 30-min infusion of 4 degrees C or 20 degrees C fluid, core temperature decreased 2.5 +/- 0.4 degrees C and 1.4 +/- 0.2 degrees C, respectively.' (Rajek 2000, abstract) |
| After the crisis resolves, the remaining severity clears in under 2 minutes, CO2 production returns to resting with it, and heat is lost passively at about 1 C per 55 minutes. | engineering assumption, needs faculty judgement | none |
| Untreated, the patient arrests 30 minutes after severity passes one half. | engineering assumption, needs faculty judgement | none |
| In arrest the monitor shows no pulse, no pressure, no oximeter reading, and end-tidal CO2 falling toward zero. Resuscitation is not modeled. | engineering assumption | none |
| Time figures in the debrief (recognition 3 min, agent off 5 min, dantrolene 10 min, each from the first monitor cue) are drill conventions, not clinical standards. | drill convention; engineering assumption, needs faculty judgement | 'The likelihood of any complication increased 2.9 times per 2°C increase in maximum temperature and 1.6 times per 30-minute delay in dantrolene use.' (Larach 2010, abstract) |
| During the crisis the temperature offset the engine applies under anesthesia (0.5 C light, 1.3 C deep) is held at its value at onset, so temperature moves only with the crisis's heat and with cooling. Before 2026-11-24 the offset changed with depth, and turning the vaporizer off made the simulated patient hotter than leaving it on (seen in the round-1 treated-versus-untreated plot while the sensitivity grid was being prepared; fixed, with a test, and now checked by the grid). | engineering assumption | none |

## Sensitivity: what moves when the inputs move

From `node tools/crisis_sensitivity.mjs` (the drill runner on the real engine, one run per row). Each block ends with the assumption that drives it.

### Time of recognition

Agent off, 100% oxygen, hyperventilation, then dantrolene 2.5 mg/kg a minute later and cooling, started N minutes after the first monitor cue.

![Recognition](sens-recognition.png)

| Minutes after first cue | Outcome | First dose, min after onset | Controlled, min after onset | Arrest, min after onset | Peak EtCO2 | Peak temp C |
|---|---|---|---|---|---|---|
| 1 | controlled | 4.3 | 10.2 |  | 47 | 37.7 |
| 2 | controlled | 5.3 | 11.2 |  | 53 | 37.9 |
| 3 | controlled | 6.3 | 12.2 |  | 60 | 38.2 |
| 5 | controlled | 8.3 | 14.2 |  | 73 | 38.7 |
| 8 | controlled | 11.3 | 17.2 |  | 89 | 38.9 |
| 10 | controlled | 13.3 | 19.2 |  | 98 | 39.4 |
| 15 | controlled | 18.3 | 24.2 |  | 113 | 40.6 |
| 20 | controlled | 23.3 | 29.2 |  | 122 | 41.8 |
| 25 | arrest | 28.3 |  | 32.5 | 128 | 42.2 |
| 27 | arrest | 30.3 |  | 32.5 | 129 | 42.2 |
| 29 | arrest | 32.3 |  | 32.5 | 131 | 42.2 |
| 31 | arrest | 32.7 |  | 32.5 | 131 | 42.2 |

Driven by: the rise rate and the dantrolene response (both engineering assumptions) set every time in this table; the cliff between 20 and 25 minutes is the arrest rule (30 minutes above half severity), which is an engineering assumption with no source. The drill's convention figures (3, 5 and 10 minutes) all sit on the flat part of the curve: in this model a run that meets them and one that takes twice as long both end controlled, and differ in peak temperature by about a degree.

### Dose, timing, and the agent

One dose, with oxygen and hyperventilation; the vaporizer turned off or left on.

![Dose](sens-dose.png)

Agent off:

| Dose mg/kg | 3 min after cue | 10 min after cue | 20 min after cue |
|---|---|---|---|
| 0 | arrest | arrest | arrest |
| 0.5 | arrest | arrest | arrest |
| 1 | arrest | arrest | arrest |
| 1.5 | controlled at 19.3 | controlled at 26.3 | arrest |
| 2 | controlled at 13.8 | controlled at 20.8 | controlled at 30.8 |
| 2.5 | controlled at 12.2 | controlled at 19.2 | controlled at 29.2 |
| 3 | controlled at 11.5 | controlled at 18.5 | controlled at 28.5 |
| 5 | controlled at 10.4 | controlled at 17.4 | controlled at 27.4 |
| 10 | controlled at 9.8 | controlled at 16.8 | controlled at 26.8 |

Agent left on:

| Dose mg/kg | 3 min after cue | 10 min after cue | 20 min after cue |
|---|---|---|---|
| 0 | arrest | arrest | arrest |
| 0.5 | arrest | arrest | arrest |
| 1 | arrest | arrest | arrest |
| 1.5 | arrest | arrest | arrest |
| 2 | controlled at 27 | controlled at 34 | arrest |
| 2.5 | controlled at 24.8 | controlled at 31.8 | arrest |
| 3 | controlled at 23.9 | controlled at 30.9 | arrest |
| 5 | controlled at 22.6 | controlled at 29.6 | arrest |
| 10 | controlled at 21.9 | controlled at 28.9 | controlled at 38.9 |

Driven by: the dantrolene threshold and full-effect levels (engineering assumptions, anchored only to the cited doses) decide where 'arrest' becomes 'controlled' between 1 and 1.5 mg/kg; the agent-on factor of one half (engineering assumption) decides the right-hand table. On 2026-11-23 that factor was 0.4 and every dose in the agent-on table ended in arrest; this grid showed it and it was changed.

### Repeated small doses, five minutes apart, from three minutes after the cue

| Each dose mg/kg | Doses | Total mg/kg | Outcome | Controlled, min after onset | Peak temp C | First-dose item matches |
|---|---|---|---|---|---|---|
| 1 | 1 | 1 | arrest |  | 42.2 | label |
| 1 | 2 | 2 | controlled | 17.2 | 39.3 | label |
| 1 | 3 | 3 | controlled | 17.1 | 39.3 | label |
| 1 | 4 | 4 | controlled | 17.1 | 39.3 | label |
| 0.5 | 2 | 1 | arrest |  | 42.2 | outside |
| 0.5 | 4 | 2 | controlled | 24.6 | 41.1 | outside |
| 0.5 | 6 | 3 | controlled | 24.6 | 41.1 | outside |

### Hyperventilation and cooling, with dantrolene 2.5 mg/kg ten minutes after the cue

| Hyperventilation | Cooling | Outcome | Peak EtCO2 | Peak temp C | Final temp C |
|---|---|---|---|---|---|
| yes | yes | controlled | 98 | 39.4 | 37.5 |
| yes | no | controlled | 98 | 39.9 | 39.5 |
| no | yes | controlled | 111 | 39.4 | 37.5 |
| no | no | controlled | 111 | 39.9 | 39.5 |

Driven by: the CO2 rule ('stores') for the first column's effect; the cooling rate (sourced, from volunteers) for the second. Neither changes the outcome in this model: only dantrolene does.

### Patient size, age, and starting ventilation (untreated)

![Patient](sens-patient.png)

| kg | Age | Starting EtCO2 | EtCO2 +5, min | EtCO2 55, min | 39 C, min | Arrest, min |
|---|---|---|---|---|---|---|
| 50 | 18 | 38.2 | 2.9 | 5.6 | 14.7 | 32.5 |
| 50 | 29 | 38.3 | 2.9 | 5.6 | 14.7 | 32.5 |
| 50 | 80 | 38.2 | 2.8 | 5.6 | 14.7 | 32.5 |
| 60 | 18 | 37.9 | 2.6 | 5.2 | 14.7 | 32.5 |
| 60 | 29 | 37.8 | 2.6 | 5.2 | 14.7 | 32.5 |
| 60 | 80 | 37.9 | 2.6 | 5.1 | 14.7 | 32.5 |
| 76 | 18 | 37.8 | 2.3 | 4.6 | 14.7 | 32.5 |
| 76 | 29 | 37.7 | 2.3 | 4.6 | 14.7 | 32.5 |
| 76 | 80 | 37.8 | 2.3 | 4.6 | 14.7 | 32.5 |
| 90 | 18 | 37.2 | 2.1 | 4.3 | 14.7 | 32.5 |
| 90 | 29 | 37.3 | 2.1 | 4.3 | 14.7 | 32.5 |
| 90 | 80 | 37.3 | 2.1 | 4.3 | 14.7 | 32.5 |
| 110 | 18 | 37.6 | 1.9 | 3.9 | 14.7 | 32.5 |
| 110 | 29 | 37.6 | 1.9 | 3.9 | 14.7 | 32.5 |
| 110 | 80 | 37.6 | 1.9 | 3.9 | 14.7 | 32.5 |
| 130 | 18 | 37.3 | 1.7 | 3.6 | 14.7 | 32.5 |
| 130 | 29 | 37.3 | 1.7 | 3.6 | 14.7 | 32.5 |
| 130 | 80 | 37.3 | 1.7 | 3.6 | 14.7 | 32.5 |

| Tidal volume | Rate | Starting EtCO2 | EtCO2 +5, min | EtCO2 55, min |
|---|---|---|---|---|
| 450 | 10 | 56.7 | 2.1 | 0 |
| 450 | 13 | 46.1 | 2.2 | 3.1 |
| 520 | 10 | 47.8 | 2.2 | 2.7 |
| 520 | 13 | 37.7 | 2.3 | 4.6 |
| 520 | 16 | 30.5 | 2.3 | 5.8 |
| 600 | 13 | 30.6 | 2.3 | 5.8 |
| 600 | 16 | 24.3 | 2.3 | 7.1 |

Driven by: the severity clock is the same for every patient, so arrest and the temperature cues do not move with weight or age. The CO2 cues do: CO2 production scales with total body weight and the CO2 store (55.6 mL/mmHg) does not, so a 130 kg patient reaches 55 mmHg about two minutes sooner than a 50 kg one. That is the open calibration question in ENGINE.md B.3; it was not changed here (the CO2 workstream is paused). The drill's own patient is fixed at 76 kg.

### Direction checks on the grid

14 of 14 hold. A check fails when a later, smaller or less complete treatment does better than an earlier, larger or more complete one.

- holds: untreated arrest time is the same at every weight and age (it is set by the severity clock alone)
- holds: heavier patients reach an end-tidal CO2 of 55 sooner on weight-scaled ventilation (CO2 production scales with weight, the CO2 store does not)
- holds: a later recognition never gives a better outcome
- holds: a later recognition never gives a lower peak temperature or a lower peak end-tidal CO2
- holds: a later recognition never brings control sooner
- holds: a larger single dose never does worse (agent off, 3 min after the cue)
- holds: a larger single dose never does worse (agent off, 10 min after the cue)
- holds: a larger single dose never does worse (agent off, 20 min after the cue)
- holds: a larger single dose never does worse (agent on, 3 min after the cue)
- holds: a larger single dose never does worse (agent on, 10 min after the cue)
- holds: a larger single dose never does worse (agent on, 20 min after the cue)
- holds: at every dose and time, leaving the agent on is never better than turning it off
- holds: more repeats of 1 mg/kg never do worse
- holds: hyperventilation lowers the peak end-tidal CO2 and does not change temperature; cooling lowers the final temperature and does not change the peak CO2

## Not simulated

- Muscle rigidity and masseter spasm: the simulated patient has no muscle tone model, so the bedside finding is not offered.
- Potassium, pH, base excess, lactate, creatine kinase, myoglobin and coagulation: none is computed. The blood gas action reports the one value the engine has (PaCO2) and says so.
- Arrhythmia: the monitor draws one ECG shape; no rhythm change is simulated.
- Oxygen consumption does not rise with the crisis; only CO2 production does.
- The time it takes to mix dantrolene, the fluid given with it, and the limit on cold fluid volume.
- Cooling below normal temperature (overshoot), shivering, and a second episode hours later (recrudescence).
- Activated charcoal filters: the sevoflurane washout is the machine's own, with or without them.
- Depth of anesthesia is simulated, and nothing in the drill maintains it for you: once the vaporizer is off the simulated patient lightens unless you give an intravenous agent from the Drugs tab.
- The room has no alarm for anything except a saturation below 90.
- The capnogram trace is drawn at full height for any end-tidal CO2 of 50 mmHg or more; the number beside it is correct.

## Where the sources disagree

- First dantrolene dose: MHAUS 2.5 mg/kg; the European group 2 mg/kg; the Association of Anaesthetists 2 to 3 mg/kg then 1 mg/kg every 5 minutes; the three FDA labels a minimum of 1 mg/kg continued until signs subside. None of the labels states a typical effective dose.
- Repeat interval: only the Association of Anaesthetists gives one in minutes (5). End points differ: end-tidal CO2, rigidity and heart rate (MHAUS); cardiac and respiratory stability (European group); 'symptoms subside' (labels).
- Ceiling: the labels call 10 mg/kg the maximum cumulative dose; MHAUS and the European group allow more while reconsidering the diagnosis.
- Oxygen flow: MHAUS '10L/min'; the European group 'high flow'; the Association of Anaesthetists 'maximum flow' with ventilation 2 to 3 times normal; the labels give no flow.
- Cooling: MHAUS starts above 39 C and stops below 38 C; the European group stops below 38.5 C.
- After the crisis: MHAUS advises dantrolene 1 mg/kg every 4 to 6 hours for at least 24 hours; the Association of Anaesthetists advises against routine dantrolene once controlled.
- Calcium for hyperkalemia: listed by MHAUS for life-threatening hyperkalemia; the Association of Anaesthetists says only in extremis. The European guideline prints '50 IU insulin', which looks like an error and is not used.

## Questions for faculty

1. Which protocol should the drill teach? It teaches MHAUS today, by an AI author's choice.
2. How should the first dose be scored? Options A to D are laid out above; B is in force. Under B a learner who gives 1 mg/kg and repeats it meets the item and is told it matches the FDA labels and is not the taught protocol.
3. Is 'critical only if every cited source states it' the right rule? It leaves four critical items: stop the trigger, 100% oxygen, give dantrolene, give no trigger. Calling for help is not critical under it, because the drug labels do not mention it.
4. Is onset to full severity in about five minutes, with end-tidal CO2 passing 55 mmHg at about four and a half minutes on unchanged ventilation, the timeline to teach in real time?
5. Should a single 2.5 mg/kg dose control the episode in six to eight minutes, and 1 mg/kg alone fail to?
6. With full-dose dantrolene and the vaporizer left on, the model lets the dose work at half strength: control takes about three times as long. Is that the consequence to show?
7. What should the untreated end be, and when? Today: arrest 30 minutes after severity passes one half, at any weight or age (see the sensitivity section).
8. Should the debrief show time conventions at all? They are labelled as conventions and never change whether an item is met.
9. Should recorded-only items (help, surgeon, charcoal filters, hyperkalemia plan, urine output, handover) be listed in adherence, given that the room only knows a button was pressed?
10. Should the room have a high end-tidal CO2 or temperature alarm in a drill?

## Sources

- Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ Read 2026-11-24.
- Malignant Hyperthermia Association of the United States. Post Acute Phase Management in PACU or ICU. https://www.mhaus.org/healthcare-professionals/after-a-crisis/post-acute-phase/ Read 2026-11-23.
- Malignant Hyperthermia Association of the United States. Recommendation on interventions to alleviate hyperthermia (2018). https://www.mhaus.org/healthcare-professionals/mhaus-recommendations/what-evidence-based-interventions-are-recommended-to-alleviate-hyperthermia-associated-with-malignant-hyperthermia/ Read 2026-11-23.
- Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=4df35098-8702-46be-ac67-30cfdf1aa570 Read 2026-11-24.
- Revonto (dantrolene sodium for injection), prescribing information. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=f1650487-32bd-4017-b9c2-b38829a531af Read 2026-11-24.
- Ryanodex (dantrolene sodium) for injectable suspension, prescribing information, Eagle Pharmaceuticals, revised 4/2024. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8f7b3ac0-604d-4c78-b545-5e0f8ea3d698 Read 2026-11-24.
- Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). Read on 2026-11-23; the publisher refused the page on 2026-11-24, so it was not re-read. https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15317 Read 2026-11-23.
- Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext Read 2026-11-24.
- Rosenberg H, et al. Malignant hyperthermia: a review. Orphanet J Rare Dis 2015;10:93. doi:10.1186/s13023-015-0310-1 (open access review). https://pmc.ncbi.nlm.nih.gov/articles/PMC4524368/ Read 2026-11-23.
- Larach MG, et al. Clinical presentation, treatment, and complications of malignant hyperthermia in North America from 1987 to 2006. Anesth Analg 2010;110:498-507. doi:10.1213/ANE.0b013e3181c6b9b2. Abstract only was read. https://doi.org/10.1213/ANE.0b013e3181c6b9b2 Read 2026-11-23.
- Rajek A, et al. Core cooling by central venous infusion of ice-cold (4 degrees C and 20 degrees C) fluid. Anesthesiology 2000;93:629-637. doi:10.1097/00000542-200009000-00010. Abstract only was read; healthy anesthetized volunteers. https://doi.org/10.1097/00000542-200009000-00010 Read 2026-11-23.

## How to reproduce

```
cd crisis-sim && npx vitest run test/crisis-recovery.test.js test/crisis-anaphylaxis.test.js test/crisis-drill.test.js
node tools/effects_check.mjs
node tools/crisis_probe.mjs malignant-hyperthermia treated
node tools/crisis_sensitivity.mjs
uv run --with matplotlib python3 tools/crisis_packet.py malignant-hyperthermia
python3 tools/dev_server.py 8211 &   # then
uv run --with playwright python3 tools/crisis_check.py OUT tools/test-account.example.json 8211
```
