import * as diaryDb from "@/db/diary"
import { getSettings, updateSettings } from "@/db/settings"
import * as waterDb from "@/db/water"
import * as weightDb from "@/db/weight"
import * as mealsDb from "@/db/meals"
import { toggleFavorite } from "@/db/food-cache"
import { updateDiaryEntry } from "@/services/diary"
import { listMeals, logMealToDiary, saveMeal } from "@/services/meals"
import { withSuppressedSnapshotPush } from "@/services/agent-snapshot"
import type { DiaryEntry, MealItem, MealType } from "@/types"
import { toDateKey } from "@/utils/date"
import { generateId } from "@/utils/id"
import { MEAL_TYPES } from "@/utils/meals"

export { pushSnapshot, schedulePushSnapshot } from "@/services/agent-snapshot"

/**
 * Client half of the web "agent bridge".
 *
 * The web build pushes a snapshot (recent diary, water, weight, meals, favorites, goals)
 * to the Node server that serves it; the server's /mcp endpoint lets external AI
 * agents read that snapshot and enqueue changes. This module pulls and applies
 * agent changes back into SQLite; snapshot pushing lives in `agent-snapshot.ts`.
 */

const AGENT_PREFIX = "/api/agent"

let inFlightPull: Promise<void> | null = null
let pendingPullFollowup = false

/** Web is the only target with a global window; native builds no-op. */
function isBridgeAvailable(): boolean {
  return typeof window !== "undefined" && typeof fetch !== "undefined"
}

export type AgentChange = {
  seq: number
  op:
    | "log_food"
    | "delete_entry"
    | "set_goals"
    | "update_food_entry"
    | "set_units"
    | "log_meal"
    | "save_meal"
    | "delete_meal"
    | "log_water"
    | "delete_water"
    | "log_weight"
    | "delete_weight"
    | "toggle_favorite"
    | "set_profile"
  payload: Record<string, unknown>
  at: string
}

export type AgentChangeFeed = {
  changes: AgentChange[]
  revision: number
}

/** Pull agent-made changes from the web host and apply them to SQLite. */
export function pullAgentChanges(): Promise<void> {
  if (!isBridgeAvailable()) return Promise.resolve()
  if (inFlightPull) {
    pendingPullFollowup = true
    return inFlightPull
  }
  inFlightPull = doPullAgentChanges().finally(() => {
    inFlightPull = null
    if (pendingPullFollowup) {
      pendingPullFollowup = false
      void pullAgentChanges().catch(() => undefined)
    }
  })
  return inFlightPull
}

async function doPullAgentChanges(): Promise<void> {
  const settings = await getSettings()
  let response: Response
  try {
    response = await fetch(`${AGENT_PREFIX}/changes?since=${settings.agent_bridge_rev}`)
  } catch {
    return // unreachable host, and the local-first diary keeps working
  }
  if (!response.ok) return

  let feed: AgentChangeFeed
  try {
    feed = (await response.json()) as AgentChangeFeed
  } catch {
    return
  }
  if (!Array.isArray(feed.changes)) return

  let appliedRev = settings.agent_bridge_rev
  try {
    for (const change of feed.changes) {
      await applyChange(change)
      if (Number.isFinite(change.seq) && change.seq > appliedRev) {
        appliedRev = change.seq
      }
    }
    const revision = Number(feed.revision)
    if (feed.changes.length > 0 && Number.isFinite(revision) && revision > appliedRev) {
      appliedRev = revision
    }
  } finally {
    // Persist the highest sequence we actually finished applying so a
    // mid-batch failure never replays earlier non-idempotent ops.
    if (appliedRev > settings.agent_bridge_rev) {
      await updateSettings({ agent_bridge_rev: appliedRev })
    }
  }
}

export function applyChange(change: AgentChange): Promise<void> {
  switch (change.op) {
    case "log_food":
      return applyLogFood(change.payload)
    case "delete_entry":
      return applyDeleteEntry(change.payload)
    case "set_goals":
      return applySetGoals(change.payload)
    case "update_food_entry":
      return applyUpdateFoodEntry(change.payload)
    case "set_units":
      return applySetUnits(change.payload)
    case "log_meal":
      return applyLogMeal(change.payload)
    case "save_meal":
      return applySaveMeal(change.payload)
    case "delete_meal":
      return applyDeleteMeal(change.payload)
    case "log_water":
      return applyLogWater(change.payload)
    case "delete_water":
      return applyDeleteWater(change.payload)
    case "log_weight":
      return applyLogWeight(change.payload)
    case "delete_weight":
      return applyDeleteWeight(change.payload)
    case "toggle_favorite":
      return applyToggleFavorite(change.payload)
    case "set_profile":
      return applySetProfile(change.payload)
    default:
      return Promise.resolve()
  }
}

function toMealType(value: unknown, fallback: MealType): MealType {
  return typeof value === "string" && MEAL_TYPES.includes(value as MealType)
    ? (value as MealType)
    : fallback
}

function toDiaryEntry(payload: Record<string, unknown>): DiaryEntry | null {
  const name = typeof payload.food_name === "string" ? payload.food_name.trim() : ""
  const kcal = Number(payload.kcal)
  if (!name || !Number.isFinite(kcal) || kcal <= 0) return null
  const date = typeof payload.date === "string" && payload.date ? payload.date : toDateKey()
  const mealType = toMealType(payload.meal_type, "snack")
  return {
    id: typeof payload.id === "string" && payload.id ? payload.id : generateId(),
    date,
    meal_type: mealType,
    food_id: null,
    food_name: name,
    amount: positiveFiniteNumber(payload.amount) ?? 1,
    unit: typeof payload.unit === "string" ? payload.unit : "serving",
    kcal,
    protein: toNumber(payload.protein),
    carbs: toNumber(payload.carbs),
    fat: toNumber(payload.fat),
    note: typeof payload.note === "string" && payload.note.trim() ? payload.note.trim() : null,
    created_at:
      typeof payload.created_at === "string" ? payload.created_at : new Date().toISOString(),
    yazio_synced: 0,
    yazio_item_id: null,
  }
}

async function applyLogFood(payload: Record<string, unknown>): Promise<void> {
  const entry = toDiaryEntry(payload)
  if (!entry) return
  const existing = await diaryDb.getDiaryEntryById(entry.id)
  if (existing) return
  await diaryDb.addDiaryEntry(entry)
}

async function applyDeleteEntry(payload: Record<string, unknown>): Promise<void> {
  const id = typeof payload.id === "string" ? payload.id : ""
  if (!id) return
  const existing = await diaryDb.getDiaryEntryById(id)
  if (!existing) return
  await diaryDb.removeDiaryEntry(id)
}

async function applySetGoals(payload: Record<string, unknown>): Promise<void> {
  const partial: Record<string, number> = {}
  const fields = [
    "calorie_goal",
    "protein_goal",
    "carbs_goal",
    "fat_goal",
    "water_goal_ml",
    "target_weight_kg",
  ] as const
  for (const field of fields) {
    const value = payload[field]
    const num = Number(value)
    if (value !== undefined && value !== null && value !== "" && Number.isFinite(num) && num > 0) {
      partial[field] = num
    }
  }
  if (Object.keys(partial).length === 0) return
  await updateSettings(partial)
}

/** Amount/meal-slot edits go through the diary service without echoing a snapshot push. */
async function applyUpdateFoodEntry(payload: Record<string, unknown>): Promise<void> {
  const id = typeof payload.id === "string" ? payload.id : ""
  const amount = Number(payload.amount)
  if (!id || !Number.isFinite(amount) || amount <= 0) return
  const current = await diaryDb.getDiaryEntryById(id)
  if (!current || current.amount <= 0) return
  const mealType = toMealType(payload.meal_type, current.meal_type)
  await withSuppressedSnapshotPush(() => updateDiaryEntry({ id, amount, mealType }))
}

async function applySetUnits(payload: Record<string, unknown>): Promise<void> {
  const units =
    payload.units === "imperial" ? "imperial" : payload.units === "metric" ? "metric" : ""
  if (!units) return
  await updateSettings({ units })
}

async function applyLogMeal(payload: Record<string, unknown>): Promise<void> {
  const mealId = typeof payload.meal_id === "string" ? payload.meal_id : ""
  if (!mealId) return
  const meal = (await listMeals()).find((m) => m.id === mealId)
  if (!meal) return
  const date = typeof payload.date === "string" && payload.date ? payload.date : toDateKey()
  const mealType = toMealType(payload.meal_type, "snack")
  await logMealToDiary({ date, mealType, meal })
}

export function normalizeMealItems(rawItems: unknown[]): MealItem[] {
  const items: MealItem[] = []
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") continue
    const itemObj = raw as Record<string, unknown>
    const itemName = typeof itemObj.name === "string" ? itemObj.name.trim() : ""
    if (!itemName) continue
    const amount = positiveFiniteNumber(itemObj.amount) ?? 100
    const baseUnit = typeof itemObj.base_unit === "string" ? itemObj.base_unit : "g"
    items.push({
      product_id:
        typeof itemObj.product_id === "string" && itemObj.product_id
          ? itemObj.product_id
          : generateId(),
      name: itemName,
      producer: typeof itemObj.producer === "string" ? itemObj.producer : "",
      amount,
      base_unit: baseUnit,
      nutrients: {
        kcal: positiveFiniteNumber(itemObj.kcal) ?? 0,
        protein: positiveFiniteNumber(itemObj.protein) ?? 0,
        carbs: positiveFiniteNumber(itemObj.carbs) ?? 0,
        fat: positiveFiniteNumber(itemObj.fat) ?? 0,
      },
      serving: { serving: `${amount} ${baseUnit}`, amount, serving_quantity: amount },
    })
  }
  return items
}

async function applySaveMeal(payload: Record<string, unknown>): Promise<void> {
  const name = typeof payload.name === "string" ? payload.name.trim() : ""
  if (!name) return
  const rawItems = Array.isArray(payload.items) ? payload.items : []
  if (rawItems.length === 0) return
  const items = normalizeMealItems(rawItems)
  if (items.length === 0) return
  const id = typeof payload.id === "string" && payload.id ? payload.id : generateId()
  await withSuppressedSnapshotPush(() => saveMeal({ id, name, items }))
}

async function applyDeleteMeal(payload: Record<string, unknown>): Promise<void> {
  const id = typeof payload.id === "string" ? payload.id : ""
  if (!id) return
  await mealsDb.deleteMeal(id)
}

async function applyLogWater(payload: Record<string, unknown>): Promise<void> {
  const amount = Number(payload.amount_ml)
  if (!Number.isFinite(amount) || amount <= 0) return
  const date = typeof payload.date === "string" && payload.date ? payload.date : toDateKey()
  await waterDb.addWaterEntry({ date, amountMl: Math.round(amount) })
}

async function applyDeleteWater(payload: Record<string, unknown>): Promise<void> {
  const id = typeof payload.id === "string" ? payload.id : ""
  if (!id) return
  await waterDb.deleteWaterEntry(id)
}

async function applyLogWeight(payload: Record<string, unknown>): Promise<void> {
  const weightKg = Number(payload.weight_kg)
  if (!Number.isFinite(weightKg) || weightKg <= 0) return
  const date = typeof payload.date === "string" && payload.date ? payload.date : toDateKey()
  const note = typeof payload.note === "string" ? payload.note.trim() : undefined
  await weightDb.saveWeightEntry({ date, weightKg: Math.round(weightKg * 100) / 100, note })
}

async function applyDeleteWeight(payload: Record<string, unknown>): Promise<void> {
  const id = typeof payload.id === "string" ? payload.id : ""
  if (!id) return
  await weightDb.deleteWeightEntry(id)
}

async function applyToggleFavorite(payload: Record<string, unknown>): Promise<void> {
  const productId = typeof payload.product_id === "string" ? payload.product_id : ""
  if (!productId) return
  await toggleFavorite(productId)
}

async function applySetProfile(payload: Record<string, unknown>): Promise<void> {
  const update: Record<string, unknown> = {}
  const height = positiveFiniteNumber(payload.height_cm)
  if (height !== null) update.height_cm = height
  const targetWeight = positiveFiniteNumber(payload.target_weight_kg)
  if (targetWeight !== null) update.target_weight_kg = targetWeight
  const waterGoal = positiveFiniteNumber(payload.water_goal_ml)
  if (waterGoal !== null) update.water_goal_ml = waterGoal
  if (typeof payload.food_database_country === "string") {
    update.food_database_country = payload.food_database_country.trim().toUpperCase()
  }
  if (typeof payload.theme_preference === "string" && payload.theme_preference.length > 0) {
    update.theme_preference = payload.theme_preference
  }
  if (payload.units === "metric" || payload.units === "imperial") {
    update.units = payload.units
  }
  if (Object.keys(update).length === 0) return
  await updateSettings(update as Parameters<typeof updateSettings>[0])
}

function positiveFiniteNumber(value: unknown): number | null {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? num : null
}

function toNumber(value: unknown): number {
  return positiveFiniteNumber(value) ?? 0
}
