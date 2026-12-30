import { memo, useMemo } from "react"
import { View, Text, StyleSheet } from "react-native"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import Svg, { Rect } from "react-native-svg"
import { useTheme } from "@/hooks/useTheme"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { formatThousands } from "@/utils/format"
import { getSwipeDirection, SWIPE_THRESHOLD_PX } from "@/utils/swipe"
import { computeMacroRatios } from "@/utils/nutrients"
import { spacing, fonts, borders, type ColorPalette } from "@/theme"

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
    .activeOffsetX([-SWIPE_THRESHOLD_PX, SWIPE_THRESHOLD_PX])
    .failOffsetY([-12, 12])
    .onEnd((event) => {
      const direction = getSwipeDirection(event.translationX, event.translationY)
      if (direction === "left") onSwipeLeft?.()
      else if (direction === "right") onSwipeRight?.()
    })
}

export type RingSegment = { len: number; color: string; offset: number }

/**
 * Perimeter segments for the square gauge. `len` is the rendered length and
 * `offset` is the cumulative start along the perimeter. Segments meet edge
 * to edge with no gap. The square line caps overlap at each join, so no track
 * shows between colors. Segments too small to show are dropped. With no
 * macros the whole fill is one protein-colored block.
 */
export function ringSegments(
  fillTotal: number,
  proteinPct: number,
  carbsPct: number,
  hasMacros: boolean,
  colors: { protein: string; carbs: string; fat: string },
): RingSegment[] {
  if (!(fillTotal > 0.5)) return []

  const proteinLen = fillTotal * (proteinPct / 100)
  const carbsLen = fillTotal * (carbsPct / 100)
  const raw = hasMacros
    ? [
        { len: proteinLen, color: colors.protein },
        { len: carbsLen, color: colors.carbs },
        { len: fillTotal - proteinLen - carbsLen, color: colors.fat },
      ]
    : [{ len: fillTotal, color: colors.protein }]

  const segments: RingSegment[] = []
  let offset = 0
  for (const seg of raw) {
    if (seg.len <= 0.5) continue
    segments.push({ len: seg.len, color: seg.color, offset })
    offset += seg.len
  }
  return segments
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

  // Macro segments along the perimeter, meeting edge to edge. When no macros
  // are logged the whole fill is breakfast blue.
  const svgSegments = ringSegments(fillTotal, proteinPct, carbsPct, macroSumKcal > 0, {
    protein: colors.breakfast,
    carbs: colors.lunch,
    fat: colors.dinner,
  })

  const pct = goal > 0 ? Math.round(progress * 100) : 0
  // Neutral over-goal framing: use warning tone, never danger red.
  const frameColor = over > 0 ? colors.warning : colors.border
  const notchSize = Math.max(8, Math.round(9 * scale))

  const innerSize = Math.max(size - 2 * strokeWidth - 6, 0)
  // Fitting text by length, not adjustsFontSizeToFit: web truncates to an
  // ellipsis before shrinking. Departure Mono advances about 0.79em per
  // glyph here, so size every center line to the inner square it lives in.
  // Short counts get a taller cap plus a KCAL unit beside the number: a
  // lone slashed zero at display size reads as a battery icon, with the
  // unit it reads as the number it is. The height cap reserves room for
  // the goal line (and the adjust line when over) under the number, and
  // the width fit pays for the unit glyphs when present. The card header
  // already carries consumed/goal, so the center keeps only the count and
  // what is left; nothing repeats.
  const consumedLabel = formatThousands(Math.round(consumed))
  const showUnit = consumedLabel.length <= 2
  const unitFontSize = Math.min(Math.max(Math.round(11 * scale), 11), 15)
  const unitWidth = showUnit ? 4 * unitFontSize * 0.79 + 6 : 0
  const lenCap =
    consumedLabel.length <= 1 ? 60 * scale : consumedLabel.length === 2 ? 52 * scale : 36 * scale
  const heightCap = Math.max(innerSize - (28 + 22 * scale), 20)
  const consumedFontSize = Math.min(
    lenCap,
    72,
    heightCap,
    Math.max(20, (innerSize - 16 - unitWidth) / Math.max(consumedLabel.length, 1) / 0.79),
  )
  const subFontSize = Math.max(Math.round(11 * scale), 11)

  return (
    <View style={styles.container}>
      <GestureDetector gesture={swipePan}>
        <View
          style={[styles.ringWrap, { width: size, height: size, minWidth: 44, minHeight: 44 }]}
          accessible={true}
          accessibilityRole="adjustable"
          accessibilityLabel={`Daily calories. ${Math.round(consumed)} eaten of ${Math.round(goal)} goal${
            over > 0
              ? `, ${Math.round(over)} over. One day is one data point.`
              : goal > 0
                ? `, ${Math.round(remaining)} left, ${pct} percent.`
                : "."
          }`}
          accessibilityHint="Swipe left or use action for next day, swipe right for previous day"
          accessibilityActions={[
            { name: "decrement", label: "Previous day" },
            { name: "increment", label: "Next day" },
          ]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === "increment") onSwipeLeft?.()
            else if (event.nativeEvent.actionName === "decrement") onSwipeRight?.()
          }}
        >
          <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={styles.gaugeSvg}>
            <Rect
              x={inset}
              y={inset}
              width={rectW}
              height={rectH}
              fill="none"
              stroke={colors.surfaceAlt}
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
            <Rect
              x={1}
              y={1}
              width={S - 2}
              height={S - 2}
              fill="none"
              stroke={frameColor}
              strokeWidth={borders.width}
            />
            {svgSegments.length > 0 ? (
              <Rect x={0} y={0} width={notchSize} height={notchSize} fill={frameColor} />
            ) : null}
          </Svg>

          <View style={[styles.ringCenter, { width: innerSize, height: innerSize }]}>
            {showUnit ? (
              <View style={styles.countRow}>
                <Text
                  numberOfLines={1}
                  style={[styles.consumedValue, { fontSize: consumedFontSize }]}
                  accessibilityRole="header"
                  accessibilityLabel={`${formatThousands(Math.round(consumed))} kilocalories eaten`}
                >
                  {consumedLabel}
                </Text>
                <Text style={[styles.unitLabel, { fontSize: unitFontSize }]}>KCAL</Text>
              </View>
            ) : (
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                style={[styles.consumedValue, { fontSize: consumedFontSize }]}
                accessibilityRole="header"
                accessibilityLabel={`${formatThousands(Math.round(consumed))} kilocalories eaten`}
              >
                {consumedLabel}
              </Text>
            )}
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={[
                styles.goalLine,
                over > 0 && { color: colors.warning },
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
              <Text numberOfLines={1} style={[styles.subLine, { fontSize: subFontSize }]}>
                1 data point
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
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
      alignItems: "center",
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
    subLine: {
      fontSize: 11,
      color: colors.textMuted,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      letterSpacing: 0.3,
      marginTop: 2,
      textAlign: "center",
    },
    countRow: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "center",
      gap: 6,
    },
    unitLabel: {
      fontWeight: "700",
      color: colors.textMuted,
      fontFamily: fonts.mono,
      letterSpacing: 0.8,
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
