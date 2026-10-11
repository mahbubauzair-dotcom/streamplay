"use client"

import { useMemo, useState } from "react"
import { ChevronDown, Globe2, Search, X } from "lucide-react"
import { navigate } from "@/lib/router"
import { formatCount } from "@/lib/visuals"
import { cn } from "@/lib/utils"
import type { CountryMeta } from "@/lib/types"

const FEATURED_COUNT = 14

/**
 * Cinematic "Browse by country" section for the homepage.
 * Featured tiles for the biggest markets + live search over every
 * country/region in the catalog. Each entry deep-links into the
 * browse view with a country filter applied.
 */
export function CountrySection({ countries }: { countries: CountryMeta[] }) {
  const [query, setQuery] = useState("")
  const [expanded, setExpanded] = useState(false)

  const searching = query.trim().length > 0

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return countries
    return countries.filter(
      (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q
    )
  }, [countries, query])

  const featured = countries.slice(0, FEATURED_COUNT)
  const rest = countries.slice(FEATURED_COUNT)
  // chips shown under the featured grid: everything when expanded, the
  // filtered matches when searching, nothing otherwise
  const chips = searching ? matches : expanded ? rest : []

  return (
    <section aria-label="Browse channels by country" className="group/section relative">
      {/* header */}
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-1">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight md:text-xl">
            <Globe2 className="h-5 w-5 text-rose-300" />
            Browse by country
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {countries.length} countries &amp; regions beaming right now — tap one to tune in
          </p>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a country…"
            aria-label="Search countries"
            className={cn(
              "h-9 w-full rounded-full glass pl-9 pr-8 text-xs text-foreground outline-none",
              "placeholder:text-muted-foreground/70 transition-all sm:w-60",
              "focus:border-rose-300/50 focus:bg-white/8 focus:ring-2 focus:ring-rose-400/20"
            )}
          />
          {searching && (
            <button
              onClick={() => setQuery("")}
              aria-label="Clear country search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* featured tiles — hidden while searching so matches take the stage */}
      {!searching && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 md:gap-3">
          {featured.map((c) => (
            <CountryTile key={c.code} country={c} />
          ))}
        </div>
      )}

      {/* chip cloud — search matches or the long tail */}
      {(searching || expanded) && (
        <div className="flex flex-wrap gap-2 pt-1">
          {chips.map((c) => (
            <CountryChip key={c.code} country={c} />
          ))}
        </div>
      )}

      {/* empty state */}
      {searching && chips.length === 0 && (
        <div className="glass flex flex-col items-center gap-1.5 rounded-2xl px-6 py-8 text-center">
          <Globe2 className="h-6 w-6 text-muted-foreground/60" />
          <p className="text-sm font-medium">No country matches “{query.trim()}”</p>
          <p className="text-xs text-muted-foreground">
            Try a different spelling, or browse the full map from the Explore all link
          </p>
        </div>
      )}

      {/* expand toggle */}
      {!searching && rest.length > 0 && (
        <div className="mt-3 flex justify-center">
          <button
            onClick={() => setExpanded((v) => !v)}
            className={cn(
              "flex items-center gap-1.5 rounded-full glass px-4 py-2 text-xs font-medium",
              "text-white/80 transition-all hover:bg-white/10 hover:text-foreground"
            )}
          >
            {expanded ? "Show fewer" : `Show all ${countries.length} countries`}
            <ChevronDown
              className={cn("h-3.5 w-3.5 transition-transform duration-300", expanded && "rotate-180")}
            />
          </button>
        </div>
      )}
    </section>
  )
}

/** Deterministic accent hue per country so the grid feels varied but stable. */
function hueFor(code: string): number {
  let h = 0
  for (let i = 0; i < code.length; i++) h = (h * 31 + code.charCodeAt(i)) % 360
  return h
}

function CountryTile({ country }: { country: CountryMeta }) {
  const hue = hueFor(country.code)
  return (
    <button
      onClick={() => navigate(`#/browse?country=${country.code}`)}
      className={cn(
        "group/tile relative overflow-hidden rounded-xl glass px-4 py-3.5 text-left",
        "transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/8",
        "hover:shadow-[0_8px_28px_-10px_oklch(0.6_0.2_25/0.45)] hover:border-rose-300/35"
      )}
    >
      {/* per-country accent wash */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-60 transition-opacity duration-200 group-hover/tile:opacity-100"
        style={{
          background: `linear-gradient(130deg, hsl(${hue} 70% 58% / 0.14), transparent 58%)`,
        }}
      />
      <div aria-hidden className="pointer-events-none absolute -right-3 -top-4 text-6xl opacity-[0.07] transition-opacity duration-200 group-hover/tile:opacity-[0.16]">
        {country.flag}
      </div>
      <div className="relative">
        <span className="text-[22px] leading-none drop-shadow-sm">{country.flag}</span>
        <p className="mt-2 truncate text-sm font-semibold tracking-tight">{country.name}</p>
        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
          {formatCount(country.count)} channels
        </p>
      </div>
    </button>
  )
}

function CountryChip({ country }: { country: CountryMeta }) {
  return (
    <button
      onClick={() => navigate(`#/browse?country=${country.code}`)}
      className={cn(
        "flex items-center gap-2 rounded-full glass px-3.5 py-2 text-xs transition-all",
        "hover:-translate-y-0.5 hover:bg-white/10 hover:border-rose-300/35"
      )}
    >
      <span className="text-base leading-none">{country.flag}</span>
      <span className="font-medium">{country.name}</span>
      <span className="font-mono text-[10px] text-muted-foreground">{formatCount(country.count)}</span>
    </button>
  )
}
