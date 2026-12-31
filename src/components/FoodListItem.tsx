import { memo, useEffect, useRef, useState } from "react"
import { ActivityIndicator, Pressable, View } from "react-native"
import { Feather } from "@expo/vector-icons"
import type { SearchFoodResult } from "@/types"
import { formatNumber } from "@/utils/format"
import { foodSourceLabel } from "@/utils/food-search"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { MacroPills } from "@/components/MacroPills"
import { Plate } from "@/components/Plate"
import { FoodIconBox, FoodMoveButton, foodRowModel } from "@/components/food-row-parts"
import { fonts, borders, radii } from "@/theme"
import { cardStyle } from "@/theme/helpers"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

type Props = {
  food: SearchFoodResult
  onPress: (food: SearchFoodResult) => void
  subtitle?: string
  amount?: number
  /** Instant-add without the dialog. Adds a "+" button on the row. */
  onQuickAdd?: (food: SearchFoodResult, amount?: number) => void
  /** True while this row's quick-add is in flight (shows a spinner). */
  quickAdding?: boolean
  /** Accent for the icon and quick-add; defaults to the theme primary. */
  accentColor?: string
  /**
   * `icon` (default): outline add-circle button. `pill`: filled round button
   * with the accent color, the log-meal quick-log affordance.
   */
  quickAddVariant?: "icon" | "pill"
  /** Whether reorder mode is active (shows move up/down buttons). */
  isReordering?: boolean
  onMoveUp?: () => void
  onMoveDown?: () => void
  canMoveUp?: boolean
  canMoveDown?: boolean
}

export const FoodListItem = memo(function FoodListItem({
  food,
  onPress,
  subtitle,
  amount,
  onQuickAdd,
  quickAdding,
  accentColor,
  quickAddVariant = "icon",
  isReordering = false,
  onMoveUp,
  onMoveDown,
  canMoveUp = false,
  canMoveDown = false,
}: Props) {
  const { colors } = useTheme()
  const { width } = useLayout()
  const narrow = width < 360
  const accent = accentColor ?? colors.primary

  // Receipt flash: when this row's quick-add resolves, the pill shows a
  // check for a beat so the commit is confirmed at the finger, not only in
  // the header arithmetic. Self-contained; no parent wiring needed.
  const [justAdded, setJustAdded] = useState(false)
  const prevAddingRef = useRef(quickAdding ?? false)
  useEffect(() => {
    const wasAdding = prevAddingRef.current
    prevAddingRef.current = quickAdding ?? false
    if (wasAdding && !quickAdding) {
      setJustAdded(true)
      const timer = setTimeout(() => setJustAdded(false), 900)
      return () => clearTimeout(timer)
    }
  }, [quickAdding])

  const { nutrients, portion, prefix } = foodRowModel(food, amount)

  // Accessible name: the exact visible row text (2.5.3 label-in-name), then
  // the calorie figure as data after a comma.
  const macroText = `${formatNumber(nutrients.protein)}g ${formatNumber(nutrients.carbs)}g ${formatNumber(nutrients.fat)}g`
  const kcalText = `${Math.round(nutrients.kcal)} kcal`
  const rowText = subtitle
    ? `${food.name} ${subtitle}`
    : `${food.name} ${prefix}${portion}, ${Math.round(nutrients.kcal)} kcal ${macroText}`

  return (
    <Plate style={{ marginHorizontal: 12, marginBottom: 12 }}>
      <Box
        className="flex-row items-center rounded-none px-3 py-2.5"
        style={{
          ...cardStyle(colors),
          borderLeftWidth: 3,
          borderLeftColor: accent,
        }}
      >
        <Pressable
          className="min-w-0 flex-1 flex-row items-center active:bg-background-100"
          onPress={() => onPress(food)}
          accessibilityRole="button"
          accessibilityLabel={`${rowText}, ${kcalText}`}
        >
          <FoodIconBox food={food} accent={accent} />
          <Box className="min-w-0 flex-1 gap-1">
            <Text
              size="md"
              bold
              className="text-[15.5px] leading-5"
              style={{
                color: colors.text,
                fontFamily: fonts.mono,
                fontWeight: "600",
                letterSpacing: 0,
                flexWrap: "wrap",
              }}
            >
              {food.name}{" "}
            </Text>
            {subtitle ? (
              <Text
                size="xs"
                className="text-[12.5px] leading-4"
                style={{
                  color: colors.textMuted,
                  fontFamily: fonts.mono,
                  textTransform: "uppercase",
                  letterSpacing: 0.4,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {subtitle}
              </Text>
            ) : (
              <View className="flex-row flex-wrap items-center gap-x-1 gap-y-0.5">
                <Text
                  size="xs"
                  className="text-[12.5px] leading-4"
                  style={{
                    color: colors.textMuted,
                    fontFamily: fonts.mono,
                    fontVariant: ["tabular-nums"],
                    textTransform: "uppercase",
                    letterSpacing: 0.4,
                  }}
                >
                  {prefix}
                  {portion},
                </Text>
                {/* Keep the calorie figure on one line. One `Text` element used
                  to wrap between "89" and "kcal" on narrow phones. */}
                <Text
                  size="xs"
                  numberOfLines={1}
                  className="text-[12.5px] leading-4"
                  style={{
                    color: colors.textMuted,
                    fontFamily: fonts.mono,
                    fontVariant: ["tabular-nums"],
                    textTransform: "uppercase",
                    letterSpacing: 0.4,
                  }}
                >
                  {Math.round(nutrients.kcal)} kcal
                </Text>
                <MacroPills
                  protein={nutrients.protein}
                  carbs={nutrients.carbs}
                  fat={nutrients.fat}
                  size="xs"
                />
                <Text
                  size="xs"
                  numberOfLines={1}
                  className="text-[11px] leading-4"
                  style={{
                    color: colors.textMuted,
                    fontFamily: fonts.mono,
                    textTransform: "uppercase",
                    letterSpacing: 0.4,
                  }}
                >
                  · {foodSourceLabel(food)}
                </Text>
              </View>
            )}
          </Box>
        </Pressable>
        {isReordering ? (
          <Box className="ml-2 flex-row items-center gap-1.5">
            <FoodMoveButton
              name={food.name}
              direction="up"
              disabled={!canMoveUp}
              onPress={onMoveUp}
              size={44}
            />
            <FoodMoveButton
              name={food.name}
              direction="down"
              disabled={!canMoveDown}
              onPress={onMoveDown}
              size={44}
            />
          </Box>
        ) : onQuickAdd ? (
          quickAddVariant === "pill" ? (
            <Plate style={{ marginLeft: 8 }}>
              <Pressable
                onPress={() => onQuickAdd(food, amount)}
                disabled={quickAdding}
                hitSlop={6}
                className="flex-row items-center justify-center rounded-none px-2.5 py-1.5 active:bg-background-100"
                style={{
                  backgroundColor: accent,
                  borderWidth: borders.width,
                  borderColor: accent,
                  borderRadius: radii.none,
                  minHeight: 44,
                  minWidth: 44,
                  paddingHorizontal: narrow ? 0 : undefined,
                  boxShadow: "none",
                  elevation: 0,
                }}
                accessibilityRole="button"
                accessibilityLabel={`Add ${portion} of ${food.name} to diary`}
              >
                {quickAdding ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : narrow ? (
                  <Feather name={justAdded ? "check" : "plus"} size={18} color={colors.onPrimary} />
                ) : (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                    <Feather
                      name={justAdded ? "check" : "plus"}
                      size={16}
                      color={colors.onPrimary}
                    />
                    <Text
                      size="xs"
                      bold
                      className="text-[12px] leading-4"
                      style={{
                        color: colors.onPrimary,
                        fontFamily: fonts.mono,
                        fontVariant: ["tabular-nums"],
                        textTransform: "uppercase",
                        letterSpacing: 0.4,
                      }}
                    >
                      {portion}
                    </Text>
                  </View>
                )}
              </Pressable>
            </Plate>
          ) : (
            <Pressable
              onPress={() => onQuickAdd(food, amount)}
              disabled={quickAdding}
              className="items-center justify-center"
              style={{
                minWidth: 44,
                minHeight: 44,
                borderWidth: borders.width,
                borderColor: "transparent",
                borderRadius: radii.none,
                backgroundColor: "transparent",
                boxShadow: "none",
                elevation: 0,
              }}
              accessibilityRole="button"
              accessibilityLabel={`Add ${food.name} to diary`}
            >
              {quickAdding ? (
                <ActivityIndicator size="small" color={accent} />
              ) : (
                <Feather name="plus-circle" size={24} color={accent} />
              )}
            </Pressable>
          )
        ) : (
          <Feather name="chevron-right" size={18} color={colors.textMuted} />
        )}
      </Box>
    </Plate>
  )
})
