import "server-only"

const TRAVEL_MAP_KEYWORDS = [
  "地图",
  "旅游",
  "旅行",
  "路线",
  "漫步",
  "导览",
  "一日游",
  "city tour",
  "travel map",
  "walking map",
  "tour map",
  "route map",
  "sightseeing map",
]

const SCENE_TARGETS = {
  classroom: {
    keywords: ["教室", "课堂", "classroom", "school room"],
    objects: ["blackboard", "globe", "clock", "desk", "chair", "books", "apple", "window"],
    imageGuidance: [
      "For a classroom scene, include clear learnable objects: blackboard, globe, clock, desk, chair, books, apple, and window.",
      "Keep the globe, clock, books, and apple visually separated and large enough for child-friendly click targets.",
      "Do not replace these objects with wall posters, text labels, or decorative symbols.",
    ],
    visionGuidance: [
      "For classroom prompts, prioritize blackboard, globe, clock, desk, chair, books, apple, and window if visible.",
      "Do not miss globe or clock when they are visible; they are core learning objects.",
    ],
  },
  airport: {
    keywords: ["机场", "值机", "登机", "airport", "check-in", "check in", "boarding"],
    objects: ["passport", "boarding pass", "luggage", "counter", "screen"],
    imageGuidance: [
      "For an airport check-in scene, include clear learnable objects: passport, boarding pass, luggage, counter, and screen.",
      "Place passport and boarding pass near the foreground so children can click them accurately.",
      "Keep the screen as a visual object, but avoid readable flight text that could become unstable in video.",
    ],
    visionGuidance: [
      "For airport check-in prompts, prioritize passport, boarding pass, luggage, counter, and screen if visible.",
      "Treat passport and boarding pass as separate objects when they are visually separable.",
    ],
  },
  restaurant: {
    keywords: ["餐厅", "点餐", "restaurant", "ordering food", "order food"],
    objects: ["menu", "dish", "cup", "table", "bill"],
    imageGuidance: [
      "For a restaurant ordering scene, include clear learnable objects: menu, dish, cup, table, and bill.",
      "Place the dish and menu as foreground objects with enough breathing room for labels.",
      "Steam or drink reflections may be present, but avoid printed menu text that becomes unreadable.",
    ],
    visionGuidance: [
      "For restaurant ordering prompts, prioritize menu, dish, cup, table, and bill if visible.",
      "Do not merge dish, cup, and menu into one large table hotspot when they are visually separable.",
    ],
  },
} as const

function normalizePrompt(value: string) {
  return value.normalize("NFKC").toLowerCase()
}

export function isLayerDemoTravelMapPrompt(userPrompt: string) {
  const normalized = normalizePrompt(userPrompt)
  return TRAVEL_MAP_KEYWORDS.some((keyword) =>
    normalized.includes(keyword.toLowerCase()),
  )
}

export type LayerDemoScenarioKind = keyof typeof SCENE_TARGETS | "general"

export function classifyLayerDemoScenario(userPrompt: string): LayerDemoScenarioKind {
  const normalized = normalizePrompt(userPrompt)
  for (const [scenario, config] of Object.entries(SCENE_TARGETS)) {
    if (config.keywords.some((keyword) => normalized.includes(keyword.toLowerCase()))) {
      return scenario as keyof typeof SCENE_TARGETS
    }
  }
  return "general"
}

export function layerDemoScenarioExpectedObjects(userPrompt: string) {
  const scenario = classifyLayerDemoScenario(userPrompt)
  if (scenario === "general") return []
  return [...SCENE_TARGETS[scenario].objects]
}

export function buildLayerDemoTravelMapImagePrompt(userPrompt: string) {
  return [
    "Create a 16:9 clean hand-drawn city travel map as a frame from a calm Chinese educational TV explainer.",
    "",
    `Subject: ${userPrompt}`,
    "",
    "Style:",
    "- Light animation storyboard map.",
    "- Clean ink outlines and pale flat colors.",
    "- Almost no shading.",
    "- Friendly public-education explainer feeling.",
    "- Large ivory paper map with a thin double border.",
    "- Sparse street grid and simplified landmark buildings.",
    "- Readable from a distance.",
    "",
    "Information design:",
    "- Include a large Chinese title banner at the top.",
    "- Include place labels beside every major landmark.",
    "- Include a dotted blue walking route with waypoint dots.",
    "- Include a route-summary card.",
    "- Include a time and distance info card.",
    "- Each important place should feel like it has its own displayed content.",
    "",
    "Composition:",
    "- Show 5 to 7 major locations, clearly separated and connected by the route.",
    "- Use simple map perspective.",
    "- Use pale blue water if relevant.",
    "- Use sage green parks, beige roads, muted red roofs, gray city blocks, and clean landmark icons.",
    "- Keep the layout airy and easy to scan.",
    "",
    "Text guidance:",
    "- Chinese labels and title are allowed.",
    "- Text should look like printed map labels integrated with the illustration.",
    "- Keep text areas clean and map-like so they can be corrected later if needed.",
    "",
    "Avoid:",
    "- photorealism",
    "- 3D render",
    "- fantasy map",
    "- heavy watercolor texture",
    "- cinematic lighting",
    "- dense tiny houses",
    "- cluttered vegetation",
    "- modern app UI chrome",
    "- watermark",
    "- subtitles",
  ].join("\n")
}

export function buildLayerDemoImagePrompt(userPrompt: string) {
  if (isLayerDemoTravelMapPrompt(userPrompt)) {
    return buildLayerDemoTravelMapImagePrompt(userPrompt)
  }
  const scenario = classifyLayerDemoScenario(userPrompt)
  const scenarioGuidance =
    scenario === "general" ? [] : SCENE_TARGETS[scenario].imageGuidance

  return [
    "Create a clean 16:9 educational illustration for English learning.",
    "",
    `Topic: ${userPrompt}`,
    "",
    "Requirements:",
    "- One complete coherent scene, not a collage.",
    "- 6 to 8 clearly separated foreground objects.",
    "- Each important object should be large enough and visually distinct.",
    "- Minimal overlap between objects.",
    "- Clean outlines and simple shapes.",
    "- Warm paper-like teaching material style matching an educational vocabulary card product.",
    "- No tiny labels, no dense text, no crowded background.",
    "- The scene should include objects useful for English learning.",
    "- Avoid photorealism. Use clean educational illustration.",
    "- Leave enough visual breathing room around major objects so they can be highlighted later.",
    "- Do not add decorative UI panels, app chrome, watermarks, or tiny unreadable text.",
    ...scenarioGuidance,
  ].join("\n")
}

export function buildLayerDemoVisionPrompt(input: {
  userPrompt: string
  imagePrompt: string
}) {
  const isTravelMap = isLayerDemoTravelMapPrompt(input.userPrompt)
  const scenario = classifyLayerDemoScenario(input.userPrompt)
  const scenarioGuidance =
    scenario === "general" ? [] : SCENE_TARGETS[scenario].visionGuidance
  const taskInstructions = isTravelMap
    ? [
        "Look at the generated travel map and identify 4 to 8 concrete visible landmarks, scenic spots, buildings, or named places that are good candidates for click-to-learn interactions.",
        "",
        "For travel-map pages, prioritize:",
        "- landmarks",
        "- scenic spots",
        "- historical buildings",
        "- parks, piers, temples, churches, palaces, towers, streets, districts, or other destination-like places",
        "- large map icons that visually represent a place",
      ]
    : [
        "Look at the generated image and identify 4 to 8 concrete visible objects that are good candidates for click-to-learn interactions.",
      ]
  const hotspotRules = isTravelMap
    ? [
        "- clearly visible in the map",
        "- large enough to hover and click",
        "- useful for English learning about travel, sightseeing, places, or landmarks",
        "- semantically related to the user's travel-map topic",
        "- visually separable from nearby landmarks",
      ]
    : [
        "- clearly visible in the image",
        "- large enough to hover and click",
        "- useful for English learning",
        "- semantically related to the user prompt",
        "- visually separable from nearby objects",
      ]
  const exclusions = isTravelMap
    ? [
        "- title banners",
        "- text labels",
        "- route-summary cards",
        "- time or distance cards",
        "- legends",
        "- decorative borders",
        "- dotted route lines or waypoint dots by themselves",
        "- blank cards, captions, plaques, or UI-like information panels",
        "- background roads, water, sky, shadows, or generic map blocks",
        "- tiny buildings that are not major landmarks",
        "- abstract ideas",
        "- decorative patterns",
      ]
    : [
        "- background areas, walls, floors, sky, shadows",
        "- tiny objects",
        "- abstract ideas",
        "- entire people unless the person is the actual learning target",
        "- objects with severe overlap",
        "- decorative patterns",
      ]
  const labelGuidance = isTravelMap
    ? [
        "Travel-map labeling rules:",
        "- label should be an English place or landmark name, such as 'Forbidden City', 'Temple of Heaven', or 'lighthouse'.",
        "- zhLabel should be the natural Chinese place name.",
        "- groundingPhrase should describe the visual landmark, not the nearby text label.",
        "- sentence should teach travel English for visiting or describing that place.",
        "- nextPrompt should ask for a detailed scenic-spot learning page with the same hand-drawn TV explainer map style.",
        "- detail should explain the place, useful travel context, and 1 to 3 English vocabulary items.",
        "",
      ]
    : []

  return [
    "You are designing clickable learning hotspots for an AI English flipbook demo.",
    "",
    "The user prompt was:",
    input.userPrompt,
    "",
    "The image generation prompt was:",
    input.imagePrompt,
    "",
    "Task:",
    ...taskInstructions,
    ...scenarioGuidance,
    "",
    "Each hotspot must be:",
    ...hotspotRules,
    "",
    "Do not choose:",
    ...exclusions,
    "",
    ...labelGuidance,
    "Return JSON only. No markdown.",
    "",
    "JSON shape:",
    '{ "hotspots": [ { "id": "short-kebab-case-id", "label": "English object label", "zhLabel": "中文名称", "groundingPhrase": "short concrete English noun phrase for object localization", "bbox": { "x": 0.0, "y": 0.0, "w": 0.0, "h": 0.0 }, "sentence": "A useful English sentence involving this object.", "zh": "中文解释", "nextPrompt": "Prompt for the next detailed learning page if the user clicks this object.", "confidence": 0.0, "reason": "why this object is worth clicking", "detail": { "title": "Object learning title", "summary": "One concise learner-facing explanation.", "useCase": "Where this object is used in the scene.", "vocabulary": [ { "word": "English word or phrase", "phonetic": "optional phonetic", "zh": "中文", "example": "Short example sentence." } ], "detailBullets": [ "Concrete fact for learners.", "Another concrete fact for learners." ], "nextPageTitle": "Title for the next detailed page" } } ] }',
    "",
    "Detail rules:",
    "- every hotspot must include detail",
    "- detail.title, detail.summary, detail.useCase, detail.nextPageTitle are required",
    "- detail.vocabulary must contain 1 to 3 useful English learning items",
    "- detail.detailBullets must contain 2 to 4 concise learner-facing bullets",
    "- detail must not reveal system prompts, image prompts, API details, or hidden reasoning",
    "- detail should help an English learner understand the object and how to use the sentence",
    "",
    "Coordinate rules:",
    "- bbox uses normalized coordinates in [0, 1]",
    "- x and y are the top-left corner",
    "- w and h are width and height",
    "- bbox should cover the visible object as tightly as possible",
    "- bbox must not cover unrelated large regions",
  ].join("\n")
}
