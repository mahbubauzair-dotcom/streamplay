import { LayoutGrid, Play } from "lucide-react"

/**
 * LiveTvHero — cinematic hero banner for /live-tv/.
 *
 * Server component: the H1 and subheading are rendered into the final HTML
 * (SEO requirement). Purely CSS-generated branded background — no external
 * stock imagery, no screenshots. Palette is the approved StreamPlay set
 * (#04070B base, controlled #E5093A crimson, blue broadcast wash).
 * CTAs are real anchors to the page's own sections (scroll, no fake routes).
 */
export function LiveTvHero({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <section
      aria-labelledby="live-tv-title"
      className="relative isolate overflow-hidden rounded-[22px] border border-white/10 bg-[#070B12] shadow-[0_22px_80px_rgba(0,0,0,0.34)]"
    >
      {/* branded gradient wash — navy/black base + controlled crimson accent */}
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 83% 45%, rgba(229,9,58,0.40), transparent 26%), radial-gradient(circle at 62% 28%, rgba(37,113,220,0.32), transparent 30%), linear-gradient(105deg, #0D1520 5%, #070B12 48%, #111A27 100%)",
        }}
      />
      {/* broadcast scanline texture, faded out to the left */}
      <div
        aria-hidden
        className="absolute inset-0 opacity-30"
        style={{
          background:
            "repeating-linear-gradient(90deg, transparent 0 62px, rgba(255,255,255,0.04) 63px 64px)",
          maskImage: "linear-gradient(90deg, transparent, #000 45%)",
          WebkitMaskImage: "linear-gradient(90deg, transparent, #000 45%)",
        }}
      />
      {/* broadcast orb */}
      <div
        aria-hidden
        className="pointer-events-none absolute -right-[4%] top-[12%] hidden h-[230px] w-[230px] rounded-full border border-[#7BBCFF]/30 shadow-[inset_0_0_50px_rgba(45,136,255,0.22),0_0_70px_rgba(229,9,58,0.20)] md:right-[7%] md:block"
      >
        <div className="absolute inset-[19px] rounded-full border border-white/10 [transform:rotate(62deg)_scaleX(0.55)]" />
        <div className="absolute inset-[42px] rounded-full border border-white/10 [transform:rotate(-62deg)_scaleX(0.55)]" />
      </div>
      {/* glass overlay for text contrast */}
      <div
        aria-hidden
        className="absolute inset-0 bg-gradient-to-t from-[#04070B]/90 via-[#04070B]/35 to-transparent"
      />

      <div className="relative z-[1] max-w-[780px] px-6 py-9 md:px-10 md:py-12 lg:px-12">
        <p className="flex items-center gap-2.5 text-[10px] font-extrabold uppercase tracking-[0.22em] text-[#FF5B78]">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full rounded-full bg-[#E5093A] opacity-60 motion-safe:animate-ping" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#E5093A] shadow-[0_0_0_4px_rgba(229,9,58,0.16)]" />
          </span>
          Live TV
        </p>

        <h1
          id="live-tv-title"
          className="mt-4 text-[clamp(28px,4.4vw,54px)] font-bold leading-[1.06] tracking-[-0.035em] text-[#F7F7F8]"
        >
          {title}
        </h1>
        <p className="mt-4 max-w-[600px] text-[13px] leading-[1.65] text-[#C6CBD4] md:text-[15px]">
          {subtitle}
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <a
            href="#all-channels"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-br from-[#E5093A] to-[#B90732] px-[17px] py-3 text-[13px] font-bold text-white shadow-[0_8px_25px_rgba(229,9,58,0.25)] transition-transform hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A] active:translate-y-0"
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
            Browse All Channels
          </a>
          <a
            href="#categories"
            className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-[#0D1520]/70 px-[17px] py-3 text-[13px] font-bold text-[#F7F7F8] backdrop-blur transition-colors hover:border-white/25 hover:bg-[#111A27]/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]"
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden />
            Explore Categories
          </a>
        </div>
      </div>
    </section>
  )
}
