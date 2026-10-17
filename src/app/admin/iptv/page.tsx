import type { Metadata } from "next"
import { ViewIptv } from "@/components/views/view-iptv"

export const metadata: Metadata = {
  title: "IPTV Lines | StreamPlay Admin",
  robots: { index: false, follow: false },
}

/** Connection pool dashboard — seven-line status, health checks, failover history. */
export default function AdminIptvPage() {
  return <ViewIptv />
}
