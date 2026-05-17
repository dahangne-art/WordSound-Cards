# Layer Demo 手机端学习页实施方案

本文档用于指导 `/layer-demo` 手机端从“生成工作台里临时弹出单词面板”升级为“独立、稳定、可播放、可继续深入的英语图解书学习页”。

核心目标是解决当前手机端最严重的问题：

```text
标签不稳定
单词列表会消失
详情从底部弹出导致上下文丢失
气泡点击和画面点击互相干扰
手机端不像一个可长期学习的页面
```

最终方向不是继续加固现有 bottom sheet，而是新增一个专门学习页：

```text
/layer-demo/study?sessionId=xxx&nodeId=xxx
```

`/layer-demo` 继续承担生成、展示、历史和入口职责；`/layer-demo/study` 只承担学习职责。

---

## 1. 产品结论

### 1.1 为什么不要继续修当前 bottom sheet

当前手机端把太多事情塞进同一个页面：

- 输入场景。
- 生成根图。
- 展示示例。
- 展示当前图层。
- 展示标签。
- 展示气泡说明。
- 展示单词列表。
- 展示单词详情。
- 触发细节图生成。
- 播放或生成转场视频。

手机屏幕无法同时承载这些内容，所以现有实现自然会走向：

- 标签被隐藏或变得不可点。
- 单词列表被折叠或被详情替代。
- 详情面板从底部覆盖图片。
- 用户点完一个词以后不知道还能点哪里。

这不是一个单纯 CSS 问题，而是信息架构问题。

### 1.2 新方案的核心原则

学习页必须固定这几个优先级：

```text
图片始终可见
标签始终可见
单词列表始终可见
点击图片标签和点击词表都能播放声音
单词详情只能在词表里展开
生成下一层和生成视频必须是显式动作
```

### 1.3 推荐体验

用户在 `/layer-demo` 生成或浏览图解书后，点击“学习本页”进入：

```text
/layer-demo/study?sessionId=lds_xxx&nodeId=node_xxx
```

学习页结构：

```text
顶部导航条
  返回
  当前页标题
  单词数量

图片学习区
  当前图片
  常驻英文标签
  点击标签播放声音
  当前选中标签高亮

固定单词列表
  每个词一行
  点击行播放声音
  当前选中行高亮
  点击展开详情
  详情内有例句、中文、词汇、继续深入按钮
```

---

## 2. 当前代码依据

### 2.1 旧音频单词卡可复用经验

旧页面：

```text
app/audio-card/[generationNo]/page-client.tsx
components/generation/interactive-generation-image.tsx
components/generation/audio-card-word-list.tsx
```

它成功的点：

- 图片是主舞台。
- 词表是稳定区域，不会因为点击某个词就消失。
- 点击图片热点可以播放声音。
- 点击词表行也可以播放声音。
- active word 同时反馈在图片和列表上。

`/layer-demo/study` 应该复刻这个交互范式，但数据来源换成 `LayerDemoNode.hotspots`。

### 2.2 当前 layer-demo 可复用数据

类型位置：

```text
types/layer-demo.ts
```

关键字段：

```ts
LayerDemoNode {
  id: string
  title: string
  imageUrl: string
  imageWidth: number
  imageHeight: number
  hotspots: LayerDemoHotspot[]
  parentId?: string
  depth: number
  childNodeIds: string[]
}

LayerDemoHotspot {
  id: string
  label: string
  zhLabel: string
  bbox: LayerDemoBox
  sentence: string
  zh: string
  pronunciationText?: string
  audioUrl?: string
  detail?: LayerDemoHotspotDetail
  learningOverlay?: LayerDemoHotspotLearningOverlay
  drill?: LayerDemoHotspotDrillState
}
```

这些字段已经足够支持：

- 图片标签定位。
- 英文名。
- 中文名。
- 发音文本。
- 例句。
- 中文翻译。
- 详情词汇。
- 下一层生成状态。

### 2.3 当前音频工具可复用

文件：

```text
components/openflipbook/openflipbook-audio.ts
```

可复用函数：

```ts
playOpenFlipbookAudio(text)
preloadOpenFlipbookAudio(texts)
```

学习页不需要重新写音频播放逻辑。

### 2.4 当前移动端 bottom sheet 可拆出纯数据逻辑

文件：

```text
components/layer-demo/layer-demo-mobile-word-sheet.tsx
```

里面有可复用的思路：

- `hotspotDisplay()`
- `collectHotspotAudioTexts()`
- `isHotspotDrillBusy()`
- `hotspotDrillButtonLabel()`

建议不要直接复用整个 `LayerDemoMobileWordSheet` 组件，因为它的 UI 模型就是 bottom sheet；但可以把纯函数抽到新文件：

```text
components/layer-demo/layer-demo-study-utils.ts
```

---

## 3. 新增路由设计

### 3.1 新增页面

新增：

```text
app/layer-demo/study/page.tsx
```

职责：

- 读取 query。
- 获取当前用户是否拥有该 session。
- 读取 session 数据。
- 读取指定 node。
- 将数据传给 client component。

推荐 query：

```text
/layer-demo/study?sessionId=lds_xxx&nodeId=node_xxx
```

可选支持 showcase：

```text
/layer-demo/study?sample=security-tray&nodeId=showcase_root
```

第一版可以先不做复杂 sample 参数，直接让 showcase 入口用本地 prepared showcase session。

### 3.2 权限边界

真实用户生成的 session：

- 必须登录。
- 必须是 session owner。
- 非 owner 返回 404 或跳回 `/layer-demo`。

公开示例：

- 可以免登录访问。
- 只允许学习和播放。
- 不允许真正生成新的用户细节图。
- 未登录点击 `生成细节图 · 8积分` 时跳 `/login?next=/layer-demo` 或提示登录。

### 3.3 推荐服务端读取方式

已有 owner 校验：

```text
src/server/services/layer-demo-auth-service.ts
requireLayerDemoSessionOwner(sessionId)
```

已有 session 读取：

```text
src/server/services/layer-demo-session-service.ts
readLayerDemoSession(sessionId)
```

已有历史 owner 读取：

```text
src/server/services/layer-demo-history-service.ts
getLayerDemoHistorySessionForUser(input)
```

学习页服务端优先使用 owner 校验，不要直接暴露任意 session id。

---

## 4. 新增组件拆分

### 4.1 页面 client 组件

新增：

```text
components/layer-demo/layer-demo-study-page.tsx
```

职责：

- 管理 activeHotspotId。
- 管理 expandedHotspotId。
- 调用播放音频。
- 调用 drill API。
- 轮询 task status。
- 生成完成后跳转到新的 nodeId。

核心 props：

```ts
type LayerDemoStudyPageProps = {
  session: LayerDemoFlipbookSession
  initialNodeId: string
  isShowcase?: boolean
}
```

### 4.2 图片标签组件

新增：

```text
components/layer-demo/layer-demo-study-image.tsx
```

职责：

- 渲染当前图片。
- 按 `hotspot.bbox` 渲染标签。
- 处理标签点击。
- 显示 active 样式。
- 保持标签常驻。

核心 props：

```ts
type LayerDemoStudyImageProps = {
  node: LayerDemoNode
  activeHotspotId?: string | null
  disabledHotspotIds?: string[]
  onHotspotClick: (hotspot: LayerDemoHotspot) => void
}
```

### 4.3 常驻词表组件

新增：

```text
components/layer-demo/layer-demo-study-word-list.tsx
```

职责：

- 渲染所有 hotspot。
- 点击行播放声音。
- active 行高亮。
- 支持展开详情。
- 详情在行内展开，不从底部弹出。
- 显示生成细节图按钮。

核心 props：

```ts
type LayerDemoStudyWordListProps = {
  node: LayerDemoNode
  activeHotspotId?: string | null
  expandedHotspotId?: string | null
  activeDrillHotspotId?: string | null
  drillCostText: string
  globalInteractionLocked?: boolean
  onWordClick: (hotspot: LayerDemoHotspot) => void
  onToggleExpand: (hotspot: LayerDemoHotspot) => void
  onDrillHotspot: (hotspot: LayerDemoHotspot) => void
}
```

### 4.4 工具函数

新增：

```text
components/layer-demo/layer-demo-study-utils.ts
```

建议放入：

```ts
getLayerDemoHotspotDisplay(hotspot)
collectLayerDemoHotspotAudioTexts(hotspots)
isLayerDemoHotspotDrillBusy(hotspot)
getLayerDemoHotspotDrillButtonLabel(hotspot)
getLayerDemoStudyUrl(input)
```

这样 `LayerDemoMobileWordSheet` 后续也可以复用这些函数，减少重复。

---

## 5. 手机端布局方案

### 5.1 竖屏布局

推荐高度：

```text
顶部栏：44px - 52px
图片学习区：52dvh - 58dvh
词表区：剩余高度，最小 36dvh
```

结构：

```tsx
<main className="flex min-h-dvh flex-col">
  <StudyTopBar />
  <section className="min-h-0 flex-[1.08]">
    <LayerDemoStudyImage />
  </section>
  <section className="min-h-[36dvh] flex-[0.92]">
    <LayerDemoStudyWordList />
  </section>
</main>
```

### 5.2 横屏和桌面布局

横屏或桌面可以用左右布局：

```text
左侧：图片学习区
右侧：词表区
```

推荐断点：

```text
md 以下：上下布局
md 以上：左右布局
```

桌面不是第一优先级，但不要做坏。

### 5.3 标签样式

标签不再用大气泡。

推荐：

- 小 pill。
- 高对比但不遮挡图片。
- 当前 active 放大一点或加描边。
- 标签最长控制宽度。
- 文本不换成两三行。
- 如果英文太长，使用 `max-width` + `truncate`。

示例样式方向：

```text
默认：白底、深色字、轻描边
active：橙色或黑色底、白字
busy：降低透明度，加 spinner
```

### 5.4 标签定位

第一版快速推进：

- 直接用 `bbox` 中心点定位标签。
- 标签放在 bbox 上边或中心附近。
- 点击区域可以用 bbox 透明按钮放大命中。

后续优化：

- 对密集标签做避让。
- 复用 `layer-demo-canvas.tsx` 里的 label placement 算法。
- 支持 pinch zoom 后 label 跟随缩放。

第一版不要一开始就迁移完整 label placement 算法，否则推进会变慢。

---

## 6. 交互行为

### 6.1 点击图片标签

行为：

```text
setActiveHotspotId(hotspot.id)
setExpandedHotspotId(hotspot.id)
playOpenFlipbookAudio(pronunciationText)
scroll word list row into view
```

重点：

- 点击图片标签后，词表不能消失。
- 详情不是弹层，而是对应 row 展开。

### 6.2 点击词表行

行为：

```text
setActiveHotspotId(hotspot.id)
playOpenFlipbookAudio(pronunciationText)
```

如果用户点的是展开按钮或详情区域：

```text
setExpandedHotspotId(current === hotspot.id ? null : hotspot.id)
```

### 6.3 点击例句

行为：

```text
playOpenFlipbookAudio(sentence)
```

例句应该是可点的，但不要做成大按钮挤压布局。

### 6.4 点击生成细节图

按钮位置：

```text
展开的词表行内部
```

按钮文案：

```text
生成细节图 · 8积分
```

如果已经有 child：

```text
进入细节页
```

如果生成中：

```text
细节页生成中
```

如果失败：

```text
重新生成细节图 · 8积分
```

注意：

- 第一版不要默认生成转场视频。
- 点击生成细节图只调用 `detail_image`，成本是 `8 credits`。
- 生成完成后直接跳到新学习页：

```text
/layer-demo/study?sessionId=xxx&nodeId=childNodeId
```

### 6.5 转场视频入口

第一版不放在主路径。

第二版再加：

```text
生成转场视频 · 50积分
```

位置：

- 可以放在 child ready 后的详情行里。
- 或进入细节页按钮旁边的二级菜单。

原则：

- 不自动生成。
- 不隐藏扣费。
- 不跟 `8 credits` 的细节图按钮混在一起。

---

## 7. 数据流

### 7.1 真实 session 学习页加载

流程：

```text
GET /layer-demo/study?sessionId=lds_xxx&nodeId=node_xxx
  -> requireLayerDemoSessionOwner(sessionId)
  -> readLayerDemoSession(sessionId)
  -> validate node exists
  -> render LayerDemoStudyPage
```

### 7.2 点击生成细节图

流程：

```text
LayerDemoStudyWordList
  -> onDrillHotspot(hotspot)
  -> POST /api/layer-demo/drill
       sessionId
       nodeId
       hotspotId
       generateTransition: false
       trackTransition: false
       generateLoopVideo: false
  -> refreshAccount()
  -> poll /api/layer-demo/task/status
  -> get updated session
  -> find hotspot.drill.childNodeId
  -> router.push(/layer-demo/study?sessionId=xxx&nodeId=childNodeId)
```

关键请求 body：

```json
{
  "sessionId": "lds_xxx",
  "nodeId": "node_xxx",
  "hotspotId": "hotspot_xxx",
  "generateTransition": false,
  "trackTransition": false,
  "generateLoopVideo": false
}
```

### 7.3 cached child

如果热点已经有：

```ts
hotspot.drill?.childNodeId
```

并且 session 里存在该 node：

```ts
session.nodes[childNodeId]
```

点击按钮直接跳转，不调用 drill API，不扣积分。

### 7.4 已排队或运行中

如果：

```ts
hotspot.drill.state in ["queued", "generating", "generating_child"]
```

按钮 disabled，显示当前状态，继续轮询。

---

## 8. 积分规则

本方案沿用已完成的 layer-demo 计费口径：

```text
生成图片：8 credits
生成视频：50 credits
```

### 8.1 学习页中会出现的收费动作

第一版只出现：

```text
生成细节图 · 8积分
```

这对应 `detail_image`。

### 8.2 第一版不出现或弱化的收费动作

第一版不主动展示：

```text
生成转场视频 · 50积分
生成循环视频 · 50积分
```

原因：

- 手机端核心问题是学习体验不可用。
- 视频成本高，不能作为点击词汇后的隐式副作用。
- 先让用户明确获得“图 + 词 + 声音 + 下一层”的价值。

### 8.3 不收费动作

学习页内这些不收费：

- 播放单词发音。
- 播放例句。
- 展开详情。
- 切换 active 单词。
- 返回上一层。
- 查看已有 child。
- 查看公开示例。

---

## 9. `/layer-demo` 如何接入学习页

### 9.1 手机端入口

在 `components/layer-demo/layer-demo-workbench.tsx` 里，当前有 node 时显示：

```text
学习本页
```

按钮位置：

- 手机端画布上方或画布下方的主操作区。
- 不要藏在 debug 或二级菜单里。

点击：

```ts
router.push(getLayerDemoStudyUrl({
  sessionId: session.id,
  nodeId: currentNode.id,
}))
```

### 9.2 示例入口

公开 showcase 示例也应该能进入学习页。

第一版快速方案：

- 在 `/layer-demo` 内部展示示例时，仍保持现有交互。
- 只对真实用户 session 增加“学习本页”跳转。

第二版完整方案：

- 学习页支持 `sample=security-tray`。
- `app/layer-demo/study/page.tsx` 读取 `readLayerDemoShowcaseData()`。
- 用 `prepareLayerDemoShowcaseData()` 得到 showcase session。
- 传 `isShowcase=true`。

建议推进：

```text
第一版：真实 session 学习页
第二版：showcase 学习页
```

这样最快解决用户真正生成后的手机端不可用问题。

### 9.3 桌面入口

桌面也可以加“学习本页”，但优先级低。

如果加，保持不干扰现有桌面 demo：

- 放在 canvas 控制区。
- 或 breadcrumb 附近。

---

## 10. 旧 mobile sheet 的处理

### 10.1 第一版保留但降级

不要第一版就删除：

```text
components/layer-demo/layer-demo-mobile-word-sheet.tsx
```

原因：

- 当前 `/layer-demo` 仍依赖它。
- 一次性删除会扩大风险。
- 新学习页上线后，可以再清理。

第一版做法：

- `/layer-demo` 手机端不再把它作为核心学习入口。
- 增加“学习本页”按钮，把主路径导向 `/layer-demo/study`。
- 保留 sheet 作为兼容或临时快捷查看。

### 10.2 第二版再收敛

当学习页稳定后：

- 移除或弱化 `LayerDemoMobileWordSheet`。
- 将纯函数抽到 `layer-demo-study-utils.ts`。
- 避免两套热点详情逻辑分叉。

---

## 11. 快速推进路径

### 阶段 1：文档和 checklist

目标：

- 固定方案。
- 明确文件列表。
- 明确验收标准。

产物：

```text
docs/flipbook-layer-demo/LAYER_DEMO_MOBILE_STUDY_PAGE_PLAN.md
docs/flipbook-layer-demo/LAYER_DEMO_MOBILE_STUDY_PAGE_CHECKLIST.md
```

### 阶段 2：新学习页只读版本

实现：

```text
app/layer-demo/study/page.tsx
components/layer-demo/layer-demo-study-page.tsx
components/layer-demo/layer-demo-study-image.tsx
components/layer-demo/layer-demo-study-word-list.tsx
components/layer-demo/layer-demo-study-utils.ts
```

功能：

- 能打开真实 session 的 node。
- 图片显示。
- 标签显示。
- 词表显示。
- 点击标签播放。
- 点击词表播放。
- 详情行内展开。

暂不做：

- drill。
- 转场。
- showcase。
- pinch zoom。

### 阶段 3：接入 `/layer-demo` 入口

实现：

- 在当前 workbench 的真实 session 当前 node 上增加“学习本页”按钮。
- 手机端突出显示。
- desktop 可低调显示。

功能：

- 从生成结果跳学习页。
- 从历史 session 恢复后也能跳学习页。

### 阶段 4：接入 drill 生成细节图

实现：

- 学习页调用 `/api/layer-demo/drill`。
- body 明确关闭 transition 和 loop。
- 生成成功后跳 child node。
- cached child 直接跳，不扣积分。
- 余额刷新。

### 阶段 5：公开 showcase 支持

实现：

- 学习页支持 `sample=security-tray`。
- 未登录也可访问。
- 未登录不允许生成真实 child。

### 阶段 6：视觉和触控优化

实现：

- 标签避让。
- active 状态细化。
- word list 高度和滚动体验优化。
- 安全区适配。
- 小屏文字溢出检查。

---

## 12. 文件级实施说明

### 12.1 `app/layer-demo/study/page.tsx`

新增服务端页面。

第一版伪代码：

```tsx
export default async function LayerDemoStudyRoute({ searchParams }) {
  const params = await searchParams
  const sessionId = typeof params.sessionId === "string" ? params.sessionId : ""
  const nodeId = typeof params.nodeId === "string" ? params.nodeId : ""

  if (!sessionId || !nodeId) {
    redirect("/layer-demo")
  }

  await requireLayerDemoSessionOwner(sessionId)
  const session = await readLayerDemoSession(sessionId)

  if (!session.nodes[nodeId]) {
    redirect(`/layer-demo?sessionId=${encodeURIComponent(sessionId)}`)
  }

  return <LayerDemoStudyPage session={session} initialNodeId={nodeId} />
}
```

注意：

- `requireLayerDemoSessionOwner()` 已经会处理登录和 owner。
- 如果内部抛错不好看，第一版可以先 redirect。
- 后续再做专门 error state。

### 12.2 `components/layer-demo/layer-demo-study-utils.ts`

新增纯函数。

建议从 `LayerDemoMobileWordSheet` 提取：

```ts
export function getLayerDemoHotspotDisplay(hotspot: LayerDemoHotspot) {
  const overlay = hotspot.learningOverlay
  const normalizedName = (overlay?.enName || hotspot.label).toLowerCase()
  const vocabulary = hotspot.detail?.vocabulary ?? []
  const matchedVocabulary =
    vocabulary.find((item) => item.word.toLowerCase() === normalizedName) ??
    vocabulary.find((item) => normalizedName.includes(item.word.toLowerCase())) ??
    vocabulary[0]

  return {
    enName: overlay?.enName || hotspot.label,
    zhName: overlay?.zhName || hotspot.zhLabel,
    phonetic: matchedVocabulary?.phonetic,
    pronunciationText:
      overlay?.pronunciationText || hotspot.pronunciationText || hotspot.label,
    sentence: overlay?.simpleEnglishSentence || hotspot.sentence,
    translation: overlay?.chineseTranslation || hotspot.zh,
  }
}
```

### 12.3 `components/layer-demo/layer-demo-study-image.tsx`

新增 client component。

实现要点：

- 用普通 `img` 或 `next/image` 都可以；当前项目已有 `next/image` 用法。
- 外层使用 `position: relative`。
- 图片 `object-contain`。
- 标签按照 bbox 百分比定位。
- 标签按钮和透明 bbox 命中区分开。

第一版标签位置：

```ts
left: `${(bbox.x + bbox.w / 2) * 100}%`
top: `${Math.max(0.04, bbox.y) * 100}%`
```

如果 `bbox` 是像素坐标，需要先确认当前坐标单位。若是像素：

```ts
left: `${((bbox.x + bbox.w / 2) / node.imageWidth) * 100}%`
top: `${(bbox.y / node.imageHeight) * 100}%`
```

这里实现前必须确认 `LayerDemoCanvas` 当前如何计算 bbox。

### 12.4 `components/layer-demo/layer-demo-study-word-list.tsx`

新增 client component。

实现要点：

- 不使用 fixed bottom sheet。
- 它是页面正常布局的一部分。
- 列表内部滚动。
- 每行有英文、中文、音标、播放 icon。
- 展开后显示例句、中文翻译、词汇、按钮。

不要做：

- 不要点击行后把列表切换成详情页。
- 不要全屏弹层。
- 不要隐藏图片标签。

### 12.5 `components/layer-demo/layer-demo-study-page.tsx`

新增 client orchestrator。

状态：

```ts
const [sessionState, setSessionState] = useState(session)
const [currentNodeId, setCurrentNodeId] = useState(initialNodeId)
const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null)
const [expandedHotspotId, setExpandedHotspotId] = useState<string | null>(null)
const [activeDrillHotspotId, setActiveDrillHotspotId] = useState<string | null>(null)
```

衍生：

```ts
const node = sessionState.nodes[currentNodeId]
```

音频预加载：

```ts
useEffect(() => {
  preloadOpenFlipbookAudio(collectLayerDemoHotspotAudioTexts(node.hotspots))
}, [node.id, node.hotspots])
```

### 12.6 `components/layer-demo/layer-demo-workbench.tsx`

新增入口按钮。

条件：

```ts
!showingShowcase && session && currentNode
```

点击：

```ts
router.push(getLayerDemoStudyUrl({
  sessionId: session.id,
  nodeId: currentNode.id,
}))
```

手机端文案：

```text
学习本页
```

桌面端文案可以是：

```text
打开学习页
```

---

## 13. 验收口径

### 13.1 代码层面

必须满足：

- 新增 `/layer-demo/study` route。
- 学习页不依赖 bottom sheet。
- 标签和词表是同一个页面里的常驻结构。
- 音频播放复用 `playOpenFlipbookAudio()`。
- 音频预加载复用 `preloadOpenFlipbookAudio()`。
- 详情行内展开。
- drill 调用明确关闭转场视频。
- cached child 不重复请求。
- 不新增依赖。

### 13.2 产品层面

必须满足：

- 手机端打开学习页，第一眼能看到图片。
- 手机端打开学习页，第一眼能看到词表。
- 标签不会因为点击某个词而消失。
- 词表不会因为查看详情而消失。
- 点击标签能播放发音。
- 点击词表能播放发音。
- 生成细节图的积分价格清楚。
- 视频不会被自动生成。

---

## 14. 风险和取舍

### 14.1 bbox 坐标单位风险

`LayerDemoHotspot.bbox` 可能是归一化坐标，也可能是像素坐标。实现前必须对照 `LayerDemoCanvas` 的现有计算逻辑。

处理策略：

- 写一个工具函数统一转换：

```ts
getLayerDemoHotspotBoxPercent(hotspot, node)
```

- 如果 bbox 数值都小于等于 1，按归一化。
- 否则按 `imageWidth/imageHeight` 转百分比。

### 14.2 标签密集风险

第一版用 bbox 中心点会有重叠。

处理策略：

- 第一版先保证可见和可点。
- 后续再迁移 label placement 或加避让。

### 14.3 session owner 风险

学习页是新 route，不能直接 `readLayerDemoSession(sessionId)` 后渲染。

处理策略：

- 真实 session 必须走 owner 校验。
- showcase 走单独 sample 逻辑。

### 14.4 重复 UI 逻辑风险

`LayerDemoMobileWordSheet` 和新学习页都可能有 hotspot display 逻辑。

处理策略：

- 第一版可以少量重复，优先上线。
- 第二版把纯函数抽成 shared utils。
- 不要复用 bottom sheet UI。

### 14.5 范围扩大风险

如果第一版同时做 showcase、转场视频、pinch zoom、标签避让，会拖慢主问题修复。

处理策略：

第一版只做：

```text
真实 session
图片
标签
词表
播放
行内详情
生成细节图
```

其他都放第二轮。

---

## 15. 推荐最终推进顺序

按以下顺序推进最快：

1. 写 checklist。
2. 新增 utils。
3. 新增 study image。
4. 新增 study word list。
5. 新增 study page client。
6. 新增 route。
7. workbench 增加入口。
8. 接 drill 生成细节图。
9. 跑 lint。
10. 手动验收手机端布局。

这里最关键的是不要先优化旧 sheet。旧 sheet 是现在体验失败的载体，不应该继续成为主路径。

