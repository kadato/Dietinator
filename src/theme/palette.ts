export type ColorPalette = {
  background: string
  surface: string
  surfaceAlt: string
  primary: string
  /** Deeper shade for text and icons on tinted primary backgrounds, such as tab rails. */
  primaryStrong: string
  primaryMuted: string
  onPrimary: string
  /** Secondary text on primary surfaces, headers and bubbles. Clears 4.5 to 1 on primary in both default themes; pinned by the contrast test. */
  onPrimaryMuted: string
  /** Translucent chip/avatar surface laid on top of primary backgrounds. */
  primaryOverlay: string
  text: string
  textMuted: string
  /** Section titles and chrome on the page background, not on cards. */
  textOnBackground: string
  danger: string
  warning: string
  onWarning: string
  /** Solid action plate fill (Physiquinator volt). Optional: presets fall back to warning. */
  volt?: string
  /** Text/icons on the volt fill. */
  onVolt?: string
  border: string
  breakfast: string
  lunch: string
  dinner: string
  snack: string
  water?: string
  weight?: string
  success?: string
}

export type MealType = "breakfast" | "lunch" | "dinner" | "snack"
