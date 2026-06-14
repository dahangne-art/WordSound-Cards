"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"

import { PromptGalleryDetailDrawer } from "@/components/image-studio/prompt-gallery-detail-drawer"
import { PromptGalleryFilters } from "@/components/image-studio/prompt-gallery-filters"
import { PromptGalleryGrid } from "@/components/image-studio/prompt-gallery-grid"
import { ApiError, apiFetch } from "@/lib/api-client"
import type {
  PromptGalleryCategoryPayload,
  PromptGalleryItemPayload,
} from "@/types/prompt-gallery"

type GalleryResponse = {
  items: PromptGalleryItemPayload[]
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
    hasNext: boolean
  }
}

export function PromptGallerySection({
  onUsePrompt,
}: {
  onUsePrompt: (input: {
    prompt: string
    title: string
    galleryItemId?: string
    gallerySlug?: string
    replaceOnlyIfCurrentPrompt?: string
    scrollToComposer?: boolean
  }) => void
}) {
  const [items, setItems] = useState<PromptGalleryItemPayload[]>([])
  const [categories, setCategories] = useState<PromptGalleryCategoryPayload[]>([])
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState("")
  const [page, setPage] = useState(1)
  const [hasNext, setHasNext] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [selected, setSelected] = useState<PromptGalleryItemPayload | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)

  const searchParams = useMemo(() => {
    const params = new URLSearchParams()
    params.set("pageSize", "12")
    params.set("includePrompt", "1")
    if (query.trim()) params.set("q", query.trim())
    if (category && category !== "all") params.set("category", category)
    return params
  }, [category, query])

  const loadPage = useCallback(
    async (nextPage: number, append = false) => {
      if (append) setLoadingMore(true)
      else setLoading(true)
      try {
        const params = new URLSearchParams(searchParams)
        params.set("page", String(nextPage))
        const data = await apiFetch<GalleryResponse>(
          `/api/prompt-gallery?${params.toString()}`,
        )
        setItems((current) => (append ? [...current, ...data.items] : data.items))
        setHasNext(data.pagination.hasNext)
        setPage(nextPage)
      } catch (error) {
        const message =
          error instanceof ApiError ? error.message : "图库加载失败"
        toast.error(message)
      } finally {
        setLoading(false)
        setLoadingMore(false)
      }
    },
    [searchParams],
  )

  useEffect(() => {
    void loadPage(1)
  }, [loadPage])

  useEffect(() => {
    apiFetch<{ categories: PromptGalleryCategoryPayload[] }>(
      "/api/prompt-gallery/categories",
    )
      .then((data) => setCategories(data.categories))
      .catch(() => setCategories([]))
  }, [])

  const loadItemDetail = useCallback(async (item: PromptGalleryItemPayload) => {
    if (item.prompt) return item

    const data = await apiFetch<{ item: PromptGalleryItemPayload }>(
      `/api/prompt-gallery/${encodeURIComponent(item.slug)}`,
    )
    return data.item
  }, [])

  const handleUse = useCallback(
    async (item: PromptGalleryItemPayload) => {
      const previewPrompt = item.prompt || item.promptPreview
      onUsePrompt({
        prompt: previewPrompt,
        title: item.title,
        galleryItemId: item.id,
        gallerySlug: item.slug,
        scrollToComposer: true,
      })
      setDetailOpen(false)

      if (item.prompt) return

      try {
        const detail = await loadItemDetail(item)
        const fullPrompt = detail.prompt || detail.promptPreview
        if (fullPrompt && fullPrompt !== previewPrompt) {
          onUsePrompt({
            prompt: fullPrompt,
            title: detail.title,
            galleryItemId: detail.id,
            gallerySlug: detail.slug,
            replaceOnlyIfCurrentPrompt: previewPrompt,
            scrollToComposer: false,
          })
        }
      } catch (error) {
        toast.error(
          error instanceof ApiError
            ? error.message
            : "完整提示词补全失败，已先套用预览内容",
        )
      }
    },
    [loadItemDetail, onUsePrompt],
  )

  const handleCopy = useCallback(async (item: PromptGalleryItemPayload) => {
    let detail = item
    try {
      detail = await loadItemDetail(item)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "提示词详情加载失败")
      return
    }

    const prompt = detail.prompt || detail.promptPreview
    await navigator.clipboard.writeText(prompt)
    toast.success("已复制提示词")
  }, [loadItemDetail])

  const handleView = useCallback(async (item: PromptGalleryItemPayload) => {
    setSelected(item)
    setDetailOpen(true)
    setDetailLoading(!item.prompt)
    try {
      if (item.prompt) return
      const data = await apiFetch<{ item: PromptGalleryItemPayload }>(
        `/api/prompt-gallery/${encodeURIComponent(item.slug)}`,
      )
      setSelected(data.item)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "详情加载失败")
    } finally {
      setDetailLoading(false)
    }
  }, [])

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pb-14 pt-5 sm:px-6 md:pt-6">
      <PromptGalleryFilters
        query={query}
        category={category}
        categories={categories}
        onQueryChange={setQuery}
        onCategoryChange={(value) => setCategory(value === "all" ? "" : value)}
      />
      <div className="mt-4">
        <PromptGalleryGrid
          items={items}
          loading={loading}
          hasNext={hasNext}
          loadingMore={loadingMore}
          onLoadMore={() => void loadPage(page + 1, true)}
          onUse={handleUse}
          onCopy={(item) => void handleCopy(item)}
          onView={handleView}
        />
      </div>
      <PromptGalleryDetailDrawer
        item={selected}
        open={detailOpen}
        loading={detailLoading}
        onOpenChange={setDetailOpen}
        onUse={handleUse}
        onCopy={(item) => void handleCopy(item)}
      />
    </section>
  )
}
