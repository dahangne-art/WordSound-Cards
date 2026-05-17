import type { Metadata } from "next"

import { SeoLandingPage } from "@/components/seo/seo-landing-page"
import { seoPages } from "@/lib/seo-pages"

const page = seoPages["english-vocab-card"]

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: {
    canonical: "/english-vocab-card",
  },
}

export default function EnglishVocabCardPage() {
  return <SeoLandingPage page={page} />
}
