"use client"

import Image from "next/image"
import { Copy, ExternalLink, ImageIcon, WandSparkles } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import type { PromptGalleryItemPayload } from "@/types/prompt-gallery"

export function PromptGalleryDetailDrawer({
  item,
  open,
  loading,
  onOpenChange,
  onUse,
  onCopy,
}: {
  item: PromptGalleryItemPayload | null
  open: boolean
  loading?: boolean
  onOpenChange: (open: boolean) => void
  onUse: (item: PromptGalleryItemPayload) => void
  onCopy: (item: PromptGalleryItemPayload) => void
}) {
  const coverImage = item?.images[0]
  const cover = coverImage?.displayUrl
  const imageWidth = coverImage?.width && coverImage.width > 0 ? coverImage.width : 1200
  const imageHeight = coverImage?.height && coverImage.height > 0 ? coverImage.height : 800
  const visibleCategory = item?.categories[0]
  const extraCategoryCount = item ? Math.max(0, item.categories.length - 1) : 0

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-hidden border-l-[#d6edf7] bg-[#fbfaf7] p-0 sm:max-w-2xl">
        <SheetHeader className="border-b border-[#e4eef3] bg-white/88 px-5 py-4 text-left backdrop-blur sm:px-6">
          <SheetTitle className="flex max-w-[88%] min-w-0 items-center gap-2 text-base leading-6 text-[#102a36]">
            {visibleCategory ? (
              <span
                className="max-w-[5.5rem] shrink-0 truncate rounded-full bg-[#edf9ff] px-2 py-1 text-[11px] font-medium leading-none text-[#60717b]"
                title={visibleCategory.title}
              >
                {visibleCategory.title}
              </span>
            ) : null}
            {extraCategoryCount > 0 ? (
              <span className="shrink-0 rounded-full bg-[#f4f7f8] px-1.5 py-1 text-[11px] font-medium leading-none text-[#7a8892]">
                +{extraCategoryCount}
              </span>
            ) : null}
            <span className="min-w-0 truncate">
            {item?.title ?? "提示词详情"}
            </span>
          </SheetTitle>
          <SheetDescription className="sr-only">
            查看图库图片、完整提示词、来源信息，并将提示词套用到首页输入框。
          </SheetDescription>
        </SheetHeader>
        {item ? (
          <div className="image-studio-scrollbar flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
            <div className="flex justify-center overflow-hidden rounded-2xl">
              {cover ? (
                <Image
                  src={cover}
                  alt={item.images[0]?.alt || item.title}
                  width={imageWidth}
                  height={imageHeight}
                  className="h-auto max-h-[28rem] w-auto max-w-full rounded-2xl"
                  sizes="(min-width: 640px) 42rem, 100vw"
                />
              ) : (
                <div className="grid min-h-48 place-items-center rounded-2xl bg-[#edf9ff] text-center text-sm text-[#6d7680]">
                  <div>
                    <ImageIcon className="mx-auto h-7 w-7 text-[#1681ad]" />
                    <div className="mt-2">暂无预览</div>
                  </div>
                </div>
              )}
            </div>

            {item.description ? (
              <p className="rounded-2xl bg-white/78 px-4 py-3 text-sm leading-6 text-[#6d7680]">
                {item.description}
              </p>
            ) : null}

            <div className="rounded-2xl border border-[#d8ebf4] bg-white p-4 shadow-[0_18px_54px_-48px_rgba(14,116,144,0.88)]">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-[#102a36]">完整提示词</h3>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 rounded-full px-3 text-[#60717b]"
                  onClick={() => onCopy(item)}
                >
                  <Copy className="h-4 w-4" />
                  复制
                </Button>
              </div>
              {loading ? (
                <div className="mb-2 text-xs text-[#7a8892]">
                  正在补全完整提示词，当前先显示预览内容。
                </div>
              ) : null}
              <pre className="image-studio-scrollbar max-h-[22rem] whitespace-pre-wrap break-words overflow-y-auto rounded-xl bg-[#f8fafc] p-3 text-sm leading-6 text-[#24323b]">
                {item.prompt || item.promptPreview}
              </pre>
            </div>

            <div className="sticky bottom-0 -mx-5 flex flex-wrap items-center gap-2 border-t border-[#e4eef3] bg-[#fbfaf7]/94 px-5 py-4 backdrop-blur sm:-mx-6 sm:px-6">
              <Button
                className="rounded-full bg-[#0ea5e9] text-white hover:bg-[#0284c7]"
                onClick={() => onUse(item)}
              >
                <WandSparkles className="h-4 w-4" />
                使用提示词
              </Button>
              {item.sourceLink ? (
                <Button variant="outline" className="rounded-full bg-white/78" asChild>
                  <a href={item.sourceLink} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-4 w-4" />
                    来源
                  </a>
                </Button>
              ) : null}
            </div>

            {item.authorName ? (
              <div className="pb-2 text-xs text-[#7a8892]">
                作者：{item.authorLink ? (
                  <a
                    href={item.authorLink}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-4"
                  >
                    {item.authorName}
                  </a>
                ) : (
                  item.authorName
                )}
              </div>
            ) : null}
          </div>
        ) : loading ? (
          <div className="grid min-h-48 place-items-center px-6 text-sm text-[#6d7680]">
            加载中...
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
