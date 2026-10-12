import "server-only"

/**
 * Stream probe — validates that a channel's manifest actually responds and
 * parses as HLS. A channel is OK if ANY of its sources passes (that's the
 * whole point of multi-source failover). Used by the cron health worker and
 * the admin panel's single-channel re-probe.
 *
 * Honesty rules (same as scripts/probe_channels.py):
 *   - only successes are ever recorded as "ok"
 *   - a probe failure is not proof a channel is dead (geo / network
 *     false negatives) — the cron route requires 2 consecutive failures
 *     before a channel is unlisted, and admins can always restore.
 */

const PROBE_TIMEOUT_MS = 5_000

export interface ProbeResult {
  ok: boolean
  /** index of the source that worked, when ok */
  sourceIdx?: number
  /** highest variant height seen in a master manifest, when present */
  maxHeight?: number
  reason?: string
}

/** GET a manifest and confirm it looks like HLS. */
async function probeUrl(url: string): Promise<ProbeResult> {
  try {
    const res = await fetch(url, {
      redirect: "follow",
      headers: {
        // some CDNs reject requests without a browser-ish UA
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36",
      },
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    })
    if (!res.ok) return { ok: false, reason: `http-${res.status}` }
    const text = await res.text()
    if (!text.includes("#EXTM3U")) return { ok: false, reason: "not-manifest" }
    // master playlist → look for variant resolutions
    let maxHeight: number | undefined
    const re = /RESOLUTION=\d+x(\d+)/g
    let m: RegExpExecArray | null
    while ((m = re.exec(text))) {
      const h = Number(m[1])
      if (!maxHeight || h > maxHeight) maxHeight = h
    }
    return { ok: true, maxHeight }
  } catch (e) {
    const msg = e instanceof Error ? e.name : "error"
    return { ok: false, reason: msg === "TimeoutError" ? "timeout" : "network" }
  }
}

/** Probe up to the first N sources of a channel — ok if any passes. */
export async function probeChannel(sources: { u: string }[], maxSources = 2): Promise<ProbeResult> {
  for (let i = 0; i < Math.min(sources.length, maxSources); i++) {
    const r = await probeUrl(sources[i].u)
    if (r.ok) return { ...r, sourceIdx: i }
  }
  return { ok: false, reason: "all-sources-failed" }
}

/** Bounded-concurrency map for batch probes. */
export async function probeBatch<T, R>(
  items: T[],
  fn: (item: T) => Promise<R>,
  concurrency = 20
): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const i = next++
      if (i >= items.length) return
      out[i] = await fn(items[i])
    }
  })
  await Promise.all(workers)
  return out
}
