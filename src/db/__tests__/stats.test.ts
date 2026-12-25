import { getDatabase } from "@/db/database"
import { toDateKey } from "@/utils/date"
import {
  getCalorieHistory,
  getDailyNutritionHistory,
  getLoggedDates,
  getWaterHistory,
} from "../stats"

jest.mock("@/db/database", () => ({
  getDatabase: jest.fn(),
}))

function createMockDb() {
  const db = {
    getAllAsync: jest.fn(async (): Promise<unknown[]> => []),
  }
  ;(getDatabase as jest.Mock).mockResolvedValue(db)
  return db as unknown as { getAllAsync: jest.Mock }
}

describe("getDailyNutritionHistory", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("groups kcal and macros per day from the given date", async () => {
    const db = createMockDb()
    db.getAllAsync.mockResolvedValue([
      { date: "2026-08-09", kcal: 1800, protein: 120, carbs: 180, fat: 60 },
      { date: "2026-08-10", kcal: 2100, protein: 90, carbs: 220, fat: 70 },
    ])
    const history = await getDailyNutritionHistory("2026-08-09")

    const [sql, params] = db.getAllAsync.mock.calls[0]
    expect(sql).toContain("SUM(kcal)")
    expect(sql).toContain("SUM(protein)")
    expect(sql).toContain("GROUP BY date")
    expect(sql).toContain("WHERE date >= ?")
    expect(params[0]).toBe("2026-08-09")
    expect(params).toHaveLength(2)
    expect(history[1]).toMatchObject({ date: "2026-08-10", kcal: 2100, protein: 90 })
  })
})

describe("getCalorieHistory", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("groups diary kcal per day from the given date", async () => {
    const db = createMockDb()
    db.getAllAsync.mockResolvedValue([
      { date: "2026-08-09", kcal: 1800 },
      { date: "2026-08-10", kcal: 2100 },
    ])
    const history = await getCalorieHistory("2026-08-09")

    const [sql, params] = db.getAllAsync.mock.calls[0]
    expect(sql).toContain("SUM(kcal)")
    expect(sql).toContain("GROUP BY date")
    expect(sql).toContain("WHERE date >= ?")
    expect(sql).toContain("ORDER BY date ASC")
    expect(params[0]).toBe("2026-08-09")
    expect(params).toHaveLength(2)
    expect(history[1]).toMatchObject({ date: "2026-08-10", kcal: 2100 })
  })

  it("returns an empty list when nothing was eaten", async () => {
    const db = createMockDb()
    const history = await getCalorieHistory("2026-08-01")
    expect(history).toEqual([])
    const [sql, params] = db.getAllAsync.mock.calls[0]
    expect(sql).toContain("SUM(kcal)")
    expect(sql).toContain("GROUP BY date")
    expect(params).toEqual(["2026-08-01", toDateKey()])
  })
})

describe("getLoggedDates", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("returns distinct logged dates with positive intake up to today", async () => {
    const db = createMockDb()
    db.getAllAsync.mockResolvedValue([{ date: "2026-08-09" }, { date: "2026-08-11" }])
    const dates = await getLoggedDates("2026-08-01")

    const [sql, params] = db.getAllAsync.mock.calls[0]
    expect(sql).toContain("GROUP BY date")
    expect(sql).toContain("HAVING SUM(kcal) > 0")
    expect(sql).toContain("ORDER BY date ASC")
    expect(params).toEqual(["2026-08-01", toDateKey()])
    expect(dates).toEqual(["2026-08-09", "2026-08-11"])
  })

  it("returns an empty list when nothing was logged", async () => {
    const db = createMockDb()
    expect(await getLoggedDates("2026-08-01")).toEqual([])
    const [sql, params] = db.getAllAsync.mock.calls[0]
    expect(sql).toContain("GROUP BY date")
    expect(sql).toContain("HAVING SUM(kcal) > 0")
    expect(params).toEqual(["2026-08-01", toDateKey()])
  })
})

describe("future-dated planning", () => {
  // A row dated after today is a planned meal, not a logged one. History reads
  // stop at today, so a plan never counts as intake, streak, or a logged day.
  // The 2026-12-01 audit records this decision.
  it.each([
    ["getDailyNutritionHistory", getDailyNutritionHistory],
    ["getCalorieHistory", getCalorieHistory],
    ["getLoggedDates", getLoggedDates],
    ["getWaterHistory", getWaterHistory],
  ])("%s caps history at today", async (_name, readHistory) => {
    const db = createMockDb()
    await readHistory("2026-08-01")

    const [, params] = db.getAllAsync.mock.calls[0]
    expect(params).toEqual(["2026-08-01", toDateKey()])
  })
})

describe("getWaterHistory", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("sums water per day from the given date", async () => {
    const db = createMockDb()
    db.getAllAsync.mockResolvedValue([
      { date: "2026-08-09", ml: 1500 },
      { date: "2026-08-10", ml: 2250 },
    ])
    const history = await getWaterHistory("2026-08-09")

    const [sql, params] = db.getAllAsync.mock.calls[0]
    expect(sql).toContain("SUM(amount_ml)")
    expect(sql).toContain("FROM water_log")
    expect(sql).toContain("GROUP BY date")
    expect(sql).toContain("WHERE date >= ?")
    expect(sql).toContain("ORDER BY date ASC")
    expect(params[0]).toBe("2026-08-09")
    expect(params).toHaveLength(2)
    expect(history[1]).toMatchObject({ date: "2026-08-10", ml: 2250 })
  })

  it("returns an empty list when nothing was logged", async () => {
    const db = createMockDb()
    expect(await getWaterHistory("2026-08-01")).toEqual([])
    const [sql, params] = db.getAllAsync.mock.calls[0]
    expect(sql).toContain("SUM(amount_ml)")
    expect(sql).toContain("FROM water_log")
    expect(sql).toContain("GROUP BY date")
    expect(params).toEqual(["2026-08-01", toDateKey()])
  })
})
