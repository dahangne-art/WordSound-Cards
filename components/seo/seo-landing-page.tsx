import Link from "next/link"
import Image from "next/image"
import { ArrowRight, CheckCircle2, Sparkles } from "lucide-react"

import { JsonLd } from "@/components/seo/json-ld"
import { MobileHeader } from "@/components/mobile/mobile-shell"
import { SiteHeader } from "@/components/site-header"
import { Button } from "@/components/ui/button"
import type { SeoLandingPageData } from "@/lib/seo-pages"
import { absoluteUrl, SITE_NAME } from "@/lib/site-config"

export function SeoLandingPage({ page }: { page: SeoLandingPageData }) {
  return (
    <main className="min-h-screen bg-background">
      <div className="hidden md:block">
        <SiteHeader brandVariant="mascot" />
      </div>
      <MobileHeader showBrand loginHref={`/login?next=/${page.slug}`} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "WebApplication",
              name: SITE_NAME,
              applicationCategory: "EducationalApplication",
              operatingSystem: "Web",
              url: absoluteUrl(`/${page.slug}`),
              description: page.description,
              offers: {
                "@type": "Offer",
                category: "AI English vocabulary card generator",
              },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                {
                  "@type": "ListItem",
                  position: 1,
                  name: "首页",
                  item: absoluteUrl("/"),
                },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: page.eyebrow,
                  item: absoluteUrl(`/${page.slug}`),
                },
              ],
            },
            {
              "@type": "FAQPage",
              mainEntity: page.faqs.map((faq) => ({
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

      <section className="relative overflow-hidden px-4 pb-14 pt-14 sm:pb-18 sm:pt-18">
        <div
          className="pointer-events-none absolute inset-x-[-16%] top-[-7rem] -z-10 h-[34rem] overflow-hidden"
          aria-hidden="true"
        >
          <div className="absolute inset-x-0 top-0 h-[24rem] bg-[radial-gradient(ellipse_at_top,#e8f7ff_0%,rgba(232,247,255,0.7)_34%,rgba(250,248,244,0)_72%)]" />
          <div className="absolute left-1/2 top-10 h-72 w-[44rem] -translate-x-1/2 rounded-[50%] border border-[#b7e3f6]/55" />
          <div className="absolute left-1/2 top-20 h-80 w-[58rem] -translate-x-1/2 rounded-[50%] border border-[#dbeef6]/70" />
        </div>

        <div className="mx-auto max-w-6xl">
          <div className="grid items-center gap-8 lg:grid-cols-[0.92fr_1.08fr] lg:gap-10">
            <div className="text-center lg:text-left">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#cdeaf6] bg-white/78 px-3 py-1.5 text-xs font-medium text-[#1681ad] shadow-[0_16px_44px_-34px_rgba(14,116,144,0.9)] backdrop-blur">
                <Sparkles className="h-3.5 w-3.5" />
                {page.eyebrow}
              </div>

              <h1 className="mt-5 font-serif text-4xl font-semibold leading-[1.08] text-balance sm:text-5xl lg:text-[4rem]">
                {page.h1}
              </h1>

              <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-pretty text-[#6d7680] sm:text-base lg:mx-0">
                {page.intro}
              </p>

              <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
                <Button
                  asChild
                  className="rounded-full bg-[#f97316] text-white hover:bg-[#ea580c]"
                >
                  <Link href={page.primaryCta.href}>
                    {page.primaryCta.label}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                {page.secondaryCta ? (
                  <Button asChild variant="outline" className="rounded-full">
                    <Link href={page.secondaryCta.href}>
                      {page.secondaryCta.label}
                    </Link>
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="relative mx-auto w-full max-w-[42rem]">
              <div className="absolute -inset-3 rounded-[2rem] border border-[#cdeaf6]/70 bg-white/48 shadow-[0_24px_70px_-54px_rgba(14,116,144,0.9)]" />
              <div className="relative overflow-hidden rounded-[1.65rem] border border-[#cdeaf6] bg-white shadow-[0_26px_70px_-46px_rgba(44,33,25,0.85)]">
                <div className="relative aspect-[16/10] bg-secondary">
                  <Image
                    src={page.heroImage.src}
                    alt={page.heroImage.alt}
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 640px"
                    className="object-cover"
                  />
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-border bg-white/94 px-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-foreground">
                      {page.heroImage.caption}
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      示例图片来自当前园丁AI素材库
                    </div>
                  </div>
                  <span className="hidden rounded-full bg-[#e8f7ff] px-3 py-1.5 text-xs font-semibold text-[#1681ad] sm:inline-flex">
                    Product preview
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-10 grid gap-3 md:grid-cols-3 md:gap-4">
            {page.highlights.map((item) => {
              const Icon = item.icon
              return (
                <article
                  key={item.title}
                  className="rounded-[1.35rem] border border-border bg-card p-5 shadow-[0_20px_58px_-42px_rgba(44,33,25,0.85)]"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#cdeaf6] bg-[#e8f7ff] text-[#0ea5e9]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h2 className="mt-4 text-base font-semibold text-foreground">
                    {item.title}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {item.description}
                  </p>
                </article>
              )
            })}
          </div>

          <section className="mt-12">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full border border-[#f7d7bd] bg-[#fff7ed] px-3 py-1.5 text-xs font-semibold text-[#b85f17]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  生成流程
                </div>
                <h2 className="mt-4 font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  从主题到英语词卡的完整流程
                </h2>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
                  按当前工作台的流程完成输入、生成、筛选和分享，不需要在多个工具之间来回切换。
                </p>
              </div>
              <Button
                asChild
                className="w-full rounded-full bg-[#f97316] text-white hover:bg-[#ea580c] sm:w-auto"
              >
                <Link href="/#generate">现在输入主题</Link>
              </Button>
            </div>

            <div className="mt-6 grid gap-3 md:grid-cols-4">
              {page.workflow.map((step, index) => {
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
          </section>

          <section className="mt-12">
            <div className="grid gap-6 lg:grid-cols-[0.82fr_1.18fr] lg:items-center">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full border border-[#cdeaf6] bg-white/78 px-3 py-1.5 text-xs font-medium text-[#1681ad] shadow-[0_16px_44px_-34px_rgba(14,116,144,0.9)] backdrop-blur">
                  <Sparkles className="h-3.5 w-3.5" />
                  {page.showcase.eyebrow}
                </div>
                <h2 className="mt-4 font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  {page.showcase.title}
                </h2>
                <p className="mt-3 text-sm leading-7 text-muted-foreground">
                  {page.showcase.description}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {page.showcase.images.map((image) => (
                  <figure
                    key={image.src}
                    className="overflow-hidden rounded-[1.35rem] border border-border bg-card shadow-[0_20px_58px_-42px_rgba(44,33,25,0.85)]"
                  >
                    <div className="relative aspect-[16/10] bg-secondary">
                      <Image
                        src={image.src}
                        alt={image.alt}
                        fill
                        sizes="(max-width: 640px) 100vw, 360px"
                        className="object-cover"
                      />
                    </div>
                    <figcaption className="border-t border-border px-4 py-3 text-sm font-semibold text-foreground">
                      {image.label}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </section>

          <div className="mt-10 grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
            <section className="rounded-[1.35rem] border border-border bg-card p-5 shadow-[0_20px_58px_-42px_rgba(44,33,25,0.85)] sm:p-7">
              <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                适合这些使用场景
              </h2>
              <div className="mt-5 space-y-4">
                {page.useCases.map((item) => (
                  <article key={item.title}>
                    <h3 className="text-sm font-semibold text-foreground">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      {item.description}
                    </p>
                  </article>
                ))}
              </div>
            </section>

            <section className="rounded-[1.35rem] border border-border bg-card p-5 shadow-[0_20px_58px_-42px_rgba(44,33,25,0.85)] sm:p-7">
              <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                常见问题
              </h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {page.faqs.map((faq) => (
                  <article key={faq.question}>
                    <h3 className="text-sm font-semibold text-foreground">
                      {faq.question}
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      {faq.answer}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          </div>

          <section className="mt-12">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
                  继续了解园丁AI
                </h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  根据你的使用场景，继续查看相关功能页面，或直接回到首页生成第一张英语词卡。
                </p>
              </div>
              <Button
                asChild
                className="rounded-full bg-[#f97316] text-white hover:bg-[#ea580c]"
              >
                <Link href="/#generate">开始生成英语词卡</Link>
              </Button>
            </div>

            <div className="mt-5 grid gap-3 md:grid-cols-2">
              {page.relatedLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-[1.35rem] border border-border bg-card p-4 shadow-[0_20px_58px_-42px_rgba(44,33,25,0.85)] transition hover:border-[#0ea5e9]/60"
                >
                  <div className="text-sm font-semibold text-foreground">
                    {item.label}
                  </div>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {item.description}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        </div>
      </section>
    </main>
  )
}
