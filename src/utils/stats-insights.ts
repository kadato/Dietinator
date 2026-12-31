import { shiftDateKey, toDateKey } from "@/utils/date"
import { roundTenth } from "@/utils/format"
import type { WeekComparison } from "@/utils/week-comparison"

/**
 * One-sentence plain-language summary of what changed week over week.
 * Avoids hover-only decoding and moral framing.
 */
export function buildWhatChangedSentence(comparison: WeekComparison): string {
  const { thisWeek, lastWeek, kcalDelta, waterDeltaMl, weightChangeKg } = {
    ...comparison,
    weightChangeKg: comparison.thisWeek.weightChangeKg,
  }
  const parts: string[] = []

  if (thisWeek.loggedDays === 0) {
    return "No meals logged in the past 7 days yet. Log one meal to start tracking trends."
  }

  parts.push(`Logged ${thisWeek.loggedDays} of 7 days`)

  if (kcalDelta !== null && Math.abs(kcalDelta) >= 25) {
    const dir = kcalDelta > 0 ? "up" : "down"
    parts.push(`average intake ${dir} ${Math.abs(Math.round(kcalDelta))} kcal vs last week`)
  } else if (thisWeek.avgKcal !== null && lastWeek.avgKcal !== null) {
    parts.push(`average intake steady near ${thisWeek.avgKcal.toLocaleString()} kcal`)
  }

  if (waterDeltaMl !== null && Math.abs(waterDeltaMl) >= 100) {
    const dir = waterDeltaMl > 0 ? "up" : "down"
    parts.push(`water ${dir} ${Math.abs(Math.round(waterDeltaMl))} ml/day`)
  }

  if (weightChangeKg !== null && Math.abs(weightChangeKg) >= 0.1) {
    const sign = weightChangeKg > 0 ? "+" : ""
    parts.push(`weight ${sign}${roundTenth(weightChangeKg)} kg across weigh-ins`)
  }

  return `${parts.join(", ")}.`
}

export type CalendarDayStatus = "logged" | "missed" | "skipped" | "future"

export type AdherenceCalendarCell = {
  date: string
  status: CalendarDayStatus
  kcal: number
  /** Accessible text glyph so status never relies on color alone (WCAG 1.4.1). */
  glyph: "●" | "○" | "–" | "·"
}

/**
 * Build a 12-week (84-day) adherence calendar ending on `todayKey`.
 * Missing days stay distinct from skipped days and never count as 0 kcal.
 */
export function buildAdherenceCalendar(
  history: { date: string; kcal: number }[],
  skippedDates: Iterable<string> = [],
  todayKey: string = toDateKey(),
  weeks = 12,
): AdherenceCalendarCell[] {
  const byDate = new Map<string, number>()
  for (const row of history) {
    if (row.date <= todayKey && row.kcal > 0) {
      byDate.set(row.date, row.kcal)
    }
  }
  const skipped = new Set(skippedDates)
  const totalDays = Math.max(1, weeks) * 7
  const cells: AdherenceCalendarCell[] = []
  for (let i = totalDays - 1; i >= 0; i--) {
    const date = shiftDateKey(todayKey, -i)
    if (date > todayKey) {
      cells.push({ date, status: "future", kcal: 0, glyph: "·" })
    } else if (byDate.has(date)) {
      cells.push({ date, status: "logged", kcal: byDate.get(date)!, glyph: "●" })
    } else if (skipped.has(date)) {
      cells.push({ date, status: "skipped", kcal: 0, glyph: "–" })
    } else {
      cells.push({ date, status: "missed", kcal: 0, glyph: "○" })
    }
  }
  return cells
}
