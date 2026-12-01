import { compareWeeks, summarizeWeek, weekWindow } from "../week-comparison"

describe("weekWindow", () => {
  it("returns the inclusive 7-day window ending today", () => {
    expect(weekWindow("2026-12-01")).toEqual({ from: "2026-11-25", to: "2026-12-01" })
  })

  it("steps back one week at a time", () => {
    expect(weekWindow("2026-12-01", 1)).toEqual({ from: "2026-11-18", to: "2026-11-24" })
  })
})

describe("summarizeWeek", () => {
  const window = weekWindow("2026-12-01")

  it("averages logged days and days with a pour", () => {
    const stats = summarizeWeek(
      window,
      [
        { date: "2026-11-25", kcal: 2000 },
        { date: "2026-11-26", kcal: 1800 },
        { date: "2026-11-27", kcal: 0 },
        { date: "2026-11-17", kcal: 9999 },
      ],
      [
        { date: "2026-11-25", ml: 250 },
        { date: "2026-11-26", ml: 250 },
        { date: "2026-11-27", ml: 0 },
      ],
      [
        { date: "2026-11-25", weight_kg: 80 },
        { date: "2026-12-01", weight_kg: 79 },
      ],
    )
    expect(stats.loggedDays).toBe(2)
    expect(stats.avgKcal).toBe(1900)
    expect(stats.avgWaterMl).toBe(250)
    expect(stats.weightChangeKg).toBe(-1)
    expect(stats.weighIns).toBe(2)
  })

  it("needs two weigh-ins for a change", () => {
    const stats = summarizeWeek(window, [], [], [{ date: "2026-11-25", weight_kg: 80 }])
    expect(stats.weightChangeKg).toBeNull()
    expect(stats.weighIns).toBe(1)
  })
})

describe("compareWeeks", () => {
  it("diffs this week against last week", () => {
    const comparison = compareWeeks(
      "2026-12-01",
      [
        { date: "2026-11-25", kcal: 2000 },
        { date: "2026-11-26", kcal: 1800 },
        { date: "2026-11-19", kcal: 1500 },
        { date: "2026-11-20", kcal: 1600 },
        { date: "2026-11-21", kcal: 1700 },
      ],
      [
        { date: "2026-11-25", ml: 250 },
        { date: "2026-11-26", ml: 250 },
        { date: "2026-11-19", ml: 500 },
      ],
      [
        { date: "2026-11-18", weight_kg: 81 },
        { date: "2026-11-24", weight_kg: 80.5 },
        { date: "2026-11-25", weight_kg: 80 },
        { date: "2026-12-01", weight_kg: 79 },
      ],
    )
    expect(comparison.thisWeek.avgKcal).toBe(1900)
    expect(comparison.lastWeek.avgKcal).toBe(1600)
    expect(comparison.kcalDelta).toBe(300)
    expect(comparison.kcalDeltaPct).toBe(19)
    expect(comparison.waterDeltaMl).toBe(-250)
    expect(comparison.thisWeek.weightChangeKg).toBe(-1)
    expect(comparison.lastWeek.weightChangeKg).toBe(-0.5)
    expect(comparison.weightChangeDeltaKg).toBe(-0.5)
  })

  it("returns null deltas without a previous week", () => {
    const comparison = compareWeeks("2026-12-01", [{ date: "2026-11-30", kcal: 1800 }], [], [])
    expect(comparison.kcalDelta).toBeNull()
    expect(comparison.kcalDeltaPct).toBeNull()
    expect(comparison.waterDeltaMl).toBeNull()
    expect(comparison.weightChangeDeltaKg).toBeNull()
  })
})
