import type { Metadata } from "next"

import { SeoLandingPage } from "@/components/seo/seo-landing-page"
import { seoPages } from "@/lib/seo-pages"

const page = seoPages["batch-word-cards"]

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: {
    canonical: "/batch-word-cards",
  },
}

export default function BatchWordCardsPage() {
  return <SeoLandingPage page={page} />
}
