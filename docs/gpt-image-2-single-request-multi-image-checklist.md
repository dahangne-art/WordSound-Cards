# gpt-image-2 单请求多图迁移 Checklist

关联方案文档：

- `docs/gpt-image-2-single-request-multi-image-plan.md`

本 checklist 用于推进代码实现和验收确认。它不记录最终测试结果，也不要求在文档里填写“测试已通过”。最终验证应由实际开发环境、staging 或生产灰度环境单独执行和记录。

## 0. 范围确认

- [x] 本次目标是把同一主题的 `2x / 3x / 4x` 候选图优先改成一次上游请求传 `n`。
- [x] 前端业务接口保持不变：单主题仍调用 `POST /api/generations`。
- [x] 批量业务接口保持不变：批量仍调用 `POST /api/generation-batches`。
- [x] 数据库仍保持“一张图片一条 `generation_records`”。
- [x] 用户计费展示、折扣、余额不足提示保持现有规则。
- [x] 历史记录聚合方式保持基于 `variantGroupNo`。
- [x] 下载单图、下载当前候选图、批量 ZIP 导出不改变用户可见入口。
- [x] 默认配置必须保守，不能因为当前主线路不支持 `n: 4` 而导致 4x 只返回 1 张。

## 1. 配置层

- [x] 增加 `OPENAI_IMAGE_MULTI_N_MODE` 配置读取。
- [x] `OPENAI_IMAGE_MULTI_N_MODE` 支持 `off`。
- [x] `OPENAI_IMAGE_MULTI_N_MODE` 支持 `probe`。
- [x] `OPENAI_IMAGE_MULTI_N_MODE` 支持 `force`。
- [x] 默认值为 `off`。
- [x] 增加 `OPENAI_IMAGE_MULTI_N_UPSTREAMS` 配置读取。
- [x] `OPENAI_IMAGE_MULTI_N_UPSTREAMS` 支持逗号分隔 upstream 名称。
- [x] 空值时不启用任何 multi-n upstream。
- [x] 增加 `OPENAI_IMAGE_MULTI_N_TIMEOUT_MS` 配置读取。
- [x] timeout 配置非法时回退到已有图片生成 timeout。
- [x] `.env.example` 增加新配置说明。
- [x] 配置说明明确当前 `1024token.one` 实测未返回足量图片，生产默认应保持 `off`。

## 2. 图片数组解析

目标文件：

- `lib/ithnik.ts`

代码层 checklist：

- [x] 新增 `extractImageUrls(data: unknown): string[]`。
- [x] 保留 `extractImageUrl(data: unknown): string | null`。
- [x] `extractImageUrl()` 内部改为读取 `extractImageUrls()[0] ?? null`。
- [x] 支持解析 `data[].url`。
- [x] 支持解析 `data[].b64_json`。
- [x] 支持解析 `images[].url`。
- [x] 支持解析 `images[].b64_json`。
- [x] 支持解析 `choices[].message.images[].url`。
- [x] 支持解析 `choices[].message.images[].b64_json`。
- [x] 支持解析 `choices[].message.content` 中多个 Markdown 图片链接。
- [x] 支持解析 `choices[].message.content` 中多个裸 URL。
- [x] 支持现有 Gemini inline image 返回。
- [x] 支持现有 file image 返回。
- [x] 对重复 URL / data URL 去重。
- [x] 去重后保持原始顺序。
- [x] 无图片时返回空数组。
- [x] 不改变现有单图调用方行为。

验收层 checklist：

- [x] 如果上游返回 4 个 `data[].b64_json`，解析结果长度应为 4。
- [x] 如果上游返回 4 个 `data[].url`，解析结果长度应为 4。
- [x] 如果同一图片同时出现在 `message.images` 和 Markdown content 中，只保留一份。
- [x] 旧的 `extractImageUrl()` 仍返回第一张图片。

## 3. 多图 Pipeline 类型

目标文件：

- `src/server/integrations/ai/generate-vocab-card.ts`
- `types/generator.ts`，如需要扩展共享类型

代码层 checklist：

- [x] 新增单张图片结果类型，例如 `GeneratedImageItem`。
- [x] `GeneratedImageItem` 包含 `imageUrl`。
- [x] `GeneratedImageItem` 包含 `upstreamImageIndex`。
- [x] `GeneratedImageItem` 可选包含 `revisedPrompt`。
- [x] 新增多图响应类型，例如 `GenerateImagesResponse`。
- [x] `GenerateImagesResponse` 包含 `images` 数组。
- [x] `GenerateImagesResponse` 包含 `requestedCount`。
- [x] `GenerateImagesResponse` 包含 `returnedCount` 或可从 `images.length` 得到。
- [x] `GenerateImagesResponse` 保留 `requestId`。
- [x] `GenerateImagesResponse` 保留 `provider`。
- [x] `GenerateImagesResponse` 保留 `model`。
- [x] `GenerateImagesResponse` 保留 `prompt`。
- [x] `GenerateImagesResponse` 保留 `aspectRatio`。
- [x] `GenerateImagesResponse` 保留 `requestedSize`。
- [x] `GenerateImagesResponse` 保留 `upstream`。
- [x] `GenerateImagesResponse` 保留 `attempts`。
- [x] `GenerateImagesResponse` 保留 `warning`。
- [x] 现有 `GenerateImageResponse` 不做破坏性字段变更。
- [x] 现有 `generateVocabularyCardImage()` 保持导出。
- [x] `generateVocabularyCardImage()` 通过新多图函数的 `count = 1` 包装得到第一张。

验收层 checklist：

- [x] 旧调用方不需要因为类型变化全部重写。
- [x] 单图路径仍只需要读取 `imageUrl`。
- [x] 多图路径可以读取完整图片数组。
- [x] `attempts` 仍能表达备用线路切换和失败信息。

## 4. OpenAI images/generations 多图请求

目标文件：

- `src/server/integrations/ai/generate-vocab-card.ts`
- `src/server/integrations/ai/image-aspect-ratio.ts`

代码层 checklist：

- [x] `ImagePipelineInput` 增加可选 `count`。
- [x] `count` 只允许 `1-4`。
- [x] `count` 缺省为 `1`。
- [x] `generateImageWithOpenAi1024()` 支持读取 `count`。
- [x] 仅当 `count > 1` 且配置允许时传 `n: count`。
- [x] `count = 1` 时不传 `n`，减少兼容风险。
- [x] 保留当前 `size: "1024x1024"` 等像素 size 映射。
- [x] 不把当前主线路的 size 改为 `"1:1"`。
- [x] 请求成功后使用 `extractImageUrls()` 读取所有图片。
- [x] 当 `extractImageUrls()` 返回空数组时抛出上游无图错误。
- [x] 当返回图片数量少于请求数量时，不在 pipeline 层静默复制图片。
- [x] `GenerateImagesResponse.images` 只包含真实返回的图片。
- [x] `requestId` 保持从响应头读取。
- [x] `contentType` 继续记录到 attempt。
- [x] `durationMs` 继续记录到 attempt。

验收层 checklist：

- [x] 支持 multi-n 的 provider 返回 4 张时，pipeline 层能返回 4 个 image item。
- [x] 当前 `1024token.one` 如果只返回 1 张，pipeline 层应明确返回 1 张，而不是伪造 4 张。
- [x] 单图路径请求体和当前线上行为保持等价。

## 5. Provider 能力开关和回退策略

目标文件：

- `src/server/integrations/ai/generate-vocab-card.ts`
- 如需要，可新增 `src/server/integrations/ai/image-multi-n-capability.ts`

代码层 checklist：

- [x] 新增函数判断当前 upstream 是否允许 multi-n。
- [x] `OPENAI_IMAGE_MULTI_N_MODE=off` 时永不传 `n > 1`。
- [x] `OPENAI_IMAGE_MULTI_N_MODE=probe` 时允许尝试 multi-n。
- [x] `OPENAI_IMAGE_MULTI_N_MODE=force` 时允许尝试 multi-n，且不自动降级为“未启用”。
- [x] 只对白名单 upstream 尝试 multi-n。
- [x] 第一版白名单只建议允许 `openai_1024`。
- [x] `ithnik_openai` 默认不启用 multi-n。
- [x] `ithnik_gemini` 默认不启用 multi-n。
- [x] `justicewonderful` 默认不启用 multi-n。
- [x] `count > 1` 的 pipeline 只执行声明支持多图数量的 upstream，避免单图备用线路伪装成 multi-n 成功。
- [x] 当 probe 发现某 upstream 返回数量不足时，可以进程内标记该 upstream 不支持 multi-n。
- [x] 进程内禁用只影响后续请求，不影响当前请求已返回的图片持久化。
- [x] 日志里记录禁用原因。

验收层 checklist：

- [x] 默认 `off` 时，业务行为与当前逐张生成一致。
- [x] `probe` 时，支持多图的线路可以走单请求多图。
- [x] `probe` 时，不支持多图的线路不会导致用户缺图。
- [x] `force` 只作为调试或明确供应商确认后的高级模式。

## 6. 单主题候选组处理

目标文件：

- `src/server/services/generation-service.ts`
- `app/api/generations/route.ts`

代码层 checklist：

- [x] 新增 `processGenerationVariantGroup()`。
- [x] 入参支持 `variantGroupNo`。
- [x] 查询同一 `variantGroupNo` 的所有 records。
- [x] records 按 `variantIndex` 升序排序。
- [x] 校验 records 属于同一个 `userId`。
- [x] 校验 records 属于同一个 `topic`。
- [x] 校验 records 属于同一个 `style`。
- [x] 校验 records 属于同一个 `provider`。
- [x] 校验 records 属于同一个 `aspectRatio`。
- [x] 找不到 records 时返回或抛出可识别错误。
- [x] 全部 records 已终态时直接返回。
- [x] 仅处理 `queued` 或 `processing` 且未开始的 records。
- [x] group claim 在事务中完成。
- [x] claim 时为同组待处理 records 设置 `status = "processing"`。
- [x] claim 时为同组待处理 records 设置相同或接近的 `startedAt`。
- [x] 如果同组已有最近开始的处理中记录，避免重复处理。
- [x] 同组只执行一次 `expandSceneTopic(topic)`。
- [x] 同组只构造一次最终图片 prompt。
- [x] 配置允许时调用 `generateVocabularyCardImages({ count })`。
- [x] 配置关闭时调用逐张 fallback。
- [x] 成功返回足量图片时，按 `variantIndex` 映射图片。
- [x] 每张图片单独调用 `persistGeneratedImage()`。
- [x] 每条 record 单独更新 `imageUrl`。
- [x] 每条 record 单独更新 `status = "success"`。
- [x] 每条 record 单独更新 `completedAt`。
- [x] 每条 record 的 `generateResult` 写入共享 request 信息。
- [x] 每条 record 的 `generateResult` 写入 `upstreamImageIndex`。
- [x] 每条 record 的 `generateResult` 写入 `multiImageRequest: true`。
- [x] 每条 record 的 `generateResult` 写入 `requestedCount`。
- [x] 每条 record 的 `generateResult` 写入 `returnedCount`。
- [x] 每条 record 的 `expandResult` 写入同一份扩写结果。
- [x] 处理结束后调用现有反馈同步逻辑。
- [x] `createGenerationVariants()` 返回或可推断 `variantGroupNo`。
- [x] `/api/generations` 的 `variantCount > 1` 路径改为调用 group processor。
- [x] `/api/generations` 不再直接 `Promise.all(recordIds.map(processGeneration))` 处理多候选。

验收层 checklist：

- [x] 单主题 4x 在 multi-n 足量返回时，只有一次上游图片生成请求。
- [x] 单主题 4x 仍返回 4 条 generation records 给前端。
- [x] records 的 `variantIndex` 仍为 `1/2/3/4`。
- [x] records 的 `variantCount` 仍为 `4`。
- [x] records 的 `variantGroupNo` 相同。
- [x] 历史记录仍能聚合成一个候选组。

## 7. 返回数量不足时的补齐逻辑

目标文件：

- `src/server/services/generation-service.ts`

代码层 checklist：

- [x] `requestedCount = N` 且 `returnedCount = N` 时，不触发补齐。
- [x] `returnedCount > N` 时只使用前 N 张。
- [x] `returnedCount < N` 时先持久化真实返回图片。
- [x] 缺失的 records 不复制已有图片。
- [x] `probe` 模式下，缺失 records 调用现有逐张 `processGeneration()` 或等价单图逻辑补齐。
- [x] `probe` 模式下，单请求多图失败时整组回退逐张。
- [x] `probe` 模式下，返回 0 张时整组回退逐张。
- [x] `force` 模式下，返回不足时缺失 records 标记失败。
- [x] `force` 模式下，缺失 records 按各自 `costCredits` 退款。
- [x] `off` 模式下不进入多图尝试。
- [x] fallback 过程中不要重复扣费。
- [x] fallback 过程中不要创建新的 generation records。
- [x] fallback 成功的 records 写入 `fallbackUsed: true`。
- [x] 单请求多图失败后的整组 fallback records 写入 `fallbackReason = "multi_image_request_failed"`。
- [x] fallback 失败的 records 沿用现有失败和退款规则。

验收层 checklist：

- [x] 当前主线路只返回 1 张时，用户最终不应只得到 1 张候选。
- [x] 补齐生成出的图片是独立新图，不是重复图片。
- [x] 部分 fallback 失败时，只失败对应候选图。
- [x] 已成功持久化的图片不会因为后续补齐失败被回滚或覆盖。

## 8. 批量生成按主题组处理

目标文件：

- `src/server/services/generation-batch-service.ts`

代码层 checklist：

- [x] `processGenerationBatch()` 查询待处理 records 后按 `variantGroupNo` 分组。
- [x] 如果旧数据没有 `variantGroupNo`，按 `batchIndex` 或单条 record 兼容处理。
- [x] 每个 group 内按 `variantIndex` 排序。
- [x] group 内 records 必须属于同一个 batch。
- [x] group 内 records 必须属于同一个 `batchIndex`。
- [x] group 内 records 必须属于同一个 topic。
- [x] group 内 records 必须属于同一个 provider。
- [x] group 内 records 必须属于同一个 style。
- [x] group 内 records 必须属于同一个 aspectRatio。
- [x] 批量 worker 的并发单位从 record 改为 group。
- [x] `BATCH_PROCESSING_CONCURRENCY` 语义更新为“同时处理的主题组数”。
- [x] 对 `variantCount >= 3` 可以选择降低有效并发。
- [x] 每个 group 调用 `processGenerationVariantGroup()`。
- [x] group 处理完成后调用 `refreshGenerationBatchStats(batchId)`。
- [x] 单个 group 失败不能阻塞其他 group。
- [x] 批次整体状态仍由 records 统计得出。
- [x] `queuedCount`、`processingCount`、`successCount`、`failedCount` 仍按图片数量统计。

验收层 checklist：

- [x] 批量 2 个主题、每主题 4x，在 multi-n 足量返回时，最多 2 次上游图片生成请求。
- [x] 批量每个主题组仍展示自己的候选图。
- [x] 批量统计仍以图片数量计算。
- [x] 批量主题组选择、已选图、导出逻辑不受影响。
- [x] 旧批次数据仍能读取和展示。

## 9. 数据写入和事务边界

目标文件：

- `src/server/services/generation-service.ts`
- `src/server/services/generation-batch-service.ts`

代码层 checklist：

- [x] group claim 使用事务，避免重复处理。
- [x] 图片上游请求不放在数据库事务里长期持锁。
- [x] claim 事务只负责标记 records 开始处理。
- [x] 上游请求完成后逐条更新 records。
- [x] 单张持久化失败只影响对应 record。
- [x] 如果共享上游请求成功但某张持久化失败，该 record 标记失败并退款。
- [x] 成功 records 不因同组其他 record 失败而变为失败。
- [x] `startedAt`、`completedAt`、`updatedAt` 字段语义保持一致。
- [x] `generateResult.timings` 可以拆分 shared timings 和 per-record persist timings。
- [x] `expandResult` 写入每条成功或失败 record，便于排查。
- [x] 不新增必须迁移的数据库字段。
- [x] 不改变现有 schema 初始化要求。

验收层 checklist：

- [x] 中途服务重启后，已有 stale reconcile 机制能处理卡住记录，或新增兼容处理。
- [x] 同一组不会被重复执行导致同一 record 被覆盖。
- [x] 已成功 records 的图片 URL 不被后续 fallback 覆盖。

## 10. 错误处理和退款

目标文件：

- `src/server/services/generation-service.ts`
- `src/server/services/wallet-service.ts`，如需要复用 helper

代码层 checklist：

- [x] 上游 multi-n 请求失败时，错误进入可识别分支。
- [x] `probe` 模式上游失败后自动逐张补齐。
- [x] `force` 模式上游失败后按 records 标记失败。
- [x] 标记失败时复用现有退款逻辑。
- [x] 退款 remark 能区分多候选图和批量候选图。
- [x] 同一 record 不会重复退款。
- [x] 成功 record 不退款。
- [x] 部分失败时只退失败 record 的 `costCredits`。
- [x] 全组失败时退回该组所有 record 的 `costCredits`。
- [x] 错误信息对用户保持简洁。
- [x] 错误详情写入后台可排查字段，不暴露密钥或过长上游响应。

验收层 checklist：

- [x] 4x 中 2 张成功、2 张失败时，余额退回 2 张的分摊 credits。
- [x] 批量某个主题组全失败时，只影响该主题组。
- [x] 批量其他主题组成功结果保留。

## 11. 可观测性

目标文件：

- `src/server/integrations/ai/generate-vocab-card.ts`
- `src/server/services/generation-service.ts`
- 管理后台相关文件，如需要展示

代码层 checklist：

- [x] 日志记录 `multiImageRequest`。
- [x] 日志记录 `upstream`。
- [x] 日志记录 `model`。
- [x] 日志记录 `requestId`。
- [x] 日志记录 `requestedCount`。
- [x] 日志记录 `returnedCount`。
- [x] 日志记录 `durationMs`。
- [x] 日志记录 `fallbackUsed`。
- [x] 日志不输出 API key。
- [x] 日志不输出完整 base64 图片。
- [x] `generateResult` 写入 `multiImageRequest`。
- [x] `generateResult` 写入 `requestedCount`。
- [x] `generateResult` 写入 `returnedCount`。
- [x] `generateResult` 写入 `sharedRequestId`。
- [x] `generateResult` 写入 `upstreamImageIndex`。
- [x] `generateResult` 写入 `fallbackUsed`。
- [x] `generateResult` 写入 `fallbackReason`，如发生回退。
- [x] 管理后台现有上游尝试展示不因新增字段报错。

验收层 checklist：

- [x] 从单条 generation record 可以判断它是否来自一次多图请求。
- [x] 从同组 records 可以看到它们共享同一个上游 request id。
- [x] 数量不足回退时，可以看到 requested 和 returned 的差异。

## 12. 探测脚本

目标文件：

- `scripts/probe-image-multi-n.mjs`

代码层 checklist：

- [x] 脚本读取 `.env.local`。
- [x] 脚本支持读取 `OPENAI_IMAGE_API_KEY`。
- [x] 脚本支持读取 `OPENAI_IMAGE_BASE_URL`。
- [x] 脚本支持读取 `OPENAI_IMAGE_MODEL`。
- [x] 脚本请求 `/v1/images/generations`。
- [x] 脚本请求体包含固定安全 prompt。
- [x] 脚本请求体包含 `n: 4`。
- [x] 脚本请求体沿用当前项目 size 映射，例如 `1024x1024`。
- [x] 脚本输出 JSON。
- [x] 输出包含 `ok`。
- [x] 输出包含 `status`。
- [x] 输出包含 `endpointHost`。
- [x] 输出包含 `model`。
- [x] 输出包含 `requestedCount`。
- [x] 输出包含 `returnedCount`。
- [x] 输出包含 `requestId`。
- [x] 输出包含 `durationMs`。
- [x] 输出包含 `supportsMultiN`。
- [x] 输出不包含 API key。
- [x] 输出不包含完整 base64 图片。
- [x] 请求失败时输出简短错误。

验收层 checklist：

- [x] 脚本能用于判断某个供应商是否真的支持 `n: 4`。
- [x] 脚本结果能作为是否开启 `OPENAI_IMAGE_MULTI_N_MODE=probe` 的依据。

## 13. 前端兼容

目标文件：

- `components/workbench.tsx`
- `components/generation/*`
- `lib/auth-context.tsx`

代码层 checklist：

- [x] 前端请求体继续传 `variantCount`。
- [x] 前端不需要知道后端是单请求多图还是逐张生成。
- [x] `generations` response shape 保持兼容。
- [x] pending 占位数量继续等于 `variantCount`。
- [x] 轮询逻辑继续按 generation records 更新状态。
- [x] 成功图切换逻辑不依赖上游请求数量。
- [x] 失败图展示逻辑不依赖上游请求数量。
- [x] 历史聚合逻辑不需要改 API shape。
- [x] 批量 topic group UI 不需要知道 group 是否 multi-n。
- [x] 如文案涉及“并行生成”，检查是否需要改成“生成 N 张候选图”。

验收层 checklist：

- [x] 用户选择 4x 后仍看到 4 个候选占位。
- [x] 后端一次返回 4 张时，前端能显示 4 张成功图。
- [x] 后端先返回 1 张再 fallback 补齐时，前端最终能显示完整状态。
- [x] 用户不需要理解底层请求策略。

## 14. 管理后台兼容

目标文件：

- `app/admin/generations/page.tsx`
- `app/api/admin/generations/route.ts`
- `app/api/admin/generation-batches/*`

代码层 checklist：

- [x] 管理后台记录列表继续展示 provider 和 model。
- [x] 管理后台候选图序号继续展示 `variantIndex / variantCount`。
- [x] 管理后台 batch 明细继续按 `batchIndex` 和 `variantIndex` 排序。
- [x] 新增 `generateResult` 字段不影响 JSON 渲染。
- [x] 如果展示 attempts，能容忍同组 records 共享同一个 request id。
- [x] 管理后台不要求每条 record 都有独立上游 request id。

验收层 checklist：

- [x] 管理员能看出某组图片是否来自一次 multi-n 请求。
- [x] 管理员能看出某组是否发生 fallback。
- [x] 管理员排查用户反馈时能定位 shared request id。

## 15. 旧数据兼容

代码层 checklist：

- [x] 没有 `variantGroupNo` 的旧 records 仍能单独处理。
- [x] `variantCount` 为空的旧 records 视为 `1`。
- [x] `variantIndex` 为空的旧 records 视为 `1`。
- [x] `inputPayload.aspectRatio` 缺失时沿用默认比例。
- [x] 旧批次没有 group 信息时，不强行走 multi-n group processor。
- [x] 历史页读取旧 records 不报错。
- [x] ZIP 导出旧批次不报错。

验收层 checklist：

- [x] 旧单图历史仍可打开。
- [x] 旧批量历史仍可打开。
- [x] 旧记录下载仍可用。

## 16. 回滚能力

代码层 checklist：

- [x] `OPENAI_IMAGE_MULTI_N_MODE=off` 可以完整关闭单请求多图。
- [x] 关闭后仍使用现有逐张生成路径。
- [x] 关闭后不需要数据库迁移。
- [x] 关闭后不影响已生成图片展示。
- [x] 关闭后不影响待处理旧任务继续处理。
- [x] 新增代码不删除 `processGeneration(recordId)`。
- [x] 新增代码不删除单图 pipeline。
- [x] group processor 内部可以调用旧单图逻辑。

验收层 checklist：

- [x] 出现供应商异常时，改环境变量即可回到旧行为。
- [x] 回滚不会要求清理新字段。
- [x] 回滚不会要求用户重新提交任务。

## 17. 文档更新

代码层 checklist：

- [x] 更新 `.env.example`。
- [x] 更新 README 中图片生成配置说明。
- [x] 更新 `NEWAPI_PROVIDER_NOTES.md` 或新增供应商实测记录。
- [x] 在迁移方案文档中补充最终采用的配置名。
- [x] 在 checklist 中标注已完成项。

验收层 checklist：

- [x] 后续维护者能知道为什么默认关闭 multi-n。
- [x] 后续维护者能知道如何探测供应商能力。
- [x] 后续维护者能知道为什么不对 chat completions 包装线路默认启用。

## 18. 交付验收总表

### 单主题生成

- [x] 1x 行为保持不变。
- [x] 2x records 数量正确。
- [x] 3x records 数量正确。
- [x] 4x records 数量正确。
- [x] multi-n 足量返回时，同组只有一次上游图片生成请求。
- [x] multi-n 返回不足时，缺失候选通过 fallback 补齐。
- [x] multi-n 上游失败时，probe 模式不直接让整组失败。
- [x] 每张候选图都有独立状态。
- [x] 每张候选图都有独立下载地址。
- [x] 每张候选图都有独立 `costCredits`。

### 批量生成

- [x] 1x 批量行为保持不变。
- [x] 每主题 2x records 数量正确。
- [x] 每主题 3x records 数量正确。
- [x] 每主题 4x records 数量正确。
- [x] multi-n 足量返回时，上游请求数约等于主题数。
- [x] 某个主题组 fallback 不影响其他主题组。
- [x] 批次统计按图片数量正确更新。
- [x] 批量导出仍按已选图工作。

### 数据和计费

- [x] `variantGroupNo` 正确。
- [x] `variantIndex` 正确。
- [x] `variantCount` 正确。
- [x] `variantTotalCostCredits` 正确。
- [x] 同组 records 的 `costCredits` 总和等于组总价。
- [x] 成功不退款。
- [x] 失败按对应 record 退款。
- [x] 不重复扣费。
- [x] 不重复退款。

### 运维

- [x] 默认配置不会启用当前不稳定的 multi-n。
- [x] 可以按环境开启 `probe`。
- [x] 可以一键关闭回滚。
- [x] 日志能定位 request id。
- [x] 日志能看到 requested 和 returned 数量。
- [x] 日志不会泄露密钥。
- [x] 日志不会输出 base64 图片正文。

## 19. 不纳入本 checklist 的事项

- [x] 不记录最终自动化测试是否通过。
- [x] 不记录 staging 实测是否通过。
- [x] 不记录生产灰度结果。
- [x] 不要求在本文件里粘贴真实上游响应。
- [x] 不要求在本文件里粘贴 base64 图片。
- [x] 不要求在本文件里保存 API key、请求 header 或完整 payload。
