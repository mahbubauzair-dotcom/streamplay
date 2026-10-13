import "server-only";
import { buildRegistry, type RegistryEntry } from "./registry";
import { siteUrl } from "./site";

/**
 * Metadata audit (spec Part 5) — evaluates every eligible public URL in the
 * registry and reports real, actionable issues. Deterministic: same catalog
 * + same inputs => same report.
 *
 * Near-duplicate strategy (no external deps): descriptions produced from the
 * same fact-template are detected by normalizing away the substituted facts
 * (numbers, codes, titles -> skeleton). Skeletons shared by many pages are
 * reported as a boilerplate summary (expected for fact-derived copy), while
 * EXACT duplicates and missing/invalid values are reported per URL.
 */

export type AuditSeverity = "error" | "warning" | "info";

export interface AuditIssue {
  code: string;
  severity: AuditSeverity;
  urls: string[];
  detail: string;
  suggestion: string;
  autoSafe: boolean; // whether automatic regeneration (from verified inputs) is safe
}

export interface MetadataAuditReport {
  checkedUrls: number;
  issues: AuditIssue[];
  boilerplateGroups: { skeleton: string; count: number }[];
  summary: {
    duplicateTitles: number;
    duplicateDescriptions: number;
    missingTitles: number;
    missingDescriptions: number;
    unresolvedVariables: number;
    wrongHostnames: number;
    canonicalConflicts: number;
    h1Mismatches: number;
  };
}

const ORIGIN = siteUrl();

function norm(s: string): string {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

function skeleton(s: string): string {
  return norm(s)
    .replace(/\(\d{4}\)/g, "(yyyy)")
    .replace(/\b\d[\d.,:pm]*\b/g, "N")
    .replace(/\b[a-z]{2,3}\b(?= (?:audio|sub))/g, "XX");
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    m.set(k, [...(m.get(k) ?? []), it]);
  }
  return m;
}

export function auditMetadata(): MetadataAuditReport {
  const reg = buildRegistry();
  const entries: RegistryEntry[] = reg.all.filter((e) => e.indexable);
  const issues: AuditIssue[] = [];

  const push = (i: AuditIssue) => issues.push(i);

  // 1) duplicate titles / descriptions (normalized, across distinct URLs)
  const titleGroups = groupBy(entries, (e) => norm(e.title));
  let dupTitles = 0;
  for (const [t, group] of titleGroups) {
    if (group.length > 1 && t.length > 0) {
      dupTitles++;
      push({
        code: "duplicate-title",
        severity: "error",
        urls: group.map((e) => e.canonical),
        detail: `${group.length} URLs share the title "${t}"`,
        suggestion: "Disambiguate titles with the record's distinguishing verified fields (year, quality, kind) or exclude the weaker pages from the indexable set.",
        autoSafe: false,
      });
    }
  }

  const descGroups = groupBy(entries, (e) => norm(e.description));
  let dupDesc = 0;
  for (const [d, group] of descGroups) {
    if (group.length > 1 && d.length > 0) {
      dupDesc++;
      push({
        code: "duplicate-description",
        severity: "error",
        urls: group.map((e) => e.canonical),
        detail: `${group.length} URLs share an identical description`,
        suggestion: "Regenerate descriptions from each record's own verified fields.",
        autoSafe: false,
      });
    }
  }

  // 2) boilerplate / near-duplicates via skeletons
  const descSkeletons = groupBy(
    entries.filter((e) => e.kind !== "landing"),
    (e) => skeleton(e.description)
  );
  const boilerplateGroups = [...descSkeletons.entries()]
    .filter(([, g]) => g.length >= 5)
    .map(([skeleton, g]) => ({ skeleton, count: g.length }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  // 3) missing / empty
  const missingTitles = entries.filter((e) => !norm(e.title));
  const missingDesc = entries.filter((e) => !norm(e.description));
  if (missingTitles.length)
    push({
      code: "missing-title",
      severity: "error",
      urls: missingTitles.map((e) => e.canonical),
      detail: "Empty meta title",
      suggestion: "Regenerate from the record name.",
      autoSafe: true,
    });
  if (missingDesc.length)
    push({
      code: "missing-description",
      severity: "error",
      urls: missingDesc.map((e) => e.canonical),
      detail: "Empty meta description",
      suggestion: "Regenerate from verified fields.",
      autoSafe: true,
    });

  // 4) unresolved template variables
  const varRe = /\{\{\s*[\w.]+\s*\}\}|\{[a-z_]+\}/i;
  const withVars = entries.filter((e) => varRe.test(e.title) || varRe.test(e.description) || varRe.test(e.h1));
  if (withVars.length)
    push({
      code: "unresolved-template-variable",
      severity: "error",
      urls: withVars.map((e) => e.canonical),
      detail: "Template placeholder leaked into metadata",
      suggestion: "Fix the generator; variables must be resolved at build of the registry.",
      autoSafe: true,
    });

  // 5) wrong hostnames in canonicals
  const wrongHost = entries.filter((e) => {
    try {
      return new URL(e.canonical).origin !== ORIGIN;
    } catch {
      return true;
    }
  });
  if (wrongHost.length)
    push({
      code: "wrong-hostname",
      severity: "error",
      urls: wrongHost.map((e) => e.canonical),
      detail: `Canonical origin must be ${ORIGIN} (no preview/localhost hosts)`,
      suggestion: "Registry must derive all canonicals from NEXT_PUBLIC_SITE_URL.",
      autoSafe: true,
    });

  // 6) canonical conflicts (canonical != expected self URL)
  const conflicts = entries.filter((e) => {
    try {
      const c = new URL(e.canonical);
      return `${c.pathname}${c.search}` !== e.url || c.hash !== "";
    } catch {
      return true;
    }
  });
  if (conflicts.length)
    push({
      code: "canonical-conflict",
      severity: "error",
      urls: conflicts.map((e) => e.canonical),
      detail: "Canonical does not equal the page's own registry URL (or contains a hash fragment)",
      suggestion: "Canonicals must be self-referencing, absolute, fragment-free.",
      autoSafe: true,
    });

  // 7) H1/title mismatch (H1 should carry the record name portion of the title)
  const h1Mismatch = entries.filter((e) => {
    if (e.kind === "landing") return false;
    const h1 = norm(e.h1);
    if (!h1) return true;
    // the H1 is the record identity; the title may append branding — so the
    // check is that the h1 (minus year) appears in the normalized title
    const core = h1.replace(/\(\d{4}\)/g, "").replace(/\s+/g, " ").trim();
    return core.length > 0 && !norm(e.title).includes(core);
  });
  if (h1Mismatch.length)
    push({
      code: "h1-title-mismatch",
      severity: "warning",
      urls: h1Mismatch.map((e) => e.canonical),
      detail: "H1 does not match the identity used in the meta title",
      suggestion: "H1 must be built from the same verified record fields as the title.",
      autoSafe: true,
    });

  // 8) detail pages inheriting homepage metadata
  const homeTitle = norm(reg.landings[0].title);
  const inherited = entries.filter((e) => e.kind !== "landing" && norm(e.title) === homeTitle);
  if (inherited.length)
    push({
      code: "inherited-homepage-metadata",
      severity: "error",
      urls: inherited.map((e) => e.canonical),
      detail: "Detail page reuses the homepage title",
      suggestion: "Each page must export its own metadata from the registry.",
      autoSafe: true,
    });

  // 9) unverified-field guard: every fact-template description must carry the
  //    editorial-review warning (documents that copy is fact-derived)
  const factDerived = entries.filter(
    (e) => (e.kind === "movie" || e.kind === "series") && !e.warnings.some((w) => w.includes("editorial review"))
  );
  if (factDerived.length)
    push({
      code: "unreviewed-fact-derived-metadata",
      severity: "warning",
      urls: factDerived.map((e) => e.canonical),
      detail: "Fact-derived description missing the editorial-review warning",
      suggestion: "Generator must flag records whose description is not human-reviewed.",
      autoSafe: true,
    });

  const summary = {
    duplicateTitles: dupTitles,
    duplicateDescriptions: dupDesc,
    missingTitles: missingTitles.length,
    missingDescriptions: missingDesc.length,
    unresolvedVariables: withVars.length,
    wrongHostnames: wrongHost.length,
    canonicalConflicts: conflicts.length,
    h1Mismatches: h1Mismatch.length,
  };

  return { checkedUrls: entries.length, issues, boilerplateGroups, summary };
}
