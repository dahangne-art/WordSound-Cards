# Layer Demo 与 Showcase 1:1 交互对齐实施方案

本文档用于把动态页面 `/layer-demo` 的交互体验对齐到静态展示页 `/layer-demo-showcase`。

用户目标很明确：`/layer-demo-showcase` 里已经花了大量时间打磨“干净画面、气泡/标签、右侧单词表、单词详情、发音、进入细节页、转场”的体验，`/layer-demo` 作为真实动态生成入口，不应该继续停留在旧的 mask 调试面板体验，而应该复用 showcase 已经打磨好的交互，做到运行时体验 1:1。

本文不是重新设计一个新页面，也不是复制一套 showcase 代码。核心策略是：

```text
把 /layer-demo-showcase 已经验证过的 LayerDemoCanvas clean 模式
直接设为 /layer-demo 的正式交互模式。

/layer-demo 继续保留自己的动态 prompt、session、job polling、drill、transition 流程。
/layer-demo-showcase 继续保留自己的静态数据 prepare/showcase 入口。
两者共享同一个 Canvas 学习交互。
```

## 1. 当前结论

### 1.1 两个页面当前不是 1:1

`/layer-demo-showcase` 当前展示的是新交互：

- 画面默认干净。
- 顶部/右侧有标注模式切换。
- 右侧悬浮单词列表常驻。
- 点击对象进入单词详情，而不是只在外部调试面板显示信息。
- 详情卡里有英文名、中文名、音标、句子、中文翻译、相关表达、播放按钮、进入细节页按钮。
- 进入下一层后清空选中态，让新页面保持干净。
- 支持 motion loop video。
- 支持 click/drill 和 transition video。

`/layer-demo` 当前展示的是旧交互：

- Canvas 仍使用默认 `mask` 模式。
- 右侧是独立的 `LayerDemoFeedbackPanel`。
- 右侧面板偏技术调试：mask、grounding、bbox、score、fallback、诊断信息。
- Canvas 内部的右侧单词表没有启用。
- 点击/双击行为和 showcase 不一致。
- 进入下一层后会默认选中第一个 hotspot，容易出现旧式选中态和调试感。

### 1.2 最重要的好消息

showcase 的核心学习交互不是写死在 `/layer-demo-showcase` 页面里的，它已经在公共组件 `components/layer-demo/layer-demo-canvas.tsx` 里。

也就是说，右侧单词表、气泡/标签、详情卡、发音、标注模式这些能力可以直接给 `/layer-demo` 打开，不需要复制一份。

当前 `/layer-demo` 没有这些体验，主要是因为它没有给 `LayerDemoCanvas` 传 showcase 那组参数，并且还保留了旧的 `LayerDemoFeedbackPanel` 双栏结构。

## 2. 对齐目标

### 2.1 用户可见目标

动态 `/layer-demo` 完成后，用户打开页面应该看到：

1. 顶部仍然可以输入 prompt，例如：

   ```text
   生成一个 关于新概念英语的第一章的单词内容 组成一个页面的内容 给人感知一下
   ```

2. 点击生成后，页面不长时间卡在长连接上，而是沿用当前已经实现的异步 job/polling 机制。
3. root 图生成完成后，主画面使用 showcase 的干净 Canvas 体验。
4. 图片内对象可点击、可 hover。
5. 右侧悬浮单词列表展示当前页全部可学习对象。
6. 点击图片对象或右侧单词项后，展示同一套 showcase 单词详情卡。
7. 详情卡里可以播放单词、播放句子、查看中文解释和相关表达。
8. 点击“进入细节页”后，触发 `/layer-demo` 动态 drill 流程，而不是读取 showcase 静态数据。
9. 生成 child node、transition video、track video 时，右侧按钮能显示 busy 状态。
10. 转场播放结束后进入 child node，child node 继续使用同样的 clean 学习交互。

### 2.2 工程目标

- 不新建第二套 Canvas。
- 不把 showcase 静态 JSON、静态 detail frame、静态 transition 逻辑塞进 `/layer-demo`。
- 不破坏 `/layer-demo-showcase` 当前展示效果。
- 不破坏 `/layer-demo` 当前动态 session/job/polling/API 流程。
- 把旧调试面板从主体验里移走，必要时放入折叠调试区。
- 让 `/layer-demo` 和 `/layer-demo-showcase` 在交互参数、点击语义、选中态、右侧单词表上保持一致。

## 3. 涉及文件

### 3.1 必改文件

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
```

### 3.2 可能改动文件

```text
components/layer-demo/layer-demo-feedback-panel.tsx
```

如果选择保留旧调试面板作为开发辅助，可以不改它，只从 `/layer-demo` 主布局中移除或折叠。

### 3.3 不应该改动的文件

```text
app/layer-demo-showcase/page.tsx
components/layer-demo/layer-demo-showcase-workbench.tsx
public/layer-demo-showcase/**
```

这些是 showcase 静态展示链路。除非发现真实 bug，否则不应该为了动态页面对齐去改 showcase。

### 3.4 不需要改动的后端链路

当前任务是交互对齐，不是重新做异步生成。以下文件原则上不需要改：

```text
app/api/layer-demo/session/create/route.ts
app/api/layer-demo/drill/route.ts
app/api/layer-demo/task/status/route.ts
src/server/services/layer-demo-async-workflow.ts
src/server/services/layer-demo-job-store.ts
src/server/services/layer-demo-session-service.ts
types/layer-demo.ts
```

只有当 UI 对齐时发现类型缺字段，才最小化补类型，不主动改后端流程。

## 4. 当前代码事实

### 4.1 Showcase 的 Canvas 调用方式

`components/layer-demo/layer-demo-showcase-workbench.tsx` 当前核心调用是：

```tsx
<LayerDemoCanvas
  page={currentNode}
  selectedHotspotId={selectedHotspotId}
  motionEnabled
  clickMode="drill"
  interactionStyle="clean"
  doubleClickToDrill={false}
  activeTransition={activeTransition}
  activeTransitionHotspot={activeTransitionHotspot}
  activeTrackSet={activeTrackSet}
  hoveredHotspotId={hoveredHotspotId}
  onSelectHotspot={handleSelectHotspot}
  onHoverHotspot={setHoveredHotspotId}
  onDrillHotspot={handleDrillHotspot}
  onTransitionEnded={finishTransition}
  onTransitionCancel={cancelTransition}
/>
```

这组参数就是 showcase 体验的入口。

### 4.2 `/layer-demo` 的 Canvas 调用方式

`components/layer-demo/layer-demo-workbench.tsx` 当前核心调用是：

```tsx
<LayerDemoCanvas
  page={canvasNode}
  selectedHotspotId={selectedHotspotId}
  activeTransition={activeTransition}
  activeTransitionHotspot={activeTransitionHotspot}
  activeTrackSet={activeTrackSet}
  hoveredHotspotId={hoveredHotspotId}
  onSelectHotspot={handleSelectHotspot}
  onHoverHotspot={setHoveredHotspotId}
  onDrillHotspot={handleDrillHotspot}
  onTransitionEnded={finishTransition}
  onTransitionCancel={cancelTransition}
/>
```

它没有传：

```tsx
motionEnabled
clickMode="drill"
interactionStyle="clean"
doubleClickToDrill={false}
```

因此它使用 `LayerDemoCanvas` 的默认值。

### 4.3 Canvas 默认值

`components/layer-demo/layer-demo-canvas.tsx` 当前默认值是：

```tsx
motionEnabled = false
clickMode = "select"
interactionStyle = "mask"
doubleClickToDrill = true
```

这正是旧版 `/layer-demo` 体验的来源。

### 4.4 右侧单词表已经在 Canvas 内

`LayerDemoCanvas` 内部已经有：

```tsx
{cleanMode && !imageFailed && !activeTransition && page.hotspots.length ? (
  <HotspotWordList
    page={page}
    selectedHotspotId={selectedHotspotId}
    hoveredHotspotId={hoveredHotspotId}
    annotationMode={annotationMode}
    expanded={wordListExpanded}
    detailHotspotId={detailHotspotId}
    onAnnotationModeChange={handleAnnotationModeChange}
    onExpandedChange={...}
    onShowDetailHotspot={showWordDetail}
    onDrillHotspot={onDrillHotspot}
    drillBusy={Boolean(activeTransition)}
    ...
  />
) : null}
```

所以右侧单词表不是 showcase 私有能力。只要 `/layer-demo` 传 `interactionStyle="clean"`，它就会出现。

### 4.5 旧反馈面板仍在 `/layer-demo`

`components/layer-demo/layer-demo-workbench.tsx` 当前在 Canvas 右侧渲染：

```tsx
<LayerDemoFeedbackPanel
  page={currentNode}
  selectedHotspot={selectedHotspot}
  depth={currentNode?.depth ?? 0}
  maxDepth={session?.maxDepth ?? 3}
  drillBusy={busy && stage !== "playing_transition"}
  onDrillHotspot={handleDrillHotspot}
/>
```

这个面板可以显示学习信息，但它的产品语气是“点击反馈/调试状态”，不是 showcase 的“沉浸式学习单词表”。

## 5. 差异清单

### 5.1 页面结构差异

| 项目 | `/layer-demo-showcase` | `/layer-demo` | 对齐方式 |
| --- | --- | --- | --- |
| 主区域 | Canvas 全宽 | Canvas + 360px 外部面板 | 改成 Canvas 全宽 |
| 顶部输入 | 无，静态展示 | 有 prompt 输入 | 保留 `/layer-demo` 输入 |
| 面包屑 | 有 | 有 | 保留 |
| 重置按钮 | 有 | 有清空按钮 | 保留但文案可统一 |
| 调试信息 | 默认无 | 底部常驻 status 卡 | 移到折叠/开发区 |

### 5.2 Canvas 参数差异

| 参数 | showcase | layer-demo 当前 | 目标 |
| --- | --- | --- | --- |
| `motionEnabled` | `true` | 默认 `false` | 改为 `true` |
| `clickMode` | `"drill"` | 默认 `"select"` | 改为 `"drill"` |
| `interactionStyle` | `"clean"` | 默认 `"mask"` | 改为 `"clean"` |
| `doubleClickToDrill` | `false` | 默认 `true` | 改为 `false` |

### 5.3 点击行为差异

Showcase clean 模式下：

- 点击 hotspot button 会调用 `showWordDetail(hotspot)`。
- `showWordDetail` 会展开右侧单词列表并进入详情。
- 详情卡里的“进入细节页”按钮会调用 `onDrillHotspot`。
- Canvas 的 `onClickCapture` 在 `clickMode="drill"` 时也可能直接 drill。
- `data-layer-demo-control="true"` 的控件不会触发 capture drill。

`/layer-demo` 当前旧模式下：

- 点击 hotspot 通常只是选中。
- 双击可能 drill。
- 外部 `LayerDemoFeedbackPanel` 有“进入细节”按钮。

目标应该和 showcase 一致。为了最小改动，先直接复用 showcase 参数。后续如果觉得“点图直接 drill”过快，再单独统一 click 策略，但第一轮先保持 showcase 现状。

### 5.4 选中态差异

Showcase 进入 child 后：

```tsx
setSelectedHotspotId(null)
```

`/layer-demo` 当前进入 node 后：

```tsx
setSelectedHotspotId(input.node.hotspots[0]?.id ?? null)
```

或者 transition 结束后：

```tsx
setSelectedHotspotId(childNode.hotspots[0]?.id ?? null)
```

这会导致新页面刚进入就默认选中第一个对象。对于旧面板有意义，但对 clean 学习体验不一致。目标应改为：

```tsx
setSelectedHotspotId(null)
```

这样每一层进入时都是干净状态，由用户通过图中对象或右侧单词表选择。

### 5.5 Busy 状态差异

`/layer-demo` 有动态异步任务：

- root image job
- detail image job
- transition video job
- track video job

当前外部 `LayerDemoFeedbackPanel` 接收：

```tsx
drillBusy={busy && stage !== "playing_transition"}
```

但 Canvas 内部 `HotspotWordList` 当前只收到：

```tsx
drillBusy={Boolean(activeTransition)}
```

这对 showcase 足够，因为 showcase 基本是静态数据；但对 `/layer-demo` 不够。动态页面正在生成 child 时，右侧 clean 单词详情里的“进入细节页”按钮也应该禁用和显示 loading。

需要给 `LayerDemoCanvas` 增加 `drillBusy?: boolean`，然后传给 `HotspotWordList`。

### 5.6 Debug 信息差异

`/layer-demo` 底部有常驻技术状态：

- Node
- Depth
- Hotspots
- Masks
- Transition
- Track
- Warnings

这些对开发有价值，但对用户不是学习体验。目标是：

- 默认不占据主视觉。
- 可以折叠在“调试信息”里。
- 或者只在开发环境显示。

第一轮最快推进可以先把它保留在 Canvas 下方，但不再让旧反馈面板占右侧。第二轮再折叠 debug。

### 5.7 静态数据 prepare 差异

Showcase 有 `prepareShowcaseData`，它会把静态 detail frame、detail node、kling transition summary 合并进 session。

动态 `/layer-demo` 不应该复制这段。

动态页面应该继续依赖：

```text
/api/layer-demo/session/create
/api/layer-demo/drill
/api/layer-demo/task/status
```

也就是说，UI 对齐只复用 Canvas 交互，不复用 showcase 静态数据装配。

## 6. 总体技术路线

推荐路线：

```text
LayerDemoWorkbench
  保留：prompt 输入、生成按钮、reset、breadcrumb、session/job/polling
  修改：Canvas 参数切到 showcase clean 模式
  修改：主布局改为 Canvas 全宽
  删除/折叠：LayerDemoFeedbackPanel 主右栏
  修改：进入 node 后不默认选第一个 hotspot

LayerDemoCanvas
  新增：drillBusy prop
  修改：HotspotWordList 的 drillBusy = 外部 busy || Boolean(activeTransition)
  保留：showcase 当前所有 clean UI

LayerDemoFeedbackPanel
  不作为主体验使用
  可选：保留为 debug panel
```

## 7. 详细实施步骤

### Step 1：把 `/layer-demo` Canvas 切到 showcase clean 模式

文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

把当前 Canvas 调用从：

```tsx
<LayerDemoCanvas
  page={canvasNode}
  selectedHotspotId={selectedHotspotId}
  activeTransition={activeTransition}
  ...
/>
```

改成：

```tsx
<LayerDemoCanvas
  page={canvasNode}
  selectedHotspotId={selectedHotspotId}
  motionEnabled
  clickMode="drill"
  interactionStyle="clean"
  doubleClickToDrill={false}
  activeTransition={activeTransition}
  activeTransitionHotspot={activeTransitionHotspot}
  activeTrackSet={activeTrackSet}
  hoveredHotspotId={hoveredHotspotId}
  onSelectHotspot={handleSelectHotspot}
  onHoverHotspot={setHoveredHotspotId}
  onDrillHotspot={handleDrillHotspot}
  onTransitionEnded={finishTransition}
  onTransitionCancel={cancelTransition}
/>
```

这一步会立刻打开：

- 干净画面模式。
- 右侧悬浮单词表。
- 标注模式按钮。
- 标签/气泡。
- 单词详情卡。
- 句子播放。
- 相关表达播放。
- clean 模式按钮样式。

这是最快看到效果的一步。

### Step 2：移除主右栏 `LayerDemoFeedbackPanel`

文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

当前布局：

```tsx
<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
  <LayerDemoCanvas ... />
  <LayerDemoFeedbackPanel ... />
</div>
```

目标布局：

```tsx
<div className="min-w-0">
  <LayerDemoCanvas ... />
</div>
```

同时删除未使用 import：

```tsx
import { LayerDemoFeedbackPanel } from "@/components/layer-demo/layer-demo-feedback-panel"
```

如果仍想保留调试面板，建议不要放右栏，而是后续加一个折叠区：

```tsx
<details className="rounded-lg border border-border bg-card p-4 text-xs text-muted-foreground shadow-sm">
  <summary className="cursor-pointer text-sm font-medium text-foreground">
    调试信息
  </summary>
  ...
</details>
```

第一轮为了最快对齐，可以先只移除右栏，底部现有 debug status 暂时保留。

### Step 3：给 Canvas 增加动态 drill busy

文件：

```text
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-workbench.tsx
```

#### 3.1 修改 Canvas props 类型

在 `LayerDemoCanvasProps` 加：

```tsx
drillBusy?: boolean
```

目标结构：

```tsx
type LayerDemoCanvasProps = {
  page: LayerDemoPage | null
  selectedHotspotId: string | null
  motionEnabled?: boolean
  clickMode?: "select" | "drill"
  interactionStyle?: "mask" | "clean"
  doubleClickToDrill?: boolean
  drillBusy?: boolean
  activeTransition?: LayerDemoTransition | null
  ...
}
```

#### 3.2 解构默认值

在 `LayerDemoCanvas` 参数里加：

```tsx
drillBusy = false,
```

#### 3.3 传给 `HotspotWordList`

当前：

```tsx
drillBusy={Boolean(activeTransition)}
```

改成：

```tsx
drillBusy={drillBusy || Boolean(activeTransition)}
```

这样动态生成 child/transition 时，单词详情卡里的“进入细节页”按钮能正确禁用。

#### 3.4 Workbench 传入 busy

在 `/layer-demo` 的 Canvas 调用里加：

```tsx
drillBusy={busy && stage !== "playing_transition"}
```

注意这里不要把 `playing_transition` 当成 drillBusy，因为 transition 播放阶段 Canvas 已经由 `activeTransition` 控制遮罩和播放态。

### Step 4：进入新 node 后清空选中态

文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

#### 4.1 修改 `applySessionNode`

当前：

```tsx
setSelectedHotspotId(input.node.hotspots[0]?.id ?? null)
```

改为：

```tsx
setSelectedHotspotId(null)
```

#### 4.2 修改 root ready 后状态

当前 root ready 后：

```tsx
setSelectedHotspotId(data.rootNode.hotspots[0]?.id ?? null)
```

改为：

```tsx
setSelectedHotspotId(null)
```

#### 4.3 修改 `finishTransition`

当前：

```tsx
setSelectedHotspotId(childNode.hotspots[0]?.id ?? null)
```

改为：

```tsx
setSelectedHotspotId(null)
```

#### 4.4 修改 `navigateNode`

当前：

```tsx
setSelectedHotspotId(node.hotspots[0]?.id ?? null)
```

改为：

```tsx
setSelectedHotspotId(null)
```

这样行为和 showcase 保持一致：进入任何页面都先是干净状态。

### Step 5：调整 `/layer-demo` 外层布局密度

文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

当前外层：

```tsx
<section className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 md:py-10">
```

showcase 外层：

```tsx
<section className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 md:py-8">
```

目标可以改成接近 showcase：

```tsx
<section className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 md:py-8">
```

输入区可以保留当前双栏：

```tsx
<div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
  prompt card
  intro/status card
</div>
```

主 Canvas 必须全宽，不再跟旧反馈面板并排。

### Step 6：处理底部 debug status

文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

当前底部 status 卡对开发有用，但对用户干扰比较强。

推荐做法：

```tsx
{currentNode ? (
  <details className="rounded-lg border border-border bg-card p-4 text-xs text-muted-foreground shadow-sm">
    <summary className="cursor-pointer text-sm font-medium text-foreground">
      调试信息
    </summary>
    <div className="mt-3 grid gap-2 md:grid-cols-6">
      ...
    </div>
  </details>
) : null}
```

如果想最快推进，Step 6 可以放到第二批，不阻塞 1:1 主体验。第一批只要右侧旧 panel 不再占主栏即可。

### Step 7：保留 `/layer-demo-showcase` 作为视觉基准

改完 `/layer-demo` 后，不应该把 showcase 删除或弱化。它有两个作用：

1. 作为静态无等待的展示页。
2. 作为动态 `/layer-demo` 的交互基准页面。

后续每次改交互，都应先问：

```text
这个改动是否会让 /layer-demo 和 /layer-demo-showcase 的 Canvas 体验分叉？
```

如果会分叉，就应该优先把能力做成 `LayerDemoCanvas` 的共享参数或共享默认行为，而不是只改某一个 workbench。

## 8. 每个功能如何加入

### 8.1 右侧单词表

来源：

```text
components/layer-demo/layer-demo-canvas.tsx
HotspotWordList
```

加入方式：

```tsx
interactionStyle="clean"
```

注意点：

- 不要复制 `HotspotWordList`。
- 不要在 `LayerDemoWorkbench` 里手写第二个单词表。
- 单词表依赖 `page.hotspots` 里的学习字段。
- 如果某些动态生成的 hotspot 学习字段不完整，应补后端数据生成或显示兜底，而不是另写 UI。

### 8.2 气泡/标签

来源：

```text
LayerDemoCanvas
HotspotInlineLabels
ANNOTATION_MODE_OPTIONS
annotationMode
```

加入方式：

```tsx
interactionStyle="clean"
```

默认 `annotationMode` 当前是：

```tsx
useState<AnnotationMode>("labels")
```

所以 clean 模式一打开，默认就是标签模式。

注意点：

- 标签位置已经有避让逻辑。
- 不要在 `/layer-demo` 外层再叠一套标签。
- 如果要改标签样式，应改 Canvas 内共享实现，保证 showcase 和动态页一起变。

### 8.3 单词详情卡

来源：

```text
HotspotWordList detail view
showWordDetail(hotspot)
hotspotDisplay(hotspot)
```

加入方式：

- clean 模式下点击 hotspot button 会调用 `showWordDetail`。
- 右侧 list item 点击也会进入 detail view。

依赖数据：

```text
hotspot.label
hotspot.zhLabel
hotspot.sentence
hotspot.translation
hotspot.detail.title
hotspot.detail.summary
hotspot.detail.vocabulary
```

注意点：

- 动态 prompt 生成的热点必须保证这些字段质量。
- 如果某些字段缺失，`hotspotDisplay` 应该继续兜底展示，不应该导致 UI 空白。

### 8.4 发音播放

来源：

```text
playOpenFlipbookAudio(...)
/api/pronunciation?word=...&type=us
```

加入方式：

- clean detail view 已经调用播放。
- 只要右侧单词表启用，发音能力自动启用。

注意点：

- 不做自动播放。
- 空字符串不播放。
- 点击句子播放句子。
- 点击单词播放单词或短语。

### 8.5 进入细节页

来源：

```text
HotspotWordList detail view
onDrillHotspot(detailHotspot)
LayerDemoWorkbench.handleDrillHotspot
```

加入方式：

- `/layer-demo` 继续传现有 `handleDrillHotspot`。
- Canvas detail view 会调用它。
- `handleDrillHotspot` 继续走动态 API。

注意点：

- Button busy 状态必须通过新增 `drillBusy` prop 补上。
- 不要把 showcase 的静态 transition fallback 复制到动态页。

### 8.6 Motion loop

来源：

```text
motionEnabled
page.loopVideoUrl
```

加入方式：

```tsx
motionEnabled
```

注意点：

- 如果动态 node 没有 `loopVideoUrl`，不会显示 video，仍显示 image。
- 因此打开 `motionEnabled` 是安全的。
- showcase 有静态 loop video 时会展示 video。
- `/layer-demo` 后续如果生成 loop video，可以自动吃到这条能力。

### 8.7 转场播放

来源：

```text
activeTransition
activeTransitionHotspot
activeTrackSet
LayerDemoTransitionOverlay
onTransitionEnded
```

加入方式：

- `/layer-demo` 当前已经传这些字段。
- 保持不变。

注意点：

- clean mode 下 activeTransition 时会隐藏单词表。
- transition 完成后进入 child node。
- child node 选中态应清空。

### 8.8 调试信息

来源：

```text
LayerDemoFeedbackPanel
底部 currentNode diagnostics card
```

加入方式：

- 主体验不再使用 `LayerDemoFeedbackPanel`。
- 底部 diagnostics 可以改成 `details`。

注意点：

- 不要直接删除所有 diagnostics，因为后续排查模型质量仍有用。
- 默认视觉上不要让它像产品主能力。

## 9. 推荐最快推进路径

### 第一批：30 分钟内拿到 80% 对齐

目标：用户一打开 `/layer-demo`，立刻感觉它和 showcase 是同一套东西。

改动：

1. `LayerDemoWorkbench` 给 `LayerDemoCanvas` 加 showcase 参数：

   ```tsx
   motionEnabled
   clickMode="drill"
   interactionStyle="clean"
   doubleClickToDrill={false}
   ```

2. 移除主右栏 `LayerDemoFeedbackPanel`。
3. 主 Canvas 改成全宽。
4. 删除 `LayerDemoFeedbackPanel` import。

这一步风险最低、收益最高。

### 第二批：1 小时内补动态状态一致性

目标：动态生成 child 时，clean 右侧详情按钮状态正确。

改动：

1. `LayerDemoCanvasProps` 增加 `drillBusy?: boolean`。
2. `LayerDemoCanvas` 解构 `drillBusy = false`。
3. `HotspotWordList` 使用：

   ```tsx
   drillBusy={drillBusy || Boolean(activeTransition)}
   ```

4. `/layer-demo` Canvas 调用传：

   ```tsx
   drillBusy={busy && stage !== "playing_transition"}
   ```

### 第三批：1 小时内补行为细节 1:1

目标：进入新页面后的初始状态与 showcase 一致。

改动：

1. `applySessionNode` 不默认选第一个 hotspot。
2. root ready 后不默认选第一个 hotspot。
3. `finishTransition` 后不默认选第一个 hotspot。
4. `navigateNode` 后不默认选第一个 hotspot。

统一改成：

```tsx
setSelectedHotspotId(null)
```

### 第四批：半小时内整理调试区

目标：产品体验干净，但开发信息仍可看。

改动：

1. 把底部 debug card 包进 `details`。
2. 默认收起。
3. summary 文案用 `调试信息`。

这一步可以延后，不影响主体验对齐。

## 10. 代码级修改草案

### 10.1 `LayerDemoCanvasProps`

目标草案：

```tsx
type LayerDemoCanvasProps = {
  page: LayerDemoPage | null
  selectedHotspotId: string | null
  motionEnabled?: boolean
  clickMode?: "select" | "drill"
  interactionStyle?: "mask" | "clean"
  doubleClickToDrill?: boolean
  drillBusy?: boolean
  activeTransition?: LayerDemoTransition | null
  activeTransitionHotspot?: LayerDemoHotspot | null
  activeTrackSet?: LayerDemoVideoTrackSet | null
  hoveredHotspotId?: string | null
  onSelectHotspot: (hotspot: LayerDemoHotspot) => void
  onHoverHotspot?: (hotspotId: string | null) => void
  onDrillHotspot?: (hotspot: LayerDemoHotspot) => void
  onTransitionEnded?: () => void
  onTransitionCancel?: () => void
}
```

### 10.2 `LayerDemoCanvas` 解构

目标草案：

```tsx
export function LayerDemoCanvas({
  page,
  selectedHotspotId,
  motionEnabled = false,
  clickMode = "select",
  interactionStyle = "mask",
  doubleClickToDrill = true,
  drillBusy = false,
  activeTransition,
  activeTransitionHotspot,
  activeTrackSet,
  hoveredHotspotId: controlledHoveredHotspotId,
  onSelectHotspot,
  onHoverHotspot,
  onDrillHotspot,
  onTransitionEnded,
  onTransitionCancel,
}: LayerDemoCanvasProps) {
  ...
}
```

### 10.3 `HotspotWordList` busy

目标草案：

```tsx
<HotspotWordList
  ...
  drillBusy={drillBusy || Boolean(activeTransition)}
  ...
/>
```

### 10.4 `/layer-demo` Canvas 调用

目标草案：

```tsx
<div className="min-w-0">
  <LayerDemoCanvas
    page={canvasNode}
    selectedHotspotId={selectedHotspotId}
    motionEnabled
    clickMode="drill"
    interactionStyle="clean"
    doubleClickToDrill={false}
    drillBusy={busy && stage !== "playing_transition"}
    activeTransition={activeTransition}
    activeTransitionHotspot={activeTransitionHotspot}
    activeTrackSet={activeTrackSet}
    hoveredHotspotId={hoveredHotspotId}
    onSelectHotspot={handleSelectHotspot}
    onHoverHotspot={setHoveredHotspotId}
    onDrillHotspot={handleDrillHotspot}
    onTransitionEnded={finishTransition}
    onTransitionCancel={cancelTransition}
  />
</div>
```

### 10.5 移除主右栏

删除：

```tsx
<LayerDemoFeedbackPanel ... />
```

删除 import：

```tsx
import { LayerDemoFeedbackPanel } from "@/components/layer-demo/layer-demo-feedback-panel"
```

如果 `selectedHotspot` 只给旧 panel 用，删除后也要删除对应 `useMemo`：

```tsx
const selectedHotspot = useMemo(...)
```

### 10.6 清空默认选中

把这些位置全部统一：

```tsx
setSelectedHotspotId(null)
```

替换掉：

```tsx
setSelectedHotspotId(node.hotspots[0]?.id ?? null)
setSelectedHotspotId(childNode.hotspots[0]?.id ?? null)
setSelectedHotspotId(data.rootNode.hotspots[0]?.id ?? null)
setSelectedHotspotId(input.node.hotspots[0]?.id ?? null)
```

## 11. 风险和处理

### 11.1 `clickMode="drill"` 可能导致点击图像直接 drill

当前 `LayerDemoCanvas` 有 `onClickCapture`：

```tsx
if (clickMode !== "drill" || !onDrillHotspot) return
...
onDrillHotspot(hotspot)
```

同时 hotspot button 在 clean mode 下：

```tsx
showWordDetail(hotspot)
return
```

由于 capture 在 button onClick 前执行，某些点击可能会先触发 drill。这是 showcase 当前行为的一部分。

如果严格目标是“只有详情卡里的按钮才能进入细节页”，可以把 clean 模式下的 capture drill 关掉，例如增加参数：

```tsx
directImageClickDrills?: boolean
```

但第一轮不建议引入新策略。因为用户目标是 1:1 复制 showcase，先照 showcase 参数走。等对齐后，再决定是否把 showcase 和 layer-demo 一起改成“只通过详情按钮 drill”。

### 11.2 旧面板移除后，部分诊断入口消失

处理：

- 不删除 `LayerDemoFeedbackPanel` 文件。
- 先只从 `/layer-demo` 主布局移除。
- 底部 diagnostics 保留或折叠。
- 如果排查需要，可以临时把旧面板作为 debug panel 恢复。

### 11.3 动态数据字段质量不如 showcase

Showcase 的静态数据经过打磨，动态 prompt 生成的数据可能出现：

- `zhLabel` 不自然。
- `sentence` 太长。
- `translation` 缺失。
- `detail.vocabulary` 为空。
- `detail.summary` 过长。

处理顺序：

1. UI 先用现有 `hotspotDisplay` 兜底，不让页面坏。
2. 如果内容质量明显差，再改 prompt/service，保证 hotspot 学习字段完整。
3. 不在 UI 层硬编码“新概念英语”或某个主题。

### 11.4 `motionEnabled` 对动态页是否安全

安全。

Canvas 只有在 page 有 `loopVideoUrl` 时才显示 video：

```tsx
motionEnabled && page && "loopVideoUrl" in page
```

动态 node 没有 loop video 时仍显示 image，不会破坏当前流程。

### 11.5 异步 transition 晚到的问题

动态 `/layer-demo` 已经有异步任务机制。可能出现：

- child node ready，但 transition video 还在后台生成。
- 用户已经进入 child node，后续 transition 才 ready。

第一轮 UI 对齐不改变这个策略。不要为了 showcase 静态转场强行让动态页等待所有任务完成。用户之前已经明确指出不能一直长连接挂着，因此异步 job/polling 是正确方向。

## 12. 验收口径

### 12.1 代码层面

完成后应满足：

- `/layer-demo` 的 `LayerDemoCanvas` 传入 showcase clean 参数。
- `/layer-demo` 主区域不再渲染 `LayerDemoFeedbackPanel` 作为右栏。
- `LayerDemoCanvas` 支持外部 `drillBusy`。
- `HotspotWordList` 的 button busy 同时受外部 busy 和 activeTransition 控制。
- `/layer-demo` 进入 root/child/navigate 后默认不选中第一个 hotspot。
- `/layer-demo-showcase` 的 Canvas 调用保持不变。
- 没有新增第三方依赖。
- 没有复制 `HotspotWordList` 或 `HotspotInlineLabels`。

### 12.2 用户可见层面

完成后用户应看到：

- `/layer-demo` 生成完成后，画面像 showcase 一样干净。
- 右侧悬浮单词列表出现在 Canvas 内，而不是外部旧面板。
- 标签/气泡模式可用。
- 点击对象能打开单词详情。
- 详情里有发音、句子、中文、相关表达、进入细节页。
- 进入细节页按钮在动态生成时会 loading/禁用。
- 转场播放时单词表不会遮挡视频。
- 进入下一层后画面不默认选中第一个对象。
- 底部技术信息不会抢占主要学习体验。

### 12.3 不属于本轮验收

以下不作为本轮必须完成：

- 重新生成 showcase 静态素材。
- 改 `/layer-demo-showcase` 的数据 prepare 逻辑。
- 改后端图片生成 prompt。
- 改 autolabel/SAM/transition 生成质量。
- 新增移动端 bottom sheet。
- 新增测试框架或新依赖。

## 13. 推荐最终结构

对齐后结构应是：

```text
/layer-demo
  app/layer-demo/page.tsx
    -> LayerDemoWorkbench
      -> prompt input
      -> async create session
      -> poll root/detail/transition jobs
      -> breadcrumb
      -> LayerDemoCanvas clean mode
        -> clean image / loop video
        -> inline labels
        -> hover learning card
        -> hotspot word list
        -> detail panel
        -> drill button
        -> transition overlay
      -> collapsed diagnostics

/layer-demo-showcase
  app/layer-demo-showcase/page.tsx
    -> read static showcase JSON
    -> LayerDemoShowcaseWorkbench
      -> prepare static data
      -> breadcrumb/reset
      -> LayerDemoCanvas clean mode
```

关键点：

```text
两个页面都通过 LayerDemoCanvas clean mode 获得 1:1 学习交互。
差异只保留在数据来源和任务调度：
  /layer-demo = 动态 API + async jobs
  /layer-demo-showcase = 静态 JSON + 本地 assets
```

## 14. 推进建议

优先级从高到低：

1. 先做 Canvas 参数对齐和移除旧右栏。
2. 再做 `drillBusy` prop。
3. 再做默认选中态清空。
4. 最后折叠 debug status。

不要一开始就重构组件目录，也不要拆 `HotspotWordList`。当前最快、最稳的路径是小改 `LayerDemoWorkbench` 和 `LayerDemoCanvas`，让动态入口直接吃到 showcase 已经打磨过的共享交互。

如果后续要继续完善，可以再做两个增强：

1. 把 `interactionStyle="clean"` 设成 `/layer-demo` 的默认产品模式，保留旧 `mask` 模式作为 dev/debug 开关。
2. 把“直接点击图像是否 drill”抽成显式参数，让 showcase 和动态页统一成更清晰的学习路径。

但这两个增强不阻塞当前 1:1 对齐。
