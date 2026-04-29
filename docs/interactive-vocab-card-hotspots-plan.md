# 单词卡片可点击发音热区实施方案

本文档描述如何把当前“生成一张单词卡片图片”的能力，升级成“图片上每个单词气泡可点击并播放发音”的交互式单词卡片。

核心思路：

```text
生成图片成功
  -> 取 expandResult.words 作为目标词表
  -> PaddleOCR 识别图片中文字和坐标
  -> 大模型校对 OCR 结果，判断正确、拼写错误、额外词、缺失词
  -> 程序把坐标归一化并放大为点击热区
  -> 保存 interactiveMap
  -> 前端在图片上叠透明按钮
  -> 点击播放单词发音
```

目标不是把图片真正改造成 HTML，而是在原图上叠一层透明、响应式、可点击的坐标热区。

## 1. 当前已完成的基础

### 1.1 PaddleOCR 环境

当前项目已创建独立 Python 环境：

```powershell
E:\project\dancikapian\.venv-paddleocr
```

已安装：

```text
paddlepaddle 3.3.1
paddleocr    3.5.0
```

已验证 PaddlePaddle CPU 可运行：

```powershell
.\.venv-paddleocr\Scripts\python.exe -c "import paddle; paddle.utils.run_check()"
```

已验证 PaddleOCR 可对项目样例图输出文本和坐标：

```powershell
.\.venv-paddleocr\Scripts\python.exe scripts\paddleocr-card-ocr.py airport-vocab-gpt-image-2-1536x864.png --output "$env:TEMP\dancikapian-paddleocr-card-test\compact.json" --min-score 0.5
```

注意：Windows CPU 环境下 PaddleOCR 开启 MKL-DNN 会触发 PaddlePaddle 推理错误。当前脚本默认禁用 MKL-DNN，后续后端接入也必须保持默认关闭。

### 1.2 已新增 OCR 辅助脚本

文件：

```text
scripts/paddleocr-card-ocr.py
```

职责：

- 接收图片路径。
- 调用 PaddleOCR。
- 输出精简 JSON。
- 不接入业务数据库。
- 不调用大模型。

输出示例：

```json
{
  "inputPath": "E:\\project\\dancikapian\\airport-vocab-gpt-image-2-1536x864.png",
  "imageWidth": 1536,
  "imageHeight": 864,
  "ocrVersion": "PP-OCRv5",
  "lang": "en",
  "items": [
    {
      "id": "ocr_001",
      "text": "gate",
      "score": 0.99998337,
      "box": {
        "x": 91,
        "y": 50,
        "w": 73,
        "h": 43,
        "x1": 91,
        "y1": 50,
        "x2": 164,
        "y2": 93
      },
      "poly": [[91, 56], [164, 50], [167, 87], [94, 93]],
      "words": ["gate"],
      "wordBoxes": [[103, 60, 154, 87]]
    }
  ]
}
```

这个脚本后面可以直接由 Node 后端通过 `child_process.spawn` 调用。

## 2. 最终保存的数据结构

建议在每条 `generation_records` 记录里保存一个 `interactive_map` JSON 字段。

最小可用结构：

```ts
type GenerationInteractiveMap = {
  version: 1
  status: "success" | "partial" | "failed" | "skipped"
  imageWidth: number
  imageHeight: number
  source: {
    ocr: "paddleocr"
    ocrVersion: string
    matcher: "llm" | "rules" | "rules_and_llm"
    matchedAt: string
  }
  words: InteractiveWord[]
  extraWords: InteractiveExtraWord[]
  missingWords: InteractiveMissingWord[]
  diagnostics?: {
    ocrItemCount: number
    matchedCount: number
    extraCount: number
    missingCount: number
    warnings?: string[]
    errorMessage?: string
  }
}

type InteractiveWord = {
  expectedEn: string
  ocrText: string
  status: 1 | 2
  correctedEn: string
  ipa: string
  zh: string
  box: NormalizedBox
  hotspotBox: NormalizedBox
  rawBox: PixelBox
  ocrIds: string[]
  confidence: number
  audioUrl: string
  reason?: string
}

type InteractiveExtraWord = {
  status: 3
  ocrText: string
  box: NormalizedBox
  hotspotBox: NormalizedBox
  rawBox: PixelBox
  ocrIds: string[]
  confidence: number
  reason?: string
}

type InteractiveMissingWord = {
  expectedEn: string
  ipa: string
  zh: string
  reason?: string
}

type NormalizedBox = {
  x: number
  y: number
  w: number
  h: number
}

type PixelBox = {
  x: number
  y: number
  w: number
  h: number
}
```

对外可以简化成用户最关心的形态：

```json
{
  "imageWidth": 1536,
  "imageHeight": 864,
  "words": [
    {
      "expectedEn": "luggage",
      "ocrText": "lugage",
      "status": 2,
      "correctedEn": "luggage",
      "ipa": "[ˈlʌɡɪdʒ]",
      "zh": "行李",
      "box": { "x": 0.58, "y": 0.16, "w": 0.13, "h": 0.08 },
      "audioUrl": "https://dict.youdao.com/dictvoice?audio=luggage&type=2"
    }
  ],
  "extraWords": [],
  "missingWords": []
}
```

### 2.1 为什么要同时保存 box 和 hotspotBox

`box` 表示识别文字本身的位置。

`hotspotBox` 表示用户实际可点击区域，通常要比文字框更大。

原因：

- OCR 框只覆盖文字，不覆盖整个白色气泡。
- 用户会点击气泡边缘、空白处、音标或中文，不一定正好点英文单词。
- 移动端需要更大的命中面积。

因此后端应当保存：

```ts
box        // 真实 OCR/校对后的文字区域
hotspotBox // 放大后的点击区域
```

前端只用 `hotspotBox` 做按钮位置。

### 2.2 状态定义

```text
1：识别正确。图片里这个位置就是 prompt 里的目标单词。
2：图片或 OCR 内容存在拼写问题，但能明确对应到某个目标单词，返回 correctedEn。
3：这个 OCR 词不属于 prompt 目标词表，是多出来的、误识别的或不该出现的词。
missingWords：prompt 里要求生成，但 OCR/模型没有找到可靠位置。
```

注意：

- `missingWords` 不要硬塞进 `words`，因为没有可靠坐标。
- `extraWords` 可以保存，但前端第一版不需要渲染。
- `status=2` 仍然可以点击播放 `correctedEn` 的音频。

## 3. 目标词表从哪里来

不要从 prompt 文本重新解析目标词表。

当前生成链路里已经保存了结构化结果：

```text
generation_records.expand_result
```

里面包含：

```ts
{
  scene: {
    en: string
    zh: string
    description: string
  }
  words: Array<{
    en: string
    ipa: string
    zh: string
  }>
}
```

接入时应当使用：

```ts
record.expandResult.words
```

作为 `expectedWords`。

原因：

- 它已经是模型生成 prompt 使用的最终词表。
- 结构稳定，不需要正则解析 prompt。
- 包含 `en`、`ipa`、`zh`，可直接用于前端和音频。

## 4. PaddleOCR 接入方案

### 4.1 运行方式

后端不要把 PaddleOCR 作为 npm 依赖。

推荐方式：

```text
Node 后端
  -> child_process.spawn
  -> .venv-paddleocr/Scripts/python.exe
  -> scripts/paddleocr-card-ocr.py image-path --output temp-json
  -> 读取 temp-json
```

这样做的好处：

- Python OCR 环境和 Next 项目隔离。
- 部署时可以单独安装 PaddleOCR。
- 后续换 OCR 引擎不会影响业务代码。

### 4.2 Node 服务封装建议

新增文件：

```text
src/server/integrations/ocr/paddleocr-card.ts
```

职责：

- 找到 Python 可执行文件。
- 把图片 URL 下载/解析成本地临时文件。
- 调用 `scripts/paddleocr-card-ocr.py`。
- 读取输出 JSON。
- 转成 TypeScript 类型。
- 超时和错误处理。

建议接口：

```ts
export type PaddleOcrItem = {
  id: string
  text: string
  score: number
  box: {
    x: number
    y: number
    w: number
    h: number
    x1: number
    y1: number
    x2: number
    y2: number
  }
  poly?: number[][]
  words?: string[]
  wordBoxes?: number[][]
}

export type PaddleOcrResult = {
  inputPath: string
  imageWidth: number
  imageHeight: number
  ocrVersion: string
  lang: string
  items: PaddleOcrItem[]
}

export async function runPaddleOcrForCard(input: {
  imageUrl: string
  generationNo: string
  minScore?: number
  timeoutMs?: number
}): Promise<PaddleOcrResult>
```

### 4.3 环境变量

建议新增：

```env
PADDLEOCR_ENABLED=true
PADDLEOCR_PYTHON_PATH=E:\project\dancikapian\.venv-paddleocr\Scripts\python.exe
PADDLEOCR_SCRIPT_PATH=scripts/paddleocr-card-ocr.py
PADDLEOCR_TIMEOUT_MS=120000
PADDLEOCR_MIN_SCORE=0.5
```

生产环境可按服务器路径配置。

如果 `PADDLEOCR_ENABLED` 不是 `true`，生成图片成功后跳过交互地图生成，不影响主流程。

### 4.4 生产部署注意事项

服务器需要安装 Python 3.9-3.13 中的一个版本。当前本机使用 Python 3.12。

安装命令示例：

```powershell
python -m venv .venv-paddleocr
.\.venv-paddleocr\Scripts\python.exe -m pip install --upgrade pip setuptools wheel
.\.venv-paddleocr\Scripts\python.exe -m pip install paddlepaddle -i https://www.paddlepaddle.org.cn/packages/stable/cpu/
.\.venv-paddleocr\Scripts\python.exe -m pip install paddleocr
```

首次 OCR 会下载模型，建议上线前预热一次：

```powershell
.\.venv-paddleocr\Scripts\python.exe scripts\paddleocr-card-ocr.py path\to\sample.png --output "%TEMP%\ocr-prewarm.json"
```

模型缓存目录默认在：

```text
C:\Users\<User>\.paddlex\official_models
```

Linux 服务器会在对应用户 home 目录下缓存。

## 5. 大模型校对和匹配

### 5.1 大模型只做什么

大模型只负责：

- 判断 OCR 文本是否对应目标词。
- 判断 OCR 或图片文字是否有拼写错误。
- 给出修正后的正确拼写。
- 判断额外词。
- 判断缺失词。
- 合并多个 OCR 块。

大模型不要负责：

- 凭空创造坐标。
- 猜测不存在的单词位置。
- 新增目标词表之外的单词。
- 决定最终点击框放大比例。

坐标必须来自 OCR。

### 5.2 输入给大模型的数据

输入包含三类数据：

```json
{
  "expectedWords": [
    { "en": "luggage", "ipa": "[ˈlʌɡɪdʒ]", "zh": "行李" },
    { "en": "passport", "ipa": "[ˈpɑːspɔːrt]", "zh": "护照" }
  ],
  "ocrItems": [
    {
      "id": "ocr_001",
      "text": "lugage",
      "score": 0.71,
      "box": { "x": 820, "y": 120, "w": 110, "h": 35 }
    },
    {
      "id": "ocr_002",
      "text": "passport",
      "score": 0.93,
      "box": { "x": 240, "y": 300, "w": 120, "h": 35 }
    }
  ],
  "image": "原图或图片 URL，可选但推荐"
}
```

### 5.3 是否必须把图片传给大模型

最稳方案：传原图 + OCR 坐标 + OCR 文本 + 目标词表。

原因：

- 只给 OCR 文本时，大模型只能判断 OCR 文本和目标词是否接近。
- 不能区分“图片真的拼错了”和“OCR 识别错了”。
- 给图后，模型可以看指定区域的文字，更准确判断 `status=1` 或 `status=2`。

建议分两阶段推进：

```text
阶段 A：只传 expectedWords + ocrItems
  优点：最快接入；可以跑完整链路。
  缺点：不能严格判断图片真实拼写。

阶段 B：升级为 vision 校对
  优点：能看图，判断更准。
  缺点：需要当前模型网关支持图片输入。
```

第一版可以先做阶段 A。因为我们的主要目标是把热区位置和发音链路跑通。

### 5.4 LangGPT Prompt

建议 prompt：

```text
# Role: 单词卡片 OCR 校对与热区匹配专家

## Profile
你负责校对一张英文单词卡片图片中的标签文字。图片由之前的生成 prompt 生成，prompt 中明确列出了应该出现的英文单词、音标和中文释义。现在 OCR 已经识别出了若干文字块和坐标，你需要判断这些 OCR 文字块是否对应目标词表，并返回结构化结果。

## Input
1. expectedWords：目标词表，每项包含 en、ipa、zh。
2. ocrItems：OCR 识别结果，每项包含 id、text、box、confidence。
3. image：原始生成图片。box 坐标基于原图像素。如果当前请求没有提供 image，则只能基于 expectedWords 和 ocrItems 判断，不要声称自己看到了图片。

## Task
请逐个判断 OCR 识别出的英文标签与 expectedWords 的关系：
- 如果 OCR 文字准确对应目标词，标注 status=1。
- 如果 OCR 文字存在拼写错误、大小写错误、符号错误、OCR 误读，但能明确对应某个目标词，标注 status=2，并返回 correctedEn。
- 如果 OCR 文字不是目标词表中的任何单词，标注 status=3。
- 如果 expectedWords 中有目标词没有在 OCR 结果中找到，请放入 missingWords。
- 不要创造坐标。坐标只能来自 ocrItems。
- 不要新增 expectedWords 中不存在的目标词。
- 对短语、连字符、复数、大小写、标点做合理归一化后再判断。
- 忽略纯音标、纯中文、纯数字、时间、表格字段、航班号等明显不是目标英文标签的 OCR 项，除非它们和 expectedWords 明确匹配。
- 如果多个 OCR 块属于同一个标签，合并它们的 id，并返回覆盖它们的 union box。
- confidence 使用 0-1 数值，表达你对匹配关系的信心。

## StatusDefinition
- status=1：识别正确，图片里这个位置就是 expectedWords 中的目标单词。
- status=2：识别文本或图片文字疑似拼写有误，但能明确对应 expectedWords 中的某个目标单词。
- status=3：OCR 识别出一个不属于 expectedWords 的额外英文词或短语。

## OutputFormat
只返回 JSON，不要解释文字，不要使用 Markdown 代码块：

{
  "items": [
    {
      "status": 1,
      "expectedEn": "luggage",
      "ocrText": "luggage",
      "correctedEn": "luggage",
      "ocrIds": ["ocr_001"],
      "box": { "x": 120, "y": 80, "w": 180, "h": 64 },
      "confidence": 0.95,
      "reason": "识别文本与目标词一致"
    }
  ],
  "extraWords": [
    {
      "status": 3,
      "ocrText": "airportt",
      "ocrIds": ["ocr_009"],
      "box": { "x": 900, "y": 500, "w": 140, "h": 48 },
      "confidence": 0.8,
      "reason": "目标词表中不存在该词"
    }
  ],
  "missingWords": [
    {
      "expectedEn": "passport",
      "reason": "没有找到可靠 OCR 匹配"
    }
  ]
}
```

### 5.5 大模型输出校验

不要直接相信模型输出。

后端必须做校验：

- `items[].expectedEn` 必须存在于 `expectedWords`。
- `items[].ocrIds` 必须存在于 OCR 结果。
- `items[].box` 必须能由 `ocrIds` 的 union box 推导，或至少不能超出图片边界。
- `status` 只能是 `1 | 2`。
- `extraWords[].status` 必须是 `3`。
- `missingWords[].expectedEn` 必须存在于 `expectedWords`。
- 同一个 `expectedEn` 不应重复匹配多次。重复时保留 confidence 最高的一项，其余转入 diagnostics。

建议用 `zod` 定义 schema。

## 6. 热区生成规则

模型输出的是文字区域，不是点击区域。

后端需要把像素坐标转为归一化坐标，并放大。

### 6.1 坐标归一化

输入：

```ts
rawBox = { x: 820, y: 120, w: 110, h: 35 }
imageWidth = 1536
imageHeight = 864
```

输出：

```ts
box = {
  x: 820 / 1536,
  y: 120 / 864,
  w: 110 / 1536,
  h: 35 / 864
}
```

前端只使用归一化坐标。

原因：

- 图片在不同屏幕上会缩放。
- 原图尺寸不同。
- `object-contain` 会导致显示区域变化。

### 6.2 热区放大

建议第一版规则：

```ts
function expandBox(box, options) {
  const scaleX = 1.9
  const scaleY = 2.4
  const minW = 0.055
  const minH = 0.045

  const nextW = Math.max(box.w * scaleX, minW)
  const nextH = Math.max(box.h * scaleY, minH)
  const centerX = box.x + box.w / 2
  const centerY = box.y + box.h / 2

  return clampToImage({
    x: centerX - nextW / 2,
    y: centerY - nextH / 2,
    w: nextW,
    h: nextH
  })
}
```

建议参数：

```text
横向放大：1.8-2.2 倍
纵向放大：2.2-2.8 倍
最小宽度：图片宽度的 5.5%
最小高度：图片高度的 4.5%
```

### 6.3 边界裁剪

所有热区必须限制在图片范围内：

```ts
x >= 0
y >= 0
x + w <= 1
y + h <= 1
```

### 6.4 重叠处理

第一版可以允许少量重叠。

如果两个热区重叠严重：

- 优先保留 `status=1`。
- confidence 高的放在上层。
- 前端可用 `z-index` 按面积从大到小排序，小框在上。

第二版再做复杂避让。

### 6.5 白色气泡框检测

这不是第一版必须做，但后续可以加。

增强路线：

```text
OCR 找单词中心点
  -> OpenCV 找白色/低饱和圆角气泡区域
  -> 找包含单词中心的白框
  -> 热区使用整个白框
  -> 找不到白框时退回 OCR 框放大
```

这个方案点击体验更好，因为用户可以点击整个气泡。

但它对不同画风、白色背景、阴影、透明度更敏感，所以建议第二阶段做。

## 7. 音频策略

### 7.1 MVP：直接使用有道 dictvoice

第一版不建议保存 mp3 文件。

直接生成 URL：

```ts
function getYoudaoDictVoiceUrl(word: string, type: 1 | 2 = 2) {
  return `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(word)}&type=${type}`
}
```

常见约定：

```text
type=1：英式发音
type=2：美式发音
```

每个词保存：

```json
{
  "expectedEn": "luggage",
  "audioUrl": "https://dict.youdao.com/dictvoice?audio=luggage&type=2"
}
```

也可以不保存 `audioUrl`，前端按 `expectedEn` 动态拼接。为了让前端更简单，建议后端保存。

### 7.2 风险

`dictvoice` 更像公开词典资源地址，不是正式稳定 API。

风险：

- 有道可能改路径。
- 可能有防盗链或请求限制。
- 网络异常时无法播放。

### 7.3 稳定版：后端 pronunciation 代理

建议未来做：

```text
GET /api/pronunciation?word=luggage&type=us
```

后端内部可以：

- 先代理有道 dictvoice。
- 后续改成有道智云 TTS。
- 再后续缓存 mp3 到本地或对象存储。

这样前端永远只调用项目自己的 API，不关心底层音频来源。

第一版可以先不做这个代理。

## 8. 数据库改动

### 8.1 generation_records 增加字段

建议新增：

```sql
ALTER TABLE `generation_records`
  ADD COLUMN IF NOT EXISTS `interactive_map` JSON NULL AFTER `generate_result`;
```

Drizzle schema：

```ts
interactiveMap: json("interactive_map").$type<Record<string, unknown> | null>(),
```

需要改：

```text
src/server/db/schema.ts
drizzle/0001_init.sql
```

当前项目的 `ensureDatabaseSchema()` 会读取 `drizzle/0001_init.sql` 并执行 `CREATE TABLE`、`ALTER TABLE`，因此也要在 SQL 里加兼容式 `ALTER TABLE ADD COLUMN IF NOT EXISTS`。

### 8.2 类型定义

建议在：

```text
types/generator.ts
```

新增：

```ts
export type InteractiveWordStatus = 1 | 2 | 3

export interface GenerationInteractiveMapPayload {
  version: 1
  status: "success" | "partial" | "failed" | "skipped"
  imageWidth: number
  imageHeight: number
  words: GenerationInteractiveWordPayload[]
  extraWords: GenerationInteractiveExtraWordPayload[]
  missingWords: GenerationInteractiveMissingWordPayload[]
}
```

并在这些 payload 里增加：

```ts
interactiveMap?: GenerationInteractiveMapPayload | null
```

需要覆盖：

```text
UserGenerationPayload
GenerationVariantItemPayload
GenerationBatchItemPayload
```

### 8.3 API 序列化

需要改：

```text
src/server/services/generation-response-serializers.ts
src/server/services/generation-service.ts
src/server/services/generation-batch-service.ts
```

目标：

- 单图历史接口返回 `interactiveMap`。
- 候选图组详情返回 `interactiveMap`。
- 批量生成详情返回每张图的 `interactiveMap`。

第一版只在详情弹窗中使用，不一定要在历史列表小缩略图使用。

## 9. 后端处理流程

### 9.1 新增服务文件

建议新增：

```text
src/server/services/generation-interactive-map-service.ts
```

职责：

- 从成功生成记录读取 `imageUrl`、`expandResult.words`。
- 调用 PaddleOCR。
- 调用大模型匹配。
- 校验大模型输出。
- 生成 `box`、`hotspotBox`、`audioUrl`。
- 写回 `generation_records.interactive_map`。

建议导出：

```ts
export async function buildAndSaveGenerationInteractiveMap(recordId: number) {
  // 1. 读取 record
  // 2. 校验 status/imageUrl/expandResult.words
  // 3. OCR
  // 4. LLM match
  // 5. normalize + expand hotspots
  // 6. update generation_records.interactiveMap
}
```

### 9.2 不影响主生成流程

非常重要：交互地图失败不能导致图片生成失败。

建议写法：

```ts
try {
  await buildAndSaveGenerationInteractiveMap(finalRecord.id)
} catch (error) {
  console.warn("[interactive-map] build failed:", {
    generationNo: finalRecord.generationNo,
    error,
  })
}
```

原因：

- OCR 可能失败。
- 大模型可能超时。
- 服务器可能没装 PaddleOCR。
- 音频 URL 不影响图片价值。

用户至少应该拿到图片。

### 9.3 接入点

单张生成成功位置：

```text
src/server/services/generation-service.ts
processGeneration()
```

当前流程大致是：

```text
expandSceneTopic
generateVocabularyCardImage
persistGeneratedImage
update generation_records status=success
syncFeedbackCaseAfterGenerationProcessed
return finalRecord
```

接入点：

```text
成功 update 数据库并读取 finalRecord 后
-> buildAndSaveGenerationInteractiveMap(finalRecord.id)
```

候选图组/批量生成成功位置：

```text
src/server/services/generation-service.ts
processGenerationVariantGroup()
```

在每个 `record` 成功保存 `imageUrl` 后，调用同一个服务。

建议先做单张 `processGeneration()`，跑通后再加候选图组。

### 9.4 失败状态如何保存

如果 OCR 或 LLM 失败，不建议留空。可以保存：

```json
{
  "version": 1,
  "status": "failed",
  "imageWidth": 1536,
  "imageHeight": 864,
  "words": [],
  "extraWords": [],
  "missingWords": [],
  "diagnostics": {
    "ocrItemCount": 0,
    "matchedCount": 0,
    "extraCount": 0,
    "missingCount": 0,
    "errorMessage": "PaddleOCR timeout"
  }
}
```

如果 `PADDLEOCR_ENABLED=false`，可以保存：

```json
{
  "version": 1,
  "status": "skipped",
  "words": [],
  "extraWords": [],
  "missingWords": [],
  "diagnostics": {
    "warnings": ["PaddleOCR disabled"]
  }
}
```

也可以不保存。为了便于排查，建议保存 `failed/skipped`。

## 10. 前端接入方案

### 10.1 新增交互图片组件

建议新增：

```text
components/generation/interactive-generation-image.tsx
```

职责：

- 显示图片。
- 根据 `interactiveMap.words[].hotspotBox` 渲染透明按钮。
- 点击播放音频。
- 处理 object-contain 缩放。
- hover/focus 时可以显示轻微边框或 tooltip。

### 10.2 关键难点：object-contain 对齐

当前图片常用：

```tsx
className="object-contain"
```

如果外层容器比例和图片比例不一致，图片不会铺满整个容器，会出现上下或左右留白。

热区不能直接铺在整个外层容器上，否则会错位。

推荐方案：

```tsx
<div className="grid h-full w-full place-items-center">
  <div
    className="relative max-h-full max-w-full"
    style={{ aspectRatio: `${imageWidth} / ${imageHeight}` }}
  >
    <Image fill className="object-contain" />
    <button style={{ left, top, width, height }} />
  </div>
</div>
```

也就是：

- 外层负责居中。
- 内层严格保持原图宽高比。
- 图片和热区都放在同一个内层 relative 容器里。

这样 `x/y/w/h` 归一化坐标才会稳定对齐。

### 10.3 点击播放音频

前端可以维护一个复用的 Audio 实例：

```tsx
const audioRef = useRef<HTMLAudioElement | null>(null)

function playWord(item: InteractiveWord) {
  const audio = audioRef.current ?? new Audio()
  audioRef.current = audio
  audio.pause()
  audio.currentTime = 0
  audio.src = item.audioUrl
  void audio.play()
}
```

移动端注意：

- 必须由用户点击触发播放。
- 自动播放会被浏览器拦截。

### 10.4 热区视觉反馈

第一版建议默认透明，hover/focus 时显示轻微边框：

```tsx
className="
  absolute rounded-md
  focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary
  hover:bg-primary/10
"
```

不要默认画很多框，否则影响用户看图。

可以在点击后短暂显示：

```text
正在播放 luggage
```

但这不是第一版必须。

### 10.5 接入现有组件

当前图片展示组件：

```text
components/generation-preview-image.tsx
components/generation/generation-variant-panel.tsx
components/generation/batch-topic-variant-card.tsx
components/generation/generation-variant-thumb.tsx
```

第一版只建议接入大图区域：

```text
components/generation/generation-variant-panel.tsx
components/generation/batch-topic-variant-card.tsx
```

不要在小缩略图上渲染热区。

原因：

- 缩略图太小，点击不准。
- UI 会复杂。
- 大图详情才是学习场景。

## 11. API 数据流

### 11.1 用户生成历史

接口：

```text
GET /api/generations
```

当前返回：

```text
generationGroups
generationGroups.items[]
```

需要让成功图片 item 带上：

```ts
interactiveMap?: GenerationInteractiveMapPayload | null
```

### 11.2 单张详情

接口：

```text
GET /api/generations/[generationNo]
```

需要返回：

```ts
generation.interactiveMap
```

### 11.3 批量详情

接口：

```text
GET /api/generation-batches/[batchNo]
```

需要让：

```text
batch.items[]
batch.topicGroups[].items[]
```

携带 `interactiveMap`。

## 12. 快速推进路线

建议按 6 个小 PR 或 6 个小步骤推进。

### Step 1：数据库和类型

目标：数据可以保存和返回。

修改：

```text
src/server/db/schema.ts
drizzle/0001_init.sql
types/generator.ts
src/server/services/generation-response-serializers.ts
```

验收：

```powershell
npm run lint
```

确认：

- TypeScript 通过。
- 新字段不会影响旧数据。
- 未生成交互地图时接口返回 `null` 或省略字段。

### Step 2：Node 调 PaddleOCR

目标：后端服务能从 `imageUrl` 得到 OCR 结果。

新增：

```text
src/server/integrations/ocr/paddleocr-card.ts
```

依赖：

```text
scripts/paddleocr-card-ocr.py
```

验收方式：

- 写一个临时脚本或测试调用样例图片。
- 输出包含 `imageWidth/imageHeight/items`。
- 失败时能给出明确错误。

关键点：

- 设置 timeout。
- 临时文件清理。
- Python 路径从 env 读取。
- Windows 路径要用 `spawn(file, args)`，不要拼 shell 字符串。

### Step 3：规则匹配 fallback

目标：不依赖大模型，也能先匹配一批明显正确的词。

新增：

```text
src/server/services/generation-interactive-map-service.ts
```

先实现规则：

- normalize 英文文本。
- 精确匹配 `expectedWords.en`。
- 忽略音标、数字、中文、时间、航班号。
- 生成 `status=1`。
- 没匹配的 expectedWords 放入 `missingWords`。
- 没匹配的 OCR 英文词先放入 `extraWords`。

验收：

- 可以生成最小 `interactiveMap`。
- 前端暂时不用。

这样做的价值：

- 先打通数据结构。
- 即使大模型没接好，也能有可点击词。

### Step 4：接入大模型校对

目标：让模型判断 `status=1/2/3/missingWords`。

新增或修改：

```text
src/server/integrations/ai/vocab-card-ocr-match.ts
```

建议接口：

```ts
export async function matchVocabularyCardOcr(input: {
  expectedWords: WordItem[]
  ocrItems: PaddleOcrItem[]
  imageUrl?: string
}): Promise<MatchedOcrResult>
```

第一版可以只传文本：

```text
expectedWords + ocrItems
```

第二版再升级支持 vision：

```text
expectedWords + ocrItems + image
```

验收：

- 模型输出必须通过 zod 校验。
- 模型乱输出时 fallback 到规则匹配。
- `status=2` 能返回 `correctedEn`。

### Step 5：生成成功后保存 interactiveMap

目标：每张图生成后自动保存交互数据。

修改：

```text
src/server/services/generation-service.ts
```

先接：

```text
processGeneration()
```

再接：

```text
processGenerationVariantGroup()
```

要求：

- 交互地图失败不影响图片生成成功。
- 失败写 warning log。
- 可以通过 env 开关关闭。

验收：

- 生成一张图。
- 数据库 `interactive_map` 有内容。
- 历史接口能返回。

### Step 6：前端热区播放

目标：用户在详情大图中点击单词播放音频。

新增：

```text
components/generation/interactive-generation-image.tsx
```

修改：

```text
components/generation/generation-variant-panel.tsx
components/generation/batch-topic-variant-card.tsx
```

验收：

- 图片显示比例不变。
- 热区和单词位置对齐。
- 点击目标词可播放。
- 移动端点击区域足够大。
- 没有 `interactiveMap` 时仍显示普通图片。

## 13. 推荐实现顺序

最稳的顺序：

```text
1. DB 字段 + 类型
2. OCR Node 封装
3. 规则匹配生成 interactiveMap
4. 前端渲染热区播放
5. 大模型校对替换/增强规则匹配
6. 批量/候选图完整接入
7. 视觉模型校对
8. 白色气泡框检测
9. 后端音频代理和缓存
```

为什么不先做大模型：

- 大模型输出有不确定性。
- 没有前端热区时，看不出业务价值。
- 规则匹配可以先打通完整闭环。

第一版 MVP 标准：

```text
生成后有 interactiveMap
详情大图能点 6-10 个识别正确的英文词
点击能播放有道音频
OCR/模型失败不影响图片生成
```

## 14. 错误处理策略

### 14.1 PaddleOCR 失败

保存：

```json
{
  "status": "failed",
  "words": [],
  "extraWords": [],
  "missingWords": [],
  "diagnostics": {
    "errorMessage": "PaddleOCR timeout"
  }
}
```

前端：

- 不显示热区。
- 不显示错误给普通用户。

后台管理或诊断页可以展示错误。

### 14.2 大模型失败

策略：

```text
优先使用规则匹配 fallback
fallback 也失败才保存 failed
```

这样即使模型不可用，也能点一部分单词。

### 14.3 音频播放失败

前端：

- 捕获 `audio.play()` reject。
- 可以 toast：`发音加载失败，请稍后重试`。

不要影响图片展示。

### 14.4 识别不完整

如果 `missingWords` 不为空：

- 用户端第一版不展示。
- 管理端或质量反馈可展示。

未来可以用它做自动质量评分：

```text
缺失词 > 2
或 status=2 超过 2 个
或 extraWords 很多
=> 标记图片质量风险
```

## 15. 测试计划

### 15.1 单元测试

建议测试纯函数：

- normalize 英文。
- union OCR boxes。
- 像素坐标转归一化坐标。
- hotspot 放大和边界裁剪。
- 有道音频 URL 生成。
- 大模型输出 zod 校验。

### 15.2 集成测试

测试：

- 给一张本地图片，能跑 PaddleOCR。
- OCR JSON 能转成内部结构。
- 规则匹配能生成 `interactiveMap`。
- 失败时返回 `status=failed` 或 fallback。

### 15.3 前端手动验收

至少测：

- 桌面端详情图。
- 移动端详情图。
- 16:9 图片。
- 1:1 图片。
- 竖图。
- 没有 interactiveMap 的旧图。
- 音频播放失败。

### 15.4 Playwright 验收

后续可以用浏览器自动化检查：

- 热区按钮数量等于 `interactiveMap.words.length`。
- 点击第一个热区后，页面没有 console error。
- 响应式视口下热区没有跑出图片容器。

音频实际播放不一定适合自动化断言，可以 mock。

## 16. 性能和成本

### 16.1 OCR 耗时

当前本机 CPU 样例图：

```text
约 23-27 秒
```

首次运行还会下载模型，耗时更长。

上线建议：

- 预热模型。
- 后台异步生成 interactiveMap。
- 不阻塞图片成功状态。

### 16.2 大模型耗时

文本匹配通常较快。

Vision 校对会更慢、更贵。

建议：

```text
MVP：文本模型校对
稳定后：只对低置信度项或 status=2/3/missing 场景启用 vision
```

也就是：

```text
规则精确匹配通过的词，不一定要 vision 复核。
OCR 低分、疑似拼错、额外词、缺失词，再交给 vision。
```

## 17. 后续增强

### 17.1 白色气泡框检测

用 OpenCV 找气泡轮廓，让点击区域覆盖整个白框。

优先级：第二阶段。

### 17.2 交互式 HTML 导出

未来可以导出：

```text
image.png
interactive-map.json
index.html
audio urls
```

甚至打包成 ZIP，用户离线打开。

优先级：第三阶段。

### 17.3 发音缓存

如果有道 dictvoice 不稳定，可以做：

```text
/api/pronunciation
  -> 查缓存
  -> 没缓存则请求 TTS
  -> 保存 mp3 到 storage
  -> 返回本地 URL
```

优先级：第三阶段。

### 17.4 自动质量评分

基于 `interactiveMap` 可以自动判断图片质量：

```text
expectedWords 10 个
matched 8 个
missing 2 个
status=2 1 个
extra 3 个
=> qualityScore
```

这可以接入现有“图片有误/质量反馈”流程。

## 18. 第一轮开发任务清单

建议第一轮只做这些：

```text
[ ] 新增 generation_records.interactive_map
[ ] 新增 interactive map 类型
[ ] 新增 PaddleOCR Node 封装
[ ] 新增规则匹配 fallback
[ ] 生成成功后异步保存 interactiveMap
[ ] 用户详情大图渲染热区
[ ] 点击播放有道 dictvoice
```

第一轮暂不做：

```text
[ ] vision 校对
[ ] 白色气泡框检测
[ ] 音频文件缓存
[ ] HTML/ZIP 交互卡导出
[ ] 管理端质量评分
```

原因：先把最短闭环跑通。

## 19. 第二轮开发任务清单

```text
[ ] 接入大模型 LangGPT 校对 prompt
[ ] 对模型输出做 zod 校验
[ ] 低置信度时 fallback 到规则匹配
[ ] 保存 status=1/2/3/missingWords
[ ] 管理端展示 OCR 诊断信息
```

## 20. 第三轮开发任务清单

```text
[ ] vision 模型看图复核
[ ] OpenCV 白框检测
[ ] /api/pronunciation 后端代理
[ ] 音频缓存
[ ] 可交互 HTML/ZIP 导出
```

## 21. 最终验收标准

功能验收：

```text
1. 新生成的单词卡片会生成 interactiveMap。
2. 图片详情页可点击至少大多数英文标签。
3. 点击后播放对应 expectedEn 的发音。
4. OCR 或大模型失败不影响图片生成成功。
5. 旧图片没有 interactiveMap 时仍正常显示。
```

数据验收：

```text
1. interactiveMap.imageWidth/imageHeight 正确。
2. words[].box 是 0-1 归一化坐标。
3. words[].hotspotBox 不超出 0-1 范围。
4. status=2 时 correctedEn 必须存在且来自 expectedWords。
5. missingWords 不包含坐标。
```

体验验收：

```text
1. 桌面端热区对齐。
2. 移动端热区对齐。
3. 点击区域比文字略大，容易点中。
4. 热区默认不干扰看图。
5. hover/focus 有可感知反馈。
```

工程验收：

```powershell
npm run lint
.\.venv-paddleocr\Scripts\python.exe -m py_compile scripts\paddleocr-card-ocr.py
```

## 22. 推荐下一步

下一步先做第一轮开发：

```text
DB 字段 + 类型
-> Node 调 PaddleOCR
-> 规则匹配 fallback
-> 前端热区播放
```

这一步完成后，即使没有大模型，也已经能验证：

- PaddleOCR 坐标是否够用。
- 热区放大比例是否舒服。
- 前端图片缩放是否对齐。
- 有道音频是否能稳定播放。

确认这条闭环可用后，再加大模型校对，风险最低。
