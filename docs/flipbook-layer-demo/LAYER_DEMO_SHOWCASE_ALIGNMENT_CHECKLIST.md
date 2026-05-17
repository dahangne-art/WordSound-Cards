# Layer Demo 与 Showcase 1:1 交互对齐 Checklist

本文档基于 `LAYER_DEMO_SHOWCASE_ALIGNMENT_PLAN.md`，用于把动态 `/layer-demo` 的交互体验对齐到 `/layer-demo-showcase`。

本文只写两类内容：

- 代码层面：要新增、修改、删除、保留的具体工程项。
- 验收层面：用户在页面上应该看到什么，交互状态应该满足什么。

本文不写最终自动化测试计划，也不要求列出最终浏览器测试步骤。实现完成后，只根据代码完成度和可见产品口径逐项打勾。

## 0. 总完成标准

- [x] `/layer-demo` 保留动态 prompt 输入能力。
- [x] `/layer-demo` 保留当前异步 session/job/polling 流程。
- [x] `/layer-demo` 主 Canvas 使用 `/layer-demo-showcase` 同款 clean 学习交互。
- [x] `/layer-demo` 不再把旧 `LayerDemoFeedbackPanel` 作为主右栏。
- [x] `/layer-demo` 的右侧单词表来自 `LayerDemoCanvas` 内部 `HotspotWordList`。
- [x] `/layer-demo` 的气泡/标签来自 `LayerDemoCanvas` 内部 `HotspotInlineLabels`。
- [x] `/layer-demo` 的单词详情、发音、相关表达、进入细节页按钮来自同一套 Canvas clean UI。
- [x] `/layer-demo` 进入 root/child/navigate 后默认保持干净，不自动选中第一个 hotspot。
- [x] `/layer-demo` 生成 child/transition 时，Canvas 右侧详情按钮能正确显示 busy/disabled 状态。
- [x] `/layer-demo-showcase` 当前静态展示链路不被改坏。
- [x] 不复制 `HotspotWordList`、`HotspotInlineLabels` 或 showcase workbench 的静态数据逻辑。
- [x] 不新增第三方依赖。
- [x] 不改后端生成、autolabel、transition、job store 主流程，除非类型接入必须最小修改。

## 1. 文件范围 Checklist

### 1.1 必改文件

- [x] 修改 `components/layer-demo/layer-demo-workbench.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-canvas.tsx`。

### 1.2 可选改动文件

- [x] `components/layer-demo/layer-demo-feedback-panel.tsx` 默认不需要改。
- [x] 如果需要保留旧调试面板，只允许作为折叠调试区或开发辅助接入。

### 1.3 不应改动文件

- [x] 不修改 `app/layer-demo-showcase/page.tsx`。
- [x] 不修改 `components/layer-demo/layer-demo-showcase-workbench.tsx` 的交互参数。
- [x] 不修改 `public/layer-demo-showcase/**` 静态素材。
- [x] 不把 showcase 的 `prepareShowcaseData` 复制进 `LayerDemoWorkbench`。
- [x] 不修改 `app/api/layer-demo/session/create/route.ts`。
- [x] 不修改 `app/api/layer-demo/drill/route.ts`。
- [x] 不修改 `app/api/layer-demo/task/status/route.ts`。
- [x] 不修改 `src/server/services/layer-demo-async-workflow.ts`。
- [x] 不修改 `src/server/services/layer-demo-job-store.ts`。
- [x] 不修改 `src/server/services/layer-demo-session-service.ts`。

## 2. Canvas 参数对齐 Checklist

### 2.1 `/layer-demo` 启用 showcase 参数

- [x] 在 `LayerDemoWorkbench` 的 `LayerDemoCanvas` 调用中加入 `motionEnabled`。
- [x] 在 `LayerDemoWorkbench` 的 `LayerDemoCanvas` 调用中加入 `clickMode="drill"`。
- [x] 在 `LayerDemoWorkbench` 的 `LayerDemoCanvas` 调用中加入 `interactionStyle="clean"`。
- [x] 在 `LayerDemoWorkbench` 的 `LayerDemoCanvas` 调用中加入 `doubleClickToDrill={false}`。
- [x] 保留 `page={canvasNode}`。
- [x] 保留 `selectedHotspotId={selectedHotspotId}`。
- [x] 保留 `activeTransition={activeTransition}`。
- [x] 保留 `activeTransitionHotspot={activeTransitionHotspot}`。
- [x] 保留 `activeTrackSet={activeTrackSet}`。
- [x] 保留 `hoveredHotspotId={hoveredHotspotId}`。
- [x] 保留 `onSelectHotspot={handleSelectHotspot}`。
- [x] 保留 `onHoverHotspot={setHoveredHotspotId}`。
- [x] 保留 `onDrillHotspot={handleDrillHotspot}`。
- [x] 保留 `onTransitionEnded={finishTransition}`。
- [x] 保留 `onTransitionCancel={cancelTransition}`。

### 2.2 保持 showcase 调用不变

- [x] `LayerDemoShowcaseWorkbench` 仍然传 `motionEnabled`。
- [x] `LayerDemoShowcaseWorkbench` 仍然传 `clickMode="drill"`。
- [x] `LayerDemoShowcaseWorkbench` 仍然传 `interactionStyle="clean"`。
- [x] `LayerDemoShowcaseWorkbench` 仍然传 `doubleClickToDrill={false}`。
- [x] `LayerDemoShowcaseWorkbench` 不新增动态 job busy 依赖。

## 3. 主布局对齐 Checklist

### 3.1 移除旧右栏

- [x] 从 `/layer-demo` 主 Canvas 区域移除 `LayerDemoFeedbackPanel` 渲染。
- [x] 删除 `LayerDemoWorkbench` 中 `LayerDemoFeedbackPanel` import。
- [x] 删除只服务于旧 panel 的 `selectedHotspot` memo。
- [x] 删除旧 panel 对 `depth`、`maxDepth`、`drillBusy`、`onDrillHotspot` 的传参。

### 3.2 Canvas 改为主区域全宽

- [x] 把主 Canvas 区域从 `grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]` 改为单列容器。
- [x] Canvas 容器使用 `min-w-0`，避免内部悬浮列表撑破布局。
- [x] Prompt 输入区保留在 Canvas 上方。
- [x] 面包屑保留在 Canvas 上方。
- [x] 错误提示保留在 Canvas 上方。
- [x] 清空/重置按钮保留。

### 3.3 页面间距对齐

- [x] `/layer-demo` 外层 section 间距调整为接近 showcase 的密度。
- [x] `/layer-demo` 不再因为旧右栏导致 Canvas 显示区域变窄。
- [x] `/layer-demo` 的主视觉第一屏重点落在 Canvas，而不是调试面板。

## 4. `drillBusy` 接入 Checklist

### 4.1 Canvas props 增加 busy

- [x] 在 `LayerDemoCanvasProps` 新增 `drillBusy?: boolean`。
- [x] 在 `LayerDemoCanvas` 参数解构中加入 `drillBusy = false`。
- [x] 新增 prop 不影响不传值的调用方。
- [x] 新增 prop 不改变 `/layer-demo-showcase` 当前行为。

### 4.2 `HotspotWordList` 使用外部 busy

- [x] 找到 Canvas 内部传给 `HotspotWordList` 的 `drillBusy`。
- [x] 把 `drillBusy={Boolean(activeTransition)}` 改为同时考虑外部 busy。
- [x] 最终逻辑为 `drillBusy={drillBusy || Boolean(activeTransition)}` 或等价写法。
- [x] `HotspotWordList` 内的“进入细节页”按钮继续使用 `disabled={drillBusy}`。
- [x] `HotspotWordList` 内的 loading icon 继续受 `drillBusy || detailHotspot.drill?.state === "generating_child"` 控制。

### 4.3 `/layer-demo` 传入动态 busy

- [x] 在 `/layer-demo` 的 `LayerDemoCanvas` 调用中加入 `drillBusy={busy && stage !== "playing_transition"}`。
- [x] `generating_child` 阶段右侧详情按钮应进入 busy。
- [x] `generating_transition` 阶段右侧详情按钮应进入 busy。
- [x] `tracking_transition` 阶段右侧详情按钮应进入 busy。
- [x] `playing_transition` 阶段不依赖外部 drillBusy，而由 `activeTransition` 控制转场状态。

## 5. 默认选中态对齐 Checklist

### 5.1 Root ready 后不自动选中

- [x] 找到 root ready 后的 `setSelectedHotspotId(data.rootNode.hotspots[0]?.id ?? null)`。
- [x] 改为 `setSelectedHotspotId(null)`。
- [x] root 图生成完成后，右侧单词表显示列表状态，而不是直接显示第一个对象详情。

### 5.2 `applySessionNode` 不自动选中

- [x] 找到 `applySessionNode` 中的默认选中逻辑。
- [x] 把 `setSelectedHotspotId(input.node.hotspots[0]?.id ?? null)` 改为 `setSelectedHotspotId(null)`。
- [x] 通过异步 job ready 进入 node 时不默认选中对象。

### 5.3 Transition 完成后不自动选中

- [x] 找到 `finishTransition` 中的默认选中逻辑。
- [x] 把 `setSelectedHotspotId(childNode.hotspots[0]?.id ?? null)` 改为 `setSelectedHotspotId(null)`。
- [x] 转场结束进入 child node 后画面保持干净。

### 5.4 Breadcrumb 导航后不自动选中

- [x] 找到 `navigateNode` 中的默认选中逻辑。
- [x] 把 `setSelectedHotspotId(node.hotspots[0]?.id ?? null)` 改为 `setSelectedHotspotId(null)`。
- [x] 点击面包屑回到任意层后不自动选中对象。

### 5.5 清理 hover/detail 状态

- [x] 进入新 node 时继续清空 `hoveredHotspotId`。
- [x] transition 完成后继续清空 `hoveredHotspotId`。
- [x] breadcrumb 导航后继续清空 `hoveredHotspotId`。
- [x] reset/clear 后继续清空 `selectedHotspotId`。
- [x] reset/clear 后继续清空 `hoveredHotspotId`。

## 6. 调试信息处理 Checklist

### 6.1 旧反馈面板处理

- [x] `LayerDemoFeedbackPanel` 不再出现在 `/layer-demo` 主视觉右侧。
- [x] `LayerDemoFeedbackPanel` 文件不删除，保留未来 debug 使用可能。
- [x] 不把 `LayerDemoFeedbackPanel` 的学习展示逻辑复制到新位置。

### 6.2 底部 diagnostics 处理

- [x] 底部 `currentNode` diagnostics 卡可以暂时保留。
- [x] 如果处理 diagnostics，则改成 `details` 折叠区。
- [x] 折叠区 summary 文案为 `调试信息` 或同类明确文案。
- [x] diagnostics 默认不抢占主体验。
- [x] diagnostics 仍能看到 Node、Depth、Hotspots、Masks、Transition、Track、Warnings。

## 7. 交互能力接入 Checklist

### 7.1 右侧单词表

- [x] `/layer-demo` 通过 `interactionStyle="clean"` 显示 `HotspotWordList`。
- [x] 不新增第二套右侧单词表组件。
- [x] 单词表显示当前 page 的全部 hotspots。
- [x] 单词表 item 能显示英文名。
- [x] 单词表 item 能显示中文名或兜底中文信息。
- [x] hover 图中对象时，单词表对应 item 能高亮。
- [x] 点击单词表 item 能进入详情。
- [x] 点击 Canvas 中对象能进入同一套详情。

### 7.2 气泡/标签

- [x] `/layer-demo` 默认显示 Canvas clean 模式的标签。
- [x] 标注模式按钮在 `/layer-demo` 中可见。
- [x] 标注模式包含关闭/标签/详情或现有等价选项。
- [x] 标签来自 `HotspotInlineLabels`。
- [x] 不在 Workbench 外层另写气泡/标签覆盖层。

### 7.3 详情卡

- [x] 点击对象后右侧列表展开为对象详情。
- [x] 详情卡显示英文名。
- [x] 详情卡显示中文名。
- [x] 详情卡显示音标时不破坏布局。
- [x] 详情卡显示英文句子。
- [x] 详情卡显示中文翻译。
- [x] 详情卡显示 detail title/summary。
- [x] 详情卡显示相关表达。
- [x] 详情卡底部显示“进入细节页”按钮。

### 7.4 音频

- [x] 单词播放按钮继续调用 `playOpenFlipbookAudio`。
- [x] 句子播放按钮继续调用 `playOpenFlipbookAudio`。
- [x] 相关表达播放按钮继续调用 `playOpenFlipbookAudio`。
- [x] 不新增新的发音接口。
- [x] 不做 hover 自动播放。
- [x] 空文本不触发播放。

### 7.5 进入细节页

- [x] 详情卡的“进入细节页”按钮调用 `onDrillHotspot(detailHotspot)`。
- [x] `/layer-demo` 的 `onDrillHotspot` 仍指向 `handleDrillHotspot`。
- [x] `handleDrillHotspot` 仍然调用动态 `/api/layer-demo/drill`。
- [x] 不从 `/layer-demo` 读取 showcase 静态 transition summary。
- [x] 不从 `/layer-demo` 读取 showcase 静态 detail frame summary。

### 7.6 Motion loop

- [x] `/layer-demo` Canvas 传 `motionEnabled`。
- [x] 动态 node 没有 `loopVideoUrl` 时仍正常显示 image。
- [x] 如果动态 node 未来有 `loopVideoUrl`，Canvas 可直接显示 loop video。
- [x] 不为了 motion loop 改后端数据结构。

### 7.7 转场播放

- [x] `/layer-demo` 继续传 `activeTransition`。
- [x] `/layer-demo` 继续传 `activeTransitionHotspot`。
- [x] `/layer-demo` 继续传 `activeTrackSet`。
- [x] `/layer-demo` 继续传 `onTransitionEnded`。
- [x] `/layer-demo` 继续传 `onTransitionCancel`。
- [x] activeTransition 时单词表不遮挡转场。
- [x] transition 完成后进入 child node。

## 8. 数据兼容 Checklist

### 8.1 Hotspot 字段兜底

- [x] clean UI 继续使用现有 `hotspotDisplay` 或等价兜底。
- [x] `label` 缺失时不导致页面崩溃。
- [x] `zhLabel` 缺失时不导致页面崩溃。
- [x] `sentence` 缺失时不导致页面崩溃。
- [x] `translation` 缺失时不导致页面崩溃。
- [x] `detail` 缺失时不导致页面崩溃。
- [x] `detail.vocabulary` 为空时不导致页面崩溃。

### 8.2 动态数据不硬编码

- [x] 不在 UI 中硬编码“新概念英语”。
- [x] 不在 UI 中硬编码“机场值机”。
- [x] 不在 UI 中硬编码 showcase 的 `security tray`。
- [x] 不在 `/layer-demo` 中写死任何 showcase hotspot id。
- [x] 不在 `/layer-demo` 中写死任何 showcase transition id。

## 9. 产品验收 Checklist

### 9.1 `/layer-demo` 初始状态

- [x] 页面顶部仍能看到 prompt 输入框。
- [x] 页面顶部仍能看到生成按钮。
- [x] 页面顶部仍能看到清空/重置按钮。
- [x] 未生成时不会显示旧右侧反馈面板。
- [x] 未生成时页面文案不再强调旧的“点击反馈面板”。

### 9.2 `/layer-demo` 生成完成后的主体验

- [x] 主图显示区域是全宽主视觉。
- [x] 主图右侧内部出现悬浮单词列表入口。
- [x] 主图内部出现标注模式控制。
- [x] 默认画面是 clean 风格，不显示旧 mask 调试视觉。
- [x] 不再看到旧的 360px 外部反馈面板。
- [x] 单词列表不会把页面主布局挤成两栏。

### 9.3 图片对象交互

- [x] 鼠标移动到可点击对象时 cursor 是可点击状态。
- [x] 点击图片对象后打开对象详情。
- [x] 点击图片对象后右侧单词列表对应对象进入选中/详情状态。
- [x] 点击右侧单词项后打开同一对象详情。
- [x] 返回列表按钮可回到单词列表。

### 9.4 单词详情内容

- [x] 详情里能看到英文名称。
- [x] 详情里能看到中文名称。
- [x] 详情里能看到英文句子。
- [x] 详情里能看到中文翻译。
- [x] 详情里能看到相关表达。
- [x] 详情里能看到“进入细节页”按钮。
- [x] 详情里的播放按钮不会因为布局变化被遮挡。

### 9.5 进入细节状态

- [x] 点击“进入细节页”后按钮进入 loading 或禁用状态。
- [x] child 生成过程中不会再次触发重复 drill。
- [x] transition 生成过程中不会再次触发重复 drill。
- [x] tracking 过程中不会再次触发重复 drill。
- [x] 转场播放时单词列表不遮挡视频。
- [x] 转场结束进入 child 后不自动选中第一个对象。

### 9.6 面包屑和重置

- [x] 面包屑仍能显示当前层级。
- [x] 点击面包屑后进入对应 node。
- [x] 点击面包屑后不自动选中第一个对象。
- [x] 点击清空/重置后清空当前 session 相关状态。
- [x] 清空/重置后不残留 activeTransition。
- [x] 清空/重置后不残留 hovered hotspot。

### 9.7 `/layer-demo-showcase` 保持基准

- [x] `/layer-demo-showcase` 仍使用 clean Canvas。
- [x] `/layer-demo-showcase` 仍显示右侧单词列表。
- [x] `/layer-demo-showcase` 仍显示标签/气泡。
- [x] `/layer-demo-showcase` 仍能进入静态 child/detail。
- [x] `/layer-demo-showcase` 仍不出现旧 `LayerDemoFeedbackPanel`。

## 10. 非目标 Checklist

- [x] 本轮不重新设计 `LayerDemoCanvas` 的整体视觉。
- [x] 本轮不拆分 `HotspotWordList` 到新文件。
- [x] 本轮不拆分 `HotspotInlineLabels` 到新文件。
- [x] 本轮不重写 click hit-test。
- [x] 本轮不重写 prompt framework。
- [x] 本轮不重写 async job workflow。
- [x] 本轮不新增移动端 bottom sheet。
- [x] 本轮不新增单独的 debug route。
- [x] 本轮不新增第三方 UI 库。
- [x] 本轮不改图片生成模型。
- [x] 本轮不改 autolabel 模型。
- [x] 本轮不改 transition provider。

## 11. 推荐执行顺序 Checklist

### 11.1 第一批：快速主体验对齐

- [x] 修改 `/layer-demo` 的 `LayerDemoCanvas` 参数为 showcase clean 参数。
- [x] 移除 `/layer-demo` 主右栏 `LayerDemoFeedbackPanel`。
- [x] 主 Canvas 改成全宽容器。
- [x] 删除旧 panel import 和旧 panel 专用 memo。

### 11.2 第二批：动态状态补齐

- [x] 给 `LayerDemoCanvas` 增加 `drillBusy` prop。
- [x] `HotspotWordList` 使用外部 busy。
- [x] `/layer-demo` 传入 `busy && stage !== "playing_transition"`。

### 11.3 第三批：行为细节 1:1

- [x] root ready 后不默认选中 hotspot。
- [x] `applySessionNode` 后不默认选中 hotspot。
- [x] `finishTransition` 后不默认选中 hotspot。
- [x] `navigateNode` 后不默认选中 hotspot。

### 11.4 第四批：调试信息降噪

- [x] 底部 diagnostics 保留但不抢主体验。
- [x] 如有改动，改为默认折叠。
- [x] 不删除 diagnostics 数据。

## 12. 完成后文档状态

- [x] 实现完成后，把本 checklist 中真实完成的代码项改为 `[x]`。
- [x] 实现完成后，把本 checklist 中真实满足的验收项改为 `[x]`。
- [x] 没有实现的项保持 `[ ]`，不为了看起来完成而打勾。
- [x] 如果实现中改变了范围，在 `LAYER_DEMO_SHOWCASE_ALIGNMENT_PLAN.md` 或本文档补充说明。

