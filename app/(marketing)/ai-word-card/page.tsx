import type { Metadata } from "next"

import { SeoLandingPage } from "@/components/seo/seo-landing-page"
import { seoPages } from "@/lib/seo-pages"

const page = seoPages["ai-word-card"]

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: {
    canonical: "/ai-word-card",
  },
}

export default function AiWordCardPage() {
  return <SeoLandingPage page={page} />
}
