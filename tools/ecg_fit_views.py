"""ecg_fit_views.py: the same pictures of several patient figures on the operating table, for looking at before and after.

   uv run --with playwright --with pillow python tools/ecg_fit_views.py OUT ACCOUNT.json PORT TAG id [id ...]

For each figure (laid on the table by world/js/periop.js swapFigure, a call made for the checks): close on the neck and on
the left arm where the uncovered chest's skin meets the figure's own (leads still on the bar); then, with the five leads
on, from the patient's left, from above, low from the patient's right (how the towel and the sheet hang), from the head
end (the head on its support), and close on the chest electrode. Written as OUT/TAG-<id>-<view>.png at 1440x900.
Pictures only: nothing is measured here (tools/ecg_fit_sweep.py measures)."""
import base64, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from hands_drive import Session
from ecg_drive import ECG_ON

OUT, ACC, PORT, TAG = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3], sys.argv[4]; IDS = sys.argv[5:]; os.makedirs(OUT, exist_ok=True)
SHOT = """([eye, at, fov]) => { const w = __ov.world, c = w.camera.clone(); c.clearViewOffset && c.clearViewOffset(); c.fov = fov; c.aspect = w.renderer.domElement.width / w.renderer.domElement.height; c.near = 0.02; c.updateProjectionMatrix(); c.position.set(...eye); c.up.set(0,1,0); c.lookAt(...at); c.updateMatrixWorld(true); w.renderer.render(w.scene, c); return w.renderer.domElement.toDataURL('image/png'); }"""
# eye and target in meters from the table's center at its top (x toward the patient's left, z toward the feet), field of view
OFF = {"neck": ([0.30, 0.52, -0.42], [0.02, 0.17, -0.56], 30), "arm": ([0.62, 0.50, -0.02], [0.24, 0.10, -0.30], 30)}
ON = {"left": ([0.95, 0.62, 0.0], [0, 0.1, -0.35], 34), "above": ([0, 1.45, -0.32], [0, 0, -0.319], 36), "low-right": ([-1.05, 0.30, -0.05], [0, 0.14, -0.33], 30), "head-end": ([0.38, 0.42, -1.42], [0, 0.10, -0.72], 30), "v-close": ([0.52, 0.42, -0.02], [0.10, 0.20, -0.27], 26)}
with sync_playwright() as p:
    s = Session(p, PORT, ACC, "desktop", 1440, 900); s.open_case(); s.wait(1500); T = s.ev("__ov.periop.table.toArray()")
    def take(pid, views):
        for name, (eye, at, fov) in views.items():
            d = s.ev(SHOT, [[T[0] + eye[0], T[1] + eye[1], T[2] + eye[2]], [T[0] + at[0], T[1] + at[1], T[2] + at[2]], fov]); open(os.path.join(OUT, f"{TAG}-{pid}-{name}.png"), "wb").write(base64.b64decode(d.split(",")[1]))
    for pid in IDS:
        if not s.ev("async (id) => __ov.periop.swapFigure(id)", pid): print(pid, "no figure"); continue
        s.wait(900); take(pid, OFF); r = s.ev(ECG_ON); s.wait(1800); take(pid, ON); print(pid, "leads on" if r.get("ok") else r, s.errs[-1:], flush=True)
    s.b.close()
