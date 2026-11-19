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
