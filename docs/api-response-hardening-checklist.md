# API 用户响应收口与内部诊断字段隔离 Checklist

本 checklist 基于 `docs/api-response-hardening-plan.md` 拆解，目标是指导代码推进和代码层面验收。

范围说明：

- 只覆盖代码改造项和响应契约验收项。
- 不写最终运行测试流程。
- 不要求在 checklist 中验证真实登录态、真实生成、真实反馈、真实批量导出。
- 每一项完成时，应以代码 diff、类型约束、响应 DTO 结构和敏感字段扫描作为主要依据。

## 0. 工作区准备

- [x] 确认当前工作区已有改动，不回滚非本任务文件。
- [x] 阅读 `docs/api-response-hardening-plan.md`。
- [x] 确认本轮只处理 API 响应收口、DTO、serializer、响应契约 guard。
- [x] 不改生成模型调用逻辑。
- [x] 不改计费逻辑。
- [x] 不改钱包流水逻辑。
- [x] 不改数据库 schema，除非后续明确需要。
- [x] 不引入新依赖。

## 1. 全局响应边界

### 1.1 用户侧接口禁止字段

用户侧 API 响应中不得出现以下字段：

- [x] `id`
- [x] `userId`
- [x] `batchId`
- [x] `sourceGenerationId`
- [x] `rootGenerationId`
- [x] `feedbackCaseId`
- [x] `inputPayload`
- [x] `inputPayloadSnapshot`
- [x] `expandResult`
- [x] `expandResultSnapshot`
- [x] `generateResult`
- [x] `generateResultSummary`
- [x] `prompt`
- [x] `promptSnapshot`
- [x] `attempts`
- [x] `endpoint`
- [x] `requestId`
- [x] `sharedRequestId`
- [x] `model`
- [x] `upstream`
- [x] `timings`
- [x] `upstreamImageIndex`
- [x] `multiImageRequest`
- [x] `fallbackUsed`
- [x] `fallbackReason`

### 1.2 用户侧接口允许字段

用户侧 generation payload 可包含：

- [x] `generationNo`
- [x] `title`
- [x] `topic`
- [x] `style`
- [x] `provider`
- [x] `imageUrl`
- [x] `cost`
- [x] `status`
- [x] `errorMessage`
- [x] `variantGroupNo`
- [x] `variantIndex`
- [x] `variantCount`
- [x] `batchIndex`
- [x] `qualityStatus`
- [x] `regenerationIndex`
- [x] `watermarkEnabled`
- [x] `downloadFileName`
- [x] `createdAt`，仅列表或历史需要时保留
- [x] `updatedAt`，仅列表或历史需要时保留

用户侧 batch payload 可包含：

- [x] `batchNo`
- [x] `title`
- [x] `style`
- [x] `provider`
- [x] `watermarkEnabled`
- [x] `status`
- [x] `topicCount`
- [x] `variantCount`
- [x] `totalVariantCount`
- [x] `availableTopicCount`
- [x] `unavailableTopicCount`
- [x] `selectedImageCount`
- [x] `totalCount`
- [x] `queuedCount`
- [x] `processingCount`
- [x] `successCount`
- [x] `failedCount`
- [x] `totalCostCredits`
- [x] `refundedCredits`
- [x] `createdAt`
- [x] `updatedAt`
- [x] `startedAt`
- [x] `completedAt`
- [x] `latestExport`
- [x] `items`
- [x] `topicGroups`

### 1.3 后台接口边界

普通 admin 接口：

- [x] 可以返回 `model` 摘要。
- [x] 可以返回 `upstream` 摘要。
- [x] 可以返回 `attempts[].ok`。
- [x] 可以返回 `attempts[].status`。
- [x] 可以返回 `attempts[].durationMs`。
- [x] 可以返回已截断的 `attempts[].error`。
- [x] 可以返回 `attempts[].requestedCount`。
- [x] 可以返回 `attempts[].returnedCount`。
- [x] 默认不得返回 `attempts[].endpoint`。
- [x] 默认不得返回 `attempts[].requestId`。
- [x] 默认不得返回完整 `prompt`。
- [x] 默认不得返回完整 `generateResult`。

superadmin 常规接口：

- [x] 可以保留质检必要的 `promptSnapshot`。
- [x] 可以保留清洗后的 `generateResultSummary`。
- [x] 常规响应默认不得返回 `endpoint`。
- [x] 如需完整 endpoint，必须放入单独 diagnostics 接口。

## 2. 新增或调整类型

文件建议：

- `types/generator.ts`

### 2.1 新增用户 generation 类型

- [x] 新增 `UserGenerationPayload`。
- [x] `UserGenerationPayload` 使用 `generationNo` 作为公开主标识。
- [x] `UserGenerationPayload` 包含 `title`。
- [x] `UserGenerationPayload` 保留 `topic` 用于兼容现有前端。
- [x] `UserGenerationPayload` 不包含数据库 `id`。
- [x] `UserGenerationPayload` 不包含任何 lineage id。
- [x] `UserGenerationPayload` 不包含任何诊断字段。

建议字段：

- [x] `generationNo: string`
- [x] `title: string`
- [x] `topic: string`
- [x] `style: CardStyle | string`
- [x] `provider?: StoredImageProvider | string | null`
- [x] `imageUrl: string | null`
- [x] `cost: number`
- [x] `status: GenerationStatus | string`
- [x] `errorMessage?: string | null`
- [x] `variantGroupNo?: string | null`
- [x] `variantIndex?: number | null`
- [x] `variantCount?: number | null`
- [x] `batchIndex?: number | null`
- [x] `qualityStatus?: GenerationQualityStatus | string`
- [x] `regenerationIndex?: number`
- [x] `watermarkEnabled: boolean`
- [x] `downloadFileName?: string | null`
- [x] `createdAt?: string`
- [x] `updatedAt?: string`

### 2.2 新增用户 batch 类型

- [x] 新增 `UserGenerationBatchPayload`。
- [x] 新增 `UserGenerationBatchTopicGroupPayload`。
- [x] 新增 `UserGenerationBatchExportPayload`，或复用已安全的导出类型。
- [x] batch 类型使用 `batchNo` 作为公开主标识。
- [x] batch item 使用 `UserGenerationPayload`。
- [x] batch 类型不包含数据库 `id`，如短期保留需加 deprecated 注释。
- [x] batch item 不包含数据库 `id`。
- [x] batch item 不包含 `attempts`。
- [x] batch item 不包含 `model/upstream/endpoint/requestId`。

### 2.3 新增反馈响应类型

- [x] 新增 `UserGenerationFeedbackCasePayload`。
- [x] 新增 `UserGenerationQualityFeedbackResponse`。
- [x] 用户反馈响应不包含完整 `event`。
- [x] 用户反馈响应不包含 `promptSnapshot`。
- [x] 用户反馈响应不包含 `generateResultSummary`。
- [x] 用户反馈响应不包含 `model/upstream/requestId/endpoint`。

建议响应字段：

- [x] `case`
- [x] `nextAction`
- [x] `generation`
- [x] `didRefund`

### 2.4 新增后台诊断摘要类型

- [x] 新增 `AdminGenerationAttemptSummary`。
- [x] `AdminGenerationAttemptSummary` 不包含 `endpoint`。
- [x] `AdminGenerationAttemptSummary` 不包含 `requestId`。
- [x] 如确实需要完整诊断，新增 `SuperadminGenerationAttemptDiagnostics`。
- [x] 完整诊断类型不得被用户 route 引用。

## 3. 新增统一 serializer

推荐新增文件：

- `src/server/services/generation-response-serializers.ts`

也可第一阶段暂放在现有 service，完成后再拆文件。

### 3.1 用户 generation serializer

- [x] 新增 `serializeUserGeneration(record)`。
- [x] 新增 `serializeUserGenerationDetail(record)`。
- [x] 新增 `serializeUserGenerationListItem(record)`，如列表字段与详情字段不同。
- [x] 所有函数都使用白名单返回对象。
- [x] 不使用 `{ ...record }`。
- [x] 不使用 `{ ...serializeGenerationRecord(record) }` 后再删字段。
- [x] 错误信息走 `sanitizePublicGenerationErrorMessage()`。
- [x] `title` 来源为 `record.topic`。
- [x] `topic` 暂保留为 `record.topic`。
- [x] `watermarkEnabled` 强制转 boolean。

### 3.2 用户 batch serializer

- [x] 新增 `serializeUserGenerationBatch(batch, items, latestExport)`。
- [x] 新增 `serializeUserBatchItem(item)`。
- [x] 新增 `serializeUserBatchTopicGroup(group)` 或在现有 topicGroups 构建时使用安全 item。
- [x] 用户 batch serializer 不接收 `includeAttempts`。
- [x] 用户 batch serializer 不调用 `getSanitizedGenerationResultSummary()`。
- [x] 用户 batch item 不调用 `serializeGenerationRecord()`。

### 3.3 用户反馈 serializer

- [x] 新增 `serializeUserFeedbackCase(caseRow)`。
- [x] 新增 `serializeUserQualityFeedbackResult(input)`。
- [x] 用户 feedback result 不返回完整 `event`。
- [x] 如必须返回 event，只返回 `eventNo/eventType/createdAt`。
- [x] 用户 feedback result 的 `generation` 使用用户 generation serializer。

### 3.4 admin 诊断 serializer

- [x] 新增 `sanitizeAttemptSummary(value)`。
- [x] 新增 `sanitizeAttemptDiagnostics(value)`，仅 superadmin diagnostics 使用。
- [x] 普通 admin 使用 `sanitizeAttemptSummary()`。
- [x] `sanitizeAttemptSummary()` 删除 `endpoint`。
- [x] `sanitizeAttemptSummary()` 删除 `requestId`。
- [x] `sanitizeAttemptSummary()` 截断 `error`。
- [x] `sanitizeAttemptSummary()` 保留 `requestedCount/returnedCount`。

## 4. 单图生成接口改造

### 4.1 `GET /api/generations/[generationNo]`

文件：

- `app/api/generations/[generationNo]/route.ts`

代码项：

- [x] 删除 route 内临时 `serializeGenerationDetail()`，改用统一 serializer。
- [x] route 只返回 `{ generation: serializeUserGenerationDetail(record) }`。
- [x] 不导入 `sanitizeGenerationDetailPayload()`。
- [x] 不返回 `record.inputPayload`。
- [x] 不返回 `record.expandResult`。
- [x] 不返回 `record.generateResult`。
- [x] 不返回 `serializeGenerationRecord(record)` 的完整结果。

验收项：

- [x] 响应对象中存在 `generation.generationNo`。
- [x] 响应对象中存在 `generation.title`。
- [x] 响应对象中存在 `generation.imageUrl`。
- [x] 响应对象中存在 `generation.status`。
- [x] 响应对象中不存在 `generation.id`。
- [x] 响应对象中不存在 `generation.inputPayload`。
- [x] 响应对象中不存在 `generation.expandResult`。
- [x] 响应对象中不存在 `generation.generateResult`。
- [x] 响应对象中不存在 `generation.model`。
- [x] 响应对象中不存在 `generation.upstream`。
- [x] 响应对象中不存在 `generation.attempts`。
- [x] 响应对象中不存在 `generation.endpoint`。
- [x] 响应对象中不存在 `generation.requestId`。

### 4.2 `POST /api/generations`

文件：

- `app/api/generations/route.ts`

代码项：

- [x] 替换单图创建路径的 `serializeGenerationRecord(record)`。
- [x] 替换多候选创建路径的 `records.map(serializeGenerationRecord)`。
- [x] `generation` 使用 `serializeUserGeneration(record)`。
- [x] `generations` 使用 `records.map(serializeUserGeneration)`。
- [x] 保留 `variantGroupNo/variantIndex/variantCount`。
- [x] 保留 `watermarkEnabled/downloadFileName`。
- [x] 不返回数据库 `id`。
- [x] 不返回数据库 lineage id。

验收项：

- [x] 创建响应中 `generation.generationNo` 存在。
- [x] 创建响应中 `generation.title` 存在。
- [x] 创建响应中 `generations[].generationNo` 存在。
- [x] 创建响应中 `generations[].variantIndex` 存在。
- [x] 创建响应中不存在 `generation.id`。
- [x] 创建响应中不存在 `generation.batchId`。
- [x] 创建响应中不存在 `generation.sourceGenerationId`。
- [x] 创建响应中不存在 `generation.rootGenerationId`。
- [x] 创建响应中不存在 `generation.feedbackCaseId`。
- [x] 创建响应中不存在 `generation.generateResult`。
- [x] 创建响应中不存在 `generation.inputPayload`。
- [x] 创建响应中不存在 `generation.attempts`。

### 4.3 `GET /api/generations`

文件：

- `app/api/generations/route.ts`

代码项：

- [x] `generations` 改用 `serializeUserGenerationListItem()`。
- [x] `generationGroups` 确认内部 items 使用用户安全 item。
- [x] 如 `generationGroups` 当前由 service 返回，改 service 里的 group serializer。
- [x] 历史列表保留必要 `createdAt/updatedAt`。
- [x] 历史列表保留必要 `qualityStatus`。
- [x] 历史列表不返回内部 id。
- [x] 历史列表不返回诊断字段。

验收项：

- [x] `generations[].generationNo` 存在。
- [x] `generations[].title` 存在。
- [x] `generations[].createdAt` 如历史页需要则存在。
- [x] `generations[].downloadFileName` 如下载需要则存在。
- [x] `generations[].id` 不存在。
- [x] `generations[].generateResult` 不存在。
- [x] `generations[].inputPayload` 不存在。
- [x] `generations[].attempts` 不存在。
- [x] `generationGroups[].items[].attempts` 不存在。
- [x] `generationGroups[].items[].endpoint` 不存在。

## 5. 质量反馈接口改造

### 5.1 `POST /api/generations/[generationNo]/quality-feedback`

文件：

- `app/api/generations/[generationNo]/quality-feedback/route.ts`
- `src/server/services/generation-feedback-service.ts`

代码项：

- [x] `submitGenerationQualityFeedback()` 不再直接返回包含内部 event 的对象给 route。
- [x] service 返回 `{ publicResult, backgroundGenerationId }`。
- [x] `backgroundGenerationId` 只在 route 内用于 `processGeneration()`。
- [x] `publicResult` 不包含数据库 id。
- [x] `publicResult` 不包含完整 event。
- [x] `publicResult.case` 使用 `serializeUserFeedbackCase()`。
- [x] `publicResult.generation` 使用用户 generation serializer。
- [x] route 改为 `return ok(publicResult)`。
- [x] route 中后台任务启动不依赖公开响应里的 `generation.id`。

验收项：

- [x] 响应中存在 `case.caseNo`。
- [x] 响应中存在 `nextAction`。
- [x] 响应中存在 `didRefund`。
- [x] 如果创建补生成，响应中存在 `generation.generationNo`。
- [x] 如果创建补生成，响应中存在 `generation.regenerationIndex`。
- [x] 响应中不存在 `event.promptSnapshot`。
- [x] 响应中不存在 `event.generateResultSummary`。
- [x] 响应中不存在 `event.model`。
- [x] 响应中不存在 `event.upstream`。
- [x] 响应中不存在 `event.requestId`。
- [x] 响应中不存在 `attempts`。
- [x] 响应中不存在 `endpoint`。
- [x] 响应中不存在 `generateResultSummary`。
- [x] 响应中不存在 `promptSnapshot`。

### 5.2 `POST /api/generation-feedback-cases/[caseNo]/contact`

文件：

- `app/api/generation-feedback-cases/[caseNo]/contact/route.ts`
- `src/server/services/generation-feedback-service.ts`

代码项：

- [x] `submitGenerationFeedbackContact()` 返回用户 case DTO。
- [x] 不直接返回内部 feedback case row。
- [x] 不返回 `rootGenerationId`。
- [x] 不返回 `latestGenerationId`。
- [x] 不返回 `userId`。
- [x] 不返回内部事件快照。

验收项：

- [x] 响应中存在 `case.caseNo`。
- [x] 响应中存在 `case.status`。
- [x] 响应中不存在 `case.id`。
- [x] 响应中不存在 `case.userId`。
- [x] 响应中不存在 `case.rootGenerationId`。
- [x] 响应中不存在 `case.latestGenerationId`。
- [x] 响应中不存在 `promptSnapshot`。
- [x] 响应中不存在 `generateResultSummary`。

## 6. 批量生成接口改造

### 6.1 `POST /api/generation-batches`

文件：

- `app/api/generation-batches/route.ts`
- `src/server/services/generation-batch-service.ts`

代码项：

- [x] `createGenerationBatch()` 返回用户 batch DTO。
- [x] `serializeBatch()` 拆分为 user/admin 入口，或新增 `serializeUserBatch()`。
- [x] 用户 batch items 不使用 `serializeGenerationRecord()`。
- [x] 用户 batch items 不包含 `attempts`。
- [x] 用户 batch items 不包含数据库 id。
- [x] 用户 batch topicGroups 不包含内部 id。
- [x] 用户 batch latestExport 使用用户 export DTO。

验收项：

- [x] 响应中存在 `batch.batchNo`。
- [x] 响应中存在 `batch.title`。
- [x] 响应中存在 `batch.items[]`。
- [x] `batch.items[].generationNo` 存在。
- [x] `batch.items[].batchIndex` 存在。
- [x] `batch.items[].variantIndex` 存在。
- [x] `batch.id` 不存在，或短期保留时有明确 deprecated 注释和迁移计划。
- [x] `batch.items[].id` 不存在。
- [x] `batch.items[].batchId` 不存在。
- [x] `batch.items[].sourceGenerationId` 不存在。
- [x] `batch.items[].rootGenerationId` 不存在。
- [x] `batch.items[].feedbackCaseId` 不存在。
- [x] `batch.items[].attempts` 不存在。
- [x] `batch.items[].endpoint` 不存在。
- [x] `batch.items[].model` 不存在。
- [x] `batch.items[].upstream` 不存在。

### 6.2 `GET /api/generation-batches/[batchNo]`

文件：

- `app/api/generation-batches/[batchNo]/route.ts`
- `src/server/services/generation-batch-service.ts`

代码项：

- [x] `getGenerationBatchByNo()` 改名或包装为 `getUserGenerationBatchByNo()`。
- [x] 用户 route 只调用用户 batch service。
- [x] 用户 batch service 不支持 `includeAttempts`。
- [x] 用户 route 不返回 admin batch DTO。

验收项：

- [x] 响应中存在 `batch.batchNo`。
- [x] 响应中存在 `batch.status`。
- [x] 响应中存在 `batch.items[].generationNo`。
- [x] 响应中不存在 `batch.items[].attempts`。
- [x] 响应中不存在 `batch.items[].endpoint`。
- [x] 响应中不存在 `batch.items[].requestId`。
- [x] 响应中不存在 `batch.items[].generateResult`。
- [x] 响应中不存在 `batch.items[].inputPayload`。

### 6.3 `POST /api/generation-batches/[batchNo]/retry-failed`

文件：

- `app/api/generation-batches/[batchNo]/retry-failed/route.ts`

代码项：

- [x] 返回的 `batch` 使用用户 batch DTO。
- [x] 不返回 admin batch DTO。
- [x] 不返回 attempts。

验收项：

- [x] 响应中存在 `batch.batchNo`。
- [x] 响应中存在 `batch.items[].generationNo`。
- [x] 响应中不存在 `batch.items[].attempts`。
- [x] 响应中不存在 `batch.items[].endpoint`。

### 6.4 `PATCH /api/generation-batches/[batchNo]/selected-variants`

文件：

- `app/api/generation-batches/[batchNo]/selected-variants/route.ts`

代码项：

- [x] 返回的 `batch` 使用用户 batch DTO。
- [x] 不返回 admin batch DTO。
- [x] 不返回 attempts。

验收项：

- [x] 响应中存在 `batch.batchNo`。
- [x] 响应中存在 `batch.topicGroups`。
- [x] 响应中不存在 `batch.items[].attempts`。
- [x] 响应中不存在 `batch.items[].endpoint`。

### 6.5 批量导出接口

文件：

- `app/api/generation-batches/[batchNo]/exports/route.ts`
- `app/api/generation-batches/[batchNo]/exports/[exportNo]/route.ts`
- `src/server/services/generation-batch-export-service.ts`

代码项：

- [x] 确认 export DTO 使用 `exportNo` 作为公开主标识。
- [x] export DTO 不返回数据库 id，或短期保留时标记 deprecated。
- [x] export DTO 不返回本地绝对路径。
- [x] export DTO 不返回对象存储内部 key，除非它就是公开访问 URL。
- [x] export DTO 错误信息已清洗。

验收项：

- [x] 响应中存在 `export.exportNo`。
- [x] 响应中存在 `export.status`。
- [x] 响应中存在 `export.fileUrl`。
- [x] 响应中不存在 `export.localPath`。
- [x] 响应中不存在 `export.storageKey`，除非明确为公开下载字段。
- [x] 响应中不存在未清洗错误堆栈。

## 7. 后台接口降噪

### 7.1 `GET /api/admin/generations`

文件：

- `app/api/admin/generations/route.ts`
- `src/server/services/generation-service.ts`

代码项：

- [x] `sanitizeAttempt()` 拆分为 summary 和 diagnostics。
- [x] admin generation list 使用 summary。
- [x] admin generation list 不返回 `attempts[].endpoint`。
- [x] admin generation list 不返回 `attempts[].requestId`。
- [x] admin generation list 不返回完整 `generateResult`。
- [x] admin generation list 不返回完整 `prompt`。
- [x] 错误字段截断。

验收项：

- [x] `generations[].attempts[].ok` 可存在。
- [x] `generations[].attempts[].status` 可存在。
- [x] `generations[].attempts[].durationMs` 可存在。
- [x] `generations[].attempts[].error` 可存在且已截断。
- [x] `generations[].attempts[].endpoint` 不存在。
- [x] `generations[].attempts[].requestId` 不存在。
- [x] `generations[].generateResult` 不存在。

### 7.2 `GET /api/admin/generation-batches/[batchNo]`

文件：

- `app/api/admin/generation-batches/[batchNo]/route.ts`
- `src/server/services/generation-batch-service.ts`

代码项：

- [x] admin batch detail 如保留 attempts，只使用 summary attempts。
- [x] `includeAttempts: true` 不应带出 endpoint。
- [x] `includeAttempts: true` 不应带出 requestId。
- [x] admin batch detail 不返回完整 `generateResult`。

验收项：

- [x] `batch.items[].attempts[].ok` 可存在。
- [x] `batch.items[].attempts[].status` 可存在。
- [x] `batch.items[].attempts[].endpoint` 不存在。
- [x] `batch.items[].attempts[].requestId` 不存在。
- [x] `batch.items[].generateResult` 不存在。

### 7.3 superadmin 反馈详情

文件：

- `app/api/admin-superadmin/generation-feedback-cases/[caseNo]/route.ts`
- `src/server/services/generation-feedback-service.ts`

代码项：

- [x] superadmin 常规反馈详情可保留 `promptSnapshot`。
- [x] superadmin 常规反馈详情可保留清洗后的 `generateResultSummary`。
- [x] `generateResultSummary.attempts[].endpoint` 默认不返回。
- [x] `generateResultSummary.attempts[].requestId` 如非必须默认不返回。
- [x] 如业务坚持保留 requestId，应只在 superadmin 详情，不在用户接口。
- [x] endpoint 如需保留，必须另建 diagnostics 接口。

验收项：

- [x] superadmin detail 中 `events[].promptSnapshot` 可存在。
- [x] superadmin detail 中 `events[].generateResultSummary` 可存在。
- [x] superadmin detail 中 `events[].generateResultSummary.attempts[].endpoint` 不存在。
- [x] 用户 feedback 响应中完全没有 `promptSnapshot`。
- [x] 用户 feedback 响应中完全没有 `generateResultSummary`。

## 8. 前端依赖收敛

### 8.1 generation item key

文件重点：

- `components/workbench.tsx`
- `components/generation/generation-variant-types.ts`
- `components/generation/use-batch-generation.ts`
- `components/generation/batch-result-panel.tsx`
- `app/dashboard/history/page.tsx`

代码项：

- [x] 查找 generation item 的 `.id` 使用点。
- [x] React key 优先使用 `generationNo`。
- [x] 选择逻辑优先使用 `generationNo`。
- [x] 下载逻辑使用 `generationNo`。
- [x] 质量反馈逻辑使用 `generationNo`。
- [x] 删除用户 API 类型里的必填 `id`。
- [x] 如短期保留 `id?: string`，标记为兼容字段并排期删除。

验收项：

- [x] 用户 generation 类型中 `id` 不是必填。
- [x] 新增用户 DTO 中没有 `id`。
- [x] 组件中的生成记录比较不依赖数据库 id。

### 8.2 batch key

代码项：

- [x] 查找 batch 的 `.id` 使用点。
- [x] React key 优先使用 `batchNo`。
- [x] 批量详情请求使用 `batchNo`。
- [x] 批量导出使用 `batchNo/exportNo`。
- [x] 用户 batch DTO 中 `id` 不是必填。
- [x] 长期移除用户 batch 响应中的 `id`。

验收项：

- [x] 用户 batch 类型中公开主标识为 `batchNo`。
- [x] 批量操作参数不依赖数据库 id。

### 8.3 feedback case key

代码项：

- [x] 用户反馈 contact 使用 `caseNo`。
- [x] 用户反馈响应不要求 `case.id`。
- [x] 前端提示状态使用 `caseNo/status/nextAction`。

验收项：

- [x] 用户 feedback case DTO 不含数据库 id。
- [x] 用户 feedback case DTO 不含 generation 数据库 id。

## 9. 响应契约 guard

新增文件：

- `scripts/check-api-response-contract.mjs`

### 9.1 初版扫描范围

- [x] 扫描用户 route 文件。
- [x] 扫描用户 serializer 文件。
- [x] 不扫描 admin route。
- [x] 不扫描 superadmin route。
- [x] 不扫描数据库 schema。
- [x] 不扫描内部 generation service 的存储逻辑。

建议用户 route 列表：

- [x] `app/api/generations/route.ts`
- [x] `app/api/generations/[generationNo]/route.ts`
- [x] `app/api/generations/[generationNo]/quality-feedback/route.ts`
- [x] `app/api/generation-batches/route.ts`
- [x] `app/api/generation-batches/[batchNo]/route.ts`
- [x] `app/api/generation-batches/[batchNo]/retry-failed/route.ts`
- [x] `app/api/generation-batches/[batchNo]/selected-variants/route.ts`
- [x] `app/api/generation-feedback-cases/[caseNo]/contact/route.ts`

### 9.2 初版禁止关键词

- [x] `inputPayload`
- [x] `inputPayloadSnapshot`
- [x] `expandResult`
- [x] `expandResultSnapshot`
- [x] `generateResult`
- [x] `generateResultSummary`
- [x] `promptSnapshot`
- [x] `attempts`
- [x] `endpoint`
- [x] `sharedRequestId`
- [x] `upstreamImageIndex`
- [x] `multiImageRequest`
- [x] `fallbackReason`

### 9.3 需要谨慎处理的关键词

- [x] `requestId` 可作为请求入参出现，初版不要全局禁。
- [x] `model` 可能作为类型或内部变量出现，初版不要全局禁。
- [x] `upstream` 可能作为 admin 类型出现，用户 serializer 中禁止即可。
- [x] `id` 在部分 UI 迁移期间可能短期存在，初版 guard 可先不禁，后续单独收敛。

### 9.4 package script

- [x] 新增 `check:api-contract`。
- [x] script 不引入新依赖。
- [x] script 失败时打印文件名、命中关键词、行号。
- [x] script 文案说明该字段禁止进入用户 API 响应。

验收项：

- [x] 用户 serializer 中出现禁用字段时脚本失败。
- [x] 用户 route 直接返回 `generateResult` 时脚本失败。
- [x] admin route 中出现诊断字段不导致脚本失败。

## 10. 代码层面验收

### 10.1 搜索验收

完成后执行代码搜索，确认结果符合预期：

- [x] 用户 route 中没有 `generateResult` 返回逻辑。
- [x] 用户 route 中没有 `expandResult` 返回逻辑。
- [x] 用户 route 中没有 `inputPayload` 返回逻辑。
- [x] 用户 route 中没有 `getSanitizedGenerationResultSummary()`。
- [x] 用户 route 中没有 `serializeGenerationRecord()`，或仅存在明确已废弃待迁移项。
- [x] 用户 batch serializer 中没有 `includeAttempts`。
- [x] 用户 feedback response 中没有 `serializeFeedbackEvent()`。

建议搜索关键词：

```text
serializeGenerationRecord
serializeFeedbackEvent
getSanitizedGenerationResultSummary
includeAttempts
generateResult
expandResult
inputPayload
promptSnapshot
endpoint
```

### 10.2 类型验收

- [x] 用户 API route 的响应类型引用用户 DTO。
- [x] admin API route 的响应类型引用 admin DTO。
- [x] superadmin diagnostics 类型不被用户 route import。
- [x] `UserGenerationPayload` 不包含禁用字段。
- [x] `UserGenerationBatchPayload` 不包含禁用字段。
- [x] `UserGenerationQualityFeedbackResponse` 不包含禁用字段。

### 10.3 结构验收

- [x] 用户 API 响应由 serializer 统一生成。
- [x] route 层不手写大型响应对象。
- [x] route 层不 spread service 返回对象。
- [x] route 层不 spread database row。
- [x] service 内部对象和 public result 分离。
- [x] 需要后台继续处理的内部 id 不进入 public result。

### 10.4 错误信息验收

- [x] 生成失败错误使用公开错误清洗函数。
- [x] attempts error 如用于 admin，必须截断。
- [x] 用户响应不包含上游原始错误堆栈。
- [x] 用户响应不包含网关 HTML 错误体。
- [x] 用户响应不包含内部 endpoint。

## 11. 每个阶段完成标准

### Phase 1 完成标准 - quality-feedback 用户接口

- [x] `POST /api/generations/[generationNo]/quality-feedback` 不返回 `event`。
- [x] 不返回 `promptSnapshot`。
- [x] 不返回 `generateResultSummary`。
- [x] 不返回 `model/upstream/requestId/endpoint`。
- [x] route 仍可拿到内部 `backgroundGenerationId`。
- [x] public result 和后台处理 id 分离。

### Phase 2 完成标准 - generation 用户接口

- [x] `GET /api/generations/[generationNo]` 使用统一 serializer。
- [x] `POST /api/generations` 使用用户 serializer。
- [x] `GET /api/generations` 使用用户 serializer。
- [x] 用户 generation 响应不含数据库 id。
- [x] 用户 generation 响应不含诊断字段。

### Phase 3 完成标准 - batch 用户接口

- [x] 用户 batch serializer 不调用 admin 诊断 summary。
- [x] 用户 batch item 不含 attempts。
- [x] 用户 batch item 不含 endpoint。
- [x] 批量创建、详情、重试、选择接口统一返回用户 batch DTO。

### Phase 4 完成标准 - 后台降噪

- [x] 普通 admin generation list 不含 endpoint。
- [x] 普通 admin batch detail 不含 endpoint。
- [x] superadmin 常规 feedback detail 不含 endpoint。
- [x] attempts summary 和 diagnostics 分离。

### Phase 5 完成标准 - 前端类型收敛

- [x] 用户 API 类型不要求数据库 id。
- [x] 组件 key 使用公开编号。
- [x] 生成相关操作使用 `generationNo`。
- [x] 批量相关操作使用 `batchNo`。
- [x] 导出相关操作使用 `exportNo`。

### Phase 6 完成标准 - guard

- [x] 新增响应契约 guard 脚本。
- [x] package script 可调用 guard。
- [x] guard 覆盖用户 route 和用户 serializer。
- [x] guard 不误伤 admin route。
- [x] guard 文案能定位文件和行号。

## 12. PR 自查清单

提交前自查：

- [x] 是否新增或修改了用户 DTO。
- [x] 是否新增或修改了用户 serializer。
- [x] 是否移除了用户 route 对内部 serializer 的依赖。
- [x] 是否保留了前端必需字段。
- [x] 是否删除了用户响应中的诊断字段。
- [x] 是否没有引入新依赖。
- [x] 是否没有修改数据库 schema。
- [x] 是否没有改变计费逻辑。
- [x] 是否没有改变模型调用顺序。
- [x] 是否没有回滚他人已有改动。
- [x] 是否更新了相关类型。
- [x] 是否更新了 guard。
- [x] 是否记录了暂时保留字段的迁移计划。

## 13. 后续增强项（本轮已处理）

以下增强项已在本轮继续实现：

- [x] 完全移除用户响应里的 generation `id`。
- [x] 完全移除用户响应里的 batch `id`。
- [x] 将 `topic` 展示字段逐步收敛为 `title`。
- [x] 建 superadmin diagnostics endpoint。
- [x] 给 diagnostics endpoint 加审计日志。
- [x] 将静态 guard 升级为 AST 检查。
- [x] 给所有 `app/api` 做统一敏感字段扫描。
- [x] 修复项目 `npm run lint` 当前缺少 eslint 可执行依赖的问题。
