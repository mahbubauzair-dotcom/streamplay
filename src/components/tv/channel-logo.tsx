"use client"

import { useState } from "react"
import { cn } from "@/lib/utils"
import { initials, logoRelayUrl, nameGradient } from "@/lib/visuals"

type Stage = "direct" | "relay" | "fallback"

interface ChannelLogoProps {
  logo: string | null | undefined
  name: string
  className?: string
  /** tailwind classes for the <img> inside the tile */
  imgClassName?: string
  fallbackClassName?: string
  referrerPolicy?: "no-referrer"
}

/**
 * Channel logo with graceful degradation:
 *   1. try the CDN url directly
 *   2. on failure, retry once through the cached logo relay
 *   3. finally fall back to a deterministic gradient tile with initials
 */
export function ChannelLogo({
  logo,
  name,
  className,
  imgClassName,
  fallbackClassName,
}: ChannelLogoProps) {
  const [stage, setStage] = useState<Stage>(logo ? "direct" : "fallback")
  const [src, setSrc] = useState<string | null>(logo ?? null)
  const [prevLogo, setPrevLogo] = useState(logo)

  // reset the retry chain when the logo (channel) changes — adjust-during-render
  if (prevLogo !== logo) {
    setPrevLogo(logo)
    setStage(logo ? "direct" : "fallback")
    setSrc(logo ?? null)
  }

  if (!logo || stage === "fallback" || !src) {
    return (
      <div
        className={cn(
          "flex items-center justify-center",
          fallbackClassName ?? "h-full w-full"
        )}
        style={{ background: nameGradient(name) }}
        aria-label={`${name} logo placeholder`}
      >
        <span className="font-mono text-2xl font-bold tracking-widest text-white/90 drop-shadow">
          {initials(name)}
        </span>
      </div>
    )
  }

  return (
    <img
      src={src}
      alt={`${name} logo`}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (stage === "direct") {
          setStage("relay")
          setSrc(logoRelayUrl(logo))
        } else {
          setStage("fallback")
        }
      }}
      className={cn("h-full w-full object-contain", imgClassName, className)}
    />
  )
}
