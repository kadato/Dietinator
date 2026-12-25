import { parseDateKey } from "@/utils/date"

export type CalendarMonth = { year: number; month: number }

export function viewForDateKey(dateKey: string): CalendarMonth {
  const d = parseDateKey(dateKey)
  return { year: d.getFullYear(), month: d.getMonth() }
}

export const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const

export const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const

export function monthGrid(year: number, month: number): (number | null)[] {
  const firstDay = new Date(year, month, 1)
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const lead = (firstDay.getDay() + 6) % 7
  const cells: (number | null)[] = Array.from({ length: lead }, () => null)
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(day)
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

export function monthLabel({ year, month }: CalendarMonth): string {
  return `${MONTHS_LONG[month]} ${year}`
}

export function shiftMonthView(view: CalendarMonth, delta: number): CalendarMonth {
  const d = new Date(view.year, view.month + delta, 1)
  return { year: d.getFullYear(), month: d.getMonth() }
}
