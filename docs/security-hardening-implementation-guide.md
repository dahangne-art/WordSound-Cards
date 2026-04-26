# 登录与接口防刷安全加固实施手册

日期：2026-04-26

本文档记录本轮安全检查中已经推进的加固项、每一项的接入方式、快速推进顺序、检查模块和后续风险队列。

本轮明确处理：

- `/api/expand` 公开 AI 接口可被刷额度。
- 批量生成超时任务可能重复退款。
- 普通用户登录多次失败后要求验证码，并在连续失败后锁定。
- Superadmin 口令连续错误 5 次后暂停 10 分钟登录。

本轮明确暂不处理：

- 用户图片和水印文件公开资源问题。
- `.omx/` 日志和历史密钥清理问题。
- Superadmin 默认口令和弱兜底密钥的生产强制失败问题。

## 1. 总体目标

### 1.1 安全目标

- 防止未登录用户直接调用文本模型接口消耗上游额度。
- 防止登录接口被无限爆破。
- 防止 superadmin 口令被高频撞库。
- 防止批量任务超时恢复逻辑在并发情况下重复退积分。
- 所有防刷规则尽量落库，避免多实例部署时只在单进程内存生效。
- 保持改动小、可回滚、可单独验证。

### 1.2 非目标

- 不在本轮改造图片访问权限。
- 不在本轮迁移公开上传目录或 CDN 访问策略。
- 不在本轮强制生产环境缺少 `SUPERADMIN_PASSWORD_SHA256` 时启动失败。
- 不在本轮清理 `.omx/` 本地历史日志。
- 不在本轮新增第三方验证码服务。
- 不在本轮引入新依赖。

## 2. 已改动文件总览

### 2.1 登录防刷

- `src/server/services/auth-guard-service.ts`
  - 新增登录失败计数、验证码签发和验证、锁定状态判断。
  - 支持两个 scope：`user_login` 和 `superadmin_login`。
  - 普通登录失败 3 次后要求验证码。
  - 普通登录或 superadmin 登录失败 5 次后创建锁定记录。
  - 锁定有效期为 10 分钟。

- `app/api/auth/login/route.ts`
  - 接入登录失败记录。
  - 接入验证码校验。
  - 登录成功后清理当前账号的失败记录。
  - 使用 `getRequestIp(request)` 统一取客户端 IP。

- `app/api/admin-superadmin/login/route.ts`
  - 接入 superadmin 口令失败记录。
  - 失败 5 次后返回 429。
  - 登录成功后清理失败记录。

- `app/login/page.tsx`
  - 普通登录失败到阈值后显示算术验证码。
  - 提交登录时携带 `captchaToken` 和 `captchaAnswer`。
  - 切换账号或进入注册模式时清理验证码状态。

- `lib/auth-context.tsx`
  - `login(email, password, captcha?)` 支持可选验证码参数。

- `lib/api-client.ts`
  - `ApiError` 保留服务端原始错误 payload，前端可以读取 `captchaRequired` 和 `captcha`。

### 2.2 AI 接口防刷

- `src/server/services/api-rate-limit-service.ts`
  - 新增数据库事件式限流服务。
  - 当前 scope 为 `expand_scene`。
  - 支持按用户和按 IP 统计窗口内调用次数。

- `app/api/expand/route.ts`
  - 调用文本模型前必须 `requireUser()`。
  - 输入主题限制为 120 字符。
  - 10 分钟内每用户最多 20 次。
  - 10 分钟内每 IP 最多 60 次。
  - 超限返回 429 和 `retryAfterSeconds`。

### 2.3 批量退款并发保护

- `src/server/services/generation-batch-service.ts`
  - `reconcileStaleBatchItems(batchId)` 在事务内重新读取并锁定记录。
  - 只有记录仍然是 `processing` 且仍然超过超时 cutoff，才标记失败并退款。
  - 如果另一个请求已经处理过该记录，当前事务直接跳过，不再退款。

### 2.4 数据库结构

- `src/server/db/schema.ts`
  - 新增 `authAttempts` 表模型。
  - 新增 `apiRateEvents` 表模型。

- `drizzle/0001_init.sql`
  - 新增 `auth_attempts` 表。
  - 新增 `api_rate_events` 表。
  - 项目现有 `ensureDatabaseSchema()` 会读取此 SQL 并执行 `CREATE TABLE IF NOT EXISTS`。

## 3. 登录防刷实现细节

### 3.1 数据表：`auth_attempts`

用途：

- 记录登录失败事件。
- 记录锁定事件。
- 同时支持按账号和按 IP 统计。

字段：

- `id`：自增主键。
- `scope`：防刷范围，例如 `user_login`、`superadmin_login`。
- `identifier`：账号标识。普通登录为邮箱，superadmin 为固定值 `superadmin`。
- `client_ip`：客户端 IP。
- `reason`：失败原因，例如 `password`、`captcha`、`lock`。
- `created_at`：事件时间。

索引：

- `idx_auth_attempts_scope_identifier_created`
  - 用于按账号统计最近失败次数。
- `idx_auth_attempts_scope_ip_created`
  - 用于按 IP 统计最近失败次数。

### 3.2 服务层：`auth-guard-service.ts`

核心常量：

```ts
const AUTH_WINDOW_MINUTES = 10
const CAPTCHA_THRESHOLD = 3
const LOCK_THRESHOLD = 5
const LOCK_SECONDS = 10 * 60
const CAPTCHA_TTL_SECONDS = 10 * 60
```

行为说明：

- 最近 10 分钟内失败次数达到 3 次后，普通用户登录要求验证码。
- 最近 10 分钟内失败次数达到 5 次后，写入一条 `reason = "lock"` 的锁定事件。
- 锁定事件写入后，从锁定事件创建时间开始暂停 10 分钟。
- 锁定判断同时看账号和 IP。任一维度命中都会锁。
- 验证码是服务端签名的算术题 token，不需要额外建验证码表。
- token 使用 `SESSION_SECRET` 做 HMAC 签名。
- 验证答案时使用 `crypto.timingSafeEqual` 降低比较侧信道风险。

对外函数：

- `assertAuthAllowed(input)`
  - 登录尝试前调用。
  - 如果当前账号/IP 已锁定，抛出 `AuthLockedError`。

- `recordAuthFailure(input)`
  - 密码错误或验证码错误后调用。
  - 写入失败事件。
  - 如果达到锁定阈值，写入锁定事件。
  - 返回最新状态。

- `clearAuthFailures(input)`
  - 登录成功后调用。
  - 清理当前账号的历史失败记录。

- `createAuthCaptcha(input)`
  - 创建算术验证码题目和签名 token。

- `verifyAuthCaptcha(input)`
  - 校验 token、签名、过期时间、scope、identifier 和答案。

### 3.3 普通登录 API 接入方式

目标文件：

- `app/api/auth/login/route.ts`

接入顺序：

1. 解析请求体。
2. 获取客户端 IP。
3. 构造 guard input。
4. 调用 `assertAuthAllowed()`。
5. 如果当前状态要求验证码，先验证验证码。
6. 验证码错误时调用 `recordAuthFailure()`。
7. 调用 `authenticateUser()` 验证账号密码。
8. 密码错误时调用 `recordAuthFailure()`。
9. 如果失败次数达到验证码阈值，返回验证码 payload。
10. 如果失败次数达到锁定阈值，返回 429。
11. 登录成功后调用 `clearAuthFailures()`。
12. 创建用户 session。

请求体新增字段：

```json
{
  "email": "teacher@example.com",
  "password": "password",
  "captchaToken": "optional-token",
  "captchaAnswer": "optional-answer"
}
```

验证码响应示例：

```json
{
  "success": false,
  "message": "账号或密码不正确",
  "captchaRequired": true,
  "captcha": {
    "question": "4 + 7 = ?",
    "token": "signed-token"
  }
}
```

锁定响应示例：

```json
{
  "success": false,
  "message": "错误次数过多，请 10 分钟后再试",
  "retryAfterSeconds": 600
}
```

### 3.4 前端登录页接入方式

目标文件：

- `app/login/page.tsx`
- `lib/auth-context.tsx`
- `lib/api-client.ts`

接入点：

- `ApiError` 增加 `data` 字段，用于保留接口返回的 `captchaRequired` 和 `captcha`。
- `login()` 方法增加第三个可选参数。
- 登录页新增状态：
  - `loginCaptcha`
  - `captchaAnswer`
- 捕获 `ApiError` 后，如果 `err.data.captchaRequired === true`，显示验证码输入框。
- 提交登录时，如果当前有验证码，带上 token 和答案。
- 切换邮箱时清理验证码，避免一个邮箱的 token 被带到另一个邮箱。
- 切换到注册模式时清理验证码。

前端显示规则：

- 默认不显示验证码。
- 接口要求验证码后才显示。
- 429 锁定后隐藏验证码，只显示锁定提示。

## 4. Superadmin 登录锁定实现细节

### 4.1 需求

用户要求：

- superadmin 口令匹配失败 5 次后暂停 10 分钟登录。
- 本轮不处理默认口令和兜底密钥。

### 4.2 接入文件

目标文件：

- `app/api/admin-superadmin/login/route.ts`

接入顺序：

1. 解析请求体。
2. 构造 guard input：

```ts
{
  scope: "superadmin_login",
  identifier: "superadmin",
  clientIp: getRequestIp(request),
}
```

3. 调用 `assertAuthAllowed()`。
4. 调用 `isValidSuperadminPassword()`。
5. 如果口令错误，调用 `recordAuthFailure()`。
6. 如果触发锁定，返回 429。
7. 如果口令正确，调用 `clearAuthFailures()`。
8. 创建 superadmin session。

### 4.3 为什么 superadmin 不加验证码

本轮只实现用户明确要求的 superadmin 锁定：

- 5 次错误锁 10 分钟。
- 不新增 superadmin 验证码 UI。
- 不改变 superadmin 默认口令策略。

后续如果要加验证码，建议复用 `auth-guard-service.ts` 的 `createAuthCaptcha()` 和 `verifyAuthCaptcha()`，但需要同时改 superadmin 登录页面。

## 5. `/api/expand` AI 接口加固

### 5.1 原风险

原接口风险：

- 未登录用户可以直接调用。
- 没有输入长度限制。
- 没有限流。
- 请求会直接触发文本模型调用，导致上游 API 额度可被恶意消耗。

### 5.2 当前修复

目标文件：

- `app/api/expand/route.ts`
- `src/server/services/api-rate-limit-service.ts`

修复策略：

- 调用模型前先执行 `requireUser()`。
- 主题 `input` trim 后不能为空。
- 主题最大 120 字符。
- 写入 `api_rate_events` 限流事件。
- 超限直接返回 429，不调用上游模型。

当前限流参数：

```ts
windowSeconds: 10 * 60
maxPerIdentifier: 20
maxPerIp: 60
```

含义：

- 单用户 10 分钟最多 20 次。
- 单 IP 10 分钟最多 60 次。

### 5.3 数据表：`api_rate_events`

用途：

- 记录敏感 API 的调用事件。
- 支持多实例部署下的共享限流。

字段：

- `id`：自增主键。
- `scope`：接口范围，当前为 `expand_scene`。
- `identifier`：调用者标识，当前为用户 ID。
- `client_ip`：客户端 IP。
- `created_at`：事件时间。

索引：

- `idx_api_rate_events_scope_identifier_created`
- `idx_api_rate_events_scope_ip_created`

### 5.4 后续可选增强

如果这个接口成本继续升高，建议进一步做：

- 接入用户 credits 扣费或每日免费次数。
- 按会员等级配置不同限额。
- 给 `api_rate_events` 加定期清理任务。
- 把限流配置提到 `src/server/config/business.ts` 或环境变量。
- 为模型接口增加 request id 和用户 id 的审计日志。

## 6. 批量超时重复退款修复

### 6.1 原风险

原逻辑：

1. 先查询 `staleItems`。
2. 遍历每个 item。
3. 在事务里 update `processing -> failed`。
4. 无条件调用 `applyWalletChange()` 退款。

并发风险：

- 两个请求几乎同时查到同一批 stale item。
- 第一个请求更新成功并退款。
- 第二个请求进入事务后 update 已经匹配不到 `processing`。
- 但第二个请求仍继续调用退款逻辑。
- 结果同一个失败项可能被重复退 credits。

### 6.2 当前修复

目标函数：

- `src/server/services/generation-batch-service.ts`
- `reconcileStaleBatchItems(batchId)`

修复方式：

- 保留外层 stale item 查询作为候选集合。
- 对每个候选 item，在事务内重新读取：

```ts
const [lockedItem] = await tx
  .select()
  .from(generationRecords)
  .where(
    and(
      eq(generationRecords.id, item.id),
      eq(generationRecords.status, "processing"),
      lte(generationRecords.startedAt, cutoff),
    ),
  )
  .limit(1)
  .for("update")
```

- 如果 `lockedItem` 不存在，说明已经被其他事务处理，直接 return。
- 如果存在，使用 `lockedItem` 的数据做 update 和退款。

### 6.3 为什么用事务内锁行重读

好处：

- 不依赖 Drizzle update 返回 affected rows 的具体类型。
- 退款使用锁定后的最新行数据。
- 并发请求会在同一行上串行化。
- 第二个事务醒来后会重新判断状态，避免重复退款。

检查点：

- update 条件仍保留 `status = "processing"`。
- refund 使用 `lockedItem.id`、`lockedItem.userId`、`lockedItem.costCredits`。
- stale 条件在事务内再次包含 `startedAt <= cutoff`。

## 7. 数据库上线步骤

### 7.1 本轮新增表

新增表：

- `auth_attempts`
- `api_rate_events`

### 7.2 本地开发环境

项目现有服务入口会调用 `ensureDatabaseSchema()` 的路径，会读取：

- `drizzle/0001_init.sql`

然后执行：

- `CREATE TABLE IF NOT EXISTS`
- `ALTER TABLE ... ADD COLUMN`
- `ALTER TABLE ... ADD KEY`

因此本轮新增表可以通过现有自动建表流程创建。

### 7.3 生产环境建议

上线前建议执行一次：

```bash
pnpm db:init
```

或使用部署环境已有的数据库初始化流程，确保新表存在。

如果生产不允许应用启动时自动 DDL，至少手工执行：

```sql
CREATE TABLE IF NOT EXISTS `auth_attempts` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `scope` VARCHAR(40) NOT NULL,
  `identifier` VARCHAR(191) NOT NULL,
  `client_ip` VARCHAR(64) NULL,
  `reason` VARCHAR(50) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_auth_attempts_scope_identifier_created` (`scope`, `identifier`, `created_at`),
  KEY `idx_auth_attempts_scope_ip_created` (`scope`, `client_ip`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `api_rate_events` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `scope` VARCHAR(40) NOT NULL,
  `identifier` VARCHAR(191) NOT NULL,
  `client_ip` VARCHAR(64) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_api_rate_events_scope_identifier_created` (`scope`, `identifier`, `created_at`),
  KEY `idx_api_rate_events_scope_ip_created` (`scope`, `client_ip`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 7.4 数据增长风险

这两个表都是事件表，会持续增长。

短期可接受，因为只记录登录失败和敏感 API 调用。

后续建议加清理任务：

```sql
DELETE FROM `auth_attempts`
WHERE `created_at` < NOW(3) - INTERVAL 30 DAY;

DELETE FROM `api_rate_events`
WHERE `created_at` < NOW(3) - INTERVAL 7 DAY;
```

如果数据库时区不是 `+08:00`，需要按项目的 `SQL_TIME_ZONE` 校准清理 SQL。

## 8. 快速推进路径

### 8.1 最小可上线路径

按这个顺序推进最快：

1. 合并数据库表结构：
   - `auth_attempts`
   - `api_rate_events`

2. 合并服务层：
   - `auth-guard-service.ts`
   - `api-rate-limit-service.ts`

3. 合并 API：
   - 普通登录 API。
   - superadmin 登录 API。
   - `/api/expand`。
   - 批量超时恢复。

4. 合并前端：
   - `ApiError.data`。
   - `login()` 可选验证码参数。
   - 登录页验证码输入框。

5. 跑检查命令。

6. 部署。

7. 手工验证登录失败、验证码、锁定、AI 接口限流。

### 8.2 半天内推进版本

半天内必须完成：

- 数据表创建。
- 登录失败计数。
- superadmin 锁定。
- `/api/expand` 登录校验和限流。
- 批量退款并发保护。
- 手工验证关键路径。

可以延后：

- 清理任务。
- 限流后台配置化。
- superadmin 验证码 UI。
- 生产强制密钥校验。

### 8.3 一天内推进版本

一天内建议额外补：

- 事件表定期清理。
- 针对 `auth-guard-service.ts` 增加单元测试。
- 针对 `api-rate-limit-service.ts` 增加单元测试。
- 给 `/api/expand` 加用户 credits 配额。
- 给 superadmin 登录页补验证码。
- 对登录失败和锁定写入安全审计日志。

## 9. 检查模块

本模块用于每次修改后快速检查是否漏接。

### 9.1 代码结构检查

- [x] `auth_attempts` 表已加入 `drizzle/0001_init.sql`。
- [x] `authAttempts` 已加入 `src/server/db/schema.ts`。
- [x] `api_rate_events` 表已加入 `drizzle/0001_init.sql`。
- [x] `apiRateEvents` 已加入 `src/server/db/schema.ts`。
- [x] `auth-guard-service.ts` 使用 `server-only`。
- [x] `api-rate-limit-service.ts` 使用 `server-only`。
- [x] 普通登录 API 调用 `assertAuthAllowed()`。
- [x] 普通登录密码错误调用 `recordAuthFailure()`。
- [x] 普通登录验证码错误调用 `recordAuthFailure()`。
- [x] 普通登录成功调用 `clearAuthFailures()`。
- [x] superadmin 登录 API 调用 `assertAuthAllowed()`。
- [x] superadmin 口令错误调用 `recordAuthFailure()`。
- [x] superadmin 登录成功调用 `clearAuthFailures()`。
- [x] `/api/expand` 调用 `requireUser()`。
- [x] `/api/expand` 调用 `recordApiRateLimitedEvent()`。
- [x] `/api/expand` 在调用模型前完成登录校验和限流。
- [x] 批量超时退款在事务内 `.for("update")` 锁行。

### 9.2 普通登录手工检查

准备：

- 使用一个已存在用户邮箱。
- 输入错误密码。

步骤：

- [ ] 第 1 次错误密码，返回 `账号或密码不正确`。
- [ ] 第 2 次错误密码，返回 `账号或密码不正确`。
- [ ] 第 3 次错误密码，返回 `captchaRequired: true`。
- [ ] 前端显示验证码题目。
- [ ] 验证码填错，仍返回验证码。
- [ ] 累计到第 5 次失败，返回 429。
- [ ] 429 响应包含 `retryAfterSeconds`。
- [ ] 锁定期间输入正确密码仍不能登录。
- [ ] 等待 10 分钟后输入正确密码可以登录。
- [ ] 登录成功后同账号失败记录被清理。

### 9.3 Superadmin 手工检查

准备：

- 打开 superadmin 登录页。
- 输入错误口令。

步骤：

- [ ] 第 1 次到第 4 次错误，返回 `口令错误`。
- [ ] 第 5 次错误，返回 429。
- [ ] 锁定期间输入正确口令仍不能登录。
- [ ] 10 分钟后正确口令可以登录。
- [ ] 正确登录后失败记录被清理。

### 9.4 `/api/expand` 手工检查

未登录状态：

- [ ] 请求 `/api/expand` 返回 401。
- [ ] 不触发上游模型调用。

登录状态：

- [ ] 空 input 返回 400。
- [ ] 超过 120 字符返回 400。
- [ ] 合法 input 可以返回拆词结果。
- [ ] 单用户 10 分钟超过 20 次返回 429。
- [ ] 单 IP 10 分钟超过 60 次返回 429。
- [ ] 429 响应包含 `retryAfterSeconds`。

### 9.5 批量退款并发检查

手工构造较麻烦，建议检查代码路径：

- [ ] `staleItems` 只是候选列表。
- [ ] 每个 item 在事务里重新 select。
- [ ] select 条件包含 `id`。
- [ ] select 条件包含 `status = "processing"`。
- [ ] select 条件包含 `startedAt <= cutoff`。
- [ ] select 后调用 `.for("update")`。
- [ ] `!lockedItem` 时直接 return。
- [ ] 退款使用 `lockedItem` 而不是外层 `item`。

如果要做数据库级并发测试：

1. 创建一个 `processing` 且 `started_at` 早于 cutoff 的批量记录。
2. 并发触发两次 `getGenerationBatchByNo(..., { reconcileStale: true })` 或对应接口。
3. 检查 `credit_ledger` 里该 `related_generation_id` 的 `generation_refund` 只有一条。
4. 检查钱包余额只增加一次。

### 9.6 命令检查

代码格式检查：

```bash
git diff --check -- app/api/auth/login/route.ts app/api/admin-superadmin/login/route.ts app/api/expand/route.ts app/login/page.tsx lib/api-client.ts lib/auth-context.tsx src/server/services/auth-guard-service.ts src/server/services/api-rate-limit-service.ts src/server/services/generation-batch-service.ts src/server/db/schema.ts drizzle/0001_init.sql
```

类型检查：

```bash
pnpm exec tsc --noEmit
```

当前注意：

- 当前全量类型检查可通过；本机使用 `.\\node_modules\\.bin\\tsc.cmd --noEmit` 执行。
- 如果使用 `pnpm exec tsc --noEmit` 遇到 PATH 解析问题，可直接调用本地 `.bin` 下的 `tsc.cmd`。

Lint：

```bash
pnpm lint
```

当前注意：

- 当前项目 `package.json` 有 `lint` 脚本。
- 但本地 `eslint` 可执行文件缺失，所以命令会失败。
- 需要补齐 ESLint 依赖或调整 lint 工具链后才能作为阻断检查。

## 10. 回滚方式

### 10.1 回滚普通登录验证码

需要回滚：

- `app/api/auth/login/route.ts`
- `app/login/page.tsx`
- `lib/auth-context.tsx`
- `lib/api-client.ts`

不建议删除 `auth_attempts` 表，因为已有数据不会影响正常登录，保留更安全。

### 10.2 回滚 superadmin 锁定

需要回滚：

- `app/api/admin-superadmin/login/route.ts`

不建议回滚，除非误锁导致无法进入后台。

应急解锁 SQL：

```sql
DELETE FROM `auth_attempts`
WHERE `scope` = 'superadmin_login';
```

### 10.3 回滚 `/api/expand` 限流

需要回滚：

- `app/api/expand/route.ts`
- `src/server/services/api-rate-limit-service.ts`

不建议回滚 `requireUser()`，因为这是防止刷额度的核心保护。

如果只是误伤，可以临时调大：

- `maxPerIdentifier`
- `maxPerIp`
- `windowSeconds`

### 10.4 回滚批量退款并发保护

需要回滚：

- `src/server/services/generation-batch-service.ts`

不建议回滚。该改动只缩小退款触发条件，不改变正常超时退款行为。

## 11. 后续安全队列

这些是 review 中仍然存在、但本轮按要求暂不处理的事项。

### 11.1 用户图片和水印文件公开

风险：

- API 鉴权只能保护接口，不能保护真实文件 URL。
- URL 泄露后任何人可访问。
- 如果文件名可预测，风险更高。

建议方案：

- 私有对象存储。
- 短期签名 URL。
- 鉴权代理下载。
- 用户维度对象 key 隔离。
- 禁止长期 public cache 存放敏感素材。

快速推进：

1. 先统计所有生成图和水印 logo 的存储路径。
2. 区分公开素材和用户私有素材。
3. 新增鉴权代理 route。
4. 前端不再直接展示原始对象存储 URL。
5. 存储层改为 private bucket 或非 public 目录。

### 11.2 `.omx/` 日志和密钥泄露

风险：

- 本地 `.omx/logs` 可能包含真实 API key。
- 如果误提交或被打包上传，会泄露三方密钥。

建议方案：

- `.gitignore` 增加 `.omx/`。
- 清理本机日志。
- 检查 git 历史。
- 轮换已出现过的 key。
- CI 加 secret scanning。

快速推进：

1. 先加 `.omx/` 到 `.gitignore`。
2. 用 secret scanning 检查仓库。
3. 轮换 OpenAI、七牛、短信、微信等密钥。
4. 删除本地敏感日志。
5. 发布事故记录。

### 11.3 Superadmin 默认口令和兜底密钥

风险：

- 生产环境如果使用默认口令，攻击者可直接进入后台。
- 如果 session secret 可预测，可能伪造 session。

建议方案：

- 生产环境缺少 `SUPERADMIN_PASSWORD_SHA256` 直接启动失败。
- 生产环境缺少 `SUPERADMIN_SESSION_SECRET` 直接启动失败。
- 不再从普通 `SESSION_SECRET` 派生 superadmin secret。
- superadmin 登录增加验证码。
- superadmin session 缩短有效期。

快速推进：

1. 修改 env 校验。
2. 修改 `superadmin-session.ts`，禁止生产 fallback。
3. 更新 `.env.example`。
4. 更新部署文档。
5. 部署前确认生产环境变量已配置。

## 12. 风险和注意事项

### 12.1 登录失败记录按账号清理

当前登录成功后清理当前账号的失败记录，不清理整个 IP 的失败记录。

原因：

- 避免一个用户登录成功后清掉同 IP 下其他账号的攻击痕迹。
- 保持账号维度更可控。

影响：

- 如果同一 IP 下多账号持续失败，IP 维度仍可能触发防刷。

### 12.2 算术验证码不是强验证码服务

当前验证码是轻量算术题，目标是提高脚本刷登录成本。

它不能替代：

- 图形验证码服务。
- 行为验证码。
- WAF。
- 设备指纹。

如果登录攻击明显增加，建议接入专业验证码或边缘层限流。

### 12.3 限流事件表需要清理

`auth_attempts` 和 `api_rate_events` 会增长。

短期风险较低，但长期需要清理任务。

建议：

- `auth_attempts` 保留 30 天。
- `api_rate_events` 保留 7 天。

### 12.4 `/api/expand` 暂未扣费

本轮只做登录校验、长度限制和限流。

如果 AI 文本接口成本明显，应继续加：

- 用户配额。
- credits 扣费。
- 会员等级限制。
- 每日免费次数。

## 13. 验收结论模板

上线前可以按下面模板记录：

```md
## 安全加固验收记录

日期：
环境：
提交：

### 数据库

- [ ] auth_attempts 已存在
- [ ] api_rate_events 已存在

### 普通登录

- [ ] 3 次失败后出现验证码
- [ ] 5 次失败后锁定 10 分钟
- [ ] 正确登录后清理失败记录

### Superadmin

- [ ] 5 次错误口令后锁定 10 分钟
- [ ] 正确登录后清理失败记录

### AI 接口

- [ ] 未登录不能调用 /api/expand
- [ ] input 超长被拒绝
- [ ] 超限返回 429

### 批量退款

- [ ] 超时失败仍能退款一次
- [ ] 并发恢复不会重复退款

### 命令

- [ ] git diff --check 通过
- [ ] pnpm exec tsc --noEmit 通过，或记录无关阻断
- [ ] pnpm lint 通过，或记录工具链阻断
```

## 14. 当前状态摘要

当前代码已经完成：

- 普通登录验证码和锁定。
- Superadmin 5 次错误锁定。
- `/api/expand` 登录校验、长度限制和限流。
- 批量超时退款并发保护。
- 两张事件表的 schema 和初始化 SQL。

当前验证状态：

- `git diff --check` 已通过。
- `.\\node_modules\\.bin\\tsc.cmd --noEmit` 已通过。
- `pnpm build` 已通过。
- `pnpm lint` 因本地缺少 `eslint` 可执行文件失败，不是当前安全改动的代码错误。

下一步建议：

1. 补齐 ESLint 工具链，让 `pnpm lint` 可以作为阻断检查。
2. 上线前确认生产库创建了 `auth_attempts` 和 `api_rate_events`。
3. 手工跑完第 9 节检查模块中的真实账号、真实 superadmin、真实数据库验收项。
4. 后续排期处理图片私有化、`.omx/` 密钥日志和 superadmin 生产密钥强制校验。
