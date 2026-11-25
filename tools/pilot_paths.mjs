// pilot_paths.mjs: which repository paths the pilot build may not serve or request, as path patterns.
//
// These patterns name only paths that are already in this repository; they say nothing about why a path is excluded (the
// audit itself is private and is not in the repository). They are the committed stand-in for the private list
// (PILOT_DENY_PATHS.txt): tools/pilot_export.mjs and the network checks read the private list as well when it is present
// on the machine (env PILOT_DENY_FILE or ~/Developer/crna-builds/overlord-pilot/rights/PILOT_DENY_PATHS.txt) and fail if
// any path on it is not covered here.
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
export const LEGACY_PATTERNS = [
  /^data\/mock-or-day\//, /^mock-or-day\//, /^data\/questions\/(?!_template|README)/, /^data\/recall-questions[^/]*\.js$/, /^data\/rubrics\//,
  /^crisis-sim\/sim\/scenarios\/(cn_preassessment_|emergence_residual_block_|rsi_failed_first_attempt_|rsi_full_stomach_|standard_iv_healthy_)/, /^crisis-sim\/test\/rubric-data\.test\.js$/,
  /^analysis\//, /^legacy\//, /^ultrasound\/(samples|clips|reference)\//, /^ui\/(modelPlanSpecs|regionalBlocks\.data)\.js$/,
  /^assets\/maps\/pathophysiology-world\.png$/, /^(IMPLEMENTATION_COMPLETE_SUMMARY|PATHOPHYSIOLOGY_MAP_SETUP)\.md$/,
  /^docs\/(case-clinical-sourcing\.md|superpowers\/specs\/2026-07-15-rubric-scoring-design\.md|overlord-world\/(CONTENT-VERIFICATION\.md|plexus-audit(-source)?\.json))$/, /^tools\/audit_plexus\.py$/,
];
// Paths the private list names that the world cannot load without, or that wait on the owner. Each is reported by name in
// every check and in the export manifest; none is silently let through.
export const PENDING = {
  'world/data/plexus.js': 'static import of the world; the one flagged line was reworded on pilot/original-content; awaiting a re-run of the overlap checker and the owner\'s clearance',
  'world/data/regional.js': 'static import of the world; the audit left it to the owner\'s decision (measured overlap below thresholds)',
  'assets/audio/narration/': 'narration: the words are the project\'s own lesson lines; exported by default, limited to recordings whose words match a caption shown today. Whether the ElevenLabs plan covers distribution is the owner\'s check (assets/LICENSES.md). --no-narration leaves it out',
};
export const isPending = (p) => Object.keys(PENDING).some((k) => (k.endsWith('/') ? p.startsWith(k) : p === k));
export const isLegacyPath = (p) => LEGACY_PATTERNS.some((re) => re.test(String(p).replace(/^\/+/, '')));
/** The private list, if this machine has it: { file, paths } or null. Lines ending in "/" are directories. */
export function privateDenyList() {
  const file = process.env.PILOT_DENY_FILE || `${homedir()}/Developer/crna-builds/overlord-pilot/rights/PILOT_DENY_PATHS.txt`;
  if (!existsSync(file)) return null;
  return { file, paths: [...new Set(readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')))] };
}
export const onPrivateList = (list, p) => !!list && list.paths.some((d) => (d.endsWith('/') ? p.startsWith(d) : p === d));
/** Paths on the private list that neither the patterns nor PENDING cover (must be empty). */
export const uncovered = (list) => (list ? list.paths.filter((p) => !isLegacyPath(p) && !isPending(p)) : []);
