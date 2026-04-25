"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  RefreshCw,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { GenerationPreviewImage } from "@/components/generation-preview-image"
import {
  BATCH_MAX_TOPICS,
  BatchTopicEditor,
  type BatchTopicDraft,
  getBatchTopicValidation,
  parseBatchTopics,
} from "@/components/generation/batch-topic-editor"
import { BatchWatermarkRow } from "@/components/generation/batch-watermark-row"
import { BatchResultPanel } from "@/components/generation/batch-result-panel"
import { BatchSummaryBar } from "@/components/generation/batch-summary-bar"
import {
  createWorkbenchRequestId,
  useBatchGeneration,
} from "@/components/generation/use-batch-generation"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ApiError, apiFetch } from "@/lib/api-client"
import { getGenerationAssetUrl } from "@/lib/generation-assets"
import { cn } from "@/lib/utils"
import {
  DEFAULT_IMAGE_ASPECT_RATIO,
  DEFAULT_STYLE,
  IMAGE_ASPECT_RATIO_OPTIONS,
  type ImageAspectRatioOption,
  STYLE_OPTIONS,
} from "@/lib/data"
import {
  DEFAULT_IMAGE_PROVIDER,
  getGenerationCost,
} from "@/lib/packages"
import { useAuth } from "@/lib/auth-context"
import {
  isImageAspectRatio,
  type CardStyle,
  type GenerationBatchCreateItem,
  type ImageAspectRatio,
  type ImageProvider,
} from "@/types/generator"
import type { User } from "@/types/user"

type Stage = "idle" | "expanding" | "drawing" | "done" | "error"
type WorkbenchMode = "single" | "batch"

type GenerationRequest = {
  topic: string
  style: CardStyle
  provider: ImageProvider
  aspectRatio: ImageAspectRatio
}

type BatchGenerationRequest = {
  items: GenerationBatchCreateItem[]
  style: CardStyle
  provider: ImageProvider
  aspectRatio: ImageAspectRatio
  watermarkEnabled: boolean
}

const GENERATION_POLL_INTERVAL_MS = 5000

const DEMO_IMAGES = [
  {
    src: "/samples/aquarium.png",
    caption: "水族馆 · Aquarium",
  },
  {
    src: "/samples/train.png",
    caption: "高铁列车 · High-speed Train",
  },
]

function createBatchDraftId(index: number, topic: string) {
  return `${Date.now()}-${index}-${topic.slice(0, 12)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`
}

function getAspectRatioOption(value: ImageAspectRatio) {
  return (
    IMAGE_ASPECT_RATIO_OPTIONS.find((option) => option.id === value) ??
    IMAGE_ASPECT_RATIO_OPTIONS[0]
  )
}

function AspectRatioPreview({ option }: { option: ImageAspectRatioOption }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 rounded-[3px] border border-current/60 bg-current/10"
      style={{
        width: option.preview.width,
        height: option.preview.height,
      }}
    />
  )
}

function hasActiveVip(user: User) {
  if (user.vipTier !== "vip" && user.vipTier !== "super") return false
  if (!user.vipExpireAt) return false
  return new Date(user.vipExpireAt).getTime() > Date.now()
}

function canUseBatchWatermark(user: User | null) {
  return Boolean(user && hasActiveVip(user) && user.watermark.logoUrl)
}

function getDefaultBatchWatermarkEnabled(user: User | null) {
  return Boolean(
    user &&
      user.watermark.enabled &&
      user.watermark.logoUrl &&
      hasActiveVip(user),
  )
}

export function Workbench() {
  const router = useRouter()
  const { user, balance, ready, refresh, refreshAccount, refreshGenerations } =
    useAuth()

  const [input, setInput] = useState("")
  const [mode, setMode] = useState<WorkbenchMode>("single")
  const [batchInput, setBatchInput] = useState("")
  const [batchTopicDrafts, setBatchTopicDrafts] = useState<BatchTopicDraft[]>([])
  const [batchWatermarkEnabled, setBatchWatermarkEnabled] = useState(false)
  const [style, setStyle] = useState<CardStyle>(DEFAULT_STYLE)
  const [provider, setProvider] = useState<ImageProvider>(DEFAULT_IMAGE_PROVIDER)
  const [aspectRatio, setAspectRatio] = useState<ImageAspectRatio>(
    DEFAULT_IMAGE_ASPECT_RATIO,
  )
  const [stage, setStage] = useState<Stage>("idle")
  const [originalImageUrl, setOriginalImageUrl] = useState<string | null>(null)
  const [resultGenerationNo, setResultGenerationNo] = useState<string | null>(null)
  const [resultTitle, setResultTitle] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [demoIndex, setDemoIndex] = useState(0)
  const [generationNoticeOpen, setGenerationNoticeOpen] = useState(false)
  const [pendingGenerationRequest, setPendingGenerationRequest] =
    useState<GenerationRequest | null>(null)
  const [pendingBatchRequest, setPendingBatchRequest] =
    useState<BatchGenerationRequest | null>(null)

  const handleBatchSessionExpired = useCallback(() => {
    setError("登录状态已失效，请重新登录")
    router.push("/login?next=/")
  }, [router])

  const refreshBatchContext = useCallback(async () => {
    await refreshAccount()
  }, [refreshAccount])

  const {
    batch,
    batchError,
    workbenchSessionId,
    creatingBatch,
    retryingBatch,
    downloadingBatch,
    exportingBatch,
    createBatch,
    saveDraft,
    loadDraft,
    downloadAllCompleted,
    retryFailedItems,
    exportZip,
  } = useBatchGeneration({
    userId: user?.id,
    watermarkVersion: user?.watermark.version,
    onSessionExpired: handleBatchSessionExpired,
    onRefresh: refreshBatchContext,
  })

  const busy = stage === "expanding" || stage === "drawing"
  const batchBusy = creatingBatch
  const hasResult = stage === "done" && !!resultGenerationNo
  const generationCost = getGenerationCost(provider)
  const insufficient = ready && !!user && balance < generationCost
  const parsedBatchTopics = useMemo(
    () => parseBatchTopics(batchInput),
    [batchInput],
  )
  const validBatchTopics = useMemo(
    () => batchTopicDrafts.filter((item) => !item.tooLong),
    [batchTopicDrafts],
  )
  const batchValidation = getBatchTopicValidation(parsedBatchTopics)
  const batchCost = validBatchTopics.reduce(
    (sum, item) => sum + getGenerationCost(item.provider),
    0,
  )
  const batchInsufficient =
    ready && !!user && validBatchTopics.length > 0 && balance < batchCost
  const canSubmitBatch =
    validBatchTopics.length >= 2 &&
    validBatchTopics.length <= BATCH_MAX_TOPICS &&
    !batchValidation &&
    !batchInsufficient &&
    !batchBusy
  const canUseWatermark = canUseBatchWatermark(user)
  const resultImageUrl =
    resultGenerationNo && user
      ? getGenerationAssetUrl(
          resultGenerationNo,
          "preview",
          user.watermark.version,
        )
      : null
  const resultDownloadUrl =
    resultGenerationNo && user
      ? getGenerationAssetUrl(
          resultGenerationNo,
          "download",
          user.watermark.version,
        )
      : null
  const selectedAspectRatioOption = getAspectRatioOption(aspectRatio)

  useEffect(() => {
    if (hasResult || busy) return
    const timer = window.setInterval(() => {
      setDemoIndex((index) => (index + 1) % DEMO_IMAGES.length)
    }, 5000)

    return () => {
      window.clearInterval(timer)
    }
  }, [busy, hasResult])

  useEffect(() => {
    if (!user) return
    const draft = loadDraft()
    if (!draft) {
      setBatchWatermarkEnabled(getDefaultBatchWatermarkEnabled(user))
      return
    }

    setMode(draft.mode)
    setInput(draft.singleInput)
    setBatchInput(draft.batchInput)
    if (draft.batchItems?.length) {
      const parsed = parseBatchTopics(draft.batchItems.map((item) => item.topic).join("\n"))
      setBatchTopicDrafts(
        parsed.map((item, index) => ({
          ...item,
          id: createBatchDraftId(index, item.topic),
          style: draft.batchItems?.[index]?.style ?? draft.style,
          provider: draft.batchItems?.[index]?.provider ?? draft.provider,
        })),
      )
    }
    setStyle(draft.style)
    setProvider(draft.provider)
    setAspectRatio(
      isImageAspectRatio(draft.aspectRatio)
        ? draft.aspectRatio
        : DEFAULT_IMAGE_ASPECT_RATIO,
    )
    setBatchWatermarkEnabled(
      Boolean(draft.batchWatermarkEnabled) && canUseBatchWatermark(user),
    )
  }, [loadDraft, user?.id])

  useEffect(() => {
    if (!canUseWatermark && batchWatermarkEnabled) {
      setBatchWatermarkEnabled(false)
    }
  }, [batchWatermarkEnabled, canUseWatermark])

  useEffect(() => {
    setBatchTopicDrafts((current) =>
      parsedBatchTopics.map((item, index) => {
        const previous = current[index]
        if (previous?.topic === item.topic) {
          return {
            ...item,
            id: previous.id,
            style: previous.style,
            provider: previous.provider,
          }
        }

        return {
          ...item,
          id: createBatchDraftId(index, item.topic),
          style,
          provider,
        }
      }),
    )
  }, [parsedBatchTopics, provider, style])

  useEffect(() => {
    if (!user) return
    const timer = window.setTimeout(() => {
      saveDraft({
        mode,
        singleInput: input,
        batchInput,
        batchItems: batchTopicDrafts.map((item) => ({
          topic: item.topic,
          style: item.style,
          provider: item.provider,
        })),
        style,
        provider,
        aspectRatio,
        batchWatermarkEnabled,
      })
    }, 500)

    return () => {
      window.clearTimeout(timer)
    }
  }, [
    batchInput,
    batchTopicDrafts,
    batchWatermarkEnabled,
    aspectRatio,
    input,
    mode,
    provider,
    saveDraft,
    style,
    user?.id,
  ])

  function updateBatchItemStyle(id: string, nextStyle: CardStyle) {
    setBatchTopicDrafts((items) =>
      items.map((item) =>
        item.id === id
          ? {
              ...item,
              style: nextStyle,
            }
          : item,
      ),
    )
  }

  function reorderBatchItems(fromIndex: number, toIndex: number) {
    setBatchTopicDrafts((items) => {
      if (
        fromIndex < 0 ||
        fromIndex >= items.length ||
        toIndex < 0 ||
        toIndex >= items.length
      ) {
        return items
      }

      const next = [...items]
      const [moved] = next.splice(fromIndex, 1)
      if (!moved) return items
      next.splice(toIndex, 0, moved)
      setBatchInput(next.map((item) => item.topic).join("\n"))
      return next
    })
  }

  function moveBatchItem(index: number, direction: -1 | 1) {
    reorderBatchItems(index, index + direction)
  }

  function removeBatchItem(index: number) {
    setBatchTopicDrafts((items) => {
      if (index < 0 || index >= items.length) {
        return items
      }

      const next = items.filter((_, itemIndex) => itemIndex !== index)
      setBatchInput(next.map((item) => item.topic).join("\n"))
      return next
    })
  }

  function requestGeneration(
    overrideInput?: string,
    overrideStyle?: CardStyle,
    overrideProvider?: ImageProvider,
    overrideAspectRatio?: ImageAspectRatio,
  ) {
    const topic = (overrideInput ?? input).trim()
    const currentStyle = overrideStyle ?? style
    const currentProvider = overrideProvider ?? provider
    const currentAspectRatio = overrideAspectRatio ?? aspectRatio
    const currentCost = getGenerationCost(currentProvider)

    if (!topic || busy) return

    if (!user) {
      router.push("/login?next=/")
      return
    }

    if (balance < currentCost) {
      setError(`余额不足，本次生成需要 ${currentCost} credits`)
      return
    }

    setError(null)
    setPendingGenerationRequest({
      topic,
      style: currentStyle,
      provider: currentProvider,
      aspectRatio: currentAspectRatio,
    })
    setGenerationNoticeOpen(true)
  }

  function requestBatchGeneration() {
    if (batchBusy) return

    if (!user) {
      router.push("/login?next=/")
      return
    }

    if (batchValidation) {
      setError(batchValidation)
      return
    }

    if (validBatchTopics.length < 2) {
      setError("批量生成至少需要 2 个主题")
      return
    }

    if (balance < batchCost) {
      setError(`余额不足，本次批量生成需要 ${batchCost} credits`)
      return
    }

    setError(null)
    setPendingBatchRequest({
      items: validBatchTopics.map((item) => ({
        topic: item.topic,
        style: item.style,
        provider: item.provider,
      })),
      style,
      provider,
      aspectRatio,
      watermarkEnabled: batchWatermarkEnabled && canUseWatermark,
    })
    setGenerationNoticeOpen(true)
  }

  function handleConfirmGenerationNotice() {
    const request = pendingGenerationRequest
    const batchRequest = pendingBatchRequest
    setGenerationNoticeOpen(false)
    setPendingGenerationRequest(null)
    setPendingBatchRequest(null)

    if (request) {
      void run(request)
      return
    }

    if (batchRequest) {
      void runBatch(batchRequest)
    }
  }

  async function runBatch(request: BatchGenerationRequest) {
    try {
      await createBatch(request)
      setMode("batch")
      setBatchInput("")
      setBatchTopicDrafts([])
      setError(null)
    } catch (err) {
      console.error("[workbench] batch generation error:", err)
      setError(err instanceof Error ? err.message : "批量生成失败，请稍后重试")
    }
  }

  async function run(request?: GenerationRequest) {
    const topic = request?.topic ?? input.trim()
    const currentStyle = request?.style ?? style
    const currentProvider = request?.provider ?? provider
    const currentAspectRatio = request?.aspectRatio ?? aspectRatio
    const currentCost = getGenerationCost(currentProvider)

    if (!topic || busy) return

    if (!user) {
      router.push("/login?next=/")
      return
    }

    if (balance < currentCost) {
      setError(`余额不足，本次生成需要 ${currentCost} credits`)
      return
    }

    setError(null)
    setStage("expanding")
    setOriginalImageUrl(null)
    setResultGenerationNo(null)
    setResultTitle(null)

    try {
      setStage("drawing")
      const data = await apiFetch<{
        generation: {
          generationNo?: string
          topic: string
          style: string
          provider?: ImageProvider
          imageUrl: string | null
          cost: number
          status: string
          errorMessage?: string | null
        }
      }>("/api/generations", {
        method: "POST",
        body: JSON.stringify({
          topic,
          style: currentStyle,
          aspectRatio: currentAspectRatio,
          requestId: createWorkbenchRequestId(workbenchSessionId),
        }),
      })

      if (!data.generation.generationNo) {
        throw new Error("生成任务创建失败，请稍后重试")
      }

      setResultGenerationNo(data.generation.generationNo)
      setResultTitle(data.generation.topic)
      await Promise.allSettled([refresh(), refreshGenerations()])

      if (data.generation.status === "success" && data.generation.imageUrl) {
        setOriginalImageUrl(data.generation.imageUrl)
        setStage("done")
        await Promise.allSettled([refresh(), refreshGenerations()])
        return
      }

      const finalGeneration = await waitForGeneration(data.generation.generationNo)
      setOriginalImageUrl(finalGeneration.imageUrl)
      setResultGenerationNo(finalGeneration.generationNo ?? data.generation.generationNo)
      setResultTitle(finalGeneration.topic)
      setStage("done")
      await Promise.allSettled([refresh(), refreshGenerations()])
    } catch (err) {
      console.error("[workbench] generation error:", err)
      const sessionExpired = err instanceof ApiError && err.status === 401
      setError(
        sessionExpired
          ? "登录状态已失效，请重新登录"
          : err instanceof Error
            ? err.message
            : "生成失败，请稍后重试",
      )
      setStage("error")
      await Promise.allSettled([refresh(), refreshGenerations()])

      if (sessionExpired) {
        router.push("/login?next=/")
      }
    }
  }

  async function waitForGeneration(generationNo: string) {
    for (;;) {
      await new Promise((resolve) =>
        window.setTimeout(resolve, GENERATION_POLL_INTERVAL_MS),
      )

      const data = await apiFetch<{
        generation: {
          generationNo?: string
          topic: string
          imageUrl: string | null
          status: string
          errorMessage?: string | null
        }
      }>(`/api/generations/${generationNo}`)

      if (data.generation.status === "success" && data.generation.imageUrl) {
        return data.generation
      }

      if (data.generation.status === "failed") {
        throw new Error(data.generation.errorMessage || "生成失败，请稍后重试")
      }
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (mode === "batch") {
      requestBatchGeneration()
      return
    }
    requestGeneration()
  }

  function handleDownload() {
    if (!resultDownloadUrl) return
    const link = document.createElement("a")
    link.href = resultDownloadUrl
    link.download = `${resultTitle ?? "vocab-card"}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const stageLabel =
    stage === "expanding"
      ? "正在整理场景与词汇…"
      : stage === "drawing"
        ? "正在绘制卡片…"
        : null

  return (
    <section className="mx-auto max-w-4xl px-6 pb-20 pt-12">
      <AlertDialog
        open={generationNoticeOpen}
        onOpenChange={(open) => {
          setGenerationNoticeOpen(open)
          if (!open) {
            setPendingGenerationRequest(null)
            setPendingBatchRequest(null)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingBatchRequest
                ? `确认生成 ${pendingBatchRequest.items.length} 张图片`
                : "生成图片需要一些时间"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingBatchRequest
                ? `本次将消耗 ${pendingBatchRequest.items.reduce((sum, item) => sum + getGenerationCost(item.provider ?? pendingBatchRequest.provider), 0)} credits。图片会依次生成，页面会自动更新进度。部分图片失败时会自动退回对应 credits。机构水印：${pendingBatchRequest.watermarkEnabled ? "已添加" : "不添加"}。`
                : "使用智能生成线路生成图片时，通常会有 40-120 秒的加载时间。时间超出预期属于正常现象，请老师们耐心等待。确认后页面会持续等待，直到生成成功或后端返回失败。"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction
              className="w-full sm:w-auto"
              onClick={handleConfirmGenerationNotice}
            >
              {pendingBatchRequest ? "开始生成" : "我已知晓"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="flex flex-col items-center text-center">
        <h1 className="font-serif text-5xl font-semibold tracking-tight text-balance lg:text-6xl">
          一句话生成单词卡片
        </h1>
        <p className="mt-4 max-w-lg text-pretty text-muted-foreground">
          输入一个主题或一组单词，自动生成教学插画。
        </p>

        <form onSubmit={handleSubmit} className="mt-8 w-full max-w-2xl">
          <Tabs
            value={mode}
            onValueChange={(value) => setMode(value as WorkbenchMode)}
            className="mb-3 items-center"
          >
            <TabsList className="rounded-full">
              <TabsTrigger value="single" className="rounded-full px-4">
                单张生成
              </TabsTrigger>
              <TabsTrigger value="batch" className="rounded-full px-4">
                批量生成
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="rounded-2xl border border-border bg-card p-2 shadow-sm focus-within:ring-2 focus-within:ring-ring">
            {mode === "single" ? (
              <Textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="例如：机场候机厅的常见设施"
                rows={2}
                disabled={busy}
                className="resize-none border-0 bg-transparent px-3 py-2 text-base shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault()
                    requestGeneration()
                  }
                }}
              />
            ) : (
              <BatchTopicEditor
                value={batchInput}
                onChange={setBatchInput}
                disabled={batchBusy}
                items={batchTopicDrafts}
                onItemStyleChange={updateBatchItemStyle}
                onMoveItem={moveBatchItem}
                onDragItem={reorderBatchItems}
                onRemoveItem={removeBatchItem}
              />
            )}

            <div className="px-2 py-2">
              {mode === "batch" ? (
                <BatchWatermarkRow
                  user={user}
                  ready={ready}
                  checked={batchWatermarkEnabled}
                  disabled={batchBusy}
                  onCheckedChange={setBatchWatermarkEnabled}
                />
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={style}
                    onValueChange={(value) => setStyle(value as CardStyle)}
                    disabled={busy || batchBusy}
                  >
                    <SelectTrigger
                      size="sm"
                      className="h-9 rounded-full border-border bg-secondary/40 px-3 text-xs shadow-none sm:text-sm"
                      aria-label="选择风格"
                    >
                      <SelectValue placeholder="选择风格" />
                    </SelectTrigger>
                    <SelectContent className="rounded-2xl border-border p-1 shadow-lg">
                      {STYLE_OPTIONS.map((item) => (
                        <SelectItem
                          key={item.id}
                          value={item.id}
                          className="rounded-xl px-3 py-2"
                        >
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select
                    value={aspectRatio}
                    onValueChange={(value) =>
                      setAspectRatio(value as ImageAspectRatio)
                    }
                    disabled={busy || batchBusy}
                  >
                    <SelectTrigger
                      size="sm"
                      className="h-9 min-w-[7.75rem] rounded-full border-border bg-secondary/40 px-3 text-xs shadow-none sm:text-sm"
                      aria-label="选择图片比例"
                    >
                      <span
                        data-slot="select-value"
                        className="flex items-center gap-2"
                      >
                        <AspectRatioPreview option={selectedAspectRatioOption} />
                        <span>{selectedAspectRatioOption.label}</span>
                      </span>
                    </SelectTrigger>
                    <SelectContent className="rounded-2xl border-border p-1 shadow-lg">
                      {IMAGE_ASPECT_RATIO_OPTIONS.map((option) => (
                        <SelectItem
                          key={option.id}
                          value={option.id}
                          textValue={option.label}
                          className="rounded-xl px-3 py-2"
                        >
                          <span className="flex items-center gap-2">
                            <AspectRatioPreview option={option} />
                            <span>{option.label}</span>
                            <span className="text-xs text-muted-foreground">
                              {option.hint}
                            </span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="submit"
                    disabled={
                      mode === "batch"
                        ? !canSubmitBatch
                        : busy || !input.trim()
                    }
                    size="sm"
                    className="h-9 rounded-full px-4"
                  >
                    {mode === "batch" ? (
                      creatingBatch ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          创建中
                        </>
                      ) : (
                        <>
                          生成 {validBatchTopics.length || ""} 张
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )
                    ) : busy ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        生成中
                      </>
                    ) : (
                      <>
                        生成
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </form>

        <p className="mt-4 text-xs text-muted-foreground/70">
          {mode === "batch"
            ? "一行一个主题，适合一次准备一组教学插画。"
            : "试试输入：机场候机厅 / 厨房用具 / 水族馆 / 高铁列车"}
        </p>

        {mode === "batch" ? (
          <BatchSummaryBar
            count={validBatchTopics.length}
            cost={batchCost}
            balance={balance}
            ready={ready}
            signedIn={!!user}
            invalidMessage={batchValidation}
          />
        ) : ready && user ? (
          <p className="mt-2 text-xs text-muted-foreground/70">
            当前余额 <span className="tabular-nums">{balance}</span> credits ·
            智能线路 · {generationCost} credits / 次
          </p>
        ) : null}

        {mode === "single" && insufficient ? (
          <div className="mt-3 flex items-center gap-2 rounded-full border border-border bg-card px-4 py-1.5 text-xs">
            <span className="text-destructive">余额不足</span>
            <span className="text-muted-foreground">
              本次生成需要 {generationCost} credits
            </span>
            <Link
              href="/dashboard/recharge"
              className="font-medium underline underline-offset-2 hover:text-foreground"
            >
              去充值 →
            </Link>
          </div>
        ) : null}

        {error || batchError ? (
          <p className="mt-4 text-sm text-destructive">{error || batchError}</p>
        ) : null}
      </div>

      <div className="mt-14">
        {batch ? (
          <BatchResultPanel
            batch={batch}
            watermarkVersion={user?.watermark.version}
            downloading={downloadingBatch}
            retrying={retryingBatch}
            exporting={exportingBatch}
            onDownloadAll={downloadAllCompleted}
            onRetryFailed={retryFailedItems}
            onExportZip={exportZip}
          />
        ) : (
          <>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-medium text-muted-foreground">
                {hasResult ? "你的单词卡片" : "示例效果"}
              </h2>
              {!hasResult && !busy ? (
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    {DEMO_IMAGES.map((_, index) => (
                      <button
                        key={index}
                        type="button"
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          demoIndex === index ? "bg-foreground" : "bg-border",
                        )}
                        onClick={() => setDemoIndex(index)}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rounded-full"
                      onClick={() =>
                        setDemoIndex(
                          (index) =>
                            (index - 1 + DEMO_IMAGES.length) %
                            DEMO_IMAGES.length,
                        )
                      }
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rounded-full"
                      onClick={() =>
                        setDemoIndex(
                          (index) => (index + 1) % DEMO_IMAGES.length,
                        )
                      }
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
              <div className="relative aspect-[16/9] bg-secondary">
                {hasResult ? (
                  <GenerationPreviewImage
                    assetUrl={resultImageUrl}
                    fallbackSrc={originalImageUrl}
                    alt="生成结果"
                    className="object-contain"
                  />
                ) : (
                  <Image
                    src={DEMO_IMAGES[demoIndex]!.src}
                    alt={DEMO_IMAGES[demoIndex]!.caption}
                    fill
                    className="object-cover"
                    priority
                  />
                )}

                {busy ? (
                  <div className="absolute inset-0 grid place-items-center bg-background/65 backdrop-blur-sm">
                    <div className="flex flex-col items-center gap-3 text-center">
                      <Loader2 className="h-7 w-7 animate-spin text-foreground" />
                      <div>
                        <div className="text-sm font-medium text-foreground">
                          {stageLabel}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          这通常需要 40-120 秒，页面会持续等待直到成功或失败。
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">
                    {hasResult
                      ? resultTitle || "生成完成"
                      : DEMO_IMAGES[demoIndex]!.caption}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    {hasResult
                      ? `智能线路 · ${STYLE_OPTIONS.find((item) => item.id === style)?.label ?? style}`
                      : "输入主题后即可生成你自己的教学单词卡片"}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {hasResult ? (
                    <>
                      <Button variant="outline" size="sm" onClick={handleDownload}>
                        <Download className="h-4 w-4" />
                        下载
                      </Button>
                      <Button size="sm" onClick={() => requestGeneration()}>
                        <RefreshCw className="h-4 w-4" />
                        重新生成
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setInput(DEMO_IMAGES[demoIndex]!.caption)}
                    >
                      使用示例主题
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
