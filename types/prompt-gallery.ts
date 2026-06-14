export const PROMPT_GALLERY_STATUS_VALUES = [
  "draft",
  "published",
  "archived",
] as const

export const PROMPT_GALLERY_CATEGORY_GROUP_VALUES = [
  "use_case",
  "style",
  "subject",
  "tag",
] as const

export type PromptGalleryStatus =
  (typeof PROMPT_GALLERY_STATUS_VALUES)[number]

export type PromptGalleryCategoryGroup =
  (typeof PROMPT_GALLERY_CATEGORY_GROUP_VALUES)[number]

export interface PromptGalleryImagePayload {
  id?: string
  imageUrl: string
  localImageUrl?: string | null
  displayUrl: string
  thumbnailUrl: string
  width?: number | null
  height?: number | null
  alt?: string | null
  sortOrder?: number
}

export interface PromptGalleryCategoryPayload {
  id?: string
  slug: string
  title: string
  groupKey: PromptGalleryCategoryGroup | string
  parentId?: string | null
  sortOrder?: number
  status?: string
}

export interface PromptGalleryItemPayload {
  id: string
  slug: string
  source: string
  sourceExternalId?: string | null
  model: string
  title: string
  description?: string | null
  promptPreview: string
  prompt?: string
  translatedPrompt?: string | null
  language: string
  authorName?: string | null
  authorLink?: string | null
  sourceLink?: string | null
  license?: string | null
  needReferenceImages: boolean
  featured: boolean
  status?: PromptGalleryStatus | string
  sortOrder: number
  metadataJson?: Record<string, unknown> | null
  publishedAt?: string | null
  createdAt?: string
  updatedAt?: string
  images: PromptGalleryImagePayload[]
  categories: PromptGalleryCategoryPayload[]
}

export interface AdminPromptGalleryItemPayload
  extends Omit<PromptGalleryItemPayload, "promptPreview" | "images" | "categories"> {
  prompt: string
  imageUrls: string[]
  categoryIds: string[]
  images: PromptGalleryImagePayload[]
  categories: PromptGalleryCategoryPayload[]
}

export interface PromptGalleryListFilters {
  page?: number
  pageSize?: number
  q?: string
  category?: string
  model?: string
  source?: string
  status?: PromptGalleryStatus | "all"
  featured?: boolean
  includePrompt?: boolean
}

export interface PromptGalleryMutationInput {
  slug?: string
  source?: string
  sourceExternalId?: string | null
  model?: string
  title: string
  description?: string | null
  prompt: string
  translatedPrompt?: string | null
  language?: string
  authorName?: string | null
  authorLink?: string | null
  sourceLink?: string | null
  license?: string | null
  needReferenceImages?: boolean
  featured?: boolean
  status?: PromptGalleryStatus
  sortOrder?: number
  metadataJson?: Record<string, unknown> | null
  imageUrls?: string[]
  categoryIds?: string[]
}

export interface PromptGalleryCategoryMutationInput {
  slug?: string
  title: string
  groupKey: PromptGalleryCategoryGroup | string
  parentId?: string | number | null
  sortOrder?: number
  status?: "active" | "inactive"
}
