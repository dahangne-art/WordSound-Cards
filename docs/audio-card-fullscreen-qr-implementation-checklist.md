# 音频词卡全屏页与二维码下载改造 Checklist

来源方案：`docs/audio-card-fullscreen-qr-implementation-plan.md`

说明：

- 本 checklist 只覆盖代码实现任务和验收口径。
- 不包含最终测试命令、测试报告或人工联调记录。
- 当前实现已完成，条目已按本次代码改造结果勾选。
- 第一版目标是快速完成核心闭环：全屏音频页、可隐藏单词列表、列表播放、隐藏图片热区框、单张带二维码下载。

## 0. 前置边界确认

### 0.1 产品边界

代码层面：

- [x] 保持 `/audio-card/[generationNo]` 使用登录保护。
- [x] 保持 `/api/generations/[generationNo]/asset` 使用登录保护。
- [x] 不新增公开分享页。
- [x] 不新增免登录扫码访问。
- [x] 不新增分享 token。
- [x] 不改图片生成流程。
- [x] 不改 OCR 识别流程。
- [x] 不改单词匹配逻辑。
- [x] 不移除普通图片下载。
- [x] 不新增 npm 依赖。
- [x] 不把二维码下载接入批量 ZIP，第一版只做单张图片二维码下载。

验收层面：

- [x] 音频页仍然是登录后可用的页面。
- [x] 未登录用户不能直接查看音频页内容。
- [x] 未登录用户不能直接下载图片资源。
- [x] 普通下载入口仍然存在。
- [x] 带二维码下载是新增能力，不替代原下载。
- [x] 二维码扫码后进入当前具体 generation 的音频页。

### 0.2 视觉边界

代码层面：

- [x] 音频页顶部继续复用 `SiteHeader`。
- [x] 音频页不新增第二套品牌栏。
- [x] 音频页主体不展示返回历史入口。
- [x] 音频页主体不展示 generationNo。
- [x] 音频页主体不展示质量分。
- [x] 音频页主体不展示 OCR 修正/缺失/额外统计。
- [x] 音频页主体不展示刷新按钮。
- [x] 音频页主体不展示普通详情页式标题区。
- [x] 图片热区 hover 不展示边框。
- [x] 图片热区 hover 不展示底色。
- [x] 图片热区 active 不展示预选框。
- [x] 右侧单词列表不使用 checkbox。
- [x] 右侧单词列表不展示勾选态或预选态。

验收层面：

- [x] 用户进入音频页后第一视觉是词卡图片。
- [x] 顶部仍能看到“词卡工坊”和登录状态。
- [x] 除顶部栏、图片、单词列表和必要控制外，没有管理型信息。
- [x] 鼠标移动到图片单词区域时是手型。
- [x] 鼠标移动到单词列表项时是手型。
- [x] 页面观感不是后台详情页。

## 1. URL 与类型基础

### 1.1 `lib/generation-assets.ts`

代码层面：

- [x] 把 `getGenerationAssetUrl()` 的 `mode` 类型从 `"preview" | "download"` 扩展为 `"preview" | "download" | "download-qr"`。
- [x] 保持 `preview` 模式原有 query 参数不变。
- [x] 保持 `download` 模式原有 query 参数不变。
- [x] 新增 `download-qr` 时仍然带上 `mode=download-qr`。
- [x] `watermarkVersion` 参数继续通过 `v` 传递。
- [x] `watermarkEnabled` 参数继续通过 `wm` 传递。
- [x] 不在 helper 里拼接绝对域名。
- [x] 不改变现有调用方的参数结构。

验收层面：

- [x] 现有 `getGenerationAssetUrl(generationNo, "preview", ...)` 调用无需修改即可继续工作。
- [x] 现有 `getGenerationAssetUrl(generationNo, "download", ...)` 调用无需修改即可继续工作。
- [x] 新调用可以生成 `/api/generations/{generationNo}/asset?mode=download-qr...`。
- [x] TypeScript 调用方能明确区分普通下载和二维码下载。

### 1.2 类型使用边界

代码层面：

- [x] 不修改 `GenerationInteractiveMapPayload` 的现有字段语义。
- [x] 不修改 `GenerationInteractiveWordPayload` 的现有字段语义。
- [x] 如果新增工具函数使用 word key，统一基于 `expectedEn + ocrIds`。
- [x] 不在 payload 中新增仅前端状态字段。
- [x] 不把播放状态写入后端数据结构。

验收层面：

- [x] 旧的 `interactiveMap` 数据仍然能被新页面读取。
- [x] 没有 `interactiveMap` 的旧图片仍然能显示。
- [x] 单词列表和图片热区读取的是同一份 `interactiveMap.words`。

## 2. 后端二维码下载能力

### 2.1 `app/api/generations/[generationNo]/asset/route.ts`

代码层面：

- [x] 引入 `getPublicAppOrigin()`。
- [x] 引入新的二维码下载资源解析函数。
- [x] 保留原有 `mode === "download"` 分支。
- [x] 在普通下载分支之外新增 `mode === "download-qr"` 分支。
- [x] `download-qr` 分支继续在 `requireUser()` 之后执行。
- [x] `download-qr` 分支继续通过 `getGenerationByNo(generationNo, user.id)` 校验记录归属。
- [x] `download-qr` 分支继续要求 `record.imageUrl` 存在。
- [x] 使用 `getPublicAppOrigin(request)` 生成公开站点 origin。
- [x] 使用当前 `generationNo` 拼出 `/audio-card/{generationNo}`。
- [x] 拼接音频页地址时使用 `encodeURIComponent(generationNo)`。
- [x] 调用服务层函数生成带二维码图片 buffer。
- [x] 响应 `Content-Type` 使用 `image/png`。
- [x] 响应 `Content-Disposition` 使用 attachment。
- [x] 响应 `Cache-Control` 使用 `private, no-store`。
- [x] 错误日志中保留 `mode`，方便区分普通下载和二维码下载。
- [x] 不影响 `preview` 分支。
- [x] 不影响普通 `download` 分支。

验收层面：

- [x] `mode=download` 仍返回普通下载图片。
- [x] `mode=download-qr` 返回带二维码图片。
- [x] `mode=download-qr` 不绕过登录。
- [x] `mode=download-qr` 不绕过用户归属校验。
- [x] 生成的二维码链接指向当前 generation 的音频页。
- [x] 下载响应文件名能区分二维码版本。

### 2.2 `src/server/services/watermark-render-service.ts` 导入与导出

代码层面：

- [x] 引入 `QRCode`。
- [x] 复用已有 `sharp`。
- [x] 复用已有 `resolveGenerationAssetUrl()`。
- [x] 复用已有 `resolveImageAsset()`。
- [x] 复用已有 `sanitizeDownloadFileName()`。
- [x] 新增 `resolveGenerationQrDownloadAsset()` 导出函数。
- [x] 新增内部 `renderQrDownloadImage()` 或等价函数。
- [x] 新增二维码尺寸 clamp 逻辑。
- [x] 不新增数据库字段。
- [x] 不把二维码图持久化到数据库。
- [x] 不覆盖 `record.watermarkedImageUrl`。
- [x] 不覆盖 `record.imageUrl`。

验收层面：

- [x] 二维码下载使用当前用户可见的最终图片作为底图。
- [x] 如果普通下载会包含机构水印，二维码下载也包含机构水印。
- [x] 如果普通下载不包含机构水印，二维码下载也不强行添加机构水印。
- [x] 二维码生成失败不会污染生成记录。
- [x] 二维码下载函数是独立入口，不改变普通下载函数行为。

### 2.3 二维码内容生成

代码层面：

- [x] 二维码内容使用完整音频页 URL。
- [x] URL 格式为 `{origin}/audio-card/{generationNo}`。
- [x] 不使用相对路径作为二维码内容。
- [x] 不把用户 ID 写入二维码 URL。
- [x] 不把数据库内部 ID 写入二维码 URL。
- [x] 不把 `sourceGenerationId`、`rootGenerationId` 等内部字段写入二维码 URL。
- [x] `QRCode.toBuffer()` 输出 PNG buffer。
- [x] 二维码错误纠错级别至少使用 `M`。
- [x] 二维码颜色使用深色前景和白色背景。
- [x] 二维码保留 margin。

验收层面：

- [x] 二维码可表达一个完整网页地址。
- [x] 二维码地址不泄露内部数据库 ID。
- [x] 不同 generation 下载出的二维码地址不同。
- [x] 同一 generation 的二维码地址稳定。

### 2.4 二维码图片布局

代码层面：

- [x] 读取基础图片宽度。
- [x] 读取基础图片高度。
- [x] 处理图片旋转方向。
- [x] 底部追加 footer 区域。
- [x] footer 背景使用浅色或白色，保证二维码可扫。
- [x] footer 高度按图片高度动态计算。
- [x] footer 高度设置最小值，避免小图二维码过小。
- [x] footer 高度设置最大值，避免大图底栏过高。
- [x] 二维码大小按 footer 高度动态计算。
- [x] 二维码大小设置最小值。
- [x] 二维码大小设置最大值。
- [x] 二维码放在 footer 右侧或视觉稳定区域。
- [x] 文案放在 footer 左侧或二维码旁边。
- [x] 文案不覆盖二维码。
- [x] 原图放在新画布顶部。
- [x] 原图不被二维码覆盖。
- [x] 输出格式统一为 PNG。

验收层面：

- [x] 二维码区域不遮挡原词卡内容。
- [x] 二维码区域不会出现在图片热区上方。
- [x] 下载图能清楚看出“这是原图 + 扫码入口”。
- [x] 竖图、横图、方图都能得到合理 footer。
- [x] 二维码尺寸不会过小。
- [x] footer 文案不会挤压二维码。

### 2.5 文件名与响应资源

代码层面：

- [x] 带二维码下载文件名追加 `-qr` 或等价标识。
- [x] 文件名继续使用安全清理逻辑。
- [x] 文件扩展名使用 `.png`。
- [x] 不使用用户输入的原始 topic 直接作为未清理文件名。
- [x] 不复用普通下载的 media type。
- [x] 响应 asset 对象明确返回 `{ buffer, mediaType: "image/png" }`。

验收层面：

- [x] 用户能从文件名看出普通图和二维码图的区别。
- [x] 中文主题或特殊符号主题不会导致响应头异常。
- [x] 浏览器下载时保存的是图片文件，不是二进制未知文件。

## 3. 图片热区组件改造

### 3.1 `components/generation/interactive-generation-image.tsx` Props

代码层面：

- [x] 新增 `hotspotVariant?: "subtle" | "invisible"`。
- [x] 默认 `hotspotVariant` 为 `"subtle"`。
- [x] 新增 `activeWordKey?: string | null`。
- [x] 新增 `onWordClick?: (word: GenerationInteractiveWordPayload) => void`。
- [x] 保持 `enablePreview` 原有默认值。
- [x] 保持 `assetUrl`、`fallbackSrc`、`interactiveMap` 原有行为。
- [x] 不强制所有调用方传播放回调。

验收层面：

- [x] 不传新 props 时，组件表现与现有页面兼容。
- [x] 传 `hotspotVariant="invisible"` 时，hover 不显示热区框。
- [x] 传 `onWordClick` 时，点击热区由外部处理。
- [x] 不传 `onWordClick` 时，组件内部仍能播放音频。

### 3.2 单词 key 与播放辅助函数

代码层面：

- [x] 新增或复用 `getInteractiveWordKey()`。
- [x] 单词 key 使用 `expectedEn` 和 `ocrIds`。
- [x] 图片热区和单词列表使用相同 key 规则。
- [x] `getAudioLabel()` 继续优先使用修正后的英文。
- [x] `getAudioUrl()` 继续处理 `/api/pronunciation`。
- [x] `status === 2` 时播放 `correctedEn`。
- [x] 不播放 `extraWords`。
- [x] 不为 `missingWords` 渲染热区。

验收层面：

- [x] 同一个词在图片热区和右侧列表中能匹配到同一个 active 状态。
- [x] 修正词播放的是修正后的英文。
- [x] 没有定位的缺失词不会出现在图片热区里。

### 3.3 热区样式分支

代码层面：

- [x] `subtle` 模式保留原来的 hover 边框或轻提示。
- [x] `invisible` 模式移除 hover 边框。
- [x] `invisible` 模式移除 hover 背景。
- [x] `invisible` 模式移除 active 边框。
- [x] `invisible` 模式移除 active 背景。
- [x] `invisible` 模式保留 `cursor-pointer`。
- [x] `invisible` 模式保留 `aria-label`。
- [x] `invisible` 模式保留基本键盘 focus 可见性或可访问替代。
- [x] 热区按钮继续 `event.stopPropagation()`，避免干扰外层预览。
- [x] 热区按钮继续使用 normalized box 定位。

验收层面：

- [x] 音频页中图片单词 hover 时只看到鼠标手型。
- [x] 音频页中图片单词点击后没有丑的选中框常驻。
- [x] 首页或历史页若未传 invisible，不被意外改成完全无提示。

### 3.4 预览弹窗兼容

代码层面：

- [x] 保持 `enablePreview` 的大图入口逻辑。
- [x] 音频页可以不启用大图预览。
- [x] 如果音频页不启用预览，不显示放大按钮。
- [x] 如果其他页面启用预览，热区改造不破坏预览按钮。

验收层面：

- [x] 音频页主体就是大图，不需要额外“放大”入口。
- [x] 其他页面的图片预览能力不受本次改动影响。

## 4. 音频页全屏化

### 4.1 `app/audio-card/[generationNo]/page-client.tsx` 数据加载

代码层面：

- [x] 保留 `generationNo` prop。
- [x] 保留 `apiFetch("/api/generations/{generationNo}")` 加载详情。
- [x] 保留 `loading` 状态。
- [x] 保留 `error` 状态。
- [x] 保留 `generation` 状态。
- [x] 加载成功后继续使用 `UserGenerationPayload`。
- [x] `previewUrl` 继续通过 `getGenerationAssetUrl(..., "preview", ...)` 生成。
- [x] 不在音频页默认展示普通下载按钮。
- [x] 不在音频页默认展示刷新按钮。
- [x] 不在音频页默认展示返回历史按钮。

验收层面：

- [x] 页面仍能按 generationNo 加载目标图片。
- [x] 图片 URL 仍经过受保护的 asset API。
- [x] 加载和错误状态存在，但不呈现为复杂详情页。

### 4.2 播放状态

代码层面：

- [x] 在音频页维护 `audioRef`。
- [x] 在音频页维护 `activeWordKey`。
- [x] 在音频页维护 `playMessage`。
- [x] 在音频页维护 active 清理 timer。
- [x] 页面卸载时暂停音频。
- [x] 页面卸载时清理 timer。
- [x] 播放新单词前暂停当前音频。
- [x] 播放新单词前把 `currentTime` 重置为 0。
- [x] 播放失败时更新 `playMessage`。
- [x] 播放成功时设置当前 active word key。
- [x] active 状态自动短时间清理，避免永久选中感。

验收层面：

- [x] 点击图片热区能播放音频。
- [x] 点击右侧列表能播放同样音频。
- [x] 连续点击不同单词时不会多个音频重叠播放。
- [x] 播放状态不会永久把某个词显示成选中。

### 4.3 页面主布局

代码层面：

- [x] 顶层保留 `<div className="min-h-screen bg-background">` 或等价结构。
- [x] 顶部保留 `<SiteHeader />`。
- [x] 内容继续包在 `<RequireAuth>` 中。
- [x] 主体高度使用 `calc(100dvh - 4rem)` 或等价方式。
- [x] 主体设置 `overflow-hidden`。
- [x] 图片区域占据主体主要空间。
- [x] 图片使用 `object-contain`。
- [x] 图片容器不使用厚重 border 卡片样式。
- [x] 图片容器不使用后台详情页圆角卡片风格。
- [x] 图片区域背景保持简洁。
- [x] 主体不再使用 `max-w-7xl` 限制整体宽度。
- [x] 主体不再使用大段 padding 造成图片变小。

验收层面：

- [x] `SiteHeader` 以下区域接近全屏。
- [x] 图片尽可能大地展示在页面里。
- [x] 页面没有明显后台详情页框架。
- [x] 宽屏下图片不会被限制在过窄容器内。
- [x] 手机屏幕下图片不会横向撑出页面。

### 4.4 加载、错误、空数据状态

代码层面：

- [x] loading 状态使用居中 spinner 或简洁占位。
- [x] error 状态使用居中短错误文案。
- [x] 没有 generation 时不渲染主体交互。
- [x] 没有 `imageUrl` 时显示简洁提示。
- [x] 没有 `interactiveMap` 时仍展示图片。
- [x] 没有 `interactiveMap.words` 时侧栏显示短提示。
- [x] 不在空状态里展示调试字段。

验收层面：

- [x] 加载状态不显示旧详情页布局。
- [x] 错误状态不泄露内部错误堆栈。
- [x] 没有热区数据的老图片仍可作为普通图查看。

## 5. 右侧单词列表

### 5.1 组件创建

代码层面：

- [x] 新增 `components/generation/audio-card-word-list.tsx`，或在音频页内创建清晰的局部组件。
- [x] 如果新增组件，使用 `"use client"`。
- [x] 组件 props 包含 `words`。
- [x] 组件 props 包含 `activeWordKey`。
- [x] 组件 props 包含 `onWordClick`。
- [x] 组件 props 包含 `onClose`。
- [x] 组件不自己请求接口。
- [x] 组件不自己维护音频实例。
- [x] 组件只负责展示和触发播放回调。

验收层面：

- [x] 单词列表逻辑和页面数据加载逻辑分离清楚。
- [x] 单词列表可以被音频页复用或替换。
- [x] 列表点击行为由音频页统一控制。

### 5.2 列表内容

代码层面：

- [x] 列表标题为“单词列表”。
- [x] 标题旁或副文案显示单词数量。
- [x] 每个单词使用 `<button type="button">`。
- [x] 单词主文本使用 `correctedEn`。
- [x] 副文本显示 `ipa` 和 `zh`。
- [x] `status === 2` 时可显示“已修正”轻量标记。
- [x] 不展示 `ocrText` 调试内容。
- [x] 不展示 `confidence` 调试内容。
- [x] 不展示 `ocrIds`。
- [x] 不展示 raw box 或坐标。
- [x] 不展示 missing/extra 统计。
- [x] 列表为空时显示简洁提示。

验收层面：

- [x] 用户能看懂每个单词和释义。
- [x] 用户不会看到 OCR 调试信息。
- [x] 用户不会看到像管理后台一样的数据指标。

### 5.3 列表交互

代码层面：

- [x] 列表项 hover 使用 `cursor-pointer`。
- [x] 列表项 hover 可有轻微背景变化。
- [x] 列表项不出现 checkbox。
- [x] 列表项不出现勾选框。
- [x] 列表项不出现大面积选中描边。
- [x] 当前播放项可用轻量图标或轻量文本提示。
- [x] 当前播放项状态不会破坏布局高度。
- [x] 点击列表项调用 `onWordClick(word)`。
- [x] 列表项设置 `aria-label`，说明播放哪个单词。

验收层面：

- [x] 点击右侧任一单词能触发播放。
- [x] 鼠标移动到列表项上像可点击元素。
- [x] 列表看起来不是表单选择器。
- [x] 当前播放状态不会像多选列表。

### 5.4 侧栏显示隐藏

代码层面：

- [x] 音频页维护 `wordListOpen` 状态。
- [x] 页面提供显示/隐藏单词列表的按钮。
- [x] 展开状态展示右侧列表。
- [x] 隐藏状态不渲染或视觉隐藏右侧列表。
- [x] 隐藏后提供重新打开入口。
- [x] 关闭按钮使用图标或短文案。
- [x] 控制按钮设置 `aria-label`。
- [x] 控制按钮不遮挡图片主体关键区域。
- [x] 侧栏设置固定宽度或响应式宽度。
- [x] 侧栏内部单词列表可滚动。
- [x] 页面主体不因为列表过长而整体滚动。

验收层面：

- [x] 用户可以主动隐藏单词列表。
- [x] 用户隐藏后可以再打开。
- [x] 列表很长时只在侧栏内部滚动。
- [x] 侧栏不会把图片挤到不可用。

### 5.5 响应式行为

代码层面：

- [x] 桌面宽度下侧栏位于右侧。
- [x] 小屏宽度下侧栏不导致横向滚动。
- [x] 小屏宽度下侧栏宽度不超过视口。
- [x] 小屏宽度下隐藏/打开按钮仍可点击。
- [x] 图片容器在小屏下继续 `object-contain`。
- [x] 侧栏层级高于图片热区。
- [x] 顶部 header 层级高于主体内容。

验收层面：

- [x] 桌面上是图片 + 右侧列表的沉浸布局。
- [x] 手机上不会出现文字和图片互相覆盖的混乱状态。
- [x] 侧栏关闭后手机上能专注看图片。

## 6. 下载按钮接入

### 6.1 `components/generation/generation-variant-panel.tsx`

代码层面：

- [x] 从 `lucide-react` 引入 `QrCode` 或合适图标。
- [x] Props 增加 `onDownloadCurrentWithQr?: () => void`。
- [x] 不要求所有调用方传入新 prop。
- [x] 有 `selectedItem` 且传入回调时显示二维码下载按钮。
- [x] 二维码下载按钮点击调用 `onDownloadCurrentWithQr`。
- [x] 普通下载按钮继续调用 `onDownloadCurrent`。
- [x] 二维码下载按钮文案简短。
- [x] 按钮区域在小屏下可换行。
- [x] 不改变候选图切换逻辑。
- [x] 不改变“图片有误”逻辑。
- [x] 不改变“重新生成”逻辑。

验收层面：

- [x] 生成结果详情中能看到普通下载和二维码下载两个能力。
- [x] 二维码下载入口只在有成功图片时出现。
- [x] 没有成功图片时不显示不可用二维码下载入口。
- [x] 新按钮不影响现有按钮点击。

### 6.2 `components/workbench.tsx`

代码层面：

- [x] 新增 `handleDownloadWithQr()`。
- [x] 复用 `selectedResult`。
- [x] 复用 `isSuccessfulGeneration(selectedResult)`。
- [x] 复用当前用户的 `watermark.version`。
- [x] 传入 `watermarkEnabled`。
- [x] 使用 `getGenerationAssetUrl(generationNo, "download-qr", ...)`。
- [x] 下载文件名追加二维码标识。
- [x] 创建临时 `<a>` 并触发点击。
- [x] 触发后移除临时 `<a>`。
- [x] 把 `handleDownloadWithQr` 传给 `GenerationVariantPanel`。
- [x] 普通 `handleDownload()` 不改语义。
- [x] 批量“下载全部成功图”不接二维码，第一版保持原逻辑。

验收层面：

- [x] 单张生成完成后可以下载带二维码图。
- [x] 当前候选图切换后，二维码下载对应当前选中图。
- [x] 普通下载仍下载普通图。
- [x] 下载全部仍下载普通成功图，不被意外改成二维码图。

### 6.3 `app/dashboard/history/page.tsx`

代码层面：

- [x] 新增 `downloadVariantItemWithQr()`。
- [x] 使用当前用户水印版本。
- [x] 使用 item 的 `watermarkEnabled`。
- [x] 使用 `getGenerationAssetUrl(item.generationNo, "download-qr", ...)`。
- [x] 下载文件名追加二维码标识。
- [x] 新增 `downloadSelectedImageVariantWithQr()`。
- [x] 当前选中图为空时使用第一张成功图兜底。
- [x] 把二维码下载回调传给历史详情里的 `GenerationVariantPanel`。
- [x] 普通 `downloadVariantItem()` 不改语义。
- [x] 普通 `downloadImageGroupItems()` 不接二维码，第一版保持原逻辑。

验收层面：

- [x] 历史候选图详情里可以下载当前图的二维码版本。
- [x] 历史里普通下载全部仍保持普通图。
- [x] 用户切换候选图后，二维码下载对应切换后的图。

### 6.4 `components/generation/batch-topic-variant-card.tsx`

代码层面：

- [x] 从 `lucide-react` 引入 `QrCode` 或合适图标。
- [x] 新增 `selectedDownloadQrUrl`。
- [x] `selectedDownloadQrUrl` 使用 `mode=download-qr`。
- [x] 保留 `selectedDownloadUrl` 普通下载。
- [x] 有 `selectedItem` 时显示二维码下载入口。
- [x] 二维码下载入口使用 `<a href=... download=...>`。
- [x] 下载文件名追加二维码标识。
- [x] 按钮文案控制长度。
- [x] 不改变候选图选择逻辑。
- [x] 不改变“打开音频网站”逻辑。
- [x] 不改变“图片有误”逻辑。

验收层面：

- [x] 批量主题卡的已选图可以下载二维码版本。
- [x] 批量主题卡的普通下载仍可用。
- [x] 没有可用图时不显示二维码下载入口。
- [x] 按钮在卡片内不明显溢出。

### 6.5 `components/generation/batch-generation-card.tsx`

代码层面：

- [x] 第一版可以暂不改此组件。
- [x] 如果改动，必须保持普通下载入口不变。
- [x] 如果新增二维码下载按钮，文案必须短，避免卡片拥挤。
- [x] 如果空间不足，优先不加，避免破坏列表布局。

验收层面：

- [x] 第一版即使此处没有二维码按钮，用户仍可在详情或主题卡下载二维码图。
- [x] 批量列表卡片不会因为新增按钮变得拥挤混乱。

## 7. 打开音频网站入口统一

### 7.1 `GenerationVariantPanel`

代码层面：

- [x] `打开音频网站` 链接继续指向 `/audio-card/{generationNo}`。
- [x] 链接继续使用 `target="_blank"`。
- [x] 链接增加或保留 `rel="noreferrer"`。
- [x] 不改成当前页跳转。

验收层面：

- [x] 从单张生成结果打开音频网站时是新页面。
- [x] 当前生成工作台状态不被新页面替换。

### 7.2 `BatchTopicVariantCard`

代码层面：

- [x] `打开音频网站` 链接继续指向已选图 generationNo。
- [x] 链接继续使用 `target="_blank"`。
- [x] 链接增加或保留 `rel="noreferrer"`。
- [x] 不改成当前页跳转。

验收层面：

- [x] 从批量主题卡打开音频网站时是新页面。
- [x] 批量结果页当前状态不被新页面替换。

### 7.3 历史详情入口

代码层面：

- [x] 如果历史详情通过 `GenerationVariantPanel` 展示，则复用其新窗口打开行为。
- [x] 如果存在其他 `/audio-card/` 链接，统一加 `target="_blank"`。
- [x] 如果存在其他 `/audio-card/` 链接，统一加 `rel="noreferrer"`。

验收层面：

- [x] 从历史详情打开音频网站时是新页面。
- [x] 历史列表和弹窗状态不被音频页替换。

## 8. 音频页验收清单

### 8.1 页面内容验收

- [x] 页面顶部显示站点品牌。
- [x] 页面顶部显示登录态或登录入口。
- [x] 已登录用户能看到用户菜单。
- [x] 页面主体没有返回历史按钮。
- [x] 页面主体没有 generationNo 文本。
- [x] 页面主体没有质量分。
- [x] 页面主体没有 OCR 诊断统计。
- [x] 页面主体没有刷新按钮。
- [x] 页面主体没有普通详情标题区。
- [x] 页面主体以图片为核心。
- [x] 图片接近全屏展示。
- [x] 图片没有被厚重卡片包裹。

### 8.2 图片热区验收

- [x] 图片中的可点击单词区域存在。
- [x] 鼠标移到可点击单词区域显示手型。
- [x] 鼠标移到可点击单词区域不显示边框。
- [x] 鼠标移到可点击单词区域不显示半透明底色。
- [x] 点击后不留下明显预选框。
- [x] 点击图片单词能触发播放逻辑。
- [x] 没有热区数据时图片仍正常展示。

### 8.3 单词列表验收

- [x] 右侧可以看到单词列表。
- [x] 单词列表可以隐藏。
- [x] 单词列表隐藏后可以再次打开。
- [x] 单词列表项显示英文。
- [x] 单词列表项显示音标。
- [x] 单词列表项显示中文释义。
- [x] 单词列表项没有 checkbox。
- [x] 单词列表项没有勾选框。
- [x] 单词列表项没有丑的预选框。
- [x] 鼠标移动到列表项显示手型。
- [x] 点击列表项能触发播放逻辑。
- [x] 列表为空时有简洁提示。

### 8.4 响应式验收

- [x] 桌面端右侧列表不遮挡顶部栏。
- [x] 桌面端右侧列表不明显遮挡图片主体。
- [x] 桌面端隐藏列表后图片视觉更聚焦。
- [x] 手机端页面不横向滚动。
- [x] 手机端侧栏宽度不超过视口。
- [x] 手机端隐藏/展开按钮可点击。
- [x] 图片在手机端仍完整显示。

## 9. 二维码下载验收清单

### 9.1 下载入口验收

- [x] 单张生成结果有普通下载入口。
- [x] 单张生成结果有带二维码下载入口。
- [x] 历史详情有普通下载入口。
- [x] 历史详情有带二维码下载入口。
- [x] 批量主题已选图有普通下载入口。
- [x] 批量主题已选图有带二维码下载入口。
- [x] 没有成功图片时不显示二维码下载入口。
- [x] 批量 ZIP 下载入口不被误改成二维码下载。

### 9.2 下载图片内容验收

- [x] 带二维码下载图包含原词卡图片。
- [x] 带二维码下载图包含二维码。
- [x] 二维码位于追加区域或不遮挡原图的位置。
- [x] 原图中的单词和插画不被二维码遮住。
- [x] 二维码旁有短提示文案。
- [x] 下载图文件格式为 PNG。
- [x] 文件名能看出是二维码版本。

### 9.3 权限与链接验收

- [x] 二维码 URL 指向 `/audio-card/{generationNo}`。
- [x] 二维码 URL 不包含数据库内部 ID。
- [x] 二维码 URL 不包含用户 ID。
- [x] 二维码 URL 不包含 root/source generation ID。
- [x] 二维码下载仍要求登录。
- [x] 二维码下载仍校验图片属于当前用户。

## 10. 代码一致性收尾

### 10.1 组件调用一致性

代码层面：

- [x] 所有 `GenerationVariantPanel` 调用点适配新增可选 prop。
- [x] 没有调用点因为新增 prop 变成必填而报类型错误。
- [x] `InteractiveGenerationImage` 所有调用点适配新增可选 prop。
- [x] 没有调用点被迫改变现有 hover 行为。
- [x] `getGenerationAssetUrl` 所有调用点仍传合法 mode。
- [x] 新增 `download-qr` 只在需要二维码下载的入口使用。

验收层面：

- [x] 新增能力不会扩大到不该出现的页面。
- [x] 旧页面的基础预览和下载行为保持一致。

### 10.2 文案一致性

代码层面：

- [x] 二维码下载按钮文案统一。
- [x] 普通下载按钮文案不被改乱。
- [x] 音频页侧栏文案简洁。
- [x] 空状态文案不包含技术细节。
- [x] 错误文案不暴露内部堆栈。
- [x] 二维码 footer 文案不冗长。

验收层面：

- [x] 用户能理解普通下载和二维码下载的区别。
- [x] 用户能理解右侧列表是可播放单词列表。
- [x] 页面没有多余解释性大段文字。

### 10.3 文件范围确认

代码层面：

- [x] `docs/audio-card-fullscreen-qr-implementation-plan.md` 不需要改动，除非实现中发现方案必须修正。
- [x] `docs/audio-card-fullscreen-qr-implementation-checklist.md` 随实现进度更新勾选状态。
- [x] `app/audio-card/[generationNo]/page-client.tsx` 承担页面全屏化和播放状态。
- [x] `components/generation/interactive-generation-image.tsx` 承担热区模式和外部播放回调。
- [x] `components/generation/audio-card-word-list.tsx` 承担单词列表展示，如果选择新增组件。
- [x] `lib/generation-assets.ts` 承担资源 URL mode 类型扩展。
- [x] `app/api/generations/[generationNo]/asset/route.ts` 承担下载模式路由。
- [x] `src/server/services/watermark-render-service.ts` 承担二维码图渲染。
- [x] `components/generation/generation-variant-panel.tsx` 承担单张详情入口。
- [x] `components/workbench.tsx` 承担工作台下载回调。
- [x] `app/dashboard/history/page.tsx` 承担历史详情下载回调。
- [x] `components/generation/batch-topic-variant-card.tsx` 承担批量主题卡下载入口。

验收层面：

- [x] 改动范围集中在音频页、交互图片、下载资源和下载入口。
- [x] 没有为了本需求改动生成模型、OCR、账务、会员、支付等无关模块。

## 11. 第一版完成定义

代码层面：

- [x] 后端支持 `mode=download-qr`。
- [x] 后端二维码下载复用受保护图片资源。
- [x] 后端二维码下载保留水印规则。
- [x] 后端二维码下载输出 PNG。
- [x] 前端 URL helper 支持 `download-qr`。
- [x] 音频页全屏化完成。
- [x] 音频页右侧单词列表完成。
- [x] 音频页单词列表可隐藏。
- [x] 音频页图片热区 invisible 模式完成。
- [x] 图片热区和右侧列表共享播放逻辑。
- [x] 单张生成结果接入二维码下载。
- [x] 历史详情接入二维码下载。
- [x] 批量主题已选图接入二维码下载。
- [x] 打开音频网站入口统一新窗口打开。

验收层面：

- [x] 用户打开音频页后看到接近全屏的词卡图片。
- [x] 顶部登录状态和品牌仍在。
- [x] 用户可以隐藏右侧单词列表。
- [x] 用户可以点击图片中的单词播放音频。
- [x] 用户可以点击右侧列表中的单词播放音频。
- [x] 图片热区 hover 不出现丑的预选框。
- [x] 用户可以下载普通图片。
- [x] 用户可以下载带二维码图片。
- [x] 二维码进入当前具体词卡的音频页。
- [x] 第一版不承诺批量 ZIP 内每张图都带二维码。

