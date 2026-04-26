# 邀请注册奖励与充值返点实施方案

日期：2026-04-26

关联文档：

- `docs/invite-and-redemption-code-requirements.md`
- `docs/invite-and-redemption-code-implementation-guide.md`
- `docs/invite-and-redemption-code-checklist.md`

## 1. 本次目标

本次是在现有邀请码、兑换码、钱包、支付履约基础上补齐两条运营规则：

1. 邀请注册奖励：用户 A 邀请用户 B 注册成功后，用户 A 获得 24 credits。
2. 邀请充值返点：如果用户 B 是通过用户 A 的邀请码注册的，之后用户 B 完成充值订单，用户 A 获得用户 B 该笔订单实际支付金额 20% 对应的 credits 返点。

本方案只处理邀请关系带来的奖励和返点，不改变兑换码后台批量生成逻辑，不改变普通注册赠送逻辑，不改变充值套餐价格。

## 2. 当前项目已有基础

当前项目已经有这些能力，可以直接复用：

| 能力 | 文件 | 当前状态 | 本次用法 |
| --- | --- | --- | --- |
| 用户邀请来源 | `src/server/db/schema.ts` 的 `users.invitedByUserId` | 已存在 | 判断某个充值用户是否有邀请人 |
| 邀请码配置 | `invitation_codes` | 已存在 | 存储邀请注册奖励配置 |
| 邀请注册记录 | `invitation_records` | 已存在 | 记录注册时谁邀请了谁 |
| 钱包入账 | `src/server/services/wallet-service.ts` 的 `applyWalletChange` | 已存在 | 返点必须走统一账本 |
| 订单支付履约 | `src/server/services/payment-service.ts` 的 `fulfillPaidOrder` | 已存在 | 支付成功后触发返点 |
| 支付回调幂等 | 微信回调中锁定订单，已支付订单直接返回 | 已存在 | 第一层防重 |
| 管理员人工补单 | `app/api/admin/orders/[orderNo]/mark-paid/route.ts` | 已存在 | 人工补单也走 `fulfillPaidOrder` |
| 订单实付金额 | `orders.amountFen` | 已存在 | 返点金额基数 |
| credits 单价 | `CREDIT_UNIT_PRICE_FEN` | 已存在 | 把金额返点折算成 credits |

本次不要绕开这些已有能力。尤其是 credits 变动必须走 `applyWalletChange`，不能直接更新 `wallets.available_credits`。

## 3. 业务口径

### 3.1 邀请注册奖励

规则：

- 用户邀请码默认邀请人奖励改为 24 credits。
- 被邀请人注册奖励保持当前默认值，也就是 `REGISTER_GIFT_CREDITS` 对应的值，当前是 8 credits。
- 渠道邀请码保持后台配置，不强制改成 24。
- 已经被后台自定义过奖励的码，不自动覆盖。

推荐常量：

```ts
export const DEFAULT_INVITEE_REWARD_CREDITS = REGISTER_GIFT_CREDITS
export const DEFAULT_INVITER_REWARD_CREDITS = 24
```

影响范围：

- 新创建的用户邀请码使用 24。
- 老用户已经生成过的邀请码，如果还是历史默认值 8，需要做一次安全补齐；代码也会在用户邀请码被补齐或被用于注册发奖前自动升级旧默认值。
- 后台渠道码不自动修改，因为渠道码可能有单独活动策略。

### 3.2 充值返点

用户最新确认的本质口径：

> 以支付的实际金额的 20% 作为返点。

项目当前只有 credits 钱包，没有现金余额。因此推荐采用“现金价值先计算，再按 credits 单价折算”的方式：

```text
返点金额 fen = floor(订单实付 amount_fen * 20 / 100)
返点 credits = floor(返点金额 fen / CREDIT_UNIT_PRICE_FEN)
```

当前 `CREDIT_UNIT_PRICE_FEN = 10`，也就是 1 credit 对应 10 分，即 0.1 元。

例子：

| 订单实付 | amount_fen | 20% 金额 | 折算 credits | 说明 |
| --- | ---: | ---: | ---: | --- |
| 9.90 元 | 990 | 198 分 | 19 credits | 剩余 8 分不发，避免超发 |
| 18.00 元 | 1800 | 360 分 | 36 credits | 如果后续允许会员订单返点可用 |
| 19.90 元 | 1990 | 398 分 | 39 credits | 向下取整 |
| 49.90 元 | 4990 | 998 分 | 99 credits | 向下取整 |
| 99.00 元 | 9900 | 1980 分 | 198 credits | 整除 |

为什么不直接用充值到账 credits 的 20%：

- 用户明确说“实际金额的 20%”。
- 套餐可能有赠送 credits，如果按到账 credits 计算，会把活动赠送也纳入返点。
- 用 `amountFen` 能和支付平台校验金额一致，审计更清楚。

为什么不直接 `实付金额元 * 20% = credits`：

- 项目已有 `CREDIT_UNIT_PRICE_FEN` 表示 credits 的价格口径。
- 返点是金额价值，最终发 credits 时应按系统单价折算。
- 如果未来运营改成 1 元 = 1 credit，只需要改折算函数，不需要动返点记录表。

### 3.3 订单范围

推荐第一版只对 `orderType = "credit_recharge"` 的订单发返点。

原因：

- 用户描述是“被邀请人充值了”。
- 会员购买 `vip_upgrade` 当前是购买会员权益，不一定等同于充值。
- 先只接充值订单，风险最小，账务口径最明确。

如果后续产品确认“所有支付都给 20% 返点”，再把判断从：

```ts
order.orderType === "credit_recharge"
```

扩展为：

```ts
order.orderType === "credit_recharge" || order.orderType === "vip_upgrade"
```

这一步不建议在未确认前直接做。

## 4. 必须确保的问题

### 4.1 不能重复给返点

可能重复触发的场景：

- 微信支付回调重复推送。
- 微信 v2/v3 通知同时或多次到达。
- 管理员人工补单时订单已经被回调处理。
- 网络重试导致接口重复执行。

已有第一层防重：

- 支付回调事务里锁定 `orders`。
- 如果 `freshOrder.status === "paid"`，直接返回 `alreadyProcessed`。
- 管理员人工补单也锁定订单并判断 `paid`。

本次还要加第二层防重：

- 新增 `invitation_rebate_records` 表。
- 对 `order_id` 加唯一索引。
- 每笔订单最多生成一条返点记录。
- 只有返点记录和钱包流水都在同一个事务内成功，才算发放成功。

这样即使未来某个入口绕过了订单状态判断，也会被数据库唯一约束拦住。

### 4.2 不能因为返点失败导致账务不一致

支付履约、充值到账、返点发放应该在一个事务里：

```text
锁定订单
订单标记 paid
支付流水标记 paid
给充值用户发充值 credits
如果有邀请人，给邀请人发返点 credits
写 invitation_rebate_records
提交事务
```

如果返点发放或记录写入失败，整个事务回滚，订单不应被标记为已支付。这样不会出现“订单 paid 了但充值未到账或返点漏发”的半状态。

### 4.3 不能让停用用户继续拿返点

推荐规则：

- 被邀请用户只要订单能支付成功，就正常给自己充值到账。
- 邀请人如果不存在或不是 `active`，跳过返点。
- 跳过时不要影响被邀请用户充值到账。

更严格的做法是邀请人异常时让支付履约失败，但这会影响正常付费用户，不建议。

### 4.4 不能覆盖后台自定义奖励

把默认邀请奖励改成 24 时，只应影响：

- 新生成的用户邀请码。
- 历史仍是旧默认值的用户邀请码。

不应影响：

- 后台手动创建的渠道邀请码。
- 后台手动调过奖励数值的用户邀请码。
- 已经发生过的历史邀请记录。

## 5. 数据库设计

### 5.1 新增 `invitation_rebate_records`

用途：

- 记录每笔邀请充值返点。
- 绑定订单、邀请人、被邀请人、返点金额和钱包流水。
- 用 `order_id` 唯一约束保证同一订单不会重复返点。

建议字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT UNSIGNED PK | 主键 |
| `record_no` | VARCHAR(32) NOT NULL | 返点记录号 |
| `order_id` | BIGINT UNSIGNED NOT NULL | 产生返点的订单 ID，唯一 |
| `order_no` | VARCHAR(32) NOT NULL | 订单号快照，方便查账 |
| `inviter_user_id` | BIGINT UNSIGNED NOT NULL | 拿返点的人 |
| `invitee_user_id` | BIGINT UNSIGNED NOT NULL | 充值的人 |
| `base_amount_fen` | INT UNSIGNED NOT NULL | 订单实际支付金额 |
| `rebate_rate_bps` | INT UNSIGNED NOT NULL | 返点比例，20% 存 2000 |
| `rebate_amount_fen` | INT UNSIGNED NOT NULL | 返点金额，按 fen 记录 |
| `credit_unit_price_fen` | INT UNSIGNED NOT NULL | 折算 credits 时使用的单价快照 |
| `rebate_credits` | INT UNSIGNED NOT NULL | 实际发放 credits |
| `ledger_id` | BIGINT UNSIGNED NULL | 邀请人钱包流水 ID |
| `status` | VARCHAR(20) NOT NULL | `rewarded` |
| `created_at` | DATETIME(3) NOT NULL | 创建时间 |

索引：

| 索引 | 字段 | 目的 |
| --- | --- | --- |
| `uk_invitation_rebate_records_record_no` | `record_no` | 记录号唯一 |
| `uk_invitation_rebate_records_order_id` | `order_id` | 一个订单只返点一次 |
| `idx_invitation_rebate_records_inviter_created` | `inviter_user_id`, `created_at` | 查询某个邀请人的返点明细 |
| `idx_invitation_rebate_records_invitee_created` | `invitee_user_id`, `created_at` | 查询某个被邀请人的贡献 |

Drizzle 示例：

```ts
export const invitationRebateRecords = mysqlTable(
  "invitation_rebate_records",
  {
    id: bigint("id", { mode: "number", unsigned: true }).autoincrement().primaryKey(),
    recordNo: varchar("record_no", { length: 32 }).notNull(),
    orderId: bigint("order_id", { mode: "number", unsigned: true }).notNull(),
    orderNo: varchar("order_no", { length: 32 }).notNull(),
    inviterUserId: bigint("inviter_user_id", { mode: "number", unsigned: true }).notNull(),
    inviteeUserId: bigint("invitee_user_id", { mode: "number", unsigned: true }).notNull(),
    baseAmountFen: int("base_amount_fen", { unsigned: true }).notNull(),
    rebateRateBps: int("rebate_rate_bps", { unsigned: true }).notNull(),
    rebateAmountFen: int("rebate_amount_fen", { unsigned: true }).notNull(),
    creditUnitPriceFen: int("credit_unit_price_fen", { unsigned: true }).notNull(),
    rebateCredits: int("rebate_credits", { unsigned: true }).notNull(),
    ledgerId: bigint("ledger_id", { mode: "number", unsigned: true }),
    status: varchar("status", { length: 20 }).notNull().default("rewarded"),
    createdAt: datetime("created_at", { mode: "string", fsp: 3 }).notNull(),
  },
  (table) => ({
    recordNoUnique: uniqueIndex("uk_invitation_rebate_records_record_no").on(table.recordNo),
    orderUnique: uniqueIndex("uk_invitation_rebate_records_order_id").on(table.orderId),
    inviterCreatedIdx: index("idx_invitation_rebate_records_inviter_created").on(
      table.inviterUserId,
      table.createdAt,
    ),
    inviteeCreatedIdx: index("idx_invitation_rebate_records_invitee_created").on(
      table.inviteeUserId,
      table.createdAt,
    ),
  }),
)
```

初始化 SQL：

```sql
CREATE TABLE IF NOT EXISTS `invitation_rebate_records` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `record_no` VARCHAR(32) NOT NULL,
  `order_id` BIGINT UNSIGNED NOT NULL,
  `order_no` VARCHAR(32) NOT NULL,
  `inviter_user_id` BIGINT UNSIGNED NOT NULL,
  `invitee_user_id` BIGINT UNSIGNED NOT NULL,
  `base_amount_fen` INT UNSIGNED NOT NULL,
  `rebate_rate_bps` INT UNSIGNED NOT NULL,
  `rebate_amount_fen` INT UNSIGNED NOT NULL,
  `credit_unit_price_fen` INT UNSIGNED NOT NULL,
  `rebate_credits` INT UNSIGNED NOT NULL,
  `ledger_id` BIGINT UNSIGNED NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'rewarded',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_invitation_rebate_records_record_no` (`record_no`),
  UNIQUE KEY `uk_invitation_rebate_records_order_id` (`order_id`),
  KEY `idx_invitation_rebate_records_inviter_created` (`inviter_user_id`, `created_at`),
  KEY `idx_invitation_rebate_records_invitee_created` (`invitee_user_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 5.2 是否需要给 `credit_ledger.change_type` 加枚举

当前 `credit_ledger.changeType` 是 varchar，没有数据库枚举限制。因此只需要使用新的字符串：

```text
inviter_recharge_rebate
```

不要新建另一套钱包表。返点仍然是邀请人的钱包入账。

### 5.3 是否需要改 `orders`

不需要。

当前 `orders.amountFen` 已经是支付平台校验过的实际支付金额，支付回调里已有金额校验：

```ts
if (order.amountFen !== amountTotal) {
  throw new Error("支付金额校验失败")
}
```

返点直接用 `freshOrder.amountFen` 即可。

## 6. 常量与计算函数

文件：

```text
src/server/config/business.ts
```

建议新增或修改：

```ts
export const DEFAULT_INVITER_REWARD_CREDITS = 24
export const INVITER_RECHARGE_REBATE_RATE_BPS = 2000
```

其中：

```text
2000 / 10000 = 20%
```

建议新增计算函数，放在 `invitation-service.ts` 内部即可：

```ts
function calculateRechargeRebate(input: {
  amountFen: number
  rateBps: number
  creditUnitPriceFen: number
}) {
  const rebateAmountFen = Math.floor((input.amountFen * input.rateBps) / 10000)
  const rebateCredits = Math.floor(rebateAmountFen / input.creditUnitPriceFen)

  return {
    rebateAmountFen,
    rebateCredits,
  }
}
```

注意：

- 用整数 fen 计算，不使用浮点金额。
- 先算金额返点，再折算 credits。
- 向下取整，保证不会超出 20%。
- 如果 `rebateCredits <= 0`，跳过发放。

## 7. ID 生成

文件：

```text
src/server/utils/id.ts
```

新增：

```ts
export function createInvitationRebateRecordNo() {
  return createPrefixedNo("IRB")
}
```

命名说明：

- `INV` 已用于邀请注册记录。
- `RDM` 已用于兑换记录。
- 返点记录使用 `IRB`，含义是 invitation rebate。

## 8. 邀请服务改造

文件：

```text
src/server/services/invitation-service.ts
```

### 8.1 新增方法：`applyRechargeRebateOnPaidOrder`

职责：

- 在订单支付成功履约事务内执行。
- 判断订单是否需要返点。
- 找到被邀请人的邀请人。
- 计算实际金额 20% 对应 credits。
- 给邀请人入账。
- 写 `invitation_rebate_records`。
- 保证一个订单最多发一次。

输入建议：

```ts
export async function applyRechargeRebateOnPaidOrder(
  executor: Executor,
  order: typeof orders.$inferSelect,
)
```

或者为了降低依赖，也可以只传最小结构：

```ts
export async function applyRechargeRebateOnPaidOrder(
  executor: Executor,
  order: {
    id: number
    orderNo: string
    userId: number
    orderType: string
    amountFen: number
  },
)
```

推荐流程：

```text
1. 如果 order.orderType 不是 credit_recharge，直接 return skipped。
2. 查询 invitation_rebate_records 是否已有该 orderId。
3. 如果已有，直接 return skipped。
4. 查询充值用户 users.id / users.invitedByUserId。
5. 如果 invitedByUserId 为空，直接 return skipped。
6. 查询邀请人 users.id / users.status。
7. 如果邀请人不存在或不是 active，直接 return skipped。
8. 计算 rebateAmountFen 和 rebateCredits。
9. 如果 rebateCredits <= 0，直接 return skipped。
10. 调用 applyWalletChange 给邀请人入账。
11. 插入 invitation_rebate_records，保存订单、金额、比例、credits、ledgerId。
12. return applied。
```

伪代码：

```ts
export async function applyRechargeRebateOnPaidOrder(
  executor: Executor,
  order: typeof orders.$inferSelect,
) {
  if (order.orderType !== "credit_recharge") {
    return { applied: false, reason: "unsupported_order_type" as const }
  }

  const [existing] = await executor
    .select({ id: invitationRebateRecords.id })
    .from(invitationRebateRecords)
    .where(eq(invitationRebateRecords.orderId, order.id))
    .limit(1)

  if (existing) {
    return { applied: false, reason: "already_rewarded" as const }
  }

  const [invitee] = await executor
    .select({
      id: users.id,
      invitedByUserId: users.invitedByUserId,
    })
    .from(users)
    .where(eq(users.id, order.userId))
    .limit(1)

  if (!invitee?.invitedByUserId) {
    return { applied: false, reason: "no_inviter" as const }
  }

  const [inviter] = await executor
    .select({
      id: users.id,
      status: users.status,
    })
    .from(users)
    .where(eq(users.id, invitee.invitedByUserId))
    .limit(1)

  if (!inviter || inviter.status !== "active") {
    return { applied: false, reason: "inviter_inactive" as const }
  }

  const { rebateAmountFen, rebateCredits } = calculateRechargeRebate({
    amountFen: order.amountFen,
    rateBps: INVITER_RECHARGE_REBATE_RATE_BPS,
    creditUnitPriceFen: CREDIT_UNIT_PRICE_FEN,
  })

  if (rebateCredits <= 0) {
    return { applied: false, reason: "zero_rebate" as const }
  }

  const ledger = await applyWalletChange(executor, {
    userId: inviter.id,
    changeType: "inviter_recharge_rebate",
    direction: "in",
    credits: rebateCredits,
    relatedOrderId: order.id,
    remark: `被邀请用户订单 ${order.orderNo} 实付金额 20% 返点`,
  })

  await executor.insert(invitationRebateRecords).values({
    recordNo: createInvitationRebateRecordNo(),
    orderId: order.id,
    orderNo: order.orderNo,
    inviterUserId: inviter.id,
    inviteeUserId: invitee.id,
    baseAmountFen: order.amountFen,
    rebateRateBps: INVITER_RECHARGE_REBATE_RATE_BPS,
    rebateAmountFen,
    creditUnitPriceFen: CREDIT_UNIT_PRICE_FEN,
    rebateCredits,
    ledgerId: ledger.ledgerId,
    status: "rewarded",
    createdAt: nowIso(),
  })

  return {
    applied: true,
    inviterUserId: inviter.id,
    inviteeUserId: invitee.id,
    rebateAmountFen,
    rebateCredits,
    ledgerId: ledger.ledgerId,
  }
}
```

### 8.2 为什么查重放在入账前

如果记录已存在，说明该订单已经发过返点，直接跳过。

入账和写记录必须在同一个事务里。不能先入账、事务外写记录；否则记录写入失败时无法阻止重复入账。

### 8.3 是否需要锁邀请人钱包

不需要额外手写锁。`applyWalletChange` 内部已经：

1. `ensureWallet`
2. `select wallets ... for update`
3. 更新余额
4. 写 `credit_ledger`

因此多个返点同时进来时，邀请人的钱包余额仍然按顺序更新。

## 9. 支付履约接入

文件：

```text
src/server/services/payment-service.ts
```

当前充值订单履约逻辑：

```ts
await applyWalletChange(executor, {
  userId: input.order.userId,
  changeType: "recharge",
  direction: "in",
  credits: input.order.credits + input.order.bonusCredits,
  relatedOrderId: input.order.id,
  remark: `订单 ${input.order.orderNo} 充值到账`,
})
```

需要在这段后面接入返点：

```ts
await applyRechargeRebateOnPaidOrder(executor, input.order)
```

完整结构：

```text
if vip_upgrade:
  发会员权益
  发会员赠送 credits
  return

普通充值:
  给充值用户发 credits
  给邀请人发实付金额 20% 返点
```

注意：

- 第一版不要在 `vip_upgrade` 分支里调用返点。
- 不要把返点放到支付回调 route 里，因为管理员人工补单也需要返点。
- 统一放在 `fulfillPaidOrder`，所有支付成功入口都能复用。

## 10. 老用户邀请码奖励补齐

把默认邀请人奖励从 8 改为 24 后，需要考虑已经存在的用户邀请码。

推荐 SQL：

```sql
UPDATE `invitation_codes`
SET
  `inviter_reward_credits` = 24,
  `updated_at` = CURRENT_TIMESTAMP(3)
WHERE
  `owner_user_id` IS NOT NULL
  AND `name` = '用户邀请码'
  AND `inviter_reward_credits` = 8;
```

这个条件的含义：

- `owner_user_id IS NOT NULL`：只改用户自己的邀请码，不改渠道码。
- `name = '用户邀请码'`：只改系统自动生成的用户码。
- `inviter_reward_credits = 8`：只改旧默认值，不覆盖后台手动调过的值。

不建议执行：

```sql
UPDATE invitation_codes SET inviter_reward_credits = 24;
```

因为这会覆盖所有渠道活动码和后台自定义配置。

## 11. 后台和用户侧展示

第一版可以不做新页面，也能保证业务生效。

但建议后续补充以下展示能力，方便查账：

### 11.1 用户邀请页

文件：

```text
app/dashboard/invitation/page.tsx
app/api/me/invitation/route.ts
```

建议增加：

- 已获得注册邀请奖励。
- 已获得充值返点 credits。
- 最近返点记录。

当前 `getUserInvitationSummary` 只统计 `invitation_records.inviterRewardCredits`，后续如果要展示返点，需要把统计扩展为：

```text
注册邀请奖励 = sum(invitation_records.inviter_reward_credits)
充值返点奖励 = sum(invitation_rebate_records.rebate_credits)
总邀请收益 = 注册邀请奖励 + 充值返点奖励
```

### 11.2 管理后台

可以新增或扩展后台记录接口：

```text
app/api/admin/invitation-rebate-records/route.ts
```

筛选项：

- 邀请人邮箱。
- 被邀请人邮箱。
- 订单号。
- 时间范围。

列表字段：

- 订单号。
- 邀请人邮箱。
- 被邀请人邮箱。
- 实付金额。
- 返点比例。
- 返点金额。
- 返点 credits。
- 钱包流水 ID。
- 创建时间。

如果为了快速上线，后台页面可以先不做，只要数据库记录完整，后续可以再补。

## 12. 快速推进顺序

### Step 1：明确常量

改动文件：

```text
src/server/config/business.ts
```

操作：

1. `DEFAULT_INVITER_REWARD_CREDITS` 改成 24。
2. 新增 `INVITER_RECHARGE_REBATE_RATE_BPS = 2000`。

完成标准：

- 新创建的邀请码默认邀请人奖励为 24。
- 返点比例只在一个地方配置。

### Step 2：加返点记录表

改动文件：

```text
src/server/db/schema.ts
drizzle/0001_init.sql
```

操作：

1. 新增 `invitationRebateRecords` Drizzle 表。
2. 初始化 SQL 新增 `invitation_rebate_records`。
3. 给 `order_id` 加唯一索引。

完成标准：

- Drizzle 能 import 新表。
- 初始化 SQL 可重复执行。
- 数据库层能阻止同一订单重复返点。

### Step 3：加记录号

改动文件：

```text
src/server/utils/id.ts
```

操作：

1. 新增 `createInvitationRebateRecordNo()`。
2. 使用 `IRB` 前缀。

完成标准：

- 返点记录有独立可查的业务编号。

### Step 4：写返点服务

改动文件：

```text
src/server/services/invitation-service.ts
```

操作：

1. import `orders`、`invitationRebateRecords`。
2. import `CREDIT_UNIT_PRICE_FEN`、`INVITER_RECHARGE_REBATE_RATE_BPS`。
3. import `createInvitationRebateRecordNo`。
4. 新增 `calculateRechargeRebate`。
5. 新增 `applyRechargeRebateOnPaidOrder`。

完成标准：

- 没有邀请人时不发返点。
- 邀请人非 active 时不发返点。
- 非充值订单不发返点。
- 同一订单已有返点记录时不重复发。
- 有效订单能给邀请人入账并写记录。

### Step 5：接入支付履约

改动文件：

```text
src/server/services/payment-service.ts
```

操作：

1. import `applyRechargeRebateOnPaidOrder`。
2. 在普通充值 `applyWalletChange(changeType = "recharge")` 后调用。
3. 不在微信回调 route 里写返点逻辑。
4. 不在管理员补单 route 里写重复逻辑。

完成标准：

- 微信支付回调成功会触发返点。
- 微信 v2 支付回调成功会触发返点。
- 管理员人工补单成功也会触发返点。
- 已支付订单重复处理不会重复返点。

### Step 6：老用户邀请码补齐

改动位置：

```text
drizzle/0001_init.sql
```

或单独运维 SQL。

推荐先放在上线执行说明里，不强行塞进初始化脚本。原因是它属于数据修正，不是建表。

执行 SQL：

```sql
UPDATE `invitation_codes`
SET
  `inviter_reward_credits` = 24,
  `updated_at` = CURRENT_TIMESTAMP(3)
WHERE
  `owner_user_id` IS NOT NULL
  AND `name` = '用户邀请码'
  AND `inviter_reward_credits` = 8;
```

完成标准：

- 已生成过用户邀请码的老用户，后续邀请新人也给 24。
- 渠道码和自定义码不被误改。
- 即使尚未执行补齐 SQL，系统用户邀请码在下一次被使用注册时也会先从旧默认 8 自动升级到 24。

### Step 7：文档和 checklist 更新

改动文件：

```text
docs/invite-and-redemption-code-checklist.md
docs/invite-and-redemption-code-implementation-guide.md
```

操作：

1. 加入邀请注册奖励 24 的规则。
2. 加入充值返点 20% 实付金额的规则。
3. 加入 `invitation_rebate_records` 表。
4. 加入支付履约接入检查项。
5. 加入防重复返点验收项。

完成标准：

- 后续实现时可以按 checklist 打勾。
- 文档不会再写“邀请人默认奖励仍等于注册赠送”。

## 13. 代码层验收点

实现完成后，代码层至少检查这些点：

- `DEFAULT_INVITER_REWARD_CREDITS` 是 24。
- `INVITER_RECHARGE_REBATE_RATE_BPS` 是 2000。
- `invitation_rebate_records.order_id` 有唯一索引。
- `applyRechargeRebateOnPaidOrder` 只在 `credit_recharge` 订单生效。
- 返点基数使用 `order.amountFen`。
- 返点计算不使用浮点金额。
- 返点 credits 使用 `CREDIT_UNIT_PRICE_FEN` 折算。
- 返点入账 `changeType = inviter_recharge_rebate`。
- 返点钱包流水写入 `relatedOrderId`。
- 返点记录保存 `ledgerId`。
- `fulfillPaidOrder` 的普通充值分支调用返点服务。
- `vip_upgrade` 分支没有误触发充值返点。
- 微信 v3 回调和微信 v2 回调都仍然只调用 `fulfillPaidOrder`。
- 管理员人工补单仍然只调用 `fulfillPaidOrder`，不写重复逻辑。

## 14. 功能验收点

### 14.1 邀请注册奖励

准备：

1. 用户 A 有自己的邀请码。
2. 用户 B 使用 A 的邀请码注册。

期望：

- B 注册成功。
- A 获得 24 credits。
- `credit_ledger` 有 A 的 `inviter_reward` 入账。
- `invitation_records.inviterRewardCredits = 24`。
- B 的注册赠送和被邀请奖励不受影响。

### 14.2 被邀请人充值返点

准备：

1. 用户 B 是通过用户 A 邀请注册的。
2. 用户 B 创建一笔充值订单。
3. 订单实付金额是 19.90 元，即 `amountFen = 1990`。
4. 当前 `CREDIT_UNIT_PRICE_FEN = 10`。

期望：

- B 正常获得充值 credits 和赠送 credits。
- A 获得返点 credits：`floor(floor(1990 * 2000 / 10000) / 10) = 39`。
- `credit_ledger` 有 A 的 `inviter_recharge_rebate` 入账。
- `credit_ledger.relatedOrderId` 指向 B 的充值订单。
- `invitation_rebate_records` 有该订单记录。
- `invitation_rebate_records.baseAmountFen = 1990`。
- `invitation_rebate_records.rebateRateBps = 2000`。
- `invitation_rebate_records.rebateAmountFen = 398`。
- `invitation_rebate_records.rebateCredits = 39`。

### 14.3 非邀请用户充值

准备：

1. 用户 C 不是被邀请注册的。
2. 用户 C 完成充值。

期望：

- C 正常获得充值 credits。
- 不产生 `invitation_rebate_records`。
- 不产生 `inviter_recharge_rebate` 钱包流水。

### 14.4 重复支付回调

准备：

1. 用户 B 的充值订单已经支付成功。
2. 再次触发同一个订单的支付回调处理。

期望：

- 订单处理返回 already processed。
- A 的返点不会增加第二次。
- `invitation_rebate_records` 仍然只有一条该订单记录。

### 14.5 管理员人工补单

准备：

1. 用户 B 的订单是 pending。
2. 管理员点击人工补单。

期望：

- 订单变 paid。
- B 获得充值 credits。
- 如果 B 有邀请人，A 获得返点。
- 再次点击人工补单不会重复返点。

## 15. 风险和处理方式

| 风险 | 可能后果 | 处理方式 |
| --- | --- | --- |
| 按到账 credits 计算返点 | 套餐赠送也参与返点，成本失控 | 明确用 `orders.amountFen` |
| 使用浮点金额计算 | 小数误差导致多发或少发 | 全程用 fen 整数计算 |
| 只靠支付回调防重 | 未来入口变多后可能重复发 | `invitation_rebate_records.order_id` 唯一 |
| 返点失败但订单已 paid | 用户充值到账和邀请返点不一致 | 返点放在 `fulfillPaidOrder` 同一事务 |
| 老用户邀请码仍是 8 | 用户邀请新人后没有按新规则给 24 | 执行安全补齐 SQL |
| 全量更新邀请码奖励 | 覆盖渠道活动配置 | 只更新用户码、名称为用户邀请码、旧值为 8 的记录 |
| 会员订单是否返点不清楚 | 运营成本口径不一致 | 第一版只处理 `credit_recharge` |

## 16. 推荐提交拆分

如果要快速但稳地推进，建议分三次提交：

### Commit 1：数据和常量

内容：

- 默认邀请人注册奖励改 24。
- 新增返点比例常量。
- 新增返点记录表。
- 新增返点记录号。

验证：

- TypeScript 能识别新表和新常量。
- SQL 无明显语法问题。

### Commit 2：服务和支付履约

内容：

- 新增 `applyRechargeRebateOnPaidOrder`。
- 普通充值支付成功后调用返点服务。
- 返点钱包流水和记录写在同一个事务里。

验证：

- 类型检查。
- 构建。
- 人工检查支付回调和人工补单都走同一个履约函数。

### Commit 3：文档、checklist、老数据说明

内容：

- 更新 checklist。
- 更新实施手册。
- 写明老用户邀请码补齐 SQL。

验证：

- checklist 覆盖代码层和验收层。

## 17. 最快上线版本

如果目标是最快上线，不做后台返点页面，最小实现只需要这些文件：

| 文件 | 必须改 | 说明 |
| --- | --- | --- |
| `src/server/config/business.ts` | 是 | 24 credits 和 20% 常量 |
| `src/server/db/schema.ts` | 是 | 新增返点记录表 |
| `drizzle/0001_init.sql` | 是 | 新增返点记录表 SQL |
| `src/server/utils/id.ts` | 是 | 新增 `IRB` 记录号 |
| `src/server/services/invitation-service.ts` | 是 | 新增返点服务 |
| `src/server/services/payment-service.ts` | 是 | 支付成功后调用返点 |
| `docs/invite-and-redemption-code-checklist.md` | 建议 | 后续按项验收 |

可以暂缓的文件：

| 文件或能力 | 是否可暂缓 | 原因 |
| --- | --- | --- |
| 用户邀请页返点统计 | 可暂缓 | 账务已经生效，展示可以后补 |
| 后台返点记录列表 | 可暂缓 | 数据表可直接查账，后台 UI 后补 |
| 会员订单返点 | 可暂缓 | 当前口径是充值 |
| 自动执行老数据 SQL | 可暂缓 | 可上线时人工执行一次 |

## 18. 实现完成后的命令

建议执行：

```bash
pnpm exec tsc --noEmit
pnpm build
git diff --check
```

如果当前项目 `pnpm lint` 可用，也执行：

```bash
pnpm lint
```

注意：

- `pnpm db:init` 会操作数据库，不要在没有确认数据库环境时随便执行。
- 如果需要初始化新表，先确认 `.env.local` 连接的是目标环境。

## 19. 最终判定标准

本功能算完成，需要同时满足：

- 邀请人注册奖励默认是 24 credits。
- 老用户系统邀请码能按 24 规则补齐，且不覆盖渠道码。
- 被邀请人充值后，邀请人获得实付金额 20% 对应 credits。
- 返点基数是 `orders.amountFen`，不是到账 credits。
- 返点金额先按 fen 计算，再按 `CREDIT_UNIT_PRICE_FEN` 折算 credits。
- 同一订单重复回调或重复补单不会重复返点。
- 钱包流水和返点记录能互相关联。
- 无邀请人的充值订单不产生返点。
- 邀请人账号异常时不影响被邀请人充值到账。
- 文档和 checklist 能指导后续维护。
