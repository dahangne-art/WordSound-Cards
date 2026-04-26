# 图片质量反馈与免费补生成系统方案

日期：2026-04-26

## 1. 背景

当前产品的图片生成会遇到一种高频质量问题：图片整体生成成功，但图片里的文字标注、单词拼写、中文解释、场景元素或排版内容不符合预期。

这类问题和技术失败不同：

- 技术失败：后端接口失败、图片没有生成出来、超时失败。当前系统已经会退回 credits。
- 质量失败：图片生成成功了，但用户认为内容有错。当前系统没有独立处理链路。

本方案要解决的是第二类问题：**成功图片的内容质量反馈、退回积分、免费补生成、达到上限后的人工/异步跟进记录、Superadmin 统计分析**。

## 2. 产品结论

推荐采用以下口径：

> 用户反馈图片有误后，系统退回这条生成链最初消耗的 credits，并免费重新生成。每个原始场景最多自动免费补生成 5 次。5 次后如果仍有问题，不再自动补生成，而是记录在案并收集邮箱/手机号，后续处理完成后再通知用户。

关键点：

- 这是“坏图补偿”，不是“再次购买”。
- 积分只退一次，退的是原始收费图的 credits。
- 补生成图 `costCredits = 0`，不再扣用户积分。
- 5 次限制按同一条原始生成链计算，不按每张补生成图单独计算。
- 邮件和短信第一期不真正发送，只保存通知信息和待通知状态。
- Superadmin 必须能看到反馈列表、反馈详情、用户维度统计、场景维度统计、prompt 快照。

## 3. 当前代码入口

当前项目已有以下基础能力，可以直接复用：

| 能力 | 当前位置 | 用途 |
| --- | --- | --- |
| 单张生成结果区 | `components/workbench.tsx` | 生成完成后显示图片、下载、重新生成按钮 |
| 用户历史图片列表 | `app/dashboard/history/page.tsx` | 展示用户所有生成图片 |
| 批量结果卡片 | `components/generation/batch-generation-card.tsx` | 展示批量生成里的单张图片 |
| 单张生成 API | `app/api/generations/route.ts` | 创建计费生成任务 |
| 单张详情 API | `app/api/generations/[generationNo]/route.ts` | 查询生成状态和详情 |
| 生成服务 | `src/server/services/generation-service.ts` | 创建生成记录、扣分、处理生成、失败退回 |
| 批量生成服务 | `src/server/services/generation-batch-service.ts` | 批量任务、失败项重试 |
| 钱包服务 | `src/server/services/wallet-service.ts` | 账本变动、余额更新 |
| 数据库 schema | `src/server/db/schema.ts` | Drizzle 表定义 |
| 初始化 SQL | `drizzle/0001_init.sql` | 生产/本地初始化和补列 |
| Superadmin 页面 | `app/admin-superadmin/page.tsx`、`components/admin-superadmin/*` | 超级管理员数据看板 |

## 4. 核心对象

### 4.1 原始收费图

用户第一次正常生成并扣 credits 的图片。

示例：

- A：正常生成，扣 8 credits。
- A 是这条质量反馈链的 root generation。

### 4.2 质量反馈 case

同一个原始收费图对应一个 case。

示例：

- A 有问题，用户第一次反馈，创建 case。
- 后续 B、C、D 都属于同一个 case。

### 4.3 质量反馈 event

用户每次点击“图片有误”都记录一条 event。

event 记录：

- 用户反馈的是哪张图。
- 第几次反馈。
- 问题类型。
- 用户备注。
- 当时图片 URL。
- 当时 prompt 快照。
- 当时模型、provider、attempts。

### 4.4 免费补生成图

由质量反馈触发的新生成记录。

特点：

- `costCredits = 0`
- 指向同一个 root generation。
- 指向触发它的 feedback event。
- 不参与普通扣费。

## 5. 用户侧完整流程

### 5.1 第一次正常生成

1. 用户输入场景。
2. 系统创建 generation record。
3. 系统扣除 credits。
4. 图片生成成功。
5. 页面展示图片。

页面操作建议：

- `下载`
- `图片有误`
- `再生成一张`

这里需要把当前的“重新生成”拆成两个概念：

- `图片有误`：走退积分和免费补生成。
- `再生成一张`：普通付费重新生成，可选保留。

### 5.2 用户反馈图片有误，且未超过 5 次

用户点击 `图片有误`。

弹窗第一步：

标题：

```text
确认这张图片有误？
```

说明：

```text
我们会退回这张图片最初消耗的 credits，并免费为你重新生成一次。
每个场景最多可自动重新生成 5 次。
```

字段：

| 字段 | 是否必填 | 说明 |
| --- | --- | --- |
| 问题类型 | 必填 | 文字标注错误、拼写错误、中文解释错误、画面不符合场景、排版/遮挡问题、其他 |
| 问题备注 | 可选 | 用户写具体哪里错 |

确认后后端执行：

1. 校验登录。
2. 校验 generation 属于当前用户。
3. 校验 generation 状态是 `success`。
4. 找到 root generation。
5. 获取或创建 feedback case。
6. 如果 case 还没有退过积分，退回 root generation 的 credits。
7. 记录 feedback event，并复制 prompt 快照。
8. 判断补生成次数是否小于 5。
9. 创建免费补生成 generation。
10. 后台开始处理新 generation。
11. 返回 case 和新 generation。

页面反馈：

```text
已退回 credits，正在免费重新生成，第 1/5 次。
```

### 5.3 补生成图仍有误

假设：

- A 是原图。
- B 是第 1 次补生成。
- 用户认为 B 仍然有误。

用户在 B 上点击 `图片有误`。

系统：

- 不再重复退积分，因为 case 已经退过。
- 继续记录 event。
- 创建 C，`costCredits = 0`。
- 自动补生成次数变为第 2 次。

页面提示：

```text
已记录本次反馈，正在免费重新生成，第 2/5 次。
```

### 5.4 达到 5 次后仍有误

假设：

- A 原图。
- B/C/D/E/F 是 5 次自动免费补生成。
- 用户认为 F 仍然有误。

用户点击 `图片有误` 后，不再创建 G，而是弹出联系方式弹窗。

弹窗标题：

```text
这个场景我们已经记录在案
```

正文：

```text
当前场景已达到 5 次自动重新生成上限。
最初消耗的 credits 已经退回。我们会把这个场景提交给后台处理，
生成可用版本后通过短信或邮件通知你。
```

字段：

| 字段 | 是否必填 | 说明 |
| --- | --- | --- |
| 手机号 | 邮箱为空时必填 | 默认带用户账号手机号 |
| 邮箱 | 手机号为空时必填 | 默认带用户账号邮箱 |
| 通知方式 | 必填 | 短信、邮件、都通知 |
| 补充说明 | 可选 | 用户补充哪里错了 |

提交后：

- case 状态变为 `needs_followup`。
- 保存联系方式。
- `notifyStatus = pending`。
- 不发送短信或邮件。
- Superadmin 列表出现这条待处理 case。

用户页面显示：

```text
已记录，处理完成后会通知你。
```

## 6. 5 次限制的精确定义

推荐定义：

- `autoRegenerationSuccessCount`：已经成功生成出来的免费补生成图片数量。
- 自动补生成上限使用这个数量判断。
- 技术失败不算作“图片有误的 5 次”。

原因：

- 用户说的“5 次都有问题”指的是看到了 5 张成功图片，但内容仍有问题。
- 如果补生成任务技术失败，用户没有看到可判断质量的图片，不应该消耗一次机会。

实现上可以同时记录两个数：

| 字段 | 用途 |
| --- | --- |
| `auto_regeneration_attempt_count` | 记录系统创建过多少次免费补生成任务，包括失败 |
| `auto_regeneration_success_count` | 记录成功产出的免费补生成图数量，5 次限制用这个 |

当补生成任务失败时：

- 不扣积分。
- 不退积分。
- 不增加 success count。
- 页面允许用户重试当前补生成任务或再次提交反馈，但不进入“5 次都有问题”的计数。

## 7. 积分规则

### 7.1 第一次反馈时退积分

第一次创建 feedback case 时：

- 找到 root generation。
- 如果 root generation `costCredits > 0`。
- 如果 case 没有退过积分。
- 调用 wallet service 写账本。

账本建议：

| 字段 | 值 |
| --- | --- |
| `changeType` | `generation_quality_refund` |
| `direction` | `in` |
| `credits` | root generation 的 `costCredits` |
| `relatedGenerationId` | root generation id |
| `remark` | `图片质量反馈退回：{topic}` |

### 7.2 补生成不扣积分

补生成 generation：

- `costCredits = 0`
- `inputPayload.billingMode = quality_compensation`
- `inputPayload.feedbackCaseNo = xxx`
- `inputPayload.rootGenerationNo = xxx`

### 7.3 避免 0 credits 退回账本

当前 `processGeneration` 在生成失败时会退回 `processingRecord.costCredits`。

新增补生成后要确保：

- 如果 `costCredits = 0`，生成失败时不要写一条 0 credits 的 `generation_refund` 账本。
- 只更新 generation 状态和错误信息。

### 7.4 totalConsumedCredits 是否回滚

当前钱包逻辑里 `totalConsumedCredits` 只在 `generation_consume` 增加，不会因为 refund 减少。

第一期建议不改变这个口径：

- `totalConsumedCredits` 表示历史消耗流水累计。
- 实际余额通过账本入账退回。
- Superadmin 单独展示 `qualityRefundCredits`。

如果未来要展示“净消耗”，再额外计算：

```text
generation_consume - generation_refund - generation_quality_refund
```

## 8. 数据库设计

### 8.1 generation_records 增加 lineage 字段

建议给 `generation_records` 增加以下字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `source_generation_id` | BIGINT NULL | 当前补生成图来自哪张图 |
| `root_generation_id` | BIGINT NULL | 原始收费图 id |
| `feedback_case_id` | BIGINT NULL | 所属反馈 case |
| `regeneration_index` | INT NOT NULL DEFAULT 0 | 第几次补生成，原图为 0 |
| `billing_mode` | VARCHAR(30) NOT NULL DEFAULT `normal` | `normal` / `quality_compensation` |
| `quality_status` | VARCHAR(30) NOT NULL DEFAULT `normal` | `normal` / `reported` / `replaced` / `followup_pending` |

说明：

- 普通生成：`root_generation_id = NULL`，`regeneration_index = 0`，`billing_mode = normal`。
- 第一次补生成 B：`source_generation_id = A.id`，`root_generation_id = A.id`，`regeneration_index = 1`。
- 第二次补生成 C：`source_generation_id = B.id`，`root_generation_id = A.id`，`regeneration_index = 2`。

### 8.2 generation_feedback_cases

新增 `generation_feedback_cases` 表。

字段建议：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT PK | 主键 |
| `case_no` | VARCHAR(32) UNIQUE | 对外 case 编号 |
| `user_id` | BIGINT | 用户 |
| `root_generation_id` | BIGINT UNIQUE | 原始收费图，一个 root 只能有一个 case |
| `latest_generation_id` | BIGINT NULL | 当前最新补生成图 |
| `topic` | VARCHAR(255) | 原始 topic 快照 |
| `normalized_topic` | VARCHAR(255) | 归一化 topic，用于统计 |
| `scene_key` | VARCHAR(64) | topic/style/aspect/provider 组合 hash |
| `prompt_hash` | VARCHAR(64) NULL | 原始 prompt hash |
| `style` | VARCHAR(50) | 风格 |
| `provider` | VARCHAR(30) | provider |
| `aspect_ratio` | VARCHAR(20) | 图片比例 |
| `status` | VARCHAR(30) | 状态 |
| `auto_regeneration_attempt_count` | INT | 创建过多少次补生成任务 |
| `auto_regeneration_success_count` | INT | 成功补生成图数量 |
| `max_auto_regenerations` | INT | 默认 5 |
| `refunded_credits` | INT | 已退 credits |
| `refunded_at` | DATETIME NULL | 退积分时间 |
| `contact_email` | VARCHAR(191) NULL | 用户留下的邮箱 |
| `contact_phone` | VARCHAR(20) NULL | 用户留下的手机号 |
| `notify_channel` | VARCHAR(20) NULL | `sms` / `email` / `both` |
| `notify_status` | VARCHAR(30) NULL | `not_required` / `pending` / `sent` / `failed` |
| `followup_note` | VARCHAR(1000) NULL | 用户补充说明或后台备注 |
| `created_at` | DATETIME | 创建时间 |
| `updated_at` | DATETIME | 更新时间 |
| `last_reported_at` | DATETIME NULL | 最后一次用户反馈时间 |
| `resolved_at` | DATETIME NULL | 后台标记解决时间 |
| `closed_at` | DATETIME NULL | 关闭时间 |

状态建议：

| 状态 | 含义 |
| --- | --- |
| `auto_regenerating` | 仍在 5 次内，系统可自动补生成 |
| `waiting_generation` | 已创建补生成任务，等待完成 |
| `needs_followup` | 已达到 5 次，需要后台处理 |
| `resolved` | 后台已处理完成 |
| `closed` | 已关闭，不再处理 |

### 8.3 generation_feedback_events

新增 `generation_feedback_events` 表。

字段建议：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT PK | 主键 |
| `event_no` | VARCHAR(32) UNIQUE | 对外 event 编号 |
| `case_id` | BIGINT | 所属 case |
| `user_id` | BIGINT | 用户 |
| `reported_generation_id` | BIGINT | 用户反馈哪张图 |
| `created_generation_id` | BIGINT NULL | 本次反馈触发的新补生成图 |
| `event_type` | VARCHAR(30) | `user_report` / `contact_submitted` / `admin_note` / `resolved` |
| `feedback_round` | INT | 第几轮用户反馈 |
| `problem_type` | VARCHAR(50) | 问题类型 |
| `problem_note` | VARCHAR(1000) NULL | 用户备注 |
| `image_url_snapshot` | VARCHAR(500) NULL | 被反馈图片 URL 快照 |
| `topic_snapshot` | VARCHAR(255) | topic 快照 |
| `input_payload_snapshot` | JSON NULL | inputPayload 快照 |
| `expand_result_snapshot` | JSON NULL | expandResult 快照 |
| `prompt_snapshot` | LONGTEXT NULL | 实际图片 prompt 快照 |
| `generate_result_summary` | JSON NULL | model/upstream/attempts/timings 等摘要 |
| `provider` | VARCHAR(30) NULL | provider |
| `model` | VARCHAR(100) NULL | model |
| `upstream` | VARCHAR(50) NULL | upstream |
| `request_id` | VARCHAR(128) NULL | 图片模型 requestId |
| `created_at` | DATETIME | 创建时间 |

### 8.4 为什么要复制 prompt 快照

不能只引用 `generation_records.generateResult`，因为：

- 后续可能清理 payload。
- 后续可能修正 prompt 结构。
- 图片 URL 可能变化。
- 调查问题时要看“当时到底给模型发了什么”。

反馈 event 必须保存快照：

- 用户原始 topic。
- inputPayload。
- expandResult。
- generateResult 里的 prompt。
- provider/model/upstream。
- attempts 摘要。
- 图片 URL。

## 9. 后端服务设计

新增服务文件建议：

```text
src/server/services/generation-feedback-service.ts
```

### 9.1 核心方法

#### submitGenerationQualityFeedback

用途：

- 用户点击“图片有误”。
- 退积分。
- 记录 event。
- 5 次内创建免费补生成。
- 超过 5 次返回需要联系方式。

输入：

| 字段 | 说明 |
| --- | --- |
| `userId` | 当前用户 |
| `generationNo` | 被反馈图片 |
| `problemType` | 问题类型 |
| `problemNote` | 用户备注 |
| `requestId` | 前端幂等 id |

输出：

| 字段 | 说明 |
| --- | --- |
| `case` | case 摘要 |
| `event` | event 摘要 |
| `nextAction` | `regenerating` / `contact_required` / `already_processing` |
| `generation` | 新补生成 generation，可为空 |

事务内步骤：

1. 锁定被反馈 generation。
2. 校验用户归属。
3. 校验状态是 `success`。
4. 找 root generation。
5. 锁定或创建 case。
6. 防重复提交：同一张 `reported_generation_id` 已经有 `user_report` event 时，返回已有结果。
7. 如果 case 没退过积分，写 `generation_quality_refund` 账本。
8. 保存 feedback event 和 prompt 快照。
9. 如果 `auto_regeneration_success_count >= 5`，把 case 改为 `needs_followup`，返回 `contact_required`。
10. 否则创建免费补生成 generation，状态 `processing` 或 `queued`。
11. 更新 case latest_generation_id、attempt_count、status。

事务外步骤：

1. 使用 Next `after()` 或后台任务调用 `processGeneration(newGeneration.id)`。
2. 生成完成后更新 case 的 success count。

#### submitGenerationFeedbackContact

用途：

- 达到 5 次后保存手机号/邮箱和通知方式。

输入：

| 字段 | 说明 |
| --- | --- |
| `userId` | 当前用户 |
| `caseNo` | case 编号 |
| `email` | 邮箱 |
| `phone` | 手机 |
| `notifyChannel` | 通知方式 |
| `note` | 补充说明 |

规则：

- 邮箱和手机号至少填一个。
- case 必须属于当前用户。
- case 状态必须是 `needs_followup`，或允许重复更新联系方式。
- 保存 `notifyStatus = pending`。
- 不发送实际通知。

#### markFeedbackCaseResolved

Superadmin 使用。

用途：

- 后台标记 case 已处理。
- 可填写后台备注。

第一期不需要真正把图片推给用户，只记录解决状态。

### 9.2 和 processGeneration 的关系

需要在生成完成后同步反馈 case：

- 如果 generation 是 `billing_mode = quality_compensation`。
- 生成成功后，找到 case。
- `auto_regeneration_success_count += 1`。
- case status 从 `waiting_generation` 变回 `auto_regenerating`。
- latest_generation_id 指向成功图。

如果补生成失败：

- generation 标记 failed。
- case status 可设为 `auto_regenerating` 或 `waiting_generation_failed`。
- 不增加 success count。
- 不退积分。

建议第一期增加一个轻量方法：

```text
syncFeedbackCaseAfterGenerationProcessed(generationId)
```

由 `processGeneration` 成功或失败后调用。

## 10. API 设计

### 10.1 用户提交质量反馈

```text
POST /api/generations/[generationNo]/quality-feedback
```

请求体：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `problemType` | string | 问题类型 |
| `problemNote` | string | 用户备注 |
| `requestId` | string | 幂等 id |

返回：

```text
{
  case: {...},
  event: {...},
  nextAction: "regenerating" | "contact_required" | "already_processing",
  generation: {...} | null
}
```

错误：

| 状态码 | 场景 |
| --- | --- |
| 400 | 参数错误、图片不是 success |
| 401 | 未登录 |
| 403 | 不是本人图片 |
| 404 | generation 不存在 |
| 409 | 当前已有补生成任务处理中 |

### 10.2 提交联系方式

```text
POST /api/generation-feedback-cases/[caseNo]/contact
```

请求体：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `email` | string | 邮箱 |
| `phone` | string | 手机号 |
| `notifyChannel` | string | `sms` / `email` / `both` |
| `note` | string | 补充说明 |

返回：

```text
{
  case: {...}
}
```

### 10.3 Superadmin 列表

```text
GET /api/admin-superadmin/generation-feedback-cases
```

查询参数：

| 参数 | 说明 |
| --- | --- |
| `status` | 状态筛选 |
| `email` | 用户邮箱 |
| `phone` | 用户手机号 |
| `problemType` | 问题类型 |
| `provider` | provider |
| `sceneKey` | 场景 key |
| `page` | 页码 |
| `pageSize` | 每页数量 |

### 10.4 Superadmin 详情

```text
GET /api/admin-superadmin/generation-feedback-cases/[caseNo]
```

返回：

- case 基础信息。
- 用户信息。
- 原始 generation。
- 最新 generation。
- 所有 feedback events。
- 所有补生成 generation 时间线。
- prompt 快照。
- 账本关联。

### 10.5 Superadmin 统计

```text
GET /api/admin-superadmin/generation-feedback-stats
```

返回：

- 总 case 数。
- 待跟进数。
- 已退 credits。
- 今日反馈数。
- 高反馈用户排行。
- 高问题场景排行。
- 高问题 prompt 排行。
- 达 5 次上限 case 列表。

## 11. 前端 UI 设计

### 11.1 Workbench 生成结果区

当前结果区在 `components/workbench.tsx`，生成成功后有：

- 下载
- 重新生成

建议改为：

- 下载
- 图片有误
- 再生成一张

按钮语义：

| 按钮 | 行为 |
| --- | --- |
| 下载 | 下载当前图片 |
| 图片有误 | 打开质量反馈弹窗 |
| 再生成一张 | 普通付费生成，不退积分 |

如果当前图是补生成图：

- 仍显示 `图片有误`，直到该 case 达到 5 次。
- 达到 5 次后，按钮文案可变为 `提交人工跟进`。

### 11.2 质量反馈弹窗

弹窗组件建议独立：

```text
components/generation/generation-quality-feedback-dialog.tsx
```

弹窗状态：

| 状态 | UI |
| --- | --- |
| `report` | 选择问题类型和备注 |
| `submitting` | 提交中 |
| `regenerating` | 已退积分，正在补生成 |
| `contact_required` | 达 5 次，收集联系方式 |
| `submitted_contact` | 已记录，等待通知 |

问题类型选项：

- 文字标注错误
- 英文拼写错误
- 中文解释错误
- 画面不符合场景
- 排版遮挡或文字不清
- 其他

第一期可以用 radio/select，不需要复杂表单。

### 11.3 History 图片列表

当前历史页操作区只有下载。

建议成功图片增加：

- 下载
- 图片有误

状态展示：

| 图片状态 | 展示 |
| --- | --- |
| 普通成功图 | `图片有误` 可点 |
| 已反馈且已被替换 | `已反馈`，可跳转最新补生成图 |
| 最新补生成图 | `图片有误` 可点 |
| 达 5 次上限 | `已记录` 或 `提交联系方式` |
| failed/queued/processing | 不显示质量反馈入口 |

### 11.4 Batch 卡片

批量结果卡片在 `components/generation/batch-generation-card.tsx`。

建议成功项增加：

- 下载
- 图片有误

注意：

- 补生成图不要直接改变原批次 `totalCount`。
- 批次统计仍按原批次数量。
- 卡片可以展示“这张图已有补生成版本”，并优先显示最新补生成图。
- ZIP 导出第一期可以仍导出原成功图，第二期再支持导出替换后的最新图。

为了快速上线，批量可以分两步：

1. 第一期只在单张结果页和历史页支持质量反馈。
2. 第二期再接入批量卡片和 ZIP 替换逻辑。

## 12. Superadmin 设计

新增页面建议：

```text
app/admin-superadmin/generation-feedbacks/page.tsx
```

如果当前 Superadmin 只有单页 dashboard，也可以先在 `components/admin-superadmin` 里新增一个 tab/section。

### 12.1 列表页

列表字段：

| 字段 | 说明 |
| --- | --- |
| 状态 | 自动补生成中、待跟进、已解决、已关闭 |
| 用户 | 邮箱、手机号、用户 ID |
| 场景 | topic |
| 问题类型 | 最近一次问题类型 |
| 反馈次数 | event 数 |
| 自动补生成 | `successCount / 5` |
| 已退 credits | refundedCredits |
| provider/model | 生成线路 |
| 最新图片状态 | success/failed/processing |
| 创建时间 | case 创建时间 |
| 最后反馈 | lastReportedAt |
| 操作 | 查看详情、标记解决、关闭 |

筛选：

- 状态
- 用户邮箱
- 用户手机号
- 问题类型
- provider
- 是否达到 5 次
- 日期范围

### 12.2 详情页

详情页要帮助排查“为什么这个场景一直错”。

展示区块：

1. Case 基础信息
   - caseNo
   - 状态
   - 用户
   - topic
   - style/provider/aspectRatio
   - 已退 credits
   - 自动补生成次数

2. 图片时间线
   - 原始图 A
   - 补生成 B/C/D/E/F
   - 每张图状态、生成时间、用户是否反馈

3. 用户反馈记录
   - 第几轮
   - 问题类型
   - 用户备注
   - 反馈时间

4. Prompt 快照
   - 原始 topic
   - expanded scene
   - words
   - prompt_snapshot
   - prompt_hash

5. 模型调用信息
   - provider
   - upstream
   - model
   - requestId
   - attempts
   - timings

6. 联系方式
   - phone
   - email
   - notifyChannel
   - notifyStatus

7. 后台备注
   - 追加 admin note
   - 标记已解决
   - 标记关闭

### 12.3 统计页

Superadmin 至少需要三组排行。

#### 高反馈用户排行

目的：看哪个账号反馈最多，识别真实重度用户或滥用用户。

字段：

| 字段 | 说明 |
| --- | --- |
| 用户 | 邮箱/手机号 |
| 总反馈次数 | events 数 |
| 反馈 case 数 | 不同原始图数量 |
| 涉及场景数 | distinct sceneKey |
| 达上限 case 数 | needs_followup 数 |
| 成功生成总数 | 用户所有 success generation 数 |
| 反馈率 | feedback cases / success generations |

#### 高问题场景排行

目的：看哪个场景或 prompt 最容易出错。

字段：

| 字段 | 说明 |
| --- | --- |
| normalizedTopic | 归一化场景 |
| sceneKey | 场景 hash |
| case 数 | 有多少原始图反馈 |
| event 数 | 总反馈次数 |
| 涉及用户数 | distinct user |
| 达上限数 | needs_followup |
| 常见问题类型 | top problemType |

#### 高问题 prompt 排行

目的：判断是 prompt 模板问题还是模型偶发问题。

字段：

| 字段 | 说明 |
| --- | --- |
| promptHash | prompt hash |
| topic 示例 | 一个样例 topic |
| case 数 | 关联 case 数 |
| event 数 | 反馈次数 |
| provider/model | 模型 |
| 达上限数 | 5 次仍失败数量 |

## 13. 归一化与统计口径

### 13.1 normalizedTopic

用于把用户输入的轻微格式差异合并。

规则建议：

- trim。
- 多空格合并。
- 英文转小写。
- 去掉列表符号。
- 中文标点归一化。
- 最长截断 255。

### 13.2 sceneKey

用于统计“同一个场景”的问题。

建议组成：

```text
hash(normalizedTopic + style + aspectRatio + provider)
```

如果后续发现 provider 不该参与场景归类，可以新增 `semanticSceneKey`：

```text
hash(normalizedTopic + style + aspectRatio)
```

### 13.3 promptHash

用于统计“同一个图片 prompt”的问题。

建议：

```text
sha256(prompt_snapshot)
```

如果 prompt 为空，则为 null。

## 14. 幂等与并发

必须处理重复点击。

建议：

- 前端每次提交带 `requestId`。
- feedback event 保存 `requestId` 或在 case/event 中增加唯一约束。
- 同一张 `reported_generation_id` 只能有一条有效的 `user_report` event。
- 如果用户重复提交同一张图，返回已有 case 和已有新 generation。
- 如果当前 case 已有补生成任务 `queued/processing`，返回 `already_processing`，不再创建新的。

事务锁：

- 提交反馈时锁定 reported generation。
- 锁定 case。
- 退积分和创建补生成 generation 必须在同一个事务中完成。

## 15. 权限与风控

用户侧：

- 只能反馈自己的 generation。
- 只有 `success` 状态可以反馈质量问题。
- 普通 failed 图走现有失败退回和重试，不走质量反馈。
- 已关闭 case 不能继续反馈。

风控第一期只做记录，不拦截：

- Superadmin 展示高反馈用户排行。
- 记录用户反馈率。
- 后续可以增加阈值，例如反馈率异常时进入人工审核，不自动补生成。

## 16. 通知设计

第一期不做真实短信和邮件发送。

只保存：

- `contact_email`
- `contact_phone`
- `notify_channel`
- `notify_status = pending`

后续接入通知时：

- 新增 notification job worker。
- 扫描 `notify_status = pending` 且 case resolved。
- 根据 notifyChannel 发送短信或邮件。
- 发送成功改为 `sent`。
- 失败改为 `failed` 并记录错误。

## 17. 推进计划

### Phase 1：数据和后端闭环

目标：接口能退积分、记录反馈、免费补生成、5 次后要求联系方式。

任务：

1. 更新 `src/server/db/schema.ts`，增加 lineage 字段和 feedback 表。
2. 更新 `drizzle/0001_init.sql`，加入新表和补列。
3. 新增 `generation-feedback-service.ts`。
4. 新增用户 API：
   - `POST /api/generations/[generationNo]/quality-feedback`
   - `POST /api/generation-feedback-cases/[caseNo]/contact`
5. 修改 `processGeneration`：
   - 支持 `costCredits = 0` 失败不写 0 credits refund。
   - 补生成完成后同步 case success count。
6. 增加类型定义。

验收：

- 第一次反馈会退积分。
- 新补生成图 `cost = 0`。
- 同一 case 不会重复退积分。
- 第 6 次反馈返回 `contact_required`。
- 重复点击不会创建重复补生成任务。

### Phase 2：用户侧 UI

目标：用户能在页面完成反馈和补生成。

任务：

1. 新增 `GenerationQualityFeedbackDialog`。
2. 在 `components/workbench.tsx` 替换当前结果区按钮：
   - 下载
   - 图片有误
   - 再生成一张
3. 在 `app/dashboard/history/page.tsx` 成功图片操作区加 `图片有误`。
4. 反馈成功后刷新：
   - wallet balance
   - generations
   - 当前结果图状态
5. 达 5 次后展示联系方式表单。

验收：

- 用户能看到“已退回 credits，正在免费重新生成”。
- 余额刷新正确。
- 历史页能看到新补生成记录。
- 达上限后能提交手机号/邮箱。

### Phase 3：Superadmin 列表和详情

目标：后台能看清楚谁反馈多、哪个场景错多、prompt 是什么。

任务：

1. 新增 Superadmin API：
   - `GET /api/admin-superadmin/generation-feedback-cases`
   - `GET /api/admin-superadmin/generation-feedback-cases/[caseNo]`
   - `GET /api/admin-superadmin/generation-feedback-stats`
2. 新增页面：
   - `/admin-superadmin/generation-feedbacks`
3. 列表支持筛选、分页。
4. 详情展示时间线和 prompt 快照。
5. 统计展示：
   - 高反馈用户排行
   - 高问题场景排行
   - 高问题 prompt 排行
   - 达 5 次待跟进 case

验收：

- Superadmin 能看到完整 case。
- 能看到每次反馈的 prompt snapshot。
- 能看到用户维度和场景维度统计。
- 能标记 resolved/closed。

### Phase 4：批量页接入

目标：批量生成里的成功图也能反馈。

任务：

1. 在 `BatchGenerationCard` 增加 `图片有误`。
2. 批次详情中展示替换链。
3. 明确 ZIP 导出策略：
   - 第一版仍导出原批次成功图。
   - 第二版可导出最新补生成图。

验收：

- 批量单图可反馈。
- 不影响批次 total/success/failed 统计。
- 不破坏现有失败项重试。

## 18. 最快 MVP 路径

如果希望最快上线，建议先做最小闭环：

1. 只支持单张结果页和历史页，不接批量页。
2. 只做一个问题类型下拉和一个备注输入。
3. Superadmin 先做列表和详情，不做复杂图表。
4. 统计先做三个 SQL 聚合表格：
   - 用户排行
   - 场景排行
   - 达 5 次 case
5. 邮件短信只存 pending，不发送。

这样可以先收集真实数据，再决定后续是否做自动通知、prompt 优化、风控审核。

## 19. 测试清单

### 后端测试

| 场景 | 期望 |
| --- | --- |
| 普通成功图第一次反馈 | 退积分、创建 case、创建免费补生成 |
| 同一图重复提交 | 不重复退积分、不重复创建补生成 |
| 补生成图反馈 | 不再退积分，继续创建下一张 |
| 达 5 次后反馈 | 不创建新图，返回 contact_required |
| failed 图反馈 | 返回错误 |
| 别人的图反馈 | 返回 404 或 403 |
| 补生成失败 | 不写 0 credits 退款账本 |
| 联系方式只有邮箱 | 可提交 |
| 联系方式只有手机号 | 可提交 |
| 联系方式都为空 | 拒绝 |

### 前端测试

| 页面 | 测试 |
| --- | --- |
| Workbench | 成功图显示“图片有误” |
| Workbench | 提交后显示补生成中 |
| Workbench | 余额刷新 |
| History | 成功图可反馈 |
| History | 已反馈图显示状态 |
| Contact dialog | 达 5 次后弹联系方式 |
| Superadmin 列表 | 能筛选 needs_followup |
| Superadmin 详情 | 能看到 prompt 快照 |

### 回归测试

- 普通生成仍然扣积分。
- 普通生成失败仍然退积分。
- 批量失败重试不受影响。
- 下载图片不受影响。
- 水印预览和下载不受影响。
- 钱包账本余额前后正确。

## 20. 风险和处理

| 风险 | 处理 |
| --- | --- |
| 用户滥用“图片有误” | 先统计，后续按反馈率做风控 |
| 反复退积分 | case 级别只退一次 |
| 5 次统计不准 | 区分 attempt count 和 success count |
| prompt 快照太大 | 只存文本 prompt 和摘要，不存 base64 |
| 批量 ZIP 替换复杂 | 批量第二期再做 |
| Superadmin 页面过重 | 先列表/详情/三个排行，图表后置 |
| 通知未发送导致误解 | 文案写“处理完成后通知”，第一期只记录 pending |

## 21. 推荐第一版文件改动清单

后端：

- `src/server/db/schema.ts`
- `drizzle/0001_init.sql`
- `src/server/services/generation-feedback-service.ts`
- `src/server/services/generation-service.ts`
- `app/api/generations/[generationNo]/quality-feedback/route.ts`
- `app/api/generation-feedback-cases/[caseNo]/contact/route.ts`
- `types/generator.ts`
- `types/user.ts`

前端：

- `components/generation/generation-quality-feedback-dialog.tsx`
- `components/workbench.tsx`
- `app/dashboard/history/page.tsx`
- `lib/auth-context.tsx`

Superadmin：

- `app/api/admin-superadmin/generation-feedback-cases/route.ts`
- `app/api/admin-superadmin/generation-feedback-cases/[caseNo]/route.ts`
- `app/api/admin-superadmin/generation-feedback-stats/route.ts`
- `app/admin-superadmin/generation-feedbacks/page.tsx`
- `components/admin-superadmin/*`

后续批量：

- `components/generation/batch-generation-card.tsx`
- `components/generation/batch-result-panel.tsx`
- 批量导出服务按最新补生成图导出。

## 22. 一句话执行顺序

先把数据链路打通，再做用户弹窗，最后做 Superadmin 分析。

推荐顺序：

```text
DB schema -> feedback service -> user API -> processGeneration 同步 -> Workbench UI -> History UI -> Superadmin API -> Superadmin 页面 -> 批量页
```

这条路线可以最快验证核心产品体验，同时保留足够的审计数据，后续无论是做人工处理、短信邮件、prompt 优化还是风控，都有数据基础。
