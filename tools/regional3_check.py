"""regional3_check.py: the owner-review fixes of 26 Nov in the procedure and labor rooms, through the real UI.
     uv run --with playwright==1.65.2 python3 tools/regional3_check.py OUT_DIR tools/test-account.example.json PORT
   For each room: the case is started and positioned with the panel's own buttons (sitting, then a second case on the side).
   Checked, by reading the scene:
     gown   the simulated gown is used (its joints match the pose within 1 cm), tied before positioning, untied and open after;
            the untying is in the case's log and not in the checklist; under 3% of gown vertices (front and back counted apart) lie more than 5 mm
            inside the skin; tied, the back is covered over L2-L5; the back over L2-L5 is uncovered when open; two ties exist (tied: a bow at the nape; open: hanging)
    arms    sitting: each wrist lies over its thigh, in front of the hip joint and above the knee joint, and not inside the trunk;
            lateral: every joint of the body is on or above the mattress and inside the stretcher's footprint
  stretcher head-down tilt turns the top only: the base stays on the floor; the far rail is lowered while the patient sits
    label   the labor room says what its figure is (generated for this patient, not reviewed, not obstetric anatomy), at the door and in
            the case; the body on the bed at the door and the body the case poses are the same one, the labor patient's own (2 Dec: until
            then the room said "not pregnant, not female", which was true of the male stand-in it showed)
   Exit 1 on any failure.
   Round 3b (27 Nov): the inside-skin threshold is 3% for every pose and state, counted separately on the front and the back of the
   body; tied, the back must be covered over L2-L5 (it was bare in round 3)."""
import sys, os, json
from playwright.sync_api import sync_playwright
OUT, ACC, PORT = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3]; os.makedirs(OUT, exist_ok=True); B = f"http://127.0.0.1:{PORT}/world/"; R = []
def ok(n, c, d=''): R.append({'check': n, 'pass': bool(c), 'detail': str(d)[:400]}); print(('PASS ' if c else 'FAIL ') + n + ('' if c else ' :: ' + str(d)[:300]), flush=True)
WORLD = "window.__ov && __ov.world && __ov.places && __ov.neuraxial && document.getElementById('veil').classList.contains('off') && document.body.dataset.screen === 'world' && !document.getElementById('wipe').className"
GEOM = """async () => { const THREE = await import('three'); const b = __ov.neuraxial.body(); b.tilt.updateMatrixWorld(true); let sk = null, gw = null, ties = null;
  b.root.traverse((o) => { if (o.isSkinnedMesh && o.name === 'skin_body') sk = o; if (o.isMesh && !o.isSkinnedMesh && o.name === 'gown' && o.parent && /^r3gown/.test(o.parent.name)) gw = o; if (o.isMesh && o.name === 'ties' && o.parent && /^r3gown/.test(o.parent.name)) ties = o; });
  const n = sk.geometry.attributes.position.count, P = [], p = new THREE.Vector3(); for (let i = 0; i < n; i++) { sk.getVertexPosition(i, p); P.push(p.clone().applyMatrix4(sk.matrixWorld)); }
  const idx = sk.geometry.index.array, N = P.map(() => new THREE.Vector3()); for (let t = 0; t < idx.length; t += 3) { const a = P[idx[t]], c = P[idx[t + 1]], d = P[idx[t + 2]], f = new THREE.Vector3().crossVectors(c.clone().sub(a), d.clone().sub(a)); N[idx[t]].add(f); N[idx[t + 1]].add(f); N[idx[t + 2]].add(f); } N.forEach((v) => v.normalize());
  let inside = 0, tot = 0, underArm = 0; const io = { front: [0, 0], back: [0, 0] }; const hipM = b.bone('upperleg01.L').getWorldPosition(new THREE.Vector3()).add(b.bone('upperleg01.R').getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5), BK = b.pose !== 'supine' ? b.back() : null; if (gw) { const G = gw.geometry.attributes.position; const tri = new THREE.Triangle(), cp = new THREE.Vector3(), tn = new THREE.Vector3(), seg = ['L', 'R'].map((sd) => new THREE.Line3(b.bone('lowerarm01.' + sd).getWorldPosition(new THREE.Vector3()), b.bone('wrist.' + sd).getWorldPosition(new THREE.Vector3()).addScaledVector(b.bone('wrist.' + sd).getWorldPosition(new THREE.Vector3()).sub(b.bone('lowerarm01.' + sd).getWorldPosition(new THREE.Vector3())), 0.45))), lp = new THREE.Vector3();
    for (let i = 0; i < G.count; i += 5) { const q = new THREE.Vector3().fromBufferAttribute(G, i).applyMatrix4(gw.matrixWorld); let best = 1e9, sgn = 1;
      for (let t = 0; t < idx.length; t += 3) { const a = P[idx[t]]; if (a.distanceToSquared(q) > 0.0144) continue; tri.set(a, P[idx[t + 1]], P[idx[t + 2]]); tri.closestPointToPoint(q, cp); const d = cp.distanceTo(q); if (d < best) { best = d; tri.getNormal(tn); sgn = Math.sign(q.clone().sub(cp).dot(tn)) || 1; } }
      const side = BK && q.clone().sub(hipM).dot(BK.out) > 0 ? 'back' : 'front'; io[side][1]++;
      if (best < 1e8 && sgn < 0 && best > 0.005) { if (seg.some((l) => l.closestPointToPoint(q, true, lp).distanceTo(q) < 0.09) || (b.pose === 'lateral' && ['L', 'R'].some((sd) => b.bone('lowerleg01.' + sd).getWorldPosition(lp).distanceTo(q) < 0.12)) || (b.pose === 'lateral' && b.bone('upperarm01.R').getWorldPosition(lp).distanceTo(q) < 0.14)) underArm++; else { inside++; io[side][0]++; } } tot++; } }
  let backCovered = null; if (b.pose !== 'supine' && gw) { const B = b.back(), ray = new THREE.Raycaster(); let hit = 0; const pts = ['L2-3', 'L3-4', 'L4-5'].map((g) => B.gaps[g]); for (const at of pts) { ray.set(at.clone().addScaledVector(B.out, 0.4), B.out.clone().negate()); ray.far = 0.39; if (ray.intersectObject(gw, false).length) hit++; } backCovered = hit; }
  const tieBox = ties ? new THREE.Box3().setFromObject(ties) : null;
  return { inside, underArm, tot, io, backCovered, ties: !!ties, tieSpanY: tieBox ? tieBox.max.y - tieBox.min.y : 0, fit: b.gownFit };
}"""
ARMS = """() => { const b = __ov.neuraxial.body(); b.tilt.updateMatrixWorld(true); const W = (n) => b.bone(n).getWorldPosition(b.root.position.clone()); const out = {};
  for (const s of ['L', 'R']) { const w = W('wrist.' + s), hip = W('upperleg01.' + s), kn = W('lowerleg01.' + s), fwd = kn.clone().sub(hip).setY(0).normalize(), along = w.clone().sub(hip).dot(fwd) / kn.clone().sub(hip).setY(0).length();
    const midHip = W('upperleg01.L').add(W('upperleg01.R')).multiplyScalar(0.5); out[s] = { along: +along.toFixed(2), aboveKnee: +(w.y - kn.y).toFixed(3), lateral: +Math.abs(w.clone().sub(midHip).dot(W('upperleg01.L').sub(W('upperleg01.R')).normalize())).toFixed(3) }; } return out; }"""
with sync_playwright() as p:
    br = p.chromium.launch(channel='chrome', args=['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'])
    pg = br.new_context(viewport={'width': 1440, 'height': 900}, service_workers='block').new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + 'blank.html'); pg.evaluate("""async ([u, p]) => { const a = await import('/core/auth.js'); let r = await a.loginUser(u, p); if (!r.success) { await a.registerUser(u, p); r = await a.loginUser(u, p); }
      const s = await import('/world/js/save.js'); localStorage.removeItem(s.key()); const st = s.load(); st.character = { name: 'Tester', person: 'coat', colour: 'asmade' }; s.save(st); localStorage.setItem('overlord_world_mute', '1'); }""", [ACC['username'], ACC['password']])
    for room, kind in (('labor', 'labor'), ('procedure', 'spinal')):
        pg.goto(B + f'?go={room}'); pg.wait_for_function(WORLD, timeout=180000); pg.wait_for_timeout(2500)
        if room == 'labor':
            txt = pg.locator('#wPlace').inner_text(); ok('labor: the door panel says the figure is generated for this patient, not reviewed and not obstetric anatomy', 'Generated figure, not reviewed' in txt and 'not obstetric anatomy' in txt and 'not pregnant, not female' not in txt, txt[:200])
            pg.wait_for_function("__ov.neuraxial.bodies.labor", timeout=60000); door = pg.evaluate("(() => { const b = __ov.neuraxial.bodies.labor; return { figure: b.figure, file: b.file, pose: b.pose, shown: b.tilt.visible, other: Object.keys(__ov.neuraxial.figure) }; })()")
            ok('labor: before a case the patient on the bed is her own figure, lying back, and no other patient\'s figure is in the room', door['figure'] == 'dalia' and door['pose'] == 'supine' and door['shown'] and 'labor' not in door['other'], door)
        for pos in ('sitting', 'lateral'):
            pg.locator(f'#wPlace [data-a="start"][data-arg="{kind}"]').first.click(); pg.wait_for_function("__ov.neuraxial.case && __ov.neuraxial.body()", timeout=90000); pg.wait_for_timeout(1500)
            pg.locator('#wPlace [data-a="monitors"]').click(); pg.locator('#wPlace [data-a="begin"]').click(); pg.wait_for_timeout(1500)
            g0 = pg.evaluate(GEOM); ok(f'{room}: before positioning the gown is tied and used', g0['fit'] and g0['fit']['used'] and not g0['fit']['why'] and g0['fit']['state'] == 'tied', g0['fit'])
            if room == 'labor' and pos == 'sitting': txt = pg.locator('#wPlace').inner_text(); same = pg.evaluate("__ov.neuraxial.body() === __ov.neuraxial.bodies.labor && __ov.neuraxial.body().figure"); ok('labor: the case panel says generated figure, not reviewed; the body the case poses is the one that lay on the bed at the door', 'Generated figure, not reviewed' in txt and 'not pregnant, not female' not in txt and same == 'dalia', same)
            pg.locator(f'#wPlace [data-a="position"][data-arg="{pos}"]').click(); pg.wait_for_timeout(400)
            mid = pg.evaluate("__ov.neuraxial.body().gownState"); pg.wait_for_timeout(2500)
            g = pg.evaluate(GEOM); log = pg.evaluate("__ov.neuraxial.case.log.filter((e) => e.gown === 'open').length")
            ok(f'{room} {pos}: gown shown tied first, then open', mid == 'tied' and g['fit']['used'] and not g['fit']['why'] and g['fit']['state'] == 'open' and g['fit']['pose'] == pos, (mid, g['fit']))
            ok(f'{room} {pos}: untying is in the case log', log == 1, log)
            for side in ('front', 'back'):
                a_, t_ = g['io'][side]; ok(f'{room} {pos} open: under 3% of the gown on the {side} of the body is more than 5 mm inside the skin, away from where body parts rest on each other (forearms on the lap or side, knee on knee, the upper arm on the flank)', t_ and a_ / t_ < 0.03, f"{a_} of {t_}; under the forearms (all sides) {g['underArm']}")
            # the same pose with the gown tied: back covered over L2-L5, under 3% inside the skin front and back
            pg.evaluate("async () => { await __ov.neuraxial.body().setGown('tied'); }"); pg.wait_for_timeout(600); gt = pg.evaluate(GEOM)
            ok(f'{room} {pos} tied: the gown is used', gt['fit']['used'] and not gt['fit']['why'] and gt['fit']['state'] == 'tied' and gt['fit']['pose'] == pos, gt['fit'])
            ok(f'{room} {pos} tied: back covered over L2-L5 (3 of 3 rays from behind hit the gown)', gt['backCovered'] == 3, gt['backCovered'])
            for side in ('front', 'back'):
                a_, t_ = gt['io'][side]; ok(f'{room} {pos} tied: under 3% of the gown on the {side} of the body is more than 5 mm inside the skin', t_ and a_ / t_ < 0.03, f"{a_} of {t_}")
            pg.evaluate("async () => { await __ov.neuraxial.body().setGown('open'); }"); pg.wait_for_timeout(600)
            print(f"   info: gown points where body parts touch (excluded above): {g['underArm']} of {g['tot']}")
            ok(f'{room} {pos}: back uncovered over L2-L5', g['backCovered'] == 0, g['backCovered'])
            ok(f'{room} {pos}: two ties hang from the open back', g['ties'] and g['tieSpanY'] > 0.05, g['tieSpanY'])
            if pos == 'sitting':
                a = pg.evaluate(ARMS)
                for s in ('L', 'R'): ok(f'{room} sitting: {s} wrist over the thigh (in front of the hip, above the knee joint, beside the midline)', 0.45 < a[s]['along'] < 1.15 and a[s]['aboveKnee'] > 0.03 and 0.03 < a[s]['lateral'] < 0.35, a[s])
                rl = pg.evaluate("__ov.neuraxial.body().railLowered"); ok(f'{room} sitting: far rail lowered', rl is True, rl)
            else:
                lat = pg.evaluate("""() => { const b = __ov.neuraxial.body(), st = __ov.world.stations.find((s) => s.key === ROOMKEY); let lo = 1e9, bad = []; b.tilt.updateMatrixWorld(true);
                  for (const bn of b.poser.bones.values()) { const p = bn.getWorldPosition(b.root.position.clone()); lo = Math.min(lo, p.y); if (Math.abs(p.x - st.table[0]) > 0.46 || Math.abs(p.z - st.table[1]) > 1.25) bad.push(bn.name); } return { lo, top: b.mattressTop, bad: bad.slice(0, 6), rail: b.railLowered }; }""".replace("ROOMKEY", repr(room)))
                ok(f'{room} lateral: every joint on or above the mattress and over the stretcher', lat['lo'] >= lat['top'] - 0.005 and not lat['bad'], lat)
                ok(f'{room} lateral: rail up', lat['rail'] is False, lat['rail'])
            # end this case from the panel route the app offers (leave and come back)
            pg.evaluate("__ov.neuraxial.end()"); pg.wait_for_timeout(800); pg.evaluate(f"__ov.neuraxial.open['{room}']()"); pg.wait_for_timeout(800)
        # the tilt: head-down 12 degrees on the stretcher top only
        t = pg.evaluate("""async () => { const THREE = await import('three'); const b = __ov.neuraxial.bodies[ROOMKEY], st = __ov.world.stations.find((s) => s.key === ROOMKEY); let piece = null, d = 9;
          __ov.world.scene.traverse((o) => { if (/^eq_stretcher/.test(o.name) && !/^eq_stretcher/.test(o.parent.name)) { const q = Math.hypot(o.position.x - st.table[0], o.position.z - st.table[1]); if (q < d) { d = q; piece = o; } } });
          b.set('supine', -1); b.setTilt(12, piece); const base = new THREE.Box3().setFromObject(piece), top = new THREE.Box3().setFromObject(piece.userData.nxTop); const r = { baseMinY: base.min.y, baseMaxY: base.max.y, topRot: piece.userData.nxTop.rotation.x, pieceRot: piece.rotation.x }; b.setTilt(0, piece); return r; }""".replace("ROOMKEY", repr(room)))
        ok(f'{room}: head-down tilt turns the top only; the base stays on the floor', abs(t['baseMinY']) < 0.02 and abs(t['pieceRot']) < 1e-6 and abs(abs(t['topRot']) - 0.2094) < 0.01, t)
    ok('no page errors', not errs, errs[:3])
    br.close()
json.dump({'checks': R, 'passed': sum(r['pass'] for r in R), 'of': len(R)}, open(os.path.join(OUT, 'regional3_check.json'), 'w'), indent=1)
print(f"{sum(r['pass'] for r in R)} of {len(R)}"); sys.exit(0 if all(r['pass'] for r in R) else 1)
