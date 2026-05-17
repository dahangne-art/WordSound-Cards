# OpenFlipbook 手机端优先动效学习体验 Checklist

本文档基于 `docs/flipbook-layer-demo/OPENFLIPBOOK_MOBILE_FIRST_MOTION_EXPERIENCE_PLAN.md` 编写，用于后续按顺序实现 `/layer-demo` 手机端优先的输入、生成、预览、点击学习、页面动效和 Wan/Seedance provider 协作体验。

本文只覆盖两类内容：

- 代码层面：需要新增、修改、拆分或接入的组件、状态、props、服务、字段和样式。
- 验收层面：完成后从用户体验和产品感知上必须看到什么、不能出现什么。

本文不写最终测试结论，不写“已测试通过”。实现推进时只有实际完成对应代码或完成对应人工验收后，才可以逐项打勾。

---

## 0. 总目标

- [x] `/layer-demo` 手机端第一屏以“输入内容 + 开始生成”为主任务。
- [x] `/layer-demo` 手机端不再像技术 Demo，默认不展示技术说明卡和调试信息。
- [x] 生成前能通过预览区让用户理解“生成后可点击、可听、可学”。
- [x] 生成中有用户能理解的阶段状态，而不是只显示技术 job 名。
- [x] 生成后输入区自动压缩，画布成为视觉主角。
- [x] 手机端点击物品后展示页面层 bottom sheet，不使用右侧浮层。
- [x] 手机端 bottom sheet 由 Workbench/页面层承载，不放进 `LayerDemoCanvas` 的 `overflow-hidden` 容器。
- [x] 手机端标签数量受控，默认不满屏堆叠。
- [x] 手机端标签跟随 loop track 或安全 fallback，不出现明显漂移。
- [x] Wan loop 动效状态在手机端可读。
- [x] `loopQuality.accepted = false` 时不播放坏视频。
- [x] Seedance 后续替换只发生在 provider adapter 层，不改手机端交互和业务结构。

---

## 1. 范围边界

- [x] 本轮以 `/layer-demo` 为目标页面。
- [x] 本轮保留桌面端完整能力，不为了手机端重写桌面体验。
- [x] 本轮不删除现有 root/detail 图片生成能力。
- [x] 本轮不删除现有 hotspot、mask、loop video、loop track、quality 判断能力。
- [x] 本轮不把手机端降级成静态图体验。
- [x] 本轮不把 fallback 当默认产品体验。
- [x] 本轮不要求 checklist 记录最终测试执行结果。
- [x] 本轮不在 checklist 中写真实截图、真实生成、真实 provider 成功的结论。

---

## 2. 代码层面 Checklist

### 2.1 文档与执行入口

- [x] 保留方案文档 `docs/flipbook-layer-demo/OPENFLIPBOOK_MOBILE_FIRST_MOTION_EXPERIENCE_PLAN.md`。
- [x] 新增本 checklist 文档 `docs/flipbook-layer-demo/OPENFLIPBOOK_MOBILE_FIRST_MOTION_EXPERIENCE_CHECKLIST.md`。
- [x] checklist 明确代码层面任务。
- [x] checklist 明确验收层面任务。
- [x] checklist 不写最终测试结论。
- [x] checklist 不提前打勾。

### 2.2 `LayerDemoWorkbench` 手机端结构

目标文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

- [x] 在 `LayerDemoWorkbench` 中明确拆出手机端 JSX 结构。
- [x] 在 `LayerDemoWorkbench` 中明确保留桌面端 JSX 结构。
- [x] 手机端结构使用 `md:hidden` 或等价响应式控制。
- [x] 桌面端结构使用 `hidden md:block` 或等价响应式控制。
- [x] 手机端不使用当前桌面 `lg:grid-cols-[minmax(0,1fr)_360px]` 双栏布局。
- [x] 手机端 section 横向 padding 适配 390px 宽度。
- [x] 手机端 section 不出现横向滚动。
- [x] 手机端顺序调整为：prompt card -> status strip -> breadcrumb -> canvas/preview -> mobile sheet。
- [x] 桌面端顺序保持现有输入卡、说明卡、breadcrumb、canvas、debug 的能力。
- [x] 手机端和桌面端共享现有 `prompt` 状态。
- [x] 手机端和桌面端共享现有 `generate` 处理函数。
- [x] 手机端和桌面端共享现有 `reset` 处理函数。
- [x] 手机端和桌面端共享现有 session/currentNode/stage 状态。
- [x] 不复制一套独立业务状态导致 root/detail 生成逻辑分叉。

### 2.3 手机端 Prompt Card

目标文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

- [x] 新增手机端 prompt card。
- [x] 手机端 prompt card 第一视觉任务是输入学习场景。
- [x] 手机端 textarea 使用现有 `Textarea` 组件。
- [x] 手机端 textarea 使用 `text-base`，避免移动端输入缩放。
- [x] 手机端 textarea 生成前高度控制在约 92-120px。
- [x] 手机端 textarea 支持现有 `PROMPT_MAX_LENGTH`。
- [x] 手机端 textarea 保留禁用状态 `rootBusy`。
- [x] 手机端 textarea 回车行为不破坏中文输入法组合输入。
- [x] 手机端字数统计在卡片低权重位置展示。
- [x] 手机端主按钮文案使用“开始生成”或等价明确动作。
- [x] 手机端主按钮全宽。
- [x] 手机端主按钮高度不低于 44px。
- [x] 手机端主按钮 loading 状态显示 `Loader2`。
- [x] 手机端主按钮空 prompt 时禁用。
- [x] 手机端清空按钮降级为次级按钮或图标按钮。
- [x] 手机端清空按钮不和主按钮同等视觉权重。
- [x] 手机端示例 chip 可点击填入 prompt。
- [x] 手机端示例 chip 至少覆盖教室、机场、餐厅等典型学习场景。
- [x] 示例 chip 点击后不自动触发生成，除非后续产品明确要求。
- [x] prompt card 内不写大段技术解释。
- [x] prompt card 内不出现 provider、mask、track、quality 等技术词。

### 2.4 生成后 Prompt Compact 模式

目标文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

- [x] 新增生成后 compact prompt 状态判断。
- [x] `session && currentNode` 时手机端 prompt card 默认进入 compact 模式。
- [x] compact 模式展示当前 prompt 摘要。
- [x] compact 模式不展示大 textarea。
- [x] compact 模式提供“换一个场景”或等价按钮。
- [x] 点击“换一个场景”后展开 textarea。
- [x] compact 模式提供重新生成能力或保留现有生成入口。
- [x] compact 模式不挤压画布高度。
- [x] rootBusy 时 compact/expanded 状态不造成布局跳动。
- [x] reset 后 compact 状态回到生成前展开状态。

### 2.5 手机端状态 Strip

目标文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

- [x] 新增手机端状态 strip。
- [x] 状态 strip 使用轻量容器，不使用 modal。
- [x] 状态 strip 能显示 `stageText(stage, activeJobMessage)` 的用户化版本。
- [x] `generating_root` 显示“正在生成插画并识别物品”或等价文案。
- [x] `generating_child` 显示“正在生成细节页”或等价文案。
- [x] `generating_transition` 显示“正在生成转场动画”或等价文案。
- [x] motion plan 阶段显示“正在规划页面动效”或等价文案。
- [x] loop tail 阶段显示“正在制作动效关键帧”或等价文案。
- [x] loop video 阶段显示“正在让画面动起来”或等价文案。
- [x] loop track 阶段显示“正在绑定单词和物品”或等价文案。
- [x] loop quality 阶段显示“正在检查动效质量”或等价文案。
- [x] node ready 阶段显示“可以点击学习”或等价文案。
- [x] rootBusy 时显示 loading icon。
- [x] transitionPlaying 时显示转场中状态。
- [x] error 时状态条可降级为错误轻提示。
- [x] 状态条文案不超过一行或能优雅换行。
- [x] 状态条不展示 provider 原始错误。
- [x] 状态条不展示堆栈、task id、内部 job id。

### 2.6 技术说明卡手机端隐藏

目标文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

- [x] `OpenFlipbook Demo` 说明卡在手机端默认隐藏。
- [x] `OpenFlipbook Demo` 说明卡在桌面端保留。
- [x] 手机端不在首屏展示“自动分割对象”“动态 overlay”等技术说明。
- [x] 如保留说明入口，放到底部折叠 details。
- [x] 说明入口不影响输入、生成和画布首屏优先级。

### 2.7 调试信息手机端隐藏

目标文件：

```text
components/layer-demo/layer-demo-workbench.tsx
```

- [x] `调试信息` details 在手机端默认隐藏。
- [x] `调试信息` details 在桌面端保留。
- [x] 手机端默认不展示 Node、Depth、Hotspots、Masks、Transition、Track、Acceptance 字段。
- [x] 手机端默认不展示 diagnostics warnings。
- [x] 如果后续需要手机调试，只通过 query/debug flag 单独启用，不作为默认体验。

### 2.8 预览与画布位置

目标文件：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
```

- [x] 手机端画布紧跟状态 strip 和 breadcrumb。
- [x] 未生成时手机端有预览占位。
- [x] 未生成预览占位表达“可点击学习”。
- [x] 未生成预览占位不只是空白卡片。
- [x] 生成中时画布区域位置稳定，不大幅跳动。
- [x] 生成中时可显示 skeleton、首帧或轻量占位。
- [x] 生成完成后画布优先展示当前 node。
- [x] 手机端画布宽度不超过容器。
- [x] 手机端画布不造成横向滚动。
- [x] 手机端画布外层不使用会截断页面层 sheet 的结构。
- [x] `LayerDemoCanvas` 保留 `aspect-video` 展示图像/视频。
- [x] `LayerDemoCanvas` 在无 page 时仍提供友好空状态。

### 2.9 `LayerDemoBreadcrumb` Mobile Variant

目标文件：

```text
components/layer-demo/layer-demo-breadcrumb.tsx
components/layer-demo/layer-demo-workbench.tsx
```

- [x] `LayerDemoBreadcrumb` 新增 `variant?: "desktop" | "mobile"`。
- [x] 默认 variant 保持桌面现有行为，避免破坏已有调用。
- [x] mobile variant 使用单行布局。
- [x] mobile variant 不使用 `flex-wrap`。
- [x] mobile variant 中“上一层”按钮触控高度不低于 40px。
- [x] mobile variant 中当前路径可 truncate。
- [x] mobile variant 层级深时只显示最后 1-2 层或使用横向滚动。
- [x] mobile variant 不让 Root 按钮长期占据过多宽度。
- [x] mobile variant disabled 状态与桌面一致。
- [x] Workbench 手机端调用 `LayerDemoBreadcrumb` 时传入 `variant="mobile"`。
- [x] Workbench 桌面端调用保持 `variant="desktop"` 或默认。

### 2.10 `LayerDemoCanvas` Interaction Layout

目标文件：

```text
components/layer-demo/layer-demo-canvas.tsx
```

- [x] `LayerDemoCanvasProps` 新增 `interactionLayout?: "floating-panel" | "event-only"`。
- [x] `interactionLayout` 默认值为 `"floating-panel"`，保持桌面现有体验。
- [x] 手机端传入 `interactionLayout="event-only"`。
- [x] `"floating-panel"` 模式继续渲染现有 `HotspotWordList` 桌面浮层。
- [x] `"event-only"` 模式不渲染内部右侧词表/详解浮层。
- [x] `"event-only"` 模式仍渲染图像、视频、热点、inline labels。
- [x] `"event-only"` 模式点击 hotspot 后通过回调把 hotspot 交给 Workbench。
- [x] `"event-only"` 模式不丢失音频播放能力。
- [x] `"event-only"` 模式不破坏 `clickMode="drill"` 逻辑。
- [x] `"event-only"` 模式不破坏 transition overlay。
- [x] `"event-only"` 模式不破坏 `pickTrackObjectAtPoint`。
- [x] `"event-only"` 模式不破坏 `pickVisualHotspotAtPoint`。
- [x] `"event-only"` 模式不在 Canvas 内部绝对定位 bottom sheet。

### 2.11 Mobile Sheet 状态提升到 Workbench

目标文件：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
```

- [x] 在 Workbench 中新增 `mobileSheetMode` 状态。
- [x] `mobileSheetMode` 支持 `"none"`。
- [x] `mobileSheetMode` 支持 `"word_list"`。
- [x] `mobileSheetMode` 支持 `"word_detail"`。
- [x] 在 Workbench 中新增 `mobileSheetHotspotId` 状态。
- [x] 点击 hotspot 时设置 `mobileSheetMode = "word_detail"`。
- [x] 点击 hotspot 时设置 `mobileSheetHotspotId`。
- [x] 点击单词列表入口时设置 `mobileSheetMode = "word_list"`。
- [x] 点击关闭时设置 `mobileSheetMode = "none"`。
- [x] 点击返回列表时设置 `mobileSheetMode = "word_list"`。
- [x] 进入细节页前关闭 mobile sheet。
- [x] reset 时关闭 mobile sheet。
- [x] navigation 切换节点时关闭 mobile sheet 或重新校验 hotspot 是否属于当前页。
- [x] 当前 hotspot 不存在时 sheet 自动关闭。

### 2.12 `LayerDemoMobileWordSheet`

建议目标文件：

```text
components/layer-demo/layer-demo-mobile-word-sheet.tsx
```

或短期内联于：

```text
components/layer-demo/layer-demo-workbench.tsx
```

- [x] 新增 `LayerDemoMobileWordSheet` 组件。
- [x] `LayerDemoMobileWordSheet` 由 Workbench 页面层渲染。
- [x] `LayerDemoMobileWordSheet` 不放在 `LayerDemoCanvas` 内部。
- [x] `LayerDemoMobileWordSheet` 支持 `mode="word_detail"`。
- [x] `LayerDemoMobileWordSheet` 支持 `mode="word_list"`。
- [x] `LayerDemoMobileWordSheet` 支持关闭。
- [x] `LayerDemoMobileWordSheet` 支持从详情返回列表。
- [x] `LayerDemoMobileWordSheet` 支持 safe-area bottom padding。
- [x] `LayerDemoMobileWordSheet` 最大高度控制在约 `min(46vh, 22rem)`。
- [x] `LayerDemoMobileWordSheet` 内容超出时内部滚动。
- [x] `LayerDemoMobileWordSheet` 不让页面横向滚动。
- [x] `LayerDemoMobileWordSheet` 背景与当前温暖教学风格一致。
- [x] `LayerDemoMobileWordSheet` 关闭按钮触控区域不低于 36px。
- [x] `LayerDemoMobileWordSheet` drag handle 仅作为视觉提示或支持关闭，不影响内容点击。

### 2.13 Mobile Word Detail 内容

目标组件：

```text
LayerDemoMobileWordSheet
```

- [x] 详情模式展示英文单词。
- [x] 详情模式展示中文含义。
- [x] 详情模式展示音标或发音文本，若有数据。
- [x] 详情模式展示播放单词按钮。
- [x] 播放单词按钮调用 `playOpenFlipbookAudio`。
- [x] 播放单词按钮触控区域不低于 36px。
- [x] 详情模式展示例句。
- [x] 详情模式展示播放例句按钮。
- [x] 播放例句按钮调用 `playOpenFlipbookAudio`。
- [x] 详情模式展示例句中文翻译。
- [x] 若 hotspot 有 detail summary，详情模式展示简短总结。
- [x] 若 hotspot 有相关 vocabulary，详情模式展示最多 2-3 个相关表达。
- [x] 详情模式展示进入细节页按钮。
- [x] 进入细节页按钮调用现有 `onDrillHotspot`。
- [x] 进入细节页按钮在 `globalInteractionLocked` 时禁用。
- [x] 进入细节页按钮在 `activeDrillHotspotId` 匹配时显示 loading。
- [x] 详情模式不展示过多长文本导致首屏全被占满。
- [x] 详情模式不展示技术字段。

### 2.14 Mobile Word List 内容

目标组件：

```text
LayerDemoMobileWordSheet
```

- [x] 列表模式展示当前页标题。
- [x] 列表模式展示 hotspot 数量。
- [x] 列表模式列出当前页所有可学习 hotspot。
- [x] 每个单词行展示英文。
- [x] 每个单词行展示中文。
- [x] 每个单词行提供播放按钮。
- [x] 播放按钮调用 `playOpenFlipbookAudio`。
- [x] 点击单词行进入详情模式。
- [x] 当前选中/hovered hotspot 有视觉强调。
- [x] 列表模式内容过长时内部滚动。
- [x] 列表模式不默认展开。
- [x] 列表模式不遮住全部画布。

### 2.15 手机端单词列表入口

目标文件：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
```

- [x] 手机端提供单词列表入口。
- [x] 单词列表入口使用 icon 或 icon+短文本。
- [x] 单词列表入口触控区域不低于 40px。
- [x] 单词列表入口不与画布核心物品重叠。
- [x] 单词列表入口不抢主 CTA 的视觉权重。
- [x] 单词列表入口点击后打开 `mobileSheetMode = "word_list"`。
- [x] 单词列表入口在无 page 或无 hotspots 时隐藏或禁用。

### 2.16 手机端标注模式精简

目标文件：

```text
components/layer-demo/layer-demo-canvas.tsx
```

- [x] 手机端默认 annotation mode 为标签模式。
- [x] 手机端不默认展示“详解”浮层模式。
- [x] 手机端可提供“显示/隐藏标签”切换。
- [x] 手机端不展示完整“隐藏 / 标签 / 详解”三段控制，除非空间允许且不遮挡。
- [x] 手机端点击物品进入详情 sheet，而不是依赖 hover 详解。
- [x] 手机端 hover 逻辑不作为主要交互路径。
- [x] 桌面端现有 annotation mode 不被破坏。

### 2.17 手机端标签数量控制

目标文件：

```text
components/layer-demo/layer-demo-canvas.tsx
```

- [x] `LayerDemoCanvas` 能识别当前是否为 mobile/event-only 布局。
- [x] 手机端默认最多显示 4-6 个核心标签。
- [x] 核心标签选择考虑学习价值。
- [x] 核心标签选择考虑对象面积。
- [x] 核心标签选择考虑对象是否靠边。
- [x] 核心标签选择考虑 trackingPrecision。
- [x] 核心标签选择考虑当前选中/点击对象。
- [x] 当前详情对象标签优先显示。
- [x] 其余对象仍保留可点击 hotspot。
- [x] 所有对象仍可在 word list 中查看。
- [x] 桌面端标签数量策略不被手机端限制影响。

### 2.18 标签避让 Bottom Sheet

目标文件：

```text
components/layer-demo/layer-demo-canvas.tsx
```

- [x] `LayerDemoCanvasProps` 新增 `mobileSheetVisible?: boolean` 或等价字段。
- [x] `LayerDemoCanvasProps` 新增 `mobileSheetHeight?: number` 或等价字段。
- [x] Workbench 能把 sheet 可见状态传给 Canvas。
- [x] Workbench 能把 sheet 大致高度传给 Canvas。
- [x] `reservedAnnotationRects` 支持 mobile sheet 占用区域。
- [x] `reservedAnnotationRects` 支持 bottom toolbar 占用区域。
- [x] `reservedAnnotationRects` 支持 top status chip 占用区域。
- [x] bottom sheet 打开时标签不会被大面积盖住。
- [x] bottom sheet 关闭时标签布局恢复正常。
- [x] 标签避让逻辑不破坏桌面端右侧浮层避让。

### 2.19 标签跟随与点击命中

目标文件：

```text
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-hit-test.ts
```

- [x] 标签位置优先使用 `loopTrackSet` frame bbox/contour。
- [x] 标签位置在 track 不可用时回退到 smoothed/base visual frame。
- [x] 标签位置在 mask 不可用时回退到 bbox。
- [x] hit-test 优先使用当前 video track。
- [x] hit-test 在 track 不可用时使用安全 fallback。
- [x] 低精度 track 不允许标签明显离开对象。
- [x] 点击 A 不应打开 B 的词卡。
- [x] loop video 播放时标签随 `loopRatio` 更新。
- [x] loop video 暂停或失败时标签使用静态位置。
- [x] `showLoopVideo` 为 false 时仍可点击学习。

### 2.20 Loop Motion 手机端状态

目标文件：

```text
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-workbench.tsx
```

- [x] 手机端能显示页面动效生成中状态。
- [x] 手机端能显示页面动效质量检查中状态。
- [x] 手机端能显示页面动效正在优化中状态。
- [x] 手机端不展示 provider 原始错误。
- [x] 手机端不展示内部 quality issue code。
- [x] `loopQuality.accepted === false` 时不播放 loop video。
- [x] `loopQuality.accepted === false` 时仍显示 base image。
- [x] `loopQuality.accepted === false` 时仍允许点击学习。
- [x] `loopVideoUrl` 缺失时仍允许静态学习。
- [x] loop video 播放失败时自动回退静态图。

### 2.21 Wan Provider 体验收敛

目标文件：

```text
src/server/services/layer-demo-loop-video-service.ts
src/server/services/layer-demo-async-workflow.ts
src/server/integrations/video/image-to-video.ts
src/server/integrations/video/wan-client.ts
```

- [x] 确认当前 Wan provider 仍通过统一 `generateImageToVideo` 调用。
- [x] Wan prompt 保持 locked camera。
- [x] Wan prompt 保持 same composition。
- [x] Wan prompt 保持 subtle object motion。
- [x] Wan prompt 禁止 new text。
- [x] Wan prompt 禁止 new UI。
- [x] Wan prompt 禁止 watermark。
- [x] Wan prompt 要求 preserve learnable objects。
- [x] Wan prompt 要求 loop naturally。
- [x] root node 页面内 motion job 不被手机端改造破坏。
- [x] child node 页面内 motion job 不被手机端改造破坏。
- [x] Wan 失败时 fallback 不向前端暴露敏感错误。
- [x] Wan 失败时前端仍有可点击静态体验。

### 2.22 Seedance 替换准备

目标文件：

```text
src/server/integrations/video/image-to-video.ts
src/server/integrations/video/seedance-client.ts
src/server/integrations/video/wan-client.ts
```

- [x] `image-to-video.ts` 保持 provider 抽象。
- [x] 业务层不直接散落 `if provider === "seedance"` 判断。
- [x] Seedance submit 逻辑集中在 adapter。
- [x] Seedance poll 逻辑集中在 adapter。
- [x] Seedance download 逻辑集中在 adapter。
- [x] Seedance provider diagnostics 不影响前端交互结构。
- [x] Seedance 替换不改 `motionPlan`。
- [x] Seedance 替换不改 `loopTrackSet`。
- [x] Seedance 替换不改 `loopQuality`。
- [x] Seedance 替换不改 `LayerDemoCanvas` 手机交互。
- [x] Seedance 替换不改 `LayerDemoMobileWordSheet`。
- [x] Seedance 可用后仍保留 Wan fallback。

### 2.23 样式与可访问性

目标文件：

```text
components/layer-demo/layer-demo-workbench.tsx
components/layer-demo/layer-demo-canvas.tsx
components/layer-demo/layer-demo-mobile-word-sheet.tsx
components/layer-demo/layer-demo-breadcrumb.tsx
```

- [x] 手机端主按钮触控高度不低于 44px。
- [x] 手机端图标按钮触控区不低于 40px。
- [x] 手机端播放按钮触控区不低于 36px。
- [x] 手机端关闭按钮触控区不低于 36px。
- [x] 手机端 textarea 使用 `text-base`。
- [x] 手机端状态文案约 12-13px。
- [x] 手机端标签英文约 11-12px。
- [x] 手机端标签中文约 10-11px。
- [x] 手机端 sheet 主单词约 18px。
- [x] 手机端例句约 13px。
- [x] 手机端不出现卡片套卡片的视觉堆叠。
- [x] 手机端不出现大段说明挤压首屏。
- [x] 手机端不出现按钮文字溢出。
- [x] 手机端不出现标签文字溢出。
- [x] 手机端不出现 sheet 内容横向溢出。
- [x] 手机端颜色保持温暖教学风格。
- [x] 手机端主按钮视觉权重明确。
- [x] 手机端标签背景半透明但可读。
- [x] 手机端 sheet 背景可读且不完全隔断画布。
- [x] 所有 icon-only 按钮有 `aria-label`。

---

## 3. 验收层面 Checklist

### 3.1 手机端首屏验收

- [x] 390px 宽度下打开 `/layer-demo` 能直接看到输入框。
- [x] 390px 宽度下主生成按钮在第一屏内。
- [x] 390px 宽度下没有横向滚动。
- [x] 手机端第一屏没有 `OpenFlipbook Demo` 技术说明卡。
- [x] 手机端第一屏没有 `调试信息`。
- [x] 手机端第一屏没有 provider、mask、track、quality 等技术词。
- [x] 手机端第一屏能看出“输入内容，开始生成”的主路径。
- [x] 手机端生成前能看到可点击学习的视觉暗示。
- [x] 手机端示例 chip 不挤压主按钮。
- [x] 手机端输入区和状态条不互相覆盖。

### 3.2 生成前预览验收

- [x] 未生成前预览区不是纯空白。
- [x] 未生成前预览区能表达“点物品听单词”。
- [x] 未生成前预览区不冒充真实已生成结果。
- [x] 未生成前预览区不遮挡输入和生成按钮。
- [x] 未生成前预览区在手机端不造成页面横向溢出。

### 3.3 生成中体验验收

- [x] 点击开始生成后用户能看到生成状态。
- [x] 生成中状态不使用大 modal 阻断浏览。
- [x] 生成中状态不把用户带离当前页。
- [x] 生成中状态文案能说明系统正在做什么。
- [x] 生成中画布/预览区域位置保持稳定。
- [x] 生成中不暴露内部 task id。
- [x] 生成中不暴露 provider 原始错误栈。

### 3.4 生成后体验验收

- [x] 生成完成后 prompt card 进入 compact 状态。
- [x] 生成完成后画布成为页面视觉主角。
- [x] 生成完成后用户仍能找到“换一个场景”入口。
- [x] 生成完成后用户能直接点击画布学习。
- [x] 生成完成后状态显示“可以点击学习”或等价文案。
- [x] 生成完成后技术说明不会重新挤回首屏。
- [x] 生成完成后调试信息不会出现在手机默认界面。

### 3.5 Breadcrumb 验收

- [x] 手机端 breadcrumb 单行展示。
- [x] 手机端 breadcrumb 不 wrap 成多行。
- [x] 手机端上一层按钮可触达。
- [x] 手机端当前路径可读或可 truncate。
- [x] 手机端深层路径不挤压画布。
- [x] 手机端 transitionPlaying 时 breadcrumb disabled 行为合理。

### 3.6 点击物品验收

- [x] 手机端点击可学习物品后打开词卡 sheet。
- [x] 点击物品打开的是对应单词，不出现 A 物品打开 B 单词。
- [x] 词卡 sheet 不被画布裁切。
- [x] 词卡 sheet 打开后仍能看到画布主要区域。
- [x] 词卡 sheet 打开后不完全遮住被点击物体的空间关系。
- [x] 词卡 sheet 能关闭。
- [x] 点击空白处能收起或不阻断继续操作。
- [x] 进入细节页前 sheet 自动关闭或进入转场状态。

### 3.7 单词详情 Sheet 验收

- [x] 词卡 sheet 展示英文单词。
- [x] 词卡 sheet 展示中文含义。
- [x] 词卡 sheet 展示发音/音标信息，若数据存在。
- [x] 词卡 sheet 单词播放按钮可见。
- [x] 词卡 sheet 例句可见。
- [x] 词卡 sheet 例句播放按钮可见。
- [x] 词卡 sheet 翻译可见。
- [x] 词卡 sheet 进入细节页按钮可见。
- [x] 词卡 sheet 内容不横向溢出。
- [x] 词卡 sheet 长内容可滚动。

### 3.8 单词列表 Sheet 验收

- [x] 手机端有单词列表入口。
- [x] 单词列表入口不遮挡主要物品。
- [x] 点击单词列表入口打开列表 sheet。
- [x] 列表 sheet 展示当前页标题或语义标题。
- [x] 列表 sheet 展示单词数量。
- [x] 列表 sheet 展示所有可学习对象。
- [x] 列表中每个单词可进入详情。
- [x] 列表中每个单词可播放。
- [x] 列表内容过长时内部滚动。
- [x] 列表 sheet 默认不展开。

### 3.9 标签体验验收

- [x] 手机端默认标签数量不超过核心 4-6 个。
- [x] 标签不会满屏堆叠。
- [x] 标签不会遮住主要物品。
- [x] 当前点击物品标签优先显示。
- [x] 标签文字在手机端可读。
- [x] 标签连接线或锚点不造成视觉噪音。
- [x] bottom sheet 打开时标签避开底部区域。
- [x] bottom sheet 关闭后标签恢复正常布局。

### 3.10 页面动效验收

- [x] loop video 可用时页面有轻微动效。
- [x] 动效不大幅移动主体物品。
- [x] 动效不新增文字。
- [x] 动效不新增 UI。
- [x] 动效不新增 watermark。
- [x] 动效不让标签明显脱离物品。
- [x] loop video 不可用时页面仍可静态学习。
- [x] loop video 质量不合格时不播放坏视频。
- [x] 静态 fallback 仍能点击物品。
- [x] 静态 fallback 仍能打开词卡。
- [x] 静态 fallback 仍能进入细节页。

### 3.11 反向验收保护

以下项目用于确认没有出现会让交互变差的情况：

- [x] 手机端第一屏仍能看到主生成按钮。
- [x] 手机端没有横向滚动。
- [x] 手机端技术说明卡没有抢占首屏。
- [x] 手机端调试信息默认不可见。
- [x] 生成后画布不会被输入区挤得很小。
- [x] bottom sheet 不会被画布裁切。
- [x] bottom sheet 打开后不会完全遮住被点击物体。
- [x] 标签数量受控，不会过多遮挡主体。
- [x] 标签跟随视频时有安全 fallback，避免明显漂移。
- [x] 点击 hotspot 使用当前 hotspot id 打开对应单词，避免 A 物品打开 B 单词。
- [x] 动效状态和 fallback 保护学习内容，不让动效比学习更抢注意力。
- [x] 页面默认呈现学习产品，不呈现调试工具。

---

## 4. 推进顺序 Checklist

### 4.1 第一轮：手机端主路径

- [x] 改 `LayerDemoWorkbench` 手机端布局。
- [x] 隐藏手机端说明卡。
- [x] 隐藏手机端调试信息。
- [x] 让画布/预览紧跟输入区和状态区。
- [x] 加手机端状态 strip。
- [x] 改 `LayerDemoBreadcrumb` mobile variant。
- [x] 生成完成后把输入区压缩为 compact prompt bar。

### 4.2 第二轮：触屏学习交互

- [x] 给 `LayerDemoCanvas` 加 `interactionLayout = "event-only"`。
- [x] Workbench 持有 mobile sheet 状态。
- [x] 新增 `LayerDemoMobileWordSheet`。
- [x] 实现 mobile word detail sheet。
- [x] 实现 mobile word list sheet。
- [x] 实现点击 hotspot 打开 detail sheet。
- [x] 实现列表入口打开 word list sheet。
- [x] 实现进入细节页前关闭 sheet。
- [x] 限制手机端默认标签数量。
- [x] 扩展标签避让 bottom sheet reserved rect。

### 4.3 第三轮：动效和 provider 收敛

- [x] 确认 Wan loop 状态在手机端可读。
- [x] 确认 `loopQuality.accepted = false` 时不播放坏视频。
- [x] 确认静态 fallback 仍可点击学习。
- [x] 确认 root node 和 child node 页面内 motion 链路不被破坏。
- [x] 整理 Seedance provider 替换点。
- [x] 确认 Seedance adapter 不影响手机端交互结构。

---

## 5. 文件清单

### 5.1 预计修改文件

- [x] `components/layer-demo/layer-demo-workbench.tsx`
- [x] `components/layer-demo/layer-demo-canvas.tsx`
- [x] `components/layer-demo/layer-demo-breadcrumb.tsx`

### 5.2 预计新增文件

- [x] `docs/flipbook-layer-demo/OPENFLIPBOOK_MOBILE_FIRST_MOTION_EXPERIENCE_CHECKLIST.md`
- [x] `components/layer-demo/layer-demo-mobile-word-sheet.tsx`，若实现时选择拆组件。

### 5.3 可能检查但不一定修改的文件

- [x] `src/server/services/layer-demo-async-workflow.ts`
- [x] `src/server/services/layer-demo-loop-video-service.ts`
- [x] `src/server/services/layer-demo-loop-quality-service.ts`
- [x] `src/server/integrations/video/image-to-video.ts`
- [x] `src/server/integrations/video/wan-client.ts`
- [x] `src/server/integrations/video/seedance-client.ts`
- [x] `components/openflipbook/openflipbook-audio.ts`

---

## 6. 完成定义

- [x] 代码层面的手机端主路径、触屏词卡、标签避让、动效状态和 provider 边界均已实现或明确保留。
- [x] 验收层面的首屏、生成中、生成后、点击学习、词卡 sheet、标签、动效和反向验收均有明确结论。
- [x] checklist 中每个完成项都能对应到实际代码或明确人工验收。
- [x] 没有把最终测试结果写进 checklist。
