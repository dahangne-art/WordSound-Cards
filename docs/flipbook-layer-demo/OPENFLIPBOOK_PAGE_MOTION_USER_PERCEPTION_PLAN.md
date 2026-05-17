# OpenFlipbook 页面内动效与顶尖用户感知推进方案

这份文档专门解决一个问题：

```text
OpenFlipbook 不只是页面与页面之间有转场。
每一页本身也要“活起来”，并且这种动起来必须提升孩子的学习兴趣、理解效率和点击欲望。
```

本文不是单纯的视觉想法，而是可以接入当前 `/layer-demo`、OpenFlipbook 节点树、首尾帧视频、对象标注、音频播放、转场追踪的一套执行方案。

## 0. 用户体验优先的强约束

这条路线的第一原则是：

```text
不要因为实现麻烦、本机性能、临时成本或早期工程压力，牺牲孩子看到的最终感知。
```

OpenFlipbook 要做的是能让用户满意、愿意停留、愿意继续点下去的作品。页面内动效不是可有可无的装饰，而是学习体验的一部分。因此默认目标必须是：

- 每一页生成后都进行对象识别、学习热点确认、mask/bbox 初始化。
- 每一页 loop video 都为所有有学习价值的 hotspot 生成可用 track 数据。
- 单词标签、hover 高亮、点击区域、发音反馈都跟随被识别对象，而不是漂在固定坐标上。
- 首帧和尾帧负责把内容做精，视频负责让页面活起来，trackSet 负责让交互贴住物体。
- Wan 是当前推进 provider，Seedance 是后续替换 provider；业务逻辑只认统一 image-to-video 接口和质量结果。
- 性能优化只能发生在体验目标之后，不能反过来决定产品形态。

允许有 fallback，但 fallback 的定位必须清楚：

```text
fallback 是生成失败时的保护网，不是默认体验，不是产品方向。
```

如果识别、追踪、视频或质量检查失败，系统优先做：

```text
重新生成 motion plan
  -> 重试尾帧
  -> 重试 loop video
  -> 重跑 object tracking
  -> 降低动效强度但保留对象跟随
  -> 只在无法交付可靠体验时临时静态保护
```

也就是说，我们可以为了稳定把动效调小，但不能把“标签不跟物体、对象不识别、热点不追踪”设计成默认方案。

## 1. 目标判断

当前系统已经有：

- 输入主题生成一张完整英语学习插画。
- GPT Vision 识别可点击对象。
- Grounding/SAM 生成对象 mask。
- 页面之间用首帧/尾帧生成转场视频。
- 转场视频可以做动态 overlay 追踪。
- 前端可以显示标签、详解、发音和进入细节页。

下一步要做的不是简单加一个背景视频，而是把每页变成：

```text
一个稳定、可点击、可学习、轻微动态、有情绪反馈的英语学习场景。
```

孩子看到的感知应该是：

```text
这张图不是死图。
里面的物品像真的在教室里、机场里、餐厅里轻轻动。
我点哪个物品，单词就跟哪个物品有关。
单词标签好像贴在物品上。
点击后有声音、有高亮、有细节、有进入下一层的连续感。
```

这就是顶尖用户感知的核心。

## 2. 产品原则

### 2.1 不是所有东西都要动

错误方向：

```text
整张图都在晃
镜头一直推拉
背景大幅变化
标签跟不上物体
孩子不知道该点哪里
```

正确方向：

```text
大场景稳定
重点对象轻微动
标签稳定贴近对象
点击对象有明确反馈
转场从对象出发
新页面和点击对象有因果关系
```

页面内循环动效必须服务学习，而不是炫技。

### 2.2 动效分三层

每个页面的动效分为三层：

```text
场景氛围 motion
  -> 光影、窗外云、轻微环境变化

对象吸引 motion
  -> globe 轻转、clock 秒针动、book 高光、apple 轻微反光

学习反馈 motion
  -> 标签贴附、hover 高亮、点击吸附、发音反馈、进入细节转场
```

三层必须协调：

- 氛围 motion 低存在感。
- 对象 motion 引导注意力。
- 学习反馈 motion 给孩子即时奖励。

### 2.3 页面可点击性优先于视频表现

如果视频动效破坏了热点位置，宁愿少动。

优先级：

```text
可点击准确性 > 标签跟随准确性 > 页面美感 > 动效强度
```

因为 OpenFlipbook 的核心不是视频展示，而是可交互学习。

### 2.4 让孩子感到“我操作了，世界回应了”

顶尖感知来自连续反馈：

```text
我看到物体微动
  -> 我把鼠标移过去
  -> 物体轮廓亮起
  -> 标签轻轻靠近
  -> 我点击
  -> 发音播放
  -> 物体出现聚焦反馈
  -> 词卡展开
  -> 我进入细节
  -> 镜头从这个物体进入下一页
```

每一步都要让用户知道系统理解了他的操作。

## 3. 推荐最终体验

以“一个教室的介绍”为例。

### 3.1 页面生成后

静态首帧：

```text
教室中有 blackboard、globe、clock、desk、chair、books、apple、window。
```

循环动效：

```text
globe 慢慢转动几度
clock 秒针轻跳
window 外的云轻飘
blackboard 上粉笔光泽轻微闪动
books 有轻微纸张质感变化
apple 有柔和高光
整体光线有极轻微呼吸感
```

禁止：

```text
桌子移动
椅子漂移
黑板位置改变
苹果滚走
新增文字
新增人物
镜头大幅 zoom
标签被视频遮挡
```

### 3.2 标签默认状态

默认标签不是满屏堆砌，而是：

```text
重要物品旁有小标签
标签贴近物体
标签不遮挡主体
标签轻微跟随对象运动
标签和物体之间有极短连接线或小锚点
```

标签内容：

```text
globe
地球仪
```

不要默认显示大段句子。大段内容放在点击后的词卡里。

### 3.3 hover 状态

鼠标移到 `globe`：

```text
globe 轮廓亮起
globe 标签轻微放大
连接线加强
其它标签弱化
播放按钮出现
```

hover 不应该弹出太大的卡片遮住画面。大卡片只在“详解模式”或点击后展示。

### 3.4 click 状态

点击 `globe`：

```text
globe 做一次小的聚焦反馈
标签吸附到词卡标题区域
播放 globe 发音
右侧/底部词卡展开
词卡显示例句和中文解释
进入细节按钮出现
```

词卡内容：

```text
globe / 地球仪
This is a globe.
这是一个地球仪。
Useful words:
- globe 地球仪
- map 地图
- world 世界
```

### 3.5 进入细节

点击“进入细节页”：

```text
globe 保持高亮
转场从 globe 出发
画面从教室进入 globe close-up page
下一页围绕 globe、map、continent、ocean、stand 展开
```

用户感知：

```text
我不是跳到了另一张随机图。
我点了地球仪，所以我进入了地球仪的学习页。
```

## 4. 系统分层架构

最终应该形成以下流水线：

```text
User Prompt
  -> Content Planner
  -> Root Image Generator
  -> Hotspot Detector
  -> Mask Segmenter
  -> Motion Director
  -> Loop Tail Frame Generator
  -> Page Loop Video Generator
  -> Loop Object Tracker
  -> Learning Label Layout
  -> Frontend Playback
  -> Interaction Feedback
  -> Drilldown Transition
```

每一层职责明确，不能全塞进一个 prompt 或一个组件。

## 5. 大模型协作方式

### 5.1 Content Planner

职责：

```text
理解用户输入
判断场景类型
决定哪些物体适合学习
决定每个物体的英文词、中文解释、例句和下一层方向
```

输入：

```json
{
  "userPrompt": "一个教室的介绍",
  "audience": "children learning English",
  "maxHotspots": 6
}
```

输出：

```json
{
  "sceneType": "classroom",
  "learningGoal": "learn common classroom objects",
  "mustInclude": [
    { "en": "blackboard", "zh": "黑板", "priority": 1 },
    { "en": "globe", "zh": "地球仪", "priority": 1 },
    { "en": "clock", "zh": "时钟", "priority": 1 },
    { "en": "desk", "zh": "课桌", "priority": 2 },
    { "en": "books", "zh": "书", "priority": 2 },
    { "en": "apple", "zh": "苹果", "priority": 2 }
  ],
  "avoid": ["too many tiny objects", "text-heavy posters", "crowded decoration"]
}
```

为什么需要这一步：

- 避免图像模型自由发挥，漏掉重要学习对象。
- 避免后续 Vision 找到一堆不适合学习的背景。
- 为 motion plan 提供“哪些对象值得动”的依据。

### 5.2 Image Generator

职责：

```text
生成完整首帧学习插画
保证对象清晰、边界明确、空间足够、风格稳定
```

输入：

```text
Content Planner 输出
用户原始 prompt
风格规范
交互规范
```

输出：

```text
root image
```

约束：

- 16:9。
- 主要物体之间不要严重遮挡。
- 不要生成 UI 面板。
- 不要生成大量小字。
- 物体要足够大，后续可点击。

### 5.3 Hotspot Detector

职责：

```text
根据生成图识别真实可见物体
输出 bbox、英文名、中文名、例句、学习详情
```

输入：

```text
生成图
Content Planner 的 mustInclude
```

输出：

```json
{
  "hotspots": [
    {
      "id": "globe-xxxx",
      "label": "globe",
      "zhLabel": "地球仪",
      "bbox": { "x": 0.11, "y": 0.45, "w": 0.18, "h": 0.28 },
      "sentence": "This is a globe.",
      "zh": "这是一个地球仪。",
      "learningOverlay": {},
      "detail": {},
      "nextPrompt": "Create a close-up learning page about a classroom globe."
    }
  ]
}
```

### 5.4 Mask Segmenter

职责：

```text
用 bbox / grounding phrase 生成对象 mask
为 hover、高亮、点击、tracking 初始化提供基础
```

当前可复用：

```text
src/server/autolabel/*
```

质量要求：

- mask 不应覆盖无关大区域。
- mask 不应碎成太多块。
- bbox fallback 必须可用。

### 5.5 Motion Director

这是新增的关键模型层。

职责：

```text
决定这一页哪些元素动、怎么动、动多少、是否需要 tracking、标签如何跟随。
```

输入：

```json
{
  "node": {},
  "hotspots": [],
  "sceneType": "classroom",
  "audience": "children",
  "goal": "increase learning engagement without breaking click accuracy"
}
```

输出：

```json
{
  "motionStyle": "subtle_loop",
  "cameraPolicy": "locked",
  "loopDurationSec": 5,
  "globalMotion": [
    {
      "target": "window",
      "motion": "clouds drift slightly outside the window",
      "intensity": 0.2
    }
  ],
  "objectMotions": [
    {
      "hotspotId": "globe-xxxx",
      "label": "globe",
      "motion": "rotate a few degrees slowly",
      "intensity": 0.35,
      "trackingRequired": true,
      "bboxDriftLimit": 0.04
    },
    {
      "hotspotId": "clock-xxxx",
      "label": "clock",
      "motion": "second hand ticks gently",
      "intensity": 0.25,
      "trackingRequired": true,
      "bboxDriftLimit": 0.01
    }
  ],
  "labelPolicy": {
    "mode": "always_follow_track",
    "maxLabelDrift": 0.06,
    "avoidOcclusion": true
  },
  "negativeRules": [
    "no camera zoom",
    "no object relocation",
    "no new text overlays",
    "no new objects",
    "no face changes",
    "no strong deformation"
  ]
}
```

为什么它重要：

- 没有 Motion Director，视频 prompt 会不可控。
- Motion Director 是“学习体验”到“视频生成”的翻译层。
- 后续 Wan、Seedance、Kling 都可以复用同一份 motion plan。

### 5.6 Loop Tail Frame Generator

职责：

```text
生成尾帧，不生成视频。
尾帧和首帧构图一致，只做微小变化。
```

输入：

```text
首帧 image
Motion Plan
style lock
hotspot spatial lock
```

输出：

```text
loopTailImageUrl
```

尾帧生成规则：

```text
必须同构图
必须同风格
必须同对象数量
必须保持主要 bbox 接近
只允许微小姿态、光影、指针、云、纹理变化
```

### 5.7 Page Loop Video Generator

职责：

```text
首帧 + 尾帧 -> loop video
```

当前先用：

```text
Wan / DashScope image-to-video
```

后续切：

```text
Seedance image-to-video
```

业务层不能绑定某个 provider，统一接口：

```ts
type ImageToVideoInput = {
  startImageUrl: string
  endImageUrl: string
  prompt: string
  outputPath: string
  preferredProvider?: "wan" | "seedance" | "kling"
}
```

输出：

```ts
{
  provider: "wan",
  taskId: "...",
  videoUrl: "/uploads/..."
}
```

### 5.8 Loop Object Tracker

职责：

```text
对页面内 loop video 做对象追踪
让标签可以追着物品走
```

输入：

```text
loop video
node hotspots
hotspot masks
motion plan
```

输出：

```json
{
  "videoId": "node-loop",
  "objects": [
    {
      "hotspotId": "globe-xxxx",
      "frames": [
        {
          "t": 0,
          "bbox": { "x": 0.11, "y": 0.45, "w": 0.18, "h": 0.28 },
          "visible": true
        },
        {
          "t": 0.5,
          "bbox": { "x": 0.115, "y": 0.45, "w": 0.18, "h": 0.28 },
          "visible": true
        }
      ]
    }
  ]
}
```

默认必须为所有有学习价值的 hotspot 生成 track 数据。

`trackingRequired` 不表示“是否追踪”，而表示“必须真实视觉追踪，不能只用低精度估算”的优先级。推荐解释：

```text
trackingRequired = true
  -> 使用 SAM2 / video tracking / vision tracking 等真实追踪能力

trackingRequired = false
  -> 仍然输出 track 数据，但可以先由 bbox interpolation、mask anchor、contour center smoothing 生成
```

前端不应该知道某个对象“没追踪”。前端只消费 `loopTrackSet`，并用质量分数决定是否显示跟随标签。

### 5.9 Quality Judge

职责：

```text
自动判断生成的视频和尾帧是否破坏用户感知。
```

输入：

```text
首帧
尾帧
loop video 抽帧
hotspot bbox
motion plan
```

输出：

```json
{
  "accepted": true,
  "score": 0.86,
  "issues": [],
  "fallback": "none"
}
```

拒绝条件：

- 主要物体位置漂移过大。
- 新增明显文字或水印。
- 对象变形严重。
- 标签无法跟随。
- 循环跳变明显。
- 画面让孩子分心。
- 物体和单词对应关系破坏。

如果不合格：

```text
重试尾帧
  -> 重试视频
  -> 重跑 loop tracking
  -> 降低 motion intensity，但保留对象识别和标签跟随
  -> 最后临时静态保护，并标记为需要重新生成
```

## 6. 数据结构设计

### 6.1 Node 增强字段

当前 `LayerDemoNode` 已有：

```ts
loopVideoUrl?: string
loopTailImageUrl?: string
```

需要进一步扩展：

```ts
type LayerDemoNode = {
  // existing fields...
  loopVideoUrl?: string
  loopTailImageUrl?: string
  motionPlan?: LayerDemoNodeMotionPlan
  loopTrackSet?: LayerDemoLoopTrackSet
  loopQuality?: LayerDemoLoopQualityReport
}
```

### 6.2 Motion Plan

```ts
type LayerDemoNodeMotionPlan = {
  id: string
  provider?: string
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
```

### 6.3 Loop Track Set

可以复用 transition track 思路，但独立命名更清晰：

```ts
type LayerDemoLoopTrackSet = {
  nodeId: string
  videoUrl: string
  fps: number
  frameCount: number
  width: number
  height: number
  objects: Array<{
    hotspotId: string
    label: string
    frames: Array<{
      frameIndex: number
      t: number
      visible: boolean
      bbox: LayerDemoBox
      contour?: Array<{ x: number; y: number }>
      score?: number
    }>
  }>
  diagnostics: {
    provider: "sam2_video" | "mask_interpolation" | "bbox_interpolation" | "mask_anchor"
    durationMs: number
    warnings: string[]
  }
}
```

### 6.4 Loop Quality Report

```ts
type LayerDemoLoopQualityReport = {
  accepted: boolean
  score: number
  checkedAt: string
  provider: "vision_judge" | "heuristic" | "manual"
  issues: Array<{
    code:
      | "object_drift"
      | "new_text"
      | "watermark"
      | "deformation"
      | "loop_jump"
      | "label_mismatch"
      | "too_busy"
    severity: "low" | "medium" | "high"
    message: string
  }>
  fallback: "none" | "retry_tail" | "retry_video" | "static_image"
}
```

### 6.5 Job 类型扩展

当前已支持：

```ts
type LayerDemoJobType =
  | "root_image"
  | "detail_image"
  | "loop_video"
  | "transition_video"
  | "track_video"
```

后续建议扩展为：

```ts
type LayerDemoJobType =
  | "root_image"
  | "detail_image"
  | "motion_plan"
  | "loop_tail_image"
  | "loop_video"
  | "loop_track"
  | "loop_quality"
  | "transition_video"
  | "track_video"
```

快速推进时可以先把 `motion_plan + loop_tail + loop_video` 放在 `loop_video` job 内串行执行，但产物字段必须拆开保存，避免后续追踪和质量重试无法定位问题。

正式体验链路建议拆开，方便重试、追踪、质量检查和 provider AB test。

## 7. 后端接入方案

### 7.1 当前最小链路

已经具备的接入点：

```text
runLayerDemoRootJob
  -> generateLayerDemoPage
  -> writeNodeToSession
  -> queue loop_video job

runLayerDemoDrillJob
  -> generateDrilldownNode
  -> write child node
  -> queue loop_video job
  -> queue transition_video job
```

### 7.2 目标链路

完整链路：

```text
Node ready
  -> create motion_plan job
  -> create loop_tail_image job
  -> create loop_video job
  -> create loop_track job
  -> create loop_quality job
  -> node.loopVideoUrl ready
  -> frontend auto refresh
  -> video loop plays
  -> labels follow tracks
```

### 7.3 新增服务文件

建议新增：

```text
src/server/services/layer-demo-motion-plan-service.ts
src/server/services/layer-demo-loop-track-service.ts
src/server/services/layer-demo-loop-quality-service.ts
```

已有：

```text
src/server/services/layer-demo-loop-video-service.ts
src/server/integrations/video/image-to-video.ts
src/server/integrations/video/wan-client.ts
```

### 7.4 Motion Plan Service

接口：

```ts
export async function createLayerDemoNodeMotionPlan(input: {
  sessionId: string
  node: LayerDemoNode
}): Promise<LayerDemoNodeMotionPlan>
```

流程：

```text
读取 node.hotspots
  -> 选择主学习对象
  -> 生成每个对象的 motion intent
  -> 限制 bboxDrift
  -> 输出结构化 JSON
  -> 写回 node.motionPlan
```

快速推进可以先不用外部 LLM，使用规则生成：

```ts
const presetMotions = {
  globe: "rotate a few degrees slowly",
  clock: "second hand ticks gently",
  book: "page edge shimmer softly",
  books: "page edge shimmer softly",
  apple: "soft highlight glints",
  window: "clouds drift slightly outside",
  blackboard: "chalk texture softly shimmers",
}
```

这样推进快，质量可控。

第二版再加 LLM Motion Director。

### 7.5 Loop Tail Image Service

接口：

```ts
export async function generateLayerDemoLoopTailImage(input: {
  sessionId: string
  node: LayerDemoNode
  motionPlan: LayerDemoNodeMotionPlan
}): Promise<{
  imageUrl: string
}>
```

Prompt 核心：

```text
Create the end frame for a seamless loop.
Use the original page as the exact composition reference.
Keep all main objects in the same positions.
Only apply these micro motions:
{motionPlan.objectMotions}
Do not add text, UI, watermarks, new objects, or camera movement.
Preserve hotspot clickability.
```

### 7.6 Loop Video Service

接口：

```ts
export async function generateLayerDemoNodeLoopVideo(input: {
  sessionId: string
  node: LayerDemoNode
  motionPlan?: LayerDemoNodeMotionPlan
}): Promise<{
  node: LayerDemoNode
  provider: "wan" | "seedance" | "kling" | "fallback_css"
  loopVideoUrl: string
  tailImageUrl: string
}>
```

Provider 顺序：

```text
LAYER_DEMO_VIDEO_PROVIDER=wan
  -> Wan
  -> Kling fallback
  -> local interpolation fallback

LAYER_DEMO_VIDEO_PROVIDER=seedance
  -> Seedance
  -> Wan fallback
  -> local fallback
```

当前先用 Wan，后续 Seedance 只补 adapter。

### 7.7 Loop Track Service

接口：

```ts
export async function trackLayerDemoNodeLoop(input: {
  sessionId: string
  node: LayerDemoNode
  motionPlan: LayerDemoNodeMotionPlan
}): Promise<LayerDemoLoopTrackSet>
```

流程：

```text
loop video ready
  -> 抽帧
  -> 找所有有学习价值的 hotspots
  -> 用每个 hotspot 的 mask/bbox 初始化
  -> trackingRequired 对象走 SAM2 / video tracking
  -> 其它对象走 mask anchor / contour center / bbox interpolation
  -> 输出每个 hotspot 的 loopTrackSet
  -> 保存 loopTrackSet
```

当前迭代也要把“所有标签可跟随”的接口跑通：

```text
高优先级对象
  -> SAM2 video tracking 或可替换的真实视频追踪

中低运动对象
  -> bbox interpolation + smoothing + drift limit

暂时无法可靠追踪的对象
  -> 使用 mask anchor track，并在 quality report 标记 precision=low
```

这不是为了省事，而是为了保证前端统一消费 track 数据。真正的 SAM2/video tracking 要尽快替换掉低精度 track，尤其是孩子会点击、会发音、会进入细节页的对象。

### 7.8 Quality Service

接口：

```ts
export async function judgeLayerDemoLoopQuality(input: {
  node: LayerDemoNode
  motionPlan: LayerDemoNodeMotionPlan
  loopVideoUrl: string
  loopTrackSet?: LayerDemoLoopTrackSet
}): Promise<LayerDemoLoopQualityReport>
```

快速推进先上启发式质量检查：

```text
检查 loopVideoUrl 是否存在
检查文件大小
检查能否抽帧
检查首尾帧尺寸
检查 track bbox 是否超出 drift limit
```

第二版 Vision Judge：

```text
抽 4 帧
让视觉模型判断：
  - 是否新增文字/水印
  - 对象是否变形
  - 是否仍适合儿童学习
  - 物体是否还和标签对应
```

## 8. 前端接入方案

### 8.1 当前播放逻辑

当前 `LayerDemoCanvas` 已有：

```tsx
const loopVideoUrl =
  motionEnabled && page && "loopVideoUrl" in page
    ? (page.loopVideoUrl as string | undefined)
    : undefined

const showLoopVideo = Boolean(loopVideoUrl && !loopVideoFailed)
```

并且会播放：

```tsx
<video
  src={loopVideoUrl}
  poster={page.imageUrl}
  muted
  playsInline
  autoPlay
  loop
/>
```

这说明第一阶段不需要大改 UI。

### 8.2 下一步要加的前端能力

新增：

```text
LoopVideoTrackingOverlay
LoopAwareHotspotLabels
MotionStatusBadge
MotionQualityFallback
```

推荐组件结构：

```tsx
<LayerDemoCanvas>
  <BaseImageOrLoopVideo />
  <HotspotHitAreas />
  <LoopVideoTrackingOverlay />
  <HotspotInlineLabels />
  <HoverLearningCard />
  <HotspotWordList />
  <TransitionOverlay />
</LayerDemoCanvas>
```

### 8.3 标签跟随逻辑

标签位置来源优先级：

```text
loopTrackSet current frame bbox
  -> motionPlan object static anchor
  -> hotspot.mask.bbox
  -> hotspot.bbox
```

伪代码：

```ts
function getHotspotVisualBox(input) {
  if (input.loopTrackSet && input.videoElement) {
    const frame = findNearestLoopFrame({
      trackSet: input.loopTrackSet,
      hotspotId: input.hotspot.id,
      currentTime: input.videoElement.currentTime,
      duration: input.videoElement.duration,
    })
    if (frame?.visible) return frame.bbox
  }

  return input.hotspot.mask?.bbox ?? input.hotspot.bbox
}
```

### 8.4 标签动画原则

标签不能机械抖动。

需要平滑：

```ts
const smoothedBox = lerp(previousBox, currentBox, 0.18)
```

标签移动限制：

```text
每帧最多移动 6px
如果 tracking 突然跳变，保持上一帧
如果物体丢失，短时间使用最近可信 anchor，并立即触发 track quality warning
```

### 8.5 点击区域

点击区域同样跟随 track：

```text
默认使用当前 frame bbox/contour 做 hit-test
如果当前帧 track 低置信度
  -> 使用最近可信 frame + 原始 mask 组合 hit-test
如果连续丢失
  -> 降低 loop video 展示优先级，并提示质量系统重试
```

顶尖版必须让 hit-test 跟随 loop track。静态 bbox 只能作为 trackSet 彻底不可用时的临时保护，不能作为正式交互体验。

### 8.6 发音和动效结合

点击播放发音时：

```text
标签播放按钮跳一下
对象轮廓亮一下
词卡里的单词同步高亮
音频结束后恢复
```

这会显著提升孩子的反馈感。

## 9. 标注与内容质量

### 9.1 标签内容

默认标签：

```text
English word
中文
```

点击词卡：

```text
word
phonetic
中文
sentence
translation
2-3 vocabulary items
进入细节页
```

不要把过多文本塞在图片上。

### 9.2 标签位置

标签位置算法必须避免：

- 遮挡主要物体。
- 遮挡工具栏。
- 标签互相重叠。
- 标签出画布。
- 标签离物体太远。

当前已有 `computeInlineLabelPlacements`，下一步改成接收动态 box：

```ts
computeInlineLabelPlacements({
  hotspots,
  visualBoxes,
  canvasSize,
  wordListExpanded,
})
```

### 9.3 标签动效

默认：

```text
轻微透明度进入
轻微 scale 进入
没有夸张弹跳
```

hover：

```text
scale 1.03
border accent
connector 加强
```

click：

```text
scale 1.06 -> 1.0
object glow
audio icon pulse
```

减少疲劳：

```text
同一页面标签不持续跳动
只在状态变化时反馈
```

## 10. Wan 到 Seedance 的 Provider 抽象

### 10.1 统一接口

所有图生视频 provider 都必须实现：

```ts
type ImageToVideoProviderClient = {
  submit(input: {
    startImageUrl: string
    endImageUrl: string
    prompt: string
    duration: number
  }): Promise<{ taskId: string }>

  getTask(taskId: string): Promise<{
    status: "queued" | "processing" | "succeeded" | "failed"
    videoUrl?: string
    error?: string
  }>

  download(videoUrl: string, outputPath: string): Promise<{ bytes: number }>
}
```

业务层只调用：

```ts
generateImageToVideo(input)
```

不要在业务层写：

```ts
if (provider === "wan") ...
```

### 10.2 Provider 配置

```env
LAYER_DEMO_VIDEO_PROVIDER=wan

WAN_API_KEY=
WAN_VIDEO_MODEL=wan2.1-i2v-turbo
WAN_VIDEO_DURATION=5

SEEDANCE_API_KEY=
SEEDANCE_VIDEO_MODEL=
SEEDANCE_VIDEO_DURATION=5
```

### 10.3 切换策略

第一阶段：

```text
Wan -> local fallback
```

第二阶段：

```text
Wan -> Kling -> local fallback
```

第三阶段：

```text
Seedance -> Wan -> local fallback
```

这样不会因为新 provider 不稳定影响主体验。

## 11. Prompt 模板

### 11.1 Motion Plan Prompt

```text
You are the motion director for a children's interactive English learning flipbook.

Goal:
Make this page feel alive while preserving click accuracy and label readability.

Scene:
{node.title}

Hotspots:
{hotspot list with label, zhLabel, bbox, category}

Rules:
- The camera should stay locked unless absolutely necessary.
- Use subtle object-level motion.
- Do not move major objects out of their original bounding boxes.
- Do not add new objects, text, watermarks, UI, arrows, captions, or marks.
- Keep the page suitable for children learning English.
- Motion must support attention and learning.

Return JSON only:
{
  "motionStyle": "subtle_loop",
  "cameraPolicy": "locked",
  "loopDurationSec": 5,
  "globalMotion": [],
  "objectMotions": [],
  "labelPolicy": {},
  "negativeRules": []
}
```

### 11.2 Loop Tail Frame Prompt

```text
Create the end frame for a seamless looping children's English learning illustration.

Use the provided image as the exact composition and style reference.

Page:
{node.title}

Apply only these subtle changes:
{motionPlan.objectMotions}
{motionPlan.globalMotion}

Strict rules:
- Keep the same camera, composition, perspective, object positions, object scale, and warm educational illustration style.
- Preserve all clickable objects and their rough bounding boxes.
- No new text, no UI, no labels, no red boxes, no arrows, no subtitles, no watermarks.
- No new characters or unrelated objects.
- Do not crop, zoom, rotate, or reframe the scene.
- Make the tail frame loop naturally back to the first frame.
```

### 11.3 Loop Video Prompt

```text
A seamless short loop for a children's interactive English learning page.

First frame: the original page.
Last frame: the subtle motion tail frame.

Animate only object-level micro motion:
{motionPlan.objectMotions}

Keep the camera locked.
Keep all learnable objects readable and clickable.
Do not add text overlays or new objects.
No hard cuts, no camera shake, no strong zoom.
The loop should feel calm, delightful, and educational.
```

### 11.4 Quality Judge Prompt

```text
You are reviewing a generated loop video for a children's interactive English learning page.

Check whether the motion improves engagement without damaging learning.

Reject if:
- important objects drift too far from their original positions
- objects deform unnaturally
- labels would no longer match objects
- new text, watermark, UI, or unrelated objects appear
- the loop jump is obvious
- motion is too busy for children
- the scene no longer matches the learning topic

Return JSON:
{
  "accepted": true,
  "score": 0.0,
  "issues": [
    { "code": "...", "severity": "...", "message": "..." }
  ],
  "fallback": "none"
}
```

## 12. 快速推进路线

### 12.1 第 0 步：确认当前基础

当前已经具备：

```text
node.loopVideoUrl 前端播放
Wan adapter 初版
layer-demo loop_video job 初版
local fallback 初版
```

接下来不要重写，沿着这个基础增强。

### 12.2 第 1 步：规则版 Motion Plan

最快推进方式：

```text
不先接 LLM Motion Director
先用规则表根据 hotspot.label 自动生成 motionPlan
```

新增：

```text
src/server/services/layer-demo-motion-plan-service.ts
```

规则示例：

```ts
const objectMotionPresets = [
  { match: ["globe"], motion: "rotate a few degrees slowly", trackingRequired: true },
  { match: ["clock"], motion: "second hand ticks gently", trackingRequired: true },
  { match: ["book", "books"], motion: "page edges shimmer softly", trackingRequired: true },
  { match: ["apple"], motion: "soft highlight glints", trackingRequired: true },
  { match: ["window"], motion: "clouds drift slightly outside", trackingRequired: false },
  { match: ["blackboard"], motion: "chalk texture softly shimmers", trackingRequired: true },
]
```

收益：

- 快。
- 稳。
- 便于手动调优。
- 先把用户能看到的对象级动效和标签跟随跑起来。
- 后续接 LLM Motion Director 时不推翻现有数据结构。

### 12.3 第 2 步：把 motionPlan 接入 loop prompt

修改：

```text
layer-demo-loop-video-service.ts
```

让：

```text
buildLoopTailPrompt(node)
buildLoopVideoPrompt(node)
```

变为：

```text
buildLoopTailPrompt(node, motionPlan)
buildLoopVideoPrompt(node, motionPlan)
```

### 12.4 第 3 步：前端展示 motion 状态

用户不需要看技术细节，但可以看到体验状态：

```text
正在让页面动起来
页面动效已生成
页面动效正在重新生成
已启用可靠学习页保护
```

位置：

```text
LayerDemoWorkbench stageText
DiagnosticsPanel
```

### 12.5 第 4 步：标签贴物与动态锚点优化

前端第一轮就按“标签追着物品走”的体验设计：

- 标签靠近物体中心边缘。
- 小锚点连接物体。
- hover 时连接线加强。
- 标签避免工具栏。
- 标签位置读取 `loopTrackSet`，没有高置信 track 时读取最近可信 track。
- 低置信 track 不直接暴露给孩子，而是进入质量重试。

改动：

```text
components/layer-demo/layer-demo-canvas.tsx
computeInlineLabelPlacements
HotspotInlineLabels
```

### 12.6 第 5 步：Loop Track 初版

当前迭代要产出完整 `loopTrackSet`，覆盖所有可学习 hotspot：

```text
loopTrackSet =真实追踪结果 + bbox interpolation + mask anchor smoothing
```

最低要求：

```text
每个 hotspot 都有 frames
每个 frame 都有 visible、bbox、score
每个对象都有 trackingPrecision: high | medium | low
```

其中 high 来自 SAM2/video tracking，medium 来自 bbox interpolation，low 来自最近可信 anchor。low 只能作为短时保护，不能长期作为正式成品。

### 12.7 第 6 步：Loop Track bbox interpolation

根据 motionPlan 做小范围插值：

```text
globe x/y 在 bboxDriftLimit 内轻微变化
标签跟随这个 bbox
```

这一步能让用户明显感到标签在跟物体动，但不依赖 SAM2 video。

### 12.8 第 7 步：SAM2 video tracking

对所有核心学习对象启用真实追踪优先级：

```text
trackingRequired = true
```

例如：

```text
globe
moving toy
vehicle
animal
hand-held object
```

低运动对象仍然要输出 track，只是可以用 interpolation/mask anchor 作为过渡。目标是让标签、点击区、发音反馈在视觉上始终贴住对象。性能优化只能在不破坏这个目标的前提下做。

### 12.9 第 8 步：Vision Quality Judge

先上线启发式，再接视觉判断。

启发式：

- 视频存在。
- 能抽帧。
- bbox 未超出。
- 文件大小合理。

视觉判断：

- 抽首、中、尾帧。
- 判断物体是否变形、是否新增文字、是否过忙。

### 12.10 第 9 步：Seedance Adapter

等 Wan 试验稳定后再接：

```text
src/server/integrations/video/seedance-client.ts
```

只实现统一 provider 接口，不改业务。

## 13. 里程碑

### Milestone 1：页面能稳定动起来

目标：

```text
生成页面后有 loopVideoUrl
前端自动播放
失败时临时保护，不展示坏视频，并自动进入重试队列
```

验收：

- `/layer-demo` 生成后页面内循环视频出现。
- 图片不闪黑。
- 标签仍可点击。
- 失败保护可用，且不会把静态保护当成最终成品。

### Milestone 2：动效有导演感

目标：

```text
motionPlan 控制每个物体怎么动
prompt 不再泛泛地说 subtle natural movement
```

验收：

- 教室页 globe/clock/books 有不同 motion 指令。
- 机场页 passport/suitcase/sign 有不同 motion 指令。
- 餐厅页 steam/menu/plate 有不同 motion 指令。

### Milestone 3：标签像贴在物体上

目标：

```text
标签布局更贴近物体
hover 有连接反馈
点击有吸附反馈
```

验收：

- 标签不遮挡物体。
- 标签不互相重叠。
- hover 时能明确知道标签属于哪个物体。

### Milestone 4：标签跟随 loop

目标：

```text
loopTrackSet 驱动标签位置
```

验收：

- globe 轻微移动时标签跟随。
- 跟随平滑，不抖动。
- track 丢失时使用最近可信 anchor 短时保护，并触发重新追踪。

### Milestone 5：质量门槛

目标：

```text
低质量 loop 自动拦截、重试、重新追踪，不把坏视频交给用户
```

验收：

- 新增文字/水印的视频不展示。
- 物体漂移过大的视频不展示。
- 失败时用户先看到可靠学习页，系统后台继续补齐高质量 loop/track。

## 14. 质量标准

### 14.1 用户感知标准

一个页面内 loop 合格的标准：

```text
孩子第一眼觉得画面更有生命力
但仍然知道该点哪里
标签和物体关系更清楚
点击反馈更明确
发音和视觉反馈能连起来
进入细节页有因果连续感
```

不合格：

```text
画面乱动
标签漂
物体变形
孩子注意力被背景吸走
动效和学习内容无关
点击之后不知道发生了什么
```

### 14.2 技术质量标准

必须满足：

- `loopVideoUrl` 加载失败时自动回退 `imageUrl`。
- `motionPlan` 可缓存。
- `loopVideo` 可重试。
- `loopTrackSet` 缺失时必须触发重试和可靠页面保护，不能直接播放不受追踪约束的 loop。
- `loopQuality.accepted = false` 时不播放视频。
- 视频 provider 失败不影响 root/detail 页面展示。
- 标签位置不能出现 NaN。
- 移动端不能溢出。

### 14.3 视觉质量标准

禁止：

- 新增水印。
- 新增字幕。
- 新增不相关人物。
- 大幅镜头移动。
- 物体跑出原位置。
- 标签遮挡主体。
- 文字卡片盖住过多画面。

鼓励：

- 小幅物体 motion。
- 微弱光影变化。
- 连接线/锚点增强对象和单词关系。
- 点击时有短反馈。
- 发音时有同步高亮。

## 15. 失败回退策略

### 15.1 motionPlan 失败

回退：

```text
使用规则 preset motion plan
```

### 15.2 loopTail 失败

回退：

```text
重试 tail frame prompt
  -> 降低 motion intensity 但保持对象位置
  -> 重新生成 tail frame
  -> 多次失败才临时保护为 base image
diagnostics 写 loop_tail_failed
```

### 15.3 Wan/Seedance 失败

回退：

```text
切换 provider order
  -> Wan retry
  -> Seedance/Kling adapter 可用后重试
  -> local first-tail interpolation mp4 作为临时保护
  -> 再失败才临时 base image，并进入后台重试
```

### 15.4 loopTrack 失败

回退：

```text
重跑抽帧
  -> 重跑 SAM2 / video tracking
  -> 使用 bbox interpolation + mask anchor 生成低精度 trackSet
  -> 标记 trackingPrecision=low
  -> 前端短时使用最近可信 anchor
  -> 后台继续重试真实追踪
```

### 15.5 quality 失败

回退：

```text
不播放 loop video
展示可靠 base image
保留 hover/click/发音/细节入口
自动重试 tail/video/track
质量通过后再切回 loop video
```

## 16. 体验优先的资源策略

页面内动效会增加算力和生成成本，但资源策略不能改变产品目标。

正确原则：

```text
先保证当前用户正在看的页面足够好。
再优化后台预热、排队、缓存和 provider 成本。
不要因为成本或主机性能，把“识别、追踪、标签跟随”从默认体验里拿掉。
```

### 16.1 默认策略

```text
root page 生成 loop + track + quality
当前 child page 生成 loop + track + quality
用户点击进入的 detail page 生成 loop + track + quality
后台未访问页面可以延迟生成，但一旦成为当前页面，必须补齐 loop/track/quality
```

### 16.2 按价值生成

优先生成 loop：

- root page。
- 用户当前所在 page。
- 已经点击进入的 detail page。

延迟生成 loop：

- 后台预热但用户未访问的页面。
- 低质量热点生成的页面。
- depth 太深但用户还没有进入的页面。

延迟不等于不做。只要用户进入页面，该页面就进入体验完整生成链路：

```text
motionPlan -> tailFrame -> loopVideo -> loopTrackSet -> qualityJudge -> frontend playback
```

### 16.3 配置

```env
LAYER_DEMO_GENERATE_LOOP_VIDEO=true
LAYER_DEMO_LOOP_VIDEO_MAX_DEPTH=2
LAYER_DEMO_LOOP_VIDEO_ON_CURRENT_NODE_ONLY=false
LAYER_DEMO_LOOP_TRACK_ENABLED=true
LAYER_DEMO_LOOP_QUALITY_JUDGE_ENABLED=true
```

开发环境可以开：

```env
LAYER_DEMO_GENERATE_LOOP_VIDEO=true
LAYER_DEMO_LOOP_VIDEO_PROVIDER=wan
```

生产早期建议：

```env
LAYER_DEMO_GENERATE_LOOP_VIDEO=true
LAYER_DEMO_LOOP_VIDEO_MAX_DEPTH=2
LAYER_DEMO_LOOP_TRACK_ENABLED=true
LAYER_DEMO_LOOP_QUALITY_JUDGE_ENABLED=true
```

## 17. 文件与模块落点

### 17.1 类型

```text
types/layer-demo.ts
```

新增：

- `LayerDemoNodeMotionPlan`
- `LayerDemoLoopTrackSet`
- `LayerDemoLoopQualityReport`
- job type: `motion_plan`, `loop_tail_image`, `loop_track`, `loop_quality`

### 17.2 服务

```text
src/server/services/layer-demo-motion-plan-service.ts
src/server/services/layer-demo-loop-video-service.ts
src/server/services/layer-demo-loop-track-service.ts
src/server/services/layer-demo-loop-quality-service.ts
```

### 17.3 Provider

```text
src/server/integrations/video/image-to-video.ts
src/server/integrations/video/wan-client.ts
src/server/integrations/video/seedance-client.ts
src/server/integrations/video/kling-client.ts
```

### 17.4 前端

```text
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-loop-video-overlay.tsx
components/layer-demo/layer-demo-loop-hit-test.ts
```

### 17.5 脚本

可复用：

```text
scripts/autolabel/video_frame_extract.py
scripts/autolabel/sam2_video_track.py
```

如需单独 loop track：

```text
scripts/autolabel/loop_video_track.py
```

但建议先复用 transition tracking worker。

## 18. 实施清单

### 第一批：快推用户可见提升

- [ ] 新增规则版 `motionPlan`。
- [ ] loop tail prompt 接入 motionPlan。
- [ ] loop video prompt 接入 motionPlan。
- [ ] node diagnostics 显示 loop provider。
- [ ] 前端标签 hover/click 反馈增强。
- [ ] 标签连接线优化。
- [ ] 移动端底部词卡不遮挡主体。

### 第二批：标签跟随

- [ ] 定义 `LayerDemoLoopTrackSet`。
- [ ] 为所有可学习 hotspot 生成 loopTrackSet。
- [ ] 前端标签位置默认从 trackSet 读取。
- [ ] 加平滑插值。
- [ ] 加 track 丢失重试与最近可信 anchor 保护。
- [ ] 加动态 hit-test。

### 第三批：真实追踪

- [ ] loop video 抽帧。
- [ ] 核心学习对象接入真实 video tracking。
- [ ] 非核心对象输出 interpolation/mask anchor track。
- [ ] SAM2 video tracking 接入。
- [ ] bbox interpolation 作为短时保护，不作为最终体验。
- [ ] 追踪质量诊断。

### 第四批：质量门槛

- [ ] 启发式质量检查。
- [ ] Vision quality judge。
- [ ] 自动 retry tail frame。
- [ ] 自动 retry video。
- [ ] 自动 retry loop tracking。
- [ ] 低质量结果临时静态保护并标记重新生成。

### 第五批：Seedance

- [ ] 新增 `seedance-client.ts`。
- [ ] 接入统一 image-to-video provider。
- [ ] 支持 provider order。
- [ ] 对比 Wan/Seedance 成片质量。
- [ ] 选择默认 provider。

## 19. 验收用例

### 19.1 教室页

输入：

```text
一个教室的介绍
```

期望：

- blackboard、globe、clock、desk、chair、books、apple 可识别。
- globe 轻微转动。
- clock 指针动。
- window 外云轻动。
- 标签仍对齐。
- 点击 globe 后词卡清晰。
- 进入 globe 细节页转场自然。

### 19.2 机场页

输入：

```text
机场值机英语场景
```

期望：

- passport、boarding pass、luggage、counter、screen 可识别。
- 屏幕或指示灯轻微动。
- luggage 标签轻微高光。
- passport 点击后进入细节页。
- 页面 motion 不影响对象选择。

### 19.3 餐厅页

输入：

```text
餐厅点餐英语场景
```

期望：

- menu、waiter、table、dish、cup、bill 可识别。
- 热气轻微上升。
- 饮料反光轻微变化。
- 标签不遮挡菜品。
- dish 细节页可进入。

## 20. 最终推荐推进方式

不要一次性追求：

```text
LLM motion director + Wan + Seedance + SAM2 loop tracking + quality judge 全部上线
```

推荐：

```text
先让页面稳定动起来
  -> 再让动效有导演感
  -> 再让标签像贴在物体上
  -> 再让标签真实跟随物体
  -> 最后用质量模型把坏视频拦住
```

最小高感知路径：

```text
规则 motionPlan
  -> 首尾帧 loop video
  -> 标签锚点优化
  -> hover/click 动效反馈
  -> 发音同步高亮
```

这四步就能明显提升用户感知。

顶尖版路径：

```text
LLM Motion Director
  -> 首尾帧视频
  -> loop object tracking
  -> label follow
  -> quality judge
  -> provider AB test
```

## 21. 结论

页面内动效值得做，而且应该成为 OpenFlipbook 的核心体验之一。

但正确做法不是“把页面变成视频”，而是：

```text
让学习对象轻轻动起来
让单词标签贴住对象
让 hover/click/发音/进入细节形成连续反馈
让页面转场从被点击对象出发
让质量系统拦住所有破坏学习感知的坏视频
```

这样孩子的感知会从：

```text
我在看一张 AI 图片
```

变成：

```text
我在探索一个会回应我的英语学习世界
```

这才是 OpenFlipbook 应该追求的顶尖用户体验。
