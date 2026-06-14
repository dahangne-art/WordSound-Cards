import "server-only"

import { db } from "@/src/server/db"
import {
  LAYER_DEMO_IMAGE_COST_CREDITS,
  LAYER_DEMO_VIDEO_COST_CREDITS,
} from "@/src/server/config/business"
import {
  readLayerDemoJob,
  updateLayerDemoJob,
} from "@/src/server/services/layer-demo-job-store"
import {
  applyWalletChange,
  applyWalletRefundFromOriginalConsume,
  getWalletByUserId,
} from "@/src/server/services/wallet-service"
import { nowIso } from "@/src/server/utils/time"
import type { LayerDemoJob, LayerDemoJobType } from "@/types/layer-demo"

type Executor = any

function trimRemark(value: string) {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim()
}

export function getLayerDemoJobCostCredits(type: LayerDemoJobType) {
  if (type === "root_image") return LAYER_DEMO_IMAGE_COST_CREDITS
  if (type === "detail_image") return LAYER_DEMO_IMAGE_COST_CREDITS
  if (type === "transition_video") return LAYER_DEMO_VIDEO_COST_CREDITS
  if (type === "loop_video") return LAYER_DEMO_VIDEO_COST_CREDITS

  return 0
}

export function isLayerDemoChargeableJobType(type: LayerDemoJobType) {
  return getLayerDemoJobCostCredits(type) > 0
}

function isChargedBilling(job: LayerDemoJob) {
  return job.billing?.status === "charged" || Boolean(job.billing?.chargedAt)
}

function isRefundedBilling(job: LayerDemoJob) {
  return job.billing?.status === "refunded" || Boolean(job.billing?.refundedAt)
}

export async function assertLayerDemoCreditsAvailable(input: {
  userId: number
  jobType: LayerDemoJobType
  message?: string
}) {
  const costCredits = getLayerDemoJobCostCredits(input.jobType)
  if (costCredits <= 0) return

  const wallet = await getWalletByUserId(input.userId)
  if (wallet.availableCredits < costCredits) {
    throw new Error(input.message ?? `余额不足，本次生成需要 ${costCredits} credits`)
  }
}

export async function chargeLayerDemoJob(input: {
  userId: number
  sessionId: string
  jobId: string
  jobType: LayerDemoJobType
  remark: string
  insufficientMessage?: string
}) {
  const costCredits = getLayerDemoJobCostCredits(input.jobType)
  if (costCredits <= 0) return null

  const existing = await readLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
  })
  if (!existing) {
    throw new Error("Layer Demo job not found")
  }
  if (existing.billing?.chargedAt) return existing.billing

  const wallet = await getWalletByUserId(input.userId)
  if (wallet.availableCredits < costCredits) {
    throw new Error(
      input.insufficientMessage ?? `余额不足，本次生成需要 ${costCredits} credits`,
    )
  }

  const chargedAt = nowIso()
  const ledger = await db.transaction(async (tx: Executor) =>
    applyWalletChange(tx, {
      userId: input.userId,
      changeType: "layer_demo_consume",
      direction: "out",
      credits: costCredits,
      remark: trimRemark(input.remark),
    }),
  )

  const billing = {
    userId: input.userId,
    costCredits,
    chargedAt,
    ledgerNo: ledger.ledgerNo,
  }

  await updateLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
    patch: {
      billing,
    },
  })

  return billing
}

export async function prepareLayerDemoJobBilling(input: {
  userId: number
  sessionId: string
  jobId: string
  jobType: LayerDemoJobType
}) {
  const costCredits = getLayerDemoJobCostCredits(input.jobType)
  if (costCredits <= 0) return null

  const existing = await readLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
  })
  if (!existing) {
    throw new Error("Layer Demo job not found")
  }
  if (existing.billing) return existing.billing

  const billing = {
    userId: input.userId,
    costCredits,
    policy: "charge_on_success" as const,
    status: "pending" as const,
  }

  await updateLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
    patch: {
      billing,
    },
  })

  return billing
}

export async function chargeLayerDemoJobOnSuccess(input: {
  userId: number
  sessionId: string
  jobId: string
  jobType: LayerDemoJobType
  remark: string
  insufficientMessage?: string
}) {
  const costCredits = getLayerDemoJobCostCredits(input.jobType)
  if (costCredits <= 0) return null

  const existing = await readLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
  })
  if (!existing) {
    throw new Error("Layer Demo job not found")
  }
  if (isChargedBilling(existing)) return existing.billing
  if (existing.status !== "ready") {
    throw new Error("Layer Demo job is not ready for charging")
  }

  const wallet = await getWalletByUserId(input.userId)
  if (wallet.availableCredits < costCredits) {
    const message =
      input.insufficientMessage ?? `余额不足，本次生成需要 ${costCredits} credits`
    await updateLayerDemoJob({
      sessionId: input.sessionId,
      jobId: input.jobId,
      patch: {
        billing: {
          ...(existing.billing ?? {
            userId: input.userId,
            costCredits,
            policy: "charge_on_success" as const,
          }),
          userId: input.userId,
          costCredits,
          policy: "charge_on_success" as const,
          status: "ready_unpaid" as const,
          chargeError: message,
        },
      },
    })
    throw new Error(message)
  }

  const chargedAt = nowIso()
  const ledger = await db.transaction(async (tx: Executor) =>
    applyWalletChange(tx, {
      userId: input.userId,
      changeType: "layer_demo_consume",
      direction: "out",
      credits: costCredits,
      remark: trimRemark(input.remark),
    }),
  )

  const billing = {
    ...(existing.billing ?? {}),
    userId: input.userId,
    costCredits,
    policy: "charge_on_success" as const,
    status: "charged" as const,
    chargedAt,
    ledgerNo: ledger.ledgerNo,
  }

  await updateLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
    patch: {
      billing,
    },
  })

  return billing
}

export async function markLayerDemoJobFailedUncharged(input: {
  sessionId: string
  jobId: string
  reason: string
}) {
  const job = await readLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
  })
  if (!job) return null
  if (isChargedBilling(job)) return job.billing
  const costCredits = getLayerDemoJobCostCredits(job.type)
  if (costCredits <= 0) return job.billing ?? null
  const billing = {
    ...(job.billing ?? {}),
    userId: job.billing?.userId ?? 0,
    costCredits,
    policy: "charge_on_success" as const,
    status: "failed_uncharged" as const,
    chargeError: input.reason,
  }
  await updateLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
    patch: {
      billing,
    },
  })
  return billing
}

export async function refundLayerDemoJob(input: {
  sessionId: string
  jobId: string
  remark: string
}) {
  const job = await readLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
  })
  if (!job?.billing || job.billing.costCredits <= 0) return null
  if (!isChargedBilling(job)) {
    return markLayerDemoJobFailedUncharged({
      sessionId: input.sessionId,
      jobId: input.jobId,
      reason: input.remark,
    })
  }
  if (isRefundedBilling(job)) return job.billing

  const refundedAt = nowIso()
  const ledger = await db.transaction(async (tx: Executor) =>
    applyWalletRefundFromOriginalConsume(tx, {
      userId: job.billing!.userId,
      changeType: "layer_demo_refund",
      credits: job.billing!.costCredits,
      originalLedgerNo: job.billing!.ledgerNo,
      remark: trimRemark(input.remark),
    }),
  )

  const billing = {
    ...job.billing,
    status: "refunded" as const,
    refundedAt,
    refundLedgerNo: ledger?.ledgerNo,
  }

  await updateLayerDemoJob({
    sessionId: input.sessionId,
    jobId: input.jobId,
    patch: {
      billing,
    },
  })

  return billing
}
