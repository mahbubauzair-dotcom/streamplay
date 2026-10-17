import type { Metadata } from "next"
import { CatalogBrowser } from "@/components/admin/catalog-browser"

export const metadata: Metadata = {
  title: "Web Series Catalog | StreamPlay Admin",
  robots: { index: false, follow: false },
}

/** Read-only browse of the real series registry behind public /webseries. */
export default function AdminWebSeriesPage() {
  return (
    <CatalogBrowser
      kind="series"
      icon="bi-collection-play"
      title="Web Series"
      subtitle="The on-device registry that powers the public Web Series pages — search, sort, and browse real entries."
    />
  )
}
