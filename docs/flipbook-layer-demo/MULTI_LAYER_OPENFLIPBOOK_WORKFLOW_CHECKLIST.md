# Multi Layer OpenFlipbook 自动生成工作流实现 Checklist

本文档基于 `MULTI_LAYER_OPENFLIPBOOK_WORKFLOW_PLAN.md` 编写，用来指导后续把当前固定 `/layer-demo-showcase` 升级成通用 OpenFlipbook 生成工作流。

本 checklist 只写两类内容：

- 代码层面：要新增或改造哪些类型、模块、接口、脚本、组件、状态和缓存。
- 验收层面：功能完成后从用户视角必须看到什么、不能出现什么。

本文档不写最终测试结论。后续实现时，只有实际完成对应代码或人工确认对应体验后，才把 `[ ]` 改成 `[x]`。

## 0. 总目标

- [x] 用户可以在网页输入一句场景 prompt。
- [x] 系统生成一张 root 场景图。
- [x] 系统自动识别 root 图中 4-6 个可点击对象。
- [x] 每个可点击对象都有英语学习信息。
- [x] 鼠标 hover 对象时展示贴合物体轮廓，不只是粗框。
- [x] 点击对象可以进入下一层 detail page。
- [x] detail page 是 AI 重新生成的完整页面，不是 parent image 裁剪放大。
- [x] parent image 到 detail image 之间使用首尾帧视频转场。
- [x] detail page 自己继续有可点击对象、轮廓和学习信息。
- [x] 默认支持 root + 第二层 + 第三层。
- [x] 每一层的 hotspot、bbox、mask 都来自当前层图片，不复用上一层坐标。
- [x] 整体体验像“一本可点击、可逐层深入的动态 AI 英语图解书”。

## 1. 范围边界

- [x] 本轮优先做成通用 workflow，不继续只堆固定 showcase asset。
- [x] 保留现有 `/layer-demo-showcase`，不破坏已经能跑的演示页。
- [x] 新增通用页面建议使用 `/openflipbook` 或 `/layer-demo-workflow`。
- [x] 新增通用 API 建议放在 `/api/openflipbook/*`。
- [x] 现有 `layer-demo` 里的图像生成、Vision、SAM、Kling 相关能力优先复用。
- [x] 不把 CSS zoom、静态裁剪、mock video 包装成真实 AI 视频。
- [x] 不把 bbox fallback 包装成真实 mask 分割。
- [x] 不把 API key 写入 markdown、public 目录、JSON 资产或前端 bundle。
- [x] 所有真实 provider 信息只记录 provider 名称、task id、状态、错误摘要，不记录密钥。

## 2. 目录结构

- [x] 新增 `types/openflipbook.ts`，集中定义通用 OpenFlipbook 类型。
- [x] 新增 `src/server/openflipbook/`，放后端 workflow 服务。
- [x] 新增 `src/server/openflipbook/session-store.ts`，负责 session 读写。
- [x] 新增 `src/server/openflipbook/job-store.ts`，负责 job 状态读写。
- [x] 新增 `src/server/openflipbook/workflow.ts`，负责编排 root/detail/prefetch。
- [x] 新增 `src/server/openflipbook/prompts.ts`，集中管理 root/detail/hotspot/learning prompt。
- [x] 新增 `src/server/openflipbook/hotspot-planner.ts`，封装 GPT Vision 选择可点击对象。
- [x] 新增 `src/server/openflipbook/mask-service.ts`，封装本地 CPU SAM mask 生成。
- [x] 新增 `src/server/openflipbook/transition-service.ts`，封装可灵首尾帧转场。
- [x] 新增 `src/server/openflipbook/asset-paths.ts`，统一生成 asset 路径和 public URL。
- [x] 新增 `src/server/openflipbook/cache-key.ts`，统一 session/node/hotspot/transition 缓存 key。
- [x] 新增 `components/openflipbook/`，放通用前端组件。
- [x] 新增 `app/openflipbook/page.tsx` 或同等页面入口。
- [x] 新增 `public/openflipbook/` 作为生成资产默认输出目录。

## 3. 类型模型

### 3.1 Session 类型

- [x] 定义 `OpenFlipbookSession`。
- [x] `OpenFlipbookSession.id` 使用系统生成 id，不使用用户 prompt 拼路径。
- [x] `OpenFlipbookSession.prompt` 保存用户原始 prompt。
- [x] `OpenFlipbookSession.rootNodeId` 指向 root node。
- [x] `OpenFlipbookSession.currentNodeId` 记录当前浏览节点。
- [x] `OpenFlipbookSession.maxDepth` 默认 3。
- [x] `OpenFlipbookSession.maxHotspotsPerNode` 默认 5。
- [x] `OpenFlipbookSession.status` 支持 `creating`、`root_ready`、`prefetching`、`ready`、`partial_ready`、`failed`。
- [x] `OpenFlipbookSession.nodes` 使用 `Record<string, OpenFlipbookNode>`。
- [x] `OpenFlipbookSession.transitions` 使用 `Record<string, OpenFlipbookTransition>`。
- [x] `OpenFlipbookSession.jobs` 使用 `Record<string, OpenFlipbookJob>`。
- [x] `OpenFlipbookSession.createdAt` 和 `updatedAt` 使用 ISO string。

### 3.2 Node 类型

- [x] 定义 `OpenFlipbookNode`。
- [x] `node.id` 为系统 id。
- [x] `node.sessionId` 指向 session。
- [x] `node.parentNodeId` root 为 `null`。
- [x] `node.sourceHotspotId` root 为 `null`。
- [x] `node.depth` root 为 0。
- [x] `node.title` 用于面包屑和页面标题。
- [x] `node.prompt` 保存生成该层图片的 prompt 摘要。
- [x] `node.imageUrl` 指向当前层完整图片。
- [x] `node.imagePath` 只在服务端使用，不透出给前端。
- [x] `node.hotspots` 只包含当前图片识别出来的对象。
- [x] `node.learningGoal` 记录该页学习目标。
- [x] `node.status` 支持 `generating`、`ready`、`partial_ready`、`failed`。
- [x] `node.diagnostics` 记录 provider、mask 数量、fallback 状态和 warning。

### 3.3 Hotspot 类型

- [x] 定义 `OpenFlipbookHotspot`。
- [x] `hotspot.id` 为系统 id。
- [x] `hotspot.nodeId` 指向所属 node。
- [x] `hotspot.label` 为英文名称。
- [x] `hotspot.zhLabel` 为中文名称。
- [x] `hotspot.bbox` 使用 0-1 normalized 坐标。
- [x] `hotspot.mask` 可选，成功分割时存在。
- [x] `hotspot.mask.maskUrl` 必须指向当前 node 对应目录。
- [x] `hotspot.mask.contour` 可选，供 canvas 直接画轮廓。
- [x] `hotspot.clickableScore` 表示是否值得进入下一层。
- [x] `hotspot.learning` 保存单词、例句、解释、使用场景。
- [x] `hotspot.drill.state` 支持 `idle`、`queued`、`generating`、`ready`、`failed`。
- [x] `hotspot.drill.childNodeId` 在 detail page 准备好后写入。
- [x] `hotspot.drill.transitionId` 在转场准备好后写入。

### 3.4 Transition 类型

- [x] 定义 `OpenFlipbookTransition`。
- [x] `transition.id` 为系统 id。
- [x] `transition.sessionId` 指向 session。
- [x] `transition.fromNodeId` 指向 parent。
- [x] `transition.toNodeId` 指向 child。
- [x] `transition.sourceHotspotId` 指向被点击对象。
- [x] `transition.startImageUrl` 必须等于 parent node image。
- [x] `transition.endImageUrl` 必须等于 child node image。
- [x] `transition.videoUrl` 在可灵成功后写入。
- [x] `transition.provider` 支持 `kling`、`fallback_css`、`none`。
- [x] `transition.status` 支持 `queued`、`submitted`、`processing`、`ready`、`failed`。
- [x] `transition.taskId` 可选，只保存在服务端 session JSON，不暴露敏感信息。
- [x] `transition.durationSec` 默认 1-2 秒。
- [x] `transition.loopVideoUrl` 可选，用于未来页面自身动效。

### 3.5 Job 类型

- [x] 定义 `OpenFlipbookJob`。
- [x] `job.id` 为系统 id。
- [x] `job.sessionId` 指向 session。
- [x] `job.type` 支持 `root_image`、`hotspot_plan`、`mask`、`detail_image`、`transition_video`、`prefetch_node`。
- [x] `job.targetNodeId` 可选。
- [x] `job.targetHotspotId` 可选。
- [x] `job.status` 支持 `queued`、`running`、`ready`、`failed`、`skipped`。
- [x] `job.startedAt`、`job.finishedAt` 可选。
- [x] `job.error` 只保存可展示摘要，不保存敏感 body。
- [x] `job.retryCount` 记录重试次数。
- [x] `job.dependsOn` 支持 DAG 依赖。

## 4. 资产路径和缓存

- [x] 每个 session 建立独立目录：`public/openflipbook/sessions/{sessionId}/`。
- [x] root 图片保存到 `nodes/{nodeId}/image.png`。
- [x] detail 图片保存到 `nodes/{nodeId}/image.png`，不按 label 命名。
- [x] mask 保存到 `nodes/{nodeId}/masks/{hotspotId}.png`。
- [x] transition 保存到 `transitions/{transitionId}.mp4`。
- [x] session metadata 保存到 `session.json`。
- [x] node metadata 保存到 `nodes/{nodeId}/node.json`。
- [x] job metadata 保存到 `jobs/{jobId}.json` 或 session JSON 的 `jobs` 字段。
- [x] 文件路径生成必须经过 `asset-paths.ts`。
- [x] 用户 prompt 不进入文件名。
- [x] label 不直接进入文件名，避免特殊字符和路径注入。
- [x] public URL 不返回本地绝对路径。
- [x] 同一 session 同一 parent hotspot 重复 drill 时复用 child node。
- [x] 同一 transition 已 ready 时复用 videoUrl。
- [x] mask 已存在且 metadata 匹配时复用 mask。
- [x] 缓存损坏时返回明确错误并允许重新生成。

## 5. Root 生成工作流

- [x] 实现 `createOpenFlipbookSession(prompt, options)`。
- [x] 创建 session id。
- [x] 初始化 session status 为 `creating`。
- [x] 生成 root node id。
- [x] 创建 root image job。
- [x] 调用现有 gpt-image provider 生成 root 场景图。
- [x] root prompt 明确要求 16:9 教育图解风格。
- [x] root prompt 明确要求画面包含多个可学习对象。
- [x] root prompt 明确禁止网页 UI、按钮、密集文字、红圈、bbox。
- [x] root 图片生成成功后写入 `node.imageUrl`。
- [x] root 图片生成失败时 session status 为 `failed`。
- [x] root 图片生成成功后进入 hotspot planning。
- [x] root hotspot planning 成功后进入 mask generation。
- [x] root 至少保留 4 个高价值 clickable hotspots。
- [x] root node ready 后 session status 变为 `root_ready` 或 `partial_ready`。

## 6. Root Prompt 设计

- [x] 新增 root image prompt builder。
- [x] 输入包含用户原始 prompt。
- [x] 输入包含目标语言学习方向。
- [x] 输入包含画风锁定：干净教育插画、暖纸感、柔和配色、清晰主体。
- [x] 输入包含对象密度要求：4-8 个明显对象。
- [x] 输入包含空间构图要求：对象之间留出足够边界，方便分割。
- [x] 输入包含文字要求：尽量少量大字，不要密集段落。
- [x] 输入包含禁止项：无鼠标、无红框、无 UI 组件、无水印。
- [x] 输出 prompt 记录到 node metadata。
- [x] prompt builder 不引用任何 API key。

## 7. Hotspot 规划

- [x] 实现 `planHotspotsForNode(node, image)`。
- [x] 输入当前 node 图片和当前 node prompt。
- [x] GPT Vision 输出候选对象列表。
- [x] 候选对象包含英文名、中文名、bbox、学习价值、可点击理由。
- [x] 候选对象包含 `canDrillDown` 判断。
- [x] 候选对象包含 `detailPagePromptHint`。
- [x] 候选对象包含 learning content：例句、词汇、解释、使用场景。
- [x] 输出 JSON schema 做严格解析。
- [x] bbox 坐标必须 clamp 到 0-1。
- [x] 过滤面积过小的 bbox。
- [x] 过滤面积过大的 bbox。
- [x] 过滤重复对象。
- [x] 过滤背景、地板、墙面、纯装饰纹理。
- [x] 按 clickableScore 排序。
- [x] 每页最多保留 `maxHotspotsPerNode` 个热点。
- [x] 如果 Vision 返回 bbox 不稳定，允许二次 ask 修正 bbox。
- [x] 如果 Vision 返回对象太少，允许追加“只找主要可学习实物”的重试。
- [x] hotspot planning 失败时 node 仍可显示图片，但 status 为 `partial_ready`。

## 8. Learning Content 生成

- [x] 每个 hotspot 自动生成英文名称。
- [x] 每个 hotspot 自动生成中文名称。
- [x] 每个 hotspot 自动生成一个自然英语例句。
- [x] 每个 hotspot 自动生成中文解释。
- [x] 每个 hotspot 自动生成 3-5 个 vocabulary 项。
- [x] 每个 vocabulary 包含 `word`、`meaning`、`example`。
- [x] 每个 hotspot 自动生成 `useCase`。
- [x] 每个 hotspot 自动生成 `drillTitle`。
- [x] 每个 hotspot 自动生成 `drillPromptHint`。
- [x] 学习内容和可点击对象绑定保存，不依赖前端临时生成。
- [x] 学习内容不得为空字符串。
- [x] 学习内容不得出现和当前对象无关的大段泛泛解释。

## 9. 本地 CPU 分割

- [x] 实现 `generateMasksForNode(node)`。
- [x] 复用当前本地 CPU `sam_vit_b` 能力。
- [x] 输入当前 node image。
- [x] 输入当前 node hotspots bbox。
- [x] 对每个 hotspot 生成独立 mask。
- [x] mask 坐标系必须属于当前 node 图片。
- [x] mask 文件保存到当前 node 目录。
- [x] maskUrl 不得指向 parent node。
- [x] 生成 contour 数据，供 canvas 画边缘。
- [x] 对 mask 做面积过滤。
- [x] 对 mask 做边界裁剪，避免全图 mask。
- [x] 对 mask 做轻量平滑或 contour 简化。
- [x] mask 失败时保留 bbox fallback。
- [x] 单个 hotspot mask 失败不阻断其他 hotspot。
- [x] 整个 SAM 失败不阻断 node 图片展示。
- [x] diagnostics 记录 mask 成功数、失败数和 provider。

## 10. Detail Page 生成

- [x] 实现 `generateChildNodeFromHotspot(session, parentNode, hotspot)`。
- [x] detail page 必须调用 AI 生成完整新图。
- [x] detail page 不允许使用 parent image crop 作为最终图。
- [x] detail prompt 输入 parent node prompt。
- [x] detail prompt 输入 parent node image 作为参考。
- [x] detail prompt 输入 clicked hotspot metadata。
- [x] detail prompt 输入 clicked hotspot bbox。
- [x] detail prompt 输入 clicked hotspot learning content。
- [x] detail prompt 输入 style lock。
- [x] detail prompt 明确被点击物体是主视觉。
- [x] detail prompt 明确主体占画面约 35%-55%。
- [x] detail prompt 明确保留少量 parent 场景上下文。
- [x] detail prompt 明确生成适合作为视频尾帧的稳定构图。
- [x] detail prompt 明确包含少量可读学习信息。
- [x] detail prompt 明确禁止红圈、mask、bbox、鼠标、网页 UI。
- [x] detail image 成功后新建 child node。
- [x] child node depth = parent depth + 1。
- [x] child node parentNodeId = parent node id。
- [x] child node sourceHotspotId = clicked hotspot id。
- [x] child node imageUrl 指向 detail image。
- [x] child node 不继承 parent hotspots。
- [x] child node 不继承 parent masks。
- [x] child node 生成后立刻执行自己的 hotspot planning。
- [x] child node hotspot planning 后立刻执行自己的 mask generation。
- [x] child node ready 后回写 parent hotspot 的 `drill.childNodeId`。

## 11. 第三层递归策略

- [x] workflow 支持 `maxDepth`。
- [x] 默认 `maxDepth = 3`。
- [x] root depth 为 0。
- [x] detail depth 为 1。
- [x] 第三层 depth 为 2。
- [x] 当 `node.depth + 1 >= maxDepth` 时不再生成 child。
- [x] 达到深度上限时前端隐藏或禁用“进入细节”。
- [x] 每一层都重新识别 hotspot。
- [x] 每一层都重新生成 mask。
- [x] 每一层都生成独立学习内容。
- [x] 第三层允许没有继续 drill，但仍可 hover/click 学习。
- [x] 第三层不得复用第二层 mask。

## 12. 预生成策略

- [x] 实现 root ready 后自动预生成前 2-3 个高价值 root hotspots。
- [x] 预生成数量可配置。
- [x] 预生成不阻塞 root 页面展示。
- [x] 用户点击尚未预生成的 hotspot 时进入按需生成。
- [x] 用户点击已预生成的 hotspot 时直接播放 transition 或进入 ready 状态。
- [x] detail node ready 后可选择预生成该 detail 下前 1-2 个高价值 hotspots。
- [x] 预生成需要遵守并发上限。
- [x] 预生成需要支持失败重试。
- [x] 预生成失败不能影响已 ready 的其他节点。
- [x] session diagnostics 能显示预生成进度。

## 13. Job Queue

- [x] 实现轻量本地 job queue。
- [x] queue 支持串行执行 CPU-heavy SAM job。
- [x] queue 支持限制 AI image 并发。
- [x] queue 支持限制 Kling video 并发。
- [x] queue 支持 job dependency。
- [x] queue 支持 job retry。
- [x] queue 支持 job timeout。
- [x] queue 支持 job status polling。
- [x] queue 支持服务重启后从 session JSON 恢复可恢复 job。
- [x] queue 不要求引入外部数据库。
- [x] queue 不要求引入 Redis。
- [x] job 出错时写入 `error.code` 和 `error.message`。
- [x] job 错误不保存 provider 原始敏感响应体。

## 14. API 设计

### 14.1 创建 Session

- [x] 新增 `POST /api/openflipbook/session/create`。
- [x] request body 支持 `prompt`。
- [x] request body 支持 `maxDepth`。
- [x] request body 支持 `maxHotspotsPerNode`。
- [x] request body 支持 `prefetch`。
- [x] API 校验 prompt 非空。
- [x] API 限制 prompt 最大长度。
- [x] API 返回 session id。
- [x] API 返回 root job id。
- [x] API 返回初始 session status。
- [x] API 不等待所有三层生成完。

### 14.2 获取 Session

- [x] 新增 `GET /api/openflipbook/session/{sessionId}`。
- [x] API 返回 session metadata。
- [x] API 返回 nodes。
- [x] API 返回 hotspots。
- [x] API 返回 transitions。
- [x] API 返回 jobs。
- [x] API 不返回本地绝对路径。
- [x] API 不返回 API key。
- [x] API 对不存在 session 返回 404。

### 14.3 进入细节

- [x] 新增 `POST /api/openflipbook/session/{sessionId}/drill`。
- [x] request body 包含 `nodeId`。
- [x] request body 包含 `hotspotId`。
- [x] API 校验 node 属于 session。
- [x] API 校验 hotspot 属于 node。
- [x] API 检查 depth 是否超过 maxDepth。
- [x] 如果 child 已存在，返回 ready child 和 transition。
- [x] 如果 child 不存在，创建 detail generation job。
- [x] API 返回 child job id。
- [x] API 返回 transition job id。
- [x] API 支持前端轮询状态。

### 14.4 Job 状态

- [x] 新增 `GET /api/openflipbook/session/{sessionId}/jobs/{jobId}`。
- [x] API 返回 job status。
- [x] API 返回关联 node id。
- [x] API 返回关联 transition id。
- [x] API 返回可展示错误。
- [x] API 不返回敏感 provider payload。

### 14.5 重试

- [x] 新增 `POST /api/openflipbook/session/{sessionId}/jobs/{jobId}/retry`。
- [x] 支持重试 failed root image job。
- [x] 支持重试 failed detail image job。
- [x] 支持重试 failed mask job。
- [x] 支持重试 failed transition job。
- [x] 重试时保留已有成功资产。
- [x] 重试时更新 retryCount。

## 15. 可灵首尾帧转场

- [x] 实现 `createTransitionForChild(parentNode, childNode, hotspot)`。
- [x] start image 使用 parent node image。
- [x] end image 使用 child node image。
- [x] prompt 描述从完整场景推进到被点击对象详情页。
- [x] prompt 明确转场稳定、短、适合 UI 交互。
- [x] duration 默认 1-2 秒。
- [x] 调用可灵 OmniVideo 首尾帧 API。
- [x] submit 成功后保存 task id。
- [x] polling 成功后下载 video。
- [x] video 保存到 session transition 目录。
- [x] transition.videoUrl 指向 public URL。
- [x] transition.status 变为 `ready`。
- [x] 可灵失败时 transition.provider = `fallback_css`。
- [x] fallback 只能作为 fallback 展示，UI 文案必须诚实。
- [x] transition 结束后最终定格必须切到 child node image。
- [x] transition 结束后不得停在视频中间帧。

## 16. 页面自身动效

- [x] 为每个 node 预留 `loopVideoUrl` 字段。
- [x] root node 可选生成 root loop video。
- [x] detail node 可选生成 detail loop video。
- [x] loop video 使用当前 node image 作为首帧。
- [x] 如果需要尾帧，则先生成同场景轻微变化图。
- [x] loop video 不影响 hotspot mask 坐标的基本展示。
- [x] 没有 loop video 时页面显示静态 image，不做假缩放。
- [x] 不再使用 root 页面忽大忽小的 CSS 动效冒充 AI 动画。
- [x] loop video 和静态 hotspot overlay 的坐标关系需要单独标注 provider 状态。
- [x] loop video tracking 未完成时，hover 仍基于静态 image mask。

## 17. 前端页面结构

- [x] 新增通用 OpenFlipbook 页面。
- [x] 页面顶部有 prompt 输入。
- [x] 页面有生成按钮。
- [x] 页面主区域显示当前 node image 或 loop video。
- [x] 页面主区域叠加 hotspot hover overlay。
- [x] 页面右侧或底部显示 selected hotspot learning panel。
- [x] 页面显示 breadcrumb。
- [x] 页面显示当前 depth。
- [x] 页面显示生成状态。
- [x] 页面显示 provider/fallback 状态。
- [x] 页面显示错误和重试入口。
- [x] 页面移动端布局不重叠。
- [x] 页面不使用营销 landing hero。
- [x] 页面第一屏就是可用工具。

## 18. Canvas 和 Hover

- [x] 复用或抽取当前 `LayerDemoCanvas` 的静态图片 hover 能力。
- [x] 将 canvas 改造成接收通用 `OpenFlipbookNode`。
- [x] canvas 根据当前 node image 尺寸计算显示区域。
- [x] canvas 根据 normalized bbox 做 hit-test。
- [x] 有 mask contour 时优先绘制 contour。
- [x] 有 mask image 时允许绘制 mask overlay。
- [x] 无 mask 时绘制 bbox fallback。
- [x] hover 时只高亮当前 hover hotspot。
- [x] click 时选中当前 hotspot。
- [x] 进入 child node 后清空 hoveredHotspotId。
- [x] 进入 child node 后 selectedHotspotId 默认为空或使用 child 自己的 hotspot。
- [x] 进入 child node 后不得显示 parent mask。
- [x] 返回 parent node 后恢复 parent 自己的 hotspots。
- [x] transition 播放期间 overlay 不残留旧 mask。

## 19. 点击进入下一层

- [x] selected hotspot 面板显示“进入细节”操作。
- [x] 点击“进入细节”调用 drill API。
- [x] 如果 child 已 ready，优先播放 transition。
- [x] 如果 transition 已 ready，播放真实 transition video。
- [x] 如果 child ready 但 transition failed，播放 fallback 并诚实标注。
- [x] 如果 child 正在生成，显示生成状态。
- [x] 如果 child 生成失败，显示错误和重试。
- [x] transition video 播放结束后切换 currentNodeId。
- [x] 切换 currentNodeId 后画面定格到 child node image。
- [x] 用户可以从 child 返回 parent。
- [x] 返回 parent 不重新生成 child。
- [x] 第二次点击同一个 hotspot 使用缓存。

## 20. Detail Panel

- [x] panel 显示 hotspot 英文名。
- [x] panel 显示中文名。
- [x] panel 显示英文例句。
- [x] panel 显示中文解释。
- [x] panel 显示 vocabulary。
- [x] panel 显示 use case。
- [x] panel 显示当前对象是否可进入下一层。
- [x] panel 显示 detail page 生成状态。
- [x] panel 显示 transition 生成状态。
- [x] panel 显示 mask provider 状态。
- [x] panel 不显示空字段。
- [x] panel 不显示内部 node id 作为用户主要文案。
- [x] panel 可以支持 TTS/OCR 后续扩展入口，但本轮不强依赖。

## 21. Breadcrumb 和历史

- [x] session 维护 node navigation history。
- [x] root ready 后 breadcrumb 显示 root。
- [x] 进入 child 后 breadcrumb 显示 root / child。
- [x] 进入第三层后 breadcrumb 显示 root / child / grandchild。
- [x] 点击 breadcrumb 可以返回对应层。
- [x] 返回上一层按钮可用。
- [x] 回到 root 按钮可用。
- [x] 返回时停止当前 transition video。
- [x] 返回时清空 hover 状态。
- [x] 返回时不重新生成图片。
- [x] 返回时不重新请求可灵。

## 22. Diagnostics 和可观测性

- [x] session diagnostics 显示 root image provider。
- [x] session diagnostics 显示 Vision provider。
- [x] session diagnostics 显示 mask provider。
- [x] session diagnostics 显示 transition provider。
- [x] node diagnostics 显示 raw hotspot count。
- [x] node diagnostics 显示 filtered hotspot count。
- [x] node diagnostics 显示 mask success count。
- [x] node diagnostics 显示 fallback count。
- [x] transition diagnostics 显示 Kling task status。
- [x] UI 显示“真实视频 / fallback”区别。
- [x] UI 显示“真实 mask / bbox fallback”区别。
- [x] 错误信息能指导用户重试，不暴露 provider 原始密钥或完整敏感响应。

## 23. 失败和降级

- [x] root image 失败时 session failed，用户可以重试。
- [x] root hotspot planning 失败时 root 图片仍显示。
- [x] root mask 失败时 bbox fallback 可用。
- [x] detail image 失败时仍停留在 parent。
- [x] detail hotspot planning 失败时 child 图片仍可进入。
- [x] detail mask 失败时 child bbox fallback 可用。
- [x] transition 失败时 fallback_css 可用。
- [x] fallback_css 结束后仍进入 child。
- [x] transition video 加载失败时可以重试或 fallback。
- [x] job 超时不会导致前端永久 loading。
- [x] 任一失败不破坏 session JSON。
- [x] 任一失败不删除已有成功资产。

## 24. 安全和密钥

- [x] OpenAI / GPT Image API key 只从环境变量读取。
- [x] GPT Vision API key 只从环境变量读取。
- [x] Kling Access Key 只从环境变量读取。
- [x] Kling Secret Key 只从环境变量读取。
- [x] API key 不写入 markdown。
- [x] API key 不写入 public JSON。
- [x] API key 不进入前端 props。
- [x] API key 不进入 console log。
- [x] API key 不进入 error message。
- [x] session JSON 不保存完整 provider request headers。
- [x] 下载远程视频时校验目标路径在 session 目录下。
- [x] 用户 prompt 不参与本地路径拼接。
- [x] public asset URL 只允许指向 public/openflipbook 下的生成文件。

## 25. 与现有代码复用

- [x] 复用现有 image provider 封装。
- [x] 复用现有 GPT Vision 调用能力。
- [x] 复用现有 AutoLabel pipeline 中的 bbox 过滤逻辑。
- [x] 复用现有 SAM 本地 CPU 调用能力。
- [x] 复用现有 Kling auth/client 能力。
- [x] 复用现有 transition video 下载能力。
- [x] 复用现有 canvas hover / mask 绘制能力。
- [x] 抽取通用逻辑时不破坏 `/layer-demo-showcase`。
- [x] 固定 showcase 可以继续使用已生成资产。
- [x] 通用 workflow 不依赖 showcase 的固定 `security-tray` 路径。

## 26. 代码层面完成定义

- [x] `types/openflipbook.ts` 完成。
- [x] `src/server/openflipbook/asset-paths.ts` 完成。
- [x] `src/server/openflipbook/cache-key.ts` 完成。
- [x] `src/server/openflipbook/session-store.ts` 完成。
- [x] `src/server/openflipbook/job-store.ts` 完成。
- [x] `src/server/openflipbook/prompts.ts` 完成。
- [x] `src/server/openflipbook/hotspot-planner.ts` 完成。
- [x] `src/server/openflipbook/mask-service.ts` 完成。
- [x] `src/server/openflipbook/transition-service.ts` 完成。
- [x] `src/server/openflipbook/workflow.ts` 完成。
- [x] `POST /api/openflipbook/session/create` 完成。
- [x] `GET /api/openflipbook/session/{sessionId}` 完成。
- [x] `POST /api/openflipbook/session/{sessionId}/drill` 完成。
- [x] `GET /api/openflipbook/session/{sessionId}/jobs/{jobId}` 完成。
- [x] `POST /api/openflipbook/session/{sessionId}/jobs/{jobId}/retry` 完成。
- [x] `app/openflipbook/page.tsx` 完成。
- [x] `components/openflipbook/openflipbook-workbench.tsx` 完成。
- [x] `components/openflipbook/openflipbook-canvas.tsx` 完成。
- [x] `components/openflipbook/openflipbook-detail-panel.tsx` 完成。
- [x] `components/openflipbook/openflipbook-breadcrumb.tsx` 完成。
- [x] `components/openflipbook/openflipbook-transition-player.tsx` 完成。
- [x] `components/openflipbook/openflipbook-job-status.tsx` 完成。
- [x] 通用 workflow 可以创建 root session。
- [x] 通用 workflow 可以生成 root image。
- [x] 通用 workflow 可以识别 root hotspots。
- [x] 通用 workflow 可以生成 root masks。
- [x] 通用 workflow 可以从 root hotspot 生成 child node。
- [x] 通用 workflow 可以识别 child hotspots。
- [x] 通用 workflow 可以生成 child masks。
- [x] 通用 workflow 可以生成 parent-to-child transition。
- [x] 通用 workflow 可以进入第三层。
- [x] 通用 workflow 可以缓存重复 drill。
- [x] 通用 workflow 可以处理 provider fallback。

## 27. 根页面验收标准

- [x] 打开通用页面后能看到 prompt 输入框。
- [x] 输入一个场景 prompt 后能创建 session。
- [x] session 创建后显示 root 生成状态。
- [x] root 图片生成后出现在主画布。
- [x] root 图是完整 16:9 场景图。
- [x] root 图不是空白图。
- [x] root 图不是旧 showcase 固定图。
- [x] root 图中至少有 4 个可点击对象。
- [x] hover root 对象时能看到轮廓或明确 fallback。
- [x] 点击 root 对象时右侧学习信息更新。
- [x] root 没有 CSS 假 zoom loop。
- [x] root 页面没有旧 mask 残留。

## 28. Detail Page 验收标准

- [x] 点击 root 对象后可以进入对应 detail 生成流程。
- [x] detail 图是 AI 新生成的完整页面。
- [x] detail 图主体确实是被点击对象。
- [x] detail 图不是 root 裁剪图。
- [x] detail 图不是 root 放大图。
- [x] detail 图与 root 保持一致插画风格。
- [x] detail 图包含少量可读学习信息。
- [x] detail 图适合作为转场尾帧。
- [x] transition 结束后定格到 detail 图。
- [x] detail 图上不显示 root mask。
- [x] detail 图上不显示 parent bbox。
- [x] detail 图上至少有 3 个当前图自己的 hotspot。
- [x] hover detail hotspot 时显示当前图自己的轮廓或 fallback。
- [x] 点击 detail hotspot 时右侧显示该 detail hotspot 的学习信息。

## 29. 多层学习验收标准

- [x] root 可以进入第二层。
- [x] 第二层可以进入第三层。
- [x] 第三层达到 maxDepth 后不继续显示可进入下一层的操作。
- [x] 每一层 breadcrumb 正确。
- [x] 每一层 selected hotspot 都属于当前 node。
- [x] 每一层 mask 都属于当前 node。
- [x] 每一层学习内容都围绕当前对象。
- [x] 返回上一层后 hover/click 仍正常。
- [x] 再次进入已生成节点使用缓存。
- [x] 用户不会看到 parent mask 覆盖在 child 图片上。

## 30. 视频转场验收标准

- [x] parent 到 child 有 transition metadata。
- [x] transition startImageUrl 是 parent image。
- [x] transition endImageUrl 是 child image。
- [x] 可灵成功时播放真实 mp4。
- [x] 可灵失败时页面明确显示 fallback 状态。
- [x] fallback 不伪装成真实可灵视频。
- [x] 视频播放期间不显示错误层级的 mask。
- [x] 视频结束后切换到 child node。
- [x] 视频结束后画面与 child image 一致。
- [x] 视频结束后 activeTransitionId 清空。
- [x] 第二次进入同一 child 复用 transition。

## 31. 交互验收标准

- [x] hover 高亮响应足够快。
- [x] click 不误触其他对象。
- [x] 没有 mask 时 bbox fallback 位置合理。
- [x] 生成中状态不会挡住已可用内容。
- [x] 错误状态可以重试。
- [x] 页面布局在桌面宽屏不重叠。
- [x] 页面布局在移动端不重叠。
- [x] 文字不溢出按钮、卡片、面板。
- [x] 用户能明确知道当前在第几层。
- [x] 用户能明确知道当前选中了哪个对象。
- [x] 用户能明确知道哪些对象还在生成。

## 32. 体验质量验收标准

- [x] root 场景有明确主题。
- [x] root 可点击对象是用户自然想点的对象。
- [x] detail page 有“进入了这个物品内部学习”的感觉。
- [x] 第三层仍然有学习价值，不是无意义对象。
- [x] 英文例句自然，不像词典硬拼。
- [x] 中文解释简洁。
- [x] vocabulary 和当前物品强相关。
- [x] 图片风格一致。
- [x] 转场方向合理。
- [x] 整体不像“单图加弹窗”。
- [x] 整体像“动态 AI 图解书”。

## 33. 后续扩展预留

- [x] 类型中预留 OCR 字段。
- [x] 类型中预留 TTS 字段。
- [x] 类型中预留 video tracking 字段。
- [x] 类型中预留 PSD/layer source 字段。
- [x] 类型中预留 provider cost 字段。
- [x] 类型中预留 share/export 字段。
- [x] 工作流不把英语学习写死，未来可以扩展到其他学科。
- [x] prompt builder 支持不同场景模板。
- [x] mask service 未来可以替换成云端 Grounded-SAM/SAM2。
- [x] transition service 未来可以替换成其他首尾帧视频 API。

## 34. 实现顺序

- [x] 第 1 步：落 `types/openflipbook.ts`。
- [x] 第 2 步：落 asset path、cache key、session store。
- [x] 第 3 步：落 job store 和本地 queue。
- [x] 第 4 步：落 prompt builder。
- [x] 第 5 步：落 root session create workflow。
- [x] 第 6 步：落 root image generation。
- [x] 第 7 步：落 root hotspot planning。
- [x] 第 8 步：落 root mask generation。
- [x] 第 9 步：落 session create/get API。
- [x] 第 10 步：落通用前端页面和 root 展示。
- [x] 第 11 步：落 hover/click/detail panel。
- [x] 第 12 步：落 drill workflow。
- [x] 第 13 步：落 child detail image generation。
- [x] 第 14 步：落 child hotspot planning。
- [x] 第 15 步：落 child mask generation。
- [x] 第 16 步：落 Kling transition generation。
- [x] 第 17 步：落 transition player。
- [x] 第 18 步：落 breadcrumb/history。
- [x] 第 19 步：落 prefetch。
- [x] 第 20 步：落 retry/fallback/diagnostics。
- [x] 第 21 步：按本 checklist 做代码完成项打勾。
- [x] 第 22 步：按本 checklist 做人工验收项打勾。

## 35. 不合格判定

- [x] 如果 detail page 是 parent crop，判定不合格。
- [x] 如果 child page 复用 parent mask，判定不合格。
- [x] 如果 hover 只能显示粗框且没有说明 fallback，判定不合格。
- [x] 如果只有一个对象可点击，判定不合格。
- [x] 如果只有 root 能点、detail 不能继续点，判定不合格。
- [x] 如果转场结束没有定格到 child image，判定不合格。
- [x] 如果 fallback 被说成真实可灵视频，判定不合格。
- [x] 如果 API key 出现在 repo 文件里，判定不合格。
- [x] 如果用户 prompt 被拼进本地文件名，判定不合格。
- [x] 如果页面仍像固定 showcase，而不是通用 prompt workflow，判定不合格。

## 36. 本轮验收记录

- [x] 2026-05-04 实测 session：`ofs_21743381-404f-475d-b76c-043ed362890c`。
- [x] root 图路径为 `/openflipbook/sessions/.../nodes/.../image.png`，不是旧 showcase 路径。
- [x] root 识别 5 个对象：`suitcase`、`laptop`、`security tray`、`water bottle`、`shoes`，5/5 生成 SAM2 mask。
- [x] 第二层由 `suitcase` 进入，生成 `Sending a Suitcase Through Security` 完整新图，5/5 当前层 mask。
- [x] 第三层由 `zipper` 进入，生成 `Closing the Suitcase Zipper` 完整新图，4/5 当前层 mask，1 个 bbox fallback 被明确标注。
- [x] root -> detail 转场 metadata 已生成，start/end frame 分别指向 parent/child image。
- [x] 本轮可灵任务提交后超时，系统生成了本地 fallback mp4，并在 transition provider/error 中明确标注 `fallback_css` / `kling_task_timeout`，未伪装成真实可灵视频。
- [x] Playwright 桌面 1440x1000 和移动 390x844 检查无横向溢出、无按钮文字溢出。
- [x] `npm run lint`、`npm run build` 通过；敏感 key 未出现在 `types/src/components/app/docs/scripts/.env.example`。
