# Sources of the hand-held airway kit (added 2026-11-13)

Built by `tools/props/airway/` (`build_all.sh` rebuilds everything; each `build_*.py` says what it makes). Dimensions are in
`tools/props/airway/specs.py` with where each number comes from. Licences were read on each model's Sketchfab page through
the public API on 13 November 2026. Nothing here was paid for, needed a sign-in, or came from an image generator.

Earlier files in this folder (`nibp_cuff.glb`, `spo2_probe.glb`, `airway.json`) are not part of this set and were not changed.

| File | Made from | Licence | Authored or adapted |
|---|---|---|---|
| `syringe_3ml.glb`, `syringe_5ml.glb`, `syringe_10ml.glb`, `syringes.json` | Authored in Blender to US Luer-lock syringe proportions (bore from syringe-pump drug-library values: 8.66, 12.06, 14.50 mm; ISO 80369-7 male Luer and lock collar) | Project's own | **Authored.** Looked at and not used: "syringeS" by shiva070 (CC BY 4.0, https://sketchfab.com/3d-models/46121c4d191046f1aa4faac5ea6bc138): a single European 10 mL slip-tip syringe with a needle and a scale printed to 11 mL; it cannot give US 3 and 5 mL proportions or a Luer lock |
| `syringe_20ml.glb` (added 24 Nov 2026) | Authored with the same builder as the other sizes (`build_syringes.py`, the `20ml` row of `specs.py`): bore 19.13 mm, the lowest of four plastic makes (19.13 to 20.4 mm) in an open syringe-pump table; 3.479 mm of travel per mL; scale 69.6 mm marked every 1 mL and numbered every 5 mL (ISO 7886-1:1993 Table 1, as IS 10258:2002, asks for at most 2 mL steps numbered at least every 10 mL over at least 52 mm, and allows finer marks); 6 % Luer tip and lock collar as the other sizes. Outside sizes (barrel 21.6 mm, flange 42 x 25 mm, thumb press 25 mm) are approximate | Project's own | **Authored.** Before this file a 20 mL dose was drawn in the 10 mL model with a made-up 60 mm stroke, so its scale read half the drawn volume |
| `vial_20r.glb` (added 24 Nov 2026) | Authored (`tools/props/hands/build_vial.py`): a 20R tubing-glass injection vial to ISO 8362-1:2018 Table 1 (body 30 mm, height 55 mm, shoulder at 35 mm, neck flange 20 mm, flange height 10 mm, wall 1.2 mm; read from the standard's open preview), an aluminium crimp, a grey stopper, and a vial-access adapter (spike with a female Luer-lock port and a vent) so a syringe docks without a needle. Nodes `liquid` (scale.z = fraction left when held stopper-down), `label` (the runtime paints the drug's name and concentration), `dock` (+Z into the vial) | Project's own | **Authored.** The adapter's shape is approximate. No brand, and the label says "Training model: not a real product" |
| `face_mask_adult.glb` | Authored: anatomical size-5 mask, inflated cushion, ISO 5356-1 22 mm female connector, hook ring, cushion inflation valve | Project's own | **Authored.** Looked at: the clear mask in "LIC TRAINER 2 equipment 7634" by 7634hosi (CC BY 4.0, https://sketchfab.com/3d-models/153ed34cc7524291aa37c939bce83574): a round dish and ring of about 75 x 100 mm with no connector detail; not used |
| `reservoir_bag_3l.glb` | Authored: black latex-free 3 L bag, 22 mm female neck, morph targets `fill` and `squeeze` computed so that full = 3.0 L and squeeze = -0.7 L | Project's own | **Authored.** The LIC trainer's blue bag (same author, CC BY) was looked at: a rigid shape not suited to morphing; not used |
| `laryngoscope_mac.glb` | Authored: C-cell knurled handle (knurl as a normal map), Macintosh 4 blade with a fiberoptic light guide and lens, hook-on heel and hinge pin | Project's own | **Authored.** Looked at and not used: "Laryngoscope" by CarlosBe0305 (CC BY 4.0, https://sketchfab.com/3d-models/b26a806e366342ef8888334d1d570637): a 550,000-triangle CAD export with no materials, fan-triangulated faces, a blade of about Macintosh 3 length, and (as attached in that file) a blade that curves toward the handle, where a Macintosh blade curves away from it |
| `ett_75.glb` | Authored (1 Dec 2026, at the owner's request): a size 7.5 cuffed tracheal tube with the Magill curve, a 38 degree left-facing bevel and Murphy eye, a high-volume low-pressure cuff and a pilot balloon (each with an `inflate` morph), pilot line and one-way valve, 15 mm connector, depth lines and a stylet as a separate node | Project's own | **Authored** by `tools/props/airway/build_ett.py`. From ISO 5361: inside diameter, 140 mm radius of curvature, bevel angle and side, Murphy eye. From ISO 5356-1: the 15 mm cone. **Assumed** (typical adult PVC tube, not one maker's product): outside diameter 10.2 mm, length 320 mm, cuff size and place, where the pilot line leaves, depth lines without numerals, a 14 Fr stylet. Unreviewed by faculty; visual unaccepted. Review renders: `~/Developer/crna-builds/overlord-pilot/review/ett-20261201/` |
| `circuit_parts.glb`, `corrugated_normal.png`, `corrugated_normal.txt` | Authored: 22 mm swivel elbow with capped Luer sampling port, Y-piece, adult HME filter with pleated paper and foam; ISO 5356-1 cone sizes. The normal map is generated (`textures.py`) | Project's own | **Authored** |
| `iv_port.glb` (rebuilt 24 Nov 2026: the Luer end and the valve are now one rigid node `valve`, the slide clamp its own node `clamp`, and the root extras carry the tubing's centerline `tube_path` so the runtime can redraw the line when a hand lifts the valve; same source, same licence, same shapes) | "Peripheral venous catheter" by 3D (scratchi), https://sketchfab.com/3d-models/69f883fdc4b54b51aca2864eb4b9c646, from the Objaverse 1.0 release (allenai/objaverse on Hugging Face) | **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/). Credit: "Peripheral venous catheter" by scratchi, CC BY 4.0 | **Adapted.** Kept: the clear catheter hub with its side port, the wings, the extension tubing loop, the slide clamp and the Luer end. Removed: needle, needle grip, grip plate, protective cap. Changed: wings lowered onto the skin; wings and Luer end recolored pink (20 G); clamp white; clamp, tubing and Luer end thinned (decimated); everything turned and wrapped onto a 45 mm radius forearm. Added (authored): the 20 G cannula, a split-septum needleless connector on the Luer end, and a 7 x 8.5 cm transparent dressing with border, notch and label strip, draped over the hub |
| `bite_block.glb` | Authored: adult endoscopy bite block (20 mm / 60 Fr channel), elastic strap drawn round an average head | Project's own | **Authored** (nothing found in either open mirror) |
| `nasal_cannula_capno.glb` | Authored: adult divided nasal cannula with CO2 sampling line, ear loops, chin slide, O2 and sampling lines | Project's own | **Authored** (nothing found) |

## Frames and anchors (also in each file's root extras)
- syringes: +Z toward the tip; origin at the zero line; `plunger` moves along -Z (see `syringes.json`).
- mask: origin `seat` (cushion contact plane), +Z away from the face, +Y toward the nasal bridge; `port` at the connector mouth.
- bag: +Y toward the neck; `neck` at the neck opening (+Z out along the fitting); `squeeze_center` where the hand goes.
- laryngoscope: origin on the hinge pin, +Y up the handle, open blade along +Z; fold = rotate `blade` -90 degrees about X.
- circuit parts: each part has `in` (machine side) and `out` (patient side) at its port mouths, +Z out of the port; the Y-piece also `exp`.
- IV: origin at the skin puncture, +Z toward the shoulder, +Y out of the skin; `port` at the needleless valve, +Z into the valve.
- bite block: origin at the bite line, +Z out of the mouth; cannula: origin `prongs`, +Z anterior; tube centerlines in node extras.

## Third-party data used for dimensions (facts, not copied material)
ISO 5356-1 (publisher preview): 22 mm cone 22.37 mm at 15 mm, 15 mm cone 15.47 mm at 10 mm, taper 1:40. ISO 80369-7 / ISO 594-1:
male Luer 6 % taper. Ehrenwerth, Anesthesia Equipment, 3rd ed.: mask construction, 22 mm circuit, bag sizes, ascending bellows.

## `larynx_view.glb`: the airway as seen down a laryngoscope blade (added 1 Dec 2026)

**Licence: CC BY-SA 4.0** (`LICENSE-larynx_view.txt`), because it is derived from Z-Anatomy. Required credits, both:
"Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0" and "BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan".
The same text is in the file's `asset.copyright` and `asset.extras`, and in the root node's extras. Everything else in this
folder keeps its own licence. An asset only: nothing in the game loads it yet.

| | |
|---|---|
| Made from | Z-Anatomy `Startup.blend` (https://github.com/Z-Anatomy/Models-of-human-anatomy, downloaded 1 Dec 2026, kept outside the repository). Opened only with `blender -b --factory-startup --disable-autoexec`; its template scripts were never installed or run. `tools/props/airway/extract_larynx_source.py` copies the few objects needed into a small working file once |
| Built by | `tools/props/airway/build_larynx.py` (shape and movements in `larynx_field.py`), compressed by `finish.py --pack-morphs`; `build_all.sh` runs both |
| From Z-Anatomy (measured, true scale and place) | The cartilage framework the lining is drawn over: epiglottis (lean, width, length), arytenoid and corniculate cartilages, the inside of the thyroid angle (anterior commissure), the cricoid ring, the trachea's width and backward slope, the back wall of the pharynx (constrictors), the hyoid, the upper incisors. **None of these meshes is in the file** (they would be hidden); the build prints how much of each lies inside the modelled tissue, and the numbers are in the root extras (`cartilage_check`) |
| Modelled here (ENGINEERING / ARTISTIC ASSUMPTIONS) | All soft tissue: one continuous lining made as the zero surface of a hand-written distance field, then meshed and thinned: tongue base (where a blade would hold it), vallecula with the median and lateral glosso-epiglottic folds, the epiglottis's covering and rim, aryepiglottic folds with cuneiform and corniculate tubercles, arytenoid mounds and the interarytenoid notch, vestibular folds, ventricle, vocal folds, subglottis, tracheal rings (pitch 3.9 mm assumed), piriform recesses, back wall, and the oesophageal inlet as a shut crease behind the arytenoids. Every thickness and shape is an assumption |
| Textures | Generated in the build (no photographs): colour 1024 px, normal 768 px, roughness 512 px, WebP. Mottling, faint vessels (level lines of noise), fine wet relief. All colours are assumptions |
| Cited facts built to | Cooper, "Airway Management", *Anesthesia for Medical Students* ch. 2; Merck Manual Professional, "Tracheal Intubation": the epiglottis sits just caudal to the tongue base with the vallecula in front of it; lifting there raises the epiglottis and shows the arytenoids and posterior commissure, the vocal folds and the vestibular folds; the vocal folds form a triangle with its apex at the anterior commissure (not always visible) and its base between the corniculate cartilages; the oesophageal inlet lies behind the arytenoids. **No other clinical claim is made**, and no faculty member has reviewed the model |
| Size | 548 KB; 34,023 triangles (33,999 lining + 24 cap); 20,555 vertices; one material `mucosa_wet` (double-sided, clearcoat) and `trachea_dark` |
| glTF extensions | `KHR_draco_mesh_compression`, `EXT_texture_webp`, `KHR_mesh_quantization` (all required), `KHR_materials_clearcoat`, `KHR_materials_specular`. The morph targets are sparse, quantized accessors (three.js r170 reads them; checked) |

**Frame.** Metres, glTF axes. Origin = the midpoint of the upper incisors' edge. The patient is in the **anatomical position
(upright)**: +Y toward the top of the head, +Z toward the patient's front, +X toward the patient's left; lay the node down for a
supine patient. Z-Anatomy's head is in the neutral position, from which no straight line reaches the glottis, so the upper
incisors are turned 40 degrees about a transverse axis near the atlanto-occipital joint (an assumption standing in for the
sniffing position; the neck's flexion is not modelled). The line of sight then makes 33.3 degrees with the anatomical vertical.

**Nodes.** `larynx_view` (root) > `mucosa` (morph targets), `trachea_cap` (a dark disc closing the cut trachea, 60 mm below the folds).

**Morph targets on `mucosa`, each 0..1.**
- `epiglottis_lift`: 0 = the epiglottis fallen back over the inlet, hiding the glottis from `eye`; 1 = lifted forward against the tongue base, which is carried 7.5 mm forward with it. A straight-line blend of a 68 degree turn: in between, the leaf is up to about 12 % short.
- `glottis_open`: 0 = folds together in the midline; 1 = apart (assumed abduction: vocal processes 3.8 mm from the midline; the Z-Anatomy arytenoids sit at about 2.5 mm, which the lining matches near 0.6).
- `larynx_posterior`: the larynx carried 3 mm back and 3 mm toward the head; the back wall of the pharynx, the tongue base and the lower trachea stay.

**Anchors** (empties; positions also in the root extras): `vallecula` and `epiglottis_tip` (both at `epiglottis_lift` = 1; their
lift = 0 places are in `anchors_at_lift_0`), `glottis_center` (+Z up the airway), `anterior_commissure`, `posterior_commissure`,
`arytenoid_l`, `arytenoid_r` (corniculate tubercles at `glottis_open` = 1; they move 3.7 mm toward the midline at 0),
`esophagus_inlet`, `trachea_axis` (+Z down the trachea), `incisors_upper` (the origin), `incisors_lower` (mouth open 40 mm,
assumed), `eye` (300 mm outside the teeth, assumed; -Z toward the glottis, +Y toward the patient's front).

**Review pictures** (not an acceptance): `~/Developer/crna-builds/overlord-pilot/review/larynx-20261201/` (`sheet.png`, `sheet_three.png`),
made by `tools/props/airway/review_larynx.py` (Cycles) and `review_larynx_three.py` (three.js r170).

**Known shortfalls.** Stylised, not photographic: clean, evenly coloured, with synthetic highlights. From `eye` the anterior
commissure stays hidden under the base of the epiglottis unless `larynx_posterior` is applied, and the vestibular folds and
ventricle are plain only from above. The arytenoid mounds read as smooth knobs on straight columns; the oesophageal inlet is a
dark ledge rather than a convincing slit. The lining stops 69 mm above the folds: no palate, uvula, tonsils or oral tongue.
At `epiglottis_lift` 1 the floor of the vallecula folds over on itself inside the cleft. About a third of the hyoid lies in
front of the drawn tongue base (a blade moves the hyoid; this skeleton is not moved). Self-intersection was not tested
between morph extremes. Visual unaccepted; unreviewed by faculty.
