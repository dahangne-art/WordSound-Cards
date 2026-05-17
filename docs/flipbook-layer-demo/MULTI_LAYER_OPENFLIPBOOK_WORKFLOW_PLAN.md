# Multi Layer OpenFlipbook 自动生成工作流技术方案

本文档描述如何把当前已经跑通的 `/layer-demo-showcase` 固定样例，升级成一个通用工作流：

```text
用户输入一句场景 prompt
  -> AI 生成 root 场景图
  -> AI 识别 root 图中可点击对象
  -> 本地模型生成每个对象的 hover 轮廓
  -> 系统自动生成第二层、第三层细节页
  -> 每一页继续识别可点击对象和学习内容
  -> 点击对象播放首尾帧转场
  -> 用户可以像读一本动态英语图解书一样逐层学习
```

目标不是再做一个固定演示，而是把它工程化成一个可恢复、可缓存、可重试、可限流的 OpenFlipbook 生成器。

## 1. 当前状态

当前项目已经证明以下链路可行：

```text
固定 root 图
  -> root 热点
  -> root mask
  -> detail frame
  -> detail frame 内部热点
  -> detail mask
  -> Kling 首尾帧视频
  -> 前端点击进入 detail page
```

当前已存在的关键能力：

- `gpt-image-2` 能生成完整 16:9 教育插画。
- GPT Vision 能根据图片和 prompt 规划候选热点。
- 本地 CPU `sam_vit_b` 能根据 bbox 切出 hover mask。
- 可灵 OmniVideo 能用父图作为首帧、detail 图作为尾帧生成转场视频。
- `/layer-demo-showcase` 已验证 root 静态图、detail frame、detail masks、Kling transitions 能在前端串起来。

但当前 showcase 仍是固定资产方案：

- 场景固定。
- 第二层 detail frame 已提前生成。
- 第三层没有自动预生成。
- detail 子热点目前是脚本中为该固定场景配置的 tuned bbox。
- 没有通用 job queue。
- 没有真正的 session/job 状态机。

下一步要做的是把固定流程变成通用的生成 DAG。

## 2. 产品目标

用户体验目标：

1. 用户输入一个英语学习场景，例如：

   ```text
   机场安检英语场景
   ```

2. 系统生成一张完整 root 场景图。
3. 系统自动识别 root 图里的 4-6 个可点击对象。
4. 鼠标 hover 对象时显示贴边轮廓。
5. 点击对象时展示：
   - 英文名称
   - 中文名称
   - 英文例句
   - 中文解释
   - vocabulary
   - use case
   - 下一层学习方向
6. 用户点击“进入细节”后：
   - 看到 AI 视频转场。
   - 转场结束进入该对象的 detail page。
7. detail page 自己也有 3-5 个可点击对象。
8. 用户可以继续进入下一层。
9. 系统默认支持 2-3 层，不追求真正无限递归。

最终产品感知：

```text
这不是一张被框起来的图片。
这是一本 AI 自动生成、可点击、可逐层深入的英语图解书。
```

## 3. 技术判断

这件事可以实现，但必须拆成两个不同问题：

### 3.1 视觉生成问题

每一层都需要生成一张新的完整页面，而不是 crop 上一张图。

正确做法：

```text
parent node image
  + clicked hotspot metadata
  + marked parent reference image
  + style lock
  + learning content schema
  -> child detail frame
```

错误做法：

```text
parent image crop
  -> 放大
  -> 加标题
```

固定 showcase 之前的问题就在这里，现在已经修掉。

### 3.2 分层定位问题

每一页生成后都必须重新识别和重新分割。

正确做法：

```text
child image
  -> AI 识别 child page 的对象
  -> 生成 child page bbox
  -> SAM 对 child page 生成 mask
```

错误做法：

```text
复用 parent bbox
复用 parent mask
```

现在 showcase 已经证明：每页重新做 mask 是必要的。

### 3.3 工作流问题

多层生成不是一个同步 API 可以稳稳完成的。

原因：

- 图像生成慢。
- 可灵视频生成慢。
- SAM 分割本地 CPU 慢。
- 第三层节点数量会快速膨胀。
- 任意一步都可能失败。

所以必须做成 job workflow：

```text
session
  -> node jobs
  -> hotspot jobs
  -> transition jobs
  -> mask jobs
  -> status polling
  -> cache reuse
```

## 4. 总体架构

```mermaid
flowchart TD
  U["User prompt"] --> S1["Create session"]
  S1 --> G1["Generate root image"]
  G1 --> V1["Vision hotspot planning"]
  V1 --> M1["Grounding + SAM masks"]
  M1 --> N1["Save root node"]

  N1 --> P1["Prefetch selected root hotspots"]
  P1 --> D1["Generate child detail frame"]
  D1 --> V2["Vision hotspot planning for child"]
  V2 --> M2["SAM masks for child"]
  M2 --> T1["Generate Kling transition"]
  T1 --> N2["Save child node + transition"]

  N2 --> P2{"depth < maxDepth?"}
  P2 -- "yes" --> P3["Prefetch high-value child hotspots"]
  P3 --> D2["Generate next detail frame"]
  D2 --> V3["Plan next hotspots"]
  V3 --> M3["Generate next masks"]
  M3 --> T2["Generate next transition"]
  T2 --> N3["Save next node"]
  P2 -- "no" --> R["Ready for learning"]

  R --> UI["Interactive flipbook UI"]
```

## 5. 核心数据模型

### 5.1 Session

一次用户输入对应一个 session。

```ts
type OpenFlipbookSession = {
  id: string
  prompt: string
  rootNodeId: string
  currentNodeId: string
  maxDepth: number
  maxHotspotsPerNode: number
  status:
    | "creating"
    | "root_ready"
    | "prefetching"
    | "ready"
    | "partial_ready"
    | "failed"
  nodes: Record<string, OpenFlipbookNode>
  transitions: Record<string, OpenFlipbookTransition>
  jobs: Record<string, OpenFlipbookJob>
  createdAt: string
  updatedAt: string
}
```

设计原则：

- session 是总入口。
- node 是页面。
- hotspot 是页面上的学习对象。
- transition 是两个页面之间的连接。
- job 是后台任务。

### 5.2 Node

每一张图都是一个 node。

```ts
type OpenFlipbookNode = {
  id: string
  sessionId: string
  parentNodeId?: string
  sourceHotspotId?: string
  depth: number
  title: string
  prompt: string
  imagePrompt: string
  imageUrl: string
  imagePath?: string
  imageWidth: number
  imageHeight: number
  status:
    | "generating_image"
    | "planning_hotspots"
    | "segmenting"
    | "ready"
    | "partial_ready"
    | "failed"
  hotspots: OpenFlipbookHotspot[]
  childNodeIds: string[]
  diagnostics: OpenFlipbookDiagnostics
  createdAt: string
  updatedAt: string
}
```

node 不应该依赖 DOM 或组件状态。它必须是纯数据，能被保存、恢复、重新渲染。

### 5.3 Hotspot

hotspot 是可学习对象。

```ts
type OpenFlipbookHotspot = {
  id: string
  nodeId: string
  label: string
  zhLabel: string
  groundingPhrase: string
  bbox: {
    x: number
    y: number
    w: number
    h: number
  }
  mask?: {
    maskUrl: string
    cutoutUrl?: string
    width: number
    height: number
    source: "sam_vit_b" | "mobile_sam" | "sam2" | "remote_sam"
    areaRatio: number
    score?: number
  }
  learning: {
    title: string
    sentence: string
    zhSentence: string
    summary: string
    useCase: string
    vocabulary: Array<{
      word: string
      phonetic?: string
      zh: string
      example: string
    }>
    bullets: string[]
    nextPageTitle: string
    nextPagePrompt: string
  }
  drill: {
    state:
      | "idle"
      | "queued"
      | "generating"
      | "ready"
      | "failed"
    childNodeId?: string
    transitionId?: string
    jobId?: string
    error?: string
  }
  confidence: number
  source: "vision_bbox" | "grounded_sam_mask"
  status: "bbox_only" | "mask_generated" | "mask_failed" | "grounding_failed"
}
```

重要约束：

- 每个 hotspot 必须有学习内容，不只是坐标。
- `bbox` 属于当前 node 的坐标系。
- `mask` 必须来自当前 node 的图片。
- child node 不得复用 parent mask。

### 5.4 Transition

transition 是两个 node 之间的首尾帧视频。

```ts
type OpenFlipbookTransition = {
  id: string
  sessionId: string
  fromNodeId: string
  toNodeId: string
  sourceHotspotId: string
  provider: "kling" | "fallback_css"
  status:
    | "queued"
    | "submitting"
    | "processing"
    | "downloading"
    | "ready"
    | "failed"
  startImageUrl: string
  endImageUrl: string
  videoUrl?: string
  posterUrl?: string
  taskId?: string
  durationMs: number
  prompt: string
  error?: string
  createdAt: string
  updatedAt: string
}
```

### 5.5 Job

所有长任务都要成为 job。

```ts
type OpenFlipbookJob = {
  id: string
  sessionId: string
  type:
    | "create_root"
    | "generate_node_image"
    | "plan_hotspots"
    | "segment_node"
    | "generate_transition"
    | "prefetch_children"
  target: {
    nodeId?: string
    hotspotId?: string
    transitionId?: string
  }
  status:
    | "queued"
    | "running"
    | "ready"
    | "failed"
    | "cancelled"
  progress: {
    stage: string
    percent?: number
    message?: string
  }
  attempts: number
  error?: string
  createdAt: string
  updatedAt: string
}
```

## 6. 生成工作流

### 6.1 Root 创建流程

```mermaid
sequenceDiagram
  participant UI as Frontend
  participant API as API Route
  participant IMG as Image Model
  participant VIS as Vision Model
  participant SAM as Local SAM
  participant FS as Session Store

  UI->>API: POST /api/openflipbook/session/create
  API->>FS: create session
  API->>IMG: generate root image
  IMG-->>API: root image
  API->>VIS: plan hotspots + learning content
  VIS-->>API: hotspots JSON
  API->>SAM: segment hotspots
  SAM-->>API: masks
  API->>FS: save root node
  API-->>UI: session + root node
```

root 创建要尽量同步完成，因为用户需要马上看到第一张图。

推荐限制：

```ts
rootMaxHotspots = 6
rootImageSize = "1536x864"
rootTimeoutMs = 300_000
```

### 6.2 Root 热点规划

Vision 输出必须包含两类信息：

1. 坐标和识别信息。
2. 学习内容和下一层 prompt。

示例结构：

```json
{
  "hotspots": [
    {
      "label": "passport",
      "zhLabel": "护照",
      "groundingPhrase": "passport booklet",
      "bbox": { "x": 0.12, "y": 0.58, "w": 0.13, "h": 0.18 },
      "sentence": "Please show me your passport.",
      "zhSentence": "请出示你的护照。",
      "summary": "A passport is used to confirm identity during travel.",
      "useCase": "At airport check-in, staff may ask for your passport.",
      "vocabulary": [
        {
          "word": "passport",
          "zh": "护照",
          "example": "My passport is in my bag."
        }
      ],
      "nextPageTitle": "Passport Check",
      "nextPagePrompt": "Create a close-up English learning page about passport checking at the airport."
    }
  ]
}
```

### 6.3 Root 分割流程

```text
Vision bbox
  -> GroundingDINO refine, optional
  -> SAM image segmentation
  -> mask quality check
  -> accepted mask or bbox fallback
```

第一版可直接用：

```text
Vision bbox -> SAM
```

如果 bbox 不准，再加 GroundingDINO。

质量规则：

- mask 面积太小：fallback bbox。
- mask 面积太大：fallback bbox。
- mask 漂移严重：fallback bbox。
- component 太碎：fallback bbox。

### 6.4 第二层 detail node 生成

点击或预热某个 hotspot 时，生成 child node。

```mermaid
flowchart TD
  A["Parent node + clicked hotspot"] --> B["Create marked parent image"]
  B --> C["Build detail frame prompt"]
  C --> D["Generate child image"]
  D --> E["Vision plan child hotspots"]
  E --> F["SAM segment child hotspots"]
  F --> G["Save child node"]
  G --> H["Generate transition"]
```

关键原则：

- child image 必须是完整新页面。
- child image 不允许是 parent crop。
- child image 必须保留风格一致。
- child image 要有 3-5 个可继续点击的对象。

### 6.5 第三层生成

第三层流程和第二层完全一致，但必须控制数量。

不要这样：

```text
root 6 个热点
  -> 第二层每页 5 个热点
  -> 第三层预生成 30 个页面
```

这样太慢、太贵。

推荐策略：

```text
第二层：root 的前 3-6 个热点可以预生成
第三层：只预生成每个第二层 page 的前 1-2 个高价值热点
用户点击其它热点时再生成
```

## 7. 预生成策略

### 7.1 为什么需要预生成

如果完全点击后才生成：

- 用户点击后要等图片生成。
- 还要等分割。
- 还要等可灵视频。
- 感觉不够顺滑。

如果全部预生成：

- 成本高。
- 等待久。
- 第三层爆炸。

所以要混合：

```text
root 同步生成
第二层后台预热
第三层按需生成 + 少量预热
```

### 7.2 热点优先级

每个 hotspot 计算一个 `prefetchScore`：

```ts
prefetchScore =
  visualConfidence * 0.3 +
  learningValue * 0.3 +
  objectSpecificity * 0.2 +
  maskQuality * 0.2
```

高优先级对象：

- 具体物体。
- 视觉边界清楚。
- 英语学习价值高。
- 可以继续展开更多子对象。

低优先级对象：

- 抽象概念。
- 背景区域。
- 文字太小。
- mask 质量差。

### 7.3 推荐默认配置

```ts
const generationPolicy = {
  maxDepth: 3,
  rootMaxHotspots: 6,
  childMaxHotspots: 5,
  prefetchDepth2Count: 4,
  prefetchDepth3PerNode: 1,
  transitionMode: "prefetch_depth2_on_idle",
  klingDurationSeconds: 5,
}
```

### 7.4 快速 demo 配置

为了一天内推进：

```ts
const demoPolicy = {
  maxDepth: 2,
  rootMaxHotspots: 6,
  childMaxHotspots: 4,
  prefetchDepth2Count: 3,
  prefetchDepth3PerNode: 0,
  transitionMode: "generate_on_click",
}
```

先把通用工作流跑通，再扩大层数。

## 8. Job Queue 设计

### 8.1 为什么不能直接同步

一个完整 root -> second layer 预热可能包含：

- 1 次 root image。
- 1 次 root vision。
- 1 次 root SAM。
- 4 次 detail image。
- 4 次 detail vision。
- 4 次 detail SAM。
- 4 次 Kling video。

全部同步会导致 API 超时。

### 8.2 第一版队列

第一版不需要引入 Redis 或 BullMQ。

可以用本地文件状态 + 内存 worker：

```text
.layer-demo/sessions/{sessionId}/session.json
.layer-demo/jobs/{jobId}.json
```

worker 简化版：

```ts
const jobQueue: OpenFlipbookJob[] = []

enqueueJob(job)
processNextJob()
updateJobStatus()
persistSession()
```

缺点：

- dev server 重启会丢内存队列。

解决：

- job 状态写文件。
- 启动时扫描 `queued/running` job，恢复为 `queued`。

### 8.3 第二版队列

如果要稳定产品化：

- SQLite job table。
- 或 Redis + BullMQ。
- 或数据库表 `openflipbook_jobs`。

当前项目先不改数据库，建议第一版文件队列。

### 8.4 Job 类型

```text
create_root
generate_child_node
segment_node
generate_transition
prefetch_children
repair_failed_node
```

### 8.5 Job 依赖关系

```mermaid
flowchart TD
  A["create_root"] --> B["segment_root"]
  B --> C["prefetch_children"]
  C --> D1["generate_child_node:hotspot_1"]
  C --> D2["generate_child_node:hotspot_2"]
  C --> D3["generate_child_node:hotspot_3"]
  D1 --> E1["generate_transition:hotspot_1"]
  D2 --> E2["generate_transition:hotspot_2"]
  D3 --> E3["generate_transition:hotspot_3"]
```

每个 job 必须可独立重试。

## 9. API 设计

### 9.1 创建 session

```text
POST /api/openflipbook/session/create
```

输入：

```json
{
  "prompt": "机场安检英语场景",
  "options": {
    "maxDepth": 3,
    "rootMaxHotspots": 6,
    "prefetchDepth2Count": 3
  }
}
```

输出：

```json
{
  "ok": true,
  "data": {
    "sessionId": "ofb_...",
    "rootNode": {},
    "queuedJobs": []
  }
}
```

注意：

- root node 建议同步生成。
- depth2 prefetch 可以异步。

### 9.2 获取 session

```text
GET /api/openflipbook/session/{sessionId}
```

返回：

```json
{
  "ok": true,
  "data": {
    "session": {},
    "currentJobs": []
  }
}
```

### 9.3 进入细节

```text
POST /api/openflipbook/drill
```

输入：

```json
{
  "sessionId": "ofb_...",
  "parentNodeId": "node_...",
  "hotspotId": "hotspot_...",
  "options": {
    "generateTransition": true,
    "waitUntilReady": false
  }
}
```

输出有三种：

已 ready：

```json
{
  "ok": true,
  "data": {
    "state": "ready",
    "childNode": {},
    "transition": {}
  }
}
```

生成中：

```json
{
  "ok": true,
  "data": {
    "state": "queued",
    "jobId": "job_...",
    "estimatedSeconds": 120
  }
}
```

失败：

```json
{
  "ok": false,
  "error": {
    "code": "DRILL_GENERATION_FAILED",
    "message": "细节页生成失败，可以重试"
  }
}
```

### 9.4 查询 job

```text
GET /api/openflipbook/jobs/{jobId}
```

返回：

```json
{
  "ok": true,
  "data": {
    "job": {
      "status": "running",
      "progress": {
        "stage": "generating_transition",
        "message": "正在生成首尾帧转场"
      }
    }
  }
}
```

### 9.5 重新生成

```text
POST /api/openflipbook/node/regenerate
POST /api/openflipbook/hotspots/regenerate
POST /api/openflipbook/transition/regenerate
POST /api/openflipbook/masks/regenerate
```

第一版可以只做：

```text
POST /api/openflipbook/drill/regenerate
```

## 10. 后端模块落地

建议新增目录：

```text
src/server/openflipbook/
  config.ts
  ids.ts
  types.ts
  session-store.ts
  job-store.ts
  workflow.ts
  root-generator.ts
  node-generator.ts
  hotspot-planner.ts
  mask-generator.ts
  transition-generator.ts
  prefetch-scheduler.ts
  serializers.ts
```

如果不想新建 `openflipbook` 命名，也可以继续放在：

```text
src/server/services/layer-demo-*.ts
```

但长期看建议分离，因为这已经不只是 layer-demo，而是一个独立项目能力。

### 10.1 `workflow.ts`

核心入口：

```ts
export async function createOpenFlipbookSession(input): Promise<CreateSessionResult>
export async function drillOpenFlipbookHotspot(input): Promise<DrillResult>
export async function prefetchOpenFlipbookChildren(input): Promise<PrefetchResult>
```

### 10.2 `root-generator.ts`

职责：

- 构造 root image prompt。
- 调用 image model。
- 保存图片。
- 返回 root image metadata。

### 10.3 `hotspot-planner.ts`

职责：

- 调用 GPT Vision。
- 输出 hotspots JSON。
- 校验 schema。
- 修正 bbox。
- 过滤低质量热点。
- 生成学习内容。

### 10.4 `mask-generator.ts`

职责：

- 接收 node image + hotspots。
- 调用 SAM。
- 输出 mask/cutout。
- 做质量检查。
- 写回 hotspots。

### 10.5 `node-generator.ts`

职责：

- 根据 parent node + hotspot 生成 child node。
- 生成 marked parent reference。
- 调用 child image prompt。
- 对 child image 做 hotspot planning 和 masks。

### 10.6 `transition-generator.ts`

职责：

- 调用 Kling。
- 下载 MP4。
- 写 transition summary。
- 失败时写 fallback metadata。

### 10.7 `prefetch-scheduler.ts`

职责：

- 根据策略选热点。
- 加入 job queue。
- 限制并发和成本。

## 11. Prompt 设计

### 11.1 Root 图 prompt

目标：

- 完整场景。
- 对象边界清楚。
- 适合英语学习。
- 不要 UI 截图。
- 不要过多文字。

模板：

```text
Create a 16:9 warm educational illustration for an interactive English learning flipbook.

Scene: {userPrompt}

Requirements:
- Show a coherent real-life scene.
- Include 4 to 6 clearly separated objects that learners can click.
- Objects should have clean silhouettes and visible boundaries.
- Use warm paper texture, clean ink outlines, soft muted colors.
- Keep the style suitable for an English vocabulary learning card.
- Avoid dense text, UI panels, marketing layout, watermarks, or photorealism.
- Leave enough space around major objects for future hover masks.
```

### 11.2 Root hotspot planning prompt

模型输出：

- 4-6 objects。
- bbox。
- label。
- zhLabel。
- sentence。
- detail。
- nextPagePrompt。

约束：

```text
Only choose concrete visible objects or clearly bounded regions.
Do not choose abstract concepts.
Do not choose tiny background details.
Every object must be useful for English learning.
Every object must be suitable for a next detail page.
```

### 11.3 Child detail frame prompt

模板：

```text
You are continuing an interactive English-learning flipbook.

Parent scene:
{parentNode.title}

Clicked object:
- English label: {hotspot.label}
- Chinese label: {hotspot.zhLabel}
- Sentence: {hotspot.learning.sentence}
- Use case: {hotspot.learning.useCase}

Generate the next page as a complete new 16:9 illustrated detail page.
Do not crop the parent image.
Redraw a coherent page focused on the clicked object.

The clicked object should become the main visual anchor, occupying 35%-55% of the canvas.

Include:
- A readable title: {hotspot.learning.nextPageTitle}
- One short English sentence
- 2 to 4 readable callout labels
- 3 to 5 visually separable sub-objects for future clicking

Style:
- Same warm educational illustration style
- Clean ink outlines
- Soft muted colors
- Clear object boundaries

Avoid:
- root crop
- old masks
- red circles
- cursor marks
- app UI
- dense paragraphs
- unrelated objects
- tiny unreadable text
```

### 11.4 Child hotspot planning prompt

重点：

```text
This is a generated detail page.
Find 3 to 5 clickable details that are visible in this page.
Prefer concrete visible parts, labels, tools, objects, or bounded regions.
Each hotspot must have vocabulary and a nextPagePrompt.
```

## 12. 前端交互

### 12.1 页面结构

```text
OpenFlipbookWorkbench
  -> PromptBar
  -> GenerationProgress
  -> FlipbookBreadcrumb
  -> FlipbookStage
       -> NodeCanvas
       -> TransitionOverlay
  -> LearningPanel
  -> DiagnosticsPanel
```

### 12.2 Root 状态

root ready 后：

- 中间显示 root 图。
- hover 显示 mask。
- click 选中 hotspot。
- 右侧显示学习信息。
- “进入细节”按钮根据状态变化：
  - `生成细节`
  - `生成中`
  - `播放进入`
  - `重试`

### 12.3 Detail 状态

detail node ready 后：

- breadcrumb 显示路径。
- 当前图换成 child image。
- 热点换成 child hotspots。
- mask 全部来自 child image。
- 右侧默认显示“等待选择热点”。

### 12.4 转场状态

点击进入：

```text
if transition ready:
  play transition video
else if child ready but transition failed:
  play CSS fallback
else:
  show progress
```

转场结束：

```text
currentNodeId = childNodeId
selectedHotspotId = null
hoveredHotspotId = null
activeTransitionId = null
```

### 12.5 进度文案

不能只显示“生成中”。

要显示具体阶段：

```text
正在生成细节页
正在识别细节页中的可点击对象
正在生成物体轮廓
正在生成首尾帧转场
正在保存学习节点
```

## 13. 缓存和复用

### 13.1 为什么必须缓存

同一个 hotspot 重复点击不应该重新花钱。

缓存 key：

```ts
nodeCacheKey = hash(parentNode.imageHash + hotspot.id + hotspot.learning.nextPagePrompt)
transitionCacheKey = hash(parentNode.imageHash + childNode.imageHash + hotspot.id)
maskCacheKey = hash(node.imageHash + hotspot.id + hotspot.bbox)
```

### 13.2 缓存命中行为

```text
child node ready
  -> 直接进入

child node ready + transition ready
  -> 播放 transition

child node ready + transition failed
  -> CSS fallback

child node failed
  -> 允许 retry
```

### 13.3 文件路径

推荐：

```text
.layer-demo/sessions/{sessionId}/session.json
.layer-demo/sessions/{sessionId}/nodes/{nodeId}.json
.layer-demo/sessions/{sessionId}/transitions/{transitionId}.json
.layer-demo/sessions/{sessionId}/jobs/{jobId}.json

public/uploads/openflipbook/{yyyy}/{mm}/{sessionId}/nodes/{nodeId}.png
public/uploads/openflipbook/{yyyy}/{mm}/{sessionId}/masks/{nodeId}/{hotspotId}-mask.png
public/uploads/openflipbook/{yyyy}/{mm}/{sessionId}/transitions/{transitionId}.mp4
```

## 14. 可灵接入

### 14.1 环境变量

```env
KLING_ACCESS_KEY=
KLING_SECRET_KEY=
KLING_BASE_URL=https://api-beijing.klingai.com
KLING_OMNI_VIDEO_MODEL=kling-video-o1
KLING_VIDEO_DURATION=5
KLING_VIDEO_MODE=pro
KLING_VIDEO_TIMEOUT_MS=900000
```

### 14.2 安全要求

- 只在服务端读取 AK/SK。
- 不进入前端 props。
- 不写入 diagnostics。
- 不写入 markdown。
- 不写入 JSON summary。
- 错误日志不能包含 Authorization。

### 14.3 Transition prompt

模板：

```text
Animate a clean interactive English-learning flipbook transition.
Use image_1 as the exact first frame: the parent learning page.
Use image_2 as the exact final frame: the generated detail page focused on {hotspot.label}.
Move smoothly from the full scene into the selected subject.
Resolve exactly into the provided detail page.
Keep the warm educational illustration style consistent.
Do not add extra text overlays.
Do not change the final frame text.
Do not move toward another object.
```

## 15. 分割和轮廓策略

### 15.1 第一版

```text
Vision bbox -> SAM image segmentation
```

本地 CPU 可用，当前已经验证。

### 15.2 第二版

```text
Vision bbox -> GroundingDINO refine -> SAM
```

用于提升定位精度。

### 15.3 第三版

```text
Vision object proposal -> GroundingDINO / Florence2 -> SAM2 / SAM-HQ
```

用于更高质量开源演示。

### 15.4 不建议第一版做的事

- 不要先做视频追踪。
- 不要先做 PSD。
- 不要先做 OCR。
- 不要先做第三层全部预生成。

这些都会拖慢主链路。

## 16. 失败处理

### 16.1 图片生成失败

行为：

- job 标记 failed。
- hotspot drill state 标记 failed。
- UI 显示“细节页生成失败，可以重试”。
- parent node 保持可用。

### 16.2 热点规划失败

行为：

- child image 仍保存。
- child hotspots = []。
- child node status = partial_ready。
- UI 显示“细节页已生成，但没有识别到可点击对象”。

### 16.3 mask 失败

行为：

- 使用 bbox fallback。
- 不阻断页面进入。
- diagnostics 显示 mask fallback。

### 16.4 可灵失败

行为：

- transition provider = fallback_css。
- child node 仍可进入。
- UI 诚实显示“视频转场失败，使用本地过渡”。

### 16.5 队列中断

行为：

- app 启动时扫描 running jobs。
- 超过超时时间的 running job 改为 queued 或 failed。
- 用户可以点击 retry。

## 17. 快速推进顺序

这里不是分阶段降低目标，而是按依赖顺序快速推进。

### 17.1 第一步：抽象数据结构

要做：

- 从现有 `LayerDemoNode / LayerDemoHotspot / LayerDemoTransition` 抽象出通用类型。
- 增加 `OpenFlipbookSession`。
- 增加 job 类型。
- 增加 `generationPolicy`。

产出：

```text
types/openflipbook.ts
src/server/openflipbook/types.ts
```

### 17.2 第二步：文件 session store

要做：

- 创建 session。
- 保存 node。
- 保存 transition。
- 保存 job。
- 支持读取和更新。

产出：

```text
src/server/openflipbook/session-store.ts
src/server/openflipbook/job-store.ts
```

### 17.3 第三步：Root session API

要做：

- 新增 `POST /api/openflipbook/session/create`。
- 复用当前 layer-demo 生成逻辑。
- 把返回的 page 包装成 root node。

产出：

```text
app/api/openflipbook/session/create/route.ts
```

### 17.4 第四步：热点 learning schema

要做：

- 修改 Vision prompt。
- 每个 hotspot 强制输出 learning 内容。
- 前端 detail panel 改成读取 learning。

产出：

```text
src/server/openflipbook/hotspot-planner.ts
components/openflipbook/openflipbook-learning-panel.tsx
```

### 17.5 第五步：Drill API

要做：

- parent node + hotspot -> child image。
- child image -> child hotspots。
- child hotspots -> SAM masks。
- 保存 child node。

产出：

```text
app/api/openflipbook/drill/route.ts
src/server/openflipbook/node-generator.ts
```

### 17.6 第六步：前端 node tree

要做：

- currentNode 切换。
- breadcrumb。
- selected/hovered hotspot。
- drill button。
- ready cache 直接进入。

产出：

```text
app/openflipbook/page.tsx
components/openflipbook/openflipbook-workbench.tsx
components/openflipbook/openflipbook-stage.tsx
components/openflipbook/openflipbook-breadcrumb.tsx
```

### 17.7 第七步：Kling transition

要做：

- 封装 Kling auth/client。
- child ready 后生成 transition。
- 保存 transition mp4。
- 前端播放 transition。

产出：

```text
src/server/openflipbook/transition-generator.ts
src/server/integrations/video/kling-client.ts
components/openflipbook/openflipbook-transition-overlay.tsx
```

### 17.8 第八步：预热调度

要做：

- root ready 后后台预热前 3 个热点。
- 用户点击未 ready 的热点时排队生成。
- UI 显示 job status。

产出：

```text
src/server/openflipbook/prefetch-scheduler.ts
app/api/openflipbook/jobs/[jobId]/route.ts
```

### 17.9 第九步：第三层控制

要做：

- 支持 `maxDepth = 3`。
- depth 2 默认只预热 1 个高价值 child。
- 其它点击再生成。

产出：

```text
generationPolicy.maxDepth
generationPolicy.prefetchDepth3PerNode
```

## 18. 一天内可跑通版本

如果目标是快速做出一个能录屏的通用 demo，建议范围这样定：

```text
输入 prompt
  -> 生成 root
  -> root 有 4-6 个热点和 masks
  -> 点击某个热点
  -> 生成 child detail page
  -> child 有 3-5 个热点和 masks
  -> 如果可灵 ready 播放 transition
  -> 进入 child
  -> child 可 hover/click
```

暂时不做：

- 第三层全自动预热。
- 视频动态轮廓追踪。
- 云端队列。
- 数据库。
- PSD。
- OCR。

但代码结构必须提前支持：

- `maxDepth`。
- `jobs`。
- `transitions`。
- `childNodeIds`。
- `drill.state`。

这样后面加第三层不会重写。

## 19. 验收标准

### 19.1 Root

- 用户输入任意场景 prompt。
- root 图生成成功。
- root 至少 4 个热点。
- root 至少 3 个热点有 mask。
- hover 显示轮廓。
- click 显示学习信息。

### 19.2 Learning detail

- 每个热点都有英文名称。
- 每个热点都有中文名称。
- 每个热点都有例句。
- 每个热点都有 vocabulary。
- 每个热点都有 nextPagePrompt。

### 19.3 Drill

- 点击“进入细节”能生成 child page。
- child page 不是 parent crop。
- child page 和 parent 风格一致。
- child page 有自己的热点。
- child page 有自己的 mask。
- child page 不复用 parent mask。

### 19.4 Transition

- 如果 Kling 成功，播放真实 MP4。
- MP4 首帧是 parent。
- MP4 尾帧是 child。
- 播放结束进入 child。
- 如果 Kling 失败，fallback 进入 child。
- UI 不把 fallback 说成 Kling。

### 19.5 Cache

- 重复点击同一个已生成热点不重新生成图片。
- 已有 transition 不重新请求可灵。
- refresh 页面后 session 可恢复。

### 19.6 Failure

- 图片失败不清空 parent。
- mask 失败不阻断进入。
- transition 失败不阻断进入。
- job 失败可重试。

## 20. 风险和控制

### 20.1 成本风险

风险：

- 多层生成会消耗大量 image/video API。

控制：

- 默认 maxDepth = 2。
- 第二层只预热 3 个。
- 第三层点击生成。
- transition 可配置为 on_click。

### 20.2 等待时间风险

风险：

- 可灵视频可能很慢。

控制：

- child image 先 ready。
- transition 后台生成。
- 视频未 ready 时 CSS fallback。

### 20.3 坐标不准风险

风险：

- Vision bbox 可能不准。

控制：

- 先 Vision bbox。
- 低质量时 GroundingDINO refine。
- mask 质量检查。
- bbox fallback。

### 20.4 页面质量风险

风险：

- child detail page 不像学习页。

控制：

- 强 prompt schema。
- marked parent reference。
- style lock。
- detail page quality check。
- 不合格可重试。

### 20.5 爆炸递归风险

风险：

- 第三层之后节点数量爆炸。

控制：

- maxDepth。
- maxHotspotsPerNode。
- prefetch budget。
- 用户点击再生成。

## 21. 推荐目录结构

```text
app/openflipbook/page.tsx
app/api/openflipbook/session/create/route.ts
app/api/openflipbook/session/[sessionId]/route.ts
app/api/openflipbook/drill/route.ts
app/api/openflipbook/jobs/[jobId]/route.ts

components/openflipbook/openflipbook-workbench.tsx
components/openflipbook/openflipbook-stage.tsx
components/openflipbook/openflipbook-canvas.tsx
components/openflipbook/openflipbook-learning-panel.tsx
components/openflipbook/openflipbook-breadcrumb.tsx
components/openflipbook/openflipbook-transition-overlay.tsx

src/server/openflipbook/config.ts
src/server/openflipbook/types.ts
src/server/openflipbook/session-store.ts
src/server/openflipbook/job-store.ts
src/server/openflipbook/workflow.ts
src/server/openflipbook/root-generator.ts
src/server/openflipbook/node-generator.ts
src/server/openflipbook/hotspot-planner.ts
src/server/openflipbook/mask-generator.ts
src/server/openflipbook/transition-generator.ts
src/server/openflipbook/prefetch-scheduler.ts
src/server/openflipbook/prompts.ts
src/server/openflipbook/serializers.ts
```

短期可以复用当前：

```text
components/layer-demo/*
src/server/services/layer-demo-*.ts
types/layer-demo.ts
```

但如果准备开源起号，建议最终改名为 `openflipbook`，项目表达更清楚。

## 22. 最终结论

这个工作流可以做，而且当前 demo 已经验证了最关键的两个技术点：

```text
1. 每页单独生成 detail frame
2. 每页单独重新分割 mask
```

下一步真正要补的是工程调度：

```text
Session
  + Node Tree
  + Hotspot Learning Schema
  + Job Queue
  + Child Node Generator
  + Transition Generator
  + Cache
  + Retry
```

推荐快速推进路线：

```text
先做 root -> child 的通用工作流
再做第二层预热
再做第三层按需生成
最后做视频动态轮廓追踪
```

这样既能在一天内做出可录屏的通用版本，又不会把系统写死成固定 demo。
