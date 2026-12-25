import { roundTenth } from "@/utils/format"

/** Body mass index for a weight in kilograms and height in centimeters. */
export function computeBmi(weightKg: number, heightCm: number): number | null {
  if (!(weightKg > 0) || !(heightCm > 0)) return null
  const heightM = heightCm / 100
  return roundTenth(weightKg / (heightM * heightM))
}
