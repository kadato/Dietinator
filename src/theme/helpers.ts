import type { ColorPalette } from "./palette"
import { borders, radii, tints, overlays, plates } from "./tokens"
import { withAlpha } from "@/utils/color"

/**
 * Hard plate shadow as an inline style, for surfaces that cannot take a
 * <Plate> sibling (style-driven shells, pressed keys). Same 3px offset in
 * the border ink everywhere. Prefer <Plate> for static cards and headers.
 */
export function plateShadow(colors: ColorPalette) {
  return {
    boxShadow: `${plates.md}px ${plates.md}px 0 ${colors.border}`,
  } as const
}

/**
 * Shared chip / pill ground tint. Keeps the 14% rule in one place so
 * contrast fixes stay centralized. Use for macro pills, budget badges and
 * icon wells on tinted grounds.
 */
export function chipTint(accent: string, alpha: number = tints.chip): string {
  return withAlpha(accent, alpha)
}

/** Solid action plate fill. Presets without a volt fall back to their warning hue. */
export function voltOf(colors: ColorPalette): string {
  return colors.volt ?? colors.warning ?? colors.primary
}

/** Text on the volt plate. Falls back with `voltOf` so the pair stays matched. */
export function onVoltOf(colors: ColorPalette): string {
  return colors.onVolt ?? (colors.volt ? colors.onPrimary : colors.onWarning)
}

function borderStyle(colors: ColorPalette) {
  return {
    borderWidth: borders.width,
    borderColor: colors.border,
    borderRadius: radii.none,
  }
}

/** Flat helper: removes shadow/elevation, forces square. */
const flat = {
  borderRadius: radii.none,
  boxShadow: "none" as const,
  elevation: 0,
} as const

/**
 * Card / sheet chrome: surface + 1.5px ink rule, flat, no shadow.
 * Terminal depth is rule weight and invert, never lift.
 */
export function cardStyle(colors: ColorPalette) {
  return {
    backgroundColor: colors.surface,
    ...borderStyle(colors),
    ...flat,
  }
}

/** Bar track style */
export function barTrackStyle(colors: ColorPalette) {
  return {
    backgroundColor: colors.surfaceAlt,
    ...borderStyle(colors),
    overflow: "hidden" as const,
    ...flat,
  }
}

/** Top highlight for bar fills */
export const barHighlight = {
  borderTopWidth: borders.width,
  borderTopColor: overlays.highlight,
} as const
