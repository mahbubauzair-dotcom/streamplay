import { WebseriesSpotlight } from "@/components/webseries/webseries-spotlight"
import type { SpotlightSlide } from "@/lib/series-list"

/**
 * WebseriesHero — editorial "series cinema" hero for /webseries/.
 *
 * Server component: the H1 and subtitle are rendered into the final HTML
 * (SEO requirement; metadata comes from the registry landing). The four
 * spotlight images are the owner-supplied artwork extracted to local public
 * assets — buttons/offers visible inside the images are part of the artwork
 * only and are never rendered as interactive controls. Real controls (CTAs,
 * slider, filters) live outside the images and remain separate, working HTML.
 */
export function WebseriesHero({
  title,
  subtitle,
  slides,
}: {
  title: string
  subtitle: string
  slides: SpotlightSlide[]
}) {
  // registry H1 "Big stories. One more episode." renders as two lines — the
  // second line muted, matching the approved design
  const splitAt = title.indexOf(". ")
  const line1 = splitAt >= 0 ? title.slice(0, splitAt + 1) : title
  const line2 = splitAt >= 0 ? title.slice(splitAt + 2) : null

  return (
    <section
      aria-labelledby="series-heading"
      className="grid gap-5 rounded-[16px] border border-[#2A3443] p-4 shadow-[0_24px_80px_rgba(0,0,0,0.32)] md:rounded-[24px] md:p-[22px] lg:grid-cols-[minmax(230px,0.85fr)_minmax(0,1.4fr)] lg:items-center lg:gap-7 lg:p-[30px]"
      style={{
        background:
          "radial-gradient(ellipse at 0 0, #36132355, transparent 58%), linear-gradient(130deg,#101925,#070B12)",
      }}
    >
      <div className="min-w-0 max-w-[650px] lg:self-center">
        <p className="m-0 text-[10px] font-bold tracking-[2px] text-[#FF6B89]">STREAMPLAY / WEB SERIES</p>
        <h1
          id="series-heading"
          className="my-5 text-[clamp(30px,5.5vw,49px)] font-bold leading-[1.09] tracking-[-1.8px] text-[#F7F7F8] lg:text-[clamp(30px,3vw,49px)]"
        >
          {line1}
          {line2 ? <span className="block text-[#C0C6D1]">{line2}</span> : null}
        </h1>
        <p className="m-0 max-w-[400px] text-[13px] leading-[1.8] text-[#9EABBC]">{subtitle}</p>

        <div className="mt-6 flex flex-wrap gap-2.5">
          <a
            href="#catalogue"
            className="inline-flex items-center gap-2 rounded-[10px] border border-[#E5093A] bg-[#E5093A] px-[18px] py-[10px] text-[12px] font-bold text-white shadow-[0_8px_25px_rgba(229,9,58,0.16)] transition-transform hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFBD75] active:translate-y-0"
          >
            Explore Web Series ↗
          </a>
          <a
            href="#languages"
            className="inline-flex items-center gap-2 rounded-[10px] border border-[#233041] bg-[#101A28] px-[18px] py-[10px] text-[12px] font-bold text-[#E7EDF5] transition-colors hover:border-[#3C4D64] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFBD75]"
          >
            Browse Languages
          </a>
        </div>

        <div className="mt-7 hidden items-center gap-2.5 text-[8px] font-semibold tracking-[2px] text-[#758296] lg:flex">
          <span aria-hidden className="h-px w-[30px] bg-[#C8294B]" />
          YOUR NEXT STORY STARTS HERE
        </div>
      </div>

      <WebseriesSpotlight slides={slides} />
    </section>
  )
}
