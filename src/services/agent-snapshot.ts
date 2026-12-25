import * as diaryDb from "@/db/diary"
import * as waterDb from "@/db/water"
import * as weightDb from "@/db/weight"
import * as mealsDb from "@/db/meals"
import { getFavoriteFoods } from "@/db/food-cache"
import { getSettings } from "@/db/settings"
import { shiftDateKey, toDateKey } from "@/utils/date"
import { nutrientsForAmount, sumNutrients } from "@/utils/nutrients"

/**
 * Snapshot half of the web "agent bridge" client.
 *
 * Kept separate from `agent-bridge.ts` so diary and meal services can schedule
 * pushes without importing the module that applies agent changes back into
 * those same services.
 */

const AGENT_PREFIX = "/api/agent"
const SNAPSHOT_DAYS = 14
const SNAPSHOT_DEBOUNCE_MS = 600

let debounceTimer: ReturnType<typeof setTimeout> | null = null
let inFlightPush: Promise<void> | null = null
let pendingFollowup = false
let suppressingSnapshotPush = false

/** Web is the only target with a global window; native builds no-op. */
function isBridgeAvailable(): boolean {
  return typeof window !== "undefined" && typeof fetch !== "undefined"
}

/**
 * Trailing-debounced snapshot push for rapid mutations so consecutive food
 * logs trigger a single SQLite read and HTTP POST.
 */
export function schedulePushSnapshot(delayMs = SNAPSHOT_DEBOUNCE_MS): void {
  if (!isBridgeAvailable() || suppressingSnapshotPush) return
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    void pushSnapshot().catch(() => undefined)
  }, delayMs)
}

/** Push the current app data to the web host, with at most one push in flight. */
export function pushSnapshot(): Promise<void> {
  if (!isBridgeAvailable()) return Promise.resolve()
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  if (inFlightPush) {
    pendingFollowup = true
    return inFlightPush
  }
  inFlightPush = doPushSnapshot().finally(() => {
    inFlightPush = null
    if (pendingFollowup) {
      pendingFollowup = false
      void pushSnapshot().catch(() => undefined)
    }
  })
  return inFlightPush
}

/** Run a service mutation without echoing the agent's own change back as a push. */
export async function withSuppressedSnapshotPush<T>(fn: () => Promise<T>): Promise<T> {
  suppressingSnapshotPush = true
  try {
    return await fn()
  } finally {
    suppressingSnapshotPush = false
  }
}

async function doPushSnapshot(): Promise<void> {
  const today = toDateKey()
  const fromDate = shiftDateKey(today, -(SNAPSHOT_DAYS - 1))

  const [diaryRows, waterRows, weightRows, favorites, settings, mealRows] = await Promise.all([
    diaryDb.getDiaryEntriesInRange(fromDate, today),
    waterDb.getWaterEntriesInRange(fromDate, today),
    weightDb.getWeightEntries(fromDate),
    getFavoriteFoods(),
    getSettings(),
    mealsDb.getMeals(),
  ])

  const payload = {
    revision: settings.agent_bridge_rev,
    updated_at: new Date().toISOString(),
    settings: {
      calorie_goal: settings.calorie_goal,
      protein_goal: settings.protein_goal,
      carbs_goal: settings.carbs_goal,
      fat_goal: settings.fat_goal,
      water_goal_ml: settings.water_goal_ml || 2500,
      height_cm: settings.height_cm,
      target_weight_kg: settings.target_weight_kg,
      units: settings.units,
      food_database_country: settings.food_database_country,
      theme_preference: settings.theme_preference,
      yazio_sync_enabled: settings.yazio_sync_enabled,
      update_check_enabled: settings.update_check_enabled,
      ai_enabled: settings.ai_enabled,
    },
    diary: diaryRows.map((entry) => ({
      id: entry.id,
      date: entry.date,
      meal_type: entry.meal_type,
      food_name: entry.food_name,
      amount: entry.amount,
      unit: entry.unit,
      kcal: entry.kcal,
      protein: entry.protein,
      carbs: entry.carbs,
      fat: entry.fat,
      note: entry.note,
      created_at: entry.created_at,
    })),
    water: waterRows.map((entry) => ({
      id: entry.id,
      date: entry.date,
      amount_ml: entry.amount_ml,
      source: entry.source,
      created_at: entry.created_at,
    })),
    weight: weightRows.map((entry) => ({
      id: entry.id,
      date: entry.date,
      weight_kg: entry.weight_kg,
      note: entry.note,
      created_at: entry.created_at,
    })),
    favorites: favorites.map((food) => ({
      product_id: food.product_id,
      name: food.name,
      producer: food.producer,
      nutrients: food.nutrients,
      base_unit: food.base_unit,
    })),
    meals: mealRows.map((meal) => {
      const totals = sumNutrients(
        meal.items.map((item) =>
          nutrientsForAmount(item.nutrients, item.serving, item.amount, item.base_unit),
        ),
      )
      return {
        id: meal.id,
        name: meal.name,
        kcal: Math.round(totals.kcal),
        protein: Math.round(totals.protein * 10) / 10,
        carbs: Math.round(totals.carbs * 10) / 10,
        fat: Math.round(totals.fat * 10) / 10,
        items_count: meal.items.length,
        last_used_at: meal.last_used_at ?? undefined,
        items: meal.items.map((item) => ({
          product_id: item.product_id,
          name: item.name,
          producer: item.producer,
          amount: item.amount,
          base_unit: item.base_unit,
          nutrients: item.nutrients,
        })),
      }
    }),
  }

  const response = await fetch(`${AGENT_PREFIX}/snapshot`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  })
  if (!response.ok) {
    throw new Error(`Snapshot rejected (HTTP ${response.status})`)
  }
}
