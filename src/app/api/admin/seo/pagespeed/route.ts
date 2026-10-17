import { NextRequest, NextResponse } from "next/server"
import { runPageSpeed } from "@/lib/seo/pagespeed"
import { requireAdmin, selfOrigin } from "@/lib/admin-auth"
import { checkSameOriginUrl } from "@/lib/seo/ssrf"
import { getSetting } from "@/lib/seo/store"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60 // literal required by Next segment config; Hobby cap

/**
 * POST /api/admin/seo/pagespeed — run the official PageSpeed Insights API
 * against one URL of THIS deployment (same-origin enforced) for a chosen
 * strategy. The optional PAGESPEED_API_KEY stays server-side. Failures are
 * reported honestly ({available:false, reason}) — never synthesized scores.
 */

// small in-process cache so Refresh-spam doesn't burn PSI quota
type CacheEntry = { at: number; data: unknown }
const psiCache = new Map<string, CacheEntry>()
const TTL = 10 * 60 * 1000
let inflight: Promise<unknown> | null = null // one PSI call at a time (each takes 10–30s)

export async function POST(req: NextRequest) {
  const gate = await requireAdmin(req)
  if (!gate.ok) return gate.response

  let body: { url?: string; strategy?: string }
  try {
    body = (await req.json()) as typeof body
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 })
  }

  const strategy = body.strategy === "desktop" ? "desktop" : "mobile"
  const origin = selfOrigin(req)
  if (!origin) return NextResponse.json({ error: "could not resolve scan origin" }, { status: 400 })

  const target = body.url ? body.url : `${origin}/`
  const check = checkSameOriginUrl(target, origin)
  if (!check.ok) {
    return NextResponse.json(
      { error: `URL rejected (${check.reason}) — PageSpeed can only analyze this site's own public pages` },
      { status: 400 }
    )
  }

  const cacheKey = `${strategy}|${target}`
  const hit = psiCache.get(cacheKey)
  if (hit && Date.now() - hit.at < TTL) {
    return NextResponse.json({ ...(hit.data as object), cached: true })
  }

  if (inflight) {
    return NextResponse.json({ error: "another PageSpeed run is in progress — try again in a few seconds" }, { status: 429 })
  }

  // canonical name first; Vercel var may have been added as "PageSpeed_Insights_API";
  // then the super-admin managed setting (google_pagespeed_api_key) as fallback
  const stored = await getSetting("google_pagespeed_api_key").catch(() => null)
  const apiKey = process.env.PAGESPEED_API_KEY ?? process.env.PageSpeed_Insights_API ?? stored ?? undefined
  const run = runPageSpeed(target, strategy, apiKey)
  inflight = run
  const result = await run.finally(() => {
    inflight = null
  })
  psiCache.set(cacheKey, { at: Date.now(), data: result })
  return NextResponse.json(result)
}
