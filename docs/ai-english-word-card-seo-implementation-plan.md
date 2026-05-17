# AI 英语单词卡 SEO 优化实施方案

本文档用于指导当前项目围绕“AI + 单词”“AI + 学习英语”“AI 英语单词卡生成”等搜索意图做 SEO 优化。目标不是把首页改成营销页，而是在保持当前产品工作台体验和视觉风格一致的前提下，补齐可索引内容、技术 SEO 基础、关键词落地页、内部链接和结构化数据。

当前产品更准确的 SEO 定位是：

```text
面向英语老师、家长、培训机构的 AI 英语单词卡生成工具。
输入一个主题，自动整理词汇、生成场景插画，并产出可点击发音的音频词卡。
```

不要一开始只打“AI 学英语”这种大词。这个词搜索量可能更大，但意图太泛，竞争也更强。当前项目最应该先拿下的是更贴合产品能力的长尾词，例如“AI 英语单词卡生成器”“英语单词卡制作”“可播放英语词卡”“英语老师备课工具”。

## 1. 项目当前 SEO 现状

### 1.1 已具备的基础

当前项目是 `Next.js App Router` 项目，公开首页已经是一个可操作的产品工作台。

相关文件：

```text
app/layout.tsx
app/page.tsx
components/brand.tsx
components/workbench.tsx
components/site-header.tsx
app/audio-card/[generationNo]/page.tsx
```

当前品牌信息在：

```text
components/brand.tsx
```

已有描述：

```text
面向老师和家长的中文教育 Web 应用：先整理教学场景与词汇，生成可审阅的英文教学 Prompt，再生成适合课堂与家庭使用的英语单词卡片。
```

这个描述方向正确，但还不够像搜索结果页里的点击理由，也没有突出这些高价值词：

- AI 英语单词卡
- AI 单词卡生成器
- 英语词卡制作
- 可播放发音词卡
- 英语老师备课工具
- 培训机构批量词卡

首页 H1 当前在：

```text
components/workbench.tsx
```

当前 H1 偏产品表达：

```text
让 Agent 接手这张词卡
```

这个文案有记忆点，但对搜索引擎和新用户来说，核心功能不够直接。建议保留“Agent/词卡小助手”的产品调性，但让 H1 或 H1 附近的可见文字更直接命中搜索意图。

### 1.2 当前明显缺口

当前没有看到这些 SEO 基础设施：

```text
app/sitemap.ts
app/robots.ts
metadataBase
canonical
Open Graph metadata
Twitter metadata
WebApplication JSON-LD
FAQPage JSON-LD
BreadcrumbList JSON-LD
```

当前公开动态音频词卡页：

```text
app/audio-card/[generationNo]/page.tsx
```

已经设置：

```ts
robots: {
  index: false,
  follow: false,
}
```

这个方向是对的。用户生成内容在质量不可控、数量不可控、标题不可控的情况下，先不要开放收录。后续如果要做“精选词卡案例库”，应该另建人工审核后的公开案例页，不要直接开放所有动态生成页。

## 2. SEO 总目标

### 2.1 三个月目标

三个月内先完成这些结果：

- 首页能清楚承接“AI 英语单词卡生成器”意图。
- 新增 5 个高匹配落地页，承接长尾搜索。
- Google 能稳定抓取首页和落地页。
- 后台、控制台、API、用户生成动态页不被索引。
- 页面视觉与当前工作台一致，不出现“另一个网站”的割裂感。
- 每个落地页都有明确转化动作：回到首页输入主题开始生成。

### 2.2 六个月目标

六个月内再扩展：

- 增加 20-50 篇教学场景内容页。
- 建立“词卡制作方法 / 课堂场景 / 年级主题 / 机构备课”内容集群。
- 用精选案例页承接图片搜索和长尾需求。
- 根据 Search Console 数据调整标题、描述和内链。

## 3. 关键词矩阵

### 3.1 第一优先级关键词

这些词最贴合当前产品能力，建议第一阶段就落地。

| 页面 | 主关键词 | 辅助关键词 | 搜索意图 | 推荐 URL |
| --- | --- | --- | --- | --- |
| 首页 | AI英语单词卡生成器 | AI单词卡、英语词卡生成、单词卡片制作 | 想找工具直接生成 | `/` |
| AI 单词卡页 | AI单词卡生成器 | AI生成单词卡、AI英语单词卡、AI词卡 | 找 AI 工具 | `/ai-word-card` |
| 英语词卡页 | 英语单词卡制作 | 英语词卡、英语单词卡片、儿童英语单词卡 | 找制作方法或工具 | `/english-vocab-card` |
| 音频词卡页 | 可播放英语单词卡 | 单词发音卡、点读单词卡、二维码音频词卡 | 想要带发音/可分享 | `/audio-word-card` |
| 老师备课页 | 英语老师备课工具 | 英语课堂词卡、小学英语词汇教学、老师做单词卡 | 老师备课需求 | `/teacher-vocab-cards` |
| 批量生成页 | 批量生成英语词卡 | 批量单词卡、机构英语素材、培训机构词卡 | 机构/教研批量生产 | `/batch-word-cards` |

### 3.2 第二优先级关键词

第二阶段可以用内容页承接，不建议都做成产品落地页。

| 关键词 | 建议内容类型 | URL 示例 |
| --- | --- | --- |
| 小学英语单词卡制作 | 方法页 + 模板案例 | `/guides/primary-school-english-word-cards` |
| 儿童英语单词卡 | 场景页 + 案例 | `/guides/kids-english-word-cards` |
| 英语启蒙单词卡 | 家长向内容 | `/guides/english-starter-word-cards` |
| 英语课堂游戏词卡 | 教学法内容 | `/guides/classroom-vocabulary-card-games` |
| 英语单词配图 | 功能解释页 | `/guides/english-word-picture-cards` |
| 英语单词发音卡 | 音频功能说明 | `/guides/english-word-audio-cards` |
| 培训机构英语素材 | B 端页面 | `/for-schools` 或 `/for-training-centers` |

### 3.3 不建议第一阶段主攻的词

这些词可以在文案中自然出现，但不建议作为第一阶段核心页面的主关键词。

| 关键词 | 原因 |
| --- | --- |
| AI学习英语 | 太泛，用户可能想要口语、语法、作文、陪练，不一定是词卡 |
| AI背单词 | 更偏个人记忆 App，当前产品更偏素材生成和老师备课 |
| 英语学习软件 | 竞争大，意图宽 |
| 英语学习网站 | 竞争大，产品差异不明显 |
| 单词软件 | 太泛，不利于转化 |

## 4. URL 与页面架构

### 4.1 第一阶段新增页面

建议第一阶段新增 5 个静态 SEO 落地页：

```text
app/(marketing)/ai-word-card/page.tsx
app/(marketing)/english-vocab-card/page.tsx
app/(marketing)/audio-word-card/page.tsx
app/(marketing)/teacher-vocab-cards/page.tsx
app/(marketing)/batch-word-cards/page.tsx
```

使用 `(marketing)` 路由组的好处：

- URL 不会带 `(marketing)`。
- 可以给 SEO 页面建立单独的布局。
- 不影响当前首页、后台、控制台结构。
- 后续可以加入更多内容页。

实际访问路径：

```text
/ai-word-card
/english-vocab-card
/audio-word-card
/teacher-vocab-cards
/batch-word-cards
```

### 4.2 第二阶段新增内容集群

第二阶段可以新增：

```text
app/(marketing)/guides/[slug]/page.tsx
```

内容页不需要一开始就动态化，可以先手写 6-10 个高质量静态页面，验证搜索表现后再考虑程序化。

建议先写这些：

```text
/guides/primary-school-english-word-cards
/guides/kids-english-word-cards
/guides/english-word-audio-cards
/guides/classroom-vocabulary-card-games
/guides/batch-vocabulary-card-workflow
/guides/english-picture-word-cards
```

### 4.3 不应索引的页面

以下页面应该 `noindex`：

```text
/login
/dashboard
/dashboard/*
/admin
/admin/*
/admin-superadmin
/admin-superadmin/*
/api/*
/audio-card/[generationNo]
```

原因：

- 登录页不是 SEO 转化入口。
- 控制台和后台需要登录，搜索结果里没有价值。
- API 不应出现在搜索结果里。
- 动态音频词卡是用户生成内容，质量和权限边界不可控。

## 5. 技术 SEO 实施

### 5.1 新增站点配置文件

建议新增：

```text
lib/site-config.ts
```

不要直接在 metadata 里导入 `src/server/env.ts`。该文件会校验数据库等服务端环境变量，可能导致构建阶段因为 SEO metadata 引入不必要的环境依赖。

建议内容：

```ts
export const SITE_NAME = "教育工坊"

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.APP_BASE_URL ||
  "https://your-domain.com"

export const SITE_DESCRIPTION =
  "教育工坊用 AI 把主题生成英语单词卡，自动整理词汇、场景插画和可点击发音，适合英语老师、家长和培训机构制作课堂词卡与预习素材。"

export function absoluteUrl(path = "/") {
  return new URL(path, SITE_URL).toString()
}
```

上线前必须把默认域名换成真实域名，或在生产环境配置：

```text
NEXT_PUBLIC_SITE_URL=https://真实域名
APP_BASE_URL=https://真实域名
```

### 5.2 更新根 metadata

文件：

```text
app/layout.tsx
```

建议调整：

```ts
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site-config"

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "AI英语单词卡生成器 | 可播放发音词卡制作 | 教育工坊",
    template: "%s | 教育工坊",
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "zh_CN",
    url: "/",
    siteName: SITE_NAME,
    title: "AI英语单词卡生成器 | 可播放发音词卡制作",
    description: SITE_DESCRIPTION,
    images: [
      {
        url: "/ip-concepts/ip-home-hero-assistant.jpg",
        width: 1200,
        height: 630,
        alt: "教育工坊 AI 英语单词卡生成器",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "AI英语单词卡生成器 | 可播放发音词卡制作",
    description: SITE_DESCRIPTION,
    images: ["/ip-concepts/ip-home-hero-assistant.jpg"],
  },
  icons: {
    icon: [
      { url: "/icon-light-32x32.png", media: "(prefers-color-scheme: light)" },
      { url: "/icon-dark-32x32.png", media: "(prefers-color-scheme: dark)" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-icon.png",
  },
}
```

注意：

- `generator: "v0.app"` 建议删除。它对 SEO 没帮助，也不需要暴露。
- 首页 title 不要超过太多，优先放“AI英语单词卡生成器”。
- description 里自然出现“AI、英语单词卡、发音、老师、家长、机构”。

### 5.3 新增 robots.ts

文件：

```text
app/robots.ts
```

建议内容：

```ts
import type { MetadataRoute } from "next"

import { SITE_URL } from "@/lib/site-config"

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/ai-word-card",
          "/english-vocab-card",
          "/audio-word-card",
          "/teacher-vocab-cards",
          "/batch-word-cards",
          "/guides/",
        ],
        disallow: [
          "/api/",
          "/admin/",
          "/admin-superadmin/",
          "/dashboard/",
          "/login",
          "/audio-card/",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
```

### 5.4 新增 sitemap.ts

文件：

```text
app/sitemap.ts
```

第一阶段只放公开可索引页面：

```ts
import type { MetadataRoute } from "next"

import { SITE_URL } from "@/lib/site-config"

const routes = [
  {
    path: "/",
    priority: 1,
    changeFrequency: "weekly",
  },
  {
    path: "/ai-word-card",
    priority: 0.9,
    changeFrequency: "monthly",
  },
  {
    path: "/english-vocab-card",
    priority: 0.85,
    changeFrequency: "monthly",
  },
  {
    path: "/audio-word-card",
    priority: 0.85,
    changeFrequency: "monthly",
  },
  {
    path: "/teacher-vocab-cards",
    priority: 0.8,
    changeFrequency: "monthly",
  },
  {
    path: "/batch-word-cards",
    priority: 0.8,
    changeFrequency: "monthly",
  },
] as const

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date()

  return routes.map((route) => ({
    url: `${SITE_URL}${route.path}`,
    lastModified,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }))
}
```

后续新增 guides 页面后，再追加到这里。

### 5.5 给登录和后台加 noindex

建议新增页面级或 layout 级 metadata。

登录页：

```text
app/login/page.tsx
```

因为当前是 client component，不能直接导出 metadata。建议调整为：

```text
app/login/page.tsx
app/login/login-client.tsx
```

`page.tsx`：

```ts
import type { Metadata } from "next"

import { LoginClient } from "./login-client"

export const metadata: Metadata = {
  title: "登录",
  robots: {
    index: false,
    follow: false,
  },
}

export default function LoginPage() {
  return <LoginClient />
}
```

`login-client.tsx` 保留原来的 `"use client"` 逻辑。

控制台：

```text
app/dashboard/layout.tsx
```

新增：

```ts
import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "账户中心",
  robots: {
    index: false,
    follow: false,
  },
}
```

后台：

```text
app/admin/layout.tsx
app/admin-superadmin/page.tsx
```

同样设置：

```ts
robots: {
  index: false,
  follow: false,
}
```

## 6. 结构化数据实施

### 6.1 新增 JsonLd 组件

建议新增：

```text
components/seo/json-ld.tsx
```

内容：

```tsx
type JsonLdProps = {
  data: Record<string, unknown>
}

export function JsonLd({ data }: JsonLdProps) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  )
}
```

### 6.2 首页 WebApplication schema

首页建议加入：

```tsx
<JsonLd
  data={{
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "教育工坊",
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web",
    url: absoluteUrl("/"),
    description: SITE_DESCRIPTION,
    offers: {
      "@type": "Offer",
      category: "AI English vocabulary card generator",
    },
    audience: [
      {
        "@type": "Audience",
        audienceType: "英语老师",
      },
      {
        "@type": "Audience",
        audienceType: "家长",
      },
      {
        "@type": "Audience",
        audienceType: "英语培训机构",
      },
    ],
  }}
/>
```

位置：

```text
app/page.tsx
```

在 `<main>` 内或旁边渲染都可以。

### 6.3 落地页 FAQPage schema

每个落地页底部建议有 FAQ，同时输出 `FAQPage` schema。

示例：

```tsx
<JsonLd
  data={{
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  }}
/>
```

FAQ 内容必须和页面可见内容一致，不要只在 JSON-LD 里塞关键词。

## 7. 首页内容优化

### 7.1 首页 SEO 目标

首页主打：

```text
AI英语单词卡生成器
```

辅助承接：

```text
AI单词卡
英语词卡生成
可播放发音词卡
英语老师备课工具
批量生成英语单词卡
```

### 7.2 首页 title 与 description

Title：

```text
AI英语单词卡生成器 | 可播放发音词卡制作 | 教育工坊
```

Description：

```text
教育工坊用 AI 把主题生成英语单词卡，自动整理词汇、场景插画和可点击发音，适合英语老师、家长和培训机构制作课堂词卡与预习素材。
```

### 7.3 首页 H1 调整方案

当前 H1 有品牌感，建议不要完全抹掉。可以改成：

```tsx
<h1 className="mt-5 max-w-[22rem] font-serif text-4xl font-semibold leading-[1.08] text-balance sm:max-w-4xl sm:text-5xl lg:text-[4rem]">
  用
  <span className="relative mx-2 inline-block px-1 text-[#0ea5e9]">
    <span className="relative z-10 italic">AI</span>
    <span className="absolute inset-x-0 bottom-1 h-2 rotate-[-2deg] rounded-full bg-[#8bd8ff]/45" />
  </span>
  <span className="inline-block whitespace-nowrap">生成可播放英语词卡</span>
</h1>
```

副标题：

```text
输入一个课堂主题，自动整理英语词汇、组织画面、生成插画，并变成能点击单词播放发音的教学卡片。
```

这样既保留当前视觉结构，又更直接命中关键词。

### 7.4 首页增加 SEO 内容区

首页不要变成长篇文章，但应该在工作台下面增加可索引的说明区。

建议新增组件：

```text
components/seo/home-seo-sections.tsx
```

并在：

```text
app/page.tsx
```

中放在 `<Workbench />` 之后：

```tsx
<HomeSeoSections />
```

内容区建议包括 4 块：

1. `AI 英语单词卡生成器适合谁`
2. `从主题到发音词卡的生成流程`
3. `英语老师和机构如何批量备课`
4. `常见问题`

### 7.5 首页内容区文案草稿

#### 区块一：适合谁

标题：

```text
适合英语老师、家长和培训机构的 AI 单词卡工具
```

正文：

```text
教育工坊不是单纯的背单词软件，而是一个面向教学素材生产的 AI 英语单词卡生成器。老师可以输入课堂主题，快速得到一组带场景的英语词汇卡；家长可以把孩子正在学习的主题变成可视化词卡；培训机构可以批量生成统一风格的课堂素材，并添加机构水印。
```

#### 区块二：生成流程

标题：

```text
输入主题，自动生成场景、单词和发音词卡
```

步骤：

```text
1. 输入主题，例如“机场候机厅的常见设施”。
2. AI 自动整理适合教学的英语词汇。
3. 系统生成场景插画和单词标注。
4. 词卡生成后，可以打开音频页面，点击英文单词播放发音。
5. 老师可以下载图片，或把音频词卡链接发给学生预习。
```

#### 区块三：批量备课

标题：

```text
批量生成英语词卡，减少重复备课
```

正文：

```text
对于英语培训机构、教研团队和高频备课老师，批量生成可以一次准备多个主题的词卡。比如一节自然主题课程，可以同时生成 rainforest、lake、mountain、animals 等不同场景素材，再统一下载、筛选和复用。
```

#### 区块四：FAQ

问题建议：

```text
AI 单词卡生成器能做什么？
生成的英语单词卡能播放发音吗？
适合小学英语老师使用吗？
可以批量生成多张英语词卡吗？
生成后的词卡可以下载吗？
机构可以添加自己的 Logo 或水印吗？
```

## 8. SEO 落地页共用设计规范

用户明确要求样式和页面保持高度一致，因此落地页不应该做成另一套“营销模板”。必须沿用当前产品的视觉语言。

### 8.1 视觉基调

沿用当前项目的基调：

```text
背景：#faf8f4 / bg-background
主文本：#1c1917 / text-foreground
卡片：#ffffff / bg-card
边框：#e7e2d6 / border-border
主橙色：#f97316 / #ea580c
辅助蓝色：#0ea5e9 / #8bd8ff
辅助青绿色：#0f766e / #14b8a6
字体：Inter + Source Serif 4
```

### 8.2 布局原则

落地页要像当前首页的延伸：

- 顶部继续用 `SiteHeader`。
- 首屏使用 `bg-background`。
- 内容最大宽度优先使用 `max-w-6xl`。
- Hero 居中，和首页工作台一致。
- 主标题使用 `font-serif`。
- 使用当前的圆角、边框、浅阴影和半透明白色。
- CTA 按钮使用现有 `Button` 组件。
- 图标使用 `lucide-react`，不要手写新 SVG。
- 不做夸张渐变，不做完全不同的营销站视觉。
- 不使用全屏大图盖住产品主体。

### 8.3 可复用落地页组件

建议新增：

```text
components/seo/marketing-page-shell.tsx
components/seo/seo-landing-page.tsx
```

页面数据化，避免 5 个页面重复写一堆 JSX。

数据结构建议：

```ts
export type SeoLandingPageData = {
  slug: string
  title: string
  description: string
  eyebrow: string
  h1: React.ReactNode
  intro: string
  primaryCta: {
    label: string
    href: string
  }
  secondaryCta?: {
    label: string
    href: string
  }
  highlights: Array<{
    title: string
    description: string
  }>
  workflow: Array<{
    title: string
    description: string
  }>
  useCases: Array<{
    title: string
    description: string
  }>
  faqs: Array<{
    question: string
    answer: string
  }>
}
```

### 8.4 落地页 Shell 结构

推荐结构：

```tsx
export function SeoLandingPage({ page }: { page: SeoLandingPageData }) {
  return (
    <main className="min-h-screen bg-background">
      <SiteHeader brandVariant="mascot" />

      <section className="relative overflow-hidden px-4 pb-14 pt-14 sm:pb-18 sm:pt-18">
        <div className="pointer-events-none absolute inset-x-[-16%] top-[-7rem] -z-10 h-[34rem] overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-[24rem] bg-[radial-gradient(ellipse_at_top,#e8f7ff_0%,rgba(232,247,255,0.7)_34%,rgba(250,248,244,0)_72%)]" />
        </div>

        <div className="mx-auto max-w-6xl">
          <div className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#cdeaf6] bg-white/78 px-3 py-1.5 text-xs font-medium text-[#1681ad] shadow-[0_16px_44px_-34px_rgba(14,116,144,0.9)] backdrop-blur">
              {page.eyebrow}
            </div>

            <h1 className="mt-5 font-serif text-4xl font-semibold leading-[1.08] text-balance sm:text-5xl lg:text-[4rem]">
              {page.h1}
            </h1>

            <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-pretty text-[#6d7680] sm:text-base">
              {page.intro}
            </p>

            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild className="rounded-full bg-[#f97316] text-white hover:bg-[#ea580c]">
                <Link href={page.primaryCta.href}>{page.primaryCta.label}</Link>
              </Button>
              {page.secondaryCta ? (
                <Button asChild variant="outline" className="rounded-full">
                  <Link href={page.secondaryCta.href}>{page.secondaryCta.label}</Link>
                </Button>
              ) : null}
            </div>
          </div>

          {/* highlights / workflow / use cases / FAQ */}
        </div>
      </section>
    </main>
  )
}
```

### 8.5 区块样式规范

#### 信息卡片

使用：

```text
rounded-[1.35rem]
border border-border
bg-card
shadow-[0_20px_58px_-42px_rgba(44,33,25,0.85)]
```

移动端：

```text
grid-cols-1
gap-3
px-4
```

桌面端：

```text
md:grid-cols-3
md:gap-4
```

#### 小标签

使用：

```text
inline-flex items-center gap-2 rounded-full border border-[#cdeaf6] bg-white/78 px-3 py-1.5 text-xs font-medium text-[#1681ad]
```

#### CTA

主按钮：

```text
rounded-full bg-[#f97316] text-white hover:bg-[#ea580c]
```

次按钮：

```text
rounded-full border-border bg-white/80
```

#### 图标

使用 `lucide-react`，推荐：

```text
Sparkles
Volume2
BookOpen
GraduationCap
Layers3
Download
Share2
QrCode
MousePointerClick
School
Users
```

## 9. 五个落地页的具体内容

### 9.1 `/ai-word-card`

主关键词：

```text
AI单词卡生成器
```

Title：

```text
AI单词卡生成器 | 输入主题生成英语词卡
```

Description：

```text
用教育工坊 AI 单词卡生成器输入主题，自动整理英语词汇、生成场景插画和可播放发音词卡，适合老师备课、家长陪学和机构批量制作素材。
```

H1：

```text
AI 单词卡生成器，把主题变成英语词卡
```

页面重点：

- 输入主题即可生成。
- 不需要自己找图、排版、整理词汇。
- 生成后可以下载图片。
- 可以打开音频词卡，点击单词听发音。

FAQ：

```text
AI 单词卡生成器和普通模板有什么区别？
可以自己指定主题吗？
生成的单词会自动配图吗？
适合英语课堂使用吗？
```

### 9.2 `/english-vocab-card`

主关键词：

```text
英语单词卡制作
```

Title：

```text
英语单词卡制作工具 | AI生成课堂词卡
```

Description：

```text
教育工坊帮助老师和家长快速制作英语单词卡，输入主题即可生成词汇、插画和可播放发音的音频词卡，适合课堂教学、预习和复习。
```

H1：

```text
更快制作英语单词卡和课堂词卡
```

页面重点：

- 从“制作工具”角度解释。
- 对比传统制作流程：找词、找图、排版、导出。
- 强调适合老师备课和家长陪学。

FAQ：

```text
英语单词卡制作需要准备图片吗？
可以做儿童英语单词卡吗？
能不能下载生成后的卡片？
可以反复修改主题重新生成吗？
```

### 9.3 `/audio-word-card`

主关键词：

```text
可播放英语单词卡
```

Title：

```text
可播放英语单词卡 | 点击单词听发音的音频词卡
```

Description：

```text
教育工坊可以把英语词卡变成可播放音频卡，学生打开链接后点击图片里的英文单词即可听发音，适合课堂互动、课前预习和家庭复习。
```

H1：

```text
让英语单词卡可以点击播放发音
```

页面重点：

- 点击图片里的英文单词播放发音。
- 适合发给学生预习。
- 适合课堂投屏互动。
- 可生成二维码图片。

FAQ：

```text
音频词卡怎么播放发音？
学生需要登录才能听发音吗？
音频词卡可以分享给学生吗？
图片里的每个单词都能点击吗？
```

注意：

当前动态音频页 `/audio-card/[generationNo]` 仍保持 noindex。这个落地页只解释功能，不开放用户生成内容给搜索引擎。

### 9.4 `/teacher-vocab-cards`

主关键词：

```text
英语老师备课工具
```

Title：

```text
英语老师备课工具 | AI生成课堂单词卡
```

Description：

```text
教育工坊为英语老师提供 AI 词卡生成工具，输入课堂主题即可生成英语词汇、场景插画和可播放发音词卡，减少找图、排版和重复备课时间。
```

H1：

```text
给英语老师的 AI 词卡备课工具
```

页面重点：

- 老师备课效率。
- 课堂主题变成词卡素材。
- 可用于预习、课堂展示、复习。
- 支持批量主题。

FAQ：

```text
英语老师可以用它做哪些课堂素材？
适合小学英语还是成人英语？
可以一次生成多个主题吗？
生成结果不满意可以重试吗？
```

### 9.5 `/batch-word-cards`

主关键词：

```text
批量生成英语词卡
```

Title：

```text
批量生成英语词卡 | 机构和老师的 AI 备课素材工具
```

Description：

```text
教育工坊支持批量生成英语词卡，适合英语老师、教研团队和培训机构一次制作多个主题的课堂图片、音频词卡和机构水印素材。
```

H1：

```text
一次批量生成多组英语教学词卡
```

页面重点：

- 一行一个主题。
- 多个主题一起生成。
- 候选图选择。
- 批量下载。
- 机构水印。

FAQ：

```text
一次可以批量生成多少个主题？
批量生成能添加机构水印吗？
失败的图片会扣费吗？
适合培训机构统一制作素材吗？
```

## 10. 内部链接策略

### 10.1 首页链接到落地页

首页 SEO 内容区底部增加：

```text
相关功能：
- AI 单词卡生成器
- 英语单词卡制作
- 可播放英语单词卡
- 英语老师备课工具
- 批量生成英语词卡
```

链接到对应落地页。

### 10.2 落地页链接回首页工作台

每个落地页首屏 CTA：

```text
开始生成英语词卡
```

链接：

```text
/
```

如果希望自动滚动到输入框，后续可以给首页工作台加锚点：

```text
/#generate
```

实现方式：

```tsx
<form id="generate" ...>
```

### 10.3 落地页互相链接

每个落地页底部增加“继续了解”：

```text
如果你更关注发音互动，可以看：可播放英语单词卡
如果你是老师备课，可以看：英语老师备课工具
如果你要一次准备一组课程，可以看：批量生成英语词卡
```

内链锚文本要自然，不要每个地方都硬塞完全一样的关键词。

## 11. 内容写作规则

### 11.1 每个页面只主打一组搜索意图

不要一个页面同时主打：

```text
AI学习英语
AI背单词
英语单词卡
英语老师备课
英语培训机构素材
```

这样会导致页面主题混乱。每页只选一个主关键词，其他词自然出现。

### 11.2 文案必须贴合产品真实能力

当前产品真实能力包括：

- 输入主题。
- AI 扩展场景与词汇。
- 生成英语单词卡插画。
- 支持单张和批量生成。
- 支持候选图。
- 支持音频词卡。
- 支持点击单词播放发音。
- 支持下载。
- 支持二维码音频图。
- 支持机构水印。

不要写当前没有的能力，例如：

- AI 口语陪练。
- 自动批改作文。
- 真人外教。
- 系统化课程。
- 背单词记忆曲线。
- 单词测试题库。

### 11.3 避免 AI 味文案

不要大量使用这些空泛词：

```text
赋能
重塑
革新
全方位
一站式
极致体验
智能化解决方案
```

建议用具体场景：

```text
英语老师备课时，不需要先找图、再排版、再整理词汇。输入“机场候机厅”，系统会生成包含 gate、boarding pass、luggage 等词汇的场景词卡，并提供可点击发音的音频页面。
```

## 12. 快速推进计划

### 12.1 第 1 天：技术基础

目标：让网站具备可抓取、可识别、可提交的 SEO 基础。

任务：

- 新增 `lib/site-config.ts`。
- 更新 `app/layout.tsx` metadata。
- 新增 `app/robots.ts`。
- 新增 `app/sitemap.ts`。
- 给 `/login` 拆分 client component 并加 noindex。
- 给 `/dashboard`、`/admin`、`/admin-superadmin` 加 noindex。
- 保持 `/audio-card/[generationNo]` noindex。

验收：

```powershell
npm run lint
npm run build
```

本地启动后访问：

```text
/robots.txt
/sitemap.xml
```

确认：

- sitemap 只包含公开 SEO 页面。
- robots 不允许 `/api/`、`/dashboard/`、`/admin/`、`/audio-card/`。
- 首页 HTML 有正确 title 和 description。

### 12.2 第 2 天：首页 SEO 内容区

目标：首页保留工作台体验，同时补足搜索引擎可理解的产品说明。

任务：

- 调整首页 H1 和副标题。
- 新增 `components/seo/home-seo-sections.tsx`。
- 首页增加产品说明、流程、适用人群、FAQ。
- 首页加入 `WebApplication` JSON-LD。

验收：

- 桌面端 1366px 首屏仍像当前工作台，不变成普通营销页。
- 移动端首屏不出现文字拥挤。
- 首页源码里能看到 FAQ 和说明文字。
- Playwright 检查桌面和移动截图。

### 12.3 第 3-4 天：五个落地页

目标：快速上线第一组高匹配关键词页面。

任务：

- 新增 `components/seo/json-ld.tsx`。
- 新增 `components/seo/seo-landing-page.tsx`。
- 新增 `lib/seo-pages.tsx` 或 `lib/seo-pages.ts` 存放页面数据。
- 新增 5 个页面：
  - `/ai-word-card`
  - `/english-vocab-card`
  - `/audio-word-card`
  - `/teacher-vocab-cards`
  - `/batch-word-cards`
- 每页配置独立 metadata。
- 每页加 FAQPage JSON-LD。
- 每页 CTA 回首页。
- sitemap 加入这些页面。

验收：

- 每个页面只有一个 H1。
- title 和 H1 匹配主关键词。
- 页面视觉和首页一致。
- 每个页面有至少 700-1200 字的高质量说明内容。
- FAQ 可见且结构化数据与可见 FAQ 一致。

### 12.4 第 5 天：内链与 QA

目标：让所有 SEO 页面形成闭环。

任务：

- 首页 SEO 区块链接到 5 个落地页。
- 5 个落地页互相推荐 2-3 个相关页面。
- 检查所有链接能正常打开。
- 检查 metadata、canonical、robots。
- 检查移动端文本不溢出。

验收命令：

```powershell
npm run lint
npm run build
```

浏览器验收：

```text
/
/ai-word-card
/english-vocab-card
/audio-word-card
/teacher-vocab-cards
/batch-word-cards
/robots.txt
/sitemap.xml
```

### 12.5 第 2 周：Search Console 与内容扩展

目标：开始拿真实搜索数据。

任务：

- 提交 sitemap 到 Google Search Console。
- 提交 sitemap 到 Bing Webmaster Tools。
- 检查首页和 5 个落地页是否可索引。
- 增加 3-5 篇 guides 内容。
- 建立关键词表现表。

需要记录：

```text
页面
目标关键词
展示次数
点击次数
CTR
平均排名
是否需要改 title
是否需要补内容
```

## 13. 验收清单

### 13.1 技术 SEO

- [ ] `metadataBase` 已配置真实域名。
- [ ] 首页有唯一 title 和 description。
- [ ] 每个落地页有独立 title 和 description。
- [ ] 每个落地页有 canonical。
- [ ] `/robots.txt` 可访问。
- [ ] `/sitemap.xml` 可访问。
- [ ] sitemap 不包含后台、API、登录后页面。
- [ ] 登录页 noindex。
- [ ] dashboard noindex。
- [ ] admin noindex。
- [ ] audio-card 动态页 noindex。
- [ ] 首页有 WebApplication JSON-LD。
- [ ] FAQ 页面有 FAQPage JSON-LD。

### 13.2 页面内容

- [ ] 首页主关键词是“AI英语单词卡生成器”。
- [ ] `/ai-word-card` 主关键词是“AI单词卡生成器”。
- [ ] `/english-vocab-card` 主关键词是“英语单词卡制作”。
- [ ] `/audio-word-card` 主关键词是“可播放英语单词卡”。
- [ ] `/teacher-vocab-cards` 主关键词是“英语老师备课工具”。
- [ ] `/batch-word-cards` 主关键词是“批量生成英语词卡”。
- [ ] 每页只有一个 H1。
- [ ] 每页至少 3 个 H2。
- [ ] 每页 FAQ 至少 4 个问题。
- [ ] 每页 CTA 清晰指向首页工具。
- [ ] 内链锚文本自然。

### 13.3 视觉一致性

- [ ] 顶部使用现有 `SiteHeader`。
- [ ] 品牌使用现有 `BrandLockup`。
- [ ] 背景使用 `bg-background`。
- [ ] 卡片使用 `bg-card` 和 `border-border`。
- [ ] 主按钮使用现有 `Button`。
- [ ] 图标使用 `lucide-react`。
- [ ] 标题使用 `font-serif`。
- [ ] 页面最大宽度与现有首页一致，优先 `max-w-6xl`。
- [ ] 不引入新的主色体系。
- [ ] 不引入新的 UI 组件库。
- [ ] 移动端文本不溢出。
- [ ] 桌面端首屏不变成普通营销落地页。

### 13.4 构建与 QA

- [ ] `npm run lint` 通过。
- [ ] `npm run build` 通过。
- [ ] 桌面端 1366px 截图通过。
- [ ] 移动端 390px 截图通过。
- [ ] 所有新增页面无控制台错误。
- [ ] 所有 CTA 链接可访问。
- [ ] `/robots.txt` 内容符合预期。
- [ ] `/sitemap.xml` 内容符合预期。

## 14. 推荐实施顺序

优先级最高：

```text
1. app/layout.tsx metadata
2. app/robots.ts
3. app/sitemap.ts
4. login/dashboard/admin noindex
5. 首页 H1 + SEO 内容区
6. WebApplication JSON-LD
7. 五个落地页
8. FAQPage JSON-LD
9. 内链
10. Search Console 提交
```

不要先做的事：

```text
1. 不要先写几十篇低质量文章。
2. 不要开放所有用户生成 audio-card 给搜索引擎。
3. 不要为了 SEO 把首页工作台改成纯营销页。
4. 不要引入新 UI 库。
5. 不要做英文站或多语言，除非中文 SEO 基础已经跑通。
6. 不要堆关键词。
```

## 15. 后续可扩展方向

### 15.1 精选案例库

当系统积累足够好的词卡后，可以建立人工精选案例页：

```text
/examples
/examples/airport-vocabulary-card
/examples/rainforest-vocabulary-card
/examples/restaurant-vocabulary-card
```

每个案例页包含：

- 主题说明。
- 生成图片。
- 单词列表。
- 适合课堂怎么用。
- CTA：用这个主题生成我的词卡。

注意：只收录人工筛选后的案例，不直接开放所有用户生成页。

### 15.2 教学法内容

可写：

```text
英语单词卡怎么用于课堂导入
小学英语词汇课怎么设计
如何用图片帮助孩子记英语单词
英语培训机构如何统一备课素材
```

这些内容可以为产品页输送内链权重。

### 15.3 机构页面

如果 B 端客户重要，可以新增：

```text
/for-schools
/for-training-centers
```

重点打：

```text
培训机构英语教学素材
英语机构备课工具
英语教研素材批量生成
机构水印单词卡
```

## 16. 最小可行版本

如果只想用最快速度推进，最小版本是：

```text
第 1 批：
1. 改 metadata
2. 加 robots
3. 加 sitemap
4. 加 noindex
5. 首页补 SEO 内容区

第 2 批：
1. 做 /ai-word-card
2. 做 /audio-word-card
3. 做 /teacher-vocab-cards

第 3 批：
1. 做 /english-vocab-card
2. 做 /batch-word-cards
3. 加 guides 内容
```

最小版本的目标不是一次覆盖所有词，而是先让 Google 明白这个网站到底是什么，并让最贴合产品的 3 个关键词有页面承接。

## 17. 最终判断标准

这次 SEO 优化做对的表现：

- 搜索引擎能识别：这是一个 AI 英语单词卡生成工具。
- 用户打开首页后不用读很久，就知道能输入主题生成词卡。
- 老师、家长、机构都能在页面里看到自己的使用场景。
- 页面看起来仍然是当前教育工坊的一部分，不像外包营销页。
- 后台、API、用户动态内容不会污染索引。
- 后续新增页面有统一模板，不需要每次重新设计。

一句话总结：

```text
先用技术 SEO 让搜索引擎能抓，使用首页说明让搜索引擎能懂，再用 5 个高匹配落地页承接长尾词，最后用教学内容和精选案例扩大覆盖面。
```
