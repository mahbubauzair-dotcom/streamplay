import "server-only";
import type { Metadata } from "next";
import { buildRegistry, type RegistryEntry } from "./registry";
import { siteUrl, absoluteUrl } from "./site";
import {
  getMetadataOverride,
  listMetadataOverrides,
  seoStoreAvailable,
  type MetadataOverrideRow,
} from "./store";

/**
 * Effective page metadata = registry-generated metadata merged with an
 * optional per-URL MANUAL override (schema-seo-metadata.sql). The merge and
 * validation rules live here so the public pages and the admin editor can
 * never disagree about what "effective" means.
 *
 * Honesty rules enforced at validation time (spec Parts 2–3):
 *  - no literal template tokens ({...} / {{...}}) may be saved;
 *  - canonical must be an absolute http(s) URL on this site's origin, or empty;
 *  - robots is restricted to the default / noindex,follow / noindex,nofollow;
 *  - length limits are EDITORIAL warnings, never silent truncation.
 *
 * Store unavailable (schema not applied yet) is not an error: pages render
 * generated metadata and the admin shows "override storage unavailable".
 */

export type RobotsDirective = "" | "noindex, follow" | "noindex, nofollow";

export interface MetadataOverrideInput {
  url: string;
  title?: string | null;
  description?: string | null;
  focusKeyword?: string | null;
  relatedKeywords?: string[];
  canonical?: string | null;
  robots?: RobotsDirective | string | null;
  ogTitle?: string | null;
  ogDescription?: string | null;
  ogImage?: string | null;
  twitterTitle?: string | null;
  twitterDescription?: string | null;
  twitterImage?: string | null;
}

export interface EffectiveMeta {
  url: string;
  canonical: string;
  title: string;
  description: string;
  focusKeyword: string | null;
  relatedKeywords: string[];
  robots: RobotsDirective;
  ogTitle: string | null;
  ogDescription: string | null;
  ogImage: string | null;
  twitterTitle: string | null;
  twitterDescription: string | null;
  twitterImage: string | null;
  source: "generated" | "manual" | "partial-override";
  updatedAt: string | null;
  warnings: string[];
}

// ---------- validation ----------

const TOKEN_RE = /\{\{[^}]*\}\}|\{[a-z_][a-z0-9_]*\}/i;
const EDITORIAL_TITLE_MAX = 130; // hard safety cap (spec guidance: 50–60)
const EDITORIAL_DESC_MAX = 300; // hard safety cap (spec guidance: 140–160)

export function validateOverrideInput(
  input: Partial<MetadataOverrideInput> & { url: string }
): { ok: true; normalized: MetadataOverrideInput } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const url = (input.url ?? "").trim();
  if (!/^https?:\/\//i.test(url)) errors.push("url must be an absolute http(s) URL");
  else {
    try {
      if (new URL(url).origin !== siteUrl()) errors.push(`url must be on this site's origin (${siteUrl()})`);
    } catch {
      errors.push("url is not a valid URL");
    }
  }

  const str = (v: unknown, field: string, max: number) => {
    if (v == null) return null;
    const s = String(v).replace(/\s+/g, " ").trim();
    if (!s) return null;
    if (TOKEN_RE.test(s)) errors.push(`${field} contains an unresolved template token — write the final text instead`);
    if (s.length > max) errors.push(`${field} exceeds ${max} characters`);
    return s;
  };

  const title = str(input.title, "title", EDITORIAL_TITLE_MAX);
  const description = str(input.description, "description", EDITORIAL_DESC_MAX);
  const focusKeyword = str(input.focusKeyword, "focusKeyword", 120);
  const ogTitle = str(input.ogTitle, "ogTitle", EDITORIAL_TITLE_MAX);
  const ogDescription = str(input.ogDescription, "ogDescription", EDITORIAL_DESC_MAX);
  const ogImage = str(input.ogImage, "ogImage", 2000);
  const twitterTitle = str(input.twitterTitle, "twitterTitle", EDITORIAL_TITLE_MAX);
  const twitterDescription = str(input.twitterDescription, "twitterDescription", EDITORIAL_DESC_MAX);
  const twitterImage = str(input.twitterImage, "twitterImage", 2000);

  let canonical: string | null = null;
  if (input.canonical != null && String(input.canonical).trim() !== "") {
    const c = String(input.canonical).trim();
    try {
      const u = new URL(c);
      if (u.origin !== siteUrl()) errors.push(`canonical must stay on ${siteUrl()}`);
      else if (u.hash) errors.push("canonical must not contain a #fragment");
      else canonical = u.toString();
    } catch {
      errors.push("canonical is not a valid absolute URL");
    }
  }

  let robots: RobotsDirective = "";
  if (input.robots != null && String(input.robots).trim() !== "") {
    const r = String(input.robots).trim().toLowerCase();
    if (r === "noindex, follow" || r === "noindex, nofollow") robots = r;
    else if (r === "index, follow" || r === "") robots = "";
    else errors.push('robots must be "" (default), "noindex, follow" or "noindex, nofollow"');
  }

  const relatedKeywords = Array.isArray(input.relatedKeywords)
    ? input.relatedKeywords
        .map((k) => String(k).replace(/\s+/g, " ").trim())
        .filter((k) => k.length > 0 && k.length <= 120)
        .slice(0, 10)
    : [];

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    normalized: {
      url,
      title,
      description,
      focusKeyword,
      relatedKeywords,
      canonical,
      robots,
      ogTitle,
      ogDescription,
      ogImage,
      twitterTitle,
      twitterDescription,
      twitterImage,
    },
  };
}

// ---------- merge ----------

export function applyOverride(entry: RegistryEntry, ov: MetadataOverrideRow): EffectiveMeta {
  // "manual" = the core pair (title + description) is overridden;
  // anything less is a partial override — the UI must show which parts
  // are still generated.
  const hasCore = ov.title != null && ov.title !== "" && ov.description != null && ov.description !== "";
  const warnings: string[] = [];
  if (ov.title && (ov.title.length < 30 || ov.title.length > 65))
    warnings.push(`title length ${ov.title.length} (editorial guidance 50–60)`);
  if (ov.description && (ov.description.length < 70 || ov.description.length > 170))
    warnings.push(`description length ${ov.description.length} (editorial guidance 140–160)`);

  return {
    url: entry.canonical,
    canonical: ov.canonical || entry.canonical,
    title: ov.title ?? entry.title,
    description: ov.description ?? entry.description,
    focusKeyword: ov.focus_keyword ?? entry.focusKeyword ?? null,
    relatedKeywords: Array.isArray(ov.related_keywords) ? ov.related_keywords : [],
    robots: (ov.robots as RobotsDirective) || "",
    ogTitle: ov.og_title ?? null,
    ogDescription: ov.og_description ?? null,
    ogImage: ov.og_image ?? entry.ogImage,
    twitterTitle: ov.twitter_title ?? null,
    twitterDescription: ov.twitter_description ?? null,
    twitterImage: ov.twitter_image ?? null,
    source: hasCore ? "manual" : "partial-override",
    updatedAt: ov.updated_at,
    warnings,
  };
}

export function generatedEffective(entry: RegistryEntry): EffectiveMeta {
  const warnings: string[] = [];
  if (entry.title.length > 65) warnings.push(`title length ${entry.title.length} (editorial guidance 50–60)`);
  if (entry.description.length > 170) warnings.push(`description length ${entry.description.length} (editorial guidance 140–160)`);
  return {
    url: entry.canonical,
    canonical: entry.canonical,
    title: entry.title,
    description: entry.description,
    focusKeyword: entry.focusKeyword ?? null,
    relatedKeywords: [],
    robots: "",
    ogTitle: null,
    ogDescription: null,
    ogImage: entry.ogImage,
    twitterTitle: null,
    twitterDescription: null,
    twitterImage: null,
    source: "generated",
    updatedAt: null,
    warnings,
  };
}

// ---------- override lookup (TTL-cached; degrades to generated) ----------

const g = globalThis as unknown as {
  __spSeoOverrides?: { at: number; map: Map<string, MetadataOverrideRow>; available: boolean };
};
const OVERRIDE_TTL_MS = 30_000;

async function overrideMap(): Promise<{ map: Map<string, MetadataOverrideRow>; available: boolean }> {
  const cached = g.__spSeoOverrides;
  if (cached && Date.now() - cached.at < OVERRIDE_TTL_MS) {
    return { map: cached.map, available: cached.available };
  }
  let map = new Map<string, MetadataOverrideRow>();
  let available = false;
  if (seoStoreAvailable()) {
    const rows = await listMetadataOverrides();
    if (rows !== null) {
      available = true;
      map = new Map(rows.map((r) => [r.url, r]));
    }
  }
  g.__spSeoOverrides = { at: Date.now(), map, available };
  return { map, available };
}

export function invalidateOverrideCache(): void {
  g.__spSeoOverrides = undefined;
}

/** Effective metadata for one registry entry (override wins, else generated). */
export async function effectiveForEntry(entry: RegistryEntry): Promise<EffectiveMeta> {
  const { map } = await overrideMap();
  const ov = map.get(entry.canonical);
  return ov ? applyOverride(entry, ov) : generatedEffective(entry);
}

export async function overrideStoreAvailable(): Promise<boolean> {
  return (await overrideMap()).available;
}

/** Map a site path (e.g. "/movies/") to its registry entry, if any. */
export function findEntryByUrl(path: string): RegistryEntry | null {
  const reg = buildRegistry();
  const norm = path.endsWith("/") && path !== "/" ? path : `${path}/`;
  return reg.all.find((e) => e.url === norm) ?? null;
}

/** Next robots config from a validated directive string. */
export function robotsFromDirective(robots: RobotsDirective): { index: boolean; follow: boolean } {
  if (!robots) return { index: true, follow: true };
  return { index: false, follow: robots === "noindex, follow" };
}

// ---------- Next.js metadata builder ----------

export async function publicPageMetadata(entry: RegistryEntry): Promise<Metadata> {
  const eff = await effectiveForEntry(entry);
  return {
    title: eff.title,
    description: eff.description,
    alternates: { canonical: eff.canonical },
    robots: robotsFromDirective(eff.robots),
    openGraph: {
      title: eff.ogTitle ?? eff.title,
      description: eff.ogDescription ?? eff.description,
      url: eff.canonical,
      siteName: "StreamPlay",
      images: [{ url: eff.ogImage ?? absoluteUrl("/brand/og.jpg") }],
      type: "website",
    },
  };
}

/** Same as publicPageMetadata but with the page's own Open Graph type
 * (video.movie / video.tv_show) and per-entry artwork. */
export async function detailPageMetadata(entry: RegistryEntry, ogType: "video.movie" | "video.tv_show" | "website"): Promise<Metadata> {
  const eff = await effectiveForEntry(entry);
  return {
    title: eff.title,
    description: eff.description,
    alternates: { canonical: eff.canonical },
    robots: robotsFromDirective(eff.robots),
    openGraph: {
      title: eff.ogTitle ?? eff.title,
      description: eff.ogDescription ?? eff.description,
      url: eff.canonical,
      siteName: "StreamPlay",
      ...(eff.ogImage ? { images: [{ url: eff.ogImage }] } : {}),
      type: ogType,
    },
  };
}
