# Layer Demo 体验修复与二层预生成 Checklist

配套方案文档：

```text
docs/flipbook-layer-demo/LAYER_DEMO_EXPERIENCE_FIX_AND_PREFETCH_PLAN.md
```

本 checklist 只覆盖代码实现层面和产品验收层面，不列最终测试命令。

## 0. 工作边界

- [x] 不重写 `/layer-demo` 整体架构。
- [x] 不引入新依赖。
- [x] 保留现有 `LayerDemoFlipbookSession` / `LayerDemoNode` / `LayerDemoJob` / `LayerDemoTransition` 数据结构。
- [x] 优先在现有 `layer-demo-workbench.tsx`、`layer-demo-canvas.tsx`、`layer-demo-async-workflow.ts` 上增量修改。
- [x] 保留 fallback transition 能力，不能因为真实视频失败就硬切页面。
- [x] 预生成第一版只要求 detail image；transition 预生成作为后续增强，不作为第一版必须项。

## 1. 轮询降频

### 1.1 代码修改项

- [x] 在 `components/layer-demo/layer-demo-workbench.tsx` 中移除或废弃 `JOB_POLL_INITIAL_INTERVAL_MS`。
- [x] 在 `components/layer-demo/layer-demo-workbench.tsx` 中移除或废弃 `JOB_POLL_SLOW_INTERVAL_MS`。
- [x] 在 `components/layer-demo/layer-demo-workbench.tsx` 中移除或废弃 `JOB_POLL_SLOW_AFTER_MS`。
- [x] 新增统一常量 `JOB_POLL_INTERVAL_MS = 8000`。
- [x] `pollJob()` 后续轮询统一使用 `JOB_POLL_INTERVAL_MS`。
- [x] `transitionId` session refresh interval 统一使用 `JOB_POLL_INTERVAL_MS`。
- [x] 不再出现 1500ms、3000ms、3500ms 这类 layer-demo task/status 高频轮询间隔。

### 1.2 代码完成标准

- [x] 所有 `/api/layer-demo/task/status` 的前端自动刷新路径都引用同一个 8 秒级常量。
- [x] `pollJob()` 的超时逻辑仍保留 `JOB_POLL_MAX_DURATION_MS`。
- [x] job failed 时仍能进入原有错误处理。
- [x] job ready 时仍能进入对应 `onReady()` 分支。
- [x] 取消/重置时仍能停止当前主动轮询。

### 1.3 验收标准

- [x] 页面不会因为状态刷新过快连续打 `task/status`。
- [x] 用户看到的生成状态文案仍会更新，只是频率降低。
- [x] 降频不改变 root、detail、transition 的成功/失败语义。

## 2. drill 进入详情前必须播放转场

### 2.1 代码修改项

- [x] 在 `components/layer-demo/layer-demo-workbench.tsx` 中新增一个进入转场的 helper，例如 `playTransitionToChild()`。
- [x] helper 内保持 `currentNodeId` 在 parent node，直到 overlay ended。
- [x] helper 设置 `activeTransitionId`。
- [x] helper 设置 `activeTransitionHotspotId`。
- [x] helper 设置 `selectedHotspotId`。
- [x] helper 设置 `stage = "playing_transition"`。
- [x] 修改 cached child 分支：有 cached transition 时播放 transition。
- [x] 修改 cached child 分支：没有 cached transition 时不能直接 `applySessionNode(child)`。
- [x] 修改 detail image job ready 分支：不能立即 `applySessionNode(child)`。
- [x] detail image ready 后，如果 status 返回 `transition`，直接播放 transition。
- [x] detail image ready 后，如果 status 返回 `nextJob` 且是 `transition_video`，继续等待该 transition job。
- [x] 新增或改造主动等待 transition 的轮询函数，例如 `pollTransitionForNavigation()`。
- [x] transition job ready 后，如果 status 返回 `transition`，播放 transition。
- [x] transition job failed 但 session/status 中存在 fallback transition 时，仍播放 fallback transition。
- [x] transition job failed 且没有任何 transition 时，再进入错误状态。
- [x] transition 后台 track job 仍可继续后台增强，不阻塞进入详情页。

### 2.2 代码完成标准

- [x] 用户主动点击 hotspot 进入详情时，不存在 child image ready 后直接切 child node 的路径。
- [x] `finishTransition()` 仍是唯一真正把 `currentNodeId` 切到 child node 的正常入口。
- [x] `cancelTransition()` 后仍停留 parent/root，不误切到 child。
- [x] `activeTransitionHotspot` 始终能从 parent node 的 hotspots 中找到。
- [x] `LayerDemoTransitionOverlay` 的 video 和 CSS fallback 两种路径都保留。
- [x] `status.transition` 的优先级高于 `status.job.status === "failed"`。

### 2.3 验收标准

- [x] 点击一个未生成过的热点时，页面先等待 detail，再等待 transition，再进入 overlay。
- [x] 点击一个已有 child 且已有 transition 的热点时，直接播放 overlay。
- [x] 点击一个已有 child 但没有 transition 的热点时，不硬切，先补/等 transition。
- [x] 如果真实视频生成失败但 fallback transition 可用，用户仍看到过渡动画。
- [x] 进入详情页的视觉路径是 parent -> transition overlay -> child，不是 parent -> child 硬切。

## 3. 单热点状态隔离

### 3.1 代码修改项

- [x] 在 `components/layer-demo/layer-demo-workbench.tsx` 中拆分页面级 busy 和热点级 busy。
- [x] 页面级 busy 只用于 root 生成、transition overlay 播放等真正全局状态。
- [x] drill 相关 busy 不再作为全局布尔值传给所有热点按钮。
- [x] 在 `components/layer-demo/layer-demo-canvas.tsx` 中替换或弱化 `drillBusy?: boolean`。
- [x] 新增 `activeDrillHotspotId?: string | null` 或等价 props。
- [x] 新增 `globalInteractionLocked?: boolean` 或等价 props。
- [x] 在 `HotspotWordList` 内按当前 `detailHotspot.drill?.state` 判断按钮状态。
- [x] 新增局部判断函数，例如 `isHotspotGenerationBusy(hotspot)`。
- [x] `queued` 状态显示该热点排队中。
- [x] `generating_child` 状态显示该热点细节页生成中。
- [x] `generating_transition` 状态显示该热点转场生成中。
- [x] `tracking_transition` 状态显示该热点轮廓准备中。
- [x] `ready` 状态不禁用按钮。
- [x] `failed` 状态允许用户重新触发或进入明确错误/重试路径。
- [x] 修改 `handleDrillHotspot()` 入口保护，不再因为其它热点生成而 return。
- [x] `handleDrillHotspot()` 只阻止当前 hotspot 自身已经 queued/generating 的重复触发。
- [x] 播放 transition overlay 时仍可以全局锁交互。

### 3.2 代码完成标准

- [x] 不再用 `stage === "generating_child"` 这类全局状态锁所有 hotspot。
- [x] 一个 hotspot 生成中，不影响其它 ready hotspot 的进入按钮。
- [x] 一个 hotspot 生成中，不影响其它 idle hotspot 创建自己的任务，除非后端队列策略明确限制。
- [x] 同一个 hotspot 不会重复创建多个相同 active job。
- [x] UI loading 图标只出现在对应热点上。
- [x] 页面顶部状态文案可以显示当前主动操作，但不能让所有热点视觉上都变成 loading。

### 3.3 验收标准

- [x] 某个热点处于 `generating_transition` 时，其它 `ready` 热点仍可进入。
- [x] 某个热点处于 `generating_child` 时，其它 `idle` 热点仍可点击触发。
- [x] 当前正在生成的热点自身按钮不会被重复点击创建重复任务。
- [x] 用户能从 UI 上区分“哪个热点在忙”和“哪个热点可进入”。

## 4. 标签气泡尖尖对准

### 4.1 代码修改项

- [x] 在 `components/layer-demo/layer-demo-canvas.tsx` 中明确 `anchor` 和 `pointer` 的语义。
- [x] `anchorX/anchorY` 表示物体上的目标点。
- [x] `pointerX/pointerY` 表示气泡边缘出线点。
- [x] 新增或改造 `hotspotAnchorPoint()`。
- [x] `hotspotAnchorPoint()` 优先使用 `hotspot.mask?.contour`。
- [x] 没有 contour 时回退到 `hotspot.mask?.bbox`。
- [x] 没有 mask bbox 时回退到 `hotspot.bbox`。
- [x] 对 `left/right/top/bottom` 不同 side 分别计算更合理的物体边缘目标点。
- [x] 对 contour 点使用边缘点集合和中位数，避免目标点落在 bbox 空白区。
- [x] `candidateInlineLabelRects()` 扩展候选位置，不只保留 8 个固定候选。
- [x] `clampRect()` 后重新计算 pointer attachment。
- [x] 最终评分使用 clamp 后 rect、最终 target、最终 pointer。
- [x] object overlap 区分当前目标物体和其它物体。
- [x] 当前目标物体允许低惩罚贴近。
- [x] 其它物体 overlap 使用高惩罚。
- [x] 新增连接线与 rect 相交的判断函数，例如 `lineIntersectsRect()`。
- [x] 连接线穿过其它标签时增加惩罚。
- [x] 连接线穿过其它物体 rect 时增加惩罚。
- [x] 保留右上角工具条和展开面板 reserved rect。
- [x] 标签最终仍必须 clamp 在画布内。

### 4.2 代码完成标准

- [x] 每个 inline label 的三角尖尖、连接线、目标点来自同一套最终坐标。
- [x] 气泡被 clamp 后，尖尖不会停留在旧候选位置。
- [x] 地球仪这类靠边目标不会因为画布边界导致尖尖明显偏离。
- [x] 标签评分不会为了短连接线而严重遮挡其它对象。
- [x] 标签评分不会为了避免遮挡而把尖尖指到错误对象。
- [x] `HotspotInlineLabel()` 不需要知道候选原始位置，只消费最终 placement。

### 4.3 验收标准

- [x] `globe` 标签尖尖对准地球仪主体或轮廓边缘。
- [x] `blackboard` 标签不明显压住其它标签。
- [x] `clock` 标签不明显压住右上角工具条。
- [x] `chair` 和 `books` 的标签不互相严重遮挡。
- [x] 所有标签的连线方向和尖尖方向一致。
- [x] 标签在默认 labels 模式下整体仍可读。

## 5. root ready 后默认预生成第一层 detail 图片

### 5.1 后端代码修改项

- [x] 在 `src/server/services/layer-demo-async-workflow.ts` 中新增 first-layer prefetch 入口函数。
- [x] prefetch 入口读取 session 和 root/parent node。
- [x] prefetch 入口检查 `canDrillNode(parentNode, session.maxDepth)`。
- [x] prefetch 入口按 hotspot 顺序选取需要预生成的热点。
- [x] prefetch 入口支持 limit，默认第一版建议 2 或 3。
- [x] prefetch 入口跳过已有 child node 的 hotspot。
- [x] prefetch 入口跳过已有 queued/running/ready detail_image job 的 hotspot。
- [x] prefetch 入口不自动重试 failed detail_image job。
- [x] 为目标 hotspot 创建 `detail_image` job。
- [x] 创建 job 后写入 `hotspot.drill.state = "queued"`。
- [x] 运行 detail job 时写入 `hotspot.drill.state = "generating_child"`。
- [x] detail 生成成功后写入 `hotspot.drill.childNodeId`。
- [x] detail 生成成功后写入 `hotspot.drill.state = "ready"`。
- [x] detail 生成失败后写入 `hotspot.drill.state = "failed"` 和 error。
- [x] root job ready 后触发 first-layer prefetch。
- [x] prefetch 不能阻塞 root job ready。
- [x] prefetch 运行中的错误必须 catch 并落到 job/hotspot 状态中。
- [x] `session.openFlipbookStatus` 在 prefetch 开始时更新为 `prefetching`。
- [x] 部分 child ready 后可更新为 `partial_ready`。
- [x] 预生成目标处理完后更新为 `ready`。

### 5.2 前端代码修改项

- [x] root node ready 后，前端允许 session-level refresh 获取预生成状态。
- [x] session-level refresh 使用 8 秒轮询，不使用高频轮询。
- [x] session-level refresh 只在 `openFlipbookStatus` 是 `prefetching` 或 `partial_ready` 时运行。
- [x] session-level refresh 不覆盖用户正在播放的 transition overlay。
- [x] 标签或详情面板能展示每个 hotspot 的预生成状态。
- [x] `queued/generating_child` 的热点显示局部 loading。
- [x] `ready` 的热点显示可进入。
- [x] `failed` 的热点显示可重试或明确失败状态。
- [x] 点击已预生成 ready 的 hotspot 时，不重新创建 detail_image job。
- [x] 点击已预生成 ready 但无 transition 的 hotspot 时，只补/等 transition。

### 5.3 代码完成标准

- [x] root 图片完成展示和第一层预生成是解耦的。
- [x] root ready 后不需要用户点击，也会创建若干 detail_image job。
- [x] 预生成不会为同一 hotspot 重复创建 job。
- [x] 预生成不会因为单个热点失败把整个 session 标记成不可用。
- [x] 预生成状态可以通过 session JSON 恢复。
- [x] 用户刷新页面后仍能看到已预生成的 child/hotspot 状态。

### 5.4 验收标准

- [x] 用户生成 root 后，不点击任何内容，后台也开始生成至少 2 个第一层 detail。
- [x] 已预生成完成的热点，用户点击时不再等待 detail image。
- [x] 仍未预生成完成的热点，只显示自身 loading，不影响其它热点。
- [x] 预生成失败的热点不会阻塞其它热点。
- [x] root 页面可先展示，预生成在后台逐步补齐。

## 6. transition 与 prefetch 的关系

### 6.1 第一版必须项

- [x] first-layer prefetch 只必须生成 child detail image。
- [x] 用户主动点击 ready child 时，再生成或等待 transition。
- [x] transition 缺失时不能硬切 child。
- [x] transition fallback 可用时必须播放 fallback。

### 6.2 后续增强项

- [x] 可选增加 transition prefetch 开关。
- [x] 可选在 detail prefetch ready 后自动排 transition_video job。
- [x] 可选限制 transition prefetch 数量，避免视频队列压力过大。
- [x] 可选为已 ready transition 的热点增加更明确的 UI 标识。

## 7. 状态和数据一致性

### 7.1 session 一致性

- [x] `session.currentNodeId` 在 transition 播放前保持 parent node。
- [x] `session.currentNodeId` 只在 `finishTransition()` 后切到 child node。
- [x] `session.history` 只在真正进入 child 后追加 child id。
- [x] `activeTransitionId` 在播放结束或取消后清空。
- [x] `activeTransitionHotspotId` 在播放结束或取消后清空。
- [x] `hoveredHotspotId` 在播放开始、结束、取消时清空。

### 7.2 job 一致性

- [x] detail_image job 的 `targetNodeId` 是 child node id。
- [x] detail_image job 的 `targetHotspotId` 是 source hotspot id。
- [x] detail_image job 的 `parentNodeId` 是 parent node id。
- [x] transition_video job 的 `targetNodeId` 是 child node id。
- [x] transition_video job 的 `targetHotspotId` 是 source hotspot id。
- [x] transition_video job 的 `parentNodeId` 是 parent node id。
- [x] transition_video job 的 `dependsOn` 包含 detail_image job id。
- [x] track_video job 的 `targetTransitionId` 是 transition id。

### 7.3 hotspot drill 一致性

- [x] `hotspot.drill.childNodeId` 指向真实存在的 child node。
- [x] `hotspot.drill.transitionId` 如果存在，指向真实存在的 transition。
- [x] `hotspot.drill.state = "ready"` 时，至少 child node 可用。
- [x] 如果 transition 也可用，`transitionId` 应写入 drill state。
- [x] `hotspot.drill.state = "failed"` 时必须有可展示 error。

## 8. UI 文案和交互

- [x] root 生成时仍显示 root 级文案。
- [x] detail 生成时显示当前 hotspot 对应文案。
- [x] detail ready 但 transition 还没好时，显示“正在生成转场动画”一类文案。
- [x] 单词详情面板按钮根据当前 hotspot 状态变化。
- [x] `ready` hotspot 的按钮文案保持“进入细节页”。
- [x] `queued` hotspot 的按钮文案不应让用户误以为全图都在加载。
- [x] `failed` hotspot 的按钮文案能表达可重试或失败。
- [x] 播放 transition overlay 时保留取消按钮。
- [x] 取消 transition 后停留在 parent/root。

## 9. 验收总表

### 9.1 轮询验收

- [x] 所有 layer-demo task/status 自动轮询间隔是 8 秒级。
- [x] 没有残留的 1.5 秒、3 秒、3.5 秒自动轮询。

### 9.2 标签验收

- [x] 标签尖尖和连接线使用最终坐标。
- [x] `globe` 标签明显对准地球仪。
- [x] 标签不严重遮挡其它标签、主要物体和右上角工具条。

### 9.3 drill 验收

- [x] detail image ready 后不会直接硬切到 child。
- [x] 用户主动进入详情时必须先经过 transition overlay。
- [x] fallback transition 可用时也会播放 overlay。

### 9.4 单热点状态验收

- [x] 一个热点生成中不会锁死其它 ready 热点。
- [x] 一个热点生成中不会让所有按钮都显示 loading。
- [x] 当前热点重复点击不会创建重复 active job。

### 9.5 预生成验收

- [x] root ready 后默认后台预生成至少 2 个第一层 detail。
- [x] 预生成不阻塞 root 展示。
- [x] 已预生成 ready 的热点点击时不重新生成 detail。
- [x] 预生成失败不影响其它热点。

## 10. 完成定义

- [x] 代码实现覆盖轮询降频、转场导航、单热点状态、标签定位、二层预生成五个主题。
- [x] 新增或修改的状态字段能从 session JSON 恢复。
- [x] 前端不存在明显全局 busy 误锁所有热点的路径。
- [x] 前端不存在用户主动 drill 时绕过 transition 直接切 child 的路径。
- [x] 后端不存在 root ready 前等待所有 prefetch 完成的路径。
- [x] 代码注释只解释必要的状态机或几何算法，不增加无意义叙述。

