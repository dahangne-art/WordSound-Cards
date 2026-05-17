import type { Metadata } from "next"

import { LayerDemoWorkbench } from "@/components/layer-demo/layer-demo-workbench"
import { MobileHeader } from "@/components/mobile/mobile-shell"
import { SiteHeader } from "@/components/site-header"
import { readLayerDemoShowcaseData } from "@/src/server/services/layer-demo-showcase-data"

export const metadata: Metadata = {
  title: "AI 可点击英语图解书 Demo",
  description:
    "输入一个英语学习场景，生成完整插画，并用 GPT Vision 自动标注可点击学习对象。",
  alternates: {
    canonical: "/layer-demo",
  },
}

export default async function LayerDemoPage({
  searchParams,
}: {
  searchParams?: Promise<{ sessionId?: string }>
}) {
  const showcaseData = await readLayerDemoShowcaseData()
  const params = await searchParams
  const initialSessionId =
    typeof params?.sessionId === "string" ? params.sessionId : undefined

  return (
    <main className="min-h-screen bg-background">
      <div className="hidden md:block">
        <SiteHeader brandVariant="mascot" loginHref="/login?next=/layer-demo" />
      </div>
      <MobileHeader showBrand loginHref="/login?next=/layer-demo" />
      <LayerDemoWorkbench
        showcaseData={showcaseData}
        initialSessionId={initialSessionId}
      />
    </main>
  )
}
