import type { MetadataRoute } from "next"

import { SITE_URL } from "@/lib/site-config"

const routes = [
  {
    path: "/",
    priority: 1,
    changeFrequency: "weekly",
  },
  {
    path: "/ai-word-card",
    priority: 0.9,
    changeFrequency: "monthly",
  },
  {
    path: "/english-vocab-card",
    priority: 0.85,
    changeFrequency: "monthly",
  },
  {
    path: "/audio-word-card",
    priority: 0.85,
    changeFrequency: "monthly",
  },
  {
    path: "/teacher-vocab-cards",
    priority: 0.8,
    changeFrequency: "monthly",
  },
  {
    path: "/batch-word-cards",
    priority: 0.8,
    changeFrequency: "monthly",
  },
] as const

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date()

  return routes.map((route) => ({
    url: `${SITE_URL}${route.path}`,
    lastModified,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }))
}
