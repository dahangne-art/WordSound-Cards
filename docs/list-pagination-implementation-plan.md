# 列表分页补齐实施方案

日期：2026-04-27

## 1. 背景与结论

这次审计确认：项目里大量列表接口已经在后端服务层接收 `page` / `pageSize`，但页面没有真正接入分页状态和分页控件；同时多数接口只返回数组，不返回 `total`、`totalPages`、`hasNext` 等分页元信息，所以前端即使想做完整分页也缺少可靠依据。

当前现象不是“完全没有分页参数”，而是更隐蔽的三类问题：

1. 接口支持 `page/pageSize`，页面不传 `page`，导致永远只看第一页。
2. 页面固定传 `pageSize=50` 或依赖默认 `20`，超过数量后用户看不到后续数据。
3. 接口不返回总数，页面无法知道是否还有下一页，只能猜。

因此本次分页改造不应该只是在页面上加两个按钮，而要统一后端返回契约、服务层查询方式、前端分页状态和多表页面的分页模型。

## 2. 本次目标

本次目标是补齐所有用户可见列表的分页能力：

- 后端列表接口统一支持 `page`、`pageSize`。
- 后端列表接口统一返回分页元信息。
- 前端列表页显示分页控件、页码信息和总数。
- 筛选、搜索、切换 Tab、创建/删除/状态变更后分页行为稳定。
- 现有业务字段命名尽量不破坏，降低改造风险。

## 3. 非目标

本次不要顺手做以下事情：

- 不重构所有表格样式。
- 不引入新分页库或状态管理库。
- 不改变现有业务筛选条件语义。
- 不改变订单、钱包、生成、邀请码、兑换码等业务数据结构。
- 不把所有接口强行改成同一个字段名 `items`，除非同步改完所有调用方。
- 不为了分页重写复杂统计逻辑，先保持现有统计口径，只修正明显依赖第一页导致的错误。

## 4. 总体架构建议

### 4.1 后端返回契约

推荐保留现有列表字段名，同时新增统一的 `pagination` 字段。

示例：

```ts
{
  success: true,
  users: [...],
  pagination: {
    page: 1,
    pageSize: 20,
    total: 137,
    totalPages: 7,
    hasPrev: false,
    hasNext: true
  }
}
```

这样做的好处：

- 现有前端从 `data.users`、`data.orders`、`data.generations` 读取数据的代码可以低风险迁移。
- 未来如果想统一成 `{ items, pagination }`，可以在第二阶段做。
- 接口阅读成本低，仍然知道当前返回的是用户、订单还是记录。

不推荐第一步直接把所有接口改成：

```ts
{
  success: true,
  items: [...]
}
```

原因是当前项目里的类型和调用方大量使用命名数组，一次性改字段名容易引入遗漏。

### 4.2 后端公共工具

建议新增：

```text
src/server/utils/pagination.ts
types/pagination.ts
```

`types/pagination.ts`：

```ts
export type PaginationMeta = {
  page: number
  pageSize: number
  total: number
  totalPages: number
  hasPrev: boolean
  hasNext: boolean
}

export type PaginatedResult<T> = {
  items: T[]
  pagination: PaginationMeta
}
```

`src/server/utils/pagination.ts`：

```ts
export function parsePaginationParams(
  searchParams: URLSearchParams,
  options?: {
    defaultPageSize?: number
    maxPageSize?: number
  },
) {
  const defaultPageSize = options?.defaultPageSize ?? 20
  const maxPageSize = options?.maxPageSize ?? 100
  const rawPage = Number(searchParams.get("page") || "1")
  const rawPageSize = Number(searchParams.get("pageSize") || String(defaultPageSize))

  const page = Number.isFinite(rawPage) ? Math.max(Math.floor(rawPage), 1) : 1
  const pageSize = Number.isFinite(rawPageSize)
    ? Math.min(Math.max(Math.floor(rawPageSize), 1), maxPageSize)
    : defaultPageSize

  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
  }
}

export function buildPaginationMeta(input: {
  page: number
  pageSize: number
  total: number
}) {
  const total = Math.max(Number(input.total) || 0, 0)
  const totalPages = Math.max(Math.ceil(total / input.pageSize), 1)

  return {
    page: input.page,
    pageSize: input.pageSize,
    total,
    totalPages,
    hasPrev: input.page > 1,
    hasNext: input.page < totalPages,
  }
}
```

注意点：

- `page` 最小为 1。
- `pageSize` 最小为 1。
- 普通管理列表最大 `100`。
- 批量生成列表建议最大 `50`，因为每个批次还会关联读取子记录。
- 总后台列表默认 `50`，最大 `100`。
- 空列表时 `totalPages` 建议返回 `1`，前端逻辑更简单。

### 4.3 服务层返回结构

服务层推荐从“只返回数组”改为“返回 `{ items, pagination }`”。

示例：

```ts
export async function listAdminUsers(filters?: {
  email?: string
  role?: string
  status?: string
  page?: number
  pageSize?: number
}) {
  const page = Math.max(filters?.page ?? 1, 1)
  const pageSize = Math.min(Math.max(filters?.pageSize ?? 20, 1), 100)
  const offset = (page - 1) * pageSize
  const conditions = []

  const where = conditions.length ? and(...conditions) : undefined

  const [rows, [totalRow]] = await Promise.all([
    db.select().from(users).where(where).orderBy(desc(users.createdAt)).limit(pageSize).offset(offset),
    db.select({ total: count() }).from(users).where(where),
  ])

  return {
    items: rows,
    pagination: buildPaginationMeta({
      page,
      pageSize,
      total: Number(totalRow?.total ?? 0),
    }),
  }
}
```

接口层再保持兼容字段：

```ts
const result = await listAdminUsers(...)

return ok({
  users: result.items,
  pagination: result.pagination,
})
```

### 4.4 count 查询规则

每个列表接口都要加总数查询，且总数必须使用和列表完全一致的筛选条件。

普通单表：

```ts
db.select({ total: count() }).from(table).where(where)
```

带 join 但不会重复的列表：

```ts
db.select({ total: count() }).from(table).innerJoin(...).where(where)
```

带 join 可能重复的列表：

```ts
db.select({ total: sql<number>`count(distinct ${table.id})` })
```

多候选生成组这类按 group 聚合的列表，不能简单 `count()` 原始记录，需要按组号统计。

## 5. 前端分页架构

### 5.1 公共类型

建议新增或复用：

```text
types/pagination.ts
```

```ts
export type PaginationMeta = {
  page: number
  pageSize: number
  total: number
  totalPages: number
  hasPrev: boolean
  hasNext: boolean
}
```

前端请求类型示例：

```ts
type AdminUsersResponse = {
  users: AdminUser[]
  pagination: PaginationMeta
}
```

### 5.2 公共分页控件

当前已有 `components/ui/pagination.tsx`，但它只是基础 UI，不包含业务状态。建议新增一个薄封装：

```text
components/pagination-controls.tsx
```

职责：

- 展示 `共 X 条`。
- 展示 `第 page / totalPages 页`。
- 上一页、下一页按钮。
- 可选首页、末页按钮。
- 可选 `pageSize` 选择器，第一期可以不做。

建议最小 API：

```ts
type PaginationControlsProps = {
  pagination: PaginationMeta
  disabled?: boolean
  onPageChange: (page: number) => void
}
```

第一期不要做复杂页码窗口，先做：

- 首页
- 上一页
- 下一页
- 末页

原因：

- 管理后台更需要稳定和清楚，不需要复杂分页视觉。
- 实施快，覆盖面大。
- 后续可以升级成页码窗口。

### 5.3 前端状态规则

每个单列表页面使用：

```ts
const [page, setPage] = useState(1)
const [pagination, setPagination] = useState<PaginationMeta | null>(null)
```

加载函数必须传：

```ts
params.set("page", String(page))
params.set("pageSize", "20")
```

筛选按钮必须先回到第一页：

```ts
setPage(1)
void loadData({ page: 1 })
```

页码变化只改变页码，不清空筛选条件：

```ts
setPage(nextPage)
void loadData({ page: nextPage })
```

创建、删除、作废、启停、人工补单之后：

- 默认刷新当前页。
- 如果当前页被删空且 `page > 1`，回退到上一页再拉一次。

### 5.4 多表页面状态规则

有些页面一个屏幕有两个列表，不能共用一个分页状态。

需要独立：

```ts
const [codesPage, setCodesPage] = useState(1)
const [recordsPage, setRecordsPage] = useState(1)
const [codesPagination, setCodesPagination] = useState<PaginationMeta | null>(null)
const [recordsPagination, setRecordsPagination] = useState<PaginationMeta | null>(null)
```

涉及页面：

- 后台兑换码管理：兑换码列表 + 兑换记录列表。
- 后台邀请码管理：邀请码列表 + 邀请记录列表。
- 用户邀请页：邀请注册记录 + 充值返点记录。
- 生成历史页：候选图组列表 + 批次列表，两个 Tab 独立分页。
- 生成管理页：单张记录 + 批次排查，两个 Tab 独立分页。

## 6. 需要补齐分页的清单

### 6.1 管理后台：用户管理

页面：

```text
app/admin/users/page.tsx
```

接口：

```text
app/api/admin/users/route.ts
```

服务：

```text
src/server/services/user-service.ts
```

当前状态：

- 服务 `listAdminUsers` 已有 `page/pageSize`。
- API 已读取 `page/pageSize`。
- 页面只传 `email`，没有传 `page`。
- API 只返回 `users`，不返回总数。

改造：

1. `listAdminUsers` 返回 `{ items, pagination }`。
2. API 返回 `{ users, pagination }`。
3. 页面增加 `page`、`pagination` 状态。
4. 搜索时重置 `page=1`。
5. 启用/禁用、调账后刷新当前页。
6. 表格下方加分页控件。

优先级：P0。

原因：后台核心列表，用户数增长后影响明显。

### 6.2 管理后台：订单管理

页面：

```text
app/admin/orders/page.tsx
```

接口：

```text
app/api/admin/orders/route.ts
```

服务：

```text
src/server/services/order-service.ts
```

当前状态：

- 服务 `listAdminOrders` 已有 `page/pageSize`。
- API 已读取分页参数。
- 页面筛选不传页码。
- API 不返回总数。

改造：

1. `listAdminOrders` 增加 count 查询。
2. API 返回 `{ orders, pagination }`。
3. 页面筛选条件保持不变，新增分页状态。
4. `人工补单` 后刷新当前页。
5. 日期、状态、渠道筛选点击后回第一页。

优先级：P0。

### 6.3 管理后台：积分账本

页面：

```text
app/admin/ledger/page.tsx
```

接口：

```text
app/api/admin/ledger/route.ts
```

服务：

```text
src/server/services/wallet-service.ts
```

当前状态：

- 服务 `listAdminWalletLedger` 已分页。
- 页面不传页码。
- 账本天然增长最快，分页必须完整。

改造：

1. `listAdminWalletLedger` 返回分页结果。
2. count 查询要带相同的 `email/changeType` 条件。
3. API 返回 `{ ledger, pagination }`。
4. 页面加分页控件。

优先级：P0。

### 6.4 管理后台：公告管理

页面：

```text
app/admin/announcements/page.tsx
```

接口：

```text
app/api/admin/announcements/route.ts
```

服务：

```text
src/server/services/announcement-service.ts
```

当前状态：

- 服务 `listAdminAnnouncements` 已分页。
- 页面不传分页参数。
- API 不返回总数。

改造：

1. `listAdminAnnouncements` 加总数。
2. API 返回 `{ announcements, pagination }`。
3. 页面搜索/状态筛选回第一页。
4. 发布、下线、保存后刷新当前页。
5. 如果下线导致当前页为空，回退上一页。

优先级：P1。

### 6.5 管理后台：生成记录

页面：

```text
app/admin/generations/page.tsx
```

接口：

```text
app/api/admin/generations/route.ts
app/api/admin/generation-batches/route.ts
```

服务：

```text
src/server/services/generation-service.ts
src/server/services/generation-batch-service.ts
```

当前状态：

- 单张记录服务 `listAdminGenerations` 有分页。
- 批次服务 `listAdminGenerationBatches` 有分页。
- 页面两个 Tab 都不传页码。
- 两个 Tab 共用 `loading/error`，但数据源不同。

改造：

1. 单张记录接口返回 `{ generations, pagination }`。
2. 批次接口返回 `{ batches, pagination }`。
3. 页面增加两个独立分页状态：
   - `recordsPage`
   - `batchesPage`
4. 切换 Tab 时加载对应页，不重置另一个 Tab 的页码。
5. 筛选时只重置当前 Tab 页码。
6. 运行批次恢复后刷新批次当前页。

优先级：P0。

原因：生成记录增长非常快。

### 6.6 管理后台：兑换码管理

页面：

```text
app/admin/redemption-codes/page.tsx
```

接口：

```text
app/api/admin/redemption-codes/route.ts
app/api/admin/redemption-records/route.ts
```

服务：

```text
src/server/services/redemption-code-service.ts
```

当前状态：

- 兑换码和兑换记录两个服务都有 `page/pageSize`。
- 页面同时拉两个列表，但都不传页码。
- 两个列表需要独立分页。

改造：

1. `listAdminRedemptionCodes` 返回 `{ items, pagination }`。
2. `listAdminRedemptionRecords` 返回 `{ items, pagination }`。
3. 两个 API 分别返回：
   - `{ codes, pagination }`
   - `{ records, pagination }`
4. 页面使用：
   - `codesPage/codesPagination`
   - `recordsPage/recordsPagination`
5. 按兑换码筛选时两个列表都回第一页。
6. 生成兑换码后刷新兑换码第一页，记录列表可刷新当前页或第一页。
7. 作废兑换码后刷新兑换码当前页。

优先级：P1。

### 6.7 管理后台：邀请码管理

页面：

```text
app/admin/invitation-codes/page.tsx
```

接口：

```text
app/api/admin/invitation-codes/route.ts
app/api/admin/invitation-records/route.ts
```

服务：

```text
src/server/services/invitation-service.ts
```

当前状态：

- 邀请码和邀请记录服务都有分页参数。
- 页面两个列表都没有接分页。

改造：

1. 邀请码接口返回 `{ codes, pagination }`。
2. 邀请记录接口返回 `{ records, pagination }`。
3. 页面两个分页状态独立。
4. 新增/编辑/启停邀请码后刷新邀请码当前页。
5. 按邀请码筛选时两个列表都回第一页。

优先级：P1。

### 6.8 管理后台：充值返点记录

接口：

```text
app/api/admin/invitation-rebate-records/route.ts
```

服务：

```text
src/server/services/invitation-service.ts
```

当前状态：

- 后端已有 `listAdminInvitationRebateRecords` 和 API。
- 当前未发现对应可见后台页面。

建议：

- 后端仍然补齐分页返回结构，保持一致。
- 如果后续新增后台返点记录页，直接复用分页控件。

优先级：P2。

### 6.9 用户端：生成历史

页面：

```text
app/dashboard/history/page.tsx
```

接口：

```text
app/api/generations/route.ts
app/api/generation-batches/route.ts
```

服务：

```text
src/server/services/generation-service.ts
src/server/services/generation-batch-service.ts
```

当前状态：

- 图片历史当前依赖 `useAuth()` 里的 `generationGroups` 和 `generations`。
- `AuthContext.refreshGenerations()` 调 `/api/generations` 时不传页码，所以只有第一页默认 20 条。
- 批次历史固定请求 `/api/generation-batches?pageSize=50`。
- 页面文案 `候选图组 X 个 · 图片 X 条 · 批次 X 个` 当前是当前已加载数量，不是总数。

推荐改造：

1. `/api/generations` 返回两个分页对象：
   - `generationsPagination`
   - `generationGroupsPagination`
2. 或者新增 `mode=records|groups|both`，历史页只拉 `groups`。
3. `app/dashboard/history/page.tsx` 不再完全依赖 `AuthContext` 的完整历史，改为页面内按页加载。
4. 图片 Tab 使用 `generationGroups` 的分页。
5. 批次 Tab 使用 `/api/generation-batches?page=...&pageSize=20`。
6. 顶部统计使用分页返回的 `total`，不要用数组长度。

最低风险第一版：

- 保留 `AuthContext` 给首页和生成流程使用。
- 历史页自己维护分页请求。
- 首页继续只展示最近数据，不宣称这是完整历史。

优先级：P0。

原因：用户最容易遇到“历史记录不全”的问题。

### 6.10 用户端：充值记录

页面：

```text
app/dashboard/recharges/page.tsx
```

接口：

```text
app/api/orders/route.ts
```

服务：

```text
src/server/services/order-service.ts
```

当前状态：

- 页面读取 `useAuth().recharges`。
- `AuthContext.refreshOrders()` 调 `/api/orders` 时不传页码，所以最多默认 20 条。
- 页面显示 `共 X 笔` 和累计金额，但目前只基于第一页。

推荐改造：

1. `/api/orders` 返回 `{ orders, pagination, summary }`。
2. `summary` 至少包含：
   - `totalAmount`
   - `totalCredits`
3. `RechargesHistoryPage` 改为页面内分页加载。
4. 首页最近充值仍然可从 `AuthContext` 读取第一页前 5 条。

如果第一期不做 `summary`：

- 页面上不要显示累计金额，或只标注为“当前页累计”。

优先级：P0。

原因：当前总数和累计金额可能是错的。

### 6.11 用户端：兑换记录

页面：

```text
app/dashboard/redemption/page.tsx
```

接口：

```text
app/api/redemption-codes/records/route.ts
```

服务：

```text
src/server/services/redemption-code-service.ts
```

当前状态：

- 服务和 API 已接收分页参数。
- 页面不传分页参数。
- API 不返回总数。

改造：

1. `listUserRedemptionRecords` 返回分页结果。
2. API 返回 `{ records, pagination }`。
3. 页面增加分页状态。
4. 兑换成功后回到第一页并刷新。

优先级：P1。

### 6.12 用户端：邀请有礼

页面：

```text
app/dashboard/invitation/page.tsx
```

接口：

```text
app/api/me/invitation/route.ts
```

服务：

```text
src/server/services/invitation-service.ts
```

当前状态：

- `getUserInvitationSummary` 内部对邀请记录 `.limit(20)`。
- 充值返点记录也 `.limit(20)`。
- API 不接收分页参数。
- 页面有两个表：邀请注册记录、充值返点记录。

推荐改造方案：

第一期低风险方案：扩展现有 `/api/me/invitation`。

查询参数：

```text
recordsPage=1
rebatePage=1
pageSize=20
```

返回：

```ts
{
  invitation: {
    inviteCode,
    inviteUrl,
    invitedCount,
    totalRewardedCredits,
    records,
    recordsPagination,
    rechargeRebateRecords,
    rechargeRebatePagination
  }
}
```

优点：

- 页面只调一个接口。
- 当前统计信息和两个表仍然一起返回。
- 改造快。

第二期更清晰方案：拆成三个接口。

```text
/api/me/invitation
/api/me/invitation/records
/api/me/invitation/rebate-records
```

优点：

- summary 和列表解耦。
- 两个表独立加载，不互相影响。

建议本次采用第一期低风险方案，后续再拆。

优先级：P1。

### 6.13 总后台：首页用户使用情况

页面：

```text
components/admin-superadmin/superadmin-dashboard.tsx
components/admin-superadmin/user-usage-table.tsx
```

接口：

```text
app/api/admin-superadmin/overview/route.ts
```

服务：

```text
src/server/services/superadmin-service.ts
```

当前状态：

- 只支持 `pageSize`。
- 页面固定传 `pageSize=50`。
- 文案写“最近活跃用户 Top 50”。
- 没有 `page`，不是真分页。

推荐改造：

第一期低风险方案：

1. `overview` 支持 `page`。
2. `listSuperadminUserUsage` 支持 `page/pageSize`。
3. 返回 `usersPagination`。
4. 页面用户表下方加分页控件。

但要注意：当前 `listSuperadminUserUsage` 先取候选用户，再做聚合排序。要做真正分页，需要避免只在候选集合里分页。

更正确的第二期方案：

1. `/api/admin-superadmin/overview` 只返回指标和最近记录。
2. 新增 `/api/admin-superadmin/users` 专门返回用户使用列表。
3. 用户列表接口按 sort 构造真正可分页的数据源。

建议：

- 如果要快速推进，第一期可以保留 Top 50 口径不动，只把文案改准确。
- 如果要满足“所有 list 请求加分页”，应拆新接口或重写查询，避免伪分页。

优先级：P2。

原因：总后台用户使用列表涉及统计聚合，复杂度比普通列表高。

### 6.14 总后台：图片质量反馈

页面：

```text
components/admin-superadmin/generation-feedbacks.tsx
```

接口：

```text
app/api/admin-superadmin/generation-feedback-cases/route.ts
```

服务：

```text
src/server/services/generation-feedback-service.ts
```

当前状态：

- 服务 `listSuperadminGenerationFeedbackCases` 已返回 `page/pageSize`。
- 没有返回 `total/totalPages`。
- 页面固定 `pageSize=50`，没有页码。

改造：

1. 服务加 count 查询，返回 `pagination`。
2. API 保持返回 `{ items, pagination }`。
3. 页面增加 `page` 状态。
4. 筛选状态、邮箱、手机号、问题类型、5 次上限时回第一页。
5. 更新 case 后刷新当前页。

优先级：P1。

### 6.15 用户端：钱包账本接口

接口：

```text
app/api/wallet/ledger/route.ts
```

服务：

```text
src/server/services/wallet-service.ts
```

当前状态：

- 接口和服务已有分页参数。
- 当前未发现可见页面调用。

建议：

- 后端补齐 `{ ledger, pagination }`。
- 如果后续新增用户账本页面，可直接接入。

优先级：P2。

### 6.16 不需要第一期分页的列表

以下列表数据规模小或业务天然有上限，第一期可以不做完整分页：

| 列表 | 文件 | 原因 |
| --- | --- | --- |
| 管理后台套餐 | `app/admin/packages/page.tsx` | 配置型数据，数量很少 |
| 前台充值套餐 | `app/api/packages/route.ts` | 配置型数据 |
| 会员方案 | `app/api/membership/plans/route.ts` | 配置型数据，当前页面只用第一个方案 |
| 未读公告弹窗 | `app/api/announcements/unread/route.ts` | 有 `MAX_UNREAD_ANNOUNCEMENTS` 上限，逐条确认 |
| 订单详情支付尝试 | `app/admin/orders/[orderNo]/page.tsx` | 单订单内明细，数据规模小 |
| 订单详情回调记录 | `app/admin/orders/[orderNo]/page.tsx` | 单订单内明细，数据规模小 |
| 会员发放记录 | `app/admin/orders/[orderNo]/page.tsx` | 单订单内明细，通常 0 或 1 条 |

## 7. 推荐实施顺序

### 阶段 1：公共分页能力

改动：

1. 新增 `types/pagination.ts`。
2. 新增 `src/server/utils/pagination.ts`。
3. 新增 `components/pagination-controls.tsx`。
4. 写一个最小页面先接入验证，比如 `app/admin/users/page.tsx`。

完成标准：

- 用户管理能翻页。
- API 返回 `pagination`。
- 搜索后回第一页。
- `pnpm lint` 通过。

### 阶段 2：管理后台核心列表

改动顺序：

1. 用户管理。
2. 订单管理。
3. 积分账本。
4. 生成记录和生成批次。
5. 公告管理。

原因：

- 这些列表增长最快。
- 后端服务已经有分页参数，改造成本最低。
- 管理后台最容易人工验收。

完成标准：

- 所有页面都有分页控件。
- 所有接口都返回 `pagination`。
- 过滤条件切换后页码正确回到 1。
- 状态变更后仍停留在合理页码。

### 阶段 3：兑换码、邀请码、用户端兑换

改动：

1. 后台兑换码和兑换记录两个表独立分页。
2. 后台邀请码和邀请记录两个表独立分页。
3. 用户兑换记录分页。
4. 用户邀请页两个记录表分页。

完成标准：

- 多表页面每个表有自己的页码。
- 一个表翻页不影响另一个表。
- 共享筛选条件改变时两个表都回第一页。

### 阶段 4：用户历史和充值记录

改动：

1. 历史页图片候选图组分页。
2. 历史页批次分页。
3. 充值记录分页。
4. 修正只基于第一页的统计文案。

完成标准：

- 生成历史能看到第一页之外的记录。
- 批次不再固定最多 50 条。
- 充值记录总数和累计金额不再基于第一页误报。

### 阶段 5：总后台

改动：

1. 图片质量反馈分页。
2. 总后台用户使用情况分页或拆分独立接口。
3. 如不立即实现总后台真分页，至少把文案改为 Top N，避免误导。

完成标准：

- 反馈列表可翻页。
- 用户使用情况不是伪分页，或明确标注为 Top 50。

## 8. 快速推进策略

为了最快推进，建议按“模板复制”方式做，而不是每个页面重新设计。

### 8.1 先定一个页面模板

以 `app/admin/users/page.tsx` 为模板：

```ts
const PAGE_SIZE = 20
const [page, setPage] = useState(1)
const [pagination, setPagination] = useState<PaginationMeta | null>(null)

async function loadUsers(nextPage = page) {
  const params = new URLSearchParams()
  params.set("page", String(nextPage))
  params.set("pageSize", String(PAGE_SIZE))
  if (keyword.trim()) params.set("email", keyword.trim())

  const data = await apiFetch<{
    users: AdminUser[]
    pagination: PaginationMeta
  }>(`/api/admin/users?${params.toString()}`)

  setUsers(data.users)
  setPagination(data.pagination)
}
```

分页控件：

```tsx
{pagination ? (
  <PaginationControls
    pagination={pagination}
    disabled={loading}
    onPageChange={(nextPage) => {
      setPage(nextPage)
      void loadUsers(nextPage)
    }}
  />
) : null}
```

筛选：

```tsx
<Button
  onClick={() => {
    setPage(1)
    void loadUsers(1)
  }}
>
  搜索
</Button>
```

### 8.2 后端模板

每个服务函数改造时按这个顺序：

1. 把 `page/pageSize/offset` clamp 统一。
2. 把 `conditions` 构造成 `where`。
3. 原 rows 查询保持原字段和排序。
4. 新增 count 查询。
5. 返回 `{ items, pagination }`。
6. API 层把 `items` 映射回原字段名。

### 8.3 多表页面模板

以后台兑换码为模板：

```ts
const [codesPage, setCodesPage] = useState(1)
const [recordsPage, setRecordsPage] = useState(1)
const [codesPagination, setCodesPagination] = useState<PaginationMeta | null>(null)
const [recordsPagination, setRecordsPagination] = useState<PaginationMeta | null>(null)
```

不要为了省事共用一个 `page`。共用页码会导致用户翻兑换记录时，兑换码列表也跳页。

## 9. 需要特别小心的点

### 9.1 AuthContext 不能继续承载完整历史

`lib/auth-context.tsx` 当前加载：

- `/api/orders`
- `/api/generations`

没有传页码，所以默认只得到 20 条。

如果继续让 `AuthContext` 代表“完整历史”，很多统计都会错。

建议新口径：

- `AuthContext` 只维护账户状态、余额、最近订单、最近生成。
- 需要完整历史的页面自己分页请求。
- 如果页面要显示总数，必须来自接口 `pagination.total` 或 summary，不要用数组长度。

### 9.2 生成候选图组分页不能按原始记录简单分页

`listGenerationVariantGroupsByUser` 当前做法是：

1. 拉用户所有非批次生成记录。
2. 在内存里按 `variantGroupNo` 分组。
3. 再 slice。

这个方式能工作，但数据多了会慢，而且总数也不自然。

建议第一期至少返回正确 total：

- `total` = 分组后的 group 数量。
- `items` = 当前页 group。

更优方案：

- 先查当前页的 group keys。
- 再按 group keys 查记录。
- 避免每次加载所有历史。

### 9.3 批次列表每条会读取子记录

`listGenerationBatchesByUser` 和 `listAdminGenerationBatches` 每个 batch 会继续读取 batch rows 和 latest export。

因此：

- `pageSize` 不建议超过 50。
- 默认 `20`。
- 不要为了“少翻页”把 pageSize 设置成 200。

### 9.4 删除/作废后的空页处理

如果用户在第 3 页作废了最后一条记录，刷新后第 3 页可能为空。

建议通用处理：

```ts
if (data.items.length === 0 && nextPage > 1) {
  setPage(nextPage - 1)
  await loadData(nextPage - 1)
  return
}
```

### 9.5 缓存头

部分接口有缓存：

```text
Cache-Control: private, max-age=15
```

分页接口可以保留，但要确认：

- URL 包含 `page` 和 `pageSize`。
- 不同页自然是不同缓存 key。
- 生成/批次这种状态变化快的列表，如果用户反馈“翻页看到旧状态”，可改成 `no-store`。

### 9.6 总数成本

count 查询对大表有成本，但后台列表必须有总数才能完整分页。

优化方向：

- 先接受 count 查询，保证正确。
- 后续如果慢，再给高频筛选字段加索引。
- 对超大表可以做 cursor 分页，但本项目第一期没必要。

## 10. 验收标准

每个分页列表都按以下标准验收：

1. 默认进入第一页。
2. 页面展示总数和当前页。
3. 下一页能加载不同数据。
4. 上一页能回到前一页。
5. 第一页禁用上一页。
6. 最后一页禁用下一页。
7. 筛选后回到第一页。
8. 清空筛选后回到第一页。
9. 列表为空时显示空状态而不是分页错乱。
10. 创建、作废、启停、补单等操作后列表刷新合理。
11. 刷新过程中按钮禁用或不会重复发起混乱请求。
12. 后端返回的 `pagination.total` 与数据库筛选结果一致。

## 11. 测试建议

### 11.1 自动检查

每个阶段完成后运行：

```bash
pnpm lint
pnpm build
```

如果项目没有单独类型检查脚本，`next build` 会承担主要类型验证。

### 11.2 手动数据准备

至少准备这些数据量：

- 用户超过 25 个。
- 订单超过 25 个。
- 积分账本超过 25 条。
- 生成记录超过 25 条。
- 批次超过 25 个。
- 兑换码超过 25 个。
- 邀请记录超过 25 条。
- 质量反馈超过 25 条。

### 11.3 手动验收路径

管理后台：

1. `/admin/users`
2. `/admin/orders`
3. `/admin/ledger`
4. `/admin/generations`
5. `/admin/announcements`
6. `/admin/redemption-codes`
7. `/admin/invitation-codes`

用户端：

1. `/dashboard/history`
2. `/dashboard/recharges`
3. `/dashboard/redemption`
4. `/dashboard/invitation`

总后台：

1. `/admin-superadmin`
2. `/admin-superadmin/generation-feedbacks`

## 12. 推荐任务拆分

### 任务 A：公共能力

文件：

```text
types/pagination.ts
src/server/utils/pagination.ts
components/pagination-controls.tsx
```

验收：

- 一个页面接入成功。
- 无 lint/type 错误。

### 任务 B：管理后台 P0

文件：

```text
app/admin/users/page.tsx
app/admin/orders/page.tsx
app/admin/ledger/page.tsx
app/admin/generations/page.tsx
app/api/admin/users/route.ts
app/api/admin/orders/route.ts
app/api/admin/ledger/route.ts
app/api/admin/generations/route.ts
app/api/admin/generation-batches/route.ts
src/server/services/user-service.ts
src/server/services/order-service.ts
src/server/services/wallet-service.ts
src/server/services/generation-service.ts
src/server/services/generation-batch-service.ts
```

验收：

- 五个核心后台列表都有分页。

### 任务 C：运营后台列表

文件：

```text
app/admin/announcements/page.tsx
app/admin/redemption-codes/page.tsx
app/admin/invitation-codes/page.tsx
app/api/admin/announcements/route.ts
app/api/admin/redemption-codes/route.ts
app/api/admin/redemption-records/route.ts
app/api/admin/invitation-codes/route.ts
app/api/admin/invitation-records/route.ts
src/server/services/announcement-service.ts
src/server/services/redemption-code-service.ts
src/server/services/invitation-service.ts
```

验收：

- 多表页面独立翻页。

### 任务 D：用户端历史和记录

文件：

```text
app/dashboard/history/page.tsx
app/dashboard/recharges/page.tsx
app/dashboard/redemption/page.tsx
app/dashboard/invitation/page.tsx
app/api/generations/route.ts
app/api/generation-batches/route.ts
app/api/orders/route.ts
app/api/redemption-codes/records/route.ts
app/api/me/invitation/route.ts
lib/auth-context.tsx
```

验收：

- 用户历史、充值、兑换、邀请记录都能看到第一页之后的数据。
- Dashboard 不再把第一页长度当作累计总数。

### 任务 E：总后台

文件：

```text
components/admin-superadmin/superadmin-dashboard.tsx
components/admin-superadmin/generation-feedbacks.tsx
app/api/admin-superadmin/overview/route.ts
app/api/admin-superadmin/generation-feedback-cases/route.ts
src/server/services/superadmin-service.ts
src/server/services/generation-feedback-service.ts
```

验收：

- 质量反馈真分页。
- 总后台用户使用情况要么真分页，要么明确保留 Top 50 口径并不宣称可翻全部。

## 13. 推荐第一批落地范围

如果希望最快看到效果，第一批只做这些：

1. 公共分页类型和控件。
2. `/admin/users`
3. `/admin/orders`
4. `/admin/ledger`
5. `/admin/generations` 的单张记录和批次。
6. `/dashboard/history` 的批次分页。

这批覆盖了增长最快、用户最容易感知的问题。

第二批再做：

1. 用户生成候选图组分页。
2. 充值记录分页和统计修正。
3. 兑换码/邀请码多表分页。
4. 质量反馈分页。

第三批处理：

1. 用户邀请页两个记录表。
2. 总后台用户使用情况真分页。
3. 其他后端已有但暂无页面的列表接口。

## 14. 最终完成定义

当以下条件都满足时，分页补齐才算完成：

- 所有用户可见、后台可见的增长型列表都有分页控件。
- 所有对应 API 返回 `pagination`。
- 所有对应服务层有同条件 count 查询。
- 多表页面分页互不干扰。
- 筛选和分页组合行为正确。
- Dashboard、历史页、充值记录页不再把第一页数据当作全量数据。
- `pnpm lint` 和 `pnpm build` 通过。
- 手动验证第一页、第二页、最后一页、空结果、筛选后翻页都正常。
