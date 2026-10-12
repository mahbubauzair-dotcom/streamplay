"use client"

/**
 * Shared PWA install button — used by the header (desktop), the mobile nav
 * row, and the footer. All behavior lives in the single shared handler in
 * @/lib/pwa-install; this component holds the click→outcome reporting so
 * every entry point behaves identically.
 */
import { useState } from "react"
import { Download } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { installHint, promptInstall, useInstallState } from "@/lib/pwa-install"

type Variant = "header" | "nav-mobile" | "footer"

export function InstallButton({ variant }: { variant: Variant }) {
  const state = useInstallState()
  const [busy, setBusy] = useState(false)

  // Installed apps never see an install CTA.
  if (state === "installed") return null

  const onClick = async () => {
    if (busy) return
    setBusy(true)
    try {
      const outcome = await promptInstall()
      if (outcome === "accepted") {
        // The browser confirmed the user accepted — the actual install
        // finishes asynchronously and fires `appinstalled`.
        toast.success("Installing StreamPlay…", {
          description: "Look for the StreamPlay icon on your home screen.",
        })
      } else if (outcome === "dismissed") {
        // Silent by design — the button stays available for later.
      } else {
        toast.info(installHint(state), {
          description:
            state === "ios"
              ? undefined
              : "Direct install is supported in Chrome, Edge and Samsung Internet.",
        })
      }
    } finally {
      setBusy(false)
    }
  }

  const base =
    "focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 transition-all"

  if (variant === "header") {
    return (
      <button
        onClick={onClick}
        disabled={busy}
        aria-label="Install StreamPlay app"
        title="Install StreamPlay app"
        className={cn(
          base,
          "hidden h-9 items-center gap-1.5 rounded-full border border-rose-400/25 bg-gradient-to-r from-[#FF4D6D]/15 to-[#C20442]/15 px-3 text-sm text-rose-200 sm:flex",
          "hover:border-rose-400/50 hover:from-[#FF4D6D]/25 hover:to-[#C20442]/25 hover:text-white",
        )}
      >
        <Download className="h-4 w-4" />
        <span className="hidden lg:inline">Install App</span>
      </button>
    )
  }

  if (variant === "nav-mobile") {
    return (
      <button
        onClick={onClick}
        disabled={busy}
        aria-label="Install StreamPlay app"
        title="Install StreamPlay app"
        className={cn(
          base,
          "relative flex h-8 w-8 items-center justify-center rounded-full text-rose-200/90 hover:text-white sm:hidden",
        )}
      >
        <Download className="h-[18px] w-[18px]" />
      </button>
    )
  }

  return (
    <button
      onClick={onClick}
      disabled={busy}
      className={cn(
        base,
        "inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#FF4D6D] to-[#C20442] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-rose-900/40 hover:brightness-110 active:scale-[0.98]",
      )}
    >
      <Download className="h-4 w-4" />
      Install StreamPlay
    </button>
  )
}
