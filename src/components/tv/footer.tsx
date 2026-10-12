"use client"

import { Github, Tv } from "lucide-react"
import { useStreamPlay } from "@/lib/store"
import { formatCount } from "@/lib/visuals"
import { InstallButton } from "@/components/tv/install-button"

export function Footer() {
  const meta = useStreamPlay((s) => s.meta)
  const stats = meta?.stats

  return (
    <footer className="mt-auto border-t border-white/8 bg-black/25 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 md:grid-cols-3 md:px-8">
        <div>
          <div className="flex items-center gap-2.5">
            <img
              src="/brand/icon-192.png"
              alt=""
              width={26}
              height={26}
              className="h-[26px] w-[26px] flex-none rounded-[7px]"
            />
            <span className="font-wordmark text-base font-bold leading-none tracking-tight text-white">
              Stream
              <span className="bg-gradient-to-r from-[#FF4D6D] to-[#C20442] bg-clip-text text-transparent">
                Play
              </span>
            </span>
          </div>
          <p className="mt-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.32em] text-white/45">
            Watch · Explore · Enjoy
          </p>
          <p className="mt-3 max-w-sm text-xs leading-relaxed text-muted-foreground">
            The world, live. A cinematic window into free-to-air television from
            every corner of the planet. StreamPlay hosts no content — it links to
            publicly available streams curated by the open-source community.
          </p>
          <h3 className="mt-6 font-mono text-[11px] font-semibold uppercase tracking-widest text-white/50">
            Get the app
          </h3>
          <p className="mt-2 max-w-sm text-xs leading-relaxed text-muted-foreground">
            Install StreamPlay as an app — instant access, full-screen playback,
            no store required.
          </p>
          <div className="mt-3">
            <InstallButton variant="footer" />
          </div>
        </div>

        {stats && (
          <div className="md:justify-self-center">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-widest text-white/50">
              Network status
            </h3>
            <dl className="mt-3 grid grid-cols-2 gap-x-10 gap-y-2 text-xs">
              <Stat label="Channels" value={formatCount(stats.channels)} />
              <Stat label="Countries" value={String(stats.countries)} />
              <Stat label="Stream sources" value={formatCount(stats.streams)} />
              <Stat label="Free-TV verified" value={formatCount(stats.verified)} />
            </dl>
          </div>
        )}

        <div className="md:justify-self-end">
          <h3 className="font-mono text-[11px] font-semibold uppercase tracking-widest text-white/50">
            Data sources
          </h3>
          <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
            <li>
              <a
                href="https://github.com/iptv-org/iptv"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1.5 transition-colors hover:text-rose-300"
              >
                <Github className="h-3.5 w-3.5" /> iptv-org/iptv — global channel index
              </a>
            </li>
            <li>
              <a
                href="https://github.com/Free-TV/IPTV"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1.5 transition-colors hover:text-rose-300"
              >
                <Tv className="h-3.5 w-3.5" /> Free-TV/IPTV — curated quality playlist
              </a>
            </li>
            <li className="pt-1 text-[11px] text-muted-foreground/70">
              Channel data licensed CC0. Stream availability may vary by region.
            </li>
          </ul>
        </div>
      </div>
    </footer>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground/70">{label}</dt>
      <dd className="font-mono text-sm font-semibold text-flare">{value}</dd>
    </div>
  )
}
