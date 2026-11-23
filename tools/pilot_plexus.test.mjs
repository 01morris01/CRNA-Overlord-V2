// The reworded plexus lesson step: anatomy kept, captions and recordings still agree.     node --test tools/pilot_plexus.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LESSON, FILM } from '../world/data/plexus.js';
import { NARRATION } from '../world/data/regional.js';
const step = LESSON[4], manifest = JSON.parse(readFileSync(new URL('../assets/audio/narration/manifest.json', import.meta.url), 'utf8')), spoken = new Set(manifest.clips.map((c) => c.text));
test('the cords step still states the anatomy the verification table lists', () => { const s = step.say;
  assert.match(s, /[Aa]ll three posterior divisions [^.]*posterior cord/); assert.match(s, /superior and middle trunks[^.]*anterior divisions[^.]*lateral cord/); assert.match(s, /anterior division of the inferior trunk[^.]*medial cord/); assert.match(s, /axillary artery/);
  assert.match(s, /into the lateral cord, and the anterior division of the inferior trunk carries on alone as the medial cord\./); assert.deepEqual(step.src, ['H44', 'N1155']); assert.equal(step.title, 'Three cords around an artery.'); });
test('the hands-on lesson steps are shown as text and are not recorded lines, so no clip had to change', () => { for (const st of LESSON) assert.ok(!spoken.has(st.say), st.title); });
test('every recorded line is still the exact caption of a film cue or a regional narration line', () => { const captions = new Set([...FILM.cues.map((c) => c.say), ...NARRATION.map((n) => n.say)]); for (const c of manifest.clips) assert.ok(captions.has(c.text), c.text.slice(0, 50)); assert.equal(manifest.clips.length, 15); });
