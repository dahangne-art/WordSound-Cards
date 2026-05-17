import type { Metadata } from "next"

import { SeoLandingPage } from "@/components/seo/seo-landing-page"
import { seoPages } from "@/lib/seo-pages"

const page = seoPages["teacher-vocab-cards"]

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: {
    canonical: "/teacher-vocab-cards",
  },
}

export default function TeacherVocabCardsPage() {
  return <SeoLandingPage page={page} />
}
