// exhibits.js: what stands in the level besides the building. The gallery's specimens, the atrium's sectioned figure, the
// things on your studio shelf, what the level's screens show, and the clinical rooms' equipment (js/clinical.js).
// Everything here is lit by the level's baked probes.
import * as THREE from 'three';
import { has } from './save.js';
import { drawTexture, plateTexture, patchSVG, svgImage, TOKENS } from './brand.js';
import { HIDE } from '../data/plexus.js';
import { CASES } from '../data/regional.js';
import { SCAN_BASE, loadVolume, sliceImage } from './scan.js';
import { mountClinical } from './clinical.js';

const LOOK = { bone: [0xddd3bd, 0.62, 0], nerve: [0xe7b94a, 0.42, 0.05], artery: [0xb5493f, 0.4, 0], vein: [0x4c628f, 0.42, 0], airway: [0xbcd0db, 0.5, 0] };
const steel = () => new THREE.MeshStandardMaterial({ color: 0xb9bcc0, metalness: 1, roughness: 0.32 }), brass = () => new THREE.MeshStandardMaterial({ color: 0xcf9f58, metalness: 1, roughness: 0.36 });
export async function mountExhibits({ world, state }) {
  const ST = Object.fromEntries(world.stations.map((s) => [s.key, s])), api = { figure: null, hasClinical: false, clinical: null, hasScan: false, shelf: [] }, V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const stand = (group, at, room) => { world.place(group, { at, room, envI: 0.9 }); return group; };
  // ---------------------------------------------------------------- the plexus: life size on its mount, and one third size for a shelf
  let plexusSrc = null;
  async function plexus(scale) {
    plexusSrc ||= (await world.loadModel('models/plexus/plexus-right-overlord-v2.glb')).scene; const g = plexusSrc.clone(true), box = new THREE.Box3(), inner = new THREE.Group();
    g.traverse((m) => { if (!m.isMesh) return; const layer = m.userData.layer || 'bone', L = LOOK[layer]; if (!L || HIDE.includes(m.name)) { m.visible = false; return; }
      m.geometry = m.geometry.clone(); m.geometry.computeVertexNormals(); m.material = new THREE.MeshStandardMaterial({ color: L[0], roughness: L[1], metalness: 0, emissive: layer === 'nerve' ? 0x3a2606 : 0x000000, emissiveIntensity: L[2] * 4, side: THREE.DoubleSide }); box.expandByObject(m); });
    const c = box.getCenter(new THREE.Vector3()); g.position.set(-c.x, -box.min.y, -c.z); inner.add(g); inner.scale.setScalar(scale); inner.userData.height = (box.max.y - box.min.y) * scale; return inner;
  }
  { const m = V(ST.plexus.mount), p = await plexus(1), rod = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.5, 12), steel()), base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.012, 48), steel()), g = new THREE.Group();
    p.position.set(0.05, 0.16, 0.02); rod.position.set(0, 0.25, -0.06); base.position.y = 0.006; g.add(p, rod, base); g.position.copy(m); stand(g, m.clone().add(new THREE.Vector3(0, 0.38, 0)), 'gallery'); api.plexus = g; }
  // ---------------------------------------------------------------- the atrium's sectioned figure: skeleton and nerves inside a body surface that a moving plane cuts away
  try {
    // Try the named model first (individual nerve meshes), fall back to the merged model
    let modelPath = 'models/figure/figure-zanatomy-named.glb', hasNamed = false;
    try { const r = await fetch(new URL('../../assets/' + modelPath, import.meta.url), { method: 'HEAD' }); hasNamed = r.ok; } catch (e) { hasNamed = false; }
    if (!hasNamed) modelPath = 'models/figure/figure-zanatomy.glb';

    const src = (await world.loadModel(modelPath)).scene, m = V(ST.atrium.mount), g = new THREE.Group(), K = 1.3, cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -m.y - 0.002);
    const nerves = [], displayName = (n) => n.replace(/\.([lr])$/i, (_, s) => s === 'l' ? ' (left)' : ' (right)');
    src.traverse((o) => { if (!o.isMesh) return; o.geometry.computeVertexNormals();
      if (o.name.startsWith('skeleton') || o.name === 'skeleton') o.material = new THREE.MeshStandardMaterial({ color: 0xe3dac6, roughness: 0.58 });
      else if (o.name.startsWith('nerves') || (hasNamed && !o.name.startsWith('skin') && o.name !== 'skin')) {
        o.material = new THREE.MeshStandardMaterial({ color: 0xe2a93c, roughness: 0.45, emissive: 0x4a2c05, emissiveIntensity: 0.35, clippingPlanes: [floor] });
        if (hasNamed && !o.name.startsWith('nerves')) { o.userData.nerve = true; o.userData.zaName = o.userData.za_name || o.name; o.userData.displayName = displayName(o.userData.zaName); nerves.push(o); }
      } else { o.material = new THREE.MeshStandardMaterial({ color: 0xece6dc, roughness: 0.5, side: THREE.DoubleSide, clippingPlanes: [cut], clipShadows: true }); o.userData.skin = true; }
    });
    src.scale.setScalar(K); g.add(src); const H = 1.71 * K;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.0055, 10, 96), brass()), disc = new THREE.Mesh(new THREE.CircleGeometry(0.52, 64), new THREE.MeshBasicMaterial({ color: 0xff5a3c, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false })), posts = new THREE.Group();
    ring.rotation.x = Math.PI / 2; disc.rotation.x = -Math.PI / 2; for (const a of [0.9, 2.5, 4.1, 5.5]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, H + 0.12, 8), steel()); p.position.set(Math.cos(a) * 0.52, (H + 0.12) / 2, Math.sin(a) * 0.52); posts.add(p); }
    g.add(ring, disc, posts); g.position.copy(m); stand(g, m.clone().add(new THREE.Vector3(0, 1.2, 0)), 'court');

    // Hover and labels for named nerves
    const labelGroup = new THREE.Group(); g.add(labelGroup); let showLabels = false, hovered = null;
    if (hasNamed) {
      // The 12 longest named nerve structures by bounding box diagonal (proxy for length). Only atlas names that say they are a nerve, plexus, trunk, cord or root
      // qualify for a label; every mesh keeps its hover name (the atlas files some non-nerve structures, such as the ciliary body, among the nerves).
      const NERVE_WORD = /nerve|plexus|trunk|cord|root/i;
      const lengths = nerves.filter((n) => NERVE_WORD.test(n.userData.zaName)).map((n) => { const b = new THREE.Box3().setFromObject(n); return { mesh: n, len: b.min.distanceTo(b.max) }; }).sort((a, b) => b.len - a.len);
      const top12 = lengths.slice(0, 12), skins = []; src.traverse((o) => { if (o.userData.skin) skins.push(o); });
      // What a pointer can land on: the nerves, and the body surface where it is intact (a nerve behind intact surface is not hovered; above the cut plane the surface is gone)
      const cutY = () => cut.constant, skinBlocks = (hit) => hit.object.visible && hit.point.y <= cutY();
      world.hoverTargets = [...nerves, ...skins];
      const pickNerve = (cx, cy) => { for (const hit of world.hoverPick(cx, cy)) { if (hit.object.userData.nerve) return hit.object; if (hit.object.userData.skin && skinBlocks(hit)) return null; } return null; };
      world.onHover = (intersects) => {
        if (hovered) { hovered.material.emissive.setHex(0x4a2c05); hovered.material.emissiveIntensity = 0.35; hovered = null; }
        for (const hit of intersects) {
          if (hit.object.userData.nerve) { hovered = hit.object; hovered.material.emissive.setHex(0xffa040); hovered.material.emissiveIntensity = 0.9; world.tooltip(hovered.userData.displayName); return; }
          if (hit.object.userData.skin && skinBlocks(hit)) break;
        }
        world.tooltip(null);
      };

      api.figure = {
        g, k: 0.62, auto: true, t: 11, skin: true, labels: false, hasNamed, nerves: top12.map((n) => n.mesh.userData.displayName), nerveMeshes: nerves, pickNerve,
        set(k) { api.figure.k = Math.max(0.04, Math.min(1, k)); const y = m.y + api.figure.k * H; const planes = []; g.traverse((o) => { if (o.isMesh && o.material.clippingPlanes && o.material.clippingPlanes.length && o.userData.skin) planes.push(o.material.clippingPlanes[0]); }); for (const p of planes) p.constant = y; ring.position.y = api.figure.k * H; disc.position.y = api.figure.k * H; },
        showSkin(on) { api.figure.skin = on; g.traverse((o) => { if (o.userData.skin) o.visible = on; }); },
        showLabels(on) {
          api.figure.labels = on; labelGroup.visible = on;
          if (on && !labelGroup.children.length) {
            // Each label sits in a column beside the figure (left or right, by which side its nerve is on), at its nerve's height, pushed apart so that no two overlap.
            // The leader runs from the label to the vertex of the nerve mesh nearest the mesh's middle, so it always lands on the nerve.
            g.updateMatrixWorld(true); const v = new THREE.Vector3(), mid = new THREE.Vector3(), rows = [];
            for (const { mesh } of top12) {
              mesh.updateWorldMatrix(true, false); const box = new THREE.Box3().setFromObject(mesh), pos = mesh.geometry.attributes.position; box.getCenter(mid); let best = Infinity, anchor = new THREE.Vector3();
              for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld); const d = v.distanceToSquared(mid); if (d < best) { best = d; anchor.copy(v); } }
              rows.push({ mesh, anchor: g.worldToLocal(anchor.clone()) });
            }
            // One column, on whichever side of the figure is farther from the panel (the panel is on the screen's right), so that no label stands under it.
            const LH = 0.07, COL = 0.78, GAP = LH * 1.12, ndc = (x) => g.localToWorld(new THREE.Vector3(x, 1, 0)).project(world.camera).x, side = ndc(-COL) < ndc(COL) ? -1 : 1;
            rows.sort((p, q) => p.anchor.y - q.anchor.y); for (const r of rows) { r.y = r.anchor.y; r.side = side; }
            for (let pass = 0; pass < 80; pass++) for (let i = 0; i + 1 < rows.length; i++) { const d = rows[i + 1].y - rows[i].y; if (d < GAP) { const push = (GAP - d) / 2; rows[i].y -= push; rows[i + 1].y += push; } }
            for (const r of rows) {
              const text = r.mesh.userData.displayName, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), font = '600 40px "Inter Tight", system-ui, sans-serif';
              ctx.font = font; const tw = Math.ceil(ctx.measureText(text).width) + 36; canvas.width = tw; canvas.height = 64; ctx.font = font;
              ctx.fillStyle = 'rgba(255,255,255,0.96)'; ctx.fillRect(0, 0, tw, 64); ctx.fillStyle = '#ff5a3c'; ctx.fillRect(0, 0, 6, 64); ctx.fillStyle = '#14161a'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(text, 20, 34);
              const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
              const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, toneMapped: false })), w = LH * tw / 64;
              sprite.scale.set(w, LH, 1); sprite.renderOrder = 20; sprite.center.set(r.side > 0 ? 0 : 1, 0.5); const lx = r.side * COL; sprite.position.set(lx, r.y, r.anchor.z); labelGroup.add(sprite);
              const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([r.anchor, new THREE.Vector3(lx, r.y, r.anchor.z)]), new THREE.LineBasicMaterial({ color: 0xff5a3c, depthTest: false, toneMapped: false })); line.renderOrder = 19; labelGroup.add(line);
              const dot = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff5a3c, depthTest: false, toneMapped: false })); dot.position.copy(r.anchor); dot.renderOrder = 21; labelGroup.add(dot);
            }
          }
        }
      };
    } else {
      const planes = []; g.traverse((o) => { if (o.isMesh && o.material.clippingPlanes && o.material.clippingPlanes.length && o.userData.skin) planes.push(o.material.clippingPlanes[0]); });
      api.figure = { k: 0.62, auto: true, t: 11, skin: true, hasNamed: false, set(k) { api.figure.k = Math.max(0.04, Math.min(1, k)); const y = m.y + api.figure.k * H; for (const p of planes) p.constant = y; ring.position.y = api.figure.k * H; disc.position.y = api.figure.k * H; }, showSkin(on) { api.figure.skin = on; g.traverse((o) => { if (o.userData.skin) o.visible = on; }); } };
    }
    api.figure.set(0.62);
  } catch (e) { console.warn('figure', e); }
  // ---------------------------------------------------------------- the studio: what you hold, where you can see it
  const shelfGroup = new THREE.Group(); world.scene.add(shelfGroup); let shelfBuilt = '';
  async function plateMesh(text, w = 0.2, h = 0.032) { const g = new THREE.Group(), b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.004), brass()), t = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: await plateTexture(text, w, h, { px: 512 }), transparent: true, depthWrite: false })); t.position.z = 0.0025; g.add(b, t); return g; }
  async function refreshShelf() {
    const slots = ST.collection.shelf.map(V), held = state.game.collection.map((c) => c.id), best = state.game.best.plexus, sig = held.join('|') + '|' + (best ? best.right + '/' + best.ms : '') + '|' + (api.hasScan ? 1 : 0); if (sig === shelfBuilt) return; shelfBuilt = sig;
    for (const o of [...shelfGroup.children]) shelfGroup.remove(o); api.shelf = [];
    const put = async (slot, obj, label) => { const at = slots[slot], g = new THREE.Group(); g.add(obj); const pl = await plateMesh(label); pl.position.set(0, -0.018, 0.165); g.add(pl); g.position.copy(at); shelfGroup.add(g); world.place(g, { at: at.clone().add(new THREE.Vector3(0, 0.12, 0)), room: 'studio', envI: 0.8, shadow: false }); api.shelf.push({ slot, g }); };
    if (held.includes('plexus-specimen')) { const p = await plexus(0.34), base = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.01, 40), brass()), g = new THREE.Group(); base.position.y = 0.005; p.position.y = 0.012; g.add(base, p); await put(1, g, 'BRACHIAL PLEXUS');
      if (best) { const b = await plateMesh(`BEST  ${best.right} OF ${best.total}  ·  ${Math.floor(best.ms / 60000)}:${String(Math.round(best.ms / 1000) % 60).padStart(2, '0')}`, 0.2, 0.028); b.position.copy(slots[1]).add(new THREE.Vector3(0, -0.052, 0.165)); shelfGroup.add(b); world.place(b, { at: slots[1], room: 'studio', shadow: false }); } }
    if (held.includes('regional-patch')) { const img = await svgImage(patchSVG({ series: 1 })), tex = drawTexture(256, 256, (c) => { c.fillStyle = '#1a1c20'; c.fillRect(0, 0, 256, 256); c.drawImage(img, 28, 28, 200, 200); }), g = new THREE.Group(), fr = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.17, 0.012), brass()), face = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), new THREE.MeshBasicMaterial({ map: tex })); face.position.z = 0.0065; fr.position.y = face.position.y = 0.1; g.add(fr, face); g.rotation.x = -0.12; await put(3, g, 'REGIONAL SERIES'); }
    if (held.includes('airway-sections') && api.airwayMini) { const g = new THREE.Group(), base = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.01, 40), brass()); base.position.y = 0.005; g.add(base, await api.airwayMini()); await put(0, g, 'AIRWAY AND NECK'); }
    world.setScreen('cases', casesTexture());
  }
  function casesTexture() { const A = Object.entries(state.game.cases).filter(([, v]) => v.attempts && v.attempts.length);
    return drawTexture(1350, 550, (c, w, h) => { c.fillStyle = '#2a2520'; c.fillRect(0, 0, w, h); c.font = '500 22px "Inter Tight", system-ui'; c.fillStyle = 'rgba(255,255,255,.34)'; if ('letterSpacing' in c) c.letterSpacing = '5px';
      if (!A.length) { c.fillText('CASE ARCHIVE', 48, 70); c.font = '300 30px "Inter Tight", system-ui'; c.letterSpacing = '0px'; c.fillText('Cases you complete and explain are pinned here.', 48, 130); return; }
      A.slice(0, 3).forEach(([id, v], i) => { const cs = CASES.find((q) => q.id === id), x = 46 + i * 430, last = v.attempts[v.attempts.length - 1]; c.save(); c.translate(x + 190, 275); c.rotate((i - 1) * 0.012); c.fillStyle = '#efeae0'; c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 18; c.shadowOffsetY = 6; c.fillRect(-190, -235, 380, 470); c.shadowColor = 'transparent';
        c.fillStyle = '#ff5a3c'; c.fillRect(-150, -196, 300, 2); c.fillStyle = '#16181b'; c.letterSpacing = '3px'; c.font = '500 15px "Inter Tight", system-ui'; c.fillText('CASE RECONSTRUCTION', -150, -160); c.letterSpacing = '0px'; c.font = '300 30px "Inter Tight", system-ui';
        const words = (cs ? cs.title || cs.stem : id).split(' '); let line = '', y = -110; for (const wd of words) { if (c.measureText(line + wd).width > 300) { c.fillText(line, -150, y); y += 36; line = ''; if (y > 30) break; } line += wd + ' '; } if (y <= 30) c.fillText(line, -150, y);
        c.font = '400 17px "Inter Tight", system-ui'; c.fillStyle = '#4a4d52'; c.fillText(`${v.attempts.length} attempt${v.attempts.length > 1 ? 's' : ''}`, -150, 130); c.fillText(`Last: ${last.grade === 'best' ? 'the preferred approach' : last.grade === 'ok' ? 'a defensible approach' : 'not the approach'}`, -150, 158); c.fillText(new Date(last.t).toLocaleDateString(), -150, 186); c.restore(); }); }); }
  // ---------------------------------------------------------------- screens
  world.setScreen('display', drawTexture(1280, 630, (c, w, h) => { c.fillStyle = '#0d1014'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff5a3c'; c.fillRect(70, 96, 3, 60); c.fillStyle = '#f4f4f2'; c.font = '300 54px "Inter Tight", system-ui'; c.fillText('Four ways in', 96, 146);
    c.font = '400 25px "Inter Tight", system-ui'; ['Interscalene', 'Supraclavicular', 'Infraclavicular', 'Axillary'].forEach((n, i) => { const y = 250 + i * 74; c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(96, y + 16, 900, 1); c.fillStyle = '#f4f4f2'; c.fillText(n, 96, y); c.fillStyle = '#a4a8b0'; c.fillText(['roots, between the scalenes', 'trunks and divisions, over the first rib', 'cords, around the axillary artery', 'terminal nerves, in the axilla'][i], 420, y); });
    c.fillStyle = '#e6c98a'; c.font = '400 20px "Inter Tight", system-ui'; c.fillText('Levels shown on the anatomical model. No ultrasound image is simulated in this room.', 96, 580); }), { glow: 0.85 });
  world.setScreen('lightbox', drawTexture(512, 366, (c, w, h) => { const g = c.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, w * 0.7); g.addColorStop(0, '#e9eef2'); g.addColorStop(1, '#aab6c0'); c.fillStyle = g; c.fillRect(0, 0, w, h); }), { glow: 0.55 });
  // the clinical rooms' equipment arrives after the first frame; the rooms' reflections are taken again once it stands
  mountClinical({ world }).then((c) => { api.clinical = c; api.hasClinical = c.has; if (c.has) world.captureRooms(); });
  // ---------------------------------------------------------------- the airway and neck, from the scan: on its mount, on the lightbox, and small for a shelf
  async function scanExhibit() {
    try { const r = await fetch(new URL('volume.json', SCAN_BASE), { method: 'HEAD' }); if (!r.ok) return; } catch (e) { return; }
    const src = (await world.loadModel('models/headneck/headneck.glb')).scene, rec = await (await fetch(new URL('structures.json', SCAN_BASE))).json(), G = Object.fromEntries(rec.structures.map((q) => [q.id, q.group]));
    const C = { airway: [0x9fd3ea, 0.35], cartilage: [0xc9dbe2, 0.5], bone: [0xddd4c0, 0.62], artery: [0xb5493f, 0.4], vein: [0x4c628f, 0.42], gland: [0xc9a35a, 0.5] };
    function model(scale, groups) { const g = src.clone(true), box = new THREE.Box3(), inner = new THREE.Group();
      g.traverse((m) => { if (!m.isMesh) return; const gr = G[m.name], kind = gr === 'vessel' ? (/vein|vena/.test(m.name) ? 'vein' : 'artery') : gr, L = C[kind]; if (!L || !groups.includes(gr) || m.name === 'skull') { m.visible = false; return; }
        m.geometry = m.geometry.clone(); m.geometry.computeVertexNormals(); m.material = new THREE.MeshStandardMaterial({ color: L[0], roughness: L[1], side: THREE.DoubleSide }); box.expandByObject(m); });
      const c = box.getCenter(new THREE.Vector3()); g.position.set(-c.x, -box.min.y, -c.z); inner.add(g); inner.scale.setScalar(scale); inner.userData.height = (box.max.y - box.min.y) * scale; return inner; }
    { const m = V(ST.airway.mount), p = model(1, ['airway', 'cartilage', 'bone', 'vessel', 'gland']), rod = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.2, 12), steel()), base = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 48), steel()), g = new THREE.Group();
      p.position.set(0, 0.13, 0); rod.position.set(0, 0.1, -0.05); base.position.y = 0.006; g.add(p, rod, base); g.position.copy(m); stand(g, m.clone().add(new THREE.Vector3(0, 0.3, 0)), 'gallery'); }
    api.airwayMini = async () => { const p = model(0.5, ['airway', 'cartilage', 'bone']); p.position.y = 0.012; return p; };
    try { const Vv = await loadVolume(), put = (c, axis, index, x, y, h) => { const img = sliceImage(Vv, axis, index, [40, 400]), t = document.createElement('canvas'); t.width = img.width; t.height = img.height; t.getContext('2d').putImageData(img, 0, 0); const w = h * img.width / img.height; c.drawImage(t, x - w / 2, y - h / 2, w, h); };
      world.setScreen('lightbox', drawTexture(1044, 744, (c, w, h) => { c.fillStyle = '#05070a'; c.fillRect(0, 0, w, h); c.imageSmoothingQuality = 'high'; put(c, 'sagittal', Math.round(Vv.NI / 2), w * 0.3, h * 0.5, h * 0.86); put(c, 'coronal', Math.round(Vv.NJ * 0.5), w * 0.72, h * 0.5, h * 0.86);
        c.fillStyle = 'rgba(255,255,255,.6)'; c.font = '500 15px "Inter Tight", system-ui'; if ('letterSpacing' in c) c.letterSpacing = '3px'; c.fillText('CT  ·  SAGITTAL', w * 0.3 - 70, h - 18); c.fillText('CT  ·  CORONAL', w * 0.72 - 66, h - 18); }), { glow: 1.5 }); } catch (e) { console.warn('lightbox', e); }
    api.hasScan = true;
  }
  await scanExhibit();
  await refreshShelf();
  // one member of staff in the court, looking at the figure. Set dressing: no name, no speech, and not another learner.
  api.people = [];
  (async () => { try { const { loadPerson } = await import('./person.js'), who = ['longcoat', 'coat', 'tunic'].find((k) => k !== (state.character && state.character.person)), light = world.newLight(), at = new THREE.Vector3(-2.35, 0, -13.7), mats = [];
      const p = await loadPerson(who, { light: (m) => { world.patchDynamic(m, light); mats.push(...m); } }); world.lightAt(light, new THREE.Vector3(at.x, 1.1, at.z), 'court'); p.root.position.copy(at); p.root.rotation.y = Math.atan2(0 - at.x, -9.7 - at.z);
      world.scene.add(p.root); world.adopt(p.root, 'court', mats); world.addCollider([at.x - 0.3, at.z - 0.3, at.x + 0.3, at.z + 0.3, 0, 1.8]); api.people.push(p); } catch (e) { console.warn('staff figure', e); } })();
  api.update = (dt) => { const f = api.figure; if (f && f.auto && world.prefs.motion) { f.t += dt; f.set(0.5 + 0.44 * Math.sin(f.t * 2 * Math.PI / 52)); } for (const q of api.people) q.update(dt, 0); if (api.clinical) api.clinical.update(dt); };
  api.refresh = refreshShelf; api.plexusModel = plexus;
  return api;
}
