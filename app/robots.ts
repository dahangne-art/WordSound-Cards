import type { MetadataRoute } from "next"

import { SITE_URL } from "@/lib/site-config"

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/ai-word-card",
          "/english-vocab-card",
          "/audio-word-card",
          "/teacher-vocab-cards",
          "/batch-word-cards",
          "/guides/",
        ],
        disallow: [
          "/api/",
          "/admin",
          "/admin/",
          "/admin-superadmin",
          "/admin-superadmin/",
          "/dashboard",
          "/dashboard/",
          "/login",
          "/audio-card/",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
