import type { Metadata } from "next"

import { OpenFlipbookWorkbench } from "@/components/openflipbook/openflipbook-workbench"
import { MobileHeader } from "@/components/mobile/mobile-shell"
import { SiteHeader } from "@/components/site-header"

export const metadata: Metadata = {
  title: "OpenFlipbook 自动生成工作流",
  description:
    "输入任意主题，自动生成视觉优先、可点击、可分割、可逐层进入的动态 AI 图解书。",
  alternates: {
    canonical: "/openflipbook",
  },
}

export default function OpenFlipbookPage() {
  return (
    <main className="min-h-screen bg-background">
      <div className="hidden md:block">
        <SiteHeader brandVariant="mascot" loginHref="/login?next=/openflipbook" />
      </div>
      <MobileHeader showBrand loginHref="/login?next=/openflipbook" />
      <OpenFlipbookWorkbench />
    </main>
  )
}
