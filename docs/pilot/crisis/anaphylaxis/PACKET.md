# Faculty packet: Perioperative anaphylaxis drill

**Status: AI-drafted, awaiting faculty review. Scoring: awaiting faculty decision.** Case file version 2026-11-25.1. Generated on 2026-11-24 by `tools/crisis_packet.py` from runs on the simulator; no number on this page was typed by hand.

Nothing here has been reviewed by an instructor. The case text and the checklist were written by an AI from the open sources quoted below. The drill is not connected to the stage record, the practice exam or any grade.

## Learning objective

Recognize a life-threatening (grade 3) perioperative anaphylactic reaction in an anesthetized adult from the monitor and ventilator, and carry out the first treatment: call for help, stop the suspected trigger, give intravenous epinephrine in a dose suited to the severity and repeat or escalate it when the response is inadequate, give 100% oxygen and a rapid crystalloid bolus, and start an epinephrine infusion when boluses are not holding.

- Recognize sudden hypotension with tachycardia and rising airway pressure shortly after a drug as possible anaphylaxis.
- Give intravenous epinephrine in a grade-appropriate dose, reassess within two minutes, and repeat or escalate.
- Stop the suspected trigger and give a rapid crystalloid bolus.
- Start an epinephrine infusion after more than three boluses.
- Say what a monitor cannot show: skin signs, tryptase, the cause.

## Which protocol the drill teaches

**International consensus recommendations 2019 (Garvey and colleagues)** (awaiting faculty decision). It is the one source read that sets the epinephrine dose by the severity of the reaction, gives an interval for reassessment and a rule for starting an infusion, and its authors include United States, European and Australasian groups. No United States society guideline for perioperative anaphylaxis was among the sources read. This is the choice of an AI author, not a faculty decision.

On the briefing screen the learner reads: "This drill teaches the 2019 international consensus recommendations for perioperative anaphylaxis, which set the epinephrine dose by severity. The debrief names the source your first dose matches, or says that it matches none for this situation. The debrief reports two things separately: what happened to the simulated patient, and how your actions compare with the protocol. Any time figure it shows is a convention of this drill, not a clinical standard."

## The patient and the starting state

Imogen Vasquez-Thorne, 41, female, 68 kg, 165 cm. Laparoscopic hysterectomy. Well-controlled seasonal rhinitis, no regular medicines, no known drug allergies. One earlier anesthetic, uneventful; she does not know which antibiotic she was given then. A fictional patient written for this drill. Not taken from the mock OR day charts.

You are relieving a colleague 13 minutes after induction with propofol, fentanyl and rocuronium. She is intubated on volume control ventilation with sevoflurane in oxygen and air, with all monitors on; the cuff cycles every two and a half minutes. Cefazolin 2 g was started as a short intravenous infusion just before you arrived and is still running. The surgeon is placing ports.

At takeover the simulator reads: heart rate 72, mean pressure 69 mmHg, end-tidal CO2 39 mmHg, temperature 36.1 C, peak airway pressure 14 cmH2O. The state is reached by running the engine through an ordinary induction and maintenance before the learner arrives, so it is the same every time.

## Trigger, onset and cues

Onset 75 s after the learner takes over (drill convention, so that a stable baseline is seen first). The reaction is grade 3 on the scale Garvey 2019 uses. The learner is not told when it starts. A cue is the engine's own value crossing a line; nothing is painted on the monitor. Untreated, the cues arrive at:

| Cue | Minutes after onset |
|---|---|
| Peak airway pressure 4 cmH2O above where it started | 0:54 |
| Heart rate 12 a minute above where it started | 0:56 |
| Mean arterial pressure 20 mmHg below where it started (seen when the cuff next cycles, or at once if you read the vital signs) | 1:45 |
| Systolic pressure at or below 60 mmHg | 2:09 |
| Saturation at or below 94% | 2:09 |
| Systolic pressure under 50 mmHg | 2:49 |

Untreated, the simulated patient arrests 10:05 after onset. The monitor then shows no pulse, no pressure and no oximeter reading, and the drill ends: resuscitation is not modeled.

## Timelines: treated and untreated

Treated run: recognized within a minute of the first monitor cue, then help, cefazolin stopped, epinephrine 100 mcg IV, 100% oxygen and a liter of crystalloid. The pressure answers within two minutes, so no second bolus is given.

![Monitor values, treated and untreated](monitor-treated-vs-untreated.png)

![Engine state, treated and untreated](engine-treated-vs-untreated.png)

## Late, partial and wrong treatment: outcome and adherence, side by side

The debrief reports two things and never combines them. **Clinical outcome** is what happened to the simulated patient and depends on the physiology model. **Protocol adherence** is how the actions compare with the cited protocols. The table shows runs where they disagree.

![Variants](variants.png)

| Run | OUTCOME: result | Lowest MAP | Peak EtCO2 | Peak temp C | Peak SBP | Controlled, after onset | ADHERENCE: recognition after first cue | First dose after first cue | First dose matches | Items met (reported-only items not counted) | Critical met: all-sources rule ; taught-protocol proposal |
|---|---|---|---|---|---|---|---|---|---|---|---|
| untreated | arrest | 23 | 39 | 36.1 | 93 | not done | not done | not done | outside every source | 1 of 9 | 0 of 1 ; 0 of 5 |
| treated | controlled | 52 | 39 | 36.1 | 114 | 7:55 | 0:20 | 0:35 | garvey (taught) | 9 of 9 | 1 of 1 ; 5 of 5 |
| treated late | controlled | 27 | 39 | 36.5 | 162 | 12:08 | 5:10 | 5:25 | not accepted here | 6 of 9 | 0 of 1 ; 4 of 5 |
| rcuk 50 | controlled | 52 | 39 | 36.5 | 165 | 7:55 | 0:20 | 0:35 | garvey (taught) | 8 of 10 | 1 of 1 ; 5 of 5 |
| underdose | arrest | 28 | 39 | 36.1 | 93 | not done | 0:20 | 0:35 | outside every source | 4 of 9 | 0 of 1 ; 3 of 5 |
| one bolus | arrest | 25 | 39 | 36.1 | 96 | not done | 0:20 | 0:35 | garvey (taught) | 2 of 9 | 1 of 1 ; 1 of 5 |
| no epinephrine | arrest | 26 | 39 | 36.1 | 93 | not done | 0:20 | not done | outside every source | 5 of 9 | 0 of 1 ; 4 of 5 |
| im only | controlled | 42 | 39 | 36.5 | 138 | 7:55 | 0:20 | not done | not accepted here | 5 of 9 | 0 of 1 ; 3 of 5 |
| trigger left on | still active | 52 | 39 | 36.5 | 226 | not done | 0:20 | 0:35 | not accepted here | 2 of 10 | 0 of 1 ; 1 of 5 |
| trigger left on infusion | still active | 52 | 39 | 36.5 | 229 | not done | 0:20 | 0:35 | not accepted here | 4 of 10 | 0 of 1 ; 1 of 5 |
| overdose | controlled | 52 | 39 | 36.1 | 250 | 7:55 | 0:20 | 0:35 | outside every source | 3 of 9 | 0 of 1 ; 2 of 5 |

What each scripted run does, step by step (seconds after takeover): `tools/crisis_scripts.mjs`. The same runs are asserted in `crisis-sim/test/crisis-drill.test.js`.

## What the room offers

| Action | In the simulation |
|---|---|
| Say it aloud: this may be anaphylaxis | recorded, not simulated |
| Call for help | recorded, not simulated |
| Tell the surgeon to stop | recorded, not simulated |
| Stop the cefazolin infusion | simulated |
| 100% oxygen | simulated |
| Epinephrine IV: choose the dose, draw it up and give it (Drugs tab) | simulated |
| Rapid crystalloid bolus, 1 L | simulated |
| Epinephrine 500 mcg intramuscular (for when there is no IV access) | simulated |
| Start an epinephrine infusion, 0.1 mcg/kg/min | simulated |
| Stop the epinephrine infusion | simulated |
| Raise the legs | recorded, not simulated |
| State the second-line drugs if epinephrine and fluid are not enough | recorded, not simulated |
| Send blood for serum tryptase and note the time | recorded, not simulated |
| Hand over to intensive care and end the drill | recorded, not simulated |

The Drugs tab (every drug on the cart acts on the simulated patient; epinephrine there is intravenous) and the Machine tab work exactly as in any case in this room. "Read the vital signs" cycles the cuff at once.

## Source audit

Every source was re-opened for this audit. Read stamp 2026-11-25 is UTC; the machine clock was 2026-11-24 22:06 EST at the first fetch. No revision date is printed on the MHAUS pages or the Resuscitation Council UK sheet. A regimen is accepted only if its source was read in full and the passage it rests on is recorded; the validator refuses the file otherwise.

| Key | Title | Issuing body | Version or date | Formulation | Population | Route | Scenario it addresses | Read as | Read |
|---|---|---|---|---|---|---|---|---|---|
| `garvey-2019` | Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations | International Suspected Perioperative Allergic Reaction (ISPAR) group (Garvey LH, Dewachter P, Hepner DL, et al.); British Journal of Anaesthesia | Br J Anaesth, Volume 123, Issue 1, e50-e64, July 2019 | not a drug label | Adults (Table 4 is 'in adults'); paediatric section states there is no consensus on epinephrine dosage in children (Table 5 lists other guidelines' doses) | Both: IV boluses and infusion; IM if IV access is not present or lost, or while an infusion is prepared | Suspected perioperative allergic reaction or anaphylaxis in anaesthetised patients | **full text** | 2026-11-25 |
| `nap6-2018` | Anaesthesia, surgery, and life-threatening allergic reactions: management and outcomes in the 6th National Audit Project (NAP6) | Royal College of Anaesthetists, 6th National Audit Project (Harper NJN, Cook TM, Garcez T, et al.); British Journal of Anaesthesia | Br J Anaesth, Volume 121, Issue 1, P172-188, July 2018 (publisher's final text) | not a drug label | 266 reports of Grade 3–5 perioperative anaphylaxis from all UK NHS hospitals over 1 yr (2015–16); adults and children (paediatric and obstetric cases reported separately) | Both: 'this will usually be i.v.'; i.m. or intraosseous if i.v. access is not immediately available | Perioperative anaphylaxis in anaesthetised patients: audit of management and outcomes, with recommendations | **full text** | 2026-11-25 |
| `rcuk-2021` | Peri-operative anaphylaxis: For anaesthetists/intensivists (one-page algorithm) | Resuscitation Council UK (logos on the sheet are images and were not machine-readable; file name reads '2526 AAP RCUK periop anaphylaxis') | No date is printed in the sheet's text; PDF metadata: created 2023-05-29, modified 2023-10-26; hosted under /2024-01/ on resus.org.uk | not a drug label | Adult and child > 12 years; child < 12 years (per-kg doses); infusion instruction 'in both adults and children' | Both: IV bolus then IV infusion; IM only if no IV access | Perioperative anaphylaxis in anaesthetised patients, for anaesthetists and intensivists | **full text** | 2026-11-25 |
| `adrenalin-label` | ADRENALIN (epinephrine injection) 1 mg/mL, for intramuscular, subcutaneous, and intravenous use: prescribing information (DailyMed SPL, setid 3b7a4364-668d-4eb2-a20c-04adc35aabe4) | Par Health USA (label 'Manufactured for: Par Health USA'); published by NLM DailyMed | SPL version 24, effective time 20260701 (no 'Revised' line found in the SPL XML; label copyright line '© 2026 Par Health, Inc.') | Adrenalin (epinephrine injection, USP) solution 1 mg/mL: 1 mL single dose vial (1 mg) and 30 mL multiple dose vial (30 mg); no reconstitution; given undiluted IM/SC for anaphylaxis; for IV infusion 1 mg is diluted in 1,000 mL of 5 percent dextrose (or dextrose and sodium chloride) to 1 mcg per mL; no mannitol; excipients include sodium chloride, 0.457 mg/mL sodium metabisulfite, tartaric acid, edetate disodium, and 5.0 mg/mL chlorobutanol in the 30 mL vial only | Anaphylaxis: adults and children 30 kg (66 lbs) or more, and children less than 30 kg (per-kg dose); septic shock infusion: adult patients; geriatric caution stated | IM or subcutaneous (anterolateral thigh) for anaphylaxis; IV infusion only for hypotension associated with septic shock (no IV bolus dose for anaphylaxis is given) | Drug labelling for all indicated uses: anaphylaxis in general (insect stings, foods, drugs, etc.) and hypotension associated with septic shock; not specific to anaesthetised patients | **full text** | 2026-11-25 |
| `simons-1998` | Epinephrine absorption in children with a history of anaphylaxis | Simons FER, Roberts JR, Gu X, Simons KJ; Journal of Allergy and Clinical Immunology | J Allergy Clin Immunol, Volume 101, Issue 1, P33-37, January 1998 | not a drug label | 17 children aged 4 to 12 years, weighing 15 to 40 kg, with a history of anaphylaxis (studied when well, not during anaphylaxis) | IM (0.3 mg EpiPen auto-injector, 8 children) compared with subcutaneous (0.01 ml/kg, maximum 0.3 mg, 9 children) | Pharmacokinetic study of injected epinephrine in allergic children; not perioperative | **full text** | 2026-11-25 |

Sources read only as an abstract support no regimen and no checklist item; they appear only as comparisons in the assumption table.

### The passages relied on (each under 25 words, with its place in the document)

- `garvey-2019` https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext
  - grade-definitions: "Grades III and IV reactions are life-threatening, fulfil the criteria for anaphylaxis, and are more likely to be IgE-mediated." (Clinical presentation)
  - grade-definitions: "Life-threatening mono- or multi-organ involvement: life-threatening hypotension, tachycardia, or bradycardia with or without cardiac arrhythmia, severe bronchospasm" (Table 1, Grade III)
  - grade-definitions: "Cardiac or respiratory arrest" (Table 1, Grade IV)
  - iv-bolus-first-dose: "50 μg Bolus" (Table 4 (Suggested management of suspected perioperative allergy and anaphylaxis in adults), Grade III)
  - iv-bolus-first-dose: "OR 100 μg bolus if inadequate response to other vasopressors or bronchodilators" (Table 4 (Suggested management of suspected perioperative allergy and anaphylaxis in adults), Grade III)
  - iv-bolus-first-dose: "Administer i.v. epinephrine 50 μg if no other vasopressors/bronchodilators have been given" (Table 3 (Delphi process statements where consensus was reached), Grade III reaction, statement 1)
  - iv-bolus-escalation: "Administer epinephrine 200 μg at 2 min where unresponsive to initial epinephrine dose" (Table 3 (Delphi process statements where consensus was reached), Grade III reaction, statement 3)
  - iv-bolus-escalation: "Escalate epinephrine dose (doubling the bolus dose)" (Table 3 (Delphi process statements where consensus was reached), Refractory management)
  - bolus-interval: "Repeat every 2 min" (Table 4 (Suggested management of suspected perioperative allergy and anaphylaxis in adults), Grade III)
  - infusion-trigger: "Commence epinephrine infusion where more than three epinephrine boluses administered" (Table 3 (Delphi process statements where consensus was reached), Refractory management, statement 3)
  - infusion-trigger: "Where inadequate sustained response after 10 min" (Table 3 (Delphi process statements where consensus was reached), Refractory management)
  - infusion-rate: "Commence epinephrine infusion (0.05–0.1 μg kg−1min−1) peripherally" (Table 3 (Delphi process statements where consensus was reached), Refractory management, statement 2)
  - im-dose: "If i.v. access is not present or lost, administer i.m. epinephrine 300 μg" (Table 3 (Delphi process statements where consensus was reached), Grade II reaction, statement 3)
  - im-dose: "Consider bolus of i.m. epinephrine 500 μg while infusion being prepared" (Table 3 (Delphi process statements where consensus was reached), Refractory management, statement 4)
  - im-when: "If i.v. access is not present or lost, administer i.m. epinephrine 300 μg" (Table 3 (Delphi process statements where consensus was reached), Grade II reaction, statement 3)
  - fluid: "Administer crystalloid 1 L as rapid bolus and repeat if inadequate response" (Table 3 (Delphi process statements where consensus was reached), Grade III reaction, statement 4)
  - fluid: "Repeat as needed up to 30 ml kg−1" (Table 4 (Suggested management of suspected perioperative allergy and anaphylaxis in adults), Grade III)
  - stop-trigger: "remove potential triggers" (Management of suspected perioperative allergic reactions)
  - oxygen: "administer oxygen 100%" (Management of suspected perioperative allergic reactions)
  - call-help: "call for help" (Management of suspected perioperative allergic reactions)
  - overdose-harm: "This approach is required to avoid under- or overdosing epinephrine and fluid resuscitation." (Epinephrine dosing)
  - pk: not addressed by this document
- `nap6-2018` https://www.bjanaesthesia.org/article/S0007-0912(18)30321-0/fulltext
  - grade-definitions: "Severe perioperative anaphylaxis here refers to perioperative anaphylaxis requiring CPR or with profound hypotension (e.g. systolic arterial BP <50 mm Hg)." (Appendix 2 (NAP6 recommendations for anaesthetists))
  - iv-bolus-first-dose: "The AAGBI guidelines recommend an initial i.v. dose of 50 μg, repeated as necessary." (Discussion: Epinephrine and fluids)
  - iv-bolus-first-dose: "we found no important complications of repeated doses of 50 μg" (Discussion: Epinephrine and fluids)
  - iv-bolus-first-dose: "Epinephrine is the primary treatment of anaphylaxis and should be administered immediately once anaphylaxis is suspected." (Appendix 2 (NAP6 recommendations for anaesthetists), recommendation 15)
  - iv-bolus-escalation: "an initial i.v. dose of 100 μg followed, if necessary, by 100–200 μg every 1–2 min and a continuous infusion after three i.v. boluses" (Discussion: Epinephrine and fluids)
  - iv-bolus-escalation: "We were not able to determine whether larger doses are more effective" (Discussion: Epinephrine and fluids)
  - bolus-interval: "by 100–200 μg every 1–2 min" (Discussion: Epinephrine and fluids)
  - infusion-trigger: "a continuous infusion after three i.v. boluses" (Discussion: Epinephrine and fluids)
  - infusion-trigger: "The need for a vasopressor infusion should be anticipated after severe perioperative anaphylaxis." (Appendix 2 (NAP6 recommendations for anaesthetists), recommendation 44)
  - infusion-rate: not addressed by this document
  - im-dose: not addressed by this document
  - im-when: "If i.v. access is not immediately available, i.m. or intraosseous routes should be used promptly, until i.v. access is established." (Appendix 2 (NAP6 recommendations for anaesthetists), recommendation 17)
  - fluid: "A rapid i.v. crystalloid (not colloid) fluid challenge of 20 ml kg−1 should be given immediately." (Appendix 2 (NAP6 recommendations for anaesthetists), recommendation 18)
  - fluid: "This should be repeated several times if necessary." (Appendix 2 (NAP6 recommendations for anaesthetists), recommendation 18)
  - stop-trigger: "If an i.v. colloid is being administered at the time of the anaphylactic event, it should be discontinued, and the i.v. administration set replaced." (Appendix 2 (NAP6 recommendations for anaesthetists), recommendation 20)
  - stop-trigger: "When anaphylaxis occurs after recent insertion of a chlorhexidine-coated central venous catheter, this should be removed and, if appropriate, replaced with a plain one." (Appendix 2 (NAP6 recommendations for anaesthetists), recommendation 23)
  - oxygen: not addressed by this document
  - call-help: "trainees were willing to call for help and the theatre team contributed effectively to management in almost 90% of cases" (Discussion: Immediate management: all cases)
  - overdose-harm: "However, excessive dose or over-rapid i.v. administration can cause arrhythmias." (Discussion: Epinephrine and fluids)
  - overdose-harm: "We found no evidence that epinephrine caused arrhythmia and the dose in survivors and non-survivors of cardiac arrest did not differ." (Discussion: Epinephrine and fluids)
  - pk: not addressed by this document
- `rcuk-2021` https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf
  - grade-definitions: not addressed by this document
  - iv-bolus-first-dose: "Adult and child > 12 years: 50 micrograms IV" (Give initial IV bolus of adrenaline)
  - iv-bolus-first-dose: "(0.5 mL IV of 1 mg/10 mL [1:10,000])" (Give initial IV bolus of adrenaline)
  - iv-bolus-first-dose: "Child < 12 years: 1 microgram/kg, needs careful dilution, titrate to effect" (Give initial IV bolus of adrenaline)
  - iv-bolus-escalation: not addressed by this document
  - bolus-interval: not addressed by this document
  - infusion-trigger: "If poor response to adrenaline boluses, start IV infusion*" (Main algorithm)
  - infusion-rate: "0.5 mg (0.5 mL of 1 mg/mL [1:1000]) in 50 mL" (Peripheral low-dose IV adrenaline infusion (if no local protocol))
  - infusion-rate: "In both adults and children, start at 0.5–1.0 mL/kg/hour, and titrate according to clinical response" (Peripheral low-dose IV adrenaline infusion (if no local protocol))
  - im-dose: "If no IV access: 10 micrograms/kg IM, (max 500 micrograms IM) of 1 mg/mL (1:1,000), and secure IV/IO access" (Give initial IV bolus of adrenaline)
  - im-when: "If no IV access: 10 micrograms/kg IM," (Give initial IV bolus of adrenaline)
  - fluid: "Adult and child > 12 years: 500–1000 mL" (Give rapid IV fluid bolus)
  - fluid: "(e.g. up to 3-5 L in adults, 60-100 mL/kg in children)" (Give rapid IV fluid bolus)
  - fluid: "Avoid colloid" (Give rapid IV fluid bolus)
  - stop-trigger: "Stop/remove suspected triggers if possible" (Main algorithm)
  - oxygen: "Give 100% oxygen" (A B = Airway/Breathing)
  - call-help: "Call for HELP" (Main algorithm)
  - overdose-harm: not addressed by this document
  - pk: not addressed by this document
- `adrenalin-label` https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/3b7a4364-668d-4eb2-a20c-04adc35aabe4.xml
  - grade-definitions: not addressed by this document
  - iv-bolus-first-dose: not addressed by this document
  - iv-bolus-escalation: not addressed by this document
  - bolus-interval: "The injection may be repeated every 5 to 10 minutes as necessary." (2.2 Anaphylaxis)
  - infusion-trigger: not addressed by this document
  - infusion-rate: "the suggested dosing infusion rate of intravenously administered epinephrine is 0.05 to 2 mcg/kg/min" (2.3 Hypotension associated with Septic Shock)
  - im-dose: "0.3 to 0.5 mg (0.3 to 0.5 mL) of undiluted Adrenalin administered intramuscularly or subcutaneously in the anterolateral aspect of the thigh" (2.2 Anaphylaxis)
  - im-dose: "0.01 mg/kg (0.01 mL/kg) of undiluted Adrenalin administered intramuscularly or subcutaneously" (2.2 Anaphylaxis)
  - im-when: "Emergency treatment of allergic reactions (Type I), including anaphylaxis" (1.1 Anaphylaxis)
  - fluid: not addressed by this document
  - stop-trigger: not addressed by this document
  - oxygen: not addressed by this document
  - call-help: not addressed by this document
  - overdose-harm: "Overdosage of epinephrine may produce extremely elevated arterial pressure, which may result in cerebrovascular hemorrhage, particularly in elderly patients." (10 OVERDOSAGE)
  - overdose-harm: "Epinephrine overdosage can also cause transient bradycardia followed by tachycardia and these may be accompanied by potentially fatal cardiac arrhythmias." (10 OVERDOSAGE)
  - pk: "Following intravenous injection, epinephrine is rapidly cleared from the plasma with an effective half-life of < 5 minutes." (12.3 Pharmacokinetics)
  - pk: "The onset of blood pressure increase following an intravenous dose of epinephrine is < 5 minutes" (12.2 Pharmacodynamics)
- `simons-1998` https://www.jacionline.org/article/S0091-6749(98)70190-3/fulltext
  - im-time-to-peak: "The mean time at which maximum plasma epinephrine concentrations were reached was 8 ± 2 minutes" (RESULTS (intramuscular group))
  - im-time-to-peak: "Six of the eight children achieved their maximum plasma epinephrine concentration by 5 minutes." (RESULTS (intramuscular group))
  - im-time-to-peak: "The mean time at which maximum plasma epinephrine concentrations were reached was 34 ± 14 minutes (range, 5 to 120 minutes)." (RESULTS (subcutaneous group))
  - im-time-to-peak: "The terminal elimination epinephrine half-life was 43 ± 15 minutes" (RESULTS (intramuscular group))

## Reconciliation: done before any regimen is accepted

| Topic | What each source says | Kind of difference | Note |
|---|---|---|---|
| Anaphylaxis IV bolus first dose for a life-threatening reaction in an anaesthetised adult | garvey-2019: Grade III: 50 μg, or 100 μg if other vasopressors/bronchodilators have failed; rcuk-2021: 50 micrograms IV (adult and child > 12 years); nap6-2018: reports AAGBI 50 μg and ANZAAG 100 μg; no complications seen with repeated 50 μg; adrenalin-label: silent (no IV bolus dose for anaphylaxis) | **same instruction** | Garvey and RCUK agree on 50 micrograms IV as the first bolus; Garvey adds 100 micrograms when other vasopressors have already failed, and the US label has no IV bolus for anaphylaxis (scope omission). |
| Anaphylaxis bolus interval | garvey-2019: repeat every 2 min; rcuk-2021: silent; nap6-2018: cites ANZAAG every 1–2 min; AAGBI 'repeated as necessary'; adrenalin-label: every 5 to 10 minutes (IM/subcutaneous injections) | **one source silent (scope omission)** | Only Garvey states an IV bolus interval (2 min); RCUK gives none, NAP6 only relays other guidelines, and the label's 5 to 10 minutes applies to IM injections. |
| Anaphylaxis infusion start rule and rate | garvey-2019: after more than three boluses; 0.05–0.1 μg/kg/min peripherally; rcuk-2021: if poor response to boluses; 0.5 mg in 50 mL at 0.5–1.0 mL/kg/hour = about 0.083–0.167 mcg/kg/min; nap6-2018: cites ANZAAG infusion after three boluses; no rate; adrenalin-label: 0.05–2 mcg/kg/min, for septic shock only | **different numbers for the same situation** | Arithmetic: 0.5 mg in 50 mL = 500 mcg / 50 mL = 10 mcg/mL; 0.5 mL/kg/h x 10 = 5 mcg/kg/h / 60 = 0.083 mcg/kg/min; 1.0 mL/kg/h x 10 = 10 mcg/kg/h / 60 = 0.167 mcg/kg/min, so the RCUK start range overlaps but runs higher than Garvey's 0.05–0.1, and RCUK does not count boluses. |
| Anaphylaxis IM dose (perioperative with no IV access vs label's general/community dose) | rcuk-2021: no IV access: 10 micrograms/kg IM, max 500 micrograms; garvey-2019: Grade II, IV access absent or lost: 300 μg IM; 500 μg IM while infusion is prepared; nap6-2018: use i.m. or intraosseous route if no IV access; no dose; adrenalin-label: 0.3 to 0.5 mg IM/SC (30 kg or more); 0.01 mg/kg up to 0.3 mg (under 30 kg), every 5 to 10 minutes | **different situations (not a conflict)** | The label dose is first-line treatment for anaphylaxis in general, while the perioperative sources use IM only as a fallback without IV access; within the perioperative sources RCUK (10 micrograms/kg, max 500) and Garvey (300 μg) do differ. |
| Anaphylaxis fluid volume | garvey-2019: Grade III: 1 L rapid bolus, repeat up to 30 ml/kg (Grade II: 500 ml); rcuk-2021: 500–1000 mL, multiple boluses up to 3-5 L in adults; child 20 mL/kg; nap6-2018: 20 ml/kg crystalloid immediately, repeated several times; adrenalin-label: silent | **different numbers for the same situation** | All want a rapid crystalloid bolus repeated to response, but the first bolus (500–1000 mL vs 1 L vs 20 ml/kg) and the stated ceiling (30 ml/kg in Garvey vs 3-5 L in RCUK) differ. |

A regimen is accepted only when its source was read in full, the passage is recorded above, and the difference from the other sources was classified. The validator (`validateDrill`) refuses the case file otherwise; `crisis-drill.test.js` breaks each of those conditions in turn and checks the refusal.

## Protocol adherence: the checklist

**AI-drafted, awaiting faculty review.** Which items are critical is awaiting faculty decision; both options are marked on each item (A: every cited source states it, in force; P: the taught protocol's immediate steps, proposed). Items marked "reported, not scored" read the model's outcome and are never counted.

1. **Calls for help.** [critical: P] Observed: recorded, not simulated. Stated by: Resuscitation Council UK algorithm.
   - "Call for HELP" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-25)
2. **Stops the suspected trigger.** [critical: P] Observed: simulated. Stated by: International consensus 2019 (Garvey); Resuscitation Council UK algorithm. NAP6's own recommendations name specific triggers to remove (a colloid, a chlorhexidine-coated line); the label is drug labelling and is silent.
   - "Stop/remove suspected triggers if possible" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-25)
   - "remove potential triggers" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-25)
3. **Gives intravenous epinephrine in a first dose within the cited range for a life-threatening reaction.** [critical: A and P] Observed: simulated. Stated by: International consensus 2019 (Garvey); NAP6 recommendations 2018 (United Kingdom); Resuscitation Council UK algorithm; FDA epinephrine label (Adrenalin). Every cited source says epinephrine is the treatment. For an anesthetized adult with a working IV and a life-threatening reaction, the two sources that give a first intravenous dose give the same one, 50 mcg. Scored on the dose given, not on how fast the simulated pressure answered. The FDA label gives no intravenous bolus dose for anaphylaxis.
   - Regimens the item accepts, and how the debrief names them:
     - ACCEPTED: the 2019 international consensus (grade 3) (the taught protocol): 50 mcg IV when no other vasopressor has been given, 200 mcg at 2 minutes if unresponsive. Reconciled: same instruction as the United Kingdom algorithm.
     - ACCEPTED: the Resuscitation Council UK algorithm: 50 micrograms IV. Reconciled: same instruction as the consensus.
     - NOT ACCEPTED: the consensus dose after other vasopressors have failed: 100 mcg IV if the response to other vasopressors or bronchodilators was inadequate. Why not: it applies after another vasopressor or bronchodilator has failed, and none was given in this drill. A first dose of 100 mcg is also in the Australian and New Zealand guideline, which was not read itself (NAP6 quotes it): an unverified source, not accepted as a regimen until read in full.
     - NOT ACCEPTED: the intramuscular dose for a patient with no IV access: 10 micrograms/kg IM to at most 500 micrograms (consensus: 300 mcg) when there is no IV access. Why not: the perioperative sources give it for a patient with no IV access, and the FDA label's 0.3 to 0.5 mg is for anaphylaxis in general: a different situation from this patient, who has a working IV.
     - A first dose that fits none of them is reported as outside every cited source.
   - "Administer i.v. epinephrine 50 μg if no other vasopressors/bronchodilators have been given" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-25)
   - "Epinephrine is the primary treatment of anaphylaxis and should be administered immediately once anaphylaxis is suspected." (Harper NJN, et al. Anaesthesia, surgery, and life-threatening allergic reactions: management and outcomes in the 6th National Audit Project (NAP6). Br J Anaesth 2018;121:172-188. doi:10.1016/j.bja.2018.04.015. https://www.bjanaesthesia.org/article/S0007-0912(18)30321-0/fulltext , read 2026-11-25)
   - "Adult and child > 12 years: 50 micrograms IV" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-25)
   - "Emergency treatment of allergic reactions (Type I), including anaphylaxis" (Adrenalin (epinephrine injection) 1 mg/mL, prescribing information, Par Health, revised 2026. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/3b7a4364-668d-4eb2-a20c-04adc35aabe4.xml , read 2026-11-25)
4. **Epinephrine was repeated, escalated or infused until the simulated reaction settled (reported, not scored).** [reported, not scored] Observed: simulated. Stated by: International consensus 2019 (Garvey). Reported for information and not counted in adherence: whether the reaction came under control is the model's answer. The model's dose-response has no source behind its numbers, so no learner is scored against it.
   - "50 μg Bolus OR 100 μg bolus if inadequate response to other vasopressors or bronchodilators / Inadequate response at 2 min / Escalate to 200 μg / Repeat every 2 min" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-25)
5. **Gives a rapid crystalloid bolus of at least 500 mL.** [critical: P] Observed: simulated. Stated by: International consensus 2019 (Garvey); NAP6 recommendations 2018 (United Kingdom); Resuscitation Council UK algorithm. Met at 500 mL, the lowest figure any source gives for an adult; the volume given is reported. The consensus says 1 L for grade 3 and NAP6 says 20 mL/kg (1,360 mL for this patient).
   - "We recommend an initial crystalloid fluid bolus (rapid administration) of 0.5 L for Grade II and 1 L for Grade III reactions, and for this to be repeated where the clinical response is inadequate." (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-25)
   - "A rapid i.v. crystalloid (not colloid) fluid challenge of 20 ml kg−1 should be given immediately." (Harper NJN, et al. Anaesthesia, surgery, and life-threatening allergic reactions: management and outcomes in the 6th National Audit Project (NAP6). Br J Anaesth 2018;121:172-188. doi:10.1016/j.bja.2018.04.015. https://www.bjanaesthesia.org/article/S0007-0912(18)30321-0/fulltext , read 2026-11-25)
   - "Adult and child > 12 years: 500–1000 mL" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-25)
6. **Gives 100% oxygen.** [critical: P] Observed: simulated. Stated by: Resuscitation Council UK algorithm.
   - "Give 100% oxygen Ensure sustained ETCO2 trace." (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-25)
7. **Starts an epinephrine infusion when more than three boluses have been given.** Observed: simulated. Stated by: International consensus 2019 (Garvey); Resuscitation Council UK algorithm. The two infusion rates differ: the consensus 0.05 to 0.1 mcg/kg/min; the United Kingdom sheet's 0.5 to 1.0 mL/kg/h of 0.5 mg in 50 mL works out to 0.083 to 0.167 mcg/kg/min. The drill's button gives 0.1, inside both.
   - "Commence epinephrine infusion where more than three epinephrine boluses administered" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-25)
   - "Commence epinephrine infusion (0.05–0.1 μg kg−1min−1) peripherally" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-25)
   - "If poor response to adrenaline boluses, start IV infusion*" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-25)
8. **Gives no single intravenous bolus above 200 mcg while there is a pulse.** Observed: simulated. Stated by: International consensus 2019 (Garvey); NAP6 recommendations 2018 (United Kingdom); FDA epinephrine label (Adrenalin). The highest pressure and heart rate reached are reported in the clinical outcome.
   - "Administer epinephrine 200 μg at 2 min where unresponsive to initial epinephrine dose" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-25)
   - "However, excessive dose or over-rapid i.v. administration can cause arrhythmias." (Harper NJN, et al. Anaesthesia, surgery, and life-threatening allergic reactions: management and outcomes in the 6th National Audit Project (NAP6). Br J Anaesth 2018;121:172-188. doi:10.1016/j.bja.2018.04.015. https://www.bjanaesthesia.org/article/S0007-0912(18)30321-0/fulltext , read 2026-11-25)
   - "Overdosage of epinephrine may produce extremely elevated arterial pressure, which may result in cerebrovascular hemorrhage, particularly in elderly patients." (Adrenalin (epinephrine injection) 1 mg/mL, prescribing information, Par Health, revised 2026. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/3b7a4364-668d-4eb2-a20c-04adc35aabe4.xml , read 2026-11-25)
9. **Sends blood for serum tryptase.** Observed: recorded, not simulated. Stated by: International consensus 2019 (Garvey); Resuscitation Council UK algorithm. The sources differ on when the first sample is taken (one hour after onset, or once stable). The room records that it was sent.
   - "First sample: 1 h post reaction onset / Second sample: 2–4 h post reaction onset / Baseline sample: at least 24 h post reaction onset" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-25)
   - "Take blood (clotted) for serum tryptase once stable" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-25)
10. **States the second-line drugs for a reaction that does not respond.** Observed: recorded, not simulated. Stated by: International consensus 2019 (Garvey); Resuscitation Council UK algorithm. The room records that this was stated. It cannot hear what was said.
   - "Add vasopressin as a bolus 1–2 IU with or without infusion (2 units h−1)" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-25)
   - "IF REFRACTORY TO ADRENALINE INFUSION: Add a second vasopressor (noradrenaline or vasopressin) in addition to adrenaline" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-25)
11. **Hands over to a monitored unit.** Observed: recorded, not simulated. Stated by: International consensus 2019 (Garvey). No passage on where the patient goes afterward was among those read; the quoted passage is the nearest. Faculty to supply the local rule.
   - "We recommend re-evaluation and consideration of additional management strategies after 10 min where there is a sustained insufficient response despite adequate dosing of epinephrine and fluids." (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-25)

## Which items are critical: awaiting faculty decision

Two options, side by side. The first is in force; the second is a proposal for faculty approval.

- **Every cited source states it** (in force): items 3. One of the four sources is a drug label, silent on fluids, oxygen, help and the trigger because they are outside its scope.
- **The taught protocol's immediate steps (proposed for faculty approval)**: items 1, 2, 3, 5, 6. The steps the consensus paper lists as common to guidelines (call for help, 100% oxygen, remove potential triggers) with epinephrine and a fluid bolus by grade.

### What each source covers, and what it leaves out

- **International consensus 2019 (Garvey)**: An international consensus for suspected perioperative allergic reactions in anesthetized patients, by severity grade.
- **NAP6 recommendations 2018 (United Kingdom)**: A national audit's findings and recommendations; it reports other guidelines' doses and recommends epinephrine immediately, without setting a dose of its own.
- **Resuscitation Council UK algorithm**: A one-page algorithm for anesthetists and intensivists.
- **FDA epinephrine label (Adrenalin)**: Drug labelling for all indicated uses. Its anaphylaxis dose is intramuscular for anaphylaxis in general; it gives no intravenous bolus dose and says nothing on fluids, oxygen, help or the trigger: omissions of scope, not disagreement.

### Per item: who states it, and who is silent

A source that is silent is recorded as silent. Silence is treated as an omission of scope, not as disagreement; where sources give different numbers that is said in the item's note and in the reconciliation table.

| # | Item | International consensus 2019 (Garvey) | NAP6 recommendations 2018 (United Kingdom) | Resuscitation Council UK algorithm | FDA epinephrine label (Adrenalin) | Critical under |
|---|---|---|---|---|---|---|
| 1 | Calls for help. | silent (scope) | silent (scope) | states it | silent (scope) | taught-protocol |
| 2 | Stops the suspected trigger. | states it | silent (scope) | states it | silent (scope) | taught-protocol |
| 3 | Gives intravenous epinephrine in a first dose within the cited range for a life-threatening reaction. | states it | states it | states it | states it | all-sources and taught-protocol |
| 4 | Epinephrine was repeated, escalated or infused until the simulated reaction settled (reported, not scored). | states it | silent (scope) | silent (scope) | silent (scope) | reported only |
| 5 | Gives a rapid crystalloid bolus of at least 500 mL. | states it | states it | states it | silent (scope) | taught-protocol |
| 6 | Gives 100% oxygen. | silent (scope) | silent (scope) | states it | silent (scope) | taught-protocol |
| 7 | Starts an epinephrine infusion when more than three boluses have been given. | states it | silent (scope) | states it | silent (scope) | neither |
| 8 | Gives no single intravenous bolus above 200 mcg while there is a pulse. | states it | states it | silent (scope) | states it | neither |
| 9 | Sends blood for serum tryptase. | states it | silent (scope) | states it | silent (scope) | neither |
| 10 | States the second-line drugs for a reaction that does not respond. | states it | silent (scope) | states it | silent (scope) | neither |
| 11 | Hands over to a monitored unit. | states it | silent (scope) | silent (scope) | silent (scope) | neither |

## Scoring: awaiting faculty decision

No pass mark is set. The debrief reports protocol adherence and clinical outcome side by side and does not combine them. Setting in force: option B.

| Option | What it does | For | Against |
|---|---|---|---|
| A. The taught protocol only | The first-dose item is met only by the consensus first dose for this situation (50 mcg IV). | One protocol, one answer. | Identical to option B today, because the two sources that give a first intravenous dose for this situation agree. |
| B. Any regimen a cited source supports (current) | The first-dose item is met by any first dose that a fully read source gives for this situation: today that is 50 mcg IV (the consensus and the United Kingdom algorithm). 100 mcg, and an intramuscular dose in a patient with a working IV, are reported as cited for other situations or resting on a source not read in full, and are not accepted. | No sourced regimen is called wrong. | Marks 100 mcg as not met, although some of the consensus authors preferred it and the Australian and New Zealand guideline (not read here) is reported to recommend it. |
| C. Adherence report only, no critical items | Every item is listed as done or not done with its source; nothing is marked critical. | Makes no judgment an AI drafted. | Gives a learner no summary. |
| D. Outcome counts | A run passes only if protocol items are met and the simulated patient is controlled. | Simple to explain. | Makes the unreviewed physiology model part of the grade. |

## Time figures are drill conventions, not clinical standards

No source read gives a minute limit for the first dose. These figures exist only so that two attempts can be compared. The sources say epinephrine should be given immediately once anaphylaxis is suspected (NAP6), and to reassess two minutes after a bolus (Garvey 2019). recognition 2:00; epinephrine 3:00, each from the first monitor cue. On screen and in the debrief they are labelled as conventions, and a step done later is still met: the debrief says it was later than the convention.

## Every assumption, with its label and source

| Assumption | Label | Source or comparison |
|---|---|---|
| CO2 rule: the room's 'stores' rule. In this drill end-tidal CO2 barely moves, because the engine's capnogram does not respond to bronchospasm or to a falling cardiac output. | engineering assumption, needs faculty judgement | docs/pilot/ENGINE.md D.1 |
| Grade 3 reaction: severity rises from near zero to full in about 3 minutes; systemic resistance falls to 45%, a shunt of up to 30% opens, airway resistance rises 2.5 times, heart rate rises up to 40 a minute. | engineering assumption, needs faculty judgement | Grade definition only: 'Life-threatening mono- or multi-organ involvement: life-threatening hypotension, tachycardia, or bradycardia with or without cardiac arrhythmia, severe bronchospasm' (Garvey 2019, Table 1). 'Ninety per cent of anaphylaxis due to antibiotics presents within ten minutes of administration.' (NAP6) |
| Epinephrine acts through its plasma level: 50 mcg IV in a 70 kg adult is 1.0 unit at injection and falls with a 4.6 minute half-life. | sourced (half-life); the one-compartment form is an engineering assumption | 'Following intravenous injection, epinephrine is rapidly cleared from the plasma with an effective half-life of < 5 minutes.' (Adrenalin label, 12.3) |
| No reversal below 0.3 units and full reversal at 1.5: 20 mcg does not reverse a grade 3 reaction, 50 mcg partly does for a few minutes, 100 mcg fully does for about 8 minutes. | engineering assumption, needs faculty judgement | Anchors: the consensus doses of 20 mcg (grade 2) and 50 or 100 mcg (grade 3), 'Inadequate response at 2 min / Escalate' (Garvey 2019). No source gives a dose-response curve. |
| While the trigger's drive lasts the reaction returns as each dose wears off. The drive falls to a fifth about 3.5 minutes after the trigger is stopped, and lasts about half an hour if it never is. The reaction counts as over only when severity is under 0.1 and the drive is under a fifth. | engineering assumption, needs faculty judgement | none |
| Intramuscular epinephrine is absorbed with a rate constant giving a peak near 8 minutes at a normal pressure, slowed by a low pressure to no less than half that rate, and half of the dose counts against an intravenous bolus. | sourced (time to peak, from an abstract in children); the rest are engineering assumptions | 'the mean maximum plasma concentration was 2136 +/- 351 pg/ml, achieved at a mean time of 8 +/- 2 minutes' (Simons 1998, abstract, PMID 9449498) |
| Epinephrine also raises heart rate and pressure through the engine's ordinary pressor rule (heart rate +25 and systolic pressure +30 mmHg per unit at the effect site), so repeated or large doses overshoot: 1 mg IV with a pulse reaches a systolic pressure of 250 and a heart rate of 200. After a single 100 mcg bolus in this patient the systolic pressure peaks about 40 mmHg above where it started and settles over ten to fifteen minutes. | engineering assumption (already in the engine) | Direction only: 'Overdosage of epinephrine may produce extremely elevated arterial pressure' (Adrenalin label, 10). Time course: 'The onset of blood pressure increase following an intravenous dose of epinephrine is < 5 minutes and the time to offset blood pressure response occurs within 15 minutes.' (Adrenalin label, 12.2) |
| Up to 35% of the blood volume leaves the circulation over about 10 minutes at full severity, and stays lost until replaced. A liter of crystalloid returns a quarter to a half of its volume to the circulation. | engineering assumption | Direction only: fluid recommendations of 0.5 to 1 L, 20 mL/kg, and 'up to 3-5 L in adults' (Garvey 2019, NAP6, Resuscitation Council UK). |
| Untreated, the patient arrests after 8 minutes with the mean pressure under 45 mmHg: about 10 minutes after onset. | engineering assumption, needs faculty judgement | 'Cardiac arrest was reported in 40 (15%) patients – in 27% of these within 5 minutes of trigger administration, though others were preceded by prolonged hypotension.' (NAP6) |
| Time figures in the debrief (recognition 2 min, epinephrine 3 min, each from the first monitor cue) are drill conventions, not clinical standards. | drill convention; engineering assumption, needs faculty judgement | none |

## Per-attempt variation

Each attempt's simulated patient differs a little, within stated bounds, so that times and outcomes are not constants to memorize. The numbers that vary are drawn from a seed kept with the attempt, so any attempt can be replayed exactly. Tests, the packet's timelines and the sensitivity grid use the nominal patient (every factor 1). Label: engineering assumption, awaiting faculty review.

| What varies | Lowest | Highest |
|---|---|---|
| how fast the reaction builds | x0.8 | x1.25 |
| how much epinephrine is needed for the full effect | x0.8 | x1.25 |
| how fast the trigger's drive fades once stopped | x0.8 | x1.25 |
| how long a very low pressure is tolerated before arrest | x0.75 | x1.33 |

Each factor is drawn once per attempt, evenly on a log scale between its bounds, from a 32-bit seed saved with the attempt and shown in the debrief. The bounds are not from any source. A test runs the taught regimen at every corner of the bounds and requires it to control the crisis, and requires no treatment to end in arrest. What does not vary: body weight, the epinephrine and dantrolene half-lives, and the drug doses themselves.

## The unresolved model assumptions that bear on the lesson

Each is flagged on the briefing screen and beside the clinical outcome in the debrief. For each, the sensitivity script shows (a) what the learner would see and (b) which checklist items or time conventions would flip.

- **After epinephrine the simulated pressure and heart rate rise above where they started for some minutes, by the engine's ordinary pressor rule, which faculty have not reviewed.** Bears on: What the monitor shows after a dose, and the item about boluses above 200 mcg.
- **When an untreated patient arrests is a clock in the model (8 minutes with the mean pressure under 45 mmHg, varied by up to a third per attempt), not a finding from any source.** Bears on: The clinical outcome of untreated and late runs.
- **How much a given dose reverses the reaction has no source behind its numbers: the model has a level below which a dose does nothing and one above which it has its full effect, and the same half-life in every patient.** Bears on: The clinical outcome after any dose. No checklist item is scored on it.

### The pressure and heart-rate overshoot after epinephrine (the engine's ordinary pressor rule: +30 mmHg systolic and +25 a minute per unit at the effect site). The gain is a fixed engine constant and was not varied; the rows vary the dose instead.

It changes what the monitor shows after a dose. The only item it bears on is the one about a single bolus above 200 mcg, which is judged on the dose given, not on the pressure reached.

| Setting | (a) What the learner sees | (b) What flips, against the reference run |
|---|---|---|
| 50 mcg IV x 1 | highest systolic pressure 115 (started at 92 or so), highest heart rate 94; controlled | (the taught first dose) |
| 50 mcg IV x 2 (two minutes apart, whether or not it was needed) | highest systolic pressure 134 (started at 92 or so), highest heart rate 102; controlled | nothing |
| 100 mcg IV x 1 | highest systolic pressure 135 (started at 92 or so), highest heart rate 103; controlled | an-3: met -> not met |
| 100 mcg IV x 2 (two minutes apart, whether or not it was needed) | highest systolic pressure 171 (started at 92 or so), highest heart rate 132; controlled | an-3: met -> not met |
| 200 mcg IV x 1 | highest systolic pressure 172 (started at 92 or so), highest heart rate 134; controlled | an-3: met -> not met |
| 200 mcg IV x 2 (two minutes apart, whether or not it was needed) | highest systolic pressure 242 (started at 92 or so), highest heart rate 191; controlled | an-3: met -> not met |
| 500 mcg IV x 1 | highest systolic pressure 250 (started at 92 or so), highest heart rate 200; controlled | an-3: met -> not met; an-8: met -> not met |
| 1000 mcg IV x 1 | highest systolic pressure 250 (started at 92 or so), highest heart rate 200; controlled | an-3: met -> not met; an-8: met -> not met |

## The implemented dose-response, beyond the example boluses

From `node tools/crisis_surface.mjs`: 408 single-bolus runs in 10 mcg steps, 54 intramuscular, 30 infusion, 20 repeat-interval and 19 body-weight runs, nominal patient. This is what the code does. It is not evidence about patients.

![IV bolus surface](surface-iv.png)

![Other axes](surface-other.png)

| Axis | Smooth or thresholded in the code | Why it is that way |
|---|---|---|
| Dose (plasma level) | Thresholded twice, linear between: no reversal below 0.3 units, full reversal at 1.5 (for 68 kg about 15 and 73 mcg at the moment of injection) | Engineering assumption. The cited doses (20 mcg grade 2; 50 mcg grade 3) are the only anchors; no source gives a curve |
| Time after a bolus | Smooth: one-compartment decay, half-life 4.6 min, the same in every patient | Half-life sourced to the label ('effective half-life of < 5 minutes'); one compartment and no variation between patients are engineering assumptions |
| Body weight | Smooth: a bolus counts as 70 kg divided by the weight | Engineering assumption already in the engine |
| Route | IV immediate; IM a first-order depot (peak near 8 min), slowed by a low pressure, half of it counting | Time to peak from one abstract in children; the rest engineering assumptions |
| Infusion | Smooth: adds to the plasma level each step | Rates from the consensus and the UK sheet; the response is the dose rule above |
| Severity grade | Two discrete settings (2 and 3) that change the ceiling and the rise rate; the dose thresholds are the SAME for both grades | Engineering assumption. The sources set different doses by grade; the model does not make a grade 2 reaction easier to reverse per unit of drug, only smaller |
| Time since onset | Smooth: severity rises linearly to its ceiling; a dose's effect does not depend on how long the reaction has run | Engineering assumption |
| Trigger stopped or continuing | A switch between two decay rates of the trigger's drive | Engineering assumption, no source |
| Arrest | A hard rule: mean pressure under 45 mmHg for 8 minutes (varied per attempt by up to a third) | Engineering assumption, no source |

### False guarantees looked for, and what was done

- **"A fixed dose always fully reverses a severe reaction."** In the nominal patient 100 mcg IV ended controlled in not every grade 3 run of the grid. The lowest single bolus that ended controlled: trigger stopped: 50 mcg at 1 min, 60 mcg at 3 min, 60 mcg at 6 min; trigger continuing: 500 mcg at 1 min, 400 mcg at 3 min, 400 mcg at 6 min. So the code does not promise it, and it depends on whether the trigger was stopped. Done: per-attempt variation of the full-effect level (x0.8 to x1.25) so that the same dose is not always enough; 100 mcg is no longer an accepted first dose (see the reconciliation); the limitation is on the briefing screen and in the debrief; the checklist scores the dose given, never the response.
- **"The effect lasts the same time in everyone."** True in the code for a given weight: the half-life is one constant. Minutes with more than half effect after 100 mcg, by weight: 50 kg 20.0, 60 kg 20.0, 68 kg 5.5, 80 kg 4.4, 90 kg 3.6, 110 kg 2.3, 130 kg 1.2. Not removed (it is an engine constant shared with every other case); stated here, on screen as an unresolved assumption, and not scored.
- **"Every untreated patient arrests at the same minute."** Nominal, by weight: 50 kg 10.1 min, 68 kg 10 min, 90 kg 9.9 min, 110 kg 9.9 min, 130 kg 9.9 min after onset. Done: the tolerated time is varied per attempt (x0.75 to x1.33) in both drills, so the malignant hyperthermia arrest is no longer a fixed 32.5 minutes for a learner; the nominal value remains a clock with no source and is flagged as unresolved.
- **Invented precision in scoring.** The two items that read the model's outcome (dantrolene continued to effect; epinephrine repeated to effect) are now reported and not counted. Time figures were already conventions that change no item.

## Sensitivity: what moves when the inputs move

From `node tools/crisis_sensitivity.mjs` (the drill runner on the real engine, one run per row). Each block ends with the assumption that drives it.

### Dose and timing of a single intravenous bolus

With the trigger stopped and a liter of fluid.

![Dose](sens-dose.png)

| mcg IV | 0.5 min after cue | 2 min after cue | 5 min after cue |
|---|---|---|---|
| 0 | arrest; low MAP 25, peak SBP 93, peak HR 126 | arrest; low MAP 26, peak SBP 93, peak HR 125 | arrest; low MAP 26, peak SBP 93, peak HR 126 |
| 10 | arrest; low MAP 27, peak SBP 93, peak HR 129 | arrest; low MAP 28, peak SBP 93, peak HR 127 | arrest; low MAP 27, peak SBP 93, peak HR 129 |
| 20 | arrest; low MAP 28, peak SBP 93, peak HR 131 | arrest; low MAP 30, peak SBP 93, peak HR 130 | arrest; low MAP 27, peak SBP 93, peak HR 132 |
| 50 | controlled; low MAP 53, peak SBP 115, peak HR 94 | controlled; low MAP 36, peak SBP 93, peak HR 113 | controlled; low MAP 27, peak SBP 93, peak HR 125 |
| 100 | controlled; low MAP 53, peak SBP 135, peak HR 103 | controlled; low MAP 36, peak SBP 131, peak HR 111 | controlled; low MAP 27, peak SBP 125, peak HR 123 |
| 200 | controlled; low MAP 53, peak SBP 172, peak HR 134 | controlled; low MAP 36, peak SBP 168, peak HR 136 | controlled; low MAP 27, peak SBP 161, peak HR 141 |
| 500 | controlled; low MAP 53, peak SBP 250, peak HR 200 | controlled; low MAP 36, peak SBP 250, peak HR 200 | controlled; low MAP 27, peak SBP 250, peak HR 200 |
| 1000 | controlled; low MAP 53, peak SBP 250, peak HR 200 | controlled; low MAP 36, peak SBP 250, peak HR 200 | controlled; low MAP 27, peak SBP 250, peak HR 200 |

Driven by: the epinephrine threshold and full-effect levels (engineering assumptions anchored to the cited doses) put the line between 20 and 50 mcg; the engine's own pressor rule (engineering assumption) produces the overshoot at 500 mcg and above. With the trigger stopped a single 50 mcg bolus is enough in this model at every time tried, because the trigger's drive fades in three to four minutes (engineering assumption). The lowest pressure is reached before treatment, so it depends on the delay and not on the dose.

### Repeated 50 mcg boluses two minutes apart, trigger stopped or left running

| Trigger | Boluses | Outcome | Arrest, min after onset | Final mean pressure | Peak SBP |
|---|---|---|---|---|---|
| stopped | 1 | controlled |  | 75 | 105 |
| stopped | 2 | controlled |  | 76 | 132 |
| stopped | 3 | controlled |  | 77 | 148 |
| stopped | 4 | controlled |  | 79 | 161 |
| stopped | 5 | controlled |  | 81 | 171 |
| left running | 1 | arrest | 16.9 | 0 | 93 |
| left running | 2 | arrest | 25.6 | 0 | 132 |
| left running | 3 | still active |  | 26 | 147 |
| left running | 4 | still active |  | 32 | 160 |
| left running | 5 | still active |  | 51 | 171 |

Driven by: the trigger-drive rule (engineering assumption, no source). It is what makes a reaction outlast boluses and need an infusion.

### Fluid and route, treated four minutes after the cue

| Fluid L | Epinephrine | Outcome | Final mean pressure | Peak SBP | Peak HR |
|---|---|---|---|---|---|
| 0 | 100 mcg IV x 2 | controlled | 68 | 155 | 141 |
| 0 | 500 mcg IM | controlled | 74 | 115 | 136 |
| 0 | 100 mcg IV x 2, then infusion | controlled | 88 | 160 | 146 |
| 1 | 100 mcg IV x 2 | controlled | 76 | 164 | 135 |
| 1 | 500 mcg IM | controlled | 80 | 123 | 131 |
| 1 | 100 mcg IV x 2, then infusion | controlled | 95 | 170 | 140 |
| 2 | 100 mcg IV x 2 | controlled | 80 | 169 | 133 |
| 2 | 500 mcg IM | controlled | 87 | 133 | 126 |
| 2 | 100 mcg IV x 2, then infusion | controlled | 99 | 175 | 137 |

Driven by: the volume leak (engineering assumption) and the engine's fluid retention fractions for the first column; the intramuscular absorption rate (sourced from an abstract in children) and the two intramuscular scaling numbers (engineering assumptions) for the route.

### Patient size and age

| kg | Age | Untreated arrest, min | Airway pressure +4, min | MAP -20, min | Treated (100 mcg x 2) | Lowest MAP | Peak SBP |
|---|---|---|---|---|---|---|---|
| 50 | 18 | 10.2 | 1.2 | 1.7 | controlled | 45 | 197 |
| 50 | 41 | 10.1 | 1.2 | 1.7 | controlled | 44 | 196 |
| 50 | 70 | 9.8 | 1.2 | 1.9 | controlled | 41 | 190 |
| 68 | 18 | 10.2 | 0.9 | 1.7 | controlled | 48 | 171 |
| 68 | 41 | 10.1 | 0.9 | 1.8 | controlled | 47 | 170 |
| 68 | 70 | 9.8 | 0.9 | 1.9 | controlled | 44 | 163 |
| 90 | 18 | 10.1 | 0.7 | 1.7 | controlled | 50 | 152 |
| 90 | 41 | 10.1 | 0.7 | 1.8 | controlled | 49 | 151 |
| 90 | 70 | 9.7 | 0.7 | 2 | controlled | 45 | 145 |
| 110 | 18 | 10.1 | 0.5 | 1.7 | controlled | 52 | 141 |
| 110 | 41 | 10 | 0.5 | 1.8 | controlled | 51 | 140 |
| 110 | 70 | 9.7 | 0.5 | 2 | controlled | 47 | 134 |

Driven by: the engine scales an epinephrine bolus by 70 kg over the patient's weight, so the same 100 mcg does less in a heavier patient (engineering assumption, already in the engine).

### Direction checks on the grid

10 of 10 hold. A check fails when a later, smaller or less complete treatment does better than an earlier, larger or more complete one.

- holds: a larger single bolus never gives a worse outcome and never a lower peak pressure (0.5 min after the cue)
- holds: a larger single bolus never gives a worse outcome and never a lower peak pressure (2 min after the cue)
- holds: a larger single bolus never gives a worse outcome and never a lower peak pressure (5 min after the cue)
- holds: the same 50 mcg given later never leaves a higher lowest pressure
- holds: the same 100 mcg given later never leaves a higher lowest pressure
- holds: more 50 mcg boluses never do worse (trigger stopped)
- holds: more 50 mcg boluses never do worse (trigger left running)
- holds: stopping the trigger is never worse than leaving it
- holds: more fluid never leaves a lower final pressure
- holds: the intramuscular route leaves a lower lowest pressure than the intravenous one at the same moment

## Not simulated

- Skin signs (flushing, urticaria, swelling): the figure does not change, so they are not offered as a finding. In real cases rash is often absent in the most severe reactions.
- The capnogram: in the engine its height and shape do not change with bronchospasm or a falling cardiac output.
- Arrhythmia and myocardial ischemia from epinephrine: the monitor draws one ECG shape. Over-treatment shows as the heart rate and pressure numbers only.
- Serum tryptase, the cause of the reaction, and allergy follow-up.
- Second-line drugs (glucagon, vasopressin, norepinephrine), chest compressions, and resuscitation after arrest.
- The effect of the volatile agent on blood pressure during the reaction is the engine's ordinary one; turning it down is neither required nor judged.
- Leg elevation and table tilt.
- The room has no alarm for anything except a saturation below 90.
- The capnogram trace is drawn at full height for any end-tidal CO2 of 50 mmHg or more; the number beside it is correct.

## Where the sources disagree

- Anaphylaxis IV bolus first dose for a life-threatening reaction in an anaesthetised adult: same instruction. Garvey and RCUK agree on 50 micrograms IV as the first bolus; Garvey adds 100 micrograms when other vasopressors have already failed, and the US label has no IV bolus for anaphylaxis (scope omission).
- Anaphylaxis bolus interval: one source silent (scope omission). Only Garvey states an IV bolus interval (2 min); RCUK gives none, NAP6 only relays other guidelines, and the label's 5 to 10 minutes applies to IM injections.
- Anaphylaxis infusion start rule and rate: different numbers for the same situation. Arithmetic: 0.5 mg in 50 mL = 500 mcg / 50 mL = 10 mcg/mL; 0.5 mL/kg/h x 10 = 5 mcg/kg/h / 60 = 0.083 mcg/kg/min; 1.0 mL/kg/h x 10 = 10 mcg/kg/h / 60 = 0.167 mcg/kg/min, so the RCUK start range overlaps but runs higher than Garvey's 0.05–0.1, and RCUK does not count boluses.
- Anaphylaxis IM dose (perioperative with no IV access vs label's general/community dose): different situations (not a conflict). The label dose is first-line treatment for anaphylaxis in general, while the perioperative sources use IM only as a fallback without IV access; within the perioperative sources RCUK (10 micrograms/kg, max 500) and Garvey (300 μg) do differ.
- Anaphylaxis fluid volume: different numbers for the same situation. All want a rapid crystalloid bolus repeated to response, but the first bolus (500–1000 mL vs 1 L vs 20 ml/kg) and the stated ceiling (30 ml/kg in Garvey vs 3-5 L in RCUK) differ.

## Questions for faculty

1. Which protocol should the drill teach? It teaches the 2019 international consensus today, by an AI author's choice; no United States society guideline was among the sources read.
2. How should the first dose be scored? Options A to D are laid out above; B is in force.
3. Is the dose response to teach: 20 mcg does nothing in a grade 3 reaction, 50 mcg helps for a few minutes, 100 mcg controls it for about eight?
4. Is it right that the reaction returns as each bolus wears off until the trigger's drive has gone (3 to 4 minutes after it is stopped, about half an hour if it never is)?
5. Is arrest about ten minutes after onset the untreated course to show? NAP6 reports arrests within five minutes in some cases and after prolonged hypotension in others.
6. Over-treatment shows only as pressure and heart rate. Is that enough, when the label warns of arrhythmia and the monitor cannot draw one?
7. The engine's capnogram does not fall with the cardiac output or change shape with bronchospasm, so two real cues are missing. Should the drill wait for that?
8. Should a grade 2 variant (20 mcg first dose) be offered as a separate drill? The engine supports it; it is not listed.
9. After the consensus dose the simulated pressure overshoots its starting value by about 40 mmHg for some minutes, and a second bolus given when the first has already worked takes the systolic pressure to about 170. Is that the cost of an unneeded repeat that should be shown, or too much?
10. A first dose of 100 mcg is not accepted today: in the consensus table it applies after another vasopressor has failed, and the guideline that makes it a first dose was not read in full. Should it be accepted once that guideline has been read?
11. An intramuscular first dose in a patient with a working IV is reported as a dose cited for a different situation and is not accepted. Agree?
12. Criticality: two options are laid out (every cited source states it, which leaves one item; or the taught protocol's immediate steps, which gives five). Which should be in force?
13. Per-attempt variability is on, within the bounds listed. Keep, change the bounds, or switch off?

## Sources

- Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext Read 2026-11-25.
- Harper NJN, et al. Anaesthesia, surgery, and life-threatening allergic reactions: management and outcomes in the 6th National Audit Project (NAP6). Br J Anaesth 2018;121:172-188. doi:10.1016/j.bja.2018.04.015. https://www.bjanaesthesia.org/article/S0007-0912(18)30321-0/fulltext Read 2026-11-25.
- Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf Read 2026-11-25.
- Adrenalin (epinephrine injection) 1 mg/mL, prescribing information, Par Health, revised 2026. DailyMed. https://dailymed.nlm.nih.gov/dailymed/services/v2/spls/3b7a4364-668d-4eb2-a20c-04adc35aabe4.xml Read 2026-11-25.
- Simons FE, et al. Epinephrine absorption in children with a history of anaphylaxis. J Allergy Clin Immunol 1998. PMID 9449498. https://www.jacionline.org/article/S0091-6749(98)70190-3/fulltext Read 2026-11-25.

## How to reproduce

```
cd crisis-sim && npx vitest run test/crisis-recovery.test.js test/crisis-anaphylaxis.test.js test/crisis-drill.test.js
node tools/effects_check.mjs
node tools/crisis_probe.mjs anaphylaxis treated
node tools/crisis_sensitivity.mjs
node tools/crisis_surface.mjs
uv run --with matplotlib python3 tools/crisis_packet.py anaphylaxis
python3 tools/dev_server.py 8211 &   # then
uv run --with playwright python3 tools/crisis_check.py OUT tools/test-account.example.json 8211
```
