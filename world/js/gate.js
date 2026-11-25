// gate.js: the sign-in card tells the truth about account creation.
//
// A server can be run with registration closed (the pilot is: accounts are made by the person running it). The card used
// to show "Create account" regardless, and the button only failed when pressed. Now, when the server says registration is
// closed, the button is removed and the card says where accounts come from. With registration open, or with no server
// behind the page, nothing changes.
import { probe, serverInfo } from '../../core/sync.js';

export const CLOSED_NOTE = 'Accounts for this pilot are issued by the person running it. Sign in with the username and password you were given.';

/** On a pilot export there is no offline cache. If this browser still has a worker or a cache from an older build of this
 *  origin, remove them now rather than waiting for the browser's own update check (the server's /sw.js does the same
 *  from the worker's side). localStorage is not touched. Resolves the number of things removed. */
export async function forgetOlderBuild(h = serverInfo()) {
  if (!h || !h.content || h.content.set !== 'pilot-export') return 0;
  let n = 0;
  try { for (const r of await navigator.serviceWorker.getRegistrations()) { await r.unregister(); n++; } } catch { /* no workers here */ }
  try { for (const k of await caches.keys()) { await caches.delete(k); n++; } } catch { /* no cache storage here */ }
  return n;
}

export async function applyRegistration(doc = document) {
  try { await probe(); } catch { return false; }
  const h = serverInfo();
  forgetOlderBuild(h);
  if (!h || h.registration !== 'closed') return false;
  const b = doc.getElementById('gReg');
  if (b) b.remove();
  const err = doc.getElementById('gErr');
  if (err && !doc.getElementById('gIssued')) {
    const p = doc.createElement('p'); p.className = 'fine'; p.id = 'gIssued'; p.textContent = CLOSED_NOTE;
    err.insertAdjacentElement('afterend', p);
  }
  return true;
}
