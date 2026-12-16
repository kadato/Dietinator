import { memo } from "react"
import { borders, plateShadow } from "@/theme"
import { ActivityIndicator, Pressable, View } from "react-native"
import { Feather } from "@expo/vector-icons"
import type { FoodNutrients, Meal } from "@/types"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { MacroPills } from "@/components/MacroPills"
import { Box } from "@ui/box"
import { Text } from "@ui/text"
import { Plate } from "@/components/Plate"

type Props = {
  meal: Meal
  totals?: FoodNutrients
  onPress: () => void
  onLog?: () => void
  onEdit?: () => void
  onDuplicate?: () => void
  onDelete?: () => void
  logging?: boolean
  accentColor?: string
}

export const MealListItem = memo(function MealListItem({
  meal,
  totals,
  onPress,
  onLog,
  onEdit,
  onDuplicate,
  onDelete,
  logging = false,
  accentColor,
}: Props) {
  const { colors } = useTheme()
  const { width } = useLayout()
  // Phones give the action buttons their own row. Three 36px buttons beside
  // the copy left too little width for the meal name and macro pills.
  const stackedActions = width < 480
  const accent = accentColor ?? colors.primary

  const kcal = Math.round(totals?.kcal ?? 0)
  const protein = totals?.protein ?? 0
  const carbs = totals?.carbs ?? 0
  const fat = totals?.fat ?? 0
  const foodCount = meal.items.length === 1 ? "1 food" : `${meal.items.length} foods`

  return (
    <Plate style={{ marginHorizontal: 12, marginBottom: 12 }}>
      <Box
        className={`rounded-none px-4 py-3.5 ${
          stackedActions ? "flex-col gap-2" : "flex-row items-center gap-2"
        }`}
        style={{
          borderWidth: borders.width,
          borderColor: colors.border,
          borderLeftWidth: 3,
          borderLeftColor: accent,
          backgroundColor: colors.surface,
        }}
      >
        <Pressable
          className={`min-w-0 flex-row items-center gap-3 active:bg-background-100 ${
            stackedActions ? "w-full" : "flex-1"
          }`}
          onPress={onPress}
          disabled={logging}
          // No aria-label: the accessible name is the visible row text, which always
          // satisfies 2.5.3 label-in-name.
          accessibilityRole="button"
        >
          <Box
            className="h-11 w-11 shrink-0 items-center justify-center rounded-none border"
            style={{
              backgroundColor: accent,
              borderWidth: borders.width,
              borderColor: colors.border,
            }}
          >
            {logging ? (
              <ActivityIndicator size="small" color={colors.onPrimary} />
            ) : (
              <Feather name="shopping-bag" size={21} color={colors.onPrimary} />
            )}
          </Box>
          <Box className="min-w-0 flex-1">
            <Text
              size="md"
              bold
              className="text-[15.5px] leading-5"
              style={{ color: colors.text, flexWrap: "wrap" }}
            >
              {meal.name}{" "}
            </Text>
            <View className="mt-1 min-w-0 flex-row flex-wrap items-center gap-1.5">
              <Text
                size="xs"
                className="font-tabular text-[12.5px]"
                style={{ color: colors.textMuted }}
              >
                {foodCount}, {kcal} kcal
              </Text>
              {totals ? <MacroPills protein={protein} carbs={carbs} fat={fat} size="xs" /> : null}
            </View>
          </Box>
        </Pressable>

        <Box
          className={stackedActions ? "flex-row justify-end gap-2" : "flex-row items-center gap-2"}
        >
          {onLog ? (
            <Pressable
              onPress={onLog}
              disabled={logging}
              hitSlop={8}
              className="h-9 w-9 items-center justify-center rounded-none"
              style={{
                backgroundColor: accent,
                borderWidth: borders.width,
                borderColor: colors.border,
                ...plateShadow(colors),
              }}
              accessibilityRole="button"
              accessibilityLabel={`Log ${meal.name}`}
            >
              {logging ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Feather name="plus" size={20} color={colors.onPrimary} />
              )}
            </Pressable>
          ) : null}

          {onEdit ? (
            <Pressable
              onPress={onEdit}
              hitSlop={8}
              className="h-9 w-9 items-center justify-center rounded-none active:bg-background-200"
              accessibilityRole="button"
              accessibilityLabel={`Edit ${meal.name}`}
              style={{ backgroundColor: colors.surfaceAlt }}
            >
              <Feather name="edit-2" size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}

          {onDuplicate ? (
            <Pressable
              onPress={onDuplicate}
              hitSlop={8}
              className="h-9 w-9 items-center justify-center rounded-none active:bg-background-200"
              accessibilityRole="button"
              accessibilityLabel={`Duplicate ${meal.name}`}
              style={{ backgroundColor: colors.surfaceAlt }}
            >
              <Feather name="copy" size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}

          {onDelete ? (
            <Pressable
              onPress={onDelete}
              hitSlop={6}
              className="h-8 w-8 items-center justify-center rounded-none"
              style={{ backgroundColor: `${colors.danger}14` }}
              accessibilityRole="button"
              accessibilityLabel={`Delete ${meal.name}`}
            >
              <Feather name="trash-2" size={15} color={colors.danger} />
            </Pressable>
          ) : null}
        </Box>
      </Box>
    </Plate>
  )
})
