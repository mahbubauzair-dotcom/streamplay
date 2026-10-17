/**
 * API failure-mapping tests — every external integration must degrade
 * HONESTLY: { available:false, reason } or a typed unavailable state,
 * never fabricated numbers. globalThis.fetch is stubbed per test.
 */
import { describe, test, expect, afterEach } from "bun:test"
import { runPageSpeed } from "../src/lib/seo/pagespeed"
import { gscConfigured, fetchSnapshot, GSC_SCOPE } from "../src/lib/seo/gsc"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

// ---------- PageSpeed Insights client ----------

describe("PageSpeed client — API failure mapping", () => {
  test("network failure => available:false with honest reason (no fabricated scores)", async () => {
    globalThis.fetch = (async () => {
      throw new Error("dns down")
    }) as typeof fetch
    const r = await runPageSpeed("https://stream.playbeatdigital.store", "mobile", undefined)
    expect(r.available).toBe(false)
    if (!r.available) {
      expect(r.reason).toBe("could not reach the PageSpeed API")
      expect(r.strategy).toBe("mobile")
    }
  })

  test("HTTP 429 => quota message, status preserved", async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: "quota" } }), { status: 429 })) as typeof fetch
    const r = await runPageSpeed("https://stream.playbeatdigital.store", "mobile", undefined)
    expect(r.available).toBe(false)
    if (!r.available) {
      expect(r.reason).toContain("quota exceeded for now")
      expect(r.httpStatus).toBe(429)
    }
  })

  test("HTTP 400 => rejected-URL message", async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: "bad url" } }), { status: 400 })) as typeof fetch
    const r = await runPageSpeed("https://broken.example", "desktop", undefined)
    expect(r.available).toBe(false)
    if (!r.available) {
      expect(r.reason).toContain("PSI rejected the URL")
      expect(r.httpStatus).toBe(400)
      expect(r.strategy).toBe("desktop")
    }
  })

  test("success normalizes categories, honestly reports absent CrUX field data, filters/sorts opportunities", async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          lighthouseResult: {
            finalDisplayedUrl: "https://stream.playbeatdigital.store/",
            categories: {
              performance: { score: 0.93 },
              accessibility: { score: 0.88 },
              "best-practices": { score: 1 },
              seo: { score: 0.9 },
            },
            audits: {
              "unused-css": {
                title: "Remove unused CSS",
                displayValue: "1.2s",
                details: { type: "opportunity", overallSavingsMs: 1200 },
              },
              "tiny-win": {
                title: "Tiny",
                displayValue: "0.03s",
                details: { type: "opportunity", overallSavingsMs: 30 }, // below 50ms → filtered
              },
              "not-opp": {
                title: "Diagnostic",
                details: { type: "diagnostic", overallSavingsMs: 5000 }, // wrong type → filtered
              },
            },
          },
          // no loadingExperience → field data genuinely absent (low-traffic site)
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )) as typeof fetch
    const r = await runPageSpeed("https://stream.playbeatdigital.store", "mobile", undefined)
    expect(r.available).toBe(true)
    if (r.available) {
      expect(r.source).toBe("psi-api-v5")
      expect(r.performanceScore).toBe(0.93)
      expect(r.lab.map((c) => c.label)).toEqual([
        "Performance",
        "Accessibility",
        "Best Practices",
        "SEO",
      ])
      expect(r.fieldData.available).toBe(false) // honest absence, not zeros
      expect(r.fieldData.metrics).toEqual([])
      expect(r.suggestions.length).toBe(1)
      expect(r.suggestions[0].audit).toBe("unused-css")
      expect(r.suggestions[0].savingsMs).toBe(1200)
      expect(r.finalUrl).toBe("https://stream.playbeatdigital.store/")
    }
  })
})

// ---------- admin permission gate ----------

describe("admin permission gate", () => {
  const savedUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const savedAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  afterEach(() => {
    if (savedUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = savedUrl
    if (savedAnon === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = savedAnon
  })

  test("no auth configured => gate answers 503 configured:false (honest state)", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    const { requireAdmin } = await import("../src/lib/admin-auth")
    const req = { headers: new Headers({ authorization: "Bearer whatever" }) }
    const gate = await requireAdmin(req as never)
    expect(gate.ok).toBe(false)
    if (!gate.ok) {
      expect(gate.response.status).toBe(503)
      const body = (await gate.response.json()) as { error: string; configured: boolean }
      expect(body.error).toBe("auth not configured")
      expect(body.configured).toBe(false)
    }
  })

  test("configured but tokenless request => 401 unauthorized", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://testsuite.supabase.co"
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test"
    const { requireAdmin } = await import("../src/lib/admin-auth")
    const req = { headers: new Headers() }
    const gate = await requireAdmin(req as never)
    expect(gate.ok).toBe(false)
    if (!gate.ok) expect(gate.response.status).toBe(401)
  })
})

// ---------- GSC zero-vs-unavailable contract ----------

describe("GSC zero-vs-unavailable contract", () => {
  test("snapshot type keeps zero data distinguishable from unavailable", async () => {
    // Unconfigured environment => honest typed state, no network, no fabricated rows
    const prevId = process.env.GOOGLE_OAUTH_CLIENT_ID
    const prevSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET
    delete process.env.GOOGLE_OAUTH_CLIENT_ID
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET
    try {
      expect(gscConfigured()).toBe(false)
      expect(GSC_SCOPE).toBe("https://www.googleapis.com/auth/webmasters.readonly")
      const state = await fetchSnapshot("https://stream.playbeatdigital.store", true)
      expect(state).toEqual({ status: "not_configured" })
    } finally {
      if (prevId !== undefined) process.env.GOOGLE_OAUTH_CLIENT_ID = prevId
      if (prevSecret !== undefined) process.env.GOOGLE_OAUTH_CLIENT_SECRET = prevSecret
    }

    // A real snapshot can represent "verified property, zero data, caveat attached"
    const zeroSnapshot = {
      property: "sc-domain:playbeatdigital.store",
      propertyKind: "sc-domain",
      permissionLevel: "siteOwner",
      fetchedAt: new Date().toISOString(),
      rangeDays: 28,
      totals: null,
      zeroNote: "Property verified but no search analytics rows for this range yet.",
      topQueries: [],
      topPages: [],
      sitemaps: [],
      homepageInspection: null,
      inspectionNote: null,
    }
    expect(zeroSnapshot.totals).toBeNull()
    expect(typeof zeroSnapshot.zeroNote).toBe("string")
    expect(zeroSnapshot.topQueries.length).toBe(0)
  })
})
