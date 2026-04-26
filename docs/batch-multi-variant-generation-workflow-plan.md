# 批量生成多候选图片体验推进方案

## 目标

把当前“批量多个主题，每个主题生成 1 张图”的能力，升级为“批量多个主题，每个主题可并行生成 1-4 张候选图，并让用户在每个主题里挑选最好的一张”。

这个功能有两层含义，必须一直区分清楚：

- **批量生成**：一次输入多个主题。
- **多候选生成**：同一个主题下生成多张候选图。

最终用户应该感受到：

- 我在批量生成里可以选择“每个主题生成 1x / 2x / 3x / 4x 候选图”。
- 我能清楚看到本次会生成多少个主题、多少张图片、消耗多少 credits。
- 每个主题下的候选图是独立生成的，第一张成功后就能先看。
- 历史记录里按“批次”找回，不会把几十张候选图散成一堆看不懂的单图记录。
- 点开批次后，我能按主题逐个查看和切换候选图。
- 下载 ZIP 时，默认下载每个主题“已选中的最好一张”，而不是把所有候选图都混在一起。

## 产品定义

### 术语

| 名称 | 含义 |
| --- | --- |
| 批次 | 一次批量生成提交产生的整体任务。 |
| 主题 | 批次中的一条输入，例如“机场候机厅”。 |
| 主题组 | 批次里某一个主题对应的候选图集合。 |
| 候选图 | 同一个主题下并行生成的一张备选图片。 |
| 当前候选图 | 用户正在某个主题组里查看或选中的候选图。 |
| 已选图 | 用户为某个主题最终选择的候选图，用于默认下载和历史恢复。 |
| 可用主题 | 至少有 1 张候选图成功的主题。 |
| 无可用主题 | 该主题下所有候选图都失败。 |

### 数量和折扣

沿用单张多候选的共享定价规则。

| 每主题候选数 | 展示 | 折扣 | 单主题成本，基础 8 credits/张 |
| --- | --- | --- | --- |
| 1 张 | `1x` | 原价 | 8 credits |
| 2 张 | `2x` | 9 折 | ceil(8 * 2 * 0.9) = 15 credits |
| 3 张 | `3x` | 8 折 | ceil(8 * 3 * 0.8) = 20 credits |
| 4 张 | `4x` | 7 折 | ceil(8 * 4 * 0.7) = 23 credits |

批量总价：

```text
批量总价 = 主题数 * 单主题多候选总价
```

示例：

```text
10 个主题，每个主题 3x 候选：
单主题成本 = ceil(8 * 3 * 0.8) = 20 credits
批量总成本 = 10 * 20 = 200 credits
总图片数 = 10 * 3 = 30 张
```

退款规则：

- 先按主题计算总价，再分摊到该主题的每张候选图。
- 某张候选图失败，只退回该候选图自己的 `costCredits`。
- 不按折扣公式重新反推退款。
- 一个主题部分失败时，只退失败候选图；成功候选图仍可用。
- 一个主题全部失败时，退回该主题全部候选图的分摊费用。

## 推荐限制

当前批量上限是 20 个主题。如果每个主题 4 张，则单次可能创建 80 张图，等待时间和上游压力都偏高。

建议第一版增加总候选图上限：

```text
单次批量总候选图最多 40 张
```

由此得到动态主题上限：

| 每主题候选数 | 单次最多主题 | 最多图片数 |
| --- | --- | --- |
| 1x | 20 个主题 | 20 张 |
| 2x | 20 个主题 | 40 张 |
| 3x | 13 个主题 | 39 张 |
| 4x | 10 个主题 | 40 张 |

前端要实时提示：

```text
当前选择 4x，每个主题生成 4 张候选图，一次最多 10 个主题。
```

后端也必须做同样校验，不能只依赖前端。

建议常量：

```ts
const BATCH_MAX_TOPICS = 20
const BATCH_MAX_TOTAL_VARIANTS = 40
```

## 总体架构

### 现在的批量结构

当前批量生成大致是：

```text
generation_batches
  batchNo
  totalCount = 主题数
  totalCostCredits = 主题数 * 单张成本

generation_records
  batchId
  batchIndex = 第几个主题
  topic
  costCredits = 单张成本
```

当前 UI 基本是：

```text
批次
  图片卡片 1
  图片卡片 2
  图片卡片 3
```

### 升级后的批量结构

升级后应该是：

```text
generation_batches
  batchNo
  topicCount = 主题数
  variantCount = 每主题候选数
  totalCount = 总候选图数量
  totalCostCredits = 所有主题的多候选总价

generation_records
  batchId
  batchIndex = 第几个主题
  variantGroupNo = 该主题组号
  variantIndex = 该主题下第几张候选图
  variantCount = 该主题总候选图数量
  variantTotalCostCredits = 该主题总价
  topic
  costCredits = 当前候选图分摊费用
```

升级后 UI 必须是：

```text
批次
  主题组 1：机场候机厅
    候选图 1
    候选图 2
    候选图 3

  主题组 2：厨房用具
    候选图 1
    候选图 2
    候选图 3
```

不要把所有候选图直接平铺成 30 张卡片。平铺虽然实现快，但用户体验会很差。

## 字段命名建议

### 前端 state

在 `components/workbench.tsx` 中增加独立 state：

```ts
const [batchVariantCount, setBatchVariantCount] =
  useState<GenerationVariantCount>(1)
```

不要复用单张生成的 `variantCount`。原因：

- 单张 tab 和批量 tab 的用户意图不同。
- 用户从单张切到批量时，不应该被单张的选择影响。
- 草稿恢复和确认弹框更清楚。

### API 请求字段

批量创建 API 建议使用：

```ts
variantCount?: GenerationVariantCount
```

含义：每个主题生成多少张候选图。

请求示例：

```json
{
  "items": [
    {
      "topic": "机场候机厅",
      "style": "scene",
      "provider": "gemini",
      "aspectRatio": "16:9"
    },
    {
      "topic": "厨房用具",
      "style": "scene",
      "provider": "gemini",
      "aspectRatio": "16:9"
    }
  ],
  "style": "scene",
  "provider": "gemini",
  "aspectRatio": "16:9",
  "variantCount": 3,
  "requestId": "...",
  "watermarkEnabled": false
}
```

内部文档和 UI 文案可以叫“每主题候选数”，但接口字段用 `variantCount`，和单张生成保持一致。

### Batch payload

`GenerationBatchPayload` 建议增加：

```ts
variantCount: number
topicCount: number
totalVariantCount: number
availableTopicCount: number
unavailableTopicCount: number
selectedImageCount: number
topicGroups: GenerationBatchTopicGroupPayload[]
```

新增类型：

```ts
export interface GenerationBatchTopicGroupPayload {
  id: string
  batchIndex: number
  topic: string
  style: CardStyle | string
  provider?: StoredImageProvider
  status: GenerationVariantGroupStatus
  variantGroupNo: string
  variantCount: number
  selectedGenerationNo?: string | null
  successCount: number
  failedCount: number
  processingCount: number
  queuedCount: number
  totalCostCredits: number
  refundedCredits: number
  items: GenerationVariantItemPayload[]
}
```

保留现有 `items` 平铺字段用于兼容旧 UI 和下载逻辑，但新 UI 优先读 `topicGroups`。

## 数据库和存储方案

### 第一版不新增表

第一版可以不新建表，直接复用已有字段：

- `generation_records.batch_id`
- `generation_records.batch_index`
- `generation_records.variant_group_no`
- `generation_records.variant_index`
- `generation_records.variant_count`
- `generation_records.variant_total_cost_credits`
- `generation_records.cost_credits`

`generation_batches.input_payload` 增加：

```json
{
  "variantCount": 3,
  "topicCount": 10,
  "totalVariantCount": 30,
  "selectedVariants": {
    "1": "GEN_xxx",
    "2": "GEN_yyy"
  }
}
```

其中 `selectedVariants` 的 key 建议先用 `batchIndex`，因为同一批次里 batchIndex 稳定。

### 未来可演进为显式字段

如果后面统计和运营需求变多，可以再加字段：

- `generation_batches.variant_count`
- `generation_batches.topic_count`
- `generation_batches.total_variant_count`
- `generation_batch_topic_selections`

但第一版不建议一开始就加新表，先用 `inputPayload.selectedVariants` 够用，改动更小。

## 后端创建流程

### `app/api/generation-batches/route.ts`

批量创建 schema 增加：

```ts
variantCount: z.coerce.number().int().min(1).max(4).optional().default(1)
```

校验：

- `variantCount` 只允许 1-4。
- `items.length * variantCount <= 40`。
- 余额按总价判断。

错误文案：

```text
当前选择 4x 候选图，一次最多支持 10 个主题
```

### `createGenerationBatch`

输入增加：

```ts
variantCount?: GenerationVariantCount
```

核心变化：

1. 归一化主题 items。
2. 归一化 `variantCount`，默认 1。
3. 校验总候选图数量。
4. 计算每个主题的多候选总价。
5. 计算批量总价。
6. 插入 `generation_batches`。
7. 对每个主题创建一个 `variantGroupNo`。
8. 对每个主题创建 N 条 `generation_records`。
9. 每条 record 写入 batch 字段和 variant 字段。
10. 每条 record 单独扣分摊 credits。

伪代码：

```ts
const variantCount = toGenerationVariantCount(input.variantCount)
const totalVariantCount = items.length * variantCount

if (totalVariantCount > BATCH_MAX_TOTAL_VARIANTS) {
  throw new Error(...)
}

const topicCosts = items.map((item) =>
  getGenerationVariantUnitCosts(item.provider, variantCount)
)

const totalCostCredits = items.reduce(
  (sum, item) =>
    sum + getGenerationVariantTotalCost(item.provider, variantCount),
  0,
)

for (const [topicIndex, batchItem] of items.entries()) {
  const batchIndex = topicIndex + 1
  const variantGroupNo = createGenerationVariantGroupNo()
  const costs = getGenerationVariantUnitCosts(batchItem.provider, variantCount)

  for (let variantOffset = 0; variantOffset < variantCount; variantOffset += 1) {
    const variantIndex = variantOffset + 1
    const requestId = `${input.requestId}-${batchIndexPadded}-${variantIndexPadded}`

    insert generation_record({
      batchId,
      batchIndex,
      variantGroupNo,
      variantIndex,
      variantCount,
      variantTotalCostCredits,
      costCredits: costs[variantOffset],
      ...
    })
  }
}
```

### requestId 规则

当前批量 requestId 是：

```text
{requestId}-{batchIndex}
```

多候选后建议：

```text
{requestId}-{batchIndex}-{variantIndex}
```

示例：

```text
abc123-01-01
abc123-01-02
abc123-01-03
abc123-02-01
abc123-02-02
abc123-02-03
```

后端要校验最终 requestId 长度不超过数据库限制。

### 幂等逻辑

批量幂等仍以 `generation_batches.requestId` 判断。

如果同一个 requestId 已存在：

- 返回已有 batch。
- 不重复创建 records。
- 不重复扣费。
- 如果已有 batch 不是终态，允许继续恢复处理。

### 处理并发

当前批量处理默认并发是 2。

多候选后，单次可能有 40 条 record。如果仍然只并发 2，会比较慢；如果直接并发 40，又容易触发上游限流。

建议第一版：

```text
默认并发仍为 2-3，不按 variantCount 放大。
```

理由：

- 多候选已经增加了任务数量。
- 上游图片生成慢且昂贵。
- 并发过高会放大失败率。

可配置：

```env
BATCH_PROCESSING_CONCURRENCY=3
```

后续如果上游稳定，再调高。

## 后端序列化和返回

### `serializeBatch`

现在 `serializeBatch` 返回 `items` 平铺数组。升级后要额外返回 `topicGroups`。

分组规则：

```text
group key = batchIndex
同一个 batchIndex 下按 variantIndex 排序
```

每个主题组统计：

- `successCount`
- `failedCount`
- `processingCount`
- `queuedCount`
- `totalCostCredits`
- `refundedCredits`
- `status`
- `selectedGenerationNo`

状态计算：

| 条件 | 主题组状态 |
| --- | --- |
| 全部 queued | queued |
| 有 queued / processing | processing |
| 全部 success | success |
| 全部 failed | failed |
| 有成功也有失败 | partial_success |

批次统计：

- `totalCount`：总候选图数量。
- `topicCount`：主题数量。
- `availableTopicCount`：至少一张成功图的主题数量。
- `unavailableTopicCount`：全部失败的主题数量。
- `selectedImageCount`：已有选中图的主题数量。

### 兼容策略

`variantCount = 1` 的批量：

- 每个 `topicGroup.items` 只有一条。
- UI 可以显示得和当前接近。
- 历史详情仍走新组件，这样未来维护更简单。

旧数据没有 variant 字段时：

- `variantCount` fallback 为 1。
- `variantIndex` fallback 为 1。
- `variantGroupNo` fallback 为 `generationNo` 或 `${batchNo}-${batchIndex}`。

## 保存每个主题的已选图

### 为什么必须保存

如果不保存，用户在批量结果页挑好了图，第二天进历史时又回到默认第一张成功图，会产生明显挫败感。

### 第一版保存位置

建议先存在 `generation_batches.inputPayload.selectedVariants`：

```json
{
  "selectedVariants": {
    "1": "GEN_001",
    "2": "GEN_008",
    "3": "GEN_011"
  }
}
```

含义：

```text
batchIndex -> selectedGenerationNo
```

### API

新增接口：

```text
PATCH /api/generation-batches/{batchNo}/selected-variants
```

请求：

```json
{
  "batchIndex": 2,
  "generationNo": "GEN_xxx"
}
```

校验：

- 用户必须拥有该 batch。
- `generationNo` 必须属于该 batch。
- `generationNo` 必须属于该 `batchIndex`。
- 只有成功图可以被选中。

响应：

```json
{
  "batch": { ... }
}
```

前端点击候选图后立即调用该接口。失败时可以保留本地选择，但给轻提示。

### 默认选择规则

如果没有保存过选择：

1. 选择第一张成功图。
2. 如果没有成功图，选择第一张 processing / queued。
3. 如果全失败，显示失败状态，不选大图。

## 工作台批量生成 UI

### 生成前

批量 tab 的控制区建议包含：

- 风格选择。
- 图片比例选择。
- 每主题候选图数量选择。
- 机构水印开关。
- 生成按钮。

控件文案：

```text
每主题 1x
每主题 2x
每主题 3x
每主题 4x
```

tooltip：

```text
每个主题并行生成 3 张候选图，原价 24 credits，8 折后每主题 20 credits。
```

批量输入下方提示：

```text
当前 10 个主题 · 每主题 3 张 · 共 30 张图 · 预计消耗 200 credits
```

超限时：

```text
当前选择 4x，每个主题生成 4 张候选图，一次最多 10 个主题。
```

### 确认弹框

`pendingBatchRequest` 增加 `variantCount`。

弹框标题：

```text
确认批量生成 10 个主题
```

弹框描述：

```text
本次会针对 10 个主题生成候选图，每个主题并行生成 3 张，共 30 张图片，消耗 200 credits（每主题 8 折）。第一张候选图成功后即可在对应主题中预览，失败候选图会按分摊 credits 自动退回。
```

如果 `variantCount = 1`：

```text
本次将生成 10 张图片，消耗 80 credits。图片会依次生成，页面会自动更新进度。部分图片失败时会自动退回对应 credits。
```

## 工作台批量结果 UI

### 顶部总览

批量结果顶部建议显示：

```text
批量生成中
10 个主题 · 每主题 3x 候选 · 共 30 张图
可用主题 6/10 · 图片完成 14/30 · 失败 2 · 已退回 13 credits
```

进度条仍按图片维度：

```text
(success + failed) / totalVariantCount
```

但旁边必须显示主题维度：

```text
可用主题 6/10
```

### 主题组卡片

每个主题组卡片结构：

```text
01 机场候机厅
3x 候选图 · 成功 2 / 失败 1 · 已选第 2 张

[当前大图预览]
[候选1] [候选2] [候选3]

下载已选图 | 图片有误
```

状态：

- 有成功图：显示当前选中图。
- 正在生成但还没成功：显示 loading 占位。
- 全部失败：显示整组失败和退款说明。
- 部分失败：失败缩略图保留位置。

点击行为：

- 点击成功候选图：切换当前选中图，并保存选择。
- 点击生成中候选图：不切换，提示“这张候选图还在生成中”。
- 点击失败候选图：不切换，提示失败原因和退款。

### 组件拆分

建议新建或调整：

```text
components/generation/batch-topic-variant-panel.tsx
components/generation/batch-topic-variant-card.tsx
components/generation/batch-topic-variant-thumb.tsx
```

也可以复用现有：

```text
GenerationVariantPanel
GenerationVariantThumb
```

但需要注意：

- 单张 `GenerationVariantPanel` 偏向“大图 + 缩略图”。
- 批量详情需要很多个主题组，不能每个都过大。
- 工作台结果页更适合紧凑的主题卡片。

推荐：

- 保留 `GenerationVariantPanel` 给单张详情和历史单图组。
- 新增 `BatchTopicVariantCard` 给批量主题组。
- `BatchTopicVariantCard` 内部复用 `GenerationVariantThumb`。

## 历史记录设计

历史是这个功能能不能闭环的关键。

### 历史 tab 保持不变

继续保留：

- `按候选图组`
- `按批次`

批量多候选只进入 `按批次`。

不要把批量内的主题组全部塞进 `按候选图组`，否则历史列表会爆炸，并且用户会分不清这是单次批量生成的一部分。

### 批次历史列表

当前批次列表列：

- 批次
- 状态
- 总数
- 成功
- 失败
- 创建时间
- 操作

升级后建议改成：

| 列 | 展示 |
| --- | --- |
| 批次 | 标题、批次号、模型、水印 |
| 规模 | `10 个主题 · 每主题 3x · 共 30 张图` |
| 可用主题 | `9 / 10` |
| 图片状态 | `成功 22 · 失败 4 · 生成中 4` |
| 消耗 | `-200 credits`、`退回 16` |
| 创建时间 | 时间 |
| 操作 | 查看、下载已选 ZIP |

移动端合并成两行：

```text
10 个主题 · 每主题 3x · 共 30 张图
可用主题 9/10 · 图片成功 22 / 失败 4
```

### 批次详情弹框

点开批次后：

```text
批次详情
10 个主题 · 每主题 3x 候选 · 共 30 张图
可用主题 9/10 · 已选 8/10

[下载已选图 ZIP] [下载全部成功候选图] [重试无可用主题]

主题组列表...
```

主题组列表和工作台结果页复用同一个组件。

### 历史里的选择恢复

批次详情打开时：

- 读取 `selectedGenerationNo`。
- 每个主题默认显示已选图。
- 如果已选图后来不可用，fallback 到第一张成功图。

用户在历史详情中切换候选图，也要保存选择。这样历史可以继续作为“整理结果”的工作台。

### 历史下载

历史批次详情中下载按钮建议：

1. `下载已选图 ZIP`
   - 每个可用主题只下载一张。
   - 如果某个主题没有成功图，不下载该主题。
   - ZIP 内文件名按主题序号命名。

2. `下载全部成功候选图`
   - 下载所有成功候选。
   - 文件名包含主题序号和候选序号。

文件名建议：

```text
01-01-机场候机厅.png
01-02-机场候机厅.png
02-01-厨房用具.png
```

已选图 ZIP：

```text
01-机场候机厅.png
02-厨房用具.png
```

## 下载和 ZIP 导出

### 当前 ZIP 导出

当前批量 ZIP 导出应该是按 completed items 打包。

多候选后需要支持导出模式。

建议 API：

```text
POST /api/generation-batches/{batchNo}/exports
```

body：

```json
{
  "mode": "selected"
}
```

可选值：

```ts
type BatchExportMode = "selected" | "all_success"
```

含义：

- `selected`：每个主题导出已选图，没选则第一张成功图。
- `all_success`：导出所有成功候选图。

`generation_batch_exports` 建议在 `inputPayload` 或新增字段中记录：

```json
{
  "mode": "selected"
}
```

第一版如果不想改表，可以把 mode 写进现有可用 JSON 字段；如果没有 JSON 字段，则文件名或处理逻辑里至少要带 mode。

### UI 文案

主按钮：

```text
下载已选图 ZIP
```

次按钮：

```text
下载全部候选 ZIP
```

空态：

```text
还没有可下载的已选图
```

部分主题无成功图：

```text
将打包下载 8 个主题的已选图，2 个主题暂无成功图。
```

## 失败重试策略

### 不建议只保留一个“重试失败项”

多候选后，失败有两类：

1. 某个主题部分失败，但已有成功候选图。
2. 某个主题全部失败，没有可用图。

这两种对用户的价值不同。

### 推荐按钮

第一优先级按钮：

```text
重试无可用主题
```

作用：

- 只重试那些全部失败的主题。
- 每个无可用主题按当前 `variantCount` 或失败数量重新生成。

第二优先级按钮：

```text
补齐失败候选
```

作用：

- 重试所有失败候选图。
- 适合用户想尽量凑齐每个主题 3/4 张候选。

第一版可以先做：

```text
重试失败候选
```

但后续最好拆开。

### 退款和重试扣费

当前失败项已经退款。

重试时：

- 对新生成的候选图重新扣费。
- 不复用旧失败记录的 cost 作为免费重试，除非这是质量反馈链路。
- 新记录应保留同一个 batchIndex 和 variantGroupNo，或创建新 variantGroupNo 并明确是 retry。

第一版更简单：

- 将失败 record 从 failed 改回 queued，并重新扣该 record 的 `costCredits`。
- 成功后仍归属于原主题组。

这和现有批量 retry 逻辑更接近。

## 管理后台

管理后台也要能看懂批量多候选，否则记录数量会突然增多。

最低要求：

- 批量列表显示：
  - 主题数。
  - 每主题候选数。
  - 总候选图数。
  - 成功图片数。
  - 可用主题数。

- 生成记录列表显示：
  - batchNo。
  - batchIndex。
  - variantIndex / variantCount。
  - variantGroupNo。
  - 单张 cost。
  - 所属主题总价。

推荐文案：

```text
批量多候选：第 03 个主题 · 候选 2/4
```

不要让管理员误以为这是用户手动提交了 40 次独立生成。

## 前端文件改造点

### `components/workbench.tsx`

新增：

- `batchVariantCount` state。
- 批量草稿保存和恢复 `batchVariantCount`。
- 批量创建时传 `variantCount: batchVariantCount`。
- 批量确认弹框显示主题数、每主题候选数、总图数、总价。
- 批量 tab 下显示 `VariantCountSelect` 或专门的 `BatchVariantCountSelect`。

注意：

- 单张 tab 用 `variantCount`。
- 批量 tab 用 `batchVariantCount`。
- 两者不要互相覆盖。

### `components/generation/use-batch-generation.ts`

修改：

- `DraftPayload` 增加 `batchVariantCount`。
- `createBatch` input 增加 `variantCount`。
- `isSameBatchPayload` 比较 `topicGroups` 或关键统计字段。
- 下载函数区分 selected/all_success。
- 新增保存选择的函数：

```ts
selectBatchTopicVariant(batchIndex, generationNo)
```

### `components/generation/batch-result-panel.tsx`

修改：

- 顶部展示主题维度统计。
- 如果 `batch.topicGroups` 存在，使用主题组 UI。
- 如果没有 `topicGroups`，fallback 到当前平铺 items，兼容旧数据。
- 下载按钮改成：
  - 下载已选图 ZIP
  - 下载全部候选 ZIP

### `components/generation/batch-generation-card.tsx`

保留给旧平铺 fallback。

新增：

```text
components/generation/batch-topic-variant-card.tsx
```

负责新主题组卡片。

### `components/generation/variant-count-select.tsx`

可以复用，但批量场景建议支持 props：

```ts
labelSuffix?: string
tooltipMode?: "single" | "batch"
```

或者新建：

```text
BatchVariantCountSelect
```

第一版建议复用 `VariantCountSelect`，但触发器文案改成：

```text
每主题 3x
```

避免用户误解为整个批次只生成 3 张。

## 后端文件改造点

### `app/api/generation-batches/route.ts`

增加 schema：

```ts
variantCount: z.coerce.number().int().min(1).max(4).optional().default(1)
```

传入 service。

### `src/server/services/generation-batch-service.ts`

重点改：

- `createGenerationBatch`。
- `serializeBatch`。
- `refreshGenerationBatchStats`。
- `retryFailedGenerationBatchItems`。
- ZIP export 数据来源。

建议新增 helper：

```ts
function getBatchVariantCount(input: unknown): GenerationVariantCount
function getBatchTopicLimit(variantCount: GenerationVariantCount): number
function buildBatchVariantRequestId(requestId, batchIndex, variantIndex): string
function groupBatchRecordsByTopic(items): GenerationBatchTopicGroupPayload[]
function getBatchSelectedVariants(batch): Record<string, string>
```

### `src/server/services/generation-batch-export-service.ts`

增加 export mode：

- `selected`
- `all_success`

处理 selected 时：

1. 读取 batch。
2. 读取 topicGroups。
3. 每个 topicGroup 找 selectedGenerationNo。
4. 没有 selected 时找第一张成功图。
5. 打包这些记录。

处理 all_success 时：

1. 读取所有 success records。
2. 文件名包含 batchIndex 和 variantIndex。

### 新 API

新增：

```text
app/api/generation-batches/[batchNo]/selected-variants/route.ts
```

方法：

```text
PATCH
```

body：

```json
{
  "batchIndex": 1,
  "generationNo": "GEN_xxx"
}
```

## 类型改造点

`types/generator.ts` 增加：

```ts
export interface GenerationBatchTopicGroupPayload {
  id: string
  batchIndex: number
  topic: string
  style: CardStyle | string
  provider?: StoredImageProvider
  status: GenerationVariantGroupStatus
  variantGroupNo: string
  variantCount: number
  selectedGenerationNo?: string | null
  successCount: number
  failedCount: number
  processingCount: number
  queuedCount: number
  totalCostCredits: number
  refundedCredits: number
  items: GenerationVariantItemPayload[]
}
```

`GenerationBatchPayload` 增加：

```ts
variantCount?: number
topicCount?: number
totalVariantCount?: number
availableTopicCount?: number
unavailableTopicCount?: number
selectedImageCount?: number
topicGroups?: GenerationBatchTopicGroupPayload[]
```

为了兼容旧 API，前端读取时都做 fallback。

## 历史页改造点

### `app/dashboard/history/page.tsx`

批次列表：

- 增加规模列。
- 增加可用主题列。
- 消耗列显示总扣费和退款。
- 操作列增加 `下载已选 ZIP`。

批次详情：

- 继续使用 `BatchResultPanel`。
- `BatchResultPanel` 内部根据 `topicGroups` 渲染新 UI。

### 历史统计文案

顶部可以从：

```text
候选图组 8 个 · 图片 20 条 · 批次 3 个
```

调整为：

```text
候选图组 8 个 · 单图 20 条 · 批次 3 个
```

批次 tab 内部显示：

```text
批次 3 个 · 批量主题 32 个 · 批量候选图 86 张
```

这个可以第二阶段再做，不阻塞第一版。

## 验收标准

### 生成前

- 批量 tab 可以选择每主题 `1x-4x`。
- 默认是 `1x`。
- 选择 `3x` 后，提示变成“每个主题 3 张候选图”。
- 总图数、总价实时变化。
- 选择 `4x` 时，最多只能输入 10 个主题。
- 余额不足按批量总价判断。

### 创建和处理

- `10 个主题 * 3x` 创建 30 条 generation records。
- 同一个主题的 3 条记录拥有同一个 `batchIndex`。
- 同一个主题的 3 条记录拥有同一个 `variantGroupNo`。
- `variantIndex` 为 1、2、3。
- 每条记录有独立 cost。
- 批次总价等于所有记录 cost 之和。
- 任意候选图失败只退该条 cost。

### 工作台结果

- 顶部显示主题数和总候选图数。
- 每个主题作为一个主题组展示。
- 每个主题内可切换候选图。
- 第一张成功候选图会自动显示。
- 用户手动选择后，后续成功图不抢走选择。
- 失败候选图保留位置。
- 全部失败的主题显示“无可用图”。

### 历史

- 批量多候选只出现在“按批次”tab。
- 批次列表显示每主题候选数量。
- 批次列表显示可用主题数。
- 点开批次后，按主题组展示。
- 历史详情恢复用户之前选中的候选图。
- 历史详情中切换候选图后会保存。

### 下载

- `下载已选图 ZIP` 每个可用主题只下载一张。
- 没有手动选择时，默认下载第一张成功图。
- `下载全部候选 ZIP` 下载所有成功候选。
- ZIP 文件名能区分主题序号和候选序号。

### 兼容

- 旧批量历史仍可打开。
- 旧批量记录没有 `topicGroups` 时不报错。
- `variantCount = 1` 的批量体验不退化。
- 现有单张多候选不受影响。

## 快速推进策略

### 第一阶段：最小闭环

目标：让批量多候选可以真实生成、真实回看。

必须做：

1. 批量创建接口支持 `variantCount`。
2. 后端创建 `主题数 * variantCount` 条记录。
3. 扣费和退款正确。
4. 批量详情返回 `topicGroups`。
5. 批量结果面板按主题组展示。
6. 历史批次详情复用主题组展示。

暂不做：

- 保存用户已选图。
- 已选图 ZIP。
- 拆分“重试无可用主题”和“补齐失败候选”。

第一阶段下载可以继续“下载全部成功候选图”，先保证不丢结果。

### 第二阶段：选择和下载体验

目标：让历史成为可整理结果的地方。

必须做：

1. 保存每个主题的 selectedGenerationNo。
2. 历史详情恢复选择。
3. 工作台和历史切换候选图都保存选择。
4. ZIP 导出支持 `selected`。
5. 主按钮改成“下载已选图 ZIP”。

### 第三阶段：失败重试优化

目标：减少浪费，提升批量修复效率。

做：

1. 增加“重试无可用主题”。
2. 增加“补齐失败候选”。
3. 后台显示可用主题率。
4. 管理后台按主题组查看候选图。

## 推荐实施顺序

### Step 1：共享限制和成本函数

涉及：

- `lib/packages.ts`
- `components/generation/batch-topic-editor.tsx`
- `src/server/services/generation-batch-service.ts`

做：

- 增加 `BATCH_MAX_TOTAL_VARIANTS`。
- 增加 `getBatchMaxTopicsForVariantCount(count)`。
- 批量前端根据 `batchVariantCount` 动态限制主题数量。
- 批量后端做同样限制。

### Step 2：批量 API 支持 variantCount

涉及：

- `app/api/generation-batches/route.ts`
- `components/generation/use-batch-generation.ts`
- `components/workbench.tsx`

做：

- schema 增加 `variantCount`。
- `createBatch` 传 `variantCount`。
- `pendingBatchRequest` 保存 `variantCount`。
- 确认弹框显示总图数和总价。

### Step 3：批量创建多候选 records

涉及：

- `src/server/services/generation-batch-service.ts`

做：

- `createGenerationBatch` 内双层循环。
- 写入 `variantGroupNo`、`variantIndex`、`variantCount`、`variantTotalCostCredits`。
- 成本按 `getGenerationVariantUnitCosts` 分摊。
- 钱包按每条 record 扣费。

### Step 4：批量返回 topicGroups

涉及：

- `src/server/services/generation-batch-service.ts`
- `types/generator.ts`

做：

- 增加 `GenerationBatchTopicGroupPayload`。
- `serializeBatch` 返回 `topicGroups`。
- 保留 `items` 平铺。
- 旧数据 fallback。

### Step 5：批量结果 UI 改成主题组

涉及：

- `components/generation/batch-result-panel.tsx`
- 新增 `components/generation/batch-topic-variant-card.tsx`

做：

- 如果有 `topicGroups`，渲染主题组卡片。
- 每个主题组内显示候选缩略图。
- 成功图可切换。
- 失败图保留。
- 顶部展示主题维度统计。

### Step 6：历史批次详情复用新 UI

涉及：

- `app/dashboard/history/page.tsx`
- `components/generation/batch-result-panel.tsx`

做：

- 批次详情继续用 `BatchResultPanel`。
- 列表增加规模字段。
- 点开后按主题组查看。

### Step 7：保存已选候选图

涉及：

- 新 API：`app/api/generation-batches/[batchNo]/selected-variants/route.ts`
- `src/server/services/generation-batch-service.ts`
- `components/generation/use-batch-generation.ts`
- `components/generation/batch-topic-variant-card.tsx`

做：

- 点击成功候选图后保存。
- `serializeBatch` 读出 selectedGenerationNo。
- 工作台和历史都恢复选择。

### Step 8：ZIP 导出模式

涉及：

- `app/api/generation-batches/[batchNo]/exports/route.ts`
- `src/server/services/generation-batch-export-service.ts`
- `components/generation/batch-result-panel.tsx`
- `app/dashboard/history/page.tsx`

做：

- export API 增加 mode。
- mode selected 只导出每主题已选图。
- mode all_success 导出所有成功候选图。
- UI 主按钮默认 selected。

### Step 9：失败重试优化

涉及：

- `app/api/generation-batches/[batchNo]/retry-failed/route.ts`
- `src/server/services/generation-batch-service.ts`
- `components/generation/batch-result-panel.tsx`

做：

- 第一版保留当前重试失败项即可。
- 第二版拆成：
  - 重试无可用主题。
  - 补齐失败候选。

## 风险和处理

### 风险 1：结果数量太多，页面难用

处理：

- 不平铺所有候选图。
- 按主题组展示。
- 单次最多 40 张候选图。
- 主题卡片默认紧凑展示。

### 风险 2：上游限流或失败率上升

处理：

- 后端并发默认 2-3。
- 不因为 variantCount 增大而自动提高并发。
- 保留环境变量控制。
- 如果失败率高，可以进一步降低并发。

### 风险 3：用户不知道下载的是哪些图

处理：

- 主按钮明确叫“下载已选图 ZIP”。
- 次按钮叫“下载全部候选 ZIP”。
- 每个主题显示当前已选候选图。

### 风险 4：历史恢复时选中图丢失

处理：

- 保存 `selectedVariants`。
- 历史详情读取并恢复。
- 如果选中图不可用，fallback 第一张成功图。

### 风险 5：旧批量数据不兼容

处理：

- `topicGroups` 序列化时为旧数据 fallback。
- `variantCount` 缺失时当作 1。
- `variantIndex` 缺失时当作 1。
- UI 检测不到 `topicGroups` 时退回旧平铺。

## 不建议的方案

### 不建议：直接把所有候选图平铺

问题：

- 10 个主题 3x 就是 30 张卡片。
- 用户无法快速知道每个主题有没有可用图。
- 下载已选图无法表达。
- 历史会很乱。

### 不建议：批量多候选进入“按候选图组”历史 tab

问题：

- 一个批次会拆成很多组，用户找不到原批次。
- 批量和单图历史语义混乱。
- 下载 ZIP 和批次状态难表达。

### 不建议：一开始就加复杂新表

问题：

- 首版实现成本高。
- 当前已有字段已经能表达核心关系。
- 可以先用 `inputPayload.selectedVariants`，等使用稳定后再迁移。

## 最小可上线版本

最快可上线版本包含：

1. 批量 tab 可选择每主题 `1x-4x`。
2. 批量创建按 `主题数 * 候选数` 创建记录。
3. 扣费、退款正确。
4. 工作台结果按主题组展示。
5. 历史批次详情按主题组展示。
6. 下载全部成功候选图可用。

暂时不包含：

- 保存已选图。
- 下载已选图 ZIP。
- 智能重试无可用主题。

这个版本已经能试用，但不是最佳正式体验。

## 推荐正式版本

正式版本至少包含：

1. 每主题候选数选择。
2. 动态主题数量上限。
3. 生成前总价和总图数确认。
4. 按主题组展示候选图。
5. 保存每个主题已选图。
6. 历史恢复已选图。
7. 下载已选图 ZIP。
8. 下载全部候选 ZIP。
9. 重试无可用主题。
10. 管理后台能识别批量多候选。

## 一句话结论

批量多候选应该做成：

```text
批量 = 多个主题
每个主题 = 一个候选图组
历史 = 按批次找回，再按主题挑图
下载 = 默认下载每个主题已选图
```

只要坚持这个结构，功能会清楚、历史能闭环、下载也不会混乱。
