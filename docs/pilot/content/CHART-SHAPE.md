# Pilot content set: file shapes

Written from what the app's code reads (ui/mockOrDay.js buildChartDigest and interviewFacts, ui/carePlanSheet.js,
ui/modelCarePlan.js, ui/interviewParticipants.js, world/js/periop.js, world/js/cases.js). Field names are the app's; every
value in the pilot set is original. The fictional OR day is **10/27/2026** (the code's "taken this morning" rule keys on it).
Dates are `MM/DD/YYYY`, date-times `MM/DD/YYYY HHMM` (24 h, no colon). US spelling. Temperatures in degrees C.

## data/pilot-original/patients/<id>.json  (id: `p61` .. `p76`, must match /^p\d{2}$/)

| Field | Shape |
|---|---|
| id, room, time | `"p61"`, `"OR 3"` (always `OR <n>`), `"0730"` |
| name, label, preferred_name | full name; label is the short form shown on screens, `"First L."`; preferred name or `""` |
| mrn, dob, age, sex | `"PX-000000"` style (plainly fictional prefix PX-), `MM/DD/YYYY`, `"54 y"`, `"F"` or `"M"` |
| ht_cm, wt_kg, bmi | integer cm, number kg, string with one decimal (must equal wt/ht² within 0.1) |
| language, interpreter, code_status, pcp, insurance, emergency_contact, isolation | strings; interpreter boolean; isolation `""` when none |
| allergies | `[[allergen, reaction, severity]]`; `[]` means no known allergies |
| case | `{procedure, short, laterality, service, surgeon, assistant, indication, duration_min (int), anesthesia_requested (must start "General"), position, dispo, blood, equipment, implants, surgeon_notes, add_on (bool), scheduled_on}` |
| problems | `[[problem, since, status]]` |
| history | `{pmh: [string], psh: [[procedure, year, note]], family: [string], social: {tobacco, alcohol, drugs, occupation, living, other}, immunizations: [[vaccine, date]], ob: string or null}` |
| home_meds | `[[drug and strength, sig, indication, last dose date-time, note]]` |
| mar | `[[drug dose route, date-time, status, given by]]` (pre-op holding orders, given or due) |
| discontinued | `[[drug, date stopped, reason]]` |
| labs | `{rows: [{group, key, name, unit, ref}], cols: [{dt, comment, vals: {key: [value string, flag]}}], other: [[date, test, result, note]]}`; cols newest first; flag is `"H"`, `"L"` or `""`; every key in a col must have a row |
| imaging, cardiology | `[[date, study, result]]` |
| encounters | `[[date, type, clinician, summary]]` |
| notes | `[[date-time, title, author, role, text]]`, oldest first |
| vitals | `[[date-time, "SBP/DBP", HR, RR, SpO2, temp C, pain 0-10 or null, where]]`, oldest first; the last row is the pre-op holding set on 10/27/2026 and is what the simulator starts from |
| orders | `[[order, date-time, status, ordered by]]` |
| blood_bank | `{abo_rh, antibody_screen, units, notes, specimen_expires}` |
| consents | `[[consent, status, note]]` |
| directives | string |
| anesthesia_history | `[[year or date, procedure, technique, problems ("none" when none)]]` |
| preop | `{arrived, npo_solids, npo_clears, checklist: [[item, status]], nursing_note, iv, glucose, airway_exam: {mallampati, tmd, mouth_opening, neck, dentition, other, anticipated, examined}}`; arrived, npo_solids and npo_clears start with a date-time |
| provenance | `{author: "AI-drafted for this project", date, sources: [{id, citation, url, used_for}], statement, reviewStatus: "draft-unreviewed"}` |

## data/pilot-original/answer-keys/<id>.json

`{id, status: "draft", reviewNote, summary, asa: {suggested ("II"), rationale}, decision: {recommendation, rationale},
redFlags: [{id, severity ("critical" | "major" | "minor"), finding, evidence, implication, action, keywords: [lowercase strings]}],
planItems: [{domain, item, keywords}], boothComplications: [], provenance: {...as above}}`

`decision.recommendation` starts with `proceed`, `proceed with ...` or `delay ...` (ui/carePlanSheet.js decisionCategory).
`reviewNote` says: "Draft for faculty review. AI-drafted for this project; not validated teaching content."

## data/pilot-original/index.json

Built from the charts by `node tools/pilot_content_build.mjs`; never edited by hand.
