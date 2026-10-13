/**
 * Minimal robots.txt parser for the SEO self-audit crawler.
 *
 * Supports the directives we act on: User-agent groups with Allow/Disallow,
 * Sitemap: lines, and the special `Disallow:` (empty) = full allow rule.
 * longest-match wins for Allow vs Disallow (Google's documented behavior).
 * Anything it cannot parse is treated as "allowed" — the crawler never
 * over-blocks, and the audit separately reports robots.txt quality issues.
 */

export interface RobotsRules {
  found: boolean
  sitemaps: string[]
  /** returns true when `path` (starting with /) may be fetched by our UA */
  isAllowed: (path: string, ua: string) => boolean
  /** true when ALL user-agent groups unconditionally disallow everything */
  blocksEverything: boolean
}

interface Group {
  agents: string[]
  rules: { type: "allow" | "disallow"; path: string; len: number }[]
}

export function parseRobotsTxt(text: string): RobotsRules {
  const groups: Group[] = []
  const sitemaps: string[] = []
  let current: Group | null = null

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim()
    if (!line) continue
    const idx = line.indexOf(":")
    if (idx === -1) continue
    const field = line.slice(0, idx).trim().toLowerCase()
    const value = line.slice(idx + 1).trim()

    if (field === "user-agent") {
      if (!current || current.rules.length > 0) {
        current = { agents: [], rules: [] }
        groups.push(current)
      }
      current.agents.push(value.toLowerCase())
    } else if (field === "disallow" || field === "allow") {
      if (!current) continue
      // empty disallow means "no disallow" — skip it (full allow)
      if (field === "disallow" && value === "") continue
      const path = value
      current.rules.push({ type: field, path, len: path.length })
    } else if (field === "sitemap") {
      if (value) sitemaps.push(value)
    }
  }

  const matchesGroup = (ua: string, g: Group) =>
    g.agents.some((a) => a === "*" ? true : ua.toLowerCase().includes(a))

  // candidate groups: specific-agent groups take precedence over *
  const isAllowed = (path: string, ua: string): boolean => {
    const relevant = groups.filter((g) => matchesGroup(ua, g))
    if (relevant.length === 0) return true
    const specific = relevant.filter((g) => !g.agents.includes("*"))
    const pool = specific.length > 0 ? specific : relevant
    let best: { type: "allow" | "disallow"; len: number } | null = null
    for (const g of pool) {
      for (const r of g.rules) {
        if (path.startsWith(r.path) || r.path === "/") {
          if (!best || r.len > best.len) best = { type: r.type, len: r.len }
        }
      }
    }
    return best ? best.type === "allow" : true
  }

  const blocksEverything = groups
    .filter((g) => !g.agents.includes("*"))
    .some((g) => g.rules.length > 0 && g.rules.every((r) => r.type === "disallow" && r.path === "/"))

  return {
    found: true,
    sitemaps,
    isAllowed,
    blocksEverything,
  }
}

export const NO_ROBOTS: RobotsRules = {
  found: false,
  sitemaps: [],
  isAllowed: () => true,
  blocksEverything: false,
}
