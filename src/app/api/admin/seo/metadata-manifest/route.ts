import { NextRequest, NextResponse } from "next/server";
import { verifyAdmin, adminAuthzError } from "@/lib/admin-auth";
import { buildRegistry } from "@/lib/seo/registry";
import { auditMetadata } from "@/lib/seo/metadata-audit";

export const maxDuration = 60;

/**
 * Admin-only metadata content manifest (spec Part 13): every eligible
 * indexable URL with its metadata, source fields, generation status and
 * duplicate-check results, plus the audit report and exclusion summary.
 * Gated by Supabase admin authorization (verifyAdmin) like the rest of /api/admin/*.
 */
export async function GET(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz);

  const reg = buildRegistry();
  const audit = auditMetadata();

  const dupTitles = new Set(audit.issues.filter((i) => i.code === "duplicate-title").flatMap((i) => i.urls));
  const dupDescs = new Set(audit.issues.filter((i) => i.code === "duplicate-description").flatMap((i) => i.urls));

  const rows = reg.all
    .filter((e) => e.indexable)
    .map((e) => ({
      url: e.canonical,
      pageType: e.kind,
      canonicalUrl: e.canonical,
      metaTitle: e.title,
      metaDescription: e.description,
      h1: e.h1,
      sourceFields: e.sourceFields,
      indexable: e.indexable,
      generationStatus: e.warnings.length ? "fact-derived-template; needs editorial review" : "complete",
      duplicateTitle: dupTitles.has(e.canonical),
      duplicateDescription: dupDescs.has(e.canonical),
      missingDataWarnings: e.warnings,
    }));

  const summary = {
    builtAt: new Date().toISOString(),
    totalEligibleUrls: rows.length,
    catalog: reg.counts,
    excluded: {
      movies: {
        count: reg.counts.moviesTotalGroups - reg.counts.moviesEligible,
        reason: "no quality label / missing poster / implausible year / name too short — reachable in-app but not indexable",
      },
      series: {
        count: reg.counts.seriesTotal - reg.counts.seriesEligible,
        reason: "missing poster or episode data / implausible year / name too short",
      },
      channels: {
        count: reg.counts.channelsTotal - reg.counts.channelsEligible,
        reason: "not verified / missing logo / no category / name too short",
      },
      alwaysExcluded: [
        "admin pages (#/admin/*, #/admin/seo)",
        "login/device-management and private member views (favorites, watch history)",
        "internal APIs (/api/*)",
        "search result URLs and filter combinations",
        "player session URLs (hash playback routes)",
        "provider/stream source URLs (never public)",
        "non-eligible or duplicate records",
      ],
    },
    audit: audit.summary,
  };

  return NextResponse.json(
    { summary, auditIssues: audit.issues, boilerplateGroups: audit.boilerplateGroups, rows },
    { headers: { "cache-control": "no-store" } }
  );
}
