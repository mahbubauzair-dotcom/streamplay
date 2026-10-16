import type { Metadata } from "next";
import { findMovieById, findSeriesById, findChannelById, type RegistryEntry } from "@/lib/seo/registry";

/**
 * Route-aware metadata for the SPA deep-link shell ([...sp]/page.tsx).
 *
 * Canonical strategy (spec Part 4): hash-free deep links like /movie/:id and
 * /show/:id render the same app the homepage serves — they are NOT distinct
 * SEO pages. Entity routes delegate to their clean, server-rendered public
 * route via a canonical; utility/private routes are noindex with usable page
 * titles. Nothing here invents content: titles for entity routes come from
 * the same registry entries that drive the clean pages, so the two can
 * never disagree.
 */

export type ShellMeta =
  | { kind: "entity"; entry: RegistryEntry; cleanPath: string }
  | { kind: "utility"; title: string; follow: boolean }
  | { kind: "fallback" };

export function shellMetadataFor(path: string): ShellMeta {
  const seg = path.split("?")[0].replace(/\/+$/, "") || "/";
  const parts = seg.split("/").filter(Boolean);

  // entity deep links → canonical to the clean public route
  if (parts[0] === "show" && parts[1] && /^\d+$/.test(parts[1])) {
    const entry = findSeriesById(Number(parts[1]));
    if (entry) return { kind: "entity", entry, cleanPath: entry.url };
  }
  if (parts[0] === "movie" && parts[1] && /^\d+$/.test(parts[1])) {
    const entry = findMovieById(Number(parts[1]));
    if (entry) return { kind: "entity", entry, cleanPath: entry.url };
  }
  if (parts[0] === "watch" && parts[1]) {
    const entry = findChannelById(decodeURIComponent(parts[1]));
    if (entry) return { kind: "entity", entry, cleanPath: entry.url };
  }

  // app section links → consolidate onto the matching public directory
  if (parts[0] === "series") {
    return { kind: "utility", title: "Webseries & TV Shows | StreamPlay", follow: true };
  }

  // private / operator screens — usable titles, strictly noindex
  if (parts[0] === "favorites") {
    return { kind: "utility", title: "My List | StreamPlay", follow: false };
  }
  if (parts[0] === "admin") {
    if (parts[1] === "seo") return { kind: "utility", title: "SEO Management | StreamPlay", follow: false };
    if (parts[1] === "streams") return { kind: "utility", title: "Stream Administration | StreamPlay", follow: false };
    if (parts[1] === "iptv") return { kind: "utility", title: "Connections Administration | StreamPlay", follow: false };
    return { kind: "utility", title: "StreamPlay Administration", follow: false };
  }

  return { kind: "fallback" };
}

export function metadataForShellPath(path: string): Metadata {
  const meta = shellMetadataFor(path);
  if (meta.kind === "entity") {
    return {
      title: meta.entry.title,
      description: meta.entry.description,
      alternates: { canonical: meta.cleanPath },
      robots: { index: true, follow: true },
      openGraph: {
        title: meta.entry.title,
        description: meta.entry.description,
        url: meta.cleanPath,
        siteName: "StreamPlay",
        ...(meta.entry.ogImage ? { images: [{ url: meta.entry.ogImage }] } : {}),
        type: "website",
      },
    };
  }
  if (meta.kind === "utility") {
    return {
      title: meta.title,
      robots: { index: false, follow: meta.follow },
    };
  }
  // unknown app path: generic, noindex (only known shapes reach here anyway)
  return {
    title: "StreamPlay",
    robots: { index: false, follow: false },
  };
}
