# ECG leads by hand: what needs faculty review

**DRAFT for faculty review. Not reviewed by faculty. Not clinically validated.** Added 2026-12-01 with the operating room's hand-placed ECG leads (world/js/or_ecg.js). Rewritten 2026-12-02 after the electrode places, the uncovered chest, the towel and the head support were reworked: the rules below are the ones the game runs now.

What students do: five lead wires wait on a bar at the table's side. Each is picked up and put on one of five ringed places on the chest. Any lead can go on any place. The ECG trace appears only when all five places hold a lead; taking a lead off blanks the trace until five are on again.

Picture for this review: `docs/pilot/faculty/ecg-sites-review.png` (the five places marked on three different bodies, with the rule for each).

## The five electrode places, exactly as the game works them out

**Every place below is an AI estimate, not reviewed.** They are computed on a generated body by world/js/body.js from one landmark of the figure (the sternal notch) and the patient's charted height. Nothing about them has been checked against a clinical source by anyone qualified. In the game each ringed place is named with the words "(estimated place)".

How to read the numbers: distances are measured from the sternal notch along the table, "toward the feet" and "to the patient's right or left", in centimeters for a patient 1.72 m tall, and are scaled by charted height (a patient 1.60 m tall gets 0.93 of each distance). The patient is supine with the chest uncovered.

| Place (name shown in the game) | Lead whose "own" place it is | Rule as implemented | Status |
|---|---|---|---|
| Under the right clavicle | RA (white) | 10.5 cm to the patient's right of the sternal notch, 4.5 cm toward the feet; the skin there is found from straight above | AI estimate, not reviewed |
| Under the left clavicle | LA (black) | 10.5 cm to the patient's left of the sternal notch, 4.5 cm toward the feet; found from straight above | AI estimate, not reviewed |
| Right lower chest wall | RL (green) | 10.0 cm to the patient's right of the sternal notch, 27.5 cm toward the feet; found from straight above | AI estimate, not reviewed |
| Left lower chest wall | LL (red) | 10.0 cm to the patient's left of the sternal notch, 27.5 cm toward the feet; found from straight above; kept at least 5.5 cm (center to center) from the chest electrode | AI estimate, not reviewed |
| Left chest, about V5 | V (brown) | At the level 18.5 cm toward the feet from the sternal notch, on the patient's left: the skin is felt from above every 5 mm outward from the midline to the edge of the trunk (the crease beside the arm, or at most 20 cm out), then followed back toward the midline; the place is the first point where the skin faces upward to within 40 degrees. This is meant as a stand-in for "the anterior axillary line at the level of the fifth intercostal space"; no rib or intercostal space is identified on the figure | AI estimate, not reviewed |

### When a place is moved from its starting point (a rule for the drawn figure, not a clinical rule)

A place is accepted only where three things hold, and is otherwise moved a centimeter at a time until they do:

1. The skin there carries the whole pad (38 mm across) and is flat enough for a foam pad to follow: under the pad's rim the skin leaves a flat plane by no more than 4 mm.
2. No cloth lies over it: the towel across a woman's chest, the folded gown, the sheet.
3. (Left lower chest only) it is at least 5.5 cm from the chest electrode.

Which way each one moves:

- The two under the clavicles: toward the head, 1 cm at a time, up to 4 cm (at each step also tried 1 cm further out and 1 cm further in); then 1 cm toward the feet.
- The two on the lower chest: toward the feet, 1.2 cm at a time, up to 4.8 cm (at each step also tried 1 cm, 2 cm and 3 cm toward the midline and 1 cm away from it); then toward the head 1.2 and 2.4 cm.
- The chest electrode (V): toward the feet, 1 cm at a time, up to 12 cm, along the same line of the chest wall (at each step also tried 1 cm further out, 1 cm further in, 2 cm further out). **On every woman's figure the towel covers the starting level, so the V electrode ends up just below the towel's lower edge, on the left chest wall under the breast, and the left lower chest electrode is then moved further toward the feet or the midline to stay clear of it.** Faculty should say whether that is where the program wants it shown, or whether the towel should be arranged differently.

If no point tried meets all three, the best one found is used (furthest from the other pad, then flattest). tools/ecg_fit_sweep.py measures the result on every adult figure.

### What the pad and the wire do (drawing only)

The foam pad bends to the skin under it (each point of its skin side is laid on the skin found beneath it) and rides the chest as it breathes; the snap and clip stay rigid at its middle. The lead wires are laid over the body and the towel, not stretched. None of this models contact quality.

## Please review

1. **The five electrode places** in the table above. Are these the places the program teaches for a five-electrode set in the operating room? Should any move (for example for a surgical field)? In particular: the two "leg" electrodes are on the lower chest wall, not on the limbs or the abdomen, and the chest electrode is found by the shape of the chest wall, not by counting ribs.
2. **The V electrode on women** (below the towel, under the left breast) and the left lower chest electrode moved to make room for it.
3. **The colour and letter convention.** The leads are drawn in the AHA convention used in the United States: RA white, LA black, RL green, LL red, V brown, with the letters on each clip. Is this the convention the program's clinical sites use?
4. **The place names shown to students.** The rings are named by where they are, each marked as an estimate: "Under the right clavicle (estimated place)", "Right lower chest wall (estimated place)", "Left chest, about V5 (estimated place)". They do not say which lead belongs there. Is that wording acceptable, and what should it say once the places are reviewed?
5. **The uncovered chest.** On the operating table the adult patient's chest is uncovered for the electrodes: the gown folded down to the waist with the sheet. Women's figures have a towel laid across the chest. The six figures under 18 keep the gown and are not shown uncovered (their electrodes are drawn on the gown). These are decisions made for a figure shown on a phone, not clinical statements; say if any of it would mislead a student.
6. **The head support.** A foam head support is now under the patient's head on the operating table (tools/props/room/build_head_support.py; every dimension assumed: 220 x 250 mm, 50 mm high at its rim). The figure's head was NOT raised or tilted for it: the foam is shaped to the head where it already lay. Nothing is claimed about head height, neck position or positioning for airway management. If faculty want a particular head position taught or shown, that is a decision that has not been made here.

## What a misplaced lead does: nothing physiological

If a lead is put on a place that is not its own (for example the LA lead on the right-clavicle place), the game records it and says it in plain words. That is all. The physiology engine has no electrodes, only values: it does not model lead reversal, so the trace is the same wherever the leads are, no alarm follows, and nothing is scored on it. If faculty want misplacement to count for or against a student, that is a decision for faculty to make and has not been made here.

## Not built

- No skin preparation, no electrode gel or contact quality, no lead-off detection for a single lead (the trace is all or nothing).
- No choice of monitored lead (II, V5) and no ST analysis.
- The posable figure used for one patient (p25) keeps its own gown and blanket in the operating room; its chest is not uncovered and its electrodes are drawn on the gown.
- The electrode, clip, yoke and parking bar are the project's own model with assumed dimensions (tools/props/airway/build_ecg.py); the parking bar is a made-up fixture, not a product. The foam pad is redrawn in the game so that it can bend (same assumed size: 38 mm across, 1.5 mm thick).
