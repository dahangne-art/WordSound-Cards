# Dynamic Drilldown OpenFlipbook 一步到位技术方案

本文档把当前 `/layer-demo` 升级为完整 openflipbook 交互系统，而不是只做一个静态分割 demo。

目标形态：

```text
用户输入一个学习场景
  -> 生成一张完整插画
  -> AI 自动识别可点击物体
  -> GroundingDINO + SAM2 切出物体轮廓
  -> 鼠标 hover 显示当前物体轮廓
  -> 点击物体立即展示该物体详细信息
  -> 用户选择进入细节
  -> AI 生成下一层细节页
  -> 父图作为首帧，子图作为尾帧，生成 1-2 秒过渡视频
  -> 本地 CPU 对过渡视频做轻量抽帧追踪，获得每一帧轮廓
  -> 过渡视频播放时也能显示动态轮廓和命中对象
  -> 转场结束进入子页面
  -> 子页面继续可 hover、可 click、可继续深入
```

这份文档是一步到位规格：最终交互、数据结构、API、前端状态、视频追踪、失败回退、验收标准一次性设计清楚。实现时可以按依赖顺序推进，但交付目标不是分阶段缩水版。

真实 API Key 不写入本文档、不写入代码、不写入 diagnostics。当前对话里暴露过的可灵 AK/SK 应在正式开发前更换，开发时只放 `.env.local`。

## 1. 当前基础

当前项目已有能力：

```text
/layer-demo
  -> 输入 prompt
  -> 生成完整 16:9 插画
  -> GPT Vision 规划 hotspots
  -> GroundingDINO batch 定位
  -> SAM2 本地 CPU 分割
  -> mask PNG / cutout PNG 保存
  -> 前端 hover 显示轮廓
  -> click 右侧展示学习反馈
```

已经存在的核心文件：

```text
app/layer-demo/page.tsx
app/api/layer-demo/generate/route.ts
app/api/layer-demo/autolabel/route.ts
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-feedback-panel.tsx
src/server/services/layer-demo-service.ts
src/server/autolabel/*
types/layer-demo.ts
```

本方案在这些能力上继续扩展，而不是重开项目。

## 2. 一步到位最终体验

### 2.1 根页面体验

用户打开 `/layer-demo`：

1. 输入 `机场值机英语场景`。
2. 点击生成。
3. 页面生成完整机场值机插画。
4. AI 自动找到可点击对象，例如：
   - passport
   - boarding pass
   - luggage tag
   - check-in counter
   - kiosk screen
5. 鼠标移动到对象上：
   - 有 mask 时显示贴边轮廓。
   - mask 失败时显示 bbox fallback。
6. 点击对象：
   - 右侧立刻展示详细信息。
   - 同时显示“进入细节”动作。
   - 详情信息包括英文句子、中文解释、对象用途、下一层将展开什么。

### 2.2 点击对象后的细节展示

点击 `passport` 后，右侧详情面板不只是显示一句话，而是展示一个明确的学习卡：

```text
Object: passport / 护照
Sentence: Please show me your passport at check-in.
中文：值机时请出示你的护照。
Use case: airport check-in identity document
Clickable details to explore:
  - passport cover
  - photo page
  - passport number
  - visa stamp
  - handover gesture
Next page: a close-up passport learning page
```

右侧有两个操作：

```text
播放发音
进入细节
```

为了避免误触发昂贵 API，默认交互建议：

- 单击对象：选中并展示详细信息。
- 点击“进入细节”：生成下一层。
- 双击对象：快捷进入下一层。

移动端：

- 单击对象：展示底部详情抽屉。
- 抽屉里点击“进入细节”。

### 2.3 进入下一层

用户点击“进入细节”：

```text
选中 parent node + hotspot
  -> 生成 child node 图片
  -> child node 图片继续做 hotspots + mask
  -> parent image 作为 start frame
  -> child image 作为 end frame
  -> 可灵生成 transition video
  -> 本地 CPU 对 transition video 抽帧
  -> SAM2 video tracking 输出 tracks
  -> 前端播放 transition video + 动态轮廓 overlay
  -> 播放结束后 current node 切换为 child node
```

转场期间用户仍可看到轮廓跟随运动。若追踪太慢或失败，转场仍播放，但 overlay 降级为父热点 bbox 或不显示动态轮廓。

### 2.4 子页面体验

进入 `passport` 细节页后，页面不再是父图局部放大，而是一张新的完整教育插画：

```text
Passport Detail Page
  -> passport cover
  -> photo page
  -> visa stamp
  -> passport number field
  -> traveler handover gesture
```

这些子对象也会自动变成 hotspots：

- hover 显示轮廓。
- click 展示详细信息。
- 可以继续进入下一层。

### 2.5 历史和返回

用户可以：

- 返回上一层。
- 回到起点。
- 在 breadcrumb 中跳转任意父节点。
- 再次点击已经生成过的对象时直接复用缓存。

breadcrumb：

```text
机场值机英语场景 / passport / photo page
```

## 3. 信息架构

### 3.1 Flipbook Session

一次用户生成和探索过程是一棵节点树。

```ts
type LayerDemoFlipbookSession = {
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
  createdAt: string
  updatedAt: string
}
```

### 3.2 Node

一个 node 是一个可交互视觉页面。

```ts
type LayerDemoNode = {
  id: string
  parentId?: string
  depth: number
  title: string
  sourceHotspotId?: string
  userPrompt: string
  imagePrompt: string
  imageUrl: string
  imageWidth: number
  imageHeight: number
  hotspots: LayerDemoHotspot[]
  diagnostics: LayerDemoDiagnostics
  childNodeIds: string[]
  createdAt: string
}
```

根节点由当前 `/api/layer-demo/generate` 生成。

子节点由 `/api/layer-demo/drill` 生成。

### 3.3 Hotspot

当前 `LayerDemoHotspot` 需要扩展为可 drill 的对象：

```ts
type LayerDemoHotspot = {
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
  source: "gpt_vision_bbox" | "grounded_sam_mask"
  status: "bbox_only" | "mask_generated" | "mask_failed" | "grounding_failed"

  detail?: LayerDemoHotspotDetail
  drill?: LayerDemoHotspotDrillState
}
```

新增：

```ts
type LayerDemoHotspotDetail = {
  title: string
  summary: string
  useCase: string
  vocabulary: Array<{
    word: string
    phonetic?: string
    zh: string
    example: string
  }>
  detailBullets: string[]
  nextPageTitle: string
}

type LayerDemoHotspotDrillState = {
  childNodeId?: string
  transitionId?: string
  state: "idle" | "generating_child" | "generating_transition" | "tracking_transition" | "ready" | "failed"
  error?: string
}
```

### 3.4 Transition

transition 是父节点到子节点的首尾帧视频。

```ts
type LayerDemoTransition = {
  id: string
  provider: "kling" | "seedance" | "fallback_css"
  status:
    | "queued"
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
```

### 3.5 Video Tracks

transition video 要支持动态 hover/click，需要 track 数据。

```ts
type LayerDemoVideoTrackSet = {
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

type LayerDemoVideoObjectTrack = {
  hotspotId: string
  label: string
  frames: LayerDemoVideoTrackFrame[]
}

type LayerDemoVideoTrackFrame = {
  frameIndex: number
  t: number
  visible: boolean
  bbox: LayerDemoBox
  contour?: Array<{ x: number; y: number }>
  maskUrl?: string
  score?: number
}
```

## 4. 完整链路

### 4.1 生成根节点

```text
POST /api/layer-demo/session/create
  -> generate root image
  -> analyze hotspots
  -> enrich hotspot details
  -> run AutoLabel
  -> create session
  -> return session + root node
```

为了兼容当前页面，短期也可以继续使用：

```text
POST /api/layer-demo/generate
```

前端把返回的 `LayerDemoPage` 包装成 root node。

### 4.2 选中热点

不需要后端请求。

```text
mouse hover
  -> canvas 查当前 node hotspots
  -> mask hit-test or bbox hit-test
  -> 设置 hoveredHotspotId
  -> 显示轮廓

click
  -> 设置 selectedHotspotId
  -> feedback panel 展示 detail
```

如果热点没有 detail，前端可用现有字段合成基础 detail。

### 4.3 生成子节点

```text
POST /api/layer-demo/drill
  input: sessionId, parentNodeId, hotspotId
  -> load parent node
  -> validate depth
  -> build child prompt
  -> generate child image
  -> analyze child hotspots
  -> enrich child hotspot details
  -> run AutoLabel on child image
  -> persist child node
  -> return child node immediately if transition async
```

一步到位交互中，`/drill` 应同时启动 transition 任务。

输出：

```json
{
  "childNode": {},
  "transition": {
    "id": "transition_xxx",
    "status": "processing"
  }
}
```

### 4.4 生成转场视频

```text
submit transition
  -> parent.imageUrl as start frame
  -> child.imageUrl as end frame
  -> transition prompt
  -> Kling image-to-video task
  -> poll task
  -> download mp4
  -> save mp4
  -> update transition.videoUrl
```

### 4.5 追踪转场视频

视频 ready 后启动本地 CPU 追踪：

```text
transition video
  -> ffmpeg/extraction 抽 6fps 或 8fps
  -> 取 parent hotspot mask/bbox 作为第一帧 prompt
  -> 取 child node 主要对应对象 mask/bbox 作为尾帧校验
  -> SAM2 video predictor 传播 mask
  -> 输出 contour/bbox per frame
  -> 保存 tracks.json
```

本地 CPU 兜底：

```text
如果 SAM2 video 太慢或失败
  -> 使用 mask interpolation
  -> 再失败使用 bbox interpolation
```

### 4.6 播放转场并可交互

```text
transition ready + tracks ready
  -> 前端显示 video overlay
  -> video timeupdate / requestAnimationFrame
  -> 根据 currentTime 找最近 frame
  -> canvas 绘制 frame.contour
  -> mouse move hit-test contour
  -> click 当前动态对象仍展示 detail
  -> video ended
  -> currentNodeId = childNode.id
```

如果 tracks 未 ready：

```text
播放 video
  -> 使用 selected hotspot bbox interpolation
  -> ended 后进入 child node
```

## 5. 子页面生成 prompt

### 5.1 子页面图像 prompt

模板：

```text
Create the next page of an interactive AI English learning flipbook.

Parent scene:
{parentNode.userPrompt}

The user clicked this object:
- English label: {hotspot.label}
- Chinese label: {hotspot.zhLabel}
- Sentence: {hotspot.sentence}
- Chinese explanation: {hotspot.zh}
- Next focus: {hotspot.nextPrompt}

Generate a 16:9 detailed continuation page focused on this object.
The page should feel like entering deeper into the object from the previous illustration.
Keep the same warm educational illustration style.
Show 3-5 visually separated details that can become clickable hotspots.
Make object boundaries clear for segmentation.
Avoid crowded composition.
Avoid text-heavy UI panels.
Avoid unrelated new objects.
Do not create a marketing layout.
Make the page itself the learning experience.
```

### 5.2 子页面热点 prompt

要求 GPT Vision 输出：

- 3-5 个热点。
- 每个热点要有 `nextPrompt`。
- 每个热点要有可展示的 detail 信息。
- bbox 必须归一化。
- 避免抽象概念热点，优先具体可分割物体或明确区域。

### 5.3 热点 detail prompt

可以在现有 Vision prompt 中扩展：

```json
{
  "id": "passport-number",
  "label": "passport number",
  "zhLabel": "护照号码",
  "groundingPhrase": "passport number field",
  "sentence": "Could you confirm your passport number?",
  "zh": "你能确认一下你的护照号码吗？",
  "detail": {
    "title": "Passport number",
    "summary": "A unique number used to identify a passport.",
    "useCase": "Often checked during airport check-in and immigration.",
    "vocabulary": [
      {
        "word": "passport number",
        "zh": "护照号码",
        "example": "Please enter your passport number."
      }
    ],
    "detailBullets": [
      "Usually appears on the photo page.",
      "Used by airlines to verify passenger identity.",
      "Should match the booking information."
    ],
    "nextPageTitle": "Passport number close-up"
  },
  "nextPrompt": "Create a close-up page explaining passport number, photo page, and identity verification."
}
```

## 6. 转场视频 prompt

### 6.1 通用模板

```text
A smooth interactive educational flipbook transition.
The camera gently moves from the full illustrated learning scene toward the selected object: {hotspot.label}.
The motion resolves into the next detailed close-up learning page.
Use a soft zoom-in and morph-like visual continuity.
Keep the warm illustrated style consistent.
No hard cuts.
No text overlays.
No unrelated objects.
Keep the selected object visually central during the transition.
Stable composition, clean educational feeling.
```

### 6.2 护照

```text
The camera smoothly zooms into the passport from the airport check-in scene.
The passport remains the visual anchor as the scene transforms into a close-up passport learning page.
Soft motion, warm educational illustration, no hard cut, no text overlay.
```

### 6.3 登机牌

```text
The camera follows the boarding pass from the airport check-in scene.
The boarding pass expands into a detailed learning page showing flight number, gate, seat, and boarding information.
Smooth flipbook transition, no hard cut, consistent illustration style.
```

### 6.4 行李标签

```text
The camera gently moves toward the luggage tag.
The tag becomes the visual anchor and transitions into a detailed baggage tag learning page with barcode, destination, and checked luggage details.
Smooth educational flipbook motion, no hard cut.
```

## 7. 视频追踪方案

### 7.1 为什么需要追踪

一步到位要求转场视频中也有交互感。视频生成模型只输出 MP4，不输出每帧对象坐标。

所以必须补一层：

```text
MP4 -> frames -> object tracking -> tracks.json -> canvas overlay
```

### 7.2 输入

追踪 worker 输入：

```json
{
  "transitionId": "transition_xxx",
  "videoPath": ".next/layer-demo/transitions/xxx.mp4",
  "fps": 6,
  "objects": [
    {
      "hotspotId": "passport",
      "label": "passport",
      "startMaskPath": ".../passport-mask.png",
      "startBox": { "x": 0.04, "y": 0.65, "w": 0.11, "h": 0.29 },
      "endBox": { "x": 0.20, "y": 0.15, "w": 0.60, "h": 0.65 }
    }
  ],
  "outputDir": ".next/layer-demo/tracks/transition_xxx"
}
```

### 7.3 SAM2 video tracking

本地 CPU 跑法：

- 抽帧到较低分辨率，例如宽 768。
- fps 取 6 或 8。
- 只追踪当前点击对象，最多再加一个辅助对象。
- 使用第一帧 bbox/mask 初始化。
- 结果 resize 回视频归一化坐标。

这样本地 CPU 虽慢，但可控。

### 7.4 fallback 1：mask interpolation

如果 SAM2 video predictor 不可用：

```text
start mask contour
end object bbox 或 child 主对象 bbox
  -> 对 bbox 做线性插值
  -> 对 contour 做 scale/translate 插值
```

这不是精确分割，但能让用户看到轮廓随镜头运动。

### 7.5 fallback 2：bbox interpolation

最差情况：

```text
start bbox -> end bbox
```

前端显示动态矩形框，保证交互不断。

### 7.6 输出

```text
public/uploads/layer-demo-tracks/{year}/{month}/{transitionId}/tracks.json
```

或内部 `.next` 保存后通过 API 返回。

建议第一版直接返回 JSON，不单独暴露大量 mask frame PNG，减少文件数量。

## 8. 可灵接入

### 8.1 环境变量

```env
KLING_ACCESS_KEY=
KLING_SECRET_KEY=
KLING_BASE_URL=
KLING_IMAGE_TO_VIDEO_MODEL=
KLING_VIDEO_MODE=pro
KLING_VIDEO_DURATION=2
KLING_VIDEO_TIMEOUT_MS=600000
KLING_POLL_INTERVAL_MS=5000
```

### 8.2 鉴权

封装：

```ts
createKlingJwt()
createKlingHeaders()
```

约束：

- JWT 只在服务端生成。
- token 不进入客户端。
- 错误日志不打印 token。
- diagnostics 不包含 key。

### 8.3 Client

新增：

```text
src/server/integrations/video/kling-auth.ts
src/server/integrations/video/kling-client.ts
```

函数：

```ts
submitKlingImageToVideo(input)
getKlingVideoTask(taskId)
waitForKlingVideo(taskId, options)
downloadKlingVideo(videoUrl, outputPath)
```

### 8.4 请求结构

抽象输入：

```ts
type KlingImageToVideoInput = {
  startImageUrl: string
  endImageUrl: string
  prompt: string
  duration: number
  mode: "std" | "pro"
}
```

具体字段以实际可灵接口为准，但业务层只依赖抽象输入。

## 9. API 设计

### 9.1 创建 session

```text
POST /api/layer-demo/session/create
```

输入：

```json
{
  "prompt": "机场值机英语场景"
}
```

输出：

```json
{
  "session": {},
  "rootNode": {}
}
```

兼容：当前 `/api/layer-demo/generate` 可以保留。

### 9.2 选择热点详情

不需要 API。前端直接从 node.hotspots 读取。

如果需要更丰富 detail，可新增：

```text
POST /api/layer-demo/hotspot/detail
```

但一步到位建议在热点规划时直接生成 detail，避免点击后再等一次 LLM。

### 9.3 Drill

```text
POST /api/layer-demo/drill
```

输入：

```json
{
  "sessionId": "session_xxx",
  "parentNodeId": "node_root",
  "hotspotId": "passport",
  "options": {
    "generateTransition": true,
    "trackTransition": true
  }
}
```

输出：

```json
{
  "childNode": {},
  "transition": {},
  "trackSet": {}
}
```

如果任务未完成：

```json
{
  "childNode": {},
  "transition": {
    "status": "processing"
  }
}
```

### 9.4 状态查询

```text
GET /api/layer-demo/task/status?sessionId=...&transitionId=...
```

返回：

```json
{
  "transition": {},
  "trackSet": {},
  "ready": true
}
```

### 9.5 重新生成

```text
POST /api/layer-demo/drill/regenerate
POST /api/layer-demo/transition/regenerate
POST /api/layer-demo/track/regenerate
```

一步到位后台要支持这些接口，前端可以先只暴露“重试”。

## 10. 后端模块

新增：

```text
src/server/services/layer-demo-session-service.ts
src/server/services/layer-demo-drilldown-service.ts
src/server/services/layer-demo-transition-service.ts
src/server/services/layer-demo-video-track-service.ts
src/server/integrations/video/kling-auth.ts
src/server/integrations/video/kling-client.ts
src/server/integrations/ai/layer-demo-drilldown-prompts.ts
scripts/autolabel/sam2_video_track.py
scripts/autolabel/video_frame_extract.py
```

复用：

```text
src/server/services/layer-demo-service.ts
src/server/autolabel/*
src/server/integrations/storage/image-asset.ts
```

### 10.1 `generateDrilldownNode`

```ts
async function generateDrilldownNode(input: {
  sessionId: string
  parentNodeId: string
  hotspotId: string
}): Promise<LayerDemoNode>
```

职责：

- 读取 parent node。
- 找到 hotspot。
- 校验 depth。
- 生成 child image。
- 规划 child hotspots。
- 生成 child hotspot detail。
- 跑 AutoLabel。
- 保存 child node。

### 10.2 `generateTransition`

```ts
async function generateTransition(input: {
  fromNode: LayerDemoNode
  toNode: LayerDemoNode
  hotspot: LayerDemoHotspot
}): Promise<LayerDemoTransition>
```

职责：

- 构造 transition prompt。
- 调可灵。
- 轮询状态。
- 下载 mp4。
- 保存 transition metadata。

### 10.3 `trackTransition`

```ts
async function trackTransition(input: {
  transition: LayerDemoTransition
  fromNode: LayerDemoNode
  toNode: LayerDemoNode
  hotspot: LayerDemoHotspot
}): Promise<LayerDemoVideoTrackSet>
```

职责：

- 抽帧。
- 找 start object prompt。
- 找 end object estimate。
- 跑 SAM2 video。
- 失败时 fallback interpolation。
- 输出 tracks。

## 11. 存储设计

不先上数据库，先用文件系统持久化，便于 demo。

```text
.layer-demo/sessions/{sessionId}/session.json
.layer-demo/sessions/{sessionId}/nodes/{nodeId}.json
.layer-demo/sessions/{sessionId}/transitions/{transitionId}.json
.layer-demo/sessions/{sessionId}/tracks/{transitionId}.json

public/uploads/layer-demo/{year}/{month}/{nodeId}.png
public/uploads/layer-demo-masks/{year}/{month}/{nodeId}/{hotspotId}.png
public/uploads/layer-demo-cutouts/{year}/{month}/{nodeId}/{hotspotId}.png
public/uploads/layer-demo-transitions/{year}/{month}/{transitionId}.mp4
```

文件名只用系统生成 id，不使用用户 prompt。

## 12. 前端组件

### 12.1 顶层

```text
LayerDemoWorkbench
  -> FlipbookHeaderControls
  -> FlipbookBreadcrumb
  -> FlipbookStage
       -> LayerDemoCanvas
       -> TransitionVideoCanvas
  -> LayerDemoFeedbackPanel
  -> DiagnosticsPanel
```

### 12.2 Stage 状态

```ts
type FlipbookStageState =
  | "idle"
  | "generating_root"
  | "node_ready"
  | "generating_child"
  | "generating_transition"
  | "tracking_transition"
  | "transition_ready"
  | "playing_transition"
  | "error"
```

### 12.3 Canvas 交互

静态 node：

- `mousemove` 根据 mask/bbox 命中 hotspot。
- `click` selected hotspot。
- `doubleClick` drill hotspot。
- `keyboard Enter` selected hotspot。

动态 transition：

- `<video>` 播放。
- `<canvas>` 绘制 contour。
- `mousemove` 根据当前 track frame hit-test。
- `click` 当前动态对象，右侧展示同一个 hotspot detail。
- `ended` 切换到 child node。

### 12.4 右侧详情面板

展示：

- 对象名。
- 中文名。
- 英文句子。
- 中文解释。
- 详细 summary。
- vocabulary。
- detail bullets。
- mask 状态。
- grounding/segmentation provider。
- “播放发音”。
- “进入细节”。
- “重试分割”。

### 12.5 Breadcrumb

```text
Root / Passport / Photo Page
```

操作：

- 点击任意 breadcrumb node 回跳。
- 回跳不重新生成。
- 如果当前正在转场，先停止 video。

### 12.6 任务进度

显示明确阶段：

```text
正在生成细节页
正在识别细节热点
正在生成转场动画
正在追踪动画轮廓
正在进入细节页
```

不要只显示一个无限 loading。

## 13. 动态 hit-test

### 13.1 静态图片

优先级：

```text
mask alpha hit-test
  -> contour point-in-polygon
  -> bbox fallback
```

当前前端暂时通过 bbox button 命中。一步到位需要增强为 canvas hit-test。

### 13.2 视频转场

每一帧：

```text
currentTime
  -> nearest frameIndex
  -> object tracks
  -> visible objects
  -> contour hit-test
  -> bbox fallback
```

### 13.3 冲突处理

多个对象重叠：

```text
优先 selected object
  -> mask area 更小者
  -> confidence 更高者
  -> depth 更高者
```

## 14. 性能策略

本地 CPU 一步到位，但要控制成本。

### 14.1 限制

- 每个 node 最多 5 个 hotspots。
- 每次 transition 默认只追踪被点击对象。
- 视频 tracking 抽帧 6fps。
- 转场视频尽量 2 秒。
- track 超过配置时间就 fallback interpolation。
- GroundingDINO 使用 batch。
- SAM2 image segmentation 使用 batch。

### 14.2 前端不阻塞

所有长任务：

- 后端异步状态。
- 前端轮询。
- 用户可以取消。
- 失败可重试。

### 14.3 体验兜底

如果转场视频 ready 但 tracking 还未 ready：

- 先播放视频。
- overlay 用 bbox interpolation。
- tracking 完成后缓存，下次播放使用 contour。

## 15. 失败回退

### 15.1 子节点生成失败

- 停留父节点。
- hotspot drill state = failed。
- 右侧显示重试。

### 15.2 子节点热点规划失败

- 仍展示 child image。
- child hotspots 为空。
- 提示“细节页已生成，但未识别到可点击对象”。

### 15.3 子节点分割失败

- 使用 bbox fallback。
- 不阻断进入。

### 15.4 可灵失败

- 使用 CSS zoom/fade fallback。
- 仍进入 child node。
- diagnostics 记录 `transition_failed`。

### 15.5 追踪失败

- 使用 mask interpolation。
- 再失败使用 bbox interpolation。
- 不阻断视频播放。

### 15.6 API 超时

- transition status = failed 或 fallback。
- 前端不永久 loading。

## 16. 安全

必须满足：

- 可灵 AK/SK 只在 `.env.local`。
- `.env.local` 不提交。
- 不把 key 写入文档。
- 不把 key 写入 diagnostics。
- 不把 key 打到 console。
- 不把 Authorization header 打日志。
- 不允许用户传任意本地路径。
- public URL 必须来自项目生成或允许的外部存储。
- 文件名只用系统 id。
- 子任务 payload 不包含密钥。

## 17. 实现推进顺序

虽然最终是一步到位规格，但实现必须按依赖顺序推进，避免互相阻塞。

### 17.1 文档和 checklist

新增：

```text
DYNAMIC_DRILLDOWN_FLIPBOOK_CHECKLIST.md
```

必须覆盖：

- node tree。
- detail panel。
- drill API。
- 可灵 transition。
- video tracking。
- dynamic hit-test。
- fallback。
- 验收。

### 17.2 类型和 session

先加完整类型：

- `LayerDemoNode`
- `LayerDemoFlipbookSession`
- `LayerDemoTransition`
- `LayerDemoVideoTrackSet`
- `LayerDemoHotspotDetail`

### 17.3 后端 node 持久化

实现文件存储：

- session json。
- node json。
- transition json。
- track json。

### 17.4 热点 detail 扩展

扩展 Vision prompt，让每个 hotspot 都有 detail。

### 17.5 Drill API

实现 `/api/layer-demo/drill`：

- parent + hotspot -> child node。
- child node 自动分割。

### 17.6 前端节点树

实现：

- current node。
- selected hotspot。
- detail panel。
- enter detail。
- breadcrumb。
- return。
- cache。

### 17.7 可灵 transition

实现：

- JWT。
- submit。
- poll。
- download。
- save。
- status。

### 17.8 Transition player

实现：

- video overlay。
- fallback CSS transition。
- ended 切 node。

### 17.9 Video tracking

实现：

- 抽帧。
- SAM2 video tracking。
- fallback interpolation。
- tracks.json。

### 17.10 Dynamic overlay

实现：

- video canvas contour。
- current time -> frame。
- dynamic hover。
- dynamic click。

### 17.11 QA 和体验

验证：

- root。
- passport drill。
- transition。
- dynamic overlay。
- child page。
- back。
- retry。
- failure fallback。

## 18. 一步到位验收标准

### 18.1 根页面

- `/layer-demo` 可访问。
- 输入 `机场值机英语场景` 能生成 root node。
- root node 至少 3 个 hotspots。
- 至少 2 个 hotspots 有 mask 轮廓。
- hover 显示物体轮廓。
- click 显示详细信息。

### 18.2 详情信息

- 点击 `passport` 后右侧显示详细信息。
- 详细信息包含 summary、use case、vocabulary、example、next page title。
- 有“进入细节”操作。
- 播放发音仍可用。

### 18.3 Drill

- 点击“进入细节”能生成 child node。
- child node 图片和 parent 不同，是围绕该对象的细节页。
- child node 至少 3 个 hotspots。
- child node hotspots 可 hover/click。
- child node 可继续进入下一层，直到 maxDepth。

### 18.4 转场视频

- parent image 作为首帧。
- child image 作为尾帧。
- 可灵生成 mp4。
- mp4 保存并可浏览器播放。
- 转场 prompt 不生成无关场景。
- 转场结束自动进入 child node。
- 可灵失败时 CSS fallback 生效。

### 18.5 转场动态交互

- 转场视频播放时 canvas overlay 可见。
- 当前被点击对象在视频中有动态 bbox 或 contour。
- 鼠标移动到动态对象区域时能高亮。
- 点击动态对象时右侧仍显示该对象 detail。
- SAM2 tracking 失败时 bbox interpolation fallback 生效。

### 18.6 返回和历史

- 可返回上一层。
- 可回到 root。
- breadcrumb 可点击。
- 已生成 child node 不重复生成。
- 已生成 transition 不重复请求可灵。

### 18.7 失败处理

- child 生成失败不清空 parent。
- transition 失败不阻断 child。
- tracking 失败不阻断 transition。
- mask 低质量时 fallback bbox。
- 前端不会永久 loading。

### 18.8 安全

- API key 不进入客户端。
- API key 不进入文档。
- API key 不进入 diagnostics。
- `.env.local` 不提交。
- 日志不打印 Authorization。

### 18.9 代码验证

- `npm run lint` 通过。
- 新增 API 返回结构符合项目 `ok/fail` 约定。
- 不修改数据库 schema。
- 不破坏现有 `/layer-demo/generate`。

## 19. 最终判断

一步到位的 openflipbook 不是一个功能，而是一套闭环：

```text
Node Tree
  + Hotspot Detail
  + AutoLabel Mask
  + Drilldown Generation
  + Start/End Frame Transition
  + Video Tracking
  + Dynamic Hit-test
  + History/Cache
  + Fallback
```

当前项目已经具备最难的静态 AutoLabel 基础。下一步应把它升级成节点树和转场系统。

最终产品效果：

```text
一张 AI 生成学习图
  -> 每个对象都能被识别、轮廓高亮、展示知识
  -> 点击对象后以 AI 视频方式进入下一层
  -> 过渡过程中对象仍有动态感知
  -> 新页面继续可点击、可深入
```

这就是可以用于起号和开源传播的 openflipbook demo。
