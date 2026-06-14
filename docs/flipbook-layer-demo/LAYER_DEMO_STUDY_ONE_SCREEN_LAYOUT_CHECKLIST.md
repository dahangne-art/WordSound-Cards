# Layer Demo Study 一屏固定布局修复 Checklist

本文档用于指导 `/layer-demo/study` 学习页从当前可能出现整页上下滚动的布局，调整为和旧音频单词卡一致的“一屏应用式布局”。

目标不是重新设计学习页功能，而是修正移动端布局边界：

```text
整页固定在 100dvh
页面本身不能上下拉
图片区固定在上方
词表区固定在下方
只有词表内部可以滚动
展开单词详情不能撑高整页
```

参考页面：

```text
http://localhost:3000/audio-card/GEN202604262159586840
```

参考代码：

```text
app/audio-card/[generationNo]/page-client.tsx
components/generation/audio-card-word-list.tsx
components/generation/interactive-generation-image.tsx
```

不包含最终自动化测试执行清单；这里的「验收」只写代码完成后需要人工或联调确认的行为口径。

---

## 1. 范围确认

### 1.1 本次目标

- [x] `/layer-demo/study` 外层改为固定一屏布局。
- [x] 移动端页面本身不出现上下滚动。
- [x] 移动端顶部栏固定在顶部。
- [x] 移动端图片学习区固定在顶部栏下方。
- [x] 移动端词表区固定在底部。
- [x] 移动端图片区和词表区不互相覆盖。
- [x] 移动端展开单词详情时，只滚词表内部。
- [x] 移动端标签仍然常驻显示。
- [x] 移动端 word list 仍然常驻显示。
- [x] 桌面端保持可用，不被移动端修复破坏。
- [x] 横屏端参考 audio-card，词表可以变成右侧面板。

### 1.2 本次不处理

- [x] 不重做学习页数据流。
- [x] 不改 drill API。
- [x] 不改积分计费逻辑。
- [x] 不删除旧 mobile sheet。
- [x] 不改 `/audio-card` 页面。
- [x] 不把词表改回 bottom sheet。
- [x] 不让整页依赖 body scroll。

---

## 2. 旧 audio-card 布局对照

### 2.1 需要借鉴的结构

- [x] 阅读 `app/audio-card/[generationNo]/page-client.tsx` 的成功页布局。
- [x] 确认旧 audio-card 外层使用 `h-[100dvh] overflow-hidden`。
- [x] 确认旧 audio-card 图片主舞台使用 `absolute inset-0`。
- [x] 确认旧 audio-card 词表打开时图片区通过 bottom padding 给词表让位。
- [x] 确认旧 audio-card 移动端词表使用底部固定高度，例如 `h-[42dvh]`。
- [x] 确认旧 audio-card 词表内部使用 `overflow-y-auto`。
- [x] 确认旧 audio-card 桌面/横屏词表使用右侧固定面板。

### 2.2 需要避免的当前问题

- [x] 避免 `min-h-dvh` 让内容撑高页面。
- [x] 避免 grid row 被展开详情撑高。
- [x] 避免词表 `h-full` 继承不稳定父级高度。
- [x] 避免展开详情后 body 出现滚动条。
- [x] 避免双击放大改变布局高度。
- [x] 避免顶部错误提示挤压图片和词表。

---

## 3. Study 页面外层容器改造

文件：

```text
components/layer-demo/layer-demo-study-page.tsx
```

### 3.1 主容器

- [x] 将成功态主容器从 `min-h-dvh` 改为 `h-[100dvh]`。
- [x] 主容器增加 `overflow-hidden`。
- [x] 主容器增加 `relative`，供顶部栏、图片区、词表区绝对定位。
- [x] 主容器保留当前背景色和文字色。
- [x] 不在成功态主容器上使用会导致 body scroll 的 flex/grid 自然文档流。

推荐结构：

```tsx
<main className="relative h-[100dvh] overflow-hidden bg-[#f7fbfd] text-[#0f172a]">
  <header />
  <section data-study-image-stage />
  <section data-study-word-list />
</main>
```

### 3.2 顶部栏

- [x] 顶部栏改为固定高度。
- [x] 移动端顶部栏高度控制为 `h-14`。
- [x] 顶部栏使用 `absolute inset-x-0 top-0`。
- [x] 顶部栏设置高 z-index，避免被图片标签盖住。
- [x] 顶部栏不参与撑高主容器。
- [x] 顶部栏保留返回按钮。
- [x] 顶部栏保留标题和单词数量。
- [x] 顶部栏 active 单词按钮不溢出。
- [x] 顶部栏生成中状态不撑高。

### 3.3 错误提示

- [x] 错误提示改成绝对定位浮层。
- [x] 错误提示不能挤压图片区。
- [x] 错误提示不能挤压词表区。
- [x] 错误提示在移动端放在顶部栏下方。
- [x] 错误提示最大宽度受控。
- [x] 错误提示文本过长时内部换行，不撑开页面高度。

---

## 4. 移动端图片区改造

文件：

```text
components/layer-demo/layer-demo-study-page.tsx
components/layer-demo/layer-demo-study-image.tsx
```

### 4.1 图片区位置

- [x] 移动端图片区使用绝对定位。
- [x] 移动端图片区 top 从顶部栏下方开始。
- [x] 移动端图片区 bottom 给词表区让位。
- [x] 移动端图片区不使用自然文档流高度。
- [x] 移动端图片区不因图片比例撑高页面。

推荐移动端：

```tsx
<section className="absolute inset-x-0 top-14 bottom-[42dvh]">
  <LayerDemoStudyImage />
</section>
```

### 4.2 图片显示

- [x] 图片容器保持 `overflow-hidden`。
- [x] 图片显示不改变父容器高度。
- [x] 图片标签和命中区域随图片缩放层同步。
- [x] 双击放大只使用 transform。
- [x] 双击放大不改变布局尺寸。
- [x] 图片加载失败状态不撑高页面。
- [x] 空标签状态不撑高页面。

### 4.3 标签表现

- [x] 标签默认常驻。
- [x] 标签 active 状态保留。
- [x] 标签避让逻辑保留。
- [x] 标签长文本继续 truncate。
- [x] 标签不能被顶部栏遮挡。
- [x] 标签不能被词表区遮挡。

---

## 5. 移动端词表区改造

文件：

```text
components/layer-demo/layer-demo-study-page.tsx
components/layer-demo/layer-demo-study-word-list.tsx
```

### 5.1 词表区位置

- [x] 移动端词表区使用绝对定位。
- [x] 移动端词表区固定在底部。
- [x] 移动端词表区高度固定为约 `42dvh`。
- [x] 移动端词表区支持 safe-area bottom。
- [x] 移动端词表区不参与撑高页面。
- [x] 移动端词表区有明确顶部边界。

推荐移动端：

```tsx
<section className="absolute inset-x-0 bottom-0 h-[42dvh] pb-[env(safe-area-inset-bottom)]">
  <LayerDemoStudyWordList />
</section>
```

### 5.2 词表内部滚动

- [x] `LayerDemoStudyWordList` 根节点保持 `h-full min-h-0`。
- [x] 词表 header 固定在词表内部顶部。
- [x] 词表 rows 容器使用 `min-h-0 flex-1 overflow-y-auto`。
- [x] 展开详情只增加 rows 容器内部滚动高度。
- [x] 展开详情不能撑开词表外层。
- [x] 展开详情不能撑开 body。
- [x] overscroll 行为受控，避免拖动词表时页面一起滚。

### 5.3 详情高度控制

- [x] 详情区 summary 文案控制行数。
- [x] 详情区 vocabulary 数量继续控制。
- [x] 详情区按钮不被挤出容器。
- [x] 详情区长单词 truncate 或 break-word。
- [x] 详情区长例句换行但不撑出词表外层。
- [x] 详情区生成细节图按钮可见。
- [x] 详情区显式转场视频按钮可见。

---

## 6. 桌面和横屏布局

文件：

```text
components/layer-demo/layer-demo-study-page.tsx
```

### 6.1 桌面布局

- [x] 桌面端主容器同样保持 `h-[100dvh] overflow-hidden`。
- [x] 桌面端顶部栏不遮挡主舞台。
- [x] 桌面端图片区占左侧或主区域。
- [x] 桌面端词表区固定在右侧。
- [x] 桌面端词表区内部滚动。
- [x] 桌面端展开详情不撑高整页。

推荐桌面：

```tsx
<section className="md:absolute md:inset-y-4 md:left-4 md:right-[25rem] md:top-[5rem]">
  <LayerDemoStudyImage />
</section>
<section className="md:absolute md:bottom-4 md:right-4 md:top-[5rem] md:w-[24rem]">
  <LayerDemoStudyWordList />
</section>
```

### 6.2 横屏布局

- [x] 横屏端参考 audio-card 的 right panel 模式。
- [x] 横屏端词表可以右侧固定，不强制底部固定。
- [x] 横屏端图片区不被底部词表压得过矮。
- [x] 横屏端操作按钮不重叠。

---

## 7. Body Scroll 和触控边界

### 7.1 页面滚动边界

- [x] study 页成功态不依赖 body scroll。
- [x] 页面自身不出现纵向滚动条。
- [x] 页面自身不出现横向滚动条。
- [x] 词表 rows 是唯一主要纵向滚动容器。
- [x] 详情展开后 body scrollTop 不变化。

### 7.2 触控边界

- [x] 在图片区滑动不会拉动整个页面。
- [x] 在词表区滑动只滚动词表。
- [x] 双击图片只触发缩放，不导致页面跳动。
- [x] 点击标签不影响词表容器高度。
- [x] 点击展开详情不影响图片区高度。

---

## 8. 代码层面完成标准

- [x] 修改 `components/layer-demo/layer-demo-study-page.tsx`。
- [x] 如有必要，微调 `components/layer-demo/layer-demo-study-image.tsx`。
- [x] 如有必要，微调 `components/layer-demo/layer-demo-study-word-list.tsx`。
- [x] 不新增依赖。
- [x] 不改服务端 route。
- [x] 不改计费服务。
- [x] 不改 audio-card 页面。
- [x] 保留 `/layer-demo/study?sample=security-tray`。
- [x] 保留 `/layer-demo/study?sessionId=...&nodeId=...`。
- [x] 保留点击标签播放。
- [x] 保留点击词表播放。
- [x] 保留行内详情。
- [x] 保留 `生成细节图 · 8积分`。
- [x] 保留 `生成转场视频 · 50积分` 显式入口。
- [x] 保留双击放大。
- [x] 保留标签随图缩放。
- [x] 保留词表内部滚动。

---

## 9. 验收层面确认事项

### 9.1 移动端一屏

- [x] 打开 `/layer-demo/study?sample=security-tray&nodeId=ld_cf298f45-9535-4cec-b201-38263616bd1e` 后，页面整体不能上下拉。
- [x] 顶部栏始终在顶部。
- [x] 图片区始终可见。
- [x] 词表区始终可见。
- [x] 页面没有 body 级纵向滚动。
- [x] 页面没有 body 级横向滚动。

### 9.2 词表滚动

- [x] 词表内容多时，只有词表内部滚动。
- [x] 展开一个单词详情后，只有词表内部滚动。
- [x] 展开多个词切换时，页面整体不跳动。
- [x] 词表底部按钮不会被 safe area 遮挡。

### 9.3 图片和标签

- [x] 图片没有被词表覆盖。
- [x] 图片没有被顶部栏覆盖。
- [x] 标签默认可见。
- [x] 点击标签后标签仍然可见。
- [x] 点击标签后词表仍然可见。
- [x] 双击放大后标签跟着图片一起放大/移动。
- [x] 双击放大不会让页面出现滚动。

### 9.4 功能不回退

- [x] 点击图片标签仍然播放发音。
- [x] 点击词表行仍然播放发音。
- [x] 点击例句仍然播放例句。
- [x] 展开详情仍然是行内展开。
- [x] 生成细节图按钮仍然显示 `8积分`。
- [x] 转场视频按钮仍然显示 `50积分`。
- [x] showcase 学习页仍然不要求登录即可打开。
- [x] 真实 session 学习页仍然要求 owner 权限。

---

## 10. 视频、旋转和右上角控制补齐

### 10.1 媒体层修复

- [x] 学习页媒体层读取 `node.loopVideoUrl`。
- [x] 有 loop video 时在学习页直接播放视频。
- [x] loop video 使用 `muted`、`playsInline`、`autoPlay`、`loop`。
- [x] loop video 加载失败时回退静态图片。
- [x] 静态图片不再使用 `object-fill` 强行拉伸。
- [x] 视频不再使用 `object-fill` 强行拉伸。
- [x] 图片和视频都挂在同一个按原图比例计算出的媒体框里。
- [x] 标签坐标跟随媒体框，不再按整个舞台错误铺开。

### 10.2 右上角交互控制

- [x] 学习页图片区右上角补回标注控制组。
- [x] 标注控制支持 `隐藏`。
- [x] 标注控制支持 `标签`。
- [x] 标注控制支持 `详解`。
- [x] `隐藏` 模式仍保留图片热点点击区域。
- [x] `详解` 模式在标签里显示中文提示。
- [x] 右上角补回单词列表按钮。
- [x] 单词列表按钮会聚焦当前单词或第一个单词所在列表区域。
- [x] 右上角新增旋转按钮。
- [x] 旋转按钮按 `0 -> 90 -> 恢复原方向` 切换。

### 10.3 移动端可用性

- [x] 旋转时图片、视频和标签一起旋转。
- [x] 90/270 度旋转时按舞台尺寸重新缩放，避免旋转后溢出。
- [x] 旋转时清除双击放大状态，避免手机端叠加缩放后不可控。
- [x] 双击放大仍保留。
- [x] 双击放大仍以媒体框中心为基准。
- [x] 顶部右侧控制组不会改变页面高度。
- [x] 顶部右侧控制组不会触发整页滚动。

### 10.4 代码和路由验证

- [x] 修改 `components/layer-demo/layer-demo-study-image.tsx`。
- [x] 修改 `components/layer-demo/layer-demo-study-page.tsx`。
- [x] 不新增依赖。
- [x] 不改服务端 route。
- [x] 不改计费服务。
- [x] `npx tsc --noEmit --pretty false` 通过。
- [x] `npm run lint` 通过。
- [x] `http://localhost:3000/layer-demo/study?sample=security-tray&nodeId=ld_cf298f45-9535-4cec-b201-38263616bd1e` 返回 200。
- [x] Playwright 移动端 390x844 打开目标 study URL 并完成交互验收。

---

## 11. 媒体完整展示修正

### 11.1 最新展示口径

- [x] 图片/视频优先完整展示，不强行裁剪底部或两侧。
- [x] 图片/视频使用 `contain` 适配舞台。
- [x] 当屏幕比例和图片比例不一致时，允许左右或上下留白。
- [x] 桌面端词表浮在右侧，媒体舞台给词表让位，避免词表遮住图片/视频内容。
- [x] 手机端词表浮在底部，媒体舞台给词表让位，避免词表遮住图片/视频内容。
- [x] 首屏兜底图、静态图、loop video 使用同一种 `contain` 规则，避免从完整图/裁剪图之间闪动。

### 11.2 验证结果

- [x] 桌面截图确认底部护照、登机牌、鞋子、行李箱完整可见。
- [x] 手机截图确认图片完整展示，上下留白可接受。
- [x] 右上角标注/旋转/列表控制仍然显示在图片舞台上。
- [x] `npx tsc --noEmit --pretty false` 通过。
- [x] `npm run lint` 通过。
- [x] 目标 study URL 返回 200。

---

## 12. 手机端交互补强验收

### 12.1 代码完成项

- [x] 图片区单词列表按钮支持关闭和重新打开。
- [x] 词表 header 关闭按钮支持关闭列表。
- [x] 词表详情展开按钮支持展开/收起。
- [x] 详情区 `收起` 按钮支持关闭当前详情。
- [x] 移动端触控按钮增加 pointer 兜底，避免触控设备点击延迟或点击丢失。
- [x] pointer 兜底不会让正常鼠标 click 双触发。
- [x] 媒体框增加 `data-layer-demo-media-frame` 标记，方便定位旋转和尺寸状态。
- [x] 不新增依赖。

### 12.2 验收结果

- [x] Playwright 移动端可看到 `video[src]`。
- [x] Playwright 读取到视频地址 `root-wan27-loop.mp4`。
- [x] Playwright 点击 `关闭单词列表` 后，词表关闭。
- [x] Playwright 点击 `本页单词 · 6` 后，词表重新打开。
- [x] Playwright 点击 `旋转图片` 后，词表自动关闭。
- [x] Playwright 点击旋转后按钮文案变为 `恢复图片方向`。
- [x] Playwright 点击旋转后媒体 transform 为 `rotate(90deg)`。
- [x] Playwright 确认 document 高度等于 viewport 高度，没有 body 级滚动。
- [x] Playwright 控制台仅出现未登录访问 `/api/me` 的 401，showcase 未登录场景可接受。
- [x] 生成移动端旋转截图：`docs/flipbook-layer-demo/assets/layer-demo-study-mobile-rotated-final.png`。

