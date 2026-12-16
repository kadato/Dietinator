import { useEffect, useState } from "react"
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"
import { Feather } from "@expo/vector-icons"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { DatePickerModal } from "@/components/DatePickerModal"
import { ModalHeader } from "@/components/ModalHeader"
import { NumberStepper } from "@/components/NumberStepper"
import { Fab } from "@/components/Fab"
import { FabCluster } from "@/components/FabCluster"
import { createModalShellStyles, MODAL_FAB_SPACE } from "@/components/modal-shell"
import { useApp } from "@/context/AppContext"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { useKeyboardHeight } from "@/hooks/useKeyboardVisible"
import { usePressedState } from "@/hooks/usePressedState"
import { addWaterEntry, deleteWaterEntry, getWaterEntriesForDate } from "@/db/water"
import type { WaterEntry } from "@/types"
import { formatDisplayDate, toDateKey } from "@/utils/date"
import { formatWaterAmount } from "@/utils/units"
import { formatTimeHM } from "@/utils/format"
import { getErrorMessage } from "@/utils/error-message"
import { spacing, fonts, type ColorPalette, borders, radii } from "@/theme"
import { useEscapeToClose } from "@/hooks/useEscapeToClose"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

type Props = {
  visible: boolean
  initialDateKey?: string
  onClose: () => void
  onSaved?: () => void
}

const QUICK_AMOUNTS = [250, 330, 500, 1000]

export function LogWaterModal({ visible, initialDateKey, onClose, onSaved }: Props) {
  useEscapeToClose(visible, onClose)
  const { settings } = useApp()
  const styles = useThemedStyles(createStyles)
  const { colors } = useTheme()
  const shell = createModalShellStyles(colors)
  // Dialog presentation starts at the medium breakpoint: 600-899px windows
  // (portrait tablets, Split View) get a centered dialog instead of a
  // stretched full-height phone sheet.
  const { isMedium } = useLayout()
  const insets = useSafeAreaInsets()
  const { keyboardHeight } = useKeyboardHeight()
  const datePress = usePressedState()
  const [dateKey, setDateKey] = useState(initialDateKey ?? toDateKey())
  const [customMl, setCustomMl] = useState("")
  const [pickerOpen, setPickerOpen] = useState(false)
  const [entries, setEntries] = useState<WaterEntry[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastRemoved, setLastRemoved] = useState<WaterEntry | null>(null)

  const totalMl = entries.reduce((sum, entry) => sum + entry.amount_ml, 0)
  const goalMl = settings.water_goal_ml > 0 ? settings.water_goal_ml : 0
  const progress = goalMl > 0 ? Math.min(totalMl / goalMl, 1) : 0
  const accent = colors.water ?? colors.primary

  const [openSync, setOpenSync] = useState({ visible: false, key: initialDateKey ?? toDateKey() })
  if (visible !== openSync.visible) {
    setOpenSync({ visible, key: initialDateKey ?? toDateKey() })
    setDateKey(initialDateKey ?? toDateKey())
    setCustomMl("")
    setError(null)
    setLastRemoved(null)
  }

  useEffect(() => {
    if (!visible) return
    let cancelled = false
    getWaterEntriesForDate(dateKey)
      .then((items) => {
        if (!cancelled) setEntries(items)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [dateKey, visible])

  const handleAdd = async (amountMl: number) => {
    if (saving) return
    if (!amountMl || amountMl <= 0) return
    setSaving(true)
    try {
      await addWaterEntry({ date: dateKey, amountMl })
      const items = await getWaterEntriesForDate(dateKey)
      setEntries(items)
      setCustomMl("")
      setError(null)
      setLastRemoved(null)
      onSaved?.()
    } catch (error) {
      setError(getErrorMessage(error, "Could not log water."))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (entry: WaterEntry) => {
    try {
      await deleteWaterEntry(entry.id)
      setEntries((prev) => prev.filter((item) => item.id !== entry.id))
      setError(null)
      setLastRemoved(entry)
      onSaved?.()
    } catch (error) {
      setError(getErrorMessage(error, "Could not remove water."))
    }
  }

  const handleUndoRemove = async () => {
    const entry = lastRemoved
    if (!entry) return
    // Clear first so a double tap cannot restore the pour twice.
    setLastRemoved(null)
    try {
      await addWaterEntry({ date: entry.date, amountMl: entry.amount_ml })
      const items = await getWaterEntriesForDate(entry.date)
      setEntries(items)
      setError(null)
      onSaved?.()
    } catch (error) {
      setError(getErrorMessage(error, "Could not restore water."))
      setLastRemoved(entry)
    }
  }

  // Keep the dialog and its action buttons above the software keyboard. See
  // LogWeightModal for why the native path uses `KeyboardAvoidingView` with
  // `behavior="height"`.
  const safeBottom = insets.bottom
  const webKeyboardLift = Platform.OS === "web" && keyboardHeight > 0 ? keyboardHeight : 0
  const bottomSpace = safeBottom + (isMedium ? spacing.xl : MODAL_FAB_SPACE) + webKeyboardLift
  const fabBottom = safeBottom + 16 + webKeyboardLift

  const form = (
    <>
      <View
        style={[
          shell.dialogBox,
          {
            width: "100%",
            maxWidth: 420,
            maxHeight: "100%",
            borderRadius: radii.none,
            borderWidth: borders.width,
            borderColor: colors.border,
            elevation: 0,
            flexShrink: 1,
          },
        ]}
      >
        <ModalHeader
          icon="droplet"
          accent={accent}
          title="Log water"
          subtitle={formatDisplayDate(dateKey)}
        />
        <ScrollView
          style={{ flexGrow: 0, flexShrink: 1 }}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, paddingTop: 12 }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
        >
          <Pressable
            style={[styles.dateRow, datePress.pressed && styles.pressed]}
            onPress={() => {
              Keyboard.dismiss()
              setPickerOpen(true)
            }}
            onPressIn={datePress.onPressIn}
            onPressOut={datePress.onPressOut}
            accessibilityRole="button"
            accessibilityLabel="Choose water date"
          >
            <Feather name="calendar" size={16} color={accent} />
            <Text
              size="md"
              bold
              className="ml-2 flex-1"
              style={{
                fontFamily: fonts.mono,
                textTransform: "uppercase",
                letterSpacing: 0.4,
                color: colors.text,
              }}
            >
              {formatDisplayDate(dateKey)}
            </Text>
            <Feather name="chevron-right" size={16} color={colors.textMuted} />
          </Pressable>

          <Box
            className="my-3 items-center rounded-none border px-4 py-3"
            style={{
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
              backgroundColor: `${accent}1A`,
              elevation: 0,
            }}
          >
            <Text
              size="2xl"
              bold
              className="font-tabular"
              style={{
                fontFamily: fonts.mono,
                fontVariant: ["tabular-nums"],
                color: accent,
              }}
            >
              {formatWaterAmount(totalMl, settings.units)}
            </Text>
            <Text
              size="xs"
              className="font-tabular mt-0.5"
              style={{
                fontFamily: fonts.mono,
                fontVariant: ["tabular-nums"],
                textTransform: "uppercase",
                letterSpacing: 0.4,
                color: colors.textMuted,
              }}
            >
              {goalMl > 0
                ? `of ${formatWaterAmount(goalMl, settings.units)} goal`
                : "logged this day"}
            </Text>
            {goalMl > 0 ? (
              <View style={styles.progressBg}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${progress * 100}%`, backgroundColor: accent },
                  ]}
                />
              </View>
            ) : null}
          </Box>

          <Text style={styles.label}>Quick add</Text>
          <Box className="mb-3 flex-row flex-wrap gap-2">
            {QUICK_AMOUNTS.map((amount) => (
              <Pressable
                key={amount}
                onPress={() => handleAdd(amount)}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel={`Add ${formatWaterAmount(amount, settings.units)} of water`}
                className="min-w-[76px] flex-1 items-center rounded-none border px-3 py-2.5 active:bg-background-100"
                style={{
                  borderWidth: borders.width,
                  borderColor: accent,
                  borderRadius: radii.none,
                  backgroundColor: accent,
                  elevation: 0,
                }}
              >
                <Text
                  size="sm"
                  bold
                  className="font-tabular"
                  style={{
                    color: colors.onPrimary,
                    fontFamily: fonts.mono,
                    fontVariant: ["tabular-nums"],
                    textTransform: "uppercase",
                    letterSpacing: 0.4,
                  }}
                >
                  +{formatWaterAmount(amount, settings.units)}
                </Text>
              </Pressable>
            ))}
          </Box>

          <Text style={styles.label}>Custom amount</Text>
          <Box className="flex-row items-center gap-2">
            <NumberStepper
              value={customMl}
              onChangeText={(text) => {
                setCustomMl(text)
                setError(null)
              }}
              onSubmit={() => void handleAdd(Number(customMl) || 0)}
              step={50}
              restoreOnEmpty
              accessibilityLabel="Water amount in ml"
              placeholder="200"
              unit="ml"
              style={{ flex: 1 }}
            />
          </Box>

          {error ? (
            <Box
              className="mt-2 flex-row items-center gap-1.5"
              accessibilityLiveRegion="polite"
              accessibilityRole="alert"
            >
              <Feather name="alert-circle" size={13} color={colors.danger} />
              <Text size="xs" style={{ flex: 1, color: colors.danger, fontFamily: fonts.mono }}>
                {error}
              </Text>
            </Box>
          ) : null}

          {lastRemoved ? (
            <Box
              className="mt-2 flex-row items-center justify-between gap-2 rounded-none border px-3 py-2"
              style={{
                borderWidth: borders.width,
                borderColor: colors.border,
                borderRadius: radii.none,
                backgroundColor: colors.surface,
                elevation: 0,
              }}
              accessibilityLiveRegion="polite"
            >
              <Text
                size="xs"
                className="min-w-0 flex-1"
                style={{ color: colors.textMuted, fontFamily: fonts.mono }}
              >
                Removed {formatWaterAmount(lastRemoved.amount_ml, settings.units)}.
              </Text>
              <Pressable
                onPress={() => void handleUndoRemove()}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Undo removing water"
              >
                <Text
                  size="xs"
                  bold
                  style={{
                    color: accent,
                    fontFamily: fonts.mono,
                    textTransform: "uppercase",
                    letterSpacing: 0.4,
                  }}
                >
                  Undo
                </Text>
              </Pressable>
            </Box>
          ) : null}

          {entries.length === 0 ? (
            <Box className="flex-1 items-center justify-center gap-2 py-10">
              <Box
                className="h-10 w-10 items-center justify-center rounded-none border"
                style={{
                  borderWidth: borders.width,
                  borderColor: colors.border,
                  borderRadius: radii.none,
                  backgroundColor: colors.surfaceAlt,
                  elevation: 0,
                }}
              >
                <Feather name="droplet" size={20} color={colors.textMuted} />
              </Box>
              <Text
                size="xs"
                className="max-w-[260px] text-center"
                style={{
                  fontFamily: fonts.mono,
                  fontVariant: ["tabular-nums"],
                  textTransform: "uppercase",
                  letterSpacing: 0.4,
                  color: colors.textMuted,
                }}
              >
                No water yet.
              </Text>
            </Box>
          ) : (
            <Box className="mt-4">
              {entries.map((entry) => {
                const imported = entry.source === "yazio"
                return (
                  <Box
                    key={entry.id}
                    className="mb-1.5 flex-row items-center rounded-none border px-3 py-2.5"
                    style={{
                      borderWidth: borders.width,
                      borderColor: colors.border,
                      borderRadius: radii.none,
                      backgroundColor: colors.surface,
                      elevation: 0,
                    }}
                  >
                    <Feather
                      name={imported ? "cloud" : "droplet"}
                      size={14}
                      color={imported ? colors.textMuted : accent}
                    />
                    <Box className="ml-2 min-w-0 flex-1">
                      <Text
                        size="sm"
                        bold
                        className="font-tabular"
                        style={{
                          fontFamily: fonts.mono,
                          fontVariant: ["tabular-nums"],
                          color: colors.text,
                        }}
                      >
                        {formatWaterAmount(entry.amount_ml, settings.units)}
                      </Text>
                      <Text
                        size="2xs"
                        className="font-tabular mt-0.5"
                        style={{
                          fontFamily: fonts.mono,
                          fontVariant: ["tabular-nums"],
                          color: colors.textMuted,
                          letterSpacing: 0.3,
                        }}
                      >
                        {imported ? "Imported from YAZIO" : formatTimeHM(entry.created_at)}
                      </Text>
                    </Box>
                    {imported ? (
                      <Text
                        size="2xs"
                        bold
                        style={{
                          fontFamily: fonts.mono,
                          textTransform: "uppercase",
                          letterSpacing: 0.4,
                          color: colors.textMuted,
                        }}
                      >
                        YAZIO
                      </Text>
                    ) : (
                      <Pressable
                        onPress={() => handleDelete(entry)}
                        hitSlop={8}
                        className="h-8 w-8 items-center justify-center rounded-none border"
                        style={{
                          backgroundColor: `${colors.danger}14`,
                          borderWidth: borders.width,
                          borderColor: colors.border,
                          borderRadius: radii.none,
                          elevation: 0,
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${formatWaterAmount(entry.amount_ml, settings.units)} pour at ${formatTimeHM(entry.created_at)}`}
                      >
                        <Feather name="trash-2" size={14} color={colors.danger} />
                      </Pressable>
                    )}
                  </Box>
                )
              })}
            </Box>
          )}
        </ScrollView>
      </View>

      <DatePickerModal
        visible={pickerOpen}
        dateKey={dateKey}
        onSelect={(key) => {
          setDateKey(key)
          setError(null)
          setLastRemoved(null)
        }}
        onClose={() => setPickerOpen(false)}
      />
    </>
  )

  return (
    <Modal
      visible={visible}
      transparent
      animationType={Platform.OS === "web" ? "none" : "fade"}
      onRequestClose={onClose}
      {...(Platform.OS === "android"
        ? { statusBarTranslucent: true, hardwareAccelerated: true }
        : {})}
    >
      <View style={shell.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Dismiss water dialog"
        />
        <KeyboardAvoidingView
          accessibilityViewIsModal={true}
          pointerEvents="box-none"
          style={[
            shell.dialogWrap,
            {
              justifyContent: isMedium ? "center" : "flex-end",
              paddingBottom: bottomSpace,
            },
          ]}
          behavior={Platform.OS === "web" ? undefined : "height"}
          keyboardVerticalOffset={0}
        >
          {form}

          <FabCluster
            bottomOffset={fabBottom}
            left={
              <Fab
                icon="x"
                tone="surface"
                onPress={onClose}
                accessibilityLabel="Close water modal"
              />
            }
            right={
              <Fab
                icon="check"
                onPress={() => handleAdd(Number(customMl) || 0)}
                disabled={saving || !(Number(customMl) > 0)}
                accessibilityLabel="Log custom water amount"
              />
            }
          />
        </KeyboardAvoidingView>
      </View>
    </Modal>
  )
}

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    label: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: "700",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
      marginBottom: spacing.xs,
      marginTop: spacing.sm,
    },
    dateRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.surface,
      borderRadius: radii.none,
      padding: spacing.md,
      borderWidth: borders.width,
      borderColor: colors.border,
      elevation: 0,
    },
    pressed: {
      opacity: 0.7,
    },
    progressBg: {
      marginTop: spacing.sm,
      height: 6,
      width: "80%",
      backgroundColor: colors.surfaceAlt,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      overflow: "hidden",
      elevation: 0,
    },
    progressFill: {
      height: "100%",
      borderRadius: radii.none,
    },
  })
