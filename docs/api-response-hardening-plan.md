# API 用户响应收口与内部诊断字段隔离推进方案

## 1. 背景

当前生成详情接口曾经把数据库里的生成记录和生成链路信息直接返回给前端。典型响应里包含：

- `inputPayload`
- `expandResult`
- `generateResult`
- `generateResult.prompt`
- `generateResult.attempts`
- `attempts.endpoint`
- `attempts.requestId`
- `model`
- `upstream`
- `timings`

这些字段对最终用户没有必要，而且会暴露内部模型网关、备用线路、请求链路、prompt、耗时和错误细节。用户侧接口应该只返回用户界面需要展示和继续轮询所需的信息；内部诊断信息应该只进入日志、数据库、后台受控诊断接口。

本计划的目标是把生成、批量生成、反馈相关 API 统一改成明确的响应 DTO，禁止用户接口复用内部数据库记录或内部诊断结构。

## 2. 当前已完成的临时修复

已先修复：

- `app/api/generations/[generationNo]/route.ts`

修复方式：

- 移除 `inputPayload`
- 移除 `expandResult`
- 移除 `generateResult`
- 改为 `serializeGenerationDetail(record)` 白名单返回

当前详情接口目标响应形态：

```json
{
  "success": true,
  "generation": {
    "generationNo": "GEN202604271307405503",
    "title": "用户输入标题或主题",
    "topic": "用户输入标题或主题",
    "style": "scene",
    "provider": "gemini",
    "imageUrl": "https://file.yboshi.com/uploads/generated/2026/04/GEN202604271307405503.png",
    "cost": 8,
    "status": "success",
    "errorMessage": null,
    "variantGroupNo": "VGR202604271307408451",
    "variantIndex": 1,
    "variantCount": 1,
    "regenerationIndex": 0,
    "watermarkEnabled": true,
    "downloadFileName": "xxx.png"
  }
}
```

这只是第一步。后续应该把这个临时本地序列化器迁移成统一的用户响应序列化器，避免每个 route 自己手写。

## 3. 总目标

### 3.1 用户侧 API 的原则

用户侧 API 默认只返回：

- 用户输入的标题或主题
- 生成编号
- 图片 URL
- 状态
- 公开错误信息
- 前端继续轮询、下载、预览、多候选选择所需字段

用户侧 API 默认不返回：

- 数据库内部 id
- 原始输入 payload 快照
- 扩写结果快照
- 最终 prompt
- 模型名
- 上游网关名
- 上游 request id
- endpoint URL
- attempts 列表
- timings
- fallback/debug 信息
- 反馈事件中的 prompt 或生成摘要

### 3.2 后台 API 的原则

后台接口分两层：

1. 普通 admin 列表页
   - 可以看到业务排障摘要
   - 默认不返回 endpoint URL
   - 默认不返回完整 requestId
   - 默认不返回完整 prompt

2. superadmin 诊断详情
   - 可以看到更完整的诊断信息
   - 仍然应该避免默认暴露 endpoint URL
   - 如果确实需要 endpoint，应放进明确的诊断接口或 `debug=1` 分支，并限制 superadmin 权限

### 3.3 技术目标

- 所有用户 API route 不直接 spread 数据库 row。
- 所有用户 API route 不直接返回 service 内部对象。
- 所有用户 API route 使用 `serializeUser*` 白名单 DTO。
- 所有 admin API route 使用 `serializeAdmin*` 或明确的 diagnostic sanitizer。
- `generateResult` 只在内部存储、日志、后台诊断中使用，不进入普通用户响应。
- 建立一个轻量检查脚本，防止用户接口再次返回禁用字段。

## 4. 字段分级

### 4.1 用户侧允许字段

| 字段 | 是否允许 | 说明 |
| --- | --- | --- |
| `generationNo` | 允许 | 用户侧生成记录主标识 |
| `title` | 允许 | 用户输入标题或主题，推荐前端展示用这个 |
| `topic` | 允许 | 兼容现有前端，后续可逐步收敛到 `title` |
| `style` | 允许 | 前端展示和状态恢复需要 |
| `provider` | 允许 | 业务层 provider，比如 `gemini`，不等同上游网关 |
| `imageUrl` | 允许 | 用户最终需要的图片 URL |
| `cost` | 允许 | 用户扣费展示需要 |
| `status` | 允许 | `queued/processing/success/failed` |
| `errorMessage` | 允许 | 必须是已清洗后的公开错误 |
| `variantGroupNo` | 允许 | 多候选分组选择需要 |
| `variantIndex` | 允许 | 多候选排序需要 |
| `variantCount` | 允许 | 多候选展示需要 |
| `batchNo` | 允许 | 批量生成主标识 |
| `batchIndex` | 允许 | 批量主题序号 |
| `exportNo` | 允许 | 导出任务主标识 |
| `watermarkEnabled` | 允许 | 下载预览需要 |
| `downloadFileName` | 允许 | 下载体验需要 |
| `qualityStatus` | 条件允许 | 用户界面确实需要显示反馈状态时允许 |
| `regenerationIndex` | 条件允许 | 质量补生成提示需要 |
| `createdAt/updatedAt` | 条件允许 | 历史列表需要时允许，详情轮询接口不默认给 |

### 4.2 用户侧默认禁止字段

| 字段 | 禁止原因 |
| --- | --- |
| `id` | 数据库主键，不应作为用户 API 标识 |
| `userId` | 用户内部 id，用户侧不需要 |
| `batchId` | 数据库主键，不应外露 |
| `sourceGenerationId` | 数据库 lineage id，用户侧不需要 |
| `rootGenerationId` | 数据库 lineage id，用户侧不需要 |
| `feedbackCaseId` | 数据库主键，用户侧不需要 |
| `inputPayload` | 原始请求和内部派生参数，不应外露 |
| `inputPayloadSnapshot` | 同上 |
| `expandResult` | 内部扩写结果，不应外露 |
| `expandResultSnapshot` | 同上 |
| `generateResult` | 生成链路完整结果，不应外露 |
| `generateResultSummary` | 仍包含诊断信息，用户侧不应返回 |
| `prompt` | 最终 prompt，不应外露 |
| `promptSnapshot` | 同上 |
| `attempts` | 上游调用尝试细节，不应外露 |
| `endpoint` | 模型网关 URL，不应外露 |
| `requestId` | 上游或内部链路 request id，不应外露 |
| `sharedRequestId` | 上游批量请求 id，不应外露 |
| `model` | 模型名属于内部路由细节 |
| `upstream` | 真实上游网关属于内部路由细节 |
| `timings` | 生成耗时明细属于内部诊断 |
| `upstreamImageIndex` | 上游返回索引属于内部实现 |
| `multiImageRequest` | 内部生成策略 |
| `fallbackUsed` | 内部生成策略 |
| `fallbackReason` | 内部生成策略 |

### 4.3 admin 允许的诊断摘要字段

普通 admin 可以保留：

- `model`，可选，列表需要时展示
- `upstream`，可选，列表需要时展示
- `attempts[].ok`
- `attempts[].status`
- `attempts[].durationMs`
- `attempts[].error`，需要截断和清洗
- `attempts[].returnedCount`
- `attempts[].requestedCount`

普通 admin 默认不返回：

- `attempts[].endpoint`
- `attempts[].requestId`
- 完整 `prompt`
- 完整 `generateResult`

### 4.4 superadmin 允许的诊断字段

superadmin 可以在详情页保留：

- `promptSnapshot`
- `model`
- `upstream`
- `requestId`，建议脱敏或仅详情页可见
- `generateResultSummary` 的清洗版本

superadmin 也不应该默认返回：

- `endpoint`
- 未截断的上游错误原文
- base64 图片数据

如果确实需要 `endpoint`，建议新建明确接口：

```text
GET /api/admin-superadmin/diagnostics/generations/:generationNo
```

并且：

- 必须 `requireSuperadmin()`
- 默认 `Cache-Control: no-store`
- 返回前记录审计日志
- 不被普通列表页调用

## 5. 接口风险清单

### 5.1 `GET /api/generations/[generationNo]`

文件：

- `app/api/generations/[generationNo]/route.ts`

当前状态：

- 已临时改成白名单返回。

后续目标：

- 把 `serializeGenerationDetail()` 移到统一 serializer。
- 命名为 `serializeUserGenerationDetail(record)`。
- 禁止 route 内继续手写字段。

目标响应：

```json
{
  "success": true,
  "generation": {
    "generationNo": "GENxxx",
    "title": "用户输入标题",
    "topic": "用户输入标题",
    "style": "scene",
    "provider": "gemini",
    "imageUrl": "https://...",
    "cost": 8,
    "status": "success",
    "errorMessage": null,
    "variantGroupNo": "VGRxxx",
    "variantIndex": 1,
    "variantCount": 1,
    "regenerationIndex": 0,
    "watermarkEnabled": true,
    "downloadFileName": "xxx.png"
  }
}
```

### 5.2 `POST /api/generations`

文件：

- `app/api/generations/route.ts`

当前问题：

- 创建后使用 `serializeGenerationRecord(record)`。
- 该序列化器返回字段偏多，包括数据库 id、batch id、source/root id、feedbackCaseId、billingMode、qualityStatus、createdAt、updatedAt 等。
- 虽然没有返回 `generateResult`，但这是“内部记录序列化器复用到用户 API”的问题。

建议改法：

```ts
return ok({
  generation: serializeUserGeneration(record),
  generations: [serializeUserGeneration(record)],
})
```

多候选路径：

```ts
const generations = records.map((record) => serializeUserGeneration(record))
return ok({
  generation: generations[0],
  generations,
})
```

注意：

- `generationNo` 必须保留。
- `variantGroupNo/variantIndex/variantCount` 必须保留。
- 前端当前 `mapGenerationResult()` 里的 `id` 是可选字段，理论上可移除。
- 如果前端某处用 `id` 做 key，需要改成 `generationNo`。

### 5.3 `GET /api/generations`

文件：

- `app/api/generations/route.ts`

当前问题：

- 历史列表 `generations` 也使用 `serializeGenerationRecord(record)`。
- 返回字段比历史页需要的多。

建议改法：

```ts
return ok({
  generations: rows.items.map((record) => serializeUserGenerationListItem(record)),
  generationGroups: generationGroups.items.map(serializeUserGenerationGroup),
  generationsPagination: rows.pagination,
  generationGroupsPagination: generationGroups.pagination,
})
```

用户历史列表允许比详情多一些字段：

- `createdAt`
- `updatedAt`
- `qualityStatus`
- `billingMode` 是否保留要看 UI，如果只是内部逻辑，建议去掉。

### 5.4 `POST /api/generations/[generationNo]/quality-feedback`

文件：

- `app/api/generations/[generationNo]/quality-feedback/route.ts`
- `src/server/services/generation-feedback-service.ts`

当前问题：

- route 直接 `return ok(result)`。
- `result.event` 由 `serializeFeedbackEvent()` 返回。
- `serializeFeedbackEvent()` 包含：
  - `promptSnapshot`
  - `generateResultSummary`
  - `model`
  - `upstream`
  - `requestId`
- `generateResultSummary.attempts` 还会包含：
  - `endpoint`
  - `requestId`

这是用户侧最应该优先修的剩余问题。

#### 5.4.1 用户侧目标响应

用户提交反馈后，只需要知道：

- 是否已退款
- 接下来动作
- 反馈 case 的公开状态
- 是否创建了补生成任务
- 补生成任务的公开字段

目标响应：

```json
{
  "success": true,
  "case": {
    "caseNo": "GFC20260427...",
    "status": "open",
    "problemType": "label_error",
    "autoRegenerationAttemptCount": 1,
    "maxAutoRegenerations": 5,
    "refundedCredits": 8
  },
  "nextAction": "regenerating",
  "generation": {
    "generationNo": "GEN20260427...",
    "title": "用户输入标题",
    "topic": "用户输入标题",
    "style": "scene",
    "provider": "gemini",
    "imageUrl": null,
    "cost": 0,
    "status": "processing",
    "errorMessage": null,
    "regenerationIndex": 1,
    "watermarkEnabled": true
  },
  "didRefund": true
}
```

不返回：

```json
{
  "event": "...",
  "promptSnapshot": "...",
  "generateResultSummary": "...",
  "model": "...",
  "upstream": "...",
  "requestId": "..."
}
```

#### 5.4.2 关键实现细节

当前 route 有一个内部依赖：

```ts
if (result.generation?.id && result.nextAction === "regenerating") {
  const generationId = Number(result.generation.id)
  after(async () => {
    await processGeneration(generationId)
  })
}
```

用户响应去掉 `id` 后，不能直接删掉内部 id，否则后台补生成无法启动。

推荐 service 返回双层结果：

```ts
type SubmitGenerationQualityFeedbackResult = {
  publicResult: UserGenerationQualityFeedbackResponse
  backgroundGenerationId: number | null
}
```

route 改成：

```ts
const { publicResult, backgroundGenerationId } =
  await submitGenerationQualityFeedback(...)

if (backgroundGenerationId && publicResult.nextAction === "regenerating") {
  after(async () => {
    await processGeneration(backgroundGenerationId)
  })
}

return ok(publicResult)
```

这样内部 id 留在服务端，不进响应体。

备选方案：

- 新增 `processGenerationByNo(generationNo)`。
- route 根据公开的 `generationNo` 启动后台任务。

不推荐：

- 为了后台处理继续把 `id` 返回给用户。

### 5.5 `POST /api/generation-feedback-cases/[caseNo]/contact`

文件：

- `app/api/generation-feedback-cases/[caseNo]/contact/route.ts`
- `src/server/services/generation-feedback-service.ts`

当前状态：

- route 也直接 `return ok(result)`。
- 当前 result 主要是 `case: serializeFeedbackCase(feedbackCase)`。
- 需要检查 `serializeFeedbackCase()` 是否包含内部 id、用户 id、rootGenerationId、latestGenerationId 等。

建议：

- 新增 `serializeUserFeedbackCase()`
- 用户侧 contact 接口只返回：
  - `caseNo`
  - `status`
  - `notifyStatus`
  - `contactEmail`
  - `contactPhone`
  - `notifyChannel`
  - `updatedAt`

如果已有字段都需要，也仍应使用白名单，不直接返回内部 case row。

### 5.6 `POST /api/generation-batches`

文件：

- `app/api/generation-batches/route.ts`
- `src/server/services/generation-batch-service.ts`

当前问题：

- `createGenerationBatch()` 返回 `batch`。
- `batch` 由 `serializeBatch()` 生成。
- `serializeBatch()` 内部 `items` 使用 `serializeGenerationRecord(item)`。
- 用户侧批量接口因此继承了生成记录的内部字段。

建议：

新增：

```ts
function serializeUserGenerationBatch(...)
function serializeUserBatchItem(...)
function serializeUserBatchTopicGroup(...)
```

把：

```ts
items: items.map((item) => ({
  ...serializeGenerationRecord(item),
  generationNo: item.generationNo,
  batchIndex: item.batchIndex ?? 0,
}))
```

改成：

```ts
items: items.map((item) => serializeUserBatchItem(item))
```

用户侧 batch item 允许：

- `generationNo`
- `batchIndex`
- `variantGroupNo`
- `variantIndex`
- `variantCount`
- `topic`
- `style`
- `provider`
- `imageUrl`
- `cost`
- `status`
- `watermarkEnabled`
- `qualityStatus`
- `regenerationIndex`
- `errorMessage`
- `downloadFileName`
- `createdAt`
- `updatedAt`

不允许：

- `id`
- `batchId`
- `sourceGenerationId`
- `rootGenerationId`
- `feedbackCaseId`
- `inputPayload`
- `generateResult`
- `expandResult`
- `attempts`
- `model`
- `upstream`
- `endpoint`

### 5.7 `GET /api/generation-batches/[batchNo]`

文件：

- `app/api/generation-batches/[batchNo]/route.ts`

当前问题：

- 同样返回 `serializeBatch()` 结果。

建议：

- `getGenerationBatchByNo()` 返回用户 DTO，或者 service 内部分成：

```ts
getUserGenerationBatchByNo()
getAdminGenerationBatchByNo()
```

推荐更清晰的命名：

```ts
export async function getUserGenerationBatchByNo(batchNo: string, userId: number)
export async function getAdminGenerationBatchByNo(batchNo: string)
```

这样用户 route 不会误拿 admin DTO。

### 5.8 批量重试与选择接口

文件：

- `app/api/generation-batches/[batchNo]/retry-failed/route.ts`
- `app/api/generation-batches/[batchNo]/selected-variants/route.ts`

当前问题：

- 都返回 `{ batch }`，batch 来源和上面一致。

建议：

- 复用 `serializeUserGenerationBatch()`。
- 不在 route 里做二次过滤，避免重复实现。

### 5.9 批量导出接口

文件：

- `app/api/generation-batches/[batchNo]/exports/route.ts`
- `app/api/generation-batches/[batchNo]/exports/[exportNo]/route.ts`
- `src/server/services/generation-batch-export-service.ts`

当前重点：

- 需要确认 export DTO 是否返回数据库 id、内部 file path、本地绝对路径、内部错误。

目标用户 export DTO：

```json
{
  "exportNo": "EXPxxx",
  "batchNo": "BATCHxxx",
  "status": "processing",
  "mode": "selected",
  "fileUrl": null,
  "fileSize": null,
  "itemCount": 10,
  "watermarkEnabled": true,
  "errorMessage": null,
  "createdAt": "2026-04-27 13:00:00",
  "updatedAt": "2026-04-27 13:00:00"
}
```

不返回：

- 数据库 id
- 本地文件路径
- 内部对象存储 key，除非它本身就是公开下载所需 key
- 未清洗错误堆栈

### 5.10 `GET /api/admin/generations`

文件：

- `app/api/admin/generations/route.ts`
- `src/server/services/generation-service.ts`

当前问题：

- `listAdminGenerations()` 把 `getGenerationResultSummary(record.generateResult)` 展开到 record。
- `getGenerationResultSummary()` 里的 attempts 来自 `sanitizeAttempt()`。
- `sanitizeAttempt()` 当前包含 `endpoint`。

建议：

拆成两个 sanitizer：

```ts
function sanitizeAttemptSummary(value: unknown) {
  return {
    upstream,
    attempt,
    ok,
    model,
    status,
    contentType,
    error,
    durationMs,
    requestedCount,
    returnedCount,
  }
}

function sanitizeAttemptDiagnostics(value: unknown) {
  return {
    ...sanitizeAttemptSummary(value),
    requestId,
    endpoint,
  }
}
```

普通 admin 列表：

```ts
getGenerationResultSummary(record.generateResult, {
  diagnostics: "summary",
})
```

superadmin 诊断详情：

```ts
getGenerationResultSummary(record.generateResult, {
  diagnostics: "full",
})
```

如果暂时不做 superadmin 诊断详情，先把 `endpoint` 从 `sanitizeAttempt()` 删除是最快安全做法。

### 5.11 `GET /api/admin/generation-batches/[batchNo]`

文件：

- `app/api/admin/generation-batches/[batchNo]/route.ts`
- `src/server/services/generation-batch-service.ts`

当前问题：

- `getAdminGenerationBatchByNo()` 调用：

```ts
serializeBatch(rows.batch, rows.items, latestExport, {
  includeAttempts: true,
})
```

- 这会把 attempts 带到 batch item。
- attempts 当前可能带 endpoint。

建议：

- 保留 attempts summary。
- 删除 endpoint。
- requestId 默认不返回。
- 如需完整诊断，新建 superadmin diagnostics endpoint。

### 5.12 superadmin 反馈详情

文件：

- `app/api/admin-superadmin/generation-feedback-cases/[caseNo]/route.ts`
- `src/server/services/generation-feedback-service.ts`

当前情况：

- superadmin 反馈详情会用 `serializeFeedbackEvent()`。
- `serializeFeedbackEvent()` 返回 `promptSnapshot` 和 `generateResultSummary`。

判断：

- 这是后台质检定位问题可能需要的字段，不属于普通用户接口。
- 但 `generateResultSummary` 里的 attempts 不应该默认带 `endpoint`。

建议：

- superadmin 可以保留 `promptSnapshot`。
- `generateResultSummary` 使用 `sanitizeGenerationDiagnosticsSummary({ includeEndpoint: false })`。
- 如确实需要 endpoint，做单独诊断接口。

## 6. 建议新增的 DTO 与 serializer 文件

推荐新增文件：

```text
src/server/services/generation-response-serializers.ts
```

如果想更小 diff，也可以先放在现有 service 文件里，稳定后再拆。长期建议拆出独立文件，因为这里是 API 合同边界，不应该混在生成业务流程里。

### 6.1 用户生成 DTO

建议在 `types/generator.ts` 增加：

```ts
export interface UserGenerationPayload {
  generationNo: string
  title: string
  topic: string
  style: CardStyle | string
  provider?: StoredImageProvider | string | null
  imageUrl: string | null
  cost: number
  status: GenerationStatus | string
  errorMessage?: string | null
  variantGroupNo?: string | null
  variantIndex?: number | null
  variantCount?: number | null
  batchIndex?: number | null
  qualityStatus?: GenerationQualityStatus | string
  regenerationIndex?: number
  watermarkEnabled: boolean
  downloadFileName?: string | null
  createdAt?: string
  updatedAt?: string
}
```

注意：

- 不包含 `id`。
- 不包含 `batchId`。
- 不包含 `sourceGenerationId/rootGenerationId/feedbackCaseId`。
- 不包含任何诊断字段。

### 6.2 用户 batch DTO

建议在 `types/generator.ts` 调整或新增：

```ts
export interface UserGenerationBatchPayload {
  batchNo: string
  title: string
  style: CardStyle | string
  provider?: StoredImageProvider | string | null
  watermarkEnabled: boolean
  status: GenerationBatchStatus | string
  topicCount?: number
  variantCount?: number
  totalVariantCount?: number
  availableTopicCount?: number
  unavailableTopicCount?: number
  selectedImageCount?: number
  totalCount: number
  queuedCount: number
  processingCount: number
  successCount: number
  failedCount: number
  totalCostCredits: number
  refundedCredits: number
  createdAt: string
  updatedAt: string
  startedAt?: string | null
  completedAt?: string | null
  latestExport?: UserGenerationBatchExportPayload | null
  items: UserGenerationPayload[]
  topicGroups?: UserGenerationBatchTopicGroupPayload[]
}
```

如果前端当前强依赖 `id`：

- 第一步可以保留 batch 的 `id`，但标记为 deprecated。
- 第二步前端改为使用 `batchNo`。
- 第三步移除用户响应里的 `id`。

### 6.3 admin 诊断 DTO

```ts
export interface AdminGenerationAttemptSummary {
  upstream?: ImageGenerationUpstream | string
  attempt: number
  ok: boolean
  model?: string
  status?: number
  contentType?: string | null
  error?: string | null
  durationMs?: number
  requestedCount?: number
  returnedCount?: number
}
```

不包含：

- `endpoint`
- `requestId`

如有完整诊断需要：

```ts
export interface SuperadminGenerationAttemptDiagnostics
  extends AdminGenerationAttemptSummary {
  requestId?: string | null
  endpoint?: string | null
}
```

但只在 superadmin diagnostics endpoint 使用。

## 7. Serializer 设计

### 7.1 用户 generation serializer

```ts
export function serializeUserGeneration(record: GenerationRecordPublicRow): UserGenerationPayload {
  return {
    generationNo: record.generationNo,
    title: record.topic,
    topic: record.topic,
    style: record.style,
    provider: record.provider,
    imageUrl: record.imageUrl,
    cost: record.costCredits,
    status: record.status,
    errorMessage: sanitizePublicGenerationErrorMessage(record.errorMessage),
    variantGroupNo: record.variantGroupNo,
    variantIndex: record.variantIndex,
    variantCount: record.variantCount,
    batchIndex: record.batchIndex,
    qualityStatus: record.qualityStatus,
    regenerationIndex: record.regenerationIndex,
    watermarkEnabled: Boolean(record.watermarkEnabled),
    downloadFileName: record.downloadFileName,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}
```

详情接口如果要更少字段，可以包一层：

```ts
export function serializeUserGenerationDetail(record: GenerationRecordPublicRow) {
  const generation = serializeUserGeneration(record)
  return {
    generationNo: generation.generationNo,
    title: generation.title,
    topic: generation.topic,
    style: generation.style,
    provider: generation.provider,
    imageUrl: generation.imageUrl,
    cost: generation.cost,
    status: generation.status,
    errorMessage: generation.errorMessage,
    variantGroupNo: generation.variantGroupNo,
    variantIndex: generation.variantIndex,
    variantCount: generation.variantCount,
    regenerationIndex: generation.regenerationIndex,
    watermarkEnabled: generation.watermarkEnabled,
    downloadFileName: generation.downloadFileName,
  }
}
```

### 7.2 用户 batch serializer

```ts
function serializeUserBatchItem(item: GenerationRow): UserGenerationPayload {
  return {
    ...serializeUserGeneration(item),
    batchIndex: item.batchIndex ?? 0,
  }
}
```

注意：

- 不要 spread `serializeGenerationRecord(item)`。
- 不要加 `getSanitizedGenerationResultSummary(item.generateResult)`。

### 7.3 用户 feedback serializer

新增：

```ts
function serializeUserFeedbackResult(input: {
  feedbackCase: FeedbackCaseRow
  generation: GenerationRow | null
  nextAction: "regenerating" | "contact_required" | "already_processing"
  didRefund: boolean
}) {
  return {
    case: serializeUserFeedbackCase(input.feedbackCase),
    nextAction: input.nextAction,
    generation: input.generation
      ? serializeUserGeneration(input.generation)
      : null,
    didRefund: input.didRefund,
  }
}
```

用户响应不包含 event。

如果前端确实需要 eventNo 做 UI 提示，可以只返回：

```ts
event: {
  eventNo: row.eventNo,
  eventType: row.eventType,
  createdAt: row.createdAt,
}
```

不要返回 prompt 和 generateResult summary。

### 7.4 诊断 summary serializer

```ts
function sanitizeAttemptSummary(value: unknown) {
  const record = asRecord(value)
  if (!record) return null

  return {
    upstream: asString(record.upstream),
    attempt: asNumber(record.attempt) ?? 1,
    ok: record.ok === true,
    model: asString(record.model),
    status: asNumber(record.status),
    contentType: asString(record.contentType) ?? null,
    error: asString(record.error)?.slice(0, 500) ?? null,
    durationMs: asNumber(record.durationMs),
    requestedCount: asNumber(record.requestedCount),
    returnedCount: asNumber(record.returnedCount),
  }
}
```

完整诊断：

```ts
function sanitizeAttemptDiagnostics(value: unknown) {
  const summary = sanitizeAttemptSummary(value)
  const record = asRecord(value)
  if (!summary || !record) return null

  return {
    ...summary,
    requestId: asString(record.requestId) ?? null,
    endpoint: asString(record.endpoint) ?? null,
  }
}
```

普通 admin 使用 summary；superadmin diagnostics 才使用 diagnostics。

## 8. 快速推进路线

目标是最快把风险降下来，同时控制前端回归。

### Phase 0 - 先确认当前改动边界

执行：

```powershell
git status --short
git diff -- app/api/generations/[generationNo]/route.ts
```

注意：

- 当前工作区有其他未提交改动，不要回滚。
- 本计划只改 API 响应收口相关文件。

### Phase 1 - 修最高风险用户反馈接口

改动文件：

- `app/api/generations/[generationNo]/quality-feedback/route.ts`
- `src/server/services/generation-feedback-service.ts`

具体做法：

1. 新增 `serializeUserFeedbackCase()`。
2. 新增 `serializeUserGenerationSummary()` 或复用 `serializeUserGeneration()`。
3. 修改 `submitGenerationQualityFeedback()` 返回：

```ts
return {
  publicResult: {
    case: serializeUserFeedbackCase(result.feedbackCase),
    nextAction: result.nextAction,
    generation: serializeUserGenerationSummary(result.generation),
    didRefund: result.didRefund,
  },
  backgroundGenerationId: result.generation?.id ?? null,
}
```

4. route 中：

```ts
const { publicResult, backgroundGenerationId } =
  await submitGenerationQualityFeedback(...)

if (backgroundGenerationId && publicResult.nextAction === "regenerating") {
  after(async () => {
    await processGeneration(backgroundGenerationId)
  })
}

return ok(publicResult)
```

验收：

- 用户反馈响应里没有 `event`。
- 没有 `promptSnapshot`。
- 没有 `generateResultSummary`。
- 没有 `model/upstream/requestId/endpoint`。
- 补生成仍会启动。

### Phase 2 - 建用户 generation serializer 并替换生成接口

改动文件：

- `src/server/services/generation-service.ts` 或新增 `src/server/services/generation-response-serializers.ts`
- `app/api/generations/route.ts`
- `app/api/generations/[generationNo]/route.ts`

具体做法：

1. 新增 `serializeUserGeneration()`。
2. 新增 `serializeUserGenerationDetail()`。
3. `POST /api/generations` 改用 `serializeUserGeneration()`。
4. `GET /api/generations` 改用 `serializeUserGeneration()` 或 `serializeUserGenerationListItem()`。
5. `GET /api/generations/[generationNo]` 改用统一 serializer，删除 route 内本地 serializer。

验收：

- 生成创建响应没有 `id/batchId/sourceGenerationId/rootGenerationId/feedbackCaseId`。
- 详情响应仍能让工作台轮询成功。
- 历史页仍能展示图片、下载、反馈入口。

### Phase 3 - 建用户 batch serializer 并替换批量接口

改动文件：

- `src/server/services/generation-batch-service.ts`
- `app/api/generation-batches/route.ts`
- `app/api/generation-batches/[batchNo]/route.ts`
- `app/api/generation-batches/[batchNo]/retry-failed/route.ts`
- `app/api/generation-batches/[batchNo]/selected-variants/route.ts`

具体做法：

1. 把 `serializeBatch()` 分成 user/admin 两个入口。
2. 用户入口不接收 `includeAttempts`。
3. 用户 batch item 不调用 `serializeGenerationRecord()`。
4. 用户 topicGroups 内的 items 也使用用户 item serializer。

验收：

- 批量创建响应没有内部 id。
- 批量详情响应没有 attempts。
- 批量重试和选择接口响应没有 attempts。
- 批量页面仍能：
  - 显示进度
  - 显示候选图
  - 选择候选图
  - 下载
  - 反馈有误

### Phase 4 - 后台诊断字段降噪

改动文件：

- `src/server/services/generation-service.ts`
- `src/server/services/generation-batch-service.ts`
- `src/server/services/generation-feedback-service.ts`
- `app/api/admin/generations/route.ts`
- `app/api/admin/generation-batches/[batchNo]/route.ts`
- `app/api/admin-superadmin/generation-feedback-cases/[caseNo]/route.ts`

具体做法：

1. 拆分 `sanitizeAttemptSummary()` 和 `sanitizeAttemptDiagnostics()`。
2. 普通 admin 用 summary。
3. superadmin 反馈详情用 summary，保留 promptSnapshot 但不带 endpoint。
4. 如果产品确实需要完整 endpoint，新增 superadmin diagnostics route。

最快安全做法：

- 先从现有 `sanitizeAttempt()` 和 `getGenerateResultSummary()` 中删除 `endpoint`。
- 第二轮再拆 summary/diagnostics。

验收：

- admin 生成列表不返回 endpoint。
- admin 批量详情不返回 endpoint。
- superadmin 反馈详情不返回 endpoint。
- 后台仍能看到失败状态、耗时、模型、上游摘要。

### Phase 5 - 前端类型收敛

改动文件：

- `types/generator.ts`
- `components/workbench.tsx`
- `components/generation/use-batch-generation.ts`
- `components/generation/generation-variant-types.ts`
- `app/dashboard/history/page.tsx`
- 其他使用 generation payload 的页面

具体做法：

1. 新增用户 DTO 类型。
2. 前端请求用户接口时使用用户 DTO。
3. React key 从 `id` 改成稳定公开编号：
   - generation 用 `generationNo`
   - batch 用 `batchNo`
   - export 用 `exportNo`
4. 删除前端对用户 API `id` 的依赖。

验收：

- `npm exec tsc -- --noEmit --pretty false` 通过。
- 工作台单图生成通过。
- 多候选生成通过。
- 批量历史页通过。

### Phase 6 - 加响应契约 guard

新增文件：

- `scripts/check-api-response-contract.mjs`

新增 package script：

```json
{
  "scripts": {
    "check:api-contract": "node scripts/check-api-response-contract.mjs"
  }
}
```

脚本第一版不需要复杂 AST，先做静态扫描即可。

扫描范围：

```js
const publicApiFiles = [
  "app/api/generations/route.ts",
  "app/api/generations/[generationNo]/route.ts",
  "app/api/generations/[generationNo]/quality-feedback/route.ts",
  "app/api/generation-batches/route.ts",
  "app/api/generation-batches/[batchNo]/route.ts",
  "app/api/generation-batches/[batchNo]/retry-failed/route.ts",
  "app/api/generation-batches/[batchNo]/selected-variants/route.ts",
  "app/api/generation-feedback-cases/[caseNo]/contact/route.ts"
]

const publicSerializerFiles = [
  "src/server/services/generation-response-serializers.ts"
]
```

禁止关键词：

```js
const forbidden = [
  "inputPayload",
  "inputPayloadSnapshot",
  "expandResult",
  "expandResultSnapshot",
  "generateResult",
  "generateResultSummary",
  "promptSnapshot",
  "attempts",
  "endpoint",
  "sharedRequestId",
  "upstreamImageIndex",
  "multiImageRequest",
  "fallbackReason"
]
```

注意：

- `requestId` 在 public route 里可能是请求入参 schema，不一定是响应字段，所以第一版可以只禁止 serializer 文件中的 `requestId`。
- `model/upstream` 在 public route 里也可能作为内部 import 或类型出现，第一版重点检查 serializer 返回对象。
- 后续可以升级为 AST 检查 `return ok(...)` 的结构。

验收：

```powershell
npm run check:api-contract
npm exec tsc -- --noEmit --pretty false
```

当前 `npm run lint` 不能作为验收，因为项目脚本引用 `eslint .`，但依赖里没有可执行的 `eslint`。要么补 devDependency，要么先不把 lint 作为此任务阻塞项。

## 9. 推荐实施顺序

最快推进顺序：

1. 修 `quality-feedback` 用户接口。
2. 把已修的 generation detail serializer 移到统一 serializer。
3. 替换 `POST/GET /api/generations`。
4. 替换用户 batch serializer。
5. 删除 admin attempts 里的 endpoint。
6. 加 guard 脚本。
7. 再做前端类型彻底收敛和删除用户响应 id。

为什么这样排：

- `quality-feedback` 当前用户接口仍可能把 prompt 和 generateResultSummary 返回，风险最高。
- generation detail 已经修过，迁移到统一 serializer 成本最低。
- `/api/generations` 是工作台主路径，应该在 detail 稳定后改。
- batch 面广，放在 generation serializer 稳定后改，减少重复。
- admin 降噪不影响用户侧安全边界，但应尽快移除 endpoint。
- guard 最好在主要改动后加，避免马上写一堆例外。

## 10. 每一步的回归验证

### 10.1 类型检查

```powershell
npm exec tsc -- --noEmit --pretty false
```

### 10.2 diff 检查

```powershell
git diff --check
```

### 10.3 用户详情接口响应检查

浏览器或带登录 cookie 的请求：

```text
GET http://localhost:3000/api/generations/GENxxxx
```

确认响应里没有：

- `inputPayload`
- `expandResult`
- `generateResult`
- `attempts`
- `endpoint`
- `requestId`
- `model`
- `upstream`

### 10.4 用户反馈接口响应检查

```text
POST http://localhost:3000/api/generations/GENxxxx/quality-feedback
```

确认响应里没有：

- `event.promptSnapshot`
- `event.generateResultSummary`
- `event.model`
- `event.upstream`
- `event.requestId`
- `attempts`
- `endpoint`

确认补生成仍会进入 `processing`，并最终成功或失败。

### 10.5 单图生成主流程

验证：

1. 输入主题。
2. 创建生成任务。
3. 前端进入 drawing。
4. 轮询详情接口。
5. 成功后图片显示。
6. 下载文件名正常。
7. 图片有误反馈按钮正常。

### 10.6 多候选生成主流程

验证：

1. variantCount 选择 2 或 4。
2. 创建任务。
3. 候选缩略图逐步更新。
4. 可以切换候选。
5. 当前候选下载正常。
6. 失败候选显示公开错误。

### 10.7 批量生成主流程

验证：

1. 创建批量任务。
2. 进入批量进度。
3. 批量详情轮询。
4. 候选选择。
5. 重试失败项。
6. 导出。

### 10.8 后台生成列表

验证：

1. admin 生成列表能加载。
2. 仍显示 provider/upstream/model 摘要，如果保留。
3. attempts 里没有 endpoint。
4. 错误摘要可读但不暴露堆栈和网关 URL。

### 10.9 superadmin 反馈详情

验证：

1. superadmin 反馈列表能加载。
2. 反馈详情能看到用于质检的 promptSnapshot。
3. generateResultSummary 不含 endpoint。
4. 普通用户接口完全看不到这些字段。

## 11. 可能影响前端的点

### 11.1 移除 `id`

风险：

- 某些 React key 或比较逻辑可能用 `id`。

已知位置需要检查：

- `components/workbench.tsx`
- `components/generation/use-batch-generation.ts`
- `components/generation/batch-result-panel.tsx`
- `app/dashboard/history/page.tsx`

处理：

- generation item key 改为 `generationNo`。
- batch key 改为 `batchNo`。
- export key 改为 `exportNo`。

### 11.2 移除 `billingMode`

风险：

- 用户侧可能用它区分普通生成和免费补生成。

处理：

- 如果 UI 只是提示补生成次数，用 `regenerationIndex` 即可。
- 如果确实需要展示是否免费补生成，新增公开语义字段：

```ts
generationType: "normal" | "quality_compensation"
```

不要直接暴露内部 `billingMode`。

### 11.3 移除 `qualityStatus`

风险：

- 反馈后原图按钮状态依赖 `qualityStatus`。

处理：

- 如果前端需要，保留 `qualityStatus`，因为这是用户可见业务状态。
- 但不要返回 `feedbackCaseId`。

### 11.4 移除 `createdAt/updatedAt`

风险：

- 历史页排序和展示时间需要。

处理：

- 列表接口保留。
- 详情轮询接口可以不保留。
- 如果前端类型统一困难，可以先保留时间字段，后续再按接口拆类型。

## 12. 最终 API 合同示例

### 12.1 创建单图

```json
{
  "success": true,
  "generation": {
    "generationNo": "GEN202604271307405503",
    "title": "private conversation in theatre",
    "topic": "private conversation in theatre",
    "style": "scene",
    "provider": "gemini",
    "imageUrl": null,
    "cost": 8,
    "status": "processing",
    "errorMessage": null,
    "variantGroupNo": "VGR202604271307408451",
    "variantIndex": 1,
    "variantCount": 1,
    "watermarkEnabled": true,
    "downloadFileName": "xxx.png"
  },
  "generations": [
    {
      "generationNo": "GEN202604271307405503",
      "title": "private conversation in theatre",
      "topic": "private conversation in theatre",
      "style": "scene",
      "provider": "gemini",
      "imageUrl": null,
      "cost": 8,
      "status": "processing",
      "errorMessage": null,
      "variantGroupNo": "VGR202604271307408451",
      "variantIndex": 1,
      "variantCount": 1,
      "watermarkEnabled": true,
      "downloadFileName": "xxx.png"
    }
  ]
}
```

### 12.2 查询生成详情

```json
{
  "success": true,
  "generation": {
    "generationNo": "GEN202604271307405503",
    "title": "private conversation in theatre",
    "topic": "private conversation in theatre",
    "style": "scene",
    "provider": "gemini",
    "imageUrl": "https://file.yboshi.com/uploads/generated/2026/04/GEN202604271307405503.png",
    "cost": 8,
    "status": "success",
    "errorMessage": null,
    "variantGroupNo": "VGR202604271307408451",
    "variantIndex": 1,
    "variantCount": 1,
    "regenerationIndex": 0,
    "watermarkEnabled": true,
    "downloadFileName": "xxx.png"
  }
}
```

### 12.3 提交图片有误

```json
{
  "success": true,
  "case": {
    "caseNo": "GFC202604271400001234",
    "status": "open",
    "problemType": "label_error",
    "autoRegenerationAttemptCount": 1,
    "maxAutoRegenerations": 5,
    "refundedCredits": 8,
    "lastReportedAt": "2026-04-27 14:00:00"
  },
  "nextAction": "regenerating",
  "generation": {
    "generationNo": "GEN202604271400009999",
    "title": "private conversation in theatre",
    "topic": "private conversation in theatre",
    "style": "scene",
    "provider": "gemini",
    "imageUrl": null,
    "cost": 0,
    "status": "processing",
    "errorMessage": null,
    "regenerationIndex": 1,
    "watermarkEnabled": true,
    "downloadFileName": "xxx.png"
  },
  "didRefund": true
}
```

### 12.4 用户批量详情

```json
{
  "success": true,
  "batch": {
    "batchNo": "BATCH202604271400001234",
    "title": "批量生成 10 个主题",
    "style": "scene",
    "provider": "gemini",
    "watermarkEnabled": true,
    "status": "processing",
    "topicCount": 10,
    "variantCount": 2,
    "totalVariantCount": 20,
    "availableTopicCount": 3,
    "unavailableTopicCount": 0,
    "selectedImageCount": 3,
    "totalCount": 20,
    "queuedCount": 10,
    "processingCount": 7,
    "successCount": 3,
    "failedCount": 0,
    "totalCostCredits": 160,
    "refundedCredits": 0,
    "createdAt": "2026-04-27 14:00:00",
    "updatedAt": "2026-04-27 14:05:00",
    "items": [
      {
        "generationNo": "GEN202604271400001111",
        "batchIndex": 1,
        "variantGroupNo": "VGR202604271400001111",
        "variantIndex": 1,
        "variantCount": 2,
        "title": "topic 1",
        "topic": "topic 1",
        "style": "scene",
        "provider": "gemini",
        "imageUrl": "https://...",
        "cost": 8,
        "status": "success",
        "errorMessage": null,
        "watermarkEnabled": true,
        "qualityStatus": "normal",
        "downloadFileName": "topic-1.png"
      }
    ]
  }
}
```

## 13. 禁止的响应示例

用户接口中不要再出现：

```json
{
  "generateResult": {
    "model": "gpt-image-2",
    "prompt": "FINAL CANVAS REQUIREMENT...",
    "attempts": [
      {
        "endpoint": "https://flxapi.cc/v1/images/generations",
        "requestId": "789c07c1-a665-4989-989d-a28c40288ccf"
      }
    ]
  }
}
```

也不要把它包装到 `event` 或 `summary` 里返回：

```json
{
  "event": {
    "promptSnapshot": "FINAL CANVAS REQUIREMENT...",
    "generateResultSummary": {
      "model": "gpt-image-2",
      "upstream": "openai_1024",
      "requestId": "789c07c1-a665-4989-989d-a28c40288ccf",
      "attempts": [
        {
          "endpoint": "https://1024token.one/v1/images/generations"
        }
      ]
    }
  }
}
```

## 14. 代码审查清单

每次改用户 API 时检查：

- [ ] route 是否直接返回 service 内部对象。
- [ ] route 是否直接 spread 数据库 row。
- [ ] route 是否使用 `serializeGenerationRecord()`。
- [ ] route 是否返回 `inputPayload`。
- [ ] route 是否返回 `expandResult`。
- [ ] route 是否返回 `generateResult`。
- [ ] route 是否返回 `generateResultSummary`。
- [ ] route 是否返回 `promptSnapshot`。
- [ ] route 是否返回 `attempts`。
- [ ] route 是否返回 `endpoint`。
- [ ] route 是否返回 `requestId`。
- [ ] route 是否返回 `model`。
- [ ] route 是否返回 `upstream`。
- [ ] 错误信息是否走公开错误清洗。
- [ ] 前端是否只依赖公开编号，不依赖数据库 id。
- [ ] TypeScript 是否通过。
- [ ] 用户主流程是否验证。

## 15. 风险与缓解

### 风险 1：前端依赖 `id`

缓解：

- 先做 TypeScript 检查。
- 搜索 `.id` 使用点。
- 用户 generation 改用 `generationNo`。
- batch 改用 `batchNo`。

### 风险 2：补生成后台处理依赖 generation id

缓解：

- service 返回 `backgroundGenerationId` 给 route 内部使用。
- public result 不包含 id。

### 风险 3：admin 排障能力下降

缓解：

- admin 保留 summary。
- superadmin 后续增加 diagnostics detail。
- 不在普通用户接口提供任何诊断。

### 风险 4：过早移除字段导致历史页异常

缓解：

- 列表 DTO 与详情 DTO 分开。
- 历史页需要的 `createdAt/updatedAt/qualityStatus/downloadFileName` 先保留。
- 详情轮询接口保持最小。

### 风险 5：静态 guard 误报

缓解：

- 第一版只扫描用户 serializer 文件。
- route 里 `requestId` 作为入参可以允许。
- 后续再升级 AST。

## 16. 推荐提交拆分

### Commit 1

目的：

- 收口 quality-feedback 用户响应。

文件：

- `app/api/generations/[generationNo]/quality-feedback/route.ts`
- `src/server/services/generation-feedback-service.ts`

验证：

- TypeScript
- 手动提交反馈
- 确认补生成启动

### Commit 2

目的：

- 建立用户 generation serializer。

文件：

- `src/server/services/generation-response-serializers.ts`
- `src/server/services/generation-service.ts`
- `app/api/generations/route.ts`
- `app/api/generations/[generationNo]/route.ts`
- `types/generator.ts`

验证：

- 单图生成
- 多候选生成
- 历史列表

### Commit 3

目的：

- 收口用户 batch 响应。

文件：

- `src/server/services/generation-batch-service.ts`
- `app/api/generation-batches/*.ts`
- `types/generator.ts`
- 批量前端类型文件

验证：

- 批量创建
- 批量详情
- 候选选择
- 重试
- 导出

### Commit 4

目的：

- 后台诊断字段降噪。

文件：

- `src/server/services/generation-service.ts`
- `src/server/services/generation-batch-service.ts`
- `src/server/services/generation-feedback-service.ts`
- admin route 和 superadmin route 相关文件

验证：

- admin 生成列表
- admin batch detail
- superadmin feedback detail
- 确认 endpoint 不返回

### Commit 5

目的：

- 增加响应契约 guard。

文件：

- `scripts/check-api-response-contract.mjs`
- `package.json`

验证：

- `npm run check:api-contract`
- `npm exec tsc -- --noEmit --pretty false`

## 17. 完成定义

本轮治理完成的标准：

- 用户接口没有 `inputPayload/expandResult/generateResult`。
- 用户接口没有 `promptSnapshot/generateResultSummary`。
- 用户接口没有 `attempts/endpoint/requestId/model/upstream`。
- 用户接口不返回数据库内部 id。
- admin 列表接口不返回 endpoint。
- superadmin 常规反馈详情不返回 endpoint。
- 所有用户 API 都使用白名单 serializer。
- TypeScript 通过。
- API contract guard 通过。
- 单图、多候选、批量、反馈、下载、历史页主流程通过。

## 18. 后续增强

后续可以继续做：

1. OpenAPI 或 JSON Schema 响应契约。
2. Playwright 登录态接口回归。
3. superadmin diagnostics 审计日志。
4. API response snapshot 测试。
5. 错误信息统一清洗层。
6. 移除前端所有数据库 id 依赖。
7. 对所有 `app/api` 做统一敏感字段扫描，不只生成相关接口。

