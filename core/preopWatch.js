// preopWatch.js: notices when the Student Workstation has written pre-op work, and queues it for the server.
// The workstation's modules write their keys directly and know nothing about accounts or sync, and stay that way; this
// looks every two seconds at what they wrote (core/auth.js notePreop) and sends it when the page is hidden or closed.
// Loaded by student.html and by the world. Inside the world's own frame the world does the watching, so this stands down.
import { notePreop, flushSaves, catchUp } from './auth.js';

let timer = null;
export function startPreopWatch({ every = 2000 } = {}) {
  if (timer || typeof window === 'undefined') return;
  timer = setInterval(notePreop, every);
  addEventListener('pagehide', () => { notePreop(); flushSaves(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { if (notePreop()) flushSaves(); } else catchUp(); });
}
