import type { ComponentProps } from "react"
import { View, type StyleProp, type ViewStyle } from "react-native"
import { Feather } from "@expo/vector-icons"
import { useTheme } from "@/hooks/useTheme"
import { borders, onVoltOf, radii, type ColorPalette } from "@/theme"
import { Plate } from "@/components/Plate"

export type IconWellTone = "solid" | "tint" | "surface"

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
export function onAccentOf(accent: string, colors: ColorPalette): string {
  if (accent === colors.volt) return onVoltOf(colors)
  if (accent === colors.warning) return colors.onWarning
  return colors.onPrimary
}

/**
 * Accent tint blended over the surface color, so the fill stays opaque.
 * A translucent tint over a plated well composites against the dark plate
 * sheet behind it and the icon loses contrast.
 */
function opaqueTint(accent: string, surface: string, alpha: number): string {
  const parse = (c: string) => {
    const m = /^#([0-9a-f]{6})$/i.exec(c.trim())
    return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null
  }
  const a = parse(accent)
  const s = parse(surface)
  if (!a || !s) return surface
  const mix = (x: number, y: number) => Math.round(x * alpha + y * (1 - alpha))
  return `#${[mix(a[0], s[0]), mix(a[1], s[1]), mix(a[2], s[2])]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")}`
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
                ? opaqueTint(accent, colors.surface, 0.14)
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
