import { NextRequest, NextResponse } from "next/server";

/**
 * Public SEO routes live on trailing-slash URLs (/movies/, /movies/slug/,
 * ...). next.config sets skipTrailingSlashRedirect so this middleware owns
 * the normalization:
 *   - "/movies"        -> 308 "/movies/"   (permanent, consolidates signals)
 *   - "/movies/"       -> rewrite to the underlying route, URL keeps the slash
 * /api, /_next and static assets are NOT matched, so existing clients,
 * cron jobs and player flows are unaffected.
 */
const PUBLIC_SEGMENTS = "movies|webseries|live-tv|browse";

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const re = new RegExp(`^/(${PUBLIC_SEGMENTS})(/.*)?$`);

  const m = pathname.match(re);
  if (!m) return NextResponse.next();

  const rest = m[2] ?? "/";
  // add the trailing slash unless one is already present
  if (!rest.endsWith("/")) {
    const url = req.nextUrl.clone();
    url.pathname = `${m[1]}${rest}/`;
    return NextResponse.redirect(url, 308);
  }

  // strip the trailing slash for the internal rewrite so Next's router
  // (trailingSlash: false) serves the page directly at the slash URL
  if (rest !== "/") {
    const url = req.nextUrl.clone();
    url.pathname = `${m[1]}${rest.replace(/\/+$/, "")}`;
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/movies/:path*", "/webseries/:path*", "/live-tv/:path*", "/browse/:path*"],
};
