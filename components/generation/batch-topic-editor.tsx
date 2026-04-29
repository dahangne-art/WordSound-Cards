"use client"

import { useEffect, useRef, useState } from "react"
import { AlertCircle, ChevronDown, ChevronUp, GripVertical, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { STYLE_OPTIONS } from "@/lib/data"
import { BATCH_MAX_TOPICS, BATCH_MIN_TOPICS } from "@/lib/packages"
import type { CardStyle, ImageProvider } from "@/types/generator"

export const BATCH_TOPIC_MAX_LENGTH = 2000

export type ParsedBatchTopic = {
  raw: string
  topic: string
  line: number
  tooLong: boolean
  duplicate: boolean
}

export type BatchTopicDraft = ParsedBatchTopic & {
  id: string
  style: CardStyle
  provider: ImageProvider
}

export function normalizeBatchTopicLine(input: string) {
  return input
    .replace(/^\s*(?:[-*·•]\s*|\d+[.)、]\s*)/, "")
    .replace(/\s+/g, " ")
    .trim()
}

export function parseBatchTopics(input: string): ParsedBatchTopic[] {
  const parsed = input
    .split(/\r?\n/g)
    .map((raw, index) => ({
      raw,
      topic: normalizeBatchTopicLine(raw),
      line: index + 1,
    }))
    .filter((item) => item.topic)

  const counts = new Map<string, number>()
  for (const item of parsed) {
    counts.set(item.topic, (counts.get(item.topic) ?? 0) + 1)
  }

  return parsed.map((item) => ({
    ...item,
    tooLong: Array.from(item.topic).length > BATCH_TOPIC_MAX_LENGTH,
    duplicate: (counts.get(item.topic) ?? 0) > 1,
  }))
}

export function getBatchTopicValidation(
  parsed: ParsedBatchTopic[],
  maxTopics = BATCH_MAX_TOPICS,
  variantCount?: number,
) {
  const tooLong = parsed.find((item) => item.tooLong)
  if (tooLong) {
    return `第 ${tooLong.line} 行过长，最多 ${BATCH_TOPIC_MAX_LENGTH} 个字符`
  }

  if (parsed.length > maxTopics) {
    return variantCount
      ? `当前选择 ${variantCount}x，一次最多支持 ${maxTopics} 个主题`
      : `当前选择下一次最多支持 ${maxTopics} 个主题`
  }

  if (parsed.length > 0 && parsed.length < BATCH_MIN_TOPICS) {
    return `批量生成至少需要 ${BATCH_MIN_TOPICS} 个主题`
  }

  return null
}

export function BatchTopicEditor({
  value,
  onChange,
  disabled,
  items,
  onItemStyleChange,
  onMoveItem,
  onDragItem,
  onRemoveItem,
  maxTopics,
  variantCount,
}: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  items?: BatchTopicDraft[]
  onItemStyleChange?: (id: string, style: CardStyle) => void
  onMoveItem?: (index: number, direction: -1 | 1) => void
  onDragItem?: (fromIndex: number, toIndex: number) => void
  onRemoveItem?: (index: number) => void
  maxTopics?: number
  variantCount?: number
}) {
  const parsed = parseBatchTopics(value)
  const duplicateCount = parsed.filter((item) => item.duplicate).length
  const validation = getBatchTopicValidation(parsed, maxTopics, variantCount)
  const visibleItems = items ?? []
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingValue, setEditingValue] = useState("")
  const editingInputRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (!editingId) return
    editingInputRef.current?.focus()
    editingInputRef.current?.select()
  }, [editingId])

  function startEditing(item: BatchTopicDraft) {
    if (disabled) return
    setEditingId(item.id)
    setEditingValue(item.topic)
  }

  function cancelEditing() {
    setEditingId(null)
    setEditingValue("")
  }

  function commitEditing(item: BatchTopicDraft) {
    const nextTopic = normalizeBatchTopicLine(editingValue)
    if (!nextTopic || nextTopic === item.topic) {
      cancelEditing()
      return
    }

    const lines = value.split(/\r?\n/g)
    lines[item.line - 1] = nextTopic
    onChange(lines.join("\n"))
    cancelEditing()
  }

  return (
    <div className="space-y-2">
      <Textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={"一行一个主题，例如：\n机场候机厅\n厨房用具\n水族馆常见动物\n高铁列车里的设施"}
        rows={6}
        disabled={disabled}
        className="min-h-40 resize-y border-0 bg-transparent px-3 py-2 text-base shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
      />
      {validation || duplicateCount > 0 ? (
        <div className="flex flex-wrap items-center gap-2 px-2 text-xs text-muted-foreground">
          {validation ? (
            <span className="inline-flex items-center gap-1 text-destructive">
              <AlertCircle className="h-3.5 w-3.5" />
              {validation}
            </span>
          ) : null}
          {!validation && duplicateCount > 0 ? (
            <span>检测到 {duplicateCount} 个重复主题，系统会按输入顺序保留。</span>
          ) : null}
        </div>
      ) : null}

      {visibleItems.length > 0 ? (
        <div className="space-y-2 px-1 pb-2">
          {visibleItems.map((item, index) => (
            <div
              key={item.id}
              draggable={!disabled}
              onDragStart={(event) => {
                event.dataTransfer.setData("text/plain", String(index))
                event.dataTransfer.effectAllowed = "move"
              }}
              onDragOver={(event) => {
                if (!disabled) {
                  event.preventDefault()
                }
              }}
              onDrop={(event) => {
                if (disabled) return
                event.preventDefault()
                const fromIndex = Number(event.dataTransfer.getData("text/plain"))
                if (Number.isFinite(fromIndex) && fromIndex !== index) {
                  onDragItem?.(fromIndex, index)
                }
              }}
              className="grid gap-2 rounded-lg border border-border bg-background p-2 md:grid-cols-[auto_minmax(0,1fr)_9.5rem_auto]"
            >
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <GripVertical className="h-4 w-4" />
                <span className="w-6 text-right tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
              </div>
              <div className="min-w-0">
                {editingId === item.id ? (
                  <Textarea
                    ref={editingInputRef}
                    value={editingValue}
                    onChange={(event) => setEditingValue(event.target.value)}
                    onBlur={() => commitEditing(item)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.preventDefault()
                        cancelEditing()
                      }
                      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                        event.preventDefault()
                        commitEditing(item)
                      }
                    }}
                    rows={2}
                    className="min-h-0 resize-none rounded-md border-border bg-card px-2 py-1 text-sm font-medium leading-5 shadow-none focus-visible:ring-1"
                  />
                ) : (
                  <button
                    type="button"
                    disabled={disabled}
                    onDoubleClick={() => startEditing(item)}
                    className="line-clamp-2 w-full cursor-text break-words text-left text-sm font-medium leading-5 disabled:cursor-default"
                    title={item.topic}
                  >
                    {item.topic}
                  </button>
                )}
                <div className="mt-0.5 flex flex-wrap gap-2 text-xs text-muted-foreground">
                  {item.duplicate ? <span>重复主题</span> : null}
                  {item.tooLong ? (
                    <span className="text-destructive">超过长度限制</span>
                  ) : null}
                </div>
              </div>
              <Select
                value={item.style}
                onValueChange={(value) =>
                  onItemStyleChange?.(item.id, value as CardStyle)
                }
                disabled={disabled}
              >
                <SelectTrigger
                  size="sm"
                  className="h-8 rounded-md bg-card text-xs"
                  aria-label={`${item.topic} 的风格`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STYLE_OPTIONS.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  disabled={disabled || index === 0}
                  onClick={() => onMoveItem?.(index, -1)}
                  aria-label="上移"
                >
                  <ChevronUp className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  disabled={disabled || index === visibleItems.length - 1}
                  onClick={() => onMoveItem?.(index, 1)}
                  aria-label="下移"
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                  disabled={disabled}
                  onClick={() => onRemoveItem?.(index)}
                  aria-label={`删除 ${item.topic}`}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
