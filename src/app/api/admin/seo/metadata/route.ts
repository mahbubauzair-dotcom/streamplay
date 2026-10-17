import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { verifyAdmin, adminAuthzError } from "@/lib/admin-auth";
import {
  buildRegistry,
  type RegistryEntry,
} from "@/lib/seo/registry";
import {
  effectiveForEntry,
  generatedEffective,
  invalidateOverrideCache,
  overrideStoreAvailable,
  validateOverrideInput,
  type EffectiveMeta,
} from "@/lib/seo/effective-metadata";
import {
  deleteMetadataOverride,
  getMetadataOverride,
  insertMetadataVersion,
  upsertMetadataOverride,
} from "@/lib/seo/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET  /api/admin/seo/metadata — page inventory for the metadata editor.
 *      Query: q, type (landing|movie|series|channel|category), source
 *      (generated|manual|partial-override), issue (missing|length|duplicate),
 *      page (1-based), pageSize (≤200). Every row carries the EFFECTIVE
 *      metadata (manual override wins), its source, per-row issues and
 *      duplicate flags computed against the whole eligible inventory.
 *
 * POST /api/admin/seo/metadata — save a manual override for one URL.
 *      Body = MetadataOverrideInput. Validated server-side (no template
 *      tokens, origin-locked canonical, robots whitelist). Cache-breaking:
 *      the override cache is invalidated and the page's ISR cache is
 *      revalidated so public HTML updates immediately.
 *
 * DELETE /api/admin/seo/metadata?url=… — reset-to-generated (delete override).
 */

export async function GET(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz);

  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim().toLowerCase();
  const type = sp.get("type") ?? "";
  const source = sp.get("source") ?? "";
  const issue = sp.get("issue") ?? "";
  const page = Math.max(1, Number(sp.get("page") ?? "1") || 1);
  const pageSize = Math.min(200, Math.max(10, Number(sp.get("pageSize") ?? "50") || 50));

  const reg = buildRegistry();
  const eligible = reg.all.filter((e) => e.indexable);

  // effective metadata for every eligible entry (override-aware)
  const byCanonical = new Map<string, RegistryEntry>();
  for (const e of eligible) byCanonical.set(e.canonical, e);
  const effective: { entry: RegistryEntry; eff: EffectiveMeta }[] = [];
  for (const e of eligible) {
    effective.push({ entry: e, eff: await effectiveForEntry(e) });
  }

  // duplicate flags across the FULL effective set (titles + descriptions)
  const titleSeen = new Map<string, number>();
  const descSeen = new Map<string, number>();
  for (const { eff } of effective) {
    const t = eff.title.trim().toLowerCase();
    const d = eff.description.trim().toLowerCase();
    if (t) titleSeen.set(t, (titleSeen.get(t) ?? 0) + 1);
    if (d) descSeen.set(d, (descSeen.get(d) ?? 0) + 1);
  }

  const all = effective.map(({ entry, eff }) => {
    const issues: string[] = [];
    if (!eff.title.trim()) issues.push("missing-title");
    if (!eff.description.trim()) issues.push("missing-description");
    if (eff.title.length > 65) issues.push("title-length");
    if (eff.description.length > 170 || (eff.description.length > 0 && eff.description.length < 70))
      issues.push("description-length");
    if ((titleSeen.get(eff.title.trim().toLowerCase()) ?? 0) > 1) issues.push("duplicate-title");
    if ((descSeen.get(eff.description.trim().toLowerCase()) ?? 0) > 1) issues.push("duplicate-description");
    return {
      url: eff.url,
      pageType: entry.kind,
      path: entry.url,
      h1: entry.h1,
      indexable: entry.indexable,
      ogImage: eff.ogImage,
      source: eff.source,
      updatedAt: eff.updatedAt,
      canonical: eff.canonical,
      canonicalOverridden: eff.canonical !== entry.canonical,
      title: eff.title,
      titleLength: eff.title.length,
      description: eff.description,
      descriptionLength: eff.description.length,
      focusKeyword: eff.focusKeyword,
      relatedKeywords: eff.relatedKeywords,
      robots: eff.robots,
      ogTitle: eff.ogTitle,
      ogDescription: eff.ogDescription,
      twitterTitle: eff.twitterTitle,
      twitterDescription: eff.twitterDescription,
      twitterImage: eff.twitterImage,
      warnings: eff.warnings,
      issues,
    };
  });

  const filtered = all.filter((r) => {
    if (type && r.pageType !== type) return false;
    if (source && r.source !== source) return false;
    if (issue && !r.issues.includes(issue)) return false;
    if (q) {
      const hay = `${r.url} ${r.title} ${r.focusKeyword ?? ""} ${r.h1}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const rows = filtered.slice(start, start + pageSize);

  const bySource = { generated: 0, manual: 0, "partial-override": 0 } as Record<string, number>;
  for (const r of all) bySource[r.source] = (bySource[r.source] ?? 0) + 1;

  return NextResponse.json(
    {
      summary: {
        totalEligible: all.length,
        totalWithIssues: all.filter((r) => r.issues.length > 0).length,
        byType: {
          landing: all.filter((r) => r.pageType === "landing").length,
          movie: all.filter((r) => r.pageType === "movie").length,
          series: all.filter((r) => r.pageType === "series").length,
          channel: all.filter((r) => r.pageType === "channel").length,
          category: all.filter((r) => r.pageType === "category").length,
        },
        bySource,
        overrideStoreAvailable: await overrideStoreAvailable(),
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      rows,
    },
    { headers: { "cache-control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const check = validateOverrideInput(body as { url: string });
  if (!check.ok) return NextResponse.json({ error: "validation failed", errors: check.errors }, { status: 400 });
  const input = check.normalized;

  const entry = buildRegistry().all.find((e) => e.canonical === input.url);
  if (!entry) {
    return NextResponse.json(
      { error: "url is not an eligible public page in the registry — overrides only apply to real pages" },
      { status: 404 }
    );
  }

  const prev = await getMetadataOverride(input.url);
  const saved = await upsertMetadataOverride({
    url: input.url,
    title: input.title ?? null,
    description: input.description ?? null,
    focus_keyword: input.focusKeyword ?? null,
    related_keywords: input.relatedKeywords ?? [],
    canonical: input.canonical ?? null,
    robots: input.robots ?? "",
    og_title: input.ogTitle ?? null,
    og_description: input.ogDescription ?? null,
    og_image: input.ogImage ?? null,
    twitter_title: input.twitterTitle ?? null,
    twitter_description: input.twitterDescription ?? null,
    twitter_image: input.twitterImage ?? null,
  });

  if (!saved) {
    return NextResponse.json(
      {
        error:
          "override storage unavailable — run supabase/schema-seo-metadata.sql in the Supabase SQL Editor (additive migration) and ensure SUPABASE_URL / SUPABASE_ANON_KEY are set",
      },
      { status: 503 }
    );
  }

  invalidateOverrideCache();
  try {
    revalidatePath(new URL(input.url).pathname);
  } catch {
    /* path revalidate best-effort; cache TTL still applies */
  }

  // version history (best-effort — never blocks the save; needs the
  // schema-seo-editor-extras.sql migration to actually record)
  const changed: string[] = [];
  if (!prev) changed.push("created");
  else {
    if ((prev.title ?? null) !== (input.title ?? null)) changed.push("title");
    if ((prev.description ?? null) !== (input.description ?? null)) changed.push("description");
    if ((prev.focus_keyword ?? null) !== (input.focusKeyword ?? null)) changed.push("focus_keyword");
    if ((prev.canonical ?? null) !== (input.canonical ?? null)) changed.push("canonical");
    if ((prev.robots ?? "") !== (input.robots ?? "")) changed.push("robots");
    if ((prev.og_title ?? null) !== (input.ogTitle ?? null)) changed.push("og_title");
    if ((prev.og_description ?? null) !== (input.ogDescription ?? null)) changed.push("og_description");
    if ((prev.og_image ?? null) !== (input.ogImage ?? null)) changed.push("og_image");
  }
  if (changed.length === 0) changed.push("no-change");
  await insertMetadataVersion({
    url: input.url,
    title: input.title ?? null,
    description: input.description ?? null,
    focus_keyword: input.focusKeyword ?? null,
    changed_fields: changed,
    saved_by: "admin",
  });

  const eff = await effectiveForEntry(entry);
  return NextResponse.json({ ok: true, effective: eff });
}

export async function DELETE(req: NextRequest) {
  const authz = await verifyAdmin(req)
  if (!authz.ok) return adminAuthzError(authz);

  const url = req.nextUrl.searchParams.get("url") ?? "";
  if (!url) return NextResponse.json({ error: "url query param required" }, { status: 400 });

  const entry = buildRegistry().all.find((e) => e.canonical === url);
  if (!entry) return NextResponse.json({ error: "unknown registry url" }, { status: 404 });

  const ok = await deleteMetadataOverride(url);
  if (!ok) {
    return NextResponse.json(
      { error: "override storage unavailable — nothing deleted" },
      { status: 503 }
    );
  }

  invalidateOverrideCache();
  try {
    revalidatePath(entry.url);
  } catch {
    /* best-effort */
  }
  return NextResponse.json({ ok: true, effective: generatedEffective(entry) });
}
