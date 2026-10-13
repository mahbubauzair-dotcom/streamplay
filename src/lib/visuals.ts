"use client"

// Visual helpers: deterministic gradient tiles for missing logos, flags, misc.

const GRADIENTS = [
  ["#7c3aed", "#d946ef"],
  ["#c026d3", "#f43f5e"],
  ["#f59e0b", "#ef4444"],
  ["#8b5cf6", "#ec4899"],
  ["#d946ef", "#f97316"],
  ["#a855f7", "#facc15"],
  ["#e11d48", "#fb923c"],
  ["#9333ea", "#22d3ee"],
]

export function nameGradient(name: string): string {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (Math.imul(31, h) + name.charCodeAt(i)) | 0
  const [a, b] = GRADIENTS[Math.abs(h) % GRADIENTS.length]
  return `linear-gradient(135deg, ${a} 0%, ${b} 100%)`
}

export function initials(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 0) return "TV"
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

export function flagFromCode(code: string | null | undefined): string {
  if (!code || code.length !== 2 || !/^[a-zA-Z]{2}$/.test(code)) return "🛰️"
  return String.fromCodePoint(
    ...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)
  )
}

export function formatCount(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`
  return String(n)
}

/** Builds the ordered playback attempt list for a channel's sources. */
export interface PlayAttempt {
  url: string
  label: string
  proxied: boolean
}

/**
 * Formats the browser can actually play in our hls.js/native pipeline.
 * DASH (.mpd) is NEVER playable here, and extension-less URLs can only be
 * played by native-HLS browsers (Safari) — hls.js skips them instantly.
 */
const PLAYABLE_RE = /\.(m3u8?|mp4|webm|ogg)(\?|$)/i

export function buildAttempts(sources: { u: string; p: 0 | 1 }[]): PlayAttempt[] {
  // .mpd (DASH) sources used to burn 2 attempts each (direct + relay) and
  // push playable .m3u8 sources past the attempt cap — the player then showed
  // "Signal lost" even though a working source existed further down the list.
  // Drop them outright; deprioritise extension-less after extension'd sources.
  const primary = sources.filter((s) => PLAYABLE_RE.test(s.u))
  const nativeOnly = sources.filter(
    (s) => !PLAYABLE_RE.test(s.u) && !s.u.toLowerCase().includes(".mpd")
  )
  const attempts: PlayAttempt[] = []
  let n = 1
  for (const s of [...primary, ...nativeOnly]) {
    if (!s.p) {
      attempts.push({ url: s.u, label: `Source ${n} · direct`, proxied: false })
    }
    attempts.push({ url: s.u, label: `Source ${n} · relay`, proxied: true })
    n++
  }
  return attempts.slice(0, 12)
}

export function proxiedUrl(channelId: string, url: string): string {
  return `/api/stream-proxy?ch=${encodeURIComponent(channelId)}&u=${encodeURIComponent(url)}`
}

/** Two-stage logo loading: direct → cached relay → gradient fallback. */
export function logoRelayUrl(url: string): string {
  return `/api/logo-proxy?u=${encodeURIComponent(url)}`
}
