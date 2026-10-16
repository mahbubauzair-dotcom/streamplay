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

export function IssueRow({ issue }: { issue: Issue }) {
  const [open, setOpen] = useState(false)
  const sev = SEV_STYLE[issue.severity] ?? SEV_STYLE.low
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03]">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 p-3 text-left" aria-expanded={open}>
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
          <p className="text-white/65">
            <span className="text-white/40">Detail:</span> {issue.detail}
          </p>
          <p className="text-white/65">
            <span className="text-white/40">Suggested fix (needs your approval to apply):</span> {issue.fix}
          </p>
          <p className="text-white/35">Category: {issue.category} · source: self-origin crawl</p>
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
