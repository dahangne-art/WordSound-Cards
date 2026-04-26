# 批量生成多候选图片落地 Checklist

本 checklist 基于 `docs/batch-multi-variant-generation-workflow-plan.md`，用于推进代码实现和产品验收。

范围只覆盖：

- 代码层面的接口、数据、状态、页面、历史、下载改造。
- 验收层面的用户体验、历史回看、扣费退款、兼容行为。

不包含最终测试命令或最终测试执行步骤。

## 0. 范围确认

- [x] 明确批量多候选是“多个主题，每个主题多张候选图”。
- [x] 不把批量多候选叫成“单图候选组”。
- [x] 不把同一主题下的候选图误叫成多个主题。
- [x] 单张生成的 `variantCount` 和批量生成的每主题候选数彼此独立。
- [x] 批量多候选最多支持每主题 `4x`。
- [x] `4x` 使用 7 折。
- [x] 批量历史仍进入“按批次”tab。
- [x] 批量内主题组不散落到“按候选图组”tab。
- [x] 旧批量生成 `1x` 行为保持兼容。

## 1. 共享规则和限制

### 代码层面

- [x] 复用共享多候选配置 `GENERATION_VARIANT_OPTIONS`。
- [x] 复用 `GenerationVariantCount` 类型。
- [x] 复用 `toGenerationVariantCount` 归一化输入。
- [x] 复用 `getGenerationVariantTotalCost(provider, count)` 计算单主题多候选总价。
- [x] 复用 `getGenerationVariantUnitCosts(provider, count)` 计算单主题候选图分摊 cost。
- [x] 新增批量总候选图上限常量，例如 `BATCH_MAX_TOTAL_VARIANTS = 40`。
- [x] 新增根据候选数计算主题上限的函数，例如 `getBatchMaxTopicsForVariantCount(count)`。
- [x] `1x` 时最多 20 个主题。
- [x] `2x` 时最多 20 个主题。
- [x] `3x` 时最多 13 个主题。
- [x] `4x` 时最多 10 个主题。
- [x] 前端和后端使用同一套上限规则。
- [x] 不在前端和后端分别硬编码不同的折扣公式。

### 验收层面

- [x] 用户选择 `1x` 时，批量主题上限仍为 20。
- [x] 用户选择 `3x` 时，超过 13 个主题会被拦截。
- [x] 用户选择 `4x` 时，超过 10 个主题会被拦截。
- [x] 用户能看到“当前选择 Nx，一次最多支持 X 个主题”的说明。
- [x] 主题数乘以候选数不会超过 40 张。

## 2. 批量生成前端状态

### 代码层面

- [x] 在 `components/workbench.tsx` 新增 `batchVariantCount` state。
- [x] `batchVariantCount` 默认值为 `1`。
- [x] `batchVariantCount` 类型为 `GenerationVariantCount`。
- [x] 单张生成继续使用 `variantCount`。
- [x] 批量生成使用 `batchVariantCount`。
- [x] 单张 tab 和批量 tab 切换时，两套数量 state 不互相覆盖。
- [x] 批量草稿保存 `batchVariantCount`。
- [x] 批量草稿恢复 `batchVariantCount`。
- [x] 旧草稿缺少 `batchVariantCount` 时 fallback 为 `1`。
- [x] 批量生成提交时带上 `variantCount: batchVariantCount`。

### 验收层面

- [x] 进入批量 tab 默认显示每主题 `1x`。
- [x] 单张 tab 选择 `3x` 后切到批量 tab，批量仍保持自己的选择。
- [x] 批量 tab 选择 `4x` 后切回单张 tab，单张选择不被覆盖。
- [x] 页面刷新后能恢复批量每主题候选数。

## 3. 批量候选数控件

### 代码层面

- [x] 批量 tab 显示每主题候选数控件。
- [x] 控件展示 `1x / 2x / 3x / 4x`。
- [x] 控件文案明确是“每主题”。
- [x] 下拉项展示折扣。
- [x] 下拉项展示单主题本次 credits。
- [x] 触发器展示类似 `每主题 3x`。
- [x] tooltip 展示“每个主题并行生成 N 张候选图”。
- [x] tooltip 展示单主题原价、折扣、折后价。
- [x] 控件 hover 和选中态不使用难读颜色。
- [x] 控件不显示会和文字重叠的默认对勾。
- [x] 移动端 tooltip 不横向溢出。
- [x] 批量控件 disabled 时不能展开。

### 验收层面

- [x] 用户能理解 `3x` 是每个主题生成 3 张，不是整个批次生成 3 张。
- [x] 选中项文字清晰可读。
- [x] 鼠标 hover 不出现突兀绿色。
- [x] 下拉项没有对勾和价格文字重叠。
- [x] 移动端能完整阅读 tooltip。

## 4. 批量输入数量和价格提示

### 代码层面

- [x] 根据 `batchVariantCount` 计算当前主题上限。
- [x] `parseBatchTopics` 或批量输入校验能接受动态上限。
- [x] 输入主题数超过动态上限时返回明确错误。
- [x] 批量生成按钮 disabled 逻辑使用动态上限。
- [x] 批量总图数显示为 `主题数 * batchVariantCount`。
- [x] 批量总价显示为所有主题多候选总价之和。
- [x] 余额不足判断使用批量总价。
- [x] 余额说明展示主题数、每主题候选数、总图片数、总 credits。

### 验收层面

- [x] 输入 10 个主题选择 `4x` 时显示共 40 张图。
- [x] 输入 11 个主题选择 `4x` 时不能提交。
- [x] 输入 13 个主题选择 `3x` 时可以提交。
- [x] 输入 14 个主题选择 `3x` 时不能提交。
- [x] 余额不足时按多候选总价拦截。
- [x] 用户能在生成前看到准确的总 credits。

## 5. 批量确认弹框

### 代码层面

- [x] `BatchGenerationRequest` 增加 `variantCount`。
- [x] `pendingBatchRequest` 保存 `variantCount`。
- [x] `variantCount = 1` 时沿用原批量说明。
- [x] `variantCount > 1` 时显示多候选批量说明。
- [x] 弹框标题显示批量主题数量。
- [x] 弹框描述显示每主题候选数。
- [x] 弹框描述显示总图片数。
- [x] 弹框描述显示总 credits。
- [x] 弹框描述显示折扣文案。
- [x] 弹框描述说明失败候选图会按分摊 credits 退回。
- [x] 确认按钮仍为 `开始生成`。

### 验收层面

- [x] 10 个主题选择 `3x` 时，弹框显示“10 个主题、每个主题 3 张、共 30 张”。
- [x] 弹框 credits 与页面余额说明一致。
- [x] 用户能理解这是每个主题并行生成多个候选图。
- [x] 取消弹框不会创建批次。

## 6. 批量创建 API

### 代码层面

- [x] `POST /api/generation-batches` schema 增加 `variantCount`。
- [x] `variantCount` 默认值为 `1`。
- [x] `variantCount` 只允许 `1-4`。
- [x] API 校验 `items.length * variantCount <= BATCH_MAX_TOTAL_VARIANTS`。
- [x] API 对 `topics` 和 `items` 两种输入都校验总候选图数量。
- [x] API 把 `variantCount` 传给 `createGenerationBatch`。
- [x] 参数非法时返回统一错误文案。
- [x] 超过动态主题上限时返回明确错误文案。

### 验收层面

- [x] 不传 `variantCount` 的旧请求仍按 `1x` 创建。
- [x] 传 `variantCount = 4` 可创建批量多候选。
- [x] 传 `variantCount = 5` 被拒绝。
- [x] 超过 40 张总候选图被拒绝。
- [x] API 错误文案能让前端直接展示。

## 7. 批量创建后端记录

### 代码层面

- [x] `createGenerationBatch` input 增加 `variantCount`。
- [x] `createGenerationBatch` 内部归一化 `variantCount`。
- [x] 总价按每个主题的多候选总价累加。
- [x] 钱包余额判断使用批量总价。
- [x] `generation_batches.totalCount` 保存总候选图数量。
- [x] `generation_batches.totalCostCredits` 保存批量总价。
- [x] `generation_batches.inputPayload.variantCount` 保存每主题候选数。
- [x] `generation_batches.inputPayload.topicCount` 保存主题数。
- [x] `generation_batches.inputPayload.totalVariantCount` 保存总候选图数。
- [x] 每个主题创建一个稳定的 `variantGroupNo`。
- [x] 每个主题创建 `variantCount` 条 `generation_records`。
- [x] 同一主题下多条记录使用同一个 `batchIndex`。
- [x] 同一主题下多条记录使用同一个 `variantGroupNo`。
- [x] 每条记录写入 `variantIndex`。
- [x] 每条记录写入 `variantCount`。
- [x] 每条记录写入 `variantTotalCostCredits`。
- [x] 每条记录写入独立 `costCredits`。
- [x] 分摊 cost 总和等于该主题总价。
- [x] requestId 包含批次序号和候选序号。
- [x] requestId 长度不超过数据库限制。
- [x] 钱包扣费按每条候选记录分摊 cost 执行。
- [x] 任意记录插入或扣费失败时，整个 transaction 回滚。

### 验收层面

- [x] `2 个主题 * 3x` 创建 6 条 generation records。
- [x] 第 1 个主题的 3 条记录 `batchIndex` 都是 1。
- [x] 第 2 个主题的 3 条记录 `batchIndex` 都是 2。
- [x] 同主题候选图的 `variantIndex` 为 1、2、3。
- [x] 同主题候选图的 `variantCount` 都是 3。
- [x] 批次总价等于 6 条记录 cost 之和。
- [x] 同一 requestId 重试不会重复扣费。

## 8. 批量处理和退款

### 代码层面

- [x] `processGenerationBatch` 能处理同一批次下的多候选记录。
- [x] 批量处理按 generation record 维度进入队列。
- [x] 后端并发不因为 `variantCount` 自动放大。
- [x] 默认并发保持在 2-3 或沿用现有配置。
- [x] 单条候选图成功后只更新该 record。
- [x] 单条候选图失败后只退该 record 的 `costCredits`。
- [x] 失败退款 remark 能显示批次、主题序号、候选序号。
- [x] 一张候选图失败不影响同主题其他候选图继续生成。
- [x] 一个主题失败不影响其他主题继续生成。
- [x] `refreshGenerationBatchStats` 统计总候选图维度的 queued / processing / success / failed。
- [x] stale 超时处理按单条候选图退款。

### 验收层面

- [x] 同一主题 3 张候选图可以出现部分成功、部分失败。
- [x] 部分失败时成功候选图仍可查看。
- [x] 失败候选图有独立退款流水。
- [x] 多张失败的退款总额等于失败记录 cost 之和。
- [x] 全部失败的主题会退回该主题全部候选 cost。
- [x] 批次状态能正确变成 success、failed 或 partial_success。

## 9. Batch payload 和类型

### 代码层面

- [x] `types/generator.ts` 新增 `GenerationBatchTopicGroupPayload`。
- [x] `GenerationBatchTopicGroupPayload` 包含 `batchIndex`。
- [x] `GenerationBatchTopicGroupPayload` 包含 `topic`。
- [x] `GenerationBatchTopicGroupPayload` 包含 `variantGroupNo`。
- [x] `GenerationBatchTopicGroupPayload` 包含 `variantCount`。
- [x] `GenerationBatchTopicGroupPayload` 包含 `selectedGenerationNo`。
- [x] `GenerationBatchTopicGroupPayload` 包含成功、失败、处理中、排队数量。
- [x] `GenerationBatchTopicGroupPayload` 包含总 cost 和退款 cost。
- [x] `GenerationBatchTopicGroupPayload.items` 使用候选图 payload。
- [x] `GenerationBatchPayload` 增加 `topicCount`。
- [x] `GenerationBatchPayload` 增加 `variantCount`。
- [x] `GenerationBatchPayload` 增加 `totalVariantCount`。
- [x] `GenerationBatchPayload` 增加 `availableTopicCount`。
- [x] `GenerationBatchPayload` 增加 `unavailableTopicCount`。
- [x] `GenerationBatchPayload` 增加 `selectedImageCount`。
- [x] `GenerationBatchPayload` 增加 `topicGroups`。
- [x] 新增字段使用 optional 或 fallback，兼容旧 payload。

### 验收层面

- [x] 新批量详情 payload 包含 `topicGroups`。
- [x] 旧批量详情 payload 不会让前端报错。
- [x] `variantCount = 1` 的批量也能被包装成 topicGroups。

## 10. 批量序列化 topicGroups

### 代码层面

- [x] `serializeBatch` 保留现有 `items` 平铺数组。
- [x] `serializeBatch` 新增 `topicGroups`。
- [x] topicGroups 按 `batchIndex` 分组。
- [x] 每个 topicGroup 内按 `variantIndex` 排序。
- [x] 旧数据缺少 `variantIndex` 时 fallback 为 1。
- [x] 旧数据缺少 `variantCount` 时 fallback 为 1。
- [x] 旧数据缺少 `variantGroupNo` 时生成稳定 fallback。
- [x] topicGroup status 根据组内候选状态计算。
- [x] topicGroup `totalCostCredits` 使用 `variantTotalCostCredits` 或 items cost 总和。
- [x] topicGroup `refundedCredits` 按 failed items cost 累加。
- [x] batch `availableTopicCount` 统计至少有 1 张成功图的主题。
- [x] batch `unavailableTopicCount` 统计全部失败的主题。
- [x] batch `selectedImageCount` 统计已有选中图的主题。
- [x] batch `updatedAt` 继续取所有 items 中最新时间。

### 验收层面

- [x] `2 个主题 * 3x` 返回 2 个 topicGroups。
- [x] 每个 topicGroup 内有 3 个 items。
- [x] topicGroups 顺序按主题输入顺序稳定。
- [x] 主题组成功/失败统计正确。
- [x] 批次可用主题数正确。

## 11. 批量结果面板

### 代码层面

- [x] `BatchResultPanel` 识别 `batch.topicGroups`。
- [x] 有 topicGroups 时渲染主题组 UI。
- [x] 没有 topicGroups 时 fallback 到当前平铺 `BatchGenerationCard`。
- [x] 顶部显示主题数。
- [x] 顶部显示每主题候选数。
- [x] 顶部显示总候选图数。
- [x] 顶部显示可用主题数。
- [x] 顶部显示图片维度成功、失败、生成中数量。
- [x] 顶部显示总 credits 和已退回 credits。
- [x] 进度条按总候选图终态进度计算。
- [x] 筛选支持全部、可用、无可用、失败候选。
- [x] 下载按钮文案区分已选图和全部候选。

### 验收层面

- [x] 批量结果页不把 30 张候选图直接全部平铺。
- [x] 用户能一眼看到批次有多少个主题。
- [x] 用户能一眼看到每个主题几张候选图。
- [x] 用户能一眼看到几个主题已经可用。
- [x] 旧批量记录仍能用旧卡片展示。

## 12. 主题组候选图卡片

### 代码层面

- [x] 新增 `BatchTopicVariantCard` 或等价组件。
- [x] 组件 props 包含 topicGroup。
- [x] 组件 props 包含 watermarkVersion。
- [x] 组件 props 包含 selectedGenerationNo。
- [x] 组件 props 包含 onSelect。
- [x] 组件 props 包含 onDownloadSelected。
- [x] 组件 props 包含 onQualityFeedback。
- [x] 主题组卡片显示 batchIndex。
- [x] 主题组卡片显示 topic。
- [x] 主题组卡片显示 `Nx 候选图`。
- [x] 主题组卡片显示成功/失败数量。
- [x] 主题组卡片显示退款说明。
- [x] 有成功图时显示当前选中大图。
- [x] 没有成功图但处理中时显示 loading 占位。
- [x] 全部失败时显示无可用图状态。
- [x] 候选缩略图固定尺寸。
- [x] 成功缩略图可点击。
- [x] 处理中缩略图不可切换。
- [x] 失败缩略图不可切换但保留位置。
- [x] 当前选中候选图有明显边框。
- [x] 用户手动选择后不会被后续成功图自动抢走。

### 验收层面

- [x] 每个主题都作为独立卡片展示。
- [x] 第一张成功后该主题大图立即显示。
- [x] 用户可在同一主题内切换候选图。
- [x] 失败候选图不会消失。
- [x] 全部失败的主题能明确看到失败状态和退款说明。
- [x] 移动端主题卡片不横向撑破页面。

## 13. 保存每主题已选图

### 代码层面

- [x] 在 `generation_batches.inputPayload.selectedVariants` 保存选择。
- [x] selectedVariants 使用 `batchIndex -> generationNo` 映射。
- [x] 新增 `PATCH /api/generation-batches/[batchNo]/selected-variants`。
- [x] PATCH body 包含 `batchIndex`。
- [x] PATCH body 包含 `generationNo`。
- [x] PATCH 校验用户拥有该 batch。
- [x] PATCH 校验 generationNo 属于该 batch。
- [x] PATCH 校验 generationNo 属于该 batchIndex。
- [x] PATCH 校验 generationNo 对应记录状态为 success。
- [x] PATCH 更新 inputPayload 时保留原有字段。
- [x] PATCH 返回更新后的 batch payload。
- [x] `serializeBatch` 读取 selectedVariants。
- [x] topicGroup 写入 `selectedGenerationNo`。
- [x] 前端点击成功候选图时调用 PATCH。
- [x] PATCH 失败时不破坏本地 UI。

### 验收层面

- [x] 用户在工作台选择某主题第 2 张后，刷新详情仍显示第 2 张。
- [x] 用户在历史详情选择某主题第 3 张后，再打开仍显示第 3 张。
- [x] 失败候选图不能被保存为已选图。
- [x] 其它主题的已选图不会被覆盖。
- [x] 旧批量没有 selectedVariants 时默认选择第一张成功图。

## 14. 工作台批量结果选择状态

### 代码层面

- [x] 前端维护每个 topicGroup 的当前 selectedGenerationNo。
- [x] 初始 selectedGenerationNo 来自后端 payload。
- [x] 没有后端选择时使用默认选择规则。
- [x] 用户点击成功候选图后立即更新本地选择。
- [x] 用户点击成功候选图后异步保存后端选择。
- [x] 轮询刷新 batch 时保留用户本地已触摸选择。
- [x] 后端返回已保存选择后同步本地状态。
- [x] 新候选图成功时，如果用户没手动选过，可以自动选择第一张成功图。
- [x] 新候选图成功时，如果用户已手动选择，不自动切换。

### 验收层面

- [x] 生成中第一张成功图会成为当前选中图。
- [x] 用户手动选择后，不被后续成功图抢走。
- [x] 轮询刷新不会闪回第一张。
- [x] 切到历史页后能看到同样选择。

## 15. 历史批次列表

### 代码层面

- [x] `app/dashboard/history/page.tsx` 批次列表展示规模信息。
- [x] 规模信息包含主题数。
- [x] 规模信息包含每主题候选数。
- [x] 规模信息包含总候选图数。
- [x] 列表展示可用主题数。
- [x] 列表展示图片成功数。
- [x] 列表展示图片失败数。
- [x] 列表展示生成中数量或排队数量。
- [x] 列表展示总消耗 credits。
- [x] 列表展示已退回 credits。
- [x] 操作列保留查看。
- [x] 操作列可增加下载已选 ZIP。
- [x] 移动端合并展示关键信息。

### 验收层面

- [x] 批次列表能看出这是每主题 `3x`。
- [x] 批次列表能看出一共有多少张候选图。
- [x] 批次列表能看出多少主题可用。
- [x] 批次列表不会只显示一个让人误解的总数。
- [x] 旧批量记录列表显示不退化。

## 16. 历史批次详情

### 代码层面

- [x] 批次详情继续复用 `BatchResultPanel`。
- [x] 批次详情按 topicGroups 展示主题组。
- [x] 批次详情显示每主题候选数。
- [x] 批次详情显示可用主题数。
- [x] 批次详情显示已选主题数。
- [x] 批次详情支持切换候选图。
- [x] 批次详情切换候选图后保存选择。
- [x] 批次详情支持下载当前主题已选图。
- [x] 批次详情支持下载已选图 ZIP。
- [x] 批次详情支持下载全部候选 ZIP。
- [x] 批次详情处理中时可手动刷新。

### 验收层面

- [x] 历史中打开批量多候选批次后，按主题分组展示。
- [x] 每个主题里能切换候选图。
- [x] 历史中切换选择后能被保存。
- [x] 再次打开历史详情能恢复已选图。
- [x] 失败候选图在历史里仍保留。

## 17. ZIP 下载模式

### 代码层面

- [x] 批量导出 API 支持 export mode。
- [x] mode 支持 `selected`。
- [x] mode 支持 `all_success`。
- [x] 不传 mode 时保留兼容行为或默认 `selected`。
- [x] `selected` 模式每个主题最多导出一张。
- [x] `selected` 模式优先导出 selectedGenerationNo。
- [x] 没有 selectedGenerationNo 时导出第一张成功图。
- [x] 无成功图主题在 selected 模式中跳过。
- [x] `all_success` 模式导出所有成功候选图。
- [x] ZIP 文件名在 selected 模式包含主题序号和 topic。
- [x] ZIP 文件名在 all_success 模式包含主题序号、候选序号和 topic。
- [x] 导出记录能区分 mode。
- [x] 前端主按钮调用 selected mode。
- [x] 前端次按钮调用 all_success mode。

### 验收层面

- [x] `下载已选图 ZIP` 每个可用主题只下载一张。
- [x] 未手动选择时，下载第一张成功图。
- [x] 手动选择第 2 张后，ZIP 下载第 2 张。
- [x] 无可用主题不会出现在 selected ZIP 中。
- [x] `下载全部候选 ZIP` 包含所有成功候选图。
- [x] ZIP 内文件名能区分候选序号。

## 18. 下载按钮和文案

### 代码层面

- [x] 批量结果主按钮文案为 `下载已选图 ZIP`。
- [x] 批量结果次按钮文案为 `下载全部候选 ZIP`。
- [x] 没有可用主题时禁用 `下载已选图 ZIP`。
- [x] 没有成功候选图时禁用 `下载全部候选 ZIP`。
- [x] 文案显示将下载多少个主题的已选图。
- [x] 有无可用主题时提示不会下载这些主题。
- [x] 导出处理中显示 `打包中`。
- [x] 导出成功后提供下载链接。

### 验收层面

- [x] 用户能理解主下载是每个主题一张。
- [x] 用户能理解全部候选下载会包含多张备选。
- [x] 部分主题失败时，下载提示不误导。
- [x] 按钮 disabled 状态合理。

## 19. 失败重试

### 代码层面

- [x] 第一版可保留现有 `重试失败项` 行为。
- [x] 多候选失败重试时能处理同批次下多个 failed records。
- [x] 重试时重新扣对应 failed record 的 cost。
- [x] 重试后 failed record 状态变为 queued。
- [x] 重试后批次状态回到 processing 或 queued。
- [x] 重试后 topicGroups 状态同步更新。
- [x] 退款和重新扣费流水可追踪。
- [x] 后续预留 `retry_unavailable_topics` 模式。
- [x] 后续预留 `retry_failed_variants` 模式。

### 验收层面

- [x] 批次中某些候选失败后可重试。
- [x] 重试不会影响已经成功的候选图。
- [x] 重试不会清空用户已选图。
- [x] 重新扣费金额等于重试候选图 cost。
- [x] 余额不足时不能重试。

## 20. 管理后台识别

### 代码层面

- [x] 管理后台批量列表能看到主题数。
- [x] 管理后台批量列表能看到每主题候选数。
- [x] 管理后台批量列表能看到总候选图数。
- [x] 管理后台批量列表能看到可用主题数。
- [x] 管理后台生成记录能显示 batchIndex。
- [x] 管理后台生成记录能显示 variantIndex / variantCount。
- [x] 管理后台生成记录能显示 variantGroupNo。
- [x] 管理后台生成记录能显示单张 cost。
- [x] 管理后台生成记录能显示主题组总 cost。
- [x] 搜索 generationNo 仍能定位单张候选图。
- [x] 搜索 batchNo 仍能定位批次。
- [x] 搜索 groupNo 能定位主题组。

### 验收层面

- [x] 管理员不会把 `10 个主题 * 4x` 误认为用户提交了 40 次独立任务。
- [x] 管理员能看出某条记录是第几个主题的第几张候选图。
- [x] 管理员能追踪失败候选图退款。
- [x] 管理员能追踪批次总体成功率和可用主题率。

## 21. 兼容旧批量数据

### 代码层面

- [x] 旧批量记录缺少 `variantCount` 时当作 1。
- [x] 旧 generation record 缺少 `variantIndex` 时当作 1。
- [x] 旧 generation record 缺少 `variantGroupNo` 时使用 fallback。
- [x] 旧 generation record 缺少 `variantTotalCostCredits` 时使用 cost 或组内 cost 总和。
- [x] 旧 batch 缺少 `selectedVariants` 时默认第一张成功图。
- [x] UI 没有 topicGroups 时 fallback 平铺。
- [x] ZIP 导出对旧数据仍可用。
- [x] 历史详情对旧批次仍可打开。

### 验收层面

- [x] 旧批量历史列表可正常显示。
- [x] 旧批量详情可正常打开。
- [x] 旧批量下载不报错。
- [x] 旧批量不会显示错误的 `0x` 或空候选数量。

## 22. 文案一致性

### 代码层面

- [x] 批量场景统一使用“主题”。
- [x] 多候选场景统一使用“候选图”。
- [x] 批量多候选使用“每个主题 N 张候选图”。
- [x] 不把批量多候选写成“批量 N 张候选图”。
- [x] 不把每主题候选图写成“多个任务”。
- [x] 下载主按钮使用“已选图”。
- [x] 全部候选下载使用“全部候选”。
- [x] 退款文案统一使用“已退回 credits”。
- [x] 可用主题文案统一表示“至少有一张成功图”。

### 验收层面

- [x] 用户能理解批量是多个主题。
- [x] 用户能理解每个主题内部有多个候选图。
- [x] 用户能理解下载已选图 ZIP 和下载全部候选 ZIP 的区别。
- [x] 用户能理解失败候选图会退款。

## 23. 移动端和布局

### 代码层面

- [x] 批量候选数控件在窄屏不溢出。
- [x] 批量输入区控制项可换行但不重叠。
- [x] 主题组卡片在移动端单列展示。
- [x] 候选缩略图条横向滚动。
- [x] 缩略图固定宽度。
- [x] 大图区域保持稳定 aspect ratio。
- [x] 长 topic 自动换行或截断。
- [x] 状态文案不遮挡图片。
- [x] 下载按钮在窄屏可换行。
- [x] 批次历史表格移动端关键信息不丢失。

### 验收层面

- [x] iPhone 宽度下可以选择每主题 `1x-4x`。
- [x] iPhone 宽度下能查看主题组候选图。
- [x] 缩略图横向滑动顺畅。
- [x] 长主题不会撑爆卡片。
- [x] 下载按钮不挤压成难读状态。

## 24. 最小可交付清单

这部分用于第一版快速推进。

- [x] 批量 tab 可选择每主题 `1x-4x`。
- [x] 前端动态限制主题数量。
- [x] API 支持 `variantCount`。
- [x] 后端创建 `主题数 * 候选数` 条记录。
- [x] 后端正确扣费。
- [x] 后端失败按单条候选图退款。
- [x] 批量详情返回 `topicGroups`。
- [x] 工作台批量结果按主题组展示。
- [x] 历史批次详情按主题组展示。
- [x] 下载全部成功候选图可用。
- [x] 旧批量 `1x` 不受影响。

## 25. 正式体验清单

这部分用于从可用升级到完整产品体验。

- [x] 保存每个主题已选图。
- [x] 工作台刷新后恢复已选图。
- [x] 历史详情恢复已选图。
- [x] 历史详情切换候选图后保存。
- [x] 下载已选图 ZIP。
- [x] 下载全部候选 ZIP。
- [x] 批次列表显示可用主题数。
- [x] 批次列表显示每主题候选数。
- [x] 批次列表显示总候选图数。
- [x] 重试无可用主题。
- [x] 补齐失败候选。
- [x] 管理后台识别批量多候选。

## 26. 暂不做事项

- [x] 第一版不新增复杂选择表，先用 `generation_batches.inputPayload.selectedVariants`。
- [x] 第一版不把批量主题组塞入“按候选图组”历史 tab。
- [x] 第一版不默认平铺所有候选图。
- [x] 第一版不自动为每个主题生成排序推荐。
- [x] 第一版不做候选图拖拽排序。
- [x] 第一版不做跨主题批量手动挑选模式。
- [x] 第一版不改质量反馈的 5 次免费重生成规则。
