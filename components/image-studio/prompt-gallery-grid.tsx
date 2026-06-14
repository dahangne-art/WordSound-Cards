"use client"

import { Loader2 } from "lucide-react"

import { PromptGalleryCard } from "@/components/image-studio/prompt-gallery-card"
import { Button } from "@/components/ui/button"
import type { PromptGalleryItemPayload } from "@/types/prompt-gallery"

export function PromptGalleryGrid({
  items,
  loading,
  hasNext,
  loadingMore,
  onLoadMore,
  onUse,
  onCopy,
  onView,
}: {
  items: PromptGalleryItemPayload[]
  loading: boolean
  hasNext: boolean
  loadingMore: boolean
  onLoadMore: () => void
  onUse: (item: PromptGalleryItemPayload) => void
  onCopy: (item: PromptGalleryItemPayload) => void
  onView: (item: PromptGalleryItemPayload) => void
}) {
  if (loading) {
    return (
      <div className="grid min-h-52 place-items-center rounded-[1.35rem] border border-dashed border-[#cdeaf6] bg-white/56 backdrop-blur">
        <div className="flex items-center gap-2 text-sm text-[#6d7680]">
          <Loader2 className="h-4 w-4 animate-spin" />
          加载图库
        </div>
      </div>
    )
  }

  if (!items.length) {
    return (
      <div className="grid min-h-52 place-items-center rounded-[1.35rem] border border-dashed border-[#cdeaf6] bg-white/56 px-4 text-center text-sm leading-6 text-[#6d7680] backdrop-blur">
        提示词库还没有数据，需要先导入开源提示词和示例图片。
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div className="grid items-stretch gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.map((item, index) => (
          <PromptGalleryCard
            key={item.id}
            item={item}
            priority={index < 2}
            onUse={onUse}
            onCopy={onCopy}
            onView={onView}
          />
        ))}
      </div>
      {hasNext ? (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            className="rounded-full"
            disabled={loadingMore}
            onClick={onLoadMore}
          >
            {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            加载更多
          </Button>
        </div>
      ) : null}
    </div>
  )
}
