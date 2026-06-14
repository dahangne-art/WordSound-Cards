import { redirect } from "next/navigation"

import { SiteHeader } from "@/components/site-header"
import { EnterpriseCustomizationFloat } from "@/components/enterprise-customization-float"
import { MobileHeader } from "@/components/mobile/mobile-shell"
import { ImageStudioPage } from "@/components/image-studio/image-studio-page"
import {
  isLocalAppConfigured,
  isOpenSourceSingleUserMode,
} from "@/src/server/config/local-app-settings"

export const dynamic = "force-dynamic"

export default function Page() {
  const localMode = isOpenSourceSingleUserMode()
  if (localMode && !isLocalAppConfigured()) {
    redirect("/setup")
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="hidden md:block">
        <SiteHeader brandVariant="mascot" loginHref="/login?next=/" />
      </div>
      <MobileHeader showBrand showModeNav loginHref="/login?next=/" />
      <ImageStudioPage />
      {localMode ? null : (
        <div className="hidden md:block">
          <EnterpriseCustomizationFloat />
        </div>
      )}
    </main>
  )
}
