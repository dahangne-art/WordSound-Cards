# 单词卡片可点击发音热区开发 Checklist

本文档是 `docs/interactive-vocab-card-hotspots-plan.md` 的执行清单。

目标：把生成后的单词卡片图片升级为可点击发音的交互图片。每张图片保存一份 `interactiveMap`，前端根据里面的单词位置渲染透明热区，用户点击后播放对应单词音频。

本文只列代码层面要完成的事项和验收层面的可观察结果，不包含最终测试命令。

## 0. 前置约定

### 0.1 功能边界

- [x] 图片生成仍然是主功能，交互热区是增强功能。
- [x] PaddleOCR 失败时，不能导致图片生成失败。
- [x] 大模型校对失败时，不能导致图片生成失败。
- [x] 没有 `interactiveMap` 的旧图片必须继续正常显示。
- [x] 第一版只在详情大图上渲染热区，不在历史列表缩略图上渲染。
- [x] 第一版音频使用有道 `dictvoice` URL，不保存 mp3 文件。
- [x] 第一版可以先有规则匹配 fallback，大模型校对作为增强接入。

### 0.2 数据状态定义

- [x] `status=1` 表示 OCR/图片中的英文标签与目标词一致。
- [x] `status=2` 表示识别内容或图片文字存在拼写问题，但能明确对应目标词。
- [x] `status=3` 表示 OCR 识别出了目标词表之外的额外词。
- [x] `missingWords` 表示目标词表中没有找到可靠位置的词。
- [x] `missingWords` 不保存坐标。
- [x] `status=2` 的播放单词使用 `correctedEn`。
- [x] 前端默认只对 `words` 渲染可点击热区，不渲染 `extraWords`。

## 1. 数据库和类型

### 1.1 数据库字段

代码层面：

- [x] 在 `src/server/db/schema.ts` 的 `generationRecords` 表中新增 `interactiveMap` 字段。
- [x] 字段映射到数据库列 `interactive_map`。
- [x] 类型使用 `json("interactive_map").$type<Record<string, unknown> | null>()` 或更具体的交互地图类型。
- [x] 在 `drizzle/0001_init.sql` 的 `CREATE TABLE generation_records` 里新增 `interactive_map JSON NULL`。
- [x] 在 `drizzle/0001_init.sql` 的兼容 `ALTER TABLE generation_records` 里新增 `ADD COLUMN IF NOT EXISTS interactive_map JSON NULL`。
- [x] 字段位置建议放在 `generate_result` 后面，方便排查生成相关数据。

验收层面：

- [x] 新建数据库可以创建 `interactive_map` 字段。
- [x] 已有数据库启动时可以自动补齐 `interactive_map` 字段。
- [x] 旧记录没有该字段内容时，业务接口不会报错。
- [x] `interactive_map` 为空时，前端仍然显示普通图片。

### 1.2 TypeScript 类型

代码层面：

- [x] 在 `types/generator.ts` 新增 `NormalizedBox` 类型。
- [x] 在 `types/generator.ts` 新增 `PixelBox` 类型。
- [x] 在 `types/generator.ts` 新增 `InteractiveWordStatus = 1 | 2 | 3`。
- [x] 在 `types/generator.ts` 新增 `GenerationInteractiveWordPayload`。
- [x] 在 `types/generator.ts` 新增 `GenerationInteractiveExtraWordPayload`。
- [x] 在 `types/generator.ts` 新增 `GenerationInteractiveMissingWordPayload`。
- [x] 在 `types/generator.ts` 新增 `GenerationInteractiveMapPayload`。
- [x] 在 `UserGenerationPayload` 中增加 `interactiveMap?: GenerationInteractiveMapPayload | null`。
- [x] 在 `GenerationVariantItemPayload` 中增加 `interactiveMap?: GenerationInteractiveMapPayload | null`。
- [x] 在 `GenerationBatchItemPayload` 中增加 `interactiveMap?: GenerationInteractiveMapPayload | null`。
- [x] 在 `GenerationBatchTopicGroupPayload.items` 使用的 item 类型能携带 `interactiveMap`。

验收层面：

- [x] 前端组件可以通过类型直接访问 `item.interactiveMap`。
- [x] 单图、候选图、批量图的数据结构都能表达交互地图。
- [x] 没有交互地图时，类型允许 `null` 或 `undefined`。

### 1.3 API 序列化

代码层面：

- [x] 在 `src/server/services/generation-response-serializers.ts` 的公共 row 类型里包含 `interactiveMap`。
- [x] `serializeUserGeneration()` 返回 `interactiveMap`。
- [x] `serializeUserGenerationDetail()` 返回 `interactiveMap`。
- [x] `src/server/services/generation-service.ts` 查询用户生成记录时选择 `generationRecords.interactiveMap`。
- [x] `src/server/services/generation-service.ts` 序列化候选图组时保留 `interactiveMap`。
- [x] `src/server/services/generation-batch-service.ts` 批量详情序列化时保留 `interactiveMap`。
- [x] 管理端列表如果不需要展示热区，可以不暴露完整 `interactiveMap`，避免列表 payload 过大。

验收层面：

- [x] `GET /api/generations` 的候选图详情数据中可以拿到 `interactiveMap`。
- [x] `GET /api/generations/[generationNo]` 的详情数据中可以拿到 `interactiveMap`。
- [x] `GET /api/generation-batches/[batchNo]` 的批量详情 item 中可以拿到 `interactiveMap`。
- [x] 列表页缩略图没有因为新增字段变慢或渲染异常。

## 2. PaddleOCR 后端封装

### 2.1 环境变量

代码层面：

- [x] 在环境读取逻辑中支持 `PADDLEOCR_ENABLED`。
- [x] 支持 `PADDLEOCR_PYTHON_PATH`。
- [x] 支持 `PADDLEOCR_SCRIPT_PATH`。
- [x] 支持 `PADDLEOCR_TIMEOUT_MS`。
- [x] 支持 `PADDLEOCR_MIN_SCORE`。
- [x] 默认 `PADDLEOCR_ENABLED` 为关闭或明确可控，避免未部署 Python 时误触发。
- [x] 默认 `PADDLEOCR_SCRIPT_PATH` 指向 `scripts/paddleocr-card-ocr.py`。
- [x] 默认 `PADDLEOCR_MIN_SCORE` 可设为 `0.5`。
- [x] 默认 `PADDLEOCR_TIMEOUT_MS` 可设为 `120000`。

验收层面：

- [x] 生产环境可以通过 env 开关启用或关闭 OCR。
- [x] Python 路径不写死在业务代码里。
- [x] OCR 脚本路径可配置。
- [x] 未配置 OCR 时，图片生成流程仍正常。

### 2.2 OCR 集成模块

代码层面：

- [x] 新增 `src/server/integrations/ocr/paddleocr-card.ts`。
- [x] 定义 `PaddleOcrItem` 类型。
- [x] 定义 `PaddleOcrResult` 类型。
- [x] 实现 `runPaddleOcrForCard()`。
- [x] 使用 `child_process.spawn` 调用 Python，不拼接 shell 字符串。
- [x] 把远程或本地 `imageUrl` 解析成本地临时图片文件。
- [x] 复用现有 `resolveImageAsset()` 读取图片 buffer。
- [x] 临时图片文件写入系统 temp 目录。
- [x] OCR 输出 JSON 写入系统 temp 目录。
- [x] OCR 完成后读取 JSON 并解析。
- [x] OCR 完成后尽量清理临时文件。
- [x] Python 子进程超时后能终止。
- [x] Python 子进程非 0 退出时抛出包含 stderr/stdout 摘要的错误。
- [x] OCR 输出结构异常时抛出可读错误。
- [x] Windows 路径和空格路径要能正常处理。

验收层面：

- [x] 给定一张生成图片 URL，可以得到 `imageWidth`、`imageHeight` 和 `items`。
- [x] 每个 OCR item 至少包含 `id`、`text`、`score`、`box`。
- [x] `box` 是像素坐标，不是归一化坐标。
- [x] OCR 失败时能得到明确错误信息。
- [x] OCR 模块不依赖浏览器环境。

### 2.3 OCR 结果过滤

代码层面：

- [x] 过滤空文本。
- [x] 过滤低于 `PADDLEOCR_MIN_SCORE` 的项。
- [x] 保留原始 OCR 文本用于诊断。
- [x] 不在 OCR 阶段强行删除所有非目标词，避免后续大模型无法判断 `extraWords`。
- [x] 可以在规则匹配阶段忽略明显非英文标签，如纯数字、时间、航班号、纯音标。

验收层面：

- [x] OCR JSON 中不会出现大量空文本项。
- [x] 低置信度噪音会被减少。
- [x] 仍然保留足够信息给后续匹配流程。

## 3. 交互地图生成服务

### 3.1 服务文件

代码层面：

- [x] 新增 `src/server/services/generation-interactive-map-service.ts`。
- [x] 导出 `buildAndSaveGenerationInteractiveMap(recordId: number)`。
- [x] 导出纯函数 `buildGenerationInteractiveMap()`，便于复用和自查。
- [x] 服务内部读取 `generationRecords`。
- [x] 校验记录必须是 `status=success`。
- [x] 校验记录必须有 `imageUrl`。
- [x] 校验记录必须有 `expandResult.words`。
- [x] 如果缺少必要数据，保存 `status=skipped` 或直接返回，不抛出会打断主流程的错误。

验收层面：

- [x] 成功图片记录可以触发交互地图生成。
- [x] 缺少图片或词表的记录不会让流程崩溃。
- [x] 交互地图服务可以单独调用。

### 3.2 目标词表读取

代码层面：

- [x] 从 `record.expandResult.words` 读取目标词表。
- [x] 不从 `generateResult.prompt` 解析词表。
- [x] 对 `en` 做 trim 和小写归一。
- [x] 保留原始 `ipa`。
- [x] 保留原始 `zh`。
- [x] 过滤没有英文的异常词项。

验收层面：

- [x] `expectedWords` 与生成图片使用的词表一致。
- [x] 音标和中文释义能进入 `interactiveMap.words`。

### 3.3 规则匹配 fallback

代码层面：

- [x] 实现英文归一化函数。
- [x] 归一化规则包括小写、去首尾空格、统一连字符、去多余标点。
- [x] 支持短语匹配，如 `boarding pass`。
- [x] 精确匹配目标词时生成 `status=1`。
- [x] 忽略纯音标文本，例如 `/geit/`、`[geit]`。
- [x] 忽略纯数字、时间、航班号、表格字段。
- [x] 未匹配目标词放入 `missingWords`。
- [x] 未匹配但像英文标签的 OCR 文本可放入 `extraWords`。
- [x] 规则匹配结果可作为大模型失败时的 fallback。

验收层面：

- [x] 不接大模型时，也能为明显正确的英文词生成点击热区。
- [x] OCR 识别出 `passport` 且目标词里有 `passport` 时，可以匹配成功。
- [x] OCR 识别出时间或航班号时，不会被当作目标单词。

### 3.4 大模型校对接口

代码层面：

- [x] 新增 `src/server/integrations/ai/vocab-card-ocr-match.ts`。
- [x] 定义 `matchVocabularyCardOcr()`。
- [x] 输入包含 `expectedWords` 和 `ocrItems`。
- [x] 第一版可只传文本和坐标。
- [x] 预留 `imageUrl` 或图片输入参数，便于后续 vision 升级。
- [x] 使用 LangGPT prompt。
- [x] 模型必须只返回 JSON。
- [x] 使用 `extractJsonObject()` 或等价逻辑解析模型输出。
- [x] 使用 `zod` 校验模型输出。
- [x] 模型输出不合法时 fallback 到规则匹配。
- [x] 模型请求超时或失败时 fallback 到规则匹配。

验收层面：

- [x] 大模型能返回 `items`、`extraWords`、`missingWords`。
- [x] `status=2` 能返回 `correctedEn`。
- [x] 模型乱输出不会污染数据库。
- [x] 模型不可用时仍有规则匹配结果。

### 3.5 大模型输出安全校验

代码层面：

- [x] `items[].expectedEn` 必须存在于目标词表。
- [x] `items[].ocrIds` 必须存在于 OCR item 列表。
- [x] `items[].status` 只能是 `1` 或 `2`。
- [x] `extraWords[].status` 必须是 `3`。
- [x] `missingWords[].expectedEn` 必须存在于目标词表。
- [x] 同一个 `expectedEn` 重复出现时只保留最可信的一项。
- [x] 同一个 OCR id 被多个目标词占用时要做去重。
- [x] 模型返回 box 超出图片范围时，以 OCR id union box 重新计算。
- [x] 模型返回不存在的坐标时，以 OCR id union box 为准。
- [x] 模型返回的额外词不进入前端可点击 `words`。

验收层面：

- [x] 数据库不会保存模型幻想出来的单词。
- [x] 数据库不会保存模型幻想出来的坐标。
- [x] 重复匹配不会导致前端叠出多个相同单词热区。

### 3.6 坐标处理

代码层面：

- [x] 实现 OCR box union 函数。
- [x] 实现像素坐标转归一化坐标函数。
- [x] 实现归一化坐标裁剪函数。
- [x] 实现 `hotspotBox` 放大函数。
- [x] `box` 保存文字区域归一化坐标。
- [x] `rawBox` 保存像素坐标。
- [x] `hotspotBox` 保存放大后的归一化点击区域。
- [x] `hotspotBox` 必须限制在 `0-1` 范围。
- [x] `hotspotBox` 必须有最小宽高。
- [x] 面积过大的异常热区要限制最大宽高。

验收层面：

- [x] 前端拿到 `hotspotBox` 后不需要再计算放大。
- [x] 不同原图尺寸的坐标格式一致。
- [x] 热区不会跑出图片边界。

### 3.7 音频 URL 生成

代码层面：

- [x] 实现 `getYoudaoDictVoiceUrl(word, type)`。
- [x] 默认使用 `type=2`。
- [x] 对 word 使用 `encodeURIComponent`。
- [x] `status=1` 使用 `expectedEn` 生成音频。
- [x] `status=2` 使用 `correctedEn` 生成音频。
- [x] 音频 URL 写入 `interactiveMap.words[].audioUrl`。
- [x] 不把 mp3 保存进数据库。

验收层面：

- [x] 每个可点击词都有 `audioUrl`。
- [x] 短语可以生成 URL。
- [x] 拼写纠错词播放正确拼写的音频。

### 3.8 保存 interactiveMap

代码层面：

- [x] 成功生成 `interactiveMap` 后更新 `generationRecords.interactiveMap`。
- [x] 保存 `version: 1`。
- [x] 保存 `source.ocr`、`source.ocrVersion`、`source.matcher`、`source.matchedAt`。
- [x] 保存 `diagnostics.ocrItemCount`。
- [x] 保存 `diagnostics.matchedCount`。
- [x] 保存 `diagnostics.extraCount`。
- [x] 保存 `diagnostics.missingCount`。
- [x] OCR 或模型失败时保存 `status=failed` 或使用规则 fallback 后保存 `partial`。
- [x] 不保存过大的原始 OCR 全量对象，只保存必要诊断。

验收层面：

- [x] 数据库中每条新成功图片记录都有交互地图状态。
- [x] 成功匹配时 `words.length` 大于 0。
- [x] 失败时有可读的 `diagnostics.errorMessage`。

## 4. 生成流程接入

### 4.1 单图生成接入

代码层面：

- [x] 在 `src/server/services/generation-service.ts` 的 `processGeneration()` 成功保存图片后调用交互地图服务。
- [x] 调用发生在 `imageUrl` 已经持久化之后。
- [x] 调用发生在 `expandResult` 已经保存或可用之后。
- [x] 调用包裹在 `try/catch` 中。
- [x] catch 中只记录 warning，不把主生成改成失败。
- [x] 如果交互地图生成后需要返回最新记录，要重新读取 record 或合并字段。

验收层面：

- [x] 单张图生成成功后，后端会尝试生成交互地图。
- [x] 交互地图失败时，用户仍能看到生成图片。
- [x] 日志能看到交互地图失败原因。

### 4.2 候选图组接入

代码层面：

- [x] 在 `processGenerationVariantGroup()` 中每张候选图成功保存后调用交互地图服务。
- [x] 不让某一张候选图的 OCR 失败影响同组其他候选图。
- [x] 多候选图处理时注意不要引入过高并发 OCR。
- [x] 可以先串行生成每张候选图的交互地图。
- [x] 如果 batch 已有并发生成，OCR 层要避免无限并发。

验收层面：

- [x] 候选图组中每张成功图片都可以拥有自己的 `interactiveMap`。
- [x] 某张候选图 OCR 失败不影响其他图。

### 4.3 批量生成接入

代码层面：

- [x] 批量生成通过复用 `processGeneration()` 或 `processGenerationVariantGroup()` 获得交互地图。
- [x] 不在批量服务里重复实现 OCR 逻辑。
- [x] 批量详情序列化能返回每张图的 `interactiveMap`。

验收层面：

- [x] 批量生成完成后，详情弹窗中选中的图片可以点击单词发音。
- [x] 没有交互地图的批量旧图仍正常显示。

## 5. 前端交互图片组件

### 5.1 新组件

代码层面：

- [x] 新增 `components/generation/interactive-generation-image.tsx`。
- [x] 组件接收 `assetUrl`。
- [x] 组件接收 `fallbackSrc`。
- [x] 组件接收 `alt`。
- [x] 组件接收 `interactiveMap`。
- [x] 组件接收 `className`、`sizes` 等必要展示参数。
- [x] 没有 `interactiveMap` 或 `interactiveMap.words` 为空时，退化为普通图片展示。
- [x] 图片和热区必须放在同一个保持原图比例的 relative 容器里。
- [x] 内层容器使用 `aspectRatio: imageWidth / imageHeight`。
- [x] 外层容器负责居中和限制最大宽高。
- [x] 热区使用 `position:absolute` 和百分比坐标。

验收层面：

- [x] 有交互地图时显示图片且有透明热区。
- [x] 没有交互地图时显示普通图片。
- [x] 图片不会被热区布局撑变形。
- [x] 热区不会相对外层留白区域错位。

### 5.2 热区按钮

代码层面：

- [x] 每个 `interactiveMap.words` 渲染一个 button。
- [x] button 使用 `hotspotBox` 定位。
- [x] button 有 `aria-label`，包含英文词和中文释义。
- [x] button 有 `title` 或 tooltip，方便桌面端 hover。
- [x] 默认视觉尽量透明。
- [x] hover 时可以显示轻微背景。
- [x] focus-visible 时必须有明显轮廓。
- [x] 点击时调用播放函数。
- [x] 可按面积从大到小排序渲染，减少小热区被大热区盖住。

验收层面：

- [x] 用户可以点击单词附近区域触发播放。
- [x] 键盘 focus 能看到当前热区。
- [x] 热区默认不影响看图。

### 5.3 音频播放

代码层面：

- [x] 组件内部复用一个 `Audio` 实例。
- [x] 点击新词时暂停上一个音频。
- [x] 点击新词时重置 `currentTime=0`。
- [x] 设置 `audio.src = item.audioUrl`。
- [x] 捕获 `audio.play()` 的错误。
- [x] 播放失败时不让页面报未处理 Promise 错误。
- [x] 可以通过 toast 或组件内部状态提示播放失败。
- [x] 点击后可以短暂标记当前播放词。

验收层面：

- [x] 点击单词能请求对应 `audioUrl`。
- [x] 连续点击不同单词不会多个音频叠加播放。
- [x] 音频失败时页面不崩溃。

### 5.4 接入候选图详情大图

代码层面：

- [x] 修改 `components/generation/generation-variant-panel.tsx`。
- [x] 大图区域优先使用 `InteractiveGenerationImage`。
- [x] 把 `selectedItem.interactiveMap` 传给组件。
- [x] 保留原有放大预览能力或明确第一版暂不支持预览热区。
- [x] 保留原有下载、反馈、切换候选图逻辑。
- [x] 不改缩略图组件的热区渲染。

验收层面：

- [x] 候选图详情中选中图片可以点击发音。
- [x] 切换候选图后热区跟着切换。
- [x] 旧图或无交互图时仍显示原来的图片预览。

### 5.5 接入批量主题详情大图

代码层面：

- [x] 修改 `components/generation/batch-topic-variant-card.tsx`。
- [x] 选中大图区域使用 `InteractiveGenerationImage`。
- [x] 把 `selectedItem.interactiveMap` 传给组件。
- [x] 不在横向小候选图列表里渲染热区。
- [x] 保留下载已选图逻辑。
- [x] 保留图片有误反馈逻辑。

验收层面：

- [x] 批量详情中选中图片可以点击发音。
- [x] 切换候选图后热区跟着切换。
- [x] 无交互地图时不影响批量详情展示。

## 6. 大模型 LangGPT 校对接入

### 6.1 Prompt 文件或函数

代码层面：

- [x] 将 LangGPT prompt 放入独立函数。
- [x] 函数输入 `expectedWords` 和 `ocrItems`。
- [x] prompt 明确模型只返回 JSON。
- [x] prompt 明确坐标只能来自 OCR。
- [x] prompt 明确不能新增 expectedWords 外的目标词。
- [x] prompt 明确 `status=1/2/3` 的含义。
- [x] prompt 明确 `missingWords` 不带坐标。
- [x] prompt 明确忽略纯音标、数字、时间、航班号等非目标标签。

验收层面：

- [x] prompt 可复用。
- [x] prompt 和业务状态定义一致。
- [x] 后续 vision 升级不需要重写整个匹配模块。

### 6.2 文本版匹配

代码层面：

- [x] 使用现有文本模型网关调用匹配。
- [x] 传入精简 OCR items，避免 prompt 过大。
- [x] 每个 OCR item 只传必要字段：`id/text/score/box`。
- [x] expectedWords 只传 `en/ipa/zh`。
- [x] 记录模型 requestId 或必要诊断。
- [x] 模型失败后 fallback 到规则匹配。

验收层面：

- [x] 拼写近似词能被模型标为 `status=2`。
- [x] 目标词之外的英文能进入 `extraWords`。
- [x] 没找到的目标词能进入 `missingWords`。

### 6.3 Vision 预留

代码层面：

- [x] `matchVocabularyCardOcr()` 参数预留 `imageUrl`。
- [x] 内部结构允许未来把图片传给支持 vision 的模型。
- [x] 当前文本版不声称模型看到了图片。
- [x] prompt 中保留“如果没有 image，只能基于 OCR 判断”的约束。

验收层面：

- [x] 后续升级图片输入时，不需要改调用方数据结构。
- [x] 当前文本版不会错误地把 OCR 错误和图片拼写错误混为绝对判断。

## 7. 旧数据和兼容性

### 7.1 旧图兼容

代码层面：

- [x] 所有前端读取 `interactiveMap` 的地方都做 null 判断。
- [x] 所有后端序列化 `interactiveMap` 的地方都允许 null。
- [x] 下载接口不依赖 `interactiveMap`。
- [x] 质量反馈接口不依赖 `interactiveMap`。

验收层面：

- [x] 历史旧图仍能查看。
- [x] 历史旧图仍能下载。
- [x] 历史旧图仍能反馈图片有误。

### 7.2 配置关闭兼容

代码层面：

- [x] `PADDLEOCR_ENABLED=false` 时不调用 Python。
- [x] OCR 关闭时可保存 `status=skipped` 或保持 `interactiveMap=null`。
- [x] 前端对 `skipped` 和 `null` 都退化为普通图片。

验收层面：

- [x] 未部署 PaddleOCR 的环境仍可正常生图。
- [x] 关闭 OCR 后不会产生后台错误噪音。

## 8. 管理和诊断

### 8.1 后端日志

代码层面：

- [x] OCR 开始时记录 generationNo。
- [x] OCR 成功时记录 item 数量和耗时。
- [x] OCR 失败时记录 generationNo 和错误摘要。
- [x] 大模型匹配成功时记录 matched/missing/extra 数量。
- [x] 大模型失败 fallback 时记录 warning。
- [x] 日志不要打印完整 base64 图片。
- [x] 日志不要打印过长 prompt。

验收层面：

- [x] 出问题时能通过日志定位是 OCR、模型、坐标处理还是保存失败。
- [x] 日志不会泄露大体量图片内容。

### 8.2 诊断字段

代码层面：

- [x] `interactiveMap.diagnostics` 保存 OCR item 数。
- [x] 保存 matched 数。
- [x] 保存 extra 数。
- [x] 保存 missing 数。
- [x] 保存 warning 列表。
- [x] 失败时保存 errorMessage。

验收层面：

- [x] 后续管理端可以基于 diagnostics 做质量排查。
- [x] 不打开日志也能从数据库看出交互地图状态。

## 9. 第一轮最小闭环

代码层面必须完成：

- [x] `generation_records.interactive_map` 字段。
- [x] `GenerationInteractiveMapPayload` 类型。
- [x] 用户生成 payload 携带 `interactiveMap`。
- [x] PaddleOCR Node 封装。
- [x] 规则匹配 fallback。
- [x] 坐标归一化。
- [x] `hotspotBox` 放大。
- [x] 有道 `audioUrl` 生成。
- [x] 单图生成成功后保存 `interactiveMap`。
- [x] 候选图详情大图渲染热区。
- [x] 点击热区播放音频。
- [x] 无 `interactiveMap` 时退回普通图片。

验收层面必须看到：

- [x] 新生成单图记录能保存 `interactiveMap`。
- [x] `interactiveMap.words` 中有可点击单词。
- [x] 每个可点击单词有 `expectedEn`、`ipa`、`zh`、`box`、`hotspotBox`、`audioUrl`。
- [x] 详情大图中点击英文气泡附近能触发发音。
- [x] OCR 失败时图片仍然生成成功。
- [x] 旧图仍然正常显示。

## 10. 第二轮大模型增强

代码层面必须完成：

- [x] LangGPT prompt 函数。
- [x] 文本模型匹配调用。
- [x] 模型输出 zod schema。
- [x] 模型输出安全校验。
- [x] 模型失败 fallback 到规则匹配。
- [x] `status=2` 拼写纠错保存。
- [x] `extraWords` 保存。
- [x] `missingWords` 保存。

验收层面必须看到：

- [x] OCR 拼错但能对应目标词时保存 `status=2`。
- [x] `status=2` 有 `correctedEn`。
- [x] 目标词外的 OCR 英文进入 `extraWords`。
- [x] 没找到的目标词进入 `missingWords`。
- [x] 模型异常不会破坏已生成图片。

## 11. 第三轮体验增强

说明：本节候选增强已补齐为可配置实现；vision 默认需要配置模型后启用，白色气泡检测失败时会自动回退到 OCR 放大热区。

代码层面候选事项：

- [x] 支持 vision 模型看图复核。
- [x] 只对低置信度 OCR 项启用 vision，控制成本。
- [x] 使用 OpenCV 检测白色气泡框。
- [x] 热区优先使用整个白色气泡框。
- [x] 新增 `/api/pronunciation` 后端代理。
- [x] 后端缓存 mp3 到本地或对象存储。
- [x] 管理端展示 `interactiveMap` 诊断结果。
- [x] 自动计算图片标签质量分。

验收层面候选目标：

- [x] 点击区域覆盖整个白色气泡，不只是英文文字。
- [x] 低置信度或拼写异常的判断更准确。
- [x] 发音来源可控，不依赖前端直接请求第三方地址。
- [x] 管理员能看到缺失词、额外词和拼写问题。

## 12. 不在第一版范围内

- [x] 不做 mp3 入库。
- [x] 不做完整 HTML 离线导出。
- [x] 不做 ZIP 交互包导出。
- [x] 不在缩略图上点击发音。
- [x] 不把 OCR 失败展示给普通用户。
- [x] 不要求所有词 100% 都能点击。
- [x] 不要求第一版区分“图片真的拼错”和“OCR 读错”的所有情况。
- [x] 不做复杂热区避让算法。
- [x] 不做多语言发音选择 UI。

## 13. 开发顺序建议

- [x] 先做数据库字段和类型。
- [x] 再做 API 序列化，让前端能拿到 `interactiveMap`。
- [x] 再做 Node 调 PaddleOCR。
- [x] 再做规则匹配 fallback 和坐标处理。
- [x] 再接入单图生成流程保存 `interactiveMap`。
- [x] 再做前端详情大图热区和播放。
- [x] 最后接大模型校对。
- [x] 单图闭环稳定后再扩展到候选图组和批量生成。

## 14. 每次提交前的代码自查

- [x] 没有把 `.venv-paddleocr` 提交进 git。
- [x] 没有把临时 OCR JSON 输出提交进 git。
- [x] 没有把大体量图片或模型文件提交进 git。
- [x] 没有在业务代码里写死本机 Python 绝对路径。
- [x] 没有把 OCR 失败向普通用户暴露成阻塞错误。
- [x] 没有让图片下载依赖 `interactiveMap`。
- [x] 没有让旧数据因为 `interactiveMap=null` 崩溃。
- [x] 没有把模型输出未经校验直接保存。
- [x] 没有让前端热区坐标基于外层容器留白计算。
- [x] 没有默认在缩略图上渲染热区。
