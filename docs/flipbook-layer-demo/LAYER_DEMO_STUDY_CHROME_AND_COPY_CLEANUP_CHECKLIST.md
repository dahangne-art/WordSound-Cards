# Layer Demo Study Chrome 与文案清理 Checklist

本文档基于用户最新反馈整理：

```text
1. 详情页不能返回上一层，左上角返回逻辑不对。
2. 顶部应该像浏览器地址栏，不要显示笨重的返回、标题、第几层、几个单词。
3. 页面里的“视频”badge 不要显示。
4. 转场动画中的提示文案不要显示。
5. 侧边词表音标/中文展示不出来时要换行，不要省略号。
6. 没有可进入细节时，文案要更短更直接，避免横屏按钮超出。
7. 外层“学习”按钮要改成进入互动单词卡一类的主操作，并调整位置。
8. 不要在页面上显示“正在让页面动起来”等系统状态文案。
```

本 checklist 只覆盖代码实现层面和产品验收层面。

不包含最终自动化测试命令，不写“测试已通过”这类结论。后续实现时，只有实际完成对应代码或完成对应验收后，才把 `[ ]` 改成 `[x]`。

---

## 1. 范围确认

### 1.1 本次必须解决

- [x] 详情页左上角返回不再直接回到 `/layer-demo` 外层页。
- [x] 详情页左上角返回改为返回上一层节点。
- [x] 第一层/root 页面不显示无意义返回按钮。
- [x] 顶部 chrome 从“返回按钮 + 标题 + 第几层/几个单词”改成更轻的浏览器地址栏样式。
- [x] 顶部可见文案不再显示 `第 N 层 · N 个单词`。
- [x] 当前页面标题放入地址栏/路径栏中展示。
- [x] 地址栏在手机竖屏、手机旋转态、桌面端都不明显遮挡主体。
- [x] study controls 中不再显示 `视频` badge。
- [x] 转场 overlay 中不再显示 `正在进入细节页`。
- [x] 转场 overlay 中不再显示 `动态轮廓准备中`。
- [x] 转场 overlay 中不再显示 provider/diagnostics 技术信息。
- [x] 侧边词表的英文、中文、音标允许换行。
- [x] 侧边词表不再把关键音标/中文压成省略号。
- [x] 未生成详情页的按钮文案更短，避免横屏竖排时超长。
- [x] 未生成详情页点击后的提示保持清楚，但不跳登录。
- [x] owner 仍能看到生成入口和积分文案。
- [x] 外层 `/layer-demo` 的 `学习` 按钮改成更明确的 `进入互动单词卡` 或等价文案。
- [x] 外层 `/layer-demo` 的互动单词卡入口不再孤立成难看的单独按钮。
- [x] 页面不再直接展示 `正在让页面动起来`。
- [x] 页面不再直接展示 `已启用可靠学习页保护` 等系统保护文案。

### 1.2 本次不做

- [x] 不重写 `/layer-demo/study` 整体架构。
- [x] 不推翻上一轮 rotated surface。
- [x] 不改积分扣费逻辑。
- [x] 不改 drill API。
- [x] 不改 transition API。
- [x] 不改 video generation 任务流程。
- [x] 不改真实登录鉴权逻辑。
- [x] 不改数据结构中的 `depth`、`history`、`childNodeIds`。
- [x] 不重新设计整站首页。
- [x] 不修改 `/audio-card` 页面。
- [x] 不新增第三方依赖。
- [x] 不引入新的全局 CSS hack。
- [x] 不把技术 diagnostics 文案换成另一种技术文案。

---

## 2. 文件准备

### 2.1 必须修改的文件

- [x] 修改 `components/layer-demo/layer-demo-study-page.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-study-chrome.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-study-controls.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-transition-overlay.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-study-word-list.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-study-utils.ts`。
- [x] 修改 `components/layer-demo/layer-demo-workbench.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-canvas.tsx`。

### 2.2 可能修改的文件

- [x] 按需要修改 `components/layer-demo/layer-demo-mobile-rotated-surface.tsx`。
- [x] 按需要修改 `components/layer-demo/layer-demo-study-image.tsx`，但只允许处理标签换行/密度，不放入导航业务。
- [x] 按需要修改 `components/workbench.tsx`，仅当截图对应的是老首页示例区。

### 2.3 参考文件

- [x] 阅读 `components/layer-demo/layer-demo-breadcrumb.tsx` 的上一层导航思路。
- [x] 阅读 `components/layer-demo/layer-demo-showcase-session.ts` 的节点 parent/child 关系。
- [x] 阅读 `components/layer-demo/layer-demo-workbench.tsx` 中学习页入口按钮位置。
- [x] 阅读 `components/layer-demo/layer-demo-canvas.tsx` 中 loop video 状态文案生成逻辑。
- [x] 只复用必要思路，不把 workbench 状态整套搬进 study page。

---

## 3. Study 返回上一层

### 3.1 建立上一层导航函数

- [x] 在 `LayerDemoStudyPage` 中新增 `getParentNodeId` 或等价派生逻辑。
- [x] parent 优先来自当前 `node.parentId`。
- [x] parent 缺失时可从 `sessionState.nodes` 或 `history` 做安全兜底。
- [x] root 节点没有 parent 时返回 `null`。
- [x] 上一层导航仍复用 `navigateToNode()`。
- [x] 上一层导航保持 showcase URL 格式。
- [x] 上一层导航保持真实 session URL 格式。
- [x] 上一层导航不跳转到 `/layer-demo` 外层页。

### 3.2 修改 onBack 语义

- [x] rotated surface 的 `onBack` 改成返回上一层。
- [x] 非 rotated study chrome 的 `onBack` 改成返回上一层。
- [x] root 层没有 parent 时不传可点击返回行为，或隐藏返回按钮。
- [x] 不再把 `returnHref` 作为普通层级返回按钮的默认行为。
- [x] `returnHref` 只用于“学习页不存在”或明确退出学习页的场景。

### 3.3 返回后状态收口

- [x] 返回上一层后清空 `activeHotspotId`。
- [x] 返回上一层后清空 `expandedHotspotId`。
- [x] 返回上一层后清空 error。
- [x] 手机端返回上一层后词表默认关闭。
- [x] 桌面端返回上一层后词表保持默认打开。
- [x] rotated 手机端返回上一层后继续保持 rotated，除非用户主动恢复方向。
- [x] annotationMode 保持用户当前选择。

---

## 4. 顶部浏览器地址栏式 Chrome

### 4.1 组件语义调整

- [x] `LayerDemoStudyChrome` 从信息 header 调整为 address bar 风格。
- [x] 保留组件名也可以，但内部语义应变成轻量路径栏。
- [x] 地址栏只展示当前标题或路径标题。
- [x] 不再直接展示 `第 N 层 · N 个单词`。
- [x] 不再用大面积标题区占住屏幕。
- [x] 标题过长时允许合理压缩，但不要破坏整体高度。

### 4.2 返回按钮显示规则

- [x] 有 parent 时显示返回上一层按钮。
- [x] 没有 parent 时不显示返回按钮。
- [x] 返回按钮 aria-label 改为 `返回上一层`。
- [x] 返回按钮 title 改为 `返回上一层`。
- [x] root 层不出现 disabled 的返回按钮。
- [x] root 层地址栏左侧不留下明显空洞。

### 4.3 地址栏样式

- [x] 地址栏外观接近浏览器 URL 栏。
- [x] 地址栏高度低于原来的标题胶囊。
- [x] 地址栏背景半透明。
- [x] 地址栏边框轻。
- [x] 地址栏阴影轻或取消。
- [x] 手机竖屏下地址栏不覆盖太多图片。
- [x] 手机 rotated 下地址栏仍跟随旋转 surface。
- [x] 桌面端地址栏不影响右侧词表布局。

### 4.4 标题和路径内容

- [x] root 层标题显示当前作品/首页名称。
- [x] child 层标题显示当前细节页标题。
- [x] 可以在地址栏中用简短路径形式表达层级，例如 `首页 / Suitcase`。
- [x] 不显示 `Root` 这种开发者词。
- [x] 不显示 `nodeId`。
- [x] 不显示 `sessionId`。
- [x] 不显示技术状态。

### 4.5 active word 播放按钮处理

- [x] 地址栏不再塞入很重的 active word pill。
- [x] 如需保留当前词播放，放在词表/热点交互中，不放顶部。
- [x] rotated 状态下不显示 active word pill。
- [x] 桌面端不因移除 active word pill 丢失词表播放能力。

---

## 5. 删除 StudyControls 的视频 badge

### 5.1 删除可见 badge

- [x] `LayerDemoStudyControls` 不再渲染 `视频` badge。
- [x] `hasLoopVideo` 不再造成左侧空白占位。
- [x] `hasLoopVideo` 不再影响 controls 排布。
- [x] 删除后 controls 只保留模式按钮、词表按钮、旋转按钮。
- [x] 移动端和 rotated 端都不显示 `视频`。
- [x] 桌面端也不显示 `视频`。

### 5.2 保留视频播放能力

- [x] 不删除 `node.loopVideoUrl` 的媒体播放逻辑。
- [x] 不影响 `LayerDemoStudyImage` 中 loop video 的实际展示。
- [x] 不影响视频加载失败 fallback 到图片。
- [x] 不影响转场视频播放。

---

## 6. 删除转场 overlay 提示文案

### 6.1 删除底部提示条

- [x] `LayerDemoTransitionOverlay` 不再显示底部文案条。
- [x] 删除 `正在进入细节页`。
- [x] 删除 `动态轮廓准备中`。
- [x] 删除 `trackSet.diagnostics.provider`。
- [x] 删除相关 border/background 文案容器。

### 6.2 保留必要控制

- [x] 转场视频仍正常播放。
- [x] fallback 动画仍正常播放。
- [x] 取消按钮仍可见。
- [x] 取消按钮仍可点击。
- [x] 取消按钮 aria-label 保留 `停止转场` 或改成更用户化的 `取消进入`。
- [x] overlay 层级仍高于 study chrome/controls/word list。

### 6.3 结束逻辑不变

- [x] video `onEnded` 仍调用 finish。
- [x] fallback timer 仍调用 finish。
- [x] watchdog 仍保留，避免视频事件不触发卡住。
- [x] 删除文案不影响 navigate to child。

---

## 7. 词表音标和文本换行

### 7.1 词条标题区域

- [x] 词条英文名不再强制 `truncate`。
- [x] 词条英文名允许 `break-words`。
- [x] 词条英文名最多可换 2 行或自然换行。
- [x] 词条音标不再隐藏在 `sm:inline` 中。
- [x] 手机端也能看到音标。
- [x] 音标过长时换行。
- [x] 音标使用较小字号但保持可读。

### 7.2 中文和音标副标题

- [x] 中文释义不再和音标挤在一行导致省略。
- [x] 中文释义和音标可以拆成两行。
- [x] 如果没有音标，只显示中文。
- [x] 如果没有中文，只显示音标。
- [x] 不显示多余分隔符。
- [x] 不出现尾部 `...` 导致信息沉默。

### 7.3 详情内容区域

- [x] 例句区域保留合理行数，但不截断核心学习信息。
- [x] translation 可以换行。
- [x] summary 可以换行。
- [x] vocabulary item 的英文词不再强制一行省略。
- [x] vocabulary item 的中文解释可换行。
- [x] rotated 词表内也适配换行。

### 7.4 布局稳定

- [x] 换行后词表 item 高度允许自然增长。
- [x] 换行后不遮挡展开按钮。
- [x] 换行后不遮挡关闭按钮。
- [x] 换行后滚动仍只发生在词表内部。
- [x] 换行后手机页面不依赖 body scroll。

---

## 8. 未生成详情页文案压缩

### 8.1 visitor 未生成按钮

- [x] `visitor-missing` 的按钮文案从长句缩短。
- [x] 推荐按钮文案为 `暂无细节页`。
- [x] 或使用 `无可进入细节`。
- [x] 按钮文案在 rotated 竖排时不超长。
- [x] 按钮文案在普通手机底部词表中不溢出。
- [x] 按钮文案在桌面右侧词表中不显得像主操作。

### 8.2 visitor 点击后的错误提示

- [x] 点击 `暂无细节页` 后显示完整解释。
- [x] 推荐错误提示：`这个词还没有细节页，可以换一个更具体的物品。`
- [x] showcase visitor 不跳登录。
- [x] showcase visitor 不触发 drill API。
- [x] 错误提示不遮挡关闭按钮。
- [x] 错误提示不遮挡主要图片主体。

### 8.3 owner 生成入口不回退

- [x] owner 未生成 child 时仍显示 `生成细节图 · 8积分`。
- [x] owner 已生成 child 时仍显示进入详情文案。
- [x] owner 生成转场视频仍显示 `生成转场视频 · 50积分`。
- [x] 本轮不改扣费逻辑。

### 8.4 已生成 child 文案

- [x] 已生成 child 的按钮文案可保持 `查看细节页` 或优化成 `进入细节页`。
- [x] 已生成 child 的文案不与未生成文案混淆。
- [x] 已生成 child 点击仍播放 ready transition。

---

## 9. 外层学习页入口按钮优化

### 9.1 文案修改

- [x] `/layer-demo` 外层入口不再只显示 `学习`。
- [x] 移动端文案改为 `互动单词卡`、`进入单词卡` 或 `进入互动单词卡`。
- [x] 桌面端文案改为 `进入互动单词卡`。
- [x] 不使用含糊的 `打开学习页`。
- [x] 文案能表达点击后进入可交互学习体验。

### 9.2 位置调整

- [x] 入口按钮不再孤立单独一行显得突兀。
- [x] 入口按钮和当前图卡/当前作品信息合并排布。
- [x] 可以放到图卡右上角或图卡底部主操作区。
- [x] 主操作优先级清楚。
- [x] 不遮挡图片热点。
- [x] 手机端不压缩标题和说明。

### 9.3 样式调整

- [x] 按钮高度和周围控件一致。
- [x] 按钮不使用过大的圆角胶囊造成突兀。
- [x] 按钮图标与文案对齐。
- [x] 按钮在移动端不换出奇怪的单字。
- [x] 按钮在桌面端不显得像后台小工具。

### 9.4 行为保持

- [x] 点击入口仍进入 `/layer-demo/study`。
- [x] showcase sample 仍可访问。
- [x] 登录/未登录状态不影响 showcase 已生成内容访问。
- [x] 不影响生成新作品入口。

---

## 10. 隐藏页面动效系统状态文案

### 10.1 Canvas 状态文案

- [x] `getLoopVideoStatusLabel()` 或等价函数不再返回 `正在让页面动起来` 给用户界面。
- [x] 不再显示 `已启用可靠学习页保护`。
- [x] 不再显示 loop video 的技术保护状态。
- [x] 如果需要状态占位，使用不可见/空字符串。
- [x] 不因隐藏文案导致布局留空大块区域。

### 10.2 保留内部状态

- [x] loop video 失败保护逻辑保留。
- [x] loop quality fallback 逻辑保留。
- [x] accepted loop video 仍播放。
- [x] failed loop video 仍 fallback 到静态图。
- [x] diagnostics 仍可在开发/后台数据里存在。

### 10.3 Workbench 展示

- [x] workbench 中不再把系统状态当成用户说明。
- [x] 页面文案只保留用户操作相关内容。
- [x] 不显示 provider。
- [x] 不显示 tracking/quality 技术词。

---

## 11. Rotated 手机态验收

### 11.1 返回上一层

- [x] 在 rotated child 页有返回上一层入口。
- [x] 点击返回后回到 parent node。
- [x] 返回后仍保持 rotated surface。
- [x] root 层不显示返回按钮。
- [x] root 层地址栏不留难看的空位。

### 11.2 地址栏

- [x] rotated 地址栏像轻量地址栏，而不是大标题胶囊。
- [x] rotated 地址栏不显示 `第 N 层 · N 个单词`。
- [x] rotated 地址栏标题可读。
- [x] rotated 地址栏不遮挡词表关闭按钮。
- [x] rotated 地址栏不和 controls 连成白色墙。

### 11.3 词表

- [x] rotated 词表中音标可见。
- [x] rotated 词表中音标可换行。
- [x] rotated 词表中中文可换行。
- [x] rotated 词表中未生成按钮文案不超长。
- [x] rotated 词表中未生成按钮不出现截图里的长竖排大黑条。

### 11.4 转场

- [x] rotated 转场不显示底部提示文案。
- [x] rotated 转场只显示视频/动画和取消按钮。
- [x] rotated 转场取消按钮可点。
- [x] rotated 转场结束后仍进入 child。

---

## 12. 手机竖屏验收

### 12.1 顶部区域

- [x] 手机竖屏顶部地址栏更轻。
- [x] 手机竖屏 root 层不显示返回按钮。
- [x] 手机竖屏 child 层显示返回上一层。
- [x] 手机竖屏不显示 `第 N 层 · N 个单词`。
- [x] 手机竖屏不显示 `视频` badge。

### 12.2 词表

- [x] 手机竖屏词表音标可见。
- [x] 手机竖屏词表中文/音标换行后仍整洁。
- [x] 手机竖屏未生成文案短，不溢出。
- [x] 手机竖屏错误提示清楚。

### 12.3 外层入口

- [x] 手机 `/layer-demo` 入口按钮不再只写 `学习`。
- [x] 手机入口按钮位置更自然。
- [x] 手机入口按钮不单独丑陋换行。

---

## 13. 桌面端验收

### 13.1 Study 页

- [x] 桌面 study 顶部地址栏不显示旧副标题。
- [x] 桌面 study child 层可返回上一层。
- [x] 桌面 study root 层不显示无意义返回。
- [x] 桌面 study 不显示 `视频` badge。
- [x] 桌面 transition overlay 不显示提示文案。
- [x] 桌面右侧词表仍默认打开。
- [x] 桌面词表文本换行后不破坏宽度。

### 13.2 Workbench

- [x] 桌面 `/layer-demo` 入口按钮文案清楚。
- [x] 桌面 `/layer-demo` 入口按钮位置自然。
- [x] 桌面不显示 `正在让页面动起来`。
- [x] 桌面不显示 `已启用可靠学习页保护`。

---

## 14. 文案规范

### 14.1 删除文案

- [x] 删除可见 `视频` badge 文案。
- [x] 删除可见 `正在进入细节页`。
- [x] 删除可见 `动态轮廓准备中`。
- [x] 删除可见 `正在让页面动起来`。
- [x] 删除可见 `已启用可靠学习页保护`。
- [x] 删除顶部可见 `第 N 层 · N 个单词`。
- [x] 删除 root/开发者化文案 `Root`。

### 14.2 新增或替换文案

- [x] 返回按钮使用 `返回上一层`。
- [x] 外层 CTA 使用 `进入互动单词卡` 或等价文案。
- [x] visitor 未生成按钮使用 `暂无细节页` 或等价短文案。
- [x] visitor 未生成错误提示说明可以换一个更具体物品。
- [x] 地址栏标题使用用户能理解的页面标题。

### 14.3 文案长度

- [x] 手机 rotated 下按钮文案不超过可用空间。
- [x] 手机竖屏下按钮文案不挤压图标。
- [x] 桌面下文案不显得过短或突兀。
- [x] 关键学习内容不使用省略号沉默。

---

## 15. 代码质量收口

### 15.1 类型

- [x] 新增 props 都有明确 TypeScript 类型。
- [x] 可选返回按钮逻辑不使用 `any`。
- [x] parent node 派生逻辑不使用 `any`。
- [x] 文案状态函数返回类型明确。
- [x] 修改后的组件调用点类型通过。

### 15.2 状态边界

- [x] `LayerDemoStudyPage` 继续负责导航和节点状态。
- [x] `LayerDemoStudyChrome` 只负责地址栏展示和返回点击。
- [x] `LayerDemoStudyControls` 只负责标注/词表/旋转按钮。
- [x] `LayerDemoTransitionOverlay` 只负责转场展示和取消/结束。
- [x] `LayerDemoStudyWordList` 只负责词表展示和词表内操作。
- [x] `LayerDemoCanvas` 不向普通用户暴露技术状态。

### 15.3 样式边界

- [x] 地址栏样式不污染其他 header。
- [x] rotated 样式仍通过 `variant` 控制。
- [x] 删除提示条不留下空白层。
- [x] 换行样式不引入全局 CSS。
- [x] 外层 CTA 样式只影响 layer-demo workbench。

### 15.4 行为兼容

- [x] 已生成 child 仍可进入。
- [x] ready transition 仍先播放。
- [x] transition 取消仍停留当前页。
- [x] detail 模式点击图片仍打开词表解释。
- [x] labels/off 模式点击图片仍进入详情。
- [x] 词表行点击仍播放发音。
- [x] owner 生成 child 仍可用。
- [x] owner 生成 transition 仍可用。
- [x] showcase visitor 未生成 child 不跳登录。

---

## 16. 完成定义

### 16.1 代码层面完成

- [x] study 页上一层返回逻辑已落地。
- [x] root 层隐藏返回按钮已落地。
- [x] 地址栏式 chrome 已落地。
- [x] 顶部 `第 N 层 · N 个单词` 已从可见 UI 移除。
- [x] controls `视频` badge 已移除。
- [x] transition overlay 提示文案已移除。
- [x] 词表音标/中文换行已落地。
- [x] visitor 未生成详情短文案已落地。
- [x] visitor 未生成点击提示已更新。
- [x] 外层学习入口 CTA 文案和位置已优化。
- [x] `正在让页面动起来` 可见文案已隐藏。
- [x] owner 生成入口未回退。
- [x] showcase 已生成 child 进入能力未回退。

### 16.2 产品验收层面完成

- [x] 用户进入详情页后能返回上一层。
- [x] 用户在第一层不会看到无意义返回按钮。
- [x] 用户看到的是轻量地址栏，不是笨重标题胶囊。
- [x] 用户不会看到技术状态文案。
- [x] 用户不会看到多余 `视频` 标识。
- [x] 用户看转场时只看到转场本身，不看到解释条。
- [x] 用户在词表中能看到完整音标和中文信息。
- [x] 用户遇到未生成细节时看到短按钮和清楚解释。
- [x] 用户能明确理解外层按钮是进入互动单词卡。
- [x] 手机 rotated 视觉不再出现长竖排大黑条。
- [x] 桌面用户原有学习路径没有明显退化。

