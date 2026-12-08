// xrdiag.mjs: the session logs the XR diagnostics (world/js/xr_diag.js) send from a headset (8 Dec 2026).
//
// A headset cannot be relied on to download a file, so the page posts its log here and reads it back by its short code.
// One JSON file per log under <data>/xr-diag/, named by time, code and a random id. Signed in only; each account reads
// only its own (the file records a short hash of the account id, never the id or the display name); a size limit, a
// per-account rate limit and a cap on how many a single account keeps. Whatever carries a credential-like key is refused
// (a log is a description of a device and a run, not of a person). Off with OVERLORD_XR_DIAG=0.
import { mkdirSync, writeFileSync, renameSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { createThrottle } from './ops.mjs';

export const XR_DIAG_LIMITS = { BYTES: 2 * 1024 * 1024, MAX: 40, WINDOW: 60 * 60000, KEEP: 60 };
export const CODE_RE = /^[A-Z]{3}-[0-9]{3}$/;
const FORBIDDEN_KEYS = new Set(['token', 'password', 'authorization', 'cookie', 'email', 'displayname', 'username', 'userid', 'secret', 'apikey']);

/** The first forbidden key found anywhere in a value (depth-limited), or null. */
export function credentialKey(v, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 12) return null;
  if (Array.isArray(v)) { for (const x of v) { const k = credentialKey(x, depth + 1); if (k) return k; } return null; }
  for (const [k, x] of Object.entries(v)) { if (FORBIDDEN_KEYS.has(k.toLowerCase())) return k; const r = credentialKey(x, depth + 1); if (r) return r; }
  return null;
}
const owner = (who) => createHash('sha256').update('xr-diag:' + who.userId).digest('hex').slice(0, 16);

export function openXrDiag(dataDir) {
  const dir = join(dataDir, 'xr-diag');
  mkdirSync(dir, { recursive: true });
  const perUser = createThrottle({ max: XR_DIAG_LIMITS.MAX, windowMs: XR_DIAG_LIMITS.WINDOW });
  const mine = (who) => { const o = owner(who); let out = []; try { out = readdirSync(dir).filter((f) => f.endsWith('.json') && f.includes('_' + o + '_')).sort(); } catch { /* none yet */ } return out; };
  return {
    dir,
    save(who, log, meta = {}) {
      if (!log || typeof log !== 'object' || Array.isArray(log)) return { ok: false, code: 400, error: 'The log must be a JSON object.' };
      if (log.schema !== 'overlord-xr-diag/1') return { ok: false, code: 400, error: 'Not an XR diagnostics log.' };
      if (typeof log.code !== 'string' || !CODE_RE.test(log.code)) return { ok: false, code: 400, error: 'The log has no valid run code.' };
      const bad = credentialKey(log); if (bad) return { ok: false, code: 400, error: `The log carries a field named "${bad}": logs hold no account details.` };
      const text = JSON.stringify({ receivedAt: new Date().toISOString(), owner: owner(who), ...meta, log });
      if (Buffer.byteLength(text) > XR_DIAG_LIMITS.BYTES) return { ok: false, code: 413, error: 'The log is too large.' };
      const wait = perUser.blockedFor(who.userId);
      if (wait) return { ok: false, code: 429, error: 'Too many logs from this account. Try again later.', retryAfter: wait };
      perUser.note(who.userId);
      const id = `${new Date().toISOString().replace(/[:.]/g, '-')}_${owner(who)}_${log.code}_${randomBytes(3).toString('hex')}`;
      const file = join(dir, `${id}.json`), tmp = `${file}.tmp`;
      writeFileSync(tmp, text, 'utf8'); renameSync(tmp, file);
      const all = mine(who); for (const old of all.slice(0, Math.max(0, all.length - XR_DIAG_LIMITS.KEEP))) { try { unlinkSync(join(dir, old)); } catch { /* gone */ } }
      return { ok: true, id, code: log.code, bytes: Buffer.byteLength(text) };
    },
    /** The newest log this account sent (with `code`: the newest with that code), or null. */
    read(who, code = null) {
      if (code != null && !CODE_RE.test(String(code))) return null;
      const files = mine(who).filter((f) => !code || f.includes('_' + code + '_')); if (!files.length) return null;
      try { const o = JSON.parse(readFileSync(join(dir, files[files.length - 1]), 'utf8')); return { id: files[files.length - 1].replace(/\.json$/, ''), receivedAt: o.receivedAt, commit: o.commit || null, log: o.log }; } catch { return null; }
    },
    list(who) { return mine(who).map((f) => f.replace(/\.json$/, '')); },
    count() { try { return readdirSync(dir).filter((f) => f.endsWith('.json')).length; } catch { return 0; } },
  };
}
