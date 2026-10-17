import { NextRequest, NextResponse } from "next/server";
import { verifyAdmin, adminAuthzError, selfOrigin } from "@/lib/admin-auth";
import { listSitemaps, resolveProperty, submitSitemap } from "@/lib/seo/gsc";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET  /api/admin/seo/gsc/sitemaps?property=… — REAL sitemap list for the
 *      property (path, last submitted, pending, errors, warnings).
 * PUT  /api/admin/seo/gsc/sitemaps — submit a sitemap feedpath. Requires the
 *      connected OAuth grant to carry the FULL webmasters scope; Google's 403
 *      is surfaced verbatim with reconnect guidance (no silent scope bloat).
 *
 * Submission tells Google to LOOK at a sitemap — it never guarantees
 * crawling, indexing or ranking.
 */
export async function GET(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz);

  const origin = selfOrigin(req);
  if (!origin) return NextResponse.json({ error: "could not resolve origin" }, { status: 400 });

  let property = req.nextUrl.searchParams.get("property") ?? "";
  if (!property) {
    const prop = await resolveProperty(origin);
    if (!prop.ok) return NextResponse.json({ state: prop.state }, { status: 409 });
    property = prop.siteUrl;
  }

  const res = await listSitemaps(property);
  if (!res.ok) return NextResponse.json({ error: res.reason, property }, { status: 409 });
  return NextResponse.json(
    {
      source: "Google Search Console API v3 — sitemaps",
      property,
      fetchedAt: new Date().toISOString(),
      sitemaps: res.sitemaps,
      submitNote:
        "Submitting requires the connected OAuth grant to include the full webmasters scope (read-only tokens are rejected by Google with 403). Submission does not guarantee crawling or indexing.",
    },
    { headers: { "cache-control": "no-store" } }
  );
}

export async function PUT(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz);

  let body: { property?: string; feedpath?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  if (!body.feedpath || !/^https?:\/\//i.test(body.feedpath)) {
    return NextResponse.json({ error: "feedpath must be the absolute sitemap URL" }, { status: 400 });
  }

  const origin = selfOrigin(req);
  let property = body.property ?? "";
  if (!property && origin) {
    const prop = await resolveProperty(origin);
    if (prop.ok) property = prop.siteUrl;
  }
  if (!property) return NextResponse.json({ error: "property could not be resolved" }, { status: 400 });

  const res = await submitSitemap(property, body.feedpath);
  if (!res.ok) return NextResponse.json({ error: res.reason, property, feedpath: body.feedpath }, { status: 409 });
  return NextResponse.json({ ok: true, property, feedpath: body.feedpath, submittedAt: new Date().toISOString() });
}
