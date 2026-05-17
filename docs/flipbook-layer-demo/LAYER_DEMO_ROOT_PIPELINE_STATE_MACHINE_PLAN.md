# Layer Demo Root Pipeline State Machine Plan

本文档定义 Layer Demo / OpenFlipbook 根页生成链路的目标态状态机、历史记录口径、重试规则、扣费边界与快速推进方案。

这份文档不是单点修 bug 说明，而是后续重构和落地时的统一约束。重点解决下面几个问题：

1. 根页链路耗时很长时，不能因为技术超时被错误标记成失败。
2. session、job、history 三套状态必须语义分层，不能互相污染。
3. 根页一旦可学习，就应尽快对用户可见；后续增强失败不能反向把整本图解书打成失败。
4. 每一步失败后必须能判断：
   - 对用户是否阻塞
   - 是否需要退款
   - 是否允许重试
   - 历史页应该显示什么
5. 方案必须支持“快速止血”，同时给出正式演进路径。

---

## 1. 现状问题

当前根任务入口在：

```text
app/api/layer-demo/session/create/route.ts
src/server/services/layer-demo-async-workflow.ts
src/server/services/layer-demo-service.ts
```

当前根任务 `runLayerDemoRootJob()` 的关键路径是：

```text
创建 placeholder session
  -> 创建 root_image job
  -> 后台执行 generateLayerDemoPage()
       -> generateImage
       -> analyzeHotspots
       -> runAutoLabelEngine
  -> createRootNodeFromPage(page)
  -> writeNodeToSession
  -> mark root job ready
  -> charge root job
  -> prefetch detail
  -> loop motion chain
```

现状的核心缺陷不是“前端没轮询”，而是“成功边界定义错误”。

### 1.1 现在的错误成功边界

当前 `root_image` job 只有在整条 `generateLayerDemoPage()` 完整返回后才算成功：

```text
图片成功
+ 热点成功
+ autolabel 成功
+ page 对象完整返回
=> root_image ready
```

这会导致：

1. 根页图已经生成，但 autolabel 慢或失败，整个 root job 仍然失败。
2. 根页 session 直到最后一步才写回，前端在长耗时阶段拿不到可用页面。
3. 后续增强步骤如果耗时过长，会被错误等价成“整本图解书失败”。

### 1.2 当前确实存在“技术超时误杀”

根任务外层被队列超时包裹：

```text
src/server/services/layer-demo-async-workflow.ts
src/server/openflipbook/local-queue.ts
```

`runOpenFlipbookQueued()` 当前实现是：

```ts
Promise.race([input.task(), timeoutPromise(input.timeoutMs)])
```

这意味着：

1. 任务达到外层总时长上限时，job 会先被判失败。
2. 真正的后台任务不会被取消，仍然可能继续执行并写中间产物。
3. session/job/history 会出现“用户看到失败，但后台其实还在跑”的不一致状态。

对业务而言，“任务还在健康推进，只是时间长”不应被判为失败。

### 1.3 前端已经在轮询，但轮询对象不够合理

前端已有：

```text
components/layer-demo/layer-demo-workbench.tsx
```

现有逻辑包括：

1. 根 job 2 秒轮询 `task/status?sessionId&jobId`
2. session 8 秒轮询 `task/status?sessionId`
3. `activeJobMessage` 展示当前进度文案

因此当前真正缺的不是“加轮询”，而是：

1. 后端返回的 job/session 语义还不够细。
2. 前端主进度和增强进度没有分层。
3. 根页成功边界过晚，导致轮询也帮不了用户尽快看到页面。

---

## 2. 设计原则

### 2.1 Session、Job、History 必须分层

这三层代表完全不同的问题：

1. `job`
   - 某一步执行是否成功
   - 是否允许 retry
   - 是否应扣费
   - 是否应退款

2. `session`
   - 这本图解书现在对用户是否可用
   - 是否还在增强
   - 是否因预算/余额暂停
   - 是否存在局部失败但整体仍可学习

3. `history`
   - 历史页对用户展示的简化状态
   - 不等价于某一个 job 的 status
   - 应该以 session 可用性为中心汇总

### 2.2 “能学习”优先于“全增强完成”

对用户来说，最重要的里程碑是：

```text
根页图片可见
+ 有可点击热点
+ 可以进入学习流程
```

只要这个状态成立，就不应再把 session 视为全局失败。

后续这些都属于增强能力：

1. autolabel 精准 mask
2. 根页 loop 动效
3. 第一层 detail prefetch
4. transition 视频
5. track/quality

增强能力可以失败、暂停、降级，但不能反向否定“根页已可学习”。

### 2.3 Retry 必须是“步骤级”，不是“整 session 覆盖”

必须避免下面这种坏模式：

```text
旧 job failed
  -> 把旧 job 改回 running
  -> 再次覆盖状态
```

正确模式是：

```text
旧 job failed
  -> 新建 retry job
  -> 旧 job 保留失败记录
  -> 新 job 通过 dependsOn / retryOf 关联旧 job
```

原因：

1. 可追溯
2. 可审计
3. 可区分自动 retry 和用户主动 retry
4. 便于后续历史页展示与统计

### 2.4 扣费以“用户获得的可用结果”为边界

如果用户已经得到某个可用结果，就应在该结果 ready 时扣费。

如果用户没有得到该结果，则不能扣费，或者应自动退款。

不能把“后台增强步骤还没跑完”与“该不该收费”混为一谈。

---

## 3. 目标态状态机

## 3.1 Session 状态机

当前已有状态：

```ts
type LayerDemoOpenFlipbookStatus =
  | "creating"
  | "root_ready"
  | "prefetching"
  | "ready"
  | "partial_ready"
  | "paused"
  | "failed"
```

这些状态可以保留，但必须重新定义语义。

### 3.1.1 `creating`

含义：

1. 根页主流程尚未产出可学习页面。
2. 用户还拿不到 `imageUrl + hotspots` 的根页。
3. 此时任何失败都可能导致 session 最终进入 `failed`。

进入条件：

1. 刚创建 placeholder session。
2. 根页 base image / hotspots 尚未成功。

退出条件：

1. 根页主流程成功，进入 `root_ready`。
2. 根页主流程不可恢复失败，进入 `failed`。

### 3.1.2 `root_ready`

含义：

1. 根页已可用。
2. 用户可以看到图片、点击热点、开始学习。
3. 后台增强任务可能还未完成。

进入条件：

1. 已经拿到根页图片。
2. 已经拿到可用 hotspots。
3. root node 已写入 session。
4. `root_image` job 已 ready。

退出条件：

1. 后续增强任务开始调度，进入 `prefetching`。
2. 无需增强，直接进入 `ready`。
3. 存在局部增强失败但整体仍可学习，进入 `partial_ready`。

### 3.1.3 `prefetching`

含义：

1. 根页可用。
2. 正在后台继续生成第一层 detail / loop / transition 等增强结果。
3. 用户已能使用，不应显示“整本失败”。

进入条件：

1. root_ready 后触发 enhancement jobs。

退出条件：

1. 所有计划中的增强任务结束，进入 `ready`。
2. 部分增强失败或暂停，进入 `partial_ready`。

### 3.1.4 `partial_ready`

含义：

1. 根页可用。
2. session 部分增强完成，部分增强失败/暂停/跳过。
3. 用户仍可继续学习。
4. 支持“继续生成”或“重试增强”。

进入条件：

1. root_ready 之后，非阻塞增强 job failed。
2. 预算达到上限导致扩展任务暂停。
3. 部分 child / transition / loop 失败，但 session 仍可使用。

退出条件：

1. 用户继续生成或重试增强后，增强补齐，进入 `ready`。
2. 再次进入后台增强阶段，也可以短暂回到 `prefetching`。

### 3.1.5 `ready`

含义：

1. 根页可用。
2. 当前已规划的增强任务已处理结束。
3. 不是说整棵无限深 session 全部生成完，而是“当前计划批次已完成”。

进入条件：

1. root ready 且无后续增强任务。
2. prefetching/partial_ready 下的计划增强任务全部完成。

### 3.1.6 `paused`

含义：

1. Session 没坏。
2. 只是后续增强或扩展因预算/余额/策略暂停。
3. 根页可能仍可用。

进入条件：

1. budget exceeded
2. balance insufficient
3. 某些未来如人工审核等策略暂停

退出条件：

1. 用户继续预算或恢复任务后，进入 `partial_ready` 或 `prefetching`。

注意：

`paused` 不是失败态，不应该在历史页上等价显示为“失败”。

### 3.1.7 `failed`

含义：

1. 根页主结果不可用。
2. 用户没有拿到可学习的根页。
3. 这是 session 级不可用态。

只允许在以下情况下进入：

1. 根页图片生成失败且无可用 root page。
2. 根页热点生成失败且没有可用 fallback hotspot。
3. 根页 session 写入前就发生不可恢复异常。

不允许进入 `failed` 的情况：

1. autolabel 失败
2. loop 失败
3. prefetch detail 失败
4. transition 失败
5. track/quality 失败
6. 单个 child 失败

这些都应落到 `partial_ready` 或节点/step 级失败，不应升级成整个 session failed。

---

## 3.2 Job 状态机

当前 job 状态：

```ts
type LayerDemoJobStatus =
  | "queued"
  | "running"
  | "ready"
  | "failed"
  | "skipped"
  | "paused"
```

这个状态集合可以继续沿用，但要补充语义规则。

### 3.2.1 `queued`

含义：

1. job 已创建但尚未开始执行。
2. 可展示 progress message。

### 3.2.2 `running`

含义：

1. 当前步骤正在执行。
2. 允许持续更新 progress。

### 3.2.3 `ready`

含义：

1. 该 job 对应的目标结果已经可用。
2. 不是“所有后续依赖都完成”，而是“本 step 的交付物已成功产出”。

举例：

1. `root_image` ready = root page 可学习
2. `detail_image` ready = child page 可学习
3. `transition_video` ready = transition video 可播放
4. `loop_video` ready = 当前 node loop 可播放

### 3.2.4 `failed`

含义：

1. 该 step 未成功产出。
2. 需要结合 `blocking` 和 `retryable` 判断对 session 的影响。

### 3.2.5 `skipped`

含义：

1. 由于当前策略不需要执行这个 job。

例如：

1. transition mode = off
2. pageMotionMode = off
3. budget policy 明确不创建某类增强

### 3.2.6 `paused`

含义：

1. 这个 job 并非失败，而是等待外部条件恢复。

例如：

1. 预算提升后继续
2. 用户余额补足后继续

---

## 3.3 建议新增的 job 元信息

当前 `LayerDemoJob` 结构不足以表达“是否阻塞 session”。

建议新增字段：

```ts
blocking?: boolean
retryable?: boolean
retryOfJobId?: string
attemptGroup?: string
resultScope?: "root" | "detail" | "transition" | "loop" | "prefetch"
```

### 字段语义

#### `blocking`

表示该 job 的失败是否会阻止 session 从当前阶段进入下一个可用阶段。

建议：

1. `root_image`: `blocking = true`
2. `detail_image`: 对对应 hotspot drill 是 blocking，对整个 root session 不是全局 blocking
3. `root_hotspot_enhancement`: `blocking = false`
4. `motion_plan`: `blocking = false`
5. `loop_*`: `blocking = false`
6. `transition_video`: `blocking = false`
7. `track_video`: `blocking = false`

#### `retryable`

表示失败后是否允许创建新 retry job。

建议：

1. `root_image`: true
2. `detail_image`: true
3. `root_hotspot_enhancement`: true
4. `motion_plan`: true
5. `loop_tail_image`: true
6. `loop_video`: true
7. `loop_track`: true
8. `loop_quality`: true
9. `transition_video`: true
10. `track_video`: true

#### `retryOfJobId`

表示这个 job 是哪一个失败 job 的重试版本。

#### `attemptGroup`

把同一逻辑目标的多次尝试串在一起。

例如：

1. root page 生成链路的所有尝试共享一个 attemptGroup
2. 某个 hotspot 的 detail regenerate 共享一个 attemptGroup

这样历史详情页能展示：

```text
这个 root_image 已重试 2 次
这个 detail_image 已重试 1 次
```

---

## 4. 目标态链路拆分

这里说的“拆分”不是随意拆服务，而是明确**成功边界**。

## 4.1 Root 主流程和增强流程分离

### 4.1.1 Root Base Flow

Root 主流程只负责“尽快让根页可学习”。

建议步骤：

```text
root_image
  -> validate prompt
  -> generate root image
  -> analyze hotspots
  -> build root node with bbox hotspots
  -> persist root node into session
  -> session.openFlipbookStatus = root_ready
  -> history.status = root_ready
  -> root_image job = ready
  -> charge root image
```

注意：

这里不应等待：

1. autolabel
2. loop motion
3. detail prefetch
4. transition precompute

### 4.1.2 Root Enhancement Flow

Root 增强流程在根页 ready 之后异步继续：

```text
root_hotspot_enhancement
  -> autolabel / mask grounding

root_prefetch
  -> create first-layer detail jobs

motion_plan
  -> loop_tail_image
  -> loop_video
  -> loop_track
  -> loop_quality
```

增强流程失败时：

1. job failed
2. session 变 `partial_ready`
3. history 变 `partial_ready`
4. root page 保持可用

---

## 4.2 Detail Drill Flow

当前 detail 流程已经比 root 更接近正确语义。

目标态保持：

```text
detail_image
  -> child page ready
  -> charge detail page
  -> transition job 可作为后续异步增强
  -> loop job 可作为后续异步增强
```

这里也要坚持同一原则：

1. child page 出来后即可进入 child
2. transition 失败不能阻止 child 可用
3. transition / loop 失败只影响增强体验

---

## 5. 历史记录口径

当前历史表与服务：

```text
drizzle/0003_layer_demo_sessions.sql
src/server/services/layer-demo-history-service.ts
app/api/layer-demo/sessions/route.ts
app/api/layer-demo/sessions/[sessionId]/route.ts
app/dashboard/history/page.tsx
```

当前历史页已经支持：

1. `root_ready`
2. `partial_ready`
3. `ready`
4. `failed`

所以这套口径可以继续利用，但必须补足“为什么 partial_ready”。

## 5.1 History 是 session 汇总视图

历史记录展示规则：

1. `queued`
   - session 已创建但根页不可用

2. `processing`
   - session 仍在根页主流程中

3. `root_ready`
   - 根页可学习
   - 增强仍在继续

4. `partial_ready`
   - 根页可学习
   - 有增强失败/暂停/跳过

5. `ready`
   - 当前计划任务处理完成

6. `paused`
   - 会话可继续，但后续任务暂停

7. `failed`
   - 根页不可用

### 5.2 History 不应直接展示 job failed 作为全局失败

例如：

1. `loop_video` failed
   - history 应显示 `partial_ready`

2. `transition_video` failed
   - history 应显示 `partial_ready`

3. `root_autolabel` failed
   - history 应显示 `partial_ready`

4. `root_image` failed 且无 root page
   - history 才显示 `failed`

### 5.3 历史页建议新增展示信息

当前 `layer_demo_sessions` 表字段较少，只能显示总状态和 errorMessage。

建议新增 `status_snapshot` JSON 字段，内容包括：

```json
{
  "rootReadyAt": "2026-05-06 14:04:52.111",
  "readyAt": null,
  "partialReadyReason": "root_hotspot_enhancement_failed",
  "failedJobType": "root_hotspot_enhancement",
  "failedJobCode": "autolabel_timeout",
  "retryableFailedJobs": 2,
  "pendingJobs": {
    "detail_image": 3,
    "motion_plan": 1,
    "loop_video": 1
  },
  "lastProgressMessage": "根页已可学习，正在补充精准描边"
}
```

这样历史页可以清晰展示：

1. “根页已完成”
2. “正在补充动效”
3. “2 个增强任务失败，可重试”
4. “因预算暂停”

如果短期不想加表，也可以在 `app/api/layer-demo/sessions/[sessionId]/route.ts` 动态汇总后返回，但长期建议进 DB。

---

## 6. Retry 设计

## 6.1 Retry 原则

1. Retry 是 job 级行为，不是 session 全量覆盖。
2. Retry 创建新 job，旧 job 保留。
3. 自动 retry 和用户主动 retry 必须可区分。
4. 自动 retry 不重复扣费。
5. 用户主动 retry 是否重复扣费，要按业务结果边界定义。

## 6.2 Retry 分类

### 6.2.1 Root Base Retry

适用场景：

1. `session.openFlipbookStatus = failed`
2. 根页本身不可用

动作：

1. 创建一个新的 `root_image` retry job
2. `retryOfJobId = oldRootJobId`
3. 保留旧失败记录
4. 新 job 完成后覆盖 session root node

扣费规则：

1. 自动 retry：不重复扣费
2. 用户主动 retry：
   - 如果前一次 root 不可用且未成功交付，不重复扣费
   - 如果是用户主动“换图重生”，另算新需求，不属于 retry

### 6.2.2 Root Enhancement Retry

适用场景：

1. session = `root_ready` / `partial_ready`
2. 根页已可用
3. 某个增强 job 失败

动作：

1. 仅重试失败增强 job
2. 不重跑 root image
3. 不重置 history 为 failed

扣费规则：

1. 默认不重复扣费
2. 因为增强属于根页交付后补完的一部分

### 6.2.3 Detail Retry

适用场景：

1. 某个 child page 失败
2. 用户对某个 hotspot 主动 regenerate

动作：

1. 已有 `drill/regenerate` 方向可以继续用
2. 保持步骤级 child regenerate
3. 可选择不同时重试 transition / loop

扣费规则：

1. 自动 retry 不重复扣费
2. 用户主动 regenerate child：
   - 这属于“重新生成内容”
   - 建议继续按现有规则重新计费

### 6.2.4 Transition / Loop Retry

适用场景：

1. transition video failed
2. loop chain failed

动作：

1. 新建 retry job
2. 与旧 job 通过 `retryOfJobId` 关联

扣费规则：

1. 自动 retry 不重复扣费
2. 用户主动重新生成 transition / loop 才重新计费

这与现有登录与 credits 文档里的方向一致。

---

## 7. 扣费边界

这部分必须和状态机一起定义，否则后续会反复返工。

## 7.1 Root Image

扣费时机：

1. `root_image` job `ready`
2. 且 root node 可学习

不扣费场景：

1. 根页主流程失败
2. session 最终 `failed`

退款：

1. 如果已经准备扣费但结果未交付，自动退款或标记 `failed_uncharged`

## 7.2 Root Enhancement

建议：

1. 不单独收费
2. 视作根页套餐内增强

原因：

1. 用户已经为根页付费
2. 精准 mask/loop/prefetch 更多是完善体验
3. 如果增强单独收费，历史和前端会很难解释

## 7.3 Detail Image

扣费时机：

1. `detail_image` ready
2. child page 可学习

失败：

1. 未交付 child page，不扣费
2. 自动 retry 不重复扣费

## 7.4 Transition / Loop

扣费时机：

1. `transition_video` ready 时扣 transition fee
2. `loop_video` ready 时扣 loop fee

失败：

1. 自动 retry 不重复扣费
2. 用户主动 regenerate 才重新计费

---

## 8. API 设计

## 8.1 保留现有接口，但扩充语义

### `POST /api/layer-demo/session/create`

当前已经是 async create + after 执行。

建议返回体语义强化：

```json
{
  "sessionId": "lds_xxx",
  "rootJobId": "ldj_xxx",
  "status": "queued",
  "ready": false,
  "session": {
    "openFlipbookStatus": "creating"
  },
  "job": {
    "type": "root_image",
    "status": "queued",
    "blocking": true,
    "retryable": true,
    "progress": {
      "stage": "queued",
      "message": "任务已创建，等待生成插画"
    }
  },
  "ui": {
    "primaryProgress": "queued",
    "secondaryProgress": null
  }
}
```

### `GET /api/layer-demo/task/status?sessionId&jobId`

建议新增字段：

```json
{
  "job": {
    "status": "running",
    "progress": {
      "stage": "vision_analysis",
      "message": "正在识别可点击物品",
      "percent": 55
    }
  },
  "session": {
    "openFlipbookStatus": "root_ready"
  },
  "ui": {
    "primaryProgress": {
      "code": "root_ready",
      "label": "页面已可学习"
    },
    "secondaryProgress": {
      "code": "root_hotspot_enhancement_running",
      "label": "正在补充精准描边"
    }
  },
  "ready": true
}
```

这样前端可以明确区分：

1. 主流程是否可学习
2. 次流程是否仍在增强

### `GET /api/layer-demo/task/status?sessionId`

建议继续作为 session 级状态汇总接口，但返回增强摘要：

```json
{
  "session": {...},
  "jobs": {...},
  "budget": {...},
  "enhancementSummary": {
    "running": 2,
    "failedRetryable": 1,
    "paused": 0
  },
  "ready": true
}
```

### 新增 `POST /api/layer-demo/task/retry`

建议正式补齐。

请求：

```json
{
  "sessionId": "lds_xxx",
  "jobId": "ldj_xxx"
}
```

规则：

1. 只允许 retry `failed/skipped/paused` job
2. 新建 retry job
3. 自动选择同类执行器
4. 更新 session / history

返回：

```json
{
  "sessionId": "lds_xxx",
  "sourceJobId": "ldj_old",
  "retryJobId": "ldj_new",
  "job": {...},
  "session": {...}
}
```

---

## 9. 前端展示规则

## 9.1 现有前端可保留的部分

现有前端已有：

1. job 轮询
2. session 轮询
3. overlay
4. activeJobMessage

可以保留，不需要先切 SSE/WebSocket。

## 9.2 前端必须调整的点

### 9.2.1 主进度与增强进度分层

不要再只显示一条“正在生成你的互动图解书”。

改成：

1. 主进度
   - 生成场景图
   - 识别可学习物品
   - 页面已可学习

2. 次进度
   - 正在补充精准描边
   - 正在生成页面动效
   - 正在预生成第一层细节页
   - 因预算暂停，可稍后继续

### 9.2.2 Overlay 在 root_ready 后弱化

当前 overlay 是强遮挡：

```text
示例会保留在这里，生成完成后会自动切换成你的结果
```

建议：

1. `creating` 时使用强遮罩
2. `root_ready` 后直接切到真实 root page
3. 只在角落/顶部保留轻量状态条，提示增强仍在继续

### 9.2.3 History 页面显示更多状态语义

建议新增小标签：

1. `根页完成`
2. `正在增强`
3. `部分完成`
4. `可继续`
5. `失败，可重试`

---

## 10. 数据结构变更建议

## 10.1 第一阶段可不改 DB 的部分

短期先靠：

1. `.layer-demo/sessions/*.json`
2. `layer-demo-jobs.json`
3. `history service` 动态汇总

先把语义跑通。

## 10.2 第二阶段建议加 DB 字段

建议给 `layer_demo_sessions` 表新增：

1. `status_snapshot` JSON NULL
2. `root_ready_at` DATETIME(3) NULL
3. `ready_at` DATETIME(3) NULL
4. `last_progress_message` VARCHAR(220) NULL
5. `retryable_failed_job_count` INT UNSIGNED NOT NULL DEFAULT 0

如果一次不想加太多，最低优先级是：

1. `status_snapshot`
2. `root_ready_at`
3. `last_progress_message`

## 10.3 Job 结构变更建议

若继续使用文件 job store，建议直接扩展 `LayerDemoJob`：

```ts
blocking?: boolean
retryable?: boolean
retryOfJobId?: string
attemptGroup?: string
resultScope?: "root" | "detail" | "transition" | "loop" | "prefetch"
progress?: {
  stage: LayerDemoJobProgressStage
  message: string
  percent?: number
}
```

---

## 11. 快速推进方案

这里分成两条线：

1. `P0` 先止血，确保不再把“正常长耗时”误判成全局失败。
2. `P1/P2` 再把状态、历史、重试补完整。

## 11.1 P0 止血版

目标：

1. 用户尽快看到根页
2. 根页出来后不再被后续增强失败打死
3. 历史页状态不再误导

### P0-1 调整 root 成功边界

改动点：

```text
src/server/services/layer-demo-service.ts
src/server/services/layer-demo-async-workflow.ts
```

做法：

1. 从 `generateLayerDemoPage()` 中拆出“base page result”
2. 先完成：
   - image
   - hotspots
3. 立即构造 root node（bbox 热点即可）
4. 写 session
5. `root_image` ready
6. `history` 标为 `root_ready`

### P0-2 autolabel 失败降级

做法：

1. `runAutoLabelEngine` 抛错时，不让 root job failed
2. 直接回退成 bbox hotspot
3. node diagnostics 增加 warning
4. session 变 `partial_ready` 或保留 `root_ready`

### P0-3 去掉 root 外层总失败超时

改动点：

```text
src/server/services/layer-demo-async-workflow.ts
src/server/openflipbook/local-queue.ts
```

做法：

1. 对 `root_image` 主任务取消总超时失败逻辑
2. 只保留 step-level timeout
3. 如果暂时不能取消，就至少在 timeout 时判断：
   - 若根页已落盘，则不能 session failed

### P0-4 task/status 增强返回

做法：

1. 增加 `job.progress.percent`
2. 增加 `ui.primaryProgress`
3. 增加 `ui.secondaryProgress`
4. 增加 enhancement summary

### P0-5 前端弱化阻塞式 overlay

改动点：

```text
components/layer-demo/layer-demo-workbench.tsx
```

做法：

1. `creating` 时显示全遮罩
2. `root_ready` 后切真实页面
3. 顶部/底部保留“正在增强”轻量提示

---

## 11.2 P1 状态机版

目标：

1. session、job、history 口径统一
2. 正式支持 root enhancement 概念

### P1-1 新增 root enhancement job

建议新增：

1. `root_hotspot_enhancement`
2. `root_prefetch`

### P1-2 完善 session 状态流转

确保：

1. `creating -> root_ready`
2. `root_ready -> prefetching`
3. `prefetching -> ready`
4. `prefetching -> partial_ready`
5. `partial_ready -> prefetching/ready`
6. `creating -> failed`

### P1-3 history 使用 session 状态汇总

做法：

1. history 继续从 session 汇总
2. 增加 `status_snapshot`
3. 历史详情页展示增强失败摘要

---

## 11.3 P2 Retry 版

目标：

1. 支持 root retry
2. 支持 enhancement retry
3. 所有 retry append-only

### P2-1 新增通用 retry API

```text
POST /api/layer-demo/task/retry
```

### P2-2 自动 retry 与人工 retry 分流

规则：

1. 自动 retry：不重复扣费
2. 用户主动 retry enhancement：不重复扣费
3. 用户主动 regenerate detail：继续计费

### P2-3 历史页展示 retry 信息

展示：

1. 当前失败步骤
2. 已重试次数
3. 可否继续重试

---

## 12. 实施清单

## 12.1 后端

### Root 主流程

- [ ] 拆分 `generateLayerDemoPage()` 的 base page 和 enhancement 责任。
- [ ] 在 root image + hotspots ready 后立即写 session。
- [ ] `root_image` ready 时立即更新 history root_ready。
- [ ] root 主流程失败才允许 session failed。

### Enhancement 流程

- [ ] 新增 enhancement job 类型。
- [ ] autolabel 失败只影响 enhancement，不影响 root。
- [ ] motion/prefetch/transition 失败只写 partial_ready/warnings。

### Status 接口

- [ ] `task/status` 返回主进度与增强进度。
- [ ] `task/status` 返回 retryable failed jobs 摘要。

### Retry

- [ ] 新增统一 retry route。
- [ ] retry 统一创建新 job，不覆盖旧 job。

### History

- [ ] 增强 `syncLayerDemoHistoryFromSession()` 汇总逻辑。
- [ ] 新增 status snapshot 持久化方案。

## 12.2 前端

- [ ] 根页主流程进度条与增强流程状态分层。
- [ ] `root_ready` 后立即切真实页面。
- [ ] `partial_ready` 显示“可继续/可重试”。
- [ ] 历史页显示根页完成/部分完成/失败可重试等更细状态。

## 12.3 验收

- [ ] 根页生成 8 分钟仍在推进时，不会被误判成 failed。
- [ ] 根页 ready 后，即使 autolabel 挂了，用户仍可学习。
- [ ] 历史页能区分 root_failed 与 enhancement_failed。
- [ ] 提高预算继续只恢复暂停增强，不破坏已生成根页。
- [ ] detail regenerate 不影响其它节点。
- [ ] 自动 retry 不重复扣费。

---

## 13. 推荐落地顺序

### 第一轮

只做这些：

1. root 成功边界前移
2. root timeout 不再直接 failed
3. autolabel 失败降级
4. 前端显示 root_ready 后的“增强中”

目标：

1. 先把最影响用户的误杀问题停掉
2. 不一次性引入过多结构变更

### 第二轮

1. 完整补 session/job/history 状态机
2. 增加 enhancement job
3. 历史详情页增强

### 第三轮

1. 通用 retry API
2. append-only retry 审计链
3. 需要的话再考虑 worker / Redis / 多实例

---

## 14. 最终判断

这次问题的本质不是“前端没问后端”，而是：

1. 后端把一个长期演进的 session，错误建模成了一个必须一次性成功的大任务。
2. 根页可学习与增强完成没有被区分。
3. history 只有汇总状态，但汇总逻辑没有基于“用户是否已拿到可用页面”来定义。
4. retry 目前是分散存在，没有统一步骤级模型。

所以正确改法不是仅仅“加进度条”，而是：

```text
重定义成功边界
  -> 重定义 session 状态机
  -> 把 history 绑定到 session 可用性
  -> 把 retry 绑定到 job 级失败
  -> 前端继续轮询，但消费更准确的状态
```

只要按这个方案推进，就能同时解决：

1. 长耗时误失败
2. session / history 状态混乱
3. 增强失败误伤整本图解书
4. 后续无法可靠重试

