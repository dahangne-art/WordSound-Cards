# OpenFlipbook 干净 Hover 学习面板改造方案

## 1. 改造目标

当前 OpenFlipbook 已经能生成页面、识别热点、生成 mask、生成右侧学习内容和进入下一层。下一步要改的是交互体验：

- 图片画面保持干净，不再默认显示对象轮廓、mask、边框或半透明覆盖层。
- 用户把鼠标移动到可点击对象上时，只通过 cursor、右上角学习预览卡、右侧 list 高亮来提示“这里可以学”。
- hover 右上角预览卡展示英文名、中文名、发音按钮、英文句子、中文翻译。
- 英文名、英文句子都可以点击播放音频。
- 点击图片对象只做“选中对象”，不直接进入下一层。
- 右侧固定展示当前页全部可学习对象 list。
- 右侧 list 支持 hover 高亮和 click 选中。
- 右侧选中后展示完整学习卡，包括单词、句子、解释、useful words、detail bullets 和进入细节页按钮。
- “进入细节页”按钮才触发 drill，生成下一层 detail page 和转场。

核心原则：

> 图片负责吸引和探索，学习内容集中在 hover 预览卡和右侧面板里。  
> mask 继续作为命中区域和调试依据，但不作为默认视觉层展示给用户。

## 2. 最终用户体验

### 2.1 初始状态

用户输入任意主题后，页面生成一张视觉优先的图。

左侧：

- 显示原图或 loop video。
- 没有轮廓。
- 没有热点框。
- 没有红色边缘。
- 没有遮罩层。

右侧：

- 顶部展示当前页面标题。
- 展示当前页面识别出的对象列表。
- 每个对象展示英文名、中文名、category。
- 如果尚未选中对象，下方展示引导文案。

### 2.2 Hover 图片对象

用户鼠标移动到可点击对象上：

- cursor 变成 `pointer`。
- 左侧图片仍然干净，不显示轮廓。
- 图片右上角出现学习预览卡。
- 右侧对象 list 中对应 item 进入 hover 高亮状态。

右上角预览卡内容：

- 英文名，例如 `Pier`
- 中文名，例如 `栈桥`
- category，例如 `landmark`
- 发音按钮，点击播放 `pronunciationText`
- 英文句子，例如 `The pier stretches into the sea.`
- 中文翻译，例如 `栈桥延伸到海里。`

英文句子必须可以点击播放：

- 点击句子本身播放句子音频。
- 发音按钮播放单词或短语。
- 不做自动播放，避免用户扫过多个对象时声音混乱。

### 2.3 Click 图片对象

用户点击图片对象：

- 不直接 drill。
- 当前对象变成 selected hotspot。
- 右侧 list 中该对象进入选中态。
- 右侧展示完整学习卡。
- 图片右上角 hover 卡可以继续显示，或点击后短暂保留。

### 2.4 Click 右侧 list 对象

用户点击右侧对象 list：

- 与点击图片对象行为一致。
- 只选中对象。
- 不生成下一层。
- 右侧完整学习卡更新为该对象内容。
- 左侧图片不显示轮廓，只保持 selected 状态的数据同步。

### 2.5 点击进入细节页

用户在右侧完整学习卡里点击“进入细节页”：

- 才调用 `onDrillHotspot`。
- 生成 detail page。
- 生成 parent -> child 首尾帧转场。
- 转场结束后定格到 child image。
- child image 再重新识别对象和学习内容。

## 3. 数据模型使用方式

不需要先新增大模型字段，当前 `OpenFlipbookHotspot.learningOverlay` 已经够用。

核心字段：

```ts
type OpenFlipbookLearningOverlay = {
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
```

hover 预览卡使用：

- `learningOverlay.enName`
- `learningOverlay.zhName`
- `learningOverlay.category`
- `learningOverlay.pronunciationText`
- `learningOverlay.simpleEnglishSentence`
- `learningOverlay.chineseTranslation`

右侧完整学习卡使用：

- 上面全部字段。
- `contextNote`
- `usefulVocabulary`
- `detailBullets`
- `nextPageTitle`
- 旧字段 `detail` 作为 fallback。

## 4. 组件改造总览

需要改的组件：

- `components/layer-demo/layer-demo-canvas.tsx`
- `components/openflipbook/openflipbook-canvas.tsx`
- `components/openflipbook/openflipbook-detail-panel.tsx`
- `components/openflipbook/openflipbook-workbench.tsx`

可选新增组件：

- `components/openflipbook/openflipbook-hover-card.tsx`
- `components/openflipbook/openflipbook-hotspot-list.tsx`
- `components/openflipbook/openflipbook-learning-card.tsx`

推荐做法：

先在现有文件里完成逻辑，确认体验跑通后，再拆组件。不要一开始就抽太多组件。

## 5. Canvas 改造方案

### 5.1 新增显示模式

给 `LayerDemoCanvas` 增加参数：

```ts
interactionStyle?: "mask" | "clean"
```

默认：

- layer-demo 保持 `"mask"`，不影响已有调试 demo。
- OpenFlipbook 使用 `"clean"`。

行为：

- `mask`：沿用原来的 mask、contour、bbox hover 展示。
- `clean`：不显示 mask、contour、bbox hover 视觉层，只保留命中和 cursor。

### 5.2 保留命中逻辑

不要删除：

- `pickHotspotAtPoint`
- bbox/mask hit-test
- `hoveredHotspotId`
- `selectedHotspotId`

原因：

- hover 预览卡需要知道当前对象。
- 右侧 list 高亮需要知道当前对象。
- click 选中需要知道当前对象。
- debug 模式仍然可能需要 mask。

### 5.3 clean 模式下隐藏视觉层

这些在 clean 模式不展示：

- `activeHotspot.mask.maskUrl` 图片层。
- contour SVG polygon。
- hotspot button 的 hover 背景。
- hotspot button 的边框。
- hotspot button 内部 label。

保留：

- hotspot button 覆盖层。
- `cursor-pointer`。
- focus-visible ring 可以保留用于键盘可访问性，但普通 mouse hover 不出现边框。

### 5.4 cursor 行为

当 hover 命中 hotspot：

- 整个 canvas 或命中的 hotspot button 显示 `cursor-pointer`。

实现方式：

- button class 固定 `cursor-pointer`。
- 非 hotspot 区域保持默认 cursor。

### 5.5 Hover 学习预览卡

在 `LayerDemoCanvas` 内部根据 `hoveredHotspot` 渲染右上角固定卡。

只在这些条件显示：

- `interactionStyle === "clean"`
- `hoveredHotspot` 存在。
- 没有 active transition。
- 图片未失败。

位置：

- canvas 右上角。
- `top-3 right-3`
- 最大宽度约 `300px`。
- 不跟随鼠标。

原因：

- 固定位置稳定。
- 不挡住鼠标附近目标。
- 不出现追随鼠标导致的抖动。

### 5.6 Hover 卡内容

建议结构：

```tsx
<div>
  <div>
    <p>Pier</p>
    <p>栈桥</p>
    <button>播放单词</button>
  </div>
  <button>
    The pier stretches into the sea.
  </button>
  <p>栈桥延伸到海里。</p>
</div>
```

交互：

- 单词播放按钮：播放 `pronunciationText`。
- 英文句子按钮：播放 `simpleEnglishSentence`。
- 点击 hover 卡里的按钮时要 `event.stopPropagation()`，避免触发 canvas click。

### 5.7 音频播放函数

当前 `OpenFlipbookDetailPanel` 里已有：

```ts
function playPronunciation(text: string) {
  const audio = new Audio(`/api/pronunciation?word=${encodeURIComponent(text.trim())}&type=us`)
  void audio.play().catch(() => undefined)
}
```

需要抽到共享文件：

```ts
components/openflipbook/openflipbook-audio.ts
```

建议函数：

```ts
export function playOpenFlipbookAudio(text: string) {
  if (!text.trim()) return
  const audio = new Audio(`/api/pronunciation?word=${encodeURIComponent(text.trim())}&type=us`)
  void audio.play().catch(() => undefined)
}
```

后续 hover 卡和右侧学习卡都复用这个函数。

## 6. OpenFlipbookCanvas 改造方案

`OpenFlipbookCanvas` 包装 `LayerDemoCanvas` 时传：

```tsx
interactionStyle="clean"
```

还需要把 `hoveredHotspotId`、`onHoverHotspot` 继续传进去。

这样 OpenFlipbook 页面默认就是干净模式。

`/layer-demo-showcase` 如果直接用 `LayerDemoCanvas`，默认仍然是 mask 模式，不被破坏。

## 7. 右侧 Detail Panel 改造方案

### 7.1 新增选择回调

`OpenFlipbookDetailPanelProps` 增加：

```ts
hoveredHotspotId?: string | null
selectedHotspotId?: string | null
onSelectHotspot?: (hotspot: OpenFlipbookHotspot) => void
```

`OpenFlipbookWorkbench` 传入：

```tsx
hoveredHotspotId={hoveredHotspotId}
selectedHotspotId={selectedHotspotId}
onSelectHotspot={handleSelectHotspot}
```

### 7.2 右侧 list 不再 drill

当前未选中时，list item 的 `onClick` 是：

```tsx
onClick={() => onDrillHotspot?.(hotspot)}
```

需要改成：

```tsx
onClick={() => onSelectHotspot?.(hotspot)}
```

这样右侧 list 点击只是选中，不进入下一层。

### 7.3 右侧 list 永远展示

当前逻辑是：

- 没有 selectedHotspot 时显示 list。
- 有 selectedHotspot 时显示学习卡，但 list 消失。

建议改成：

- list 永远在右侧顶部展示。
- selectedHotspot 学习卡在 list 下方展示。

原因：

- 用户随时知道当前页有哪些对象。
- 用户可以快速切换学习对象。
- hover 时 list 能高亮。

### 7.4 list item 状态

每个 item 有三种状态：

- normal
- hovered
- selected

优先级：

- selected 最强。
- hovered 次之。
- normal 最弱。

视觉建议：

- selected：左侧 3px primary 色条 + `bg-primary/10`。
- hovered：`bg-secondary` 或 `border-primary/30`。
- normal：`bg-background`。

不要使用大面积强色，否则会抢右侧学习卡注意力。

### 7.5 list item 内容

每个 item 展示：

- 英文名
- 中文名
- category
- 可选 confidence 小字

示例：

```text
Pier
栈桥 · landmark
```

### 7.6 完整学习卡

选中对象后展示完整学习卡：

顶部：

- 英文名
- 中文名
- category
- 播放单词按钮

句子区：

- 英文句子本身做成可点击按钮。
- 点击句子播放句子。
- 旁边可以有播放 icon。
- 下方展示中文翻译。

上下文区：

- `contextNote`

Useful Words：

- 每个词也可以做成可点击播放。
- 如果 `example` 存在，也可以点击播放 example。

Detail Bullets：

- 2-4 条短说明。

CTA：

- `进入细节：xxx`
- 只有这个按钮触发 drill。

## 8. Workbench 改造方案

### 8.1 传递 hovered/selected

当前 `OpenFlipbookWorkbench` 已维护：

```ts
selectedHotspotId
hoveredHotspotId
```

需要把它们传到右侧 panel：

```tsx
<OpenFlipbookDetailPanel
  node={currentNode}
  selectedHotspot={selectedHotspot}
  selectedHotspotId={selectedHotspotId}
  hoveredHotspotId={hoveredHotspotId}
  onSelectHotspot={handleSelectHotspot}
  ...
/>
```

### 8.2 图片 click 行为保持 select

当前 `LayerDemoCanvas` 默认 `clickMode="select"`，OpenFlipbook 没传 `clickMode`，所以图片 click 已经是 select。

需要确认：

- 单击图片对象只调用 `onSelectHotspot`。
- 双击才 drill 的能力可以保留，但建议 OpenFlipbook clean 模式禁用双击 drill，避免用户误触。

可选新增：

```ts
doubleClickToDrill?: boolean
```

OpenFlipbook 传 `false`。

## 9. 音频交互规则

### 9.1 不自动播放

任何 hover 都不自动播放。

原因：

- 鼠标扫过多个对象会连续响。
- 用户无法控制。
- 浏览器可能限制自动播放。

### 9.2 可点击播放项

这些内容可点击播放：

- hover 卡的单词按钮。
- hover 卡的英文句子。
- 右侧完整卡的单词按钮。
- 右侧完整卡的英文句子。
- useful words 的英文词。
- useful words 的 example，如果有。

### 9.3 播放内容选择

单词按钮：

```ts
overlay.pronunciationText || hotspot.pronunciationText || hotspot.label
```

句子按钮：

```ts
overlay.simpleEnglishSentence || hotspot.sentence
```

Useful Word：

```ts
item.word
```

Example：

```ts
item.example
```

### 9.4 后续可升级

当前走 `/api/pronunciation`。

后续如果接 TTS：

- 可以给 `OpenFlipbookLearningOverlay` 增加 `sentenceAudioUrl`。
- 可以给 `usefulVocabulary` 增加 `audioUrl`。
- UI 逻辑保持不变：优先播放已有 audioUrl，没有则调用 `/api/pronunciation`。

## 10. 视觉设计建议

### 10.1 Hover 预览卡

风格：

- 小卡片。
- 半透明背景。
- 背景模糊。
- 圆角 8px 以内。
- 不要变成大面板。

建议 class：

```tsx
"absolute right-3 top-3 z-20 w-[280px] rounded-lg border border-border/80 bg-background/92 p-3 text-sm shadow-lg backdrop-blur"
```

内容层级：

- 英文名 16px semibold。
- 中文名 12px muted。
- category 10px tag。
- 句子 13px。
- 中文翻译 12px muted。

### 10.2 右侧 list

风格：

- 密度高一点。
- 不要每个 item 都大卡片。
- 可以做成列表。

建议：

- `max-h-56 overflow-y-auto`
- item 高度 44-56px。
- selected 左侧色条。

### 10.3 右侧完整学习卡

风格：

- 清楚分区。
- 不要 diagnostics 抢占主位置。
- 技术信息放最后或折叠。

建议顺序：

1. 当前对象标题
2. Sentence
3. Context
4. Useful Words
5. Detail Bullets
6. 进入细节页
7. Diagnostics 小字

## 11. 实现顺序

### Step 1：抽音频播放工具

新增：

```text
components/openflipbook/openflipbook-audio.ts
```

导出：

```ts
playOpenFlipbookAudio(text: string)
```

替换 `OpenFlipbookDetailPanel` 里的本地 `playPronunciation`。

### Step 2：LayerDemoCanvas 增加 clean 模式

修改：

```text
components/layer-demo/layer-demo-canvas.tsx
```

新增 props：

```ts
interactionStyle?: "mask" | "clean"
doubleClickToDrill?: boolean
```

默认：

```ts
interactionStyle = "mask"
doubleClickToDrill = true
```

clean 模式下：

- 不渲染 mask image。
- 不渲染 contour svg。
- hotspot button 不显示 hover 背景、边框、label。
- hotspot button 保留 `cursor-pointer`。
- 渲染右上角 hover learning preview card。

### Step 3：OpenFlipbookCanvas 启用 clean 模式

修改：

```text
components/openflipbook/openflipbook-canvas.tsx
```

传：

```tsx
interactionStyle="clean"
doubleClickToDrill={false}
```

### Step 4：右侧 panel list 永远展示

修改：

```text
components/openflipbook/openflipbook-detail-panel.tsx
```

新增 props：

```ts
selectedHotspotId?: string | null
hoveredHotspotId?: string | null
onSelectHotspot?: (hotspot: OpenFlipbookHotspot) => void
```

list item：

- click 调 `onSelectHotspot`
- hovered 高亮
- selected 高亮

### Step 5：右侧英文句子可点击播放

修改右侧 Sentence 区：

- 英文句子用 button 包起来。
- 点击播放句子文本。
- 原播放按钮播放单词/短语。

### Step 6：Useful Words 可点击播放

每个 useful word：

- word 可点击播放。
- example 可点击播放，如果存在。

### Step 7：Workbench 传 props

修改：

```text
components/openflipbook/openflipbook-workbench.tsx
```

传给 detail panel：

```tsx
selectedHotspotId={selectedHotspotId}
hoveredHotspotId={hoveredHotspotId}
onSelectHotspot={handleSelectHotspot}
```

### Step 8：验证交互

本轮不需要重新跑 AI 生成也能验证 UI：

- 打开已有 session 或生成过的页面。
- hover 图片对象。
- 确认没有轮廓。
- 确认 cursor 变手。
- 确认右上角显示学习预览卡。
- 点击 hover 卡单词按钮能调用音频。
- 点击英文句子能调用音频。
- 点击图片对象只选中，不进入下一层。
- 右侧 list selected 高亮。
- 点击右侧 list 只选中。
- 点击“进入细节页”才进入下一层。

## 12. 风险点

### 12.1 不显示轮廓后用户可能不知道哪里可点

用三件事补足：

- hover cursor 变手。
- 右上角学习预览卡。
- 右侧对象 list。

如果还不够，可以在图片左下角放一行很轻的提示：

```text
Move over the image to discover words
```

但默认先不加，避免教学文字污染。

### 12.2 bbox 命中不够精准

即使不显示轮廓，命中仍依赖 bbox/mask。

如果 bbox 太大，用户 hover 到空白区域也会出卡。

解决顺序：

1. 优先用 mask contour hit-test。
2. 没 mask 时再用 bbox。
3. bbox fallback 在 diagnostics 中标注。

### 12.3 hover 卡挡住图片右上角对象

固定右上角可能挡住对象。

解决：

- 如果 hover 对象 bbox 在右上角，可以把卡切到左上角。
- 第一版可以先固定右上角。
- 第二版做智能避让。

### 12.4 音频按钮触发父层 click

hover 卡里的按钮必须：

```ts
event.stopPropagation()
```

否则可能选中或 drill。

### 12.5 移动端没有 hover

移动端策略：

- tap 对象等同于 click/select。
- 不显示 hover 卡，直接右侧或底部展示学习卡。
- 后续可以做 bottom sheet。

本轮先保证 desktop。

## 13. 验收标准

- 左侧 OpenFlipbook 图片默认不显示任何对象轮廓。
- hover 可点击对象时 cursor 变成手。
- hover 可点击对象时右上角出现学习预览卡。
- hover 卡显示英文名、中文名、category、播放按钮、英文句子、中文翻译。
- hover 卡英文句子可以点击播放。
- hover 卡播放按钮可以播放单词/短语。
- hover 时右侧 list 对应 item 高亮。
- 点击图片对象只选中，不进入 detail page。
- 点击右侧 list 对象只选中，不进入 detail page。
- 右侧 selected item 有明确高亮。
- 右侧完整学习卡展示单词、句子、翻译、context、useful words、detail bullets。
- 右侧英文句子可以点击播放。
- useful words 的英文词可以点击播放。
- 只有点击“进入细节页”才触发 drill。
- `/layer-demo-showcase` 原有 mask 调试模式不被破坏。
- `npm run lint` 通过。
- `npm run build` 通过。

## 14. 结论

这个改造会让 OpenFlipbook 从“技术演示”更像“真实学习产品”：

- 画面干净，适合传播和展示。
- hover 即学，反馈轻。
- click 选中，右侧系统学习。
- drill 进入下一层，保持探索节奏。
- 英文句子可点击播放，符合学习场景。

下一步应该基于本文档写 checklist，然后再按 checklist 实现。
