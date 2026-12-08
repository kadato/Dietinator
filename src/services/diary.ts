import * as diaryDb from "@/db/diary"
import * as foodCacheDb from "@/db/food-cache"
import { getSettings } from "@/db/settings"
import type { DiaryEntry, FoodNutrients, MealType, SearchFoodResult } from "@/types"
import { isPerGramNutrients, nutrientsForAmount, sumNutrients } from "@/utils/nutrients"
import { generateId } from "@/utils/id"
import { schedulePushSnapshot } from "./agent-bridge"
import { getFoodRemote } from "./yazio/foods"
import { removeEntryFromYazio, syncEntryToYazio } from "./yazio/sync"

/**
 * Single-flight per product id: several diary entries for the same food in one
 * day share one remote fetch instead of firing duplicate API calls in parallel.
 */
const inFlightRemoteFoods = new Map<string, Promise<SearchFoodResult | null>>()

function getFoodRemoteDeduped(productId: string): Promise<SearchFoodResult | null> {
  const inFlight = inFlightRemoteFoods.get(productId)
  if (inFlight) return inFlight
  const promise = getFoodRemote(productId).finally(() => {
    inFlightRemoteFoods.delete(productId)
  })
  inFlightRemoteFoods.set(productId, promise)
  return promise
}

function nutrientsDiffer(a: FoodNutrients, b: FoodNutrients): boolean {
  return (
    Math.abs(a.kcal - b.kcal) > 1 ||
    Math.abs(a.protein - b.protein) > 0.2 ||
    Math.abs(a.carbs - b.carbs) > 0.2 ||
    Math.abs(a.fat - b.fat) > 0.2
  )
}

/**
 * Resolve cache rows in one query; refetch from YAZIO only when the cache is
 * missing or still holds legacy per-gram values (search rows are per-gram by
 * design and are normalized on save, so per-gram cache rows are always stale).
 *
 * Pass `remote: false` for the first paint: the diary renders straight from
 * SQLite (nutrients are stored scaled per entry) and stale entries get refined
 * by a background pass.
 */
export async function getDiaryEntriesForDate(
  date: string,
  options?: { remote?: boolean },
): Promise<DiaryEntry[]> {
  const entries = await diaryDb.getDiaryEntriesForDate(date)
  if (options?.remote === false) return entries
  const foodIds = entries.map((e) => e.food_id).filter((id): id is string => Boolean(id))
  const cached = await foodCacheDb.getFoodsByIds(foodIds)

  return Promise.all(
    entries.map(async (entry) => {
      if (!entry.food_id) return entry
      const food = cached.get(entry.food_id)
      const needRemote =
        !food ||
        isPerGramNutrients(food.nutrients, food.base_unit || "g", food.serving.serving_quantity)
      const resolved = needRemote ? ((await getFoodRemoteDeduped(entry.food_id)) ?? food) : food
      if (!resolved) return entry

      const scaled = nutrientsForAmount(
        resolved.nutrients,
        resolved.serving,
        entry.amount,
        resolved.base_unit,
      )
      if (!nutrientsDiffer(scaled, entry)) {
        return {
          ...entry,
          serving: entry.serving ?? resolved.serving,
          servings: entry.servings ?? resolved.servings,
        }
      }

      await diaryDb.updateDiaryEntryNutrients(entry.id, scaled)
      return {
        ...entry,
        ...scaled,
        serving: entry.serving ?? resolved.serving,
        servings: entry.servings ?? resolved.servings,
      }
    }),
  )
}

export async function logFood(params: {
  date: string
  mealType: MealType
  food: SearchFoodResult
  amount: number
  note?: string
}): Promise<DiaryEntry> {
  const { date, mealType, food, amount, note } = params
  const scaled = nutrientsForAmount(food.nutrients, food.serving, amount, food.base_unit)

  const entry = await diaryDb.addDiaryEntry({
    id: generateId(),
    // Reserve the YAZIO item id up front so a background import that runs
    // before the async sync finishes can never duplicate this entry: the
    // import's existing-ids check sees it immediately.
    yazio_item_id: generateId(),
    date,
    meal_type: mealType,
    food_id: food.product_id,
    food_name: food.name,
    amount,
    unit: food.base_unit || "g",
    kcal: scaled.kcal,
    protein: scaled.protein,
    carbs: scaled.carbs,
    fat: scaled.fat,
    note: note?.trim() || null,
    created_at: new Date().toISOString(),
  })

  // Cache writes must never fail the log because the entry is already saved.
  foodCacheDb.saveFoodToCache(food).catch(() => undefined)
  foodCacheDb.touchFoodUsed(food.product_id, amount).catch(() => undefined)

  syncEntryToYazio(entry).catch(() => undefined)
  // Web-host agent bridge: keep the /mcp snapshot current (web only).
  schedulePushSnapshot()

  return {
    ...entry,
    serving: food.serving,
    servings: food.servings,
  }
}

/**
 * Quick-add a food straight from a list row, skipping the add-food dialog.
 * Resolves the best available data (cache, then remote, then the passed row) and
 * defaults the amount to the last logged amount, falling back to the default
 * serving. Returns the entry plus the amount actually logged (for toasts).
 */
export async function quickLogFood(params: {
  date: string
  mealType: MealType
  food: SearchFoodResult
  amount?: number
}): Promise<{ entry: DiaryEntry; amount: number }> {
  const { date, mealType, food } = params
  let cachedRow: Awaited<ReturnType<typeof foodCacheDb.getCachedFoodById>> | undefined
  let amount = params.amount
  if (amount == null || !Number.isFinite(amount) || amount <= 0) {
    if (food.last_amount && food.last_amount > 0) {
      amount = food.last_amount
    } else {
      cachedRow = await foodCacheDb.getCachedFoodById(food.product_id)
      if (cachedRow?.last_amount && cachedRow.last_amount > 0) {
        amount = cachedRow.last_amount
      } else {
        const perGram = isPerGramNutrients(
          food.nutrients,
          food.base_unit || "g",
          food.serving.serving_quantity,
        )
        amount = perGram ? 100 : food.serving.amount
      }
    }
  }

  const hasUsableMacros =
    food.nutrients.kcal > 0 ||
    food.nutrients.protein > 0 ||
    food.nutrients.carbs > 0 ||
    food.nutrients.fat > 0

  // Local-first path: log immediately when the search or cache row already
  // carries macros, instead of blocking the "+" button on a YAZIO detail
  // round-trip.
  // Warm the detail cache and refine micronutrients/nutrients in the background.
  if (hasUsableMacros) {
    const cachedFood =
      cachedRow && typeof foodCacheDb.cachedToSearchResult === "function"
        ? foodCacheDb.cachedToSearchResult(cachedRow)
        : null
    const localFood = cachedRow?.source === "detail" && cachedFood ? cachedFood : food
    const entry = await logFood({ date, mealType, food: localFood, amount })
    void getFoodRemoteDeduped(food.product_id)
      .then(async (fresh) => {
        if (!fresh) return
        const scaled = nutrientsForAmount(fresh.nutrients, fresh.serving, amount, fresh.base_unit)
        if (nutrientsDiffer(scaled, entry)) {
          await diaryDb.updateDiaryEntryNutrients(entry.id, scaled)
        }
      })
      .catch(() => undefined)
    return { entry, amount }
  }

  const resolved = (await getFoodRemoteDeduped(food.product_id)) ?? food
  const entry = await logFood({ date, mealType, food: resolved, amount })
  return { entry, amount }
}

/** Log a one-off entry (Quick Add / manual food) with no YAZIO product behind it. */
export async function logManualEntry(params: {
  date: string
  mealType: MealType
  name: string
  kcal: number
  protein?: number
  carbs?: number
  fat?: number
  note?: string
}): Promise<DiaryEntry> {
  const entry = await diaryDb.addDiaryEntry({
    id: generateId(),
    date: params.date,
    meal_type: params.mealType,
    food_id: null,
    food_name: params.name.trim(),
    amount: 1,
    unit: "serving",
    kcal: params.kcal,
    protein: params.protein ?? 0,
    carbs: params.carbs ?? 0,
    fat: params.fat ?? 0,
    note: params.note?.trim() || null,
    created_at: new Date().toISOString(),
  })
  schedulePushSnapshot()
  return entry
}

export async function updateDiaryEntry(params: {
  id: string
  amount: number
  mealType: MealType
  /** Move the entry to another day. Omit to keep the current date. */
  date?: string
  /** Replace the note. Omit to keep it, send an empty string to clear it. */
  note?: string
}): Promise<DiaryEntry | null> {
  const { id, amount, mealType, date, note } = params
  const current = await diaryDb.getDiaryEntryById(id)
  if (!current) return null
  if (amount <= 0 || !Number.isFinite(amount)) return current

  let nutrients: FoodNutrients
  let unit = current.unit

  if (current.food_id) {
    const food =
      (await foodCacheDb.getFoodById(current.food_id)) ?? (await getFoodRemote(current.food_id))
    if (food) {
      nutrients = nutrientsForAmount(food.nutrients, food.serving, amount, food.base_unit)
      unit = food.base_unit || "g"
    } else {
      nutrients = scaleFromStored(current, amount)
    }
  } else {
    // Manual/simple/recipe entries have no product lookup, so scale stored totals linearly.
    nutrients = scaleFromStored(current, amount)
  }

  await diaryDb.updateDiaryEntryDetails(id, {
    amount,
    unit,
    meal_type: mealType,
    ...(date ? { date } : {}),
    ...(note !== undefined ? { note: note.trim() || null } : {}),
    food_name: current.food_name,
    nutrients,
  })

  const updated = await diaryDb.getDiaryEntryById(id)

  // Keep YAZIO in step when the push already happened; best-effort.
  if (updated && updated.yazio_item_id) {
    syncUpdatedEntryToYazio(updated).catch(() => undefined)
  }

  schedulePushSnapshot()

  return updated
}

function scaleFromStored(entry: DiaryEntry, amount: number): FoodNutrients {
  if (entry.amount <= 0) {
    return { kcal: 0, protein: 0, carbs: 0, fat: 0 }
  }
  const factor = amount / entry.amount
  return {
    kcal: Math.round(entry.kcal * factor),
    protein: Math.round(entry.protein * factor * 10) / 10,
    carbs: Math.round(entry.carbs * factor * 10) / 10,
    fat: Math.round(entry.fat * factor * 10) / 10,
  }
}

/** Re-push an edited entry by overwriting the same YAZIO item id. */
async function syncUpdatedEntryToYazio(entry: DiaryEntry): Promise<void> {
  const settings = await getSettings()
  if (!settings.yazio_sync_enabled || !entry.food_id || !entry.yazio_item_id) return

  try {
    await syncEntryToYazio(entry)
  } catch {
    // Best-effort; the diary stays correct locally and the row is marked
    // unsynced by the sync layer for a later retry.
  }
}

export async function deleteFoodEntry(id: string): Promise<void> {
  const entry = await diaryDb.getDiaryEntryById(id)
  if (!entry) return

  if (entry.yazio_item_id) {
    // Tombstone regardless of remote success so the item never resurrects on import.
    await diaryDb.addDeletedYazioItemId(entry.yazio_item_id)
    if (entry.yazio_synced) {
      removeEntryFromYazio(entry.yazio_item_id).catch(() => undefined)
    }
  }

  await diaryDb.removeDiaryEntry(id)
  diaryDb.pruneDeletedYazioItems().catch(() => undefined)
  schedulePushSnapshot()
}

/** Re-insert a deleted entry with its original id and re-push it when it was synced. */
export async function restoreFoodEntry(entry: DiaryEntry): Promise<void> {
  if (entry.yazio_item_id) {
    await diaryDb.removeDeletedYazioItemId(entry.yazio_item_id)
  }
  // Deleting the entry also removed it from YAZIO (best effort). Re-adding the
  // row with the old synced flag would leave the local and remote copies out
  // of step and skip any retry, so restore it as pending and push again.
  const restored: DiaryEntry = { ...entry, yazio_synced: 0 }
  await diaryDb.addDiaryEntry(restored)
  if (restored.food_id && restored.yazio_item_id) {
    syncEntryToYazio(restored).catch(() => undefined)
  }
  schedulePushSnapshot()
}

/**
 * Copy every entry logged on `sourceDate` to `targetDate` (repeat-yesterday).
 * Each copy gets a fresh id and YAZIO item id so imports can never duplicate
 * it; entries are pushed to YAZIO best-effort like a normal log.
 */
export async function copyEntriesToDate(sourceDate: string, targetDate: string): Promise<number> {
  if (sourceDate === targetDate) return 0
  const entries = await diaryDb.getDiaryEntriesForDate(sourceDate)
  return copyDiaryEntries(entries, targetDate)
}

export async function copyDiaryEntries(entries: DiaryEntry[], targetDate: string): Promise<number> {
  if (entries.length === 0) return 0
  const created = await diaryDb.bulkAddDiaryEntries(
    entries.map((entry) => ({
      id: generateId(),
      yazio_item_id: generateId(),
      date: targetDate,
      meal_type: entry.meal_type,
      food_id: entry.food_id,
      food_name: entry.food_name,
      amount: entry.amount,
      unit: entry.unit,
      kcal: entry.kcal,
      protein: entry.protein,
      carbs: entry.carbs,
      fat: entry.fat,
      note: entry.note ?? null,
      created_at: new Date().toISOString(),
    })),
  )
  let count = 0
  for (const item of created) {
    count += 1
    if (item.food_id) {
      syncEntryToYazio(item).catch(() => undefined)
    }
  }
  if (count > 0) {
    schedulePushSnapshot()
  }
  return count
}

export async function getNutritionBreakdownForEntries(
  entries: DiaryEntry[],
): Promise<FoodNutrients> {
  const foodIds = entries.map((e) => e.food_id).filter((id): id is string => Boolean(id))
  const cached = await foodCacheDb.getFoodsByIds(foodIds)

  const nutrientsList: FoodNutrients[] = entries.map((entry) => {
    if (entry.food_id) {
      const food = cached.get(entry.food_id)
      if (food) {
        return nutrientsForAmount(food.nutrients, food.serving, entry.amount, food.base_unit)
      }
    }
    return {
      kcal: entry.kcal,
      protein: entry.protein,
      carbs: entry.carbs,
      fat: entry.fat,
    }
  })

  return sumNutrients(nutrientsList)
}

export async function getNutritionBreakdownForEntry(entry: DiaryEntry): Promise<FoodNutrients> {
  if (entry.food_id) {
    const row = await foodCacheDb.getCachedFoodById(entry.food_id)
    const food = row ? foodCacheDb.cachedToSearchResult(row) : null
    if (food) {
      return nutrientsForAmount(food.nutrients, food.serving, entry.amount, food.base_unit)
    }
  }
  return {
    kcal: entry.kcal,
    protein: entry.protein,
    carbs: entry.carbs,
    fat: entry.fat,
  }
}

export { exportDiaryJson, exportDiaryCsv } from "@/db/diary"
