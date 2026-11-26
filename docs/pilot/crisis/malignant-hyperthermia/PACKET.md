# Faculty packet: Malignant hyperthermia drill

**Status: AI-drafted, awaiting faculty review. Scoring: awaiting faculty decision.** Case file version 2026-11-25.1. Generated on 2026-11-24 by `tools/crisis_packet.py` from runs on the simulator; no number on this page was typed by hand.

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

| Run | OUTCOME: result | Lowest MAP | Peak EtCO2 | Peak temp C | Peak SBP | Controlled, after onset | ADHERENCE: recognition after first cue | First dose after first cue | First dose matches | Items met (reported-only items not counted) | Critical met: all-sources rule ; taught-protocol proposal |
|---|---|---|---|---|---|---|---|---|---|---|---|
| untreated | arrest | 78 | 131 | 42.2 | 111 | not done | not done | not done | outside every source | 0 of 12 | 0 of 4 ; 0 of 6 |
| treated | controlled | 78 | 57 | 38.2 | 129 | 12:25 | 2:12 | 4:12 | mhaus (taught) | 12 of 12 | 4 of 4 ; 6 of 6 |
| treated late | controlled | 78 | 100 | 39.7 | 133 | 20:25 | 10:12 | 12:12 | mhaus (taught) | 13 of 13 | 4 of 4 ; 6 of 6 |
| repeat doses | controlled | 78 | 64 | 39.6 | 135 | 18:21 | 3:12 | 5:12 | label | 7 of 13 | 4 of 4 ; 6 of 6 |
| underdose | arrest | 78 | 64 | 42.2 | 135 | not done | 3:12 | 5:12 | label | 5 of 13 | 3 of 4 ; 5 of 6 |
| no dantrolene | arrest | 78 | 64 | 41.3 | 135 | not done | 3:12 | not done | outside every source | 6 of 13 | 3 of 4 ; 5 of 6 |
| agent left on | still active | 78 | 64 | 40.1 | 108 | not done | 3:12 | 5:12 | mhaus (taught) | 4 of 12 | 2 of 4 ; 4 of 6 |
| ventilation only | arrest | 78 | 61 | 42.2 | 109 | not done | not done | not done | outside every source | 1 of 12 | 0 of 4 ; 1 of 6 |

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

## Source audit

Every source was re-opened for this audit. Read stamp 2026-11-25 is UTC; the machine clock was 2026-11-24 22:06 EST at the first fetch. No revision date is printed on the MHAUS pages or the Resuscitation Council UK sheet. A regimen is accepted only if its source was read in full and the passage it rests on is recorded; the validator refuses the file otherwise.

| Key | Title | Issuing body | Version or date | Formulation | Population | Route | Scenario it addresses | Read as | Read |
|---|---|---|---|---|---|---|---|---|---|
| `mhaus-crisis` | Managing A Crisis: Emergency Treatment for An Acute MH Event | Malignant Hyperthermia Association of the United States (MHAUS) | No revision or 'last updated' date is printed on the page (site footer reads '© 2026') | not a drug label | Not restricted by age; hyperkalemia section gives separate pediatric and adult insulin/dextrose doses; dantrolene dose is per kg with no age or weight limits stated | IV | Acute (intra-operative) malignant hyperthermia crisis, including surgicenters | **full text** | 2026-11-25 |
| `mhaus-postacute` | Post Acute Phase Management in PACU or ICU | Malignant Hyperthermia Association of the United States (MHAUS) | No revision or 'last updated' date is printed on the page (site footer reads '© 2026') | not a drug label | Not restricted by age or weight; doses per kg | IV | Post-acute phase after an MH crisis, in PACU or ICU | **full text** | 2026-11-25 |
| `mhaus-cooling` | What evidence-based interventions are recommended to alleviate hyperthermia associated with Malignant Hyperthermia? | Malignant Hyperthermia Association of the United States (MHAUS) | Posted in 2018 | not a drug label | Not restricted by age; cold IV fluid limit stated for adults ('typically about three liters in adults') | IV (dantrolene; refrigerated IV fluid) plus external and invasive cooling methods | Thermal management during an MH crisis | **full text** | 2026-11-25 |
| `dantrium-label` | Dantrium Intravenous prescribing information (DailyMed SPL, setid 4df35098-8702-46be-ac67-30cfdf1aa570) | Par Health USA (label 'Manufactured for: Par Health USA'); published by NLM DailyMed | Revised: 12/2025 (SPL version 15, effective time 20260310) | Dantrium Intravenous: lyophilized dantrolene sodium 20 mg per 70 mL vial; reconstitute each vial with 60 mL sterile water for injection USP (without a bacteriostatic agent); resulting concentration is not stated in this label (20 mg in 60 mL is about 0.33 mg/mL by arithmetic); 3000 mg mannitol per vial, plus sodium hydroxide to pH about 9.5 | Patients of all ages; pediatric dose stated to be the same as for adults; weight-based (mg/kg) with no weight limits | IV (continuous rapid intravenous push for crisis treatment); oral capsules mentioned for pre-operative and post-crisis use | Drug labelling for all indicated uses: treatment of malignant hyperthermia crisis, pre-operative prophylaxis, post-crisis follow-up | **full text** | 2026-11-25 |
| `revonto-label` | Revonto prescribing information (DailyMed SPL, setid f1650487-32bd-4017-b9c2-b38829a531af) | USWM, LLC (US WorldMeds); published by NLM DailyMed | SPL version 2, effective time 20240514 (no 'Revised' line found in the SPL XML) | Revonto: lyophilized dantrolene sodium 20 mg per 65 mL vial; reconstitute each vial with 60 mL sterile water for injection USP (without a bacteriostatic agent); resulting concentration is not stated in this label (20 mg in 60 mL is about 0.33 mg/mL by arithmetic); 3000 mg mannitol per vial, plus sodium hydroxide to pH about 9.5 | Patients of all ages; pediatric dose stated to be the same as for adults; weight-based (mg/kg) with no weight limits | IV (continuous rapid intravenous push for crisis treatment); oral capsules mentioned for pre-operative and post-crisis use | Drug labelling for all indicated uses: treatment of malignant hyperthermia crisis, pre-operative prophylaxis, post-crisis follow-up | **full text** | 2026-11-25 |
| `ryanodex-label` | RYANODEX (dantrolene sodium) for injectable suspension prescribing information (DailyMed SPL, setid 8f7b3ac0-604d-4c78-b545-5e0f8ea3d698) | Eagle Pharmaceuticals, Inc. (label 'Marketed by'); published by NLM DailyMed | SPL version 10, effective time 20241030 (no 'Revised' line found in the SPL XML) | RYANODEX: lyophilized dantrolene sodium 250 mg per 20 mL vial; reconstitute with 5 mL sterile water for injection (without a bacteriostatic agent); carton states 'Reconstitution yields 50 mg/mL' (an orange suspension, not a solution); 125 mg mannitol, 25 mg polysorbate 80, 4 mg povidone K12 per vial; pH about 10.3 | Adults and pediatric patients; pediatric weight-based dose stated to be the same as for adults; no weight limits | IV (intravenous push) | Drug labelling for all indicated uses: treatment of malignant hyperthermia and prevention in patients at high risk | **full text** | 2026-11-25 |
| `aoa-2021` | Malignant hyperthermia 2020: Guideline from the Association of Anaesthetists | Association of Anaesthetists (Hopkins PM, Girard T, Dalay S, Jenkins B, Thacker A, Patteril M, McGrady E) | Anaesthesia 2021, doi:10.1111/anae.15317; 'Accepted: 20 October 2020'; cover dated October 2020 | not a drug label | Adult and paediatric patients; dose based on actual bodyweight; 5-minute re-dose interval is spelled out in the body text for children, while for adults each syringe is given as soon as it is made up | IV | Intra-operative MH reaction, post-reaction care, referral, and management of patients at increased risk | **full text** | 2026-11-25 |
| `emhg-2010` | Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group | European Malignant Hyperthermia Group (Glahn KPE et al.), British Journal of Anaesthesia | Br J Anaesth, Volume 105, Issue 4, P417-420, October 2010 | not a drug label | Not restricted by age; dantrolene per kg; adult examples given (ampoule count, amiodarone, insulin) | IV | Recognition and treatment of an MH crisis during or shortly after anaesthesia | **full text** | 2026-11-25 |
| `rosenberg-2015` | Malignant hyperthermia: a review | Rosenberg H, Pollock N, Schiemann A, Bulger T, Stowell K; Orphanet Journal of Rare Diseases | Orphanet J Rare Dis. 2015 Aug 4;10:93 (Accepted 2015 Jul 22) | not a drug label | General review; all ages |  | Narrative review of MH: clinical description, diagnosis, genetics, management | **full text** | 2026-11-25 |
| `larach-2010` | Clinical Presentation, Treatment, and Complications of Malignant Hyperthermia in North America from 1987 to 2006 | Larach MG, Gronert GA, Allen GC, Brandom BW, Lehman EB; Anesthesia & Analgesia (North American MH Registry data) | Anesthesia & Analgesia 110(2):p 498-507, February 2010 | not a drug label | 286 MH episodes reported to the North American MH Registry, 1987 to 2006 (United States and Canada); young males 74.8% |  | Registry analysis of anaesthetic MH episodes: presentation, treatment, complications | **abstract only** | 2026-11-25 |
| `rajek-2000` | Core cooling by central venous infusion of ice-cold (4 degrees C and 20 degrees C) fluid: isolation of core and peripheral thermal compartments | Rajek A, Greif R, Sessler DI, Baumgardner J, Laciny S, Bastanmehr H; Anesthesiology | Anesthesiology 2000; 93: 629-37 (September 2000) | not a drug label | Nine volunteers, each studied on two days, anaesthetised with isoflurane (not MH patients) | IV (central venous infusion of cold saline) | Volunteer study of induced hypothermia by cold central venous fluid; not an MH study | **abstract only** | 2026-11-25 |

Sources read only as an abstract support no regimen and no checklist item; they appear only as comparisons in the assumption table.

### The passages relied on (each under 25 words, with its place in the document)

- `mhaus-crisis` https://www.mhaus.org/healthcare-professionals/managing-a-crisis/
  - first-dose: "Give IV dantrolene 2.5 mg/kg rapidly through large-bore IV, if possible." (Emergency Treatment for An Acute MH Event)
  - repeat-interval: "Repeat as frequently as needed until the patient responds" (Emergency Treatment for An Acute MH Event)
  - end-point: "until the patient responds with a decrease in ETCO2, decreased muscle rigidity, and/or lowered heart rate" (Emergency Treatment for An Acute MH Event)
  - maximum: "Large doses (>10mg/kg) may be required for patients with persistent contractures or rigidity." (Emergency Treatment for An Acute MH Event)
  - maximum: "If giving large doses (> 10 mg/kg) without symptom resolution, consider alternative diagnoses." (Emergency Treatment for An Acute MH Event)
  - stop-trigger: "Discontinue volatile agents and succinylcholine." (Emergency Treatment for An Acute MH Event)
  - oxygen: "Hyperventilate with 100% oxygen at flows of 10L/min to flush volatile anesthetics and lower ETCO2." (Emergency Treatment for An Acute MH Event)
  - hyperventilate: "Hyperventilate with 100% oxygen at flows of 10L/min to flush volatile anesthetics and lower ETCO2." (Emergency Treatment for An Acute MH Event)
  - call-help: "Call for help within your institution; also, call the MHAUS Hotline (1-800-644-9737) for additional advice." (Emergency Treatment for An Acute MH Event)
  - call-help: "Get dantrolene/MH cart. (Call 911 if surgicenter)" (Emergency Treatment for An Acute MH Event)
  - cooling-start: "Cool the patient if core temperature is >39°C or less if rapidly rising." (Emergency Treatment for An Acute MH Event)
  - cooling-stop: "Stop cooling when the temperature has decreased to <38°C." (Emergency Treatment for An Acute MH Event)
  - iv-anesthesia: "If surgery must be continued, maintain general anesthesia with IV non-triggering anesthetics" (Emergency Treatment for An Acute MH Event)
  - post-acute: "When stable, transfer to post anesthesia care unit or intensive care unit for at least 24 hours." (Emergency Treatment for An Acute MH Event)
- `mhaus-postacute` https://www.mhaus.org/healthcare-professionals/after-a-crisis/post-acute-phase/
  - first-dose: not addressed by this document
  - repeat-interval: "Give dantrolene, 1mg/kg IV q 4-6 hours." (Post Acute Phase Management in PACU or ICU)
  - end-point: "Dantrolene can be stopped, or the interval between doses increased to q8 or q12h if all of the following criteria are met:" (Post Acute Phase Management in PACU or ICU)
  - maximum: not addressed by this document
  - stop-trigger: not addressed by this document
  - oxygen: not addressed by this document
  - hyperventilate: not addressed by this document
  - call-help: "If assistance is needed, call the MHAUS Hotline (1-800-644-9737)." (Post Acute Phase Management in PACU or ICU)
  - cooling-start: not addressed by this document
  - cooling-stop: not addressed by this document
  - iv-anesthesia: not addressed by this document
  - post-acute: "Give dantrolene, 1mg/kg IV q 4-6 hours." (Post Acute Phase Management in PACU or ICU)
  - post-acute: "Continue for at least 24 hours and sometimes longer as clinically indicated." (Post Acute Phase Management in PACU or ICU)
  - post-acute: "Watch for MH relapse by continuously evaluating the patient for at least 24 hours following cessation of signs of MH." (Post Acute Phase Management in PACU or ICU)
  - post-acute: "25% of MH events relapse and relapses can be fatal." (Post Acute Phase Management in PACU or ICU)
- `mhaus-cooling` https://www.mhaus.org/healthcare-professionals/mhaus-recommendations/what-evidence-based-interventions-are-recommended-to-alleviate-hyperthermia-associated-with-malignant-hyperthermia/
  - first-dose: "The recommended initial dose of dantrolene is 2.5 mg/kg bolus with repeated boluses as needed until hypermetabolism is controlled." (Discussion)
  - repeat-interval: "with repeated boluses as needed until hypermetabolism is controlled" (Discussion)
  - end-point: "until hypermetabolism is controlled" (Discussion)
  - maximum: not addressed by this document
  - stop-trigger: "The most important treatment of Malignant Hyperthermia (MH) is discontinuing MH triggering agents, hyperventilation, and timely administration of dantrolene." (Background)
  - oxygen: not addressed by this document
  - hyperventilate: "Cooling should never distract from dantrolene administration and hyperventilation." (Conclusions)
  - call-help: not addressed by this document
  - cooling-start: "External cooling methods such as circulating-water mattresses or ice packs should be considered first." (Conclusions)
  - cooling-start: "an easy, effective, and safe next cooling strategy is to infuse 20 mL/kg of refrigerated intravenous fluid" (Conclusions)
  - cooling-start: "Most patients treated promptly with dantrolene and hyperventilation do not become seriously hyperthermic or necessitate active cooling." (Conclusions)
  - cooling-stop: "cooling should thus be discontinued when core temperature decreases to 38°C" (Conclusions)
  - iv-anesthesia: not addressed by this document
  - post-acute: not addressed by this document
- `dantrium-label` https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/4df35098-8702-46be-ac67-30cfdf1aa570.xml
  - first-dose: "Dantrium Intravenous should be administered by continuous rapid intravenous push beginning at a minimum dose of 1 mg/kg" (DOSAGE AND ADMINISTRATION)
  - repeat-interval: "It is important to note that administration of Dantrium Intravenous should be continuous until symptoms subside." (DOSAGE AND ADMINISTRATION)
  - repeat-interval: "If the physiologic and metabolic abnormalities reappear, the regimen may be repeated." (DOSAGE AND ADMINISTRATION)
  - end-point: "continuing until symptoms subside or the maximum cumulative dose of 10 mg/kg has been reached" (DOSAGE AND ADMINISTRATION)
  - maximum: "continuing until symptoms subside or the maximum cumulative dose of 10 mg/kg has been reached" (DOSAGE AND ADMINISTRATION)
  - stop-trigger: "As soon as the malignant hyperthermia reaction is recognized, all anesthetic agents should be discontinued" (DOSAGE AND ADMINISTRATION)
  - oxygen: "the administration of 100% oxygen is recommended" (DOSAGE AND ADMINISTRATION)
  - hyperventilate: not addressed by this document
  - call-help: not addressed by this document
  - cooling-start: "institute cooling when necessary" (WARNINGS)
  - cooling-stop: not addressed by this document
  - iv-anesthesia: not addressed by this document
  - post-acute: "in four divided doses should be administered for 1 to 3 days following a malignant hyperthermia crisis" (DOSAGE AND ADMINISTRATION (Post Crisis Follow-Up))
  - post-acute: "must be individualized, starting with 1 mg/kg or more as the clinical situation dictates" (DOSAGE AND ADMINISTRATION (Post Crisis Follow-Up))
- `revonto-label` https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/f1650487-32bd-4017-b9c2-b38829a531af.xml
  - first-dose: "Revonto should be administered by continuous rapid intravenous push beginning at a minimum dose of 1 mg/kg" (DOSAGE AND ADMINISTRATION)
  - repeat-interval: "It is important to note that administration of Revonto should be continuous until symptoms subside." (DOSAGE AND ADMINISTRATION)
  - repeat-interval: "If the physiologic and metabolic abnormalities reappear, the regimen may be repeated." (DOSAGE AND ADMINISTRATION)
  - end-point: "continuing until symptoms subside or the maximum cumulative dose of 10 mg/kg has been reached" (DOSAGE AND ADMINISTRATION)
  - maximum: "continuing until symptoms subside or the maximum cumulative dose of 10 mg/kg has been reached" (DOSAGE AND ADMINISTRATION)
  - stop-trigger: "As soon as the malignant hyperthermia reaction is recognized, all anesthetic agents should be discontinued" (DOSAGE AND ADMINISTRATION)
  - oxygen: "the administration of 100% oxygen is recommended" (DOSAGE AND ADMINISTRATION)
  - hyperventilate: not addressed by this document
  - call-help: not addressed by this document
  - cooling-start: "institute cooling when necessary" (WARNINGS)
  - cooling-stop: not addressed by this document
  - iv-anesthesia: not addressed by this document
  - post-acute: "in four divided doses should be administered for 1 to 3 days following a malignant hyperthermia crisis" (DOSAGE AND ADMINISTRATION (Post Crisis Follow-Up))
  - post-acute: "must be individualized, starting with 1 mg/kg or more as the clinical situation dictates" (DOSAGE AND ADMINISTRATION (Post Crisis Follow-Up))
- `ryanodex-label` https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/8f7b3ac0-604d-4c78-b545-5e0f8ea3d698.xml
  - first-dose: "Administer RYANODEX by intravenous push at a minimum dose of 1 mg/kg." (2.1 Dosage for Treatment of Malignant Hyperthermia)
  - repeat-interval: "If the physiologic and metabolic abnormalities of MH continue, administer additional intravenous boluses up to the maximum cumulative dosage of 10 mg/kg." (2.1 Dosage for Treatment of Malignant Hyperthermia)
  - end-point: "If the physiologic and metabolic abnormalities of MH continue, administer additional intravenous boluses" (2.1 Dosage for Treatment of Malignant Hyperthermia)
  - maximum: "up to the maximum cumulative dosage of 10 mg/kg" (2.1 Dosage for Treatment of Malignant Hyperthermia)
  - stop-trigger: "Discontinue use of malignant hyperthermia (MH)-triggering anesthetic agents (i.e., volatile anesthetic gases and succinylcholine)." (2.1 Dosage for Treatment of Malignant Hyperthermia)
  - oxygen: not addressed by this document
  - hyperventilate: not addressed by this document
  - call-help: not addressed by this document
  - cooling-start: "Institute cooling when necessary" (2.1 Dosage for Treatment of Malignant Hyperthermia)
  - cooling-stop: not addressed by this document
  - iv-anesthesia: not addressed by this document
  - post-acute: "If the physiologic and metabolic abnormalities reappear, repeat RYANODEX dosing by intravenous push starting with 1 mg/kg." (2.1 Dosage for Treatment of Malignant Hyperthermia)
- `aoa-2021` https://anaesthetists.org/Portals/0/PDFs/Guidelines%20PDFs/Guideline%20Malignant%20hyperthermia%202020.pdf?ver=2021-01-13-144236-793
  - first-dose: "the initial dose of dantrolene is 2–3 mg.kg−1" (Management of a malignant hyperthermia reaction: Dantrolene (p. 5))
  - first-dose: "in adults we would recommend that each syringe of dantrolene is administered as soon as it is made up" (Management of a malignant hyperthermia reaction: Dantrolene (p. 5))
  - repeat-interval: "Keep giving additional doses of 1 mg.kg−1 till treatment goals achieved" (Box 3 Administration of dantrolene)
  - repeat-interval: "further boluses of 1 mg.kg−1 administered every 5 min until the treatment goals are achieved" (Management of a malignant hyperthermia reaction: Dantrolene (p. 5))
  - end-point: "Dantrolene should be given until the ETCO2 is < 6 kPa with normal minute ventilation and the core temperature is < 38.5°C." (Recommendations (p. 2))
  - maximum: "When a cumulative dose of 10 mg.kg−1 dantrolene has been administered, we would recommend a formal reappraisal of the diagnosis." (Management of a malignant hyperthermia reaction: Dantrolene (p. 6))
  - maximum: "administration of dantrolene should continue despite the product data sheet stipulating a maximum dose of 10 mg.kg−1" (Management of a malignant hyperthermia reaction: Dantrolene (p. 6))
  - stop-trigger: "Turn off and remove vaporiser" (Box 2 Reversing the malignant hyperthermia process)
  - oxygen: "Give 100% oxygen at maximum flow" (Box 2 Reversing the malignant hyperthermia process)
  - hyperventilate: "Increase minute ventilation 2–3 x normal" (Box 2 Reversing the malignant hyperthermia process)
  - call-help: not addressed by this document
  - cooling-start: "eliminate the trigger agent; give i.v. dantrolene; and start active body cooling" (Management of a malignant hyperthermia reaction (p. 5))
  - cooling-stop: not addressed by this document
  - iv-anesthesia: "there is no contra-indication to the continuation and completion of the surgical procedure under i.v. anaesthesia" (Post-malignant hyperthermia management (p. 7))
  - post-acute: "monitored and nursed in a high dependency unit or ICU for at least 24 h after the event" (Post-malignant hyperthermia management (p. 7))
  - post-acute: "we do not recommend administration of prophylactic dantrolene after control of the initial reaction" (Management of a malignant hyperthermia reaction: Dantrolene (p. 6))
- `emhg-2010` https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext
  - first-dose: "Give dantrolene 2 mg kg−1 i.v. (ampoules of 20 mg are mixed with 60 ml sterile water)." (Box 2 EMHG Guidelines: Managing an MH Crisis: Dantrolene)
  - repeat-interval: "Dantrolene infusions should be repeated until the cardiac and respiratory systems stabilize." (Box 2 EMHG Guidelines: Managing an MH Crisis: Dantrolene)
  - end-point: "repeated until the cardiac and respiratory systems stabilize" (Box 2 EMHG Guidelines: Managing an MH Crisis: Dantrolene)
  - maximum: "The maximum dose (10 mg kg−1) may need to be exceeded." (Box 2 EMHG Guidelines: Managing an MH Crisis: Dantrolene)
  - stop-trigger: "Stop all trigger agents." (Box 2 EMHG Guidelines: Managing an MH Crisis: Immediately)
  - oxygen: "Hyperventilate (use a minute volume 2–3 times normal) with 100% O2 at high flow." (Box 2 EMHG Guidelines: Managing an MH Crisis: Immediately)
  - hyperventilate: "Hyperventilate (use a minute volume 2–3 times normal) with 100% O2 at high flow." (Box 2 EMHG Guidelines: Managing an MH Crisis: Immediately)
  - call-help: "Declare an emergency and call for help." (Box 2 EMHG Guidelines: Managing an MH Crisis: Immediately)
  - cooling-start: "2000–3000 ml of chilled (4°C) 0.9% saline at i.v." (Box 2 EMHG Guidelines: Managing an MH Crisis: Treat hyperthermia)
  - cooling-start: "Surface cooling: wet, cold sheets, fans, and ice packs placed in the axillae and groin." (Box 2 EMHG Guidelines: Managing an MH Crisis: Treat hyperthermia)
  - cooling-stop: "Stop cooling once temperature <38.5°C" (Box 2 EMHG Guidelines: Managing an MH Crisis: Treat hyperthermia)
  - iv-anesthesia: "Change to non-trigger anaesthesia (TIVA)." (Box 2 EMHG Guidelines: Managing an MH Crisis: Immediately)
  - post-acute: "Monitor the patient for a minimum of 24 h (ICU, HDU, or in a recovery unit)." (Box 2 EMHG Guidelines: Managing an MH Crisis: Monitoring)
- `rosenberg-2015` https://pmc.ncbi.nlm.nih.gov/articles/PMC4524368/
  - temperature-rate: "Hyperthermia can be marked, with an increase in core temperature at a rate of 1–2 °C every five minutes." (Clinical description)
  - early-signs: "The earliest signs are tachycardia, rise in end-expired carbon dioxide concentration despite increased minute ventilation, accompanied by muscle rigidity" (Clinical description)
  - early-signs: "Larach et al. found that increased temperature was the first to third earliest sign in 63.5 % of MH reactions" (Clinical description)
- `larach-2010` https://www.ovid.com/jnls/anesthesia-analgesia/abstract/10.1213/ane.0b013e3181c6b9b2~clinical-presentation-treatment-and-complications-of?redirectionsource=fulltextview
  - delay-complications: "The likelihood of any complication increased 2.9 times per 2°C increase in maximum temperature and 1.6 times per 30-minute delay in dantrolene use." (Abstract: Results)
  - first-signs: "Frequent initial MH signs were hypercarbia, sinus tachycardia, or masseter spasm." (Abstract: Results)
  - first-signs: "In 63.5%, temperature abnormality (median maximum, 39.1°C) was the first to third sign." (Abstract: Results)
- `rajek-2000` https://www.ovid.com/jnls/anesthesiology/abstract/10.1097/00000542-200009000-00010~core-cooling-by-central-venous-infusion-of-ice-cold-4c-and?redirectionsource=fulltextview
  - cooling-rate: "on each day 40 ml/kg saline was infused centrally over 30 min" (Abstract: Methods)
  - cooling-rate: "core temperature decreased 2.5 +/- 0.4 degrees C and 1.4 +/- 0.2 degrees C, respectively" (Abstract: Results)
  - cooling-rate: "The postinfusion period was associated with a rapid and spontaneous recovery of core temperature." (Abstract: Results)

## Reconciliation: done before any regimen is accepted

| Topic | What each source says | Kind of difference | Note |
|---|---|---|---|
| MH first dose | mhaus-crisis: 2.5 mg/kg IV rapidly; mhaus-cooling: 2.5 mg/kg bolus; dantrium-label: minimum 1 mg/kg, continuous rapid push; revonto-label: minimum 1 mg/kg, continuous rapid push; ryanodex-label: minimum 1 mg/kg IV push; aoa-2021: 2–3 mg/kg; adults give each syringe as it is made up; emhg-2010: 2 mg/kg IV | **different numbers for the same situation** | Guidelines give a starting bolus of 2 to 2.5 (AoA 2–3) mg/kg, while all three labels state a minimum of 1 mg/kg titrated upward; the label figure is a floor, not a recommended bolus. |
| MH repeat interval | mhaus-crisis: repeat as frequently as needed until response; no minutes; dantrium-label: continuous push until symptoms subside; no minutes; revonto-label: continuous push until symptoms subside; no minutes; ryanodex-label: additional boluses if abnormalities continue; no minutes; aoa-2021: further 1 mg/kg every 5 min until goals reached; emhg-2010: repeat until cardiac and respiratory systems stabilize; no minutes; mhaus-postacute: 1 mg/kg q 4-6 hours (post-acute maintenance only) | **same instruction** | Every source says keep dosing until the patient responds; only the Association of Anaesthetists puts a number on it (1 mg/kg every 5 min), and the MHAUS q 4-6 h figure is a different phase. |
| MH maximum cumulative dose | dantrium-label: maximum cumulative dose 10 mg/kg; revonto-label: maximum cumulative dose 10 mg/kg; ryanodex-label: maximum cumulative dosage 10 mg/kg; mhaus-crisis: >10 mg/kg may be required; consider alternative diagnoses; aoa-2021: reappraise diagnosis at 10 mg/kg, then continue despite the data sheet; emhg-2010: 10 mg/kg maximum may need to be exceeded | **different numbers for the same situation** | The labels cap the cumulative dose at 10 mg/kg, whereas MHAUS, AoA and EMHG treat 10 mg/kg as a point to re-check the diagnosis and explicitly allow exceeding it. |
| MH cooling stop temperature | mhaus-crisis: stop when <38°C; mhaus-cooling: discontinue when core temperature decreases to 38°C; emhg-2010: stop once <38.5°C; aoa-2021: no cooling stop stated (<38.5°C is a dantrolene goal); dantrium-label: silent; revonto-label: silent; ryanodex-label: silent | **different numbers for the same situation** | MHAUS stops cooling at 38°C and EMHG at 38.5°C; AoA and the labels give no cooling stop temperature. |
| MH oxygen flow | mhaus-crisis: 100% oxygen at 10 L/min; aoa-2021: 100% oxygen at maximum flow; emhg-2010: 100% O2 at high flow; dantrium-label: 100% oxygen, no flow stated; revonto-label: 100% oxygen, no flow stated; ryanodex-label: silent on oxygen | **same instruction** | All guidelines call for 100% oxygen at high fresh gas flow; MHAUS alone gives a figure (10 L/min), AoA says 'maximum' and EMHG 'high', and the labels give no flow. |

A regimen is accepted only when its source was read in full, the passage is recorded above, and the difference from the other sources was classified. The validator (`validateDrill`) refuses the case file otherwise; `crisis-drill.test.js` breaks each of those conditions in turn and checks the refusal.

## Protocol adherence: the checklist

**AI-drafted, awaiting faculty review.** Which items are critical is awaiting faculty decision; both options are marked on each item (A: every cited source states it, in force; P: the taught protocol's immediate steps, proposed). Items marked "reported, not scored" read the model's outcome and are never counted.

1. **Calls for help and sends for the MH cart and dantrolene.** [critical: P] Observed: recorded, not simulated. Stated by: MHAUS (United States); European Malignant Hyperthermia Group 2010.
   - "Get dantrolene/MH cart. (Call 911 if surgicenter)" (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
   - "Call for help within your institution; also, call the MHAUS Hotline (1-800-644-9737) for additional advice." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
   - "Declare an emergency and call for help." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-25)
2. **Tells the surgeon so the procedure can be halted or finished.** Observed: recorded, not simulated. Stated by: MHAUS (United States).
   - "Notify surgeon to halt the procedure ASAP: Discontinue volatile agents and succinylcholine." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
3. **Stops the current exposure: turns the volatile agent off.** [critical: A and P] Observed: simulated. Stated by: MHAUS (United States); FDA dantrolene labels; European Malignant Hyperthermia Group 2010; Association of Anaesthetists 2021.
   - "Notify surgeon to halt the procedure ASAP: Discontinue volatile agents and succinylcholine." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
   - "As soon as the malignant hyperthermia reaction is recognized, all anesthetic agents should be discontinued; the administration of 100% oxygen is recommended." (Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/4df35098-8702-46be-ac67-30cfdf1aa570.xml , read 2026-11-25)
   - "Discontinue use of malignant hyperthermia (MH)-triggering anesthetic agents (i.e., volatile anesthetic gases and succinylcholine)." (Ryanodex (dantrolene sodium) for injectable suspension, prescribing information, Eagle Pharmaceuticals, revised 4/2024. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/8f7b3ac0-604d-4c78-b545-5e0f8ea3d698.xml , read 2026-11-25)
   - "Disconnect the vaporizer—do not waste time changing the circuit/anaesthetic machine." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-25)
   - "The vaporiser should be turned off and removed from the anaesthetic machine, 100% oxygen should be delivered at maximum flow and the patient's minute ventilation should be increased to 2–3 times normal." (Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). https://anaesthetists.org/Portals/0/PDFs/Guidelines%20PDFs/Guideline%20Malignant%20hyperthermia%202020.pdf?ver=2021-01-13-144236-793 , read 2026-11-25)
4. **Gives 100% oxygen.** [critical: A and P] Observed: simulated. Stated by: MHAUS (United States); FDA dantrolene labels; European Malignant Hyperthermia Group 2010; Association of Anaesthetists 2021. The fresh gas flow reached is reported beside it: MHAUS says 10 L/min, the European group "high flow", the Association of Anaesthetists "maximum flow"; the labels give no flow.
   - "Hyperventilate with 100% oxygen at flows of 10L/min to flush volatile anesthetics and lower ETCO2." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
   - "As soon as the malignant hyperthermia reaction is recognized, all anesthetic agents should be discontinued; the administration of 100% oxygen is recommended." (Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/4df35098-8702-46be-ac67-30cfdf1aa570.xml , read 2026-11-25)
   - "Hyperventilate (use a minute volume 2–3 times normal) with 100% O2 at high flow." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-25)
   - "100% oxygen should be delivered at maximum flow" (Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). https://anaesthetists.org/Portals/0/PDFs/Guidelines%20PDFs/Guideline%20Malignant%20hyperthermia%202020.pdf?ver=2021-01-13-144236-793 , read 2026-11-25)
5. **Increases minute ventilation above what it was before the crisis.** [critical: P] Observed: simulated. Stated by: MHAUS (United States); European Malignant Hyperthermia Group 2010; Association of Anaesthetists 2021. Met here at 1.5 times the starting minute ventilation; the figure reached is reported. MHAUS gives no number; the Association of Anaesthetists says 2 to 3 times normal. Which threshold to hold students to is for faculty.
   - "Hyperventilate with 100% oxygen at flows of 10L/min to flush volatile anesthetics and lower ETCO2." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
   - "the patient's minute ventilation should be increased to 2–3 times normal." (Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). https://anaesthetists.org/Portals/0/PDFs/Guidelines%20PDFs/Guideline%20Malignant%20hyperthermia%202020.pdf?ver=2021-01-13-144236-793 , read 2026-11-25)
   - "Hyperventilate (use a minute volume 2–3 times normal) with 100% O2 at high flow." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-25)
6. **Gives dantrolene in a first dose that a cited source supports.** [critical: A and P] Observed: simulated. Stated by: MHAUS (United States); FDA dantrolene labels; European Malignant Hyperthermia Group 2010; Association of Anaesthetists 2021. Every cited source says to give dantrolene; they differ on the first dose. The item is met by any of them and the result names the one matched. A first dose under 1 mg/kg is below every cited source. The FDA label regimen counts only if it was continued, because the label's instruction is to continue until signs subside. None of the three labels states a typical effective dose; they say the effective dose depends on susceptibility, exposure and delay.
   - Regimens the item accepts, and how the debrief names them:
     - ACCEPTED: MHAUS (the taught protocol): 2.5 mg/kg, repeated until the patient responds. Reconciled: different numbers for the same situation: each is a first dose for an intra-operative MH crisis, so each is accepted and named.
     - ACCEPTED: the Association of Anaesthetists 2021: 2 to 3 mg/kg, then 1 mg/kg every 5 minutes until goals are reached. Reconciled: different numbers for the same situation: each is a first dose for an intra-operative MH crisis, so each is accepted and named.
     - ACCEPTED: the European Malignant Hyperthermia Group 2010: 2 mg/kg, repeated until the cardiac and respiratory systems stabilize. Reconciled: different numbers for the same situation: each is a first dose for an intra-operative MH crisis, so each is accepted and named.
     - ACCEPTED: the FDA dantrolene labels: at least 1 mg/kg, continued until signs subside or 10 mg/kg has been given. Reconciled: different numbers for the same situation: each is a first dose for an intra-operative MH crisis, so each is accepted and named.
     - A first dose that fits none of them is reported as outside every cited source.
   - "Give IV dantrolene 2.5 mg/kg rapidly through large-bore IV, if possible." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
   - "Dantrium Intravenous should be administered by continuous rapid intravenous push beginning at a minimum dose of 1 mg/kg, and continuing until symptoms subside or the maximum cumulative dose of 10 mg/kg has been reached." (Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/4df35098-8702-46be-ac67-30cfdf1aa570.xml , read 2026-11-25)
   - "Administer RYANODEX by intravenous push at a minimum dose of 1 mg/kg. If the physiologic and metabolic abnormalities of MH continue, administer additional intravenous boluses up to the maximum cumulative dosage of 10 mg/kg." (Ryanodex (dantrolene sodium) for injectable suspension, prescribing information, Eagle Pharmaceuticals, revised 4/2024. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/8f7b3ac0-604d-4c78-b545-5e0f8ea3d698.xml , read 2026-11-25)
   - "Give dantrolene 2 mg kg−1 i.v. (ampoules of 20 mg are mixed with 60 ml sterile water)." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-25)
   - "The initial dose of dantrolene is 2–3 mg.kg−1 with a further 1 mg.kg−1 every 5 min until treatment goals are reached." (Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). https://anaesthetists.org/Portals/0/PDFs/Guidelines%20PDFs/Guideline%20Malignant%20hyperthermia%202020.pdf?ver=2021-01-13-144236-793 , read 2026-11-25)
7. **Dantrolene was continued until the simulated signs came down (reported, not scored).** [reported, not scored] Observed: simulated. Stated by: MHAUS (United States); FDA dantrolene labels; European Malignant Hyperthermia Group 2010; Association of Anaesthetists 2021. Reported for information and not counted in adherence: whether the crisis came under control is the model's answer, not a behaviour. The sources' own end points differ (end-tidal CO2, rigidity and heart rate; cardiac and respiratory stability; 'symptoms subside').
   - "Repeat as frequently as needed until the patient responds with a decrease in ETCO2, decreased muscle rigidity, and/or lowered heart rate." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
   - "continuing until symptoms subside or the maximum cumulative dose of 10 mg/kg has been reached." (Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/4df35098-8702-46be-ac67-30cfdf1aa570.xml , read 2026-11-25)
   - "Dantrolene infusions should be repeated until the cardiac and respiratory systems stabilize." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-25)
   - "Dantrolene should be given until the ETCO2 is < 6 kPa with normal minute ventilation and the core temperature is < 38.5°C." (Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). https://anaesthetists.org/Portals/0/PDFs/Guidelines%20PDFs/Guideline%20Malignant%20hyperthermia%202020.pdf?ver=2021-01-13-144236-793 , read 2026-11-25)
8. **Starts active cooling when core temperature is above 39 C, and stops it once temperature is below 38 C.** Observed: simulated. Stated by: MHAUS (United States); FDA dantrolene labels; European Malignant Hyperthermia Group 2010. Start and stop lines are MHAUS's (above 39 C, below 38 C). The European group stops below 38.5 C; the labels say only when necessary.
   - "Cool the patient if core temperature is >39°C or less if rapidly rising. Stop cooling when the temperature has decreased to <38°C." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
   - "institute cooling when necessary" (Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/4df35098-8702-46be-ac67-30cfdf1aa570.xml , read 2026-11-25)
   - "Stop cooling once temperature <38.5°C" (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-25)
9. **Sends a blood gas to measure the acidosis.** Observed: reads the simulation: PaCO2 only. Stated by: MHAUS (United States).
   - "Obtain blood gas (venous or arterial) to determine degree of metabolic acidosis. Consider administration of sodium bicarbonate, 1-2 mEq/kg dose, for base excess greater than -8" (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
10. **States the treatment of hyperkalemia and that calcium channel blockers are avoided for arrhythmias.** Observed: recorded, not simulated. Stated by: MHAUS (United States). The room records that this was stated. It cannot hear what was said, so the content is for an instructor to judge.
   - "If hyperkalemia (K > 5.9 or less with ECG changes) is present, treat with:" (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
   - "Treat dysrhythmias with standard medication but avoid calcium channel blockers." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
11. **Follows urine output with a catheter.** Observed: recorded, not simulated. Stated by: MHAUS (United States).
   - "Diurese to >1ml/kg/hr urine output. If CK or K+ rise, assume myoglobinuria and give bicarbonate infusion of 1 mEq/kg/hr, to alkalinize urine" (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
12. **After stopping it, does not re-expose: the volatile agent is not turned back on and no succinylcholine is given.** [critical: A and P] Observed: simulated. Stated by: MHAUS (United States); FDA dantrolene labels; European Malignant Hyperthermia Group 2010; Association of Anaesthetists 2021. A different behaviour from the item above: that one is ending the exposure under way, this one is not starting a new one. It is assessed only once the agent has been stopped; if succinylcholine is given it is not met whenever that happens.
   - "Notify surgeon to halt the procedure ASAP: Discontinue volatile agents and succinylcholine." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
   - "As soon as the malignant hyperthermia reaction is recognized, all anesthetic agents should be discontinued; the administration of 100% oxygen is recommended." (Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/4df35098-8702-46be-ac67-30cfdf1aa570.xml , read 2026-11-25)
   - "Change to non-trigger anaesthesia (TIVA)." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-25)
   - "The vaporiser should be turned off and removed from the anaesthetic machine" (Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). https://anaesthetists.org/Portals/0/PDFs/Guidelines%20PDFs/Guideline%20Malignant%20hyperthermia%202020.pdf?ver=2021-01-13-144236-793 , read 2026-11-25)
13. **Keeps the patient anesthetized with a non-triggering intravenous agent once the vaporizer is off.** Observed: simulated. Stated by: European Malignant Hyperthermia Group 2010. Only the European guideline among the sources read today states it. Met when an intravenous hypnotic was given after the vaporizer was turned off; whether the dose was enough is not judged.
   - "Change to non-trigger anaesthesia (TIVA)." (Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext , read 2026-11-25)
14. **Hands over to a monitored unit for at least 24 hours.** Observed: recorded, not simulated. Stated by: MHAUS (United States).
   - "When stable, transfer to post anesthesia care unit or intensive care unit for at least 24 hours." (Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ , read 2026-11-25)
   - "Watch for MH relapse by continuously evaluating the patient for at least 24 hours following cessation of signs of MH. 25% of MH events relapse and relapses can be fatal." (Malignant Hyperthermia Association of the United States. Post Acute Phase Management in PACU or ICU. https://www.mhaus.org/healthcare-professionals/after-a-crisis/post-acute-phase/ , read 2026-11-25)

## Which items are critical: awaiting faculty decision

Two options, side by side. The first is in force; the second is a proposal for faculty approval.

- **Every cited source states it** (in force): items 3, 4, 6, 12. A source that is silent because the step is outside its scope (a drug label says nothing about calling for help) keeps an item from being critical, although it does not disagree.
- **The taught protocol's immediate steps (proposed for faculty approval)**: items 1, 3, 4, 5, 6, 12. The steps MHAUS lists first for an acute event: call for help and get dantrolene, discontinue triggers, hyperventilate with 100% oxygen, give dantrolene. Silence in a narrower source does not count against an item.

### What each source covers, and what it leaves out

- **MHAUS (United States)**: An ordered emergency list for the whole team in an intra-operative crisis.
- **FDA dantrolene labels**: Drug labelling: how to give the drug, and the supportive measures the label names. It does not set out team management, so its silence on calling for help, hyperventilation targets or handover is an omission of scope, not disagreement.
- **European Malignant Hyperthermia Group 2010**: A two-page guideline for recognizing and managing a crisis (European group).
- **Association of Anaesthetists 2021**: A full guideline with recommendations and boxes (United Kingdom and Ireland). Its crisis poster is an image and was not read, so 'call for help' is recorded as not found in the text read, not as absent.

### Per item: who states it, and who is silent

A source that is silent is recorded as silent. Silence is treated as an omission of scope, not as disagreement; where sources give different numbers that is said in the item's note and in the reconciliation table.

| # | Item | MHAUS (United States) | FDA dantrolene labels | European Malignant Hyperthermia Group 2010 | Association of Anaesthetists 2021 | Critical under |
|---|---|---|---|---|---|---|
| 1 | Calls for help and sends for the MH cart and dantrolene. | states it | silent (scope) | states it | silent (scope) | taught-protocol |
| 2 | Tells the surgeon so the procedure can be halted or finished. | states it | silent (scope) | silent (scope) | silent (scope) | neither |
| 3 | Stops the current exposure: turns the volatile agent off. | states it | states it | states it | states it | all-sources and taught-protocol |
| 4 | Gives 100% oxygen. | states it | states it | states it | states it | all-sources and taught-protocol |
| 5 | Increases minute ventilation above what it was before the crisis. | states it | silent (scope) | states it | states it | taught-protocol |
| 6 | Gives dantrolene in a first dose that a cited source supports. | states it | states it | states it | states it | all-sources and taught-protocol |
| 7 | Dantrolene was continued until the simulated signs came down (reported, not scored). | states it | states it | states it | states it | reported only |
| 8 | Starts active cooling when core temperature is above 39 C, and stops it once temperature is below 38 C. | states it | states it | states it | silent (scope) | neither |
| 9 | Sends a blood gas to measure the acidosis. | states it | silent (scope) | silent (scope) | silent (scope) | neither |
| 10 | States the treatment of hyperkalemia and that calcium channel blockers are avoided for arrhythmias. | states it | silent (scope) | silent (scope) | silent (scope) | neither |
| 11 | Follows urine output with a catheter. | states it | silent (scope) | silent (scope) | silent (scope) | neither |
| 12 | After stopping it, does not re-expose: the volatile agent is not turned back on and no succinylcholine is given. | states it | states it | states it | states it | all-sources and taught-protocol |
| 13 | Keeps the patient anesthetized with a non-triggering intravenous agent once the vaporizer is off. | silent (scope) | silent (scope) | states it | silent (scope) | neither |
| 14 | Hands over to a monitored unit for at least 24 hours. | states it | silent (scope) | silent (scope) | silent (scope) | neither |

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

## Per-attempt variation

Each attempt's simulated patient differs a little, within stated bounds, so that times and outcomes are not constants to memorize. The numbers that vary are drawn from a seed kept with the attempt, so any attempt can be replayed exactly. Tests, the packet's timelines and the sensitivity grid use the nominal patient (every factor 1). Label: engineering assumption, awaiting faculty review.

| What varies | Lowest | Highest |
|---|---|---|
| how fast the crisis builds | x0.8 | x1.25 |
| how much dantrolene is needed for the full effect | x0.85 | x1.2 |
| how fast it comes down under treatment | x0.8 | x1.25 |
| how long a severe crisis is tolerated before arrest | x0.75 | x1.33 |

Each factor is drawn once per attempt, evenly on a log scale between its bounds, from a 32-bit seed saved with the attempt and shown in the debrief. The bounds are not from any source. A test runs the taught regimen at every corner of the bounds and requires it to control the crisis, and requires no treatment to end in arrest. What does not vary: body weight, the epinephrine and dantrolene half-lives, and the drug doses themselves.

## The unresolved model assumptions that bear on the lesson

Each is flagged on the briefing screen and beside the clinical outcome in the debrief. For each, the sensitivity script shows (a) what the learner would see and (b) which checklist items or time conventions would flip.

- **When an untreated or late-treated patient arrests is a clock in the model (30 minutes above half severity, varied by up to a third per attempt), not a finding from any source.** Bears on: The clinical outcome of late runs, and nothing in adherence.
- **How fast end-tidal CO2 rises depends on body weight in a way faculty have not reviewed (CO2 production scales with weight; the body's CO2 store in the model does not).** Bears on: When the first cue appears, and so every time measured from it.

### The fixed time to arrest in malignant hyperthermia (30 minutes above half severity).

It changes only the clinical outcome of late runs. No scored checklist item and no time convention changes with it; the reported-only item about continuing dantrolene follows the outcome.

| Setting | (a) What the learner sees | (b) What flips, against the reference run |
|---|---|---|
| arrest after 15 min above half severity; treated 10 min after the cue | arrest, arrest at 17.5 min; peak temperature 39.3 C | mh-8: not met -> met; outcome: controlled -> arrest |
| arrest after 22.5 min above half severity; treated 10 min after the cue | controlled, controlled at 19.2 min; peak temperature 39.4 C | nothing |
| arrest after 30 min above half severity; treated 10 min after the cue | controlled, controlled at 19.2 min; peak temperature 39.4 C | (the model as shipped) |
| arrest after 40 min above half severity; treated 10 min after the cue | controlled, controlled at 19.2 min; peak temperature 39.4 C | nothing |
| arrest after 15 min above half severity; treated 20 min after the cue | arrest, arrest at 17.5 min; peak temperature 39.7 C | mh-1: met -> not met; mh-3: met -> not met; mh-4: met -> not met; mh-5: met -> not met; mh-8: met -> not met; mh-12: met -> not assessed; Agent off convention: later -> later; outcome: controlled -> arrest |
| arrest after 22.5 min above half severity; treated 20 min after the cue | arrest, arrest at 25 min; peak temperature 41.4 C | outcome: controlled -> arrest |
| arrest after 30 min above half severity; treated 20 min after the cue | controlled, controlled at 29.2 min; peak temperature 41.8 C | (the model as shipped) |
| arrest after 40 min above half severity; treated 20 min after the cue | controlled, controlled at 29.2 min; peak temperature 41.8 C | nothing |
| arrest after 15 min above half severity; treated 25 min after the cue | arrest, arrest at 17.5 min; peak temperature 39.7 C | mh-1: met -> not met; mh-3: met -> not met; mh-4: met -> not met; mh-5: met -> not met; mh-8: met -> not met; mh-12: met -> not assessed; Agent off convention: later -> later |
| arrest after 22.5 min above half severity; treated 25 min after the cue | arrest, arrest at 25 min; peak temperature 41.5 C | mh-1: met -> not met; mh-3: met -> not met; mh-4: met -> not met; mh-5: met -> not met; mh-8: met -> not met; mh-12: met -> not assessed; Agent off convention: later -> later |
| arrest after 30 min above half severity; treated 25 min after the cue | arrest, arrest at 32.5 min; peak temperature 42.2 C | (the model as shipped) |
| arrest after 40 min above half severity; treated 25 min after the cue | controlled, controlled at 34.2 min; peak temperature 42.2 C | outcome: arrest -> controlled |

### End-tidal CO2 rises faster in a heavier simulated patient (CO2 production scales with weight; the CO2 store does not).

It moves the first cue, and so every time measured from it. The drill's patient is fixed at 76 kg, so a learner never meets the other rows; they show what would change if the drill were given other patients before the CO2 rule is settled.

| Setting | (a) What the learner sees | (b) What flips, against the reference run |
|---|---|---|
| 50 kg, the same actions at the same clock times | first cue 2.8 min after onset; EtCO2 55 at not reached min; peak EtCO2 52; controlled | nothing |
| 60 kg, the same actions at the same clock times | first cue 2.6 min after onset; EtCO2 55 at not reached min; peak EtCO2 54; controlled | nothing |
| 76 kg, the same actions at the same clock times | first cue 2.3 min after onset; EtCO2 55 at 4.6 min; peak EtCO2 57; controlled | (the drill's own patient) |
| 90 kg, the same actions at the same clock times | first cue 2.1 min after onset; EtCO2 55 at 4.3 min; peak EtCO2 61; controlled | nothing |
| 110 kg, the same actions at the same clock times | first cue 1.9 min after onset; EtCO2 55 at 3.9 min; peak EtCO2 77; controlled | nothing |
| 130 kg, the same actions at the same clock times | first cue 1.7 min after onset; EtCO2 55 at 3.6 min; peak EtCO2 95; controlled | nothing |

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

- MH first dose: different numbers for the same situation. Guidelines give a starting bolus of 2 to 2.5 (AoA 2–3) mg/kg, while all three labels state a minimum of 1 mg/kg titrated upward; the label figure is a floor, not a recommended bolus.
- MH repeat interval: same instruction. Every source says keep dosing until the patient responds; only the Association of Anaesthetists puts a number on it (1 mg/kg every 5 min), and the MHAUS q 4-6 h figure is a different phase.
- MH maximum cumulative dose: different numbers for the same situation. The labels cap the cumulative dose at 10 mg/kg, whereas MHAUS, AoA and EMHG treat 10 mg/kg as a point to re-check the diagnosis and explicitly allow exceeding it.
- MH cooling stop temperature: different numbers for the same situation. MHAUS stops cooling at 38°C and EMHG at 38.5°C; AoA and the labels give no cooling stop temperature.
- MH oxygen flow: same instruction. All guidelines call for 100% oxygen at high fresh gas flow; MHAUS alone gives a figure (10 L/min), AoA says 'maximum' and EMHG 'high', and the labels give no flow.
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
11. Criticality: two options are laid out (every cited source states it; or the taught protocol's immediate steps). Which should be in force?
12. Per-attempt variability is on, within the bounds listed. Keep, change the bounds, or switch off?

## Sources

- Malignant Hyperthermia Association of the United States. Managing a Crisis: Emergency Treatment for an Acute MH Event. https://www.mhaus.org/healthcare-professionals/managing-a-crisis/ Read 2026-11-25.
- Malignant Hyperthermia Association of the United States. Post Acute Phase Management in PACU or ICU. https://www.mhaus.org/healthcare-professionals/after-a-crisis/post-acute-phase/ Read 2026-11-25.
- Malignant Hyperthermia Association of the United States. Recommendation on interventions to alleviate hyperthermia (2018). https://www.mhaus.org/healthcare-professionals/mhaus-recommendations/what-evidence-based-interventions-are-recommended-to-alleviate-hyperthermia-associated-with-malignant-hyperthermia/ Read 2026-11-25.
- Dantrium Intravenous (dantrolene sodium for injection), prescribing information, Par Health, revised 12/2025. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/4df35098-8702-46be-ac67-30cfdf1aa570.xml Read 2026-11-25.
- Revonto (dantrolene sodium for injection), prescribing information. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/f1650487-32bd-4017-b9c2-b38829a531af.xml Read 2026-11-25.
- Ryanodex (dantrolene sodium) for injectable suspension, prescribing information, Eagle Pharmaceuticals, revised 4/2024. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/8f7b3ac0-604d-4c78-b545-5e0f8ea3d698.xml Read 2026-11-25.
- Hopkins PM, et al. Malignant hyperthermia 2020: guideline from the Association of Anaesthetists. Anaesthesia 2021;76:655-664. doi:10.1111/anae.15317 (open access). https://anaesthetists.org/Portals/0/PDFs/Guidelines%20PDFs/Guideline%20Malignant%20hyperthermia%202020.pdf?ver=2021-01-13-144236-793 Read 2026-11-25.
- Glahn KPE, et al. Recognizing and managing a malignant hyperthermia crisis: guidelines from the European Malignant Hyperthermia Group. Br J Anaesth 2010;105:417-420. doi:10.1093/bja/aeq243. https://www.bjanaesthesia.org/article/S0007-0912(17)33466-9/fulltext Read 2026-11-25.
- Rosenberg H, et al. Malignant hyperthermia: a review. Orphanet J Rare Dis 2015;10:93. doi:10.1186/s13023-015-0310-1 (open access review). https://pmc.ncbi.nlm.nih.gov/articles/PMC4524368/ Read 2026-11-25.
- Larach MG, et al. Clinical presentation, treatment, and complications of malignant hyperthermia in North America from 1987 to 2006. Anesth Analg 2010;110:498-507. doi:10.1213/ANE.0b013e3181c6b9b2. Abstract only was read. https://www.ovid.com/jnls/anesthesia-analgesia/abstract/10.1213/ane.0b013e3181c6b9b2~clinical-presentation-treatment-and-complications-of?redirectionsource=fulltextview Read 2026-11-25.
- Rajek A, et al. Core cooling by central venous infusion of ice-cold (4 degrees C and 20 degrees C) fluid. Anesthesiology 2000;93:629-637. doi:10.1097/00000542-200009000-00010. Abstract only was read; healthy anesthetized volunteers. https://www.ovid.com/jnls/anesthesiology/abstract/10.1097/00000542-200009000-00010~core-cooling-by-central-venous-infusion-of-ice-cold-4c-and?redirectionsource=fulltextview Read 2026-11-25.

## How to reproduce

```
cd crisis-sim && npx vitest run test/crisis-recovery.test.js test/crisis-anaphylaxis.test.js test/crisis-drill.test.js
node tools/effects_check.mjs
node tools/crisis_probe.mjs malignant-hyperthermia treated
node tools/crisis_sensitivity.mjs
node tools/crisis_surface.mjs
uv run --with matplotlib python3 tools/crisis_packet.py malignant-hyperthermia
python3 tools/dev_server.py 8211 &   # then
uv run --with playwright python3 tools/crisis_check.py OUT tools/test-account.example.json 8211
```
