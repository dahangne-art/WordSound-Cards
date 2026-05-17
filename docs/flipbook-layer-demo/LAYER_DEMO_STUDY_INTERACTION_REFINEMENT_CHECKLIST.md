# Layer Demo Study 交互细化 Checklist

本文档基于：

```text
docs/flipbook-layer-demo/LAYER_DEMO_STUDY_INTERACTION_REFINEMENT_PLAN.md
```

本 checklist 只覆盖代码实现层面和产品验收层面。

不包含最终自动化测试命令，不写“测试已通过”这类结论。后续实现时，只有实际完成对应代码或完成对应验收后，才把 `[ ]` 改成 `[x]`。

---

## 1. 范围确认

### 1.1 本次必须解决

- [x] 手机旋转横屏态中，标题栏不再用强白色大胶囊长期遮挡图片主体。
- [x] 手机旋转横屏态中，控制按钮不再形成一整条强白色控件墙。
- [x] 手机旋转横屏态中，标题栏和控制条使用更轻量的半透明 HUD 风格。
- [x] `隐藏 / 标签 / 详解` 不再同时展开成 3 个按钮。
- [x] 标注模式改成 1 个按钮循环切换。
- [x] 标注模式按钮能按顺序切换 `标签 -> 详解 -> 隐藏 -> 标签`，或按代码约定的等价顺序。
- [x] `标签` 模式下点击图片物品直接进入详情页，而不是打开词表解释。
- [x] `隐藏` 模式下点击图片物品直接进入详情页，而不是打开词表解释。
- [x] `详解` 模式下点击图片物品打开词表并展开该词解释。
- [x] 手机 study 页点击已生成 child 且有 ready transition video 时，先渲染转场视频。
- [x] 转场视频结束后再进入对应详情页。
- [x] 转场视频可取消，取消后停留在当前页。
- [x] 手机旋转横屏态进入详情页后继续保持旋转横屏态。
- [x] 手机旋转横屏态进入详情页后词表默认关闭。
- [x] 竖屏态进入详情页后保持竖屏态。
- [x] 未生成详情页的访客仍提示 `暂未生成，请联系所有者生成`。
- [x] 未生成详情页的访客不跳登录。
- [x] owner 未生成详情页时仍保留现有生成逻辑。
- [x] 桌面端不被手机 rotated HUD 改动破坏。

### 1.2 本次不做

- [x] 不重写 `/layer-demo/study` 页面整体架构。
- [x] 不推翻上一轮 rotated surface。
- [x] 不重做 `LayerDemoStudyImage` 的媒体 contain 算法。
- [x] 不把业务跳转逻辑塞进 `LayerDemoStudyImage`。
- [x] 不新增第三方依赖。
- [x] 不重写 drill API。
- [x] 不重写 transition API。
- [x] 不改积分扣费逻辑。
- [x] 不新增真实 session 公开分享 token。
- [x] 不修改 `/audio-card` 页面。
- [x] 不恢复右下角 `本页单词 · N` pill。
- [x] 不让手机页面重新依赖 body scroll。
- [x] 不让 rotated mode 同时存在普通竖屏 header 和 rotated header。
- [x] 不让 rotated mode 同时存在普通竖屏 word list 和 rotated word list。

---

## 2. 文件准备

### 2.1 必须修改的文件

- [x] 修改 `components/layer-demo/layer-demo-study-page.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-study-controls.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-mobile-rotated-surface.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-study-chrome.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-transition-overlay.tsx`。

### 2.2 可能修改的文件

- [x] 按需要修改 `components/layer-demo/layer-demo-study-utils.ts`。
- [x] 按需要修改 `components/layer-demo/layer-demo-study-word-list.tsx`。
- [x] 按需要修改 `components/layer-demo/layer-demo-study-image.tsx`，但只允许做 props/类型适配，不放入业务跳转逻辑。

### 2.3 参考但不照搬的文件

- [x] 阅读 `components/layer-demo/layer-demo-workbench.tsx` 中已有 transition 播放逻辑。
- [x] 阅读 `components/layer-demo/layer-demo-showcase-workbench.tsx` 中 showcase transition 逻辑。
- [x] 只复用必要思路，不把 workbench 的 stage 状态整套搬进 study page。

---

## 3. 标注模式按钮改造

### 3.1 删除三按钮展开

- [x] `LayerDemoStudyControls` 不再渲染 `隐藏 / 标签 / 详解` 三个并排按钮。
- [x] 删除或停止使用 `ANNOTATION_MODE_OPTIONS.map(...)` 作为直接渲染方式。
- [x] 不再让三个模式按钮同时占用 rotated surface 的横向/纵向空间。

### 3.2 新增单按钮模式

- [x] `LayerDemoStudyControls` 渲染一个标注模式按钮。
- [x] 标注模式按钮显示当前模式文案。
- [x] 标注模式按钮显示当前模式图标。
- [x] 当前模式为 `labels` 时，按钮显示 `标签`。
- [x] 当前模式为 `detail` 时，按钮显示 `详解`。
- [x] 当前模式为 `off` 时，按钮显示 `隐藏`。
- [x] 点击标注模式按钮后切换到下一个模式。
- [x] 模式循环顺序稳定且可读。
- [x] 模式循环逻辑不散落在多个 JSX 分支里。

### 3.3 模式循环函数

- [x] 新增 `getNextLayerDemoStudyAnnotationMode()` 或等价函数。
- [x] 函数输入类型为 `LayerDemoStudyAnnotationMode`。
- [x] 函数输出类型为 `LayerDemoStudyAnnotationMode`。
- [x] `labels` 能切到 `detail`。
- [x] `detail` 能切到 `off`。
- [x] `off` 能切回 `labels`。
- [x] 循环函数可被 controls 调用。
- [x] 如果放在 utils 中，需要导出类型安全。
- [x] 如果暂时放在 controls 中，不影响其他组件引用。

### 3.4 可访问性文案

- [x] 标注模式按钮有 `aria-label`。
- [x] 标注模式按钮有 `title`。
- [x] `aria-label` 表达当前状态和点击后的结果。
- [x] `title` 表达当前状态和点击后的结果。
- [x] 按钮不依赖纯颜色表达当前状态。
- [x] 图标和文字都能说明当前模式。

### 3.5 触控兜底

- [x] 保留 `onPointerDown` 触控兜底逻辑。
- [x] 保留 click 防双触发逻辑。
- [x] 标注模式按钮触控不会一次跳过两个模式。
- [x] 鼠标点击不会被 pointer fallback 吃掉。

---

## 4. Rotated HUD 视觉减负

### 4.1 StudyChrome 半透明化

- [x] `LayerDemoStudyChrome` 的 `rotated` variant 使用半透明背景。
- [x] `rotated` variant 不再使用接近实心的 `bg-white/90`。
- [x] `rotated` variant 的边框透明度降低。
- [x] `rotated` variant 的阴影降低或取消。
- [x] `rotated` variant 继续保留返回按钮。
- [x] `rotated` variant 继续显示标题。
- [x] `rotated` variant 继续显示层级/单词数量，或在空间不足时保留最小必要信息。
- [x] `rotated` variant 不遮挡词表关闭按钮。
- [x] `rotated` variant 不遮挡 controls。

### 4.2 StudyControls 半透明化

- [x] `LayerDemoStudyControls` 的 `rotated` variant 使用半透明背景。
- [x] `rotated` variant 控制按钮背景不再是强白色大块。
- [x] `rotated` variant 使用轻量 backdrop blur。
- [x] `rotated` variant 按钮阴影降低或取消。
- [x] `rotated` variant 按钮尺寸小于默认桌面按钮。
- [x] `rotated` variant 仍保持可点击尺寸。
- [x] `rotated` variant 不形成连续的白色控制墙。
- [x] `rotated` variant 不遮挡图片主要主体。

### 4.3 视频 badge 减负

- [x] rotated 模式的视频 badge 缩小。
- [x] rotated 模式的视频 badge 可以保留 `视频` 文案。
- [x] rotated 模式的视频 badge 也可以只显示蓝点和 title，但需要保持可理解。
- [x] 视频 badge 不再占据 controls 主要宽度。
- [x] 视频 badge 不影响模式按钮、词表按钮、旋转按钮点击。

### 4.4 Rotated controls 位置

- [x] `LayerDemoMobileRotatedSurface` 中 controls 不再紧贴 chrome 形成连续遮挡。
- [x] rotated controls 可以移动到 logical surface 的 bottom-right。
- [x] rotated controls 位置与 chrome 分离。
- [x] rotated controls 不遮挡标题。
- [x] rotated controls 不遮挡 rotated word list。
- [x] rotated controls 不遮挡词表关闭按钮。
- [x] rotated controls 在 390x844 手机视口下仍全部可见。
- [x] rotated controls 在更窄手机视口下仍不溢出。

### 4.5 Rotated word list 兼容

- [x] 打开 rotated word list 后，controls 仍可见或至少不会盖住关闭按钮。
- [x] 打开 rotated word list 后，chrome 不盖住词表顶部。
- [x] 打开 rotated word list 后，词表方向仍与图片一致。
- [x] 关闭 rotated word list 后，媒体区域仍保持 rotated surface。

---

## 5. 图片点击语义分流

### 5.1 保持 Image 组件纯展示

- [x] `LayerDemoStudyImage` 继续只接收 `onHotspotClick`。
- [x] `LayerDemoStudyImage` 不判断是否进入详情。
- [x] `LayerDemoStudyImage` 不判断是否打开词表。
- [x] `LayerDemoStudyImage` 不读取 router。
- [x] `LayerDemoStudyImage` 不调用 drill API。
- [x] `LayerDemoStudyImage` 不处理 transition overlay。

### 5.2 拆分解释点击逻辑

- [x] 在 `LayerDemoStudyPage` 中新增 `handleExplainHotspot()` 或等价函数。
- [x] `handleExplainHotspot()` 设置 `activeHotspotId`。
- [x] `handleExplainHotspot()` 设置 `expandedHotspotId`。
- [x] `handleExplainHotspot()` 清空 error。
- [x] `handleExplainHotspot()` 播放当前单词发音。
- [x] `handleExplainHotspot()` 定位词表对应行。
- [x] 手机端 `detail` 模式下，`handleExplainHotspot()` 会打开词表。
- [x] 桌面端 `detail` 模式下，`handleExplainHotspot()` 会打开右侧词表。

### 5.3 拆分进入详情逻辑

- [x] 在 `LayerDemoStudyPage` 中新增 `handleEnterHotspotDetail()` 或等价函数。
- [x] `handleEnterHotspotDetail()` 设置 `activeHotspotId`。
- [x] `handleEnterHotspotDetail()` 收起 `expandedHotspotId`。
- [x] `handleEnterHotspotDetail()` 清空 error。
- [x] `handleEnterHotspotDetail()` 可以播放当前单词发音，或按产品决定不播放。
- [x] `handleEnterHotspotDetail()` 调用 `handleDrillHotspot()`。
- [x] `handleEnterHotspotDetail()` 传入 `preferTransition: true`。
- [x] `handleEnterHotspotDetail()` 传入当前 `rotatedStudyView` 作为 preserve 依据。

### 5.4 `handleHotspotClick()` 分流

- [x] `handleHotspotClick()` 读取当前 `annotationMode`。
- [x] `annotationMode === "detail"` 时调用解释逻辑。
- [x] `annotationMode === "labels"` 时调用进入详情逻辑。
- [x] `annotationMode === "off"` 时调用进入详情逻辑。
- [x] `labels/off` 模式下不会自动打开词表解释。
- [x] `detail` 模式下不会直接进入详情页。
- [x] 分流逻辑对普通竖屏和 rotated surface 同时生效。
- [x] 分流逻辑对点击透明热点和点击气泡标签同时生效。

### 5.5 词表点击保持原语义

- [x] 点击词表行仍只播放发音。
- [x] 点击词表展开按钮仍展开/收起详情。
- [x] 点击词表中的 `查看细节页` 仍进入详情。
- [x] 词表中的 `查看细节页` 也能触发 transition overlay。
- [x] 词表中的 `暂未生成，请联系所有者生成` 不触发生成 API。
- [x] 词表中的 owner 生成按钮仍触发现有 drill 任务。

---

## 6. `handleDrillHotspot` 选项化

### 6.1 新增 options 类型

- [x] 新增 `DrillHotspotOptions` 或等价类型。
- [x] options 支持 `preserveRotatedView?: boolean`。
- [x] options 支持 `preferTransition?: boolean`。
- [x] `handleDrillHotspot()` 参数兼容原有调用。
- [x] 未传 options 时不破坏现有词表按钮行为。

### 6.2 child 已存在路径

- [x] `handleDrillHotspot()` 继续优先判断 child node 是否已存在。
- [x] child 已存在且 `preferTransition` 为 true 时尝试播放 transition。
- [x] child 已存在且 transition 不可用时直接 `navigateToNode()`。
- [x] child 已存在时不触发 drill API。
- [x] child 已存在时不显示 owner 生成文案。
- [x] child 已存在时 showcase 访客可进入。

### 6.3 child 未存在路径

- [x] child 未存在且 drill busy 时保持 busy 保护。
- [x] child 未存在且 active drill 存在时保持互斥保护。
- [x] child 未存在且 showcase/visitor 时显示联系所有者提示。
- [x] child 未存在且 showcase/visitor 时不跳登录。
- [x] child 未存在且 showcase/visitor 时不触发 drill API。
- [x] child 未存在且 owner 时保留现有 drill API 创建逻辑。
- [x] owner 生成失败继续显示错误提示。
- [x] owner 生成中继续显示 busy 状态。

### 6.4 生成完成后的导航

- [x] API 立即返回 child 时，导航支持 preserve rotated。
- [x] polling 返回 child 时，导航支持 preserve rotated。
- [x] 生成完成后进入 child 时，手机 rotated 状态按当前链路保留。
- [x] 生成完成后进入 child 时，手机词表关闭。
- [x] 生成完成后进入 child 时，桌面词表默认打开。

---

## 7. Study transition overlay 接入

### 7.1 新增 active transition state

- [x] 在 `LayerDemoStudyPage` 新增 active transition 状态。
- [x] active transition 状态包含 `transitionId`。
- [x] active transition 状态包含 `sourceHotspotId`。
- [x] active transition 状态包含 `nextNodeId`。
- [x] active transition 状态包含 `nextSession`。
- [x] active transition 状态包含 `preserveRotatedView`。
- [x] active transition 状态使用一个对象，避免多个 state 不同步。
- [x] active transition 为空时不渲染 overlay。

### 7.2 查找 transition

- [x] 从 `hotspot.drill?.transitionId` 查找 transition。
- [x] 从 `nextSession.transitions` 或当前 `sessionState.transitions` 查找 transition。
- [x] transition 必须 `status === "ready"`。
- [x] transition 必须存在 `videoUrl` 才播放视频 overlay。
- [x] transition 不 ready 时直接进入 child。
- [x] transition 没有 videoUrl 时直接进入 child，或走 fallback 动画。
- [x] 不因为 transition 缺失阻断已生成 child 的进入。

### 7.3 启动 transition

- [x] 新增 `maybePlayTransitionToNode()` 或等价函数。
- [x] 函数接收 hotspot。
- [x] 函数接收 next node id。
- [x] 函数接收 next session。
- [x] 函数接收 preserve rotated 参数。
- [x] transition 可播放时写入 active transition state。
- [x] transition 可播放时关闭词表。
- [x] transition 可播放时收起展开详情。
- [x] transition 可播放时不立即 `router.push()`。
- [x] transition 不可播放时返回 false。

### 7.4 渲染 overlay

- [x] `LayerDemoStudyPage` 引入 `LayerDemoTransitionOverlay`。
- [x] active transition 存在时渲染 overlay。
- [x] overlay 的 `transition` 指向 active transition。
- [x] overlay 的 `sourceHotspot` 指向当前 node 上的 source hotspot。
- [x] overlay 的 `selectedHotspotId` 使用 source hotspot id。
- [x] overlay 的 `onEnded` 指向 finish 函数。
- [x] overlay 的 `onCancel` 指向 cancel 函数。
- [x] overlay 的 hover/select 回调提供安全 no-op 或合理行为。
- [x] overlay 在普通竖屏下覆盖整个 study 页面。
- [x] overlay 在 rotated mode 下也能覆盖当前画面。
- [x] overlay 层级高于 chrome、controls、word list。

### 7.5 结束 transition

- [x] 新增 `finishStudyTransition()` 或等价函数。
- [x] finish 时读取 active transition 的 next node。
- [x] finish 时清空 active transition state。
- [x] finish 后调用 `navigateToNode()`。
- [x] finish 后保留 active transition 中记录的 rotated 状态。
- [x] finish 后不会重复导航。
- [x] finish 后不会保留旧 active hotspot。
- [x] finish 后不会保留旧 expanded hotspot。

### 7.6 取消 transition

- [x] 新增 `cancelStudyTransition()` 或等价函数。
- [x] cancel 时清空 active transition state。
- [x] cancel 后留在当前 node。
- [x] cancel 后不进入 child node。
- [x] cancel 后用户仍可继续点击当前页。
- [x] cancel 后词表状态按启动 transition 前或当前产品约定处理。

### 7.7 transition overlay 样式扩展

- [x] `LayerDemoTransitionOverlay` 支持更高 z-index，或默认 z-index 提高。
- [x] overlay 不被 rotated controls 盖住。
- [x] overlay 不被 rotated word list 盖住。
- [x] overlay close button 可见可点。
- [x] overlay 的视频可以按 contain 显示，避免拉伸。
- [x] 如果新增 `fit` prop，默认值不破坏 workbench。
- [x] 如果新增 `className` prop，默认值不破坏 workbench。
- [x] study 页可传入适合手机的 overlay 样式。

### 7.8 rotated overlay 方向

- [x] 明确 rotated mode 下 overlay 方向策略。
- [x] 如果使用普通 overlay，确认不会完全不可用。
- [x] 如果使用 rotated overlay shell，复用 viewport 宽高算法。
- [x] rotated overlay shell 的 width 使用 viewport height。
- [x] rotated overlay shell 的 height 使用 viewport width。
- [x] rotated overlay shell 使用 center rotate。
- [x] rotated overlay shell 不导致 body scroll。
- [x] rotated overlay shell 的视频完整 contain。

---

## 8. `navigateToNode` 旋转状态继承

### 8.1 新增导航 options

- [x] `navigateToNode()` 支持第三个 options 参数。
- [x] options 支持 `preserveRotatedView?: boolean`。
- [x] 未传 options 时保持安全默认。
- [x] TypeScript 类型明确。
- [x] 所有调用点都能通过类型检查。

### 8.2 手机 rotated preserve

- [x] 手机端且 `preserveRotatedView === true` 时，进入 child 后 `rotatedStudyView` 仍为 true。
- [x] 手机端且 `preserveRotatedView !== true` 时，进入 child 后不强制 rotated。
- [x] 桌面端永远不进入 rotated surface。
- [x] 直接 URL 打开 child 时不默认 rotated。
- [x] 从 rotated 图片点击进入 child 时 preserve rotated。
- [x] 从 rotated 词表 `查看细节页` 进入 child 时 preserve rotated。
- [x] 从 transition overlay 结束进入 child 时 preserve rotated。

### 8.3 进入新 node 的 UI 状态

- [x] 进入新 node 后清空 `activeHotspotId`。
- [x] 进入新 node 后清空 `expandedHotspotId`。
- [x] 进入新 node 后清空 error。
- [x] 进入新 node 后清空 active transition state。
- [x] 手机进入新 node 后词表关闭。
- [x] 桌面进入新 node 后词表默认打开。
- [x] annotationMode 保持用户当前选择。
- [x] rotated preserve 时 controls 继续跟着旋转。

### 8.4 showcase URL 保持公开路径

- [x] showcase 下导航继续使用 `sample=security-tray&nodeId=...`。
- [x] showcase 下进入 child 不切到 owner-only `sessionId` URL。
- [x] showcase 下刷新 child URL 仍可访问。
- [x] 真实 session owner 路径继续使用 `sessionId`。

---

## 9. 词表和详解模式联动

### 9.1 detail 模式打开词表

- [x] 手机 detail 模式点击图片物品会打开词表。
- [x] 手机 detail 模式点击图片物品会展开对应词项。
- [x] 手机 detail 模式点击图片物品会滚动到对应词项。
- [x] rotated detail 模式点击图片物品会打开 rotated word list。
- [x] rotated detail 模式点击图片物品会展开对应词项。
- [x] rotated detail 模式打开词表后关闭按钮可见。
- [x] rotated detail 模式词表方向与图片一致。

### 9.2 labels/off 模式不打开词表

- [x] labels 模式点击图片物品不打开词表解释。
- [x] off 模式点击图片物品不打开词表解释。
- [x] labels 模式点击图片物品不设置 expanded detail 面板。
- [x] off 模式点击图片物品不设置 expanded detail 面板。
- [x] labels/off 模式点击未生成 child 时显示错误提示，而不是打开词表。

### 9.3 词表按钮仍可手动打开

- [x] 任意模式下，用户仍可点击词表按钮打开词表。
- [x] 任意模式下，用户仍可点击词表关闭按钮关闭词表。
- [x] 词表打开后不会改变 annotationMode。
- [x] annotationMode 改变后不会强行关闭用户手动打开的词表，除非产品明确要求。

---

## 10. 手机旋转态验收

### 10.1 旋转遮挡

- [x] 手机进入 rotated surface 后，标题栏半透明。
- [x] 手机进入 rotated surface 后，controls 半透明。
- [x] 手机进入 rotated surface 后，不再出现三按钮模式控件。
- [x] 手机进入 rotated surface 后，不再出现连续强白色控件墙。
- [x] 手机进入 rotated surface 后，图片主要主体可见。
- [x] 手机进入 rotated surface 后，安全检查牌附近不被大标题完全盖住。
- [x] 手机进入 rotated surface 后，安检机附近不被大控件完全盖住。
- [x] 手机进入 rotated surface 后，返回按钮仍可点。
- [x] 手机进入 rotated surface 后，恢复方向按钮仍可点。

### 10.2 rotated controls

- [x] rotated controls 中有视频状态。
- [x] rotated controls 中有单个标注模式按钮。
- [x] rotated controls 中有词表按钮。
- [x] rotated controls 中有恢复方向按钮。
- [x] rotated controls 不溢出 viewport。
- [x] rotated controls 不触发横向滚动。
- [x] rotated controls 不触发纵向滚动。

### 10.3 rotated mode switching

- [x] rotated 中点击模式按钮可切到 `detail`。
- [x] rotated 中点击模式按钮可切到 `off`。
- [x] rotated 中点击模式按钮可切回 `labels`。
- [x] rotated 中 `labels` 模式显示标签。
- [x] rotated 中 `off` 模式隐藏标签但热点仍可点。
- [x] rotated 中 `detail` 模式显示详解标签。

---

## 11. 手机点击详情验收

### 11.1 labels 模式

- [x] 手机 labels 模式点击 `suitcase` 进入详情流程。
- [x] 手机 labels 模式点击 `security tray` 进入详情流程。
- [x] 手机 labels 模式点击物品不会打开词表解释。
- [x] 手机 labels 模式已有 transition 时先出现 overlay。
- [x] 手机 labels 模式 transition 结束后进入 child。
- [x] 手机 labels 模式没有 transition 时直接进入 child。

### 11.2 off 模式

- [x] 手机 off 模式标签不可见。
- [x] 手机 off 模式透明热点仍可点击。
- [x] 手机 off 模式点击物品进入详情流程。
- [x] 手机 off 模式点击物品不会打开词表解释。
- [x] 手机 off 模式未生成 child 时提示联系所有者。

### 11.3 detail 模式

- [x] 手机 detail 模式点击 `suitcase` 打开词表解释。
- [x] 手机 detail 模式点击 `security tray` 打开词表解释。
- [x] 手机 detail 模式不会直接进入 child。
- [x] 手机 detail 模式词表展开项正确。
- [x] 手机 detail 模式仍可通过词表按钮 `查看细节页` 进入 child。

---

## 12. 转场视频验收

### 12.1 已生成 transition

- [x] 点击已有 transition 的 root hotspot 会显示 overlay。
- [x] overlay 中存在视频元素或 fallback 动画元素。
- [x] overlay 显示 `正在进入细节页` 或等价状态文案。
- [x] overlay 不被标题栏遮挡。
- [x] overlay 不被 controls 遮挡。
- [x] overlay 不被词表遮挡。
- [x] overlay 结束后进入对应 child。
- [x] overlay 结束后 URL 指向 child node。

### 12.2 取消 transition

- [x] overlay 取消按钮可见。
- [x] overlay 取消按钮可点。
- [x] 点击取消后 overlay 消失。
- [x] 点击取消后不进入 child。
- [x] 点击取消后停留当前 node。
- [x] 点击取消后页面仍可继续交互。

### 12.3 rotated transition

- [x] rotated mode 下点击已有 transition 的 hotspot 会显示 overlay。
- [x] rotated mode 下 overlay 不被 rotated controls 盖住。
- [x] rotated mode 下 overlay 视频不拉伸变形。
- [x] rotated mode 下 overlay 结束后进入 child。
- [x] rotated mode 下 overlay 结束后仍保持 rotated surface。
- [x] rotated mode 下 overlay 取消后仍保持当前 rotated page。

### 12.4 无 transition

- [x] child 已存在但 transition 不存在时直接进入 child。
- [x] child 已存在但 transition 未 ready 时直接进入 child，或按产品定义 fallback。
- [x] child 已存在但 transition 无 videoUrl 时不阻断进入。
- [x] transition 异常不会导致无法进入已生成详情页。

---

## 13. 访客和 owner 权限验收

### 13.1 showcase 已生成详情

- [x] showcase root 中已有 child 的 hotspot 显示 `查看细节页`。
- [x] showcase root 中已有 child 的 hotspot 不显示 `生成细节图 · 8积分`。
- [x] showcase root 中已有 child 的 hotspot 不显示登录提示。
- [x] 未登录 showcase 用户可进入已生成 child。
- [x] 进入 child 后 URL 保持 `sample=security-tray`。

### 13.2 showcase 未生成详情

- [x] showcase child 页中未生成下一层的词项显示 `暂未生成，请联系所有者生成`。
- [x] 点击未生成项不跳登录。
- [x] 点击未生成项不触发 drill API。
- [x] 点击未生成项显示错误提示。
- [x] 错误提示不遮挡主要关闭按钮。

### 13.3 owner 生成入口

- [x] owner 未生成 child 时仍显示 `生成细节图 · 8积分`。
- [x] owner 已生成 child 时显示 `查看细节页`。
- [x] owner 有 child 但无 transition 时仍显示 `生成转场视频 · 50积分`。
- [x] owner 生成转场视频仍走现有 API。
- [x] owner 生成 child 仍走现有 API。
- [x] 本轮不改实际扣费逻辑。

---

## 14. 桌面端回归验收

### 14.1 桌面布局

- [x] 桌面端词表仍默认打开。
- [x] 桌面端词表仍在右侧。
- [x] 桌面端图片/视频仍完整 contain。
- [x] 桌面端 controls 不被手机 rotated 样式污染。
- [x] 桌面端 chrome 不被手机 rotated 样式污染。
- [x] 桌面端不出现 rotated surface。
- [x] 桌面端不出现右下角 `本页单词 · N` pill。
- [x] 桌面端页面不依赖 body scroll。

### 14.2 桌面交互

- [x] 桌面端标注模式按钮可循环切换。
- [x] 桌面端 labels/off 模式点击图片物品按新语义进入详情。
- [x] 桌面端 detail 模式点击图片物品打开右侧词表解释。
- [x] 桌面端词表行点击仍播放发音。
- [x] 桌面端词表展开仍可用。
- [x] 桌面端 `查看细节页` 仍可进入 child。
- [x] 桌面端 transition overlay 不被右侧词表盖住。

---

## 15. 文案和错误提示

### 15.1 模式按钮文案

- [x] 当前 labels 模式按钮显示 `标签`。
- [x] 当前 detail 模式按钮显示 `详解`。
- [x] 当前 off 模式按钮显示 `隐藏`。
- [x] 模式按钮文案不溢出按钮。
- [x] 模式按钮在 rotated 状态下仍可读。

### 15.2 transition 文案

- [x] transition overlay 有进入中提示。
- [x] transition overlay 取消按钮 aria-label 为 `停止转场` 或等价文案。
- [x] transition 失败 fallback 不显示技术错误给普通用户。

### 15.3 未生成文案

- [x] visitor 未生成 child 的按钮文案为 `暂未生成，请联系所有者生成`。
- [x] visitor 未生成 child 的错误提示为 `这个细节页暂未生成，请联系所有者生成。` 或等价文案。
- [x] visitor 未生成 transition 的提示为 `转场视频暂未生成。` 或等价文案。
- [x] visitor 不看到扣费式生成文案。

---

## 16. 代码质量收口

### 16.1 类型

- [x] 新增 props 都有明确 TypeScript 类型。
- [x] 新增 state 都有明确 TypeScript 类型。
- [x] `ActiveStudyTransition` 或等价类型不使用 `any`。
- [x] `DrillHotspotOptions` 或等价类型不使用 `any`。
- [x] `NavigateToNodeOptions` 或等价类型不使用 `any`。
- [x] transition overlay 新 props 不破坏既有调用。
- [x] controls 新模式按钮不破坏既有 props。

### 16.2 状态边界

- [x] `LayerDemoStudyPage` 继续负责业务状态流。
- [x] `LayerDemoStudyControls` 只负责按钮展示和点击回调。
- [x] `LayerDemoStudyChrome` 只负责标题 HUD。
- [x] `LayerDemoStudyImage` 只负责媒体和热点。
- [x] `LayerDemoMobileRotatedSurface` 只负责 rotated 布局。
- [x] `LayerDemoTransitionOverlay` 只负责播放/展示转场。
- [x] 路由跳转仍集中在 page 层。

### 16.3 样式边界

- [x] rotated HUD 样式通过 `variant` 控制。
- [x] 默认竖屏样式不被 rotated HUD 污染。
- [x] 桌面样式不被 mobile HUD 污染。
- [x] transition overlay 样式不引入全局 CSS hack。
- [x] 不新增不必要的全局 CSS。

### 16.4 兼容性

- [x] workbench 使用 `LayerDemoTransitionOverlay` 的地方不被破坏。
- [x] showcase workbench 的 transition 逻辑不被改坏。
- [x] `/layer-demo/study` route 不被改成 owner-only。
- [x] 现有 showcase 数据读取逻辑不被破坏。
- [x] 现有 pronunciation 音频逻辑不被破坏。

---

## 17. 完成定义

### 17.1 代码层面完成

- [x] 单按钮标注模式已落地。
- [x] rotated HUD 半透明减负已落地。
- [x] 图片点击按 annotationMode 分流已落地。
- [x] detail 模式点击图片打开词表解释已落地。
- [x] labels/off 模式点击图片进入详情已落地。
- [x] study page transition overlay 已接入。
- [x] transition 结束后导航已落地。
- [x] transition 取消停留当前页已落地。
- [x] rotated state preserve 已落地。
- [x] showcase URL preserve 已保持。
- [x] 未生成访客提示未回退。
- [x] owner 生成入口未回退。
- [x] 桌面右侧词表默认打开未回退。

### 17.2 产品验收层面完成

- [x] 手机旋转态不再被强白色控件大面积遮挡。
- [x] 手机旋转态控件看起来像轻量 HUD。
- [x] 用户只需要点一个按钮就能切换标注模式。
- [x] 用户在标签/隐藏模式下点图能快速进入详情。
- [x] 用户在详解模式下点图能看词表解释。
- [x] 用户能看到已生成转场视频，而不是直接跳页。
- [x] 用户从横屏进入下一层后仍保持横屏。
- [x] 用户遇到未生成详情时知道联系所有者。
- [x] 桌面用户原有学习体验没有明显退化。
