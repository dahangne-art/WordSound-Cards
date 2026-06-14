import { EnterpriseCustomizationFloat } from "@/components/enterprise-customization-float"
import { MobileHeader } from "@/components/mobile/mobile-shell"
import { PrintPromoFloat } from "@/components/print-promo-float"
import { SiteHeader } from "@/components/site-header"
import { Workbench } from "@/components/workbench"
import {
  isLocalAppConfigured,
  isOpenSourceSingleUserMode,
} from "@/src/server/config/local-app-settings"
import type { Metadata } from "next"
import { redirect } from "next/navigation"

export const metadata: Metadata = {
  title: "AI 英语单词卡生成器",
  description:
    "输入课堂主题，生成可播放发音的英语单词卡，适合课堂展示、学生预习和互动学习。",
  openGraph: {
    title: "AI 英语单词卡生成器",
    description:
      "输入课堂主题，生成可播放发音的英语单词卡，适合课堂展示、学生预习和互动学习。",
  },
}

export const dynamic = "force-dynamic"

export default function WordCardPage() {
  const localMode = isOpenSourceSingleUserMode()
  if (localMode && !isLocalAppConfigured()) {
    redirect("/setup")
  }

  return (
    <main className="min-h-screen bg-background">
      <div className="hidden md:block">
        <SiteHeader brandVariant="mascot" loginHref="/login?next=/word-card" />
      </div>
      <MobileHeader showBrand showModeNav loginHref="/login?next=/word-card" />
      <Workbench initialLocalMode={localMode} />
      {localMode ? null : (
        <>
          <PrintPromoFloat />
          <div className="hidden md:block">
            <EnterpriseCustomizationFloat />
          </div>
        </>
      )}
    </main>
  )
}
