# OpenFlipbook 动态生成设置、预算和扣费 Checklist

配套方案文档：

```text
docs/flipbook-layer-demo/OPENFLIPBOOK_DYNAMIC_GENERATION_SETTINGS_BUDGET_PLAN.md
```

本 checklist 只覆盖代码实现层面和产品验收层面，不列最终测试命令，也不写无法在实现前确认的测试结论。

## 0. 工作边界

- [x] 不重写 `/layer-demo` 整体架构。
- [x] 不引入新依赖。
- [x] 保留现有 file-based session/job 存储。
- [x] 保留现有 `LayerDemoFlipbookSession`、`LayerDemoNode`、`LayerDemoJob`、`LayerDemoTransition` 主体结构，只做兼容扩展。
- [x] 保留现有 root、detail、transition、loop job runner 的基本职责。
- [x] 预算和预生成逻辑优先基于现有 job/session 数据计算，不新增数据库表作为第一版必要项。
- [x] 第一版允许只在生成前修改设置；生成中只允许提高预算继续。
- [x] 失败任务不应导致已经成功的静态页面不可用。
- [x] 视频增强失败不应阻塞图片页展示。
- [x] UI 风格对齐现有单词卡片生成页，不做后台管理台风格。

## 1. 类型和默认设置

### 1.1 代码修改项

- [x] 在 `types/layer-demo.ts` 新增 `LayerDemoPageMotionMode` 类型。
- [x] 在 `types/layer-demo.ts` 新增 `LayerDemoTransitionVideoMode` 类型。
- [x] 在 `types/layer-demo.ts` 新增 `LayerDemoPregenerationDepth` 类型。
- [x] 在 `types/layer-demo.ts` 新增 `LayerDemoGenerationSettings` 类型。
- [x] 在 `types/layer-demo.ts` 新增 `LayerDemoBudgetSnapshot` 类型。
- [x] 在 `types/layer-demo.ts` 新增 `LayerDemoBudgetUnit` 类型。
- [x] 扩展 `LayerDemoFlipbookSession`，增加 `generationSettings?: LayerDemoGenerationSettings`。
- [x] 扩展 `LayerDemoFlipbookSession`，增加 `budget?: LayerDemoBudgetSnapshot` 或保留动态返回预算的兼容字段。
- [x] 扩展 `LayerDemoSessionCreateRequest`，增加 `generationSettings?: LayerDemoGenerationSettings`。
- [x] 扩展 `LayerDemoSessionCreateResponse`，增加 `settings`。
- [x] 扩展 `LayerDemoSessionCreateResponse`，增加 `budget`。
- [x] 扩展 `LayerDemoTaskStatusResponse`，增加 `budget`。
- [x] 扩展 `LayerDemoTaskStatusResponse`，按需要增加 `jobs` 或 job summary。
- [x] 新增共享默认设置文件，例如 `lib/layer-demo-generation-settings.ts`。
- [x] 在共享默认设置文件中导出 `DEFAULT_LAYER_DEMO_GENERATION_SETTINGS`。
- [x] 在共享默认设置文件中导出 `normalizeLayerDemoGenerationSettings()`。
- [x] `normalizeLayerDemoGenerationSettings()` 能处理缺失字段。
- [x] `normalizeLayerDemoGenerationSettings()` 能处理非法枚举值。
- [x] `normalizeLayerDemoGenerationSettings()` 能限制 `budgetCapCredits` 的最小值。
- [x] `normalizeLayerDemoGenerationSettings()` 能限制 `budgetCapCredits` 的最大值。
- [x] `normalizeLayerDemoGenerationSettings()` 能把 `pregenerationDepth` 限制在 `1 | 2 | 3`。

### 1.2 代码完成标准

- [x] 默认 `pageMotionMode` 为 `root_only`。
- [x] 默认 `transitionVideoMode` 为 `on_click`。
- [x] 默认 `pregenerationDepth` 为 `2`。
- [x] 默认 `budgetCapCredits` 有明确常量，不散落在组件里。
- [x] 服务端和前端使用同一套默认值语义。
- [x] 老 session 没有 `generationSettings` 时能回退默认设置。
- [x] 老 job 没有新 billing 字段时不导致类型和运行错误。

### 1.3 验收标准

- [x] 新建 session 时总能得到完整 settings。
- [x] 刷新旧 session 时不会因为缺少 settings 崩溃。
- [x] UI 上显示的默认设置和后端实际采用的默认设置一致。

## 2. 设置 UI

### 2.1 代码修改项

- [x] 新增 `components/layer-demo/layer-demo-generation-settings.tsx`。
- [x] 设置组件支持 `pageMotionMode` 修改。
- [x] 设置组件支持 `transitionVideoMode` 修改。
- [x] 设置组件支持 `pregenerationDepth` 修改。
- [x] 设置组件支持 `budgetCapCredits` 修改。
- [x] 设置组件支持 disabled 状态。
- [x] 设置组件支持 signed-out 状态的提示。
- [x] 设置组件显示当前余额。
- [x] 设置组件显示预算不足状态。
- [x] 设置组件显示设置摘要。
- [x] 设置组件对 3 层预生成显示高成本提醒。
- [x] 设置组件对视频选项显示每个成功视频 50 credits。
- [x] 设置组件对页面选项显示每个成功页面 8 credits。
- [x] 桌面端设置组件放在画布侧边或合适的生成面板区域。
- [x] 移动端设置组件使用折叠样式。
- [x] 移动端折叠入口文案显示当前设置摘要。
- [x] 使用现有 `Button`、`Tabs`、`Select`、`Collapsible` 等 UI 基础组件。
- [x] 使用 `lucide-react` 图标表达设置、动效、视频、层级、预算。
- [x] 不新增复杂视觉依赖。

### 2.2 代码完成标准

- [x] 设置组件不直接调用生成 API。
- [x] 设置组件只通过 `value` 和 `onChange` 与父组件通信。
- [x] 设置组件不会在 root 生成中允许修改会影响当前任务的设置。
- [x] 设置组件在生成中可以显示锁定态。
- [x] 预算输入不会允许非数字值进入 state。
- [x] 预算输入不会因为空值导致 NaN 渲染。
- [x] 3 层高级选项有明显的成本风险提示。
- [x] 页面文案明确“预算上限不是最终扣费”。
- [x] 设置区域不会遮挡 canvas 热点交互。
- [x] 设置区域不会造成移动端首屏布局严重挤压。

### 2.3 验收标准

- [x] 用户能一眼看到页面动效、跳转视频、提前生成层级三个核心设置。
- [x] 用户能理解“关闭 / 仅首页 / 每页”的页面动效差异。
- [x] 用户能理解“关闭 / 点击时 / 提前”的跳转视频差异。
- [x] 用户能理解 root 是第 1 层，预生成 2 层是生成 root 的下一层。
- [x] 用户选择 3 层时能看到成本可能快速增加的提醒。
- [x] 设置 UI 和单词卡片生成页视觉风格一致。

## 3. 预算卡片

### 3.1 代码修改项

- [x] 新增 `components/layer-demo/layer-demo-budget-card.tsx`。
- [x] 预算卡片显示 `budgetCapCredits`。
- [x] 预算卡片显示 `estimatedKnownCredits`。
- [x] 预算卡片显示 `chargedCredits`。
- [x] 预算卡片显示 `pendingChargeCredits`。
- [x] 预算卡片显示 `remainingBudgetCredits`。
- [x] 预算卡片显示当前余额。
- [x] 预算卡片显示余额不足提示。
- [x] 预算卡片显示“预算上限不是最终扣费”。
- [x] 预算卡片显示“成功才扣费，失败不扣费”。
- [x] 首页未生成时显示“后续页面将在识别可点击物品后更新”。
- [x] root ready 后显示发现的热点数量。
- [x] root ready 后显示第 2 层预计页面数。
- [x] 第 3 层模式下显示“第 3 层会随第 2 层识别结果更新”。
- [x] budget 为空时使用本地 preview fallback。
- [x] budget 有服务端数据时优先展示服务端数据。

### 3.2 代码完成标准

- [x] 不在首页未生成时展示假精确的后续总页面数。
- [x] 不把点击时生成的视频计入预生成已知预算。
- [x] `transitionVideoMode = prefetch` 时把已知 transition 预算展示出来。
- [x] `pageMotionMode = all_generated` 时把已知 loop video 预算展示出来。
- [x] `pageMotionMode = root_only` 时只把 root loop video 纳入页面动效预算。
- [x] 失败未扣费金额不进入已扣费。
- [x] 已扣费和预算上限的显示不会混在一起。
- [x] 余额不足时给出“降低预算或充值”的清晰路径。

### 3.3 验收标准

- [x] 用户在生成前知道当前只是预算，不是最终扣费。
- [x] 用户在 root ready 后能看到真实热点数量带来的预算更新。
- [x] 用户能区分“已扣费”和“预计还可能消耗”。
- [x] 用户能看到失败任务不会扣费的说明。

## 4. 生成确认弹框

### 4.1 代码修改项

- [x] 新增 `components/layer-demo/layer-demo-generation-confirm-dialog.tsx`。
- [x] 复用 `components/ui/alert-dialog`。
- [x] 弹框显示设置摘要。
- [x] 弹框显示预算上限。
- [x] 弹框显示当前已知预算。
- [x] 弹框显示当前余额。
- [x] 弹框显示成功扣费、失败不扣费规则。
- [x] 弹框说明后续页面数量会在热点识别后更新。
- [x] 选择 3 层时弹框显示额外确认说明。
- [x] 余额不足时确认按钮不可用或进入充值提示。
- [x] `LayerDemoWorkbench` 的生成按钮改为先打开确认弹框。
- [x] 用户确认后再调用实际 `generate()`。

### 4.2 代码完成标准

- [x] prompt 校验仍在打开确认前执行。
- [x] 用户取消弹框不会创建 session。
- [x] 用户确认后请求体包含 `generationSettings`。
- [x] 生成中不会重复打开多个确认弹框。
- [x] 确认弹框文案不承诺固定总价。

### 4.3 验收标准

- [x] 用户点击生成后能在开始前看到预算和扣费规则。
- [x] 用户能知道系统会先生成首页并识别物品，再继续预生成。
- [x] 用户能知道超出预算会暂停。

## 5. 生成进度 UI

### 5.1 代码修改项

- [x] 新增 `components/layer-demo/layer-demo-generation-progress.tsx`。
- [x] 新增 `components/layer-demo/layer-demo-job-row.tsx`。
- [x] 进度组件显示当前阶段。
- [x] 进度组件显示页面进度。
- [x] 进度组件显示页面动效进度。
- [x] 进度组件显示跳转视频进度。
- [x] 进度组件显示已扣费。
- [x] 进度组件显示预算剩余。
- [x] 进度组件显示失败未扣费任务数。
- [x] 进度组件显示预算暂停状态。
- [x] 首页未识别热点时显示不确定状态文案。
- [x] root ready 后显示真实发现热点数量。
- [x] 支持折叠任务明细。
- [x] 任务行区分图片任务和视频任务。
- [x] 任务行区分 queued、running、ready、failed、skipped、paused。
- [x] 任务行显示对应 credits。
- [x] 任务行失败时显示未扣费。

### 5.2 代码完成标准

- [x] 未知总量阶段不显示虚假的总百分比。
- [x] 已知任务阶段使用 `completedKnownUnits / knownUnits`。
- [x] 页面进度只统计图片页面任务。
- [x] 页面动效进度只统计 `loop_video`。
- [x] 跳转视频进度只统计 `transition_video`。
- [x] 辅助任务 `motion_plan`、`loop_tail_image`、`loop_track`、`loop_quality`、`track_video` 不作为收费进度主项。
- [x] 当前生成状态和预算状态能从 `task/status` 响应更新。
- [x] 进度面板不会阻挡热点点击。
- [x] 移动端进度摘要足够短，不撑破布局。

### 5.3 验收标准

- [x] 用户能看到“正在生成首页”和“正在识别可点击物品”。
- [x] root ready 后用户能看到“发现 N 个可点击物品”。
- [x] 预生成中用户能看到第 2 层页面完成了多少。
- [x] 视频生成中用户能区分页面动效和跳转视频。
- [x] 失败任务显示为失败未扣费。
- [x] 预算暂停时用户知道为什么停住，以及如何继续。

## 6. Session 创建和设置持久化

### 6.1 代码修改项

- [x] 修改 `app/api/layer-demo/session/create/route.ts` 读取 `generationSettings`。
- [x] 修改 `src/server/services/layer-demo-async-workflow.ts` 的 `createLayerDemoSessionAsync()` 接收 settings。
- [x] `createLayerDemoSessionAsync()` 内调用 `normalizeLayerDemoGenerationSettings()`。
- [x] `createInitialSession()` 写入 `generationSettings`。
- [x] `createLayerDemoSessionAsync()` 返回 normalized settings。
- [x] `createLayerDemoSessionAsync()` 返回初始 budget snapshot。
- [x] `LayerDemoWorkbench.generate()` 请求体传入 `generationSettings`。
- [x] `LayerDemoWorkbench.generate()` 读取响应里的 `budget` 并写入 state。
- [x] `LayerDemoWorkbench.generate()` 读取响应里的 `settings` 并同步 normalized settings。

### 6.2 代码完成标准

- [x] settings 不只存在前端 state。
- [x] session 文件里能看到当前生成设置。
- [x] 服务端不会信任未 normalize 的前端设置。
- [x] 老请求不传 settings 仍能创建 session。
- [x] 返回前端的 settings 是服务端认可的最终设置。

### 6.3 验收标准

- [x] 用户设置“只生成当前页”后创建出的 session 不应按默认 2 层预生成。
- [x] 用户设置“预生成 2 层”后刷新页面仍能保留该策略。
- [x] 用户设置预算上限后，后端后续任务能读取到该上限。

## 7. 预算服务

### 7.1 代码修改项

- [x] 新增 `src/server/services/layer-demo-budget-service.ts`。
- [x] 新增 `getLayerDemoBudgetSnapshot()`。
- [x] `getLayerDemoBudgetSnapshot()` 接收 session。
- [x] `getLayerDemoBudgetSnapshot()` 接收 jobs。
- [x] `getLayerDemoBudgetSnapshot()` 读取 session.generationSettings。
- [x] `getLayerDemoBudgetSnapshot()` 计算 `capCredits`。
- [x] `getLayerDemoBudgetSnapshot()` 计算 `estimatedKnownCredits`。
- [x] `getLayerDemoBudgetSnapshot()` 计算 `chargedCredits`。
- [x] `getLayerDemoBudgetSnapshot()` 计算 `pendingChargeCredits`。
- [x] `getLayerDemoBudgetSnapshot()` 计算 `failedUnchargedCredits`。
- [x] `getLayerDemoBudgetSnapshot()` 计算 `remainingBudgetCredits`。
- [x] `getLayerDemoBudgetSnapshot()` 计算 `knownPages`。
- [x] `getLayerDemoBudgetSnapshot()` 计算 `knownHotspots`。
- [x] `getLayerDemoBudgetSnapshot()` 计算 `pendingDiscoveryPages`。
- [x] `getLayerDemoBudgetSnapshot()` 生成 `LayerDemoBudgetUnit[]`。
- [x] 预算服务识别 `root_image` 单价。
- [x] 预算服务识别 `detail_image` 单价。
- [x] 预算服务识别 `loop_video` 单价。
- [x] 预算服务识别 `transition_video` 单价。
- [x] 预算服务忽略非收费辅助任务的费用。
- [x] 预算服务兼容旧 billing 字段。
- [x] 预算服务支持 job failed 且未 charged 的情况。
- [x] 预算服务支持 job charged 后 failed 的旧退款兼容情况。
- [x] 预算服务输出 warnings。
- [x] 在 `getLayerDemoJobStatus()` 中返回 budget。
- [x] 在 session 级 `task/status` 路由中返回 budget。

### 7.2 代码完成标准

- [x] 首页未生成时只计算 root 相关已知预算。
- [x] root ready 后按 `root.hotspots.length` 计算第 2 层已知预算。
- [x] 第 3 层预算只按已生成并已识别的第 2 层页面热点累加。
- [x] `transitionVideoMode = on_click` 不把所有 transition 预先算进预算。
- [x] `transitionVideoMode = prefetch` 把已知可预生成 transition 算进预算。
- [x] `pageMotionMode = off` 不计算 loop video。
- [x] `pageMotionMode = root_only` 只计算 root loop video。
- [x] `pageMotionMode = all_generated` 计算已知页面 loop video。
- [x] 预算超过上限时输出明确 warning。
- [x] 预算服务是纯计算为主，不直接创建 job。

### 7.3 验收标准

- [x] root 未完成时，预算不会显示未知后续页面的假数量。
- [x] root 完成后，预算跟真实热点数量一致。
- [x] 失败未扣费任务不会进入已扣费。
- [x] 已扣费、待扣费、预算剩余能被清楚展示。

## 8. task/status 接口扩展

### 8.1 代码修改项

- [x] 修改 `app/api/layer-demo/task/status/route.ts`。
- [x] jobId 查询路径返回 `budget`。
- [x] session 查询路径返回 `budget`。
- [x] jobId 查询路径按需要返回 `jobs` 或 job summary。
- [x] session 查询路径按需要返回 `jobs` 或 job summary。
- [x] 修改 `src/server/services/layer-demo-async-workflow.ts` 的 `getLayerDemoJobStatus()`。
- [x] `getLayerDemoJobStatus()` 调用预算服务。
- [x] 前端 `pollJob()` 接收并保存 `budget`。
- [x] 前端 session refresh 接收并保存 `budget`。
- [x] 前端 active transition refresh 不破坏已有 budget state。

### 8.2 代码完成标准

- [x] status 接口兼容原有 `ready` 语义。
- [x] status 接口兼容原有 `session` 返回时机。
- [x] status 接口不会因为 budget 计算失败导致主任务状态完全不可用。
- [x] 前端没有 budget 时仍能使用本地 preview 展示。
- [x] 前端收到新 budget 后会刷新预算卡片和进度面板。

### 8.3 验收标准

- [x] 生成中预算和进度能自动刷新。
- [x] root ready 后预算卡片能从“待识别”变成真实热点数量。
- [x] 子任务完成后已扣费和任务进度能更新。

## 9. 预生成 Planner

### 9.1 代码修改项

- [x] 新增 `src/server/services/layer-demo-generation-planner.ts`。
- [x] 新增 `planNextLayerDemoGenerationJobs()`。
- [x] planner 支持 `trigger = "root_ready"`。
- [x] planner 支持 `trigger = "detail_ready"`。
- [x] planner 支持 `trigger = "manual_continue"`。
- [x] planner 读取 session.generationSettings。
- [x] planner 读取现有 jobs，避免重复创建。
- [x] planner 根据 `pregenerationDepth` 决定是否创建下一层 detail jobs。
- [x] planner 根据 `pageMotionMode` 决定是否创建 loop chain。
- [x] planner 根据 `transitionVideoMode` 决定是否创建 transition jobs。
- [x] planner 创建任务前调用预算检查。
- [x] planner 创建任务前调用余额检查或余额预检查。
- [x] planner 支持 batch size 限制。
- [x] planner 支持 active image job 数量限制。
- [x] planner 支持 active video job 数量限制。
- [x] planner 在预算不足时返回 paused。
- [x] planner 在余额不足时返回 paused。
- [x] planner 在达到 maxDepth 时不继续创建任务。
- [x] planner 返回 createdJobs。
- [x] planner 返回 budget snapshot。

### 9.2 代码完成标准

- [x] root ready 后由 planner 决定第 2 层预生成，不再只靠环境变量。
- [x] `pregenerationDepth = 1` 不创建 root 的 child detail jobs。
- [x] `pregenerationDepth = 2` 创建 root 的 child detail jobs。
- [x] `pregenerationDepth = 3` 在 child ready 后继续创建 grandchild detail jobs。
- [x] 同一 parent/hotspot 不会重复创建 active detail job。
- [x] 同一 parent/child 不会重复创建 active transition job。
- [x] 同一 node 不会重复创建 active loop video job。
- [x] planner 不直接运行耗时生成逻辑，只创建和调度任务。
- [x] 任务数量很大时不会一次性全部创建运行。

### 9.3 验收标准

- [x] 选择只生成当前页时，root ready 后不预生成后续页面。
- [x] 选择预生成 2 层时，root ready 后开始生成 root 热点对应详情页。
- [x] 选择预生成 3 层时，第 2 层页面完成后才逐步扩展第 3 层。
- [x] 预算不足时预生成暂停，而不是继续创建任务。
- [x] 用户能看到暂停原因。

## 10. 页面动效设置接入

### 10.1 代码修改项

- [x] 修改 `src/server/services/layer-demo-async-workflow.ts` 中 root loop 创建逻辑。
- [x] 修改 `queueLayerDemoMotionPlanJob()` 调用入口，使其受 settings 控制。
- [x] 修改 `runLayerDemoRootJob()`，根据 `pageMotionMode` 决定是否创建 root loop chain。
- [x] 修改 `runLayerDemoDrillJob()` 或 planner，child ready 后根据 `pageMotionMode` 决定是否创建 child loop chain。
- [x] 保留环境变量作为功能总开关。
- [x] 环境变量关闭时，即使用户选择每页动效也不创建 loop jobs，并给 budget warning 或 UI fallback。
- [x] `pageMotionMode = off` 时不创建 motion_plan、loop_tail_image、loop_video、loop_track、loop_quality。
- [x] `pageMotionMode = root_only` 时只为 root 创建 loop chain。
- [x] `pageMotionMode = all_generated` 时为所有成功页面创建 loop chain。

### 10.2 代码完成标准

- [x] 页面动效设置不影响 root_image 和 detail_image 正常生成。
- [x] loop_video 成功才计入视频扣费。
- [x] loop_video 失败不影响静态页面可用。
- [x] loop_video 失败不阻断后续 detail 预生成。
- [x] 页面动效关闭时前端不显示正在生成页面动效。

### 10.3 验收标准

- [x] 用户选关闭时，页面保持静态但可交互。
- [x] 用户选仅首页时，只有首页尝试生成动效。
- [x] 用户选每页时，新生成页面也会尝试生成动效。
- [x] 页面动效失败时用户仍能看静态页面。

## 11. 跳转视频设置接入

### 11.1 代码修改项

- [x] 修改 `components/layer-demo/layer-demo-workbench.tsx` 的点击请求 options。
- [x] `transitionVideoMode = off` 时点击请求传 `generateTransition: false`。
- [x] `transitionVideoMode = on_click` 时点击请求传 `generateTransition: true`。
- [x] `transitionVideoMode = prefetch` 时预生成阶段创建 transition job。
- [x] 修改 `createLayerDemoDrillAsync()`，让 cached child 分支遵守 settings。
- [x] 修改 `runLayerDemoDrillJob()`，不要无条件创建 transition job。
- [x] 修改 `ensureLayerDemoTransitionJob()`，接入 budget/setting 检查。
- [x] transition prefetch 受 budget cap 限制。
- [x] transition prefetch 受 active video job 限制。
- [x] transition 失败时标记失败未扣费。
- [x] transition 失败时 child page 仍 ready。

### 11.2 代码完成标准

- [x] 关闭跳转视频时，点击可直接进入详情页。
- [x] 点击时生成时，不提前为所有 child 创建 transition_video。
- [x] 提前生成时，只为已知 parent/child 创建 transition_video。
- [x] 没有 child 页面时不创建 transition_video。
- [x] transition_video 不会重复创建。
- [x] transition_video 失败不阻塞进入详情页。

### 11.3 验收标准

- [x] 用户选关闭时，点击物品不会等待转场视频。
- [x] 用户选点击时时，点击物品才开始补转场。
- [x] 用户选提前时，child ready 后系统自动准备转场视频。
- [x] 转场视频失败时用户仍能进入详情，只是没有视频转场。

## 12. 预生成层级接入

### 12.1 代码修改项

- [x] 修改或替换 `runLayerDemoFirstLayerPrefetch()`。
- [x] `runLayerDemoFirstLayerPrefetch()` 不再只依赖 `LAYER_DEMO_PREFETCH_FIRST_LAYER_ENABLED`。
- [x] root ready 后读取 session.generationSettings。
- [x] `pregenerationDepth = 1` 时不创建 first layer detail jobs。
- [x] `pregenerationDepth >= 2` 时创建 first layer detail jobs。
- [x] detail ready 后调用 planner。
- [x] `pregenerationDepth = 3` 时 detail ready 后创建下一层 detail jobs。
- [x] 预生成每一层都检查 `canDrillNode()` 和 `session.maxDepth`。
- [x] 预生成每一层都检查预算上限。
- [x] 预生成每一层都避免重复 job。
- [x] 预生成暂停时写入 session 状态或 budget warning。

### 12.2 代码完成标准

- [x] root 是第 1 层的语义在代码和 UI 中一致。
- [x] 第 2 层数量来自 root.hotspots.length。
- [x] 第 3 层数量来自已完成第 2 层页面的 hotspots。
- [x] 代码不在 root ready 时猜测完整第 3 层数量。
- [x] 预生成暂停不影响已有页面浏览。
- [x] 预生成失败不影响其它已完成页面。

### 12.3 验收标准

- [x] 用户选 1 层时，只生成首页。
- [x] 用户选 2 层时，首页热点对应详情页会后台生成。
- [x] 用户选 3 层时，第 3 层会随着第 2 层识别结果逐步出现。
- [x] 页面显示的页面数量和真实识别结果一致。

## 13. 成功后扣费

### 13.1 代码修改项

- [x] 修改 `src/server/services/layer-demo-billing-service.ts`。
- [x] 扩展 `LayerDemoJob.billing`，支持 `status`。
- [x] 扩展 `LayerDemoJob.billing`，支持 `policy: "charge_on_success"`。
- [x] 新增 `prepareLayerDemoJobBilling()`。
- [x] 新增 `chargeLayerDemoJobOnSuccess()`。
- [x] 新增 `markLayerDemoJobFailedUncharged()`。
- [x] `chargeLayerDemoJobOnSuccess()` 保证幂等。
- [x] `chargeLayerDemoJobOnSuccess()` 只允许 ready job 扣费。
- [x] `chargeLayerDemoJobOnSuccess()` 余额不足时标记 `ready_unpaid` 或返回明确错误。
- [x] `markLayerDemoJobFailedUncharged()` 不调用 wallet refund。
- [x] 兼容旧的 `billing.chargedAt` 数据。
- [x] 修改 `app/api/layer-demo/session/create/route.ts`，不再创建 session 时立即扣 root_image。
- [x] 修改 `createPrefetchDetailJob()`，创建 detail job 时只 prepare billing。
- [x] 修改 `createLayerDemoDrillAsync()`，创建 detail job 时只 prepare billing。
- [x] 修改 `ensureLayerDemoTransitionJob()`，创建 transition job 时只 prepare billing。
- [x] 修改 `queueLayerDemoLoopVideoJob()`，创建 loop_video job 时只 prepare billing。
- [x] 修改 `runLayerDemoRootJob()`，root_image 成功后扣费。
- [x] 修改 `runLayerDemoDrillJob()`，detail_image 成功后扣费。
- [x] 修改 `runLayerDemoTransitionJob()`，transition_video 成功后扣费。
- [x] 修改 `runLayerDemoLoopVideoJob()`，loop_video 成功后扣费。
- [x] 修改失败路径，新 billing pending job 失败时标记 failed_uncharged。
- [x] 保留旧 charged job 失败后的 refund 兼容路径。

### 13.2 代码完成标准

- [x] 新创建的收费任务不会在 queued 阶段扣费。
- [x] 新创建的收费任务不会在 running 阶段扣费。
- [x] 新创建的收费任务只在 ready 后扣费。
- [x] 同一个 ready job 重复执行扣费函数不会重复扣费。
- [x] failed job 不会扣费。
- [x] skipped job 不会扣费。
- [x] 视频失败不会扣视频费用。
- [x] 图片成功、视频失败时只扣图片费用。
- [x] budget 的 chargedCredits 来自真实 charged billing。
- [x] 前端文案可以稳定写“失败不扣费”。

### 13.3 验收标准

- [x] 用户不会因为失败任务损失 credits。
- [x] 用户看到的已扣费只包含成功任务。
- [x] 失败任务在任务列表中显示未扣费。
- [x] 成功任务显示对应扣费 credits。

## 14. 预算暂停和继续生成

### 14.1 代码修改项

- [x] 新增 `app/api/layer-demo/session/continue/route.ts`。
- [x] continue 接口要求登录。
- [x] continue 接口校验 session 属于当前用户。
- [x] continue 接口接收新的 `budgetCapCredits`。
- [x] continue 接口 normalize 新预算。
- [x] continue 接口更新 session.generationSettings.budgetCapCredits。
- [x] continue 接口调用 planner。
- [x] continue 接口返回 session。
- [x] continue 接口返回 budget。
- [x] continue 接口返回 createdJobs。
- [x] 前端预算暂停状态显示“提高预算继续”。
- [x] 前端支持用户输入新的预算上限。
- [x] 前端点击继续后调用 continue 接口。
- [x] continue 成功后恢复轮询或刷新 session。

### 14.2 代码完成标准

- [x] 预算不足时不继续创建新收费任务。
- [x] 预算不足时已有 running job 不被强行中断。
- [x] 预算不足时已有 ready 页面仍可浏览。
- [x] 提高预算只影响后续任务。
- [x] 降低预算不撤销已扣费任务。
- [x] continue 接口不能操作别人的 session。

### 14.3 验收标准

- [x] 超出预算时系统暂停，而不是继续消耗。
- [x] 用户能看懂暂停原因。
- [x] 用户提高预算后可以继续预生成。
- [x] 用户不提高预算时，已有内容仍可用。

## 15. 前端工作流整合

### 15.1 代码修改项

- [x] 修改 `components/layer-demo/layer-demo-workbench.tsx` 引入 `useAuth()`。
- [x] `LayerDemoWorkbench` 读取 user、balance、ready、refreshAccount。
- [x] `LayerDemoWorkbench` 增加 generationSettings state。
- [x] `LayerDemoWorkbench` 增加 budgetSnapshot state。
- [x] `LayerDemoWorkbench` 增加 jobs 或 job summary state。
- [x] `LayerDemoWorkbench` 增加 confirm dialog state。
- [x] `generate()` 成功创建 session 后保存 budget。
- [x] `pollJob()` 收到 budget 后保存 budget。
- [x] session refresh 收到 budget 后保存 budget。
- [x] job failed 后 budget 仍更新。
- [x] reset 时重置 settings 到默认值或保留用户最近选择。
- [x] reset 时清空 budgetSnapshot。
- [x] 展示区域接入 Settings、BudgetCard、Progress。
- [x] 原有 stage 文案和新 progress 文案不冲突。
- [x] 原有 showcase 示例不受新收费设置影响，或明确只用于示例。

### 15.2 代码完成标准

- [x] 未登录用户不能提交真实生成。
- [x] 登录用户能看到余额。
- [x] 余额不足时生成按钮或确认按钮有明确限制。
- [x] `rootBusy`、`transitionPlaying` 等原有交互锁不被预算 UI 破坏。
- [x] 点击热点进入详情时仍遵守之前修过的转场和 drill 行为。
- [x] 隐藏模式 hover label 行为不被新设置 UI 影响。
- [x] 单词详情弹层关闭按钮不被新 UI 遮挡。

### 15.3 验收标准

- [x] 用户能从一个页面完成设置、确认、生成、查看进度、继续预算。
- [x] 生成设置和预算进度不会让 `/layer-demo` 变成复杂后台界面。
- [x] 画布仍然是主体验，设置和进度是辅助。

## 16. 文案和视觉细节

### 16.1 代码修改项

- [x] 增加设置摘要文案函数。
- [x] 增加预算说明文案函数。
- [x] 增加 job status label 映射。
- [x] 增加 job type label 映射。
- [x] 增加 billing status label 映射。
- [x] 文案统一使用 credits。
- [x] 人民币换算只作为辅助信息，避免主视觉里到处出现金额。
- [x] 失败文案使用“未扣费”。
- [x] 如果存在旧任务 refund 状态，文案使用“已退回”。
- [x] 移动端长文案缩短。
- [x] 桌面端任务详情可展开。

### 16.2 代码完成标准

- [x] 不出现“预计总价固定为...”这类误导文案。
- [x] 不出现“会消耗全部预算”这类误导文案。
- [x] 不承诺一开始就知道全部页面数。
- [x] 不把失败和已扣费混在一起。
- [x] 不把预算上限写成最终扣费。
- [x] 设置卡片字号、间距和现有页面协调。
- [x] 任务行数字使用 tabular-nums。

### 16.3 验收标准

- [x] 用户能理解预算、扣费、失败不扣费三者关系。
- [x] 用户能理解页面数会动态更新。
- [x] 用户能理解为什么系统暂停。
- [x] UI 看起来像产品功能，不像开发调试面板。

## 17. 数据兼容和迁移

### 17.1 代码修改项

- [x] 老 session 没有 `generationSettings` 时 fallback 默认值。
- [x] 老 session 没有 `budget` 时动态计算。
- [x] 老 jobs 没有 `billing.status` 时根据 `chargedAt/refundedAt` 推导。
- [x] 老 jobs 没有 `billing.policy` 时按旧策略兼容。
- [x] 老 jobs 已 charged 且 failed 时仍允许显示“已退回”或“待退回”。
- [x] 新 jobs 使用 `charge_on_success` policy。
- [x] 预算服务同时支持旧 job 和新 job。

### 17.2 代码完成标准

- [x] 打开旧的 layer demo 历史记录不崩溃。
- [x] 旧的已生成页面仍可浏览。
- [x] 旧的 transition 和 track 数据仍可使用。
- [x] 新字段缺失不会导致前端 blank screen。

### 17.3 验收标准

- [x] 用户之前生成过的图解书仍能打开。
- [x] 旧 session 会显示默认生成设置摘要。
- [x] 旧账务状态不会被错误展示为新策略未扣费。

## 18. 代码层面完成定义

- [x] 所有新增类型都有明确导出位置。
- [x] 所有新增组件 props 类型明确。
- [x] 所有新增服务函数职责单一。
- [x] 预算计算不散落在 React 组件里。
- [x] 扣费逻辑不散落在 route handler 里。
- [x] planner 负责创建后续任务，runner 负责执行单个任务。
- [x] task/status 是前端预算和进度刷新主来源。
- [x] UI 本地 preview 只用于服务端 budget 尚未返回前。
- [x] 老数据兼容路径存在。
- [x] 失败不扣费语义在 billing、budget、UI 三层一致。

## 19. 产品验收总清单

- [x] 用户能选择页面动效：关闭、仅首页、每页。
- [x] 用户能选择跳转视频：关闭、点击时、提前。
- [x] 用户能选择提前生成：只生成当前页、预生成 2 层、预生成 3 层。
- [x] 用户能设置预算上限。
- [x] 用户能在确认前看到预算说明。
- [x] 用户能知道预算上限不是最终扣费。
- [x] 用户能知道成功才扣费。
- [x] 用户能知道失败、取消、未开始不扣费。
- [x] 首页生成前，页面不展示虚假的后续总页数。
- [x] 首页生成后，页面展示真实发现的可点击物品数量。
- [x] 第 2 层页面数量来自 root 热点数量。
- [x] 第 3 层页面数量随着第 2 层识别结果动态更新。
- [x] 生成中能看到当前阶段。
- [x] 生成中能看到页面生成进度。
- [x] 生成中能看到页面动效进度。
- [x] 生成中能看到跳转视频进度。
- [x] 生成中能看到已扣费。
- [x] 生成中能看到预算剩余。
- [x] 失败任务显示未扣费。
- [x] 预算不足时系统暂停。
- [x] 预算不足时不继续创建新收费任务。
- [x] 用户提高预算后可以继续。
- [x] 视频失败不影响静态页可用。
- [x] 图片成功、视频失败时只扣图片。
- [x] 设置和进度 UI 不遮挡画布主要互动。
- [x] 移动端设置和进度可折叠或紧凑展示。
- [x] 整体视觉和现有单词卡片生成页一致。

## 20. 设置 UI 视觉修正

- [x] 设置区从输入框下方的大型双卡片布局改为 composer 内的紧凑工具条。
- [x] 桌面端设置控件使用轻量 pill 分组，不再使用四个厚重设置卡片。
- [x] 移动端默认只显示“生成设置”摘要行，点击“调整”后再展开控件。
- [x] 预算信息默认压缩为一行摘要，生成前不展示大面积指标网格。
- [x] 扣费明细只在有真实 budget、预算不足或 warning 时作为可展开辅助信息出现。
- [x] 生成进度从设置区分离，仅在有任务、budget 或状态消息时显示。
- [x] 设置、预算、按钮仍保留在同一个生成输入区域内，视觉结构对齐单词卡片生成页。
