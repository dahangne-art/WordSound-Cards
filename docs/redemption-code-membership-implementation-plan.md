# 兑换码支持会员与组合权益实施方案

日期：2026-04-27

关联现有模块：

- `src/server/services/redemption-code-service.ts`
- `src/server/services/membership-service.ts`
- `src/server/services/wallet-service.ts`
- `src/server/config/business.ts`
- `app/api/redemption-codes/redeem/route.ts`
- `app/api/redemption-codes/records/route.ts`
- `app/api/admin/redemption-codes/route.ts`
- `app/api/admin/redemption-codes/[id]/route.ts`
- `app/api/admin/redemption-records/route.ts`
- `app/dashboard/redemption/page.tsx`
- `app/admin/redemption-codes/page.tsx`

## 1. 目标

把当前“兑换码只能由后台批量生成积分码”的能力升级为可配置的运营权益码。

上线后后台可以配置三种兑换码：

1. 仅兑换积分。
2. 仅兑换会员，也就是当前 18 元 VIP 月卡对应的会员权益。
3. 同一个兑换码同时兑换会员和积分。

用户端仍然只需要输入一个兑换码。兑换成功后，系统自动发放对应权益，并刷新用户积分余额、会员状态和兑换记录。

## 2. 业务口径

### 2.1 18 元会员如何映射

当前项目里的 18 元会员配置在 `src/server/config/business.ts`，来自 `lib/pricing.ts`：

| 配置 | 当前值 | 含义 |
| --- | --- | --- |
| `planCode` | `vip_monthly_1800` | VIP 月卡 |
| `priceFen` | `1800` | 18 元 |
| `tier` | `vip` | 开通 VIP |
| `durationDays` | `30` | 会员 30 天 |
| `VIP_MONTHLY_GIFT_CREDITS` | `200` | 支付购买会员时赠送 200 credits |

兑换码里的“兑换 18 元会员”不应创建支付订单，也不应伪造订单。它应当直接发放同等会员权益：

- `tier = vip`
- `durationDays = 30`
- `sourceType = redemption_code`
- `sourceId = redemption_codes.id`

### 2.2 会员兑换是否自动带 200 credits

建议不要自动带。

原因：

- 用户明确需要三种配置：单独会员、单独积分、会员加积分。
- 如果“兑换会员”自动赠送 200 credits，就无法表达“只送会员，不送积分”。
- 当前 200 credits 是“支付购买 VIP 月卡”的赠送口径，不一定等同于运营兑换码口径。

因此后台配置规则应为：

| 后台选择 | 实际配置 |
| --- | --- |
| 仅积分 | `rewardType = credits`，`rewardCredits > 0`，`rewardVipDays = 0` |
| 仅会员 | `rewardType = vip_days`，`rewardCredits = 0`，`rewardVipDays = 30` |
| 会员 + 积分 | `rewardType = mixed`，`rewardCredits > 0`，`rewardVipDays = 30` |

如果运营希望“18 元会员兑换码等同于购买月卡且附带 200 credits”，就配置为“会员 + 积分”，积分填 `200`。

## 3. 当前代码现状

### 3.1 数据库已经支持组合权益

`redemption_codes` 已经有这些字段：

| 字段 | 当前作用 |
| --- | --- |
| `reward_type` | `credits` / `vip_days` / `mixed` |
| `reward_credits` | 兑换成功后发放的积分数量 |
| `reward_vip_days` | 兑换成功后发放的 VIP 天数 |
| `max_uses` | 兑换码总可用次数，空表示不限 |
| `used_count` | 已成功兑换次数 |
| `per_user_limit` | 单个用户最多兑换次数 |
| `starts_at` | 生效时间 |
| `expires_at` | 过期时间 |
| `status` | `active` / `inactive` |

`redemption_records` 已经有这些审计字段：

| 字段 | 当前作用 |
| --- | --- |
| `record_no` | 兑换流水号，`RDM...` |
| `redemption_code_id` | 被兑换的兑换码 ID |
| `code` | 兑换时的兑换码快照 |
| `user_id` | 兑换用户 |
| `reward_credits` | 实际发放积分快照 |
| `reward_vip_days` | 实际发放 VIP 天数快照 |
| `ledger_id` | 积分账本记录 ID |
| `membership_grant_id` | 会员发放记录 ID |
| `request_id` | 前端请求幂等 ID |
| `client_ip` | 兑换 IP |
| `created_at` | 兑换时间 |

结论：按当前目标，不需要新增兑换码表字段。

### 3.2 后端兑换服务已经有核心能力

`redeemCode()` 当前已经支持：

- 兑换码标准化：`trim + uppercase + 去空白`。
- 事务内锁定兑换码行：防止并发超兑。
- 校验 `status`、`startsAt`、`expiresAt`、`maxUses`。
- 校验用户兑换次数 `perUserLimit`。
- 通过 `requestId` 做同一次请求幂等。
- `credits` 发放走 `applyWalletChange()`。
- `vip_days` 发放走 `grantMembershipBenefit()`。
- `mixed` 同时发放积分和 VIP。
- 写 `redemption_records`。
- 更新 `usedCount`。
- 返回最新钱包和会员状态。

结论：用户兑换主链路大部分已经具备，主要缺口在后台创建和配置入口。

### 3.3 当前后台只暴露了批量积分码

当前 `app/api/admin/redemption-codes/route.ts` 的 `POST` 只接收：

```ts
{
  quantity: number
  rewardCredits: number
}
```

它调用的是 `createCreditRedemptionCodes()`，默认每个码：

- `rewardType = credits`
- `rewardCredits = input.rewardCredits`
- `rewardVipDays = 0`
- `maxUses = 1`
- `perUserLimit = 1`
- `startsAt = null`
- `expiresAt = null`

当前 `app/admin/redemption-codes/page.tsx` 也只提供：

- 生成数量。
- 每个码 credits。
- 生成兑换码。
- 作废兑换码。
- 查看兑换记录。

结论：要让后台配置会员和组合权益，需要改后台 API 和后台页面。

## 4. 推荐最终产品形态

后台页面保留“批量生成”能力，但把表单升级为“批量生成权益兑换码”。

### 4.1 后台表单字段

建议字段如下：

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| 生成数量 | number | `10` | 1 到 500 |
| 权益类型 | select | `仅积分` | `仅积分` / `仅会员` / `会员 + 积分` |
| 每个码 credits | number | `80` | 仅积分、会员+积分时必填 |
| 会员天数 | number | `30` | 仅会员、会员+积分时必填 |
| 总可兑换次数 | number/null | `1` | 每个兑换码最多被成功兑换几次 |
| 每用户限制 | number | `1` | 同一用户最多兑换几次 |
| 生效时间 | datetime-local/null | 空 | 空表示立即生效 |
| 过期时间 | datetime-local/null | 空 | 空表示不过期 |
| 备注/名称 | string | 自动生成 | 可第一版先自动生成 |

第一版为了推进速度，可以只做这些字段：

- 生成数量。
- 权益类型。
- credits。
- 会员天数。
- 总可兑换次数。
- 每用户限制。

有效期和备注可以第二步补，但后端接口建议一次设计好，避免返工。

### 4.2 权益类型与字段联动

后台 UI 应根据权益类型动态启用字段：

| 权益类型 | credits 输入 | 会员天数输入 | 生成时校验 |
| --- | --- | --- | --- |
| 仅积分 | 显示并启用 | 隐藏或禁用 | `rewardCredits > 0` |
| 仅会员 | 隐藏或禁用 | 显示并启用，默认 30 | `rewardVipDays > 0` |
| 会员 + 积分 | 显示并启用 | 显示并启用，默认 30 | 两者都必须大于 0 |

### 4.3 列表展示

兑换码列表建议展示这些列：

| 列 | 示例 |
| --- | --- |
| 兑换码 | `ABCD2345XY` |
| 权益类型 | `仅积分` / `仅会员` / `会员 + 积分` |
| 权益 | `80 credits` / `VIP 30 天` / `VIP 30 天 + 200 credits` |
| 使用次数 | `0 / 1`、`5 / 不限` |
| 每用户限制 | `1` |
| 状态 | `可兑换` / `已作废` / `已用完` / `未生效` / `已过期` |
| 有效期 | `永久` 或具体时间 |
| 创建时间 | 时间 |
| 操作 | 作废、重新启用、编辑 |

第一版如果要最快上线，可以只保留“作废”，编辑和重新启用后补。

## 5. 后端实施方案

### 5.1 新增通用批量创建方法

当前服务里有：

- `createRedemptionCode()`：创建单个通用兑换码。
- `createCreditRedemptionCodes()`：批量创建积分兑换码。

建议新增：

```ts
export async function createRedemptionCodes(input: {
  quantity: number
  rewardType: RedemptionRewardType
  rewardCredits: number
  rewardVipDays: number
  maxUses?: number | null
  perUserLimit: number
  startsAt?: string | null
  expiresAt?: string | null
  adminUserId: number
})
```

它负责批量生成任意权益类型的兑换码。

创建逻辑：

```txt
1. quantity 限制到 1 到 500。
2. rewardType 只允许 credits / vip_days / mixed。
3. 调用 assertRewardConfig 校验权益配置。
4. maxUses 如果传 null，则表示不限；如果传数字，必须 > 0。
5. perUserLimit 必须 > 0。
6. startsAt / expiresAt 如果都有值，需要校验 expiresAt > startsAt。
7. 开启事务。
8. 循环 quantity 次：
   - 调用 createUniqueRedemptionCode(tx) 生成唯一 code。
   - 写 redemption_codes。
   - 查回 created row。
   - push 到 createdCodes。
9. 返回 createdCodes。
```

建议不要删除 `createCreditRedemptionCodes()`，可以让它调用新方法，兼容旧代码：

```ts
export async function createCreditRedemptionCodes(input: {
  quantity: number
  rewardCredits: number
  adminUserId: number
}) {
  return createRedemptionCodes({
    quantity: input.quantity,
    rewardType: "credits",
    rewardCredits: input.rewardCredits,
    rewardVipDays: 0,
    maxUses: 1,
    perUserLimit: 1,
    startsAt: null,
    expiresAt: null,
    adminUserId: input.adminUserId,
  })
}
```

这样改动面小，也保留历史调用。

### 5.2 后台创建 API 改造

文件：`app/api/admin/redemption-codes/route.ts`

把 `createSchema` 从只接收积分改为：

```ts
const createSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(500).default(1),
  rewardType: z.enum(["credits", "vip_days", "mixed"]).default("credits"),
  rewardCredits: z.coerce.number().int().min(0).default(0),
  rewardVipDays: z.coerce.number().int().min(0).default(0),
  maxUses: z.coerce.number().int().positive().nullable().optional(),
  perUserLimit: z.coerce.number().int().positive().default(1),
  startsAt: z.string().trim().nullable().optional(),
  expiresAt: z.string().trim().nullable().optional(),
})
```

然后调用新方法：

```ts
const codes = await createRedemptionCodes({
  quantity: body.quantity,
  rewardType: body.rewardType,
  rewardCredits: body.rewardCredits,
  rewardVipDays: body.rewardVipDays,
  maxUses: body.maxUses ?? 1,
  perUserLimit: body.perUserLimit,
  startsAt: body.startsAt || null,
  expiresAt: body.expiresAt || null,
  adminUserId: admin.id,
})
```

注意：

- 如果后台 UI 第一版不开放 `maxUses`，API 默认 `1`。
- 如果开放“无限次兑换”，前端传 `maxUses: null`。
- `detailJson` 继续写完整 body，方便后台操作审计。

### 5.3 后台更新 API 复用现有能力

文件：`app/api/admin/redemption-codes/[id]/route.ts`

当前 `PUT` 已经支持：

- `status`
- `rewardType`
- `rewardCredits`
- `rewardVipDays`
- `maxUses`
- `perUserLimit`
- `startsAt`
- `expiresAt`

这里不一定要大改。

建议补两个校验：

1. `id` 必须是正整数，否则返回错误。
2. 如果更新 `maxUses`，不能小于当前 `usedCount`，否则会出现“已用 5 次，总次数改成 3 次”的异常状态。

快速上线阶段可以不做编辑功能，只保留 `DELETE` 作废。

### 5.4 用户兑换 API 不需要改协议

文件：`app/api/redemption-codes/redeem/route.ts`

请求仍然是：

```json
{
  "code": "ABCD2345XY",
  "requestId": "uuid"
}
```

响应里当前已经返回：

- `record`
- `wallet`
- `membership`
- `user`

这个协议足够支持积分、会员、组合权益。

### 5.5 兑换服务需要保留的事务边界

`redeemCode()` 的事务不能拆。

必须在同一个事务里完成：

1. 锁定兑换码。
2. 校验可用性。
3. 校验用户使用次数。
4. 发积分。
5. 发会员。
6. 写兑换记录。
7. 更新 `usedCount`。

任何一步失败，整次兑换都应回滚，不能出现：

- 积分到账但会员没到账。
- 会员到账但没写兑换记录。
- 写了兑换记录但 `usedCount` 没更新。
- `usedCount` 更新了但权益没到账。

### 5.6 会员发放逻辑

文件：`src/server/services/membership-service.ts`

继续使用当前 `grantMembershipBenefit()`。

会员兑换时传：

```ts
await grantMembershipBenefit(tx, {
  userId,
  tier: "vip",
  durationDays: rewardVipDays,
  sourceType: "redemption_code",
  sourceId: code.id,
  remark: `兑换码 ${code.code} 赠送 VIP ${rewardVipDays} 天`,
})
```

到期时间规则：

| 用户当前状态 | 兑换 VIP 30 天后的结果 |
| --- | --- |
| 免费用户 | 从当前时间开始加 30 天 |
| VIP 已过期 | 从当前时间开始加 30 天 |
| VIP 未过期 | 从当前到期时间继续顺延 30 天 |
| super 用户 | 不降级为 VIP，保留更高等级，仍按当前逻辑记录发放 |

### 5.7 积分发放逻辑

文件：`src/server/services/wallet-service.ts`

继续使用 `applyWalletChange()`。

积分兑换时传：

```ts
await applyWalletChange(tx, {
  userId,
  changeType: "redemption_code",
  direction: "in",
  credits: rewardCredits,
  remark: `兑换码 ${code.code} 赠送积分`,
})
```

数据口径：

- `availableCredits` 增加。
- `credit_ledger` 写入一条 `redemption_code` 入账记录。
- 不增加 `totalRechargedCredits`。
- 不增加 `totalConsumedCredits`。

## 6. 前端后台实施方案

### 6.1 状态类型扩展

文件：`app/admin/redemption-codes/page.tsx`

当前 `RedemptionCode` 类型已经包含：

```ts
rewardType: "credits" | "vip_days" | "mixed"
rewardCredits: number
rewardVipDays: number
maxUses?: number | null
perUserLimit: number
startsAt?: string | null
expiresAt?: string | null
```

需要新增表单状态：

```ts
const [rewardType, setRewardType] = useState<"credits" | "vip_days" | "mixed">("credits")
const [rewardVipDays, setRewardVipDays] = useState("30")
const [maxUses, setMaxUses] = useState("1")
const [perUserLimit, setPerUserLimit] = useState("1")
const [startsAt, setStartsAt] = useState("")
const [expiresAt, setExpiresAt] = useState("")
```

如果第一版想最快推进，可以暂时不做 `startsAt` 和 `expiresAt`。

### 6.2 权益格式化

当前 `formatReward()` 已经能展示：

- `80 credits`
- `VIP 30 天`
- `80 credits + VIP 30 天`

建议把组合顺序统一成：

```txt
VIP 30 天 + 200 credits
```

这更符合“会员 + 积分”的业务理解。

### 6.3 状态格式化

当前 `formatStatus()` 只判断：

- 非 active：已作废
- 用完：已使用
- 其他：可兑换

建议升级：

```txt
if status !== active -> 已作废
if startsAt > now -> 未生效
if expiresAt <= now -> 已过期
if maxUses != null && usedCount >= maxUses -> 已用完
else -> 可兑换
```

注意：前端展示只是辅助，后端仍然必须做真实校验。

### 6.4 生成按钮提交体

后台点击生成时，根据 `rewardType` 生成 payload：

```ts
const payload = {
  quantity: count,
  rewardType,
  rewardCredits: rewardType === "credits" || rewardType === "mixed" ? credits : 0,
  rewardVipDays: rewardType === "vip_days" || rewardType === "mixed" ? vipDays : 0,
  maxUses: maxUses.trim() ? Number(maxUses) : null,
  perUserLimit: Number(perUserLimit),
  startsAt: startsAt || null,
  expiresAt: expiresAt || null,
}
```

第一版如果不开放无限次，则 `maxUses` 必须填正整数，默认 1。

### 6.5 后台表单文案

建议页面标题不变：

```txt
兑换码管理
```

说明文案改为：

```txt
批量生成积分、会员或组合权益兑换码；作废后用户不能继续兑换，历史记录保留。
```

权益类型选项：

```txt
仅积分
仅会员（VIP 月卡）
会员 + 积分
```

会员天数字段说明：

```txt
当前 18 元 VIP 月卡为 30 天。需要兑换同等会员时填 30。
```

积分字段说明：

```txt
如果需要复刻 18 元会员购买赠送的 200 credits，请选择“会员 + 积分”，并填 200。
```

## 7. 用户端实施方案

用户端页面 `app/dashboard/redemption/page.tsx` 不需要大改。

建议只做三件小调整：

1. 成功提示支持会员和组合权益。
2. 记录列表权益展示顺序统一。
3. 兑换成功后继续调用 `refresh()`，确保会员状态立即刷新。

当前页面已经做了：

- 输入兑换码。
- 提交 `requestId`。
- 兑换成功提示。
- 刷新用户资料。
- 刷新兑换记录。
- 展示兑换记录。

因此用户端是低风险改动。

## 8. API 设计

### 8.1 后台创建兑换码

路径：

```txt
POST /api/admin/redemption-codes
```

请求：

```json
{
  "quantity": 10,
  "rewardType": "mixed",
  "rewardCredits": 200,
  "rewardVipDays": 30,
  "maxUses": 1,
  "perUserLimit": 1,
  "startsAt": null,
  "expiresAt": null
}
```

响应：

```json
{
  "codes": [
    {
      "id": 1,
      "code": "ABCD2345XY",
      "name": "VIP 30 天 + 200 credits 兑换码",
      "status": "active",
      "rewardType": "mixed",
      "rewardCredits": 200,
      "rewardVipDays": 30,
      "maxUses": 1,
      "usedCount": 0,
      "perUserLimit": 1,
      "startsAt": null,
      "expiresAt": null
    }
  ]
}
```

### 8.2 用户兑换

路径：

```txt
POST /api/redemption-codes/redeem
```

请求：

```json
{
  "code": "ABCD2345XY",
  "requestId": "9a1f73ac-7f91-4f2c-9d9f-7e9e4e9a3c1a"
}
```

响应示例：仅会员

```json
{
  "record": {
    "code": "ABCD2345XY",
    "rewardCredits": 0,
    "rewardVipDays": 30
  },
  "membership": {
    "vipTier": "vip",
    "vipExpireAt": "2026-05-27 12:00:00.000",
    "isVipActive": true
  }
}
```

响应示例：会员 + 积分

```json
{
  "record": {
    "code": "ABCD2345XY",
    "rewardCredits": 200,
    "rewardVipDays": 30
  },
  "wallet": {
    "availableCredits": 280
  },
  "membership": {
    "vipTier": "vip",
    "vipExpireAt": "2026-05-27 12:00:00.000",
    "isVipActive": true
  }
}
```

## 9. 错误规则

### 9.1 后台创建错误

| 场景 | 错误文案 |
| --- | --- |
| 数量为空或小于 1 | 请填写要生成的兑换码数量 |
| 数量大于 500 | 单次最多生成 500 个兑换码 |
| 仅积分但 credits <= 0 | credits 兑换码必须配置赠送积分 |
| 仅会员但会员天数 <= 0 | VIP 兑换码必须配置 VIP 天数 |
| 会员 + 积分但任一权益 <= 0 | 组合兑换码必须同时配置 credits 和 VIP 天数 |
| perUserLimit <= 0 | 每用户限制必须大于 0 |
| maxUses <= 0 | 总可兑换次数必须大于 0 |
| expiresAt <= startsAt | 过期时间必须晚于生效时间 |

### 9.2 用户兑换错误

沿用现有文案：

| 场景 | 错误文案 |
| --- | --- |
| code 为空 | 请输入兑换码 |
| code 格式错误 | 兑换码格式不正确 |
| code 不存在 | 兑换码不存在 |
| status 非 active | 兑换码已停用 |
| 未到生效时间 | 兑换码尚未生效 |
| 已过期 | 兑换码已过期 |
| 总次数用完 | 兑换码使用次数已满 |
| 用户次数用完 | 该兑换码已使用 |
| requestId 为空 | 缺少兑换请求编号 |

## 10. 幂等与并发

### 10.1 防重复点击

前端按钮 loading 只能改善体验，不能作为防重依据。

真实防重依赖：

- 前端每次点击生成 `requestId`。
- 数据库唯一索引：`user_id + redemption_code_id + request_id`。
- 后端在事务内先查同 requestId 的兑换记录，存在则直接返回。

### 10.2 防超兑

防超兑依赖：

- 事务内 `SELECT ... FOR UPDATE` 锁定兑换码行。
- 在锁内检查 `usedCount < maxUses`。
- 成功写记录后再 `usedCount + 1`。

不能把 `usedCount` 判断和更新放在事务外。

### 10.3 用户次数限制

`perUserLimit` 通过统计 `redemption_records` 实现。

逻辑：

```txt
count(redemption_records where userId = 当前用户 and redemptionCodeId = 当前兑换码)
```

如果 count 大于等于 `perUserLimit`，拒绝兑换。

## 11. 审计口径

每次兑换成功至少留下三类记录中的一种或多种：

| 权益 | 记录 |
| --- | --- |
| 积分 | `credit_ledger` + `redemption_records.ledger_id` |
| 会员 | `membership_grants` + `redemption_records.membership_grant_id` |
| 组合 | 两者都写 |

`redemption_records` 保存权益快照，后续即使后台改兑换码配置，也不影响历史记录。

后台创建、修改、作废兑换码继续写 `admin_actions`：

- `redemption_code_create`
- `redemption_code_update`
- `redemption_code_void`

## 12. 快速推进路线

### 12.1 第一步：后端批量创建通用化

目标：不动用户端，先让 API 能创建三种兑换码。

改动：

1. 在 `redemption-code-service.ts` 新增 `createRedemptionCodes()`。
2. 保留 `createCreditRedemptionCodes()`，内部改为调用新方法。
3. 修改 `app/api/admin/redemption-codes/route.ts` 的 `createSchema`。
4. 修改 `POST` 调用新方法。

验收：

1. 创建仅积分码。
2. 创建仅会员码：`rewardType = vip_days`，`rewardVipDays = 30`。
3. 创建组合码：`rewardType = mixed`，`rewardVipDays = 30`，`rewardCredits = 200`。
4. 老的积分码创建不受影响。

### 12.2 第二步：后台页面表单升级

目标：让管理员无需手写接口，能在页面上配置。

改动：

1. 增加权益类型选择。
2. 增加会员天数输入。
3. 增加总可兑换次数输入。
4. 增加每用户限制输入。
5. 根据权益类型做前端校验。
6. 提交完整 payload。
7. 列表增加权益类型、每用户限制、有效期展示。

验收：

1. 页面可以生成积分码。
2. 页面可以生成 VIP 30 天兑换码。
3. 页面可以生成 VIP 30 天 + 200 credits 兑换码。
4. 生成后能复制本次兑换码。
5. 列表显示权益正确。

### 12.3 第三步：用户端体验确认

目标：用户兑换三种码都能看到准确反馈。

改动：

1. 调整 `formatReward()` 顺序和文案。
2. 确认兑换成功后 `refresh()` 仍执行。
3. 确认兑换记录显示会员天数和积分。

验收：

1. 仅积分：余额增加，会员状态不变。
2. 仅会员：会员状态变为 VIP，余额不变。
3. 组合：余额增加，会员状态变为 VIP。
4. 兑换记录展示准确。

### 12.4 第四步：补编辑能力

目标：运营能在创建后调整未使用或未过期的码。

建议放在第二批，不阻塞快速上线。

可做能力：

1. 修改名称/描述。
2. 修改状态：启用/停用。
3. 修改有效期。
4. 修改 `maxUses`，但不能小于 `usedCount`。
5. 修改 `perUserLimit`。

不建议第一版支持修改已创建兑换码的权益金额和会员天数，因为容易引起运营审计争议。如果确实要支持，必须明确历史记录按兑换时快照保存。

## 13. 实现顺序建议

推荐按这个顺序写代码：

1. 服务层：新增 `createRedemptionCodes()`。
2. API：后台创建接口接收三种权益配置。
3. 后台 UI：表单能生成三种码。
4. 后台列表：展示权益类型和限制字段。
5. 用户 UI：确认文案展示。
6. 手动验收：创建三种码并分别兑换。
7. 运行 `pnpm lint`。
8. 运行 `pnpm build`。

不要先重构页面结构，也不要先做复杂编辑弹窗。先让“三种码能创建、能兑换、能查账”跑通。

## 14. 验收用例

### 14.1 仅积分兑换码

配置：

```json
{
  "rewardType": "credits",
  "rewardCredits": 80,
  "rewardVipDays": 0,
  "maxUses": 1,
  "perUserLimit": 1
}
```

预期：

- 用户兑换成功。
- `wallet.availableCredits + 80`。
- `credit_ledger.changeType = redemption_code`。
- `redemption_records.rewardCredits = 80`。
- `redemption_records.rewardVipDays = 0`。
- `redemption_records.ledgerId` 非空。
- `redemption_records.membershipGrantId` 为空。
- `redemption_codes.usedCount + 1`。

### 14.2 仅会员兑换码

配置：

```json
{
  "rewardType": "vip_days",
  "rewardCredits": 0,
  "rewardVipDays": 30,
  "maxUses": 1,
  "perUserLimit": 1
}
```

预期：

- 用户兑换成功。
- 用户 `vipTier = vip`。
- 免费或过期用户从当前时间增加 30 天。
- 未过期 VIP 从原到期时间顺延 30 天。
- `membership_grants.sourceType = redemption_code`。
- `membership_grants.durationDays = 30`。
- `redemption_records.rewardCredits = 0`。
- `redemption_records.rewardVipDays = 30`。
- `redemption_records.ledgerId` 为空。
- `redemption_records.membershipGrantId` 非空。
- `redemption_codes.usedCount + 1`。

### 14.3 会员 + 积分兑换码

配置：

```json
{
  "rewardType": "mixed",
  "rewardCredits": 200,
  "rewardVipDays": 30,
  "maxUses": 1,
  "perUserLimit": 1
}
```

预期：

- 用户兑换成功。
- 钱包增加 200 credits。
- 会员增加 30 天。
- `credit_ledger` 有积分入账。
- `membership_grants` 有会员发放记录。
- `redemption_records.ledgerId` 非空。
- `redemption_records.membershipGrantId` 非空。
- `redemption_records` 保存两个权益快照。

### 14.4 重复兑换

步骤：

1. 同一用户兑换同一个 `perUserLimit = 1` 的兑换码。
2. 再次输入同一个码兑换。

预期：

- 第二次失败。
- 文案：`该兑换码已使用`。
- 不重复加积分。
- 不重复加会员。
- `usedCount` 不增加。

### 14.5 同 requestId 重试

步骤：

1. 用同一个 `requestId` 提交同一个兑换码两次。

预期：

- 第二次返回第一次的兑换记录。
- 不重复加积分。
- 不重复加会员。
- `usedCount` 只增加一次。

### 14.6 总次数限制

配置：

```json
{
  "rewardType": "vip_days",
  "rewardVipDays": 30,
  "maxUses": 1,
  "perUserLimit": 1
}
```

步骤：

1. 用户 A 成功兑换。
2. 用户 B 再兑换同一个码。

预期：

- 用户 B 失败。
- 文案：`兑换码使用次数已满`。

### 14.7 停用兑换码

步骤：

1. 后台作废兑换码。
2. 用户尝试兑换。

预期：

- 兑换失败。
- 文案：`兑换码已停用`。
- 历史兑换记录仍然能查询。

### 14.8 事务回滚

模拟一种失败：

- 创建 `mixed` 兑换码。
- 让会员发放环节抛错。

预期：

- 积分也不应到账。
- 不写兑换记录。
- `usedCount` 不增加。

## 15. 数据库检查 SQL

上线或联调时可以用下面 SQL 查状态。

### 15.1 查看兑换码

```sql
SELECT
  id,
  code,
  status,
  reward_type,
  reward_credits,
  reward_vip_days,
  max_uses,
  used_count,
  per_user_limit,
  starts_at,
  expires_at,
  created_at
FROM redemption_codes
ORDER BY id DESC
LIMIT 20;
```

### 15.2 查看兑换记录

```sql
SELECT
  id,
  record_no,
  redemption_code_id,
  code,
  user_id,
  reward_credits,
  reward_vip_days,
  ledger_id,
  membership_grant_id,
  request_id,
  created_at
FROM redemption_records
ORDER BY id DESC
LIMIT 20;
```

### 15.3 查看会员发放记录

```sql
SELECT
  id,
  grant_no,
  user_id,
  source_type,
  source_id,
  duration_days,
  tier_before,
  tier_after,
  expire_at_before,
  expire_at_after,
  remark,
  created_at
FROM membership_grants
WHERE source_type = 'redemption_code'
ORDER BY id DESC
LIMIT 20;
```

### 15.4 查看积分账本

```sql
SELECT
  id,
  ledger_no,
  user_id,
  change_type,
  direction,
  credits,
  balance_before,
  balance_after,
  remark,
  created_at
FROM credit_ledger
WHERE change_type = 'redemption_code'
ORDER BY id DESC
LIMIT 20;
```

## 16. 风险与规避

### 16.1 风险：后台配置混乱

如果后台同时显示所有字段，运营可能在“仅会员”时误填 credits。

规避：

- 根据权益类型隐藏或禁用无关字段。
- 提交前按权益类型重算 payload。
- 后端再次校验，不信任前端。

### 16.2 风险：会员和积分口径混在一起

如果默认把 VIP 月卡的 200 credits 自动带入会员兑换，后续很难解释“仅会员”和“会员+积分”的区别。

规避：

- 会员兑换只发会员天数。
- 要送积分必须显式配置 `rewardCredits`。

### 16.3 风险：并发超兑

多个用户同时兑换同一个 `maxUses = 1` 的码，可能超发。

规避：

- 保留 `FOR UPDATE`。
- 检查和更新 `usedCount` 必须在同一事务里。

### 16.4 风险：部分发放

组合权益一半成功一半失败，会造成账务不一致。

规避：

- 积分发放、会员发放、兑换记录、`usedCount` 必须同事务。

### 16.5 风险：历史记录被后台修改影响

如果兑换码权益后续被编辑，历史兑换记录不能跟着变。

规避：

- `redemption_records.rewardCredits` 和 `redemption_records.rewardVipDays` 保存兑换时快照。
- 后台列表看当前配置，记录列表看历史快照。

## 17. 最小代码改动清单

必须改：

1. `src/server/services/redemption-code-service.ts`
   - 新增通用批量创建方法。
   - 保留旧积分批量方法兼容调用。

2. `app/api/admin/redemption-codes/route.ts`
   - 创建 schema 支持 `rewardType`、`rewardVipDays`、`maxUses`、`perUserLimit`、有效期。
   - 调用通用批量创建方法。

3. `app/admin/redemption-codes/page.tsx`
   - 后台表单增加权益类型、会员天数、次数限制。
   - 提交完整 payload。
   - 列表展示权益类型和限制。

建议改：

4. `app/dashboard/redemption/page.tsx`
   - 统一权益展示顺序。
   - 确认会员兑换成功文案清晰。

5. `docs/invite-and-redemption-code-checklist.md`
   - 如果需要维护验收清单，把本次新增后台配置项补进去。

不需要改：

1. `redemption_codes` 表结构。
2. `redemption_records` 表结构。
3. 用户兑换 API 请求体。
4. 支付订单流程。
5. 微信支付回调流程。

## 18. 推荐提交拆分

如果希望改动可 review，建议拆成两个提交。

### 提交 1：后台 API 支持三种权益码

范围：

- `src/server/services/redemption-code-service.ts`
- `app/api/admin/redemption-codes/route.ts`

验证：

- 通过接口创建三种兑换码。
- 用户可兑换三种兑换码。

### 提交 2：后台页面开放配置

范围：

- `app/admin/redemption-codes/page.tsx`
- 可选：`app/dashboard/redemption/page.tsx`

验证：

- 管理员在页面生成三种兑换码。
- 用户页面兑换展示正确。

如果时间非常紧，可以一个提交完成，但实现顺序仍按“服务层 -> API -> 后台 UI -> 验收”推进。

## 19. 最终完成标准

功能完成必须同时满足：

1. 后台能生成仅积分兑换码。
2. 后台能生成 VIP 30 天兑换码。
3. 后台能生成 VIP 30 天 + 自定义 credits 兑换码。
4. 用户兑换仅积分码后，只增加积分。
5. 用户兑换仅会员码后，只增加会员天数。
6. 用户兑换组合码后，同时增加积分和会员天数。
7. 重复点击不会重复到账。
8. 超过 `perUserLimit` 不能继续兑换。
9. 超过 `maxUses` 不能继续兑换。
10. 作废后不能继续兑换。
11. 兑换记录能看到实际发放的积分和会员天数。
12. 积分发放能追到 `credit_ledger`。
13. 会员发放能追到 `membership_grants`。
14. `pnpm lint` 通过。
15. `pnpm build` 通过。

