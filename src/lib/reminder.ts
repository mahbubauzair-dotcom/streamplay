/**
 * Login-reminder tuning, shared by the /api/app-config route and tests.
 *
 * The threshold is configurable server-side via STREAMPLAY_LOGIN_REMINDER_SECONDS
 * and is clamped to the operator-approved 5–10 minute window (300–600s);
 * default 7 minutes. Mode: A = remind & keep playing (default), B = pause & ask.
 */
export function reminderConfig(): { seconds: number; mode: "A" | "B" } {
  const raw = process.env.STREAMPLAY_LOGIN_REMINDER_SECONDS
  const parsed = raw && raw.trim() !== "" ? Number(raw.trim()) : NaN
  const seconds = Number.isFinite(parsed) ? Math.min(600, Math.max(300, Math.floor(parsed))) : 420
  const mode = (process.env.STREAMPLAY_LOGIN_REMINDER_MODE ?? "A").trim().toUpperCase() === "B" ? "B" : "A"
  return { seconds, mode }
}
