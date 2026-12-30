import {
  barcodeCandidates,
  checkMacroCoherence,
  normalizeBarcode,
  pickBestBarcodeMatch,
} from "../barcode"
import type { SearchFoodResult } from "@/types"

const food = (overrides: Partial<SearchFoodResult> = {}): SearchFoodResult => ({
  product_id: "1234567890123",
  name: "Test Product",
  producer: "",
  nutrients: { kcal: 100, protein: 1, carbs: 2, fat: 3 },
  serving: { serving: "100 g", amount: 100, serving_quantity: 100 },
  base_unit: "g",
  is_verified: true,
  ...overrides,
})

describe("pickBestBarcodeMatch", () => {
  it("returns null for an empty list", () => {
    expect(pickBestBarcodeMatch([], "12345")).toBeNull()
  })

  it("returns the only result", () => {
    const only = food({ name: "Banana" })
    expect(pickBestBarcodeMatch([only], "12345")).toBe(only)
  })

  it("prefers a product whose id embeds the numeric barcode", () => {
    const a = food({ product_id: "999", name: "Generic" })
    const b = food({ product_id: "4000539115511", name: "Oat Drink" })
    expect(pickBestBarcodeMatch([a, b], "4000539115511")).toBe(b)
  })

  it("falls back to the first result when nothing matches", () => {
    const a = food({ name: "First" })
    const b = food({ name: "Second" })
    expect(pickBestBarcodeMatch([a, b], "1111111111111")).toBe(a)
  })

  it("ignores non-digit characters in the barcode", () => {
    const generic = food({ name: "Generic" })
    const b = food({ product_id: "4000539115511", name: "Oat Drink" })
    expect(pickBestBarcodeMatch([generic, b], " 4000539115511 ")).toBe(b)
    expect(pickBestBarcodeMatch([generic, b], "4000-5391-1551-1")).toBe(b)
  })

  it("matches UPC-A/EAN-13 leading-zero variants", () => {
    const generic = food({ product_id: "999", name: "Generic" })
    const upc = food({ product_id: "012345678905", name: "Soda" })
    expect(pickBestBarcodeMatch([generic, upc], "0012345678905")).toBe(upc)
  })
})

describe("normalizeBarcode", () => {
  it("extracts GTIN from GS1 Digital Link URLs and AI (01) strings", () => {
    expect(normalizeBarcode("https://id.gs1.org/01/04000539115511/10/ABC")).toBe("04000539115511")
    expect(normalizeBarcode("(01)04000539115511(17)261231")).toBe("04000539115511")
    expect(normalizeBarcode("4000-5391-1551-1")).toBe("4000539115511")
  })
})

describe("barcodeCandidates", () => {
  it("expands 12-digit UPC-A to EAN-13 and GTIN-14", () => {
    expect(barcodeCandidates("012345678905")).toEqual([
      "012345678905",
      "0012345678905",
      "00012345678905",
    ])
  })
})

describe("checkMacroCoherence", () => {
  it("passes consistent labels", () => {
    const res = checkMacroCoherence({ kcal: 200, protein: 20, carbs: 20, fat: 4 })
    expect(res.coherent).toBe(true)
  })

  it("flags strongly contradictory labels", () => {
    const res = checkMacroCoherence({ kcal: 100, protein: 30, carbs: 30, fat: 20 })
    expect(res.coherent).toBe(false)
    expect(res.expectedKcal).toBe(420)
  })
})
