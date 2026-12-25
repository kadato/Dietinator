import { memo, useEffect, useRef, useState } from "react"
import { View, Text, StyleSheet, Pressable } from "react-native"
import { Feather } from "@expo/vector-icons"
import { useTheme } from "@/hooks/useTheme"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { useLayout } from "@/hooks/useLayout"
import { usePressedState } from "@/hooks/usePressedState"
import { formatThousands } from "@/utils/format"
import { DAILY_RECOMMENDED_INTAKE } from "@/utils/nutrients"
import type { AppSettings, FoodNutrients } from "@/types"
import {
  spacing,
  fonts,
  type ColorPalette,
  borders,
  radii,
  voltOf,
  onVoltOf,
  barTrackStyle,
  barHighlight,
} from "@/theme"
import { Plate } from "@/components/Plate"

type MicroKey =
  "fiber" | "sugar" | "saturated_fat" | "sodium" | "potassium" | "calcium" | "iron" | "vitamin_c"

const MICRO_ROWS: { key: MicroKey; label: string }[] = [
  { key: "fiber", label: "Dietary Fiber" },
  { key: "sugar", label: "Sugars" },
  { key: "saturated_fat", label: "Saturated Fat" },
  { key: "sodium", label: "Sodium" },
  { key: "potassium", label: "Potassium" },
  { key: "calcium", label: "Calcium" },
  { key: "iron", label: "Iron" },
  { key: "vitamin_c", label: "Vitamin C" },
]

type Props = {
  currentDayNutrients: FoodNutrients
  itemNutrients: FoodNutrients
  settings: AppSettings
}

type MacroCompareRowProps = {
  label: string
  current: number
  added: number
  goal: number
  color: string
  styles: ReturnType<typeof createStyles>
  colors: ColorPalette
}

const MacroCompareRow = memo(function MacroCompareRow({
  label,
  current,
  added,
  goal,
  color,
  styles,
  colors,
}: MacroCompareRowProps) {
  const projected = current + added
  const remaining = goal > 0 ? goal - projected : 0
  const over = goal > 0 && projected > goal ? projected - goal : 0
  const currentPct = goal > 0 ? Math.min((current / goal) * 100, 100) : 0
  const addedPct = goal > 0 ? Math.min((added / goal) * 100, Math.max(100 - currentPct, 0)) : 0
  const iconName: keyof typeof Feather.glyphMap =
    label === "Protein" ? "zap" : label === "Carbs" ? "box" : "droplet"

  return (
    <View style={styles.macroRow}>
      <View style={styles.macroRowHeader}>
        <View style={styles.labelGroup}>
          <View style={[styles.iconBox, { backgroundColor: color, borderColor: colors.border }]}>
            <Feather name={iconName} size={13} color={colors.onPrimary} />
          </View>
          <Text style={[styles.macroLabel, { color }]}>{label}</Text>
        </View>

        <View style={styles.projectedGroup}>
          <Text style={styles.macroProjected} numberOfLines={1}>
            {Math.round(projected)}g
            {goal > 0 ? <Text style={styles.macroGoal}> of {Math.round(goal)}g</Text> : null}
          </Text>
          {goal > 0 ? (
            <View
              style={[
                styles.budgetBadge,
                {
                  backgroundColor: over > 0 ? `${colors.danger}14` : `${color}14`,
                  borderColor: over > 0 ? colors.danger : color,
                },
              ]}
            >
              <Text style={[styles.budgetBadgeText, { color: over > 0 ? colors.danger : color }]}>
                {over > 0 ? `+${Math.round(over)}g over` : `${Math.round(remaining)}g left`}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {goal > 0 ? (
        <View style={styles.barTrack}>
          <View
            style={[
              styles.barSegment,
              {
                width: `${currentPct}%`,
                backgroundColor: color,
                opacity: 0.35,
              },
            ]}
          />
          <View
            style={[
              styles.barSegment,
              {
                width: `${addedPct}%`,
                backgroundColor: over > 0 ? colors.danger : color,
              },
            ]}
          />
        </View>
      ) : null}
    </View>
  )
})

const MicroCompareRow = memo(function MicroCompareRow({
  label,
  current,
  added,
  unit,
  rdi,
  styles,
  colors,
}: {
  label: string
  current: number
  added: number
  unit: string
  rdi: number
  styles: ReturnType<typeof createStyles>
  colors: ColorPalette
}) {
  const projected = current + added
  const currentRdiPct = Math.round((current / rdi) * 100)
  const projectedRdiPct = Math.round((projected / rdi) * 100)
  const addedRdiPct = projectedRdiPct - currentRdiPct

  return (
    <View style={styles.microRow}>
      <View style={styles.microHeader}>
        <Text style={styles.microLabel}>{label}</Text>
        <Text style={styles.microValues}>
          {Math.round(current * 10) / 10} <Text style={styles.arrowText}>→</Text>{" "}
          <Text style={styles.microProjected}>
            {Math.round(projected * 10) / 10} {unit}
          </Text>{" "}
          <Text style={styles.microAdded}>
            [+{Math.round(added * 10) / 10} {unit}]
          </Text>
        </Text>
      </View>

      <View style={styles.microBarTrack}>
        <View
          style={[
            styles.microBarSegment,
            {
              width: `${Math.min(currentRdiPct, 100)}%`,
              backgroundColor: colors.primary,
              opacity: 0.45,
            },
          ]}
        />
        <View
          style={[
            styles.microBarSegment,
            {
              width: `${Math.min(addedRdiPct, Math.max(100 - currentRdiPct, 0))}%`,
              backgroundColor: colors.primary,
            },
          ]}
        />
      </View>
      <Text style={styles.rdiSub}>
        {projectedRdiPct}% of {rdi} {unit} daily recommendation
      </Text>
    </View>
  )
})

export const DailyImpactCard = memo(function DailyImpactCard({
  currentDayNutrients,
  itemNutrients,
  settings,
}: Props) {
  const { colors } = useTheme()
  const styles = useThemedStyles(createStyles)
  const { width } = useLayout()
  const narrow = width < 360
  const [showMicros, setShowMicros] = useState(false)
  const accordionPress = usePressedState()

  const currentKcal = Math.round(currentDayNutrients.kcal)
  const addedKcal = Math.round(itemNutrients.kcal)
  const projectedKcal = currentKcal + addedKcal
  const goalKcal = Math.round(settings.calorie_goal)
  const remainingKcal = goalKcal > 0 ? Math.max(goalKcal - projectedKcal, 0) : null
  const overKcal = goalKcal > 0 && projectedKcal > goalKcal ? projectedKcal - goalKcal : null

  // Receipt flash: when the projection changes, for example when a quick-add landed, the
  // badge inverts to solid ink for a beat. Emphasis comes from invert, not motion,
  // so Reduce Motion needs no special casing.
  const [badgeFlash, setBadgeFlash] = useState(false)
  const prevProjectedRef = useRef(projectedKcal)
  useEffect(() => {
    if (prevProjectedRef.current !== projectedKcal) {
      prevProjectedRef.current = projectedKcal
      setBadgeFlash(true)
      const timer = setTimeout(() => setBadgeFlash(false), 400)
      return () => clearTimeout(timer)
    }
  }, [projectedKcal])

  const currentKcalPct = goalKcal > 0 ? Math.min((currentKcal / goalKcal) * 100, 100) : 0
  const addedKcalPct =
    goalKcal > 0 ? Math.min((addedKcal / goalKcal) * 100, Math.max(100 - currentKcalPct, 0)) : 0

  const hasMicros = MICRO_ROWS.some(({ key }) => Boolean(itemNutrients[key]))

  return (
    <Plate>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.headerTitleWrap}>
            <View style={styles.headerIconBox}>
              <Feather name="bar-chart-2" size={14} color={colors.onPrimary} />
            </View>
            <Text style={styles.cardTitle}>Daily budget impact</Text>
          </View>
        </View>

        <View style={styles.calorieHero}>
          <View style={styles.calorieTopRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.heroLabel}>After logging</Text>
              <Text
                style={[styles.heroBig, narrow && { fontSize: 21 }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
              >
                {formatThousands(projectedKcal)} <Text style={styles.heroBigUnit}>kcal</Text>
              </Text>
            </View>

            {goalKcal > 0 ? (
              <View
                style={[
                  styles.calorieBadge,
                  {
                    backgroundColor: badgeFlash
                      ? voltOf(colors)
                      : overKcal
                        ? colors.danger
                        : colors.primary,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.calorieBadgeText,
                    {
                      color: badgeFlash ? onVoltOf(colors) : colors.onPrimary,
                    },
                  ]}
                >
                  {overKcal
                    ? `+${formatThousands(overKcal)} over`
                    : `${formatThousands(remainingKcal ?? 0)} left`}
                </Text>
              </View>
            ) : null}
          </View>

          {goalKcal > 0 ? (
            <View style={styles.heroBarTrack}>
              <View
                style={[
                  styles.heroBarSegment,
                  {
                    width: `${currentKcalPct}%`,
                    backgroundColor: colors.primary,
                    opacity: 0.45,
                  },
                ]}
              />
              <View
                style={[
                  styles.heroBarSegment,
                  {
                    width: `${addedKcalPct}%`,
                    backgroundColor: overKcal ? colors.danger : colors.primary,
                  },
                ]}
              />
            </View>
          ) : null}
        </View>

        <View style={styles.macrosSection}>
          <MacroCompareRow
            label="Protein"
            current={currentDayNutrients.protein}
            added={itemNutrients.protein}
            goal={settings.protein_goal}
            color={colors.breakfast}
            styles={styles}
            colors={colors}
          />
          <MacroCompareRow
            label="Carbs"
            current={currentDayNutrients.carbs}
            added={itemNutrients.carbs}
            goal={settings.carbs_goal}
            color={colors.lunch}
            styles={styles}
            colors={colors}
          />
          <MacroCompareRow
            label="Fat"
            current={currentDayNutrients.fat}
            added={itemNutrients.fat}
            goal={settings.fat_goal}
            color={colors.dinner}
            styles={styles}
            colors={colors}
          />
        </View>

        {hasMicros ? (
          <View style={styles.microsAccordion}>
            <Pressable
              onPress={() => setShowMicros((v) => !v)}
              onPressIn={accordionPress.onPressIn}
              onPressOut={accordionPress.onPressOut}
              style={[
                styles.accordionBtn,
                accordionPress.pressed && { backgroundColor: colors.surfaceAlt },
              ]}
              accessibilityRole="button"
            >
              <View style={styles.accordionLeft}>
                <Feather name="sun" size={14} color={colors.textMuted} aria-hidden />
                <Text style={styles.accordionTitle}>Micronutrient and sub-macro impact</Text>
              </View>
              <Feather
                name={showMicros ? "chevron-up" : "chevron-down"}
                size={16}
                color={colors.textMuted}
                aria-hidden
              />
            </Pressable>

            {showMicros ? (
              <View style={styles.microsList}>
                {MICRO_ROWS.map(({ key, label }) => {
                  const added = itemNutrients[key]
                  if (added === undefined) return null
                  const rdi = DAILY_RECOMMENDED_INTAKE[key]
                  return (
                    <MicroCompareRow
                      key={key}
                      label={label}
                      current={currentDayNutrients[key] ?? 0}
                      added={added}
                      unit={rdi.unit}
                      rdi={rdi.value}
                      styles={styles}
                      colors={colors}
                    />
                  )
                })}
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </Plate>
  )
})

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.primary,
      padding: spacing.md,
      boxShadow: "none",
      elevation: 0,
    },
    cardHeader: {
      marginBottom: spacing.sm,
    },
    headerTitleWrap: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    headerIconBox: {
      width: 24,
      height: 24,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      backgroundColor: colors.primary,
      alignItems: "center",
      justifyContent: "center",
      boxShadow: "none",
      elevation: 0,
    },
    cardTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.text,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    calorieHero: {
      backgroundColor: `${colors.primary}26`,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.primary,
      borderBottomWidth: 4,
      borderBottomColor: colors.primary,
      padding: spacing.md,
      boxShadow: "none",
      elevation: 0,
    },
    calorieTopRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      gap: spacing.sm,
      flexWrap: "wrap",
    },
    heroLabel: {
      fontSize: 11,
      color: colors.textMuted,
      fontWeight: "700",
      textTransform: "uppercase",
      letterSpacing: 0.6,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
    },
    heroBig: {
      fontSize: 34,
      fontWeight: "800",
      color: colors.text,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      letterSpacing: 0.2,
      marginTop: 2,
    },
    heroBigUnit: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.textMuted,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
    },
    calorieBadge: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.none,
      borderWidth: borders.width,
      boxShadow: "none",
      elevation: 0,
      flexShrink: 0,
      alignSelf: "flex-start",
      maxWidth: "44%",
    },
    calorieBadgeText: {
      fontSize: 12,
      fontWeight: "800",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    heroBarTrack: {
      height: 14,
      flexDirection: "row",
      marginTop: 8,
      ...barTrackStyle(colors),
      backgroundColor: colors.surface,
    },
    heroBarSegment: {
      height: "100%",
      borderRadius: radii.none,
      ...barHighlight,
    },
    macrosSection: {
      gap: spacing.sm,
    },
    macroRow: {
      gap: 4,
      borderRadius: radii.none,
    },
    macroRowHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: spacing.xs,
      flexWrap: "wrap",
    },
    labelGroup: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
    },
    iconBox: {
      width: 24,
      height: 24,
      borderRadius: radii.none,
      borderWidth: borders.width,
      alignItems: "center",
      justifyContent: "center",
      boxShadow: "none",
      elevation: 0,
    },
    macroLabel: {
      fontSize: 13,
      fontWeight: "700",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    macroProjected: {
      fontSize: 16,
      fontWeight: "800",
      color: colors.text,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      flexShrink: 1,
      textAlign: "right",
    },
    macroGoal: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.textMuted,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
    },
    projectedGroup: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      flexShrink: 1,
      flexWrap: "wrap",
      justifyContent: "flex-end",
    },
    arrowText: {
      color: colors.textMuted,
      fontSize: 11,
      fontFamily: fonts.mono,
    },
    budgetBadge: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: radii.none,
      borderWidth: borders.width,
      boxShadow: "none",
      elevation: 0,
    },
    budgetBadgeText: {
      fontSize: 12,
      fontWeight: "700",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    barTrack: {
      height: 12,
      flexDirection: "row",
      ...barTrackStyle(colors),
    },
    barSegment: {
      height: "100%",
      borderRadius: radii.none,
      ...barHighlight,
    },
    microsAccordion: {
      marginTop: spacing.sm,
      borderTopWidth: 1.5,
      borderTopColor: colors.border,
      paddingTop: spacing.xs,
    },
    accordionBtn: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
      minHeight: 44,
      paddingVertical: spacing.xs,
      borderRadius: radii.none,
    },
    accordionLeft: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    accordionTitle: {
      flexShrink: 1,
      fontSize: 13,
      fontWeight: "700",
      color: colors.textMuted,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
    },
    microsList: {
      gap: spacing.sm,
      marginTop: spacing.xs,
      paddingTop: spacing.xs,
    },
    microRow: {
      gap: 2,
      borderRadius: radii.none,
    },
    microHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    microLabel: {
      fontSize: 11,
      color: colors.text,
      fontWeight: "700",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    microValues: {
      fontSize: 11,
      color: colors.textMuted,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    microProjected: {
      fontWeight: "700",
      color: colors.text,
      fontFamily: fonts.mono,
    },
    microAdded: {
      fontWeight: "700",
      color: colors.primary,
      fontFamily: fonts.mono,
    },
    microBarTrack: {
      height: 8,
      flexDirection: "row",
      marginTop: 4,
      ...barTrackStyle(colors),
    },
    microBarSegment: {
      height: "100%",
      borderRadius: radii.none,
      ...barHighlight,
    },
    rdiSub: {
      fontSize: 11,
      color: colors.textMuted,
      marginTop: 1,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
  })
