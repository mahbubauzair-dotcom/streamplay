import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/tv/app-shell";
import { matchAppPath, parsePath } from "@/lib/routes";

/**
 * Server-rendered deep links into the SPA — the `#`-free URL surface.
 *
 *   /watch/:id  /movie/:id  /show/:id  /favorites  /series
 *   /admin  /admin/seo  /admin/streams
 *
 * Only these shapes boot the app shell (matchAppPath); anything else is a
 * genuine 404, never a soft-200 shell. All paths here are noindex: watch/
 * movie/show have dedicated indexed public pages (/live-tv/…, /movies/…,
 * /webseries/…), and admin screens are operator-private.
 */
export const metadata: Metadata = {
  title: "StreamPlay",
  robots: { index: false, follow: false },
};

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
