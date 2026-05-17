# Layer Demo 手机端旋转学习态重构实施方案

本文档用于指导 `/layer-demo/study` 手机端下一轮改造。

这次不是继续微调现有 bottom sheet 或把图片单独 `rotate(90deg)`，而是把手机端学习页拆成两个明确模式：

```text
手机默认学习模式：
  单词列表默认关闭
  图片/视频完整展示
  右上角控制负责打开词表、切换标签、进入旋转

手机旋转学习模式：
  标题栏、按钮、图片/视频、标签、词表进入同一个逻辑横屏 surface
  整个 surface 一起旋转
  词表打开时也跟着旋转
```

目标是解决用户反馈的这些问题：

- 手机端底部词表默认打开，首屏太挤。
- 关闭词表后右下角 `本页单词 · 6` pill 多余且遮挡内容。
- 旋转后只有图片/标签旋转，标题和控制按钮没有跟着旋转。
- 旋转后打开词表，词表方向和图片方向不一致。
- 词表被顶部标题盖住，关闭按钮不可用。
- 手机气泡标签太大，遮挡画面内容。
- 分享页里已生成的细节页应该允许访客直接进入，未生成时提示联系所有者，而不是要求访客登录生成。

本文只写实现方案、接入点、推进顺序和验收口径。后续应再基于本文生成独立 checklist。

---

## 1. 当前实现问题定位

### 1.1 当前相关文件

主要文件：

```text
components/layer-demo/layer-demo-study-page.tsx
components/layer-demo/layer-demo-study-image.tsx
components/layer-demo/layer-demo-study-word-list.tsx
components/layer-demo/layer-demo-study-utils.ts
app/layer-demo/study/page.tsx
```

相关数据类型：

```text
types/layer-demo.ts
```

相关 showcase 数据：

```text
components/layer-demo/layer-demo-showcase-session.ts
public/layer-demo-showcase/security-tray/showcase-session.json
```

相关权限和 session 读取：

```text
src/server/services/layer-demo-auth-service.ts
src/server/services/layer-demo-session-service.ts
src/server/services/layer-demo-showcase-data.ts
```

### 1.2 当前页面状态

`LayerDemoStudyPage` 当前持有这些核心状态：

```tsx
const [wordListOpen, setWordListOpen] = useState(true)
const [rotatedStudyView, setRotatedStudyView] = useState(false)
const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null)
const [expandedHotspotId, setExpandedHotspotId] = useState<string | null>(null)
```

当前问题：

- `wordListOpen` 固定默认 `true`，手机进入时词表默认占底部。
- 关闭词表后会渲染独立右下角 pill：

```tsx
<button>本页单词 · {node.hotspots.length}</button>
```

- `rotatedStudyView` 只传给 `LayerDemoStudyImage`。
- 标题栏仍在 `LayerDemoStudyPage` 里独立渲染，没有随媒体旋转。
- 词表仍是 `LayerDemoStudyPage` 里的独立绝对定位面板，没有进入旋转坐标系。

### 1.3 当前旋转方式的问题

当前 `LayerDemoStudyImage` 里只计算媒体层旋转：

```tsx
const mediaRotation = rotatedStudyView ? 90 : 0
const mediaTransform = `translate(-50%, -50%) rotate(${mediaRotation}deg) scale(...)`
```

这会导致：

- 图片/视频旋转了。
- 标签跟着图片旋转了。
- 顶部标题没有旋转。
- 右上角控制没有旋转。
- 词表没有旋转。
- 旋转后视觉上像两个界面叠在一起。

正确方向：

```text
不要只旋转 media frame
要构造一个 rotated study surface
surface 内部用横屏逻辑布局
最后把整个 surface rotate(90deg)
```

---

## 2. 目标体验定义

### 2.1 手机默认学习模式

手机默认进入页面时：

```text
顶部：
  返回按钮
  标题
  层级和单词数量

媒体区域：
  图片/视频完整 contain 展示
  默认显示小尺寸英文气泡标签
  标签不大面积遮挡画面

控制区：
  视频状态
  隐藏 / 标签 / 详解
  打开单词列表按钮
  旋转按钮

词表：
  默认关闭
  不显示底部词表
  不显示右下角“本页单词 · 6” pill
```

### 2.2 手机默认打开词表

用户点击右上角列表按钮后：

```text
词表以手机专用面板打开
面板不能被顶部标题盖住
面板关闭按钮永远可见
面板内部滚动
页面本身不滚动
```

默认模式下词表有两种可选设计：

方案 A：底部抽屉

```text
top: auto
bottom: 12px
height: min(52dvh, viewport - header - gap)
```

优点：

- 和之前一屏布局延续性强。
- 读单词时手指操作方便。

缺点：

- 会遮挡或压缩媒体。

方案 B：半透明右侧/中间浮层

```text
top: 72px
right: 12px
bottom: 12px
width: min(320px, calc(100vw - 24px))
```

优点：

- 不和顶部标题打架。
- 关闭按钮固定在浮层头部。

缺点：

- 竖屏手机上横向空间少。

建议第一版采用方案 A，但必须满足：

```text
打开词表才占底部
关闭后不保留任何右下角 pill
```

### 2.3 手机旋转学习模式

用户点击旋转后：

```text
进入 rotated study surface
标题、控制、媒体、标签、词表全部进入同一个逻辑横屏布局
整个 surface rotate(90deg)
```

旋转后视觉应该像：

```text
用户竖着拿手机
页面内容像横屏界面被整体转过来
所有控件方向一致
```

旋转模式下：

- 不能保留未旋转标题栏。
- 不能保留未旋转右上角控制。
- 不能保留右下角 pill。
- 打开词表时，词表方向也跟着旋转。
- 词表不能盖住标题导致关不掉。

---

## 3. 新状态模型

### 3.1 区分设备模式

需要一个轻量 viewport hook。

建议新增：

```text
components/layer-demo/use-layer-demo-study-viewport.ts
```

或者直接在 `layer-demo-study-page.tsx` 内部先实现。

返回值：

```ts
type LayerDemoStudyViewport = {
  width: number
  height: number
  isMobile: boolean
  isLandscape: boolean
  safeAreaBottom: number
}
```

第一版不需要读取真实 safe area 数值，CSS 继续用 `env(safe-area-inset-bottom)` 即可。

判断：

```ts
const isMobile = width < 768
const isLandscape = width > height
```

### 3.2 `wordListOpen` 默认值

当前：

```tsx
const [wordListOpen, setWordListOpen] = useState(true)
```

目标：

```tsx
const [wordListOpen, setWordListOpen] = useState(() => false)
```

但桌面可以默认打开，因此更稳的方式是：

```tsx
const [wordListOpen, setWordListOpen] = useState(false)

useEffect(() => {
  if (!viewportReady) return
  setWordListOpen(!isMobile)
}, [viewportReady, isMobile, currentNodeId])
```

注意：

- 不要在用户手动关闭后，因为 resize 小抖动又强行打开。
- 可以用 `hasUserToggledWordListRef` 防止用户选择被覆盖。

建议状态：

```ts
const [wordListOpen, setWordListOpen] = useState(false)
const userToggledWordListRef = useRef(false)
```

切换时：

```ts
function setWordListOpenFromUser(next: boolean) {
  userToggledWordListRef.current = true
  setWordListOpen(next)
}
```

切换 node 时：

```ts
userToggledWordListRef.current = false
setWordListOpen(!isMobile)
```

### 3.3 旋转模式状态

保留：

```ts
const [rotatedStudyView, setRotatedStudyView] = useState(false)
```

但语义改为：

```text
rotatedStudyView = 是否启用 rotated surface
```

不再代表“媒体框旋转”。

旋转入口：

```ts
function toggleRotatedStudyView() {
  setRotatedStudyView((current) => {
    const next = !current
    if (next) {
      setWordListOpen(false)
      setExpandedHotspotId(null)
    }
    return next
  })
}
```

### 3.4 删除右下角 pill

删除这个分支：

```tsx
{wordListOpen ? (
  <section data-study-word-list />
) : (
  <button>本页单词 · 6</button>
)}
```

改成：

```tsx
{wordListOpen ? <WordListPanel /> : null}
```

重新打开只通过控制按钮：

```tsx
<button aria-label={wordListOpen ? "关闭单词列表" : "打开单词列表"} />
```

---

## 4. 组件拆分方案

### 4.1 现有组件职责问题

当前 `LayerDemoStudyImage` 同时负责：

- 媒体展示。
- 气泡标签。
- 右上角控制条。
- 旋转媒体。

下一轮如果继续把所有东西放在 `LayerDemoStudyImage`，旋转 surface 会越来越乱。

建议拆成这些组件：

```text
LayerDemoStudyPage
  - 状态、导航、API 操作、权限判断

LayerDemoStudyChrome
  - 标题栏、返回、当前单词播放状态

LayerDemoStudyControls
  - 视频状态、隐藏/标签/详情、词表按钮、旋转按钮

LayerDemoStudyMedia
  - 只负责图片/视频 contain 展示

LayerDemoStudyHotspotLayer
  - 只负责热点按钮和气泡标签

LayerDemoStudyWordList
  - 词表内容本身

LayerDemoMobileRotatedSurface
  - 手机旋转模式专用布局容器
```

第一版为了快速推进，可以不一次性拆太多文件，但至少需要把“控制条”从 `LayerDemoStudyImage` 中抽出来，否则旋转时无法复用。

最低拆分：

```text
新增 LayerDemoStudyControls
新增 LayerDemoMobileRotatedSurface
保留 LayerDemoStudyImage 作为媒体 + 标签组件，但移除内部控制条
```

---

## 5. 默认手机布局实现

### 5.1 页面结构

`LayerDemoStudyPage` 默认模式建议结构：

```tsx
<main className="fixed inset-0 overflow-hidden bg-[#e7f3f8] text-[#0f172a]">
  {!rotatedStudyView ? (
    <>
      <LayerDemoStudyChrome />
      <LayerDemoStudyControls />
      <section data-study-image-stage>
        <LayerDemoStudyImage />
      </section>
      {wordListOpen ? (
        <section data-study-word-list>
          <LayerDemoStudyWordList />
        </section>
      ) : null}
    </>
  ) : (
    <LayerDemoMobileRotatedSurface />
  )}
</main>
```

### 5.2 手机默认 `image-stage`

手机默认词表关闭时：

```text
top: 0
bottom: 0
```

但需要给标题和控制留视觉空间。可以让媒体本身按全屏 contain 居中，不被裁剪；标题和控制浮在上方。

CSS 思路：

```tsx
className={cn(
  "absolute inset-x-0 top-0 bottom-0 overflow-hidden",
  wordListOpen ? "bottom-[52dvh]" : "bottom-0",
  "md:inset-y-0 md:right-[23rem]"
)}
```

手机默认打开词表时：

```text
stage bottom = 50dvh 或 52dvh
word list panel bottom = 12px
word list height = min(48dvh, 420px)
```

但因为默认关闭，首屏不会压缩。

### 5.3 手机默认词表面板

建议第一版：

```tsx
className="
  absolute z-40
  left-3 right-3 bottom-3
  h-[min(52dvh,28rem)]
  pb-[env(safe-area-inset-bottom)]
"
```

同时保证：

- `top` 不参与。
- 不会接近标题栏。
- 关闭按钮在面板 header 内。
- 内部 rows `overflow-y-auto`。

### 5.4 删除关闭态 pill

关闭词表后：

```tsx
{wordListOpen ? <WordListPanel /> : null}
```

不渲染任何额外底部入口。

---

## 6. Rotated Surface 算法

### 6.1 为什么要算法

如果只是写：

```css
transform: rotate(90deg)
```

会遇到：

- 容器原本宽高还是竖屏。
- 旋转后内容溢出。
- 点击区域错位。
- 标题和词表不知道应该按哪个尺寸布局。

正确做法：

```text
1. 测量真实 viewport：vw, vh
2. 构造逻辑横屏画布：logicalWidth = vh, logicalHeight = vw
3. 在 logicalWidth x logicalHeight 里做正常横屏布局
4. 把整个 surface rotate(90deg)
5. translate 修正，让它覆盖真实竖屏 viewport
```

### 6.2 旋转 surface 尺寸

真实手机：

```text
viewportWidth = 390
viewportHeight = 844
```

旋转逻辑画布：

```text
surfaceWidth = viewportHeight = 844
surfaceHeight = viewportWidth = 390
```

CSS 变量：

```tsx
style={{
  "--study-vw": `${viewport.width}px`,
  "--study-vh": `${viewport.height}px`,
  width: `${viewport.height}px`,
  height: `${viewport.width}px`,
  transform: "translate(-50%, -50%) rotate(90deg)",
  transformOrigin: "center center",
}}
```

容器定位：

```tsx
<div className="absolute left-1/2 top-1/2">
  <div
    className="relative overflow-hidden"
    style={{
      width: viewport.height,
      height: viewport.width,
      transform: "translate(-50%, -50%) rotate(90deg)",
    }}
  />
</div>
```

注意：

`translate(-50%, -50%) rotate(90deg)` 的顺序需要实际验证。如果偏移不正确，改成外层负责居中、内层负责旋转：

```tsx
<div className="absolute left-1/2 top-1/2">
  <div
    style={{
      width: viewport.height,
      height: viewport.width,
      transform: "translate(-50%, -50%)",
    }}
  >
    <div className="h-full w-full rotate-90" />
  </div>
</div>
```

更稳的结构：

```tsx
<div className="absolute inset-0 overflow-hidden">
  <div
    className="absolute left-1/2 top-1/2"
    style={{
      width: viewport.height,
      height: viewport.width,
      transform: "translate(-50%, -50%) rotate(90deg)",
      transformOrigin: "center",
    }}
  >
    <RotatedLogicalLayout />
  </div>
</div>
```

### 6.3 逻辑横屏布局

旋转 surface 内部按横屏排：

```text
surface: 844 x 390

header:
  x: 12
  y: 10
  width: 300-360
  height: 44

controls:
  x: auto
  y: 10
  right: 12
  height: 44

media:
  x: 0
  y: 0
  width: full
  height: full
  padding-top: 62

word list closed:
  no panel

word list open:
  right drawer
  top: 64
  right: 12
  bottom: 12
  width: min(320, surfaceWidth * 0.38)
```

### 6.4 旋转模式词表

旋转模式下词表不再使用外层 `LayerDemoStudyPage` 的绝对定位。

它必须渲染在 `LayerDemoMobileRotatedSurface` 内：

```tsx
{wordListOpen ? (
  <aside className="absolute bottom-3 right-3 top-16 w-[min(20rem,38%)]">
    <LayerDemoStudyWordList compact />
  </aside>
) : null}
```

这样词表会跟着 surface 一起旋转。

### 6.5 旋转模式标题栏

旋转模式下不要渲染普通 header。

而是在 surface 内渲染：

```tsx
<LayerDemoStudyChrome variant="rotated" />
```

样式：

```text
height: 44px
max-width: 360px
left: 12px
top: 10px
```

不要覆盖词表：

```text
词表 top >= header bottom + 8px
```

### 6.6 旋转模式控制条

控制条也放 surface 内：

```tsx
<LayerDemoStudyControls variant="rotated" />
```

位置：

```text
top: 10px
right: 12px
```

如果宽度不够，控制条可以拆成两组：

```text
左侧：视频 badge
右侧：隐藏/标签/详情/列表/恢复
```

不要让 controls 覆盖 header。

---

## 7. 手机气泡标签尺寸和算法

### 7.1 当前气泡问题

当前标签 class：

```tsx
"max-w-[8.75rem] ... px-2.5 py-1.5 text-[11px]"
```

这在桌面可用，但手机上遮挡太多。

尤其是：

```text
security check sign
security tray
water bottle
```

在手机上会形成大面积白色气泡。

### 7.2 引入 label density profile

建议新增：

```ts
type StudyLabelDensity = "desktop" | "mobile" | "mobile-rotated"
```

在 `LayerDemoStudyImage` 或新 `LayerDemoStudyHotspotLayer` 里根据 props 决定。

```ts
const labelDensity =
  rotatedStudyView && isMobile
    ? "mobile-rotated"
    : isMobile
    ? "mobile"
    : "desktop"
```

### 7.3 尺寸规则

desktop：

```text
font-size: 12px
icon: 12px
height: 28-34px
padding-x: 10px
max-width: 140-160px
```

mobile：

```text
font-size: 10px
icon: 12px
height: 22-26px
padding-x: 7px
max-width: 90-104px
border-radius: 999px
```

mobile-rotated：

```text
font-size: 10px
icon: 12px
height: 24-28px
padding-x: 8px
max-width: 104-118px
```

### 7.4 长词缩短

新增显示策略：

```ts
function getCompactHotspotLabel(display: HotspotDisplay, density: StudyLabelDensity) {
  if (density === "desktop") return display.enName
  if (display.enName.length <= 13) return display.enName
  return `${display.enName.slice(0, 12)}...`
}
```

更好的策略：

```text
优先按单词切分
security check sign -> security check...
water bottle -> water bottle
```

### 7.5 碰撞算法参数化

当前 collision 参数固定：

```ts
if (dx < 17 && dy < 8) ...
if (candidate.left < 8 || candidate.left > 92) ...
```

改为：

```ts
type LabelPlacementOptions = {
  minDx: number
  minDy: number
  edgeLeft: number
  edgeRight: number
  edgeTop: number
  edgeBottom: number
}
```

mobile 参数：

```ts
{
  minDx: 21,
  minDy: 10,
  edgeLeft: 10,
  edgeRight: 90,
  edgeTop: 8,
  edgeBottom: 90,
}
```

目的：

- 更严格避让。
- 不让标签贴边溢出。
- 牺牲部分精准贴近，换取可读和不遮挡。

### 7.6 手机标签默认模式

默认手机建议：

```text
annotationMode = labels
只显示英文
不显示中文
不显示 phonetic
```

`detail` 模式才显示中文，但也要限制两行以内。

---

## 8. 分享页和详情页权限逻辑

### 8.1 当前问题

当前 `handleDrillHotspot()` 中：

```tsx
if (childNodeId && sessionState.nodes[childNodeId]) {
  navigateToNode(childNodeId)
  return
}

if (isShowcase) {
  if (!user) {
    router.push("/login?next=/layer-demo")
    return
  }
  setError("示例页不能直接生成细节页，请先生成自己的互动图解书。")
  return
}
```

这个逻辑对 showcase 或分享访客不够合理。

如果 child node 已经存在，访客应该可以直接进入。

如果 child node 不存在，访客才不能生成。

### 8.2 三种权限状态

对每个 hotspot 计算：

```ts
type DrillAccessState =
  | "ready"
  | "owner-can-generate"
  | "visitor-missing"
  | "busy"
```

判断：

```ts
const childNodeId = hotspot.drill?.childNodeId
const hasChildNode = Boolean(childNodeId && sessionState.nodes[childNodeId])
const isOwnerSession = !isShowcase && Boolean(user)
```

规则：

```text
hasChildNode:
  ready

!hasChildNode && isOwnerSession:
  owner-can-generate

!hasChildNode && !isOwnerSession:
  visitor-missing
```

注意：

真实 session 分享页后续可能不是 owner 也能读，这需要路由支持。当前 `/layer-demo/study?sessionId=...` 使用 `requireLayerDemoSessionOwner`，所以真实分享还没有完全开放。

如果要支持真实 session 分享，需要新增 share token 或 public read route。本文先解决 showcase 和已读 session 内的前端行为；真实 session 分享属于后续权限扩展。

### 8.3 词表按钮文案

ready：

```text
查看细节页
```

owner-can-generate：

```text
生成细节图 · 8积分
```

visitor-missing：

```text
暂未生成，请联系所有者生成
```

busy：

```text
细节页生成中
```

### 8.4 访客点击行为

ready：

```ts
navigateToNode(childNodeId)
```

owner-can-generate：

```ts
handleDrillHotspot()
```

visitor-missing：

```ts
setError("这个细节页暂未生成，请联系所有者生成。")
```

不要：

```text
不要 router.push("/login")
不要显示“登录后生成自己的细节页”
不要让访客误以为必须自己生成
```

### 8.5 转场视频权限

同理：

```text
hasTransition:
  转场视频已准备

owner && child exists && !transition:
  生成转场视频 · 50积分

visitor && !transition:
  转场视频暂未生成
```

如果没有播放转场视频入口，第一版只调整按钮文案和禁用状态。

---

## 9. 快速推进顺序

### 9.1 第一阶段：手机默认态清理

目标：

```text
手机默认不打开词表
关闭后不出现右下角 pill
右上角列表按钮是唯一开关
```

改动：

```text
components/layer-demo/layer-demo-study-page.tsx
```

步骤：

1. 加 viewport 判断。
2. 手机默认 `wordListOpen = false`。
3. 桌面默认仍可打开。
4. 删除关闭态 pill。
5. 确认右上角列表按钮能打开词表。

验收：

```text
手机进页面没有底部词表
没有右下角“本页单词 · 6”
点击列表按钮可打开词表
再次点击可关闭
```

### 9.2 第二阶段：抽出 StudyControls

目标：

```text
控制条不再绑定在 LayerDemoStudyImage 内
默认模式和旋转模式都能复用同一控制条
```

新增：

```text
components/layer-demo/layer-demo-study-controls.tsx
```

输入：

```ts
type LayerDemoStudyControlsProps = {
  hasLoopVideo: boolean
  annotationMode: AnnotationMode
  wordListOpen: boolean
  rotatedStudyView: boolean
  onAnnotationModeChange: (mode: AnnotationMode) => void
  onToggleWordList: () => void
  onToggleRotatedStudyView: () => void
}
```

同时：

- `annotationMode` 状态上移到 `LayerDemoStudyPage`。
- `LayerDemoStudyImage` 只消费 `annotationMode`。

### 9.3 第三阶段：新增 RotatedSurface

目标：

```text
旋转模式切换到独立 surface
标题/控制/媒体/标签进入同一旋转坐标系
```

新增：

```text
components/layer-demo/layer-demo-mobile-rotated-surface.tsx
```

输入：

```ts
type LayerDemoMobileRotatedSurfaceProps = {
  node: LayerDemoNode
  title: string
  activeHotspotId: string | null
  expandedHotspotId: string | null
  activeDrillHotspotId: string | null
  activeTransitionHotspotId: string | null
  wordListOpen: boolean
  annotationMode: AnnotationMode
  drillCostText: string
  transitionCostText: string
  isShowcase: boolean
  onBack: () => void
  onToggleWordList: () => void
  onToggleRotatedStudyView: () => void
  onAnnotationModeChange: (mode: AnnotationMode) => void
  onHotspotClick: (hotspot: LayerDemoHotspot) => void
  onWordClick: (hotspot: LayerDemoHotspot) => void
  onToggleExpand: (hotspot: LayerDemoHotspot) => void
  onDrillHotspot: (hotspot: LayerDemoHotspot) => void
  onGenerateTransition: (hotspot: LayerDemoHotspot) => void
  onPlayText: (text: string) => void
}
```

内部：

```tsx
<div data-rotated-study-surface>
  <LayerDemoStudyChrome />
  <LayerDemoStudyControls />
  <LayerDemoStudyImage variant="rotated" />
  {wordListOpen ? <LayerDemoStudyWordList variant="rotated" /> : null}
</div>
```

### 9.4 第四阶段：手机气泡尺寸

目标：

```text
手机标签比桌面小
长词缩短
碰撞算法更严格
```

改动：

```text
components/layer-demo/layer-demo-study-image.tsx
```

或者如果已拆：

```text
components/layer-demo/layer-demo-study-hotspot-layer.tsx
```

步骤：

1. 加 `labelDensity` prop。
2. 加 compact label 文案函数。
3. 加不同 class。
4. 参数化 collision。
5. 对 `security check sign`、`security tray`、`water bottle` 做截图检查。

### 9.5 第五阶段：分享详情权限

目标：

```text
已生成详情访客可进
未生成详情 owner 可生成
未生成详情 visitor 显示联系所有者
```

改动：

```text
components/layer-demo/layer-demo-study-page.tsx
components/layer-demo/layer-demo-study-word-list.tsx
components/layer-demo/layer-demo-study-utils.ts
```

步骤：

1. 新增 `getLayerDemoHotspotDrillAccessState()`。
2. 调整词表按钮文案。
3. 调整 `handleDrillHotspot()` 中 showcase/visitor 分支。
4. 已有 childNode 优先 navigate。
5. 未生成 visitor 不跳登录，只提示。

---

## 10. 代码接入细节

### 10.1 `LayerDemoStudyPage`

需要新增/调整：

```ts
const viewport = useLayerDemoStudyViewport()
const isMobile = viewport.width > 0 && viewport.width < 768
const [annotationMode, setAnnotationMode] = useState<AnnotationMode>("labels")
const [wordListOpen, setWordListOpen] = useState(false)
```

初始化：

```ts
useEffect(() => {
  if (!viewport.ready) return
  if (userToggledWordListRef.current) return
  setWordListOpen(!viewport.isMobile)
}, [viewport.ready, viewport.isMobile])
```

切换 node：

```ts
function navigateToNode(...) {
  ...
  userToggledWordListRef.current = false
  setWordListOpen(!viewport.isMobile)
  setRotatedStudyView(false)
}
```

渲染分支：

```tsx
if (rotatedStudyView && viewport.isMobile) {
  return <LayerDemoMobileRotatedSurface ... />
}

return <DefaultStudyLayout ... />
```

### 10.2 `LayerDemoStudyImage`

移除内部 controls：

```text
删除 data-layer-demo-study-controls 这一块
```

新增 props：

```ts
annotationMode: AnnotationMode
labelDensity: StudyLabelDensity
```

保留：

- 媒体 contain。
- video fallback。
- hotspot click。
- double click zoom。

旋转：

```text
默认模式不再由 StudyImage 自己旋转
rotated surface 内部也不需要 StudyImage 自己 rotate
```

也就是说：

```ts
const mediaRotation = 0
```

因为旋转由 surface 完成。

### 10.3 `LayerDemoStudyControls`

从 StudyImage 抽出后，默认模式位置由 page 控制：

```tsx
<div className="absolute left-3 right-3 top-[4.25rem] z-40 ...">
  <LayerDemoStudyControls />
</div>
```

旋转模式位置由 surface 控制：

```tsx
<div className="absolute right-3 top-3 z-40">
  <LayerDemoStudyControls variant="rotated" />
</div>
```

### 10.4 `LayerDemoStudyWordList`

新增 props：

```ts
variant?: "default" | "mobile" | "rotated"
drillAccessByHotspotId?: Record<string, DrillAccessState>
```

或者更简单：

```ts
getDrillActionState: (hotspot: LayerDemoHotspot) => DrillActionState
```

避免 WordList 自己判断 owner/session。

---

## 11. 权限和分享的细节路线

### 11.1 showcase 分享

当前 showcase URL：

```text
/layer-demo/study?sample=security-tray&nodeId=...
```

这个页面应该：

- 允许未登录打开。
- 已存在 child node 时允许进入。
- 未存在 child node 时提示暂未生成。
- 不显示 `登录后生成自己的细节页`。

### 11.2 真实 session 分享

当前真实 session URL：

```text
/layer-demo/study?sessionId=...&nodeId=...
```

当前 route：

```ts
const { ownedSession } = await requireLayerDemoSessionOwner(sessionId)
if (!ownedSession) redirect("/layer-demo")
```

这说明真实 session 目前不是公开分享。

如果产品要真正支持别人分享真实 session，需要新增一种读取方式：

```text
/layer-demo/study?shareId=...&nodeId=...
```

或：

```text
/layer-demo/study?sessionId=...&shareToken=...&nodeId=...
```

服务端需要：

- 校验 share token。
- 只读 session。
- 不允许生成。
- 不允许扣费。
- 已生成 child 可访问。

这部分不建议和本轮 UI 一起硬改，除非已有 shareToken 数据结构。

### 11.3 本轮可先完成的权限修复

本轮先做：

```text
在当前可打开的 showcase/share-like 页面中：
  已生成 child 直接进入
  未生成 child 显示暂未生成
```

不做：

```text
新增真实 session 公开分享 token
```

除非后续 checklist 明确加入。

---

## 12. 验收口径

### 12.1 手机默认态

打开：

```text
http://localhost:3000/layer-demo/study?sample=security-tray&nodeId=ld_cf298f45-9535-4cec-b201-38263616bd1e
```

需要确认：

- 首屏没有底部词表。
- 右下角没有 `本页单词 · 6`。
- 图片/视频完整显示。
- 标签较小，不大面积遮挡。
- 页面不能上下滚。
- 右上角列表按钮可打开词表。

### 12.2 手机默认打开词表

需要确认：

- 词表不被标题盖住。
- 关闭按钮可见可点。
- 列表内部滚动。
- 详情展开后仍只滚列表。
- 再次点击列表按钮可关闭。

### 12.3 手机旋转态

需要确认：

- 标题栏跟着旋转。
- 控制条跟着旋转。
- 图片/视频跟着旋转。
- 气泡标签跟着旋转。
- 不出现未旋转的顶部栏覆盖画面。
- 不出现右下角 pill。
- 点击列表按钮后，词表跟着旋转打开。
- 词表不被标题盖住。
- 词表关闭按钮可点。

### 12.4 气泡标签

需要确认：

- `security check sign` 不溢出屏幕。
- `security tray` 不遮住过多主体。
- `water bottle`、`shoes`、`suitcase` 可读。
- 手机气泡明显小于桌面。
- 桌面端气泡不被手机样式影响。

### 12.5 分享详情

需要确认：

- 已生成 child node 的 hotspot 显示 `查看细节页`。
- 点击 `查看细节页` 可进入 child node。
- 未生成 child node 的访客看到 `暂未生成，请联系所有者生成`。
- 访客未生成时不跳登录。
- owner 未生成时仍显示 `生成细节图 · 8积分`。
- owner 有 child node 但无 transition 时显示 `生成转场视频 · 50积分`。
- visitor 无 transition 时不显示可扣费生成入口。

---

## 13. 风险和注意事项

### 13.1 不要继续局部 rotate

不要继续在媒体层上叠更多旋转补丁：

```text
标题单独 rotate
按钮单独 rotate
词表单独 rotate
```

这会导致点击区域、z-index、滚动区域越来越乱。

正确做法是：

```text
旋转模式下进入同一个 surface
surface 统一 rotate
```

### 13.2 不要让词表和标题跨坐标系

默认模式可以是普通竖屏坐标系。

旋转模式必须是 rotated surface 坐标系。

不要在旋转模式里同时渲染普通 header 和 rotated word list。

### 13.3 不要把真实分享权限和 UI 重构混在一起失控

本轮 UI 可先解决 showcase 和当前已加载 session 内的行为。

真实 session 分享 token 如果不存在，需要单独设计：

- 数据结构。
- token 生成。
- 只读访问。
- 权限边界。
- 失效策略。

### 13.4 不要影响桌面端

桌面端应该继续：

- 右侧词表默认打开。
- 大尺寸标签。
- 图片/视频 contain。
- 右侧控制不被移动端 rotated surface 影响。

---

## 14. 建议最终文件改动列表

最低改动版本：

```text
components/layer-demo/layer-demo-study-page.tsx
components/layer-demo/layer-demo-study-image.tsx
components/layer-demo/layer-demo-study-word-list.tsx
components/layer-demo/layer-demo-study-utils.ts
```

推荐改动版本：

```text
components/layer-demo/layer-demo-study-page.tsx
components/layer-demo/layer-demo-study-image.tsx
components/layer-demo/layer-demo-study-word-list.tsx
components/layer-demo/layer-demo-study-utils.ts
components/layer-demo/layer-demo-study-controls.tsx
components/layer-demo/layer-demo-study-chrome.tsx
components/layer-demo/layer-demo-mobile-rotated-surface.tsx
components/layer-demo/use-layer-demo-study-viewport.ts
```

如果处理真实分享：

```text
app/layer-demo/study/page.tsx
src/server/services/layer-demo-session-service.ts
src/server/services/layer-demo-auth-service.ts
types/layer-demo.ts
```

---

## 15. 推荐最快推进计划

### Day 1 / 第一轮提交

完成：

- 手机默认词表关闭。
- 删除右下角 pill。
- 右上角列表按钮成为唯一入口。
- 手机默认词表打开不盖标题。

这一步风险低，能立刻改善首屏。

### Day 1 / 第二轮提交

完成：

- 抽出 `LayerDemoStudyControls`。
- `annotationMode` 上移。
- `LayerDemoStudyImage` 只负责媒体和标签。

这一步为 rotated surface 铺路。

### Day 2 / 第三轮提交

完成：

- 新增 `LayerDemoMobileRotatedSurface`。
- 旋转模式下标题、控制、媒体、标签全部进入 surface。
- 删除旋转模式下普通 header。

这是最核心改造。

### Day 2 / 第四轮提交

完成：

- 旋转模式词表进入 surface。
- 词表打开方向和图片一致。
- 关闭按钮不被标题盖住。

### Day 2 / 第五轮提交

完成：

- 手机 label density。
- 长词 compact。
- collision 参数化。

### Day 3 / 第六轮提交

完成：

- 分享/访客详情访问逻辑。
- 已生成 child 直接进入。
- 未生成 visitor 提示联系所有者。
- owner 保留 8/50 积分生成入口。

---

## 16. 最终结论

这次要修的不是一个单独 CSS bug，而是手机端学习页模式设计不清晰：

```text
默认态应该优先看视频/图片
词表应该按需打开
旋转态应该是完整学习界面一起旋转
气泡标签需要手机专用尺寸
分享访客应该能看已生成内容，不能被要求自己生成
```

最快、最稳的方式是：

```text
先清理默认手机态
再抽控制条
再做 rotated surface
再接旋转词表
再调手机气泡
最后改分享详情权限
```

不要再继续给现有 `rotatedStudyView` 增加零散定位补丁。旋转模式必须变成一个独立 surface，否则标题、词表、气泡和点击区域会持续互相打架。
