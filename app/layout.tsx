import type { Metadata, Viewport } from "next"

import { Analytics } from "@vercel/analytics/next"
import "./globals.css"
import { AnnouncementGate } from "@/components/announcements/announcement-gate"
import { AuthProvider } from "@/lib/auth-context"
import { BRAND_PRODUCT_NAME, GARDENER_BIRD_ASSETS } from "@/lib/brand-assets"
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site-config"
import { isOpenSourceSingleUserMode } from "@/src/server/config/local-app-settings"
import {
  Inter as V0_Font_Inter,
  Geist_Mono as V0_Font_Geist_Mono,
  Source_Serif_4 as V0_Font_Source_Serif_4,
} from "next/font/google"

const _inter = V0_Font_Inter({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-inter",
})
const _geistMono = V0_Font_Geist_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-geist-mono",
})
const _sourceSerif = V0_Font_Source_Serif_4({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-source-serif",
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${BRAND_PRODUCT_NAME}工具 | 提示词图库与 GPT 生图 | ${SITE_NAME}`,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "zh_CN",
    url: "/",
    siteName: SITE_NAME,
    title: `${BRAND_PRODUCT_NAME}工作台 | 提示词图库与 GPT 生图`,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: GARDENER_BIRD_ASSETS.og,
        width: 1200,
        height: 630,
        alt: `${SITE_NAME} AI 图片生成工具`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${BRAND_PRODUCT_NAME}工作台 | 提示词图库与 GPT 生图`,
    description: SITE_DESCRIPTION,
    images: [GARDENER_BIRD_ASSETS.og],
  },
  icons: {
    icon: [
      { url: "/icon-light-32x32.png", media: "(prefers-color-scheme: light)" },
      { url: "/icon-dark-32x32.png", media: "(prefers-color-scheme: dark)" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-icon.png",
  },
}

export const viewport: Viewport = {
  themeColor: "#faf8f4",
  width: "device-width",
  initialScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const enableAnalytics =
    process.env.NEXT_PUBLIC_ENABLE_VERCEL_ANALYTICS === "true" &&
    !isOpenSourceSingleUserMode()

  return (
    <html
      lang="zh-CN"
      className={`${_inter.variable} ${_geistMono.variable} ${_sourceSerif.variable} bg-background`}
    >
      <body className="font-sans antialiased" suppressHydrationWarning>
        <AuthProvider>
          {children}
          <AnnouncementGate />
        </AuthProvider>
        {enableAnalytics ? <Analytics /> : null}
      </body>
    </html>
  )
}
