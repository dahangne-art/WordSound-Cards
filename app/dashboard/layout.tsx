import type { Metadata } from "next"

import { DashboardNav } from "@/components/dashboard/dashboard-nav"
import { RequireAuth } from "@/components/dashboard/require-auth"
import { MobileBottomNav, MobileHeader } from "@/components/mobile/mobile-shell"
import { SiteHeader } from "@/components/site-header"

export const metadata: Metadata = {
  title: "账户中心",
  robots: {
    index: false,
    follow: false,
  },
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="min-h-screen bg-background">
      <div className="hidden md:block">
        <SiteHeader brandVariant="mascot" />
      </div>
      <MobileHeader showBrand showModeNav loginHref="/login?next=/dashboard" />
      <RequireAuth>
        <div className="mx-auto max-w-6xl px-4 pb-28 pt-5 md:py-8">
          <div className="flex flex-col gap-8 md:flex-row md:gap-10">
            <aside className="hidden md:block md:w-48 md:shrink-0">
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
        <MobileBottomNav />
      </RequireAuth>
    </div>
  )
}
