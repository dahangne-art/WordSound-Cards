# X-AnyLabeling Style AutoLabel Engine 一步到位方案

本文档描述如何把当前 `dancikapian` 的 `/layer-demo` 从 “GPT Vision bbox 矩形热点” 升级成类 X-AnyLabeling 的自动标注调度系统。

目标不是把 X-AnyLabeling 的 PyQt GUI 塞进 Next.js，而是模仿它的工程思想：

```text
模型注册表
  -> 多模型推理适配器
  -> Grounding 定位
  -> Segmentation 分割
  -> Mask 后处理
  -> 统一 shape/mask 输出
  -> Web 端可交互 overlay
```

最终效果：

```text
用户输入一句话
  -> gpt-image-2 生成完整插画
  -> VLM 规划可点击对象
  -> GroundingDINO / Florence-2 / DINO-X 找对象 bbox
  -> SAM / SAM-HQ / MobileSAM / SAM2 根据 bbox 出 mask
  -> 后处理 mask 边缘
  -> 保存 mask PNG / cutout PNG / metadata
  -> 前端 hover 显示贴边高亮
  -> 点击展示学习反馈
```

本文按“一步到位”设计，不再把 bbox demo 当成最终路线。当前 bbox 逻辑只作为 fallback。

## 1. 为什么模仿 X-AnyLabeling

X-AnyLabeling 的核心价值不是某一个算法，而是：

- 支持 SAM 系列、GroundingDINO、Florence2、YOLO、RMBG 等多种模型。
- 支持本地推理、远程推理、ONNX Runtime、TensorRT、OpenCV DNN。
- 用户选模型，输入图像，模型自动输出可编辑 shape。
- shape/mask 是统一抽象，模型可以替换。

我们的 openflipbook 需要的也是这个能力：

```text
图片不是静态图
图片需要被自动理解成多个可交互对象
每个对象需要语义、位置、轮廓、反馈内容
```

所以我们不复制 GUI，而复制它的调度系统。

## 2. 一步到位目标

### 2.1 用户可见目标

在 `/layer-demo` 页面里：

- 生成图后不再只看到矩形框。
- 鼠标 hover 到对象时，对象轮廓被贴边高亮。
- 选中对象时，mask 加强显示，并保留右侧学习反馈。
- 如果某个对象 mask 失败，才回退 bbox。
- diagnostics 能显示每个对象经过了哪个模型、耗时、是否 fallback。

### 2.2 工程目标

新增一个 `AutoLabel Engine`：

```text
Next.js API
  -> AutoLabel Orchestrator
  -> Model Registry
  -> Grounding Adapter
  -> Segmentation Adapter
  -> Mask Postprocess
  -> Storage
  -> LayerDemoPage
```

它必须满足：

- 模型可插拔。
- 本地慢速 CPU 可跑。
- 有云端/远程推理接口。
- 每个阶段失败不拖垮整个生成流程。
- 输出格式稳定，前端不关心底层模型是哪一个。
- 后续可以从 demo 迁移成 openflipbook 核心引擎。

## 3. 总体架构

```mermaid
flowchart TD
  A["User Prompt"] --> B["Image Generation: gpt-image-2"]
  B --> C["Planner: GPT Vision / VLM"]
  C --> D["AutoLabel Orchestrator"]
  D --> E["Model Registry"]
  E --> F["Grounding Adapter Pool"]
  F --> F1["GroundingDINO"]
  F --> F2["Florence-2"]
  F --> F3["DINO-X / Cloud Grounding"]
  D --> G["Segmentation Adapter Pool"]
  G --> G1["SAM ViT-B"]
  G --> G2["MobileSAM"]
  G --> G3["SAM-HQ"]
  G --> G4["SAM2"]
  D --> H["Mask Postprocess"]
  H --> I["Mask PNG / Cutout PNG / Contour Metadata"]
  I --> J["Storage"]
  J --> K["LayerDemoPage hotspots"]
  K --> L["Web Overlay"]
```

关键分工：

- VLM Planner 负责“哪些对象值得点击”。
- Grounding 负责“这个对象在哪里”。
- Segmentation 负责“这个对象的像素轮廓是什么”。
- Postprocess 负责“这个轮廓在网页上好不好看”。
- Frontend 只负责展示，不直接理解模型细节。

## 4. 数据流

### 4.1 当前 bbox 数据流

```text
prompt
  -> imagePrompt
  -> imageUrl
  -> GPT Vision hotspots
  -> bbox overlay
```

### 4.2 升级后的 AutoLabel 数据流

```text
prompt
  -> imagePrompt
  -> imageUrl
  -> GPT Vision candidate hotspots
  -> AutoLabel Engine
       -> normalize object phrases
       -> grounding bbox candidates
       -> bbox fusion / scoring
       -> segmentation mask
       -> mask postprocess
       -> asset persistence
       -> diagnostics
  -> page.hotspots with maskUrl
  -> frontend mask overlay
```

## 5. 统一数据结构

更新 `types/layer-demo.ts`。

```ts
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
  width: number
  height: number
  areaRatio: number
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
  source: "gpt_vision_bbox" | "grounded_sam_mask"
  status: "bbox_only" | "mask_generated" | "mask_failed" | "grounding_failed"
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
```

兼容原则：

- `bbox` 永远存在，作为 fallback。
- `mask` 可选；存在时前端优先用 mask。
- `status` 告诉前端和 diagnostics 当前对象走到了哪一步。
- `source` 从 `gpt_vision_bbox` 升级到 `grounded_sam_mask`，但旧逻辑仍可显示。

## 6. 文件结构

新增一个本地 auto-labeling 子系统：

```text
src/server/autolabel/
  autolabel-engine.ts
  autolabel-types.ts
  model-registry.ts
  phrase-normalizer.ts
  bbox-fusion.ts
  diagnostics.ts

src/server/autolabel/grounding/
  grounding-adapter.ts
  gpt-vision-grounding-adapter.ts
  grounding-dino-adapter.ts
  florence2-adapter.ts
  remote-grounding-adapter.ts

src/server/autolabel/segmentation/
  segmentation-adapter.ts
  sam-local-adapter.ts
  mobile-sam-local-adapter.ts
  sam2-local-adapter.ts
  remote-sam-adapter.ts

src/server/autolabel/postprocess/
  mask-postprocess.ts
  mask-storage.ts
  contour-extract.ts

scripts/autolabel/
  sam_segment.py
  grounding_dino_detect.py
  florence2_detect.py
  mask_postprocess.py
  requirements-autolabel.txt
  models.json

public/uploads/layer-demo-masks/
```

当前 `src/server/services/layer-demo-service.ts` 不再直接完成全部逻辑，而是调用：

```ts
const autoLabelResult = await runAutoLabelEngine({
  pageId,
  imageUrl,
  imagePath,
  imageWidth,
  imageHeight,
  userPrompt,
  imagePrompt,
  candidateHotspots,
})
```

## 7. Model Registry 设计

模仿 X-AnyLabeling 的模型管理方式，所有模型先注册，再由调度器选择。

`scripts/autolabel/models.json`：

```json
{
  "grounding": [
    {
      "id": "gpt_vision_bbox",
      "type": "grounding",
      "runtime": "node",
      "enabled": true,
      "priority": 100,
      "requiresGpu": false
    },
    {
      "id": "grounding_dino_swin_t",
      "type": "grounding",
      "runtime": "python",
      "enabled": false,
      "priority": 80,
      "requiresGpu": true,
      "checkpointPath": "models/grounding-dino/groundingdino_swint_ogc.pth",
      "configPath": "models/grounding-dino/GroundingDINO_SwinT_OGC.py"
    },
    {
      "id": "florence2_base",
      "type": "grounding",
      "runtime": "python",
      "enabled": false,
      "priority": 70,
      "requiresGpu": false,
      "modelName": "microsoft/Florence-2-base"
    },
    {
      "id": "remote_grounding",
      "type": "grounding",
      "runtime": "http",
      "enabled": false,
      "priority": 90,
      "endpointEnv": "AUTOLABEL_REMOTE_GROUNDING_URL"
    }
  ],
  "segmentation": [
    {
      "id": "sam_vit_b",
      "type": "segmentation",
      "runtime": "python",
      "enabled": true,
      "priority": 80,
      "requiresGpu": false,
      "checkpointPath": "models/sam/sam_vit_b_01ec64.pth",
      "modelType": "vit_b"
    },
    {
      "id": "mobile_sam",
      "type": "segmentation",
      "runtime": "python",
      "enabled": true,
      "priority": 90,
      "requiresGpu": false,
      "checkpointPath": "models/mobile-sam/mobile_sam.pt",
      "modelType": "vit_t"
    },
    {
      "id": "sam_hq_vit_b",
      "type": "segmentation",
      "runtime": "python",
      "enabled": false,
      "priority": 70,
      "requiresGpu": false,
      "checkpointPath": "models/sam-hq/sam_hq_vit_b.pth"
    },
    {
      "id": "sam2_hiera_tiny",
      "type": "segmentation",
      "runtime": "python",
      "enabled": false,
      "priority": 85,
      "requiresGpu": false,
      "checkpointPath": "models/sam2/sam2_hiera_tiny.pt",
      "configPath": "configs/sam2_hiera_t.yaml"
    },
    {
      "id": "remote_sam",
      "type": "segmentation",
      "runtime": "http",
      "enabled": false,
      "priority": 95,
      "endpointEnv": "AUTOLABEL_REMOTE_SAM_URL"
    }
  ]
}
```

调度规则：

```text
1. 如果 remote_sam 可用，优先 remote_sam。
2. 如果本地有 mobile_sam，优先 mobile_sam，因为 CPU 速度更好。
3. 如果追求质量，切 sam_hq 或 sam2。
4. 如果 segmentation 全失败，保留 bbox_only。
5. grounding 优先 remote / GroundingDINO / Florence2，最后 fallback 到 GPT Vision bbox。
```

## 8. 环境变量

`.env.example` 增加：

```env
# AutoLabel Engine
AUTOLABEL_ENABLED=true
AUTOLABEL_MODE=hybrid
AUTOLABEL_PYTHON_PATH=python
AUTOLABEL_MODEL_REGISTRY_PATH=scripts/autolabel/models.json
AUTOLABEL_TIMEOUT_MS=600000
AUTOLABEL_MAX_HOTSPOTS=6
AUTOLABEL_WORKSPACE_DIR=.next/autolabel

# Grounding
AUTOLABEL_GROUNDING_PROVIDER=auto
AUTOLABEL_GROUNDING_MIN_CONFIDENCE=0.25
AUTOLABEL_REMOTE_GROUNDING_URL=
AUTOLABEL_REMOTE_GROUNDING_API_KEY=

# Segmentation
AUTOLABEL_SEGMENTATION_PROVIDER=auto
AUTOLABEL_SEGMENTATION_MIN_AREA_RATIO=0.002
AUTOLABEL_SEGMENTATION_MAX_AREA_RATIO=0.35
AUTOLABEL_REMOTE_SAM_URL=
AUTOLABEL_REMOTE_SAM_API_KEY=

# Mask postprocess
AUTOLABEL_MASK_DILATE_PIXELS=2
AUTOLABEL_MASK_ERODE_PIXELS=0
AUTOLABEL_MASK_BLUR_RADIUS=1
AUTOLABEL_MASK_MIN_COMPONENT_AREA=64
AUTOLABEL_MASK_ALPHA=0.42
```

说明：

- `AUTOLABEL_MODE=local`：只跑本地 Python。
- `AUTOLABEL_MODE=remote`：只跑远程 HTTP。
- `AUTOLABEL_MODE=hybrid`：远程优先，本地 fallback。
- `AUTOLABEL_ENABLED=false` 时完全回退当前 bbox demo。

## 9. AutoLabel Engine 主流程

`src/server/autolabel/autolabel-engine.ts`：

```ts
export async function runAutoLabelEngine(input: AutoLabelInput): Promise<AutoLabelOutput> {
  const config = readAutoLabelConfig()
  if (!config.enabled) return bboxOnly(input)

  const registry = await loadModelRegistry(config.registryPath)
  const groundingAdapters = createGroundingAdapters(registry, config)
  const segmentationAdapters = createSegmentationAdapters(registry, config)

  const results = []
  for (const hotspot of input.candidateHotspots.slice(0, config.maxHotspots)) {
    const grounding = await groundHotspot({
      image: input.image,
      hotspot,
      adapters: groundingAdapters,
      fallbackBox: hotspot.bbox,
    })

    const mask = await segmentHotspot({
      image: input.image,
      hotspot,
      grounding,
      adapters: segmentationAdapters,
    })

    results.push(mergeHotspot({ hotspot, grounding, mask }))
  }

  return {
    hotspots: results,
    diagnostics: buildAutoLabelDiagnostics(results),
  }
}
```

阶段失败策略：

```text
VLM 候选失败 -> 返回空热点 + warning
Grounding 失败 -> 使用 VLM bbox
SAM 失败 -> bbox_only
Postprocess 失败 -> 使用原始 mask
Storage 失败 -> bbox_only
```

不能因为一个对象失败导致整张图失败。

## 10. Phrase Normalizer

VLM 给的 `groundingPhrase` 有时不够适合 detection，例如：

```text
"the small blue passport on the desk"
```

GroundingDINO 更喜欢短名词短语：

```text
"passport"
```

新增 `phrase-normalizer.ts`：

```ts
export function normalizeGroundingPhrase(input: {
  label: string
  zhLabel: string
  groundingPhrase: string
  userPrompt: string
}) {
  return {
    primary: "passport",
    aliases: ["passport", "travel document", "blue passport"],
    negativePhrases: ["background", "wall", "floor", "text"],
  }
}
```

规则：

- 优先英文 label。
- 去掉颜色、方位、形容词，保留核心名词。
- 对机场场景内置 alias：
  - boarding pass -> boarding pass, ticket
  - suitcase -> suitcase, luggage
  - monitor -> screen, display, monitor
  - counter -> check-in counter, desk

## 11. Grounding Adapter

统一接口：

```ts
export type GroundingAdapter = {
  id: string
  kind: "grounding"
  isAvailable(): Promise<boolean>
  detect(input: GroundingInput): Promise<GroundingCandidate[]>
}
```

### 11.1 GPT Vision Grounding Adapter

这是 fallback adapter。

输入：VLM 已有 bbox。  
输出：原 bbox。

用途：

- GroundingDINO 没装时仍可运行。
- GroundingDINO 找不到对象时兜底。

### 11.2 GroundingDINO Adapter

输入：

```json
{
  "imagePath": "...",
  "phrases": ["passport", "boarding pass"]
}
```

输出：

```json
{
  "candidates": [
    {
      "phrase": "passport",
      "bbox": [312, 441, 480, 566],
      "confidence": 0.61,
      "source": "grounding_dino"
    }
  ]
}
```

本地 GPU 最佳，CPU 可作为低速实验。因为你的电脑无 GPU，所以它不是第一可用 adapter，但接口要一次设计好。

### 11.3 Florence-2 Adapter

Florence-2 的价值是比 GroundingDINO 更容易部署到 CPU/HuggingFace endpoint，同时可做 region proposal / object detection / dense caption。

策略：

```text
image + phrase
  -> prompt: <OD> / <CAPTION_TO_PHRASE_GROUNDING>
  -> parse bbox
  -> 转归一化坐标
```

如果 Florence-2 输出多个框：

- 选 confidence 高的。
- 和 VLM bbox IoU 更高的优先。
- 面积过大/过小过滤。

### 11.4 Remote Grounding Adapter

HTTP 协议：

```http
POST {AUTOLABEL_REMOTE_GROUNDING_URL}
Authorization: Bearer {AUTOLABEL_REMOTE_GROUNDING_API_KEY}
Content-Type: application/json
```

请求：

```json
{
  "imageUrl": "https://...",
  "imageBase64": "...",
  "objects": [
    {
      "id": "passport",
      "phrase": "passport",
      "fallbackBox": {"x": 0.1, "y": 0.2, "w": 0.2, "h": 0.2}
    }
  ]
}
```

响应：

```json
{
  "results": [
    {
      "id": "passport",
      "bbox": {"x": 0.12, "y": 0.31, "w": 0.09, "h": 0.13},
      "confidence": 0.73,
      "source": "remote_grounding"
    }
  ]
}
```

## 12. BBox Fusion

Grounding 结果不能盲信。要融合 VLM bbox 和 grounding bbox。

输入：

- `visionBox`
- `groundingBox`
- `groundingConfidence`
- `phrase`

规则：

```text
1. grounding confidence < 阈值 -> 用 visionBox
2. groundingBox 面积过大 -> 用 visionBox
3. groundingBox 面积过小 -> 用 visionBox
4. visionBox 与 groundingBox IoU > 0.2 -> 用 groundingBox
5. IoU 很低但 grounding confidence 很高 -> 用 groundingBox，但记录 warning
6. IoU 很低且 confidence 一般 -> 用 visionBox
```

这一步重要，因为 AI 生成图经常有风格化物体，GroundingDINO 可能误检。

## 13. Segmentation Adapter

统一接口：

```ts
export type SegmentationAdapter = {
  id: string
  kind: "segmentation"
  isAvailable(): Promise<boolean>
  segment(input: SegmentationInput): Promise<SegmentationMask>
}
```

输入：

```ts
type SegmentationInput = {
  imagePath: string
  imageWidth: number
  imageHeight: number
  hotspotId: string
  box: LayerDemoBox
  phrase: string
}
```

输出：

```ts
type SegmentationMask = {
  hotspotId: string
  maskPath: string
  areaRatio: number
  confidence?: number
  source: string
}
```

### 13.1 SAM Local Adapter

`scripts/autolabel/sam_segment.py`：

```bash
python scripts/autolabel/sam_segment.py \
  --image path/to/image.png \
  --input path/to/hotspots.json \
  --output .next/autolabel/{pageId}/masks.json \
  --checkpoint models/sam/sam_vit_b_01ec64.pth \
  --model-type vit_b \
  --device cpu
```

输入 JSON：

```json
{
  "imageWidth": 1536,
  "imageHeight": 864,
  "hotspots": [
    {
      "id": "passport",
      "box": {"x": 0.18, "y": 0.58, "w": 0.11, "h": 0.09}
    }
  ]
}
```

输出 JSON：

```json
{
  "masks": [
    {
      "hotspotId": "passport",
      "maskPath": ".next/autolabel/ld_x/masks/passport.png",
      "areaRatio": 0.021,
      "source": "sam_vit_b"
    }
  ],
  "warnings": []
}
```

Python 内部逻辑：

```python
image = cv2.imread(image_path)
predictor.set_image(image_rgb)
box_xyxy = normalized_box_to_pixels(box, width, height)
masks, scores, logits = predictor.predict(
    box=box_xyxy,
    multimask_output=True,
)
best_mask = masks[np.argmax(scores)]
save_alpha_png(best_mask)
```

### 13.2 MobileSAM Adapter

MobileSAM 优先用于 CPU。质量略弱，但速度更适合 demo。

调度策略：

```text
如果 mobile_sam checkpoint 存在 -> 优先 mobile_sam
如果 mobile_sam 不存在但 sam_vit_b 存在 -> sam_vit_b
如果都没有 -> remote_sam 或 bbox fallback
```

### 13.3 SAM-HQ Adapter

SAM-HQ 适合更细边缘，但更重。  
用于最终录屏质量模式：

```env
AUTOLABEL_SEGMENTATION_PROVIDER=sam_hq_vit_b
```

### 13.4 SAM2 Adapter

SAM2 更适合后续多帧/视频/flipbook 页间连续性。

当前静态图也可以用 SAM2 image predictor。  
但是第一期接入时，不要依赖它做 tracking，只做 image mask。

未来升级：

```text
第 1 页对象 mask
  -> 点击生成第 2 页
  -> SAM2 video/image memory 追踪同一对象语义
```

## 14. Mask Postprocess

SAM 直接输出的 mask 可能有：

- 毛边。
- 小碎片。
- 漏洞。
- 边缘太贴导致 hover 不明显。
- mask 面积异常。

新增 `mask-postprocess.ts` 和 `scripts/autolabel/mask_postprocess.py`。

处理流程：

```text
raw mask
  -> largest connected component
  -> fill holes
  -> remove small components
  -> optional erode
  -> optional dilate
  -> optional gaussian blur alpha edge
  -> save alpha PNG
  -> compute contour bbox / area ratio
```

OpenCV 伪代码：

```python
mask = read_grayscale(mask_path)
mask = keep_largest_component(mask)
mask = fill_holes(mask)
mask = remove_small_components(mask, min_area=64)
if erode_pixels > 0:
    mask = erode(mask, erode_pixels)
if dilate_pixels > 0:
    mask = dilate(mask, dilate_pixels)
alpha = gaussian_blur(mask, radius=1)
save_rgba_overlay(alpha)
```

输出两种资源：

```text
maskUrl: 透明底橙色 alpha 高亮图
cutoutUrl: 原图物体抠图，可用于点击后的卡片/下一页动画
```

## 15. Storage 设计

路径：

```text
public/uploads/layer-demo-masks/{year}/{month}/{pageId}/{hotspotId}.png
public/uploads/layer-demo-cutouts/{year}/{month}/{pageId}/{hotspotId}.png
public/uploads/layer-demo-metadata/{year}/{month}/{pageId}.json
```

如果 `STORAGE_PROVIDER=qiniu`，走现有 `persistImageBuffer`。

命名规则：

- `pageId` 来自服务端 UUID。
- `hotspotId` 经过 kebab-case 和 hash 后缀。
- 用户输入不进入文件路径。

## 16. 前端 Overlay 设计

### 16.1 当前 bbox overlay

当前是：

```tsx
<button style={boxStyle(hotspot)} />
```

升级后保留 bbox button 作为点击区域，但视觉层使用 mask：

```tsx
<button style={boxStyle(hotspot)} aria-label={...}>
  {hotspot.mask ? (
    <img
      src={hotspot.mask.maskUrl}
      className="absolute inset-0 h-full w-full object-fill opacity-0 group-hover:opacity-100"
    />
  ) : (
    <span className="bbox-highlight" />
  )}
</button>
```

但注意：如果 mask PNG 是整图尺寸，不应该放在 bbox button 里裁切；应该作为全画布 overlay。

### 16.2 推荐实现：整图 mask overlay

```tsx
<div className="relative aspect-video">
  <img src={page.imageUrl} />

  {page.hotspots.map((hotspot) => (
    <button className="absolute" style={boxStyle(hotspot)} />
  ))}

  {activeHotspot?.mask ? (
    <img
      src={activeHotspot.mask.maskUrl}
      className="pointer-events-none absolute inset-0 h-full w-full object-fill"
    />
  ) : null}
</div>
```

这样 mask 坐标天然和整图一致，不会有 bbox 裁切错位问题。

### 16.3 Hover 状态

状态：

```ts
const [hoveredHotspotId, setHoveredHotspotId] = useState<string | null>(null)
const activeHotspot = hoveredHotspot ?? selectedHotspot
```

显示优先级：

```text
hovered mask
  > selected mask
  > hovered bbox
  > selected bbox
```

### 16.4 视觉样式

mask PNG 本身保存为橙色半透明：

```text
rgba(234, 88, 12, 0.36)
```

前端再加：

```css
filter: drop-shadow(0 0 8px rgba(234,88,12,.42));
mix-blend-mode: multiply;
```

如果图片偏暗，切：

```css
mix-blend-mode: screen;
```

## 17. API 改造

当前：

```text
POST /api/layer-demo/generate
  -> image
  -> vision
  -> page
```

升级：

```text
POST /api/layer-demo/generate
  -> image
  -> vision candidates
  -> autolabel engine
  -> page with masks
```

响应示例：

```json
{
  "page": {
    "id": "ld_x",
    "imageUrl": "/uploads/layer-demo/2026/05/ld_x.png",
    "hotspots": [
      {
        "id": "passport",
        "label": "passport",
        "bbox": {"x": 0.18, "y": 0.58, "w": 0.11, "h": 0.09},
        "mask": {
          "maskUrl": "/uploads/layer-demo-masks/2026/05/ld_x/passport.png",
          "cutoutUrl": "/uploads/layer-demo-cutouts/2026/05/ld_x/passport.png",
          "width": 1536,
          "height": 864,
          "areaRatio": 0.021,
          "source": "sam_vit_b",
          "postprocess": {
            "blurRadius": 1,
            "dilatePixels": 2,
            "erodePixels": 0,
            "minComponentArea": 64
          }
        },
        "status": "mask_generated",
        "source": "grounded_sam_mask"
      }
    ],
    "diagnostics": {
      "autoLabel": {
        "enabled": true,
        "mode": "hybrid",
        "groundingProvider": "gpt_vision_bbox",
        "segmentationProvider": "sam_vit_b",
        "requestedHotspotCount": 6,
        "groundedCount": 6,
        "maskCount": 5,
        "fallbackCount": 1,
        "totalDurationMs": 186000,
        "warnings": ["mask_failed:monitor"]
      }
    }
  }
}
```

## 18. Python Worker 协议

Node 不直接 import Python 模型。用 CLI JSON 协议，降低耦合。

### 18.1 Segmentation 输入

`.next/autolabel/{pageId}/segment-input.json`：

```json
{
  "imagePath": "public/uploads/layer-demo/2026/05/ld_x.png",
  "imageWidth": 1536,
  "imageHeight": 864,
  "device": "cpu",
  "model": {
    "id": "sam_vit_b",
    "checkpointPath": "models/sam/sam_vit_b_01ec64.pth",
    "modelType": "vit_b"
  },
  "hotspots": [
    {
      "id": "passport",
      "phrase": "passport",
      "box": {"x": 0.18, "y": 0.58, "w": 0.11, "h": 0.09}
    }
  ],
  "postprocess": {
    "blurRadius": 1,
    "dilatePixels": 2,
    "erodePixels": 0,
    "minComponentArea": 64
  },
  "outputDir": ".next/autolabel/ld_x/masks"
}
```

### 18.2 Segmentation 输出

`.next/autolabel/{pageId}/segment-output.json`：

```json
{
  "results": [
    {
      "hotspotId": "passport",
      "maskPath": ".next/autolabel/ld_x/masks/passport-mask.png",
      "cutoutPath": ".next/autolabel/ld_x/masks/passport-cutout.png",
      "areaRatio": 0.021,
      "score": 0.92,
      "source": "sam_vit_b",
      "durationMs": 28400
    }
  ],
  "warnings": [],
  "durationMs": 166000
}
```

### 18.3 Node 调用

```ts
const child = spawn(pythonPath, [
  "scripts/autolabel/sam_segment.py",
  "--input", inputPath,
  "--output", outputPath,
], {
  cwd: process.cwd(),
  stdio: ["ignore", "pipe", "pipe"],
})
```

必须：

- timeout。
- stderr 截断记录。
- 不打印 base64。
- worker 失败不 throw 到整个 page，返回 bbox fallback。

## 19. 依赖安装策略

不要把大型 Python 依赖塞进 Next.js `package.json`。

用独立 requirements：

`scripts/autolabel/requirements-autolabel.txt`：

```text
torch
torchvision
opencv-python
pillow
numpy
segment-anything @ git+https://github.com/facebookresearch/segment-anything.git
```

可选：

```text
mobile-sam @ git+https://github.com/ChaoningZhang/MobileSAM.git
sam-hq @ git+https://github.com/SysCV/sam-hq.git
sam2 @ git+https://github.com/facebookresearch/sam2.git
transformers
accelerate
```

推荐创建单独 venv：

```powershell
python -m venv .venv-autolabel
.\.venv-autolabel\Scripts\python.exe -m pip install -r scripts\autolabel\requirements-autolabel.txt
```

`.env.local`：

```env
AUTOLABEL_PYTHON_PATH=.venv-autolabel/Scripts/python.exe
```

## 20. 模型权重管理

目录：

```text
models/
  sam/
    sam_vit_b_01ec64.pth
  mobile-sam/
    mobile_sam.pt
  sam-hq/
    sam_hq_vit_b.pth
  grounding-dino/
    groundingdino_swint_ogc.pth
    GroundingDINO_SwinT_OGC.py
  sam2/
    sam2_hiera_tiny.pt
```

`.gitignore` 必须忽略：

```text
models/
.venv-autolabel/
.next/autolabel/
public/uploads/layer-demo-masks/
public/uploads/layer-demo-cutouts/
```

是否忽略 `public/uploads/layer-demo-masks/` 取决于是否要提交 demo 样例。默认不提交。

## 21. 质量评分

每个 mask 输出后计算质量：

```ts
type MaskQuality = {
  areaRatio: number
  bboxCoverage: number
  edgeTouchRatio: number
  componentCount: number
  accepted: boolean
  rejectionReason?: string
}
```

规则：

```text
areaRatio < 0.002 -> reject: too_small
areaRatio > 0.35 -> reject: too_large
componentCount > 4 -> reject: fragmented
mask bbox 与 grounding bbox IoU < 0.25 -> reject: drifted
mask touching image edge too much -> warn: edge_touch
```

拒绝后：

```text
mask_failed
  -> frontend bbox fallback
  -> diagnostics warning
```

## 22. 性能策略

你说慢无所谓，但仍要避免不可控慢。

策略：

- 最多处理 6 个热点。
- Python worker 一次加载模型，一次处理全部热点，不要每个热点启动一次。
- 生成 mask 串行即可；CPU 上并行反而可能更慢。
- Next.js API timeout 设置 10 分钟。
- 前端文案显示“正在生成插画并分割对象，可能需要 2-5 分钟”。
- diagnostics 显示阶段耗时：
  - imageMs
  - visionMs
  - groundingMs
  - segmentationMs
  - postprocessMs

## 23. 前端交互升级

`LayerDemoCanvas` 需要新增：

```ts
hoveredHotspotId
activeOverlayHotspot
```

渲染层：

```text
base image
mask overlay image for active hotspot
bbox buttons for pointer/click target
label tooltip
fallback bbox visual if no mask
```

当有 mask：

- hover 不显示矩形填充。
- bbox button 仍然存在，但透明，只用于命中区域。
- mask overlay 显示贴边橙色。

当无 mask：

- 使用当前矩形 hover。

Feedback panel 增加：

```text
Status: mask_generated / bbox_only
Grounding: grounding_dino / gpt_vision_bbox
Segmentation: sam_vit_b / mobile_sam
Mask area: 2.1%
```

## 24. API 层拆分

保留现有：

```text
POST /api/layer-demo/generate
```

新增调试 API：

```text
POST /api/layer-demo/autolabel
POST /api/layer-demo/remask
GET  /api/layer-demo/models
```

### 24.1 `/api/layer-demo/autolabel`

输入已有图片和热点，重跑 mask，不重新生成图。

用途：

- 调 mask 参数。
- 比较 SAM / MobileSAM / SAM-HQ。
- 不浪费 gpt-image-2 成本。

请求：

```json
{
  "imageUrl": "https://...",
  "imageWidth": 1536,
  "imageHeight": 864,
  "hotspots": [...]
}
```

### 24.2 `/api/layer-demo/remask`

只重跑一个 hotspot：

```json
{
  "pageId": "ld_x",
  "hotspotId": "passport",
  "bbox": {"x": 0.1, "y": 0.2, "w": 0.2, "h": 0.2},
  "provider": "sam_hq_vit_b"
}
```

### 24.3 `/api/layer-demo/models`

返回当前可用模型：

```json
{
  "grounding": [
    {"id": "gpt_vision_bbox", "available": true},
    {"id": "grounding_dino_swin_t", "available": false, "reason": "missing_checkpoint"}
  ],
  "segmentation": [
    {"id": "sam_vit_b", "available": true},
    {"id": "mobile_sam", "available": false, "reason": "missing_package"}
  ]
}
```

## 25. 当前项目接入点

### 25.1 `layer-demo-service.ts`

当前末尾：

```ts
const hotspots = filterHotspots(visionResult.rawHotspots)
```

升级为：

```ts
const candidateHotspots = filterHotspots(visionResult.rawHotspots)
const autoLabel = await runAutoLabelEngine({
  pageId,
  userPrompt,
  imagePrompt,
  imageUrl: imageResult.imageUrl,
  imageBuffer: imageResult.buffer,
  imageMediaType: imageResult.mediaType,
  imageWidth: IMAGE_WIDTH,
  imageHeight: IMAGE_HEIGHT,
  hotspots: candidateHotspots,
})

const hotspots = autoLabel.hotspots
```

### 25.2 `layer-demo-canvas.tsx`

新增：

```tsx
const activeHotspot = hoveredHotspot ?? selectedHotspot
```

如果 `activeHotspot.mask?.maskUrl` 存在：

```tsx
<img src={activeHotspot.mask.maskUrl} className="absolute inset-0" />
```

### 25.3 `layer-demo-feedback-panel.tsx`

显示 mask diagnostics。

### 25.4 Checklist

新增 `X_ANYLABELING_STYLE_AUTOLABEL_CHECKLIST.md`，专门追踪这次高难度升级，不混到已完成的 bbox checklist。

## 26. 实施顺序：一步到位，但分层提交

虽然目标一步到位，工程上仍要按依赖顺序实现，不然无法验证。

### 26.1 建立类型和 registry

完成：

- `autolabel-types.ts`
- `model-registry.ts`
- `.env.example`
- `models.json`
- `types/layer-demo.ts` mask 字段

验收：

- `/api/layer-demo/models` 能列出可用/不可用模型。

### 26.2 建立 Python worker 协议

完成：

- `scripts/autolabel/sam_segment.py`
- `requirements-autolabel.txt`
- 输入/输出 JSON schema
- Node spawn wrapper

验收：

- 用已有图片和 bbox 直接跑出一张 mask PNG。

### 26.3 接入 AutoLabel Engine

完成：

- `runAutoLabelEngine`
- segmentation adapter
- bbox fallback
- mask storage
- diagnostics

验收：

- `/api/layer-demo/autolabel` 输入已有 page response，能返回 maskUrl。

### 26.4 改造 generate 链路

完成：

- `/api/layer-demo/generate` 自动跑 autolabel。
- 返回 `mask` 字段。
- 失败时回退 bbox。

验收：

- 一次完整生成返回 3 个以上 `mask_generated`。

### 26.5 改造前端 overlay

完成：

- hover mask overlay。
- selected mask overlay。
- bbox fallback。
- diagnostics 显示。

验收：

- 页面肉眼看到贴边物体高亮。

### 26.6 加 GroundingDINO/F Florence2

完成：

- grounding adapter。
- bbox fusion。
- remote grounding adapter。

验收：

- 对同一图重跑，至少 3 个对象 bbox 比 GPT Vision 更贴近。

## 27. 风险和解决方式

### 27.1 CPU 太慢

解决：

- 优先 MobileSAM。
- 限制热点数量。
- 支持 `/remask` 单对象重跑。
- 支持 remote_sam。

### 27.2 SAM mask 切错对象

原因：

- bbox 太大。
- bbox 框住多个对象。
- 图片中对象重叠。

解决：

- bbox fusion。
- prompt 要求生成图减少重叠。
- 对 mask 做质量检测。
- 加 point prompt：bbox 中心点作为正点，bbox 外周作为负点。

### 27.3 GroundingDINO 本地装不上

解决：

- GroundingDINO 作为 optional adapter。
- Florence2 / remote grounding 作为替代。
- GPT Vision bbox 永远 fallback。

### 27.4 mask overlay 对不齐

解决：

- mask PNG 保存整图尺寸。
- 前端图片固定 16:9，`object-fill`。
- 不把 mask 放进 bbox button 裁切。

### 27.5 生成图不适合分割

解决：

- image prompt 强制对象大、分离、少遮挡。
- diagnostics 提示“场景过拥挤”。
- 给用户建议重新生成。

## 28. 成功标准

高难度版本完成后，必须满足：

- `/layer-demo` 仍可直接使用。
- 输入 `机场值机英语场景` 能生成图。
- 自动候选对象不少于 4 个。
- 至少 3 个对象有 `maskUrl`。
- hover 时显示贴边 mask，不是矩形。
- mask 失败对象自动 fallback bbox。
- diagnostics 能看出每个阶段模型和耗时。
- 不影响首页、工作台、后台、计费逻辑。
- `npm run lint` 通过。

## 29. 最终传播版本的技术表达

对外可以这样说：

```text
我做了一个开源的 AI 可交互图解书引擎。
它不是简单给图片画框，而是借鉴 X-AnyLabeling 的自动标注思路：
先用 AI 生成完整学习场景，再自动定位图中可学习对象，
然后通过 Grounded-SAM 风格的分割链路生成对象级 mask。
用户 hover 到图中物体时，物体会被贴边高亮；
点击后进入对应的英语学习反馈。
```

技术亮点：

```text
gpt-image-2 image generation
GPT Vision hotspot planning
GroundingDINO / Florence style grounding
SAM / SAM2 segmentation
Mask postprocess
Interactive web overlay
```

这比“矩形热点 demo”更接近真正的 openflipbook。

