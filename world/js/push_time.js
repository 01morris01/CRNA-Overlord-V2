// push_time.js: how much real time a held plunger is credited with per frame.
// The room's frame time is clamped at 0.05 s (institute.js), so below 20 frames a second a push that used it delivered less
// per real second. A hand push is in real time, so it reads the clock itself. STALL_S bounds one frame's credit so a hidden
// tab or a long hitch cannot empty a syringe in a single frame (engineering assumption, not a clinical number).
export const STALL_S = 0.25;
export function pushSeconds(lastMs, nowMs) { const s = (nowMs - lastMs) / 1000; return s > 0 ? Math.min(s, STALL_S) : 0; }
