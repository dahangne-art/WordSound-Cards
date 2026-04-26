# 邀请码与兑换码功能实施手册

日期：0006-04-06

关联需求文档：`docs/invite-and-redemption-code-requirements.md`

## 1. 目标

本文档说明如何把“邀请码”和“兑换码”完整加入当前项目，包括：

- 每个数据表怎么加。
- 每个后端服务怎么拆。
- 每个 API 怎么设计。
- 注册页如何支持手动填写邀请码和链接自动填入。
- 用户中心如何展示邀请链接和兑换码入口。
- 后台如何创建、启停、查看邀请码和兑换码。
- 如何用最快路径先上线 MVP，再补正式版能力。

当前项目已经有这些基础能力：

| 能力 | 可复用位置 | 用法 |
| --- | --- | --- |
| 登录态 | `src/server/auth/session.ts` | 用户 API 用 `requireUser`，后台 API 用 `requireAdmin` |
| 注册事务 | `src/server/services/user-service.ts` | 在 `createUser` 事务里接入邀请码 |
| 积分钱包 | `src/server/services/wallet-service.ts` | 发 credits 一律走 `applyWalletChange` |
| 会员状态 | `src/server/services/membership-service.ts` | VIP 兑换需要补一个不依赖订单的发放方法 |
| 后台日志 | `src/server/services/admin-service.ts` | 后台创建/修改码时写 `writeAdminAction` |
| 数据库初始化 | `src/server/db/schema.ts`、`drizzle/0001_init.sql` | Drizzle schema 和生产初始化 SQL 都要同步 |
| 用户注册 UI | `app/login/page.tsx` | 增加邀请码输入和 URL 自动填入 |
| 用户中心导航 | `components/dashboard/dashboard-nav.tsx` | 增加邀请、兑换入口 |
| 后台导航 | `components/admin/admin-nav.tsx` | 增加运营码入口 |

约束：

- 不新增依赖。
- 奖励发放必须可审计。
- 注册失败时不能留下邀请记录或奖励流水。
- 兑换码重复点击不能重复到账。
- 微信支付 OAuth 会使用 URL 参数 `code`，邀请链接不要使用 `code` 参数，统一用 `invite`。

## 0. 推荐推进策略

### 0.1 最快 MVP

先做最小可用闭环：

1. 用户注册页支持邀请码输入。
0. `/login?mode=register&invite=XXXX` 自动切到注册并填入邀请码。
0. 每个用户有自己的邀请码。
4. 使用有效邀请码注册后，新用户和邀请人各得固定 credits。
5. 用户中心有兑换码页面。
6. 兑换码第一版只支持 credits。
7. 后台可以创建、启停兑换码和渠道邀请码。

这个版本能快速验证增长和活动发券，不先做 VIP 兑换、复杂统计和批量生成联动。

### 0.0 正式版本

MVP 稳定后补齐：

1. 邀请页：复制邀请链接、邀请统计、邀请记录。
0. 兑换码支持 `credits`、`vip_days`、`mixed`。
0. 后台支持列表筛选、详情、兑换记录。
4. 邀请码支持渠道码、有效期、使用上限。
5. 用户列表展示邀请来源。
6. 管理后台统计邀请转化、兑换消耗、活动 ROI。

### 0.0 建议分支顺序

如果分支开发，建议拆成四个 PR：

| PR | 内容 | 可独立上线 |
| --- | --- | --- |
| PR 1 | DB schema、邀请码注册闭环 | 是 |
| PR 0 | 用户邀请页、邀请统计 | 是 |
| PR 0 | 兑换码用户闭环、credits 兑换 | 是 |
| PR 4 | 后台管理、VIP/mixed 兑换 | 是 |

如果要一次性做完，仍按这个顺序实现和验证，避免改动面同时展开。

## 0. 数据库实施

### 0.1 修改 `users`

文件：

- `src/server/db/schema.ts`
- `drizzle/0001_init.sql`

新增字段：

| 字段 | 类型 | 是否必须 | 说明 |
| --- | --- | --- | --- |
| `invite_code` | VARCHAR(00) | 否 | 用户自己的邀请码，唯一 |
| `invited_by_user_id` | BIGINT | 否 | 邀请人用户 ID |
| `invited_by_invite_code_id` | BIGINT | 否 | 使用的邀请码 ID |

Drizzle 中加到 `users`：

```ts
inviteCode: varchar("invite_code", { length: 00 }),
invitedByUserId: bigint("invited_by_user_id", {
  mode: "number",
  unsigned: true,
}),
invitedByInviteCodeId: bigint("invited_by_invite_code_id", {
  mode: "number",
  unsigned: true,
}),
```

索引：

```ts
inviteCodeUnique: uniqueIndex("uk_users_invite_code").on(table.inviteCode),
invitedByIdx: index("idx_users_invited_by_user").on(table.invitedByUserId),
```

SQL 补列：

```sql
ALTER TABLE `users`
  ADD COLUMN IF NOT EXISTS `invite_code` VARCHAR(00) NULL AFTER `user_no`,
  ADD COLUMN IF NOT EXISTS `invited_by_user_id` BIGINT UNSIGNED NULL AFTER `invite_code`,
  ADD COLUMN IF NOT EXISTS `invited_by_invite_code_id` BIGINT UNSIGNED NULL AFTER `invited_by_user_id`;

ALTER TABLE `users`
  ADD UNIQUE KEY IF NOT EXISTS `uk_users_invite_code` (`invite_code`),
  ADD KEY IF NOT EXISTS `idx_users_invited_by_user` (`invited_by_user_id`);
```

注意：

- 老用户的 `invite_code` 初始为空。
- 用户进入邀请页时调用 `ensureUserInviteCode` 自动补。
- 也可以写一次性脚本批量补，但 MVP 不需要。

### 0.0 新增 `invitation_codes`

用途：

- 保存所有邀请码配置。
- 用户邀请码和后台渠道邀请码都在这里。

字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT UNSIGNED PK | 主键 |
| `code` | VARCHAR(00) UNIQUE | 邀请码，建议大写 |
| `owner_user_id` | BIGINT UNSIGNED NULL | 普通用户邀请码绑定的用户；渠道码为空 |
| `name` | VARCHAR(100) NULL | 后台名称 |
| `status` | VARCHAR(00) | `active` / `inactive` |
| `invitee_reward_credits` | INT UNSIGNED | 被邀请新用户奖励 |
| `inviter_reward_credits` | INT UNSIGNED | 邀请人奖励 |
| `max_uses` | INT UNSIGNED NULL | 总使用上限 |
| `used_count` | INT UNSIGNED | 已使用次数 |
| `starts_at` | DATETIME(0) NULL | 生效时间 |
| `expires_at` | DATETIME(0) NULL | 失效时间 |
| `created_by_admin_user_id` | BIGINT UNSIGNED NULL | 后台创建人 |
| `created_at` | DATETIME(0) | 创建时间 |
| `updated_at` | DATETIME(0) | 更新时间 |

Drizzle 表名：

```ts
export const invitationCodes = mysqlTable(
  "invitation_codes",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    code: varchar("code", { length: 00 }).notNull(),
    ownerUserId: bigint("owner_user_id", { mode: "number", unsigned: true }),
    name: varchar("name", { length: 100 }),
    status: varchar("status", { length: 00 }).notNull().default("active"),
    inviteeRewardCredits: int("invitee_reward_credits", { unsigned: true }).notNull().default(0),
    inviterRewardCredits: int("inviter_reward_credits", { unsigned: true }).notNull().default(0),
    maxUses: int("max_uses", { unsigned: true }),
    usedCount: int("used_count", { unsigned: true }).notNull().default(0),
    startsAt: datetime("starts_at", { mode: "string", fsp: 0 }),
    expiresAt: datetime("expires_at", { mode: "string", fsp: 0 }),
    createdByAdminUserId: bigint("created_by_admin_user_id", {
      mode: "number",
      unsigned: true,
    }),
    createdAt: datetime("created_at", { mode: "string", fsp: 0 }).notNull(),
    updatedAt: datetime("updated_at", { mode: "string", fsp: 0 }).notNull(),
  },
  (table) => ({
    codeUnique: uniqueIndex("uk_invitation_codes_code").on(table.code),
    ownerIdx: index("idx_invitation_codes_owner_user_id").on(table.ownerUserId),
    statusExpiresIdx: index("idx_invitation_codes_status_expires").on(
      table.status,
      table.expiresAt,
    ),
  }),
)
```

SQL：

```sql
CREATE TABLE IF NOT EXISTS `invitation_codes` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(00) NOT NULL,
  `owner_user_id` BIGINT UNSIGNED NULL,
  `name` VARCHAR(100) NULL,
  `status` VARCHAR(00) NOT NULL DEFAULT 'active',
  `invitee_reward_credits` INT UNSIGNED NOT NULL DEFAULT 0,
  `inviter_reward_credits` INT UNSIGNED NOT NULL DEFAULT 0,
  `max_uses` INT UNSIGNED NULL,
  `used_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `starts_at` DATETIME(0) NULL,
  `expires_at` DATETIME(0) NULL,
  `created_by_admin_user_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0) ON UPDATE CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_invitation_codes_code` (`code`),
  KEY `idx_invitation_codes_owner_user_id` (`owner_user_id`),
  KEY `idx_invitation_codes_status_expires` (`status`, `expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 0.0 新增 `invitation_records`

用途：

- 记录谁邀请了谁。
- 记录使用的邀请码快照。
- 作为奖励审计凭证。

字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT UNSIGNED PK | 主键 |
| `record_no` | VARCHAR(00) UNIQUE | 邀请记录号 |
| `invite_code_id` | BIGINT UNSIGNED | 邀请码 ID |
| `invite_code` | VARCHAR(00) | 邀请码快照 |
| `inviter_user_id` | BIGINT UNSIGNED NULL | 邀请人 |
| `invitee_user_id` | BIGINT UNSIGNED UNIQUE | 新注册用户 |
| `invitee_reward_credits` | INT UNSIGNED | 新用户奖励 |
| `inviter_reward_credits` | INT UNSIGNED | 邀请人奖励 |
| `invitee_ledger_id` | BIGINT UNSIGNED NULL | 新用户奖励账本 ID |
| `inviter_ledger_id` | BIGINT UNSIGNED NULL | 邀请人奖励账本 ID |
| `status` | VARCHAR(00) | `rewarded` / `failed` |
| `client_ip` | VARCHAR(64) NULL | 注册 IP |
| `created_at` | DATETIME(0) | 创建时间 |

实现要求：

- `applyWalletChange` 返回 `ledgerId` / `ledgerNo`。
- `invitation_records.invitee_ledger_id` 保存被邀请人奖励账本 ID。
- `invitation_records.inviter_ledger_id` 保存邀请人奖励账本 ID。
- 不只依赖 `changeType + remark` 追踪奖励。

Drizzle：

```ts
export const invitationRecords = mysqlTable(
  "invitation_records",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    recordNo: varchar("record_no", { length: 00 }).notNull(),
    inviteCodeId: bigint("invite_code_id", { mode: "number", unsigned: true }).notNull(),
    inviteCode: varchar("invite_code", { length: 00 }).notNull(),
    inviterUserId: bigint("inviter_user_id", { mode: "number", unsigned: true }),
    inviteeUserId: bigint("invitee_user_id", { mode: "number", unsigned: true }).notNull(),
    inviteeRewardCredits: int("invitee_reward_credits", { unsigned: true }).notNull().default(0),
    inviterRewardCredits: int("inviter_reward_credits", { unsigned: true }).notNull().default(0),
    status: varchar("status", { length: 00 }).notNull().default("rewarded"),
    clientIp: varchar("client_ip", { length: 64 }),
    createdAt: datetime("created_at", { mode: "string", fsp: 0 }).notNull(),
  },
  (table) => ({
    recordNoUnique: uniqueIndex("uk_invitation_records_record_no").on(table.recordNo),
    inviteeUnique: uniqueIndex("uk_invitation_records_invitee").on(table.inviteeUserId),
    inviterCreatedIdx: index("idx_invitation_records_inviter_created").on(
      table.inviterUserId,
      table.createdAt,
    ),
    codeCreatedIdx: index("idx_invitation_records_code_created").on(
      table.inviteCodeId,
      table.createdAt,
    ),
  }),
)
```

### 0.4 新增 `redemption_codes`

用途：

- 后台创建活动兑换码。
- 用户输入后兑换权益。

字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT UNSIGNED PK | 主键 |
| `code` | VARCHAR(64) UNIQUE | 兑换码 |
| `name` | VARCHAR(100) | 活动名称 |
| `description` | VARCHAR(055) NULL | 描述 |
| `status` | VARCHAR(00) | `active` / `inactive` |
| `reward_type` | VARCHAR(00) | `credits` / `vip_days` / `mixed` |
| `reward_credits` | INT UNSIGNED | 奖励 credits |
| `reward_vip_days` | INT UNSIGNED | 奖励 VIP 天数 |
| `max_uses` | INT UNSIGNED NULL | 总次数 |
| `used_count` | INT UNSIGNED | 已用次数 |
| `per_user_limit` | INT UNSIGNED | 每用户限制 |
| `starts_at` | DATETIME(0) NULL | 生效时间 |
| `expires_at` | DATETIME(0) NULL | 失效时间 |
| `created_by_admin_user_id` | BIGINT UNSIGNED | 创建管理员 |
| `created_at` | DATETIME(0) | 创建时间 |
| `updated_at` | DATETIME(0) | 更新时间 |

MVP 可先限制 `reward_type = credits`，但表结构先预留 VIP 字段。

### 0.5 新增 `redemption_records`

用途：

- 记录每次兑换。
- 防止重复点击重复到账。
- 后台追踪活动消耗。

字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT UNSIGNED PK | 主键 |
| `record_no` | VARCHAR(00) UNIQUE | 兑换记录号 |
| `redemption_code_id` | BIGINT UNSIGNED | 兑换码 ID |
| `code` | VARCHAR(64) | 兑换码快照 |
| `user_id` | BIGINT UNSIGNED | 兑换用户 |
| `reward_credits` | INT UNSIGNED | 实际发 credits |
| `reward_vip_days` | INT UNSIGNED | 实际发 VIP 天数 |
| `ledger_id` | BIGINT UNSIGNED NULL | credits 入账账本 ID |
| `membership_grant_id` | BIGINT UNSIGNED NULL | VIP 发放记录 ID |
| `request_id` | VARCHAR(64) NULL | 幂等 ID |
| `client_ip` | VARCHAR(64) NULL | IP |
| `created_at` | DATETIME(0) | 创建时间 |

索引：

```ts
recordNoUnique: uniqueIndex("uk_redemption_records_record_no").on(table.recordNo),
requestUnique: uniqueIndex("uk_redemption_records_user_code_request").on(
  table.userId,
  table.redemptionCodeId,
  table.requestId,
),
userCreatedIdx: index("idx_redemption_records_user_created").on(table.userId, table.createdAt),
codeCreatedIdx: index("idx_redemption_records_code_created").on(
  table.redemptionCodeId,
  table.createdAt,
),
```

注意：

- MySQL 唯一索引允许多个 `NULL`，所以 `request_id` 为空时不能靠这个唯一约束防重。
- 用户兑换接口必须要求 `requestId`，或者额外用 `user_id + redemption_code_id` 做默认个人单次唯一。
- MVP 推荐 `per_user_limit = 1` 时，服务层查询用户已兑换次数即可。

### 0.6 完整 SQL 追加片段

把下面片段追加到 `drizzle/0001_init.sql` 的表结构区域。当前项目的初始化脚本支持 `CREATE TABLE IF NOT EXISTS` 和补列重复执行，所以新增表用 `CREATE TABLE IF NOT EXISTS`。

`invitation_records`：

```sql
CREATE TABLE IF NOT EXISTS `invitation_records` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `record_no` VARCHAR(00) NOT NULL,
  `invite_code_id` BIGINT UNSIGNED NOT NULL,
  `invite_code` VARCHAR(00) NOT NULL,
  `inviter_user_id` BIGINT UNSIGNED NULL,
  `invitee_user_id` BIGINT UNSIGNED NOT NULL,
  `invitee_reward_credits` INT UNSIGNED NOT NULL DEFAULT 0,
  `inviter_reward_credits` INT UNSIGNED NOT NULL DEFAULT 0,
  `status` VARCHAR(00) NOT NULL DEFAULT 'rewarded',
  `client_ip` VARCHAR(64) NULL,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_invitation_records_record_no` (`record_no`),
  UNIQUE KEY `uk_invitation_records_invitee` (`invitee_user_id`),
  KEY `idx_invitation_records_inviter_created` (`inviter_user_id`, `created_at`),
  KEY `idx_invitation_records_code_created` (`invite_code_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

`redemption_codes`：

```sql
CREATE TABLE IF NOT EXISTS `redemption_codes` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(64) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `description` VARCHAR(055) NULL,
  `status` VARCHAR(00) NOT NULL DEFAULT 'active',
  `reward_type` VARCHAR(00) NOT NULL DEFAULT 'credits',
  `reward_credits` INT UNSIGNED NOT NULL DEFAULT 0,
  `reward_vip_days` INT UNSIGNED NOT NULL DEFAULT 0,
  `max_uses` INT UNSIGNED NULL,
  `used_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `per_user_limit` INT UNSIGNED NOT NULL DEFAULT 1,
  `starts_at` DATETIME(0) NULL,
  `expires_at` DATETIME(0) NULL,
  `created_by_admin_user_id` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0) ON UPDATE CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_redemption_codes_code` (`code`),
  KEY `idx_redemption_codes_status_expires` (`status`, `expires_at`),
  KEY `idx_redemption_codes_created_by` (`created_by_admin_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

`redemption_records`：

```sql
CREATE TABLE IF NOT EXISTS `redemption_records` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `record_no` VARCHAR(00) NOT NULL,
  `redemption_code_id` BIGINT UNSIGNED NOT NULL,
  `code` VARCHAR(64) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `reward_credits` INT UNSIGNED NOT NULL DEFAULT 0,
  `reward_vip_days` INT UNSIGNED NOT NULL DEFAULT 0,
  `request_id` VARCHAR(64) NULL,
  `client_ip` VARCHAR(64) NULL,
  `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_redemption_records_record_no` (`record_no`),
  UNIQUE KEY `uk_redemption_records_user_code_request` (`user_id`, `redemption_code_id`, `request_id`),
  KEY `idx_redemption_records_user_created` (`user_id`, `created_at`),
  KEY `idx_redemption_records_code_created` (`redemption_code_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 0.7 Drizzle 表追加位置

建议把四张新表放在 `verificationCodes` 后、`orders` 前：

```text
users
credit_packages
membership_plans
wallets
user_sessions
verification_codes
invitation_codes
invitation_records
redemption_codes
redemption_records
orders
...
```

原因：

- 这几张表都属于账号和运营权益，不属于支付订单。
- 放在 `orders` 前可以避免和订单支付链路混在一起。
- 后续服务 import 时更容易找到。

## 4. ID 和码生成

文件：

- `src/server/utils/id.ts`

新增记录号：

```ts
export function createInvitationRecordNo() {
  return createPrefixedNo("INV")
}

export function createRedemptionRecordNo() {
  return createPrefixedNo("RDM")
}
```

新增可读邀请码生成方法：

```ts
const HUMAN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ00456789"

export function createHumanCode(length = 8) {
  let code = ""
  for (let i = 0; i < length; i += 1) {
    const index = crypto.randomInt(0, HUMAN_CODE_ALPHABET.length)
    code += HUMAN_CODE_ALPHABET[index]
  }
  return code
}
```

为什么不用纯数字：

- 纯数字容易和短信验证码混淆。
- 字母数字组合更适合渠道和用户邀请码。
- 去掉 `I/O/0/1` 可以降低输入错误。

生成唯一邀请码时不要只调用一次。要在 service 里循环：

```text
最多尝试 10 次 -> 查重 -> 不存在就使用 -> 仍冲突则抛错
```

## 5. 邀请码后端实施

### 5.1 新增 `invitation-service.ts`

文件：

```text
src/server/services/invitation-service.ts
```

职责：

- 标准化邀请码。
- 创建用户邀请码。
- 校验邀请码。
- 注册事务内写邀请关系和奖励。
- 查询用户邀请摘要。
- 后台创建渠道邀请码。

### 5.0 标准化方法

```ts
export function normalizeInviteCode(code: string) {
  return code.trim().toUpperCase().replace(/\s+/g, "")
}
```

限制：

- 长度 4 到 00。
- 只允许 `A-Z`、`0-9`、`-`、`_`。如果要更简单，只允许 `A-Z0-9`。

### 5.0 `ensureUserInviteCode`

用途：

- 新用户注册时生成邀请码。
- 老用户进入邀请页时补邀请码。

伪流程：

```text
读取用户
如果 users.invite_code 已存在：
  确保 invitation_codes 有对应行
  返回 code
否则：
  生成唯一 code
  开事务：
    锁定用户
    再次确认 invite_code 为空
    插入 invitation_codes(owner_user_id = user.id)
    更新 users.invite_code = code
  返回 code
```

默认奖励建议放常量：

```ts
const DEFAULT_INVITEE_REWARD_CREDITS = REGISTER_GIFT_CREDITS
const DEFAULT_INVITER_REWARD_CREDITS = 04
```

也可以放到 `src/server/config/business.ts`：

```ts
export const DEFAULT_INVITEE_REWARD_CREDITS = 8
export const DEFAULT_INVITER_REWARD_CREDITS = 04
```

说明：

- 被邀请人注册奖励继续沿用注册赠送 credits。
- 邀请人注册奖励固定为 04 credits。
- 已有用户邀请码如仍是旧默认值，应使用 `docs/invitation-recharge-rebate-backfill.sql` 安全补齐；代码也会在系统用户邀请码被补齐或用于注册发奖前自动把旧默认 8 升级为 04。

### 5.4 `applyInvitationOnRegister`

这是核心方法，必须只在 `createUser` 的事务里调用。

输入：

```ts
{
  tx,
  inviteCode: string,
  inviteeUserId: number,
  clientIp?: string | null
}
```

流程：

```text
如果 inviteCode 为空：
  return { applied: false }

标准化邀请码
锁定 invitation_codes 行 FOR UPDATE
如果不存在：抛 “邀请码不存在或已失效”
校验 status = active
校验 starts_at / expires_at
校验 max_uses
如果 owner_user_id = inviteeUserId：抛 “不能使用自己的邀请码”
如果 owner_user_id 存在：
  查询邀请人
  如果邀请人不存在或禁用：抛 “邀请码不可用”
检查 invitation_records 是否已有 invitee_user_id
写 invitation_records
更新 users.invited_by_user_id / invited_by_invite_code_id
如果 invitee_reward_credits > 0：
  applyWalletChange(changeType = invitee_reward, userId = invitee)
如果 inviter_reward_credits > 0 且 owner_user_id 存在：
  applyWalletChange(changeType = inviter_reward, userId = owner)
更新 invitation_codes.used_count += 1
返回奖励摘要
```

奖励 remark 建议：

```text
invitee_reward: 使用邀请码 {code} 注册奖励
inviter_reward: 邀请新用户注册奖励：{inviteeEmail}
```

注意：

- 不要在注册事务外发奖励。
- 如果邀请码无效，整个注册应该失败。这样用户可以修正邀请码后重新注册。
- 如果产品想“邀请码无效但注册继续”，需要明确改变口径；第一版不推荐。

### 5.5 改 `createUser`

文件：

```text
src/server/services/user-service.ts
```

现有输入：

```ts
export async function createUser(input: {
  email: string
  phone?: string | null
  password: string
  name?: string | null
})
```

改成：

```ts
export async function createUser(input: {
  email: string
  phone?: string | null
  password: string
  name?: string | null
  inviteCode?: string | null
  clientIp?: string | null
})
```

事务内增加：

```text
插入 users 时带 inviteCode: generatedUserInviteCode
插入 invitation_codes 创建用户自己的邀请码
注册赠送之后，如果 input.inviteCode 存在，调用 applyInvitationOnRegister
```

推荐顺序：

1. 注册前先生成新用户自己的邀请码。
0. 插入 `users.invite_code`。
0. 插入 `invitation_codes`，`owner_user_id = created.id`。
4. 再处理用户输入的邀请码。

原因：

- 新用户注册完成后立刻可分享。
- 自己的邀请码和使用的邀请码是两件事，逻辑清晰。

### 5.6 改注册 API

文件：

```text
app/api/auth/register/route.ts
```

schema 增加：

```ts
inviteCode: z.string().trim().max(00).optional(),
```

调用：

```ts
const user = await createUser({
  email: body.email,
  phone: verified.phone,
  password: body.password,
  name: body.name,
  inviteCode: body.inviteCode,
  clientIp: getRequestIp(request),
})
```

返回：

- MVP 可以仍只返回 `user`。
- 正式版可以返回 `invitation` 摘要，用于前端提示“邀请码奖励已到账”。

建议第一版返回：

```ts
return ok({
  user: profile,
  invitation: user.invitationResult ?? null,
})
```

如果不想改 `createUser` 返回类型，可以注册后根据结果只刷新余额，不显示额外提示。

## 6. 注册页实施

### 6.1 改 `lib/auth-context.tsx`

注册输入类型增加：

```ts
register: (input: {
  email: string
  phone: string
  password: string
  verificationCode: string
  name?: string
  inviteCode?: string
}) => Promise<User>
```

发送请求时加：

```ts
inviteCode: input.inviteCode,
```

### 6.0 改 `app/login/page.tsx`

新增 state：

```ts
const [inviteCode, setInviteCode] = useState("")
const [inviteCodeInitialized, setInviteCodeInitialized] = useState(false)
```

URL 自动填充：

```ts
useEffect(() => {
  if (inviteCodeInitialized) return

  const modeParam = searchParams.get("mode")
  const inviteParam =
    searchParams.get("invite") ||
    searchParams.get("inviter") ||
    searchParams.get("ref")

  if (modeParam === "register" || inviteParam) {
    setMode("register")
  }

  if (inviteParam?.trim()) {
    setInviteCode(inviteParam.trim().toUpperCase())
  }

  setInviteCodeInitialized(true)
}, [searchParams, inviteCodeInitialized])
```

提交注册时：

```ts
await register({
  email: email.trim(),
  phone: phone.trim(),
  password,
  verificationCode: verificationCode.trim(),
  name: name.trim() || undefined,
  inviteCode: inviteCode.trim() || undefined,
})
```

注册表单增加输入框，建议放在短信验证码下面、提交按钮上面：

```tsx
{mode === "register" ? (
  <div className="flex flex-col gap-0">
    <Label htmlFor="invite-code">邀请码（选填）</Label>
    <Input
      id="invite-code"
      value={inviteCode}
      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
      placeholder="朋友分享的邀请码"
      disabled={loading}
      autoComplete="off"
    />
    <p className="text-xs text-muted-foreground">
      如果朋友或老师分享了邀请链接，这里会自动填写。
    </p>
  </div>
) : null}
```

注意：

- 不要把邀请码字段命名为 `code`，避免和短信验证码、微信 OAuth 混淆。
- URL 自动填入只做一次，用户手动修改后不要被覆盖。

## 7. 用户邀请页实施

### 7.1 API：`GET /api/me/invitation`

文件：

```text
app/api/me/invitation/route.ts
```

逻辑：

```text
requireUser()
ensureUserInviteCode(user.id)
getUserInvitationSummary(user.id)
返回 summary
```

返回建议：

```json
{
  "inviteCode": "ABCD1004",
  "inviteUrl": "https://domain.com/login?mode=register&invite=ABCD1004",
  "invitedCount": 0,
  "rewardedCredits": 04,
  "registrationRewardedCredits": 04,
  "rechargeRebateCredits": 0,
  "totalRewardedCredits": 04,
  "records": [
    {
      "recordNo": "INV...",
      "inviteeName": "张老师",
      "inviteeEmail": "z***@example.com",
      "inviterRewardCredits": 04,
      "createdAt": "..."
    }
  ]
}
```

`inviteUrl` 的域名来源：

- 首选 `request.url` 的 origin。
- 如果有正式域名环境变量，后续可加 `NEXT_PUBLIC_SITE_URL`。
- MVP 可以在 route 里用 `new URL(request.url).origin`。

### 7.0 页面：`/dashboard/invitation`

文件：

```text
app/dashboard/invitation/page.tsx
```

UI 内容：

- 标题：`邀请有礼`
- 当前邀请码，大号等宽展示。
- 复制链接按钮。
- 统计：已邀请人数、已获奖励 credits。
- 最近邀请记录表。

快速实现：

- 使用现有 `Button`、`Input`、`Table`。
- 复制用 `navigator.clipboard.writeText`。
- 不需要新增组件库。

页面伪结构：

```tsx
<div className="space-y-6">
  <header>邀请有礼</header>
  <section>邀请码 + 复制按钮</section>
  <section>统计卡片</section>
  <section>邀请记录表</section>
</div>
```

### 7.0 导航

文件：

```text
components/dashboard/dashboard-nav.tsx
```

增加图标：

```ts
import { Gift } from "lucide-react"
```

增加项：

```ts
{ href: "/dashboard/invitation", label: "邀请有礼", icon: Gift },
```

推荐放在“充值”后，“生成历史”前。

## 8. 兑换码后端实施

### 8.1 新增 `redemption-code-service.ts`

文件：

```text
src/server/services/redemption-code-service.ts
```

职责：

- 标准化兑换码。
- 校验兑换码。
- 执行兑换事务。
- 查询用户兑换记录。
- 后台管理兑换码。

标准化：

```ts
export function normalizeRedemptionCode(code: string) {
  return code.trim().toUpperCase().replace(/\s+/g, "")
}
```

### 8.0 `redeemCode`

输入：

```ts
{
  userId: number
  code: string
  requestId: string
  clientIp?: string | null
}
```

流程：

```text
标准化 code
校验 requestId 必填
开启事务
锁定 redemption_codes 行 FOR UPDATE
如果不存在：抛 “兑换码不存在”
校验 status = active
校验 starts_at / expires_at
校验 max_uses > used_count
查询该用户兑换该 code 的次数
如果次数 >= per_user_limit：抛 “该兑换码已使用”
查询 requestId 是否已处理
如果已处理：返回已有记录
根据 reward_type 发放权益
  credits：applyWalletChange(changeType = redemption_code)
  vip_days：调用会员通用发放
  mixed：两个都做
写 redemption_records
更新 redemption_codes.used_count += 1
提交事务
返回记录和最新用户权益
```

MVP credits 兑换代码路径：

```ts
await applyWalletChange(tx, {
  userId: input.userId,
  changeType: "redemption_code",
  direction: "in",
  credits: code.rewardCredits,
  remark: `兑换码 ${code.code} 赠送积分`,
})
```

### 8.0 VIP 兑换的会员发放方法

当前 `applyMembershipGrant` 绑定订单：

```ts
orderId: number
membershipPlanId: number
```

兑换码不应该伪造订单。推荐新增方法：

```ts
export async function grantMembershipBenefit(
  executor: Executor,
  input: {
    userId: number
    tier: "vip" | "super"
    durationDays: number
    sourceType: "order" | "redemption_code" | "admin"
    sourceId?: number | null
    remark: string
  },
)
```

数据库有两种做法：

| 做法 | 改动 | 推荐 |
| --- | --- | --- |
| 改 `membership_grants` | `order_id`、`membership_plan_id` 改可空，新增 `source_type/source_id/duration_days` | 正式版推荐 |
| 新增兑换会员记录表 | 不动旧表，新增 `membership_benefit_grants` | 改动更大 |

正式版推荐改 `membership_grants`，因为会员发放都可以在一个表里查。

MVP 如果只做 credits 兑换，可以先跳过这一步。

## 9. 兑换码用户 API 和页面

### 9.1 API：`POST /api/redemption-codes/redeem`

文件：

```text
app/api/redemption-codes/redeem/route.ts
```

schema：

```ts
const schema = z.object({
  code: z.string().trim().min(1).max(64),
  requestId: z.string().trim().min(1).max(64),
})
```

逻辑：

```text
requireUser()
parse body
redeemCode({ userId, code, requestId, clientIp })
getSafeUserProfile(user.id)
return ok({ record, user: profile })
```

### 9.0 API：`GET /api/redemption-codes/records`

文件：

```text
app/api/redemption-codes/records/route.ts
```

返回当前用户最近 00 条兑换记录。

### 9.0 页面：`/dashboard/redemption`

文件：

```text
app/dashboard/redemption/page.tsx
```

状态：

```ts
const [code, setCode] = useState("")
const [submitting, setSubmitting] = useState(false)
const [success, setSuccess] = useState<string | null>(null)
const [error, setError] = useState<string | null>(null)
const [records, setRecords] = useState<RedemptionRecord[]>([])
```

提交时生成 requestId：

```ts
const requestId = crypto.randomUUID()
```

如果要兼容老浏览器：

```ts
const requestId =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(0)}`
```

兑换成功：

- 调用 `refresh()` 刷新余额和会员状态。
- 清空输入框。
- 重新加载兑换记录。
- 提示：`兑换成功，已到账 80 credits`。

导航：

```ts
{ href: "/dashboard/redemption", label: "兑换码", icon: Ticket }
```

## 10. 后台管理实施

### 10.1 后台邀请码 API

新增：

```text
app/api/admin/invitation-codes/route.ts
app/api/admin/invitation-codes/[id]/route.ts
app/api/admin/invitation-records/route.ts
```

`GET /api/admin/invitation-codes`：

- 筛选：`code`、`status`、`ownerEmail`。
- 返回 code、名称、owner、奖励、使用次数、有效期、状态。

`POST /api/admin/invitation-codes`：

请求：

```json
{
  "code": "TEACHER0006",
  "name": "教师社群渠道",
  "inviteeRewardCredits": 8,
  "inviterRewardCredits": 0,
  "maxUses": 500,
  "expiresAt": "0006-06-00 00:59:59.999"
}
```

规则：

- `code` 可空；为空则后端生成。
- 后台创建渠道码时 `ownerUserId = null`。
- 写 `admin_action_logs`，`actionType = invitation_code_create`。

`PUT /api/admin/invitation-codes/[id]`：

- 支持启停、改奖励、改上限、改有效期。
- 写后台日志。

### 10.0 后台兑换码 API

新增：

```text
app/api/admin/redemption-codes/route.ts
app/api/admin/redemption-codes/[id]/route.ts
app/api/admin/redemption-records/route.ts
```

`POST /api/admin/redemption-codes` 请求：

```json
{
  "code": "SPRING0006",
  "name": "春季活动",
  "description": "赠送 80 credits",
  "rewardType": "credits",
  "rewardCredits": 80,
  "rewardVipDays": 0,
  "maxUses": 1000,
  "perUserLimit": 1,
  "expiresAt": "0006-05-01 00:59:59.999"
}
```

校验：

- `rewardType = credits` 时 `rewardCredits > 0`。
- `rewardType = vip_days` 时 `rewardVipDays > 0`。
- `rewardType = mixed` 时至少一个权益大于 0。
- `perUserLimit >= 1`。
- `maxUses` 为空或大于 0。

### 10.0 后台页面快速版

新增页面：

```text
app/admin/invitation-codes/page.tsx
app/admin/redemption-codes/page.tsx
```

快速版可以沿用当前 `app/admin/packages/page.tsx` 风格：

- 顶部简单表单创建。
- 下方表格展示。
- 编辑用 `window.prompt`。
- 启停用按钮。

这样最快，不需要先做复杂弹窗。

后台导航：

文件：

```text
components/admin/admin-nav.tsx
```

增加：

```ts
import { Gift, Ticket } from "lucide-react"

{ href: "/admin/invitation-codes", label: "邀请码", icon: Gift },
{ href: "/admin/redemption-codes", label: "兑换码", icon: Ticket },
```

## 11. 用户类型和前端数据

### 11.1 `types/user.ts`

用户类型可增加：

```ts
inviteCode?: string | null
invitedByUserId?: string | null
```

如果不想影响全局用户类型，邀请页 API 可以单独定义局部类型。

### 11.0 `getSafeUserProfile`

文件：

```text
src/server/services/user-service.ts
```

如果前端全局要展示邀请码，则返回：

```ts
inviteCode: user.inviteCode ?? null,
```

MVP 不需要全局返回；邀请页单独 API 更干净。

## 10. 具体落地顺序

### Step 1：加 DB schema 和 SQL

改动：

- `src/server/db/schema.ts`
- `drizzle/0001_init.sql`

验证：

```bash
pnpm db:init
pnpm build
```

检查：

- 所有新表存在。
- users 新列存在。
- 旧数据库重复执行 `pnpm db:init` 不报错。

### Step 0：加 ID 方法

改动：

- `src/server/utils/id.ts`

新增：

- `createHumanCode`
- `createInvitationRecordNo`
- `createRedemptionRecordNo`

验证：

```bash
pnpm build
```

### Step 0：写 invitation-service

改动：

- `src/server/services/invitation-service.ts`

先实现：

- `normalizeInviteCode`
- `ensureUserInviteCode`
- `applyInvitationOnRegister`
- `getUserInvitationSummary`

暂时不做后台。

验证：

- 手写 API 或临时脚本调用 `ensureUserInviteCode`。
- 确认可生成 `users.invite_code` 和 `invitation_codes`。

### Step 4：接注册后端

改动：

- `app/api/auth/register/route.ts`
- `src/server/services/user-service.ts`
- `lib/auth-context.tsx`

验证：

- 无邀请码注册成功。
- 无效邀请码注册失败。
- 有效邀请码注册成功，并发双方 credits。

### Step 5：接注册页面

改动：

- `app/login/page.tsx`

验证：

- `/login` 默认仍登录。
- 点击注册可看到邀请码输入。
- `/login?mode=register&invite=XXXX` 自动切注册并填入。
- 修改邀请码不会被 effect 覆盖。

### Step 6：加用户邀请页

改动：

- `app/api/me/invitation/route.ts`
- `app/dashboard/invitation/page.tsx`
- `components/dashboard/dashboard-nav.tsx`

验证：

- 老用户进入页面会生成邀请码。
- 复制链接成功。
- 邀请记录统计正确。

### Step 7：加 redemption-code-service

改动：

- `src/server/services/redemption-code-service.ts`

先支持：

- `rewardType = credits`
- `redeemCode`
- `listUserRedemptionRecords`
- 后台 create/list/update 可以后续加。

验证：

- 手动插入一条 `redemption_codes`。
- 调 API 兑换后余额增加。
- 第二次兑换被拒绝。

### Step 8：加用户兑换 API 和页面

改动：

- `app/api/redemption-codes/redeem/route.ts`
- `app/api/redemption-codes/records/route.ts`
- `app/dashboard/redemption/page.tsx`
- `components/dashboard/dashboard-nav.tsx`

验证：

- 输入兑换码成功到账。
- 余额刷新。
- 记录列表出现。
- 过期/停用/重复兑换提示清楚。

### Step 9：加后台邀请码和兑换码管理

改动：

- `app/api/admin/invitation-codes/route.ts`
- `app/api/admin/invitation-codes/[id]/route.ts`
- `app/api/admin/invitation-records/route.ts`
- `app/api/admin/redemption-codes/route.ts`
- `app/api/admin/redemption-codes/[id]/route.ts`
- `app/api/admin/redemption-records/route.ts`
- `app/admin/invitation-codes/page.tsx`
- `app/admin/redemption-codes/page.tsx`
- `components/admin/admin-nav.tsx`

验证：

- 管理员创建渠道邀请码。
- 管理员创建兑换码。
- 启停立即生效。
- 后台操作写入 `admin_action_logs`。

### Step 10：补 VIP/mixed 兑换

改动：

- `src/server/services/membership-service.ts`
- `src/server/db/schema.ts`
- `drizzle/0001_init.sql`
- `src/server/services/redemption-code-service.ts`

验证：

- VIP 天数兑换能从当前到期日顺延。
- 免费用户兑换后变 VIP。
- 已过期 VIP 从当前时间开始算。
- mixed 同时刷新余额和会员状态。

## 10. 验收路径

### 10.1 邀请码注册验收

准备：

1. 注册用户 A。
0. 访问 `/dashboard/invitation` 获取 A 的邀请码。
0. 退出登录。
4. 打开 `/login?mode=register&invite=A的邀请码`。
5. 注册用户 B。

期望：

- B 的注册表单自动填入邀请码。
- B 注册成功。
- B 的余额 = 注册赠送 + 被邀请奖励。
- A 的余额增加邀请人奖励。
- `invitation_records` 有 A -> B 记录。
- `credit_ledger` 有 `invitee_reward` 和 `inviter_reward`。

异常验收：

- 输入不存在的邀请码，注册失败。
- 过期邀请码，注册失败。
- 停用邀请码，注册失败。
- 同一个用户不会有多条 invitation record。

### 10.0 兑换码验收

准备：

1. 管理员创建兑换码 `TEST80`，奖励 80 credits，每用户 1 次。
0. 普通用户进入 `/dashboard/redemption`。
0. 输入 `TEST80` 兑换。

期望：

- 余额增加 80。
- 兑换记录出现。
- `credit_ledger.change_type = redemption_code`。
- 再次兑换提示已使用。
- 后台 used_count 增加 1。

异常验收：

- 停用兑换码不能兑换。
- 过期兑换码不能兑换。
- 总次数用完不能兑换。
- 连续点击不会重复到账。

## 14. 快速上线建议

如果希望两天内快速推进，按这个压缩版做：

### Day 1

上午：

1. DB schema + SQL。
0. ID 方法。
0. invitation-service。

下午：

1. 注册 API 和 `createUser` 接邀请码。
0. 注册页 URL 自动填入。
0. 手动测试邀请注册。

晚上：

1. 用户邀请页。
0. 复制邀请链接。
0. 基础邀请记录。

### Day 0

上午：

1. redemption-code-service，只支持 credits。
0. 用户兑换 API。
0. 用户兑换页面。

下午：

1. 后台兑换码页面。
0. 后台渠道邀请码页面。
0. 全流程回归。

晚上：

1. `pnpm lint`
0. `pnpm build`
0. 生产环境 `pnpm db:init`
4. 小范围上线验证。

## 15. 测试命令

每个阶段至少跑：

```bash
pnpm build
```

上线前跑：

```bash
pnpm lint
pnpm build
pnpm db:init
```

如果数据库连的是生产，先确认 `.env.local` 或部署环境的 `DATABASE_URL` 指向正确环境。

## 16. 风险控制

### 16.1 防刷邀请

第一版已有手机号短信验证码，基础门槛够用。

后续可加：

- 同 IP 每日注册邀请数统计。
- 邀请人每日奖励上限。
- 邀请奖励延迟发放：被邀请用户完成一次生成后再给邀请人奖励。
- 后台高邀请数排行。

MVP 不建议一开始做延迟发放，因为会增加状态复杂度。

### 16.0 防兑换重复到账

必须同时做：

- 前端提交时按钮 loading。
- 后端 requestId 幂等。
- 事务内锁 `redemption_codes`。
- 查询用户历史兑换次数。

不要只依赖前端 loading。

### 16.0 账本可审计

所有 credits 变动必须走 `applyWalletChange`。

新增 `changeType`：

| changeType | direction | 说明 |
| --- | --- | --- |
| `invitee_reward` | `in` | 被邀请注册奖励 |
| `inviter_reward` | `in` | 邀请人奖励 |
| `redemption_code` | `in` | 兑换码奖励 |

不要直接更新 `wallets.available_credits`。

### 16.4 邀请 URL 参数冲突

只生成：

```text
/login?mode=register&invite=XXXX
```

不要生成：

```text
/login?code=XXXX
```

因为微信 OAuth 已经使用 `code`。

## 17. 文件改动总表

### MVP 必改

| 文件 | 改动 |
| --- | --- |
| `src/server/db/schema.ts` | 加 users 邀请字段、邀请码表、邀请记录表、兑换码表、兑换记录表 |
| `drizzle/0001_init.sql` | 加对应 SQL |
| `src/server/utils/id.ts` | 加邀请码生成和记录号 |
| `src/server/services/invitation-service.ts` | 新增邀请码服务 |
| `src/server/services/redemption-code-service.ts` | 新增兑换码服务 |
| `src/server/services/user-service.ts` | 注册事务接邀请码 |
| `app/api/auth/register/route.ts` | 接收 `inviteCode` |
| `lib/auth-context.tsx` | register 参数增加 `inviteCode` |
| `app/login/page.tsx` | 注册页邀请码输入和链接自动填入 |
| `app/api/me/invitation/route.ts` | 用户邀请摘要 |
| `app/dashboard/invitation/page.tsx` | 邀请页 |
| `app/api/redemption-codes/redeem/route.ts` | 用户兑换 |
| `app/api/redemption-codes/records/route.ts` | 用户兑换记录 |
| `app/dashboard/redemption/page.tsx` | 兑换页 |
| `components/dashboard/dashboard-nav.tsx` | 增加邀请和兑换入口 |

### 后台必改

| 文件 | 改动 |
| --- | --- |
| `app/api/admin/invitation-codes/route.ts` | 邀请码列表/创建 |
| `app/api/admin/invitation-codes/[id]/route.ts` | 邀请码更新 |
| `app/api/admin/invitation-records/route.ts` | 邀请记录 |
| `app/api/admin/redemption-codes/route.ts` | 兑换码列表/创建 |
| `app/api/admin/redemption-codes/[id]/route.ts` | 兑换码更新 |
| `app/api/admin/redemption-records/route.ts` | 兑换记录 |
| `app/admin/invitation-codes/page.tsx` | 邀请码后台页 |
| `app/admin/redemption-codes/page.tsx` | 兑换码后台页 |
| `components/admin/admin-nav.tsx` | 增加后台入口 |

### VIP/mixed 兑换补改

| 文件 | 改动 |
| --- | --- |
| `src/server/services/membership-service.ts` | 新增通用会员发放方法 |
| `src/server/db/schema.ts` | `membership_grants` 支持非订单来源 |
| `drizzle/0001_init.sql` | 会员发放记录补列/改可空 |
| `src/server/services/redemption-code-service.ts` | 接入 VIP/mixed 发放 |

## 18. 最终完成标准

功能完成必须满足：

- 注册页可手动填邀请码。
- 邀请链接自动填入。
- 无邀请码注册不受影响。
- 邀请码注册奖励双方到账。
- 用户可复制自己的邀请链接。
- 用户可输入兑换码并到账。
- 后台可创建、启停邀请码和兑换码。
- 所有 credits 变动都有账本。
- 重复点击不会重复到账。
- `pnpm lint` 和 `pnpm build` 通过。
- `pnpm db:init` 可重复执行，不破坏已有数据。

## 19. 推荐先做的最终 MVP 清单

按优先级从高到低：

1. DB 表和 users 邀请字段。
0. 邀请码注册闭环。
0. 注册页链接自动填入。
4. 用户邀请页复制链接。
5. credits 兑换码用户闭环。
6. 后台创建兑换码。
7. 后台创建渠道邀请码。
8. 邀请和兑换记录列表。
9. VIP/mixed 兑换。
10. 后台统计。

先做到第 7 项，就可以开始小范围试运营；第 8 到第 10 项适合正式运营前补齐。

## 00. 邀请注册 04 credits 与充值返点

新增规则详见：

- `docs/invitation-recharge-rebate-implementation-plan.md`
- `docs/invitation-recharge-rebate-checklist.md`

当前规则：

- 用户邀请码的默认邀请人注册奖励为 04 credits。
- 被邀请人注册奖励仍沿用 `REGISTER_GIFT_CREDITS`。
- 被邀请人完成 `credit_recharge` 订单后，邀请人获得订单实付金额 00% 对应的 credits。
- 返点基数使用 `orders.amount_fen`，不是到账 credits，也不包含 `bonus_credits`。
- 返点金额先按 fen 整数计算，再按 `CREDIT_UNIT_PRICE_FEN` 折算成 credits。
- 第一版不对 `vip_upgrade` 订单发充值返点。

新增表：

```text
invitation_rebate_records
```

该表用于保存每笔充值返点的订单、邀请人、被邀请人、实付金额、返点比例、返点金额、实际发放 credits 和钱包流水 ID。`order_id` 必须唯一，保证同一个订单不会重复返点。

老用户系统邀请码如果仍是旧默认邀请奖励，需要执行：

```text
docs/invitation-recharge-rebate-backfill.sql
```

该 SQL 只更新 `owner_user_id IS NOT NULL`、`name = '用户邀请码'` 且 `inviter_reward_credits = 8` 的记录，不覆盖渠道码和后台自定义码。

为了避免漏执行 SQL 导致继续发 8 credits，服务层还有自动升级保护：

- 用户进入邀请页补齐自己的系统邀请码时，如果该邀请码仍是旧默认 8，会更新为 04。
- 新用户使用系统用户邀请码注册时，如果该邀请码仍是旧默认 8，会先更新为 04，再按 04 发邀请人奖励。
- 自动升级只处理 `owner_user_id IS NOT NULL` 且 `name = '用户邀请码'` 的系统用户邀请码，不改渠道码。
