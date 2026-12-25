import { cssVarsForTheme } from "../css"
import { darkColors, lightColors, themes } from "../themes"

describe("theme css vars", () => {
  it("maps light and dark palettes to CSS variables", () => {
    const light = cssVarsForTheme("light")
    expect(light?.["--app-background"]).toBe(lightColors.background)
    expect(light?.["--meal-b"]).toBe(lightColors.breakfast)
    expect(light?.["--bg-grid"]).toContain("15, 23, 42")

    const dark = cssVarsForTheme("dark")
    expect(dark?.["--app-background"]).toBe(darkColors.background)
    expect(dark?.["--meal-b"]).toBe(darkColors.breakfast)
    expect(dark?.["--bg-grid"]).toContain("192, 202, 245")
    expect(dark?.["--scrim"]).toBe("rgba(26, 27, 38, 0.65)")
  })

  it("resolves preset themes and returns null for unknown names", () => {
    const preset = themes.dracula
    const vars = cssVarsForTheme("dracula")
    expect(vars?.["--app-background"]).toBe(preset.colors.background)
    expect(vars?.["--app-primary"]).toBe(preset.colors.primary)
    expect(cssVarsForTheme("nope")).toBeNull()
  })
})
