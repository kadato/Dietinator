import {
  displayUnit,
  formatEntryAmount,
  formatListNutrientLine,
  formatNutrientsServingLabel,
  formatServingLabel,
  formatServingOption,
  formatUsageAmountLine,
  resolveServingOption,
  servingOptionKey,
  servingOptionsFor,
  withBaseServingOption,
} from "../food-display"
import type { FoodServing } from "@/types"

const serving = (overrides: Partial<FoodServing> = {}): FoodServing => ({
  serving: "100 g",
  amount: 100,
  serving_quantity: 100,
  ...overrides,
})

describe("formatServingOption", () => {
  it("renders plain unit labels without a parenthetical", () => {
    expect(formatServingOption(serving(), "g")).toBe("100g")
    expect(formatServingOption(serving({ serving: "ml", amount: 250 }), "ml")).toBe("250ml")
  })

  it("renders countable unit labels without a parenthetical", () => {
    expect(formatServingOption(serving({ serving: "stück", amount: 1 }), "stück")).toBe("1each")
  })

  it("appends the amount for named portions without one", () => {
    expect(formatServingOption(serving({ serving: "1 scoop", amount: 25 }), "g")).toBe(
      "1 scoop (25g)",
    )
  })

  it("does not double the amount when the name already carries it", () => {
    expect(formatServingOption(serving({ serving: "1 medium (118g)", amount: 118 }), "g")).toBe(
      "1 medium (118g)",
    )
    expect(
      formatServingOption(serving({ serving: "2 large eggs (120 g)", amount: 120 }), "g"),
    ).toBe("2 large eggs (120 g)")
    expect(formatServingOption(serving({ serving: "1 cup (240ml)", amount: 240 }), "ml")).toBe(
      "1 cup (240ml)",
    )
  })
})

describe("food display labels", () => {
  it("formats dotted serving keys", () => {
    expect(formatServingLabel("whole.regular")).toBe("Whole Regular")
    expect(formatServingLabel("")).toBe("")
  })

  it("maps countable units", () => {
    expect(displayUnit("stück")).toBe("each")
    expect(displayUnit("portion")).toBe("serving")
    expect(displayUnit("g")).toBe("g")
    expect(displayUnit("")).toBe("g")
  })

  it("labels nutrient amounts", () => {
    const food = {
      nutrients: { kcal: 89, protein: 1, carbs: 23, fat: 0 },
      serving: serving(),
      base_unit: "g",
    }
    expect(formatNutrientsServingLabel(food, 0)).toContain("per")
    expect(formatNutrientsServingLabel(food, 150)).toContain("150")
    expect(
      formatNutrientsServingLabel({ ...food, serving: serving({ serving: "100 g" }) }, 100),
    ).toBe("for 100g")
    expect(
      formatNutrientsServingLabel({ ...food, serving: serving({ serving: "whole.regular" }) }, 150),
    ).toContain("Whole Regular")
  })

  it("renders list and usage lines", () => {
    const food = {
      product_id: "p1",
      name: "Banana",
      producer: "Dole",
      nutrients: { kcal: 0.89, protein: 0.011, carbs: 0.228, fat: 0.003 },
      serving: serving({ serving: "100 g", amount: 100, serving_quantity: 100 }),
      base_unit: "g",
      is_verified: true,
    }
    expect(formatListNutrientLine(food)).toContain("kcal")
    expect(formatListNutrientLine({ ...food, producer: "" })).toContain("kcal")
    expect(formatUsageAmountLine(food, 120)).toContain("120")
  })

  it("handles countable piece units like eggs and portions", () => {
    expect(
      formatNutrientsServingLabel(
        {
          nutrients: { kcal: 78, protein: 6, carbs: 0, fat: 5 },
          serving: serving({ serving: "stück", amount: 1 }),
          base_unit: "stück",
        },
        2,
      ),
    ).toBe("for 2pcs")
    expect(
      formatNutrientsServingLabel(
        {
          nutrients: { kcal: 78, protein: 6, carbs: 0, fat: 5 },
          serving: serving({ serving: "piece", amount: 1 }),
          base_unit: "piece",
        },
        1,
      ),
    ).toBe("for 1pc")
    expect(
      formatNutrientsServingLabel(
        {
          nutrients: { kcal: 150, protein: 12, carbs: 1, fat: 10 },
          serving: serving({ serving: "1 medium egg (55g)", amount: 55 }),
          base_unit: "g",
        },
        110,
      ),
    ).toBe("for 110g (2 × 1 medium egg (55g))")
  })
})

describe("formatEntryAmount", () => {
  it("formats countable units directly without grams", () => {
    expect(formatEntryAmount({ amount: 2, unit: "piece" })).toBe("2pcs")
    expect(formatEntryAmount({ amount: 1, unit: "stück" })).toBe("1pc")
    expect(formatEntryAmount({ amount: 3, unit: "slice" })).toBe("3slices")
  })

  it("formats plain gram and ml amounts when no serving is attached", () => {
    expect(formatEntryAmount({ amount: 150, unit: "g" })).toBe("150g")
    expect(formatEntryAmount({ amount: 250, unit: "ml" })).toBe("250ml")
  })

  it("formats pieces with grams when entry has piece serving (e.g. eggs)", () => {
    expect(
      formatEntryAmount({
        amount: 110,
        unit: "g",
        food_name: "Egg",
        serving: serving({ serving: "1 piece", amount: 55 }),
      }),
    ).toBe("2pcs (110g)")
    expect(
      formatEntryAmount({
        amount: 55,
        unit: "g",
        food_name: "Medium egg",
        serving: serving({ serving: "1 medium egg (55g)", amount: 55 }),
      }),
    ).toBe("1pc (55g)")
    expect(
      formatEntryAmount({
        amount: 165,
        unit: "g",
        food_name: "Ei",
        serving: serving({ serving: "1 egg (55g)", amount: 55 }),
      }),
    ).toBe("3pcs (165g)")
  })

  it("resolves piece servings from servings array when default serving is 100g", () => {
    expect(
      formatEntryAmount({
        amount: 110,
        unit: "g",
        food_name: "Egg",
        serving: serving({ serving: "100 g", amount: 100 }),
        servings: [
          serving({ serving: "1 piece", amount: 55 }),
          serving({ serving: "100 g", amount: 100 }),
        ],
      }),
    ).toBe("2pcs (110g)")
  })

  it("formats bread slices and other countable portions cleanly", () => {
    expect(
      formatEntryAmount({
        amount: 60,
        unit: "g",
        food_name: "Toast bread",
        serving: serving({ serving: "1 slice (30g)", amount: 30 }),
      }),
    ).toBe("2slices (60g)")
    expect(
      formatEntryAmount({
        amount: 45,
        unit: "g",
        food_name: "Protein bar",
        serving: serving({ serving: "1 bar (45g)", amount: 45 }),
      }),
    ).toBe("1bar (45g)")
    expect(
      formatEntryAmount({
        amount: 150,
        unit: "g",
        food_name: "Greek yogurt 0%",
        serving: serving({ serving: "1 pot (150g)", amount: 150 }),
      }),
    ).toBe("1 pot (150g)")
    expect(
      formatEntryAmount({
        amount: 150,
        unit: "g",
        food_name: "Brown rice, cooked",
        serving: serving({ serving: "1 serving (150g)", amount: 150 }),
      }),
    ).toBe("1 serving (150g)")
  })
})

describe("withBaseServingOption", () => {
  it("appends 100 g when only named presets exist", () => {
    const named = [
      serving({ serving: "whole.regular", amount: 150, serving_quantity: 100 }),
      serving({ serving: "each", amount: 60, serving_quantity: 100 }),
    ]
    const result = withBaseServingOption(named, "g")
    expect(result).toHaveLength(3)
    expect(result[0]).toEqual(named[0])
    expect(result[2]).toEqual({ serving: "100 g", amount: 100, serving_quantity: 100 })
  })

  it("leaves lists that already contain the baseline untouched", () => {
    const withBase = [
      serving({ serving: "whole.regular", amount: 150, serving_quantity: 100 }),
      serving({ serving: "100 g", amount: 100, serving_quantity: 100 }),
    ]
    expect(withBaseServingOption(withBase, "g")).toBe(withBase)
  })

  it("ignores countable base units", () => {
    const countable = [serving({ serving: "each", amount: 1, serving_quantity: 1 })]
    expect(withBaseServingOption(countable, "stück")).toBe(countable)
  })
})

describe("servingOptionsFor", () => {
  it("adds the baseline and drops duplicate name and amount pairs", () => {
    const current = serving({ serving: "whole.regular", amount: 150, serving_quantity: 100 })
    const options = servingOptionsFor(
      [current, { ...current }, serving({ serving: "each", amount: 60, serving_quantity: 100 })],
      "g",
      current,
    )
    expect(options.map(servingOptionKey)).toEqual(["whole.regular-150", "each-60", "100 g-100"])
  })

  it("keeps a legacy current serving that is not in the list", () => {
    const current = serving({ serving: "1 medium", amount: 118, serving_quantity: 100 })
    const options = servingOptionsFor([], "g", current)
    expect(options.map(servingOptionKey)).toEqual(["1 medium-118", "100 g-100"])
  })
})

describe("resolveServingOption", () => {
  const nutrients = { kcal: 200, protein: 10, carbs: 20, fat: 5 }

  it("keeps the nutrient reference when a named portion is picked", () => {
    const resolved = resolveServingOption(
      nutrients,
      serving({ serving: "100 g", amount: 100, serving_quantity: 100 }),
      "g",
      serving({ serving: "whole.regular", amount: 150, serving_quantity: 150 }),
    )
    expect(resolved).toEqual({
      serving: "whole.regular",
      amount: 150,
      serving_quantity: 100,
    })
  })

  it("keeps a per-piece reference for countable units", () => {
    const resolved = resolveServingOption(
      { kcal: 70, protein: 6, carbs: 0, fat: 5 },
      serving({ serving: "each", amount: 1, serving_quantity: 1 }),
      "stück",
      serving({ serving: "each", amount: 1, serving_quantity: 1 }),
    )
    expect(resolved.serving_quantity).toBe(1)
  })
})
