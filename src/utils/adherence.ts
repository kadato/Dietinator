import { shiftDateKey, toDateKey } from "@/utils/date"

export type DailyTotal = { date: string; kcal: number }

export type AdherenceSummary = {
  /** Days with at least one diary entry in the range. */
  loggedDays: number
  /** Logged days that stayed at or under the calorie goal. */
  onTargetDays: number
  /** Logged days that went over the calorie goal. */
  overGoalDays: number
  /** Share of logged days on target (0-100); null without logged days or a goal. */
  onTargetPct: number | null
}

/**
 * Calorie adherence over a history of daily totals: how often the user stayed
 * at or under their goal. Days without any logged entry are simply not part
 * of the sample.
 */
export function computeAdherence(history: DailyTotal[], goal: number): AdherenceSummary {
  const loggedDays = history.filter((day) => day.kcal > 0).length
  if (loggedDays === 0 || goal <= 0) {
    return { loggedDays, onTargetDays: 0, overGoalDays: 0, onTargetPct: null }
  }
  const onTargetDays = history.filter((day) => day.kcal > 0 && day.kcal <= goal).length
  return {
    loggedDays,
    onTargetDays,
    overGoalDays: loggedDays - onTargetDays,
    onTargetPct: Math.round((onTargetDays / loggedDays) * 100),
  }
}

/**
 * Consecutive days with a logged entry, counted backwards from today, given
 * the dates that already have intake. A day without any entry breaks the
 * streak; an unlogged today still counts the run that ends yesterday (the
 * streak is not dead until today is over).
 */
export function computeLogStreakFromDates(
  loggedDates: Iterable<string>,
  todayKey: string = toDateKey(),
): number {
  const logged = new Set(loggedDates)
  if (logged.size === 0) return 0

  let cursor = logged.has(todayKey) ? todayKey : shiftDateKey(todayKey, -1)
  let streak = 0
  while (logged.has(cursor)) {
    streak += 1
    cursor = shiftDateKey(cursor, -1)
  }
  return streak
}

/**
 * Longest consecutive logging run across all recorded dates (up to today).
 * Used to give broken streaks a soft landing with a personal-best anchor.
 */
export function computePersonalBestStreak(
  loggedDates: Iterable<string>,
  todayKey: string = toDateKey(),
): number {
  const sorted = Array.from(new Set(loggedDates))
    .filter((d) => d <= todayKey)
    .sort()
  if (sorted.length === 0) return 0
  let best = 1
  let run = 1
  for (let i = 1; i < sorted.length; i++) {
    if (shiftDateKey(sorted[i - 1], 1) === sorted[i]) {
      run += 1
      if (run > best) best = run
    } else {
      run = 1
    }
  }
  return best
}

/**
 * Returns recent dates (excluding today) inside the past `lookbackDays` that
 * have no logged entry and are not marked skipped.
 */
export function getMissingRecentDays(
  loggedDates: Iterable<string>,
  skippedDates: Iterable<string> = [],
  todayKey: string = toDateKey(),
  lookbackDays = 3,
): string[] {
  const logged = new Set(loggedDates)
  const skipped = new Set(skippedDates)
  const missing: string[] = []
  for (let offset = 1; offset <= lookbackDays; offset++) {
    const key = shiftDateKey(todayKey, -offset)
    if (!logged.has(key) && !skipped.has(key)) {
      missing.push(key)
    }
  }
  return missing
}
