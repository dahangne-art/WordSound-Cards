import "server-only"

import { validateOpenFlipbookIntentPlan } from "@/src/server/openflipbook/prompt-framework/schemas"
import type { OpenFlipbookIntentPlan, OpenFlipbookIntentType } from "@/types/openflipbook"

const INTENT_PATTERNS: Array<{
  intentType: OpenFlipbookIntentType
  keywords: string[]
  hotspotTypes: string[]
  audience: string
}> = [
  {
    intentType: "travel_map",
    keywords: ["地图", "旅游", "旅行", "路线", "攻略", "citywalk", "景点", "五一", "假期", "手绘地图", "map", "travel"],
    hotspotTypes: ["landmark", "route", "food", "activity", "nature", "transport"],
    audience: "traveler and English learner",
  },
  {
    intentType: "city_guide",
    keywords: ["城市指南", "街区", "city guide", "城市导览", "逛", "city walk"],
    hotspotTypes: ["district", "building", "transport", "activity", "landmark"],
    audience: "urban explorer and English learner",
  },
  {
    intentType: "object_explainer",
    keywords: ["拆解", "结构", "内部", "部件", "剖面", "原理", "explainer", "how it works", "anatomy"],
    hotspotTypes: ["part", "material", "interface", "mechanism", "action"],
    audience: "curious learner",
  },
  {
    intentType: "process_diagram",
    keywords: ["流程", "步骤", "过程", "工作流", "pipeline", "process", "workflow", "怎么"],
    hotspotTypes: ["step", "tool", "input", "output", "action"],
    audience: "process learner",
  },
  {
    intentType: "history_timeline",
    keywords: ["历史", "时间线", "朝代", "timeline", "事件", "演变"],
    hotspotTypes: ["event", "person", "place", "artifact", "period"],
    audience: "history learner",
  },
  {
    intentType: "science_explainer",
    keywords: ["科学", "科普", "系统", "生物", "物理", "化学", "宇宙", "science", "diagram"],
    hotspotTypes: ["structure", "phenomenon", "instrument", "cause", "effect"],
    audience: "science learner",
  },
  {
    intentType: "product_showcase",
    keywords: ["产品", "展示", "功能", "卖点", "showcase", "product", "设备"],
    hotspotTypes: ["feature", "part", "use case", "material", "interface"],
    audience: "product learner",
  },
  {
    intentType: "food_guide",
    keywords: ["美食", "菜单", "小吃", "餐厅", "food", "menu", "cuisine"],
    hotspotTypes: ["dish", "ingredient", "cooking tool", "flavor", "restaurant"],
    audience: "food traveler and English learner",
  },
  {
    intentType: "museum_exhibit",
    keywords: ["博物馆", "展览", "展品", "文物", "museum", "exhibit"],
    hotspotTypes: ["artifact", "label", "period", "material", "symbol"],
    audience: "museum visitor and English learner",
  },
  {
    intentType: "story_scene",
    keywords: ["故事", "绘本", "场景", "漫画", "story", "scene", "picture book"],
    hotspotTypes: ["character", "prop", "action", "place", "emotion"],
    audience: "story learner",
  },
  {
    intentType: "daily_life_scene",
    keywords: ["日常", "生活", "家里", "办公室", "学校", "daily", "home", "office", "school"],
    hotspotTypes: ["person", "object", "action", "place", "routine"],
    audience: "daily English learner",
  },
]

const STYLE_KEYWORDS = [
  "手绘",
  "水彩",
  "地图",
  "赛博朋克",
  "像素",
  "3d",
  "扁平",
  "漫画",
  "绘本",
  "复古",
  "极简",
  "写实",
  "插画",
  "海报",
  "paper",
  "watercolor",
  "sketch",
  "isometric",
  "poster",
]

function includesAny(prompt: string, keywords: string[]) {
  const normalized = prompt.toLowerCase()
  return keywords.some((keyword) => normalized.includes(keyword.toLowerCase()))
}

function extractStyleHints(prompt: string) {
  return STYLE_KEYWORDS.filter((keyword) => prompt.toLowerCase().includes(keyword.toLowerCase()))
}

export function routeOpenFlipbookIntent(userPrompt: string): OpenFlipbookIntentPlan {
  const normalized = userPrompt.normalize("NFKC").trim()
  const match = INTENT_PATTERNS.find((item) => includesAny(normalized, item.keywords))
  const intentType = match?.intentType ?? "custom_scene"
  const expectedHotspotTypes =
    match?.hotspotTypes ?? ["visible object", "person", "place", "action", "detail"]

  try {
    return validateOpenFlipbookIntentPlan({
      intentType,
      subject: normalized || "Untitled OpenFlipbook page",
      audience: match?.audience ?? "general English learner",
      visualPriority: intentType === "process_diagram" ? "medium" : "high",
      learningMode: "english_overlay",
      needsKnowledgeExpansion: intentType !== "daily_life_scene" && intentType !== "custom_scene",
      expectedHotspotTypes,
      styleHints: extractStyleHints(normalized),
      negativeIntentHints: [],
      confidence: match ? 0.74 : 0.52,
    })
  } catch {
    return validateOpenFlipbookIntentPlan({
      intentType: "custom_scene",
      subject: normalized || "Untitled OpenFlipbook page",
      audience: "general English learner",
      visualPriority: "high",
      learningMode: "english_overlay",
      needsKnowledgeExpansion: false,
      expectedHotspotTypes: ["visible object", "person", "place", "action", "detail"],
      styleHints: extractStyleHints(normalized),
      negativeIntentHints: [],
      confidence: 0.35,
    })
  }
}
