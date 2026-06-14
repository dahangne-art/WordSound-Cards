"use client"

import Image from "next/image"
import { Copy, Eye, ImageIcon, WandSparkles } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import type { PromptGalleryItemPayload } from "@/types/prompt-gallery"

export function PromptGalleryCard({
  item,
  priority = false,
  onUse,
  onCopy,
  onView,
}: {
  item: PromptGalleryItemPayload
  priority?: boolean
  onUse: (item: PromptGalleryItemPayload) => void
  onCopy: (item: PromptGalleryItemPayload) => void
  onView: (item: PromptGalleryItemPayload) => void
}) {
  const cover = item.images[0]?.thumbnailUrl || item.images[0]?.displayUrl
  const visibleCategories = item.categories.slice(0, 1)
  const hiddenCategoryCount = Math.max(0, item.categories.length - visibleCategories.length)

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-[1rem] border border-[#d6edf7] bg-white/88 shadow-[0_18px_58px_-50px_rgba(14,116,144,0.82)] backdrop-blur transition hover:-translate-y-0.5 hover:border-[#a8dff4] hover:shadow-[0_26px_72px_-56px_rgba(14,116,144,0.95)]">
      <button
        type="button"
        className="group relative block aspect-[4/3] w-full overflow-hidden bg-[#edf9ff] text-left"
        onClick={() => onView(item)}
      >
        {cover ? (
          <Image
            src={cover}
            alt={item.images[0]?.alt || item.title}
            fill
            className="object-cover transition duration-500 group-hover:scale-[1.03]"
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
            priority={priority}
          />
        ) : (
          <div className="grid h-full place-items-center text-sm text-[#6d7680]">
            <div className="text-center">
              <ImageIcon className="mx-auto h-6 w-6 text-[#1681ad]" />
              <div className="mt-2">暂无预览</div>
            </div>
          </div>
        )}
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          {item.featured ? (
            <Badge className="rounded-full border-0 bg-amber-400 px-2 py-0.5 text-[11px] text-amber-950 shadow-sm">
              精选
            </Badge>
          ) : (
            <span />
          )}
        </div>
      </button>
      <div className="flex flex-1 flex-col p-3.5">
        <div className="h-[4.85rem]">
          <div className="flex min-w-0 items-center gap-1.5">
            {visibleCategories.map((category) => (
              <span
                key={category.slug}
                className="max-w-[4.75rem] shrink-0 truncate rounded-full bg-[#edf9ff] px-2 py-1 text-[11px] font-medium leading-none text-[#60717b]"
                title={category.title}
              >
                {category.title}
              </span>
            ))}
            {hiddenCategoryCount > 0 ? (
              <span className="shrink-0 rounded-full bg-[#f4f7f8] px-1.5 py-1 text-[11px] font-medium leading-none text-[#7a8892]">
                +{hiddenCategoryCount}
              </span>
            ) : null}
            <h3 className="min-w-0 truncate text-sm font-semibold leading-5 text-[#102a36]">
              {item.title}
            </h3>
          </div>
          <p className="mt-1.5 line-clamp-2 min-h-10 text-xs leading-5 text-[#6d7680]">
            {item.description || item.promptPreview}
          </p>
        </div>
        <div className="mt-auto flex items-center gap-2 pt-2">
          <Button
            size="sm"
            className="h-8 rounded-full bg-[#0ea5e9] px-3 text-white hover:bg-[#0284c7]"
            onClick={() => onUse(item)}
          >
            <WandSparkles className="h-3.5 w-3.5" />
            套用
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8 rounded-full"
            aria-label="复制提示词"
            onClick={() => onCopy(item)}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-full"
            aria-label="查看详情"
            onClick={() => onView(item)}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </article>
  )
}
