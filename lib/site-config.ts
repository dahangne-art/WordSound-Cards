export const SITE_NAME = "教育工坊"

const configuredSiteUrl =
  process.env.NEXT_PUBLIC_SITE_URL || process.env.APP_BASE_URL

// Replace this fallback with the production domain, or set NEXT_PUBLIC_SITE_URL.
export const SITE_URL = (configuredSiteUrl || "https://your-domain.com").replace(
  /\/+$/,
  "",
)

export const SITE_DESCRIPTION =
  "教育工坊用 AI 把主题生成英语单词卡，自动整理词汇、场景插画和可点击发音，适合英语老师、家长和培训机构制作课堂词卡与预习素材。"

export function absoluteUrl(path = "/") {
  return new URL(path, SITE_URL).toString()
}
