# GPT Vision Layer Demo 实施指南

本文档描述如何在当前 `dancikapian` 项目中实现一个独立 demo：

```text
输入一句话
  -> 用 gpt-image-2 生成完整教育插画
  -> 用 GPT Vision 结合原始 prompt 和生成图，选择可点击候选对象
  -> GPT Vision 返回对象 bbox、学习句子、点击反馈 prompt
  -> 前端鼠标 hover 高亮 bbox
  -> 点击对象后显示反馈
```

第一版只做“完整图自动分层 + hover 高亮 + 点击反馈”。不做多页 flipbook，不做 SAM mask，不做视频，不做 OCR 依赖。

## 0. 非目标

第一版不要做这些：

- 不做 GroundingDINO / SAM2 本地部署。
- 不做 GPU 模型。
- 不做 PSD 解析。
- 不做真实物体轮廓 mask。
- 不改现有首页 `Workbench` 主流程。
- 不接现有计费生成记录。
- 不把 API Key 写进代码或文档。

第一版目标是验证：

```text
gpt-image-2 生成的完整图
  +
GPT Vision 返回的 bbox
  +
网页 overlay
```

是否足以做出可展示的“点击学习图解书”雏形。

## 1. 推荐 Demo 场景

默认场景：

```text
机场值机英语场景
```

英文等价：

```text
airport check-in English scene
```

为什么选机场：

- 物体具体：passport、boarding pass、suitcase、check-in counter、departure board、security gate。
- 边界比较清楚，适合视觉定位。
- 英语学习价值明确。
- 点击后反馈容易自然生成。

第一版不要用太抽象的 prompt，例如：

```text
英语语法体系
如何学好英语
复杂商业模式图
```

这些 prompt 生成出的对象不够具体，GPT Vision 不容易稳定给 bbox。

## 2. 技术选型

### 2.1 图像生成

使用当前项目已经在用的 OpenAI-compatible 图像网关：

```text
baseUrl: https://1024token.one/v1
model: gpt-image-2
```

不要把 key 写进代码。写入 `.env.local`。

### 2.2 候选对象选择与定位

使用 GPT Vision，走 OpenAI-compatible Chat Completions：

```text
POST {VISION_BASE_URL}/chat/completions
```

输入：

- 用户原始 prompt
- 实际用于生成图片的 image prompt
- 生成后的图片

输出：

- 4-8 个可点击对象
- 每个对象的 bbox
- 每个对象的英文句子 / 中文解释 / nextPrompt

### 2.3 前端高亮

第一版使用 bbox 矩形高亮：

- `<img>` 展示生成图。
- `position: absolute` 的 `<button>` 覆盖 bbox。
- hover 时显示半透明橙色填充、描边、轻微 glow。
- click 时右侧反馈面板更新。

第二版再升级为 SAM mask 高亮。

## 3. 环境变量

在 `E:\project\dancikapian\.env.local` 添加：

```env
# Layer Demo image generation
LAYER_DEMO_IMAGE_BASE_URL=https://1024token.one/v1
LAYER_DEMO_IMAGE_API_KEY=你的_key_只放本地
LAYER_DEMO_IMAGE_MODEL=gpt-image-2
LAYER_DEMO_IMAGE_TIMEOUT_MS=300000

# Layer Demo vision grounding
LAYER_DEMO_VISION_BASE_URL=https://1024token.one/v1
LAYER_DEMO_VISION_API_KEY=你的_key_只放本地
LAYER_DEMO_VISION_MODEL=gpt-5.5
LAYER_DEMO_VISION_TIMEOUT_MS=120000

# Feature gate
LAYER_DEMO_ENABLED=true
```

说明：

- 如果 `1024token` 面板里的 vision 模型名不是 `gpt-5.5`，就把 `LAYER_DEMO_VISION_MODEL` 改成面板支持的视觉模型名。
- 图像生成和 vision 可以共用同一个 key，但代码里仍分成两个 env，后续方便切换。
- `.env.local` 已经应当被 `.gitignore` 忽略。不要提交真实 key。

## 4. 新增文件结构

建议新增：

```text
app/layer-demo/page.tsx
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-feedback-panel.tsx
app/api/layer-demo/generate/route.ts
src/server/services/layer-demo-service.ts
src/server/integrations/ai/layer-demo-prompts.ts
types/layer-demo.ts
```

可选，第二版再加：

```text
src/server/integrations/vision/grounding-client.ts
src/server/integrations/vision/mask-client.ts
```

## 5. 数据结构

新增 `types/layer-demo.ts`：

```ts
export type LayerDemoBox = {
  x: number
  y: number
  w: number
  h: number
}

export type LayerDemoHotspot = {
  id: string
  label: string
  zhLabel: string
  groundingPhrase: string
  bbox: LayerDemoBox
  sentence: string
  zh: string
  nextPrompt: string
  confidence: number
  reason?: string
  source: "gpt_vision_bbox"
}

export type LayerDemoPage = {
  id: string
  userPrompt: string
  imagePrompt: string
  imageUrl: string
  imageWidth: number
  imageHeight: number
  hotspots: LayerDemoHotspot[]
  diagnostics: {
    imageModel: string
    visionModel: string
    createdAt: string
    rawHotspotCount: number
    filteredHotspotCount: number
    warnings: string[]
  }
}
```

坐标规则：

- `x/y/w/h` 全部是 0-1 的归一化坐标。
- `x/y` 是左上角。
- `w/h` 是宽高。
- 前端直接转成百分比。

## 6. API 设计

### 6.1 `POST /api/layer-demo/generate`

请求：

```json
{
  "prompt": "机场值机英语场景"
}
```

响应：

```json
{
  "page": {
    "id": "ld_...",
    "userPrompt": "机场值机英语场景",
    "imagePrompt": "...",
    "imageUrl": "/uploads/layer-demo/2026/05/ld_....png",
    "imageWidth": 1536,
    "imageHeight": 864,
    "hotspots": [
      {
        "id": "passport",
        "label": "passport",
        "zhLabel": "护照",
        "groundingPhrase": "passport",
        "bbox": { "x": 0.18, "y": 0.58, "w": 0.11, "h": 0.09 },
        "sentence": "May I see your passport, please?",
        "zh": "请出示您的护照。",
        "nextPrompt": "Create a close-up educational scene explaining airport passport check English.",
        "confidence": 0.82,
        "source": "gpt_vision_bbox"
      }
    ],
    "diagnostics": {
      "imageModel": "gpt-image-2",
      "visionModel": "gpt-5.5",
      "createdAt": "2026-05-03T...",
      "rawHotspotCount": 6,
      "filteredHotspotCount": 5,
      "warnings": []
    }
  }
}
```

失败响应：

```json
{
  "error": "生成失败，请稍后重试"
}
```

## 7. 服务端实现流程

`src/server/services/layer-demo-service.ts`

主函数：

```ts
export async function generateLayerDemoPage(input: {
  prompt: string
}): Promise<LayerDemoPage>
```

内部流程：

```text
1. 校验 prompt
2. 构造 imagePrompt
3. 调 gpt-image-2 生成完整图
4. 保存图片到 public/uploads/layer-demo/{year}/{month}
5. 把图片转成 data URL
6. 调 GPT Vision 分析候选对象和 bbox
7. 解析 JSON
8. 过滤 bbox
9. 返回 page
```

### 7.1 Prompt 校验

规则：

- prompt 必填。
- 最多 120 字。
- 去掉首尾空白。
- 不做复杂审核，demo 内部使用。

### 7.2 构造 imagePrompt

放在 `src/server/integrations/ai/layer-demo-prompts.ts`：

```ts
export function buildLayerDemoImagePrompt(userPrompt: string) {
  return [
    "Create a clean 16:9 educational illustration for English learning.",
    "",
    `Topic: ${userPrompt}`,
    "",
    "Requirements:",
    "- One complete coherent scene, not a collage.",
    "- 6 to 8 clearly separated foreground objects.",
    "- Each important object should be large enough and visually distinct.",
    "- Minimal overlap between objects.",
    "- Clean outlines and simple shapes.",
    "- Warm paper-like teaching material style matching an educational vocabulary card product.",
    "- No tiny labels, no dense text, no crowded background.",
    "- The scene should include objects useful for English learning.",
    "- Avoid photorealism. Use clean educational illustration.",
    "- Leave enough visual breathing room around major objects so they can be highlighted later.",
  ].join("\\n")
}
```

核心思想：

**生成图时就要为后续视觉定位服务。**

如果图太拥挤、太写实、对象太小，GPT Vision 的 bbox 会不稳定。

### 7.3 调用 gpt-image-2

第一版建议在 `layer-demo-service.ts` 里写独立的最小调用，不复用现有计费生成服务，避免污染主业务。

伪代码：

```ts
async function generateLayerDemoImage(prompt: string) {
  const baseUrl = process.env.LAYER_DEMO_IMAGE_BASE_URL ?? "https://1024token.one/v1"
  const apiKey = process.env.LAYER_DEMO_IMAGE_API_KEY
  const model = process.env.LAYER_DEMO_IMAGE_MODEL ?? "gpt-image-2"

  const response = await fetch(`${baseUrl}/images/generations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      prompt,
      size: "1536x864",
      response_format: "b64_json",
    }),
    signal: AbortSignal.timeout(timeoutMs),
  })

  // 兼容：
  // - data[0].b64_json
  // - data[0].url
}
```

注意：

- 如果 `1024token` 对 `size` 的枚举不支持 `1536x864`，就回退到项目现有图片尺寸映射。
- 如果接口不支持 `response_format`，就兼容 URL 返回。
- 保存图片时复用当前项目的 `persistImageBuffer`。

### 7.4 调用 GPT Vision 选择候选对象

`buildLayerDemoVisionPrompt` 必须同时传入：

- 用户原始 prompt
- 实际 imagePrompt
- 图像

原因：

候选对象不能只看图，也要理解“这张图原本想表达什么”。否则模型可能选出好看但无学习价值的对象。

Vision prompt：

```text
You are designing clickable learning hotspots for an AI English flipbook demo.

The user prompt was:
{userPrompt}

The image generation prompt was:
{imagePrompt}

Task:
Look at the generated image and identify 4 to 8 concrete visible objects that are good candidates for click-to-learn interactions.

Each hotspot must be:
- clearly visible in the image
- large enough to hover and click
- useful for English learning
- semantically related to the user prompt
- visually separable from nearby objects

Do not choose:
- background areas, walls, floors, sky, shadows
- tiny objects
- abstract ideas
- entire people unless the person is the actual learning target
- objects with severe overlap
- decorative patterns

Return JSON only. No markdown.

JSON shape:
{
  "hotspots": [
    {
      "id": "short-kebab-case-id",
      "label": "English object label",
      "zhLabel": "中文名称",
      "groundingPhrase": "short concrete English noun phrase for object localization",
      "bbox": {"x": 0.0, "y": 0.0, "w": 0.0, "h": 0.0},
      "sentence": "A useful English sentence involving this object.",
      "zh": "中文解释",
      "nextPrompt": "Prompt for the next detailed learning page if the user clicks this object.",
      "confidence": 0.0,
      "reason": "why this object is worth clicking"
    }
  ]
}

Coordinate rules:
- bbox uses normalized coordinates in [0, 1]
- x and y are the top-left corner
- w and h are width and height
- bbox should cover the visible object as tightly as possible
- bbox must not cover unrelated large regions
```

OpenAI-compatible Vision 调用伪代码：

```ts
async function analyzeLayerDemoHotspots(input: {
  userPrompt: string
  imagePrompt: string
  imageDataUrl: string
}) {
  const baseUrl = process.env.LAYER_DEMO_VISION_BASE_URL ?? "https://1024token.one/v1"
  const apiKey = process.env.LAYER_DEMO_VISION_API_KEY
  const model = process.env.LAYER_DEMO_VISION_MODEL ?? "gpt-5.5"

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: buildLayerDemoVisionPrompt(...) },
            {
              type: "image_url",
              image_url: { url: input.imageDataUrl },
            },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(timeoutMs),
  })
}
```

如果 `1024token` 的 vision 接口对 `content` 格式有差异，按其 OpenAI-compatible 支持方式调整。

### 7.5 JSON 解析

不要直接相信模型输出。

解析策略：

1. 提取文本。
2. 去掉 Markdown fence。
3. 找第一个 JSON object。
4. 用 `zod` 校验结构。
5. 坐标 clamp 到 0-1。
6. 过滤异常 bbox。

校验规则：

```text
hotspots 数量：0-8
label：1-60 字符
groundingPhrase：1-80 字符
sentence：1-180 字符
zh：1-120 字符
confidence：0-1
bbox.x/y/w/h：有限数字
```

### 7.6 bbox 过滤规则

必须过滤，不然 hover 会出现覆盖半张图的热点。

规则：

```ts
const MIN_AREA = 0.006
const MAX_AREA = 0.28
const MIN_SIDE = 0.035
const MAX_SIDE = 0.75
const MIN_CONFIDENCE = 0.45
const MAX_IOU = 0.55
```

过滤逻辑：

1. `w <= 0` 或 `h <= 0` 丢弃。
2. `area < MIN_AREA` 丢弃。
3. `area > MAX_AREA` 丢弃。
4. `w < MIN_SIDE` 或 `h < MIN_SIDE` 丢弃。
5. `w > MAX_SIDE` 或 `h > MAX_SIDE` 丢弃。
6. `confidence < MIN_CONFIDENCE` 丢弃。
7. bbox 彼此 IoU > `MAX_IOU` 时，保留 confidence 高的。
8. 最多保留 6 个。

如果过滤后少于 3 个：

- 页面仍显示图片。
- 显示提示：`这张图不适合自动分层，请换一个更具体的场景或重新生成。`

## 8. 前端实现

### 8.1 页面

`app/layer-demo/page.tsx`

职责：

- 引入 `SiteHeader`。
- 渲染 `LayerDemoWorkbench`。
- 页面背景沿用当前项目 `bg-background`。

不要做营销页。第一屏就是工具。

### 8.2 Workbench

`components/layer-demo/layer-demo-workbench.tsx`

状态：

```ts
type Stage = "idle" | "generating" | "analyzing" | "done" | "error"
```

第一版 API 是单请求，服务端内部先生成再分析；前端 stage 可以简单显示：

```text
生成并分析中...
```

后续如需更细腻，再改成 SSE。

UI 区域：

```text
顶部输入栏
左侧大图 canvas
右侧反馈 panel
底部 diagnostics / hotspot list
```

### 8.3 Canvas

`components/layer-demo/layer-demo-canvas.tsx`

核心结构：

```tsx
<div className="relative aspect-video overflow-hidden rounded-lg border bg-card">
  <img src={page.imageUrl} className="h-full w-full object-contain" />
  {page.hotspots.map((hotspot) => (
    <button
      style={{
        left: `${hotspot.bbox.x * 100}%`,
        top: `${hotspot.bbox.y * 100}%`,
        width: `${hotspot.bbox.w * 100}%`,
        height: `${hotspot.bbox.h * 100}%`,
      }}
    />
  ))}
</div>
```

注意：

- 如果图片用 `object-contain`，要处理 letterboxing，否则 bbox 会错位。
- 最稳的是容器按图片真实比例 `aspect-video`，图片 `object-cover` 或 `w-full h-full`。
- 第一版强制生成 16:9，容器也 16:9，避免坐标换算问题。

hover 样式：

```text
border-primary/70
bg-primary/15
shadow-[0_0_0_4px_rgba(...)]
backdrop-blur-[1px]
```

选中样式：

```text
border-primary
bg-primary/22
```

### 8.4 Feedback Panel

`components/layer-demo/layer-demo-feedback-panel.tsx`

显示：

- `label / zhLabel`
- `sentence`
- `zh`
- `nextPrompt`
- `confidence`
- `groundingPhrase`

播放按钮：

```ts
audio.src = `/api/pronunciation?word=${encodeURIComponent(hotspot.sentence)}&type=us`
```

如果有道不适合整句，可以第一版只播放 `label`。

## 9. 快速推进顺序

### 第 1 步：先写类型和 prompt

文件：

```text
types/layer-demo.ts
src/server/integrations/ai/layer-demo-prompts.ts
```

验收：

- TypeScript 能识别类型。
- prompt 文本独立，后续好调。

### 第 2 步：写服务端 generate API

文件：

```text
app/api/layer-demo/generate/route.ts
src/server/services/layer-demo-service.ts
```

先不接前端，用 curl / Postman 测：

```bash
curl -X POST http://localhost:3000/api/layer-demo/generate ^
  -H "Content-Type: application/json" ^
  -d "{\"prompt\":\"机场值机英语场景\"}"
```

验收：

- 返回 `page.imageUrl`。
- 返回至少 3 个 `hotspots`。
- bbox 坐标都在 0-1。

### 第 3 步：写前端页面

文件：

```text
app/layer-demo/page.tsx
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-feedback-panel.tsx
```

验收：

- 页面可打开。
- 输入 prompt 可生成。
- hover 有高亮。
- 点击右侧反馈更新。

### 第 4 步：做稳定性过滤

加入：

- bbox 面积过滤。
- confidence 过滤。
- IoU 去重。
- 少于 3 个热点时提示。

验收：

- 不出现覆盖整张图的大热点。
- 不出现 1px 小热点。
- 不出现两个热点几乎完全重叠。

### 第 5 步：准备录屏 demo

固定测试 prompt：

```text
机场值机英语场景
```

录屏流程：

1. 打开 `/layer-demo`。
2. 输入 prompt。
3. 点击生成。
4. hover passport / suitcase / counter。
5. 点击 passport。
6. 右侧出现句子和 nextPrompt。

## 10. 测试用例

### 10.1 机场值机

输入：

```text
机场值机英语场景
```

期望热点：

- passport
- boarding pass
- suitcase
- check-in counter
- departure board
- security gate

### 10.2 餐厅点餐

输入：

```text
餐厅点餐英语场景
```

期望热点：

- menu
- waiter
- table
- bill
- glass
- dish

### 10.3 酒店入住

输入：

```text
酒店前台入住英语场景
```

期望热点：

- front desk
- receptionist
- room key
- suitcase
- passport

## 11. 失败处理

### 11.1 图片生成失败

显示：

```text
图片生成失败，请稍后重试。
```

服务端记录：

- status
- request id
- model
- upstream error body 的前 500 字符

### 11.2 Vision 解析失败

不要让整个 demo 失败。

返回图片，但 hotspots 为空：

```json
{
  "page": {
    "imageUrl": "...",
    "hotspots": [],
    "diagnostics": {
      "warnings": ["vision_json_parse_failed"]
    }
  }
}
```

前端显示：

```text
图片已生成，但自动分层失败。请重新生成或换一个更具体的场景。
```

### 11.3 热点太少

少于 3 个热点时显示 warning，但仍允许查看图片。

## 12. 质量调参方向

如果 bbox 经常不准，优先调这些：

1. 图片 prompt 让物体更大、更清楚、少遮挡。
2. Vision prompt 要求只选 foreground objects。
3. 减少候选数量，先要 4 个，不要 8 个。
4. 要求 bbox tight。
5. 让模型返回 `reason`，方便观察它为什么选错。

不要第一时间上 SAM。bbox 候选不稳定时，SAM 也救不了整体体验。

## 13. 第二版升级：Grounded-SAM

第一版跑通后，再做：

```text
GPT Vision 输出 groundingPhrase
  -> GroundingDINO / Florence-2 云 API 找 bbox
  -> SAM2 云 API 根据 bbox 出 mask
  -> 前端用 PNG alpha mask 高亮
```

这个阶段再考虑：

- Replicate
- Hugging Face Inference Endpoint
- Roboflow / DeepDataSpace
- 自己部署 GPU 服务

当前阶段不做。

## 14. 验收标准

第一版完成标准：

- `/layer-demo` 页面可访问。
- 输入 `机场值机英语场景` 能生成图。
- 生成图后能得到至少 3 个热点。
- 鼠标移动到热点上有明显高亮。
- 点击热点后反馈面板正确更新。
- API key 不出现在客户端 bundle。
- API key 不写入 git。
- 不影响现有首页、登录、工作台、后台。
- `npm run lint` 通过，或者明确记录现有无关错误。

## 15. 最小传播版本

录屏标题：

```text
我做了一个可以点击学习的 AI 英语图解书 Demo
```

演示话术：

```text
输入一个英语学习场景，AI 先生成完整插画。
然后 GPT Vision 会自动找出图里可以点击学习的物体。
鼠标放上去会高亮，点一下就能看到对应英语句子和下一页学习方向。
```

这个 demo 的价值不是“高亮矩形很炫”，而是证明：

```text
AI 生成图
  -> AI 自动结构化理解
  -> 图片变成可交互学习材料
```

这和当前单词卡片项目的主线是顺的。

