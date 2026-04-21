# 单词卡片后端、支付与后台实施手册

更新时间：2026-04-21

这份文档是 `单词卡片` 项目的一期落地实施手册，目标不是概念讨论，而是指导开发按顺序把“真实登录、真实数据库、真实支付、真实后台”完整接进去。

文档默认采用以下方案：

- 前后端：`Next.js App Router + Route Handlers`
- 数据库：`MySQL`
- ORM：`Drizzle ORM + mysql2`
- 支付：微信扫码支付优先
- 后台：内嵌在同一个 `Next.js` 项目中
- 商业模式：积分制，不做包月日额度
- 一期范围：用户、会话、套餐、钱包、积分账本、订单、支付回调、生成记录、后台管理

不采用以下方案：

- 不引入芋道作为一期底座
- 不拆 Python 作为主后端
- 不用 `CSV / GAS / 表格 / Notion` 承载订单、支付、余额
- 不沿用 `localStorage` 做正式登录和充值

---

## 1. 一期目标

把当前演示态的单词卡片项目，升级为可上线的业务版本，至少具备以下能力：

- 用户可注册、登录、退出
- 用户拥有真实账户与积分余额
- 用户可购买充值套餐
- 用户可发起微信支付并在支付成功后自动到账
- 用户每次生成单词卡片都会真实扣积分
- 用户可查看自己的充值记录与生成历史
- 管理员可在后台查看用户、订单、积分流水、生成记录、套餐
- 后台支持人工补积分、人工补单，并留下审计日志

一期不要求：

- 不要求复杂客服系统
- 不要求完整聊天系统
- 不要求退款自动化
- 不要求多支付渠道并行
- 不要求复杂多角色权限系统

---

## 2. 当前项目现状

当前 `单词卡片` 已经有以下前端基础：

- 登录页：`/login`
- 仪表盘：`/dashboard`
- 充值页：`/dashboard/recharge`
- 充值记录：`/dashboard/recharges`
- 生成历史：`/dashboard/history`
- 生成流程：主页输入主题后调用 `expand` 和 `generate`

但这些能力目前仍是演示态：

- 登录、注册、余额、充值记录、生成历史都保存在浏览器 `localStorage`
- 充值是前端直接模拟到账
- 生成扣费发生在前端
- 没有数据库
- 没有订单表
- 没有支付回调
- 没有真实后台

一期改造的核心，就是把这些演示逻辑替换为真实服务端逻辑。

---

## 3. 核心决策

### 3.1 为什么继续用 Next.js，不额外拆后端

原因：

- 当前项目已经在使用 `app/api/*` 作为服务端能力入口
- 同一个项目里同时维护页面和 API，上手最快
- 一期的业务复杂度还没有高到必须拆独立后端
- 支付、订单、积分、生成记录都可以在 `Route Handlers` 内完成

结论：

- 一期先做“单仓一体化”
- 等用户量、后台复杂度和团队规模起来，再评估拆分

### 3.2 为什么不用芋道

芋道适合“复杂后台、多人协作、角色权限和系统配置很多”的项目。

本项目一期更适合：

- 快速落地
- 业务链路清晰
- 前后台一体
- 支付与生成流程先跑通

如果过早引入芋道，会增加：

- 额外后端体系
- 额外鉴权边界
- 额外部署复杂度
- 前后台协作成本

所以一期不采用。

### 3.3 为什么不用 Python 主后端

Python 不是不行，而是现在不必要。

一期优先级最高的是：

- 真实登录
- 真实订单
- 真实支付
- 真实钱包
- 真实后台

这些都更适合直接在当前 `Next.js` 项目里完成。

Python 可以留给后续：

- OCR
- 异步图片处理
- 批量任务
- 复杂 AI 工作流

### 3.4 为什么采用积分制

`单词卡片` 项目天然更适合积分制，而不是“VIP 每日额度”。

原因：

- 用户认知更直接：充多少、用多少
- 支付闭环更清晰：充值套餐直接对应积分
- 生成型产品更适合按次消耗
- 后续可扩展赠送积分、活动积分、补积分

默认规则：

- 注册赠送：`50 credits`
- 单次生成：`10 credits`
- 套餐先做 3 档

---

## 4. 目标架构

### 4.1 总体结构

```mermaid
flowchart TD
  U[用户前端页面] --> N[Next.js 页面层]
  N --> API[Next.js Route Handlers]
  API --> SVC[Server Services]
  SVC --> DB[(MySQL)]
  SVC --> WX[微信支付]
  SVC --> OSS[对象存储]
  SVC --> AI[Expand / Generate 模型接口]
  API --> ADMIN[内嵌 Admin 页面]
```

### 4.2 关键原则

- 所有业务真数据都进 `MySQL`
- 金额统一以“分”为单位存储
- 积分变动必须写账本
- 支付是否到账以“回调验签成功”为准
- 余额扣减必须发生在服务端
- 后台人工操作必须写审计日志
- 图片结果不长期保留 `data:` 地址，正式版要存对象存储

---

## 5. 建议目录规划

下面是建议的一期代码组织方式。不是必须完全一致，但最好保持模块边界清楚。

```text
app/
  api/
    auth/
      register/route.ts
      login/route.ts
      logout/route.ts
    me/route.ts
    packages/route.ts
    wallet/
      route.ts
      ledger/route.ts
    orders/
      route.ts
      [orderNo]/route.ts
    payments/
      wechat/
        native/route.ts
        notify/route.ts
    generations/
      route.ts
      [generationNo]/route.ts
    admin/
      stats/route.ts
      users/route.ts
      orders/route.ts
      ledger/route.ts
      generations/route.ts
      packages/route.ts
      wallet/
        adjust/route.ts
      orders/
        [orderNo]/
          mark-paid/route.ts

  admin/
    page.tsx
    users/page.tsx
    orders/page.tsx
    ledger/page.tsx
    generations/page.tsx
    packages/page.tsx

src/
  server/
    db/
      index.ts
      schema.ts
      relations.ts
    auth/
      session.ts
      password.ts
      cookies.ts
    services/
      user-service.ts
      wallet-service.ts
      package-service.ts
      order-service.ts
      payment-service.ts
      generation-service.ts
      admin-service.ts
    repositories/
      ...
    integrations/
      wechat/
      storage/
      ai/
    utils/
      id.ts
      money.ts
      response.ts
      validator.ts

drizzle/
  0001_init.sql
  meta/...
```

### 5.1 为什么推荐加 `src/server`

不要把业务逻辑全部写死在 `route.ts` 里。

推荐做法：

- `route.ts` 只负责：
  - 解析请求
  - 鉴权
  - 调 service
  - 返回响应
- 真正的业务逻辑放到 `src/server/services/*`

这样后面：

- 好测试
- 好拆模块
- 好维护
- 好给后台复用

---

## 6. 环境变量规划

建议最少准备以下环境变量：

```env
DATABASE_URL=mysql://user:password@host:3306/dbname

APP_BASE_URL=https://your-domain.com
SESSION_COOKIE_NAME=word_cards_session
SESSION_SECRET=replace-with-long-random-secret

WX_APP_ID=
WX_MCH_ID=
WX_API_V3_KEY=
WX_PRIVATE_KEY=
WX_SERIAL_NO=
WX_PLATFORM_CERT=
WX_NOTIFY_URL=https://your-domain.com/api/payments/wechat/notify

STORAGE_PROVIDER=s3
STORAGE_BUCKET=
STORAGE_REGION=
STORAGE_ACCESS_KEY_ID=
STORAGE_SECRET_ACCESS_KEY=
STORAGE_PUBLIC_BASE_URL=

OPENAI_API_KEY=
NEWAPI_API_KEY=
```

说明：

- 微信支付配置不要写死在代码里
- 证书和密钥不要提交到仓库
- `DATABASE_URL` 直接连接你现有 `MySQL`

---

## 7. 数据库模型设计

以下是一期正式表。

### 7.1 `users`

用途：

- 用户主表
- 承载邮箱、密码、角色、状态

关键字段：

- `role`：`user/admin`
- `status`：`active/disabled`

注意：

- 邮箱唯一
- 不存明文密码

### 7.2 `user_sessions`

用途：

- 保存登录态
- 支持退出当前设备
- 支持退出全部设备
- 支持风控排查

注意：

- 前端使用 `HttpOnly Cookie`
- 不再使用 `localStorage` 持久化正式 token

### 7.3 `credit_packages`

用途：

- 充值套餐配置

注意：

- 金额用 `price_fen`
- 套餐支持上下架
- 套餐支持“推荐”

### 7.4 `wallets`

用途：

- 当前余额快照
- 提高查询性能

注意：

- 不能只靠这张表追溯
- 真正的变动明细在 `credit_ledger`

### 7.5 `credit_ledger`

用途：

- 所有积分变动流水
- 审计依据

这是整个系统最重要的表之一。

典型 `change_type`：

- `register_gift`
- `recharge`
- `generation_consume`
- `generation_refund`
- `admin_adjust`

建议约定：

- `credits` 永远存正数
- 用 `direction` 表示 `in/out`

### 7.6 `orders`

用途：

- 业务订单主表

典型状态：

- `pending`
- `paid`
- `closed`
- `failed`
- `refunded`

注意：

- 必须保留套餐快照，如 `package_name_snapshot`
- 必须有 `expired_at`
- 必须支持后续补单

### 7.7 `payment_transactions`

用途：

- 每次支付尝试
- 对应微信下单结果

为什么不能只用 `orders`：

- 一个订单可能会重新拉起二维码
- 一个订单可能会有多次支付尝试

建议：

- 保留 `attempt_no`
- 保留 `out_trade_no`
- 保留渠道原始请求和响应

### 7.8 `payment_callbacks`

用途：

- 保存每次支付回调原始内容
- 记录验签结果和处理结果

注意：

- 原始 body 必须留存
- headers 也建议落库
- 回调处理必须幂等

### 7.9 `generation_records`

用途：

- 每次生成卡片的完整记录

包括：

- 主题
- 风格
- 扣了多少积分
- 成功还是失败
- 图片地址
- 失败原因
- AI 中间结果

建议：

- 增加 `request_id`
- 用于防重复提交和接口幂等

### 7.10 `admin_action_logs`

用途：

- 管理员所有关键操作留痕

必须记录的操作：

- 人工加积分
- 人工减积分
- 人工补单
- 修改套餐
- 禁用用户
- 启用用户

---

## 8. 数据库表之间的关系

```mermaid
erDiagram
  users ||--o{ user_sessions : has
  users ||--|| wallets : owns
  users ||--o{ orders : creates
  users ||--o{ generation_records : creates
  users ||--o{ credit_ledger : owns
  users ||--o{ admin_action_logs : acts
  credit_packages ||--o{ orders : used_by
  orders ||--o{ payment_transactions : has
  orders ||--o{ payment_callbacks : receives
  orders ||--o{ credit_ledger : affects
  generation_records ||--o{ credit_ledger : affects
```

---

## 9. 业务状态流转

### 9.1 充值支付状态流

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> paid: 支付回调成功
  pending --> closed: 超时关闭/主动关闭
  pending --> failed: 下单失败
  paid --> refunded: 后续退款
```

### 9.2 生成状态流

```mermaid
stateDiagram-v2
  [*] --> processing
  processing --> success: 图片生成成功
  processing --> failed: 中途失败
```

---

## 10. 一期接口设计

下面是建议的一期接口清单。

## 10.1 Auth

### `POST /api/auth/register`

用途：

- 用户注册
- 初始化钱包
- 赠送注册积分
- 建立登录态

请求：

```json
{
  "email": "user@example.com",
  "password": "12345678",
  "name": "张老师"
}
```

处理步骤：

1. 校验邮箱与密码格式
2. 判断邮箱是否已存在
3. 密码哈希
4. 插入 `users`
5. 插入 `wallets`
6. 写一条 `credit_ledger(register_gift)`
7. 更新 `wallets.available_credits`
8. 创建 `user_sessions`
9. 写 `HttpOnly Cookie`

返回：

```json
{
  "success": true,
  "user": {
    "id": "1",
    "email": "user@example.com",
    "name": "张老师",
    "role": "user",
    "status": "active"
  },
  "wallet": {
    "availableCredits": 50
  }
}
```

### `POST /api/auth/login`

用途：

- 登录

处理步骤：

1. 查用户
2. 比对密码哈希
3. 检查用户状态
4. 记录 `last_login_at`
5. 创建新 session
6. 写 cookie

### `POST /api/auth/logout`

用途：

- 退出当前设备

处理步骤：

1. 读取当前 session
2. 标记 `revoked_at` 或删除
3. 清理 cookie

### `GET /api/me`

用途：

- 获取当前用户与余额摘要

---

## 10.2 Packages

### `GET /api/packages`

用途：

- 返回上架中的充值套餐

返回字段建议：

- `id`
- `name`
- `priceFen`
- `credits`
- `bonusCredits`
- `description`
- `isPopular`

---

## 10.3 Wallet

### `GET /api/wallet`

用途：

- 查询当前余额

### `GET /api/wallet/ledger?page=1&pageSize=20`

用途：

- 查询当前用户积分流水

返回建议：

- `changeType`
- `direction`
- `credits`
- `balanceBefore`
- `balanceAfter`
- `remark`
- `createdAt`

---

## 10.4 Orders

### `POST /api/orders`

用途：

- 根据套餐创建本地订单

请求：

```json
{
  "packageId": "2"
}
```

处理步骤：

1. 校验登录
2. 查询套餐是否上架
3. 生成 `order_no`
4. 将套餐快照写入订单
5. 状态置为 `pending`
6. 写入 `expired_at`

返回：

```json
{
  "success": true,
  "order": {
    "orderNo": "ORD202604210001",
    "status": "pending",
    "amountFen": 4990,
    "credits": 300,
    "bonusCredits": 30
  }
}
```

### `GET /api/orders/:orderNo`

用途：

- 查询单个订单状态

典型场景：

- 前端轮询支付是否到账

### `GET /api/orders?page=1&pageSize=20`

用途：

- 当前用户订单列表

---

## 10.5 Payment

### `POST /api/payments/wechat/native`

用途：

- 为本地订单拉起微信扫码支付

请求：

```json
{
  "orderNo": "ORD202604210001"
}
```

处理步骤：

1. 校验登录
2. 查本地订单
3. 校验订单属于当前用户
4. 校验订单状态仍为 `pending`
5. 调用微信支付下单
6. 写入 `payment_transactions`
7. 返回二维码地址

返回：

```json
{
  "success": true,
  "payment": {
    "paymentNo": "PAY202604210001",
    "orderNo": "ORD202604210001",
    "outTradeNo": "420000xxxx",
    "qrCodeUrl": "weixin://wxpay/....",
    "expiredAt": "2026-04-21T12:30:00.000Z"
  }
}
```

### `POST /api/payments/wechat/notify`

用途：

- 接收微信支付异步通知

这是整个支付链路最关键的接口。

服务端必须做的事情：

1. 读取原始 body
2. 读取微信请求头
3. 验签
4. 解析回调内容
5. 查 `out_trade_no`
6. 查本地订单
7. 校验金额
8. 校验订单状态
9. 开事务
10. 写 `payment_callbacks`
11. 将订单改为 `paid`
12. 更新 `payment_transactions`
13. 写 `credit_ledger(recharge)`
14. 更新 `wallets`
15. 提交事务

幂等要求：

- 如果订单已经是 `paid`，再收到重复回调，不得重复加积分
- 仍然要记录回调，但处理结果标记为“已处理”

支付成功的唯一标准：

- 回调验签成功
- 金额校验通过
- 本地事务提交成功

前端扫码成功不代表到账成功。

---

## 10.6 Generations

### `POST /api/generations`

用途：

- 执行一次真实生成

请求：

```json
{
  "topic": "机场候机厅的常见设施",
  "style": "scene",
  "requestId": "client-generated-unique-id"
}
```

处理步骤建议：

1. 校验登录
2. 校验余额是否足够
3. 用事务或原子操作扣减钱包
4. 写一条 `credit_ledger(generation_consume)`
5. 插入一条 `generation_records(status=processing)`
6. 调用 `expand`
7. 调用 `generate`
8. 成功时上传对象存储
9. 更新 `generation_records(status=success)`
10. 返回图片 URL

失败回滚逻辑：

1. 更新 `generation_records(status=failed)`
2. 写一条 `credit_ledger(generation_refund)`
3. 把积分退回 `wallets`

### `GET /api/generations?page=1&pageSize=20`

用途：

- 当前用户生成历史

### `GET /api/generations/:generationNo`

用途：

- 生成详情

---

## 10.7 Admin

一期后台接口建议如下。

### `GET /api/admin/stats`

返回：

- 总用户数
- 今日新增用户数
- 今日支付订单数
- 今日支付金额
- 今日生成数
- 待处理异常订单数

### `GET /api/admin/users`

支持筛选：

- 邮箱
- 角色
- 状态

### `GET /api/admin/orders`

支持筛选：

- 状态
- 时间范围
- 用户邮箱
- 支付渠道

### `GET /api/admin/ledger`

支持筛选：

- 用户邮箱
- 变动类型
- 时间范围

### `GET /api/admin/generations`

支持筛选：

- 用户邮箱
- 状态
- 时间范围

### `GET /api/admin/packages`
### `POST /api/admin/packages`
### `PUT /api/admin/packages/:id`

用于后台管理套餐。

### `POST /api/admin/wallet/adjust`

用途：

- 人工加减积分

请求：

```json
{
  "userId": "1",
  "direction": "in",
  "credits": 100,
  "remark": "客服补偿"
}
```

处理要求：

- 只有 admin 可调用
- 必须写 `credit_ledger(admin_adjust)`
- 必须写 `admin_action_logs`

### `POST /api/admin/orders/:orderNo/mark-paid`

用途：

- 人工补单

处理要求：

- 校验当前订单未支付
- 按照正常充值到账逻辑补积分
- 不得跳过账本
- 必须写后台操作日志

---

## 11. 支付模块的正式实现方式

### 11.1 一期推荐接法

一期建议直接接微信支付官方当前文档对应的扫码支付能力。

实现要点：

- 先有本地订单
- 再有微信下单
- 再等微信回调
- 回调成功后本地到账

### 11.2 为什么不能照搬旧项目的支付写法

参考过的 `长难句` 支付思路更接近“先出二维码，再人工开通”，并不适合这里。

本项目必须实现：

- 本地订单落库
- 支付尝试落库
- 回调验签
- 回调幂等
- 自动加积分
- 自动更新订单状态

### 11.3 一期支付链路

用户点击“立即充值”后的完整流程：

1. 前端调用 `POST /api/orders`
2. 后端创建 `pending order`
3. 前端调用 `POST /api/payments/wechat/native`
4. 后端请求微信下单
5. 前端展示二维码
6. 用户扫码支付
7. 微信回调 `/api/payments/wechat/notify`
8. 后端验签成功后到账
9. 前端轮询 `GET /api/orders/:orderNo`
10. 订单变成 `paid`
11. 前端提示积分已到账

### 11.4 前端轮询建议

支付弹窗打开后：

- 每 2 秒请求一次订单状态
- 如果订单为 `paid`，停止轮询
- 如果订单为 `closed` 或已过期，提示重新拉起支付

### 11.5 支付模块的一期边界

一期先不做：

- 退款自动化
- 多支付渠道
- 移动端 H5 支付
- JSAPI 公众号支付

先把 PC 扫码支付打通即可。

---

## 12. 生成模块的正式实现方式

### 12.1 当前演示态问题

当前生成流程里，扣积分和生成记录都在前端上下文里模拟。

正式版必须改为：

- 前端只发起请求
- 服务端判断余额
- 服务端扣积分
- 服务端写生成记录

### 12.2 正式版建议流程

1. 前端传 `topic + style + requestId`
2. 服务端校验会话
3. 服务端校验钱包余额
4. 服务端写“扣积分账本”
5. 服务端写 `generation_records`
6. 服务端调用 `expand`
7. 服务端调用 `generate`
8. 把结果图上传对象存储
9. 更新生成记录为成功
10. 返回图片 URL

失败时：

1. 写失败状态
2. 退积分
3. 写退款账本

### 12.3 为什么要加 `requestId`

原因：

- 用户双击提交
- 网络重试
- 前端刷新后重放请求

有了 `requestId`，服务端可以实现幂等，避免重复扣费和重复生成。

### 12.4 图片结果为什么要上对象存储

当前项目里图片结果可以是 `data:` 地址，但正式版不适合长期这么做。

原因：

- 太长
- 不利于记录管理
- 不利于后台预览
- 不利于历史复用

正式版建议：

- 生成结果拿到后写入对象存储
- 数据库只保留图片 URL

---

## 13. 后台页面规划

一期后台建议只做 6 个页面。

### 13.1 `/admin`

后台首页。

展示：

- 总用户数
- 今日新增用户
- 今日支付订单
- 今日支付金额
- 今日生成数
- 失败生成数
- 待处理异常订单数

### 13.2 `/admin/users`

用户管理。

功能：

- 搜索邮箱
- 看角色
- 看状态
- 看当前余额
- 看累计充值
- 看累计消耗
- 看最近生成
- 人工加积分
- 人工减积分
- 禁用账号
- 启用账号

### 13.3 `/admin/orders`

订单管理。

功能：

- 搜索订单号
- 按状态筛选
- 按时间筛选
- 查看支付流水
- 查看回调结果
- 人工补单

### 13.4 `/admin/ledger`

积分流水管理。

功能：

- 搜索用户
- 按类型筛选
- 查看每次积分变化
- 查看变动前后余额
- 跳转关联订单或生成记录

### 13.5 `/admin/generations`

生成记录管理。

功能：

- 搜索用户
- 按状态筛选
- 查看主题与风格
- 查看图片预览
- 查看失败原因

### 13.6 `/admin/packages`

套餐管理。

功能：

- 新增套餐
- 编辑价格
- 编辑积分
- 编辑赠送积分
- 上下架
- 排序
- 标记推荐

---

## 14. 当前页面如何接入正式后端

下面列出当前项目中最重要的替换点。

### 14.1 `lib/auth-context.tsx`

当前问题：

- 使用 `localStorage`
- login / register / recharge / logGeneration 都是前端模拟

正式改造方向：

- 保留前端状态容器，但不再存真数据
- 状态来源改为请求 `/api/me`
- `login/register/logout` 改为请求正式接口
- `recharge` 改为“创建订单 + 拉起支付”
- `logGeneration/spendForGeneration` 不再在前端决定业务结果

### 14.2 `/dashboard/recharge`

当前问题：

- 点击后直接模拟到账

正式改造方向：

1. 先请求套餐列表
2. 点击购买时创建订单
3. 拉起微信扫码
4. 前端轮询订单状态
5. 支付成功后刷新余额

### 14.3 `/dashboard/recharges`

正式改造方向：

- 数据来源从本地数组改为 `/api/orders`

### 14.4 `/dashboard/history`

正式改造方向：

- 数据来源从本地数组改为 `/api/generations`

### 14.5 `components/workbench.tsx`

当前问题：

- 余额校验在前端
- 扣积分在前端
- 生成日志在前端

正式改造方向：

- 前端只收集用户输入
- 调服务端 `POST /api/generations`
- 服务端负责扣积分、生成、记录、失败回退

---

## 15. 开发推进顺序

这一部分最重要，决定能不能快速推进。

## 阶段 0：准备工作

目标：

- 把技术底座搭起来

任务：

- 安装 `drizzle-orm`
- 安装 `drizzle-kit`
- 安装 `mysql2`
- 配置 `DATABASE_URL`
- 建立 `src/server/db`
- 跑第一版 migration

完成标准：

- 本地或测试环境能连上 `MySQL`
- 数据表能被成功创建

## 阶段 1：数据库与基础设施

目标：

- 所有一期表先落库

任务：

- 建 10 张表
- 加索引
- 加套餐种子数据
- 准备对象存储配置
- 准备统一 ID 生成工具

完成标准：

- 库表稳定可查
- 套餐数据可读

## 阶段 2：真实鉴权

目标：

- 替掉当前假登录

任务：

- 注册接口
- 登录接口
- 登出接口
- `GET /api/me`
- cookie session
- 页面登录态同步

完成标准：

- 可以真实注册登录
- 刷新后登录态仍有效

## 阶段 3：钱包与账本

目标：

- 把账户系统搭起来

任务：

- 注册送积分
- 查询钱包
- 查询积分流水
- 统一积分变动 service

完成标准：

- 新用户注册后有余额
- 钱包与账本一致

## 阶段 4：套餐与订单

目标：

- 订单可以正式创建

任务：

- 套餐查询接口
- 创建订单接口
- 查询订单接口
- 当前用户订单列表

完成标准：

- 点击套餐后可生成 `pending order`

## 阶段 5：支付

目标：

- 支付闭环跑通

任务：

- 微信下单接口
- 二维码展示
- 支付回调接口
- 验签
- 幂等到账
- 订单轮询

完成标准：

- 支付成功后自动到账
- 不重复加积分

## 阶段 6：生成链路正式化

目标：

- 把前端假扣费替换掉

任务：

- 生成接口
- 服务端扣积分
- 失败退积分
- 生成记录入库
- 图片上传对象存储

完成标准：

- 每次生成都有数据库记录
- 失败不会白扣积分

## 阶段 7：用户端历史页接入

目标：

- 仪表盘数据都真实化

任务：

- 余额卡片改为真实接口
- 充值记录改为真实订单
- 生成历史改为真实生成记录

完成标准：

- dashboard 全部显示真实数据

## 阶段 8：后台

目标：

- 内部可运营

任务：

- 后台首页
- 用户管理
- 订单管理
- 账本管理
- 生成记录
- 套餐管理

完成标准：

- 管理员可看到核心业务数据

---

## 16. 快速推进建议

为了尽快出结果，不要一上来铺太大。

建议按下面的“最小可上线顺序”推进：

### 16.1 最小上线链路

优先顺序：

1. 数据库接入
2. 注册 / 登录 / 会话
3. 钱包与账本
4. 套餐与订单
5. 微信支付与支付回调
6. 服务端生成与扣费
7. 用户端历史
8. 后台

### 16.2 一期严禁扩 scope 的内容

下面这些不要插进一期：

- 聊天消息系统
- 复杂多角色权限系统
- Python 微服务
- 多支付渠道
- 自动退款
- 多租户
- 复杂优惠券

### 16.3 推荐按 PR 切分

建议切成 7 个 PR：

1. `db + drizzle + schema`
2. `auth + session + /api/me`
3. `wallet + ledger + packages`
4. `orders + user dashboard data`
5. `wechat payment + notify`
6. `generation service + history`
7. `admin pages`

这样好处：

- 每一步都能验证
- 问题定位容易
- 回滚简单

---

## 17. 测试与验收清单

## 17.1 鉴权

- 新用户可注册
- 已注册邮箱不可重复注册
- 正确密码能登录
- 错误密码不能登录
- 已登录用户刷新后仍是登录态
- 登出后接口不可再访问

## 17.2 钱包

- 注册送积分正确
- 钱包余额和账本一致
- 人工调账后余额正确

## 17.3 订单

- 创建订单成功
- 订单金额、积分、赠送积分正确
- 订单过期后不可继续支付

## 17.4 支付

- 微信下单成功可拿到二维码
- 支付成功后订单变 `paid`
- 支付成功后积分到账
- 重复回调不重复加积分
- 金额不匹配的回调不会到账

## 17.5 生成

- 余额足够可生成
- 余额不足不能生成
- 成功生成扣积分
- 失败生成退积分
- 生成记录可查询

## 17.6 后台

- 非管理员不能进后台
- 管理员能看到统计信息
- 管理员可查用户、订单、账本、生成记录
- 人工补单写审计
- 人工调账写审计

---

## 18. 上线前检查清单

- `DATABASE_URL` 正确
- 微信支付证书和密钥已配置
- 回调地址可公网访问
- 对象存储可写
- 生产环境 cookie 已启用安全选项
- 订单与回调日志可检索
- 管理员账号已初始化
- 套餐已配置为正式价格
- 压测至少验证：
  - 重复支付回调
  - 重复点击生成
  - 重复提交订单

---

## 19. 二期规划

等一期稳定后，再评估以下扩展：

- `conversations`
- `messages`
- 运营活动赠送积分
- 优惠券
- 退款系统
- 更多支付渠道
- OCR / Python 辅助服务
- 更复杂的后台权限模型

二期前不要提前建这些表，避免把一期做重。

---

## 20. Appendix：一期建表 SQL

以下 SQL 对应当前定版的 10 张核心表。

```sql
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_no` VARCHAR(32) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `name` VARCHAR(100) NULL,
  `avatar_url` VARCHAR(500) NULL,
  `role` VARCHAR(20) NOT NULL DEFAULT 'user',
  `status` VARCHAR(20) NOT NULL DEFAULT 'active',
  `last_login_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_users_user_no` (`user_no`),
  UNIQUE KEY `uk_users_email` (`email`),
  KEY `idx_users_role_status` (`role`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `credit_packages` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `package_code` VARCHAR(50) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `price_fen` INT UNSIGNED NOT NULL,
  `credits` INT UNSIGNED NOT NULL,
  `bonus_credits` INT UNSIGNED NOT NULL DEFAULT 0,
  `description` VARCHAR(255) NULL,
  `is_popular` TINYINT(1) NOT NULL DEFAULT 0,
  `status` VARCHAR(20) NOT NULL DEFAULT 'active',
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_credit_packages_code` (`package_code`),
  KEY `idx_credit_packages_status_sort` (`status`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wallets` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `available_credits` INT NOT NULL DEFAULT 0,
  `total_recharged_credits` INT NOT NULL DEFAULT 0,
  `total_consumed_credits` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_wallets_user_id` (`user_id`),
  CONSTRAINT `fk_wallets_user_id`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_sessions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `session_token` VARCHAR(128) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `expired_at` DATETIME(3) NOT NULL,
  `last_seen_at` DATETIME(3) NULL,
  `revoked_at` DATETIME(3) NULL,
  `ip` VARCHAR(64) NULL,
  `user_agent` VARCHAR(500) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_user_sessions_token` (`session_token`),
  KEY `idx_user_sessions_user_id` (`user_id`),
  KEY `idx_user_sessions_expired_at` (`expired_at`),
  KEY `idx_user_sessions_user_revoked_expired` (`user_id`, `revoked_at`, `expired_at`),
  CONSTRAINT `fk_user_sessions_user_id`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `orders` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_no` VARCHAR(32) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `package_id` BIGINT UNSIGNED NOT NULL,
  `package_name_snapshot` VARCHAR(100) NOT NULL,
  `order_type` VARCHAR(30) NOT NULL DEFAULT 'credit_recharge',
  `status` VARCHAR(20) NOT NULL DEFAULT 'pending',
  `amount_fen` INT UNSIGNED NOT NULL,
  `credits` INT UNSIGNED NOT NULL,
  `bonus_credits` INT UNSIGNED NOT NULL DEFAULT 0,
  `pay_channel` VARCHAR(30) NOT NULL DEFAULT 'wechat_native',
  `client_ip` VARCHAR(64) NULL,
  `paid_at` DATETIME(3) NULL,
  `expired_at` DATETIME(3) NULL,
  `closed_at` DATETIME(3) NULL,
  `close_reason` VARCHAR(255) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_orders_order_no` (`order_no`),
  KEY `idx_orders_user_id_created_at` (`user_id`, `created_at`),
  KEY `idx_orders_status_created_at` (`status`, `created_at`),
  KEY `idx_orders_pay_channel_status` (`pay_channel`, `status`),
  CONSTRAINT `fk_orders_user_id`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT `fk_orders_package_id`
    FOREIGN KEY (`package_id`) REFERENCES `credit_packages` (`id`)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `generation_records` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `generation_no` VARCHAR(32) NOT NULL,
  `request_id` VARCHAR(64) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `topic` VARCHAR(255) NOT NULL,
  `style` VARCHAR(50) NOT NULL,
  `cost_credits` INT NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'processing',
  `image_url` VARCHAR(500) NULL,
  `input_payload` JSON NULL,
  `expand_result` JSON NULL,
  `generate_result` JSON NULL,
  `error_message` VARCHAR(500) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_generation_records_generation_no` (`generation_no`),
  UNIQUE KEY `uk_generation_records_request_id` (`request_id`),
  KEY `idx_generation_records_user_id_created_at` (`user_id`, `created_at`),
  KEY `idx_generation_records_status_created_at` (`status`, `created_at`),
  CONSTRAINT `fk_generation_records_user_id`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payment_transactions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `payment_no` VARCHAR(32) NOT NULL,
  `order_id` BIGINT UNSIGNED NOT NULL,
  `attempt_no` INT UNSIGNED NOT NULL DEFAULT 1,
  `channel` VARCHAR(30) NOT NULL,
  `out_trade_no` VARCHAR(64) NOT NULL,
  `channel_transaction_no` VARCHAR(128) NULL,
  `prepay_id` VARCHAR(128) NULL,
  `trade_type` VARCHAR(30) NULL,
  `qr_code_url` TEXT NULL,
  `channel_status` VARCHAR(30) NOT NULL DEFAULT 'created',
  `expired_at` DATETIME(3) NULL,
  `request_payload` JSON NULL,
  `response_payload` JSON NULL,
  `paid_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_payment_transactions_payment_no` (`payment_no`),
  UNIQUE KEY `uk_payment_transactions_out_trade_no` (`out_trade_no`),
  UNIQUE KEY `uk_payment_transactions_order_attempt` (`order_id`, `attempt_no`),
  KEY `idx_payment_transactions_order_id` (`order_id`),
  KEY `idx_payment_transactions_channel_tx_no` (`channel_transaction_no`),
  KEY `idx_payment_transactions_channel_status` (`channel`, `channel_status`),
  CONSTRAINT `fk_payment_transactions_order_id`
    FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payment_callbacks` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` BIGINT UNSIGNED NULL,
  `payment_transaction_id` BIGINT UNSIGNED NULL,
  `channel` VARCHAR(30) NOT NULL,
  `callback_type` VARCHAR(30) NOT NULL DEFAULT 'pay_notify',
  `callback_id` VARCHAR(128) NULL,
  `out_trade_no` VARCHAR(64) NULL,
  `verify_status` VARCHAR(20) NOT NULL,
  `process_status` VARCHAR(20) NOT NULL,
  `headers_json` JSON NULL,
  `body_text` LONGTEXT NOT NULL,
  `parsed_json` JSON NULL,
  `error_message` VARCHAR(500) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `processed_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_payment_callbacks_order_id` (`order_id`),
  KEY `idx_payment_callbacks_payment_tx_id` (`payment_transaction_id`),
  KEY `idx_payment_callbacks_channel_created_at` (`channel`, `created_at`),
  KEY `idx_payment_callbacks_out_trade_no` (`out_trade_no`),
  KEY `idx_payment_callbacks_verify_process` (`verify_status`, `process_status`),
  CONSTRAINT `fk_payment_callbacks_order_id`
    FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT `fk_payment_callbacks_payment_transaction_id`
    FOREIGN KEY (`payment_transaction_id`) REFERENCES `payment_transactions` (`id`)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `credit_ledger` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ledger_no` VARCHAR(32) NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `change_type` VARCHAR(30) NOT NULL,
  `direction` VARCHAR(10) NOT NULL,
  `credits` INT UNSIGNED NOT NULL,
  `balance_before` INT NOT NULL,
  `balance_after` INT NOT NULL,
  `related_order_id` BIGINT UNSIGNED NULL,
  `related_generation_id` BIGINT UNSIGNED NULL,
  `remark` VARCHAR(255) NULL,
  `operator_user_id` BIGINT UNSIGNED NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_credit_ledger_ledger_no` (`ledger_no`),
  KEY `idx_credit_ledger_user_id_created_at` (`user_id`, `created_at`),
  KEY `idx_credit_ledger_related_order_id` (`related_order_id`),
  KEY `idx_credit_ledger_related_generation_id` (`related_generation_id`),
  KEY `idx_credit_ledger_operator_user_id` (`operator_user_id`),
  CONSTRAINT `fk_credit_ledger_user_id`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT `fk_credit_ledger_related_order_id`
    FOREIGN KEY (`related_order_id`) REFERENCES `orders` (`id`)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT `fk_credit_ledger_related_generation_id`
    FOREIGN KEY (`related_generation_id`) REFERENCES `generation_records` (`id`)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT `fk_credit_ledger_operator_user_id`
    FOREIGN KEY (`operator_user_id`) REFERENCES `users` (`id`)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_action_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_user_id` BIGINT UNSIGNED NOT NULL,
  `action_type` VARCHAR(50) NOT NULL,
  `target_type` VARCHAR(50) NOT NULL,
  `target_id` BIGINT UNSIGNED NULL,
  `detail_json` JSON NULL,
  `ip` VARCHAR(64) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_admin_action_logs_admin_user_id_created_at` (`admin_user_id`, `created_at`),
  KEY `idx_admin_action_logs_target_type_target_id` (`target_type`, `target_id`),
  CONSTRAINT `fk_admin_action_logs_admin_user_id`
    FOREIGN KEY (`admin_user_id`) REFERENCES `users` (`id`)
    ON UPDATE RESTRICT ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `credit_packages`
(`package_code`, `name`, `price_fen`, `credits`, `bonus_credits`, `description`, `is_popular`, `status`, `sort_order`)
VALUES
('starter_1990', '入门包', 1990, 100, 0, '适合轻度使用', 0, 'active', 10),
('pro_4990', '进阶包', 4990, 300, 30, '常用推荐套餐', 1, 'active', 20),
('max_9900', '高频包', 9900, 700, 100, '适合高频生成', 0, 'active', 30);
```

---

## 21. 最终建议

一期先聚焦下面这条主链：

`登录 -> 钱包 -> 套餐 -> 订单 -> 支付 -> 回调 -> 到账 -> 生成 -> 历史 -> 后台`

只要这条链闭环，项目就从演示版进入可上线版。

不要在一期把消息系统、复杂会员体系、Python 微服务、芋道后台一起加进去。

先做对，再做大。
