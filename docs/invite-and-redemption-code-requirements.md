# 邀请码与兑换码功能需求分析

日期：2026-04-26

## 1. 背景

当前项目是 `Next.js + Drizzle ORM + MySQL` 的教学单词卡片应用，已有账号注册、短信验证码、积分钱包、充值订单、VIP 会员和后台管理能力。

这次需求要补两类运营工具：

- **邀请码**：用户或管理员可以分享邀请码/邀请链接，新用户注册时填写或通过链接自动带入，注册成功后建立邀请关系，并按配置发放奖励。
- **兑换码**：管理员创建活动码，已登录用户输入后兑换 credits、VIP 天数或组合权益。

两者都和积分/会员权益有关，但业务含义不同：邀请码解决“谁带来了新用户”，兑换码解决“运营活动发放权益”。

## 2. 当前代码入口

| 能力 | 位置 | 说明 |
| --- | --- | --- |
| 注册页 | `app/login/page.tsx` | 登录/注册共用页面，注册 Tab 已有昵称、手机号、邮箱、密码、短信验证码 |
| 注册 API | `app/api/auth/register/route.ts` | 校验短信验证码后调用 `createUser` 并创建 session |
| 用户创建 | `src/server/services/user-service.ts` | 事务内创建用户、钱包，并写入 `register_gift` 账本 |
| 钱包入账 | `src/server/services/wallet-service.ts` | `applyWalletChange` 统一写余额和 `credit_ledger` |
| 会员发放 | `src/server/services/membership-service.ts` | `applyMembershipGrant` 可延长会员有效期，但当前强依赖订单 |
| 用户资料 | `types/user.ts`、`lib/auth-context.tsx` | 用户侧类型和认证上下文 |
| 用户中心导航 | `components/dashboard/dashboard-nav.tsx` | 可增加“邀请有礼”“兑换码”入口 |
| 后台导航 | `components/admin/admin-nav.tsx` | 可增加“邀请码/兑换码”运营入口 |
| DB schema | `src/server/db/schema.ts`、`drizzle/0001_init.sql` | 需要新增表和补列 |

当前没有现成的邀请码/兑换码表；只有短信验证码表 `verification_codes`、充值套餐码 `credit_packages.package_code`、会员套餐码 `membership_plans.plan_code`。这些不能直接复用为运营兑换码。

## 3. 产品定义

### 3.1 邀请码

邀请码是一个可分享的短码，绑定到邀请人或运营渠道。

推荐第一版支持两种来源：

| 类型 | 说明 |
| --- | --- |
| 用户邀请码 | 每个用户默认拥有一个邀请码，可复制邀请链接分享 |
| 管理员渠道邀请码 | 管理员创建，用于线下活动、社群、老师渠道等，不一定绑定普通邀请人 |

注册时填写邀请码后：

1. 校验邀请码存在、启用、未过期、未超过使用上限。
2. 注册成功后记录邀请关系。
3. 给新用户发放被邀请奖励。
4. 如有邀请人，给邀请人发放邀请奖励。
5. 同一个新用户只能绑定一次邀请关系，不允许注册后反复修改。

### 3.2 邀请链接

用户需要能复制完整链接，例如：

```text
https://your-domain.com/login?mode=register&invite=ABCD1234
```

打开链接后：

- 自动切到注册 Tab。
- 邀请码输入框自动填入 `ABCD1234`。
- 用户仍可手动修改或清空。
- 提交注册时把 `inviteCode` 传给后端。

兼容参数建议：

| 参数 | 说明 |
| --- | --- |
| `invite` | 首选参数 |
| `inviter` | 可选兼容参数 |
| `ref` | 可选兼容参数，适合短链接或渠道 |

第一版建议只生成 `invite`，后端可兼容读取 `inviteCode` 字段。

### 3.3 兑换码

兑换码是管理员创建的权益码，用户登录后在用户中心输入兑换。

兑换码可发放：

| 权益类型 | 说明 |
| --- | --- |
| credits | 直接增加 credits |
| vip_days | 延长 VIP 有效期 |
| mixed | 同时发 credits 和 VIP 天数 |

兑换限制：

- 每个兑换码可配置总使用次数。
- 可配置每个用户最多兑换次数，默认 1 次。
- 可配置有效期。
- 可配置是否启用。
- 用户兑换成功必须写兑换记录和钱包/会员发放记录，保证可审计。

## 4. 推荐业务规则

### 4.1 邀请奖励

具体奖励数值需要运营确认，第一版建议做成可配置字段，不写死。

默认建议：

| 对象 | 默认奖励 | 说明 |
| --- | --- | --- |
| 新注册用户 | `8 credits` | 与当前 `REGISTER_GIFT_CREDITS = 8` 口径一致或额外叠加 |
| 邀请人 | `8 credits` | 被邀请用户注册成功后发放 |

需要明确一个产品选择：

| 方案 | 说明 | 推荐 |
| --- | --- | --- |
| 邀请奖励叠加注册赠送 | 新用户拿注册赠送 + 邀请奖励 | 推荐，体验更清楚 |
| 邀请奖励替代注册赠送 | 新用户只拿其中一个 | 不推荐，容易让用户觉得邀请码没奖励 |

第一版建议：**注册赠送保持不变，邀请码奖励额外发放**。账本分别写 `register_gift` 和 `invitee_reward`，避免统计混乱。

### 4.2 邀请关系唯一性

- 一个用户只能作为被邀请人绑定一次。
- 不能使用自己的邀请码。
- 同一手机号/邮箱重复注册已被当前注册逻辑拦截。
- 邀请人账号被禁用时，邀请码不可用或不发邀请人奖励，推荐不可用。

### 4.3 兑换码使用规则

- 兑换码不区分大小写，后端统一 `trim + uppercase`。
- 已过期、未启用、超过总次数、超过个人次数时拒绝。
- 兑换成功后不可撤销；如需人工修正，走后台调账。
- 同一个兑换请求需要幂等：前端传 `requestId`，避免重复点击多次到账。

## 5. 数据库设计

### 5.1 users 补列

给用户表增加自己的邀请码，便于快速查找和展示。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `invite_code` | VARCHAR(32) NULL UNIQUE | 用户自己的邀请码 |
| `invited_by_user_id` | BIGINT NULL | 被哪个用户邀请注册 |
| `invited_by_invite_code_id` | BIGINT NULL | 使用了哪条邀请码配置 |

说明：

- `invite_code` 可在创建用户时生成。
- `invited_by_user_id` 可为空，支持渠道邀请码。
- 如果只用关系表也能表达邀请关系，但在用户列表筛选时补列更直接。

### 5.2 invitation_codes

邀请码主表。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT PK | 主键 |
| `code` | VARCHAR(32) UNIQUE | 邀请码 |
| `owner_user_id` | BIGINT NULL | 绑定普通邀请人，渠道码为空 |
| `name` | VARCHAR(100) NULL | 后台备注名，如“王老师社群” |
| `status` | VARCHAR(20) | `active` / `inactive` |
| `invitee_reward_credits` | INT | 新用户奖励 credits |
| `inviter_reward_credits` | INT | 邀请人奖励 credits |
| `max_uses` | INT NULL | 总使用上限 |
| `used_count` | INT | 已使用次数 |
| `starts_at` | DATETIME NULL | 生效时间 |
| `expires_at` | DATETIME NULL | 失效时间 |
| `created_by_admin_user_id` | BIGINT NULL | 后台创建人 |
| `created_at` | DATETIME | 创建时间 |
| `updated_at` | DATETIME | 更新时间 |

索引建议：

- `uk_invitation_codes_code`
- `idx_invitation_codes_owner_user_id`
- `idx_invitation_codes_status_expires`

### 5.3 invitation_records

邀请关系和奖励发放记录。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT PK | 主键 |
| `record_no` | VARCHAR(32) UNIQUE | 对外记录号 |
| `invite_code_id` | BIGINT | 使用的邀请码 |
| `invite_code` | VARCHAR(32) | 使用时的邀请码快照 |
| `inviter_user_id` | BIGINT NULL | 邀请人 |
| `invitee_user_id` | BIGINT UNIQUE | 新注册用户，唯一 |
| `invitee_reward_credits` | INT | 新用户奖励 |
| `inviter_reward_credits` | INT | 邀请人奖励 |
| `invitee_ledger_id` | BIGINT NULL | 新用户奖励账本 |
| `inviter_ledger_id` | BIGINT NULL | 邀请人奖励账本 |
| `status` | VARCHAR(20) | `rewarded` / `pending` / `failed` |
| `client_ip` | VARCHAR(64) NULL | 注册 IP |
| `created_at` | DATETIME | 创建时间 |

### 5.4 redemption_codes

兑换码主表。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT PK | 主键 |
| `code` | VARCHAR(64) UNIQUE | 兑换码 |
| `name` | VARCHAR(100) | 活动名称 |
| `description` | VARCHAR(255) NULL | 用户可见或后台备注 |
| `status` | VARCHAR(20) | `active` / `inactive` |
| `reward_type` | VARCHAR(20) | `credits` / `vip_days` / `mixed` |
| `reward_credits` | INT | 赠送 credits |
| `reward_vip_days` | INT | 赠送 VIP 天数 |
| `max_uses` | INT NULL | 总使用次数 |
| `used_count` | INT | 已使用次数 |
| `per_user_limit` | INT | 每用户限制，默认 1 |
| `starts_at` | DATETIME NULL | 生效时间 |
| `expires_at` | DATETIME NULL | 失效时间 |
| `created_by_admin_user_id` | BIGINT | 创建管理员 |
| `created_at` | DATETIME | 创建时间 |
| `updated_at` | DATETIME | 更新时间 |

### 5.5 redemption_records

兑换记录。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT PK | 主键 |
| `record_no` | VARCHAR(32) UNIQUE | 对外记录号 |
| `redemption_code_id` | BIGINT | 兑换码 |
| `code` | VARCHAR(64) | 兑换时码快照 |
| `user_id` | BIGINT | 兑换用户 |
| `reward_credits` | INT | 实际发 credits |
| `reward_vip_days` | INT | 实际发 VIP 天数 |
| `ledger_id` | BIGINT NULL | credits 入账流水 |
| `membership_grant_id` | BIGINT NULL | VIP 发放记录 |
| `request_id` | VARCHAR(64) NULL | 幂等 ID |
| `client_ip` | VARCHAR(64) NULL | IP |
| `created_at` | DATETIME | 创建时间 |

索引建议：

- `uk_redemption_records_user_code_request`：`user_id + redemption_code_id + request_id`
- `idx_redemption_records_user_created`
- `idx_redemption_records_code_created`

## 6. 后端服务设计

新增服务文件建议：

```text
src/server/services/invitation-service.ts
src/server/services/redemption-code-service.ts
```

### 6.1 invitation-service

核心方法：

| 方法 | 用途 |
| --- | --- |
| `ensureUserInviteCode(userId)` | 给老用户补生成自己的邀请码 |
| `getInviteCodeByCode(code)` | 查询并校验邀请码 |
| `applyInvitationOnRegister(tx, input)` | 注册事务内绑定邀请关系和发奖励 |
| `getUserInvitationSummary(userId)` | 用户中心展示邀请链接、邀请人数、奖励统计 |
| `listAdminInvitationCodes(filters)` | 后台列表 |
| `createAdminInvitationCode(input)` | 后台创建渠道码 |

注册事务内建议步骤：

1. 创建用户。
2. 创建钱包。
3. 写 `register_gift`。
4. 为新用户生成自己的 `invite_code`。
5. 如果传入 `inviteCode`，锁定邀请码行。
6. 校验可用性和不能自邀。
7. 写 `invitation_records`。
8. 给新用户写 `invitee_reward` 账本。
9. 给邀请人写 `inviter_reward` 账本。
10. 更新 `invitation_codes.used_count`。
11. 更新 `users.invited_by_*`。

### 6.2 redemption-code-service

核心方法：

| 方法 | 用途 |
| --- | --- |
| `redeemCode(input)` | 用户兑换 |
| `validateRedemptionCode(code, userId)` | 只校验不发放，可用于前端预检查 |
| `listUserRedemptionRecords(userId)` | 用户兑换记录 |
| `listAdminRedemptionCodes(filters)` | 后台兑换码列表 |
| `createRedemptionCode(input)` | 后台创建 |
| `updateRedemptionCode(id, input)` | 后台启停/编辑 |
| `listAdminRedemptionRecords(filters)` | 后台兑换明细 |

兑换事务内步骤：

1. 标准化 code。
2. 锁定 `redemption_codes` 行。
3. 校验状态、时间、总次数。
4. 查询当前用户已兑换次数，校验 `per_user_limit`。
5. 使用 `requestId` 做幂等防重。
6. 如有 credits，调用 `applyWalletChange`，`changeType = redemption_code`。
7. 如有 VIP 天数，调用一个适配兑换码的会员发放方法。
8. 写 `redemption_records`。
9. 更新 `redemption_codes.used_count`。

当前 `applyMembershipGrant` 强依赖 `orderId` 和 `membershipPlanId`，兑换码发 VIP 时建议新增一个通用方法，例如：

```text
grantMembershipBenefit(tx, { userId, tier, durationDays, sourceType, sourceId, remark })
```

避免为了兑换码伪造订单。

## 7. API 设计

### 7.1 注册接口补充

```text
POST /api/auth/register
```

新增请求字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `inviteCode` | string optional | 用户填写或链接带入的邀请码 |

返回可选增加：

```json
{
  "user": {},
  "invitation": {
    "applied": true,
    "inviteeRewardCredits": 8,
    "inviterRewardCredits": 8
  }
}
```

### 7.2 用户邀请信息

```text
GET /api/me/invitation
```

返回：

- 我的邀请码。
- 我的邀请链接。
- 已邀请人数。
- 已获得奖励 credits。
- 最近邀请记录。

### 7.3 用户兑换

```text
POST /api/redemption-codes/redeem
```

请求：

```json
{
  "code": "SPRING2026",
  "requestId": "..."
}
```

返回：

```json
{
  "record": {
    "rewardCredits": 80,
    "rewardVipDays": 0,
    "createdAt": "..."
  },
  "wallet": {
    "availableCredits": 88
  },
  "membership": {
    "vipTier": "free",
    "vipExpireAt": null
  }
}
```

### 7.4 用户兑换记录

```text
GET /api/redemption-codes/records
```

返回当前用户兑换历史。

### 7.5 后台邀请码管理

```text
GET /api/admin/invitation-codes
POST /api/admin/invitation-codes
PUT /api/admin/invitation-codes/[id]
GET /api/admin/invitation-records
```

### 7.6 后台兑换码管理

```text
GET /api/admin/redemption-codes
POST /api/admin/redemption-codes
PUT /api/admin/redemption-codes/[id]
GET /api/admin/redemption-records
```

## 8. 前端设计

### 8.1 注册页

`app/login/page.tsx` 注册 Tab 增加邀请码输入框：

| 状态 | 行为 |
| --- | --- |
| URL 有 `invite` | 自动切到注册 Tab，并填入邀请码 |
| 用户手动输入 | 提交注册时传 `inviteCode` |
| 邀请码为空 | 正常注册，不影响现有注册赠送 |
| 邀请码错误 | 后端返回明确错误，注册不成功 |

推荐文案：

```text
邀请码（选填）
如果朋友或老师分享了邀请链接，这里会自动填写。
```

URL 自动填充逻辑：

- `const inviteCode = searchParams.get("invite") || searchParams.get("ref")`
- 如果存在，`setMode("register")`、`setInviteCode(inviteCode.trim().toUpperCase())`
- 需要避免用户编辑后又被 effect 覆盖，可只在首次加载时填入。

### 8.2 用户中心：邀请有礼

新增页面：

```text
app/dashboard/invitation/page.tsx
```

导航增加“邀请有礼”。

页面内容：

- 我的邀请码。
- 复制邀请链接按钮。
- 已邀请人数。
- 已获得奖励。
- 最近邀请列表。

### 8.3 用户中心：兑换码

新增页面：

```text
app/dashboard/redemption/page.tsx
```

导航增加“兑换码”。

页面内容：

- 兑换码输入框。
- 兑换按钮。
- 成功提示：到账 credits / VIP 到期时间。
- 兑换记录列表。

也可以把兑换码放在 `/dashboard/recharge` 顶部，但独立页面更清楚，后续活动规则也好展示。

### 8.4 后台运营页面

新增页面建议：

```text
app/admin/invitation-codes/page.tsx
app/admin/redemption-codes/page.tsx
```

后台邀请码字段：

- code、名称、绑定用户、状态、使用次数、奖励、有效期、操作。

后台兑换码字段：

- code、活动名称、权益类型、credits、VIP 天数、总次数、已用次数、每用户限制、有效期、状态、操作。

后台记录页可第一版合并在详情里，后续再拆。

## 9. 实施顺序

### Phase 1：邀请码注册闭环

目标：

- 注册页支持手动输入邀请码。
- 邀请链接自动填入并切注册。
- 注册成功后记录邀请关系并发 credits。

改动：

- `src/server/db/schema.ts`
- `drizzle/0001_init.sql`
- `src/server/utils/id.ts`
- `src/server/services/invitation-service.ts`
- `src/server/services/user-service.ts`
- `app/api/auth/register/route.ts`
- `lib/auth-context.tsx`
- `app/login/page.tsx`

验收：

- 访问 `/login?mode=register&invite=ABCD1234` 自动填入邀请码。
- 无邀请码注册保持现状。
- 有效邀请码注册成功后，新用户余额包含注册赠送和邀请奖励。
- 邀请人收到奖励。
- 无效邀请码注册失败并提示。
- 不能用自己的邀请码邀请自己。

### Phase 2：用户邀请页

目标：

- 用户可复制自己的邀请链接。
- 用户能看到邀请统计。

改动：

- `app/api/me/invitation/route.ts`
- `app/dashboard/invitation/page.tsx`
- `components/dashboard/dashboard-nav.tsx`
- `types/user.ts`

验收：

- 老用户首次进入能自动补邀请码。
- 复制链接可用。
- 邀请记录和奖励统计准确。

### Phase 3：兑换码用户闭环

目标：

- 用户登录后输入兑换码并到账。
- 支持 credits 和 VIP 天数。

改动：

- `src/server/services/redemption-code-service.ts`
- 会员发放通用方法
- `app/api/redemption-codes/redeem/route.ts`
- `app/api/redemption-codes/records/route.ts`
- `app/dashboard/redemption/page.tsx`
- `components/dashboard/dashboard-nav.tsx`

验收：

- credits 兑换成功后余额刷新。
- VIP 兑换成功后会员状态和到期时间刷新。
- 同一用户超过限制不能重复兑换。
- 过期/停用/次数用完提示清楚。
- 连续点击不会重复到账。

### Phase 4：后台管理

目标：

- 管理员能创建、启停、查看邀请码和兑换码。

改动：

- `app/api/admin/invitation-codes/*`
- `app/api/admin/redemption-codes/*`
- `app/admin/invitation-codes/page.tsx`
- `app/admin/redemption-codes/page.tsx`
- `components/admin/admin-nav.tsx`

验收：

- 管理员可创建渠道邀请码。
- 管理员可创建兑换码并限制次数/有效期。
- 后台能查看使用记录。
- 后台操作写入 `admin_action_logs`。

## 10. 测试清单

### 注册邀请码

- [ ] 没有邀请码可正常注册。
- [ ] URL 带 `invite` 会自动切注册并填入。
- [ ] 手动输入邀请码可提交。
- [ ] 无效邀请码注册失败。
- [ ] 过期邀请码注册失败。
- [ ] 超过使用次数的邀请码注册失败。
- [ ] 邀请人和被邀请人奖励只发一次。
- [ ] 邀请码奖励账本记录准确。
- [ ] 注册失败时不写邀请记录、不发奖励。

### 兑换码

- [ ] credits 兑换后余额增加。
- [ ] VIP 天数兑换后到期时间延长。
- [ ] mixed 兑换同时发 credits 和 VIP。
- [ ] 同一用户重复兑换受限。
- [ ] 兑换码总次数用完后拒绝。
- [ ] 过期/未启用兑换码拒绝。
- [ ] 重复请求不会重复到账。
- [ ] 兑换记录可查询。

### 回归

- [ ] 短信验证码注册仍可用。
- [ ] 注册赠送 credits 仍可用。
- [ ] 登录不受影响。
- [ ] 充值订单和微信回调不受影响。
- [ ] 钱包账本余额前后正确。
- [ ] 管理员调账不受影响。

## 11. 风险和处理

| 风险 | 处理 |
| --- | --- |
| 邀请奖励被刷 | 手机号注册已存在短信校验；增加每邀请码上限、每 IP 注册统计、后台排行 |
| 奖励重复发放 | `invitation_records.invitee_user_id` 唯一，注册事务内锁邀请码 |
| 兑换码重复到账 | `requestId` 幂等 + 兑换记录唯一约束 + 事务锁兑换码 |
| VIP 发放强依赖订单 | 抽通用会员发放方法，不伪造订单 |
| 老用户没有邀请码 | 访问邀请页或登录刷新时自动补生成 |
| URL 参数和微信 OAuth `code` 冲突 | 邀请参数用 `invite`，不要用 `code` |
| README 注册赠送文案可能过期 | 代码当前 `REGISTER_GIFT_CREDITS = 8`，上线前统一文案 |

## 12. 最小可上线版本

如果希望最快上线，建议第一版只做：

1. 注册页邀请码输入。
2. 邀请链接自动填入。
3. 每个用户一个默认邀请码。
4. 邀请成功双方发固定 credits。
5. 用户兑换码页面支持 credits 兑换。
6. 后台先用简单页面创建/停用兑换码。

VIP 天数兑换、渠道码、复杂统计可以第二版补。

## 13. 推荐正式上线版本

正式上线建议包含：

1. 注册邀请码完整闭环。
2. 用户邀请页和复制邀请链接。
3. 用户兑换码页面和兑换记录。
4. 后台邀请码/兑换码管理。
5. credits + VIP 天数 + mixed 权益。
6. 邀请/兑换记录可审计。
7. 账本 `changeType` 清晰区分：
   - `invitee_reward`
   - `inviter_reward`
   - `redemption_code`

这样可以同时支持用户增长、运营活动、渠道投放和后台追踪。
