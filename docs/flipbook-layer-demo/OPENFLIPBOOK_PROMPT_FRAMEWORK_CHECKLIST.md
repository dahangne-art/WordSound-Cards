# OpenFlipbook 通用 Prompt Framework 改造 Checklist

本文档用于指导把当前 OpenFlipbook 从“英语单词卡式场景生成”升级为“任意用户 prompt -> 漂亮视觉页面 -> 自动识别内容 -> 英语学习 overlay -> 可逐层深入”的通用框架。

本 checklist 只写两类内容：

- 代码层面：要新增或改造哪些类型、模块、接口、prompt builder、workflow、组件和缓存字段。
- 验收层面：功能完成后，从用户视角必须看到什么、不能出现什么。

本文档不写最终测试结论。实现时只有真实完成对应代码或完成对应人工验收后，才把 `[ ]` 改成 `[x]`。

## 0. 总目标

- [x] 用户输入任意主题后，系统先理解“用户想要什么类型的视觉内容”，而不是默认套英语学习插画模板。
- [x] root 图片生成优先满足用户 prompt 的视觉意图、信息密度、风格和探索欲。
- [x] 英语学习内容从图片中的实际对象、地标、人物、动作、路线、结构或细节里提取，不提前污染图片生成 prompt。
- [x] hover 时展示当前图片里的对象轮廓。
- [x] 右侧面板展示当前对象的中文名、英文名、解释、例句、发音入口和上下文说明。
- [x] click 时生成新的完整 detail page，不使用 parent 图片裁剪或假放大。
- [x] parent page 到 detail page 使用首尾帧转场。
- [x] 每一层都继续遵循同一个 prompt framework：视觉优先、识别内容、英语 overlay、可继续深入。
- [x] 原有单词卡片生成 prompt 和 `/api/generate` 单词卡流程不被改动。
- [x] OpenFlipbook 成为“任意内容都能变成可点击英语学习材料”的独立产品能力。

## 1. 范围边界

- [x] 本轮只改 OpenFlipbook 相关 prompt framework。
- [x] 不修改原有单词卡片 prompt。
- [x] 不修改原有单词卡片 workbench 的核心生成逻辑。
- [x] 不把 travel map、city guide、object explainer 等特殊风格写死到单词卡功能里。
- [x] 不把“青岛五一旅游手绘地图”写死成系统能力；青岛只能作为验收样例。
- [x] 不把英语学习布局画进 root image，除非用户明确要求“英语学习海报/单词卡/教学页”。
- [x] 不在 root image prompt 中强制“clean educational illustration for English learning”。
- [x] 不要求所有场景都必须有 6-8 个前景物品；不同 intent type 使用不同的内容结构。
- [x] 保留已有 OpenFlipbook 的 session、mask、transition、job、cache 能力。
- [x] 保留 `/layer-demo-showcase` 固定演示页，不破坏已有可跑演示。
- [x] 通用改造优先落在 `/openflipbook` 和 `/api/openflipbook/*`。

## 2. 新框架总流程

- [x] 用户输入 `prompt`。
- [x] `Intent Router` 判断内容类型和用户主要意图。
- [x] `Content Planner` 补齐该主题必须包含的代表性内容。
- [x] `Visual Director` 输出视觉 brief。
- [x] `Root Image Prompt Builder` 生成图片模型 prompt。
- [x] 图片模型生成 root image。
- [x] `Hotspot Discovery Prompt Builder` 识别可点击对象。
- [x] `Learning Metadata Prompt Builder` 为每个对象生成英语学习内容。
- [x] 本地 CPU autolabel/SAM 生成对象轮廓。
- [x] 前端 hover 展示轮廓，右侧展示学习内容。
- [x] 点击对象后 `Detail Page Prompt Builder` 生成下一层完整 detail image prompt。
- [x] 图片模型生成 detail image。
- [x] detail image 再走 hotspot discovery、learning metadata、mask。
- [x] parent/detail 两张图进入 transition prompt，生成首尾帧转场。
- [x] 视频结束后定格到 detail image。

## 3. 类型模型改造

### 3.1 Intent 类型

- [x] 新增 `OpenFlipbookIntentType`。
- [x] 支持 `travel_map`。
- [x] 支持 `city_guide`。
- [x] 支持 `object_explainer`。
- [x] 支持 `process_diagram`。
- [x] 支持 `story_scene`。
- [x] 支持 `history_timeline`。
- [x] 支持 `science_explainer`。
- [x] 支持 `product_showcase`。
- [x] 支持 `daily_life_scene`。
- [x] 支持 `food_guide`。
- [x] 支持 `museum_exhibit`。
- [x] 支持 `custom_scene` 兜底。

### 3.2 Intent Plan 类型

- [x] 新增 `OpenFlipbookIntentPlan`。
- [x] `intentType` 记录系统判断出的类型。
- [x] `subject` 记录抽取后的主题。
- [x] `audience` 记录默认受众，例如 general learner、traveler、child learner、professional learner。
- [x] `visualPriority` 支持 `high`、`medium`、`low`。
- [x] `learningMode` 默认 `english_overlay`。
- [x] `needsKnowledgeExpansion` 标记是否需要补齐外部常识内容。
- [x] `expectedHotspotTypes` 记录该类型推荐的热点类别。
- [x] `styleHints` 记录用户明确给出的风格词。
- [x] `negativeIntentHints` 记录不应该走的类型或风格。
- [x] `confidence` 记录 intent 判断置信度。

### 3.3 Content Plan 类型

- [x] 新增 `OpenFlipbookContentPlan`。
- [x] `mustInclude` 保存该主题必须出现的核心内容。
- [x] `niceToHave` 保存增强画面和氛围的辅助内容。
- [x] `avoid` 保存不应该出现的元素。
- [x] `hotspotCandidates` 保存适合点击学习的对象类型。
- [x] `contentHierarchy.primary` 保存最重要的 5-12 个内容。
- [x] `contentHierarchy.secondary` 保存辅助内容。
- [x] `contentHierarchy.decorative` 保存只做氛围、不作为热点的内容。
- [x] `knowledgeNotes` 保存内容补齐理由和上下文。
- [x] `languageContext` 保存英语学习角度，例如 travel English、daily English、science English。

### 3.4 Visual Brief 类型

- [x] 新增 `OpenFlipbookVisualBrief`。
- [x] `artStyle` 描述画风。
- [x] `composition` 描述构图。
- [x] `palette` 描述色彩。
- [x] `layoutRules` 描述画面布局规则。
- [x] `interactionRules` 描述对象可分割、可 hover 的视觉约束。
- [x] `labelPolicy` 描述是否允许图内文字、允许多少、大小要求。
- [x] `negativeRules` 描述禁止项。
- [x] `continuityRules` 描述 detail page 继承风格的方法。
- [x] `motionRules` 描述 loop/transition 的视觉连续性要求。

### 3.5 Session 字段扩展

- [x] `OpenFlipbookSession` 增加 `intentPlan`。
- [x] `OpenFlipbookSession` 增加 `contentPlan`。
- [x] `OpenFlipbookSession` 增加 `visualBrief`。
- [x] `OpenFlipbookSession` 增加 `promptFrameworkVersion`。
- [x] `OpenFlipbookSession` 增加 `learningMode`。
- [x] `OpenFlipbookNode` 增加 `intentType`。
- [x] `OpenFlipbookNode` 增加 `visualBrief` 快照。
- [x] `OpenFlipbookNode` 增加 `imageRole`，支持 `root`、`detail`、`loop_tail`、`transition_start`、`transition_end`。
- [x] `OpenFlipbookHotspot` 增加 `category`。
- [x] `OpenFlipbookHotspot` 增加 `learningOverlay`。
- [x] `OpenFlipbookHotspot` 增加 `pronunciationText`。
- [x] `OpenFlipbookHotspot` 增加 `audioUrl` 可选字段。
- [x] `OpenFlipbookHotspot` 增加 `contextNote`。
- [x] `OpenFlipbookHotspot` 增加 `detailPagePrompt`。

## 4. Prompt 模块目录

- [x] 新增 `src/server/openflipbook/prompt-framework/`。
- [x] 新增 `src/server/openflipbook/prompt-framework/types.ts`。
- [x] 新增 `src/server/openflipbook/prompt-framework/intent-router.ts`。
- [x] 新增 `src/server/openflipbook/prompt-framework/content-planner.ts`。
- [x] 新增 `src/server/openflipbook/prompt-framework/visual-director.ts`。
- [x] 新增 `src/server/openflipbook/prompt-framework/root-image-prompt.ts`。
- [x] 新增 `src/server/openflipbook/prompt-framework/hotspot-discovery-prompt.ts`。
- [x] 新增 `src/server/openflipbook/prompt-framework/learning-metadata-prompt.ts`。
- [x] 新增 `src/server/openflipbook/prompt-framework/detail-page-prompt.ts`。
- [x] 新增 `src/server/openflipbook/prompt-framework/transition-prompt.ts`。
- [x] 新增 `src/server/openflipbook/prompt-framework/schemas.ts`。
- [x] 旧 `src/server/openflipbook/prompts.ts` 改造成 facade，只导出新框架 builder。
- [x] 旧 layer-demo 单词卡相关 prompt 文件保持不动，或只由 OpenFlipbook wrapper 调用，不反向污染单词卡。

## 5. Intent Router

### 5.1 代码能力

- [x] 实现 `routeOpenFlipbookIntent(userPrompt)`。
- [x] 输入只接收用户原始 prompt 和可选用户偏好。
- [x] 输出严格 JSON。
- [x] 使用 schema 校验 intent 输出。
- [x] 失败时 fallback 到 `custom_scene`。
- [x] 不因为 prompt 中出现“英语学习”就强制使用单词卡风格。
- [x] 不因为 prompt 中出现“地图”就写死到具体城市。
- [x] 支持从 prompt 中提取主题、时间、地点、风格、用途。
- [x] 支持识别“用户想要漂亮视觉内容”的高优先级。
- [x] 支持识别“用户想要知识图解”的结构优先级。
- [x] 支持识别“用户想要旅游/地图/路线”的 map 类意图。
- [x] 支持识别“用户想要拆解/结构/内部”的 explainer 类意图。
- [x] 支持识别“用户想要故事/场景/绘本”的 narrative 类意图。

### 5.2 Prompt 要求

- [x] Intent prompt 明确：不要生成图片 prompt。
- [x] Intent prompt 明确：只做分类、抽取、学习模式判断。
- [x] Intent prompt 明确：英语学习是 overlay metadata，不是默认视觉风格。
- [x] Intent prompt 明确：保留用户给出的风格词。
- [x] Intent prompt 明确：缺失信息时做合理推断，不反问用户。

## 6. Content Planner

### 6.1 通用能力

- [x] 实现 `planOpenFlipbookContent(intentPlan, userPrompt)`。
- [x] 输出 `mustInclude`、`niceToHave`、`avoid`、`hotspotCandidates`。
- [x] 按 intent type 生成不同内容结构。
- [x] 对用户给出的主题做内容补齐。
- [x] 不把补齐内容写死到某个具体案例。
- [x] 对 `travel_map` 自动补齐经典地标、路线、美食、活动、自然区域。
- [x] 对 `object_explainer` 自动补齐外观、内部结构、关键部件、使用场景。
- [x] 对 `process_diagram` 自动补齐步骤、参与对象、输入输出、关键动作。
- [x] 对 `history_timeline` 自动补齐时间节点、人物、地点、事件物件。
- [x] 对 `science_explainer` 自动补齐核心结构、现象、因果关系、可观察对象。
- [x] 对 `daily_life_scene` 自动补齐人物、动作、常见物品、地点线索。

### 6.2 内容质量

- [x] `mustInclude` 不少于 5 个，除非主题本身非常窄。
- [x] `mustInclude` 不超过 14 个，避免图片过度拥挤。
- [x] 每个 `mustInclude` 都有英文名和中文名。
- [x] 每个 `mustInclude` 都有推荐 hotspot category。
- [x] 每个 `mustInclude` 都有为什么应该出现的简短 reason。
- [x] `avoid` 包含常见错误内容和不相关内容。
- [x] `contentHierarchy.primary` 优先给视觉主角。
- [x] `contentHierarchy.secondary` 只增强信息，不喧宾夺主。
- [x] `decorative` 明确不作为 hotspot 默认候选。

## 7. Visual Director

### 7.1 代码能力

- [x] 实现 `createOpenFlipbookVisualBrief(intentPlan, contentPlan, userPrompt)`。
- [x] 不直接返回图片 prompt，而是返回可复用 visual brief。
- [x] visual brief 可被 root image、detail image、loop image、transition prompt 复用。
- [x] visual brief 包含 style lock，保证多层页面一致。
- [x] visual brief 包含 object separation rules，保证后续分割可用。
- [x] visual brief 包含 label policy，避免文字太小。
- [x] visual brief 包含 negative visual rules，避免 UI 面板、词卡布局、假按钮。

### 7.2 不同类型视觉策略

- [x] `travel_map` 使用地图、路线、图标、地标、纸张质感策略。
- [x] `city_guide` 使用城市区域、地标卡点、街区导览策略。
- [x] `object_explainer` 使用主体大图、部件分离、剖面或爆炸图策略。
- [x] `process_diagram` 使用流程路径、箭头、步骤节点策略。
- [x] `story_scene` 使用电影感构图、角色动作、环境线索策略。
- [x] `history_timeline` 使用时间轴、事件插图、人物/物件标记策略。
- [x] `science_explainer` 使用清晰结构、现象标注、层级关系策略。
- [x] `product_showcase` 使用产品主体、使用场景、关键功能细节策略。
- [x] `custom_scene` 使用通用高质量插画策略。

## 8. Root Image Prompt Builder

### 8.1 代码能力

- [x] 实现 `buildOpenFlipbookRootImagePromptV2(input)`。
- [x] 输入包含 `userPrompt`、`intentPlan`、`contentPlan`、`visualBrief`。
- [x] prompt 第一目标是生成符合用户主题的漂亮视觉页面。
- [x] prompt 第二目标才是留下可点击对象。
- [x] prompt 不出现“English vocabulary card layout”作为默认正向要求。
- [x] prompt 明确“English learning metadata will be generated separately”。
- [x] prompt 明确禁止 UI panels、app chrome、buttons、cursor marks。
- [x] prompt 明确禁止 dense tiny text。
- [x] prompt 明确对象边界要清楚，方便 hover segmentation。
- [x] prompt 明确主内容要有 breathing room。
- [x] prompt 明确图像是 16:9。
- [x] prompt 使用 content plan 的 `mustInclude`。
- [x] prompt 使用 visual brief 的 style、composition、palette。
- [x] prompt 使用 intent-specific layout rules。

### 8.2 travel_map 通用要求

- [x] travel map prompt 不写死城市。
- [x] travel map prompt 使用 `subject` 和 `mustInclude` 动态填充经典地标。
- [x] travel map prompt 要求地图大致关系可信，但不要求精确导航。
- [x] travel map prompt 要求 8-13 个主要内容可被 hover。
- [x] travel map prompt 要求路线、地标、活动、美食、自然元素层级清晰。
- [x] travel map prompt 要求文字稀疏、可读、不要密集路网。

### 8.3 object_explainer 通用要求

- [x] object explainer prompt 不把对象放成单词卡。
- [x] object explainer prompt 要求主体占画面 35%-60%。
- [x] object explainer prompt 要求 4-8 个部件边界清楚。
- [x] object explainer prompt 支持剖面、拆解、爆炸图，但不默认强制。

### 8.4 process_diagram 通用要求

- [x] process diagram prompt 要求步骤节点清晰。
- [x] process diagram prompt 要求箭头或路径视觉清楚。
- [x] process diagram prompt 避免变成 PPT UI。
- [x] process diagram prompt 保留可点击节点和关键对象。

## 9. Hotspot Discovery Prompt

### 9.1 代码能力

- [x] 实现 `buildOpenFlipbookHotspotDiscoveryPromptV2(input)`。
- [x] 输入包含 `userPrompt`、`intentPlan`、`contentPlan`、`visualBrief`、`imagePrompt`。
- [x] 输出 JSON schema 与现有 hotspot 兼容。
- [x] 识别 6-12 个可点击元素，具体数量按 intent type 调整。
- [x] 每个 hotspot 包含 `id`。
- [x] 每个 hotspot 包含 `label` 英文名。
- [x] 每个 hotspot 包含 `zhLabel` 中文名。
- [x] 每个 hotspot 包含 `category`。
- [x] 每个 hotspot 包含 `groundingPhrase`。
- [x] 每个 hotspot 包含 normalized bbox。
- [x] 每个 hotspot 包含 `confidence`。
- [x] 每个 hotspot 包含 `reason`。
- [x] 每个 hotspot 包含 `nextPrompt` 或 `detailPagePrompt`。
- [x] Hotspot prompt 要求只选择实际可见对象。
- [x] Hotspot prompt 要求优先选择 content plan 中的 primary 内容。
- [x] Hotspot prompt 要求不选择背景大区域。
- [x] Hotspot prompt 要求不选择 tiny decorative text。
- [x] Hotspot prompt 要求不选择整个地图、整片天空、整片海面、整面墙。

### 9.2 intent-specific hotspot 规则

- [x] `travel_map` 优先选择地标、路线牌、美食、活动、自然区域中的可见图标。
- [x] `city_guide` 优先选择街区、建筑、交通、活动点。
- [x] `object_explainer` 优先选择部件、材质、接口、使用动作。
- [x] `process_diagram` 优先选择步骤节点、关键工具、输入输出对象。
- [x] `story_scene` 优先选择角色、关键道具、动作发生点。
- [x] `history_timeline` 优先选择事件节点、人物、地点、时代物件。
- [x] `science_explainer` 优先选择结构、现象、实验器材、因果节点。
- [x] `custom_scene` 优先选择视觉清楚且语义明确的对象。

## 10. Learning Metadata Prompt

### 10.1 代码能力

- [x] 实现 `buildOpenFlipbookLearningMetadataPrompt(input)`。
- [x] 该 prompt 在图片生成和热点识别之后运行。
- [x] 不影响 root image 的画面生成。
- [x] 可复用 hotspot discovery 输出。
- [x] 输出合并进 `OpenFlipbookHotspot.learningOverlay`。
- [x] 支持后续 TTS 使用。
- [x] 支持不同 intent type 的英语学习角度。

### 10.2 每个 hotspot 的学习内容

- [x] 每个 hotspot 有 `zhName`。
- [x] 每个 hotspot 有 `enName`。
- [x] 每个 hotspot 有 `category`。
- [x] 每个 hotspot 有 `pronunciationText`。
- [x] 每个 hotspot 有 `simpleEnglishSentence`。
- [x] 每个 hotspot 有 `chineseTranslation`。
- [x] 每个 hotspot 有 `contextNote`。
- [x] 每个 hotspot 有 `usefulVocabulary`，数量 2-4 个。
- [x] 每个 hotspot 有 `detailBullets`，数量 2-4 条。
- [x] 每个 hotspot 有 `nextPageTitle`。
- [x] 英文句子自然，不能像词典硬拼。
- [x] 中文解释简洁，不能长篇百科。
- [x] 内容必须绑定当前图片中的对象和场景。
- [x] 不输出系统 prompt、API 信息、隐藏推理。

### 10.3 发音预留

- [x] `pronunciationText` 默认使用英文名或英文句子。
- [x] `audioUrl` 可为空。
- [x] 右侧面板在没有 audioUrl 时仍显示播放入口状态或待生成状态。
- [x] 后续接入 TTS 时不需要改 hotspot schema。

## 11. Detail Page Prompt

### 11.1 代码能力

- [x] 实现 `buildOpenFlipbookDetailImagePromptV2(input)`。
- [x] 输入包含 parent node、clicked hotspot、session intentPlan、session visualBrief。
- [x] detail prompt 必须继承 parent visual style。
- [x] detail prompt 必须生成完整新 16:9 页面。
- [x] detail prompt 明确禁止 crop parent image。
- [x] detail prompt 明确禁止 fake zoom。
- [x] detail prompt 明确 clicked subject 是视觉 anchor。
- [x] detail prompt 明确显示 3-5 个可继续点击的细节。
- [x] detail prompt 明确保留足够边界和留白用于 mask。
- [x] detail prompt 明确英语内容在 side panel，不要求画成单词卡。
- [x] detail prompt 输出要适合作为 transition end frame。

### 11.2 不同类型 detail 策略

- [x] `travel_map` 点击地标后生成地标详情页，不是地图局部裁剪。
- [x] `travel_map` detail page 保留旅行手账/地图插画风格。
- [x] `object_explainer` 点击部件后进入部件结构或使用场景。
- [x] `process_diagram` 点击步骤后进入该步骤的动作细节。
- [x] `story_scene` 点击角色或道具后进入故事细节页。
- [x] `history_timeline` 点击事件后进入事件场景页。
- [x] `science_explainer` 点击结构后进入微观/局部解释页。
- [x] `custom_scene` detail page 按 clicked subject 自然展开。

## 12. Transition Prompt

- [x] 实现 `buildOpenFlipbookTransitionPromptV2(input)`。
- [x] transition prompt 使用 parent node、child node、hotspot、visualBrief。
- [x] transition prompt 明确 parent image 是首帧。
- [x] transition prompt 明确 child image 是尾帧。
- [x] transition prompt 明确 selected subject 保持视觉中心。
- [x] transition prompt 明确无 hard cut。
- [x] transition prompt 明确无 UI overlay。
- [x] transition prompt 明确不添加文字说明层。
- [x] transition prompt 根据 intent type 选择动效语言。
- [x] `travel_map` 使用 dotted route、map icon expand、landmark reveal 等语言。
- [x] `object_explainer` 使用 zoom into part、soft reveal、section focus 等语言。
- [x] `process_diagram` 使用 follow arrow、step expansion 等语言。
- [x] `story_scene` 使用 camera move、focus shift 等语言。
- [x] fallback_css 时前端必须明确标注，不伪装成真实 provider 视频。

## 13. Workflow 集成

### 13.1 create session

- [x] `createOpenFlipbookSessionWorkflow` 开始时调用 intent router。
- [x] `createOpenFlipbookSessionWorkflow` 接着调用 content planner。
- [x] `createOpenFlipbookSessionWorkflow` 接着调用 visual director。
- [x] root placeholder session 写入 intentPlan、contentPlan、visualBrief。
- [x] root image generation 使用 V2 root image prompt。
- [x] root hotspot planning 使用 V2 hotspot discovery prompt。
- [x] root learning metadata 在 hotspot 识别后生成。
- [x] root masks 继续复用 autolabel/SAM。
- [x] root loop video 使用 visualBrief，而不是固定 educational illustration。
- [x] session mirror 到 public JSON 时包含新字段。

### 13.2 drill session

- [x] `drillOpenFlipbookWorkflow` 读取 session 中的 intentPlan、contentPlan、visualBrief。
- [x] detail image generation 使用 V2 detail prompt。
- [x] child node 继承 parent/session 的 intent type。
- [x] child node 保存 detail visual brief 快照。
- [x] child hotspot planning 使用 V2 hotspot discovery prompt。
- [x] child learning metadata 重新生成，不能复用 parent。
- [x] child masks 只基于 child image。
- [x] transition 使用 V2 transition prompt。
- [x] cached child 命中时返回已有 child、transition、learning metadata。

### 13.3 prefetch

- [x] prefetch 使用 hotspot priority，而不是只按 confidence。
- [x] travel map 优先 prefetch primary landmarks。
- [x] object explainer 优先 prefetch核心部件。
- [x] prefetch 不阻塞用户已可见 root page。
- [x] prefetch 不重复生成已有 child。
- [x] prefetch job 状态在前端可见。

## 14. API 改造

- [x] `/api/openflipbook/session/create` 支持返回 `intentPlan`。
- [x] `/api/openflipbook/session/create` 支持返回 `contentPlan`。
- [x] `/api/openflipbook/session/create` 支持返回 `visualBrief`。
- [x] `/api/openflipbook/session/[sessionId]` 返回新字段。
- [x] `/api/openflipbook/session/[sessionId]/drill` 返回 child 的 learning metadata。
- [x] API 响应不包含完整上游 raw prompt chain 中的敏感信息。
- [x] API 响应可以包含 sanitized prompt summary，方便 diagnostics。
- [x] API 错误信息不泄露 API key、headers、provider secrets。
- [x] API schema 保持对旧前端字段兼容。

## 15. 前端 UI 改造

### 15.1 输入区

- [x] 输入区文案从“英语学习场景”改为“输入任意主题，生成可点击英语图解书”。
- [x] 默认示例不固定为机场安检。
- [x] 示例支持 travel map、object explainer、process diagram 三类。
- [x] 用户可以看到系统识别出的 intent type。
- [x] 用户可以看到“英语学习内容会从图片对象中生成”的说明。

### 15.2 主画布

- [x] root image 不再呈现单词卡式教学布局，除非用户 prompt 要求。
- [x] 有 loop video 时播放真实 loop。
- [x] 没有 loop video 时显示静态图，不做假 zoom。
- [x] hover 只显示当前 node 的 mask。
- [x] transition 播放时不显示错误层级 mask。
- [x] transition 结束后定格到 child image。

### 15.3 右侧学习面板

- [x] 右侧面板从 diagnostics 优先改为 learning overlay 优先。
- [x] 面板显示中文名。
- [x] 面板显示英文名。
- [x] 面板显示 category。
- [x] 面板显示发音播放入口。
- [x] 面板显示自然英文句子。
- [x] 面板显示中文解释。
- [x] 面板显示当前对象的上下文说明。
- [x] 面板显示 2-4 个 useful vocabulary。
- [x] 面板显示进入下一层按钮。
- [x] 面板保留 diagnostics，但放到折叠或低优先级区域。
- [x] 没有选中 hotspot 时，面板显示当前页面概览和可点击对象列表。

### 15.4 多层导航

- [x] breadcrumb 显示页面主题，不显示纯技术 id。
- [x] 当前 depth 显示清楚。
- [x] 返回上一层后右侧面板重置为当前层内容。
- [x] 返回上一层后不会保留 child mask。
- [x] 再进入同一对象使用缓存。

## 16. Prompt 版本与缓存

- [x] 新增 `OPENFLIPBOOK_PROMPT_FRAMEWORK_VERSION` 或代码常量。
- [x] session 保存 prompt framework version。
- [x] cache key 包含 prompt framework version。
- [x] cache key 包含 intent type。
- [x] cache key 包含 visual brief hash。
- [x] 用户 prompt 不直接拼进文件名。
- [x] prompt version 变化后不会误用旧 prompt 结果。
- [x] 旧 session 可以继续读取，不因缺少新字段崩溃。

## 17. 与旧单词卡能力隔离

- [x] 原有 `buildLayerDemoImagePrompt` 不被删除。
- [x] 原有单词卡生成 API 不引用 OpenFlipbook prompt framework。
- [x] OpenFlipbook 可以复用底层 image provider，但不复用单词卡视觉 prompt。
- [x] OpenFlipbook 可以复用 layer-demo session/mask/transition 工具，但 prompt wrapper 必须独立。
- [x] 单词卡页面默认文案不被 OpenFlipbook 文案替换。
- [x] 单词卡的 SEO 页面和营销内容不受 OpenFlipbook 改造影响。
- [x] 原有 airport/security demo 仍可作为固定 showcase 打开。

## 18. 安全与配置

- [x] 新增 prompt framework 不写真实 API key。
- [x] `.env.example` 只写空值或示例值。
- [x] prompt diagnostics 不保存 provider headers。
- [x] raw model response 如果保存，必须放在非 public 路径或做脱敏。
- [x] public session JSON 不包含密钥。
- [x] public session JSON 不包含完整未脱敏错误栈。
- [x] 用户输入 prompt 进行长度限制。
- [x] 用户输入 prompt 不参与路径拼接。
- [x] prompt builder 对换行、极长文本、恶意 JSON 注入做约束。

## 19. 代码完成 Checklist

- [x] 类型扩展完成。
- [x] prompt framework 目录完成。
- [x] intent router 完成。
- [x] content planner 完成。
- [x] visual director 完成。
- [x] root image prompt V2 完成。
- [x] hotspot discovery prompt V2 完成。
- [x] learning metadata prompt 完成。
- [x] detail page prompt V2 完成。
- [x] transition prompt V2 完成。
- [x] workflow create session 接入 V2 完成。
- [x] workflow drill 接入 V2 完成。
- [x] session store 新字段读写完成。
- [x] adapter 新字段映射完成。
- [x] API response 新字段返回完成。
- [x] 前端输入区文案完成。
- [x] 前端 intent/content/visual brief 展示完成。
- [x] 右侧 learning overlay 面板完成。
- [x] diagnostics 降级为辅助信息完成。
- [x] cache key 接入 prompt version 完成。
- [x] 旧 session fallback 兼容完成。
- [x] 单词卡 prompt 隔离完成。

## 20. 验收 Checklist：通用性

- [x] 输入旅游地图类 prompt 时，root 图首先像漂亮旅游地图，而不是英语单词卡。
- [x] 输入城市指南类 prompt 时，root 图首先像城市探索指南，而不是课堂 worksheet。
- [x] 输入物品拆解类 prompt 时，root 图首先像结构图解或物品说明图，而不是随机物品摆拍。
- [x] 输入流程图类 prompt 时，root 图首先像过程图解，而不是普通场景图。
- [x] 输入故事场景类 prompt 时，root 图首先像有氛围的故事画面，而不是硬凑物品。
- [x] 输入科普图解类 prompt 时，root 图首先像清晰科普图，而不是单词卡。
- [x] 系统不会把所有 prompt 都强行变成“clean educational illustration for English learning”。
- [x] 系统不会把青岛、机场安检或任何单一样例写死。

## 21. 验收 Checklist：视觉质量

- [x] root 图能体现用户 prompt 的主题。
- [x] root 图有明确视觉风格。
- [x] root 图有足够信息密度。
- [x] root 图不空、不泛、不像模板图。
- [x] root 图中主要内容是用户自然想 hover/click 的东西。
- [x] 主要对象边界清楚。
- [x] 主要对象之间有足够间距。
- [x] 图内文字如果出现，必须稀疏、可读。
- [x] 没有 UI 面板、按钮、鼠标、红框等污染画面。
- [x] 没有把英语例句硬画进图片主体，除非用户明确要求。

## 22. 验收 Checklist：英语学习体验

- [x] hover 或 click 后右侧出现英语学习内容。
- [x] 英语学习内容来自当前图片对象。
- [x] 英文名准确。
- [x] 中文名准确。
- [x] 英文例句自然。
- [x] 中文解释简洁。
- [x] useful vocabulary 与当前对象相关。
- [x] context note 能帮助理解当前图。
- [x] 发音入口存在，即使音频暂未生成也有明确状态。
- [x] 英语学习内容不影响 root image 的视觉风格。

## 23. 验收 Checklist：热点与分割

- [x] travel map 类图片能识别地标、路线、美食、活动等热点。
- [x] object explainer 类图片能识别部件和结构。
- [x] process diagram 类图片能识别步骤节点。
- [x] story scene 类图片能识别角色、道具、动作点。
- [x] hotspot 不选择大背景区域。
- [x] hotspot 不选择不可读小字。
- [x] hotspot 不选择整个画面。
- [x] hover 轮廓来自当前 node。
- [x] fallback bbox 时右侧或 diagnostics 明确标注。

## 24. 验收 Checklist：detail page

- [x] 点击热点后生成完整新 detail image。
- [x] detail image 不是 parent crop。
- [x] detail image 不是 CSS zoom。
- [x] detail image 继承 parent 视觉风格。
- [x] clicked subject 是 detail image 主视觉。
- [x] detail image 有 3-5 个可继续点击细节。
- [x] detail image 的学习内容重新基于 detail image 生成。
- [x] detail image 的 mask 重新基于 detail image 生成。
- [x] detail page 不变回单词卡布局，除非用户明确要求。

## 25. 验收 Checklist：转场与动态

- [x] transition start frame 是 parent image。
- [x] transition end frame 是 child image。
- [x] transition prompt 使用当前 intent type 的动效语言。
- [x] transition 不添加 UI overlay。
- [x] transition 不添加额外文字说明。
- [x] 可灵成功时播放真实 mp4。
- [x] 可灵失败时明确显示 fallback。
- [x] fallback 不伪装成真实可灵视频。
- [x] 视频结束后定格到 child image。
- [x] root/detail 自身没有 loop video 时不做假缩放。

## 26. 不合格判定

- [x] 如果 OpenFlipbook 改造影响了原有单词卡 prompt，判定不合格。
- [x] 如果任意用户 prompt 都生成英语单词卡式图片，判定不合格。
- [x] 如果 travel map 只能靠写死青岛才能好看，判定不合格。
- [x] 如果英语学习内容被硬塞进 root image prompt，判定不合格。
- [x] 如果右侧面板只有技术 diagnostics，没有学习内容，判定不合格。
- [x] 如果 detail page 是裁剪或放大，判定不合格。
- [x] 如果 child page 复用 parent mask，判定不合格。
- [x] 如果 hover 选择大背景区域，判定不合格。
- [x] 如果 public JSON 泄露 API key 或完整敏感错误，判定不合格。
- [x] 如果用户 prompt 被拼进本地文件名，判定不合格。

## 27. 建议实现顺序

- [x] 第 1 步：扩展 `types/openflipbook.ts`。
- [x] 第 2 步：新增 prompt framework 目录和类型。
- [x] 第 3 步：实现 intent router。
- [x] 第 4 步：实现 content planner。
- [x] 第 5 步：实现 visual director。
- [x] 第 6 步：实现 root image prompt V2。
- [x] 第 7 步：实现 hotspot discovery prompt V2。
- [x] 第 8 步：实现 learning metadata prompt。
- [x] 第 9 步：实现 detail page prompt V2。
- [x] 第 10 步：实现 transition prompt V2。
- [x] 第 11 步：接入 create session workflow。
- [x] 第 12 步：接入 drill workflow。
- [x] 第 13 步：接入 session store 和 adapter。
- [x] 第 14 步：改造前端输入区和右侧面板。
- [x] 第 15 步：确认单词卡 prompt 隔离。
- [x] 第 16 步：按本 checklist 做代码完成项打勾。
- [x] 第 17 步：按本 checklist 做验收项打勾。

