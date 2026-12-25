import { Pressable } from "react-native"
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons"
import type { SearchFoodResult } from "@/types"
import { displayUnit } from "@/utils/food-display"
import { formatNumber } from "@/utils/format"
import { isPerGramNutrients, nutrientsForAmount } from "@/utils/nutrients"
import { getFoodIcon } from "@/utils/food-icon"
import { useTheme } from "@/hooks/useTheme"
import { borders, radii } from "@/theme"
import { Box } from "@ui/box"

export function foodRowModel(food: SearchFoodResult, amount?: number) {
  const unit = food.base_unit || "g"
  const perGram = isPerGramNutrients(food.nutrients, unit, food.serving.serving_quantity)
  const effectiveAmount =
    amount !== undefined
      ? amount
      : food.last_amount && food.last_amount > 0
        ? food.last_amount
        : undefined

  const nutrients =
    effectiveAmount !== undefined
      ? nutrientsForAmount(food.nutrients, food.serving, effectiveAmount, unit)
      : {
          kcal: perGram ? Math.round(food.nutrients.kcal * 100) : Math.round(food.nutrients.kcal),
          protein: perGram ? food.nutrients.protein * 100 : food.nutrients.protein,
          carbs: perGram ? food.nutrients.carbs * 100 : food.nutrients.carbs,
          fat: perGram ? food.nutrients.fat * 100 : food.nutrients.fat,
        }

  const portion =
    effectiveAmount !== undefined
      ? `${formatNumber(effectiveAmount)}${displayUnit(unit)}`
      : perGram
        ? `100${displayUnit(unit)}`
        : `${formatNumber(food.serving.amount)}${displayUnit(unit)}`

  const prefix = food.producer?.trim() ? `${food.producer.trim()}, ` : ""

  return { nutrients, portion, prefix }
}

export function FoodIconBox({ food, accent }: { food: SearchFoodResult; accent: string }) {
  const { colors } = useTheme()
  return (
    <Box
      className="mr-3 h-10 w-10 shrink-0 items-center justify-center rounded-none"
      style={{
        borderWidth: borders.width,
        borderColor: colors.border,
        borderRadius: radii.none,
        backgroundColor: accent,
        boxShadow: "none",
        elevation: 0,
      }}
    >
      <MaterialCommunityIcons
        name={getFoodIcon(food.name, food.nutrients)}
        size={24}
        color={colors.onPrimary}
      />
    </Box>
  )
}

type MoveButtonProps = {
  name: string
  direction: "up" | "down"
  disabled: boolean
  onPress?: () => void
  size?: number
  iconSize?: number
  disabledOpacity?: number
  activeClassName?: string
}

export function FoodMoveButton({
  name,
  direction,
  disabled,
  onPress,
  size = 44,
  iconSize = 18,
  disabledOpacity = 0.3,
  activeClassName = "active:bg-background-200",
}: MoveButtonProps) {
  const { colors } = useTheme()
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      className={`items-center justify-center rounded-none ${activeClassName}`}
      style={{
        width: size,
        height: size,
        borderWidth: borders.width,
        borderColor: colors.border,
        borderRadius: radii.none,
        backgroundColor: colors.surfaceAlt,
        boxShadow: "none",
        elevation: 0,
        opacity: disabled ? disabledOpacity : 1,
      }}
      accessibilityRole="button"
      accessibilityLabel={`Move ${name} ${direction}`}
    >
      <Feather
        name={direction === "up" ? "chevron-up" : "chevron-down"}
        size={iconSize}
        color={disabled ? colors.textMuted : colors.text}
      />
    </Pressable>
  )
}
