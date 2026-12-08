import { memo, useMemo } from "react"
import { View, Text, StyleSheet } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Svg, { Rect } from "react-native-svg"
import { useTheme } from "@/hooks/useTheme"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { formatThousands } from "@/utils/format"
import { getSwipeDirection } from "@/utils/swipe"
import { computeMacroRatios } from "@/utils/nutrients"
import { chipTint } from "@/theme.helpers"
import { spacing, fonts, type ColorPalette, radii } from "@/theme"

type Props = {
  consumed: number
  goal: number
  protein?: number
  carbs?: number
  fat?: number
  size?: number
  onSwipeLeft?: () => void
  onSwipeRight?: () => void
}

/** Swipe recognizer for the ring. Exported so the gesture config is testable. */
export function createSwipeGesture(onSwipeLeft?: () => void, onSwipeRight?: () => void) {
  return Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-24, 24])
    .failOffsetY([-12, 12])
    .onEnd((event) => {
      const direction = getSwipeDirection(event.translationX, event.translationY)
      if (direction === "left") onSwipeLeft?.()
      else if (direction === "right") onSwipeRight?.()
    })
}

export const CalorieRing = memo(function CalorieRing({
  consumed,
  goal,
  protein = 0,
  carbs = 0,
  fat = 0,
  size = 132,
  onSwipeLeft,
  onSwipeRight,
}: Props) {
  const { colors } = useTheme()
  const styles = useThemedStyles(createStyles)

  const swipePan = useMemo(
    () => createSwipeGesture(onSwipeLeft, onSwipeRight),
    [onSwipeLeft, onSwipeRight],
  )

  const remaining = Math.max(goal - consumed, 0)
  const over = goal > 0 && consumed > goal ? consumed - goal : 0
  const progress = goal > 0 ? Math.min(consumed / goal, 1) : 0
  const scale = size / 132
  const strokeWidth = Math.max(Math.round(10 * scale), 8)

  // Square ring rendered with SVG for pixel-perfect corners. The previous
  // four-View strip approach owned one corner per strip, which left a
  // sub-pixel gap or double-paint at the seam when a macro segment ended
  // exactly on a corner. SVG's stroke follows the centerline continuously,
  // so the corners are a single miter join with no seam, and the dash
  // pattern can be offset precisely for the macro split.
  const T = strokeWidth
  const S = size
  const inset = T / 2
  const rectW = Math.max(S - T, 0)
  const rectH = Math.max(S - T, 0)
  const perimeter = 2 * (rectW + rectH)
  const fillTotal = perimeter * progress

  const { macroKcal: macroSumKcal, proteinPct, carbsPct } = computeMacroRatios(protein, carbs, fat)

  // Macro segments along the perimeter. When no macros are logged the whole
  // fill is breakfast blue so the user still sees progress.
  const segments =
    macroSumKcal > 0
      ? [
          { len: fillTotal * (proteinPct / 100), color: colors.breakfast },
          { len: fillTotal * (carbsPct / 100), color: colors.lunch },
          {
            len: fillTotal - fillTotal * (proteinPct / 100) - fillTotal * (carbsPct / 100),
            color: colors.dinner,
          },
        ].filter((s) => s.len > 0.5)
      : fillTotal > 0.5
        ? [{ len: fillTotal, color: colors.breakfast }]
        : []

  let offset = 0
  const svgSegments = segments.map((seg) => {
    const o = offset
    offset += seg.len
    return { ...seg, offset: o }
  })

  const innerSize = Math.max(size - 2 * strokeWidth - 6, 0)

  return (
    <View style={styles.container}>
      <GestureDetector gesture={swipePan}>
        <View
          style={[styles.ringWrap, { width: size, height: size, minWidth: 44, minHeight: 44 }]}
          accessibilityLabel={`Daily calories. ${Math.round(consumed)} eaten of ${Math.round(goal)} goal. Swipe left for next day, right for previous day.`}
          accessibilityHint="Swipes left or right to change the selected day"
        >
          <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={styles.gaugeSvg}>
            <Rect
              x={inset}
              y={inset}
              width={rectW}
              height={rectH}
              fill="none"
              stroke={chipTint(colors.primary, 0.18)}
              strokeWidth={T}
            />
            {svgSegments.map((seg, index) => (
              <Rect
                key={index}
                x={inset}
                y={inset}
                width={rectW}
                height={rectH}
                fill="none"
                stroke={seg.color}
                strokeWidth={T}
                strokeDasharray={`${seg.len} ${perimeter - seg.len}`}
                strokeDashoffset={-seg.offset}
                strokeLinecap="square"
                strokeLinejoin="miter"
                strokeMiterlimit={4}
              />
            ))}
          </Svg>

          <View style={[styles.ringCenter, { width: innerSize, height: innerSize }]}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={[styles.consumedValue, { fontSize: Math.min(36 * scale, 44) }]}
              accessibilityRole="header"
              accessibilityLabel={`${formatThousands(Math.round(consumed))} kilocalories eaten`}
            >
              {formatThousands(Math.round(consumed))}
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={[
                styles.goalLine,
                over > 0 && { color: colors.danger },
                { fontSize: Math.max(Math.round(12 * scale), 12) },
              ]}
            >
              {over > 0
                ? `${formatThousands(Math.round(over))} over`
                : goal > 0
                  ? `${formatThousands(Math.round(remaining))} left`
                  : "no goal set"}
            </Text>
            {over > 0 ? (
              <Text
                numberOfLines={1}
                style={{
                  fontSize: Math.max(Math.round(11 * scale), 11),
                  fontFamily: fonts.mono,
                  color: colors.textMuted,
                  letterSpacing: 0.3,
                  marginTop: 2,
                }}
              >
                Adjust tomorrow
              </Text>
            ) : null}
          </View>
        </View>
      </GestureDetector>
    </View>
  )
})

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    container: {
      padding: spacing.lg,
      paddingBottom: spacing.md,
      alignItems: "center",
      borderRadius: radii.none,
      borderWidth: 0,
      boxShadow: "none",
      elevation: 0,
      minHeight: 44,
    },
    ringWrap: {
      alignItems: "center",
      justifyContent: "center",
      position: "relative",
    },
    gaugeSvg: {
      position: "absolute",
      top: 0,
      left: 0,
    },
    ringCenter: {
      position: "absolute",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 8,
    },
    consumedValue: {
      fontSize: 36,
      fontWeight: "800",
      color: colors.text,
      letterSpacing: 0.4,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      textAlign: "center",
    },
    goalLine: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 4,
      fontWeight: "700",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
      textAlign: "center",
    },
  })
