"use client"

import { Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { PromptGalleryCategoryPayload } from "@/types/prompt-gallery"

export function PromptGalleryFilters({
  query,
  category,
  categories,
  onQueryChange,
  onCategoryChange,
}: {
  query: string
  category: string
  categories: PromptGalleryCategoryPayload[]
  onQueryChange: (value: string) => void
  onCategoryChange: (value: string) => void
}) {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <h2 className="font-serif text-2xl font-semibold tracking-normal text-[#102a36] sm:text-[1.7rem]">
          提示词灵感图库
        </h2>
        <p className="mt-1 text-sm leading-5 text-[#6d7680]">
          看图学 prompt，挑一个方向直接开始生成。
        </p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f909b]" />
          <Input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="搜索标题或提示词"
            className="h-9 rounded-full border-[#d8ebf4] bg-white/78 pl-9 shadow-none sm:w-60"
          />
        </div>
        <Select value={category || "all"} onValueChange={onCategoryChange}>
          <SelectTrigger className="h-9 rounded-full border-[#d8ebf4] bg-white/78 shadow-none sm:w-40">
            <SelectValue placeholder="分类" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部分类</SelectItem>
            {categories.map((item) => (
              <SelectItem key={item.slug} value={item.slug}>
                {item.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(query || category) ? (
          <Button
            type="button"
            variant="ghost"
            className="h-9 rounded-full px-3 text-xs text-[#60717b]"
            onClick={() => {
              onQueryChange("")
              onCategoryChange("all")
            }}
          >
            清除
          </Button>
        ) : null}
      </div>
    </div>
  )
}
