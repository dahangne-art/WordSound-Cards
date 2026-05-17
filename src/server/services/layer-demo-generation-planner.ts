import "server-only"

import { getLayerDemoBudgetSnapshot } from "@/src/server/services/layer-demo-budget-service"
import { readLayerDemoJobs } from "@/src/server/services/layer-demo-job-store"
import {
  readLayerDemoSession,
  writeLayerDemoSession,
} from "@/src/server/services/layer-demo-session-service"
import { runLayerDemoFirstLayerPrefetch } from "@/src/server/services/layer-demo-async-workflow"
import { normalizeLayerDemoGenerationSettings } from "@/lib/layer-demo-generation-settings"
import type { LayerDemoJob, LayerDemoSessionContinueResponse } from "@/types/layer-demo"

export type LayerDemoGenerationPlanTrigger =
  | "root_ready"
  | "detail_ready"
  | "manual_continue"
  | "settings_changed"

export async function planNextLayerDemoGenerationJobs(input: {
  userId?: number
  sessionId: string
  trigger: LayerDemoGenerationPlanTrigger
  parentNodeId?: string
  budgetCapCredits?: number
}): Promise<LayerDemoSessionContinueResponse> {
  const session = await readLayerDemoSession(input.sessionId)
  const settings = normalizeLayerDemoGenerationSettings({
    ...session.generationSettings,
    ...(input.budgetCapCredits !== undefined
      ? { budgetCapCredits: input.budgetCapCredits }
      : {}),
  })
  const sessionWithSettings =
    input.budgetCapCredits !== undefined
      ? await writeLayerDemoSession({
          ...session,
          generationSettings: settings,
          openFlipbookStatus:
            session.openFlipbookStatus === "paused"
              ? "partial_ready"
              : session.openFlipbookStatus,
          openFlipbookError:
            session.openFlipbookStatus === "paused"
              ? undefined
              : session.openFlipbookError,
        })
      : session
  const rootNode = sessionWithSettings.nodes[sessionWithSettings.rootNodeId]
  const parentNodeIds = input.parentNodeId
    ? [input.parentNodeId]
    : input.trigger === "root_ready" || input.trigger === "manual_continue"
      ? [
          ...(rootNode?.id ? [rootNode.id] : []),
          ...(settings.pregenerationDepth >= 3
            ? Object.values(sessionWithSettings.nodes)
                .filter((node) => node.depth === 1 && Boolean(node.imageUrl))
                .map((node) => node.id)
            : []),
        ]
      : [sessionWithSettings.currentNodeId]
  let createdJobs: LayerDemoJob[] = []

  if (parentNodeIds.length && settings.pregenerationDepth >= 2) {
    const beforeJobs = await readLayerDemoJobs(input.sessionId)
    for (const parentNodeId of parentNodeIds) {
      await runLayerDemoFirstLayerPrefetch({
        userId: input.userId,
        sessionId: input.sessionId,
        parentNodeId,
        runImmediately: false,
      }).catch(() => [])
    }
    const afterJobs = await readLayerDemoJobs(input.sessionId)
    createdJobs = Object.values(afterJobs).filter(
      (job) => !beforeJobs[job.id],
    )
  }

  const latestSession = await readLayerDemoSession(input.sessionId)
  const jobs = await readLayerDemoJobs(input.sessionId)
  const budget = getLayerDemoBudgetSnapshot({
    session: latestSession,
    jobs,
  })
  const paused =
    latestSession.openFlipbookStatus === "paused" ||
    budget.warnings.includes("budget_exceeded")
  return {
    session: {
      ...latestSession,
      budget,
    },
    budget,
    createdJobs,
    paused,
    ...(paused ? { pauseReason: "budget_exceeded" as const } : {}),
  }
}
