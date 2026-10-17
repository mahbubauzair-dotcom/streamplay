// Spotlight hero slides for the approved StreamPlay homepage design.
//
// Every destination below was verified against the production catalogue on
// 2026-10-12 (data/zeo/zeo.db + data/channels.json):
//   - Project Hail Mary  -> movies id 1058750 (EN, 2026, mkv)  → playable detail page
//   - Drishyam 3         -> movies id 1062438 (IN, 2026)       → playable detail page
//   - Bridgerton         -> series id 2337 (season 4 present: 8 episodes) → show page
//   - Kohrra             -> series id 6343 (season 2 present: 6 episodes) → show page
//   - Hoppers            -> movies id 1058382 (EN HDRip, 2026) → playable detail page
//   - IPL / T20 Cricket  -> editorial spotlight; sports category has 404 live channels
//   - CNN                -> live channel id CNN.us; source 1 probe-verified working
//                           with browser-playable H.264 2026-10-12 (scripts/probe_channels.py)
//                           -> honest "Watch live" CTA to the real watch route
//
// CTAs never imply a title is playable or a match is live unless a verified
// source exists (Drishyam 3, Hoppers and Project Hail Mary were playback-tested
// in a real browser; the series slides open their real show pages).

export interface HeroSlide {
  id: string
  title: string
  subtitle?: string
  /** small kicker shown in the badge chip, e.g. "SERIES SPOTLIGHT" */
  tag: string
  genre: string
  language: string
  description: string
  /** /hero/<id>.jpg — optimized local asset (see scripts/optimize_hero_assets.py) */
  hero: string
  /** 4:5 thumbnail for the carousel strip */
  thumb: string
  /** portrait artwork: hero image occupies 57% width, softened */
  portrait?: boolean
  /** optional per-slide object-position overrides. Values MUST be literal Tailwind
   *  classes (v4 scanner generates them from this file), e.g. "object-[62%_35%]".
   *  When omitted, the shared defaults in components/home/hero.tsx apply. */
  heroPos?: { desktop: string; mobile: string }
  short: string
  cta: {
    label: string
    href: string
    /** watch = verified playable source; explore = catalogue/discovery route */
    kind: "watch" | "explore"
  }
  credit: { label: string; href: string }
}

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: "cricket",
    title: "IPL / T20 Cricket",
    tag: "Sports Spotlight",
    genre: "Live sports · Cricket",
    language: "Cricket",
    description:
      "Big rivalries. Every boundary. Explore the cricket match centre and follow the official schedule.",
    hero: "/hero/cricket.jpg",
    thumb: "/hero/cricket-t.jpg",
    portrait: false,
    short: "IPL / T20",
    cta: { label: "Explore sports", href: "#/browse?category=sports", kind: "explore" },
    credit: { label: "IPL official gallery", href: "https://www.iplt20.com/" },
  },
  {
    id: "drishyam",
    title: "Drishyam 3",
    tag: "Thriller Spotlight",
    genre: "Mystery · Thriller",
    language: "Malayalam",
    description:
      "Georgekutty's story continues. Step back into a world of buried secrets, impossible choices and suspense.",
    hero: "/hero/drishyam.jpg",
    thumb: "/hero/drishyam-t.jpg",
    portrait: true,
    short: "Drishyam 3",
    // Verified playable: movies id 1062438 (H.264, playback-tested 2026-10-12).
    cta: { label: "Watch now", href: "#/movie/1062438", kind: "watch" },
    credit: { label: "Drishyam 3 official campaign", href: "https://d3.avdtickets.com/" },
  },
  {
    id: "bridgerton",
    title: "Bridgerton",
    subtitle: "Season 4",
    tag: "Series Spotlight",
    genre: "Romance · Period drama",
    language: "English",
    description:
      "A masquerade. A mysterious encounter. Benedict and Sophie's romance takes centre stage in a new social season.",
    hero: "/hero/bridgerton.jpg",
    thumb: "/hero/bridgerton-t.jpg",
    portrait: false,
    short: "Bridgerton",
    // Season 4 episodes are present in the production catalogue (series 2337).
    cta: { label: "Explore series", href: "#/show/2337", kind: "explore" },
    credit: {
      label: "Netflix Tudum · Bridgerton Season 4",
      href: "https://www.netflix.com/tudum/articles/bridgerton-season-4-cast-release-date-news",
    },
  },
  {
    id: "hoppers",
    title: "Hoppers",
    tag: "Family Spotlight",
    genre: "Animation · Family adventure",
    language: "English",
    description:
      "Mabel hops into the animal kingdom as a robotic beaver. A small hero discovers a wonderfully wild world.",
    hero: "/hero/hoppers.jpg",
    thumb: "/hero/hoppers-t.jpg",
    portrait: false,
    short: "Hoppers",
    // Verified playable: movies id 1058382 (EN HDRip 1080p, playback-tested 2026-10-12).
    cta: { label: "Watch now", href: "#/movie/1058382", kind: "watch" },
    credit: { label: "Disney · Pixar · Hoppers", href: "https://movies.disney.com/hoppers" },
  },
  {
    id: "kohrra",
    title: "Kohrra",
    subtitle: "Season 2",
    tag: "Crime Spotlight",
    genre: "Crime · Mystery drama",
    language: "Punjabi",
    description:
      "A new case and a new partnership. Garundi and Dhanwant Kaur investigate the secrets hidden beneath Punjab's silence.",
    hero: "/hero/kohrra.jpg",
    thumb: "/hero/kohrra-t.jpg",
    portrait: true,
    short: "Kohrra",
    // Season 2 episodes are present in the production catalogue (series 6343).
    cta: { label: "Explore series", href: "#/show/6343", kind: "explore" },
    credit: {
      label: "Netflix · Kohrra Season 2",
      href: "https://about.netflix.com/en/news/a-new-case-darker-secrets-garundi-answers-to-a-different-boss-in-season-2-of-kohrra",
    },
  },
  {
    id: "hailmary",
    title: "Project Hail Mary",
    tag: "Sci-Fi Spotlight",
    genre: "Science fiction · Space adventure",
    language: "English",
    description:
      "One astronaut. An impossible mission. Ryland Grace must unravel a cosmic mystery to give Earth a fighting chance.",
    hero: "/hero/hailmary.jpg",
    thumb: "/hero/hailmary-t.jpg",
    portrait: false,
    short: "Project Hail Mary",
    // Verified playable source: movies id 1058750 (EN, 2026).
    cta: { label: "Watch now", href: "#/movie/1058750", kind: "watch" },
    credit: {
      label: "Sony Pictures / Dolby · Project Hail Mary",
      href: "https://www.sonypictures.co.uk/movies/project-hail-mary",
    },
  },
  {
    id: "livetv",
    title: "CNN",
    subtitle: "Live · 24/7",
    tag: "Live Channel",
    genre: "Live · News · Breaking",
    language: "English",
    description:
      "Breaking news and live coverage from around the world, streaming 24/7 from the open channel directory.",
    // Owner-supplied cinematic live-news art (scripts/optimize_hero7_asset.py):
    // press-conference scene kept right-of-frame over the navy left gradient;
    // positions tuned so the interviewee stays framed at every breakpoint.
    hero: "/hero/live-news.jpg",
    thumb: "/hero/live-news-t.jpg",
    portrait: false,
    heroPos: { desktop: "object-[62%_35%]", mobile: "object-[66%_20%]" },
    short: "CNN",
    // Probe-verified live channel: source 1 returns a valid HLS master with
    // browser-playable H.264 (avc1). Bloomberg 2160p is HEVC (no Chrome playback)
    // so CNN was chosen for this CTA instead.
    cta: { label: "Watch live", href: "#/watch/CNN.us", kind: "watch" },
    credit: { label: "CNN — official public live stream", href: "https://www.cnn.com/tv" },
  },
]
