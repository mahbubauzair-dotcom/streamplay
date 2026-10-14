"use client"

import { AppShell } from "@/components/tv/app-shell"
import { absoluteUrl } from "@/lib/seo/site"

export default function Home() {
  return (
    <>
      {/* Canonical for the "/" document. Rendered here — not in the root
          layout — so public SEO pages under /movies/, /webseries/, /live-tv/
          and /browse/ emit exactly ONE canonical (their own). Rendered
          explicitly because Next's metadata normalizer strips the trailing
          slash from the bare-origin URL, breaking the required
          "https://stream.playbeatdigital.store/" form. React hoists it into
          <head>, including during SSR. The deep-link paths served by
          [...sp] render the AppShell without this canonical and are noindex. */}
      <link rel="canonical" href={absoluteUrl("/")} />
      <AppShell />
    </>
  )
}
