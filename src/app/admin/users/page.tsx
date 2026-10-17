import type { Metadata } from "next"
import { AdminUsers } from "@/components/admin/admin-users"

export const metadata: Metadata = {
  title: "Admins & Access | StreamPlay Admin",
  robots: { index: false, follow: false },
}

/** Admin roster + own verified identity; full roster needs the service key. */
export default function AdminUsersPage() {
  return <AdminUsers />
}
