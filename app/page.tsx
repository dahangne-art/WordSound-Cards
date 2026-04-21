import { SiteHeader } from "@/components/site-header"
import { Workbench } from "@/components/workbench"

export default function Page() {
  return (
    <main className="min-h-screen bg-background">
      <SiteHeader />
      <Workbench />
    </main>
  )
}
