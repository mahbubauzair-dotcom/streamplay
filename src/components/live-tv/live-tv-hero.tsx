import Image from "next/image"
import { LayoutGrid, Play } from "lucide-react"

/**
 * LiveTvHero — cinematic hero banner for /live-tv/.
 *
 * Server component: the H1 and subheading are rendered into the final HTML
 * (SEO requirement). Background is the owner-supplied cinematic broadcast
 * artwork (dot-matrix globe + TV wall + red/blue light trails), served as an
 * optimized static asset and layered under glass contrast overlays so the
 * approved copy stays readable. CTAs are real anchors to the page's own
 * sections (scroll, no fake routes). The image is decorative (empty alt).
 */
export function LiveTvHero({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <section
      aria-labelledby="live-tv-title"
      className="relative isolate overflow-hidden rounded-[22px] border border-white/10 bg-[#070B12] shadow-[0_22px_80px_rgba(0,0,0,0.34)]"
    >
      {/* owner-supplied cinematic background — globe, broadcast wall, light trails */}
      <Image
        src="/images/live-tv/hero-bg.jpg"
        alt=""
        aria-hidden
        fill
        priority
        sizes="100vw"
        quality={85}
        className="object-cover object-[72%_center]"
      />

      {/* faint broadcast scanline texture for depth */}
      <div
        aria-hidden
        className="absolute inset-0 opacity-20"
        style={{
          background:
            "repeating-linear-gradient(90deg, transparent 0 62px, rgba(255,255,255,0.05) 63px 64px)",
          maskImage: "linear-gradient(90deg, transparent, #000 45%)",
          WebkitMaskImage: "linear-gradient(90deg, transparent, #000 45%)",
        }}
      />

      {/* glass overlays for text contrast (stronger on the copy side) */}
      <div
        aria-hidden
        className="absolute inset-0 bg-gradient-to-r from-[#04070B]/95 via-[#070B12]/55 to-transparent"
      />
      <div
        aria-hidden
        className="absolute inset-0 bg-gradient-to-t from-[#04070B]/85 via-[#04070B]/15 to-transparent"
      />

      <div className="relative z-[1] max-w-[780px] px-6 py-9 md:px-10 md:py-12 lg:px-12">
        <p className="inline-flex items-center gap-2.5 rounded-lg border border-[#E5093A]/50 bg-[#04070B]/60 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.24em] text-[#FF5B78] shadow-[0_0_24px_rgba(229,9,58,0.16)] backdrop-blur-sm">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full rounded-full bg-[#E5093A] opacity-60 motion-safe:animate-ping" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#E5093A] shadow-[0_0_0_4px_rgba(229,9,58,0.16)]" />
          </span>
          Live TV
        </p>

        <h1
          id="live-tv-title"
          className="mt-4 text-[clamp(28px,4.4vw,54px)] font-bold leading-[1.06] tracking-[-0.035em] text-[#F7F7F8] drop-shadow-[0_2px_18px_rgba(4,7,11,0.8)]"
        >
          {title}
        </h1>
        <p className="mt-4 max-w-[600px] text-[13px] leading-[1.65] text-[#C6CBD4] drop-shadow-[0_1px_10px_rgba(4,7,11,0.9)] md:text-[15px]">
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
            className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-[#04070B]/60 px-[17px] py-3 text-[13px] font-bold text-[#F7F7F8] backdrop-blur transition-colors hover:border-white/25 hover:bg-[#111A27]/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5093A]"
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden />
            Explore Categories
          </a>
        </div>
      </div>
    </section>
  )
}
