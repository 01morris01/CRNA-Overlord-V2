// r3/export_poses.js: run inside the game page (tools/people/hero/r3/export_poses.py does it). For the posed body of the regional
// rooms (world/js/neuraxial_pose.js) it returns, in the frame of the figure's own glTF scene (head toward -Z, face +Y, left +X in the
// lying rest): the triangles of skin_body and skin_head, and their vertex positions at K+1 steps from lying flat to each pose (bone
// turns interpolated), with gravity, the mattress plane and some joints in that frame. The Blender script r3/gown.py simulates the
// gown on these. Nothing here changes the game.
const THREE = await import('three'); const b = __ov.neuraxial.body(), K = 8;
const skins = []; b.root.traverse((o) => { if (o.isSkinnedMesh && /^(skin_body|skin_head|gown)/.test(o.name)) skins.push(o); }); skins.sort((a, c) => a.name.localeCompare(c.name));
const bonesAll = []; b.root.traverse((o) => { if (o.isBone) bonesAll.push(o); });
const snap = () => bonesAll.map((x) => [x.quaternion.clone(), x.position.clone()]);
let scene = skins[0].parent; while (scene.parent && scene.parent !== b.root) scene = scene.parent;      // the glTF scene under root
const toScene = () => { b.tilt.updateMatrixWorld(true); return new THREE.Matrix4().copy(scene.matrixWorld).invert(); };
const verts = (inv) => { b.tilt.updateMatrixWorld(true); return skins.map((sk) => { const n = sk.geometry.attributes.position.count, out = new Float32Array(n * 3), p = new THREE.Vector3(); for (const s of skins) s.skeleton.update(); for (let i = 0; i < n; i += 1) { sk.getVertexPosition(i, p); p.applyMatrix4(sk.matrixWorld).applyMatrix4(inv); out[i * 3] = p.x; out[i * 3 + 1] = p.y; out[i * 3 + 2] = p.z; } return Array.from(out, (v) => +v.toFixed(5)); }); };
const J = ['neck01', 'neck02', 'head', 'spine01', 'spine03', 'spine05', 'clavicle.L', 'clavicle.R', 'upperarm01.L', 'upperarm01.R', 'lowerarm01.L', 'lowerarm01.R', 'wrist.L', 'wrist.R', 'upperleg01.L', 'upperleg01.R', 'lowerleg01.L', 'lowerleg01.R', 'root', 'pelvis.L', 'pelvis.R'];
const joints = (inv) => Object.fromEntries(J.filter((n) => b.bone(n)).map((n) => [n, b.bone(n).getWorldPosition(new THREE.Vector3()).applyMatrix4(inv).toArray().map((v) => +v.toFixed(5))]));
const out = { meshes: skins.map((sk) => ({ name: sk.name, index: Array.from(sk.geometry.index.array), count: sk.geometry.attributes.position.count, uv: sk.geometry.attributes.uv ? Array.from(sk.geometry.attributes.uv.array, (v) => +v.toFixed(5)) : null })), poses: {} };
b.set('supine', -1); const flat = snap();
for (const pose of ['supine', 'sitting', 'lateral']) {
  b.set(pose, -1); const tgt = snap(), inv = toScene(), q = new THREE.Quaternion(); scene.getWorldQuaternion(q); const g = new THREE.Vector3(0, -1, 0).applyQuaternion(q.clone().invert());
  const top = b.mattressTop, mp = new THREE.Vector3(b.tilt.position.x, top, b.tilt.position.z).applyMatrix4(inv), mn = new THREE.Vector3(0, 1, 0).applyQuaternion(q.clone().invert());
  const J1 = joints(inv), frames = [];
  for (let k = 0; k <= K; k += 1) { const f = k / K; bonesAll.forEach((x, i) => { x.quaternion.copy(flat[i][0]).slerp(tgt[i][0], f); x.position.copy(flat[i][1]).lerp(tgt[i][1], f); }); frames.push(verts(inv)); }
  bonesAll.forEach((x, i) => { x.quaternion.copy(tgt[i][0]); x.position.copy(tgt[i][1]); });
  out.poses[pose] = { gravity: g.toArray(), mattress: { point: mp.toArray(), normal: mn.toArray() }, joints: J1, frames };
}
b.set('supine', -1);
return out;
