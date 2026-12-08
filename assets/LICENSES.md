# Licences of the files under `assets/`

The project's own code and drawings are the owner's. These files come from other people and keep their licences.
The full ledger, with what was changed in each, is `docs/overlord-world/ASSET-LEDGER.md`.

| Files | From | Licence |
|---|---|---|
| `characters/*.glb`, `characters/*.png`, `models/patient/patient-supine.glb` | Microsoft Rocketbox avatar library, https://github.com/microsoft/Microsoft-Rocketbox | MIT. The licence text is in `characters/LICENSE-Microsoft-Rocketbox.txt` |
| `people/staff/surgeon.glb`, `scrub.glb`, `circulator.glb` | Microsoft Rocketbox avatars `Medical_Male_05`, `Medical_Male_04`, `Medical_Female_01` (https://github.com/microsoft/Microsoft-Rocketbox), the bodies, faces, scrubs and (men) cap and mask | MIT. The licence text is in `characters/LICENSE-Microsoft-Rocketbox.txt`. Added by script in this project: gown, gloves, and the circulating nurse's cap and mask (`tools/people/staff/build_or_team.py`); textures cut to 512 px |
| `models/plexus/plexus-right-overlord-v2.glb`, `models/figure/figure-zanatomy.glb` | Z-Anatomy, https://github.com/Z-Anatomy/Models-of-human-anatomy, from BodyParts3D, The Database Center for Life Science | CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/); BodyParts3D CC BY-SA 2.1 Japan. **Changed** from the originals (see the ledger); these derived files are offered under CC BY-SA 4.0 |
| `models/headneck/*` | CT scan: TotalSegmentator dataset v3.0.0, subject s0527, Wasserthal et al., University Hospital Basel, doi:10.5281/zenodo.22688904 | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). **Changed**: segmented, corrected, cropped, face region blanked, meshed (`docs/overlord-world/HEADNECK-CT.md`) |
| `level/institute.glb` (its textures), `level/props.glb`, `level/sky.hdr` | Poly Haven, https://polyhaven.com | CC0 |
| `level/clinical.glb`: the professionally made pieces listed below | Thirteen models by their authors on Sketchfab, taken from the Objaverse 1.0 release of each upload (Allen Institute for AI, https://huggingface.co/datasets/allenai/objaverse) | Each CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). **Changed**: see below |
| `people/patients/*.glb`, `people/patients.json` | Generated for this project from the MakeHuman base mesh, skins, hair and clothes (the MakeHuman community, http://www.makehumancommunity.org) with the MPFB 2.0.18 add-on in Blender (`tools/people/`) | CC0 for the MakeHuman assets used; the generated figures are yours. Each figure is built from a patient's charted age, sex, height and weight. None is a portrait of a real person, and appearance is never inferred from a name |
| `people/hero/p25.glb`, `people/hero/p25_lod1.glb`, `people/hero/p25.json` | Built for this project (`tools/people/hero/`) from: the MakeHuman base mesh and asset packs via MPFB 2.0.18 (MakeHuman community); MHR Momentum Human Rig 1.0.1 (Meta Platforms); Blender Studio Human Base Meshes 1.4.1 (Dan Ulrich); ICT-FaceKit (USC Institute for Creative Technologies); and skin pore detail from "Infinite, 3D Head Scan" by Lee Perry-Smith | CC0 (MakeHuman, Blender Studio), Apache-2.0 (MHR), MIT (ICT-FaceKit), **CC BY 3.0** (Perry-Smith head scan — see the required credit below). Per-part detail in `people/hero/SOURCES.md`. Dale Swinford is fictional; no likeness of a named real person was used |
| `people/labor/dalia.glb`, `people/labor/dalia.json`, `people/labor/gown_*.glb`, `people/labor/gown_*.json` | The labor room's patient (fictional), generated for this project (`tools/people/labor/`) from the MakeHuman base mesh, standard skeleton, skin `young_african_female`, hair `afro01`, eyes, teeth, brows and lashes (the MakeHuman community, http://www.makehumancommunity.org) with the MPFB 2 add-on in Blender; the gown is cut from that body and simulated in Blender, with a print drawn by the build script | CC0 for the MakeHuman assets used; the generated figure and gown are yours. Built from the case's charted age, sex, height and weight with MakeHuman's stock pregnancy shape. Not a portrait of a real person. Skin tone and hair were not inferred from the name: they follow how this patient has been shown in the labor room since November (the stand-in body) and the owner's own description of her in the 26 Nov review; the owner has not yet seen or approved this figure |
| `models/airway/nibp_cuff.glb` | "Sphygmomanometer Low Poly" by TheGiwi on Sketchfab (https://sketchfab.com/3d-models/58f303b71fd047b0960785141485f8f0), from the Objaverse 1.0 release | CC BY 4.0. **Changed**: the cuff taken out of the set, re-proportioned and smoothed (`models/airway/airway.json` lists every change) |
| `models/airway/spo2_probe.glb` | "Pulse Oximeter | Free Model" by Nofil.Khan on Sketchfab (https://sketchfab.com/3d-models/e3ad5ac95aed4546bb869fcd984a7a99), from the Objaverse 1.0 release | CC BY 4.0. **Changed**: see `models/airway/airway.json` |
| `models/hands/hands_gloved.glb`, `models/hands/hands.json` | Built for this project (`tools/props/airway/build_hands.py`) from the MakeHuman base mesh, its default skeleton and its skin weights (the MakeHuman community, http://www.makehumancommunity.org), generated with the MPFB 2 add-on in Blender for a mid-proportioned adult | CC0 for the MakeHuman assets used (the community's licence page, https://static.makehumancommunity.org/about/license.html, read 23 November 2026: "All core assets are shared under Creative Commons, CC0"); the glove, the poses and the grip anchors were made in this project and are yours. **Changed**: hands and forearms cut from the body 12.5 cm above the wrist, subdivided and reduced to about 10,300 triangles a hand, glove surface and forearm cap added (`models/hands/SOURCES.md`) |
| `models/hands/arms_gloved.glb`, `models/hands/arms.json` | Built for this project (`tools/props/hands/build_arms.py`, `arm_poses.py`) from the MakeHuman base mesh, its default skeleton and its skin weights (the MakeHuman community, http://www.makehumancommunity.org), generated with the MPFB 2 add-on in Blender for a mid-proportioned adult: the same body as the row above | CC0 for the MakeHuman assets used (https://static.makehumancommunity.org/about/license.html, read 23 November 2026); the glove, the sleeve, the skin and glove maps and every pose were made in this project and are yours. **Changed**: each arm cut from the body 20.5 cm above the elbow, subdivided and reduced to about 12,000 triangles, glove surface to 6.2 cm above the wrist, scrub sleeve from 10.5 cm above the elbow, bones kept from upperarm01 to the fingertips (`models/hands/SOURCES.md`) |
| `models/airway/syringe_20ml.glb` (and its entry in `syringes.json`), `models/airway/vial_20r.glb` | Authored for this project in Blender (`tools/props/airway/build_syringes.py` with the 20 mL row of `specs.py`; `tools/props/hands/build_vial.py`) to openly documented, maker-neutral sizes: ISO 7886-1:1993 Table 1 as reproduced in IS 10258:2002 (scale), ISO 594-1:1986 as IS 3234-1 (Luer), ISO 8362-1:2018 Table 1 row 20R (vial); the 19.13 mm bore is the lowest of four makes in an open syringe-pump table | Project's own. No third-party model, no brand name, no real product's label (`models/airway/SOURCES.md`) |
| `level/clinical.glb`: surgical lights, ceiling supply arm, draped back table and Mayo stand, stools, kick bucket, glass-door cabinets, wall control panel, sharps bin | Built for this project (`tools/clinical_kit.py`) | Yours |

## Credit that must be displayed (CC BY 3.0)

CC BY 3.0 requires attribution be shown to people using the work, not only recorded in
this repository. The hero patient figure carries one such requirement, so this line has to
appear somewhere a user of the app can read it:

> Skin pore detail from "Infinite, 3D Head Scan" by Lee Perry-Smith (www.ir-ltd.net),
> CC BY 3.0, as distributed by Morgan McGuire's Computer Graphics Archive.

That line is shown in the app's credits, with every other attribution-required source: the **Credits** row of the
world's menu, and `world/credits.html`, which is linked from the sign-in screen and needs no account. Both read
`data/world/credits.json`. `node tools/credits_check.mjs` fails if a row in this file that requires attribution has no
entry there, and `tools/credits_view_check.py` checks the running build shows it. The classic app (`index.html`) does not
use this figure and has no credits link of its own yet.

## Equipment in the operating room and the regional bay (`level/clinical.glb`)

Every model below is licensed CC BY 4.0 by its author. All were changed for this project by `tools/clinical_set.py`:
scaled to real size, turned and placed, reduced in triangle count, textures resized and re-encoded, meshes merged, and
rectangles added over blank displays so the app can draw on them. Further changes are named per model.

| Model | Author | Source | Further changes |
|---|---|---|---|
| "Anesthesia_SF Gamicon21" (anesthesia workstation) | DGLENN43 | https://sketchfab.com/3d-models/7ae35c7d5b9b4872af390969292f7914 | Trailing pipeline hoses removed. Recoloured to the United States convention: cylinders and flow-control knobs oxygen green, nitrous oxide blue, air yellow; vaporizer dials sevoflurane yellow, isoflurane purple. Display and gauge faces darkened |
| "Operating Table" | shashkinv1ad | https://sketchfab.com/3d-models/e3a4512227d34b098e2ef0d11c8a80fd | Only the table is used (its lights, column and instrument arms are not). Red stains painted out of the color map and rust-brown wear drawn back toward clean steel. Column lengthened so the pads stand at 0.90 m |
| "Ultrasound Machine" | Liuuzaki | https://sketchfab.com/3d-models/0d4593f431f94de9a94815ec2c7715e9 | None beyond the common ones |
| "Gourney - Hospital Bed" (stretcher) | meeww | https://sketchfab.com/3d-models/aecf349e49864d8492cf320e5b8d063c | One of the two stretchers in the file is used; mattress color darkened |
| "Emergency Cart" | tutminchai | https://sketchfab.com/3d-models/7b6c0aa0f213416bbd65efbaa2d26391 | None beyond the common ones |
| "Medical Cart" | NicolasVB | https://sketchfab.com/3d-models/2a0a574f9e374702af8c415fce296f45 | None beyond the common ones |
| "IV Pole" | Mouch (Mountrise) | https://sketchfab.com/3d-models/76521e2f71704b1986cf5ac54368b14f | The file's two poles are separated and placed one in each room |
| "Bed Curtain and Vital Signs Monitor" | Ethan Cragun (EDIIIC) | https://sketchfab.com/3d-models/295ed50eeaa249e8bbeed7b305d3da71 | Track stretched to the bay's size; the curtain across the foot removed; monitor placed separately |
| "Suction-canister" | Dwayne.Barnett | https://sketchfab.com/3d-models/34f41e2382fb4b66a9732cbebc8e872d | None beyond the common ones |
| "SURGICAL INSTRUMENT" | ferofluid | https://sketchfab.com/3d-models/2971a44d334b45ff926792e92a6bcee7 | Laid flat |
| "(FREE) Wall Clock" | Mohamed Ahmed (Ma16.q) | https://sketchfab.com/3d-models/2533ef500ece4fcc804872c706df036b | Glass made simply see-through |
| "Laryngoscope Straight" | marcomiceli29 | https://sketchfab.com/3d-models/8423d037de164df2bd8f3111ae1f7412 | Laid on its side |
| "IV Supplies" (two syringe parts) | Ethan Cragun (EDIIIC) | https://sketchfab.com/3d-models/577ee63d736a44cca98497ed60f8a3c1 | Two parts used, laid flat |

Licences were read from each model's Sketchfab listing on 11 November 2026. The models depict equipment in general; no
manufacturer's name is shown by this project, and none of the models is offered as an accurate record of any product.

## Recorded narration

`assets/audio/narration/*.mp3` and `manifest.json`: the lessons' spoken lines (the plexus film and the regional
explanation), 15 clips, about two and a half minutes. The words are this project's own (each one is sourced in
`docs/overlord-world/CONTENT-VERIFICATION.md`). The audio was generated with ElevenLabs text to speech, voice "Matilda"
(a stock voice from ElevenLabs' own library, voice id `XrExE9yKIg1WjnnlVkGX`, model `eleven_multilingual_v2`), from the
project owner's ElevenLabs account, by `tools/render_narration.py`. No person was recorded and no voice was cloned; the
owner's own voice clones were not used. ElevenLabs' terms give the account holder the rights to audio generated on a paid
plan; the owner should confirm the plan in force covers the use they intend before distributing the app.

The pilot export (`tools/pilot_export.mjs`) includes these recordings by default, and only those whose words are exactly a
caption the lessons show today; a recording whose line has since been reworded is left out until it is recorded again.
**Checking that the ElevenLabs plan in force covers distributing this audio to pilot students is the owner's check. It has
not been done by anyone else, and the export does not do it.** `--no-narration` builds an export without the audio.

## The X-Ray Mirror page (`world/mirror/`)

| Files | From | Licence |
|---|---|---|
| `world/mirror/x-ray-mirror.html` | The owner's own X-Ray Mirror page (built with Claude Fable 5). Its anatomy meshes are from BodyParts3D, © The Database Center for Life Science, simplified and re-aligned; three.js and MediaPipe are loaded from `vendor/` (see `vendor/README.md`) | Page: the owner's. Embedded anatomy: CC BY-SA 2.1 Japan (https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en), credited inside the page; changed from the originals |

## Recorded ultrasound image (`assets/ultrasound/interscalene/`)

| Files | From | Licence |
|---|---|---|
| `ultrasound/interscalene/beals-2019-fig2-original.jpg`, `ultrasound/interscalene/beals-2019-fig2-unlabeled.png`, `ultrasound/interscalene/beals-2019-fig2-labeled.png`, `ultrasound/interscalene/SOURCE.json` | Fig. 2 of Beals T, Odashima K, Haines LE, Likourezos A, Drapkin J, Dickman E. "Interscalene brachial plexus nerve block in the emergency department: an effective and practice-changing workshop". The Ultrasound Journal 2019;11:15, doi:10.1186/s13089-019-0131-x (https://doi.org/10.1186/s13089-019-0131-x). File taken from the PubMed Central open-access record PMC6638603 on 23 November 2026 | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). The original is unchanged. **Changed**: the two PNG files are the figure's upper (unlabeled) and lower (labeled) panels cropped apart; not resized, retouched or relabeled. The source says the picture is of a healthy volunteer; it makes no de-identification statement, and no identifiers are visible in the picture (`ultrasound/interscalene/SOURCE.json`) |

## Fonts and libraries kept in `vendor/` for the classic pages

Added 2026-11-23 so that the Student Workstation, the chart and the classic app load with outside hosts blocked
(`tools/offline_check.py`). Nothing was changed in any of them. Full table: `vendor/README.md`.

| Files | From | Licence |
|---|---|---|
| `vendor/fonts/classic.css` and its woff2 files | Antonio (The Antonio Project Authors), Bebas Neue (Dharma Type), Inter (The Inter Project Authors), JetBrains Mono (The JetBrains Mono Project Authors), from Google Fonts | SIL Open Font License 1.1 (`vendor/fonts/OFL-1.1.txt`, `vendor/fonts/NOTICE.md`) |
| `vendor/fonts/chart.css` and its woff2 files | Source Sans 3 (Adobe), IBM Plex Mono (IBM Corp.), from Google Fonts | SIL Open Font License 1.1 (same) |
| `vendor/three.r128.min.js` | three.js r128, the three.js authors, from cdnjs | MIT |
| `vendor/leaflet@1.9.4/` | Leaflet 1.9.4, Volodymyr Agafonkin and CloudMade, from cdnjs | BSD-2-Clause (`vendor/leaflet@1.9.4/LICENSE`) |

