# OpenFlipbook Detail Frame 修复 Checklist

本文档基于 `DYNAMIC_DRILLDOWN_FLIPBOOK_PLAN.md`、当前 `/layer-demo-showcase` 的实测问题，以及对 openflipbook / illustrated-explainer 类项目的参考整理。

本 checklist 只写两类内容：

- 代码层面：需要新增、改造、替换、删除、接入的具体工程项。
- 验收层面：用户在页面上必须看到什么，文件和状态必须满足什么。

本文档不写最终自动化测试计划，不要求在这里列 `npm run lint` / `npm run build` / 浏览器最终测试。实现完成后再单独做验证。

## 0. 当前 Bug 定义

- [x] Bug 1：`*-detail.png` 不是 AI 重新生成的详情页，而是 root 图裁剪 + 标题条。
- [x] Bug 2：`laptop`、`shoes`、`security check sign` 这类边缘/小物件裁剪后主体不清楚，导致用户感觉点击后没有进入对应物品。
- [x] Bug 3：可灵 transition 的尾帧跟随错误的 `*-detail.png`，所以视频本身虽然能播放，但落点不是正确详情页。
- [x] Bug 4：child node 通过 `...root` 构造，复用了 root 的 hotspots、bbox、mask 语义。
- [x] Bug 5：detail 页仍显示 `/root-*-mask.png`，坐标系已经变化但 mask 未重新生成，导致旧 mask 盖在错误位置。
- [x] Bug 6：转场结束后默认选中 `childNode.hotspots[0]`，旧 mask 自动显示，用户没有 hover 也会看到残留轮廓。
- [x] Bug 7：展示页文字声称 6 个对象都是真实可灵转场，但没有说明尾帧质量和 detail 页资产是否真正生成。
- [x] Bug 8：本地脚本还保留 `root-loop.mp4` / `*-loop.mp4` 这类假 loop 产物，容易再次被误用。

## 1. 目标完成标准

- [x] 点击 root 上任意对象后，转场尾帧是一张重新生成的完整 16:9 详情页，不是 root crop。
- [x] 详情页中的被点击物体必须成为主视觉，占画面约 35%-55%。
- [x] 详情页必须保留同一教育插画风格：暖纸感、干净线条、柔和配色、英语学习卡片感。
- [x] 详情页必须包含少量可读学习信息：标题、一个英文例句、2-4 个 callout 标签。
- [x] 详情页不得包含旧 mask、红圈、鼠标、网页 UI、密集段落、无关物体。
- [x] 转场视频结束后的静止画面必须与 `transition.endImageUrl` 对应的详情页一致。
- [x] 进入 detail 页后，不得继续显示 root mask。
- [x] 进入 detail 页后，如果没有重新分割成功，则默认不显示任何 mask，只显示 bbox fallback 或静态详情页。
- [x] 每个 detail 页自己的可点击区域必须来自 detail 图本身，不得复用 root bbox。
- [x] `laptop`、`shoes`、`security check sign`、`suitcase`、`security tray`、`water bottle` 六个对象都必须能进入对应详情页。
- [x] 页面文案必须诚实区分：已真实生成的 detail frame、已真实可灵转场、本地 fallback。

## 2. 资产生成策略

### 2.1 新增 detail frame 生成脚本

- [x] 新增脚本：`scripts/layer-demo-showcase/generate-detail-frames.mjs`。
- [x] 脚本读取 `public/layer-demo-showcase/security-tray/showcase-session.json`。
- [x] 脚本读取 root 图：`public/layer-demo-showcase/security-tray/motion/root.png`。
- [x] 脚本为每个 root hotspot 生成独立 detail frame。
- [x] 脚本输出到：`public/layer-demo-showcase/security-tray/detail-frames/`。
- [x] 输出文件命名：`{hotspotId}-detail.png`。
- [x] 输出 metadata：`detail-frame-summary.json`。
- [x] metadata 记录 `hotspotId`、`label`、`detailTitle`、`prompt`、`imagePath`、`provider`、`status`、`createdAt`。
- [x] metadata 不记录真实 API key。
- [x] 脚本支持只生成指定 hotspot：`node ...generate-detail-frames.mjs laptop-c026ed08`。
- [x] 脚本支持跳过已存在且 metadata 为 ready 的 detail frame。
- [x] 脚本支持 `--force` 重新生成指定 detail frame。

### 2.2 Detail frame prompt 标准

- [x] 新增 prompt builder：`src/server/integrations/ai/layer-demo-detail-frame-prompts.ts`。
- [x] prompt 输入包含 parent image context。
- [x] prompt 输入包含 clicked object label。
- [x] prompt 输入包含 clicked object zhLabel。
- [x] prompt 输入包含 clicked object sentence。
- [x] prompt 输入包含 clicked object detail.title。
- [x] prompt 输入包含 clicked object detail.summary。
- [x] prompt 输入包含 clicked object detail.useCase。
- [x] prompt 输入包含 clicked object vocabulary。
- [x] prompt 明确要求生成完整新页面，不允许裁剪 parent image。
- [x] prompt 明确 clicked object 是主视觉，占画面 35%-55%。
- [x] prompt 明确保留少量父场景上下文。
- [x] prompt 明确要有标题、英文例句、2-4 个 callout 标签。
- [x] prompt 明确文字必须大而清晰，可读，不要密集段落。
- [x] prompt 明确保持 root 的插画风格。
- [x] prompt 明确禁止红圈、旧 mask、bbox 框、光标、网页 UI、按钮、营销布局。
- [x] prompt 明确适合作为视频尾帧：构图稳定，主体居中或偏中，不要极端裁切。

推荐 prompt 骨架：

```text
You are continuing an illustrated English-learning flipbook.

The reference image is the parent page.
The clicked subject is: "{label}" / "{zhLabel}".

Generate the next page as a complete 16:9 illustrated detail page.
Do not crop the parent image. Redraw a new coherent page.

The clicked subject must become the main visual anchor, large and clear,
occupying 35%-55% of the canvas.

Include:
- Title: "{detailTitle}"
- One short English sentence: "{sentence}"
- 2 to 4 readable callout labels around the object
- Visual explanation of how this object is used in airport security

Style lock:
Match the parent image: warm paper educational illustration, clean ink outlines,
soft muted colors, same line weight, same teaching-card feel.

Avoid:
old masks, red circles, cursor marks, UI panels, dense paragraphs,
tiny unreadable text, unrelated objects, photorealism.
Output one PNG, 16:9.
```

### 2.3 参考图和红圈策略

- [x] 支持生成 marked parent image：在 root 图上用红圈/半透明点标出 clicked object。
- [x] marked parent image 只作为模型输入参考，不保存为最终页面。
- [x] marked parent image 文件输出到临时目录或 `detail-frames/debug/`。
- [x] prompt 明确最终图不能出现红圈。
- [x] 如果图像 API 支持多图输入，传入 root image + marked parent image。
- [x] 如果图像 API 只支持单图输入，优先传 marked parent image。
- [x] metadata 记录是否使用 marked parent image。

## 3. Showcase 数据结构修复

### 3.1 不再用 `...root` 构造 child node

- [x] 修改 `components/layer-demo/layer-demo-showcase-workbench.tsx` 的 `prepareShowcaseData`。
- [x] child node 不再直接 `...root`。
- [x] child node 只显式写入所需字段。
- [x] child node 的 `imageUrl` 指向新的 `detail-frames/{hotspotId}-detail.png`。
- [x] child node 的 `hotspots` 默认来自 detail frame 重新识别结果。
- [x] 如果 detail frame 尚未重新识别，则 `hotspots: []`。
- [x] child node 的 diagnostics 不再继承 root 的 `rawHotspotCount` / `filteredHotspotCount`。
- [x] child node diagnostics 增加 warning：`detail_hotspots_pending` 或 `detail_hotspots_ready`。
- [x] child node 不再带 root 的 `autoLabel.maskCount`。
- [x] child node 的 `sourceHotspotId` 保留 root hotspot id。

### 3.2 移除 root mask 复用

- [x] `focusHotspot` 不再直接 `{...hotspot}`。
- [x] detail 页不得引用 `/root-{hotspotId}-mask.png`。
- [x] 如果需要展示当前 detail 主体，必须使用 detail 图自己的 mask。
- [x] 如果 detail 图自己的 mask 不存在，则不显示 mask。
- [x] 如果 detail 图自己的 bbox 不存在，则不渲染该 detail hotspot button。
- [x] 移除或替换 warning：`static_focus_reuses_root_mask`。
- [x] 不允许 child node 的 `hotspots[0].mask.maskUrl` 以 `/root-` 开头。

### 3.3 转场结束选中状态

- [x] 修改 `finishTransition()`。
- [x] 进入 child node 后，默认 `selectedHotspotId` 为 `null`。
- [x] 如果 child node 有自己的 detail hotspots，可选中第一个，但不得自动显示 parent/root mask。
- [x] 进入 child node 后，`hoveredHotspotId` 必须清空。
- [x] 进入 child node 后，`activeTransitionId` 必须清空。
- [x] 进入 child node 后，canvas 不得残留 transition overlay。

## 4. Detail 图重新识别和分割

### 4.1 Detail frame autolabel

- [x] 新增脚本：`scripts/layer-demo-showcase/autolabel-detail-frames.mjs`。
- [x] 脚本读取 `detail-frame-summary.json`。
- [x] 脚本对每张 detail frame 调用现有 autolabel pipeline。
- [x] 每张 detail frame 识别 3-5 个子对象。
- [x] 子对象必须围绕当前 detail 主题，例如 laptop detail 中识别 keyboard、screen、charger、security tray 等。
- [x] 输出 detail node 数据到 `detail-node-summary.json`。
- [x] 输出 detail mask 到：`public/layer-demo-showcase/security-tray/detail-masks/`。
- [x] detail mask 文件命名包含 parent hotspotId 和 child hotspotId。
- [x] detail mask 的 URL 不得指向 root mask。
- [x] detail bbox 坐标基于 detail image 的 16:9 坐标系。

### 4.2 Detail node metadata

- [x] `detail-node-summary.json` 记录每个 root hotspot 对应的 child node。
- [x] 每个 child node 包含 `id`。
- [x] 每个 child node 包含 `title`。
- [x] 每个 child node 包含 `imageUrl`。
- [x] 每个 child node 包含 `hotspots`。
- [x] 每个 child node 包含 `diagnostics`。
- [x] 每个 detail hotspot 包含 `label`。
- [x] 每个 detail hotspot 包含 `zhLabel`。
- [x] 每个 detail hotspot 包含 `bbox`。
- [x] 每个 detail hotspot 可选 `mask`。
- [x] 每个 detail hotspot 包含自己的 `detail` 学习信息。
- [x] 每个 detail hotspot 初始 `drill.state` 为 `idle`。

## 5. 可灵转场重生成

### 5.1 脚本输入改造

- [x] 修改 `scripts/kling-generate-showcase-transitions.mjs`。
- [x] start image 固定使用 root 图。
- [x] end image 改为 `detail-frames/{hotspotId}-detail.png`。
- [x] 不再使用 `motion/{hotspotId}-detail.png` 作为尾帧。
- [x] 输出视频到 `public/layer-demo-showcase/security-tray/transitions/`。
- [x] 输出文件命名：`{hotspotId}-transition.mp4`。
- [x] 输出 summary：`kling-detail-transition-summary.json`。
- [x] summary 记录 `startImageUrl`、`endImageUrl`、`videoUrl`、`taskId`、`duration`、`provider`、`status`。
- [x] summary 不打印真实 AK/SK。
- [x] 脚本支持指定 hotspot。
- [x] 脚本支持跳过已 ready 的视频。
- [x] 脚本支持 `--force` 重跑单个视频。

### 5.2 可灵 prompt 修复

- [x] prompt 明确 `<<<image_1>>>` 是父图首帧。
- [x] prompt 明确 `<<<image_2>>>` 是详情页尾帧。
- [x] prompt 要求平滑进入 clicked subject 的 detail page。
- [x] prompt 要求保持教育插画风格一致。
- [x] prompt 禁止生成额外文字覆盖。
- [x] prompt 禁止改变尾帧已有文字。
- [x] prompt 禁止突然转向其它物体。

### 5.3 展示页 transition 数据

- [x] `LayerDemoTransition.endImageUrl` 指向新的 detail frame。
- [x] `LayerDemoTransition.videoUrl` 指向新的可灵 transition。
- [x] `LayerDemoTransition.provider` 只有在 summary ready 时才为 `kling`。
- [x] 如果视频未 ready，则 provider 为 `fallback_css` 或 transition 不可用。
- [x] `LayerDemoTransition.taskId` 从 summary 读取或由静态映射生成。
- [x] `durationMs` 使用可灵 summary duration 转换，不写死 5100。
- [x] `prompt` 使用新的 transition prompt。

## 6. 前端交互修复

### 6.1 Root 页面

- [x] root 页面不播放 `root-loop.mp4`。
- [x] root 页面不显示 fake zoom / breathe 动效。
- [x] root 页面仍显示 6 个可点击对象。
- [x] hover root 对象时显示 root mask。
- [x] click root 对象时进入对应 transition。
- [x] root 对象点击区域必须和用户视觉上的对象一致。

### 6.2 Transition overlay

- [x] 有可灵视频时只播放可灵视频。
- [x] 可灵视频播放期间不叠加旧 root mask。
- [x] 如果动态 track 未准备好，提示文案不得暗示轮廓已经准备好。
- [x] 视频结束后调用 `finishTransition()`。
- [x] 如果视频加载失败，fallback 只能作为降级，并在 diagnostics 明确显示。
- [x] fallback CSS 不得被标成 `kling`。

### 6.3 Detail 页面

- [x] detail 页面显示新的 detail frame。
- [x] detail 页面初始不显示 root mask。
- [x] detail 页面初始不自动选中旧 hotspot。
- [x] detail 页面右侧展示 clicked object 的学习信息。
- [x] detail 页面如果有自己的 detail hotspots，hover 时显示 detail mask。
- [x] detail 页面如果没有自己的 detail hotspots，canvas 只显示静态图，不显示旧按钮。
- [x] detail 页 breadcrumb 显示 root / 当前 detail title。
- [x] 返回 root 后 root hotspots 和 masks 恢复正常。

### 6.4 用户可见文案

- [x] 页面顶部文案说明：root 静态，点击对象播放真实可灵首尾帧转场。
- [x] 页面文案不再说“本地兜底产物”如果当前视频已替换为可灵。
- [x] 如果某个对象仍是 fallback，右侧或 diagnostics 明确显示 fallback。
- [x] diagnostics 显示当前 node 的 `imageUrl`、`transition.provider`、`transition.videoUrl`、`mask source`。
- [x] diagnostics 不显示真实 API key。

## 7. 删除或隔离旧假资产

- [x] 不再从 showcase workbench 引用 `motion/root-loop.mp4`。
- [x] 不再从 showcase workbench 引用 `motion/{hotspotId}-loop.mp4`。
- [x] 旧 loop 文件可以保留在磁盘，但 metadata 标记为 deprecated。
- [x] 新 summary 中不再把 loopVideo 列为必需资产。
- [x] `create_showcase_assets.py` 标注为 legacy fallback。
- [x] 如继续保留 `create_showcase_assets.py`，必须修复 mask crop 逻辑，避免旧 mask resize 到新图。
- [x] 新实现不得依赖 `create_showcase_assets.py` 产出的 `*-detail.png` 作为正式尾帧。

## 8. 六个对象的逐项验收

### 8.1 suitcase

- [x] 有新的 `detail-frames/suitcase-3b023f26-detail.png`。
- [x] 图中 suitcase 是主视觉，不是右边 root 行李箱的简单裁剪。
- [x] 图中包含 `Checking Your Suitcase` 或等价标题。
- [x] 图中包含行李箱/传送带/检查相关 callout。
- [x] 可灵转场尾帧与该 detail frame 一致。
- [x] 进入 detail 页后不显示 `root-suitcase-3b023f26-mask.png`。

### 8.2 security tray

- [x] 有新的 `detail-frames/security-tray-7c4a252f-detail.png`。
- [x] 图中 security tray 是主视觉，托盘内部或安检使用动作清楚。
- [x] 图中包含 `Using a Security Tray` 或等价标题。
- [x] 图中包含 tray / belongings / place 等 callout。
- [x] 可灵转场尾帧与该 detail frame 一致。
- [x] 进入 detail 页后不显示 `root-security-tray-7c4a252f-mask.png`。

### 8.3 laptop

- [x] 有新的 `detail-frames/laptop-c026ed08-detail.png`。
- [x] 图中 laptop 是主视觉，不再只露出左下角一部分。
- [x] 图中包含 `Taking Out Your Laptop` 或等价标题。
- [x] 图中包含 laptop / tray / scanner / take out 等 callout。
- [x] 可灵转场尾帧与该 detail frame 一致。
- [x] 进入 detail 页后不显示 `root-laptop-c026ed08-mask.png`。

### 8.4 shoes

- [x] 有新的 `detail-frames/shoes-b0c054e8-detail.png`。
- [x] 图中 shoes 是主视觉，不再只是 root 鞋子的局部 crop。
- [x] 图中包含 `Removing Your Shoes` 或等价标题。
- [x] 图中包含 shoes / remove / screening / tray 等 callout。
- [x] 可灵转场尾帧与该 detail frame 一致。
- [x] 进入 detail 页后不显示 `root-shoes-b0c054e8-mask.png`。

### 8.5 security check sign

- [x] 有新的 `detail-frames/security-check-sign-9591f919-detail.png`。
- [x] 图中 sign 是主视觉，文字或图标足够大。
- [x] 图中包含 `At the Security Check Sign` 或等价标题。
- [x] 图中包含 security check / sign / queue / instruction 等 callout。
- [x] 可灵转场尾帧与该 detail frame 一致。
- [x] 进入 detail 页后不显示 `root-security-check-sign-9591f919-mask.png`。

### 8.6 water bottle

- [x] 有新的 `detail-frames/water-bottle-7c84dea7-detail.png`。
- [x] 图中 water bottle 是主视觉，不被 shoes / tray 抢主体。
- [x] 图中包含 `Liquids and Water Bottles` 或等价标题。
- [x] 图中包含 liquid / bottle / empty / security 等 callout。
- [x] 可灵转场尾帧与该 detail frame 一致。
- [x] 进入 detail 页后不显示 `root-water-bottle-7c84dea7-mask.png`。

## 9. 文件路径验收

- [x] 新 detail frame 存在于 `public/layer-demo-showcase/security-tray/detail-frames/`。
- [x] 新 detail masks 存在于 `public/layer-demo-showcase/security-tray/detail-masks/`。
- [x] 新 transition 存在于 `public/layer-demo-showcase/security-tray/transitions/`。
- [x] `motion/` 目录只作为旧资产兼容，不作为正式 showcase 入口。
- [x] `detail-frame-summary.json` status 全部为 ready 后，showcase 才声明 detail frame 已完成。
- [x] `kling-detail-transition-summary.json` status 全部为 ready 后，showcase 才声明可灵转场已完成。
- [x] 任意 child node 的 `imageUrl` 不得指向 `motion/{hotspotId}-detail.png`。
- [x] 任意 child node 的 mask URL 不得指向 `root-*-mask.png`。

## 10. 不做项

- [x] 本轮不做 root 图重新生成，除非现有 root 图无法支撑 detail frame。
- [x] 本轮不做云端 GPU SAM2 视频追踪。
- [x] 本轮不追求多层无限递归，只先修 root -> detail 的一层质量。
- [x] 本轮不做 PSD 分层导入。
- [x] 本轮不做 OCR 播放识别。
- [x] 本轮不把真实 AK/SK 写入 git 文件。

## 11. 实现完成记录

- 完成时间：2026-05-04。
- Detail frame：6 个 root 对象均已生成 `public/layer-demo-showcase/security-tray/detail-frames/{hotspotId}-detail.png`，`detail-frame-summary.json` 全部 `ready`。
- Marked parent：脚本已生成 `detail-frames/debug/{hotspotId}-marked-parent.png`，并在 metadata 中记录 `referenceInputs`。正式 detail frame 不包含红圈。
- Detail autolabel：`scripts/layer-demo-showcase/autolabel-detail-frames.mjs` 已升级为本地 CPU SAM 调度，6 个 detail page 共 30 个子热点，30 个 mask，全部输出到 `public/layer-demo-showcase/security-tray/detail-masks/`。
- Detail node：`detail-node-summary.json` 中每个 child node 都有自己的 imageUrl、hotspots、diagnostics；mask URL 全部来自 `/detail-masks/`，没有 root mask 复用。
- Kling transition：6 个 root -> detail 转场均在 `public/layer-demo-showcase/security-tray/transitions/`，`kling-detail-transition-summary.json` 全部 `ready`，尾帧全部指向新的 detail frame。
- Showcase：`/layer-demo-showcase` 初始 root 为静态图，`Motion: none`；点击 root 对象播放对应可灵视频；进入 detail 后默认不显示旧 mask；点击/hover detail 子热点显示本地 SAM mask。
- Legacy assets：`motion/summary.json` 已标记 `deprecated`；`create_showcase_assets.py` 保留为 legacy fallback，并修复了 fallback crop mask 坐标处理。
- 已验证：`node --check`、`python -m py_compile`、`npm run lint`、`npm run build`、JSON 结构验收、浏览器抽查 root/laptop/detail mask 状态。


