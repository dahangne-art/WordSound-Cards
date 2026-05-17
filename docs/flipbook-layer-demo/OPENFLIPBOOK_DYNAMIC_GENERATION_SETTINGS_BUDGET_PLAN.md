# OpenFlipbook 动态生成设置、预算和扣费实施方案

本文档描述 `/layer-demo` 动态图解书生成设置的完整落地方案，重点解决四件事：

1. 用户可以选择页面是否生成动效。
2. 用户可以选择跳转是否生成转场视频。
3. 用户可以选择是否提前预生成后续层级。
4. 页面数、视频数、预算、扣费和生成进度都要展示清楚。

核心前提：

```text
生成多少页面、多少视频，在一开始无法精确知道。

必须先生成当前页，完成热点识别和分割以后，才能知道这一页可以点哪些物品，
也才能知道下一层需要生成多少页面、多少跳转视频、多少页面动效。
```

因此这个功能不能做成“一开始报一个固定总价，然后直接扣费”。正确的产品形态是：

```text
用户设置预算上限
  -> 系统先生成首页
  -> 识别热点后更新预计任务数
  -> 按用户设置继续预生成
  -> 每个任务成功后才扣费
  -> 失败、取消、未开始的任务不扣费
  -> 超出预算上限时暂停，让用户确认是否继续
```

## 1. 当前工程基础

### 1.1 相关页面和组件

当前 OpenFlipbook 页面：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-mobile-word-sheet.tsx
```

可以参考的单词卡片生成页 UI：

```text
components/workbench.tsx
components/generation/batch-summary-bar.tsx
components/generation/batch-generation-card.tsx
components/generation/batch-result-panel.tsx
components/generation/generation-variant-panel.tsx
```

单词卡片页已经有几个值得复用的体验：

1. 移动端折叠的“生成设置”卡片。
2. 桌面端紧凑的设置控件。
3. 当前余额、预计 credits、余额不足提示。
4. 生成确认弹框。
5. 生成中状态和失败退回 credits 的用户语言。

OpenFlipbook 的设置 UI 应该延续这个风格，但不要直接照搬单词卡片的“风格、比例、候选图数量”。这里的设置重点是：

```text
页面动效
跳转视频
提前生成层级
预算上限
```

### 1.2 现有价格常量

价格定义在：

```text
lib/pricing.ts
src/server/config/business.ts
```

当前常量：

```ts
export const LAYER_DEMO_IMAGE_COST_CREDITS = 8
export const LAYER_DEMO_VIDEO_COST_CREDITS = 50
export const CREDIT_UNIT_PRICE_FEN = 10
```

展示时可以换算为：

```text
1 credit = 0.10 元
图片任务 8 credits = 0.80 元
视频任务 50 credits = 5.00 元
```

注意：产品 UI 里优先展示 credits，人民币换算只作为辅助说明，不要让界面像账单页。

### 1.3 现有任务类型

类型定义在：

```text
types/layer-demo.ts
```

当前 `LayerDemoJobType`：

```ts
export type LayerDemoJobType =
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

当前只有这些任务真正收费：

```text
root_image       8 credits
detail_image     8 credits
loop_video       50 credits
transition_video 50 credits
```

这些任务是辅助任务，不直接收费：

```text
motion_plan
loop_tail_image
loop_track
loop_quality
track_video
```

### 1.4 现有异步链路

主要服务：

```text
src/server/services/layer-demo-async-workflow.ts
src/server/services/layer-demo-job-store.ts
src/server/services/layer-demo-session-service.ts
src/server/services/layer-demo-billing-service.ts
```

当前入口：

```text
POST /api/layer-demo/session/create
POST /api/layer-demo/drill
GET  /api/layer-demo/task/status
```

当前 `session/create` 流程：

```text
createLayerDemoSessionAsync()
  -> 创建 session placeholder
  -> 创建 root_image job
  -> API 里扣 root_image credits
  -> after() runLayerDemoRootJob()
```

当前 `runLayerDemoRootJob()`：

```text
root_image running
  -> generateLayerDemoPage()
  -> 写入 root node
  -> queue motion_plan
  -> root_image ready
  -> runLayerDemoFirstLayerPrefetch()
  -> run loop job chain
```

当前 `runLayerDemoFirstLayerPrefetch()` 已经存在，但它是环境变量驱动：

```text
LAYER_DEMO_PREFETCH_FIRST_LAYER_ENABLED
LAYER_DEMO_PREFETCH_FIRST_LAYER_LIMIT
LAYER_DEMO_PREFETCH_FIRST_LAYER_TRANSITIONS
LAYER_DEMO_PREFETCH_TRANSITION_LIMIT
```

这次要改成用户设置驱动，而不是只靠环境变量。

## 2. 产品原则

### 2.1 预算不是最终扣费

用户看到的“预计消耗”必须明确是预算，不是最终扣费。

推荐文案：

```text
这是预算上限，不是最终扣费。系统只会对成功生成的页面和视频扣费。
```

### 2.2 一开始不能假装知道全部页面数

一开始只能确定：

```text
首页图片：1 个
首页动效：取决于页面动效设置
后续页面：需要首页生成后识别可点击物品
跳转视频：需要知道热点和子页面后才能确定
```

不要在首页还没生成时展示“预计 111 个页面”这种假精确数字。

可以展示：

```text
首页确定生成 1 页
后续页面将在识别可点击物品后更新
预算上限 500 credits
```

### 2.3 成功才扣费

用户明确要求：

```text
生成成功了扣费，没有成功不扣费。
```

因此目标态 billing 应该是：

```text
任务创建：不扣费，只记录预计 costCredits
任务执行前：检查余额和预算是否允许
任务成功后：扣费并标记 charged
任务失败：标记 failed，不扣费
任务取消：未开始的任务不扣费
```

当前代码里部分链路是“先扣费，失败后 refund”，例如：

```text
app/api/layer-demo/session/create/route.ts
src/server/services/layer-demo-async-workflow.ts
```

这和目标态不完全一致。后续实现必须把 Layer Demo 的收费点改为“ready 后扣费”，或者至少在 UI 和账务上保证用户最终看到的是“失败未扣费”。

### 2.4 超预算暂停

预生成 2 层、3 层时，任务数量可能快速膨胀。必须用预算上限控制。

规则：

```text
如果下一批任务会超过预算上限，不继续创建任务。
页面显示“发现更多可点击物品，继续生成需要提高预算”。
用户确认后才继续。
```

### 2.5 页面可用和视频增强分离

图片页成功以后，用户就应该能看这个页面。

视频失败不应该让图片页不可用：

```text
detail_image 成功，transition_video 失败：可以进入详情页，但没有转场视频。
detail_image 成功，loop_video 失败：可以看静态页，但没有页面动效。
```

扣费也要分离：

```text
图片成功，只扣图片。
视频失败，不扣视频。
```

## 3. 推荐默认设置

默认值应该控制成本，同时让体验足够好。

```ts
const DEFAULT_LAYER_DEMO_GENERATION_SETTINGS = {
  pageMotionMode: "root_only",
  transitionVideoMode: "on_click",
  pregenerationDepth: 2,
  budgetCapCredits: 200,
  stopWhenBudgetExceeded: true,
}
```

解释：

```text
页面动效：默认仅首页
  首页一打开就有动态效果，用户感知强，成本可控。

跳转视频：默认点击时生成
  不提前为所有热点生成视频，避免成本暴涨。

提前生成：默认 2 层
  首页生成后，自动生成第一批可点击物品的详情页。
  用户点击时更快，但不会默认扩到 3 层。

预算上限：默认 200 credits
  足够覆盖首页、若干详情页和少量视频，又不会默默消耗过多。
```

3 层要放进高级设置，并且二次确认：

```text
预生成 3 层可能快速增加页面数量。系统会在超出预算前暂停，但生成过程可能更久。
```

## 4. UI 方案

### 4.1 整体布局

`/layer-demo` 的主结构建议变成：

```text
顶部输入区
  -> Prompt textarea
  -> 生成按钮
  -> 移动端生成设置折叠入口

主体区域
  -> 左侧或上方：OpenFlipbook 画布
  -> 右侧或下方：生成设置 / 预算 / 进度面板

生成后
  -> 保留设置摘要
  -> 预算卡片切换成进度和账单摘要
```

桌面端：

```text
画布占主要宽度，设置卡片放右侧，宽度 320-380px。
```

移动端：

```text
设置卡片折叠在输入框下面。
生成中时，进度卡片放画布上方或下方，不遮挡主要互动区域。
```

### 4.2 设置卡片内容

新增组件：

```text
components/layer-demo/layer-demo-generation-settings.tsx
```

组件职责：

```text
展示和修改页面动效、跳转视频、预生成层级、预算上限。
不负责调用 API。
不负责计算复杂预算。
只接收 preview 数据并显示。
```

建议 props：

```ts
type LayerDemoGenerationSettingsProps = {
  value: LayerDemoGenerationSettings
  disabled?: boolean
  budgetPreview: LayerDemoBudgetPreview
  balance: number
  signedIn: boolean
  onChange: (next: LayerDemoGenerationSettings) => void
}
```

设置卡片视觉：

```text
圆角 16-20px
白色或轻微半透明背景
边框使用 #d8ebf4 或项目现有 border
图标使用 lucide-react
控件使用 segmented button 或 Tabs
预算数字使用 tabular-nums
```

不要做成大面积说明文字。说明文字只放在预算卡片和 tooltip 里。

### 4.3 页面动效控件

用户选项：

```text
关闭
仅首页
已生成页面都生成
```

类型：

```ts
export type LayerDemoPageMotionMode =
  | "off"
  | "root_only"
  | "all_generated"
```

UI 文案：

```text
页面动效
关闭
仅首页
每页
```

辅助说明：

```text
页面动效会让当前页有轻微动态效果。每个成功视频消耗 50 credits。
```

行为：

```text
off:
  不创建 loop_video 链路。

root_only:
  root 生成后只为 root 创建页面动效。
  子页面不自动生成 loop_video。

all_generated:
  每个成功生成的页面都创建页面动效。
  只有 loop_video 成功才扣 50 credits。
```

工程落点：

```text
src/server/services/layer-demo-async-workflow.ts

queueLayerDemoMotionPlanJob()
queueLayerDemoLoopTailJob()
queueLayerDemoLoopVideoJob()
```

当前 `layerDemoLoopVideoEnabled()` 是环境变量控制。新逻辑应该变成：

```text
环境变量决定功能是否总开关可用。
用户设置决定当前 session 是否创建页面动效任务。
```

### 4.4 跳转视频控件

用户选项：

```text
关闭
点击时生成
提前生成
```

类型：

```ts
export type LayerDemoTransitionVideoMode =
  | "off"
  | "on_click"
  | "prefetch"
```

UI 文案：

```text
跳转视频
关闭
点击时
提前
```

辅助说明：

```text
跳转视频会让点击物品进入详情时有转场动画。每个成功视频消耗 50 credits。
```

行为：

```text
off:
  点击可直接进入详情页。
  不创建 transition_video。

on_click:
  子页面已经生成时，用户点击后再创建 transition_video。
  如果转场还没好，显示该物品自己的转场 loading。

prefetch:
  子页面生成成功后，自动为父子节点创建 transition_video。
  受预算上限限制。
```

工程落点：

```text
createLayerDemoDrillAsync()
runLayerDemoDrillJob()
runLayerDemoTransitionJob()
ensureLayerDemoTransitionJob()
runLayerDemoFirstLayerPrefetch()
```

当前点击时默认传：

```ts
options: {
  generateTransition: true,
  trackTransition: true,
}
```

后续要由 `transitionVideoMode` 决定：

```text
off       -> generateTransition: false
on_click  -> 点击时 generateTransition: true
prefetch  -> 预生成阶段也 generateTransition: true
```

### 4.5 提前生成层级控件

用户选项：

```text
只生成当前页
预生成 2 层
预生成 3 层
```

类型：

```ts
export type LayerDemoPregenerationDepth = 1 | 2 | 3
```

语义：

```text
1:
  只生成 root。
  用户点击热点时才生成 child。

2:
  root 生成并识别热点后，自动生成 root 热点对应的 child 页面。

3:
  root 的 child 页面生成后，再识别 child 页热点，并继续生成 grandchild 页面。
```

注意层级命名：

```text
root 是第 1 层。
root 里面 10 个可点击物品，对应第 2 层最多 10 页。
如果第 2 层每页又有 10 个可点击物品，第 3 层最多 100 页。
```

UI 辅助说明：

```text
页面数量需要先识别当前页物品后才能更新。系统会在超出预算前暂停。
```

3 层确认文案：

```text
预生成 3 层可能产生大量页面和视频。系统会按预算上限暂停，但生成时间和预算波动会明显增加。
```

### 4.6 预算卡片

新增组件：

```text
components/layer-demo/layer-demo-budget-card.tsx
```

预算卡片在未生成前显示：

```text
预算上限
200 credits

已确定
首页 1 页

待识别
生成首页后更新可点击物品数量

扣费规则
成功才扣费，失败不扣费

当前余额
xxx credits
```

root 生成后显示：

```text
发现 10 个可点击物品
第 2 层预计最多 10 页
跳转视频按当前设置：点击时生成
页面动效按当前设置：仅首页

当前已知预算
88 credits

实际已扣
8 credits
```

预算超过余额时：

```text
余额不足
当前预算上限 200 credits，余额 120 credits
可以降低预算或先充值
```

预算卡片必须强调：

```text
预算上限不是最终扣费。
```

### 4.7 生成确认弹框

复用现有：

```text
components/ui/alert-dialog
```

新增组件：

```text
components/layer-demo/layer-demo-generation-confirm-dialog.tsx
```

确认弹框标题：

```text
确认生成动态图解书
```

正文推荐：

```text
系统会先生成首页并识别可点击物品，识别后按你的设置继续预生成后续页面。
当前显示的是预算上限，不是最终扣费。
只有成功完成的图片和视频会扣费，失败、取消、未开始的任务不扣费。
如果识别到更多物品导致预算不足，系统会暂停并让你确认是否继续。
```

按钮：

```text
取消
开始生成
```

如果用户选择 3 层，弹框里额外显示：

```text
你选择了预生成 3 层。第 3 层数量可能明显增加，建议设置预算上限。
```

### 4.8 生成中进度面板

新增组件：

```text
components/layer-demo/layer-demo-generation-progress.tsx
components/layer-demo/layer-demo-job-row.tsx
```

进度面板显示：

```text
当前阶段
正在识别可点击物品

页面
3 / 11

页面动效
1 / 2

跳转视频
0 / 0

已扣费
24 credits

预算剩余
176 credits

失败未扣费
1 个任务
```

进度不要在未知阶段造假。

首页还没有识别热点时：

```text
正在生成首页
正在识别可点击物品
后续页面数量将在识别完成后更新
```

root ready 后：

```text
发现 10 个可点击物品
正在预生成第 2 层页面 3 / 10
```

3 层时：

```text
第 2 层已有 4 页完成识别
已发现第 3 层候选 21 个
正在按预算继续生成
```

### 4.9 任务行状态

任务行建议显示：

```text
首页图片       已完成     8 credits
页面动效       生成中     50 credits
backpack 详情  排队中     8 credits
backpack 转场  未开始     50 credits
security 详情  失败       未扣费
```

状态映射：

```text
queued    排队中
running   生成中
ready     已完成
failed    失败，未扣费
skipped   已跳过
paused    已暂停
```

如果保留旧的“先扣后退”过渡实现，失败任务文案必须显示：

```text
失败，已退回
```

但目标态文案应该是：

```text
失败，未扣费
```

## 5. 数据结构设计

### 5.1 新增生成设置类型

文件：

```text
types/layer-demo.ts
```

新增：

```ts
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
```

### 5.2 Session 上保存设置

扩展：

```ts
export type LayerDemoFlipbookSession = {
  ...
  generationSettings?: LayerDemoGenerationSettings
  budget?: LayerDemoBudgetSnapshot
}
```

原因：

```text
1. 任务是异步执行，不能只依赖前端 state。
2. 用户刷新页面后，设置和预算仍要可恢复。
3. 后台 prefetch 必须知道当前 session 的生成策略。
```

### 5.3 预算快照类型

新增：

```ts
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
```

预算快照可以由服务端实时计算，不一定要每次完整持久化。建议：

```text
settings 持久化在 session。
jobs 持久化在 layer-demo-jobs.json。
budget snapshot 可以每次 task/status 动态计算并返回。
必要时再把最近一次 budget 写入 session，方便刷新后立刻展示。
```

### 5.4 请求类型扩展

修改：

```ts
export type LayerDemoSessionCreateRequest = {
  prompt: string
  generationSettings?: LayerDemoGenerationSettings
}
```

修改：

```ts
export type LayerDemoSessionCreateResponse = {
  ...
  settings: LayerDemoGenerationSettings
  budget: LayerDemoBudgetSnapshot
}
```

修改：

```ts
export type LayerDemoTaskStatusResponse = {
  ...
  jobs?: Record<string, LayerDemoJob>
  budget?: LayerDemoBudgetSnapshot
}
```

`jobs` 是否全量返回可以按大小控制：

```text
小 session：直接返回所有 jobs。
大 session：返回 summary + active jobs + failed jobs + 当前页面相关 jobs。
```

第一版可以先全量返回，因为 layer demo 的 job JSON 已经按 session 存储。

## 6. 预算计算规则

### 6.1 单价函数

已有：

```text
src/server/services/layer-demo-billing-service.ts
getLayerDemoJobCostCredits(type)
```

建议新增预算服务：

```text
src/server/services/layer-demo-budget-service.ts
```

职责：

```text
根据 session、jobs、settings 计算：
1. 已知任务数
2. 已知预算
3. 已扣费
4. 失败未扣费
5. 预算剩余
6. 是否需要暂停
```

### 6.2 首页生成前的预算

首页未生成时，只能确定：

```text
root_image: 1 * 8 credits
root loop_video: 如果 pageMotionMode 是 root_only 或 all_generated，则 1 * 50 credits
```

如果默认 `pageMotionMode = root_only`：

```text
已知预算 = 8 + 50 = 58 credits
```

如果页面动效关闭：

```text
已知预算 = 8 credits
```

不要把第 2 层算进去，因为 hotspots 还未知。

UI 展示：

```text
首页 1 页已确定
后续页面将在首页识别完成后更新
```

### 6.3 root ready 后的预算

root 生成后：

```ts
const firstLayerCount = rootNode.hotspots.length
```

如果 `pregenerationDepth = 1`：

```text
不预生成 child。
预算只包括首页和已选择的首页动效。
```

如果 `pregenerationDepth >= 2`：

```text
第 2 层 detail_image = firstLayerCount * 8 credits
```

如果 `transitionVideoMode = prefetch`：

```text
第 2 层 transition_video = firstLayerCount * 50 credits
```

如果 `pageMotionMode = all_generated`：

```text
第 2 层 loop_video = firstLayerCount * 50 credits
```

如果默认设置：

```text
pageMotionMode = root_only
transitionVideoMode = on_click
pregenerationDepth = 2
```

root 有 10 个热点时：

```text
首页图片 1 * 8 = 8
首页动效 1 * 50 = 50
第 2 层图片 10 * 8 = 80
跳转视频点击时生成，不计入预生成预算
第 2 层页面动效关闭，不计入

当前已知预算 = 138 credits
```

### 6.4 第 3 层预算

第 3 层必须等第 2 层页面逐个生成并完成热点识别。

假设 root 有 10 个热点：

```text
第 2 层开始时只知道最多 10 页。
第 2 层第 1 页生成后，发现 4 个热点，则第 3 层候选增加 4 页。
第 2 层第 2 页生成后，发现 6 个热点，则第 3 层候选增加到 10 页。
```

所以第 3 层预算是动态增长的：

```text
第 3 层已知候选数 = 已完成识别的第 2 层页面热点数之和
```

UI 不能写：

```text
第 3 层预计 100 页
```

除非这是“理论上限”且明确标注。

推荐写法：

```text
第 3 层正在随第 2 层识别结果更新
已发现 21 个候选页面
```

### 6.5 预算上限检查

每次创建收费任务前检查：

```ts
nextEstimatedKnownCredits <= budgetCapCredits
```

其中：

```text
nextEstimatedKnownCredits =
  已扣费
  + 已创建未完成收费任务的 cost
  + 本次准备创建的收费任务 cost
```

如果超过：

```text
不创建任务。
写入 paused 状态。
返回 budget warning。
前端显示“预算不足以继续预生成”。
```

### 6.6 余额检查

余额检查和预算上限是两件事：

```text
预算上限：用户愿意最多花多少。
账户余额：用户现在有多少 credits。
```

创建收费任务前需要同时满足：

```text
预算允许
余额看起来足够
```

如果采用“成功后扣费”，存在一个边界情况：

```text
任务开始前余额足够。
任务运行过程中用户在其它地方消耗了 credits。
任务成功后扣费时余额不足。
```

第一版处理建议：

```text
任务成功但扣费失败时，标记 ready_unpaid。
生成结果暂不对用户解锁，前端提示充值后解锁。
```

如果要彻底避免这个边界，后续需要做钱包冻结额度：

```text
availableCredits
reservedCredits
```

但这会涉及数据库 schema 和钱包服务变更，不建议放在第一版。

## 7. 扣费设计

### 7.1 目标态状态机

每个收费 job 的 billing 推荐状态：

```text
pending
  -> charged
  -> refunded

pending
  -> failed_uncharged

pending
  -> ready_unpaid
  -> charged
```

当前类型里 `billing` 是：

```ts
billing?: {
  userId: number
  costCredits: number
  chargedAt: string
  ledgerNo?: string
  refundedAt?: string
  refundLedgerNo?: string
}
```

建议扩展为：

```ts
billing?: {
  userId: number
  costCredits: number
  policy: "charge_on_success"
  status:
    | "pending"
    | "charged"
    | "failed_uncharged"
    | "ready_unpaid"
    | "refunded"
  chargedAt?: string
  ledgerNo?: string
  refundedAt?: string
  refundLedgerNo?: string
  chargeError?: string
}
```

兼容旧数据：

```text
如果 billing.chargedAt 存在但 billing.status 不存在，视为 charged。
```

### 7.2 新增 billing helper

文件：

```text
src/server/services/layer-demo-billing-service.ts
```

新增函数：

```ts
export async function prepareLayerDemoJobBilling(input: {
  userId: number
  sessionId: string
  jobId: string
  jobType: LayerDemoJobType
})
```

作用：

```text
创建 job 后写入 billing pending。
不扣费。
```

新增函数：

```ts
export async function chargeLayerDemoJobOnSuccess(input: {
  userId: number
  sessionId: string
  jobId: string
  jobType: LayerDemoJobType
  remark: string
})
```

作用：

```text
1. 读取 job。
2. 如果已 charged，直接返回，保证幂等。
3. 如果 job 不是 ready，不允许扣费。
4. 检查余额。
5. applyWalletChange(... layer_demo_consume ...)
6. 更新 billing.status = charged。
```

新增函数：

```ts
export async function markLayerDemoJobFailedUncharged(input: {
  sessionId: string
  jobId: string
  reason: string
})
```

作用：

```text
任务失败后标记 failed_uncharged。
不调用 refund。
```

### 7.3 现有扣费点改造

需要修改的地方：

```text
app/api/layer-demo/session/create/route.ts
src/server/services/layer-demo-async-workflow.ts
```

当前 `session/create` 里会立刻：

```ts
await chargeLayerDemoJob({
  userId: user.id,
  sessionId: result.sessionId,
  jobId: result.rootJobId,
  jobType: "root_image",
  ...
})
```

目标态改为：

```text
创建 root job 后只 prepare billing。
runLayerDemoRootJob 成功 mark ready 后，再 chargeLayerDemoJobOnSuccess。
```

当前 `createPrefetchDetailJob()`、`createLayerDemoDrillAsync()`、`ensureLayerDemoTransitionJob()`、`queueLayerDemoLoopVideoJob()` 都有类似“创建时扣费”的逻辑。

目标态：

```text
创建 job 时 prepare billing。
job runner 成功后 charge。
job runner 失败后 failed_uncharged。
```

### 7.4 过渡方案

如果要非常快上线 UI，可以分两步：

第一步：

```text
保留当前先扣费失败退回。
UI 文案写“失败自动退回 credits”。
预算和进度先做清楚。
```

第二步：

```text
把扣费改成 charge_on_success。
UI 文案改为“失败不扣费”。
```

但是用户已经明确希望“成功扣费，没有成功不扣费”，所以正式上线前应完成第二步。

## 8. 预生成调度设计

### 8.1 新增 planner 服务

建议新增：

```text
src/server/services/layer-demo-generation-planner.ts
```

职责：

```text
根据 session、settings、budget、jobs 决定下一批应该创建哪些任务。
```

核心函数：

```ts
export async function planNextLayerDemoGenerationJobs(input: {
  userId: number
  sessionId: string
  trigger:
    | "root_ready"
    | "detail_ready"
    | "manual_continue"
    | "settings_changed"
})
```

返回：

```ts
type LayerDemoGenerationPlanResult = {
  createdJobs: LayerDemoJob[]
  paused: boolean
  pauseReason?: "budget_exceeded" | "balance_insufficient" | "max_depth_reached"
  budget: LayerDemoBudgetSnapshot
}
```

### 8.2 root ready 后

当 root 生成成功：

```text
1. 计算 root.hotspots.length。
2. 如果 pregenerationDepth >= 2，创建 detail_image jobs。
3. 如果 pageMotionMode 允许 root 动效，创建 root loop chain。
4. 如果 transitionVideoMode = prefetch，等 child ready 后创建 transition_video。
5. 每创建一个收费任务前检查预算。
```

当前 `runLayerDemoRootJob()` 里已经调用：

```ts
runLayerDemoFirstLayerPrefetch()
```

建议替换为：

```ts
await planNextLayerDemoGenerationJobs({
  userId: input.userId,
  sessionId: input.sessionId,
  trigger: "root_ready",
})
```

### 8.3 detail ready 后

当某个 detail_image 成功后：

```text
1. 如果 pageMotionMode = all_generated，为该 child 创建 loop chain。
2. 如果 transitionVideoMode = prefetch，为 parent -> child 创建 transition_video。
3. 如果 pregenerationDepth > child.depth + 1，继续为 child.hotspots 创建下一层 detail_image。
4. 如果预算不足，暂停。
```

当前 `runLayerDemoDrillJob()` 成功后会直接创建 transition 和 loop。

后续应该改成：

```text
detail_image 只负责生成 child 页面。
后续增强和下一层扩展交给 planner。
```

这样逻辑更清楚：

```text
runner 负责完成一个 job。
planner 负责决定后续创建哪些 job。
```

### 8.4 队列执行方式

当前使用：

```text
after()
runOpenFlipbookQueued()
```

第一版可以继续使用，不引入新依赖。

但是要避免一次性创建 100 个 `after()` 任务导致压力过大。

建议增加并发限制：

```text
每次 planner 最多创建 N 个新 detail jobs。
默认 N = 3 或 5。
生成完成后再由下一轮 status / runner 触发 planner。
```

环境变量：

```text
LAYER_DEMO_PREFETCH_BATCH_SIZE=3
LAYER_DEMO_PREFETCH_MAX_ACTIVE_IMAGE_JOBS=3
LAYER_DEMO_PREFETCH_MAX_ACTIVE_VIDEO_JOBS=1
```

即使用户预算允许，也不要一次性开太多视频任务。

### 8.5 3 层扩展策略

3 层不能一次性展开。

正确流程：

```text
root ready
  -> 创建第 2 层 detail jobs

第 2 层某页 ready
  -> 识别出该页 hotspots
  -> 如果用户选择 3 层，创建该页 hotspots 对应的第 3 层 detail jobs
  -> 每次创建前检查预算
```

不要尝试在 root ready 时预测第 3 层总数。

## 9. 进度计算设计

### 9.1 不确定阶段

首页生成中：

```text
knownUnits = 1 或 2
unknownDiscovery = true
```

UI 显示：

```text
正在生成首页
正在识别可点击物品
后续页面数量待更新
```

不要显示：

```text
总进度 8%
```

因为总量未知。

### 9.2 已知任务进度

当 root ready 后：

```ts
const pageProgress =
  readyDetailImageJobs / knownDetailImageJobs

const loopVideoProgress =
  readyLoopVideoJobs / knownLoopVideoJobs

const transitionProgress =
  readyTransitionVideoJobs / knownTransitionVideoJobs
```

总进度：

```ts
const knownProgress =
  completedKnownUnits / knownUnits
```

其中 knownUnits 包括：

```text
已创建任务
已计划但因为队列限制暂未创建、但已经知道目标的任务
```

不包括：

```text
尚未识别出来的第 3 层未知页面
```

### 9.3 按 credits 展示

除了任务数量，还要展示 credits：

```text
已扣费
已知预算
预算剩余
失败未扣费
```

计算：

```ts
chargedCredits = sum(job.billing.status === "charged" ? job.billing.costCredits : 0)

pendingChargeCredits = sum(
  chargeable job is queued/running/ready_unpaid
    ? job.billing.costCredits
    : 0
)

failedUnchargedCredits = sum(
  chargeable job failed and not charged
    ? job.billing.costCredits
    : 0
)

remainingBudgetCredits = budgetCapCredits - chargedCredits - pendingChargeCredits
```

### 9.4 任务状态优先级

同一个物品可能有多个任务：

```text
detail_image
transition_video
loop_video
```

热点上展示状态时优先级：

```text
detail_image running -> 详情页生成中
detail_image ready + transition running -> 转场生成中
detail_image ready + transition ready -> 可进入
detail_image failed -> 生成失败，可重试
```

不要因为某个物品在生成，锁死其它物品。

## 10. API 设计

### 10.1 创建 session

接口：

```text
POST /api/layer-demo/session/create
```

请求：

```json
{
  "prompt": "机场安检英语场景",
  "generationSettings": {
    "pageMotionMode": "root_only",
    "transitionVideoMode": "on_click",
    "pregenerationDepth": 2,
    "budgetCapCredits": 200,
    "stopWhenBudgetExceeded": true
  }
}
```

响应：

```json
{
  "sessionId": "lds_xxx",
  "rootNodeId": "ld_xxx",
  "rootJobId": "ldj_xxx",
  "ready": false,
  "status": "queued",
  "settings": {
    "pageMotionMode": "root_only",
    "transitionVideoMode": "on_click",
    "pregenerationDepth": 2,
    "budgetCapCredits": 200,
    "stopWhenBudgetExceeded": true
  },
  "budget": {
    "capCredits": 200,
    "estimatedKnownCredits": 58,
    "chargedCredits": 0,
    "pendingChargeCredits": 8,
    "remainingBudgetCredits": 192
  }
}
```

### 10.2 查询状态

接口：

```text
GET /api/layer-demo/task/status?sessionId=xxx
GET /api/layer-demo/task/status?sessionId=xxx&jobId=xxx
```

响应增加：

```json
{
  "session": {},
  "job": {},
  "jobs": {},
  "budget": {},
  "ready": false
}
```

前端依赖这个接口刷新：

```text
当前任务消息
整体预算
任务列表
当前页面热点状态
是否暂停
```

### 10.3 继续生成

新增接口：

```text
POST /api/layer-demo/session/continue
```

用途：

```text
当预算不足或用户提高预算后，继续创建后续预生成任务。
```

请求：

```json
{
  "sessionId": "lds_xxx",
  "budgetCapCredits": 500
}
```

响应：

```json
{
  "session": {},
  "budget": {},
  "createdJobs": [],
  "paused": false
}
```

### 10.4 更新设置

第一版可以不做生成中的设置修改。

如果要做，新增：

```text
POST /api/layer-demo/session/settings
```

规则：

```text
已完成任务不撤销。
未开始任务可以按新设置跳过。
已经 running 的任务不取消。
预算上限可以提高。
预算上限降低时，只影响后续任务。
```

为了快速推进，建议第一版只允许：

```text
生成前修改设置。
生成中只允许提高预算继续。
```

## 11. 前端接入步骤

### 11.1 增加本地 state

文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

新增：

```ts
const [generationSettings, setGenerationSettings] =
  useState<LayerDemoGenerationSettings>(DEFAULT_LAYER_DEMO_GENERATION_SETTINGS)

const [budgetSnapshot, setBudgetSnapshot] =
  useState<LayerDemoBudgetSnapshot | null>(null)

const [generationConfirmOpen, setGenerationConfirmOpen] = useState(false)
```

### 11.2 生成按钮改成先打开确认框

当前：

```ts
onSubmit -> generate()
```

改成：

```text
onSubmit -> validate prompt/settings -> open confirm dialog
confirm -> generate()
```

`generate()` 请求体增加：

```ts
body: JSON.stringify({
  prompt: trimmedPrompt,
  generationSettings,
})
```

### 11.3 状态轮询合并 budget

当前 `pollJob()` 里已经读取：

```ts
LayerDemoTaskStatusResponse
```

新增：

```ts
if (data.budget) {
  setBudgetSnapshot(data.budget)
}
```

session 级轮询也要更新 budget。

### 11.4 UI 插入位置

推荐在 `LayerDemoWorkbench` 里拆出三块：

```tsx
<LayerDemoGenerationSettings
  value={generationSettings}
  disabled={rootBusy || transitionPlaying}
  budgetPreview={budgetPreview}
  balance={balance}
  signedIn={!!user}
  onChange={setGenerationSettings}
/>

<LayerDemoBudgetCard
  settings={generationSettings}
  budget={budgetSnapshot ?? initialBudgetPreview}
  balance={balance}
/>

<LayerDemoGenerationProgress
  session={session}
  jobs={jobs}
  budget={budgetSnapshot}
  stage={stage}
/>
```

`balance` 和 `user` 可以参考：

```text
lib/auth-context.tsx
components/workbench.tsx
```

当前 `LayerDemoWorkbench` 是否已经接入 auth 需要实现时确认。如果还没有，需要引入：

```ts
import { useAuth } from "@/lib/auth-context"
```

### 11.5 移动端处理

移动端设置不要常驻占屏。

使用类似单词卡片页的：

```text
Collapsible
CollapsibleTrigger
CollapsibleContent
```

入口文案：

```text
生成设置
预生成 2 层 · 首页动效 · 点击时转场
```

生成中折叠入口文案：

```text
生成进度
页面 3/10 · 已扣 24 credits
```

## 12. 后端接入步骤

### 12.1 类型和默认值

修改：

```text
types/layer-demo.ts
```

新增：

```text
LayerDemoGenerationSettings
LayerDemoBudgetSnapshot
LayerDemoBudgetUnit
```

新增默认值文件，建议：

```text
src/server/services/layer-demo-generation-settings.ts
```

包含：

```ts
export const DEFAULT_LAYER_DEMO_GENERATION_SETTINGS = ...

export function normalizeLayerDemoGenerationSettings(input: unknown) {
  ...
}
```

前端也需要默认值。可以把纯类型和默认值放在：

```text
lib/layer-demo-generation-settings.ts
```

如果需要服务端读取，确保不要引入 client-only 代码。

### 12.2 session/create 保存设置

修改：

```text
app/api/layer-demo/session/create/route.ts
src/server/services/layer-demo-async-workflow.ts
```

`createLayerDemoSessionAsync()` 接收：

```ts
generationSettings?: unknown
```

然后：

```text
normalize settings
写入 session.generationSettings
创建 root_image job
prepare billing pending
返回 initial budget
```

### 12.3 task/status 返回预算

修改：

```text
app/api/layer-demo/task/status/route.ts
src/server/services/layer-demo-async-workflow.ts
```

在 `getLayerDemoJobStatus()` 里：

```ts
const budget = await getLayerDemoBudgetSnapshot({
  userId,
  session,
  jobs,
})
```

当前 `task/status` 没有鉴权 user。预算如果只依赖 session/jobs 可以先不需要 user；余额展示由前端 `useAuth()` 提供。

如果要服务端一起返回余额，需要改成 requireUser，并校验 session 属于当前用户。

第一版建议：

```text
task/status 返回 budget。
前端用 useAuth 返回 balance。
```

### 12.4 替换第一层 prefetch

当前：

```text
runLayerDemoFirstLayerPrefetch()
```

目标：

```text
保留函数名也可以，但内部改为读取 session.generationSettings。
更推荐新增 planner，逐步替换。
```

最小改法：

```text
runLayerDemoFirstLayerPrefetch(input)
  -> read session.generationSettings
  -> 如果 pregenerationDepth < 2，return []
  -> limit 不再只用 env，而是 root.hotspots.length，受 budget cap 和 batch size 限制
  -> transitionLimit 由 transitionVideoMode === "prefetch" 决定
```

更清晰改法：

```text
runLayerDemoFirstLayerPrefetch()
  -> planNextLayerDemoGenerationJobs(trigger: "root_ready")
```

### 12.5 成功后扣费

修改 runner：

```text
runLayerDemoRootJob()
runLayerDemoDrillJob()
runLayerDemoTransitionJob()
runLayerDemoLoopVideoJob()
```

每个 runner 成功路径：

```text
生成资产
写入 session
mark job ready
chargeLayerDemoJobOnSuccess()
```

失败路径：

```text
mark job failed
mark billing failed_uncharged
不 refund
```

如果保留旧数据：

```text
旧 job 已经 charged 的，失败时仍可 refund。
新 job pending 的，失败时不 refund。
```

### 12.6 继续生成接口

新增：

```text
app/api/layer-demo/session/continue/route.ts
```

职责：

```text
1. requireUser()
2. 校验 session 属于 user
3. 更新 budgetCapCredits
4. 调用 planner
5. 返回 session + budget + createdJobs
```

## 13. 状态流转图

```mermaid
flowchart TD
  A["用户填写主题和生成设置"] --> B["确认预算上限"]
  B --> C["创建 session 和 root_image job"]
  C --> D["生成首页"]
  D --> E["识别热点和分割物品"]
  E --> F["更新已知预算和页面数量"]
  F --> G{"是否预生成下一层"}
  G -->|否| H["页面可互动"]
  G -->|是| I{"预算是否允许"}
  I -->|否| J["暂停并提示提高预算"]
  I -->|是| K["创建 detail_image jobs"]
  K --> L["子页面逐个生成"]
  L --> M["成功后扣费"]
  L --> N["失败不扣费"]
  M --> O{"是否需要视频增强"}
  O -->|页面动效| P["创建 loop_video job"]
  O -->|跳转视频| Q["创建 transition_video job"]
  O -->|不需要| R["继续识别下一层"]
  P --> S["视频成功后扣费"]
  Q --> S
  S --> R
  R --> G
```

## 14. 快速推进顺序

### 第 1 步：只做 UI 和本地预算预览

目标：

```text
用户能看到漂亮的设置卡片、预算上限、扣费规则说明。
生成请求暂时可以只带 settings，不一定全部生效。
```

改动：

```text
types/layer-demo.ts
components/layer-demo/layer-demo-generation-settings.tsx
components/layer-demo/layer-demo-budget-card.tsx
components/layer-demo/layer-demo-generation-confirm-dialog.tsx
components/layer-demo/layer-demo-workbench.tsx
```

验收：

```text
桌面端设置卡片不挤压画布。
移动端设置可折叠。
预算文案明确“预算不是最终扣费”。
选择 3 层时有明显高成本提醒。
```

### 第 2 步：session 保存 settings，status 返回 budget

目标：

```text
刷新页面后设置不丢。
root ready 后预算能根据真实 hotspots 更新。
```

改动：

```text
types/layer-demo.ts
src/server/services/layer-demo-async-workflow.ts
src/server/services/layer-demo-budget-service.ts
app/api/layer-demo/session/create/route.ts
app/api/layer-demo/task/status/route.ts
```

验收：

```text
首页生成前显示后续数量待识别。
首页生成后显示发现了几个可点击物品。
预算根据 root.hotspots.length 更新。
```

### 第 3 步：让预生成 2 层由用户设置驱动

目标：

```text
pregenerationDepth = 1 时不预生成。
pregenerationDepth = 2 时 root ready 后预生成第一层 detail。
```

改动：

```text
src/server/services/layer-demo-async-workflow.ts
src/server/services/layer-demo-generation-planner.ts
```

验收：

```text
选择“只生成当前页”，root ready 后不创建 detail jobs。
选择“预生成 2 层”，root ready 后创建 root.hotspots 对应的 detail jobs。
预算不足时暂停。
```

### 第 4 步：页面动效和转场视频按设置生效

目标：

```text
pageMotionMode 控制 loop_video。
transitionVideoMode 控制 transition_video。
```

改动：

```text
src/server/services/layer-demo-async-workflow.ts
components/layer-demo/layer-demo-workbench.tsx
```

验收：

```text
页面动效关闭时不创建 loop_video job。
仅首页时只 root 创建 loop_video。
每页时 child ready 后也创建 loop_video。
跳转视频关闭时点击直接进入。
点击时生成时只在点击后创建 transition_video。
提前生成时 child ready 后创建 transition_video。
```

### 第 5 步：扣费改为成功后扣

目标：

```text
收费任务成功后扣费。
失败任务不扣费。
前端显示真实已扣 credits。
```

改动：

```text
src/server/services/layer-demo-billing-service.ts
src/server/services/layer-demo-async-workflow.ts
app/api/layer-demo/session/create/route.ts
```

验收：

```text
root_image 失败时没有 layer_demo_consume ledger。
detail_image 失败时没有扣费。
transition_video 失败时没有扣费。
loop_video 失败时没有扣费。
成功任务重复 runner 不会重复扣费。
```

### 第 6 步：预生成 3 层

目标：

```text
第 2 层页面生成后，根据其 hotspots 动态扩展第 3 层。
```

改动：

```text
src/server/services/layer-demo-generation-planner.ts
src/server/services/layer-demo-budget-service.ts
```

验收：

```text
3 层不是 root ready 时一次性预测出来。
第 2 层每完成一页，第 3 层候选数量动态增加。
预算不足时暂停。
用户提高预算后可以继续。
```

### 第 7 步：视觉 QA 和回归

目标：

```text
确保 UI 好看、进度清楚、不会遮挡互动区域。
```

验证：

```text
npm run lint
桌面端 Playwright 截图
移动端 Playwright 截图
手动验证预算暂停
手动验证失败不扣费
手动验证点击跳转模式
```

## 15. 测试计划

### 15.1 单元测试

预算服务测试：

```text
src/server/services/layer-demo-budget-service.test.ts
```

覆盖：

```text
首页未生成，只计算 root_image 和可选 root loop_video。
root 有 10 个 hotspots，预生成 2 层预算正确。
transitionVideoMode = prefetch 时加入 transition_video。
pageMotionMode = all_generated 时加入 child loop_video。
失败未扣费任务不进入 chargedCredits。
charged job 重复计算不会翻倍。
预算超过 cap 时返回 warning。
```

billing 测试：

```text
src/server/services/layer-demo-billing-service.test.ts
```

覆盖：

```text
ready 后扣费。
running 时不能扣费。
重复扣费幂等。
failed job 标记 failed_uncharged。
旧 charged job 失败仍支持 refund。
```

### 15.2 API 测试

覆盖：

```text
session/create 接收 generationSettings。
task/status 返回 budget。
session/continue 可以提高预算。
未登录不能创建任务。
非本人 session 不能 continue。
```

### 15.3 前端手动测试

场景 1：

```text
页面动效关闭
跳转视频关闭
只生成当前页
```

预期：

```text
只生成 root_image。
点击热点时生成 detail_image。
成功后直接进入详情页，没有转场。
```

场景 2：

```text
页面动效仅首页
跳转视频点击时生成
预生成 2 层
```

预期：

```text
root ready 后生成第 2 层 detail。
root 有 loop_video。
child 没有自动 loop_video。
transition 只在点击时生成。
```

场景 3：

```text
页面动效每页
跳转视频提前生成
预生成 2 层
```

预期：

```text
root 和 child 都创建 loop_video。
child ready 后创建 parent -> child transition_video。
预算卡片显示视频任务明显增加。
```

场景 4：

```text
预生成 3 层
预算上限很低
```

预期：

```text
系统在预算不足时暂停。
不继续创建超预算任务。
UI 显示提高预算继续。
```

场景 5：

```text
模拟视频失败
```

预期：

```text
图片页面仍可用。
视频任务显示失败未扣费。
总扣费不包含失败视频。
```

## 16. UI 文案库

### 16.1 设置摘要

```text
预生成 2 层 · 首页动效 · 点击时转场
只生成当前页 · 无动效 · 无转场
预生成 3 层 · 每页动效 · 提前转场
```

### 16.2 预算说明

```text
预算上限不是最终扣费。
系统只会对成功完成的图片和视频扣费。
后续页面数量会在识别可点击物品后更新。
超出预算前会暂停，不会自动继续消耗。
```

### 16.3 生成阶段

```text
正在生成首页
正在识别可点击物品
发现 10 个可点击物品
正在预生成第 2 层页面
正在制作页面动效
正在生成跳转视频
预算不足，已暂停预生成
生成完成
```

### 16.4 失败和扣费

```text
这个任务生成失败，未扣费。
页面已生成，但转场视频失败，未扣视频费用。
页面动效失败，已保留静态页面，未扣视频费用。
余额不足，后续预生成已暂停。
```

如果临时保留先扣后退：

```text
这个任务生成失败，已退回 credits。
```

## 17. 风险和处理

### 17.1 成本爆炸

风险：

```text
3 层预生成可能从 1 页变成 10 页，再变成 100 页。
如果每页都带动效和转场视频，成本会非常高。
```

处理：

```text
默认 2 层。
3 层放高级设置。
预算上限必填。
超预算暂停。
每次只创建小批量任务。
```

### 17.2 成功后扣费的余额竞争

风险：

```text
任务开始时余额足够，成功后余额被其它消费用掉。
```

处理：

第一版：

```text
成功但扣费失败时标记 ready_unpaid，结果暂不解锁，用户充值后解锁。
```

后续增强：

```text
钱包增加 reservedCredits，任务开始前冻结额度，成功转消费，失败释放。
```

### 17.3 任务过多导致服务器压力

风险：

```text
预生成会创建大量 image/video jobs。
```

处理：

```text
限制每轮 planner 创建数量。
限制 active image jobs。
限制 active video jobs。
视频任务默认不提前生成。
```

### 17.4 UI 信息太多

风险：

```text
预算、页面数、视频数、任务列表都展示后，界面可能像后台控制台。
```

处理：

```text
默认只展示摘要。
详情任务列表折叠。
移动端只展示当前阶段、页面进度、已扣费。
桌面端才展示更完整任务行。
```

## 18. 最小可上线范围

如果要最快推进，建议第一版上线范围：

```text
1. 生成设置 UI。
2. 预算上限和确认弹框。
3. session 保存 settings。
4. root ready 后按设置预生成 2 层 detail。
5. 页面动效只支持关闭 / 仅首页。
6. 跳转视频只支持关闭 / 点击时生成。
7. task/status 返回 budget summary。
8. 扣费改为成功后扣。
```

先不做：

```text
预生成 3 层真实扩展。
提前生成所有跳转视频。
每页都生成动效。
生成中修改设置。
钱包 reservedCredits。
```

第二版再做：

```text
预生成 3 层。
transitionVideoMode = prefetch。
pageMotionMode = all_generated。
session/continue 提高预算继续。
ready_unpaid 解锁流程。
```

这样推进速度最快，也能先把用户最在意的“设置好看、预算清楚、失败不扣费、预生成 2 层”跑通。

## 19. 文件改动清单

第一阶段 UI：

```text
types/layer-demo.ts
components/layer-demo/layer-demo-generation-settings.tsx
components/layer-demo/layer-demo-budget-card.tsx
components/layer-demo/layer-demo-generation-confirm-dialog.tsx
components/layer-demo/layer-demo-generation-progress.tsx
components/layer-demo/layer-demo-job-row.tsx
components/layer-demo/layer-demo-workbench.tsx
```

第二阶段预算和设置持久化：

```text
lib/layer-demo-generation-settings.ts
src/server/services/layer-demo-budget-service.ts
src/server/services/layer-demo-async-workflow.ts
app/api/layer-demo/session/create/route.ts
app/api/layer-demo/task/status/route.ts
```

第三阶段 planner：

```text
src/server/services/layer-demo-generation-planner.ts
src/server/services/layer-demo-async-workflow.ts
app/api/layer-demo/session/continue/route.ts
```

第四阶段 billing：

```text
src/server/services/layer-demo-billing-service.ts
src/server/services/layer-demo-async-workflow.ts
app/api/layer-demo/session/create/route.ts
```

第五阶段测试：

```text
src/server/services/layer-demo-budget-service.test.ts
src/server/services/layer-demo-billing-service.test.ts
```

## 20. 最终验收标准

产品验收：

```text
用户能清楚选择页面动效、跳转视频、预生成层级。
用户能理解一开始只是预算，不是最终扣费。
root 生成后，页面会根据真实热点数量更新预算。
生成中能看到当前阶段、页面进度、视频进度、已扣费和失败未扣费。
预算不足时系统暂停，不会继续消耗。
```

工程验收：

```text
settings 持久化在 session。
budget 从 session + jobs 计算。
prefetch 由用户设置驱动。
收费任务成功后扣费。
失败任务不扣费。
重复 runner 不重复扣费。
视频失败不影响静态页面可用。
```

验证命令：

```text
npm run lint
```

建议再补：

```text
npm run test
```

如果项目暂时没有 test script，则至少跑预算服务和 billing 服务的定向测试，或用 Playwright 手动验证关键流程。
