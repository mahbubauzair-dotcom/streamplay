import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { verifyAdmin, adminAuthzError } from "@/lib/admin-auth";
import { buildRegistry } from "@/lib/seo/registry";
import { effectiveForEntry, invalidateOverrideCache, overrideStoreAvailable } from "@/lib/seo/effective-metadata";
import { upsertMetadataOverride } from "@/lib/seo/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/admin/seo/metadata/bulk — bulk detection + generation for
 * metadata that carries issues, from the entry's own VERIFIED facts.
 *
 *   { mode: "detect" }                       → previews only (no writes)
 *   { mode: "apply", urls: [...], confirm }  → write the previewed copy as
 *                                              manual overrides for the
 *                                              selected URLs.
 *
 * Guarantees:
 *  - proposals are trimmed versions of the registry-generated text (real
 *    catalog facts only) — nothing is invented;
 *  - entries with a MANUAL override are never proposed (manual work is
 *    preserved) and never overwritten in apply mode;
 *  - apply without the exact `confirm: true` flag is rejected.
 */

const TITLE_MAX = 60;
const DESC_MAX = 160;

function trimTo(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:–-]+$/, "");
}

interface BulkProposal {
  url: string;
  path: string;
  pageType: string;
  issues: string[];
  current: { title: string; description: string; source: string };
  proposed: { title: string; description: string };
}

export async function POST(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz);

  let body: { mode?: string; urls?: string[]; confirm?: boolean };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const storeAvailable = await overrideStoreAvailable();
  if (body.mode === "apply" && !storeAvailable) {
    return NextResponse.json(
      { error: "override storage unavailable — run supabase/schema-seo-metadata.sql first" },
      { status: 503 }
    );
  }

  const reg = buildRegistry();
  const eligible = reg.all.filter((e) => e.indexable);

  // duplicate counting across the full effective set
  const titleCount = new Map<string, number>();
  const descCount = new Map<string, number>();
  const effList: { entry: (typeof eligible)[number]; eff: Awaited<ReturnType<typeof effectiveForEntry>> }[] = [];
  for (const e of eligible) {
    const eff = await effectiveForEntry(e);
    effList.push({ entry: e, eff });
    const t = eff.title.trim().toLowerCase();
    const d = eff.description.trim().toLowerCase();
    if (t) titleCount.set(t, (titleCount.get(t) ?? 0) + 1);
    if (d) descCount.set(d, (descCount.get(d) ?? 0) + 1);
  }

  const proposals: BulkProposal[] = [];
  for (const { entry, eff } of effList) {
    // manual editorial work is never touched by the bulk tool
    if (eff.source !== "generated") continue;

    const issues: string[] = [];
    if (eff.title.length > TITLE_MAX) issues.push("title-length");
    if (eff.description.length > DESC_MAX) issues.push("description-length");
    if ((titleCount.get(eff.title.trim().toLowerCase()) ?? 0) > 1) issues.push("duplicate-title");
    if ((descCount.get(eff.description.trim().toLowerCase()) ?? 0) > 1) issues.push("duplicate-description");
    if (issues.length === 0) continue;

    // Proposal = the entry's own generated facts, trimmed to editorial
    // guidance at word boundaries. Deterministic, nothing invented.
    const proposedTitle = trimTo(eff.title, TITLE_MAX).replace(/\|\s*$/, "").trim();
    const proposedDesc = trimTo(eff.description, DESC_MAX).replace(/[\s,.]+$/, "") + ".";
    proposals.push({
      url: eff.url,
      path: entry.url,
      pageType: entry.kind,
      issues,
      current: { title: eff.title, description: eff.description, source: eff.source },
      proposed: { title: proposedTitle, description: proposedDesc },
    });
  }

  if (body.mode === "apply") {
    if (body.confirm !== true) {
      return NextResponse.json({ error: "apply requires confirm: true" }, { status: 400 });
    }
    const wanted = new Set((body.urls ?? []).filter(Boolean));
    const selected = proposals.filter((p) => wanted.has(p.url));
    if (selected.length === 0) {
      return NextResponse.json({ error: "no matching proposals for the supplied urls", available: proposals.length }, { status: 400 });
    }
    let applied = 0;
    const failed: string[] = [];
    for (const p of selected) {
      const ok = await upsertMetadataOverride({
        url: p.url,
        title: p.proposed.title,
        description: p.proposed.description,
        focus_keyword: null,
        related_keywords: [],
        canonical: null,
        robots: "",
        og_title: null,
        og_description: null,
        og_image: null,
      });
      if (ok) {
        applied++;
        try {
          revalidatePath(p.path);
        } catch {
          /* best-effort */
        }
      } else {
        failed.push(p.url);
      }
    }
    invalidateOverrideCache();
    return NextResponse.json({ ok: true, applied, failed, requested: selected.length });
  }

  // detect (default) — previews only
  return NextResponse.json(
    {
      mode: "detect",
      totalProposals: proposals.length,
      note: "Proposals are word-boundary trims of the generated fact-based copy — previews only, nothing is written until you apply selected rows with confirm:true.",
      proposals: proposals.slice(0, 200),
    },
    { headers: { "cache-control": "no-store" } }
  );
}
