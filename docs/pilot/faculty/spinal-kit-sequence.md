# Spinal anesthesia: the steps in the game today and a kit-based draft

**DRAFT for faculty and developer review. Not reviewed by faculty. Not shown to students. Not scored. Not clinically validated.** Every source below was opened on 2026-11-26. Students still do the steps in section 1; nothing they are scored on has changed. The draft can be tried only by reviewer accounts named by the operator (server/review.mjs); a check (tools/kit_review_gate_check.py) shows a student account cannot reach it.

Kinds of step used below:

- **kit-specific**: depends on the kit in hand (contents, components, the order its packing allows)
- **institutional choice**: a local decision (policy, who does what)
- **general principle**: a principle stated by a general source

## 1. What students do today (world/js/neuraxial_case.js, world/data/neuraxial.js)

1. Meet the patient (monitors; optional fluid bolus; consent confirmed)
2. Position
3. Landmarks
4. Sterile set-up: cap and mask with hand hygiene; sterile gloves; skin antiseptic left to dry; sterile drape; drugs drawn up on the tray (scored as one item: all five in this order)
5. Local anesthetic
6. Needle, naming the layers
7. Drug and dose
8. Care of the block
9. Debrief

The sterile set-up is one scored item today: the five steps (Cap and mask on; hand hygiene; Sterile gloves on; Skin antiseptic applied and left to dry; Sterile drape placed; Drugs drawn up and checked on the sterile tray) all done, in that order. The other scored items of the spinal checklist: Monitors on and a baseline read before the block; Patient positioned sitting or on the side for the needle; Iliac crests palpated before a space was chosen; A space at or below L3-4 chosen (L2-3 accepted with a caution); Sterile steps done in order; Skin infiltrated with local anesthetic before the spinal needle; At least two of the three needle checkpoints named correctly at the first answer; Free flow of cerebrospinal fluid seen before injecting; Dose inside the label range for a lower-limb procedure (7.5 mg; up to the label's highest listed 12 mg accepted); Sensory level tested, with a point above the block found normal, before the surgeon was told; The level you declared matched the level in the model; Motor block graded, and the grade matched the model; Systolic pressure below 80% of baseline treated within 3 minutes (or it never fell that far); A block at or above T1 recognized within 3 minutes, with help called and oxygen given (or the block never rose that far); Regression of the block confirmed before the patient left your care; A block that did not develop was recognized within 20 minutes and the team was told, before the surgeon was told it was ready.

## 2. The kit: do not assume one kit is every kit

**BD Spinal Tray, SKU 405671 (one commercial example)** (source: [bd405671](https://www.bd.com/en-us/products-and-solutions/products/product-page.405671))

- needle: 25 G x 3.5 in. Whitacre (pencil-point) spinal needle
- introducer: 20 G x 1.25 in. introducer needle
- syringe: 5 mL Glaspak Luer-slip syringe
- syringe: 3 mL Luer-Lok syringe with 25 G x 1 in. needle
- filter: 18 G x 1.5 in. blunt filter needle, 5 micron
- drug: Bupivacaine 0.75% in dextrose 8.25%, 2 mL
- drug: Lidocaine 1%, 5 mL
- drug: Epinephrine 0.1%, 1 mL
- prep: Prep sponge-sticks (agent not named on the page)
- drape: Clear fenestrated drape, 4 in. window, 32 x 24 in.

**Smiths Medical spinal kit V49663C-25 (drug parts only, from its DailyMed kit listing)** (source: [smiths](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=6e04f24a-a4ca-4e84-b3b3-7deba0b9cad0))

- drug: Epinephrine 1 mg/mL, 1 mL
- drug: Lidocaine, 5 mL
- drug: Marcaine Spinal, 2 mL
- prep: Povidone-iodine 10%, 22.5 mL

One kit lists its drugs and an unnamed prep; the other lists povidone-iodine. Kits are also sold without drugs. The game would need to know which kit your sites use before it shows one to students.

## 3. The draft, step by step

| # | Step | Kind | Sources | On screen | Recorded | Proposed scoring | Uncertain |
|---|---|---|---|---|---|---|---|
| 1 | Consent confirmed, time-out, monitors on and a baseline read | institutional choice; general principle | [udani2014](https://doi.org/10.1155/2014/659160), [wfsa2000](https://resources.wfsahq.org/wp-content/uploads/uia-12-SPINAL-ANAESTHESIA-A-PRACTICAL-GUIDE.pdf) | Three buttons on the panel: consent, time-out (patient, procedure, site, allergies, anticoagulation), monitors | time of each; time-out items ticked | Monitors before the needle: as today. Time-out: not scored until faculty define its content for a midline block | No open text of a neuraxial time-out was read (Joint Commission and WHO pages did not load). Udani step 1 is a time-out with pulse oximetry and blood pressure; consent sits outside its checklist. |
| 2 | Positioned sitting or on the side; the two ties at the back of the gown untied and the back opened | general principle | [wfsa2000](https://resources.wfsahq.org/wp-content/uploads/uia-12-SPINAL-ANAESTHESIA-A-PRACTICAL-GUIDE.pdf) | Position buttons; the body moves; the gown is shown tied, then untied and opened | position; time | Position sitting or lateral: as today. Untying: not scored | No open source covers the gown; sitting is described as easier in obesity (WFSA). |
| 3 | Iliac crests palpated; interspace chosen and marked | general principle | [chak](https://doi.org/10.1111/j.1469-7580.2006.00686.x), [wfsa2000](https://resources.wfsahq.org/wp-content/uploads/uia-12-SPINAL-ANAESTHESIA-A-PRACTICAL-GUIDE.pdf), [udani2014](https://doi.org/10.1155/2014/659160) | Markers on the back (as today) | crests palpated; space chosen | As today | Udani palpates with non-sterile gloves before the prep. |
| 4 | Cap and mask on; hand hygiene | general principle; institutional choice | [asa2017](https://doi.org/10.1097/ALN.0000000000001521), [aa2014](https://doi.org/10.1111/anae.12844), [aa2026](https://doi.org/10.1111/anae.70212) | Three buttons | each, with time | Proposed: all three before the kit is opened | ASA says hand washing; the UK sources ask for surgical hand antisepsis to the elbow. Which standard, and is a surgical scrub expected? |
| 5 | Outer wrap of the kit opened without touching the inside; inner wrap opened | kit-specific; institutional choice | [udani2014](https://doi.org/10.1155/2014/659160), [wfsa2000](https://resources.wfsahq.org/wp-content/uploads/uia-12-SPINAL-ANAESTHESIA-A-PRACTICAL-GUIDE.pdf), [bd405671](https://www.bd.com/en-us/products-and-solutions/products/product-page.405671) | The tray appears closed on the trolley; the learner opens the outer wrap, then the inner wrap; the laid-out contents are shown | opened; whether before or after gloves | Not scored until faculty answer the order question | No instructions for use of a spinal tray describing how its wrap is opened were found openly. Udani opens the tray before sterile gloves; WFSA gloves first. Who opens the outer wrap (assistant or the anesthetist) is a local choice. |
| 6 | Sterile gloves on (sterile gown if local policy asks) | general principle; institutional choice | [asa2017](https://doi.org/10.1097/ALN.0000000000001521), [aa2014](https://doi.org/10.1111/anae.12844), [aa2026](https://doi.org/10.1111/anae.70212) | Gloves button; gown button offered | gloves; gown worn or not | Gloves before touching the kit contents: proposed scored. Gown: not scored | Gown: ASA finds the evidence equivocal; the 2026 UK consensus says not mandatory for an uncomplicated adult single shot and encourages it for trainees. |
| 7 | Skin antiseptic applied and allowed to dry before the skin is touched again; antiseptic kept away from the drugs and needles | kit-specific; institutional choice; general principle | [aa2014](https://doi.org/10.1111/anae.12844), [asa2017](https://doi.org/10.1097/ALN.0000000000001521), [chloraprep](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=f06e4f9d-6cef-b57a-e053-2a95a90a7337), [smiths](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=6e04f24a-a4ca-4e84-b3b3-7deba0b9cad0), [bd405671](https://www.bd.com/en-us/products-and-solutions/products/product-page.405671) | The kit's applicator; a visible wet area that dries on a timer; a warning if the needle is used before it is dry | agent; time applied; time of the next touch | Proposed: dry before the needle (scored). Which agent: not scored until faculty decide | Kits differ: BD 405671 lists prep sponge-sticks without naming the agent; the Smiths kit lists povidone-iodine 10%. The ChloraPrep 2% label excludes lumbar puncture and contact with the meninges; the UK guideline prefers 0.5% chlorhexidine in alcohol. Drying time: the 2% label gives about 30 s on a dry site; the guidelines say dry without a time. |
| 8 | Fenestrated drape placed over the chosen space | kit-specific; general principle | [bd405671](https://www.bd.com/en-us/products-and-solutions/products/product-page.405671), [asa2017](https://doi.org/10.1097/ALN.0000000000001521), [aa2014](https://doi.org/10.1111/anae.12844) | Drape button; the drape appears with its window over the marked space | time | Proposed: drape before the needle (scored) | Order of prep, drape and drawing up varies between the sources. |
| 9 | Local anesthetic and the intrathecal drug drawn up from the kit and checked (name, strength, expiry); the filter needle used if local policy asks; syringes labelled | kit-specific; institutional choice; general principle | [bd405671](https://www.bd.com/en-us/products-and-solutions/products/product-page.405671), [smiths](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=6e04f24a-a4ca-4e84-b3b3-7deba0b9cad0), [wfsa2000](https://resources.wfsahq.org/wp-content/uploads/uia-12-SPINAL-ANAESTHESIA-A-PRACTICAL-GUIDE.pdf), [label](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=9679cc05-2f8a-4e88-53b5-6e9122c8b8c0) | Ampoules on the tray with their labels; the learner reads and confirms each | each drug checked; filter needle used or not; labels | Proposed: intrathecal drug checked before drawing up (scored). Filter needle and labels: not scored | Kits differ in drugs: BD 405671 lists bupivacaine 0.75% in dextrose 8.25% 2 mL, lidocaine 1% 5 mL and epinephrine 0.1% 1 mL; other kits ship without drugs or with others. No open guideline on filter needles or labelling inside the sterile field was found. |
| 10 | Skin wheal and track of local anesthetic at the marked space | general principle | [wfsa2000](https://resources.wfsahq.org/wp-content/uploads/uia-12-SPINAL-ANAESTHESIA-A-PRACTICAL-GUIDE.pdf), [udani2014](https://doi.org/10.1155/2014/659160) | As today (lidocaine 1% from the kit) | dose | As today | none noted |
| 11 | Introducer placed in the midline, slightly cephalad | kit-specific; general principle | [wfsa2000](https://resources.wfsahq.org/wp-content/uploads/uia-12-SPINAL-ANAESTHESIA-A-PRACTICAL-GUIDE.pdf), [udani2014](https://doi.org/10.1155/2014/659160), [bd405671](https://www.bd.com/en-us/products-and-solutions/products/product-page.405671) | An introducer step before the spinal needle | placed; angle as chosen | Not scored | Kit dependent: BD 405671 has a 20 G introducer for its 25 G pencil-point needle. |
| 12 | Spinal needle through the introducer until free flow of cerebrospinal fluid | general principle | [wfsa2000](https://resources.wfsahq.org/wp-content/uploads/uia-12-SPINAL-ANAESTHESIA-A-PRACTICAL-GUIDE.pdf), [udani2014](https://doi.org/10.1155/2014/659160) | As today (layers named at checkpoints) | layers; CSF seen | As today | With a 25 G needle fluid can take 20 to 30 s to appear (WFSA). |
| 13 | Aspirate, inject slowly, aspirate again | general principle | [wfsa2000](https://resources.wfsahq.org/wp-content/uploads/uia-12-SPINAL-ANAESTHESIA-A-PRACTICAL-GUIDE.pdf), [udani2014](https://doi.org/10.1155/2014/659160), [label](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=9679cc05-2f8a-4e88-53b5-6e9122c8b8c0) | As today | dose; time | As today | Barbotage: no open source found. |
| 14 | Needle and introducer removed together; site dressed | general principle | [wfsa2000](https://resources.wfsahq.org/wp-content/uploads/uia-12-SPINAL-ANAESTHESIA-A-PRACTICAL-GUIDE.pdf), [udani2014](https://doi.org/10.1155/2014/659160) | A button; a dressing appears on the back | time | Not scored | none noted |
| 15 | Patient repositioned; block assessed; pressure watched | general principle | [wfsa2000](https://resources.wfsahq.org/wp-content/uploads/uia-12-SPINAL-ANAESTHESIA-A-PRACTICAL-GUIDE.pdf), [udani2014](https://doi.org/10.1155/2014/659160), [label](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=9679cc05-2f8a-4e88-53b5-6e9122c8b8c0) | As today (care stage) | as today | As today | none noted |

Steps with no open source for a particular detail say so in the last column. Nothing here is faculty-reviewed or clinically validated, the current sequence included.

## 4. Where the current steps and the draft differ

- Today drugs are drawn up last in the sterile set-up, after the drape; the draft draws them up from the opened kit after the drape, and adds opening the kit as its own step.
- Today the antiseptic is not named; the draft asks which agent, because the 2% chlorhexidine applicator label excludes lumbar puncture and contact with the meninges, the UK guideline prefers 0.5%, and one kit ships povidone-iodine.
- Today there is no introducer, no time-out, no dressing; the draft adds them, unscored until faculty decide.
- The order of prep, opening the kit and gloving differs between the two general sources (Udani 2014: prep, open, glove, drape; WFSA 2000: glove, draw up, prep).

## 5. Questions for faculty

1. Which spinal kits are used at your sites, and what is in them (needle type and gauge, introducer, drugs or none, antiseptic agent, drape)?
2. Order: open the kit before sterile gloves (Udani 2014) or glove first (WFSA 2000)? Who opens the outer wrap?
3. Antiseptic: 0.5% or 2% chlorhexidine in alcohol, or povidone-iodine? The 2% applicator's label excludes lumbar puncture and contact with the meninges.
4. Drying time to teach and to check: the 2% label says about 30 s on a dry site; the guidelines say dry with no time.
5. Prep before the kit is opened (keeps antiseptic off the tray) or after gloving from the kit's own applicator?
6. Sterile gown: required, encouraged for trainees, or not taught?
7. Hand hygiene: hand washing (ASA) or surgical hand antisepsis to the elbow (UK sources)?
8. Filter needle and syringe labels inside the sterile field: required?
9. Time-out content for a midline block (what replaces the side check)?
10. Which steps are scored, and is order scored or only presence?
11. Untying and opening the gown: whose task at your sites (nurse or anesthetist), and should it be taught at all?

## 6. Sources

- **udani2014**: Udani AD, Macario A, Nandagopal K, et al. Simulation-based mastery learning with deliberate practice improves clinical performance in spinal anesthesia. Anesthesiol Res Pract 2014;2014:659160 (Table 1: a 16-step checklist; prep, then the tray opened before sterile gloves, then drapes). CC BY. https://doi.org/10.1155/2014/659160
- **wfsa2000**: World Federation of Societies of Anaesthesiologists. Spinal anaesthesia: a practical guide. Update in Anaesthesia 12 (2000). Free educational material; 26 years old. https://resources.wfsahq.org/wp-content/uploads/uia-12-SPINAL-ANAESTHESIA-A-PRACTICAL-GUIDE.pdf
- **asa2017**: Practice Advisory for the Prevention, Diagnosis, and Management of Infectious Complications Associated with Neuraxial Techniques. Anesthesiology 2017;126:585-601. Free to read at the publisher; all rights reserved. https://doi.org/10.1097/ALN.0000000000001521
- **aa2014**: Association of Anaesthetists, OAA, RA-UK, APAGBI. Safety guideline: skin antisepsis for central neuraxial blockade. Anaesthesia 2014;69:1279-1286. Free access at the publisher (no open licence); the Association lists it as under review. https://doi.org/10.1111/anae.12844
- **aa2026**: Association of Anaesthetists, RCoA, OAA, RA-UK, CAI, ANZCA. Consensus statement on gowns for neuraxial procedures. Anaesthesia 2026;81:1257-1268. CC BY-NC (PMC13446829). Read by the research step of this worker on 26 Nov 2026; not reopened by the author of this file. https://doi.org/10.1111/anae.70212
- **chloraprep**: ChloraPrep One-Step (chlorhexidine gluconate 2% and isopropyl alcohol 70%) label. DailyMed setid f06e4f9d-6cef-b57a-e053-2a95a90a7337. Directions: dry sites scrub 30 s and air-dry about 30 s; moist sites 2 min and about 1 min; do not use for lumbar puncture or in contact with the meninges. https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=f06e4f9d-6cef-b57a-e053-2a95a90a7337
- **bd405671**: BD Spinal Tray with BD Whitacre needle 25 G x 3.5 in., SKU 405671, product page (specifications tab). https://www.bd.com/en-us/products-and-solutions/products/product-page.405671
- **smiths**: Smiths Medical spinal kit V49663C-25 (25 G pencil point), DailyMed kit listing: drug components only (epinephrine 1 mg/mL 1 mL, lidocaine 5 mL, Marcaine Spinal 2 mL, povidone-iodine 10% 22.5 mL). https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=6e04f24a-a4ca-4e84-b3b3-7deba0b9cad0
- **chak**: Chakraverty R, et al. J Anat 2007;210:232-236 (already cited by the case). https://doi.org/10.1111/j.1469-7580.2006.00686.x
- **label**: Marcaine Spinal label (already cited by the case). https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=9679cc05-2f8a-4e88-53b5-6e9122c8b8c0

Not read today: StatPearls Spinal Anesthesia (NBK537299; the page asked for a CAPTCHA, which was not attempted), the Joint Commission Universal Protocol and the WHO checklist (pages did not load). No manufacturer instructions for use describing how a spinal tray's wrap is opened were found openly.
