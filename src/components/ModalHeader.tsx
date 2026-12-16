import { Text, View } from "react-native"
import { Feather } from "@expo/vector-icons"
import { useTheme } from "@/hooks/useTheme"
import { fonts, borders } from "@/theme"

type Props = {
  icon: keyof typeof Feather.glyphMap
  /** Domain color: water cyan, weight violet, meal colors, primary. */
  accent: string
  title: string
  subtitle?: string
}

/**
 * Shared dialog header. A 4px accent bar owns the top edge, then a tinted
 * band closed by a 3px accent rule carries a solid accent icon well, an
 * accent title, and a muted subtitle. Every modal takes it so dialogs
 * read as one family. Horizontal padding matches modal content gutters.
 */
export function ModalHeader({ icon, accent, title, subtitle }: Props) {
  const { colors } = useTheme()
  return (
    <View>
      <View style={{ height: 4, backgroundColor: accent }} />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingHorizontal: 16,
          paddingVertical: 14,
          backgroundColor: `${accent}26`,
          borderBottomWidth: 3,
          borderBottomColor: accent,
        }}
      >
        <View
          style={{
            width: 44,
            height: 44,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: accent,
            borderWidth: borders.width,
            borderColor: colors.border,
          }}
        >
          <Feather name={icon} size={22} color={colors.onPrimary} />
        </View>
        <View style={{ minWidth: 0, flex: 1 }}>
          <Text
            numberOfLines={1}
            style={{
              fontFamily: fonts.mono,
              fontWeight: "700",
              textTransform: "uppercase",
              letterSpacing: 0.04,
              fontSize: 17,
              color: accent,
            }}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={2}
              style={{
                fontFamily: fonts.mono,
                fontSize: 13,
                letterSpacing: 0.04,
                color: colors.textMuted,
                marginTop: 2,
              }}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  )
}
