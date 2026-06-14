# Dancikapian

一个基于 `Next.js + Drizzle ORM + MySQL` 的教学单词卡片应用。

## 开源本地版快速启动

当前 release 不是 exe/dmg，是本地网页应用包。使用方式：

```text
下载 zip -> 解压 -> 启动 -> 浏览器打开
```

下载文件：

```text
dancikapian-open-source-latest.zip
```

使用前先安装并打开 Docker Desktop：

```text
https://www.docker.com/products/docker-desktop/
```

Windows：

```text
1. 解压 zip
2. 双击 start-windows.bat
3. 浏览器打开 http://localhost:3000
```

macOS：

```bash
cd 解压后的目录
chmod +x start-mac.command
./start-mac.command
```

然后浏览器打开：

```text
http://localhost:3000
```

第一次进入会自动跳转到 `/setup`。只填写：

- 模型接口 URL，例如 `https://your-gateway.example.com/v1`
- API Key
- 图片模型，例如 `gpt-image-2`

然后点击“保存并开始使用”。

本地版默认不需要注册、不需要登录、不启用充值会员、不强制配置云存储。

如果本机 3000 端口被占用：

Windows PowerShell：

```powershell
$env:APP_PORT="3002"; .\start-windows.bat
```

macOS：

```bash
APP_PORT=3002 ./start-mac.command
```

源码生成 release 包：

```bash
pnpm package:open-source
```

生成位置：

```text
_release/dancikapian-open-source-latest.zip
```

### 本地单用户模式变量

```env
OPEN_SOURCE_SINGLE_USER=true
LOCAL_APP_DATA_DIR=data
LOCAL_APP_SETTINGS_PATH=data/app-settings.json
```

`OPEN_SOURCE_SINGLE_USER=true` 时：

- 系统会在首次配置完成后自动创建一个本地管理员用户
- `/login` 会跳回首页或 `/setup`
- 注册、登录、充值、会员、邀请等入口不会出现在主流程里
- 钱包扣费会变成本地无限额度 no-op

## 当前数据库

- 数据库类型：`MySQL`
- ORM：`Drizzle ORM + mysql2`
- 连接入口：环境变量 `DATABASE_URL`
- 初始化命令：`pnpm db:init`
- 初始化脚本会按文件名顺序执行 `drizzle/*.sql`

## License

本项目采用 Apache License 2.0 开源协议。

你可以免费使用、修改、分发和商用本项目，但必须保留原作者署名、许可证声明和项目来源说明。基于本项目进行二次开发、分发或商用时，请在项目文档、关于页面、README 或软件说明中注明：

```text
基于 WordSound Cards / Dancikapian 构建，原项目作者：dahangne-art
原项目地址：https://github.com/dahangne-art/WordSound-Cards
```

## 本地启动

普通开发模式仍保留账号、会员、充值等商业功能：

1. 安装依赖：`pnpm install`
2. 准备环境变量：复制 `.env.example` 为 `.env.local` 并填写配置
3. 初始化数据库：`pnpm db:init`
4. 启动开发环境：`pnpm dev`

如果只想本机自用，请在 `.env.local` 设置 `OPEN_SOURCE_SINGLE_USER=true`，再打开首页完成首次配置。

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

开源本地模式默认使用本地文件存储，不配置七牛云也能跑通基础生成。后续如果要换成七牛云，可以继续通过 `.env.local` 或 Docker 环境变量设置上面的 `STORAGE_*`。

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

- 开源单用户模式首次使用先打开首页或 `/setup` 配置模型接口
- 普通开发模式首次使用仍可到 `/login` 注册账号
- 图片模型现支持：
  - `jimeng-4.5-4k`
  - `gpt-image-2`
  - `gemini-3.1-flash-image-preview`
- `gpt-image-2` 单请求多图通过 `OPENAI_IMAGE_MULTI_N_MODE` 灰度开启：
  - 默认 `off`，仍按逐张候选图生成，兼容当前网关。
  - 先执行 `node scripts/probe-image-multi-n.mjs` 确认 `returnedCount` 等于 `requestedCount`。
  - 确认供应商支持后可设置 `OPENAI_IMAGE_MULTI_N_MODE=probe`、`OPENAI_IMAGE_MULTI_N_UPSTREAMS=openai_1024`。

## 管理员入口

开源单用户模式会自动创建本地管理员，不需要执行管理员初始化。

普通商业/多用户模式：

1. 先注册一个普通账号
2. 设置环境变量：`ADMIN_EMAIL=你的邮箱`
3. 执行：`pnpm admin:bootstrap`
4. 重新登录后访问 `/admin`
