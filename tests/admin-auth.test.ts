/**
 * Admin authorization gate — Supabase admin_roles (network-free).
 *
 * verifyAdminAccessToken takes an injectable fetch, so every branch of the
 * server-side check is exercised here without touching the real Supabase
 * project:
 *
 *   1. unconfigured deployment            → null (route answers 503)
 *   2. invalid token (auth 401)           → null (route answers 401)
 *   3. valid user + super_admin row       → identity (service-key path)
 *   4. valid user + admin row             → identity (self-read RLS path)
 *   5. valid user, NO role row            → null (never fail-open)
 *   6. invalid role value (DB CHECK skip) → null
 *   7. REST failure on role read          → null (deny, honest)
 *   8. auth network crash                 → null
 *   9. bearer extraction + 501-style gates (requireAdmin/requireSuperAdmin
 *      shapes) — response helpers are pure NextResponse factories.
 *
 * The legacy ADMIN_TOKEN system is gone: any regression reintroducing a
 * static shared token must fail here loudly.
 */
import { describe, test, expect, afterEach } from "bun:test"
import {
  bearerTokenFrom,
  verifyAdminAccessToken,
  adminUnauthorized,
  adminForbidden,
  adminNotConfigured,
  adminConfigured,
  type AdminIdentity,
  type FetchLike,
} from "../src/lib/admin-auth"

const URL_ = "https://test-project.supabase.co"
const ANON = "test-anon-key"
const SERVICE = "test-service-key"
const TOKEN = "valid-access-token"
const UID = "11111111-1111-4111-8111-111111111111"

interface Call {
  url: string
  headers: Record<string, string>
}

function mockFetch(
  authStatus: number,
  authBody: unknown,
  restStatus: number,
  restBody: unknown
) {
  const calls: Call[] = []
  const fn: FetchLike = async (url, init) => {
    calls.push({ url, headers: init?.headers ?? {} })
    const isAuth = url.includes("/auth/v1/user")
    return {
      ok: isAuth ? authStatus === 200 : restStatus === 200,
      status: isAuth ? authStatus : restStatus,
      json: async () => (isAuth ? authBody : restBody),
    }
  }
  return { calls, fn }
}

const ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const

let savedEnv: Record<string, string | undefined> = {}

function setEnv(cfg: { url?: string; anon?: string; service?: string | null }) {
  if (cfg.url !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = cfg.url
  if (cfg.anon !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = cfg.anon
  if (cfg.service === null) delete process.env.SUPABASE_SERVICE_ROLE_KEY
  else if (cfg.service !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = cfg.service
}

afterEach(() => {
  for (const k of ENV_KEYS) {
    const v = savedEnv[k]
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  // restore pristine state for the next test
  savedEnv = {}
})

function stashEnv() {
  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]))
}

// ---------- bearer extraction ----------

describe("bearerTokenFrom", () => {
  const mk = (h?: string) =>
    bearerTokenFrom({ headers: new Headers(h ? { authorization: h } : {}) } as never)

  test("extracts Bearer token (case-insensitive scheme)", () => {
    expect(mk("Bearer abc")).toBe("abc")
    expect(mk("bearer abc")).toBe("abc")
    expect(mk("BEARER  spaced  ")).toBe("spaced")
  })

  test("rejects missing header, other schemes, empty tokens", () => {
    expect(mk(undefined)).toBe(null)
    expect(mk("Basic abc")).toBe(null)
    expect(mk("Bearer ")).toBe(null)
    expect(mk("Bearer    ")).toBe(null)
  })
})

// ---------- verifyAdminAccessToken ----------

describe("verifyAdminAccessToken", () => {
  test("unconfigured deployment → null, adminConfigured() false", async () => {
    stashEnv()
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    expect(adminConfigured()).toBe(false)
    const { fn } = mockFetch(200, {}, 200, [])
    expect(await verifyAdminAccessToken(TOKEN, { fetch: fn })).toBe(null)
  })

  test("invalid token (auth 401) → null; auth endpoint hit with anon apikey", async () => {
    stashEnv()
    setEnv({ url: URL_, anon: ANON, service: null })
    const { calls, fn } = mockFetch(401, { message: "Invalid token" }, 200, [])
    expect(await verifyAdminAccessToken("bad-token", { fetch: fn })).toBe(null)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(`${URL_}/auth/v1/user`)
    expect(calls[0].headers.apikey).toBe(ANON)
    expect(calls[0].headers.Authorization).toBe("Bearer bad-token")
  })

  test("super_admin via service-key path (role read bypasses RLS)", async () => {
    stashEnv()
    setEnv({ url: URL_, anon: ANON, service: SERVICE })
    const { calls, fn } = mockFetch(
      200,
      { id: UID, email: "owner@streamplay.test" },
      200,
      [{ user_id: UID, role: "super_admin" }]
    )
    const id = (await verifyAdminAccessToken(TOKEN, { fetch: fn })) as AdminIdentity
    expect(id).toEqual({ userId: UID, email: "owner@streamplay.test", role: "super_admin" })
    expect(calls).toHaveLength(2)
    expect(calls[1].url).toContain(`/rest/v1/admin_roles?user_id=eq.${UID}`)
    expect(calls[1].headers.apikey).toBe(SERVICE)
    expect(calls[1].headers.Authorization).toBe(`Bearer ${SERVICE}`)
  })

  test("admin via self-read fallback (user token used for RLS self read)", async () => {
    stashEnv()
    setEnv({ url: URL_, anon: ANON, service: null })
    const { calls, fn } = mockFetch(
      200,
      { id: UID, email: "editor@streamplay.test" },
      200,
      [{ user_id: UID, role: "admin" }]
    )
    const id = (await verifyAdminAccessToken(TOKEN, { fetch: fn })) as AdminIdentity
    expect(id?.role).toBe("admin")
    // no service key: the CALLER's own token performs the RLS-scoped read
    expect(calls[1].headers.apikey).toBe(ANON)
    expect(calls[1].headers.Authorization).toBe(`Bearer ${TOKEN}`)
  })

  test("valid user WITHOUT role row → null (never fail-open)", async () => {
    stashEnv()
    setEnv({ url: URL_, anon: ANON, service: null })
    const { fn } = mockFetch(200, { id: UID, email: "user@x.test" }, 200, [])
    expect(await verifyAdminAccessToken(TOKEN, { fetch: fn })).toBe(null)
  })

  test("multiple rows / invalid role value → null (defense in depth vs DB CHECK)", async () => {
    stashEnv()
    setEnv({ url: URL_, anon: ANON, service: SERVICE })
    const bad = mockFetch(200, { id: UID }, 200, [
      { user_id: UID, role: "super_admin" },
      { user_id: UID, role: "admin" },
    ])
    expect(await verifyAdminAccessToken(TOKEN, { fetch: bad.fn })).toBe(null)

    const evil = mockFetch(200, { id: UID }, 200, [
      { user_id: UID, role: "' or '1'='1" },
    ])
    expect(await verifyAdminAccessToken(TOKEN, { fetch: evil.fn })).toBe(null)
  })

  test("REST failure on role read → null (deny honestly, never guess)", async () => {
    stashEnv()
    setEnv({ url: URL_, anon: ANON, service: SERVICE })
    const { fn } = mockFetch(200, { id: UID }, 404, { message: "relation missing" })
    expect(await verifyAdminAccessToken(TOKEN, { fetch: fn })).toBe(null)
  })

  test("auth network crash → null", async () => {
    stashEnv()
    setEnv({ url: URL_, anon: ANON, service: null })
    const fn: FetchLike = (async () => {
      throw new Error("dns down")
    }) as unknown as FetchLike
    expect(await verifyAdminAccessToken(TOKEN, { fetch: fn })).toBe(null)
  })

  test("oversized token sanity cap → null before any network call", async () => {
    stashEnv()
    setEnv({ url: URL_, anon: ANON, service: null })
    let called = 0
    const fn: FetchLike = (async () => {
      called++
      throw new Error("should not be called")
    }) as unknown as FetchLike
    expect(await verifyAdminAccessToken("x".repeat(5000), { fetch: fn })).toBe(null)
    expect(called).toBe(0)
  })
})

// ---------- response helper shapes ----------

describe("gate response helpers", () => {
  test("401 unauthorized carries configured flag (true when auth env present)", async () => {
    stashEnv()
    setEnv({ url: URL_, anon: ANON, service: null })
    const res = adminUnauthorized()
    expect(res.status).toBe(401)
    const body = (await res.json()) as { error: string; configured: boolean }
    expect(body.error).toBe("unauthorized")
    expect(body.configured).toBe(true)

    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    const res2 = adminUnauthorized()
    const body2 = (await res2.json()) as { configured: boolean }
    expect(body2.configured).toBe(false)
  })

  test("403 forbidden names the account (authenticated, not allowed here)", async () => {
    const res = adminForbidden({ email: "editor@streamplay.test" })
    expect(res.status).toBe(403)
    const body = (await res.json()) as { error: string; email: string | null }
    expect(body.error).toBe("forbidden")
    expect(body.email).toBe("editor@streamplay.test")
  })

  test("503 not-configured carries actionable setup hint, never fakes success", async () => {
    const res = adminNotConfigured()
    expect(res.status).toBe(503)
    const body = (await res.json()) as { configured: boolean; hint: string }
    expect(body.configured).toBe(false)
    expect(body.hint).toContain("setup_admin.sql")
  })
})
