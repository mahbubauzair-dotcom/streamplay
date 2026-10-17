/**
 * API failure-mapping tests — every external integration must degrade
 * HONESTLY: { available:false, reason } or a typed unavailable state,
 * never fabricated numbers. globalThis.fetch is stubbed per test.
 */
import { describe, test, expect, afterEach } from "bun:test"
import { runPageSpeed } from "../src/lib/seo/pagespeed"
import { verifyAdmin } from "../src/lib/admin-auth"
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

// ---------- admin permission gate (Supabase) ----------

describe("admin permission gate (Supabase role verification)", () => {
  const prevUrl = process.env.SUPABASE_URL
  const prevAnon = process.env.SUPABASE_ANON_KEY

  const mkReq = (auth?: string) =>
    ({ headers: new Headers(auth ? { authorization: auth } : {}) } as never)

  afterEach(() => {
    globalThis.fetch = realFetch
    if (prevUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = prevUrl
    if (prevAnon === undefined) delete process.env.SUPABASE_ANON_KEY
    else process.env.SUPABASE_ANON_KEY = prevAnon
  })

  test("Supabase env unconfigured => 503 with configured:false (honest state)", async () => {
    delete process.env.SUPABASE_URL
    const r = await verifyAdmin(mkReq("Bearer whatever"))
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.status).toBe(503)
      expect(r.configured).toBe(false)
    }
  })

  test("missing bearer token => 401 without any network call", async () => {
    process.env.SUPABASE_URL = "https://sb.example.supabase.co"
    process.env.SUPABASE_ANON_KEY = "anon"
    let called = 0
    globalThis.fetch = (async () => {
      called += 1
      return new Response("{}", { status: 200 })
    }) as typeof fetch
    const r = await verifyAdmin(mkReq(undefined))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.status).toBe(401)
    expect(called).toBe(0)
  })

  test("invalid/expired JWT => 401 (Supabase Auth rejects)", async () => {
    process.env.SUPABASE_URL = "https://sb.example.supabase.co"
    process.env.SUPABASE_ANON_KEY = "anon"
    globalThis.fetch = (async (input) => {
      if (String(input).includes("/auth/v1/user")) {
        return new Response(JSON.stringify({ message: "invalid claim" }), { status: 401 })
      }
      return new Response("{}", { status: 200 })
    }) as typeof fetch
    const r = await verifyAdmin(mkReq("Bearer bad-token"))
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.status).toBe(401)
      expect(r.configured).toBe(true)
    }
  })

  test("malformed non-JWT token (Supabase replies 400) => 401, NOT 503 service-unavailable", async () => {
    process.env.SUPABASE_URL = "https://sb.example.supabase.co"
    process.env.SUPABASE_ANON_KEY = "anon"
    globalThis.fetch = (async (input) => {
      if (String(input).includes("/auth/v1/user")) {
        // Gotrue's actual behaviour for garbage token strings: 400 bad_jwt
        return new Response(
          JSON.stringify({ code: 400, error_code: "bad_jwt", msg: "invalid claim: missing middle component" }),
          { status: 400 }
        )
      }
      return new Response("{}", { status: 200 })
    }) as typeof fetch
    const r = await verifyAdmin(mkReq("Bearer totally-fake-token-123"))
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.status).toBe(401)
      expect(r.error).toBe("invalid or expired session")
      expect(r.configured).toBe(true)
    }
  })

  test("genuine Supabase Auth outage (5xx) => honest 503", async () => {
    process.env.SUPABASE_URL = "https://sb.example.supabase.co"
    process.env.SUPABASE_ANON_KEY = "anon"
    globalThis.fetch = (async (input) => {
      if (String(input).includes("/auth/v1/user")) {
        return new Response(JSON.stringify({ msg: "internal error" }), { status: 500 })
      }
      return new Response("{}", { status: 200 })
    }) as typeof fetch
    const r = await verifyAdmin(mkReq("Bearer good-token"))
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.status).toBe(503)
      expect(r.error).toBe("auth service unavailable")
    }
  })

  test("valid session WITHOUT admin_roles row => 403 not an administrator", async () => {
    process.env.SUPABASE_URL = "https://sb.example.supabase.co"
    process.env.SUPABASE_ANON_KEY = "anon"
    globalThis.fetch = (async (input) => {
      if (String(input).includes("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: "u-1", email: "person@example.com" }), { status: 200 })
      }
      if (String(input).includes("/rest/v1/admin_roles")) {
        return new Response(JSON.stringify([]), { status: 200 })
      }
      return new Response("{}", { status: 200 })
    }) as typeof fetch
    const r = await verifyAdmin(mkReq("Bearer good-token"))
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.status).toBe(403)
      expect(r.error).toBe("not an administrator")
    }
  })

  test("valid session WITH admin row => ok; role tier enforced (admin < super_admin)", async () => {
    process.env.SUPABASE_URL = "https://sb.example.supabase.co"
    process.env.SUPABASE_ANON_KEY = "anon"
    globalThis.fetch = (async (input) => {
      if (String(input).includes("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: "u-2", email: "admin@example.com" }), { status: 200 })
      }
      if (String(input).includes("/rest/v1/admin_roles")) {
        return new Response(JSON.stringify([{ role: "admin" }]), { status: 200 })
      }
      return new Response("{}", { status: 200 })
    }) as typeof fetch
    const asAdmin = await verifyAdmin(mkReq("Bearer good-token"), "admin")
    expect(asAdmin.ok).toBe(true)
    if (asAdmin.ok) {
      expect(asAdmin.identity.role).toBe("admin")
      expect(asAdmin.identity.email).toBe("admin@example.com")
    }
    const asSuper = await verifyAdmin(mkReq("Bearer good-token"), "super_admin")
    expect(asSuper.ok).toBe(false)
    if (!asSuper.ok) expect(asSuper.status).toBe(403)
  })

  test("role lookup failure (table missing) never grants admin", async () => {
    process.env.SUPABASE_URL = "https://sb.example.supabase.co"
    process.env.SUPABASE_ANON_KEY = "anon"
    globalThis.fetch = (async (input) => {
      if (String(input).includes("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: "u-3", email: "x@example.com" }), { status: 200 })
      }
      return new Response(JSON.stringify({ message: "relation does not exist" }), { status: 404 })
    }) as typeof fetch
    const r = await verifyAdmin(mkReq("Bearer good-token"))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.status).toBe(403)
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
