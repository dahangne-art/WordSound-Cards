import { DashboardNav } from "@/components/dashboard/dashboard-nav"
import { RequireAuth } from "@/components/dashboard/require-auth"
import { SiteHeader } from "@/components/site-header"

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <RequireAuth>
        <div className="mx-auto max-w-6xl px-4 py-8">
          <div className="flex flex-col gap-8 md:flex-row md:gap-10">
            <aside className="md:w-48 md:shrink-0">
              <div className="md:sticky md:top-20">
                <h2 className="mb-3 hidden px-3 text-xs font-medium uppercase tracking-wider text-muted-foreground md:block">
                  账户中心
                </h2>
                <DashboardNav />
              </div>
            </aside>
            <div className="min-w-0 flex-1">{children}</div>
          </div>
        </div>
      </RequireAuth>
    </div>
  )
}
