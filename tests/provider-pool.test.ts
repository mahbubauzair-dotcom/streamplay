/**
 * Seven-line provider configuration + Connection Pool Manager unit tests.
 *
 * Network-free: only state machines, classification, lease arithmetic and
 * snapshot safety are exercised here. Live provider behavior (real playback,
 * real failover, real account checks) is verified against the authorized
 * sources in the preview environment — this suite cannot and does not claim
 * those work; it pins the pool's decision logic.
 *
 * Run: bun test tests/provider-pool.test.ts
 */
import { describe, test, expect, beforeEach } from "bun:test"
import {
  getProviderConfig,
  describeSlots,
  resetProviderConfigCache,
  normalizeBaseUrl,
  type ProviderConfig,
} from "../src/lib/provider/config"
import {
  resetPool,
  selectLine,
  acquireLease,
  releaseLease,
  recordFailure,
  recordSuccess,
  recordReported,
  recordFailover,
  snapshotLine,
  snapshotEvents,
  renewLeasesForStream,
  activeLeaseCount,
  isContentFailure,
} from "../src/lib/provider/pool"
import {
  classifyHttpFailure,
  classifyBadBody,
} from "../src/lib/provider/upstream"

const BASE = "http://panel.example.net:80"

function setEnv(lines: number[], base = BASE) {
  delete process.env.STREAMPLAY_PROVIDER_BASE_URL
  for (let i = 1; i <= 7; i++) {
    delete process.env[`STREAMPLAY_LINE_${i}_USER`]
    delete process.env[`STREAMPLAY_LINE_${i}_PASS`]
    delete process.env[`STREAMPLAY_LINE_${i}_MAX_CONN`]
    delete process.env[`STREAMPLAY_LINE_${i}_LABEL`]
    delete process.env[`STREAMPLAY_LINE_${i}_ACTIVE_FROM`]
  }
  process.env.STREAMPLAY_PROVIDER_BASE_URL = base
  for (const n of lines) {
    process.env[`STREAMPLAY_LINE_${n}_USER`] = `user${n}secreta`
    process.env[`STREAMPLAY_LINE_${n}_PASS`] = `pass${n}secretb`
  }
  resetProviderConfigCache()
  resetPool()
}

beforeEach(() => {
  setEnv([1, 2, 3])
})

describe("provider config", () => {
  test("parses seven slots — configured vs missing, without leaking secrets", () => {
    setEnv([1, 2, 3, 5])
    const cfg: ProviderConfig = getProviderConfig()
    expect(cfg.configured).toBe(true)
    expect(cfg.configuredCount).toBe(4)
    expect(cfg.missing).toEqual([4, 6, 7])
    expect(cfg.lines.map((l) => l.id).sort()).toEqual([1, 2, 3, 5])
    expect(cfg.baseUrl).toBe("http://panel.example.net")

    const slots = describeSlots()
    expect(slots.slots).toHaveLength(7)
    expect(slots.configuredCount).toBe(4)
    // SECURITY: no snapshot ever carries a secret
    const blob = JSON.stringify(slots)
    expect(blob).not.toContain("user1secreta")
    expect(blob).not.toContain("pass1secretb")
    expect(blob).not.toContain("pass")
  })

  test("empty / partial env → not configured, missing slots reported", () => {
    setEnv([])
    const cfg = getProviderConfig()
    expect(cfg.configured).toBe(false)
    expect(cfg.missing).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  test("base url normalization adds scheme, strips slashes, drops default ports", () => {
    expect(normalizeBaseUrl("panel.example.net:80")).toBe("http://panel.example.net")
    expect(normalizeBaseUrl("http://host.example/")).toBe("http://host.example")
    expect(normalizeBaseUrl("https://host.example//")).toBe("https://host.example")
    expect(normalizeBaseUrl("http://host.example:8080/")).toBe("http://host.example:8080")
    expect(normalizeBaseUrl("")).toBe(null)
  })

  test("invalid per-line MAX_CONN falls back to 1; valid values are kept", () => {
    setEnv([1, 2])
    process.env.STREAMPLAY_LINE_1_MAX_CONN = "0" // invalid → 1
    process.env.STREAMPLAY_LINE_2_MAX_CONN = "2" // valid
    resetProviderConfigCache()
    const cfg = getProviderConfig()
    expect(cfg.lines.find((l) => l.id === 1)?.maxConn).toBe(1)
    expect(cfg.lines.find((l) => l.id === 2)?.maxConn).toBe(2)
  })

  test("per-line LABEL is sanitized, ACTIVE_FROM is calendar-validated", () => {
    setEnv([4, 5])
    process.env.STREAMPLAY_LINE_4_LABEL = "store-a <script>"
    process.env.STREAMPLAY_LINE_4_ACTIVE_FROM = "2026-10-18"
    process.env.STREAMPLAY_LINE_5_ACTIVE_FROM = "2026-13-45" // invalid calendar date
    resetProviderConfigCache()
    const cfg = getProviderConfig()
    expect(cfg.lines.find((l) => l.id === 4)?.label).toBe("store-a script")
    expect(cfg.lines.find((l) => l.id === 4)?.activeFrom).toBe("2026-10-18")
    expect(cfg.lines.find((l) => l.id === 5)?.activeFrom).toBe(null)
    const slots = describeSlots()
    const s4 = slots.slots.find((s) => s.id === 4)
    expect(s4?.label).toBe("store-a script")
    expect(s4?.activeFrom).toBe("2026-10-18")
    // SECURITY: metadata channels still never leak secrets
    expect(JSON.stringify(slots)).not.toContain("pass4secretb")
  })

  test("LABEL charset strip cannot smuggle credentials or URLs", () => {
    setEnv([1])
    process.env.STREAMPLAY_LINE_1_LABEL = "u=user1secreta; p=http://x"
    resetProviderConfigCache()
    const cfg = getProviderConfig()
    expect(cfg.lines[0].label).toBe("uuser1secreta phttpx")
    expect(cfg.lines[0].label).not.toContain("=")
    expect(cfg.lines[0].label).not.toContain("//")
  })
})

describe("line selection + leases", () => {
  test("round-robins healthy lines and respects stream affinity", () => {
    const a = selectLine("chA")
    const b = selectLine("chB")
    expect(a.ok && b.ok).toBe(true)
    if (a.ok && b.ok) {
      expect(a.line.id).not.toBe(b.line.id)
      // affinity: the same stream keeps its line
      const again = selectLine("chA")
      expect(again.ok && again.line.id === a.line.id).toBe(true)
    }
  })

  test("never exceeds maxConn per line — busy pool reports all_busy", () => {
    // three configured lines, one slot each
    const first = selectLine("s1")
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const l1 = first.line.id
    const others = [1, 2, 3].filter((n) => n !== l1)
    expect(acquireLease(others[0] as 1, "s2")).toBe(true)
    expect(acquireLease(others[1] as 1, "s3")).toBe(true)
    // all three slots now held (s1's lease came from selectLine)
    const busy = selectLine("s4")
    expect(busy.ok).toBe(false)
    if (!busy.ok) expect(busy.error).toBe("all_busy")
    // releasing frees a slot again
    releaseLease(l1, "s1")
    expect(selectLine("s4").ok).toBe(true)
  })

  test("not-configured provider is reported safely", () => {
    setEnv([])
    const sel = selectLine("x")
    expect(sel.ok).toBe(false)
    if (!sel.ok) expect(sel.error).toBe("provider_not_configured")
  })

  test("lease renewal keeps streams alive; renewLeasesForStream refreshes all holders", () => {
    const sel = selectLine("streamX")
    expect(sel.ok).toBe(true)
    if (!sel.ok) return
    expect(renewLeasesForStream("streamX")).toBe(true)
    expect(renewLeasesForStream("never-seen")).toBe(false)
    expect(activeLeaseCount(sel.line.id)).toBe(1)
  })
})

describe("failure classification", () => {
  test("geo/forbidden/404 are content-level (never cycled)", () => {
    expect(classifyHttpFailure(451)).toBe("region_locked")
    expect(classifyHttpFailure(403)).toBe("region_locked")
    expect(classifyHttpFailure(404)).toBe("content_gone")
    expect(classifyHttpFailure(410)).toBe("content_gone")
    expect(isContentFailure("region_locked")).toBe(true)
    expect(isContentFailure("content_gone")).toBe(true)
  })

  test("a 403 whose body reports connection exhaustion is a line failure, not geo", () => {
    expect(classifyHttpFailure(403, "You have exceeded the maximum number of connections")).toBe(
      "connections_full"
    )
    expect(classifyHttpFailure(429)).toBe("connections_full")
  })

  test("auth and transient statuses classify correctly", () => {
    expect(classifyHttpFailure(401)).toBe("auth_invalid")
    expect(classifyHttpFailure(500)).toBe("upstream_error")
    expect(classifyHttpFailure(503)).toBe("upstream_error")
    expect(classifyBadBody("maximum connections reached")).toBe("connections_full")
    expect(classifyBadBody("all good #EXTM3U")).toBe(null)
  })

  test("panel 'no server able to play' means the CHANNEL is offline — never cycled", () => {
    // observed real-world body: 503 from the panel when a channel has no backend
    expect(
      classifyHttpFailure(503, "<title>503 - No server is currently able to play this stream.</title>")
    ).toBe("content_gone")
    expect(classifyBadBody("stream not available")).toBe("content_gone")
    // it is content-level, so the pool records it without penalizing the line
    expect(isContentFailure("content_gone")).toBe(true)
  })

  test("panel 'credentials were not accepted' 403 is a LINE fault (failover), not geo", () => {
    // observed real-world body: 403 from the panel for a wrong password
    expect(
      classifyHttpFailure(403, "<title>403 - These credentials were not accepted.</title>")
    ).toBe("auth_invalid")
    // while a body-less 403 stays a genuine restriction (report, never cycle)
    expect(classifyHttpFailure(403, "")).toBe("region_locked")
  })
})

describe("pool state machine", () => {
  test("banned/expired/invalid lines are retired and skipped", () => {
    const sel = selectLine("c1")
    expect(sel.ok).toBe(true)
    if (!sel.ok) return
    const id = sel.line.id
    recordFailure(id, "account_banned", { channelId: "c1" })
    expect(snapshotLine(id, true, 1).status).toBe("dead")
    // subsequent selections never hand out the dead line while others exist
    for (let i = 0; i < 4; i++) {
      const s = selectLine("other")
      if (s.ok) expect(s.line.id).not.toBe(id)
    }
    const events = snapshotEvents()
    expect(events.some((e) => e.action === "marked-dead" && e.line === id)).toBe(true)
    // snapshot stays credential-free
    expect(JSON.stringify(events)).not.toContain("secret")
  })

  test("transient failures apply escalating cooldown, success resets", () => {
    const sel = selectLine("c2")
    expect(sel.ok).toBe(true)
    if (!sel.ok) return
    const id = sel.line.id
    recordFailure(id, "timeout", { channelId: "c2" })
    const after1 = snapshotLine(id, true, 1)
    expect(after1.status).toBe("cooldown")
    const cd1 = after1.cooldownRemainingSec
    expect(cd1).toBeGreaterThan(0)
    recordFailure(id, "timeout", { channelId: "c2" })
    const after2 = snapshotLine(id, true, 1)
    expect(after2.cooldownRemainingSec).toBeGreaterThanOrEqual(cd1)
    recordSuccess(id)
    const ok = snapshotLine(id, true, 1)
    expect(ok.status).toBe("ok")
    expect(ok.cooldownRemainingSec).toBe(0)
    expect(ok.consecutiveFailures).toBe(0)
    expect(ok.lastOkAt).not.toBeNull()
  })

  test("content failures are reported without penalizing the line", () => {
    const sel = selectLine("c3")
    expect(sel.ok).toBe(true)
    if (!sel.ok) return
    const id = sel.line.id
    recordReported(id, "region_locked", { channelId: "c3" })
    const snap = snapshotLine(id, true, 1)
    expect(snap.status === "ok" || snap.status === "unknown").toBe(true)
    expect(snap.cooldownRemainingSec).toBe(0)
    expect(snapshotEvents().some((e) => e.action === "reported" && e.category === "region_locked")).toBe(true)
  })

  test("failover events carry channel, line, timestamp and sanitized reason", () => {
    recordFailover(1, 2, "timeout", "chan-9")
    const ev = snapshotEvents().find((e) => e.action === "failover")
    expect(ev).toBeDefined()
    if (!ev) return
    expect(ev.channelId).toBe("chan-9")
    expect(ev.line).toBe(1)
    expect(ev.detail).toContain("Line 2")
    expect(ev.category).toBe("timeout")
    expect(new Date(ev.at).getTime()).not.toBeNaN()
    expect(snapshotLine(1, true, 1).failoverCount).toBe(1)
  })
})
