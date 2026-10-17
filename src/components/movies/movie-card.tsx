"use client"

import { useState } from "react"
import type { MovieListItem } from "@/lib/movies-list"

/**
 * MovieCard — one real catalogue movie in the /movies/ grid.
 *
 * The poster links to the EXISTING public detail route when the movie has
 * one (real /movies/<slug>-<id>/ URL from the registry); "Open in StreamPlay"
 * goes to the app's existing playback route (/#/movie/<id>). Posters are
 * served through the existing /api/logo-proxy relay with a title fallback
 * when artwork is missing — nothing is invented.
 */
export function MovieCard({ movie }: { movie: MovieListItem }) {
  const [imgFailed, setImgFailed] = useState(false)
  const meta = [movie.year?.toString(), movie.category].filter(Boolean).join(" · ")

  return (
    <article className="min-w-0">
      {movie.detailUrl ? (
        <a
          href={movie.detailUrl}
          aria-label={`View ${movie.title}`}
          className="block overflow-hidden rounded-[13px] border border-[#2A3543] bg-[linear-gradient(150deg,#24354B,#0A111C_70%,#492435)] transition-[transform,border-color] duration-200 hover:-translate-y-[3px] hover:border-[#E5093A] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFBD75]"
        >
          {movie.poster && !imgFailed ? (
            <img
              src={movie.poster}
              alt={`${movie.title} poster`}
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
              {movie.title}
            </div>
          )}
        </a>
      ) : (
        <div
          className="grid place-items-center overflow-hidden rounded-[13px] border border-[#2A3543] px-4 py-6 text-center text-[19px] font-bold leading-tight tracking-[-0.5px] text-[#DCE4EE]"
          style={{ aspectRatio: "2 / 3", background: "linear-gradient(150deg,#24354B,#0A111C 70%,#492435)" }}
          aria-label={`${movie.title} (details available in the StreamPlay app)`}
        >
          {movie.title}
        </div>
      )}

      <h3 className="mt-2.5 mb-1 truncate text-[14px] font-semibold text-[#F7F7F8]" title={movie.title}>
        {movie.title}
      </h3>
      <p className="m-0 text-[12px] text-[#94A2B5]">{meta || "Movie"}</p>
      <a
        href={movie.appUrl}
        className="mt-2 inline-block text-[11px] font-semibold text-[#FF849F] hover:text-[#FF5B78] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFBD75]"
      >
        Open in StreamPlay ↗
      </a>
    </article>
  )
}
