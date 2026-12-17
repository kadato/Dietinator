import { useMemo, useState } from "react"
import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native"
import { Feather } from "@expo/vector-icons"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { formatDisplayDate, parseDateKey, toDateKey } from "@/utils/date"
import { spacing, fonts, type ColorPalette, borders, radii } from "@/theme"
import { useEscapeToClose } from "@/hooks/useEscapeToClose"
import { Fab } from "@/components/Fab"
import { FabCluster } from "@/components/FabCluster"
import { Plate } from "@/components/Plate"
import { voltOf, onVoltOf } from "@/theme"
import { usePressedState } from "@/hooks/usePressedState"

type Props = {
  visible: boolean
  dateKey: string
  onSelect: (dateKey: string) => void
  onClose: () => void
}

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const

function monthGrid(year: number, month: number): (number | null)[] {
  const firstDay = new Date(year, month, 1)
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const lead = (firstDay.getDay() + 6) % 7
  const cells: (number | null)[] = Array.from({ length: lead }, () => null)
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(day)
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

export function DatePickerModal({ visible, dateKey, onSelect, onClose }: Props) {
  useEscapeToClose(visible, onClose)
  const { colors } = useTheme()
  const { isMedium } = useLayout()
  const insets = useSafeAreaInsets()
  const safeBottom = insets.bottom
  const styles = useThemedStyles(createStyles)
  const prevPress = usePressedState()
  const nextPress = usePressedState()
  const todayPress = usePressedState()
  const selected = parseDateKey(dateKey)
  const [view, setView] = useState({ year: selected.getFullYear(), month: selected.getMonth() })
  const [wasVisible, setWasVisible] = useState(visible)
  // The picker stays mounted between opens. Jump back to the selected month
  // on every open instead of leaving the user on the month they browsed last.
  if (visible !== wasVisible) {
    setWasVisible(visible)
    if (visible) {
      const next = parseDateKey(dateKey)
      setView({ year: next.getFullYear(), month: next.getMonth() })
    }
  }
  const todayKey = toDateKey()

  const cells = useMemo(() => monthGrid(view.year, view.month), [view])
  const MONTHS_LONG = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ] as const
  const monthLabel = `${MONTHS_LONG[view.month]} ${view.year}`

  const shiftMonth = (delta: number) => {
    setView(({ year, month }) => {
      const d = new Date(year, month + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() }
    })
  }

  const pick = (day: number) => {
    const key = toDateKey(new Date(view.year, view.month, day))
    onSelect(key)
    onClose()
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      {...(Platform.OS === "android"
        ? { statusBarTranslucent: true, hardwareAccelerated: true }
        : {})}
    >
      <View style={styles.modalRoot}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss date picker"
        />
        <View
          accessibilityViewIsModal={true}
          style={[
            styles.centerWrap,
            {
              justifyContent: isMedium ? "center" : "flex-end",
              paddingBottom: isMedium ? 24 : safeBottom + 84,
            },
          ]}
        >
          <Plate style={{ width: "100%", maxWidth: 420, alignSelf: "center" }}>
            <View style={styles.sheet}>
              <View
                style={{
                  height: 4,
                  backgroundColor: colors.primary,
                  marginTop: -12,
                  marginHorizontal: -12,
                  marginBottom: 12,
                }}
              />
              <View style={styles.monthRow}>
                <Plate style={{ flexShrink: 0 }}>
                  <Pressable
                    onPress={() => shiftMonth(-1)}
                    hitSlop={10}
                    onPressIn={prevPress.onPressIn}
                    onPressOut={prevPress.onPressOut}
                    style={[styles.navBtn, prevPress.pressed && styles.navBtnPressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Previous month"
                  >
                    <Feather name="chevron-left" size={20} color={colors.text} />
                  </Pressable>
                </Plate>
                <Text style={styles.monthLabel}>{monthLabel}</Text>
                <Plate style={{ flexShrink: 0 }}>
                  <Pressable
                    onPress={() => shiftMonth(1)}
                    hitSlop={10}
                    onPressIn={nextPress.onPressIn}
                    onPressOut={nextPress.onPressOut}
                    style={[styles.navBtn, nextPress.pressed && styles.navBtnPressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Next month"
                  >
                    <Feather name="chevron-right" size={20} color={colors.text} />
                  </Pressable>
                </Plate>
              </View>

              <View style={styles.weekRow}>
                {WEEKDAYS.map((label) => (
                  <Text key={label} style={styles.weekday}>
                    {label}
                  </Text>
                ))}
              </View>

              <View style={styles.grid}>
                {cells.map((day, index) => {
                  if (day === null) return <View key={`blank-${index}`} style={styles.cell} />
                  const key = toDateKey(new Date(view.year, view.month, day))
                  const isSelected = key === dateKey
                  const isToday = key === todayKey
                  const cellStyle = isSelected
                    ? { backgroundColor: colors.primary, borderColor: colors.primary }
                    : isToday
                      ? {
                          borderWidth: borders.width,
                          borderColor: colors.primary,
                          backgroundColor: "transparent",
                        }
                      : null
                  const dayTextStyle = isSelected
                    ? { color: colors.onPrimary, fontWeight: "700" as const }
                    : isToday
                      ? { color: colors.primary, fontWeight: "700" as const }
                      : null
                  return (
                    <Pressable
                      key={key}
                      style={cellStyle ? { ...styles.cell, ...cellStyle } : styles.cell}
                      onPress={() => pick(day)}
                      accessibilityRole="button"
                      accessibilityLabel={formatDisplayDate(key)}
                      accessibilityState={{ selected: isSelected }}
                    >
                      <Text
                        style={
                          dayTextStyle ? { ...styles.dayText, ...dayTextStyle } : styles.dayText
                        }
                      >
                        {day}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>

              <Plate style={{ width: "100%", marginTop: spacing.md }}>
                <Pressable
                  onPressIn={todayPress.onPressIn}
                  onPressOut={todayPress.onPressOut}
                  style={[styles.todayBtn, todayPress.pressed && styles.todayBtnPressed]}
                  onPress={() => {
                    onSelect(todayKey)
                    onClose()
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Go to today"
                >
                  <Text style={styles.todayText}>TODAY</Text>
                </Pressable>
              </Plate>
            </View>
          </Plate>
        </View>

        <FabCluster
          bottomOffset={safeBottom + 16}
          left={
            <Fab icon="x" tone="surface" onPress={onClose} accessibilityLabel="Close date picker" />
          }
        />
      </View>
    </Modal>
  )
}

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    modalRoot: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    centerWrap: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      // Same 20px sheet gutter as the FabCluster inset and other sheets.
      padding: 20,
      pointerEvents: "box-none",
    },
    sheet: {
      backgroundColor: colors.surface,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      padding: spacing.md,
      width: "100%",
      // maxWidth stays 420 like other sheets.
      // Stacked sheets then share one width.
      maxWidth: 420,
      alignSelf: "center",
      elevation: 0,
    },
    monthRow: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: spacing.sm,
      borderRadius: radii.none,
    },
    navBtn: {
      width: 48,
      height: 48,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      elevation: 0,
    },
    navBtnPressed: {
      transform: [{ translateX: 3 }, { translateY: 3 }],
    },
    monthLabel: {
      flex: 1,
      textAlign: "center",
      fontSize: 16,
      fontWeight: "700",
      color: colors.text,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    weekRow: {
      flexDirection: "row",
      marginBottom: spacing.xs,
    },
    weekday: {
      flex: 1,
      textAlign: "center",
      fontSize: 11,
      fontWeight: "700",
      color: colors.textMuted,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
    },
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
    },
    cell: {
      width: `${100 / 7}%`,
      // An explicit height keeps the day label centered inside the cell on
      // Android. With a wrapped percentage width, aspectRatio resolved to a
      // short box there and pushed the number to the bottom edge.
      height: 44,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: "transparent",
      elevation: 0,
    },
    dayText: {
      fontSize: 14,
      color: colors.text,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.2,
    },
    todayBtn: {
      width: "100%",
      height: 52,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      backgroundColor: voltOf(colors),
      elevation: 0,
    },
    todayBtnPressed: {
      transform: [{ translateX: 3 }, { translateY: 3 }],
    },
    todayText: {
      fontSize: 15,
      fontWeight: "800",
      color: onVoltOf(colors),
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.8,
    },
  })
