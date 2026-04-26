"use client"

import {
  ArrowDown,
  ArrowUp,
  Heading2,
  List,
  Minus,
  Pilcrow,
  Trash2,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type {
  AnnouncementBlock,
  AnnouncementContent,
  AnnouncementInline,
} from "@/types/announcement"

function textInline(text: string): AnnouncementInline {
  return {
    type: "text",
    text,
  }
}

function inlineText(items: AnnouncementInline[]) {
  return items.map((item) => item.text).join("")
}

function paragraphBlock(text = ""): AnnouncementBlock {
  return {
    type: "paragraph",
    children: text ? [textInline(text)] : [],
  }
}

function headingBlock(text = ""): AnnouncementBlock {
  return {
    type: "heading",
    level: 2,
    children: text ? [textInline(text)] : [],
  }
}

function listBlock(text = ""): AnnouncementBlock {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)

  return {
    type: "list",
    items: lines.map((line) => [textInline(line)]),
  }
}

function dividerBlock(): AnnouncementBlock {
  return { type: "divider" }
}

function listText(block: Extract<AnnouncementBlock, { type: "list" }>) {
  return block.items.map((item) => inlineText(item)).join("\n")
}

function normalizeContent(value: AnnouncementContent): AnnouncementContent {
  return {
    version: 1,
    blocks: value.blocks.length > 0 ? value.blocks : [paragraphBlock()],
  }
}

export function AnnouncementContentEditor({
  value,
  onChange,
}: {
  value: AnnouncementContent
  onChange: (value: AnnouncementContent) => void
}) {
  const content = normalizeContent(value)

  function updateBlocks(blocks: AnnouncementBlock[]) {
    onChange({
      version: 1,
      blocks: blocks.length > 0 ? blocks : [paragraphBlock()],
    })
  }

  function updateBlock(index: number, block: AnnouncementBlock) {
    updateBlocks(
      content.blocks.map((item, itemIndex) => (itemIndex === index ? block : item)),
    )
  }

  function removeBlock(index: number) {
    updateBlocks(content.blocks.filter((_, itemIndex) => itemIndex !== index))
  }

  function moveBlock(index: number, direction: -1 | 1) {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= content.blocks.length) return

    const next = [...content.blocks]
    const [item] = next.splice(index, 1)
    next.splice(targetIndex, 0, item)
    updateBlocks(next)
  }

  function appendBlock(block: AnnouncementBlock) {
    updateBlocks([...content.blocks, block])
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => appendBlock(paragraphBlock())}
        >
          <Pilcrow className="h-4 w-4" />
          段落
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => appendBlock(headingBlock())}
        >
          <Heading2 className="h-4 w-4" />
          小标题
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => appendBlock(listBlock())}
        >
          <List className="h-4 w-4" />
          列表
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => appendBlock(dividerBlock())}
        >
          <Minus className="h-4 w-4" />
          分隔线
        </Button>
      </div>

      <div className="space-y-3">
        {content.blocks.map((block, index) => (
          <div
            key={index}
            className="rounded-lg border border-border bg-background p-3"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <Label className="text-xs text-muted-foreground">
                {block.type === "paragraph"
                  ? "段落"
                  : block.type === "heading"
                    ? "小标题"
                    : block.type === "list"
                      ? "列表"
                      : "分隔线"}
              </Label>
              <div className="flex gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  disabled={index === 0}
                  onClick={() => moveBlock(index, -1)}
                  aria-label="上移"
                >
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8"
                  disabled={index === content.blocks.length - 1}
                  onClick={() => moveBlock(index, 1)}
                  aria-label="下移"
                >
                  <ArrowDown className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                  onClick={() => removeBlock(index)}
                  aria-label="删除"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {block.type === "paragraph" ? (
              <Textarea
                rows={3}
                placeholder="输入公告段落内容"
                value={inlineText(block.children)}
                onChange={(event) =>
                  updateBlock(index, paragraphBlock(event.target.value))
                }
              />
            ) : null}

            {block.type === "heading" ? (
              <Input
                placeholder="输入小标题"
                value={inlineText(block.children)}
                onChange={(event) =>
                  updateBlock(index, headingBlock(event.target.value))
                }
              />
            ) : null}

            {block.type === "list" ? (
              <Textarea
                rows={4}
                placeholder="每行一条列表内容"
                value={listText(block)}
                onChange={(event) =>
                  updateBlock(index, listBlock(event.target.value))
                }
              />
            ) : null}

            {block.type === "divider" ? (
              <div className="border-t border-border py-2" />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )
}
