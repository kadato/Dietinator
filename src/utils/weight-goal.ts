import { parseDateKey, shiftDateKey, toDateKey } from "@/utils/date"

export type WeightEta = {
  /** Least-squares rate in kilograms per week. */
  weeklyRateKg: number
  /** Whole days from the latest weigh-in to the projected target date. */
  daysRemaining: number
  /** Projected target date as a `YYYY-MM-DD` key. */
  targetDate: string
}

const DAY_MS = 86_400_000

function daysBetween(fromDateKey: string, toDateKeyValue: string): number {
  return Math.round(
    (parseDateKey(toDateKeyValue).getTime() - parseDateKey(fromDateKey).getTime()) / DAY_MS,
  )
}

/**
 * Project when the target weight will be reached from the recent weigh-in
 * trend. Uses an ordinary least-squares line, so one noisy morning does not
 * swing the estimate. Returns null without enough data, without a real trend,
 * or when the trend moves away from the target.
 */
export function estimateTargetWeightEta(
  entries: { date: string; weight_kg: number }[],
  targetKg: number,
  todayKey: string = toDateKey(),
  options?: {
    /** Lookback for the trend, in days. */
    windowDays?: number
    /** Minimum weigh-ins before projecting. */
    minEntries?: number
    /** Give up beyond this horizon instead of showing a decade. */
    maxDays?: number
  },
): WeightEta | null {
  const windowDays = options?.windowDays ?? 42
  const minEntries = options?.minEntries ?? 3
  const maxDays = options?.maxDays ?? 730
  if (targetKg <= 0) return null

  const from = shiftDateKey(todayKey, -(windowDays - 1))
  const points = entries
    .filter((entry) => entry.date >= from && entry.date <= todayKey && entry.weight_kg > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
  if (points.length < minEntries) return null

  const firstDate = points[0].date
  const lastDate = points[points.length - 1].date
  const spanDays = daysBetween(firstDate, lastDate)
  if (spanDays < 7) return null

  const xs = points.map((point) => daysBetween(firstDate, point.date))
  const ys = points.map((point) => point.weight_kg)
  const meanX = xs.reduce((sum, x) => sum + x, 0) / xs.length
  const meanY = ys.reduce((sum, y) => sum + y, 0) / ys.length
  const numerator = xs.reduce((sum, x, index) => sum + (x - meanX) * (ys[index] - meanY), 0)
  const denominator = xs.reduce((sum, x) => sum + (x - meanX) ** 2, 0)
  if (denominator <= 0) return null

  const slope = numerator / denominator
  // A few grams per day is measurement noise, not a trend worth projecting.
  if (!Number.isFinite(slope) || Math.abs(slope) < 0.005) return null

  // Project from the fitted line at the last weigh-in, not the raw reading,
  // so the estimate starts where the trend is.
  const fittedLast = meanY + slope * (daysBetween(firstDate, lastDate) - meanX)
  const remaining = targetKg - fittedLast
  if (remaining === 0) return null
  if (Math.sign(remaining) !== Math.sign(slope)) return null

  const daysRemaining = Math.round(remaining / slope)
  if (daysRemaining <= 0 || daysRemaining > maxDays) return null

  return {
    weeklyRateKg: Math.round(slope * 7 * 10) / 10,
    daysRemaining,
    targetDate: shiftDateKey(lastDate, daysRemaining),
  }
}
