# 图片质量反馈与免费补生成系统 Checklist

来源方案：`docs/generation-quality-feedback-plan.md`

说明：

- 本 checklist 只覆盖代码实现任务和验收口径。
- 不包含最终测试执行命令或测试报告，因为当前阶段还没有进入实现和联调。
- 每个阶段建议按顺序推进，避免先做 UI 后发现账务或数据结构无法支撑。

实现状态：

- 2026-04-26 已按第一版范围完成代码实现并逐项打勾。
- 2026-04-26 已按独立 Codex 审查意见修复：补生成技术失败后的免费重试、批量补生成不污染原批次、Superadmin 统计去重、问题类型筛选、latestGeneration 指针和 Workbench 轮询类型错误。
- 2026-04-26 已按第二轮独立 Codex 复审继续修复：接口返回 `didRefund`，前端退款提示不再用次数推断；Workbench 补生成技术失败后保留原图质量反馈入口，避免跳到普通付费重试。
- 第一版保留“只记录 pending，不实际发送短信/邮件”的约束。
- 第一版保留“批量 ZIP 不替换为补生成图”的约束，但批量单图已接入 `图片有误` 反馈入口。

## 0. 前置决策确认

### 产品口径

- [x] 确认“图片有误”属于质量补偿，不是普通重新购买。
- [x] 确认原始收费图只退一次 credits。
- [x] 确认补生成图 `costCredits = 0`。
- [x] 确认自动免费补生成最多 5 次。
- [x] 确认 5 次限制按 root generation 计算，不按每张补生成图单独计算。
- [x] 确认补生成技术失败不计入“5 次内容错误”次数。
- [x] 确认达到 5 次后只记录联系方式，不继续自动生成。
- [x] 确认第一期不发送短信和邮件，只保存待通知信息。
- [x] 确认 Superadmin 要能看到 prompt 快照、用户排行、场景排行、达上限 case。

### 文案口径

- [x] 确认用户侧入口文案：`图片有误`。
- [x] 确认普通再次生成入口文案：`再生成一张`。
- [x] 确认第一次反馈弹窗说明：退回最初消耗 credits，并免费重新生成。
- [x] 确认第 2 到第 5 次反馈弹窗说明：已记录本次反馈，继续免费重新生成。
- [x] 确认第 6 次反馈弹窗说明：已达 5 次自动重新生成上限，需要留下联系方式。
- [x] 确认账本备注文案：`图片质量反馈退回：{topic}`。

## 1. 数据库与类型层

### `generation_records` 字段

- [x] 在 `src/server/db/schema.ts` 给 `generationRecords` 增加 `sourceGenerationId`。
- [x] 在 `src/server/db/schema.ts` 给 `generationRecords` 增加 `rootGenerationId`。
- [x] 在 `src/server/db/schema.ts` 给 `generationRecords` 增加 `feedbackCaseId`。
- [x] 在 `src/server/db/schema.ts` 给 `generationRecords` 增加 `regenerationIndex`。
- [x] 在 `src/server/db/schema.ts` 给 `generationRecords` 增加 `billingMode`。
- [x] 在 `src/server/db/schema.ts` 给 `generationRecords` 增加 `qualityStatus`。
- [x] 给 `source_generation_id` 加普通索引。
- [x] 给 `root_generation_id` 加普通索引。
- [x] 给 `feedback_case_id` 加普通索引。
- [x] 确认普通历史查询不会因为新增字段改变现有排序和展示。

### `generation_feedback_cases` 表

- [x] 在 `src/server/db/schema.ts` 新增 `generationFeedbackCases`。
- [x] 添加 `caseNo` 唯一索引。
- [x] 添加 `rootGenerationId` 唯一索引，保证一个 root 只对应一个 case。
- [x] 添加 `userId` + `createdAt` 索引。
- [x] 添加 `status` + `updatedAt` 索引。
- [x] 添加 `sceneKey` 索引。
- [x] 添加 `promptHash` 索引。
- [x] 添加 `lastReportedAt` 索引。
- [x] 字段包含 `autoRegenerationAttemptCount`。
- [x] 字段包含 `autoRegenerationSuccessCount`。
- [x] 字段包含 `maxAutoRegenerations`，默认 5。
- [x] 字段包含 `refundedCredits`。
- [x] 字段包含 `refundedAt`。
- [x] 字段包含 `contactEmail`。
- [x] 字段包含 `contactPhone`。
- [x] 字段包含 `notifyChannel`。
- [x] 字段包含 `notifyStatus`。
- [x] 字段包含 `followupNote`。
- [x] 字段包含 `resolvedAt`。
- [x] 字段包含 `closedAt`。

### `generation_feedback_events` 表

- [x] 在 `src/server/db/schema.ts` 新增 `generationFeedbackEvents`。
- [x] 添加 `eventNo` 唯一索引。
- [x] 添加 `caseId` + `createdAt` 索引。
- [x] 添加 `userId` + `createdAt` 索引。
- [x] 添加 `reportedGenerationId` 索引。
- [x] 添加 `createdGenerationId` 索引。
- [x] 添加 `problemType` 索引。
- [x] 添加 `eventType` 索引。
- [x] 保存 `imageUrlSnapshot`。
- [x] 保存 `topicSnapshot`。
- [x] 保存 `inputPayloadSnapshot`。
- [x] 保存 `expandResultSnapshot`。
- [x] 保存 `promptSnapshot`。
- [x] 保存 `generateResultSummary`。
- [x] 保存 `provider`。
- [x] 保存 `model`。
- [x] 保存 `upstream`。
- [x] 保存 `requestId`。

### 初始化 SQL

- [x] 在 `drizzle/0001_init.sql` 给 `generation_records` 创建新增字段。
- [x] 在 `drizzle/0001_init.sql` 添加 `ALTER TABLE generation_records ADD COLUMN IF NOT EXISTS ...`。
- [x] 在 `drizzle/0001_init.sql` 创建 `generation_feedback_cases`。
- [x] 在 `drizzle/0001_init.sql` 创建 `generation_feedback_events`。
- [x] 在 `drizzle/0001_init.sql` 添加新索引的 `ADD KEY IF NOT EXISTS`。
- [x] 确认 SQL 使用 MySQL 兼容类型。
- [x] 确认新增 JSON 字段能被当前 `ensureDatabaseSchema` 处理。

### TypeScript 类型

- [x] 在 `types/generator.ts` 增加 `GenerationBillingMode` 类型。
- [x] 在 `types/generator.ts` 增加 `GenerationQualityStatus` 类型。
- [x] 在 `types/generator.ts` 增加 `GenerationFeedbackCaseStatus` 类型。
- [x] 在 `types/generator.ts` 增加 `GenerationFeedbackProblemType` 类型。
- [x] 在 `types/generator.ts` 增加 `GenerationFeedbackCasePayload`。
- [x] 在 `types/generator.ts` 增加 `GenerationFeedbackEventPayload`。
- [x] 在 `types/user.ts` 的 `GenerationRecord` 增加 feedback 相关展示字段。
- [x] 确认 `lib/auth-context.tsx` 能映射新增 generation 字段。

## 2. ID 与工具函数

### ID 生成

- [x] 在 `src/server/utils/id.ts` 新增 `createGenerationFeedbackCaseNo()`。
- [x] 在 `src/server/utils/id.ts` 新增 `createGenerationFeedbackEventNo()`。
- [x] 确认编号长度不超过数据库字段长度。
- [x] 确认编号前缀能区分 case 和 event。

### 归一化与 hash

- [x] 新增 topic 归一化函数。
- [x] 新增 `sceneKey` 生成函数。
- [x] 新增 `promptHash` 生成函数。
- [x] 归一化逻辑处理 trim。
- [x] 归一化逻辑处理连续空格。
- [x] 归一化逻辑处理英文小写。
- [x] 归一化逻辑处理列表符号。
- [x] prompt hash 为空时返回 null。

### Prompt 快照提取

- [x] 从 `generateResult.prompt` 提取 prompt 快照。
- [x] 从 `generateResult.model` 提取 model。
- [x] 从 `generateResult.upstream` 提取 upstream。
- [x] 从 `generateResult.requestId` 提取 requestId。
- [x] 从 `generateResult.attempts` 提取安全摘要。
- [x] 复用现有 base64 清理逻辑，避免保存 base64 图片。
- [x] 生成 event snapshot 时复制 `inputPayload`。
- [x] 生成 event snapshot 时复制 `expandResult`。

## 3. 后端服务层

### 新增 `generation-feedback-service.ts`

- [x] 新建 `src/server/services/generation-feedback-service.ts`。
- [x] 导出 `submitGenerationQualityFeedback()`。
- [x] 导出 `submitGenerationFeedbackContact()`。
- [x] 导出 `syncFeedbackCaseAfterGenerationProcessed()`。
- [x] 导出 Superadmin 列表查询方法。
- [x] 导出 Superadmin 详情查询方法。
- [x] 导出 Superadmin 统计查询方法。
- [x] 导出 Superadmin 标记 resolved 方法。
- [x] 导出 Superadmin 标记 closed 方法。

### `submitGenerationQualityFeedback()`

- [x] 校验用户 ID。
- [x] 校验 generationNo。
- [x] 校验 problemType。
- [x] 限制 problemNote 长度。
- [x] 在事务里锁定 reported generation。
- [x] reported generation 不存在时返回不存在错误。
- [x] reported generation 不属于当前用户时返回权限错误。
- [x] reported generation 不是 `success` 时拒绝。
- [x] case 已关闭时拒绝继续反馈。
- [x] 找到 root generation。
- [x] root generation 是普通图时 root 为自己。
- [x] root generation 是补生成图时沿 `rootGenerationId` 找原图。
- [x] 锁定或创建 feedback case。
- [x] 重复反馈同一张 reported generation 时返回已有结果。
- [x] 当前 case 已有 queued/processing 补生成任务时返回 `already_processing`。
- [x] case 未退积分时调用 `applyWalletChange()` 退 credits。
- [x] case 已退积分时不重复退。
- [x] 写入 feedback event。
- [x] event 保存 prompt 快照。
- [x] success count 小于 5 时创建免费补生成 generation。
- [x] 免费补生成 generation `costCredits = 0`。
- [x] 免费补生成 generation `billingMode = quality_compensation`。
- [x] 免费补生成 generation `qualityStatus = normal`。
- [x] 免费补生成 generation 指向 source/root/case。
- [x] 更新被反馈 generation 的 `qualityStatus = reported`。
- [x] 如果有新补生成，更新 case `latestGenerationId`。
- [x] 如果有新补生成，更新 case `autoRegenerationAttemptCount`。
- [x] 如果有新补生成，更新 case `status = waiting_generation`。
- [x] success count 已到 5 时不创建新 generation。
- [x] success count 已到 5 时更新 case `status = needs_followup`。
- [x] 返回 `nextAction = regenerating` 或 `contact_required`。

### `submitGenerationFeedbackContact()`

- [x] 校验 caseNo。
- [x] 校验 case 属于当前用户。
- [x] 校验邮箱和手机号至少一个存在。
- [x] 校验 notifyChannel 是 `sms`、`email` 或 `both`。
- [x] 限制 note 长度。
- [x] 保存 contactEmail。
- [x] 保存 contactPhone。
- [x] 保存 notifyChannel。
- [x] 保存 `notifyStatus = pending`。
- [x] 更新 case `followupNote`。
- [x] 写入 `contact_submitted` event。
- [x] 返回 case 摘要。

### `syncFeedbackCaseAfterGenerationProcessed()`

- [x] 只处理 `billingMode = quality_compensation` 的 generation。
- [x] generation 没有 feedbackCaseId 时直接跳过。
- [x] 补生成成功时增加 `autoRegenerationSuccessCount`。
- [x] 补生成成功时更新 `latestGenerationId`。
- [x] 补生成成功且未达 5 次时 case 状态回到 `auto_regenerating`。
- [x] 补生成成功且已达 5 次时 case 仍可保持 `auto_regenerating`，等用户再次反馈再进入 `needs_followup`。
- [x] 补生成失败时不增加 success count。
- [x] 补生成失败时 case 状态不要卡死在 `waiting_generation`。
- [x] 方法要幂等，避免重复增加 success count。

## 4. 生成服务集成

### `generation-service.ts`

- [x] `serializeGenerationRecord()` 增加 feedback 相关字段。
- [x] `listGenerationsByUser()` 查询 feedback 相关字段。
- [x] `getGenerationByNo()` 返回 feedback 相关字段。
- [x] `processGeneration()` 成功后调用 feedback case 同步方法。
- [x] `processGeneration()` 失败后调用 feedback case 同步方法。
- [x] `processGeneration()` 失败时如果 `costCredits = 0`，不写退款账本。
- [x] `buildGenerationDownloadFileName()` 对补生成图仍然能正常生成文件名。
- [x] 补生成图复用原图 topic/style/provider/aspectRatio。
- [x] 补生成图保留 watermark 设置。
- [x] 补生成图保留 batch 信息时要谨慎，第一期可以不纳入原批次统计。

### 钱包服务

- [x] `applyWalletChange()` 支持 `generation_quality_refund` changeType。
- [x] 不需要更改 `totalConsumedCredits` 口径。
- [x] 账本 remark 能明确是质量反馈退回。
- [x] 退积分写入 relatedGenerationId 为 root generation。

## 5. 用户 API

### `POST /api/generations/[generationNo]/quality-feedback`

- [x] 新增 route 文件。
- [x] 使用 `requireUser()`。
- [x] 使用 zod 校验请求体。
- [x] 请求体包含 `problemType`。
- [x] 请求体包含 `problemNote`。
- [x] 请求体包含 `requestId`。
- [x] 调用 `submitGenerationQualityFeedback()`。
- [x] 如果创建了新 generation，使用 `after()` 触发 `processGeneration()`。
- [x] 返回 case 摘要。
- [x] 返回 event 摘要。
- [x] 返回 nextAction。
- [x] 返回新 generation 摘要。
- [x] 参数错误返回 400。
- [x] 未登录返回 401。
- [x] 不存在返回 404。
- [x] 已有补生成处理中返回 409 或 nextAction。

### `POST /api/generation-feedback-cases/[caseNo]/contact`

- [x] 新增 route 文件。
- [x] 使用 `requireUser()`。
- [x] 使用 zod 校验请求体。
- [x] 校验邮箱格式。
- [x] 校验手机号长度。
- [x] 校验 notifyChannel。
- [x] 调用 `submitGenerationFeedbackContact()`。
- [x] 返回更新后的 case。

## 6. 前端状态与数据映射

### `lib/auth-context.tsx`

- [x] `mapGenerationRecord()` 映射 `sourceGenerationId`。
- [x] `mapGenerationRecord()` 映射 `rootGenerationId`。
- [x] `mapGenerationRecord()` 映射 `feedbackCaseNo`。
- [x] `mapGenerationRecord()` 映射 `regenerationIndex`。
- [x] `mapGenerationRecord()` 映射 `billingMode`。
- [x] `mapGenerationRecord()` 映射 `qualityStatus`。
- [x] `refreshGenerations()` 请求结果类型包含新增字段。
- [x] `refresh()` 内 generation 请求结果类型包含新增字段。

### API client 使用

- [x] 新增前端提交质量反馈的方法或在组件内直接调用 `apiFetch`。
- [x] 提交反馈时生成稳定 `requestId`。
- [x] 提交联系方式时复用同一个 caseNo。
- [x] API 错误文案区分登录过期、处理中、达到上限。

## 7. 用户侧组件

### 新增 `GenerationQualityFeedbackDialog`

- [x] 新建 `components/generation/generation-quality-feedback-dialog.tsx`。
- [x] props 包含 `generationNo`。
- [x] props 包含 `open`。
- [x] props 包含 `onOpenChange`。
- [x] props 包含 `onRegenerationCreated`。
- [x] props 包含 `onContactSubmitted`。
- [x] 内部状态包含 `problemType`。
- [x] 内部状态包含 `problemNote`。
- [x] 内部状态包含 `submitting`。
- [x] 内部状态包含 `nextAction`。
- [x] 达 5 次时显示联系方式表单。
- [x] 联系方式表单默认填入用户邮箱。
- [x] 联系方式表单默认填入用户手机号。
- [x] 联系方式表单支持短信、邮件、都通知。
- [x] 提交中禁用按钮。
- [x] 成功后展示清晰反馈文案。
- [x] 关闭弹窗时重置表单状态。

### Workbench 接入

- [x] 在 `components/workbench.tsx` 移除或改名当前结果区 `重新生成`。
- [x] 结果区保留 `下载`。
- [x] 结果区新增 `图片有误`。
- [x] 结果区新增 `再生成一张`。
- [x] `图片有误` 打开 feedback dialog。
- [x] `再生成一张` 走普通生成流程。
- [x] 反馈提交成功后刷新钱包余额。
- [x] 反馈提交成功后刷新生成历史。
- [x] 创建补生成后把当前结果切到新 generation。
- [x] 新补生成进入现有 polling 流程。
- [x] 达 5 次后不启动 polling，展示联系方式表单。

### History 接入

- [x] 在 `app/dashboard/history/page.tsx` 成功图片操作区增加 `图片有误`。
- [x] 操作区保持移动端可用，不挤压下载按钮。
- [x] failed/queued/processing 不显示质量反馈入口。
- [x] 已反馈旧图显示 `已反馈`。
- [x] 最新补生成图仍可显示 `图片有误`。
- [x] 达 5 次 case 显示 `已记录` 或 `提交联系方式`。
- [x] 提交反馈后刷新 wallet 和 generations。
- [x] 提交反馈后如果新 generation 创建成功，给用户提示“正在免费重新生成”。

### 批量页延后项

- [x] 第一版确认是否暂不接入 `BatchGenerationCard`。
- [x] 如果接入，成功卡片增加 `图片有误`。
- [x] 如果接入，不改变 batch total/success/failed 统计。
- [x] 如果接入，明确 ZIP 仍导出原批次图片还是最新补生成图片。
- [x] 批量卡片提交质量反馈后，独立跟踪本次免费补生成到终态。
- [x] 免费补生成到终态后重新刷新原 batch。
- [x] 批量免费补生成技术失败后，原成功图恢复 `图片有误` 入口。
- [x] `loadBatch` 的状态比较覆盖 item 级 `qualityStatus`，避免 batch `updatedAt` 未变导致卡片不刷新。
- [x] 批量补生成轮询使用 runId、当前 mode、当前 batchNo 做取消保护，避免旧请求覆盖新上下文。
- [x] 批量补生成轮询不使用固定超时截断，保持到终态后再刷新原 batch。
- [x] 批量补生成失败时，继续刷新到原图 `qualityStatus` 不再是 `reported` 后再提示可免费重试。
- [x] 批量补生成恢复刷新使用 no-store 和 cache-busting query，避免命中 terminal batch 30 秒缓存。
- [x] 联系方式提交后的 batch 刷新也使用当前 mode/batchNo 保护，避免旧上下文覆盖。
- [x] `loadBatch` 在 terminal batch 清理副作用前先执行当前性校验，旧响应不会清空新上下文。
- [x] 受保护的 `loadBatch` 支持调用方传入同步 `shouldApply` 校验，避免依赖被动 effect 更新的当前 batch ref。

## 8. Superadmin API

### 列表 API

- [x] 新增 `app/api/admin-superadmin/generation-feedback-cases/route.ts`。
- [x] 校验 superadmin session。
- [x] 支持 status 筛选。
- [x] 支持用户 email 筛选。
- [x] 支持用户 phone 筛选。
- [x] 支持 problemType 筛选。
- [x] 支持 provider 筛选。
- [x] 支持 sceneKey 筛选。
- [x] 支持 page/pageSize。
- [x] 返回 case 基础信息。
- [x] 返回用户邮箱和手机号。
- [x] 返回最近一次 problemType。
- [x] 返回最新 generation 状态。
- [x] 返回自动补生成次数。
- [x] 返回 refundedCredits。

### 详情 API

- [x] 新增 `app/api/admin-superadmin/generation-feedback-cases/[caseNo]/route.ts`。
- [x] 校验 superadmin session。
- [x] 返回 case。
- [x] 返回用户信息。
- [x] 返回 root generation。
- [x] 返回 latest generation。
- [x] 返回 generation 时间线。
- [x] 返回 feedback events。
- [x] 返回 prompt snapshot。
- [x] 返回 generate result summary。
- [x] 返回联系方式。
- [x] 返回账本关联信息。

### 统计 API

- [x] 新增 `app/api/admin-superadmin/generation-feedback-stats/route.ts`。
- [x] 返回总 case 数。
- [x] 返回待跟进 case 数。
- [x] 返回已退 credits 总数。
- [x] 返回今日反馈数。
- [x] 返回高反馈用户排行。
- [x] 返回高问题场景排行。
- [x] 返回高问题 prompt 排行。
- [x] 返回达 5 次上限 case 列表。

### 管理动作 API

- [x] 支持 Superadmin 标记 case 为 resolved。
- [x] 支持 Superadmin 标记 case 为 closed。
- [x] 支持 Superadmin 添加后台备注。
- [x] 管理动作写入 feedback event，eventType 为 `admin_note`、`resolved` 或 `closed`。

## 9. Superadmin 页面

### 路由与导航

- [x] 新增 `/admin-superadmin/generation-feedbacks` 页面。
- [x] 在 Superadmin dashboard 或导航里加入入口。
- [x] 页面加载列表 API。
- [x] 页面加载统计 API。

### 列表区域

- [x] 展示状态。
- [x] 展示用户邮箱。
- [x] 展示用户手机号。
- [x] 展示 topic。
- [x] 展示最近问题类型。
- [x] 展示反馈次数。
- [x] 展示 `successCount / 5`。
- [x] 展示 refundedCredits。
- [x] 展示 provider/model。
- [x] 展示最新图片状态。
- [x] 展示创建时间。
- [x] 展示最后反馈时间。
- [x] 支持查看详情。

### 筛选区域

- [x] 状态筛选。
- [x] 用户邮箱搜索。
- [x] 用户手机号搜索。
- [x] 问题类型筛选。
- [x] provider 筛选。
- [x] 达 5 次筛选。

### 详情区域

- [x] 展示 case 基础信息。
- [x] 展示用户信息。
- [x] 展示图片时间线。
- [x] 展示每次用户反馈。
- [x] 展示 prompt 快照。
- [x] 展示 expandResult。
- [x] 展示 words。
- [x] 展示 provider/model/upstream/requestId。
- [x] 展示联系方式。
- [x] 支持添加后台备注。
- [x] 支持标记已解决。
- [x] 支持关闭 case。

### 统计区域

- [x] 展示高反馈用户排行。
- [x] 展示高问题场景排行。
- [x] 展示高问题 prompt 排行。
- [x] 展示达 5 次待跟进列表。
- [x] 每个排行项可跳转筛选后的列表或详情。

## 10. 验收口径

### 用户侧验收

- [x] 用户能在单张生成结果上看到 `图片有误`。
- [x] 用户能区分 `图片有误` 和 `再生成一张`。
- [x] 用户提交第一次质量反馈后，能看到积分退回提示。
- [x] 用户提交第一次质量反馈后，能看到免费补生成开始。
- [x] 用户刷新页面后，历史记录仍能看到反馈链相关状态。
- [x] 用户对补生成图继续反馈时，不会再次看到重复退积分文案。
- [x] 用户第 1 到第 5 次反馈时，系统都创建免费补生成任务。
- [x] 用户第 6 次反馈时，系统不再创建免费补生成任务。
- [x] 用户第 6 次反馈时，系统展示联系方式表单。
- [x] 用户只填邮箱可以提交联系方式。
- [x] 用户只填手机号可以提交联系方式。
- [x] 用户邮箱和手机号都不填时不能提交。
- [x] 用户提交联系方式后看到“已记录，处理完成后会通知你”。
- [x] 批量图片免费补生成技术失败后，用户能再次点击原图 `图片有误` 免费重试。

### 账务验收

- [x] 原始收费图正常扣 credits。
- [x] 同一 feedback case 只退一次 credits。
- [x] 退回 credits 数量等于 root generation 的 `costCredits`。
- [x] 免费补生成图 `costCredits = 0`。
- [x] 免费补生成失败不会写入 0 credits 退款账本。
- [x] 账本能区分普通生成失败退款和质量反馈退款。
- [x] 钱包余额在反馈后正确增加。
- [x] 后续免费补生成不改变钱包余额。

### 数据验收

- [x] 每个 root generation 最多一个 feedback case。
- [x] 每次用户反馈都有 feedback event。
- [x] event 保存被反馈图片 URL 快照。
- [x] event 保存 prompt 快照。
- [x] event 保存 inputPayload 快照。
- [x] event 保存 expandResult 快照。
- [x] event 保存 provider/model/upstream。
- [x] event 不保存 base64 图片数据。
- [x] 补生成 generation 能指向 source generation。
- [x] 补生成 generation 能指向 root generation。
- [x] 补生成 generation 能指向 feedback case。
- [x] case 能指向 latest generation。
- [x] 技术失败不会增加 success count。
- [x] 成功补生成会增加 success count。

### 并发与幂等验收

- [x] 用户快速重复点击同一张图，不会重复退积分。
- [x] 用户快速重复点击同一张图，不会创建多个补生成任务。
- [x] 当前已有补生成处理中时，再次提交返回处理中状态。
- [x] 同一张 reported generation 不会产生多条有效 user_report event。
- [x] 接口 requestId 重复时返回一致结果。
- [x] case 状态不会卡在 `waiting_generation`。

### Superadmin 验收

- [x] Superadmin 能看到反馈 case 列表。
- [x] Superadmin 能按状态筛选。
- [x] Superadmin 能按用户邮箱搜索。
- [x] Superadmin 能按用户手机号搜索。
- [x] Superadmin 能看到达到 5 次的待跟进 case。
- [x] Superadmin 能打开 case 详情。
- [x] 详情里能看到原始图和补生成图时间线。
- [x] 详情里能看到每次用户反馈的问题类型和备注。
- [x] 详情里能看到 prompt 快照。
- [x] 详情里能看到模型调用摘要。
- [x] 详情里能看到用户留下的联系方式。
- [x] Superadmin 能标记 case 已解决。
- [x] Superadmin 能关闭 case。
- [x] Superadmin 能看到高反馈用户排行。
- [x] Superadmin 能看到高问题场景排行。
- [x] Superadmin 能看到高问题 prompt 排行。

## 11. 暂不实现项

- [x] 第一版不做真实短信发送。
- [x] 第一版不做真实邮件发送。
- [x] 第一版不做后台自动重新处理达上限 case。
- [x] 第一版不做 prompt 自动优化。
- [x] 第一版不做用户滥用自动封禁。
- [x] 第一版不强制接入批量 ZIP 替换逻辑。
- [x] 第一版不做复杂图表，统计表格优先。

## 12. 推荐落地顺序

- [x] 第 1 步：完成数据库字段和表。
- [x] 第 2 步：完成类型定义和 ID 工具。
- [x] 第 3 步：完成 `generation-feedback-service.ts`。
- [x] 第 4 步：完成用户质量反馈 API。
- [x] 第 5 步：完成联系方式 API。
- [x] 第 6 步：接入 `processGeneration()` 的补生成同步。
- [x] 第 7 步：完成 Workbench 的 `图片有误` 弹窗。
- [x] 第 8 步：完成 History 的 `图片有误` 入口。
- [x] 第 9 步：完成 Superadmin 列表 API。
- [x] 第 10 步：完成 Superadmin 详情 API。
- [x] 第 11 步：完成 Superadmin 统计 API。
- [x] 第 12 步：完成 Superadmin 页面。
- [x] 第 13 步：决定是否接入批量图片卡片。
