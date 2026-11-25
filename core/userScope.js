/**
 * userScope.js: whose pre-op work a storage key holds.
 *
 * The Student Workstation keeps three things in the browser: the care plan for each patient, the interview with each
 * patient, and the session (which patient is open, which step, the chart-review ticks). Their keys used to carry no user,
 * so on a shared computer the next student to sign in inherited the last one's care plan, interview and unlocked operating
 * room (docs/pilot/JOURNEY.md D2). The keys now carry the signed-in user's id:
 *
 *     overlord.careplan.v1.u.<user>.<patient>      overlord.interview.v1.u.<user>.<patient>      overlord.student.session.v1.u.<user>
 *
 * With nobody signed in (a page opened on its own, a test with a bare storage stub) the keys are the old ones, unchanged.
 * A signed-in user never reads the old keys: what is under them cannot be shown to be theirs.
 *
 * No imports, no window: this is read by the pages, by the checks under Node, and by core/preop.js.
 */
export const SESSION_KEY = 'hemodynamic_overlord_session';
export const PLAN_PREFIX = 'overlord.careplan.v1.';
export const INTERVIEW_PREFIX = 'overlord.interview.v1.';
export const STUDENT_SESSION = 'overlord.student.session.v1';

const enc = (id) => encodeURIComponent(String(id)).replace(/\./g, '%2E');

/** The signed-in user's id as this browser holds it, or null. */
export function userOf(storage = globalThis.localStorage) {
  try { const s = JSON.parse(storage?.getItem?.(SESSION_KEY) ?? 'null'); return s && s.userId ? String(s.userId) : null; } catch { return null; }
}
/** 'u.<user>.' for the signed-in user, '' for nobody. */
export const tagFor = (userId) => (userId ? `u.${enc(userId)}.` : '');
export const userTag = (storage = globalThis.localStorage) => tagFor(userOf(storage));

export const planKey = (storage, patientId, userId = userOf(storage)) => PLAN_PREFIX + tagFor(userId) + patientId;
export const interviewKey = (storage, patientId, userId = userOf(storage)) => INTERVIEW_PREFIX + tagFor(userId) + patientId;
export const studentSessionKey = (storage, userId = userOf(storage)) => (userId ? `${STUDENT_SESSION}.u.${enc(userId)}` : STUDENT_SESSION);

/**
 * One of the three kinds of key, taken apart: { kind: 'plan' | 'interview' | 'session', user: '<encoded id>' | null, patient }.
 * null for any other key.
 */
export function parseKey(key) {
  if (typeof key !== 'string') return null;
  if (key === STUDENT_SESSION) return { kind: 'session', user: null, patient: null };
  if (key.startsWith(STUDENT_SESSION + '.u.')) return { kind: 'session', user: key.slice(STUDENT_SESSION.length + 3), patient: null };
  for (const [kind, prefix] of [['plan', PLAN_PREFIX], ['interview', INTERVIEW_PREFIX]]) {
    if (!key.startsWith(prefix)) continue;
    const rest = key.slice(prefix.length), m = rest.match(/^u\.([^.]+)\.(.+)$/);
    return m ? { kind, user: m[1], patient: m[2] } : { kind, user: null, patient: rest };
  }
  return null;
}
/** Does this key hold the given user's pre-op work (or, with no user, the unscoped kind)? */
export function isMine(key, userId) { const k = parseKey(key); return !!k && k.user === (userId ? enc(userId) : null); }

/** The key with the user taken out: the form two computers exchange over the instructor link, each storing under its own user. */
export function neutralKey(key) {
  const k = parseKey(key); if (!k) return null;
  return k.kind === 'session' ? STUDENT_SESSION : (k.kind === 'plan' ? PLAN_PREFIX : INTERVIEW_PREFIX) + k.patient;
}
/** A neutral key as this browser's signed-in user stores it. */
export function localKey(storage, neutral) {
  const k = parseKey(neutral); if (!k || k.user) return null;
  return k.kind === 'session' ? studentSessionKey(storage) : k.kind === 'plan' ? planKey(storage, k.patient) : interviewKey(storage, k.patient);
}
