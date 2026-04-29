# Dancikapian

一个基于 `Next.js + Drizzle ORM + MySQL` 的教学单词卡片应用。

## 当前数据库

- 数据库类型：`MySQL`
- ORM：`Drizzle ORM + mysql2`
- 连接入口：环境变量 `DATABASE_URL`
- 初始化命令：`pnpm db:init`

## 本地启动

1. 安装依赖：`pnpm install`
2. 准备环境变量：复制 `.env.example` 为 `.env.local` 并填写配置
3. 初始化数据库：`pnpm db:init`
4. 启动开发环境：`pnpm dev`

## 支付接入

当前项目使用“本地订单 + 微信 Native/JSAPI 下单 + 微信回调 + 钱包到账”的完整链路。普通浏览器继续展示微信扫码支付；微信内置浏览器会优先走 JSAPI 直接调起微信支付。

### 接入原则

- 前端不直接传支付金额，只传 `packageId` 或 `orderNo`
- 订单金额由后端套餐表决定
- 支付成功以微信回调和本地订单状态为准
- 管理后台人工补单只作为异常兜底

### 需要配置的环境变量

- `WX_APP_ID`
- `WX_APP_SECRET`（微信内浏览器 JSAPI 支付需要，用于网页授权获取 `openid`）
- `WX_MCH_ID`
- `WX_MCH_KEY`
- `WX_NOTIFY_URL`

如果要走微信 `v3`，还需要：

- `WX_API_V3_KEY`
- `WX_PRIVATE_KEY` 或 `WX_PRIVATE_KEY_PATH`
- `WX_SERIAL_NO`
- `WX_PLATFORM_CERT` 或 `WX_PLATFORM_CERT_PATH`

可选：

- `WX_FORCE_MODE=auto|v2|v3`

说明：

- 仅配置 `WX_APP_ID/WX_MCH_ID/WX_MCH_KEY` 时，项目会走微信 `v2`
- 配齐 `v3` 所需参数时，项目会优先走微信 `v3`
- 微信内置浏览器直接支付还需要在公众号/商户平台完成 JSAPI 支付授权目录、网页授权域名、商户号与公众号 AppID 绑定
- `WX_NOTIFY_URL` 在正式环境必须指向可公网访问的回调地址，例如：
  - `https://your-domain.com/api/payments/wechat/notify`

### 代码入口

- 创建订单：`POST /api/orders`
- 创建会员订单：`POST /api/membership/orders`
- 发起支付：`POST /api/payments/wechat/native`
- 微信内 JSAPI 支付：`POST /api/payments/wechat/jsapi`
- 微信授权地址：`GET /api/payments/wechat/oauth-url`
- 微信授权换 openid：`POST /api/payments/wechat/openid`
- 查询订单：`GET /api/orders/[orderNo]`
- 支付回调：`POST /api/payments/wechat/notify`
- 会员套餐列表：`GET /api/membership/plans`
- 后台订单排查：`/admin/orders`

## 会员模块

当前项目已接入基础会员售卖能力，和积分充值共用同一套微信支付与订单体系。

### 当前实现

- 用户资料增加会员等级与会员到期时间
- 新增 `membership_plans` 会员套餐表
- 新增 `membership_grants` 会员发放记录表
- 新增会员页面：`/dashboard/membership`
- 新增会员套餐接口：`GET /api/membership/plans`
- 新增会员订单接口：`POST /api/membership/orders`
- 支付成功后，`vip_upgrade` 订单会自动发放会员权益

### 当前约束

- 会员订单与积分订单共用 `orders` / `payment_transactions` / `payment_callbacks`
- 用户充值历史接口仍只返回积分充值订单，避免和会员订单混在一起
- 管理后台订单详情会显示会员发放记录

## 七牛云存储

项目现在已支持 `STORAGE_PROVIDER=qiniu`。

需要配置：

- `STORAGE_PROVIDER=qiniu`
- `STORAGE_BUCKET=你的空间名`
- `STORAGE_ACCESS_KEY_ID=你的 AccessKey`
- `STORAGE_SECRET_ACCESS_KEY=你的 SecretKey`
- `STORAGE_PUBLIC_BASE_URL=https://你的访问域名`
- `STORAGE_REGION=可选，推荐填写`

`STORAGE_REGION` 可填写：

- `z0`
- `cn-east-2`
- `z1`
- `z2`
- `na0`
- `as0`

建议使用公有空间或已绑定可直接访问的 CDN/自定义域名。当前前端直接渲染图片 URL；如果你要用私有空间，需要再补下载签名逻辑。

## RapidOCR 单词定位

音频词卡的可点击单词热区默认使用 RapidOCR。图片生成成功后会先显示图片成功，后台继续生成 `interactiveMap`；前端只有在 `interactiveMap.words` 准备好后才允许打开音频网站。

本地 Windows：

```powershell
.\.venv-paddleocr\Scripts\python.exe -m venv .venv-rapidocr
.\.venv-rapidocr\Scripts\python.exe -m pip install --upgrade pip
.\.venv-rapidocr\Scripts\python.exe -m pip install -r scripts\requirements-rapidocr.txt
.\.venv-rapidocr\Scripts\python.exe scripts\rapidocr-card-ocr.py airport-vocab-gpt-image-2-1536x864.png --output .codex-test-logs\rapidocr-smoke.json --min-score 0.5
```

Linux / 宝塔服务器：

```bash
python3.12 -m venv .venv-rapidocr
.venv-rapidocr/bin/python -m pip install --upgrade pip
.venv-rapidocr/bin/python -m pip install -r scripts/requirements-rapidocr.txt
.venv-rapidocr/bin/python scripts/rapidocr-card-ocr.py path/to/sample.png --output /tmp/rapidocr-smoke.json --min-score 0.5
```

生产环境变量：

```env
OCR_ENABLED=true
OCR_PYTHON_PATH=.venv-rapidocr/bin/python
OCR_SCRIPT_PATH=scripts/rapidocr-card-ocr.py
OCR_TIMEOUT_MS=30000
OCR_MIN_SCORE=0.5
CARD_BUBBLE_DETECTION_ENABLED=true
CARD_BUBBLE_TIMEOUT_MS=30000
```

旧的 `PADDLEOCR_*` 变量仍兼容；新部署建议只填 `OCR_*`。RapidOCR 首次运行会下载 onnx 模型，建议部署后先手动跑一次 smoke test 预热。

## 本地体验建议

- 首次使用先到 `/login` 注册账号
- 注册成功后会自动赠送 `50 credits`
- 本地可开启 AI 兜底：
  - `ALLOW_DEV_AI_MOCK=true`
  - `NEXT_PUBLIC_ENABLE_DEV_AI_MOCK=true`
  - 当 `NEWAPI_API_KEY` 为空时，生成流程会返回本地模拟海报
- 图片模型现支持：
  - `jimeng-4.5-4k`
  - `gpt-image-2`
  - `gemini-3.1-flash-image-preview`
- `gpt-image-2` 单请求多图通过 `OPENAI_IMAGE_MULTI_N_MODE` 灰度开启：
  - 默认 `off`，仍按逐张候选图生成，兼容当前网关。
  - 先执行 `node scripts/probe-image-multi-n.mjs` 确认 `returnedCount` 等于 `requestedCount`。
  - 确认供应商支持后可设置 `OPENAI_IMAGE_MULTI_N_MODE=probe`、`OPENAI_IMAGE_MULTI_N_UPSTREAMS=openai_1024`。

## 管理员入口

1. 先注册一个普通账号
2. 设置环境变量：`ADMIN_EMAIL=你的邮箱`
3. 执行：`pnpm admin:bootstrap`
4. 重新登录后访问 `/admin`
