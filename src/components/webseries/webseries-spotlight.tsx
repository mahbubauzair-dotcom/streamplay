"use client"

import Image from "next/image"
import { useCallback, useState } from "react"
import type { SpotlightSlide } from "@/lib/series-list"

/**
 * WebseriesSpotlight — the "IN THE SPOTLIGHT" artwork carousel inside the
 * /webseries/ hero. Owner-supplied images extracted to local public assets;
 * the crop was applied at extraction time so captured website chrome
 * (white headers, scrollbars, out-of-frame buttons) stays hidden. Offers and
 * buttons visible INSIDE the artwork are part of the image only — never
 * rendered as real controls or metadata. Slides keep their native
 * proportions (object-contain, no cropping of embedded text). Manual
 * prev/next + numbered picker only — no autoplay; position is announced via
 * aria-live for screen readers. A slide's title links to its series detail
 * page ONLY when that series really exists in the catalogue.
 */

const pad = (n: number) => String(n).padStart(2, "0")

export function WebseriesSpotlight({ slides }: { slides: SpotlightSlide[] }) {
  const [index, setIndex] = useState(0)
  const count = slides.length

  const prev = useCallback(() => setIndex((i) => (i - 1 + count) % count), [count])
  const next = useCallback(() => setIndex((i) => (i + 1) % count), [count])

  const controlClasses =
    "grid h-[42px] w-[42px] place-items-center rounded-full border border-[#3C4D64] bg-[#101A28] text-[18px] leading-none text-[#E7EDF5] transition-colors hover:border-[#E5093A] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFBD75]"

  return (
    <div className="min-w-0 overflow-hidden rounded-[15px] border border-[#26303D] bg-[#05080D] shadow-[0_14px_38px_rgba(0,0,0,0.32)]">
      {/* top bar */}
      <div className="flex items-center justify-between bg-[#090E16] px-[17px] py-3 text-[9px] font-semibold tracking-[2px] text-[#B6C1CF]">
        <span>IN THE SPOTLIGHT</span>
        <span aria-live="polite" aria-atomic="true">
          {pad(index + 1)} / {pad(count)}
        </span>
      </div>

      {/* artwork frame — native proportions, centered, nothing cropped */}
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label="Series promotional artwork"
        className="grid aspect-[16/10] w-full place-items-center overflow-hidden bg-[#020406] px-3"
      >
        {slides.map((s, i) => (
          <div key={s.src} className={i === index ? "contents" : "hidden"} aria-hidden={i !== index}>
            <Image
              src={s.src}
              alt={i === index ? s.alt : ""}
              width={s.width}
              height={s.height}
              priority={i === 0}
              sizes="(max-width: 1024px) 100vw, 780px"
              className="max-h-full w-auto max-w-full object-contain"
            />
          </div>
        ))}
      </div>

      {/* bottom bar: spotlight label + real series link + manual controls */}
      <div className="flex items-center justify-between gap-3 bg-[#090E16] px-[17px] py-3.5">
        <div className="min-w-0">
          <small className="text-[8px] font-semibold tracking-[2px] text-[#EC5477]">ARTWORK SPOTLIGHT</small>
          <h2 id="spotlight-title" className="mt-1 truncate text-[18px] font-bold text-[#F7F7F8]">
            {activeTitle(slides, index)}
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <button type="button" className={controlClasses} onClick={prev} aria-label="Previous series">
            <span aria-hidden>←</span>
          </button>
          <button type="button" className={controlClasses} onClick={next} aria-label="Next series">
            <span aria-hidden>→</span>
          </button>
        </div>
      </div>

      {/* numbered picker — selects the slide; ↗ marks slides whose title is a
          real catalogue series with a real detail page */}
      <div className="grid grid-cols-2 gap-2.5 px-[17px] pb-4 pt-1 sm:grid-cols-4">
        {slides.map((s, i) => (
          <button
            key={s.src}
            type="button"
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
            className="flex items-center gap-2 rounded-[12px] border border-[#283140] bg-white/[0.01] px-2.5 py-3 text-left text-[12px] text-[#DCE4EE] transition-colors hover:border-[#B72C4C] aria-pressed:border-[#B72C4C] aria-pressed:bg-[linear-gradient(120deg,#E5093A22,#E5093A07)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFBD75]"
          >
            <span className="text-[10px] text-[#8390A2]">{pad(i + 1)}</span>
            <span className="min-w-0 flex-1 truncate">{s.title}</span>
            {s.detailUrl ? (
              <span aria-hidden className="text-[#FF849F]">
                ↗
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {/* artwork honesty note */}
      <p className="border-t border-white/5 px-[17px] py-3 text-[10px] leading-[1.6] text-[#778699]">
        Supplied promotional screenshots. Offers, rankings and buttons pictured belong to the original
        sources; StreamPlay availability is not confirmed by this artwork.
      </p>
    </div>
  )
}

/** Spotlight title — a real link only when the series exists in the catalogue. */
function activeTitle(slides: SpotlightSlide[], index: number) {
  const s = slides[index]
  if (s.detailUrl) {
    return (
      <a
        href={s.detailUrl}
        aria-label={`View ${s.title} details`}
        className="transition-colors hover:text-[#FF849F] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFBD75]"
      >
        {s.title}
      </a>
    )
  }
  return s.title
}
