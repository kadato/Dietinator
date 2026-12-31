/* eslint-disable react-hooks/immutability */
import React, { memo, useCallback, useMemo } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated"
import { Gesture, GestureDetector } from "react-native-gesture-handler"
import { Feather } from "@expo/vector-icons"
import type { SearchFoodResult } from "@/types"
import { useTheme } from "@/hooks/useTheme"
import { useReduceMotion } from "@/hooks/useReduceMotion"
import { MacroPills } from "@/components/MacroPills"
import { FoodIconBox, FoodMoveButton, foodRowModel } from "@/components/food-row-parts"
import { spacing, fonts, borders, radii } from "@/theme"
import { Plate } from "@/components/Plate"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

const ITEM_HEIGHT = 80
const SPRING_CONFIG = {
  damping: 18,
  stiffness: 160,
  mass: 0.8,
}

type Props = {
  foods: SearchFoodResult[]
  onReorder: (newFoods: SearchFoodResult[]) => void
  onOpenFood: (food: SearchFoodResult) => void
  onMoveOne: (fromIndex: number, direction: -1 | 1) => void
  accentColor?: string
}

function clamp(value: number, min: number, max: number): number {
  "worklet"
  return Math.min(Math.max(value, min), max)
}

const SortableItem = memo(function SortableItem({
  item,
  index,
  totalItems,
  activeId,
  activeIndex,
  dragY,
  hoverIndex,
  itemHeight,
  onOpenFood,
  onMoveOne,
  onDragEnd,
  accentColor,
}: {
  item: SearchFoodResult
  index: number
  totalItems: number
  activeId: SharedValue<string | null>
  activeIndex: SharedValue<number>
  dragY: SharedValue<number>
  hoverIndex: SharedValue<number>
  itemHeight: SharedValue<number>
  onOpenFood: (food: SearchFoodResult) => void
  onMoveOne: (fromIndex: number, direction: -1 | 1) => void
  onDragEnd: (from: number, to: number) => void
  accentColor: string
}) {
  const { colors } = useTheme()
  const reduceMotion = useReduceMotion()
  const { nutrients, portion, prefix } = foodRowModel(item)

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(150)
        .onStart(() => {
          activeId.value = item.product_id
          activeIndex.value = index
          hoverIndex.value = index
          dragY.value = 0
        })
        .onUpdate((event) => {
          dragY.value = event.translationY
          const step = itemHeight.value > 0 ? itemHeight.value : ITEM_HEIGHT
          const newHover = clamp(index + Math.round(event.translationY / step), 0, totalItems - 1)
          hoverIndex.value = newHover
        })
        .onEnd(() => {
          const target = hoverIndex.value
          activeId.value = null
          activeIndex.value = -1
          dragY.value = 0
          if (target !== index) {
            runOnJS(onDragEnd)(index, target)
          }
        })
        .onFinalize(() => {
          activeId.value = null
          activeIndex.value = -1
          dragY.value = 0
        }),
    [
      activeId,
      activeIndex,
      dragY,
      hoverIndex,
      index,
      item.product_id,
      itemHeight,
      onDragEnd,
      totalItems,
    ],
  )

  const animatedStyle = useAnimatedStyle(() => {
    const isActive = activeId.value === item.product_id

    if (isActive) {
      return {
        transform: [
          { translateY: dragY.value },
          { scale: reduceMotion ? 1.02 : withSpring(1.02, SPRING_CONFIG) },
        ],
        zIndex: 999,
        opacity: 0.98,
      }
    }

    let displacement = 0
    const from = activeIndex.value
    const to = hoverIndex.value
    const step = itemHeight.value > 0 ? itemHeight.value : ITEM_HEIGHT
    if (from >= 0) {
      if (from < to && index > from && index <= to) {
        displacement = -step
      } else if (from > to && index >= to && index < from) {
        displacement = step
      }
    }

    return {
      transform: [
        { translateY: reduceMotion ? displacement : withSpring(displacement, SPRING_CONFIG) },
        { scale: reduceMotion ? 1 : withSpring(1, SPRING_CONFIG) },
      ],
      zIndex: 1,
      opacity: 1,
    }
  })

  return (
    <Animated.View
      style={[styles.itemContainer, animatedStyle]}
      onLayout={(event) => {
        const measured = event.nativeEvent.layout.height + spacing.sm
        if (measured > 0 && Math.abs(measured - itemHeight.value) > 2) {
          itemHeight.value = Math.max(itemHeight.value, measured)
        }
      }}
    >
      <Plate>
        <Box
          className="flex-row items-center px-3 py-3"
          style={{
            borderWidth: borders.width,
            borderColor: colors.border,
            borderRadius: radii.none,
            backgroundColor: colors.surface,
            elevation: 0,
          }}
        >
          <GestureDetector gesture={panGesture}>
            <View
              style={styles.dragHandle}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessible={false}
            >
              <Feather name="menu" size={18} color={colors.textMuted} />
            </View>
          </GestureDetector>

          <Pressable
            className="min-w-0 flex-1 flex-row items-center pr-1 active:bg-background-100"
            onPress={() => onOpenFood(item)}
            accessibilityRole="button"
          >
            <FoodIconBox food={item} accent={accentColor} />
            <Box className="min-w-0 flex-1">
              <Text
                size="md"
                bold
                className="text-[15px] leading-5"
                numberOfLines={1}
                style={{
                  color: colors.text,
                  fontWeight: "700",
                  fontFamily: fonts.mono,
                  textTransform: "uppercase",
                  letterSpacing: 0.4,
                }}
              >
                {item.name}{" "}
              </Text>
              <View className="mt-0.5 flex-row flex-wrap items-center gap-1.5">
                <Text
                  size="xs"
                  className="text-[12px]"
                  style={{
                    color: colors.textMuted,
                    fontFamily: fonts.mono,
                    fontVariant: ["tabular-nums"],
                    textTransform: "uppercase",
                    letterSpacing: 0.4,
                  }}
                >
                  {prefix}
                  {portion}, {Math.round(nutrients.kcal)} kcal
                </Text>
                <MacroPills
                  protein={nutrients.protein}
                  carbs={nutrients.carbs}
                  fat={nutrients.fat}
                  size="xs"
                />
              </View>
            </Box>
          </Pressable>

          <View style={styles.quickButtons}>
            <FoodMoveButton
              name={item.name}
              direction="up"
              disabled={index === 0}
              onPress={() => onMoveOne(index, -1)}
              iconSize={16}
              disabledOpacity={0.25}
              activeClassName=""
            />
            <FoodMoveButton
              name={item.name}
              direction="down"
              disabled={index === totalItems - 1}
              onPress={() => onMoveOne(index, 1)}
              iconSize={16}
              disabledOpacity={0.25}
              activeClassName=""
            />
          </View>
        </Box>
      </Plate>
    </Animated.View>
  )
})

export function SortableFavoriteList({
  foods,
  onReorder,
  onOpenFood,
  onMoveOne,
  accentColor,
}: Props) {
  const { colors } = useTheme()
  const activeId = useSharedValue<string | null>(null)
  const activeIndex = useSharedValue<number>(-1)
  const dragY = useSharedValue<number>(0)
  const hoverIndex = useSharedValue<number>(0)
  const itemHeight = useSharedValue<number>(ITEM_HEIGHT)

  const handleDragEnd = useCallback(
    (from: number, to: number) => {
      if (from === to || from < 0 || to < 0 || from >= foods.length || to >= foods.length) return
      const next = [...foods]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      onReorder(next)
    },
    [foods, onReorder],
  )

  return (
    <View style={styles.list}>
      {foods.map((food, index) => (
        <SortableItem
          key={food.product_id}
          item={food}
          index={index}
          totalItems={foods.length}
          activeId={activeId}
          activeIndex={activeIndex}
          dragY={dragY}
          hoverIndex={hoverIndex}
          itemHeight={itemHeight}
          onOpenFood={onOpenFood}
          onMoveOne={onMoveOne}
          onDragEnd={handleDragEnd}
          accentColor={accentColor ?? colors.primary}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  list: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing["2xl"],
  },
  itemContainer: {
    marginBottom: spacing.sm,
  },
  dragHandle: {
    paddingRight: spacing.sm,
    paddingVertical: spacing.xs,
    justifyContent: "center",
    alignItems: "center",
  },
  quickButtons: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginLeft: spacing.xs,
  },
})
