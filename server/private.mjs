// private.mjs: an owner-only instance. Nothing is sent, not even a static file, without a signed-in session.
//
// For material that must not be on a server students can reach (review folders whose licence is not settled). Switched on
// with OVERLORD_PRIVATE=1, and used together with OVERLORD_REGISTRATION=closed and a data folder that holds one account.
//
//   * every request needs a session: the bearer token the app already sends on API calls, or the same token in an
//     HttpOnly cookie that the sign-in sets (a browser does not send a bearer token when it fetches a page or a model);
//   * a browser asking for a page without one gets a small sign-in page; anything else gets 401;
//   * OVERLORD_LAN_ONLY=1 also refuses any client that is not this machine or a private-network address;
//   * OVERLORD_BANNER puts a fixed strip with that text on every HTML page, so the build cannot be mistaken for the pilot.
// Open without a session: POST /api/sync/login and GET /api/sync/health (which then says only that it is private).
import { readFileSync } from 'node:fs';

export const COOKIE = 'ov_session';
export const isPrivate = (env = process.env) => env.OVERLORD_PRIVATE === '1';
export const bannerText = (env = process.env) => (env.OVERLORD_BANNER || '').trim().slice(0, 120);

export function cookieToken(req) {
  const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})(?:;|$)`));
  return m ? m[1] : null;
}
export const sessionCookie = (token, maxAgeSeconds = 30 * 86400) => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}`;
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;

/** This machine, or an address inside a private network (10/8, 172.16/12, 192.168/16, link-local, IPv6 unique local). */
export function isLanAddress(addr) {
  const a = String(addr || '').replace(/^::ffff:/, '');
  if (a === '127.0.0.1' || a === '::1') return true;
  if (/^10\./.test(a) || /^192\.168\./.test(a) || /^169\.254\./.test(a)) return true;
  const m = a.match(/^172\.(\d+)\./); if (m && +m[1] >= 16 && +m[1] <= 31) return true;
  return /^f[cd][0-9a-f]{2}:/i.test(a) || /^fe80:/i.test(a);
}

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STRIP = (text) => `<div id="ovPrivateBanner" style="position:fixed;z-index:2147483000;left:0;right:0;bottom:0;padding:5px 12px;background:#b3261e;color:#fff;font:600 13px/1.3 -apple-system,system-ui,sans-serif;text-align:center;pointer-events:none">${esc(text)}</div>`;

/** The sign-in page a browser gets when it asks for a page without a session. It signs in against this server, stores the
 *  session the way the app does (so the app does not ask again), and goes to the page that was asked for. */
export function signInPage(env = process.env) {
  const banner = bannerText(env);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Owner sign-in</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0c0e12;color:#eceae5;font:16px/1.45 -apple-system,system-ui,sans-serif}form{width:min(360px,calc(100vw - 40px))}input,button{display:block;width:100%;box-sizing:border-box;margin:10px 0;padding:12px;border-radius:10px;border:1px solid #555;background:#15181d;color:inherit;font:inherit}button{background:#e8b86a;color:#000;border-color:#e8b86a;font-weight:600}p{color:#a9a59c;font-size:14px}#e{color:#ff8a80;min-height:1.4em}</style></head><body>
<form id="f"><h1 style="font-size:20px;margin:0 0 6px">Owner sign-in</h1><p>${banner ? esc(banner) + '. ' : ''}This address is for the owner only. Nothing here is served without signing in, and accounts cannot be created here.</p>
<input id="u" autocomplete="username" placeholder="Username" required><input id="p" type="password" autocomplete="current-password" placeholder="Password" required><button>Sign in</button><p id="e"></p></form>
${banner ? STRIP(banner) : ''}
<script>document.getElementById('f').addEventListener('submit', async (ev) => { ev.preventDefault(); const u = document.getElementById('u').value.trim(), e = document.getElementById('e'); e.textContent = '';
  try { const r = await fetch('/api/sync/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: document.getElementById('p').value }) }); const j = await r.json();
    if (!r.ok || !j.ok) { e.textContent = j.error || 'Sign-in refused.'; return; }
    try { localStorage.setItem('hemodynamic_overlord_session', JSON.stringify({ userId: u.toLowerCase(), displayName: j.displayName, token: j.token })); } catch (x) { /* the app will ask again */ }
    location.reload(); } catch (x) { e.textContent = 'Could not reach the server.'; } });</script></body></html>`;
}

/** An HTML file with the banner strip put in after <body ...>. */
export function htmlWithBanner(file, env = process.env) {
  const text = readFileSync(file, 'utf8'), banner = bannerText(env);
  if (!banner) return text;
  const m = text.match(/<body[^>]*>/i);
  return m ? text.replace(m[0], m[0] + STRIP(banner)) : STRIP(banner) + text;
}
