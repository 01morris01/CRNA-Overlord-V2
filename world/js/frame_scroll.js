/** frame_scroll.js: a page shown inside the world in a frame (the Student Workstation in #deskFrame) scrolls with one finger.
 *
 *  The owner's phone (iPhone, Chrome, 28 Nov 2026) could not scroll the pre-anesthesia assessment in the workstation frame; the
 *  same page scrolled when opened on its own. On that test the world itself ran inside the device-test page's frame, so the
 *  workstation was a frame inside a frame. iOS browsers (all WebKit) hand a finger's scroll to a frame's own document scroll
 *  unreliably when frames are nested; a scrolling ELEMENT inside the frame is a separate native scroll area and does not depend on
 *  that. So, on touch screens, the framed page's body becomes the scroll area: html is fixed to the frame's height and body scrolls
 *  inside it. Sticky headers keep working (they stick to the body now). Calls the page makes to scroll its window to the top are
 *  passed on to the body, so a new step still starts at its top.
 *
 *  This is a hypothesis about the cause, shown only in Chromium's touch emulation (tools/or_monitors_check.py): it needs the
 *  owner's phone to confirm. Nothing in the framed page itself is changed; the style is added from the world when the frame loads.
 *  Stream pilot/preop2 owns the page (student.html); this file is the world's side only.
 */
const CSS = `html { height: 100% !important; overflow: hidden !important; }
body { height: 100% !important; min-height: 0 !important; overflow-y: auto !important; overflow-x: hidden; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-x pan-y; }`;

export function frameScroll(frame, { when = () => matchMedia('(pointer: coarse)').matches } = {}) {
  if (!frame) return null;
  const apply = () => {
    let d, w; try { d = frame.contentDocument; w = frame.contentWindow; } catch { return; }      // another origin: leave it alone
    if (!d || !d.head || !d.body || !w || d.location.href === 'about:blank' || !when()) return;
    if (!d.getElementById('ovFrameScroll')) { const s = d.createElement('style'); s.id = 'ovFrameScroll'; s.textContent = CSS; d.head.append(s); }
    if (!w.__ovScrollBridge) { const orig = w.scrollTo.bind(w), body = d.body; w.__ovScrollBridge = true;
      w.scrollTo = (...a) => { try { orig(...a); } catch { /* ignore */ } try { if (typeof a[0] === 'object' && a[0]) body.scrollTo(a[0]); else body.scrollTo(a[0] || 0, a[1] || 0); } catch { /* ignore */ } }; }
  };
  frame.addEventListener('load', apply); apply();
  return { apply };
}
