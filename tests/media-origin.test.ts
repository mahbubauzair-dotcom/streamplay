/**
 * Same-origin gate for the media relays (/api/zeo/vod, /api/stream-proxy,
 * /api/logo-proxy) — blocks browser-based clones from hotlinking the relays
 * while keeping same-origin playback and native players working.
 *
 * Run: bun test tests/media-origin.test.ts
 */
import { describe, expect, test } from "bun:test"
import { isAllowedMediaOrigin } from "../src/lib/origin"

const HOST = "stream.playbeatdigital.store"

describe("isAllowedMediaOrigin", () => {
  test("no Origin/Referer headers — allowed (native players, same-origin media)", () => {
    expect(isAllowedMediaOrigin(null, null, HOST)).toBe(true)
  })

  test("same-origin Origin header — allowed", () => {
    expect(isAllowedMediaOrigin(`https://${HOST}`, null, HOST)).toBe(true)
  })

  test("same-origin Referer (no Origin) — allowed", () => {
    expect(isAllowedMediaOrigin(null, `https://${HOST}/#/movies`, HOST)).toBe(true)
  })

  test("foreign Origin — blocked (clone site hotlinking)", () => {
    expect(isAllowedMediaOrigin("https://clone-site.example", null, HOST)).toBe(false)
    expect(isAllowedMediaOrigin("http://localhost:9999", null, HOST)).toBe(false)
  })

  test("foreign Referer with no Origin — blocked", () => {
    expect(isAllowedMediaOrigin(null, "https://clone-site.example/watch", HOST)).toBe(false)
  })

  test("Origin: null (sandboxed frame) — blocked", () => {
    expect(isAllowedMediaOrigin("null", null, HOST)).toBe(false)
  })

  test("configured site URL host accepted even when Host differs (proxy fronts)", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://stream.playbeatdigital.store"
    try {
      expect(isAllowedMediaOrigin("https://stream.playbeatdigital.store", null, "vercel-internal")).toBe(true)
    } finally {
      delete process.env.NEXT_PUBLIC_SITE_URL
    }
  })

  test("localhost allowed only for local deployments", () => {
    expect(isAllowedMediaOrigin("http://localhost:3000", null, "localhost:3000")).toBe(true)
    // a production deployment must NOT accept a localhost Origin
    expect(isAllowedMediaOrigin("http://localhost:3000", null, HOST)).toBe(false)
  })

  test("malformed Origin — blocked (fail closed)", () => {
    expect(isAllowedMediaOrigin("not-a-url", null, HOST)).toBe(false)
  })

  test("port stripped from Host comparison (standard ports only via URL hostname)", () => {
    expect(isAllowedMediaOrigin(`https://${HOST}:443`, null, `${HOST}:443`)).toBe(true)
  })
})
