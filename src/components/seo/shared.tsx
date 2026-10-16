"use client"

/**
 * Presentational helpers shared by the SEO admin panels (audit / metadata /
 * Search Console). All styling follows the existing admin look — no new
 * design system.
 */

import { useState } from "react"
import { cn } from "@/lib/utils"

export type Severity = "high" | "medium" | "low"

export interface Issue {
  id?: number
  severity: Severity
  category: string
  check: string
  url: string
  detail: string
  fix: string
}

export const SEV_STYLE: Record<Severity, { dot: string; chip: string; label: string }> = {
  high: { dot: "bg-[#f0093a]", chip: "bg-[#f0093a1f] text-[#ff688d]", label: "High" },
  medium: { dot: "bg-[#f5a524]", chip: "bg-[#f5a5241f] text-[#f7bd63]", label: "Medium" },
  low: { dot: "bg-[#7c8797]", chip: "bg-[#7c879726] text-[#a8b3c2]", label: "Low" },
}

/**
 * Check knowledge base (spec Part 5): every issue row explains WHY the check
 * matters and WHAT the expected condition is — no bare "SEO warning" lines.
 * Keyed by the human-readable check name emitted by the crawler.
 */
export const CHECK_INFO: Record<string, { why: string; expected: string }> = {
  "Broken internal link": {
    why: "Broken links waste crawl budget and signal neglect to users and search engines.",
    expected: "Every internal link returns HTTP 200 (or a working redirect to live content).",
  },
  "Page not reachable": {
    why: "A page that does not return 200 cannot be indexed and frustrates visitors.",
    expected: "HTTP 200 with parseable HTML content.",
  },
  "Page marked noindex": {
    why: "noindex explicitly excludes the page from search results — fatal for pages that should rank.",
    expected: "Public, indexable pages send no noindex directive.",
  },
  "Missing title": {
    why: "The title is the primary result headline; without it Google rewrites one from page text.",
    expected: "One unique <title> of roughly 30–60 characters.",
  },
  "Title longer than 60 chars": {
    why: "Long titles are truncated in search results, cutting off key wording.",
    expected: "Title length ≤60 characters.",
  },
  "Title very short": {
    why: "Very short titles rarely describe the page topic well enough to earn clicks.",
    expected: "Descriptive title of roughly 30–60 characters.",
  },
  "Missing meta description": {
    why: "Without a description, search engines snippet arbitrary page text.",
    expected: "A 70–160 character meta description summarizing the page.",
  },
  "Meta description longer than 160 chars": {
    why: "Over-long descriptions are truncated, losing the call to action.",
    expected: "Description length ≤160 characters.",
  },
  "Missing H1": {
    why: "The H1 anchors the page topic for readers and search engines.",
    expected: "Exactly one <h1> stating the page's main topic.",
  },
  "Multiple H1 tags": {
    why: "Multiple H1s dilute the topical signal and confuse the heading hierarchy.",
    expected: "A single <h1> per page.",
  },
  "Missing canonical URL": {
    why: "Without a canonical, URL variants (query strings, trailing slashes) compete with each other.",
    expected: "A self-referencing <link rel=canonical>.",
  },
  "Canonical points elsewhere": {
    why: "A cross-page canonical delegates this page's ranking to another URL.",
    expected: "Canonical equals this page's own URL unless consolidation is intended.",
  },
  "Missing viewport meta": {
    why: "Without a viewport tag the page renders zoomed-out on mobile.",
    expected: '<meta name="viewport" content="width=device-width, initial-scale=1">.',
  },
  "Missing html lang attribute": {
    why: "The lang attribute helps search engines and screen readers identify the page language.",
    expected: '<html lang="…"> declaring the content language.',
  },
  "Incomplete Open Graph tags": {
    why: "Incomplete OG tags produce ugly, unbranded previews when pages are shared.",
    expected: "og:title, og:description, og:image and og:url all present.",
  },
  "Duplicate title": {
    why: "Duplicated titles make results interchangeable and depress click-through.",
    expected: "Every page has a unique title reflecting its specific content.",
  },
  "Duplicate meta description": {
    why: "Duplicated descriptions waste the chance to differentiate pages in results.",
    expected: "A distinct description per page.",
  },
  "robots.txt missing": {
    why: "robots.txt is the first thing crawlers request; its absence leaves crawl rules undefined.",
    expected: "robots.txt served with HTTP 200 declaring at least the sitemap URL.",
  },
  "robots.txt has no Sitemap directive": {
    why: "The Sitemap line is how crawlers discover the full URL inventory.",
    expected: '"Sitemap: <absolute URL>" present in robots.txt.',
  },
  "robots.txt blocks crawlers": {
    why: "A blanket Disallow removes the whole site from search engines.",
    expected: "Public pages are crawlable; only private/admin paths are disallowed.",
  },
  "sitemap.xml missing": {
    why: "Without a sitemap, discovery of the full catalogue relies on links alone.",
    expected: "sitemap.xml served with all public, canonical, indexable URLs.",
  },
  "sitemap.xml is empty": {
    why: "An empty sitemap gives crawlers nothing to discover.",
    expected: "The sitemap lists the site's indexable URLs.",
  },
  "Sitemap contains cross-origin URLs": {
    why: "Mixed-host sitemaps split ranking signals across hosts.",
    expected: "All sitemap URLs on the canonical host.",
  },
  "Sitemap contains noindex URL": {
    why: "Listing a noindex page in the sitemap sends contradictory signals (come in / stay out).",
    expected: "Sitemap contains only indexable URLs.",
  },
  "Images missing alt text": {
    why: "Alt text is required for accessibility and image search; empty alts lose that context.",
    expected: "Every content image has a factual alt attribute (decorative images use alt=\"\").",
  },
  "Invalid structured data (JSON-LD)": {
    why: "A JSON-LD block that fails JSON.parse is discarded entirely by search engines.",
    expected: "All application/ld+json blocks parse as valid JSON.",
  },
}

export function fmtTime(iso: string | undefined | null): string {
  if (!iso) return "—"
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return iso
  }
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-2xl border border-white/10 bg-white/[0.03] p-4", className)}>{children}</div>
}

export function CardTitle({ icon, label, source, time }: { icon: React.ReactNode; label: string; source?: string; time?: string | null }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-white/85">
        {icon}
        {label}
      </p>
      {source && (
        <span className="text-right text-[10px] leading-tight text-white/35">
          {source}
          {time ? ` · ${fmtTime(time)}` : ""}
        </span>
      )}
    </div>
  )
}

export function Note({
  tone,
  icon,
  children,
}: {
  tone: "info" | "warn"
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        "mb-4 flex items-start gap-2 rounded-xl border p-3 text-[12px] leading-relaxed",
        tone === "warn" ? "border-[#f5a524]/25 bg-[#f5a524]/10 text-[#f7d9a3]" : "border-white/10 bg-white/5 text-white/70"
      )}
    >
      <span className="mt-0.5 flex-none">{icon}</span>
      <div>{children}</div>
    </div>
  )
}

export function StatCard({
  label,
  value,
  sub,
  tone = "neutral",
}: {
  label: string
  value: string
  sub?: string
  tone?: "neutral" | "good" | "warn" | "bad"
}) {
  const toneColor =
    tone === "bad" ? "text-[#ff688d]" : tone === "warn" ? "text-[#f7bd63]" : tone === "good" ? "text-emerald-400" : "text-white"
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className={cn("text-2xl font-bold", toneColor)}>{value}</div>
      <div className="mt-0.5 text-[11px] text-white/50">{label}</div>
      {sub ? <div className="mt-1 text-[10px] text-white/35">{sub}</div> : null}
    </div>
  )
}

export function IssueRow({ issue, token }: { issue: Issue; token?: string }) {
  const [open, setOpen] = useState(false)
  const [history, setHistory] = useState<
    | { available: boolean; firstSeen: string | null; lastSeen: string | null; timesSeen: number; detailChanged: boolean }
    | null
  >(null)
  const sev = SEV_STYLE[issue.severity] ?? SEV_STYLE.low
  const info = CHECK_INFO[issue.check]

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next && token && !history) {
      // real first/last seen from stored scans; failure → stay silent (no fake history)
      void (async () => {
        try {
          const res = await fetch(
            `/api/admin/seo/issue-history?check=${encodeURIComponent(issue.check)}&url=${encodeURIComponent(issue.url)}`,
            { headers: { Authorization: `Bearer ${token}` } }
          )
          if (res.ok) setHistory(await res.json())
        } catch {
          /* history stays unavailable — nothing fabricated */
        }
      })()
    }
  }

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03]">
      <button onClick={toggle} className="flex w-full items-center gap-3 p-3 text-left" aria-expanded={open}>
        <span className={cn("h-2 w-2 flex-none rounded-full", sev.dot)} aria-hidden />
        <span className={cn("flex-none rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase", sev.chip)}>{sev.label}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] text-white/85">
          <span className="font-semibold">{issue.check}</span>
          <span className="ml-2 text-white/45">{issue.url}</span>
        </span>
        <span className="flex-none text-[10px] text-white/35">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-white/10 px-4 py-3 text-[12px] leading-relaxed">
          {info && (
            <p className="text-white/65">
              <span className="text-white/40">Why it matters:</span> {info.why}
            </p>
          )}
          <p className="text-white/65">
            <span className="text-white/40">Evidence (observed):</span> {issue.detail}
          </p>
          {info && (
            <p className="text-white/65">
              <span className="text-white/40">Expected:</span> {info.expected}
            </p>
          )}
          <p className="text-white/65">
            <span className="text-white/40">Suggested fix (needs your approval to apply):</span> {issue.fix}
          </p>
          <p className="text-white/35">
            Category: {issue.category} · source: self-origin crawl
            {history?.available && history.timesSeen > 0 && history.firstSeen
              ? ` · first seen ${fmtTime(history.firstSeen)}${history.lastSeen && history.lastSeen !== history.firstSeen ? ` · last seen ${fmtTime(history.lastSeen)}` : ""} · seen in ${history.timesSeen} scan(s)${history.detailChanged ? " · evidence changed since first seen" : ""}`
              : ""}
          </p>
          {!history && token && <p className="text-white/25">Scan history lookup unavailable — first/last seen not shown.</p>}
        </div>
      )}
    </div>
  )
}

export function GscTable({
  rows,
  keyLabel,
}: {
  rows: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[]
  keyLabel: string
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-white/10">
      <table className="w-full text-left text-[12px]">
        <thead>
          <tr className="border-b border-white/10 text-white/50">
            <th className="px-3 py-2 font-medium">{keyLabel}</th>
            <th className="px-3 py-2 font-medium">Clicks</th>
            <th className="px-3 py-2 font-medium">Impr.</th>
            <th className="px-3 py-2 font-medium">CTR</th>
            <th className="px-3 py-2 font-medium">Pos.</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 25).map((r, i) => (
            <tr key={i} className="border-b border-white/5 last:border-0">
              <td className="max-w-[260px] truncate px-3 py-2 text-white/80">{r.keys[0]}</td>
              <td className="px-3 py-2">{r.clicks}</td>
              <td className="px-3 py-2">{r.impressions}</td>
              <td className="px-3 py-2">{(r.ctr * 100).toFixed(1)}%</td>
              <td className="px-3 py-2 text-white/60">{r.position.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
