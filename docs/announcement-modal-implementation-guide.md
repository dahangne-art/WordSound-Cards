# 公告弹框与已阅系统实施手册

日期：2026-04-26

## 1. 目标

本文档说明如何在当前项目中加入“后台新建公告，用户登录后看到富文本公告弹框，并逐条点击已阅”的完整方案。

要解决的问题：

- 管理员可以在 `/admin` 后台创建、编辑、发布、下线公告。
- 公告内容支持第一版安全富文本。
- 用户登录后自动看到未读公告弹框。
- 如果有多个公告，用户需要逐条点击“已阅”。
- 每个用户是否已阅要落库，不能只靠浏览器本地状态。
- 弹框视觉风格要贴合当前项目的米白背景、白卡片、细边框、shadcn `Dialog`、橙色主按钮风格。
- 不新增依赖完成第一版。

当前项目基础：

| 能力 | 可复用位置 | 用法 |
| --- | --- | --- |
| Next.js App Router | `app/**/route.ts`、`app/**/page.tsx` | 按现有 API 和页面结构新增公告能力 |
| 登录态 | `src/server/auth/session.ts` | 用户 API 用 `requireUser`，后台 API 用 `requireAdmin` |
| 数据库 | `src/server/db/schema.ts`、`drizzle/0001_init.sql` | 新增公告表和已阅表 |
| 后台操作日志 | `src/server/services/admin-service.ts` | 后台创建、发布、下线公告时写 `writeAdminAction` |
| API 错误处理 | `src/server/utils/error-response.ts`、`src/server/utils/http.ts` | 复用 `ok` / `fail` / `errorToResponse` |
| 时间工具 | `src/server/utils/time.ts` | 使用 `nowIso()`、`toClientDateTime()` |
| 前端请求 | `lib/api-client.ts` | 统一用 `apiFetch` |
| 弹框组件 | `components/ui/dialog.tsx` | 用户公告弹框和后台新建公告弹框 |
| 后台导航 | `components/admin/admin-nav.tsx` | 新增“公告”入口 |

## 2. 产品结论

推荐第一版做成“公告队列弹框”：

1. 用户登录后，请求未读公告。
2. 如果没有未读公告，不展示任何东西。
3. 如果有 1 条未读公告，展示公告弹框。
4. 如果有多条未读公告，按照 `priority desc`、`publishedAt desc`、`createdAt desc` 排序逐条展示。
5. 用户点击右下角“已阅”后，当前公告写入 `announcement_reads`。
6. 写入成功后自动切到下一条公告。
7. 最后一条点击已阅后关闭弹框。

按钮文案：

| 场景 | 按钮 |
| --- | --- |
| 只有 1 条公告 | `已阅` |
| 多条公告且不是最后一条 | `已阅，下一条` |
| 多条公告且是最后一条 | `已阅` |

第一版默认公告是“必须已阅”：

- 不显示右上角关闭按钮。
- 不允许点击遮罩关闭。
- 不提供“稍后再看”。
- 用户刷新页面后，如果没有点已阅，会再次弹出。

后续如果需要运营弹窗或非强制公告，再增加 `requireAck = 0` 的“稍后再看”能力。

## 3. 推荐推进策略

### 3.1 最快 MVP

先完成最小闭环，不引入富文本编辑器依赖：

1. 新增 `announcements` 表。
2. 新增 `announcement_reads` 表。
3. 后台页面 `/admin/announcements` 支持创建公告。
4. 公告内容使用结构化 JSON 富文本，后台先用“块级编辑器”编辑。
5. 用户侧新增未读公告接口。
6. 用户侧新增已阅接口。
7. 根布局挂载 `AnnouncementGate`，登录用户自动弹未读公告。
8. 多条公告按队列逐条已阅。

这个版本能快速上线，而且 XSS 风险低。

### 3.2 正式增强版

MVP 稳定后再补：

1. 后台编辑公告。
2. 公告发布/下线/草稿状态完整流转。
3. 公告有效期选择器。
4. 已阅人数和已阅明细。
5. 用户范围：全部用户、管理员、指定用户、VIP 用户。
6. 非强制公告：允许稍后再看。
7. 更完整的富文本编辑器，例如 TipTap / Lexical / Quill。
8. 公告内容支持图片、链接预览、表格。

### 3.3 建议分支顺序

如果拆 PR，建议：

| PR | 内容 | 可独立上线 |
| --- | --- | --- |
| PR 1 | DB schema、服务层、用户未读/已阅 API | 是 |
| PR 2 | 用户侧公告弹框、全局挂载、多公告队列 | 是 |
| PR 3 | 后台公告管理页、新建公告弹框、导航入口 | 是 |
| PR 4 | 编辑、发布状态、统计、已阅明细 | 是 |

如果一次性完成，也按这个顺序写代码和验证，避免后端、后台、用户侧同时展开造成调试困难。

## 4. 用户体验设计

### 4.1 用户进入后的弹框

用户登录后进入任意页面，都应该看到未读公告弹框。推荐挂在根布局里，而不是只挂在 `/dashboard`，否则用户从首页、充值页、历史页进入时行为不一致。

弹框结构：

```txt
┌──────────────────────────────────────┐
│ 平台公告                         1/3 │
│                                      │
│ 公告标题                             │
│ 发布时间 / 标签                      │
│                                      │
│ 富文本内容区域                       │
│ - 支持段落                           │
│ - 支持加粗                           │
│ - 支持列表                           │
│ - 支持链接                           │
│                                      │
│                         [已阅，下一条]│
└──────────────────────────────────────┘
```

视觉建议：

- `DialogContent` 使用 `sm:max-w-2xl`。
- 内容区使用 `max-h-[60vh] overflow-y-auto`。
- 外层延续 `rounded-lg border bg-background shadow-lg`，不额外做大面积渐变。
- 标题使用当前项目已有的 serif 标题风格：`font-serif text-2xl font-semibold`。
- 计数 `1 / 3` 使用 `text-xs text-muted-foreground`。
- 内容区域使用 `rounded-lg border border-border bg-card/60 p-4`。
- 右下角按钮使用默认 `Button`，符合当前橙色主按钮。

### 4.2 多公告交互

状态机：

```txt
load unread announcements
  -> empty: render null
  -> has items: open dialog, currentIndex = 0
click read
  -> POST current announcement read
  -> success:
       if currentIndex + 1 < total:
         currentIndex += 1
       else:
         close dialog, clear queue
  -> failure:
       show error, stay on current announcement
```

注意：

- 只有后端确认已阅成功后，才能切下一条。
- 防止用户连续点击：按钮提交期间 `disabled`。
- 多标签页同时点击也没关系，后端 `announcement_id + user_id` 唯一约束保证幂等。

### 4.3 后台新建公告弹框

后台 `/admin/announcements` 页面顶部：

```txt
公告管理
维护登录后需要用户确认的公告，发布后未读用户会逐条看到弹框。

[新建公告]
```

点击 `新建公告` 打开弹框：

字段：

| 字段 | 类型 | 第一版是否必须 | 说明 |
| --- | --- | --- | --- |
| 标题 | Input | 是 | 用户弹框标题 |
| 摘要 | Input / Textarea | 否 | 后台列表和弹框副标题，可后补 |
| 内容 | 轻量富文本编辑器 | 是 | 存 JSON，不直接存任意 HTML |
| 优先级 | Input number | 否 | 默认 0，越大越靠前 |
| 状态 | Select | 是 | `draft` / `published` / `archived` |
| 开始时间 | Input datetime-local | 否 | 为空表示立即可见 |
| 结束时间 | Input datetime-local | 否 | 为空表示长期有效 |
| 必须已阅 | Switch | 是 | 第一版默认开 |

第一版可以简化：

- 新建时状态直接选择 `draft` 或 `published`。
- 不做单独预览页，在弹框右侧或底部做实时预览。
- 编辑能力可以第一版一起做，也可以先只做创建、发布、下线。

## 5. 数据库设计

### 5.1 announcements

用途：保存公告主体。

字段建议：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT UNSIGNED PK | 自增主键 |
| `announcement_no` | VARCHAR(32) UNIQUE | 业务编号，例如 `ANN202604261830001234` |
| `title` | VARCHAR(160) | 公告标题 |
| `summary` | VARCHAR(255) NULL | 摘要，可用于列表或弹框副标题 |
| `content_json` | JSON | 安全富文本结构 |
| `status` | VARCHAR(20) | `draft` / `published` / `archived` |
| `priority` | INT | 优先级，默认 0 |
| `require_ack` | INT | 是否必须点击已阅，默认 1 |
| `starts_at` | DATETIME NULL | 开始展示时间 |
| `ends_at` | DATETIME NULL | 结束展示时间 |
| `published_at` | DATETIME NULL | 发布时间 |
| `created_by_admin_user_id` | BIGINT UNSIGNED | 创建管理员 |
| `updated_by_admin_user_id` | BIGINT UNSIGNED NULL | 最近更新管理员 |
| `created_at` | DATETIME | 创建时间 |
| `updated_at` | DATETIME | 更新时间 |

索引：

| 索引 | 字段 | 用途 |
| --- | --- | --- |
| `uk_announcements_no` | `announcement_no` | 业务编号唯一 |
| `idx_announcements_status_window` | `status`, `starts_at`, `ends_at` | 查询当前可见公告 |
| `idx_announcements_priority_published` | `priority`, `published_at` | 排序 |
| `idx_announcements_created_by` | `created_by_admin_user_id` | 后台审计 |

### 5.2 announcement_reads

用途：记录每个用户对每条公告的已阅状态。

字段建议：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT UNSIGNED PK | 自增主键 |
| `announcement_id` | BIGINT UNSIGNED | 公告 ID |
| `user_id` | BIGINT UNSIGNED | 用户 ID |
| `read_at` | DATETIME | 已阅时间 |
| `ip` | VARCHAR(64) NULL | 点击已阅时 IP |
| `user_agent` | VARCHAR(500) NULL | 点击已阅时 User-Agent |

索引：

| 索引 | 字段 | 用途 |
| --- | --- | --- |
| `uk_announcement_reads_user` | `announcement_id`, `user_id` | 防重复已阅 |
| `idx_announcement_reads_user_read` | `user_id`, `read_at` | 用户维度查询 |
| `idx_announcement_reads_announcement_read` | `announcement_id`, `read_at` | 公告已阅统计 |

### 5.3 Drizzle schema 增量

在 `src/server/db/schema.ts` 里新增：

```ts
export const announcements = mysqlTable(
  "announcements",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    announcementNo: varchar("announcement_no", { length: 32 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    summary: varchar("summary", { length: 255 }),
    contentJson: json("content_json").$type<AnnouncementContent>().notNull(),
    status: varchar("status", { length: 20 }).notNull().default("draft"),
    priority: int("priority").notNull().default(0),
    requireAck: int("require_ack").notNull().default(1),
    startsAt: datetime("starts_at", { mode: "string", fsp: 3 }),
    endsAt: datetime("ends_at", { mode: "string", fsp: 3 }),
    publishedAt: datetime("published_at", { mode: "string", fsp: 3 }),
    createdByAdminUserId: bigint("created_by_admin_user_id", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    updatedByAdminUserId: bigint("updated_by_admin_user_id", {
      mode: "number",
      unsigned: true,
    }),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    noUnique: uniqueIndex("uk_announcements_no").on(table.announcementNo),
    statusWindowIdx: index("idx_announcements_status_window").on(
      table.status,
      table.startsAt,
      table.endsAt,
    ),
    priorityPublishedIdx: index("idx_announcements_priority_published").on(
      table.priority,
      table.publishedAt,
    ),
    createdByIdx: index("idx_announcements_created_by").on(
      table.createdByAdminUserId,
    ),
  }),
)

export const announcementReads = mysqlTable(
  "announcement_reads",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    announcementId: bigint("announcement_id", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    userId: bigint("user_id", { mode: "number", unsigned: true }).notNull(),
    readAt: datetime("read_at", { mode: "string", fsp: 3 }).notNull(),
    ip: varchar("ip", { length: 64 }),
    userAgent: varchar("user_agent", { length: 500 }),
  },
  (table) => ({
    userUnique: uniqueIndex("uk_announcement_reads_user").on(
      table.announcementId,
      table.userId,
    ),
    userReadIdx: index("idx_announcement_reads_user_read").on(
      table.userId,
      table.readAt,
    ),
    announcementReadIdx: index("idx_announcement_reads_announcement_read").on(
      table.announcementId,
      table.readAt,
    ),
  }),
)
```

注意：`AnnouncementContent` 类型需要从类型文件引入，或者先直接写 `$type<Record<string, unknown>>()`，再逐步收紧。

### 5.4 SQL 迁移草案

新建 `drizzle/0002_announcements.sql`，内容类似：

```sql
CREATE TABLE IF NOT EXISTS `announcements` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `announcement_no` varchar(32) NOT NULL,
  `title` varchar(160) NOT NULL,
  `summary` varchar(255) DEFAULT NULL,
  `content_json` json NOT NULL,
  `status` varchar(20) NOT NULL DEFAULT 'draft',
  `priority` int NOT NULL DEFAULT 0,
  `require_ack` int NOT NULL DEFAULT 1,
  `starts_at` datetime(3) DEFAULT NULL,
  `ends_at` datetime(3) DEFAULT NULL,
  `published_at` datetime(3) DEFAULT NULL,
  `created_by_admin_user_id` bigint unsigned NOT NULL,
  `updated_by_admin_user_id` bigint unsigned DEFAULT NULL,
  `created_at` datetime(3) NOT NULL,
  `updated_at` datetime(3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_announcements_no` (`announcement_no`),
  KEY `idx_announcements_status_window` (`status`, `starts_at`, `ends_at`),
  KEY `idx_announcements_priority_published` (`priority`, `published_at`),
  KEY `idx_announcements_created_by` (`created_by_admin_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `announcement_reads` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `announcement_id` bigint unsigned NOT NULL,
  `user_id` bigint unsigned NOT NULL,
  `read_at` datetime(3) NOT NULL,
  `ip` varchar(64) DEFAULT NULL,
  `user_agent` varchar(500) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_announcement_reads_user` (`announcement_id`, `user_id`),
  KEY `idx_announcement_reads_user_read` (`user_id`, `read_at`),
  KEY `idx_announcement_reads_announcement_read` (`announcement_id`, `read_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

是否加外键：

- 当前项目已有表之间没有大量显式外键，建议保持一致，不加外键。
- 依赖服务层保证 `announcement_id` 和 `user_id` 有效。

## 6. 富文本方案

### 6.1 第一版不要直接存 HTML

不要第一版就让后台输入任意 HTML，然后前台 `dangerouslySetInnerHTML`。原因：

- 后台账号如果被盗，HTML 可以注入脚本。
- 富文本清洗需要额外依赖或严格白名单。
- 当前项目没有富文本编辑器依赖，新增依赖会扩大风险。

第一版推荐存结构化 JSON，由 React 渲染。

### 6.2 内容结构

新增 `types/announcement.ts`：

```ts
export type AnnouncementContent =
  | {
      version: 1
      blocks: AnnouncementBlock[]
    }

export type AnnouncementBlock =
  | AnnouncementParagraphBlock
  | AnnouncementHeadingBlock
  | AnnouncementListBlock
  | AnnouncementDividerBlock

export type AnnouncementInline =
  | {
      type: "text"
      text: string
      bold?: boolean
    }
  | {
      type: "link"
      text: string
      href: string
    }

export type AnnouncementParagraphBlock = {
  type: "paragraph"
  children: AnnouncementInline[]
}

export type AnnouncementHeadingBlock = {
  type: "heading"
  level: 2 | 3
  children: AnnouncementInline[]
}

export type AnnouncementListBlock = {
  type: "list"
  items: AnnouncementInline[][]
}

export type AnnouncementDividerBlock = {
  type: "divider"
}
```

示例 JSON：

```json
{
  "version": 1,
  "blocks": [
    {
      "type": "heading",
      "level": 2,
      "children": [{ "type": "text", "text": "生成服务维护通知" }]
    },
    {
      "type": "paragraph",
      "children": [
        { "type": "text", "text": "今晚 23:00 - 23:30 会进行短暂维护。" }
      ]
    },
    {
      "type": "list",
      "items": [
        [{ "type": "text", "text": "已提交任务不受影响" }],
        [{ "type": "text", "text": "维护期间新任务可能排队稍慢" }]
      ]
    }
  ]
}
```

### 6.3 轻量编辑器

第一版后台可以做一个“块级富文本编辑器”，不追求 Word 式体验。

组件建议：

```txt
components/admin/announcement-content-editor.tsx
```

能力：

- 默认一个段落块。
- 可以新增段落、二级标题、列表、分隔线。
- 每个块右侧有删除按钮。
- 段落和标题用 `Input` / `Textarea`。
- 列表块每行一个条目。
- 加粗和链接第一版可以暂缓，先用纯文本块。

这样第一版已经能满足“富文本弹框”的排版效果：

- 标题块。
- 段落块。
- 列表块。
- 分隔线。

### 6.4 渲染器

新增：

```txt
components/announcements/announcement-renderer.tsx
```

职责：

- 接收 `AnnouncementContent`。
- 按 block 类型渲染 React 节点。
- 所有文本都走 React 文本节点，不拼 HTML。
- 链接只允许 `https://`、`http://`、站内 `/` 开头。

渲染风格：

```tsx
<div className="space-y-4 text-sm leading-6 text-foreground">
  ...
</div>
```

块样式：

| 块 | 样式 |
| --- | --- |
| heading 2 | `font-serif text-xl font-semibold tracking-tight` |
| heading 3 | `text-base font-semibold` |
| paragraph | `text-sm leading-6 text-foreground/90` |
| list | `list-disc space-y-2 pl-5 text-sm leading-6` |
| divider | `border-t border-border` |

### 6.5 未来完整富文本

如果以后要加入 TipTap / Lexical / Quill：

- 需要先确认依赖体积和 SSR 兼容。
- 后台编辑器只在 client component 里加载。
- 存储可以继续存 JSON，而不是 HTML。
- 如果必须存 HTML，必须加入服务端 HTML 白名单清洗。

## 7. 后端服务设计

新增：

```txt
src/server/services/announcement-service.ts
```

### 7.1 类型

```ts
type AnnouncementStatus = "draft" | "published" | "archived"

type CreateAnnouncementInput = {
  title: string
  summary?: string | null
  contentJson: AnnouncementContent
  status?: AnnouncementStatus
  priority?: number
  requireAck?: boolean
  startsAt?: string | null
  endsAt?: string | null
  adminUserId: number
}

type UpdateAnnouncementInput = Partial<
  Omit<CreateAnnouncementInput, "adminUserId">
> & {
  adminUserId: number
}
```

### 7.2 createAnnouncement

职责：

- 校验标题。
- 校验内容 JSON 至少有一个有效文本块。
- 如果 status 是 `published`，写入 `publishedAt = now`。
- 创建 `announcementNo`。
- 写入 DB。

需要在 `src/server/utils/id.ts` 新增：

```ts
export function createAnnouncementNo() {
  return createPrefixedNo("ANN")
}
```

伪代码：

```ts
export async function createAnnouncement(input: CreateAnnouncementInput) {
  const now = nowIso()
  const status = input.status ?? "draft"

  await db.insert(announcements).values({
    announcementNo: createAnnouncementNo(),
    title: input.title.trim(),
    summary: input.summary?.trim() || null,
    contentJson: normalizeAnnouncementContent(input.contentJson),
    status,
    priority: input.priority ?? 0,
    requireAck: input.requireAck === false ? 0 : 1,
    startsAt: input.startsAt ?? null,
    endsAt: input.endsAt ?? null,
    publishedAt: status === "published" ? now : null,
    createdByAdminUserId: input.adminUserId,
    updatedByAdminUserId: null,
    createdAt: now,
    updatedAt: now,
  })
}
```

### 7.3 listAdminAnnouncements

后台列表：

- 支持 status 筛选。
- 支持标题关键词。
- 默认按 `createdAt desc`。
- 返回每条公告的已阅人数。

实现方式：

- 第一版可以先不聚合已阅人数，返回列表即可。
- 正式版用 subquery 或单独查询 `announcement_reads` 聚合。

返回字段：

```ts
{
  id: number
  announcementNo: string
  title: string
  summary: string | null
  status: string
  priority: number
  requireAck: boolean
  startsAt: string | null
  endsAt: string | null
  publishedAt: string | null
  readCount: number
  createdAt: string
  updatedAt: string
}
```

### 7.4 updateAnnouncement

职责：

- 允许编辑 draft。
- 已发布公告也允许编辑标题、内容、有效期、优先级，但需要谨慎。
- 如果从 draft 改成 published，补 `publishedAt`。
- 如果改成 archived，下线后不再出现在未读接口。
- 更新 `updatedByAdminUserId` 和 `updatedAt`。

建议规则：

| 当前状态 | 允许操作 |
| --- | --- |
| draft | 编辑全部字段、发布、删除或归档 |
| published | 编辑标题/内容/时间/优先级、归档 |
| archived | 不再编辑内容，只允许查看 |

### 7.5 listUnreadAnnouncementsForUser

用户未读查询核心。

条件：

- `status = 'published'`
- `starts_at is null or starts_at <= now`
- `ends_at is null or ends_at > now`
- 当前用户在 `announcement_reads` 中没有记录

排序：

- `priority desc`
- `published_at desc`
- `created_at desc`

伪代码：

```ts
export async function listUnreadAnnouncementsForUser(userId: number) {
  const now = nowIso()

  return db
    .select({
      id: announcements.id,
      announcementNo: announcements.announcementNo,
      title: announcements.title,
      summary: announcements.summary,
      contentJson: announcements.contentJson,
      priority: announcements.priority,
      requireAck: announcements.requireAck,
      publishedAt: announcements.publishedAt,
    })
    .from(announcements)
    .leftJoin(
      announcementReads,
      and(
        eq(announcementReads.announcementId, announcements.id),
        eq(announcementReads.userId, userId),
      ),
    )
    .where(
      and(
        eq(announcements.status, "published"),
        or(isNull(announcements.startsAt), lte(announcements.startsAt, now)),
        or(isNull(announcements.endsAt), gt(announcements.endsAt, now)),
        isNull(announcementReads.id),
      ),
    )
    .orderBy(
      desc(announcements.priority),
      desc(announcements.publishedAt),
      desc(announcements.createdAt),
    )
    .limit(20)
}
```

第一版限制最多返回 20 条，避免一次性弹出太多历史公告。

### 7.6 markAnnouncementRead

职责：

- 校验公告存在。
- 校验公告当前对用户可见。
- 插入 `announcement_reads`。
- 重复插入时保持幂等，直接视为成功。

幂等策略：

- 数据库唯一索引：`announcement_id + user_id`。
- MySQL 使用 `insert ignore` 或 `on duplicate key update`。
- 如果 Drizzle API 不方便，可以捕获重复键错误并忽略。

伪代码：

```ts
export async function markAnnouncementRead(input: {
  announcementId: number
  userId: number
  ip?: string | null
  userAgent?: string | null
}) {
  const announcement = await getReadableAnnouncement(input.announcementId)
  if (!announcement) {
    throw new Error("公告不存在或已失效")
  }

  const now = nowIso()

  await db
    .insert(announcementReads)
    .values({
      announcementId: input.announcementId,
      userId: input.userId,
      readAt: now,
      ip: input.ip ?? null,
      userAgent: input.userAgent?.slice(0, 500) ?? null,
    })
    .onDuplicateKeyUpdate({
      set: {
        readAt: sql`${announcementReads.readAt}`,
      },
    })
}
```

这里用 `readAt = announcement_reads.read_at` 做 no-op，避免重复点击覆盖第一次已阅时间。

## 8. API 设计

### 8.1 后台公告列表和创建

文件：

```txt
app/api/admin/announcements/route.ts
```

GET：

```txt
GET /api/admin/announcements?status=published&keyword=维护
```

权限：

- 必须 `requireAdmin()`。

返回：

```json
{
  "success": true,
  "announcements": []
}
```

POST：

```txt
POST /api/admin/announcements
```

请求体：

```json
{
  "title": "生成服务维护通知",
  "summary": "今晚 23:00 - 23:30 维护",
  "contentJson": {
    "version": 1,
    "blocks": []
  },
  "status": "published",
  "priority": 10,
  "requireAck": true,
  "startsAt": null,
  "endsAt": null
}
```

处理：

- `requireAdmin()`
- zod 校验
- `createAnnouncement`
- `writeAdminAction({ actionType: "announcement_create" })`

### 8.2 后台公告更新

文件：

```txt
app/api/admin/announcements/[id]/route.ts
```

PUT：

```txt
PUT /api/admin/announcements/:id
```

处理：

- `requireAdmin()`
- zod 校验
- `updateAnnouncement`
- `writeAdminAction({ actionType: "announcement_update" })`

DELETE：

```txt
DELETE /api/admin/announcements/:id
```

建议不要真正删除，而是归档：

- `status = archived`
- `updatedAt = now`
- 写后台日志 `announcement_archive`

原因：

- 已阅记录需要保留。
- 已发布公告属于审计数据。

### 8.3 用户未读公告

文件：

```txt
app/api/announcements/unread/route.ts
```

GET：

```txt
GET /api/announcements/unread
```

权限：

- 必须登录。
- 用 `requireUser()` 或项目现有等价方法。

返回：

```json
{
  "success": true,
  "announcements": [
    {
      "id": 1,
      "announcementNo": "ANN202604261830001234",
      "title": "生成服务维护通知",
      "summary": "今晚 23:00 - 23:30 维护",
      "contentJson": {
        "version": 1,
        "blocks": []
      },
      "requireAck": true,
      "publishedAt": "2026-04-26 18:30:00.000"
    }
  ]
}
```

缓存：

- 必须 `Cache-Control: no-store`。
- 公告弹框是用户态数据，不能被缓存。

### 8.4 用户标记已阅

文件：

```txt
app/api/announcements/[id]/read/route.ts
```

POST：

```txt
POST /api/announcements/:id/read
```

处理：

- `requireUser()`
- `markAnnouncementRead`
- 返回 `ok({})`

重复点击：

- 返回成功。
- 不报错。
- 不重复写多条记录。

## 9. 前端组件设计

### 9.1 AnnouncementGate

新增：

```txt
components/announcements/announcement-gate.tsx
```

职责：

- 使用 `useAuth()` 获取 `ready` 和 `user`。
- 用户未登录时不请求。
- 用户登录且 ready 后请求 `/api/announcements/unread`。
- 管理公告队列。
- 渲染 `AnnouncementDialog`。

伪代码：

```tsx
"use client"

export function AnnouncementGate() {
  const { ready, user } = useAuth()
  const [items, setItems] = useState<Announcement[]>([])
  const [index, setIndex] = useState(0)
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!ready || !user) return

    let cancelled = false
    setLoading(true)

    apiFetch<{ announcements: Announcement[] }>("/api/announcements/unread")
      .then((data) => {
        if (!cancelled) {
          setItems(data.announcements)
          setIndex(0)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.error("[announcements] unread load failed:", err)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [ready, user?.id])

  const current = items[index]

  async function markRead() {
    if (!current) return
    setSubmitting(true)
    setError(null)

    try {
      await apiFetch(`/api/announcements/${current.id}/read`, {
        method: "POST",
        body: JSON.stringify({}),
      })

      if (index + 1 < items.length) {
        setIndex((value) => value + 1)
      } else {
        setItems([])
        setIndex(0)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "已阅失败，请重试")
    } finally {
      setSubmitting(false)
    }
  }

  if (loading || !current) return null

  return (
    <AnnouncementDialog
      announcement={current}
      currentIndex={index}
      total={items.length}
      submitting={submitting}
      error={error}
      onRead={markRead}
    />
  )
}
```

### 9.2 根布局挂载

修改：

```txt
app/layout.tsx
```

从：

```tsx
<AuthProvider>{children}</AuthProvider>
```

改为：

```tsx
<AuthProvider>
  {children}
  <AnnouncementGate />
</AuthProvider>
```

注意：

- `AnnouncementGate` 必须在 `AuthProvider` 内部。
- 不要包住 `children`，它只是全局挂一个弹框。
- 如果后台管理员也要看到面向全员的公告，就不要排除 admin。
- 如果不希望 admin 被公告打扰，可以在 `AnnouncementGate` 里 `if (user.role === "admin") return null`，但第一版建议全员一致。

### 9.3 AnnouncementDialog

新增：

```txt
components/announcements/announcement-dialog.tsx
```

职责：

- 展示单条公告。
- 展示当前序号。
- 调用 `AnnouncementRenderer`。
- 右下角已阅按钮。

关键点：

- `Dialog` 的 `open` 固定为 `true`。
- `onOpenChange` 对强制公告不关闭。
- `DialogContent` 设置 `showCloseButton={false}`。

结构示例：

```tsx
<Dialog open>
  <DialogContent
    showCloseButton={false}
    className="max-h-[90vh] gap-0 overflow-hidden p-0 sm:max-w-2xl"
  >
    <div className="border-b border-border px-6 py-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            平台公告
          </div>
          <DialogTitle className="mt-2 font-serif text-2xl">
            {announcement.title}
          </DialogTitle>
        </div>
        <div className="rounded-full border border-border bg-secondary px-2.5 py-1 text-xs text-muted-foreground">
          {currentIndex + 1} / {total}
        </div>
      </div>
    </div>

    <div className="max-h-[60vh] overflow-y-auto px-6 py-5">
      <AnnouncementRenderer content={announcement.contentJson} />
    </div>

    <DialogFooter className="border-t border-border px-6 py-4">
      <Button disabled={submitting} onClick={onRead}>
        {submitting ? "提交中" : currentIndex + 1 < total ? "已阅，下一条" : "已阅"}
      </Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
```

### 9.4 AnnouncementRenderer

新增：

```txt
components/announcements/announcement-renderer.tsx
```

职责：

- 只渲染白名单 block。
- 遇到未知 block 直接跳过。
- 空内容显示 `暂无公告内容`，避免弹框空白。

链接安全：

```ts
function isSafeHref(href: string) {
  return (
    href.startsWith("/") ||
    href.startsWith("https://") ||
    href.startsWith("http://")
  )
}
```

链接渲染：

- 外链加 `target="_blank"` 和 `rel="noreferrer"`。
- 不允许 `javascript:`。

## 10. 后台页面设计

### 10.1 导航入口

修改：

```txt
components/admin/admin-nav.tsx
```

增加图标：

```ts
Megaphone
```

新增菜单：

```ts
{ href: "/admin/announcements", label: "公告", icon: Megaphone }
```

建议放在“用户”后面，属于运营触达能力。

### 10.2 页面文件

新增：

```txt
app/admin/announcements/page.tsx
```

页面结构参考现有 `app/admin/redemption-codes/page.tsx`：

- client component。
- `useEffect` 加载列表。
- `apiFetch` 调后台接口。
- 顶部标题 + 描述 + 新建按钮。
- 状态提示 `notice` / `error`。
- `Table` 展示公告。
- `Dialog` 展示创建/编辑表单。

页面布局：

```txt
<div className="space-y-6">
  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
    <div>
      <h1>公告管理</h1>
      <p>维护登录后需要用户确认的公告。</p>
    </div>
    <Button>新建公告</Button>
  </div>

  <section className="rounded-xl border border-border bg-card p-4">
    筛选区
  </section>

  <section className="overflow-hidden rounded-xl border border-border bg-card">
    <Table />
  </section>

  <AnnouncementFormDialog />
</div>
```

表格列：

| 列 | 说明 |
| --- | --- |
| 标题 | 标题 + summary |
| 状态 | 草稿 / 已发布 / 已归档 |
| 优先级 | 数字 |
| 展示时间 | startsAt - endsAt |
| 已阅 | readCount |
| 发布时间 | publishedAt |
| 操作 | 编辑 / 发布 / 下线 |

### 10.3 状态显示

状态文案：

| status | 文案 | 样式 |
| --- | --- | --- |
| draft | 草稿 | `border-border bg-secondary text-muted-foreground` |
| published | 已发布 | `border-primary/20 bg-primary/10 text-primary` |
| archived | 已下线 | `border-border bg-muted text-muted-foreground` |

可以复用 `Badge`。

### 10.4 新建/编辑弹框

建议组件：

```txt
components/admin/announcement-form-dialog.tsx
```

字段布局：

```txt
标题
摘要

内容编辑器

优先级       状态
开始时间     结束时间
必须已阅

取消    保存
```

弹框尺寸：

- `DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"`
- 内容编辑区不要撑爆屏幕。

提交按钮：

- 创建中显示 `保存中`。
- 成功后关闭弹框。
- 重新加载列表。

### 10.5 第一版后台编辑器取舍

最快版本可以先做“Textarea JSON 编辑”吗？

不建议。虽然最快，但管理员体验差，也容易填坏 JSON。

更好的第一版：

- 用普通表单管理 block。
- 不新增依赖。
- 体验足够。
- 数据结构安全。

编辑器最小能力：

1. `新增段落`
2. `新增小标题`
3. `新增列表`
4. `新增分隔线`
5. `删除块`
6. 块上下移动可后补

## 11. 校验规则

### 11.1 后台创建校验

zod schema：

```ts
const announcementContentSchema = z.object({
  version: z.literal(1),
  blocks: z.array(z.unknown()).min(1),
})

const createSchema = z.object({
  title: z.string().trim().min(1).max(160),
  summary: z.string().trim().max(255).nullable().optional(),
  contentJson: announcementContentSchema,
  status: z.enum(["draft", "published", "archived"]).default("draft"),
  priority: z.coerce.number().int().min(-1000).max(1000).default(0),
  requireAck: z.boolean().default(true),
  startsAt: z.string().trim().nullable().optional(),
  endsAt: z.string().trim().nullable().optional(),
})
```

额外服务层校验：

- `endsAt` 不能早于 `startsAt`。
- `contentJson` 至少有一个非空文本内容。
- 链接必须是安全 href。

### 11.2 用户已阅校验

已阅接口不能只根据 ID 直接写记录，需要确认公告可读：

- 公告存在。
- status 是 published。
- 当前时间在展示窗口内。

如果公告已经下线：

- 返回“公告不存在或已失效”。
- 前端可以从队列移除当前公告并继续下一条，也可以提示重试。
- 第一版简单处理：显示错误，用户刷新后未读接口不会再返回下线公告。

## 12. 文件清单

### 12.1 必改文件

| 文件 | 修改 |
| --- | --- |
| `src/server/db/schema.ts` | 新增 `announcements`、`announcementReads` |
| `src/server/utils/id.ts` | 新增 `createAnnouncementNo()` |
| `src/server/services/announcement-service.ts` | 新增公告服务 |
| `app/api/admin/announcements/route.ts` | 后台列表和创建 |
| `app/api/admin/announcements/[id]/route.ts` | 后台编辑和下线 |
| `app/api/announcements/unread/route.ts` | 用户未读公告 |
| `app/api/announcements/[id]/read/route.ts` | 用户已阅公告 |
| `components/announcements/announcement-gate.tsx` | 全局公告加载和队列 |
| `components/announcements/announcement-dialog.tsx` | 用户公告弹框 |
| `components/announcements/announcement-renderer.tsx` | 安全富文本渲染 |
| `components/admin/announcement-content-editor.tsx` | 后台轻量富文本编辑器 |
| `app/admin/announcements/page.tsx` | 后台公告管理页 |
| `components/admin/admin-nav.tsx` | 新增公告菜单 |
| `app/layout.tsx` | 挂载 `AnnouncementGate` |
| `types/announcement.ts` | 公告类型 |

### 12.2 迁移/部署文件

| 文件 | 修改 |
| --- | --- |
| `drizzle/0002_announcements.sql` | 新增公告表 SQL |
| `drizzle/0001_init.sql` | 如果项目生产初始化只跑 init，也需要同步补入 |

当前项目只有 `drizzle/0001_init.sql`，所以实际落地时要确认部署流程：

- 如果线上用 `drizzle-kit push`，schema 更新即可。
- 如果线上手动执行 SQL，需要提供 `0002_announcements.sql`。
- 如果新环境只执行 `0001_init.sql`，也要把公告表补到 init 文件里。

## 13. 快速实施步骤

### Step 1：加类型

创建：

```txt
types/announcement.ts
```

内容：

- `AnnouncementContent`
- `AnnouncementBlock`
- `AnnouncementInline`
- `AdminAnnouncement`
- `UnreadAnnouncement`

### Step 2：加 DB schema

修改：

```txt
src/server/db/schema.ts
```

新增表：

- `announcements`
- `announcementReads`

补充 import：

- `json` 已经存在。
- `longtext` 已经存在但这里不需要。
- `uniqueIndex`、`index` 已有。

### Step 3：加业务编号

修改：

```txt
src/server/utils/id.ts
```

新增：

```ts
export function createAnnouncementNo() {
  return createPrefixedNo("ANN")
}
```

### Step 4：加服务层

创建：

```txt
src/server/services/announcement-service.ts
```

先实现这些函数：

- `createAnnouncement`
- `listAdminAnnouncements`
- `updateAnnouncement`
- `archiveAnnouncement`
- `listUnreadAnnouncementsForUser`
- `markAnnouncementRead`

### Step 5：加 API

创建：

```txt
app/api/admin/announcements/route.ts
app/api/admin/announcements/[id]/route.ts
app/api/announcements/unread/route.ts
app/api/announcements/[id]/read/route.ts
```

所有 route 都用现有模式：

```ts
try {
  ...
  return ok(...)
} catch (error) {
  return errorToResponse(error)
}
```

### Step 6：加用户弹框组件

创建：

```txt
components/announcements/announcement-renderer.tsx
components/announcements/announcement-dialog.tsx
components/announcements/announcement-gate.tsx
```

先用静态 mock 数据测试 UI，再接 API。

### Step 7：挂载全局 Gate

修改：

```txt
app/layout.tsx
```

加入：

```tsx
import { AnnouncementGate } from "@/components/announcements/announcement-gate"
```

并在 `AuthProvider` 内渲染。

### Step 8：加后台页面

创建：

```txt
app/admin/announcements/page.tsx
components/admin/announcement-content-editor.tsx
```

先做创建 + 列表 + 下线。

### Step 9：加后台导航

修改：

```txt
components/admin/admin-nav.tsx
```

新增“公告”入口。

### Step 10：验证

运行：

```bash
pnpm lint
pnpm build
```

手动验证：

1. 管理员进入 `/admin/announcements`。
2. 新建一条已发布公告。
3. 普通用户登录。
4. 用户看到公告弹框。
5. 点击已阅。
6. 刷新页面后不再弹同一条。
7. 新建第二条、第三条公告。
8. 用户登录后逐条点击已阅。

## 14. 关键边界处理

### 14.1 多个公告

必须后端排序，前端只按返回顺序展示。

排序：

```txt
priority desc
published_at desc
created_at desc
```

不要前端自行排序，因为不同页面可能排序不一致。

### 14.2 多标签页

问题：

- 用户打开两个标签页。
- 两个标签页都看到公告。
- 两边都点已阅。

处理：

- 后端唯一索引保证只写一条。
- 重复写视为成功。
- 前端无需做跨标签同步。

后续增强：

- 用 `BroadcastChannel` 通知其他标签页关闭同公告弹框。
- 第一版没必要。

### 14.3 公告下线

如果用户已经加载公告，但管理员此时下线：

- 用户点已阅时可能返回失效。
- 前端显示错误或刷新公告队列。

建议第一版：

- 已阅接口检查可见性。
- 如果失效，返回 400。
- `AnnouncementGate` 收到错误文案后显示“公告已更新，请刷新页面”。

更顺滑的增强：

- 失效时前端自动移除当前公告并继续下一条。

### 14.4 公告内容为空

后台不允许发布空内容。

校验：

- blocks 至少 1 个。
- 至少有一个非空文本。

### 14.5 时间窗口

规则：

| startsAt | endsAt | 是否可见 |
| --- | --- | --- |
| null | null | 可见 |
| 未来 | null | 不可见 |
| 过去 | null | 可见 |
| null | 未来 | 可见 |
| null | 过去 | 不可见 |
| 过去 | 未来 | 可见 |
| 未来 | 未来 | 不可见 |
| 过去 | 过去 | 不可见 |

### 14.6 管理员是否也看公告

默认看。

原因：

- 管理员也是用户。
- 可以直接验证公告效果。
- 如果公告面向全站，管理员不应该绕过。

如果业务明确不想让管理员被弹框打扰，再在用户未读查询里排除 `role = admin` 或前端 `AnnouncementGate` 排除 admin。

## 15. 安全要求

### 15.1 XSS

第一版使用结构化 JSON 渲染，不使用任意 HTML。

禁止：

```tsx
<div dangerouslySetInnerHTML={{ __html: contentHtml }} />
```

除非同时满足：

- 服务端清洗 HTML。
- 白名单标签。
- 白名单属性。
- 链接协议校验。
- 图片源校验。

### 15.2 权限

后台接口必须：

- `requireAdmin()`
- 非管理员返回 401/403。

用户接口必须：

- `requireUser()`。
- 只返回当前用户未读公告。
- 已阅只写当前用户，不能从请求体接受 `userId`。

### 15.3 审计

后台操作写 `admin_action_logs`：

| 操作 | actionType |
| --- | --- |
| 创建公告 | `announcement_create` |
| 更新公告 | `announcement_update` |
| 发布公告 | `announcement_publish` |
| 下线公告 | `announcement_archive` |

`detailJson` 记录：

- 标题。
- 状态。
- 优先级。
- 展示时间。
- 是否必须已阅。

不要把完整富文本内容都写进日志，避免日志过大。

### 15.4 请求频率

第一版不额外做限流。

原因：

- 未读接口只在登录后请求一次。
- 已阅接口必须登录。
- 唯一索引防重复。

后续如果出现刷接口，可以加用户维度限流。

## 16. 样式细节

当前项目风格关键词：

- `bg-background` 米白底。
- `bg-card` 白色卡片。
- `border-border` 低对比边框。
- `font-serif` 用于大标题。
- 按钮使用现有 `Button`。
- 管理后台卡片常用 `rounded-xl border border-border bg-card`。

用户公告弹框建议 class：

```tsx
<DialogContent
  showCloseButton={false}
  className="max-h-[90vh] gap-0 overflow-hidden p-0 sm:max-w-2xl"
>
```

头部：

```tsx
<div className="border-b border-border px-6 py-5">
```

内容：

```tsx
<div className="max-h-[60vh] overflow-y-auto px-6 py-5">
```

底部：

```tsx
<DialogFooter className="border-t border-border px-6 py-4">
```

不要做：

- 不要用大面积渐变背景。
- 不要加营销式 hero。
- 不要在弹框里塞太多说明文字。
- 不要让按钮因为文案变长导致布局跳动。

移动端：

- `DialogContent` 默认 `max-w-[calc(100%-2rem)]`，适配手机。
- 内容区滚动，底部按钮固定在弹框底部。
- 长标题允许换行。

## 17. 测试计划

### 17.1 服务层测试点

如果项目没有测试框架，至少手动验证；如果后续补测试，优先覆盖：

- 创建 draft 公告。
- 创建 published 公告自动写 `publishedAt`。
- 更新 draft 到 published 自动写 `publishedAt`。
- published 公告下线后不再出现在未读列表。
- 未读列表排除已阅公告。
- 未读列表排除未开始公告。
- 未读列表排除已过期公告。
- `markAnnouncementRead` 重复调用不重复写记录。

### 17.2 API 手动验证

管理员：

```txt
GET /api/admin/announcements
POST /api/admin/announcements
PUT /api/admin/announcements/:id
DELETE /api/admin/announcements/:id
```

普通用户：

```txt
GET /api/announcements/unread
POST /api/announcements/:id/read
```

权限验证：

- 未登录访问用户接口返回 401。
- 普通用户访问后台接口失败。
- 管理员访问后台接口成功。

### 17.3 UI 验收

后台：

- `/admin` 左侧出现“公告”。
- `/admin/announcements` 列表加载正常。
- 点击“新建公告”打开弹框。
- 创建公告后列表刷新。
- 发布公告后用户能看到。
- 下线公告后用户不再看到。

用户：

- 登录后自动弹公告。
- 公告内容排版正常。
- 多条公告显示 `1 / N`。
- 点击“已阅，下一条”切换下一条。
- 最后一条点击“已阅”后关闭。
- 刷新页面不再出现已阅公告。
- 手机宽度下内容不溢出。

### 17.4 构建验证

必须跑：

```bash
pnpm lint
pnpm build
```

如果改了数据库：

```bash
pnpm db:generate
```

或根据当前部署方式手动确认 SQL。

## 18. 上线与回滚

### 18.1 上线顺序

推荐：

1. 先上线数据库表。
2. 上线后端 API。
3. 上线用户弹框组件，但没有公告时不会展示。
4. 上线后台公告管理页。
5. 管理员创建一条测试公告。
6. 使用测试用户确认弹框和已阅。
7. 再创建正式公告。

### 18.2 回滚策略

如果用户弹框有问题：

- 临时把所有公告 `status` 改成 `archived`。
- 或者前端暂时不挂载 `AnnouncementGate`。

数据库表可以保留，不影响旧功能。

### 18.3 灰度建议

如果担心影响所有用户：

- 第一版先加 `target_type` 字段会复杂。
- 更简单：先只发布给管理员测试，前端临时允许 admin 看。
- 验证后再发布全员公告。

正式目标用户分组可后续加：

```txt
target_type: all / admins / users / vip / selected_users
target_payload: json
```

## 19. 后续增强方向

### 19.1 已阅统计

后台公告详情页：

- 已阅人数。
- 未阅人数。
- 最近已阅用户。
- 按邮箱搜索用户是否已阅。

需要查询：

- `announcement_reads`
- `users`

### 19.2 公告详情页

新增：

```txt
app/admin/announcements/[id]/page.tsx
```

展示：

- 公告预览。
- 基本信息。
- 已阅统计。
- 已阅用户列表。

### 19.3 用户范围

新增字段：

```txt
target_type
target_payload
```

目标类型：

| target_type | 含义 |
| --- | --- |
| all | 全部登录用户 |
| admins | 管理员 |
| users | 普通用户 |
| vip | VIP 用户 |
| selected_users | 指定用户 |

第一版不做，避免查询逻辑膨胀。

### 19.4 非强制公告

新增行为：

- `require_ack = 0`
- 弹框显示关闭按钮。
- 关闭不写 `announcement_reads`，下次是否再弹由产品决定。

如果要“关闭后当天不再弹”，需要新增表或字段记录 dismiss：

```txt
announcement_dismissals
```

第一版不做。

## 20. 验收清单

### 20.1 数据库

- [ ] `announcements` 表已创建。
- [ ] `announcement_reads` 表已创建。
- [ ] `announcement_no` 唯一。
- [ ] `announcement_id + user_id` 唯一。
- [ ] schema 和 SQL 文件同步。

### 20.2 后端

- [ ] 后台创建公告必须管理员权限。
- [ ] 后台更新公告必须管理员权限。
- [ ] 后台下线公告必须管理员权限。
- [ ] 用户未读公告必须登录。
- [ ] 用户已阅公告必须登录。
- [ ] 未读接口只返回 published。
- [ ] 未读接口排除未开始公告。
- [ ] 未读接口排除已过期公告。
- [ ] 未读接口排除已阅公告。
- [ ] 已阅接口幂等。
- [ ] 后台操作写 `admin_action_logs`。

### 20.3 用户侧

- [ ] 登录后自动请求未读公告。
- [ ] 未登录不请求公告。
- [ ] 没有未读公告不渲染弹框。
- [ ] 单条公告展示正确。
- [ ] 多条公告逐条展示。
- [ ] 点击已阅后写入后端。
- [ ] 最后一条已阅后关闭弹框。
- [ ] 提交中按钮禁用。
- [ ] 请求失败显示错误。
- [ ] 移动端不溢出。

### 20.4 后台侧

- [ ] 后台导航新增“公告”。
- [ ] 公告列表展示状态、标题、时间、优先级。
- [ ] 新建公告弹框符合现有后台风格。
- [ ] 内容编辑器能创建段落、标题、列表、分隔线。
- [ ] 创建成功后列表刷新。
- [ ] 发布公告后用户可见。
- [ ] 下线公告后用户不可见。

### 20.5 安全

- [ ] 不使用任意 HTML 渲染公告。
- [ ] 链接协议做白名单。
- [ ] 用户不能替别人点已阅。
- [ ] 普通用户不能访问后台 API。
- [ ] 重复点击不会重复写记录。

## 21. 最小开发切片

如果只给一天时间，按这个切片做：

1. DB 表。
2. 服务层。
3. 用户未读/已阅 API。
4. 用户弹框队列。
5. 手动插入一条公告验证弹框。
6. 后台页面只做“新建已发布公告 + 列表 + 下线”。

暂缓：

- 编辑公告。
- 已阅明细。
- 用户分组。
- 完整富文本编辑器。
- 非强制公告。

这个切片可以让业务先跑起来，同时不牺牲数据结构和安全边界。

## 22. 推荐最终方案摘要

最终落地应采用：

- `announcements` 存公告。
- `announcement_reads` 存用户已阅。
- 后台 `/admin/announcements` 用 `Dialog` 新建公告。
- 富文本第一版用结构化 JSON，不直接存 HTML。
- 用户侧全局 `AnnouncementGate` 读取未读公告。
- 多条公告按队列逐条展示，逐条点击已阅。
- 所有后台操作写审计日志。
- 所有接口按登录态和管理员权限隔离。

这样既能快速上线，又不会把公告能力做成一次性弹窗 hack。后续要加用户分组、已阅统计、完整富文本，都可以在这套结构上继续扩展。
