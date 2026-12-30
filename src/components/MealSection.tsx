import { memo, useState } from "react"
import { Pressable, View } from "react-native"
import { Feather } from "@expo/vector-icons"
import type { DiaryEntry, MealType } from "@/types"
import { DiaryEntryRow } from "@/components/DiaryEntryRow"
import { IconWell } from "@/components/IconWell"
import { MacroPills } from "@/components/MacroPills"
import { Plate } from "@/components/Plate"
import { MEAL_LABELS, MEAL_ICONS } from "@/utils/meals"
import { formatEntryAmount } from "@/utils/food-display"
import { Box } from "@ui/box"
import { Text } from "@ui/text"
import { useTheme } from "@/hooks/useTheme"
import { fonts, borders, radii, chipTint, barHighlight } from "@/theme"

type Props = {
  mealType: MealType
  entries: DiaryEntry[]
  mealGoal?: number
  /** Changes with the selected date so expanded state resets between days. */
  dateKey: string
  onAdd: (mealType: MealType) => void
  onEdit: (entryId: string) => void
  onDelete: (id: string) => void
  onSaveAsMeal?: (mealType: MealType) => void
}

export const MealSection = memo(function MealSection({
  mealType,
  entries,
  mealGoal,
  dateKey,
  onAdd,
  onEdit,
  onDelete,
  onSaveAsMeal,
}: Props) {
  const { colors } = useTheme()
  // Collapsed by default on all devices so the diary is scannable.
  // The user expands the meal they touched. Last expansion is per mount;
  // date change resets to collapsed so every day starts at summary height.
  const [expanded, setExpanded] = useState(() => false)
  const [prevDateKey, setPrevDateKey] = useState(dateKey)
  if (dateKey !== prevDateKey) {
    setPrevDateKey(dateKey)
    setExpanded(false)
  }
  const accent = colors[mealType]
  const totalKcal = entries.reduce((s, e) => s + e.kcal, 0)
  const goal = mealGoal && mealGoal > 0 ? mealGoal : undefined
  const remainingKcal = goal ? Math.max(goal - totalKcal, 0) : null
  const overKcal = goal && totalKcal > goal ? totalKcal - goal : null

  const totalProtein = entries.reduce((s, e) => s + (e.protein || 0), 0)
  const totalCarbs = entries.reduce((s, e) => s + (e.carbs || 0), 0)
  const totalFat = entries.reduce((s, e) => s + (e.fat || 0), 0)

  return (
    <Plate style={{ marginBottom: 12 }}>
      <Box
        className="meal-card overflow-hidden p-0"
        style={{
          backgroundColor: colors.surface,
          borderWidth: borders.width,
          borderColor: colors.border,
          borderRadius: 0,
        }}
      >
        {/* Header: icon + title on one line, kcal + add on the right. The 3px
          accent rule closes the tinted band instead of a separate top strip. */}
        <Box
          className="flex-row items-center justify-between gap-2.5 px-3 py-2.5"
          style={{
            backgroundColor: `${accent}26`,
            borderBottomWidth: 3,
            borderBottomColor: accent,
          }}
        >
          <Pressable
            onPress={() => {
              if (entries.length === 0) onAdd(mealType)
              else setExpanded((v) => !v)
            }}
            className="min-w-0 flex-1 cursor-pointer flex-row items-center gap-2.5"
            accessibilityRole="button"
            accessibilityLabel={`${MEAL_LABELS[mealType]} ${Math.round(totalKcal)} kcal, ${entries.length} ${entries.length === 1 ? "item" : "items"}`}
            accessibilityState={entries.length > 0 ? { expanded } : undefined}
            accessibilityHint="Toggles meal details or adds food"
          >
            <IconWell icon={MEAL_ICONS[mealType]} accent={accent} size={40} />

            <Box className="min-w-0 flex-1 gap-1">
              <Box className="flex-row items-baseline justify-between gap-2">
                <Box className="flex-row items-center gap-1">
                  <Text
                    size="sm"
                    bold
                    className="text-[13px] uppercase"
                    style={{ letterSpacing: 0.06, fontFamily: fonts.mono, color: accent }}
                  >
                    {MEAL_LABELS[mealType]}
                  </Text>
                  {entries.length > 0 ? (
                    <Feather
                      name={expanded ? "chevron-up" : "chevron-down"}
                      size={12}
                      color={colors.textMuted}
                      aria-hidden
                    />
                  ) : null}
                </Box>
                <Text
                  size="sm"
                  bold
                  className="font-tabular text-[15px]"
                  style={{ color: colors.text }}
                >
                  {Math.round(totalKcal)}{" "}
                  <Text
                    size="2xs"
                    className="font-normal tracking-wider"
                    style={{ color: colors.textMuted }}
                  >
                    kcal
                  </Text>
                </Text>
              </Box>

              {entries.length > 0 ? (
                <View style={{ marginTop: 2 }}>
                  <MacroPills protein={totalProtein} carbs={totalCarbs} fat={totalFat} size="xs" />
                </View>
              ) : null}
            </Box>
          </Pressable>

          <View
            style={{
              width: 1.5,
              backgroundColor: colors.border,
              alignSelf: "stretch",
              opacity: 0.6,
            }}
          />

          <Pressable
            className="shrink-0 cursor-pointer items-center justify-center rounded-none hover:opacity-90 active:bg-background-100"
            style={{
              backgroundColor: accent,
              borderWidth: borders.width,
              borderColor: colors.border,
              minHeight: 44,
              minWidth: 44,
            }}
            onPress={() => onAdd(mealType)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Add food to ${MEAL_LABELS[mealType]}`}
          >
            <Feather name="plus" size={20} color={colors.onPrimary} />
          </Pressable>
        </Box>

        {/* Goal track and budget badge share one row below the header */}
        {goal ? (
          <Box
            className={`flex-row items-center gap-2.5 px-3 pt-2.5 ${
              entries.length > 0 && !expanded ? "pb-2" : "pb-2.5"
            }`}
          >
            <View
              accessible={true}
              accessibilityRole="progressbar"
              accessibilityLabel={`${MEAL_LABELS[mealType]} calorie progress`}
              accessibilityValue={{
                min: 0,
                max: Math.round(goal),
                now: Math.round(Math.max(0, totalKcal)),
              }}
              className="min-w-0 flex-1 overflow-hidden"
              style={{
                borderWidth: borders.width,
                borderColor: colors.border,
                borderRadius: radii.none,
                height: 14,
                backgroundColor: chipTint(accent, 0.18),
              }}
            >
              <View
                style={{
                  width: `${Math.min((totalKcal / goal) * 100, 100)}%`,
                  height: "100%",
                  backgroundColor: overKcal ? colors.warning : accent,
                  ...barHighlight,
                }}
              />
            </View>
            <View
              className="shrink-0 px-2.5 py-1"
              style={{
                borderWidth: borders.width,
                borderColor: overKcal ? colors.warning : accent,
                backgroundColor: overKcal ? chipTint(colors.warning) : chipTint(accent),
                borderRadius: radii.none,
                minHeight: 28,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                size="2xs"
                bold
                className="font-mono uppercase"
                style={{
                  fontSize: 12,
                  letterSpacing: 0.04,
                  color: overKcal ? colors.warning : accent,
                  fontFamily: fonts.mono,
                }}
              >
                {overKcal
                  ? `+${Math.round(overKcal)} over`
                  : `${Math.round(remainingKcal ?? 0)} left`}
              </Text>
            </View>
          </Box>
        ) : null}

        {!expanded && entries.length > 0 ? (
          <Pressable
            onPress={() => setExpanded(true)}
            className={`cursor-pointer gap-1 px-3 pb-2.5 ${goal ? "pt-0" : "pt-2"}`}
            accessibilityRole="button"
            accessibilityLabel={`Expand ${MEAL_LABELS[mealType]}`}
          >
            {entries.slice(0, 2).map((entry) => (
              <Box key={entry.id} className="flex-row items-center justify-between">
                <Box className="min-w-0 flex-1 flex-row items-center gap-2 pr-2">
                  <Text
                    size="xs"
                    numberOfLines={1}
                    className="shrink font-mono"
                    style={{ color: colors.text, fontFamily: fonts.mono, fontSize: 13 }}
                  >
                    {entry.food_name}
                  </Text>
                  <Text
                    size="2xs"
                    numberOfLines={1}
                    className="shrink-0 font-mono"
                    style={{
                      color: accent,
                      fontFamily: fonts.mono,
                      fontSize: 12,
                      fontWeight: "600",
                    }}
                  >
                    {formatEntryAmount(entry)}
                  </Text>
                </Box>
                <Text
                  size="xs"
                  numberOfLines={1}
                  className="ml-2 shrink-0 font-mono"
                  style={{
                    color: colors.textMuted,
                    fontFamily: fonts.mono,
                    fontVariant: ["tabular-nums"] as never,
                    fontSize: 13,
                  }}
                >
                  {Math.round(entry.kcal)} kcal
                </Text>
              </Box>
            ))}
            {entries.length > 2 ? (
              <Text
                size="2xs"
                className="font-mono uppercase"
                style={{
                  color: colors.textMuted,
                  fontFamily: fonts.mono,
                  fontSize: 12,
                  letterSpacing: 0.04,
                }}
              >
                +{entries.length - 2} more
              </Text>
            ) : null}
          </Pressable>
        ) : null}

        {expanded && entries.length > 0 ? (
          <Box className="border-t border-outline-100 px-1.5 pb-2 pt-1.5">
            {entries.map((entry) => (
              <DiaryEntryRow
                key={`${dateKey}-${entry.id}`}
                entry={entry}
                accentColor={accent}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
            {onSaveAsMeal ? (
              <Pressable
                onPress={() => onSaveAsMeal(mealType)}
                accessibilityRole="button"
                accessibilityLabel={`Save ${MEAL_LABELS[mealType]} as a reusable meal`}
                className="mx-1.5 mt-2 flex-row items-center justify-center gap-2 border px-3 py-2 active:bg-background-100"
                style={{
                  minHeight: 44,
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  backgroundColor: colors.surfaceAlt,
                  borderRadius: radii.none,
                }}
              >
                <Feather name="bookmark" size={14} color={colors.text} />
                <Text
                  size="xs"
                  bold
                  className="font-mono uppercase"
                  style={{ color: colors.text, fontFamily: fonts.mono, letterSpacing: 0.05 }}
                >
                  Save as meal
                </Text>
              </Pressable>
            ) : null}
          </Box>
        ) : null}
      </Box>
    </Plate>
  )
})
