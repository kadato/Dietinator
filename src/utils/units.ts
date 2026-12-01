import { formatNumber, joinAmountUnit } from "@/utils/format"

const KG_PER_LB = 0.45359237
const CM_PER_IN = 2.54
const ML_PER_FL_OZ = 29.5735295625

export function isImperial(units: string): boolean {
  return units === "imperial"
}

/** Convert a weight in kilograms to the number shown in the active unit system. */
export function weightFromKg(valueKg: number, units: string): number {
  return isImperial(units) ? valueKg / KG_PER_LB : valueKg
}

/** Convert a weight in the active unit system to kilograms (storage unit). */
export function weightToKg(value: number, units: string): number {
  return isImperial(units) ? value * KG_PER_LB : value
}

/** Format a weight given in kilograms using the active unit system. */
export function formatWeight(valueKg: number, units: string): string {
  return joinAmountUnit(formatNumber(weightFromKg(valueKg, units)), isImperial(units) ? "lb" : "kg")
}

/**
 * Parse a user-entered weight ("82.5", "82,5") in the active unit system.
 * Returns kilograms, or null when the text is not a valid positive weight.
 */
export function parseWeightInput(text: string, units: string): number | null {
  const normalized = text.trim().replace(",", ".")
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null
  const value = Number(normalized)
  if (!Number.isFinite(value) || value <= 0 || value > 2000) return null
  return weightToKg(value, units)
}

/** Convert a height in centimeters to the number shown in the active unit system. */
export function heightFromCm(valueCm: number, units: string): number {
  return isImperial(units) ? valueCm / CM_PER_IN : valueCm
}

/** Convert a height in the active unit system to centimeters (storage unit). */
export function heightToCm(value: number, units: string): number {
  return isImperial(units) ? value * CM_PER_IN : value
}

/** Convert a water amount in milliliters to the number shown in the active unit system. */
export function waterFromMl(valueMl: number, units: string): number {
  return isImperial(units) ? valueMl / ML_PER_FL_OZ : valueMl
}

/** Convert a water amount in the active unit system to milliliters (storage unit). */
export function waterToMl(value: number, units: string): number {
  return isImperial(units) ? value * ML_PER_FL_OZ : value
}

/**
 * Format a water amount given in milliliters. Metric uses milliliters below
 * one liter and liters above, so a 250 ml pour and a 1.5 L day read the same
 * way everywhere. Imperial always uses fluid ounces.
 */
export function formatWaterAmount(ml: number, units: string): string {
  if (isImperial(units)) {
    return joinAmountUnit(formatNumber(waterFromMl(ml, units)), "fl oz")
  }
  if (Math.abs(ml) < 1000) {
    return joinAmountUnit(formatNumber(ml, 0), "ml")
  }
  return joinAmountUnit(formatNumber(ml / 1000), "L")
}
