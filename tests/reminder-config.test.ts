/**
 * Reminder configuration tests — the 5–10 minute window and Option A/B.
 *
 * Run: bun test tests/reminder-config.test.ts
 */
import { describe, test, expect, afterEach } from "bun:test"
import { reminderConfig } from "../src/lib/reminder"

function setEnv(seconds?: string, mode?: string) {
  if (seconds === undefined) delete process.env.STREAMPLAY_LOGIN_REMINDER_SECONDS
  else process.env.STREAMPLAY_LOGIN_REMINDER_SECONDS = seconds
  if (mode === undefined) delete process.env.STREAMPLAY_LOGIN_REMINDER_MODE
  else process.env.STREAMPLAY_LOGIN_REMINDER_MODE = mode
}

afterEach(() => {
  setEnv(undefined, undefined)
})

describe("login reminder config", () => {
  test("default is 7 minutes (420s), Option A", () => {
    setEnv(undefined, undefined)
    expect(reminderConfig()).toEqual({ seconds: 420, mode: "A" })
  })

  test("threshold clamps to the 5–10 minute operator window", () => {
    setEnv("60", undefined) // below 5 min → clamped up to 300
    expect(reminderConfig().seconds).toBe(300)
    setEnv("3600", undefined) // above 10 min → clamped down to 600
    expect(reminderConfig().seconds).toBe(600)
    setEnv("300", undefined)
    expect(reminderConfig().seconds).toBe(300)
    setEnv("600", undefined)
    expect(reminderConfig().seconds).toBe(600)
    setEnv("540", undefined)
    expect(reminderConfig().seconds).toBe(540)
  })

  test("garbage input falls back to the 420s default", () => {
    setEnv("banana", undefined)
    expect(reminderConfig().seconds).toBe(420)
    setEnv("", undefined)
    expect(reminderConfig().seconds).toBe(420)
  })

  test("mode B (pause & ask) is honored; anything else is A", () => {
    setEnv(undefined, "B")
    expect(reminderConfig().mode).toBe("B")
    setEnv(undefined, "b")
    expect(reminderConfig().mode).toBe("B")
    setEnv(undefined, "A")
    expect(reminderConfig().mode).toBe("A")
    setEnv(undefined, "X")
    expect(reminderConfig().mode).toBe("A")
  })
})
