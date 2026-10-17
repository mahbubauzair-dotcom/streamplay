import type { Metadata } from "next"
import { ViewSeo } from "@/components/views/view-seo"

export const metadata: Metadata = {
  title: "SEO Center | StreamPlay Admin",
  robots: { index: false, follow: false },
}

/**
 * SEO Center — the fully functional audit/metadata/GSC module mounted in
 * the Bootstrap admin shell. All logic (real crawler, score model, page
 * editor, audit history, GSC) is unchanged; the gate is the Supabase
 * session enforced server-side on every API call.
 */
export default function AdminSeoPage() {
  return <ViewSeo />
}
