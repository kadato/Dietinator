import {
  formatWaterAmount,
  formatWeight,
  heightFromCm,
  heightToCm,
  isImperial,
  parseWeightInput,
  waterFromMl,
  waterToMl,
  weightFromKg,
  weightToKg,
} from "../units"

describe("isImperial", () => {
  it("detects imperial only", () => {
    expect(isImperial("imperial")).toBe(true)
    expect(isImperial("metric")).toBe(false)
    expect(isImperial("")).toBe(false)
  })
})

describe("formatWeight", () => {
  it("formats kilograms in metric", () => {
    expect(formatWeight(72, "metric")).toBe("72kg")
  })

  it("converts to pounds in imperial", () => {
    expect(formatWeight(72, "imperial")).toBe("158.73lb")
  })

  it("caps metric values at two decimals and strips trailing zeros", () => {
    expect(formatWeight(72.123456, "metric")).toBe("72.12kg")
    expect(formatWeight(72.5, "metric")).toBe("72.5kg")
  })
})

describe("formatWaterAmount", () => {
  it("uses milliliters below one liter and liters above in metric", () => {
    expect(formatWaterAmount(250, "metric")).toBe("250ml")
    expect(formatWaterAmount(999, "metric")).toBe("999ml")
    expect(formatWaterAmount(1000, "metric")).toBe("1L")
    expect(formatWaterAmount(2500, "metric")).toBe("2.5L")
  })

  it("converts to fluid ounces in imperial", () => {
    expect(formatWaterAmount(250, "imperial")).toBe("8.45fl oz")
    expect(formatWaterAmount(750, "imperial")).toBe("25.36fl oz")
  })
})

describe("waterToMl", () => {
  it("passes metric through", () => {
    expect(waterToMl(1500, "metric")).toBe(1500)
  })

  it("converts fluid ounces to milliliters in imperial", () => {
    expect(waterToMl(25.36, "imperial")).toBeCloseTo(750, 0)
    expect(waterFromMl(750, "imperial")).toBeCloseTo(25.36, 2)
  })
})

describe("weightToKg", () => {
  it("passes metric through", () => {
    expect(weightToKg(72.5, "metric")).toBe(72.5)
    expect(weightFromKg(72.5, "metric")).toBe(72.5)
  })

  it("converts pounds to kilograms in imperial", () => {
    expect(weightToKg(158.7, "imperial")).toBeCloseTo(72, 1)
    expect(weightFromKg(72, "imperial")).toBeCloseTo(158.73, 2)
  })
})

describe("height conversion", () => {
  it("passes centimeters through in metric", () => {
    expect(heightFromCm(180, "metric")).toBe(180)
    expect(heightToCm(180, "metric")).toBe(180)
  })

  it("converts centimeters to inches in imperial", () => {
    expect(heightFromCm(180, "imperial")).toBeCloseTo(70.87, 1)
    expect(heightToCm(71, "imperial")).toBeCloseTo(180.34, 1)
  })
})

describe("parseWeightInput", () => {
  it("parses a metric weight with decimal comma or dot", () => {
    expect(parseWeightInput("75.2", "metric")).toBeCloseTo(75.2)
    expect(parseWeightInput("75,2", "metric")).toBeCloseTo(75.2)
  })

  it("parses pounds as kilograms in imperial", () => {
    expect(parseWeightInput("165.4", "imperial")).toBeCloseTo(75.02, 1)
  })

  it("rejects empty, negative and non-numeric input", () => {
    expect(parseWeightInput("", "metric")).toBeNull()
    expect(parseWeightInput("abc", "metric")).toBeNull()
    expect(parseWeightInput("-5", "metric")).toBeNull()
    expect(parseWeightInput("0", "metric")).toBeNull()
    expect(parseWeightInput("3000", "metric")).toBeNull()
  })
})
