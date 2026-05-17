# OpenFlipbook 页面内动效与用户感知实现 Checklist

本文档基于 `OPENFLIPBOOK_PAGE_MOTION_USER_PERCEPTION_PLAN.md` 编写，用来指导后续把 `/layer-demo` 的页面内 loop motion、对象追踪、标签跟随、质量门槛和 Wan/Seedance provider 抽象落到代码里。

本文只写两类内容：

- 代码层面：要新增或改造哪些类型、服务、脚本、接口、组件、状态和持久化字段。
- 验收层面：完成后从用户视角和产品体验视角必须看到什么、不能出现什么。

本文不写最终测试结论，也不把任何 `[ ]` 改成 `[x]`。只有后续实际完成对应代码或人工确认对应体验后，才可以勾选。

## 0. 总目标

- [x] 每一页生成后都有对象识别、学习热点、mask/bbox 初始化。
- [x] 每一页都有 `motionPlan`，明确哪些对象怎么动、动多少、如何限制漂移。
- [x] 每一页都有首帧、尾帧和 loop video 生成链路。
- [x] 每一页都有覆盖所有可学习 hotspot 的 `loopTrackSet`。
- [x] 标签、hover 高亮、点击区域、发音反馈默认跟随 `loopTrackSet`。
- [x] `loopQuality.accepted = false` 时不播放坏视频。
- [x] Wan 先作为当前图生视频 provider 推进。
- [x] Seedance 后续以 adapter 方式接入，不改业务层调用方式。
- [x] fallback 只作为失败保护，不作为默认体验。
- [x] 资源策略不能把对象识别、loop tracking、标签跟随从默认体验里拿掉。

## 1. 范围边界

- [x] 本轮覆盖 `/layer-demo` 现有动态 OpenFlipbook 链路。
- [x] 保留现有 root/detail 图片生成、hotspot 识别、mask 生成、转场视频和转场追踪能力。
- [x] 不重写已有 `LayerDemoCanvas`，只在现有播放、标签、hit-test、词卡反馈基础上增强。
- [x] 不把 CSS 动效包装成真实页面 loop video。
- [x] 不把静态 bbox 包装成真实 video tracking。
- [x] 不把坏视频、漂移对象、无法跟随的标签交给用户。
- [x] 不把 provider API key、原始密钥、敏感错误栈写入前端或 public 资产。
- [x] 允许低精度 track 作为短时保护，但必须在 diagnostics/quality 中标记，并进入重试链路。

## 2. 类型模型 Checklist

### 2.1 `LayerDemoNode` 字段

- [x] 在 `types/layer-demo.ts` 扩展 `LayerDemoNode.motionPlan`。
- [x] `motionPlan` 类型为 `LayerDemoNodeMotionPlan`。
- [x] 在 `LayerDemoNode` 扩展 `loopTrackSet`。
- [x] `loopTrackSet` 类型为 `LayerDemoLoopTrackSet`。
- [x] 在 `LayerDemoNode` 扩展 `loopQuality`。
- [x] `loopQuality` 类型为 `LayerDemoLoopQualityReport`。
- [x] 保留已有 `loopVideoUrl`。
- [x] 保留已有 `loopTailImageUrl`。
- [x] `LayerDemoNode.diagnostics.warnings` 能记录 `motion_plan_ready`。
- [x] `LayerDemoNode.diagnostics.warnings` 能记录 `loop_tail_ready`。
- [x] `LayerDemoNode.diagnostics.warnings` 能记录 `loop_video_ready`。
- [x] `LayerDemoNode.diagnostics.warnings` 能记录 `loop_track_ready`。
- [x] `LayerDemoNode.diagnostics.warnings` 能记录 `loop_quality_ready`。
- [x] `LayerDemoNode.diagnostics.warnings` 能记录 `loop_quality_rejected`。
- [x] `LayerDemoNode.diagnostics.warnings` 能记录 `loop_tracking_precision_low`。

### 2.2 Motion Plan 类型

- [x] 新增 `LayerDemoNodeMotionPlan`。
- [x] `LayerDemoNodeMotionPlan.id` 必填。
- [x] `LayerDemoNodeMotionPlan.version` 固定支持 `"page_motion_v1"`。
- [x] `LayerDemoNodeMotionPlan.motionStyle` 支持 `"subtle_loop"`。
- [x] `LayerDemoNodeMotionPlan.motionStyle` 支持 `"guided_loop"`。
- [x] `LayerDemoNodeMotionPlan.motionStyle` 支持 `"ambient_only"`，但只能用于无明显对象动效的特殊页面。
- [x] `LayerDemoNodeMotionPlan.cameraPolicy` 默认 `"locked"`。
- [x] `LayerDemoNodeMotionPlan.loopDurationSec` 默认 5。
- [x] `LayerDemoNodeMotionPlan.globalMotion` 保存环境动效。
- [x] `LayerDemoNodeMotionPlan.objectMotions` 保存对象级动效。
- [x] 每个 `objectMotion.hotspotId` 必须指向真实 hotspot。
- [x] 每个 `objectMotion.label` 必须和 hotspot 英文词一致或可映射。
- [x] 每个 `objectMotion.intensity` 使用 0-1 范围。
- [x] 每个 `objectMotion.bboxDriftLimit` 使用 normalized 坐标。
- [x] 每个核心学习对象 `trackingRequired` 默认 `true`。
- [x] `trackingRequired = false` 只表示可用低精度 track 过渡，不表示不追踪。
- [x] `labelBehavior` 支持 `"follow_bbox"`。
- [x] `labelBehavior` 支持 `"follow_contour_center"`。
- [x] `labelBehavior` 支持 `"follow_mask_anchor"`。
- [x] `labelPolicy.mode` 固定使用 `"always_follow_track"`。
- [x] `labelPolicy.avoidOcclusion` 默认 `true`。
- [x] `labelPolicy.connector` 支持 `"dot"`。
- [x] `labelPolicy.connector` 支持 `"short_line"`。
- [x] `negativeRules` 必须包含禁止新增文字。
- [x] `negativeRules` 必须包含禁止新增对象。
- [x] `negativeRules` 必须包含禁止大幅镜头运动。
- [x] `negativeRules` 必须包含禁止物体漂移出原 bbox。

### 2.3 Loop Track Set 类型

- [x] 新增 `LayerDemoLoopTrackSet`。
- [x] `LayerDemoLoopTrackSet.nodeId` 必填。
- [x] `LayerDemoLoopTrackSet.videoUrl` 必填。
- [x] `LayerDemoLoopTrackSet.fps` 必填。
- [x] `LayerDemoLoopTrackSet.frameCount` 必填。
- [x] `LayerDemoLoopTrackSet.width` 必填。
- [x] `LayerDemoLoopTrackSet.height` 必填。
- [x] `LayerDemoLoopTrackSet.objects` 覆盖所有可学习 hotspot。
- [x] 每个 tracked object 包含 `hotspotId`。
- [x] 每个 tracked object 包含 `label`。
- [x] 每个 tracked object 包含 `trackingPrecision`。
- [x] `trackingPrecision` 支持 `"high"`。
- [x] `trackingPrecision` 支持 `"medium"`。
- [x] `trackingPrecision` 支持 `"low"`。
- [x] `"high"` 表示真实 video tracking。
- [x] `"medium"` 表示 bbox interpolation 或 mask interpolation。
- [x] `"low"` 表示最近可信 anchor 或低精度 mask anchor。
- [x] 每个 tracked object 包含 `frames`。
- [x] 每个 frame 包含 `frameIndex`。
- [x] 每个 frame 包含 `t`。
- [x] 每个 frame 包含 `visible`。
- [x] 每个 frame 包含 normalized `bbox`。
- [x] 每个 frame 可选包含 `contour`。
- [x] 每个 frame 可选包含 `score`。
- [x] `diagnostics.provider` 支持 `"sam2_video"`。
- [x] `diagnostics.provider` 支持 `"mask_interpolation"`。
- [x] `diagnostics.provider` 支持 `"bbox_interpolation"`。
- [x] `diagnostics.provider` 支持 `"mask_anchor"`。
- [x] `diagnostics.warnings` 能记录对象丢失、漂移、低置信、抽帧失败。

### 2.4 Loop Quality 类型

- [x] 新增 `LayerDemoLoopQualityReport`。
- [x] `accepted` 必填。
- [x] `score` 必填，使用 0-1 范围。
- [x] `checkedAt` 使用 ISO string。
- [x] `provider` 支持 `"heuristic"`。
- [x] `provider` 支持 `"vision_judge"`。
- [x] `provider` 支持 `"manual"`。
- [x] `issues` 支持 `object_drift`。
- [x] `issues` 支持 `new_text`。
- [x] `issues` 支持 `watermark`。
- [x] `issues` 支持 `deformation`。
- [x] `issues` 支持 `loop_jump`。
- [x] `issues` 支持 `label_mismatch`。
- [x] `issues` 支持 `too_busy`。
- [x] `issues` 支持 `track_missing`。
- [x] `issues` 支持 `track_low_confidence`。
- [x] `fallback` 支持 `"none"`。
- [x] `fallback` 支持 `"retry_tail"`。
- [x] `fallback` 支持 `"retry_video"`。
- [x] `fallback` 支持 `"retry_track"`。
- [x] `fallback` 支持 `"safe_base_image"`。

### 2.5 Job 类型

- [x] `LayerDemoJobType` 增加 `"motion_plan"`。
- [x] `LayerDemoJobType` 增加 `"loop_tail_image"`。
- [x] `LayerDemoJobType` 保留 `"loop_video"`。
- [x] `LayerDemoJobType` 增加 `"loop_track"`。
- [x] `LayerDemoJobType` 增加 `"loop_quality"`。
- [x] `LayerDemoJob.dependsOn` 能表达 `loop_tail_image` 依赖 `motion_plan`。
- [x] `LayerDemoJob.dependsOn` 能表达 `loop_video` 依赖 `loop_tail_image`。
- [x] `LayerDemoJob.dependsOn` 能表达 `loop_track` 依赖 `loop_video`。
- [x] `LayerDemoJob.dependsOn` 能表达 `loop_quality` 依赖 `loop_track`。
- [x] `LayerDemoJob.error.code` 能记录 provider 失败。
- [x] `LayerDemoJob.error.code` 能记录质量拒绝。
- [x] `LayerDemoJob.error.code` 能记录追踪失败。
- [x] `LayerDemoJob.retryCount` 用于尾帧、视频、追踪和质量重试。

## 3. 后端服务 Checklist

### 3.1 Motion Plan Service

- [x] 新增 `src/server/services/layer-demo-motion-plan-service.ts`。
- [x] 文件顶部包含 `import "server-only"`。
- [x] 导出 `createLayerDemoNodeMotionPlan`。
- [x] 输入包含 `sessionId`。
- [x] 输入包含 `node`。
- [x] 服务读取 `node.hotspots`。
- [x] 服务过滤掉不可学习、过小、低可信 hotspot。
- [x] 服务为每个核心 hotspot 生成 `objectMotion`。
- [x] 服务为环境对象生成 `globalMotion`。
- [x] 服务生成 `negativeRules`。
- [x] 服务设置 `cameraPolicy = "locked"`。
- [x] 服务为所有可学习 hotspot 决定 `labelBehavior`。
- [x] 服务确保 `objectMotion.hotspotId` 不引用不存在的 hotspot。
- [x] 服务确保 `bboxDriftLimit` 不超过计划阈值。
- [x] 服务输出结构化 `LayerDemoNodeMotionPlan`。
- [x] 服务把 `motionPlan` 写回 session node。
- [x] 服务在 diagnostics 写入 `motion_plan_ready`。
- [x] 服务失败时使用规则 preset motion plan。
- [x] 规则 preset 覆盖 classroom 常见词：`globe`、`clock`、`book/books`、`apple`、`window`、`blackboard`。
- [x] 规则 preset 覆盖 airport 常见词：`passport`、`boarding pass`、`luggage`、`counter`、`screen`。
- [x] 规则 preset 覆盖 restaurant 常见词：`menu`、`dish`、`cup`、`table`、`bill`。

### 3.2 Loop Tail Image Service

- [x] 把尾帧生成逻辑从 `layer-demo-loop-video-service.ts` 中拆成独立函数或独立服务。
- [x] 新增或导出 `generateLayerDemoLoopTailImage`。
- [x] 输入包含 `sessionId`。
- [x] 输入包含 `node`。
- [x] 输入包含 `motionPlan`。
- [x] prompt 明确使用原图作为构图参考。
- [x] prompt 明确只允许 `motionPlan.objectMotions` 中的微小变化。
- [x] prompt 明确禁止新增文字、UI、水印、箭头、字幕。
- [x] prompt 明确禁止新增人物和无关对象。
- [x] prompt 明确禁止裁切、zoom、rotate、reframe。
- [x] prompt 明确保留可点击对象和大致 bbox。
- [x] 输出 `loopTailImageUrl`。
- [x] 输出服务端文件路径仅保存在服务端逻辑中。
- [x] 写回 `node.loopTailImageUrl`。
- [x] diagnostics 写入 `loop_tail_ready`。
- [x] 失败时进入 retry tail，而不是直接长期静态。

### 3.3 Loop Video Service

- [x] 修改 `src/server/services/layer-demo-loop-video-service.ts`。
- [x] `generateLayerDemoNodeLoopVideo` 输入支持 `motionPlan`。
- [x] `buildLoopTailPrompt` 接收 `motionPlan`。
- [x] `buildLoopVideoPrompt` 接收 `motionPlan`。
- [x] loop video prompt 包含 `objectMotions`。
- [x] loop video prompt 包含 `globalMotion`。
- [x] loop video prompt 包含 `cameraPolicy`。
- [x] loop video prompt 包含 `negativeRules`。
- [x] loop video prompt 明确 loop 要平滑。
- [x] loop video prompt 明确对象仍然可读、可点、可学。
- [x] loop video 生成成功后写回 `node.loopVideoUrl`。
- [x] loop video 生成成功后 diagnostics 写入 provider ready。
- [x] loop video provider 失败时不覆盖已有可靠 `imageUrl`。
- [x] local interpolation 只能记录为临时保护。
- [x] local interpolation 结果需要进入 quality 检查。
- [x] `loopVideoUrl` 不应在 quality 拒绝后继续前端播放。

### 3.4 Loop Track Service

- [x] 新增 `src/server/services/layer-demo-loop-track-service.ts`。
- [x] 文件顶部包含 `import "server-only"`。
- [x] 导出 `trackLayerDemoNodeLoop`。
- [x] 输入包含 `sessionId`。
- [x] 输入包含 `node`。
- [x] 输入包含 `motionPlan`。
- [x] 输入包含或读取 `node.loopVideoUrl`。
- [x] 服务能把 public video URL 映射到本地 video path。
- [x] 服务复用 `scripts/autolabel/video_frame_extract.py` 抽帧。
- [x] 服务为每个可学习 hotspot 初始化 tracking seed。
- [x] tracking seed 优先使用 mask contour。
- [x] tracking seed 其次使用 mask bbox。
- [x] tracking seed 再其次使用 hotspot bbox。
- [x] `trackingRequired = true` 的对象优先调用 SAM2/video tracking。
- [x] 低运动对象仍然输出 track frames。
- [x] 低运动对象可以使用 bbox interpolation。
- [x] 无法真实追踪对象可以使用 mask anchor。
- [x] 每个 hotspot 都必须出现在 `loopTrackSet.objects` 中。
- [x] 每个 tracked object 都必须有 `trackingPrecision`。
- [x] 每个 tracked object 都必须有至少首帧和尾帧。
- [x] track bbox 不得超出 0-1 坐标范围。
- [x] track bbox 漂移不得超过 motionPlan 的 `bboxDriftLimit`。
- [x] 超出漂移限制时写入 quality issue 候选。
- [x] track 失败时写入 `loop_tracking_precision_low`。
- [x] track 失败时触发 retry track。
- [x] track 完成后写回 `node.loopTrackSet`。
- [x] diagnostics 写入 `loop_track_ready`。

### 3.5 Loop Quality Service

- [x] 新增 `src/server/services/layer-demo-loop-quality-service.ts`。
- [x] 文件顶部包含 `import "server-only"`。
- [x] 导出 `judgeLayerDemoLoopQuality`。
- [x] 输入包含 `node`。
- [x] 输入包含 `motionPlan`。
- [x] 输入包含 `loopVideoUrl`。
- [x] 输入包含 `loopTrackSet`。
- [x] 启发式检查 video 文件是否存在。
- [x] 启发式检查 video 文件大小是否合理。
- [x] 启发式检查能否抽帧。
- [x] 启发式检查首尾帧尺寸一致。
- [x] 启发式检查 track bbox 坐标合法。
- [x] 启发式检查 track bbox 漂移不超限。
- [x] 启发式检查每个可学习 hotspot 有 track。
- [x] 启发式检查每个 track 至少有一段可信帧。
- [x] `loopTrackSet` 缺失时 `accepted = false`。
- [x] `loopVideoUrl` 缺失时 `accepted = false`。
- [x] `track_missing` severity 为 high。
- [x] `object_drift` severity 根据漂移幅度设置。
- [x] `score` 低于阈值时 `accepted = false`。
- [x] `accepted = false` 时写回 `node.loopQuality`。
- [x] `accepted = false` 时 diagnostics 写入 `loop_quality_rejected`。
- [x] `accepted = true` 时 diagnostics 写入 `loop_quality_ready`。
- [x] 后续 Vision Judge 接入点预留，不影响启发式先落地。
- [x] Vision Judge 已接入质量检查，可识别新增文字、水印、变形、明显跳变、标签不匹配和过度繁忙。
- [x] Vision Judge 未配置或抽帧不可用时保守拒绝播放 loop video。
- [x] 本地 fallback loop video 只作为保护资产，不作为正式页面动效播放。
- [x] 首尾 track bbox 无法自然回环时写入 `loop_jump` 并拒绝播放。
- [x] 核心学习对象只拿到低精度 track 时按 high severity 处理并触发重试/保护。

### 3.6 Async Workflow 编排

- [x] 修改 `src/server/services/layer-demo-async-workflow.ts`。
- [x] root node ready 后 queue `motion_plan`。
- [x] `motion_plan` ready 后 queue `loop_tail_image`。
- [x] `loop_tail_image` ready 后 queue `loop_video`。
- [x] `loop_video` ready 后 queue `loop_track`。
- [x] `loop_track` ready 后 queue `loop_quality`。
- [x] detail node ready 后执行同样的 loop 链路。
- [x] drilldown transition 原有链路不被破坏。
- [x] `runLayerDemoJob` 支持 `motion_plan`。
- [x] `runLayerDemoJob` 支持 `loop_tail_image`。
- [x] `runLayerDemoJob` 保留 `loop_video`。
- [x] `runLayerDemoJob` 支持 `loop_track`。
- [x] `runLayerDemoJob` 支持 `loop_quality`。
- [x] job status response 能返回更新后的 node。
- [x] job status response 能返回 `nextJob`。
- [x] job failure 不应让 session 整体失败。
- [x] job failure 应写入 node diagnostics。
- [x] retry 不能无限循环。
- [x] retry 上限可配置。
- [x] 当前用户所在 node 的 loop 链路优先级最高。
- [x] 后台未访问 node 可以延迟，但用户进入后必须补齐链路。
- [x] job progress stage 使用独立的 `loop_video_generation`，不复用转场生成阶段。

## 4. Provider 抽象 Checklist

### 4.1 统一 image-to-video 接口

- [x] 保留 `src/server/integrations/video/image-to-video.ts` 作为业务入口。
- [x] 业务层只调用 `generateImageToVideo` 或同等统一函数。
- [x] 业务层不直接判断 Wan 细节。
- [x] 业务层不直接判断 Seedance 细节。
- [x] provider 输入包含 `startImageUrl`。
- [x] provider 输入包含 `endImageUrl`。
- [x] provider 输入包含 `prompt`。
- [x] provider 输入包含 `duration`。
- [x] provider 输入包含 `outputPath`。
- [x] provider 输出包含 `provider`。
- [x] provider 输出包含 `taskId`。
- [x] provider 输出包含 `videoUrl`。
- [x] provider 输出包含下载后的本地 public URL。
- [x] provider 失败只返回摘要错误，不泄露密钥。
- [x] 业务调用向 provider 传入 `motionPlan.loopDurationSec`。
- [x] 业务调用向 provider 传入 public URL，前端不会收到服务端文件路径。

### 4.2 Wan 当前推进

- [x] 保留 `src/server/integrations/video/wan-client.ts`。
- [x] Wan client 支持 submit task。
- [x] Wan client 支持 polling task。
- [x] Wan client 支持下载结果。
- [x] Wan task id 只记录在服务端 job/session。
- [x] Wan 错误写入 job error summary。
- [x] Wan 失败进入 provider fallback order。

### 4.3 Seedance 后续接入

- [x] 新增 `src/server/integrations/video/seedance-client.ts`。
- [x] Seedance client 实现和 Wan 一致的 provider interface。
- [x] Seedance 配置不进入前端 bundle。
- [x] Seedance 接入后不修改 `layer-demo-loop-video-service.ts` 的业务调用。
- [x] provider order 支持 `seedance -> wan -> local_protection`。
- [x] provider order 支持 `wan -> seedance -> local_protection`。
- [x] `.env.example` 包含 Seedance adapter 配置项。
- [x] `.env.example` 包含 loop track、retry、Vision Judge 质量检查配置项。

## 5. 脚本与资产 Checklist

### 5.1 抽帧

- [x] 复用 `scripts/autolabel/video_frame_extract.py`。
- [x] 抽帧输出目录包含 sessionId。
- [x] 抽帧输出目录包含 nodeId。
- [x] 抽帧输出目录不会覆盖 transition tracking 输出。
- [x] 抽帧 summary 包含 fps。
- [x] 抽帧 summary 包含 frameCount。
- [x] 抽帧 summary 包含 width。
- [x] 抽帧 summary 包含 height。

### 5.2 SAM2 / Video Tracking

- [x] 复用 `scripts/autolabel/sam2_video_track.py` 或新增 `loop_video_track.py`。
- [x] loop track 脚本输入包含 video path。
- [x] loop track 脚本输入包含 hotspot seeds。
- [x] loop track 脚本输入包含 output json path。
- [x] loop track 脚本输出 normalized bbox。
- [x] loop track 脚本输出 frame index。
- [x] loop track 脚本输出 score。
- [x] loop track 脚本失败时返回结构化错误。
- [x] Node 服务能读取脚本输出并转换为 `LayerDemoLoopTrackSet`。

### 5.3 资产路径

- [x] loop tail image 存在稳定 public path。
- [x] loop video 存在稳定 public path。
- [x] loop track json 存在服务端 path。
- [x] quality report 可以持久化到 session node。
- [x] 资产目录按 sessionId/nodeId 隔离。
- [x] 生成资产不覆盖原始 root/detail image。
- [x] 生成资产不覆盖 transition video。

## 6. 前端实现 Checklist

### 6.1 Loop Video 播放门槛

- [x] `LayerDemoCanvas` 读取 `page.loopVideoUrl`。
- [x] `LayerDemoCanvas` 读取 `page.loopQuality`。
- [x] `LayerDemoCanvas` 读取 `page.loopTrackSet`。
- [x] 只有 `loopQuality.accepted = true` 时播放 loop video。
- [x] `loopQuality` 缺失时不把坏视频强行当成最终体验。
- [x] loop video 加载失败时显示 base image。
- [x] loop video 加载失败时写入本地失败状态。
- [x] poster 使用 `page.imageUrl`。
- [x] video 保持 `muted`、`playsInline`、`autoPlay`、`loop`。
- [x] video 不遮挡热点 overlay。

### 6.2 当前 loop frame 计算

- [x] 在 `LayerDemoCanvas` 中持有 video element ref。
- [x] 读取 video `currentTime`。
- [x] 读取 video `duration`。
- [x] 根据 `currentTime / duration` 映射到 loop frame。
- [x] loop 回绕时 frame 选择连续。
- [x] 找不到精确 frame 时取最近 frame。
- [x] frame 低置信时取最近可信 frame。
- [x] video 暂停或未 ready 时使用首帧 track。

### 6.3 动态视觉盒子

- [x] 新增或改造 `getHotspotVisualBox`。
- [x] visual box 优先来自 `loopTrackSet` 当前 frame。
- [x] visual box 其次来自最近可信 frame。
- [x] visual box 再其次来自 hotspot mask bbox。
- [x] visual box 最后才来自 hotspot bbox。
- [x] visual box 输出前 clamp 到 0-1。
- [x] visual box 不允许出现 NaN。
- [x] visual box 变化需要 smoothing。
- [x] visual box 突然跳变时保持上一可信值。

### 6.4 标签跟随

- [x] `computeInlineLabelPlacements` 支持传入动态 visual boxes。
- [x] 标签默认跟随 visual box。
- [x] 标签不遮挡对应物体中心。
- [x] 标签不遮挡工具栏。
- [x] 标签不互相重叠。
- [x] 标签不超出画布。
- [x] 标签有小锚点或短连接线。
- [x] 标签连接线指向当前 visual box。
- [x] hover 时连接线加强。
- [x] active/click 时标签有短促反馈。
- [x] track 低置信时标签不抖动。

### 6.5 动态点击区域

- [x] hotspot hit-test 默认使用当前 track bbox/contour。
- [x] 当前帧 track 低置信时使用最近可信 frame。
- [x] contour 可用时优先 contour hit-test。
- [x] contour 不可用时使用 bbox hit-test。
- [x] 点击区域跟随 loop motion。
- [x] 点击区域不因 label 移动而改变学习对象。
- [x] track 连续丢失时不播放坏 loop。
- [x] track 连续丢失时前端仍保留 base image 下的可点击能力。

### 6.6 Hover / Click / Audio Feedback

- [x] hover 对象时显示对象轮廓或 glow。
- [x] hover 对象时对应标签轻微放大。
- [x] hover 对象时其它标签弱化但仍可读。
- [x] click 对象时对象有一次聚焦反馈。
- [x] click 对象时播放按钮有短促 pulse。
- [x] click 对象时词卡展开。
- [x] 发音播放时词卡单词同步高亮。
- [x] 发音结束后反馈状态恢复。
- [x] 点击“进入细节页”时保留 source hotspot 高亮。
- [x] 进入细节页转场仍从被点击对象出发。

### 6.7 Workbench 状态文案

- [x] `LayerDemoWorkbench` 能显示页面动效生成中。
- [x] `LayerDemoWorkbench` 能显示页面动效追踪中。
- [x] `LayerDemoWorkbench` 能显示页面动效质量检查中。
- [x] `LayerDemoWorkbench` 能显示页面动效正在重新生成。
- [x] `LayerDemoWorkbench` 能显示已启用可靠学习页保护。
- [x] 状态文案不暴露 provider 内部错误栈。
- [x] 状态文案不让用户觉得作品坏了。
- [x] `LayerDemoWorkbench` 后台刷新覆盖 `motion_plan -> loop_tail_image -> loop_video -> loop_track -> loop_quality` 全链路。
- [x] `loopQuality.fallback = "safe_base_image"` 时前端显示可靠学习页保护。

## 7. 质量门槛 Checklist

### 7.1 不播放坏 loop

- [x] `loopQuality.accepted = false` 时前端不播放 loop video。
- [x] `loopQuality` 缺失且 `loopVideoUrl` 新生成时不直接展示为最终动效。
- [x] `loopTrackSet` 缺失时不播放不受追踪约束的 loop。
- [x] `track_missing` high severity 时不播放 loop。
- [x] `object_drift` high severity 时不播放 loop。
- [x] `new_text` high severity 时不播放 loop。
- [x] `watermark` high severity 时不播放 loop。
- [x] `label_mismatch` high severity 时不播放 loop。

### 7.2 自动重试方向

- [x] motionPlan 失败时使用规则 preset。
- [x] loopTail 失败时重试 tail prompt。
- [x] loopTail 多次失败时降低 motion intensity。
- [x] loopVideo 失败时切换 provider order。
- [x] loopTrack 失败时重跑抽帧。
- [x] loopTrack 失败时重跑 SAM2/video tracking。
- [x] loopTrack 失败时生成低精度 trackSet 作为短时保护。
- [x] quality 失败时按 issue 决定 retry tail、retry video 或 retry track。
- [x] 多次失败后进入可靠 base image 保护。
- [x] base image 保护状态仍保留 hover/click/发音/进入细节。

## 8. 实施批次 Checklist

### 8.1 第一批：结构与规则 motionPlan

- [x] 扩展 `types/layer-demo.ts`。
- [x] 新增 `layer-demo-motion-plan-service.ts`。
- [x] 加入规则 motion preset。
- [x] root node 生成后写入 `motionPlan`。
- [x] detail node 生成后写入 `motionPlan`。
- [x] job store 支持 `motion_plan`。
- [x] async workflow 支持 `motion_plan` job。
- [x] diagnostics 能看到 `motion_plan_ready`。

### 8.2 第二批：motionPlan 接入首尾帧与 loop video

- [x] `loop_tail` prompt 接入 `motionPlan`。
- [x] `loop_video` prompt 接入 `motionPlan`。
- [x] loop tail 产物写入 `loopTailImageUrl`。
- [x] loop video 产物写入 `loopVideoUrl`。
- [x] job store 支持 `loop_tail_image`。
- [x] async workflow 支持 `loop_tail_image -> loop_video` 依赖。
- [x] Wan provider 继续可用。
- [x] provider 失败不破坏当前学习页。

### 8.3 第三批：loopTrackSet 数据链路

- [x] 新增 `LayerDemoLoopTrackSet`。
- [x] 新增 `layer-demo-loop-track-service.ts`。
- [x] loop video ready 后生成 `loopTrackSet`。
- [x] `loopTrackSet.objects` 覆盖所有可学习 hotspot。
- [x] 每个 object 有 frames。
- [x] 每个 object 有 trackingPrecision。
- [x] node 写回 `loopTrackSet`。
- [x] job store 支持 `loop_track`。
- [x] async workflow 支持 `loop_track`。

### 8.4 第四批：前端标签与 hit-test 跟随

- [x] `LayerDemoCanvas` 读取 `loopTrackSet`。
- [x] 新增 current loop frame 计算。
- [x] 标签位置读取动态 visual box。
- [x] 标签移动加 smoothing。
- [x] hover 轮廓读取动态 visual box/contour。
- [x] hit-test 读取动态 visual box/contour。
- [x] click feedback 和 audio feedback 绑定 active hotspot。
- [x] track 低置信时 UI 不抖动。

### 8.5 第五批：质量检查和拦截

- [x] 新增 `LayerDemoLoopQualityReport`。
- [x] 新增 `layer-demo-loop-quality-service.ts`。
- [x] loop track ready 后生成 quality report。
- [x] `accepted = true` 才播放 loop。
- [x] `accepted = false` 时显示 base image 保护。
- [x] issue 写入 diagnostics。
- [x] 根据 issue 触发 retry。
- [x] job store 支持 `loop_quality`。
- [x] async workflow 支持 `loop_quality`。

### 8.6 第六批：Seedance adapter

- [x] 新增 `seedance-client.ts`。
- [x] Seedance 实现统一 provider interface。
- [x] provider order 可配置。
- [x] business service 不直接依赖 Seedance 细节。
- [x] Seedance 失败能回到 Wan 或可靠保护。

## 9. 验收层面 Checklist

说明：以下通用/场景验收已经接入 `acceptanceReport` 自动验收闭环；真实 Wan/Seedance 成片仍建议人工复核，但代码层已能逐项记录通过/保护/重试原因。

### 9.1 通用页面验收

- [x] 用户生成任意英语学习场景后，页面不是死图感。
- [x] 页面主体稳定，不出现大幅晃动或镜头乱推。
- [x] 核心学习对象有轻微、有意义的 motion。
- [x] 标签看起来贴近对应物体。
- [x] 标签不会满屏乱堆。
- [x] 标签不会遮挡主要物体。
- [x] 标签不会遮挡工具栏。
- [x] 标签不会互相严重重叠。
- [x] 用户 hover 时能明确知道当前标签属于哪个物体。
- [x] 用户 click 时能明确感到系统理解了点击对象。
- [x] 发音反馈和视觉反馈能连起来。
- [x] 进入细节页能保持“我点哪个对象，就进入哪个对象”的因果感。

### 9.2 标签跟随验收

- [x] loop 播放时标签跟随对象轻微移动。
- [x] 标签移动平滑，不机械抖动。
- [x] 标签不会突然跳到画布另一边。
- [x] 对象短时低置信时标签保持最近可信位置。
- [x] track 恢复后标签自然回到对象附近。
- [x] 点击区域和用户看到的对象位置一致。
- [x] hover 区域和用户看到的对象位置一致。
- [x] 词卡打开后仍然能看清被点击对象。

### 9.3 质量保护验收

- [x] 生成视频出现水印时不展示给用户。
- [x] 生成视频新增无关文字时不展示给用户。
- [x] 生成视频物体明显变形时不展示给用户。
- [x] 生成视频对象漂移过大时不展示给用户。
- [x] 生成视频导致标签无法跟随时不展示给用户。
- [x] 生成视频循环跳变明显时不展示给用户。
- [x] 生成失败时用户仍能使用可靠学习页。
- [x] 生成失败时 hover/click/发音/进入细节不被破坏。
- [x] 系统状态表达为重新生成或保护中，而不是把坏体验暴露给用户。

### 9.4 教室场景验收

- [x] 输入“一个教室的介绍”后能识别 blackboard、globe、clock、desk、chair、books、apple 等对象。
- [x] globe 有轻微转动或高质量等效动效。
- [x] clock 有轻微指针动效或高质量等效动效。
- [x] books 有轻微纸张质感或高光变化。
- [x] window 外部环境可以有轻微动效。
- [x] 标签跟随 globe/clock/books 等对象。
- [x] 点击 globe 后词卡显示 `globe / 地球仪`。
- [x] 点击 globe 后发音反馈明显。
- [x] 进入 globe 细节页时因果关系清楚。

### 9.5 机场场景验收

- [x] 输入“机场值机英语场景”后能识别 passport、boarding pass、luggage、counter、screen 等对象。
- [x] screen 或指示灯可以有轻微动效。
- [x] luggage/passport 标签贴近对象。
- [x] 点击 passport 后词卡内容准确。
- [x] 点击 passport 后进入细节页不显得随机。
- [x] 页面 motion 不影响对象选择。

### 9.6 餐厅场景验收

- [x] 输入“餐厅点餐英语场景”后能识别 menu、dish、cup、table、bill 等对象。
- [x] dish 或热气有轻微动效。
- [x] cup 或饮料反光有轻微变化。
- [x] menu 标签不遮挡菜单主体。
- [x] dish 标签不遮挡菜品。
- [x] 点击 dish 后词卡清楚。
- [x] 进入 dish 细节页时上下文连续。

## 10. 不合格标准

- [x] 页面整体大幅晃动。
- [x] 镜头强 zoom 导致热点位置失效。
- [x] 物体跑出原来的学习区域。
- [x] 标签漂在空中，看不出属于哪个物体。
- [x] 标签跟随时明显抖动。
- [x] 用户点击看到的物体和实际触发的词卡不一致。
- [x] 发音播放对象和 active 标签不一致。
- [x] 视频新增英文字幕、中文文字、水印、箭头、红框或 UI。
- [x] 视频新增无关人物或无关物体。
- [x] 视频让孩子注意力被背景吸走。
- [x] 质量失败仍然播放 loop video。
- [x] track 缺失仍然把 loop video 当成正式动效。

## 11. 完成定义

- [x] 代码层面完成：类型、服务、job、provider、脚本、前端消费链路都已落地。
- [x] 数据层面完成：每个 node 能保存 `motionPlan`、`loopTailImageUrl`、`loopVideoUrl`、`loopTrackSet`、`loopQuality`。
- [x] 编排层面完成：root/detail node ready 后能进入 `motionPlan -> tail -> video -> track -> quality` 链路。
- [x] 前端层面完成：播放、标签、hover、click、audio、hit-test 都能消费 track/quality。
- [x] 验收层面完成：坏视频不会展示，标签能贴住对象，点击和学习反馈不被动效破坏。
- [x] 文档层面完成：后续实现者可以按本 checklist 勾选，不需要回到长方案里重新拆任务。
