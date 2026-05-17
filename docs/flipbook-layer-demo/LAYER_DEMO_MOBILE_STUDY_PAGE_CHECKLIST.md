# Layer Demo 手机端学习页实施 Checklist

本文档基于 `docs/flipbook-layer-demo/LAYER_DEMO_MOBILE_STUDY_PAGE_PLAN.md`，只拆代码层面的推进事项和验收层面的确认事项。

不包含最终自动化测试执行清单；这里的「验收」指代码完成后需要人工或联调确认的行为口径。

---

## 1. 范围确认

### 1.1 本次目标

- [x] 新增独立学习页 `/layer-demo/study`。
- [x] 真实用户 session 可以通过 `sessionId + nodeId` 打开学习页。
- [x] 手机端学习页默认同时显示图片、标签和单词列表。
- [x] 标签不再依赖当前 mobile bottom sheet。
- [x] 单词列表不再因为查看详情而消失。
- [x] 单词详情改为在列表行内展开。
- [x] 点击图片标签可以播放发音。
- [x] 点击单词列表行可以播放发音。
- [x] 当前 active 单词在图片标签和列表行上同步高亮。
- [x] 学习页支持生成细节图，按钮明确显示 `8积分`。
- [x] 生成细节图时不自动生成转场视频。
- [x] 已有 child 时直接进入 child 学习页，不重复扣积分。
- [x] `/layer-demo` 当前真实 session 节点增加“学习本页”入口。

### 1.2 本轮暂不纳入

- [x] 不删除 `LayerDemoMobileWordSheet`。
- [x] 不重构完整 `LayerDemoCanvas`。
- [x] 不第一轮迁移完整标签避让算法。
- [x] 不第一轮做 pinch zoom。
- [x] 不第一轮默认生成 `50积分` 转场视频。
- [x] 不第一轮展示 loop 视频收费入口。
- [x] 不新增第三方依赖。
- [x] 不改 layer-demo 既有计费服务口径。
- [x] 不做最终自动化测试执行清单。

---

## 2. 推荐推进顺序

### 阶段 1：学习页工具函数

- [x] 新增 `components/layer-demo/layer-demo-study-utils.ts`。
- [x] 从 `LayerDemoMobileWordSheet` 的 `hotspotDisplay()` 思路提取 `getLayerDemoHotspotDisplay()`。
- [x] `getLayerDemoHotspotDisplay()` 优先读取 `hotspot.learningOverlay.enName`。
- [x] `getLayerDemoHotspotDisplay()` 没有 overlay 时回退 `hotspot.label`。
- [x] `getLayerDemoHotspotDisplay()` 优先读取 `hotspot.learningOverlay.zhName`。
- [x] `getLayerDemoHotspotDisplay()` 没有 overlay 中文名时回退 `hotspot.zhLabel`。
- [x] `getLayerDemoHotspotDisplay()` 能返回 `phonetic`。
- [x] `getLayerDemoHotspotDisplay()` 能返回 `pronunciationText`。
- [x] `getLayerDemoHotspotDisplay()` 能返回 `sentence`。
- [x] `getLayerDemoHotspotDisplay()` 能返回 `translation`。
- [x] 新增 `collectLayerDemoHotspotAudioTexts()`。
- [x] `collectLayerDemoHotspotAudioTexts()` 收集单词发音文本。
- [x] `collectLayerDemoHotspotAudioTexts()` 收集例句文本。
- [x] `collectLayerDemoHotspotAudioTexts()` 收集 `detail.vocabulary` 里的单词和例句。
- [x] `collectLayerDemoHotspotAudioTexts()` 收集 `learningOverlay.usefulVocabulary` 里的单词和例句。
- [x] 新增 `isLayerDemoHotspotDrillBusy()`。
- [x] `isLayerDemoHotspotDrillBusy()` 覆盖 `queued`。
- [x] `isLayerDemoHotspotDrillBusy()` 覆盖 `generating`。
- [x] `isLayerDemoHotspotDrillBusy()` 覆盖 `generating_child`。
- [x] `isLayerDemoHotspotDrillBusy()` 覆盖 `generating_transition`。
- [x] `isLayerDemoHotspotDrillBusy()` 覆盖 `tracking_transition`。
- [x] 新增 `getLayerDemoHotspotDrillButtonLabel()`。
- [x] button label 对 `queued` 显示排队中。
- [x] button label 对 `generating/generating_child` 显示生成中。
- [x] button label 对 `failed` 显示重新生成细节图。
- [x] button label 对已有 child 显示进入细节页。
- [x] button label 默认显示生成细节图。
- [x] 新增 `getLayerDemoStudyUrl()`。
- [x] `getLayerDemoStudyUrl()` 输出 `/layer-demo/study?sessionId=...&nodeId=...`。
- [x] `getLayerDemoStudyUrl()` 对 query 参数做 `encodeURIComponent`。
- [x] 新增 `getLayerDemoHotspotBoxPercent()`。
- [x] `getLayerDemoHotspotBoxPercent()` 支持 bbox 归一化坐标。
- [x] `getLayerDemoHotspotBoxPercent()` 支持 bbox 像素坐标。
- [x] `getLayerDemoHotspotBoxPercent()` 使用 `node.imageWidth/imageHeight` 转百分比。
- [x] `getLayerDemoHotspotBoxPercent()` 对异常宽高做安全兜底。

### 阶段 2：图片标签组件

- [x] 新增 `components/layer-demo/layer-demo-study-image.tsx`。
- [x] 组件声明为 client component。
- [x] props 接收 `node`。
- [x] props 接收 `activeHotspotId`。
- [x] props 接收 `activeDrillHotspotId`。
- [x] props 接收 `onHotspotClick`。
- [x] 图片使用当前 `node.imageUrl`。
- [x] 图片保留 `object-contain`，避免裁切学习对象。
- [x] 图片容器使用稳定 aspect ratio。
- [x] 图片容器在手机端占据主视觉区域。
- [x] 每个 hotspot 渲染一个可点击标签。
- [x] 标签位置来自 `getLayerDemoHotspotBoxPercent()`。
- [x] 标签文字优先显示英文名。
- [x] 标签文字过长时 truncate。
- [x] 标签默认常驻显示。
- [x] active 标签有明显高亮。
- [x] busy 标签有忙碌状态提示。
- [x] 标签点击调用 `onHotspotClick(hotspot)`。
- [x] 标签点击不触发页面其它点击行为。
- [x] 为 bbox 区域提供足够大的触控命中区域。
- [x] 无 hotspots 时显示轻量空状态。
- [x] 图片加载失败时有基本 fallback 文案。

### 阶段 3：常驻单词列表组件

- [x] 新增 `components/layer-demo/layer-demo-study-word-list.tsx`。
- [x] 组件声明为 client component。
- [x] props 接收 `node`。
- [x] props 接收 `activeHotspotId`。
- [x] props 接收 `expandedHotspotId`。
- [x] props 接收 `activeDrillHotspotId`。
- [x] props 接收 `drillCostText`。
- [x] props 接收 `globalInteractionLocked`。
- [x] props 接收 `onWordClick`。
- [x] props 接收 `onToggleExpand`。
- [x] props 接收 `onDrillHotspot`。
- [x] 词表作为页面常驻区域渲染。
- [x] 词表内部可滚动。
- [x] 词表不使用 `fixed` bottom sheet。
- [x] 每个 hotspot 渲染一行。
- [x] 每行显示英文名。
- [x] 每行显示中文名。
- [x] 每行可显示音标。
- [x] 每行显示播放图标。
- [x] 点击行调用 `onWordClick(hotspot)`。
- [x] active 行有明显高亮。
- [x] 每行有展开/收起控制。
- [x] 展开内容在当前行内部显示。
- [x] 展开内容显示例句。
- [x] 展开内容显示例句中文翻译。
- [x] 展开内容支持点击例句播放。
- [x] 展开内容显示 `hotspot.detail.summary` 或等效说明。
- [x] 展开内容显示 `hotspot.detail.vocabulary`。
- [x] vocabulary 每项显示 word。
- [x] vocabulary 每项显示中文释义。
- [x] vocabulary 每项支持点击播放 word。
- [x] 展开内容显示生成细节图按钮。
- [x] 生成细节图按钮默认显示 `生成细节图 · 8积分`。
- [x] 已有 child 时按钮显示进入细节页。
- [x] 生成中时按钮 disabled。
- [x] `globalInteractionLocked` 时按钮 disabled。
- [x] 无 hotspots 时显示空状态。
- [x] 列表行文本不会溢出按钮或容器。

### 阶段 4：学习页 client orchestrator

- [x] 新增 `components/layer-demo/layer-demo-study-page.tsx`。
- [x] 组件声明为 client component。
- [x] props 接收 `session`。
- [x] props 接收 `initialNodeId`。
- [x] props 可选接收 `isShowcase`。
- [x] 内部维护 `sessionState`。
- [x] 内部维护 `currentNodeId`。
- [x] 内部维护 `activeHotspotId`。
- [x] 内部维护 `expandedHotspotId`。
- [x] 内部维护 `activeDrillHotspotId`。
- [x] 内部维护错误消息。
- [x] 根据 `currentNodeId` 计算当前 node。
- [x] node 不存在时显示可返回状态。
- [x] 页面顶部显示返回按钮。
- [x] 返回按钮回到 `/layer-demo?sessionId=...`。
- [x] 页面顶部显示当前 node title。
- [x] 页面顶部显示单词数量。
- [x] 手机端布局为顶部栏、图片区、词表区。
- [x] 桌面/宽屏布局能自然变成左右结构或稳定上下结构。
- [x] 加载时预加载当前 node 的音频文本。
- [x] 点击图片标签时设置 active hotspot。
- [x] 点击图片标签时展开对应词表行。
- [x] 点击图片标签时播放 pronunciation。
- [x] 点击图片标签时尝试滚动对应词表行到可见区域。
- [x] 点击词表行时设置 active hotspot。
- [x] 点击词表行时播放 pronunciation。
- [x] 点击展开控制时切换 expanded hotspot。
- [x] 音频播放使用 `playOpenFlipbookAudio()`。
- [x] 音频预加载使用 `preloadOpenFlipbookAudio()`。
- [x] 不重新实现新的音频缓存系统。

### 阶段 5：学习页 route

- [x] 新增 `app/layer-demo/study/page.tsx`。
- [x] route 读取 `searchParams.sessionId`。
- [x] route 读取 `searchParams.nodeId`。
- [x] 缺少 `sessionId` 时跳回 `/layer-demo`。
- [x] 缺少 `nodeId` 时跳回 `/layer-demo`。
- [x] 真实 session 调用 `requireLayerDemoSessionOwner(sessionId)`。
- [x] 真实 session 调用 `readLayerDemoSession(sessionId)`。
- [x] node 不存在时跳回 `/layer-demo?sessionId=...`。
- [x] route 渲染 `LayerDemoStudyPage`。
- [x] route 不直接暴露任意 session 文件读取。
- [x] route metadata 使用学习页语义标题。
- [x] route 不引入新的 layout 依赖。

### 阶段 6：`/layer-demo` 入口接入

- [x] 修改 `components/layer-demo/layer-demo-workbench.tsx`。
- [x] 引入 `getLayerDemoStudyUrl()`。
- [x] 在真实 session 有 current node 时显示学习入口。
- [x] 手机端学习入口文案为 `学习本页`。
- [x] 桌面端学习入口文案为 `打开学习页` 或同类文案。
- [x] 点击入口使用 router 跳转 study URL。
- [x] 未生成真实 session 时不显示真实学习页入口。
- [x] showcase 第一版不强行跳真实 study URL。
- [x] 入口不遮挡现有生成按钮。
- [x] 入口不遮挡现有 canvas 标签。
- [x] 入口在移动端容易看到。

### 阶段 7：细节图 drill 接入

- [x] 在 `LayerDemoStudyPage` 实现 `handleDrillHotspot()`。
- [x] 如果 `isShowcase` 且未登录，阻止真实生成。
- [x] 如果 hotspot 已有 `drill.childNodeId` 且 session 有该 node，直接跳 child study URL。
- [x] 如果 hotspot 正在生成，直接返回，不重复请求。
- [x] 调用 `/api/layer-demo/drill` 时传 `sessionId`。
- [x] 调用 `/api/layer-demo/drill` 时传 `nodeId`。
- [x] 调用 `/api/layer-demo/drill` 时传 `hotspotId`。
- [x] 调用 `/api/layer-demo/drill` 时传 `generateTransition: false`。
- [x] 调用 `/api/layer-demo/drill` 时传 `trackTransition: false`。
- [x] 调用 `/api/layer-demo/drill` 时传 `generateLoopVideo: false`。
- [x] 请求开始后设置 `activeDrillHotspotId`。
- [x] 请求成功后刷新账户余额。
- [x] 请求成功后更新本地 session 状态。
- [x] 请求成功但 child 未 ready 时开始轮询 task status。
- [x] 轮询返回 session 后更新 `sessionState`。
- [x] 发现 child ready 后跳转 child study URL。
- [x] 请求 401 时跳 `/login?next=/layer-demo` 或显示登录引导。
- [x] 余额不足时显示服务端 message。
- [x] 请求失败时恢复按钮状态。
- [x] 不在 study 页触发 transition video 扣费。

### 阶段 8：轮询和状态同步

- [x] 学习页复用现有 `/api/layer-demo/task/status`。
- [x] 轮询只在有 active drill job 时启动。
- [x] 轮询间隔不要过短。
- [x] child ready 后停止轮询。
- [x] drill failed 后停止轮询。
- [x] 组件卸载时清理 timer。
- [x] 轮询返回 401 时停止轮询并提示登录。
- [x] 轮询返回 session 时同步当前 node。
- [x] 轮询不改变用户当前 expanded row，除非对应 child ready 后跳转。

### 阶段 9：showcase 支持预留

- [x] `LayerDemoStudyPage` props 支持 `isShowcase`。
- [x] `isShowcase` 时隐藏或禁用真实收费生成按钮。
- [x] `isShowcase` 时仍允许播放单词。
- [x] `isShowcase` 时仍允许展开详情。
- [x] `isShowcase` 时可以显示登录后生成自己的图解书入口。
- [x] 第一版 route 可以不支持 `sample` 参数，但代码结构不阻断后续接入。

### 阶段 10：旧 bottom sheet 兼容

- [x] 第一版不删除 `components/layer-demo/layer-demo-mobile-word-sheet.tsx`。
- [x] 第一版不删除 workbench 中已有 mobile sheet 状态。
- [x] 第一版不破坏当前 `/layer-demo` 已有交互。
- [x] 只把主学习路径引导到 `/layer-demo/study`。
- [x] 后续再考虑把 mobile sheet 的纯函数迁移到 shared utils。

---

## 3. 代码层面完成标准

- [x] 新增学习页 route 文件。
- [x] 新增学习页 client orchestrator。
- [x] 新增学习页图片标签组件。
- [x] 新增学习页词表组件。
- [x] 新增学习页工具函数。
- [x] 修改 workbench 增加学习页入口。
- [x] 学习页没有引入新依赖。
- [x] 学习页不复用 bottom sheet UI。
- [x] 学习页复用 openflipbook audio 工具。
- [x] 学习页 drill 明确关闭转场和 loop。
- [x] 学习页 cached child 直接跳转。
- [x] 学习页真实 session 走 owner 校验。
- [x] `8积分` 文案来自价格常量或统一传入。
- [x] 文件命名和现有 layer-demo 组件风格一致。
- [x] TypeScript 类型不使用 `any` 兜底核心数据。
- [x] 不改动无关计费服务。
- [x] 不改动无关普通 audio-card 页面。

---

## 4. 验收层面确认事项

### 4.1 页面打开

- [x] 手机端进入学习页后能看到顶部返回区域。
- [x] 手机端进入学习页后能看到当前图片。
- [x] 手机端进入学习页后能看到单词列表。
- [x] 手机端图片和词表不是互相覆盖关系。
- [x] 手机端没有默认从底部弹出的详情面板。
- [x] node 不存在时不会白屏。
- [x] session 无权限时不会泄露 session 内容。

### 4.2 标签体验

- [x] 图片标签默认可见。
- [x] 点击某个标签后标签不消失。
- [x] 点击某个标签后词表不消失。
- [x] 点击某个标签后对应词表行高亮。
- [x] 点击某个标签后对应词表行展开或滚动到可见区域。
- [x] 标签文字不会大面积遮挡图片主体。
- [x] 标签过长时不会撑破屏幕。

### 4.3 单词列表体验

- [x] 词表默认可见。
- [x] 词表可以滚动。
- [x] 点击词表行后图片标签同步高亮。
- [x] 点击词表行后词表仍然可见。
- [x] 展开详情后词表仍然可见。
- [x] 展开详情不是 bottom sheet。
- [x] 展开详情不是全屏弹层。
- [x] 多个词之间切换时 active 状态清晰。
- [x] 空词表时有可理解提示。

### 4.4 音频体验

- [x] 点击图片标签能播放英文发音。
- [x] 点击词表行能播放英文发音。
- [x] 点击例句能播放例句。
- [x] 点击 vocabulary word 能播放对应单词。
- [x] 音频播放失败时不导致页面崩溃。

### 4.5 细节图生成体验

- [x] 展开的词表行里能看到 `生成细节图 · 8积分`。
- [x] 点击生成后按钮进入 busy 状态。
- [x] 生成中不会重复发起同一个 hotspot 请求。
- [x] 生成成功后进入 child 学习页。
- [x] 已有 child 时点击直接进入 child 学习页。
- [x] 已有 child 时不显示需要重新扣 `8积分` 的主按钮。
- [x] 生成失败时能看到失败信息或可重试状态。
- [x] 余额不足时能看到服务端返回信息。

### 4.6 视频和积分边界

- [x] 点击生成细节图不会自动生成转场视频。
- [x] 学习页第一版不主动展示 `生成转场视频 · 50积分` 主按钮。
- [x] 学习页第一版不主动展示 loop 视频生成入口。
- [x] 播放音频不扣积分。
- [x] 展开详情不扣积分。
- [x] 进入已有 child 不扣积分。
- [x] 只有新生成细节图才触发 `8积分` 消耗。

### 4.7 `/layer-demo` 入口体验

- [x] 真实 session 当前 node 可看到“学习本页”入口。
- [x] 点击“学习本页”进入正确 study URL。
- [x] 未生成真实 session 时不会出现无效 study 入口。
- [x] 入口不会让现有生成流程变复杂。
- [x] 入口不会遮挡当前 mobile canvas。

---

## 5. 后续二轮事项

- [x] 支持 `/layer-demo/study?sample=security-tray` 公开示例学习页。
- [x] 增加标签避让算法。
- [x] 增加 pinch zoom 或双击放大。
- [x] 增加显式 `生成转场视频 · 50积分` 入口。
- [x] 将 `LayerDemoMobileWordSheet` 的纯函数完全迁移到 shared utils。
- [x] 评估是否删除或降级旧 mobile sheet。

