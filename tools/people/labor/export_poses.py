"""labor/export_poses.py: the labor patient's body exactly as the game poses it (world/js/neuraxial_pose.js), written to JSON for the
Blender gown script (labor/gown.py).
     uv run --with playwright==1.65.2 python3 tools/people/labor/export_poses.py PORT ACCOUNT.json OUT.json
   Needs a server on PORT (the checkout or a pilot export). Nothing here changes the game.
In the frame of the figure's own glTF scene (lying rest: head toward -Z, face +Y, her left +X) it returns the skin's triangles, how
much of each point belongs to the arms, forearms and hands, legs, head and neck (from the skin weights), and the skin's points at
K+1 steps from the lying rest pose to each of the room's three poses (bone turns interpolated), with gravity, the mattress plane and
the joints in that frame."""
import sys, json, os
from playwright.sync_api import sync_playwright
PORT, ACC, OUT = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3]
WORLD = "window.__ov && __ov.world && __ov.places && __ov.neuraxial && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
JS = r"""
const THREE = await import('three'); const b = __ov.neuraxial.body(), K = 8;
const skins = []; b.root.traverse((o) => { if (o.isSkinnedMesh && /^skin_body/.test(o.name)) skins.push(o); }); const sk = skins[0];
const all = []; b.root.traverse((o) => { if (o.isSkinnedMesh) all.push(o); });
const bonesAll = []; b.root.traverse((o) => { if (o.isBone) bonesAll.push(o); });
const snap = () => bonesAll.map((x) => [x.quaternion.clone(), x.position.clone()]);
let scene = sk.parent; while (scene.parent && scene.parent !== b.root) scene = scene.parent;
const toScene = () => { b.tilt.updateMatrixWorld(true); return new THREE.Matrix4().copy(scene.matrixWorld).invert(); };
const verts = (inv) => { b.tilt.updateMatrixWorld(true); for (const s of all) s.skeleton.update(); const n = sk.geometry.attributes.position.count, out = new Array(n * 3), p = new THREE.Vector3(); for (let i = 0; i < n; i += 1) { sk.getVertexPosition(i, p); p.applyMatrix4(sk.matrixWorld).applyMatrix4(inv); out[i * 3] = +p.x.toFixed(5); out[i * 3 + 1] = +p.y.toFixed(5); out[i * 3 + 2] = +p.z.toFixed(5); } return out; };
const J = ['neck01', 'neck02', 'head', 'spine01', 'spine03', 'spine05', 'clavicle.L', 'clavicle.R', 'upperarm01.L', 'upperarm01.R', 'lowerarm01.L', 'lowerarm01.R', 'wrist.L', 'wrist.R', 'upperleg01.L', 'upperleg01.R', 'lowerleg01.L', 'lowerleg01.R', 'foot.L', 'foot.R', 'root'];
const joints = (inv) => Object.fromEntries(J.filter((n) => b.bone(n)).map((n) => [n, b.bone(n).getWorldPosition(new THREE.Vector3()).applyMatrix4(inv).toArray().map((v) => +v.toFixed(5))]));
const names = sk.skeleton.bones.map((x) => x.name), si = sk.geometry.attributes.skinIndex, sw = sk.geometry.attributes.skinWeight, n = si.count;
const headBones = new Set(); { const h = b.bone('head'); h.traverse((o) => headBones.add(o.name)); }
const cls = { arm: /^(upperarm|lowerarm|wrist|finger|metacarpal)/, fore: /^(lowerarm|wrist|finger|metacarpal)/, leg: /^(upperleg|lowerleg|foot|toe)/, neck: /^neck/ }, W = { arm: new Array(n).fill(0), fore: new Array(n).fill(0), leg: new Array(n).fill(0), neck: new Array(n).fill(0), head: new Array(n).fill(0), left: new Array(n).fill(0) };
for (let v = 0; v < n; v += 1) for (let j = 0; j < 4; j += 1) { const nm = names[si.getComponent(v, j)], w = sw.getComponent(v, j); if (!w) continue; for (const k of ['arm', 'fore', 'leg', 'neck']) if (cls[k].test(nm)) W[k][v] += w; if (headBones.has(nm)) W.head[v] += w; if (/L$/.test(nm) && cls.arm.test(nm)) W.left[v] += w; }
for (const k of Object.keys(W)) W[k] = W[k].map((v) => +v.toFixed(3));
const out = { figure: b.figure, mesh: { name: sk.name, index: Array.from(sk.geometry.index.array), count: n, weights: W }, poses: {} };
b.set('supine', -1); sk.skeleton.pose(); scene.updateMatrixWorld(true); const rest = snap(); out.rest = joints(toScene());
for (const pose of ['supine', 'sitting', 'lateral']) {
  b.set(pose, -1); const tgt = snap(), inv = toScene(), q = new THREE.Quaternion(); scene.getWorldQuaternion(q); const g = new THREE.Vector3(0, -1, 0).applyQuaternion(q.clone().invert());
  const top = b.mattressTop, mp = new THREE.Vector3(b.tilt.position.x, top, b.tilt.position.z).applyMatrix4(inv), mn = new THREE.Vector3(0, 1, 0).applyQuaternion(q.clone().invert());
  const J1 = joints(inv), frames = [];
  for (let k = 0; k <= K; k += 1) { const f = k / K; bonesAll.forEach((x, i) => { x.quaternion.copy(rest[i][0]).slerp(tgt[i][0], f); x.position.copy(rest[i][1]).lerp(tgt[i][1], f); }); frames.push(verts(inv)); }
  bonesAll.forEach((x, i) => { x.quaternion.copy(tgt[i][0]); x.position.copy(tgt[i][1]); });
  out.poses[pose] = { gravity: g.toArray(), mattress: { point: mp.toArray(), normal: mn.toArray() }, joints: J1, frames };
}
b.set('supine', -1);
return out;
"""
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": 1280, "height": 720}, service_workers="block").new_page()
    pg.goto(f"http://127.0.0.1:{PORT}/world/blank.html"); pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'coat', colour: 'asmade' }; s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC["username"], ACC["password"]])
    pg.goto(f"http://127.0.0.1:{PORT}/world/?go=labor"); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_timeout(2000)
    pg.locator('#wPlace [data-a="start"][data-arg="labor"]').first.click(); pg.wait_for_function("__ov.neuraxial.case && __ov.neuraxial.body()", timeout=90000); pg.wait_for_timeout(1000)
    res = pg.evaluate("async () => {" + JS + "}")
    assert res["figure"] == "dalia", "the labor room's body is not the labor patient: " + str(res["figure"])
    json.dump(res, open(OUT, 'w')); print({k: len(v['frames']) for k, v in res['poses'].items()}, res['mesh']['count'], 'points', {k: [round(x, 3) for x in v['gravity']] for k, v in res['poses'].items()})
    b.close()
