import type { WaterEntry, WaterSource } from "@/types"
import { generateId } from "@/utils/id"
import { csvRow } from "@/utils/csv"
import { getDatabase } from "./database"

const COLUMNS = "id, date, amount_ml, source, created_at"

function rowToEntry(row: Record<string, unknown>): WaterEntry {
  const source: WaterSource = row.source === "yazio" ? "yazio" : "local"
  return {
    id: String(row.id),
    date: String(row.date),
    amount_ml: Number(row.amount_ml),
    source,
    created_at: String(row.created_at),
  }
}

export async function getWaterEntriesForDate(date: string): Promise<WaterEntry[]> {
  const db = await getDatabase()
  const rows = await db.getAllAsync<Record<string, unknown>>(
    `SELECT ${COLUMNS} FROM water_log WHERE date = ? ORDER BY created_at ASC`,
    date,
  )
  return rows.map(rowToEntry)
}

export async function getWaterEntriesInRange(
  fromDate: string,
  toDate: string,
): Promise<WaterEntry[]> {
  const db = await getDatabase()
  const rows = await db.getAllAsync<Record<string, unknown>>(
    `SELECT ${COLUMNS} FROM water_log WHERE date >= ? AND date <= ? ORDER BY date ASC, created_at ASC`,
    fromDate,
    toDate,
  )
  return rows.map(rowToEntry)
}

export async function getWaterEntryById(id: string): Promise<WaterEntry | null> {
  const db = await getDatabase()
  const row = await db.getFirstAsync<Record<string, unknown>>(
    `SELECT ${COLUMNS} FROM water_log WHERE id = ?`,
    id,
  )
  return row ? rowToEntry(row) : null
}

/** Total water logged for a date in milliliters (0 when nothing was logged). */
export async function getWaterTotalForDate(date: string): Promise<number> {
  const db = await getDatabase()
  const row = await db.getFirstAsync<{ total: number }>(
    "SELECT SUM(amount_ml) AS total FROM water_log WHERE date = ?",
    date,
  )
  return Number(row?.total ?? 0)
}

export async function addWaterEntry(input: {
  date: string
  amountMl: number
}): Promise<WaterEntry> {
  const db = await getDatabase()
  const entry: WaterEntry = {
    id: generateId(),
    date: input.date,
    amount_ml: input.amountMl,
    source: "local",
    created_at: new Date().toISOString(),
  }
  await db.runAsync(
    `INSERT INTO water_log (id, date, amount_ml, source, created_at) VALUES (?, ?, ?, ?, ?)`,
    entry.id,
    entry.date,
    entry.amount_ml,
    entry.source,
    entry.created_at,
  )
  return entry
}

/**
 * Replace the imported YAZIO total for one date. The remote total is a
 * snapshot, so repeated imports overwrite the previous row instead of
 * stacking duplicates. A zero total clears the imported row. Local pours
 * stay untouched.
 */
export async function replaceYazioWaterEntry(date: string, amountMl: number): Promise<void> {
  const db = await getDatabase()
  if (amountMl <= 0) {
    await db.runAsync("DELETE FROM water_log WHERE date = ? AND source = 'yazio'", date)
    return
  }
  // A partial unique index on (date) for YAZIO rows makes concurrent imports
  // land on one row. The second import updates the first instead of failing.
  await db.runAsync(
    `INSERT INTO water_log (id, date, amount_ml, source, created_at)
     VALUES (?, ?, ?, 'yazio', ?)
     ON CONFLICT(date) WHERE source = 'yazio'
     DO UPDATE SET amount_ml = excluded.amount_ml, created_at = excluded.created_at`,
    generateId(),
    date,
    amountMl,
    new Date().toISOString(),
  )
}

/** Delete a local pour. Imported YAZIO rows are read-only and replaced by imports. */
export async function deleteWaterEntry(id: string): Promise<void> {
  const db = await getDatabase()
  await db.runAsync("DELETE FROM water_log WHERE id = ? AND source = 'local'", id)
}

/** Every water row as CSV, oldest first, with its source and logged time. */
export async function exportWaterCsv(): Promise<string> {
  const db = await getDatabase()
  const rows = await db.getAllAsync<WaterEntry>(
    `SELECT ${COLUMNS} FROM water_log ORDER BY date ASC, created_at ASC`,
  )
  const header = "date,amount_ml,source,created_at"
  return [
    header,
    ...rows.map((row) => csvRow([row.date, row.amount_ml, row.source, row.created_at])),
  ].join("\n")
}
