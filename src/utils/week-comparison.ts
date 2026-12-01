import { shiftDateKey } from "@/utils/date"

export type WeekWindow = {
  from: string
  to: string
}

export type WeekStats = {
  from: string
  to: string
  loggedDays: number
  /** Average calories across logged days only. */
  avgKcal: number | null
  /** Average daily water across days with a pour. */
  avgWaterMl: number | null
  /** Last weigh-in minus first weigh-in inside the week. */
  weightChangeKg: number | null
  /** How many weigh-ins the week holds. */
  weighIns: number
}

export type WeekComparison = {
  thisWeek: WeekStats
  lastWeek: WeekStats
  /** This week's average minus last week's, in kcal. */
  kcalDelta: number | null
  kcalDeltaPct: number | null
  waterDeltaMl: number | null
  /** This week's weigh-in change minus last week's. */
  weightChangeDeltaKg: number | null
}

/** The 7-day window ending on `todayKey`, or the same window one week earlier. */
export function weekWindow(todayKey: string, weeksAgo = 0): WeekWindow {
  const to = shiftDateKey(todayKey, -7 * weeksAgo)
  return { from: shiftDateKey(to, -6), to }
}

function roundTenth(value: number): number {
  return Math.round(value * 10) / 10
}

function average(values: number[]): number | null {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function delta(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null) return null
  return current - previous
}

export function summarizeWeek(
  window: WeekWindow,
  nutrition: { date: string; kcal: number }[],
  water: { date: string; ml: number }[],
  weights: { date: string; weight_kg: number }[],
): WeekStats {
  const inWindow = (date: string) => date >= window.from && date <= window.to

  const loggedDays = nutrition.filter((day) => inWindow(day.date) && day.kcal > 0)
  const waterDays = water.filter((day) => inWindow(day.date) && day.ml > 0)
  const weighIns = weights
    .filter((row) => inWindow(row.date) && row.weight_kg > 0)
    .sort((a, b) => a.date.localeCompare(b.date))

  const avgKcal = average(loggedDays.map((day) => day.kcal))
  const avgWaterMl = average(waterDays.map((day) => day.ml))
  const weightChangeKg =
    weighIns.length >= 2
      ? roundTenth(weighIns[weighIns.length - 1].weight_kg - weighIns[0].weight_kg)
      : null

  return {
    from: window.from,
    to: window.to,
    loggedDays: loggedDays.length,
    avgKcal: avgKcal === null ? null : Math.round(avgKcal),
    avgWaterMl: avgWaterMl === null ? null : Math.round(avgWaterMl),
    weightChangeKg,
    weighIns: weighIns.length,
  }
}

/** Compare the last 7 days with the 7 days before them. */
export function compareWeeks(
  todayKey: string,
  nutrition: { date: string; kcal: number }[],
  water: { date: string; ml: number }[],
  weights: { date: string; weight_kg: number }[],
): WeekComparison {
  const thisWeek = summarizeWeek(weekWindow(todayKey, 0), nutrition, water, weights)
  const lastWeek = summarizeWeek(weekWindow(todayKey, 1), nutrition, water, weights)

  const kcalDelta = delta(thisWeek.avgKcal, lastWeek.avgKcal)
  const kcalDeltaPct =
    kcalDelta !== null && lastWeek.avgKcal !== null && lastWeek.avgKcal > 0
      ? Math.round((kcalDelta / lastWeek.avgKcal) * 100)
      : null

  return {
    thisWeek,
    lastWeek,
    kcalDelta,
    kcalDeltaPct,
    waterDeltaMl: delta(thisWeek.avgWaterMl, lastWeek.avgWaterMl),
    weightChangeDeltaKg:
      thisWeek.weightChangeKg !== null && lastWeek.weightChangeKg !== null
        ? roundTenth(thisWeek.weightChangeKg - lastWeek.weightChangeKg)
        : null,
  }
}
