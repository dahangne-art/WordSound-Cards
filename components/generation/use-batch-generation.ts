"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { ApiError, apiFetch } from "@/lib/api-client"
import { queueFailedBatchItemsOptimistically } from "@/lib/generation-batch-state"
import { getGenerationAssetUrl } from "@/lib/generation-assets"
import { getCompletedGenerationBatchItems } from "@/lib/generation-batch-progress"
import type {
  CardStyle,
  GenerationBatchCreateItem,
  GenerationBatchExportPayload,
  GenerationBatchPayload,
  ImageAspectRatio,
  ImageProvider,
} from "@/types/generator"

type DraftPayload = {
  mode: "single" | "batch"
  singleInput: string
  batchInput: string
  batchItems?: GenerationBatchCreateItem[]
  style: CardStyle
  provider: ImageProvider
  aspectRatio?: ImageAspectRatio
  batchWatermarkEnabled: boolean
  updatedAt: string
}

function isTerminalBatchStatus(status?: string | null) {
  return (
    status === "success" ||
    status === "failed" ||
    status === "partial_success" ||
    status === "cancelled"
  )
}

function createRequestId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function compactId(value: string, maxLength: number) {
  return value.replace(/[^a-z0-9]/gi, "").slice(0, maxLength)
}

export function createWorkbenchRequestId(sessionId?: string | null) {
  const requestId = compactId(createRequestId(), 32)
  const sessionPrefix = sessionId ? compactId(sessionId, 12) : ""

  return sessionPrefix ? `${sessionPrefix}-${requestId}` : requestId
}

const WORKBENCH_SESSION_KEY = "generation-workbench-session"

function shouldReuseWorkbenchSession() {
  const [navigation] = performance.getEntriesByType(
    "navigation",
  ) as PerformanceNavigationTiming[]

  return navigation?.type === "reload" || navigation?.type === "back_forward"
}

function getWorkbenchSessionId() {
  if (typeof window === "undefined") {
    return createRequestId()
  }

  const existing = window.sessionStorage.getItem(WORKBENCH_SESSION_KEY)
  // Duplicate tabs inherit sessionStorage; give fresh navigations their own draft.
  if (existing && shouldReuseWorkbenchSession()) return existing

  const sessionId = createRequestId()
  window.sessionStorage.setItem(WORKBENCH_SESSION_KEY, sessionId)
  return sessionId
}

function draftKey(userId?: string | null, sessionId?: string | null) {
  return userId && sessionId ? `generation-draft:${userId}:${sessionId}` : null
}

function activeBatchKey(userId?: string | null, sessionId?: string | null) {
  return userId && sessionId
    ? `active-generation-batch:${userId}:${sessionId}`
    : null
}

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function runDetachedRefresh(onRefresh?: () => Promise<void>) {
  const refreshPromise = onRefresh?.()
  if (!refreshPromise) return

  void refreshPromise.catch((error) => {
    console.error("[batch-generation] detached refresh failed:", error)
  })
}

export function useBatchGeneration({
  userId,
  watermarkVersion,
  onSessionExpired,
  onRefresh,
}: {
  userId?: string | null
  watermarkVersion?: number | null
  onSessionExpired?: () => void
  onRefresh?: () => Promise<void>
}) {
  const [activeBatchNo, setActiveBatchNo] = useState<string | null>(null)
  const [batch, setBatch] = useState<GenerationBatchPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [workbenchSessionId, setWorkbenchSessionId] = useState<string | null>(
    null,
  )
  const retryingRef = useRef(false)

  const completedItems = useMemo(
    () => (batch ? getCompletedGenerationBatchItems(batch) : []),
    [batch],
  )

  const saveDraft = useCallback(
    (draft: Omit<DraftPayload, "updatedAt">) => {
      const key = draftKey(userId, workbenchSessionId)
      if (!key) return
      window.sessionStorage.setItem(
        key,
        JSON.stringify({
          ...draft,
          updatedAt: new Date().toISOString(),
        }),
      )
    },
    [userId, workbenchSessionId],
  )

  const loadDraft = useCallback((): DraftPayload | null => {
    const key = draftKey(userId, workbenchSessionId)
    if (!key) return null

    const raw = window.sessionStorage.getItem(key)
    if (!raw) return null

    try {
      const draft = JSON.parse(raw) as DraftPayload
      const activeKey = activeBatchKey(userId, workbenchSessionId)
      const hasSubmittedBatch = activeKey
        ? Boolean(window.sessionStorage.getItem(activeKey))
        : false

      if (hasSubmittedBatch && draft.mode === "batch") {
        return {
          ...draft,
          batchInput: "",
          batchItems: [],
          batchWatermarkEnabled: Boolean(draft.batchWatermarkEnabled),
        }
      }

      return {
        ...draft,
        batchWatermarkEnabled: Boolean(draft.batchWatermarkEnabled),
      }
    } catch {
      window.sessionStorage.removeItem(key)
      return null
    }
  }, [userId, workbenchSessionId])

  const persistActiveBatch = useCallback(
    (batchNo: string | null) => {
      const key = activeBatchKey(userId, workbenchSessionId)
      if (!key) return

      if (!batchNo) {
        window.sessionStorage.removeItem(key)
        return
      }

      window.sessionStorage.setItem(
        key,
        JSON.stringify({
          batchNo,
          createdAt: new Date().toISOString(),
        }),
      )
    },
    [userId, workbenchSessionId],
  )

  const loadBatch = useCallback(
    async (
      batchNo: string,
      options?: {
        restoreActive?: boolean
      },
    ) => {
      try {
        const data = await apiFetch<{ batch: GenerationBatchPayload }>(
          `/api/generation-batches/${batchNo}`,
        )

        if (isTerminalBatchStatus(data.batch.status)) {
          persistActiveBatch(null)
          setActiveBatchNo(null)

          if (options?.restoreActive) {
            setBatch(null)
            return data.batch
          }
        }

        setBatch((current) => {
          if (current?.batchNo === data.batch.batchNo && current.updatedAt === data.batch.updatedAt) {
            return current
          }
          return data.batch
        })

        if (!isTerminalBatchStatus(data.batch.status)) {
          setActiveBatchNo(data.batch.batchNo)
        }

        return data.batch
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          onSessionExpired?.()
        }
        if (err instanceof ApiError && err.status === 404) {
          persistActiveBatch(null)
          setActiveBatchNo(null)
          setBatch(null)
        }
        throw err
      }
    },
    [onSessionExpired, persistActiveBatch],
  )

  const createBatch = useCallback(
    async (input: {
      topics?: string[]
      items?: GenerationBatchCreateItem[]
      style: CardStyle
      provider: ImageProvider
      aspectRatio?: ImageAspectRatio
      watermarkEnabled?: boolean
    }) => {
      setCreating(true)
      setError(null)

      try {
        const data = await apiFetch<{ batch: GenerationBatchPayload }>(
          "/api/generation-batches",
          {
            method: "POST",
            body: JSON.stringify({
              ...input,
              requestId: createWorkbenchRequestId(workbenchSessionId),
            }),
          },
        )

        setBatch(data.batch)
        setActiveBatchNo(data.batch.batchNo)
        persistActiveBatch(data.batch.batchNo)
        setCreating(false)
        runDetachedRefresh(onRefresh)
        return data.batch
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "批量生成创建失败，请稍后重试"
        setError(message)
        if (err instanceof ApiError && err.status === 401) {
          onSessionExpired?.()
        }
        throw err
      } finally {
        setCreating(false)
      }
    },
    [onRefresh, onSessionExpired, persistActiveBatch, workbenchSessionId],
  )

  const downloadAllCompleted = useCallback(async () => {
    if (!completedItems.length) return

    setDownloading(true)
    try {
      for (const item of completedItems) {
        const link = document.createElement("a")
        link.href = getGenerationAssetUrl(
          item.generationNo,
          "download",
          {
            watermarkVersion,
            watermarkEnabled: item.watermarkEnabled,
          },
        )
        link.download = item.downloadFileName || `${item.topic}.png`
        document.body.appendChild(link)
        link.click()
        link.remove()
        await sleep(400)
      }
    } finally {
      setDownloading(false)
    }
  }, [completedItems, watermarkVersion])

  const retryFailedItems = useCallback(async () => {
    if (!batch?.batchNo || batch.failedCount <= 0 || retryingRef.current) {
      return batch ?? null
    }

    const batchBeforeRetry = batch
    retryingRef.current = true
    setRetrying(true)
    setError(null)
    setBatch((current) =>
      current?.batchNo === batchBeforeRetry.batchNo
        ? queueFailedBatchItemsOptimistically(current)
        : current,
    )

    try {
      const data = await apiFetch<{ batch: GenerationBatchPayload }>(
        `/api/generation-batches/${batchBeforeRetry.batchNo}/retry-failed`,
        {
          method: "POST",
        },
      )

      setBatch(data.batch)
      runDetachedRefresh(onRefresh)
      return data.batch
    } catch (err) {
      const message = err instanceof Error ? err.message : "失败项重试失败"
      setError(message)
      try {
        await loadBatch(batchBeforeRetry.batchNo)
      } catch {
        setBatch((current) =>
          current?.batchNo === batchBeforeRetry.batchNo
            ? batchBeforeRetry
            : current,
        )
      }
      throw err
    } finally {
      retryingRef.current = false
      setRetrying(false)
    }
  }, [batch, loadBatch, onRefresh])

  const exportZip = useCallback(async () => {
    if (!batch?.batchNo || completedItems.length <= 0) return null

    setExporting(true)
    try {
      setError(null)
      const created = await apiFetch<{ export: GenerationBatchExportPayload }>(
        `/api/generation-batches/${batch.batchNo}/exports`,
        {
          method: "POST",
        },
      )

      let exportRecord = created.export
      for (let attempt = 0; attempt < 60 && exportRecord.status === "processing"; attempt += 1) {
        await sleep(1500)
        const next = await apiFetch<{ export: GenerationBatchExportPayload }>(
          `/api/generation-batches/${batch.batchNo}/exports/${exportRecord.exportNo}`,
        )
        exportRecord = next.export
      }

      if (exportRecord.status !== "success") {
        throw new Error(exportRecord.errorMessage || "批量导出失败，请稍后重试")
      }

      const link = document.createElement("a")
      link.href = `/api/generation-batches/${batch.batchNo}/exports/${exportRecord.exportNo}/asset`
      link.download = `${batch.batchNo}.zip`
      document.body.appendChild(link)
      link.click()
      link.remove()
      await loadBatch(batch.batchNo)
      return exportRecord
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "批量导出失败，请稍后重试"
      setError(message)
      throw err
    } finally {
      setExporting(false)
    }
  }, [batch?.batchNo, completedItems.length, loadBatch])

  useEffect(() => {
    setWorkbenchSessionId(getWorkbenchSessionId())
  }, [])

  useEffect(() => {
    if (!userId) {
      setActiveBatchNo(null)
      setBatch(null)
      return
    }

    const key = activeBatchKey(userId, workbenchSessionId)
    if (!key) return

    const raw = window.sessionStorage.getItem(key)
    if (!raw) return

    try {
      const parsed = JSON.parse(raw) as { batchNo?: string; createdAt?: string }
      if (parsed.batchNo) {
        setActiveBatchNo(parsed.batchNo)
        void loadBatch(parsed.batchNo, { restoreActive: true }).catch((err) => {
          console.error("[batch-generation] restore failed:", err)
        })
      }
    } catch {
      window.sessionStorage.removeItem(key)
    }
  }, [loadBatch, userId, workbenchSessionId])

  useEffect(() => {
    if (!activeBatchNo || isTerminalBatchStatus(batch?.status)) {
      return
    }

    let cancelled = false
    let intervalId: number | null = null
    const currentBatchNo = activeBatchNo

    async function tick() {
      if (cancelled) return
      try {
        const next = await loadBatch(currentBatchNo)
        if (isTerminalBatchStatus(next.status)) {
          runDetachedRefresh(onRefresh)
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) return
        console.error("[batch-generation] poll failed:", err)
      }
    }

    function schedule() {
      const createdAt = batch?.createdAt ? new Date(batch.createdAt).getTime() : Date.now()
      const elapsed = Date.now() - createdAt
      const delay =
        typeof document !== "undefined" && document.visibilityState === "hidden"
          ? 30000
          : elapsed > 2 * 60 * 1000
            ? 8000
            : 3000

      intervalId = window.setInterval(() => {
        void tick()
      }, delay)
    }

    void tick()
    schedule()

    const handleVisibilityChange = () => {
      if (intervalId) {
        window.clearInterval(intervalId)
      }
      void tick()
      schedule()
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      cancelled = true
      if (intervalId) {
        window.clearInterval(intervalId)
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [activeBatchNo, batch?.createdAt, batch?.status, loadBatch, onRefresh])

  return {
    activeBatchNo,
    batch,
    batchError: error,
    workbenchSessionId,
    creatingBatch: creating,
    retryingBatch: retrying,
    downloadingBatch: downloading,
    exportingBatch: exporting,
    completedItems,
    createBatch,
    loadBatch,
    saveDraft,
    loadDraft,
    downloadAllCompleted,
    retryFailedItems,
    exportZip,
  }
}
