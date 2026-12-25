import { useEffect, useState } from "react"
import { Modal, Pressable, View } from "react-native"
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { DatePickerModal } from "@/components/DatePickerModal"
import { Fab } from "@/components/Fab"
import { FabCluster } from "@/components/FabCluster"
import { ModalHeader } from "@/components/ModalHeader"
import { Plate } from "@/components/Plate"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { formatDisplayDate, shiftDateKey, toDateKey } from "@/utils/date"
import { MEAL_LABELS, MEAL_TYPES } from "@/utils/meals"
import type { MealType } from "@/types"
import { useEscapeToClose } from "@/hooks/useEscapeToClose"
import { usePressedState } from "@/hooks/usePressedState"
import { fonts, borders, radii } from "@/theme"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

type Props = {
  visible: boolean
  /** Title line, for example `Log "Spaghetti" into…`. */
  title: string
  initialDateKey?: string
  onSelect: (slot: MealType, dateKey: string) => void
  onClose: () => void
}

/** Asks which diary slot a meal should land in when logging. */
export function MealSlotModal({ visible, title, initialDateKey, onSelect, onClose }: Props) {
  useEscapeToClose(visible, onClose)
  const { colors } = useTheme()
  const { isMedium } = useLayout()
  const insets = useSafeAreaInsets()
  const safeBottom = insets.bottom
  const [dateKey, setDateKey] = useState(initialDateKey ?? toDateKey())
  const [pickerOpen, setPickerOpen] = useState(false)
  const [lastVisible, setLastVisible] = useState(false)
  const prevPress = usePressedState()
  const calPress = usePressedState()
  const nextPress = usePressedState()
  // Per-slot press tracking so the pressed tint never sticks if a gesture
  // cancels without sending onPressOut (seen on Android Fabric).
  const breakfastPress = usePressedState()
  const lunchPress = usePressedState()
  const dinnerPress = usePressedState()
  const snackPress = usePressedState()
  const pressedSlots: Record<MealType, ReturnType<typeof usePressedState>> = {
    breakfast: breakfastPress,
    lunch: lunchPress,
    dinner: dinnerPress,
    snack: snackPress,
  }
  const clearBreakfastPress = breakfastPress.onPressOut
  const clearLunchPress = lunchPress.onPressOut
  const clearDinnerPress = dinnerPress.onPressOut
  const clearSnackPress = snackPress.onPressOut

  // Every open resets the target day. Pressed tints are cleared on close
  // via effect so a sheet that closed before onPressOut does not stay highlighted.
  if (visible !== lastVisible) {
    setLastVisible(visible)
    setPickerOpen(false)
    if (visible) setDateKey(initialDateKey ?? toDateKey())
  }

  useEffect(() => {
    if (!visible) {
      clearBreakfastPress()
      clearLunchPress()
      clearDinnerPress()
      clearSnackPress()
    }
  }, [visible, clearBreakfastPress, clearLunchPress, clearDinnerPress, clearSnackPress])

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.45)",
          justifyContent: isMedium ? "center" : "flex-end",
          alignItems: "center",
          paddingHorizontal: 20,
          paddingBottom: isMedium ? 24 : safeBottom + 84,
        }}
      >
        <Pressable
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss meal slot picker"
        />
        <Plate style={{ width: "100%", maxWidth: 420 }}>
          <Box
            accessibilityViewIsModal={true}
            className="w-full overflow-hidden"
            style={{
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
              backgroundColor: colors.surface,
            }}
          >
            <ModalHeader
              icon="clock"
              accent={colors.primary}
              title={title}
              subtitle={formatDisplayDate(dateKey)}
            />
            <View style={{ padding: 16 }}>
              <Box className="mb-3 flex-row items-center justify-between gap-2 px-1">
                <Pressable
                  onPress={() => setDateKey((current) => shiftDateKey(current, -1))}
                  onPressIn={prevPress.onPressIn}
                  onPressOut={prevPress.onPressOut}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Previous day"
                >
                  <Box
                    className="items-center justify-center"
                    style={{
                      width: 44,
                      height: 52,
                      borderWidth: borders.width,
                      borderColor: colors.border,
                      borderStyle: "solid",
                      borderRadius: radii.none,
                      backgroundColor: prevPress.pressed ? `${colors.primary}20` : colors.surface,
                    }}
                  >
                    <Feather name="chevron-left" size={20} color={colors.text} />
                  </Box>
                </Pressable>

                <Pressable
                  onPress={() => setPickerOpen(true)}
                  onPressIn={calPress.onPressIn}
                  onPressOut={calPress.onPressOut}
                  className="min-w-0 flex-1"
                  accessibilityRole="button"
                  accessibilityLabel="Choose date"
                >
                  <Box
                    className="w-full flex-row items-center justify-center"
                    style={{
                      height: 52,
                      paddingHorizontal: 12,
                      gap: 6,
                      borderWidth: borders.width,
                      borderColor: colors.border,
                      borderStyle: "solid",
                      borderRadius: radii.none,
                      backgroundColor: calPress.pressed ? `${colors.primary}20` : colors.surface,
                    }}
                  >
                    <Feather name="calendar" size={15} color={colors.primary} />
                    <Text
                      size="sm"
                      bold
                      numberOfLines={1}
                      style={{
                        fontFamily: fonts.mono,
                        textTransform: "uppercase",
                        letterSpacing: 0.04,
                        color: colors.text,
                      }}
                    >
                      {formatDisplayDate(dateKey)}
                    </Text>
                  </Box>
                </Pressable>

                <Pressable
                  onPress={() => setDateKey((current) => shiftDateKey(current, 1))}
                  onPressIn={nextPress.onPressIn}
                  onPressOut={nextPress.onPressOut}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Next day"
                >
                  <Box
                    className="items-center justify-center"
                    style={{
                      width: 44,
                      height: 52,
                      borderWidth: borders.width,
                      borderColor: colors.border,
                      borderStyle: "solid",
                      borderRadius: radii.none,
                      backgroundColor: nextPress.pressed ? `${colors.primary}20` : colors.surface,
                    }}
                  >
                    <Feather name="chevron-right" size={20} color={colors.text} />
                  </Box>
                </Pressable>
              </Box>

              <Box className="gap-2">
                {MEAL_TYPES.map((slot) => {
                  const press = pressedSlots[slot]
                  return (
                    <Pressable
                      key={slot}
                      onPress={() => onSelect(slot, dateKey)}
                      onPressIn={press.onPressIn}
                      onPressOut={press.onPressOut}
                      className="flex-row items-center gap-3.5 px-3 py-3"
                      style={{
                        borderWidth: borders.width,
                        borderColor: colors.border,
                        borderRadius: radii.none,
                        backgroundColor: press.pressed ? colors.surfaceAlt : colors.surface,
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Log into ${MEAL_LABELS[slot]}`}
                    >
                      <Box
                        className="h-10 w-10 items-center justify-center"
                        style={{
                          backgroundColor: colors[slot],
                          borderColor: colors.border,
                          borderWidth: borders.width,
                          borderRadius: radii.none,
                        }}
                      >
                        <MaterialCommunityIcons
                          name={
                            slot === "breakfast"
                              ? "coffee"
                              : slot === "lunch"
                                ? "silverware-fork-knife"
                                : slot === "dinner"
                                  ? "weather-night"
                                  : "cookie"
                          }
                          size={20}
                          color={colors.onPrimary}
                        />
                      </Box>
                      <Text
                        size="md"
                        bold
                        className="flex-1 uppercase"
                        style={{ fontFamily: fonts.mono, letterSpacing: 0.04, color: colors.text }}
                      >
                        {MEAL_LABELS[slot]}
                      </Text>
                      <Feather name="chevron-right" size={18} color={colors.textMuted} />
                    </Pressable>
                  )
                })}
              </Box>
            </View>
          </Box>
        </Plate>

        <FabCluster
          bottomOffset={safeBottom + 16}
          left={
            <Fab
              icon="x"
              tone="surface"
              onPress={onClose}
              accessibilityLabel="Close meal slot picker"
            />
          }
        />
      </View>
      <DatePickerModal
        visible={pickerOpen}
        dateKey={dateKey}
        onSelect={setDateKey}
        onClose={() => setPickerOpen(false)}
      />
    </Modal>
  )
}
