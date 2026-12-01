import { estimateTargetWeightEta } from "../weight-goal"
import { shiftDateKey } from "@/utils/date"

const TODAY = "2026-12-01"

/** Weigh-ins every week for four weeks, ending today. */
function trend(weights: number[]): { date: string; weight_kg: number }[] {
  const lastOffset = (weights.length - 1) * 7
  return weights.map((weight, index) => ({
    date: shiftDateKey(TODAY, index * 7 - lastOffset),
    weight_kg: weight,
  }))
}

describe("estimateTargetWeightEta", () => {
  it("projects a steady loss toward a lower target", () => {
    const eta = estimateTargetWeightEta(trend([80, 79.5, 79, 78.5, 78]), 75, TODAY)
    expect(eta).not.toBeNull()
    expect(eta?.weeklyRateKg).toBe(-0.5)
    expect(eta?.daysRemaining).toBe(42)
    expect(eta?.targetDate).toBe("2027-01-12")
  })

  it("returns null when the trend moves away from the target", () => {
    expect(estimateTargetWeightEta(trend([78, 78.5, 79, 79.5, 80]), 75, TODAY)).toBeNull()
  })

  it("returns null for a flat weight", () => {
    expect(estimateTargetWeightEta(trend([78, 78, 78, 78, 78]), 75, TODAY)).toBeNull()
  })

  it("needs at least three weigh-ins", () => {
    expect(estimateTargetWeightEta(trend([80, 79.5]), 75, TODAY)).toBeNull()
  })

  it("ignores weigh-ins older than the lookback window", () => {
    const old = [
      { date: "2026-09-01", weight_kg: 90 },
      { date: "2026-09-08", weight_kg: 89 },
      { date: "2026-09-15", weight_kg: 88 },
    ]
    expect(estimateTargetWeightEta(old, 75, TODAY)).toBeNull()
  })
})
