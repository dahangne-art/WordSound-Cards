# Layer Demo 体验修复与二层预生成实施方案

本文档针对 `/layer-demo` 当前暴露出的 5 个体验和工程问题，给出可落地的改造方案、文件落点、推进顺序和验证方法。

目标不是重写 OpenFlipbook，而是在现有异步 job/session 架构上补齐几个关键能力：

```text
1. 标签气泡尖尖稳定对准目标，且尽量不遮挡标签、物体和工具条。
2. task/status 轮询降到至少 8 秒一次。
3. root 生成后默认后台预生成第一层 detail 图片。
4. 单个热点生成中不锁死其它已 ready 热点。
5. root -> detail 必须先播放转场，再进入详情页；不能图片 ready 后硬切。
```

## 1. 当前问题复盘

### 1.1 标签气泡尖尖不准

相关文件：

```text
components/layer-demo/layer-demo-canvas.tsx
```

当前关键函数：

```text
hotspotPlacementBox()
candidateInlineLabelRects()
inlineLabelAttachmentPoint()
scoreInlineLabelRect()
computeInlineLabelPlacements()
HotspotInlineLabel()
```

当前算法流程：

```text
hotspot bbox/mask bbox
  -> 生成 8 个固定候选位置
  -> 对每个候选 rect clamp 到画布内
  -> 算 overlap / overflow / connectorLength 分数
  -> 选分数最低的候选
  -> 用候选 anchor + clamp 后 attachment 画线和尖尖
```

问题点：

1. `clampRect()` 会移动气泡，但候选方向和 anchor 仍然来自原始候选。
2. 地球仪这类靠边物体被 clamp 后，尖尖位置会被迫贴在气泡边缘的某个安全 inset 上，看起来就像歪了。
3. 目标点只使用 bbox 边/中心，没有优先使用 mask contour 的视觉轮廓。
4. 评分只惩罚标签 rect overlap，没有惩罚连接线穿过其它标签或主要物体。
5. `objectOverlap` 把所有物体都当成同等遮挡对象，没有区分“当前目标”和“其它目标”。标签贴着当前目标可能可以接受，但遮挡其它物体不应该接受。

地球仪特别容易出问题的原因：

```text
root 图中 globe 靠左，mask bbox 约为：
x=0.0853, y=0.3460, w=0.1256, h=0.2778

它包含球体、支架和底座。当前候选如果选择左侧或上侧，被画布边缘 clamp 后，
气泡实际位置会改变；连接线仍从 bbox 边缘/中心推导，视觉上就会偏离球体主体。
```

### 1.2 task/status 轮询太快

相关文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

当前常量：

```ts
const JOB_POLL_INITIAL_INTERVAL_MS = 1500
const JOB_POLL_SLOW_INTERVAL_MS = 3000
const JOB_POLL_SLOW_AFTER_MS = 30000
```

另一个转场播放时的 session refresh：

```ts
window.setInterval(..., 3500)
```

问题点：

1. `jobId` 状态轮询从 1.5 秒开始，过于频繁。
2. 30 秒后也只是降到 3 秒，仍然太频繁。
3. `transitionId` 状态刷新也只有 3.5 秒。
4. 这些接口读取的是本地 session/job JSON，业务上没有必要这么快。

目标：

```text
所有 /api/layer-demo/task/status 轮询至少 8 秒一次。
```

### 1.3 默认不预生成第二层

相关文件：

```text
app/api/layer-demo/session/create/route.ts
src/server/services/layer-demo-async-workflow.ts
src/server/services/layer-demo-drilldown-service.ts
src/server/services/layer-demo-session-service.ts
src/server/services/layer-demo-job-store.ts
```

当前流程：

```text
POST /api/layer-demo/session/create
  -> createLayerDemoSessionAsync()
  -> 创建 placeholder root node
  -> 创建 root_image job
  -> after() runLayerDemoRootJob()

runLayerDemoRootJob()
  -> generateLayerDemoPage()
  -> write root node to session
  -> mark root job ready
```

缺失：

```text
root ready 后没有自动为 root.hotspots 创建 detail_image job。
```

因此用户看到的是：

```text
root 图展示完成
  -> 点击某个对象
  -> 此时才开始生成该对象的 detail
```

目标体验：

```text
root 图展示完成后，系统立即后台预生成 root 的第一层 detail 图片。
用户点击某个已预生成完成的对象时，应立即进入转场/详情。
如果该对象还在生成，才显示该对象自己的 loading。
```

### 1.4 单个热点生成中锁死全部热点

相关文件：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
```

当前全局状态：

```ts
const busy =
  stage === "generating_root" ||
  stage === "generating_child" ||
  stage === "generating_transition" ||
  stage === "tracking_transition" ||
  stage === "playing_transition"
```

传入 canvas：

```tsx
drillBusy={busy && stage !== "playing_transition"}
```

在详情面板里：

```tsx
disabled={drillBusy}
```

问题点：

1. `busy` 是页面级，不是热点级。
2. 一个热点 `generating_transition` 时，其它热点的“进入细节页”也被禁用。
3. 如果其它热点已经有 childNode，仍然不能进入。
4. 这会让用户误以为所有内容都在 loading。

目标：

```text
root 级生成可以锁 root 输入。
drill 级生成只锁对应 hotspot。
播放 transition overlay 时才锁全局。
其它已 ready 的 hotspot 允许直接进入。
```

### 1.5 detail 图片 ready 后直接切页，没有播放转场

相关文件：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-transition-overlay.tsx
src/server/services/layer-demo-async-workflow.ts
src/server/services/layer-demo-transition-service.ts
```

当前 drill 前端流程：

```text
handleDrillHotspot()
  -> POST /api/layer-demo/drill
  -> 如果 data.ready && data.childNode && data.transition:
       setActiveTransitionId()
       stage = playing_transition
     else if data.ready && data.childNode:
       applySessionNode(child)
       stage = node_ready
     else:
       poll detail_image job
         -> detail_image ready
         -> applySessionNode(child)
         -> stage = node_ready
         -> 如果 status.nextJob:
              后台 poll transition job
```

关键问题：

```text
detail_image ready 后，前端立刻进入 child node。
transition_video job 只是后台继续跑。
```

这导致用户看到：

```text
点击对象
  -> 等 detail 图
  -> 直接切到 detail 图
  -> 没有 root 到 detail 的动画
```

后端其实已经有 fallback 能力：

```text
generateTransition()
  -> Kling 成功：ready + videoUrl
  -> Kling 失败：fallback_css + 尝试生成本地 fallback mp4
```

但是前端没有等 transition job，所以这套能力没有用于首次进入。

目标：

```text
用户主动 drill 时：
detail_image ready 后，继续等待 transition_video job。
transition ready 或 fallback ready 后，播放 LayerDemoTransitionOverlay。
overlay ended 后再切到 child node。
```

## 2. 总体改造原则

### 2.1 不推翻现有架构

保留现有核心结构：

```text
LayerDemoFlipbookSession
LayerDemoNode
LayerDemoHotspot.drill
LayerDemoJob
LayerDemoTransition
LayerDemoVideoTrackSet
```

不要引入新依赖。

### 2.2 状态必须从全局改成热点级

当前 `stage` 仍可保留，用于页面级大状态：

```text
idle
generating_root
node_ready
playing_transition
error
```

但 drill 相关状态应从 `stage` 移到 hotspot/job：

```text
hotspot.drill.state
job.status
job.progress
```

前端可以新增局部状态追踪“当前用户主动进入哪个 hotspot”：

```ts
activeDrillHotspotId: string | null
activeDrillJobId: string | null
activeTransitionId: string | null
```

### 2.3 预生成与用户主动进入分开

预生成：

```text
后台为多个 hotspot 生成 child detail。
不自动跳转。
不播放 transition。
只更新 hotspot.drill 和 session.nodes。
```

用户主动进入：

```text
如果 child + transition ready:
  播放 transition
如果 child ready 但 transition missing/running:
  等 transition 或启动 transition
如果 child missing:
  创建/复用 detail job，等 child，再等 transition
```

### 2.4 快速推进优先级

建议分两阶段：

```text
阶段 A：快速修复用户最明显问题
  1. task/status 统一 8s
  2. detail ready 后等 transition 再切页
  3. per-hotspot 禁用状态
  4. 标签尖尖对准算法修正

阶段 B：补齐默认二层预生成
  5. root ready 后批量创建 detail jobs
  6. 前端显示每个 hotspot 的预生成状态
  7. 可选：预生成 transition
```

原因：

```text
阶段 A 都是现有链路内修复，风险较小。
阶段 B 会增加后台并发、队列压力、状态恢复和错误展示，需要更谨慎。
```

## 3. 具体实施方案

## 3.1 轮询降频到 8 秒

### 文件

```text
components/layer-demo/layer-demo-workbench.tsx
```

### 改动

把轮询常量改成：

```ts
const JOB_POLL_INTERVAL_MS = 8000
const JOB_POLL_MAX_DURATION_MS = 8 * 60 * 1000
```

删除或不再使用：

```ts
JOB_POLL_INITIAL_INTERVAL_MS
JOB_POLL_SLOW_INTERVAL_MS
JOB_POLL_SLOW_AFTER_MS
```

`pollJob()` 内部改为固定等待：

```ts
await new Promise((resolve) => window.setTimeout(resolve, JOB_POLL_INTERVAL_MS))
```

播放 transition 时的 refresh interval：

```ts
window.setInterval(..., JOB_POLL_INTERVAL_MS)
```

### 注意

如果希望首次响应更快，可以允许“创建 job 后立即查一次”，然后后续 8 秒一次。

推荐实现：

```text
POST 创建 job 后：
  setSession(response.session)
  立即进入 UI loading
  pollJob 第一次等待 8s
```

不要为了秒级反馈继续高频刷新；job 内部生成图片/视频通常是分钟级。

### 验证

浏览器 Network：

```text
/api/layer-demo/task/status
```

相邻请求间隔应约为：

```text
>= 8000ms
```

## 3.2 标签气泡尖尖对准算法

### 文件

```text
components/layer-demo/layer-demo-canvas.tsx
```

### 核心目标

每个标签 placement 应包含三类坐标：

```ts
type InlineLabelPlacement = PixelRect & {
  targetX: number       // 物体上的视觉锚点
  targetY: number
  pointerX: number      // 气泡边缘出线点
  pointerY: number
  pointerSide: InlineLabelPointerSide
}
```

当前的 `anchorX/anchorY` 命名也可以保留，但语义要明确：

```text
anchor = 物体目标点
pointer = 气泡边缘点
```

### 目标点选择策略

新增函数：

```ts
function hotspotAnchorPoint(input: {
  hotspot: LayerDemoHotspot
  side: InlineLabelPointerSide
  canvasSize: CanvasSize
}): { x: number; y: number }
```

优先级：

```text
1. 使用 mask.contour 计算目标点。
2. 没有 contour 时使用 mask.bbox。
3. 没有 mask.bbox 时使用 hotspot.bbox。
```

按 side 选择锚点：

```text
气泡在目标右侧，pointerSide = left：
  target 应落在目标右边缘附近，而不是 bbox 中心。

气泡在目标左侧，pointerSide = right：
  target 应落在目标左边缘附近。

气泡在目标上方，pointerSide = bottom：
  target 应落在目标上边缘附近。

气泡在目标下方，pointerSide = top：
  target 应落在目标下边缘附近。
```

如果有 contour：

```text
left/right side：
  在 contour 点里取 x 最大/最小的一小组点，y 取中位数。

top/bottom side：
  在 contour 点里取 y 最小/最大的一小组点，x 取中位数。
```

这样地球仪会更容易指向球体/轮廓边缘，而不是 bbox 的空白区域。

### 气泡边缘出线点

当前 `inlineLabelAttachmentPoint()` 可以保留，但必须在 rect 最终 clamp 后调用。

流程应变成：

```text
候选 raw rect
  -> clamp rect
  -> 根据最终 rect 和 target 点算 pointer 点
  -> 根据 pointer 点和 target 点算 connectorLength
  -> 算评分
```

而不是先确定 anchor 再只做局部 clamp。

### 候选位置扩展

当前 8 个候选偏少。建议扩展到 12-16 个：

```text
右中、左中、上中、下中
右上、右下、左上、左下
右侧稍上、右侧稍下、左侧稍上、左侧稍下
上方稍左、上方稍右、下方稍左、下方稍右
```

候选偏移不需要太复杂，核心是给边缘物体更多可选项。

### 遮挡评分

当前评分：

```ts
overflow * 60 +
objectOverlap * 22 +
overlap * 6 +
connectorLength * 0.35 +
bias * 3
```

建议调整为：

```text
不可接受硬约束：
  - rect 超出画布太多
  - rect 与已放置标签重叠超过阈值
  - rect 与非当前目标物体重叠超过阈值

软评分：
  - overflow penalty
  - occupied label overlap
  - other object overlap
  - connector length
  - connector line crossing labels
  - connector line crossing other object rects
  - bias
```

新增工具函数：

```ts
function lineIntersectsRect(
  a: { x: number; y: number },
  b: { x: number; y: number },
  rect: PixelRect,
): boolean
```

连接线穿过其它标签或其它物体时增加惩罚。

### 当前目标不应被过度惩罚

`objectRects` 应带 hotspot id：

```ts
type ObjectRect = PixelRect & { hotspotId: string }
```

评分时：

```text
当前 hotspot 自己的 objectRect：
  可以低惩罚或不惩罚，因为标签贴近目标是正常的。

其它 hotspot 的 objectRect：
  高惩罚，避免遮挡其它东西。
```

### 最终视觉规则

1. 尖尖必须在气泡边缘。
2. 连接线从尖尖出发，指向目标轮廓/边缘。
3. 目标点小圆点应落在对象上或对象边缘。
4. 标签不应遮挡右上角工具条。
5. 标签之间尽量不重叠。
6. 如果空间不足，允许连接线变长，不允许尖尖乱指。

### 验证

用当前教室 session 验证至少这些对象：

```text
globe
blackboard
clock
teacher's desk
chair
books
```

截图检查：

```text
1. globe 的尖尖对准地球仪主体或轮廓边缘。
2. blackboard 标签不压住工具条，不与 globe 标签冲突。
3. clock 标签不压住右上角模式切换按钮。
4. chair/books 标签不互相遮挡。
5. 窄屏下标签仍在画布内。
```

## 3.3 per-hotspot 状态隔离

### 文件

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
types/layer-demo.ts
```

`types/layer-demo.ts` 暂时不一定需要修改，因为已有：

```ts
LayerDemoHotspotDrillState
```

已有状态：

```text
idle
queued
generating
generating_child
generating_transition
tracking_transition
ready
failed
```

### workbench 状态拆分

保留页面级：

```ts
const rootBusy = stage === "generating_root"
const transitionPlaying = stage === "playing_transition"
```

新增或明确：

```ts
const activeDrillHotspotId = activeTransitionHotspotId
```

不要再用 `busy` 禁用所有 drill。

### canvas props 调整

当前：

```ts
drillBusy?: boolean
```

建议改为：

```ts
activeDrillHotspotId?: string | null
transitionPlaying?: boolean
```

或者更小改动：

```ts
drillBusyHotspotId?: string | null
globalDrillDisabled?: boolean
```

推荐语义：

```ts
type LayerDemoCanvasProps = {
  ...
  activeDrillHotspotId?: string | null
  globalInteractionLocked?: boolean
}
```

### 单个按钮状态

在 `HotspotWordList` 内判断：

```ts
function isHotspotBusy(hotspot: LayerDemoHotspot) {
  return (
    hotspot.drill?.state === "queued" ||
    hotspot.drill?.state === "generating" ||
    hotspot.drill?.state === "generating_child" ||
    hotspot.drill?.state === "generating_transition" ||
    hotspot.drill?.state === "tracking_transition"
  )
}
```

按钮禁用条件：

```ts
disabled={globalInteractionLocked || isCurrentHotspotBusy}
```

但如果 `hotspot.drill.state === "ready"`：

```text
不禁用，允许进入。
```

### handleDrillHotspot 入口保护

当前：

```ts
if (!session || !currentNode || busy) return
```

改为：

```text
如果 rootBusy 或 transitionPlaying，return。
如果这个 hotspot 正在 queued/generating，return。
如果其它 hotspot 正在生成，不阻止。
```

伪代码：

```ts
if (!session || !currentNode) return
if (stage === "generating_root" || stage === "playing_transition") return
if (isHotspotGenerationBusy(hotspot)) return
```

### 多个 poll 的并发问题

当前 `pollTokenRef` 是全局单 token：

```ts
pollTokenRef.current += 1
```

这会导致新点击一个热点时取消前一个热点的 poll。

如果要支持多个热点后台预生成和状态刷新，必须改成按 job/hotspot 管理 token。

建议：

```ts
const pollTokensRef = useRef(new Map<string, number>())
```

key 可以是：

```text
job:${jobId}
hotspot:${nodeId}:${hotspotId}
transition:${transitionId}
```

快速修复阶段可以先保留全局 token，只保证“其它 ready hotspot 可进”；但进入预生成阶段必须改成 Map，否则预生成多个 job 时会互相取消。

### 验证

构造当前 session 场景：

```text
chair: generating_transition
globe: ready
clock: ready
books: idle
```

预期：

```text
chair 按钮显示 loading 或等待转场。
globe/clock 可点击进入。
books 可点击创建自己的生成任务。
```

## 3.4 drill 时必须等待 transition 再进入 child

### 文件

```text
components/layer-demo/layer-demo-workbench.tsx
src/server/services/layer-demo-async-workflow.ts
src/server/services/layer-demo-transition-service.ts
```

### 前端目标流程

用户点击 hotspot 后：

```text
resolve child node
  -> resolve transition
  -> set activeTransitionId
  -> stage = playing_transition
  -> overlay ended
  -> apply child node
```

任何情况下，用户主动 drill 都不应该直接 `applySessionNode(child)`，除非明确选择“跳过转场”。

### 修改 handleDrillHotspot 的分支

当前 cached child 逻辑：

```ts
if (cachedChild) {
  const cachedTransition = pickBestTransition(...)
  if (cachedTransition) {
    setActiveTransitionId(cachedTransition.id)
    setStage("playing_transition")
    return
  }
  applySessionNode(...)
  setStage("node_ready")
  return
}
```

应改为：

```text
if cachedChild && cachedTransition:
  play cachedTransition
if cachedChild && !cachedTransition:
  create or regenerate transition job
  wait transition
  play transition
```

不要直接切 child。

### detail job ready 后不要立即 apply child

当前：

```ts
onReady: (status) => {
  applySessionNode({ node: status.node })
  setStage("node_ready")
  if (status.nextJob) pollTransitionEnhancement(...)
}
```

应改成：

```text
on detail ready:
  keep currentNodeId at parent
  if status.transition ready:
    play transition
  else if status.nextJob:
    set message "正在生成转场动画"
    poll transition job
  else:
    create transition job or call drill/transition regenerate endpoint
```

### 新增辅助函数

建议在 workbench 内新增：

```ts
function playTransitionToChild(input: {
  nextSession: LayerDemoFlipbookSession
  transition: LayerDemoTransition
  hotspotId: string
})
```

做这些事：

```text
1. setSession(nextSession with currentNodeId still parent)
2. setActiveTransitionId(transition.id)
3. setActiveTransitionHotspotId(hotspotId)
4. setSelectedHotspotId(hotspotId)
5. setStage("playing_transition")
```

### pollTransitionJob

当前 `pollTransitionEnhancement()` 只做后台增强：

```ts
if transition ready and nextJob:
  continue poll track
```

需要新增一个“用户主动等待转场”的版本：

```ts
async function pollTransitionForNavigation(input: {
  sessionId: string
  job: LayerDemoJob
  hotspotId: string
  token: number
})
```

逻辑：

```text
poll transition_video job
  -> ready + transition:
       playTransitionToChild()
       if nextJob track_video:
         background poll tracking
  -> failed:
       如果 session 中已有 fallback transition:
          play fallback
       否则显示错误或使用 CSS fallback 临时 transition
```

注意：

```text
transition_video job 在后端即使 Kling 失败，也应通过 generateTransition() 写入 fallback_css transition。
所以 failed job 不一定意味着没有 transition。
```

### 后端 status 响应已经足够

当前：

```ts
getLayerDemoJobStatus()
```

会返回：

```text
session
job
node
transition 或 recoveredTransition
trackSet
nextJob
ready
```

因此前端大概率不需要新增 API。

### 什么时候允许 CSS fallback

如果 transition job 失败且没有 `videoUrl`，但有 transition：

```text
LayerDemoTransitionOverlay 会使用 fallback：
start image flipbookOut
end image flipbookIn
```

这比硬切好。

### 验证

用当前 session：

```text
jobId = ldj_0344f2a6-95c7-49a3-bfad-7bb79bdc52b3
nextJob = transition_video running
```

点击 chair 的预期：

```text
1. 仍停留 root。
2. 状态显示“正在生成转场动画”。
3. transition ready 后出现 overlay。
4. overlay ended 后进入 chair detail node。
```

## 3.5 root ready 后默认预生成第一层 detail 图片

### 文件

```text
src/server/services/layer-demo-async-workflow.ts
src/server/services/layer-demo-session-service.ts
src/server/services/layer-demo-job-store.ts
app/api/layer-demo/session/create/route.ts
app/api/layer-demo/task/status/route.ts
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
```

### 推荐先只预生成 detail image，不预生成 transition video

原因：

```text
detail image 已经走 image queue，成本高但用户强需求明确。
transition video 成本更高、时间更长、失败率更高。
第一版先预生成 detail；用户点击时再补 transition，体验已经明显提升。
```

如果产品要求“点击即动画”，第二版再预生成 transition。

### 后端新增函数

在 `layer-demo-async-workflow.ts` 中新增：

```ts
export async function enqueueLayerDemoFirstLayerPrefetch(input: {
  sessionId: string
  parentNodeId: string
  limit?: number
})
```

职责：

```text
1. read session
2. 找到 parentNode.hotspots
3. 过滤：
   - 已有 child node 的 hotspot
   - 已有 queued/running/ready detail_image job 的 hotspot
   - depth 不允许继续 drill 的 node
4. 为每个目标 hotspot 创建 detail_image job
5. updateNodeHotspotDrillState(... state: "queued")
6. 返回 jobs 列表
```

### 并发限制

不要 root ready 后一次性全并发跑 6-8 张图。

建议：

```text
LAYER_DEMO_PREFETCH_FIRST_LAYER_ENABLED=true
LAYER_DEMO_PREFETCH_FIRST_LAYER_LIMIT=4
LAYER_DEMO_PREFETCH_DETAIL_CONCURRENCY=1 或 2
```

第一版最简单：

```text
after root ready:
  顺序执行前 N 个热点 detail generation
```

注意这会占用 `image` queue，但不会阻塞 root 返回。

### runRootJob 中启动预生成

在 `runLayerDemoRootJob()` 成功写入 root 后：

```ts
await markLayerDemoJobReady(...)

if (prefetch enabled) {
  await enqueue/run first layer prefetch
}
```

但不要在 root job ready 前等待所有 prefetch，否则 root ready 会被拖慢。

推荐结构：

```text
runLayerDemoRootJob()
  -> root image ready
  -> mark root job ready
  -> fire and forget prefetch runner
```

由于这是 server-side background，当前 Next `after()` 已经在 route 层使用。`runLayerDemoRootJob()` 内部如果再 fire-and-forget，需要确保错误被 catch 并写入 job，不要未处理 promise。

### 更稳的实现方式

新增：

```ts
export async function runLayerDemoFirstLayerPrefetch(input: {
  sessionId: string
  parentNodeId: string
  options?: LayerDemoDrillRequest["options"]
})
```

在 `runLayerDemoRootJob()` 结尾：

```ts
void runLayerDemoFirstLayerPrefetch(...).catch(...)
```

或者由 `session/create/route.ts` 的 `after()` 串起来：

```ts
after(async () => {
  await runLayerDemoRootJob(...)
  await runLayerDemoFirstLayerPrefetch(...)
})
```

但第二种会等 root job 函数返回后再做 prefetch；只要 root job 已经 mark ready，前端仍可看到 root。

### job 状态恢复

`enqueueLayerDemoFirstLayerPrefetch()` 必须避免重复创建 job。

需要查：

```ts
readLayerDemoJobs(sessionId)
```

过滤逻辑：

```text
同一个 parentNodeId + targetHotspotId + type detail_image：
  queued/running/ready -> 不重复创建
  failed -> 第一版不自动重试，用户点击时可重试
```

### 是否生成 transition

第一版：

```text
预生成 child detail image。
hotspot.drill.state = ready 后，用户点击进入时生成/等待 transition。
```

第二版可选：

```text
detail ready 后自动创建 transition_video job。
hotspot.drill.state = generating_transition。
transition ready 后 hotspot.drill.transitionId = xxx, state = ready。
```

产品取舍：

```text
只预生成 detail：
  root 展示后后台压力可控，点击时仍可能等 transition。

预生成 detail + transition：
  点击体验最好，但视频成本和等待时间更高，且多热点同时视频生成会排队很久。
```

建议先做 detail image 预生成，再根据体验决定是否扩展 transition。

### 前端展示预生成状态

在标签/详情面板按钮上根据 `hotspot.drill.state` 显示：

```text
idle: 进入细节页
queued: 细节页排队中
generating_child: 细节页生成中
generating_transition: 转场生成中
tracking_transition: 动态轮廓准备中
ready: 进入细节页
failed: 重新生成细节页
```

标签本身可加轻量状态：

```text
ready: 不显示额外 loading
queued/generating: 小 spinner
failed: 小 warning
```

不要把所有标签统一变 loading。

### task/status 是否需要 session-level prefetch 状态

当前前端只 poll 当前 active job。预生成是后台多 job，如果用户不点击，不一定会刷新 session。

可选方案：

方案 A：root ready 后继续低频刷新 session。

```text
GET /api/layer-demo/task/status?sessionId=xxx
```

当前 route 无 jobId 时会返回 session，ready=true。

前端可以在 session.openFlipbookStatus 为 `prefetching` 或 `partial_ready` 时每 8 秒拉一次。

方案 B：不自动刷新，用户点击时再读最新 session/job。

体验差一些，因为按钮状态不实时。

推荐方案 A。

需要后端设置：

```text
openFlipbookStatus = "prefetching"
openFlipbookStatus = "partial_ready"
openFlipbookStatus = "ready"
```

当前类型已有这些值。

### session 状态建议

root ready 后开始预生成：

```text
openFlipbookStatus = "prefetching"
```

部分 child ready：

```text
openFlipbookStatus = "partial_ready"
```

达到预生成 limit 全部处理完：

```text
openFlipbookStatus = "ready"
```

全部失败：

```text
openFlipbookStatus = "failed" 或 "partial_ready" + warnings
```

如果部分成功部分失败，不建议整个 session failed。

## 4. 快速推进路线

## 4.1 第 1 个 PR：轮询降频 + drill 不硬切

范围：

```text
components/layer-demo/layer-demo-workbench.tsx
```

改动：

```text
1. task/status 轮询改为 8s。
2. transition refresh 也改为 8s。
3. detail_image ready 后不 apply child。
4. 如果 status.nextJob 是 transition_video，等待它 ready 后 play transition。
5. cached child 没有 cached transition 时，不直接切 child；创建/等待 transition。
```

风险：

```text
如果 transition 生成很慢，用户会在 root 上等更久。
```

缓解：

```text
状态文案显示“细节页已生成，正在生成转场动画”。
可以增加“跳过动画进入详情”按钮，但第一版不建议加，避免产品语义分叉。
```

验证：

```text
1. Network status 间隔 >= 8s。
2. 点击新 hotspot，detail ready 后仍停 root。
3. transition ready 后出现 overlay。
4. overlay ended 后进入 child。
```

## 4.2 第 2 个 PR：per-hotspot 状态隔离

范围：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
```

改动：

```text
1. 不再把 drillBusy 作为全局状态传下去。
2. 每个按钮按 hotspot.drill.state 判断 loading/disabled。
3. handleDrillHotspot 只阻止当前正在生成的 hotspot。
4. 其它 ready hotspot 允许直接进入。
```

验证：

```text
1. 一个 hotspot generating_transition。
2. 另一个 hotspot ready。
3. ready hotspot 可点击进入。
```

## 4.3 第 3 个 PR：标签定位算法修正

范围：

```text
components/layer-demo/layer-demo-canvas.tsx
```

改动：

```text
1. 新增 contour-aware anchor。
2. clamp 后重算 pointer。
3. 扩展候选位置。
4. 增加 connector line crossing penalty。
5. object overlap 区分当前目标和其它目标。
```

验证：

```text
1. globe 尖尖对准。
2. clock 不遮挡工具条。
3. chair/books 不互压。
4. 窄屏可用。
```

## 4.4 第 4 个 PR：默认预生成第一层 detail

范围：

```text
src/server/services/layer-demo-async-workflow.ts
src/server/services/layer-demo-session-service.ts
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
```

改动：

```text
1. root ready 后后台 enqueue/run first-layer detail jobs。
2. session.openFlipbookStatus 标记 prefetching/partial_ready/ready。
3. 前端 session-level 8s refresh，用来更新每个 hotspot 的 drill 状态。
4. 标签/详情按钮显示每个 hotspot 的状态。
```

验证：

```text
1. 生成 root 后，不点击任何对象。
2. 后台出现多个 detail_image jobs。
3. 一段时间后 root.hotspots 中部分/全部 drill.state 变 ready。
4. 点击 ready hotspot，不再生成 detail image，只进入 transition 等待/播放。
```

## 5. 关键实现细节

### 5.1 不要让预生成阻塞 root 展示

错误实现：

```text
root image ready
  -> 等所有 detail image 完成
  -> mark root ready
```

正确实现：

```text
root image ready
  -> mark root ready
  -> 前端展示 root
  -> 后台开始 prefetch detail
```

### 5.2 不要为同一热点重复创建 job

创建 detail job 前检查：

```text
findChildNodeByHotspot()
readLayerDemoJobs()
```

如果已存在：

```text
queued/running/ready: 复用
failed: 允许用户点击时重试，默认 prefetch 不重复打
```

### 5.3 transition job 的 ready/failed 解释

不要只看 job.status。

原因：

```text
transition_video job failed 时，session 里可能已经有 fallback_css transition。
```

进入逻辑应优先看：

```text
status.transition
```

再看：

```text
status.job.status
```

### 5.4 activeTransitionHotspot 必须来自 parent node

当前：

```ts
const activeTransitionHotspot = currentNode.hotspots.find(...)
```

如果在播放 transition 前错误地把 `currentNodeId` 切到 child，`activeTransitionHotspot` 就找不到或找错。

因此播放前必须保持：

```text
session.currentNodeId = parentNode.id
```

直到 overlay ended。

### 5.5 fallback overlay 仍然是动画

`LayerDemoTransitionOverlay` 已经支持：

```text
transition.videoUrl 存在 -> 播视频
transition.videoUrl 不存在 -> CSS flipbookOut / flipbookIn
```

所以只要前端拿到了 transition，即使没有真实视频，也不应硬切。

## 6. 推荐状态机

### 6.1 页面级 stage

建议收敛为：

```text
idle
generating_root
node_ready
playing_transition
error
```

这些状态适合控制：

```text
输入框是否禁用
root 生成按钮状态
breadcrumb 是否可用
transition overlay 是否展示
全局错误
```

### 6.2 热点级 drill.state

建议用于：

```text
单个热点按钮 loading
单个热点是否可进入
单个热点错误状态
预生成状态展示
```

状态含义：

```text
idle: 未开始
queued: 已创建 job，等待执行
generating_child: detail image 生成中
generating_transition: transition 生成中
tracking_transition: track 生成中
ready: child 可用；如果 transitionId 存在则 transition 也可用
failed: 最近一次生成失败
```

`generating` 可以保留兼容旧数据，但新代码尽量写更具体的状态。

### 6.3 session.openFlipbookStatus

建议用于：

```text
creating: root 正在创建
root_ready: root 已可展示
prefetching: 第一层预生成中
partial_ready: 部分第一层可用
ready: 预生成目标已处理完
failed: root 失败或全局不可恢复失败
```

## 7. 测试与验证清单

### 7.1 静态检查

```bash
npm run lint
npm run typecheck
```

如果项目没有这些脚本，用 `package.json` 中现有脚本替代。

### 7.2 手动 QA

启动本地服务：

```bash
npm run dev
```

访问：

```text
http://127.0.0.1:3000/layer-demo
```

测试场景：

```text
一个教室的介绍
机场值机英语场景
餐厅点餐英语场景
```

### 7.3 标签 QA

检查：

```text
1. 标签在默认 labels 模式下不互相压住。
2. globe 尖尖对准地球仪主体/轮廓。
3. clock 标签不遮挡右上角工具条。
4. books/chair/teacher desk 的标签和连线不穿过大面积其它对象。
5. 切换到详解/隐藏再切回标签，布局稳定。
```

### 7.4 轮询 QA

浏览器 Network：

```text
filter: task/status
```

检查：

```text
1. job poll 间隔 >= 8s。
2. transition refresh 间隔 >= 8s。
3. 没有多个重复 poll 对同一个 job 并发狂刷。
```

### 7.5 drill QA

新热点首次进入：

```text
1. 点击 hotspot。
2. UI 停留 parent/root。
3. 显示 detail/transition 生成状态。
4. transition overlay 出现。
5. overlay ended 后进入 child。
```

已 ready 热点进入：

```text
1. 点击已有 child + transition 的 hotspot。
2. 立即播放 transition。
3. 播放完进入 child。
```

transition 失败 fallback：

```text
1. 模拟 Kling 失败或使用无 key 环境。
2. 后端写入 fallback_css transition。
3. 前端播放 CSS fallback，不硬切。
```

### 7.6 预生成 QA

生成 root 后不点击：

```text
1. root ready 展示。
2. session.openFlipbookStatus 进入 prefetching。
3. layer-demo-jobs.json 出现多个 detail_image jobs。
4. root hotspots 的 drill.state 逐步变 queued/generating_child/ready。
5. 前端每 8s 刷新 session 后状态更新。
```

点击已预生成 ready 的热点：

```text
1. 不重新创建 detail_image job。
2. 如果 transition missing，创建/等待 transition。
3. 播放 transition 后进入 child。
```

## 8. 风险与处理

### 8.1 预生成会增加成本

风险：

```text
root 一生成就为多个热点生成 detail，会增加图片生成成本和队列占用。
```

处理：

```text
1. 默认 limit 先设 2 或 3，再根据体验调到 4。
2. 用 env 控制开关。
3. 失败不自动无限重试。
```

建议配置：

```text
LAYER_DEMO_PREFETCH_FIRST_LAYER_ENABLED=true
LAYER_DEMO_PREFETCH_FIRST_LAYER_LIMIT=3
```

### 8.2 等 transition 会让首次点击等待更久

风险：

```text
以前 detail ready 就切页，现在要等 transition，感知等待时间变长。
```

处理：

```text
1. 文案明确展示“细节页已生成，正在生成转场动画”。
2. fallback transition 必须可靠。
3. 后续可考虑预生成 transition。
```

### 8.3 多 job poll 状态复杂

风险：

```text
多个后台 job 同时刷新 session，前端全局 poll token 会互相取消。
```

处理：

```text
1. 第 1 阶段只处理主动 job。
2. 预生成阶段改成 session-level refresh，而不是每个 job 都单独 poll。
3. 用户主动进入才 poll 当前导航相关 job。
```

### 8.4 标签布局算法可能出现局部回退

风险：

```text
修 globe 可能影响其它对象标签布局。
```

处理：

```text
1. 保留简单候选策略，不引入复杂全局优化。
2. 加强 scoring，而不是一次性重写成约束求解器。
3. 每次改完用同一教室图做回归截图。
```

## 9. 建议最终文件改动列表

第一阶段：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
```

第二阶段：

```text
src/server/services/layer-demo-async-workflow.ts
src/server/services/layer-demo-session-service.ts
src/server/services/layer-demo-job-store.ts
types/layer-demo.ts
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
```

如果需要新增专门的 prefetch API，可选：

```text
app/api/layer-demo/prefetch/route.ts
```

但第一版不建议新增 API，直接在 root job ready 后后台触发即可。

## 10. 最小可交付定义

完成后应满足：

```text
1. /api/layer-demo/task/status 不再高频刷新，最小间隔 8 秒。
2. 点击进入 detail 时，不再出现 root 直接硬切到 detail 的体验。
3. 一个 hotspot 生成中，其它已 ready hotspot 仍可进入。
4. 标签尖尖与连接线对准当前物体，globe 不再明显歪。
5. root 生成后自动后台生成至少 2 个第一层 detail 图片。
```

其中第 5 点如果考虑成本，可以先用 env 开关控制，但默认 `/layer-demo` demo 体验应开启。

## 11. 推荐实施顺序清单

- [ ] 改 `task/status` 轮询到 8 秒。
- [ ] 新增“等待 transition 再导航”的前端 helper。
- [ ] 修改 detail job ready 后的分支，不再直接 `applySessionNode()`。
- [ ] 修改 cached child 无 transition 时的行为，补 transition 而不是硬切。
- [ ] 把 `drillBusy` 从全局布尔改成热点级判断。
- [ ] 修改按钮 loading/disabled 文案，按 `hotspot.drill.state` 展示。
- [ ] 改标签 anchor/pointer 计算，clamp 后重算尖尖位置。
- [ ] 加 contour-aware target point。
- [ ] 扩展标签候选位置和遮挡评分。
- [ ] 新增 first-layer prefetch runner。
- [ ] root job ready 后启动 prefetch。
- [ ] session-level 8 秒 refresh 预生成状态。
- [ ] 完成本地 QA 和截图验证。

