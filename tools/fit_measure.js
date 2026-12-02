/* fit_measure.js: what is where, measured in the running game against the figure and the table (read by tools/or_ecg_check.py
   and evaluated in the page). Owner, 1 Dec 2026: "it looks like the mask and tubing is going through the patient or under them";
   "The ECG leads are not on the patient but on top of the gown."

   A point is INSIDE the patient when it is below the figure's drawn surface seen from above and above its surface seen from below
   (so a wire lying beside an arm, under its overhang, is not counted). "Skin" is every drawn mesh of the figure whose material's
   name begins with skin; "cloth" is everything else of the figure that is drawn (gown, sheet, folded gown, towel).
   Returns: mask, circuitEnd, limb_inspiratory, limb_expiratory, bedsideCables[] (each: points measured, how many inside the
   patient and how deep, how many below the table's top), leads{} (each electrode: distance from the pad's center to the skin
   along the pad's own axis, the same at six points of its rim, what cloth lies over it), wires{} (inside the patient, inside the
   resting mask's box, how far the wire hangs below the straight line between its ends), clamp, toast. */
async () => { const THREE = await import('three'); const w = __ov.world, sc = w.scene, P = __ov.periop, ray = new THREE.Raycaster(), D = new THREE.Vector3(0, -1, 0), U = new THREE.Vector3(0, 1, 0);
  const proot = P.case ? (P.kits.find((k) => k.name === "orEcg").patientRoot || null) : null;
  const shown = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
  const pat = [], skin = [], cloth = []; proot.traverse((o) => { if (!o.isMesh || !shown(o)) return; for (let q = o; q && q !== proot; q = q.parent) if (/lead_|tracheal|mask|probe|cuff|laryngoscope|syringe|circuit|iv_/i.test(q.name)) return; const mn = (o.material && o.material.name) || ''; if (/hair|lash|brow|eye|teeth|tongue/i.test(o.name + ' ' + mn)) return; pat.push(o); if (/^skin/i.test(mn)) skin.push(o); else cloth.push(o); });
  const table = []; sc.getObjectByName('eq_op_table').traverse((o) => { if (o.isMesh) table.push(o); });
  const top = (list, x, z) => { ray.set(new THREE.Vector3(x, 2.5, z), D); ray.near = 0; ray.far = 3; const h = ray.intersectObjects(list, false)[0]; return h ? h.point.y : null; };
  const bottom = (list, x, z) => { ray.set(new THREE.Vector3(x, 0.3, z), U); ray.near = 0; ray.far = 3; const h = ray.intersectObjects(list, false)[0]; return h ? h.point.y : null; };
  const verts = (root, every = 1) => { const out = []; root.updateWorldMatrix(true, true); root.traverse((o) => { if (!o.isMesh || !o.geometry.attributes.position || !shown(o)) return; const a = o.geometry.attributes.position; for (let i = 0; i < a.count; i += every) out.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld)); }); return out; };
  /** For a set of points: how many lie under the patient's drawn surface (and how deep), how many below the table's top, the least clearance to the patient's surface seen from above. */
  const fit = (pts, tol = 0.002) => { let under = 0, deep = 0, below = 0, low = 0, over = 0, where = null; for (const v of pts) { const pt = top(pat, v.x, v.z), tt = top(table, v.x, v.z); if (pt != null && v.y < pt - tol && v.y > (tt ?? 0.5) - 0.02) { const pb = bottom(pat, v.x, v.z); if (pb == null || v.y > pb + tol) { under++; const dd = Math.min(pt - v.y, pb == null ? 9 : v.y - pb); if (dd > deep) { deep = dd; where = [v.x, v.y, v.z, pt].map((q) => +q.toFixed(3)); } } } if (tt != null) { over++; if (v.y < tt - tol) { below++; low = Math.max(low, tt - v.y); } } }
    return { n: pts.length, underPatient: under, where, deepestMm: +(deep * 1000).toFixed(1), belowTable: below, lowestMm: +(low * 1000).toFixed(1), overTable: over }; };
  const out = { bare: !!(P.case && proot), patientMeshes: pat.map((o) => o.name), cloth: cloth.map((o) => o.name) };
  const mask = sc.getObjectByName('face_mask'); if (mask) { const mv = verts(mask, 3), b = new THREE.Box3().setFromPoints(mv); out.mask = { ...fit(mv), box: [b.min.toArray().map((v) => +v.toFixed(3)), b.max.toArray().map((v) => +v.toFixed(3))] }; }
  const ce = sc.getObjectByName('circuit_end'); if (ce) out.circuitEnd = fit(verts(ce, 3));
  for (const n of ['limb_inspiratory', 'limb_expiratory']) { const o = sc.getObjectByName(n); if (o) out[n] = fit(verts(o, 2)); }
  const bc = sc.getObjectByName('bedside_cables'); if (bc) out.bedsideCables = bc.children.map((c) => fit(verts(c, 2)));
  const eroot = sc.getObjectByName('ecg_leads'); out.leads = {}; out.wires = {};
  for (const l of ['RA', 'LA', 'RL', 'LL', 'V']) { let lead = null; sc.traverse((o) => { if (o.name === 'lead_' + l) lead = o; }); if (!lead) continue; lead.updateWorldMatrix(true, true); const c = lead.getWorldPosition(new THREE.Vector3()), n = new THREE.Vector3(0, 1, 0).applyQuaternion(lead.getWorldQuaternion(new THREE.Quaternion())).normalize();
    // the skin under the pad's center, along the pad's own axis; and what lies over the pad, looking out along that axis
    ray.set(c.clone().addScaledVector(n, 0.03), n.clone().negate()); ray.near = 0; ray.far = 0.08; const hs = ray.intersectObjects(skin, false)[0], hc = ray.intersectObjects(cloth, false)[0];
    ray.set(c.clone().addScaledVector(n, 0.004), n); ray.far = 0.06; const cov = ray.intersectObjects(cloth, false)[0];
    // the pad's rim: six points 1.7 cm out, each one's distance to the skin along the axis (a pad lying flat has them all near zero)
    const t1 = new THREE.Vector3().crossVectors(n, Math.abs(n.y) < 0.9 ? U : new THREE.Vector3(1, 0, 0)).normalize(), t2 = new THREE.Vector3().crossVectors(n, t1), rim = [];
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, o = c.clone().addScaledVector(t1, Math.cos(a) * 0.017).addScaledVector(t2, Math.sin(a) * 0.017).addScaledVector(n, 0.03); ray.set(o, n.clone().negate()); ray.far = 0.08; const h = ray.intersectObjects(skin, false)[0]; rim.push(h ? +((h.distance - 0.03) * 1000).toFixed(1) : null); }
    const sn = hs && hs.face ? hs.face.normal.clone().transformDirection(hs.object.matrixWorld) : null;
    out.leads[l] = { at: c.toArray().map((v) => +v.toFixed(3)), skinMm: hs ? +((hs.distance - 0.03) * 1000).toFixed(1) : null, onMesh: hs ? hs.object.name : null, clothBetweenMm: hc && (!hs || hc.distance < hs.distance) ? +((hs ? hs.distance - hc.distance : 0) * 1000).toFixed(1) : null, coveredBy: cov ? cov.object.name : null, rimMm: rim, upDeg: +(Math.acos(Math.min(1, n.y)) * 180 / Math.PI).toFixed(0), tiltDeg: sn ? +(Math.acos(Math.min(1, Math.abs(sn.dot(n)))) * 180 / Math.PI).toFixed(0) : null };
    const wm = eroot && eroot.getObjectByName('lead_wire_' + l); if (wm && wm.geometry.attributes.position) { const pts = verts(wm, 2), f = fit(pts, 0.003), mb = out.mask ? new THREE.Box3(new THREE.Vector3(...out.mask.box[0]), new THREE.Vector3(...out.mask.box[1])) : null; let len = 0; const cl = wm.userData.line || null;
      // slack: how far the wire's lowest free point hangs below the straight line between its ends, and how much of it rests on something
      let minGap = 9, rest = 0; for (const v of pts) { const pt = top(pat, v.x, v.z), tt = top(table, v.x, v.z), fl = Math.max(pt ?? -9, tt ?? -9); if (fl > -9) { const g = v.y - fl; minGap = Math.min(minGap, g); if (g < 0.012) rest++; } }
      out.wires[l] = { ...f, inMask: mb ? pts.filter((v) => mb.containsPoint(v)).length : 0, restingShare: +(rest / pts.length).toFixed(2), a: wm.userData.a.toArray().map((v) => +v.toFixed(3)), b: wm.userData.b.toArray().map((v) => +v.toFixed(3)), sagMm: (() => { const a = wm.userData.a, b = wm.userData.b; let s = 0; for (const v of pts) { const t = Math.max(0, Math.min(1, v.clone().sub(a).dot(b.clone().sub(a)) / b.clone().sub(a).lengthSq())), y = a.y + (b.y - a.y) * t; s = Math.max(s, y - v.y); } return +(s * 1000).toFixed(0); })() }; } }
  // the parking bar's clamp: how far its upper jaw is above the table's top where it lies on it
  const jaw = eroot && eroot.getObjectByName('bar_clamp'); if (jaw) { const b = new THREE.Box3().setFromObject(jaw), c = b.getCenter(new THREE.Vector3()), tt = top(table, c.x, c.z); out.clamp = { onTable: tt != null, gapMm: tt != null ? +((b.min.y - tt) * 1000).toFixed(1) : null }; }
  const toast = document.getElementById('wToast'); out.toast = toast && toast.classList.contains('on') ? toast.textContent : '';
  return out; }
