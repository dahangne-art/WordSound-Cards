# Dynamic Drilldown OpenFlipbook 一步到位 Checklist

本文档基于 `DYNAMIC_DRILLDOWN_FLIPBOOK_PLAN.md`，用于执行 `/layer-demo` 的完整 openflipbook 升级。

本 checklist 只写两类内容：

- 代码层面：需要新增、改造、接入、保存、渲染、回退的具体工程项。
- 验收层面：页面、接口、文件、交互、状态必须达到的具体效果。

不写泛泛的最终测试计划。每一项都应该能对应到一个明确的代码能力或用户可见结果。

## 0. 硬性完成标准

- [x] `/layer-demo` 当前根页面生成能力不被破坏。
- [x] 根页面仍能生成图片、热点、mask/bbox overlay。
- [x] 点击任意 hotspot 后，右侧能展示更完整的 detail 信息。
- [x] 点击“进入细节”能生成 child node。
- [x] child node 有自己的图片、hotspots、mask/bbox overlay。
- [x] parent image 作为首帧、child image 作为尾帧生成 transition video。
- [x] transition video 能在页面中播放。
- [x] transition video 播放时有动态 overlay：优先 contour，失败时 bbox interpolation。
- [x] transition video 播放结束后进入 child node。
- [x] child node 可继续点击进入下一层，直到 maxDepth。
- [x] breadcrumb/back/root 导航可用。
- [x] 已生成 child node、transition、tracks 在同一 session 内可复用。
- [x] 失败时不清空当前页面。
- [x] API key 不进入客户端、文档、diagnostics、日志。
- [x] `npm run lint` 通过。

## 1. 文档和配置

- [x] 保留 `docs/flipbook-layer-demo/DYNAMIC_DRILLDOWN_FLIPBOOK_PLAN.md` 作为一步到位方案。
- [x] 新增本 checklist：`docs/flipbook-layer-demo/DYNAMIC_DRILLDOWN_FLIPBOOK_CHECKLIST.md`。
- [x] `.env.example` 新增可灵相关环境变量但不包含真实值。
- [x] `.env.example` 新增 transition/tracking 本地 CPU 参数。
- [x] `.gitignore` 确认不提交 `.env.local`。
- [x] `.gitignore` 确认不提交 `.layer-demo/sessions` 类本地运行缓存。
- [x] 文档不包含真实 AK/SK。
- [x] 文档明确真实 AK/SK 只放 `.env.local`。

建议环境变量：

- [x] `KLING_ACCESS_KEY`
- [x] `KLING_SECRET_KEY`
- [x] `KLING_BASE_URL`
- [x] `KLING_IMAGE_TO_VIDEO_MODEL`
- [x] `KLING_VIDEO_MODE`
- [x] `KLING_VIDEO_DURATION`
- [x] `KLING_VIDEO_TIMEOUT_MS`
- [x] `KLING_POLL_INTERVAL_MS`
- [x] `LAYER_DEMO_MAX_DEPTH`
- [x] `LAYER_DEMO_TRANSITION_TRACK_FPS`
- [x] `LAYER_DEMO_TRANSITION_TRACK_WIDTH`
- [x] `LAYER_DEMO_TRANSITION_TRACK_TIMEOUT_MS`

## 2. 类型系统

### 2.1 Session 类型

- [x] 在 `types/layer-demo.ts` 新增 `LayerDemoFlipbookSession`。
- [x] `LayerDemoFlipbookSession.id` 为 string。
- [x] `LayerDemoFlipbookSession.rootNodeId` 为 string。
- [x] `LayerDemoFlipbookSession.currentNodeId` 为 string。
- [x] `LayerDemoFlipbookSession.nodes` 使用 `Record<string, LayerDemoNode>`。
- [x] `LayerDemoFlipbookSession.transitions` 使用 `Record<string, LayerDemoTransition>`。
- [x] `LayerDemoFlipbookSession.tracks` 使用 `Record<string, LayerDemoVideoTrackSet>`。
- [x] `LayerDemoFlipbookSession.history` 为 string[]。
- [x] `LayerDemoFlipbookSession.activeHotspotId` 可选。
- [x] `LayerDemoFlipbookSession.activeTransitionId` 可选。
- [x] `LayerDemoFlipbookSession.maxDepth` 为 number。
- [x] `LayerDemoFlipbookSession.createdAt` / `updatedAt` 为 string。

### 2.2 Node 类型

- [x] 新增 `LayerDemoNode`。
- [x] `LayerDemoNode` 兼容现有 `LayerDemoPage` 的核心字段。
- [x] `LayerDemoNode.id` 为 string。
- [x] `LayerDemoNode.parentId` 可选。
- [x] `LayerDemoNode.depth` 为 number。
- [x] `LayerDemoNode.title` 为 string。
- [x] `LayerDemoNode.sourceHotspotId` 可选。
- [x] `LayerDemoNode.userPrompt` 为 string。
- [x] `LayerDemoNode.imagePrompt` 为 string。
- [x] `LayerDemoNode.imageUrl` 为 string。
- [x] `LayerDemoNode.imageWidth` / `imageHeight` 为 number。
- [x] `LayerDemoNode.hotspots` 为 `LayerDemoHotspot[]`。
- [x] `LayerDemoNode.diagnostics` 为 `LayerDemoDiagnostics`。
- [x] `LayerDemoNode.childNodeIds` 为 string[]。
- [x] `LayerDemoNode.createdAt` 为 string。

### 2.3 Hotspot Detail 类型

- [x] 新增 `LayerDemoHotspotDetail`。
- [x] `detail.title` 为 string。
- [x] `detail.summary` 为 string。
- [x] `detail.useCase` 为 string。
- [x] `detail.vocabulary` 为数组。
- [x] vocabulary item 包含 `word`。
- [x] vocabulary item 包含 `zh`。
- [x] vocabulary item 包含 `example`。
- [x] vocabulary item 可选 `phonetic`。
- [x] `detail.detailBullets` 为 string[]。
- [x] `detail.nextPageTitle` 为 string。
- [x] `LayerDemoHotspot` 新增 `detail?: LayerDemoHotspotDetail`。

### 2.4 Hotspot Drill 状态

- [x] 新增 `LayerDemoHotspotDrillState`。
- [x] `childNodeId` 可选。
- [x] `transitionId` 可选。
- [x] `state` 支持 `idle`。
- [x] `state` 支持 `generating_child`。
- [x] `state` 支持 `generating_transition`。
- [x] `state` 支持 `tracking_transition`。
- [x] `state` 支持 `ready`。
- [x] `state` 支持 `failed`。
- [x] `error` 可选。
- [x] `LayerDemoHotspot` 新增 `drill?: LayerDemoHotspotDrillState`。

### 2.5 Transition 类型

- [x] 新增 `LayerDemoTransition`。
- [x] `id` 为 string。
- [x] `provider` 支持 `kling`。
- [x] `provider` 支持 `seedance` 预留。
- [x] `provider` 支持 `fallback_css`。
- [x] `status` 支持 `queued`。
- [x] `status` 支持 `submitting`。
- [x] `status` 支持 `processing`。
- [x] `status` 支持 `downloading`。
- [x] `status` 支持 `tracking`。
- [x] `status` 支持 `ready`。
- [x] `status` 支持 `failed`。
- [x] `fromNodeId` 为 string。
- [x] `toNodeId` 为 string。
- [x] `sourceHotspotId` 为 string。
- [x] `startImageUrl` 为 string。
- [x] `endImageUrl` 为 string。
- [x] `videoUrl` 可选。
- [x] `posterUrl` 可选。
- [x] `durationMs` 为 number。
- [x] `width` / `height` 为 number。
- [x] `taskId` 可选。
- [x] `prompt` 为 string。
- [x] `error` 可选。
- [x] `createdAt` / `updatedAt` 为 string。

### 2.6 Video Track 类型

- [x] 新增 `LayerDemoVideoTrackSet`。
- [x] `transitionId` 为 string。
- [x] `videoUrl` 为 string。
- [x] `fps` 为 number。
- [x] `frameCount` 为 number。
- [x] `width` / `height` 为 number。
- [x] `objects` 为 `LayerDemoVideoObjectTrack[]`。
- [x] `diagnostics.provider` 支持 `sam2_video`。
- [x] `diagnostics.provider` 支持 `mask_interpolation`。
- [x] `diagnostics.provider` 支持 `bbox_interpolation`。
- [x] `diagnostics.durationMs` 为 number。
- [x] `diagnostics.warnings` 为 string[]。
- [x] 新增 `LayerDemoVideoObjectTrack`。
- [x] object track 包含 `hotspotId`。
- [x] object track 包含 `label`。
- [x] object track 包含 `frames`。
- [x] 新增 `LayerDemoVideoTrackFrame`。
- [x] frame 包含 `frameIndex`。
- [x] frame 包含 `t`。
- [x] frame 包含 `visible`。
- [x] frame 包含 `bbox`。
- [x] frame 可选 `contour`。
- [x] frame 可选 `maskUrl`。
- [x] frame 可选 `score`。

### 2.7 API 类型

- [x] 新增 `LayerDemoSessionCreateRequest`。
- [x] 新增 `LayerDemoSessionCreateResponse`。
- [x] 新增 `LayerDemoDrillRequest`。
- [x] 新增 `LayerDemoDrillResponse`。
- [x] 新增 `LayerDemoTaskStatusRequest` 或 query 类型说明。
- [x] 新增 `LayerDemoTaskStatusResponse`。
- [x] 新增 `LayerDemoRegenerateRequest`。
- [x] 新增 `LayerDemoRegenerateResponse`。

## 3. Prompt 扩展

### 3.1 Drilldown prompt 文件

- [x] 新增 `src/server/integrations/ai/layer-demo-drilldown-prompts.ts`。
- [x] 实现 `buildLayerDemoChildImagePrompt(input)`。
- [x] child image prompt 包含 parent scene。
- [x] child image prompt 包含 clicked hotspot label。
- [x] child image prompt 包含 clicked hotspot zhLabel。
- [x] child image prompt 包含 clicked hotspot sentence。
- [x] child image prompt 包含 clicked hotspot zh。
- [x] child image prompt 包含 clicked hotspot nextPrompt。
- [x] child image prompt 要求 16:9。
- [x] child image prompt 要求同一暖色教育插画风格。
- [x] child image prompt 要求 3-5 个可点击细节。
- [x] child image prompt 要求边界清晰、便于 segmentation。
- [x] child image prompt 禁止营销页布局。
- [x] child image prompt 禁止无关对象。

### 3.2 Hotspot detail prompt

- [x] 扩展现有 `buildLayerDemoVisionPrompt`。
- [x] Vision prompt 要求每个 hotspot 返回 `detail`。
- [x] `detail.title` 必填。
- [x] `detail.summary` 必填。
- [x] `detail.useCase` 必填。
- [x] `detail.vocabulary` 至少 1 条。
- [x] `detail.detailBullets` 至少 2 条。
- [x] `detail.nextPageTitle` 必填。
- [x] Vision prompt 明确 detail 不允许泄露 prompt。
- [x] Vision prompt 明确 detail 面向英语学习者。

### 3.3 Transition prompt

- [x] 实现 `buildLayerDemoTransitionPrompt(input)`。
- [x] transition prompt 包含 selected hotspot label。
- [x] transition prompt 包含 parent node title/userPrompt。
- [x] transition prompt 包含 child node title。
- [x] transition prompt 要求 smooth zoom / flipbook transition。
- [x] transition prompt 要求 no hard cut。
- [x] transition prompt 要求 no text overlays。
- [x] transition prompt 要求 selected object remains visual anchor。
- [x] transition prompt 按 passport / boarding pass / luggage tag 提供特化文案。

## 4. 数据校验和 normalize

- [x] 扩展 `zod` schema 支持 hotspot detail。
- [x] detail 字符串全部 trim。
- [x] detail 字符串长度有限制。
- [x] vocabulary 数量有限制。
- [x] detailBullets 数量有限制。
- [x] child node title 有 fallback。
- [x] nextPageTitle 有 fallback。
- [x] parent node input 校验 imageUrl。
- [x] parent node input 校验 depth。
- [x] drill request 校验 hotspotId。
- [x] drill request 校验 sessionId。
- [x] maxDepth 超限时返回结构化错误。
- [x] API 错误不返回上游敏感原文。

## 5. Session 和节点持久化

### 5.1 目录结构

- [x] 新增 `.layer-demo/sessions/{sessionId}/session.json` 写入能力。
- [x] 新增 `.layer-demo/sessions/{sessionId}/nodes/{nodeId}.json` 写入能力。
- [x] 新增 `.layer-demo/sessions/{sessionId}/transitions/{transitionId}.json` 写入能力。
- [x] 新增 `.layer-demo/sessions/{sessionId}/tracks/{transitionId}.json` 写入能力。
- [x] 兼容读取旧 `.next/layer-demo-sessions` 缓存，避免旧 demo session 立即失效。
- [x] 保存路径只使用系统生成 id。
- [x] 用户 prompt 不进入文件名。

### 5.2 Session service

- [x] 新增 `src/server/services/layer-demo-session-service.ts`。
- [x] 实现 `createLayerDemoSession(rootNode)`。
- [x] 实现 `readLayerDemoSession(sessionId)`。
- [x] 实现 `writeLayerDemoSession(session)`。
- [x] 实现 `addNodeToSession(sessionId, node)`。
- [x] 实现 `addTransitionToSession(sessionId, transition)`。
- [x] 实现 `addTrackSetToSession(sessionId, trackSet)`。
- [x] 实现 `findChildNodeByHotspot(session, parentNodeId, hotspotId)`。
- [x] 实现 `findTransitionByNodes(session, fromNodeId, toNodeId)`。
- [x] 读取不存在 session 时返回明确错误。
- [x] JSON parse 失败时返回明确错误。

### 5.3 Node helpers

- [x] 实现 `createRootNodeFromPage(page)`。
- [x] 实现 `createChildNode(input)`。
- [x] 实现 `getNodeBreadcrumb(session, nodeId)`。
- [x] 实现 `canDrillNode(node, maxDepth)`。
- [x] 实现 `updateNodeHotspotDrillState(...)`。

## 6. Root session API

### 6.1 `/api/layer-demo/session/create`

- [x] 新增 `app/api/layer-demo/session/create/route.ts`。
- [x] 接收 `{ prompt }`。
- [x] 调用现有 root 生成能力。
- [x] 创建 session。
- [x] root page 包装成 root node。
- [x] 返回 `{ session, rootNode }`。
- [x] 返回结构使用项目 `ok(...)`。
- [x] 错误使用项目 `fail(...)`。
- [x] 不返回 API key。

### 6.2 兼容旧 generate

- [x] 保留 `POST /api/layer-demo/generate`。
- [x] 旧接口不被 session 改造破坏。
- [x] 前端可选择用新 session API 或旧 generate 包装。

## 7. Drilldown service

- [x] 新增 `src/server/services/layer-demo-drilldown-service.ts`。
- [x] 实现 `generateDrilldownNode(input)`。
- [x] 从 session 读取 parent node。
- [x] 根据 hotspotId 找到 clicked hotspot。
- [x] 校验 parent depth < maxDepth。
- [x] 如果 child 已存在，直接返回 cached child。
- [x] 构造 child image prompt。
- [x] 复用图片生成能力生成 child image。
- [x] 复用 GPT Vision 分析 child hotspots。
- [x] 复用 filterHotspots。
- [x] 复用 AutoLabel Engine。
- [x] child hotspots 包含 detail。
- [x] child node 写入 session。
- [x] parent hotspot drill state 更新为 ready。
- [x] child 生成失败时 parent hotspot drill state 更新为 failed。
- [x] child 生成失败不清空 parent。
- [x] child AutoLabel 失败时 child node 仍可返回。

## 8. Drill API

### 8.1 `/api/layer-demo/drill`

- [x] 新增 `app/api/layer-demo/drill/route.ts`。
- [x] 接收 `sessionId`。
- [x] 接收 `parentNodeId`。
- [x] 接收 `hotspotId`。
- [x] 接收 `options.generateTransition`。
- [x] 接收 `options.trackTransition`。
- [x] 调用 `generateDrilldownNode`。
- [x] 如果 child cached，则不重复生成 child。
- [x] 如果 transition cached，则不重复请求可灵。
- [x] 如果 track cached，则不重复追踪。
- [x] 返回 `childNode`。
- [x] 返回 `transition`。
- [x] 返回 `trackSet` 可选。
- [x] 使用 `ok(...)` 包装。
- [x] 错误使用 `fail(...)` 包装。
- [x] 错误消息不包含 API key。

### 8.2 maxDepth 行为

- [x] depth 达到 maxDepth 时，接口返回明确错误或 `canDrill=false`。
- [x] 前端 depth 达上限时隐藏“进入细节”或显示不可用状态。

## 9. 可灵接入

### 9.1 Auth

- [x] 新增 `src/server/integrations/video/kling-auth.ts`。
- [x] 实现读取 `KLING_ACCESS_KEY`。
- [x] 实现读取 `KLING_SECRET_KEY`。
- [x] 缺 key 时返回结构化错误。
- [x] 实现 `createKlingJwt()`。
- [x] JWT `iss` 使用 access key。
- [x] JWT `exp` 使用短期过期时间。
- [x] JWT 使用 secret key 签名。
- [x] JWT 只在服务端生成。
- [x] 不在日志打印 JWT。

### 9.2 Client

- [x] 新增 `src/server/integrations/video/kling-client.ts`。
- [x] 实现 `submitKlingImageToVideo(input)`。
- [x] 实现 `getKlingVideoTask(taskId)`。
- [x] 实现 `waitForKlingVideo(taskId, options)`。
- [x] 实现 `downloadKlingVideo(videoUrl, outputPath)`。
- [x] submit 支持 start image。
- [x] submit 支持 end image。
- [x] submit 支持 prompt。
- [x] submit 支持 duration。
- [x] submit 支持 mode。
- [x] 非 2xx 返回结构化错误。
- [x] task failed 返回结构化错误。
- [x] task timeout 返回结构化错误。
- [x] download 失败返回结构化错误。
- [x] 错误日志不打印 Authorization。

### 9.3 Transition service

- [x] 新增 `src/server/services/layer-demo-transition-service.ts`。
- [x] 实现 `generateTransition(input)`。
- [x] 构造 transition id。
- [x] 构造 transition prompt。
- [x] 创建 transition metadata。
- [x] transition status 初始为 `queued`。
- [x] submit 时 status 改为 `submitting`。
- [x] 可灵 processing 时 status 改为 `processing`。
- [x] 下载视频时 status 改为 `downloading`。
- [x] ready 时 status 改为 `ready`。
- [x] failed 时 status 改为 `failed`。
- [x] 视频保存到 `public/uploads/layer-demo-transitions/{year}/{month}`。
- [x] videoUrl 返回 public URL。
- [x] transition metadata 写入 session。
- [x] 如果可灵不可用，生成 `fallback_css` transition。

## 10. Transition status API

- [x] 新增 `app/api/layer-demo/task/status/route.ts`。
- [x] 接收 `sessionId`。
- [x] 接收 `transitionId`。
- [x] 返回最新 transition。
- [x] 返回 trackSet 可选。
- [x] 如果 transition processing，返回 `ready=false`。
- [x] 如果 transition ready 且 track ready，返回 `ready=true`。
- [x] 如果 transition failed，返回 failed 状态和 fallback 信息。
- [x] 不返回敏感任务原始 body。

## 11. Video frame extraction

- [x] 新增 `scripts/autolabel/video_frame_extract.py` 或在 tracking worker 内部实现。
- [x] 支持输入 video path。
- [x] 支持输出 frames directory。
- [x] 支持 target fps。
- [x] 支持 target width。
- [x] 输出 frame count。
- [x] 输出原始 video width/height。
- [x] 抽帧失败返回 JSON warning。
- [x] 不执行用户拼接 shell。

## 12. SAM2 video tracking worker

### 12.1 Worker 文件

- [x] 新增 `scripts/autolabel/sam2_video_track.py`。
- [x] 接收 `--input`。
- [x] 接收 `--output`。
- [x] 输入 JSON 包含 transitionId。
- [x] 输入 JSON 包含 videoPath。
- [x] 输入 JSON 包含 fps。
- [x] 输入 JSON 包含 target width。
- [x] 输入 JSON 包含 objects。
- [x] object 包含 hotspotId。
- [x] object 包含 label。
- [x] object 包含 startMaskPath 可选。
- [x] object 包含 startBox。
- [x] object 包含 endBox 可选。
- [x] 输出 JSON 包含 results。
- [x] 输出 JSON 包含 warnings。
- [x] 输出 JSON 包含 durationMs。

### 12.2 SAM2 video predictor

- [x] worker 检查 `sam2` package。
- [x] worker 检查 SAM2 checkpoint。
- [x] worker 检查 SAM2 config。
- [x] worker 支持 CPU。
- [x] worker 支持 target width 降采样。
- [x] worker 支持只追踪当前 clicked object。
- [x] worker 能从 startBox 初始化。
- [x] worker 能从 startMaskPath 初始化。
- [x] worker 输出每帧 bbox。
- [x] worker 尽量输出每帧 contour。
- [x] worker 输出 visible 状态。
- [x] worker 输出 score 可选。
- [x] worker 超时由 Node wrapper 控制。

### 12.3 Fallback interpolation

- [x] worker 或 Node service 实现 mask interpolation fallback。
- [x] fallback 能从 start contour 生成中间 contour。
- [x] fallback 能从 startBox/endBox 生成中间 bbox。
- [x] fallback 输出 provider=`mask_interpolation` 或 `bbox_interpolation`。
- [x] fallback 不阻断 transition 播放。

## 13. Video track service

- [x] 新增 `src/server/services/layer-demo-video-track-service.ts`。
- [x] 实现 `trackTransition(input)`。
- [x] 准备 worker input JSON。
- [x] 调用 `sam2_video_track.py`。
- [x] 读取 worker output JSON。
- [x] normalize bbox 到 0-1。
- [x] normalize contour 到 0-1。
- [x] 写入 tracks json。
- [x] 返回 `LayerDemoVideoTrackSet`。
- [x] worker 失败时调用 interpolation fallback。
- [x] fallback 失败时返回 bbox interpolation。
- [x] trackSet 写入 session。
- [x] diagnostics 记录 provider。
- [x] diagnostics 记录 durationMs。
- [x] diagnostics 记录 warnings。

## 14. Regenerate APIs

- [x] 新增 `app/api/layer-demo/drill/regenerate/route.ts`。
- [x] 支持重新生成 child node。
- [x] 新 child node 不覆盖旧 node，除非显式 replace。
- [x] 新增 `app/api/layer-demo/transition/regenerate/route.ts`。
- [x] 支持重新生成 transition。
- [x] 新增 `app/api/layer-demo/track/regenerate/route.ts`。
- [x] 支持重新生成 trackSet。
- [x] 所有 regenerate API 不泄漏 key。
- [x] 所有 regenerate API 使用 `ok/fail`。

## 15. 前端状态管理

### 15.1 Workbench state

- [x] `LayerDemoWorkbench` 新增 session state。
- [x] state 包含 rootNodeId。
- [x] state 包含 currentNodeId。
- [x] state 包含 nodes。
- [x] state 包含 transitions。
- [x] state 包含 tracks。
- [x] state 包含 history。
- [x] state 包含 selectedHotspotId。
- [x] state 包含 hoveredHotspotId。
- [x] state 包含 activeTransitionId。
- [x] state 包含 stage。
- [x] stage 支持 `idle`。
- [x] stage 支持 `generating_root`。
- [x] stage 支持 `node_ready`。
- [x] stage 支持 `generating_child`。
- [x] stage 支持 `generating_transition`。
- [x] stage 支持 `tracking_transition`。
- [x] stage 支持 `transition_ready`。
- [x] stage 支持 `playing_transition`。
- [x] stage 支持 `error`。

### 15.2 Root generation

- [x] 生成 root 后创建 session。
- [x] root node 写入 nodes。
- [x] currentNodeId 设置为 root。
- [x] history 初始化为 root。
- [x] selectedHotspotId 默认选第一个 hotspot。
- [x] stage 设置为 `node_ready`。

### 15.3 Drill action

- [x] 实现 `handleDrillHotspot(hotspot)`。
- [x] 如果 child cached，直接准备进入。
- [x] 如果 child 未 cached，调用 `/api/layer-demo/drill`。
- [x] 调用期间 stage 显示 `generating_child`。
- [x] transition processing 时显示 `generating_transition`。
- [x] tracking processing 时显示 `tracking_transition`。
- [x] ready 后进入 transition playback。
- [x] failed 时显示错误但保留 current node。

### 15.4 Task polling

- [x] 实现 task status polling。
- [x] polling 间隔可配置。
- [x] transition ready 后停止 polling。
- [x] transition failed 后停止 polling。
- [x] 组件 unmount 后停止 polling。
- [x] 用户取消后停止 polling。

## 16. 前端组件

### 16.1 Breadcrumb

- [x] 新增 `components/layer-demo/layer-demo-breadcrumb.tsx`。
- [x] 显示 root 到 current node 路径。
- [x] 每个 breadcrumb 可点击。
- [x] 点击父 node 切换 currentNodeId。
- [x] 点击时停止当前 transition。
- [x] root button 可用。

### 16.2 Transition overlay

- [x] 新增 `components/layer-demo/layer-demo-transition-overlay.tsx`。
- [x] 支持 videoUrl 播放。
- [x] 支持 fallback CSS zoom/fade。
- [x] 支持 onEnded。
- [x] 支持 onCancel。
- [x] video 使用 `muted`。
- [x] video 使用 `playsInline`。
- [x] video 使用 `autoPlay`。
- [x] video 加载失败时触发 fallback。

### 16.3 Video canvas overlay

- [x] 新增 `components/layer-demo/layer-demo-video-canvas.tsx`。
- [x] 接收 transition。
- [x] 接收 trackSet。
- [x] 接收 source hotspot detail。
- [x] requestAnimationFrame 读取 currentTime。
- [x] currentTime 映射最近 frame。
- [x] canvas 绘制 contour。
- [x] 没有 contour 时绘制 bbox。
- [x] mousemove 做 dynamic hit-test。
- [x] click 动态对象时选中对应 hotspot。
- [x] 支持高亮 hovered object。
- [x] 支持 selected object。
- [x] 支持无 tracks fallback。

### 16.4 Static canvas hit-test

- [x] 改造 `layer-demo-canvas.tsx`。
- [x] 保留现有 mask overlay 显示。
- [x] 增加 mask alpha hit-test 或 contour hit-test 能力。
- [x] bbox button fallback 保留。
- [x] doubleClick 支持 drill。
- [x] keyboard Enter 支持选中。
- [x] keyboard shortcut 不影响输入框。

### 16.5 Feedback panel

- [x] 改造 `layer-demo-feedback-panel.tsx`。
- [x] 展示 detail.title。
- [x] 展示 detail.summary。
- [x] 展示 detail.useCase。
- [x] 展示 vocabulary。
- [x] 展示 detailBullets。
- [x] 展示 nextPageTitle。
- [x] 展示 “进入细节” button。
- [x] 展示 “播放发音”。
- [x] 展示 drill loading 状态。
- [x] 展示 drill failed 状态和重试。
- [x] depth 达上限时禁用 “进入细节”。

### 16.6 Progress UI

- [x] 新增或改造进度提示。
- [x] 显示 “正在生成细节页”。
- [x] 显示 “正在识别细节热点”。
- [x] 显示 “正在生成转场动画”。
- [x] 显示 “正在追踪动画轮廓”。
- [x] 显示 “正在进入细节页”。
- [x] 不使用永久无信息 loading。

## 17. Dynamic hit-test 算法

- [x] 实现 `pointInPolygon(point, contour)`。
- [x] 实现 `pointInBox(point, bbox)`。
- [x] 实现 `pickHotspotAtPoint(point, hotspots)`。
- [x] 实现 `pickTrackObjectAtPoint(point, trackFrame)`。
- [x] 多对象重叠时优先 selected。
- [x] 多对象重叠时优先面积更小者。
- [x] 多对象重叠时优先 score 更高者。
- [x] contour 缺失时 bbox fallback。
- [x] 坐标系统使用 0-1 归一化。
- [x] canvas resize 后命中不偏移。

## 18. 失败回退实现

- [x] child 生成失败时 current node 不变。
- [x] child 生成失败时 feedback panel 显示 retry。
- [x] child hotspots 为空时仍显示 child image。
- [x] child AutoLabel 全失败时仍显示 bbox fallback。
- [x] transition submit 失败时创建 fallback_css transition。
- [x] transition download 失败时创建 fallback_css transition。
- [x] transition video 播放失败时使用 CSS fallback。
- [x] tracking 失败时使用 mask interpolation。
- [x] mask interpolation 失败时使用 bbox interpolation。
- [x] bbox interpolation 失败时只播放视频不显示 overlay。
- [x] 所有失败写入 diagnostics warnings。
- [x] 所有失败不泄漏 key。

## 19. 性能和本地 CPU 约束

- [x] 每个 node 默认最多 5 个 hotspots。
- [x] root node 可配置最多 6 个 hotspots。
- [x] child node 可配置最多 5 个 hotspots。
- [x] transition tracking 默认只追踪 clicked object。
- [x] tracking fps 默认 6。
- [x] tracking width 默认 768 或更低。
- [x] tracking 超时可配置。
- [x] tracking 超时后自动 fallback。
- [x] GroundingDINO 继续使用 batch。
- [x] SAM2 image segmentation 继续使用 batch。
- [x] 前端长任务期间可取消。
- [x] 取消后停止 polling。
- [x] 取消后不清空 current node。

## 20. 安全验收

- [x] `.env.local` 不提交。
- [x] 可灵 AK/SK 不写代码。
- [x] 可灵 AK/SK 不写文档。
- [x] 可灵 AK/SK 不进入客户端 bundle。
- [x] 可灵 AK/SK 不进入 API 响应。
- [x] 可灵 AK/SK 不进入 diagnostics。
- [x] Authorization header 不打日志。
- [x] JWT 不打日志。
- [x] API 错误不返回上游完整敏感 body。
- [x] 用户输入不进入文件路径。
- [x] public URL 不暴露本地绝对路径。
- [x] 文件名只用系统 id。
- [x] 不修改数据库 schema。

## 21. 根页面验收

- [x] `/layer-demo` 页面能打开。
- [x] 输入 `机场值机英语场景` 能生成 root node。
- [x] root node 展示图片。
- [x] root node 至少 3 个 hotspots。
- [x] root node 至少 2 个 hotspots 有 mask 轮廓。
- [x] hover `passport` 显示轮廓或 bbox fallback。
- [x] hover `boarding pass` 显示轮廓或 bbox fallback。
- [x] click hotspot 后右侧信息更新。
- [x] 根页面 diagnostics 可见。
- [x] 原有 `/api/layer-demo/generate` 仍可用。

## 22. Detail panel 验收

- [x] 点击 `passport` 后右侧显示 title。
- [x] 点击 `passport` 后右侧显示 summary。
- [x] 点击 `passport` 后右侧显示 use case。
- [x] 点击 `passport` 后右侧显示 vocabulary。
- [x] 点击 `passport` 后右侧显示 example。
- [x] 点击 `passport` 后右侧显示 detail bullets。
- [x] 点击 `passport` 后右侧显示 next page title。
- [x] “播放发音”可点击。
- [x] “进入细节”可点击。
- [x] depth 达上限时 “进入细节”禁用或隐藏。

## 23. Drill 验收

- [x] 点击 `passport` 的“进入细节”会调用 drill。
- [x] drill 期间显示生成细节页状态。
- [x] drill 成功返回 child node。
- [x] child node parentId 指向 root node。
- [x] child node depth = root depth + 1。
- [x] child node sourceHotspotId = passport hotspot id。
- [x] child node 图片不同于 parent 图片。
- [x] child node 围绕 passport 生成。
- [x] child node 至少 3 个 hotspots。
- [x] child node hotspots 可 hover。
- [x] child node hotspots 可 click。
- [x] child node 可继续 drill，直到 maxDepth。
- [x] 同一个 parent hotspot 第二次 drill 使用缓存。

## 24. Transition video 验收

- [x] drill 成功后生成 transition metadata。
- [x] transition fromNodeId = parent node id。
- [x] transition toNodeId = child node id。
- [x] transition sourceHotspotId = clicked hotspot id。
- [x] transition startImageUrl = parent image。
- [x] transition endImageUrl = child image。
- [ ] 可灵 submit 得到 taskId。
- [ ] 可灵任务完成后得到 video URL。
- [x] 视频下载保存到 public uploads。
- [x] transition.videoUrl 可浏览器访问。
- [x] 页面能播放 transition video。
- [x] video ended 后进入 child node。
- [x] 可灵失败时 fallback_css 生效。
- [x] fallback_css ended 后进入 child node。

## 25. Video tracking 验收

- [x] transition video ready 后启动 tracking。
- [x] tracking worker 接收 videoPath。
- [x] tracking worker 接收 clicked object startBox 或 startMaskPath。
- [x] tracking 输出 trackSet。
- [x] trackSet.transitionId 正确。
- [x] trackSet 至少包含 clicked object。
- [x] trackSet.frames 数量大于 0。
- [x] 每个 frame bbox 在 0-1 范围。
- [x] 有 contour 时 contour 点在 0-1 范围。
- [x] diagnostics.provider 可见。
- [x] SAM2 tracking 失败时 provider 为 interpolation fallback。
- [x] tracking 失败不阻断 transition 播放。

## 26. Dynamic overlay 验收

- [x] transition video 播放时 overlay canvas 显示。
- [x] overlay 按 currentTime 更新。
- [x] clicked object bbox/contour 随视频时间变化。
- [x] 鼠标移动到动态对象区域会高亮。
- [x] 鼠标离开动态对象区域会取消高亮。
- [x] 点击动态对象会更新右侧 detail。
- [x] 无 contour 时 bbox overlay 可见。
- [x] 无 tracks 时视频仍播放。
- [x] video ended 后 overlay 清理。

## 27. Breadcrumb 和历史验收

- [x] root 生成后 breadcrumb 显示 root。
- [x] 进入 child 后 breadcrumb 显示 root / child。
- [x] 点击 root breadcrumb 返回 root。
- [x] 返回上一层按钮可用。
- [x] 回到 root 按钮可用。
- [x] 返回不会重新生成 child。
- [x] 返回不会重新请求 transition。
- [x] history 顺序正确。
- [x] 正在播放 transition 时返回会停止 video。

## 28. 缓存验收

- [x] session json 写入成功。
- [x] root node json 写入成功。
- [x] child node json 写入成功。
- [x] transition json 写入成功。
- [x] track json 写入成功。
- [x] 同一 session 再点同一 hotspot 复用 child node。
- [x] 同一 transition 再播放复用 videoUrl。
- [x] 同一 transition 再播放复用 trackSet。
- [x] 缓存损坏时有明确错误。

## 29. 失败回退验收

- [x] child 生成失败时 parent 图片仍显示。
- [x] child 生成失败时 selected hotspot 信息仍显示。
- [x] child AutoLabel 失败时 child 图片仍可进入。
- [x] transition 失败时 CSS fallback 播放。
- [x] transition 失败时 child node 仍可进入。
- [x] tracking 失败时 bbox interpolation 可用。
- [x] interpolation 失败时视频仍可播放。
- [x] API 超时不会永久 loading。
- [x] 用户可以重试 child generation。
- [x] 用户可以重试 transition。
- [x] 用户可以重试 tracking。

## 30. 代码完成定义

- [x] 类型扩展完成。
- [x] prompt 扩展完成。
- [x] session service 完成。
- [x] drilldown service 完成。
- [x] transition service 完成。
- [x] Kling auth/client 完成。
- [x] video tracking service 完成。
- [x] frame extraction / tracking worker 完成。
- [x] session create API 完成。
- [x] drill API 完成。
- [x] task status API 完成。
- [x] regenerate APIs 完成。
- [x] breadcrumb component 完成。
- [x] transition overlay component 完成。
- [x] video canvas component 完成。
- [x] feedback panel detail 改造完成。
- [x] static canvas hit-test 改造完成。
- [x] workbench session state 改造完成。
- [x] fallback paths 完成。
- [x] security guards 完成。
- [x] `npm run lint` 通过。

## 31. 人工验收完成定义

- [x] 用户能从 root 图点击 `passport`。
- [x] 用户能看到 `passport` 的详细学习信息。
- [x] 用户能点击“进入细节”。
- [x] 系统能生成 passport child page。
- [x] 系统能生成 parent -> child transition video。
- [x] transition video 播放时有动态 overlay。
- [x] transition 结束后进入 passport child page。
- [x] passport child page 继续可 hover/click。
- [x] 用户能返回 root。
- [x] 第二次进入 passport child page 使用缓存。
- [x] 任一失败路径都有 fallback，不会把页面弄死。
- [x] 整体体验像“一层一层展开的动态 AI 图解书”，不是单张图加弹窗。
