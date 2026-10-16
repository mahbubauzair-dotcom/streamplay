import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/tv/app-shell";
import { matchAppPath, parsePath } from "@/lib/routes";
import { metadataForShellPath } from "@/lib/seo/shell-metadata";

/**
 * Server-rendered deep links into the SPA — the `#`-free URL surface.
 *
 *   /watch/:id  /movie/:id  /show/:id  /favorites  /series
 *   /admin  /admin/seo  /admin/streams  /admin/iptv
 *
 * Only these shapes boot the app shell (matchAppPath); anything else is a
 * genuine 404, never a soft-200 shell.
 *
 * Metadata is route-aware (spec Parts 1 & 4): entity deep links carry the
 * record's real title and canonicalize onto their clean public route
 * (/webseries/…, /movies/…, /live-tv/…); utility routes ("My List", admin
 * panels) get accurate titles and noindex; nothing here is indexable as a
 * duplicate of a clean page except via the canonical hand-off.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ sp: string[] }>;
}): Promise<Metadata> {
  const { sp } = await params;
  return metadataForShellPath("/" + sp.join("/"));
}

export default async function AppDeepLinkPage({
  params,
  searchParams,
}: {
  params: Promise<{ sp: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { sp } = await params;
  const path = "/" + sp.join("/");
  if (!matchAppPath(path)) notFound();

  const qs = await searchParams;
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(qs)) {
    if (typeof v === "string") usp.set(k, v);
    else if (Array.isArray(v) && v[0] !== undefined) usp.set(k, v[0]);
  }
  const initialRoute = parsePath(path, usp.toString()) ?? undefined;

  return <AppShell initialRoute={initialRoute} />;
}
