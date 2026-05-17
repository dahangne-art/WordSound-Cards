import type {
  LayerDemoAutoLabelDiagnostics,
  LayerDemoBox,
  LayerDemoHotspot,
  LayerDemoMaskAsset,
} from "@/types/layer-demo"

export type AutoLabelMode = "local" | "remote" | "hybrid"

export type AutoLabelConfig = {
  enabled: boolean
  mode: AutoLabelMode
  pythonPath: string
  registryPath: string
  timeoutMs: number
  maxHotspots: number
  workspaceDir: string
  groundingProvider: string
  groundingMinConfidence: number
  segmentationProvider: string
  segmentationMinAreaRatio: number
  segmentationMaxAreaRatio: number
  maskDilatePixels: number
  maskErodePixels: number
  maskBlurRadius: number
  maskMinComponentArea: number
  maskAlpha: number
  remoteGroundingUrl: string
  remoteGroundingApiKey: string
  remoteSamUrl: string
  remoteSamApiKey: string
}

export type AutoLabelModelRuntime = "node" | "python" | "http"
export type AutoLabelModelType = "grounding" | "segmentation"

export type AutoLabelModelConfig = {
  id: string
  type: AutoLabelModelType
  runtime: AutoLabelModelRuntime
  enabled: boolean
  priority: number
  requiresGpu?: boolean
  checkpointPath?: string
  configPath?: string
  modelType?: string
  modelName?: string
  endpointEnv?: string
}

export type AutoLabelModelRegistry = {
  grounding: AutoLabelModelConfig[]
  segmentation: AutoLabelModelConfig[]
}

export type AutoLabelModelAvailability = AutoLabelModelConfig & {
  available: boolean
  reason?: string
}

export type AutoLabelModelStatus = {
  grounding: AutoLabelModelAvailability[]
  segmentation: AutoLabelModelAvailability[]
}

export type NormalizedGroundingPhrase = {
  primary: string
  aliases: string[]
  negativePhrases: string[]
}

export type GroundingCandidate = {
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

export type GroundingInput = {
  imagePath: string
  pageDir?: string
  imageUrl: string
  imageWidth: number
  imageHeight: number
  hotspot: LayerDemoHotspot
  phrase: NormalizedGroundingPhrase
}

export type GroundingBatchInput = {
  imagePath: string
  pageDir?: string
  imageUrl: string
  imageWidth: number
  imageHeight: number
  items: Array<{
    hotspot: LayerDemoHotspot
    phrase: NormalizedGroundingPhrase
  }>
}

export type GroundingAdapter = {
  id: string
  kind: "grounding"
  isAvailable: () => Promise<boolean>
  detect: (input: GroundingInput) => Promise<GroundingCandidate[]>
  detectBatch?: (input: GroundingBatchInput) => Promise<Map<string, GroundingCandidate[]>>
}

export type SegmentationInput = {
  pageId: string
  imagePath: string
  imageUrl: string
  imageWidth: number
  imageHeight: number
  hotspots: Array<{
    id: string
    phrase: string
    box: LayerDemoBox
  }>
  model: AutoLabelModelConfig
  outputDir: string
}

export type SegmentationMask = {
  hotspotId: string
  maskPath: string
  cutoutPath?: string
  contour?: Array<{ x: number; y: number }>
  areaRatio: number
  score?: number
  bbox?: LayerDemoBox
  bboxCoverage?: number
  edgeTouchRatio?: number
  componentCount?: number
  source: LayerDemoMaskAsset["source"]
  durationMs: number
}

export type SegmentationAdapter = {
  id: string
  kind: "segmentation"
  isAvailable: () => Promise<boolean>
  segment: (input: SegmentationInput) => Promise<SegmentationMask[]>
}

export type MaskQuality = {
  areaRatio: number
  bboxCoverage: number
  edgeTouchRatio: number
  componentCount: number
  accepted: boolean
  rejectionReason?: string
}

export type PythonWorkerResult<T> = {
  ok: boolean
  data?: T
  stdout: string
  stderr: string
  exitCode?: number | null
  error?: string
  timedOut?: boolean
}

export type AutoLabelInput = {
  pageId: string
  userPrompt: string
  imagePrompt: string
  imageUrl: string
  imageBuffer: Buffer
  imageMediaType: string
  imageWidth: number
  imageHeight: number
  hotspots: LayerDemoHotspot[]
  groundingProvider?: string
  segmentationProvider?: string
  storage?: {
    maskDirectorySegments?: string[]
    cutoutDirectorySegments?: string[]
    metadataDirectorySegments?: string[]
  }
}

export type AutoLabelOutput = {
  hotspots: LayerDemoHotspot[]
  diagnostics: LayerDemoAutoLabelDiagnostics
}

export type SegmentWorkerInput = {
  imagePath: string
  imageWidth: number
  imageHeight: number
  device: "cpu" | "cuda"
  model: {
    id: string
    checkpointPath: string
    modelType: string
    configPath?: string
  }
  hotspots: Array<{
    id: string
    phrase: string
    box: LayerDemoBox
  }>
  postprocess: {
    blurRadius: number
    dilatePixels: number
    erodePixels: number
    minComponentArea: number
    alpha: number
  }
  outputDir: string
}

export type SegmentWorkerOutput = {
  results: SegmentationMask[]
  warnings: string[]
  durationMs: number
}
