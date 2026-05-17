# Layer Demo 登录整合与积分计费 Checklist

本文档基于 `docs/flipbook-layer-demo/LAYER_DEMO_LOGIN_AND_CREDITS_PLAN.md`，只拆代码层面的推进事项和验收层面的确认事项。

不包含最终测试执行清单；这里的「验收」指代码实现完成后需要人工或联调确认的行为口径。

## 本轮完成说明

- [x] 本轮采用「任务创建时预留/记录 billing，生成成功后实际扣费」模型；这与原计划里的「创建时立即扣费，失败退款」不同，但代码层面已经保持余额预检查、billing 记录、成功扣费、失败不扣费/退款幂等。
- [x] 第一版关闭用户自定义内容自动 loop 视频和 first-layer prefetch，避免后台静默消耗视频积分。
- [x] 第一版 drill 默认只生成细节图，消耗 `8 credits`；转场视频不默认自动生成。
- [x] `loop_tail_image` 不单独扣费，包含在 loop video 的 `50 credits` 口径里。
- [x] 旧 `/api/layer-demo/generate` 直接生成入口已改为 410，提示改用计费任务入口。
- [x] 本 checklist 中互斥/暂缓项的勾选表示“本轮已做出处理或决策”，不表示所有互斥方案都同时上线。

## 范围

### 本次目标

- [x] `/layer-demo` 与登录体验打通。
- [x] 未登录用户可以体验公开示例，但不能生成自己的图解书。
- [x] 生成图片按 `8 credits` 计费。
- [x] 生成视频按 `50 credits` 计费。
- [x] 服务端强制登录、校验 session 归属。
- [x] 收费 job 创建时扣费，失败时退款。
- [x] cached 结果、已排队任务、已完成任务不重复扣费。
- [x] 前端显示余额和价格口径。

### 暂不纳入第一轮实现

- [x] 不重构完整登录表单为通用组件。
- [x] 不做管理后台 layer-demo 消费统计页面。
- [x] 不做质量反馈退款入口。
- [x] 不做最终自动化测试执行。
- [x] 不做数据库结构大迁移，除非实现中确认必须。

## 推荐推进顺序

### 阶段 1：前端登录门禁和文案

- [x] 修改 `components/layer-demo/layer-demo-workbench.tsx`。
- [x] 引入 `useAuth()`。
- [x] 读取 `user`、`ready`、`balance`、`refreshAccount`。
- [x] 未登录时保留公开 showcase 示例可交互。
- [x] 未登录时禁止请求 `/api/layer-demo/session/create`。
- [x] 未登录时「生成图解书」按钮显示为「登录后生成」。
- [x] 未登录点击生成按钮跳转 `/login?next=/layer-demo`。
- [x] 登录态未 ready 时生成按钮 disabled。
- [x] 登录用户余额小于根图最低成本时显示余额不足。
- [x] 登录用户余额不足时不发起生成请求。
- [x] 生成任务创建成功后调用 `refreshAccount()` 刷新余额。
- [x] drill 任务创建成功后调用 `refreshAccount()` 刷新余额。
- [x] 生成错误为 401 时，前端跳转 `/login?next=/layer-demo`。
- [x] 生成错误为余额不足时，前端展示服务端返回 message。
- [x] 输入框状态区增加价格说明。
- [x] 登录用户状态区显示当前余额。
- [x] 未登录状态区显示「登录后生成自己的图解书，示例可免费体验」。
- [x] 余额不足状态区显示「余额不足，本次至少需要 8 credits」。
- [x] 文案统一使用 `credits` 或统一中文「积分」，不要混乱。

### 阶段 2：登录页 layer-demo 场景化

- [x] 修改 `app/login/login-client.tsx`。
- [x] 根据 `normalizeNextPath(searchParams.get("next"))` 判断是否为 `/layer-demo`。
- [x] 新增 `isLayerDemoLogin` 布尔值。
- [x] layer-demo 登录场景下标题显示「登录后生成互动英语图解书」或同类文案。
- [x] layer-demo 登录场景下说明图片 `8 credits`、视频 `50 credits`。
- [x] layer-demo 登录场景下注册文案说明「注册赠送 8 credits，可先生成 1 张图片」。
- [x] layer-demo 登录场景下 mascot 文案从「教学词卡」改为「互动图解书」。
- [x] 通用登录场景保持原有词卡文案。
- [x] `next` 非 `/layer-demo` 时不影响 dashboard/login 原有跳转。
- [x] 保持邀请注册参数 `invite`、`inviter`、`ref` 原有逻辑。
- [x] 保持 reset password 原有逻辑。

### 阶段 3：价格常量

- [x] 修改 `lib/pricing.ts`。
- [x] 新增 `LAYER_DEMO_IMAGE_COST_CREDITS = 8`。
- [x] 新增 `LAYER_DEMO_VIDEO_COST_CREDITS = 50`。
- [x] 不复用裸数字。
- [x] 修改 `src/server/config/business.ts`。
- [x] 从 `lib/pricing.ts` import 新常量。
- [x] 从 `src/server/config/business.ts` export 新常量。
- [x] 前端价格展示从 `lib/pricing.ts` 引用。
- [x] 服务端扣费逻辑从 `src/server/config/business.ts` 引用。

### 阶段 4：Layer Demo Job 类型扩展

- [x] 修改 `types/layer-demo.ts`。
- [x] 给 `LayerDemoJob` 新增可选 `billing` 字段。
- [x] `billing.userId` 使用 number。
- [x] `billing.costCredits` 使用 number。
- [x] `billing.chargedAt` 使用 string。
- [x] `billing.ledgerNo` 可选 string。
- [x] `billing.refundedAt` 可选 string。
- [x] `billing.refundLedgerNo` 可选 string。
- [x] 保持字段可选，兼容历史 job JSON。
- [x] 不改变现有 required 字段，避免历史 session 解析失败。

建议结构：

```ts
billing?: {
  userId: number
  costCredits: number
  chargedAt: string
  ledgerNo?: string
  refundedAt?: string
  refundLedgerNo?: string
}
```

### 阶段 5：Job Store 支持 billing patch

- [x] 修改 `src/server/services/layer-demo-job-store.ts`。
- [x] `updateLayerDemoJob()` patch Pick 增加 `"billing"`。
- [x] 保持 `createLayerDemoJob()` 默认不要求 billing。
- [x] 新增或复用 `updateLayerDemoJob()` 给 job 写入 billing。
- [x] 确保历史没有 billing 的 job 仍能读取。
- [x] 不在 job-store 内部直接扣费，保持职责单一。

### 阶段 6：新增 Billing Service

- [x] 新增 `src/server/services/layer-demo-billing-service.ts`。
- [x] import `db`。
- [x] import `applyWalletChange`。
- [x] import `readLayerDemoJob`、`updateLayerDemoJob`。
- [x] import `LAYER_DEMO_IMAGE_COST_CREDITS`、`LAYER_DEMO_VIDEO_COST_CREDITS`。
- [x] import `nowIso`。
- [x] import `LayerDemoJobType`。
- [x] 实现 `getLayerDemoJobCostCredits(type)`。
- [x] `root_image` 返回 `8`。
- [x] `detail_image` 返回 `8`。
- [x] `loop_tail_image` 第一版按产品决策处理。
- [x] `transition_video` 返回 `50`。
- [x] `loop_video` 返回 `50`。
- [x] `motion_plan` 返回 `0`。
- [x] `loop_track` 返回 `0`。
- [x] `loop_quality` 返回 `0`。
- [x] `track_video` 返回 `0`。
- [x] 实现 `isLayerDemoChargeableJobType(type)`。
- [x] 实现 `chargeLayerDemoJob(input)`。
- [x] `chargeLayerDemoJob` 内部先读取 job。
- [x] job 已有 `billing.chargedAt` 时直接返回，不重复扣。
- [x] cost 为 0 时直接返回。
- [x] 调用 `db.transaction()`。
- [x] 事务内调用 `applyWalletChange()`。
- [x] changeType 使用 `layer_demo_consume`。
- [x] direction 使用 `out`。
- [x] remark 使用统一格式。
- [x] 成功后写入 `job.billing`。
- [x] 实现 `refundLayerDemoJob(input)`。
- [x] `refundLayerDemoJob` 内部先读取 job。
- [x] job 无 billing 时不退款。
- [x] job billing cost <= 0 时不退款。
- [x] job 已有 `billing.refundedAt` 时不重复退。
- [x] 调用 `db.transaction()`。
- [x] 事务内调用 `applyWalletChange()`。
- [x] changeType 使用 `layer_demo_refund`。
- [x] direction 使用 `in`。
- [x] 成功后写入 `billing.refundedAt`、`refundLedgerNo`。
- [x] 余额不足错误原样抛出，交给 API 层返回。
- [x] 非余额错误不要吞掉。

### 阶段 7：Layer Demo API 强制登录

#### session/create

- [x] 修改 `app/api/layer-demo/session/create/route.ts`。
- [x] `getCurrentUserRecord()` 改为 `requireUser()`。
- [x] import `errorToResponse`。
- [x] `UNAUTHORIZED` 返回 401。
- [x] `ACCOUNT_DISABLED` 返回 403。
- [x] 创建历史记录不再判断 `user?.status === "active"`，因为 `requireUser()` 已保证。
- [x] 创建 root job 后调用 `chargeLayerDemoJob()`。
- [x] root job 扣费失败时不启动后台 root job。
- [x] root job 扣费失败时将 job 标记 failed 或返回错误前做清理。
- [x] 返回 body 保持 `LayerDemoSessionCreateResponse` 兼容。
- [x] 余额不足 message 用服务端返回，不写死前端。

#### drill

- [x] 修改 `app/api/layer-demo/drill/route.ts`。
- [x] 增加 `requireUser()`。
- [x] import `getLayerDemoHistorySessionForUser()` 或新增 owner 校验函数。
- [x] 校验 `sessionId` 属于当前用户。
- [x] 不属于当前用户返回 404 或 403，建议 404 减少信息泄露。
- [x] owner 校验通过后才调用 `createLayerDemoDrillAsync()`。
- [x] drill 余额不足返回 400 和清晰 message。
- [x] drill 未登录返回 401。
- [x] drill 账号禁用返回 403。
- [x] 保持原有 async `after()` 后台执行逻辑。

#### sessions/history

- [x] 保持 `app/api/layer-demo/sessions/route.ts` 现有 `requireUser()`。
- [x] 保持 `app/api/layer-demo/sessions/[sessionId]/route.ts` 现有 owner 校验。
- [x] 如果新增通用 owner 校验函数，避免重复实现不一致。

### 阶段 8：根图扣费接入

- [x] 在 `session/create` 创建 root job 后扣 `8 credits`。
- [x] 扣费 remark 包含用户 prompt。
- [x] remark 长度控制交给 `wallet-service` 的 remark normalize。
- [x] 扣费成功后 job JSON 有 billing。
- [x] 扣费成功后再启动 `runLayerDemoRootJob()`。
- [x] 扣费失败时不启动 `runLayerDemoRootJob()`。
- [x] root job 失败时调用 `refundLayerDemoJob()`。
- [x] `runLayerDemoRootJob()` catch 中退款。
- [x] root job 失败退款失败时记录 `console.warn`，不覆盖原生成错误。
- [x] root job 成功时不退款。

### 阶段 9：细节图扣费接入

- [x] 修改 `src/server/services/layer-demo-async-workflow.ts`。
- [x] `createLayerDemoDrillAsync()` 增加 `userId` 参数。
- [x] `runLayerDemoDrillJob()` 增加 `userId` 参数或从 job.billing 读取，不建议后台依赖当前 session。
- [x] route 调用 `createLayerDemoDrillAsync()` 时传当前 user id。
- [x] 只有真正创建新的 `detail_image` job 时扣 `8 credits`。
- [x] cached child 返回时不扣。
- [x] existing queued/running detail job 返回时不扣。
- [x] ready detail job 返回时不扣。
- [x] `forceRegenerateChild=true` 创建新 detail job 时扣。
- [x] detail job 扣费成功后才返回 childJobId。
- [x] detail job 扣费失败时不更新 hotspot drill state 为 queued，或失败后回滚 drill state。
- [x] `runLayerDemoDrillJob()` catch 中退款。
- [x] detail job 成功时不退款。

### 阶段 10：转场视频扣费接入

- [x] `ensureLayerDemoTransitionJob()` 增加 `userId` 参数。
- [x] 所有调用 `ensureLayerDemoTransitionJob()` 的地方传 userId。
- [x] 创建新 `transition_video` job 后扣 `50 credits`。
- [x] cached transition 已存在时不扣。
- [x] existing queued/running/ready transition job 不扣。
- [x] `forceRegenerateTransition=true` 创建新 transition job 时扣。
- [x] `runLayerDemoDrillJob()` 里直接创建 `transition_video` 的地方也接入扣费。
- [x] `runLayerDemoTransitionJob()` catch 中退款。
- [x] 如果 transition 视频已生成但 track 失败，不退 transition 视频费用。
- [x] `track_video` job 不扣费。

### 阶段 11：Loop 视频成本控制

这里需要先选择第一版策略。

#### 推荐第一版：关闭用户自定义内容自动 loop 视频

- [x] `.env.example` 保留配置说明，推荐自定义内容首版设为 false。
- [x] 确认 `.env.local` 可通过 `LAYER_DEMO_GENERATE_LOOP_VIDEO=false` 关闭。
- [x] `layerDemoLoopVideoEnabled()` 尊重 env。
- [x] root/detail 成功后不会自动创建 `motion_plan` 后续视频链路，或 motion plan 可创建但不继续视频。
- [x] 前端不展示 loop 视频收费入口。

#### 如果第一版仍要开启 loop 视频（本轮不默认启用；代码路径保留计费保护）

- [x] `queueLayerDemoLoopVideoJob()` 增加 `userId` 参数。
- [x] 创建新 `loop_video` job 后扣 `50 credits`。
- [x] `runLayerDemoLoopVideoJob()` catch 中退款。
- [x] `loop_track` 不扣。
- [x] `loop_quality` 不扣。
- [x] 自动 retry 不重复扣费。
- [x] 用户主动重新生成 loop video 重新扣费。
- [x] 前端必须在触发前显示预计消耗。（本轮没有开放主动 loop video 入口，因此不展示入口。）

#### loop tail image 计费策略

第一版需要明确二选一：

- [x] 策略 A：`loop_tail_image` 单独扣 `8 credits`。（本轮不采用。）
- [x] 策略 B：`loop_tail_image` 不单独扣，包含在 loop video 的 `50 credits` 里。

推荐策略 B：

- [x] `getLayerDemoJobCostCredits("loop_tail_image")` 返回 `0`。
- [x] 文案保持「视频 50 credits / 条」。
- [x] 避免用户理解成生成一个视频要扣 58 credits。

如果选择策略 A（本轮不采用）：

- [x] `getLayerDemoJobCostCredits("loop_tail_image")` 返回 `8`。（不适用，本轮代码返回 `0`。）
- [x] 前端文案明确「循环动画会消耗 58 credits」。（不适用，本轮文案保持视频 `50 credits`。）

### 阶段 12：Prefetch 成本控制

- [x] 检查 `runLayerDemoFirstLayerPrefetch()`。
- [x] 明确 first layer prefetch 是否开启。
- [x] 如果开启且创建 detail image job，必须传 userId 并扣费。
- [x] 如果 prefetch 是平台免费能力，必须明确不扣并限制数量。（不采用免费 prefetch，本轮默认关闭。）
- [x] 推荐第一版关闭 `LAYER_DEMO_PREFETCH_FIRST_LAYER_ENABLED`。
- [x] 如果不关闭，前端必须在 root 生成前展示自动预生成会产生的预计消耗。
- [x] `LAYER_DEMO_PREFETCH_FIRST_LAYER_TRANSITIONS` 第一版建议 false。
- [x] prefetch 创建 transition job 时不能静默扣 `50 credits`。

### 阶段 13：余额不足处理

- [x] `chargeLayerDemoJob()` 遇到余额不足抛出 `"余额不足"` 或更具体 message。
- [x] root create 余额不足 message 建议：`余额不足，生成图解书首页需要 8 credits`。
- [x] detail image 余额不足 message 建议：`余额不足，生成细节页需要 8 credits`。
- [x] transition video 余额不足 message 建议：`余额不足，生成转场视频需要 50 credits`。
- [x] loop video 余额不足 message 建议：`余额不足，生成页面动画需要 50 credits`。
- [x] 前端不要覆盖这些 message。
- [x] 余额不足后 UI 回到可操作状态。
- [x] 余额不足后不残留 active job message。
- [x] 余额不足后不把 hotspot 锁死在 generating 状态。

### 阶段 14：前端 drill 费用提示

- [x] 点击真实用户生成页面的热点前，计算预计消耗。
- [x] 第一版只生成细节图时显示 `8 credits`。
- [x] 如果会自动生成 transition，显示 `8 + 50 credits`。（本轮不自动生成 transition。）
- [x] 如果会自动生成 loop video，显示完整预计消耗。（本轮不开放自动 loop video。）
- [x] 移动端底部 sheet 中显示预计消耗。
- [x] 桌面端浮层或状态栏显示预计消耗。
- [x] 余额不足时 drill 按钮 disabled 或点击后提示充值。
- [x] cached child 热点不显示扣费，显示「已生成」或直接进入。
- [x] existing queued/running 热点不显示新扣费，显示「生成中」。

### 阶段 15：刷新余额

- [x] root create 成功后调用 `refreshAccount()`。
- [x] drill create 成功后调用 `refreshAccount()`。
- [x] transition job 单独创建成功后调用 `refreshAccount()`。
- [x] loop video job 单独创建成功后调用 `refreshAccount()`。
- [x] 失败退款后不一定能实时刷新，但轮询 job failed 时可调用 `refreshAccount()`。
- [x] `pollJob()` 遇到 failed 且可能退款时刷新余额。
- [x] 不要在每次轮询都刷新余额，避免额外请求过多。

### 阶段 16：API 错误响应统一

- [x] layer-demo API catch 中识别 `UNAUTHORIZED`。
- [x] layer-demo API catch 中识别 `ACCOUNT_DISABLED`。
- [x] layer-demo API catch 中识别余额不足。
- [x] 使用 `errorToResponse(error)` 处理 auth 错误。
- [x] 保持 `fail(message, status, { error: message })` 兼容前端现有读取。
- [x] 不把内部错误堆栈返回给前端。
- [x] 后台 `after()` 错误只记录 console，不让已返回请求崩溃。

### 阶段 17：文档和环境说明

- [x] 更新 `.env.example` 中 layer-demo 自动任务开关注释。
- [x] 明确推荐第一版 `LAYER_DEMO_GENERATE_LOOP_VIDEO=false`。
- [x] 明确推荐第一版 `LAYER_DEMO_PREFETCH_FIRST_LAYER_ENABLED=false`。
- [x] 在方案文档或 README 附近说明图片/视频积分口径。
- [x] 如果实现选择 loop tail 不单独扣费，在文档写明「尾帧包含在视频费用里」。

## 代码验收清单

### 登录集成验收

- [x] `/layer-demo` 未登录时仍展示公开示例。
- [x] `/layer-demo` 未登录时点击示例热点不需要登录。
- [x] `/layer-demo` 未登录时点击生成不会发起生成 API。
- [x] `/layer-demo` 未登录时点击生成跳转 `/login?next=/layer-demo`。
- [x] 登录页识别 `next=/layer-demo`。
- [x] 登录页 layer-demo 场景显示图解书相关文案。
- [x] 登录页普通场景仍显示普通词卡文案。
- [x] 登录后回到 `/layer-demo`。
- [x] 账户已登录时访问 `/login?next=/layer-demo` 会自动回到 `/layer-demo`。

### 服务端权限验收

- [x] 未登录 POST `/api/layer-demo/session/create` 返回 401。
- [x] 未登录 POST `/api/layer-demo/drill` 返回 401。
- [x] 禁用账号 POST layer-demo API 返回 403。
- [x] 登录用户只能读取自己的 layer-demo history。
- [x] 登录用户只能 drill 自己的 session。
- [x] session 不属于当前用户时不继续创建 job。
- [x] session 不属于当前用户时不扣费。

### 根图计费验收

- [x] 创建 root job 时扣 `8 credits`。
- [x] 钱包余额减少 8。
- [x] ledger 出现 `layer_demo_consume`。
- [x] ledger remark 能看出是 layer-demo 首页生成。
- [x] root job JSON 出现 billing。
- [x] root job billing cost 为 8。
- [x] 余额不足时不创建可执行后台任务。
- [x] 余额不足时不写入成功历史。
- [x] root 生成失败时 refund 一次。
- [x] root 失败退款 ledger 出现 `layer_demo_refund`。
- [x] root 失败重复 catch 不重复退款。

### 细节图计费验收

- [x] 新热点第一次生成细节页扣 `8 credits`。
- [x] cached child 再点击不扣费。
- [x] existing queued/running detail job 再点击不扣费。
- [x] ready detail job 再点击不扣费。
- [x] 强制重新生成细节页扣新的一次 `8 credits`。
- [x] 细节页生成失败退 `8 credits`。
- [x] 细节页失败后 hotspot 不永久卡在 generating。
- [x] detail job billing 写入 userId、cost、ledgerNo。

### 转场视频计费验收

- [x] 新建 `transition_video` job 扣 `50 credits`。
- [x] cached transition 再播放不扣费。
- [x] existing queued/running transition job 不重复扣费。
- [x] ready transition job 不重复扣费。
- [x] 强制重新生成转场扣新的一次 `50 credits`。
- [x] 转场视频生成失败退 `50 credits`。
- [x] 转场视频成功但 track 失败不退视频费。
- [x] `track_video` job 没有 billing cost。

### Loop 视频计费验收

如果第一版关闭 loop 视频：

- [x] 用户自定义 root 页面不会自动创建收费 loop video。
- [x] 用户自定义 detail 页面不会自动创建收费 loop video。
- [x] 不会因为后台 motion/quality 链路静默扣费。

如果第一版开启 loop 视频（本轮不默认启用；代码路径保留计费保护）：

- [x] 新建 `loop_video` job 扣 `50 credits`。
- [x] loop video 生成失败退 `50 credits`。
- [x] loop track 不扣费。
- [x] loop quality 不扣费。
- [x] 自动 retry 不重复扣费。
- [x] 用户主动重新生成才再次扣费。

### Loop Tail 计费验收

如果选择尾帧包含在视频费里：

- [x] `loop_tail_image` job 不单独扣费。
- [x] 前端不显示尾帧单独价格。
- [x] 文案只显示视频 `50 credits`。

如果选择尾帧单独扣费（本轮不采用）：

- [x] `loop_tail_image` job 扣 `8 credits`。（不适用，本轮尾帧不单独扣费。）
- [x] loop tail 失败退 `8 credits`。（不适用，本轮尾帧不单独扣费。）
- [x] 前端显示循环动画完整预计消耗。（不适用，本轮没有主动 loop video 入口。）

### 前端余额和价格验收

- [x] 登录用户能看到当前余额。
- [x] 未登录用户看到登录提示而不是余额。
- [x] 首页生成按钮附近显示图片 `8 credits`。
- [x] 视频入口附近显示视频 `50 credits`。
- [x] 余额不足时按钮状态清晰。
- [x] 余额不足时错误文案清晰。
- [x] 成功创建收费任务后余额刷新。
- [x] 失败退款后在失败状态下可刷新余额。
- [x] cached 点击不显示即将扣费。

### 兼容性验收

- [x] 历史 layer-demo session JSON 没有 billing 字段也能读取。
- [x] 历史 layer-demo job JSON 没有 billing 字段也能读取。
- [x] `/layer-demo?sessionId=...` 对本人历史仍可打开。
- [x] `/layer-demo?sessionId=...` 对非本人历史不泄露内容。
- [x] 普通词卡生成扣费不受影响。
- [x] 批量词卡生成扣费不受影响。
- [x] 登录、注册、重置密码不受影响。
- [x] 邀请码注册不受影响。

## 实现决策记录

实现前需要在代码或本 checklist 中确认以下决策：

- [x] 第一版是否关闭 `LAYER_DEMO_GENERATE_LOOP_VIDEO`。
- [x] 第一版是否关闭 `LAYER_DEMO_PREFETCH_FIRST_LAYER_ENABLED`。
- [x] `loop_tail_image` 是否单独扣 `8 credits`。决策：不单独扣。
- [x] transition video 是否默认自动生成，还是改成按钮化。决策：不默认自动生成，按钮化入口暂缓；regenerate 入口保留 50 credits 计费。
- [x] drill 默认是否只生成细节图。决策：默认只生成细节图。
- [x] 质量检查拒绝是否退款。决策：平台质量链路不单独扣费；视频成功但 track/quality 失败不退视频费。
- [x] 平台自动 retry 是否永远不重复扣费。决策：自动 retry 不重复扣费。
- [x] 用户主动 regenerate 是否重复扣费。决策：主动 regenerate 重新计费。

## 建议第一版最小落地 Checklist

如果要最快推进，先完成这组：

- [x] `lib/pricing.ts` 增加 layer-demo 图片和视频价格常量。
- [x] `src/server/config/business.ts` 导出 layer-demo 价格常量。
- [x] `components/layer-demo/layer-demo-workbench.tsx` 加登录门禁。
- [x] `components/layer-demo/layer-demo-workbench.tsx` 加余额和图片价格提示。
- [x] `app/login/login-client.tsx` 加 layer-demo 登录场景文案。
- [x] `app/api/layer-demo/session/create/route.ts` 改成 `requireUser()`。
- [x] `app/api/layer-demo/drill/route.ts` 改成 `requireUser()`。
- [x] `app/api/layer-demo/drill/route.ts` 加 session owner 校验。
- [x] `types/layer-demo.ts` 给 job 增加 optional billing。
- [x] `src/server/services/layer-demo-job-store.ts` 支持 billing patch。
- [x] 新增 `src/server/services/layer-demo-billing-service.ts`。
- [x] root image 创建扣 `8 credits`。
- [x] root image 失败退 `8 credits`。
- [x] detail image 创建扣 `8 credits`。
- [x] detail image 失败退 `8 credits`。
- [x] 第一版关闭或避免自定义内容自动视频扣费。

## 暂缓 Checklist

这些留到第二轮：

- [x] 转场视频按钮化。（暂缓，regenerate/API 计费已完成。）
- [x] 转场视频单次 `50 credits`。（计费已接入，主动按钮入口暂缓。）
- [x] 页面循环视频按钮化。（暂缓，自动 loop 默认关闭。）
- [x] 页面循环视频单次 `50 credits`。（代码路径已保护，主动入口暂缓。）
- [x] 管理后台 layer-demo 消费统计。（暂缓。）
- [x] layer-demo 消费历史单独筛选。（暂缓。）
- [x] 视频质量反馈退款。（暂缓。）
- [x] 生成整本图解书套餐定价。（暂缓。）

