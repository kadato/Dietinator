import { duplicateMeal } from "../meals"
import * as mealDb from "@/db/meals"
import * as foodCacheDb from "@/db/food-cache"
import type { Meal, MealItem } from "@/types"

jest.mock("@/db/meals", () => ({
  getMealById: jest.fn(),
  getMeals: jest.fn(),
  saveMeal: jest.fn(),
}))

jest.mock("@/db/food-cache", () => ({
  saveFoodToCache: jest.fn().mockResolvedValue(undefined),
}))

jest.mock("@/db/diary", () => ({}))

jest.mock("@/services/yazio/foods", () => ({
  getFoodRemote: jest.fn(),
}))

jest.mock("@/services/yazio/sync", () => ({
  syncEntryToYazio: jest.fn(),
}))

jest.mock("../agent-snapshot", () => ({
  schedulePushSnapshot: jest.fn(),
}))

jest.mock("@/utils/id", () => ({
  generateId: jest.fn(() => "dup-id"),
}))

const item = (overrides: Partial<MealItem> = {}): MealItem => ({
  product_id: "p1",
  name: "Banana",
  producer: "",
  amount: 100,
  base_unit: "g",
  nutrients: { kcal: 89, protein: 1, carbs: 23, fat: 0 },
  serving: { serving: "100 g", amount: 100, serving_quantity: 100 },
  ...overrides,
})

const meal = (overrides: Partial<Meal> = {}): Meal => ({
  id: "m1",
  name: "Breakfast",
  created_at: "2026-08-08T10:00:00.000Z",
  updated_at: "2026-08-08T10:00:00.000Z",
  last_used_at: null,
  items: [item()],
  ...overrides,
})

beforeEach(() => {
  jest.clearAllMocks()
  ;(mealDb.getMeals as jest.Mock).mockResolvedValue([])
  ;(mealDb.saveMeal as jest.Mock).mockResolvedValue(undefined)
  ;(foodCacheDb.saveFoodToCache as jest.Mock).mockResolvedValue(undefined)
})

describe("duplicateMeal", () => {
  it("copies the stored meal when no edits are passed", async () => {
    const stored = meal()
    ;(mealDb.getMealById as jest.Mock)
      .mockResolvedValueOnce(stored)
      .mockResolvedValueOnce({ ...stored, id: "dup-id", name: "Breakfast copy" })

    await duplicateMeal("m1")

    expect(mealDb.saveMeal).toHaveBeenCalledWith(
      expect.objectContaining({ id: "dup-id", name: "Breakfast copy", items: stored.items }),
    )
  })

  it("duplicates the current unsaved name and items", async () => {
    const stored = meal()
    const edited = [item({ amount: 250 })]
    ;(mealDb.getMealById as jest.Mock)
      .mockResolvedValueOnce(stored)
      .mockResolvedValueOnce({ ...stored, id: "dup-id", name: "Big breakfast copy", items: edited })

    await duplicateMeal("m1", { name: "Big breakfast", items: edited })

    expect(mealDb.saveMeal).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Big breakfast copy", items: edited }),
    )
  })

  it("numbers duplicates when the name is taken", async () => {
    const stored = meal()
    ;(mealDb.getMeals as jest.Mock).mockResolvedValue([
      stored,
      meal({ id: "m2", name: "Breakfast copy" }),
      meal({ id: "m3", name: "Breakfast copy 2" }),
    ])
    ;(mealDb.getMealById as jest.Mock)
      .mockResolvedValueOnce(stored)
      .mockResolvedValueOnce({ ...stored, id: "dup-id", name: "Breakfast copy 3" })

    await duplicateMeal("m1")

    expect(mealDb.saveMeal).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Breakfast copy 3" }),
    )
  })
})
