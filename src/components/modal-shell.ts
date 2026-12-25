import { Platform, StatusBar, StyleSheet } from "react-native"
import type { ColorPalette } from "@/theme"
import { borders, spacing, overlays } from "@/theme/tokens"
import { plateShadow } from "@/theme/helpers"

/**
 * Vertical space a bottom-anchored dialog reserves for its docked FAB row.
 * 58px FAB + 16px bottom offset + 10px gap.
 */
export const MODAL_FAB_SPACE = 84

/**
 * Top safe-area value for full-bleed dialogs. The provider's insets can be 0
 * before its first native measurement (or inside modal windows on some
 * Android builds), which makes headers slide up into the camera hole. Android
 * reports the status bar + cutout height synchronously as a fallback.
 */
export function topInset(insets: { top: number }): number {
  if (insets.top > 0) return insets.top
  if (Platform.OS === "android") return StatusBar.currentHeight ?? 24
  return 0
}

/**
 * Shared shell styles for RN `Modal`-based dialogs. Before this existed the
 * backdrop, sheet, dialog wrapper, shadow and FAB layers were copy-pasted in
 * LogWaterModal and LogWeightModal with small numeric drift
 * (backdrop 0.4 vs 0.45, radius 20 vs 24, shadow 6px vs 8px).
 */
export function createModalShellStyles(colors: ColorPalette) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: overlays.backdrop,
    },
    sheet: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    dialogWrap: {
      flex: 1,
      width: "100%",
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: spacing.lg,
      // Sheet gutter matches the FabCluster inset and other sheets.
      // Dialog edges align with the FABs.
      paddingHorizontal: 20,
      pointerEvents: "box-none",
    },
    dialogBox: {
      backgroundColor: colors.surface,
      borderWidth: borders.width,
      borderColor: colors.border,
      overflow: "hidden",
      ...plateShadow(colors),
    },
  })
}
