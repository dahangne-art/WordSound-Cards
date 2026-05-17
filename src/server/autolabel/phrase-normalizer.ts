import "server-only"

const ALIASES: Record<string, string[]> = {
  "boarding pass": ["boarding pass", "ticket", "flight ticket"],
  suitcase: ["suitcase", "luggage", "travel bag"],
  luggage: ["luggage", "suitcase", "travel bag"],
  monitor: ["monitor", "screen", "display"],
  screen: ["screen", "monitor", "display"],
  "check-in counter": ["check-in counter", "counter", "desk"],
  counter: ["counter", "check-in counter", "desk"],
  passport: ["passport", "travel document"],
}

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "small",
  "large",
  "big",
  "little",
  "blue",
  "red",
  "green",
  "yellow",
  "orange",
  "left",
  "right",
  "front",
  "back",
  "on",
  "near",
  "beside",
  "behind",
  "foreground",
  "background",
  "at",
  "top",
  "bottom",
  "upper",
  "lower",
  "floor",
  "wall",
  "table",
  "desk",
  "scene",
])

function cleanPhrase(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((part) => part && !STOP_WORDS.has(part))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
}

function unique(values: string[]) {
  return [...new Set(values.map((item) => item.trim()).filter(Boolean))]
}

export function normalizeGroundingPhrase(input: {
  label: string
  zhLabel: string
  groundingPhrase: string
  userPrompt: string
}) {
  const cleanedCandidates = unique([
    cleanPhrase(input.groundingPhrase),
    cleanPhrase(input.label),
  ])
  const exactAliasKey = cleanedCandidates.find((item) => Boolean(ALIASES[item]))
  const aliasMatch = Object.keys(ALIASES).find((key) =>
    cleanedCandidates.some((item) => item.split(/\s+/).includes(key)),
  )
  const primary = exactAliasKey ?? aliasMatch ?? cleanedCandidates[0] ?? "object"
  const aliases = unique([
    ...(ALIASES[primary] ?? []),
    ...cleanedCandidates,
  ]).slice(0, 5)

  return {
    primary,
    aliases: aliases.length ? aliases : [primary],
    negativePhrases: ["background", "wall", "floor", "sky", "shadow", "text"],
  }
}
