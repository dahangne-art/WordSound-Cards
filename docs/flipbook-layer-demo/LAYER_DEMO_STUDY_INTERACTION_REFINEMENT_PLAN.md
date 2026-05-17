# Layer Demo Study 交互细化实施方案

本文档用于指导 `/layer-demo/study` 下一轮交互改造。

本轮不是重新做手机学习页，也不是推翻上一轮 rotated surface，而是在已经完成的手机旋转学习态基础上，继续解决用户最新指出的 4 个问题：

```text
1. 手机旋转横屏态里，顶部标题和控制按钮盖住图片内容。
2. “隐藏 / 标签 / 详解” 三个按钮太占空间，应该变成一个循环切换按钮。
3. 在“隐藏”和“标签”模式下，点击图片里的物品应该直接进入详情页；只有“详解”模式才打开词表详情解释。
4. 已生成转场视频在手机 study 页没有播放，点击后直接进入详情页。
5. 用户已经旋转成横屏后，进入详情页也应该保持横屏状态。
```

目标是让 study 页成为一个真正可用的手机学习/浏览界面：

- 默认看图、点物品、进详情。
- 只有用户明确进入“详解”模式时，才把词表作为解释面板。
- 横屏旋转态让画面成为主角，控件只做轻量浮层。
- 如果有转场视频，必须先播放转场，再进入详情页。
- 用户选择的横屏学习姿态，在同一次浏览链路中持续保持。

本文只写实施方案、接入点、推进顺序和验收口径。后续应基于本文生成独立 checklist，再开始实现。

---

## 1. 当前问题定位

### 1.1 相关文件

本轮主要改这些文件：

```text
components/layer-demo/layer-demo-study-page.tsx
components/layer-demo/layer-demo-study-controls.tsx
components/layer-demo/layer-demo-mobile-rotated-surface.tsx
components/layer-demo/layer-demo-study-image.tsx
components/layer-demo/layer-demo-transition-overlay.tsx
```

参考已有转场逻辑：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-showcase-workbench.tsx
```

上一轮新增但本轮继续使用：

```text
components/layer-demo/layer-demo-study-chrome.tsx
components/layer-demo/layer-demo-study-word-list.tsx
components/layer-demo/use-layer-demo-study-viewport.ts
components/layer-demo/layer-demo-study-utils.ts
```

### 1.2 横屏控件遮挡问题

当前 rotated surface 内部结构：

```tsx
<LayerDemoStudyImage />
<LayerDemoStudyChrome className="absolute left-3 top-2.5 z-40" />
<LayerDemoStudyControls className="absolute right-3 top-2.5 z-40 ..." />
```

问题：

- 标题栏是大胶囊，白底接近不透明。
- 控制条同时展示 `视频`、`隐藏`、`标签`、`详解`、词表按钮、旋转按钮。
- 旋转之后这些控件变成屏幕右侧的大竖条，挡住图片里的重要内容。
- 现在不是按钮是否能点击的问题，而是视觉遮挡太重。

正确方向：

```text
旋转态控件必须成为轻量 HUD
HUD 应该半透明、短、小、少按钮
图片/视频是主视觉，不要被一条白色控制栏长期盖住
```

### 1.3 标注模式控件问题

当前 `LayerDemoStudyControls` 里：

```tsx
const ANNOTATION_MODE_OPTIONS = [
  { mode: "off", label: "隐藏" },
  { mode: "labels", label: "标签" },
  { mode: "detail", label: "详解" },
]

{ANNOTATION_MODE_OPTIONS.map(...)}
```

问题：

- 三个按钮在桌面可接受，但手机旋转态非常占空间。
- 用户不需要一次看到三个选项，实际只需要知道当前模式，并能切换。
- 当前 UI 让横屏遮挡变严重。

正确方向：

```text
把三态 segmented control 改成一个循环按钮：
  隐藏 -> 标签 -> 详解 -> 隐藏
按钮显示当前模式
title/aria-label 说明点击会切换到下一个模式
```

### 1.4 点击图片物品的行为问题

当前图片物品点击统一走：

```tsx
function handleHotspotClick(hotspot) {
  setActiveHotspotId(hotspot.id)
  setExpandedHotspotId(hotspot.id)
  if (!rotatedStudyView && !viewport.isMobile) {
    setWordListOpen(true)
  }
  setError("")
  playHotspot(hotspot)
  scrollWordRowIntoView(hotspot.id)
}
```

问题：

- 无论 `annotationMode` 是 `off`、`labels` 还是 `detail`，点击图片都只是播放/选中。
- 用户现在希望：

```text
隐藏模式：点击物品直接进入详情页
标签模式：点击标签/物品直接进入详情页
详解模式：点击物品才打开词表详情解释
```

这说明 `annotationMode` 不只是显示模式，它还应该决定点击语义。

正确方向：

```text
annotationMode = detail:
  图片点击 = 学习解释，打开/定位词表详情

annotationMode = labels/off:
  图片点击 = 进入详情页，如果已生成 child 就进入；未生成就提示/owner 生成
```

### 1.5 手机 study 页没有播放转场视频

当前 `handleDrillHotspot()`：

```tsx
const childNodeId = hotspot.drill?.childNodeId
if (childNodeId && sessionState.nodes[childNodeId]) {
  navigateToNode(childNodeId)
  return
}
```

问题：

- 如果 child 已存在，会直接 `navigateToNode()`。
- 没有读取 `hotspot.drill.transitionId`。
- 没有查 `sessionState.transitions[transitionId]`。
- 没有渲染 `LayerDemoTransitionOverlay`。
- 因此 showcase 中明明有转场视频，study 页也直接跳详情。

已有可参考逻辑在 workbench：

```tsx
if (transition?.status === "ready" && transition.videoUrl) {
  setShowcaseActiveTransitionHotspotId(hotspot.id)
  setShowcaseActiveTransitionId(transitionId)
  return
}
switchShowcaseNode(childNodeId)
```

以及真实生成流：

```tsx
function playTransitionToChild(input) {
  setActiveTransitionId(input.transition.id)
  setActiveTransitionHotspotId(input.hotspotId)
  setStage("playing_transition")
}
```

正确方向：

```text
study 页也要有 active transition state
点击已生成 child 时：
  如果 transition ready 且有 videoUrl -> 先显示 LayerDemoTransitionOverlay
  overlay ended -> navigateToNode(childNodeId)
  没有 transition -> 直接 navigateToNode(childNodeId)
```

### 1.6 详情页没有保持横屏状态

当前 `navigateToNode()`：

```tsx
setRotatedStudyView(false)
```

问题：

- 用户在根页切到横屏旋转态后，点击物品进入详情页。
- 详情页会强制回到竖屏态。
- 用户必须重新点旋转，交互断裂。

正确方向：

```text
如果用户当前在 rotatedStudyView，并且是同一条 study 浏览链路进入 child：
  保持 rotatedStudyView = true
  新页面词表仍默认关闭
  标注模式可以保持当前模式
```

---

## 2. 本轮目标体验

### 2.1 手机默认竖屏态

进入根页：

```text
词表默认关闭
显示图片/视频
显示当前标注模式按钮
显示词表按钮
显示旋转按钮
```

控件变化：

```text
原来：隐藏 / 标签 / 详解 三个按钮
现在：一个标注模式按钮，点击循环
```

点击图片：

```text
当前模式 = 标签：
  点击物品 -> 如果有详情页，播放转场并进入详情页

当前模式 = 隐藏：
  点击物品 -> 如果有详情页，播放转场并进入详情页

当前模式 = 详解：
  点击物品 -> 打开词表并展开该词详情
```

### 2.2 手机旋转横屏态

旋转后：

```text
图片/视频完整展示
标题和控制都跟着 surface 旋转
控件半透明，不用大白底盖住主体
标注模式只用一个按钮循环切换
```

建议 HUD：

```text
标题 HUD：
  返回按钮 + 短标题
  半透明
  不要占整条右侧

控制 HUD：
  视频状态小圆点
  标注模式单按钮
  词表按钮
  恢复方向按钮
  半透明
```

### 2.3 点击物品进入详情

如果已生成 child：

```text
transition ready + videoUrl:
  播放转场 overlay
  转场结束后进入 child

没有 transition:
  直接进入 child
```

如果未生成 child：

```text
showcase/visitor:
  提示：这个细节页暂未生成，请联系所有者生成。

owner:
  保持现有生成逻辑
```

### 2.4 详情页保持横屏

如果用户在 rotated surface 里点击进入详情：

```text
进入 child 后仍是 rotated surface
词表关闭
控件仍跟着旋转
图片/视频按 child 内容完整 contain 展示
```

如果用户在竖屏态点击进入详情：

```text
进入 child 后仍是竖屏态
```

---

## 3. 状态模型调整

### 3.1 标注模式仍使用现有类型

继续使用：

```ts
type LayerDemoStudyAnnotationMode = "off" | "labels" | "detail"
```

不新增新的模式类型。

但语义要明确：

```text
off:
  不显示气泡
  图片点击 = 进入详情

labels:
  显示英文气泡
  图片点击 = 进入详情

detail:
  显示英文 + 中文提示
  图片点击 = 打开词表解释
```

### 3.2 新增标注模式循环函数

建议放在：

```text
components/layer-demo/layer-demo-study-utils.ts
```

新增：

```ts
export function getNextLayerDemoStudyAnnotationMode(
  mode: LayerDemoStudyAnnotationMode,
): LayerDemoStudyAnnotationMode {
  if (mode === "off") return "labels"
  if (mode === "labels") return "detail"
  return "off"
}
```

也可以先放在 `layer-demo-study-controls.tsx` 内部，第一版更快。

### 3.3 新增 study transition state

在 `LayerDemoStudyPage` 新增：

```ts
const [activeStudyTransitionId, setActiveStudyTransitionId] =
  useState<string | null>(null)
const [pendingTransitionNodeId, setPendingTransitionNodeId] =
  useState<string | null>(null)
const [pendingTransitionSession, setPendingTransitionSession] =
  useState<LayerDemoFlipbookSession | null>(null)
const [activeTransitionSourceHotspotId, setActiveTransitionSourceHotspotId] =
  useState<string | null>(null)
```

说明：

- `activeStudyTransitionId`：当前正在播放的 transition。
- `pendingTransitionNodeId`：转场结束后要进入哪个 child。
- `pendingTransitionSession`：如果是 API 返回的新 session，用它导航。
- `activeTransitionSourceHotspotId`：overlay 需要 source hotspot 和选中状态。

第一版也可以压缩成一个对象：

```ts
type ActiveStudyTransition = {
  transitionId: string
  sourceHotspotId: string
  nextNodeId: string
  nextSession: LayerDemoFlipbookSession
}

const [activeStudyTransition, setActiveStudyTransition] =
  useState<ActiveStudyTransition | null>(null)
```

推荐使用对象，减少 state 不一致。

### 3.4 `navigateToNode()` 增加选项

当前：

```ts
function navigateToNode(nextNodeId: string, nextSession = sessionState)
```

改成：

```ts
type NavigateToNodeOptions = {
  preserveRotatedView?: boolean
}

function navigateToNode(
  nextNodeId: string,
  nextSession = sessionState,
  options: NavigateToNodeOptions = {},
) {
  ...
  if (!options.preserveRotatedView) {
    setRotatedStudyView(false)
  }
}
```

更符合本轮需求的默认值：

```ts
const shouldPreserveRotatedView =
  options.preserveRotatedView ?? rotatedStudyView
```

建议明确一点：

```ts
if (viewport.isMobile) {
  setRotatedStudyView(Boolean(options.preserveRotatedView))
} else {
  setRotatedStudyView(false)
}
```

调用策略：

```text
从图片点击进入 child:
  preserveRotatedView = rotatedStudyView

从词表按钮“查看细节页”进入 child:
  preserveRotatedView = rotatedStudyView

从不存在页面返回/返回图解书:
  不走 navigateToNode

桌面端:
  保持 false
```

### 3.5 进入新 node 时词表状态

无论是否保持横屏：

```text
手机端进入新 node 后，词表关闭
桌面端进入新 node 后，词表打开
```

因此 `navigateToNode()` 里保留：

```ts
setWordListOpen(!viewport.isMobile)
```

但如果是 rotated mobile：

```ts
setWordListOpen(false)
```

建议：

```ts
const nextRotated = viewport.isMobile && Boolean(options.preserveRotatedView)
setRotatedStudyView(nextRotated)
setWordListOpen(viewport.isMobile ? false : true)
```

---

## 4. StudyControls 改造方案

### 4.1 当前职责

`LayerDemoStudyControls` 当前负责：

- 视频 badge。
- 三个标注模式按钮。
- 单词列表开关。
- 旋转按钮。

本轮不拆组件，只调整展示方式。

### 4.2 props 调整

当前：

```ts
onAnnotationModeChange: (mode: LayerDemoStudyAnnotationMode) => void
```

可以保留。

新增可选 prop：

```ts
compactModeToggle?: boolean
```

或者更直接：

```ts
variant?: "default" | "rotated"
```

已有 `variant`，所以可以按 `variant === "rotated"` 默认使用 compact。

但用户也希望手机默认模式减少控件，可以统一改为单按钮，不仅 rotated。

建议：

```text
全端都用一个标注模式按钮
桌面也可接受，因为节省空间且语义清晰
```

### 4.3 单按钮实现

新增：

```ts
const ANNOTATION_MODE_META = {
  off: {
    label: "隐藏",
    title: "当前隐藏标注，点击切换到标签",
    next: "labels",
  },
  labels: {
    label: "标签",
    title: "当前显示标签，点击切换到详解",
    next: "detail",
  },
  detail: {
    label: "详解",
    title: "当前显示详解，点击隐藏标注",
    next: "off",
  },
}
```

渲染：

```tsx
<button
  aria-label={meta.title}
  title={meta.title}
  onClick={() => onAnnotationModeChange(meta.next)}
>
  <AnnotationModeIcon mode={annotationMode} />
  <span>{meta.label}</span>
</button>
```

### 4.4 旋转态半透明 HUD

当前 class：

```tsx
bg-white/92
border-white/80
shadow...
```

旋转态建议：

```tsx
variant === "rotated"
  ? "bg-white/58 border-white/45 shadow-none backdrop-blur-md"
  : "bg-white/92 border-white/80 shadow..."
```

按钮尺寸：

```text
默认：
  h-10 w-10

rotated:
  h-9 w-9
  rounded-full 或 rounded-xl
```

视频 badge：

```text
rotated 下不要大文字“视频”
可以只显示蓝点 + “视频”小标签
或者只显示蓝点，title = "视频"
```

建议第一版：

```text
保留“视频”两个字，但用 h-8 px-2 bg-white/55
```

### 4.5 控件布局

默认竖屏：

```text
标题下方一行/两行都可以
但标注模式变单按钮后，基本不会再换太多行
```

旋转态：

```text
right: 12px
bottom: 12px 或 top: auto
```

现在控件在 `top-2.5`，会与标题一起占右侧长区域。

更好的 rotated placement：

```tsx
<LayerDemoStudyChrome className="absolute left-3 top-2.5 ..." />
<LayerDemoStudyControls className="absolute bottom-3 right-3 ..." />
```

由于整个 surface rotate 后，视觉上 controls 会出现在手机右下/下侧，不再紧贴标题形成一条完整遮挡栏。

建议：

```text
rotated chrome: top-left
rotated controls: bottom-right
rotated word list: right drawer
```

这能减少截图中红框那种连续遮挡。

---

## 5. 图片点击行为改造

### 5.1 当前入口

图片内部热点按钮和标签按钮都调用：

```tsx
onHotspotClick(hotspot)
```

`LayerDemoStudyImage` 不需要知道点击后是播放还是进入详情，这个判断应保留在 page 层。

### 5.2 page 层分流

当前：

```ts
function handleHotspotClick(hotspot: LayerDemoHotspot) {
  setActiveHotspotId(hotspot.id)
  setExpandedHotspotId(hotspot.id)
  ...
  playHotspot(hotspot)
}
```

改为：

```ts
function handleHotspotClick(hotspot: LayerDemoHotspot) {
  if (annotationMode === "detail") {
    handleExplainHotspot(hotspot)
    return
  }

  void handleEnterHotspotDetail(hotspot)
}
```

拆出：

```ts
function handleExplainHotspot(hotspot: LayerDemoHotspot) {
  setActiveHotspotId(hotspot.id)
  setExpandedHotspotId(hotspot.id)
  if (viewport.isMobile) {
    setWordListOpen(true)
  } else {
    setWordListOpen(true)
  }
  setError("")
  playHotspot(hotspot)
  scrollWordRowIntoView(hotspot.id)
}
```

注意：

上一轮为了手机不自动打开词表，在 `handleHotspotClick` 中只给桌面打开。现在用户明确说：

```text
只有详解时才出现右侧单词详细解释
```

所以 detail 模式下手机也应该打开词表。

### 5.3 进入详情函数

新增：

```ts
async function handleEnterHotspotDetail(hotspot: LayerDemoHotspot) {
  setActiveHotspotId(hotspot.id)
  setExpandedHotspotId(null)
  setError("")
  playHotspot(hotspot)
  await handleDrillHotspot(hotspot, {
    preserveRotatedView: rotatedStudyView,
    preferTransition: true,
  })
}
```

但 `handleDrillHotspot` 当前没有 options，需要改。

### 5.4 `handleDrillHotspot` options

当前：

```ts
async function handleDrillHotspot(hotspot: LayerDemoHotspot)
```

改为：

```ts
type DrillHotspotOptions = {
  preserveRotatedView?: boolean
  preferTransition?: boolean
}

async function handleDrillHotspot(
  hotspot: LayerDemoHotspot,
  options: DrillHotspotOptions = {},
)
```

行为：

```text
child 已存在:
  if preferTransition and transition ready:
    play transition overlay
  else:
    navigateToNode(child, session, { preserveRotatedView })

child 不存在:
  showcase/visitor -> 提示
  owner -> 现有生成逻辑
```

### 5.5 词表按钮仍可进入详情

`LayerDemoStudyWordList` 里的按钮仍调用：

```tsx
onDrillHotspot(hotspot)
```

默认也应支持转场：

```tsx
onDrillHotspot={(hotspot) =>
  handleDrillHotspot(hotspot, {
    preserveRotatedView: rotatedStudyView,
    preferTransition: true,
  })
}
```

这样无论从图片还是词表点“查看细节页”，都会播放 transition。

---

## 6. Study Transition Overlay 接入

### 6.1 复用现有组件

已有：

```text
components/layer-demo/layer-demo-transition-overlay.tsx
```

props：

```ts
transition: LayerDemoTransition
trackSet?: LayerDemoVideoTrackSet
sourceHotspot: LayerDemoHotspot
selectedHotspotId: string | null
onHoverHotspot
onSelectHotspot
onEnded
onCancel
```

study 页没有 hover/canvas tracking 需求，第一版可以传空行为：

```ts
onHoverHotspot={() => undefined}
onSelectHotspot={() => undefined}
```

但如果有 `transition.trackSet` 或 session 中可找到 trackSet，应传进去。

### 6.2 active transition 数据结构

建议：

```ts
type ActiveStudyTransition = {
  transitionId: string
  sourceHotspotId: string
  nextNodeId: string
  nextSession: LayerDemoFlipbookSession
  preserveRotatedView: boolean
}

const [activeStudyTransition, setActiveStudyTransition] =
  useState<ActiveStudyTransition | null>(null)
```

派生：

```ts
const activeTransition = activeStudyTransition
  ? sessionState.transitions[activeStudyTransition.transitionId]
  : null

const activeTransitionSourceHotspot = activeStudyTransition
  ? node.hotspots.find((item) => item.id === activeStudyTransition.sourceHotspotId)
  : null
```

注意：

如果 `node` 已经变了，source hotspot 可能找不到。因此播放 transition 时不要先切 node。

### 6.3 启动转场

新增：

```ts
function maybePlayTransitionToNode(input: {
  hotspot: LayerDemoHotspot
  nextNodeId: string
  nextSession: LayerDemoFlipbookSession
  preserveRotatedView: boolean
}) {
  const transitionId = hotspot.drill?.transitionId
  const transition = transitionId
    ? input.nextSession.transitions[transitionId]
    : null

  if (transition?.status === "ready" && transition.videoUrl) {
    setActiveStudyTransition({
      transitionId: transition.id,
      sourceHotspotId: hotspot.id,
      nextNodeId: input.nextNodeId,
      nextSession: input.nextSession,
      preserveRotatedView: input.preserveRotatedView,
    })
    setWordListOpen(false)
    setExpandedHotspotId(null)
    return true
  }

  return false
}
```

### 6.4 转场结束

新增：

```ts
function finishStudyTransition() {
  if (!activeStudyTransition) return
  const next = activeStudyTransition
  setActiveStudyTransition(null)
  navigateToNode(next.nextNodeId, next.nextSession, {
    preserveRotatedView: next.preserveRotatedView,
  })
}
```

取消：

```ts
function cancelStudyTransition() {
  setActiveStudyTransition(null)
}
```

取消后应该停留当前页面，不跳 child。

### 6.5 渲染位置

在 `LayerDemoStudyPage` 的 `<main>` 最后加：

```tsx
{activeTransition && activeTransitionSourceHotspot ? (
  <LayerDemoTransitionOverlay
    transition={activeTransition}
    trackSet={activeTransition.trackSet}
    sourceHotspot={activeTransitionSourceHotspot}
    selectedHotspotId={activeTransitionSourceHotspot.id}
    onHoverHotspot={() => undefined}
    onSelectHotspot={() => undefined}
    onEnded={finishStudyTransition}
    onCancel={cancelStudyTransition}
  />
) : null}
```

注意 z-index：

```text
overlay 必须高于 rotated surface controls 和 word list
当前 overlay z-20 可能不够
```

`LayerDemoTransitionOverlay` 当前 root：

```tsx
<div className="absolute inset-0 z-20 ...">
```

需要在 study 页里保证它在后面渲染，或者把 overlay z-index 改为：

```tsx
z-[90]
```

建议改 overlay root 为：

```tsx
<div className="absolute inset-0 z-[90] overflow-hidden bg-black">
```

但 workbench 也使用这个组件，需确认不会破坏。更安全：

```ts
className?: string
```

给 overlay 增加 `className`，study 页传 `z-[90]`。

第一版可直接把 overlay z 提高，因为 transition 本来就应该覆盖当前交互层。

### 6.6 overlay 在 rotated surface 下的方向

两个方案：

方案 A：overlay 在真实 viewport 坐标系中播放，不跟随 rotated surface。

优点：

- 简单。
- 转场视频全屏播放，不被 controls 干扰。

缺点：

- 用户当前横屏旋转态时，overlay 方向可能和 rotated surface 不一致。

方案 B：overlay 也进入 rotated surface 坐标系。

优点：

- 方向完全一致。

缺点：

- 需要把 overlay 放进 `LayerDemoMobileRotatedSurface`，或者复制 surface 尺寸算法。
- 实现复杂，容易再出点击/尺寸问题。

建议第一版采用方案 A，但加规则：

```text
如果 rotatedStudyView && viewport.isMobile:
  transition overlay 外层也使用同一套 rotated surface transform
```

也就是新增一个简单容器：

```tsx
function LayerDemoMobileRotatedOverlayShell({ viewport, children }) {
  return (
    <div className="absolute inset-0 z-[90] overflow-hidden bg-black">
      <div
        className="absolute left-1/2 top-1/2 overflow-hidden"
        style={{
          width: viewport.height,
          height: viewport.width,
          transform: "translate(-50%, -50%) rotate(90deg)",
        }}
      >
        {children}
      </div>
    </div>
  )
}
```

这样转场视频也保持横屏方向。

如果时间紧，第一版先播放 overlay，第二版再统一 rotated overlay。

但用户明确说“手机端没有任何渲染”，所以本轮至少必须显示 overlay。

---

## 7. 保持旋转状态进入详情页

### 7.1 当前问题代码

```ts
function navigateToNode(...) {
  ...
  setRotatedStudyView(false)
}
```

这行必须改。

### 7.2 新逻辑

```ts
function navigateToNode(
  nextNodeId: string,
  nextSession = sessionState,
  options: NavigateToNodeOptions = {},
) {
  const preserveRotatedView =
    viewport.isMobile && Boolean(options.preserveRotatedView)

  setSessionState(nextSession)
  setCurrentNodeId(nextNodeId)
  setActiveHotspotId(null)
  setExpandedHotspotId(null)
  userToggledWordListRef.current = false
  setWordListOpen(viewport.isMobile ? false : true)
  setRotatedStudyView(preserveRotatedView)
  ...
}
```

### 7.3 哪些路径 preserve

保留横屏：

```text
图片点击进入详情
词表点击“查看细节页”
transition overlay 播完后进入详情
```

不保留横屏：

```text
直接打开 URL
返回图解书
桌面端
从不存在页面返回
```

### 7.4 细节页初始状态

进入 child 后：

```text
rotatedStudyView 保持
wordListOpen = false
expandedHotspotId = null
activeHotspotId = null
annotationMode 保持用户当前模式
```

为什么 annotationMode 保持：

- 如果用户在 `labels` 模式浏览，进入 child 后仍可以继续点图进入下一层。
- 如果用户在 `detail` 模式学习，进入 child 后仍可点图打开解释。

---

## 8. 组件级改动清单

### 8.1 `layer-demo-study-controls.tsx`

改动：

```text
删除三按钮 map 渲染
新增当前模式单按钮
新增 next mode 计算
rotated variant 使用半透明 HUD 样式
rotated variant 缩小按钮尺寸
保留列表按钮和旋转按钮
保留 pointer/touch fallback
```

需要注意：

```text
aria-label 要表达“当前模式 + 点击后去哪里”
不要让 pointer fallback 造成双触发
```

### 8.2 `layer-demo-mobile-rotated-surface.tsx`

改动：

```text
rotated controls 位置从 top-right 改到 bottom-right 或更低遮挡区域
chrome 背景改半透明
controls 背景改半透明
word list 仍保持右侧 drawer
```

可选：

```text
给 LayerDemoStudyChrome 增加 variant 下的 transparency prop
或者直接 className 覆盖内部背景较难，因为内部 class 写在组件里
```

如果 `LayerDemoStudyChrome` 需要更细控制，可加：

```ts
tone?: "solid" | "glass"
```

但为了快，优先用 `variant === "rotated"` 在 Chrome 组件内部改变样式。

### 8.3 `layer-demo-study-chrome.tsx`

改动：

```text
rotated variant 背景从 bg-white/90 改到 bg-white/58
rotated variant shadow 降低
rotated variant 可隐藏 activeWord 按钮，减少遮挡
```

为什么可以隐藏 activeWord：

- 旋转态点击物品主要进入详情。
- 当前激活词播放不是最重要控件。

### 8.4 `layer-demo-study-page.tsx`

改动：

```text
新增 ActiveStudyTransition state
新增 handleExplainHotspot
新增 handleEnterHotspotDetail
handleHotspotClick 按 annotationMode 分流
handleDrillHotspot 增加 options
handleDrillHotspot child exists 时优先播放 transition
navigateToNode 支持 preserveRotatedView
渲染 LayerDemoTransitionOverlay
transition ended 后 preserve rotated
```

### 8.5 `layer-demo-transition-overlay.tsx`

最低改动：

```text
提高 overlay z-index 到 z-[90]
视频 object-fit 从 object-fill 评估为 object-contain
```

为什么考虑 `object-contain`：

- 用户之前反复强调“视频完整展示，两边可以留白”。
- overlay 当前 `object-fill` 可能拉伸转场视频。

建议：

```text
study 页里播放 transition 用 contain
workbench 也可以接受 contain，避免拉伸
```

如果担心影响 workbench：

```ts
fit?: "fill" | "contain"
```

默认 `fill`，study 页传 `contain`。

更稳：

```ts
fit = "fill"
className?: string
```

本轮 study 页传：

```tsx
fit="contain"
className="z-[90] bg-[#e7f3f8]"
```

### 8.6 `layer-demo-study-image.tsx`

理论上不需要改。

它只负责：

```text
热点点击回调
标签显示
媒体 contain
```

点击语义由 page 层处理。

如果需要在 `off` 模式下仍能点击物品，当前透明 hotspot button 已经存在：

```tsx
button aria-label={`播放 ${display.enName} 的发音`}
```

所以无需改。

---

## 9. 快速推进顺序

### 阶段 1：控件减负

目标：

```text
横屏时不要大面积遮挡内容
三态按钮改成一个循环按钮
```

改：

```text
layer-demo-study-controls.tsx
layer-demo-study-chrome.tsx
layer-demo-mobile-rotated-surface.tsx
```

验收：

```text
旋转态右侧不再是一整条白色控件墙
控件半透明
只显示一个标注模式按钮
点击模式按钮能循环：标签 -> 详解 -> 隐藏 -> 标签
```

### 阶段 2：点击语义分流

目标：

```text
标签/隐藏模式点图片直接进详情
详解模式点图片打开解释
```

改：

```text
layer-demo-study-page.tsx
```

验收：

```text
labels 模式点击 suitcase -> 播放转场或进入详情
off 模式点击 suitcase -> 播放转场或进入详情
detail 模式点击 suitcase -> 打开词表并展开 suitcase 详情
```

### 阶段 3：接入转场 overlay

目标：

```text
手机 study 页点击已生成 child 时，不再直接跳；有 transition video 时先播放
```

改：

```text
layer-demo-study-page.tsx
layer-demo-transition-overlay.tsx
```

验收：

```text
点击 security tray / suitcase 等已有 transition 的词
先看到转场视频 overlay
视频结束后进入 child node
取消按钮能停止转场并留在当前页
```

### 阶段 4：保持横屏状态

目标：

```text
旋转态进入详情后仍是旋转态
```

改：

```text
layer-demo-study-page.tsx
```

验收：

```text
手机进入 rotated surface
点击 suitcase
转场结束/直接进入 child 后仍是 rotated surface
词表关闭
控件仍跟着旋转
```

### 阶段 5：回归验证

目标：

```text
不破坏上一轮已完成能力
```

验收：

```text
手机默认词表仍关闭
右下角 pill 不回来
旋转词表仍可开关
未生成 visitor 仍提示联系所有者
桌面词表仍默认打开
```

---

## 10. 关键交互矩阵

### 10.1 图片点击矩阵

| 设备 | 模式 | 点击图片物品 | 预期 |
| --- | --- | --- | --- |
| 手机 | 隐藏 | 点击物品 | 进入详情或提示未生成 |
| 手机 | 标签 | 点击标签/物品 | 进入详情或提示未生成 |
| 手机 | 详解 | 点击标签/物品 | 打开词表并展开该词 |
| 手机旋转 | 隐藏 | 点击物品 | 播放转场并进入详情，保持旋转 |
| 手机旋转 | 标签 | 点击标签/物品 | 播放转场并进入详情，保持旋转 |
| 手机旋转 | 详解 | 点击标签/物品 | 打开 rotated word list 并展开该词 |
| 桌面 | 标签 | 点击标签/物品 | 可进入详情，或如果产品想保守则只播放 |
| 桌面 | 详解 | 点击标签/物品 | 打开右侧词表并展开 |

桌面点击语义需要产品判断。

建议本轮统一：

```text
标签/隐藏 = 进入详情
详解 = 打开解释
```

这样桌面和手机一致。

### 10.2 转场矩阵

| child | transition | 预期 |
 --- | --- | --- |
| 已生成 | ready + videoUrl | 播放 overlay，结束后进 child |
| 已生成 | 无 videoUrl | 直接进 child |
| 未生成 | visitor/showcase | 提示联系所有者 |
| 未生成 | owner | 生成细节图 · 8积分 |

### 10.3 旋转状态矩阵

| 当前状态 | 进入 child 后 |
| --- | --- |
| 手机竖屏 | 仍竖屏 |
| 手机旋转 | 仍旋转 |
| 桌面 | 不进入 rotated surface |

---

## 11. 验收路径

目标 URL：

```text
http://localhost:3000/layer-demo/study?sample=security-tray&nodeId=ld_cf298f45-9535-4cec-b201-38263616bd1e
```

### 11.1 手机旋转遮挡

步骤：

```text
1. 390x844 打开目标 URL
2. 点击旋转按钮
3. 截图观察右侧控件
```

通过标准：

```text
不再出现一整条强白色控件墙
标题和 controls 半透明
标注模式只有一个按钮
视频主体可见区域明显增加
```

### 11.2 标注模式循环

步骤：

```text
1. 点击当前“标签”按钮
2. 看到切换为“详解”
3. 再点，切到“隐藏”
4. 再点，切回“标签”
```

通过标准：

```text
没有三个并排模式按钮
按钮 title/aria-label 正确
气泡显示随模式变化
```

### 11.3 标签模式点击进入详情

步骤：

```text
1. 保持“标签”模式
2. 点击 suitcase 标签或物品
```

通过标准：

```text
如果有 transition，先播放转场
转场后 URL 进入 showcase_node_suitcase...
没有打开词表解释
```

### 11.4 详解模式点击打开解释

步骤：

```text
1. 切到“详解”模式
2. 点击 suitcase 标签或物品
```

通过标准：

```text
打开词表
展开 suitcase 详情
不进入 child node
```

### 11.5 转场视频播放

步骤：

```text
1. 标签模式点击 security tray
2. 观察 overlay
```

通过标准：

```text
出现“正在进入细节页” overlay
video 元素存在
视频结束后进入 child node
取消按钮可以留在当前页
```

### 11.6 横屏状态继承

步骤：

```text
1. 手机进入旋转态
2. 标签模式点击 suitcase
3. 等转场结束进入详情页
```

通过标准：

```text
详情页仍在 rotated surface
没有回到竖屏
词表关闭
控件仍跟着旋转
```

### 11.7 未生成访客提示

步骤：

```text
1. 进入 suitcase detail node
2. 打开词表
3. 展开 scanner
4. 点击“暂未生成，请联系所有者生成”
```

通过标准：

```text
不跳登录
不打生成 API
显示：这个细节页暂未生成，请联系所有者生成。
```

### 11.8 桌面回归

步骤：

```text
1. 1280x800 打开目标 URL
```

通过标准：

```text
右侧词表默认打开
媒体完整 contain
模式按钮可循环
桌面无 rotated surface
页面无 body scroll
```

---

## 12. 风险和注意事项

### 12.1 不要把点击逻辑塞进 Image 组件

`LayerDemoStudyImage` 应继续只负责：

```text
显示媒体
显示热点
把 hotspot click 往上抛
```

不要让它知道：

```text
是否进入详情
是否打开词表
是否播放转场
是否扣费
```

这些都属于 page 层状态流。

### 12.2 转场 overlay 不要破坏 workbench

`LayerDemoTransitionOverlay` 已被 workbench 使用。

如果要改：

```text
优先新增 props
不要直接把默认 object-fill 改掉，除非确认 workbench 可接受
```

推荐新增：

```ts
fit?: "fill" | "contain"
className?: string
```

### 12.3 rotated overlay 要谨慎

转场 overlay 如果不旋转，会和 rotated surface 方向不一致。

但如果直接放进 rotated surface，又可能和现有 z-index/尺寸算法冲突。

建议：

```text
第一版先让 overlay 出现并播放
然后用 screenshot 判断是否需要 rotated overlay shell
```

如果用户非常在意方向一致，本轮直接做 rotated overlay shell。

### 12.4 保持横屏不要影响直接 URL 打开

如果用户直接打开：

```text
/layer-demo/study?sample=security-tray&nodeId=showcase_node_suitcase...
```

不应该默认 rotated。

只有同一次页面内从 rotated state 点击进入 child，才 preserve。

### 12.5 生成中状态

owner 生成 child 时，如果生成完成后自动进入 child：

```text
也应该 preserveRotatedView
```

即 API polling 里调用 `navigateToNode()` 的地方也要传 options。

---

## 13. 推荐最终文件改动列表

必须修改：

```text
components/layer-demo/layer-demo-study-page.tsx
components/layer-demo/layer-demo-study-controls.tsx
components/layer-demo/layer-demo-mobile-rotated-surface.tsx
components/layer-demo/layer-demo-study-chrome.tsx
components/layer-demo/layer-demo-transition-overlay.tsx
```

可能修改：

```text
components/layer-demo/layer-demo-study-utils.ts
```

理论上不需要修改：

```text
components/layer-demo/layer-demo-study-image.tsx
components/layer-demo/layer-demo-study-word-list.tsx
```

除非实现过程中发现 props 类型需要扩展。

---

## 14. 最快实施路线

### 第一提交：控件和遮挡

```text
LayerDemoStudyControls 单按钮循环
rotated controls 半透明
rotated chrome 半透明
controls 移到底部/更低遮挡区域
```

这个提交立刻解决截图红框问题。

### 第二提交：点击语义

```text
handleHotspotClick 按 annotationMode 分流
detail 打开解释
labels/off 进入详情
```

这个提交解决“点图应该进入详情”的核心体验。

### 第三提交：转场 overlay

```text
study page 接 LayerDemoTransitionOverlay
child 已存在且 transition ready 时先播放
结束后进入 child
```

这个提交解决“手机端没有视频渲染”。

### 第四提交：旋转状态继承

```text
navigateToNode 支持 preserveRotatedView
transition ended 后 preserve
API 生成完成后 preserve
```

这个提交解决“进入详情又切回竖屏”。

### 第五提交：QA 和清单

```text
手机竖屏
手机旋转
转场
未生成提示
桌面回归
```

---

## 15. 最终结论

这次要修的是 study 页的交互语义：

```text
标签/隐藏 = 浏览并进入详情
详解 = 学习解释
旋转态 = 完整学习 surface，不是控件墙
已生成 transition = 必须播放，不要直接跳
用户选择横屏 = 进入下一层继续保持
```

推荐按以下顺序推进：

```text
先减少控件遮挡
再统一标注模式按钮
再改图片点击语义
再接转场 overlay
最后保持旋转状态
```

这样每一步都能单独验证，也不会重新打乱上一轮已经做好的手机旋转 surface。
