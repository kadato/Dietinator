import { Platform } from "react-native"

export const spacing = {
  "2xs": 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  "2xl": 32,
} as const

export const borders = {
  width: 1.5,
  widthThin: 1,
} as const

export const radii = {
  none: 0,
} as const

/**
 * Hard plate shadow offset. One size everywhere: every plated card and key
 * sits on the same 3px sheet, so shadows never compete. Press collapses it.
 * Keep card margins OUTSIDE the Plate wrapper: a margin inside the wrapper
 * stretches the shadow sheet across the whole margin as a thick band.
 */
export const plates = {
  md: 3,
} as const

/**
 * Chip tint alpha - centralizes the 14% rule so contrast can be tuned once.
 * Update here and every meal pill, budget badge and icon well follows.
 */
export const tints = {
  chip: 0.14,
} as const

export const overlays = {
  /** Modal backdrop: rgba(0,0,0,0.45) */
  backdrop: "rgba(0, 0, 0, 0.45)",
  /** Top edge highlight for bar fills. */
  highlight: "rgba(255, 255, 255, 0.22)",
} as const

/** Breakpoints and max widths for tablet / desktop / web layouts.
 * 600 is thumb-to-two-column, 900 is phone-to-desktop rail, 1280 is
 * comfortable desktop where whitespace would otherwise pool. The 11px grid
 * stays crisp at every width because Departure Mono snaps to 11px increments.
 */
export const layout = {
  breakpointMedium: 600,
  breakpointWide: 900,
  breakpointLarge: 1280,
  breakpointXl: 1440,
  maxWidthNarrow: 420,
  maxWidthContent: 720,
  maxWidthWide: 1200,
  maxWidthXl: 1200,
  /** Centered app shell for wide viewports so nothing rests on the screen edge. */
  shellMaxWidth: 1364,
  shellPadding: 24,
  shellGap: 20,
  sideTabWidth: 96,
  sideTabItemWidth: 84,
  /** Fixed bottom tab bar height on phones, excluding the safe-area inset. */
  tabBarHeight: 56,
} as const

/**
 * Terminal face: Departure Mono everywhere, single bundled face.
 * Web: registered from assets/fonts by src/utils/web-fonts.ts.
 * Native: resolved verbatim from android/app/src/main/assets/fonts
 * as Departure Mono per RN font manager rules.
 */
const DEPARTURE_WEB = "'Departure Mono', monospace"
const DEPARTURE_NATIVE = "Departure Mono"

export const fonts = {
  mono: Platform.OS === "web" ? DEPARTURE_WEB : DEPARTURE_NATIVE,
} as const
