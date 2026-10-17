"use client"

import { useState } from "react"
import type { SeriesListItem } from "@/lib/series-list"

/**
 * SeriesCard — one real catalogue series in the /webseries/ grid.
 *
 * The poster links to the EXISTING public detail route when the series has
 * one (real /webseries/<slug>-<id>/ URL from the registry); "Open in
 * StreamPlay" goes to the app's existing series route (/#/show/<id>).
 * Meta shows only verified catalogue fields: year, the REAL season count
 * (from the episodes table — omitted when no episode rows exist) and the
 * listed episode count. Nothing is invented.
 */
export function SeriesCard({ series }: { series: SeriesListItem }) {
  const [imgFailed, setImgFailed] = useState(false)
  const meta = [
    series.year?.toString(),
    series.seasons != null ? `${series.seasons} season${series.seasons === 1 ? "" : "s"}` : null,
    `${series.eps} episode${series.eps === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <article className="min-w-0">
      {series.detailUrl ? (
        <a
          href={series.detailUrl}
          aria-label={`View ${series.title}`}
          className="block overflow-hidden rounded-[13px] border border-[#2A3543] bg-[linear-gradient(150deg,#24354B,#0A111C_70%,#492435)] transition-[transform,border-color] duration-200 hover:-translate-y-[3px] hover:border-[#E5093A] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFBD75]"
        >
          {series.poster && !imgFailed ? (
            <img
              src={series.poster}
              alt={`${series.title} poster`}
              width={300}
              height={450}
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover"
              style={{ aspectRatio: "2 / 3" }}
            />
          ) : (
            <div
              className="grid h-full w-full place-items-center px-4 py-6 text-center text-[19px] font-bold leading-tight tracking-[-0.5px] text-[#DCE4EE]"
              style={{ aspectRatio: "2 / 3", background: "radial-gradient(ellipse at top right, #66798B44, transparent 70%)" }}
            >
              {series.title}
            </div>
          )}
        </a>
      ) : (
        <div
          className="grid place-items-center overflow-hidden rounded-[13px] border border-[#2A3543] px-4 py-6 text-center text-[19px] font-bold leading-tight tracking-[-0.5px] text-[#DCE4EE]"
          style={{ aspectRatio: "2 / 3", background: "linear-gradient(150deg,#24354B,#0A111C 70%,#492435)" }}
          aria-label={`${series.title} (details available in the StreamPlay app)`}
        >
          {series.title}
        </div>
      )}

      <h3 className="mt-2.5 mb-1 truncate text-[14px] font-semibold text-[#F7F7F8]" title={series.title}>
        {series.title}
      </h3>
      <p className="m-0 text-[12px] text-[#94A2B5]">{meta || "Series"}</p>
      <a
        href={series.appUrl}
        className="mt-2 inline-block text-[11px] font-semibold text-[#FF849F] hover:text-[#FF5B78] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFBD75]"
      >
        Open in StreamPlay ↗
      </a>
    </article>
  )
}
