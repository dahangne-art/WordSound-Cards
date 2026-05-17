import type { ReactNode } from "react"
import {
  BookOpen,
  Download,
  GraduationCap,
  Layers3,
  MousePointerClick,
  QrCode,
  School,
  Share2,
  Sparkles,
  Stamp,
  Users,
  Volume2,
  type LucideIcon,
} from "lucide-react"

export type SeoLandingPageData = {
  slug: string
  title: string
  description: string
  eyebrow: string
  h1: ReactNode
  intro: string
  heroImage: {
    src: string
    alt: string
    caption: string
  }
  showcase: {
    eyebrow: string
    title: string
    description: string
    images: Array<{
      src: string
      alt: string
      label: string
    }>
  }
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
    icon: LucideIcon
  }>
  workflow: Array<{
    title: string
    description: string
    icon: LucideIcon
  }>
  useCases: Array<{
    title: string
    description: string
  }>
  faqs: Array<{
    question: string
    answer: string
  }>
  relatedLinks: Array<{
    href: string
    label: string
    description: string
  }>
}

const defaultPrimaryCta = {
  label: "开始生成英语词卡",
  href: "/#generate",
}

export const seoPages = {
  "ai-word-card": {
    slug: "ai-word-card",
    title: "AI单词卡生成器 | 输入主题生成英语词卡",
    description:
      "用教育工坊 AI 单词卡生成器输入主题，自动整理英语词汇、生成场景插画和可播放发音词卡，适合老师备课、家长陪学和机构批量制作素材。",
    eyebrow: "AI 单词卡生成器",
    h1: (
      <>
        AI 单词卡生成器，把主题变成
        <span className="text-[#0ea5e9]">英语词卡</span>
      </>
    ),
    intro:
      "输入一个课堂主题，教育工坊会帮你整理英语词汇、组织画面、生成插画，并把词卡变成可下载、可分享、可点击发音的教学素材。",
    heroImage: {
      src: "/samples/train.png",
      alt: "AI 生成的火车主题英语单词卡示例",
      caption: "真实词卡示例 · train vocabulary card",
    },
    showcase: {
      eyebrow: "生成效果",
      title: "不是空白模板，是直接可用的英语词卡画面",
      description:
        "SEO 页面需要让用户一眼看到产品结果。这里展示真实生成的词卡示例，说明主题输入后会得到什么样的教学素材。",
      images: [
        {
          src: "/samples/train.png",
          alt: "火车主题英语单词卡示例",
          label: "交通主题词卡",
        },
        {
          src: "/samples/aquarium.png",
          alt: "水族馆主题英语单词卡示例",
          label: "场景主题词卡",
        },
      ],
    },
    primaryCta: defaultPrimaryCta,
    secondaryCta: {
      label: "了解可播放词卡",
      href: "/audio-word-card",
    },
    highlights: [
      {
        title: "主题直接变词卡",
        description:
          "不需要先整理词表。输入机场、森林、餐馆等主题，AI 会围绕场景生成适合教学的英语词汇。",
        icon: Sparkles,
      },
      {
        title: "自动组织画面",
        description:
          "系统会把词汇和场景结合起来，生成适合课堂展示的英语单词卡插画。",
        icon: Layers3,
      },
      {
        title: "支持发音互动",
        description:
          "生成后的词卡可以打开音频页面，点击英文单词即可播放发音。",
        icon: Volume2,
      },
    ],
    workflow: [
      {
        title: "输入主题",
        description: "写下一个课堂主题，例如“城市交通工具”或“雨林里的动物”。",
        icon: BookOpen,
      },
      {
        title: "AI 整理词汇",
        description: "系统自动筛选适合教学的英文单词，并生成对应场景。",
        icon: Sparkles,
      },
      {
        title: "生成候选词卡",
        description: "选择单张或多张候选图，保留最适合课堂使用的一版。",
        icon: MousePointerClick,
      },
      {
        title: "下载或分享",
        description: "下载图片，或打开可播放发音的音频词卡发给学生。",
        icon: Share2,
      },
    ],
    useCases: [
      {
        title: "课前快速备图",
        description:
          "老师准备新单元时，可以先输入主题生成词卡，再根据课堂目标筛选和补充。",
      },
      {
        title: "家庭英语启蒙",
        description:
          "家长可以把孩子熟悉的生活场景变成图片词卡，让单词学习更具体。",
      },
      {
        title: "机构统一素材",
        description:
          "培训机构可以把常用课程主题沉淀成统一风格的英语词卡素材。",
      },
    ],
    faqs: [
      {
        question: "AI 单词卡生成器和普通模板有什么区别？",
        answer:
          "普通模板通常需要自己找词、找图和排版。教育工坊会根据主题自动整理词汇和画面，直接生成可以用于课堂的英语单词卡。",
      },
      {
        question: "可以自己指定主题吗？",
        answer:
          "可以。你可以输入生活场景、课程单元、故事主题或具体词汇范围，系统会围绕主题生成词卡。",
      },
      {
        question: "生成的单词会自动配图吗？",
        answer:
          "会。系统会把词汇放进同一个场景插画中，方便学生通过画面理解单词。",
      },
      {
        question: "适合英语课堂使用吗？",
        answer:
          "适合。生成的图片可以课堂展示，也可以下载后加入课件或打印使用。",
      },
    ],
    relatedLinks: [
      {
        href: "/audio-word-card",
        label: "可播放英语单词卡",
        description: "了解点击单词播放发音的音频词卡。",
      },
      {
        href: "/teacher-vocab-cards",
        label: "英语老师备课工具",
        description: "查看老师如何用 AI 词卡减少重复备课。",
      },
    ],
  },
  "english-vocab-card": {
    slug: "english-vocab-card",
    title: "英语单词卡制作工具 | AI生成课堂词卡",
    description:
      "教育工坊帮助老师和家长快速制作英语单词卡，输入主题即可生成词汇、插画和可播放发音的音频词卡，适合课堂教学、预习和复习。",
    eyebrow: "英语单词卡制作",
    h1: (
      <>
        更快制作
        <span className="text-[#0ea5e9]">英语单词卡</span>
        和课堂词卡
      </>
    ),
    intro:
      "把找词、找图、排版和导出压缩成一个流程。教育工坊帮助老师和家长快速制作适合课堂展示、学生预习和家庭复习的英语单词卡。",
    heroImage: {
      src: "/samples/aquarium.png",
      alt: "英语单词卡制作后的水族馆主题词卡",
      caption: "制作完成效果 · aquarium vocabulary card",
    },
    showcase: {
      eyebrow: "制作样例",
      title: "用图片把单词放回真实场景里",
      description:
        "相比纯文字单词表，场景化英语词卡更适合课堂导入和儿童英语启蒙。页面展示真实卡片，让用户不用想象成品。",
      images: [
        {
          src: "/samples/aquarium.png",
          alt: "水族馆主题英语单词卡制作示例",
          label: "水族馆主题",
        },
        {
          src: "/samples/train.png",
          alt: "火车主题英语单词卡制作示例",
          label: "火车主题",
        },
      ],
    },
    primaryCta: defaultPrimaryCta,
    secondaryCta: {
      label: "查看 AI 生成器",
      href: "/ai-word-card",
    },
    highlights: [
      {
        title: "少做重复排版",
        description:
          "不需要从空白模板开始整理，主题、词汇和画面可以一起生成。",
        icon: Layers3,
      },
      {
        title: "适合教学场景",
        description:
          "围绕课堂主题组织单词，便于导入、讲解、复习和课后预习。",
        icon: GraduationCap,
      },
      {
        title: "图片和音频一起用",
        description:
          "词卡可下载为图片，也能打开音频页面播放单词发音。",
        icon: Volume2,
      },
    ],
    workflow: [
      {
        title: "确定教学主题",
        description: "输入课程单元、生活场景或一组重点词汇。",
        icon: BookOpen,
      },
      {
        title: "生成图片词卡",
        description: "AI 将主题转换为带英文标注的课堂图片素材。",
        icon: Sparkles,
      },
      {
        title: "筛选合适版本",
        description: "多候选图模式下，可以选择最适合课堂的一张。",
        icon: MousePointerClick,
      },
      {
        title: "下载用于教学",
        description: "保存词卡图片，或使用音频页面让学生听发音。",
        icon: Download,
      },
    ],
    useCases: [
      {
        title: "小学英语词汇课",
        description:
          "围绕单元主题制作可视化词卡，让学生先通过图片理解含义。",
      },
      {
        title: "儿童英语启蒙",
        description:
          "把家庭、动物、食物、交通等主题变成更容易理解的英语图片卡。",
      },
      {
        title: "课件素材补充",
        description:
          "生成后的图片可以用于课件、练习单、课堂游戏或预习任务。",
      },
    ],
    faqs: [
      {
        question: "英语单词卡制作需要准备图片吗？",
        answer:
          "不需要。你只需要输入主题，系统会自动生成包含英语词汇的场景插画。",
      },
      {
        question: "可以做儿童英语单词卡吗？",
        answer:
          "可以。生活场景、动物、食物、自然等主题都适合生成儿童英语词卡。",
      },
      {
        question: "能不能下载生成后的卡片？",
        answer:
          "可以。生成成功后可以下载图片，也可以使用带发音的音频词卡页面。",
      },
      {
        question: "可以反复修改主题重新生成吗？",
        answer:
          "可以。你可以调整主题描述、图片风格和生成数量，重新生成更贴合课堂的版本。",
      },
    ],
    relatedLinks: [
      {
        href: "/ai-word-card",
        label: "AI 单词卡生成器",
        description: "从输入主题开始自动生成英语词卡。",
      },
      {
        href: "/teacher-vocab-cards",
        label: "英语老师备课工具",
        description: "查看老师备课场景下的词卡生成流程。",
      },
    ],
  },
  "audio-word-card": {
    slug: "audio-word-card",
    title: "可播放英语单词卡 | 点击单词听发音的音频词卡",
    description:
      "教育工坊可以把英语词卡变成可播放音频卡，学生打开链接后点击图片里的英文单词即可听发音，适合课堂互动、课前预习和家庭复习。",
    eyebrow: "可播放音频词卡",
    h1: (
      <>
        让英语单词卡可以
        <span className="text-[#0ea5e9]">点击播放发音</span>
      </>
    ),
    intro:
      "生成后的英语词卡不只是一张图片。打开音频词卡页面后，学生可以点击图片里的英文单词，或从词表中逐个播放发音。",
    heroImage: {
      src: "/ip-concepts/ip-audio-card-announcement.png",
      alt: "可播放发音英语单词卡功能示意图",
      caption: "音频词卡功能 · click words to hear pronunciation",
    },
    showcase: {
      eyebrow: "音频体验",
      title: "图片、单词和发音放在同一个页面里",
      description:
        "可播放音频卡适合直接发给学生预习，也适合课堂投屏互动。学生看到图片、点击单词、听到发音，学习路径更短。",
      images: [
        {
          src: "/ip-concepts/ip-audio-card-announcement.png",
          alt: "网页播放音频词卡功能图",
          label: "音频词卡提醒",
        },
        {
          src: "/samples/train.png",
          alt: "可播放发音词卡的图片内容示例",
          label: "词卡图片内容",
        },
      ],
    },
    primaryCta: defaultPrimaryCta,
    secondaryCta: {
      label: "制作英语单词卡",
      href: "/english-vocab-card",
    },
    highlights: [
      {
        title: "点击图片听发音",
        description:
          "词卡中的英文单词会被整理成可点击区域，学生可以直接听发音。",
        icon: MousePointerClick,
      },
      {
        title: "适合分享预习",
        description:
          "老师可以把音频词卡链接发给学生，让学生课前熟悉单词。",
        icon: Share2,
      },
      {
        title: "支持二维码图片",
        description:
          "生成含二维码的图片，方便课堂投屏、纸质材料或家校分享。",
        icon: QrCode,
      },
    ],
    workflow: [
      {
        title: "生成词卡图片",
        description: "先用主题生成包含英文词汇的场景单词卡。",
        icon: Sparkles,
      },
      {
        title: "准备单词热区",
        description: "系统会整理图片里的单词位置，形成可点击区域。",
        icon: MousePointerClick,
      },
      {
        title: "打开音频页面",
        description: "学生进入音频词卡页面后，可以直接点击英文单词。",
        icon: Volume2,
      },
      {
        title: "分享或下载",
        description: "链接可分享，二维码图可下载用于课堂和预习。",
        icon: Share2,
      },
    ],
    useCases: [
      {
        title: "课堂投屏互动",
        description:
          "老师投屏词卡，学生说出单词后点击播放发音进行确认。",
      },
      {
        title: "课前预习链接",
        description:
          "把音频词卡发给学生，学生可以在课前逐个听单词发音。",
      },
      {
        title: "家庭复习",
        description:
          "家长可以陪孩子看图点词，用发音辅助复习课堂词汇。",
      },
    ],
    faqs: [
      {
        question: "音频词卡怎么播放发音？",
        answer:
          "打开音频词卡页面后，点击图片中的英文单词，或点击右侧词表中的单词即可播放发音。",
      },
      {
        question: "学生需要登录才能听发音吗？",
        answer:
          "公开音频词卡链接用于分享体验，学生可以通过链接进入页面听发音。",
      },
      {
        question: "音频词卡可以分享给学生吗？",
        answer:
          "可以。生成后可以打开独立音频页面，也可以下载带二维码的图片用于分享。",
      },
      {
        question: "图片里的每个单词都能点击吗？",
        answer:
          "系统会尽量识别并整理图片里的英文单词，成功定位的单词会出现在可播放词表中。",
      },
    ],
    relatedLinks: [
      {
        href: "/ai-word-card",
        label: "AI 单词卡生成器",
        description: "先生成一张适合课堂的英语单词卡。",
      },
      {
        href: "/english-vocab-card",
        label: "英语单词卡制作",
        description: "了解如何制作图片词卡和课堂素材。",
      },
    ],
  },
  "teacher-vocab-cards": {
    slug: "teacher-vocab-cards",
    title: "英语老师备课工具 | AI生成课堂单词卡",
    description:
      "教育工坊为英语老师提供 AI 词卡生成工具，输入课堂主题即可生成英语词汇、场景插画和可播放发音词卡，减少找图、排版和重复备课时间。",
    eyebrow: "英语老师备课工具",
    h1: (
      <>
        给英语老师的
        <span className="text-[#0ea5e9]">AI 词卡备课工具</span>
      </>
    ),
    intro:
      "从单元主题到课堂词卡，教育工坊帮老师减少找图、排版和重复整理词汇的时间，把更多精力留给课堂设计。",
    heroImage: {
      src: "/ip-concepts/ip-home-hero-assistant.jpg",
      alt: "教育工坊词卡小助手帮助英语老师备课",
      caption: "词卡小助手 · teacher workflow",
    },
    showcase: {
      eyebrow: "课堂备课",
      title: "从老师输入主题，到学生看到词卡",
      description:
        "老师需要的不是一段说明，而是一套能直接进入课堂的素材。助手图和真实词卡示例一起展示完整工作流。",
      images: [
        {
          src: "/ip-concepts/ip-home-hero-assistant.jpg",
          alt: "AI 词卡小助手界面概念图",
          label: "备课助手",
        },
        {
          src: "/samples/aquarium.png",
          alt: "英语老师课堂词卡示例",
          label: "课堂词卡",
        },
      ],
    },
    primaryCta: defaultPrimaryCta,
    secondaryCta: {
      label: "查看批量生成",
      href: "/batch-word-cards",
    },
    highlights: [
      {
        title: "围绕课堂主题生成",
        description:
          "输入课程主题，自动生成可用于导入、讲解和复习的英语单词卡。",
        icon: GraduationCap,
      },
      {
        title: "降低备课重复劳动",
        description:
          "减少找图、整理词汇、排版和导出之间的切换。",
        icon: Layers3,
      },
      {
        title: "发给学生预习",
        description:
          "音频词卡链接可以作为课前预习材料，帮助学生提前熟悉发音。",
        icon: Share2,
      },
    ],
    workflow: [
      {
        title: "写下课堂主题",
        description: "可以是教材单元、生活场景或本节课要讲的词汇范围。",
        icon: BookOpen,
      },
      {
        title: "生成教学词卡",
        description: "AI 自动组织词汇和画面，产出课堂可用的图片素材。",
        icon: Sparkles,
      },
      {
        title: "课堂展示使用",
        description: "把图片用于导入、讲解、游戏、复习或课件补充。",
        icon: GraduationCap,
      },
      {
        title: "课后继续复习",
        description: "用音频词卡链接帮助学生在课后听发音、看图复习。",
        icon: Volume2,
      },
    ],
    useCases: [
      {
        title: "新课导入",
        description:
          "用一张场景词卡引出本节课关键词，让学生先建立画面理解。",
      },
      {
        title: "课堂词汇讲解",
        description:
          "围绕同一个场景逐个讲单词，降低零散词汇记忆负担。",
      },
      {
        title: "课后预习复习",
        description:
          "把音频词卡链接发给学生，辅助听读和家庭复习。",
      },
    ],
    faqs: [
      {
        question: "英语老师可以用它做哪些课堂素材？",
        answer:
          "可以制作场景词卡、课堂展示图、课前预习音频卡和带二维码的词卡图片。",
      },
      {
        question: "适合小学英语还是成人英语？",
        answer:
          "更适合需要图片和场景辅助的英语词汇教学，小学英语、少儿英语和基础词汇课都适用。",
      },
      {
        question: "可以一次生成多个主题吗？",
        answer:
          "可以。批量模式支持一行一个主题，适合一次准备一组课程素材。",
      },
      {
        question: "生成结果不满意可以重试吗？",
        answer:
          "可以重新调整主题或风格再次生成，也可以在多候选图中选择更适合课堂的一版。",
      },
    ],
    relatedLinks: [
      {
        href: "/batch-word-cards",
        label: "批量生成英语词卡",
        description: "一次准备多组课程主题素材。",
      },
      {
        href: "/audio-word-card",
        label: "可播放英语单词卡",
        description: "把课堂词卡变成可点击发音的音频页面。",
      },
    ],
  },
  "batch-word-cards": {
    slug: "batch-word-cards",
    title: "批量生成英语词卡 | 机构和老师的 AI 备课素材工具",
    description:
      "教育工坊支持批量生成英语词卡，适合英语老师、教研团队和培训机构一次制作多个主题的课堂图片、音频词卡和机构水印素材。",
    eyebrow: "批量生成英语词卡",
    h1: (
      <>
        一次批量生成多组
        <span className="text-[#0ea5e9]">英语教学词卡</span>
      </>
    ),
    intro:
      "适合高频备课老师、教研团队和英语培训机构。一行一个主题，批量生成多组课堂词卡，再统一筛选、下载和复用。",
    heroImage: {
      src: "/ip-concepts/ip-generating-loading.jpg",
      alt: "批量生成英语教学词卡的进度面板概念图",
      caption: "批量生成中 · multi-topic workflow",
    },
    showcase: {
      eyebrow: "批量素材",
      title: "一组主题，一套统一风格的教学素材",
      description:
        "批量页要让机构和老师看到效率感：多主题生成、统一风格、可下载、可加水印。这里用生成状态和机构权益图片强化场景。",
      images: [
        {
          src: "/ip-concepts/ip-generating-loading.jpg",
          alt: "批量生成英语词卡过程示意图",
          label: "批量生成",
        },
        {
          src: "/ip-concepts/ip-vip-membership.jpg",
          alt: "机构水印和会员权益概念图",
          label: "机构水印",
        },
      ],
    },
    primaryCta: defaultPrimaryCta,
    secondaryCta: {
      label: "老师备课场景",
      href: "/teacher-vocab-cards",
    },
    highlights: [
      {
        title: "一行一个主题",
        description:
          "把多个课堂主题一次性提交，减少重复输入和等待。",
        icon: Layers3,
      },
      {
        title: "候选图筛选",
        description:
          "每个主题可生成候选图，保留更适合课堂风格的一版。",
        icon: MousePointerClick,
      },
      {
        title: "机构水印",
        description:
          "机构可以配置 Logo 和水印，让导出的教学素材保持统一识别。",
        icon: Stamp,
      },
    ],
    workflow: [
      {
        title: "整理主题清单",
        description: "把本周课程、单元主题或活动主题按行写入批量输入框。",
        icon: BookOpen,
      },
      {
        title: "选择生成设置",
        description: "选择图片风格、比例、候选数量和是否添加机构水印。",
        icon: Sparkles,
      },
      {
        title: "批量生成词卡",
        description: "系统按主题生成英语词卡，并展示每个主题的完成状态。",
        icon: Layers3,
      },
      {
        title: "下载复用素材",
        description: "筛选合适结果后下载图片或二维码音频图，沉淀为课程素材。",
        icon: Download,
      },
    ],
    useCases: [
      {
        title: "教研统一备课",
        description:
          "教研团队可以一次准备多节课的主题词卡，统一课程视觉和词汇素材。",
      },
      {
        title: "培训机构素材库",
        description:
          "机构可以按课程体系批量生成词卡，并带上自己的 Logo 或水印。",
      },
      {
        title: "高频老师周备课",
        description:
          "一周多个班级、多个主题时，批量生成能减少重复等待和手动处理。",
      },
    ],
    faqs: [
      {
        question: "一次可以批量生成多少个主题？",
        answer:
          "批量模式支持多个主题一起提交，适合一次准备一组课堂图片和音频词卡。",
      },
      {
        question: "批量生成能添加机构水印吗？",
        answer:
          "可以。配置机构水印后，符合权益的导出图片可以自动叠加机构标识。",
      },
      {
        question: "失败的图片会扣费吗？",
        answer:
          "生成失败的部分会按当前产品规则处理，页面会显示对应状态和可用操作。",
      },
      {
        question: "适合培训机构统一制作素材吗？",
        answer:
          "适合。批量主题、统一风格和机构水印能帮助培训机构沉淀自己的教学素材库。",
      },
    ],
    relatedLinks: [
      {
        href: "/teacher-vocab-cards",
        label: "英语老师备课工具",
        description: "查看单个老师如何把课堂主题转成词卡。",
      },
      {
        href: "/english-vocab-card",
        label: "英语单词卡制作",
        description: "了解基础词卡制作流程和适用场景。",
      },
    ],
  },
} satisfies Record<string, SeoLandingPageData>

export type SeoPageSlug = keyof typeof seoPages
