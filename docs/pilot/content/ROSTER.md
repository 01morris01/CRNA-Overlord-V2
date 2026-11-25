# Roster: how the 16 pilot patients relate to the 56 classic ones

**None of the 16 is a rewrite, a rename or an adaptation of a classic patient.** The pilot patients (p61 to p76) were
written without the classic charts open, from a list of teaching points (round 1 brief), and their ids were chosen not to
collide with p01 to p56. There is no patient-to-patient mapping. The only link between the two sets is the body shown in
the building: `data/pilot-original/figures.json` borrows the nearest existing generated body by sex, age and height for
each pilot patient, and says so on screen.

The counts below were produced by a script over the two schedule files and, for comorbidity, by keyword matching over
each chart's problem list and medical history. The classic charts were counted, not read. Keyword counts are approximate
in both columns (a patient can count in several rows). Everything in the pilot column is AI-drafted and unreviewed.

## Coverage

| Booked anesthetic | Classic (56) | Pilot (16) | To author for parity |
|---|---|---|---|
| General with a tracheal tube (or unspecified general) | 39 | 16 | 23 |
| General with a supraglottic airway or mask named | 5 | 0 | 5 |
| Spinal, epidural or combined | 6 | 0 | 6 |
| Peripheral nerve block as the anesthetic | 2 | 0 | 2 |
| Sedation / monitored anesthesia care | 4 | 0 | 4 |

| Age band | Classic | Pilot | To author |
|---|---|---|---|
| Under 1 y | 1 | 0 | 1 (chart-only by the population rule) |
| 1 to 11 y | 4 | 0 | 4 (chart-only) |
| 12 to 17 y | 1 | 0 | 1 (chart-only) |
| 18 to 39 y | 16 | 4 | 12 |
| 40 to 64 y | 20 | 7 | 13 |
| 65 to 79 y | 10 | 4 | 6 |
| 80 y and over | 4 | 1 | 3 |

Sex: classic 28 F / 28 M; pilot 9 F / 7 M. Adult BMI (classic / pilot): under 25: 16 / 7; 25 to 29.9: 22 / 6; 30 to 39.9: 8 / 1; 40 and over: 4 / 2.
Add-on (urgent) cases: classic 9, pilot 3.

| Room | Classic | Pilot | To author |
|---|---|---|---|
| Main operating rooms | 43 | 16 | 27 |
| Simulation-lab patients tied to a program scenario | 6 | 0 | 0 as such: the pilot scores every case against its own checklists instead; 3 further scripted scenarios (failed first attempt, pre-assessment, residual block as a stand-alone case) would be the equivalent |
| Labor and delivery | 2 | 0 | 2 |
| Cardiac / hybrid | 2 | 0 | 2 |
| Eye | 2 | 0 | 2 |
| Endoscopy | 1 | 0 | 1 (and it is the only patient who exercises the endoscopy suite's sedation-or-convert decision) |

| Condition named in the chart (keyword count) | Classic | Pilot |
|---|---|---|
| Hypertension | 27 | 8 |
| Diabetes | 18 | 2 |
| Obesity stated | 12 | 3 |
| Obstructive sleep apnea | 11 | 3 |
| Asthma or COPD | 8 | 1 (2 by reading: p63 asthma, p68 COPD) |
| Coronary disease or stents | 11 | 2 |
| Heart failure or valve disease | 12 | 1 |
| Arrhythmia, atrial fibrillation or a device | 11 | 1 |
| Chronic kidney disease or dialysis | 9 | 3 (1 by reading: p69; the keyword also matches "kidney" in other text) |
| Liver disease | 5 | 0 |
| Reflux, hiatal hernia or bowel obstruction | 13 | 3 |
| Anemia or a hematologic condition | 14 | 3 |
| On an anticoagulant or antiplatelet | 9 | 2 |
| Neurologic or neuromuscular disease | 4 | 1 |
| Pregnancy | 5 | 0 |
| Thyroid or other endocrine | 10 | 2 |
| Malignant hyperthermia, personal or family | 0 | 1 |
| Rheumatoid arthritis or cervical spine | 3 | 1 |
| Frailty or dementia | 2 | 1 |
| Chronic opioid or substance use | 3 | 1 |

Surgical services: classic about 20 distinct services (general and acute care surgery 14, orthopedics 10, gynecology and
obstetrics 6, pediatric services 6, urology 3, endocrine 3, vascular 2, others 1 each); pilot 8 (general 6, orthopedics 3,
otolaryngology 2, bariatric, endocrine, gynecology, spine, urology 1 each).

## What remains to be authored to reach parity (40 patients)

By booked anesthetic, which is the binding constraint, with the other attributes to be spread across them:

| Category | Count | Notes |
|---|---|---|
| General with a tracheal tube, adult | 17 | To include: liver disease (5), heart failure or valve disease (about 8), arrhythmia or device (about 7), diabetes (about 10, including insulin-treated), pregnancy for non-obstetric surgery (2), vascular (2), cardiac or hybrid room (2), thoracic (1), transplant (1), neurosurgery (1), plastic and breast (3) |
| General with a tracheal tube, child (chart-only in the building) | 6 | 1 infant, 4 aged 1 to 11, 1 adolescent; the simulator does not run them |
| General with a supraglottic airway | 5 | Not runnable in the operating room as built (it scores a tracheal tube); chart, interview and plan only until a checklist exists |
| Spinal, epidural or combined | 6 | 2 obstetric (labor and delivery), 4 orthopedic or urologic; chart-only until neuraxial cases are simulated |
| Peripheral nerve block as the anesthetic | 2 | Hand or sports surgery |
| Sedation / monitored anesthesia care | 4 | 2 eye, 1 endoscopy, 1 other; the endoscopy patient needs a draft key for the sedation-or-convert decision |

That is 40. Also needed for parity of use, not of count: three scripted scenarios (see the simulation-lab row), and
figures built for the pilot ids. Each new patient needs what the first 16 have: chart, draft key with sources, a faculty
packet page, and a pass through `tools/pilot_patients_check.mjs`.
