# 登录与接口防刷安全加固 Checklist

日期：2026-04-26

关联实施手册：`docs/security-hardening-implementation-guide.md`

说明：

- 本 checklist 只覆盖代码层面和验收层面。
- 本 checklist 不记录最终测试执行结果。
- 本 checklist 不写“已测试通过”结论。
- 代码层面的勾选表示对应实现已经纳入本轮方案或代码改造范围，不等于最终验收完成。
- 验收层面的勾选预留给人工验收或后续 QA 使用。

## 0. 范围确认

### 0.1 本轮必须覆盖

- [x] 处理 `/api/expand` 公开 AI 接口可被刷额度的问题。
- [x] 处理批量超时任务可能重复退款的问题。
- [x] 普通用户登录多次失败后要求验证码。
- [x] 普通用户登录连续失败达到阈值后锁定。
- [x] Superadmin 口令连续错误 5 次后暂停 10 分钟登录。
- [x] 防刷状态落库，不只放在进程内存。
- [x] 不新增第三方依赖。
- [x] 不引入外部验证码服务。

### 0.2 本轮明确暂不覆盖

- [x] 不处理用户生成图片公开访问问题。
- [x] 不处理水印 Logo 文件公开访问问题。
- [x] 不处理 `.omx/` 日志忽略和密钥清理问题。
- [x] 不处理已泄露 key 的轮换流程。
- [x] 不处理 superadmin 默认口令生产强制失败。
- [x] 不处理 superadmin session secret 生产强制配置。
- [x] 不处理 superadmin 登录验证码 UI。
- [x] 不处理完整 WAF 或边缘层限流。

## 1. 数据库结构

### 1.1 `auth_attempts` 表

代码层面：

- [x] 在 `src/server/db/schema.ts` 中新增 `authAttempts`。
- [x] 在 `drizzle/0001_init.sql` 中新增 `auth_attempts` 建表 SQL。
- [x] `auth_attempts.id` 使用自增主键。
- [x] `auth_attempts.scope` 用于区分登录场景。
- [x] `auth_attempts.identifier` 用于记录账号标识。
- [x] `auth_attempts.client_ip` 用于记录客户端 IP。
- [x] `auth_attempts.reason` 用于记录失败或锁定原因。
- [x] `auth_attempts.created_at` 用于时间窗口统计。
- [x] 增加账号维度索引 `idx_auth_attempts_scope_identifier_created`。
- [x] 增加 IP 维度索引 `idx_auth_attempts_scope_ip_created`。
- [x] 表结构使用 `CREATE TABLE IF NOT EXISTS`。
- [x] 字段长度和现有 MySQL 风格一致。
- [x] 不保存明文密码。
- [x] 不保存验证码答案明文。

验收层面：

- [ ] 新环境启动后 `auth_attempts` 表能够自动创建。
- [ ] 已有环境执行初始化后 `auth_attempts` 表存在。
- [ ] 插入普通登录失败记录时 `scope = user_login`。
- [ ] 插入 superadmin 失败记录时 `scope = superadmin_login`。
- [ ] 触发锁定时存在 `reason = lock` 的记录。

### 1.2 `api_rate_events` 表

代码层面：

- [x] 在 `src/server/db/schema.ts` 中新增 `apiRateEvents`。
- [x] 在 `drizzle/0001_init.sql` 中新增 `api_rate_events` 建表 SQL。
- [x] `api_rate_events.id` 使用自增主键。
- [x] `api_rate_events.scope` 用于区分接口场景。
- [x] `api_rate_events.identifier` 用于记录用户标识。
- [x] `api_rate_events.client_ip` 用于记录客户端 IP。
- [x] `api_rate_events.created_at` 用于时间窗口统计。
- [x] 增加用户维度索引 `idx_api_rate_events_scope_identifier_created`。
- [x] 增加 IP 维度索引 `idx_api_rate_events_scope_ip_created`。
- [x] 表结构使用 `CREATE TABLE IF NOT EXISTS`。

验收层面：

- [ ] 新环境启动后 `api_rate_events` 表能够自动创建。
- [ ] 已有环境执行初始化后 `api_rate_events` 表存在。
- [ ] 登录用户调用 `/api/expand` 后写入一条 `expand_scene` 事件。
- [ ] 未登录调用 `/api/expand` 不写入限流事件。
- [ ] 超限请求不调用上游模型。

## 2. 登录防刷服务

目标文件：

- `src/server/services/auth-guard-service.ts`

### 2.1 模块边界

代码层面：

- [x] 文件顶部包含 `server-only`。
- [x] 不导出客户端可直接使用的实现。
- [x] 不依赖浏览器 API。
- [x] 不新增 npm 依赖。
- [x] 复用项目现有 `db`。
- [x] 复用项目现有 `ensureDatabaseSchema()`。
- [x] 复用项目现有 `nowIso()` 和 SQL 时间工具。
- [x] 使用 `env.SESSION_SECRET` 签名验证码 token。

验收层面：

- [ ] 服务只在服务端路由中被引用。
- [ ] 构建产物不会把验证码签名逻辑打进客户端 bundle。

### 2.2 scope 设计

代码层面：

- [x] 定义 `AuthAttemptScope`。
- [x] 支持 `user_login`。
- [x] 支持 `superadmin_login`。
- [x] 普通用户邮箱经过 trim 和 lowercase 归一化。
- [x] superadmin 使用固定 identifier：`superadmin`。
- [x] identifier 长度限制到 191，匹配 MySQL varchar 和索引限制。

验收层面：

- [ ] 邮箱大小写不同不会绕过失败计数。
- [ ] 邮箱前后空格不会绕过失败计数。
- [ ] superadmin 的失败记录不会和普通用户混在一起。

### 2.3 失败计数

代码层面：

- [x] 失败统计窗口为 10 分钟。
- [x] 账号维度统计最近失败次数。
- [x] IP 维度统计最近失败次数。
- [x] 最终失败次数取账号维度和 IP 维度的最大值。
- [x] 缺少 IP 时仍按账号维度工作。
- [x] 失败记录包含 reason。
- [x] 密码错误记录为 `password`。
- [x] 验证码错误记录为 `captcha`。

验收层面：

- [ ] 同一邮箱连续输错密码会累计失败次数。
- [ ] 同一 IP 连续攻击多个账号会累计 IP 维度失败次数。
- [ ] 超过 10 分钟窗口的普通失败不会继续要求验证码。

### 2.4 验证码

代码层面：

- [x] 验证码阈值为 3 次失败。
- [x] 验证码为轻量算术题。
- [x] 验证码 token 包含 scope。
- [x] 验证码 token 包含 identifier。
- [x] 验证码 token 包含 question。
- [x] 验证码 token 包含 answerHash。
- [x] 验证码 token 包含 nonce。
- [x] 验证码 token 包含 exp。
- [x] token 使用 HMAC 签名。
- [x] answerHash 使用 HMAC。
- [x] 校验时验证 token 签名。
- [x] 校验时验证 scope。
- [x] 校验时验证 identifier。
- [x] 校验时验证过期时间。
- [x] 校验时验证答案。
- [x] 签名比较使用安全比较。
- [x] 验证码有效期为 10 分钟。
- [x] token 不需要单独落库。

验收层面：

- [ ] 第 3 次普通登录失败后接口返回 `captchaRequired: true`。
- [ ] 返回 payload 中包含 `captcha.question`。
- [ ] 返回 payload 中包含 `captcha.token`。
- [ ] 空验证码答案不能通过。
- [ ] 错误验证码答案不能通过。
- [ ] 正确验证码答案可以进入密码校验。
- [ ] 用 A 邮箱拿到的 token 不能用于 B 邮箱。
- [ ] 过期 token 不能通过。
- [ ] 篡改 token 不能通过。

### 2.5 锁定

代码层面：

- [x] 锁定阈值为 5 次失败。
- [x] 锁定时写入 `reason = lock` 的记录。
- [x] 锁定时间从 lock 记录创建时间开始计算。
- [x] 锁定时长为 10 分钟。
- [x] 锁定期间 `assertAuthAllowed()` 抛出 `AuthLockedError`。
- [x] `AuthLockedError` 包含 `retryAfterSeconds`。
- [x] 锁定判断同时支持账号维度和 IP 维度。
- [x] 登录成功后清理当前账号失败记录。
- [x] 登录成功不清理整个 IP 的失败记录。

验收层面：

- [ ] 第 5 次普通登录失败后返回 429。
- [ ] 普通登录锁定期间正确密码也不能登录。
- [ ] 普通登录锁定响应包含 `retryAfterSeconds`。
- [ ] 第 5 次 superadmin 口令错误后返回 429。
- [ ] Superadmin 锁定期间正确口令也不能登录。
- [ ] 10 分钟后锁定自然失效。
- [ ] 正确登录后同账号失败记录被清理。

## 3. 普通用户登录 API

目标文件：

- `app/api/auth/login/route.ts`

### 3.1 请求体

代码层面：

- [x] 保留 `email` 校验。
- [x] 保留 `password` 最小长度校验。
- [x] 新增可选 `captchaToken`。
- [x] 新增可选 `captchaAnswer`。
- [x] 不要求首次登录请求携带验证码字段。

验收层面：

- [ ] 未触发验证码时，旧登录请求格式仍可用。
- [ ] 触发验证码后，不携带验证码会返回验证码错误。
- [ ] 触发验证码后，携带正确验证码继续验证密码。

### 3.2 登录前检查

代码层面：

- [x] 使用 `getRequestIp(request)` 获取客户端 IP。
- [x] 构造 `scope = user_login` 的 guard input。
- [x] 调用 `assertAuthAllowed()`。
- [x] 锁定状态下不调用 `authenticateUser()`。
- [x] 需要验证码时先调用 `verifyAuthCaptcha()`。
- [x] 验证码错误时调用 `recordAuthFailure()`。
- [x] 验证码错误次数也计入锁定阈值。

验收层面：

- [ ] 锁定期间不会创建 session。
- [ ] 锁定期间不会更新用户 `lastLoginAt`。
- [ ] 验证码错误会继续累计失败次数。
- [ ] 验证码错误达到阈值会锁定。

### 3.3 密码校验

代码层面：

- [x] 调用现有 `authenticateUser()`。
- [x] 只把 `账号或密码不正确` 作为普通登录失败计数。
- [x] 密码错误时调用 `recordAuthFailure()`。
- [x] 密码错误未达到验证码阈值时返回 401。
- [x] 密码错误达到验证码阈值时返回验证码 payload。
- [x] 密码错误达到锁定阈值时返回 429。
- [x] 非账号密码错误继续走 `errorToResponse()`。

验收层面：

- [ ] 密码错误时不会泄露账号是否存在。
- [ ] 禁用账号仍返回禁用相关错误。
- [ ] 正确账号密码能正常登录。
- [ ] 正确登录后失败计数清理。

### 3.4 session 创建

代码层面：

- [x] 登录成功后调用 `clearAuthFailures()`。
- [x] 登录成功后调用 `createSession()`。
- [x] session IP 使用 `getRequestIp()` 的结果。
- [x] session TTL 继续使用 `SESSION_TTL_DAYS`。
- [x] 成功响应继续返回 `user` profile。

验收层面：

- [ ] 登录成功后页面能进入 dashboard。
- [ ] 登录成功后刷新页面仍保持会话。
- [ ] 登录成功后再次输错需要重新累计失败次数。

## 4. 普通登录前端

目标文件：

- `app/login/page.tsx`
- `lib/auth-context.tsx`
- `lib/api-client.ts`

### 4.1 API 错误透传

代码层面：

- [x] `ApiError` 增加 `data` 字段。
- [x] `apiFetch()` 在错误时把完整响应 data 传给 `ApiError`。
- [x] 不改变现有 `status` 行为。
- [x] 不改变现有 `message` 行为。
- [x] 现有只判断 `ApiError.status` 的页面不需要同步修改。

验收层面：

- [ ] 普通错误仍显示原 message。
- [ ] 401 会话过期逻辑仍能通过 status 判断。
- [ ] 登录页能读取 `captchaRequired`。

### 4.2 Auth Context

代码层面：

- [x] `login()` 签名支持第三个可选参数。
- [x] 可选参数包含 `token`。
- [x] 可选参数包含 `answer`。
- [x] 请求体映射为 `captchaToken`。
- [x] 请求体映射为 `captchaAnswer`。
- [x] 未传验证码时不影响原登录流程。

验收层面：

- [ ] 登录页不传验证码时仍可调用 `login()`。
- [ ] 登录页传验证码时接口能收到 token 和答案。
- [ ] 其他组件调用 `login()` 不需要强制修改。

### 4.3 登录页状态

代码层面：

- [x] 新增 `LoginCaptcha` 类型。
- [x] 新增 `readLoginCaptcha()` 从错误 payload 中读取验证码。
- [x] 新增 `loginCaptcha` state。
- [x] 新增 `captchaAnswer` state。
- [x] 切换到注册模式时清理登录验证码状态。
- [x] 修改邮箱时清理登录验证码状态。
- [x] 429 锁定时清理登录验证码状态。
- [x] 登录成功后清理登录验证码状态。

验收层面：

- [ ] 第一次打开登录页不显示验证码。
- [ ] 触发验证码后显示验证码题目。
- [ ] 修改邮箱后验证码隐藏。
- [ ] 切换注册 tab 后验证码隐藏。
- [ ] 锁定后验证码隐藏，只显示锁定提示。

### 4.4 登录页表单

代码层面：

- [x] 有 `loginCaptcha` 时显示验证码输入区域。
- [x] 验证码题目只展示 question。
- [x] token 不直接展示给用户。
- [x] 有验证码时提交前要求填写答案。
- [x] 提交登录时携带验证码 token 和答案。
- [x] 验证码输入使用 `autoComplete="off"`。
- [x] 验证码输入使用 numeric input mode。

验收层面：

- [ ] 验证码区域在手机宽度下不溢出。
- [ ] 验证码区域在桌面宽度下布局正常。
- [ ] 验证码错误后刷新新题。
- [ ] 验证码正确但密码错误时继续按失败规则处理。

## 5. Superadmin 登录锁定

目标文件：

- `app/api/admin-superadmin/login/route.ts`

### 5.1 接入防刷

代码层面：

- [x] 使用 `getRequestIp(request)` 获取客户端 IP。
- [x] 构造 `scope = superadmin_login`。
- [x] 使用固定 identifier：`superadmin`。
- [x] 登录前调用 `assertAuthAllowed()`。
- [x] 口令错误时调用 `recordAuthFailure()`。
- [x] 触发锁定时返回 429。
- [x] 登录成功后调用 `clearAuthFailures()`。
- [x] 保留 `superadminNoStoreHeaders`。
- [x] 锁定响应也带 `superadminNoStoreHeaders`。

验收层面：

- [ ] 第 1 到第 4 次错误口令返回 `口令错误`。
- [ ] 第 5 次错误口令返回 429。
- [ ] 429 响应包含 `retryAfterSeconds`。
- [ ] 锁定期间正确口令不能登录。
- [ ] 10 分钟后正确口令可以登录。
- [ ] 正确登录后失败记录清理。
- [ ] 响应不被浏览器缓存。

### 5.2 保持本轮边界

代码层面：

- [x] 未改 `src/server/auth/superadmin-session.ts` 默认口令逻辑。
- [x] 未改 `SUPERADMIN_PASSWORD_SHA256` 的生产强制校验。
- [x] 未改 `SUPERADMIN_SESSION_SECRET` 的生产强制校验。
- [x] 未新增 superadmin 登录验证码。
- [x] 未改 superadmin session cookie 名称。

验收层面：

- [ ] 现有 superadmin 登录入口仍可打开。
- [ ] 正确口令仍能创建 superadmin session。
- [ ] 本轮改动不影响 superadmin 后台其他 API。

## 6. `/api/expand` AI 接口

目标文件：

- `app/api/expand/route.ts`
- `src/server/services/api-rate-limit-service.ts`

### 6.1 登录校验

代码层面：

- [x] 模型调用前调用 `requireUser()`。
- [x] 未登录时直接返回鉴权错误。
- [x] 未登录时不调用 `createIthnikChatCompletion()`。
- [x] 账号禁用时不调用上游模型。

验收层面：

- [ ] 未登录请求 `/api/expand` 返回 401。
- [ ] 已登录用户可以进入后续输入校验。
- [ ] 禁用账号不能调用 `/api/expand`。

### 6.2 输入限制

代码层面：

- [x] `input` 先 trim。
- [x] 空 input 返回 400。
- [x] `TOPIC_MAX_LENGTH` 设置为 120。
- [x] 超过 120 字符返回 400。
- [x] 超长 input 不调用上游模型。

验收层面：

- [ ] 空字符串被拒绝。
- [ ] 只有空格的 input 被拒绝。
- [ ] 121 字符 input 被拒绝。
- [ ] 合法长度 input 可以进入限流检查。

### 6.3 限流服务

代码层面：

- [x] `api-rate-limit-service.ts` 文件顶部包含 `server-only`。
- [x] 定义 `ApiRateLimitScope`。
- [x] 当前支持 `expand_scene`。
- [x] 定义 `ApiRateLimitError`。
- [x] `ApiRateLimitError` 包含 `retryAfterSeconds`。
- [x] 按用户 identifier 统计窗口内事件数。
- [x] 按 IP 统计窗口内事件数。
- [x] 超过用户阈值时抛出 `ApiRateLimitError`。
- [x] 超过 IP 阈值时抛出 `ApiRateLimitError`。
- [x] 未超限时写入调用事件。

验收层面：

- [ ] 单用户 10 分钟超过 20 次返回 429。
- [ ] 单 IP 10 分钟超过 60 次返回 429。
- [ ] 429 响应包含 `retryAfterSeconds`。
- [ ] 超限请求不会调用上游模型。
- [ ] 未超限请求正常调用上游模型。

### 6.4 当前限流参数

代码层面：

- [x] `windowSeconds` 为 `10 * 60`。
- [x] `maxPerIdentifier` 为 `20`。
- [x] `maxPerIp` 为 `60`。
- [x] identifier 使用当前登录用户 ID。
- [x] IP 使用 `getRequestIp(req)`。

验收层面：

- [ ] 同一个登录用户跨刷新页面后仍受限流约束。
- [ ] 同一个 IP 下多个用户共享 IP 限流上限。
- [ ] 不同用户不会共享用户维度限流上限。

### 6.5 错误响应

代码层面：

- [x] 上游 `IthnikError` 仍返回 502。
- [x] 限流错误返回 429。
- [x] 鉴权错误走 `errorToResponse()`。
- [x] 其他未知错误仍返回 500。
- [x] 不把上游详细错误暴露给前端。

验收层面：

- [ ] 上游超时提示仍可读。
- [ ] 限流提示仍可读。
- [ ] 未登录提示仍可读。

## 7. 批量超时退款并发保护

目标文件：

- `src/server/services/generation-batch-service.ts`

目标函数：

- `reconcileStaleBatchItems(batchId)`

### 7.1 候选查询

代码层面：

- [x] 外层仍查询 `processing` 状态记录。
- [x] 外层仍要求 `startedAt <= cutoff`。
- [x] 外层查询结果只作为候选集合。
- [x] 没有候选记录时直接返回 batch rows。

验收层面：

- [ ] 正常无超时任务时不会误改状态。
- [ ] 未超过 cutoff 的 processing 任务不会被标记失败。

### 7.2 事务内锁行

代码层面：

- [x] 每个候选 item 单独进入事务。
- [x] 事务内重新 select 当前 generation record。
- [x] 事务内 select 条件包含 `id`。
- [x] 事务内 select 条件包含 `status = processing`。
- [x] 事务内 select 条件包含 `startedAt <= cutoff`。
- [x] 事务内 select 使用 `.limit(1)`。
- [x] 事务内 select 使用 `.for("update")`。
- [x] 没有读到 `lockedItem` 时直接 return。

验收层面：

- [ ] 另一个请求已处理该 item 时，当前事务不会退款。
- [ ] 同一条记录并发恢复时只会有一个事务继续处理。

### 7.3 更新和退款

代码层面：

- [x] 只在拿到 `lockedItem` 后更新状态。
- [x] 更新状态为 `failed`。
- [x] 错误信息为生成超时相关文案。
- [x] 写入 `completedAt`。
- [x] 写入 `updatedAt`。
- [x] update 条件仍包含 `id`。
- [x] update 条件仍包含 `status = processing`。
- [x] 退款使用 `lockedItem.userId`。
- [x] 退款使用 `lockedItem.costCredits`。
- [x] 退款使用 `lockedItem.id`。
- [x] 退款 remark 使用 `lockedItem.topic`。

验收层面：

- [ ] 超时 processing item 会变成 failed。
- [ ] 超时 processing item 会退回对应 credits。
- [ ] 同一个 item 不会重复生成退款流水。
- [ ] 钱包余额不会因为并发恢复重复增加。

## 8. 安全响应语义

### 8.1 HTTP 状态码

代码层面：

- [x] 普通登录密码错误返回 401。
- [x] 普通登录验证码错误返回 401。
- [x] 普通登录锁定返回 429。
- [x] Superadmin 口令错误返回 401。
- [x] Superadmin 锁定返回 429。
- [x] `/api/expand` 未登录返回 401。
- [x] `/api/expand` 输入错误返回 400。
- [x] `/api/expand` 限流返回 429。
- [x] `/api/expand` 上游错误返回 502。

验收层面：

- [ ] 前端能正确显示 401 登录错误。
- [ ] 前端能正确显示 429 锁定错误。
- [ ] 前端能正确显示验证码错误。
- [ ] `/api/expand` 调用方能区分输入错误和限流错误。

### 8.2 信息泄露控制

代码层面：

- [x] 普通登录不存在账号和密码错误使用相同文案。
- [x] 普通登录不返回用户是否存在。
- [x] Superadmin 错误不返回具体原因。
- [x] 验证码 token 不包含明文答案。
- [x] `/api/expand` 不返回上游完整错误 details。

验收层面：

- [ ] 登录爆破时不能通过错误文案区分账号存在性。
- [ ] Superadmin 错误时不能区分锁定前的具体口令校验细节。
- [ ] 前端页面不展示验证码 token。

## 9. 兼容性检查

### 9.1 普通用户登录兼容

代码层面：

- [x] 未触发验证码时登录请求仍只需要 email/password。
- [x] 登录成功响应结构仍包含 `user`。
- [x] `AuthProvider` 的其他状态更新逻辑不变。
- [x] 注册流程不接入登录验证码。
- [x] 注册短信验证码逻辑不变。

验收层面：

- [ ] 新用户注册流程不受影响。
- [ ] 老用户正常登录不受影响。
- [ ] 登录后账户刷新不受影响。
- [ ] 登录后订单和生成记录刷新不受影响。

### 9.2 Superadmin 兼容

代码层面：

- [x] Superadmin session 创建逻辑不变。
- [x] Superadmin no-store headers 保留。
- [x] Superadmin 成功响应结构不变。

验收层面：

- [ ] Superadmin 正确口令登录后仍能访问后台。
- [ ] Superadmin 后台刷新不受影响。

### 9.3 `/api/expand` 兼容

代码层面：

- [x] 成功响应仍返回原 schema 校验后的数据。
- [x] prompt 构造逻辑不变。
- [x] 上游模型配置读取逻辑不变。
- [x] schema mismatch 错误处理不变。
- [x] missing text 错误处理不变。

验收层面：

- [ ] 已登录用户正常输入主题仍能得到词汇拆解。
- [ ] 前端如果仍有调用该接口，能处理 401 和 429。

## 10. 部署前代码检查

说明：本节只列出应该检查的代码项，不记录最终执行结果。

### 10.1 文件存在性

- [x] `docs/security-hardening-implementation-guide.md` 存在。
- [x] `docs/security-hardening-checklist.md` 存在。
- [x] `src/server/services/auth-guard-service.ts` 存在。
- [x] `src/server/services/api-rate-limit-service.ts` 存在。

### 10.2 目标 diff 检查

- [x] `app/api/auth/login/route.ts` 包含登录防刷相关改动。
- [x] `app/api/admin-superadmin/login/route.ts` 包含 superadmin 锁定相关改动。
- [x] `app/api/expand/route.ts` 包含鉴权、输入限制和限流相关改动。
- [x] `src/server/services/generation-batch-service.ts` 包含超时退款并发保护相关必要改动。
- [x] `app/login/page.tsx` 包含登录验证码 UI 和状态相关改动。
- [x] `lib/auth-context.tsx` 包含 login captcha 参数相关改动。
- [x] `lib/api-client.ts` 包含错误 payload 透传相关改动。
- [x] `src/server/db/schema.ts` 包含新增表模型。
- [x] `drizzle/0001_init.sql` 包含新增表 SQL。

### 10.3 类型和格式检查项

- [x] 目标文件没有明显 TypeScript 类型错误。
- [x] 目标文件没有未使用 import。
- [x] 目标文件没有未使用变量。
- [x] 新增服务文件没有客户端导入风险。
- [x] Markdown 文件没有明显格式错乱。
- [x] SQL 语句以分号结束。
- [x] SQL 表名和 Drizzle 表名一致。
- [x] SQL 字段名和 Drizzle 字段名一致。

## 11. 人工验收流程

说明：本节是验收步骤，不代表已经执行。

### 11.1 普通登录

- [ ] 使用已存在用户邮箱输入错误密码 1 次。
- [ ] 页面显示通用登录失败信息。
- [ ] 使用同一邮箱继续输入错误密码到第 3 次。
- [ ] 页面出现验证码输入框。
- [ ] 输入错误验证码。
- [ ] 页面继续提示验证码错误或登录失败。
- [ ] 累计失败到第 5 次。
- [ ] 页面显示锁定 10 分钟提示。
- [ ] 锁定期间输入正确密码。
- [ ] 页面仍提示锁定。
- [ ] 锁定过期后输入正确密码。
- [ ] 页面可以登录。

### 11.2 Superadmin

- [ ] 输入错误 superadmin 口令 1 次。
- [ ] 返回 `口令错误`。
- [ ] 连续输入错误口令到第 5 次。
- [ ] 返回 429 锁定提示。
- [ ] 锁定期间输入正确口令。
- [ ] 仍不能登录。
- [ ] 锁定过期后输入正确口令。
- [ ] 可以进入 superadmin 后台。

### 11.3 `/api/expand`

- [ ] 未登录状态请求 `/api/expand`。
- [ ] 响应为未登录。
- [ ] 登录后请求空 input。
- [ ] 响应为输入错误。
- [ ] 登录后请求超过 120 字符 input。
- [ ] 响应为输入过长。
- [ ] 登录后请求合法 input。
- [ ] 响应为词汇拆解结果。
- [ ] 同一用户连续请求超过用户限额。
- [ ] 响应为 429。
- [ ] 同一 IP 连续请求超过 IP 限额。
- [ ] 响应为 429。

### 11.4 批量超时退款

- [ ] 构造或等待一个超时 `processing` 批量任务。
- [ ] 触发批量状态查询或恢复逻辑。
- [ ] 该任务变为 `failed`。
- [ ] 钱包退回对应 credits。
- [ ] 同时触发两次恢复逻辑。
- [ ] 同一个 generation record 只产生一次退款流水。
- [ ] 用户钱包只增加一次退款额度。

## 12. 后续增强 Checklist

这些不属于本轮必须完成，但建议进入后续排期。

### 12.1 登录安全增强

- [ ] 把验证码阈值和锁定阈值配置化。
- [ ] 把锁定时长配置化。
- [ ] 增加后台安全审计列表。
- [ ] 增加登录失败通知。
- [ ] 增加 superadmin 验证码 UI。
- [ ] 增加设备指纹或浏览器指纹。
- [ ] 接入专业验证码服务。

### 12.2 API 成本控制增强

- [ ] `/api/expand` 接入 credits 扣费。
- [ ] `/api/expand` 接入每日免费次数。
- [ ] `/api/expand` 按会员等级区分限额。
- [ ] `/api/expand` 增加用户级审计日志。
- [ ] 所有高成本 AI 接口统一走限流服务。

### 12.3 数据维护增强

- [ ] 增加 `auth_attempts` 清理任务。
- [ ] 增加 `api_rate_events` 清理任务。
- [ ] 给清理任务增加保留天数配置。
- [ ] 给清理任务增加执行日志。
- [ ] 给清理任务增加失败告警。

### 12.4 尚未处理的 review 风险

- [ ] 用户生成图片迁移到私有存储。
- [ ] 水印 Logo 迁移到私有存储。
- [ ] 图片访问改为签名 URL。
- [ ] 图片访问改为鉴权代理。
- [ ] `.gitignore` 增加 `.omx/`。
- [ ] 清理 `.omx/logs` 本地敏感日志。
- [ ] 检查 git 历史是否包含密钥。
- [ ] 轮换已泄露风险的 key。
- [ ] 生产环境强制配置 `SUPERADMIN_PASSWORD_SHA256`。
- [ ] 生产环境强制配置 `SUPERADMIN_SESSION_SECRET`。

## 13. 回滚检查

### 13.1 普通登录验证码回滚

- [ ] 确认是否只回滚前端验证码显示。
- [ ] 确认是否保留后端失败计数。
- [ ] 确认是否保留 `auth_attempts` 表。
- [ ] 回滚后普通登录仍能创建 session。

### 13.2 Superadmin 锁定回滚

- [ ] 确认是否因为误锁需要临时解锁。
- [ ] 如果只是临时解锁，优先删除 `superadmin_login` 记录。
- [ ] 不优先删除整张 `auth_attempts` 表。
- [ ] 回滚后 no-store headers 仍保留。

### 13.3 `/api/expand` 限流回滚

- [ ] 优先调大限额，而不是删除 `requireUser()`。
- [ ] 如果回滚限流，保留输入长度限制。
- [ ] 如果回滚限流，保留登录校验。
- [ ] 确认回滚后不会重新暴露公开刷额度风险。

### 13.4 批量退款保护回滚

- [ ] 不建议回滚事务内锁行重读。
- [ ] 如必须回滚，先确认重复退款风险是否可接受。
- [ ] 回滚后检查钱包流水是否可能重复产生。
