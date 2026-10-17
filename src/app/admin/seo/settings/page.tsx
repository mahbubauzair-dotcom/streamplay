import type { Metadata } from "next"
import { ViewSeo } from "@/components/views/view-seo"

export const metadata: Metadata = {
  title: "SEO Settings | StreamPlay Admin",
  robots: { index: false, follow: false },
}

/**
 * Sidebar deep link into the SEO Center's Metadata & Settings tab — the same
 * working module as /admin/seo, opened on the settings tab.
 */
export default function AdminSeoSettingsPage() {
  return <ViewSeo initialTab="metadata" />
}
