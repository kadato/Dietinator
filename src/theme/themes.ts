import type { ColorPalette } from "./palette"
import { vscodePresets } from "./presets/vscode"

/** Tokyo Night (enkia/tokyo-night-vscode-theme), Dietinator's default dark.
 *  Volt orange #ff9e64 is the solid action plate, borrowed from Physiquinator. */
export const darkColors: ColorPalette = {
  background: "#1a1b26",
  surface: "#24283b",
  surfaceAlt: "#2d324a",
  primary: "#7aa2f7",
  primaryStrong: "#7dcfff",
  primaryMuted: "#bb9af7",
  onPrimary: "#1a1b26",
  onPrimaryMuted: "#c0caf5",
  primaryOverlay: "rgba(122,162,247,0.14)",
  text: "#c0caf5",
  textMuted: "#8c9cc4",
  textOnBackground: "#c0caf5",
  danger: "#f7768e",
  warning: "#e0af68",
  onWarning: "#1a1b26",
  volt: "#ff9e64",
  onVolt: "#15161e",
  border: "#646e9b",
  // Tokyo Night syntax hues double as the meal/macro code: blue breakfast and
  // protein, gold lunch and carbs, rose dinner and fat, green snack and
  // success. On the dark void they stay bright enough for text on tinted wells.
  breakfast: "#7aa2f7",
  lunch: "#e0af68",
  dinner: "#f7768e",
  snack: "#9ece6a",
  water: "#7dcfff",
  weight: "#bb9af7",
  success: "#9ece6a",
}

/** Tokyo Night Light, Dietinator's default light. Values mirror the
 *  `tokyo-night-light` VSCode preset so default and preset stay the same theme. */
export const lightColors: ColorPalette = {
  background: "#d5d6db",
  surface: "#f3f4f9",
  surfaceAlt: "#e2e4ee",
  primary: "#2a5fc9",
  primaryStrong: "#1e4ba3",
  primaryMuted: "#5a638c",
  onPrimary: "#ffffff",
  onPrimaryMuted: "#e2e4ee",
  primaryOverlay: "rgba(42,95,201,0.14)",
  text: "#343b58",
  textMuted: "#444a6b",
  textOnBackground: "#343b58",
  danger: "#8a1a2e",
  warning: "#8a5a00",
  onWarning: "#ffffff",
  volt: "#ba5600",
  onVolt: "#ffffff",
  border: "#343b58",
  // Deep prints of the Tokyo Night hues. Light-mode text on tinted wells needs
  // AA contrast, so the bright dark-theme hues darken to these values.
  breakfast: "#34548a",
  lunch: "#8f5e15",
  dinner: "#8c4351",
  snack: "#33635c",
  water: "#00506b",
  weight: "#5a1e9e",
  success: "#2f5a16",
}

export type BuiltinThemeName = "light" | "dark"
export type VscodeThemeName = (typeof vscodePresets)[number]["id"]
export type ThemeName = BuiltinThemeName | VscodeThemeName
export type ThemePreference = ThemeName | "system"

export type ThemeDefinition = {
  name: ThemeName
  label: string
  colors: ColorPalette
  isDark: boolean
  group: string
}

/**
 * Registry of built-in themes. To add a theme:
 * 1. Define its ColorPalette in `src/theme/presets/vscode.ts` or here.
 * 2. Add an entry here and to `src/theme/css.ts` + `global.css` (`html.theme-<name>`).
 * 3. The name automatically becomes selectable in Settings via `listThemes()`.
 *
 * VSCode-popular themes are preseeded so the field terminal can match the editor.
 */
const builtinThemes: Record<BuiltinThemeName, ThemeDefinition> = {
  light: {
    name: "light",
    label: "Dietinator Light",
    colors: lightColors,
    isDark: false,
    group: "Dietinator",
  },
  dark: {
    name: "dark",
    label: "Dietinator Dark",
    colors: darkColors,
    isDark: true,
    group: "Dietinator",
  },
}

const vscodeThemeMap = Object.fromEntries(
  vscodePresets.map(
    (p) =>
      [
        p.id,
        {
          name: p.id,
          label: p.label,
          colors: p.palette,
          isDark: p.isDark,
          group: p.group,
        } as ThemeDefinition,
      ] as const,
  ),
) as Record<VscodeThemeName, ThemeDefinition>

export const themes: Record<ThemeName, ThemeDefinition> = {
  ...builtinThemes,
  ...vscodeThemeMap,
} as Record<ThemeName, ThemeDefinition>

export function getColors(scheme: string | null | undefined): ColorPalette {
  return scheme === "light" ? lightColors : darkColors
}

export function getTheme(name: string): ThemeDefinition | undefined {
  return (themes as Record<string, ThemeDefinition>)[name] ?? customThemes.get(name)
}

export function getThemeOrFallback(name: string): ThemeDefinition {
  return getTheme(name) ?? themes.dark
}

/**
 * Extensible registry for runtime custom themes beyond the preseeded ones.
 * Call this at startup to add a custom theme without editing themes.ts.
 *
 * Example:
 *   registerCustomTheme("sepia", { ...lightColors, background: "#fdf6e3", surface: "#eee8d5" })
 */
const customThemes = new Map<string, ThemeDefinition>()

export function registerCustomTheme(
  name: string,
  colors: ColorPalette,
  opts?: { isDark?: boolean; label?: string; group?: string },
): void {
  customThemes.set(name, {
    name: name as ThemeName,
    label: opts?.label ?? name,
    colors,
    isDark: opts?.isDark ?? false,
    group: opts?.group ?? "Custom",
  })
}

export function getCustomTheme(name: string): ThemeDefinition | undefined {
  return customThemes.get(name)
}

export function listThemes(): ThemeDefinition[] {
  return [...Object.values(themes), ...customThemes.values()]
}

export function listThemeOptions(): {
  value: ThemePreference
  label: string
  group: string
  isDark: boolean
}[] {
  return [
    { value: "system", label: "System", group: "System", isDark: false },
    ...listThemes().map((t) => ({
      value: t.name as ThemePreference,
      label: t.label,
      group: t.group,
      isDark: t.isDark,
    })),
  ]
}
