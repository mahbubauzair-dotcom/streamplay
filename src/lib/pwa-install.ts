"use client"

/**
 * StreamPlay PWA install — THE single shared installation handler.
 *
 * Exactly one `beforeinstallprompt` listener exists for the whole app (this
 * module). Both the header and footer buttons consume the same state through
 * `useInstallState()` and trigger the same deferred prompt through
 * `promptInstall()`. Never attach another `beforeinstallprompt` listener
 * anywhere else.
 *
 * States:
 *  - "available"   the browser deferred an install prompt; buttons can fire it
 *  - "installed"   running as installed app (standalone) or `appinstalled` fired
 *  - "ios"         iOS/iPadOS Safari — no custom prompt; guide to Share → Add
 *  - "unavailable" browser supports neither the event nor is installable
 */
import { useSyncExternalStore } from "react"

export type InstallState = "available" | "installed" | "ios" | "unavailable"

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

let deferred: BeforeInstallPromptEvent | null = null
let installed = false
let listeners = new Set<() => void>()

const notify = () => listeners.forEach((l) => l())

function isStandalone(): boolean {
  if (typeof window === "undefined") return false
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    // iOS Safari exposes standalone via navigator
    (navigator as { standalone?: boolean }).standalone === true
  )
}

function isIOS(): boolean {
  if (typeof navigator === "undefined") return false
  const ua = navigator.userAgent
  const iOSLike =
    /iPad|iPhone|iPod/.test(ua) ||
    // iPadOS 13+ masquerades as desktop Safari
    (/Macintosh/.test(ua) && "ontouchend" in document)
  return iOSLike && /WebKit/.test(ua) && !/Edg|Chrom/.test(ua)
}

function initState() {
  if (typeof window === "undefined") return
  installed = isStandalone()

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault()
    deferred = e as BeforeInstallPromptEvent
    notify()
  })

  window.addEventListener("appinstalled", () => {
    installed = true
    deferred = null
    notify()
  })

  // If the user installs later via browser menu, the standalone check in
  // getSnapshot() picks it up on the next render pass.
  window.matchMedia("(display-mode: standalone)").addEventListener?.("change", () => notify())
}

if (typeof window !== "undefined") initState()

function getSnapshot(): InstallState {
  if (installed || isStandalone()) return "installed"
  if (deferred) return "available"
  if (typeof window !== "undefined" && isIOS()) return "ios"
  return "unavailable"
}

// Server has no install concept — render "unavailable" during SSR; the client
// snapshot corrects after hydration.
const serverSnapshot: InstallState = "unavailable"

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot)
}

export type PromptOutcome = "accepted" | "dismissed" | "unavailable" | "ios" | "installed"

/**
 * Fire the real browser install prompt (or report why we can't).
 * The returned outcome comes from the browser's own userChoice — we never
 * report success without the browser confirming.
 */
export async function promptInstall(): Promise<PromptOutcome> {
  const state = getSnapshot()
  if (state === "installed") return "installed"
  if (state === "ios") return "ios"
  if (!deferred) return "unavailable"

  const event = deferred
  try {
    await event.prompt()
    const { outcome } = await event.userChoice
    if (outcome === "accepted") {
      // `appinstalled` will fire and flip shared state; clear early is safe.
      deferred = null
      notify()
    } else {
      // Keep the deferred prompt so the user can retry in this session.
      notify()
    }
    return outcome
  } catch {
    return "unavailable"
  }
}

/** Short, human guidance for the current browser when we can't auto-prompt. */
export function installHint(state: InstallState): string {
  switch (state) {
    case "ios":
      return "On iPhone/iPad: tap the Share button in Safari, then choose “Add to Home Screen”."
    case "unavailable":
      return "This browser can't install apps directly. In Chrome or Edge, open the ⋮ menu and choose “Install StreamPlay”."
    default:
      return ""
  }
}
