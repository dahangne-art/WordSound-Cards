"use client"

import { useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { AlertCircle, CheckCircle2 } from "lucide-react"
import { toast } from "sonner"

import {
  ImagePromptComposer,
} from "@/components/image-studio/image-prompt-composer"
import type { ImageStudioMode } from "@/components/image-studio/generation-mode-switch"
import { PromptGallerySection } from "@/components/image-studio/prompt-gallery-section"
import { GenerationVariantPanel } from "@/components/generation/generation-variant-panel"
import type { GenerationVariantPanelItem } from "@/components/generation/generation-variant-types"
import { GenerationQualityFeedbackDialog } from "@/components/generation/generation-quality-feedback-dialog"
import { Button } from "@/components/ui/button"
import { ApiError, apiFetch } from "@/lib/api-client"
import { useAuth } from "@/lib/auth-context"
import {
  DEFAULT_IMAGE_PROVIDER,
  getGenerationCost,
  getGenerationVariantTotalCost,
  getGenerationVariantUnitCosts,
  type GenerationVariantCount,
} from "@/lib/packages"
import { getGenerationAssetUrl } from "@/lib/generation-assets"
import { DEFAULT_IMAGE_ASPECT_RATIO } from "@/types/generator"
import type {
  GenerationBatchPayload,
  GenerationInteractiveMapPayload,
  GenerationStatus,
  ImageAspectRatio,
  ImageProvider,
} from "@/types/generator"

type GenerationApiPayload = {
  id?: string
  generationNo?: string
  variantGroupNo?: string | null
  variantIndex?: number | null
  variantCount?: number | null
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
}

type ReferenceImageItem = {
  url: string
  fileName: string
  mediaType?: string
  size?: number
}

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function normalizeStatus(status: string): GenerationStatus {
  if (status === "queued" || status === "processing" || status === "success") {
    return status
  }
  return "failed"
}

function makeRequestId(prefix: string) {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "")
      : `${Date.now()}${Math.random().toString(36).slice(2)}`
  return `${prefix}-${random}`.slice(0, 48)
}

function summarizePrompt(prompt: string) {
  const text = prompt.replace(/\s+/g, " ").trim()
  if (text.length <= 42) return text
  return `${text.slice(0, 42)}...`
}

function getBatchLines(prompt: string) {
  return prompt
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*·•]\s*|\d+[.)、]\s*)/, "").trim())
    .filter(Boolean)
    .slice(0, 20)
}

function mapGeneration(input: GenerationApiPayload): GenerationVariantPanelItem | null {
  if (!input.generationNo) return null

  return {
    id: input.id,
    generationNo: input.generationNo,
    variantGroupNo: input.variantGroupNo ?? null,
    variantIndex: input.variantIndex ?? null,
    variantCount: input.variantCount ?? null,
    generationType: input.generationType ?? "image",
    title: input.title ?? input.topic,
    topic: input.topic,
    style: input.style,
    provider: input.provider,
    imageUrl: input.imageUrl,
    cost: input.cost,
    status: normalizeStatus(input.status),
    interactiveMap: input.interactiveMap ?? null,
    errorMessage: input.errorMessage ?? null,
    downloadFileName: input.downloadFileName ?? null,
    watermarkEnabled: Boolean(input.watermarkEnabled),
    updatedAt: input.updatedAt,
  }
}

function isSuccessful(item: GenerationVariantPanelItem) {
  return item.status === "success" && Boolean(item.imageUrl)
}

export function ImageStudioPage() {
  const router = useRouter()
  const { user, balance, ready, refresh, refreshGenerations } = useAuth()
  const [prompt, setPrompt] = useState("")
  const [mode, setMode] = useState<ImageStudioMode>("image")
  const [aspectRatio, setAspectRatio] = useState<ImageAspectRatio>(
    DEFAULT_IMAGE_ASPECT_RATIO,
  )
  const [variantCount, setVariantCount] = useState<GenerationVariantCount>(1)
  const [referenceImages, setReferenceImages] = useState<ReferenceImageItem[]>([])
  const [referenceUploading, setReferenceUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [resultItems, setResultItems] = useState<GenerationVariantPanelItem[]>([])
  const [selectedGenerationNo, setSelectedGenerationNo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [batch, setBatch] = useState<GenerationBatchPayload | null>(null)
  const [downloadingAll, setDownloadingAll] = useState(false)
  const [qualityFeedbackGenerationNo, setQualityFeedbackGenerationNo] =
    useState<string | null>(null)
  const [gallerySnapshot, setGallerySnapshot] = useState<{
    galleryItemId?: string
    gallerySlug?: string
    title?: string
  } | null>(null)
  const runIdRef = useRef(0)
  const composerRef = useRef<HTMLDivElement | null>(null)

  const batchLines = useMemo(() => getBatchLines(prompt), [prompt])
  const estimatedCost = useMemo(() => {
    const unit = getGenerationVariantTotalCost(DEFAULT_IMAGE_PROVIDER, variantCount)
    if (mode === "batch") {
      return Math.max(1, batchLines.length) * unit
    }
    return unit
  }, [batchLines.length, mode, variantCount])

  function updateItem(next: GenerationVariantPanelItem, runId: number) {
    if (runIdRef.current !== runId) return
    setResultItems((current) =>
      current.map((item) =>
        item.generationNo === next.generationNo ? { ...item, ...next } : item,
      ),
    )
  }

  async function waitForGeneration(
    item: GenerationVariantPanelItem,
    runId: number,
  ) {
    let consecutiveErrors = 0

    for (;;) {
      if (runIdRef.current !== runId) return item
      await sleep(1800)
      if (runIdRef.current !== runId) return item

      try {
        const data = await apiFetch<{ generation: GenerationApiPayload }>(
          `/api/generations/${item.generationNo}?_=${Date.now()}`,
          { cache: "no-store" },
        )
        consecutiveErrors = 0
        const next = mapGeneration(data.generation)
        if (!next) return item
        updateItem(next, runId)
        if (next.status === "success" || next.status === "failed") {
          return next
        }
      } catch (pollError) {
        if (pollError instanceof ApiError && pollError.status === 401) {
          throw pollError
        }
        consecutiveErrors += 1
        if (consecutiveErrors >= 10) throw pollError
      }
    }
  }

  function downloadItem(item: GenerationVariantPanelItem) {
    if (!user || item.status !== "success" || !item.imageUrl) return
    const link = document.createElement("a")
    link.href = getGenerationAssetUrl(item.generationNo, "download", {
      watermarkVersion: user.watermark.version,
      watermarkEnabled: item.watermarkEnabled,
    })
    link.download = item.downloadFileName || `${item.title ?? item.topic}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  function downloadSelected() {
    const selected =
      resultItems.find((item) => item.generationNo === selectedGenerationNo) ??
      resultItems.find(isSuccessful)
    if (selected) downloadItem(selected)
  }

  async function uploadReferenceImages(files: FileList) {
    if (!user) {
      router.push("/login?next=/")
      return
    }
    const selectedFiles = Array.from(files)
    if (!selectedFiles.length) return

    const availableSlots = Math.max(0, 4 - referenceImages.length)
    if (availableSlots <= 0) {
      setError("最多上传 4 张参考图。")
      return
    }
    const acceptedFiles = selectedFiles.slice(0, availableSlots)
    if (acceptedFiles.length < selectedFiles.length) {
      setError("最多上传 4 张参考图，已忽略超出的图片。")
    }

    setReferenceUploading(true)
    try {
      const uploaded: ReferenceImageItem[] = []
      for (const file of acceptedFiles) {
        const formData = new FormData()
        formData.append("file", file)
        const data = await apiFetch<{ referenceImage: ReferenceImageItem }>(
          "/api/generation-reference-images",
          {
            method: "POST",
            body: formData,
          },
        )
        uploaded.push(data.referenceImage)
      }
      setReferenceImages((current) => {
        const seen = new Set(current.map((item) => item.url))
        return [
          ...current,
          ...uploaded.filter((item) => {
            if (seen.has(item.url)) return false
            seen.add(item.url)
            return true
          }),
        ].slice(0, 4)
      })
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "参考图上传失败")
    } finally {
      setReferenceUploading(false)
    }
  }

  async function downloadAll() {
    const items = resultItems.filter(isSuccessful)
    setDownloadingAll(true)
    try {
      for (const item of items) {
        downloadItem(item)
        await sleep(350)
      }
    } finally {
      setDownloadingAll(false)
    }
  }

  async function submitSingleImage() {
    const text = prompt.trim()
    if (!text) return
    if (!user) {
      router.push("/login?next=/")
      return
    }

    const runId = runIdRef.current + 1
    runIdRef.current = runId
    setBusy(true)
    setError(null)
    setBatch(null)
    setSelectedGenerationNo(null)
    const costs = getGenerationVariantUnitCosts(DEFAULT_IMAGE_PROVIDER, variantCount)
    setResultItems(
      Array.from({ length: variantCount }, (_, index) => ({
        generationNo: `pending-${runId}-${index + 1}`,
        variantIndex: index + 1,
        variantCount,
        generationType: "image",
        title: summarizePrompt(gallerySnapshot?.title || text),
        topic: summarizePrompt(gallerySnapshot?.title || text),
        style: "scene",
        provider: DEFAULT_IMAGE_PROVIDER,
        imageUrl: null,
        cost: costs[index] ?? getGenerationCost(DEFAULT_IMAGE_PROVIDER),
        status: "processing",
        watermarkEnabled: false,
      })),
    )

    try {
      const data = await apiFetch<{
        generation: GenerationApiPayload
        generations?: GenerationApiPayload[]
      }>("/api/generations", {
        method: "POST",
        body: JSON.stringify({
          generationType: "image",
          prompt: text,
          topic: summarizePrompt(gallerySnapshot?.title || text),
          style: "scene",
          provider: DEFAULT_IMAGE_PROVIDER,
          aspectRatio,
          variantCount,
          watermarkEnabled: false,
          referenceImageUrls: referenceImages.map((image) => image.url),
          requestId: makeRequestId("img"),
          galleryItemId: gallerySnapshot?.galleryItemId ?? null,
          gallerySlug: gallerySnapshot?.gallerySlug ?? null,
        }),
      })

      if (runIdRef.current !== runId) return
      const created = (data.generations?.length ? data.generations : [data.generation])
        .map(mapGeneration)
        .filter((item): item is GenerationVariantPanelItem => Boolean(item))
      if (!created.length) throw new Error("生成任务创建失败")

      setResultItems(created)
      setSelectedGenerationNo(
        created.find(isSuccessful)?.generationNo ?? created[0]?.generationNo ?? null,
      )
      await Promise.allSettled([refresh(), refreshGenerations()])

      const finalItems = await Promise.all(
        created.map((item) =>
          item.status === "success" || item.status === "failed"
            ? item
            : waitForGeneration(item, runId),
        ),
      )
      if (runIdRef.current !== runId) return
      setResultItems(finalItems)
      setSelectedGenerationNo(
        finalItems.find(isSuccessful)?.generationNo ??
          finalItems[0]?.generationNo ??
          null,
      )
      await Promise.allSettled([refresh(), refreshGenerations()])

      const successCount = finalItems.filter(isSuccessful).length
      if (successCount <= 0) {
        setError("本组图片生成失败，失败部分 credits 会按现有规则退回。")
      } else if (successCount < finalItems.length) {
        setError(
          `已完成 ${successCount} 张，失败 ${
            finalItems.length - successCount
          } 张，失败部分 credits 会自动退回。`,
        )
      }
    } catch (submitError) {
      const message =
        submitError instanceof Error ? submitError.message : "图片生成失败"
      setError(message)
      setResultItems((current) =>
        current.every((item) => item.generationNo.startsWith(`pending-${runId}-`))
          ? []
          : current,
      )
      if (submitError instanceof ApiError && submitError.status === 401) {
        router.push("/login?next=/")
      }
    } finally {
      if (runIdRef.current === runId) setBusy(false)
    }
  }

  async function submitBatchImages() {
    if (!user) {
      router.push("/login?next=/")
      return
    }
    if (batchLines.length < 2) {
      setError("批量模式至少需要 2 行提示词。")
      return
    }

    setBusy(true)
    setError(null)
    setResultItems([])
    setBatch(null)
    try {
      const data = await apiFetch<{ batch: GenerationBatchPayload }>(
        "/api/generation-batches",
        {
          method: "POST",
          body: JSON.stringify({
            generationType: "image",
            items: batchLines.map((line) => ({
              topic: summarizePrompt(line),
              prompt: line,
              style: "scene",
              provider: DEFAULT_IMAGE_PROVIDER,
              aspectRatio,
            })),
            style: "scene",
            provider: DEFAULT_IMAGE_PROVIDER,
            aspectRatio,
            variantCount,
            watermarkEnabled: false,
            requestId: makeRequestId("imgb"),
          }),
        },
      )
      setBatch(data.batch)
      toast.success("批量图片任务已创建")
      await Promise.allSettled([refresh(), refreshGenerations()])
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "批量任务创建失败")
      if (submitError instanceof ApiError && submitError.status === 401) {
        router.push("/login?next=/")
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleSubmit() {
    if (mode === "word-card") {
      router.push("/word-card")
      return
    }
    if (mode === "batch") {
      await submitBatchImages()
      return
    }
    await submitSingleImage()
  }

  return (
    <div className="bg-[linear-gradient(180deg,#fbfaf7_0%,#f7fcff_34%,#f8fafc_64%,#f7f4ef_100%)]">
      <div ref={composerRef}>
        <ImagePromptComposer
          prompt={prompt}
          mode={mode}
          aspectRatio={aspectRatio}
          variantCount={variantCount}
          busy={busy}
          authenticated={Boolean(user)}
          balance={balance}
          estimatedCost={estimatedCost}
          onPromptChange={setPrompt}
          onAspectRatioChange={setAspectRatio}
          onVariantCountChange={setVariantCount}
          referenceImages={referenceImages}
          referenceUploading={referenceUploading}
          onReferenceUploadRequest={() => router.push("/login?next=/")}
          onReferenceFilesSelected={(files) => void uploadReferenceImages(files)}
          onRemoveReferenceImage={(url) =>
            setReferenceImages((current) =>
              current.filter((image) => image.url !== url),
            )
          }
          onSubmit={() => void handleSubmit()}
        />
      </div>

      {error || resultItems.length > 0 || batch ? (
        <section className="mx-auto w-full max-w-6xl px-4 py-4">
          {error ? (
            <div className="mb-4 flex items-start gap-2 rounded-[8px] border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          {resultItems.length > 0 ? (
            <GenerationVariantPanel
              items={resultItems}
              resultMode="image"
              selectedGenerationNo={selectedGenerationNo}
              watermarkVersion={user?.watermark.version}
              styleLabel="园丁生图"
              downloadingAll={downloadingAll}
              totalCostCredits={estimatedCost}
              hotspotVariant="invisible"
              onSelect={setSelectedGenerationNo}
              onUnavailableSelect={(item) => {
                setError(
                  item.status === "failed"
                    ? item.errorMessage || "这张图片生成失败"
                    : "这张图片还在生成中",
                )
              }}
              onDownloadCurrent={downloadSelected}
              onDownloadAll={() => void downloadAll()}
              onRegenerate={() => void submitSingleImage()}
              onQualityFeedback={setQualityFeedbackGenerationNo}
            />
          ) : null}

          {batch ? (
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    批量图片任务已创建
                  </div>
                  <div className="mt-1 text-xs leading-5 text-muted-foreground">
                    {batch.batchNo} · {batch.topicCount ?? batch.totalCount} 个提示词 ·
                    每个 {batch.variantCount ?? variantCount}x · 共{" "}
                    {batch.totalCostCredits} credits
                  </div>
                </div>
                <Button variant="outline" className="rounded-full" asChild>
                  <a href="/dashboard/history">查看批量进度</a>
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <PromptGallerySection
        onUsePrompt={(input) => {
          setPrompt((current) => {
            if (
              input.replaceOnlyIfCurrentPrompt !== undefined &&
              current !== input.replaceOnlyIfCurrentPrompt
            ) {
              return current
            }
            return input.prompt
          })
          setGallerySnapshot({
            galleryItemId: input.galleryItemId,
            gallerySlug: input.gallerySlug,
            title: input.title,
          })
          if (input.scrollToComposer ?? true) {
            setMode("image")
            composerRef.current?.scrollIntoView({ behavior: "auto", block: "start" })
          }
        }}
      />

      <GenerationQualityFeedbackDialog
        open={Boolean(qualityFeedbackGenerationNo)}
        generationNo={qualityFeedbackGenerationNo}
        defaultEmail={user?.email}
        defaultPhone={user?.phone}
        onOpenChange={(open) => {
          if (!open) setQualityFeedbackGenerationNo(null)
        }}
        onRegenerationCreated={(generation) => {
          setQualityFeedbackGenerationNo(null)
          const mapped = mapGeneration(generation as GenerationApiPayload)
          if (mapped) {
            setResultItems((current) => [mapped, ...current])
            setSelectedGenerationNo(mapped.generationNo)
          }
          void Promise.allSettled([refresh(), refreshGenerations()])
        }}
        onContactSubmitted={() => {
          setQualityFeedbackGenerationNo(null)
          toast.success("已记录反馈")
        }}
      />
    </div>
  )
}
