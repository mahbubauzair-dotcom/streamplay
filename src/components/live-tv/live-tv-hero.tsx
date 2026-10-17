import { LayoutGrid, Play } from "lucide-react"

/**
 * LiveTvHero — cinematic hero banner for /live-tv/.
 *
 * Server component: the H1 and subheading are rendered into the final HTML
 * (SEO requirement). The visual is 100% CSS/SVG-generated — a deterministic
 * dot-matrix particle globe with orbital light trails and floating broadcast
 * screens (NEWS / SPORTS / LIVE). No external imagery, no screenshots.
 * Palette is the approved StreamPlay set (#04070B base, controlled #E5093A
 * crimson, blue broadcast wash). CTAs are real anchors to the page's own
 * sections (scroll, no fake routes). Motion is gated behind motion-safe.
 */

type GlobeDot = { x: number; y: number; r: number; o: number; c: string }

/** Deterministic PRNG so SSR output is stable (no hydration/cache drift). */
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Dot-matrix sphere: lat/long rings projected orthographically. */
function buildGlobeDots(): GlobeDot[] {
  const rand = mulberry32(20260417)
  const dots: GlobeDot[] = []
  const R = 100
  const tilt = (-16 * Math.PI) / 180
  const spin = (28 * Math.PI) / 180
  for (let lat = -84; lat <= 84; lat += 6) {
    const phi = (lat * Math.PI) / 180
    const ringDots = Math.max(6, Math.round(44 * Math.cos(phi)))
    for (let i = 0; i < ringDots; i++) {
      const theta = (i / ringDots) * Math.PI * 2 + (rand() - 0.5) * 0.14
      const x = Math.cos(phi) * Math.sin(theta)
      const y = Math.sin(phi)
      const z = Math.cos(phi) * Math.cos(theta)
      const xs = x * Math.cos(spin) - z * Math.sin(spin)
      const zs = x * Math.sin(spin) + z * Math.cos(spin)
      const y2 = y * Math.cos(tilt) - zs * Math.sin(tilt)
      const z2 = y * Math.sin(tilt) + zs * Math.cos(tilt)
      if (z2 < -0.2) continue
      const depth = Math.max(0, z2)
      const roll = rand()
      const c =
        roll > 0.9 ? "#FF3D5E" : roll > 0.78 ? "#CFE7FF" : roll > 0.5 ? "#5FA8FF" : "#3B7BD8"
      dots.push({
        x: 120 + R * xs,
        y: 120 - R * y2,
        r: 0.9 + depth * 1.5,
        o: 0.14 + Math.pow(depth, 1.4) * 0.86,
        c,
      })
    }
  }
  return dots
}

const GLOBE_DOTS = buildGlobeDots()

/** Tiny broadcast screen used as decorative glass card. */
function BroadcastScreen({
  label,
  accent,
  className,
  style,
}: {
  label: string
  accent: "red" | "blue"
  className?: string
  style?: React.CSSProperties
}) {
  const red = accent === "red"
  return (
    <div
      className={`rounded-xl border bg-[#0D1520]/85 p-2 shadow-[0_24px_60px_rgba(0,0,0,0.5)] backdrop-blur-sm ${
        red
          ? "border-[#E5093A]/40 shadow-[0_24px_60px_rgba(0,0,0,0.5),0_0_34px_rgba(229,9,58,0.30)]"
          : "border-white/14 shadow-[0_24px_60px_rgba(0,0,0,0.5),0_0_30px_rgba(45,136,255,0.16)]"
      } ${className ?? ""}`}
      style={style}
    >
      <div className="flex items-center gap-1.5 px-0.5 pb-1.5">
        <span className={`h-1.5 w-1.5 rounded-full ${red ? "bg-[#E5093A]" : "bg-[#2D88FF]"}`} />
        <span className="h-1.5 w-1.5 rounded-full bg-[#FFB020]/70" />
        <span className="h-1.5 w-1.5 rounded-full bg-white/25" />
        {/* signal bars */}
        <span className="ml-auto flex items-end gap-[2px]">
          <span className="h-[3px] w-[3px] rounded-sm bg-white/35" />
          <span className="h-[5px] w-[3px] rounded-sm bg-white/50" />
          <span className="h-[7px] w-[3px] rounded-sm bg-white/70" />
        </span>
      </div>
      {red ? (
        <div className="mt-0.5 rounded-md bg-gradient-to-br from-[#E5093A] to-[#B90732] px-2 py-2.5">
          <p className="text-center text-[15px] font-black leading-none tracking-[0.3em] text-white">
            {label}
          </p>
        </div>
      ) : (
        <div className="mt-0.5 rounded-md bg-gradient-to-br from-[#162131] to-[#0D1520] px-2 py-2.5">
          <p
            className={`text-center text-[14px] font-extrabold leading-none tracking-[0.26em] ${
              accent === "blue" ? "text-[#9EC9FF]" : "text-[#EAF2FF]"
            }`}
          >
            {label}
          </p>
          <div className="mx-auto mt-1.5 h-[3px] w-3/4 rounded-full bg-white/10" />
          <div className="mx-auto mt-1 h-[3px] w-1/2 rounded-full bg-white/10" />
        </div>
      )}
    </div>
  )
}

export function LiveTvHero({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <section
      aria-labelledby="live-tv-title"
      className="relative isolate overflow-hidden rounded-[22px] border border-white/10 bg-[#070B12] shadow-[0_22px_80px_rgba(0,0,0,0.34)]"
    >
      <style>{`@keyframes spLtvFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-9px)}}`}</style>

      {/* branded gradient wash — navy/black base + controlled crimson accent */}
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 78% 42%, rgba(229,9,58,0.30), transparent 30%), radial-gradient(circle at 58% 20%, rgba(37,113,220,0.28), transparent 32%), linear-gradient(105deg, #0D1520 5%, #070B12 48%, #111A27 100%)",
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

      {/* ——— right visual cluster: particle globe + orbit trails + floating screens ——— */}
      <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 hidden w-[54%] md:block lg:w-[50%]">
        {/* halo + globe */}
        <div className="absolute right-[7%] top-1/2 h-[440px] w-[440px] -translate-y-1/2">
          <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(45,136,255,0.20),transparent_62%)] blur-md" />
          <svg
            viewBox="0 0 240 240"
            className="absolute inset-0 h-full w-full opacity-95 [filter:drop-shadow(0_0_18px_rgba(59,123,216,0.35))]"
          >
            <defs>
              <linearGradient id="spLtvRingRed" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#E5093A" stopOpacity="0" />
                <stop offset="0.5" stopColor="#E5093A" stopOpacity="0.9" />
                <stop offset="1" stopColor="#E5093A" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="spLtvRingBlue" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#2D88FF" stopOpacity="0" />
                <stop offset="0.5" stopColor="#2D88FF" stopOpacity="0.55" />
                <stop offset="1" stopColor="#2D88FF" stopOpacity="0" />
              </linearGradient>
            </defs>
            <ellipse
              cx="120"
              cy="120"
              rx="116"
              ry="34"
              fill="none"
              stroke="url(#spLtvRingRed)"
              strokeWidth="1.4"
              opacity="0.85"
              transform="rotate(-16 120 120)"
            />
            <ellipse
              cx="120"
              cy="120"
              rx="112"
              ry="54"
              fill="none"
              stroke="url(#spLtvRingBlue)"
              strokeWidth="1"
              opacity="0.35"
              transform="rotate(12 120 120)"
            />
            {GLOBE_DOTS.map((d, i) => (
              <circle key={i} cx={d.x.toFixed(2)} cy={d.y.toFixed(2)} r={d.r.toFixed(2)} fill={d.c} opacity={d.o.toFixed(2)} />
            ))}
          </svg>
        </div>

        {/* sweeping light trails */}
        <div className="absolute right-[-4%] top-[60%] h-[3px] w-[50%] rotate-[-14deg] bg-[linear-gradient(90deg,transparent,#E5093A_45%,#FF7A94_70%,transparent)] opacity-90 blur-[1px]" />
        <div className="absolute right-[-2%] top-[57%] h-[22px] w-[52%] rotate-[-14deg] rounded-full bg-[#E5093A]/20 blur-2xl" />
        <div className="absolute right-[8%] top-[24%] h-[2px] w-[42%] rotate-[10deg] bg-[linear-gradient(90deg,transparent,#2D88FF_50%,transparent)] opacity-70" />

        {/* depth screens (blank, behind) */}
        <div className="absolute right-[34%] top-[4%] h-[74px] w-[118px] rotate-[8deg] rounded-lg border border-white/8 bg-[#0D1520]/70" />
        <div className="absolute bottom-[2%] right-[2%] h-[62px] w-[102px] rotate-[-10deg] rounded-lg border border-white/8 bg-[#0D1520]/60" />

        {/* floating broadcast screens */}
        <div className="absolute right-[18%] top-[8%] motion-safe:animate-[spLtvFloat_8s_ease-in-out_infinite]">
          <BroadcastScreen label="NEWS" accent="blue" className="w-[148px] rotate-[-7deg]" />
        </div>
        <div
          className="absolute right-[1%] top-[46%] motion-safe:animate-[spLtvFloat_9s_ease-in-out_infinite]"
          style={{ animationDelay: "1.4s" }}
        >
          <BroadcastScreen label="SPORTS" accent="blue" className="w-[132px] rotate-[6deg]" />
        </div>
        <div
          className="absolute bottom-[7%] right-[30%] motion-safe:animate-[spLtvFloat_7s_ease-in-out_infinite]"
          style={{ animationDelay: "2.8s" }}
        >
          <BroadcastScreen label="LIVE" accent="red" className="w-[124px] rotate-[-4deg]" />
        </div>
      </div>

      {/* soft mobile glow (cluster hidden on small screens) */}
      <div
        aria-hidden
        className="absolute -right-14 top-1/3 h-52 w-52 rounded-full bg-[#E5093A]/12 blur-3xl md:hidden"
      />

      {/* glass overlays for text contrast */}
      <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-[#070B12] via-[#070B12]/55 to-transparent" />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#04070B]/90 via-[#04070B]/30 to-transparent" />

      <div className="relative z-[1] max-w-[780px] px-6 py-9 md:px-10 md:py-12 lg:px-12">
        <p className="inline-flex items-center gap-2.5 rounded-lg border border-[#E5093A]/50 bg-[#E5093A]/10 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[0.24em] text-[#FF5B78] shadow-[0_0_24px_rgba(229,9,58,0.16)]">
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
