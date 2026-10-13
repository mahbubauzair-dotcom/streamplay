/**
 * Google PageSpeed Insights API client (server-side only).
 *
 * Official endpoint: https://www.googleapis.com/pagespeedonline/v5/runPagespeed
 * Works WITHOUT an API key at low volume; with PAGESPEED_API_KEY the free
 * daily quota rises substantially. The key never leaves the server.
 *
 * Honesty rules: a failed/limited call yields { available:false, reason },
 * never fabricated scores. Missing field data (CrUX) is reported as such —
 * lab (Lighthouse) data and field (real-user) data are labeled separately.
 */

const PSI_ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed"

export interface PsiCategory {
  id: string
  label: string
  score: number | null // 0..1, null when not computed
}

export interface PsiCwvMetric {
  id: string
  label: string
  value: string
  category: "good" | "ni" | "poor" | "unknown"
}

export interface PsiSuggestion {
  audit: string
  title: string
  displayValue: string
  savingsMs: number
}

export interface PsiResult {
  available: true
  strategy: "mobile" | "desktop"
  url: string
  source: "psi-api-v5"
  fetchedAt: string
  lab: PsiCategory[]
  performanceScore: number | null
  fieldData: {
    available: boolean
    overallCategory: string | null
    metrics: PsiCwvMetric[]
  }
  suggestions: PsiSuggestion[]
  finalUrl: string
}

export interface PsiUnavailable {
  available: false
  strategy: "mobile" | "desktop"
  url: string
  reason: string
  httpStatus?: number
}

export async function runPageSpeed(
  url: string,
  strategy: "mobile" | "desktop",
  apiKey: string | undefined,
  timeoutMs = 45_000
): Promise<PsiResult | PsiUnavailable> {
  const params = new URLSearchParams({ url, strategy })
  if (apiKey) params.set("key", apiKey)
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), timeoutMs)
  let res: Response
  try {
    res = await fetch(`${PSI_ENDPOINT}?${params.toString()}`, {
      signal: ac.signal,
      headers: { accept: "application/json" },
    })
  } catch (e) {
    clearTimeout(timer)
    return {
      available: false,
      strategy,
      url,
      reason: e instanceof Error && e.name === "AbortError" ? `PSI did not respond within ${timeoutMs / 1000}s` : "could not reach the PageSpeed API",
    }
  }
  clearTimeout(timer)

  if (!res.ok) {
    let detail = `PSI returned HTTP ${res.status}`
    try {
      const err = (await res.json()) as { error?: { message?: string } }
      if (err?.error?.message) detail += `: ${err.error.message}`
    } catch {
      /* keep default */
    }
    if (res.status === 429) detail = "PSI quota exceeded for now — try again later or add PAGESPEED_API_KEY"
    if (res.status === 400) detail = "PSI rejected the URL (is it publicly reachable?)"
    if (res.status === 500 && !apiKey) detail += " (PSI can be flaky without an API key — retry or add PAGESPEED_API_KEY)"
    return { available: false, strategy, url, reason: detail, httpStatus: res.status }
  }

  type PsiJson = {
    id?: string
    lighthouseResult?: {
      finalDisplayedUrl?: string
      categories?: Record<string, { score: number | null }>
      audits?: Record<string, { title?: string; displayValue?: string; details?: { type?: string; overallSavingsMs?: number } }>
    }
    loadingExperience?: {
      overall_category?: string
      metrics?: Record<string, { percentile?: number; category?: string; displayValue?: string }>
    }
  }
  let json: PsiJson
  try {
    json = (await res.json()) as PsiJson
  } catch {
    return { available: false, strategy, url, reason: "PSI returned invalid JSON", httpStatus: res.status }
  }

  const lh = json.lighthouseResult
  if (!lh?.categories) {
    return { available: false, strategy, url, reason: "PSI response contained no Lighthouse result (page may have failed to load in the test browser)", httpStatus: res.status }
  }

  const catLabels: Record<string, string> = {
    performance: "Performance",
    accessibility: "Accessibility",
    "best-practices": "Best Practices",
    seo: "SEO",
  }
  const lab: PsiCategory[] = Object.entries(lh.categories).map(([id, c]) => ({
    id,
    label: catLabels[id] ?? id,
    score: c.score,
  }))

  // field data (CrUX) — genuinely absent for low-traffic sites; report honestly
  const metrics: PsiCwvMetric[] = []
  const metricLabels: Record<string, string> = {
    FCP: "First Contentful Paint",
    LCP: "Largest Contentful Paint",
    TBT: "Total Blocking Time (proxy)",
    CLS: "Cumulative Layout Shift",
    FID: "First Input Delay",
    INP: "Interaction to Next Paint",
    EXP: "Experimental",
  }
  const mapCat = (c?: string): "good" | "ni" | "poor" | "unknown" =>
    c === "GOOD" ? "good" : c === "AVERAGE" ? "ni" : c === "POOR" ? "poor" : "unknown"
  const le = json.loadingExperience
  if (le?.metrics) {
    for (const [id, m] of Object.entries(le.metrics)) {
      metrics.push({
        id,
        label: metricLabels[id] ?? id,
        value: m.displayValue ?? String(m.percentile ?? "?"),
        category: mapCat(m.category),
      })
    }
  }

  const suggestions: PsiSuggestion[] = Object.entries(lh.audits ?? {})
    .filter(([, a]) => a.details?.type === "opportunity" && (a.details?.overallSavingsMs ?? 0) > 50)
    .sort((a, b) => (b[1].details?.overallSavingsMs ?? 0) - (a[1].details?.overallSavingsMs ?? 0))
    .slice(0, 5)
    .map(([id, a]) => ({
      audit: id,
      title: a.title ?? id,
      displayValue: a.displayValue ?? "",
      savingsMs: a.details?.overallSavingsMs ?? 0,
    }))

  return {
    available: true,
    strategy,
    url,
    source: "psi-api-v5",
    fetchedAt: new Date().toISOString(),
    lab,
    performanceScore: lh.categories.performance?.score ?? null,
    fieldData: {
      available: metrics.length > 0,
      overallCategory: le?.overall_category ?? null,
      metrics,
    },
    suggestions,
    finalUrl: lh.finalDisplayedUrl ?? url,
  }
}
