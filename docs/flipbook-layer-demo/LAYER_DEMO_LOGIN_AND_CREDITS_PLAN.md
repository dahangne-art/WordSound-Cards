# Layer Demo 登录整合与积分计费实施方案

## 背景

当前 `/layer-demo` 已经具备完整的互动图解书体验：输入场景、生成根插画、识别可点击物品、点击物品生成细节页、生成转场视频、生成页面循环动画、追踪对象并做质量检查。

但它现在更像一个公开 Demo：

- `/layer-demo` 页面有登录入口，但页面本身不强制登录。
- `/api/layer-demo/session/create` 会读取当前用户，只在用户已登录时写入历史记录；未登录也能创建生成任务。
- `/api/layer-demo/drill`、转场、循环动画等链路没有钱包扣费。
- 普通词卡生成已有成熟的钱包计费链路，默认一张图 `8 credits`。

这次要做的目标是：

1. 把 `/layer-demo` 的体验和登录放到一起，用户不需要在登录页和 Demo 页之间来回跳。
2. 互动图解书生成图片消耗 `8 credits`。
3. 生成视频消耗 `50 credits`。
4. 梳理还有哪些动作需要积分，避免有成本的后台任务免费跑。

## 结论先行

建议采用「同页体验 + 登录门禁 + 服务端扣费」方案：

- `/layer-demo` 保留可互动示例，未登录用户可以看示例、点示例，但真正生成自己的图解书时必须登录。
- 登录页在 `next=/layer-demo` 时显示 layer-demo 的专属登录上下文：标题、用途、积分说明和体验入口，不做一个孤立登录页。
- 所有扣费必须放在服务端创建任务的入口，不放在前端按钮逻辑里。
- 图片类任务统一按 `8 credits`。
- 视频类任务统一按 `50 credits`。
- 纯 CPU/本地追踪、质量检查、历史读取、播放、导航、示例交互不扣积分。

## 当前相关代码位置

### 登录相关

- `app/login/page.tsx`
  - 登录页服务端入口。
- `app/login/login-client.tsx`
  - 登录、注册、重置密码 UI。
  - 当前已经读取 `next` 参数，登录后跳转到目标路径。
- `lib/auth-context.tsx`
  - 客户端登录态、余额、刷新账号信息。
- `components/dashboard/require-auth.tsx`
  - Dashboard 使用的客户端登录门禁。

### Layer Demo 页面相关

- `app/layer-demo/page.tsx`
  - `/layer-demo` 页面入口。
  - 当前渲染 `SiteHeader`、`MobileHeader` 和 `LayerDemoWorkbench`。
- `components/layer-demo/layer-demo-workbench.tsx`
  - 核心交互 UI。
  - 调 `/api/layer-demo/session/create` 创建根页面任务。
  - 调 `/api/layer-demo/drill` 创建细节页/转场任务。
  - 轮询 `/api/layer-demo/task/status`。

### Layer Demo 服务端任务相关

- `app/api/layer-demo/session/create/route.ts`
  - 创建根页面任务。
  - 当前使用 `getCurrentUserRecord()`，未登录也可以继续。
  - 登录用户才写历史。
- `app/api/layer-demo/drill/route.ts`
  - 点击热点后创建细节页和转场任务。
  - 当前没有登录校验，也没有扣费。
- `src/server/services/layer-demo-async-workflow.ts`
  - 异步任务编排。
  - 关键任务类型：
    - `root_image`
    - `detail_image`
    - `motion_plan`
    - `loop_tail_image`
    - `loop_video`
    - `loop_track`
    - `loop_quality`
    - `transition_video`
    - `track_video`
- `src/server/services/layer-demo-job-store.ts`
  - layer-demo job JSON 存储。
- `src/server/services/layer-demo-history-service.ts`
  - 登录用户的 layer-demo 历史记录。
- `types/layer-demo.ts`
  - layer-demo session/job 类型定义。

### 钱包与普通生图计费相关

- `lib/pricing.ts`
  - 当前 `GENERATION_COST_CREDITS = 8`。
- `src/server/config/business.ts`
  - 服务端导出业务配置。
- `src/server/services/wallet-service.ts`
  - `applyWalletChange()` 是钱包扣费/入账核心函数。
- `src/server/services/generation-service.ts`
  - 普通单张图生成已经按 `getGenerationCost(provider)` 扣费。
  - 失败时会自动退回。
- `src/server/services/generation-batch-service.ts`
  - 批量生图扣费和失败退款。

## 页面和登录怎么放到一起

### 推荐交互

用户访问 `/layer-demo`：

1. 页面仍然展示当前的互动示例。
2. 未登录用户可以：
   - 看示例。
   - 点击示例热点。
   - 进入示例细节页。
3. 未登录用户点击「生成图解书」时：
   - 不直接请求生成 API。
   - 在当前页面打开登录面板，或跳到 `/login?next=/layer-demo`。
4. 登录页如果发现 `next=/layer-demo`：
   - 不显示通用「继续生成教学词卡」文案。
   - 显示「登录后生成互动英语图解书」文案。
   - 明确写：图片 `8 credits`，视频 `50 credits`。
5. 登录成功后回到 `/layer-demo`，用户继续输入场景生成。

### 最快落地版本

最快可先做「跳转登录 + 登录页上下文化」：

- `/layer-demo` 页面保持现有结构。
- `LayerDemoWorkbench` 使用 `useAuth()`。
- 未登录时，生成按钮显示「登录后生成」。
- 点击按钮跳转 `/login?next=/layer-demo`。
- `app/login/login-client.tsx` 根据 `next` 判断是否为 layer-demo 登录场景，切换文案和说明。

这个版本改动小，风险最低，不会把复杂登录表单嵌进 layer-demo 页面。

### 更完整版本

后续可以做「同页登录面板」：

- 把 `LoginForm` 从 `app/login/login-client.tsx` 抽成可复用组件，例如：
  - `components/auth/auth-form.tsx`
  - `components/auth/login-context-panel.tsx`
- `/login` 使用这个表单。
- `/layer-demo` 未登录时也可以在 workbench 旁边或弹窗里使用同一个表单。
- 登录成功后不刷新页面，直接 `refreshAccount()`，用户继续生成。

这个版本体验更顺，但改动范围更大。建议第一阶段先做最快版本，验证计费闭环后再抽组件。

## 积分定价口径

新增常量建议放在 `lib/pricing.ts`：

```ts
export const LAYER_DEMO_IMAGE_COST_CREDITS = 8
export const LAYER_DEMO_VIDEO_COST_CREDITS = 50
```

然后在 `src/server/config/business.ts` 里继续导出，供服务端使用：

```ts
export {
  LAYER_DEMO_IMAGE_COST_CREDITS,
  LAYER_DEMO_VIDEO_COST_CREDITS,
}
```

不要把数字散落写在 API 或组件里。

## 哪些 Layer Demo 动作需要积分

### 应该扣 8 credits 的图片任务

这些任务会调用图片模型或生成新图片，应扣 `8 credits`：

1. `root_image`
   - 入口：`/api/layer-demo/session/create`
   - 作用：用户输入主题后生成互动图解书首页。
   - 建议扣费：`8 credits`
2. `detail_image`
   - 入口：`/api/layer-demo/drill`
   - 作用：点击某个热点后生成下一层细节页。
   - 建议扣费：`8 credits`
3. `loop_tail_image`
   - 入口：后台由 `motion_plan` 后续自动排队。
   - 作用：为页面循环动画生成尾帧。
   - 建议扣费：`8 credits`
   - 注意：这是自动后台任务，不能在前端按钮扣，要在创建 job 时扣。

### 应该扣 50 credits 的视频任务

这些任务会调用视频模型，应扣 `50 credits`：

1. `transition_video`
   - 入口：点击热点后，或者细节页已存在时补生成转场。
   - 作用：从父页面转到细节页的动画。
   - 建议扣费：`50 credits`
2. `loop_video`
   - 入口：后台由 `loop_tail_image` 后续自动排队。
   - 作用：生成页面内循环动画。
   - 建议扣费：`50 credits`

### 不建议扣积分的任务

这些任务主要是本地计算、质量判断、状态读取或 UI 行为，不建议扣：

1. `motion_plan`
   - 当前是规则预设生成，没有明显外部成本。
   - 如果未来改成大模型规划，再评估是否收费。
2. `loop_track`
   - 对 loop 视频做对象追踪。
   - 属于后处理，不直接向用户单独收费。
3. `loop_quality`
   - 质量检查。
   - 当前可能调用视觉模型，但它是平台质量保障，建议计入已收的视频费用里，不单独扣。
4. `track_video`
   - 对转场视频追踪轮廓。
   - 属于转场视频的后处理，建议包含在 `transition_video` 的 `50 credits` 中。
5. 读取历史、轮询任务、播放视频、切换层级、点击公开示例。
   - 不扣积分。

## 计费实现方式

### 原则

1. 服务端扣费。
2. 创建 job 时扣费。
3. job 失败时退款。
4. 已存在缓存结果时不重复扣费。
5. 已排队或运行中的 job 不重复扣费。
6. 重试失败 job 时是否扣费要明确：
   - 平台自动重试：不额外扣。
   - 用户主动强制重新生成：重新扣。

## 推荐新增服务文件

新增：

`src/server/services/layer-demo-billing-service.ts`

职责：

- 判断 job 类型价格。
- 扣 layer-demo credits。
- job 失败退款。
- 防止重复退款。
- 生成统一 ledger remark。

示例接口设计：

```ts
export function getLayerDemoJobCostCredits(type: LayerDemoJobType) {
  if (type === "root_image") return LAYER_DEMO_IMAGE_COST_CREDITS
  if (type === "detail_image") return LAYER_DEMO_IMAGE_COST_CREDITS
  if (type === "loop_tail_image") return LAYER_DEMO_IMAGE_COST_CREDITS
  if (type === "transition_video") return LAYER_DEMO_VIDEO_COST_CREDITS
  if (type === "loop_video") return LAYER_DEMO_VIDEO_COST_CREDITS
  return 0
}
```

建议扣费接口：

```ts
export async function chargeLayerDemoJob(input: {
  executor: Executor
  userId: number
  sessionId: string
  jobId: string
  jobType: LayerDemoJobType
  remark: string
}) {
  const credits = getLayerDemoJobCostCredits(input.jobType)
  if (credits <= 0) return null

  return applyWalletChange(input.executor, {
    userId: input.userId,
    changeType: "layer_demo_consume",
    direction: "out",
    credits,
    remark: input.remark,
  })
}
```

建议退款接口：

```ts
export async function refundLayerDemoJob(input: {
  executor: Executor
  userId: number
  sessionId: string
  jobId: string
  jobType: LayerDemoJobType
  remark: string
}) {
  const credits = getLayerDemoJobCostCredits(input.jobType)
  if (credits <= 0) return null

  return applyWalletChange(input.executor, {
    userId: input.userId,
    changeType: "layer_demo_refund",
    direction: "in",
    credits,
    remark: input.remark,
  })
}
```

### 为什么不直接复用 `generation_consume`

不建议把 layer-demo 也记为 `generation_consume`，因为普通词卡的 `generationRecords` 有 `relatedGenerationId`，而 layer-demo 的 job/session 是另一套存储。

建议新增账本类型：

- `layer_demo_consume`
- `layer_demo_refund`

现有 `credit_ledger.change_type` 是 varchar，不需要数据库枚举迁移。

### 是否需要数据库迁移

最低成本版本不需要迁移。

原因：

- 钱包余额和账本已存在。
- `credit_ledger.change_type` 是字符串。
- layer-demo job 现在是 JSON 文件，可在 job JSON 里加可选字段。

但为了防重复退款和审计清晰，建议给 `LayerDemoJob` 增加可选 billing 字段：

```ts
billing?: {
  userId: number
  costCredits: number
  chargedAt: string
  refundedAt?: string
  ledgerNo?: string
  refundLedgerNo?: string
}
```

这只是 TypeScript 类型和 JSON 内容变化，不需要数据库迁移。

## Job 创建处如何接入扣费

### 第一步：让 layer-demo 必须登录

修改 `app/api/layer-demo/session/create/route.ts`：

- `getCurrentUserRecord()` 改为 `requireUser()`。
- 未登录直接返回 401。
- 不再允许匿名生成。

修改 `app/api/layer-demo/drill/route.ts`：

- 增加 `requireUser()`。
- 校验这个 session 属于当前用户。
- 只有 session owner 可以继续 drill。

可用现有函数：

- `getLayerDemoHistorySessionForUser({ userId, sessionId })`

或者新增轻量函数：

```ts
assertLayerDemoSessionOwner({
  userId,
  sessionId,
})
```

### 第二步：创建根页面扣图片费

入口：

- `app/api/layer-demo/session/create/route.ts`
- 或更内聚地放进 `createLayerDemoSessionAsync()`

推荐放在 route 层的理由：

- route 层已经拿到 user。
- 当前 `createLayerDemoSessionAsync()` 不知道用户是谁。
- 改动最小。

流程：

1. `const user = await requireUser()`
2. 创建 session 和 root job。
3. 对 root job 扣 `8 credits`。
4. 写 layer-demo 历史。
5. 启动后台 root job。

更严谨的做法是「创建 session + 创建 job + 扣费」在一个事务或补偿逻辑里完成。但 layer-demo session/job 是文件系统，钱包是数据库，不能天然同事务。建议顺序如下：

1. 先检查钱包余额。
2. 写 session/job。
3. 扣费。
4. 如果扣费失败，标记 job failed，并返回余额不足。

### 第三步：创建细节页扣图片费

入口：

- `createLayerDemoDrillAsync()`

只在真正创建新的 `detail_image` job 时扣 `8 credits`。

不扣费情况：

- 已有 cached child。
- 已有 running detail job。
- 已有 ready detail job。

扣费情况：

- `forceRegenerateChild=true`
- 或没有任何可复用细节页，需要新建 `detail_image` job。

### 第四步：创建转场视频扣视频费

入口：

- `ensureLayerDemoTransitionJob()`
- `runLayerDemoDrillJob()` 中创建 `transition_video`

只在真正创建新的 `transition_video` job 时扣 `50 credits`。

不扣费情况：

- cached transition 已存在。
- 已有 queued/running/ready transition job。

扣费情况：

- 创建新的 `transition_video` job。
- 用户主动 `forceRegenerateTransition=true`。

### 第五步：创建 loop_tail_image 扣图片费

入口：

- `queueLayerDemoLoopTailJob()`

只在真正创建新的 `loop_tail_image` job 时扣 `8 credits`。

不扣费情况：

- 已有 queued/running job。
- 已有 ready job 且不是依赖重跑。

注意：

- `loop_tail_image` 是后台自动排队，用户不一定知道会扣。
- 所以前端必须提前告知「每个页面如生成动效，会额外包含尾帧图和循环视频费用」。
- 如果产品上暂时不想一开始就收很多，可以第一阶段关闭自动 loop 视频：
  - `.env.local` 设置 `LAYER_DEMO_GENERATE_LOOP_VIDEO=false`
  - 或只对根页面生成 loop。

### 第六步：创建 loop_video 扣视频费

入口：

- `queueLayerDemoLoopVideoJob()`

只在真正创建新的 `loop_video` job 时扣 `50 credits`。

不扣费情况：

- 已有 queued/running job。
- 已有 ready job。
- 平台自动 retry 同一个失败 job 时不额外扣，除非创建的是用户主动重生成任务。

## 失败退款如何做

图片/视频任务失败时，应自动退款：

- `runLayerDemoRootJob()` catch
- `runLayerDemoDrillJob()` catch
- `runLayerDemoTransitionJob()` catch
- `runLayerDemoLoopTailJob()` catch
- `runLayerDemoLoopVideoJob()` catch

退款规则：

1. job 有 `billing.costCredits > 0` 才退。
2. job 没有 `billing.refundedAt` 才退。
3. 成功生成但后处理失败是否退，要按收费对象判断：
   - `transition_video` 已生成，但 `track_video` 失败：不退视频费，因为视频已生成；追踪属于后处理。
   - `loop_video` 已生成，但 `loop_quality` 拒绝：建议不退，或者给产品规则“质量拒绝退回视频费”。这个需要业务决策。

建议第一版：

- 上游图片/视频生成失败：退。
- 后处理失败：不退。
- 质量检查拒绝：不退，但页面回退为静态图；后续可做质量反馈退款。

## 前端余额和价格提示怎么加

### LayerDemoWorkbench 需要读取登录态

在 `components/layer-demo/layer-demo-workbench.tsx`：

```ts
import { useAuth } from "@/lib/auth-context"
import {
  LAYER_DEMO_IMAGE_COST_CREDITS,
  LAYER_DEMO_VIDEO_COST_CREDITS,
} from "@/lib/pricing"
```

组件内部：

```ts
const { user, ready, balance, refreshAccount } = useAuth()
```

按钮逻辑：

- `!ready`：按钮 disabled，显示 loading。
- `ready && !user`：按钮显示「登录后生成」。
- `ready && user && balance < LAYER_DEMO_IMAGE_COST_CREDITS`：按钮 disabled 或跳充值，显示余额不足。
- 生成成功创建任务后调用 `refreshAccount()`，刷新余额。
- drill 创建任务后也调用 `refreshAccount()`。

### 价格展示建议

在输入框底部状态区域加一行小字：

```text
生图 8 credits / 张 · 视频 50 credits / 条 · 当前余额 X credits
```

未登录时：

```text
登录后生成自己的图解书；示例可免费体验
```

余额不足时：

```text
余额不足，本次至少需要 8 credits
```

### Drill 前提示

点击热点可能触发：

- 细节页图片：`8 credits`
- 转场视频：`50 credits`
- 细节页 loop 尾帧：`8 credits`
- 细节页 loop 视频：`50 credits`

如果全部自动开启，一次点击理论上可能消耗 `116 credits`：

```text
8 细节页图片 + 50 转场视频 + 8 页面尾帧 + 50 页面循环视频 = 116 credits
```

这对用户很重，建议第一版不要默认让每次点击都自动生成所有视频。更稳的商业口径：

- 点击热点默认只生成细节图：`8 credits`。
- 进入细节页后提供「生成转场动画」按钮：`50 credits`。
- 页面内循环动画单独按钮：`50 credits`，尾帧图成本可以计入这个功能包，或明确显示 `58 credits`。

如果产品坚持所有视频自动生成，就必须在按钮附近提前展示完整预计消耗。

## 推荐产品计费拆法

### 第一阶段，快速上线

1. 根页面生成：`8 credits`
2. 点击热点生成细节页：`8 credits`
3. 转场视频暂时不自动生成，或只对示例保留。
4. loop 视频暂时关闭或不对用户自定义内容自动生成。

优点：

- 费用可理解。
- 注册赠送 `8 credits` 正好能体验一次生图。
- 不会出现用户点击一次扣上百 credits 的冲击。

### 第二阶段，加入视频

1. 「生成转场视频」按钮：`50 credits`
2. 「生成页面循环动画」按钮：`50 credits`
3. 如果循环动画需要尾帧图：
   - 方案 A：视频按钮实际扣 `58 credits`，文案写清楚。
   - 方案 B：仍扣 `50 credits`，尾帧图作为视频生成成本内置。

建议方案 B，用户更容易理解：

```text
图片 8 credits / 张
视频 50 credits / 条
```

也就是说，loop tail image 虽然技术上是图片，但对用户不单独计费，包含在视频包里。

### 第三阶段，质量反馈和退款规则

加入：

- 视频生成失败自动退 `50 credits`。
- 图片生成失败自动退 `8 credits`。
- 质量明显失败可申请退款。
- 管理后台显示 layer-demo 消费和退款。

## 需要避免的坑

### 1. 前端扣费无效

不能只在前端判断余额或显示价格。用户可以绕过前端直接调 API，所以扣费必须在服务端。

### 2. 后台自动任务无限扣费

`runLayerDemoRootJob()` 会自动触发：

- first layer prefetch
- motion plan
- loop tail
- loop video
- loop track
- loop quality

如果不控制，用户只点一次「生成图解书」，后台可能自动生成多个细节页、多条视频，导致大量扣费。

建议先做开关：

```env
LAYER_DEMO_PREFETCH_FIRST_LAYER_ENABLED=false
LAYER_DEMO_GENERATE_LOOP_VIDEO=false
```

或者把自动任务设为免费内部预热，但这会有平台成本，需要业务确认。

### 3. 失败退款重复执行

后台任务可能重试，catch 可能多次触发。必须在 job billing 字段里记录 `refundedAt`，避免重复退款。

### 4. cached 内容不能重复扣

用户重复点击已生成的热点，如果直接进入 cached child，不应扣费。

### 5. 登录历史归属必须校验

`/api/layer-demo/drill` 必须确认 session 属于当前用户，否则用户可以拿别人的 `sessionId` 继续生成。

## 快速推进顺序

### Step 1：只做登录门禁和文案

改动文件：

- `components/layer-demo/layer-demo-workbench.tsx`
- `app/login/login-client.tsx`

内容：

- 未登录生成按钮改成「登录后生成」。
- 点击跳 `/login?next=/layer-demo`。
- 登录页在 layer-demo next 场景显示专属文案。
- 不改服务端计费。

验收：

- 未登录访问 `/layer-demo` 可以看示例。
- 未登录点击生成会去登录。
- 登录后回到 `/layer-demo`。

### Step 2：服务端强制登录

改动文件：

- `app/api/layer-demo/session/create/route.ts`
- `app/api/layer-demo/drill/route.ts`

内容：

- `session/create` 使用 `requireUser()`。
- `drill` 使用 `requireUser()`。
- `drill` 校验 session owner。

验收：

- 未登录直接 POST `/api/layer-demo/session/create` 返回 401。
- 未登录直接 POST `/api/layer-demo/drill` 返回 401。
- 登录用户可以创建自己的 session。
- A 用户不能 drill B 用户 session。

### Step 3：新增价格常量

改动文件：

- `lib/pricing.ts`
- `src/server/config/business.ts`

内容：

- 增加 `LAYER_DEMO_IMAGE_COST_CREDITS = 8`
- 增加 `LAYER_DEMO_VIDEO_COST_CREDITS = 50`

验收：

- TypeScript 可以正常 import。
- 前后端使用同一套数字。

### Step 4：新增 layer-demo billing service

改动文件：

- `src/server/services/layer-demo-billing-service.ts`
- `types/layer-demo.ts`

内容：

- 增加 `LayerDemoJob.billing` 可选字段。
- 增加 job type 到 cost 的映射。
- 增加 charge/refund 函数。

验收：

- 创建收费 job 时 job JSON 包含 billing 信息。
- 钱包 ledger 有 `layer_demo_consume`。

### Step 5：根页面生成扣 8

改动文件：

- `app/api/layer-demo/session/create/route.ts`

内容：

- 创建 root job 后扣 `8 credits`。
- 余额不足返回清晰错误。
- 成功后刷新前端余额。

验收：

- 余额 8，生成后变 0。
- 余额 7，创建失败。
- root 生成失败后退回 8。

### Step 6：细节图扣 8

改动文件：

- `src/server/services/layer-demo-async-workflow.ts`

内容：

- 在创建新 `detail_image` job 后扣 `8 credits`。
- cached child 不扣。
- 已有 queued/running job 不扣。
- 失败退回 8。

验收：

- 第一次点击新热点扣 8。
- 重复点击已生成热点不扣。
- 细节图失败退回 8。

### Step 7：视频扣 50

改动文件：

- `src/server/services/layer-demo-async-workflow.ts`

内容：

- 创建 `transition_video` job 扣 50。
- 创建 `loop_video` job 扣 50。
- 视频生成失败退回 50。
- `track_video` 不扣。
- `loop_quality` 不扣。

验收：

- 创建新转场扣 50。
- cached 转场不扣。
- loop 视频扣 50。
- 视频失败退款。

### Step 8：控制自动视频成本

改动文件：

- `.env.example`
- `components/layer-demo/layer-demo-workbench.tsx`
- 可能涉及 `src/server/services/layer-demo-async-workflow.ts`

内容：

- 明确是否默认开启：
  - `LAYER_DEMO_GENERATE_LOOP_VIDEO`
  - `LAYER_DEMO_PREFETCH_FIRST_LAYER_ENABLED`
  - `LAYER_DEMO_PREFETCH_FIRST_LAYER_TRANSITIONS`
- 如果开启，前端必须展示预计消耗。
- 如果关闭，前端提供单独视频生成入口。

验收：

- 用户能在点击前看到预计消耗。
- 不会后台静默扣大量 credits。

## 「还有哪里需要积分」完整清单

### 已经需要积分的地方

1. 普通单张词卡生成
   - 现有口径：`8 credits`
   - 代码：`src/server/services/generation-service.ts`
2. 批量词卡生成
   - 按每张候选图计费。
   - 代码：`src/server/services/generation-batch-service.ts`
3. 多候选图生成
   - 按 variant cost 计费。
   - 代码：`lib/packages.ts`、`generation-service.ts`

### 现在应该补积分的地方

1. `/layer-demo` 根图生成
   - `8 credits`
2. `/layer-demo` 细节页图片生成
   - `8 credits`
3. `/layer-demo` 转场视频生成
   - `50 credits`
4. `/layer-demo` 页面循环视频生成
   - `50 credits`
5. `/layer-demo` 如果单独生成 loop tail image
   - 技术口径是 `8 credits`
   - 产品口径建议包含在视频费里，不单独向用户展示。

### 暂不建议积分收费的地方

1. 登录、注册、重置密码。
2. 读取 `/layer-demo` 示例。
3. 点击示例热点。
4. 查看历史记录。
5. 下载或播放已有 layer-demo 资源。
6. 轮询任务状态。
7. 自动追踪和质量检查。
8. 管理后台查看数据。

### 未来可以考虑积分收费的地方

1. 高级质量修复。
2. 强制重新生成某个失败但已产生成本的视频。
3. 高清导出。
4. 批量生成整本图解书。
5. 多语言配音音频生成。

## 验收清单

### 登录整合

- [ ] 未登录打开 `/layer-demo` 能看示例。
- [ ] 未登录点击生成进入登录。
- [ ] 登录页 `next=/layer-demo` 时展示互动图解书相关文案。
- [ ] 登录后回到 `/layer-demo`。
- [ ] 登录后能生成自己的图解书。

### 图片计费

- [ ] 根图生成成功扣 `8 credits`。
- [ ] 根图生成失败退 `8 credits`。
- [ ] 细节图生成成功扣 `8 credits`。
- [ ] 细节图生成失败退 `8 credits`。
- [ ] cached 细节页不重复扣。

### 视频计费

- [ ] 转场视频创建扣 `50 credits`。
- [ ] 转场视频生成失败退 `50 credits`。
- [ ] cached 转场不重复扣。
- [ ] loop 视频创建扣 `50 credits`。
- [ ] loop 视频生成失败退 `50 credits`。
- [ ] `track_video` 不单独扣。
- [ ] `loop_quality` 不单独扣。

### 权限与安全

- [ ] 未登录 POST layer-demo create 返回 401。
- [ ] 未登录 POST layer-demo drill 返回 401。
- [ ] 用户不能访问或继续生成别人的 layer-demo session。
- [ ] 余额不足不能创建收费 job。
- [ ] 失败退款不会重复入账。

### 前端显示

- [ ] 显示当前余额。
- [ ] 显示图片 `8 credits`。
- [ ] 显示视频 `50 credits`。
- [ ] 余额不足时按钮状态和错误文案清晰。
- [ ] 扣费后前端余额刷新。

## 建议第一版交付范围

为了最快推进，第一版建议只做：

1. `/layer-demo` 未登录生成跳登录。
2. 登录页 `next=/layer-demo` 专属文案。
3. `session/create` 强制登录。
4. 根图生成扣 `8 credits`。
5. 细节图生成扣 `8 credits`。
6. 暂时关闭用户自定义内容的自动视频生成，避免一次点击扣太多。

第一版完成后再做：

1. 转场视频按钮化，单次 `50 credits`。
2. 页面循环视频按钮化，单次 `50 credits`。
3. 管理后台 layer-demo 消费统计。

## 推荐实施策略

先把用户能理解的最小闭环跑通：

```text
登录 -> 余额检查 -> 8 credits 生成根图 -> 点击热点 -> 8 credits 生成细节图 -> 失败自动退款
```

视频收费不要和第一版混在一起，除非同时把自动视频任务关掉或把预计消耗显示得非常明确。

原因：

- 现在 layer-demo 后台链路会自动派生多个任务。
- 如果直接把所有图片/视频 job 都收费，用户一次操作可能产生多笔扣费。
- 第一版先把登录和图片收费打通，风险最低，也最容易验收。

