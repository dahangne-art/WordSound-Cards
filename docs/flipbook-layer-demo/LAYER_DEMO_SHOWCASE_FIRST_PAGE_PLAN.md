# `/layer-demo` 直接展示 Showcase 交互 Demo 的页面改造方案

本文档用于指导下一轮 `/layer-demo` 页面改造：让用户进入 `/layer-demo` 后，不再看到假的占位预览，而是直接看到已经跑通的 `/layer-demo-showcase` 静态示例数据，并且可以马上交互。

核心目标是：

```text
上面：输入场景并生成。
下面：默认展示真实可交互 demo。
生成后：用用户自己的生成结果替换 demo。
历史：进入账号历史，不放在当前页面右侧。
```

这不是重新做一套 OpenFlipbook，也不是把 `/layer-demo-showcase` 页面 iframe 进来。正确做法是：复用现有 `LayerDemoCanvas` 交互组件和 `security-tray` showcase session 数据，在 `/layer-demo` workbench 内部作为默认体验态展示。

---

## 1. 现在的问题

### 1.1 假预览没有说服力

当前 `/layer-demo` 下面的“生成预览”是一个手画的占位场景：

- 只是几个几何色块。
- 没有真实图片。
- 没有真实 hotspot。
- 不能体验点击物品、看单词、播放发音、进入细节页。
- 用户很难理解“互动英语图解书”的价值。

实际项目里已经有一个跑通的静态展示页：

```text
/layer-demo-showcase
```

它的数据在：

```text
public/layer-demo-showcase/security-tray/showcase-session.json
public/layer-demo-showcase/security-tray/root.png
public/layer-demo-showcase/security-tray/child.png
public/layer-demo-showcase/security-tray/security-tray-transition.mp4
public/layer-demo-showcase/security-tray/*.mask.png
```

这个示例已经能演示：

- root 场景图。
- 图中对象 hotspot。
- 单词标签。
- 单词详情。
- 发音。
- 进入下一层。
- 转场视频。
- child page。

所以 `/layer-demo` 默认应该直接展示这个真实 demo。

### 1.2 右侧信息栏导致页面歪

当前“学习路径 / 最近生成”放在画布右侧，问题是：

- 画布区域和右侧卡片高度不一致，视觉上歪。
- 右侧内容抢占主画布宽度。
- “最近生成”不是当前页面最重要的任务。
- 历史记录应该属于账号中心，而不是主生成页。

结论：

```text
/layer-demo 主页面不放右侧历史栏。
主区域保持一列：输入卡 + 交互画布。
```

### 1.3 生成按钮位置不对

当前按钮在输入卡右上侧，像单独飘在一块区域里。用户指出应该参考首页原来的放法。

首页 `components/workbench.tsx` 的核心模式是：

```text
输入卡内部：
  上方是 textarea / batch editor
  下方是设置、提示、生成按钮
  生成按钮在底部右侧
```

`/layer-demo` 应该照这个结构：

```text
输入卡：
  textarea
  底部左侧：建议主题 + 状态提示
  底部右侧：生成按钮 + 清空按钮 + 字数
```

---

## 2. 改造后的页面结构

最终页面结构建议如下：

```text
SiteHeader / MobileHeader

Hero
  小胶囊：从主题到可点击图解书
  H1：把课堂场景变成 AI 互动英语图解书
  描述：输入一个学习场景...

Prompt Workbench Card
  Textarea
  Footer Row
    左：建议主题 chips
    中：当前状态提示
    右：生成按钮 / 清空按钮 / 字数

Interactive Preview Section
  Section Header
    未生成：可互动示例
    生成中：正在生成你的图解书
    已生成：你的互动图解书
  LayerDemoCanvas
    未生成：showcase session current node
    已生成：user session current node
```

移动端结构保持同样顺序，不做右侧栏：

```text
Hero
Input Card
可互动示例 Canvas
```

---

## 3. 状态设计

### 3.1 页面展示状态

建议在 `LayerDemoWorkbench` 里明确区分两种 session：

```ts
type PreviewMode = "showcase" | "generated"
```

页面状态可以这样理解：

```text
没有用户 session：previewMode = showcase
用户点击生成：stage = generating_root，但画布仍可显示 showcase，或显示生成中 overlay
用户 root 生成成功：previewMode = generated
用户点击清空：previewMode 回到 showcase
```

不一定真的需要单独建 `previewMode` state，也可以用：

```ts
const visibleNode = canvasNode ?? showcaseCurrentNode
const isShowingShowcase = !canvasNode
```

但从可维护性看，显式 `previewMode` 更清楚。

### 3.2 Showcase 默认态

未生成前：

```text
section title: 可互动示例
section desc: 点击图中物品，听发音、看例句，并进入下一层细节页。
canvas data: showcase session
```

用户可以直接点击图上的对象，不需要等待生成。

### 3.3 生成中态

用户点生成后：

```text
stage = generating_root
```

有两种方案：

#### 推荐方案 A：保留 showcase，可加轻量生成中提示

画布仍然展示 showcase。输入卡状态提示显示“正在生成插画并识别物品”。

优点：

- 用户等待时还可以理解交互。
- 页面不会突然变空。
- 实现最简单。

#### 备选方案 B：画布上加生成中 overlay

在 showcase canvas 上方加一个半透明 loading 层：

```text
正在生成你的图解书，通常需要 40-120 秒
```

优点：

- 用户知道自己的生成正在进行。

风险：

- 如果 overlay 太重，会挡住 demo 交互。

建议先做 A，后续再决定是否加轻 overlay。

### 3.4 生成完成态

root node 完成后：

```text
section title: 你的互动图解书
section desc: 点击图片里的英文标签，可以听发音、看例句，也可以继续进入下一层细节页。
canvas data: user session currentNode
```

所有已有动态能力继续沿用：

- 点击 hotspot。
- 移动端 bottom sheet。
- drill child。
- poll job。
- transition video。
- finish transition。
- breadcrumb navigation。

### 3.5 清空态

用户点击清空：

```text
清空用户 session
回到 showcase 默认态
prompt 可保留默认 prompt 或清空
stage = idle
```

建议清空后回到默认 prompt：

```text
机场值机英语场景
```

---

## 4. 需要复用的数据和组件

### 4.1 复用组件

核心组件继续用：

```text
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-breadcrumb.tsx
components/layer-demo/layer-demo-mobile-word-sheet.tsx
```

不要复制一份 Canvas。

### 4.2 复用 showcase 数据读取逻辑

当前 `/layer-demo-showcase/page.tsx` 里有读取静态数据的逻辑：

```ts
async function readShowcaseData(): Promise<ShowcaseData> {
  const baseDir = path.join(
    process.cwd(),
    "public",
    "layer-demo-showcase",
    "security-tray",
  )
  const data = JSON.parse(
    await readFile(path.join(baseDir, "showcase-session.json"), "utf8"),
  ) as ShowcaseData
  ...
}
```

这个逻辑不要复制两份。建议抽成服务/helper：

```text
src/server/services/layer-demo-showcase-data.ts
```

导出：

```ts
export type LayerDemoShowcaseData = {
  session: LayerDemoFlipbookSession
  showcaseHotspotId: string
  showcaseTransitionId: string
  detailFrames?: ...
  detailNodes?: ...
  klingTransitions?: ...
}

export async function readLayerDemoShowcaseData(): Promise<LayerDemoShowcaseData>
```

然后两个页面都用它：

```text
app/layer-demo-showcase/page.tsx
app/layer-demo/page.tsx
```

### 4.3 `/layer-demo` page 传入 showcase 数据

现在 `/layer-demo/page.tsx` 是：

```tsx
<LayerDemoWorkbench />
```

改成 server component 读取 showcase 数据后传入：

```tsx
const showcaseData = await readLayerDemoShowcaseData()

<LayerDemoWorkbench showcaseData={showcaseData} />
```

`LayerDemoWorkbench` 变成：

```ts
export function LayerDemoWorkbench({
  showcaseData,
}: {
  showcaseData: LayerDemoShowcaseData
})
```

---

## 5. 如何把 showcase 数据接进 `LayerDemoWorkbench`

### 5.1 准备 showcase session state

在 `LayerDemoWorkbench` 内增加：

```ts
const [showcaseSession, setShowcaseSession] = useState(() =>
  resetShowcaseSession(showcaseData),
)
```

这里可以复用 `components/layer-demo/layer-demo-showcase-workbench.tsx` 里的思路。

当前 showcase workbench 里有：

```ts
prepareShowcaseData(data)
resetSession(preparedData)
breadcrumbFor(...)
```

建议不要直接从 showcase workbench 里 import 私有函数。更好的方式是抽一个共享 helper：

```text
components/layer-demo/layer-demo-showcase-session.ts
```

导出：

```ts
export function prepareLayerDemoShowcaseData(data: LayerDemoShowcaseData)
export function resetLayerDemoShowcaseSession(preparedData): LayerDemoFlipbookSession
export function getLayerDemoShowcaseTransitionId(preparedData): string
```

这样：

- `/layer-demo-showcase` 用它。
- `/layer-demo` 也用它。
- 不会出现两套静态 demo 准备逻辑。

### 5.2 统一当前显示节点

`LayerDemoWorkbench` 当前有：

```ts
const currentNode = useMemo(() => {
  if (!session) return null
  return session.nodes[session.currentNodeId] ?? null
}, [session])

const canvasNode = currentNode?.imageUrl ? currentNode : null
```

改造后建议：

```ts
const userCurrentNode = ...
const showcaseCurrentNode = showcaseSession.nodes[showcaseSession.currentNodeId] ?? null

const visibleSession = session ?? showcaseSession
const visibleNode = userCurrentNode?.imageUrl ? userCurrentNode : showcaseCurrentNode
const showingShowcase = !session || !userCurrentNode?.imageUrl
```

然后画布传：

```tsx
<LayerDemoCanvas
  page={visibleNode}
  ...
/>
```

### 5.3 Showcase 的点击进入细节

当 `showingShowcase === true` 时，点击 hotspot 不应该调用动态 `/api/layer-demo/drill`。

应该走 showcase 静态逻辑：

```ts
function handleShowcaseDrillHotspot(hotspot: LayerDemoHotspot) {
  const childNodeId = hotspot.drill?.childNodeId
  const transitionId =
    hotspot.drill?.transitionId ?? preparedShowcaseData.showcaseTransitionId
  const transition = showcaseSession.transitions[transitionId]

  if (transition?.status === "ready" && transition.videoUrl) {
    setShowcaseActiveTransitionId(transitionId)
    setShowcaseActiveTransitionHotspotId(hotspot.id)
    return
  }

  if (childNodeId && showcaseSession.nodes[childNodeId]) {
    setShowcaseSession({
      ...showcaseSession,
      currentNodeId: childNodeId,
      history: ...
    })
  }
}
```

动态生成态继续走现有：

```ts
handleDrillHotspot(hotspot)
```

可以包装成一个统一 handler：

```ts
function handleVisibleDrillHotspot(hotspot: LayerDemoHotspot) {
  if (showingShowcase) {
    handleShowcaseDrillHotspot(hotspot)
    return
  }
  void handleDrillHotspot(hotspot)
}
```

### 5.4 Showcase 的 transition finish/cancel

同样要区分：

```ts
function finishVisibleTransition() {
  if (showingShowcaseTransition) {
    finishShowcaseTransition()
    return
  }
  finishTransition()
}
```

`activeTransition` 也要从 visible mode 里取：

```ts
const visibleActiveTransition = showingShowcase
  ? showcaseActiveTransition
  : activeTransition
```

### 5.5 Breadcrumb 的展示策略

未生成前可以展示 showcase breadcrumb，但为了不让页面复杂，建议：

- 第一版：showcase 模式不展示 breadcrumb。
- 用户点击进入 child 后，显示简化 breadcrumb 或“返回示例首页”。

更简单的第一版：

```text
showcase 模式只允许从 root -> child -> 返回 root（通过画布内部或重置示例按钮）。
不放完整 breadcrumb。
```

动态生成完成后再展示正式 breadcrumb。

---

## 6. 输入卡按钮怎么放

### 6.1 对齐首页结构

参考 `components/workbench.tsx` 里的输入卡：

```text
textarea/editor
底部 controls row
```

`/layer-demo` 输入卡改成：

```tsx
<div className="input-card">
  <Textarea />

  <div className="footer">
    <div className="left">
      {suggestions.map(...)}
      <span>建议先测试...</span>
    </div>

    <div className="right">
      <span>{length}/120</span>
      <Button>生成 <ArrowRight /></Button>
      <Button variant="secondary" size="icon"><RotateCcw /></Button>
    </div>
  </div>
</div>
```

### 6.2 桌面端布局

桌面端：

```text
Textarea 高度 120-140px
footer row 高度 48-56px
生成按钮放右下角
清空按钮紧挨着生成按钮
字数在按钮左侧
```

按钮不再放在 textarea 右上角。

### 6.3 移动端布局

移动端：

```text
Textarea
建议主题横向滚动
底部：生成按钮 full width + 清空 icon button
字数放下一行右侧
```

不要在移动端强行做左右分栏。

---

## 7. 历史记录怎么放进账号

### 7.1 页面层面

`/layer-demo` 页面不要再放“最近生成”卡片。

账号入口建议：

```text
头像下拉菜单
  生成历史
```

进入：

```text
/dashboard/history
```

在历史页增加 tab：

```text
图片词卡
批量生成
互动图解书
```

### 7.2 数据层面

建议新增表：

```sql
layer_demo_sessions
```

字段建议：

```text
id
session_no 或 session_id
user_id
prompt
title
preview_image_url
status
root_node_id
current_node_count
hotspot_count
max_depth
storage_root
created_at
updated_at
```

状态：

```text
queued
processing
root_ready
ready
partial_ready
failed
```

第一版可以只记录 root session，不记录每个 child 节点详情。点历史时读取 sessionId，再用现有文件 session store 读取完整 session。

### 7.3 API

新增：

```text
GET /api/layer-demo/sessions?page=1&pageSize=20
GET /api/layer-demo/sessions/[sessionId]
```

生成创建时：

```text
POST /api/layer-demo/session/create
```

如果用户已登录：

- 创建 layer_demo_sessions 记录。
- 后续 root job 完成后更新 preview/status/hotspotCount。

如果未登录：

- 可以允许体验，但不入账号历史。
- 或生成前跳转登录，这取决于产品策略。

### 7.4 快速推进建议

历史不要和本次页面改造混在一个 PR 里。

建议拆成两步：

1. 本轮先移除右侧 localStorage 最近生成卡片。
2. 下一轮单独做账号级互动图解书历史。

这样页面体验可以马上修好，历史入库不会拖慢当前可见问题。

---

## 8. 最短实施路径

### Phase 1：页面立刻变好

目标：不碰数据库，快速解决用户看到的问题。

改动：

1. 删除 `/layer-demo` 右侧栏：
   - 学习路径卡片移除。
   - 最近生成卡片移除。
   - 主体 grid 改为单列。

2. 输入卡按钮挪到底部右侧：
   - 不再右上角竖排。
   - 生成按钮使用首页类似主按钮样式。
   - 清空用 icon button。

3. 默认预览改成 showcase：
   - `/layer-demo/page.tsx` 读取 showcase data。
   - `LayerDemoWorkbench` 接收 `showcaseData`。
   - 未生成时渲染 showcase session。
   - 生成完成后渲染用户 session。

4. 文案更新：
   - 未生成：`可互动示例`
   - 生成中：`正在生成你的互动图解书`
   - 生成完成：`你的互动图解书`

验收：

```text
打开 /layer-demo，不生成也能点击 demo。
输入卡右上角没有任何重叠。
页面下方不再有右侧歪斜栏。
点击生成后，生成流程仍正常。
清空后回到 demo。
```

### Phase 2：账号级历史

目标：把互动图解书历史放进用户账号。

改动：

1. 加 DB table。
2. 加 service。
3. session create 写历史记录。
4. root job 完成更新历史记录。
5. `/dashboard/history` 增加互动图解书 tab。
6. 历史列表支持打开 session。

验收：

```text
登录后生成图解书，会进入历史。
换浏览器登录同账号，能看到历史。
历史里能打开之前的互动图解书。
未登录体验不污染账号历史。
```

---

## 9. 推荐文件改动清单

### Phase 1 必改

```text
app/layer-demo/page.tsx
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-showcase-workbench.tsx
components/layer-demo/layer-demo-showcase-session.ts
src/server/services/layer-demo-showcase-data.ts
```

说明：

- `layer-demo-showcase-session.ts`：把 showcase workbench 里的 prepare/reset 逻辑抽出来。
- `layer-demo-showcase-data.ts`：把 page 里的 JSON 读取逻辑抽出来。
- `layer-demo-showcase-workbench.tsx`：改成使用共享 helper，确保没有重复逻辑。
- `layer-demo-workbench.tsx`：接入 showcase 默认态，调整布局。
- `app/layer-demo/page.tsx`：读取并传入 showcase data。

### Phase 1 可能改

```text
components/layer-demo/layer-demo-canvas.tsx
```

如果 Canvas 已经能满足展示，不要改。只有以下情况才改：

- 需要支持 showcase 和 generated 两种 mode 的微小文案差异。
- 需要隐藏某些调试控件。
- 需要修移动端细节。

### Phase 2 必改

```text
src/server/db/schema.ts
drizzle/*.sql
src/server/services/layer-demo-history-service.ts
app/api/layer-demo/sessions/route.ts
app/api/layer-demo/sessions/[sessionId]/route.ts
app/api/layer-demo/session/create/route.ts
src/server/services/layer-demo-async-workflow.ts
app/dashboard/history/page.tsx
types/layer-demo.ts
```

---

## 10. 关键风险和规避

### 10.1 风险：把 showcase 逻辑复制到 `/layer-demo`

不要复制。复制会导致以后两个页面交互不一致。

规避：

```text
抽 helper，共享 prepare/reset/transition lookup。
```

### 10.2 风险：未生成时点击 demo 调用了动态 drill API

这是最容易出错的点。

规避：

```text
所有点击 handler 都判断 showingShowcase。
showcase 模式只改本地 showcaseSession。
generated 模式才调用 /api/layer-demo/drill。
```

### 10.3 风险：生成中把 demo 清空，用户只能看 loading

不要这样。

规避：

```text
生成中继续展示 demo，只在输入卡状态里提示正在生成。
```

### 10.4 风险：历史入库拖慢页面体验修复

历史是后端任务，和页面首屏体验可以拆开。

规避：

```text
Phase 1 先删右侧 localStorage 历史。
Phase 2 再做账号级历史。
```

### 10.5 风险：按钮又漂移

按钮必须属于 input footer，而不是绝对定位。

规避：

```text
不要使用 absolute 定位生成按钮。
使用 flex/grid footer row。
```

---

## 11. 验收清单

### 桌面端

- [ ] 输入卡右上角没有任何重叠。
- [ ] 生成按钮在输入卡底部右侧。
- [ ] 清空按钮在生成按钮旁边。
- [ ] 字数不漂浮、不压内容。
- [ ] 下方默认展示真实 `security-tray` demo。
- [ ] 点击 demo 物品能打开单词详情。
- [ ] 点击进入细节页能播放转场或进入 child。
- [ ] 页面没有右侧歪斜历史栏。
- [ ] 页面没有横向滚动。

### 移动端

- [ ] Hero 不占用过多首屏。
- [ ] 输入卡按钮不挤压。
- [ ] 建议主题横向滚动无明显滚动条。
- [ ] 默认 demo 能点击。
- [ ] 单词详情使用移动端 sheet。
- [ ] 没有横向滚动。

### 生成流程

- [ ] 点击生成后仍调用 `/api/layer-demo/session/create`。
- [ ] root job polling 正常。
- [ ] root ready 后替换 showcase。
- [ ] 生成失败时 demo 不被破坏。
- [ ] 清空后回到 showcase demo。

### 历史流程（Phase 2）

- [ ] 互动图解书历史在账号历史页，不在 `/layer-demo` 右侧。
- [ ] 登录用户生成后进入历史。
- [ ] 历史可分页。
- [ ] 历史可恢复 session。
- [ ] 未登录用户策略明确。

---

## 12. 建议推进顺序

建议按这个顺序做，最快稳定：

1. 抽 `readLayerDemoShowcaseData()`。
2. 抽 showcase session prepare/reset helper。
3. 改 `/layer-demo-showcase` 使用 helper，确认展示不变。
4. 改 `/layer-demo/page.tsx` 传 showcaseData。
5. 改 `/layer-demo` 默认 canvas 使用 showcase session。
6. 增加 showcase click/drill/transition 本地 handler。
7. 删除右侧学习路径和最近生成卡片。
8. 输入卡按钮移到底部右侧。
9. 桌面截图验证。
10. 移动端截图验证。
11. 跑 `npm run lint`。
12. 单独开启账号级历史 Phase 2。

---

## 13. 最终产品体验

改完后，用户打开 `/layer-demo` 应该马上理解：

```text
我可以先玩下面这个示例。
点图里的物品可以学单词。
还能进入下一层细节页。
上面输入自己的课堂主题，就能生成同样的互动图解书。
```

这比“生成预览 + 说明卡片”更直接，也更符合这个功能真正想卖的价值。
