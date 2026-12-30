/**
 * Non-medical calorie and weight-goal guardrails, neutral budget framing,
 * meals-only display view, and quiet low-intake check-in logic.
 *
 * All cutoffs are deliberately conservative unisex defaults because the app
 * does not collect age or sex. They are not medical advice.
 */

export const MIN_CALORIE_GOAL = 1200
export const CONFIRM_CALORIE_GOAL = 1500
export const MAX_SAFE_DEFICIT_KCAL = 1000
export const MIN_HEALTHY_BMI = 18.5
export const LOW_INTAKE_CHECKIN_DAYS = 3

export type GoalSeverity = "info" | "warn"

export type GoalMessage = {
  code:
    | "below_floor"
    | "low_confirm"
    | "target_bmi_low"
    | "current_bmi_low"
    | "large_deficit"
    | "invalid"
  severity: GoalSeverity
  title: string
  body: string
}

export type GoalProfile = {
  heightCm?: number
  currentWeightKg?: number
  targetWeightKg?: number
  estimatedMaintenanceKcal?: number
}

export type GoalEvaluation = {
  /** Always false: the user can save any positive goal they choose. */
  blocked: boolean
  /** Always false: warnings are advisory only, never a save gate. */
  requiresConfirmation: boolean
  messages: GoalMessage[]
}

export function computeBmi(weightKg: number, heightCm: number): number | null {
  if (!(weightKg > 0) || !(heightCm > 0)) return null
  const heightM = heightCm / 100
  const bmi = weightKg / (heightM * heightM)
  return Number.isFinite(bmi) ? Math.round(bmi * 10) / 10 : null
}

/**
 * Evaluate a calorie goal and optional weight target for advisory notes.
 * Never blocks saving — the user is always in control of their own goals.
 */
export function evaluateGoal(calorieGoal: number, profile: GoalProfile = {}): GoalEvaluation {
  const messages: GoalMessage[] = []

  if (!Number.isFinite(calorieGoal) || calorieGoal <= 0) {
    return {
      blocked: false,
      requiresConfirmation: false,
      messages: [
        {
          code: "invalid",
          severity: "warn",
          title: "Enter a calorie goal",
          body: "Set a positive daily calorie target to enable budget tracking.",
        },
      ],
    }
  }

  if (calorieGoal < MIN_CALORIE_GOAL) {
    messages.push({
      code: "below_floor",
      severity: "warn",
      title: `Goal is below ${MIN_CALORIE_GOAL.toLocaleString()} kcal`,
      body: `Public guidance commonly uses ${MIN_CALORIE_GOAL.toLocaleString()} kcal or more. Consider checking with a clinician or dietitian if you plan to sustain this target.`,
    })
  } else if (calorieGoal < CONFIRM_CALORIE_GOAL) {
    messages.push({
      code: "low_confirm",
      severity: "info",
      title: "Low calorie target",
      body: `Public guidance commonly uses ${MIN_CALORIE_GOAL.toLocaleString()} kcal or more, and many people use ${CONFIRM_CALORIE_GOAL.toLocaleString()} kcal or more.`,
    })
  }

  if (
    profile.estimatedMaintenanceKcal &&
    profile.estimatedMaintenanceKcal > 0 &&
    profile.estimatedMaintenanceKcal - calorieGoal > MAX_SAFE_DEFICIT_KCAL
  ) {
    const deficit = Math.round(profile.estimatedMaintenanceKcal - calorieGoal)
    messages.push({
      code: "large_deficit",
      severity: "warn",
      title: "Large daily deficit",
      body: `This target is about ${deficit.toLocaleString()} kcal/day below your estimated maintenance. A smaller deficit is usually easier to sustain.`,
    })
  }

  if (profile.heightCm && profile.heightCm > 0) {
    if (profile.targetWeightKg && profile.targetWeightKg > 0) {
      const targetBmi = computeBmi(profile.targetWeightKg, profile.heightCm)
      if (targetBmi !== null && targetBmi < MIN_HEALTHY_BMI) {
        messages.push({
          code: "target_bmi_low",
          severity: "warn",
          title: `Target weight is below BMI ${MIN_HEALTHY_BMI}`,
          body: `At ${Math.round(profile.heightCm)} cm, ${profile.targetWeightKg} kg is BMI ${targetBmi}. A target between ${MIN_HEALTHY_BMI} and 24.9 is usually the range unless a clinician advises otherwise.`,
        })
      }
    }
    if (profile.currentWeightKg && profile.currentWeightKg > 0) {
      const currentBmi = computeBmi(profile.currentWeightKg, profile.heightCm)
      if (currentBmi !== null && currentBmi < MIN_HEALTHY_BMI) {
        messages.push({
          code: "current_bmi_low",
          severity: "warn",
          title: `Current weight is below BMI ${MIN_HEALTHY_BMI}`,
          body: `At ${Math.round(profile.heightCm)} cm, ${profile.currentWeightKg} kg is BMI ${currentBmi}. Consider maintenance or clinician guidance rather than a deficit.`,
        })
      }
    }
  }

  return { blocked: false, requiresConfirmation: false, messages }
}

export type BudgetStatus = "left" | "met" | "over" | "no_goal"
export type BudgetTone = "neutral" | "positive" | "warning"

export type BudgetClassification = {
  status: BudgetStatus
  /** Never "danger" — over-goal uses neutral warning framing. */
  tone: BudgetTone
  deltaKcal: number
  headline: string
  note: string | null
}

/**
 * Neutral budget classification. Going over budget by 1 kcal or 200 kcal uses
 * tone "warning" (never red danger) and reassuring, non-moral copy.
 */
export function classifyBudget(eaten: number, goal: number): BudgetClassification {
  const safeEaten = Math.max(0, Math.round(eaten))
  const safeGoal = Math.max(0, Math.round(goal))
  if (safeGoal <= 0) {
    return {
      status: "no_goal",
      tone: "neutral",
      deltaKcal: 0,
      headline: `${safeEaten.toLocaleString()} kcal logged`,
      note: null,
    }
  }
  const diff = safeGoal - safeEaten
  if (diff > 0) {
    return {
      status: "left",
      tone: "neutral",
      deltaKcal: diff,
      headline: `${diff.toLocaleString()} kcal left`,
      note: null,
    }
  }
  if (diff === 0) {
    return {
      status: "met",
      tone: "positive",
      deltaKcal: 0,
      headline: "Target reached",
      note: null,
    }
  }
  const over = Math.abs(diff)
  return {
    status: "over",
    tone: "warning",
    deltaKcal: over,
    headline: `Over by ${over.toLocaleString()} kcal`,
    note: "One day is one data point. Logging still counts.",
  }
}

export type MacroStatus = "left" | "met" | "over" | "no_goal"

/**
 * Classify a macro row. Protein is treated as a floor (going over is "met",
 * never a warning or danger). Carbs and fat use warning tone when over.
 */
export function classifyMacro(
  label: "Protein" | "Carbs" | "Fat",
  value: number,
  goal: number,
): { status: MacroStatus; tone: BudgetTone; badge: string } {
  const v = Math.max(0, Math.round(value))
  const g = Math.max(0, Math.round(goal))
  if (g <= 0) {
    return { status: "no_goal", tone: "neutral", badge: `${v}g` }
  }
  if (v < g) {
    return { status: "left", tone: "neutral", badge: `${g - v}g left` }
  }
  if (label === "Protein") {
    return { status: "met", tone: "positive", badge: v === g ? "Goal met" : `+${v - g}g · met` }
  }
  if (v === g) {
    return { status: "met", tone: "positive", badge: "Goal met" }
  }
  return { status: "over", tone: "warning", badge: `+${v - g}g over` }
}

/**
 * Meals-only view for users who hide calorie numbers.
 */
export function numberModeView(
  mealsOnly: boolean,
  loggedMeals: string[],
  totalSlots = 4,
): { hidden: boolean; summary: string } {
  if (!mealsOnly) return { hidden: false, summary: "" }
  if (loggedMeals.length === 0) {
    return { hidden: true, summary: `0 of ${totalSlots} meals logged` }
  }
  const names = loggedMeals.map((m) => m.toLowerCase()).join(", ")
  return {
    hidden: true,
    summary: `${loggedMeals.length} of ${totalSlots} meals logged: ${names}`,
  }
}

export type DailyIntakeSample = {
  date: string
  kcal: number
}

/**
 * Fires one quiet, dismissible check-in when the last 3 *logged* days
 * (kcal > 0) average under 1,200 kcal. Blank days are ignored and never
 * counted as zero.
 */
export function shouldOfferLowIntakeCheckIn(
  days: DailyIntakeSample[],
  dismissed: boolean,
  todayKey?: string,
): boolean {
  if (dismissed) return false
  const logged = days
    .filter((d) => d.kcal > 0 && (!todayKey || d.date <= todayKey))
    .sort((a, b) => b.date.localeCompare(a.date))
  if (logged.length < LOW_INTAKE_CHECKIN_DAYS) return false
  const recent = logged.slice(0, LOW_INTAKE_CHECKIN_DAYS)
  const avg = recent.reduce((sum, d) => sum + d.kcal, 0) / recent.length
  return avg < MIN_CALORIE_GOAL
}
