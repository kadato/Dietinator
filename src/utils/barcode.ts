import type { FoodNutrients, SearchFoodResult } from "@/types"

/**
 * Extract a numeric GTIN/EAN/UPC barcode from raw scanner text or manual input.
 * Handles spaces/hyphens, GS1 Digital Link URLs (`/01/<gtin>`), and GS1 AI `(01)<gtin>`.
 */
export function normalizeBarcode(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ""

  // GS1 Digital Link URL, e.g. https://id.gs1.org/01/04000539115511/...
  const digitalLinkMatch = trimmed.match(/\/01\/(\d{8,14})(?:\/|\?|$)/)
  if (digitalLinkMatch) return digitalLinkMatch[1]

  // GS1 element string with AI (01), e.g. (01)04000539115511...
  const aiMatch = trimmed.match(/^\(01\)(\d{8,14})/)
  if (aiMatch) return aiMatch[1]

  return trimmed.replace(/\D/g, "")
}

/**
 * Generate equivalent UPC-A (12), EAN-13 (13), and GTIN-14 (14) candidates
 * for a barcode so lookups work across databases with inconsistent leading zeros.
 */
export function barcodeCandidates(raw: string): string[] {
  const digits = normalizeBarcode(raw)
  if (!digits) return []
  const set = new Set<string>([digits])
  if (digits.length === 12) {
    set.add(`0${digits}`)
    set.add(`00${digits}`)
  } else if (digits.length === 13 && digits.startsWith("0")) {
    set.add(digits.slice(1))
    set.add(`0${digits}`)
  } else if (digits.length === 14 && digits.startsWith("00")) {
    set.add(digits.slice(1))
    set.add(digits.slice(2))
  } else if (digits.length === 14 && digits.startsWith("0")) {
    set.add(digits.slice(1))
  }
  return Array.from(set)
}

export function pickBestBarcodeMatch(
  results: SearchFoodResult[],
  barcode: string,
): SearchFoodResult | null {
  if (results.length === 0) return null
  if (results.length === 1) return results[0]

  const candidates = barcodeCandidates(barcode)
  const exact = results.find((r) =>
    candidates.some((code) => r.product_id === code || r.name.includes(code)),
  )
  return exact ?? results[0]
}

export type MacroCoherenceResult = {
  coherent: boolean
  reportedKcal: number
  expectedKcal: number
  diffKcal: number
  diffPct: number
}

/**
 * Sanity-check a product's reported calories against Atwater macro math
 * (4 kcal/g protein, 4 kcal/g carbs, 9 kcal/g fat). Flags labels where the
 * difference exceeds both 30 kcal and 20% of the higher value.
 */
export function checkMacroCoherence(nutrients: FoodNutrients): MacroCoherenceResult {
  const reportedKcal = Math.max(0, Math.round(nutrients.kcal))
  const expectedKcal = Math.max(
    0,
    Math.round(nutrients.protein * 4 + nutrients.carbs * 4 + nutrients.fat * 9),
  )
  const diffKcal = Math.abs(reportedKcal - expectedKcal)
  const denom = Math.max(reportedKcal, expectedKcal, 1)
  const diffPct = Math.round((diffKcal / denom) * 100)
  const coherent = !(diffKcal > 30 && diffPct > 20)
  return { coherent, reportedKcal, expectedKcal, diffKcal, diffPct }
}
