// main.js: the order of things. Sign in -> choose a character -> the institute -> a station (the gallery's exhibits, the
// studio, the rooms) -> back, with everything saved under the signed-in account. The mark, top right, is the menu and the
// direct route to study without walking.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getSession, loginUser, registerUser, signOut, syncSession, flushSaves, syncAvailable, isSynced, catchUp, setLive, onBehind, notePreop } from '../../core/auth.js';
import { startPreopWatch } from '../../core/preopWatch.js';
import { load, save, adopt, summary, dueNow, absorb } from './save.js';
import { lookAllowed, chooseLook, status as programStatus, stage as programStage, STAGES } from './program.js';
import { loadPerson, PEOPLE, COLOURS, DEFAULT_LOOK, peopleMeta } from './person.js';
import { markSVG, wordmarkSVG } from './brand.js';
import { isMuted, setMuted, sfx, onCaption } from './audio.js';
import { loadVoice } from './voice.js';

const Q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
const touch = matchMedia('(hover: none) and (pointer: coarse)').matches, calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || (state && state.game.prefs && state.game.prefs.motion === false);
let state = null, world = null, hall = null, scan = null, charScene = null, places = null, exhibits = null, periop = null, hands = null, program = null, neuraxial = null, monbig = null;
$('mark').innerHTML = markSVG() + `<span class="wmk">${wordmarkSVG({ weight: 3.4 })}</span>`; $('gateMark').innerHTML = wordmarkSVG(); $('veilMark').innerHTML = wordmarkSVG();
const veil = (on, text = 'Loading', k = null) => { $('veilText').textContent = text; $('veil').classList.toggle('off', !on); if (k !== null) $('veilBar').firstElementChild.style.width = Math.round(k * 100) + '%'; };
function screen(name) { for (const s of ['gate', 'character', 'world', 'hall', 'scan']) $(s).hidden = s !== name; document.body.dataset.screen = name; }
/** The section wipe: a hairline crosses the screen, and what is behind it has changed. */
function wipe(change) { const w = $('wipe'); if (calm()) { change(); return Promise.resolve(); }
  return new Promise((done) => { w.className = 'in'; setTimeout(async () => { await change(); w.className = 'out'; setTimeout(() => { w.className = ''; done(); }, 360); }, 350); }); }
const persist = () => { world && world.keep(); save(state); program && program.announce(); };      // save() writes down any stage the record now supports; announce() tells the learner once
addEventListener('pagehide', () => { if (state) persist(); notePreop(); flushSaves(); });

// ---------- more than one device ----------
// The save is merged, not replaced (core/merge.js). The sync layer is given the copy this page is working on, so that what
// another device recorded is put into it in place; and the page asks the server what moved each time it is looked at again,
// before it sends anything. Whoever was behind is told, in words, what arrived.
function syncNote(text) { let n = $('syncNote'); if (!n) { n = document.createElement('div'); n.id = 'syncNote'; n.setAttribute('role', 'status'); n.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:60;max-width:min(92vw,560px);padding:10px 16px;border-radius:10px;background:#10202b;color:#eef3f5;font:500 14px/1.4 "Inter Tight",system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.14)'; document.body.appendChild(n); }
  n.textContent = text; n.hidden = false; clearTimeout(syncNote.t); syncNote.t = setTimeout(() => { n.hidden = true; }, 12000); }
setLive('world', { current: () => { if (!state || state._readonly) return null; world && world.keep(); return JSON.parse(JSON.stringify(state)); },
  adopt: (data) => { if (!state || !adopt(state, data)) return; if (periop && periop.resync) periop.resync(); if (places && places.goal) places.goal(); if (program) { program.refresh(); program.announce(); } } });      // what another device reached (a stage, an exam sat) is taken in with the rest
onBehind((n) => { if (!state) return; const what = n.text || (n.slot === 'preop' ? 'pre-op work' : ''); if (!what && !n.behind) return;
  syncNote(what ? `This device was behind another one you used. Brought in: ${what}. Nothing was replaced.` : 'This device was behind another one you used. It is up to date now; nothing was replaced.'); });
// A reload or a closed tab in the middle of a case throws the case away (nothing is recorded until the debrief). The browser
// asks first. It asks only while the patient's clock is running or paused in a started case, never otherwise.
const midCase = () => !!(periop && periop.case && periop.run && periop.run.started && !periop.run.sheet);
addEventListener('beforeunload', (e) => { if (midCase()) { e.preventDefault(); e.returnValue = 'A case is under way and has not been recorded yet.'; } });
const lookedAt = () => { if (state && document.visibilityState === 'visible') catchUp(); };
document.addEventListener('visibilitychange', lookedAt); addEventListener('focus', lookedAt); startPreopWatch();
// Two devices side by side are both "being looked at" the whole time, so neither gets a focus event. While the page is visible
// it also asks every 45 seconds; the question is one small request that carries no save unless something moved.
setInterval(lookedAt, 45000);
// A page with no live copy registered is told this way that the stored copy changed (core/sync.js announce); kept for that case.
addEventListener('overlord:save-replaced', (e) => { if (!state || !e.detail || e.detail.slot !== 'world') return; if (absorb(state)) { save(state); if (program) { program.refresh(); program.announce(); } } });

// ---------- sign in ----------
// Say which it is before anyone types a password: an account kept on the server follows them to a phone,
// an account kept in this browser does not. The line under the form is the only place that is visible.
syncAvailable().then((on) => { const f = $('gateFine'); if (f) f.textContent = on
  ? 'Your account and your progress are kept on this institute\u2019s server, so they follow you to another device.'
  : 'No server behind this copy: this account and its progress stay in this browser only.'; });
import('./gate.js').then((m) => m.applyRegistration());      // where accounts are issued by the person running the pilot, there is no create-account button
async function auth(fn) { const r = await fn($('gUser').value, $('gPass').value); if (!r.success) { $('gErr').textContent = r.error; return; } $('gErr').textContent = ''; afterAuth(); }
$('gateForm').addEventListener('submit', (e) => { e.preventDefault(); auth(loginUser); }); $('gReg').addEventListener('click', () => auth(registerUser));
function afterAuth() {
  state = load(); state.visits++; save(state); onCaption((t) => { if (!state.game.prefs || state.game.prefs.captions !== false) { const c = $('wCaption'); c.textContent = t; c.classList.add('on'); clearTimeout(afterAuth.t); afterAuth.t = setTimeout(() => c.classList.remove('on'), 5200); } });
  if (!state.character || !state.character.person || Q.has('character')) showCharacter(); else enterWorld();
}

// ---------- character ----------
async function showCharacter(back = null) {
  screen('character'); veil(false); const meta = await peopleMeta();
  const c = { ...DEFAULT_LOOK, ...(state.character || {}), name: state.character?.name || getSession().displayName };
  if (!charScene) {
    const host = $('charStage'), r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = 1.15; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; host.appendChild(r.domElement);
    const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, 0.1, 50); sc.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.03).texture; sc.environmentIntensity = 0.55;
    const key = new THREE.DirectionalLight(0xfff1df, 2.6); key.position.set(-2.2, 4.2, 3.4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 2.4, bottom: -0.4, near: 0.5, far: 12 }); const fill = new THREE.DirectionalLight(0xbfd6ff, 0.9); fill.position.set(3, 2, -2); sc.add(key, fill);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.06, 96), new THREE.MeshStandardMaterial({ color: 0xdedad2, roughness: 0.55 })); disc.position.y = -0.03; disc.receiveShadow = true; const rim = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.006, 8, 120), new THREE.MeshStandardMaterial({ color: 0xcf9f58, metalness: 1, roughness: 0.35 })); rim.rotation.x = Math.PI / 2; sc.add(disc, rim);
    const size = () => { const w = host.clientWidth || 1, h = host.clientHeight || 1; r.setSize(w, h, false); cam.aspect = w / h; const d = w / h < 0.9 ? 7.4 : 5.6; cam.position.set(0, 1.25, d); cam.lookAt(0, 0.98, 0); cam.updateProjectionMatrix(); }; new ResizeObserver(size).observe(host); size();
    let p = null, spin = 0.35, dragX = null, token = 0; r.domElement.addEventListener('pointerdown', (e) => { dragX = e.clientX; }); addEventListener('pointermove', (e) => { if (dragX !== null) { spin += (e.clientX - dragX) * 0.011; dragX = e.clientX; } }); addEventListener('pointerup', () => { dragX = null; });
    const clock = new THREE.Clock(); (function loop() { requestAnimationFrame(loop); if ($('character').hidden) return; const dt = Math.min(clock.getDelta(), 0.05); if (p) { p.root.rotation.y = spin; p.update(dt, 0); } r.render(sc, cam); })();
    charScene = { async set(look) { const mine = ++token; if (p && p.id === look.person) { p.setColour(look.colour); return; } const n = await loadPerson(look.person, { colour: look.colour }); if (mine !== token) { n.dispose(); return; } if (p) { sc.remove(p.root); p.dispose(); } p = n; sc.add(p.root); } };
  }
  function draw() {
    const canTint = !!PEOPLE[c.person].tint, series = state.game.collection.filter((x) => x.id === 'regional-patch').length;
    // scrubs are earned (js/program.js): a color the learner does not hold yet is shown, locked, with the reason; a look saved before the rule is kept
    const may = (id) => lookAllowed(state, { person: c.person, colour: id }), locked = COLOURS.filter((k) => !may(k.id).ok), ward = programStatus(state).wardrobe, heldScrubs = ward.held.filter((i) => i.kind === 'scrubs'), noModel = ward.held.filter((i) => !i.wearable && i.kind !== 'outfit');
    $('charForm').innerHTML = `<input id="cName" maxlength="18" value="${(c.name || '').replace(/"/g, '')}" aria-label="Name">`
      + `<div class="opt-row"><span>Person</span><div class="people">${Object.keys(PEOPLE).map((k) => `<button data-person="${k}" class="${c.person === k ? 'on' : ''}" title="${PEOPLE[k].label}"><img alt="${PEOPLE[k].label}" src="../assets/characters/${meta[k].portrait}"></button>`).join('')}</div><p class="fine" style="margin:6px 0 0">${PEOPLE[c.person].label}.</p></div>`
      + (canTint ? `<div class="opt-row"><span>Color</span><div class="sw">${COLOURS.map((k) => `<button data-colour="${k.id}" class="${c.colour === k.id ? 'on' : ''} ${may(k.id).ok ? '' : 'locked'}" ${may(k.id).ok ? '' : 'disabled data-locked="1"'} title="${k.label}${may(k.id).why ? ': ' + may(k.id).why : ''}" aria-label="${k.label}${may(k.id).why ? ': ' + may(k.id).why : ''}" style="background:${k.rgb ? `rgb(${k.rgb.map((v) => Math.round(Math.pow(v, 1 / 2.2) * 255)).join(',')})` : 'conic-gradient(#e9e6e0, #9fd0b5, #e9e6e0)'}"></button>`).join('')}</div>${locked.length ? `<p class="fine" id="charLocks" style="margin:8px 0 0">${[['Unlocks when clinicals begin.', 'clinicals begin'], ['Unlocks when you pass the in-game practice exam.', 'you pass the in-game practice exam']].map(([why, text]) => { const l = locked.filter((k) => may(k.id).why === why).map((k) => k.label); return l.length ? `${l.join(', ')}: locked until ${text}.` : ''; }).filter(Boolean).join(' ')}</p>` : ''}</div>` : `<div class="opt-row"><span>Color</span><p class="fine" style="margin:0">This one is worn as made.</p></div>`)
      + `<div class="opt-row"><span>Earned scrubs</span><p class="fine" id="charEarned" data-tier="${ward.tier}" style="margin:0">${heldScrubs.length ? `You hold ${heldScrubs.filter((i) => i.wearable).map((i) => i.label.replace(/^Scrubs, /, '')).join(', ')}: choose the scrubs figure, then the color.` : 'None yet. The clinical colors unlock when clinicals begin, and the full selection when you pass the in-game practice exam.'}${noModel.length ? ` Earned but not yet wearable, because no model has been approved: ${noModel.map((i) => i.label.toLowerCase()).join('; ')}.` : ''} Your program, in the menu, shows what is left.</p></div>`
      + `<div class="opt-row"><span>Sleeve patch</span><p class="fine" style="margin:0">${series ? 'Regional series patch: earned. It is on your studio wall and your record.' : 'Plain. The first series you complete adds its mark.'}</p></div>`;
    $('charForm').querySelectorAll('[data-person]').forEach((b) => b.onclick = () => { c.person = b.dataset.person; if (!PEOPLE[c.person].tint || !lookAllowed(state, c).ok) c.colour = 'asmade'; sfx('tap'); draw(); });
    $('charForm').querySelectorAll('[data-colour]').forEach((b) => b.onclick = () => { if (b.disabled || !may(b.dataset.colour).ok) return; c.colour = b.dataset.colour; sfx('tap'); draw(); });
    $('cName').oninput = (e) => { c.name = e.target.value; }; charScene.set(c);
  }
  draw(); $('charGo').textContent = back ? 'Keep this' : 'Walk in'; $('charFine').textContent = 'You can change this at the mirror in your studio, or from the menu.';
  $('charGo').onclick = async () => { c.name = (c.name || '').trim() || getSession().displayName; const chosen = chooseLook(state, { name: c.name, person: c.person, colour: c.colour }); if (!chosen.ok) { $('charFine').textContent = chosen.why; return; } save(state); if (world) await world.setPerson(state.character); await wipe(() => enterWorld({ fresh: !back })); };
}

// ---------- the institute ----------
const failed = (what) => (e) => { console.error(e); $('veilText').textContent = `${what} could not be loaded. Check the connection, then reload the page.`; $('veil').classList.remove('off'); $('veilBar').firstElementChild.style.width = '0%'; throw e; };
async function enterWorld(o) { return openWorld(o).catch(failed('The building')); }
async function openWorld({ fresh = false, from = null } = {}) {
  screen('world'); delete document.body.dataset.bay;
  if (!world) {
    veil(true, 'Loading the building', 0.03); const { createWorld } = await import('./institute.js'); await loadVoice();
    if (Q.get('q')) (state.game.prefs ||= {}).quality = Q.get('q');
    world = await createWorld({ host: $('worldStage'), state, touch, els: { prompt: $('wPrompt'), toast: $('wToast'), stick: $('stick'), look: $('lookstick'), act: $('padAct'), diag: $('wDiag') }, onStation: (key) => places.open(key), onProgress: (t, k) => veil(true, t, k) });
    await world.start(); veil(true, 'Setting out the exhibits', 0.9); const [{ mountPlaces }, { mountExhibits }] = await Promise.all([import('./places.js'), import('./exhibits.js')]);
    exhibits = await mountExhibits({ world, state }); world.onFrame = (dt) => exhibits.update(dt);
    const { mountHands } = await import('./hands.js'); hands = mountHands({ world, sound: { sfx }, layer: $('wHands') }); world.onPick = (e) => hands.pick(e); world.onGrab = (e) => hands.grab(e); world.grabbing = () => hands.busy;      // what you can pick up, turn, press and hold
    places = mountPlaces({ world, exhibits, state, persist, els: { place: $('wPlace'), goal: $('wGoal') }, enterHall, enterScan, showCharacter: () => { world.pause(); showCharacter(true); }, wipe });
    try { const { mountProgram } = await import('./program_ui.js'); program = mountProgram({ ui: places, state, persist, world, showCharacter: () => { world.pause(); showCharacter(true); } }); places.setProgram(program); } catch (e) { console.warn('the program sheet could not be set up', e); }
    try { const { mountPeriop } = await import('./periop.js'); periop = await mountPeriop({ world, state, persist, clinical: () => exhibits.clinical, ui: places, wipe, hands, els: { hud: $('caseHud'), desk: $('desk'), deskTitle: $('deskTitle'), deskState: $('deskState'), deskGo: $('deskGo'), deskBack: $('deskBack'), frame: $('deskFrame') } });
      places.extend(periop); world.onFrame = (dt) => { const pk = world.xrOn && world.perfSplit ? world.perfSplit.kits : null, t0 = pk ? performance.now() : 0; exhibits.update(dt); const t1 = pk ? performance.now() : 0; periop.update(dt); const t2 = pk ? performance.now() : 0; hands.enable(!places.isOpen()); hands.update(dt); if (pk) { const t3 = performance.now(); pk._exhibits = (pk._exhibits || 0) + t1 - t0; pk._periop = (pk._periop || 0) + t2 - t1; pk._hands = (pk._hands || 0) + t3 - t2; } };
      for (const [file, fn] of [['./or_head.js', 'mountHeadSupport'], ['./bedside.js', 'mountBedside'], ['./kit_drugs.js', 'mountDrugs']])      /* the head support first: the kits after it lay their wires over it */ { try { const mod = await import(file); periop.kit(await mod[fn]({ world, hands, periop })); } catch (e) { console.warn('kit', file, e); } }
      try { const [{ mountMachineKit }, { mountOrKitUI }] = await Promise.all([import('./or_machine.js'), import('./or_kit_ui.js')]); const machine = periop.kit(await mountMachineKit({ world, hands, periop })); periop.kit(await mountOrKitUI({ world, hands, periop, machine })); try { const { mountAirway } = await import('./or_airway.js'); const airway = periop.kit(await mountAirway({ world, hands, periop, machine })); const { mountTube } = await import('./or_tube.js'); periop.kit(await mountTube({ world, hands, periop, airway })); try { const { mountEcg } = await import('./or_ecg.js'); periop.kit(await mountEcg({ world, hands, periop })); } catch (e) { console.warn('kit', 'ecg leads', e); } try { const { mountEmerge } = await import('./or_emerge.js'); periop.kit(mountEmerge({ world, hands, periop })); } catch (e) { console.warn('kit', 'eyes and emergence by hand', e); } try { const { mountSteps } = await import('./or_steps.js'); periop.kit(mountSteps({ world, hands, periop })); } catch (e) { console.warn('kit', 'mouth, lash, stethoscope and tube tape by hand', e); } const { mountReachBar } = await import('./reach_bar.js'); periop.kit(mountReachBar({ world, hands, periop })); try { const { mountVitalsStrip } = await import('./vitals_strip.js'); periop.kit(mountVitalsStrip({ world, periop })); } catch (e) { console.warn('kit', 'vitals strip', e); } } catch (e) { console.warn('kit', 'airway by hand', e); } } catch (e) { console.warn('kit', 'or machine and carts', e); } } catch (e) { console.warn('pre-op holding and the operating room could not be set up', e); }
    try { const { mountNeuraxial } = await import('./neuraxial.js'); neuraxial = await mountNeuraxial({ world, state, persist, ui: places, clinical: () => exhibits.clinical, periop, enterHall, wipe }); places.register(neuraxial.open); const frame = world.onFrame; world.onFrame = (dt) => { frame(dt); neuraxial.update(dt); }; } catch (e) { console.warn('the procedure room, the labor room and the regional bay could not be set up', e); }      // spinal case, labor epidural, the bay's stretcher
    try { const { mountMonitorBig } = await import('./monitor_big.js'); monbig = mountMonitorBig({ world, hands, clinical: () => exhibits.clinical, layer: document.body }); const frame = world.onFrame; world.onFrame = (dt) => { frame(dt); monbig.update(dt); }; } catch (e) { console.warn('the enlarged monitor could not be set up', e); }      // tap a monitor's screen: it fills the screen, drawn at the device's resolution
    try { const { frameScroll } = await import('./frame_scroll.js'); frameScroll($('deskFrame')); } catch (e) { console.warn('frame scrolling', e); }      // the workstation frame scrolls with one finger on a phone
    try { const { mountXR } = await import('./xr.js'); mountXR({ world, hands, periop, places, clinical: () => exhibits.clinical, monbig: () => monbig }); } catch (e) { console.warn('XR could not be set up', e); }      // glasses and headsets: one "Enter XR" button, shown only where the browser offers an immersive session
    veil(true, 'Getting the rooms ready', 0.96); await world.warm();      // every shader compiled and texture uploaded now, not in the frame a room is first seen
    if (Q.get('shot')) { world.resume(); world.bookmark(Q.get('shot')); }
  }
  world.resume(); veil(false); window.__ov = { state, world, hall, scan, places, exhibits, periop, hands, neuraxial, save, summary, program, monbig };
  if (!Q.get('shot')) { places.arrive({ fresh, from }); program && program.announce(); if (Q.get('go')) places.direct(Q.get('go'), Q.get('mode')); }
}

// ---------- the anatomy gallery's plexus exhibit ----------
async function enterHall(mode, where) { return openHall(mode, where).catch(failed('The exhibit')); }
async function openHall(mode, where = 'gallery') {
  world && world.pause(); screen('hall');
  if (where === 'regional' && world) { $('world').hidden = false; document.body.dataset.bay = '1'; } else delete document.body.dataset.bay;      // opened at the bay's stretcher: the room stays in view beside the model
  if (!hall) { veil(true, 'Opening the exhibit', 0.5); const [{ createAtlas }, { mountLearn }] = await Promise.all([import('./atlas.js'), import('./learn.js')]); const atlas = await createAtlas($('hallStage'), { touch }); let earned = null;
    const learn = mountLearn({ atlas, state, els: { panel: $('hPanel'), bar: $('hBar'), tip: $('hTip'), labels: $('hLabels'), head: $('hHead') }, onReward: (e) => { earned = e; }, onExit: () => { atlas.stop(); const e = earned; earned = null; wipe(() => enterWorld({ from: { hall: true, earned: e } })); } }); hall = { atlas, learn }; }
  hall.learn.where = where; hall.learn.go(mode && mode !== 'menu' ? mode : 'menu');
  hall.atlas.start(); veil(false); window.__ov = { state, world, hall, scan, places, exhibits, periop, hands, neuraxial, save, summary, program, monbig };
}
// ---------- the airway and neck exhibit (scan and structure) ----------
async function enterScan(mode) { return openScan(mode).catch(failed('The exhibit')); }
async function openScan(mode) {
  world && world.pause(); screen('scan');
  if (!scan) { veil(true, 'Opening the exhibit', 0.5); const { mountScan } = await import('./scan.js'); scan = await mountScan({ state, touch, persist, els: { stage: $('scanStage'), head: $('sHead'), panel: $('sPanel'), bar: $('sBar'), slices: $('sSlices'), labels: $('sLabels'), tip: $('sTip') }, onExit: (earned) => { scan.stop(); wipe(() => enterWorld({ from: { scan: true, earned } })); } }); }
  scan.go(mode || 'menu'); scan.start(); veil(false); window.__ov = { state, world, hall, scan, places, exhibits, periop, hands, neuraxial, save, summary, program, monbig };
}

// ---------- the mark is the menu: direct study without walking, settings, identity ----------
$('mark').addEventListener('click', () => {
  if (!getSession() || !state) return; let m = $('menu'); if (m) return m.remove();
  m = document.createElement('div'); m.id = 'menu'; m.className = 'card menu'; const sm = summary(state);
  m.innerHTML = `<small>${state.character?.name || getSession().displayName}</small><p class="fine" style="margin-bottom:10px">${sm.attempts ? `Unaided: identified ${sm.identified ?? '–'}% · applied ${sm.applied ?? '–'}% · ${sm.due} due` : 'No answers recorded yet.'}</p>
    <button class="row" data-m="study">Study directly</button><button class="row" data-m="program">Your program<span class="sub">${STAGES.find((q) => q.id === programStage(state)).label}</span></button><button class="row" data-m="record">Your record</button><button class="row" data-m="settings">Settings</button><button class="row" data-m="character">Change character</button><button class="row" data-m="mute">Sound ${isMuted() ? 'off' : 'on'}</button><button class="row" data-m="credits">Credits</button><button class="row" data-m="classic">Classic Overlord</button><button class="row" data-m="signout">Sign out</button>`;
  document.body.appendChild(m);
  m.querySelectorAll('[data-m]').forEach((b) => b.onclick = async () => { m.remove(); const k = b.dataset.m;
    if (k === 'mute') return setMuted(!isMuted());
    if (k === 'study' || k === 'record' || k === 'settings' || k === 'program' || k === 'credits') { if (document.body.dataset.screen !== 'world') { hall && hall.atlas.stop(); scan && scan.stop(); await enterWorld(); } return places.sheet(k); }
    if (k === 'character') { world && world.pause(); hall && hall.atlas.stop(); scan && scan.stop(); showCharacter(true); } else if (k === 'classic') { persist(); location.href = '../index.html'; } else { persist(); veil(true, 'Sending your work to the server'); await signOut(); location.reload(); } });
});

// A resumed session may be behind another device, so settle the save before anything loads it.
if (getSession()) {
  if (isSynced()) { veil(true, 'Catching up'); syncSession().finally(afterAuth); } else afterAuth();
} else { screen('gate'); veil(false); }
