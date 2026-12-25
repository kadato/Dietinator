import { memo, useCallback, useMemo, useState } from "react"
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
  type GestureResponderEvent,
} from "react-native"
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from "react-native-svg"
import { useTheme } from "@/hooks/useTheme"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { daysBetween, shiftDateKey } from "@/utils/date"
import { spacing, fonts, type ColorPalette } from "@/theme"

export type TrendPoint = { date: string; value: number }
type ChartPoint = TrendPoint & { bucketStartDate?: string; bucketDays?: number }

type Props = {
  data: TrendPoint[]
  color: string
  /** Optional horizontal dashed target line (for examplethe calorie goal). */
  goalValue?: number
  /** "line" draws a connected line; "bars" draws one bar per point. */
  variant?: "line" | "bars"
  /** Inclusive range (YYYY-MM-DD) the x axis spans. Points are positioned by
      their date, so sparse data stays truthful and the axis changes with the
      selected time range. */
  rangeStart: string
  rangeEnd: string
  formatValue: (value: number) => string
  formatDate: (dateKey: string) => string
  height?: number
  accessibilityLabel: string
  /** Called with the data point nearest to a tap on the chart. */
  onPointPress?: (point: TrendPoint) => void
}

const PAD = { top: 14, right: 12, bottom: 24, left: 62 }

function niceDecimals(span: number): number {
  if (span >= 100) return 0
  if (span >= 1) return 1
  return 2
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

/**
 * Lightweight SVG trend chart. No chart library, just react-native-svg,
 * which is already a dependency and renders on native and web.
 *
 * The bar variant shades bars over the goal in the danger color, so a glance
 * shows which days went over budget.
 */
export const TrendChart = memo(function TrendChart({
  data,
  color,
  goalValue,
  variant = "line",
  rangeStart,
  rangeEnd,
  formatValue,
  formatDate,
  height = 180,
  accessibilityLabel,
  onPointPress,
}: Props) {
  const { colors } = useTheme()
  const styles = useThemedStyles(createStyles)
  const [width, setWidth] = useState(0)
  const [inspectedIndex, setInspectedIndex] = useState<number | null>(null)

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width)
  }, [])

  // One Rect per day turns a 1Y view into ~365 SVG nodes. Past 180 days,
  // collapse bar mode to weekly worst-day buckets: the over-budget signal
  // survives, the node count drops by an order of magnitude.
  const chartData = useMemo<ChartPoint[]>(() => {
    if (variant !== "bars" || data.length <= 180) return data
    const bucketSize = Math.ceil(data.length / 120)
    const out: ChartPoint[] = []
    for (let i = 0; i < data.length; i += bucketSize) {
      let heaviest = data[i]
      for (let j = i + 1; j < Math.min(i + bucketSize, data.length); j++) {
        if (data[j].value > heaviest.value) heaviest = data[j]
      }
      const bucketEnd = Math.min(i + bucketSize, data.length)
      out.push({ ...heaviest, bucketStartDate: data[i].date, bucketDays: bucketEnd - i })
    }
    return out
  }, [data, variant])

  const geometry = useMemo(() => {
    if (chartData.length === 0 || width === 0) return null
    const values = chartData.map((point) => point.value)
    let min = Math.min(...values)
    let max = Math.max(...values)
    if (goalValue !== undefined) {
      min = Math.min(min, goalValue)
      max = Math.max(max, goalValue)
    }
    const rawSpan = max - min
    if (rawSpan === 0) {
      const pad = Math.max(Math.abs(max) * 0.05, 1)
      min -= pad
      max += pad
    } else {
      const pad = rawSpan * 0.12
      min -= pad
      max += pad
    }
    // Snap padded extremes to clean steps so single-point charts don't show
    // float noise like 71.72kg. Large spans (kcal) get integers, small spans
    // (weight) keep one decimal.
    const paddedSpan = max - min
    const decimals = niceDecimals(paddedSpan)
    min = roundTo(min, decimals)
    max = roundTo(max, decimals)

    // Size the left gutter from the longest formatted Y label so "2,000 kcal"
    // never clips on a 320px phone, without wasting desktop chart width.
    const probeLabels = [formatValue(max), formatValue(min)]
    if (goalValue !== undefined) probeLabels.push(formatValue(goalValue))
    const longest = Math.max(...probeLabels.map((label) => label.length))
    const left = Math.min(84, Math.max(PAD.left, longest * 7 + 14))
    const innerW = Math.max(width - left - PAD.right, 10)
    const innerH = height - PAD.top - PAD.bottom
    const totalDays = Math.max(daysBetween(rangeStart, rangeEnd) + 1, 1)

    const span = max - min || 1
    const yFor = (value: number) => PAD.top + innerH * (1 - (value - min) / span)

    // Date-scaled x positions, clamped to the plot area.
    const tFor = (dateKey: string) => {
      if (totalDays <= 1) return 0.5
      return Math.min(1, Math.max(0, daysBetween(rangeStart, dateKey) / (totalDays - 1)))
    }
    const xFor = (dateKey: string) => left + innerW * tFor(dateKey)

    const linePath = chartData
      .map(
        (point, index) =>
          `${index === 0 ? "M" : "L"} ${xFor(point.date).toFixed(1)} ${yFor(point.value).toFixed(1)}`,
      )
      .join(" ")
    const areaPath =
      chartData.length > 1
        ? `${linePath} L ${xFor(chartData[chartData.length - 1].date).toFixed(1)} ${PAD.top + innerH} L ${xFor(chartData[0].date).toFixed(1)} ${PAD.top + innerH} Z`
        : null

    // Bars: each point owns a day slot, or its full bucket span when
    // collapsed. Bars fill ~70% of it (full slot below ~3px so long ranges
    // render as a contiguous strip). Slots are centered so the first and last
    // bar never clip the plot edges.
    const slot = innerW / totalDays
    const barRect = (point: ChartPoint) => {
      const days = point.bucketDays ?? 1
      const startKey = point.bucketStartDate ?? point.date
      const startDay = Math.min(totalDays - 1, Math.max(0, daysBetween(rangeStart, startKey)))
      const visibleDays = Math.max(1, Math.min(days, totalDays - startDay))
      const barSlot = slot * visibleDays
      const width = barSlot < 3 ? barSlot : Math.min(26, barSlot * 0.7)
      const x = left + slot * (startDay + visibleDays / 2) - width / 2
      return { x, width }
    }

    // X tick labels: evenly spaced dates across the range (deduplicated),
    // so the axis visibly changes with the selected range without label crowding.
    // Narrow phone plots fit three labels, not four.
    const targetTicks = innerW < 240 ? 2 : 3
    const tickDates: string[] = []
    for (let i = 0; i <= targetTicks; i++) {
      const day = Math.round((i * (totalDays - 1)) / targetTicks)
      const key = shiftDateKey(rangeStart, day)
      if (!tickDates.includes(key)) {
        tickDates.push(key)
      }
    }

    // Y grid lines at min / mid / max, but labels only at min / max so the
    // mid label never collides with a data dot sitting on the mid value.
    // Already snapped to clean steps above; rounding here only kills float noise.
    const gridValues = [max, (min + max) / 2, min].map((value) => roundTo(value, decimals))
    const labelValues = [max, min]

    // Dots on every point get crowded past ~90 entries. Sample them instead.
    const dotStep = Math.max(1, Math.ceil(chartData.length / 90))

    return {
      xFor,
      yFor,
      linePath,
      areaPath,
      barRect,
      tickDates,
      gridValues,
      labelValues,
      dotStep,
      innerW,
      innerH,
      left,
    }
  }, [chartData, formatValue, goalValue, height, rangeEnd, rangeStart, width])

  const goalY = geometry && goalValue !== undefined ? geometry.yFor(goalValue) : null

  const selectIndex = useCallback(
    (index: number) => {
      if (chartData.length === 0) return
      const clamped = Math.max(0, Math.min(chartData.length - 1, index))
      setInspectedIndex(clamped)
      onPointPress?.(chartData[clamped])
    },
    [chartData, onPointPress],
  )

  const handlePress = useCallback(
    (event: GestureResponderEvent) => {
      if (!geometry || chartData.length === 0) return
      const native = event.nativeEvent as { locationX?: number; offsetX?: number }
      const x = native.locationX ?? native.offsetX ?? 0
      let best = 0
      let bestDistance = Infinity
      for (let index = 0; index < chartData.length; index += 1) {
        const distance = Math.abs(geometry.xFor(chartData[index].date) - x)
        if (distance < bestDistance) {
          bestDistance = distance
          best = index
        }
      }
      selectIndex(best)
    },
    [chartData, geometry, selectIndex],
  )

  const handleAccessibilityAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (chartData.length === 0) return
      const current = inspectedIndex ?? chartData.length - 1
      if (event.nativeEvent.actionName === "increment") {
        selectIndex(current + 1)
      } else if (event.nativeEvent.actionName === "decrement") {
        selectIndex(current - 1)
      }
    },
    [chartData.length, inspectedIndex, selectIndex],
  )

  const handleWebKeyDown = useCallback(
    (event: { key?: string; preventDefault?: () => void }) => {
      if (chartData.length === 0) return
      const current = inspectedIndex ?? chartData.length - 1
      if (event.key === "ArrowLeft") {
        event.preventDefault?.()
        selectIndex(current - 1)
      } else if (event.key === "ArrowRight") {
        event.preventDefault?.()
        selectIndex(current + 1)
      } else if (event.key === "Home") {
        event.preventDefault?.()
        selectIndex(0)
      } else if (event.key === "End") {
        event.preventDefault?.()
        selectIndex(chartData.length - 1)
      }
    },
    [chartData.length, inspectedIndex, selectIndex],
  )

  const activePoint =
    inspectedIndex !== null && inspectedIndex >= 0 && inspectedIndex < chartData.length
      ? chartData[inspectedIndex]
      : null
  const inspectorLabel = activePoint
    ? `${accessibilityLabel}. Selected ${formatDate(activePoint.date)}: ${formatValue(activePoint.value)}`
    : accessibilityLabel

  return (
    <View
      onLayout={onLayout}
      accessible={!onPointPress}
      accessibilityLabel={onPointPress ? undefined : accessibilityLabel}
      accessibilityRole={onPointPress ? undefined : "image"}
      style={{ width: "100%", height }}
    >
      {chartData.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>No data for this range.</Text>
        </View>
      ) : width > 0 && geometry ? (
        <Svg width={width} height={height}>
          {geometry.gridValues.map((value) => {
            const y = geometry.yFor(value)
            return (
              <Line
                key={`grid-${value}`}
                x1={geometry.left}
                y1={y}
                x2={geometry.left + geometry.innerW}
                y2={y}
                stroke={colors.border}
                strokeOpacity={0.55}
                strokeWidth={1}
              />
            )
          })}

          {geometry.labelValues.map((value) => {
            const y = geometry.yFor(value)
            if (goalY !== null && Math.abs(y - goalY) < 14) return null
            return (
              <SvgText
                key={`label-${value}`}
                x={geometry.left - 6}
                y={y + 3.5}
                fontSize={10.5}
                fontFamily={fonts.mono}
                fill={colors.textMuted}
                textAnchor="end"
              >
                {formatValue(value)}
              </SvgText>
            )
          })}

          {geometry.tickDates.map((dateKey, index) => (
            <SvgText
              key={`tick-${dateKey}`}
              x={geometry.xFor(dateKey)}
              y={height - 6}
              fontSize={11}
              fontFamily={fonts.mono}
              fill={colors.textMuted}
              textAnchor={
                index === 0 ? "start" : index === geometry.tickDates.length - 1 ? "end" : "middle"
              }
            >
              {formatDate(dateKey)}
            </SvgText>
          ))}

          {goalY !== null ? (
            <>
              <Line
                x1={geometry.left}
                y1={goalY}
                x2={geometry.left + geometry.innerW}
                y2={goalY}
                stroke={colors.warning}
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
              {/* The goal figure lives in the Y gutter. Drawing it inside the
                  plot put it behind tall bars in the water and macro charts. */}
              <SvgText
                x={geometry.left - 6}
                y={goalY + 3.5}
                fontSize={11}
                fontFamily={fonts.mono}
                fill={colors.warning}
                textAnchor="end"
              >
                {formatValue(goalValue as number)}
              </SvgText>
            </>
          ) : null}

          {variant === "bars" ? (
            chartData.map((point) => {
              const { x, width } = geometry.barRect(point)
              const y = geometry.yFor(point.value)
              const overGoal = goalValue !== undefined && point.value > goalValue
              return (
                <Rect
                  key={`bar-${point.date}`}
                  x={x}
                  y={y}
                  width={width}
                  height={Math.max(PAD.top + geometry.innerH - y, 0)}
                  rx={Math.min(2.5, width / 2)}
                  fill={overGoal ? colors.danger : color}
                />
              )
            })
          ) : (
            <>
              {/* Flat tint fill. The Field Terminal bans gradients. */}
              {geometry.areaPath ? (
                <Path d={geometry.areaPath} fill={color} fillOpacity={0.1} />
              ) : null}
              <Path d={geometry.linePath} fill="none" stroke={color} strokeWidth={2.5} />
              {chartData.map((point, index) => {
                if (index % geometry.dotStep !== 0 && index !== chartData.length - 1) return null
                return (
                  <Circle
                    key={`dot-${point.date}`}
                    cx={geometry.xFor(point.date)}
                    cy={geometry.yFor(point.value)}
                    r={3}
                    fill={color}
                    stroke={colors.surface}
                    strokeWidth={1.5}
                  />
                )
              })}
            </>
          )}
        </Svg>
      ) : null}
      {/* Rendered after the SVG: react-native-svg's root returns itself from
          hitTest, so a Pressable painted underneath never received taps on iOS.
          The transparent layer sits on top now and takes the touch. */}
      {onPointPress && chartData.length > 0 ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handlePress}
          accessible={true}
          focusable={true}
          accessibilityRole="adjustable"
          accessibilityLabel={inspectorLabel}
          accessibilityHint="Tap or use Left and Right arrow keys to inspect data points"
          accessibilityActions={[
            { name: "increment", label: "Next data point" },
            { name: "decrement", label: "Previous data point" },
          ]}
          onAccessibilityAction={handleAccessibilityAction}
          {...(Platform.OS === "web" ? { onKeyDown: handleWebKeyDown } : {})}
        />
      ) : null}
    </View>
  )
})

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    empty: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    emptyText: {
      fontSize: 14,
      color: colors.textMuted,
      marginTop: spacing.xs,
    },
  })
