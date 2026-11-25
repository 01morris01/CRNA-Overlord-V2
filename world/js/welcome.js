// welcome.js: the card a new student sees on first arrival. It says how to move with what they are holding (keys and mouse,
// or thumbs), and offers the two places to start: a patient, or the anatomy. Until 2026-11-23 nothing on arrival showed the
// controls (they were under Settings) and the one line of direction pointed only at the plexus plinth until six other things
// were done, so pre-op holding was found by knowing where it was (docs/pilot/JOURNEY.md D7).
//
// It is not a panel: it does not take the camera, does not stop you walking, and does not hide the goal line. It goes away
// when you close it, choose a route, or open anything in the building, and the save remembers that you have seen it
// (progress.sawWelcome), so a second device does not show it again. Settings can bring it back.
export const KEYS = [['W A S D', 'or the arrow keys: walk'], ['Mouse', 'click the picture once, then move the mouse to look. Esc gives the pointer back'], ['Q and R', 'turn left and right without the mouse'], ['E', 'open what you are standing at'], ['Shift', 'walk slowly'], ['V', 'your own eyes, or the view from behind']];
export const TOUCH = [['Left thumb', 'walk: push further to go faster'], ['Right thumb', 'look around'], ['Open', 'the button that appears when you stand at something'], ['Tap the floor', 'walk to that spot']];

/** The card's markup. Pure, so the wording can be checked without a browser. `touch`: true on a phone or tablet. */
export function welcomeHTML({ name = '', touch = false, hasPatients = true } = {}) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'), rows = (list) => `<dl class="keys">${list.map(([k, t]) => `<dt>${esc(k)}</dt><dd>${esc(t)}</dd>`).join('')}</dl>`;
  return `<button class="x" data-w="close" aria-label="Close this card">Close</button><small>First visit</small><h2>Welcome${name ? ', ' + esc(name) : ''}.</h2>
    <h3>How to move</h3>${rows(touch ? TOUCH : KEYS)}
    <details><summary>${touch ? 'With a keyboard and mouse' : 'On a phone or tablet'}</summary>${rows(touch ? KEYS : TOUCH)}</details>
    <h3>Where to start</h3>
    ${hasPatients ? '<button class="row go" data-w="patient"><b>See a patient</b><span>Takes you to a bay in pre-op holding: chart, interview, care plan, then the operating room.</span></button>' : ''}
    <button class="row${hasPatients ? '' : ' go'}" data-w="plinth"><b>Start with the anatomy</b><span>Takes you to the lit plinth in the gallery: the brachial plexus.</span></button>
    <button class="row quiet" data-w="close"><b>Look around first</b><span>The line at the top left always says where to go next.</span></button>
    <p class="fine">Practice on fictional patients and a simulator. Not for clinical use. This card is under Settings whenever you want it again.</p>`;
}

export function mountWelcome({ host, state, persist, touch, onRoute, hasPatients = () => true }) {
  const P = (state.game.progress ||= {}); let el = null;
  function hide(seen = true) { if (!el) return; el.remove(); el = null; if (seen && !P.sawWelcome) { P.sawWelcome = true; persist(); } }
  function show(force = false) {
    if (el || (P.sawWelcome && !force)) return false;
    el = document.createElement('aside'); el.className = 'hud welcome'; el.id = 'wWelcome'; el.setAttribute('aria-label', 'How to move and where to start');
    el.innerHTML = welcomeHTML({ name: state.character && state.character.name, touch, hasPatients: hasPatients() }); host.appendChild(el);
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-w]'); if (!b) return; const k = b.dataset.w; hide(); if (k !== 'close') onRoute(k); });
    return true;
  }
  return { show, hide, get open() { return !!el; } };
}
