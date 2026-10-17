"use client"

import Image from "next/image"
import { useCallback, useState } from "react"

/**
 * MoviesHeroGallery — manual promotional-artwork slider (owner-supplied
 * images extracted to local public assets). The artwork contains baked-in
 * buttons/labels that are PART OF THE IMAGE ONLY — never rendered as real
 * controls or metadata. Slides keep their native proportions
 * (object-contain, no cropping of embedded text). Manual prev/next only —
 * no autoplay; position is announced via aria-live for screen readers.
 */

const SLIDES = [
  {
    src: "/images/movies/hero-1.jpg",
    width: 1006,
    height: 353,
    alt: "The Last Mission promotional artwork with an action hero and a sunset city.",
  },
  {
    src: "/images/movies/hero-2.jpg",
    width: 922,
    height: 205,
    alt: "StreamPlay promotional artwork: Bigger Stories. Brighter Worlds.",
  },
]

export function MoviesHeroGallery() {
  const [index, setIndex] = useState(0)
  const count = SLIDES.length

  const prev = useCallback(() => setIndex((i) => (i - 1 + count) % count), [count])
  const next = useCallback(() => setIndex((i) => (i + 1) % count), [count])

  const controlClasses =
    "grid h-[42px] w-[42px] place-items-center rounded-full border border-[#3C4D64] bg-[#101A28] text-[18px] leading-none text-[#E7EDF5] transition-colors hover:border-[#E5093A] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFBD75] disabled:opacity-40"

  return (
    <div className="bg-[#080B10]">
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label="StreamPlay promotional artwork"
        className="mx-auto grid aspect-[1008/353] w-full max-w-[1100px] place-items-center overflow-hidden"
      >
        {SLIDES.map((s, i) => (
          <div key={s.src} className={i === index ? "contents" : "hidden"} aria-hidden={i !== index}>
            <Image
              src={s.src}
              alt={i === index ? s.alt : ""}
              width={s.width}
              height={s.height}
              sizes="(max-width: 1100px) 100vw, 1100px"
              priority={i === 0}
              className="max-h-full w-auto max-w-full object-contain"
            />
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3 px-4 pb-3 pt-1 md:justify-end md:pr-6">
        <button type="button" className={controlClasses} onClick={prev} aria-label="Previous banner">
          <span aria-hidden>←</span>
        </button>
        <span aria-live="polite" aria-atomic="true" className="min-w-[34px] text-center text-[12px] text-[#B9C6D7]">
          {index + 1} / {count}
        </span>
        <button type="button" className={controlClasses} onClick={next} aria-label="Next banner">
          <span aria-hidden>→</span>
        </button>
      </div>
    </div>
  )
}
