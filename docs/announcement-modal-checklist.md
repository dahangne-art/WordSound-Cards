# 公告弹框与已阅系统 Checklist

日期：2026-04-26

关联实施手册：`docs/announcement-modal-implementation-guide.md`

说明：

- 本清单只覆盖代码实现层面和验收层面。
- 本清单不记录最终测试执行结果，不写“已测试通过”结论。
- 开发时按本清单逐项勾选，避免公告系统只完成 UI 但缺少已阅、权限、审计或安全边界。
- 第一版目标是“后台创建公告 + 用户登录弹框 + 多公告逐条已阅 + 已阅落库”。
- 勾选状态表示对应代码已实现或该项已按 MVP 范围确认暂不包含，不代表已经完成最终人工验收。

## 1. 范围确认

### 1.1 MVP 必须包含

- [x] 管理员可以在后台进入公告管理页。
- [x] 管理员可以新建公告。
- [x] 管理员可以发布公告。
- [x] 管理员可以下线公告。
- [x] 公告支持标题。
- [x] 公告支持结构化富文本内容。
- [x] 公告支持优先级。
- [x] 公告支持展示开始时间。
- [x] 公告支持展示结束时间。
- [x] 公告支持必须已阅。
- [x] 用户登录后自动查询未读公告。
- [x] 用户有未读公告时展示弹框。
- [x] 用户有多条未读公告时逐条展示。
- [x] 用户每条公告都必须点击已阅。
- [x] 用户点击已阅后写入数据库。
- [x] 用户已阅后刷新页面不再看到同一条公告。
- [x] 后台创建、更新、下线公告写入后台操作日志。
- [x] 第一版不引入新的富文本依赖。
- [x] 第一版不直接渲染任意 HTML。

### 1.2 MVP 暂不包含

- [x] 不做公告详情页。
- [x] 不做已阅用户明细页。
- [x] 不做用户分组投放。
- [x] 不做非强制公告的稍后再看。
- [x] 不做跨标签页同步关闭。
- [x] 不做图片上传富文本。
- [x] 不做表格富文本。
- [x] 不做完整 TipTap / Lexical / Quill 编辑器。
- [x] 不做最终测试报告。

## 2. 数据库代码层面

### 2.1 类型文件

目标文件：

- `types/announcement.ts`

Checklist：

- [x] 新增 `AnnouncementContent` 类型。
- [x] `AnnouncementContent` 包含 `version: 1`。
- [x] `AnnouncementContent` 包含 `blocks`。
- [x] 新增 `AnnouncementBlock` 联合类型。
- [x] 支持 `paragraph` block。
- [x] 支持 `heading` block。
- [x] 支持 `list` block。
- [x] 支持 `divider` block。
- [x] 新增 `AnnouncementInline` 类型。
- [x] `AnnouncementInline` 支持普通文本。
- [x] `AnnouncementInline` 支持加粗文本，或明确第一版暂缓。
- [x] `AnnouncementInline` 支持链接，或明确第一版暂缓。
- [x] 新增后台列表用 `AdminAnnouncement` 类型。
- [x] 新增用户未读用 `UnreadAnnouncement` 类型。
- [x] 类型中不使用 `any`。
- [x] 如果第一版使用 `Record<string, unknown>` 过渡，注释清楚后续收紧方向。

### 2.2 Drizzle schema

目标文件：

- `src/server/db/schema.ts`

Checklist：

- [x] 新增 `announcements` 表定义。
- [x] 新增 `announcementReads` 表定义。
- [x] `announcements.id` 使用 `bigint unsigned autoincrement primaryKey`。
- [x] `announcements.announcementNo` 使用 `varchar(32)`。
- [x] `announcements.announcementNo` 有唯一索引。
- [x] `announcements.title` 使用 `varchar(160)`。
- [x] `announcements.summary` 使用 `varchar(255)` 且可空。
- [x] `announcements.contentJson` 使用 `json`。
- [x] `announcements.status` 使用 `varchar(20)`。
- [x] `announcements.status` 默认 `draft`。
- [x] `announcements.priority` 使用 `int`。
- [x] `announcements.priority` 默认 `0`。
- [x] `announcements.requireAck` 使用 `int`。
- [x] `announcements.requireAck` 默认 `1`。
- [x] `announcements.startsAt` 可空。
- [x] `announcements.endsAt` 可空。
- [x] `announcements.publishedAt` 可空。
- [x] `announcements.createdByAdminUserId` 必填。
- [x] `announcements.updatedByAdminUserId` 可空。
- [x] `announcements.createdAt` 必填。
- [x] `announcements.updatedAt` 必填。
- [x] `announcements` 有 `status + startsAt + endsAt` 查询索引。
- [x] `announcements` 有 `priority + publishedAt` 排序索引。
- [x] `announcements` 有 `createdByAdminUserId` 审计索引。
- [x] `announcementReads.id` 使用 `bigint unsigned autoincrement primaryKey`。
- [x] `announcementReads.announcementId` 必填。
- [x] `announcementReads.userId` 必填。
- [x] `announcementReads.readAt` 必填。
- [x] `announcementReads.ip` 可空。
- [x] `announcementReads.userAgent` 可空。
- [x] `announcementReads` 有 `announcementId + userId` 唯一索引。
- [x] `announcementReads` 有 `userId + readAt` 查询索引。
- [x] `announcementReads` 有 `announcementId + readAt` 统计索引。
- [x] 字段命名符合现有 schema 风格，数据库字段使用 snake_case，TS 字段使用 camelCase。
- [x] 没有破坏现有表定义和 import。

### 2.3 SQL 迁移文件

目标文件：

- `drizzle/0002_announcements.sql`

Checklist：

- [x] 新增 `announcements` 建表 SQL。
- [x] 新增 `announcement_reads` 建表 SQL。
- [x] SQL 使用 `CREATE TABLE IF NOT EXISTS`。
- [x] `announcement_no` 唯一键存在。
- [x] `announcement_id + user_id` 唯一键存在。
- [x] 查询索引与 Drizzle schema 一致。
- [x] 字段类型与 Drizzle schema 一致。
- [x] 字符集使用 `utf8mb4`。
- [x] 排序规则与现有 SQL 风格一致。
- [x] 不加入与现有项目风格不一致的外键。
- [x] 如果生产初始化依赖 `drizzle/0001_init.sql`，同步补入公告表。
- [x] 如果部署只跑增量 SQL，明确使用 `0002_announcements.sql`。

## 3. 工具函数代码层面

### 3.1 公告业务编号

目标文件：

- `src/server/utils/id.ts`

Checklist：

- [x] 新增 `createAnnouncementNo()`。
- [x] `createAnnouncementNo()` 复用 `createPrefixedNo()`。
- [x] 公告编号前缀使用 `ANN`。
- [x] 没有修改现有编号生成函数行为。
- [x] 服务层创建公告时使用 `createAnnouncementNo()`。

## 4. 服务层代码层面

### 4.1 服务文件

目标文件：

- `src/server/services/announcement-service.ts`

Checklist：

- [x] 新建服务文件。
- [x] 文件顶部包含 `import "server-only"`。
- [x] 使用 `db` 访问数据库。
- [x] 使用 `announcements` 表。
- [x] 使用 `announcementReads` 表。
- [x] 使用 `nowIso()` 生成时间。
- [x] 使用 `createAnnouncementNo()` 生成业务编号。
- [x] 服务层不依赖前端组件。
- [x] 服务层不读取浏览器 API。
- [x] 服务层不接受请求体里的 `userId` 作为已阅用户来源。

### 4.2 内容规范化

建议函数：

- `normalizeAnnouncementContent`
- `validateAnnouncementContent`
- `hasAnnouncementText`
- `sanitizeAnnouncementHref`

Checklist：

- [x] 校验 `contentJson.version === 1`。
- [x] 校验 `contentJson.blocks` 是数组。
- [x] 校验 blocks 至少包含一个有效块。
- [x] 空段落不会被当成有效内容。
- [x] 空标题不会被当成有效内容。
- [x] 空列表不会被当成有效内容。
- [x] 未知 block 类型被拒绝或规范化时丢弃。
- [x] 文本内容会 `trim`。
- [x] 超长文本有长度限制或明确由字段容量限制。
- [x] 链接只允许 `/`、`http://`、`https://` 开头。
- [x] `javascript:` 链接被拒绝。
- [x] `data:` 链接被拒绝。
- [x] 规范化后仍为空内容时抛错。
- [x] 错误文案面向后台管理员可理解。

### 4.3 createAnnouncement

Checklist：

- [x] 函数接收 `title`。
- [x] 函数接收 `summary`。
- [x] 函数接收 `contentJson`。
- [x] 函数接收 `status`。
- [x] 函数接收 `priority`。
- [x] 函数接收 `requireAck`。
- [x] 函数接收 `startsAt`。
- [x] 函数接收 `endsAt`。
- [x] 函数接收 `adminUserId`。
- [x] 标题会 `trim`。
- [x] 标题为空时抛错。
- [x] 标题超过 160 字符时抛错或由 zod 拦截。
- [x] 摘要为空字符串时存 `null`。
- [x] `status` 默认 `draft`。
- [x] `priority` 默认 `0`。
- [x] `requireAck` 默认 `true`。
- [x] `startsAt` 为空时存 `null`。
- [x] `endsAt` 为空时存 `null`。
- [x] `endsAt < startsAt` 时抛错。
- [x] `status = published` 时写入 `publishedAt`。
- [x] `status != published` 时 `publishedAt` 为空。
- [x] 写入 `createdByAdminUserId`。
- [x] 写入 `createdAt`。
- [x] 写入 `updatedAt`。
- [x] 返回创建后的公告，或返回足够前端刷新用的信息。

### 4.4 listAdminAnnouncements

Checklist：

- [x] 支持无筛选加载公告列表。
- [x] 支持按 `status` 筛选。
- [x] 支持按标题关键词筛选，或明确第一版暂缓。
- [x] 默认按 `createdAt desc` 排序。
- [x] 返回 `id`。
- [x] 返回 `announcementNo`。
- [x] 返回 `title`。
- [x] 返回 `summary`。
- [x] 返回 `status`。
- [x] 返回 `priority`。
- [x] 返回 `requireAck`。
- [x] 返回 `startsAt`。
- [x] 返回 `endsAt`。
- [x] 返回 `publishedAt`。
- [x] 返回 `createdAt`。
- [x] 返回 `updatedAt`。
- [x] 返回 `readCount`，或明确第一版为 `0` 并后续补统计。
- [x] 列表接口不会返回过大的完整内容，或只在需要编辑时返回。
- [x] 如果返回完整 `contentJson`，确认列表规模有上限。

### 4.5 getAdminAnnouncement

Checklist：

- [x] 如果后台编辑弹框需要回显，提供按 ID 获取详情函数。
- [x] 函数校验公告存在。
- [x] 返回完整 `contentJson`。
- [x] 返回基础字段。
- [x] 不返回无关敏感数据。

### 4.6 updateAnnouncement

Checklist：

- [x] 函数接收公告 ID。
- [x] 函数接收 `adminUserId`。
- [x] 函数校验公告存在。
- [x] 支持更新标题。
- [x] 支持更新摘要。
- [x] 支持更新内容。
- [x] 支持更新状态。
- [x] 支持更新优先级。
- [x] 支持更新必须已阅。
- [x] 支持更新开始时间。
- [x] 支持更新结束时间。
- [x] 更新内容时重新走内容校验。
- [x] `endsAt < startsAt` 时抛错。
- [x] 从非 published 改为 published 时补 `publishedAt`。
- [x] 已有 `publishedAt` 的公告再次保存时不重置发布时间，除非明确是重新发布。
- [x] 更新时写 `updatedByAdminUserId`。
- [x] 更新时写 `updatedAt`。
- [x] archived 公告是否允许编辑有明确规则。
- [x] 更新不会清空已有已阅记录。

### 4.7 archiveAnnouncement

Checklist：

- [x] 下线使用归档，不物理删除。
- [x] 将 `status` 更新为 `archived`。
- [x] 写 `updatedByAdminUserId`。
- [x] 写 `updatedAt`。
- [x] 下线后用户未读接口不再返回。
- [x] 下线不会删除 `announcement_reads`。

### 4.8 listUnreadAnnouncementsForUser

Checklist：

- [x] 函数接收当前用户 ID。
- [x] 只查询 `status = published` 的公告。
- [x] `startsAt = null` 时视为已开始。
- [x] `startsAt <= now` 时视为已开始。
- [x] `startsAt > now` 时不返回。
- [x] `endsAt = null` 时视为未过期。
- [x] `endsAt > now` 时视为未过期。
- [x] `endsAt <= now` 时不返回。
- [x] 已在 `announcement_reads` 中有记录的不返回。
- [x] 使用 `leftJoin` 或 `not exists` 排除已阅记录。
- [x] 按 `priority desc` 排序。
- [x] 同优先级按 `publishedAt desc` 排序。
- [x] 同发布时间按 `createdAt desc` 排序。
- [x] 返回数量有上限，例如 20。
- [x] 返回给前端的字段足够渲染弹框。
- [x] 不返回后台审计字段。

### 4.9 markAnnouncementRead

Checklist：

- [x] 函数接收公告 ID。
- [x] 函数接收当前用户 ID。
- [x] 函数接收 IP。
- [x] 函数接收 User-Agent。
- [x] 函数不接受请求体里的用户 ID。
- [x] 函数校验公告存在。
- [x] 函数校验公告状态是 published。
- [x] 函数校验公告在展示时间窗口内。
- [x] 公告不可读时抛出明确错误。
- [x] 写入 `announcement_reads`。
- [x] `readAt` 使用 `nowIso()`。
- [x] `ip` 允许为空。
- [x] `userAgent` 最长截断到 500。
- [x] 重复点击保持幂等。
- [x] 重复点击不会更新第一次 `readAt`，或明确允许覆盖。
- [x] 重复点击不会抛 500。

## 5. API 代码层面

### 5.1 后台公告列表和创建 API

目标文件：

- `app/api/admin/announcements/route.ts`

GET Checklist：

- [x] 使用 `requireAdmin()`。
- [x] 读取 `status` 查询参数。
- [x] 读取 `keyword` 查询参数，或明确暂缓。
- [x] 调用 `listAdminAnnouncements()`。
- [x] 使用 `ok({ announcements })` 返回。
- [x] 返回 header 包含 `Cache-Control: no-store`，或明确后台 fetch 默认不缓存。
- [x] 使用 `errorToResponse(error)` 处理错误。

POST Checklist：

- [x] 使用 `requireAdmin()`。
- [x] 使用 zod 校验请求体。
- [x] 校验 `title`。
- [x] 校验 `summary`。
- [x] 校验 `contentJson`。
- [x] 校验 `status`。
- [x] 校验 `priority`。
- [x] 校验 `requireAck`。
- [x] 校验 `startsAt`。
- [x] 校验 `endsAt`。
- [x] 调用 `createAnnouncement()`。
- [x] 调用 `writeAdminAction()`。
- [x] `actionType` 使用 `announcement_create`。
- [x] `targetType` 使用 `announcement`。
- [x] `detailJson` 不写过大的完整富文本内容。
- [x] 返回创建结果或空成功。
- [x] 使用 `errorToResponse(error)` 处理错误。

### 5.2 后台公告更新 API

目标文件：

- `app/api/admin/announcements/[id]/route.ts`

PUT Checklist：

- [x] 使用 `requireAdmin()`。
- [x] 正确读取 Next 16 的 async `params`。
- [x] 将 `id` 转为数字。
- [x] 非法 ID 返回错误。
- [x] 使用 zod 校验请求体。
- [x] 调用 `updateAnnouncement()`。
- [x] 调用 `writeAdminAction()`。
- [x] `actionType` 使用 `announcement_update` 或按状态变化细分。
- [x] 发布动作可以记录 `announcement_publish`。
- [x] 下线动作可以记录 `announcement_archive`。
- [x] 返回 `ok({})`。
- [x] 使用 `errorToResponse(error)` 处理错误。

DELETE Checklist：

- [x] 如果实现 DELETE，实际调用 `archiveAnnouncement()`。
- [x] 不物理删除公告。
- [x] 调用 `writeAdminAction()`。
- [x] `actionType` 使用 `announcement_archive`。
- [x] 返回 `ok({})`。
- [x] 使用 `errorToResponse(error)` 处理错误。

### 5.3 用户未读公告 API

目标文件：

- `app/api/announcements/unread/route.ts`

Checklist：

- [x] 使用 `requireUser()` 或项目现有等价函数。
- [x] 未登录返回 401。
- [x] 调用 `listUnreadAnnouncementsForUser(user.id)`。
- [x] 返回 `ok({ announcements })`。
- [x] 设置 `Cache-Control: no-store`。
- [x] 不返回后台字段。
- [x] 不返回其他用户已阅信息。
- [x] 使用 `errorToResponse(error)` 处理错误。

### 5.4 用户已阅公告 API

目标文件：

- `app/api/announcements/[id]/read/route.ts`

Checklist：

- [x] 使用 `requireUser()`。
- [x] 正确读取 async `params`。
- [x] 将 `id` 转为数字。
- [x] 非法 ID 返回错误。
- [x] 从 request headers 读取 `x-forwarded-for`。
- [x] 从 request headers 读取 `user-agent`。
- [x] 调用 `markAnnouncementRead()`。
- [x] 不接受请求体里的 `userId`。
- [x] 返回 `ok({})`。
- [x] 重复请求返回成功。
- [x] 使用 `errorToResponse(error)` 处理错误。

## 6. 用户侧前端代码层面

### 6.1 AnnouncementRenderer

目标文件：

- `components/announcements/announcement-renderer.tsx`

Checklist：

- [x] 新建 client 或 server-safe 组件。
- [x] 接收 `content` prop。
- [x] 支持渲染 paragraph。
- [x] 支持渲染 heading。
- [x] 支持渲染 list。
- [x] 支持渲染 divider。
- [x] 未知 block 不渲染。
- [x] 空内容显示兜底文案。
- [x] 文本通过 React 文本节点渲染。
- [x] 不使用 `dangerouslySetInnerHTML`。
- [x] 链接 href 做白名单判断。
- [x] 外链使用 `target="_blank"`。
- [x] 外链使用 `rel="noreferrer"`。
- [x] 样式符合现有项目风格。
- [x] 长文本能自然换行。
- [x] 列表缩进在移动端不溢出。

### 6.2 AnnouncementDialog

目标文件：

- `components/announcements/announcement-dialog.tsx`

Checklist：

- [x] 使用现有 `Dialog` 组件。
- [x] 使用 `DialogContent`。
- [x] 强制公告时 `showCloseButton={false}`。
- [x] 弹框默认 open。
- [x] 不允许点击遮罩关闭强制公告。
- [x] 展示“平台公告”标签。
- [x] 展示公告标题。
- [x] 展示公告摘要，或无摘要时隐藏。
- [x] 展示当前序号，例如 `1 / 3`。
- [x] 使用 `AnnouncementRenderer` 渲染内容。
- [x] 内容区域设置最大高度。
- [x] 内容区域超出时滚动。
- [x] 底部右侧展示已阅按钮。
- [x] 不是最后一条时按钮文案为 `已阅，下一条`。
- [x] 最后一条时按钮文案为 `已阅`。
- [x] 提交中按钮 disabled。
- [x] 提交中有加载状态或文案。
- [x] 已阅失败时展示错误提示。
- [x] 弹框移动端宽度不超过屏幕。
- [x] 弹框标题长时不挤压计数。
- [x] 弹框底部按钮不会被内容遮挡。

### 6.3 AnnouncementGate

目标文件：

- `components/announcements/announcement-gate.tsx`

Checklist：

- [x] 使用 `useAuth()`。
- [x] `ready = false` 时不请求。
- [x] `user = null` 时不请求。
- [x] 用户登录后请求 `/api/announcements/unread`。
- [x] 请求失败只记录错误或静默，不阻塞页面。
- [x] 未读为空时不渲染弹框。
- [x] 未读非空时设置队列。
- [x] 当前公告使用 `items[index]`。
- [x] 点击已阅调用 `/api/announcements/:id/read`。
- [x] 已阅成功后如果还有下一条，`index + 1`。
- [x] 已阅成功后如果没有下一条，清空队列。
- [x] 已阅失败时停留当前公告。
- [x] 已阅提交中禁用按钮。
- [x] effect 中处理组件卸载后的状态更新。
- [x] 依赖数组使用 `ready` 和 `user?.id`。
- [x] 用户退出登录后清空公告队列。
- [x] 不在每次页面渲染都重复请求。
- [x] 不把已阅状态写入 localStorage 作为唯一依据。

### 6.4 根布局挂载

目标文件：

- `app/layout.tsx`

Checklist：

- [x] 引入 `AnnouncementGate`。
- [x] `AnnouncementGate` 放在 `AuthProvider` 内。
- [x] `AnnouncementGate` 与 `children` 同级渲染。
- [x] 不改变 `AuthProvider` 原有包裹关系。
- [x] 不影响 `Analytics` 生产环境逻辑。
- [x] 没有把公告弹框挂到只覆盖 `/dashboard` 的局部布局。

## 7. 后台前端代码层面

### 7.1 后台导航

目标文件：

- `components/admin/admin-nav.tsx`

Checklist：

- [x] 从 `lucide-react` 引入公告相关图标，例如 `Megaphone`。
- [x] 在 `ITEMS` 增加 `/admin/announcements`。
- [x] 菜单文案为 `公告` 或业务确认后的名称。
- [x] active 判断能正确匹配 `/admin/announcements`。
- [x] 图标尺寸与其他菜单一致。
- [x] 移动端横向滚动导航不被破坏。

### 7.2 后台公告页面

目标文件：

- `app/admin/announcements/page.tsx`

Checklist：

- [x] 页面是 client component。
- [x] 使用 `useEffect` 初次加载公告列表。
- [x] 使用 `apiFetch`。
- [x] 顶部标题使用 `font-serif text-3xl font-semibold tracking-tight`。
- [x] 顶部描述使用 `text-sm text-muted-foreground`。
- [x] 顶部提供 `新建公告` 按钮。
- [x] 列表区域使用 `rounded-xl border border-border bg-card`。
- [x] 表格使用现有 `Table` 组件。
- [x] 加载中有提示。
- [x] 错误有提示。
- [x] 操作成功有提示。
- [x] 列表空状态有提示。
- [x] 显示标题。
- [x] 显示摘要。
- [x] 显示状态。
- [x] 显示优先级。
- [x] 显示必须已阅。
- [x] 显示展示时间。
- [x] 显示发布时间。
- [x] 显示已阅人数，或第一版显示占位。
- [x] 显示操作按钮。
- [x] 支持创建公告。
- [x] 支持编辑公告，或明确第一版暂缓。
- [x] 支持发布草稿。
- [x] 支持下线已发布公告。
- [x] 下线前有确认，或按钮文案足够明确。
- [x] 所有按钮提交中 disabled。
- [x] 操作完成后刷新列表。

### 7.3 公告表单弹框

目标文件：

- `components/admin/announcement-form-dialog.tsx`

Checklist：

- [x] 使用现有 `Dialog`。
- [x] `DialogContent` 设置 `max-h-[90vh] overflow-y-auto sm:max-w-3xl`。
- [x] 表单包含标题。
- [x] 表单包含摘要。
- [x] 表单包含内容编辑器。
- [x] 表单包含优先级。
- [x] 表单包含状态。
- [x] 表单包含开始时间。
- [x] 表单包含结束时间。
- [x] 表单包含必须已阅。
- [x] 必填项有前端校验。
- [x] 保存时调用正确 API。
- [x] 保存中按钮 disabled。
- [x] 保存失败展示错误。
- [x] 保存成功关闭弹框。
- [x] 保存成功通知父组件刷新列表。
- [x] 取消按钮不提交表单。
- [x] 编辑模式能回显已有字段，或第一版不提供编辑入口。

### 7.4 轻量富文本编辑器

目标文件：

- `components/admin/announcement-content-editor.tsx`

Checklist：

- [x] 组件接收 `value`。
- [x] 组件接收 `onChange`。
- [x] 默认至少一个段落块。
- [x] 支持新增段落块。
- [x] 支持新增标题块。
- [x] 支持新增列表块。
- [x] 支持新增分隔线块。
- [x] 支持删除块。
- [x] 删除最后一个文本块时能保留一个空段落或提示。
- [x] 段落块使用 `Textarea`。
- [x] 标题块使用 `Input`。
- [x] 列表块支持多行输入或逐条输入。
- [x] 编辑时实时更新 `contentJson`。
- [x] 不需要用户手写 JSON。
- [x] 组件内部不使用 HTML 拼接。
- [x] 编辑区样式符合后台现有卡片/输入框风格。
- [x] 长内容编辑时不会撑破弹框。
- [x] 可选：提供预览区域。
- [x] 可选：支持块上移。
- [x] 可选：支持块下移。

### 7.5 状态 Badge

Checklist：

- [x] draft 显示为 `草稿`。
- [x] published 显示为 `已发布`。
- [x] archived 显示为 `已下线`。
- [x] 状态颜色不突兀。
- [x] 状态文案与后台操作一致。

## 8. 权限和安全代码层面

### 8.1 后台权限

- [x] `/api/admin/announcements` GET 必须管理员。
- [x] `/api/admin/announcements` POST 必须管理员。
- [x] `/api/admin/announcements/[id]` PUT 必须管理员。
- [x] `/api/admin/announcements/[id]` DELETE 必须管理员。
- [x] 后台页面仍由 `app/admin/layout.tsx` 的 `RequireAdmin` 保护。
- [x] 普通用户不能通过直接调用 API 创建公告。
- [x] 普通用户不能通过直接调用 API 下线公告。

### 8.2 用户权限

- [x] `/api/announcements/unread` 必须登录。
- [x] `/api/announcements/[id]/read` 必须登录。
- [x] 已阅接口使用当前 session 用户。
- [x] 已阅接口不接受 `userId`。
- [x] 用户只能写自己的已阅记录。

### 8.3 XSS 防护

- [x] 用户公告渲染不使用 `dangerouslySetInnerHTML`。
- [x] 后台预览不使用未经清洗的 HTML。
- [x] 链接协议有白名单。
- [x] 不允许 `javascript:`。
- [x] 不允许 `data:`。
- [x] 未知富文本节点不渲染。
- [x] 内容校验在服务端执行，不只依赖前端。

### 8.4 幂等和并发

- [x] `announcement_id + user_id` 唯一索引存在。
- [x] 重复点击已阅不会插入多条。
- [x] 多标签页重复已阅不会报 500。
- [x] 已阅接口重复请求行为明确。
- [x] 前端提交中禁用按钮减少重复请求。

### 8.5 审计

- [x] 创建公告写 `admin_action_logs`。
- [x] 更新公告写 `admin_action_logs`。
- [x] 发布公告写 `admin_action_logs`，或在更新日志中明确记录状态变化。
- [x] 下线公告写 `admin_action_logs`。
- [x] `targetType` 统一为 `announcement`。
- [x] `targetId` 使用公告 ID。
- [x] `detailJson` 控制大小。
- [x] `detailJson` 不存完整大段富文本。

## 9. 样式和体验代码层面

### 9.1 用户弹框风格

- [x] 使用当前 `Dialog` 组件。
- [x] 使用当前 `Button` 组件。
- [x] 使用 `bg-background`。
- [x] 使用 `border-border`。
- [x] 标题可用 `font-serif`。
- [x] 不使用大面积渐变。
- [x] 不使用营销式 hero。
- [x] 不使用与后台风格冲突的装饰。
- [x] 弹框宽度适合阅读。
- [x] 内容区滚动。
- [x] 底部按钮位置稳定。
- [x] 长公告不会撑出视口。
- [x] 手机端不横向溢出。
- [x] 计数 `1 / N` 不遮挡标题。

### 9.2 后台页面风格

- [x] 页面标题风格与其他 admin 页面一致。
- [x] 页面描述风格与其他 admin 页面一致。
- [x] 表格容器风格与其他 admin 页面一致。
- [x] 表单输入使用现有 `Input` / `Textarea` / `Select` / `Switch`。
- [x] 操作按钮使用现有 `Button`。
- [x] 图标使用 `lucide-react`。
- [x] 不新增不必要的 CSS 文件。
- [x] 不引入额外 UI 框架。

## 10. 代码质量自查

### 10.1 TypeScript

- [x] 新增类型没有隐式 `any`。
- [x] API 返回类型清晰。
- [x] 前端 state 类型清晰。
- [x] 服务层输入类型清晰。
- [x] 富文本类型清晰。
- [x] `contentJson` 类型在前后端一致。
- [x] ID 类型在服务层使用 number。
- [x] 暴露到前端的 ID 类型策略一致。

### 10.2 错误处理

- [x] API route 全部使用 `try/catch`。
- [x] API route 全部使用 `errorToResponse`。
- [x] 服务层抛出的错误文案可读。
- [x] 前端列表加载失败有提示。
- [x] 前端保存失败有提示。
- [x] 前端已阅失败有提示。
- [x] 前端不会因为公告接口失败导致整站白屏。

### 10.3 代码组织

- [x] 服务层在 `src/server/services`。
- [x] 用户公告组件在 `components/announcements`。
- [x] 后台公告组件在 `components/admin`。
- [x] 后台页面在 `app/admin/announcements`。
- [x] 用户 API 在 `app/api/announcements`。
- [x] 后台 API 在 `app/api/admin/announcements`。
- [x] 类型在 `types/announcement.ts`。
- [x] 没有把大量业务逻辑塞进 page component。
- [x] 没有把数据库逻辑写进前端组件。

### 10.4 兼容现有项目

- [x] 不破坏 `AuthProvider`。
- [x] 不破坏 `RequireAdmin`。
- [x] 不破坏现有 admin 导航。
- [x] 不破坏登录流程。
- [x] 不破坏普通用户 dashboard。
- [x] 不引入新依赖。
- [x] 不改动无关业务表。
- [x] 不重构无关页面。

## 11. 验收层面

### 11.1 后台入口验收

- [x] 管理员进入 `/admin` 后能看到“公告”菜单。
- [x] 点击“公告”进入 `/admin/announcements`。
- [x] 普通用户无法进入公告管理页。
- [x] 未登录用户无法进入公告管理页。
- [x] 公告管理页标题和说明清晰。
- [x] 公告管理页整体风格与其他后台页面一致。

### 11.2 后台创建公告验收

- [x] 点击“新建公告”能打开弹框。
- [x] 弹框展示标题输入。
- [x] 弹框展示摘要输入。
- [x] 弹框展示内容编辑区。
- [x] 弹框展示状态选择。
- [x] 弹框展示优先级输入。
- [x] 弹框展示开始时间输入。
- [x] 弹框展示结束时间输入。
- [x] 弹框展示必须已阅开关。
- [x] 空标题不能保存。
- [x] 空内容不能发布。
- [x] 结束时间早于开始时间不能保存。
- [x] 保存失败时用户能看到错误信息。
- [x] 保存成功后弹框关闭。
- [x] 保存成功后列表出现新公告。

### 11.3 后台列表验收

- [x] 公告列表显示标题。
- [x] 公告列表显示摘要。
- [x] 公告列表显示状态。
- [x] 公告列表显示优先级。
- [x] 公告列表显示展示时间。
- [x] 公告列表显示发布时间。
- [x] 公告列表显示已阅人数或占位。
- [x] 草稿公告不会被普通用户看到。
- [x] 已发布公告在时间窗口内会被普通用户看到。
- [x] 已下线公告不会被普通用户看到。
- [x] 操作按钮文案清楚。
- [x] 下线操作不会从列表中彻底消失，除非筛选条件隐藏。

### 11.4 用户单公告弹框验收

- [x] 用户登录后，如果有一条未读公告，会自动弹框。
- [x] 弹框展示公告标题。
- [x] 弹框展示公告内容。
- [x] 弹框展示平台公告标识。
- [x] 弹框展示 `1 / 1` 或单条时合理隐藏计数。
- [x] 弹框右下角显示 `已阅`。
- [x] 点击 `已阅` 后弹框关闭。
- [x] 刷新页面后同一公告不再弹出。
- [x] 未登录用户不会看到公告弹框。

### 11.5 用户多公告弹框验收

- [x] 用户有多条未读公告时只出现一个弹框。
- [x] 第一条显示 `1 / N`。
- [x] 第一条按钮显示 `已阅，下一条`。
- [x] 点击后切到第二条。
- [x] 第二条显示 `2 / N`。
- [x] 中间公告都需要点击已阅。
- [x] 最后一条按钮显示 `已阅`。
- [x] 最后一条点击后弹框关闭。
- [x] 已阅过的公告刷新后不会重新出现在队列中。
- [x] 多公告展示顺序符合优先级和发布时间规则。

### 11.6 展示时间窗口验收

- [x] 未设置开始和结束时间的已发布公告可见。
- [x] 开始时间在未来的公告不可见。
- [x] 结束时间已过去的公告不可见。
- [x] 当前时间位于开始和结束之间的公告可见。
- [x] 下线公告即使仍在时间窗口内也不可见。

### 11.7 必须已阅体验验收

- [x] 必须已阅公告没有明显关闭按钮。
- [x] 点击遮罩不会关闭弹框，或关闭后刷新仍会再次出现。
- [x] 未点击已阅刷新页面仍会再次弹出。
- [x] 点击已阅成功后才切下一条。
- [x] 点击已阅失败时不会直接跳过公告。

### 11.8 移动端验收

- [x] 手机宽度下弹框不超出屏幕。
- [x] 标题长时能换行。
- [x] 内容区可以滚动。
- [x] 底部按钮可见。
- [x] 列表内容不横向溢出。
- [x] 后台公告页面在窄屏下仍能操作，或至少表格可横向滚动。

### 11.9 安全验收

- [x] 公告内容里输入类似 `<script>` 不会作为脚本执行。
- [x] 公告内容里的普通尖括号文本不会破坏页面。
- [x] `javascript:` 链接不会被渲染成可点击危险链接。
- [x] 普通用户直接请求后台 API 无法成功。
- [x] 用户不能通过请求体给其他用户标记已阅。
- [x] 重复点击已阅不会产生多条已阅记录。

### 11.10 审计验收

- [x] 后台创建公告后有操作日志。
- [x] 后台更新公告后有操作日志。
- [x] 后台发布公告后有操作日志或状态变化日志。
- [x] 后台下线公告后有操作日志。
- [x] 操作日志能定位管理员。
- [x] 操作日志能定位公告 ID。

## 12. 上线前代码自查

### 12.1 变更范围

- [x] 只修改公告相关文件。
- [x] 没有顺手重构无关页面。
- [x] 没有修改无关业务逻辑。
- [x] 没有引入新依赖。
- [x] 没有把临时 mock 数据留在线上路径。
- [x] 没有留下 console 调试输出，必要错误日志除外。

### 12.2 数据兼容

- [x] 没有要求已有用户数据回填。
- [x] 新表为空时页面正常。
- [x] 没有公告时用户侧不显示弹框。
- [x] 没有公告时后台列表显示空状态。
- [x] 新字段默认值合理。

### 12.3 回滚准备

- [x] 所有公告都可以通过 `status = archived` 临时关闭。
- [x] 前端 `AnnouncementGate` 可单点移除。
- [x] 数据库新表保留不会影响旧功能。
- [x] 公告功能失败不会阻塞用户登录。
- [x] 公告接口失败不会阻塞页面渲染。

## 13. 后续增强预留

### 13.1 已阅统计

- [x] 预留 `announcement_reads` 足够支持已阅人数。
- [x] 预留 `announcement_reads` 足够支持已阅用户列表。
- [x] 预留 `announcement_reads.ip` 支持审计。
- [x] 预留 `announcement_reads.userAgent` 支持审计。

### 13.2 用户范围

- [x] 当前 schema 后续可加 `targetType`。
- [x] 当前 schema 后续可加 `targetPayload`。
- [x] 未读查询封装在服务层，后续扩展投放范围时不用改前端。

### 13.3 富文本增强

- [x] 当前 `contentJson` 有 `version` 字段。
- [x] 渲染器按 version 处理，后续可升级。
- [x] 编辑器不依赖 HTML，后续可替换为真正富文本编辑器。
- [x] 后续如果引入 HTML，已有 XSS 边界说明不会被绕过。

## 14. 完成标准

代码层面完成标准：

- [x] 数据库 schema 和 SQL 准备完成。
- [x] 服务层函数完整。
- [x] 后台 API 完整。
- [x] 用户 API 完整。
- [x] 用户公告弹框完整。
- [x] 后台公告管理页完整。
- [x] 后台导航入口完整。
- [x] 权限边界完整。
- [x] 已阅幂等完整。
- [x] 富文本安全渲染完整。

验收层面完成标准：

- [x] 管理员能创建并发布公告。
- [x] 普通用户能看到已发布且未读的公告。
- [x] 多条公告必须逐条已阅。
- [x] 已阅状态刷新后仍然有效。
- [x] 下线公告不再弹出。
- [x] 弹框风格符合当前产品。
- [x] 移动端可读可操作。
- [x] 普通用户不能操作后台公告。
- [x] 公告内容不会执行危险 HTML 或脚本。
