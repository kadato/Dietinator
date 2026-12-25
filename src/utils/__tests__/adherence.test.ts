import { computeAdherence, computeLogStreakFromDates } from "../adherence"

describe("computeAdherence", () => {
  const history = [
    { date: "2026-08-09", kcal: 1800 },
    { date: "2026-08-10", kcal: 2100 },
    { date: "2026-08-11", kcal: 1900 },
  ]

  it("counts logged, on-target and over-goal days", () => {
    const summary = computeAdherence(history, 2000)
    expect(summary).toEqual({
      loggedDays: 3,
      onTargetDays: 2,
      overGoalDays: 1,
      onTargetPct: 67,
    })
  })

  it("ignores zero-kcal days when sampling", () => {
    const summary = computeAdherence([...history, { date: "2026-08-12", kcal: 0 }], 2000)
    expect(summary.loggedDays).toBe(3)
  })

  it("returns null percentage without logged days or a goal", () => {
    expect(computeAdherence([], 2000).onTargetPct).toBeNull()
    expect(computeAdherence(history, 0).onTargetPct).toBeNull()
  })
})

describe("computeLogStreakFromDates", () => {
  it("counts consecutive logged dates ending today", () => {
    expect(
      computeLogStreakFromDates(["2026-08-09", "2026-08-10", "2026-08-11"], "2026-08-11"),
    ).toBe(3)
  })

  it("keeps yesterday's run when today is not logged yet", () => {
    expect(computeLogStreakFromDates(["2026-08-09", "2026-08-10"], "2026-08-11")).toBe(2)
  })

  it("breaks on a gap and returns 0 with no dates", () => {
    expect(
      computeLogStreakFromDates(["2026-08-08", "2026-08-10", "2026-08-11"], "2026-08-11"),
    ).toBe(2)
    expect(computeLogStreakFromDates([], "2026-08-11")).toBe(0)
  })
})
