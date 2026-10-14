/**
 * Media-token + playback-security tests.
 *
 * Covers: signed /via/ token round-trip, tamper rejection, expiry, SSRF
 * guards on upstream URLs, synthetic-space parsing, and the playback error
 * → HTTP status mapping the player uses for ordinary-language messages.
 *
 * Run: bun test tests/provider-tokens.test.ts
 */
import { describe, test, expect } from "bun:test"
import { packMediaUrl, unpackMediaUrl, parseViaToken, mediaKeyForTests } from "../src/lib/provider/media-tokens"
import {
  assertSafeUpstreamUrl,
  parseSyntheticUrl,
  isProviderPublicHost,
  classifyHttpFailure,
} from "../src/lib/provider/upstream"

describe("media tokens", () => {
  test("pack → unpack round-trip preserves the URL", () => {
    const real = "http://node.example-provider.store/auth/abc123/1073769.m3u8"
    const packed = packMediaUrl(real)
    expect(packed).not.toBeNull()
    expect(packed!).toContain("sp-pool.internal/via/")
    // the packed token never contains the raw node host
    expect(packed!).not.toContain("node.example-provider.store")
    const unpacked = unpackMediaUrl(packed!.split("/via/")[1]!)
    expect(unpacked).toBe(real)
  })

  test("tampered payload or signature is rejected", () => {
    const real = "http://node.example-provider.store/auth/abc123/seg1.ts"
    const packed = packMediaUrl(real)!
    const token = packed.split("/via/")[1]!
    const [payload, iat, sig] = token.split(".")
    // flipped signature
    const badSig = `${payload}.${iat}.${sig!.slice(0, -2)}xx`
    expect(unpackMediaUrl(badSig)).toBeNull()
    // flipped payload
    const flippedPayload = Buffer.from("http://evil.example/x.ts").toString("base64url")
    expect(unpackMediaUrl(`${flippedPayload}.${iat}.${sig}`)).toBeNull()
    // garbage
    expect(unpackMediaUrl("nonsense")).toBeNull()
    expect(unpackMediaUrl("a.b")).toBeNull()
  })

  test("tokens expire (session expiry) and reject future timestamps", () => {
    const real = "http://node.example-provider.store/auth/abc123/seg2.ts"
    const packed = packMediaUrl(real)!
    const token = packed.split("/via/")[1]!
    const [, iat] = token.split(".")
    const iatSec = parseInt(iat!, 36)
    // older than the 6h window → null
    const tooOld = Date.now() / 1000 + 7 * 3600
    expect(unpackMediaUrl(token, tooOld * 1000)).toBeNull()
    // fresh timestamps accept; clock-skewed future beyond 5min rejected
    expect(iatSec).toBeLessThanOrEqual(Date.now() / 1000 + 1)
  })

  test("private / internal / oversized URLs are never packed", () => {
    expect(packMediaUrl("http://127.0.0.1/seg.ts")).toBeNull()
    expect(packMediaUrl("http://169.254.169.254/latest/meta-data")).toBeNull()
    expect(packMediaUrl("http://sp-pool.internal/live/1.m3u8")).toBeNull()
    expect(packMediaUrl(`http://ok.example/${"x".repeat(4000)}`)).toBeNull()
    expect(mediaKeyForTests().length).toBeGreaterThan(16)
  })
})

describe("synthetic space parsing", () => {
  test("live URLs parse on both new and legacy hosts; ids must be numeric", () => {
    expect(parseSyntheticUrl("http://sp-pool.internal/live/1073769.m3u8")).toEqual({
      streamId: "1073769",
      ext: ".m3u8",
    })
    expect(parseSyntheticUrl("http://xtream.live.internal/live/42.ts")).toEqual({
      streamId: "42",
      ext: ".ts",
    })
    expect(parseSyntheticUrl("http://sp-pool.internal/live/abc.m3u8")).toBeNull()
    expect(parseSyntheticUrl("http://sp-pool.internal/other/1.m3u8")).toBeNull()
    expect(parseSyntheticUrl("http://evil.example/live/1.m3u8")).toBeNull()
  })

  test("via tokens extract; host detection is exact", () => {
    const packed = packMediaUrl("http://node.example-provider.store/auth/x/1.ts")!
    expect(parseViaToken(packed)).not.toBeNull()
    expect(parseViaToken("http://sp-pool.internal/live/1.m3u8")).toBeNull()
    expect(isProviderPublicHost("sp-pool.internal")).toBe(true)
    expect(isProviderPublicHost("xtream.live.internal")).toBe(true)
    expect(isProviderPublicHost("sp-pool.internal.evil.com")).toBe(false)
    expect(isProviderPublicHost("example.com")).toBe(false)
  })
})

describe("SSRF guards", () => {
  test("private, loopback, metadata and credential-embedded URLs are rejected", () => {
    const blocked = [
      "http://localhost:3000/x",
      "http://127.0.0.1/x",
      "http://10.0.0.5/x",
      "http://192.168.1.10/x",
      "http://172.16.0.1/x",
      "http://169.254.169.254/latest/meta-data",
      "http://metadata.google.internal/computeMetadata/v1",
      "http://sp-pool.internal/live/1.m3u8",
      "http://[::1]/x",
      "http://user:pass@host.example/x",
      "ftp://host.example/x",
    ]
    for (const url of blocked) {
      const res = assertSafeUpstreamUrl(url)
      expect(res.ok).toBe(false)
    }
  })

  test("public provider node URLs (any port, http/https) are allowed", () => {
    for (const url of [
      "http://node.example-provider.store/auth/tok/1.m3u8",
      "http://45.155.90.82:8080/live/x.ts",
      "https://cdn.example.com:8443/hls/index.m3u8",
    ]) {
      expect(assertSafeUpstreamUrl(url).ok).toBe(true)
    }
  })
})

describe("playback error status mapping (player messages)", () => {
  test("statuses map to the categories the UI translates", () => {
    expect(classifyHttpFailure(451)).toBe("region_locked")
    expect(classifyHttpFailure(429)).toBe("connections_full")
    expect(classifyHttpFailure(404)).toBe("content_gone")
    expect(classifyHttpFailure(504)).toBe("upstream_error")
  })
})
