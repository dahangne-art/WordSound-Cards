import type {
  LayerDemoBox,
  LayerDemoFlipbookSession,
  LayerDemoHotspot,
  LayerDemoHotspotDetail,
  LayerDemoMaskAsset,
  LayerDemoNode,
  LayerDemoTransition,
  LayerDemoVideoTrackSet,
} from "@/types/layer-demo"

export type OpenFlipbookBox = LayerDemoBox
export type OpenFlipbookMaskAsset = LayerDemoMaskAsset
export type OpenFlipbookLearningContent = LayerDemoHotspotDetail
export type OpenFlipbookVideoTrackSet = LayerDemoVideoTrackSet

export type OpenFlipbookIntentType =
  | "travel_map"
  | "city_guide"
  | "object_explainer"
  | "process_diagram"
  | "story_scene"
  | "history_timeline"
  | "science_explainer"
  | "product_showcase"
  | "daily_life_scene"
  | "food_guide"
  | "museum_exhibit"
  | "custom_scene"

export type OpenFlipbookLearningMode = "english_overlay"

export type OpenFlipbookIntentPlan = {
  intentType: OpenFlipbookIntentType
  subject: string
  audience: string
  visualPriority: "high" | "medium" | "low"
  learningMode: OpenFlipbookLearningMode
  needsKnowledgeExpansion: boolean
  expectedHotspotTypes: string[]
  styleHints: string[]
  negativeIntentHints: string[]
  confidence: number
}

export type OpenFlipbookPlannedContentItem = {
  zhName: string
  enName: string
  category: string
  reason: string
}

export type OpenFlipbookContentPlan = {
  mustInclude: OpenFlipbookPlannedContentItem[]
  niceToHave: OpenFlipbookPlannedContentItem[]
  avoid: string[]
  hotspotCandidates: string[]
  contentHierarchy: {
    primary: OpenFlipbookPlannedContentItem[]
    secondary: OpenFlipbookPlannedContentItem[]
    decorative: OpenFlipbookPlannedContentItem[]
  }
  knowledgeNotes: string[]
  languageContext: string
}

export type OpenFlipbookVisualBrief = {
  artStyle: string
  composition: string
  palette: string[]
  layoutRules: string[]
  interactionRules: string[]
  labelPolicy: string
  negativeRules: string[]
  continuityRules: string[]
  motionRules: string[]
}

export type OpenFlipbookLearningOverlay = {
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

export type OpenFlipbookSessionStatus =
  | "creating"
  | "root_ready"
  | "prefetching"
  | "ready"
  | "partial_ready"
  | "failed"

export type OpenFlipbookNodeStatus =
  | "generating"
  | "ready"
  | "partial_ready"
  | "failed"

export type OpenFlipbookJobType =
  | "root_image"
  | "hotspot_plan"
  | "mask"
  | "detail_image"
  | "transition_video"
  | "track_video"
  | "loop_tail_image"
  | "loop_video"
  | "prefetch_node"

export type OpenFlipbookJobStatus =
  | "queued"
  | "running"
  | "ready"
  | "failed"
  | "skipped"

export type OpenFlipbookJob = {
  id: string
  sessionId: string
  type: OpenFlipbookJobType
  status: OpenFlipbookJobStatus
  targetNodeId?: string
  targetHotspotId?: string
  targetTransitionId?: string
  dependsOn?: string[]
  retryCount: number
  startedAt?: string
  finishedAt?: string
  error?: {
    code: string
    message: string
  }
  createdAt: string
  updatedAt: string
}

export type OpenFlipbookHotspot = LayerDemoHotspot & {
  nodeId?: string
  clickableScore?: number
  learning?: OpenFlipbookLearningContent
  canDrillDown?: boolean
  detailPagePromptHint?: string
  category?: string
  pronunciationText?: string
  audioUrl?: string
  contextNote?: string
  detailPagePrompt?: string
  learningOverlay?: OpenFlipbookLearningOverlay
}

export type OpenFlipbookNode = Omit<
  LayerDemoNode,
  "hotspots" | "parentId" | "sourceHotspotId"
> & {
  sessionId?: string
  imagePath?: string
  parentId?: string
  parentNodeId?: string | null
  sourceHotspotId?: string
  prompt?: string
  promptSummary?: string
  learningGoal?: string
  status?: OpenFlipbookNodeStatus
  intentType?: OpenFlipbookIntentType | string
  visualBrief?: OpenFlipbookVisualBrief
  imageRole?: "root" | "detail" | "loop_tail" | "transition_start" | "transition_end"
  promptCacheKey?: string
  loopVideoStatus?: "idle" | "queued" | "ready" | "failed" | "skipped"
  loopTailImageUrl?: string
  layerSource?: {
    psdUrl?: string
    provider?: string
    layerCount?: number
  }
  ocr?: {
    provider?: string
    status: "idle" | "queued" | "ready" | "failed"
  }
  tts?: {
    provider?: string
    status: "idle" | "queued" | "ready" | "failed"
  }
  share?: {
    publicUrl?: string
    exportUrl?: string
  }
  providerCost?: {
    image?: number
    vision?: number
    segmentation?: number
    video?: number
    currency?: string
  }
  hotspots: OpenFlipbookHotspot[]
}

export type OpenFlipbookTransition = LayerDemoTransition & {
  sessionId?: string
  durationSec?: number
  loopVideoUrl?: string
}

export type OpenFlipbookSession = Omit<
  LayerDemoFlipbookSession,
  "nodes" | "transitions"
> & {
  prompt: string
  status: OpenFlipbookSessionStatus
  maxHotspotsPerNode: number
  intentPlan?: OpenFlipbookIntentPlan
  contentPlan?: OpenFlipbookContentPlan
  visualBrief?: OpenFlipbookVisualBrief
  promptFrameworkVersion?: string
  learningMode?: OpenFlipbookLearningMode | string
  nodes: Record<string, OpenFlipbookNode>
  transitions: Record<string, OpenFlipbookTransition>
  jobs: Record<string, OpenFlipbookJob>
}

export type OpenFlipbookSessionCreateRequest = {
  prompt: string
  maxDepth?: number
  maxHotspotsPerNode?: number
  prefetch?: boolean
}

export type OpenFlipbookSessionCreateResponse = {
  session: OpenFlipbookSession
  rootNode: OpenFlipbookNode
  rootJobId: string
}

export type OpenFlipbookSessionResponse = {
  session: OpenFlipbookSession
}

export type OpenFlipbookDrillRequest = {
  nodeId: string
  hotspotId: string
  options?: {
    generateTransition?: boolean
    trackTransition?: boolean
    forceRegenerateChild?: boolean
    forceRegenerateTransition?: boolean
    forceRegenerateTrack?: boolean
  }
}

export type OpenFlipbookDrillResponse = {
  session: OpenFlipbookSession
  childNode: OpenFlipbookNode
  transition?: OpenFlipbookTransition
  trackSet?: OpenFlipbookVideoTrackSet
  jobs: {
    childJobId?: string
    transitionJobId?: string
    trackJobId?: string
  }
  cached: {
    childNode: boolean
    transition: boolean
    trackSet: boolean
  }
}

export type OpenFlipbookJobStatusResponse = {
  session: OpenFlipbookSession
  job: OpenFlipbookJob
  node?: OpenFlipbookNode
  transition?: OpenFlipbookTransition
  trackSet?: OpenFlipbookVideoTrackSet
  ready: boolean
}

export type OpenFlipbookJobRetryResponse = {
  session: OpenFlipbookSession
  job: OpenFlipbookJob
}
