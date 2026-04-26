# gpt-image-2 单请求多图迁移实施方案

## 目标

把“同一个主题生成 2x / 3x / 4x 候选图”从当前的 **后端并发多次上游生图请求**，升级为优先使用 **一次上游请求传 `n` 生成多张图片**。

这里说的“一次接口”指的是：

- 前端到本项目后端：目前已经是一次业务请求，例如 `POST /api/generations`。
- 本项目后端到上游 AI 生图服务：当前 4x 会创建 4 条 `generation_records`，再对上游生图接口发 4 次请求。
- 目标：同一个主题、同一个 prompt、同一个比例、同一个 provider 的 4x，后端优先只发 **1 次上游图片生成请求**，请求体传 `n: 4`，然后把返回的 4 张图映射回原来的 4 条业务记录。

核心约束：

- 不破坏现有前端交互、计费、历史记录、批量生成、退款逻辑。
- 不假设所有网关都支持 `n`。必须做 provider 能力开关和自动回退。
- 当前 `.env.local` 实测的主线路还不能直接全量切换，所以第一版必须默认保守。

## 结论先行

### 官方/供应商能力

`gpt-image-2` 模型支持 `v1/images/generations` 端点。相关资料：

- OpenAI 模型页：<https://developers.openai.com/api/docs/models/gpt-image-2>
- APIMart `gpt-image-2-official` 文档：<https://docs.apimart.ai/cn/api-reference/images/gpt-image-2/official>

APIMart 文档明确给出 `n` 参数，范围是 `1-4`，示例也包含 `"n": 4`。

### 当前项目网关实测

验证时间：2026-04-26。

| 线路 | 端点形态 | 模型 | 请求数量参数 | 结果 | 结论 |
| --- | --- | --- | --- | --- | --- |
| `1024token.one` | `/v1/images/generations` | `gpt-image-2` | `n: 4`, `size: "1024x1024"` | HTTP 200，`data.length = 1` | 当前主线路忽略或不支持 `n` 多图 |
| `1024token.one` | `/v1/images/generations` | `gpt-image-2` | `n: 4`, `size: "1:1"`, `quality: "low"` | HTTP 502，`Upstream request failed` | 该线路不接受文档比例型 size |
| `token.ithinkai.cn` | `/v1/chat/completions` 兼容包装 | `gpt-image-2` | `n: 4` | HTTP 200，解析到 2 张 | 不稳定，不能作为 4x 单请求依据 |
| `newapi.pockgo.com` | `/v1/chat/completions` 兼容包装 | `gpt-image-2` | `n: 4` | HTTP 200，解析到 1 张 | 不支持或不透传 `n` 多图 |

因此不能直接把现有 4 次请求改成只发 1 次请求。正确策略是：

```text
支持 n 多图的线路：一次上游请求生成 N 张
不支持或返回数量不足的线路：自动回退到当前逐张生成逻辑
```

## 当前实现现状

### 前端入口

`components/workbench.tsx`

- 单主题生成时，前端会把 `variantCount` 发到 `/api/generations`。
- 批量生成时，前端会把 `variantCount` 发到 `/api/generation-batches`。
- 前端已经有候选图占位、结果列表、轮询、历史聚合等多候选图基础。

### 单主题后端入口

`app/api/generations/route.ts`

当前逻辑：

```text
variantCount = 1:
  createGeneration()
  after(() => processGeneration(record.id))

variantCount > 1:
  createGenerationVariants()
  after(() => Promise.all(recordIds.map(processGeneration)))
```

问题点：

- 4x 会触发 4 个 `processGeneration(recordId)`。
- 每个 `processGeneration` 都会重复执行一次文本扩写 `expandSceneTopic()`。
- 每个 `processGeneration` 都会单独调用一次上游生图 `generateVocabularyCardImage()`。

### 批量后端入口

`app/api/generation-batches/route.ts`

当前逻辑：

```text
createGenerationBatch()
after(() => processGenerationBatch(batch.id))
```

`src/server/services/generation-batch-service.ts` 中会为每个主题、每个候选图创建一条 `generation_records`：

```text
主题数 = M
每主题候选 = N
generation_records = M * N 条
```

之后 `processGenerationBatch()` 会按 `generationRecords` 逐条调用 `processGeneration(item.id)`，默认并发为 2。

### 上游调用层

`src/server/integrations/ai/generate-vocab-card.ts`

当前 `generateImageWithOpenAi1024()` 请求体：

```ts
{
  model,
  prompt,
  ...getOpenAi1024ImageNativeParams(aspectRatio),
}
```

没有传 `n`。

`lib/ithnik.ts` 当前 `extractImageUrl()` 只取第一张：

```text
data[0].url
data[0].b64_json
images[0].url
choices[0].message.images[0].url
```

即使上游返回 `data: [4 张]`，当前代码也只会拿第 1 张。

## 目标架构

### 单主题 4x

目标流程：

```text
用户点击 4x 生成
  -> POST /api/generations
  -> createGenerationVariants() 创建 4 条 generation_records
  -> processGenerationVariantGroup(variantGroupNo)
       -> expandSceneTopic(topic) 只执行 1 次
       -> generateVocabularyCardImages({ count: 4 }) 只发 1 次上游请求
       -> 返回 4 张图
       -> 分别持久化到 4 条 generation_records
       -> 前端轮询看到 4 条记录 success
```

数据库仍然保留 4 条 `generation_records`。这是推荐做法，因为现有系统大量逻辑依赖“一张图片一条记录”：

- 每张图有独立状态。
- 每张图有独立 `costCredits`。
- 每张图失败可以单独退款。
- 每张图可以单独下载。
- 历史记录已经用 `variantGroupNo` 聚合。
- 批量生成 ZIP 也基于单图记录组装。

### 批量生成 10 个主题，每主题 4x

目标不是把 40 张图塞进一个超大 prompt 一次生成。推荐目标是：

```text
10 个主题 * 每主题 4x
当前：40 次上游生图请求
目标：10 次上游生图请求
```

也就是“每个主题组一次上游请求”。原因：

- 每个主题扩写后 prompt 不同。
- 单次请求返回数组顺序只能可靠映射同一个 prompt 下的多个候选图。
- 把多个不同主题合并成一个 prompt，会让模型容易生成拼图、漏图、混主题，且无法稳定映射。
- 上游 `n` 的语义是同一 prompt 生成多张结果，不是多个 prompt 批处理。

## 新增能力边界

### 必须支持

- 单主题 `variantCount = 2 / 3 / 4` 时，支持一请求多图。
- 批量生成中每个主题组支持一请求多图。
- 返回数量刚好等于请求数量时，全部映射成功。
- 返回数量不足时，自动补齐缺失候选图，不能让用户 4x 最后只得到 1 张。
- 上游错误时，回退到当前逐张逻辑或按现有规则失败退款。
- 旧的 `generateVocabularyCardImage()` 单图函数保持兼容。

### 第一版可以不做

- 不把整个批次的多个主题合成一次上游请求。
- 不改变数据库 schema。
- 不改变用户侧计费展示。
- 不改变前端 API response shape。
- 不改变历史记录展示结构。
- 不把所有 provider 都强制启用 `n`。

### 后续增强

- 增加 provider 能力探测缓存。
- 管理后台展示“本组是否使用单请求多图”。
- 记录上游返回数量和每张图的上游 index。
- 对真正支持 `n` 的供应商启用灰度开关。

## 配置设计

必须新增配置，不要硬编码所有 `gpt-image-2` 都支持多图。

推荐环境变量：

```env
# off: 永远使用当前逐张逻辑
# probe: 尝试单请求多图；返回数量不足时自动回退逐张
# force: 强制单请求多图；返回数量不足则按缺失失败处理，不建议生产默认
OPENAI_IMAGE_MULTI_N_MODE=off

# 只允许这些上游走单请求多图，逗号分隔
# 第一版建议只对 images/generations 线路开放，不对 chat completions 包装开放
OPENAI_IMAGE_MULTI_N_UPSTREAMS=openai_1024

# 单请求多图超时。多图请求可能比单图久。
OPENAI_IMAGE_MULTI_N_TIMEOUT_MS=300000
```

推荐默认：

```env
OPENAI_IMAGE_MULTI_N_MODE=off
```

原因：当前 `.env.local` 的 `1024token.one` 实测 `n: 4` 只返回 1 张，默认开启会导致功能倒退。

上线前可以在目标供应商上跑探测脚本。如果返回数量准确，再把目标环境改为：

```env
OPENAI_IMAGE_MULTI_N_MODE=probe
OPENAI_IMAGE_MULTI_N_UPSTREAMS=openai_1024
```

## 类型设计

### 保留单图返回类型

现有代码大量使用 `GenerateImageResponse`，不要直接破坏。

推荐新增多图类型：

```ts
type GeneratedImageItem = {
  imageUrl: string
  upstreamImageIndex: number
  revisedPrompt?: string | null
}

type GenerateImagesResponse = {
  images: GeneratedImageItem[]
  requestId: string | null
  provider: ImageProvider
  model: string
  prompt: string
  aspectRatio: ImageAspectRatio
  requestedSize: string
  requestedCount: number
  upstream: ImageGenerationUpstream
  attempts: GenerateImageAttempt[]
  warning: string | null
}
```

然后保留兼容包装：

```ts
export async function generateVocabularyCardImage(input): Promise<GenerateImageResponse> {
  const result = await generateVocabularyCardImages({ ...input, count: 1 })
  return firstImageAsLegacyResponse(result)
}
```

### 为什么不直接把 `imageUrl` 改成数组

不建议直接把现有 `GenerateImageResponse.imageUrl` 改成数组，因为会影响：

- `processGeneration()` 单图保存逻辑。
- 反馈补生成逻辑。
- 管理后台记录展示。
- 当前所有调用方类型。

新增多图函数更安全。

## 图片数组解析

### 新增函数

在 `lib/ithnik.ts` 增加：

```ts
export function extractImageUrls(data: unknown): string[] {
  // 返回所有图片 URL 或 data URL
}
```

保留：

```ts
export function extractImageUrl(data: unknown): string | null {
  return extractImageUrls(data)[0] ?? null
}
```

### 必须覆盖的返回结构

OpenAI Images API:

```json
{
  "data": [
    { "b64_json": "..." },
    { "b64_json": "..." },
    { "b64_json": "..." },
    { "b64_json": "..." }
  ]
}
```

URL 型返回：

```json
{
  "data": [
    { "url": "https://..." },
    { "url": "https://..." }
  ]
}
```

部分网关可能返回：

```json
{
  "images": [
    { "url": "https://..." }
  ]
}
```

Chat Completions 包装可能返回：

```json
{
  "choices": [
    {
      "message": {
        "images": [
          { "url": "https://..." },
          { "b64_json": "..." }
        ]
      }
    }
  ]
}
```

Markdown 图片：

```json
{
  "choices": [
    {
      "message": {
        "content": "![image](https://example.com/1.png)\n![image](https://example.com/2.png)"
      }
    }
  ]
}
```

### 去重规则

解析数组后建议去重：

```text
同一个 URL / data URL 只保留一次
保持原始顺序
```

原因：某些兼容网关会同时在 `message.images` 和 `message.content` 里放同一张图。

## 上游请求设计

### OpenAI images/generations 线路

在 `generateImageWithOpenAi1024()` 增加 `count`：

```ts
body: JSON.stringify({
  model,
  prompt,
  ...getOpenAi1024ImageNativeParams(aspectRatio),
  ...(count > 1 ? { n: count } : {}),
})
```

注意：

- 当前 `1024token.one` 接受 `size: "1024x1024"`，不接受 `size: "1:1"`。
- 不要为了 APIMart 文档改掉现有 `size` 映射，否则会破坏当前主线路。
- `n` 只能在配置允许时传。

### Ithnik / NewAPI chat 包装线路

第一版不建议启用 `n` 多图。

原因：

- 实测 Ithnik `n: 4` 返回 2 张。
- 实测 NewAPI `n: 4` 返回 1 张。
- Chat Completions 的 `n` 传统语义是“生成几个 choice”，不一定是“生成几张图片”。
- 兼容包装层可能忽略、改写、截断图片数量。

第一版策略：

```text
openai_1024 可以进入 probe/force
ithnik_openai / ithnik_gemini / justicewonderful 继续单图
```

等供应商确认 chat 包装支持图片数组后，再单独开放。

## 服务层改造

### 新增单主题组处理函数

在 `src/server/services/generation-service.ts` 增加：

```ts
export async function processGenerationVariantGroup(input: {
  variantGroupNo: string
  userId?: number
}): Promise<GenerationRecordRow[]>
```

职责：

1. 查出同一个 `variantGroupNo` 下的所有 records。
2. 按 `variantIndex` 排序。
3. 校验这些 records 是否属于同一个 topic / style / provider / aspectRatio。
4. 只处理 `queued` 或 `processing` 且未开始的记录。
5. claim 整个组，设置 `startedAt`。
6. 扩写 topic 一次。
7. 尝试 `generateVocabularyCardImages({ count })`。
8. 根据返回图片数量更新每条 record。
9. 对失败或缺失的候选图走回退或退款。

### claim 逻辑

需要避免同一个组被两个后台任务同时处理。

推荐事务：

```text
select records by variantGroupNo for update
if all records terminal -> return
if any active record already started recently -> return existing
set all eligible records status = processing, startedAt = now
commit
```

注意：

- 当前 `processGeneration(recordId)` 是逐条 claim。
- 新的 group claim 必须和旧的逐条 claim 兼容。
- 如果一个 record 已经被单图逻辑处理成功，不要覆盖它。

### 返回数量刚好匹配

这是最理想路径：

```text
requested count = 4
images.length = 4
record 1 <- images[0]
record 2 <- images[1]
record 3 <- images[2]
record 4 <- images[3]
```

每条 record 更新：

```ts
status: "success"
imageUrl: persistedUrl
expandResult: expanded
generateResult: {
  ...sharedGenerationDetail,
  upstreamImageIndex: index + 1,
  requestedCount,
  returnedCount,
  multiImageRequest: true,
}
completedAt: now
```

### 返回数量不足

这是最重要的防线，因为当前主线路就是这个情况。

推荐 `probe` 模式策略：

```text
requested count = 4
images.length = 1

1. 先保存返回的第 1 张到 record 1
2. 对 record 2-4 自动回退到逐张 processGeneration()
3. generateResult.warning 记录：上游未按 n 返回足量图片，已回退补齐
4. 可选：本进程内把该 upstream 标记为“不支持多图”，后续请求直接走逐张
```

为什么不直接失败：

- 用户选择 4x，预期拿到 4 个候选。
- 如果供应商只返回 1 张但 HTTP 200，直接失败会浪费一次已成功产出的图。
- 自动补齐能保持现有体验不倒退。

为什么不把返回的 1 张复制到 4 条 record：

- 这会制造重复图，用户实际没有 4 个候选。
- 退款、下载、反馈都会被污染。

### 返回数量为 0

如果 HTTP 200 但没有解析出图片：

```text
probe 模式：整组回退逐张生成
force 模式：整组失败并按现有规则退款
off 模式：不会进入多图请求
```

### 返回数量超过请求数量

如果请求 4，返回 5：

```text
使用前 4 张
generateResult 记录 returnedCount = 5
忽略多余图片
```

不要额外创建 record，否则会打乱计费和前端预期。

### 上游请求失败

如果单请求多图抛错：

```text
probe 模式：整组回退逐张生成
force 模式：整组失败并退款
```

推荐生产只用 `probe`。

## 批量生成改造

### 当前问题

当前 `processGenerationBatch()` 查出所有 `queued` records 后，直接按 record 并发：

```text
items = 40 条 generation_records
runWithConcurrency(items, 2, processGeneration)
```

对于 10 个主题、每主题 4x，当前是 40 次上游请求。

### 目标处理方式

按主题组处理：

```text
items = 40 条 records
groups = group by variantGroupNo 或 batchIndex
runWithConcurrency(groups, 2, processGenerationBatchTopicGroup)
```

每个 group 里：

```text
同一个 batchIndex
同一个 topic
同一个 style
同一个 provider
同一个 aspectRatio
variantIndex = 1..N
```

然后调用同一个 `processGenerationVariantGroup()`。

### 并发含义变化

当前 `BATCH_PROCESSING_CONCURRENCY=2` 表示最多同时处理 2 张图。

改造后如果按 group 并发，`2` 表示最多同时处理 2 个主题组。

影响：

- 上游请求数减少。
- 单个请求更重，耗时可能更长。
- 同时生成的图片潜在数量变成 `concurrency * variantCount`。

建议第一版：

```text
批量 group 并发仍使用当前 DEFAULT_BATCH_PROCESSING_CONCURRENCY = 2
如果 variantCount = 4，则最多同时有 2 个多图请求
```

如供应商压力大，可以增加限制：

```text
if variantCount >= 3:
  effectiveConcurrency = 1
```

## 计费和退款影响

### 用户计费不变

用户侧仍按现有多候选折扣计费：

```text
1x: 原价
2x: 9 折
3x: 8 折
4x: 7 折
```

代码继续使用：

- `getGenerationVariantTotalCost()`
- `getGenerationVariantUnitCosts()`
- `getGenerationBatchVariantTotalCost()`

不要根据“上游请求数减少”直接改变用户计费。上游通常仍按图片数量收费，不一定按 HTTP 请求数收费。

### 单请求失败时的退款

如果单请求多图彻底失败并且没有回退：

```text
每条 record 按自己的 costCredits 退款
```

沿用当前 `processGeneration()` catch 中的失败退款逻辑。

### 部分返回时的退款

推荐 `probe` 模式自动回退，所以正常不触发退款。

如果 `force` 模式下请求 4 返回 2：

```text
前 2 条 success
后 2 条 failed
后 2 条各自退回 costCredits
```

## 用户体验影响

### 好处

- 同主题 4x 的上游请求数从 4 次降到 1 次。
- 文本扩写从 4 次降到 1 次。
- 同组候选图来自同一次模型采样，通常风格一致性更好。
- 批量 10 主题 * 4x 从 40 次上游请求降到 10 次。
- 失败日志和 request id 更容易按组排查。

### 风险

#### 第一张成功可能不再更早出现

当前逐张并发时，4 张中任意一张先成功，前端可以先显示。

单请求多图时，通常要等上游一次性返回数组，前端可能从“第一张先出现”变成“几张一起出现”。

影响：

- 感知首图时间可能变长。
- 总完成时间可能变短，也可能相近，取决于供应商实现。

缓解：

- 保持现有候选图占位。
- 文案不要承诺“第一张一定先出现”。
- 前端状态仍按每张候选图展示。

#### 单请求失败影响整组

当前逐张请求时，4 张里可能 1 张失败、3 张成功。

单请求多图时，如果上游请求失败，整组初始都会失败。

缓解：

- `probe` 模式失败后自动回退逐张。
- 只有回退也失败的图片才标记失败并退款。

#### 网关可能忽略 `n`

当前主线路实测就是这样。

缓解：

- 返回数量不足时自动补齐缺失候选。
- 记录 `returnedCount`，便于发现供应商问题。
- 本进程内可以缓存“不支持多图”，避免每次都先浪费一次多图请求。

## 日志和可观测性

每次多图请求建议记录：

```ts
console.info("[generate] multi-image request completed", {
  upstream,
  model,
  requestId,
  requestedCount,
  returnedCount,
  durationMs,
  fallbackUsed,
})
```

失败时记录：

```ts
console.warn("[generate] multi-image request fallback", {
  upstream,
  model,
  requestId,
  requestedCount,
  returnedCount,
  reason,
})
```

写入 `generateResult` 的字段：

```json
{
  "multiImageRequest": true,
  "requestedCount": 4,
  "returnedCount": 4,
  "upstreamImageIndex": 1,
  "fallbackUsed": false,
  "sharedRequestId": "...",
  "timings": {
    "expandMs": 1234,
    "generateMs": 30000,
    "persistMs": 1000,
    "totalMs": 33000
  }
}
```

这些字段放在 JSON 里即可，第一版不必加表字段。

## 代码落点清单

### `lib/ithnik.ts`

新增：

- `extractImageUrls(data: unknown): string[]`

调整：

- `extractImageUrl()` 改成调用 `extractImageUrls()[0]`。

注意：

- 保持现有单图调用行为不变。
- 增加对 `data[]`、`images[]`、`choices[].message.images[]`、Markdown 多图 URL 的解析。

### `src/server/integrations/ai/generate-vocab-card.ts`

新增：

- `generateVocabularyCardImages()`
- `ImagePipelineMultiResult`
- 多图请求配置读取函数。

调整：

- `generateImageWithOpenAi1024()` 支持 `count`。
- 当配置允许且 `count > 1` 时传 `n: count`。
- 单图函数 `generateVocabularyCardImage()` 保留兼容包装。

### `src/server/services/generation-service.ts`

新增：

- `processGenerationVariantGroup()`
- `processGenerationVariantRecords()`
- 组级 claim / update / fallback helper。

调整：

- `createGenerationVariants()` 返回值最好包含 `variantGroupNo`，或由 `records[0].variantGroupNo` 推断。
- `/api/generations` 多候选路径从 `Promise.all(recordIds.map(processGeneration))` 改成 group processor。

### `src/server/services/generation-batch-service.ts`

调整：

- `processGenerationBatch()` 从按 record 并发改成按 `variantGroupNo` 分组。
- 对 `variantCount = 1` 的组仍可以走 `processGeneration()` 或 group processor。
- `refreshGenerationBatchStats()` 不需要改，因为 records 仍然是一张图一条。

### `app/api/generations/route.ts`

调整：

```text
variantCount > 1:
  after(() => processGenerationVariantGroup({ variantGroupNo }))
```

不要再直接 `Promise.all(recordIds.map(processGeneration))`，否则还是多请求。

### `app/api/generation-batches/route.ts`

入口不一定要改，核心在 `processGenerationBatch()`。

## 快速推进方案

### 第 1 步：只加解析和测试

目标：即使上游返回 4 张，也能解析出来。

改动：

- `lib/ithnik.ts` 增加 `extractImageUrls()`。
- 给以下结构写单元测试或最小脚本测试：
  - `data[].b64_json`
  - `data[].url`
  - `images[].url`
  - `choices[].message.images[]`
  - Markdown 多图 URL

验收：

```text
extractImageUrls({ data: [{b64_json:"a"}, {b64_json:"b"}] }).length === 2
extractImageUrl(...) 仍返回第一张
```

### 第 2 步：新增多图 pipeline，但默认不开启

目标：代码具备单请求多图能力，但生产行为不变。

改动：

- 新增 `generateVocabularyCardImages({ count })`。
- 单图函数改为包装多图函数的 `count = 1`。
- `OPENAI_IMAGE_MULTI_N_MODE=off` 默认关闭。

验收：

- 现有单图生成逻辑不变。
- `count = 1` 时请求体不带 `n` 或带 `n: 1` 都可以，但建议不带，减少兼容风险。

### 第 3 步：实现单主题 group processor

目标：单主题 4x 能在配置开启时尝试一请求多图。

改动：

- 新增 `processGenerationVariantGroup()`。
- `/api/generations` 多候选路径改用它。
- `probe` 模式下返回数量不足自动补齐。

验收：

- `OPENAI_IMAGE_MULTI_N_MODE=off`：4x 行为与现在一致。
- `OPENAI_IMAGE_MULTI_N_MODE=probe` + 当前 1024token：先得到 1 张，再回退补 3 张，最终仍有 4 条结果。
- 如果 mock 上游返回 4 张：只调用一次上游图片生成。

### 第 4 步：批量生成按主题组处理

目标：批量 10 主题 * 4x 从 40 次上游请求降到最多 10 次。

改动：

- `processGenerationBatch()` 查询 records 后按 `variantGroupNo` 分组。
- 每个组调用 `processGenerationVariantGroup()`。
- 并发单位从 record 改成 group。

验收：

- 1x 批量表现不变。
- 4x 批量每个主题组独立完成。
- 批次统计 `queued / processing / success / failed` 正确。
- ZIP 导出仍按已选图工作。

### 第 5 步：探测脚本和供应商切换

目标：避免手工 curl 反复试。

新增脚本：

```text
scripts/probe-image-multi-n.mjs
```

脚本输出：

```json
{
  "ok": true,
  "endpointHost": "xxx",
  "model": "gpt-image-2",
  "requestedCount": 4,
  "returnedCount": 4,
  "requestId": "...",
  "supportsMultiN": true
}
```

上线规则：

```text
只有 supportsMultiN = true 的线路才允许在生产开启 probe
```

## 测试计划

### 单元测试

图片解析：

- `data[].b64_json` 返回多张。
- `data[].url` 返回多张。
- `choices[].message.images[]` 返回多张。
- Markdown 内容返回多张。
- 重复 URL 去重。
- 无图片返回空数组。

成本分摊：

- `getGenerationVariantUnitCosts(provider, 4)` 总和等于 `getGenerationVariantTotalCost(provider, 4)`。
- 部分失败时退款金额等于失败 records 的 `costCredits` 总和。

### 服务层测试

Mock `generateVocabularyCardImages()`：

| 场景 | requested | returned | 预期 |
| --- | --- | --- | --- |
| 完整返回 | 4 | 4 | 4 条 success，无 fallback |
| 数量不足 | 4 | 1 | 第 1 条 success，后 3 条走 fallback |
| 返回 0 | 4 | 0 | probe 下整组 fallback |
| 上游错误 | 4 | error | probe 下整组 fallback |
| 返回过多 | 4 | 5 | 使用前 4 张，记录 returnedCount=5 |

### 集成测试

在本地或 staging 跑：

```text
OPENAI_IMAGE_MULTI_N_MODE=probe
pnpm test
pnpm typecheck
pnpm lint
```

手工验证：

- 单主题 4x。
- 批量 2 个主题，每主题 4x。
- 强制 mock 返回 4 张。
- 强制 mock 返回 1 张。
- 上游 timeout。
- 历史页查看候选组。
- 下载当前图。
- 批量 ZIP 下载已选图。

### 线上探测

不要用用户真实 prompt 做探测。使用固定测试 prompt：

```text
Minimal API test image: a tiny blue circle centered on a plain white background.
```

只记录：

- HTTP status
- request id
- returnedCount
- content type
- durationMs

不要写入图片 base64，不要打印 API key。

## 回滚方案

必须保证一行环境变量即可回滚：

```env
OPENAI_IMAGE_MULTI_N_MODE=off
```

回滚后：

- 单主题多候选恢复当前逐张生成。
- 批量多候选恢复当前逐张生成，或 group processor 内部走逐张。
- 数据库已生成 records 不受影响。

代码层回滚点：

- 保留旧的 `processGeneration(recordId)`。
- 新的 group processor 失败时也可以调用旧函数。
- 不删除旧单图 pipeline。

## 风险清单

### 供应商兼容风险

风险：文档支持 `n`，但实际网关只返回 1 张。

应对：

- 默认 off。
- probe 模式自动回退。
- 探测脚本确认后再开启。

### 请求耗时风险

风险：一次生成 4 张可能比单张更久，导致超时。

应对：

- 单独配置 `OPENAI_IMAGE_MULTI_N_TIMEOUT_MS`。
- 保持上限 4。
- 批量 group 并发保守。

### 首图体验风险

风险：用户可能不再看到第一张更早出现。

应对：

- 前端保留每张候选图 loading。
- 不在文案承诺第一张一定提前显示。
- 如果首图速度非常重要，可以只对批量生成启用单请求多图，单主题继续并发逐张。

### 部分结果映射风险

风险：上游返回图片数组顺序不稳定。

应对：

- 按返回数组顺序映射 `variantIndex`。
- 在 `generateResult` 中记录 `upstreamImageIndex`。
- 不尝试根据图片内容匹配。

### 重试放大风险

风险：单请求多图失败后再逐张回退，会多消耗一次上游失败请求。

应对：

- 只在 probe 阶段承担这个成本。
- 一旦检测到某 upstream 返回数量不足，可以进程内禁用该 upstream 的多图尝试。
- 生产只给已探测通过的线路开启。

## 推荐第一版代码策略

第一版不要追求一次改完所有 provider。推荐最小闭环：

```text
1. 增加 extractImageUrls()
2. 增加 generateVocabularyCardImages()
3. 只让 openai_1024 支持 n
4. 默认 OPENAI_IMAGE_MULTI_N_MODE=off
5. 单主题 group processor 支持 probe 回退
6. 批量 group processor 复用同一套逻辑
7. 增加 probe 脚本
```

这样即使当前主线路不支持，也不会破坏线上功能。等换到真正支持 `n: 4` 的供应商后，只需要开启配置，不需要再重构业务层。

## 实施顺序检查表

- [x] 新增 `extractImageUrls()`，保留 `extractImageUrl()` 兼容。
- [x] 新增 `generateVocabularyCardImages()`。
- [x] 新增 `OPENAI_IMAGE_MULTI_N_MODE` 配置读取。
- [x] `openai_1024` 请求体在允许时传 `n`。
- [x] `generateVocabularyCardImage()` 改为 `count=1` 包装。
- [x] 新增 `processGenerationVariantGroup()`。
- [x] `/api/generations` 多候选路径改为 group processor。
- [x] 返回数量不足时自动 fallback。
- [x] `processGenerationBatch()` 改为按 `variantGroupNo` 分组。
- [x] 写入 `generateResult.multiImageRequest`、`requestedCount`、`returnedCount`、`upstreamImageIndex`。
- [x] 新增 `scripts/probe-image-multi-n.mjs`。
- [x] 生产默认 `OPENAI_IMAGE_MULTI_N_MODE=off`。
- [x] 有确认支持的供应商后可切到 `probe`。

验证建议不在本次自动打勾范围内：图片数组解析测试、本地 mock 完整返回 4 张、本地 mock 返回 1 张并验证 fallback、staging 探测供应商。

## 最终验收标准

### 功能验收

- 单主题 4x 在支持 `n` 的 mock/provider 下，只发 1 次上游生图请求。
- 单主题 4x 在当前 `1024token.one` 下，不会只返回 1 张给用户，缺失候选会自动补齐。
- 批量 2 个主题、每主题 4x，在支持 `n` 的 mock/provider 下，只发 2 次上游生图请求。
- 旧的 1x 单图路径行为不变。

### 数据验收

- 每张图片仍有独立 `generation_records`。
- `variantIndex`、`variantCount`、`variantGroupNo` 正确。
- `costCredits` 分摊总和正确。
- 失败退款正确。
- `generateResult` 能看出是否使用单请求多图。

### 体验验收

- 前端候选图列表数量正确。
- 成功图能切换、下载。
- 失败图展示失败状态。
- 历史记录仍按候选组聚合。
- 批量 ZIP 导出不受影响。

### 运维验收

- 通过环境变量可关闭。
- 日志能看到 `requestedCount` 和 `returnedCount`。
- 探测脚本不会泄露密钥或 base64 图片。
- 不支持 `n` 的供应商不会导致线上 4x 缺图。
