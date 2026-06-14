import { BRAND_DESCRIPTION, BRAND_NAME } from "@/lib/brand-assets"

export const SITE_NAME = BRAND_NAME

const configuredSiteUrl =
  process.env.NEXT_PUBLIC_SITE_URL || process.env.APP_BASE_URL

// Replace this fallback with the production domain, or set NEXT_PUBLIC_SITE_URL.
export const SITE_URL = (configuredSiteUrl || "https://your-domain.com").replace(
  /\/+$/,
  "",
)

export const SITE_DESCRIPTION = BRAND_DESCRIPTION

export function absoluteUrl(path = "/") {
  return new URL(path, SITE_URL).toString()
}
