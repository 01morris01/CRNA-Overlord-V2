# Neuraxial block model (`sim/neuraxialSystem.js`), added 2026-11-23

Not reviewed by faculty. A teaching model: it is deterministic, it has no patient-to-patient variability, and it must not be
read as a prediction for a patient.

## What it computes
- A sensory level (segments above S5) over time for an intrathecal dose of hyperbaric bupivacaine, from dose, sex, height,
  weight, age and posture; a regression phase; a motor level and modified Bromage grade; an epidural band from total volume.
- From the level: the blocked share of sympathetic outflow (T1 to L2) and of the cardiac accelerator segments (T1 to T4), which
  `patientPhysiology.updateHemodynamics` turns into venous pooling, a lower pressure and a slower heart rate; and a breathing
  factor once the level reaches the phrenic segments. Fluids and vasopressors act through the engine's existing paths.
- The scenario event `HighSpinal` rides on the block when a spinal is on record (`forceCephaladSpread`); with no spinal given
  the original scripted fall in tone still runs (kept for the frozen parity fixture `high_spinal_001`).

## Sourced (each opened on 2026-11-23)
| Value | Source | Licence of the source |
|---|---|---|
| Peak level = 7.12 + 0.88 x mg + 1.59 (female) - 0.11 x (cm - 162) + 0.05 x (kg - 68) + 0.95 (age 75 to 85) or 2.57 (over 85); fitted on 2.5 to 16 mg | Huang Y-Y, Chang K-Y. Sci Rep 2021;11. doi:10.1038/s41598-021-88726-2 (PMC8079681). 401 non-pregnant adults, 0.5% hyperbaric bupivacaine, L3-4 or L4-5, cold sensation | CC BY 4.0 |
| Sensory onset within one minute; maximum level and motor block within 15 minutes in most cases; two-dermatome regression about 2 h and complete motor recovery about 3.5 h after 12 mg; doses 6 mg (vaginal delivery), 7.5 mg (lower limb, perineal), 12 mg (lower abdominal), 7.5 to 10.5 mg (cesarean); adults only; specific gravity 1.030 to 1.035 at 25 C | Marcaine Spinal label, DailyMed set id 9679cc05-2f8a-4e88-53b5-6e9122c8b8c0 | FDA labeling |
| Baricity and posture are the major factors; sitting restricts a hyperbaric block at first; spread appears to stop 20 to 25 min after injection; a 50% dose increase raises spread by about a dermatome | Hocking G, Wildsmith JAW. Br J Anaesth 2004;93:568-578. doi:10.1093/bja/aeh204 | free to read, all rights reserved |
| Sympathetic preganglionic outflow T1 to L2 | Alshak MN, Das JM. StatPearls NBK542195 | CC BY-NC-ND 4.0 |
| Cardiac accelerator fibers T1 to T4; autonomic block above the sensory level | OpenAnesthesia: "Spinal Anesthesia in Adults" and "Differential Spinal Blockade" | CC BY-NC-ND 4.0 |
| Epidural spread 2 to 3 mL per dermatome (stated for lidocaine); test dose 45 mg lidocaine + 15 mcg epinephrine | Lidocaine and epinephrine label, DailyMed set id 2f94f711-14c4-48ec-c5a3-c5ec4b8e8729 | FDA labeling |

## Engineering assumptions, each needing faculty judgement (`ASSUMPTIONS` in the module)
Onset time constant 4 min, first level S1; fixing time constant 7 min and posture-following time constant 3 min; posture
offsets (sitting -6, head-down +1, head-up -2 segments); isobaric offset -2; regression start 94 min and 13 min per segment at
12 mg, scaled by dose/12 between 0.5 and 1.5; sympathetic level 2 segments above sensory, motor 2 below; Bromage thresholds;
pressure fall 18% at full sympathetic block, pooling 10% of blood volume, a further 20% fall and 20 beats/min at full T1 to T4
block; dyspnea at T1, arm weakness at C8, breathing falling from C6 to nothing at C3; "high" from T1; lidocaine 5 mg counted as
bupivacaine 1 mg with 0.4 of the duration; epidural 2 mL per segment with 70% of it cephalad, density by concentration, 75 min
plateau; and the use of a regression fitted on the 0.5% product for the 0.75% label product.

## Not modeled
Pregnancy and aortocaval compression (the regression excluded pregnancy), fetal physiology, failed, patchy or one-sided block,
needle type, additives, loss of consciousness with a total spinal, nausea, shivering, urinary retention, epinephrine in a test dose.

## Questions for faculty
1. Is a regression mean the right thing to teach, with no variability between patients?
2. Are the hemodynamic sizes acceptable (a T6 block lowers MAP about 20 to 25% untreated; a block above T1 about 40%)?
3. Should the heart rate fall begin below T4 (the model uses sensory T6 = sympathetic T4)?
4. Xiphoid is T6 in one open source and T7 in another; which does the program teach?
