import { useCallback, useMemo, useRef, useState } from "react"
import { Platform, RefreshControl, ScrollView, View } from "react-native"
import { LoadingSpinner } from "@/components/LoadingSpinner"
import { useFocusEffect } from "expo-router"
import { Feather } from "@expo/vector-icons"
import { PageContainer } from "@/components/PageContainer"
import { SegmentedControl } from "@/components/SegmentedControl"
import { EmptyState } from "@/components/EmptyState"
import { TrendChart, type TrendPoint } from "@/components/TrendChart"
import { LogWeightModal } from "@/components/LogWeightModal"
import { useApp } from "@/context/AppContext"
import { useToast } from "@/context/ToastContext"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { getWeightEntries, deleteWeightEntry, saveWeightEntry } from "@/db/weight"
import {
  getDailyNutritionHistory,
  getWaterHistory,
  type DailyKcal,
  type DailyMacros,
  type DailyNutrition,
  type DailyWater,
} from "@/db/stats"
import { shiftDateKey, toDateKey, formatDisplayDate } from "@/utils/date"
import { formatWeight, formatWaterAmount } from "@/utils/units"
import { formatThousands } from "@/utils/format"
import { computeAdherence, computeLogStreak } from "@/utils/adherence"
import { computeMacroRatios } from "@/utils/nutrients"
import { compareWeeks } from "@/utils/week-comparison"
import { estimateTargetWeightEta } from "@/utils/weight-goal"
import { confirmAction } from "@/utils/confirm"
import type { WeightEntry } from "@/types"
import { spacing, fonts, borders, radii, chipTint, barHighlight } from "@/theme"
import { Box } from "@ui/box"
import { Text } from "@ui/text"
import { Card } from "@ui/card"
import { Button, ButtonText } from "@ui/button"

type RangeId = "1w" | "1m" | "3m" | "6m" | "1y"
type MacroMetric = "protein" | "carbs" | "fat"

const RANGES: { id: RangeId; label: string; days: number }[] = [
  { id: "1w", label: "1W", days: 7 },
  { id: "1m", label: "1M", days: 30 },
  { id: "3m", label: "3M", days: 90 },
  { id: "6m", label: "6M", days: 180 },
  { id: "1y", label: "1Y", days: 365 },
]

const MACRO_METRICS: { value: MacroMetric; label: string }[] = [
  { value: "protein", label: "Protein" },
  { value: "carbs", label: "Carbs" },
  { value: "fat", label: "Fat" },
]

/** Shared chart height so all four trend cards stay aligned. */
const CHART_HEIGHT_WIDE = 170
const CHART_HEIGHT_PHONE = 148

const AXIS_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

function formatAxisDate(dateKey: string, range: RangeId): string {
  const [, m, d] = dateKey.split("-").map(Number)
  if (!m || !d) return ""
  if (range === "1y") {
    return AXIS_MONTHS[m - 1] ?? ""
  }
  return `${AXIS_MONTHS[m - 1]} ${d}`
}

function formatEtaDuration(days: number): string {
  if (days <= 0) return "now"
  if (days < 14) return `~${days} day${days === 1 ? "" : "s"}`
  const weeks = Math.round(days / 7)
  if (weeks <= 12) return `~${weeks} week${weeks === 1 ? "" : "s"}`
  const months = Math.round(days / 30)
  return `~${months} month${months === 1 ? "" : "s"}`
}

function signedKg(kg: number, units: string): string {
  return `${kg > 0 ? "+" : "-"}${formatWeight(Math.abs(kg), units)}`
}

type ComparisonTileProps = {
  icon: keyof typeof Feather.glyphMap
  label: string
  value: string
  detail: string
  accent: string
}

function ComparisonTile({ icon, label, value, detail, accent }: ComparisonTileProps) {
  const { colors } = useTheme()
  return (
    <Box
      className="min-w-0 flex-1 gap-1 rounded-none border p-3"
      style={{
        backgroundColor: colors.surface,
        borderWidth: borders.width,
        borderColor: colors.border,
      }}
    >
      <Box className="flex-row items-center justify-between gap-1">
        <Text
          size="2xs"
          bold
          numberOfLines={1}
          className="min-w-0 flex-1 font-mono uppercase tracking-widest"
          style={{ color: colors.textMuted, letterSpacing: 0.06 }}
        >
          {label}
        </Text>
        <Feather name={icon} size={12} color={accent} />
      </Box>
      <Text
        size="xl"
        bold
        numberOfLines={1}
        className="font-tabular"
        style={{ color: colors.text }}
      >
        {value}
      </Text>
      <Text size="2xs" numberOfLines={2} className="font-mono" style={{ color: colors.textMuted }}>
        {detail}
      </Text>
    </Box>
  )
}

export default function StatsScreen() {
  const { settings } = useApp()
  const { showError, showUndo } = useToast()
  const { colors } = useTheme()
  const { isWide, isLarge, width } = useLayout()
  const compact = width < 360
  const chartHeight = isWide ? CHART_HEIGHT_WIDE : CHART_HEIGHT_PHONE
  const [range, setRange] = useState<RangeId>("1m")
  // Follow the calendar day while the screen stays mounted. Without this,
  // crossing midnight keeps the old range start while the chart end moves.
  const [todayKey, setTodayKey] = useState(toDateKey())
  const [weightEntries, setWeightEntries] = useState<WeightEntry[]>([])
  const [latest, setLatest] = useState<WeightEntry | null>(null)
  const [previous, setPrevious] = useState<WeightEntry | null>(null)
  const [calories, setCalories] = useState<DailyKcal[]>([])
  const [macros, setMacros] = useState<DailyMacros[]>([])
  const [water, setWater] = useState<DailyWater[]>([])
  // Fixed 6-week slice for the week-over-week card and the target ETA. Kept
  // independent of the chart range so 1W still compares whole weeks and the
  // trend estimate does not shrink to one data point.
  const [weekNutrition, setWeekNutrition] = useState<DailyNutrition[]>([])
  const [weekWater, setWeekWater] = useState<DailyWater[]>([])
  const [trendWeights, setTrendWeights] = useState<WeightEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [logWeightOpen, setLogWeightOpen] = useState(false)
  const [editWeightDate, setEditWeightDate] = useState<string | null>(null)
  const [selectedWeight, setSelectedWeight] = useState<WeightEntry | null>(null)
  const [selectedKcal, setSelectedKcal] = useState<TrendPoint | null>(null)
  const [selectedMacro, setSelectedMacro] = useState<TrendPoint | null>(null)
  const [selectedWater, setSelectedWater] = useState<TrendPoint | null>(null)
  const [macroMetric, setMacroMetric] = useState<MacroMetric>("protein")
  const [logStreak, setLogStreak] = useState(0)
  // Only the first load blocks the screen. Later focus and range reloads keep
  // the current grid visible instead of flashing a full-height spinner.
  const loadedOnce = useRef(false)
  // Range switches and focus reloads can overlap. Drop a load that has been
  // superseded so old data never paints under a new range.
  const loadTokenRef = useRef(0)

  const fromKey = useMemo(
    // `days` is the inclusive range length, so today counts as day one.
    () => shiftDateKey(todayKey, -(RANGES.find((r) => r.id === range)!.days - 1)),
    [range, todayKey],
  )

  const load = useCallback(
    async ({ quiet = false }: { quiet?: boolean } = {}) => {
      const token = ++loadTokenRef.current
      const isCurrent = () => loadTokenRef.current === token
      if (!quiet) setLoading(true)
      try {
        const streakFromKey = shiftDateKey(todayKey, -365)
        const comparisonFromKey = shiftDateKey(todayKey, -13)
        // Six weeks of weigh-ins feed the target ETA. A longer window makes the
        // projection react too slowly to a recent change.
        const weightTrendFromKey = shiftDateKey(todayKey, -41)
        const minWeightFrom = fromKey < weightTrendFromKey ? fromKey : weightTrendFromKey
        const minNutritionFrom =
          fromKey < streakFromKey
            ? fromKey < comparisonFromKey
              ? fromKey
              : comparisonFromKey
            : streakFromKey < comparisonFromKey
              ? streakFromKey
              : comparisonFromKey
        const minWaterFrom = fromKey < comparisonFromKey ? fromKey : comparisonFromKey

        const [allWeights, allNutrition, allWater] = await Promise.all([
          getWeightEntries(minWeightFrom),
          getDailyNutritionHistory(minNutritionFrom),
          getWaterHistory(minWaterFrom),
        ])
        if (!isCurrent()) return

        const chartWeights = allWeights.filter((w) => w.date >= fromKey)
        const weightTrend = allWeights.filter((w) => w.date >= weightTrendFromKey)
        const nutritionHistory = allNutrition.filter((n) => n.date >= fromKey)
        const comparisonNutrition = allNutrition.filter((n) => n.date >= comparisonFromKey)
        const streakHistory = allNutrition.filter((n) => n.date >= streakFromKey)
        const waterHistory = allWater.filter((w) => w.date >= fromKey)
        const comparisonWater = allWater.filter((w) => w.date >= comparisonFromKey)

        setWeightEntries(chartWeights)
        // Latest and previous follow the range shown in the chart, not the
        // all-time last two weigh-ins. Otherwise the card can show a weight
        // while the chart below it says there is none in this range.
        setLatest(chartWeights[chartWeights.length - 1] ?? null)
        setPrevious(chartWeights[chartWeights.length - 2] ?? null)
        setCalories(nutritionHistory.map((n) => ({ date: n.date, kcal: n.kcal })))
        setMacros(
          nutritionHistory.map((n) => ({
            date: n.date,
            protein: n.protein,
            carbs: n.carbs,
            fat: n.fat,
          })),
        )
        setWater(waterHistory)
        setWeekNutrition(comparisonNutrition)
        setWeekWater(comparisonWater)
        setTrendWeights(weightTrend)
        setLogStreak(computeLogStreak(streakHistory))
        setLoadError(false)
      } catch (error) {
        if (!isCurrent()) return
        showError(error, "Could not load stats.")
        setLoadError(true)
      } finally {
        // Clear the initial spinner even when a quiet reload superseded the
        // first load. Quiet loads never turn it on, so this is a no-op for
        // range switches once the screen is loaded.
        if (isCurrent()) setLoading(false)
      }
    },
    [fromKey, showError, todayKey],
  )

  const onRefresh = useCallback(async () => {
    setTodayKey(toDateKey())
    setRefreshing(true)
    try {
      await load({ quiet: true })
    } finally {
      setRefreshing(false)
    }
  }, [load])

  useFocusEffect(
    useCallback(() => {
      const key = toDateKey()
      // Nightly rollover: re-anchor the range before loading so the chart end
      // and start stay the same length.
      setTodayKey((prev) => (prev === key ? prev : key))
      void load({ quiet: loadedOnce.current })
      loadedOnce.current = true
    }, [load]),
  )

  const closeLogWeight = useCallback(() => {
    setLogWeightOpen(false)
    setEditWeightDate(null)
  }, [])

  const onWeightSaved = useCallback(() => {
    closeLogWeight()
    void load({ quiet: true })
  }, [closeLogWeight, load])

  const changeRange = useCallback((next: RangeId) => {
    setTodayKey(toDateKey())
    setRange(next)
    // Detail lines describe a tapped point. A point from the old range is no
    // longer on the chart, so clear the selection with the range.
    setSelectedWeight(null)
    setSelectedKcal(null)
    setSelectedMacro(null)
    setSelectedWater(null)
  }, [])

  const openLogWeight = useCallback(() => {
    setEditWeightDate(null)
    setLogWeightOpen(true)
  }, [])

  const formatWeightValue = useCallback(
    (value: number) => formatWeight(value, settings.units),
    [settings.units],
  )
  const formatKcalValue = useCallback(
    (value: number) => `${formatThousands(Math.round(value))} kcal`,
    [],
  )
  const formatMacroValue = useCallback((value: number) => `${Math.round(value)}g`, [])
  const formatWaterValue = useCallback(
    (value: number) => formatWaterAmount(value, settings.units),
    [settings.units],
  )
  const formatChartDate = useCallback((dateKey: string) => formatAxisDate(dateKey, range), [range])

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "web") return
      const handler = (event: KeyboardEvent) => {
        const target = event.target as HTMLElement | null
        if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
        if (event.metaKey || event.ctrlKey) return
        const idx = ["1", "2", "3", "4", "5"].indexOf(event.key)
        if (idx !== -1) {
          const r = RANGES[idx]
          if (r) {
            event.preventDefault()
            changeRange(r.id)
          }
        } else if (event.key === "r" || event.key === "R") {
          event.preventDefault()
          void load({ quiet: true })
        } else if (event.key === "w" || event.key === "W") {
          event.preventDefault()
          openLogWeight()
        }
      }
      window.addEventListener("keydown", handler)
      return () => window.removeEventListener("keydown", handler)
    }, [changeRange, load, openLogWeight]),
  )

  // Derived aggregates (KPI cards)
  const adherence = useMemo(
    () => computeAdherence(calories, settings.calorie_goal),
    [calories, settings.calorie_goal],
  )

  const avgMacros = useMemo(() => {
    if (macros.length === 0) return null
    const count = macros.length
    const protein = Math.round(macros.reduce((s, m) => s + m.protein, 0) / count)
    const carbs = Math.round(macros.reduce((s, m) => s + m.carbs, 0) / count)
    const fat = Math.round(macros.reduce((s, m) => s + m.fat, 0) / count)
    const ratios = computeMacroRatios(protein, carbs, fat)
    return {
      protein,
      carbs,
      fat,
      proteinPct: ratios.proteinPct,
      carbsPct: ratios.carbsPct,
      fatPct: ratios.fatPct,
    }
  }, [macros])

  const onDeleteWeight = useCallback(
    (entry: WeightEntry) => {
      confirmAction({
        title: "Delete weight?",
        message: `Remove ${formatWeight(entry.weight_kg, settings.units)} from ${formatDisplayDate(entry.date)}?`,
        confirmLabel: "Delete",
        onConfirm: async () => {
          try {
            await deleteWeightEntry(entry.id)
            setSelectedWeight(null)
            await load({ quiet: true })
            showUndo("Weight entry removed.", () => {
              saveWeightEntry({
                date: entry.date,
                weightKg: entry.weight_kg,
                note: entry.note ?? undefined,
              })
                .then(() => load({ quiet: true }))
                .catch(() => undefined)
            })
          } catch (error) {
            showError(error, "Could not delete weight entry.")
          }
        },
      })
    },
    [load, settings.units, showError, showUndo],
  )

  const onDeleteLatest = useCallback(() => {
    if (latest) onDeleteWeight(latest)
  }, [latest, onDeleteWeight])

  const onWeightPointPress = useCallback(
    (point: TrendPoint) => {
      const entry = weightEntries.find((item) => item.date === point.date) ?? null
      setSelectedWeight(entry)
    },
    [weightEntries],
  )

  const weightChartData = useMemo(
    () => weightEntries.map((entry) => ({ date: entry.date, value: entry.weight_kg })),
    [weightEntries],
  )
  const calorieChartData = useMemo(
    () => calories.map((day) => ({ date: day.date, value: day.kcal })),
    [calories],
  )
  const macroChartData = useMemo(
    () => macros.map((day) => ({ date: day.date, value: day[macroMetric] })),
    [macroMetric, macros],
  )
  const waterChartData = useMemo(
    () => water.map((day) => ({ date: day.date, value: day.ml })),
    [water],
  )

  const rawDelta = latest && previous ? latest.weight_kg - previous.weight_kg : null
  // Float subtraction (75.5 - 74.8) can produce 0.7000000000000028. Round to
  // the display precision before formatting.
  const weightDelta = rawDelta !== null ? Math.round(rawDelta * 10) / 10 : null
  const latestDateLabel = latest
    ? compact
      ? formatAxisDate(latest.date, "1m")
      : formatDisplayDate(latest.date)
    : ""

  const avgKcal =
    calorieChartData.length > 0
      ? Math.round(
          calorieChartData.reduce((sum, day) => sum + day.value, 0) / calorieChartData.length,
        )
      : null

  const weekComparison = useMemo(
    () => compareWeeks(todayKey, weekNutrition, weekWater, trendWeights),
    [todayKey, weekNutrition, weekWater, trendWeights],
  )

  // Body metrics. BMI needs a height, goal progress needs a target weight.
  const heightCm = settings.height_cm > 0 ? settings.height_cm : 0
  const targetKg = settings.target_weight_kg > 0 ? settings.target_weight_kg : 0
  const bmi =
    heightCm > 0 && latest ? Math.round((latest.weight_kg / (heightCm / 100) ** 2) * 10) / 10 : null
  const goalDelta = latest && targetKg > 0 ? latest.weight_kg - targetKg : null

  // Progress toward the target weight uses the earliest logged weigh-in in the
  // range as the starting point (there is no stored "start weight").
  const firstWeight = weightEntries.length > 0 ? weightEntries[0].weight_kg : null
  const goalProgress =
    latest && firstWeight !== null && targetKg > 0 && firstWeight !== targetKg
      ? Math.min(Math.max((firstWeight - latest.weight_kg) / (firstWeight - targetKg), 0), 1)
      : null

  const targetEta = useMemo(
    () => estimateTargetWeightEta(trendWeights, targetKg, todayKey),
    [targetKg, todayKey, trendWeights],
  )

  const weekKcalDetail =
    weekComparison.kcalDelta === null
      ? "No logged days last week"
      : weekComparison.kcalDelta === 0
        ? "Same as last week"
        : `${weekComparison.kcalDelta > 0 ? "+" : "-"}${formatThousands(Math.abs(weekComparison.kcalDelta))} kcal${
            weekComparison.kcalDeltaPct !== null
              ? ` (${weekComparison.kcalDeltaPct > 0 ? "+" : ""}${weekComparison.kcalDeltaPct}%)`
              : ""
          }`

  const weekWaterDetail =
    weekComparison.waterDeltaMl === null
      ? "No water last week"
      : weekComparison.waterDeltaMl === 0
        ? "Same as last week"
        : `${weekComparison.waterDeltaMl > 0 ? "+" : "-"}${formatWaterAmount(Math.abs(weekComparison.waterDeltaMl), settings.units)} vs last week`

  const weightChangeValue =
    weekComparison.thisWeek.weightChangeKg === null
      ? "—"
      : signedKg(weekComparison.thisWeek.weightChangeKg, settings.units)

  const weightChangeDetail =
    weekComparison.thisWeek.weightChangeKg === null
      ? weekComparison.thisWeek.weighIns === 0
        ? "No weigh-ins this week"
        : "1 weigh-in this week"
      : weekComparison.lastWeek.weightChangeKg === null
        ? "No weigh-ins last week"
        : `Last week ${signedKg(weekComparison.lastWeek.weightChangeKg, settings.units)}`

  const weightEmptyState = (
    <EmptyState
      icon="activity"
      iconColor={colors.primary}
      title={`No weight logged ${range === "1w" ? "this week" : "in this range"} yet.`}
      variant="compact"
      action={
        <Button size="md" onPress={openLogWeight} accessibilityLabel="Log weight">
          <ButtonText>Log weight</ButtonText>
        </Button>
      }
    />
  )

  const caloriesEmptyState = (
    <EmptyState
      icon="zap"
      iconColor={colors.primary}
      title={`No diary entries ${range === "1w" ? "this week" : "in this range"} yet.`}
      variant="compact"
    />
  )

  return (
    <Box className="flex-1" style={{ backgroundColor: colors.background }}>
      <PageContainer variant={isWide ? "wide" : "default"} className="flex-1">
        <Box
          className={`w-full pb-2 ${isWide ? (isLarge ? "px-6" : "px-5") : "px-4"}`}
          style={{ paddingTop: spacing.md }}
        >
          <Text size="2xl" bold style={{ color: colors.textOnBackground }}>
            Stats
          </Text>
        </Box>

        <ScrollView
          contentContainerClassName={`w-full ${isWide ? (isLarge ? "p-6 pb-24" : "p-5 pb-20") : "max-w-[720px] self-center px-3 pt-2 pb-20"}`}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void onRefresh()}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          <SegmentedControl
            value={range}
            options={RANGES.map((r) => ({ value: r.id, label: r.label }))}
            onChange={changeRange}
          />
          {isWide ? (
            <Box className="mt-2 flex-row flex-wrap gap-2">
              <Text
                size="2xs"
                className="font-mono uppercase tracking-widest"
                style={{ color: colors.textMuted, fontFamily: fonts.mono, letterSpacing: 0.06 }}
              >
                Shortcuts:
              </Text>
              {[
                ["1", "1W"],
                ["2", "1M"],
                ["3", "3M"],
                ["4", "6M"],
                ["5", "1Y"],
                ["W", "Weight"],
                ["R", "Refresh"],
              ].map(([key, label]) => (
                <Box
                  key={key}
                  className="flex-row items-center gap-1 rounded-none border px-1.5 py-0.5"
                  style={{
                    backgroundColor: colors.surface,
                    borderWidth: borders.widthThin,
                    borderColor: colors.border,
                  }}
                >
                  <Text size="2xs" bold style={{ fontFamily: fonts.mono, color: colors.text }}>
                    {key}
                  </Text>
                  <Text size="2xs" style={{ fontFamily: fonts.mono, color: colors.textMuted }}>
                    {label}
                  </Text>
                </Box>
              ))}
            </Box>
          ) : null}

          {loading ? (
            <View
              style={{
                alignItems: "center",
                justifyContent: "center",
                minHeight: 320,
                paddingVertical: 48,
              }}
            >
              <LoadingSpinner size={32} />
            </View>
          ) : loadError ? (
            <Card variant="elevated" className="mt-4 p-4">
              <Box className="flex-row items-center gap-2.5">
                <Box
                  className="h-9 w-9 items-center justify-center rounded-none border bg-primary-500/10"
                  style={{ borderWidth: borders.width, borderColor: colors.border }}
                >
                  <Feather name="cloud-off" size={18} color={colors.danger} />
                </Box>
                <Box className="min-w-0 flex-1">
                  <Text size="md" bold className="" style={{ color: colors.text }}>
                    Could not load stats
                  </Text>
                  <Text size="xs" className="" style={{ color: colors.textMuted }}>
                    Try switching ranges or pull to refresh.
                  </Text>
                </Box>
              </Box>
            </Card>
          ) : (
            <Box
              className={`mt-3 ${isWide ? "gap-4" : "gap-3"} ${isLarge ? "gap-5" : ""}`}
              style={
                Platform.OS === "web" && isWide
                  ? ({
                      display: "grid",
                      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                      gap: isLarge ? 20 : 16,
                      alignItems: "start",
                      gridAutoRows: "auto",
                    } as never)
                  : undefined
              }
            >
              {/* Consistency - spans full width on wide */}
              <Card
                variant="elevated"
                className={`p-4 ${isWide ? "col-span-2" : ""}`}
                style={
                  Platform.OS === "web" && isWide ? ({ gridColumn: "1 / -1" } as never) : undefined
                }
              >
                <Box className="flex-row items-center gap-2.5">
                  <Box
                    className="h-9 w-9 shrink-0 items-center justify-center rounded-none border"
                    style={{
                      borderWidth: borders.width,
                      borderColor: colors.border,
                      backgroundColor: colors.warning,
                    }}
                  >
                    <Feather name="activity" size={18} color={colors.onWarning} />
                  </Box>
                  <Box className="min-w-0 flex-1">
                    <Text size="md" bold className="" style={{ color: colors.text }}>
                      Consistency
                    </Text>
                  </Box>
                </Box>

                <Box className={`mt-3 ${isWide ? "gap-3" : "gap-2"}`}>
                  <Box className={isWide ? "flex-row gap-3" : "flex-col gap-2"}>
                    <Box
                      className="min-w-0 flex-1 gap-1 rounded-none border p-3"
                      style={{
                        backgroundColor: colors.surface,
                        borderWidth: borders.width,
                        borderColor: colors.border,
                      }}
                    >
                      <Box className="flex-row items-center justify-between gap-1">
                        <Text
                          size="2xs"
                          bold
                          numberOfLines={1}
                          className="min-w-0 flex-1 font-mono uppercase tracking-widest"
                          style={{ color: colors.textMuted, letterSpacing: 0.06 }}
                        >
                          Streak
                        </Text>
                        <Feather name="zap" size={12} color={colors.warning} />
                      </Box>
                      <Box
                        className={isWide ? "" : "flex-row items-baseline justify-between gap-2"}
                      >
                        <Text
                          size="xl"
                          bold
                          className="font-tabular"
                          style={{ color: colors.text }}
                        >
                          {logStreak}
                          <Text
                            size="xs"
                            className="font-mono font-normal"
                            style={{ color: colors.textMuted }}
                          >
                            {" "}
                            {logStreak === 1 ? "day" : "days"}
                          </Text>
                        </Text>
                        {!isWide ? (
                          <Text
                            size="2xs"
                            className="font-mono"
                            style={{ color: colors.textMuted }}
                          >
                            in a row
                          </Text>
                        ) : null}
                      </Box>
                    </Box>
                    <Box
                      className="min-w-0 flex-1 gap-1 rounded-none border p-3"
                      style={{
                        backgroundColor: colors.surface,
                        borderWidth: borders.width,
                        borderColor: colors.border,
                      }}
                    >
                      <Box className="flex-row items-center justify-between gap-1">
                        <Text
                          size="2xs"
                          bold
                          numberOfLines={1}
                          className="min-w-0 flex-1 font-mono uppercase tracking-widest"
                          style={{ color: colors.textMuted, letterSpacing: 0.06 }}
                        >
                          Logged
                        </Text>
                        <Feather name="check" size={12} color={colors.primary} />
                      </Box>
                      <Text size="xl" bold className="font-tabular" style={{ color: colors.text }}>
                        {adherence.loggedDays}
                        <Text
                          size="xs"
                          className="font-mono font-normal"
                          style={{ color: colors.textMuted }}
                        >
                          {" "}
                          / {RANGES.find((r) => r.id === range)?.days} days
                        </Text>
                      </Text>
                      <View
                        accessible={true}
                        accessibilityRole="progressbar"
                        accessibilityLabel="Logged days progress"
                        accessibilityValue={{
                          min: 0,
                          max: RANGES.find((r) => r.id === range)?.days ?? 1,
                          now: adherence.loggedDays,
                        }}
                        className="mt-1.5 w-full overflow-hidden rounded-none border"
                        style={{
                          height: 10,
                          backgroundColor: chipTint(colors.primary, 0.18),
                          borderWidth: borders.width,
                          borderColor: colors.border,
                          borderRadius: radii.none,
                        }}
                      >
                        <View
                          style={{
                            width: `${Math.round((adherence.loggedDays / (RANGES.find((r) => r.id === range)?.days ?? 1)) * 100)}%`,
                            height: "100%",
                            backgroundColor: colors.primary,
                            ...barHighlight,
                          }}
                        />
                      </View>
                    </Box>
                    <Box
                      className="min-w-0 flex-1 gap-1 rounded-none border p-3"
                      style={{
                        backgroundColor: colors.surface,
                        borderWidth: borders.width,
                        borderColor: colors.border,
                      }}
                    >
                      <Box className="flex-row items-center justify-between gap-1">
                        <Text
                          size="2xs"
                          bold
                          numberOfLines={1}
                          className="min-w-0 flex-1 font-mono uppercase tracking-widest"
                          style={{ color: colors.textMuted, letterSpacing: 0.06 }}
                        >
                          On target
                        </Text>
                        <Feather name="target" size={12} color={colors.primary} />
                      </Box>
                      <Text size="xl" bold className="font-tabular" style={{ color: colors.text }}>
                        {adherence.onTargetPct !== null ? `${adherence.onTargetPct}%` : "—"}
                      </Text>
                      {adherence.onTargetPct !== null ? (
                        <View
                          accessible={true}
                          accessibilityRole="progressbar"
                          accessibilityLabel="On target rate"
                          accessibilityValue={{
                            min: 0,
                            max: 100,
                            now: adherence.onTargetPct,
                          }}
                          className="mt-1.5 w-full overflow-hidden rounded-none border"
                          style={{
                            height: 10,
                            backgroundColor: chipTint(
                              adherence.onTargetPct >= 70 ? colors.primary : colors.warning,
                              0.18,
                            ),
                            borderWidth: borders.width,
                            borderColor: colors.border,
                            borderRadius: radii.none,
                          }}
                        >
                          <View
                            style={{
                              width: `${adherence.onTargetPct}%`,
                              height: "100%",
                              backgroundColor:
                                adherence.onTargetPct >= 70 ? colors.primary : colors.warning,
                              ...barHighlight,
                            }}
                          />
                        </View>
                      ) : (
                        <Text size="2xs" className="font-mono" style={{ color: colors.textMuted }}>
                          Log food to see hit rate
                        </Text>
                      )}
                    </Box>
                  </Box>
                </Box>
              </Card>

              {/* Week over week */}
              <Card
                variant="elevated"
                className={`p-4 ${isWide ? "col-span-2" : ""}`}
                style={
                  Platform.OS === "web" && isWide ? ({ gridColumn: "1 / -1" } as never) : undefined
                }
              >
                <Box className="flex-row items-center gap-2.5">
                  <Box
                    className="h-9 w-9 shrink-0 items-center justify-center rounded-none border"
                    style={{
                      borderWidth: borders.width,
                      borderColor: colors.border,
                      backgroundColor: colors.lunch,
                    }}
                  >
                    <Feather name="trending-up" size={18} color={colors.onPrimary} />
                  </Box>
                  <Box className="min-w-0 flex-1">
                    <Text size="md" bold className="" style={{ color: colors.text }}>
                      Week over week
                    </Text>
                    <Text
                      size="xs"
                      numberOfLines={2}
                      className="font-tabular"
                      style={{ color: colors.textMuted }}
                    >
                      Last 7 days vs the 7 before
                    </Text>
                  </Box>
                </Box>

                <Box className="mt-3 gap-2">
                  <Box className={compact ? "flex-col gap-2" : "flex-row gap-2"}>
                    <ComparisonTile
                      icon="zap"
                      label="Avg calories"
                      value={
                        weekComparison.thisWeek.avgKcal !== null
                          ? formatThousands(weekComparison.thisWeek.avgKcal)
                          : "—"
                      }
                      detail={weekKcalDetail}
                      accent={colors.primary}
                    />
                    <ComparisonTile
                      icon="check"
                      label="Logged days"
                      value={`${weekComparison.thisWeek.loggedDays}/7`}
                      detail={`Last week ${weekComparison.lastWeek.loggedDays}/7`}
                      accent={colors.primary}
                    />
                  </Box>
                  <Box className={compact ? "flex-col gap-2" : "flex-row gap-2"}>
                    <ComparisonTile
                      icon="droplet"
                      label="Avg water"
                      value={
                        weekComparison.thisWeek.avgWaterMl !== null
                          ? formatWaterAmount(weekComparison.thisWeek.avgWaterMl, settings.units)
                          : "—"
                      }
                      detail={weekWaterDetail}
                      accent={colors.water ?? colors.primary}
                    />
                    <ComparisonTile
                      icon="activity"
                      label="Weight change"
                      value={weightChangeValue}
                      detail={weightChangeDetail}
                      accent={colors.weight ?? colors.primary}
                    />
                  </Box>
                </Box>
              </Card>

              {/* Body weight */}
              <Card variant="elevated" className="p-4">
                <Box className="flex-row items-center gap-2.5">
                  <Box
                    className="h-9 w-9 shrink-0 items-center justify-center rounded-none border"
                    style={{
                      borderWidth: borders.width,
                      borderColor: colors.border,
                      backgroundColor: colors.weight ?? colors.primary,
                    }}
                  >
                    <Feather name="activity" size={18} color={colors.onPrimary} />
                  </Box>
                  <Box className="min-w-0 flex-1">
                    <Text size="md" bold className="" style={{ color: colors.text }}>
                      Body weight
                    </Text>
                    {latest ? (
                      <Box className="flex-row items-center gap-1.5">
                        <Text
                          size="xs"
                          numberOfLines={1}
                          className="shrink"
                          style={{ color: colors.textMuted }}
                        >
                          {latestDateLabel}
                        </Text>
                        {weightDelta !== null && weightDelta !== 0 ? (
                          <Box className="shrink-0 flex-row items-center gap-0.5">
                            <Feather
                              name={weightDelta < 0 ? "arrow-down" : "arrow-up"}
                              size={11}
                              color={weightDelta < 0 ? colors.primary : colors.danger}
                            />
                            <Text
                              size="xs"
                              bold
                              className="font-tabular"
                              style={{ color: weightDelta < 0 ? colors.primary : colors.danger }}
                            >
                              {formatWeight(Math.abs(weightDelta), settings.units)}
                            </Text>
                          </Box>
                        ) : null}
                      </Box>
                    ) : (
                      <Text size="xs" className="" style={{ color: colors.textMuted }}>
                        Not logged yet
                      </Text>
                    )}
                  </Box>
                  <Text
                    size="lg"
                    bold
                    className="font-tabular shrink-0"
                    style={{ color: colors.text }}
                  >
                    {latest ? formatWeight(latest.weight_kg, settings.units) : "Not set"}
                  </Text>
                </Box>

                {latest && bmi !== null ? (
                  <Box className="mt-2 flex-row flex-wrap gap-x-4 gap-y-1">
                    <Box className="flex-row items-center gap-1">
                      <Feather name="user" size={13} color={colors.textMuted} />
                      <Text size="xs" bold className="font-tabular" style={{ color: colors.text }}>
                        BMI {bmi}
                      </Text>
                    </Box>
                  </Box>
                ) : null}

                {goalProgress !== null ? (
                  <Box className="mt-3">
                    <Box className="mb-1.5 flex-row items-start justify-between gap-2">
                      <Box className="min-w-0 flex-1 flex-row flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <Text size="xs" bold style={{ color: colors.text }}>
                          {targetKg > 0 ? `Goal ${formatWeight(targetKg, settings.units)}` : "Goal"}
                        </Text>
                        {goalDelta !== null && goalDelta !== 0 ? (
                          <Text
                            size="xs"
                            className="font-tabular"
                            style={{ color: colors.textMuted }}
                          >
                            {`${formatWeight(Math.abs(goalDelta), settings.units)} ${goalDelta > 0 ? "to go" : "past goal"}`}
                          </Text>
                        ) : goalDelta === 0 ? (
                          <Text size="xs" bold style={{ color: colors.primary }}>
                            Reached
                          </Text>
                        ) : null}
                      </Box>
                      {goalProgress < 1 ? (
                        <Text
                          size="xs"
                          bold
                          className="font-tabular shrink-0"
                          style={{ color: colors.text }}
                        >
                          {Math.round(goalProgress * 100)}%
                        </Text>
                      ) : (
                        <Text
                          size="xs"
                          bold
                          className="font-tabular shrink-0"
                          style={{ color: colors.primary }}
                        >
                          Done
                        </Text>
                      )}
                    </Box>
                    <View
                      className="w-full overflow-hidden rounded-none border"
                      style={{
                        height: 12,
                        backgroundColor: chipTint(colors.primary, 0.18),
                        borderWidth: borders.width,
                        borderColor: colors.border,
                        borderRadius: radii.none,
                      }}
                      accessibilityRole="progressbar"
                      accessibilityLabel="Goal progress"
                      accessibilityValue={{
                        min: 0,
                        max: 100,
                        now: Math.round(goalProgress * 100),
                      }}
                    >
                      <View
                        className="h-full rounded-none"
                        style={{
                          width: `${Math.round(goalProgress * 100)}%`,
                          backgroundColor: colors.primary,
                          ...barHighlight,
                        }}
                      />
                    </View>
                  </Box>
                ) : null}

                {latest && targetKg > 0 ? (
                  <Box className="mt-2 flex-row items-start gap-1.5">
                    <Feather
                      name="clock"
                      size={12}
                      color={colors.textMuted}
                      style={{ marginTop: 2 }}
                    />
                    {targetEta ? (
                      <Box className="min-w-0 flex-1 flex-row flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <Text size="2xs" className="font-mono" style={{ color: colors.textMuted }}>
                          {`At this pace ${signedKg(targetEta.weeklyRateKg, settings.units)}/wk`}
                        </Text>
                        <Text size="2xs" bold className="font-mono" style={{ color: colors.text }}>
                          {formatEtaDuration(targetEta.daysRemaining)}
                        </Text>
                      </Box>
                    ) : (
                      <Text
                        size="2xs"
                        className="min-w-0 flex-1 font-mono"
                        style={{ color: colors.textMuted }}
                      >
                        {Math.abs(goalDelta ?? 1) <= 0.05
                          ? "Target reached"
                          : "No steady trend toward the goal yet"}
                      </Text>
                    )}
                  </Box>
                ) : null}

                <View className="mt-3">
                  {weightChartData.length > 0 ? (
                    <TrendChart
                      data={weightChartData}
                      color={colors.weight ?? colors.primary}
                      rangeStart={fromKey}
                      rangeEnd={todayKey}
                      formatValue={formatWeightValue}
                      formatDate={formatChartDate}
                      height={chartHeight}
                      onPointPress={onWeightPointPress}
                      accessibilityLabel={`Body weight trend, ${formatWeight(weightChartData[0].value, settings.units)} to ${formatWeight(weightChartData[weightChartData.length - 1].value, settings.units)}`}
                    />
                  ) : (
                    weightEmptyState
                  )}
                </View>

                {selectedWeight ? (
                  <Box
                    className="mt-3 flex-row flex-wrap items-center gap-2 rounded-none border px-3 py-2.5"
                    style={{
                      backgroundColor: colors.surface,
                      borderWidth: borders.width,
                      borderColor: colors.border,
                    }}
                  >
                    <Feather name="map-pin" size={15} color={colors.primary} />
                    <Box className="min-w-[120px] flex-1">
                      <Text size="xs" bold className="" style={{ color: colors.text }}>
                        {formatDisplayDate(selectedWeight.date)}
                      </Text>
                      <Box className="flex-row flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <Text
                          size="xs"
                          className="font-tabular"
                          style={{ color: colors.textMuted }}
                        >
                          {formatWeight(selectedWeight.weight_kg, settings.units)}
                        </Text>
                        {selectedWeight.note ? (
                          <Text size="xs" style={{ color: colors.textMuted }}>
                            {selectedWeight.note}
                          </Text>
                        ) : null}
                      </Box>
                    </Box>
                    <Box className="flex-row items-center gap-1.5">
                      <Button
                        size="xs"
                        variant="outline"
                        action="secondary"
                        onPress={() => {
                          setEditWeightDate(selectedWeight.date)
                          setLogWeightOpen(true)
                        }}
                        accessibilityLabel="Edit selected weight"
                      >
                        <ButtonText>Edit</ButtonText>
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        action="negative"
                        onPress={() => onDeleteWeight(selectedWeight)}
                        accessibilityLabel="Delete selected weight"
                      >
                        <ButtonText>Delete</ButtonText>
                      </Button>
                    </Box>
                  </Box>
                ) : null}

                {weightChartData.length > 0 ? (
                  <Box className="mt-3 flex-row flex-wrap gap-2">
                    <Button
                      size="md"
                      className="min-w-[130px] flex-1"
                      onPress={openLogWeight}
                      accessibilityLabel="Log weight"
                    >
                      <ButtonText>Log weight</ButtonText>
                    </Button>
                    {latest ? (
                      <Button
                        size="md"
                        variant="outline"
                        action="secondary"
                        className="shrink-0"
                        onPress={onDeleteLatest}
                        accessibilityLabel="Delete latest weight"
                      >
                        <ButtonText>Delete</ButtonText>
                      </Button>
                    ) : null}
                  </Box>
                ) : null}
              </Card>

              {/* Calories */}
              <Card variant="elevated" className="p-4">
                <Box className="flex-row items-center gap-2.5">
                  <Box
                    className="h-9 w-9 shrink-0 items-center justify-center rounded-none border"
                    style={{
                      borderWidth: borders.width,
                      borderColor: colors.border,
                      backgroundColor: colors.primary,
                    }}
                  >
                    <Feather name="zap" size={18} color={colors.onPrimary} />
                  </Box>
                  <Box className="min-w-0 flex-1">
                    <Text size="md" bold className="" style={{ color: colors.text }}>
                      Calories
                    </Text>
                    {avgKcal !== null ? (
                      <Box className="flex-row flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        <Text
                          size="xs"
                          className="font-tabular"
                          style={{ color: colors.textMuted }}
                        >
                          {compact
                            ? `Avg ${formatThousands(avgKcal)}/logged day`
                            : `Avg ${formatThousands(avgKcal)} kcal/logged day`}
                        </Text>
                        {settings.calorie_goal > 0 ? (
                          <Text
                            size="xs"
                            className="font-tabular"
                            style={{ color: colors.textMuted }}
                          >
                            {compact
                              ? `Goal ${formatThousands(Math.round(settings.calorie_goal))}`
                              : `Goal ${formatThousands(Math.round(settings.calorie_goal))} kcal`}
                          </Text>
                        ) : !compact ? (
                          <Text
                            size="xs"
                            className="font-tabular"
                            style={{ color: colors.textMuted }}
                          >
                            No goal set
                          </Text>
                        ) : null}
                      </Box>
                    ) : (
                      <Text size="xs" className="font-tabular" style={{ color: colors.textMuted }}>
                        No data yet
                      </Text>
                    )}
                  </Box>
                </Box>

                <View className="mt-3">
                  {calorieChartData.length > 0 ? (
                    <TrendChart
                      data={calorieChartData}
                      color={colors.primary}
                      goalValue={settings.calorie_goal > 0 ? settings.calorie_goal : undefined}
                      variant="bars"
                      rangeStart={fromKey}
                      rangeEnd={todayKey}
                      formatValue={formatKcalValue}
                      formatDate={formatChartDate}
                      height={chartHeight}
                      onPointPress={setSelectedKcal}
                      accessibilityLabel={`Calories per day, ${calorieChartData.length} days`}
                    />
                  ) : (
                    caloriesEmptyState
                  )}
                </View>

                {selectedKcal ? (
                  <Box className="mt-2 flex-row flex-wrap items-baseline gap-x-2.5 gap-y-0.5 px-1">
                    <Text size="xs" bold className="font-tabular" style={{ color: colors.text }}>
                      {formatDisplayDate(selectedKcal.date)}
                    </Text>
                    <Text size="xs" bold className="font-tabular" style={{ color: colors.text }}>
                      {Math.round(selectedKcal.value)} kcal
                      {settings.calorie_goal > 0
                        ? selectedKcal.value > settings.calorie_goal
                          ? ` (+${Math.round(selectedKcal.value - settings.calorie_goal)})`
                          : ` (-${Math.round(settings.calorie_goal - selectedKcal.value)})`
                        : ""}
                    </Text>
                  </Box>
                ) : null}
              </Card>

              {/* Macros */}
              <Card variant="elevated" className="p-4">
                <Box className="flex-row items-center gap-2.5">
                  <Box
                    className="h-9 w-9 shrink-0 items-center justify-center rounded-none border"
                    style={{
                      borderWidth: borders.width,
                      borderColor: colors.border,
                      backgroundColor: colors.breakfast,
                    }}
                  >
                    <Feather name="pie-chart" size={18} color={colors.onPrimary} />
                  </Box>
                  <Box className="min-w-0 flex-1">
                    <Text size="md" bold className="" style={{ color: colors.text }}>
                      Macronutrients
                    </Text>
                    {avgMacros ? (
                      <Box className="flex-row flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        <Text
                          size="xs"
                          className="font-tabular"
                          style={{ color: colors.textMuted }}
                        >
                          Avg {avgMacros[macroMetric]}g/logged day
                        </Text>
                        <Text
                          size="xs"
                          className="font-tabular"
                          style={{ color: colors.textMuted }}
                        >
                          {macroMetric === "protein"
                            ? avgMacros.proteinPct
                            : macroMetric === "carbs"
                              ? avgMacros.carbsPct
                              : avgMacros.fatPct}
                          %{compact ? "" : " of macro kcal"}
                        </Text>
                      </Box>
                    ) : null}
                  </Box>
                </Box>

                <Box className="mt-3">
                  <SegmentedControl
                    value={macroMetric}
                    options={MACRO_METRICS}
                    onChange={setMacroMetric}
                  />
                </Box>

                <View className="mt-3">
                  {macroChartData.length > 0 ? (
                    <TrendChart
                      data={macroChartData}
                      color={
                        macroMetric === "protein"
                          ? colors.breakfast
                          : macroMetric === "carbs"
                            ? colors.lunch
                            : colors.dinner
                      }
                      goalValue={
                        macroMetric === "protein" && settings.protein_goal > 0
                          ? settings.protein_goal
                          : macroMetric === "carbs" && settings.carbs_goal > 0
                            ? settings.carbs_goal
                            : macroMetric === "fat" && settings.fat_goal > 0
                              ? settings.fat_goal
                              : undefined
                      }
                      variant="bars"
                      rangeStart={fromKey}
                      rangeEnd={todayKey}
                      formatValue={formatMacroValue}
                      formatDate={formatChartDate}
                      height={chartHeight}
                      onPointPress={setSelectedMacro}
                      accessibilityLabel={`${macroMetric} per day, ${macroChartData.length} days`}
                    />
                  ) : (
                    <EmptyState
                      icon="package"
                      iconColor={colors.primary}
                      title={`No macros logged ${range === "1w" ? "this week" : "in this range"} yet.`}
                      variant="compact"
                    />
                  )}
                </View>

                {selectedMacro ? (
                  <Box className="mt-2 flex-row flex-wrap items-baseline gap-x-2.5 gap-y-0.5 px-1">
                    <Text size="xs" bold className="font-tabular" style={{ color: colors.text }}>
                      {formatDisplayDate(selectedMacro.date)}
                    </Text>
                    <Text size="xs" bold className="font-tabular" style={{ color: colors.text }}>
                      {Math.round(selectedMacro.value)}g
                    </Text>
                  </Box>
                ) : null}

                {avgMacros ? (
                  <Box className="mt-3 border-t border-outline-100 pt-3">
                    <Text
                      size="2xs"
                      bold
                      numberOfLines={1}
                      className="mb-2 font-mono uppercase tracking-widest"
                      style={{ color: colors.textMuted, letterSpacing: 0.06 }}
                    >
                      Average per logged day
                    </Text>
                    <Box className={isWide ? "flex-row gap-2" : "flex-col gap-2"}>
                      {(
                        [
                          {
                            label: "Protein",
                            grams: avgMacros.protein,
                            pct: avgMacros.proteinPct,
                            accent: colors.breakfast,
                          },
                          {
                            label: "Carbs",
                            grams: avgMacros.carbs,
                            pct: avgMacros.carbsPct,
                            accent: colors.lunch,
                          },
                          {
                            label: "Fat",
                            grams: avgMacros.fat,
                            pct: avgMacros.fatPct,
                            accent: colors.dinner,
                          },
                        ] as const
                      ).map((item) => (
                        <Box
                          key={item.label}
                          className="flex-1 items-center rounded-none border p-2.5"
                          style={{
                            borderWidth: borders.width,
                            borderColor: colors.border,
                            backgroundColor: `${item.accent}15`,
                          }}
                        >
                          <Text size="xs" bold style={{ color: item.accent }}>
                            {item.label}
                          </Text>
                          <Box className="flex-row flex-wrap items-baseline justify-center gap-x-2 gap-y-0.5">
                            <Text
                              size="sm"
                              bold
                              className="font-tabular"
                              style={{ color: colors.text }}
                            >
                              {item.grams}g
                            </Text>
                            <Text
                              size="xs"
                              className="font-tabular"
                              style={{ color: colors.textMuted }}
                            >
                              {item.pct}%
                            </Text>
                          </Box>
                        </Box>
                      ))}
                    </Box>
                  </Box>
                ) : null}
              </Card>

              {/* Water */}
              <Card variant="elevated" className="p-4">
                <Box className="flex-row items-center gap-2.5">
                  <Box
                    className="h-9 w-9 shrink-0 items-center justify-center rounded-none border"
                    style={{
                      borderWidth: borders.width,
                      borderColor: colors.border,
                      backgroundColor: colors.water ?? colors.primary,
                    }}
                  >
                    <Feather name="droplet" size={18} color={colors.onPrimary} />
                  </Box>
                  <Box className="min-w-0 flex-1">
                    <Text size="md" bold className="" style={{ color: colors.text }}>
                      Water
                    </Text>
                    <Text
                      size="xs"
                      numberOfLines={2}
                      className="font-tabular"
                      style={{ color: colors.textMuted }}
                    >
                      {settings.water_goal_ml > 0
                        ? `Goal ${formatWaterAmount(settings.water_goal_ml, settings.units)}`
                        : "No goal set"}
                    </Text>
                  </Box>
                </Box>

                <View className="mt-3">
                  {waterChartData.length > 0 ? (
                    <TrendChart
                      data={waterChartData}
                      color={colors.water ?? colors.primary}
                      goalValue={settings.water_goal_ml > 0 ? settings.water_goal_ml : undefined}
                      variant="bars"
                      rangeStart={fromKey}
                      rangeEnd={todayKey}
                      formatValue={formatWaterValue}
                      formatDate={formatChartDate}
                      height={chartHeight}
                      onPointPress={setSelectedWater}
                      accessibilityLabel={`Water per day, ${waterChartData.length} days`}
                    />
                  ) : (
                    <EmptyState
                      icon="droplet"
                      iconColor={colors.water ?? colors.primary}
                      title={`No water logged ${range === "1w" ? "this week" : "in this range"} yet.`}
                      variant="compact"
                    />
                  )}
                </View>

                {selectedWater ? (
                  <Box className="mt-2 flex-row flex-wrap items-baseline gap-x-2.5 gap-y-0.5 px-1">
                    <Text size="xs" bold className="font-tabular" style={{ color: colors.text }}>
                      {formatDisplayDate(selectedWater.date)}
                    </Text>
                    <Text size="xs" bold className="font-tabular" style={{ color: colors.text }}>
                      {formatWaterAmount(selectedWater.value, settings.units)}
                      {settings.water_goal_ml > 0
                        ? selectedWater.value > settings.water_goal_ml
                          ? ` (+${formatWaterAmount(selectedWater.value - settings.water_goal_ml, settings.units)})`
                          : ` (-${formatWaterAmount(settings.water_goal_ml - selectedWater.value, settings.units)})`
                        : ""}
                    </Text>
                  </Box>
                ) : null}
              </Card>
            </Box>
          )}
        </ScrollView>
      </PageContainer>

      <LogWeightModal
        visible={logWeightOpen}
        initialDateKey={editWeightDate ?? undefined}
        onClose={closeLogWeight}
        onSaved={onWeightSaved}
      />
    </Box>
  )
}
