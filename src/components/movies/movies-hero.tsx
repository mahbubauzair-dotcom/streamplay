import { MoviesHeroGallery } from "@/components/movies/movies-hero-gallery"

/**
 * MoviesHero — cinematic hero for /movies/.
 *
 * Server component: the H1 and subheading are rendered into the final HTML
 * (SEO requirement; metadata comes from the registry landing). The two
 * promotional images above the content are the owner-supplied artwork —
 * buttons/labels visible inside the images are part of the artwork only and
 * are never rendered as interactive controls. Real controls live in
 * .hero-content below the gallery and remain separate, working HTML.
 */
export function MoviesHero({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <section
      aria-labelledby="movies-heading"
      className="overflow-hidden rounded-[20px] border border-[#293549] bg-[#090E16] shadow-[0_22px_80px_rgba(0,0,0,0.34)]"
    >
      <MoviesHeroGallery />

      <div
        className="grid grid-cols-1 gap-x-5 border-t border-[#233041] px-5 py-5 md:grid-cols-[minmax(0,1fr)_auto] md:px-7"
        style={{ background: "linear-gradient(110deg,#101925,#090E16)" }}
      >
        <div>
          <p className="mb-2.5 mt-0 text-[10px] font-bold tracking-[2px] text-[#FF6B89]">
            THE STREAMPLAY COLLECTION
          </p>
          <h1
            id="movies-heading"
            className="mb-2.5 max-w-[650px] text-[clamp(23px,2.4vw,35px)] font-bold leading-[1.12] tracking-[-1px] text-[#F7F7F8]"
          >
            {title}
          </h1>
          <p className="m-0 max-w-[560px] text-[14px] leading-[1.55] text-[#B9C6D7]">{subtitle}</p>
        </div>

        <div className="col-span-full mt-4 flex flex-wrap gap-2.5">
          <a
            href="#catalogue"
            className="inline-flex items-center gap-2 rounded-[10px] border border-[#E5093A] bg-[#E5093A] px-[18px] py-[10px] text-[13px] font-bold text-white shadow-[0_8px_25px_rgba(229,9,58,0.16)] transition-transform hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFBD75] active:translate-y-0"
          >
            Explore Movies ↗
          </a>
          <a
            href="#categories"
            className="inline-flex items-center gap-2 rounded-[10px] border border-[#233041] bg-[#101A28] px-[18px] py-[10px] text-[13px] font-bold text-[#E7EDF5] transition-colors hover:border-[#3C4D64] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFBD75]"
          >
            Browse Categories
          </a>
        </div>

        <p className="col-span-full mt-3.5 text-[10px] text-[#94A2B5]">
          Promotional artwork. Buttons and movie information inside the images are part of the
          artwork.
        </p>
      </div>
    </section>
  )
}
