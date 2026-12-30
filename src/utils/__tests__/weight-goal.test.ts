import {
  classifyDailyFluctuation,
  computeEwmaWeightTrend,
  estimateTargetWeightEta,
  evaluateTargetWeightEta,
} from "../weight-goal"
import { shiftDateKey } from "@/utils/date"

const TODAY = "2026-12-01"

/** Weigh-ins every week ending today. */
function trend(weights: number[], stepDays = 7): { date: string; weight_kg: number }[] {
  const lastOffset = (weights.length - 1) * stepDays
  return weights.map((weight, index) => ({
    date: shiftDateKey(TODAY, index * stepDays - lastOffset),
    weight_kg: weight,
  }))
}

describe("computeEwmaWeightTrend", () => {
  it("smooths noisy daily readings and is gap-aware", () => {
    const raw = [
      { date: "2026-11-01", weight_kg: 75.0 },
      { date: "2026-11-02", weight_kg: 76.0 },
      { date: "2026-11-12", weight_kg: 74.0 },
    ]
    const series = computeEwmaWeightTrend(raw, 0.1)
    expect(series).toHaveLength(3)
    expect(series[0].trend_kg).toBe(75)
    // One-day jump moves only 10% toward 76
    expect(series[1].trend_kg).toBeCloseTo(75.1, 2)
    // 10-day gap moves significantly more than 10% toward 74
    expect(series[2].trend_kg).toBeLessThan(74.6)
  })
})

describe("classifyDailyFluctuation", () => {
  it("marks readings within ±0.75% as normal daily fluctuation", () => {
    const res = classifyDailyFluctuation(75.4, 75.0)
    expect(res?.withinNormal).toBe(true)
    expect(res?.message).toContain("±0.75%")
  })

  it("flags larger swings with calm trend guidance", () => {
    const res = classifyDailyFluctuation(75.9, 75.0)
    expect(res?.withinNormal).toBe(false)
    expect(res?.message).toContain("Outside your usual daily fluctuation")
  })
})

describe("estimateTargetWeightEta", () => {
  it("projects a steady loss over 4+ weeks with 6+ weigh-ins", () => {
    const weights = [80.0, 79.6, 79.2, 78.8, 78.4, 78.0]
    const eta = estimateTargetWeightEta(trend(weights, 6), 75, TODAY)
    expect(eta).not.toBeNull()
    expect(eta?.weeklyRateKg).toBeLessThan(0)
    expect(eta?.daysRemaining).toBeGreaterThan(0)
    expect(eta?.label).toBe("If the last 4 weeks continue")
  })

  it("rejects week-one data under the strict gate", () => {
    const diag = evaluateTargetWeightEta(trend([80, 79.5, 79, 78.5], 2), 75, TODAY)
    expect(diag.eta).toBeNull()
    expect(diag.reason).toBe("Needs four weeks of weigh-ins.")
  })

  it("returns null when the trend moves away from the target", () => {
    const diag = evaluateTargetWeightEta(trend([78, 78.4, 78.8, 79.2, 79.6, 80.0], 6), 75, TODAY)
    expect(diag.eta).toBeNull()
    expect(diag.reason).toBe("Trend is moving away from target.")
  })

  it("returns null for a flat weight", () => {
    const diag = evaluateTargetWeightEta(trend([78, 78, 78, 78, 78, 78], 6), 75, TODAY)
    expect(diag.eta).toBeNull()
    expect(diag.reason).toBe("Trend is too flat to project.")
  })

  it("needs at least six weigh-ins by default", () => {
    expect(estimateTargetWeightEta(trend([80, 79.5, 79, 78.5, 78], 7), 75, TODAY)).toBeNull()
  })

  it("ignores stale weigh-ins older than 7 days", () => {
    const old = [
      { date: "2026-10-01", weight_kg: 80 },
      { date: "2026-10-08", weight_kg: 79.5 },
      { date: "2026-10-15", weight_kg: 79 },
      { date: "2026-10-22", weight_kg: 78.5 },
      { date: "2026-10-29", weight_kg: 78 },
      { date: "2026-11-05", weight_kg: 77.5 },
    ]
    const diag = evaluateTargetWeightEta(old, 75, TODAY)
    expect(diag.eta).toBeNull()
    expect(diag.reason).toBe("Log a recent weigh-in to refresh the trend.")
  })
})
