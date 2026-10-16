"use client"

import { AppShell } from "@/components/tv/app-shell"
import { absoluteUrl } from "@/lib/seo/site"

/**
 * Client half of the homepage. The canonical for "/" is rendered here — not
 * in the root layout — so public SEO pages under /movies/, /webseries/,
 * /live-tv/ and /browse/ emit exactly ONE canonical (their own). Rendered
 * explicitly because Next's metadata normalizer strips the trailing slash
 * from the bare-origin URL, breaking the required
 * "https://stream.playbeatdigital.store/" form.
 */
export default function HomeShell() {
  return (
    <>
      <link rel="canonical" href={absoluteUrl("/")} />
      <AppShell />
    </>
  )
}
