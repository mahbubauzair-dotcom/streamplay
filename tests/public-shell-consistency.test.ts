/**
 * Public chrome consistency suite — the catalog pages must feel like the same
 * site as the app (owner report: "no back arrow on top" + "header menu is
 * different from other pages" on /webseries/<slug>).
 *
 * Pins at source level:
 *  1. Public header nav mirrors the in-app navbar — same labels, same order
 *     (Home · Watch · Live TV · Movies · Webseries · My List), real anchors.
 *  2. PublicShell uses the app wordmark treatment (icon-192 + gradient
 *     "Play" + font-wordmark) and mounts the shared PublicNav.
 *  3. Every public DETAIL page (webseries / movies / live-tv channel /
 *     live-tv category) renders the same "← Back" affordance the in-app
 *     detail views have, pointing at its section root.
 *  4. PageIntro supports backHref (used by the category page).
 *
 * Run: bun test tests/public-shell-consistency.test.ts
 */
import { describe, test, expect } from "bun:test"
import fs from "node:fs"
import path from "node:path"

const ROOT = path.join(import.meta.dir, "..")
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8")

/** Labels in the in-app navbar (components/tv/navbar.tsx), in order. */
const APP_NAV_LABELS = ["Home", "Watch", "Live TV", "Movies", "Webseries", "Drama", "My List", "Devices"]

describe("public header nav mirrors the app navbar", () => {
  const nav = read("src/components/public/public-nav.tsx")

  test("PUBLIC_NAV labels + order match the in-app navbar", () => {
    const labels = [...nav.matchAll(/label:\s*"([^"]+)"/g)].map((m) => m[1])
    expect(labels).toEqual(APP_NAV_LABELS)
  })

  test("nav hrefs point at real public routes (My List into the app)", () => {
    expect(nav).toContain('{ href: "/", label: "Home"')
    expect(nav).toContain('{ href: "/browse/", label: "Watch"')
    expect(nav).toContain('{ href: "/live-tv/", label: "Live TV"')
    expect(nav).toContain('{ href: "/movies/", label: "Movies"')
    expect(nav).toContain('{ href: "/webseries/", label: "Webseries"')
    expect(nav).toContain('{ href: "/drama/", label: "Drama"')
    expect(nav).toContain('{ href: "/#/favorites", label: "My List"')
    expect(nav).toContain('{ href: "/#/devices", label: "Devices"')
  })

  test("every nav entry is a crawlable anchor with active-state support", () => {
    // Links render through next/link <Link> (SSR'd anchors), with
    // aria-current + the app's red underline treatment. The only <button>
    // is the mobile hamburger toggle — never a nav entry.
    expect(nav).toContain("aria-current={active ? \"page\" : undefined}")
    expect(nav).toContain("bg-[#ff315f]")
    expect(nav).toContain("<Link")
    expect((nav.match(/<button/g) ?? []).length).toBe(1) // hamburger only
  })

  test("mobile hamburger below 900px, desktop nav at/above it (same as app)", () => {
    expect(nav).toContain("min-[900px]:flex")
    expect(nav).toContain("min-[900px]:hidden")
    expect(nav).toContain('aria-controls="sp-public-nav"')
  })
})

describe("PublicShell header uses the app wordmark treatment", () => {
  const shell = read("src/components/public/public-shell.tsx")

  test("header mounts the shared PublicNav client component", () => {
    expect(shell).toContain('from "@/components/public/public-nav"')
    expect(shell).toContain("<PublicNav />")
  })

  test("wordmark matches the app navbar (icon-192, Poppins, gradient Play)", () => {
    expect(shell).toContain('src="/brand/icon-192.png"')
    expect(shell).toContain("font-wordmark")
    expect(shell).toContain("from-[#FF4D6D] to-[#C20442] bg-clip-text")
  })

  test("header surface matches the app navbar (blur + border + height)", () => {
    expect(shell).toContain("bg-[oklch(0.15_0.02_262/0.92)]")
    expect(shell).toContain("backdrop-blur-xl")
    expect(shell).toContain("h-16")
  })

  test("footer navigation follows the same menu contract", () => {
    for (const label of APP_NAV_LABELS) {
      expect(shell).toContain(`label: "${label}"`)
    }
  })
})

describe("public detail pages have the back arrow", () => {
  const cases: { file: string; backTo: string }[] = [
    { file: "src/app/webseries/[slug]/page.tsx", backTo: 'href="/webseries/"' },
    { file: "src/app/movies/[slug]/page.tsx", backTo: 'href="/movies/"' },
    { file: "src/app/live-tv/[slug]/page.tsx", backTo: 'href="/live-tv/"' },
    { file: "src/app/drama/[slug]/page.tsx", backTo: 'href="/drama/"' },
  ]

  for (const { file, backTo } of cases) {
    test(`${file} renders BackLink to its section root`, () => {
      const src = read(file)
      expect(src).toContain("BackLink")
      expect(src).toContain(`<BackLink ${backTo} />`)
      // back arrow sits ABOVE the visual breadcrumb, first in the content
      expect(src.indexOf("<BackLink")).toBeGreaterThan(-1)
      expect(src.indexOf("<BackLink")).toBeLessThan(src.indexOf("Breadcrumb"))
    })
  }

  test("live-tv category page gets its back link via PageIntro backHref", () => {
    const src = read("src/app/live-tv/category/[slug]/page.tsx")
    expect(src).toContain('backHref="/live-tv/"')
  })

  test("BackLink is a plain link with the ArrowLeft affordance", () => {
    const shell = read("src/components/public/public-shell.tsx")
    expect(shell).toContain("ArrowLeft")
    expect(shell).toMatch(/export function BackLink\(\{ href, label = "Back" \}/)
  })
})
