import type { ComponentProps } from "react"
import { View, type StyleProp, type ViewStyle } from "react-native"
import { Feather } from "@expo/vector-icons"
import { useTheme } from "@/hooks/useTheme"
import { borders, onVoltOf, radii, tints, type ColorPalette } from "@/theme"
import { mixColors } from "@/utils/color"
import { Plate } from "@/components/Plate"

type IconWellTone = "solid" | "tint" | "surface"

type Props = {
  icon: ComponentProps<typeof Feather>["name"]
  /** Accent hue: meal color, primary, success, warning, water, and so on. */
  accent: string
  /** Square well size in px. Default 44. */
  size?: number
  /** Solid accent fill, accent tint, or muted surface. Default solid for headers. */
  tone?: IconWellTone
  /**
   * Sit the well on its own hard plate. Use for focal wells beside a title
   * (page, modal, and section headers). Leave flat inside data rows.
   */
  plated?: boolean
  style?: StyleProp<ViewStyle>
}

/** Icon color that stays readable on a solid accent fill. */
function onAccentOf(accent: string, colors: ColorPalette): string {
  if (accent === colors.volt) return onVoltOf(colors)
  if (accent === colors.warning) return colors.onWarning
  return colors.onPrimary
}

/**
 * One square icon well for the whole app. Headers use the solid, plated
 * form so the icon container next to a title carries the same hard shadow
 * as the cards and keys around it.
 */
export function IconWell({
  icon,
  accent,
  size = 44,
  tone = "solid",
  plated = false,
  style,
}: Props) {
  const { colors } = useTheme()
  const iconSize = Math.round(size * 0.5)
  const well = (
    <View
      style={[
        {
          width: size,
          height: size,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: borders.width,
          borderColor: colors.border,
          borderRadius: radii.none,
          backgroundColor:
            tone === "solid"
              ? accent
              : tone === "tint"
                ? mixColors(colors.surface, accent, tints.chip)
                : colors.surfaceAlt,
        },
        style,
      ]}
    >
      <Feather
        name={icon}
        size={iconSize}
        color={tone === "solid" ? onAccentOf(accent, colors) : accent}
      />
    </View>
  )
  return plated ? <Plate>{well}</Plate> : well
}
