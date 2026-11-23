// credits_check.mjs: the in-app credits (data/world/credits.json) must cover every attribution the licence record requires.
//   node tools/credits_check.mjs
// Reads assets/LICENSES.md. Fails when: the CC BY 3.0 line it says "must be displayed" is not in the credits word for
// word; an author in the equipment table is missing; a named attribution-required source is missing; an entry lacks a
// field the licences ask for (title, creator, licence, and for changed works a statement of the change).
import { readFileSync } from 'node:fs';
const root = new URL('..', import.meta.url);
const md = readFileSync(new URL('assets/LICENSES.md', root), 'utf8');
const credits = JSON.parse(readFileSync(new URL('data/world/credits.json', root), 'utf8'));
const items = credits.sections.flatMap((s) => s.items.map((it) => ({ ...it, section: s.heading })));
const required = items.filter((it) => it.section === 'Attribution required');
const hay = JSON.stringify(items).toLowerCase();
let pass = 0; const fails = [];
const check = (ok, what) => { if (ok) pass++; else fails.push(what); };

// 1. the line the record says must be displayed, word for word
const must = [...md.matchAll(/^> (.+)$/gm)].map((m) => m[1].trim()).join(' ');
check(must.length > 40, 'LICENSES.md no longer states the line that must be displayed');
check(items.some((it) => it.required === must), `the required CC BY 3.0 line is not in the credits word for word: "${must}"`);

// 2. every author in the equipment table
const table = md.split('## Equipment in the operating room')[1] || '';
const rows = [...table.matchAll(/^\| "(.+?)"[^|]*\| ([^|]+?) \| (https:\/\/sketchfab\.com\/[^ |]+) \|/gm)];
check(rows.length >= 13, `expected at least 13 equipment rows in LICENSES.md, found ${rows.length}`);
for (const [, title, author, url] of rows) {
  const hit = required.find((it) => it.source === url);
  check(!!hit, `no credit for ${title} by ${author} (${url})`);
  if (hit) check(hit.creator.toLowerCase().includes(author.split(' (')[0].toLowerCase()), `credit for ${url} does not name ${author}`);
}

// 3. the other attribution-required sources named in the record
for (const [name, needle] of [['TotalSegmentator CT', 'totalsegmentator'], ['Z-Anatomy', 'z-anatomy'], ['BodyParts3D', 'bodyparts3d'], ['Database Center for Life Science', 'database center for life science'],
  ['TheGiwi cuff', 'thegiwi'], ['Nofil.Khan probe', 'nofil.khan'], ['Lee Perry-Smith', 'lee perry-smith'], ['Wasserthal', 'wasserthal']]) check(hay.includes(needle), `no credit names ${name}`);

// 4. any other CC BY / CC BY-SA row in the first table must be represented (catches a new asset added to the record only)
const first = md.split('## Credit that must be displayed')[0];
for (const row of first.split('\n').filter((l) => /^\| `/.test(l) && /CC BY/.test(l))) {
  const files = row.split('|')[1].trim();
  const known = /plexus|headneck|clinical\.glb|hero|nibp_cuff|spo2_probe/.test(files);
  check(known, `LICENSES.md has an attribution-required row this check does not know, so the credits may be missing it: ${files}`);
}

// 5. shape of each required entry
for (const it of required) {
  for (const f of ['title', 'creator', 'licence', 'changes', 'usedIn']) check(typeof it[f] === 'string' && it[f].length > 2, `"${it.title}" lacks ${f}`);
  check(/^https:\/\/creativecommons\.org\/licenses\//.test(it.licenceUrl || ''), `"${it.title}" lacks a link to its licence`);
}
console.log(`credits_check: ${pass} of ${pass + fails.length} pass`);
for (const f of fails) console.log('  FAIL ' + f);
process.exit(fails.length ? 1 : 0);
