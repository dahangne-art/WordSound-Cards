import "server-only"

import { addNodeToSession } from "@/src/server/services/layer-demo-session-service"
import {
  classifyLayerDemoScenario,
  layerDemoScenarioExpectedObjects,
} from "@/src/server/integrations/ai/layer-demo-prompts"
import { nowIso } from "@/src/server/utils/time"
import type {
  LayerDemoNode,
  LayerDemoNodeAcceptanceReport,
  LayerDemoNodeMotionPlan,
} from "@/types/layer-demo"

type AcceptanceCheck = LayerDemoNodeAcceptanceReport["checks"][number]

function normalizeLabel(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9\u3400-\u9fff]+/g, " ")
    .trim()
}

function hotspotText(node: LayerDemoNode) {
  return node.hotspots
    .map((hotspot) =>
      [
        hotspot.label,
        hotspot.zhLabel,
        hotspot.groundingPhrase,
        hotspot.learningOverlay?.enName,
        hotspot.category,
      ]
        .filter(Boolean)
        .join(" "),
    )
    .map(normalizeLabel)
}

function objectMatches(expected: string, labels: string[]) {
  const normalizedExpected = normalizeLabel(expected)
  return labels.some(
    (label) =>
      label.includes(normalizedExpected) ||
      normalizedExpected.split(" ").some((part) => part.length > 3 && label.includes(part)),
  )
}

function matchedExpectedObjects(input: {
  node: LayerDemoNode
  expectedObjects: string[]
}) {
  const labels = hotspotText(input.node)
  const matched = input.expectedObjects.filter((expected) =>
    objectMatches(expected, labels),
  )
  return {
    matched,
    missing: input.expectedObjects.filter((expected) => !matched.includes(expected)),
  }
}

function motionCoversObject(input: {
  expectedObject: string
  motionPlan?: LayerDemoNodeMotionPlan
}) {
  const normalizedExpected = normalizeLabel(input.expectedObject)
  return Boolean(
    input.motionPlan?.objectMotions.some((motion) =>
      normalizeLabel(`${motion.label} ${motion.motion}`).includes(normalizedExpected),
    ),
  )
}

function check(input: {
  code: AcceptanceCheck["code"]
  passed: boolean
  severity?: AcceptanceCheck["severity"]
  message: string
}): AcceptanceCheck {
  return {
    code: input.code,
    passed: input.passed,
    severity: input.severity ?? (input.passed ? "low" : "medium"),
    message: input.message,
  }
}

function qualityBlocksBadVideo(node: LayerDemoNode) {
  if (!node.loopVideoUrl) return true
  return node.loopQuality?.accepted === true || node.loopQuality?.accepted === false
}

function hasUsableTrack(node: LayerDemoNode) {
  const trackSet = node.loopTrackSet
  if (!trackSet?.objects.length) return false
  const learnableIds = node.hotspots
    .filter((hotspot) => hotspot.confidence >= 0.25)
    .map((hotspot) => hotspot.id)
  const trackedIds = new Set(trackSet.objects.map((object) => object.hotspotId))
  return learnableIds.every((id) => trackedIds.has(id))
}

function hasStableTrack(node: LayerDemoNode) {
  const trackSet = node.loopTrackSet
  if (!trackSet?.objects.length) return false
  return trackSet.objects.every(
    (object) =>
      object.frames.length >= 2 &&
      object.frames.every(
        (frame) =>
          Number.isFinite(frame.bbox.x) &&
          Number.isFinite(frame.bbox.y) &&
          Number.isFinite(frame.bbox.w) &&
          Number.isFinite(frame.bbox.h) &&
          frame.bbox.w > 0 &&
          frame.bbox.h > 0,
      ),
  )
}

function acceptanceChecks(node: LayerDemoNode): {
  checks: AcceptanceCheck[]
  expectedObjects: string[]
  matchedObjects: string[]
  missingObjects: string[]
} {
  const scenario = classifyLayerDemoScenario(node.userPrompt)
  const expectedObjects = layerDemoScenarioExpectedObjects(node.userPrompt)
  const { matched, missing } = matchedExpectedObjects({ node, expectedObjects })
  const qualityAccepted = node.loopQuality?.accepted === true
  const qualityRejected = node.loopQuality?.accepted === false
  const usableTrack = hasUsableTrack(node)
  const stableTrack = hasStableTrack(node)
  const hasMotionPlan = Boolean(node.motionPlan?.objectMotions.length)
  const scenarioMotionObjects =
    scenario === "general"
      ? []
      : expectedObjects.filter((object) =>
          motionCoversObject({ expectedObject: object, motionPlan: node.motionPlan }),
        )
  const hasClickableFeedback = node.hotspots.every(
    (hotspot) =>
      Boolean(hotspot.label.trim()) &&
      Boolean(hotspot.zhLabel.trim()) &&
      Boolean(hotspot.sentence.trim()),
  )
  const hasAudioText = node.hotspots.every(
    (hotspot) => Boolean((hotspot.pronunciationText || hotspot.label).trim()),
  )

  const checks: AcceptanceCheck[] = [
    check({
      code: "scene_alive",
      passed: Boolean(node.loopVideoUrl && node.loopTrackSet && node.loopQuality),
      severity: "high",
      message: node.loopVideoUrl
        ? "页面已有 loop video、track 和质量门槛链路。"
        : "页面还没有可验收的 loop video 链路。",
    }),
    check({
      code: "scene_stable",
      passed:
        node.motionPlan?.cameraPolicy === "locked" &&
        !Boolean(
          node.loopQuality?.issues.some(
            (issue) => issue.code === "object_drift" || issue.code === "loop_jump",
          ),
        ),
      severity: "high",
      message: "镜头策略锁定，质量门槛会拒绝漂移和跳帧。",
    }),
    check({
      code: "core_motion",
      passed:
        hasMotionPlan &&
        Boolean(node.motionPlan?.objectMotions.some((motion) => motion.intensity > 0)),
      severity: "medium",
      message: "核心对象已有 motionPlan 对象级微动。",
    }),
    check({
      code: "label_attachment",
      passed: usableTrack && stableTrack,
      severity: "high",
      message: "标签、hover 和点击区域可使用 loopTrackSet 跟随对象。",
    }),
    check({
      code: "label_layout",
      passed: Boolean(node.motionPlan?.labelPolicy.avoidOcclusion),
      severity: "medium",
      message: "标签策略启用避让和短连接线。",
    }),
    check({
      code: "hover_feedback",
      passed: node.hotspots.length > 0 && stableTrack,
      severity: "medium",
      message: "hover 可以基于动态 bbox/contour 定位对象。",
    }),
    check({
      code: "click_feedback",
      passed: hasClickableFeedback && stableTrack,
      severity: "high",
      message: "点击对象能映射到词卡、句子和细节页入口。",
    }),
    check({
      code: "audio_feedback",
      passed: hasAudioText,
      severity: "medium",
      message: "每个 hotspot 都有可播放发音文本。",
    }),
    check({
      code: "drill_causality",
      passed: node.hotspots.every((hotspot) => Boolean(hotspot.nextPrompt.trim())),
      severity: "medium",
      message: "每个 hotspot 都保留进入细节页的 nextPrompt 因果。",
    }),
    check({
      code: "track_following",
      passed: usableTrack && stableTrack && (qualityAccepted || qualityRejected),
      severity: "high",
      message: "播放前必须存在可用 track 和 quality 判定。",
    }),
    check({
      code: "word_card_visibility",
      passed: node.hotspots.every((hotspot) => Boolean(hotspot.detail || hotspot.learningOverlay)),
      severity: "medium",
      message: "词卡内容具备详解或学习 overlay。",
    }),
    check({
      code: "quality_protection",
      passed: qualityBlocksBadVideo(node),
      severity: "high",
      message: "坏 loop 不会绕过 loopQuality 门槛直接播放。",
    }),
  ]

  if (scenario !== "general") {
    checks.push(
      check({
        code: "scenario_objects",
        passed: missing.length === 0,
        severity: "high",
        message: missing.length
          ? `缺少场景核心对象：${missing.join(", ")}。`
          : `已覆盖场景核心对象：${matched.join(", ")}。`,
      }),
      check({
        code: "scenario_motion",
        passed: scenarioMotionObjects.length >= Math.min(2, expectedObjects.length),
        severity: "medium",
        message: scenarioMotionObjects.length
          ? `场景核心对象已有动效：${scenarioMotionObjects.join(", ")}。`
          : "场景核心对象缺少明确动效。",
      }),
    )
  }

  return {
    checks,
    expectedObjects,
    matchedObjects: matched,
    missingObjects: missing,
  }
}

export async function judgeLayerDemoNodeAcceptance(input: {
  sessionId: string
  node: LayerDemoNode
}): Promise<{
  session: Awaited<ReturnType<typeof addNodeToSession>>
  node: LayerDemoNode
  acceptanceReport: LayerDemoNodeAcceptanceReport
}> {
  const result = acceptanceChecks(input.node)
  const failed = result.checks.filter((item) => !item.passed)
  const score = Math.max(
    0,
    Math.min(
      1,
      Number(
        (
          1 -
          failed.reduce(
            (total, item) =>
              total + (item.severity === "high" ? 0.2 : item.severity === "medium" ? 0.1 : 0.04),
            0,
          )
        ).toFixed(2),
      ),
    ),
  )
  const acceptanceReport: LayerDemoNodeAcceptanceReport = {
    accepted: score >= 0.78 && !failed.some((item) => item.severity === "high"),
    score,
    checkedAt: nowIso(),
    scenario: classifyLayerDemoScenario(input.node.userPrompt),
    checks: result.checks,
    expectedObjects: result.expectedObjects,
    matchedObjects: result.matchedObjects,
    missingObjects: result.missingObjects,
    warnings: failed.map((item) => `${item.code}:${item.message}`).slice(0, 12),
  }
  const node: LayerDemoNode = {
    ...input.node,
    acceptanceReport,
    diagnostics: {
      ...input.node.diagnostics,
      warnings: [
        ...input.node.diagnostics.warnings.filter(
          (warning) =>
            warning !== "acceptance_ready" &&
            warning !== "acceptance_rejected",
        ),
        acceptanceReport.accepted ? "acceptance_ready" : "acceptance_rejected",
      ],
    },
  }
  const session = await addNodeToSession(input.sessionId, node)
  return {
    session,
    node,
    acceptanceReport,
  }
}
