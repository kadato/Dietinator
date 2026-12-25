import type { PendingConfirmation } from "@/services/ai/assistant"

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
