/**
 * Mifflin-St Jeor resting metabolic rate (RMR) and maintenance (TDEE)
 * starting estimator for onboarding and Settings. Non-medical rounded
 * starting estimate only.
 */

export type BiologicalSex = "female" | "male"

export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active"

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
}

export function estimateMifflinStJeorRmr(input: {
  weightKg: number
  heightCm: number
  ageYears: number
  sex: BiologicalSex
}): number | null {
  const { weightKg, heightCm, ageYears, sex } = input
  if (!(weightKg > 0) || !(heightCm > 0) || !(ageYears > 0)) return null
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears
  const rmr = sex === "male" ? base + 5 : base - 161
  return Number.isFinite(rmr) && rmr > 0 ? Math.round(rmr) : null
}

export function estimateMaintenanceTdee(input: {
  weightKg: number
  heightCm: number
  ageYears: number
  sex: BiologicalSex
  activityLevel: ActivityLevel
}): { rmrKcal: number; tdeeKcal: number; roundedTdeeKcal: number } | null {
  const rmrKcal = estimateMifflinStJeorRmr(input)
  if (rmrKcal === null) return null
  const multiplier = ACTIVITY_MULTIPLIERS[input.activityLevel]
  const tdeeKcal = Math.round(rmrKcal * multiplier)
  const roundedTdeeKcal = Math.round(tdeeKcal / 50) * 50
  return { rmrKcal, tdeeKcal, roundedTdeeKcal }
}
