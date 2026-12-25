/**
 * Modular theme entry. Re-exports palette, tokens, themes and helpers so
 * consumers can import from a single place or from granular modules.
 *
 *   import { getColors, spacing, cardStyle } from "@/theme"
 *   import type { ColorPalette } from "@/theme/palette"
 *   import { lightColors } from "@/theme/themes"
 *
 * `src/theme.ts` re-exports this barrel.
 */

export type { ColorPalette } from "./palette"

export { spacing, borders, radii, plates, tints, overlays, layout, fonts } from "./tokens"

export {
  darkColors,
  lightColors,
  themes,
  getColors,
  getTheme,
  listThemes,
  type ThemeName,
  type BuiltinThemeName,
  type VscodeThemeName,
  type ThemeDefinition,
} from "./themes"

export {
  chipTint,
  voltOf,
  onVoltOf,
  cardStyle,
  barTrackStyle,
  barHighlight,
  plateShadow,
} from "./helpers"

export { cssVarsForTheme } from "./css"

export { vscodePresets } from "./presets/vscode"
