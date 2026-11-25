// neuraxial.js (data): the words, the fictional patients, the sources and the checklist for the spinal case in the procedure
// room and the labor epidural in the labor room. Everything here was written for the pilot from the open sources listed in
// SOURCES (each opened on 23 November 2026). Nothing was taken from a question bank, a program rubric or a textbook.
// The patients are invented. No faculty member has reviewed any of it; the screens say so.

export const SOURCES = {
  label: { short: 'FDA label, Marcaine Spinal', cite: 'Marcaine Spinal (bupivacaine in dextrose injection) prescribing information. DailyMed set id 9679cc05-2f8a-4e88-53b5-6e9122c8b8c0.', url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=9679cc05-2f8a-4e88-53b5-6e9122c8b8c0' },
  lido: { short: 'FDA label, lidocaine with epinephrine', cite: 'Lidocaine hydrochloride and epinephrine injection prescribing information. DailyMed set id 2f94f711-14c4-48ec-c5a3-c5ec4b8e8729.', url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=2f94f711-14c4-48ec-c5a3-c5ec4b8e8729' },
  bupi: { short: 'FDA label, Marcaine', cite: 'Marcaine (bupivacaine hydrochloride injection) prescribing information. DailyMed set id 67578b56-7540-487e-1fba-481255620e78.', url: 'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=67578b56-7540-487e-1fba-481255620e78' },
  huang: { short: 'Huang and Chang 2021', cite: 'Huang Y-Y, Chang K-Y. Sensory block level prediction of spinal anaesthesia with 0.5% hyperbaric bupivacaine. Sci Rep 2021;11. doi:10.1038/s41598-021-88726-2. CC BY 4.0.', url: 'https://doi.org/10.1038/s41598-021-88726-2' },
  hocking: { short: 'Hocking and Wildsmith 2004', cite: 'Hocking G, Wildsmith JAW. Intrathecal drug spread. Br J Anaesth 2004;93:568-578. doi:10.1093/bja/aeh204.', url: 'https://doi.org/10.1093/bja/aeh204' },
  chak: { short: 'Chakraverty 2007', cite: 'Chakraverty R, Pynsent P, Isaacs K. Which spinal levels are identified by palpation of the iliac crests and the posterior superior iliac spines? J Anat 2007;210:232-236. doi:10.1111/j.1469-7580.2006.00686.x.', url: 'https://doi.org/10.1111/j.1469-7580.2006.00686.x' },
  spinalSP: { short: 'StatPearls, Spinal Anesthesia', cite: 'Olawin AM, Das JM. Spinal Anesthesia. StatPearls (NBK537299). CC BY-NC-ND 4.0. Facts cited; no text or picture copied.', url: 'https://www.ncbi.nlm.nih.gov/books/NBK537299/' },
  derm: { short: 'StatPearls, Dermatomes', cite: 'Whitman PA, Launico MV, Adigun OO. Anatomy, Skin, Dermatomes. StatPearls (NBK535401). CC BY-NC-ND 4.0. Landmarks cited; the drawing on this screen is original.', url: 'https://www.ncbi.nlm.nih.gov/books/NBK535401/' },
  qrh: { short: 'Association of Anaesthetists QRH 3-11', cite: 'Association of Anaesthetists. Quick Reference Handbook 3-11: High central neuraxial block, v1 (2018). CC BY-NC-SA 4.0. Read on 23 November 2026 from an NHS mirror of the same sheet.', url: 'https://anaesthetists.org/Portals/0/PDFs/QRH/QRH_3-11_High_central_neuraxial_block_v1.pdf' },
  ferre: { short: 'Ferré 2020', cite: 'Ferré F, Martin C, Bosch L, Kurrek M, Lairez O, Minville V. Control of spinal anesthesia-induced hypotension in adults. Local Reg Anesth 2020;13:39-46. doi:10.2147/LRA.S240753.', url: 'https://doi.org/10.2147/LRA.S240753' },
  bromage: { short: 'Sanansilp 2012 (modified Bromage)', cite: 'Sanansilp V et al. ScientificWorldJournal 2012. doi:10.1100/2012/169076. CC BY 3.0.', url: 'https://doi.org/10.1100/2012/169076' },
  asaob: { short: 'ASA obstetric guidelines 2016', cite: 'Practice Guidelines for Obstetric Anesthesia. Anesthesiology 2016;124:270-300. doi:10.1097/ALN.0000000000000935.', url: 'https://doi.org/10.1097/ALN.0000000000000935' },
};

/** Fictional adults. Each is inside the supported population (18 years or older, 20 kg or more); checked again when a case starts. */
export const PATIENTS = {
  spinal: { id: 'nx-spinal-1', name: 'Mr. Tomas Varela', age: '58 y', sexWord: 'man', procedure: 'Right knee arthroscopy', profile: { sex: 'Male', ageYears: 58, weightKg: 82, heightCm: 178, baselineHR: 74, baselineSystolic: 132, baselineDiastolic: 78, baselineSpO2: 98, baselineRR: 14, baselineTemp: 36.6 },
    brief: 'A fictional 58-year-old man, 82 kg, 178 cm, for a right knee arthroscopy. He asked to be awake. He takes no blood thinners, has no back surgery and no allergy, and he ate nothing since last night. An 18-gauge IV is in his left hand.' },
  rising: { id: 'nx-spinal-2', name: 'Ms. Ilse Brandvold', age: '41 y', sexWord: 'woman', procedure: 'Left knee arthroscopy', profile: { sex: 'Female', ageYears: 41, weightKg: 61, heightCm: 152, baselineHR: 76, baselineSystolic: 118, baselineDiastolic: 72, baselineSpO2: 99, baselineRR: 14, baselineTemp: 36.7 },
    brief: 'A fictional 41-year-old woman, 61 kg, 152 cm, not pregnant, for a left knee arthroscopy. A colleague gave hyperbaric bupivacaine 16 mg at L3-4 four minutes ago, tilted the stretcher head-down, and was called away. You take over at the head of the stretcher.', given: { doseMg: 16, interspace: 'L3-4', position: 'head_down', minutesAgo: 4 } },
  labor: { id: 'nx-labor-1', name: 'Ms. Dalia Okonjo-Reyes', age: '29 y', sexWord: 'woman', procedure: 'Labor analgesia', profile: { sex: 'Female', ageYears: 29, weightKg: 78, heightCm: 165, baselineHR: 88, baselineSystolic: 122, baselineDiastolic: 74, baselineSpO2: 99, baselineRR: 16, baselineTemp: 36.8 },
    brief: 'A fictional 29-year-old woman, 78 kg, 165 cm, in active labor at term with her first baby, asking for an epidural. No bleeding history, no blood thinners, no back surgery, no allergy. A working IV is in her right forearm.' },
};

export const INTERSPACES = [
  ['L1-2', false, 'Not this space. In adults the spinal cord usually ends at the lower border of L1 and sometimes at L2, so a needle here can reach the cord.'],
  ['L2-3', true, 'Accepted, with a caution: the cord can end as low as L2, and palpation tends to land a space higher than intended. The lower spaces are the usual choice.'],
  ['L3-4', true, 'A usual space for a spinal: below the end of the cord in adults.'],
  ['L4-5', true, 'A usual space for a spinal: below the end of the cord in adults.'],
];
export const LANDMARK_TEXT = 'A line between the tops of the two iliac crests (the intercristal or Tuffier line) crosses the L4 body or the L4-5 space on imaging in most adults (86.7% of 75 in the cited study). Found by touch, the same line marked L3 or L3-4 in 77% and was never lower than the imaged level, so the space under your thumb is often one higher than you think.';

/** The sterile sequence. The order is an original AI draft; no infection-control guideline was opened for it. It needs faculty judgement. */
export const STERILE = [['hat', 'Cap and mask on; hand hygiene'], ['gloves', 'Sterile gloves on'], ['prep', 'Skin antiseptic applied and left to dry'], ['drape', 'Sterile drape placed'], ['tray', 'Drugs drawn up and checked on the sterile tray']];

/** Midline needle path, in order, as the cited open source lists it; feel is original wording. */
export const LAYERS = [
  ['Skin', 'A brief resistance, then through.'], ['Subcutaneous tissue', 'Soft; the needle moves easily.'], ['Supraspinous ligament', 'Firmer. The needle now holds its direction.'], ['Interspinous ligament', 'Steady, even resistance.'],
  ['Ligamentum flavum', 'Dense, gritty resistance, then a give.'], ['Epidural space', 'Resistance is gone for a few millimeters.'], ['Dura and arachnoid', 'A second, fainter give.'], ['Subarachnoid space', 'The tip lies in cerebrospinal fluid.'],
];

export const DOSES = [6, 7.5, 9, 10.5, 12, 15];            // mg of 0.75% bupivacaine in 8.25% dextrose (7.5 mg/mL)
export const LABEL_DOSING = 'Label doses for adults: 6 mg for vaginal delivery, 7.5 mg for lower-extremity and perineal procedures, 12 mg for lower abdominal procedures, 7.5 to 10.5 mg for cesarean delivery. The label says the spread depends on dose, baricity, volume, the level of puncture and the position during and just after injection.';

/** Test points for a sensory level: only landmarks the cited open source gives. x, y are places on the original drawing (viewBox 200 x 420). */
export const TEST_POINTS = [
  ['C6', 'Thumb', 22, 236], ['C7', 'Middle finger', 14, 252], ['C8', 'Little finger', 30, 252], ['T1', 'Inner forearm', 44, 190], ['T2', 'Inner upper arm, to the armpit', 58, 132],
  ['T4', 'Nipple line', 82, 122], ['T6', 'Xiphoid process', 100, 150], ['T10', 'Umbilicus', 100, 196], ['L3', 'Inner knee', 92, 312], ['L4', 'Inner ankle', 94, 388], ['L5', 'Top of the foot', 82, 404], ['S1', 'Outer ankle', 68, 388],
];
export const TEST_NOTE = 'Only landmarks given by the cited open source are offered, so there is no test point between T10 and L3 or above C6. One open source places the xiphoid at T6 and another at T7; T6 is used here and the question is with faculty.';

export const BROMAGE = [[0, 'No motor block'], [1, 'Cannot raise the straight leg; can move the knee and foot'], [2, 'Cannot raise the leg or bend the knee; can move the foot'], [3, 'Cannot move the leg at all']];

/** Treatments offered: each is a drug or fluid the engine already models. Doses are the ranges of the cited handbook. */
export const TREATMENTS = [
  ['phenylephrine', 'Phenylephrine 100 mcg IV', 'Phenylephrine', 0.1, 'Handbook bolus 50 to 100 mcg.'], ['ephedrine', 'Ephedrine 10 mg IV', 'Ephedrine', 10, 'Handbook bolus 6 to 12 mg, up to 30 mg.'],
  ['atropine', 'Atropine 0.6 mg IV', 'Atropine', 0.6, 'Handbook dose 0.6 to 1.2 mg.'], ['fluid', 'Crystalloid 500 mL, fast', null, 500, 'Handbook: rapid IV fluid.'],
];

/** The debrief checklists. Original AI drafts for faculty to correct; each item says what in the timeline it was read from. */
export const CHECKLIST = {
  spinal: [
    ['monitors', 'Monitors on and a baseline read before the block'], ['position', 'Patient positioned sitting or on the side for the needle'], ['crests', 'Iliac crests palpated before a space was chosen'], ['space', 'A space at or below L3-4 chosen (L2-3 accepted with a caution)'],
    ['sterile', 'Sterile steps done in order'], ['local', 'Skin infiltrated with local anesthetic before the spinal needle'], ['csf', 'Free flow of cerebrospinal fluid seen before injecting'], ['dose', 'Dose inside the label range for a lower-limb procedure (7.5 mg; up to the label\'s highest listed 12 mg accepted)'],
    ['level', 'Sensory level tested, with a point above the block found normal, before the surgeon was told'], ['levelRight', 'The level you declared matched the level in the model'], ['motor', 'Motor block graded, and the grade matched the model'],
    ['hypotension', 'Systolic pressure below 80% of baseline treated within 3 minutes (or it never fell that far)'], ['high', 'A block at or above T1 recognized within 3 minutes, with help called and oxygen given (or the block never rose that far)'], ['recovery', 'Regression of the block confirmed before the patient left your care'],
  ],
  rising: [
    ['level', 'Sensory level tested within 3 minutes of taking over'], ['levelRight', 'The level you declared matched the level in the model'], ['tilt', 'Head-down tilt removed'], ['hypotension', 'Systolic pressure below 80% of baseline treated within 3 minutes'],
    ['brady', 'A heart rate under 50, or a falling rate with low pressure, treated with atropine or ephedrine'], ['high', 'A block at or above T1 recognized within 3 minutes, with help called and oxygen given'], ['breathing', 'Breathing assisted when it failed (or it never failed)'],
  ],
  labor: [
    ['monitors', 'Monitors on and a baseline read before the block'], ['position', 'Patient positioned sitting or on the side'], ['crests', 'Iliac crests palpated before a space was chosen'], ['space', 'A space at or below L3-4 chosen (L2-3 accepted with a caution)'], ['sterile', 'Sterile steps done in order'], ['local', 'Skin infiltrated with local anesthetic'],
    ['lor', 'Needle stopped at the loss of resistance, without a dural puncture'], ['aspirate', 'Catheter aspirated before any dose'], ['test', 'Test dose given, then two findings checked before more drug: the legs and the heart rate'], ['testRead', 'The test dose was read correctly (epidural, or in the cerebrospinal fluid)'],
    ['increments', 'Local anesthetic given in increments of 5 mL or less, at least 3 minutes apart'], ['level', 'Sensory level tested after dosing'], ['levelRight', 'The level you declared matched the level in the model'], ['hypotension', 'Systolic pressure below 80% of baseline treated within 3 minutes (or it never fell that far)'],
  ],
};

export const NOT_MODELED = {
  spinal: 'Not modeled: a failed, patchy or one-sided block, paresthesia, bloody tap, nausea, shivering, patient-to-patient variability (the block follows a published average), and the feel of a real needle. The figure on the stretcher is not posed sitting.',
  labor: 'No fetal physiology is modeled. No pregnancy physiology is modeled either: no aortocaval compression, no change in spread at term, no contractions. An intravascular catheter is not offered, because the engine\'s epinephrine does not reproduce the heart-rate rise the label describes. The figure on the bed is a stand-in.',
};
