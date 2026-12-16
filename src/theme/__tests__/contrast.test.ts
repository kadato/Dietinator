import { lightColors, darkColors, themes } from "../themes"
import type { ColorPalette } from "../palette"
import { mixColors } from "@/utils/color"

// Node builtins without @types/node in scope (tsconfig types is jest-only).
declare const require: (id: string) => Record<string, (...args: string[]) => string>
declare const __dirname: string
const { readFileSync } = require("fs")
const { join } = require("path")

/**
 * Contrast contract for every selectable theme, defaults and presets alike.
 *
 * Ratios are computed on the pairs the app actually renders: hue text on its
 * own chip tint blended over the card surface, ink on fills, borders against
 * the grounds they edge. Token-alone checks miss the failures this guards
 * against (dark onPrimaryMuted at 1.56:1, light lunch on its tint at 4.20:1,
 * dark border under 3:1). Normal text needs 4.5:1, UI boundaries and fills
 * need 3:1.
 *
 * Hue text renders on the page ground and card surface, never on surfaceAlt
 * (wells are tints over surface; surfaceAlt label strips carry ink text), so
 * hue grounds here are background and surface. Hue fills and icons still
 * clear 3:1 against surfaceAlt, which is where bar tracks put them.
 */

function luminance(hex: string): number {
  const clean = hex.replace("#", "").slice(0, 6)
  const parsed = Number.parseInt(clean, 16)
  const channels = [(parsed >> 16) & 0xff, (parsed >> 8) & 0xff, parsed & 0xff].map((v) => {
    const c = v / 255
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}

function ratio(fg: string, bg: string): number {
  const a = luminance(fg)
  const b = luminance(bg)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** Solid result of laying hue at alpha over base, as chipTint renders it. */
function tintOver(base: string, hue: string, alpha: number): string {
  return mixColors(base, hue, alpha)
}

const TEXT_MIN = 4.5
const UI_MIN = 3.0

const HUE_KEYS = [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
  "water",
  "weight",
  "success",
  "danger",
] as const

function checkPalette(name: string, colors: ColorPalette) {
  const failures: string[] = []
  const check = (label: string, fg: string, bg: string, min: number) => {
    const value = ratio(fg, bg)
    if (value < min) failures.push(`${name} ${label}: ${value.toFixed(2)}:1 < ${min}:1`)
  }

  for (const fgKey of ["text", "textMuted"] as const) {
    for (const bgKey of ["background", "surface", "surfaceAlt"] as const) {
      check(`${fgKey} on ${bgKey}`, colors[fgKey], colors[bgKey], TEXT_MIN)
    }
  }

  check("onPrimary on primary", colors.onPrimary, colors.primary, TEXT_MIN)
  check("onPrimary on primaryStrong", colors.onPrimary, colors.primaryStrong, TEXT_MIN)
  check("onPrimaryMuted on primary", colors.onPrimaryMuted, colors.primary, TEXT_MIN)
  check(
    "onVolt on volt",
    colors.onVolt ?? colors.onWarning,
    colors.volt ?? colors.warning,
    TEXT_MIN,
  )
  check("onWarning on warning", colors.onWarning, colors.warning, TEXT_MIN)

  for (const hueKey of HUE_KEYS) {
    const hue = colors[hueKey]
    if (!hue) continue
    for (const bgKey of ["background", "surface"] as const) {
      check(`${hueKey} text on ${bgKey}`, hue, colors[bgKey], TEXT_MIN)
    }
    // Hue text on its own tint over the card surface, at every alpha the app
    // uses for text-bearing chips and pills (0.10 card, 0.12 stat band,
    // 0.14 pill/badge, 0.16 dominant card/pill).
    for (const alpha of [0.1, 0.12, 0.14, 0.16]) {
      check(
        `${hueKey} text on ${hueKey} tint ${alpha}/surface`,
        hue,
        tintOver(colors.surface, hue, alpha),
        TEXT_MIN,
      )
    }
    check(`${hueKey} fill vs surfaceAlt`, hue, colors.surfaceAlt, UI_MIN)
    check(
      `${hueKey} icon on own tint 0.24/surface`,
      hue,
      tintOver(colors.surface, hue, 0.24),
      UI_MIN,
    )
    // Stat tile body copy sits on a 12% tint in full ink.
    check(
      `text on ${hueKey} tint 0.12/surface`,
      colors.text,
      tintOver(colors.surface, hue, 0.12),
      TEXT_MIN,
    )
  }

  // Warning carries text on the card surface and an 8% tint (copy-date
  // picker), never on its own stronger tint or the surfaceAlt well.
  check("warning text on surface", colors.warning, colors.surface, TEXT_MIN)
  check(
    "warning text on warning tint 0.08/surface",
    colors.warning,
    tintOver(colors.surface, colors.warning, 0.08),
    TEXT_MIN,
  )

  // primaryStrong is the text-safe primary (ground-level links, tinted keys).
  for (const bgKey of ["background", "surface"] as const) {
    check(`primaryStrong text on ${bgKey}`, colors.primaryStrong, colors[bgKey], TEXT_MIN)
  }
  check(
    "primaryStrong text on primary tint 0.15/surface",
    colors.primaryStrong,
    tintOver(colors.surface, colors.primary, 0.15),
    TEXT_MIN,
  )

  for (const bgKey of ["background", "surface", "surfaceAlt"] as const) {
    check(`border vs ${bgKey}`, colors.border, colors[bgKey], UI_MIN)
  }
  check("primary fill vs surface", colors.primary, colors.surface, UI_MIN)
  check("volt fill vs surface", colors.volt ?? colors.warning, colors.surface, UI_MIN)

  // Placeholder ink at full opacity (global.css no longer dims it further).
  check("textMuted placeholder on surface", colors.textMuted, colors.surface, TEXT_MIN)

  return failures
}

describe("theme contrast contract", () => {
  for (const [name, def] of Object.entries(themes)) {
    it(`${name} clears AA on rendered pairs`, () => {
      expect(checkPalette(name, def.colors)).toEqual([])
    })
  }

  it("gluestack vars mirror the tokens they claim to copy", () => {
    // Parse the source text: nativewind vars() transforms values at import,
    // and the shipped text is what needs pinning.
    const source = readFileSync(
      join(__dirname, "../../../components/ui/gluestack-ui-provider/config.ts"),
      "utf8",
    )
    const rgb = (hex: string) => {
      const parsed = Number.parseInt(hex.replace("#", ""), 16)
      return `${(parsed >> 16) & 0xff} ${(parsed >> 8) & 0xff} ${parsed & 0xff}`
    }
    const occurrences = (name: string) =>
      [...source.matchAll(new RegExp(`"${name}":\\s*"([0-9 ]+)"`, "g"))].map((m) => m[1])
    // The light block comes first in the file, the dark block second.
    expect(occurrences("--color-primary-500")[0]).toBe(rgb(lightColors.primary))
    expect(occurrences("--color-background-50")[0]).toBe(rgb(lightColors.surface))
    expect(occurrences("--color-background-100")[0]).toBe(rgb(lightColors.surfaceAlt))
    expect(occurrences("--color-primary-500")[1]).toBe(rgb(darkColors.primary))
    expect(occurrences("--color-background-50")[1]).toBe(rgb(darkColors.surface))
  })
})
