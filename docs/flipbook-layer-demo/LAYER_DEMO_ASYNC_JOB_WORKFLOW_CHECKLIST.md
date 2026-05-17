# Layer Demo 异步任务化改造 Checklist

本文档基于 `LAYER_DEMO_ASYNC_JOB_WORKFLOW_PLAN.md`，只写代码推进 checklist 和验收 checklist。

本文只覆盖代码完成度和产品验收口径，不包含运行验证安排。原因是这类链路依赖外部图片生成、视觉模型、视频生成和本地分割环境，真实效果需要在对应运行环境里确认。

## 1. 代码层面 Checklist

### 1.1 类型定义

- [x] 在 `types/layer-demo.ts` 新增 `LayerDemoJobType`。
- [x] `LayerDemoJobType` 包含 `root_image`。
- [x] `LayerDemoJobType` 包含 `detail_image`。
- [x] `LayerDemoJobType` 包含 `transition_video`。
- [x] `LayerDemoJobType` 包含 `track_video`。
- [x] 在 `types/layer-demo.ts` 新增 `LayerDemoJobStatus`。
- [x] `LayerDemoJobStatus` 包含 `queued`。
- [x] `LayerDemoJobStatus` 包含 `running`。
- [x] `LayerDemoJobStatus` 包含 `ready`。
- [x] `LayerDemoJobStatus` 包含 `failed`。
- [x] `LayerDemoJobStatus` 包含 `skipped`。
- [x] 在 `types/layer-demo.ts` 新增 `LayerDemoJob`。
- [x] `LayerDemoJob.id` 使用 `ldj_` 前缀。
- [x] `LayerDemoJob.sessionId` 记录所属 session。
- [x] `LayerDemoJob.type` 使用 `LayerDemoJobType`。
- [x] `LayerDemoJob.status` 使用 `LayerDemoJobStatus`。
- [x] `LayerDemoJob.targetNodeId` 可选存在。
- [x] `LayerDemoJob.targetHotspotId` 可选存在。
- [x] `LayerDemoJob.targetTransitionId` 可选存在。
- [x] `LayerDemoJob.parentNodeId` 可选存在。
- [x] `LayerDemoJob.dependsOn` 可选存在。
- [x] `LayerDemoJob.retryCount` 必填。
- [x] `LayerDemoJob.progress` 可选存在。
- [x] `LayerDemoJob.error` 可选存在。
- [x] `LayerDemoJob.createdAt` 必填。
- [x] `LayerDemoJob.updatedAt` 必填。
- [x] 新增 `LayerDemoJobStatusResponse` 或扩展 `LayerDemoTaskStatusResponse`。
- [x] status response 能返回 `job`。
- [x] status response 能返回 `node`。
- [x] status response 能返回 `transition`。
- [x] status response 能返回 `trackSet`。
- [x] status response 能返回 `ready`。
- [x] `LayerDemoSessionCreateResponse` 增加 `job` 或 `rootJobId`。
- [x] `LayerDemoSessionCreateResponse` 保留 `session`。
- [x] `LayerDemoSessionCreateResponse` 保留 `rootNode`。
- [x] `LayerDemoDrillResponse` 增加 `jobs` 或 `childJobId`。
- [x] `LayerDemoDrillResponse` 保留 `session`。
- [x] `LayerDemoDrillResponse` 保留 `childNode` 可选兼容。
- [x] `LayerDemoDrillResponse` 保留 `transition` 可选兼容。
- [x] `LayerDemoDrillResponse` 保留 `trackSet` 可选兼容。
- [x] 所有新增类型都不破坏现有 import。

### 1.2 Job Store 文件

- [x] 新增 `src/server/services/layer-demo-job-store.ts`。
- [x] 文件顶部包含 `import "server-only"`。
- [x] 使用 `getLayerDemoSessionDir(sessionId)` 定位 session 目录。
- [x] job 文件名固定为 `layer-demo-jobs.json`。
- [x] 实现 `readLayerDemoJobs(sessionId)`。
- [x] `readLayerDemoJobs` 在文件不存在时返回 `{}`。
- [x] `readLayerDemoJobs` 在 JSON 损坏时抛出明确错误。
- [x] 实现内部 `writeLayerDemoJobs(sessionId, jobs)`。
- [x] `writeLayerDemoJobs` 写入前确保目录存在。
- [x] `writeLayerDemoJobs` 使用 `JSON.stringify(data, null, 2)`。
- [x] 实现 `createLayerDemoJob(input)`。
- [x] `createLayerDemoJob` 自动生成 `ldj_` id。
- [x] `createLayerDemoJob` 默认 status 为 `queued`。
- [x] `createLayerDemoJob` 默认 retryCount 为 `0`。
- [x] `createLayerDemoJob` 写入 createdAt。
- [x] `createLayerDemoJob` 写入 updatedAt。
- [x] `createLayerDemoJob` 支持 targetNodeId。
- [x] `createLayerDemoJob` 支持 targetHotspotId。
- [x] `createLayerDemoJob` 支持 targetTransitionId。
- [x] `createLayerDemoJob` 支持 parentNodeId。
- [x] `createLayerDemoJob` 支持 dependsOn。
- [x] 实现 `readLayerDemoJob({ sessionId, jobId })`。
- [x] `readLayerDemoJob` 找不到时返回 null。
- [x] 实现 `updateLayerDemoJob({ sessionId, jobId, patch })`。
- [x] `updateLayerDemoJob` 找不到 job 时抛错。
- [x] `updateLayerDemoJob` 每次写入 updatedAt。
- [x] `updateLayerDemoJob` 允许更新 status。
- [x] `updateLayerDemoJob` 允许更新 progress。
- [x] `updateLayerDemoJob` 允许更新 startedAt。
- [x] `updateLayerDemoJob` 允许更新 finishedAt。
- [x] `updateLayerDemoJob` 允许更新 error。
- [x] `updateLayerDemoJob` 允许更新 retryCount。
- [x] 实现 `markLayerDemoJobRunning`。
- [x] `markLayerDemoJobRunning` 写入 status `running`。
- [x] `markLayerDemoJobRunning` 写入 startedAt。
- [x] `markLayerDemoJobRunning` 可写入 progress。
- [x] 实现 `markLayerDemoJobReady`。
- [x] `markLayerDemoJobReady` 写入 status `ready`。
- [x] `markLayerDemoJobReady` 写入 finishedAt。
- [x] `markLayerDemoJobReady` 可更新 targetNodeId。
- [x] `markLayerDemoJobReady` 可更新 targetTransitionId。
- [x] 实现 `markLayerDemoJobFailed`。
- [x] `markLayerDemoJobFailed` 写入 status `failed`。
- [x] `markLayerDemoJobFailed` 写入 finishedAt。
- [x] `markLayerDemoJobFailed` 写入 error.code。
- [x] `markLayerDemoJobFailed` 写入 error.message。
- [x] error.message 长度做截断，避免 job 文件过大。
- [x] 实现 `markLayerDemoJobSkipped`。
- [x] `markLayerDemoJobSkipped` 写入 status `skipped`。
- [x] `markLayerDemoJobSkipped` 写入 finishedAt。
- [x] 所有 job store 函数只处理 job 文件，不直接生成图片。

### 1.3 Placeholder Root Session

- [x] 新增 `src/server/services/layer-demo-async-workflow.ts`。
- [x] 文件顶部包含 `import "server-only"`。
- [x] 实现 prompt 清洗函数。
- [x] prompt 清洗使用 `normalize("NFKC")`。
- [x] prompt 清洗会 trim。
- [x] prompt 为空时抛出可展示错误。
- [x] prompt 超过 120 字符时抛出可展示错误。
- [x] 实现 `createPlaceholderRootNode`。
- [x] placeholder node id 在创建 session 前生成。
- [x] placeholder node `depth` 为 0。
- [x] placeholder node `title` 等于用户 prompt。
- [x] placeholder node `userPrompt` 等于用户 prompt。
- [x] placeholder node `imagePrompt` 可以预先生成或写入空字符串。
- [x] placeholder node `imageUrl` 为空字符串。
- [x] placeholder node `imageWidth` 为 1536。
- [x] placeholder node `imageHeight` 为 864。
- [x] placeholder node `hotspots` 为空数组。
- [x] placeholder node `childNodeIds` 为空数组。
- [x] placeholder node diagnostics `imageModel` 为 `pending`。
- [x] placeholder node diagnostics `visionModel` 为 `pending`。
- [x] placeholder node diagnostics `rawHotspotCount` 为 0。
- [x] placeholder node diagnostics `filteredHotspotCount` 为 0。
- [x] placeholder node diagnostics warnings 包含 `root_image_pending`。
- [x] 实现 `createLayerDemoSessionAsync`。
- [x] `createLayerDemoSessionAsync` 创建 sessionId。
- [x] `createLayerDemoSessionAsync` 创建 rootNodeId。
- [x] `createLayerDemoSessionAsync` 写入 placeholder session。
- [x] `createLayerDemoSessionAsync` 创建 `root_image` job。
- [x] root job `targetNodeId` 指向 placeholder rootNodeId。
- [x] `createLayerDemoSessionAsync` 返回 session。
- [x] `createLayerDemoSessionAsync` 返回 rootNode。
- [x] `createLayerDemoSessionAsync` 返回 job。
- [x] `createLayerDemoSessionAsync` 返回 rootJobId。
- [x] `createLayerDemoSessionAsync` 返回 ready=false。

### 1.4 Root Job Runner

- [x] 在 `layer-demo-async-workflow.ts` 实现 `runLayerDemoRootJob`。
- [x] runner 入参包含 sessionId。
- [x] runner 入参包含 jobId。
- [x] runner 入参包含 prompt。
- [x] runner 入参包含 rootNodeId。
- [x] runner 开始时调用 `markLayerDemoJobRunning`。
- [x] running progress message 使用用户可理解中文。
- [x] runner 使用 `runOpenFlipbookQueued` 包裹慢任务。
- [x] root image 任务使用 image queue。
- [x] root image 任务设置合理 timeout。
- [x] runner 调用 `generateLayerDemoPage`。
- [x] `generateLayerDemoPage` 使用 `pageId: rootNodeId`。
- [x] 成功后使用 `createRootNodeFromPage(page)`。
- [x] 成功后 root node id 保持 rootNodeId。
- [x] 成功后读取最新 session。
- [x] 成功后用真实 root node 覆盖 placeholder root node。
- [x] 成功后保持 session.rootNodeId 不变。
- [x] 成功后保持 session.currentNodeId 不变。
- [x] 成功后写入 session。
- [x] 成功后调用 `markLayerDemoJobReady`。
- [x] ready patch 写入 targetNodeId。
- [x] 失败时调用 `markLayerDemoJobFailed`。
- [x] 失败 code 使用 `root_image_failed`。
- [x] 失败 message 使用可展示错误。
- [x] 失败时尽量写回 session diagnostics warning。
- [x] runner 内部 catch 不让异常逃逸到 `after()` 顶层未处理。
- [x] runner 日志不打印 API Key。

### 1.5 `session/create` 路由

- [x] 修改 `app/api/layer-demo/session/create/route.ts`。
- [x] 从 `next/server` 引入 `after`。
- [x] 删除或停止使用同步 `generateLayerDemoPage` 调用。
- [x] 调用 `createLayerDemoSessionAsync`。
- [x] route 创建 job 后调用 `after()`。
- [x] `after()` 内调用 `runLayerDemoRootJob`。
- [x] route 立即返回 `ok(...)`。
- [x] 响应包含 `session`。
- [x] 响应包含 `rootNode`。
- [x] 响应包含 `job`。
- [x] 响应包含 `rootJobId`。
- [x] 响应包含 `ready: false`。
- [x] route 错误处理保留 `fail()`。
- [x] prompt 校验错误返回 400。
- [x] 生成后台任务错误不影响创建接口已返回的响应。
- [x] 创建接口不再等待图片生成完成。

### 1.6 `task/status` 路由

- [x] 修改 `app/api/layer-demo/task/status/route.ts`。
- [x] 读取 query 参数 `jobId`。
- [x] 保留读取 `sessionId`。
- [x] 保留读取 `transitionId`。
- [x] 当 `jobId` 存在时读取 job。
- [x] job 不存在时返回 404。
- [x] job 存在时读取 session。
- [x] job targetNodeId 存在时返回对应 node。
- [x] job targetTransitionId 存在时返回对应 transition。
- [x] transition 存在且 trackSet 存在时返回 trackSet。
- [x] `ready` 在 job.status 为 ready/failed/skipped 时为 true。
- [x] `ready` 在 job.status 为 queued/running 时为 false。
- [x] job failed 时响应仍应包含 session。
- [x] 当没有 jobId 但有 transitionId 时走旧逻辑。
- [x] 当没有 jobId 也没有 transitionId 时返回 session 和 ready。
- [x] 不删除现有 transition 状态兼容逻辑。
- [x] 错误处理继续使用 `toLayerDemoSessionErrorResponse`。

### 1.7 前端 Root 轮询

- [x] 修改 `components/layer-demo/layer-demo-workbench.tsx`。
- [x] 新增 `rootJobId` state。
- [x] 新增 `pollingStartedAt` 或使用 ref 管理轮询时长。
- [x] `generate()` 调用 create 后不再假设 rootNode 已 ready。
- [x] `generate()` 接收到 `rootJobId` 后保存。
- [x] `generate()` 接收到 placeholder session 后保存 session。
- [x] 如果响应 `ready === true` 且 rootNode.imageUrl 存在，直接 node_ready。
- [x] 如果响应 `ready === false`，进入轮询。
- [x] 轮询 URL 使用 `sessionId` + `jobId`。
- [x] 轮询间隔前期约 1500ms。
- [x] 轮询一段时间后可降到 3000ms。
- [x] job queued 时保持生成中状态。
- [x] job running 时保持生成中状态。
- [x] job progress message 优先展示在状态文案。
- [x] job ready 时更新 session。
- [x] job ready 且 node 存在时选中第一个 hotspot。
- [x] job ready 后 stage 设置为 `node_ready`。
- [x] job failed 时停止轮询。
- [x] job failed 时 stage 设置为 `error`。
- [x] job failed 时展示 job.error.message。
- [x] reset 时清空 rootJobId。
- [x] reset 时停止轮询。
- [x] 组件卸载时停止轮询。
- [x] busy 状态覆盖 root queued/running。
- [x] 生成按钮在 root job 未完成时禁用。
- [x] placeholder node 没有 imageUrl 时 Canvas 不尝试渲染坏图。

### 1.8 Drill Job 创建

- [x] 在 `layer-demo-async-workflow.ts` 实现 `createLayerDemoDrillAsync`。
- [x] drill async 入参包含 sessionId。
- [x] drill async 入参包含 parentNodeId。
- [x] drill async 入参包含 hotspotId。
- [x] drill async 入参包含 options。
- [x] drill async 读取 session。
- [x] drill async 校验 parent node 存在。
- [x] drill async 校验 hotspot 存在。
- [x] drill async 检查最大深度。
- [x] drill async 检查是否已有 cached child。
- [x] cached child 存在且未 force 时直接返回 cached。
- [x] 没有 cached child 时创建 childNodeId。
- [x] 创建 `detail_image` job。
- [x] detail job targetNodeId 指向 childNodeId。
- [x] detail job parentNodeId 指向 parentNodeId。
- [x] detail job targetHotspotId 指向 hotspotId。
- [x] parent hotspot drill.state 更新为 `queued` 或 `generating_child`。
- [x] 返回 session。
- [x] 返回 childJobId。
- [x] 返回 jobs.childJobId。
- [x] 返回 ready=false。

### 1.9 Drill Job Runner

- [x] 在 `layer-demo-async-workflow.ts` 实现 `runLayerDemoDrillJob`。
- [x] runner 开始时标记 detail job running。
- [x] runner 更新 parent hotspot drill.state 为 `generating_child`。
- [x] runner 使用 image queue。
- [x] runner 调用 `generateDrilldownNode`。
- [x] `generateDrilldownNode` 使用预先生成的 childNodeId。
- [x] 成功后写入 child node。
- [x] 成功后更新 parent childNodeIds。
- [x] 成功后 parent hotspot drill.state 设置为 `ready` 或 `generating_transition`。
- [x] 成功后标记 detail job ready。
- [x] 失败后标记 detail job failed。
- [x] 失败 code 使用 `detail_image_failed`。
- [x] 失败后 parent hotspot drill.state 设置为 `failed`。
- [x] 失败后 parent hotspot drill.error 写入错误摘要。
- [x] runner 不阻塞 route 响应。

### 1.10 `drill` 路由异步化

- [x] 修改 `app/api/layer-demo/drill/route.ts`。
- [x] 从 `next/server` 引入 `after`。
- [x] 调用 `createLayerDemoDrillAsync`。
- [x] 对非 cached 结果用 `after()` 调度 `runLayerDemoDrillJob`。
- [x] route 立即返回 job 信息。
- [x] cached child 情况仍可直接返回 childNode。
- [x] 保留 `cached` 字段。
- [x] 保留错误处理逻辑。
- [x] 不再在 route 内直接等待 child + transition + track 全链路。

### 1.11 前端 Drill 轮询

- [x] 在 `LayerDemoWorkbench` 新增 child job 轮询状态。
- [x] 点击 hotspot 后调用异步 drill route。
- [x] drill route 返回 cached child 时走现有缓存逻辑。
- [x] drill route 返回 childJobId 时开始轮询。
- [x] child job queued/running 时 stage 显示生成细节页。
- [x] child job ready 时读取 session 和 node。
- [x] child job ready 后切换 currentNodeId 到 child node。
- [x] child job failed 时展示错误。
- [x] child job failed 时停留在 parent node。
- [x] child job failed 时清理 activeTransitionId。
- [x] reset 或导航时停止 child job 轮询。
- [x] busy 状态覆盖 child job queued/running。

### 1.12 Transition Job 独立化

- [x] 新增 `createLayerDemoTransitionJob` 或合并到 drill workflow。
- [x] child ready 后根据 options.generateTransition 创建 `transition_video` job。
- [x] transition job dependsOn 包含 child job id。
- [x] transition job targetNodeId 指向 child node。
- [x] transition job targetHotspotId 指向 parent hotspot。
- [x] 实现 `runLayerDemoTransitionJob`。
- [x] transition runner 标记 job running。
- [x] transition runner 更新 hotspot drill.state 为 `generating_transition`。
- [x] transition runner 调用 `generateTransition`。
- [x] transition runner 成功后写入 transition。
- [x] transition runner 成功后标记 job ready。
- [x] transition runner 成功后 hotspot drill.transitionId 写入 transition id。
- [x] transition runner 成功后 hotspot drill.state 写入 `ready`。
- [x] transition runner 失败后标记 job failed。
- [x] transition runner 失败后 hotspot drill.state 仍可保持 `ready`。
- [x] transition runner 失败不删除 child node。
- [x] task/status 能返回 transition job 的 transition。

### 1.13 Track Job 独立化

- [x] transition ready 后根据 options.trackTransition 创建 `track_video` job。
- [x] track job dependsOn 包含 transition job id。
- [x] track job targetTransitionId 指向 transition id。
- [x] 实现 `runLayerDemoTrackJob`。
- [x] track runner 标记 job running。
- [x] track runner 调用 `trackTransition`。
- [x] track runner 成功后写入 trackSet。
- [x] track runner 成功后标记 job ready。
- [x] track runner 失败后标记 job failed。
- [x] track runner 失败不影响 transition 播放。
- [x] task/status 能返回 track job 的 trackSet。

### 1.14 响应和错误文案

- [x] root queued 文案清楚表达“任务已创建”。
- [x] root running 文案清楚表达“正在生成插画并识别热点”。
- [x] detail queued 文案清楚表达“细节页排队中”。
- [x] detail running 文案清楚表达“正在生成细节页”。
- [x] transition running 文案清楚表达“正在生成转场动画”。
- [x] track running 文案清楚表达“正在追踪动画轮廓”。
- [x] root failed 文案使用 `toLayerDemoErrorResponse` 的可展示 message。
- [x] detail failed 文案使用 `toLayerDemoDrilldownErrorResponse` 的可展示 message。
- [x] session 错误文案继续使用 `toLayerDemoSessionErrorResponse`。
- [x] 所有 catch 块不泄漏上游完整响应体。
- [x] 所有日志不泄漏 API Key。

### 1.15 配置项

- [x] 在 `.env.example` 增加 `LAYER_DEMO_IMAGE_QUEUE_TIMEOUT_MS`。
- [x] 在 `.env.example` 增加 `LAYER_DEMO_DETAIL_QUEUE_TIMEOUT_MS`。
- [x] 在 `.env.example` 增加 `LAYER_DEMO_TRANSITION_QUEUE_TIMEOUT_MS`。
- [x] 在 `.env.example` 增加 `LAYER_DEMO_TRACK_QUEUE_TIMEOUT_MS`。
- [x] 配置项有合理默认值。
- [x] 读取配置时限制最小值和最大值。
- [x] 没配置时不影响本地运行。

### 1.16 代码边界

- [x] route 层只负责解析 request。
- [x] route 层只负责调用 workflow。
- [x] route 层只负责返回 response。
- [x] route 层不直接写 job 文件。
- [x] route 层不直接执行长耗时生成。
- [x] workflow 层负责任务编排。
- [x] job-store 层只负责 job 持久化。
- [x] session-service 层继续负责 session 持久化。
- [x] layer-demo-service 继续负责页面生成，不感知 HTTP。
- [x] transition-service 继续负责转场生成，不感知 HTTP。
- [x] track-service 继续负责追踪生成，不感知 HTTP。

## 2. 验收层面 Checklist

### 2.1 Root 创建体验

- [x] 用户点击“生成”后，创建请求不会一直等待完整 AI 生成。
- [x] 创建接口能很快返回 sessionId。
- [x] 创建接口能很快返回 rootJobId。
- [x] 页面能立即进入生成中状态。
- [x] 页面不会因为 rootNode.imageUrl 为空而显示破图。
- [x] 页面能展示“正在生成”类状态。
- [x] root job 完成后页面能自动显示生成图片。
- [x] root job 完成后页面能显示 hotspots。
- [x] root job 完成后默认选中第一个 hotspot。
- [x] root job 失败后页面能显示错误。
- [x] root job 失败后用户 prompt 不丢失。
- [x] root job 失败后用户可以重新发起生成。

### 2.2 轮询体验

- [x] 前端通过多轮短请求查询状态。
- [x] 前端没有依赖单个长连接。
- [x] 轮询过程中按钮保持不可重复提交。
- [x] 轮询过程中用户可以清空当前任务。
- [x] 清空后旧轮询不会继续覆盖新状态。
- [x] 用户重新生成新任务后旧 job 不会污染新 session。
- [x] job ready 后轮询停止。
- [x] job failed 后轮询停止。
- [x] job skipped 后轮询停止。
- [x] 页面卸载后轮询停止。

### 2.3 Drill 体验

- [x] 用户点击“进入细节”后，接口不会一直等待 child + transition + track。
- [x] 页面能展示当前 hotspot 正在生成细节。
- [x] child job 完成后页面能进入 child node。
- [x] child node 能展示自己的图片。
- [x] child node 能展示自己的 hotspots。
- [x] child node 能继续被选中和查看学习内容。
- [x] child job 失败后仍停留在 parent node。
- [x] child job 失败后能展示错误原因。
- [x] child job 失败不会破坏 parent node。
- [x] 再次点击已缓存 child 的 hotspot 时可以直接复用。

### 2.4 Transition 体验

- [x] transition 是 child page 之后的增强任务。
- [x] transition 生成中不会阻塞 child page 可用。
- [x] transition ready 后可以播放转场。
- [x] transition failed 后 child page 仍可进入。
- [x] transition failed 后不会导致整体 session failed。
- [x] transition 状态能在任务状态接口中查询。
- [x] 已有 transition 缓存时可以复用。

### 2.5 Track 体验

- [x] track 是 transition 之后的增强任务。
- [x] track 生成中不会阻塞 transition 播放。
- [x] track ready 后转场 overlay 可以使用动态轮廓。
- [x] track failed 后转场仍可播放。
- [x] track failed 后可降级为无动态轮廓或静态 overlay。
- [x] track 状态能在任务状态接口中查询。

### 2.6 错误状态验收

- [x] root 失败有 job failed 记录。
- [x] root 失败有可展示中文错误。
- [x] detail 失败有 job failed 记录。
- [x] detail 失败有 parent hotspot drill.error。
- [x] transition 失败有 job failed 记录。
- [x] transition 失败不阻塞 child node。
- [x] track 失败有 job failed 记录。
- [x] track 失败不阻塞 transition。
- [x] 状态接口遇到不存在 session 返回清楚错误。
- [x] 状态接口遇到不存在 job 返回清楚错误。
- [x] 状态接口不会因为某个 job failed 返回 HTTP 500。

### 2.7 数据落盘验收

- [x] 每个 session 目录下存在 `session.json`。
- [x] 每个有任务的 session 目录下存在 `layer-demo-jobs.json`。
- [x] root job 写入 `layer-demo-jobs.json`。
- [x] detail job 写入 `layer-demo-jobs.json`。
- [x] transition job 写入 `layer-demo-jobs.json`。
- [x] track job 写入 `layer-demo-jobs.json`。
- [x] job 从 queued 到 running 会更新 updatedAt。
- [x] job 从 running 到 ready 会写入 finishedAt。
- [x] job 从 running 到 failed 会写入 finishedAt。
- [x] root ready 后 session root node 被真实 node 覆盖。
- [x] detail ready 后 session nodes 包含 child node。
- [x] transition ready 后 session transitions 包含 transition。
- [x] track ready 后 session tracks 包含 trackSet。
- [x] job 文件不保存 API Key。
- [x] session diagnostics 不保存 API Key。

### 2.8 兼容验收

- [x] `task/status` 仍支持 `transitionId`。
- [x] 老的 transition 播放轮询不被破坏。
- [x] `session/create` 仍返回 `session`。
- [x] `session/create` 仍返回 `rootNode`。
- [x] `drill` 仍返回 `cached`。
- [x] cached child 路径不需要轮询也能工作。
- [x] 没有 jobId 的状态查询仍能返回 session。
- [x] TypeScript import 路径保持项目现有风格。
- [x] 没有新增第三方依赖。
- [x] 没有引入数据库迁移。

### 2.9 推进完成度验收

- [x] MVP 1 完成后，root 创建已异步化。
- [x] MVP 1 完成后，root 状态可轮询。
- [x] MVP 1 完成后，root 成功可展示。
- [x] MVP 1 完成后，root 失败可展示。
- [x] MVP 2 完成后，detail 创建已异步化。
- [x] MVP 2 完成后，detail 状态可轮询。
- [x] MVP 2 完成后，detail 成功可进入。
- [x] MVP 2 完成后，detail 失败不破坏 parent。
- [x] MVP 3 完成后，transition 独立于 detail。
- [x] MVP 3 完成后，track 独立于 transition。
- [x] MVP 3 完成后，增强任务失败不阻断主学习路径。

## 3. 建议推进顺序

### 3.1 第一批提交

- [x] 新增类型。
- [x] 新增 job store。
- [x] 新增 async workflow root placeholder。
- [x] 新增 root runner。
- [x] 改造 `session/create`。
- [x] 改造 `task/status` 支持 jobId。

这一批提交完成后，后端已经不需要长请求创建 root。

### 3.2 第二批提交

- [x] 改造前端 root 生成流程。
- [x] 增加 root job 轮询。
- [x] 增加 root failed 展示。
- [x] 处理 reset 和组件卸载清理。

这一批提交完成后，用户能感知到 root 生成异步化。

### 3.3 第三批提交

- [x] 新增 drill async create。
- [x] 新增 detail runner。
- [x] 改造 `drill` route。
- [x] 改造前端 child job 轮询。

这一批提交完成后，进入细节不再长请求。

### 3.4 第四批提交

- [x] 新增 transition job。
- [x] 新增 transition runner。
- [x] 新增 track job。
- [x] 新增 track runner。
- [x] 前端接入 transition/track job 状态。

这一批提交完成后，完整慢链路全部任务化。

## 4. 明确不纳入本 Checklist 的内容

- [x] 不做 Redis 队列。
- [x] 不做 BullMQ。
- [x] 不新增数据库 job 表。
- [x] 不做多实例抢锁。
- [x] 不做任务取消。
- [x] 不做后台 worker 常驻进程。
- [x] 不覆盖外部模型真实效果确认流程。
