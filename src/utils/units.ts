import { formatNumber } from "@/utils/format"

const KG_PER_LB = 0.45359237
const CM_PER_IN = 2.54
const ML_PER_FL_OZ = 29.5735295625

export function isImperial(units: string): boolean {
  return units === "imperial"
}

export function weightFromKg(valueKg: number, units: string): number {
  return isImperial(units) ? valueKg / KG_PER_LB : valueKg
}

export function weightToKg(value: number, units: string): number {
  return isImperial(units) ? value * KG_PER_LB : value
}

export function formatWeight(valueKg: number, units: string): string {
  return `${formatNumber(weightFromKg(valueKg, units))}${isImperial(units) ? "lb" : "kg"}`
}

/**
 * Parse a user-entered weight ("82.5", "82,5") in the active unit system.
 * Returns kilograms, or null when the text is not a valid positive weight.
 */
export function parseWeightInput(text: string, units: string): number | null {
  const normalized = text.trim().replace(",", ".")
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null
  const value = Number(normalized)
  if (value <= 0 || value > 2000) return null
  return weightToKg(value, units)
}

export function heightFromCm(valueCm: number, units: string): number {
  return isImperial(units) ? valueCm / CM_PER_IN : valueCm
}

export function heightToCm(value: number, units: string): number {
  return isImperial(units) ? value * CM_PER_IN : value
}

export function waterFromMl(valueMl: number, units: string): number {
  return isImperial(units) ? valueMl / ML_PER_FL_OZ : valueMl
}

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
    return `${formatNumber(waterFromMl(ml, units))}fl oz`
  }
  if (Math.abs(ml) < 1000) {
    return `${formatNumber(ml, 0)}ml`
  }
  return `${formatNumber(ml / 1000)}L`
}
