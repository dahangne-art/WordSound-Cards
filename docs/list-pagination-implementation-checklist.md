# 列表分页补齐代码与验收 Checklist

日期：2026-04-27

完成勾选说明：以下勾选表示分页方案已在代码层面实现并通过 pnpm exec tsc --noEmit 与 pnpm build；真实业务数据下的逐项验收仍需在对应环境中操作页面确认。

关联文档：

- `docs/list-pagination-implementation-plan.md`

## 1. 使用说明

这份 checklist 只覆盖两类内容：

1. 代码层面：需要新增、修改、对齐的类型、工具、服务、接口、页面状态和组件。
2. 验收层面：页面行为、接口返回、交互边界是否符合分页目标。

本文件不包含最终测试命令，也不把“跑构建/跑测试”作为完成项。具体自动化验证由实施者在真实环境里另行执行。

## 2. 全局约束

- [x] 不引入新的分页依赖库。
- [x] 不重命名现有业务列表字段，例如 `users`、`orders`、`generations`、`records`。
- [x] 新增统一 `pagination` 字段，而不是第一期强行把所有列表改成 `items`。
- [x] 服务层可以内部返回 `{ items, pagination }`，API 层再映射回原字段名。
- [x] 每个列表的 `count` 查询必须和列表查询使用同一组筛选条件。
- [x] 多表页面必须使用独立分页状态，不能共用一个 `page`。
- [x] 筛选条件变化后必须回到第一页。
- [x] 删除、作废、启停、补单、发布、下线等变更操作后必须刷新当前列表。
- [x] 当前页被操作清空时，如果 `page > 1`，页面需要回退上一页再加载。
- [x] 配置型小列表第一期可以不做分页，但要在代码审查时明确跳过原因。

## 3. 公共类型与工具

### 3.1 新增分页类型

目标文件：

```text
types/pagination.ts
```

代码层面：

- [x] 新增 `PaginationMeta` 类型。
- [x] `PaginationMeta.page` 使用 `number`。
- [x] `PaginationMeta.pageSize` 使用 `number`。
- [x] `PaginationMeta.total` 使用 `number`。
- [x] `PaginationMeta.totalPages` 使用 `number`。
- [x] `PaginationMeta.hasPrev` 使用 `boolean`。
- [x] `PaginationMeta.hasNext` 使用 `boolean`。
- [x] 可选新增 `PaginatedResult<T>` 类型。
- [x] 类型命名不要和 UI 组件 `Pagination` 冲突。

验收层面：

- [x] 页面请求响应类型都引用统一 `PaginationMeta`。
- [x] 不同页面没有各自复制一份不一致的 pagination 类型。
- [x] `pagination` 字段结构在所有已改造接口里一致。

### 3.2 新增后端分页工具

目标文件：

```text
src/server/utils/pagination.ts
```

代码层面：

- [x] 新增 `parsePaginationParams(searchParams, options)`。
- [x] `page` 非数字时回退到 `1`。
- [x] `page` 小于 `1` 时修正为 `1`。
- [x] `page` 有小数时取整数。
- [x] `pageSize` 非数字时回退到默认值。
- [x] `pageSize` 小于 `1` 时修正为 `1`。
- [x] `pageSize` 大于最大值时 clamp 到最大值。
- [x] 返回 `offset = (page - 1) * pageSize`。
- [x] 新增 `buildPaginationMeta({ page, pageSize, total })`。
- [x] `total` 小于 `0` 或非法时修正为 `0`。
- [x] `totalPages` 至少为 `1`。
- [x] `hasPrev` 等于 `page > 1`。
- [x] `hasNext` 等于 `page < totalPages`。
- [x] 普通列表默认 `pageSize = 20`。
- [x] 普通列表最大 `pageSize = 100`。
- [x] 批次类列表最大 `pageSize = 50`。

验收层面：

- [x] API route 不再散落 `Number(searchParams.get("page") || "1")` 这类重复解析。
- [x] 非法 `page/pageSize` 不会导致负 offset。
- [x] 空列表返回 `total = 0` 且 `totalPages = 1`。
- [x] 后端所有已改造接口的分页边界表现一致。

### 3.3 新增前端分页控件

目标文件：

```text
components/pagination-controls.tsx
```

代码层面：

- [x] 接收 `pagination: PaginationMeta`。
- [x] 接收 `disabled?: boolean`。
- [x] 接收 `onPageChange: (page: number) => void`。
- [x] 显示总条数。
- [x] 显示当前页和总页数。
- [x] 提供首页按钮。
- [x] 提供上一页按钮。
- [x] 提供下一页按钮。
- [x] 提供末页按钮。
- [x] 首页和上一页在第一页禁用。
- [x] 下一页和末页在最后一页禁用。
- [x] `disabled` 为 true 时所有分页按钮不可点击。
- [x] 点击按钮时只传目标页码，不直接发请求。
- [x] 使用项目已有 `Button`。
- [x] 可复用 `components/ui/pagination.tsx`，但不要把业务状态写进基础 UI 文件。
- [x] 文案保持中文。
- [x] 组件不要依赖具体业务字段名。

验收层面：

- [x] 所有列表页分页控件视觉和交互一致。
- [x] 第一页不会触发上一页请求。
- [x] 最后一页不会触发下一页请求。
- [x] 加载中重复点击不会产生混乱页码。
- [x] 控件在桌面和移动宽度下不挤压表格内容。

## 4. 后端服务层通用改造清单

每个 `list*` 服务函数都按以下 checklist 处理。

代码层面：

- [x] 服务函数输入保留 `page?: number`。
- [x] 服务函数输入保留 `pageSize?: number`。
- [x] 在服务层 clamp `page/pageSize`，不要只依赖 API 层。
- [x] 提取 `where` 常量，避免列表查询和 count 查询条件不一致。
- [x] 原有排序不变。
- [x] 原有 select 字段不变。
- [x] 原有 join 关系不变。
- [x] 原有筛选逻辑不变。
- [x] 新增 count 查询。
- [x] count 查询与 rows 查询并行执行。
- [x] 返回 `{ items, pagination }`。
- [x] 如果原服务返回序列化后的数组，继续在服务层序列化 `items`。
- [x] 如果原服务返回原始 rows 供 API 层序列化，继续让 API 层序列化 `items`。
- [x] 不把 `success` 写入服务层返回，`success` 仍由 `ok()` 负责。

验收层面：

- [x] `pagination.total` 是当前筛选条件下的总条数。
- [x] `pagination.pageSize` 是后端实际使用的 pageSize，不是用户传入的非法原值。
- [x] `pagination.page` 是后端实际使用的 page。
- [x] 第一页和第二页数据不重复，除非底层数据刚好重复。
- [x] 最后一页数据量允许小于 pageSize。

## 5. API Route 通用改造清单

每个列表 API route 都按以下 checklist 处理。

代码层面：

- [x] 使用 `parsePaginationParams` 解析分页参数。
- [x] 将解析后的 `page/pageSize` 传给服务层。
- [x] 接收服务层 `{ items, pagination }`。
- [x] API 返回保留原列表字段名。
- [x] API 返回新增 `pagination`。
- [x] 原有鉴权逻辑不变。
- [x] 原有 `Cache-Control` 头不随意删除。
- [x] 原有错误处理逻辑不变。
- [x] 如果接口有多个列表，给每个列表独立 pagination 字段，不能只返回一个泛用 `pagination`。

多列表接口命名建议：

- [x] `recordsPagination`
- [x] `rebatePagination`
- [x] `generationsPagination`
- [x] `generationGroupsPagination`
- [x] `codesPagination`

验收层面：

- [x] 不传分页参数时返回第一页。
- [x] 传 `page=2` 时 API 返回 `pagination.page = 2`。
- [x] 传超大 `pageSize` 时 API 返回 clamp 后的 `pagination.pageSize`。
- [x] 老字段如 `users/orders/records` 仍然存在。
- [x] 前端旧读取字段不会因为新增分页字段而直接崩溃。

## 6. 前端页面通用改造清单

每个单列表页面都按以下 checklist 处理。

代码层面：

- [x] 引入 `PaginationMeta`。
- [x] 引入 `PaginationControls`。
- [x] 新增 `PAGE_SIZE` 常量。
- [x] 新增 `page` state。
- [x] 新增 `pagination` state。
- [x] 请求参数里设置 `page`。
- [x] 请求参数里设置 `pageSize`。
- [x] 请求响应类型包含 `pagination`。
- [x] 请求成功后写入列表数据。
- [x] 请求成功后写入 `pagination`。
- [x] 搜索/筛选按钮点击时先把页码设为 `1`。
- [x] 分页控件点击时更新页码并重新加载。
- [x] 加载状态传给分页控件 `disabled`。
- [x] 表格下方渲染分页控件。
- [x] 空列表状态仍然显示清楚。
- [x] 变更操作后刷新当前页。
- [x] 变更操作导致当前页为空时处理回退上一页。

验收层面：

- [x] 页面首次打开显示第一页。
- [x] 翻到下一页后筛选条件仍然保留。
- [x] 搜索后从第一页开始显示结果。
- [x] 清空搜索后从第一页开始显示全部结果。
- [x] 当前页码和总页数显示正确。
- [x] 总条数显示正确。
- [x] loading 时分页按钮不会造成重复请求。
- [x] 列表为空时不会显示“第 1 / 0 页”。

## 7. 多表页面通用改造清单

代码层面：

- [x] 每个表都有自己的 `page` state。
- [x] 每个表都有自己的 `pagination` state。
- [x] 每个表都有自己的加载函数，或加载函数明确接收目标列表类型。
- [x] 一个表翻页不触发另一个表翻页。
- [x] 共享筛选条件变化时，相关表全部回第一页。
- [x] 只刷新其中一个表时，不覆盖另一个表的列表数据。
- [x] 每个表格下方都渲染自己的分页控件。

验收层面：

- [x] 翻兑换记录页码不会改变兑换码列表页码。
- [x] 翻邀请码列表页码不会改变邀请记录页码。
- [x] 筛选条件变化后两个列表都回第一页。
- [x] 两个表加载状态互不误导。

## 8. 管理后台页面 Checklist

### 8.1 用户管理

文件：

```text
app/admin/users/page.tsx
app/api/admin/users/route.ts
src/server/services/user-service.ts
```

代码层面：

- [x] `listAdminUsers` 返回 `{ items, pagination }`。
- [x] `listAdminUsers` count 查询包含 `email` 条件。
- [x] `listAdminUsers` count 查询包含 `role` 条件。
- [x] `listAdminUsers` count 查询包含 `status` 条件。
- [x] `/api/admin/users` 返回 `{ users, pagination }`。
- [x] 页面请求传 `page`。
- [x] 页面请求传 `pageSize`。
- [x] 搜索邮箱时重置到第一页。
- [x] 启用/禁用后刷新当前页。
- [x] 调账后刷新当前页。
- [x] 表格下方增加分页控件。

验收层面：

- [x] 用户超过 20 条时能查看第二页。
- [x] 邮箱筛选后的总数是筛选后的总数。
- [x] 禁用用户后当前页状态更新。
- [x] 调账后钱包余额更新且页码不乱跳。

### 8.2 订单管理

文件：

```text
app/admin/orders/page.tsx
app/api/admin/orders/route.ts
src/server/services/order-service.ts
```

代码层面：

- [x] `listAdminOrders` 返回 `{ items, pagination }`。
- [x] count 查询包含 `status` 条件。
- [x] count 查询包含 `payChannel` 条件。
- [x] count 查询包含 `userId` 条件。
- [x] count 查询包含 `email` 条件。
- [x] count 查询包含 `dateFrom` 条件。
- [x] count 查询包含 `dateTo` 条件。
- [x] `/api/admin/orders` 返回 `{ orders, pagination }`。
- [x] 页面筛选请求传 `page/pageSize`。
- [x] 点击筛选后回到第一页。
- [x] 人工补单后刷新当前页。
- [x] 保持订单详情链接不变。

验收层面：

- [x] 订单列表可翻页。
- [x] 日期筛选后分页总数正确。
- [x] 状态筛选后下一页仍保留状态条件。
- [x] 人工补单后该订单状态更新。

### 8.3 积分账本

文件：

```text
app/admin/ledger/page.tsx
app/api/admin/ledger/route.ts
src/server/services/wallet-service.ts
```

代码层面：

- [x] `listAdminWalletLedger` 返回 `{ items, pagination }`。
- [x] count 查询包含 `userEmail` 条件。
- [x] count 查询包含 `changeType` 条件。
- [x] `/api/admin/ledger` 返回 `{ ledger, pagination }`。
- [x] 页面请求传 `page/pageSize`。
- [x] 筛选后回第一页。
- [x] 表格下方加分页控件。

验收层面：

- [x] 账本能翻到第一页以外。
- [x] 按邮箱筛选后页码总数正确。
- [x] 按变动类型筛选后翻页仍保留类型条件。

### 8.4 公告管理

文件：

```text
app/admin/announcements/page.tsx
app/api/admin/announcements/route.ts
src/server/services/announcement-service.ts
```

代码层面：

- [x] `listAdminAnnouncements` 返回 `{ items, pagination }`。
- [x] count 查询包含 `status` 条件。
- [x] count 查询包含 `keyword` 条件。
- [x] `/api/admin/announcements` 返回 `{ announcements, pagination }`。
- [x] 页面请求传 `page/pageSize`。
- [x] 按标题筛选后回第一页。
- [x] 按状态筛选后回第一页。
- [x] 新建公告保存后刷新列表。
- [x] 编辑公告保存后刷新当前页。
- [x] 发布公告后刷新当前页。
- [x] 下线公告后刷新当前页或回退上一页。

验收层面：

- [x] 公告列表能翻页。
- [x] 草稿/已发布/已下线筛选后分页正确。
- [x] 下线当前页最后一条时页面不空卡。

### 8.5 生成记录与批次排查

文件：

```text
app/admin/generations/page.tsx
app/api/admin/generations/route.ts
app/api/admin/generation-batches/route.ts
src/server/services/generation-service.ts
src/server/services/generation-batch-service.ts
```

代码层面：

- [x] `listAdminGenerations` 返回 `{ items, pagination }`。
- [x] `listAdminGenerationBatches` 返回 `{ items, pagination }`。
- [x] 生成记录 count 查询包含 `userId` 条件。
- [x] 生成记录 count 查询包含 `email` 条件。
- [x] 生成记录 count 查询包含 `status` 条件。
- [x] 生成记录 count 查询包含 `generationNo` 条件。
- [x] 生成记录 count 查询包含 `groupNo` 条件。
- [x] 批次 count 查询包含 `email` 条件。
- [x] 批次 count 查询包含 `status` 条件。
- [x] 批次 count 查询包含 `batchNo` 条件。
- [x] `/api/admin/generations` 返回 `{ generations, pagination }`。
- [x] `/api/admin/generation-batches` 返回 `{ batches, pagination }`。
- [x] 页面单张记录 Tab 使用 `recordsPage`。
- [x] 页面批次 Tab 使用 `batchesPage`。
- [x] 两个 Tab 的 pagination state 独立。
- [x] 当前 Tab 筛选后只重置当前 Tab 页码。
- [x] 切换 Tab 不清空另一个 Tab 的页码状态。
- [x] 运行批次恢复后刷新批次当前页。

验收层面：

- [x] 单张记录可翻页。
- [x] 批次排查可翻页。
- [x] 单张记录翻到第 2 页后切到批次再切回来，页码行为合理。
- [x] 搜索生成编号后总数通常为 0 或 1。
- [x] 搜索批次号后总数通常为 0 或 1。

### 8.6 兑换码管理

文件：

```text
app/admin/redemption-codes/page.tsx
app/api/admin/redemption-codes/route.ts
app/api/admin/redemption-records/route.ts
src/server/services/redemption-code-service.ts
```

代码层面：

- [x] `listAdminRedemptionCodes` 返回 `{ items, pagination }`。
- [x] `listAdminRedemptionRecords` 返回 `{ items, pagination }`。
- [x] 兑换码 count 查询包含 `code` 条件。
- [x] 兑换码 count 查询包含 `status` 条件。
- [x] 兑换码 count 查询包含 `rewardType` 条件。
- [x] 兑换记录 count 查询包含 `code` 条件。
- [x] 兑换记录 count 查询包含 `userEmail` 条件。
- [x] `/api/admin/redemption-codes` 返回 `{ codes, pagination }`。
- [x] `/api/admin/redemption-records` 返回 `{ records, pagination }`。
- [x] 页面新增 `codesPage`。
- [x] 页面新增 `recordsPage`。
- [x] 页面新增 `codesPagination`。
- [x] 页面新增 `recordsPagination`。
- [x] 按兑换码筛选时两个列表都回第一页。
- [x] 生成兑换码后刷新兑换码列表。
- [x] 作废兑换码后刷新兑换码当前页。

验收层面：

- [x] 兑换码列表和兑换记录列表可独立翻页。
- [x] 翻兑换记录不会改变兑换码页码。
- [x] 筛选兑换码后两个列表结果都收敛。

### 8.7 邀请码管理

文件：

```text
app/admin/invitation-codes/page.tsx
app/api/admin/invitation-codes/route.ts
app/api/admin/invitation-records/route.ts
src/server/services/invitation-service.ts
```

代码层面：

- [x] `listAdminInvitationCodes` 返回 `{ items, pagination }`。
- [x] `listAdminInvitationRecords` 返回 `{ items, pagination }`。
- [x] 邀请码 count 查询包含 `code` 条件。
- [x] 邀请码 count 查询包含 `status` 条件。
- [x] 邀请码 count 查询包含 `ownerEmail` 条件。
- [x] 邀请记录 count 查询包含 `code` 条件。
- [x] 邀请记录 count 查询包含 `inviterEmail` 条件。
- [x] `/api/admin/invitation-codes` 返回 `{ codes, pagination }`。
- [x] `/api/admin/invitation-records` 返回 `{ records, pagination }`。
- [x] 页面新增两个独立分页状态。
- [x] 新增邀请码后刷新邀请码列表。
- [x] 编辑邀请码后刷新邀请码当前页。
- [x] 启停邀请码后刷新邀请码当前页。

验收层面：

- [x] 邀请码列表可翻页。
- [x] 邀请记录列表可翻页。
- [x] 一个表翻页不影响另一个表。

### 8.8 管理后台套餐

文件：

```text
app/admin/packages/page.tsx
app/api/admin/packages/route.ts
src/server/services/package-service.ts
```

代码层面：

- [x] 第一阶段明确保留不分页。
- [x] 不改现有套餐加载逻辑。
- [x] 如未来套餐数量明显增长，再按统一分页契约补齐。

验收层面：

- [x] 代码审查时确认这是配置型小列表，不在首批分页范围内。

## 9. 用户端页面 Checklist

### 9.1 生成历史

文件：

```text
app/dashboard/history/page.tsx
app/api/generations/route.ts
app/api/generation-batches/route.ts
src/server/services/generation-service.ts
src/server/services/generation-batch-service.ts
lib/auth-context.tsx
```

代码层面：

- [x] `/api/generations` 返回 `generationsPagination`。
- [x] `/api/generations` 返回 `generationGroupsPagination`。
- [x] `listGenerationsByUser` 返回 `{ items, pagination }`。
- [x] `listGenerationVariantGroupsByUser` 返回 `{ items, pagination }`。
- [x] 候选图组 total 按 group 数统计，不按原始图片记录数统计。
- [x] `/api/generation-batches` 返回 `{ batches, pagination }`。
- [x] 历史页图片 Tab 改为页面内分页加载。
- [x] 历史页批次 Tab 改为页面内分页加载。
- [x] 图片 Tab 和批次 Tab 使用独立分页状态。
- [x] 批次列表不再固定 `/api/generation-batches?pageSize=50`。
- [x] 顶部文案不要用当前页数组长度冒充总数。
- [x] `AuthContext` 语义调整为最近数据或账户上下文，不再代表完整历史。
- [x] 打开详情、下载、反馈、重试、导出逻辑保持不变。

验收层面：

- [x] 图片历史能查看第一页之外的候选图组。
- [x] 批次历史能查看第一页之外的批次。
- [x] 顶部数量展示来自 pagination total 或明确标注当前页。
- [x] 切换 Tab 后分页互不干扰。
- [x] 查看详情后返回列表页码不乱。

### 9.2 充值记录

文件：

```text
app/dashboard/recharges/page.tsx
app/api/orders/route.ts
src/server/services/order-service.ts
lib/auth-context.tsx
```

代码层面：

- [x] `listOrdersByUser` 返回 `{ items, pagination }`。
- [x] `/api/orders` 返回 `{ orders, pagination }`。
- [x] 如果页面继续显示累计金额，API 需要返回 summary。
- [x] summary 至少包含全量成功订单金额。
- [x] summary 至少包含全量到账 credits。
- [x] `RechargesHistoryPage` 改为页面内分页加载。
- [x] `AuthContext.refreshOrders()` 不再被充值记录页当作全量来源。
- [x] 首页最近充值仍可读取最近第一页数据。

验收层面：

- [x] 充值记录能翻页。
- [x] `共 X 笔` 是全量数量，不是当前页数量。
- [x] 累计金额是全量成功订单金额，或文案明确为当前页统计。
- [x] 下一页订单状态和金额显示正常。

### 9.3 兑换记录

文件：

```text
app/dashboard/redemption/page.tsx
app/api/redemption-codes/records/route.ts
src/server/services/redemption-code-service.ts
```

代码层面：

- [x] `listUserRedemptionRecords` 返回 `{ items, pagination }`。
- [x] `/api/redemption-codes/records` 返回 `{ records, pagination }`。
- [x] 页面新增 `page` state。
- [x] 页面新增 `pagination` state。
- [x] 页面请求传 `page/pageSize`。
- [x] 兑换成功后回到第一页并刷新。
- [x] 表格下方加分页控件。

验收层面：

- [x] 用户兑换记录可翻页。
- [x] 兑换成功后最新记录出现在第一页。
- [x] 空记录状态正常。

### 9.4 邀请有礼

文件：

```text
app/dashboard/invitation/page.tsx
app/api/me/invitation/route.ts
src/server/services/invitation-service.ts
```

代码层面：

- [x] `getUserInvitationSummary` 接收邀请记录分页参数。
- [x] `getUserInvitationSummary` 接收返点记录分页参数。
- [x] 去掉邀请记录固定 `.limit(20)`。
- [x] 去掉返点记录固定 `.limit(20)`。
- [x] 邀请记录返回 `recordsPagination`。
- [x] 充值返点记录返回 `rechargeRebatePagination`。
- [x] `/api/me/invitation` 解析 `recordsPage`。
- [x] `/api/me/invitation` 解析 `rebatePage`。
- [x] `/api/me/invitation` 解析 `pageSize`。
- [x] 页面新增邀请记录分页状态。
- [x] 页面新增返点记录分页状态。
- [x] 两个表分页互不影响。
- [x] 顶部统计继续使用全量统计，不受当前页影响。

验收层面：

- [x] 邀请注册记录可翻页。
- [x] 充值返点记录可翻页。
- [x] 顶部已邀请人数仍是全量统计。
- [x] 顶部总收益仍是全量统计。

## 10. 总后台 Checklist

### 10.1 质量反馈列表

文件：

```text
components/admin-superadmin/generation-feedbacks.tsx
app/api/admin-superadmin/generation-feedback-cases/route.ts
src/server/services/generation-feedback-service.ts
```

代码层面：

- [x] `listSuperadminGenerationFeedbackCases` 返回 `{ items, pagination }`。
- [x] count 查询包含 `status` 条件。
- [x] count 查询包含 `email` 条件。
- [x] count 查询包含 `phone` 条件。
- [x] count 查询包含 `problemType` 条件。
- [x] count 查询包含 `provider` 条件。
- [x] count 查询包含 `sceneKey` 条件。
- [x] count 查询包含 `reachedLimit` 条件。
- [x] API 返回 `{ items, pagination }`。
- [x] 页面不再固定只传 `pageSize=50`。
- [x] 页面新增 `page` state。
- [x] 页面筛选条件变化后回第一页。
- [x] 更新 case 后刷新当前页。
- [x] 统计卡片加载逻辑保持独立，不受列表分页影响。

验收层面：

- [x] 反馈列表可翻页。
- [x] 按问题类型筛选后分页总数正确。
- [x] 5 次上限筛选后分页正确。
- [x] 查看详情和更新备注后当前列表仍稳定。

### 10.2 总后台用户使用情况

文件：

```text
components/admin-superadmin/superadmin-dashboard.tsx
components/admin-superadmin/user-usage-table.tsx
app/api/admin-superadmin/overview/route.ts
src/server/services/superadmin-service.ts
```

代码层面：

- [x] 明确选择“真分页”或“保留 Top 50”。
- [x] 如果保留 Top 50，页面文案必须明确写 Top 50，不添加分页控件。
- [x] 如果做真分页，`overview` 或新接口必须接收 `page/pageSize`。
- [x] 如果做真分页，返回 `usersPagination`。
- [x] 如果做真分页，`listSuperadminUserUsage` 不能只在候选用户集合中伪分页。
- [x] 如果做真分页，排序 `recent/revenue/generations` 下分页结果都要稳定。
- [x] 搜索邮箱后回第一页。
- [x] 切换排序后回第一页。

验收层面：

- [x] 如果保留 Top 50，用户不会被 UI 误导为可查看全部用户。
- [x] 如果做真分页，第二页用户不是第一页候选集合的残余伪分页。
- [x] 搜索、排序、翻页组合后数据语义一致。

## 11. 其他后端列表接口 Checklist

### 11.1 用户钱包账本接口

文件：

```text
app/api/wallet/ledger/route.ts
src/server/services/wallet-service.ts
```

代码层面：

- [x] `listWalletLedgerByUserId` 返回 `{ items, pagination }`。
- [x] count 查询包含 `userId` 条件。
- [x] API 返回 `{ ledger, pagination }`。
- [x] 当前没有页面调用时，不强行新增页面。

验收层面：

- [x] 接口返回结构与其他列表一致。
- [x] 后续接页面时不需要再改服务层。

### 11.2 管理后台邀请返点记录接口

文件：

```text
app/api/admin/invitation-rebate-records/route.ts
src/server/services/invitation-service.ts
```

代码层面：

- [x] `listAdminInvitationRebateRecords` 返回 `{ items, pagination }`。
- [x] count 查询包含 `inviterEmail` 条件。
- [x] count 查询包含 `inviteeEmail` 条件。
- [x] count 查询包含 `orderNo` 条件。
- [x] API 返回 `{ records, pagination }`。
- [x] 当前没有页面调用时，不强行新增页面。

验收层面：

- [x] 接口分页契约与后台其他记录列表一致。

## 12. 明确跳过首批分页的列表

代码层面：

- [x] `app/admin/packages/page.tsx` 暂不分页。
- [x] `app/api/packages/route.ts` 暂不分页。
- [x] `app/api/membership/plans/route.ts` 暂不分页。
- [x] `app/api/announcements/unread/route.ts` 暂不分页。
- [x] `app/admin/orders/[orderNo]/page.tsx` 内支付尝试暂不分页。
- [x] `app/admin/orders/[orderNo]/page.tsx` 内回调记录暂不分页。
- [x] `app/admin/orders/[orderNo]/page.tsx` 内会员发放记录暂不分页。

验收层面：

- [x] 每个跳过项都有明确的数据规模理由。
- [x] 跳过项不是增长型主列表。
- [x] 跳过项不会造成用户看不到大量历史数据。

## 13. 代码审查 Checklist

### 13.1 后端审查

- [x] 每个已改造服务都有 count 查询。
- [x] count 查询没有漏掉筛选条件。
- [x] count 查询没有因为 join 导致重复计数。
- [x] pageSize 有最大值限制。
- [x] offset 不可能为负数。
- [x] API 返回字段名兼容原页面。
- [x] API 返回 `pagination`。
- [x] 缓存头没有被意外删除。
- [x] 鉴权没有被改弱。
- [x] 错误处理没有绕过 `errorToResponse` 或 `fail/ok` 约定。

### 13.2 前端审查

- [x] 页面没有硬编码固定 `?pageSize=50` 作为伪分页。
- [x] 页面没有继续把 `array.length` 当作全量总数。
- [x] 筛选后页码回到 1。
- [x] 翻页时筛选条件仍然传入请求。
- [x] 多表页面分页状态独立。
- [x] loading 时分页控件禁用。
- [x] 操作后刷新当前列表。
- [x] 空列表和空页处理清楚。
- [x] 引入的 `PaginationControls` 没有业务耦合。
- [x] 文案没有把 Top 50 写成全部。

### 13.3 类型审查

- [x] 每个 apiFetch 响应类型包含对应 `pagination` 字段。
- [x] 不使用 `any` 绕过分页类型。
- [x] `PaginationMeta` 没有重复定义。
- [x] 多列表接口的 pagination 字段命名清楚。
- [x] 服务层返回类型和 API 层响应类型边界清楚。

## 14. 验收总清单

### 14.1 单列表页面

- [x] 默认显示第一页。
- [x] 总条数显示正确。
- [x] 当前页显示正确。
- [x] 总页数显示正确。
- [x] 下一页可以进入。
- [x] 上一页可以返回。
- [x] 首页按钮可以回到第一页。
- [x] 末页按钮可以到最后一页。
- [x] 第一页禁用上一页。
- [x] 最后一页禁用下一页。
- [x] 筛选后显示第一页结果。
- [x] 筛选后总条数随条件变化。
- [x] 清空筛选后恢复全部结果第一页。
- [x] 空结果有空状态。
- [x] 空结果分页不显示异常页数。

### 14.2 多列表页面

- [x] 每个列表都有自己的分页控件。
- [x] 列表 A 翻页不影响列表 B。
- [x] 列表 B 翻页不影响列表 A。
- [x] 共享筛选条件改变后相关列表都回第一页。
- [x] 一个列表加载失败不覆盖另一个列表已有数据。

### 14.3 状态变更操作

- [x] 启用/禁用后当前页刷新。
- [x] 调账后当前页刷新。
- [x] 人工补单后当前页刷新。
- [x] 发布公告后当前页刷新。
- [x] 下线公告后当前页刷新或回退。
- [x] 作废兑换码后当前页刷新或回退。
- [x] 编辑邀请码后当前页刷新。
- [x] 兑换成功后用户兑换记录回第一页。

### 14.4 用户端历史与统计

- [x] 生成历史不再只能看默认第一页。
- [x] 批次历史不再最多固定 50 条。
- [x] 充值记录总数不是第一页长度。
- [x] 充值记录累计金额不是第一页累计，除非文案明确说明当前页。
- [x] 邀请页顶部统计不受当前页影响。
- [x] Dashboard 如果只显示最近数据，文案明确是最近数据。

### 14.5 总后台

- [x] 质量反馈列表支持分页。
- [x] 质量反馈筛选和分页组合正常。
- [x] 用户使用情况如果未真分页，文案明确 Top 50。
- [x] 用户使用情况如果真分页，不存在候选集合伪分页问题。

## 15. 完成定义

- [x] 公共分页类型已统一。
- [x] 公共后端分页工具已统一。
- [x] 公共前端分页控件已统一。
- [x] P0 管理后台列表已完成分页。
- [x] P1 运营后台列表已完成分页。
- [x] 用户历史、充值、兑换、邀请记录已完成分页或明确阶段性范围。
- [x] 总后台质量反馈已完成分页。
- [x] 总后台用户使用情况已真分页或明确 Top 50 口径。
- [x] 所有已改造 API 均返回 `pagination`。
- [x] 所有已改造服务层均有同条件 count 查询。
- [x] 所有已改造页面均不再把当前页数组长度当作全量总数。
