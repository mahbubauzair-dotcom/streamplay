"use client"

/**
 * CatalogSidebar — the Xtream-style left category rail used by the movies /
 * webseries discovery browsers. Sticky, scrollable, with a search box and
 * live counts per entry, mirroring the reference WebPlayer layout:
 *
 *   Genres ······················· 220,260
 *   [ Search genres...          ]
 *   All Movies                (active highlight)
 *   ─ Years
 *   2026 New Releases     1,569
 *   2023–2025             7,264
 *   ─ Genres
 *   Action & Adventure    3,385
 *   ─ Language
 *   EN — English         24,416
 *
 * Pure presentational: selection is owned by the parent discovery island
 * (URL state), this component only renders and reports clicks. The search
 * box filters sidebar entries client-side (display only — never the grid).
 */

import { useMemo, useState } from "react"
import { RotateCcw, Search } from "lucide-react"

/** Facet code → display label (top codes; others fall back to the raw code). */
const LANG_LABELS: Record<string, string> = {
  EN: "English", IN: "Hindi", DE: "German", FR: "French", AR: "Arabic", PT: "Portuguese",
  ES: "Spanish", IT: "Italian", TR: "Turkish", RU: "Russian", PK: "Urdu", ID: "Indonesian",
  JA: "Japanese", KR: "Korean", CN: "Chinese", TH: "Thai", HI: "Hindi", TA: "Tamil",
  TE: "Telugu", ML: "Malayalam", PA: "Punjabi", UR: "Urdu", FA: "Persian", PL: "Polish", NL: "Dutch",
}

export function langLabel(code: string): string {
  const name = LANG_LABELS[code]
  return name ? `${code} — ${name}` : code
}

export interface SidebarEntry {
  /** stable key — the filter value passed back to onSelect */
  key: string
  label: string
  count: number
}

export interface SidebarGroup {
  label: string
  entries: SidebarEntry[]
}

export function CatalogSidebar({
  title,
  totalCount,
  totalLabel,
  allLabel,
  groups,
  activeKey,
  onSelect,
  onReset,
  hasSelection,
  searchPlaceholder,
}: {
  title: string
  totalCount: number
  totalLabel: string
  allLabel: string
  groups: SidebarGroup[]
  /** currently selected entry key ("" = All) */
  activeKey: string
  onSelect: (key: string) => void
  onReset: () => void
  hasSelection: boolean
  searchPlaceholder: string
}) {
  const [query, setQuery] = useState("")

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return groups
    return groups
      .map((g) => ({ ...g, entries: g.entries.filter((e) => e.label.toLowerCase().includes(q)) }))
      .filter((g) => g.entries.length > 0)
  }, [groups, query])

  const itemCls = (active: boolean) =>
    `flex w-full items-center justify-between gap-2 rounded-[9px] px-3 py-[7px] text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75] ${
      active
        ? "bg-gradient-to-r from-[#E5093A]/90 to-[#C20442]/80 font-semibold text-white shadow-sm shadow-[#E5093A]/30"
        : "text-[#B9C6D7] hover:bg-white/[0.06] hover:text-white"
    }`

  return (
    <aside
      aria-label={`${title} categories`}
      className="sticky top-[84px] max-h-[calc(100svh-108px)] overflow-hidden rounded-[14px] border border-[#233041] bg-[#0C1420]/95 shadow-lg shadow-black/30"
    >
      <div className="flex items-baseline justify-between gap-2 px-4 pb-2 pt-3.5">
        <h3 className="m-0 text-[15px] font-bold tracking-tight text-[#F7F7F8]">{title}</h3>
        <span className="font-mono text-[11px] text-[#7E8CA0]">{totalCount.toLocaleString("en-US")}</span>
      </div>

      <div className="px-3 pb-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6F8095]" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="w-full rounded-[9px] border border-[#233041] bg-[#101A28] py-2 pl-9 pr-3 text-[12.5px] text-[#F7F7F8] placeholder:text-[#6F8095] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"
          />
        </div>
      </div>

      <nav className="max-h-[calc(100svh-230px)] overflow-y-auto px-3 pb-3" aria-label={`${title} list`}>
        <button type="button" onClick={() => onSelect("")} aria-pressed={activeKey === ""} className={`${itemCls(activeKey === "")} mb-1`}>
          <span>{allLabel}</span>
          <span className={`font-mono text-[11px] ${activeKey === "" ? "text-white/80" : "text-[#7E8CA0]"}`}>
            {totalCount.toLocaleString("en-US")}
          </span>
        </button>

        {filtered.map((g) => (
          <div key={g.label} className="mt-2">
            <p className="mb-1 px-3 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#64748B]">{g.label}</p>
            <ul className="m-0 list-none space-y-0.5 p-0">
              {g.entries.map((e) => {
                const active = activeKey === e.key
                return (
                  <li key={e.key}>
                    <button type="button" onClick={() => onSelect(e.key)} aria-pressed={active} className={itemCls(active)}>
                      <span className="min-w-0 truncate">{e.label}</span>
                      <span className={`flex-none font-mono text-[11px] ${active ? "text-white/80" : "text-[#7E8CA0]"}`}>
                        {e.count.toLocaleString("en-US")}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}

        {filtered.length === 0 && (
          <p className="px-3 py-4 text-[12px] text-[#7E8CA0]">No categories match “{query}”.</p>
        )}
      </nav>

      {hasSelection && (
        <div className="border-t border-[#1B2839] px-3 py-2.5">
          <button
            type="button"
            onClick={() => {
              setQuery("")
              onReset()
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-[9px] border border-[#233041] px-3 py-2 text-[12.5px] text-[#B9C6D7] transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reset filters
          </button>
        </div>
      )}
    </aside>
  )
}
