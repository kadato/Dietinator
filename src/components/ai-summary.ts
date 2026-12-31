import type { PendingConfirmation } from "@/services/ai/assistant"
import { getDatabase } from "@/db/database"

export type PendingRiskTier = "additive" | "modify" | "destructive"

const DESTRUCTIVE_TOOLS = new Set([
  "delete_food_entry",
  "delete_water_entry",
  "delete_weight_entry",
  "delete_meal",
])

const MODIFY_TOOLS = new Set(["update_food_entry", "set_goals", "set_profile", "set_units"])

export function classifyPendingRisk(pending: PendingConfirmation[]): PendingRiskTier {
  if (pending.some((item) => DESTRUCTIVE_TOOLS.has(item.toolName))) return "destructive"
  if (pending.some((item) => MODIFY_TOOLS.has(item.toolName))) return "modify"
  return "additive"
}

function describePending(item: PendingConfirmation): string {
  const args = item.args
  switch (item.toolName) {
    case "log_food":
      return `Log "${String(args.name ?? "food")}" (${String(args.kcal ?? "?")} kcal)${args.date ? ` on ${String(args.date)}` : ""}`
    case "update_food_entry":
      return `Update diary entry ${String(args.entry_id ?? "")} to ${String(args.amount ?? "?")}`
    case "delete_food_entry":
      return `Delete diary entry ${String(args.entry_id ?? "")}`
    case "log_water":
      return `Log ${String(args.amount_ml ?? "?")} ml water${args.date ? ` on ${String(args.date)}` : ""}`
    case "delete_water_entry":
      return `Delete water entry ${String(args.entry_id ?? "")}`
    case "log_weight":
      return `Log ${String(args.weight_kg ?? "?")} kg${args.date ? ` on ${String(args.date)}` : ""}`
    case "delete_weight_entry":
      return `Delete weight entry ${String(args.entry_id ?? "")}`
    case "log_meal":
      return `Log saved meal ${String(args.meal_id ?? "")}${args.date ? ` on ${String(args.date)}` : ""}`
    case "save_meal": {
      const items = Array.isArray(args.items) ? args.items.length : 0
      return `Save meal "${String(args.name ?? "meal")}" (${items} ${items === 1 ? "item" : "items"})`
    }
    case "delete_meal":
      return `Delete saved meal ${String(args.meal_id ?? "")}`
    case "toggle_favorite_food":
      return `Toggle favorite ${String(args.name ?? args.product_id ?? "food")}`
    case "set_goals": {
      const fields = [
        "calorie_goal",
        "protein_goal",
        "carbs_goal",
        "fat_goal",
        "water_goal_ml",
        "target_weight_kg",
      ]
        .filter((f) => args[f] !== undefined)
        .map((f) => `${f.replace("_goal", "")} ${String(args[f])}`)
      return `Update goals: ${fields.join(", ")}`
    }
    case "set_units":
      return `Set units to ${String(args.units ?? "?")}`
    case "set_profile": {
      const fields = [
        "height_cm",
        "target_weight_kg",
        "water_goal_ml",
        "units",
        "food_database_country",
        "theme_preference",
      ]
        .filter((f) => args[f] !== undefined)
        .map((f) => `${f} ${String(args[f])}`)
      return `Update profile: ${fields.join(", ")}`
    }
    default:
      return item.toolName
  }
}

export function summarizePendingConfirmations(
  pending: PendingConfirmation[],
  separator = "\n",
): string {
  return pending.map(describePending).join(separator)
}

/**
 * Resolve pending tool confirmation descriptions directly from SQLite ground
 * truth so destructive/update cards show actual food names, amounts, dates,
 * and kcal deltas instead of opaque IDs.
 */
export async function summarizePendingFromDb(
  pending: PendingConfirmation[],
  separator = "\n",
): Promise<string> {
  const db = await getDatabase()
  const lines = await Promise.all(
    pending.map(async (item) => {
      const args = item.args
      try {
        if (item.toolName === "delete_food_entry" || item.toolName === "update_food_entry") {
          const entryId = String(args.entry_id ?? "")
          const row = await db.getFirstAsync<{
            food_name: string
            amount: number
            serving_unit: string | null
            kcal: number
            meal_type: string
            date: string
          }>(
            "SELECT food_name, amount, serving_unit, kcal, meal_type, date FROM diary_entries WHERE id = ?",
            entryId,
          )
          if (row) {
            const unit = row.serving_unit ?? "g"
            if (item.toolName === "delete_food_entry") {
              return `Delete "${row.food_name}" (${row.amount}${unit}, ${Math.round(row.kcal)} kcal) from ${row.meal_type} on ${row.date}`
            }
            return `Update "${row.food_name}" (${row.meal_type}, ${row.date}): ${row.amount}${unit} -> ${String(args.amount ?? "?")}${unit}`
          }
        }
        if (item.toolName === "delete_water_entry") {
          const entryId = String(args.entry_id ?? "")
          const row = await db.getFirstAsync<{ amount_ml: number; date: string }>(
            "SELECT amount_ml, date FROM water_log WHERE id = ?",
            entryId,
          )
          if (row) {
            return `Delete ${Math.round(row.amount_ml)} ml water on ${row.date}`
          }
        }
        if (item.toolName === "delete_weight_entry") {
          const entryId = String(args.entry_id ?? "")
          const row = await db.getFirstAsync<{ weight_kg: number; date: string }>(
            "SELECT weight_kg, date FROM weight_entries WHERE id = ?",
            entryId,
          )
          if (row) {
            return `Delete ${row.weight_kg} kg weigh-in on ${row.date}`
          }
        }
        if (item.toolName === "log_meal" || item.toolName === "delete_meal") {
          const mealId = String(args.meal_id ?? "")
          const row = await db.getFirstAsync<{ name: string }>(
            "SELECT name FROM meals WHERE id = ?",
            mealId,
          )
          if (row) {
            return item.toolName === "delete_meal"
              ? `Delete saved meal "${row.name}"`
              : `Log saved meal "${row.name}"${args.date ? ` on ${String(args.date)}` : ""}`
          }
        }
      } catch {
        // Fall back to synchronous description if lookup fails.
      }
      return describePending(item)
    }),
  )
  return lines.join(separator)
}
