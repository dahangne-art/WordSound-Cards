import {
  LAYER_DEMO_IMAGE_COST_CREDITS,
  LAYER_DEMO_VIDEO_COST_CREDITS,
} from "@/lib/pricing"
import type {
  LayerDemoGenerationSettings,
  LayerDemoPageMotionMode,
  LayerDemoPregenerationDepth,
  LayerDemoTransitionVideoMode,
} from "@/types/layer-demo"

export const LAYER_DEMO_DEFAULT_BUDGET_CAP_CREDITS = 200
export const LAYER_DEMO_MIN_BUDGET_CAP_CREDITS = LAYER_DEMO_IMAGE_COST_CREDITS
export const LAYER_DEMO_MAX_BUDGET_CAP_CREDITS = 100000

export const DEFAULT_LAYER_DEMO_GENERATION_SETTINGS: LayerDemoGenerationSettings = {
  pageMotionMode: "root_only",
  transitionVideoMode: "on_click",
  pregenerationDepth: 2,
  budgetCapCredits: LAYER_DEMO_DEFAULT_BUDGET_CAP_CREDITS,
  stopWhenBudgetExceeded: true,
}

const PAGE_MOTION_MODES = new Set<LayerDemoPageMotionMode>([
  "off",
  "root_only",
  "all_generated",
])

const TRANSITION_VIDEO_MODES = new Set<LayerDemoTransitionVideoMode>([
  "off",
  "on_click",
  "prefetch",
])

function readObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function normalizeBudgetCapCredits(value: unknown) {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseInt(value, 10)
        : DEFAULT_LAYER_DEMO_GENERATION_SETTINGS.budgetCapCredits
  if (!Number.isFinite(parsed)) {
    return DEFAULT_LAYER_DEMO_GENERATION_SETTINGS.budgetCapCredits
  }
  return Math.max(
    LAYER_DEMO_MIN_BUDGET_CAP_CREDITS,
    Math.min(LAYER_DEMO_MAX_BUDGET_CAP_CREDITS, Math.trunc(parsed)),
  )
}

function normalizePregenerationDepth(value: unknown): LayerDemoPregenerationDepth {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseInt(value, 10)
        : DEFAULT_LAYER_DEMO_GENERATION_SETTINGS.pregenerationDepth
  if (parsed === 1 || parsed === 2 || parsed === 3) return parsed
  return DEFAULT_LAYER_DEMO_GENERATION_SETTINGS.pregenerationDepth
}

export function normalizeLayerDemoGenerationSettings(
  value: unknown,
): LayerDemoGenerationSettings {
  const input = readObject(value)
  const pageMotionMode = PAGE_MOTION_MODES.has(
    input.pageMotionMode as LayerDemoPageMotionMode,
  )
    ? (input.pageMotionMode as LayerDemoPageMotionMode)
    : DEFAULT_LAYER_DEMO_GENERATION_SETTINGS.pageMotionMode
  const transitionVideoMode = TRANSITION_VIDEO_MODES.has(
    input.transitionVideoMode as LayerDemoTransitionVideoMode,
  )
    ? (input.transitionVideoMode as LayerDemoTransitionVideoMode)
    : DEFAULT_LAYER_DEMO_GENERATION_SETTINGS.transitionVideoMode

  return {
    pageMotionMode,
    transitionVideoMode,
    pregenerationDepth: normalizePregenerationDepth(input.pregenerationDepth),
    budgetCapCredits: normalizeBudgetCapCredits(input.budgetCapCredits),
    stopWhenBudgetExceeded:
      typeof input.stopWhenBudgetExceeded === "boolean"
        ? input.stopWhenBudgetExceeded
        : DEFAULT_LAYER_DEMO_GENERATION_SETTINGS.stopWhenBudgetExceeded,
  }
}

export function getLayerDemoSettingsSummary(settings: LayerDemoGenerationSettings) {
  const depthLabel =
    settings.pregenerationDepth === 1
      ? "只生成当前页"
      : settings.pregenerationDepth === 2
        ? "预生成 2 层"
        : "预生成 3 层"
  const motionLabel =
    settings.pageMotionMode === "off"
      ? "无动效"
      : settings.pageMotionMode === "root_only"
        ? "首页动效"
        : "每页动效"
  const transitionLabel =
    settings.transitionVideoMode === "off"
      ? "无转场"
      : settings.transitionVideoMode === "on_click"
        ? "点击时转场"
        : "提前转场"
  return `${depthLabel} · ${motionLabel} · ${transitionLabel}`
}

export function getLayerDemoBudgetRuleText() {
  return "预算上限不是最终扣费。只有成功完成的图片和视频会扣费，失败、取消、未开始的任务不扣费。"
}

export function getLayerDemoBudgetWarningText(warning: string) {
  if (warning === "budget_exceeded") return "当前已知任务超过预算上限"
  if (warning === "hotspots_pending") return "后续页面将在识别可点击物品后更新"
  if (warning === "third_layer_dynamic_estimate") {
    return "第 3 层会随着第 2 层识别结果继续更新"
  }
  if (warning === "loop_video_disabled") return "页面动效总开关未启用"
  return warning
}

export function getLayerDemoKnownInitialBudgetCredits(
  settings: LayerDemoGenerationSettings,
) {
  return (
    LAYER_DEMO_IMAGE_COST_CREDITS +
    (settings.pageMotionMode === "root_only" ||
    settings.pageMotionMode === "all_generated"
      ? LAYER_DEMO_VIDEO_COST_CREDITS
      : 0)
  )
}
