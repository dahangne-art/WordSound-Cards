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
  MousePointerClick,
  SlidersHorizontal,
  Volume2,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  BatchTopicEditor,
  type BatchTopicDraft,
  getBatchTopicValidation,
  parseBatchTopics,
} from "@/components/generation/batch-topic-editor"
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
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
import {
  downloadFileFromResponse,
  toQrDownloadFileName,
} from "@/lib/download-file"
import {
  getAudioCardPageUrl,
  getGenerationAssetUrl,
} from "@/lib/generation-assets"
import { GARDENER_BIRD_ASSETS } from "@/lib/brand-assets"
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
  type GenerationInteractiveMapPayload,
  type GenerationType,
  type ImageAspectRatio,
  type ImageProvider,
} from "@/types/generator"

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
  generationType: GenerationType
  style: CardStyle
  provider: ImageProvider
  aspectRatio: ImageAspectRatio
  watermarkEnabled: boolean
  variantCount: GenerationVariantCount
}

const GENERATION_POLL_INTERVAL_MS = 5000
const GENERATION_DETAIL_REFRESH_ATTEMPTS = 5
const MODEL_BUSY_FAILURE_MESSAGE =
  "因模型官方使用人数太多失败，非网站因素导致，请稍后再试，十分抱歉"

const DEMO_IMAGES = [
  {
    generationNo: "GEN202604262159586840",
    src: "https://file.yboshi.com/uploads/generated/2026/04/GEN202604262159586840.png",
    caption: "音乐会 · Concert",
    prompt:
      "听音乐会的场景，包括 concert, melody, rhythm, orchestra, audience, instrument, symphony, performance, tune, classic",
    hint: "concert / melody / orchestra",
  },
  {
    generationNo: "GEN202604262300141555",
    src: "https://file.yboshi.com/uploads/generated/2026/04/GEN202604262300141555.png",
    caption: "原始森林 · Rainforest",
    prompt: "原始森林场景词卡，包含 forest, monkey, fern, toucan, butterfly, tree, river 等单词",
    hint: "forest / monkey / toucan",
  },
  {
    generationNo: "GEN202604262300328617",
    src: "https://file.yboshi.com/uploads/generated/2026/04/GEN202604262300328617.png",
    caption: "赛里木湖 · Sayram Lake",
    prompt: "赛里木湖自然场景词卡，包含 lake, mountain, snow, cloud, grass, swan, boat 等单词",
    hint: "lake / mountain / swan",
  },
  {
    generationNo: "GEN202604291659491455",
    src: "https://file.yboshi.com/uploads/generated/2026/04/GEN202604291659491455.png",
    caption: "衣帽间 · Dressing Room",
    prompt: "衣帽间场景词卡，包含 drawer, hanger, coat, dress, shoes, mirror, scarf 等单词",
    hint: "drawer / hanger / mirror",
  },
  {
    generationNo: "GEN202604271307405503",
    src: "https://file.yboshi.com/uploads/generated/2026/04/GEN202604271307405503.png",
    caption: "剧场对话 · Theatre",
    prompt: "剧场对话场景词卡，包含 private, conversation, theatre, seat, play, loudly, angry, attention 等单词",
    hint: "theatre / seat / attention",
  },
  {
    generationNo: "GEN202604292047131931",
    src: "https://file.yboshi.com/uploads/generated/2026/04/GEN202604292047131931.png",
    caption: "梅菜扣肉店 · Restaurant",
    prompt: "中式餐馆场景词卡，包含 sign, steamer, plate, pork belly, chopsticks, bowl 等单词",
    hint: "steamer / plate / chopsticks",
  },
]
const LOCAL_TRY_NOW_TOPIC =
  [
    "森林课堂场景词卡",
    "1. forest [ˈfɔːrɪst] 森林",
    "2. tree [triː] 树",
    "3. river [ˈrɪvər] 河流",
    "4. bird [bɜːrd] 鸟",
    "5. flower [ˈflaʊər] 花",
    "6. butterfly [ˈbʌtərflaɪ] 蝴蝶",
    "7. mushroom [ˈmʌʃruːm] 蘑菇",
    "8. leaf [liːf] 树叶",
    "9. sunshine [ˈsʌnʃaɪn] 阳光",
    "10. path [pæθ] 小路",
  ].join("\n")
const AUDIO_CARD_ANNOUNCEMENT_STORAGE_KEY =
  "word-card-audio-card-announcement-dismissed"
const IP_ASSETS = {
  homeHero: GARDENER_BIRD_ASSETS.hero,
  generating: GARDENER_BIRD_ASSETS.generating,
  audioAnnouncement: GARDENER_BIRD_ASSETS.audio,
}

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
  title?: string
  generationType?: string
  topic: string
  style?: string
  provider?: ImageProvider
  imageUrl: string | null
  cost: number
  status: string
  interactiveMap?: GenerationInteractiveMapPayload | null
  errorMessage?: string | null
  downloadFileName?: string | null
  watermarkEnabled?: boolean
  updatedAt?: string
}): GenerationResultItem | null {
  if (!input.generationNo) return null

  return {
    id: input.id,
    generationNo: input.generationNo,
    variantGroupNo: input.variantGroupNo ?? null,
    variantIndex: input.variantIndex ?? null,
    variantCount: input.variantCount ?? null,
    generationType: input.generationType ?? "vocab_card",
    title: input.title ?? input.topic,
    topic: input.topic,
    style: input.style,
    provider: input.provider,
    imageUrl: input.imageUrl,
    cost: input.cost,
    status: normalizeGenerationStatus(input.status),
    interactiveMap: input.interactiveMap ?? null,
    errorMessage: input.errorMessage ?? null,
    downloadFileName: input.downloadFileName ?? null,
    watermarkEnabled: Boolean(input.watermarkEnabled),
    updatedAt: input.updatedAt,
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

export function Workbench({
  initialLocalMode = false,
}: {
  initialLocalMode?: boolean
}) {
  const router = useRouter()
  const {
    user,
    localMode: authLocalMode,
    balance,
    ready,
    refresh,
    refreshAccount,
    refreshGenerations,
  } = useAuth()
  const localMode = initialLocalMode || authLocalMode

  const [input, setInput] = useState("")
  const [mode, setMode] = useState<WorkbenchMode>("single")
  const [batchInput, setBatchInput] = useState("")
  const [batchTopicDrafts, setBatchTopicDrafts] = useState<BatchTopicDraft[]>([])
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
  const [downloadingQr, setDownloadingQr] = useState(false)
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
  const [audioCardAnnouncementOpen, setAudioCardAnnouncementOpen] =
    useState(false)
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false)
  const generationRunIdRef = useRef(0)
  const modelBusyFailureKeyRef = useRef<string | null>(null)
  const resultSelectionTouchedRef = useRef(false)
  const workbenchModeRef = useRef<WorkbenchMode>("single")
  const currentBatchNoRef = useRef<string | null>(null)
  const batchQualityFeedbackRunIdRef = useRef(0)

  const handleBatchSessionExpired = useCallback(() => {
    setError("登录状态已失效，请重新登录")
    router.push("/login?next=/word-card")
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
    downloadAllCompletedWithQr,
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
  const selectedAspectRatioOption = getAspectRatioOption(aspectRatio)

  useEffect(() => {
    workbenchModeRef.current = mode
  }, [mode])

  useEffect(() => {
    if (!ready) return
    try {
      if (window.localStorage.getItem(AUDIO_CARD_ANNOUNCEMENT_STORAGE_KEY)) {
        return
      }
    } catch {
      // If localStorage is unavailable, still show the product update once.
    }

    setAudioCardAnnouncementOpen(true)
  }, [ready])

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
    if (localMode || hasVariantActivity || busy) return
    const timer = window.setInterval(() => {
      setDemoIndex((index) => (index + 1) % DEMO_IMAGES.length)
    }, 5000)

    return () => {
      window.clearInterval(timer)
    }
  }, [busy, hasVariantActivity, localMode])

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
    if (!draft) return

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
  }, [loadDraft, user?.id])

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
        singleWatermarkEnabled: false,
        batchWatermarkEnabled: false,
      })
    }, 500)

    return () => {
      window.clearTimeout(timer)
    }
  }, [
    batchInput,
    batchTopicDrafts,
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
    _overrideWatermarkEnabled?: boolean,
  ) {
    const topic = (overrideInput ?? input).trim()
    const currentStyle = overrideStyle ?? style
    const currentProvider = overrideProvider ?? provider
    const currentAspectRatio = overrideAspectRatio ?? aspectRatio
    const currentVariantCount = overrideVariantCount ?? variantCount
    const currentWatermarkEnabled = false
    const currentCost = getGenerationVariantTotalCost(
      currentProvider,
      currentVariantCount,
    )

    if (!topic || busy) return

    if (!user) {
      router.push("/login?next=/word-card")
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
      router.push("/login?next=/word-card")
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
        generationType: "vocab_card",
        style: item.style,
        provider: item.provider,
      })),
      generationType: "vocab_card",
      style,
      provider,
      aspectRatio,
      watermarkEnabled: false,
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
    const currentWatermarkEnabled = false
    const currentCost = getGenerationVariantTotalCost(
      currentProvider,
      currentVariantCount,
    )

    if (!topic || busy) return

    if (!user) {
      router.push("/login?next=/word-card")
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
        generationType: "vocab_card",
        title: topic,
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
          title?: string
          generationType?: string
          topic: string
          style: string
          provider?: ImageProvider
          imageUrl: string | null
          cost: number
          status: string
          interactiveMap?: GenerationInteractiveMapPayload | null
          errorMessage?: string | null
          downloadFileName?: string | null
          watermarkEnabled?: boolean
          updatedAt?: string
        }
        generations?: Array<{
          id?: string
          generationNo?: string
          variantGroupNo?: string | null
          variantIndex?: number | null
          variantCount?: number | null
          title?: string
          generationType?: string
          topic: string
          style: string
          provider?: ImageProvider
          imageUrl: string | null
          cost: number
          status: string
          interactiveMap?: GenerationInteractiveMapPayload | null
          errorMessage?: string | null
          downloadFileName?: string | null
          watermarkEnabled?: boolean
          updatedAt?: string
        }>
      }>("/api/generations", {
        method: "POST",
        body: JSON.stringify({
          generationType: "vocab_card",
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
        void refreshSuccessfulGenerationDetails(createdResults, runId)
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
      void refreshSuccessfulGenerationDetails(finalResults, runId)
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
        router.push("/login?next=/word-card")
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
              interactiveMap: item.interactiveMap ?? existing.interactiveMap ?? null,
            }
          : existing,
      ),
    )
  }

  async function refreshSuccessfulGenerationDetails(
    items: GenerationResultItem[],
    runId: number,
  ) {
    const successItems = items.filter(isSuccessfulGeneration)
    if (!successItems.length) return

    for (let attempt = 0; attempt < GENERATION_DETAIL_REFRESH_ATTEMPTS; attempt += 1) {
      if (attempt > 0) {
        await sleep(GENERATION_POLL_INTERVAL_MS)
      }
      if (generationRunIdRef.current !== runId) return

      const settled = await Promise.allSettled(
        successItems.map(async (item) => {
          const data = await apiFetch<{
            generation: {
              id?: string
              generationNo?: string
              variantGroupNo?: string | null
              variantIndex?: number | null
              variantCount?: number | null
              title?: string
              topic: string
              style?: string
              provider?: ImageProvider
              imageUrl: string | null
              cost: number
              status: string
              interactiveMap?: GenerationInteractiveMapPayload | null
              errorMessage?: string | null
              downloadFileName?: string | null
              watermarkEnabled?: boolean
              updatedAt?: string
            }
          }>(`/api/generations/${item.generationNo}?_=${Date.now()}`, {
            cache: "no-store",
          })
          return mapGenerationResult(data.generation)
        }),
      )

      const mapped = settled
        .map((result) => (result.status === "fulfilled" ? result.value : null))
        .filter((item): item is GenerationResultItem => Boolean(item))

      for (const item of mapped) {
        updateGenerationResultItem(item, runId)
      }

      if (
        mapped.length === successItems.length &&
        mapped.every((item) => item.interactiveMap?.words.length)
      ) {
        return
      }
    }
  }

  async function waitForGeneration(
    item: GenerationResultItem,
    runId: number,
  ): Promise<GenerationResultItem> {
    let consecutivePollErrors = 0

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

      let data: {
        generation: {
          id?: string
          generationNo?: string
          variantGroupNo?: string | null
          variantIndex?: number | null
          variantCount?: number | null
          title?: string
          topic: string
          style?: string
          provider?: ImageProvider
          imageUrl: string | null
          cost: number
          status: string
          interactiveMap?: GenerationInteractiveMapPayload | null
          errorMessage?: string | null
          downloadFileName?: string | null
          watermarkEnabled?: boolean
          updatedAt?: string
        }
      }

      try {
        data = await apiFetch<{
          generation: {
            id?: string
            generationNo?: string
            variantGroupNo?: string | null
            variantIndex?: number | null
            variantCount?: number | null
            title?: string
            topic: string
            style?: string
            provider?: ImageProvider
            imageUrl: string | null
            cost: number
            status: string
            interactiveMap?: GenerationInteractiveMapPayload | null
            errorMessage?: string | null
            downloadFileName?: string | null
            watermarkEnabled?: boolean
            updatedAt?: string
          }
        }>(`/api/generations/${item.generationNo}`)
        consecutivePollErrors = 0
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          throw error
        }

        consecutivePollErrors += 1
        if (consecutivePollErrors >= 12) {
          throw error
        }
        continue
      }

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
      title: generation.title ?? generation.topic,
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
      selectedResult.downloadFileName ||
      `${selectedResult.title ?? selectedResult.topic ?? "vocab-card"}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  async function handleDownloadWithQr() {
    if (!selectedResult || !user || !isSuccessfulGeneration(selectedResult)) return
    const baseFileName =
      selectedResult.downloadFileName ||
      `${selectedResult.title ?? selectedResult.topic ?? "vocab-card"}.png`
    setDownloadingQr(true)
    setError(null)
    try {
      await downloadFileFromResponse(
        getGenerationAssetUrl(selectedResult.generationNo, "download-qr", {
          watermarkVersion: user.watermark.version,
          watermarkEnabled: selectedResult.watermarkEnabled,
        }),
        toQrDownloadFileName(baseFileName),
      )
      await refreshAccount()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("登录状态已失效，请重新登录")
      } else {
        setError(err instanceof Error ? err.message : "二维码图片下载失败")
      }
    } finally {
      setDownloadingQr(false)
    }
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
        link.download = item.downloadFileName || `${item.title ?? item.topic}.png`
        document.body.appendChild(link)
        link.click()
        link.remove()
        await sleep(400)
      }
    } finally {
      setDownloadingVariants(false)
    }
  }

  async function handleDownloadAllVariantsWithQr() {
    if (!user) return

    const successfulItems = resultItems.filter(isSuccessfulGeneration)
    if (!successfulItems.length) return

    setDownloadingVariants(true)
    setError(null)
    try {
      for (const item of successfulItems) {
        await downloadFileFromResponse(
          getGenerationAssetUrl(item.generationNo, "download-qr", {
            watermarkVersion: user.watermark.version,
            watermarkEnabled: item.watermarkEnabled,
          }),
          toQrDownloadFileName(
            item.downloadFileName || `${item.title ?? item.topic}.png`,
          ),
        )
        await sleep(400)
      }
      await refreshAccount()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("登录状态已失效，请重新登录")
      } else {
        setError(err instanceof Error ? err.message : "二维码图片下载失败")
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

  function dismissAudioCardAnnouncement() {
    try {
      window.localStorage.setItem(AUDIO_CARD_ANNOUNCEMENT_STORAGE_KEY, "1")
    } catch {
      // Ignore storage failures; closing the dialog should still work.
    }
    setAudioCardAnnouncementOpen(false)
  }

  function startLocalAudioCardDemo() {
    setMode("single")
    setInput(LOCAL_TRY_NOW_TOPIC)
    if (!ready || !user) return

    void run({
      topic: LOCAL_TRY_NOW_TOPIC,
      style,
      provider,
      aspectRatio,
      variantCount,
      watermarkEnabled: false,
    })
  }

  function handleTryAudioCardNow() {
    dismissAudioCardAnnouncement()
    if (localMode) {
      startLocalAudioCardDemo()
      return
    }

    router.push(getAudioCardPageUrl(DEMO_IMAGES[0]!.generationNo, user?.inviteCode))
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

  const selectedDemoImage = DEMO_IMAGES[demoIndex] ?? DEMO_IMAGES[0]!
  const selectedDemoAudioCardUrl = getAudioCardPageUrl(
    selectedDemoImage.generationNo,
    user?.inviteCode,
  )

  return (
    <section className="relative z-20 mx-auto max-w-6xl px-4 pb-24 pt-7 sm:px-6 md:pb-20 md:pt-12">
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
                ? `确认生成 ${pendingBatchRequest.items.length} 个主题词卡`
                : pendingGenerationRequest &&
                    pendingGenerationRequest.variantCount > 1
                  ? `确认生成 ${pendingGenerationRequest.variantCount} 张候选图`
                : "生成词卡需要一些时间"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingBatchRequest
                ? pendingBatchRequest.variantCount > 1
                   ? `本次会针对 ${pendingBatchRequest.items.length} 个主题生成候选词卡，每个主题并行生成 ${pendingBatchRequest.variantCount} 张，共 ${pendingBatchRequest.items.length * pendingBatchRequest.variantCount} 张词卡，消耗 ${getGenerationBatchVariantTotalCost(pendingBatchRequest.items.map((item) => item.provider ?? pendingBatchRequest.provider), pendingBatchRequest.variantCount)} credits（每主题 ${getGenerationVariantOption(pendingBatchRequest.variantCount).discountLabel}）。第一张候选词卡成功后即可在对应主题中预览，失败候选图会按分摊 credits 自动退回。`
                  : `本次将消耗 ${pendingBatchRequest.items.reduce((sum, item) => sum + getGenerationCost(item.provider ?? pendingBatchRequest.provider), 0)} credits。词卡会依次生成，页面会自动更新进度。部分词卡失败时会自动退回对应 credits。`
                : pendingGenerationRequest &&
                    pendingGenerationRequest.variantCount > 1
                  ? `本次会针对当前任务（同一个场景）并行生成 ${pendingGenerationRequest.variantCount} 张候选词卡，消耗 ${getGenerationVariantTotalCost(pendingGenerationRequest.provider, pendingGenerationRequest.variantCount)} credits（${getGenerationVariantOption(pendingGenerationRequest.variantCount).discountLabel}）。第一张成功后会立即显示，其他词卡会继续生成。部分词卡失败时会自动退回对应 credits。`
                : pendingGenerationRequest
                  ? "使用智能生成线路生成词卡时，通常会有 40-120 秒的加载时间。时间超出预期属于正常现象，请老师们耐心等待。确认后页面会持续等待，直到生成成功或后端返回失败。"
                  : "使用智能生成线路生成词卡时，通常会有 40-120 秒的加载时间。时间超出预期属于正常现象，请老师们耐心等待。确认后页面会持续等待，直到生成成功或后端返回失败。"}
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

      <Dialog
        open={audioCardAnnouncementOpen}
        onOpenChange={(open) => {
          if (open) {
            setAudioCardAnnouncementOpen(true)
            return
          }
          dismissAudioCardAnnouncement()
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="max-h-[92vh] gap-0 overflow-hidden rounded-[1.75rem] border-[#cdeaf6] bg-white p-0 shadow-[0_34px_100px_-54px_rgba(14,116,144,0.9)] sm:max-w-[27rem]"
        >
          <div className="relative aspect-[16/11] bg-[#edf9ff]">
            <Image
              src={IP_ASSETS.audioAnnouncement}
              alt=""
              fill
              sizes="432px"
              className="object-cover"
              priority
            />
          </div>
          <DialogHeader className="px-5 pt-5 text-left">
            <DialogTitle className="font-serif text-2xl leading-tight text-[#0f172a]">
              现在已经支持网页播放音频了
            </DialogTitle>
            <DialogDescription className="mt-2 text-sm leading-6 text-[#667782]">
              生成后的词卡可以打开成独立网页，点击单词就能播放发音，适合直接发给学生预习或课堂互动。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-row justify-end gap-2 px-5 pb-5 pt-4">
            <Button
              type="button"
              variant="ghost"
              className="rounded-full px-4 text-[#667782]"
              onClick={dismissAudioCardAnnouncement}
            >
              不用了
            </Button>
            <Button
              type="button"
              className="rounded-full bg-[#0ea5e9] px-5 font-semibold text-white shadow-[0_16px_32px_-22px_rgba(14,165,233,0.95)] hover:bg-[#0284c7]"
              onClick={handleTryAudioCardNow}
              disabled={localMode && (!ready || !user || busy)}
            >
              Try now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="relative">
        <div
          className="pointer-events-none absolute inset-x-0 top-[-7rem] -z-10 h-[34rem] overflow-hidden"
          aria-hidden="true"
        >
          <div className="absolute inset-x-0 top-0 h-[24rem] bg-[radial-gradient(ellipse_at_top,#e8f7ff_0%,rgba(232,247,255,0.7)_34%,rgba(250,248,244,0)_72%)]" />
          <div className="absolute left-1/2 top-10 h-72 w-[44rem] -translate-x-1/2 rounded-[50%] border border-[#b7e3f6]/55" />
          <div className="absolute left-1/2 top-20 h-80 w-[58rem] -translate-x-1/2 rounded-[50%] border border-[#dbeef6]/70" />
        </div>

        <div className="flex flex-col items-center text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#cdeaf6] bg-white/78 px-3 py-1.5 text-xs font-medium text-[#1681ad] shadow-[0_16px_44px_-34px_rgba(14,116,144,0.9)] backdrop-blur">
            <span className="relative h-7 w-7 overflow-hidden rounded-full border border-[#bfe5f8] bg-white">
              <Image
                src={IP_ASSETS.homeHero}
                alt=""
                fill
                sizes="28px"
                className="scale-125 object-cover"
              />
            </span>
            从主题到可播放词卡
          </div>

          <h1 className="mt-5 max-w-[22rem] font-serif text-4xl font-semibold leading-[1.08] text-balance sm:max-w-4xl sm:text-5xl lg:text-[4rem]">
            用
            <span className="relative mx-2 inline-block px-1 text-[#0ea5e9]">
              <span className="relative z-10 italic">AI</span>
              <span className="absolute inset-x-0 bottom-1 h-2 rotate-[-2deg] rounded-full bg-[#8bd8ff]/45" />
            </span>
            <span className="inline-block whitespace-nowrap">生成可播放英语词卡</span>
          </h1>
          <p className="mt-4 max-w-xs text-sm leading-6 text-pretty text-[#6d7680] sm:max-w-2xl sm:text-base">
            输入一个课堂主题，自动整理英语词汇、组织画面、生成插画，并变成能点击单词播放发音的教学卡片。
          </p>

          <Tabs
            value={mode}
            onValueChange={(value) => {
              const nextMode = value as WorkbenchMode
              workbenchModeRef.current = nextMode
              setMode(nextMode)
            }}
            className="mt-6 flex w-full flex-col items-center"
          >
            <TabsList className="grid h-auto w-full max-w-xs grid-cols-2 rounded-2xl border border-[#cfeaf7] bg-white/76 p-1 shadow-[0_20px_58px_-42px_rgba(14,116,144,0.9)] backdrop-blur sm:w-fit">
              <TabsTrigger
                value="single"
                className="rounded-xl px-5 py-2 text-sm font-semibold text-[#60717b] data-[state=active]:bg-[#0ea5e9] data-[state=active]:text-white data-[state=active]:shadow-[0_12px_26px_-18px_rgba(14,165,233,0.95)]"
              >
                单张生成
              </TabsTrigger>
              <TabsTrigger
                value="batch"
                className="rounded-xl px-5 py-2 text-sm font-semibold text-[#60717b] data-[state=active]:bg-[#0ea5e9] data-[state=active]:text-white data-[state=active]:shadow-[0_12px_26px_-18px_rgba(14,165,233,0.95)]"
              >
                批量生成
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="mt-5 flex w-full max-w-sm items-center gap-3 rounded-[1.35rem] border border-[#cdeaf6] bg-white/78 px-3 py-2.5 text-left shadow-[0_18px_46px_-38px_rgba(14,116,144,0.85)] backdrop-blur md:hidden">
            <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-[#bfe5f8] bg-white">
              <Image
                src={IP_ASSETS.homeHero}
                alt=""
                fill
                sizes="56px"
                className="scale-110 object-cover"
              />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-[#0f172a]">
                园丁鸟助教
              </span>
              <span className="mt-0.5 block text-xs leading-5 text-[#6d7680]">
                主题进来，词卡长出来
              </span>
            </span>
          </div>

          <form
            id="generate"
            onSubmit={handleSubmit}
            className="relative mt-6 w-full max-w-5xl sm:mt-8"
          >
            <div
              className="pointer-events-none absolute -right-3 -top-14 z-10 hidden lg:block xl:-right-8"
              aria-hidden="true"
            >
              <div className="relative">
                <div className="absolute inset-x-5 bottom-2 h-8 rounded-full bg-[#0f172a]/10 blur-xl" />
                <div className="relative overflow-hidden rounded-[1.7rem] border border-[#cdeaf6] bg-white p-2 shadow-[0_24px_68px_-44px_rgba(14,116,144,0.85)]">
                  <Image
                    src={IP_ASSETS.homeHero}
                    alt=""
                    width={180}
                    height={180}
                    priority
                    className="h-28 w-28 rounded-[1.25rem] object-cover xl:h-32 xl:w-32"
                  />
                </div>
                <div className="absolute -left-28 top-4 rounded-2xl border border-[#cdeaf6] bg-white/88 px-3 py-2 text-left shadow-[0_16px_38px_-30px_rgba(14,116,144,0.75)] backdrop-blur">
                  <div className="text-[11px] font-semibold text-[#0ea5e9]">
                    园丁鸟助教
                  </div>
                  <div className="mt-0.5 whitespace-nowrap text-[10px] leading-4 text-[#6d7680]">
                    主题进来，词卡长出来
                  </div>
                </div>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-[1.65rem] border border-[#c9e7f4] bg-white/88 p-3 text-left shadow-[0_34px_110px_-58px_rgba(14,116,144,0.88)] backdrop-blur focus-within:ring-2 focus-within:ring-[#7dd3fc] md:rounded-[2.2rem] md:p-5">
              <div
                className="pointer-events-none absolute inset-x-10 bottom-0 h-20 bg-[#dff5ff]/70 blur-3xl"
                aria-hidden="true"
              />
              <div className="relative">
                {mode === "single" ? (
                  <Textarea
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="输入一个主题，例如：机场候机厅的常见设施"
                    rows={2}
                    disabled={busy}
                    className="min-h-36 resize-none border-0 bg-transparent px-3 py-4 text-base shadow-none placeholder:text-[#9aa8b3] focus-visible:ring-0 focus-visible:ring-offset-0 sm:min-h-40 md:min-h-44"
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

            <div className="px-1 py-2 md:px-2">
              <Collapsible
                open={mobileSettingsOpen}
                onOpenChange={setMobileSettingsOpen}
                className="mb-3 md:hidden"
              >
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-2xl border border-[#d8ebf4] bg-white/78 px-3 py-3 text-left text-sm"
                  >
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0ea5e9] text-white">
                        <SlidersHorizontal className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block font-medium">生成设置</span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {STYLE_OPTIONS.find((item) => item.id === style)?.label ??
                            style}{" "}
                          · {selectedAspectRatioOption.label} ·{" "}
                          {mode === "batch" ? batchVariantCount : variantCount}x
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-medium text-muted-foreground">
                      {mobileSettingsOpen ? "收起" : "调整"}
                    </span>
                  </button>
                </CollapsibleTrigger>

                <CollapsibleContent>
                  <div className="mt-2 rounded-2xl border border-[#d8ebf4] bg-white/78 p-3">
                    <div className="grid gap-2">
                      <Select
                        value={style}
                        onValueChange={(value) => setStyle(value as CardStyle)}
                        disabled={busy || batchBusy}
                      >
                        <SelectTrigger
                          size="sm"
                          className="h-11 w-full rounded-xl border-border bg-card px-3 text-sm shadow-none"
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
                          className="h-11 w-full rounded-xl border-border bg-card px-3 text-sm shadow-none"
                          aria-label="选择图片比例"
                        >
                          <span
                            data-slot="select-value"
                            className="flex min-w-0 items-center gap-2"
                          >
                            <AspectRatioPreview
                              option={selectedAspectRatioOption}
                            />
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
                          triggerClassName="h-11 w-full rounded-xl bg-card text-sm"
                          onChange={setVariantCount}
                        />
                      ) : (
                        <VariantCountSelect
                          value={batchVariantCount}
                          provider={provider}
                          disabled={busy || batchBusy}
                          triggerPrefix="每主题"
                          tooltipMode="batch"
                          triggerClassName="h-11 w-full rounded-xl bg-card text-sm"
                          onChange={setBatchVariantCount}
                        />
                      )}
                    </div>
                  </div>
                </CollapsibleContent>
              </Collapsible>

              <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                <div className="hidden flex-wrap items-center gap-2 md:flex">
                  <Select
                    value={style}
                    onValueChange={(value) => setStyle(value as CardStyle)}
                    disabled={busy || batchBusy}
                  >
                    <SelectTrigger
                      size="sm"
                      className="h-9 min-w-[7rem] rounded-full border-[#d8ebf4] bg-white/70 px-3 text-xs shadow-none sm:text-sm"
                      aria-label="选择风格"
                    >
                      <span
                        data-slot="select-value"
                        className="flex min-w-0 items-center gap-2"
                      >
                        <span className="truncate">
                          {STYLE_OPTIONS.find((item) => item.id === style)
                            ?.label ?? style}
                        </span>
                      </span>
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
                      className="h-9 min-w-[7.75rem] rounded-full border-[#d8ebf4] bg-white/70 px-3 text-xs shadow-none sm:text-sm"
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

                <div className="flex w-full shrink-0 items-center gap-2 md:w-auto">
                  <Button
                    type="submit"
                    disabled={
                      mode === "batch"
                        ? !canSubmitBatch
                        : busy || !input.trim()
                    }
                    size="sm"
                    className="h-11 w-full rounded-full bg-[#a7dcff] px-5 text-sm font-semibold text-[#0f172a] shadow-[0_18px_42px_-28px_rgba(14,165,233,0.9)] hover:bg-[#86cdf7] md:h-11 md:w-auto md:px-5"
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
          </div>
        </form>

        {busy ? (
          <div className="mt-4 flex w-full max-w-2xl items-center gap-3 rounded-[1.25rem] border border-[#f0cf91] bg-[#fff7e8]/90 px-3 py-2.5 text-left shadow-[0_18px_45px_-38px_rgba(184,95,23,0.75)]">
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-[#f3d7aa] bg-white">
              <Image
                src={IP_ASSETS.generating}
                alt=""
                fill
                sizes="56px"
                className="object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-[#3b2617]">
                园丁鸟正在整理画面
              </div>
              <div className="mt-0.5 text-xs leading-5 text-[#7c5f3c]">
                通常需要 40-120 秒，页面会自动更新结果。
              </div>
            </div>
            <Loader2 className="hidden h-4 w-4 shrink-0 animate-spin text-[#b85f17] sm:block" />
          </div>
        ) : null}

        <p className="mt-3 text-xs leading-5 text-muted-foreground/70 sm:mt-4">
          {mode === "batch"
            ? "一行一个主题，适合一次准备一组教学词卡。"
            : "试试输入：机场候机厅 / 厨房用具 / 水族馆 / 高铁列车"}
        </p>

        {localMode ? null : (
          <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-amber-200/70 bg-amber-50/70 px-4 py-3 text-sm leading-6 text-amber-950 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
              <Gift className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                邀请计划：邀请一个人送 24 个 AI 点；好友充值后，还有 AI 点返还。
              </span>
            </div>
            <Link
              href={user ? "/dashboard/invitation" : "/login?mode=register"}
              className="shrink-0 text-xs font-medium underline underline-offset-4 hover:text-amber-800"
            >
              {user ? "查看邀请链接" : "注册后获取邀请链接"}
            </Link>
          </div>
        )}

        {mode === "batch" ? (
          localMode ? (
            <p className="mt-2 text-xs text-muted-foreground/70">
              本地单用户模式 · 使用已配置模型 ·{" "}
              {validBatchTopics.length > 0
                ? `每主题 ${batchVariantCount} 张 · 共 ${batchTotalVariantCount} 张图`
                : "一行一个主题"}
            </p>
          ) : (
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
          )
        ) : ready && user ? (
          <p className="mt-2 text-xs text-muted-foreground/70">
            {localMode ? (
              <>
                本地单用户模式 · 使用已配置模型 · {variantCount} 张
              </>
            ) : (
              <>
                当前余额 <span className="tabular-nums">{balance}</span>{" "}
                credits · 智能线路 · {variantCount} 张共 {generationCost}{" "}
                credits
                {variantCount > 1
                  ? ` · ${selectedVariantOption.discountLabel}`
                  : ""}
              </>
            )}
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
      </div>

      <div className="mt-10 sm:mt-14">
        {mode === "batch" && batch ? (
          <BatchResultPanel
            batch={batch}
            watermarkVersion={user?.watermark.version}
            qrDownloadUsage={user?.featureUsage?.qrDownload}
            inviteCode={user?.inviteCode}
            downloading={downloadingBatch}
            retrying={retryingBatch}
            exporting={exportingBatch}
            onDownloadAll={downloadAllCompleted}
            onDownloadAllWithQr={downloadAllCompletedWithQr}
            onQrDownloaded={refreshAccount}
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
              <div className="min-w-0">
                <h2 className="text-sm font-medium text-muted-foreground">
                  {hasVariantActivity
                    ? "你的候选图"
                    : localMode
                      ? "本地体验示例"
                      : "可互动示例"}
                </h2>
                {!hasVariantActivity ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {localMode
                      ? "点击生成后，即可打开音频词卡体验。"
                      : "点击尝试：点单词播放音频功能"}
                  </p>
                ) : null}
              </div>
              {!localMode && !hasVariantActivity && !busy ? (
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    {DEMO_IMAGES.map((_, index) => (
                      <button
                        key={index}
                        type="button"
                        aria-label={`查看第 ${index + 1} 个示例`}
                        aria-current={demoIndex === index ? "true" : undefined}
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
                      aria-label="查看上一个示例"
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
                      aria-label="查看下一个示例"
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
                generationType="vocab_card"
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
                downloadingCurrentWithQr={downloadingQr}
                qrDownloadUsage={user?.featureUsage?.qrDownload}
                inviteCode={user?.inviteCode}
                onSelect={handleVariantSelect}
                onUnavailableSelect={handleUnavailableVariantSelect}
                onDownloadCurrent={hasResult ? handleDownload : undefined}
                onDownloadCurrentWithQr={
                  hasResult ? handleDownloadWithQr : undefined
                }
                onDownloadAll={() => void handleDownloadAllVariants()}
                onDownloadAllWithQr={() => void handleDownloadAllVariantsWithQr()}
                onRegenerate={handleRegenerateCurrentGroup}
                onQualityFeedback={(generationNo) => {
                  setQualityFeedbackSource("single")
                  setQualityFeedbackGenerationNo(generationNo)
                  setQualityFeedbackOpen(true)
                }}
              />
            ) : localMode ? (
              <div className="overflow-hidden rounded-[1.35rem] border border-[#cdeaf6] bg-white shadow-[0_20px_58px_-42px_rgba(14,116,144,0.85)] md:rounded-3xl md:shadow-sm">
                <button
                  type="button"
                  className="group/demo relative block aspect-[16/9] w-full overflow-hidden bg-[#edf9ff] text-left outline-none focus-visible:ring-2 focus-visible:ring-[#0ea5e9] focus-visible:ring-offset-2"
                  aria-label="生成本地音频词卡体验示例"
                  onClick={startLocalAudioCardDemo}
                  disabled={busy || !ready || !user}
                >
                  <Image
                    src={IP_ASSETS.audioAnnouncement}
                    alt=""
                    fill
                    className="object-cover transition duration-500 group-hover/demo:scale-[1.025]"
                    priority
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#082f49]/72 via-[#082f49]/12 to-transparent opacity-85 transition group-hover/demo:opacity-95" />
                  <div className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-white/55 bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#075985] shadow-[0_12px_30px_-20px_rgba(8,47,73,0.65)] backdrop-blur">
                    <Volume2 className="h-3.5 w-3.5" />
                    本地模型生成
                  </div>
                  <div className="absolute bottom-3 left-3 right-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                    <div className="inline-flex max-w-full items-center gap-2 rounded-full bg-white/94 px-3 py-2 text-sm font-semibold text-[#0f172a] shadow-[0_14px_34px_-22px_rgba(8,47,73,0.75)] backdrop-blur sm:max-w-[78%]">
                      <MousePointerClick className="h-4 w-4 shrink-0 text-[#0ea5e9]" />
                      <span className="truncate">生成一张可播放音频词卡</span>
                    </div>
                    <span className="hidden items-center gap-1.5 rounded-full bg-[#0f172a]/88 px-3 py-2 text-xs font-medium text-white shadow-[0_14px_34px_-22px_rgba(15,23,42,0.9)] sm:inline-flex">
                      Try now
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </button>

                <div className="flex flex-col gap-3 border-t border-[#d8ebf4] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">
                      森林课堂 · Local demo
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      forest / tree / river · 使用首次配置的 URL 和 API Key
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      className="w-full rounded-full bg-[#0ea5e9] text-white hover:bg-[#0284c7] sm:w-auto"
                      onClick={startLocalAudioCardDemo}
                      disabled={busy || !ready || !user}
                    >
                      生成本地示例
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full rounded-full sm:w-auto"
                      onClick={() => setInput(LOCAL_TRY_NOW_TOPIC)}
                      disabled={busy}
                    >
                      填入示例主题
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="overflow-hidden rounded-[1.35rem] border border-border bg-card shadow-[0_20px_58px_-42px_rgba(44,33,25,0.85)] md:rounded-3xl md:shadow-sm">
                <Link
                  href={selectedDemoAudioCardUrl}
                  className="group/demo relative block aspect-[16/9] overflow-hidden bg-secondary outline-none focus-visible:ring-2 focus-visible:ring-[#0ea5e9] focus-visible:ring-offset-2"
                  aria-label={`打开 ${selectedDemoImage.caption} 的音频卡体验`}
                >
                  <Image
                    src={selectedDemoImage.src}
                    alt={selectedDemoImage.caption}
                    fill
                    className="object-cover transition duration-500 group-hover/demo:scale-[1.025]"
                    priority
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#20140d]/65 via-[#20140d]/10 to-transparent opacity-80 transition group-hover/demo:opacity-95" />
                  <div className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-white/55 bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#7a3f14] shadow-[0_12px_30px_-20px_rgba(32,20,13,0.65)] backdrop-blur">
                    <Volume2 className="h-3.5 w-3.5" />
                    可播放音频卡
                  </div>
                  <div className="absolute bottom-3 left-3 right-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                    <div className="inline-flex max-w-full items-center gap-2 rounded-full bg-white/94 px-3 py-2 text-sm font-semibold text-[#2b2119] shadow-[0_14px_34px_-22px_rgba(32,20,13,0.75)] backdrop-blur sm:max-w-[78%]">
                      <MousePointerClick className="h-4 w-4 shrink-0 text-[#f97316]" />
                      <span className="truncate">
                        点击尝试：点单词播放音频功能
                      </span>
                    </div>
                    <span className="hidden items-center gap-1.5 rounded-full bg-[#111827]/88 px-3 py-2 text-xs font-medium text-white shadow-[0_14px_34px_-22px_rgba(17,24,39,0.9)] sm:inline-flex">
                      跳转体验
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute right-4 top-14 max-w-[17rem] rounded-lg bg-[#111827]/92 px-3 py-2 text-xs leading-5 text-white opacity-0 shadow-xl transition duration-200 group-hover/demo:translate-y-0 group-hover/demo:opacity-100 group-focus-visible/demo:opacity-100 sm:translate-y-1"
                  >
                    跳到互动音频页后，点击图片里的英文单词即可听发音。
                  </div>
                </Link>

                <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">
                      {selectedDemoImage.caption}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {selectedDemoImage.hint} · 悬停图片查看提示，点击进入音频体验
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Button
                      variant="default"
                      size="sm"
                      className="w-full rounded-full bg-[#f97316] text-white hover:bg-[#ea580c] sm:w-auto"
                      asChild
                    >
                      <Link href={selectedDemoAudioCardUrl}>
                        体验音频卡
                      </Link>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full rounded-full sm:w-auto"
                      onClick={() => setInput(selectedDemoImage.prompt)}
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
