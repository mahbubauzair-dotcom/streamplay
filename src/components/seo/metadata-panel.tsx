"use client"

/**
 * Metadata tab for the SEO admin panel (spec Part 3): real page inventory
 * (search / filters / pagination) over the registry + manual overrides, a
 * per-page editor with character counts, duplicate warnings and labelled
 * search/social previews, save / cancel / reset-to-generated, and bulk
 * detection + preview-before-apply for problematic generated copy.
 */

import { useCallback, useEffect, useState } from "react"
import { AlertTriangle, CheckCircle2, Info, Pencil, RefreshCw, Save, Search, Undo2, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { Card, Note } from "./shared"

const TOKEN_KEY = "streamplay:admin-token"

interface InventoryRow {
  url: string
  pageType: string
  path: string
  h1: string
  indexable: boolean
  ogImage: string | null
  source: "generated" | "manual" | "partial-override"
  updatedAt: string | null
  canonical: string
  canonicalOverridden: boolean
  title: string
  titleLength: number
  description: string
  descriptionLength: number
  focusKeyword: string | null
  relatedKeywords: string[]
  robots: string
  ogTitle: string | null
  ogDescription: string | null
  twitterTitle: string | null
  twitterDescription: string | null
  twitterImage: string | null
  warnings: string[]
  issues: string[]
}

interface InventoryResponse {
  summary: {
    totalEligible: number
    totalWithIssues: number
    byType: Record<string, number>
    bySource: Record<string, number>
    overrideStoreAvailable: boolean
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
  rows: InventoryRow[]
}

interface BulkProposal {
  url: string
  path: string
  pageType: string
  issues: string[]
  current: { title: string; description: string }
  proposed: { title: string; description: string }
}

type Draft = {
  title: string
  description: string
  focusKeyword: string
  relatedKeywords: string
  canonical: string
  robots: string
  ogTitle: string
  ogDescription: string
  ogImage: string
  twitterTitle: string
  twitterDescription: string
  twitterImage: string
}

interface VersionRow {
  id: number
  title: string | null
  description: string | null
  changed_fields: string[]
  saved_by: string
  saved_at: string
}

const ISSUE_LABELS: Record<string, string> = {
  "missing-title": "No title",
  "missing-description": "No description",
  "title-length": "Title length",
  "description-length": "Description length",
  "duplicate-title": "Duplicate title",
  "duplicate-description": "Duplicate description",
}

function toDraft(r: InventoryRow): Draft {
  return {
    title: r.title,
    description: r.description,
    focusKeyword: r.focusKeyword ?? "",
    relatedKeywords: (r.relatedKeywords ?? []).join(", "),
    canonical: r.canonicalOverridden ? r.canonical : "",
    robots: r.robots ?? "",
    ogTitle: r.ogTitle ?? "",
    ogDescription: r.ogDescription ?? "",
    ogImage: "",
    twitterTitle: r.twitterTitle ?? "",
    twitterDescription: r.twitterDescription ?? "",
    twitterImage: r.twitterImage ?? "",
  }
}

function draftDirty(r: InventoryRow, d: Draft): boolean {
  return (
    d.title !== r.title ||
    d.description !== r.description ||
    d.focusKeyword !== (r.focusKeyword ?? "") ||
    d.relatedKeywords !== (r.relatedKeywords ?? []).join(", ") ||
    d.canonical !== (r.canonicalOverridden ? r.canonical : "") ||
    d.robots !== (r.robots ?? "") ||
    d.ogTitle !== (r.ogTitle ?? "") ||
    d.ogDescription !== (r.ogDescription ?? "") ||
    d.ogImage !== "" ||
    d.twitterTitle !== (r.twitterTitle ?? "") ||
    d.twitterDescription !== (r.twitterDescription ?? "") ||
    d.twitterImage !== (r.twitterImage ?? "")
  )
}

function CharCount({ len, min, max }: { len: number; min: number; max: number }) {
  const ok = len >= min && len <= max
  return (
    <span className={cn("text-[10px]", ok ? "text-emerald-400" : len === 0 ? "text-white/35" : "text-[#f7bd63]")}>
      {len} chars (guidance {min}–{max})
    </span>
  )
}

export function MetadataPanel({ token }: { token: string }) {
  const [data, setData] = useState<InventoryResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [q, setQ] = useState("")
  const [type, setType] = useState("")
  const [source, setTypeSource] = useState("")
  const [issue, setIssue] = useState("")
  const [pageSize, setPageSize] = useState(50)
  const [page, setPage] = useState(1)

  const [editing, setEditing] = useState<InventoryRow | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [versions, setVersions] = useState<{ available: boolean; versions: VersionRow[] } | null>(null)

  const [proposals, setProposals] = useState<BulkProposal[] | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const FILTERS: { key: string; value: string; setter: (v: string) => void; options: [string, string][] }[] = [
    { key: "type", value: type, setter: setType, options: [["", "All types"], ["landing", "Landings"], ["movie", "Movies"], ["series", "Series"], ["channel", "Channels"], ["category", "Categories"]] },
    { key: "source", value: source, setter: setTypeSource, options: [["", "All sources"], ["generated", "Generated"], ["manual", "Manual"], ["partial-override", "Partial"]] },
    { key: "issue", value: issue, setter: setIssue, options: [["", "All statuses"], ["missing-title", "Missing title"], ["missing-description", "No description"], ["title-length", "Title length"], ["description-length", "Desc length"], ["duplicate-title", "Dup title"], ["duplicate-description", "Dup description"]] },
  ]

  const storeAvailable = data?.summary.overrideStoreAvailable ?? true

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
      if (q) params.set("q", q)
      if (type) params.set("type", type)
      if (source) params.set("source", source)
      if (issue) params.set("issue", issue)
      const res = await fetch(`/api/admin/seo/metadata?${params}`, { headers: { Authorization: `Bearer ${token}` } })
      if (res.status === 401) {
        sessionStorage.removeItem(TOKEN_KEY)
        location.reload()
        return
      }
      setData((await res.json()) as InventoryResponse)
    } catch {
      toast.error("Could not load the page inventory")
    } finally {
      setLoading(false)
    }
  }, [token, page, pageSize, q, type, source, issue])

  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => {
      if (!cancelled) void load()
    })
    return () => {
      cancelled = true
    }
  }, [load])

  const openEditor = (r: InventoryRow) => {
    setEditing(r)
    setDraft(toDraft(r))
    setVersions(null)
    // real save history for this page (best-effort; honest empty state)
    void (async () => {
      try {
        const res = await fetch(`/api/admin/seo/metadata-versions?url=${encodeURIComponent(r.url)}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (res.ok) setVersions(await res.json())
      } catch {
        /* versions stay unavailable — nothing fabricated */
      }
    })()
  }

  const save = async () => {
    if (!editing || !draft) return
    setSaving(true)
    try {
      const res = await fetch("/api/admin/seo/metadata", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({
          url: editing.url,
          title: draft.title,
          description: draft.description,
          focusKeyword: draft.focusKeyword,
          relatedKeywords: draft.relatedKeywords.split(",").map((s) => s.trim()).filter(Boolean),
          canonical: draft.canonical,
          robots: draft.robots,
          ogTitle: draft.ogTitle,
          ogDescription: draft.ogDescription,
          ogImage: draft.ogImage,
          twitterTitle: draft.twitterTitle,
          twitterDescription: draft.twitterDescription,
          twitterImage: draft.twitterImage,
        }),
      })
      const json = (await res.json()) as { ok?: boolean; error?: string; errors?: string[] }
      if (!res.ok || !json.ok) {
        toast.error(json.errors?.length ? `Validation: ${json.errors.join(" · ")}` : json.error ?? "Save failed")
        return
      }
      toast.success("Metadata saved — public page cache revalidated")
      setEditing(null)
      setDraft(null)
      void load()
    } catch {
      toast.error("Save request failed")
    } finally {
      setSaving(false)
    }
  }

  const resetToGenerated = async (r: InventoryRow) => {
    setSaving(true)
    try {
      const res = await fetch(`/api/admin/seo/metadata?url=${encodeURIComponent(r.url)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      })
      const json = (await res.json()) as { ok?: boolean; error?: string }
      if (!res.ok || !json.ok) {
        toast.error(json.error ?? "Reset failed")
        return
      }
      toast.success("Restored generated metadata")
      setEditing(null)
      setDraft(null)
      void load()
    } catch {
      toast.error("Reset request failed")
    } finally {
      setSaving(false)
    }
  }

  const detectBulk = async () => {
    setBulkBusy(true)
    try {
      const res = await fetch("/api/admin/seo/metadata/bulk", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ mode: "detect" }),
      })
      const json = (await res.json()) as { proposals?: BulkProposal[]; totalProposals?: number; error?: string }
      if (!res.ok) {
        toast.error(json.error ?? "Bulk detection failed")
        return
      }
      setProposals(json.proposals ?? [])
      setSelected(new Set())
      toast.success(`${json.totalProposals ?? 0} page(s) with fixable metadata issues`)
    } catch {
      toast.error("Bulk detection request failed")
    } finally {
      setBulkBusy(false)
    }
  }

  const applyBulk = async () => {
    if (selected.size === 0) return
    setBulkBusy(true)
    try {
      const res = await fetch("/api/admin/seo/metadata/bulk", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ mode: "apply", urls: [...selected], confirm: true }),
      })
      const json = (await res.json()) as { ok?: boolean; applied?: number; failed?: string[]; error?: string }
      if (!res.ok || !json.ok) {
        toast.error(json.error ?? "Apply failed")
        return
      }
      toast.success(`Applied ${json.applied} override(s)${json.failed?.length ? `, ${json.failed.length} failed` : ""}`)
      setProposals(null)
      void load()
    } catch {
      toast.error("Apply request failed")
    } finally {
      setBulkBusy(false)
    }
  }

  const s = data?.summary

  return (
    <div>
      {!storeAvailable && (
        <Note tone="warn" icon={<AlertTriangle className="h-4 w-4 flex-none" />}>
          Override storage unavailable: run <code className="font-mono text-[11px]">supabase/schema-seo-metadata.sql</code>{" "}
          in the Supabase SQL Editor (additive migration) to enable saving manual metadata. Browsing and bulk previews
          work without it.
        </Note>
      )}

      {/* inventory toolbar */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setPage(1)
            }}
            placeholder="Search URL, title or keyword…"
            className="h-9 w-64 rounded-full border-white/10 bg-white/5 pl-9"
            aria-label="Search pages"
          />
        </div>
        {FILTERS.map(({ key, value, setter, options }) => (
          <select
            key={key}
            value={value}
            onChange={(e) => {
              setter(e.target.value)
              setPage(1)
            }}
            className="h-9 rounded-full border border-white/10 bg-white/5 px-3 text-[12px] text-white/80"
            aria-label={`Filter by ${key}`}
          >
            {options.map(([v, label]) => (
              <option key={v} value={v} className="bg-[#16181f]">
                {label}
              </option>
            ))}
          </select>
        ))}
        <select
          value={pageSize}
          onChange={(e) => {
            setPageSize(Number(e.target.value))
            setPage(1)
          }}
          className="h-9 rounded-full border border-white/10 bg-white/5 px-3 text-[12px] text-white/80"
          aria-label="Rows per page"
        >
          {[25, 50, 100, 200].map((n) => (
            <option key={n} value={n} className="bg-[#16181f]">
              {n} / page
            </option>
          ))}
        </select>
        <Button onClick={detectBulk} disabled={bulkBusy} variant="outline" className="h-9 rounded-full border-white/15 bg-white/5 hover:bg-white/10">
          {bulkBusy ? <RefreshCw className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Info className="mr-2 h-3.5 w-3.5" />}
          Find metadata issues
        </Button>
        <span className="ml-auto text-[11px] text-white/40">
          {s ? `${s.totalEligible.toLocaleString()} eligible pages · ${s.totalWithIssues.toLocaleString()} with issues` : "loading…"}
        </span>
      </div>

      {/* bulk proposals */}
      {proposals && (
        <Card className="mb-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[13px] font-semibold text-white/85">Bulk proposals — previews only, nothing applied yet</p>
            <div className="flex gap-2">
              <Button onClick={applyBulk} disabled={bulkBusy || selected.size === 0} className="h-8 rounded-full bg-[#f0093a] px-4 text-[12px] hover:bg-[#d30734]">
                Apply selected ({selected.size})
              </Button>
              <Button onClick={() => setProposals(null)} variant="ghost" className="h-8 rounded-full text-white/60">
                <X className="h-3.5 w-3.5" /> Close
              </Button>
            </div>
          </div>
          <p className="mb-3 text-[11px] text-white/45">
            Proposals are word-boundary trims of the generated fact-based copy — no invented text. Pages with manual
            overrides are never proposed or overwritten.
          </p>
          {proposals.length === 0 ? (
            <p className="flex items-center gap-2 py-2 text-[13px] text-emerald-400">
              <CheckCircle2 className="h-4 w-4" /> No fixable metadata issues found.
            </p>
          ) : (
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {proposals.map((p) => (
                <label key={p.url} className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-[12px]">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={selected.has(p.url)}
                    onChange={(e) => {
                      const next = new Set(selected)
                      if (e.target.checked) next.add(p.url)
                      else next.delete(p.url)
                      setSelected(next)
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-[11px] text-white/50">{p.url}</span>
                    <span className="mt-1 block text-white/70">
                      <span className="text-white/40">Now:</span> {p.current.title.slice(0, 70)}
                      {p.current.title.length > 70 ? "…" : ""}
                    </span>
                    <span className="block text-white/85">
                      <span className="text-emerald-400">Proposed:</span> {p.proposed.title} · {p.proposed.description.slice(0, 110)}…
                    </span>
                    <span className="mt-1 block text-[10px] text-white/35">{p.issues.join(", ")}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* inventory table */}
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-[12px]">
          <thead>
            <tr className="border-b border-white/10 text-white/50">
              <th className="px-4 py-2.5 font-medium">Page</th>
              <th className="px-4 py-2.5 font-medium">Type</th>
              <th className="px-4 py-2.5 font-medium">Title</th>
              <th className="px-4 py-2.5 font-medium">Source</th>
              <th className="px-4 py-2.5 font-medium">Issues</th>
              <th className="px-4 py-2.5 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-white/50">
                  Loading inventory…
                </td>
              </tr>
            )}
            {!loading && data?.rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-white/50">
                  No pages match the current filters.
                </td>
              </tr>
            )}
            {!loading &&
              data?.rows.map((r) => (
                <tr key={r.url} className="border-b border-white/5 align-top last:border-0 hover:bg-white/[0.02]">
                  <td className="max-w-[280px] px-4 py-2.5">
                    <span className="block truncate font-mono text-[11px] text-white/60" title={r.url}>
                      {r.path}
                    </span>
                    {!r.indexable && <span className="text-[10px] text-[#f7bd63]">noindex</span>}
                  </td>
                  <td className="px-4 py-2.5 capitalize text-white/60">{r.pageType}</td>
                  <td className="max-w-[320px] px-4 py-2.5">
                    <span className="block truncate text-white/85" title={r.title}>
                      {r.title || <span className="text-[#ff688d]">— missing —</span>}
                    </span>
                    <span className="text-[10px] text-white/35">{r.titleLength} chars</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        r.source === "manual" ? "bg-[#8ab4f826] text-[#8ab4f8]" : r.source === "partial-override" ? "bg-[#f5a5241f] text-[#f7bd63]" : "bg-white/10 text-white/50"
                      )}
                    >
                      {r.source === "partial-override" ? "partial" : r.source}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    {r.issues.length === 0 ? (
                      <span className="text-emerald-400">ok</span>
                    ) : (
                      <span className="text-[#f7bd63]">{r.issues.map((i) => ISSUE_LABELS[i] ?? i).join(", ")}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Button onClick={() => openEditor(r)} variant="outline" className="h-7 rounded-full border-white/15 bg-white/5 px-3 text-[11px] hover:bg-white/10">
                      <Pencil className="mr-1 h-3 w-3" /> Edit
                    </Button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </Card>

      {/* pagination */}
      {s && s.totalPages > 1 && (
        <div className="mt-3 flex items-center justify-between text-[12px] text-white/60">
          <Button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} variant="outline" className="h-8 rounded-full border-white/15 bg-white/5">
            ← Prev
          </Button>
          <span>
            Page {s.page} / {s.totalPages} · {s.total.toLocaleString()} results
          </span>
          <Button onClick={() => setPage((p) => Math.min(s.totalPages, p + 1))} disabled={page >= s.totalPages} variant="outline" className="h-8 rounded-full border-white/15 bg-white/5">
            Next →
          </Button>
        </div>
      )}

      {/* editor */}
      {editing && draft && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm">
          <div className="my-8 w-full max-w-3xl rounded-2xl border border-white/10 bg-[#12141a] p-5 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-mono text-[11px] text-white/45">{editing.url}</p>
                <h3 className="text-base font-bold text-white">Edit metadata</h3>
              </div>
              <div className="flex flex-none items-center gap-2">
                {draftDirty(editing, draft) && <span className="rounded-full bg-[#f5a5241f] px-2 py-0.5 text-[10px] text-[#f7bd63]">unsaved</span>}
                <Button onClick={() => { setEditing(null); setDraft(null) }} variant="ghost" className="h-8 rounded-full text-white/60">
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {editing.source !== "generated" && (
              <Note tone="info" icon={<Info className="h-4 w-4 flex-none" />}>
                This page has a {editing.source === "manual" ? "manual" : "partial"} override
                {editing.updatedAt ? ` (saved ${new Date(editing.updatedAt).toLocaleString()})` : ""}. Empty optional
                fields fall back to the generated values.
              </Note>
            )}
            {editing.issues.length > 0 && (
              <Note tone="warn" icon={<AlertTriangle className="h-4 w-4 flex-none" />}>
                Current issues: {editing.issues.map((i) => ISSUE_LABELS[i] ?? i).join(", ")}
              </Note>
            )}

            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-white/70" htmlFor="meta-title">SEO title</label>
                <Input id="meta-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className="h-9 rounded-lg border-white/10 bg-white/5" />
                <div className="mt-1"><CharCount len={draft.title.length} min={30} max={60} /></div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-white/70" htmlFor="meta-desc">Meta description</label>
                <textarea
                  id="meta-desc"
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  rows={3}
                  className="w-full rounded-lg border border-white/10 bg-white/5 p-2.5 text-[13px] text-white outline-none focus:border-[#f0093a]/50"
                />
                <div className="mt-1"><CharCount len={draft.description.length} min={70} max={160} /></div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-white/70" htmlFor="meta-fk">Focus keyword (editorial)</label>
                  <Input id="meta-fk" value={draft.focusKeyword} onChange={(e) => setDraft({ ...draft, focusKeyword: e.target.value })} className="h-9 rounded-lg border-white/10 bg-white/5" />
                  <p className="mt-1 text-[10px] text-white/35">Editorial field — no rankings or volumes are tracked.</p>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-white/70" htmlFor="meta-rk">Related keywords (comma-separated)</label>
                  <Input id="meta-rk" value={draft.relatedKeywords} onChange={(e) => setDraft({ ...draft, relatedKeywords: e.target.value })} className="h-9 rounded-lg border-white/10 bg-white/5" />
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-white/70" htmlFor="meta-canonical">Canonical URL (empty = this page)</label>
                  <Input id="meta-canonical" value={draft.canonical} onChange={(e) => setDraft({ ...draft, canonical: e.target.value })} placeholder={editing.canonical} className="h-9 rounded-lg border-white/10 bg-white/5 font-mono text-[12px]" />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-white/70" htmlFor="meta-robots">Robots</label>
                  <select
                    id="meta-robots"
                    value={draft.robots}
                    onChange={(e) => setDraft({ ...draft, robots: e.target.value })}
                    className="h-9 w-full rounded-lg border border-white/10 bg-white/5 px-2 text-[13px] text-white/85"
                  >
                    <option value="" className="bg-[#16181f]">Default (index, follow)</option>
                    <option value="noindex, follow" className="bg-[#16181f]">noindex, follow</option>
                    <option value="noindex, nofollow" className="bg-[#16181f]">noindex, nofollow</option>
                  </select>
                </div>
              </div>
              <details className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
                <summary className="cursor-pointer text-[12px] font-semibold text-white/70">Social overrides (optional)</summary>
                <div className="mt-3 space-y-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-white/60" htmlFor="meta-ogt">og:title</label>
                    <Input id="meta-ogt" value={draft.ogTitle} onChange={(e) => setDraft({ ...draft, ogTitle: e.target.value })} className="h-9 rounded-lg border-white/10 bg-white/5" />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-white/60" htmlFor="meta-ogd">og:description</label>
                    <Input id="meta-ogd" value={draft.ogDescription} onChange={(e) => setDraft({ ...draft, ogDescription: e.target.value })} className="h-9 rounded-lg border-white/10 bg-white/5" />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-white/60" htmlFor="meta-ogi">og:image URL</label>
                    <Input id="meta-ogi" value={draft.ogImage} onChange={(e) => setDraft({ ...draft, ogImage: e.target.value })} placeholder="empty = current artwork" className="h-9 rounded-lg border-white/10 bg-white/5 font-mono text-[12px]" />
                  </div>
                  <div className="border-t border-white/10 pt-3">
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-white/40">Twitter / X card overrides (optional)</p>
                    <div className="space-y-3">
                      <div>
                        <label className="mb-1 block text-[11px] text-white/60" htmlFor="meta-twt">twitter:title</label>
                        <Input id="meta-twt" value={draft.twitterTitle} onChange={(e) => setDraft({ ...draft, twitterTitle: e.target.value })} className="h-9 rounded-lg border-white/10 bg-white/5" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-white/60" htmlFor="meta-twd">twitter:description</label>
                        <Input id="meta-twd" value={draft.twitterDescription} onChange={(e) => setDraft({ ...draft, twitterDescription: e.target.value })} className="h-9 rounded-lg border-white/10 bg-white/5" />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] text-white/60" htmlFor="meta-twi">twitter:image URL</label>
                        <Input id="meta-twi" value={draft.twitterImage} onChange={(e) => setDraft({ ...draft, twitterImage: e.target.value })} placeholder="empty = og:image fallback" className="h-9 rounded-lg border-white/10 bg-white/5 font-mono text-[12px]" />
                      </div>
                      <p className="text-[10px] text-white/35">
                        Twitter fields need the <code className="font-mono">schema-seo-editor-extras.sql</code> migration; without it they are
                        saved as part of the row only when the columns exist.
                      </p>
                    </div>
                  </div>
                </div>
              </details>

              <details className="rounded-lg border border-white/10 bg-white/[0.02] p-3">
                <summary className="cursor-pointer text-[12px] font-semibold text-white/70">Version history</summary>
                <div className="mt-3">
                  {!versions ? (
                    <p className="text-[11px] text-white/35">Loading history…</p>
                  ) : !versions.available ? (
                    <p className="text-[11px] text-white/35">
                      History unavailable — run <code className="font-mono">schema-seo-editor-extras.sql</code> to start recording changes.
                    </p>
                  ) : versions.versions.length === 0 ? (
                    <p className="text-[11px] text-white/35">No saves recorded yet for this page.</p>
                  ) : (
                    <ul className="space-y-2">
                      {versions.versions.map((v) => (
                        <li key={v.id} className="rounded-lg border border-white/10 bg-white/[0.02] p-2 text-[11px]">
                          <p className="text-white/60">
                            {new Date(v.saved_at).toLocaleString()} · by {v.saved_by} · {v.changed_fields.join(", ")}
                          </p>
                          {v.title && <p className="truncate text-white/80">{v.title}</p>}
                          {v.description && <p className="truncate text-white/45">{v.description}</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>

              {/* previews */}
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-white/40">
                    Search preview — labelled preview; Google can rewrite titles and snippets
                  </p>
                  <p className="truncate text-[15px] text-[#8ab4f8]">{draft.title || "(no title)"}</p>
                  <p className="truncate text-[12px] text-emerald-400/90">{draft.canonical || editing.url}</p>
                  <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-white/60">{draft.description || "(no description)"}</p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-white/40">Social preview</p>
                  <div className="overflow-hidden rounded-lg bg-white/5">
                    {(draft.ogImage || editing.ogImage) && (
                      <img src={draft.ogImage || (editing.ogImage ?? "")} alt="" className="h-24 w-full object-cover" />
                    )}
                    <div className="p-2">
                      <p className="truncate text-[12px] font-semibold text-white/85">{draft.ogTitle || draft.title || "(og:title)"}</p>
                      <p className="line-clamp-2 text-[11px] text-white/50">{draft.ogDescription || draft.description || "(og:description)"}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
                <Button onClick={save} disabled={saving || !draftDirty(editing, draft)} className="rounded-full bg-[#f0093a] px-5 hover:bg-[#d30734] disabled:opacity-40">
                  <Save className="mr-2 h-4 w-4" /> {saving ? "Saving…" : "Save"}
                </Button>
                <Button onClick={() => { setEditing(null); setDraft(null) }} variant="outline" className="rounded-full border-white/15 bg-white/5">
                  Cancel
                </Button>
                {editing.source !== "generated" && (
                  <Button onClick={() => resetToGenerated(editing)} disabled={saving} variant="outline" className="ml-auto rounded-full border-white/15 bg-white/5 text-white/70">
                    <Undo2 className="mr-2 h-4 w-4" /> Reset to generated
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
