import type { ComponentProps } from "react"
import { Text, View, type StyleProp, type ViewStyle } from "react-native"
import { Feather } from "@expo/vector-icons"
import { useTheme } from "@/hooks/useTheme"
import { fonts } from "@/theme"
import { IconWell } from "@/components/IconWell"

type Props = {
  icon: ComponentProps<typeof Feather>["name"]
  /** Domain color for the well: tab hue, meal color, primary, success. */
  accent: string
  title: string
  subtitle?: string
  style?: StyleProp<ViewStyle>
}

/**
 * Page header used at the top of tab screens and stack screens: a plated
 * solid icon well, a 22px uppercase title, and a muted subtitle when the
 * screen has one. Replaces the hand-rolled headers that drifted in size
 * (14 to 24px) and tone (solid, tint, pale) from screen to screen.
 */
export function ScreenHeader({ icon, accent, title, subtitle, style }: Props) {
  const { colors } = useTheme()
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: 12 }, style]}>
      <IconWell icon={icon} accent={accent} size={48} plated />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          numberOfLines={2}
          style={{
            fontFamily: fonts.mono,
            fontWeight: "700",
            fontSize: 22,
            lineHeight: 26,
            letterSpacing: 0.4,
            textTransform: "uppercase",
            color: colors.textOnBackground,
          }}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={2}
            style={{
              fontFamily: fonts.mono,
              fontSize: 14,
              lineHeight: 19,
              color: colors.textMuted,
              marginTop: 2,
            }}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  )
}
