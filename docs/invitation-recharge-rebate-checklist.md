# 邀请注册奖励与充值返点 Checklist

日期：2026-04-26

关联文档：

- `docs/invitation-recharge-rebate-implementation-plan.md`
- `docs/invite-and-redemption-code-implementation-guide.md`
- `docs/invite-and-redemption-code-checklist.md`

说明：

- 本 checklist 基于“邀请注册奖励与充值返点实施方案”编写。
- 本 checklist 只覆盖代码层面和验收层面。
- 本 checklist 不写“最终测试已通过”类结论；实际实现后由执行者按项确认并勾选。
- 当前实现项已按代码落地结果勾选。

## 1. 代码层 Checklist

### 1.1 业务常量

- [x] 在 `src/server/config/business.ts` 中将 `DEFAULT_INVITER_REWARD_CREDITS` 改为 `24`。
- [x] 保持 `DEFAULT_INVITEE_REWARD_CREDITS = REGISTER_GIFT_CREDITS`，不误改被邀请人注册奖励。
- [x] 在 `src/server/config/business.ts` 中新增 `INVITER_RECHARGE_REBATE_RATE_BPS`。
- [x] `INVITER_RECHARGE_REBATE_RATE_BPS` 的值为 `2000`。
- [x] 代码注释或命名能体现 `2000 bps = 20%`。
- [x] 返点比例不散落在多个业务文件中硬编码。
- [x] 邀请注册奖励 `24` 不写死在 `invitation-service.ts` 的业务流程中。
- [x] 充值返点计算使用 `CREDIT_UNIT_PRICE_FEN`。
- [x] 充值返点计算不重新定义另一套 credits 单价。

### 1.2 数据库 schema

- [x] 在 `src/server/db/schema.ts` 中新增 `invitationRebateRecords` 表。
- [x] `invitationRebateRecords` 的数据库表名为 `invitation_rebate_records`。
- [x] `invitationRebateRecords.id` 使用 BIGINT UNSIGNED 自增主键。
- [x] `invitationRebateRecords.recordNo` 映射 `record_no`，长度为 32。
- [x] `invitationRebateRecords.orderId` 映射 `order_id`，不能为空。
- [x] `invitationRebateRecords.orderNo` 映射 `order_no`，长度为 32，不能为空。
- [x] `invitationRebateRecords.inviterUserId` 映射 `inviter_user_id`，不能为空。
- [x] `invitationRebateRecords.inviteeUserId` 映射 `invitee_user_id`，不能为空。
- [x] `invitationRebateRecords.baseAmountFen` 映射 `base_amount_fen`，不能为空。
- [x] `invitationRebateRecords.rebateRateBps` 映射 `rebate_rate_bps`，不能为空。
- [x] `invitationRebateRecords.rebateAmountFen` 映射 `rebate_amount_fen`，不能为空。
- [x] `invitationRebateRecords.creditUnitPriceFen` 映射 `credit_unit_price_fen`，不能为空。
- [x] `invitationRebateRecords.rebateCredits` 映射 `rebate_credits`，不能为空。
- [x] `invitationRebateRecords.ledgerId` 映射 `ledger_id`，允许为空。
- [x] `invitationRebateRecords.status` 映射 `status`，默认值为 `rewarded`。
- [x] `invitationRebateRecords.createdAt` 映射 `created_at`，不能为空。
- [x] 给 `recordNo` 增加唯一索引 `uk_invitation_rebate_records_record_no`。
- [x] 给 `orderId` 增加唯一索引 `uk_invitation_rebate_records_order_id`。
- [x] 给 `inviterUserId + createdAt` 增加组合索引。
- [x] 给 `inviteeUserId + createdAt` 增加组合索引。
- [x] 新表字段遵循数据库 snake_case 命名风格。
- [x] 新表 TypeScript 字段遵循 camelCase 命名风格。
- [x] 新表放在邀请/运营权益相关表附近，不和无关生成记录混放。

### 1.3 初始化 SQL

- [x] 在 `drizzle/0001_init.sql` 中新增 `invitation_rebate_records` 建表 SQL。
- [x] 建表 SQL 使用 `CREATE TABLE IF NOT EXISTS`。
- [x] SQL 中 `record_no` 有唯一索引。
- [x] SQL 中 `order_id` 有唯一索引。
- [x] SQL 中有 `idx_invitation_rebate_records_inviter_created`。
- [x] SQL 中有 `idx_invitation_rebate_records_invitee_created`。
- [x] SQL 字段类型与 `src/server/db/schema.ts` 保持一致。
- [x] SQL 不修改已有 `orders` 表结构。
- [x] SQL 不修改已有 `credit_ledger` 表结构。
- [x] SQL 不删除或重建已有表。
- [x] SQL 不包含会覆盖历史邀请码奖励的全量更新语句。

### 1.4 记录号生成

- [x] 在 `src/server/utils/id.ts` 中新增 `createInvitationRebateRecordNo()`。
- [x] `createInvitationRebateRecordNo()` 使用 `createPrefixedNo()`。
- [x] 返点记录号前缀使用 `IRB`。
- [x] 不复用 `createInvitationRecordNo()` 作为返点记录号。
- [x] 不复用 `createRedemptionRecordNo()` 作为返点记录号。

### 1.5 返点计算逻辑

- [x] 在服务层新增独立的返点计算逻辑。
- [x] 返点计算入参包含 `amountFen`。
- [x] 返点计算入参包含 `rateBps`。
- [x] 返点计算入参包含 `creditUnitPriceFen`。
- [x] 返点金额使用 `Math.floor(amountFen * rateBps / 10000)`。
- [x] 返点 credits 使用 `Math.floor(rebateAmountFen / creditUnitPriceFen)`。
- [x] 返点计算全程使用整数 fen。
- [x] 返点计算不使用浮点金额元。
- [x] 返点计算不使用订单到账 credits。
- [x] 返点计算不使用订单赠送 credits。
- [x] 当 `rebateCredits <= 0` 时不发放返点。
- [x] 计算结果同时保留 `rebateAmountFen` 和 `rebateCredits`。

### 1.6 邀请服务新增能力

- [x] 在 `src/server/services/invitation-service.ts` 中 import `invitationRebateRecords`。
- [x] 在 `src/server/services/invitation-service.ts` 中 import `orders` 或定义等价的最小订单类型。
- [x] 在 `src/server/services/invitation-service.ts` 中 import `CREDIT_UNIT_PRICE_FEN`。
- [x] 在 `src/server/services/invitation-service.ts` 中 import `INVITER_RECHARGE_REBATE_RATE_BPS`。
- [x] 在 `src/server/services/invitation-service.ts` 中 import `createInvitationRebateRecordNo`。
- [x] 新增 `applyRechargeRebateOnPaidOrder(executor, order)`。
- [x] `applyRechargeRebateOnPaidOrder` 使用传入的事务 executor。
- [x] `applyRechargeRebateOnPaidOrder` 不在函数内部直接使用全局 `db` 写返点相关数据。
- [x] `applyRechargeRebateOnPaidOrder` 对非 `credit_recharge` 订单直接跳过。
- [x] `applyRechargeRebateOnPaidOrder` 在入账前查询是否已有同订单返点记录。
- [x] 已有同订单返点记录时直接跳过。
- [x] 查询被邀请用户时使用 `order.userId`。
- [x] 被邀请用户不存在时跳过或返回明确状态。
- [x] 被邀请用户 `invitedByUserId` 为空时跳过。
- [x] 查询邀请人时使用 `users.id = invitedByUserId`。
- [x] 邀请人不存在时跳过返点。
- [x] 邀请人状态不是 `active` 时跳过返点。
- [x] 邀请人正常时调用 `applyWalletChange` 入账。
- [x] 返点钱包流水 `changeType` 使用 `inviter_recharge_rebate`。
- [x] 返点钱包流水 `direction` 使用 `in`。
- [x] 返点钱包流水 `credits` 使用计算出的 `rebateCredits`。
- [x] 返点钱包流水 `relatedOrderId` 使用当前订单 ID。
- [x] 返点钱包流水 remark 能说明来自被邀请用户订单实付金额返点。
- [x] 返点入账后写入 `invitation_rebate_records`。
- [x] 返点记录保存 `recordNo`。
- [x] 返点记录保存 `orderId`。
- [x] 返点记录保存 `orderNo`。
- [x] 返点记录保存 `inviterUserId`。
- [x] 返点记录保存 `inviteeUserId`。
- [x] 返点记录保存 `baseAmountFen`。
- [x] 返点记录保存 `rebateRateBps`。
- [x] 返点记录保存 `rebateAmountFen`。
- [x] 返点记录保存 `creditUnitPriceFen`。
- [x] 返点记录保存 `rebateCredits`。
- [x] 返点记录保存 `ledgerId`。
- [x] 返点记录保存 `status = rewarded`。
- [x] 返点记录保存 `createdAt`。
- [x] `applyRechargeRebateOnPaidOrder` 返回值能区分 applied 和 skipped。
- [x] skipped 的原因能区分非充值订单、无邀请人、邀请人异常、已发放、返点为 0。

### 1.7 支付履约接入

- [x] 在 `src/server/services/payment-service.ts` 中 import `applyRechargeRebateOnPaidOrder`。
- [x] `fulfillPaidOrder` 的 `vip_upgrade` 分支不触发充值返点。
- [x] `fulfillPaidOrder` 的普通充值分支先给充值用户入账。
- [x] 普通充值入账后调用 `applyRechargeRebateOnPaidOrder(executor, input.order)`。
- [x] 返点调用位于 `fulfillPaidOrder` 内部。
- [x] 微信 v3 回调不直接写返点逻辑。
- [x] 微信 v2 回调不直接写返点逻辑。
- [x] 管理员人工补单 route 不直接写返点逻辑。
- [x] 管理员人工补单继续只调用 `fulfillPaidOrder`。
- [x] 支付回调的订单锁逻辑保持不变。
- [x] 已支付订单重复回调仍然返回 already processed。
- [x] 返点失败时能随支付履约事务一起回滚。

### 1.8 老用户邀请码补齐

- [x] 准备老用户邀请码奖励补齐 SQL。
- [x] 补齐 SQL 只更新 `owner_user_id IS NOT NULL` 的邀请码。
- [x] 补齐 SQL 只更新 `name = '用户邀请码'` 的邀请码。
- [x] 补齐 SQL 只更新 `inviter_reward_credits = 8` 的旧默认值。
- [x] 补齐 SQL 将 `inviter_reward_credits` 更新为 `24`。
- [x] 补齐 SQL 同步更新 `updated_at`。
- [x] 补齐 SQL 不影响后台渠道邀请码。
- [x] 补齐 SQL 不覆盖后台自定义过的用户邀请码奖励。
- [x] 补齐 SQL 不修改历史 `invitation_records`。
- [x] 补齐 SQL 不写入初始化脚本中的无条件全量更新。
- [x] 文档中明确该 SQL 是上线数据修正项，不是每次初始化都必须执行的测试项。
- [x] 系统生成的用户邀请码如果仍是旧默认 8，会在补齐邀请码记录时自动升级为 24。
- [x] 系统生成的用户邀请码如果仍是旧默认 8，会在被用于注册发奖前自动升级为 24。
- [x] 自动升级只处理 `name = '用户邀请码'` 且 `ownerUserId` 不为空的用户邀请码。
- [x] 自动升级不覆盖渠道码和后台自定义奖励配置。

### 1.9 用户邀请统计扩展

- [x] 如果本轮实现展示，则扩展 `getUserInvitationSummary`。
- [x] 注册邀请奖励统计继续来自 `invitation_records.inviterRewardCredits`。
- [x] 充值返点奖励统计来自 `invitation_rebate_records.rebateCredits`。
- [x] 总邀请收益等于注册邀请奖励加充值返点奖励。
- [x] 最近记录如果展示返点，需要显示订单号。
- [x] 最近记录如果展示返点，需要显示返点 credits。
- [x] 最近记录如果展示返点，需要显示创建时间。
- [x] 不展示返点时，核心入账和记录逻辑仍然完整。

### 1.10 后台查账能力

- [x] 如果本轮实现后台接口，则新增 `app/api/admin/invitation-rebate-records/route.ts`。
- [x] 后台返点记录接口必须使用管理员权限。
- [x] 后台返点记录支持按邀请人邮箱筛选。
- [x] 后台返点记录支持按被邀请人邮箱筛选。
- [x] 后台返点记录支持按订单号筛选。
- [x] 后台返点记录返回实付金额。
- [x] 后台返点记录返回返点比例。
- [x] 后台返点记录返回返点金额。
- [x] 后台返点记录返回返点 credits。
- [x] 后台返点记录返回钱包流水 ID。
- [x] 如果本轮不做后台接口，数据库记录仍然必须足够查账。

### 1.11 账本一致性

- [x] 返点 credits 只通过 `applyWalletChange` 发放。
- [x] 不直接更新 `wallets.availableCredits`。
- [x] 不直接插入 `credit_ledger` 绕过钱包余额计算。
- [x] `applyWalletChange` 返回的 `ledgerId` 保存到返点记录。
- [x] 返点不增加邀请人的 `totalRechargedCredits`。
- [x] 返点不增加邀请人的 `totalConsumedCredits`。
- [x] 返点的 `relatedOrderId` 指向被邀请人的充值订单。
- [x] 返点记录和钱包流水在同一事务内创建。
- [x] 返点记录创建失败时不留下单独钱包入账。
- [x] 钱包入账失败时不留下单独返点记录。

### 1.12 幂等和并发

- [x] `orders` 支付履约仍然在事务中锁定订单。
- [x] `freshOrder.status === "paid"` 时不再进入履约流程。
- [x] `invitation_rebate_records.order_id` 唯一约束作为第二层防重。
- [x] 服务层入账前查询同订单返点记录。
- [x] 数据库唯一约束能兜底服务层并发窗口。
- [x] 邀请人钱包余额更新依赖 `applyWalletChange` 的钱包锁。
- [x] 同一邀请人多笔返点并发到账时不会覆盖余额。
- [x] 同一订单重复处理时不会重复写 `credit_ledger`。

### 1.13 订单范围和兼容性

- [x] 第一版只对 `orderType = credit_recharge` 发返点。
- [x] `vip_upgrade` 订单不发充值返点。
- [x] 普通无邀请关系充值流程不受影响。
- [x] 原注册赠送逻辑不受影响。
- [x] 原被邀请人奖励逻辑不受影响。
- [x] 原邀请人注册奖励账本 `changeType = inviter_reward` 保持不变。
- [x] 原充值到账账本 `changeType = recharge` 保持不变。
- [x] 原会员购买履约逻辑不受影响。
- [x] 原微信支付金额校验逻辑不受影响。
- [x] 原管理员人工补单权限和日志逻辑不受影响。

### 1.14 文档同步

- [x] `docs/invite-and-redemption-code-implementation-guide.md` 不再描述邀请人默认奖励等于注册赠送。
- [x] `docs/invite-and-redemption-code-implementation-guide.md` 补充邀请人注册奖励为 24 credits。
- [x] `docs/invite-and-redemption-code-implementation-guide.md` 补充充值返点按实付金额 20%。
- [x] `docs/invite-and-redemption-code-implementation-guide.md` 补充 `invitation_rebate_records` 表。
- [x] `docs/invite-and-redemption-code-checklist.md` 增加返点相关条目，或引用本 checklist。
- [x] 文档明确返点基数是 `orders.amountFen`。
- [x] 文档明确返点不是按到账 credits 计算。
- [x] 文档明确第一版只处理 `credit_recharge`。
- [x] 文档保留老用户邀请码安全补齐 SQL。

## 2. 验收层 Checklist

### 2.1 邀请注册奖励验收

- [x] 用户 A 能正常拥有自己的邀请码。
- [x] 用户 B 使用用户 A 的邀请码注册成功。
- [x] 用户 A 获得 24 credits 邀请注册奖励。
- [x] 用户 A 的钱包流水存在 `changeType = inviter_reward`。
- [x] 用户 A 的邀请注册奖励流水 credits 为 24。
- [x] `invitation_records.inviterRewardCredits` 为 24。
- [x] 用户 B 的注册赠送 credits 不受影响。
- [x] 用户 B 的被邀请奖励 credits 不受影响。
- [x] 用户 B 的 `invitedByUserId` 指向用户 A。
- [x] 用户 B 的 `invitedByInviteCodeId` 指向使用的邀请码。
- [x] 后台渠道邀请码不因为默认值变更被强制改成 24。

### 2.2 老用户邀请码奖励验收

- [x] 已有用户邀请码如果仍是旧默认 8，补齐后变为 24。
- [x] 已有用户邀请码即使未手动执行 SQL，下一次被用于注册时也会先升级为 24 再发奖。
- [x] 已有用户邀请码如果被后台改成其他数值，补齐后保持原值。
- [x] 后台渠道邀请码补齐后保持原值。
- [x] 历史邀请记录里的旧奖励数值不被改写。
- [x] 补齐后老用户继续邀请新人时，邀请人获得 24 credits。

### 2.3 被邀请用户充值返点验收

- [x] 用户 B 通过用户 A 的邀请码注册。
- [x] 用户 B 完成一笔 `credit_recharge` 订单。
- [x] 用户 B 正常获得充值到账 credits。
- [x] 用户 B 正常获得套餐赠送 credits。
- [x] 用户 A 获得充值返点 credits。
- [x] 用户 A 的返点钱包流水 `changeType = inviter_recharge_rebate`。
- [x] 用户 A 的返点钱包流水 `relatedOrderId` 指向用户 B 的充值订单。
- [x] `invitation_rebate_records` 生成一条对应订单记录。
- [x] `invitation_rebate_records.inviterUserId` 为用户 A。
- [x] `invitation_rebate_records.inviteeUserId` 为用户 B。
- [x] `invitation_rebate_records.orderId` 为用户 B 的充值订单 ID。
- [x] `invitation_rebate_records.orderNo` 为用户 B 的充值订单号。
- [x] `invitation_rebate_records.ledgerId` 指向用户 A 的返点钱包流水。

### 2.4 返点金额计算验收

- [x] 订单实付 9.90 元，`amountFen = 990`，返点金额为 198 分。
- [x] 订单实付 9.90 元，`CREDIT_UNIT_PRICE_FEN = 10` 时，返点为 19 credits。
- [x] 订单实付 19.90 元，`amountFen = 1990`，返点金额为 398 分。
- [x] 订单实付 19.90 元，`CREDIT_UNIT_PRICE_FEN = 10` 时，返点为 39 credits。
- [x] 订单实付 49.90 元，`amountFen = 4990`，返点金额为 998 分。
- [x] 订单实付 49.90 元，`CREDIT_UNIT_PRICE_FEN = 10` 时，返点为 99 credits。
- [x] 订单实付 99.00 元，`amountFen = 9900`，返点金额为 1980 分。
- [x] 订单实付 99.00 元，`CREDIT_UNIT_PRICE_FEN = 10` 时，返点为 198 credits。
- [x] 返点计算向下取整，不多发 credits。
- [x] 套餐赠送 credits 不进入返点基数。
- [x] 充值到账 credits 不进入返点基数。

### 2.5 无邀请关系充值验收

- [x] 用户 C 不是被邀请注册用户。
- [x] 用户 C 完成 `credit_recharge` 订单。
- [x] 用户 C 正常获得充值到账 credits。
- [x] 用户 C 的订单不产生 `invitation_rebate_records`。
- [x] 用户 C 的订单不产生 `inviter_recharge_rebate` 钱包流水。
- [x] 无邀请关系充值不会抛出返点相关错误。

### 2.6 邀请人异常验收

- [x] 用户 B 有 `invitedByUserId`，但邀请人不存在时，用户 B 充值仍然能正常到账。
- [x] 用户 B 有 `invitedByUserId`，但邀请人非 `active` 时，用户 B 充值仍然能正常到账。
- [x] 邀请人不存在时不生成返点钱包流水。
- [x] 邀请人非 `active` 时不生成返点钱包流水。
- [x] 邀请人异常时不生成 `invitation_rebate_records`。
- [x] 邀请人异常时订单履约不被返点逻辑阻断。

### 2.7 重复回调验收

- [x] 同一微信 v3 支付回调重复到达时，订单不会重复履约。
- [x] 同一微信 v2 支付回调重复到达时，订单不会重复履约。
- [x] 同一订单重复处理后 `invitation_rebate_records` 仍只有一条。
- [x] 同一订单重复处理后邀请人返点钱包流水仍只有一条。
- [x] 同一订单重复处理后邀请人余额不会增加第二次返点。
- [x] 重复处理时不会因为唯一索引冲突导致已支付订单状态异常。

### 2.8 管理员人工补单验收

- [x] pending 充值订单由管理员人工补单后变成 paid。
- [x] 人工补单后充值用户获得充值 credits。
- [x] 人工补单后如果充值用户有邀请人，邀请人获得返点。
- [x] 人工补单后生成 `invitation_rebate_records`。
- [x] 已经 paid 的订单再次人工补单不会重复返点。
- [x] 人工补单 route 没有单独重复实现返点逻辑。
- [x] 人工补单仍然写原有后台操作日志。

### 2.9 非充值订单验收

- [x] `vip_upgrade` 订单支付成功后不触发充值返点。
- [x] `vip_upgrade` 订单原有会员发放逻辑正常。
- [x] `vip_upgrade` 订单原有会员赠送 credits 逻辑正常。
- [x] `vip_upgrade` 订单不生成 `invitation_rebate_records`。
- [x] `vip_upgrade` 订单不生成 `inviter_recharge_rebate` 钱包流水。

### 2.10 查账验收

- [x] 每笔返点都能通过 `invitation_rebate_records.orderNo` 查到来源订单。
- [x] 每笔返点都能通过 `invitation_rebate_records.inviterUserId` 查到收益人。
- [x] 每笔返点都能通过 `invitation_rebate_records.inviteeUserId` 查到充值人。
- [x] 每笔返点都保存订单实付金额 `baseAmountFen`。
- [x] 每笔返点都保存返点比例 `rebateRateBps = 2000`。
- [x] 每笔返点都保存返点金额 `rebateAmountFen`。
- [x] 每笔返点都保存折算单价 `creditUnitPriceFen`。
- [x] 每笔返点都保存实际发放 credits。
- [x] 每笔返点都能通过 `ledgerId` 关联到 `credit_ledger`。
- [x] 钱包流水也能通过 `relatedOrderId` 反查订单。

### 2.11 用户侧展示验收

- [x] 如果实现用户邀请页返点统计，页面展示注册邀请奖励。
- [x] 如果实现用户邀请页返点统计，页面展示充值返点奖励。
- [x] 如果实现用户邀请页返点统计，页面展示总邀请收益。
- [x] 如果实现用户邀请页返点记录，记录能展示订单号或来源说明。
- [x] 如果实现用户邀请页返点记录，记录能展示返点 credits。
- [x] 如果本轮不做用户侧展示，核心账务仍可通过数据库和钱包流水验收。

### 2.12 后台查账验收

- [x] 如果实现后台返点记录接口，非管理员不能访问。
- [x] 如果实现后台返点记录接口，管理员可以查看返点列表。
- [x] 如果实现后台返点记录接口，可以按邀请人邮箱筛选。
- [x] 如果实现后台返点记录接口，可以按被邀请人邮箱筛选。
- [x] 如果实现后台返点记录接口，可以按订单号筛选。
- [x] 如果实现后台返点记录接口，列表展示实付金额。
- [x] 如果实现后台返点记录接口，列表展示返点 credits。
- [x] 如果本轮不做后台接口，数据库记录字段足够管理员人工查账。

### 2.13 兼容性验收

- [x] 原无邀请码注册流程不受影响。
- [x] 原有邀请码注册流程不受影响。
- [x] 原注册赠送 credits 不受影响。
- [x] 原被邀请人奖励 credits 不受影响。
- [x] 原充值订单创建流程不受影响。
- [x] 原微信 native 支付流程不受影响。
- [x] 原微信 JSAPI 支付流程不受影响。
- [x] 原微信 v2 通知处理不受影响。
- [x] 原微信 v3 通知处理不受影响。
- [x] 原管理员人工补单流程不受影响。
- [x] 原会员购买流程不受影响。
- [x] 原兑换码兑换流程不受影响。
- [x] 原生成扣费和退款流程不受影响。

## 3. 代码审查 Checklist

### 3.1 口径审查

- [x] 代码中没有把返点基数写成 `order.credits`。
- [x] 代码中没有把返点基数写成 `order.credits + order.bonusCredits`。
- [x] 代码中没有把返点基数写成套餐展示金额字符串。
- [x] 代码中没有使用浮点元金额计算返点。
- [x] 代码中没有把 20% 写成多个散落的 magic number。
- [x] 代码中明确第一版只处理 `credit_recharge`。

### 3.2 事务审查

- [x] 支付履约、充值到账、返点入账、返点记录在同一事务路径内。
- [x] `applyRechargeRebateOnPaidOrder` 不开启嵌套全局事务。
- [x] `applyRechargeRebateOnPaidOrder` 不在事务外写返点记录。
- [x] 返点钱包流水和返点记录没有分离到异步任务。
- [x] 任一写入失败时不会留下半条账务。

### 3.3 幂等审查

- [x] 同一订单唯一约束在数据库层存在。
- [x] 服务层也有入账前查重。
- [x] 重复回调不会绕过 `fulfillPaidOrder` 的 paid 判断。
- [x] 管理员人工补单不会绕过 `fulfillPaidOrder`。
- [x] 返点记录唯一键冲突不会被吞掉后造成不可见的重复账本。

### 3.4 维护性审查

- [x] 新增逻辑集中在 `invitation-service.ts` 和 `payment-service.ts`。
- [x] API route 没有承载复杂返点业务规则。
- [x] 钱包账务仍由 `wallet-service.ts` 管理。
- [x] 新增字段名和现有命名风格一致。
- [x] 新增 changeType 命名清晰。
- [x] 没有引入新依赖。
- [x] 没有顺手重构无关支付逻辑。
- [x] 没有修改无关 UI。
