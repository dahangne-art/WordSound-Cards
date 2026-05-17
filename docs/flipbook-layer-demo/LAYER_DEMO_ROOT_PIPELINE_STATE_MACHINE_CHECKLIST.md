# Layer Demo Root Pipeline State Machine Checklist

本文档基于：

```text
docs/flipbook-layer-demo/LAYER_DEMO_ROOT_PIPELINE_STATE_MACHINE_PLAN.md
```

本文只覆盖两部分：

1. 代码层面的改造 checklist
2. 产品与接口层面的验收 checklist

本文不写最终测试执行项，也不写“已经通过/已经验证”的测试结论。原因是该链路依赖外部图片生成、视觉分析、自动标注、本地 Python 分割环境和长耗时后台执行，真实运行结果必须在对应环境里确认。

---

## 0. 工作边界

- [x] 不重写 `/layer-demo` 整体产品结构。
- [x] 不引入新依赖作为第一阶段前置条件。
- [x] 保留现有 file-based session 存储。
- [x] 保留现有 file-based job 存储。
- [x] 保留现有 `LayerDemoFlipbookSession` 主结构，只做兼容扩展。
- [x] 保留现有 `LayerDemoJob` 主结构，只做兼容扩展。
- [x] 保留现有 `/api/layer-demo/session/create`、`/api/layer-demo/task/status`、`/api/layer-demo/drill` 的主入口，不做接口大迁移。
- [x] 第一阶段不要求上 Redis、队列中间件或独立 worker。
- [x] 第一阶段不要求把所有后台任务迁移到数据库。
- [x] 第一阶段重点是修正状态机语义，而不是追求完美执行器架构。
- [x] 第一阶段允许继续使用 `after()` 触发后台执行。
- [x] 根页一旦可学习，后续增强失败不得把整个 session 回退成 `failed`。
- [x] detail、transition、loop 失败不得破坏已经成功的 root 或 child 页面。
- [x] 自动 retry 不重复扣费这一既有原则必须保留。
- [x] 用户主动 regenerate detail 重新计费这一既有原则必须保留。

---

## 1. 类型定义与数据契约

### 1.1 Session 状态语义

- [x] 在 `types/layer-demo.ts` 保留 `LayerDemoOpenFlipbookStatus`。
- [x] `creating` 语义明确为“根页主流程尚未可用”。
- [x] `root_ready` 语义明确为“根页已可学习，但增强可继续”。
- [x] `prefetching` 语义明确为“根页已可用，后台仍在跑增强任务”。
- [x] `partial_ready` 语义明确为“根页已可用，但存在增强失败/暂停/跳过”。
- [x] `ready` 语义明确为“当前计划任务处理完毕”。
- [x] `paused` 语义明确为“任务暂停，不等价于失败”。
- [x] `failed` 语义明确为“根页本身不可用”。
- [x] 注释或文档中明确：autolabel/loop/prefetch/transition 失败不应把 session 标成 `failed`。

### 1.2 Job 元信息扩展

- [x] 扩展 `LayerDemoJob`，增加 `blocking?: boolean`。
- [x] 扩展 `LayerDemoJob`，增加 `retryable?: boolean`。
- [x] 扩展 `LayerDemoJob`，增加 `retryOfJobId?: string`。
- [x] 扩展 `LayerDemoJob`，增加 `attemptGroup?: string`。
- [x] 扩展 `LayerDemoJob`，增加 `resultScope?: "root" | "detail" | "transition" | "loop" | "prefetch"`。
- [x] 扩展 `LayerDemoJob.progress`，支持 `percent?: number`。
- [x] 保证老 job JSON 缺少这些字段时不会导致读取失败。
- [x] 保证老 job JSON 缺少这些字段时前端仍可正常展示旧数据。

### 1.3 Job 类型扩展

- [x] 评估并决定是否在 `LayerDemoJobType` 中新增 `root_hotspot_enhancement`。
- [x] 评估并决定是否在 `LayerDemoJobType` 中新增 `root_prefetch`。
- [x] 如果不新增 job type，则必须在现有 job 上明确“哪些属于根页增强链路”。
- [x] `root_image` 必须显式标记为 blocking。
- [x] `motion_plan`、`loop_tail_image`、`loop_video`、`loop_track`、`loop_quality` 必须显式标记为非 blocking。
- [x] `transition_video`、`track_video` 必须显式标记为非 blocking。
- [x] `detail_image` 必须明确“对 drill 阻塞、对全局 root session 不全局阻塞”的语义。

### 1.4 Status 接口返回契约

- [x] 扩展 `LayerDemoTaskStatusResponse`，增加 `ui` 或等价的前端展示辅助字段。
- [x] `ui` 中支持 `primaryProgress`。
- [x] `ui` 中支持 `secondaryProgress`。
- [x] `primaryProgress` 能表达“根页主流程当前阶段”。
- [x] `secondaryProgress` 能表达“增强链路当前阶段”。
- [x] `LayerDemoTaskStatusResponse` 支持返回 enhancement summary。
- [x] enhancement summary 至少包含 running/failedRetryable/paused 统计。
- [x] `task/status?sessionId&jobId` 在 job 完成后能返回 session 当前整体状态。
- [x] `task/status?sessionId` 在 session 已 root_ready 后始终能返回 session，而不是只在 `currentNode.imageUrl` 可用时才返回最小字段。

---

## 2. Root 主流程改造

### 2.1 Root 成功边界前移

- [x] 梳理 `generateLayerDemoPage()` 中哪些步骤属于根页主交付。
- [x] 把“根页主交付”限定为：
  - 图片成功
  - hotspots 成功
  - 根页可学习
- [x] 把 `runAutoLabelEngine()` 从根页主成功边界中移出，或降级成非阻塞增强步骤。
- [x] 确保根页图片成功后能立刻获得 `imageUrl`。
- [x] 确保热点识别成功后能立刻获得可点击 hotspots。
- [x] 在根页可学习后立即构造 `rootNode`。
- [x] 在根页可学习后立即写入 session。
- [x] 在根页可学习后立即把 `openFlipbookStatus` 变为 `root_ready`。
- [x] 在根页可学习后立即把 `root_image` job 变为 `ready`。
- [x] 在根页可学习后立即同步 history 为 `root_ready`。

### 2.2 RootNode 生成策略

- [x] 支持在 autolabel 未完成时仅用 bbox hotspot 生成 root node。
- [x] 保证 bbox-only hotspots 仍然包含 label、sentence、nextPrompt 等基础学习信息。
- [x] 保证 bbox-only root node 仍能用于点击 drill。
- [x] 保证 bbox-only root node 仍能进入 study 页。
- [x] 保证 bbox-only root node 与后续 autolabel 增强可兼容覆盖。

### 2.3 Root 失败条件收窄

- [x] 只在根页主结果不可用时把 session 标成 `failed`。
- [x] 根页图片失败时允许 session failed。
- [x] 根页 hotspots 完全不可用且无 fallback 时允许 session failed。
- [x] autolabel 失败时不得 session failed。
- [x] root motion plan 失败时不得 session failed。
- [x] root loop chain 失败时不得 session failed。
- [x] root prefetch 失败时不得 session failed。
- [x] root transition 预生成失败时不得 session failed。
- [x] 失败分支必须明确区分：
  - session-level failed
  - node-level warning
  - enhancement-level failed

---

## 3. Root 增强链路改造

### 3.1 Enhancement 拆分

- [x] 明确 root enhancement 包含哪些步骤。
- [x] 至少覆盖：
  - autolabel/mask
  - detail prefetch
  - root motion plan
  - root loop chain
- [x] root enhancement 能在 root_ready 之后异步启动。
- [x] enhancement 启动时 session 进入 `prefetching` 或等价增强中状态。
- [x] enhancement 完成后 session 能进入 `ready`。
- [x] enhancement 部分失败时 session 能进入 `partial_ready`。

### 3.2 Autolabel 降级策略

- [x] `runAutoLabelEngine()` 失败时不再让 root 主任务整体失败。
- [x] autolabel 失败时 node diagnostics 写入明确 warning。
- [x] autolabel 失败时 root node 保留 bbox-only hotspots。
- [x] autolabel 成功后允许把 bbox-only hotspots 升级为 mask hotspots。
- [x] autolabel metadata 落盘失败时不回滚 root page。
- [x] mask 资产存储失败时不回滚 root page。
- [x] grounding 失败和 segmentation 失败需要有可区分的 warning/code。

### 3.3 Prefetch 与 Loop 链路语义

- [x] prefetch 开始时 session 状态能从 `root_ready` 变成 `prefetching`。
- [x] 仅 prefetch 失败时 session 能变成 `partial_ready`。
- [x] 部分 detail 预生成成功时，history 和 session 汇总能反映“部分完成”。
- [x] loop 链路失败时只影响 enhancement summary，不影响 root page。
- [x] loop 链路失败时 node diagnostics 写入明确 warning。
- [x] loop 链路成功后 session 最终能回到 `ready`。

---

## 4. 技术超时与长耗时任务处理

### 4.1 Root 外层总超时

- [x] 梳理 `runOpenFlipbookQueued()` 对 root job 的影响。
- [x] 评估是否移除 `root_image` 的外层总超时。
- [x] 如果不移除，必须在超时路径中区分“根页是否已经可用”。
- [x] 若根页已可用，即使 enhancement 仍在后台跑，超时也不得把 session 标成 failed。
- [x] root queue timeout 的错误码不能继续混入通用 `root_image_failed`。
- [x] root queue timeout 需要单独错误码，例如 `root_image_timeout` 或 `root_enhancement_timeout`。

### 4.2 Step-level 超时

- [x] 保留图片生成 step-level timeout。
- [x] 保留 vision step-level timeout。
- [x] 保留 autolabel step-level timeout。
- [x] 保留 loop/transition/track 各自 step-level timeout。
- [x] 每个 step-level timeout 都有独立 error code 或 warning。
- [x] 每个 step-level timeout 都能映射到正确的 session/history 口径。

### 4.3 Timeout 后状态一致性

- [x] 超时后不得出现“job failed 但后台继续写 session 成功结果”的不可解释状态。
- [x] 如果后台任务无法被真正取消，必须保证落盘逻辑与已失败 job 的状态更新不冲突。
- [x] 必须明确“落盘优先”还是“timeout 优先”的最终规则。
- [x] 对 root 主流程建议采用“如果根页已落盘，则 session 以 root_ready/partial_ready 为准”的规则。

---

## 5. History 汇总与详情口径

### 5.1 History Service 汇总规则

- [x] 更新 `toHistoryStatus()` 的语义注释。
- [x] `root_ready` 能稳定映射到历史状态 `root_ready`。
- [x] `partial_ready` 能稳定映射到历史状态 `partial_ready`。
- [x] `paused` 能稳定映射到历史状态 `paused`。
- [x] `failed` 只能在根页不可用时被写入 history。
- [x] `syncLayerDemoHistoryFromSession()` 在 root_ready 后不会因增强失败把记录覆盖成 failed。
- [x] `updateLayerDemoHistoryFailed()` 的调用点只保留在真正 session failed 的路径。

### 5.2 History 数据补强

- [x] 设计 `status_snapshot` JSON 字段或等价方案。
- [x] `status_snapshot` 至少覆盖：
  - rootReadyAt
  - readyAt
  - partialReadyReason
  - failedJobType
  - failedJobCode
  - retryableFailedJobs
  - pendingJobs
  - lastProgressMessage
- [x] 如果第一阶段不改 DB，必须提供 session detail API 的动态汇总方案。
- [x] `errorMessage` 不能再只承载“最终失败”，还需避免覆盖根页可用状态下的增强失败提示。

### 5.3 History API 返回

- [x] `GET /api/layer-demo/sessions` 保持历史列表按 session 状态汇总。
- [x] `GET /api/layer-demo/sessions/[sessionId]` 返回 session 时同步 jobs 和 budget。
- [x] `GET /api/layer-demo/sessions/[sessionId]` 建议补充 enhancement summary。
- [x] `GET /api/layer-demo/sessions/[sessionId]` 建议补充 retryable failed jobs 列表。

### 5.4 History 页面展示

- [x] 历史页中 `root_ready` 文案保留“根页完成”。
- [x] 历史页中 `partial_ready` 文案明确为“部分完成”或“可继续”。
- [x] 历史页中 `paused` 文案明确为“已暂停，可继续”。
- [x] 历史页中 `failed` 只表达“根页失败”。
- [x] 历史详情页建议展示增强失败摘要，而不是只有一条总 errorMessage。

---

## 6. Retry 体系

### 6.1 通用原则

- [x] retry 只能针对步骤级 job。
- [x] retry 必须创建新 job，不覆盖旧 job。
- [x] 旧 job failed 记录必须保留。
- [x] 新 retry job 必须记录 `retryOfJobId`。
- [x] 新 retry job 必须继承或生成新的 `attemptGroup`。
- [x] retry 必须区分自动 retry 和用户主动 retry。

### 6.2 Root Retry

- [x] 设计 root base retry 入口。
- [x] root retry 只适用于 session failed 或根页主结果不可用。
- [x] root retry 不应误用在 root_ready / partial_ready 的增强失败场景。
- [x] root retry 重新创建 `root_image` job。
- [x] root retry 成功后允许修复同一个 session。
- [x] root retry 成功后 history 从 failed 恢复到 root_ready/ready。

### 6.3 Enhancement Retry

- [x] 设计 enhancement retry 入口。
- [x] enhancement retry 适用于 root_ready/partial_ready 下的增强失败 job。
- [x] enhancement retry 不重跑 root image。
- [x] enhancement retry 不重置已成功的 root node。
- [x] enhancement retry 结束后 session 可从 partial_ready 回到 ready。

### 6.4 Detail / Transition / Loop Retry

- [x] 保留并梳理现有 detail regenerate 入口。
- [x] transition failed 后允许单独 retry transition。
- [x] loop chain failed 后允许单独 retry motion/loop step。
- [x] loop retry 不能无限循环。
- [x] retry 上限必须可配置。
- [x] 达到 retry 上限后需要可见状态，而不是静默停住。

### 6.5 Retry API

- [x] 新增统一 `POST /api/layer-demo/task/retry` 或等价 retry route。
- [x] 只允许 retry `failed`、`paused`、`skipped` job。
- [x] 不允许 retry `running` job。
- [x] 不允许 retry 不属于当前用户 session 的 job。
- [x] retry 接口返回新 job。
- [x] retry 接口返回 session 当前状态。
- [x] retry 接口返回可供前端继续轮询的 jobId。

---

## 7. 扣费与退款边界

### 7.1 Root Image

- [x] `root_image` 扣费边界绑定到 root page 可学习 ready。
- [x] root 主流程失败时不得扣费成功。
- [x] root 主流程失败后 billing 必须是 `failed_uncharged` 或等价状态。
- [x] root 主流程成功后 enhancement 失败不得触发 root 退款。

### 7.2 Root Enhancement

- [x] 明确 root enhancement 默认不单独收费。
- [x] root enhancement 自动 retry 不得重复收费。
- [x] root enhancement 用户主动 retry 原则上不重复收费。

### 7.3 Detail Image

- [x] detail page ready 时扣费。
- [x] detail 自动 retry 不重复收费。
- [x] 用户主动 regenerate detail 保持重新计费。

### 7.4 Transition / Loop

- [x] transition ready 时扣费。
- [x] loop video ready 时扣费。
- [x] transition/loop 自动 retry 不重复收费。
- [x] 用户主动重新生成 transition/loop 才重新计费。

### 7.5 账与状态一致性

- [x] 扣费时机必须与 ready 交付边界一致。
- [x] failed 状态不能留下“已收费但无交付”的悬空记录。
- [x] history/detail 页面如果后续展示计费信息，不得与 job/session 状态相矛盾。

---

## 8. Status API 与前端轮询展示

### 8.1 Primary / Secondary Progress

- [x] `task/status` 返回主进度对象。
- [x] 主进度对象能表达：
  - queued
  - generating_image
  - detecting_hotspots
  - root_ready
- [x] `task/status` 返回次进度对象。
- [x] 次进度对象能表达：
  - autolabel_running
  - prefetching_details
  - generating_page_motion
  - paused_budget
  - partial_ready
- [x] 每个进度对象至少有 `code` 和 `label`。
- [x] 如条件允许，每个进度对象有 `percent`。

### 8.2 根页完成后的接口行为

- [x] `job.status = ready` 且根页可学习时，status 接口必须立刻返回 session + node。
- [x] 根页完成后，即使 enhancement 仍在后台继续，前端也不应再卡在“整本生成中”。
- [x] 根页完成后，session 级轮询能持续看到 enhancement 更新。

### 8.3 前端展示

- [x] `creating` 阶段保留强阻塞 overlay。
- [x] `root_ready` 后切到真实 root page。
- [x] `root_ready` 后只显示轻量增强提示，不再遮挡主画布。
- [x] `partial_ready` 时前端展示“已可学习，部分增强失败/暂停”。
- [x] `paused` 时前端展示“可继续生成”。
- [x] 历史页和工作台显示的状态文案必须一致，不出现一个说失败、一个说可学习的冲突。

---

## 9. 数据迁移与兼容

### 9.1 老 session 兼容

- [x] 老 session 没有新增状态快照字段时仍可读取。
- [x] 老 session 没有新增 progress 字段时仍可显示基础状态。
- [x] 老 session 的 `openFlipbookStatus` 如果为旧值，history 汇总不崩溃。

### 9.2 老 job 兼容

- [x] 老 job 缺少 `blocking` 时有默认推断逻辑。
- [x] 老 job 缺少 `retryable` 时有默认推断逻辑。
- [x] 老 job 缺少 `retryOfJobId` 时不会导致 retry 详情页报错。
- [x] 老 job 缺少 `percent` 时前端仍能用 message 渲染。

### 9.3 落盘兼容

- [x] session.json 新增字段后不破坏旧读取逻辑。
- [x] layer-demo-jobs.json 新增字段后不破坏旧读取逻辑。
- [x] 历史表如果第一阶段不改 schema，现有查询不报错。

---

## 10. 文档与注释

- [x] 为 root/session/job/history 状态机补充简洁注释。
- [x] 在关键函数处说明“为什么 enhancement 失败不等于 session failed”。
- [x] 在 retry 入口处说明“为什么创建新 job，而不是覆盖旧 job”。
- [x] 注释只解释状态机与边界，不增加无意义叙述。
- [x] 相关 plan/checklist 文档之间建立互相引用。

---

## 11. 代码完成标准

### 11.1 Root 主流程

- [x] 代码层面已经把 root 可学习交付与 enhancement 分开。
- [x] 根页 ready 后可以在不等待 autolabel 的情况下写 session。
- [x] enhancement 失败路径不会调用 session failed 更新。
- [x] history failed 更新只剩根页不可用路径。

### 11.2 Enhancement 链路

- [x] autolabel 失败时 root page 仍然有可点击热点。
- [x] prefetch/loop/transition 失败时 session 进入 partial_ready 或保留 root_ready。
- [x] enhancement 成功时 session 能进入 ready。

### 11.3 Retry

- [x] 所有 retry 都创建新 job。
- [x] 所有 retry 都保留旧失败 job。
- [x] 所有 retry 都能让前端拿到新 jobId 继续轮询。

### 11.4 History

- [x] history 列表口径基于 session 可用性，不基于单个增强 job 失败。
- [x] history 详情能拿到 jobs 和 budget。
- [x] history 详情为后续“继续生成/重试增强”保留足够信息。

---

## 12. 验收标准

### 12.1 根页状态机

- [x] 根页图片与热点可用后，session 一定进入 `root_ready` 或更高可用状态。
- [x] 根页可学习后，后续增强失败不会把 session 变成 `failed`。
- [x] 只有根页本身不可用时，session 才会进入 `failed`。

### 12.2 前端用户感知

- [x] 用户在长耗时链路下能先看到根页，再等待增强。
- [x] 用户不会再看到“任务失败”，但后台实际上仍在持续落盘的矛盾状态。
- [x] 用户能区分“整本失败”和“部分增强失败”。

### 12.3 History 感知

- [x] 历史页中的 `failed` 只代表根页失败。
- [x] 历史页中的 `root_ready` 代表根页可学习。
- [x] 历史页中的 `partial_ready` 代表可学习但增强未全成功。
- [x] 历史页中的 `paused` 代表可继续，而不是失败。

### 12.4 Retry 感知

- [x] 对同一个失败步骤可以发起新的 retry job，而不是覆盖原记录。
- [x] retry 后历史和 session 状态能正确恢复。
- [x] 自动 retry 与用户主动 retry 的扣费语义不冲突。

### 12.5 计费与状态一致性

- [x] 用户只会为已经拿到的可用结果付费。
- [x] enhancement 失败不会让已经成功交付的 root/detail 被错误退款或错误重复扣费。
- [x] 自动 retry 不造成重复扣费。

---

## 13. 推荐推进顺序

### 第一轮：先止血

- [x] root 成功边界前移。
- [x] root 外层超时不再直接打死 session。
- [x] autolabel 失败降级为 bbox-only。
- [x] 前端 root_ready 后切真实页面并展示“增强中”。

### 第二轮：补状态机

- [x] job 元信息补齐。
- [x] history 汇总规则补齐。
- [x] enhancement summary 返回补齐。
- [x] partial_ready / paused 口径统一。

### 第三轮：补 retry

- [x] 通用 retry API。
- [x] root retry。
- [x] enhancement retry。
- [x] history 详情展示 retry 信息。
