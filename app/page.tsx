import { SiteHeader } from "@/components/site-header"
import { EnterpriseCustomizationFloat } from "@/components/enterprise-customization-float"
import { MobileHeader } from "@/components/mobile/mobile-shell"
import { Workbench } from "@/components/workbench"

export default function Page() {
  return (
    <main className="min-h-screen bg-background">
      <div className="hidden md:block">
        <SiteHeader brandVariant="mascot" />
      </div>
      <MobileHeader showBrand loginHref="/login?next=/" />
      <Workbench />
      <div className="hidden md:block">
        <EnterpriseCustomizationFloat />
      </div>
    </main>
  )
}
