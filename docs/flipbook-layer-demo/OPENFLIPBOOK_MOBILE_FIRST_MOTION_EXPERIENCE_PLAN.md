# OpenFlipbook 手机端优先的页面动效与学习体验推进方案

本文档用于指导 `/layer-demo` 从“桌面 Demo 页面”升级为“手机端也能直接输入、生成、预览、点击、听单词、进入细节页”的 OpenFlipbook 体验。

核心目标不是把页面做得更复杂，而是让用户第一眼就明白：

```text
输入一个学习场景
  -> 生成一张会动的英语图解页
  -> 单词标签贴着物品
  -> 点物品能播放、能解释、能进入下一层
```

用户体验优先级固定为：

```text
孩子愿意看、愿意点、愿意听
  > 老师能快速生成、快速预览、快速判断好不好
  > 手机端不拥挤、不迷路、不像技术 Demo
  > 后端 provider、性能、成本和 fallback
```

这里必须明确：不能因为主机性能、实现麻烦、生成成本、链路长，就把体验降成静态图或半成品交互。性能优化只能服务顶尖用户感知，不能反过来决定产品形态。

---

## 1. 当前背景

### 1.1 已有旧单词卡片页的移动端经验

旧首页和单词卡片生成页已经有一套相对成熟的手机端体验，主要体现在：

- `app/page.tsx` 使用桌面 `SiteHeader` + 手机 `MobileHeader`。
- `components/workbench.tsx` 将输入、生成按钮和生成状态放在首屏核心位置。
- 手机端不展示完整设置区，使用 `mobileSettingsOpen` 折叠设置。
- 生成按钮在手机端是全宽主按钮，紧贴输入区域。
- 设置、余额、邀请、说明等辅助信息都低优先级展示。
- 结果区或可互动示例紧跟输入区，用户能快速理解生成物。
- 生成中状态使用轻量提示条，不打断页面。
- 移动端避免左右并列布局，采用“输入 -> 状态 -> 预览/结果”的自然顺序。

这些经验要直接迁移到 `/layer-demo`。

### 1.2 当前 `/layer-demo` 的结构

当前页面入口：

```text
app/layer-demo/page.tsx
```

当前核心组件：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-breadcrumb.tsx
```

当前 workbench 主结构大致是：

```text
section
  top grid
    input card
    OpenFlipbook Demo info card
  breadcrumb
  error
  canvas
  debug details
```

桌面端这个结构可以接受，但手机端存在明显问题：

- 输入卡片和说明卡都在画布前面，预览容易被推到首屏下方。
- `OpenFlipbook Demo` 信息卡对真实用户帮助有限，却占据手机端关键高度。
- 面包屑在手机端用 `flex-wrap`，层级深时会变成多行，继续挤压画布。
- `LayerDemoCanvas` 里的标注控制默认在右上角，手机端会抢画面。
- 单词列表展开后是右侧浮层逻辑，窄屏下容易遮住主体物品。
- 词卡详情目前也在画布内部右侧面板里，不适合手机端阅读和点击。
- `调试信息` 对开发有价值，但移动端不应该出现在默认体验里。

### 1.3 已有页面动效链路

当前已有或已规划的页面动效链路包括：

```text
motionPlan
  -> loopTailImageUrl
  -> loopVideoUrl
  -> loopTrackSet
  -> loopQuality
  -> frontend playback
```

涉及文件：

```text
types/layer-demo.ts
src/server/services/layer-demo-motion-plan-service.ts
src/server/services/layer-demo-loop-video-service.ts
src/server/services/layer-demo-loop-track-service.ts
src/server/services/layer-demo-loop-quality-service.ts
src/server/integrations/video/image-to-video.ts
src/server/integrations/video/wan-client.ts
src/server/integrations/video/seedance-client.ts
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-workbench.tsx
```

这些能力不能丢。手机端改造必须复用这条链路，而不是另起一个简单版。

---

## 2. 产品判断

### 2.1 `/layer-demo` 不能再像技术 Demo

孩子、老师、家长看到页面时，不应该先看到技术解释：

```text
生成完整图后自动分割对象。点击对象可看细节，进入下一层时会用首尾帧转场和动态 overlay 连接父页与子页。
```

这句话对工程师有价值，但对用户没有第一屏价值。

第一屏应该传达：

```text
输入英语学习场景
开始生成
马上看到会动、能点、能播放的图解书页面
```

### 2.2 手机端要和旧词卡页一样“先生成”

旧词卡页的正确做法是：输入区域就是第一屏主角。

`/layer-demo` 也要这样：

```text
MobileHeader
  -> compact input card
  -> full-width primary generate button
  -> generation status strip
  -> preview canvas
  -> word interaction bottom sheet
```

不能做成：

```text
Header
  -> 大段说明
  -> 复杂按钮
  -> 技术导航
  -> 调试信息
  -> 最后才看到画布
```

### 2.3 手机端预览必须进入首屏或首屏后一屏

用户输入后最关心的是生成出来什么。

因此移动端的结构要保证：

- 未生成时，输入下方马上出现示例预览或空状态画布。
- 生成中时，画布区域可以显示“正在生成插画/正在识别物品/正在生成动效”。
- 已生成时，画布必须紧跟输入区出现。
- 技术说明、debug、provider 信息全部放到底部或桌面端。

### 2.4 页面动起来不是装饰，是学习引导

每页动效要服务三个动作：

```text
看见重点物品
  -> 理解哪个单词对应哪个物体
  -> 愿意点开听和学
```

所以动效不应该是整张图大幅运动，而应该是：

- 物体轻微动。
- 标签跟物体。
- 点击后词卡响应。
- 进入细节页时从被点击物体出发。

### 2.5 复核后的确定性判断

这套交互方向大概率会变好，但不是因为“用了 bottom sheet”或“做了动效”天然更好，而是因为它解决了当前页面的三个确定问题：

```text
手机端第一屏信息优先级不对
  -> 输入和生成应该最靠前

右侧浮层不适合触屏窄屏
  -> 词卡详情应该变成触屏友好的底部学习面板

页面动效如果没有标签跟随，会破坏可信度
  -> 动效必须和 track/hit-test/label 同步
```

可以确定推进的部分：

- 手机端隐藏技术说明和调试信息，会提升首屏清晰度。
- 输入、生成、状态、预览顺序靠前，会降低用户理解成本。
- 点击物品后展示词卡，比 hover 或右侧浮层更符合手机触屏。
- 标签数量减少，并且跟随物品，会比满屏标签更稳定。
- 坏视频不播放，会保护用户对产品质量的信任。

不能盲目确定的部分：

- bottom sheet 如果直接塞进 `LayerDemoCanvas` 内部，可能被画布 `overflow-hidden` 裁掉，也可能遮挡主体物品。
- 如果生成后仍然保留大输入框，会挤压画布，反而降低沉浸感。
- 如果默认标签超过 5 个，手机端会显得杂乱。
- 如果状态条文案太多，用户会觉得生成链路复杂。
- 如果动效太强，孩子会看热闹但不学单词。

所以本方案必须加入一个执行约束：

```text
交互改造不是一次性相信方案，而是每一步都要保护“首屏清晰、画布可见、点击准确、词卡不遮挡主体”。
```

判断是否真的变好的标准不是组件形态，而是：

```text
用户能不能更快开始生成
用户能不能更快看到画面
用户能不能更自然地点物品
用户点完后有没有更清楚地学到单词
用户是否感觉页面是活的但不乱
```

---

## 3. 最终手机端体验

### 3.1 未生成前

用户打开 `/layer-demo` 手机端后看到：

```text
MobileHeader

输入学习场景
[ 一个教室的介绍                  ]
[ 开始生成                         ]

试试：教室 / 机场 / 餐厅

预览区：
  一张轻量示例或空状态插画
  文案：生成后可以点物品听单词
```

要求：

- 不显示 `OpenFlipbook Demo` 技术卡。
- 不显示调试信息。
- 不显示复杂模式解释。
- 生成按钮必须醒目、全宽、可触达。
- 示例 chip 点击后直接填入 prompt。

### 3.2 生成中

生成中不是简单 `loading`。

状态需要分阶段，让用户知道系统在认真工作：

```text
正在理解场景
正在生成插画
正在识别可点击物品
正在生成页面动效
正在让单词标签贴住物品
```

这些状态可以从现有 job/stage 映射：

```text
generating_root         -> 正在生成插画并识别物品
motion_plan_queued      -> 正在规划页面动效
loop_tail_image         -> 正在制作动效尾帧
loop_video              -> 正在生成页面循环动效
loop_track              -> 正在绑定单词和物品位置
loop_quality            -> 正在检查动效质量
node_ready              -> 可以点击学习
```

手机端展示方式：

```text
输入区下方一条状态 strip
画布区域显示 skeleton / preview / 已有首帧
不要弹大 modal
不要把用户带离当前页
```

### 3.3 生成后

生成完成后手机端页面顺序：

```text
输入区压缩成 compact prompt bar
状态条显示：可以点击学习
画布大面积展示
底部浮出轻量操作条
```

画布默认：

- 播放 loop video。
- 如果质量不合格，使用首帧静态图并显示轻提示。
- 标签使用“轻标签模式”，不是满屏说明。
- 核心对象有小标签。
- 次要对象可以只保留点击区域，不默认显示标签。

### 3.4 点击物品

用户点 `globe` 后：

```text
globe 轮廓或 mask 高亮
标签贴近 globe
底部词卡抽屉弹出
播放按钮可立即点击
显示英文、中文、音标、例句
显示进入细节页按钮
```

手机端词卡不要挤在画布右侧。

正确形态：

```text
页面层 bottom sheet
  drag handle
  globe
  地球仪 / phonetic
  [播放单词]
  例句 + 播放
  [进入 globe 细节页]
```

这里的 bottom sheet 不建议放在 `LayerDemoCanvas` 这个 `aspect-video` 容器内部。当前画布容器需要 `overflow-hidden` 来裁切图片、视频和转场，如果把学习面板绝对定位在画布内部，手机端很容易出现：

```text
面板被裁切
面板高度受 16:9 画布限制
面板遮住关键物体后无法自然滑动
键盘或 safe-area 适配困难
```

推荐把 bottom sheet 放在 workbench 页面层，或用 portal/fixed 层承载；`LayerDemoCanvas` 只负责热点、标签、track、hit-test 和发出“打开哪个 hotspot”的事件。

### 3.5 单词列表

当前 `HotspotWordList` 在画布右侧展开。手机端应改成：

```text
bottom sheet list
  当前页标题
  单词数量
  搜索/过滤可后置
  单词行：英文 + 中文 + 播放按钮
```

触发入口：

```text
画布右下角一个 list icon
或底部操作条一个“单词”按钮
```

默认不要展开。

### 3.6 层级导航

当前 `LayerDemoBreadcrumb` 适合桌面，但手机端要简化：

```text
[上一层]  当前：教室 > globe
```

要求：

- 单行。
- 横向滚动或 truncate。
- 不允许 wrap 成两行以上。
- 深层路径只显示最后 1-2 层。
- Root 按钮可以藏到更多菜单。

### 3.7 页面转场

点击进入细节页时：

```text
底部词卡收起
物体高亮
从物体位置触发 transition overlay
播放父页到子页转场
转场结束后显示子页
子页继续生成/播放自身 loop motion
```

要保证孩子感受到因果关系：

```text
我点了这个物体
  -> 画面从这个物体进入
  -> 进入的新页面就是这个物体的细节
```

### 3.8 生成后输入区压缩

生成前，输入区是主角；生成后，画布和互动学习才是主角。

因此手机端生成完成后，输入区不能继续占据大面积高度。建议进入 compact 模式：

```text
生成前：
  大 textarea + 示例 chip + 全宽生成按钮

生成后：
  一行 prompt summary + “换一个场景”/“重新生成”按钮
  原 textarea 默认折叠
```

这样做的目的：

- 保证画布上移。
- 避免用户生成后还被输入框占据注意力。
- 保留再次生成能力，但不抢当前学习体验。

触发规则：

```text
session exists && currentNode exists
  -> prompt card compact

用户点击“换场景”
  -> 展开 prompt card
```

### 3.9 首屏示例不是装饰

未生成前的预览区不能只是空白说明。它应该用一个轻量示例告诉用户最终体验：

```text
一张教室示例图
2-3 个轻标签
一个播放 icon
一个“点物品听单词”的短提示
```

示例不需要真实生成，但需要表达：

```text
生成后可以点物品
单词会贴着物体
可以听发音
可以进入细节
```

这比纯文字说明更能提升用户感知。

---

## 4. 桌面端与手机端分层策略

### 4.1 桌面端保留完整能力

桌面端可以保留：

- 双栏输入 + 说明。
- 完整 breadcrumb。
- 右侧词表浮层。
- 调试信息 details。
- 标注模式切换。

### 4.2 手机端单独布局

手机端不能只靠 Tailwind responsive class 缩小桌面。

需要在 `LayerDemoWorkbench` 里明确区分：

```tsx
<div className="md:hidden">
  <LayerDemoMobileWorkbench ... />
</div>

<div className="hidden md:block">
  <LayerDemoDesktopWorkbench ... />
</div>
```

也可以先不拆文件，但 JSX 结构要拆开，避免手机端被桌面信息拖累。

建议最终拆成：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-mobile-workbench.tsx
components/layer-demo/layer-demo-desktop-workbench.tsx
components/layer-demo/layer-demo-mobile-prompt-card.tsx
components/layer-demo/layer-demo-mobile-status-strip.tsx
components/layer-demo/layer-demo-mobile-bottom-sheet.tsx
```

第一阶段可以先在原文件内完成，第二阶段再拆组件。

---

## 5. 具体如何加入

### 5.1 加入手机端 prompt card

文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

新增移动端输入块：

```tsx
<section className="md:hidden">
  <div className="rounded-[1.35rem] ...">
    <Textarea />
    <Button className="w-full">开始生成</Button>
    <button>清空</button>
  </div>
</section>
```

关键规则：

- `Textarea` 移动端高度控制在 92-120px。
- `开始生成` 全宽，高度 44-48px。
- `清空` 不和主按钮同权重。
- 字数统计放在右下角，字体 11-12px。
- 示例 chip 放在输入卡下方或卡内底部。

推荐结构：

```text
PromptCard
  header row: 页面标题 + stage chip
  textarea
  suggestion chips
  primary button
  secondary row: 清空 / 字数
```

### 5.2 加入移动端状态 strip

文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

新增组件：

```text
LayerDemoMobileStatusStrip
```

输入：

```ts
stage: LayerDemoWorkbenchStage
activeJobMessage: string
rootBusy: boolean
transitionPlaying: boolean
currentNode?: LayerDemoNode
```

输出：

```text
正在生成插画
正在识别物品
正在生成页面动效
正在绑定单词标签
可以点击学习
```

展示规则：

- rootBusy 时显示 loading icon。
- node_ready 时显示 check 状态。
- error 时改为红色轻提示。
- 不用大段解释。

### 5.3 移动端隐藏技术说明

当前说明卡：

```tsx
<div className="rounded-lg border border-border bg-card p-4 shadow-sm">
  <p>OpenFlipbook Demo</p>
  <p>生成完整图后自动分割对象...</p>
</div>
```

处理方式：

```text
桌面端保留
手机端隐藏
如需展示，移动到底部 “关于这个 Demo” details
```

建议 class：

```tsx
<div className="hidden rounded-lg ... lg:block">
```

或者放进 desktop workbench。

### 5.4 调整移动端画布位置

当前画布在：

```tsx
<div className="min-w-0">
  <LayerDemoCanvas ... />
</div>
```

移动端应紧跟状态 strip。

要求：

- 未生成时也要有占位画布。
- 生成中时画布位置不跳。
- 画布宽度贴合手机内容宽度。
- 不允许横向溢出。

`LayerDemoCanvas` 外层建议：

```tsx
<div className="mt-4 min-w-0 md:mt-0">
  <LayerDemoCanvas ... mobileLayout />
</div>
```

### 5.5 增加 `LayerDemoCanvas` 移动端模式

文件：

```text
components/layer-demo/layer-demo-canvas.tsx
```

新增 prop：

```ts
layoutMode?: "desktop" | "mobile"
```

或：

```ts
mobileInteraction?: boolean
```

推荐：

```ts
interactionLayout?: "floating-panel" | "event-only"
```

桌面：

```text
interactionLayout = "floating-panel"
```

手机：

```text
interactionLayout = "event-only"
```

含义：

```text
floating-panel
  -> LayerDemoCanvas 内部继续渲染桌面右侧词表/详解面板

event-only
  -> LayerDemoCanvas 不渲染内部详解面板，只负责点击热点并把 hotspot 交给上层 workbench
```

这样不破坏已有桌面交互，同时避免手机端 bottom sheet 被画布容器裁切。

### 5.6 移动端单词详情改成 bottom sheet

当前 `HotspotWordList` 内部 detail 面板在画布右侧：

```text
absolute bottom-3 right-3 top-3
```

移动端应新增：

```text
LayerDemoMobileWordSheet
```

状态来源仍然复用：

```ts
detailHotspotId
detailDisplay
activeDrillHotspotId
globalInteractionLocked
onDrillHotspot
playOpenFlipbookAudio
```

承载位置：

```text
LayerDemoWorkbench 页面层
或 React portal/fixed layer
不要放在 LayerDemoCanvas 的 overflow-hidden 容器里
```

展示位置：

```text
fixed inset-x-0 bottom-0 z-50
或 workbench 内 sticky/fixed action layer
```

样式：

```text
rounded-t or rounded-xl
max-height: min(46vh, 22rem)
overflow-y-auto
safe-area padding-bottom
```

核心内容：

```text
drag handle
英文 + 播放
中文 / 音标
例句 + 播放
进入细节页按钮
```

注意：

- 不要遮住被点击物体太久。
- 可收起。
- 进入细节页时自动收起。
- 点击画布空白处收起。
- 展开时给标签布局传入 bottom sheet reserved rect。
- sheet 只承载学习内容，不承载视频和 canvas 逻辑。

### 5.7 移动端单词列表改成 bottom sheet

当前 list panel 和 detail panel 共用右侧浮层。

移动端状态应该放在 `LayerDemoWorkbench`，而不是只放在 `LayerDemoCanvas` 内部：

```ts
mobileSheetMode: "none" | "word_list" | "word_detail"
mobileSheetHotspotId: string | null
```

触发：

```text
LayerDemoCanvas 点击物品 -> onMobileHotspotOpen(hotspot) -> word_detail
点击单词列表按钮 -> word_list
点击返回 -> word_list
点击空白/关闭 -> none
```

列表内容：

```text
页面标题
hotspot count
word rows
play button
```

不能默认展开。

### 5.8 移动端标注模式精简

当前模式：

```text
隐藏 / 标签 / 详解
```

手机端默认：

```text
标签
```

手机端可提供一个 icon 切换：

```text
显示标签 / 隐藏标签
```

`详解` 不作为模式常驻，而是点击物体后进入 bottom sheet。

原因：

- 手机端 hover 不稳定。
- 详解浮层会遮挡画布。
- 点击触发比 hover 更符合触屏。

### 5.9 移动端 breadcrumb 改造

文件：

```text
components/layer-demo/layer-demo-breadcrumb.tsx
```

新增 prop：

```ts
variant?: "desktop" | "mobile"
```

手机端结构：

```text
nav
  [上一层 icon + 文案]
  当前路径 truncate
```

桌面端保持现在完整 breadcrumb。

手机端 class：

```text
flex-nowrap overflow-hidden rounded-xl px-2 py-2
```

按钮：

```text
h-9
touch target >= 40px
```

路径：

```text
truncate
不 wrap
```

### 5.10 调试信息桌面化

当前：

```tsx
{currentNode ? <details>调试信息</details> : null}
```

改为：

```tsx
{currentNode ? (
  <details className="hidden md:block ...">
    ...
  </details>
) : null}
```

如果需要手机端调试，后续可通过 query param：

```text
/layer-demo?debug=1
```

但默认不能出现。

---

## 6. 单词标签追随物品的实现方式

### 6.1 数据来源

标签跟随不应该靠固定 bbox。

优先级：

```text
loopTrackSet frame bbox/contour
  -> smoothedVisualFrames
  -> hotspot.mask contour
  -> hotspot.bbox
```

当前 `LayerDemoCanvas` 已有：

```text
smoothedVisualFrames
computeInlineLabelPlacements
pickTrackObjectAtPoint
pickVisualHotspotAtPoint
```

移动端不要重写这些算法，而是：

- 用相同 `visualFrame` 计算标签位置。
- 对手机端减少标签数量。
- 点击后只强化当前对象标签。

### 6.2 手机端默认显示多少标签

建议：

```text
<= 5 个核心标签默认显示
其余对象只保留点击热点
列表里可以看全部
```

核心排序：

```text
学习价值高
对象面积适中
不靠边
trackingPrecision 高
motionPlan trackingRequired = true
```

### 6.3 标签避让

现有 `computeInlineLabelPlacements` 已经做：

- object rect 避让。
- occupied rect 避让。
- connector crossing penalty。
- clamp bounds。

移动端需要额外 reserved rect：

```text
bottom sheet 占用区域
bottom toolbar 占用区域
top status chip 占用区域
```

可以扩展：

```ts
reservedAnnotationRects({
  canvasSize,
  wordListExpanded,
  interactionLayout,
  mobileSheetVisible,
  mobileSheetHeight,
})
```

注意：如果 bottom sheet 在 Workbench/portal 层渲染，`LayerDemoCanvas` 仍然需要知道 sheet 的可见状态和大致高度，用来做标签避让。也就是说：

```text
sheet 渲染在 canvas 外
sheet 占用区域传回 canvas 做 label placement reserved rect
```

这样既避免裁切，又避免标签被 sheet 盖住。

### 6.4 标签跟随视频

播放 loop video 时：

```text
video timeupdate -> loopRatio
loopRatio -> track frame interpolation
track frame -> smoothedVisualFrames
smoothedVisualFrames -> label placements + hit test
```

这条链路必须保持。

用户点击时：

```text
click point -> pickTrackObjectAtPoint -> hotspot -> detail bottom sheet
```

如果 track 低精度：

```text
仍然显示标签
但不允许标签漂离对象
必要时退回 base bbox
```

---

## 7. 页面内动效如何加入

### 7.1 每页生成后自动启动

每个 root node 和 child node 生成后，都应该自动进入：

```text
motion_plan
loop_tail_image
loop_video
loop_track
loop_quality
```

不能只 root 页有动效，细节页没有。

原因：

```text
如果 root 页会动，进入 child 页突然静止，会明显破坏沉浸感。
```

### 7.2 首帧与尾帧

用户已经明确希望：

```text
生成 2 张
一张首帧
一张尾帧
再让内容循环
```

这里应落为：

```text
首帧 = node.imageUrl
尾帧 = node.loopTailImageUrl
视频 = node.loopVideoUrl
```

尾帧生成必须遵守：

- 构图不变。
- 物体位置不大幅移动。
- 不新增文字。
- 不新增无关物品。
- 不改变学习对象。
- 只做小幅尾态变化。

### 7.3 Motion Plan 控制尾帧

`motionPlan` 是导演。

不要让图生视频 provider 自由发挥。

流程：

```text
node.hotspots
  -> motionPlan
  -> loop tail prompt
  -> loop video prompt
  -> track and quality
```

示例：

```text
globe: slow small rotation
clock: second hand ticks gently
book: page edge shimmer
window: outside clouds drift
blackboard: chalk texture subtle shimmer
```

### 7.4 页面动效状态展示

前端只展示用户能理解的状态，不展示技术名：

```text
motion_plan        -> 正在规划页面动效
loop_tail_image    -> 正在制作动效关键帧
loop_video         -> 正在让画面动起来
loop_track         -> 正在绑定单词和物品
loop_quality       -> 正在检查动效质量
ready              -> 可以点击学习
```

### 7.5 坏视频不能播放

如果：

```text
loopQuality.accepted === false
```

则：

- 不播放 `loopVideoUrl`。
- 显示 base image。
- 标签基于 base bbox/mask。
- 后端进入 retry 或记录 fallback。

手机端文案：

```text
页面已可点击，动效正在优化中
```

不要给用户看：

```text
quality rejected
provider failed
track missing
```

---

## 8. Wan 与 Seedance 如何协作

### 8.1 当前阶段先用 Wan

当前推进策略：

```text
Wan first
Seedance later
统一 image-to-video interface
```

原因：

- Wan 已经有 adapter。
- 当前目标是跑通用户能感知的页面 loop。
- Seedance 后续替换时不能影响业务层。

### 8.2 业务层不能绑死 provider

业务层只调用：

```ts
generateImageToVideo(input)
```

不要在业务服务中到处写：

```ts
if (provider === "wan") ...
if (provider === "seedance") ...
```

Provider 选择集中在：

```text
src/server/integrations/video/image-to-video.ts
```

### 8.3 Provider 顺序

当前：

```text
Wan -> local fallback
```

Seedance 接入后：

```text
Seedance -> Wan -> local fallback
```

也可以根据环境变量：

```text
LAYER_DEMO_VIDEO_PROVIDER=wan
LAYER_DEMO_VIDEO_PROVIDER=seedance
```

但产品层不感知 provider。

### 8.4 Wan Prompt 要稳定

Wan 阶段 prompt 重点：

```text
locked camera
same composition
subtle object motion
no new text
no new UI
no watermark
preserve learnable objects
loop naturally
```

不要追求大幅炫技 motion。

### 8.5 Seedance 替换点

Seedance 后续只需要替换：

```text
submit image-to-video
poll task
download video
provider diagnostics
```

不应该改：

- `motionPlan`
- `loopTrackSet`
- `loopQuality`
- `LayerDemoCanvas`
- 手机端 bottom sheet
- 标签跟随

---

## 9. 大模型之间如何配合

### 9.1 大模型角色划分

整个系统里不要让一个模型做所有事。

推荐分工：

```text
Intent / Content Planner
  -> 理解用户输入，决定学习场景、核心对象、词汇范围

Image Generator
  -> 生成首帧插画

Vision / Auto-label
  -> 找到可点击对象，生成 bbox/mask/cutout

Motion Director
  -> 根据场景和热点决定哪些对象怎么轻微动

Tail Frame Generator
  -> 生成尾帧

Image-to-Video Provider
  -> Wan 或 Seedance 生成 loop video

Video Tracker
  -> 给每个学习对象生成动态位置

Quality Judge
  -> 判断视频是否影响学习和点击

Frontend Runtime
  -> 播放、跟随、点击、发音、bottom sheet、转场
```

### 9.2 协作数据流

```text
user prompt
  -> intent/content plan
  -> first image
  -> hotspot detection + mask
  -> motion plan
  -> tail frame
  -> loop video
  -> loop object tracking
  -> quality judge
  -> frontend playback + mobile interaction
```

### 9.3 每个模型输出必须结构化

不能只返回自然语言。

关键结构：

```text
contentPlan
hotspots
motionPlan
loopTrackSet
loopQuality
acceptanceReport
```

好处：

- 前端可控。
- 质量可判定。
- Provider 可替换。
- Retry 可定位。
- 移动端交互不会依赖猜测。

### 9.4 模型失败时的恢复

不能直接失败给用户。

恢复顺序：

```text
Motion Director 失败
  -> 使用规则 motion preset

Tail Frame 失败
  -> 重试尾帧
  -> 降低 motion intensity
  -> 使用首帧做静态保护

Wan/Seedance 失败
  -> retry provider
  -> fallback provider
  -> local fallback

Tracking 失败
  -> mask interpolation
  -> bbox interpolation
  -> base bbox static anchor

Quality 失败
  -> 不播放坏视频
  -> 标记优化中
  -> 继续后台重试
```

---

## 10. 快速推进路线

### 10.1 第 1 批：先把手机端结构改对

目标：

```text
/layer-demo 手机端像旧词卡页一样，输入和生成是第一主线。
```

改动：

- `LayerDemoWorkbench` 增加移动端专用结构。
- 输入卡片移动端全宽。
- 生成按钮全宽。
- 示例 chip 加入。
- `OpenFlipbook Demo` 说明卡手机端隐藏。
- 调试信息手机端隐藏。
- 画布紧跟状态区。

涉及：

```text
components/layer-demo/layer-demo-workbench.tsx
```

### 10.2 第 2 批：移动端 breadcrumb 和状态条

目标：

```text
层级导航不挤压画布，生成状态用户能看懂。
```

改动：

- `LayerDemoBreadcrumb` 支持 mobile variant。
- 手机端 breadcrumb 单行、不 wrap。
- 新增/内联 mobile status strip。
- stage/job 映射用户文案。

涉及：

```text
components/layer-demo/layer-demo-breadcrumb.tsx
components/layer-demo/layer-demo-workbench.tsx
```

### 10.3 第 3 批：移动端 bottom sheet 交互

目标：

```text
点击物品后，词卡从底部出现，不在右侧遮挡主体。
```

改动：

- `LayerDemoCanvas` 增加 `interactionLayout = "event-only"`。
- `LayerDemoWorkbench` 持有 `mobileSheetMode` 和 `mobileSheetHotspotId`。
- 新增 workbench/page 层 `LayerDemoMobileWordSheet`。
- `LayerDemoCanvas` 点击 hotspot 后通过回调通知 workbench 打开 sheet。
- 单词详情 bottom sheet。
- 单词列表 bottom sheet。
- 点击空白收起。
- 进入细节页前收起。
- 不把 bottom sheet 作为 `LayerDemoCanvas` 内部绝对定位面板。

涉及：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
```

### 10.4 第 4 批：移动端标签数量和避让优化

目标：

```text
标签跟随物品，但不满屏乱飞。
```

改动：

- 手机端默认显示核心 4-6 个标签。
- bottom sheet 可见时，标签避让底部区域。
- 当前点击对象标签优先显示。
- 低精度 track 时回退到 base bbox。

涉及：

```text
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-hit-test.ts
```

### 10.5 第 5 批：Wan loop 动效体验收敛

目标：

```text
每页都能进入首帧 -> 尾帧 -> loop video -> track -> quality。
```

改动：

- 确认 root 和 child node 都触发页面内 motion job。
- Wan prompt 继续收紧：锁镜头、保对象、不新增文字。
- 坏视频不播放。
- 手机端状态显示“动效正在优化中”而不是技术错误。

涉及：

```text
src/server/services/layer-demo-async-workflow.ts
src/server/services/layer-demo-loop-video-service.ts
src/server/services/layer-demo-loop-quality-service.ts
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-workbench.tsx
```

### 10.6 第 6 批：Seedance adapter 替换准备

目标：

```text
Seedance 接入只换 provider，不改业务和前端。
```

改动：

- 检查 `image-to-video.ts` provider abstraction。
- 确认 Seedance config、submit、poll、download、error expose 都统一。
- 加 provider diagnostics。
- 保持 Wan fallback。

涉及：

```text
src/server/integrations/video/image-to-video.ts
src/server/integrations/video/seedance-client.ts
src/server/integrations/video/wan-client.ts
```

---

## 11. 推荐代码结构

### 11.1 Workbench

短期：

```text
components/layer-demo/layer-demo-workbench.tsx
```

内部分出：

```text
mobile JSX
desktop JSX
shared state and handlers
```

长期：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-mobile-workbench.tsx
components/layer-demo/layer-demo-desktop-workbench.tsx
```

### 11.2 Canvas

保留现有核心逻辑：

```text
loop video playback
smoothed visual frames
inline labels
hit test
audio playback
transition overlay
```

新增布局分支：

```text
interactionLayout = "floating-panel" | "event-only"
```

### 11.3 Mobile Bottom Sheet

不要放在 `layer-demo-canvas.tsx` 内部。它应该由 workbench 页面层承载，稳定后可拆为：

```text
components/layer-demo/layer-demo-mobile-word-sheet.tsx
```

输入：

```ts
page
detailHotspot
mode
onClose
onBackToList
onShowDetailHotspot
onDrillHotspot
activeDrillHotspotId
globalInteractionLocked
```

`LayerDemoCanvas` 与 sheet 的关系：

```text
Canvas
  -> 负责播放、标签、hit-test
  -> 点击 hotspot 后 onOpenMobileSheet(hotspot)

Workbench
  -> 保存 mobileSheetMode/mobileSheetHotspotId
  -> 渲染 LayerDemoMobileWordSheet
  -> 把 mobileSheetVisible/mobileSheetHeight 传回 Canvas 做标签避让
```

### 11.4 Breadcrumb

建议直接扩展当前组件：

```ts
variant?: "desktop" | "mobile"
```

---

## 12. 样式原则

### 12.1 手机端触控尺寸

- 主按钮高度不低于 44px。
- 图标按钮触控区不低于 40px。
- bottom sheet 关闭按钮不小于 36px。
- 单词播放按钮不小于 36px。

### 12.2 手机端文字

- 输入框文字 `text-base`，避免 iOS 自动缩放。
- 状态文案 12-13px。
- 标签英文 11-12px。
- 标签中文 10-11px。
- bottom sheet 主单词 18px 左右。
- 例句 13px 左右。

### 12.3 颜色和视觉

沿用当前温暖纸感/教学卡片风格，但手机端减少边框堆叠。

建议：

- 输入卡片白底或浅暖底。
- 主按钮使用当前橙色/primary。
- 状态条用浅暖色，不要强红。
- bottom sheet 背景高透明白/卡片底。
- 标签背景保持半透明，避免挡图。

### 12.4 避免的问题

- 不要卡片套卡片。
- 不要首屏大段说明。
- 不要让 debug 出现在移动端默认界面。
- 不要让标签遮住主要物品。
- 不要让 bottom sheet 默认打开。
- 不要让面包屑 wrap 多行。
- 不要在手机端显示过多技术按钮。

---

## 13. 验收口径

### 13.1 手机端首屏

完成后手机端应该满足：

- 打开 `/layer-demo` 后能直接看到输入框。
- 生成按钮在第一屏内。
- 没有技术说明卡抢占高度。
- 预览/画布在输入区之后尽快出现。
- 页面没有横向滚动。
- 390px 宽度下，输入区、生成按钮、状态条不互相挤压。
- 生成前首屏能看到“生成后可点击学习”的视觉暗示，而不是只有文字说明。

### 13.2 生成体验

- 用户点击开始生成后，有清晰状态。
- 生成中页面不跳来跳去。
- 生成完成后画布直接可点击。
- 状态从“生成中”变成“可以点击学习”。
- 生成完成后输入区自动进入 compact 状态，画布成为视觉主角。
- 用户仍然能通过“换一个场景”重新展开输入。

### 13.3 点击学习

- 点击物品能打开 bottom sheet。
- bottom sheet 能播放单词。
- bottom sheet 能播放例句。
- bottom sheet 能进入细节页。
- 点击空白处能收起或至少不阻断继续点击。
- bottom sheet 不被画布裁切。
- bottom sheet 打开后，仍能看到画布的主要区域。
- bottom sheet 打开后，标签不会被大面积遮挡。
- 进入细节页前，bottom sheet 自动关闭或进入转场状态。

### 13.4 页面动效

- loop video 能播放时，标签跟随物品。
- loop video 不合格时，不播放坏视频。
- 静态 fallback 仍然能点击、播放、进入细节页。
- 细节页也会继续尝试页面内 motion。
- 点击区域使用当前 video track 或安全 fallback，不出现“点了 A 打开 B”的错配。
- 页面动效不会造成主体物品漂移到标签之外。

### 13.5 顶尖用户感知

体验上要达到：

```text
不是“我生成了一张图”
而是“我生成了一本会动、能点、会说话的英语图解书”
```

### 13.6 反向验收

只要出现下面任一情况，就说明交互没有真正变好，需要回滚或重调：

- 手机端打开后第一屏看不到主要生成按钮。
- 生成完成后画布被输入区、状态区或 sheet 挤到很小。
- bottom sheet 打开后完全遮住被点击物体，用户失去空间关系。
- 标签多到遮挡主要物体。
- 标签跟随视频时漂移明显。
- 点击物品后打开了错误单词。
- 动效让孩子注意力离开单词本身。
- 页面看起来像调试工具，而不是学习产品。

---

## 14. 推进时不要犯的错误

### 14.1 不要先做 provider 抽象而忽略手机端

Provider 很重要，但用户第一眼看到的是页面。

先把手机端结构改对：

```text
输入 -> 生成 -> 预览 -> 点击 -> 词卡
```

再继续增强 provider。

### 14.2 不要让动效破坏学习

错误：

```text
画面很炫，但标签对不上物品。
```

正确：

```text
画面轻微活起来，标签始终可靠。
```

### 14.3 不要把桌面浮层硬塞到手机

右侧浮层适合桌面，不适合手机。

手机端用 bottom sheet。

### 14.4 不要把 fallback 当默认体验

可以 fallback，但不能把 fallback 作为产品方向。

默认目标永远是：

```text
对象识别
页面 loop
对象 tracking
标签跟随
质量检查
移动端可点击学习
```

---

## 15. 最快落地顺序

建议按这个顺序推进：

```text
1. 改 LayerDemoWorkbench 手机端布局
2. 隐藏手机端说明卡和调试信息
3. 让画布紧跟输入区
4. 加手机端状态 strip
5. 改 breadcrumb mobile variant
6. 生成完成后把输入区压缩为 compact prompt bar
7. 给 LayerDemoCanvas 加 interactionLayout = event-only
8. 在 Workbench 层做 mobile word detail bottom sheet
9. 在 Workbench 层做 mobile word list bottom sheet
10. 限制手机端默认标签数量
11. 扩展标签避让 bottom sheet reserved rect
12. 确认 Wan loop 状态在手机端可读
13. 确认质量不合格时不播放坏视频
14. 整理 Seedance provider 替换点
```

第一轮可以只完成 1-6，让手机端立即像旧词卡页，并且生成后画布成为主角。

第二轮完成 7-11，让交互真正适合触屏。

第三轮完成 12-14，让页面动效和 provider 链路稳住。

---

## 16. 最终结论

这个方向可以做，而且应该做。

`/layer-demo` 的目标不应该只是证明技术链路存在，而是让用户在手机端也能获得完整感知：

```text
输入内容
开始生成
看到会动的场景
点物品
听单词
看例句
进入细节
再继续探索
```

旧单词卡片页已经证明了一个移动端原则：

```text
把最重要的生成动作放在最前面，把设置和解释折叠起来，把结果尽快展示出来。
```

OpenFlipbook 要继承这个原则，并进一步做到：

```text
每一页都动起来
每个标签都贴住物品
每次点击都有声音和反馈
每次进入细节都有连续感
```

这样才能从“一个 AI 生成工具”变成“孩子愿意反复点、老师愿意拿去课堂用的英语图解书体验”。
