# Layer Demo 异步任务化改造方案

本文档描述如何把当前 `/api/layer-demo/session/create` 和 `/api/layer-demo/drill` 从同步长请求改成“短请求创建任务 + 前端多轮查询状态”的异步工作流。

目标不是改变 OpenFlipbook 的产品体验，而是改变生成链路的工程形态：

```text
当前：
POST /api/layer-demo/session/create
  -> 等待图片生成
  -> 等待视觉识别
  -> 等待自动标注
  -> 完整 session 返回

改造后：
POST /api/layer-demo/session/create
  -> 创建 session placeholder
  -> 创建 root job
  -> 立即返回 sessionId + jobId

前端：
GET /api/layer-demo/task/status?sessionId=xxx&jobId=xxx
  -> 多轮短请求查询 queued / running / ready / failed
```

## 1. 背景和问题

当前 `session/create` 的实现位于：

```text
app/api/layer-demo/session/create/route.ts
```

核心问题是接口内部直接等待完整生成：

```ts
const page = await generateLayerDemoPage({
  prompt: typeof body.prompt === "string" ? body.prompt : "",
})
const rootNode = createRootNodeFromPage(page)
const session = await createLayerDemoSession(rootNode)
```

`generateLayerDemoPage()` 内部会串行执行：

```text
prompt 校验
  -> 图片生成
  -> 图片落盘
  -> vision hotspot 分析
  -> hotspot 过少时重试 vision
  -> Grounding + SAM 自动标注
  -> mask/cutout/metadata 落盘
```

这些步骤任何一步慢，都会让 HTTP 请求一直挂着。用户看到的现象就是接口很慢、请求长时间 pending、体验像卡死。

`/api/layer-demo/drill` 也有同类问题：

```text
生成 child node
  -> 生成 transition video
  -> 追踪 transition video
  -> 返回完整结果
```

这个链路比根节点更长，更不应该放在一个同步请求里。

## 2. 改造目标

### 2.1 用户体验目标

用户点击“生成”后：

1. 页面立即进入“排队中 / 生成中”状态。
2. 请求不会一直长连接挂着。
3. 前端每隔一段时间查询状态。
4. 后台完成后，页面自动展示 root node。
5. 失败时能展示明确错误，并允许用户重试。

用户点击“进入细节”后：

1. child page 任务立即创建。
2. 页面展示该 hotspot 正在生成。
3. child page ready 后可以进入子页。
4. transition video 可以作为后续 job 继续生成。
5. transition 失败不阻断 child page 可用。

### 2.2 工程目标

短期目标：

- 不引入新依赖。
- 不上 Redis。
- 不改数据库 schema。
- 复用当前 `.layer-demo/sessions` 文件型 session 存储。
- 复用当前 openflipbook 已有的 `job-store` 思路。
- 让 API 契约先变成异步，后续再替换后台执行器。

中期目标：

- 所有慢任务都有 job 状态。
- 所有慢任务都可以独立失败、重试、恢复。
- 不同队列可以限流：image、vision、cpu、video。
- 前端不依赖某个请求持续打开。

长期目标：

- job store 可以从文件切换到数据库或 Redis。
- 后台执行可以从 Next.js `after()` 切换到独立 worker。
- 支持多实例部署、任务恢复、任务取消、任务重放。

## 3. 当前可复用基础

当前项目已经有几块可以直接复用或参考。

### 3.1 session 文件存储

文件：

```text
src/server/services/layer-demo-session-service.ts
```

已有能力：

- `createLayerDemoSession`
- `readLayerDemoSession`
- `writeLayerDemoSession`
- `addNodeToSession`
- `addTransitionToSession`
- `addTrackSetToSession`
- `updateNodeHotspotDrillState`

session 默认保存在：

```text
.layer-demo/sessions/{sessionId}/session.json
```

这个目录天然适合继续放 job 文件。

### 3.2 openflipbook job store

文件：

```text
src/server/openflipbook/job-store.ts
```

已有能力：

- `createOpenFlipbookJob`
- `readOpenFlipbookJob`
- `readOpenFlipbookJobs`
- `markOpenFlipbookJobRunning`
- `markOpenFlipbookJobReady`
- `markOpenFlipbookJobFailed`

这套实现目前服务于 openflipbook，但设计上就是文件型 job store。Layer Demo 可以：

1. 先复制并收敛成 `layer-demo-job-store.ts`。
2. 或者把它抽象成通用 `file-job-store.ts`。

为了快速推进，建议第一阶段不要抽象过度，先做 Layer Demo 专用 job store。

### 3.3 openflipbook local queue

文件：

```text
src/server/openflipbook/local-queue.ts
```

已有能力：

- image / cpu / video / default 队列
- 每个队列读取 env concurrency
- 任务超时包装
- 同进程内限流

Layer Demo 可以直接复用：

```ts
runOpenFlipbookQueued({
  queue: "image",
  timeoutMs: ...,
  task: () => generateLayerDemoPage(...),
})
```

短期不必新建 `layer-demo-local-queue.ts`，除非命名上必须隔离。

## 4. 总体架构

```mermaid
flowchart TD
  A["POST session/create"] --> B["validate prompt"]
  B --> C["create placeholder root node"]
  C --> D["write session.json"]
  D --> E["create root_image job"]
  E --> F["schedule background runner"]
  F --> G["return sessionId + rootJobId immediately"]

  H["background root runner"] --> I["mark job running"]
  I --> J["generateLayerDemoPage"]
  J --> K["create real root node"]
  K --> L["write session.json"]
  L --> M["mark job ready"]
  J --> N["on error mark failed + write session error"]

  O["frontend polling"] --> P["GET task/status"]
  P --> Q{"job status"}
  Q -->|queued/running| O
  Q -->|ready| R["render root node"]
  Q -->|failed| S["show error + retry"]
```

## 5. 数据模型

### 5.1 Job 类型

新增 Layer Demo job 类型：

```ts
export type LayerDemoJobType =
  | "root_image"
  | "detail_image"
  | "transition_video"
  | "track_video"
```

短期只需要这四类。`hotspot_plan` 和 `mask` 不必拆成单独 job，因为当前 `generateLayerDemoPage()` 已经把 vision + autolabel 串在一起。后续如果要更细粒度进度，再拆。

### 5.2 Job 状态

```ts
export type LayerDemoJobStatus =
  | "queued"
  | "running"
  | "ready"
  | "failed"
  | "skipped"
```

状态含义：

```text
queued   已创建，等待执行
running  正在执行
ready    成功完成
failed   执行失败
skipped  条件不满足或用户关闭了该步骤
```

### 5.3 Job 结构

建议新增到 `types/layer-demo.ts`：

```ts
export type LayerDemoJob = {
  id: string
  sessionId: string
  type: LayerDemoJobType
  status: LayerDemoJobStatus
  targetNodeId?: string
  targetHotspotId?: string
  targetTransitionId?: string
  parentNodeId?: string
  dependsOn?: string[]
  retryCount: number
  progress?: {
    stage:
      | "queued"
      | "image_generation"
      | "vision_analysis"
      | "autolabel"
      | "transition_generation"
      | "track_generation"
      | "persisting"
    message: string
  }
  startedAt?: string
  finishedAt?: string
  error?: {
    code: string
    message: string
  }
  createdAt: string
  updatedAt: string
}
```

`progress` 第一阶段可以先只写粗粒度阶段。由于当前 `generateLayerDemoPage()` 没有暴露内部进度回调，可以在 job runner 外层先写：

```text
queued
running: image_generation
ready / failed
```

后续再给 `generateLayerDemoPage()` 加 progress callback。

### 5.4 Job 文件位置

建议：

```text
.layer-demo/sessions/{sessionId}/layer-demo-jobs.json
```

可选镜像：

```text
.layer-demo/sessions/{sessionId}/jobs/{jobId}.json
```

短期只写单个 `layer-demo-jobs.json` 就够。单 job 文件便于调试，但不是必须。

## 6. 新增文件设计

### 6.1 `src/server/services/layer-demo-job-store.ts`

职责：

- 创建 job。
- 读取 job。
- 读取 session 下所有 jobs。
- 更新 job patch。
- 标记 running / ready / failed / skipped。
- 保证 job 文件写入目录存在。

建议导出：

```ts
export async function readLayerDemoJobs(sessionId: string)
export async function createLayerDemoJob(input: ...)
export async function updateLayerDemoJob(input: ...)
export async function readLayerDemoJob(input: ...)
export async function markLayerDemoJobRunning(input: ...)
export async function markLayerDemoJobReady(input: ...)
export async function markLayerDemoJobFailed(input: ...)
export async function markLayerDemoJobSkipped(input: ...)
```

实现可以参考：

```text
src/server/openflipbook/job-store.ts
```

差异点：

- 文件名用 `layer-demo-jobs.json`。
- 类型用 `LayerDemoJob`。
- 不需要 mirror 到 public openflipbook 目录。

### 6.2 `src/server/services/layer-demo-async-workflow.ts`

职责：

- 封装异步创建 root session。
- 封装 root job 后台执行。
- 封装 drill job 创建与后台执行。
- 封装 retry 逻辑。
- 给 route 层提供干净 API。

建议导出：

```ts
export async function createLayerDemoSessionAsync(input: {
  prompt: string
})

export async function runLayerDemoRootJob(input: {
  sessionId: string
  jobId: string
  prompt: string
  rootNodeId: string
})

export async function createLayerDemoDrillAsync(input: {
  sessionId: string
  parentNodeId: string
  hotspotId: string
  options?: LayerDemoDrillRequest["options"]
})

export async function getLayerDemoJobStatus(input: {
  sessionId: string
  jobId: string
})
```

### 6.3 `app/api/layer-demo/task/retry/route.ts`

可选第一阶段后半部分实现。

职责：

- 接收 `sessionId` + `jobId`。
- 只允许 retry failed job。
- 创建一个新 job 或重置原 job。
- 推荐创建新 job，保留旧失败记录。

第一阶段如果时间紧，可以先不做 retry endpoint，只在前端让用户重新点击生成。

## 7. 接口契约

### 7.1 创建 root session

路径不变：

```text
POST /api/layer-demo/session/create
```

请求：

```json
{
  "prompt": "生成一个 关于新概念英语的第一章的单词内容 组成一个页面的内容 给人感知一下"
}
```

改造后响应：

```json
{
  "session": {
    "id": "lds_xxx",
    "rootNodeId": "ld_xxx",
    "currentNodeId": "ld_xxx",
    "nodes": {
      "ld_xxx": {
        "id": "ld_xxx",
        "title": "生成一个 关于新概念英语的第一章的单词内容 组成一个页面的内容 给人感知一下",
        "imageUrl": "",
        "hotspots": [],
        "diagnostics": {
          "imageModel": "pending",
          "visionModel": "pending",
          "warnings": ["root_image_pending"]
        }
      }
    }
  },
  "rootNode": {
    "id": "ld_xxx",
    "imageUrl": "",
    "hotspots": []
  },
  "job": {
    "id": "ldj_xxx",
    "status": "queued",
    "type": "root_image"
  },
  "rootJobId": "ldj_xxx",
  "ready": false
}
```

兼容策略：

- 继续返回 `session` 和 `rootNode`，避免前端类型大改。
- 新增 `job` 和 `rootJobId`。
- `rootNode.imageUrl === ""` 表示 placeholder，不可渲染真实画布。
- 前端根据 `ready` 或 `job.status` 判断是否进入轮询。

### 7.2 查询任务状态

复用现有路径：

```text
GET /api/layer-demo/task/status?sessionId=lds_xxx&jobId=ldj_xxx
```

响应：

```json
{
  "session": {},
  "job": {
    "id": "ldj_xxx",
    "type": "root_image",
    "status": "running",
    "progress": {
      "stage": "image_generation",
      "message": "正在生成插画并识别热点"
    }
  },
  "node": {},
  "ready": false
}
```

ready 时：

```json
{
  "session": {},
  "job": {
    "id": "ldj_xxx",
    "type": "root_image",
    "status": "ready"
  },
  "node": {
    "id": "ld_xxx",
    "imageUrl": "/uploads/layer-demo/..."
  },
  "ready": true
}
```

failed 时：

```json
{
  "session": {},
  "job": {
    "id": "ldj_xxx",
    "type": "root_image",
    "status": "failed",
    "error": {
      "code": "root_image_failed",
      "message": "图片生成超时，请稍后重试"
    }
  },
  "ready": true
}
```

注意：这里的 `ready: true` 表示“轮询可以停止”，不是业务成功。业务成功要看 `job.status === "ready"`。

### 7.3 创建 drill job

路径可以先保持：

```text
POST /api/layer-demo/drill
```

改造前返回完整 child/transition/track。

改造后建议返回：

```json
{
  "session": {},
  "jobs": {
    "childJobId": "ldj_child_xxx"
  },
  "childJobId": "ldj_child_xxx",
  "ready": false,
  "cached": {
    "childNode": false,
    "transition": false,
    "trackSet": false
  }
}
```

如果 child 已缓存：

```json
{
  "session": {},
  "childNode": {},
  "transition": {},
  "jobs": {},
  "ready": true,
  "cached": {
    "childNode": true,
    "transition": true,
    "trackSet": false
  }
}
```

### 7.4 drill 后续状态查询

同样用：

```text
GET /api/layer-demo/task/status?sessionId=lds_xxx&jobId=ldj_child_xxx
```

child ready 后响应里带：

```json
{
  "session": {},
  "job": {},
  "node": {},
  "ready": true
}
```

如果 child ready 后系统自动创建 transition job，可以在响应里带：

```json
{
  "nextJob": {
    "id": "ldj_transition_xxx",
    "type": "transition_video",
    "status": "queued"
  }
}
```

第一阶段建议不要自动链太深。更稳妥的做法：

1. child job ready 后前端先可以进入子页。
2. transition job 可作为增强能力独立生成。
3. 不让 transition 失败拖死 child page。

## 8. 后台执行方式

### 8.1 第一阶段：Next.js `after()`

route 创建 job 后调用：

```ts
after(async () => {
  await runLayerDemoRootJob({
    sessionId,
    jobId,
    prompt,
    rootNodeId,
  })
})
```

优点：

- 改动小。
- 不引入新服务。
- 适合当前本地和单机部署。

风险：

- 进程重启会丢正在执行的任务。
- 多实例部署时同一个 job 可能被不同实例看到。
- 不适合高并发。

### 8.2 第二阶段：独立 worker

后续可以新增：

```text
scripts/layer-demo-worker.mjs
```

或 Next API 内部定时扫描 queued job。

建议扫描规则：

```text
找到 status=queued 的 job
  -> 使用文件锁或数据库锁抢占
  -> 标记 running
  -> 执行业务
  -> 标记 ready / failed
```

### 8.3 第三阶段：Redis/BullMQ 或数据库队列

当需要多实例和任务恢复时，再把 job store 替换成：

```text
MySQL generation_jobs
Redis queue
BullMQ worker
```

第一阶段不要上来就做这一层，避免把问题扩大。

## 9. 前端状态机

当前 `LayerDemoWorkbench` 的 root 生成状态：

```text
idle
generating_root
node_ready
error
```

改造后 root 生成建议细化为：

```text
idle
root_queued
generating_root
node_ready
error
```

也可以复用 `generating_root`，内部通过 job 文案显示 queued/running。

### 9.1 root 创建流程

```ts
async function generate() {
  setStage("generating_root")

  const data = await postCreateSession()
  setSession(data.session)
  setRootJobId(data.rootJobId)

  if (data.ready && data.rootNode?.imageUrl) {
    setStage("node_ready")
    return
  }

  startPolling(data.session.id, data.rootJobId)
}
```

### 9.2 轮询规则

建议：

```text
前 30 秒：每 1500ms 查询一次
30 秒后：每 3000ms 查询一次
超过 8 分钟：停止自动轮询，提示用户稍后刷新
```

不要用固定很短间隔，避免状态接口压力。

### 9.3 轮询停止条件

停止条件：

```text
job.status === "ready"
job.status === "failed"
job.status === "skipped"
用户点击清空
组件卸载
sessionId/jobId 变化
超过最大轮询时长
```

### 9.4 前端展示规则

placeholder session 下：

- 不渲染真实图片。
- 可以渲染 loading panel。
- 可以显示 `job.progress.message`。
- 禁用“进入细节”。

root ready 后：

- 设置完整 session。
- 选中第一个 hotspot。
- stage 进入 `node_ready`。

root failed 后：

- stage 进入 `error`。
- 展示 job error message。
- 保留 prompt，用户可以重新生成。

## 10. 代码推进顺序

推荐按以下顺序推进，避免一次改太多。

### 10.1 第一步：类型和 job store

修改：

```text
types/layer-demo.ts
src/server/services/layer-demo-job-store.ts
```

完成：

- 定义 `LayerDemoJobType`。
- 定义 `LayerDemoJobStatus`。
- 定义 `LayerDemoJob`。
- 实现读写 job 文件。
- 实现 job 状态更新 helpers。

这一阶段不改接口，只保证 job store 可被调用。

### 10.2 第二步：placeholder session 工具

修改：

```text
src/server/services/layer-demo-async-workflow.ts
```

完成：

- 创建 placeholder root node。
- 创建 placeholder session。
- 写入 session。
- 创建 root job。

关键点：

- placeholder root node 必须符合 `LayerDemoNode` 类型。
- `imageUrl` 为空字符串。
- diagnostics 标记 `root_image_pending`。
- `imageModel` / `visionModel` 用 `pending`。

### 10.3 第三步：root job runner

修改：

```text
src/server/services/layer-demo-async-workflow.ts
```

完成：

- `markLayerDemoJobRunning`。
- 调用 `runOpenFlipbookQueued({ queue: "image" })`。
- 在 queue task 中执行 `generateLayerDemoPage()`。
- 创建真实 root node。
- 覆盖 session 中 placeholder root node。
- `markLayerDemoJobReady`。
- catch error 后 `markLayerDemoJobFailed`。
- session 上记录失败 warning 或 error。

关键点：

- 成功后 root node id 应保持 placeholder 的 `rootNodeId`，不要生成另一个 id。
- 否则前端轮询期间拿到的 `rootNodeId` 会失效。

### 10.4 第四步：改造 `session/create`

修改：

```text
app/api/layer-demo/session/create/route.ts
```

完成：

- 不再直接 `await generateLayerDemoPage()`。
- 调用 `createLayerDemoSessionAsync()`。
- 使用 `after()` 调度 root runner。
- 立即返回 session + rootNode + rootJobId + job。

关键点：

- 保持老字段 `session`、`rootNode`。
- 新增字段不要破坏老客户端。
- 错误处理继续用现有 `fail()`。

### 10.5 第五步：改造 `task/status`

修改：

```text
app/api/layer-demo/task/status/route.ts
```

完成：

- 支持 `jobId` 查询。
- 如果有 `jobId`，读取 job。
- 返回 job、node、transition、trackSet、ready。
- 保留原来的 `transitionId` 查询逻辑，避免破坏转场播放轮询。

关键点：

```text
jobId 有值：走新 job 状态逻辑
transitionId 有值：走旧 transition 状态逻辑
两个都没有：只返回 session
```

### 10.6 第六步：前端 root 轮询

修改：

```text
components/layer-demo/layer-demo-workbench.tsx
```

完成：

- 新增 `rootJobId` state。
- `generate()` 接收异步创建响应。
- 创建后启动轮询。
- 轮询 ready 后更新 session。
- failed 后展示错误。
- reset 时清理 jobId 和轮询。

关键点：

- 不要在 `generate()` 中等待完整生成。
- 不要让用户重复点击创建多个 job，busy 时禁用按钮。

### 10.7 第七步：drill 异步化

修改：

```text
app/api/layer-demo/drill/route.ts
src/server/services/layer-demo-async-workflow.ts
components/layer-demo/layer-demo-workbench.tsx
```

完成：

- drill route 不再等待完整 child + transition + track。
- 创建 `detail_image` job 后立即返回。
- 前端对 child job 轮询。
- child ready 后进入 child node。

第一阶段建议先不把 transition 串进去。先保证“进入细节页”不长请求。

### 10.8 第八步：transition 和 track 独立 job

修改：

```text
src/server/services/layer-demo-async-workflow.ts
app/api/layer-demo/task/status/route.ts
components/layer-demo/layer-demo-workbench.tsx
```

完成：

- child ready 后按 options 创建 transition job。
- transition job 后台执行 `generateTransition()`。
- transition ready 后前端播放转场。
- track job 作为 transition 后续增强任务。
- track failed 不影响 transition 播放。

关键点：

- 不要让 track 成为 transition ready 的硬依赖。
- 最小体验是 child page 可用。

## 11. 兼容策略

### 11.1 API 响应兼容

保留旧字段：

```text
session
rootNode
childNode
transition
trackSet
cached
```

新增字段：

```text
job
jobs
rootJobId
childJobId
ready
nextJob
```

老客户端如果只看 `session/rootNode`，仍能拿到 placeholder。新客户端使用 `jobId` 判断是否继续轮询。

### 11.2 session 兼容

`LayerDemoFlipbookSession` 不必强制新增 `jobs` 字段。job 可以独立保存在 `layer-demo-jobs.json`。

原因：

- 避免 session.json 过大。
- 避免频繁更新 job 造成 session 写冲突。
- job 生命周期和 session 内容生命周期不同。

### 11.3 task/status 兼容

旧逻辑：

```text
sessionId + transitionId
```

新逻辑：

```text
sessionId + jobId
```

两者都支持。不要删除 transitionId 路径。

## 12. 错误处理

### 12.1 root job 失败

需要写入：

- job.status = failed
- job.error.code = root_image_failed
- job.error.message = 可展示中文错误
- session root diagnostics warnings 增加 `root_image_failed`

前端：

- 停止轮询。
- 展示错误。
- 保留用户 prompt。
- 允许重新生成。

### 12.2 child job 失败

需要写入：

- job.status = failed
- job.error.code = detail_image_failed
- parent hotspot drill.state = failed
- parent hotspot drill.error = 错误摘要

前端：

- 当前页不跳转。
- 该 hotspot 展示失败状态。
- 用户可再次点击进入细节重试。

### 12.3 transition job 失败

需要写入：

- job.status = failed
- job.error.code = transition_video_failed
- hotspot drill.state = ready
- hotspot drill.error = transition 错误摘要

前端：

- 如果 child page 已 ready，允许直接进入 child page。
- 可以提示转场生成失败，但不阻断学习。

### 12.4 track job 失败

track 失败只影响动态轮廓，不影响转场视频和页面切换。

需要写入：

- job.status = failed
- job.error.code = track_video_failed

前端：

- 播放 transition video。
- 无 trackSet 时降级为普通转场或静态 overlay。

## 13. 并发和限流

第一阶段复用：

```text
runOpenFlipbookQueued
```

建议 env：

```text
LAYER_DEMO_IMAGE_QUEUE_TIMEOUT_MS=360000
LAYER_DEMO_DETAIL_QUEUE_TIMEOUT_MS=420000
LAYER_DEMO_TRANSITION_QUEUE_TIMEOUT_MS=900000
LAYER_DEMO_TRACK_QUEUE_TIMEOUT_MS=240000
```

并发短期可以沿用 openflipbook：

```text
OPENFLIPBOOK_IMAGE_CONCURRENCY=1
OPENFLIPBOOK_CPU_CONCURRENCY=1
OPENFLIPBOOK_VIDEO_CONCURRENCY=1
```

如果要分离命名，再改 queue 工具读取 Layer Demo 专属 env。

## 14. 快速推进策略

为了尽快解决“接口不能一直挂着”，推荐按 MVP 切：

### MVP 1：root create 异步化

只改：

```text
types/layer-demo.ts
src/server/services/layer-demo-job-store.ts
src/server/services/layer-demo-async-workflow.ts
app/api/layer-demo/session/create/route.ts
app/api/layer-demo/task/status/route.ts
components/layer-demo/layer-demo-workbench.tsx
```

交付效果：

- 创建接口立即返回。
- root 生成后台跑。
- 前端轮询 root job。
- root ready 后展示页面。

### MVP 2：drill child 异步化

只把 child page 从同步请求里拆出来。

交付效果：

- 点击进入细节不会长时间挂请求。
- child ready 后进入细节。
- transition 仍可先保持旧逻辑或临时关闭。

### MVP 3：transition/track 独立化

把 transition 和 track 变成独立 job。

交付效果：

- child page 是主路径。
- transition 是增强路径。
- track 是更后的增强路径。
- 任一增强失败不拖死主路径。

## 15. 不在第一阶段做的事

第一阶段明确不做：

- 不引入 Redis。
- 不引入 BullMQ。
- 不新增数据库表。
- 不做任务取消。
- 不做跨进程抢锁。
- 不做完整任务恢复。
- 不把 vision、autolabel 拆成独立 job。
- 不重构整个 openflipbook workflow。

原因：当前最紧急的问题是长请求体验。先改变 API 形态，再逐步增强任务系统。

## 16. 最终验收口径

这次异步化完成后，产品上应满足：

```text
POST /api/layer-demo/session/create 不再等待 AI 完整生成。
前端不依赖单个长连接。
root 生成通过 jobId 多轮查询推进。
失败状态能被 job 记录并展示。
drill 主链路也可以按 job 查询推进。
transition/track 失败不影响 child page 可用。
```

工程上应满足：

```text
慢任务都有 jobId。
job 状态文件可读。
session 文件仍是最终页面数据来源。
route 层只负责任务创建和状态读取，不承载长耗时生成。
后台 runner 负责执行生成并写回 session/job。
```

