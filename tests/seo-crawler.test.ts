/**
 * SEO crawler unit tests — parsing, duplicate detection, robots parsing,
 * SSRF guards, safe-fetch redirect/timeout behavior, and Hobby-safe budgets.
 * Pure unit tests + a local Bun.serve HTTP fixture; no external network.
 */
import { describe, test, expect, afterAll } from "bun:test"
import {
  parseHtml,
  findDuplicates,
  MAX_PAGES,
  FETCH_TIMEOUT_MS,
  CONCURRENCY,
  BUDGET_MS,
} from "../src/lib/seo/crawler"
import { parseRobotsTxt, NO_ROBOTS } from "../src/lib/seo/robots"
import { checkSameOriginUrl, safeFetch, isPrivateHost } from "../src/lib/seo/ssrf"

// ---------- fixtures ----------

const SAMPLE_HTML = `<!doctype html><html lang="en"><head>
<title>A &amp; B — StreamPlay</title>
<meta name="description" content="Free live TV for everyone">
<meta name="robots" content="NOINDEX, follow">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta property="og:title" content="StreamPlay">
<meta property="og:image" content="/brand/og.jpg">
<link rel="canonical" href="/preferred">
<link rel="icon" href="/brand/favicon.ico">
</head><body>
<h1>One</h1><h1>Two</h1>
<a href="/relative">rel</a>
<a href="#/home">hash route</a>
<a href="mailto:hi@example.com">mail</a>
<a href="https://example.com/out">external</a>
</body></html>`

// ---------- local HTTP fixture for safeFetch ----------

const server = Bun.serve({
  port: 0,
  fetch(req) {
    const url = new URL(req.url)
    if (url.pathname === "/") {
      return new Response("hello", { headers: { "content-type": "text/plain" } })
    }
    if (url.pathname === "/redirect-self") {
      return new Response(null, { status: 302, headers: { location: "/end" } })
    }
    if (url.pathname === "/end") {
      return new Response("the end", { headers: { "content-type": "text/plain" } })
    }
    if (url.pathname === "/redirect-evil") {
      return new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      })
    }
    if (url.pathname === "/slow") {
      return new Promise<Response>((resolve) =>
        setTimeout(() => resolve(new Response("late")), 400)
      )
    }
    return new Response("nf", { status: 404 })
  },
})
const LOCAL_ORIGIN = `http://localhost:${server.port}`
afterAll(() => server.stop(true))

// ---------- parseHtml ----------

describe("crawler parsing", () => {
  test("extracts title (entity-decoded), description, absolute canonical, h1 count, robots/lang/viewport/og/favicon", () => {
    const p = parseHtml(SAMPLE_HTML, "http://localhost:3000/")
    expect(p.title).toBe("A & B — StreamPlay")
    expect(p.description).toBe("Free live TV for everyone")
    expect(p.canonical).toBe("http://localhost:3000/preferred")
    expect(p.h1Count).toBe(2)
    expect(p.metaRobots).toBe("noindex, follow")
    expect(p.lang).toBe("en")
    expect(p.viewport).toBe(true)
    expect(p.ogTags).toBe(2)
    expect(p.favicon).toBe(true)
  })

  test("classifies links: same-origin absolute, hash, external; skips mailto/tel", () => {
    const p = parseHtml(SAMPLE_HTML, "http://localhost:3000/")
    expect(p.links.length).toBe(3) // mailto skipped
    expect(p.links[0]).toEqual({
      href: "http://localhost:3000/relative",
      isSameOrigin: true,
      isHash: false,
    })
    expect(p.links[1].isHash).toBe(true)
    expect(p.links[1].isSameOrigin).toBe(true)
    expect(p.links[2]).toEqual({
      href: "https://example.com/out",
      isSameOrigin: false,
      isHash: false,
    })
  })

  test("findDuplicates flags repeated titles/descriptions (case-insensitive), ignores singletons and empties", () => {
    const { duplicateTitles, duplicateDescriptions } = findDuplicates([
      { url: "/a", title: "Same Title", description: "Same desc" },
      { url: "/b", title: "same title", description: "same desc" },
      { url: "/c", title: "Unique", description: "" },
    ])
    expect(duplicateTitles.get("same title")).toEqual(["/a", "/b"])
    expect(duplicateDescriptions.get("same desc")).toEqual(["/a", "/b"])
    expect(duplicateTitles.size).toBe(1)
    expect(duplicateDescriptions.size).toBe(1)
  })
})

// ---------- robots.txt ----------

describe("robots parsing", () => {
  test("collects Sitemap directives and reports found", () => {
    const r = parseRobotsTxt(
      "User-agent: *\nAllow: /\nSitemap: https://stream.playbeatdigital.store/sitemap.xml"
    )
    expect(r.found).toBe(true)
    expect(r.sitemaps).toEqual(["https://stream.playbeatdigital.store/sitemap.xml"])
    expect(r.blocksEverything).toBe(false)
  })

  test("longest-match wins between Allow and Disallow (Google behavior)", () => {
    const r = parseRobotsTxt("User-agent: *\nDisallow: /\nAllow: /public")
    expect(r.isAllowed("/public/file", "bot")).toBe(true) // len 7 beats len 1
    expect(r.isAllowed("/private/x", "bot")).toBe(false)
    expect(r.isAllowed("/other", "bot")).toBe(false)
  })

  test("specific-agent group takes precedence over *; empty Disallow = full allow; NO_ROBOTS allows all", () => {
    const r = parseRobotsTxt(
      "User-agent: *\nDisallow: /private\n\nUser-agent: StreamPlaySEOBot\nAllow: /"
    )
    expect(r.isAllowed("/private/x", "StreamPlaySEOBot/1.0 (self-audit)")).toBe(true)
    expect(r.isAllowed("/private/x", "Googlebot")).toBe(false)
    const empty = parseRobotsTxt("User-agent: *\nDisallow:")
    expect(empty.isAllowed("/anything", "bot")).toBe(true)
    expect(NO_ROBOTS.found).toBe(false)
    expect(NO_ROBOTS.isAllowed("/anything", "bot")).toBe(true)
    expect(NO_ROBOTS.blocksEverything).toBe(false)
  })

  test("blocksEverything only for a specific-agent group that disallows everything", () => {
    expect(parseRobotsTxt("User-agent: Googlebot\nDisallow: /").blocksEverything).toBe(true)
    expect(parseRobotsTxt("User-agent: *\nDisallow: /").blocksEverything).toBe(false)
  })
})

// ---------- SSRF guards ----------

describe("SSRF guards", () => {
  const ORIGIN = "https://stream.playbeatdigital.store"

  test("same-origin allowed (incl. dev localhost self-scan); cross-origin and port changes rejected", () => {
    expect(checkSameOriginUrl(`${ORIGIN}/x`, ORIGIN)).toEqual({ ok: true })
    expect(checkSameOriginUrl("http://localhost:3000/x", "http://localhost:3000").ok).toBe(true)
    const cross = checkSameOriginUrl("https://evil.example.com/x", ORIGIN)
    expect(cross.ok).toBe(false)
    if (!cross.ok) expect(cross.reason).toBe("cross-origin")
    const port = checkSameOriginUrl("http://localhost:3001/x", "http://localhost:3000")
    expect(port.ok).toBe(false) // origin includes port → different origin
  })

  test("credentials in URL, non-http(s) schemes and unparseable input rejected", () => {
    const creds = checkSameOriginUrl(`https://user:pass@stream.playbeatdigital.store/x`, ORIGIN)
    expect(creds.ok).toBe(false)
    if (!creds.ok) expect(creds.reason).toBe("credentials in url not allowed")
    const scheme = checkSameOriginUrl("ftp://stream.playbeatdigital.store/x", ORIGIN)
    expect(scheme.ok).toBe(false)
    if (!scheme.ok) expect(scheme.reason).toContain("not allowed")
    expect(checkSameOriginUrl(":::not-a-url", ORIGIN).ok).toBe(false)
  })

  test("isPrivateHost blocks loopback/link-local/private/CGNAT/metadata, allows public", () => {
    for (const host of [
      "localhost",
      "metadata.google.internal",
      "169.254.169.254",
      "::1",
      "10.0.0.5",
      "192.168.1.10",
      "172.16.0.9",
      "100.64.0.1",
      "fd00::1",
      "fe80::1",
      "127.0.0.1",
    ]) {
      expect(isPrivateHost(host)).toBe(true)
    }
    for (const host of ["stream.playbeatdigital.store", "8.8.8.8", "example.com"]) {
      expect(isPrivateHost(host)).toBe(false)
    }
  })

  test("safeFetch follows same-origin redirects, reports (never follows) cross-origin redirects", async () => {
    const same = await safeFetch(`${LOCAL_ORIGIN}/redirect-self`, LOCAL_ORIGIN)
    expect(same.ok).toBe(true)
    expect(same.redirected).toBe(true)
    expect(same.body).toBe("the end")
    expect(same.finalUrl.endsWith("/end")).toBe(true)

    const evil = await safeFetch(`${LOCAL_ORIGIN}/redirect-evil`, LOCAL_ORIGIN)
    expect(evil.ok).toBe(false)
    expect(evil.crossOriginRedirect).toBe(true)
    expect(evil.error).toBe("redirects off-site")
    expect(evil.body).toBeNull()
  })

  test("safeFetch produces honest errors on timeout and network failure", async () => {
    const slow = await safeFetch(`${LOCAL_ORIGIN}/slow`, LOCAL_ORIGIN, { timeoutMs: 50 })
    expect(slow.ok).toBe(false)
    expect(slow.error).toBe("timeout after 50ms")
    expect(slow.status).toBe(0)

    // genuine same-origin network failure: origin matches (guard passes),
    // but the listener is stopped → connection refused
    const dead = Bun.serve({ port: 0, fetch: () => new Response("x") })
    const deadOrigin = `http://localhost:${dead.port}`
    dead.stop(true)
    const refused = await safeFetch(`${deadOrigin}/x`, deadOrigin)
    expect(refused.ok).toBe(false)
    expect(refused.error).toBe("network error")
  })

  test("crawl budget constants are Hobby-safe (function cap is 60s)", () => {
    expect(MAX_PAGES).toBe(25)
    expect(FETCH_TIMEOUT_MS).toBe(8000)
    expect(CONCURRENCY).toBe(5)
    expect(BUDGET_MS).toBe(45_000)
    expect(BUDGET_MS).toBeLessThan(60_000) // leaves headroom under the platform cap
  })
})
