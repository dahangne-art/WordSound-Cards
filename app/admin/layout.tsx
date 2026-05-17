import type { Metadata } from "next"

import { AdminNav } from "@/components/admin/admin-nav"
import { RequireAdmin } from "@/components/admin/require-admin"
import { SiteHeader } from "@/components/site-header"

export const metadata: Metadata = {
  title: "后台管理",
  robots: {
    index: false,
    follow: false,
  },
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <RequireAdmin>
        <div className="mx-auto max-w-7xl px-4 py-8">
          <div className="flex flex-col gap-8 md:flex-row md:gap-10">
            <aside className="md:w-52 md:shrink-0">
              <div className="md:sticky md:top-20">
                <h2 className="mb-3 hidden px-3 text-xs font-medium uppercase tracking-wider text-muted-foreground md:block">
                  后台管理
                </h2>
                <AdminNav />
              </div>
            </aside>
            <div className="min-w-0 flex-1">{children}</div>
          </div>
        </div>
      </RequireAdmin>
    </div>
  )
}
