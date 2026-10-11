"use client"

/** Anonymous device id — lets a browser update its own vote. Non-personal. */

const KEY = "streamplay:device"

export function getDeviceId(): string {
  if (typeof window === "undefined") return ""
  try {
    let id = window.localStorage.getItem(KEY)
    if (!id) {
      id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
      window.localStorage.setItem(KEY, id)
    }
    return id
  } catch {
    return ""
  }
}

export interface HealthSummary {
  enabled: boolean
  up: number
  down: number
  my: "up" | "down" | null
}

export async function fetchHealth(
  channelId: string,
  deviceId: string,
  signal?: AbortSignal
): Promise<HealthSummary> {
  const params = new URLSearchParams({ channel: channelId })
  if (deviceId) params.set("device", deviceId)
  const res = await fetch(`/api/health?${params}`, { signal })
  if (!res.ok) throw new Error(`health ${res.status}`)
  return (await res.json()) as HealthSummary
}

export async function castVote(
  channelId: string,
  deviceId: string,
  vote: "up" | "down"
): Promise<HealthSummary & { ok: boolean }> {
  const res = await fetch("/api/health", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ channel: channelId, device: deviceId, vote }),
  })
  if (!res.ok) throw new Error(`vote ${res.status}`)
  return (await res.json()) as HealthSummary & { ok: boolean }
}
