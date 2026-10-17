import type { Metadata } from "next"
import { AdminSettings } from "@/components/admin/admin-settings"

export const metadata: Metadata = {
  title: "Settings | StreamPlay Admin",
  robots: { index: false, follow: false },
}

/** Google API credentials — super admin only (server-enforced on every call). */
export default function AdminSettingsPage() {
  return <AdminSettings />
}
