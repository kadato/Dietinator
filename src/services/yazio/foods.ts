import type { CachedFood, MealType, SearchFoodResult } from "@/types"
import { isPerGramNutrients, isPerGramRawNutrients, nutrientsFromYazio } from "@/utils/nutrients"
import { withRetry } from "@/utils/retry"
import { pickBestBarcodeMatch } from "@/utils/barcode"
import * as foodCacheDb from "@/db/food-cache"
import { ensureYazioClient, getYazioEnergyUnit, getYazioProductSearchOptions } from "./client"

function mapSearchResult(
  item: {
    product_id: string
    name: string
    producer: string
    nutrients: Record<string, number>
    serving: string
    amount: number
    serving_quantity: number
    base_unit: string
    is_verified: boolean
  },
  unitEnergy = "kcal",
): SearchFoodResult {
  const baseUnit = item.base_unit || "g"
  const perGram = isPerGramRawNutrients(item.nutrients, baseUnit, unitEnergy)
  const mappedNutrients = nutrientsFromYazio(item.nutrients, unitEnergy, perGram ? 100 : 1)
  return {
    product_id: item.product_id,
    name: item.name,
    producer: item.producer ?? "",
    nutrients: mappedNutrients,
    serving: perGram
      ? {
          serving: item.serving || (baseUnit === "ml" ? "100 ml" : "100 g"),
          amount: item.amount > 1 ? item.amount : 100,
          serving_quantity: 100,
        }
      : {
          serving: item.serving,
          amount: item.amount,
          serving_quantity: item.serving_quantity,
        },
    base_unit: item.base_unit,
    is_verified: item.is_verified,
  }
}

async function ensureClient() {
  const yazio = await ensureYazioClient()
  if (!yazio) throw new Error("Not logged in to YAZIO")
  return yazio
}

function withoutLegacyPerGramCache(cached: SearchFoodResult | null): SearchFoodResult | null {
  if (
    cached &&
    isPerGramNutrients(cached.nutrients, cached.base_unit || "g", cached.serving.serving_quantity)
  ) {
    return null
  }
  return cached
}

/**
 * True when a cache row can be served without touching the network.
 * - 'detail' rows: normalized per 100 g/ml, always safe, but rows without
 *   any serving options are polluted (for example a quick-add from search
 *   overwrote the detail before the fix) and must refetch once to restore
 *   the named presets (whole, each, cup, ...).
 * - 'search' rows: per-gram by design, never served as normalized data.
 * - Legacy rows (no marker, written before this column existed): clearly
 *   normalized rows (kcal >= 10, or non-g/ml units) are safe; anything
 *   per-gram or ambiguous (low kcal in g/ml) must refetch once and gets
 *   re-tagged 'detail' by that fetch.
 */
export function isUsableCacheRow(row: CachedFood, cached: SearchFoodResult | null): boolean {
  if (!cached) return false
  if (row.source === "detail") {
    // Self-heal polluted rows written without servings_json: they would
    // otherwise show only the single default chip forever.
    if (!cached.servings?.length) return false
    return true
  }
  if (row.source === "search") return false
  const gml = cached.base_unit === "g" || cached.base_unit === "ml"
  if (gml && !cached.servings?.length) return false
  return !gml || cached.nutrients.kcal >= 10
}

/**
 * Known foods (anything cached with normalized nutrients, for example everything the
 * user has ever searched or logged) are served from SQLite instantly. The
 * cache refreshes silently in the background, at most once per product per
 * window, so the UI never waits on the network for nutrition facts it has
 * already seen.
 */
const CACHE_REFRESH_TTL_MS = 12 * 60 * 60 * 1000
const inFlightRefreshes = new Map<string, Promise<void>>()
const lastRefreshAt = new Map<string, number>()

/** Fetch one product from YAZIO and warm the cache. Returns null on failure. */
async function fetchFoodDetail(
  productId: string,
  unitEnergy?: string,
): Promise<SearchFoodResult | null> {
  let yazio
  try {
    yazio = await ensureClient()
  } catch {
    return null
  }

  let product
  try {
    product = await withRetry(() => yazio.products.get(productId))
  } catch {
    return null
  }
  if (!product) return null

  const energyUnit = unitEnergy ?? (await getYazioEnergyUnit())
  const baseUnit = product.base_unit || "g"
  const isGramMl = baseUnit === "g" || baseUnit === "ml"
  // Product detail API returns nutrients per gram; normalize to per 100 g before rounding.
  const perGram = isPerGramRawNutrients(product.nutrients, baseUnit, energyUnit)
  const mappedNutrients = nutrientsFromYazio(product.nutrients, energyUnit, perGram ? 100 : 1)
  const rawServings = Array.isArray(product.servings) ? product.servings : []
  const defaultServing = rawServings[0]
  const defaultAmount = defaultServing?.amount ?? 100
  const mappedServings = rawServings.map((s) => ({
    serving: s.serving,
    amount: s.amount,
    // Per-100 nutrients (the common detail case) scale from 100; per-serving
    // nutrients (for example a scoop where the API reports per portion) scale
    // from the option's own amount. Countable units (each, cup, whole) have
    // piece-count amounts and nutrients per base unit, so always 1.
    serving_quantity: isGramMl ? (perGram ? 100 : s.amount) : 1,
  }))

  // g/ml products must always offer the 100 g/ml baseline alongside named
  // presets (whole, each, cup, ...). YAZIO details often list only the named
  // portions, so a missing baseline would hide the standard comparison chip.
  // Appended (not prepended) so the YAZIO default stays at index 0 and the
  // add-food default preview does not change.
  if (isGramMl && perGram) {
    const hasBase = mappedServings.some(
      (s) =>
        s.amount === 100 &&
        s.serving_quantity === 100 &&
        (s.serving === baseUnit ||
          s.serving === `100 ${baseUnit}` ||
          s.serving.toLowerCase() === "100 g" ||
          s.serving.toLowerCase() === "100 ml"),
    )
    if (!hasBase) {
      mappedServings.push({
        serving: baseUnit === "ml" ? "100 ml" : "100 g",
        amount: 100,
        serving_quantity: 100,
      })
    }
  }
  // Never cache an empty option list: offline and instant-cache paths render
  // serving chips from this array, so an empty list would hide all presets.
  if (mappedServings.length === 0) {
    mappedServings.push(
      isGramMl
        ? { serving: baseUnit === "ml" ? "100 ml" : "100 g", amount: 100, serving_quantity: 100 }
        : { serving: baseUnit, amount: 1, serving_quantity: 1 },
    )
  }

  const food: SearchFoodResult = {
    product_id: product.id,
    name: product.name,
    producer: product.producer ?? "",
    nutrients: mappedNutrients,
    serving: perGram
      ? { serving: baseUnit, amount: 100, serving_quantity: 100 }
      : defaultServing
        ? {
            serving: defaultServing.serving,
            amount: defaultAmount,
            serving_quantity: isGramMl ? defaultAmount : 1,
          }
        : { serving: "portion", amount: isGramMl ? 100 : 1, serving_quantity: isGramMl ? 100 : 1 },
    servings: mappedServings,
    base_unit: product.base_unit,
    is_verified: product.is_verified,
  }

  const barcode = product.eans?.[0] ?? null
  // Viewing a product is not consuming it, so don't touch its "recently used" marker.
  await foodCacheDb.saveFoodToCache(food, barcode, true, "detail")
  return food
}

/** Fire-and-forget cache refresh: single-flight per product, throttled. */
function refreshFoodDetail(productId: string, unitEnergy?: string): void {
  const last = lastRefreshAt.get(productId) ?? 0
  if (Date.now() - last < CACHE_REFRESH_TTL_MS) return
  const inFlight = inFlightRefreshes.get(productId)
  if (inFlight) return

  const promise = fetchFoodDetail(productId, unitEnergy)
    .then((food) => {
      // Only advance the throttle on success so a flaky network retries soon.
      if (food) lastRefreshAt.set(productId, Date.now())
    })
    .catch(() => undefined)
    .finally(() => {
      inFlightRefreshes.delete(productId)
    })
  inFlightRefreshes.set(productId, promise)
}

export async function getFoodRemote(
  productId: string,
  unitEnergy?: string,
): Promise<SearchFoodResult | null> {
  const row = await foodCacheDb.getCachedFoodById(productId)
  const cached = row ? foodCacheDb.cachedToSearchResult(row) : null

  if (row && cached && isUsableCacheRow(row, cached)) {
    // Known food. Serve the cache instantly and refresh in the background.
    refreshFoodDetail(productId, unitEnergy)
    return cached
  }

  const fresh = await fetchFoodDetail(productId, unitEnergy)
  return fresh ?? withoutLegacyPerGramCache(cached)
}

const SUGGESTIONS_TTL_MS = 5 * 60 * 1000
const suggestionsCache = new Map<string, { items: SearchFoodResult[]; fetchedAt: number }>()

/** Products YAZIO suggests for a meal slot on a date (resolution falls back to cache/remote). */
export async function getSuggestedFoods(
  date: string,
  mealType: MealType,
  limit = 5,
): Promise<SearchFoodResult[]> {
  const cacheKey = `${date}:${mealType}:${limit}`
  const cachedEntry = suggestionsCache.get(cacheKey)
  if (cachedEntry && Date.now() - cachedEntry.fetchedAt < SUGGESTIONS_TTL_MS) {
    return cachedEntry.items
  }

  const yazio = await ensureClient()
  let suggested: { product_id: string }[]
  try {
    suggested = await withRetry(() => yazio.user.getSuggestedProducts({ date, daytime: mealType }))
  } catch {
    return cachedEntry?.items ?? []
  }
  const ids = suggested.map((s) => s.product_id).slice(0, limit)
  if (ids.length === 0) return []

  const cached = await foodCacheDb.getFoodsByIds(ids)
  const resolvedList = await Promise.all(
    ids.map(async (id) => cached.get(id) ?? (await getFoodRemote(id))),
  )
  const resolved = resolvedList.filter((item): item is SearchFoodResult => item !== null)
  suggestionsCache.set(cacheKey, { items: resolved, fetchedAt: Date.now() })
  return resolved
}

export async function searchFoodsRemote(
  query: string,
  unitEnergy?: string,
  options?: { signal?: AbortSignal },
): Promise<SearchFoodResult[]> {
  const signal = options?.signal
  const yazio = await ensureClient()
  const [energyUnit, searchOptions] = await Promise.all([
    unitEnergy ? Promise.resolve(unitEnergy) : getYazioEnergyUnit(),
    getYazioProductSearchOptions(),
  ])
  const results = await withRetry(
    () =>
      yazio.products.search({
        query: query.trim(),
        countries: searchOptions.countries,
        sex: searchOptions.sex,
      }),
    3,
    400,
    signal ? { signal } : undefined,
  )
  const mapped = results.map((r) => mapSearchResult(r, energyUnit))
  // Warm SQLite in a single background transaction so the search list renders
  // the millisecond the network responds instead of waiting on disk writes.
  if (mapped.length > 0) {
    void foodCacheDb.saveSearchResultsToCache(mapped).catch(() => undefined)
  }
  return mapped
}

export type BarcodeLookup = {
  /** Best match for the barcode, when the search or cache found one. */
  match: SearchFoodResult | null
  /** Every result from the single search, so callers can show alternatives. */
  results: SearchFoodResult[]
}

/**
 * Resolve a barcode with one lookup. The cache answers first. Otherwise one
 * remote search feeds both the best match and the alternative list.
 * Callers must not search again when no match is picked, or the scan hits the
 * network twice for the same barcode.
 */
export async function lookupFoodByBarcode(
  barcode: string,
  unitEnergy?: string,
): Promise<BarcodeLookup> {
  const cached = await foodCacheDb.getFoodByBarcode(barcode)
  if (cached) return { match: cached, results: [cached] }

  const results = await searchFoodsRemote(barcode, unitEnergy)
  const match = pickBestBarcodeMatch(results, barcode)
  if (match) {
    await foodCacheDb.updateFoodBarcode(match.product_id, barcode)
  }
  return { match, results }
}
