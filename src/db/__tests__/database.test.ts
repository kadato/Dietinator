import { migrate } from "../database"
import type { SQLiteDatabase } from "expo-sqlite"

/**
 * Migration tests run against a recording mock database. They pin the schema
 * contract: every CREATE/ALTER statement the app ships, in order, plus the
 * one-time user_version 0 to 1 cache cleanup.
 */
type MockDb = {
  execAsync: jest.Mock
  getAllAsync: jest.Mock
  getFirstAsync: jest.Mock
  sql: string[]
  alters: string[]
}

function createMockDb(options: {
  userVersion: number
  columns?: Record<string, string[]>
}): MockDb {
  const db = {
    sql: [] as string[],
    alters: [] as string[],
    execAsync: jest.fn(async (sql: string) => {
      db.sql.push(sql)
      for (const match of sql.matchAll(/ALTER TABLE (\w+) ADD COLUMN (\w+)/g)) {
        db.alters.push(`${match[1]}.${match[2]}`)
      }
    }),
    getAllAsync: jest.fn(async (query: string) => {
      if (query.includes("table_info(settings)")) {
        return (
          options.columns?.settings ?? [
            "food_database_country",
            "update_check_enabled",
            "ai_enabled",
            "ai_provider",
            "ai_base_url",
            "ai_model",
            "ai_system_prompt",
            "agent_bridge_rev",
            "theme_preference",
            "water_goal_ml",
            "height_cm",
            "target_weight_kg",
          ]
        ).map((name) => ({ name }))
      }
      if (query.includes("table_info(food_cache)")) {
        return (
          options.columns?.food_cache ?? [
            "base_unit",
            "source",
            "servings_json",
            "last_amount",
            "favorite_order",
            "search_text",
          ]
        ).map((name) => ({ name }))
      }
      if (query.includes("table_info(diary_entries)")) {
        return (options.columns?.diary_entries ?? ["note"]).map((name) => ({ name }))
      }
      if (query.includes("table_info(meal_items)")) {
        return (options.columns?.meal_items ?? ["servings_json"]).map((name) => ({ name }))
      }
      if (query.includes("table_info(water_log)")) {
        return (options.columns?.water_log ?? ["source"]).map((name) => ({ name }))
      }
      return []
    }),
    getFirstAsync: jest.fn(async () => ({ user_version: options.userVersion })),
  } as unknown as MockDb
  return db
}

describe("migrate", () => {
  it("creates every table and index in one statement", async () => {
    const db = createMockDb({ userVersion: 1 })
    await migrate(db as unknown as SQLiteDatabase)

    const ddl = db.sql[1] ?? ""
    expect(ddl).toContain("CREATE TABLE IF NOT EXISTS diary_entries")
    expect(ddl).toContain("note TEXT")
    expect(ddl).toContain("CREATE TABLE IF NOT EXISTS food_cache")
    expect(ddl).toContain("CREATE TABLE IF NOT EXISTS deleted_yazio_items")
    expect(ddl).toContain("CREATE TABLE IF NOT EXISTS settings")
    expect(ddl).toContain("CREATE TABLE IF NOT EXISTS water_log")
    expect(ddl).toContain("source TEXT NOT NULL DEFAULT 'local'")
    expect(ddl).toContain("CREATE TABLE IF NOT EXISTS meals")
    expect(ddl).toContain("CREATE TABLE IF NOT EXISTS meal_items")
    expect(ddl).toContain("servings_json")
    expect(ddl).toContain("DROP INDEX IF EXISTS idx_diary_date")
    expect(ddl).toContain("DROP INDEX IF EXISTS idx_diary_food_id")
    expect(ddl).toContain("DROP INDEX IF EXISTS idx_water_date")
    expect(ddl).toContain("DROP INDEX IF EXISTS idx_meal_items_meal")
    expect(ddl).not.toContain("CREATE INDEX IF NOT EXISTS idx_diary_date ")
    expect(ddl).not.toContain("CREATE INDEX IF NOT EXISTS idx_diary_food_id")
    expect(ddl).toContain("CREATE INDEX IF NOT EXISTS idx_diary_date_created")
    expect(ddl).toContain("CREATE INDEX IF NOT EXISTS idx_diary_food_amount")
    expect(ddl).toContain("CREATE INDEX IF NOT EXISTS idx_diary_unsynced")
    expect(ddl).toContain("CREATE INDEX IF NOT EXISTS idx_water_date_created")
    expect(db.sql.join("\n")).toContain("CREATE UNIQUE INDEX IF NOT EXISTS idx_water_yazio_date")
    expect(ddl).toContain("CREATE INDEX IF NOT EXISTS idx_food_barcode")
    expect(ddl).toContain("CREATE INDEX IF NOT EXISTS idx_meals_last_used")
    expect(db.sql.join("\n")).toContain("CREATE INDEX IF NOT EXISTS idx_food_favorite_order")
  })

  it("sets WAL journal mode and tuning PRAGMAs on native platforms", async () => {
    const db = createMockDb({ userVersion: 1 })
    await migrate(db as unknown as SQLiteDatabase)
    expect(db.sql[0]).toContain("PRAGMA journal_mode = WAL")
    expect(db.sql[0]).toContain("PRAGMA synchronous = NORMAL")
    expect(db.sql[0]).toContain("PRAGMA busy_timeout = 5000")
  })

  it("adds missing settings, food_cache, diary, meal_items and water_log columns", async () => {
    const db = createMockDb({
      userVersion: 1,
      columns: {
        settings: [],
        food_cache: [],
        diary_entries: [],
        meal_items: [],
        water_log: [],
      },
    })
    await migrate(db as unknown as SQLiteDatabase)
    expect(db.alters).toEqual(
      expect.arrayContaining([
        "diary_entries.note",
        "settings.food_database_country",
        "settings.update_check_enabled",
        "settings.ai_enabled",
        "settings.ai_provider",
        "settings.ai_base_url",
        "settings.ai_model",
        "settings.ai_system_prompt",
        "settings.agent_bridge_rev",
        "settings.theme_preference",
        "settings.water_goal_ml",
        "settings.height_cm",
        "settings.target_weight_kg",
        "food_cache.base_unit",
        "food_cache.source",
        "food_cache.servings_json",
        "food_cache.last_amount",
        "food_cache.favorite_order",
        "food_cache.search_text",
        "meal_items.servings_json",
        "water_log.source",
      ]),
    )
  })

  it("skips columns that already exist", async () => {
    const db = createMockDb({ userVersion: 1 })
    await migrate(db as unknown as SQLiteDatabase)
    expect(db.alters).toEqual([])
  })

  it("runs the one-time per-gram cache cleanup for user_version 0 and raises it to 2", async () => {
    const db = createMockDb({ userVersion: 0 })
    await migrate(db as unknown as SQLiteDatabase)

    const cleanup = db.sql.find((sql) => sql.includes("json_extract(nutrients_json"))
    expect(cleanup).toBeDefined()
    expect(cleanup).toContain("DELETE FROM food_cache")
    expect(cleanup).toContain("source IS NULL")
    expect(db.sql).toContain("PRAGMA user_version = 2")
  })

  it("skips the cleanup for user_version 1 and raises it to 2", async () => {
    const db = createMockDb({ userVersion: 1 })
    await migrate(db as unknown as SQLiteDatabase)
    expect(db.sql.some((sql) => sql.includes("json_extract(nutrients_json"))).toBe(false)
    expect(db.sql).toContain("PRAGMA user_version = 2")
  })

  it("skips migration work when user_version matches CURRENT_VERSION", async () => {
    const db = createMockDb({ userVersion: 2 })
    await migrate(db as unknown as SQLiteDatabase)
    expect(db.sql).toHaveLength(1)
    expect(db.sql[0]).toContain("PRAGMA journal_mode = WAL")
    expect(db.getAllAsync).not.toHaveBeenCalled()
  })
})
