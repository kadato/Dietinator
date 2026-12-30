import type { RecentFoodUsage, SearchFoodResult } from "@/types"

/** Lowercases the value, strips diacritics, and collapses whitespace. For example, "Crème Brûlée" becomes "creme brulee". */
export function normalizeQueryText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
}

/** Split a normalized query into non-empty tokens. */
export function queryTokens(query: string): string[] {
  const normalized = normalizeQueryText(query)
  if (!normalized) return []
  return normalized.split(" ")
}

/**
 * Common food synonyms/spellings expanded during local search recovery.
 * Maps a user token to equivalent tokens or phrases.
 */
const SYNONYM_MAP: Record<string, string[]> = {
  yoghurt: ["yogurt"],
  yogurt: ["yoghurt"],
  pb: ["peanut butter"],
  coke: ["cola", "coca cola"],
  cola: ["coke"],
  crisps: ["chips"],
  chips: ["crisps", "fries"],
  mince: ["ground beef", "ground"],
  veggies: ["vegetables", "veg"],
  veg: ["vegetables", "veggies"],
  cafe: ["coffee"],
  coffee: ["cafe"],
  courgette: ["zucchini"],
  zucchini: ["courgette"],
  aubergine: ["eggplant"],
  eggplant: ["aubergine"],
  porridge: ["oatmeal", "oats"],
  oatmeal: ["porridge", "oats"],
  coriander: ["cilantro"],
  cilantro: ["coriander"],
  prawns: ["shrimp"],
  shrimp: ["prawns"],
  turo: ["quark", "cottage cheese"],
}

/** Return normalized synonym tokens/phrases for a token. */
export function expandTokenSynonyms(token: string): string[] {
  const t = normalizeQueryText(token)
  if (!t) return []
  const syns = SYNONYM_MAP[t]
  return syns ? syns.map(normalizeQueryText) : []
}

/**
 * Optimal string alignment (restricted Damerau-Levenshtein) distance.
 * Used ONLY for "Did you mean?" chips, never silently mixed into results.
 */
export function osaDistance(a: string, b: string): number {
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0))
  for (let i = 0; i <= m; i++) dp[i][0] = i
  for (let j = 0; j <= n; j++) dp[0][j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let best = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2][j - 2] + 1)
      }
      dp[i][j] = best
    }
  }
  return dp[m][n]
}

/**
 * Allowed typo edit distance for a token.
 * Strict guard: 0 edits below 5 characters so short words like "ham" never
 * suggest "jam". 1 edit at 5-8 chars, 2 edits at 9+ chars.
 */
export function maxTypoEdits(token: string): number {
  if (token.length < 5) return 0
  if (token.length < 9) return 1
  return 2
}

/**
 * Find a single "Did you mean?" query suggestion from known food names.
 * Returns null if the query is short, already matches well, or has no close
 * typo match within the strict edit budget.
 */
export function suggestFoodQuery(query: string, names: string[]): string | null {
  const tokens = queryTokens(query)
  if (tokens.length === 0) return null

  const vocab = new Set<string>()
  for (const name of names) {
    for (const tok of queryTokens(name)) {
      if (tok.length >= 4) vocab.add(tok)
    }
  }
  if (vocab.size === 0) return null

  let changed = false
  const corrected = tokens.map((tok) => {
    if (vocab.has(tok)) return tok
    const budget = maxTypoEdits(tok)
    if (budget === 0) return tok
    let bestWord: string | null = null
    let bestDist = budget + 1
    for (const candidate of vocab) {
      if (Math.abs(candidate.length - tok.length) > budget) continue
      const d = osaDistance(tok, candidate)
      if (d > 0 && d <= budget && d < bestDist) {
        bestDist = d
        bestWord = candidate
      }
    }
    if (bestWord) {
      changed = true
      return bestWord
    }
    return tok
  })

  return changed ? corrected.join(" ") : null
}

/**
 * Returns true when every query token appears somewhere in the haystack.
 * Matching is order-independent, so "breast chicken" matches "Grilled Chicken Breast".
 */
export function matchesAllTokens(haystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true
  const normalized = normalizeQueryText(haystack)
  return tokens.every((token) => normalized.includes(token))
}

/**
 * Same as matchesAllTokens, also accepting synonym expansions for each token.
 */
export function matchesAllTokensWithSynonyms(haystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return true
  const normalized = normalizeQueryText(haystack)
  return tokens.every((token) => {
    if (normalized.includes(token)) return true
    return expandTokenSynonyms(token).some((syn) => normalized.includes(syn))
  })
}

/** Merges two food lists and drops duplicates by product id. The first list wins. */
export function mergeFoodResults(
  local: SearchFoodResult[],
  remote: SearchFoodResult[],
  query?: string,
): SearchFoodResult[] {
  const seen = new Set<string>()
  const merged: SearchFoodResult[] = []
  for (const item of [...local, ...remote]) {
    if (!seen.has(item.product_id)) {
      seen.add(item.product_id)
      merged.push(item)
    }
  }
  return query?.trim() ? rankFoodResults(merged, query) : merged
}

/**
 * Ranks foods for a query. Exact name match comes first, then name prefix,
 * then all-token prefix, then synonym match, then any substring.
 * Ties prefer favorites, higher usage, then verified flag, then input order.
 */
export function rankFoodResults<
  T extends {
    name: string
    is_verified?: boolean
    is_favorite?: boolean | number
    use_count?: number
  },
>(items: T[], query: string): T[] {
  const normalized = normalizeQueryText(query)
  if (!normalized) return items
  const tokens = normalized.split(" ")
  const scored = items.map((item, index) => {
    const name = normalizeQueryText(item.name)
    const nameTokens = name.split(" ")
    let tier = 4
    if (name === normalized) tier = 0
    else if (name.startsWith(normalized)) tier = 1
    else if (tokens.every((t) => nameTokens.some((nt) => nt.startsWith(t)))) tier = 2
    else if (matchesAllTokens(name, tokens)) tier = 3
    else if (matchesAllTokensWithSynonyms(name, tokens)) tier = 4
    const fav = item.is_favorite ? 0 : 1
    const verified = item.is_verified ? 0 : 1
    const uses = item.use_count ?? 0
    return { item, index, tier, fav, uses, verified }
  })
  scored.sort(
    (a, b) =>
      a.tier - b.tier ||
      a.fav - b.fav ||
      b.uses - a.uses ||
      a.verified - b.verified ||
      a.index - b.index,
  )
  return scored.map((s) => s.item)
}

/**
 * Filters food items by query matching name or producer. Every token must
 * match (including synonym expansions), in any order.
 */
export function filterFoodsByQuery<T extends { name: string; producer?: string | null }>(
  items: T[],
  query: string,
): T[] {
  const tokens = queryTokens(query)
  if (tokens.length === 0) return items
  return items.filter((item) =>
    matchesAllTokensWithSynonyms(`${item.name} ${item.producer ?? ""}`, tokens),
  )
}

/** Filters recent food usages by query matching food name or producer. Every token must match. */
export function filterRecentUsagesByQuery(
  usages: RecentFoodUsage[],
  query: string,
): RecentFoodUsage[] {
  const tokens = queryTokens(query)
  if (tokens.length === 0) return usages
  return usages.filter((u) =>
    matchesAllTokensWithSynonyms(`${u.food.name} ${u.food.producer ?? ""}`, tokens),
  )
}

/**
 * Human-readable provenance label for a food result. Replaces generic
 * "verified" halos so crowdsourced YAZIO rows are clearly distinguished from
 * user-entered custom foods.
 */
export function foodSourceLabel(food: { product_id: string; is_verified?: boolean }): string {
  if (food.product_id.startsWith("custom_") || food.product_id.startsWith("manual_")) {
    return "Custom"
  }
  return "YAZIO"
}
