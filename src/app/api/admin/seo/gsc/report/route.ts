import { NextRequest, NextResponse } from "next/server";
import { verifyAdmin, adminAuthzError, selfOrigin } from "@/lib/admin-auth";
import { fetchReport, resolveProperty, validateCriteria } from "@/lib/seo/gsc";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/admin/seo/gsc/report — MANUAL Search Console report with the
 * full criteria surface (spec Part 6): property, start/end dates (+ optional
 * comparison period), search type, up to 3 dimensions (page/query/date/
 * country/device), page/query/country/device filters, API-consistent
 * rowLimit/startRow pagination.
 *
 * Returns REAL clicks/impressions/CTR/position rows. Totals prefer Google's
 * own API totals; when Google doesn't provide them for a grouping the
 * response says so and labels row-aggregates as returned-rows-only. Source,
 * property, range and retrieval time are always attached.
 */
export async function POST(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const check = validateCriteria(body as never);
  if (!check.ok) return NextResponse.json({ error: "invalid criteria", errors: check.errors }, { status: 400 });

  const origin = selfOrigin(req) ?? "https://stream.playbeatdigital.store";

  // If the caller did not pin a property, resolve (selected > auto).
  let property = check.value.property;
  if (!property) {
    const prop = await resolveProperty(origin);
    if (!prop.ok) return NextResponse.json({ state: prop.state }, { status: 409 });
    property = prop.siteUrl;
  }

  const result = await fetchReport({ ...check.value, property });
  if (!result.ok) return NextResponse.json({ state: result.state }, { status: 409 });

  return NextResponse.json(
    {
      source: "Google Search Console API v3 — searchAnalytics/query",
      retrievedAt: new Date().toISOString(),
      quotaNote:
        "Queries count against the Search Console daily quota (default 1,200/min, 200/day for URL inspection). Rows reflect what Google returns for these criteria — they are not 'all searches'. Data has a 2–3 day delay.",
      report: result.report,
    },
    { headers: { "cache-control": "no-store" } }
  );
}
