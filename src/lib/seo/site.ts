// Lightweight, dependency-free SEO URL helpers — safe to import from the
// root layout and any page (no better-sqlite3 / fs here).
const SITE_URL_DEFAULT = "https://stream.playbeatdigital.store";

export function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL || SITE_URL_DEFAULT;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return SITE_URL_DEFAULT; // production metadata never points at http/preview hosts
    return u.origin;
  } catch {
    return SITE_URL_DEFAULT;
  }
}

export function absoluteUrl(pathWithSlash: string): string {
  return `${siteUrl()}${pathWithSlash}`;
}

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

export function categoryLabel(key: string): string {
  return key
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}
