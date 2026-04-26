# 邀请码与兑换码开发 Checklist

日期：2026-04-26

关联文档：

- `docs/invite-and-redemption-code-requirements.md`
- `docs/invite-and-redemption-code-implementation-guide.md`
- `docs/invitation-recharge-rebate-checklist.md`

说明：

状态：代码实现项、功能验收项和代码审查项已按当前实现完成勾选；上线前人工确认项仍需运营/产品/管理员确认。

- 本 checklist 只覆盖代码层面和功能验收层面。
- 不写“最终测试已通过”类结论，因为这些必须在实现完成后由执行者实际运行和确认。
- 每个阶段完成后，应先确认代码项，再确认对应验收项。

## 1. 代码层 Checklist

### 1.1 数据库 schema

- [x] 在 `src/server/db/schema.ts` 的 `users` 表增加 `inviteCode` 字段。
- [x] 在 `src/server/db/schema.ts` 的 `users` 表增加 `invitedByUserId` 字段。
- [x] 在 `src/server/db/schema.ts` 的 `users` 表增加 `invitedByInviteCodeId` 字段。
- [x] 给 `users.inviteCode` 增加唯一索引 `uk_users_invite_code`。
- [x] 给 `users.invitedByUserId` 增加普通索引 `idx_users_invited_by_user`。
- [x] 新增 `invitationCodes` Drizzle 表。
- [x] `invitationCodes.code` 使用唯一索引。
- [x] `invitationCodes.ownerUserId` 使用普通索引。
- [x] `invitationCodes.status + expiresAt` 使用组合索引。
- [x] 新增 `invitationRecords` Drizzle 表。
- [x] `invitationRecords.recordNo` 使用唯一索引。
- [x] `invitationRecords.inviteeUserId` 使用唯一索引，保证一个用户只能被邀请一次。
- [x] `invitationRecords.inviterUserId + createdAt` 使用组合索引。
- [x] `invitationRecords.inviteCodeId + createdAt` 使用组合索引。
- [x] 新增 `redemptionCodes` Drizzle 表。
- [x] `redemptionCodes.code` 使用唯一索引。
- [x] `redemptionCodes.status + expiresAt` 使用组合索引。
- [x] `redemptionCodes.createdByAdminUserId` 使用普通索引。
- [x] 新增 `redemptionRecords` Drizzle 表。
- [x] `redemptionRecords.recordNo` 使用唯一索引。
- [x] `redemptionRecords.userId + redemptionCodeId + requestId` 使用唯一索引。
- [x] `redemptionRecords.userId + createdAt` 使用组合索引。
- [x] `redemptionRecords.redemptionCodeId + createdAt` 使用组合索引。
- [x] 新表字段名使用当前项目已有 snake_case 数据库命名风格。
- [x] 新 Drizzle 字段名使用当前项目已有 camelCase TypeScript 命名风格。
- [x] 新表位置放在账号/运营权益区域，避免和支付订单表混在一起。

### 1.2 初始化 SQL

- [x] 在 `drizzle/0001_init.sql` 中给 `users` 增加 `invite_code` 补列。
- [x] 在 `drizzle/0001_init.sql` 中给 `users` 增加 `invited_by_user_id` 补列。
- [x] 在 `drizzle/0001_init.sql` 中给 `users` 增加 `invited_by_invite_code_id` 补列。
- [x] 在 `drizzle/0001_init.sql` 中给 `users.invite_code` 增加唯一索引。
- [x] 在 `drizzle/0001_init.sql` 中给 `users.invited_by_user_id` 增加普通索引。
- [x] 在 `drizzle/0001_init.sql` 中新增 `invitation_codes` 建表 SQL。
- [x] 在 `drizzle/0001_init.sql` 中新增 `invitation_records` 建表 SQL。
- [x] 在 `drizzle/0001_init.sql` 中新增 `redemption_codes` 建表 SQL。
- [x] 在 `drizzle/0001_init.sql` 中新增 `redemption_records` 建表 SQL。
- [x] 所有新建表 SQL 使用 `CREATE TABLE IF NOT EXISTS`。
- [x] 所有补列 SQL 使用当前项目支持的 `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` 风格。
- [x] 所有补索引 SQL 使用当前项目支持的 `ADD KEY IF NOT EXISTS` 或 `ADD UNIQUE KEY IF NOT EXISTS` 风格。
- [x] 新 SQL 不修改已有字段含义。
- [x] 新 SQL 不删除或重建已有表。

### 1.3 ID 和码生成

- [x] 在 `src/server/utils/id.ts` 增加 `createInvitationRecordNo()`。
- [x] 在 `src/server/utils/id.ts` 增加 `createRedemptionRecordNo()`。
- [x] 在 `src/server/utils/id.ts` 增加可读短码生成方法，例如 `createHumanCode()`。
- [x] 短码字符集排除容易混淆的 `I`、`O`、`0`、`1`。
- [x] 邀请码生成逻辑支持多次尝试查重。
- [x] 生成唯一邀请码失败时抛出清晰错误。
- [x] 不复用短信验证码字段名或逻辑生成邀请码。

### 1.4 邀请码服务

- [x] 新增 `src/server/services/invitation-service.ts`。
- [x] 实现 `normalizeInviteCode(code)`。
- [x] `normalizeInviteCode` 对输入执行 trim。
- [x] `normalizeInviteCode` 对输入执行 uppercase。
- [x] `normalizeInviteCode` 移除中间空白或拒绝中间空白。
- [x] 邀请码校验限制最大长度。
- [x] 邀请码校验限制允许字符。
- [x] 实现 `ensureUserInviteCode(userId)`。
- [x] `ensureUserInviteCode` 对已有 `users.inviteCode` 直接返回。
- [x] `ensureUserInviteCode` 能给老用户补 `users.inviteCode`。
- [x] `ensureUserInviteCode` 能补齐对应 `invitation_codes` 记录。
- [x] `ensureUserInviteCode` 写入用户邀请码时使用事务。
- [x] `ensureUserInviteCode` 写入前重新确认用户是否已有邀请码，避免并发重复生成。
- [x] 实现 `applyInvitationOnRegister(tx, input)`。
- [x] `applyInvitationOnRegister` 在邀请码为空时返回未应用状态。
- [x] `applyInvitationOnRegister` 使用事务内 executor，不直接使用全局 `db`。
- [x] `applyInvitationOnRegister` 查询邀请码时加锁。
- [x] `applyInvitationOnRegister` 校验邀请码存在。
- [x] `applyInvitationOnRegister` 校验邀请码状态为 `active`。
- [x] `applyInvitationOnRegister` 校验邀请码未到期。
- [x] `applyInvitationOnRegister` 校验邀请码已到生效时间。
- [x] `applyInvitationOnRegister` 校验邀请码没有超过 `maxUses`。
- [x] `applyInvitationOnRegister` 校验不能使用自己的邀请码。
- [x] `applyInvitationOnRegister` 校验邀请人存在。
- [x] `applyInvitationOnRegister` 校验邀请人账号未禁用。
- [x] `applyInvitationOnRegister` 写入 `invitation_records`。
- [x] `applyInvitationOnRegister` 更新 `users.invitedByUserId`。
- [x] `applyInvitationOnRegister` 更新 `users.invitedByInviteCodeId`。
- [x] `applyInvitationOnRegister` 给被邀请人发 `invitee_reward` 账本。
- [x] `applyInvitationOnRegister` 给邀请人发 `inviter_reward` 账本。
- [x] `applyInvitationOnRegister` 更新 `invitation_codes.usedCount`。
- [x] `applyInvitationOnRegister` 对渠道邀请码支持 `ownerUserId = null`。
- [x] `applyInvitationOnRegister` 对渠道邀请码不发邀请人奖励。
- [x] 实现 `getUserInvitationSummary(userId)`。
- [x] `getUserInvitationSummary` 返回邀请码。
- [x] `getUserInvitationSummary` 返回邀请链接。
- [x] `getUserInvitationSummary` 返回已邀请人数。
- [x] `getUserInvitationSummary` 返回邀请奖励累计 credits。
- [x] `getUserInvitationSummary` 返回最近邀请记录。
- [x] 邀请记录里的被邀请用户邮箱做必要脱敏。

### 1.5 注册服务接入

- [x] 修改 `src/server/services/user-service.ts` 的 `createUser` 入参，增加 `inviteCode`。
- [x] 修改 `src/server/services/user-service.ts` 的 `createUser` 入参，增加 `clientIp`。
- [x] 创建用户时生成新用户自己的邀请码。
- [x] 插入 `users` 时写入 `inviteCode`。
- [x] 用户创建事务内插入对应 `invitation_codes` 用户邀请码记录。
- [x] 继续保留现有 `register_gift` 发放逻辑。
- [x] 在同一个注册事务内调用 `applyInvitationOnRegister`。
- [x] 无邀请码注册路径不改变当前注册行为。
- [x] 邀请码无效时整个注册事务回滚。
- [x] 注册失败时不写 `invitation_records`。
- [x] 注册失败时不写 `invitee_reward` 账本。
- [x] 注册失败时不写 `inviter_reward` 账本。
- [x] `getSafeUserProfile` 如需返回邀请码，新增字段时兼容旧前端。
- [x] `listAdminUsers` 如需展示邀请来源，新增字段时兼容旧数据。

### 1.6 注册 API 接入

- [x] 修改 `app/api/auth/register/route.ts` 的 zod schema，增加 `inviteCode` 可选字段。
- [x] `inviteCode` 最大长度有限制。
- [x] 调用 `createUser` 时传入 `inviteCode`。
- [x] 调用 `createUser` 时传入请求 IP。
- [x] 注册 API 继续校验短信验证码。
- [x] 注册 API 继续创建 session。
- [x] 注册 API 返回结构保持旧前端兼容。
- [x] 如返回 `invitation` 摘要，前端能兼容该字段为空。
- [x] 邀请码错误时返回清晰中文错误信息。

### 1.7 Auth Context 接入

- [x] 修改 `lib/auth-context.tsx` 中 `register` 的 TypeScript 入参类型，增加 `inviteCode`。
- [x] `register` 请求体传入 `inviteCode`。
- [x] `inviteCode` 为空时不传或传 `undefined`。
- [x] `register` 成功后仍刷新账号状态。
- [x] `register` 成功后余额显示能覆盖邀请码奖励后的余额。
- [x] 未修改登录逻辑。
- [x] 未修改登出逻辑。

### 1.8 注册页 UI

- [x] 修改 `app/login/page.tsx`，增加 `inviteCode` state。
- [x] 增加 URL 邀请码初始化状态，避免重复覆盖用户手动输入。
- [x] 读取 `searchParams.get("mode")`。
- [x] 读取 `searchParams.get("invite")`。
- [x] 可选兼容 `searchParams.get("inviter")`。
- [x] 可选兼容 `searchParams.get("ref")`。
- [x] URL 有 `mode=register` 时自动切到注册 Tab。
- [x] URL 有 `invite` 时自动切到注册 Tab。
- [x] URL 有 `invite` 时自动填入邀请码。
- [x] 用户手动修改邀请码后不会被 effect 再次覆盖。
- [x] 注册表单中增加“邀请码（选填）”输入框。
- [x] 邀请码输入框只在注册模式展示。
- [x] 邀请码输入框不影响登录模式。
- [x] 邀请码输入框建议放在短信验证码之后、提交按钮之前。
- [x] 输入邀请码时自动大写或提交前标准化。
- [x] 注册提交时传入 `inviteCode`。
- [x] 无邀请码时注册提交仍正常。
- [x] 邀请码错误时显示后端错误。
- [x] 页面文案不把邀请码和短信验证码混淆。
- [x] URL 参数不使用 `code`。

### 1.9 用户邀请 API

- [x] 新增 `app/api/me/invitation/route.ts`。
- [x] API 使用 `requireUser()`。
- [x] API 调用 `ensureUserInviteCode(user.id)`。
- [x] API 调用 `getUserInvitationSummary(user.id)`。
- [x] API 返回 `inviteCode`。
- [x] API 返回 `inviteUrl`。
- [x] API 返回 `invitedCount`。
- [x] API 返回 `rewardedCredits`。
- [x] API 返回最近邀请记录。
- [x] `inviteUrl` 使用当前 request origin 生成。
- [x] API 响应加 `Cache-Control: no-store`。

### 1.10 用户邀请页

- [x] 新增 `app/dashboard/invitation/page.tsx`。
- [x] 页面加载邀请摘要 API。
- [x] 页面展示当前邀请码。
- [x] 页面展示完整邀请链接。
- [x] 页面提供复制邀请链接按钮。
- [x] 复制成功后显示轻提示。
- [x] 页面展示已邀请人数。
- [x] 页面展示已获得奖励 credits。
- [x] 页面展示最近邀请记录。
- [x] 空邀请记录时展示空状态。
- [x] 加载失败时展示错误信息。
- [x] 页面使用现有 UI 组件。
- [x] 页面在移动端不横向溢出。
- [x] 邀请链接长文本不撑爆布局。
- [x] 修改 `components/dashboard/dashboard-nav.tsx` 增加“邀请有礼”入口。
- [x] 导航图标使用 `lucide-react` 现有图标。

### 1.11 兑换码服务

- [x] 新增 `src/server/services/redemption-code-service.ts`。
- [x] 实现 `normalizeRedemptionCode(code)`。
- [x] `normalizeRedemptionCode` 对输入执行 trim。
- [x] `normalizeRedemptionCode` 对输入执行 uppercase。
- [x] `normalizeRedemptionCode` 移除中间空白或拒绝中间空白。
- [x] 实现 `redeemCode(input)`。
- [x] `redeemCode` 要求 `requestId`。
- [x] `redeemCode` 使用事务。
- [x] `redeemCode` 查询兑换码时加锁。
- [x] `redeemCode` 校验兑换码存在。
- [x] `redeemCode` 校验兑换码状态为 `active`。
- [x] `redeemCode` 校验兑换码未到期。
- [x] `redeemCode` 校验兑换码已到生效时间。
- [x] `redeemCode` 校验兑换码总使用次数未用完。
- [x] `redeemCode` 校验当前用户未超过 `perUserLimit`。
- [x] `redeemCode` 使用 `requestId` 处理重复提交。
- [x] credits 兑换走 `applyWalletChange`。
- [x] credits 兑换账本 `changeType = redemption_code`。
- [x] credits 兑换 remark 包含兑换码快照。
- [x] 兑换成功写入 `redemption_records`。
- [x] 兑换成功更新 `redemption_codes.usedCount`。
- [x] 兑换记录保存兑换码快照。
- [x] 兑换记录保存实际发放 credits。
- [x] 兑换记录保存实际发放 VIP 天数。
- [x] 兑换记录保存 credits 入账 `ledgerId`。
- [x] 兑换记录保存 VIP 发放 `membershipGrantId`。
- [x] 兑换记录保存 client IP。
- [x] 实现 `listUserRedemptionRecords(userId)`。
- [x] 实现后台需要的 `listAdminRedemptionCodes(filters)`。
- [x] 实现后台需要的 `createRedemptionCode(input)`。
- [x] 实现后台需要的 `updateRedemptionCode(id, input)`。
- [x] 实现后台需要的 `listAdminRedemptionRecords(filters)`。

### 1.12 会员兑换扩展

- [x] 不走只做 credits 的 MVP 路径，本次已支持 VIP/mixed 兑换代码。
- [x] 正式版新增不依赖订单的会员发放方法。
- [x] 会员发放方法支持免费用户从当前时间开始开通。
- [x] 会员发放方法支持未过期 VIP 从原到期时间顺延。
- [x] 会员发放方法支持已过期 VIP 从当前时间开始计算。
- [x] 会员发放方法写入会员发放记录。
- [x] 会员发放记录能标记来源为 `redemption_code`。
- [x] 如果修改 `membership_grants`，同步修改 Drizzle schema。
- [x] 如果修改 `membership_grants`，同步修改初始化 SQL。
- [x] `redemption-code-service` 对 `vip_days` 调用会员发放方法。
- [x] `redemption-code-service` 对 `mixed` 同时发 credits 和 VIP。

### 1.13 用户兑换 API

- [x] 新增 `app/api/redemption-codes/redeem/route.ts`。
- [x] API 使用 `requireUser()`。
- [x] API zod schema 校验 `code`。
- [x] API zod schema 校验 `requestId`。
- [x] API 调用 `redeemCode`。
- [x] API 传入 client IP。
- [x] API 兑换成功后返回兑换记录摘要。
- [x] API 兑换成功后返回最新用户资料或钱包/会员摘要。
- [x] API 响应加 `Cache-Control: no-store`。
- [x] API 对重复兑换返回清晰中文错误。
- [x] API 对过期兑换码返回清晰中文错误。
- [x] API 对停用兑换码返回清晰中文错误。
- [x] 新增 `app/api/redemption-codes/records/route.ts`。
- [x] 兑换记录 API 使用 `requireUser()`。
- [x] 兑换记录 API 只返回当前用户记录。
- [x] 兑换记录 API 响应加 `Cache-Control: no-store`。

### 1.14 用户兑换页

- [x] 新增 `app/dashboard/redemption/page.tsx`。
- [x] 页面包含兑换码输入框。
- [x] 页面包含兑换按钮。
- [x] 页面提交时生成 `requestId`。
- [x] 页面提交时按钮进入 loading 状态。
- [x] 页面提交时禁止重复点击。
- [x] 页面兑换成功后刷新账号余额。
- [x] 页面兑换成功后刷新会员状态。
- [x] 页面兑换成功后刷新兑换记录。
- [x] 页面兑换成功后清空输入框。
- [x] 页面展示成功提示。
- [x] 页面展示失败提示。
- [x] 页面展示兑换记录列表。
- [x] 空兑换记录时展示空状态。
- [x] 输入框自动大写或提交前标准化。
- [x] 页面在移动端不横向溢出。
- [x] 修改 `components/dashboard/dashboard-nav.tsx` 增加“兑换码”入口。
- [x] 导航图标使用 `lucide-react` 现有图标。

### 1.15 后台邀请码 API

- [x] 新增 `app/api/admin/invitation-codes/route.ts`。
- [x] `GET /api/admin/invitation-codes` 使用 `requireAdmin()`。
- [x] 邀请码列表支持按 code 筛选。
- [x] 邀请码列表支持按 status 筛选。
- [x] 邀请码列表支持按 ownerEmail 筛选。
- [x] 邀请码列表返回使用次数。
- [x] 邀请码列表返回奖励配置。
- [x] 邀请码列表返回有效期。
- [x] `POST /api/admin/invitation-codes` 使用 `requireAdmin()`。
- [x] 创建渠道邀请码时允许 code 为空，由后端生成。
- [x] 创建渠道邀请码时 ownerUserId 默认为 null。
- [x] 创建邀请码校验奖励 credits 非负。
- [x] 创建邀请码校验 maxUses 为空或为正整数。
- [x] 创建邀请码写 `admin_action_logs`。
- [x] 新增 `app/api/admin/invitation-codes/[id]/route.ts`。
- [x] 更新邀请码 API 支持启停。
- [x] 更新邀请码 API 支持修改奖励。
- [x] 更新邀请码 API 支持修改 maxUses。
- [x] 更新邀请码 API 支持修改有效期。
- [x] 更新邀请码 API 写 `admin_action_logs`。
- [x] 新增 `app/api/admin/invitation-records/route.ts`。
- [x] 邀请记录 API 支持按邀请码筛选。
- [x] 邀请记录 API 支持按邀请人邮箱筛选。
- [x] 邀请记录 API 支持分页。

### 1.16 后台兑换码 API

- [x] 新增 `app/api/admin/redemption-codes/route.ts`。
- [x] `GET /api/admin/redemption-codes` 使用 `requireAdmin()`。
- [x] 兑换码列表支持按 code 筛选。
- [x] 兑换码列表支持按 status 筛选。
- [x] 兑换码列表支持按 rewardType 筛选。
- [x] 兑换码列表返回 usedCount。
- [x] 兑换码列表返回 maxUses。
- [x] 兑换码列表返回 perUserLimit。
- [x] 兑换码列表返回有效期。
- [x] `POST /api/admin/redemption-codes` 使用 `requireAdmin()`。
- [x] 创建兑换码时允许 code 为空，由后端生成。
- [x] 创建兑换码校验 rewardType。
- [x] 创建兑换码校验 rewardCredits。
- [x] 创建兑换码校验 rewardVipDays。
- [x] 创建兑换码校验 maxUses。
- [x] 创建兑换码校验 perUserLimit。
- [x] 创建兑换码写 `admin_action_logs`。
- [x] 新增 `app/api/admin/redemption-codes/[id]/route.ts`。
- [x] 更新兑换码 API 支持启停。
- [x] 更新兑换码 API 支持修改奖励。
- [x] 更新兑换码 API 支持修改 maxUses。
- [x] 更新兑换码 API 支持修改 perUserLimit。
- [x] 更新兑换码 API 支持修改有效期。
- [x] 更新兑换码 API 写 `admin_action_logs`。
- [x] 新增 `app/api/admin/redemption-records/route.ts`。
- [x] 兑换记录 API 支持按 code 筛选。
- [x] 兑换记录 API 支持按用户邮箱筛选。
- [x] 兑换记录 API 支持分页。

### 1.17 后台页面

- [x] 新增 `app/admin/invitation-codes/page.tsx`。
- [x] 邀请码后台页展示创建表单。
- [x] 邀请码后台页展示邀请码列表。
- [x] 邀请码后台页支持启停。
- [x] 邀请码后台页支持编辑基础配置。
- [x] 邀请码后台页展示 usedCount/maxUses。
- [x] 邀请码后台页展示有效期。
- [x] 邀请码后台页展示 owner/channel 信息。
- [x] 邀请码后台页能打开或展示使用记录。
- [x] 新增 `app/admin/redemption-codes/page.tsx`。
- [x] 兑换码后台页展示创建表单。
- [x] 兑换码后台页展示兑换码列表。
- [x] 兑换码后台页支持启停。
- [x] 兑换码后台页支持编辑基础配置。
- [x] 兑换码后台页展示 rewardType。
- [x] 兑换码后台页展示 rewardCredits。
- [x] 兑换码后台页展示 rewardVipDays。
- [x] 兑换码后台页展示 usedCount/maxUses。
- [x] 兑换码后台页展示 perUserLimit。
- [x] 兑换码后台页展示有效期。
- [x] 兑换码后台页能打开或展示兑换记录。
- [x] 修改 `components/admin/admin-nav.tsx` 增加“邀请码”入口。
- [x] 修改 `components/admin/admin-nav.tsx` 增加“兑换码”入口。
- [x] 后台页面复用现有 UI 组件。
- [x] 后台页面不引入新依赖。

### 1.18 文案和错误处理

- [x] 无效邀请码错误文案清晰。
- [x] 过期邀请码错误文案清晰。
- [x] 停用邀请码错误文案清晰。
- [x] 邀请码次数用完错误文案清晰。
- [x] 自己邀请自己错误文案清晰。
- [x] 无效兑换码错误文案清晰。
- [x] 过期兑换码错误文案清晰。
- [x] 停用兑换码错误文案清晰。
- [x] 兑换码次数用完错误文案清晰。
- [x] 用户重复兑换错误文案清晰。
- [x] 权益到账成功文案包含到账 credits 或 VIP 天数。
- [x] 文案中 `credits` 与项目现有写法保持一致。
- [x] 不把“邀请码”和“短信验证码”混用。
- [x] 不把“兑换码”和“订单号”混用。

### 1.19 权限和安全

- [x] 用户邀请摘要 API 必须登录。
- [x] 用户兑换 API 必须登录。
- [x] 用户兑换记录 API 只能看自己的记录。
- [x] 后台邀请码 API 必须管理员权限。
- [x] 后台兑换码 API 必须管理员权限。
- [x] 后台记录 API 必须管理员权限。
- [x] 后台创建和更新写 `admin_action_logs`。
- [x] 用户不能通过 API 指定邀请人奖励金额。
- [x] 用户不能通过 API 指定兑换奖励金额。
- [x] 用户不能修改自己的邀请来源。
- [x] 用户不能直接修改 `usedCount`。
- [x] 兑换码发放权益必须以后端配置为准。

## 2. 功能验收 Checklist

### 2.1 注册页邀请码体验

- [x] 打开 `/login` 时默认行为和当前登录页一致。
- [x] 切换到注册 Tab 后能看到“邀请码（选填）”输入框。
- [x] 不填写邀请码可以正常提交注册。
- [x] 手动填写邀请码可以提交注册。
- [x] 打开 `/login?mode=register` 自动进入注册 Tab。
- [x] 打开 `/login?mode=register&invite=ABCD1234` 自动进入注册 Tab。
- [x] 打开 `/login?mode=register&invite=ABCD1234` 自动填入 `ABCD1234`。
- [x] 打开 `/login?invite=ABCD1234` 自动进入注册 Tab。
- [x] 用户修改自动填入的邀请码后，输入不会被页面重新覆盖。
- [x] 邀请码为空时，注册体验没有额外错误提示。
- [x] 邀请码输入框不会出现在登录模式。
- [x] 邀请码错误时，页面显示明确错误。

### 2.2 邀请码注册业务

- [x] 使用有效用户邀请码注册时，被邀请用户注册成功。
- [x] 使用有效用户邀请码注册时，被邀请用户获得注册赠送 credits。
- [x] 使用有效用户邀请码注册时，被邀请用户获得邀请码奖励 credits。
- [x] 使用有效用户邀请码注册时，邀请人获得邀请奖励 credits。
- [x] 使用渠道邀请码注册时，被邀请用户获得配置的奖励 credits。
- [x] 使用渠道邀请码注册时，不要求存在邀请人。
- [x] 使用不存在的邀请码注册失败。
- [x] 使用停用的邀请码注册失败。
- [x] 使用未到生效时间的邀请码注册失败。
- [x] 使用已过期的邀请码注册失败。
- [x] 使用达到 maxUses 的邀请码注册失败。
- [x] 用户不能使用自己的邀请码注册奖励自己。
- [x] 一个新用户注册成功后只能有一个邀请来源。
- [x] 邀请码注册成功后 `usedCount` 增加。
- [x] 邀请码注册失败后 `usedCount` 不增加。
- [x] 邀请码注册失败后用户不会被半创建。
- [x] 邀请码注册失败后不产生奖励流水。

### 2.3 邀请账本和记录

- [x] 邀请成功后写入 `invitation_records`。
- [x] `invitation_records.inviteCode` 保存使用时的邀请码快照。
- [x] `invitation_records.inviterUserId` 对用户邀请码有值。
- [x] `invitation_records.inviterUserId` 对渠道邀请码可为空。
- [x] `invitation_records.inviteeUserId` 是新用户。
- [x] `invitation_records.inviteeRewardCredits` 与配置一致。
- [x] `invitation_records.inviterRewardCredits` 与配置一致。
- [x] 被邀请用户账本有 `invitee_reward`。
- [x] 邀请人账本有 `inviter_reward`。
- [x] `invitation_records.invitee_ledger_id` 关联被邀请用户奖励账本。
- [x] `invitation_records.inviter_ledger_id` 关联邀请人奖励账本。
- [x] 账本余额前后连续。
- [x] 邀请奖励不修改充值累计字段，除非产品明确要求。
- [x] 邀请奖励不修改生成消耗累计字段。

### 2.4 用户邀请页

- [x] 老用户首次进入邀请页能看到自己的邀请码。
- [x] 新用户注册后进入邀请页能看到自己的邀请码。
- [x] 邀请页展示完整邀请链接。
- [x] 邀请链接包含 `/login?mode=register&invite=`。
- [x] 点击复制按钮后链接可复制。
- [x] 复制后的链接打开能自动填入邀请码。
- [x] 邀请页展示已邀请人数。
- [x] 邀请页展示已获得奖励 credits。
- [x] 邀请页展示最近邀请记录。
- [x] 没有邀请记录时展示空状态。
- [x] 邀请页在未登录状态下会被登录保护拦截。
- [x] 邀请页移动端布局不溢出。

### 2.5 credits 兑换码业务

- [x] 管理员创建 credits 兑换码后，用户可兑换。
- [x] 用户输入小写兑换码也能兑换。
- [x] 用户输入带首尾空格的兑换码也能兑换。
- [x] 兑换成功后用户余额增加配置的 credits。
- [x] 兑换成功后写入 `redemption_records`。
- [x] 兑换成功后写入 `credit_ledger`。
- [x] 兑换账本 `changeType` 为 `redemption_code`。
- [x] 兑换成功后 `redemption_codes.usedCount` 增加。
- [x] 兑换成功后用户兑换记录列表出现该记录。
- [x] 用户重复兑换超过 `perUserLimit` 时失败。
- [x] 兑换码总次数达到 `maxUses` 后其他用户不能继续兑换。
- [x] 停用兑换码不能兑换。
- [x] 未到生效时间的兑换码不能兑换。
- [x] 已过期兑换码不能兑换。
- [x] 不存在的兑换码不能兑换。
- [x] 连续点击兑换按钮不会重复到账。
- [x] 同一个 `requestId` 重复提交不会重复到账。

### 2.6 VIP/mixed 兑换码业务

- [x] 不走只做 credits 的 MVP 路径，后台允许创建并校验 VIP/mixed 兑换码。
- [x] VIP 天数兑换成功后，免费用户变为 VIP。
- [x] VIP 天数兑换成功后，免费用户到期时间从当前时间开始增加。
- [x] VIP 天数兑换成功后，未过期 VIP 从原到期时间顺延。
- [x] VIP 天数兑换成功后，已过期 VIP 从当前时间开始增加。
- [x] 已有 super 用户兑换 VIP 天数不会降级为 VIP。
- [x] mixed 兑换成功后同时增加 credits 和 VIP 天数。
- [x] mixed 兑换任一权益失败时整次兑换回滚。
- [x] VIP/mixed 兑换成功后写入兑换记录。
- [x] VIP/mixed 兑换成功后写入会员发放记录。
- [x] VIP/mixed 兑换成功后用户中心会员状态刷新。

### 2.7 用户兑换页

- [x] 用户中心导航能进入兑换码页面。
- [x] 兑换码页面未登录时会被登录保护拦截。
- [x] 页面展示兑换码输入框。
- [x] 页面展示兑换按钮。
- [x] 输入为空时不能提交或显示明确提示。
- [x] 提交中按钮不可重复点击。
- [x] 兑换成功后显示成功提示。
- [x] 兑换失败后显示失败原因。
- [x] 兑换成功后余额刷新。
- [x] 兑换成功后会员状态刷新。
- [x] 兑换成功后兑换记录刷新。
- [x] 兑换成功后输入框清空。
- [x] 兑换记录列表展示兑换码、权益、时间。
- [x] 无兑换记录时展示空状态。
- [x] 页面移动端不横向溢出。

### 2.8 后台邀请码管理

- [x] 管理员导航能进入邀请码页面。
- [x] 非管理员不能进入邀请码页面。
- [x] 管理员可以创建渠道邀请码。
- [x] 创建渠道邀请码时 code 可手动填写。
- [x] 创建渠道邀请码时 code 可留空自动生成。
- [x] 创建渠道邀请码时可设置新用户奖励。
- [x] 创建渠道邀请码时可设置邀请人奖励。
- [x] 创建渠道邀请码时可设置 maxUses。
- [x] 创建渠道邀请码时可设置有效期。
- [x] 创建后列表能看到新邀请码。
- [x] 列表能看到邀请码状态。
- [x] 列表能看到 usedCount/maxUses。
- [x] 列表能看到奖励配置。
- [x] 管理员可以停用邀请码。
- [x] 停用后该邀请码注册不可用。
- [x] 管理员可以重新启用邀请码。
- [x] 重新启用后该邀请码注册可用。
- [x] 管理员可以查看邀请码使用记录。
- [x] 创建和更新操作写入后台操作日志。

### 2.9 后台兑换码管理

- [x] 管理员导航能进入兑换码页面。
- [x] 非管理员不能进入兑换码页面。
- [x] 管理员可以创建 credits 兑换码。
- [x] 创建兑换码时 code 可手动填写。
- [x] 创建兑换码时 code 可留空自动生成。
- [x] 创建兑换码时可设置 rewardCredits。
- [x] 创建兑换码时可设置 maxUses。
- [x] 创建兑换码时可设置 perUserLimit。
- [x] 创建兑换码时可设置有效期。
- [x] 创建后列表能看到新兑换码。
- [x] 列表能看到兑换码状态。
- [x] 列表能看到 rewardType。
- [x] 列表能看到 usedCount/maxUses。
- [x] 列表能看到 perUserLimit。
- [x] 管理员可以停用兑换码。
- [x] 停用后用户不可兑换。
- [x] 管理员可以重新启用兑换码。
- [x] 重新启用后用户可兑换。
- [x] 管理员可以查看兑换记录。
- [x] 创建和更新操作写入后台操作日志。

### 2.10 权限验收

- [x] 未登录用户不能访问 `/api/me/invitation`。
- [x] 未登录用户不能访问兑换码兑换 API。
- [x] 未登录用户不能访问兑换记录 API。
- [x] 普通用户不能访问后台邀请码 API。
- [x] 普通用户不能访问后台兑换码 API。
- [x] 普通用户不能访问后台邀请记录 API。
- [x] 普通用户不能访问后台兑换记录 API。
- [x] 用户 A 不能看到用户 B 的兑换记录。
- [x] 用户 A 不能修改自己的邀请来源。
- [x] 用户不能通过前端请求覆盖奖励金额。

### 2.11 兼容性验收

- [x] 原登录流程不受影响。
- [x] 原无邀请码注册流程不受影响。
- [x] 原短信验证码发送不受影响。
- [x] 原短信验证码校验不受影响。
- [x] 原注册赠送 credits 不受影响。
- [x] 原充值流程不受影响。
- [x] 原微信支付流程不受影响。
- [x] 原会员购买流程不受影响。
- [x] 原管理员调账流程不受影响。
- [x] 原生成图片扣费流程不受影响。
- [x] 原生成失败退款流程不受影响。

## 3. 代码审查 Checklist

### 3.1 事务边界

- [x] 注册用户、建钱包、注册赠送、邀请记录、邀请奖励在同一个事务里。
- [x] 兑换码校验、权益发放、兑换记录、usedCount 更新在同一个事务里。
- [x] 任何一步失败时，不留下部分奖励。
- [x] 服务方法接收事务 executor 时，不偷偷使用全局 `db` 写相关数据。
- [x] 加锁查询只用于需要控制并发的码记录。

### 3.2 幂等和并发

- [x] 邀请注册通过 `inviteeUserId` 唯一约束防重复邀请。
- [x] 兑换通过 `requestId` 或用户兑换次数防重复到账。
- [x] `usedCount` 更新在锁定兑换码/邀请码后执行。
- [x] 超过 `maxUses` 的判断和 `usedCount` 更新之间没有并发窗口。
- [x] 前端 loading 只是体验，不作为唯一防重手段。

### 3.3 数据口径

- [x] 邀请奖励和注册赠送使用不同 `changeType`。
- [x] 邀请奖励和兑换码奖励不计入 `totalRechargedCredits`，除非产品明确要求。
- [x] 邀请奖励和兑换码奖励不计入 `totalConsumedCredits`。
- [x] 后台统计使用 `invitation_records` 和 `redemption_records`，不靠 remark 字符串解析。
- [x] 兑换码记录保存权益快照，避免后续编辑兑换码影响历史记录。
- [x] 邀请记录保存邀请码快照，避免后续编辑邀请码影响历史记录。
- [x] 邀请记录保存奖励账本 ID，避免只能靠 remark 追账。
- [x] 兑换记录保存账本和会员发放 ID，避免只能靠 remark 追账。

### 3.4 UI 质量

- [x] 注册表单新增邀请码后整体高度在常见屏幕下仍可用。
- [x] 邀请链接长文本不会撑破卡片。
- [x] 后台表格长 code 使用等宽字体或截断。
- [x] 移动端导航横向滚动仍可用。
- [x] 按钮 loading 文案不导致按钮宽度剧烈跳动。
- [x] 错误文案显示位置和现有页面风格一致。

### 3.5 维护性

- [x] 邀请逻辑集中在 `invitation-service.ts`。
- [x] 兑换逻辑集中在 `redemption-code-service.ts`。
- [x] 页面不直接拼接复杂业务规则。
- [x] API route 只做鉴权、参数校验和调用 service。
- [x] 常量放在 `src/server/config/business.ts` 或服务文件顶部，不散落多处。
- [x] 没有新增无用抽象。
- [x] 没有引入新依赖。
- [x] 没有修改无关功能。

## 4. 上线前人工确认项

新增邀请注册 24 credits 与充值 20% 返点的专项检查，见 `docs/invitation-recharge-rebate-checklist.md`。

- [ ] 运营确认邀请码默认奖励 credits。
- [ ] 运营确认邀请人奖励 credits。
- [ ] 运营确认兑换码第一版是否只支持 credits。
- [ ] 运营确认是否允许渠道邀请码。
- [ ] 运营确认兑换码默认 `perUserLimit`。
- [ ] 运营确认兑换码是否允许永久有效。
- [ ] 运营确认邀请码是否允许永久有效。
- [ ] 管理员确认后台入口名称。
- [ ] 产品确认邀请码错误时是否阻止注册。
- [ ] 产品确认 URL 参数统一使用 `invite`。
