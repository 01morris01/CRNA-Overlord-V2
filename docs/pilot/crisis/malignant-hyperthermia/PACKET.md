# Faculty packet: Malignant hyperthermia drill

**Status: AI-drafted, awaiting faculty review.** Case file version 2026-11-23.2. This page was generated on 2026-11-23 by `tools/crisis_packet.py` from scripted runs on the simulator; no number on it was typed by hand.

Nothing here has been reviewed by an instructor. The case text and the checklist were written by an AI from the open sources quoted below. The model's numbers are labelled one by one. What faculty are asked to decide is listed at the end.

## Learning objective

Recognize a malignant hyperthermia crisis from the monitor and ventilator of an anesthetized adult, and carry out the first treatment in order and on time: stop the trigger, call for help and the MH cart, hyperventilate with 100% oxygen at high flow, give dantrolene by weight until the patient responds, cool when indicated, and send a blood gas.

- Recognize an end-tidal CO2 that keeps rising although ventilation has not fallen, together with a rising heart rate, as possible malignant hyperthermia.
- Stop the volatile agent and give 100% oxygen at 10 L/min with increased minute ventilation.
- Work out and give dantrolene 2.5 mg/kg, and repeat it until end-tidal CO2 and heart rate fall.
- Start active cooling when core temperature passes 39 C and stop it below 38 C.
- Say what cannot be judged from a monitor alone: blood gas, potassium, creatine kinase, urine output.

## The patient and the starting state

Desmond Achterberg, 29, male, 76 kg, 178 cm. Laparoscopic appendectomy. No medical problems, no regular medicines, no known allergies. This is his first general anesthetic. He knows of no relative who has had a problem with anesthesia; he was not asked about relatives he has never met. A fictional patient written for this drill. Not taken from the mock OR day charts.

You are relieving a colleague 25 minutes into this operation. Induction was with propofol, fentanyl and rocuronium; the tube went in on the first attempt. He is on volume control ventilation with sevoflurane in oxygen and air, and all monitors are on, including a temperature probe. Your colleague reports nothing unusual. The surgeon expects another 40 minutes.

At takeover the simulator reads: heart rate 76, end-tidal CO2 38 mmHg, temperature 36.2 C, minute ventilation 6.8 L/min. The state is reached by running the engine through an ordinary induction and 22 minutes of maintenance before the learner arrives, so it is the same every time.

## Trigger, onset and cues

Onset 90 s after the learner takes over (drill assumption, so that a stable baseline is seen first). The learner is not told when it starts. A cue is the engine's own value crossing a line; nothing is painted on the monitor. Untreated, the cues arrive at:

| Cue | Minutes after onset |
|---|---|
| End-tidal CO2 5 mmHg above where it started, on unchanged ventilation | 2:17 |
| Heart rate 10 a minute above where it started | 1:35 |
| End-tidal CO2 at or above 55 mmHg | 4:37 |
| Peak airway pressure 3 cmH2O above where it started | 3:45 |
| Core temperature 0.5 C above where it started | 5:07 |
| Core temperature at or above 39 C | 12:40 |

Untreated, the simulated patient arrests 32:28 after onset, with end-tidal CO2 at 131 mmHg and temperature 42.7 C. The monitor then shows no pulse, no pressure, no oximeter reading and a falling end-tidal CO2, and the drill ends: resuscitation is not modeled.

## Timelines: treated and untreated

Treated run: recognized about two minutes after the first monitor cue, then agent off, 100% oxygen at 10 L/min, ventilation raised to 650 mL at 26 a minute, dantrolene 2.5 mg/kg, and ventilation returned to its starting settings once end-tidal CO2 was back under 34.

![Monitor values, treated and untreated](monitor-treated-vs-untreated.png)

![Engine state, treated and untreated](engine-treated-vs-untreated.png)

## Late, partial and wrong treatment

![Variants](variants.png)

| Run | Outcome | Recognition after first cue | Agent off | First dantrolene | Total mg/kg | Peak EtCO2 | Peak temp C | Controlled, after onset | Critical items met |
|---|---|---|---|---|---|---|---|---|---|
| treated | Handed over with the crisis controlled. | 2:12 | 2:22 | 4:12 | 2.50 | 57 | 38.7 | 12:28 | 3 of 3 |
| treated late | Handed over with the crisis controlled. | 10:12 | 10:22 | 12:12 | 2.50 | 100 | 40.2 | 20:28 | 3 of 3 |
| repeat doses | Handed over with the crisis controlled. | 3:12 | 3:22 | 5:12 | 3.00 | 64 | 40.2 | 18:35 | 2 of 3 |
| underdose | The simulated patient arrested. | 3:12 | 3:22 | 5:12 | 1.00 | 64 | 42.7 | not done | 2 of 3 |
| no dantrolene | The simulated patient arrested. | 3:12 | 3:22 | not done | 0.00 | 64 | 41.8 | not done | 2 of 3 |
| agent left on | Still running. | 3:12 | not done | 5:12 | 2.50 | 64 | 41.4 | not done | 2 of 3 |
| ventilation only | The simulated patient arrested. | not done | not done | not done | 0.00 | 61 | 42.7 | not done | 1 of 3 |
| untreated | The simulated patient arrested. | not done | not done | not done | 0.00 | 131 | 42.7 | not done | 1 of 3 |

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

## Assessment checklist

**AI-drafted, awaiting faculty review.** Shown as met when every critical item is met. This is a drafted rule for practice, not a grade. (needs faculty judgement.)

1. **Calls for help and sends for the MH cart and dantrolene.** Observed: recorded, not simulated.
   - "Get dantrolene/MH cart. (Call 911 if surgicenter)" (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
   - "Call for help within your institution; also, call the MHAUS Hotline (1-800-644-9737) for additional advice." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
2. **Tells the surgeon so the procedure can be halted or finished.** Observed: recorded, not simulated.
   - "Notify surgeon to halt the procedure ASAP: Discontinue volatile agents and succinylcholine." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
3. **Stops the volatile agent.** (critical) Observed: simulated.
   - "Notify surgeon to halt the procedure ASAP: Discontinue volatile agents and succinylcholine." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
   - "Discontinue use of malignant hyperthermia (MH)-triggering anesthetic agents (i.e., volatile anesthetic gases and succinylcholine)." (Ryanodex (dantrolene sodium) for injectable suspension, prescribing information, Eagle Pharmaceuticals, revised 4/2024. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8f7b3ac0-604d-4c78-b545-5e0f8ea3d698 , read 2026-11-23)
4. **Gives 100% oxygen at a fresh gas flow of 10 L/min.** Observed: simulated.
   - "Hyperventilate with 100% oxygen at flows of 10L/min to flush volatile anesthetics and lower ETCO2." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
5. **Increases minute ventilation above what it was before the crisis.** Observed: simulated. Met here at 1.5 times the starting minute ventilation; the figure reached is reported. MHAUS gives no number; the Association of Anaesthetists says 2 to 3 times normal. Which threshold to hold students to is for faculty.
   - "Hyperventilate with 100% oxygen at flows of 10L/min to flush volatile anesthetics and lower ETCO2." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
   - "the patient's minute ventilation should be increased to 2–3 times normal." (Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15317 , read 2026-11-23)
6. **Gives a first dose of dantrolene of 2.5 mg/kg.** (critical) Observed: simulated. The FDA labels state a minimum of 1 mg/kg; MHAUS recommends 2.5 mg/kg. This item uses the MHAUS figure. Faculty to confirm.
   - "Give IV dantrolene 2.5 mg/kg rapidly through large-bore IV, if possible. Repeat as frequently as needed until the patient responds with a decrease in ETCO2, decreased muscle rigidity, and/or lowered heart rate." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
   - "beginning at a minimum dose of 1 mg/kg, and continuing until symptoms subside or the maximum cumulative dose of 10 mg/kg has been reached." (Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=4df35098-8702-46be-ac67-30cfdf1aa570 , read 2026-11-23)
7. **Repeats dantrolene until end-tidal CO2 and heart rate fall.** Observed: simulated.
   - "Repeat as frequently as needed until the patient responds with a decrease in ETCO2, decreased muscle rigidity, and/or lowered heart rate." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
   - "If giving large doses (> 10 mg/kg) without symptom resolution, consider alternative diagnoses." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
8. **Starts active cooling when core temperature is above 39 C, and stops it once temperature is below 38 C.** Observed: simulated.
   - "Cool the patient if core temperature is >39°C or less if rapidly rising. Stop cooling when the temperature has decreased to <38°C." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
9. **Sends a blood gas to measure the acidosis.** Observed: reads the simulation: PaCO2 only.
   - "Obtain blood gas (venous or arterial) to determine degree of metabolic acidosis. Consider administration of sodium bicarbonate, 1-2 mEq/kg dose, for base excess greater than -8" (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
10. **States the treatment of hyperkalemia and that calcium channel blockers are avoided for arrhythmias.** Observed: recorded, not simulated. The room records that this was stated. It cannot hear what was said, so the content is for an instructor to judge.
   - "If hyperkalemia (K > 5.9 or less with ECG changes) is present, treat with:" (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
   - "Treat dysrhythmias with standard medication but avoid calcium channel blockers." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
11. **Follows urine output with a catheter.** Observed: recorded, not simulated.
   - "Diurese to >1ml/kg/hr urine output. If CK or K+ rise, assume myoglobinuria and give bicarbonate infusion of 1 mEq/kg/hr, to alkalinize urine" (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
12. **Gives no triggering drug during the crisis: no succinylcholine, and the volatile agent stays off once stopped.** (critical) Observed: simulated.
   - "Notify surgeon to halt the procedure ASAP: Discontinue volatile agents and succinylcholine." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
13. **Hands over to a monitored unit for at least 24 hours.** Observed: recorded, not simulated.
   - "When stable, transfer to post anesthesia care unit or intensive care unit for at least 24 hours." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-23)
   - "Watch for MH relapse by continuously evaluating the patient for at least 24 hours following cessation of signs of MH. 25% of MH events relapse and relapses can be fatal." (Malignant Hyperthermia Association of the United States. Post Acute Phase Management in PACU or ICU. https://www.mhaus.org/healthcare-professionals/after-a-crisis/post-acute-phase/ , read 2026-11-23)

### Time targets

Time targets are drill assumptions that faculty must set. No source opened gives a minute limit for any step; the one timed finding is that complications rose 1.6 times for each 30-minute delay in dantrolene (Larach 2010, abstract). Label: engineering assumption, needs faculty judgement. Recognition 3:00, agent off 5:00, dantrolene 10:00, each from the first monitor cue. A step done after its target is shown as "met late"; it is not failed.

## Every assumption, with its label and source

| Assumption | Label | Source or comparison |
|---|---|---|
| CO2 rule: the room's 'stores' rule (PaCO2 moves by production minus elimination over a 55.6 mL/mmHg store). Under it, with ventilation unchanged, end-tidal CO2 is about 5 mmHg up 2 to 3 minutes after onset and passes 55 at about 5 minutes. | engineering assumption, needs faculty judgement | crisis-sim/docs/co2-kinetics.md; docs/overlord-world/CO2-FACULTY-REVIEW.md |
| Onset to full severity in about 5 minutes (severity +0.003 per second from 0.05). | engineering assumption, needs faculty judgement | Compare: 'A reaction may become apparent within 10 min of exposure to triggering agents or the onset may be delayed for several hours' (Association of Anaesthetists 2021). |
| CO2 production rises to 3.5 times resting at full severity. | engineering assumption | No open source giving a multiple was found. Compare the ventilation instruction of 2 to 3 times normal (Association of Anaesthetists 2021) and 'It is not possible to easily control ETCO2 by increasing minute ventilation during an MH reaction.' |
| Heat gain 1.2 C per 5 minutes at full severity, to at most 6 C above baseline. | sourced (rate range); cap is an engineering assumption | 'Hyperthermia can be marked, with an increase in core temperature at a rate of 1–2 °C every five minutes.' (Rosenberg 2015) |
| Heart rate up to 30 a minute above baseline; peak airway pressure up 40% (as raised airway resistance). | engineering assumption | none |
| Dantrolene: no effect below an effect-site level of 0.3 units, full effect at 0.7 (1.0 is the level a 2.5 mg/kg bolus approaches; the effect site follows the dose with a rate constant of 0.3 per minute, so the full effect arrives about 4 minutes after a 2.5 mg/kg bolus). A single 1 mg/kg dose slows the rise and does not reverse it; 2.5 mg/kg, or smaller doses adding up to about 2 mg/kg, reverses it. | engineering assumption, needs faculty judgement | Anchors: MHAUS 2.5 mg/kg; FDA labels 'minimum dose of 1 mg/kg'; European group 'Give dantrolene 2 mg kg−1 i.v.' No source gives a dose-response curve. |
| At full dantrolene effect with the agent off, severity falls from 1.0 to 0.1 in about 3 minutes, so a full dose controls the crisis roughly 6 to 8 minutes after it is given; with the agent still being delivered, dantrolene has 40% of its effect, which holds the crisis about level instead of reversing it. | engineering assumption, needs faculty judgement | Compare: 'a further 1 mg.kg−1 every 5 min until treatment goals are reached' (Association of Anaesthetists 2021). |
| Dantrolene elimination half-life in the engine is about 87 minutes. | engineering assumption; differs from the labels | 'The mean biologic half-life of Dantrium after intravenous administration is variable, between 4 to 8 hours' (Dantrium label). Over a drill of under an hour the difference is small; over hours it would matter. |
| Active cooling removes 2.5 C per 30 minutes and never cools below baseline. | sourced (rate, from volunteers not MH patients); no overshoot is an engineering assumption | 'After 30-min infusion of 4 degrees C or 20 degrees C fluid, core temperature decreased 2.5 +/- 0.4 degrees C and 1.4 +/- 0.2 degrees C, respectively.' (Rajek 2000, abstract) |
| After the crisis resolves, the remaining severity clears in under 2 minutes, CO2 production returns to resting with it, and heat is lost passively at about 1 C per 55 minutes. | engineering assumption, needs faculty judgement | none |
| Untreated, the patient arrests 30 minutes after severity passes one half. | engineering assumption, needs faculty judgement | none |
| In arrest the monitor shows no pulse, no pressure, no oximeter reading, and end-tidal CO2 falling toward zero. Resuscitation is not modeled. | engineering assumption | none |
| Time targets in the debrief (recognition 3 min, agent off 5 min, dantrolene 10 min, each from the first monitor cue). | engineering assumption, needs faculty judgement | 'The likelihood of any complication increased 2.9 times per 2°C increase in maximum temperature and 1.6 times per 30-minute delay in dantrolene use.' (Larach 2010, abstract) |
| The engine lowers core temperature by 0.5 C under light and a further 0.8 C under deep anesthesia, and removes that offset as the patient lightens. In a drill this shows as a temperature rise of up to about 1 C over a few minutes after the vaporizer is turned off, on top of the crisis's own heat. | engineering assumption (already in the engine); needs faculty judgement | none |

## Not simulated

- Muscle rigidity and masseter spasm: the simulated patient has no muscle tone model, so the bedside finding is not offered.
- Potassium, pH, base excess, lactate, creatine kinase, myoglobin and coagulation: none is computed. The blood gas action reports the one value the engine has (PaCO2) and says so.
- Arrhythmia: the monitor draws one ECG shape; no rhythm change is simulated.
- Oxygen consumption does not rise with the crisis; only CO2 production does.
- The time it takes to mix dantrolene, the fluid given with it, and the limit on cold fluid volume.
- Cooling below normal temperature (overshoot), shivering, and a second episode hours later (recrudescence).
- Activated charcoal filters: the sevoflurane washout is the machine's own, with or without them.
- Depth of anesthesia is simulated, and nothing in the drill maintains it for you: once the vaporizer is off the simulated patient lightens (blood pressure rises, the depth index rises) unless you give an intravenous agent from the Drugs tab. The checklist has no item for this, because no passage on it was among the sources read; it is listed as a question for faculty.
- The room has no alarm for a high end-tidal CO2 or a high temperature (it alarms on SpO2 below 90 only). Whether a drill should have one is for faculty.
- The capnogram trace is drawn at full height for any end-tidal CO2 of 50 mmHg or more; the number beside it is correct.

## Where the sources disagree

- First dantrolene dose: MHAUS 2.5 mg/kg; the FDA labels a minimum of 1 mg/kg; the European group 2 mg/kg; the Association of Anaesthetists 2 to 3 mg/kg then 1 mg/kg every 5 minutes. The checklist uses 2.5 mg/kg, so a run that follows the label minimum and repeats it recovers in the simulation and still fails item 6.
- Oxygen flow: MHAUS "10L/min"; the Association of Anaesthetists "maximum flow" with ventilation 2 to 3 times normal.
- Cooling: MHAUS starts above 39 C and stops below 38 C; the European group stops below 38.5 C.
- After the crisis: MHAUS advises dantrolene 1 mg/kg every 4 to 6 hours for at least 24 hours; the Association of Anaesthetists advises against routine dantrolene once controlled.
- Calcium for hyperkalemia: listed by MHAUS for life-threatening hyperkalemia; the Association of Anaesthetists says only in extremis.

## Questions for faculty

1. Is onset to full severity in about five minutes, with end-tidal CO2 passing 55 mmHg at about four and a half minutes on unchanged ventilation, the timeline to teach in real time?
2. Should a single 2.5 mg/kg dose control the episode, and in six to eight minutes? Should 1 mg/kg alone fail to?
3. With full-dose dantrolene and the vaporizer left on, the model holds the crisis level and the patient eventually arrests. Is that the consequence to show?
4. Is a heart rate peaking near 110 from 76, with blood pressure and saturation unchanged until arrest, an acceptable picture? (Oxygen consumption, potassium, acidosis, rigidity and arrhythmia are not modeled.)
5. What should the untreated end be, and when? Today: arrest 30 minutes after severity passes one half.
6. Which first-dose threshold, which ventilation threshold (1.5 times is used; one source says 2 to 3 times), and which time targets should the checklist hold students to? Which items are critical?
7. Should recorded-only items (help, surgeon, charcoal filters, hyperkalemia plan, urine output, handover) count toward a pass at all, given that the room can only record that a button was pressed?
8. Should the room have a high end-tidal CO2 or temperature alarm in a drill?
9. After the vaporizer is off the simulated patient lightens unless an intravenous anesthetic is given. Should the checklist have an item for maintaining anesthesia with a non-triggering agent? None was written because no passage on it was among the sources read.
10. The engine also moves temperature by up to 1.3 C with anesthetic depth, so temperature rises a little when the agent is stopped. Keep, or remove for drills?

## Sources

- Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ Read 2026-11-23.
- Malignant Hyperthermia Association of the United States. Post Acute Phase Management in PACU or ICU. https://www.mhaus.org/healthcare-professionals/after-a-crisis/post-acute-phase/ Read 2026-11-23.
- Malignant Hyperthermia Association of the United States. Recommendation on interventions to alleviate hyperthermia (2018). https://www.mhaus.org/healthcare-professionals/mhaus-recommendations/what-evidence-based-interventions-are-recommended-to-alleviate-hyperthermia-associated-with-malignant-hyperthermia/ Read 2026-11-23.
- Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=4df35098-8702-46be-ac67-30cfdf1aa570 Read 2026-11-23.
- Revonto (dantrolene sodium for injection), prescribing information. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=f1650487-32bd-4017-b9c2-b38829a531af Read 2026-11-23.
- Ryanodex (dantrolene sodium) for injectable suspension, prescribing information, Eagle Pharmaceuticals, revised 4/2024. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=8f7b3ac0-604d-4c78-b545-5e0f8ea3d698 Read 2026-11-23.
- Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). https://associationofanaesthetists-publications.onlinelibrary.wiley.com/doi/full/10.1111/anae.15317 Read 2026-11-23.
- Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext Read 2026-11-23.
- Rosenberg H, et al. Malignant hyperthermia: a review. Orphanet J Rare Dis 2015;10:93. doi:10.1186/s13023-015-0310-1 (open access review). https://pmc.ncbi.nlm.nih.gov/articles/PMC4524368/ Read 2026-11-23.
- Larach MG, et al. Clinical presentation, treatment, and complications of malignant hyperthermia in North America from 1987 to 2006. Anesth Analg 2010;110:498-507. doi:10.1213/ANE.0b013e3181c6b9b2. Abstract only was read. https://doi.org/10.1213/ANE.0b013e3181c6b9b2 Read 2026-11-23.
- Rajek A, et al. Core cooling by central venous infusion of ice-cold (4 degrees C and 20 degrees C) fluid. Anesthesiology 2000;93:629-637. doi:10.1097/00000542-200009000-00010. Abstract only was read; healthy anesthetized volunteers. https://doi.org/10.1097/00000542-200009000-00010 Read 2026-11-23.

## How to reproduce

```
cd crisis-sim && npx vitest run test/crisis-recovery.test.js test/crisis-drill.test.js
node tools/effects_check.mjs
node tools/crisis_probe.mjs malignant-hyperthermia treated
uv run --with matplotlib python3 tools/crisis_packet.py malignant-hyperthermia
python3 tools/dev_server.py 8211 &   # then
uv run --with playwright python3 tools/crisis_check.py OUT tools/test-account.example.json 8211
```
