import Link from "next/link"
import {
  BookOpen,
  GraduationCap,
  Layers3,
  MousePointerClick,
  QrCode,
  School,
  Sparkles,
  Volume2,
} from "lucide-react"

import { JsonLd } from "@/components/seo/json-ld"
import { Button } from "@/components/ui/button"
import { absoluteUrl, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site-config"

const audienceCards = [
  {
    title: "英语老师备课",
    description:
      "输入课堂主题，快速生成带场景的英语单词卡，减少找图、整理词汇和排版的重复工作。",
    icon: GraduationCap,
  },
  {
    title: "家长陪学复习",
    description:
      "把孩子正在学习的主题变成可视化词卡，用图片和发音帮助孩子理解单词。",
    icon: BookOpen,
  },
  {
    title: "机构批量素材",
    description:
      "教研团队可以批量准备多个主题，统一风格、统一水印，方便课程复用。",
    icon: School,
  },
]

const workflowSteps = [
  {
    title: "输入主题",
    description: "例如“机场候机厅的常见设施”或“原始森林里的动物和植物”。",
    icon: Sparkles,
  },
  {
    title: "整理词汇",
    description: "AI 会围绕主题整理适合教学的英语单词和场景表达。",
    icon: Layers3,
  },
  {
    title: "生成词卡",
    description: "系统把词汇组织成场景插画，生成适合课堂和家庭使用的英语单词卡。",
    icon: MousePointerClick,
  },
  {
    title: "播放发音",
    description: "生成后的音频词卡可以打开成网页，点击英文单词即可听发音。",
    icon: Volume2,
  },
]

const relatedLinks = [
  { href: "/ai-word-card", label: "AI 单词卡生成器" },
  { href: "/english-vocab-card", label: "英语单词卡制作" },
  { href: "/audio-word-card", label: "可播放英语单词卡" },
  { href: "/teacher-vocab-cards", label: "英语老师备课工具" },
  { href: "/batch-word-cards", label: "批量生成英语词卡" },
]

const faqs = [
  {
    question: "AI 单词卡生成器能做什么？",
    answer:
      "它可以根据一个课堂主题自动整理英语词汇、生成场景插画，并把结果变成适合课堂展示、下载和分享的英语单词卡。",
  },
  {
    question: "生成的英语单词卡能播放发音吗？",
    answer:
      "可以。词卡生成后可以打开独立音频页面，学生点击图片里的英文单词，或从词表中选择单词播放发音。",
  },
  {
    question: "适合小学英语老师使用吗？",
    answer:
      "适合。老师可以按单元主题、自然场景、生活场景或课堂活动生成词卡，用于导入、讲解、复习和预习。",
  },
  {
    question: "可以批量生成多张英语词卡吗？",
    answer:
      "可以。批量模式支持一行一个主题，适合老师和培训机构一次准备一组课程素材。",
  },
  {
    question: "机构可以添加自己的 Logo 或水印吗？",
    answer:
      "可以。开通相关权益并配置机构水印后，导出的词卡图片可以带上机构标识，方便统一教学素材风格。",
  },
]

export function HomeSeoSections() {
  return (
    <section className="px-4 pb-20 pt-8 sm:pb-24 sm:pt-12">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "WebApplication",
              name: SITE_NAME,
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
            },
            {
              "@type": "FAQPage",
              mainEntity: faqs.map((faq) => ({
                "@type": "Question",
                name: faq.question,
                acceptedAnswer: {
                  "@type": "Answer",
                  text: faq.answer,
                },
              })),
            },
          ],
        }}
      />

      <div className="mx-auto max-w-6xl">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#cdeaf6] bg-white/78 px-3 py-1.5 text-xs font-medium text-[#1681ad] shadow-[0_16px_44px_-34px_rgba(14,116,144,0.9)] backdrop-blur">
            <Sparkles className="h-3.5 w-3.5" />
            AI 英语单词卡生成器
          </div>
          <h2 className="mt-5 font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            适合英语老师、家长和培训机构的 AI 单词卡工具
          </h2>
          <p className="mt-4 text-sm leading-7 text-[#6d7680] sm:text-base">
            园丁AI不是单纯的背单词软件，而是面向教学素材生产的
            AI 英语单词卡生成器。输入一个课堂主题，就能把英语词汇、场景插画和可点击发音的音频词卡串成完整素材。
          </p>
        </div>

        <div className="mt-8 grid gap-3 md:grid-cols-3 md:gap-4">
          {audienceCards.map((item) => {
            const Icon = item.icon
            return (
              <article
                key={item.title}
                className="rounded-[1.35rem] border border-border bg-card p-5 shadow-[0_20px_58px_-42px_rgba(44,33,25,0.85)]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#cdeaf6] bg-[#e8f7ff] text-[#0ea5e9]">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-foreground">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {item.description}
                </p>
              </article>
            )
          })}
        </div>

        <div className="mt-12">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-[#f7d7bd] bg-[#fff7ed] px-3 py-1.5 text-xs font-semibold text-[#b85f17]">
                <QrCode className="h-3.5 w-3.5" />
                从主题到发音词卡
              </div>
              <h2 className="mt-4 font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                输入主题，自动生成场景、单词和发音词卡
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
                从一个主题出发，把词汇整理、图片生成、发音互动和分享下载串成同一条工作流。
              </p>
            </div>
            <Button
              asChild
              className="w-full rounded-full bg-[#f97316] text-white hover:bg-[#ea580c] sm:w-auto"
            >
              <Link href="/#generate">开始生成英语词卡</Link>
            </Button>
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-4">
            {workflowSteps.map((step, index) => {
              const Icon = step.icon
              return (
                <div
                  key={step.title}
                  className="rounded-[1.35rem] border border-border bg-card p-4 shadow-[0_20px_58px_-42px_rgba(44,33,25,0.85)]"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#1681ad]">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#0ea5e9]">
                      {index + 1}
                    </span>
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-foreground">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    {step.description}
                  </p>
                </div>
              )
            })}
          </div>
        </div>

        <div className="mt-10 grid gap-4 lg:grid-cols-[1fr_0.95fr]">
          <article className="rounded-[1.35rem] border border-border bg-card p-5 shadow-[0_20px_58px_-42px_rgba(44,33,25,0.85)] sm:p-7">
            <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
              批量生成英语词卡，减少重复备课
            </h2>
            <p className="mt-4 text-sm leading-7 text-muted-foreground">
              对于英语培训机构、教研团队和高频备课老师，批量生成可以一次准备多个主题的词卡。比如一节自然主题课程，可以同时生成 rainforest、lake、mountain、animals 等不同场景素材，再统一下载、筛选和复用。
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {relatedLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:border-[#0ea5e9]/60 hover:text-[#1681ad]"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </article>

          <div className="rounded-[1.35rem] border border-border bg-card p-5 shadow-[0_20px_58px_-42px_rgba(44,33,25,0.85)] sm:p-7">
            <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
              常见问题
            </h2>
            <div className="mt-5 space-y-4">
              {faqs.slice(0, 4).map((faq) => (
                <div key={faq.question}>
                  <h3 className="text-sm font-semibold text-foreground">
                    {faq.question}
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    {faq.answer}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
