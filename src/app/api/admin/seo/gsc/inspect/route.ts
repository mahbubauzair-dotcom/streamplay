import { NextRequest, NextResponse } from "next/server";
import { verifyAdmin, adminAuthzError, selfOrigin } from "@/lib/admin-auth";
import { getAccessToken, inspectUrl, resolveProperty, type InspectionResult } from "@/lib/seo/gsc";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/admin/seo/gsc/inspect — REAL URL Inspection API calls for up to
 * 10 URLs per request (the API quota is 2,000/day and 600/min by default —
 * the admin UI keeps a resumable queue and posts chunks; this route
 * enforces the per-request cap and a fixed inter-call delay).
 *
 * Only Google-returned fields are surfaced (indexing verdict, coverage,
 * canonicals, sitemap references…). Google's inspection describes the
 * INDEXED version — it is NOT a live crawl of the current deployment, and
 * this response never claims otherwise.
 */
export async function POST(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz);

  let body: { urls?: unknown; property?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const urls = Array.isArray(body.urls)
    ? [...new Set(body.urls.filter((u): u is string => typeof u === "string" && /^https?:\/\//i.test(u)).map((u) => u.trim()))]
    : [];
  if (urls.length === 0) return NextResponse.json({ error: "urls must be a non-empty array of absolute URLs" }, { status: 400 });
  if (urls.length > 10) {
    return NextResponse.json(
      { error: "maximum 10 URLs per request — send the rest in the next chunk (quota-friendly)" },
      { status: 400 }
    );
  }

  const origin = selfOrigin(req);
  if (!origin) return NextResponse.json({ error: "could not resolve origin" }, { status: 400 });

  const propRes = await resolveProperty(origin);
  if (!propRes.ok) return NextResponse.json({ state: propRes.state }, { status: 409 });
  const property =
    typeof body.property === "string" && body.property ? body.property : propRes.siteUrl;

  const auth = await getAccessToken();
  if (!auth.ok) return NextResponse.json({ state: auth.state }, { status: 409 });

  // sequential with a fixed delay — gentle on the 600/min inspection quota
  const results: InspectionResult[] = [];
  for (const u of urls) {
    results.push(await inspectUrl(auth.token, property, u));
    if (results.length < urls.length) await new Promise((r) => setTimeout(r, 350));
  }

  return NextResponse.json(
    {
      source: "Google Search Console API v3 — urlInspection/index:inspect",
      property,
      fetchedAt: new Date().toISOString(),
      quotaNote:
        "URL Inspection quota is 2,000 queries/day (default). Results describe Google's INDEXED version of each URL — not a live test. There is no API to request indexing; use Search Console's own UI for that.",
      results,
    },
    { headers: { "cache-control": "no-store" } }
  );
}
