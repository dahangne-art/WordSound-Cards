import type { Metadata, Viewport } from "next"

import { Analytics } from "@vercel/analytics/next"
import "./globals.css"
import { AnnouncementGate } from "@/components/announcements/announcement-gate"
import { AuthProvider } from "@/lib/auth-context"
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site-config"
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
    default: "AI英语单词卡生成器 | 可播放发音词卡制作 | 教育工坊",
    template: "%s | 教育工坊",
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
    title: "AI英语单词卡生成器 | 可播放发音词卡制作",
    description: SITE_DESCRIPTION,
    images: [
      {
        url: "/ip-concepts/ip-home-hero-assistant.jpg",
        width: 1200,
        height: 630,
        alt: "教育工坊 AI 英语单词卡生成器",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "AI英语单词卡生成器 | 可播放发音词卡制作",
    description: SITE_DESCRIPTION,
    images: ["/ip-concepts/ip-home-hero-assistant.jpg"],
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
        {process.env.NODE_ENV === "production" && <Analytics />}
      </body>
    </html>
  )
}
