# ECG leads by hand: what needs faculty review

**DRAFT for faculty review. Not reviewed by faculty. Not clinically validated.** Added 2026-12-01 with the operating room's hand-placed ECG leads (world/js/or_ecg.js).

What students do: five lead wires wait on a bar at the table's side. Each is picked up and put on one of five ringed sites on the chest. Any lead can go on any site. The ECG trace appears only when all five sites hold a lead; taking a lead off blanks the trace until five are on again.

## Please review

1. **The five electrode sites.** They come from world/js/body.js and are AI estimates on a generated body, written from ordinary bedside descriptions: the arm electrodes under the outer clavicles (RA right, LA left), the leg electrodes on the lower chest wall on each side (RL, LL), and the chest electrode at V5 on the left. Are these the sites the program teaches for a five-electrode set in the operating room? Should any move (for example for a surgical field)?
2. **The colour and letter convention.** The leads are drawn in the AHA convention used in the United States: RA white, LA black, RL green, LL red, V brown, with the letters on each clip. Is this the convention the program's clinical sites use?
3. **The site names shown to students.** The rings are named by where they are ("Under the right clavicle", "Right lower chest wall", "Left chest at V5"), not by which lead belongs there. Is that wording acceptable?
4. **The patient stays in the gown.** The figure is not undressed, so the electrodes are drawn on the gown and the sheet over the sites. Say if this would mislead a student.

## What a misplaced lead does: nothing physiological

If a lead is put on a site that is not its own (for example the LA lead on the right-clavicle site), the game records it and says it in plain words. That is all. The physiology engine has no electrodes, only values: it does not model lead reversal, so the trace is the same wherever the leads are, no alarm follows, and nothing is scored on it. If faculty want misplacement to count for or against a student, that is a decision for faculty to make and has not been made here.

## Not built

- No skin preparation, no electrode gel or contact quality, no lead-off detection for a single lead (the trace is all or nothing).
- No choice of monitored lead (II, V5) and no ST analysis.
- The electrode, clip, yoke and parking bar are the project's own model with assumed dimensions (tools/props/airway/build_ecg.py); the parking bar is a made-up fixture, not a product.
