# Layer Demo 实施 Checklist

本文档基于 `GPT_VISION_LAYER_DEMO_IMPLEMENTATION.md`，用于拆解实际开发任务。

范围：只实现第一版 demo。

完成状态说明：本清单已按代码实现、可编译验收和一次真实 API 链路验收打勾。2026-05-03 已用 `机场值机英语场景` 跑通 `/api/layer-demo/generate`：返回 1 张图片、6 个热点、0 个 warning。

第一版目标：

```text
输入 prompt
  -> gpt-image-2 生成完整图
  -> GPT Vision 选择可点击对象并返回 bbox
  -> 前端 hover 高亮
  -> 点击后显示反馈
```

不包含：

- GroundingDINO
- SAM / SAM2
- PSD
- 视频
- 多页 flipbook
- 现有计费记录接入
- 现有首页工作台改造

## 1. 文件创建 Checklist

### 1.1 类型文件

- [x] 新增 `types/layer-demo.ts`
- [x] 定义 `LayerDemoBox`
- [x] 定义 `LayerDemoHotspot`
- [x] 定义 `LayerDemoPage`
- [x] 定义 `LayerDemoGenerateRequest`
- [x] 定义 `LayerDemoGenerateResponse`
- [x] 定义 `LayerDemoDiagnostics`
- [x] 所有导出类型不依赖 React，不混入 UI 状态

### 1.2 Prompt 文件

- [x] 新增 `src/server/integrations/ai/layer-demo-prompts.ts`
- [x] 实现 `buildLayerDemoImagePrompt(userPrompt: string)`
- [x] 实现 `buildLayerDemoVisionPrompt(input)`
- [x] image prompt 明确要求 16:9、教育插画、对象分离、少遮挡
- [x] vision prompt 明确要求返回 JSON only
- [x] vision prompt 明确说明 bbox 坐标规则为 0-1 归一化
- [x] vision prompt 同时包含 `userPrompt` 和 `imagePrompt`

### 1.3 服务文件

- [x] 新增 `src/server/services/layer-demo-service.ts`
- [x] 实现 `generateLayerDemoPage(input)`
- [x] 实现 prompt 校验
- [x] 实现图像生成调用
- [x] 实现图片保存
- [x] 实现图片 data URL 转换
- [x] 实现 GPT Vision 调用
- [x] 实现 JSON 提取与解析
- [x] 实现 bbox 过滤
- [x] 实现 diagnostics 返回

### 1.4 API Route

- [x] 新增 `app/api/layer-demo/generate/route.ts`
- [x] 只暴露 `POST`
- [x] 读取 `{ prompt }`
- [x] 调用 `generateLayerDemoPage`
- [x] 返回 `{ page }`
- [x] 错误时返回 `{ error }`
- [x] 不把上游原始敏感信息直接返回给前端

### 1.5 前端文件

- [x] 新增 `app/layer-demo/page.tsx`
- [x] 新增 `components/layer-demo/layer-demo-workbench.tsx`
- [x] 新增 `components/layer-demo/layer-demo-canvas.tsx`
- [x] 新增 `components/layer-demo/layer-demo-feedback-panel.tsx`
- [x] 页面使用当前项目的 `SiteHeader`
- [x] 页面不改现有 `app/page.tsx`
- [x] 页面不改现有 `components/workbench.tsx`

## 2. 环境变量 Checklist

### 2.1 必需变量

- [x] 支持 `LAYER_DEMO_IMAGE_BASE_URL`
- [x] 支持 `LAYER_DEMO_IMAGE_API_KEY`
- [x] 支持 `LAYER_DEMO_IMAGE_MODEL`
- [x] 支持 `LAYER_DEMO_IMAGE_TIMEOUT_MS`
- [x] 支持 `LAYER_DEMO_VISION_BASE_URL`
- [x] 支持 `LAYER_DEMO_VISION_API_KEY`
- [x] 支持 `LAYER_DEMO_VISION_MODEL`
- [x] 支持 `LAYER_DEMO_VISION_TIMEOUT_MS`
- [x] 支持 `LAYER_DEMO_ENABLED`

### 2.2 默认值

- [x] image base url 默认 `https://1024token.one/v1`
- [x] image model 默认 `gpt-image-2`
- [x] image timeout 默认 `300000`
- [x] vision base url 默认 `https://1024token.one/v1`
- [x] vision timeout 默认 `120000`
- [x] vision model 默认值写在代码里，但允许 env 覆盖

### 2.3 安全要求

- [x] API key 只在服务端读取
- [x] API key 不进入客户端 bundle
- [x] API key 不写入文档
- [x] API key 不写入 git
- [x] 错误日志不打印完整 API key

## 3. 图像生成 Checklist

### 3.1 请求构造

- [x] 使用 OpenAI-compatible `POST /images/generations`
- [x] 请求包含 `model`
- [x] 请求包含 `prompt`
- [x] 优先请求 16:9 尺寸
- [x] 兼容 `b64_json` 响应
- [x] 兼容 `url` 响应
- [x] 使用 `AbortSignal.timeout`

### 3.2 响应处理

- [x] 能从 `data[0].b64_json` 解析图片
- [x] 能从 `data[0].url` 下载图片
- [x] 能识别图片 media type
- [x] 能生成本地可访问 `imageUrl`
- [x] 保存路径放在 `public/uploads/layer-demo/{year}/{month}`
- [x] 文件名使用 demo page id，避免用户输入进入文件路径

### 3.3 失败处理

- [x] 非 2xx 响应抛出结构化错误
- [x] 空图片响应抛出结构化错误
- [x] 图片下载失败抛出结构化错误
- [x] 错误消息给前端时做简化
- [x] 服务端日志保留 status / model / request id / 截断后的 error body

## 4. GPT Vision 分析 Checklist

### 4.1 请求构造

- [x] 使用 OpenAI-compatible `POST /chat/completions`
- [x] 请求使用 vision model
- [x] 请求包含文字 prompt
- [x] 请求包含生成图片的 data URL
- [x] prompt 中包含 `userPrompt`
- [x] prompt 中包含 `imagePrompt`
- [x] prompt 中明确只返回 JSON
- [x] temperature 设置较低，例如 `0.1`
- [x] 使用 `AbortSignal.timeout`

### 4.2 输出结构

- [x] 期望输出根对象包含 `hotspots`
- [x] 每个 hotspot 包含 `id`
- [x] 每个 hotspot 包含 `label`
- [x] 每个 hotspot 包含 `zhLabel`
- [x] 每个 hotspot 包含 `groundingPhrase`
- [x] 每个 hotspot 包含 `bbox`
- [x] 每个 hotspot 包含 `sentence`
- [x] 每个 hotspot 包含 `zh`
- [x] 每个 hotspot 包含 `nextPrompt`
- [x] 每个 hotspot 包含 `confidence`
- [x] 每个 hotspot 可选包含 `reason`

### 4.3 JSON 提取

- [x] 兼容模型输出纯 JSON
- [x] 兼容模型输出 Markdown code fence
- [x] 兼容模型前后带少量解释文本
- [x] 找不到 JSON 时返回空 hotspots + warning，不让图片生成结果丢失
- [x] JSON 解析失败时返回空 hotspots + warning，不让图片生成结果丢失

### 4.4 Schema 校验

- [x] 使用 `zod` 或等价校验
- [x] bbox 字段必须是有限数字
- [x] confidence clamp 到 0-1
- [x] 字符串字段 trim
- [x] id 规范化为 kebab-case
- [x] label 长度限制
- [x] sentence 长度限制
- [x] nextPrompt 长度限制

## 5. Hotspot 过滤 Checklist

### 5.1 bbox 基础过滤

- [x] bbox.x clamp 到 0-1
- [x] bbox.y clamp 到 0-1
- [x] bbox.w clamp 到 0-1
- [x] bbox.h clamp 到 0-1
- [x] 如果 x + w > 1，则调整 w
- [x] 如果 y + h > 1，则调整 h
- [x] `w <= 0` 丢弃
- [x] `h <= 0` 丢弃

### 5.2 面积过滤

- [x] 面积过小丢弃
- [x] 面积过大丢弃
- [x] 宽度过小丢弃
- [x] 高度过小丢弃
- [x] 宽度过大丢弃
- [x] 高度过大丢弃

### 5.3 置信度过滤

- [x] confidence 低于阈值丢弃
- [x] 阈值可作为常量集中定义
- [x] 过滤后的数量写入 diagnostics

### 5.4 重叠去重

- [x] 实现 bbox IoU 计算
- [x] IoU 高于阈值时保留 confidence 高的
- [x] confidence 相同时保留面积更合理的
- [x] 最多保留 6 个热点

### 5.5 空结果处理

- [x] 过滤后少于 3 个热点时，返回 warning
- [x] 前端能展示 warning
- [x] 仍然展示生成图片

## 6. 前端 Workbench Checklist

### 6.1 页面布局

- [x] `/layer-demo` 页面第一屏就是工具
- [x] 顶部保留品牌导航
- [x] 输入区域清楚
- [x] 主画布区域明显
- [x] 反馈面板在桌面端位于右侧
- [x] 移动端反馈面板位于画布下方
- [x] 不使用营销式大 hero

### 6.2 状态管理

- [x] `idle` 状态显示默认 prompt
- [x] `generating` 状态禁用按钮
- [x] `done` 状态展示图片和热点
- [x] `error` 状态展示错误
- [x] 支持重新生成
- [x] 支持清空当前结果
- [x] 支持选中 hotspot

### 6.3 输入体验

- [x] 默认填入 `机场值机英语场景`
- [x] prompt 为空时不能提交
- [x] prompt 超长时提示
- [x] Enter 可提交
- [x] 生成中按钮显示 loading

## 7. Canvas 高亮 Checklist

### 7.1 图片展示

- [x] 画布固定 16:9
- [x] 图片按 16:9 填充画布
- [x] bbox overlay 与图片坐标一致
- [x] 图片加载失败有 fallback
- [x] 图片不因 overlay 变形

### 7.2 热点渲染

- [x] 每个 hotspot 渲染为可聚焦 button
- [x] button 使用 absolute 坐标
- [x] hover 有明显高亮
- [x] selected 有明显状态
- [x] focus-visible 有可访问性描边
- [x] title 或 aria-label 包含对象名称

### 7.3 点击反馈

- [x] 点击 hotspot 更新 selected hotspot
- [x] 点击不触发页面跳转
- [x] 点击后反馈面板更新
- [x] 点击后可再次点击其他 hotspot

### 7.4 视觉风格

- [x] 高亮颜色使用当前项目 primary 橙色体系
- [x] 高亮不遮挡图片主体过多
- [x] 高亮边框不使用过重阴影
- [x] 整体风格与当前 `dancikapian` 暖纸色 UI 一致

## 8. Feedback Panel Checklist

### 8.1 默认状态

- [x] 未选择 hotspot 时显示引导文案
- [x] 显示热点总数
- [x] 如果无热点，显示自动分层失败提示

### 8.2 选中状态

- [x] 显示英文 label
- [x] 显示中文 label
- [x] 显示英文句子
- [x] 显示中文解释
- [x] 显示 nextPrompt
- [x] 显示 confidence
- [x] 显示 groundingPhrase
- [x] 显示 reason，如果有

### 8.3 发音

- [x] 提供播放按钮
- [x] 第一版可播放 label
- [x] 如果播放 sentence 不稳定，则不强制播放 sentence
- [x] 发音失败不影响面板

## 9. 错误处理 Checklist

### 9.1 API 错误

- [x] prompt 为空返回 400
- [x] prompt 超长返回 400
- [x] feature gate 关闭时返回 404 或 403
- [x] 缺少 image API key 返回 500，前端显示配置错误
- [x] 缺少 vision API key 返回图片但无热点，或直接返回配置错误，二选一并写清楚

### 9.2 上游错误

- [x] 图片生成超时有明确错误
- [x] vision 分析超时有明确 warning
- [x] vision JSON 解析失败不丢图片
- [x] 上游 429 显示稍后重试
- [x] 上游 5xx 显示稍后重试

### 9.3 日志

- [x] 服务端日志包含 request stage
- [x] 服务端日志包含模型名
- [x] 服务端日志包含耗时
- [x] 服务端日志不包含完整图片 base64
- [x] 服务端日志不包含 API key

## 10. 代码质量 Checklist

### 10.1 TypeScript

- [x] 不使用 `any` 作为主要数据结构
- [x] API 响应类型明确
- [x] 前端组件 props 类型明确
- [x] 服务端函数返回类型明确
- [x] zod schema 与 TS 类型一致

### 10.2 组件边界

- [x] `LayerDemoWorkbench` 负责状态和 API 调用
- [x] `LayerDemoCanvas` 只负责图片和热点交互
- [x] `LayerDemoFeedbackPanel` 只负责展示选中信息
- [x] 服务端 prompt 构造不放进 React 组件
- [x] API key 读取不放进 React 组件

### 10.3 项目边界

- [x] 不修改现有生成计费逻辑
- [x] 不修改现有数据库 schema
- [x] 不修改现有工作台行为
- [x] 不新增大型依赖
- [x] 不引入 GPU / Python 运行时

## 11. 验收 Checklist

### 11.1 功能验收

- [x] `/layer-demo` 能作为独立页面访问
- [x] 输入一句话能触发生成
- [x] 返回结果包含图片
- [x] 返回结果包含热点数组
- [x] 热点能在图片上显示 hover 高亮
- [x] 点击热点能显示反馈
- [x] 可以重新生成
- [x] 无热点时页面仍然可用

### 11.2 数据验收

- [x] `page.id` 唯一
- [x] `imageUrl` 可被浏览器访问
- [x] `imagePrompt` 被返回或至少在 diagnostics 中可追踪
- [x] `hotspots[].bbox` 全部在 0-1 范围
- [x] `hotspots[].confidence` 全部在 0-1 范围
- [x] `diagnostics` 包含 image model
- [x] `diagnostics` 包含 vision model
- [x] `diagnostics` 包含 warning 数组

### 11.3 安全验收

- [x] 浏览器源码中看不到 API key
- [x] network response 中看不到 API key
- [x] 错误响应中看不到 API key
- [x] 用户输入不会进入文件路径
- [x] 用户输入长度有限制

### 11.4 体验验收

- [x] 生成中有 loading 状态
- [x] 按钮不会重复提交
- [x] hover 高亮肉眼明显
- [x] 选中状态肉眼明显
- [x] 错误文案用户能理解
- [x] 页面视觉和当前项目风格一致

### 11.5 可维护性验收

- [x] 后续可以把 `source: "gpt_vision_bbox"` 替换为 `grounded_sam`
- [x] 后续可以给 hotspot 增加 `maskUrl`
- [x] 后续可以把点击反馈升级为生成下一页
- [x] 后续可以接入现有 `InteractiveGenerationImage`
- [x] 后续可以把 demo 页面接入导航或隐藏入口

## 12. 完成定义

代码层面完成定义：

- [x] 以上新增文件存在
- [x] API route 可编译
- [x] 前端页面可编译
- [x] 类型无明显不一致
- [x] 没有真实 key 入库
- [x] 没有改动无关业务代码

产品层面完成定义：

- [x] 用户能从 `/layer-demo` 完成一次完整交互
- [x] 交互路径是：输入 -> 生成 -> hover -> 点击 -> 反馈
- [x] 至少支持矩形 bbox 高亮
- [x] 反馈内容和被点击对象有关
- [x] 即使自动分层失败，图片结果也能展示
