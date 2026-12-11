import {
  importDiaryFromYazio,
  isLocalOnlyEntry,
  subscribeToSyncQueue,
  syncEntryToYazio,
  syncPendingEntries,
} from "../sync"
import * as diaryDb from "@/db/diary"
import * as foodCacheDb from "@/db/food-cache"
import * as waterDb from "@/db/water"
import { getDatabase } from "@/db/database"
import { getSettings } from "@/db/settings"
import { ensureYazioClient, getYazioEnergyUnit } from "../client"
import { getFoodRemote } from "../foods"

const mockWithTransaction = jest.fn(async (fn: () => Promise<void>) => fn())

jest.mock("@/db/database", () => ({
  getDatabase: jest.fn(async () => ({
    withTransactionAsync: mockWithTransaction,
  })),
}))

jest.mock("@/db/diary", () => ({
  reserveYazioItemId: jest.fn().mockResolvedValue(undefined),
  markDiaryEntrySynced: jest.fn().mockResolvedValue(undefined),
  markDiaryEntryUnsynced: jest.fn().mockResolvedValue(undefined),
  getUnsyncedEntries: jest.fn().mockResolvedValue([]),
  getYazioItemIdsForDate: jest.fn().mockResolvedValue(new Set()),
  getDeletedYazioItemIds: jest.fn().mockResolvedValue(new Set()),
  filterDeletedYazioItemIds: jest.fn().mockResolvedValue(new Set()),
  isDeletedYazioItemId: jest.fn().mockResolvedValue(false),
  addDiaryEntry: jest.fn().mockResolvedValue(undefined),
}))

jest.mock("@/db/food-cache", () => ({
  saveFoodToCache: jest.fn().mockResolvedValue(undefined),
  touchFoodUsed: jest.fn().mockResolvedValue(undefined),
}))

jest.mock("@/db/water", () => ({
  replaceYazioWaterEntry: jest.fn().mockResolvedValue(undefined),
}))

jest.mock("@/db/settings", () => ({
  getSettings: jest.fn(),
}))

jest.mock("../client", () => ({
  ensureYazioClient: jest.fn(),
  getYazioEnergyUnit: jest.fn().mockResolvedValue("kcal"),
  getYazioProfile: jest.fn().mockResolvedValue(null),
}))

jest.mock("../foods", () => ({
  getFoodRemote: jest.fn(),
}))

jest.mock("@/utils/retry", () => {
  const actual = jest.requireActual("@/utils/retry")
  // Retry once, with no backoff delay, so transient-failure tests stay fast.
  // The real policy (attempts, delays, retriable statuses) is covered in
  // src/utils/__tests__/retry.test.ts.
  const withRetry = jest.fn(async (fn: () => Promise<unknown>) => {
    try {
      return await fn()
    } catch {
      return fn()
    }
  })
  return { ...actual, withRetry }
})

const mockSettings = getSettings as jest.Mock
const mockEnsure = ensureYazioClient as jest.Mock
const mockEnergyUnit = getYazioEnergyUnit as jest.Mock
const mockFood = getFoodRemote as jest.Mock

const entry = (overrides = {}) => ({
  id: "e1",
  date: "2026-08-08",
  meal_type: "lunch",
  food_id: "p1",
  food_name: "Banana",
  amount: 100,
  unit: "g",
  kcal: 89,
  protein: 1,
  carbs: 23,
  fat: 0,
  created_at: "2026-08-08T10:00:00.000Z",
  yazio_synced: 0,
  yazio_item_id: null,
  ...overrides,
})

const food = {
  product_id: "p1",
  name: "Banana",
  producer: "",
  nutrients: { kcal: 89, protein: 1, carbs: 23, fat: 0 },
  serving: { serving: "100 g", amount: 100, serving_quantity: 100 },
  base_unit: "g",
  is_verified: true,
}

describe("isLocalOnlyEntry", () => {
  it("marks imported simple and recipe rows as local only", () => {
    expect(isLocalOnlyEntry({ food_id: null, yazio_item_id: "y1" })).toBe(true)
    expect(isLocalOnlyEntry({ food_id: "p1", yazio_item_id: "y1" })).toBe(false)
    expect(isLocalOnlyEntry({ food_id: null, yazio_item_id: null })).toBe(false)
  })
})

describe("syncEntryToYazio", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockSettings.mockResolvedValue({ yazio_sync_enabled: 1 })
    mockFood.mockResolvedValue(food)
  })

  it("pushes with the same id and never deletes before push", async () => {
    const remove = jest.fn()
    const add = jest.fn().mockResolvedValue(undefined)
    mockEnsure.mockResolvedValue({ user: { addConsumedItem: add, removeConsumedItem: remove } })
    const ok = await syncEntryToYazio(entry({ yazio_synced: 1, yazio_item_id: "y1" }) as never)
    expect(ok).toBe(true)
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ id: "y1" }))
    expect(remove).not.toHaveBeenCalled()
    expect(diaryDb.markDiaryEntrySynced).toHaveBeenCalledWith("e1", "y1")
  })

  it("marks the row unsynced when the push fails", async () => {
    mockEnsure.mockResolvedValue({
      user: {
        addConsumedItem: jest.fn().mockRejectedValue(new Error("offline")),
        removeConsumedItem: jest.fn(),
      },
    })
    const ok = await syncEntryToYazio(entry() as never)
    expect(ok).toBe(false)
    expect(diaryDb.markDiaryEntryUnsynced).toHaveBeenCalledWith("e1")
  })

  it("skips when sync is disabled or no product", async () => {
    mockSettings.mockResolvedValue({ yazio_sync_enabled: 0 })
    await expect(syncEntryToYazio(entry() as never)).resolves.toBe(false)
    mockSettings.mockResolvedValue({ yazio_sync_enabled: 1 })
    await expect(syncEntryToYazio(entry({ food_id: null }) as never)).resolves.toBe(false)
  })
})

describe("syncPendingEntries", () => {
  it("returns 0 when sync is disabled", async () => {
    mockSettings.mockResolvedValue({ yazio_sync_enabled: 0 })
    await expect(syncPendingEntries()).resolves.toBe(0)
  })
})

describe("importDiaryFromYazio water", () => {
  it("replaces the YAZIO water total for the imported date", async () => {
    const summary = {
      meals: {
        breakfast: { energy_goal: 500 },
        lunch: { energy_goal: 600 },
        dinner: { energy_goal: 600 },
        snack: { energy_goal: 300 },
      },
      steps: 0,
      water_intake: 1200,
      goals: { water: 2500 },
      user: { current_weight: null },
    }
    mockEnsure.mockResolvedValue({
      user: {
        getDailySummary: jest.fn().mockResolvedValue(summary),
        getConsumedItems: jest.fn().mockResolvedValue({
          products: [],
          simple_products: [],
          recipe_portions: [],
        }),
      },
    })

    await importDiaryFromYazio("2026-08-10", { force: true })

    expect(waterDb.replaceYazioWaterEntry).toHaveBeenCalledWith("2026-08-10", 1200)
    expect(getDatabase).toHaveBeenCalled()
    expect(mockWithTransaction).toHaveBeenCalledTimes(1)
  })

  it("batches tombstone checks and commits diary and cache writes in one transaction", async () => {
    jest.clearAllMocks()
    const summary = {
      meals: {
        breakfast: { energy_goal: 500 },
        lunch: { energy_goal: 600 },
        dinner: { energy_goal: 600 },
        snack: { energy_goal: 300 },
      },
      steps: 0,
      water_intake: 500,
      goals: { water: 2500 },
      user: { current_weight: null },
    }
    mockFood.mockResolvedValue(food)
    ;(diaryDb.filterDeletedYazioItemIds as jest.Mock).mockResolvedValueOnce(new Set(["y-deleted"]))
    mockEnsure.mockResolvedValue({
      user: {
        getDailySummary: jest.fn().mockResolvedValue(summary),
        getConsumedItems: jest.fn().mockResolvedValue({
          products: [
            {
              id: "y-keep",
              date: "2026-08-10",
              product_id: "p1",
              amount: 100,
              serving: "100 g",
              serving_quantity: 100,
              daytime: "lunch",
            },
            {
              id: "y-deleted",
              date: "2026-08-10",
              product_id: "p1",
              amount: 50,
              serving: "100 g",
              serving_quantity: 100,
              daytime: "snack",
            },
          ],
          simple_products: [
            {
              id: "y-simple",
              date: "2026-08-10",
              daytime: "breakfast",
              name: "Coffee",
              nutrients: { "energy.energy": 10 },
            },
          ],
          recipe_portions: [],
        }),
      },
    })

    const res = await importDiaryFromYazio("2026-08-10", { force: true })

    expect(res.imported).toBe(2)
    expect(res.skipped).toBe(1)
    expect(diaryDb.filterDeletedYazioItemIds).toHaveBeenCalledTimes(1)
    expect(diaryDb.filterDeletedYazioItemIds).toHaveBeenCalledWith([
      "y-keep",
      "y-deleted",
      "y-simple",
    ])
    expect(mockWithTransaction).toHaveBeenCalledTimes(1)
    expect(diaryDb.addDiaryEntry).toHaveBeenCalledTimes(2)
    expect(foodCacheDb.saveFoodToCache).toHaveBeenCalledTimes(1)
  })

  it("warms the profile before the consumed-items call and retries a transient failure", async () => {
    jest.clearAllMocks()
    mockEnergyUnit.mockResolvedValue("kcal")
    const summary = {
      meals: {
        breakfast: { energy_goal: 500 },
        lunch: { energy_goal: 600 },
        dinner: { energy_goal: 600 },
        snack: { energy_goal: 300 },
      },
      steps: 0,
      water_intake: 0,
      goals: { water: 2500 },
      user: { current_weight: null },
    }
    const getConsumedItems = jest
      .fn()
      .mockRejectedValueOnce(new Error("Network request failed"))
      .mockResolvedValue({
        products: [],
        simple_products: [],
        recipe_portions: [],
      })
    mockEnsure.mockResolvedValue({
      user: {
        getDailySummary: jest.fn().mockResolvedValue(summary),
        getConsumedItems,
      },
    })

    const res = await importDiaryFromYazio("2026-08-11", { force: true })

    expect(res.error).toBeUndefined()
    expect(getConsumedItems).toHaveBeenCalledTimes(2)
    // The profile warm-up (which refreshes an expired token) must finish
    // before the daily and consumed calls start, so they cannot race it.
    expect(mockEnergyUnit.mock.invocationCallOrder[0]).toBeLessThan(
      getConsumedItems.mock.invocationCallOrder[0],
    )
  })
})

describe("subscribeToSyncQueue", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockSettings.mockResolvedValue({ yazio_sync_enabled: 1 })
    mockFood.mockResolvedValue(food)
    mockEnsure.mockResolvedValue({
      user: { addConsumedItem: jest.fn().mockResolvedValue(undefined) },
    })
  })

  it("notifies listeners when a push finishes and stops after unsubscribe", async () => {
    const listener = jest.fn()
    const unsubscribe = subscribeToSyncQueue(listener)

    await syncEntryToYazio(entry() as never)
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    await syncEntryToYazio(entry({ id: "e2" }) as never)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it("notifies listeners when a push fails", async () => {
    mockEnsure.mockResolvedValue({
      user: { addConsumedItem: jest.fn().mockRejectedValue(new Error("offline")) },
    })
    const listener = jest.fn()
    const unsubscribe = subscribeToSyncQueue(listener)

    await syncEntryToYazio(entry() as never)
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it("coalesces a batch into one notification", async () => {
    ;(diaryDb.getUnsyncedEntries as jest.Mock).mockResolvedValue([
      entry({ id: "e1" }),
      entry({ id: "e2" }),
    ])
    const listener = jest.fn()
    const unsubscribe = subscribeToSyncQueue(listener)

    await expect(syncPendingEntries()).resolves.toBe(2)
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })
})
