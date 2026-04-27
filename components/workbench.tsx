"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Gift,
  Loader2,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  BatchTopicEditor,
  type BatchTopicDraft,
  getBatchTopicValidation,
  parseBatchTopics,
} from "@/components/generation/batch-topic-editor"
import { BatchWatermarkRow } from "@/components/generation/batch-watermark-row"
import { BatchResultPanel } from "@/components/generation/batch-result-panel"
import {
  GenerationQualityFeedbackDialog,
  type FeedbackGenerationPayload,
} from "@/components/generation/generation-quality-feedback-dialog"
import { BatchSummaryBar } from "@/components/generation/batch-summary-bar"
import {
  createWorkbenchRequestId,
  useBatchGeneration,
} from "@/components/generation/use-batch-generation"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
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
import { GenerationVariantPanel } from "@/components/generation/generation-variant-panel"
import type { GenerationVariantPanelItem } from "@/components/generation/generation-variant-types"
import { VariantCountSelect } from "@/components/generation/variant-count-select"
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
  getBatchMaxTopicsForVariantCount,
  getGenerationBatchVariantTotalCost,
  getGenerationVariantOption,
  getGenerationVariantTotalCost,
  getGenerationVariantUnitCosts,
  getGenerationCost,
  toGenerationVariantCount,
  type GenerationVariantCount,
} from "@/lib/packages"
import { useAuth } from "@/lib/auth-context"
import {
  isImageAspectRatio,
  type CardStyle,
  type GenerationBatchCreateItem,
  type GenerationStatus,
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
  variantCount: GenerationVariantCount
  watermarkEnabled: boolean
}

type GenerationResultItem = GenerationVariantPanelItem

type BatchGenerationRequest = {
  items: GenerationBatchCreateItem[]
  style: CardStyle
  provider: ImageProvider
  aspectRatio: ImageAspectRatio
  watermarkEnabled: boolean
  variantCount: GenerationVariantCount
}

const GENERATION_POLL_INTERVAL_MS = 5000
const MODEL_BUSY_FAILURE_MESSAGE =
  "因模型官方使用人数太多失败，非网站因素导致，请稍后再试，十分抱歉"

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

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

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

function isSuccessfulGeneration(item: GenerationResultItem) {
  return item.status === "success" && Boolean(item.imageUrl)
}

function normalizeGenerationStatus(status: string): GenerationStatus {
  if (status === "queued" || status === "processing" || status === "success") {
    return status
  }
  return "failed"
}

function mapGenerationResult(input: {
  id?: string
  generationNo?: string
  variantGroupNo?: string | null
  variantIndex?: number | null
  variantCount?: number | null
  variantTotalCostCredits?: number | null
  topic: string
  style?: string
  provider?: ImageProvider
  imageUrl: string | null
  cost: number
  status: string
  errorMessage?: string | null
  downloadFileName?: string | null
  watermarkEnabled?: boolean
}): GenerationResultItem | null {
  if (!input.generationNo) return null

  return {
    id: input.id,
    generationNo: input.generationNo,
    variantGroupNo: input.variantGroupNo ?? null,
    variantIndex: input.variantIndex ?? null,
    variantCount: input.variantCount ?? null,
    topic: input.topic,
    style: input.style,
    provider: input.provider,
    imageUrl: input.imageUrl,
    cost: input.cost,
    status: normalizeGenerationStatus(input.status),
    errorMessage: input.errorMessage ?? null,
    downloadFileName: input.downloadFileName ?? null,
    watermarkEnabled: Boolean(input.watermarkEnabled),
  }
}

function getQualityRegenerationMessage(
  regenerationIndex: number | undefined,
  didRefund: boolean,
) {
  const index = regenerationIndex ?? 1
  const prefix = didRefund ? "已退回 credits" : "已记录本次反馈"
  return `${prefix}，正在免费重新生成，第 ${index}/5 次。`
}

function hasActiveVip(user: User) {
  if (user.vipTier !== "vip" && user.vipTier !== "super") return false
  if (!user.vipExpireAt) return false
  return new Date(user.vipExpireAt).getTime() > Date.now()
}

function canUseGenerationWatermark(user: User | null) {
  return Boolean(user && hasActiveVip(user) && user.watermark.logoUrl)
}

function getDefaultWatermarkEnabled(user: User | null) {
  return Boolean(
    user &&
      user.watermark.enabled &&
      user.watermark.logoUrl &&
      hasActiveVip(user),
  )
}

function formatWatermarkChoice(enabled: boolean) {
  return `机构水印：${enabled ? "已添加" : "不添加"}。`
}

export function Workbench() {
  const router = useRouter()
  const { user, balance, ready, refresh, refreshAccount, refreshGenerations } =
    useAuth()

  const [input, setInput] = useState("")
  const [mode, setMode] = useState<WorkbenchMode>("single")
  const [batchInput, setBatchInput] = useState("")
  const [batchTopicDrafts, setBatchTopicDrafts] = useState<BatchTopicDraft[]>([])
  const [singleWatermarkEnabled, setSingleWatermarkEnabled] = useState(false)
  const [batchWatermarkEnabled, setBatchWatermarkEnabled] = useState(false)
  const [style, setStyle] = useState<CardStyle>(DEFAULT_STYLE)
  const [provider, setProvider] = useState<ImageProvider>(DEFAULT_IMAGE_PROVIDER)
  const [variantCount, setVariantCount] =
    useState<GenerationVariantCount>(1)
  const [batchVariantCount, setBatchVariantCount] =
    useState<GenerationVariantCount>(1)
  const [aspectRatio, setAspectRatio] = useState<ImageAspectRatio>(
    DEFAULT_IMAGE_ASPECT_RATIO,
  )
  const [stage, setStage] = useState<Stage>("idle")
  const [resultGenerationNo, setResultGenerationNo] = useState<string | null>(null)
  const [resultItems, setResultItems] = useState<GenerationResultItem[]>([])
  const [lastGenerationRequest, setLastGenerationRequest] =
    useState<GenerationRequest | null>(null)
  const [downloadingVariants, setDownloadingVariants] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [modelBusyFailureOpen, setModelBusyFailureOpen] = useState(false)
  const [generationFeedbackMessage, setGenerationFeedbackMessage] =
    useState<string | null>(null)
  const [qualityFeedbackOpen, setQualityFeedbackOpen] = useState(false)
  const [qualityFeedbackGenerationNo, setQualityFeedbackGenerationNo] =
    useState<string | null>(null)
  const [qualityFeedbackSource, setQualityFeedbackSource] =
    useState<"single" | "batch">("single")
  const [demoIndex, setDemoIndex] = useState(0)
  const [generationNoticeOpen, setGenerationNoticeOpen] = useState(false)
  const [pendingGenerationRequest, setPendingGenerationRequest] =
    useState<GenerationRequest | null>(null)
  const [pendingBatchRequest, setPendingBatchRequest] =
    useState<BatchGenerationRequest | null>(null)
  const generationRunIdRef = useRef(0)
  const modelBusyFailureKeyRef = useRef<string | null>(null)
  const resultSelectionTouchedRef = useRef(false)
  const workbenchModeRef = useRef<WorkbenchMode>("single")
  const currentBatchNoRef = useRef<string | null>(null)
  const batchQualityFeedbackRunIdRef = useRef(0)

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
    loadBatch,
    saveDraft,
    loadDraft,
    downloadAllCompleted,
    retryFailedItems,
    exportZip,
    exportAllSuccessZip,
    selectBatchTopicVariant,
  } = useBatchGeneration({
    userId: user?.id,
    watermarkVersion: user?.watermark.version,
    onSessionExpired: handleBatchSessionExpired,
    onRefresh: refreshBatchContext,
  })

  const showModelBusyFailure = useCallback((key: string) => {
    setError(MODEL_BUSY_FAILURE_MESSAGE)
    if (modelBusyFailureKeyRef.current === key) return

    modelBusyFailureKeyRef.current = key
    setModelBusyFailureOpen(true)
  }, [])

  const busy = stage === "expanding" || stage === "drawing"
  const batchBusy = creatingBatch
  const currentResult = resultItems.find(
    (item) => item.generationNo === resultGenerationNo,
  )
  const selectedResult =
    currentResult && isSuccessfulGeneration(currentResult)
      ? currentResult
      : resultItems.find(isSuccessfulGeneration) ?? currentResult ?? resultItems[0] ?? null
  const successfulResultCount = resultItems.filter(isSuccessfulGeneration).length
  const hasResult = successfulResultCount > 0
  const hasVariantActivity = resultItems.length > 0
  const generationCost = getGenerationVariantTotalCost(provider, variantCount)
  const selectedVariantOption = getGenerationVariantOption(variantCount)
  const insufficient = ready && !!user && balance < generationCost
  const parsedBatchTopics = useMemo(
    () => parseBatchTopics(batchInput),
    [batchInput],
  )
  const batchMaxTopics = getBatchMaxTopicsForVariantCount(batchVariantCount)
  const validBatchTopics = useMemo(
    () => batchTopicDrafts.filter((item) => !item.tooLong),
    [batchTopicDrafts],
  )
  const batchValidation = getBatchTopicValidation(
    parsedBatchTopics,
    batchMaxTopics,
    batchVariantCount,
  )
  const batchCost = getGenerationBatchVariantTotalCost(
    validBatchTopics.map((item) => item.provider),
    batchVariantCount,
  )
  const batchTotalVariantCount = validBatchTopics.length * batchVariantCount
  const batchVariantOption = getGenerationVariantOption(batchVariantCount)
  const batchInsufficient =
    ready && !!user && validBatchTopics.length > 0 && balance < batchCost
  const canSubmitBatch =
    validBatchTopics.length >= 2 &&
    validBatchTopics.length <= batchMaxTopics &&
    !batchValidation &&
    !batchInsufficient &&
    !batchBusy
  const canUseWatermark = canUseGenerationWatermark(user)
  const selectedAspectRatioOption = getAspectRatioOption(aspectRatio)

  useEffect(() => {
    workbenchModeRef.current = mode
  }, [mode])

  useEffect(() => {
    currentBatchNoRef.current = batch?.batchNo ?? null
  }, [batch?.batchNo])

  useEffect(() => {
    if (!batch) return

    const itemCounts = batch.items.reduce(
      (counts, item) => {
        counts.total += 1
        if (item.status === "queued") counts.queued += 1
        else if (item.status === "processing") counts.processing += 1
        else if (item.status === "success") counts.success += 1
        else if (item.status === "failed") counts.failed += 1
        return counts
      },
      {
        total: 0,
        queued: 0,
        processing: 0,
        success: 0,
        failed: 0,
      },
    )
    const totalCount = Math.max(batch.totalCount, itemCounts.total)
    const failedCount = itemCounts.total > 0 ? itemCounts.failed : batch.failedCount
    const successCount =
      itemCounts.total > 0 ? itemCounts.success : batch.successCount
    const activeCount =
      itemCounts.total > 0
        ? itemCounts.queued + itemCounts.processing
        : batch.queuedCount + batch.processingCount

    if (
      totalCount > 0 &&
      failedCount === totalCount &&
      successCount === 0 &&
      activeCount === 0
    ) {
      showModelBusyFailure(
        `batch:${batch.batchNo}:${batch.updatedAt}:${failedCount}`,
      )
    }
  }, [batch, showModelBusyFailure])

  useEffect(() => {
    if (hasVariantActivity || busy) return
    const timer = window.setInterval(() => {
      setDemoIndex((index) => (index + 1) % DEMO_IMAGES.length)
    }, 5000)

    return () => {
      window.clearInterval(timer)
    }
  }, [busy, hasVariantActivity])

  useEffect(() => {
    if (!resultItems.length) return

    const current = resultGenerationNo
      ? resultItems.find((item) => item.generationNo === resultGenerationNo)
      : null

    if (current && isSuccessfulGeneration(current)) return
    if (resultSelectionTouchedRef.current && current) return

    const nextSelected =
      resultItems.find(isSuccessfulGeneration) ??
      current ??
      resultItems.find((item) => item.status !== "failed") ??
      resultItems[0] ??
      null

    if (nextSelected?.generationNo && nextSelected.generationNo !== resultGenerationNo) {
      setResultGenerationNo(nextSelected.generationNo)
    }
  }, [resultGenerationNo, resultItems])

  useEffect(() => {
    return () => {
      generationRunIdRef.current += 1
      batchQualityFeedbackRunIdRef.current += 1
    }
  }, [])

  useEffect(() => {
    if (!user) return
    const draft = loadDraft()
    if (!draft) {
      const defaultWatermarkEnabled = getDefaultWatermarkEnabled(user)
      setSingleWatermarkEnabled(defaultWatermarkEnabled)
      setBatchWatermarkEnabled(defaultWatermarkEnabled)
      return
    }

    workbenchModeRef.current = draft.mode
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
    setVariantCount(toGenerationVariantCount(draft.variantCount))
    setBatchVariantCount(
      toGenerationVariantCount(draft.batchVariantCount ?? draft.variantCount),
    )
    setAspectRatio(
      isImageAspectRatio(draft.aspectRatio)
        ? draft.aspectRatio
        : DEFAULT_IMAGE_ASPECT_RATIO,
    )
    setSingleWatermarkEnabled(
      Boolean(draft.singleWatermarkEnabled ?? getDefaultWatermarkEnabled(user)) &&
        canUseGenerationWatermark(user),
    )
    setBatchWatermarkEnabled(
      Boolean(draft.batchWatermarkEnabled) && canUseGenerationWatermark(user),
    )
  }, [loadDraft, user?.id])

  useEffect(() => {
    if (!canUseWatermark && singleWatermarkEnabled) {
      setSingleWatermarkEnabled(false)
    }
    if (!canUseWatermark && batchWatermarkEnabled) {
      setBatchWatermarkEnabled(false)
    }
  }, [batchWatermarkEnabled, canUseWatermark, singleWatermarkEnabled])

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
        variantCount,
        batchVariantCount,
        singleWatermarkEnabled,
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
    singleWatermarkEnabled,
    aspectRatio,
    input,
    mode,
    provider,
    saveDraft,
    style,
    user?.id,
    variantCount,
    batchVariantCount,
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
    overrideVariantCount?: GenerationVariantCount,
    overrideWatermarkEnabled?: boolean,
  ) {
    const topic = (overrideInput ?? input).trim()
    const currentStyle = overrideStyle ?? style
    const currentProvider = overrideProvider ?? provider
    const currentAspectRatio = overrideAspectRatio ?? aspectRatio
    const currentVariantCount = overrideVariantCount ?? variantCount
    const currentWatermarkEnabled = Boolean(
      (overrideWatermarkEnabled ?? singleWatermarkEnabled) && canUseWatermark,
    )
    const currentCost = getGenerationVariantTotalCost(
      currentProvider,
      currentVariantCount,
    )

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
    setGenerationFeedbackMessage(null)
    setPendingGenerationRequest({
      topic,
      style: currentStyle,
      provider: currentProvider,
      aspectRatio: currentAspectRatio,
      variantCount: currentVariantCount,
      watermarkEnabled: currentWatermarkEnabled,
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
    setGenerationFeedbackMessage(null)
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
      variantCount: batchVariantCount,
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
      const createdBatch = await createBatch(request)
      currentBatchNoRef.current = createdBatch.batchNo
      workbenchModeRef.current = "batch"
      setMode("batch")
      setBatchInput("")
      setBatchTopicDrafts([])
      setError(null)
      setGenerationFeedbackMessage(null)
    } catch (err) {
      console.error("[workbench] batch generation error:", err)
      setError(err instanceof Error ? err.message : "批量生成失败，请稍后重试")
    }
  }

  function applyGenerationResults(items: GenerationResultItem[]) {
    setResultItems(items)

    setResultGenerationNo((current) => {
      if (
        current &&
        items.some((item) => item.generationNo === current) &&
        resultSelectionTouchedRef.current
      ) {
        return current
      }

      return (
        items.find(isSuccessfulGeneration)?.generationNo ??
        items.find((item) => item.status !== "failed")?.generationNo ??
        items[0]?.generationNo ??
        null
      )
    })
  }

  async function run(request?: GenerationRequest) {
    const topic = request?.topic ?? input.trim()
    const currentStyle = request?.style ?? style
    const currentProvider = request?.provider ?? provider
    const currentAspectRatio = request?.aspectRatio ?? aspectRatio
    const currentVariantCount = request?.variantCount ?? variantCount
    const currentWatermarkEnabled = Boolean(
      (request?.watermarkEnabled ?? singleWatermarkEnabled) && canUseWatermark,
    )
    const currentCost = getGenerationVariantTotalCost(
      currentProvider,
      currentVariantCount,
    )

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
    setGenerationFeedbackMessage(null)
    setStage("expanding")
    setResultGenerationNo(null)
    setResultItems([])
    resultSelectionTouchedRef.current = false
    const runId = generationRunIdRef.current + 1
    generationRunIdRef.current = runId
    const placeholderCosts = getGenerationVariantUnitCosts(
      currentProvider,
      currentVariantCount,
    )
    setResultItems(
      Array.from({ length: currentVariantCount }, (_, index) => ({
        generationNo: `pending-${runId}-${index + 1}`,
        variantIndex: index + 1,
        variantCount: currentVariantCount,
        topic,
        style: currentStyle,
        provider: currentProvider,
        imageUrl: null,
        cost: placeholderCosts[index] ?? getGenerationCost(currentProvider),
        status: "processing" as GenerationStatus,
        errorMessage: null,
        watermarkEnabled: currentWatermarkEnabled,
      })),
    )
    setLastGenerationRequest({
      topic,
      style: currentStyle,
      provider: currentProvider,
      aspectRatio: currentAspectRatio,
      variantCount: currentVariantCount,
      watermarkEnabled: currentWatermarkEnabled,
    })

    try {
      setStage("drawing")
      const data = await apiFetch<{
        generation: {
          id?: string
          generationNo?: string
          variantGroupNo?: string | null
          variantIndex?: number | null
          variantCount?: number | null
          topic: string
          style: string
          provider?: ImageProvider
          imageUrl: string | null
          cost: number
          status: string
          errorMessage?: string | null
          downloadFileName?: string | null
          watermarkEnabled?: boolean
        }
        generations?: Array<{
          id?: string
          generationNo?: string
          variantGroupNo?: string | null
          variantIndex?: number | null
          variantCount?: number | null
          topic: string
          style: string
          provider?: ImageProvider
          imageUrl: string | null
          cost: number
          status: string
          errorMessage?: string | null
          downloadFileName?: string | null
          watermarkEnabled?: boolean
        }>
      }>("/api/generations", {
        method: "POST",
        body: JSON.stringify({
          topic,
          style: currentStyle,
          provider: currentProvider,
          aspectRatio: currentAspectRatio,
          variantCount: currentVariantCount,
          watermarkEnabled: currentWatermarkEnabled,
          requestId: createWorkbenchRequestId(workbenchSessionId),
        }),
      })

      if (generationRunIdRef.current !== runId) return

      const createdResults = (data.generations?.length
        ? data.generations
        : [data.generation])
        .map(mapGenerationResult)
        .filter((item): item is GenerationResultItem => Boolean(item))

      if (!createdResults.length) {
        throw new Error("生成任务创建失败，请稍后重试")
      }

      applyGenerationResults(createdResults)
      await Promise.allSettled([refresh(), refreshGenerations()])

      const allCreatedFinished = createdResults.every(
        (item) => item.status === "success" || item.status === "failed",
      )
      const allCreatedSuccessful = createdResults.every(isSuccessfulGeneration)

      if (allCreatedFinished && allCreatedSuccessful) {
        setStage("done")
        await Promise.allSettled([refresh(), refreshGenerations()])
        return
      }

      const finalResults = await waitForGenerationResults(createdResults, runId)
      if (generationRunIdRef.current !== runId) return
      applyGenerationResults(finalResults)

      const successCount = finalResults.filter(isSuccessfulGeneration).length
      if (successCount <= 0) {
        showModelBusyFailure(`single:${runId}`)
        setStage("error")
        await Promise.allSettled([refresh(), refreshGenerations()])
        return
      }

      if (successCount < finalResults.length) {
        setError(
          `已完成 ${successCount} 张，失败 ${
            finalResults.length - successCount
          } 张，失败部分已退回 credits`,
        )
      }

      setStage("done")
      await Promise.allSettled([refresh(), refreshGenerations()])
    } catch (err) {
      console.error("[workbench] generation error:", err)
      const sessionExpired = err instanceof ApiError && err.status === 401
      const clientFailure =
        err instanceof ApiError && err.status >= 400 && err.status < 500
      setResultItems((current) =>
        current.every((item) => item.generationNo.startsWith(`pending-${runId}-`))
          ? []
          : current,
      )
      if (!sessionExpired && !clientFailure) {
        showModelBusyFailure(`single:${runId}`)
      }
      setError(
        sessionExpired
          ? "登录状态已失效，请重新登录"
          : clientFailure && err instanceof Error
            ? err.message
            : MODEL_BUSY_FAILURE_MESSAGE,
      )
      setStage("error")
      await Promise.allSettled([refresh(), refreshGenerations()])

      if (sessionExpired) {
        router.push("/login?next=/")
      }
    }
  }

  function updateGenerationResultItem(
    item: GenerationResultItem,
    runId: number,
  ) {
    if (generationRunIdRef.current !== runId) return

    setResultItems((current) =>
      current.map((existing) =>
        existing.generationNo === item.generationNo
          ? {
              ...existing,
              ...item,
            }
          : existing,
      ),
    )
  }

  async function waitForGeneration(
    item: GenerationResultItem,
    runId: number,
  ): Promise<GenerationResultItem> {
    for (;;) {
      if (generationRunIdRef.current !== runId) {
        return item
      }

      await new Promise((resolve) =>
        window.setTimeout(resolve, GENERATION_POLL_INTERVAL_MS),
      )

      if (generationRunIdRef.current !== runId) {
        return item
      }

      const data = await apiFetch<{
        generation: {
          id?: string
          generationNo?: string
          variantGroupNo?: string | null
          variantIndex?: number | null
          variantCount?: number | null
          topic: string
          style?: string
          provider?: ImageProvider
          imageUrl: string | null
          cost: number
          status: string
          errorMessage?: string | null
          downloadFileName?: string | null
          watermarkEnabled?: boolean
        }
      }>(`/api/generations/${item.generationNo}`)

      const result = mapGenerationResult(data.generation)
      if (result) {
        updateGenerationResultItem(result, runId)
      }
      if (result?.status === "success" && result.imageUrl) {
        return result
      }

      if (result?.status === "failed") {
        return result
      }
    }
  }

  async function waitForGenerationResults(
    items: GenerationResultItem[],
    runId: number,
  ) {
    const settled = await Promise.allSettled(
      items.map(async (item) => {
        if (item.status === "success" && item.imageUrl) return item
        if (item.status === "failed") return item
        return waitForGeneration(item, runId)
      }),
    )
    const sessionExpired = settled.find(
      (result) =>
        result.status === "rejected" &&
        result.reason instanceof ApiError &&
        result.reason.status === 401,
    )
    if (sessionExpired?.status === "rejected") {
      throw sessionExpired.reason
    }

    return settled.map((result, index) => {
      const fallback = items[index]!
      if (result.status === "fulfilled") {
        return result.value
      }

      return {
        ...fallback,
        status: "failed" as GenerationStatus,
        errorMessage:
          result.reason instanceof Error
            ? result.reason.message
            : "生成失败，请稍后重试",
      }
    })
  }

  async function waitForFeedbackGenerationTerminal(
    generation: FeedbackGenerationPayload,
    shouldContinue?: () => boolean,
  ) {
    if (generation.status === "success" || generation.status === "failed") {
      return generation
    }

    let latestGeneration = generation
    while (!shouldContinue || shouldContinue()) {
      await sleep(GENERATION_POLL_INTERVAL_MS)
      if (shouldContinue && !shouldContinue()) {
        return latestGeneration
      }

      const data = await apiFetch<{
        generation: FeedbackGenerationPayload
      }>(`/api/generations/${generation.generationNo}`)

      latestGeneration = data.generation
      if (
        data.generation.status === "success" ||
        data.generation.status === "failed"
      ) {
        return data.generation
      }
    }

    return latestGeneration
  }

  async function handleQualityRegenerationCreated(
    generation: FeedbackGenerationPayload,
    context: { didRefund: boolean },
  ) {
    const sourceGenerationNo = qualityFeedbackGenerationNo
    const sourceItem =
      sourceGenerationNo && qualityFeedbackSource === "single"
        ? resultItems.find((item) => item.generationNo === sourceGenerationNo) ?? null
        : null

    setQualityFeedbackOpen(false)
    setQualityFeedbackGenerationNo(null)
    setError(null)
    setGenerationFeedbackMessage(
      getQualityRegenerationMessage(
        generation.regenerationIndex,
        context.didRefund,
      ),
    )

    if (qualityFeedbackSource === "batch") {
      const batchNo = batch?.batchNo ?? null
      if (!batchNo) {
        await Promise.allSettled([
          refresh(),
          refreshGenerations(),
          refreshBatchContext(),
        ])
        return
      }

      const runId = batchQualityFeedbackRunIdRef.current + 1
      batchQualityFeedbackRunIdRef.current = runId
      const isCurrentRun = () =>
        batchQualityFeedbackRunIdRef.current === runId &&
        workbenchModeRef.current === "batch" &&
        currentBatchNoRef.current === batchNo
      const refreshBatch = async (options?: {
        waitForSourceReset?: boolean
      }) => {
        for (;;) {
          if (!isCurrentRun()) return null
          await Promise.allSettled([refresh(), refreshGenerations()])
          if (!isCurrentRun()) return null

          const nextBatch = await loadBatch(batchNo, {
            onlyIfCurrent: true,
            noStore: true,
            shouldApply: isCurrentRun,
          })
          if (!options?.waitForSourceReset || !sourceGenerationNo) {
            return nextBatch
          }

          const sourceItem = nextBatch.items.find(
            (item) => item.generationNo === sourceGenerationNo,
          )
          if (!sourceItem || sourceItem.qualityStatus !== "reported") {
            return nextBatch
          }

          await sleep(1000)
        }
      }

      await refreshBatch()

      try {
        const finalGeneration =
          await waitForFeedbackGenerationTerminal(generation, isCurrentRun)
        if (!isCurrentRun()) return

        await refreshBatch()
        if (!isCurrentRun()) return

        if (finalGeneration.status === "failed") {
          await refreshBatch({ waitForSourceReset: true })
          if (!isCurrentRun()) return

          setGenerationFeedbackMessage(
            "免费补生成技术失败，没有计入 5 次，可以再次点击原图的图片有误免费重试。",
          )
          return
        }

        setGenerationFeedbackMessage("免费补生成已完成，可在历史记录查看。")
      } catch (err) {
        if (!isCurrentRun()) return
        console.error("[workbench] batch quality regeneration error:", err)
        setError(
          err instanceof Error ? err.message : "免费补生成失败，请稍后重试",
        )
        await refreshBatch()
      }
      return
    }

    const runId = generationRunIdRef.current + 1
    generationRunIdRef.current = runId
    resultSelectionTouchedRef.current = false
    const regenerationItem: GenerationResultItem = {
      generationNo: generation.generationNo,
      topic: generation.topic,
      style: generation.style,
      provider: generation.provider,
      imageUrl: generation.imageUrl,
      cost: generation.cost,
      status: normalizeGenerationStatus(generation.status),
      errorMessage: generation.errorMessage ?? null,
      watermarkEnabled: Boolean(generation.watermarkEnabled),
    }

    setStage("drawing")
    setResultGenerationNo(generation.generationNo)
    setResultItems([regenerationItem])

    try {
      await Promise.allSettled([refresh(), refreshGenerations()])
      if (generation.status === "success" && generation.imageUrl) {
        setStage("done")
        setGenerationFeedbackMessage("免费补生成已完成。")
        await Promise.allSettled([refresh(), refreshGenerations()])
        return
      }

      const finalGeneration = await waitForGeneration(regenerationItem, runId)
      applyGenerationResults([finalGeneration])
      if (finalGeneration.status === "failed") {
        if (sourceItem) {
          applyGenerationResults([sourceItem, finalGeneration])
          setResultGenerationNo(sourceItem.generationNo)
          setStage("done")
          setGenerationFeedbackMessage(
            "免费补生成技术失败，没有计入 5 次，可以再次点击图片有误免费重试。",
          )
          await Promise.allSettled([refresh(), refreshGenerations()])
          return
        }
        throw new Error(finalGeneration.errorMessage ?? "免费补生成失败，请稍后重试")
      }
      setStage("done")
      setGenerationFeedbackMessage("免费补生成已完成。")
      await Promise.allSettled([refresh(), refreshGenerations()])
    } catch (err) {
      console.error("[workbench] quality regeneration error:", err)
      setError(err instanceof Error ? err.message : "免费补生成失败，请稍后重试")
      setStage("error")
      await Promise.allSettled([refresh(), refreshGenerations()])
    }
  }

  async function handleQualityContactSubmitted() {
    const source = qualityFeedbackSource
    const batchNo = source === "batch" ? batch?.batchNo ?? null : null
    setQualityFeedbackGenerationNo(null)
    setGenerationFeedbackMessage("已记录，处理完成后会通知你。")

    if (!batchNo) {
      await Promise.allSettled([refresh(), refreshGenerations()])
      return
    }

    const runId = batchQualityFeedbackRunIdRef.current + 1
    batchQualityFeedbackRunIdRef.current = runId
    const isCurrentRun = () =>
      batchQualityFeedbackRunIdRef.current === runId &&
      workbenchModeRef.current === "batch" &&
      currentBatchNoRef.current === batchNo

    await Promise.allSettled([refresh(), refreshGenerations()])
    if (!isCurrentRun()) return
    try {
      await loadBatch(batchNo, {
        onlyIfCurrent: true,
        noStore: true,
        shouldApply: isCurrentRun,
      })
    } catch (err) {
      console.error("[workbench] quality contact refresh error:", err)
      setError(err instanceof Error ? err.message : "反馈状态刷新失败")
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
    if (!selectedResult || !user || !isSuccessfulGeneration(selectedResult)) return
    const link = document.createElement("a")
    link.href = getGenerationAssetUrl(selectedResult.generationNo, "download", {
      watermarkVersion: user.watermark.version,
      watermarkEnabled: selectedResult.watermarkEnabled,
    })
    link.download =
      selectedResult.downloadFileName || `${selectedResult.topic ?? "vocab-card"}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  async function handleDownloadAllVariants() {
    if (!user) return

    const successfulItems = resultItems.filter(isSuccessfulGeneration)
    if (!successfulItems.length) return

    setDownloadingVariants(true)
    try {
      for (const item of successfulItems) {
        const link = document.createElement("a")
        link.href = getGenerationAssetUrl(item.generationNo, "download", {
          watermarkVersion: user.watermark.version,
          watermarkEnabled: item.watermarkEnabled,
        })
        link.download = item.downloadFileName || `${item.topic}.png`
        document.body.appendChild(link)
        link.click()
        link.remove()
        await sleep(400)
      }
    } finally {
      setDownloadingVariants(false)
    }
  }

  function handleVariantSelect(generationNo: string) {
    resultSelectionTouchedRef.current = true
    setResultGenerationNo(generationNo)
  }

  function handleUnavailableVariantSelect(item: GenerationResultItem) {
    setError(
      item.status === "failed"
        ? item.errorMessage || "这张候选图生成失败，已退回 credits"
        : "这张候选图还在生成中，完成后可以切换查看",
    )
  }

  function handleRegenerateCurrentGroup() {
    if (lastGenerationRequest) {
      requestGeneration(
        lastGenerationRequest.topic,
        lastGenerationRequest.style,
        lastGenerationRequest.provider,
        lastGenerationRequest.aspectRatio,
        lastGenerationRequest.variantCount,
        lastGenerationRequest.watermarkEnabled,
      )
      return
    }

    requestGeneration()
  }

  return (
    <section className="relative z-20 mx-auto max-w-4xl px-6 pb-20 pt-12">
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
                : pendingGenerationRequest &&
                    pendingGenerationRequest.variantCount > 1
                  ? `确认生成 ${pendingGenerationRequest.variantCount} 张候选图`
                : "生成图片需要一些时间"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingBatchRequest
                ? pendingBatchRequest.variantCount > 1
                  ? `本次会针对 ${pendingBatchRequest.items.length} 个主题生成候选图，每个主题并行生成 ${pendingBatchRequest.variantCount} 张，共 ${pendingBatchRequest.items.length * pendingBatchRequest.variantCount} 张图片，消耗 ${getGenerationBatchVariantTotalCost(pendingBatchRequest.items.map((item) => item.provider ?? pendingBatchRequest.provider), pendingBatchRequest.variantCount)} credits（每主题 ${getGenerationVariantOption(pendingBatchRequest.variantCount).discountLabel}）。第一张候选图成功后即可在对应主题中预览，失败候选图会按分摊 credits 自动退回。${formatWatermarkChoice(pendingBatchRequest.watermarkEnabled)}`
                  : `本次将消耗 ${pendingBatchRequest.items.reduce((sum, item) => sum + getGenerationCost(item.provider ?? pendingBatchRequest.provider), 0)} credits。图片会依次生成，页面会自动更新进度。部分图片失败时会自动退回对应 credits。${formatWatermarkChoice(pendingBatchRequest.watermarkEnabled)}`
                : pendingGenerationRequest &&
                    pendingGenerationRequest.variantCount > 1
                  ? `本次会针对当前任务（同一个场景）并行生成 ${pendingGenerationRequest.variantCount} 张候选图，消耗 ${getGenerationVariantTotalCost(pendingGenerationRequest.provider, pendingGenerationRequest.variantCount)} credits（${getGenerationVariantOption(pendingGenerationRequest.variantCount).discountLabel}）。第一张成功后会立即显示，其他图片会继续生成。部分图片失败时会自动退回对应 credits。${formatWatermarkChoice(pendingGenerationRequest.watermarkEnabled)}`
                : pendingGenerationRequest
                  ? `使用智能生成线路生成图片时，通常会有 40-120 秒的加载时间。时间超出预期属于正常现象，请老师们耐心等待。确认后页面会持续等待，直到生成成功或后端返回失败。${formatWatermarkChoice(pendingGenerationRequest.watermarkEnabled)}`
                  : "使用智能生成线路生成图片时，通常会有 40-120 秒的加载时间。时间超出预期属于正常现象，请老师们耐心等待。确认后页面会持续等待，直到生成成功或后端返回失败。"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="w-full sm:w-auto"
              onClick={handleConfirmGenerationNotice}
            >
              开始生成
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={modelBusyFailureOpen}
        onOpenChange={setModelBusyFailureOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>生成失败</AlertDialogTitle>
            <AlertDialogDescription>
              {MODEL_BUSY_FAILURE_MESSAGE}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction className="w-full sm:w-auto">
              知道了
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <GenerationQualityFeedbackDialog
        open={qualityFeedbackOpen}
        generationNo={qualityFeedbackGenerationNo}
        defaultEmail={user?.email}
        defaultPhone={user?.phone}
        onOpenChange={(open) => {
          setQualityFeedbackOpen(open)
          if (!open) {
            setQualityFeedbackGenerationNo(null)
          }
        }}
        onRegenerationCreated={(generation, context) =>
          void handleQualityRegenerationCreated(generation, context)
        }
        onContactSubmitted={() => void handleQualityContactSubmitted()}
      />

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
            onValueChange={(value) => {
              const nextMode = value as WorkbenchMode
              workbenchModeRef.current = nextMode
              setMode(nextMode)
            }}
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
                maxTopics={batchMaxTopics}
                variantCount={batchVariantCount}
                items={batchTopicDrafts}
                onItemStyleChange={updateBatchItemStyle}
                onMoveItem={moveBatchItem}
                onDragItem={reorderBatchItems}
                onRemoveItem={removeBatchItem}
              />
            )}

            <div className="px-2 py-2">
              <BatchWatermarkRow
                user={user}
                ready={ready}
                scope={mode}
                checked={
                  mode === "batch"
                    ? batchWatermarkEnabled
                    : singleWatermarkEnabled
                }
                disabled={mode === "batch" ? batchBusy : busy}
                onCheckedChange={
                  mode === "batch"
                    ? setBatchWatermarkEnabled
                    : setSingleWatermarkEnabled
                }
              />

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

                  {mode === "single" ? (
                    <VariantCountSelect
                      value={variantCount}
                      provider={provider}
                      disabled={busy || batchBusy}
                      onChange={setVariantCount}
                    />
                  ) : (
                    <VariantCountSelect
                      value={batchVariantCount}
                      provider={provider}
                      disabled={busy || batchBusy}
                      triggerPrefix="每主题"
                      tooltipMode="batch"
                      onChange={setBatchVariantCount}
                    />
                  )}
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
                          生成 {validBatchTopics.length || ""} 个主题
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
                        生成{variantCount > 1 ? ` ${variantCount} 张` : ""}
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

        <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-amber-200/70 bg-amber-50/70 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2">
            <Gift className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              邀请计划：邀请一个人送 24 积分；好友充值后，还有积分返还。
            </span>
          </div>
          <Link
            href={user ? "/dashboard/invitation" : "/login?mode=register"}
            className="shrink-0 text-xs font-medium underline underline-offset-4 hover:text-amber-800"
          >
            {user ? "查看邀请链接" : "注册后获取邀请链接"}
          </Link>
        </div>

        {mode === "batch" ? (
          <BatchSummaryBar
            count={validBatchTopics.length}
            cost={batchCost}
            balance={balance}
            ready={ready}
            signedIn={!!user}
            invalidMessage={batchValidation}
            detailMessage={
              validBatchTopics.length > 0
                ? `每主题 ${batchVariantCount} 张 · 共 ${batchTotalVariantCount} 张图${
                    batchVariantCount > 1
                      ? ` · ${batchVariantOption.discountLabel}`
                      : ""
                  }`
                : null
            }
          />
        ) : ready && user ? (
          <p className="mt-2 text-xs text-muted-foreground/70">
            当前余额 <span className="tabular-nums">{balance}</span> credits ·
            智能线路 · {variantCount} 张共 {generationCost} credits
            {variantCount > 1 ? ` · ${selectedVariantOption.discountLabel}` : ""}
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

        {generationFeedbackMessage ? (
          <p className="mt-4 text-sm text-muted-foreground">
            {generationFeedbackMessage}
          </p>
        ) : null}

        {error || batchError ? (
          <p className="mt-4 text-sm text-destructive">{error || batchError}</p>
        ) : null}
      </div>

      <div className="mt-14">
        {mode === "batch" && batch ? (
          <BatchResultPanel
            batch={batch}
            watermarkVersion={user?.watermark.version}
            downloading={downloadingBatch}
            retrying={retryingBatch}
            exporting={exportingBatch}
            onDownloadAll={downloadAllCompleted}
            onRetryFailed={retryFailedItems}
            onExportZip={exportZip}
            onExportAllSuccessZip={exportAllSuccessZip}
            onSelectTopicVariant={selectBatchTopicVariant}
            onQualityFeedback={(generationNo) => {
              setQualityFeedbackSource("batch")
              setQualityFeedbackGenerationNo(generationNo)
              setQualityFeedbackOpen(true)
            }}
          />
        ) : (
          <>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-medium text-muted-foreground">
                {hasVariantActivity ? "你的候选图" : "示例效果"}
              </h2>
              {!hasVariantActivity && !busy ? (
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

            {hasVariantActivity ? (
              <GenerationVariantPanel
                items={resultItems}
                selectedGenerationNo={resultGenerationNo}
                watermarkVersion={user?.watermark.version}
                styleLabel={
                  STYLE_OPTIONS.find((item) => item.id === style)?.label ?? style
                }
                totalCostCredits={getGenerationVariantTotalCost(
                  lastGenerationRequest?.provider ?? provider,
                  lastGenerationRequest?.variantCount ?? variantCount,
                )}
                downloadingAll={downloadingVariants}
                onSelect={handleVariantSelect}
                onUnavailableSelect={handleUnavailableVariantSelect}
                onDownloadCurrent={hasResult ? handleDownload : undefined}
                onDownloadAll={() => void handleDownloadAllVariants()}
                onRegenerate={handleRegenerateCurrentGroup}
                onQualityFeedback={(generationNo) => {
                  setQualityFeedbackSource("single")
                  setQualityFeedbackGenerationNo(generationNo)
                  setQualityFeedbackOpen(true)
                }}
              />
            ) : (
              <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
                <div className="relative aspect-[16/9] bg-secondary">
                  <Image
                    src={DEMO_IMAGES[demoIndex]!.src}
                    alt={DEMO_IMAGES[demoIndex]!.caption}
                    fill
                    className="object-cover"
                    priority
                  />
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">
                      {DEMO_IMAGES[demoIndex]!.caption}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      输入主题后即可生成你自己的教学单词卡片
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setInput(DEMO_IMAGES[demoIndex]!.caption)}
                    >
                      使用示例主题
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}
