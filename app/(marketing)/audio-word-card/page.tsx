import type { Metadata } from "next"

import { SeoLandingPage } from "@/components/seo/seo-landing-page"
import { seoPages } from "@/lib/seo-pages"

const page = seoPages["audio-word-card"]

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: {
    canonical: "/audio-word-card",
  },
}

export default function AudioWordCardPage() {
  return <SeoLandingPage page={page} />
}
