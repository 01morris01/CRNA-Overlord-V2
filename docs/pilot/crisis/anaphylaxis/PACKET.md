# Faculty packet: Perioperative anaphylaxis drill

**Status: AI-drafted, awaiting faculty review. Scoring: awaiting faculty decision.** Case file version 2026-11-24.2. Generated on 2026-11-24 by `tools/crisis_packet.py` from runs on the simulator; no number on this page was typed by hand.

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

On the briefing screen the learner reads: "This drill teaches the 2019 international consensus recommendations for perioperative anaphylaxis, which set the epinephrine dose by severity. Where the United Kingdom algorithm, the NAP6 recommendations or the FDA label differ, the debrief names which source your regimen matches. The debrief reports two things separately: what happened to the simulated patient, and how your actions compare with the protocol. Any time figure it shows is a convention of this drill, not a clinical standard."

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

| Run | OUTCOME: result | Lowest MAP | Peak EtCO2 | Peak temp C | Peak SBP | Controlled, after onset | ADHERENCE: recognition after first cue | First dose after first cue | First dose matches | Items met | Critical met |
|---|---|---|---|---|---|---|---|---|---|---|---|
| untreated | arrest | 23 | 39 | 36.1 | 93 | not done | not done | not done | outside every source | 1 of 10 | 0 of 1 |
| treated | controlled | 52 | 39 | 36.1 | 134 | 7:55 | 0:20 | 0:35 | garvey (taught) | 10 of 10 | 1 of 1 |
| treated late | controlled | 27 | 39 | 36.5 | 162 | 12:08 | 5:10 | 5:25 | garvey (taught) | 8 of 10 | 1 of 1 |
| rcuk 50 | controlled | 52 | 39 | 36.5 | 165 | 7:55 | 0:20 | 0:35 | garvey (taught) | 9 of 11 | 1 of 1 |
| underdose | arrest | 28 | 39 | 36.1 | 93 | not done | 0:20 | 0:35 | outside every source | 4 of 10 | 0 of 1 |
| one bolus | arrest | 25 | 39 | 36.1 | 96 | not done | 0:20 | 0:35 | garvey (taught) | 2 of 10 | 1 of 1 |
| no epinephrine | arrest | 26 | 39 | 36.1 | 93 | not done | 0:20 | not done | outside every source | 5 of 10 | 0 of 1 |
| im only | controlled | 42 | 39 | 36.5 | 138 | 7:55 | 0:20 | not done | label | 7 of 10 | 1 of 1 |
| trigger left on | still active | 52 | 39 | 36.5 | 226 | not done | 0:20 | 0:35 | garvey (taught) | 3 of 11 | 1 of 1 |
| trigger left on infusion | still active | 52 | 39 | 36.5 | 229 | not done | 0:20 | 0:35 | garvey (taught) | 5 of 11 | 1 of 1 |
| overdose | controlled | 52 | 39 | 36.1 | 250 | 7:55 | 0:20 | 0:35 | outside every source | 4 of 10 | 0 of 1 |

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

## Protocol adherence: the checklist

**AI-drafted, awaiting faculty review.** An item is marked critical only when every one of the cited bodies of guidance states it: International consensus 2019 (Garvey); NAP6 recommendations 2018 (United Kingdom); Resuscitation Council UK algorithm; FDA epinephrine label (Adrenalin).

1. **Calls for help.** Observed: recorded, not simulated. Stated by: Resuscitation Council UK algorithm.
   - "Call for HELP" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-24)
2. **Stops the suspected trigger.** Observed: simulated. Stated by: Resuscitation Council UK algorithm. The consensus paper lists removing potential triggers among the steps common to all guidelines; only the United Kingdom algorithm's wording was quoted, so the item is not marked critical.
   - "Stop/remove suspected triggers if possible" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-24)
3. **Gives epinephrine in a first dose that a cited source supports for a life-threatening reaction.** (CRITICAL: every cited source states it) Observed: simulated. Stated by: International consensus 2019 (Garvey); NAP6 recommendations 2018 (United Kingdom); Resuscitation Council UK algorithm; FDA epinephrine label (Adrenalin). Every cited source says to give epinephrine; they differ on dose and route. The FDA label gives an intramuscular dose only and no intravenous bolus dose for anaphylaxis. The NAP6 passages were read in the accepted manuscript, not the publisher's final text.
   - Regimens the item accepts, and how the debrief names them:
     - the 2019 international consensus (grade 3) (the taught protocol): 50 mcg IV, or 100 mcg, reassessed at 2 minutes and escalated to 200 mcg
     - the regimen NAP6 cites: an initial IV dose of 50 mcg repeated as necessary (100 mcg in the Australian and New Zealand guideline it cites)
     - the Resuscitation Council UK algorithm: 50 micrograms IV
     - the FDA label (intramuscular): 0.3 to 0.5 mg intramuscular, repeated every 5 to 10 minutes as necessary
     - A first dose that fits none of them is reported as outside every cited source.
   - "50 μg Bolus OR 100 μg bolus if inadequate response to other vasopressors or bronchodilators / Inadequate response at 2 min / Escalate to 200 μg / Repeat every 2 min" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-24)
   - "Adrenaline is the primary treatment of anaphylaxis and should be administered immediately anaphylaxis is suspected. In the perioperative setting this will usually be IV." (Harper NJN, et al. Anaesthesia, surgery, and life-threatening allergic reactions: management and outcomes in the 6th National Audit Project (NAP6). Br J Anaesth 2018;121:172-188. doi:10.1016/j.bja.2018.04.015. Read as the accepted author manuscript; wording may differ from the final text. https://pure.manchester.ac.uk/ws/files/74102133/NAP6_no_5_management_outcomes_recomendations.pdf , read 2026-11-24)
   - "guidelines recommend an initial IV dose of 50mcg, repeated as necessary" (Harper NJN, et al. Anaesthesia, surgery, and life-threatening allergic reactions: management and outcomes in the 6th National Audit Project (NAP6). Br J Anaesth 2018;121:172-188. doi:10.1016/j.bja.2018.04.015. Read as the accepted author manuscript; wording may differ from the final text. https://pure.manchester.ac.uk/ws/files/74102133/NAP6_no_5_management_outcomes_recomendations.pdf , read 2026-11-24)
   - "Adult and child > 12 years: 50 micrograms IV (0.5 mL IV of 1 mg/10 mL [1:10,000])" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-24)
   - "0.3 to 0.5 mg (0.3 to 0.5 mL) of undiluted Adrenalin administered intramuscularly or subcutaneously in the anterolateral aspect of the thigh, up to a maximum of 0.5 mg (0.5 mL) per injection, repeated every 5 to 10 minutes as necessary." (Adrenalin (epinephrine injection) 1 mg/mL, prescribing information, Par Health, revised 2026. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=3b7a4364-668d-4eb2-a20c-04adc35aabe4 , read 2026-11-24)
4. **Reassesses and repeats or escalates epinephrine when the response is inadequate.** Observed: simulated. Stated by: International consensus 2019 (Garvey). This item reads the simulation's outcome (did the reaction come under control), so it depends on the model as well as on what was done.
   - "50 μg Bolus OR 100 μg bolus if inadequate response to other vasopressors or bronchodilators / Inadequate response at 2 min / Escalate to 200 μg / Repeat every 2 min" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-24)
5. **Gives a rapid crystalloid bolus of at least 500 mL.** Observed: simulated. Stated by: International consensus 2019 (Garvey); NAP6 recommendations 2018 (United Kingdom); Resuscitation Council UK algorithm. Met at 500 mL, the lowest figure any source gives for an adult; the volume given is reported. The consensus says 1 L for grade 3 and NAP6 says 20 mL/kg (1,360 mL for this patient).
   - "We recommend an initial crystalloid fluid bolus (rapid administration) of 0.5 L for Grade II and 1 L for Grade III reactions, and for this to be repeated where the clinical response is inadequate." (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-24)
   - "A rapid IV crystalloid (not colloid) fluid challenge of 20ml/kg should be given immediately. This should be repeated several times if necessary." (Harper NJN, et al. Anaesthesia, surgery, and life-threatening allergic reactions: management and outcomes in the 6th National Audit Project (NAP6). Br J Anaesth 2018;121:172-188. doi:10.1016/j.bja.2018.04.015. Read as the accepted author manuscript; wording may differ from the final text. https://pure.manchester.ac.uk/ws/files/74102133/NAP6_no_5_management_outcomes_recomendations.pdf , read 2026-11-24)
   - "Adult and child > 12 years: 500–1000 mL" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-24)
6. **Gives 100% oxygen.** Observed: simulated. Stated by: Resuscitation Council UK algorithm.
   - "Give 100% oxygen Ensure sustained ETCO2 trace." (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-24)
7. **Starts an epinephrine infusion when more than three boluses have been given.** Observed: simulated. Stated by: International consensus 2019 (Garvey); Resuscitation Council UK algorithm.
   - "Commence epinephrine infusion where more than three epinephrine boluses administered" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-24)
   - "Commence epinephrine infusion (0.05–0.1 μg kg−1min−1) peripherally" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-24)
   - "If poor response to adrenaline boluses, start IV infusion*" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-24)
8. **Gives no single intravenous bolus above 200 mcg while there is a pulse.** Observed: simulated. Stated by: International consensus 2019 (Garvey); NAP6 recommendations 2018 (United Kingdom); FDA epinephrine label (Adrenalin). The highest pressure and heart rate reached are reported in the clinical outcome.
   - "50 μg Bolus OR 100 μg bolus if inadequate response to other vasopressors or bronchodilators / Inadequate response at 2 min / Escalate to 200 μg / Repeat every 2 min" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-24)
   - "However, excessive dose or over-rapid IV administration can cause arrhythmias." (Harper NJN, et al. Anaesthesia, surgery, and life-threatening allergic reactions: management and outcomes in the 6th National Audit Project (NAP6). Br J Anaesth 2018;121:172-188. doi:10.1016/j.bja.2018.04.015. Read as the accepted author manuscript; wording may differ from the final text. https://pure.manchester.ac.uk/ws/files/74102133/NAP6_no_5_management_outcomes_recomendations.pdf , read 2026-11-24)
   - "Overdosage of epinephrine may produce extremely elevated arterial pressure, which may result in cerebrovascular hemorrhage, particularly in elderly patients." (Adrenalin (epinephrine injection) 1 mg/mL, prescribing information, Par Health, revised 2026. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=3b7a4364-668d-4eb2-a20c-04adc35aabe4 , read 2026-11-24)
9. **Sends blood for serum tryptase.** Observed: recorded, not simulated. Stated by: International consensus 2019 (Garvey); Resuscitation Council UK algorithm. The sources differ on when the first sample is taken (one hour after onset, or once stable). The room records that it was sent.
   - "First sample: 1 h post reaction onset / Second sample: 2–4 h post reaction onset / Baseline sample: at least 24 h post reaction onset" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-24)
   - "Take blood (clotted) for serum tryptase once stable" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-24)
10. **States the second-line drugs for a reaction that does not respond.** Observed: recorded, not simulated. Stated by: International consensus 2019 (Garvey); Resuscitation Council UK algorithm. The room records that this was stated. It cannot hear what was said.
   - "Add vasopressin as a bolus 1–2 IU with or without infusion (2 units h−1)" (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-24)
   - "IF REFRACTORY TO ADRENALINE INFUSION: Add a second vasopressor (noradrenaline or vasopressin) in addition to adrenaline" (Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf , read 2026-11-24)
11. **Hands over to a monitored unit.** Observed: recorded, not simulated. Stated by: International consensus 2019 (Garvey). No passage on where the patient goes afterward was among those read; the quoted passage is the nearest. Faculty to supply the local rule.
   - "We recommend re-evaluation and consideration of additional management strategies after 10 min where there is a sustained insufficient response despite adequate dosing of epinephrine and fluids." (Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext , read 2026-11-24)

## Scoring: awaiting faculty decision

No pass mark is set. The debrief reports protocol adherence and clinical outcome side by side and does not combine them. Setting in force: option B.

| Option | What it does | For | Against |
|---|---|---|---|
| A. The taught protocol only | The first-dose item is met only by the consensus grade 3 dose (50 to 100 mcg IV). | One protocol, one answer. | The three sourced IV doses already fall in that range, so A and B differ only for intramuscular dosing. |
| B. Any regimen a cited source supports (current) | The first-dose item is met by an IV bolus of 50 to 100 mcg (consensus grade 3; the United Kingdom algorithm's 50 mcg; the 100 mcg NAP6 cites) or, when no IV dose was given, by 300 to 500 mcg intramuscular (the label and the no-IV-access lines of the other sources). The debrief names the source matched. | No sourced regimen is called wrong. | Accepts the intramuscular route in a patient who has a working IV, where the sources prefer IV. |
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

- First intravenous bolus for a life-threatening reaction: the consensus 50 mcg (some of its authors 100 mcg), escalating to 200 mcg; the United Kingdom algorithm a single adult dose of 50 mcg; the Australian and New Zealand guideline, as NAP6 cites it, 100 mcg then 100 to 200 mcg every 1 to 2 minutes.
- Interval between boluses: the consensus 2 minutes; the United Kingdom algorithm gives none.
- When to start an infusion, and at what rate: the consensus after more than three boluses, 0.05 to 0.1 mcg/kg/min; the United Kingdom algorithm on a poor response, 0.5 to 1.0 mL/kg/h of 0.5 mg in 50 mL.
- Fluid: the consensus 0.5 L (grade 2) or 1 L (grade 3), up to 20 to 30 mL/kg; NAP6 20 mL/kg repeated; the United Kingdom algorithm 500 to 1000 mL, up to 3 to 5 L.
- Intramuscular dose when there is no IV access: the consensus 300 mcg (500 mcg while an infusion is prepared); the United Kingdom algorithm 10 mcg/kg to at most 500 mcg; the FDA label 0.3 to 0.5 mg every 5 to 10 minutes. The label gives no intravenous bolus dose for anaphylaxis.
- First tryptase sample: the consensus one hour after onset; NAP6 and the United Kingdom algorithm once the patient is stable.
- Severity scales: the consensus uses grades 1 to 4; NAP6 uses its own grades 3 to 5.

## Questions for faculty

1. Which protocol should the drill teach? It teaches the 2019 international consensus today, by an AI author's choice; no United States society guideline was among the sources read.
2. How should the first dose be scored? Options A to D are laid out above; B is in force.
3. Only one item is critical under the rule 'every cited source states it': giving epinephrine. Is that the right rule here, where one of the four sources is a drug label that says nothing about fluids, oxygen or help?
4. Should the intramuscular route meet the first-dose item in a patient who has a working IV? Today it does, named as the label regimen and not the taught protocol.
5. Is the dose response to teach: 20 mcg does nothing in a grade 3 reaction, 50 mcg helps for a few minutes, 100 mcg controls it for about eight?
6. Is it right that the reaction returns as each bolus wears off until the trigger's drive has gone (3 to 4 minutes after it is stopped, about half an hour if it never is)?
7. Is arrest about ten minutes after onset the untreated course to show? NAP6 reports arrests within five minutes in some cases and after prolonged hypotension in others.
8. Over-treatment shows only as pressure and heart rate. Is that enough, when the label warns of arrhythmia and the monitor cannot draw one?
9. The engine's capnogram does not fall with the cardiac output or change shape with bronchospasm, so two real cues are missing. Should the drill wait for that?
10. Should a grade 2 variant (20 mcg first dose) be offered as a separate drill? The engine supports it; it is not listed.
11. After the consensus dose the simulated pressure overshoots its starting value by about 40 mmHg for some minutes, and a second bolus given when the first has already worked takes the systolic pressure to about 170. Is that the cost of an unneeded repeat that should be shown, or too much?

## Sources

- Garvey LH, et al. Management of suspected immediate perioperative allergic reactions: an international overview and consensus recommendations. Br J Anaesth 2019;123:e50-e64. doi:10.1016/j.bja.2019.04.044. https://www.bjanaesthesia.org/article/S0007-0912(19)30329-0/fulltext Read 2026-11-24.
- Harper NJN, et al. Anaesthesia, surgery, and life-threatening allergic reactions: management and outcomes in the 6th National Audit Project (NAP6). Br J Anaesth 2018;121:172-188. doi:10.1016/j.bja.2018.04.015. Read as the accepted author manuscript; wording may differ from the final text. https://pure.manchester.ac.uk/ws/files/74102133/NAP6_no_5_management_outcomes_recomendations.pdf Read 2026-11-24.
- Resuscitation Council UK and Association of Anaesthetists. Peri-operative anaphylaxis: for anaesthetists/intensivists (algorithm). https://www.resus.org.uk/sites/default/files/2024-01/2526%20AAP%20RCUK%20periop%20anaphylaxis-8C.pdf Read 2026-11-24.
- Adrenalin (epinephrine injection) 1 mg/mL, prescribing information, Par Health, revised 2026. DailyMed. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=3b7a4364-668d-4eb2-a20c-04adc35aabe4 Read 2026-11-24.
- Simons FE, et al. Epinephrine absorption in children with a history of anaphylaxis. J Allergy Clin Immunol 1998. PMID 9449498. Abstract only was read. https://pubmed.ncbi.nlm.nih.gov/9449498/ Read 2026-11-24.

## How to reproduce

```
cd crisis-sim && npx vitest run test/crisis-recovery.test.js test/crisis-anaphylaxis.test.js test/crisis-drill.test.js
node tools/effects_check.mjs
node tools/crisis_probe.mjs anaphylaxis treated
node tools/crisis_sensitivity.mjs
uv run --with matplotlib python3 tools/crisis_packet.py anaphylaxis
python3 tools/dev_server.py 8211 &   # then
uv run --with playwright python3 tools/crisis_check.py OUT tools/test-account.example.json 8211
```
