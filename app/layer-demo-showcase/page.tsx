import type { Metadata } from "next"

import { LayerDemoShowcaseWorkbench } from "@/components/layer-demo/layer-demo-showcase-workbench"
import { MobileHeader } from "@/components/mobile/mobile-shell"
import { SiteHeader } from "@/components/site-header"
import { readLayerDemoShowcaseData } from "@/src/server/services/layer-demo-showcase-data"

export const metadata: Metadata = {
  title: "OpenFlipbook 固定演示",
  description: "无需等待 API 的 OpenFlipbook 静态展示页，复现已跑通的分割、点击、转场和动态轮廓。",
  alternates: {
    canonical: "/layer-demo-showcase",
  },
}

export default async function LayerDemoShowcasePage() {
  const data = await readLayerDemoShowcaseData()

  return (
    <main className="min-h-screen bg-background">
      <div className="hidden md:block">
        <SiteHeader brandVariant="mascot" loginHref="/login?next=/layer-demo-showcase" />
      </div>
      <MobileHeader showBrand loginHref="/login?next=/layer-demo-showcase" />
      <LayerDemoShowcaseWorkbench data={data} />
    </main>
  )
}
