# 音频词卡全屏页与二维码下载改造实施方案

## 1. 背景

当前系统已经完成了“生成图片后识别词卡单词热区，并在 `/audio-card/[generationNo]` 页面点击图片单词播放发音”的基础能力。

现在要把这个能力整理成更接近实际用户使用的页面：

- 用户从生成结果、批量结果、历史记录里打开音频网站后，看到的是一张接近全屏的词卡图片。
- 页面顶部仍然保留站点身份和登录状态，例如“词卡工坊”、余额、用户菜单。
- 音频网站内的功能必须登录后使用。
- 页面主体不要展示无关信息，不要出现“返回历史、编号、质量分、刷新”等管理型内容。
- 右侧可以展示单词列表，用户也可以隐藏。
- 点击右侧单词列表中的单词可以播放发音。
- 鼠标移到图片里的单词热区时只显示手型，不展示边框、底色、预选框。
- 下载图片时新增一个“带二维码”的模式，二维码指向当前具体单词卡网站，用户长按或扫码后可以进入这个词卡页面。

本文档只写实施方案，不直接修改业务代码。

## 2. 当前代码现状

### 2.1 主页面结构

入口文件：

- `app/page.tsx`
- `components/workbench.tsx`
- `components/site-header.tsx`

`app/page.tsx` 当前结构是：

```tsx
<main className="min-h-screen bg-background">
  <SiteHeader />
  <Workbench />
  <EnterpriseCustomizationFloat />
</main>
```

这说明首页顶部登录状态和品牌展示已经统一由 `SiteHeader` 提供。

`SiteHeader` 当前包含：

- 品牌入口：`BrandLockup`
- 未登录时：登录按钮
- 已登录时：credits 余额、用户头像下拉、控制台、设置、充值、退出登录
- `Powered by Youmanlu`

这次音频页也应该继续复用 `SiteHeader`，不要另做一套顶部栏。

### 2.2 音频词卡页

相关文件：

- `app/audio-card/[generationNo]/page.tsx`
- `app/audio-card/[generationNo]/page-client.tsx`

当前 `/audio-card/[generationNo]` 已经使用：

```tsx
<SiteHeader />
<RequireAuth>
  ...
</RequireAuth>
```

这意味着：

- 页面顶部已经保留登录状态。
- 页面内容需要登录后才能看。
- 未登录用户会被 `RequireAuth` 跳转到 `/login?next=...`。

当前音频页还展示了以下非目标内容：

- 返回生成历史
- 大标题
- generationNo
- 可点击发音词数量
- 质量分
- OCR 修正、缺失、额外统计
- 刷新按钮
- 下载图片按钮
- 有边框和圆角的图片容器
- 右侧列表只是展示文字，不能播放音频

这些都需要按本次需求收敛。

### 2.3 图片热区组件

相关文件：

- `components/generation/interactive-generation-image.tsx`

当前它负责：

- 显示图片。
- 根据 `interactiveMap.words` 渲染透明按钮热区。
- 点击热区播放发音。
- 没有 `interactiveMap` 时回退到 `GenerationPreviewImage`。
- 可选启用大图预览。

当前热区按钮样式包含：

```tsx
"absolute rounded-md border border-transparent bg-primary/0 transition ..."
"hover:border-primary/50 hover:bg-primary/10"
isActive ? "border-primary/60 bg-primary/15" : ""
```

这就是用户觉得“预选框很丑”的来源。

### 2.4 单词列表数据

类型定义：

- `types/generator.ts`

核心数据结构：

```ts
export interface GenerationInteractiveWordPayload {
  expectedEn: string
  ocrText: string
  status: 1 | 2
  correctedEn: string
  ipa: string
  zh: string
  box: NormalizedBox
  hotspotBox: NormalizedBox
  rawBox: PixelBox
  ocrIds: string[]
  confidence: number
  audioUrl: string
  reason?: string
}
```

右侧单词列表和图片热区都应该基于这同一份数据播放音频。

### 2.5 打开音频网站入口

当前已经存在打开音频网站的入口：

- `components/generation/generation-variant-panel.tsx`
- `components/generation/batch-topic-variant-card.tsx`

两处目前都使用：

```tsx
<Link
  href={`/audio-card/${encodeURIComponent(selectedItem.generationNo)}`}
  target="_blank"
>
  打开音频网站
</Link>
```

还需要检查历史弹窗、批量卡片、下载列表等是否需要补入口或统一 `rel="noreferrer"`。

### 2.6 下载图片接口

相关文件：

- `lib/generation-assets.ts`
- `app/api/generations/[generationNo]/asset/route.ts`
- `src/server/services/watermark-render-service.ts`

当前前端通过：

```ts
getGenerationAssetUrl(generationNo, "download", watermark)
```

拼出下载地址：

```txt
/api/generations/{generationNo}/asset?mode=download
```

服务端下载逻辑在：

```ts
if (mode === "download") {
  const { asset, fileName } = await resolveGenerationDownloadAsset(record, user)
  ...
}
```

`resolveGenerationDownloadAsset(record, user)` 当前会：

1. 解析是否需要水印。
2. 读取图片资源。
3. 返回图片 buffer 和文件名。

这次带二维码下载应该复用这条链路，保证：

- 该加机构水印时仍然加机构水印。
- 二维码下载不影响原始下载。
- 不额外暴露未授权图片。

### 2.7 二维码依赖

`package.json` 已经安装：

```json
"qrcode": "^1.5.4",
"@types/qrcode": "^1.5.6"
```

因此不需要新增依赖。

项目里也已经在充值和会员页面用过 `QRCode.toDataURL`，说明运行环境已经可用。

## 3. 目标与非目标

### 3.1 本次目标

1. 音频词卡页进入后就是全屏图片体验。
2. 顶部仍展示登录状态和“词卡工坊”等站点信息。
3. 除顶部站点栏、图片、可隐藏单词列表、必要的悬浮控制之外，不展示其他内容。
4. 右侧单词列表可以显示、隐藏。
5. 点击右侧单词可以播放音频。
6. 图片热区 hover 只显示手型，不显示边框、底色、预选框。
7. 原来的“打开音频网站”入口继续新窗口打开。
8. 下载图片新增“带二维码”模式。
9. 二维码指向当前具体词卡页。
10. 音频页和下载接口继续要求登录。

### 3.2 明确非目标

本次不做：

- 不做公开分享页。
- 不做免登录扫码访问。
- 不做学生无需登录的访问链路。
- 不改生成图片模型。
- 不改 OCR 或单词匹配逻辑。
- 不重做首页视觉。
- 不移除现有普通下载能力。
- 不新增 npm 依赖。

### 3.3 权限边界

当前 `/audio-card/[generationNo]` 和 `/api/generations/[generationNo]/asset` 都依赖登录态，并且按当前用户查询生成记录。

因此二维码扫码后的行为是：

- 已登录且是该图片所属用户：进入词卡页。
- 未登录：跳转登录页，登录后回到该词卡页。
- 已登录但不是该图片所属用户：无法读取。

这符合“里面的功能必须要登录”的要求。

如果未来想让二维码给家长或学生直接扫码听发音，需要另起一个分享模式，例如：

```txt
/share/audio-card/{generationNo}?token=...
```

但这和本次“必须登录”方向相反，不放进本次 MVP。

## 4. 推荐整体方案

### 4.1 页面层

改造 `app/audio-card/[generationNo]/page-client.tsx`：

- 保留 `<SiteHeader />`。
- 保留 `<RequireAuth>`。
- 删除页面内部标题区。
- 主体改为 `height: calc(100dvh - headerHeight)` 的视觉工作区。
- 左侧或中间为图片展示区，占满可用空间。
- 右侧为可隐藏单词列表。
- 没有单词数据时，不展示大块提示，只在侧栏内低调显示“暂无单词数据”。
- 加一个悬浮按钮用于打开/隐藏单词列表。

建议布局：

```tsx
<div className="min-h-screen bg-background">
  <SiteHeader />
  <RequireAuth>
    <main className="relative h-[calc(100dvh-4rem)] overflow-hidden bg-background">
      <section className="absolute inset-0 ...">
        <InteractiveGenerationImage ... variant="immersive" />
      </section>

      <button>显示/隐藏单词列表</button>

      {wordListOpen ? (
        <aside>单词列表</aside>
      ) : null}
    </main>
  </RequireAuth>
</div>
```

注意：`SiteHeader` 当前 `min-h-16`，也就是大约 `4rem`。如果后续 header 高度变化，可以改成 CSS 变量，但 MVP 可以先使用 `h-[calc(100dvh-4rem)]`。

### 4.2 热区播放逻辑

当前播放逻辑写在 `InteractiveGenerationImage` 内部：

- `getAudioLabel`
- `getAudioUrl`
- `playWord`
- `activeWord`
- `playMessage`
- `audioRef`

为了让右侧单词列表也能播放音频，有两种方案。

#### 方案 A：播放逻辑提升到音频页

把播放逻辑从 `InteractiveGenerationImage` 抽到 `AudioCardPageClient`。

新增 props：

```ts
type InteractiveGenerationImageProps = {
  ...
  activeWordKey?: string | null
  onWordClick?: (word: GenerationInteractiveWordPayload) => void
  hotspotVariant?: "visible" | "invisible"
}
```

优点：

- 图片热区和右侧列表共享同一个播放状态。
- 右侧列表可以显示“正在播放”的轻微状态。
- 逻辑更集中，后续容易维护。

缺点：

- `InteractiveGenerationImage` 改动稍多。

#### 方案 B：保留图片内部播放，音频页单独实现播放

在 `AudioCardPageClient` 内再写一套 `playWord`。

优点：

- 改动最少。
- 可以快速上线。

缺点：

- 播放 URL、label、失败提示逻辑重复。
- 两边 active 状态不同步。

推荐：**方案 A**。

原因：这不是一次性功能，右侧列表、图片热区、未来可能的键盘选择都需要共享播放状态。现在抽出来成本不高。

### 4.3 热区样式

`InteractiveGenerationImage` 增加样式模式：

```ts
hotspotVariant?: "subtle" | "invisible"
```

默认保留现有行为，避免影响首页、历史页、批量页中原来的预览体验。

音频页传：

```tsx
hotspotVariant="invisible"
```

`invisible` 模式下按钮样式：

```tsx
className={cn(
  "absolute border border-transparent bg-transparent",
  "cursor-pointer",
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary/60",
)}
```

不要再包含：

- `hover:border-primary/50`
- `hover:bg-primary/10`
- active 时的 `border-primary/60`
- active 时的 `bg-primary/15`

鼠标效果只保留：

```css
cursor: pointer;
```

可访问性说明：

- 鼠标 hover 不显示框。
- 键盘 focus 仍建议保留一个很轻的 focus outline，因为完全不可见会影响键盘用户。
- 如果产品明确要求键盘 focus 也不可见，需要另做 `sr-only` 状态说明，但不推荐。

### 4.4 右侧单词列表

新增一个内部组件或独立组件。

推荐新增：

```txt
components/generation/audio-card-word-list.tsx
```

也可以先内联在 `page-client.tsx`，但长期看独立组件更清晰。

建议组件签名：

```ts
type AudioCardWordListProps = {
  words: GenerationInteractiveWordPayload[]
  open: boolean
  activeWordKey?: string | null
  onClose: () => void
  onWordClick: (word: GenerationInteractiveWordPayload) => void
}
```

单词 key 建议统一成：

```ts
function getWordKey(word: GenerationInteractiveWordPayload) {
  return `${word.expectedEn}-${word.ocrIds.join("-")}`
}
```

单词显示：

- 主行：`correctedEn`
- 副行：`ipa · zh`
- 状态角标：只有 `status === 2` 时显示“已修正”
- 点击播放
- hover 显示手型和轻微背景变化
- 不展示 checkbox
- 不展示预选框

示例结构：

```tsx
<button
  type="button"
  className="group flex w-full cursor-pointer items-start justify-between gap-3 px-3 py-2 text-left transition hover:bg-foreground/5"
  onClick={() => onWordClick(word)}
>
  <span>
    <span>{word.correctedEn}</span>
    <span>{word.ipa} · {word.zh}</span>
  </span>
  {active ? <Volume2 /> : null}
</button>
```

视觉原则：

- 侧栏可以是半透明深/浅底，不能像后台管理卡片。
- 列表项不要用大块圆角卡片堆叠。
- 当前播放状态可以轻微高亮，但不要像选中复选框。
- 滚动区域要限制高度，避免超出页面。

### 4.5 侧栏显示/隐藏

状态放在 `AudioCardPageClient`：

```ts
const [wordListOpen, setWordListOpen] = useState(true)
```

桌面端：

- 默认打开。
- 右侧固定宽度，建议 `18rem` 到 `20rem`。
- 收起后图片区域自动占满。

移动端：

- 默认收起更合适。
- 可以用固定定位从右侧滑出，也可以用现有 `Sheet`。
- 为了推进快，先使用普通 `aside` + responsive class，不引入新的交互库。

推荐 MVP 行为：

- 初始值用 viewport 判断不值得复杂化。
- 直接默认打开。
- 在小屏上侧栏使用 `absolute right-3 top-3 bottom-3 w-[min(20rem,calc(100vw-1.5rem))]`，用户可以关闭。

如果要更精细：

```ts
const isMobile = useMobile()
const [wordListOpen, setWordListOpen] = useState(!isMobile)
```

项目已有：

- `hooks/use-mobile.ts`
- `components/ui/use-mobile.tsx`

但 MVP 可以避免引入新的状态复杂度。

### 4.6 下载带二维码

新增一个下载模式，不替换原模式：

```txt
mode=download
mode=download-qr
```

前端 helper 改为：

```ts
export function getGenerationAssetUrl(
  generationNo: string,
  mode: "preview" | "download" | "download-qr",
  watermark?: ...
)
```

服务端接口：

```ts
if (mode === "download-qr") {
  const publicOrigin = getPublicAppOrigin(request)
  const audioCardUrl = `${publicOrigin}/audio-card/${encodeURIComponent(generationNo)}`
  const { asset, fileName } = await resolveGenerationQrDownloadAsset(
    record,
    user,
    audioCardUrl,
  )
  ...
}
```

新增服务函数：

```ts
export async function resolveGenerationQrDownloadAsset(
  record: GenerationRecordRow,
  user: UserRow,
  audioCardUrl: string,
) {
  const baseAssetUrl = await resolveGenerationAssetUrl(record, user)
  const baseAsset = await resolveImageAsset(baseAssetUrl)
  const rendered = await renderQrDownloadImage(baseAsset.buffer, {
    topic: record.topic,
    audioCardUrl,
  })

  return {
    asset: {
      buffer: rendered,
      mediaType: "image/png",
    },
    fileName: `${sanitizeDownloadFileName(record.topic)}-qr.png`,
  }
}
```

实现位置建议：

- 放在 `src/server/services/watermark-render-service.ts`

原因：

- 这个文件已经负责“下载前如何渲染图片资产”。
- 二维码下载同样是下载前渲染。
- 可以复用水印后的图片作为基础图。

### 4.7 二维码图片布局

不要把二维码直接覆盖在原图上。

推荐做法：在图片底部追加白色信息条。

原因：

- 不遮挡词卡里的文字和插画。
- 老师下载后打印、分享也更清楚。
- 二维码区域可以有固定留白，扫码成功率更高。

渲染步骤：

1. 读取基础图尺寸。
2. 把基础图旋转归正并转 PNG。
3. 生成二维码 PNG。
4. 创建一个新画布：

```txt
宽度 = 原图宽度
高度 = 原图高度 + footerHeight
背景 = 白色
```

5. 把原图放在顶部。
6. 把 footer 背景和说明文字放在底部。
7. 把二维码放在 footer 右侧。
8. 输出 PNG。

尺寸建议：

```ts
const footerHeight = clamp(Math.round(imageHeight * 0.16), 120, 220)
const qrSize = clamp(Math.round(footerHeight * 0.72), 88, 160)
const horizontalPadding = clamp(Math.round(imageWidth * 0.04), 24, 64)
```

footer 文案建议：

```txt
长按扫码听发音
打开这张单词卡的互动音频页面
```

可以附带主题名：

```txt
{topic}
```

注意：

- 生成图可能是 9:16、3:4、16:9 等比例，footer 高度要按图片高度和上下限计算。
- 二维码需要有足够白边，`QRCode.toBuffer` 可设置 `margin: 1` 或 `margin: 2`。
- 中文 SVG 文本在 sharp 环境里通常可渲染，但不同服务器字体可能不同。若担心字体问题，文案可以尽量短，或只使用二维码和英文短文本。

推荐 `QRCode.toBuffer`：

```ts
const qrBuffer = await QRCode.toBuffer(audioCardUrl, {
  type: "png",
  errorCorrectionLevel: "M",
  margin: 1,
  scale: 8,
  color: {
    dark: "#111111",
    light: "#ffffff",
  },
})
```

### 4.8 前端下载入口

单张生成结果：

- 文件：`components/generation/generation-variant-panel.tsx`
- 当前按钮：`下载当前图`
- 新增按钮：`下载带二维码`

建议不要把按钮堆太多。可以有两个推进方案。

#### 快速方案

在现有按钮旁边加一个 outline 按钮：

```txt
下载当前图
下载带二维码
```

优点：

- 最快。
- 用户明确。

缺点：

- 按钮会变多。

#### 更清爽方案

把下载做成 dropdown：

```txt
下载
  - 原图
  - 带二维码
```

优点：

- 更干净。

缺点：

- 改动稍多。

推荐 MVP：先用快速方案。后续如果按钮多，再合并成菜单。

需要改 `GenerationVariantPanel` props：

```ts
onDownloadCurrent?: () => void
onDownloadCurrentWithQr?: () => void
```

`Workbench` 中新增：

```ts
function handleDownloadWithQr() {
  ...
  link.href = getGenerationAssetUrl(selectedResult.generationNo, "download-qr", ...)
  link.download = ...
}
```

历史详情页：

- 文件：`app/dashboard/history/page.tsx`
- 它也复用 `GenerationVariantPanel`
- 需要传入 `onDownloadCurrentWithQr`

批量主题卡：

- 文件：`components/generation/batch-topic-variant-card.tsx`
- 当前有 `下载已选图`
- 可新增 `下载带二维码`

普通批量卡：

- 文件：`components/generation/batch-generation-card.tsx`
- 当前有 `下载`
- 可以先只把详情页和主题卡做全，普通列表后续跟进。

### 4.9 批量 ZIP 是否支持二维码

本次可以分两阶段。

#### MVP 阶段

只支持单张图片下载带二维码：

- 单张结果页的当前图
- 历史详情弹窗里的当前候选图
- 批量主题卡里的已选图
- 音频页自身的悬浮下载入口，如果保留

不改批量 ZIP。

理由：

- 二维码是“具体单词网站”的入口，单张图和二维码一一对应最清楚。
- ZIP 导出牵涉 `generation-batch-export-service.ts` 缓存、导出记录、模式去重、文件名、过期清理，改动面更大。
- 先把单张链路打通，风险最小。

#### 后续增强

如果确实需要“下载已选图 ZIP，里面每张都带二维码”，再改：

- `GenerationBatchExportMode` 增加模式，或新增 `qrEnabled` 字段。
- `createGenerationBatchExport` 的缓存匹配条件加入 `qrEnabled`。
- `processGenerationBatchExport` 每个 item 调用 QR 渲染函数。
- ZIP 文件名加 `qr` 标识。

建议后续不要把 QR 作为 `mode` 混入 `selected/all_success`，更清晰的是：

```ts
mode: "selected" | "all_success"
qrEnabled: boolean
```

但这需要数据库字段支持，不适合第一版快速推进。

## 5. 文件级改动清单

### 5.1 `components/generation/interactive-generation-image.tsx`

目标：

- 支持外部传入播放回调。
- 支持隐藏热区视觉样式。
- 保持现有页面默认行为不变。

建议改动：

1. 导出或内部复用 `getAudioLabel`、`getAudioUrl`。
2. 新增 props：

```ts
hotspotVariant?: "subtle" | "invisible"
activeWordKey?: string | null
onWordClick?: (word: GenerationInteractiveWordPayload) => void
```

3. 新增 helper：

```ts
function getWordKey(item: GenerationInteractiveWordPayload) {
  return `${item.expectedEn}-${item.ocrIds.join("-")}`
}
```

4. 点击热区时：

```ts
if (onWordClick) {
  onWordClick(item)
} else {
  playWord(item)
}
```

5. active 判断：

```ts
const isActive = activeWordKey
  ? activeWordKey === getWordKey(item)
  : activeWord === item.expectedEn
```

6. 样式按 `hotspotVariant` 分支。

兼容要求：

- 默认 `hotspotVariant="subtle"`，保证首页/历史页仍有 hover 提示。
- 只有音频页用 `invisible`。

### 5.2 `app/audio-card/[generationNo]/page-client.tsx`

目标：

- 页面改成全屏图。
- 右侧列表可隐藏。
- 列表点击播放。
- 去掉无关内容。

建议改动：

1. 删除 `ArrowLeft`、`Download`、`RefreshCw` 等不再需要的导入。
2. 视情况新增图标：

```ts
import { List, PanelRightClose, PanelRightOpen, Volume2, Loader2 } from "lucide-react"
```

3. 新增状态：

```ts
const [wordListOpen, setWordListOpen] = useState(true)
const [activeWordKey, setActiveWordKey] = useState<string | null>(null)
const [playMessage, setPlayMessage] = useState("")
const audioRef = useRef<HTMLAudioElement | null>(null)
const activeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
```

4. 新增 `playWord`：

```ts
function playWord(word: GenerationInteractiveWordPayload) {
  const audio = audioRef.current ?? new Audio()
  audioRef.current = audio
  audio.pause()
  audio.currentTime = 0
  audio.src = getAudioUrl(word)
  setActiveWordKey(getWordKey(word))
  setPlayMessage(`正在播放 ${getAudioLabel(word)}`)
  ...
}
```

5. 卸载时停止音频和 timer。
6. 主体布局改为全屏。
7. `InteractiveGenerationImage` 传入：

```tsx
hotspotVariant="invisible"
activeWordKey={activeWordKey}
onWordClick={playWord}
```

8. 右侧列表按钮：

```tsx
onClick={() => playWord(word)}
```

9. 页面只保留加载、错误、图片主体。

错误状态建议：

- 加载：居中 spinner。
- 错误：居中一句错误信息。
- 没图片：居中一句“图片尚未生成完成”。

不要再把错误状态做成大后台卡片。

### 5.3 `components/generation/audio-card-word-list.tsx`

目标：

- 把右侧列表从页面里拆出去，避免 `page-client.tsx` 过长。

建议新增：

```txt
components/generation/audio-card-word-list.tsx
```

核心 props：

```ts
type AudioCardWordListProps = {
  words: GenerationInteractiveWordPayload[]
  activeWordKey?: string | null
  onWordClick: (word: GenerationInteractiveWordPayload) => void
  onClose: () => void
}
```

实现要点：

- 使用 `<aside>` 包裹。
- 顶部只显示“单词列表”和数量。
- 每一项是 `<button>`。
- hover 显示手型。
- 不使用 checkbox。
- 不展示选择框。
- `aria-label` 写清楚播放哪个单词。
- 列表为空时显示一句短提示。

### 5.4 `lib/generation-assets.ts`

目标：

- 支持新的资源模式。

改动：

```ts
mode: "preview" | "download" | "download-qr"
```

不需要改函数调用方式。

### 5.5 `app/api/generations/[generationNo]/asset/route.ts`

目标：

- 新增 `download-qr` 分支。

建议改动：

1. 引入：

```ts
import { getPublicAppOrigin } from "@/src/server/utils/app-origin"
import {
  resolveGenerationDownloadAsset,
  resolveGenerationAssetUrl,
  resolveGenerationQrDownloadAsset,
} from "@/src/server/services/watermark-render-service"
```

2. 读取 mode 后增加：

```ts
if (mode === "download-qr") {
  const origin = getPublicAppOrigin(request)
  const audioCardUrl = `${origin}/audio-card/${encodeURIComponent(generationNo)}`
  const { asset, fileName } = await resolveGenerationQrDownloadAsset(
    record,
    user,
    audioCardUrl,
  )
  const downloadFileName = ...
  return new Response(asset.buffer, ...)
}
```

3. 文件名建议：

```txt
{原文件名去扩展名}-qr.png
```

或者：

```txt
{topic}-qr.png
```

4. headers：

```ts
"Content-Type": "image/png"
"Content-Disposition": attachment
"Cache-Control": "private, no-store"
```

### 5.6 `src/server/services/watermark-render-service.ts`

目标：

- 在服务端渲染带二维码的下载图。

建议新增：

```ts
import QRCode from "qrcode"
```

新增函数：

```ts
async function renderQrDownloadImage(input: {
  baseBuffer: Buffer
  topic: string
  audioCardUrl: string
}) {
  ...
}
```

新增导出：

```ts
export async function resolveGenerationQrDownloadAsset(
  record: GenerationRecordRow,
  user: UserRow,
  audioCardUrl: string,
) {
  ...
}
```

实现细节：

- 先调用 `resolveGenerationAssetUrl(record, user)`，拿到可能已经加水印的图片。
- 再 `resolveImageAsset(assetUrl)` 读取 buffer。
- 用 `sharp` 读取尺寸。
- 用 `QRCode.toBuffer` 生成二维码。
- 用 `sharp(...).resize(...)` 把二维码调整到目标尺寸。
- 用 SVG 画 footer。
- `sharp({ create: ... }).composite(...)` 合成。
- 输出 PNG。

注意事项：

- 不要写入数据库。
- 不要持久化二维码图，先按请求即时生成。
- 不要影响普通下载。
- 如果图片特别大，输出 PNG 可能比原图大，但可以接受；后续可做缓存。

### 5.7 `components/generation/generation-variant-panel.tsx`

目标：

- 新增“下载带二维码”按钮。

建议改动：

1. Props 增加：

```ts
onDownloadCurrentWithQr?: () => void
```

2. 在按钮区域加入：

```tsx
{selectedItem && onDownloadCurrentWithQr ? (
  <Button variant="outline" size="sm" onClick={onDownloadCurrentWithQr}>
    <QrCode className="h-4 w-4" />
    下载带二维码
  </Button>
) : null}
```

需要从 `lucide-react` 引入 `QrCode`。

按钮较多时可以先接受，后续再合并成 dropdown。

### 5.8 `components/workbench.tsx`

目标：

- 单张生成结果支持带二维码下载。

新增函数：

```ts
function handleDownloadWithQr() {
  if (!selectedResult || !user || !isSuccessfulGeneration(selectedResult)) return
  const link = document.createElement("a")
  link.href = getGenerationAssetUrl(selectedResult.generationNo, "download-qr", {
    watermarkVersion: user.watermark.version,
    watermarkEnabled: selectedResult.watermarkEnabled,
  })
  link.download = ...
  document.body.appendChild(link)
  link.click()
  link.remove()
}
```

传给 `GenerationVariantPanel`：

```tsx
onDownloadCurrentWithQr={hasResult ? handleDownloadWithQr : undefined}
```

### 5.9 `app/dashboard/history/page.tsx`

目标：

- 历史详情弹窗中的当前候选图支持带二维码下载。

新增：

```ts
function downloadVariantItemWithQr(item: GenerationVariantPanelItem) {
  ...
  link.href = getGenerationAssetUrl(item.generationNo, "download-qr", ...)
}
```

新增：

```ts
function downloadSelectedImageVariantWithQr() {
  ...
}
```

传给 `GenerationVariantPanel`：

```tsx
onDownloadCurrentWithQr={downloadSelectedImageVariantWithQr}
```

### 5.10 `components/generation/batch-topic-variant-card.tsx`

目标：

- 批量主题中的已选图支持带二维码下载。

新增：

```ts
const selectedDownloadQrUrl = selectedItem
  ? getGenerationAssetUrl(selectedItem.generationNo, "download-qr", ...)
  : null
```

按钮：

```tsx
<a href={selectedDownloadQrUrl} download={...}>
  <QrCode />
  二维码图
</a>
```

注意按钮文案不要太长，避免移动端挤爆。可用：

```txt
二维码图
```

或：

```txt
带码下载
```

### 5.11 `components/generation/batch-generation-card.tsx`

目标：

- 普通批量卡片是否加二维码下载按钮。

建议：

- 如果页面空间够，加。
- 如果空间不够，先不加，把二维码下载放在详情和主题卡里。

MVP 可以暂缓这一处，因为用户最常用的是已选图和详情页。

## 6. 快速推进顺序

### 阶段 1：锁定后端下载能力

先实现 `download-qr`，因为这是独立能力，前端按钮只是入口。

步骤：

1. 改 `lib/generation-assets.ts` 支持 `"download-qr"`。
2. 改 `watermark-render-service.ts` 增加二维码渲染函数。
3. 改 `asset/route.ts` 增加 `mode === "download-qr"`。
4. 用浏览器或接口访问：

```txt
/api/generations/{generationNo}/asset?mode=download-qr
```

验证：

- 返回 `image/png`。
- 文件能打开。
- 二维码在底部，不遮挡原图。
- 扫码指向 `/audio-card/{generationNo}`。
- 未登录不能下载。

### 阶段 2：改音频页全屏体验

步骤：

1. 抽播放逻辑或新增共享播放回调。
2. 改 `InteractiveGenerationImage` 支持 invisible 热区。
3. 改 `AudioCardPageClient` 主体布局。
4. 新增或内联单词列表。
5. 接上右侧列表点击播放。
6. 接上显示/隐藏侧栏。

验证：

- 登录后进入音频页，只看到顶部栏、图片、右侧单词列表。
- 没有返回历史、编号、质量分等杂项。
- 点击图片单词能播放。
- 点击右侧列表单词能播放。
- 图片热区 hover 只显示手型。
- 右侧列表能隐藏和再次打开。
- 小屏不出现横向撑爆。

### 阶段 3：接入前端下载按钮

步骤：

1. `GenerationVariantPanel` 增加 `onDownloadCurrentWithQr`。
2. `Workbench` 传入二维码下载函数。
3. `HistoryPage` 传入二维码下载函数。
4. `BatchTopicVariantCard` 增加二维码下载链接。

验证：

- 单张生成完成后可以下载原图。
- 单张生成完成后可以下载带二维码图。
- 历史详情里当前图可以下载带二维码图。
- 批量主题已选图可以下载带二维码图。
- 原下载功能不受影响。

### 阶段 4：统一外部打开行为

步骤：

1. 检查所有 `/audio-card/` 链接。
2. 确保使用：

```tsx
target="_blank"
rel="noreferrer"
```

3. 如果是普通 `<a>`，同样加上。

验证：

- 从生成结果打开音频网站是新窗口。
- 从批量主题打开音频网站是新窗口。
- 从历史详情打开音频网站是新窗口。

## 7. 验收标准

### 7.1 音频页视觉验收

- 顶部必须显示站点品牌和登录状态。
- 顶部以下主体接近全屏。
- 页面没有返回历史、刷新、质量分、generationNo 等管理信息。
- 图片在可用区域内最大化展示。
- 图片不被右侧列表遮挡到不可用。
- 右侧列表可以隐藏。
- 隐藏后图片区域更宽或视觉上更聚焦。

### 7.2 单词交互验收

- 鼠标移动到图片单词上显示手型。
- 鼠标移动到图片单词上不显示边框。
- 鼠标移动到图片单词上不显示底色。
- 点击图片单词播放音频。
- 点击右侧列表单词播放音频。
- 发音失败时有可访问的状态提示，不需要弹窗打扰用户。
- 列表项 hover 是普通可点击状态，不像 checkbox。

### 7.3 登录验收

- 未登录打开 `/audio-card/{generationNo}` 会跳转登录。
- 登录后能回到目标页面。
- 未登录请求 `mode=download-qr` 不返回图片。
- 其他用户不能下载不属于自己的图片。

### 7.4 二维码下载验收

- 普通下载仍然可用。
- 带二维码下载可用。
- 下载图底部出现二维码和短提示。
- 二维码不遮挡原词卡内容。
- 扫码地址是当前 generationNo 的音频页。
- 如果当前图片启用了机构水印，带二维码下载也保留水印。
- 文件名能区分普通图和二维码图。

### 7.5 回归验收

- 首页生成流程正常。
- 单张候选图切换正常。
- 批量主题候选图切换正常。
- 历史详情弹窗正常。
- 普通预览图 hover 行为不被意外改变，除非明确传了 invisible 模式。

## 8. 测试建议

### 8.1 静态检查

运行：

```bash
npm run lint
```

当前 `lint` 脚本实际包括：

```bash
npm run check:api-contract && npm exec tsc -- --noEmit --pretty false
```

重点看：

- 新增 `download-qr` 类型是否覆盖所有调用。
- `qrcode` import 类型是否正确。
- `GenerationVariantPanel` 新 props 是否所有调用点都兼容。

### 8.2 手动功能测试

准备一条已有成功生成记录，且有 `interactiveMap.words`。

测试路径：

1. 登录。
2. 从生成结果打开音频网站。
3. 从历史详情打开音频网站。
4. 直接打开 `/audio-card/{generationNo}`。
5. 点击图片单词。
6. 点击右侧列表单词。
7. 隐藏和展开单词列表。
8. 下载原图。
9. 下载带二维码图。
10. 扫码或解析二维码地址。

### 8.3 响应式测试

至少检查：

- 1440px 桌面宽度
- 1024px 平板宽度
- 390px 手机宽度

重点：

- 图片没有被压到太小。
- 侧栏没有超出屏幕。
- 按钮文字没有挤压重叠。
- 顶部 header 不被覆盖。

### 8.4 权限测试

1. 退出登录访问音频页。
2. 退出登录访问二维码下载接口。
3. 用另一个账号访问不属于自己的 generationNo。

预期：

- 页面和接口都不泄露图片。

## 9. 风险与处理

### 9.1 中文 SVG 字体渲染差异

风险：

服务端 `sharp` 渲染 SVG 文本时，不同服务器字体环境可能不一致。

处理：

- 文案保持短。
- 字体使用通用 fallback：

```css
font-family: Arial, "Microsoft YaHei", sans-serif;
```

- 如果服务器中文字体不可用，二维码仍然可扫，文案不是核心功能。

### 9.2 PNG 输出体积变大

风险：

无论原图是 jpg/webp，带二维码模式输出 PNG，文件可能更大。

处理：

- MVP 接受。
- 后续可根据原图类型输出 JPEG，但二维码边缘清晰度要测试。

### 9.3 二维码区域影响打印比例

风险：

底部追加 footer 会改变整张图片比例。

处理：

- 这是有意设计，避免遮挡内容。
- 如果用户要求保持原比例，可以新增第二种模式“角标二维码”，但不建议作为默认。

### 9.4 按钮过多

风险：

生成结果区域已经有打开音频网站、下载当前图、下载全部、图片有误、重新生成。再加二维码下载会更挤。

处理：

- MVP 先加按钮，快速验证。
- 后续改成下载 dropdown，把“原图”和“带二维码”收进去。

### 9.5 批量 ZIP 不带二维码

风险：

用户可能以为所有下载都支持二维码。

处理：

- 第一版按钮文案明确是单张图。
- ZIP 暂时保持原逻辑。
- 如果用户明确要 ZIP 内每张带二维码，再做第二阶段数据库/导出服务改造。

## 10. 推荐最小可交付版本

如果要最快推进，建议只做以下内容：

1. `download-qr` 后端接口。
2. 音频页全屏化。
3. 右侧列表点击播放。
4. 图片热区 invisible hover。
5. 单张结果和历史详情增加“下载带二维码”。

暂缓：

- ZIP 带二维码。
- 分享 token。
- 下载 dropdown。
- 复杂移动端抽屉动画。

这样可以在最小改动面内满足核心体验：

- 用户打开就是全屏词卡。
- 登录状态保留。
- 单词列表可用且可隐藏。
- 图片热区不丑。
- 下载图可以带二维码。

## 11. 建议提交拆分

如果后续要按 commit 推进，建议拆成 3 个提交。

### Commit 1：支持二维码下载资源

范围：

- `lib/generation-assets.ts`
- `app/api/generations/[generationNo]/asset/route.ts`
- `src/server/services/watermark-render-service.ts`

验证：

- `mode=download`
- `mode=download-qr`
- 权限

### Commit 2：重做音频词卡页

范围：

- `app/audio-card/[generationNo]/page-client.tsx`
- `components/generation/interactive-generation-image.tsx`
- 可选新增 `components/generation/audio-card-word-list.tsx`

验证：

- 全屏视觉
- 右侧列表
- 图片热区
- 播放发音

### Commit 3：接入下载按钮和打开行为

范围：

- `components/generation/generation-variant-panel.tsx`
- `components/workbench.tsx`
- `app/dashboard/history/page.tsx`
- `components/generation/batch-topic-variant-card.tsx`

验证：

- 单张结果下载
- 历史详情下载
- 批量主题下载
- 新窗口打开音频网站

## 12. Lore Commit Message 模板

如果需要提交，建议使用如下 commit message 结构。

```txt
Make generated vocabulary cards usable as full-screen audio pages

The audio-card route is now treated as the focused playback surface for a
generated card instead of a history/detail view. The page keeps the global
site header and auth guard, moves word playback into the immersive card
surface, and adds a QR download mode so exported images can link back to
their specific audio page.

Constraint: Audio-card functionality must remain login-gated
Constraint: QR downloads must not replace the existing plain image download
Rejected: Public share token route | contradicts the current login-required requirement
Rejected: Overlay QR on top of the card | risks covering generated vocabulary content
Confidence: medium
Scope-risk: moderate
Directive: Do not make QR audio-card links public without adding an explicit share-token access model
Tested: npm run lint
Not-tested: Production server font differences for SVG footer text
```

## 13. 最终执行核对清单

- [ ] 音频页只保留顶部站点栏、图片、右侧单词列表/控制。
- [ ] 顶部登录状态正常展示。
- [ ] 未登录访问音频页会跳转登录。
- [ ] 图片热区 hover 只有手型，没有边框和底色。
- [ ] 点击图片热区能播放音频。
- [ ] 点击右侧单词能播放音频。
- [ ] 右侧单词列表可以隐藏和展开。
- [ ] 单词列表没有 checkbox 或预选框。
- [ ] 普通下载仍然可用。
- [ ] 带二维码下载可用。
- [ ] 二维码指向 `/audio-card/{generationNo}`。
- [ ] 二维码区域不遮挡词卡图片。
- [ ] 单张生成结果有二维码下载入口。
- [ ] 历史详情有二维码下载入口。
- [ ] 批量主题已选图有二维码下载入口。
- [ ] 打开音频网站统一新窗口打开。
- [ ] `npm run lint` 通过。
