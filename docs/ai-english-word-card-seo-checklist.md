# AI 英语单词卡 SEO 优化 Checklist

来源方案：`docs/ai-english-word-card-seo-implementation-plan.md`

说明：

- 本 checklist 只覆盖代码实现任务和验收口径。
- 不包含最终测试执行命令、测试报告或上线后 Search Console 结果，因为当前阶段还没有进入实现、联调和搜索引擎收录观察。
- 每个阶段建议按顺序推进，先补技术 SEO 基础，再改首页，再做落地页和内链。
- 所有新增页面必须保持当前教育工坊页面风格一致，不做另一套营销站视觉。

实现状态：

- [x] 已完成代码实现。
- [x] 已完成技术 SEO 基础。
- [x] 已完成首页 SEO 内容区。
- [x] 已完成 5 个 SEO 落地页。
- [x] 已完成内链和结构化数据。

## 0. 前置边界确认

### SEO 定位

- [x] 确认首页主定位是 `AI英语单词卡生成器`。
- [x] 确认产品主卖点是：输入主题，生成英语单词卡、场景插画和可点击发音词卡。
- [x] 确认第一阶段不主攻泛词 `AI学习英语`。
- [x] 确认第一阶段不主攻泛词 `英语学习软件`。
- [x] 确认第一阶段不主攻偏个人记忆 App 的 `AI背单词`。
- [x] 确认第一阶段优先做长尾词页面，而不是大量低质量文章。

### 收录边界

- [x] 确认 `/` 允许索引。
- [x] 确认 5 个 SEO 落地页允许索引。
- [x] 确认后续人工精选的 guides 页面允许索引。
- [x] 确认 `/login` 不允许索引。
- [x] 确认 `/dashboard` 和 `/dashboard/*` 不允许索引。
- [x] 确认 `/admin` 和 `/admin/*` 不允许索引。
- [x] 确认 `/admin-superadmin` 和 `/admin-superadmin/*` 不允许索引。
- [x] 确认 `/api/*` 不允许索引。
- [x] 确认 `/audio-card/[generationNo]` 继续不允许索引。
- [x] 确认第一阶段不开放所有用户生成音频词卡给搜索引擎。

### 视觉边界

- [x] 确认 SEO 页面继续使用当前 `SiteHeader`。
- [x] 确认 SEO 页面继续使用当前 `BrandLockup`。
- [x] 确认 SEO 页面主背景沿用 `bg-background`。
- [x] 确认 SEO 页面不引入新 UI 组件库。
- [x] 确认 SEO 页面图标使用 `lucide-react`。
- [x] 确认 SEO 页面不做独立营销站风格。
- [x] 确认首页仍以工作台为第一屏核心体验。

## 1. 站点配置层

### 新增 `lib/site-config.ts`

- [x] 新增 `lib/site-config.ts`。
- [x] 导出 `SITE_NAME`。
- [x] 导出 `SITE_URL`。
- [x] 导出 `SITE_DESCRIPTION`。
- [x] 导出 `absoluteUrl(path?: string)`。
- [x] `SITE_URL` 优先读取 `NEXT_PUBLIC_SITE_URL`。
- [x] `SITE_URL` 其次读取 `APP_BASE_URL`。
- [x] `SITE_URL` 有明确 fallback。
- [x] fallback 域名在上线前有注释提醒替换为真实域名。
- [x] 该文件不导入 `src/server/env.ts`。
- [x] 该文件不触发数据库、支付、短信、存储等服务端配置校验。

### 站点配置验收

- [x] `SITE_NAME` 与当前品牌名 `教育工坊` 一致。
- [x] `SITE_DESCRIPTION` 自然包含 `AI`、`英语单词卡`、`发音`、`老师`、`家长`、`培训机构`。
- [x] `absoluteUrl("/")` 能生成绝对 URL。
- [x] `absoluteUrl("/ai-word-card")` 能生成绝对 URL。
- [x] 没有把生产域名硬编码散落在多个文件里。

## 2. 根 Metadata

### 修改 `app/layout.tsx`

- [x] 从 `lib/site-config.ts` 引入站点配置。
- [x] 设置 `metadataBase`。
- [x] 将 `title` 改成对象形式，包含 `default` 和 `template`。
- [x] `default title` 使用 `AI英语单词卡生成器 | 可播放发音词卡制作 | 教育工坊`。
- [x] `description` 使用站点统一描述。
- [x] 设置 `applicationName`。
- [x] 设置首页 canonical。
- [x] 设置 `openGraph.type = "website"`。
- [x] 设置 `openGraph.locale = "zh_CN"`。
- [x] 设置 `openGraph.siteName`。
- [x] 设置 `openGraph.title`。
- [x] 设置 `openGraph.description`。
- [x] 设置 `openGraph.images`。
- [x] 设置 `twitter.card = "summary_large_image"`。
- [x] 设置 `twitter.title`。
- [x] 设置 `twitter.description`。
- [x] 设置 `twitter.images`。
- [x] 保留现有 icons 配置。
- [x] 删除或不再新增 `generator: "v0.app"`。

### 根 Metadata 验收

- [x] 首页 title 前半部分能直接表达 `AI英语单词卡生成器`。
- [x] 首页 description 不是泛泛的“教学素材工作台”。
- [x] 首页 description 不堆关键词。
- [x] OG 图片使用项目已有视觉资产。
- [x] metadata 不引用 client-only 组件。
- [x] metadata 不引用需要数据库连接的服务端模块。

## 3. Robots 与 Sitemap

### 新增 `app/robots.ts`

- [x] 新增 `app/robots.ts`。
- [x] 使用 `MetadataRoute.Robots` 类型。
- [x] robots 中声明 `userAgent: "*"`。
- [x] allow 包含 `/`。
- [x] allow 包含 `/ai-word-card`。
- [x] allow 包含 `/english-vocab-card`。
- [x] allow 包含 `/audio-word-card`。
- [x] allow 包含 `/teacher-vocab-cards`。
- [x] allow 包含 `/batch-word-cards`。
- [x] allow 预留 `/guides/`。
- [x] disallow 包含 `/api/`。
- [x] disallow 包含 `/admin/`。
- [x] disallow 包含 `/admin-superadmin/`。
- [x] disallow 包含 `/dashboard/`。
- [x] disallow 包含 `/login`。
- [x] disallow 包含 `/audio-card/`。
- [x] robots 中声明 sitemap URL。
- [x] sitemap URL 使用 `SITE_URL` 拼接。

### 新增 `app/sitemap.ts`

- [x] 新增 `app/sitemap.ts`。
- [x] 使用 `MetadataRoute.Sitemap` 类型。
- [x] sitemap 包含 `/`。
- [x] sitemap 包含 `/ai-word-card`。
- [x] sitemap 包含 `/english-vocab-card`。
- [x] sitemap 包含 `/audio-word-card`。
- [x] sitemap 包含 `/teacher-vocab-cards`。
- [x] sitemap 包含 `/batch-word-cards`。
- [x] 每个 URL 使用绝对 URL。
- [x] 每个 URL 设置 `lastModified`。
- [x] 每个 URL 设置合理 `changeFrequency`。
- [x] 每个 URL 设置合理 `priority`。
- [x] sitemap 不包含 `/login`。
- [x] sitemap 不包含 `/dashboard`。
- [x] sitemap 不包含 `/admin`。
- [x] sitemap 不包含 `/admin-superadmin`。
- [x] sitemap 不包含 `/api`。
- [x] sitemap 不包含 `/audio-card/[generationNo]`。

### Robots 与 Sitemap 验收

- [x] sitemap 只列公开、可索引、内容稳定的页面。
- [x] robots 和 sitemap 的收录边界一致。
- [x] robots 没有误屏蔽首页。
- [x] robots 没有误屏蔽 5 个 SEO 落地页。
- [x] sitemap URL 的域名来自统一站点配置。

## 4. Noindex 边界

### 登录页 noindex

- [x] 将 `app/login/page.tsx` 中的 client 逻辑迁移到 `app/login/login-client.tsx`。
- [x] `app/login/login-client.tsx` 保留 `"use client"`。
- [x] `app/login/page.tsx` 改为 server component。
- [x] `app/login/page.tsx` 导出 `metadata`。
- [x] 登录页 metadata 设置 `robots.index = false`。
- [x] 登录页 metadata 设置 `robots.follow = false`。
- [x] 登录页保留现有登录、注册、重置密码功能入口。
- [x] 登录页现有样式不因拆分文件而改变。

### Dashboard noindex

- [x] 在 `app/dashboard/layout.tsx` 导出 `metadata`。
- [x] dashboard metadata 设置 `title = "账户中心"`。
- [x] dashboard metadata 设置 `robots.index = false`。
- [x] dashboard metadata 设置 `robots.follow = false`。
- [x] 不改变 `RequireAuth` 包裹方式。
- [x] 不改变桌面端 `SiteHeader`。
- [x] 不改变移动端 `MobileHeader` 和 `MobileBottomNav`。

### Admin noindex

- [x] 在 `app/admin/layout.tsx` 导出 `metadata`。
- [x] admin metadata 设置 `title = "后台管理"`。
- [x] admin metadata 设置 `robots.index = false`。
- [x] admin metadata 设置 `robots.follow = false`。
- [x] 不改变 `RequireAdmin` 包裹方式。
- [x] 不改变后台导航结构。

### Superadmin noindex

- [x] 检查 `app/admin-superadmin/page.tsx` 是否适合导出 metadata。
- [x] 如页面是 client component，则拆分为 server wrapper + client component。
- [x] superadmin metadata 设置 `title = "超级管理员"`。
- [x] superadmin metadata 设置 `robots.index = false`。
- [x] superadmin metadata 设置 `robots.follow = false`。
- [x] 不改变现有超级管理员登录和功能逻辑。

### 动态音频词卡页 noindex

- [x] 保留 `app/audio-card/[generationNo]/page.tsx` 当前 noindex。
- [x] 确认没有在动态音频词卡页新增 indexable metadata。
- [x] 确认该页面不进入 sitemap。
- [x] 确认该页面仍能被用户通过分享链接正常打开。

### Noindex 验收

- [x] 所有需要登录的页面都有明确 noindex。
- [x] 后台页面不会进入 sitemap。
- [x] 动态用户生成页不会进入 sitemap。
- [x] noindex 改动不影响鉴权逻辑。
- [x] noindex 改动不影响页面原有视觉结构。

## 5. 结构化数据

### 新增 `components/seo/json-ld.tsx`

- [x] 新增 `components/seo` 目录。
- [x] 新增 `components/seo/json-ld.tsx`。
- [x] `JsonLd` 接收 `data: Record<string, unknown>`。
- [x] 输出 `<script type="application/ld+json">`。
- [x] 使用 `dangerouslySetInnerHTML`。
- [x] 对 JSON 字符串中的 `<` 做转义。
- [x] 组件不依赖浏览器 API。
- [x] 组件可在 server component 中使用。

### 首页 WebApplication schema

- [x] 首页引入 `JsonLd`。
- [x] 首页输出 `@context = "https://schema.org"`。
- [x] 首页输出 `@type = "WebApplication"`。
- [x] schema 中 `name = "教育工坊"`。
- [x] schema 中 `applicationCategory = "EducationalApplication"`。
- [x] schema 中 `operatingSystem = "Web"`。
- [x] schema 中 `url` 使用 `absoluteUrl("/")`。
- [x] schema 中 `description` 使用站点描述。
- [x] schema 中声明面向 `英语老师`。
- [x] schema 中声明面向 `家长`。
- [x] schema 中声明面向 `英语培训机构`。
- [x] schema 不包含页面不可见的夸大能力。

### 落地页 FAQPage schema

- [x] 落地页组件支持传入 FAQ 数据。
- [x] 每个落地页输出 `FAQPage` JSON-LD。
- [x] `FAQPage.mainEntity` 由页面可见 FAQ 生成。
- [x] JSON-LD 问题和可见 FAQ 问题一致。
- [x] JSON-LD 答案和可见 FAQ 答案一致。
- [x] FAQ 不写虚假功能。
- [x] FAQ 不堆关键词。

### 结构化数据验收

- [x] JSON-LD 组件没有 XSS 低级风险。
- [x] 首页 WebApplication schema 与产品真实能力一致。
- [x] 每个 FAQ schema 都有对应可见内容。
- [x] 没有把不可见关键词塞进 JSON-LD。

## 6. 首页 SEO 内容区

### 首页 H1 与副标题

- [x] 在 `components/workbench.tsx` 调整 H1。
- [x] H1 明确包含 `AI` 或 `英语词卡` 的核心表达。
- [x] H1 保留当前 `font-serif` 大标题风格。
- [x] H1 保留当前蓝色强调视觉。
- [x] H1 在移动端仍能换行良好。
- [x] 副标题说明 `输入主题`。
- [x] 副标题说明 `整理英语词汇`。
- [x] 副标题说明 `生成插画`。
- [x] 副标题说明 `点击单词播放发音`。
- [x] 不改变生成表单的核心交互位置。

### 新增 `components/seo/home-seo-sections.tsx`

- [x] 新增 `HomeSeoSections` 组件。
- [x] 组件使用 server component，除非有明确交互需求。
- [x] 组件放在首页 `Workbench` 之后。
- [x] 内容区包含“适合谁”。
- [x] 内容区包含“生成流程”。
- [x] 内容区包含“批量备课”。
- [x] 内容区包含 FAQ。
- [x] 内容区包含到 5 个 SEO 落地页的内链。
- [x] 内容区 CTA 回到首页生成入口。
- [x] 文字内容可被搜索引擎直接读取。

### 首页生成入口锚点

- [x] 给首页生成表单或外层容器添加稳定 id，例如 `id="generate"`。
- [x] 首页 SEO 内容区 CTA 可链接到 `/#generate`。
- [x] 落地页 CTA 可链接到 `/#generate`。
- [x] 添加 id 不影响现有提交逻辑。
- [x] 添加 id 不影响现有样式。

### 首页 SEO 内容验收

- [x] 首页仍然先展示工作台，而不是纯文章页。
- [x] 首页可见文字能解释产品是什么。
- [x] 首页可见文字自然出现 `AI英语单词卡生成器`。
- [x] 首页可见文字自然出现 `可播放发音词卡`。
- [x] 首页可见文字自然出现 `英语老师`、`家长`、`培训机构`。
- [x] 首页 FAQ 至少 4 个问题。
- [x] 首页 FAQ 不遮挡或干扰主生成流程。
- [x] 首页移动端内容不拥挤。

## 7. SEO 落地页组件

### 新增页面数据结构

- [x] 新增 `lib/seo-pages.tsx` 或 `lib/seo-pages.ts`。
- [x] 定义 `SeoLandingPageData` 类型。
- [x] 页面数据包含 `slug`。
- [x] 页面数据包含 `title`。
- [x] 页面数据包含 `description`。
- [x] 页面数据包含 `eyebrow`。
- [x] 页面数据包含 `h1`。
- [x] 页面数据包含 `intro`。
- [x] 页面数据包含 `primaryCta`。
- [x] 页面数据包含 `secondaryCta`。
- [x] 页面数据包含 `highlights`。
- [x] 页面数据包含 `workflow`。
- [x] 页面数据包含 `useCases`。
- [x] 页面数据包含 `faqs`。
- [x] 页面数据包含 `relatedLinks`。
- [x] 页面数据不包含与当前产品无关的能力。

### 新增 `components/seo/seo-landing-page.tsx`

- [x] 新增通用 `SeoLandingPage` 组件。
- [x] 组件复用 `SiteHeader`。
- [x] 组件复用 `Button`。
- [x] 组件复用 `JsonLd`。
- [x] 组件使用 `lucide-react` 图标。
- [x] 首屏使用当前首页相同的浅蓝光晕背景语言。
- [x] 首屏标题使用 `font-serif`。
- [x] 页面主体最大宽度使用 `max-w-6xl`。
- [x] highlights 使用卡片网格。
- [x] workflow 使用步骤列表。
- [x] use cases 使用场景卡片。
- [x] FAQ 使用可见内容区。
- [x] related links 使用自然内链区。
- [x] 主 CTA 指向 `/#generate`。
- [x] 次 CTA 根据页面需要指向相关页面。

### 落地页组件验收

- [x] 组件不是为某一个页面硬编码。
- [x] 5 个落地页可复用同一套布局。
- [x] 文案差异来自页面数据。
- [x] 样式与首页工作台一致。
- [x] 没有引入新的全局 CSS 规则。
- [x] 没有改动基础 UI 组件默认样式。

## 8. 五个 SEO 落地页

### `/ai-word-card`

- [x] 新增 `app/(marketing)/ai-word-card/page.tsx`。
- [x] 页面 metadata title 为 `AI单词卡生成器 | 输入主题生成英语词卡`。
- [x] 页面 metadata description 与方案一致。
- [x] 页面 canonical 为 `/ai-word-card`。
- [x] 页面 H1 主打 `AI 单词卡生成器`。
- [x] 页面说明输入主题生成词卡。
- [x] 页面说明自动整理英语词汇。
- [x] 页面说明生成场景插画。
- [x] 页面说明可下载或分享。
- [x] 页面包含至少 4 个 FAQ。
- [x] 页面 CTA 指向 `/#generate`。
- [x] 页面进入 sitemap。

### `/english-vocab-card`

- [x] 新增 `app/(marketing)/english-vocab-card/page.tsx`。
- [x] 页面 metadata title 为 `英语单词卡制作工具 | AI生成课堂词卡`。
- [x] 页面 metadata description 与方案一致。
- [x] 页面 canonical 为 `/english-vocab-card`。
- [x] 页面 H1 主打 `英语单词卡制作`。
- [x] 页面说明传统制作流程痛点。
- [x] 页面说明用 AI 减少找词、找图、排版。
- [x] 页面说明适合老师和家长。
- [x] 页面说明可下载生成结果。
- [x] 页面包含至少 4 个 FAQ。
- [x] 页面 CTA 指向 `/#generate`。
- [x] 页面进入 sitemap。

### `/audio-word-card`

- [x] 新增 `app/(marketing)/audio-word-card/page.tsx`。
- [x] 页面 metadata title 为 `可播放英语单词卡 | 点击单词听发音的音频词卡`。
- [x] 页面 metadata description 与方案一致。
- [x] 页面 canonical 为 `/audio-word-card`。
- [x] 页面 H1 主打 `可播放英语单词卡`。
- [x] 页面说明点击单词播放发音。
- [x] 页面说明适合课堂互动。
- [x] 页面说明适合学生预习。
- [x] 页面说明可分享音频词卡链接。
- [x] 页面说明动态用户词卡仍不开放索引。
- [x] 页面包含至少 4 个 FAQ。
- [x] 页面 CTA 指向 `/#generate`。
- [x] 页面进入 sitemap。

### `/teacher-vocab-cards`

- [x] 新增 `app/(marketing)/teacher-vocab-cards/page.tsx`。
- [x] 页面 metadata title 为 `英语老师备课工具 | AI生成课堂单词卡`。
- [x] 页面 metadata description 与方案一致。
- [x] 页面 canonical 为 `/teacher-vocab-cards`。
- [x] 页面 H1 主打 `英语老师备课工具`。
- [x] 页面说明老师备课使用场景。
- [x] 页面说明课堂主题到词卡素材。
- [x] 页面说明课前预习、课堂展示、课后复习。
- [x] 页面说明可批量准备主题。
- [x] 页面包含至少 4 个 FAQ。
- [x] 页面 CTA 指向 `/#generate`。
- [x] 页面进入 sitemap。

### `/batch-word-cards`

- [x] 新增 `app/(marketing)/batch-word-cards/page.tsx`。
- [x] 页面 metadata title 为 `批量生成英语词卡 | 机构和老师的 AI 备课素材工具`。
- [x] 页面 metadata description 与方案一致。
- [x] 页面 canonical 为 `/batch-word-cards`。
- [x] 页面 H1 主打 `批量生成英语词卡`。
- [x] 页面说明一行一个主题。
- [x] 页面说明多主题一起生成。
- [x] 页面说明候选图选择。
- [x] 页面说明批量下载。
- [x] 页面说明机构水印。
- [x] 页面包含至少 4 个 FAQ。
- [x] 页面 CTA 指向 `/#generate`。
- [x] 页面进入 sitemap。

### 五个落地页统一验收

- [x] 每个页面只有一个 H1。
- [x] 每个页面至少 3 个 H2。
- [x] 每个页面主关键词明确且不同。
- [x] 每个页面不是简单替换关键词的重复页。
- [x] 每个页面都有独立 intro。
- [x] 每个页面都有独立 highlights。
- [x] 每个页面都有独立 workflow 或 use cases。
- [x] 每个页面都有独立 FAQ。
- [x] 每个页面都有 CTA 回首页生成入口。
- [x] 每个页面都有 2-3 个相关内链。
- [x] 每个页面都使用统一 `SeoLandingPage` 组件。

## 9. 内部链接

### 首页到落地页

- [x] 首页 SEO 内容区链接到 `/ai-word-card`。
- [x] 首页 SEO 内容区链接到 `/english-vocab-card`。
- [x] 首页 SEO 内容区链接到 `/audio-word-card`。
- [x] 首页 SEO 内容区链接到 `/teacher-vocab-cards`。
- [x] 首页 SEO 内容区链接到 `/batch-word-cards`。
- [x] 链接锚文本自然，不全部使用同一个关键词。

### 落地页到首页

- [x] 每个落地页首屏主 CTA 指向 `/#generate`。
- [x] 每个落地页底部 CTA 指向 `/#generate`。
- [x] CTA 文案使用 `开始生成英语词卡` 或等价表达。
- [x] CTA 不指向登录页作为第一跳。

### 落地页互链

- [x] `/ai-word-card` 推荐 `/audio-word-card`。
- [x] `/ai-word-card` 推荐 `/teacher-vocab-cards`。
- [x] `/english-vocab-card` 推荐 `/ai-word-card`。
- [x] `/english-vocab-card` 推荐 `/teacher-vocab-cards`。
- [x] `/audio-word-card` 推荐 `/ai-word-card`。
- [x] `/audio-word-card` 推荐 `/english-vocab-card`。
- [x] `/teacher-vocab-cards` 推荐 `/batch-word-cards`。
- [x] `/teacher-vocab-cards` 推荐 `/audio-word-card`。
- [x] `/batch-word-cards` 推荐 `/teacher-vocab-cards`。
- [x] `/batch-word-cards` 推荐 `/english-vocab-card`。

### 内链验收

- [x] 用户能从首页进入所有 SEO 落地页。
- [x] 用户能从任何落地页回到首页生成入口。
- [x] 用户能从任何落地页继续浏览相关 SEO 页面。
- [x] 内链区不会压过主 CTA。
- [x] 内链锚文本没有明显关键词堆砌。

## 10. 视觉一致性

### 颜色和字体

- [x] 页面背景使用 `bg-background`。
- [x] 主文本使用 `text-foreground`。
- [x] 次级文本使用 `text-muted-foreground` 或当前首页相近色值。
- [x] 卡片背景使用 `bg-card`。
- [x] 边框使用 `border-border`。
- [x] 主 CTA 使用当前橙色 `#f97316` 或 `bg-primary`。
- [x] 辅助强调使用当前蓝色 `#0ea5e9`。
- [x] 大标题使用 `font-serif`。
- [x] 正文使用当前 sans 字体。

### 布局和组件

- [x] SEO 页面顶部使用 `SiteHeader brandVariant="mascot"` 或与首页一致配置。
- [x] 页面最大宽度优先使用 `max-w-6xl`。
- [x] Hero 内容居中。
- [x] Hero 样式延续首页浅蓝光晕和小胶囊标签。
- [x] 卡片圆角接近首页 `rounded-[1.35rem]`。
- [x] 卡片阴影接近首页轻阴影。
- [x] 按钮使用现有 `Button` 组件。
- [x] 相关图标使用 `lucide-react`。
- [x] 不新增全局装饰背景体系。
- [x] 不使用独立营销页常见的大色块堆叠风格。

### 移动端视觉验收

- [x] 移动端 H1 不溢出容器。
- [x] 移动端 CTA 按钮不拥挤。
- [x] 移动端卡片为单列。
- [x] 移动端 FAQ 可读。
- [x] 移动端内链不挤成一行。
- [x] 移动端 Header 与当前首页行为一致。

### 桌面端视觉验收

- [x] 桌面端首屏不显得像外部营销模板。
- [x] 桌面端内容宽度与首页一致。
- [x] 桌面端卡片密度适中，不是大而空。
- [x] 桌面端主 CTA 清晰。
- [x] 桌面端 SEO 内容不遮挡或削弱工作台入口。

## 11. 内容质量

### 真实能力约束

- [x] 文案只写当前产品已有能力。
- [x] 文案包含输入主题。
- [x] 文案包含整理英语词汇。
- [x] 文案包含生成插画。
- [x] 文案包含可点击发音。
- [x] 文案包含下载。
- [x] 文案包含批量生成。
- [x] 文案包含机构水印。
- [x] 不写 AI 口语陪练。
- [x] 不写作文批改。
- [x] 不写真人外教。
- [x] 不写记忆曲线。
- [x] 不写系统课程。

### 关键词使用

- [x] 每页 title 包含该页主关键词。
- [x] 每页 H1 包含或接近该页主关键词。
- [x] 每页首段自然解释主关键词。
- [x] 每页 H2 覆盖不同使用场景。
- [x] 每页 FAQ 覆盖真实疑问。
- [x] 不在每段重复同一个关键词。
- [x] 不把关键词堆进隐藏内容。
- [x] 不把关键词堆进 alt、aria-label 或 JSON-LD。

### 文案风格

- [x] 文案具体描述老师、家长、机构使用场景。
- [x] 文案避免空泛词 `赋能`。
- [x] 文案避免空泛词 `重塑`。
- [x] 文案避免空泛词 `革新`。
- [x] 文案避免空泛词 `一站式`。
- [x] 文案避免过长句。
- [x] FAQ 答案直接回答问题。
- [x] CTA 文案明确下一步动作。

## 12. 文件变更总览

### 预计新增文件

- [x] `lib/site-config.ts`
- [x] `app/robots.ts`
- [x] `app/sitemap.ts`
- [x] `components/seo/json-ld.tsx`
- [x] `components/seo/home-seo-sections.tsx`
- [x] `components/seo/seo-landing-page.tsx`
- [x] `lib/seo-pages.tsx` 或 `lib/seo-pages.ts`
- [x] `app/(marketing)/ai-word-card/page.tsx`
- [x] `app/(marketing)/english-vocab-card/page.tsx`
- [x] `app/(marketing)/audio-word-card/page.tsx`
- [x] `app/(marketing)/teacher-vocab-cards/page.tsx`
- [x] `app/(marketing)/batch-word-cards/page.tsx`
- [x] `app/login/login-client.tsx`

### 预计修改文件

- [x] `app/layout.tsx`
- [x] `app/page.tsx`
- [x] `components/workbench.tsx`
- [x] `app/login/page.tsx`
- [x] `app/dashboard/layout.tsx`
- [x] `app/admin/layout.tsx`
- [x] `app/admin-superadmin/page.tsx` 或拆分后的相关文件。

### 文件变更验收

- [x] SEO 相关逻辑集中在 `lib/site-config.ts`、`lib/seo-pages.tsx`、`components/seo/*`。
- [x] 不把落地页文案分散硬编码到多个重复组件里。
- [x] 不改动数据库 schema。
- [x] 不改动支付逻辑。
- [x] 不改动生成接口。
- [x] 不改动音频词卡业务逻辑。
- [x] 不改动后台业务逻辑。
- [x] 不改动基础 UI 组件默认样式。

## 13. 代码审查验收口径

### 技术 SEO 验收

- [x] 公开页面 metadata 完整。
- [x] 私有页面 noindex 完整。
- [x] robots 收录边界清晰。
- [x] sitemap 页面列表正确。
- [x] canonical 配置正确。
- [x] 结构化数据与可见内容一致。
- [x] 没有引入服务端环境副作用。

### 页面体验验收

- [x] 首页仍然是可直接使用的生成工作台。
- [x] SEO 内容区补充说明，不抢占主流程。
- [x] 5 个落地页像当前产品的一部分。
- [x] 落地页 CTA 都能回到生成入口。
- [x] 落地页没有虚假承诺。
- [x] 页面文案能让新用户快速理解产品。

### 维护性验收

- [x] 未来新增 SEO 页面只需要新增页面数据和一个路由文件。
- [x] 共用组件承担布局，页面数据承担内容差异。
- [x] sitemap 新增页面路径时不需要改多个地方。
- [x] 结构化数据复用 `JsonLd`。
- [x] 视觉规范不依赖复制粘贴大量零散 class。

## 14. 暂不纳入本轮

- [x] 不做英文站。
- [x] 不做多语言 hreflang。
- [x] 不做程序化批量生成几十个页面。
- [x] 不开放所有用户生成词卡收录。
- [x] 不新增博客 CMS。
- [x] 不新增外部 SEO 依赖包。
- [x] 不接入第三方关键词 API。
- [x] 不重做首页视觉。
- [x] 不重构生成工作台业务逻辑。

## 15. 完成定义

本轮完成的定义：

- [x] 技术 SEO 基础文件已补齐。
- [x] 首页 metadata、H1、副标题和 SEO 内容区已完成。
- [x] 5 个 SEO 落地页已完成。
- [x] 首页和落地页之间的内链已完成。
- [x] 私有页面和用户生成动态页的 noindex 边界已完成。
- [x] 结构化数据组件和页面 schema 已完成。
- [x] 所有新增页面视觉与当前教育工坊风格一致。
- [x] 所有代码变更都围绕 SEO 和落地页，不扩散到生成、支付、后台等业务模块。
