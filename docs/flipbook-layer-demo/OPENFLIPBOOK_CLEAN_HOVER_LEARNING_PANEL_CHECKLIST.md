# OpenFlipbook 干净 Hover 学习面板改造 Checklist

本文档基于：

- `docs/flipbook-layer-demo/OPENFLIPBOOK_CLEAN_HOVER_LEARNING_PANEL_PLAN.md`

目标是把当前 OpenFlipbook 交互从“hover 显示轮廓/框”改成“画面干净 + hover 右上角学习预览 + 右侧对象 list + 右侧完整学习卡”。

本 checklist 只包含两类内容：

- 代码层面：需要新增、修改、接入哪些组件、props、函数和交互逻辑。
- 验收层面：实现后从用户视角必须看到什么、不能出现什么。

本文档不写最终测试结论。实现时只有真实完成对应代码或完成人工验收后，才把 `[ ]` 改成 `[x]`。

## 0. 总目标

- [x] OpenFlipbook 左侧画面默认不显示 mask、轮廓、bbox、半透明热点区域。
- [x] mask/bbox 继续作为命中区域和 debug 数据存在。
- [x] 鼠标 hover 到可点击对象时，cursor 变成手。
- [x] 鼠标 hover 到可点击对象时，图片右上角出现轻量学习预览卡。
- [x] hover 预览卡展示英文名、中文名、category、播放按钮、英文句子、中文翻译。
- [x] hover 预览卡里的英文句子可以点击播放音频。
- [x] hover 预览卡里的播放按钮可以播放单词或短语音频。
- [x] 点击图片对象只选中对象，不直接进入下一层。
- [x] 右侧对象 list 常驻展示当前页全部可学习对象。
- [x] hover 图片对象时，右侧 list 对应 item 高亮。
- [x] 点击图片对象或右侧 list item 后，右侧 selected item 明确高亮。
- [x] 右侧完整学习卡展示当前 selected hotspot 的学习内容。
- [x] 右侧完整学习卡里的英文句子可以点击播放。
- [x] 右侧 useful words 的英文词可以点击播放。
- [x] 只有点击“进入细节页”按钮才触发 drill。
- [x] `/layer-demo-showcase` 原有 mask 调试体验不被破坏。

## 1. 范围边界

- [x] 本轮只改 OpenFlipbook clean interaction 和右侧学习面板。
- [x] 不修改 OpenFlipbook 的 prompt framework。
- [x] 不修改图片生成、hotspot 识别、mask 生成、transition 生成的后端主流程。
- [x] 不删除 mask 相关数据结构。
- [x] 不删除 bbox fallback。
- [x] 不删除已有 `pickHotspotAtPoint` 命中逻辑。
- [x] 不删除 `/layer-demo-showcase` 的轮廓展示能力。
- [x] 不修改原有单词卡 `/api/generate`。
- [x] 不引入新的第三方依赖。
- [x] 不做自动播放音频。
- [x] 不做移动端 bottom sheet，本轮先保证 desktop。

## 2. 文件与组件清单

### 2.1 必改文件

- [x] 修改 `components/layer-demo/layer-demo-canvas.tsx`。
- [x] 修改 `components/openflipbook/openflipbook-canvas.tsx`。
- [x] 修改 `components/openflipbook/openflipbook-detail-panel.tsx`。
- [x] 修改 `components/openflipbook/openflipbook-workbench.tsx`。

### 2.2 建议新增文件

- [x] 新增 `components/openflipbook/openflipbook-audio.ts`。

### 2.3 可选新增文件

- [x] 可选新增 `components/openflipbook/openflipbook-hover-card.tsx`。
- [x] 可选新增 `components/openflipbook/openflipbook-hotspot-list.tsx`。
- [x] 可选新增 `components/openflipbook/openflipbook-learning-card.tsx`。

说明：

- 第一版可以只新增 audio helper，其余逻辑先放在现有组件里。
- 如果单文件过长，再拆出 hover card/list/learning card。

## 3. 音频工具

### 3.1 新增 audio helper

- [x] 新增 `components/openflipbook/openflipbook-audio.ts`。
- [x] 导出 `playOpenFlipbookAudio(text: string)`。
- [x] 空字符串不播放。
- [x] 播放接口继续使用 `/api/pronunciation?word=...&type=us`。
- [x] `encodeURIComponent` 处理播放文本。
- [x] `audio.play()` 失败时静默处理，不阻断 UI。

### 3.2 替换旧播放函数

- [x] 删除或停止使用 `OpenFlipbookDetailPanel` 内部的 `playPronunciation`。
- [x] 右侧单词播放使用 `playOpenFlipbookAudio`。
- [x] 右侧句子播放使用 `playOpenFlipbookAudio`。
- [x] hover 预览卡播放按钮使用 `playOpenFlipbookAudio`。
- [x] useful words 播放使用 `playOpenFlipbookAudio`。

### 3.3 播放内容规则

- [x] 单词/短语播放优先使用 `learningOverlay.pronunciationText`。
- [x] 没有 `learningOverlay.pronunciationText` 时 fallback 到 `hotspot.pronunciationText`。
- [x] 没有 `hotspot.pronunciationText` 时 fallback 到 `hotspot.label`。
- [x] 句子播放优先使用 `learningOverlay.simpleEnglishSentence`。
- [x] 没有 `learningOverlay.simpleEnglishSentence` 时 fallback 到 `hotspot.sentence`。
- [x] useful word 播放使用 `item.word`。
- [x] useful word example 播放使用 `item.example`。

## 4. LayerDemoCanvas clean 模式

### 4.1 Props 扩展

- [x] `LayerDemoCanvasProps` 新增 `interactionStyle?: "mask" | "clean"`。
- [x] `interactionStyle` 默认值为 `"mask"`。
- [x] `LayerDemoCanvasProps` 新增 `doubleClickToDrill?: boolean`。
- [x] `doubleClickToDrill` 默认值为 `true`。
- [x] 新增 props 不破坏已有调用方。

### 4.2 mask 模式保持原行为

- [x] `interactionStyle === "mask"` 时继续显示 mask image。
- [x] `interactionStyle === "mask"` 时继续显示 contour SVG。
- [x] `interactionStyle === "mask"` 时继续显示 bbox hover 背景和边框。
- [x] `interactionStyle === "mask"` 时继续显示热点 label。
- [x] `/layer-demo-showcase` 不传 `interactionStyle` 时仍然是 mask 模式。

### 4.3 clean 模式隐藏视觉轮廓

- [x] `interactionStyle === "clean"` 时不渲染 active hotspot mask image。
- [x] `interactionStyle === "clean"` 时不渲染 contour SVG。
- [x] `interactionStyle === "clean"` 时 hotspot button 不显示 hover 背景。
- [x] `interactionStyle === "clean"` 时 hotspot button 不显示 hover 边框。
- [x] `interactionStyle === "clean"` 时 hotspot button 不显示 selected 边框。
- [x] `interactionStyle === "clean"` 时 hotspot button 不显示内部 label。
- [x] `interactionStyle === "clean"` 时画面仍然可以命中 hotspot。
- [x] `interactionStyle === "clean"` 时 focus-visible ring 可以保留用于键盘可访问性。

### 4.4 cursor 行为

- [x] hotspot button 在 clean 模式下有 `cursor-pointer`。
- [x] 非 hotspot 区域不显示手型。
- [x] active transition 播放时不响应普通 hover。

### 4.5 click 行为

- [x] 单击 hotspot 默认调用 `onSelectHotspot`。
- [x] clean 模式下单击 hotspot 不调用 `onDrillHotspot`。
- [x] `clickMode === "drill"` 时仍允许旧逻辑直接 drill。
- [x] `doubleClickToDrill === false` 时双击 canvas 不触发 drill。
- [x] `doubleClickToDrill === false` 时双击 hotspot button 不触发 drill。
- [x] `doubleClickToDrill === true` 且存在 `onDrillHotspot` 时保留旧双击 drill 能力。

## 5. Hover 学习预览卡

### 5.1 显示条件

- [x] 只在 `interactionStyle === "clean"` 时显示 hover 学习预览卡。
- [x] 只在存在 `hoveredHotspot` 时显示。
- [x] 图片加载失败时不显示。
- [x] transition 播放期间不显示。
- [x] 鼠标离开 canvas 后隐藏。

### 5.2 位置与布局

- [x] hover 卡固定在图片右上角。
- [x] hover 卡不跟随鼠标移动。
- [x] hover 卡有足够高的 z-index。
- [x] hover 卡宽度受限，避免大面积遮挡画面。
- [x] hover 卡使用轻量背景和阴影。
- [x] hover 卡不显示技术 diagnostics。

### 5.3 内容字段

- [x] hover 卡展示英文名。
- [x] hover 卡展示中文名。
- [x] hover 卡展示 category。
- [x] hover 卡展示播放按钮。
- [x] hover 卡展示英文句子。
- [x] hover 卡展示中文翻译。
- [x] 英文名优先 `learningOverlay.enName`，fallback 到 `hotspot.label`。
- [x] 中文名优先 `learningOverlay.zhName`，fallback 到 `hotspot.zhLabel`。
- [x] category 优先 `learningOverlay.category`，fallback 到 `hotspot.category`。
- [x] 英文句子优先 `learningOverlay.simpleEnglishSentence`，fallback 到 `hotspot.sentence`。
- [x] 中文翻译优先 `learningOverlay.chineseTranslation`，fallback 到 `hotspot.zh`。

### 5.4 hover 卡播放

- [x] hover 卡播放按钮点击后播放单词或短语。
- [x] hover 卡英文句子是 button，点击后播放句子。
- [x] hover 卡播放按钮点击时 `event.stopPropagation()`。
- [x] hover 卡句子点击时 `event.stopPropagation()`。
- [x] hover 卡不会因为点击播放按钮而选中 hotspot。
- [x] hover 卡不会因为点击句子而选中 hotspot。
- [x] hover 卡不自动播放音频。

## 6. OpenFlipbookCanvas 接入 clean 模式

- [x] `OpenFlipbookCanvas` 给 `LayerDemoCanvas` 传 `interactionStyle="clean"`。
- [x] `OpenFlipbookCanvas` 给 `LayerDemoCanvas` 传 `doubleClickToDrill={false}`。
- [x] `OpenFlipbookCanvas` 继续传 `hoveredHotspotId`。
- [x] `OpenFlipbookCanvas` 继续传 `onHoverHotspot`。
- [x] `OpenFlipbookCanvas` 继续传 `onSelectHotspot`。
- [x] `OpenFlipbookCanvas` 继续传 `onDrillHotspot`，但只由右侧 CTA 使用。
- [x] loop video 播放不受 clean 模式影响。
- [x] transition overlay 不受 clean 模式影响。

## 7. 右侧 Detail Panel props

- [x] `OpenFlipbookDetailPanelProps` 新增 `selectedHotspotId?: string | null`。
- [x] `OpenFlipbookDetailPanelProps` 新增 `hoveredHotspotId?: string | null`。
- [x] `OpenFlipbookDetailPanelProps` 新增 `onSelectHotspot?: (hotspot: OpenFlipbookHotspot) => void`。
- [x] `OpenFlipbookDetailPanel` 内部根据 `selectedHotspotId` 判断 selected list item。
- [x] `OpenFlipbookDetailPanel` 内部根据 `hoveredHotspotId` 判断 hovered list item。
- [x] 未传新 props 时组件不崩溃。

## 8. 右侧对象 list

### 8.1 list 常驻

- [x] 右侧对象 list 在有 node 时始终展示。
- [x] 没有 selectedHotspot 时展示 list + 引导文案。
- [x] 有 selectedHotspot 时展示 list + 完整学习卡。
- [x] list 放在完整学习卡上方。
- [x] list 显示当前 node 的 hotspots。
- [x] list 最多展示合理数量，超过时可滚动。

### 8.2 list item 内容

- [x] list item 显示英文名。
- [x] list item 显示中文名。
- [x] list item 显示 category。
- [x] 英文名优先 `learningOverlay.enName`。
- [x] 中文名优先 `learningOverlay.zhName`。
- [x] category 优先 `learningOverlay.category`。
- [x] 字符过长时不撑破布局。

### 8.3 list item 交互

- [x] list item click 调用 `onSelectHotspot`。
- [x] list item click 不调用 `onDrillHotspot`。
- [x] list item disabled 状态不阻止选中，除非 node 正在 transition。
- [x] list item hover 可以有轻微 hover 样式。
- [x] 鼠标 hover 图片对象时，对应 list item 高亮。

### 8.4 list item 高亮

- [x] selected item 有明确选中态。
- [x] hovered item 有轻微 hover 态。
- [x] selected 态强于 hovered 态。
- [x] selected item 可以使用左侧色条。
- [x] selected item 可以使用 `bg-primary/10`。
- [x] hovered item 可以使用 `bg-secondary`。
- [x] normal item 使用低干扰背景。

## 9. 右侧完整学习卡

### 9.1 标题区

- [x] 选中 hotspot 后显示英文名。
- [x] 选中 hotspot 后显示中文名。
- [x] 选中 hotspot 后显示 category。
- [x] 标题区显示播放单词按钮。
- [x] 播放按钮播放 `pronunciationText` fallback 链路。

### 9.2 英文句子区

- [x] 英文句子显示为可点击 button。
- [x] 点击英文句子播放句子音频。
- [x] 英文句子按钮包含播放 icon 或清晰 affordance。
- [x] 中文翻译显示在英文句子下方。
- [x] 句子区不自动播放。

### 9.3 Context 区

- [x] 显示 `contextNote`。
- [x] 没有 `contextNote` 时 fallback 到 `detail.useCase`。
- [x] Context 区语言简洁，不抢主标题。

### 9.4 Useful Words 区

- [x] 展示 `learningOverlay.usefulVocabulary`。
- [x] 每个 useful word 显示英文词。
- [x] 每个 useful word 显示中文解释。
- [x] 每个 useful word 英文词可以点击播放。
- [x] 有 example 时显示 example。
- [x] example 可以点击播放。
- [x] 没有 `learningOverlay.usefulVocabulary` 时 fallback 到 `detail.vocabulary`。

### 9.5 Detail Bullets 区

- [x] 展示 `learningOverlay.detailBullets`。
- [x] 没有 `learningOverlay.detailBullets` 时 fallback 到 `detail.detailBullets`。
- [x] 每条 bullet 保持短句。
- [x] bullets 不超过 4 条。

### 9.6 CTA 区

- [x] “进入细节页”按钮保留。
- [x] 只有这个按钮调用 `onDrillHotspot`。
- [x] depth 达到 maxDepth 时按钮 disabled。
- [x] drillBusy 时按钮显示 loading。
- [x] 按钮文案优先使用 `learningOverlay.nextPageTitle`。
- [x] 没有 `learningOverlay.nextPageTitle` 时 fallback 到 `detail.nextPageTitle`。
- [x] 再 fallback 到 hotspot label。

### 9.7 Diagnostics 区

- [x] diagnostics 保留在低优先级区域。
- [x] Mask/BBox/Transition 仍可显示。
- [x] diagnostics 不出现在 hover 预览卡。
- [x] diagnostics 不抢占学习内容主区域。

## 10. Workbench 接入

- [x] `OpenFlipbookWorkbench` 给 `OpenFlipbookDetailPanel` 传 `selectedHotspotId`。
- [x] `OpenFlipbookWorkbench` 给 `OpenFlipbookDetailPanel` 传 `hoveredHotspotId`。
- [x] `OpenFlipbookWorkbench` 给 `OpenFlipbookDetailPanel` 传 `onSelectHotspot={handleSelectHotspot}`。
- [x] `handleSelectHotspot` 只更新 selected/hovered 状态。
- [x] 图片 click 后右侧 list selected 状态同步。
- [x] 图片 hover 后右侧 list hovered 状态同步。
- [x] 右侧 list click 后左侧 selected 状态同步。
- [x] transition 结束后 selectedHotspotId 重置为 null。
- [x] navigate breadcrumb 后 selectedHotspotId 重置为 null。

## 11. 回归保护

- [x] `/layer-demo-showcase` 不传 `interactionStyle="clean"`。
- [x] `/layer-demo-showcase` 仍显示 mask/contour/bbox hover。
- [x] Layer Demo 旧页面仍可点击热点。
- [x] Layer Demo 旧页面双击 drill 行为不被破坏。
- [x] OpenFlipbook clean 模式不影响 transition overlay。
- [x] OpenFlipbook clean 模式不影响 loop video。
- [x] OpenFlipbook clean 模式不影响右侧 drill CTA。

## 12. 可访问性与交互细节

- [x] hotspot button 保留 `aria-label`。
- [x] hover 预览卡里的播放按钮有明确 `aria-label`。
- [x] hover 预览卡里的句子按钮有明确 `aria-label`。
- [x] 右侧 list item 是 button。
- [x] 右侧句子 button 有明确 `aria-label`。
- [x] useful word button 有明确 `aria-label`。
- [x] 键盘 Enter 选中 active hotspot 的逻辑不被破坏。
- [x] focus-visible 样式保留。
- [x] hover 卡不会捕获无关 pointer 导致 hover 抖动。

## 13. 验收 Checklist：左侧画布

- [x] OpenFlipbook 左侧图片默认没有 mask 叠层。
- [x] OpenFlipbook 左侧图片默认没有 contour 轮廓。
- [x] OpenFlipbook 左侧图片默认没有 bbox 框。
- [x] OpenFlipbook 左侧图片默认没有热点文字 label。
- [x] 鼠标移动到可点击对象上时 cursor 变成手。
- [x] 鼠标移动到非热点区域时 cursor 不变成手。
- [x] hover 热点时右上角出现学习预览卡。
- [x] 鼠标离开图片后右上角预览卡消失。
- [x] transition 播放期间不显示 hover 预览卡。

## 14. 验收 Checklist：hover 预览卡

- [x] hover 预览卡显示英文名。
- [x] hover 预览卡显示中文名。
- [x] hover 预览卡显示 category。
- [x] hover 预览卡显示播放按钮。
- [x] hover 预览卡显示英文句子。
- [x] hover 预览卡显示中文翻译。
- [x] hover 预览卡点击播放按钮可以播放单词/短语。
- [x] hover 预览卡点击英文句子可以播放句子。
- [x] hover 预览卡不会自动播放。
- [x] hover 预览卡不会显示 diagnostics。
- [x] hover 预览卡不会显示 mask/bbox 技术信息。

## 15. 验收 Checklist：右侧对象 list

- [x] 右侧对象 list 在当前 node 存在时始终可见。
- [x] list item 显示英文名。
- [x] list item 显示中文名。
- [x] list item 显示 category。
- [x] hover 图片对象时对应 list item 高亮。
- [x] 点击图片对象时对应 list item selected 高亮。
- [x] 点击右侧 list item 时该 item selected 高亮。
- [x] 点击右侧 list item 不进入下一层。
- [x] list item 长文本不撑破布局。

## 16. 验收 Checklist：右侧完整学习卡

- [x] 选中对象后右侧完整学习卡显示英文名。
- [x] 选中对象后右侧完整学习卡显示中文名。
- [x] 选中对象后右侧完整学习卡显示 category。
- [x] 选中对象后右侧完整学习卡显示单词播放按钮。
- [x] 右侧英文句子可以点击播放。
- [x] 右侧英文句子下方显示中文翻译。
- [x] 右侧显示 context note。
- [x] 右侧显示 useful words。
- [x] useful words 的英文词可以点击播放。
- [x] useful words 的 example 可以点击播放。
- [x] 右侧显示 detail bullets。
- [x] 右侧显示“进入细节页”按钮。
- [x] 只有点击“进入细节页”才触发 drill。

## 17. 验收 Checklist：导航与状态同步

- [x] 图片 hover 状态能同步到右侧 list。
- [x] 图片 click 状态能同步到右侧 selected。
- [x] 右侧 list click 状态能同步到 selected。
- [x] selected hotspot 切换后右侧学习卡内容同步切换。
- [x] breadcrumb 返回上一层后 selected 状态重置。
- [x] transition 结束进入下一层后 selected 状态重置。
- [x] drillBusy 时不会重复触发 drill。

## 18. 验收 Checklist：回归

- [x] `/layer-demo-showcase` 仍然显示原有 mask/contour 调试效果。
- [x] `/layer-demo-showcase` 旧 hover 样式不受 OpenFlipbook clean 模式影响。
- [x] OpenFlipbook loop video 仍然可以播放。
- [x] OpenFlipbook transition overlay 仍然可以播放。
- [x] OpenFlipbook transition 结束后仍然定格到 child image。
- [x] OpenFlipbook 右侧 CTA 仍然可以进入下一层。

## 19. 代码完成 Checklist

- [x] audio helper 完成。
- [x] LayerDemoCanvas clean/mask 双模式完成。
- [x] LayerDemoCanvas hover 预览卡完成。
- [x] LayerDemoCanvas clean 模式隐藏轮廓完成。
- [x] LayerDemoCanvas doubleClickToDrill 开关完成。
- [x] OpenFlipbookCanvas 接入 clean 模式完成。
- [x] OpenFlipbookDetailPanel props 扩展完成。
- [x] 右侧对象 list 常驻完成。
- [x] 右侧 list hover/selected 高亮完成。
- [x] 右侧 list click 只选中完成。
- [x] 右侧完整学习卡完成。
- [x] 英文句子点击播放完成。
- [x] useful words 点击播放完成。
- [x] Workbench 状态传递完成。
- [x] `/layer-demo-showcase` 回归保护完成。

## 20. 建议实现顺序

- [x] 第 1 步：新增 `openflipbook-audio.ts`。
- [x] 第 2 步：扩展 `LayerDemoCanvasProps`。
- [x] 第 3 步：实现 `interactionStyle="clean"` 隐藏 mask/轮廓/bbox 视觉层。
- [x] 第 4 步：实现 hover 右上角学习预览卡。
- [x] 第 5 步：实现 hover 卡播放单词和句子。
- [x] 第 6 步：`OpenFlipbookCanvas` 接入 clean 模式。
- [x] 第 7 步：扩展 `OpenFlipbookDetailPanel` props。
- [x] 第 8 步：右侧 list 改为常驻并支持 hover/selected 高亮。
- [x] 第 9 步：右侧 list click 从 drill 改成 select。
- [x] 第 10 步：右侧完整学习卡增加句子点击播放。
- [x] 第 11 步：右侧 useful words 增加点击播放。
- [x] 第 12 步：`OpenFlipbookWorkbench` 传 selected/hovered/onSelect。
- [x] 第 13 步：确认 `/layer-demo-showcase` 仍为 mask 模式。
- [x] 第 14 步：按本 checklist 做代码完成项打勾。
- [x] 第 15 步：按本 checklist 做验收项打勾。

