# `/layer-demo` 默认展示 Showcase Demo 改造 Checklist

本文档基于 `LAYER_DEMO_SHOWCASE_FIRST_PAGE_PLAN.md`，用于执行 `/layer-demo` 页面改造。

本文只写两类内容：

- 代码层面：需要新增、修改、删除、保留的工程项。
- 验收层面：实现完成后页面应该呈现什么，交互应该满足什么。

本文不写最终测试命令或浏览器测试步骤。

---

## 0. 总完成标准

- [x] `/layer-demo` 默认不再展示假的几何占位预览。
- [x] `/layer-demo` 未生成前直接展示 `security-tray` showcase 真实交互 demo。
- [x] 用户可以在 `/layer-demo` 页面内直接点击 showcase demo 的物品。
- [x] 用户可以在 `/layer-demo` 页面内体验 showcase demo 的单词详情、发音、进入下一层和转场。
- [x] 用户点击生成后，动态生成流程仍使用现有 `/api/layer-demo/session/create`、job polling、drill、transition 机制。
- [x] 用户 root 图生成成功后，主画布从 showcase demo 替换成用户生成的 session。
- [x] 用户点击清空后，页面回到 showcase demo 默认态。
- [x] `/layer-demo` 主页面不再展示右侧“学习路径 / 最近生成”栏。
- [x] 生成按钮放在 input 卡片底部右侧，不使用绝对定位。
- [x] 历史记录不再放在 `/layer-demo` 页面侧栏，后续进入账号历史页。
- [x] 不新增第三方依赖。
- [x] 不复制 `LayerDemoCanvas`。
- [x] 不用 iframe 嵌入 `/layer-demo-showcase`。

---

## 1. Phase 1 文件范围

### 1.1 必改文件

- [x] 修改 `app/layer-demo/page.tsx`。
- [x] 修改 `app/layer-demo-showcase/page.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-workbench.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-showcase-workbench.tsx`。
- [x] 新增 `src/server/services/layer-demo-showcase-data.ts`。
- [x] 新增 `components/layer-demo/layer-demo-showcase-session.ts`。

### 1.2 尽量不改文件

- [x] 尽量不改 `components/layer-demo/layer-demo-canvas.tsx`。
- [x] 尽量不改 `components/layer-demo/layer-demo-mobile-word-sheet.tsx`。
- [x] 尽量不改 `components/layer-demo/layer-demo-breadcrumb.tsx`。

### 1.3 不应改动文件

- [x] 不改 `public/layer-demo-showcase/security-tray/**` 静态素材。
- [x] Phase 1 未因 showcase 默认态改 `app/api/layer-demo/session/create/route.ts`；Phase 2 为账号历史写入已接入该 API。
- [x] Phase 1 未因 showcase 默认态改 `app/api/layer-demo/drill/route.ts`；Phase 2 为账号历史同步已接入该 API。
- [x] 不改 `app/api/layer-demo/task/status/route.ts`。
- [x] Phase 1 未因 showcase 默认态改 `src/server/services/layer-demo-async-workflow.ts`；Phase 2 为账号历史同步已接入 workflow。
- [x] 不改 `src/server/services/layer-demo-session-service.ts`。
- [x] 不改 `src/server/services/layer-demo-job-store.ts`。

---

## 2. 抽取 Showcase 数据读取

### 2.1 新增 server helper

- [x] 新增 `src/server/services/layer-demo-showcase-data.ts`。
- [x] 从 `app/layer-demo-showcase/page.tsx` 抽出 `readJsonIfExists`。
- [x] 从 `app/layer-demo-showcase/page.tsx` 抽出 `readShowcaseData`。
- [x] 导出 `readLayerDemoShowcaseData()`。
- [x] 导出 `LayerDemoShowcaseData` 类型。
- [x] helper 内部读取 `public/layer-demo-showcase/security-tray/showcase-session.json`。
- [x] helper 内部继续可选读取 `detail-frames/detail-frame-summary.json`。
- [x] helper 内部继续可选读取 `detail-frames/detail-node-summary.json`。
- [x] helper 内部继续可选读取 `transitions/kling-detail-transition-summary.json`。
- [x] helper 返回结构保持和原 `/layer-demo-showcase` 页面一致。

### 2.2 改造 `/layer-demo-showcase/page.tsx`

- [x] 删除页面内本地 `readJsonIfExists`。
- [x] 删除页面内本地 `readShowcaseData`。
- [x] import `readLayerDemoShowcaseData`。
- [x] `LayerDemoShowcasePage` 调用 `readLayerDemoShowcaseData()`。
- [x] `LayerDemoShowcaseWorkbench data={data}` 保持原使用方式。
- [x] `/layer-demo-showcase` 的页面标题、metadata、header 不改变。

### 2.3 改造 `/layer-demo/page.tsx`

- [x] import `readLayerDemoShowcaseData`。
- [x] `LayerDemoPage` 改为 async server component。
- [x] 在 `LayerDemoPage` 内读取 `const showcaseData = await readLayerDemoShowcaseData()`。
- [x] 把 `<LayerDemoWorkbench />` 改为 `<LayerDemoWorkbench showcaseData={showcaseData} />`。
- [x] 保留 `SiteHeader` 和 `MobileHeader`。
- [x] 保留 `/layer-demo` metadata。

---

## 3. 抽取 Showcase Session 准备逻辑

### 3.1 新增 client/shared helper

- [x] 新增 `components/layer-demo/layer-demo-showcase-session.ts`。
- [x] 从 `components/layer-demo/layer-demo-showcase-workbench.tsx` 抽出 showcase 数据 prepare 逻辑。
- [x] 从 `components/layer-demo/layer-demo-showcase-workbench.tsx` 抽出 reset session 逻辑。
- [x] 导出 `prepareLayerDemoShowcaseData(data)`。
- [x] 导出 `resetLayerDemoShowcaseSession(preparedData)`。
- [x] 导出必要的 prepared data 类型。
- [x] helper 不访问浏览器 API。
- [x] helper 不访问 server-only API。
- [x] helper 可同时被 `/layer-demo-showcase` 和 `/layer-demo` client component 使用。

### 3.2 改造 `LayerDemoShowcaseWorkbench`

- [x] 删除组件内部重复的 prepare/reset 实现。
- [x] import `prepareLayerDemoShowcaseData`。
- [x] import `resetLayerDemoShowcaseSession`。
- [x] 保持 `LayerDemoShowcaseWorkbench({ data })` 外部 props 不变。
- [x] 保持静态 showcase 点击 hotspot 的行为不变。
- [x] 保持 showcase transition finish/cancel 行为不变。
- [x] 保持 showcase breadcrumb 行为不变。
- [x] 保持 `LayerDemoCanvas` props 不变。

---

## 4. `/layer-demo` 接入 Showcase 默认态

### 4.1 Workbench props

- [x] 修改 `LayerDemoWorkbench` props，接收 `showcaseData`。
- [x] `showcaseData` 类型使用 `LayerDemoShowcaseData`。
- [x] 初始化 prepared showcase data。
- [x] 初始化 `showcaseSession` state。
- [x] 初始化 showcase 选中 hotspot state。
- [x] 初始化 showcase hover hotspot state。
- [x] 初始化 showcase active transition id state。
- [x] 初始化 showcase active transition hotspot id state。

### 4.2 统一 visible session/node

- [x] 保留现有动态 `session` state。
- [x] 保留现有动态 `currentNode` 计算。
- [x] 新增 `showcaseCurrentNode` 计算。
- [x] 新增 `showingShowcase` 计算。
- [x] 新增 `visibleSession` 计算。
- [x] 新增 `visibleNode` 计算。
- [x] 未生成且没有可用动态 node 时，`visibleNode` 指向 showcase current node。
- [x] root 生成完成后，`visibleNode` 指向动态 current node。
- [x] `LayerDemoCanvas page` 改为 `visibleNode`。

### 4.3 统一 selected/hover state

- [x] Showcase 模式下，Canvas 使用 showcase selected hotspot。
- [x] Dynamic 模式下，Canvas 使用动态 selected hotspot。
- [x] Showcase 模式下，Canvas 使用 showcase hovered hotspot。
- [x] Dynamic 模式下，Canvas 使用动态 hovered hotspot。
- [x] 切换到动态生成结果时，清空 showcase hover 不影响动态 hover。
- [x] 清空回 showcase 时，清空动态 selected/hover。

### 4.4 统一 active transition

- [x] Showcase 模式下，Canvas 使用 showcase active transition。
- [x] Dynamic 模式下，Canvas 使用动态 active transition。
- [x] Showcase 模式下，Canvas 使用 showcase active track set。
- [x] Dynamic 模式下，Canvas 使用动态 active track set。
- [x] Showcase 模式下，Canvas 使用 showcase active transition hotspot。
- [x] Dynamic 模式下，Canvas 使用动态 active transition hotspot。

---

## 5. Showcase 交互接入 `/layer-demo`

### 5.1 Showcase select/hover

- [x] 新增 `handleShowcaseSelectHotspot(hotspot)`。
- [x] `handleShowcaseSelectHotspot` 只修改 showcase selected state。
- [x] `handleShowcaseSelectHotspot` 不调用动态 API。
- [x] Showcase hover 使用 `setShowcaseHoveredHotspotId`。

### 5.2 Showcase drill

- [x] 新增 `handleShowcaseDrillHotspot(hotspot)`。
- [x] 从 `hotspot.drill?.childNodeId` 读取 child node。
- [x] 从 `hotspot.drill?.transitionId` 或 prepared showcase transition id 读取 transition。
- [x] 如果 transition ready 且有 videoUrl，设置 showcase active transition。
- [x] 如果没有可播放 transition 但 child node 存在，直接切换 showcase current node。
- [x] 如果 child node 不存在，只选中 hotspot，不报错。
- [x] Showcase drill 不调用 `/api/layer-demo/drill`。

### 5.3 Showcase transition finish/cancel

- [x] 新增 `finishShowcaseTransition()`。
- [x] `finishShowcaseTransition` 根据 active transition 的 `toNodeId` 切换 showcase current node。
- [x] `finishShowcaseTransition` 清空 showcase selected/hover/active transition。
- [x] 新增 `cancelShowcaseTransition()`。
- [x] `cancelShowcaseTransition` 清空 showcase active transition。
- [x] `cancelShowcaseTransition` 不影响动态 session。

### 5.4 Unified handlers

- [x] 新增 `handleVisibleSelectHotspot`。
- [x] 新增 `handleVisibleHoverHotspot`。
- [x] 新增 `handleVisibleDrillHotspot`。
- [x] 新增 `finishVisibleTransition`。
- [x] 新增 `cancelVisibleTransition`。
- [x] `showingShowcase === true` 时 unified handlers 走 showcase 逻辑。
- [x] `showingShowcase === false` 时 unified handlers 走现有动态逻辑。

### 5.5 移动端 word sheet

- [x] Showcase 模式下，移动端 sheet 使用 showcase visible node。
- [x] Dynamic 模式下，移动端 sheet 使用动态 visible node。
- [x] Showcase 模式下，点击物品可打开 mobile word sheet。
- [x] Showcase 模式下，mobile sheet 进入细节页走 showcase drill。
- [x] Dynamic 模式下，mobile sheet 进入细节页走动态 drill。

---

## 6. 生成流程接入规则

### 6.1 点击生成

- [x] 点击生成后保留现有 `generate()` 主流程。
- [x] 点击生成后不清空 showcase session。
- [x] 点击生成后不把画布切换为空态。
- [x] 生成中状态文案显示“正在生成你的互动图解书”或等价文案。
- [x] 生成中时，默认仍可看到 showcase demo。

### 6.2 Root ready

- [x] root ready 后设置动态 `session`。
- [x] root ready 后 `showingShowcase` 自动变为 false。
- [x] root ready 后 section title 改为“你的互动图解书”。
- [x] root ready 后 Canvas 展示用户生成图。
- [x] root ready 后动态 node 不默认选中第一个 hotspot。

### 6.3 生成失败

- [x] 生成失败时保留 showcase demo。
- [x] 生成失败时显示错误提示。
- [x] 生成失败时不破坏 showcase selected/hover/transition 状态。
- [x] 生成失败后用户可以继续输入并再次生成。

### 6.4 清空

- [x] 清空按钮调用现有 reset 或改造后的 reset。
- [x] reset 清空动态 session。
- [x] reset 清空动态 selected/hover/transition。
- [x] reset 重置 showcase session 到 root。
- [x] reset 清空 showcase selected/hover/transition。
- [x] reset 后 section title 回到“可互动示例”。
- [x] reset 后 Canvas 展示 showcase root。

---

## 7. 输入卡布局 Checklist

### 7.1 删除错误布局

- [x] 删除输入卡右上侧竖排按钮布局。
- [x] 删除任何用于定位生成按钮的 `absolute`。
- [x] 删除输入卡内部无意义的大空白按钮区域。

### 7.2 桌面输入卡

- [x] Textarea 位于输入卡上半部分。
- [x] Footer row 位于输入卡底部。
- [x] Footer 左侧展示建议主题 chips。
- [x] Footer 左侧或中部展示状态提示。
- [x] Footer 右侧展示字数。
- [x] Footer 右侧展示生成按钮。
- [x] Footer 右侧展示清空按钮。
- [x] 生成按钮视觉优先级高于清空按钮。
- [x] 生成按钮带 `ArrowRight` 图标。
- [x] 清空按钮可使用圆形 icon button。
- [x] 桌面端输入卡右上角没有任何浮动装饰或按钮。

### 7.3 移动端输入卡

- [x] 移动端 Textarea 保持可读高度。
- [x] 移动端建议主题 chips 横向滚动。
- [x] 移动端生成按钮尽量 full width。
- [x] 移动端清空按钮放在生成按钮右侧或下方，不挤压文字。
- [x] 移动端字数不覆盖按钮。
- [x] 移动端输入卡没有横向溢出。

### 7.4 状态文案

- [x] 未生成时提示用户可以先玩下面 demo。
- [x] 生成中时提示当前 job 状态。
- [x] 生成完成后提示可点击图中物品学习。
- [x] 恢复/清空状态文案不再提本地最近历史。

---

## 8. 页面主布局 Checklist

### 8.1 删除右侧栏

- [x] 删除右侧“学习路径”卡片。
- [x] 删除右侧“最近生成”卡片。
- [x] 删除右侧“图片历史”链接。
- [x] 删除 localStorage recent sessions 读取逻辑。
- [x] 删除 localStorage recent sessions 写入逻辑。
- [x] 删除恢复本地 recent session 的 handler。
- [x] 删除和本地 recent session 相关的 state。

### 8.2 主体改为单列

- [x] 画布区域不再使用 `lg:grid-cols-[minmax(0,1fr)_18.5rem]` 这类右侧栏布局。
- [x] 主体容器最大宽度和输入卡一致。
- [x] Section header 和 Canvas 左边界对齐。
- [x] Canvas 宽度不被右侧卡片挤压。
- [x] 页面视觉中心落在 Canvas 上。

### 8.3 Section header

- [x] 未生成时标题为“可互动示例”。
- [x] 生成中时标题为“正在生成你的互动图解书”或等价文案。
- [x] 生成完成后标题为“你的互动图解书”。
- [x] 描述文案说明“点击图中物品，听发音、看例句，并进入下一层细节页”。
- [x] Section header 不出现技术说明词汇。

---

## 9. 历史记录迁移 Checklist（Phase 2）

### 9.1 页面入口

- [x] `/layer-demo` 页面不展示最近历史。
- [x] 头像下拉菜单继续保留“生成历史”入口。
- [x] `/dashboard/history` 增加互动图解书入口或 tab。
- [x] 历史 tab 命名清晰，例如“互动图解书”。

### 9.2 数据表

- [x] 在 `src/server/db/schema.ts` 增加 `layerDemoSessions` 表定义。
- [x] 表包含 `id`。
- [x] 表包含 `sessionId` 或 `sessionNo`。
- [x] 表包含 `userId`。
- [x] 表包含 `prompt`。
- [x] 表包含 `title`。
- [x] 表包含 `previewImageUrl`。
- [x] 表包含 `status`。
- [x] 表包含 `rootNodeId`。
- [x] 表包含 `nodeCount`。
- [x] 表包含 `hotspotCount`。
- [x] 表包含 `maxDepth`。
- [x] 表包含 `createdAt`。
- [x] 表包含 `updatedAt`。
- [x] 表有 `userId + updatedAt` 索引。
- [x] 表有 `sessionId` 唯一索引。

### 9.3 服务层

- [x] 新增 `src/server/services/layer-demo-history-service.ts`。
- [x] 实现创建历史记录方法。
- [x] 实现更新 root ready 信息方法。
- [x] 实现更新失败状态方法。
- [x] 实现按用户分页列表方法。
- [x] 实现按用户读取单条 session 方法。
- [x] 服务层校验 session 归属用户。

### 9.4 API

- [x] 新增 `GET /api/layer-demo/sessions`。
- [x] 新增 `GET /api/layer-demo/sessions/[sessionId]`。
- [x] 列表接口返回 pagination。
- [x] 详情接口返回 session metadata 和完整 `LayerDemoFlipbookSession`。
- [x] 未登录访问账号历史返回 401。
- [x] 不能读取其他用户的 session。

### 9.5 写入时机

- [x] 用户登录时创建 `/api/layer-demo/session/create` 后写入历史 metadata。
- [x] 未登录用户生成不写入账号历史。
- [x] root job 完成后更新 `previewImageUrl`。
- [x] root job 完成后更新 `hotspotCount`。
- [x] root job 完成后更新 `nodeCount`。
- [x] root job 失败后更新 `status=failed`。
- [x] drill child 成功后可更新 `nodeCount` 和 `updatedAt`。

### 9.6 历史页展示

- [x] `/dashboard/history` 增加 `HistoryView` 类型值。
- [x] 新增互动图解书 tab trigger。
- [x] 新增互动图解书列表 state。
- [x] 新增互动图解书 pagination state。
- [x] 列表项展示 preview image。
- [x] 列表项展示 prompt/title。
- [x] 列表项展示更新时间。
- [x] 列表项展示 hotspot/node 数。
- [x] 列表项提供“打开”操作。
- [x] 打开操作进入 `/layer-demo?sessionId=...` 或独立详情页。

---

## 10. URL 恢复 Session Checklist（可随 Phase 2 做）

- [x] 支持 `/layer-demo?sessionId=xxx`。
- [x] 页面读取 search params。
- [x] 如果有 sessionId，调用账号 session 详情 API。
- [x] 读取成功后设置动态 `session`。
- [x] 读取成功后直接显示“你的互动图解书”。
- [x] 读取失败时显示错误，并回退 showcase demo。
- [x] 未登录访问账号 session 时引导登录。
- [x] 不允许通过 URL 读取其他用户 session。

---

## 11. 删除/清理 Checklist

- [x] 删除 `RECENT_SESSIONS_STORAGE_KEY`。
- [x] 删除 `RECENT_SESSIONS_LIMIT`。
- [x] 删除 `RecentLayerDemoSession` 类型。
- [x] 删除 `formatRecentSessionTime`。
- [x] 删除 `readRecentLayerDemoSessions`。
- [x] 删除 `summarizeSession`。
- [x] 删除 `upsertRecentLayerDemoSession`。
- [x] 删除 `recentSessions` state。
- [x] 删除 `historyLoadingSessionId` state。
- [x] 删除 `rememberSession`。
- [x] 删除 `restoreRecentSession`。
- [x] 删除写 localStorage 的 effect。
- [x] 删除右侧栏相关 JSX。
- [x] 删除不再使用的 `History`、`Clock3`、`BookOpenText`、`Layers3` 等 icon import。
- [x] 删除不再使用的 `Link` import。

---

## 12. 验收 Checklist：默认 Showcase

- [x] 打开 `/layer-demo` 后，不点击生成也能看到真实图片 demo。
- [x] 默认 demo 展示的是 `security-tray` root 场景。
- [x] 默认 demo 中可见英文单词标签。
- [x] 点击 demo 里的物品能打开单词详情。
- [x] 单词详情包含英文、中文、例句或相关学习内容。
- [x] 单词详情里的发音按钮可见。
- [x] 点击进入细节页后，可以进入 showcase child 页面或播放转场。
- [x] 从 child 页面可以回到 root 或重置示例。
- [x] 默认 demo 不显示假的几何占位图。

---

## 13. 验收 Checklist：生成后替换

- [x] 点击生成前，Canvas 展示 showcase demo。
- [x] 点击生成后，输入卡显示生成中状态。
- [x] 生成中时，showcase demo 不被清空成空白。
- [x] root 图生成完成后，Canvas 自动展示用户生成图。
- [x] 用户生成图的交互仍是 clean 模式。
- [x] 用户生成图支持点击物品打开详情。
- [x] 用户生成图支持进入细节页。
- [x] 用户生成失败后，页面仍保留 showcase demo。
- [x] 清空后，Canvas 回到 showcase demo。

---

## 14. 验收 Checklist：布局

### 桌面端

- [x] 输入卡右上角没有重叠内容。
- [x] 输入卡内没有悬浮 IP 气泡压住内容。
- [x] 生成按钮在输入卡底部右侧。
- [x] 清空按钮与生成按钮同组。
- [x] 字数显示不压住输入内容。
- [x] 建议主题 chips 不压住按钮。
- [x] 下方主体不是左右歪斜布局。
- [x] Canvas 和输入卡大体同宽或视觉对齐。
- [x] 页面没有横向滚动。

### 移动端

- [x] Hero 高度不过度挤占首屏。
- [x] 输入卡按钮不换成奇怪的窄列。
- [x] 生成按钮文字完整可读。
- [x] 清空按钮不会挤压生成按钮文字。
- [x] 建议主题 chips 横向滚动不产生页面横向溢出。
- [x] 默认 demo 在移动端可见。
- [x] 点击 demo 物品后使用移动端 sheet。
- [x] 页面没有横向滚动。

---

## 15. 验收 Checklist：历史归属

- [x] `/layer-demo` 页面上不再出现“最近生成”侧栏。
- [x] `/layer-demo` 页面上不再出现“当前浏览器保存”文案。
- [x] `/layer-demo` 页面上不再出现 localStorage 历史恢复入口。
- [x] 账号历史方案在代码中有独立服务/API/页面入口，不混在主页面临时状态里。
- [x] 历史入口属于用户账号区域。
- [x] 历史记录不依赖当前浏览器 localStorage。

---

## 16. 可推迟项

以下内容可以不在 Phase 1 完成：

- [x] 账号级互动图解书历史入库。
- [x] `/dashboard/history` 互动图解书 tab。
- [x] `/layer-demo?sessionId=xxx` 恢复历史 session。
- [x] 生成中 Canvas overlay。
- [x] 多个 showcase 示例轮播。
- [x] showcase demo 的教学引导浮层。

Phase 1 的底线是：

```text
/layer-demo 默认展示真实 showcase demo。
用户生成后替换成自己的结果。
右侧栏删除。
按钮回到底部右侧。
```

