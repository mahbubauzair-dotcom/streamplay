"use client"

/**
 * StreamPlay footer — approved 2026 redesign: responsive six-column layout
 * (Brand · Explore · Help & Support · Company · Legal · Get the App).
 * - Every link targets a real route or the shared truthful info dialogs.
 * - The Get the App column reuses the SHARED PWA install handler
 *   (@/lib/pwa-install) — the same one the header uses. No fake store badges.
 * - Legal pages are the supplied DRAFTS: clearly labeled, unpublished, with
 *   the exact list of missing owner details (see src/lib/legal-drafts.ts).
 * - No fabricated contacts, registrations, policies, socials or licenses.
 */
import { useEffect, useState } from "react"
import { ChevronRight, Github, Tv } from "lucide-react"
import { navigate, useHashRoute } from "@/lib/router"
import { InstallButton } from "@/components/tv/install-button"
import { openInfo } from "@/components/tv/info-dialogs"

export function Footer() {
  const route = useHashRoute()
  const [year, setYear] = useState(2026)

  useEffect(() => setYear(new Date().getFullYear()), [])

  // Live TV (footer) → homepage Live TV section, same behavior as the header
  const goLiveTv = () => {
    const scroll = () =>
      document.getElementById("sp-livetv")?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      })
    if (route.name === "home") {
      scroll()
      return
    }
    navigate("#/")
    let tries = 0
    const tick = () => {
      if (document.getElementById("sp-livetv")) {
        scroll()
        return
      }
      if (++tries < 60) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }

  return (
    <footer
      className="relative mt-auto overflow-hidden border-t border-white/15 bg-[#070b12] text-[#d4d8e1]"
      role="contentinfo"
    >
      {/* brand glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-[90%] -right-[10%] h-[180%] w-[70%] rotate-[-12deg]"
        style={{ background: "radial-gradient(ellipse, #e5091430, transparent 68%)" }}
      />

      <div className="relative mx-auto max-w-[1440px] px-5 pb-4 pt-9 md:px-[clamp(18px,4vw,56px)]">
        <div className="grid grid-cols-2 gap-x-4 gap-y-9 md:grid-cols-[1.3fr_repeat(3,minmax(100px,1fr))] lg:grid-cols-[1.4fr_repeat(4,minmax(0,0.8fr))_1.1fr]">
          {/* brand */}
          <section className="col-span-2 md:col-span-1 lg:col-span-1" aria-label="StreamPlay">
            <div className="flex items-center gap-2.5">
              <img
                src="/brand/icon-192.png"
                alt=""
                width={30}
                height={30}
                className="h-[30px] w-[30px] flex-none rounded-[8px]"
              />
              <span className="font-wordmark text-lg font-bold leading-none tracking-tight text-white">
                Stream
                <span className="bg-gradient-to-r from-[#FF4D6D] to-[#C20442] bg-clip-text text-transparent">
                  Play
                </span>
              </span>
            </div>
            <p className="mt-3 max-w-[260px] text-xs leading-relaxed text-[#929bab]">
              Premium entertainment in one place. Explore Live TV, movies and web
              series, subject to availability and applicable rights.
            </p>
            <p className="mt-3 max-w-[280px] text-[11px] leading-relaxed text-[#798394]">
              StreamPlay hosts no content — it links to publicly available streams.
              Channel data from the open-source community:
            </p>
            <ul className="mt-2 space-y-1.5 text-[11px]">
              <li>
                <a
                  href="https://github.com/iptv-org/iptv"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1.5 text-[#929bab] transition-colors hover:text-[#ff315f] focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Github className="h-3 w-3" /> iptv-org/iptv — global channel index
                </a>
              </li>
              <li>
                <a
                  href="https://github.com/Free-TV/IPTV"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1.5 text-[#929bab] transition-colors hover:text-[#ff315f] focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Tv className="h-3 w-3" /> Free-TV/IPTV — curated quality playlist
                </a>
              </li>
            </ul>
          </section>

          {/* explore */}
          <nav aria-label="Explore" className="flex flex-col items-start gap-1.5">
            <h2 className="mb-1 text-xs font-bold text-[#f5f6f8]">Explore</h2>
            <FooterLink onClick={() => navigate("#/")}>Home</FooterLink>
            <FooterLink onClick={() => navigate("#/browse")}>Browse</FooterLink>
            <FooterLink onClick={goLiveTv}>Live TV</FooterLink>
            <FooterLink onClick={() => navigate("#/movies")}>Movies</FooterLink>
            <FooterLink onClick={() => navigate("#/series")}>Web Series</FooterLink>
            <FooterLink onClick={() => navigate("#/favorites")}>My List</FooterLink>
            <FooterLink onClick={() => openInfo("devices")}>Devices</FooterLink>
          </nav>

          {/* help & support */}
          <nav aria-label="Help and Support" className="flex flex-col items-start gap-1.5">
            <h2 className="mb-1 text-xs font-bold text-[#f5f6f8]">Help &amp; Support</h2>
            <FooterLink onClick={() => openInfo("help")}>Help Center</FooterLink>
            <FooterLink onClick={() => openInfo("account")}>Account</FooterLink>
            <FooterLink onClick={() => openInfo("devices")}>Devices</FooterLink>
            <FooterLink onClick={() => openInfo("plans")}>Plans &amp; Pricing</FooterLink>
            <FooterLink onClick={() => openInfo("countries")}>Supported Countries</FooterLink>
            <FooterLink onClick={() => openInfo("contact")}>Contact Us</FooterLink>
          </nav>

          {/* company */}
          <nav aria-label="Company" className="flex flex-col items-start gap-1.5">
            <h2 className="mb-1 text-xs font-bold text-[#f5f6f8]">Company</h2>
            <FooterLink onClick={() => openInfo("about")}>About StreamPlay</FooterLink>
            <FooterLink onClick={() => openInfo("careers")}>Careers</FooterLink>
            <FooterLink onClick={() => openInfo("press")}>Press</FooterLink>
            <FooterLink onClick={() => openInfo("partners")}>Partners</FooterLink>
            <FooterLink onClick={() => openInfo("blog")}>Blog</FooterLink>
            <FooterLink onClick={() => openInfo("brand")}>Brand Assets</FooterLink>
          </nav>

          {/* legal — supplied drafts, kept unpublished */}
          <nav aria-label="Legal" className="flex flex-col items-start gap-1.5">
            <h2 className="mb-1 text-xs font-bold text-[#f5f6f8]">Legal</h2>
            <p className="mb-1 text-[9px] text-[#cba5b4]">Draft policy pages — pending owner details</p>
            <FooterLink onClick={() => openInfo("legal:terms")}>Terms of Service</FooterLink>
            <FooterLink onClick={() => openInfo("legal:privacy")}>Privacy Policy</FooterLink>
            <FooterLink onClick={() => openInfo("legal:cookies")}>Cookie Policy</FooterLink>
            <FooterLink onClick={() => openInfo("legal:content-policy")}>Content Policy</FooterLink>
            <FooterLink onClick={() => openInfo("legal:dmca")}>Copyright / DMCA</FooterLink>
            <FooterLink onClick={() => openInfo("legal:compliance")}>Compliance</FooterLink>
            <FooterLink onClick={() => openInfo("legal:refunds")}>Refund Policy</FooterLink>
          </nav>

          {/* get the app */}
          <section className="col-span-2 md:col-span-1 lg:col-span-1" aria-label="Get the app">
            <h2 className="text-xs font-bold text-[#f5f6f8]">Download Our App</h2>
            <p className="mt-3 max-w-[260px] text-xs leading-relaxed text-[#929bab]">
              Keep StreamPlay close — install it as an app for instant access and
              full-screen playback. No store required.
            </p>
            <div className="mt-3.5">
              <InstallButton variant="footer" />
            </div>
            <p className="mt-3 max-w-[260px] text-[11px] leading-relaxed text-[#798394]">
              Direct install works in Chrome, Edge and Samsung Internet. On
              iPhone / iPad: Share → “Add to Home Screen” in Safari.
            </p>
          </section>
        </div>

        <div className="mt-6 flex flex-col justify-between gap-1.5 border-t border-white/15 pt-3 text-[10px] text-[#798394] max-[700px]:flex-col max-[700px]:gap-1.5 md:flex-row">
          <span>© {year} StreamPlay. All rights reserved.</span>
          <span>Entertainment, made simple.</span>
        </div>

        <details className="mt-3 text-[10px] text-[#858b9a]">
          <summary className="cursor-pointer select-none hover:text-[#ff315f]">Artwork credits</summary>
          <p className="mt-2 max-w-full">
            Title artwork belongs to its respective owners:{" "}
            <a className="underline underline-offset-2 hover:text-[#ff567a]" href="https://www.iplt20.com/" target="_blank" rel="noopener noreferrer">IPL official gallery</a>,{" "}
            <a className="underline underline-offset-2 hover:text-[#ff567a]" href="https://d3.avdtickets.com/" target="_blank" rel="noopener noreferrer">Drishyam 3 official campaign</a>,{" "}
            <a className="underline underline-offset-2 hover:text-[#ff567a]" href="https://www.netflix.com/tudum/articles/bridgerton-season-4-cast-release-date-news" target="_blank" rel="noopener noreferrer">Netflix Tudum · Bridgerton Season 4</a>,{" "}
            <a className="underline underline-offset-2 hover:text-[#ff567a]" href="https://movies.disney.com/hoppers" target="_blank" rel="noopener noreferrer">Disney · Pixar · Hoppers</a>,{" "}
            <a className="underline underline-offset-2 hover:text-[#ff567a]" href="https://about.netflix.com/en/news/a-new-case-darker-secrets-garundi-answers-to-a-different-boss-in-season-2-of-kohrra" target="_blank" rel="noopener noreferrer">Netflix · Kohrra Season 2</a>,{" "}
            <a className="underline underline-offset-2 hover:text-[#ff567a]" href="https://www.sonypictures.co.uk/movies/project-hail-mary" target="_blank" rel="noopener noreferrer">Sony Pictures / Dolby · Project Hail Mary</a>.{" "}
            StreamPlay logo supplied by the project owner.
          </p>
        </details>
      </div>
    </footer>
  )
}

function FooterLink({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group inline-flex items-center gap-1 text-left text-[11px] leading-[1.6] text-[#9ca5b4] transition-colors hover:text-[#ff315f] focus-visible:outline-2 focus-visible:outline-ring"
    >
      {children}
      <ChevronRight
        aria-hidden
        className="h-3 w-3 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-60"
      />
    </button>
  )
}
