import { SiteHeader } from "@/components/site-header"
import { EnterpriseCustomizationFloat } from "@/components/enterprise-customization-float"
import { Workbench } from "@/components/workbench"

export default function Page() {
  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />
      <Workbench />
      <EnterpriseCustomizationFloat />
    </main>
  )
}
