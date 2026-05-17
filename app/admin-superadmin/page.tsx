import type { Metadata } from "next"

import { SuperadminDashboard } from "@/components/admin-superadmin/superadmin-dashboard"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "超级管理员",
  robots: {
    index: false,
    follow: false,
  },
}

export default function SuperadminPage() {
  return <SuperadminDashboard />
}
