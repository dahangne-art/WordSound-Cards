# Flipbook Layer Demo 技术方案

目标：在当前 `dancikapian` 项目里做一个独立 demo 页面。用户输入一句话，系统生成一张完整大图，然后自动分析图里可点击的内容；鼠标移动到对象上时高亮，点击对象后给出反馈。第一版只验证“完整图 -> 自动热点 -> hover 高亮 -> click 反馈”这条链路，不进入多页 flipbook 生成。

## 核心判断

这个 demo 的关键不是前端 hover。前端 hover 可以用 `absolute button`、SVG overlay、canvas mask、CSS blend mode 做。

真正难点是：完整 AI 图片生成后，如何稳定拿到“对象语义 + 位置”。

不要让一个大模型直接“凭感觉”返回坐标作为最终答案。更稳的方案是两段式：

1. VLM 负责理解图片，列出值得点击的对象和点击后的学习反馈。
2. Grounding / segmentation 模型负责把对象短语定位到图上。

第一版为了确保能跑通，可以先用 VLM bbox 做矩形高亮；第二版再接 GroundingDINO / Florence-2 / SAM2 做更稳的定位和轮廓高亮。

## 为什么当前项目适合做

当前项目已经有这些能力：

- `src/server/integrations/ai/generate-vocab-card.ts`：已有 `gpt-image-2` / 图片生成网关。
- `lib/ithnik.ts`：已有 OpenAI-compatible 图像与文本网关封装。
- `app/api/pronunciation/route.ts`：已有英文发音代理。
- `components/generation/interactive-generation-image.tsx`：已有图片热点 overlay 经验。
- `src/server/integrations/ocr/*`：已有 OCR / 气泡检测能力，可作为后续质量检查。

所以不要单独开新项目。直接在当前 Next.js 项目里加一个隔离 demo 入口。

## Demo 场景选择

推荐默认场景：`airport check-in English scene`

原因：

- 物体边界清楚：passport、boarding pass、suitcase、check-in counter、departure board、security gate。
- 英语学习价值明确：每个对象都可以挂一句常用英语。
- 对 grounding 友好：对象名称具体，不抽象。
- 对外传播容易讲：点击机场图，学习机场英语。

备选场景：

- `restaurant ordering English scene`
- `hotel front desk English scene`
- `classroom objects vocabulary scene`

第一版不要用“抽象语法概念”“复杂机械剖面”“人群拥挤场景”。这些会降低定位成功率。

## 用户体验

页面：`/layer-demo`

流程：

1. 用户输入：`机场值机英语场景`。
2. 点击生成。
3. 页面展示一张 16:9 完整插画。
4. 系统自动分析图中 4-8 个可点击对象。
5. 鼠标移到对象区域：矩形或半透明轮廓高亮。
6. 点击对象：右侧反馈面板显示：
   - 对象名称
   - 英文句子
   - 中文解释
   - next prompt
   - 定位置信度
7. 可点击“播放发音”，复用 `/api/pronunciation`。

第一版点击后不生成下一页，只显示反馈。这样能把技术风险集中在“自动分层高亮”。

## 数据结构

```ts
type LayerDemoPage = {
  id: string
  prompt: string
  imageUrl: string
  imageWidth: number
  imageHeight: number
  hotspots: LayerDemoHotspot[]
  diagnostics: {
    imageModel: string
    plannerModel: string
    groundingProvider: "vlm_bbox" | "grounding_dino" | "florence2" | "sam2"
    createdAt: string
  }
}

type LayerDemoHotspot = {
  id: string
  label: string
  groundingPhrase: string
  bbox: {
    x: number
    y: number
    w: number
    h: number
  }
  maskSvgPath?: string
  maskUrl?: string
  cutoutUrl?: string
  sentence: string
  zh: string
  nextPrompt: string
  confidence: number
  source: "vlm_bbox" | "grounding" | "sam"
}
```

坐标全部归一化到 0-1，前端用百分比渲染。

## 技术路线 A：先保证跑通

这是第一版推荐路线。

```text
输入主题
  -> 调当前项目 gpt-image-2 图片生成链路生成完整图
  -> 调 VLM 分析图片，返回候选对象 + bbox + 句子 + nextPrompt
  -> 前端渲染 bbox 矩形高亮
  -> 点击显示反馈
```

优点：

- 不需要 GPU。
- 不需要 Python 服务。
- 最少接入新依赖。
- 依赖当前项目已有 API 网关，最容易一天内跑通。

缺点：

- bbox 不一定非常准。
- 高亮是矩形，不是物体轮廓。
- 需要 prompt 约束生成图：对象要大、清楚、少遮挡。

VLM 分析 prompt 要求：

```text
你是一名视觉交互标注员。
请查看这张教育插画，找出 4-8 个适合点击继续学习的具体物体。
只选择边界清楚、面积足够大、对英语学习有价值的对象。
返回 JSON，不要 Markdown。

每个对象返回：
- label: 英文对象名
- groundingPhrase: 用于定位模型的短语，必须是具体可见名词
- bbox: 归一化坐标 {x,y,w,h}
- sentence: 一个自然英文句子
- zh: 中文解释
- nextPrompt: 点击后下一页应该解释什么
- confidence: 0-1

过滤规则：
- 不要选择背景、地面、墙面、天空
- 不要选择小于图片 3% 面积的对象
- 不要选择严重重叠、遮挡、边界不清的对象
- bbox 必须紧贴对象，不要覆盖半张图
```

前端高亮：

```text
relative image container
  img
  button hotspot bbox
    hover: ring + translucent fill
    selected: stronger fill
```

第一版成功标准：

- 机场图能生成。
- 至少出现 4 个热点。
- hover 能稳定高亮。
- 点击能显示对应反馈。
- 如果 bbox 偏一些，但大体覆盖对象，算通过。

## 技术路线 B：稳定升级版

这是第二版路线。

```text
完整图
  -> VLM 列出候选对象
  -> GroundingDINO / Florence-2 根据 groundingPhrase 输出 bbox
  -> SAM2 根据 bbox 输出 mask
  -> 生成 maskUrl / cutoutUrl
  -> 前端按 mask 做轮廓高亮
```

模型选择：

- GroundingDINO：开放词表检测，适合“用语言找图中对象”。
- Florence-2：支持 object detection、dense region caption、region proposal、OCR with region，可作为 bbox 方案。
- SAM2：根据 bbox / point 生成对象 mask，适合做轮廓高亮。
- Grounded-SAM-2：把 GroundingDINO / Florence-2 / SAM2 串起来的现成 pipeline。

无 GPU 推进方式：

1. 先不本地跑模型。
2. 接云端推理服务：
   - Replicate 上找 Grounded-SAM / SAM2 / GroundingDINO 类模型。
   - Hugging Face Inference Endpoint 部署 Florence-2 或 GroundingDINO。
   - Roboflow / DeepDataSpace 若可用，作为 grounding API。
3. 当前 Next.js 服务只调用远程 API，保存返回的 bbox / mask。

升级成功标准：

- bbox 比 VLM bbox 更贴物体。
- mask 能生成透明高亮区域。
- hover 不再是大矩形，而是对象轮廓。

## 前端高亮方案

第一版：矩形高亮。

实现简单，适合快速验证。

```text
button absolute
background: rgba(234, 88, 12, 0.12)
border: 1px solid rgba(234, 88, 12, 0.65)
box-shadow: 0 0 0 4px rgba(234, 88, 12, 0.12)
```

第二版：mask 高亮。

两种实现：

1. SVG path overlay
   - 服务端把 mask 轮廓转成 SVG path。
   - 前端渲染 `<svg><path /></svg>`。
   - hover 时改变 fill / stroke。

2. PNG alpha mask overlay
   - 服务端保存一张透明 PNG mask。
   - 前端 hover 时显示 tinted mask。
   - 实现简单，但文件更多。

建议第二版先用 PNG alpha mask，少做复杂 SVG path 转换。

## 图片生成 prompt

为了提高定位稳定性，生成图必须服务后续 grounding。

模板：

```text
Create a clean 16:9 educational illustration for English learning.

Topic: {userInput}

Requirements:
- One complete coherent scene, not a collage.
- 6 to 8 clearly separated foreground objects.
- Each important object should be large enough and visually distinct.
- Minimal overlap between objects.
- Clean outlines and simple shapes.
- Warm paper-like teaching material style.
- No tiny labels, no dense text, no crowded background.
- The scene should include objects useful for English learning.
- Avoid photorealism. Use clean educational illustration.
```

这个 prompt 的目的不是单纯好看，而是让后续定位模型更容易成功。

## 建议文件结构

第一版实现时，新增这些文件：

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

如果上第二版云端 grounding，再加：

```text
src/server/integrations/vision/grounding-client.ts
src/server/integrations/vision/mask-client.ts
src/server/integrations/vision/mask-postprocess.ts
```

## API 设计

第一版只需要一个接口。

`POST /api/layer-demo/generate`

请求：

```json
{
  "prompt": "机场值机英语场景"
}
```

返回：

```json
{
  "page": {
    "id": "ld_...",
    "prompt": "机场值机英语场景",
    "imageUrl": "/uploads/layer-demo/2026/05/ld_....png",
    "imageWidth": 1536,
    "imageHeight": 1024,
    "hotspots": [
      {
        "id": "passport",
        "label": "passport",
        "groundingPhrase": "passport",
        "bbox": { "x": 0.18, "y": 0.56, "w": 0.12, "h": 0.1 },
        "sentence": "May I see your passport, please?",
        "zh": "请出示您的护照。",
        "nextPrompt": "Explain passport control English in an airport.",
        "confidence": 0.82,
        "source": "vlm_bbox"
      }
    ],
    "diagnostics": {
      "imageModel": "gpt-image-2",
      "plannerModel": "deepseek-v3.2 / vision model",
      "groundingProvider": "vlm_bbox",
      "createdAt": "..."
    }
  }
}
```

## 稳定性策略

1. 候选对象限制在 4-8 个。
2. 过滤面积过小的 bbox。
3. 过滤面积过大的 bbox。
4. 过滤重叠严重的 bbox。
5. 置信度低于 0.45 的热点不显示。
6. 如果可用热点少于 3 个，提示“本次图像不适合自动分层，请换一个更具体的场景”。
7. 默认场景使用机场，降低失败概率。

## 测试用例

优先测试：

```text
机场值机英语场景
```

预期热点：

- passport
- boarding pass
- suitcase
- check-in counter
- departure board
- security gate

第二组：

```text
餐厅点餐英语场景
```

预期热点：

- menu
- waiter
- table
- bill
- glass
- dish

第三组：

```text
酒店前台入住英语场景
```

预期热点：

- front desk
- room key
- suitcase
- receptionist
- passport

## 验收标准

第一版验收：

- 页面可以打开。
- 输入一句话可以生成图。
- 图生成后 30 秒内出现热点。
- 鼠标 hover 至少 3 个热点有高亮。
- 点击热点后右侧反馈面板更新。
- 不依赖本机 GPU。
- 不影响现有首页、生成工作台、后台。

第二版验收：

- 至少 3 个热点使用 mask 轮廓高亮。
- 矩形覆盖误差明显小于 VLM bbox。
- 对同一张图重复分析，热点结果基本稳定。

## 外部方案参考

- OpenAI Image API：`gpt-image-2` 支持图像生成与编辑，Image API 返回 base64 图像数据，格式支持 `png/jpeg/webp`；官方也说明模型在精确布局控制上仍有局限。
- GroundingDINO：开放词表检测，“Detect everything with language”，适合用文本短语定位对象。
- SAM2：支持 promptable visual segmentation，可用 box / point 作为提示分割图像对象。
- Florence-2：支持 object detection、dense region caption、region proposal、OCR with region，能输出 bbox。
- Grounded-SAM-2：把 GroundingDINO / Florence-2 / SAM2 串起来，适合做后续稳定版。

## 结论

第一版不要追 PSD。PSD 是结果形态，不是运行时核心。

这个 demo 的运行时核心应该是：

```text
完整图 + hotspot JSON + bbox/mask overlay
```

先用当前项目里的 `gpt-image-2` 生成图，再用 VLM bbox 跑通矩形高亮。等这个 demo 证明交互成立，再接 Grounded-SAM 云服务把矩形高亮升级成物体轮廓高亮。

