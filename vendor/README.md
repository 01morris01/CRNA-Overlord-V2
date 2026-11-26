# Vendored dependencies

Every file here was copied from its CDN source so the world loads without an internet connection.
Versions are pinned; update manually and re-run `tools/offline_check.py` to verify.

| Path | Package | Version | Source | Licence |
|---|---|---|---|---|
| `three@0.170.0.module.js` | three | 0.170.0 | npm: `npm pack three@0.170.0` → `build/three.module.js` | MIT (see `three@0.170.0-LICENSE`) |
| `three@0.170.0/` | three (addons) | 0.170.0 | npm: `examples/jsm/` | MIT |
| `three@0.160.0.module.js` | three | 0.160.0 | npm: `npm pack three@0.160.0` → `build/three.module.js` | MIT (see `three@0.160.0-LICENSE`) |
| `three@0.160.0/` | three (addons) | 0.160.0 | npm: `examples/jsm/` | MIT |
| `mediapipe-tasks-vision@0.10.14/` | @mediapipe/tasks-vision | 0.10.14 | npm: `npm pack @mediapipe/tasks-vision@0.10.14` | Apache-2.0 |
| `mediapipe-models/face_landmarker/…/face_landmarker.task` | MediaPipe Face Landmarker model | float16/1 | https://storage.googleapis.com/mediapipe-models/ | Apache-2.0 |
| `mediapipe-models/hand_landmarker/…/hand_landmarker.task` | MediaPipe Hand Landmarker model | float16/1 | https://storage.googleapis.com/mediapipe-models/ | Apache-2.0 |
| `fonts/inter-tight.css`, `fonts/inter-tight-*.woff2` | Inter Tight font | v9 (Google Fonts 2026-11) | https://fonts.googleapis.com / https://fonts.gstatic.com | OFL-1.1 (SIL Open Font Licence) |
| `GLTFLoader.r128.js` | three (GLTFLoader) | r128 | legacy; kept for the classic app | MIT |
| `fonts/classic.css`, `fonts/antonio-*.woff2`, `fonts/bebas-neue-*.woff2`, `fonts/inter-latin*.woff2`, `fonts/jetbrains-mono-*.woff2` | Antonio, Bebas Neue, Inter, JetBrains Mono fonts | Google Fonts, fetched 2026-11-23, latin and latin-ext subsets | https://fonts.googleapis.com / https://fonts.gstatic.com (`tools/vendor_fetch.py`) | OFL-1.1 (`fonts/OFL-1.1.txt`, copyright lines in `fonts/NOTICE.md`) |
| `fonts/chart.css`, `fonts/source-sans-3-*.woff2`, `fonts/ibm-plex-mono-*.woff2` | Source Sans 3, IBM Plex Mono fonts | Google Fonts, fetched 2026-11-23, latin and latin-ext subsets | same | OFL-1.1 (same) |
| `three.r128.min.js` | three (global build, for the classic app's maps) | r128 | https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js | MIT (licence line at the top of the file) |
| `leaflet@1.9.4/` | Leaflet: script, stylesheet, five images | 1.9.4 | https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/ | BSD-2-Clause (`leaflet@1.9.4/LICENSE`) |

Used by `index.html` (classic app), `student.html` (Student Workstation) and `mock-or-day/ehr.html` (the chart). Not vendored:
PeerJS and the public STUN servers named in `ui/remoteLink.js`, which are fetched only when a student types an instructor's
room code to link two computers over the internet.

