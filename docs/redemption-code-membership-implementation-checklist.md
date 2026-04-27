# 兑换码支持会员与组合权益 Checklist

日期：2026-04-27

关联方案：`docs/redemption-code-membership-implementation-plan.md`

说明：

- 本 checklist 只覆盖代码层面自查和验收层面口径。
- 不包含最终测试命令、自动化测试要求、lint/build 要求。
- 勾选时以实际代码实现和页面/API 行为为准。

## 1. 范围确认

- [x] 兑换码支持三种权益类型：仅积分、仅会员、会员 + 积分。
- [x] “18 元会员”在兑换码中按 VIP 30 天处理。
- [x] 兑换会员不自动附带 200 credits。
- [x] 如果需要“18 元会员 + 200 credits”，后台通过“会员 + 积分”显式配置。
- [x] 本次不新增支付订单。
- [x] 本次不伪造微信支付流水。
- [x] 本次不修改会员购买支付流程。
- [x] 本次不修改普通积分充值流程。
- [x] 本次不修改用户注册赠送积分逻辑。
- [x] 本次不新增依赖。

## 2. 数据结构自查

- [x] 确认 `redemption_codes.reward_type` 已用于区分 `credits` / `vip_days` / `mixed`。
- [x] 确认 `redemption_codes.reward_credits` 用于保存兑换码配置的积分数量。
- [x] 确认 `redemption_codes.reward_vip_days` 用于保存兑换码配置的会员天数。
- [x] 确认 `redemption_codes.max_uses` 用于限制总兑换次数。
- [x] 确认 `redemption_codes.used_count` 在成功兑换后递增。
- [x] 确认 `redemption_codes.per_user_limit` 用于限制单用户兑换次数。
- [x] 确认 `redemption_codes.starts_at` 用于控制生效时间。
- [x] 确认 `redemption_codes.expires_at` 用于控制过期时间。
- [x] 确认 `redemption_codes.status` 用于启用/停用兑换码。
- [x] 确认 `redemption_records.reward_credits` 保存兑换时实际发放积分快照。
- [x] 确认 `redemption_records.reward_vip_days` 保存兑换时实际发放会员天数快照。
- [x] 确认 `redemption_records.ledger_id` 可关联积分账本。
- [x] 确认 `redemption_records.membership_grant_id` 可关联会员发放记录。
- [x] 确认 `redemption_records.request_id` 参与幂等判断。
- [x] 确认 `membership_grants.source_type` 支持 `redemption_code`。
- [x] 确认 `membership_grants.source_id` 可保存 `redemption_codes.id`。
- [x] 确认不需要为本需求新增兑换码表字段。

## 3. 服务层代码自查

### 3.1 通用批量创建

- [x] 在 `src/server/services/redemption-code-service.ts` 新增通用批量创建方法。
- [x] 通用批量创建方法支持 `quantity`。
- [x] 通用批量创建方法支持 `rewardType`。
- [x] 通用批量创建方法支持 `rewardCredits`。
- [x] 通用批量创建方法支持 `rewardVipDays`。
- [x] 通用批量创建方法支持 `maxUses`。
- [x] 通用批量创建方法支持 `perUserLimit`。
- [x] 通用批量创建方法支持 `startsAt`。
- [x] 通用批量创建方法支持 `expiresAt`。
- [x] 通用批量创建方法支持 `adminUserId`。
- [x] `quantity` 限制在 1 到 500。
- [x] `rewardType` 只允许 `credits`、`vip_days`、`mixed`。
- [x] `credits` 类型要求 `rewardCredits > 0`。
- [x] `credits` 类型写入时 `rewardVipDays = 0`。
- [x] `vip_days` 类型要求 `rewardVipDays > 0`。
- [x] `vip_days` 类型写入时 `rewardCredits = 0`。
- [x] `mixed` 类型要求 `rewardCredits > 0` 且 `rewardVipDays > 0`。
- [x] `maxUses` 为数字时必须大于 0。
- [x] `maxUses = null` 表示不限制总次数。
- [x] `perUserLimit` 必须大于 0。
- [x] 同时存在 `startsAt` 和 `expiresAt` 时，`expiresAt` 必须晚于 `startsAt`。
- [x] 批量创建在事务内执行。
- [x] 每个兑换码使用 `createUniqueRedemptionCode()` 生成。
- [x] 每个兑换码创建后查回完整记录。
- [x] 创建失败时抛出明确错误。
- [x] 返回本次创建的兑换码数组。

### 3.2 兼容旧积分批量方法

- [x] 保留 `createCreditRedemptionCodes()`。
- [x] `createCreditRedemptionCodes()` 内部复用新的通用批量创建方法。
- [x] 旧积分批量创建默认 `rewardType = credits`。
- [x] 旧积分批量创建默认 `rewardVipDays = 0`。
- [x] 旧积分批量创建默认 `maxUses = 1`。
- [x] 旧积分批量创建默认 `perUserLimit = 1`。
- [x] 旧积分批量创建默认无生效时间限制。
- [x] 旧积分批量创建默认不过期。

### 3.3 兑换主流程

- [x] 用户输入兑换码后继续统一 `trim + uppercase + 去空白`。
- [x] 空兑换码仍然拒绝。
- [x] 非法字符兑换码仍然拒绝。
- [x] 兑换事务内锁定 `redemption_codes` 行。
- [x] 兑换事务内先检查同一 `userId + redemptionCodeId + requestId` 是否已存在。
- [x] 同一 `requestId` 已存在时直接返回原兑换记录。
- [x] 兑换前检查 `status = active`。
- [x] 兑换前检查未早于 `startsAt`。
- [x] 兑换前检查未晚于 `expiresAt`。
- [x] 兑换前检查 `usedCount < maxUses`，`maxUses = null` 时跳过总次数限制。
- [x] 兑换前检查当前用户未超过 `perUserLimit`。
- [x] 兑换前再次校验权益配置和 `rewardType` 匹配。
- [x] `rewardType = credits` 时只发积分。
- [x] `rewardType = vip_days` 时只发会员。
- [x] `rewardType = mixed` 时同时发积分和会员。
- [x] 任一权益发放失败时整次兑换回滚。
- [x] 兑换成功后写入 `redemption_records`。
- [x] 兑换成功后更新 `redemption_codes.usedCount`。
- [x] 兑换成功后返回最新 `wallet`。
- [x] 兑换成功后返回最新 `membership`。

## 4. 会员发放代码自查

- [x] 兑换会员继续调用 `grantMembershipBenefit()`。
- [x] 兑换会员时传入 `tier = vip`。
- [x] 兑换会员时传入 `durationDays = rewardVipDays`。
- [x] 兑换会员时传入 `sourceType = redemption_code`。
- [x] 兑换会员时传入 `sourceId = redemption_codes.id`。
- [x] 兑换会员时写入清晰的 `remark`。
- [x] 免费用户兑换会员后成为 VIP。
- [x] 已过期 VIP 用户兑换后从当前时间开始计算新到期时间。
- [x] 未过期 VIP 用户兑换后从原到期时间顺延。
- [x] super 用户兑换 VIP 不被降级。
- [x] `membership_grants.duration_days` 保存实际会员天数。
- [x] `membership_grants.tier_before` 保存发放前等级。
- [x] `membership_grants.tier_after` 保存发放后等级。
- [x] `membership_grants.expire_at_before` 保存发放前到期时间。
- [x] `membership_grants.expire_at_after` 保存发放后到期时间。

## 5. 积分发放代码自查

- [x] 兑换积分继续调用 `applyWalletChange()`。
- [x] 兑换积分时传入 `changeType = redemption_code`。
- [x] 兑换积分时传入 `direction = in`。
- [x] 兑换积分时传入 `credits = rewardCredits`。
- [x] 兑换积分时写入清晰的 `remark`。
- [x] 兑换积分增加 `wallet.availableCredits`。
- [x] 兑换积分写入 `credit_ledger`。
- [x] 兑换积分不增加 `wallet.totalRechargedCredits`。
- [x] 兑换积分不增加 `wallet.totalConsumedCredits`。
- [x] 兑换记录保存对应 `ledgerId`。

## 6. 后台创建 API 自查

文件：`app/api/admin/redemption-codes/route.ts`

- [x] `POST /api/admin/redemption-codes` 仍然要求管理员登录。
- [x] 创建 schema 支持 `quantity`。
- [x] 创建 schema 支持 `rewardType`。
- [x] 创建 schema 支持 `rewardCredits`。
- [x] 创建 schema 支持 `rewardVipDays`。
- [x] 创建 schema 支持 `maxUses`。
- [x] 创建 schema 支持 `perUserLimit`。
- [x] 创建 schema 支持 `startsAt`。
- [x] 创建 schema 支持 `expiresAt`。
- [x] `rewardType` 只允许 `credits`、`vip_days`、`mixed`。
- [x] `rewardCredits` 最小值允许 0。
- [x] `rewardVipDays` 最小值允许 0。
- [x] `quantity` 最小 1 最大 500。
- [x] `maxUses` 允许正整数或 null。
- [x] `perUserLimit` 必须为正整数。
- [x] API 调用通用批量创建方法。
- [x] API 不再只调用积分批量创建方法。
- [x] API 写入 `redemption_code_create` 后台操作日志。
- [x] 后台操作日志的 `detailJson` 包含本次权益配置。
- [x] API 返回创建出的兑换码数组。
- [x] API 错误继续走统一 `errorToResponse()`。

## 7. 后台更新/作废 API 自查

文件：`app/api/admin/redemption-codes/[id]/route.ts`

- [x] `PUT` 仍然要求管理员登录。
- [x] `DELETE` 仍然要求管理员登录。
- [x] `PUT` 支持更新 `rewardType`。
- [x] `PUT` 支持更新 `rewardCredits`。
- [x] `PUT` 支持更新 `rewardVipDays`。
- [x] `PUT` 支持更新 `maxUses`。
- [x] `PUT` 支持更新 `perUserLimit`。
- [x] `PUT` 支持更新 `startsAt`。
- [x] `PUT` 支持更新 `expiresAt`。
- [x] `PUT` 支持更新 `status`。
- [x] `PUT` 更新后调用服务层权益配置校验。
- [x] 如果实现编辑功能，`maxUses` 不允许小于当前 `usedCount`。
- [x] `DELETE` 作废时只把 `status` 改为 `inactive`。
- [x] 作废不删除 `redemption_codes`。
- [x] 作废不删除 `redemption_records`。
- [x] 更新操作写 `redemption_code_update` 日志。
- [x] 作废操作写 `redemption_code_void` 日志。

## 8. 后台页面代码自查

文件：`app/admin/redemption-codes/page.tsx`

### 8.1 表单字段

- [x] 页面标题仍为“兑换码管理”。
- [x] 页面说明文案说明支持积分、会员和组合权益。
- [x] 表单保留“生成数量”。
- [x] 表单新增“权益类型”。
- [x] 权益类型包含“仅积分”。
- [x] 权益类型包含“仅会员”。
- [x] 权益类型包含“会员 + 积分”。
- [x] 表单保留或新增“每个码 credits”。
- [x] 表单新增“会员天数”。
- [x] 会员天数默认值为 30。
- [x] 表单新增“总可兑换次数”。
- [x] 总可兑换次数默认值为 1。
- [x] 表单新增“每用户限制”。
- [x] 每用户限制默认值为 1。
- [x] 如果实现有效期，表单支持“生效时间”。
- [x] 如果实现有效期，表单支持“过期时间”。

### 8.2 表单联动

- [x] 选择“仅积分”时，积分输入可用。
- [x] 选择“仅积分”时，会员天数输入隐藏或禁用。
- [x] 选择“仅会员”时，会员天数输入可用。
- [x] 选择“仅会员”时，积分输入隐藏或禁用。
- [x] 选择“会员 + 积分”时，积分和会员天数都可用。
- [x] 切换权益类型时，不会提交无关权益值。
- [x] 提交前按权益类型生成正确 payload。

### 8.3 前端校验

- [x] 生成数量为空时提示。
- [x] 生成数量不是正整数时提示。
- [x] 仅积分时，credits 为空或小于等于 0 时提示。
- [x] 仅会员时，会员天数为空或小于等于 0 时提示。
- [x] 会员 + 积分时，credits 小于等于 0 时提示。
- [x] 会员 + 积分时，会员天数小于等于 0 时提示。
- [x] 总可兑换次数为空时按产品口径处理为不限或提示必填。
- [x] 总可兑换次数填写时必须为正整数。
- [x] 每用户限制必须为正整数。
- [x] 过期时间早于生效时间时提示。

### 8.4 创建交互

- [x] 点击生成时按钮进入 loading。
- [x] loading 时不能重复点击。
- [x] 创建成功后展示本次生成的兑换码。
- [x] 创建成功后提示本次生成数量。
- [x] 创建成功后提示权益内容。
- [x] 创建成功后刷新兑换码列表。
- [x] 创建失败后展示后端错误文案。
- [x] “复制全部”仍然复制本次生成的兑换码文本。

### 8.5 列表展示

- [x] 兑换码列表显示 code。
- [x] 兑换码列表显示权益类型。
- [x] 兑换码列表显示权益内容。
- [x] 仅积分显示为 `N credits`。
- [x] 仅会员显示为 `VIP N 天`。
- [x] 会员 + 积分显示为 `VIP N 天 + M credits` 或等价清晰文案。
- [x] 兑换码列表显示 `usedCount / maxUses`。
- [x] `maxUses = null` 时显示“不限”。
- [x] 兑换码列表显示 `perUserLimit`。
- [x] 兑换码列表显示状态。
- [x] 状态能区分“可兑换”。
- [x] 状态能区分“已作废”。
- [x] 状态能区分“已用完”。
- [x] 如果实现有效期，状态能区分“未生效”。
- [x] 如果实现有效期，状态能区分“已过期”。
- [x] 作废按钮对非 active 兑换码禁用。
- [x] 作废前仍有确认弹窗。
- [x] 作废成功后刷新列表。

### 8.6 兑换记录展示

- [x] 后台兑换记录列表显示兑换码。
- [x] 后台兑换记录列表显示用户。
- [x] 后台兑换记录列表显示权益内容。
- [x] 后台兑换记录列表显示兑换时间。
- [x] 后台兑换记录中的权益来自 `redemption_records` 快照。
- [x] 后台按兑换码筛选仍然可用。
- [x] 后台兑换码列表分页仍然可用。
- [x] 后台兑换记录分页仍然可用。

## 9. 用户兑换页面自查

文件：`app/dashboard/redemption/page.tsx`

- [x] 用户兑换页面入口仍然存在。
- [x] 用户兑换页面仍然要求登录。
- [x] 兑换输入框仍然可用。
- [x] 空输入仍然提示“请输入兑换码”。
- [x] 提交时仍然生成 `requestId`。
- [x] 提交时按钮进入 loading。
- [x] loading 时不能重复提交。
- [x] 兑换成功后清空输入框。
- [x] 兑换成功后展示成功提示。
- [x] 成功提示能展示仅积分权益。
- [x] 成功提示能展示仅会员权益。
- [x] 成功提示能展示会员 + 积分权益。
- [x] 兑换成功后调用用户资料刷新。
- [x] 兑换成功后刷新兑换记录。
- [x] 兑换记录显示兑换码。
- [x] 兑换记录显示权益。
- [x] 兑换记录显示兑换时间。
- [x] 兑换失败后展示后端错误文案。

## 10. 权限与安全自查

- [x] 未登录用户不能访问用户兑换 API。
- [x] 未登录用户不能访问用户兑换记录 API。
- [x] 普通用户不能访问后台兑换码列表 API。
- [x] 普通用户不能访问后台兑换码创建 API。
- [x] 普通用户不能访问后台兑换码更新 API。
- [x] 普通用户不能访问后台兑换码作废 API。
- [x] 普通用户不能访问后台兑换记录 API。
- [x] 用户只能看到自己的兑换记录。
- [x] 用户不能通过请求体指定 `rewardCredits`。
- [x] 用户不能通过请求体指定 `rewardVipDays`。
- [x] 用户不能通过请求体指定 `rewardType`。
- [x] 用户不能通过请求体指定 `userId`。
- [x] 用户不能通过兑换接口绕过后台配置。

## 11. 错误处理自查

- [x] 兑换码为空时返回明确错误。
- [x] 兑换码格式错误时返回明确错误。
- [x] 兑换码不存在时返回明确错误。
- [x] 兑换码停用时返回明确错误。
- [x] 兑换码未生效时返回明确错误。
- [x] 兑换码过期时返回明确错误。
- [x] 兑换码总次数用完时返回明确错误。
- [x] 用户兑换次数达到限制时返回明确错误。
- [x] 后台创建权益配置错误时返回明确错误。
- [x] 后台创建数量错误时返回明确错误。
- [x] 后台创建次数限制错误时返回明确错误。
- [x] API 错误返回格式与项目现有接口一致。
- [x] 前端展示错误时不吞掉具体后端文案。

## 12. 审计与数据口径自查

- [x] 仅积分兑换写 `redemption_records`。
- [x] 仅积分兑换写 `credit_ledger`。
- [x] 仅积分兑换不写 `membership_grants`。
- [x] 仅会员兑换写 `redemption_records`。
- [x] 仅会员兑换写 `membership_grants`。
- [x] 仅会员兑换不写 `credit_ledger`。
- [x] 组合兑换写 `redemption_records`。
- [x] 组合兑换写 `credit_ledger`。
- [x] 组合兑换写 `membership_grants`。
- [x] `redemption_records.ledger_id` 和积分账本对应。
- [x] `redemption_records.membership_grant_id` 和会员发放记录对应。
- [x] 兑换记录保存实际权益快照。
- [x] 后续修改兑换码配置不影响历史兑换记录。
- [x] 后台创建兑换码写后台操作日志。
- [x] 后台更新兑换码写后台操作日志。
- [x] 后台作废兑换码写后台操作日志。

## 13. 幂等与并发代码自查

- [x] `requestId` 为空时拒绝兑换。
- [x] 同一 `requestId` 重复请求不会重复发积分。
- [x] 同一 `requestId` 重复请求不会重复发会员。
- [x] 同一 `requestId` 重复请求不会重复增加 `usedCount`。
- [x] `redemption_records` 唯一约束仍覆盖 `userId + redemptionCodeId + requestId`。
- [x] 兑换码行锁仍在事务内。
- [x] `maxUses` 判断仍在行锁之后。
- [x] `usedCount + 1` 仍在同一事务内。
- [x] 用户兑换次数统计仍在同一事务内。
- [x] 积分发放、会员发放、记录写入、次数更新没有脱离事务。

## 14. 后台验收口径

### 14.1 创建仅积分兑换码

- [x] 管理员选择“仅积分”。
- [x] 管理员填写生成数量。
- [x] 管理员填写 credits。
- [x] 管理员填写总可兑换次数。
- [x] 管理员填写每用户限制。
- [x] 创建成功后页面显示本次生成兑换码。
- [x] 创建成功后列表出现新兑换码。
- [x] 列表权益显示为积分。
- [x] 列表会员天数不显示多余值。

### 14.2 创建仅会员兑换码

- [x] 管理员选择“仅会员”。
- [x] 管理员填写会员天数 30。
- [x] 管理员可以不填 credits。
- [x] 创建成功后页面显示本次生成兑换码。
- [x] 创建成功后列表出现新兑换码。
- [x] 列表权益显示为 VIP 30 天。
- [x] 列表积分不显示多余值。

### 14.3 创建会员 + 积分兑换码

- [x] 管理员选择“会员 + 积分”。
- [x] 管理员填写会员天数 30。
- [x] 管理员填写 credits。
- [x] 创建成功后页面显示本次生成兑换码。
- [x] 创建成功后列表出现新兑换码。
- [x] 列表权益同时显示会员和积分。

### 14.4 作废兑换码

- [x] 管理员能作废未停用兑换码。
- [x] 作废前有确认。
- [x] 作废后列表状态变为已作废。
- [x] 作废后历史兑换记录仍保留。
- [x] 已作废兑换码不能再次作废。

### 14.5 后台筛选和分页

- [x] 按兑换码筛选兑换码列表仍可用。
- [x] 按兑换码筛选兑换记录仍可用。
- [x] 兑换码列表分页仍可用。
- [x] 兑换记录列表分页仍可用。
- [x] 创建新兑换码后列表回到或刷新到可见状态。

## 15. 用户验收口径

### 15.1 用户兑换仅积分码

- [x] 用户输入仅积分兑换码。
- [x] 页面提示兑换成功。
- [x] 成功提示展示积分数量。
- [x] 用户余额展示刷新。
- [x] 用户会员状态不被改变。
- [x] 用户兑换记录出现该兑换码。
- [x] 兑换记录权益展示为积分。

### 15.2 用户兑换仅会员码

- [x] 用户输入仅会员兑换码。
- [x] 页面提示兑换成功。
- [x] 成功提示展示 VIP 天数。
- [x] 用户会员状态刷新为 VIP。
- [x] 用户会员到期时间刷新。
- [x] 用户余额不因仅会员码增加。
- [x] 用户兑换记录出现该兑换码。
- [x] 兑换记录权益展示为 VIP 天数。

### 15.3 用户兑换会员 + 积分码

- [x] 用户输入组合兑换码。
- [x] 页面提示兑换成功。
- [x] 成功提示同时展示 VIP 天数和积分数量。
- [x] 用户余额刷新并增加对应积分。
- [x] 用户会员状态刷新。
- [x] 用户兑换记录出现该兑换码。
- [x] 兑换记录权益同时展示 VIP 天数和积分。

### 15.4 重复兑换限制

- [x] 同一用户再次兑换 `perUserLimit = 1` 的同一个码时失败。
- [x] 失败文案清晰。
- [x] 第二次失败不会增加积分。
- [x] 第二次失败不会增加会员天数。
- [x] 第二次失败不会新增兑换记录。

### 15.5 总次数限制

- [x] 当兑换码达到 `maxUses` 后，其他用户不能继续兑换。
- [x] 失败文案清晰。
- [x] 达到总次数后不会继续发放任何权益。

### 15.6 状态和有效期

- [x] 已作废兑换码不能兑换。
- [x] 未到生效时间的兑换码不能兑换。
- [x] 已过期兑换码不能兑换。
- [x] 不存在的兑换码不能兑换。
- [x] 格式非法的兑换码不能兑换。

## 16. 上线前人工确认

- [x] 运营确认会员兑换码默认会员天数为 30。
- [x] 运营确认会员兑换不自动附带 200 credits。
- [x] 运营确认“会员 + 200 credits”需要选择组合权益并显式填 200。
- [x] 运营确认默认 `maxUses` 是 1 还是不限。
- [x] 运营确认默认 `perUserLimit` 是 1。
- [x] 运营确认是否允许永久有效兑换码。
- [x] 运营确认是否需要创建后编辑权益内容。
- [x] 管理员确认后台字段文案可理解。
- [x] 管理员确认兑换记录能满足查账需求。

