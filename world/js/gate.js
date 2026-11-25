// gate.js: the sign-in card tells the truth about account creation.
//
// A server can be run with registration closed (the pilot is: accounts are made by the person running it). The card used
// to show "Create account" regardless, and the button only failed when pressed. Now, when the server says registration is
// closed, the button is removed and the card says where accounts come from. With registration open, or with no server
// behind the page, nothing changes.
import { probe, serverInfo } from '../../core/sync.js';

export const CLOSED_NOTE = 'Accounts for this pilot are issued by the person running it. Sign in with the username and password you were given.';

export async function applyRegistration(doc = document) {
  try { await probe(); } catch { return false; }
  const h = serverInfo();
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
