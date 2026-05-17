# Layer Demo 手机端旋转学习态重构 Checklist

本文档基于：

```text
docs/flipbook-layer-demo/LAYER_DEMO_MOBILE_ROTATED_STUDY_SURFACE_PLAN.md
```

本 checklist 只覆盖代码实现层面和产品验收层面，不写最终自动化测试命令，不写“已测试通过”之类的最终测试结论。

后续实现时，只有实际完成对应代码或完成对应人工/浏览器验收后，才把 `[ ]` 改成 `[x]`。

---

## 1. 范围确认

### 1.1 本次必须解决

- [x] 手机端进入 `/layer-demo/study` 时，单词列表默认关闭。
- [x] 手机端关闭单词列表后，不再显示右下角 `本页单词 · 6` pill。
- [x] 手机端重新打开单词列表，只通过右上角列表按钮完成。
- [x] 手机端默认模式下，词表打开后不能被顶部标题栏盖住。
- [x] 手机端默认模式下，词表关闭按钮始终可见可点。
- [x] 手机端旋转模式不再只旋转图片/视频。
- [x] 手机端旋转模式下，标题栏跟着旋转。
- [x] 手机端旋转模式下，右上角控制按钮跟着旋转。
- [x] 手机端旋转模式下，图片/视频和气泡标签跟着同一个 surface 旋转。
- [x] 手机端旋转模式下，单词列表打开后也跟着旋转。
- [x] 手机端旋转模式下，单词列表不被标题栏盖住。
- [x] 手机端旋转模式下，单词列表关闭按钮始终可见可点。
- [x] 手机端气泡标签使用独立尺寸，不再沿用桌面大气泡。
- [x] 手机端长词标签做 compact，不溢出屏幕。
- [x] 分享/showcase 场景中，已生成的细节页允许访客直接进入。
- [x] 分享/showcase 场景中，未生成的细节页提示 `暂未生成，请联系所有者生成`。
- [x] 访客未生成详情时不跳登录。
- [x] owner 未生成详情时保留 `生成细节图 · 8积分`。
- [x] owner 有 child node 但无 transition 时保留 `生成转场视频 · 50积分`。

### 1.2 本次不做

- [x] 不新增第三方依赖。
- [x] 不重做 drill API。
- [x] 不重做 transition API。
- [x] 不改积分实际扣费逻辑。
- [x] 不改 `/audio-card` 页面。
- [x] 不破坏桌面端右侧词表默认打开体验。
- [x] 不让页面重新依赖 body scroll。
- [x] 不继续给媒体层叠局部 rotate 补丁。
- [x] 不把标题、控制条、词表分别单独 rotate。
- [x] 不在旋转模式同时渲染普通竖屏 header 和 rotated header。
- [x] 不在旋转模式同时渲染普通竖屏 word list 和 rotated word list。
- [x] 不在没有 share token 数据结构的前提下强行实现真实 session 公开分享。

---

## 2. 文件和组件准备

### 2.1 现有文件需要修改

- [x] 修改 `components/layer-demo/layer-demo-study-page.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-study-image.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-study-word-list.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-study-utils.ts`。

### 2.2 推荐新增文件

- [x] 新增 `components/layer-demo/layer-demo-study-controls.tsx`。
- [x] 新增 `components/layer-demo/layer-demo-study-chrome.tsx`。
- [x] 新增 `components/layer-demo/layer-demo-mobile-rotated-surface.tsx`。
- [x] 新增 `components/layer-demo/use-layer-demo-study-viewport.ts`。

### 2.3 可能需要后续扩展的文件

- [x] 如果本轮只处理 showcase/share-like 页面，不修改 `app/layer-demo/study/page.tsx` 的 owner route 逻辑。
- [x] 如果后续明确要做真实 session 分享，再单独设计 `shareToken` 或 `shareId`。
- [x] 如果后续做真实 session 分享，再单独修改 `src/server/services/layer-demo-session-service.ts`。
- [x] 如果后续做真实 session 分享，再单独修改 `src/server/services/layer-demo-auth-service.ts`。
- [x] 如果后续做真实 session 分享，再单独扩展 `types/layer-demo.ts`。

---

## 3. Viewport 状态

### 3.1 新增 viewport hook

- [x] 新增 `useLayerDemoStudyViewport()`。
- [x] hook 返回 viewport 宽度。
- [x] hook 返回 viewport 高度。
- [x] hook 返回 `ready` 状态。
- [x] hook 返回 `isMobile`。
- [x] hook 返回 `isLandscape`。
- [x] hook 初始渲染不访问不存在的 `window`。
- [x] hook 在 resize 时更新宽高。
- [x] hook 在 orientation change 后更新宽高。
- [x] hook 清理 resize/orientation listener。

### 3.2 viewport 判断口径

- [x] `isMobile` 使用 `width < 768` 或等价项目内断点。
- [x] `isLandscape` 使用 `width > height`。
- [x] 真实 safe area 继续交给 CSS `env(safe-area-inset-bottom)`。
- [x] 不新增读取 safe-area 的 JS hack。

---

## 4. 手机默认词表关闭

### 4.1 `wordListOpen` 默认值

- [x] `LayerDemoStudyPage` 不再固定 `useState(true)`。
- [x] 手机端 viewport ready 后默认 `wordListOpen = false`。
- [x] 桌面端 viewport ready 后默认 `wordListOpen = true`。
- [x] 用户手动打开/关闭词表后，不因普通 resize 抖动重置用户选择。
- [x] 切换 node 时重置词表默认状态。
- [x] 手机切换 node 后默认词表关闭。
- [x] 桌面切换 node 后默认词表打开。

### 4.2 用户手动切换标记

- [x] 增加 `userToggledWordListRef` 或等价状态。
- [x] 用户点击列表按钮时标记用户已手动切换。
- [x] 用户点击词表关闭按钮时标记用户已手动切换。
- [x] `navigateToNode()` 时重置用户切换标记。
- [x] 退出/进入旋转模式时不错误覆盖用户刚刚点击的状态。

### 4.3 删除右下角 pill

- [x] 删除 `wordListOpen ? ... : <button>本页单词 · ...</button>` 的关闭态 pill。
- [x] 关闭词表后不渲染任何右下角补充入口。
- [x] 右上角列表按钮成为唯一重新打开入口。
- [x] 旋转模式下也不渲染右下角 pill。
- [x] 桌面端关闭词表后也不出现右下角 pill，除非另有桌面专用设计。

---

## 5. StudyControls 抽出

### 5.1 控制条职责迁移

- [x] 从 `LayerDemoStudyImage` 中移出 `data-layer-demo-study-controls` 控制条。
- [x] 新建 `LayerDemoStudyControls` 组件。
- [x] 控制条支持显示视频 badge。
- [x] 控制条支持 `隐藏` 模式。
- [x] 控制条支持 `标签` 模式。
- [x] 控制条支持 `详解` 模式。
- [x] 控制条支持打开/关闭单词列表按钮。
- [x] 控制条支持进入/恢复旋转按钮。
- [x] 控制条按钮保留 accessible label/title。
- [x] 控制条保留触控 pointer 兜底。
- [x] 控制条 pointer 兜底不导致正常 click 双触发。

### 5.2 `annotationMode` 状态上移

- [x] `annotationMode` 从 `LayerDemoStudyImage` 上移到 `LayerDemoStudyPage`。
- [x] `LayerDemoStudyControls` 通过 props 接收当前 `annotationMode`。
- [x] `LayerDemoStudyControls` 通过 callback 修改 `annotationMode`。
- [x] `LayerDemoStudyImage` 只消费 `annotationMode`。
- [x] `LayerDemoStudyImage` 不再自己保存标注模式状态。
- [x] 切换 node 时标注模式保持当前用户选择，或按产品约定重置为 `labels`。

### 5.3 控制条布局

- [x] 默认手机模式控制条位于标题栏下方或媒体上方，不改变页面高度。
- [x] 默认手机模式控制条不遮挡返回按钮。
- [x] 默认手机模式控制条不遮挡标题文字。
- [x] 默认手机模式控制条支持窄屏换行或压缩。
- [x] 桌面模式控制条仍位于媒体舞台右上角。
- [x] 桌面模式控制条不被右侧词表遮挡。
- [x] 旋转模式控制条由 rotated surface 定位。

---

## 6. StudyChrome 抽出

### 6.1 标题栏职责迁移

- [x] 新建 `LayerDemoStudyChrome` 组件。
- [x] 标题栏包含返回按钮。
- [x] 标题栏包含当前 node 标题。
- [x] 标题栏包含层级和单词数量。
- [x] 标题栏支持 active word 播放按钮或生成中状态。
- [x] 标题栏支持 `default` variant。
- [x] 标题栏支持 `rotated` variant。
- [x] 标题栏不直接依赖 router，返回行为通过 props callback 注入。

### 6.2 默认模式标题栏

- [x] 默认手机模式标题栏固定在顶部。
- [x] 默认手机模式标题栏不参与撑高页面。
- [x] 默认手机模式标题栏不遮挡词表关闭按钮。
- [x] 默认手机模式标题栏长标题 truncate。
- [x] 默认手机模式标题栏在 360px 宽度下文字不溢出。

### 6.3 旋转模式标题栏

- [x] 旋转模式标题栏渲染在 rotated surface 内。
- [x] 旋转模式不渲染普通竖屏标题栏。
- [x] 旋转模式标题栏方向和图片/视频一致。
- [x] 旋转模式标题栏不遮挡 rotated word list。
- [x] 旋转模式标题栏不遮挡 rotated controls。

---

## 7. LayerDemoStudyImage 职责收敛

### 7.1 保留职责

- [x] `LayerDemoStudyImage` 只负责媒体和热点层。
- [x] `LayerDemoStudyImage` 继续显示静态图片。
- [x] `LayerDemoStudyImage` 继续显示 loop video。
- [x] loop video 继续使用 `muted`。
- [x] loop video 继续使用 `playsInline`。
- [x] loop video 继续使用 `autoPlay`。
- [x] loop video 继续使用 `loop`。
- [x] loop video 加载失败时回退静态图片。
- [x] 图片/视频继续使用 `contain`。
- [x] 热点点击区域继续跟随媒体框。
- [x] 气泡标签继续跟随媒体框。
- [x] 双击放大继续只使用 transform。

### 7.2 移除职责

- [x] `LayerDemoStudyImage` 不再渲染顶部控制条。
- [x] `LayerDemoStudyImage` 不再管理 `annotationMode` state。
- [x] `LayerDemoStudyImage` 不再根据 `rotatedStudyView` 自己旋转媒体框。
- [x] 旋转模式下，旋转交给 `LayerDemoMobileRotatedSurface`。

### 7.3 新 props

- [x] `LayerDemoStudyImage` 接收 `annotationMode`。
- [x] `LayerDemoStudyImage` 接收 `labelDensity`。
- [x] `LayerDemoStudyImage` 接收 `stageVariant` 或等价 variant。
- [x] `LayerDemoStudyImage` 接收 `activeHotspotId`。
- [x] `LayerDemoStudyImage` 接收 `activeDrillHotspotId`。
- [x] `LayerDemoStudyImage` 接收 hotspot click callback。
- [x] `LayerDemoStudyImage` 不需要知道 word list 是否打开，除非布局仍需要给桌面右侧让位。

---

## 8. Rotated Surface 实现

### 8.1 新建组件

- [x] 新建 `LayerDemoMobileRotatedSurface`。
- [x] 组件只在手机端 `rotatedStudyView === true` 时使用。
- [x] 组件接收 viewport 宽高。
- [x] 组件接收 node 数据。
- [x] 组件接收标题栏所需数据。
- [x] 组件接收控制条所需数据。
- [x] 组件接收词表所需数据。
- [x] 组件接收所有交互 callback。

### 8.2 surface 尺寸算法

- [x] 真实 viewport width 映射为 logical surface height。
- [x] 真实 viewport height 映射为 logical surface width。
- [x] surface 宽度使用 viewport height。
- [x] surface 高度使用 viewport width。
- [x] surface 使用 `position:absolute`。
- [x] surface 以真实 viewport 中心为基准定位。
- [x] surface 使用 `rotate(90deg)` 或等价 transform。
- [x] transform origin 使用中心点。
- [x] surface 不导致 document 横向滚动。
- [x] surface 不导致 document 纵向滚动。

### 8.3 surface 内部布局

- [x] surface 内部按逻辑横屏布局。
- [x] surface 内部有 rotated chrome。
- [x] surface 内部有 rotated controls。
- [x] surface 内部有媒体舞台。
- [x] surface 内部有热点/标签层。
- [x] surface 内部按需渲染 rotated word list。
- [x] surface 内部不渲染右下角 pill。
- [x] surface 内部媒体可完整展示。
- [x] surface 内部 controls 不盖住 chrome。
- [x] surface 内部 word list 不盖住 chrome。

### 8.4 旋转模式进入/退出

- [x] 点击旋转按钮进入 rotated surface。
- [x] 进入 rotated surface 时关闭词表。
- [x] 进入 rotated surface 时收起当前展开详情。
- [x] 进入 rotated surface 时清除双击放大状态或避免继承异常缩放。
- [x] 点击恢复方向退出 rotated surface。
- [x] 退出 rotated surface 后回到默认手机布局。
- [x] 退出 rotated surface 后不出现右下角 pill。
- [x] 退出 rotated surface 后词表保持关闭，除非产品约定恢复之前状态。

---

## 9. Rotated Word List

### 9.1 渲染位置

- [x] 旋转模式词表渲染在 `LayerDemoMobileRotatedSurface` 内。
- [x] 旋转模式词表不使用 `LayerDemoStudyPage` 外层普通绝对定位。
- [x] 旋转模式词表作为逻辑横屏右侧 drawer。
- [x] 旋转模式词表 `top` 在标题栏下方。
- [x] 旋转模式词表 `right` 和 `bottom` 留出边距。
- [x] 旋转模式词表宽度受控。
- [x] 旋转模式词表高度受控。

### 9.2 行为

- [x] 旋转模式点击列表按钮打开词表。
- [x] 旋转模式再次点击列表按钮关闭词表。
- [x] 旋转模式点击词表 header 关闭按钮关闭词表。
- [x] 旋转模式词表内部可以滚动。
- [x] 旋转模式详情展开后只滚动词表内部。
- [x] 旋转模式词表关闭后媒体仍保持旋转 surface。

### 9.3 视觉

- [x] 旋转模式词表方向与图片/视频一致。
- [x] 旋转模式词表不被标题栏盖住。
- [x] 旋转模式词表不被控制条盖住。
- [x] 旋转模式词表关闭按钮方向正确。
- [x] 旋转模式词表关闭按钮可见。
- [x] 旋转模式词表行高适配逻辑横屏高度。
- [x] 旋转模式词表没有过大的空白底部。

---

## 10. 默认手机词表

### 10.1 默认模式打开词表

- [x] 默认手机模式点击右上角列表按钮打开词表。
- [x] 默认手机模式词表打开后不被标题栏盖住。
- [x] 默认手机模式词表关闭按钮可见。
- [x] 默认手机模式词表关闭按钮可点。
- [x] 默认手机模式词表内部可滚动。
- [x] 默认手机模式详情展开后只滚动词表内部。
- [x] 默认手机模式点击右上角列表按钮可关闭词表。
- [x] 默认手机模式点击词表 header 关闭按钮可关闭词表。

### 10.2 默认模式词表尺寸

- [x] 默认手机词表高度不超过可用视口。
- [x] 默认手机词表底部支持 safe-area。
- [x] 默认手机词表不触发 body scroll。
- [x] 默认手机词表不触发横向滚动。
- [x] 默认手机词表圆角和阴影保持轻量。
- [x] 默认手机词表不遮住顶部标题栏。

---

## 11. 手机气泡标签

### 11.1 label density 类型

- [x] 新增 `StudyLabelDensity` 类型。
- [x] 支持 `desktop`。
- [x] 支持 `mobile`。
- [x] 支持 `mobile-rotated`。
- [x] 默认手机模式使用 `mobile`。
- [x] 手机旋转模式使用 `mobile-rotated`。
- [x] 桌面模式使用 `desktop`。

### 11.2 标签尺寸

- [x] desktop 标签尺寸保持现有可读性。
- [x] mobile 标签字号缩小到约 `10px`。
- [x] mobile 标签横向 padding 小于桌面。
- [x] mobile 标签高度小于桌面。
- [x] mobile 标签 max-width 小于桌面。
- [x] mobile 标签图标尺寸小于或等于桌面。
- [x] mobile-rotated 标签使用独立 max-width。
- [x] `detail` 模式在手机端仍不撑出大气泡。

### 11.3 长词 compact

- [x] 新增 compact label 文案函数。
- [x] `security check sign` 在手机端不完整撑开超宽气泡。
- [x] `security tray` 在手机端不溢出。
- [x] `water bottle` 在手机端保持可读。
- [x] compact 优先按单词切分。
- [x] compact fallback 使用省略号。
- [x] desktop 不强制使用 compact。

### 11.4 碰撞算法参数化

- [x] `labelCollisionScore()` 支持传入 placement options。
- [x] `clampLabelPlacement()` 支持传入 edge options。
- [x] desktop 使用原有或接近原有参数。
- [x] mobile 使用更严格 `minDx`。
- [x] mobile 使用更严格 `minDy`。
- [x] mobile 使用更保守边界 clamp。
- [x] mobile-rotated 使用适合横屏逻辑画布的参数。
- [x] 标签不再半截跑到屏幕外。
- [x] 标签不大面积覆盖主要物体。

### 11.5 热点点击区域

- [x] 缩小气泡不缩小真实热点点击区域。
- [x] 点击透明热点仍可播放发音。
- [x] 点击气泡仍可播放发音。
- [x] `隐藏` 模式仍保留热点点击区域。

---

## 12. 分享/访客详情权限

### 12.1 Drill access state

- [x] 新增 `DrillAccessState` 或等价类型。
- [x] 支持 `ready`。
- [x] 支持 `owner-can-generate`。
- [x] 支持 `visitor-missing`。
- [x] 支持 `busy`。
- [x] 新增 `getLayerDemoHotspotDrillAccessState()` 或等价函数。
- [x] access state 计算不散落在 JSX 中。

### 12.2 已生成 child node

- [x] 已有 `hotspot.drill.childNodeId` 且 session 中存在 child node 时，状态为 `ready`。
- [x] `ready` 状态按钮文案为 `查看细节页`。
- [x] `ready` 状态按钮可点击。
- [x] 点击 `查看细节页` 直接 `navigateToNode(childNodeId)`。
- [x] showcase 未登录状态下也允许进入已生成 child node。
- [x] 分享访客状态下也允许进入已生成 child node。

### 12.3 owner 可生成

- [x] owner 未生成 child node 时，状态为 `owner-can-generate`。
- [x] owner 可生成按钮文案保留 `生成细节图 · 8积分`。
- [x] owner 点击后走现有 drill 任务创建。
- [x] owner 生成中显示 busy 状态。
- [x] owner 生成失败显示错误提示。

### 12.4 visitor 未生成

- [x] visitor 未生成 child node 时，状态为 `visitor-missing`。
- [x] visitor 文案显示 `暂未生成，请联系所有者生成`。
- [x] visitor 未生成按钮不触发登录跳转。
- [x] visitor 未生成按钮不触发 drill API。
- [x] visitor 未生成点击后可以显示同样提示。
- [x] showcase 未生成时不再显示 `登录后生成自己的细节页`。
- [x] visitor 不看到 `生成细节图 · 8积分`。

### 12.5 转场视频权限

- [x] 已有 transition 时显示 `转场视频已准备`。
- [x] owner 有 child node 但无 transition 时显示 `生成转场视频 · 50积分`。
- [x] owner 点击后走现有 transition regenerate。
- [x] visitor 无 transition 时不显示可扣费生成入口。
- [x] visitor 无 transition 时可显示 `转场视频暂未生成` 或隐藏入口。
- [x] showcase visitor 不触发登录生成转场视频。

---

## 13. 路由和 session 边界

### 13.1 showcase 当前能力

- [x] `/layer-demo/study?sample=security-tray&nodeId=...` 继续允许未登录打开。
- [x] showcase root node 继续可打开。
- [x] showcase 已存在 child node 继续可打开。
- [x] showcase 不允许访客生成新 child node。
- [x] showcase 不允许访客生成新 transition。

### 13.2 真实 session 当前能力

- [x] `/layer-demo/study?sessionId=...&nodeId=...` 继续保持 owner 权限要求。
- [x] 本轮不误称真实 session 已支持公开分享。
- [x] 真实 session 分享 token 不在本轮隐式新增。
- [x] 如果遇到真实 session 非 owner 访问，仍按现有 route 行为处理。

### 13.3 后续真实分享预留

- [x] 文案和 util 命名不阻碍后续 `shareToken` 接入。
- [x] visitor/owner 语义不要硬编码为 `isShowcase`。
- [x] access state 支持未来传入 `canGenerate` 或 `canEdit`。
- [x] 词表组件不直接假设 showcase 等于 visitor。

---

## 14. 错误提示和文案

### 14.1 错误提示

- [x] visitor 未生成 child node 时错误提示为 `这个细节页暂未生成，请联系所有者生成。` 或等价文案。
- [x] visitor 未生成 transition 时提示为 `转场视频暂未生成。` 或等价文案。
- [x] 错误提示不挤压布局。
- [x] 错误提示在默认手机模式不遮挡词表关闭按钮。
- [x] 错误提示在旋转模式中有合理位置，或仍保持顶部浮层但不影响主要控制。

### 14.2 按钮文案

- [x] 已生成 child node 使用 `查看细节页`。
- [x] owner 未生成 child node 使用 `生成细节图 · 8积分`。
- [x] visitor 未生成 child node 使用 `暂未生成，请联系所有者生成`。
- [x] 已生成 transition 使用 `转场视频已准备`。
- [x] owner 未生成 transition 使用 `生成转场视频 · 50积分`。
- [x] visitor 未生成 transition 不出现扣费式文案。

---

## 15. 桌面端不回退

### 15.1 桌面布局

- [x] 桌面端词表仍默认打开。
- [x] 桌面端词表仍在右侧。
- [x] 桌面端图片/视频仍完整 contain 展示。
- [x] 桌面端右侧词表不遮挡媒体主体。
- [x] 桌面端控制条仍在媒体区域右上方。
- [x] 桌面端标题栏不被控制条遮挡。

### 15.2 桌面功能

- [x] 桌面端点击气泡仍播放发音。
- [x] 桌面端点击词表行仍播放发音。
- [x] 桌面端展开详情仍可用。
- [x] 桌面端查看/生成细节页逻辑仍可用。
- [x] 桌面端 `生成细节图 · 8积分` 仍只对可生成用户显示。
- [x] 桌面端 `生成转场视频 · 50积分` 仍只对可生成用户显示。

---

## 16. 手机默认态验收

### 16.1 首屏

- [x] 手机打开目标 study URL 后，首屏没有底部单词列表。
- [x] 手机打开目标 study URL 后，右下角没有 `本页单词 · 6`。
- [x] 手机首屏显示标题栏。
- [x] 手机首屏显示视频 badge。
- [x] 手机首屏显示隐藏/标签/详解控制。
- [x] 手机首屏显示列表按钮。
- [x] 手机首屏显示旋转按钮。
- [x] 手机首屏图片/视频完整展示。
- [x] 手机首屏页面本身不能上下拉。
- [x] 手机首屏页面本身不能左右拉。

### 16.2 打开词表

- [x] 手机默认态点击列表按钮后词表打开。
- [x] 词表打开后标题栏仍可见。
- [x] 词表打开后关闭按钮可见。
- [x] 词表打开后关闭按钮可点击。
- [x] 词表打开后内部列表可滚动。
- [x] 词表打开后页面本身不滚动。
- [x] 词表打开后展开详情不撑开页面。
- [x] 词表打开后点击列表按钮可关闭词表。
- [x] 词表打开后点击 header 关闭按钮可关闭词表。

---

## 17. 手机旋转态验收

### 17.1 进入旋转

- [x] 手机默认态点击旋转按钮后进入旋转模式。
- [x] 进入旋转模式后没有普通竖屏标题栏。
- [x] 进入旋转模式后没有普通竖屏控制条。
- [x] 进入旋转模式后没有右下角 pill。
- [x] 进入旋转模式后标题栏方向与图片一致。
- [x] 进入旋转模式后控制条方向与图片一致。
- [x] 进入旋转模式后气泡方向与图片一致。
- [x] 进入旋转模式后页面本身不滚动。

### 17.2 旋转媒体

- [x] 旋转模式图片/视频完整展示。
- [x] 旋转模式不强行裁剪图片/视频。
- [x] 旋转模式允许必要留白。
- [x] 旋转模式气泡不大面积遮挡主体。
- [x] 旋转模式气泡不溢出 logical surface。
- [x] 旋转模式点击气泡仍可播放发音。
- [x] 旋转模式隐藏/标签/详解仍可切换。

### 17.3 旋转词表

- [x] 旋转模式点击列表按钮后词表打开。
- [x] 旋转模式词表方向与图片一致。
- [x] 旋转模式词表不被标题盖住。
- [x] 旋转模式词表不被控制条盖住。
- [x] 旋转模式词表关闭按钮可见。
- [x] 旋转模式词表关闭按钮可点。
- [x] 旋转模式词表内部可滚动。
- [x] 旋转模式详情展开后只滚动词表内部。
- [x] 旋转模式关闭词表后仍停留在旋转模式。

### 17.4 退出旋转

- [x] 旋转模式点击恢复按钮后退出旋转模式。
- [x] 退出旋转模式后回到默认手机布局。
- [x] 退出旋转模式后不出现右下角 pill。
- [x] 退出旋转模式后图片/视频仍完整展示。
- [x] 退出旋转模式后列表按钮仍可用。

---

## 18. 手机气泡验收

### 18.1 默认手机气泡

- [x] 默认手机气泡明显小于桌面气泡。
- [x] 默认手机气泡文字可读。
- [x] 默认手机气泡图标可读。
- [x] 默认手机气泡不会覆盖大面积主体。
- [x] 默认手机 `security check sign` 不溢出屏幕。
- [x] 默认手机 `security tray` 不溢出屏幕。
- [x] 默认手机 `water bottle` 可读。
- [x] 默认手机 `suitcase` 可读。
- [x] 默认手机 `laptop` 可读。
- [x] 默认手机 `shoes` 可读。

### 18.2 旋转手机气泡

- [x] 旋转手机气泡明显小于当前旧版旋转气泡。
- [x] 旋转手机气泡方向正确。
- [x] 旋转手机气泡不溢出 surface。
- [x] 旋转手机气泡不盖住标题栏。
- [x] 旋转手机气泡不盖住控制条。
- [x] 旋转手机气泡不盖住词表关闭按钮。

### 18.3 桌面气泡

- [x] 桌面气泡大小不被 mobile density 误伤。
- [x] 桌面长词仍可读。
- [x] 桌面标签避让仍可用。

---

## 19. 分享详情验收

### 19.1 已生成详情

- [x] showcase 中已有 child node 的 hotspot 显示 `查看细节页`。
- [x] 未登录 showcase 用户点击 `查看细节页` 可进入 child node。
- [x] 已生成 child node 不显示 `登录后生成自己的细节页`。
- [x] 已生成 child node 不显示 `暂未生成，请联系所有者生成`。
- [x] 已生成 child node 不触发 drill API。

### 19.2 未生成详情

- [x] showcase/visitor 未生成 child node 显示 `暂未生成，请联系所有者生成`。
- [x] showcase/visitor 点击未生成项不跳登录。
- [x] showcase/visitor 点击未生成项不触发 drill API。
- [x] showcase/visitor 点击未生成项可显示提示。
- [x] showcase/visitor 不看到 `生成细节图 · 8积分`。

### 19.3 owner 生成

- [x] owner 未生成 child node 仍显示 `生成细节图 · 8积分`。
- [x] owner 点击后仍创建 drill job。
- [x] owner drill job 生成中仍显示 loading。
- [x] owner drill job 完成后仍跳转 child node。

### 19.4 transition

- [x] 已有 transition 显示 `转场视频已准备`。
- [x] owner 可生成 transition 时显示 `生成转场视频 · 50积分`。
- [x] visitor 不看到可扣费生成 transition 按钮。
- [x] visitor 未生成 transition 不跳登录。

---

## 20. 代码质量收尾

### 20.1 类型和接口

- [x] 新增组件 props 有明确 TypeScript 类型。
- [x] `AnnotationMode` 类型可在 controls/image/surface 间复用。
- [x] `StudyLabelDensity` 类型可在 image/hotspot layer 中复用。
- [x] `DrillAccessState` 类型可在 utils/page/word list 间复用。
- [x] 不使用 `any` 绕过关键 props。
- [x] 不把权限判断硬编码散落在 JSX 多处。

### 20.2 结构和可维护性

- [x] `LayerDemoStudyPage` 保持负责状态和数据流。
- [x] `LayerDemoStudyControls` 只负责控制条展示和按钮事件。
- [x] `LayerDemoStudyChrome` 只负责标题栏。
- [x] `LayerDemoStudyImage` 只负责媒体和热点。
- [x] `LayerDemoMobileRotatedSurface` 只负责手机旋转布局。
- [x] `LayerDemoStudyWordList` 不直接知道 router。
- [x] 生成和导航行为仍由 page 层注入。

### 20.3 样式边界

- [x] mobile 样式通过 variant/density 控制。
- [x] desktop 样式通过 variant/density 保持。
- [x] rotated surface 样式不污染默认模式。
- [x] 默认模式词表样式不污染 rotated surface。
- [x] 不新增全局 CSS 去硬覆盖这些组件。

---

## 21. 完成定义

### 21.1 代码层面完成

- [x] 相关新增组件已落地。
- [x] 现有组件职责已收敛。
- [x] 手机默认词表关闭逻辑已落地。
- [x] 右下角 pill 已删除。
- [x] rotated surface 已落地。
- [x] rotated word list 已落地。
- [x] mobile label density 已落地。
- [x] drill access state 已落地。
- [x] 分享/访客详情文案和行为已落地。
- [x] 桌面端默认布局未被移除。

### 21.2 产品验收层面完成

- [x] 手机默认态能优先看图片/视频。
- [x] 手机默认态不被词表占半屏。
- [x] 手机默认态没有多余右下角入口。
- [x] 手机默认态词表按需打开且能关闭。
- [x] 手机旋转态整个学习界面方向一致。
- [x] 手机旋转态词表方向一致且能关闭。
- [x] 手机气泡尺寸适合手机。
- [x] 已生成详情访客能看。
- [x] 未生成详情访客知道联系所有者。
- [x] 只有 owner 看到扣费生成入口。
