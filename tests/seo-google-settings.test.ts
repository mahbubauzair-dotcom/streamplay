/**
 * SEO Center → Settings & Google credentials suite (Task 28 Part B/C).
 *
 * Covers:
 *  1. Credential validation — Google shapes enforced server-side, clear
 *     semantics, no silent mangling.
 *  2. Masking — the browser only ever sees "••••" + last 4.
 *  3. Resolution order — database (seo_settings) FIRST, environment second,
 *     none last; store availability reported honestly.
 *  4. robots.txt route — public surface crawlable, admin/private/play/API
 *     disallowed, prefix rules can never catch /movies /webseries /live-tv.
 *  5. Source shape — google-settings route: admin reads, super_admin writes;
 *     gsc route wired to DB-aware gscReady()/oauthClient(); responses can
 *     only contain masked values.
 */
import { describe, test, expect, afterEach } from "bun:test"
import {
  maskCredential,
  resolveGoogleCredentials,
  validateGoogleCredential,
  GOOGLE_SETTING_KEYS,
} from "../src/lib/seo/google-credentials"
import robotsDefault from "../src/app/robots"
import { siteUrl } from "../src/lib/seo/site"
import { seoStoreAvailable } from "../src/lib/seo/store"

const ROOT = process.cwd()
const readSrc = (p: string) => {
  const fs = require("node:fs") as typeof import("node:fs")
  return fs.readFileSync(`${ROOT}/${p}`, "utf8")
}

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

/** Stub the PostgREST /rest/v1/seo_settings reads used by getSetting(). */
function stubSettings(rows: { key: string; value: string }[]) {
  globalThis.fetch = (async (input) => {
    const url = String(input)
    if (url.includes("/rest/v1/seo_settings")) {
      const m = url.match(/key=eq\.([^&]+)/)
      const key = m ? decodeURIComponent(m[1]) : null
      const filtered = key ? rows.filter((r) => r.key === key) : rows
      return new Response(JSON.stringify(filtered), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }
    return new Response("{}", { status: 200 })
  }) as typeof fetch
}

// ---------------------------------------------------------------------------
// 1. validation
// ---------------------------------------------------------------------------

describe("google credential validation", () => {
  test("OAuth client ID must end with .apps.googleusercontent.com", () => {
    const bad = validateGoogleCredential("clientId", "1234567890-abcdef")
    expect(bad.ok).toBe(false)
    if (!bad.ok) expect(bad.error).toContain(".apps.googleusercontent.com")
    const good = validateGoogleCredential("clientId", "1234567890-abcdef.apps.googleusercontent.com")
    expect(good.ok).toBe(true)
    if (good.ok) expect(good.value).toBe("1234567890-abcdef.apps.googleusercontent.com")
  })

  test("API key shape: letters/digits/dash/underscore only, 10–255 chars", () => {
    const tooShort = validateGoogleCredential("apiKey", "short")
    expect(tooShort.ok).toBe(false)
    const spaced = validateGoogleCredential("apiKey", "AIzaSy has spaces 12345")
    expect(spaced.ok).toBe(false)
    const good = validateGoogleCredential("apiKey", "AIzaSyA1234567890abcdefghijklmnopqr")
    expect(good.ok).toBe(true)
    if (good.ok) expect(good.value).toBe("AIzaSyA1234567890abcdefghijklmnopqr")
  })

  test("client secret accepts opaque GOCSP-style values, rejects whitespace", () => {
    const good = validateGoogleCredential("clientSecret", "GOCSPX-abc123_-def456")
    expect(good.ok).toBe(true)
    const bad = validateGoogleCredential("clientSecret", "my secret value")
    expect(bad.ok).toBe(false)
    if (!bad.ok) expect(bad.error).toContain("whitespace")
  })

  test("empty string means CLEAR (null), not a stored empty value", () => {
    for (const f of ["apiKey", "clientId", "clientSecret"] as const) {
      const r = validateGoogleCredential(f, "   ")
      expect(r.ok).toBe(true)
      if (r.ok) expect(r.value).toBeNull()
    }
  })
})

// ---------------------------------------------------------------------------
// 2. masking — the ONLY credential shape the browser ever sees
// ---------------------------------------------------------------------------

describe("credential masking", () => {
  test("mask = bullet prefix + last 4 characters; null stays null", () => {
    expect(maskCredential(null)).toBeNull()
    expect(maskCredential("AIzaSyA1234567890abcdefghijklmnopqr")).toBe("••••opqr")
    expect(maskCredential("GOCSPX-abcd")).toBe("••••abcd")
  })
})

// ---------------------------------------------------------------------------
// 3. resolution order — database first, environment fallback, honest status
// ---------------------------------------------------------------------------

describe("google credential resolution", () => {
  const savedEnv = {
    PAGESPEED_API_KEY: process.env.PAGESPEED_API_KEY,
    GOOGLE_OAUTH_CLIENT_ID: process.env.GOOGLE_OAUTH_CLIENT_ID,
    GOOGLE_OAUTH_CLIENT_SECRET: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
  }
  afterEach(() => {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete (process.env as Record<string, string | undefined>)[k]
      else (process.env as Record<string, string | undefined>)[k] = v
    }
  })

  test("database value wins over environment variable", async () => {
    process.env.GOOGLE_OAUTH_CLIENT_ID = "1111111111-fromenv.apps.googleusercontent.com"
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = "env-secret-value-1"
    stubSettings([
      { key: GOOGLE_SETTING_KEYS.clientId, value: "2222222222-fromdb.apps.googleusercontent.com" },
    ])
    const creds = await resolveGoogleCredentials()
    expect(creds.storeAvailable).toBe(true)
    expect(creds.clientId.source).toBe("database")
    expect(creds.clientId.value).toBe("2222222222-fromdb.apps.googleusercontent.com")
    // secret still falls through to env when the DB has no row for it
    expect(creds.clientSecret.source).toBe("environment")
    expect(creds.clientSecret.value).toBe("env-secret-value-1")
  })

  test("absent everywhere => value null with honest null source", async () => {
    delete process.env.GOOGLE_OAUTH_CLIENT_ID
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET
    delete process.env.PAGESPEED_API_KEY
    stubSettings([])
    const creds = await resolveGoogleCredentials()
    expect(creds.clientId).toEqual({ value: null, source: null })
    expect(creds.clientSecret).toEqual({ value: null, source: null })
    expect(creds.apiKey).toEqual({ value: null, source: null })
    expect(creds.storeAvailable).toBe(true)
  })

  test("PAGESPEED env fallback resolves when DB has no key (real deployments)", async () => {
    if (savedEnv.PAGESPEED_API_KEY === undefined) {
      process.env.PAGESPEED_API_KEY = "AIzaTestFallbackKeyForResolution"
    }
    stubSettings([])
    const creds = await resolveGoogleCredentials()
    expect(creds.apiKey.source).toBe("environment")
    expect(creds.apiKey.value).not.toBeNull()
  })
})

// ---------------------------------------------------------------------------
// 4. robots.txt route — real endpoint, correct allow/disallow surface
// ---------------------------------------------------------------------------

describe("robots.txt route (dynamic, replaces static file)", () => {
  const robotsRoute = robotsDefault()
  const rules = robotsRoute.rules[0]
  const disallow = (rules as { disallow: string[] }).disallow

  test("public catalogue prefixes are never disallowed", () => {
    const publicPaths = ["/", "/movies/", "/movies/inception-123/", "/webseries/", "/webseries/carrie-5585/", "/live-tv/", "/live-tv/cnn-us/", "/privacy-policy/", "/terms-of-service/"]
    for (const p of publicPaths) {
      for (const d of disallow) {
        expect(p.startsWith(d)).toBe(false)
      }
    }
  })

  test("admin / private / play / API paths ARE disallowed", () => {
    const privatePaths = ["/admin", "/admin/seo", "/api/admin/session", "/auth/callback", "/watch/CNN.us", "/movie/102-dalmatians-785430", "/show/1867", "/favorites"]
    for (const p of privatePaths) {
      expect(disallow.some((d) => p.startsWith(d))).toBe(true)
    }
  })

  test("allow-all for the public surface + registry sitemap URL", () => {
    expect((rules as { allow: string }).allow).toBe("/")
    expect((rules as { userAgent: string }).userAgent).toBe("*")
    expect(robotsRoute.sitemap).toBe(`${siteUrl()}/sitemap.xml`)
  })
})

// ---------------------------------------------------------------------------
// 5. source shape — gating + masked-only responses
// ---------------------------------------------------------------------------

describe("google-settings route source shape", () => {
  const route = readSrc("src/app/api/admin/seo/google-settings/route.ts")

  test("GET is admin-gated, POST is super_admin-gated", () => {
    expect(route).toContain('verifyAdmin(req, "admin")')
    expect(route).toContain('verifyAdmin(req, "super_admin")')
  })

  test("responses expose masked values only — never the raw credential field", () => {
    expect(route).toContain("maskCredential(")
    // the only `value` passthrough would leak secrets; toPublic() is the single mapper
    expect(route).not.toMatch(/NextResponse\.json\(\{[^}]*\bvalue:/)
  })

  test("empty-body POST is rejected (no accidental wipes)", () => {
    expect(route).toContain("nothing to update")
  })

  test("gsc route is wired to the DB-aware gscReady()/oauthClient() path", () => {
    const gsc = readSrc("src/app/api/admin/seo/gsc/route.ts")
    expect(gsc).toContain("await gscReady()")
    expect(gsc).toContain("await oauthClient()")
    expect(gsc).not.toContain("gscConfigured()")
  })

  test("pagespeed route resolves the key through the credential resolver", () => {
    const psi = readSrc("src/app/api/admin/seo/pagespeed/route.ts")
    expect(psi).toContain("resolveGoogleCredentials()")
  })

  test("store exports the availability probe used by tests and honest UI", () => {
    expect(typeof seoStoreAvailable).toBe("function")
  })
})
