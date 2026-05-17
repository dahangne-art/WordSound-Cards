import { SiteHeader } from "@/components/site-header"
import { EnterpriseCustomizationFloat } from "@/components/enterprise-customization-float"
import { MobileHeader } from "@/components/mobile/mobile-shell"
import { HomeSeoSections } from "@/components/seo/home-seo-sections"
import { PrintPromoFloat } from "@/components/print-promo-float"
import { Workbench } from "@/components/workbench"

export default function Page() {
  return (
    <main className="min-h-screen bg-background">
      <div className="hidden md:block">
        <SiteHeader brandVariant="mascot" />
      </div>
      <MobileHeader showBrand loginHref="/login?next=/" />
      <Workbench />
      <HomeSeoSections />
      <PrintPromoFloat />
      <div className="hidden md:block">
        <EnterpriseCustomizationFloat />
      </div>
    </main>
  )
}
