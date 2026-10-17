import type { Metadata } from "next"
import { ViewAdmin } from "@/components/views/view-admin"

export const metadata: Metadata = {
  title: "Live TV Channels | StreamPlay Admin",
  robots: { index: false, follow: false },
}

/** Channel management — search the directory, unlist/restore for takedowns. */
export default function AdminStreamsPage() {
  return <ViewAdmin />
}
