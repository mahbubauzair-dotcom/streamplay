import type { Metadata } from "next"
import { CatalogBrowser } from "@/components/admin/catalog-browser"

export const metadata: Metadata = {
  title: "Movies Catalog | StreamPlay Admin",
  robots: { index: false, follow: false },
}

/** Read-only browse of the real movie registry behind public /movies. */
export default function AdminMoviesPage() {
  return (
    <CatalogBrowser
      kind="movie"
      icon="bi-film"
      title="Movies"
      subtitle="The on-device registry that powers the public Movies pages — search, sort, and browse real entries."
    />
  )
}
