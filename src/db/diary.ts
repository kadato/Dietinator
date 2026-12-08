import type { DiaryEntry, FoodNutrients, FoodServing, MealType } from "@/types"
import { getDatabase } from "./database"
import { parseJson } from "@/utils/json"
import { csvRow } from "@/utils/csv"

/** Insert shape: sync fields are optional, and the note defaults to null. */
type DiaryEntryInput = Omit<DiaryEntry, "yazio_synced" | "yazio_item_id" | "note"> & {
  note?: string | null
  yazio_synced?: number
  yazio_item_id?: string | null
}

function rowToEntry(row: Record<string, unknown>): DiaryEntry {
  const serving = row.serving_json ? parseJson<FoodServing>(String(row.serving_json)) : null
  const servings = row.servings_json ? parseJson<FoodServing[]>(String(row.servings_json)) : null
  return {
    id: String(row.id),
    date: String(row.date),
    meal_type: row.meal_type as MealType,
    food_id: row.food_id ? String(row.food_id) : null,
    food_name: String(row.food_name),
    amount: Number(row.amount),
    unit: String(row.unit),
    kcal: Number(row.kcal),
    protein: Number(row.protein),
    carbs: Number(row.carbs),
    fat: Number(row.fat),
    note: row.note ? String(row.note) : null,
    created_at: String(row.created_at),
    yazio_synced: Number(row.yazio_synced),
    yazio_item_id: row.yazio_item_id ? String(row.yazio_item_id) : null,
    serving: serving ?? undefined,
    servings: servings ?? undefined,
  }
}

export async function getDiaryEntriesForDate(date: string): Promise<DiaryEntry[]> {
  const db = await getDatabase()
  const rows = await db.getAllAsync<Record<string, unknown>>(
    `SELECT
      d.*,
      c.serving_json,
      c.servings_json,
      c.base_unit AS cache_base_unit
    FROM diary_entries d
    LEFT JOIN food_cache c ON d.food_id = c.yazio_product_id
    WHERE date = ?
    ORDER BY d.created_at ASC`,
    date,
  )
  return rows.map(rowToEntry)
}

export async function getDiaryEntriesInRange(
  fromDate: string,
  toDate: string,
): Promise<DiaryEntry[]> {
  const db = await getDatabase()
  const rows = await db.getAllAsync<Record<string, unknown>>(
    `SELECT
      d.*,
      c.serving_json,
      c.servings_json,
      c.base_unit AS cache_base_unit
    FROM diary_entries d
    LEFT JOIN food_cache c ON d.food_id = c.yazio_product_id
    WHERE d.date >= ? AND d.date <= ?
    ORDER BY d.date ASC, d.created_at ASC`,
    fromDate,
    toDate,
  )
  return rows.map(rowToEntry)
}

export async function getDiaryEntryCount(): Promise<number> {
  const db = await getDatabase()
  const row = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) AS count FROM diary_entries",
  )
  return Number(row?.count ?? 0)
}

export async function getDiaryEntryById(id: string): Promise<DiaryEntry | null> {
  const db = await getDatabase()
  const row = await db.getFirstAsync<Record<string, unknown>>(
    `SELECT
      d.*,
      c.serving_json,
      c.servings_json,
      c.base_unit AS cache_base_unit
    FROM diary_entries d
    LEFT JOIN food_cache c ON d.food_id = c.yazio_product_id
    WHERE d.id = ?`,
    id,
  )
  return row ? rowToEntry(row) : null
}

export async function addDiaryEntry(entry: DiaryEntryInput): Promise<DiaryEntry> {
  const db = await getDatabase()
  const full: DiaryEntry = {
    ...entry,
    note: entry.note?.trim() || null,
    yazio_synced: entry.yazio_synced ?? 0,
    yazio_item_id: entry.yazio_item_id ?? null,
  }
  await db.runAsync(
    `INSERT INTO diary_entries (
      id, date, meal_type, food_id, food_name, amount, unit,
      kcal, protein, carbs, fat, note, created_at, yazio_synced, yazio_item_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    full.id,
    full.date,
    full.meal_type,
    full.food_id,
    full.food_name,
    full.amount,
    full.unit,
    full.kcal,
    full.protein,
    full.carbs,
    full.fat,
    full.note,
    full.created_at,
    full.yazio_synced,
    full.yazio_item_id,
  )
  return full
}

export async function removeDiaryEntry(id: string): Promise<void> {
  const db = await getDatabase()
  await db.runAsync("DELETE FROM diary_entries WHERE id = ?", id)
}

export async function updateDiaryEntryNutrients(
  id: string,
  nutrients: FoodNutrients,
): Promise<void> {
  const db = await getDatabase()
  await db.runAsync(
    "UPDATE diary_entries SET kcal = ?, protein = ?, carbs = ?, fat = ? WHERE id = ?",
    nutrients.kcal,
    nutrients.protein,
    nutrients.carbs,
    nutrients.fat,
    id,
  )
}

export async function updateDiaryEntryDetails(
  id: string,
  details: {
    amount: number
    unit?: string
    meal_type?: MealType
    date?: string
    food_name?: string
    note?: string | null
    nutrients?: FoodNutrients
  },
): Promise<void> {
  const db = await getDatabase()
  const sets: string[] = ["amount = ?"]
  const args: (string | number | null)[] = [details.amount]
  if (details.unit !== undefined) {
    sets.push("unit = ?")
    args.push(details.unit)
  }
  if (details.meal_type !== undefined) {
    sets.push("meal_type = ?")
    args.push(details.meal_type)
  }
  if (details.date !== undefined) {
    sets.push("date = ?")
    args.push(details.date)
  }
  if (details.food_name !== undefined) {
    sets.push("food_name = ?")
    args.push(details.food_name)
  }
  if (details.note !== undefined) {
    sets.push("note = ?")
    args.push(details.note)
  }
  if (details.nutrients !== undefined) {
    sets.push("kcal = ?", "protein = ?", "carbs = ?", "fat = ?")
    args.push(
      details.nutrients.kcal,
      details.nutrients.protein,
      details.nutrients.carbs,
      details.nutrients.fat,
    )
  }
  if (sets.length === 1) {
    await db.runAsync("UPDATE diary_entries SET amount = ? WHERE id = ?", details.amount, id)
    return
  }
  args.push(id)
  await db.runAsync(`UPDATE diary_entries SET ${sets.join(", ")} WHERE id = ?`, ...args)
}

/** Mark an entry unsynced so syncPendingEntries retries it after a failed push. */
export async function markDiaryEntryUnsynced(id: string): Promise<void> {
  const db = await getDatabase()
  await db.runAsync("UPDATE diary_entries SET yazio_synced = 0 WHERE id = ?", id)
}

/** Bulk insert inside one transaction for copy-yesterday and meal logging. */
export async function bulkAddDiaryEntries(entries: DiaryEntryInput[]): Promise<DiaryEntry[]> {
  const db = await getDatabase()
  const full = entries.map((entry) => ({
    ...entry,
    note: entry.note?.trim() || null,
    yazio_synced: entry.yazio_synced ?? 0,
    yazio_item_id: entry.yazio_item_id ?? null,
  }))
  await db.withTransactionAsync(async () => {
    for (const item of full) {
      await db.runAsync(
        `INSERT INTO diary_entries (
          id, date, meal_type, food_id, food_name, amount, unit,
          kcal, protein, carbs, fat, note, created_at, yazio_synced, yazio_item_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        item.id,
        item.date,
        item.meal_type,
        item.food_id,
        item.food_name,
        item.amount,
        item.unit,
        item.kcal,
        item.protein,
        item.carbs,
        item.fat,
        item.note,
        item.created_at,
        item.yazio_synced,
        item.yazio_item_id,
      )
    }
  })
  return full
}

/** Reserve the YAZIO item id before the network push so retries reuse it (idempotent sync). */
export async function reserveYazioItemId(id: string, yazioItemId: string): Promise<void> {
  const db = await getDatabase()
  await db.runAsync("UPDATE diary_entries SET yazio_item_id = ? WHERE id = ?", yazioItemId, id)
}

export async function markDiaryEntrySynced(id: string, yazioItemId: string): Promise<void> {
  const db = await getDatabase()
  await db.runAsync(
    "UPDATE diary_entries SET yazio_synced = 1, yazio_item_id = ? WHERE id = ?",
    yazioItemId,
    id,
  )
}

export async function getYazioItemIdsForDate(date: string): Promise<Set<string>> {
  const db = await getDatabase()
  const rows = await db.getAllAsync<{ yazio_item_id: string | null }>(
    "SELECT yazio_item_id FROM diary_entries WHERE date = ? AND yazio_item_id IS NOT NULL",
    date,
  )
  const ids = new Set<string>()
  for (const row of rows) {
    if (row.yazio_item_id) ids.add(row.yazio_item_id)
  }
  return ids
}

export async function getUnsyncedEntries(limit = 20): Promise<DiaryEntry[]> {
  const db = await getDatabase()
  const rows = await db.getAllAsync<Record<string, unknown>>(
    "SELECT * FROM diary_entries WHERE yazio_synced = 0 AND food_id IS NOT NULL ORDER BY created_at ASC LIMIT ?",
    limit,
  )
  return rows.map(rowToEntry)
}

/** How many local rows still need a push to YAZIO. Local-only imported rows do not count. */
export async function countUnsyncedEntries(): Promise<number> {
  const db = await getDatabase()
  const row = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) AS count FROM diary_entries WHERE yazio_synced = 0 AND food_id IS NOT NULL",
  )
  return Number(row?.count ?? 0)
}

export async function getDeletedYazioItemIds(): Promise<Set<string>> {
  const db = await getDatabase()
  const rows = await db.getAllAsync<{ id: string }>("SELECT id FROM deleted_yazio_items")
  return new Set(rows.map((row) => row.id))
}

export async function isDeletedYazioItemId(id: string): Promise<boolean> {
  const db = await getDatabase()
  const row = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM deleted_yazio_items WHERE id = ?",
    id,
  )
  return row !== null
}

/** Batch tombstone lookup to avoid per-item queries during diary imports. */
export async function filterDeletedYazioItemIds(ids: string[]): Promise<Set<string>> {
  const unique = [...new Set(ids.filter(Boolean))]
  if (unique.length === 0) return new Set()
  const db = await getDatabase()
  const deleted = new Set<string>()
  const CHUNK_SIZE = 500
  for (let i = 0; i < unique.length; i += CHUNK_SIZE) {
    const chunk = unique.slice(i, i + CHUNK_SIZE)
    const placeholders = chunk.map(() => "?").join(", ")
    const rows = await db.getAllAsync<{ id: string }>(
      `SELECT id FROM deleted_yazio_items WHERE id IN (${placeholders})`,
      ...chunk,
    )
    for (const row of rows) deleted.add(row.id)
  }
  return deleted
}

export async function addDeletedYazioItemId(id: string): Promise<void> {
  const db = await getDatabase()
  await db.runAsync(
    "INSERT OR IGNORE INTO deleted_yazio_items (id, deleted_at) VALUES (?, ?)",
    id,
    new Date().toISOString(),
  )
}

export async function removeDeletedYazioItemId(id: string): Promise<void> {
  const db = await getDatabase()
  await db.runAsync("DELETE FROM deleted_yazio_items WHERE id = ?", id)
}

/** Keep tombstones tidy: drop anything older than 90 days. */
export async function pruneDeletedYazioItems(days = 90): Promise<void> {
  const db = await getDatabase()
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString()
  await db.runAsync("DELETE FROM deleted_yazio_items WHERE deleted_at < ?", cutoff)
}

export async function exportDiaryJson(): Promise<string> {
  const db = await getDatabase()
  const rows = await db.getAllAsync(
    "SELECT * FROM diary_entries ORDER BY date DESC, created_at DESC",
  )
  return JSON.stringify(rows, null, 2)
}

export async function exportDiaryCsv(): Promise<string> {
  const db = await getDatabase()
  const rows = await db.getAllAsync<DiaryEntry>(
    "SELECT * FROM diary_entries ORDER BY date DESC, created_at DESC",
  )
  const header = "date,meal_type,food_name,amount,unit,kcal,protein,carbs,fat,note"
  const lines = rows.map((r) =>
    csvRow([
      r.date,
      r.meal_type,
      r.food_name,
      r.amount,
      r.unit,
      r.kcal,
      r.protein,
      r.carbs,
      r.fat,
      r.note,
    ]),
  )
  return [header, ...lines].join("\n")
}
