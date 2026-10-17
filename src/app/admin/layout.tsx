import type { Metadata } from "next"
import type { ReactNode } from "react"
import { AdminRoot } from "@/components/admin/admin-root"

import "bootstrap-icons/font/bootstrap-icons.css"
import "./streamplay-theme.scoped.css"
import "./streamplay-admin.scoped.css"
import "./admin-bridge.css"

export const metadata: Metadata = {
  title: "StreamPlay Admin",
  description: "StreamPlay admin control center",
  robots: { index: false, follow: false, nocache: true },
}

/**
 * Admin route segment — Bootstrap 5.3 dashboard shell (dark navy + StreamPlay
 * red). The theme CSS is loaded ONLY for /admin/* routes; public pages never
 * see it. Everything below this layout is protected by the Supabase session
 * gate in <AdminRoot>; every admin API the pages call re-verifies the
 * session server-side (admin_roles), so the shell is convenience only.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="sp-admin" lang="en" data-bs-theme="dark" data-sp-admin="1">
      <AdminRoot>{children}</AdminRoot>
    </div>
  )
}
