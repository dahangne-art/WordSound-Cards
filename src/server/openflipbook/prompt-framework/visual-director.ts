import "server-only"

import { validateOpenFlipbookVisualBrief } from "@/src/server/openflipbook/prompt-framework/schemas"
import type {
  OpenFlipbookContentPlan,
  OpenFlipbookIntentPlan,
  OpenFlipbookVisualBrief,
} from "@/types/openflipbook"

function baseNegativeRules() {
  return [
    "Do not create app chrome, buttons, cursors, red boxes, or UI panels.",
    "Do not make the root page look like an English vocabulary card unless the user explicitly asks for that.",
    "Avoid dense tiny text and crowded labels.",
    "Avoid generic unrelated objects that do not serve the user topic.",
  ]
}

export function createOpenFlipbookVisualBrief(input: {
  intentPlan: OpenFlipbookIntentPlan
  contentPlan: OpenFlipbookContentPlan
  userPrompt: string
}): OpenFlipbookVisualBrief {
  const styleHint = input.intentPlan.styleHints.join(", ")
  const styleSuffix = styleHint ? ` User style hints: ${styleHint}.` : ""

  if (input.intentPlan.intentType === "travel_map") {
    return validateOpenFlipbookVisualBrief({
      artStyle: `charming illustrated travel-journal map, hand-drawn ink outlines, soft watercolor fills, warm paper texture.${styleSuffix}`,
      composition: "16:9 explorable map page with simplified geography, route paths, landmark icons, local culture details, and clear visual hierarchy.",
      palette: ["warm cream paper", "sea-glass blue", "coral red", "beer gold", "pine green", "soft ink"],
      layoutRules: [
        "Place primary destinations as larger separated illustrated icons.",
        "Use secondary icons for food, transport, activities, and local atmosphere.",
        "Keep rough spatial relationships believable without becoming a precise navigation map.",
        "Use dotted routes, small labels, compass or map texture only when they support the scene.",
      ],
      interactionRules: [
        "Make 8 to 13 meaningful landmarks or travel objects large enough to segment.",
        "Keep clear breathing room around primary icons.",
        "Do not let roads, ocean, or decorative textures dominate clickable targets.",
      ],
      labelPolicy: "Sparse readable labels are allowed; avoid tiny dense road names.",
      negativeRules: [...baseNegativeRules(), "Avoid dense road grids and random landmarks from unrelated places."],
      continuityRules: [
        "Detail pages should feel like entering one map icon into a full illustrated travel page.",
        "Preserve watercolor paper, ink line weight, and palette.",
      ],
      motionRules: [
        "Transitions may follow a dotted route or expand a selected map icon into a full scene.",
        "Loop motion must be subtle so static hover masks remain usable.",
      ],
    })
  }

  if (input.intentPlan.intentType === "city_guide") {
    return validateOpenFlipbookVisualBrief({
      artStyle: `illustrated city exploration guide, clear district shapes, landmark vignettes, street-level charm.${styleSuffix}`,
      composition: "16:9 city guide page with districts, landmarks, transit cues, activity spots, and street details.",
      palette: ["warm pavement gray", "transit blue", "park green", "shopfront red", "sunlit cream"],
      layoutRules: [
        "Use a readable city-guide structure with separated neighborhoods or routes.",
        "Place major landmarks and activity spots as larger illustrated anchors.",
        "Keep transit and street details supportive, not cluttered.",
      ],
      interactionRules: [
        "Make landmarks, districts, transit stops, and activity spots large enough to segment.",
        "Avoid selecting the whole skyline or one giant road network as the main target.",
      ],
      labelPolicy: "Sparse readable place names are allowed; avoid dense street-name grids.",
      negativeRules: [...baseNegativeRules(), "Avoid generic skyline-only postcards."],
      continuityRules: ["Detail pages should feel like entering one district, landmark, or city activity."],
      motionRules: ["Transitions may follow a city route, tram line, or street-level focus shift."],
    })
  }

  if (input.intentPlan.intentType === "object_explainer" || input.intentPlan.intentType === "product_showcase") {
    return validateOpenFlipbookVisualBrief({
      artStyle: `polished illustrated explainer, clean line art, tactile material detail, clear silhouettes.${styleSuffix}`,
      composition: "16:9 explainer page with one dominant subject, separated parts, simple context, and visible functional details.",
      palette: ["warm neutral background", "clear dark linework", "muted accent color", "soft shadow", "material highlights"],
      layoutRules: [
        "Make the main object occupy 35%-60% of the image.",
        "Separate key parts enough for hover segmentation.",
        "Use cutaway or exploded-view structure only when it helps the topic.",
      ],
      interactionRules: [
        "Make 5 to 8 parts or use details clear enough to click.",
        "Avoid tiny technical fragments that cannot be localized.",
      ],
      labelPolicy: "Labels are optional and sparse; do not turn the image into a manual page.",
      negativeRules: [...baseNegativeRules(), "Avoid random props and cropped unusable close-ups."],
      continuityRules: ["Detail pages should zoom conceptually into a part while redrawing a new complete page."],
      motionRules: ["Transitions may gently move into the selected part or reveal a section view."],
    })
  }

  if (input.intentPlan.intentType === "daily_life_scene") {
    return validateOpenFlipbookVisualBrief({
      artStyle: `warm observational daily-life illustration, natural gestures, clear everyday objects.${styleSuffix}`,
      composition: "16:9 lived-in scene with people, actions, common objects, and place context.",
      palette: ["soft daylight", "warm neutrals", "fresh accent color", "natural shadow"],
      layoutRules: [
        "Compose around believable daily actions rather than an object lineup.",
        "Keep common objects and people distinct enough to identify.",
        "Use place details to support context without crowding the page.",
      ],
      interactionRules: [
        "Make people, actions, and everyday objects clear hover targets.",
        "Do not choose tiny background clutter as primary click targets.",
      ],
      labelPolicy: "No labels needed unless the user asks for a labeled scene.",
      negativeRules: [...baseNegativeRules(), "Avoid vocabulary grids or posed catalog layouts."],
      continuityRules: ["Detail pages should open one object or action into a complete daily-life micro scene."],
      motionRules: ["Transitions may use a gentle focus shift toward the selected action or object."],
    })
  }

  if (input.intentPlan.intentType === "process_diagram") {
    return validateOpenFlipbookVisualBrief({
      artStyle: `clear illustrated process diagram, editorial infographic feel, warm and approachable.${styleSuffix}`,
      composition: "16:9 visual flow with start, middle, end, arrows or paths, and concrete objects at each step.",
      palette: ["warm paper", "ink gray", "blue accent", "green success", "orange attention"],
      layoutRules: [
        "Make each process step a clear visual node.",
        "Show inputs, outputs, tools, and actions as concrete objects.",
        "Use arrows or paths sparingly and clearly.",
      ],
      interactionRules: [
        "Make each major step large enough to hover.",
        "Avoid abstract text-only boxes.",
      ],
      labelPolicy: "Short readable step labels are allowed; no dense paragraphs.",
      negativeRules: [...baseNegativeRules(), "Avoid PPT-like slide UI and text-heavy boxes."],
      continuityRules: ["Detail pages should open one step into a full illustrated explanation scene."],
      motionRules: ["Transitions may follow the process arrow into the selected step."],
    })
  }

  if (input.intentPlan.intentType === "history_timeline") {
    return validateOpenFlipbookVisualBrief({
      artStyle: `illustrated historical timeline, editorial hand-drawn panels, period objects, restrained readable markers.${styleSuffix}`,
      composition: "16:9 timeline page with event nodes, figures, places, artifacts, and sparse date markers.",
      palette: ["aged paper", "ink brown", "muted red", "antique gold", "stone gray"],
      layoutRules: [
        "Use a clear timeline path with event vignettes.",
        "Make people, artifacts, and places visually concrete.",
        "Keep date labels sparse and readable.",
      ],
      interactionRules: [
        "Make event nodes, figures, places, and artifacts separable.",
        "Avoid tiny paragraphs or purely textual history blocks.",
      ],
      labelPolicy: "Sparse dates and short names are allowed; avoid textbook paragraphs.",
      negativeRules: [...baseNegativeRules(), "Avoid modern unrelated objects."],
      continuityRules: ["Detail pages should open one event or artifact into a complete illustrated scene."],
      motionRules: ["Transitions may move along the timeline path into the selected event."],
    })
  }

  if (input.intentPlan.intentType === "food_guide") {
    return validateOpenFlipbookVisualBrief({
      artStyle: `delicious illustrated food guide, appetizing dish vignettes, ingredient details, warm dining atmosphere.${styleSuffix}`,
      composition: "16:9 food guide with signature dishes, ingredients, cooking tools, flavor cues, and dining context.",
      palette: ["warm table wood", "fresh herb green", "tomato red", "cream plate", "golden highlight"],
      layoutRules: [
        "Make each signature dish visually distinct and appetizing.",
        "Use ingredients and tools as secondary clickable details.",
        "Keep sparse labels readable if labels are useful.",
      ],
      interactionRules: [
        "Make dishes, ingredients, tools, and flavor cues clear enough to segment.",
        "Avoid one dense food collage with no object boundaries.",
      ],
      labelPolicy: "Short dish labels are allowed; avoid full menu text.",
      negativeRules: [...baseNegativeRules(), "Avoid generic unrelated food stock composition."],
      continuityRules: ["Detail pages should open one dish, ingredient, or cooking step into a complete food page."],
      motionRules: ["Transitions may use steam, plating motion, or a gentle focus move into the selected dish."],
    })
  }

  if (input.intentPlan.intentType === "museum_exhibit") {
    return validateOpenFlipbookVisualBrief({
      artStyle: `curated illustrated museum exhibit, calm gallery lighting, artifact-focused, refined educational visual language.${styleSuffix}`,
      composition: "16:9 gallery/exhibit page with artifacts, material details, symbols, visitors for scale, and sparse context labels.",
      palette: ["gallery off-white", "museum charcoal", "aged bronze", "soft spotlight", "deep accent"],
      layoutRules: [
        "Make the core artifacts visually dominant and separated.",
        "Use gallery space and visitors for scale without turning it into UI.",
        "Keep period/source labels sparse and readable.",
      ],
      interactionRules: [
        "Make artifacts, material details, symbols, and exhibit objects clear hover targets.",
        "Avoid selecting large blank walls or entire display cases as primary targets.",
      ],
      labelPolicy: "Museum-style short labels are allowed; no dense wall text.",
      negativeRules: [...baseNegativeRules(), "Avoid unrelated artifacts from mixed themes."],
      continuityRules: ["Detail pages should open one artifact or symbol into a complete exhibit detail scene."],
      motionRules: ["Transitions may use a gallery dolly move or spotlight focus into the selected artifact."],
    })
  }

  if (input.intentPlan.intentType === "story_scene") {
    return validateOpenFlipbookVisualBrief({
      artStyle: `cinematic illustrated story scene, expressive characters, meaningful props, atmospheric setting.${styleSuffix}`,
      composition: "16:9 narrative scene with clear characters, actions, props, setting, and emotional cues.",
      palette: ["story warm light", "environmental midtones", "character accents", "soft shadow"],
      layoutRules: [
        "Compose around action and story meaning, not a list of objects.",
        "Keep key characters and props clearly separated.",
        "Use background clues to deepen the scene without stealing focus.",
      ],
      interactionRules: [
        "Make characters, props, action points, and setting details clear hover targets.",
        "Avoid tiny background clutter as primary hotspots.",
      ],
      labelPolicy: "No labels by default; preserve story immersion.",
      negativeRules: [...baseNegativeRules(), "Avoid worksheet or vocabulary-card composition."],
      continuityRules: ["Detail pages should enter one character, prop, or action as a complete story beat."],
      motionRules: ["Transitions may use a cinematic camera move or focus shift into the selected subject."],
    })
  }

  return validateOpenFlipbookVisualBrief({
    artStyle: `beautiful illustrated OpenFlipbook page, visually rich, polished, clear, and worth exploring.${styleSuffix}`,
    composition: "16:9 coherent visual page based on the user topic with clear subject hierarchy and meaningful details.",
    palette: ["warm background", "clear ink", "muted accents", "natural highlights"],
    layoutRules: [
      "Prioritize the user's subject and visual intent.",
      "Keep important elements distinct and readable.",
      "Use composition, scale, and atmosphere to make the page engaging.",
    ],
    interactionRules: [
      "Make 6 to 10 meaningful visible elements clear enough for hover segmentation.",
      "Keep primary clickable subjects visually separated.",
    ],
    labelPolicy: "Use sparse readable labels only when they improve the page.",
    negativeRules: baseNegativeRules(),
    continuityRules: [
      "Detail pages should preserve the same style and feel like entering the selected subject.",
    ],
    motionRules: [
      "Transitions should preserve the selected subject as the visual anchor.",
      "Loop motion must be subtle and not break static hotspot alignment.",
    ],
  })
}
