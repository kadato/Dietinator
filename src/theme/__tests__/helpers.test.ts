import {
  chipTint,
  cardStyle,
  barTrackStyle,
  barHighlight,
  plateShadow,
  voltOf,
  onVoltOf,
} from "../helpers"
import { borders, radii, tints, overlays } from "../tokens"
import { darkColors } from "../themes"

describe("theme helpers", () => {
  it("exports tokens correctly", () => {
    expect(borders.width).toBe(1.5)
    expect(radii.none).toBe(0)
    expect(tints.chip).toBe(0.14)
    expect(overlays.highlight).toBe("rgba(255, 255, 255, 0.22)")
    expect(barHighlight.borderTopWidth).toBe(borders.width)
  })

  it("calculates chipTint correctly", () => {
    expect(chipTint("#ff0000", 0.5)).toBe("rgba(255, 0, 0, 0.5)")
    expect(chipTint("#ff0000")).toBe("rgba(255, 0, 0, 0.14)")
  })

  it("generates cardStyle with border and surface color", () => {
    const style = cardStyle(darkColors)
    expect(style.backgroundColor).toBe(darkColors.surface)
    expect(style.borderColor).toBe(darkColors.border)
    expect(style.borderWidth).toBe(borders.width)
    expect(style.borderRadius).toBe(radii.none)
    expect(style.elevation).toBe(0)
  })

  it("generates plateShadow from the plate token", () => {
    expect(plateShadow(darkColors)).toEqual({ boxShadow: `3px 3px 0 ${darkColors.border}` })
  })

  it("generates barTrackStyle", () => {
    const style = barTrackStyle(darkColors)
    expect(style.backgroundColor).toBe(darkColors.surfaceAlt)
    expect(style.overflow).toBe("hidden")
    expect(style.borderWidth).toBe(borders.width)
    expect(style.borderColor).toBe(darkColors.border)
  })

  it("resolves volt colors with fallbacks", () => {
    expect(voltOf(darkColors)).toBe(darkColors.volt)
    expect(onVoltOf(darkColors)).toBe(darkColors.onVolt)
    const fallback = { ...darkColors, volt: undefined, onVolt: undefined }
    expect(voltOf(fallback)).toBe(darkColors.warning)
    expect(onVoltOf(fallback)).toBe(darkColors.onWarning)
  })
})
