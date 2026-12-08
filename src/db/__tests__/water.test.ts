import { getDatabase } from "@/db/database"
import {
  addWaterEntry,
  deleteWaterEntry,
  exportWaterCsv,
  getWaterEntriesForDate,
  getWaterEntriesInRange,
  getWaterEntryById,
  getWaterTotalForDate,
  replaceYazioWaterEntry,
} from "../water"

jest.mock("@/db/database", () => ({
  getDatabase: jest.fn(),
}))

function createMockDb() {
  const db = {
    runAsync: jest.fn(async () => ({ lastInsertRowId: 1 })),
    getAllAsync: jest.fn(async (): Promise<unknown[]> => []),
    getFirstAsync: jest.fn(async (): Promise<unknown> => null),
  }
  ;(getDatabase as jest.Mock).mockResolvedValue(db)
  return db as unknown as {
    runAsync: jest.Mock
    getAllAsync: jest.Mock
    getFirstAsync: jest.Mock
  }
}

describe("water entries", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("addWaterEntry inserts a local pour with a generated id", async () => {
    const db = createMockDb()
    await addWaterEntry({ date: "2026-08-10", amountMl: 330 })

    expect(db.runAsync).toHaveBeenCalledTimes(1)
    const [sql, id, date, amountMl, source, createdAt] = db.runAsync.mock.calls[0]
    expect(sql).toContain("INSERT INTO water_log")
    expect(typeof id).toBe("string")
    expect(date).toBe("2026-08-10")
    expect(amountMl).toBe(330)
    expect(source).toBe("local")
    expect(typeof createdAt).toBe("string")
  })

  it("getWaterEntriesForDate queries a single date in creation order", async () => {
    const db = createMockDb()
    db.getAllAsync.mockResolvedValue([
      { id: "a", date: "2026-08-10", amount_ml: 250, source: "local", created_at: "x" },
      { id: "b", date: "2026-08-10", amount_ml: 1200, source: "yazio", created_at: "y" },
    ])
    const rows = await getWaterEntriesForDate("2026-08-10")

    const [sql, date] = db.getAllAsync.mock.calls[0]
    expect(sql).toContain("WHERE date = ?")
    expect(sql).toContain("ORDER BY created_at ASC")
    expect(date).toBe("2026-08-10")
    expect(rows).toHaveLength(2)
    expect(rows[0]?.amount_ml).toBe(250)
    expect(rows[1]?.source).toBe("yazio")
  })

  it("getWaterEntriesInRange queries a date range in order", async () => {
    const db = createMockDb()
    db.getAllAsync.mockResolvedValue([
      { id: "a", date: "2026-08-09", amount_ml: 250, source: "local", created_at: "x" },
    ])
    const rows = await getWaterEntriesInRange("2026-08-01", "2026-08-10")
    expect(db.getAllAsync).toHaveBeenCalledWith(
      expect.stringContaining("WHERE date >= ? AND date <= ?"),
      "2026-08-01",
      "2026-08-10",
    )
    expect(rows).toHaveLength(1)
  })

  it("maps legacy rows without a source marker to local", async () => {
    const db = createMockDb()
    db.getFirstAsync.mockResolvedValue({
      id: "a",
      date: "2026-08-10",
      amount_ml: 250,
      created_at: "x",
    })
    const entry = await getWaterEntryById("a")
    expect(entry?.source).toBe("local")
  })

  it("getWaterTotalForDate sums pours and defaults to 0", async () => {
    const db = createMockDb()
    db.getFirstAsync.mockResolvedValueOnce({ total: 1080 })
    const total = await getWaterTotalForDate("2026-08-10")
    expect(db.getFirstAsync.mock.calls[0][0]).toContain("SUM(amount_ml)")
    expect(db.getFirstAsync.mock.calls[0][1]).toBe("2026-08-10")
    expect(total).toBe(1080)

    createMockDb()
    expect(await getWaterTotalForDate("2026-01-01")).toBe(0)
  })

  it("replaceYazioWaterEntry upserts the imported total for the date", async () => {
    const db = createMockDb()
    await replaceYazioWaterEntry("2026-08-10", 1400)

    expect(db.runAsync).toHaveBeenCalledTimes(1)
    const [sql, id, date, amountMl, createdAt] = db.runAsync.mock.calls[0]
    expect(sql).toContain("ON CONFLICT(date) WHERE source = 'yazio'")
    expect(sql).toContain("DO UPDATE SET amount_ml = excluded.amount_ml")
    expect(typeof id).toBe("string")
    expect(date).toBe("2026-08-10")
    expect(amountMl).toBe(1400)
    expect(typeof createdAt).toBe("string")
  })

  it("replaceYazioWaterEntry clears the imported row for a zero total", async () => {
    const db = createMockDb()
    await replaceYazioWaterEntry("2026-08-10", 0)

    expect(db.runAsync).toHaveBeenCalledTimes(1)
    expect(db.runAsync.mock.calls[0][0]).toContain("DELETE FROM water_log")
    expect(db.runAsync.mock.calls[0][1]).toBe("2026-08-10")
  })

  it("deleteWaterEntry only removes local pours", async () => {
    const db = createMockDb()
    await deleteWaterEntry("pour-1")
    expect(db.runAsync).toHaveBeenCalledWith(
      "DELETE FROM water_log WHERE id = ? AND source = 'local'",
      "pour-1",
    )
  })

  it("exportWaterCsv writes one row per pour with its source and timestamp", async () => {
    const db = createMockDb()
    db.getAllAsync.mockResolvedValue([
      {
        id: "a",
        date: "2026-08-10",
        amount_ml: 250,
        source: "local",
        created_at: "2026-08-10T08:00:00.000Z",
      },
      {
        id: "b",
        date: "2026-08-10",
        amount_ml: 1200,
        source: "yazio",
        created_at: "2026-08-10T12:30:00.000Z",
      },
    ])
    const csv = await exportWaterCsv()
    expect(db.getAllAsync.mock.calls[0][0]).toContain("ORDER BY date ASC, created_at ASC")
    expect(csv).toBe(
      [
        "date,amount_ml,source,created_at",
        '"2026-08-10","250","local","2026-08-10T08:00:00.000Z"',
        '"2026-08-10","1200","yazio","2026-08-10T12:30:00.000Z"',
      ].join("\n"),
    )
  })
})
