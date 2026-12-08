# XR performance: profile, changes, before and after (8 Dec 2026)

EMULATED. Everything here was measured in a desktop Chrome with the IWER emulator (tools/xr_check.py's headset) on a shared Apple-silicon Mac whose other processes were running
other helpers' browsers; nothing is a device result. The owner's XREAL Aura (Chrome 158, Adreno 831, 1920 x 1200 an eye, nine cubes at 71 fps AR / 106 fps VR on a test page) has not
run this game. Keep four things apart: emulated result (this file), physical-device result (none), the owner's visual acceptance (none), faculty review (none). Timings on this shared
Mac moved by about 10 to 20 % between repeated runs (the throttled 6x column most); differences smaller than that are not claimed. Evidence: `review/x2-20261208/perf/` (JSON and tables per run, crops, pictures).

## Tools

* `tools/xr_profile.py` (page half `tools/xr_profile_page.js`): a profile of the whole OR case (patient, machine, carts, suction, three staff, drape, the drug bench laid out with its syringes and vials, the room's panels) in an
  emulated session at four fixed viewpoints (head of bed looking at the patient, at the machine, at the cart top, room overview from the door; a fifth, the posture of the first run, head pitched 43 degrees toward the floor).
  Per viewpoint: renderer.info (draw calls, triangles, programs, geometries, textures), a per-group table (meshes, materials, programs, draws, triangles, transparent, skinned and bones, casters, texture and geometry bytes),
  the CPU split by switching each group off in turn (median of 60 to 120 frames), shadows, transparent and skinned meshes off, CPU throttled 4x and 6x with CDP `Emulation.setCPUThrottlingRate`
  (an approximation of a slower CPU: it slows this page's main thread only; the GPU process, the driver and memory are not slowed), loading (resource timing, long tasks, `world.loadLog`: fetch and parse time of each model) and memory (JS heap, estimated texture and geometry bytes).
  Counts are the frustum-visible meshes; draw calls and triangles are both eyes (three draws each view). "All passes" adds every render call in the frame (a reflection or a screen drawn into its own target is one more whole draw of the scene; the diagnostics panel counted only the biggest render).
  `--quality low|high` runs the page at either quality (a touch device gets `low`: `(hover: none) and (pointer: coarse)`; whether the Aura matches is not known), `--xrperf off|refl,cheap,merge,vial,light` switches the changes below for before and after runs in one build.
* `tools/xr_closeups.py`: the head put 0.40 m from seven things, and the three lighting views in AR and VR, in a 3840 x 1200 window (1920 x 1200 an eye).
* `tools/xr_lod_check.py`: now also audits every simplified part's normals (it fails with the repair switched off), compares the simplified and full stopper in the picture, and checks the vial level of detail.

## What binds: the baseline

Hypothesis in the brief: draw calls and shader programs limit first on a phone-class CPU. Result, with the limits above: **CPU (the main thread: draw calls, per-mesh work, program count) is the most likely constraint; the GPU (triangles, fill) second; memory third; loading only at entry.**

* CPU. High quality, at the viewpoint nearest the owner's panel report (head of bed): 3,800 draw calls and 1.9 M triangles per frame over 5 render passes, JS 42.6 ms at 1x and 357 ms with the CPU throttled 6x.
  The panel's 889 calls and 469 k triangles were the biggest render only. Quality low (what a touch device gets): 816 calls, 574 k triangles, 150 programs, 7.4 ms at 1x and 55 ms at 6x: still about 4 to 5 frames of a 72 Hz budget (13.9 ms) if the Aura's CPU is 6x slower, about 2.5 if 4x
  (37.4 ms measured at 4x). Switching groups off at 6x: the groups with the most meshes cost most per frame, not those with the most triangles (airway instruments 31 meshes, monitoring leads 43, panels 27, back table and Mayo stand 94 meshes cost 4 to 14 ms each at 6x; the patient's 78 k triangles cost nothing measurable: tools/xr_profile.py output `profile-before-low.md`).
* GPU. On this Mac the wait for the GPU after the last submit (a 1 x 1 `readPixels`) was 3 to 7 ms with 0.5 to 0.9 M triangles (both eyes), up to 30 ms in some runs while other helpers were rendering: not a measurement of an Adreno. Triangles are 0.5 to 0.9 M at the working viewpoints and 1.5 M at the room overview on low.
  Shadows cost nothing measurable (the sun's 4096 map is kept and only moving casters are redrawn; on low there are no casters in the room; `shadow map not redrawn` changed JS by less than the noise). Skinning (3 staff, 14 skinned meshes, 240 bones) is under 2 ms at 1x. No post-processing pass exists (tone mapping runs in each material's shader).
* Memory. 293 textures in the scene: about 1073.5 MB uncompressed (4 bytes a pixel, mips counted) of which a 4096 x 4096 lightmap is 64 MB and the marble and concrete 2048 sets (colour, normal, roughness) 21 MB each, uploaded for rooms not in view; geometry about 269.4 MB; JS heap 249 MB (high). Nothing here says what the Aura's browser lets a page use. Not reduced.
* Loading. Flat page to the case running: 13.8 s on this Mac, 207 requests, 45.7 MB, long tasks over 50 ms: 9 totalling 3.9 s (worst 1.4 s, the building's parse and first compile). Largest: institute.glb 10.5 MB, clinical.glb 4.9 MB, props.glb 3.6 MB, lightmap 2.6 MB. Enter-XR to first frames: about 1 s, with a 0.7 s long task on high (the glass conversion below removes most of it).

## The changes (one commit each; XR only; all switchable with `?xrperf=`)

1. **The pool's planar reflection** (`js/xr_perf.js`, commit 47b15ab). On high and medium the courtyard pool is a three.js Reflector that draws the whole scene again from the mirrored viewpoint for each eye whenever it is in the combined frustum. In the OR it is 25 m behind the walls, but facing +z (the head of the bed faces it) put it in the frustum
   even with the building hidden: 4 extra full renders a frame. Hidden for the session unless the room can see the forecourt. Head of bed, high: 3,800 -> 1,486 calls, 1.9 M -> 0.98 M triangles, JS 42.6 -> 14.9 ms at 1x, 357 -> 131 ms at 6x. Nothing at the other viewpoints (the reflector was outside the frustum there). Does nothing on low (no reflector).
2. **Transmission glass drawn blended for the session** (`world.setXRCheap`, institute.js, commit 065675d). A transmissive material makes three draw the opaque scene again into its own picture, per view. Vials, syringe barrels, machine windows and masks are transmissive on high; the page already draws them blended on low (`clearCost`). On high: head of bed 1,486 -> 814 calls, JS 14.9 -> 7.8 ms (131 -> 66 at 6x); cart top 938 -> 554 calls, 9.9 -> 6.1 ms; overview 2,904 -> 1,608, 26 -> 13 ms. A visible change: see the close-ups. Programs go 262 -> 329 on high (both variants are compiled; long tasks in the 2.5 s after entry went from 22, 1.8 s in all, to 4, 0.8 s in all, in the same runs; the mechanism is not established). Nothing on low.
3. **Fixed furniture as fewer meshes** (`mergeStatic`, commit after it). Back table, Mayo stand, cabinets, stools, lights, carts, suction, op table: 357 meshes with 357 copies of materials become 52 meshes (same material signature: colour, numbers, every texture), copied once in the piece's own space; the originals are hidden and come back when the session ends. The machine, the monitor, the clock and anything transparent are not merged (animated or looked up by part). High, after 1 and 2: head of bed 814 -> 478 calls, 7.8 -> 6.0 ms (66 -> 47 at 6x); overview 1,608 -> 1,036, 12.8 -> 9.8 ms (93 -> 64). Low: head 816 -> 480 calls, 7.4 -> 5.3 ms. Triangles rise slightly (a merged mesh is culled as a whole): 574 k -> 593 k at the head of bed.
4. **Vials** (kit_drugs.js, commit 127ec16). 17 vials of 13,264 triangles (7,808 the glass) lie on the cart top. Beyond 0.75 m the glass is drawn simplified (the syringes' rule: full model within 0.6 m or with a held thing within 0.3 m). The cap is not simplified (at 10 % it was a dark jagged shape at 0.9 m). Cart top 856 k -> 625 k triangles (-27 %), overview -15 %. JS and the desktop GPU wait did not change within the noise: this only helps a triangle-bound GPU, which is unmeasured.
5. **Lighting in AR** (commit 17844f2): see below. No cost: one uniform and the exposure number.

### Before and after, quality high (the page default on this Mac)


**head of bed**

| state | draw calls, all passes | triangles | programs | JS ms 1x | JS ms 6x | frame ms 6x |
|---|---|---|---|---|---|---|
| before (all four off) | 3800 | 1,901,039 | 276 | 42.6 | 357.2 | 376.1 |
| pool reflection hidden | 1486 | 981,204 | 262 | 14.9 | 131 | 148.3 |
| + glass drawn blended | 814 | 574,466 | 329 | 7.8 | 65.6 | 79.1 |
| + furniture merged | 478 | 593,066 | 329 | 6 | 46.6 | 56.6 |
| + vials simplified | 478 | 593,066 | 329 | 5.9 | 47.8 | 59.4 |

**at the machine**

| state | draw calls, all passes | triangles | programs | JS ms 1x | JS ms 6x | frame ms 6x |
|---|---|---|---|---|---|---|
| before (all four off) | 678 | 949,760 | 276 | 6.7 | 64.8 | 75.3 |
| pool reflection hidden | 678 | 949,760 | 262 | 7.4 | 75.2 | 96.5 |
| + glass drawn blended | 384 | 484,968 | 329 | 5.1 | 43.7 | 54.9 |
| + furniture merged | 346 | 484,968 | 329 | 4.8 | 40.7 | 51.7 |
| + vials simplified | 346 | 484,968 | 329 | 4.3 | 42.6 | 55.3 |

**at the cart top**

| state | draw calls, all passes | triangles | programs | JS ms 1x | JS ms 6x | frame ms 6x |
|---|---|---|---|---|---|---|
| before (all four off) | 938 | 1,392,316 | 276 | 9.5 | 80.3 | 91.6 |
| pool reflection hidden | 938 | 1,392,316 | 262 | 9.9 | 88.4 | 105.3 |
| + glass drawn blended | 554 | 856,404 | 329 | 6.1 | 47.3 | 59.3 |
| + furniture merged | 516 | 856,404 | 329 | 5.9 | 51.5 | 63.1 |
| + vials simplified | 516 | 625,454 | 329 | 5.6 | 50.2 | 64.2 |

**room overview**

| state | draw calls, all passes | triangles | programs | JS ms 1x | JS ms 6x | frame ms 6x |
|---|---|---|---|---|---|---|
| before (all four off) | 2904 | 2,569,492 | 276 | 25.7 | 195.3 | 205.4 |
| pool reflection hidden | 2904 | 2,569,492 | 262 | 26.3 | 216.5 | 231.3 |
| + glass drawn blended | 1608 | 1,528,200 | 329 | 12.8 | 93.1 | 104.1 |
| + furniture merged | 1036 | 1,528,200 | 329 | 9.8 | 64.3 | 72.1 |
| + vials simplified | 1036 | 1,297,250 | 329 | 9.3 | 79.4 | 94.5 |

**head of bed, head down 43 deg**

| state | draw calls, all passes | triangles | programs | JS ms 1x | JS ms 6x | frame ms 6x |
|---|---|---|---|---|---|---|
| before (all four off) | 4840 | 3,774,055 | 276 | 47.2 | 422.5 | 441.3 |
| pool reflection hidden | 1304 | 1,182,180 | 262 | 13.3 | 109.2 | 125.9 |
| + glass drawn blended | 724 | 675,078 | 329 | 7.5 | 58.2 | 70.8 |
| + furniture merged | 464 | 700,422 | 329 | 5.7 | 30.7 | 37.3 |
| + vials simplified | 464 | 700,422 | 329 | 5.6 | 51.2 | 65.7 |

### Before and after, quality low (what a touch device is given)


**head of bed**

| state | draw calls, all passes | triangles | programs | JS ms 1x | JS ms 6x | frame ms 6x |
|---|---|---|---|---|---|---|
| before (all off) | 816 | 574,470 | 150 | 7.4 | 55.4 | 64.7 |
| furniture merged (the others do nothing on low) | 480 | 593,070 | 153 | 5.3 | 47.3 | 58.4 |
| + vials simplified | 480 | 593,070 | 153 | 5.6 | 46.9 | 55.8 |

**at the machine**

| state | draw calls, all passes | triangles | programs | JS ms 1x | JS ms 6x | frame ms 6x |
|---|---|---|---|---|---|---|
| before (all off) | 384 | 484,968 | 150 | 4.6 | 37.4 | 47.3 |
| furniture merged (the others do nothing on low) | 346 | 484,968 | 153 | 4.2 | 36.7 | 46.2 |
| + vials simplified | 346 | 484,968 | 153 | 4.3 | 40.5 | 50.1 |

**at the cart top**

| state | draw calls, all passes | triangles | programs | JS ms 1x | JS ms 6x | frame ms 6x |
|---|---|---|---|---|---|---|
| before (all off) | 554 | 856,404 | 150 | 5.8 | 44.2 | 54.7 |
| furniture merged (the others do nothing on low) | 516 | 856,404 | 153 | 5.6 | 48.8 | 60 |
| + vials simplified | 516 | 625,454 | 153 | 5.6 | 49.4 | 61.5 |

**room overview**

| state | draw calls, all passes | triangles | programs | JS ms 1x | JS ms 6x | frame ms 6x |
|---|---|---|---|---|---|---|
| before (all off) | 1608 | 1,528,200 | 150 | 11.7 | 87.3 | 97.7 |
| furniture merged (the others do nothing on low) | 1036 | 1,528,200 | 153 | 9.2 | 72.6 | 84.7 |
| + vials simplified | 1036 | 1,297,250 | 153 | 8.3 | 82.7 | 96.2 |

**head of bed, head down 43 deg**

| state | draw calls, all passes | triangles | programs | JS ms 1x | JS ms 6x | frame ms 6x |
|---|---|---|---|---|---|---|
| before (all off) | 726 | 675,082 | 150 | 7 | 52.5 | 61.7 |
| furniture merged (the others do nothing on low) | 466 | 700,426 | 153 | 5.7 | 41.1 | 51.3 |
| + vials simplified | 466 | 700,426 | 153 | 5 | 51.2 | 63.4 |

Not changed (measured as candidates, not worth it or not safe in the time): shadow casting (none in the room's visible equipment; the sun map is kept); the machine (69 meshes, 69 material copies of 19 distinct parameter sets in the file; interactive parts are looked up by material and animated, so it is not merged: 173 draws a view, the biggest single piece left);
texture downsizing or an atlas (memory is unmeasured on a device; the biggest textures belong to rooms not in view); instancing vials (they differ by label texture and liquid); staff LOD (3 staff, 14 meshes, under 1 ms); frustum and distance culling (three already culls by mesh and the table counts only what is in the frustum; the room's other-room furniture is already hidden in AR).

## Close-up detail at working distance (0.40 m, 1920 x 1200 an eye), before (all four changes off) and after

Crops: `close-before2-*.jpg` (all four draw-cost changes off) and `close-after2-*.jpg`, 720 x 405, left eye. A line each, from looking at the pictures:
* Drug label on a vial: the drug name, "real product" note and coloured band read in both; the glass is now see-through (blended) instead of refracting. Readable after.
* Syringe graduations: NOT demonstrated. The tool's crop missed the syringe (it showed the patient's abdomen in both runs); a separate capture (`syringe-near-cmp.png`, about 0.8 m from the bench, off | on) shows the barrels, caps and stoppers alike before and after, but the tick marks are not readable in either at that size. The graduation mesh (`ink_scale`, 40 triangles) is never simplified or merged and the full model is used within 0.6 m; the barrel is drawn blended (more transparent) after. A reading at 0.4 m with a filled syringe is still to be done.
* Laryngoscope blade tip: the blade, light window and handle read the same; the patient's head near it shows a translucent patch where the mask is now blended.
* Tube tip and cuff: the black tube was a dark line before; blended and brighter it shows its depth marks. The cuff reads in both.
* Vaporizer dial: the Sevoflurane text and scale read in both; brighter after.
* Ventilator panel: identical (the panel is not tone mapped).
* Monitor numbers: the screen at 0.4 m reads the same in both ("not connected": no sensor was on in the profile case).
Mean brightness of the drawn pixels in each crop rose by 3 to 29 % (`legibility-stats.json`); no crop got darker.

## The stopper dots

Cause: SimplifyModifier adds the normals of the vertices it collapses (`v.normal.add(u.normal)`), so on parts with sharp rims a few surviving vertices end with a normal that points into the part. The rubber stopper is dark (albedo 0.2), so those vertices are black dots.
Measured on syringe_10ml at 10 % (vertices whose normal opposes the average of their faces): the stopper 3 of 187, the barrel 1 of 522, the plunger's second mesh 0; 22 over the 14 simplified parts (29 over 13 parts with the current keep ratios and the repair off, as the check counts). The plunger also came out as loose fragments (85 triangles from 2,904 with 184 vertices).
Fix (kit_drugs.js): the normals are repaired from the faces after simplifying (a vertex whose normal disagrees with the faces by more than about 72 degrees takes the face average), and the plunger and stopper keep 30 % instead of 10 %.
Assertions (tools/xr_lod_check.py, 9 of 9): no simplified part has an inverted or weak normal; with the repair switched off the same audit finds 29 bad vertices (so it can fail); the simplified stopper's 96 x 96 crop has under 2 % of pixels darker than the full model's by more than 0.15. The pixel comparison is weak (the crop is mostly the emulator's black background and it passed with the repair off); the normal audit is the assertion that catches the defect.
`lod-stopper-*.png` and `vial-*.png`: the pictures.

## Lighting

Why the room is near-black in AR: **by design, plus the emulator.** In AR `js/xr.js` hides the building (walls, floor, ceiling, other rooms' furniture, `roomHidden`) and draws no sky, so the real room is the background. IWER composites with alpha blend over black, so the region shows as near-black here; on a device it is the real room (or, on an additive optical display such as the one the Aura may use, nothing: black cannot be drawn).
In VR the shell is drawn (`light-before-vr-*.jpg`: mean luminance 0.35 to 0.43). The equipment and staff are lit by the probes and the OR's two lamps (js/institute.js; the OR's exposure is the lowest of the rooms, 0.6); they were not near-black in this emulation at high quality: the machine, the cart, the patient and the surgeon read; the nurse behind the table and the circulator's scrubs look dim in the pictures. I did not reproduce "dark silhouettes".
What is drawn in AR, decided: the equipment, patient, staff, panels and the floor discs, and NOT the building (the real room shows through). In VR everything is drawn (the building is lit by its baked light map).
Change: in AR only, the probes' ambient light on things that move is x2.0 and the exposure x1.15 (`world.xrLift`, a uniform and a number: no lights added, no pass, programs unchanged). Equipment and people drawn brighter without lamps; the cost is zero.
Drawn-pixel mean luminance (pixels above 0.07), before -> after: head of bed 0.469 -> 0.538, machine 0.484 -> 0.55, cart 0.565 -> 0.671; VR unchanged. Pictures: `light-before-*.jpg` and `light-after-*.jpg`, AR and VR, head of bed, machine, cart.
Unverified: whether it is enough on an optical see-through display; the values (2.0, 1.15) are engineering assumptions for the owner's eyes. A hemisphere or extra directional light was not added: the shader's lights are part of every program (adding one recompiles all 150 to 330).

## What the device log must show

The diagnostics panel (Numbers page) and the exported log now also give render passes a frame and the page quality (`js/xr_diag.js`; samples carry `passes`; the session-start event carries `quality` and the draw-cost state).
* Page quality and passes first. `quality low` and 1 pass: the reflector and transmission findings do not apply (those are the high-quality costs); `quality high or medium` with more than 1 pass: they do.
* CPU-bound (my conclusion): "CPU per frame" mean close to or above the frame interval (13.9 ms at 72 Hz), "Draw submit" a large part of it, draw calls in the hundreds with programs over 150, and the fps not rising when the developer-mode scale factor is lowered. Expect the emulated 6x numbers (head of bed low: 55 ms before, 47 after) as the order of magnitude only.
* GPU-bound (my second): "CPU per frame" well under the frame interval, fps below target, and fps rising when the scale factor is lowered (Display page presets) or foveation raised; GPU frame time if the timer query is exposed (probably not: the log says why).
* Memory: "JS heap" near its limit, a rising geometry/texture count, long stalls (`stall` events list what was loading), or a lost context. Loading: `longtask` and `stall` events at entry only, `Enter` to first frames in the log.
* Overturned if: passes are 1 and calls under 500 with CPU per frame under 5 ms and still below target fps (then the GPU or the compositor, not this page's CPU), or fps is already at target (nothing to fix).

## Not done, unverified

Nothing here ran on a device. The throttled numbers approximate nothing but a slower main thread. The machine's 69 meshes, texture memory (1 GB estimated), the 14 s load, and the Aura's quality setting are open. The merge keeps hidden originals (memory is not reduced). Vial and syringe LOD change nothing for the CPU. The AR lift is a guess for the owner's eyes.

# Second pass (8 Dec 2026, after the merge to pilot/integration)

Evidence: `review/x2-20261208/perf2/` (JSON and tables per run, `after3` close-ups) and `perf/lod-syringe-0.40m-graduations.png`. Same limits as above: emulated, noisy (10 to 20 %), no device.

## 1. Syringe graduations

What the model has: each syringe GLB carries a printed scale of its own, a 40-triangle curved strip on top of the barrel (`ink_scale_<n>ml`) with a 1024-pixel texture of ticks and whole-mL numbers (3 mL: 200 x 1024, 10 mL: 230 x 1024), the full scale 61 mm for 10 mL = the model's own `travel_m_per_mL` x capacity. The digits are about 2.4 mm tall: at 0.40 m that is 0.34 degrees, 7 pixels at the working guess of 20 px/degree, and they were not readable in the 0.40 m captures.
Change (kit_drugs.js `bigScale`, `gradeRow`; XR only; the flat page keeps the model's texture): in a session the same strip gets a generated canvas texture, 30 px per mm along the barrel, with the same zero (the stopper's front ring when the plunger is fully in) and full scale (capacity x travel from the model's metadata: uniform, nothing invented), ticks every 0.1 mL (3 mL), 0.2 mL (5 and 10 mL), 1 mL (20 mL), a number each mL (each 2 mL on the 20 mL), digits 4.5 mm = 0.64 degrees = 12.9 px at 0.40 m at 20 px/deg. Engineering assumptions, needs faculty review: the tick steps, the numbering, the zero at the ring. Only used while a session runs, for every syringe (4 canvases of about 3 MB); the 40-triangle strip is never simplified, so near and far syringes both keep it, and the label mesh is untouched.
Assertions (tools/xr_lod_check.py, now 12): the reading at the stopper, taken from the drawn tick pixels and the strip's own geometry, equals the volume in the record within one graduation for the 20, 5 and 3 mL syringes drawn in the test; the digits are at least 12 px at 0.40 m at 20 px/deg; a 0.40 m capture frames a syringe (`lod-syringe-0.40m-graduations.png`, taken from above). Not verified by a person: that the numbers read in the picture (they are small at this size, 0.40 m is about 16.6 px/deg in this emulator, the device's own px/deg is for its diagnostics panel).

## 2. The machine and the many-mesh groups

Per file the machine is 20 meshes; the 69 at run time are the controls model (knobs, dials, 6 flow bobbins, APL, bag/vent, flush, bellows, reservoir bag), which hands touch and turn. Only what nothing looks up or moves is merged now: the six flow tubes' chrome and scale inks and a few dark plastic parts (6 meshes become 1). Measured: no change at the machine viewpoint within the noise (358 calls against 346 before the change; 4.8 against 4.3 ms). The machine's remaining draws are the interactive parts and the body; merging them would break `or_machine_check`, so it is not done.
The leads, probes, airway items and panels are held, placed or redrawn by hands and are not merged. Material de-duplication was measured, not done: sharing identical materials inside a piece changes only state switches, the lights' per-piece uniforms differ between pieces, and a wrong share would change what a hand-touched part looks like; the saving is below what the noise hides.

## 3. Texture memory (estimated resident GPU bytes in AR: 4 bytes a pixel, mips x4/3; three's `properties` says which are uploaded)

| state (quality high) | resident textures | estimated MB |
|---|---|---|
| before (xrperf off) | 293 | 1085 |
| with the cap and the freeing | 172 | 434 |
Quality low: 292 textures, 1029 MB -> 171, 430 MB.
What changed (`xr_perf.js`): the GPU copies of textures only hidden things use (the building's 4096 light map and surfaces in AR, other rooms' furniture) are freed 2.5 s after entry (about 600 MB: three uploads them again if the thing is shown); ordinary image textures above 1024 px used by visible things are redrawn at 1024 and uploaded again (4 every 60 ms; doing all in one go was a 3.3 s task at entry, measured, and is why it is now spread), saving about 100 MB. Never touched: labels, scales, screens, signs, skin, teeth, eyes, hair, airway and larynx textures, canvas, data and compressed textures, panels. Both are undone at the end of the session. Close-ups after (`close-after3-*`) look the same as `close-after2-*` (drug label, blade, tube and cuff, dial, ventilator panel and monitor; drawn-pixel mean luminance of the dial, panel and monitor identical to four digits).
Unverified: that 1 GB was ever a problem on the Aura; JS heap is unchanged (about 220 MB); the original images are kept in memory to restore.

## 4. Loading: the top five costs (flat page to case running 14 s, long tasks 4.5 s, this Mac)

From `world.loadLog` and Chrome's long-animation-frame attribution:
1. The case entry callback in `main.js` (the wipe's `change()`): one 1.4 s task at about 6.3 s with a 0.35 s render loop frame after it. Not split further here.
2. `level/props.glb`: 600 ms of parse (3.6 MB, 0.45 s task at 0.5 s and 0.66 s at 1.4 s in three's module).
3. The first shader compile and texture upload of every room: 620 ms, then a later compile 300 to 370 ms.
4. `level/clinical.glb` parse 150 ms; Draco decode 220 ms; four patient models 85 to 90 ms each.
5. Exhibit models fetched early (plexus 250 ms fetch, head and neck, figure) that no OR phase needs yet.
Done (cheap): the SimplifyModifier module and every simplified syringe and vial geometry are now made in idle time (one part each 200 ms from 6 s on) instead of in the frames after Enter XR; XR entry long tasks in the profile: 0.9 s in all (worst 0.35 s) with all changes. This runs on the flat page too, invisibly. Not done: splitting the case entry, deferring the exhibit models and the other bays' patients (a change to when things exist, outside my files).

## 5. Quality level

`main.js` sets `touch = matchMedia('(hover: none) and (pointer: coarse)').matches`; `institute.js` makes the quality `low` when touch, else `high`, unless a saved preference or `?q=` says otherwise (`high`: 4096 shadow map, 1024 reflection, glass refraction, 4096 light map; `low`: 1024 shadow map, no reflection, glass blended, 2048 light map, placed things cast no shadow). The Aura on Android with Chrome 158 will most likely report a coarse pointer with no hover and so get `low`, but a headset browser with a hand or controller pointer may report `hover: hover` and get `high`; the diagnostics now log it. XR does not depend on it: the pool is hidden (`xr_perf.js`, by room, not by quality) and the glass is drawn blended (`setXRCheap`) whichever quality the page has; the profile at quality high and at low give the same draw calls (500 against 502 at the head of bed). The shadow map size and light map follow the flag; the light map is freed in AR.

## Before and after, second pass (quality high, all changes of both passes; JS ms at 1x / 6x CPU throttle)

| viewpoint | state | calls (all passes) | JS ms 1x / 6x |
|---|---|---|---|
| head of bed | all off | 3921 | 44.3 / 382 |
| head of bed | all on | 500 | 6.4 / 55 |
| at the machine | all off | 722 | 7.2 / 76 |
| at the machine | all on | 358 | 4.6 / 45 |
| at the cart top | all off | 982 | 11.1 / 98 |
| at the cart top | all on | 538 | 6.2 / 49 |
Quality low, all on (no all-off run this pass; the first pass's off run: 816 calls, 7.4 / 55 at the head of bed): 502 calls, 5.8 / 54; machine 358 calls, 4.5 / 45.

## What to try next, by device-log pattern

1. Passes above 1 or calls in the thousands: a screen or reflection is drawn into its own target; find it (`renderer.info` per pass in `tools/xr_profile.py`), hide it in XR. Quality `high` on the device: set `low` for XR first.
2. CPU per frame near the frame interval, draw calls 400 to 600, fps unaffected by the scale factor: cut draws further. In order: the machine's interactive meshes as one mesh per touched part with shared materials (needs `or_machine` changes); the leads and probes (43 meshes) merged while nobody holds them; the 17 vials as one merged mesh until one is touched; the bay's other patients not loaded; hand and arm meshes.
3. CPU fine, fps below target, rising when the scale factor is lowered or foveation raised: GPU fill. In order: the scale factor and foveation presets (developer mode), then fewer transparent layers (blended glass, drape, panels' 15 transparent meshes), then triangles (patient 78 k, machine body 57 k, back-table pieces).
4. JS heap or texture count climbing, stalls listing assets, a lost context: memory. In order: lower TEX_CAP to 512 for ordinary textures, free the textures of the bays and the exhibits not in the case, compressed textures (KTX2) for the props.
5. Stalls only in the first 5 s: loading. In order: defer exhibit models and other bays' patients, split the case entry, warm shaders in slices.
6. fps already at target: stop; the AR lift (x2.0, x1.15) and the numbers on the syringe are then what the owner's eyes should judge.
