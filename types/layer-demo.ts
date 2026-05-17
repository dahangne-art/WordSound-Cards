export type LayerDemoBox = {
  x: number
  y: number
  w: number
  h: number
}

export type LayerDemoMaskAsset = {
  maskUrl: string
  cutoutUrl?: string
  contourUrl?: string
  contour?: Array<{ x: number; y: number }>
  width: number
  height: number
  areaRatio: number
  score?: number
  bbox?: LayerDemoBox
  bboxCoverage?: number
  edgeTouchRatio?: number
  componentCount?: number
  quality?: {
    accepted: boolean
    rejectionReason?: string
  }
  source: "sam_vit_b" | "mobile_sam" | "sam_hq" | "sam2" | "remote_sam"
  postprocess: {
    blurRadius: number
    dilatePixels: number
    erodePixels: number
    minComponentArea: number
  }
}

export type LayerDemoGroundingResult = {
  phrase: string
  bbox: LayerDemoBox
  confidence: number
  source:
    | "gpt_vision_bbox"
    | "grounding_dino"
    | "florence2"
    | "dino_x"
    | "remote_grounding"
  rawLabel?: string
}

export type LayerDemoHotspotDetail = {
  title: string
  summary: string
  useCase: string
  vocabulary: Array<{
    word: string
    phonetic?: string
    meaning?: string
    zh: string
    example: string
  }>
  detailBullets: string[]
  nextPageTitle: string
}

export type LayerDemoHotspotLearningOverlay = {
  zhName: string
  enName: string
  category: string
  pronunciationText: string
  simpleEnglishSentence: string
  chineseTranslation: string
  contextNote: string
  usefulVocabulary: Array<{
    word: string
    zh: string
    example?: string
  }>
  detailBullets: string[]
  nextPageTitle: string
}

export type LayerDemoHotspotDrillState = {
  childNodeId?: string
  transitionId?: string
  state:
    | "idle"
    | "queued"
    | "generating"
    | "generating_child"
    | "generating_transition"
    | "tracking_transition"
    | "ready"
    | "failed"
  error?: string
}

export type LayerDemoHotspot = {
  id: string
  label: string
  zhLabel: string
  groundingPhrase: string
  bbox: LayerDemoBox
  grounding?: LayerDemoGroundingResult
  mask?: LayerDemoMaskAsset
  sentence: string
  zh: string
  nextPrompt: string
  confidence: number
  reason?: string
  fallbackReason?: string
  category?: string
  pronunciationText?: string
  audioUrl?: string
  contextNote?: string
  detailPagePrompt?: string
  learningOverlay?: LayerDemoHotspotLearningOverlay
  source: "gpt_vision_bbox" | "grounded_sam_mask"
  status: "bbox_only" | "mask_generated" | "mask_failed" | "grounding_failed"
  detail?: LayerDemoHotspotDetail
  drill?: LayerDemoHotspotDrillState
}

export type LayerDemoAutoLabelDiagnostics = {
  enabled: boolean
  mode: "local" | "remote" | "hybrid"
  groundingProvider: string
  segmentationProvider: string
  requestedHotspotCount: number
  groundedCount: number
  maskCount: number
  fallbackCount: number
  totalDurationMs: number
  warnings: string[]
}

export type LayerDemoDiagnostics = {
  imageModel: string
  visionModel: string
  createdAt: string
  rawHotspotCount: number
  filteredHotspotCount: number
  warnings: string[]
  autoLabel?: LayerDemoAutoLabelDiagnostics
}

export type LayerDemoPage = {
  id: string
  userPrompt: string
  imagePrompt: string
  imageUrl: string
  imageWidth: number
  imageHeight: number
  hotspots: LayerDemoHotspot[]
  diagnostics: LayerDemoDiagnostics
}

export type LayerDemoNode = LayerDemoPage & {
  parentId?: string
  depth: number
  title: string
  intentType?: string
  visualBrief?: unknown
  imageRole?: "root" | "detail" | "loop_tail" | "transition_start" | "transition_end"
  promptCacheKey?: string
  loopVideoUrl?: string
  loopTailImageUrl?: string
  motionPlan?: LayerDemoNodeMotionPlan
  loopTrackSet?: LayerDemoLoopTrackSet
  loopQuality?: LayerDemoLoopQualityReport
  acceptanceReport?: LayerDemoNodeAcceptanceReport
  sourceHotspotId?: string
  childNodeIds: string[]
  createdAt: string
}

export type LayerDemoNodeMotionPlan = {
  id: string
  provider?: "rule_preset" | "llm_motion_director"
  version: "page_motion_v1"
  motionStyle: "subtle_loop" | "guided_loop" | "ambient_only"
  cameraPolicy: "locked" | "very_slow_push" | "forbidden"
  loopDurationSec: number
  globalMotion: Array<{
    target: string
    motion: string
    intensity: number
  }>
  objectMotions: Array<{
    hotspotId: string
    label: string
    motion: string
    intensity: number
    trackingRequired: boolean
    bboxDriftLimit: number
    labelBehavior: "follow_bbox" | "follow_contour_center" | "follow_mask_anchor"
  }>
  labelPolicy: {
    mode: "always_follow_track"
    maxLabelDrift: number
    avoidOcclusion: boolean
    connector: "none" | "dot" | "short_line"
  }
  negativeRules: string[]
  createdAt: string
}

export type LayerDemoTransition = {
  id: string
  provider: "wan" | "kling" | "seedance" | "fallback_css"
  status:
    | "queued"
    | "submitted"
    | "submitting"
    | "processing"
    | "downloading"
    | "tracking"
    | "ready"
    | "failed"
  fromNodeId: string
  toNodeId: string
  sourceHotspotId: string
  startImageUrl: string
  endImageUrl: string
  videoUrl?: string
  posterUrl?: string
  durationMs: number
  width: number
  height: number
  taskId?: string
  prompt: string
  error?: string
  createdAt: string
  updatedAt: string
}

export type LayerDemoVideoTrackFrame = {
  frameIndex: number
  t: number
  visible: boolean
  bbox: LayerDemoBox
  contour?: Array<{ x: number; y: number }>
  maskUrl?: string
  score?: number
}

export type LayerDemoVideoObjectTrack = {
  hotspotId: string
  label: string
  trackingPrecision?: "high" | "medium" | "low"
  frames: LayerDemoVideoTrackFrame[]
}

export type LayerDemoVideoTrackSet = {
  transitionId: string
  videoUrl: string
  fps: number
  frameCount: number
  width: number
  height: number
  objects: LayerDemoVideoObjectTrack[]
  diagnostics: {
    provider: "sam2_video" | "mask_interpolation" | "bbox_interpolation"
    durationMs: number
    warnings: string[]
  }
}

export type LayerDemoLoopTrackSet = {
  nodeId: string
  videoUrl: string
  fps: number
  frameCount: number
  width: number
  height: number
  objects: Array<
    LayerDemoVideoObjectTrack & {
      trackingPrecision: "high" | "medium" | "low"
    }
  >
  diagnostics: {
    provider: "sam2_video" | "mask_interpolation" | "bbox_interpolation" | "mask_anchor"
    durationMs: number
    warnings: string[]
  }
}

export type LayerDemoLoopQualityReport = {
  accepted: boolean
  score: number
  checkedAt: string
  provider: "heuristic" | "vision_judge" | "manual"
  issues: Array<{
    code:
      | "object_drift"
      | "new_text"
      | "watermark"
      | "deformation"
      | "loop_jump"
      | "label_mismatch"
      | "too_busy"
      | "track_missing"
      | "track_low_confidence"
      | "video_missing"
      | "video_unreadable"
    severity: "low" | "medium" | "high"
    message: string
  }>
  fallback:
    | "none"
    | "retry_tail"
    | "retry_video"
    | "retry_track"
    | "safe_base_image"
  diagnostics?: {
    frameProbe?: {
      ok: boolean
      frameCount?: number
      width?: number
      height?: number
      warnings: string[]
    }
    visionJudge?: {
      attempted: boolean
      model?: string
      accepted?: boolean
      score?: number
      summary?: string
      warnings: string[]
    }
  }
}

export type LayerDemoNodeAcceptanceReport = {
  accepted: boolean
  score: number
  checkedAt: string
  scenario: "general" | "classroom" | "airport" | "restaurant"
  checks: Array<{
    code:
      | "scene_alive"
      | "scene_stable"
      | "core_motion"
      | "label_attachment"
      | "label_layout"
      | "hover_feedback"
      | "click_feedback"
      | "audio_feedback"
      | "drill_causality"
      | "track_following"
      | "word_card_visibility"
      | "scenario_objects"
      | "scenario_motion"
      | "quality_protection"
    passed: boolean
    severity: "low" | "medium" | "high"
    message: string
  }>
  expectedObjects: string[]
  matchedObjects: string[]
  missingObjects: string[]
  warnings: string[]
}

export type LayerDemoOpenFlipbookStatus =
  | "creating"
  | "root_ready"
  | "prefetching"
  | "ready"
  | "partial_ready"
  | "paused"
  | "failed"

export type LayerDemoJobType =
  | "root_image"
  | "root_hotspot_enhancement"
  | "root_prefetch"
  | "detail_image"
  | "motion_plan"
  | "loop_tail_image"
  | "loop_video"
  | "loop_track"
  | "loop_quality"
  | "transition_video"
  | "track_video"

export type LayerDemoJobStatus =
  | "queued"
  | "running"
  | "ready"
  | "failed"
  | "skipped"
  | "paused"

export type LayerDemoJobProgressStage =
  | "queued"
  | "image_generation"
  | "vision_analysis"
  | "autolabel"
  | "prefetch_generation"
  | "motion_planning"
  | "loop_tail_generation"
  | "loop_video_generation"
  | "transition_generation"
  | "track_generation"
  | "quality_check"
  | "persisting"

export type LayerDemoPageMotionMode =
  | "off"
  | "root_only"
  | "all_generated"

export type LayerDemoTransitionVideoMode =
  | "off"
  | "on_click"
  | "prefetch"

export type LayerDemoPregenerationDepth = 1 | 2 | 3

export type LayerDemoGenerationSettings = {
  pageMotionMode: LayerDemoPageMotionMode
  transitionVideoMode: LayerDemoTransitionVideoMode
  pregenerationDepth: LayerDemoPregenerationDepth
  budgetCapCredits: number
  stopWhenBudgetExceeded: boolean
}

export type LayerDemoJobBillingStatus =
  | "pending"
  | "charged"
  | "failed_uncharged"
  | "ready_unpaid"
  | "refunded"

export type LayerDemoBudgetUnit = {
  id: string
  kind:
    | "root_image"
    | "detail_image"
    | "page_loop_video"
    | "transition_video"
  label: string
  nodeId?: string
  parentNodeId?: string
  hotspotId?: string
  jobId?: string
  depth: number
  status:
    | "unknown"
    | "planned"
    | "queued"
    | "running"
    | "ready"
    | "failed"
    | "skipped"
    | "paused"
  costCredits: number
  chargedCredits: number
}

export type LayerDemoBudgetSnapshot = {
  capCredits: number
  estimatedKnownCredits: number
  chargedCredits: number
  pendingChargeCredits: number
  failedUnchargedCredits: number
  remainingBudgetCredits: number
  balanceAtLastRefresh?: number
  discovery: {
    knownPages: number
    knownHotspots: number
    pendingDiscoveryPages: number
    maxDepthReached: number
  }
  units: LayerDemoBudgetUnit[]
  warnings: string[]
  updatedAt: string
}

export type LayerDemoJob = {
  id: string
  sessionId: string
  type: LayerDemoJobType
  status: LayerDemoJobStatus
  blocking?: boolean
  retryable?: boolean
  retryOfJobId?: string
  attemptGroup?: string
  resultScope?: "root" | "detail" | "transition" | "loop" | "prefetch"
  targetNodeId?: string
  targetHotspotId?: string
  targetTransitionId?: string
  parentNodeId?: string
  dependsOn?: string[]
  retryCount: number
  progress?: {
    stage: LayerDemoJobProgressStage
    message: string
    percent?: number
  }
  startedAt?: string
  finishedAt?: string
  error?: {
    code: string
    message: string
  }
  billing?: {
    userId: number
    costCredits: number
    policy?: "charge_on_success"
    status?: LayerDemoJobBillingStatus
    chargedAt?: string
    ledgerNo?: string
    refundedAt?: string
    refundLedgerNo?: string
    chargeError?: string
  }
  createdAt: string
  updatedAt: string
}

export type LayerDemoFlipbookSession = {
  id: string
  rootNodeId: string
  currentNodeId: string
  nodes: Record<string, LayerDemoNode>
  transitions: Record<string, LayerDemoTransition>
  tracks: Record<string, LayerDemoVideoTrackSet>
  history: string[]
  activeHotspotId?: string
  activeTransitionId?: string
  maxDepth: number
  intentPlan?: unknown
  contentPlan?: unknown
  visualBrief?: unknown
  promptFrameworkVersion?: string
  learningMode?: string
  generationSettings?: LayerDemoGenerationSettings
  budget?: LayerDemoBudgetSnapshot
  openFlipbookStatus?: LayerDemoOpenFlipbookStatus
  openFlipbookError?: string
  statusSnapshot?: LayerDemoStatusSnapshot
  createdAt: string
  updatedAt: string
}

export type LayerDemoProgressIndicator = {
  code: string
  label: string
  percent?: number
}

export type LayerDemoEnhancementSummary = {
  running: number
  failedRetryable: number
  paused: number
  completed: number
  pending: number
  lastMessage?: string
}

export type LayerDemoStatusSnapshot = {
  rootReadyAt?: string
  readyAt?: string
  partialReadyReason?: string
  failedJobType?: LayerDemoJobType
  failedJobCode?: string
  retryableFailedJobs: number
  pendingJobs: Partial<Record<LayerDemoJobType, number>>
  lastProgressMessage?: string
}

export type LayerDemoGenerateRequest = {
  prompt: string
}

export type LayerDemoGenerateResponse = {
  page: LayerDemoPage
}

export type LayerDemoSessionCreateRequest = {
  prompt: string
  generationSettings?: LayerDemoGenerationSettings
}

export type LayerDemoSessionCreateResponse = {
  sessionId: string
  rootNodeId: string
  prompt: string
  job: LayerDemoJob
  rootJobId: string
  ready: boolean
  status: "queued" | "running" | "accepted"
  message: string
  settings: LayerDemoGenerationSettings
  budget: LayerDemoBudgetSnapshot
  session?: LayerDemoFlipbookSession
  rootNode?: LayerDemoNode
}

export type LayerDemoDrillRequest = {
  sessionId: string
  parentNodeId: string
  hotspotId: string
  options?: {
    generateTransition?: boolean
    trackTransition?: boolean
    generateLoopVideo?: boolean
    forceRegenerateChild?: boolean
    forceRegenerateTransition?: boolean
    forceRegenerateTrack?: boolean
  }
}

export type LayerDemoDrillResponse = {
  session: LayerDemoFlipbookSession
  childNode?: LayerDemoNode
  transition?: LayerDemoTransition
  trackSet?: LayerDemoVideoTrackSet
  job?: LayerDemoJob
  jobs?: {
    childJobId?: string
    transitionJobId?: string
    trackJobId?: string
  }
  childJobId?: string
  ready?: boolean
  cached: {
    childNode: boolean
    transition: boolean
    trackSet: boolean
  }
}

export type LayerDemoTaskStatusResponse = {
  session?: LayerDemoFlipbookSession
  job?: LayerDemoJob
  node?: LayerDemoNode
  transition?: LayerDemoTransition
  trackSet?: LayerDemoVideoTrackSet
  loopTrackSet?: LayerDemoLoopTrackSet
  nextJob?: LayerDemoJob
  jobs?: Record<string, LayerDemoJob>
  budget?: LayerDemoBudgetSnapshot
  enhancementSummary?: LayerDemoEnhancementSummary
  retryableFailedJobs?: LayerDemoJob[]
  ui?: {
    primaryProgress?: LayerDemoProgressIndicator
    secondaryProgress?: LayerDemoProgressIndicator
  }
  ready: boolean
}

export type LayerDemoSessionContinueRequest = {
  sessionId: string
  budgetCapCredits: number
}

export type LayerDemoSessionContinueResponse = {
  session: LayerDemoFlipbookSession
  budget: LayerDemoBudgetSnapshot
  createdJobs: LayerDemoJob[]
  paused: boolean
  pauseReason?: "budget_exceeded" | "balance_insufficient" | "max_depth_reached"
}

export type LayerDemoTaskStatusRequest = {
  sessionId: string
  transitionId?: string
  jobId?: string
}

export type LayerDemoHistoryStatus =
  | "queued"
  | "processing"
  | "root_ready"
  | "ready"
  | "partial_ready"
  | "paused"
  | "failed"

export type LayerDemoHistoryRecord = {
  id: number
  sessionId: string
  prompt: string
  title: string
  previewImageUrl: string | null
  status: LayerDemoHistoryStatus
  rootNodeId: string | null
  nodeCount: number
  hotspotCount: number
  maxDepth: number
  storageRoot: string | null
  errorMessage: string | null
  statusSnapshot?: LayerDemoStatusSnapshot
  retryableFailedJobCount?: number
  lastProgressMessage?: string | null
  createdAt: string
  updatedAt: string
}

export type LayerDemoRegenerateRequest = LayerDemoDrillRequest & {
  replace?: boolean
}

export type LayerDemoRegenerateResponse = LayerDemoDrillResponse

export type LayerDemoTaskRetryRequest = {
  sessionId: string
  jobId: string
}

export type LayerDemoTaskRetryResponse = {
  session: LayerDemoFlipbookSession
  sourceJobId: string
  retryJobId: string
  job: LayerDemoJob
}
