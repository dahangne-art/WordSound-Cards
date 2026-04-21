export type CardStyle = "scene" | "cross-section" | "cartoon"
export type ImageProvider = "jimeng" | "gemini"

export interface WordItem {
  en: string
  ipa: string
  zh: string
}

export interface ExpandedScene {
  scene: {
    en: string
    zh: string
    description: string
  }
  words: WordItem[]
}

export interface GenerateImageResponse {
  imageUrl: string
  requestId?: string | null
  provider: ImageProvider
  model: string
  warning?: string | null
}
