import "server-only"

/**
 * StreamPlay provider-line configuration — server side only.
 *
 * Seven authorized provider connections are configured exclusively through
 * server environment variables (entered by the administrator in Vercel):
 *
 *   STREAMPLAY_PROVIDER_BASE_URL   e.g. http://panel.example.net:80
 *   STREAMPLAY_LINE_1_USER / STREAMPLAY_LINE_1_PASS
 *   …
 *   STREAMPLAY_LINE_7_USER / STREAMPLAY_LINE_7_PASS
 *
 * Optional per-line overrides (not required):
 *   STREAMPLAY_LINE_<n>_MAX_CONN   provider connection cap for the line (default 1)
 *
 * SECURITY CONTRACT
 * - Credentials NEVER leave this module / the server process.
 * - Nothing that embeds a username, password, or credential-bearing URL is
 *   ever returned by this module — snapshots use line numbers only.
 * - Missing lines are reported as missing WITHOUT printing any secret.
 */

export const PROVIDER_INTERNAL_HOST = "sp-pool.internal"

/** Legacy synthetic host from the pre-pool ingest — kept resolvable so
 * cached manifests/pages keep working during rollout. New data never uses it. */
export const LEGACY_INTERNAL_HOST = "xtream.live.internal"

export const LINE_IDS = [1, 2, 3, 4, 5, 6, 7] as const
export type LineId = (typeof LINE_IDS)[number]

export interface ProviderLine {
  id: LineId
  user: string
  pass: string
  /** maximum simultaneous provider connections allowed on this line */
  maxConn: number
}

export interface ProviderConfig {
  baseUrl: string
  lines: ProviderLine[] // configured lines only (secrets present — server-side use only)
  /** 1..7 — how many of the seven slots have both USER and PASS set */
  configuredCount: number
  /** slot numbers with missing/empty configuration */
  missing: number[]
  configured: boolean
}

function envStr(name: string): string {
  return (process.env[name] ?? "").trim()
}

export function normalizeBaseUrl(raw: string): string | null {
  const t = raw.replace(/\/+$/, "")
  if (!t) return null
  const withScheme = /^https?:\/\//i.test(t) ? t : `http://${t}`
  try {
    const u = new URL(withScheme)
    if (u.protocol !== "http:" && u.protocol !== "https:") return null
    if (!u.hostname) return null
    return u.origin
  } catch {
    return null
  }
}

let cached: ProviderConfig | null = null

/** Parse the seven-line configuration from env. Cached in production. */
export function getProviderConfig(): ProviderConfig {
  if (cached && process.env.NODE_ENV === "production") return cached
  const baseUrl = normalizeBaseUrl(envStr("STREAMPLAY_PROVIDER_BASE_URL"))
  const lines: ProviderLine[] = []
  const missing: number[] = []
  for (const id of LINE_IDS) {
    const user = envStr(`STREAMPLAY_LINE_${id}_USER`)
    const pass = envStr(`STREAMPLAY_LINE_${id}_PASS`)
    if (user && pass) {
      const maxRaw = Number(envStr(`STREAMPLAY_LINE_${id}_MAX_CONN`))
      const maxConn = Number.isFinite(maxRaw) && maxRaw >= 1 && maxRaw <= 8 ? Math.floor(maxRaw) : 1
      lines.push({ id, user, pass, maxConn })
    } else {
      missing.push(id)
    }
  }
  const cfg: ProviderConfig = {
    baseUrl: baseUrl ?? "",
    lines,
    configuredCount: lines.length,
    missing,
    configured: Boolean(baseUrl) && lines.length > 0,
  }
  if (process.env.NODE_ENV === "production") cached = cfg
  return cfg
}

/** Safe, credential-free line reference for logs/dashboards. */
export function lineRef(id: LineId): string {
  return `Line ${id}`
}

/** Test hook: drop the memoized production config. */
export function resetProviderConfigCache(): void {
  cached = null
}

/**
 * Public (client-safe) description of the seven slots — exactly what the
 * admin dashboard is allowed to know before health checks run.
 */
export function describeSlots(): {
  slots: { id: number; configured: boolean; maxConn?: number }[]
  configuredCount: number
  missing: number[]
  providerConfigured: boolean
} {
  const cfg = getProviderConfig()
  const byId = new Map(cfg.lines.map((l) => [l.id, l]))
  const slots = LINE_IDS.map((id) => {
    const l = byId.get(id)
    return l ? { id, configured: true, maxConn: l.maxConn } : { id, configured: false }
  })
  return {
    slots,
    configuredCount: cfg.configuredCount,
    missing: cfg.missing,
    providerConfigured: cfg.configured,
  }
}
