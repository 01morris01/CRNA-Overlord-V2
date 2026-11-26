#!/usr/bin/env node
// secret_check: fails if a tracked (or staged) file looks like a secret. Prints file and rule only, never the value.
// Usage: node tools/secret_check.mjs [--staged]
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
const staged = process.argv.includes('--staged');
const files = execFileSync('git', staged ? ['diff', '--cached', '--name-only', '--diff-filter=ACM'] : ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);
const NAME = [/(^|\/)\.env(\.|$)(?!example)/, /\.pem$/, /id_(rsa|ed25519)$/, /(^|\/)age-key\.txt$/];
const BODY = [
  ['assignment of a secret-named variable', /\b[A-Z0-9_]*(API_KEY|SECRET|TOKEN|PASSWORD)\s*[=:]\s*["']?[A-Za-z0-9_\-\.\/+]{16,}/],
  ['Vercel/AI gateway key', /\bvck_[A-Za-z0-9]{20,}/], ['OpenAI-style key', /\bsk-[A-Za-z0-9_\-]{20,}/], ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ['AWS key id', /\bAKIA[0-9A-Z]{16}\b/], ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/], ['age secret key', /AGE-SECRET-KEY-1[0-9A-Z]{50,}/],
];
const ALLOW = /(^|\/)(node_modules|vendor)\/|\.(png|jpe?g|glb|gltf|bin|mp4|wav|mp3|ktx2|woff2?|pdf)$/i;
const hits = [];
for (const f of files) {
  if (NAME.some((r) => r.test(f))) { hits.push([f, 'secret-like file name']); continue; }
  if (ALLOW.test(f) || !existsSync(f)) continue;
  let s; try { s = readFileSync(f, 'utf8'); } catch { continue; } if (s.length > 2e6) continue;
  for (const [why, r] of BODY) if (r.test(s) && !/secret_check: allow/.test(s)) { hits.push([f, why]); break; }
}
for (const [f, why] of hits) console.log(`SECRET? ${f}: ${why}`);
console.log(hits.length ? `secret_check: ${hits.length} file(s) flagged` : `secret_check: ${files.length} files, none flagged`);
process.exit(hits.length ? 1 : 0);
