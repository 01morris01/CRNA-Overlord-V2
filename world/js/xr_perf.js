/** xr_perf.js: draw-cost reductions that apply only while an XR session is running (8 Dec 2026). NOT SEEN ON A DEVICE: chosen from tools/xr_profile.py
 *  numbers measured in the emulator (IWER) on a desktop GPU; docs/pilot/XR-PERFORMANCE.md has each number and what the device log must show.
 *  Nothing here runs on the flat page: createXRPerf is called by js/xr.js and does nothing until sessionStart(); sessionEnd() puts everything back.
 *
 *  1. The pool's planar reflection. The courtyard pool (institute.js, quality 'high' and 'medium') is a three.js Reflector. A Reflector draws the
 *     whole scene again from the mirrored viewpoint every time it is drawn, for each eye. In the operating room it is 25 m away behind the
 *     walls, nothing in the room can see it, and the room's shell is hidden in AR, yet whenever the head faces its direction the combined
 *     view frustum of the two eyes reaches it, so the scene was drawn four more times a frame (measured: JS 47 ms against 13 ms; tools/xr_profile.py).
 *     While a session is running the pool is kept out of the draw unless the room you are in can see the forecourt (js/institute.js SEES).

 *  2. Transmission glass drawn as plain see-through plastic (the 'low' quality's own treatment, js/institute.js clearCost). A transmissive material
 *     makes three draw the whole opaque scene a second time into its own picture for each view; the drug vials' glass, the syringe barrels, the
 *     machine's windows and the masks are transmissive on 'high' and 'medium'. world.setXRCheap(true) applies the 'low' treatment for the session.
 */
import * as THREE from 'three';

const FORECOURT_SEES = new Set(['forecourt', 'arrival', 'court', 'gallery']);      // the rooms from which the pool can be in view (institute.js SEES: where 'forecourt' is listed)
/** ?xrperf=off or a list (refl,cheap,merge) picks which of the three are used, for before and after runs of tools/xr_profile.py in one build; no parameter: all. */
const WHICH = (() => { try { const v = new URLSearchParams(location.search).get('xrperf'); if (v == null) return { refl: true, cheap: true, merge: true }; const l = v.split(','); return { refl: l.includes('refl'), cheap: l.includes('cheap'), merge: l.includes('merge') }; } catch { return { refl: true, cheap: true, merge: true }; } })();

export function createXRPerf({ world, getRoom = () => (world.P && world.P.room) || null }) {
  let on = false; const hiddenRefl = [], stats = { reflectorsHidden: 0, hiddenReason: null, cheapMaterials: 0 };
  
  function reflectors() { const out = []; world.scene.traverse((o) => { if (o.isReflector) out.push(o); }); return out; }
  function hideReflectors() {
    const room = getRoom(), sees = room && FORECOURT_SEES.has(room); stats.hiddenReason = sees ? 'the room can see the forecourt: pool kept' : `room "${room}" cannot see the pool`;
    if (sees) return;
    for (const r of reflectors()) if (r.visible) { r.visible = false; hiddenRefl.push(r); }
    stats.reflectorsHidden = hiddenRefl.length;
  }
  function restoreReflectors() { for (const r of hiddenRefl) r.visible = true; hiddenRefl.length = 0; stats.reflectorsHidden = 0; }

  return {
    sessionStart() { on = true; if (WHICH.refl) hideReflectors(); if (WHICH.cheap && world.setXRCheap) stats.cheapMaterials = world.setXRCheap(true); },
    sessionEnd() { on = false; restoreReflectors(); if (world.setXRCheap) world.setXRCheap(false); stats.cheapMaterials = 0; },
    state() { return { on, which: WHICH, ...stats }; },
  };
}
