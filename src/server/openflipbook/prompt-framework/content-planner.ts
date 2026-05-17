import "server-only"

import { validateOpenFlipbookContentPlan } from "@/src/server/openflipbook/prompt-framework/schemas"
import type {
  OpenFlipbookContentPlan,
  OpenFlipbookIntentPlan,
  OpenFlipbookPlannedContentItem,
} from "@/types/openflipbook"

function item(zhName: string, enName: string, category: string, reason: string): OpenFlipbookPlannedContentItem {
  return { zhName, enName, category, reason }
}

function genericItems(subject: string) {
  return [
    item("主题主体", "main subject", "subject", `The central subject of ${subject}.`),
    item("关键细节", "key detail", "detail", "A visible detail that helps explain the topic."),
    item("使用场景", "use context", "context", "A context clue that makes the image easier to understand."),
    item("人物或动作", "person or action", "action", "A human action or activity that creates story."),
    item("环境线索", "environment clue", "place", "A place element that anchors the scene."),
    item("辅助物件", "supporting object", "object", "A supporting object that can become a learning hotspot."),
  ]
}

function planForIntent(intentPlan: OpenFlipbookIntentPlan): OpenFlipbookContentPlan {
  const subject = intentPlan.subject
  if (intentPlan.intentType === "travel_map") {
    const primary = [
      item("经典地标", "classic landmarks", "landmark", "Travel maps need recognizable destination anchors."),
      item("路线标记", "route markers", "route", "Routes make the map explorable."),
      item("当地美食", "local food", "food", "Food icons add travel memory and useful vocabulary."),
      item("自然景观", "natural scenery", "nature", "Nature gives the map atmosphere and regional identity."),
      item("交通方式", "transport", "transport", "Transport details support travel English."),
      item("旅行活动", "travel activities", "activity", "Activities make the map feel alive."),
    ]
    const secondary = [
      item("游客", "travelers", "person", "Small travelers add May-holiday energy."),
      item("相机", "camera", "object", "A camera is a natural travel-learning object."),
      item("纪念品", "souvenir", "object", "Souvenirs create clickable cultural details."),
    ]
    return {
      mustInclude: primary,
      niceToHave: secondary,
      avoid: ["generic unrelated landmarks", "dense road grids", "tiny unreadable labels", "classroom worksheet layout"],
      hotspotCandidates: intentPlan.expectedHotspotTypes,
      contentHierarchy: {
        primary,
        secondary,
        decorative: [
          item("云朵", "clouds", "decoration", "Atmosphere only, not a default hotspot."),
          item("波浪纹理", "wave patterns", "decoration", "Atmosphere only, not a default hotspot."),
        ],
      },
      knowledgeNotes: [
        `Expand ${subject} with representative places, activities, food, and route logic instead of drawing a generic map.`,
      ],
      languageContext: "travel English",
    }
  }

  if (intentPlan.intentType === "city_guide") {
    const primary = [
      item("城市地标", "city landmarks", "landmark", "A city guide needs recognizable places."),
      item("街区区域", "districts", "district", "Districts make the page feel navigable."),
      item("交通节点", "transit stops", "transport", "Transit details create practical travel English."),
      item("活动地点", "activity spots", "activity", "Activities help users learn what to do there."),
      item("街头设施", "street details", "object", "Street objects make the guide grounded and clickable."),
    ]
    return {
      mustInclude: primary,
      niceToHave: [
        item("咖啡店或商店", "cafes or shops", "place", "Local shops add city atmosphere."),
        item("行人", "pedestrians", "person", "People make the city feel lived-in."),
      ],
      avoid: ["random skyline only", "dense unreadable street names", "classroom worksheet layout"],
      hotspotCandidates: intentPlan.expectedHotspotTypes,
      contentHierarchy: { primary, secondary: [], decorative: [] },
      knowledgeNotes: [`Turn ${subject} into a navigable illustrated city guide with clear places and activities.`],
      languageContext: "city travel English",
    }
  }

  if (intentPlan.intentType === "object_explainer" || intentPlan.intentType === "product_showcase") {
    const primary = [
      item("主体外观", "main body", "part", "The viewer needs one clear main object."),
      item("关键部件", "key parts", "part", "Parts are natural click targets."),
      item("连接或接口", "connections or interface", "interface", "Interfaces create useful technical vocabulary."),
      item("使用动作", "use action", "action", "Usage shows why the object matters."),
      item("材质细节", "material detail", "material", "Materials make the image more concrete."),
    ]
    return {
      mustInclude: primary,
      niceToHave: [
        item("尺寸参照", "scale cue", "context", "A scale cue helps viewers understand the object."),
        item("环境", "environment", "place", "A simple environment shows where it is used."),
      ],
      avoid: ["random unrelated objects", "word-card layout", "cropped extreme close-up", "unlabeled tiny parts"],
      hotspotCandidates: intentPlan.expectedHotspotTypes,
      contentHierarchy: {
        primary,
        secondary: [],
        decorative: [],
      },
      knowledgeNotes: [`Explain ${subject} through visible structure, parts, and use cases.`],
      languageContext: "object and function English",
    }
  }

  if (intentPlan.intentType === "daily_life_scene") {
    const primary = [
      item("人物", "people", "person", "People create useful daily-life sentences."),
      item("常见物品", "everyday objects", "object", "Common objects are strong vocabulary anchors."),
      item("日常动作", "daily actions", "action", "Actions create natural sentence practice."),
      item("地点线索", "place clues", "place", "Place context makes words easier to remember."),
      item("互动细节", "interaction detail", "detail", "Small interactions support drill-down pages."),
    ]
    return {
      mustInclude: primary,
      niceToHave: [item("时间线索", "time cue", "context", "Time cues add natural daily English.")],
      avoid: ["random vocabulary grid", "posed product shot", "objects without actions"],
      hotspotCandidates: intentPlan.expectedHotspotTypes,
      contentHierarchy: { primary, secondary: [], decorative: [] },
      knowledgeNotes: [`Make ${subject} a believable daily-life scene with objects and actions.`],
      languageContext: "daily English",
    }
  }

  if (intentPlan.intentType === "process_diagram") {
    const primary = [
      item("开始节点", "starting point", "step", "Every process needs a starting point."),
      item("关键步骤", "key steps", "step", "Steps are the main clickable learning units."),
      item("输入", "input", "input", "Inputs explain what the process uses."),
      item("输出", "output", "output", "Outputs explain what the process produces."),
      item("工具或参与者", "tools or actors", "tool", "Tools and actors make the process concrete."),
    ]
    return {
      mustInclude: primary,
      niceToHave: [item("风险点", "risk point", "warning", "A risk point can create a useful detail page.")],
      avoid: ["PPT-like UI", "dense paragraphs", "unclear arrows", "steps without visual objects"],
      hotspotCandidates: intentPlan.expectedHotspotTypes,
      contentHierarchy: { primary, secondary: [], decorative: [] },
      knowledgeNotes: [`Turn ${subject} into visible steps with clear flow and clickable nodes.`],
      languageContext: "process English",
    }
  }

  if (intentPlan.intentType === "history_timeline") {
    const primary = [
      item("时间节点", "time points", "event", "Timeline topics need visible events."),
      item("关键人物", "key figures", "person", "People make history learnable."),
      item("地点", "places", "place", "Places anchor historical events."),
      item("时代物件", "period artifacts", "artifact", "Artifacts create concrete vocabulary."),
      item("事件场景", "event scenes", "event", "Small scenes make the timeline worth exploring."),
    ]
    return {
      mustInclude: primary,
      niceToHave: [item("年代标记", "date markers", "period", "Sparse dates improve timeline clarity.")],
      avoid: ["dense paragraphs", "random modern objects", "unreadable date labels"],
      hotspotCandidates: intentPlan.expectedHotspotTypes,
      contentHierarchy: { primary, secondary: [], decorative: [] },
      knowledgeNotes: [`Organize ${subject} as an illustrated timeline with concrete events and artifacts.`],
      languageContext: "history English",
    }
  }

  if (intentPlan.intentType === "science_explainer") {
    const primary = [
      item("核心结构", "core structure", "structure", "Science explainers need visible structure."),
      item("关键现象", "key phenomenon", "phenomenon", "A phenomenon gives the learner something to notice."),
      item("因果关系", "cause and effect", "relationship", "Causality supports explanation."),
      item("观察对象", "observable detail", "detail", "Observable details make hotspots grounded."),
      item("尺度线索", "scale cue", "context", "Scale helps explain science topics."),
    ]
    return {
      mustInclude: primary,
      niceToHave: [item("实验器材", "instrument", "instrument", "Instruments can make the scene practical.")],
      avoid: ["fake UI panels", "dense textbook paragraphs", "ambiguous abstract blobs"],
      hotspotCandidates: intentPlan.expectedHotspotTypes,
      contentHierarchy: { primary, secondary: [], decorative: [] },
      knowledgeNotes: [`Explain ${subject} through visible structure, cause, and observation.`],
      languageContext: "science English",
    }
  }

  if (intentPlan.intentType === "food_guide") {
    const primary = [
      item("代表菜品", "signature dishes", "dish", "Food guides need recognizable dishes."),
      item("食材", "ingredients", "ingredient", "Ingredients support useful food vocabulary."),
      item("烹饪工具", "cooking tools", "tool", "Tools create drill-down opportunities."),
      item("风味线索", "flavor cues", "flavor", "Flavor vocabulary is practical for learners."),
      item("用餐场景", "dining context", "place", "Context makes dishes feel memorable."),
    ]
    return {
      mustInclude: primary,
      niceToHave: [item("菜单小标签", "menu tags", "label", "Sparse readable tags can help orientation.")],
      avoid: ["generic stock food collage", "dense menu text", "unrelated dishes"],
      hotspotCandidates: intentPlan.expectedHotspotTypes,
      contentHierarchy: { primary, secondary: [], decorative: [] },
      knowledgeNotes: [`Make ${subject} a tasty visual guide with dishes, ingredients, and dining context.`],
      languageContext: "food English",
    }
  }

  if (intentPlan.intentType === "museum_exhibit") {
    const primary = [
      item("核心展品", "main artifacts", "artifact", "Museum pages need visible artifacts."),
      item("材质细节", "material details", "material", "Materials support concrete learning."),
      item("年代或来源", "period or origin", "period", "Sparse context helps learners understand exhibits."),
      item("符号纹样", "symbols and patterns", "symbol", "Symbols are natural clickable details."),
      item("展厅空间", "gallery space", "place", "Gallery context makes the page believable."),
    ]
    return {
      mustInclude: primary,
      niceToHave: [item("观展人物", "visitors", "person", "Visitors add scale and context.")],
      avoid: ["fake app exhibition UI", "dense wall text", "unrelated artifacts from different themes"],
      hotspotCandidates: intentPlan.expectedHotspotTypes,
      contentHierarchy: { primary, secondary: [], decorative: [] },
      knowledgeNotes: [`Build ${subject} as an illustrated museum exhibit with artifacts and context.`],
      languageContext: "museum English",
    }
  }

  if (intentPlan.intentType === "story_scene") {
    const primary = [
      item("角色", "characters", "character", "Stories need characters with clear silhouettes."),
      item("关键道具", "important props", "prop", "Props carry story meaning."),
      item("动作点", "actions", "action", "Actions create natural sentences."),
      item("场景地点", "setting", "place", "Setting gives the story atmosphere."),
      item("情绪线索", "emotion cues", "emotion", "Emotion makes the scene memorable."),
    ]
    return {
      mustInclude: primary,
      niceToHave: [item("背景线索", "background clue", "detail", "Background clues deepen the story.")],
      avoid: ["random object lineup", "worksheet layout", "characters too small to identify"],
      hotspotCandidates: intentPlan.expectedHotspotTypes,
      contentHierarchy: { primary, secondary: [], decorative: [] },
      knowledgeNotes: [`Represent ${subject} as a narrative scene with characters, action, and meaningful props.`],
      languageContext: "story English",
    }
  }

  const primary = genericItems(subject)
  return {
    mustInclude: primary,
    niceToHave: [
      item("背景氛围", "background mood", "context", "Atmosphere makes the page worth exploring."),
      item("可互动细节", "interactive detail", "detail", "Details create next-layer learning."),
    ],
    avoid: ["English vocabulary card layout unless explicitly requested", "UI panels", "random unrelated objects", "tiny unreadable labels"],
    hotspotCandidates: intentPlan.expectedHotspotTypes,
    contentHierarchy: {
      primary,
      secondary: [],
      decorative: [],
    },
    knowledgeNotes: [`Keep ${subject} visually faithful to the user prompt while preparing clear clickable details.`],
    languageContext: "contextual English",
  }
}

export function planOpenFlipbookContent(input: {
  intentPlan: OpenFlipbookIntentPlan
  userPrompt: string
}) {
  return validateOpenFlipbookContentPlan(planForIntent(input.intentPlan))
}
