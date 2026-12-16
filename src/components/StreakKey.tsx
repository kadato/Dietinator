import { memo } from "react"
import { View, Text, StyleSheet } from "react-native"
import { MaterialCommunityIcons } from "@expo/vector-icons"
import { useTheme } from "@/hooks/useTheme"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { formatThousands } from "@/utils/format"
import { borders, fonts, radii, type ColorPalette } from "@/theme"

/**
 * Display values for the streak key. The font size steps down as the text
 * grows (web truncates to an ellipsis before shrinking, so fit by length,
 * same as the calorie square), with a floor of 11 so any count stays whole.
 */
export function streakDisplay(streak: number, compact = false) {
  const safe = Number.isFinite(streak) ? Math.max(Math.round(streak), 0) : 0
  const text = formatThousands(safe)
  const len = text.length
  const fontSize = compact
    ? len <= 2
      ? 16
      : len === 3
        ? 15
        : len === 4
          ? 13
          : len === 5
            ? 12
            : 11
    : len <= 2
      ? 17
      : len === 3
        ? 16
        : len === 4
          ? 14
          : len === 5
            ? 13
            : 12
  return { text, unit: safe === 1 ? "DAY" : "DAYS", fontSize }
}

type Props = {
  streak: number
  compact?: boolean
  narrow?: boolean
}

/**
 * Streak key in the date bar. Always rendered on today, including at 0
 * (muted), so the bar never jumps when the first entry lands. The slot is
 * capped (maxWidth 104) and the number steps down by length, so 1,234+
 * fits without squeezing the date label out.
 */
export const StreakKey = memo(function StreakKey({
  streak,
  compact = false,
  narrow = false,
}: Props) {
  const { colors } = useTheme()
  const styles = useThemedStyles(createStyles)

  const { text, unit, fontSize } = streakDisplay(streak, compact)
  const active = Number.isFinite(streak) && streak > 0
  const ink = active ? colors.onWarning : colors.textMuted
  // Narrow phones tax every px: slimmer well and padding, and the well
  // drops entirely at three or more characters so the date label keeps its
  // whole text (TODAY, never TOD...) at 320px.
  const wellSize = narrow ? 20 : compact ? 24 : 26
  const hideWell = narrow && text.length >= 3

  return (
    <View
      style={[
        styles.key,
        { backgroundColor: active ? colors.warning : colors.surfaceAlt },
        narrow ? { paddingHorizontal: 8, gap: 4, minWidth: 62 } : undefined,
      ]}
      accessibilityRole="text"
      accessibilityLabel={`${text} ${unit === "DAY" ? "day" : "days"} logging streak`}
    >
      {hideWell ? null : (
        <View
          style={[
            styles.well,
            { width: wellSize, height: wellSize, borderColor: active ? ink : colors.border },
          ]}
        >
          <MaterialCommunityIcons name="fire" size={narrow ? 14 : compact ? 16 : 18} color={ink} />
        </View>
      )}
      <View style={styles.countRow}>
        <Text numberOfLines={1} style={[styles.count, { color: ink, fontSize }]}>
          {text}
        </Text>
      </View>
    </View>
  )
})

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    key: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      height: 52,
      minWidth: 72,
      maxWidth: 104,
      paddingHorizontal: 10,
      borderWidth: borders.width,
      borderColor: colors.border,
      borderRadius: radii.none,
      flexShrink: 0,
    },
    well: {
      alignItems: "center",
      justifyContent: "center",
      borderWidth: borders.widthThin,
      borderRadius: radii.none,
      flexShrink: 0,
    },
    countRow: {
      flexDirection: "row",
      alignItems: "baseline",
      gap: 4,
      flexShrink: 0,
    },
    count: {
      fontFamily: fonts.mono,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
      letterSpacing: 0.2,
    },
  })
