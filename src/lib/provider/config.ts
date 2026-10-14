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
 *   STREAMPLAY_LINE_<n>_MAX_CONN     provider connection cap for the line (default 1)
 *   STREAMPLAY_LINE_<n>_LABEL        safe display alias for dashboards (no secrets)
 *   STREAMPLAY_LINE_<n>_ACTIVE_FROM  YYYY-MM-DD the line is scheduled to go live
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
  /** safe display alias (sanitized) — never contains credentials */
  label: string | null
  /** YYYY-MM-DD the line is scheduled to go live (dashboard hint only) */
  activeFrom: string | null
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

/** Safe display alias — stripped to a tiny charset so it can never carry
 * credentials, URLs or markup; shown next to the slot id on dashboards. */
export function sanitizeLineLabel(raw: string): string | null {
  const t = raw.replace(/[^A-Za-z0-9 ._\-]/g, "").trim().slice(0, 24)
  return t || null
}

/** Optional scheduled activation date (YYYY-MM-DD, calendar-validated).
 * Lets the dashboard explain a line that is known to start later instead of
 * showing a bare "banned" status. */
export function parseActiveFrom(raw: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null
  const d = new Date(`${raw}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? null : raw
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
      lines.push({
        id,
        user,
        pass,
        maxConn,
        label: sanitizeLineLabel(envStr(`STREAMPLAY_LINE_${id}_LABEL`)),
        activeFrom: parseActiveFrom(envStr(`STREAMPLAY_LINE_${id}_ACTIVE_FROM`)),
      })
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
  slots: {
    id: number
    configured: boolean
    maxConn?: number
    label?: string | null
    activeFrom?: string | null
  }[]
  configuredCount: number
  missing: number[]
  providerConfigured: boolean
} {
  const cfg = getProviderConfig()
  const byId = new Map(cfg.lines.map((l) => [l.id, l]))
  const slots = LINE_IDS.map((id) => {
    const l = byId.get(id)
    return l
      ? { id, configured: true, maxConn: l.maxConn, label: l.label, activeFrom: l.activeFrom }
      : { id, configured: false }
  })
  return {
    slots,
    configuredCount: cfg.configuredCount,
    missing: cfg.missing,
    providerConfigured: cfg.configured,
  }
}
