import { useEffect, useRef, useState } from "react"
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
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
import { formatDisplayDate, toDateKey } from "@/utils/date"
import { getWeightEntryForDate, saveWeightEntry } from "@/db/weight"
import { getErrorMessage } from "@/utils/error-message"
import { isImperial, parseWeightInput } from "@/utils/units"
import { spacing, fonts, type ColorPalette, borders, radii, plateShadow } from "@/theme"
import { useEscapeToClose } from "@/hooks/useEscapeToClose"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

type Props = {
  visible: boolean
  initialDateKey?: string
  onClose: () => void
  onSaved?: () => void
}

function weightToDisplay(kg: number, units: string): string {
  if (isImperial(units)) {
    return String(Math.round(kg * 2.2046226 * 10) / 10)
  }
  return String(kg)
}

export function LogWeightModal({ visible, initialDateKey, onClose, onSaved }: Props) {
  useEscapeToClose(visible, onClose)
  const { settings } = useApp()
  const styles = useThemedStyles(createStyles)
  const { colors } = useTheme()
  const shell = createModalShellStyles(colors)
  const { isMedium } = useLayout()
  const insets = useSafeAreaInsets()
  const { keyboardHeight } = useKeyboardHeight()
  const datePress = usePressedState()
  const [dateKey, setDateKey] = useState(initialDateKey ?? toDateKey())
  const [weightText, setWeightText] = useState("")
  const [note, setNote] = useState("")
  const [pickerOpen, setPickerOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The stored weight loads asynchronously. Once the user types, that late
  // result must not overwrite the first digit they entered.
  const weightTouched = useRef(false)
  const noteTouched = useRef(false)

  const [openSync, setOpenSync] = useState({ visible: false, key: initialDateKey ?? toDateKey() })
  if (visible !== openSync.visible) {
    setOpenSync({ visible, key: initialDateKey ?? toDateKey() })
    setDateKey(initialDateKey ?? toDateKey())
    setWeightText("")
    setNote("")
    setError(null)
  }

  // Every open or date change starts a fresh load. Typing before that load
  // resolves must win over the stored value.
  useEffect(() => {
    weightTouched.current = false
    noteTouched.current = false
  }, [dateKey, visible])

  useEffect(() => {
    if (!visible) return
    let cancelled = false
    void (async () => {
      try {
        const existing = await getWeightEntryForDate(dateKey)
        if (cancelled) return
        if (!weightTouched.current) {
          setWeightText(existing ? weightToDisplay(existing.weight_kg, settings.units) : "")
        }
        if (!noteTouched.current) {
          setNote(existing?.note ?? "")
        }
      } catch {
        if (!cancelled && !weightTouched.current) setWeightText("")
        if (!cancelled && !noteTouched.current) setNote("")
      }
    })()
    return () => {
      cancelled = true
    }
  }, [dateKey, settings.units, visible])

  const handleSave = async () => {
    if (saving) return
    const weightKg = parseWeightInput(weightText, settings.units)
    if (weightKg === null) {
      setError(`Enter a valid weight in ${isImperial(settings.units) ? "pounds" : "kilograms"}.`)
      return
    }
    setError(null)
    setSaving(true)
    try {
      await saveWeightEntry({ date: dateKey, weightKg, note })
      onClose()
      onSaved?.()
    } catch (error) {
      setError(getErrorMessage(error, "Could not log weight."))
    } finally {
      setSaving(false)
    }
  }

  const currentWeightKg = parseWeightInput(weightText, settings.units)
  const accent = colors.weight ?? colors.primary
  const bmi =
    currentWeightKg && settings.height_cm > 0
      ? Math.round(
          (currentWeightKg / ((settings.height_cm / 100) * (settings.height_cm / 100))) * 10,
        ) / 10
      : null

  // Keep the dialog and the save and cancel buttons above the software
  // keyboard. `KeyboardAvoidingView` with `behavior="height"` shrinks both the
  // dialog and the docked buttons. A modal window that already resized for the
  // IME reports no overlap, so nothing moves twice. Web has no native keyboard
  // events, so the visualViewport height drives the same padding there.
  const safeBottom = insets.bottom
  const webKeyboardLift = Platform.OS === "web" && keyboardHeight > 0 ? keyboardHeight : 0
  const bottomSpace = safeBottom + (isMedium ? spacing.xl : MODAL_FAB_SPACE) + webKeyboardLift
  const fabBottom = safeBottom + 16 + webKeyboardLift

  const form = (
    <>
      <View
        testID="log-weight-dialog"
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
          icon="activity"
          accent={accent}
          title="Log weight"
          subtitle={formatDisplayDate(dateKey)}
        />
        <ScrollView
          style={{ flexGrow: 0, flexShrink: 1 }}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 }}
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
            accessibilityLabel="Choose date"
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

          <Text style={styles.label}>Weight</Text>
          <Box className="flex-row items-center gap-2">
            <NumberStepper
              value={weightText}
              onChangeText={(text) => {
                weightTouched.current = true
                setWeightText(text)
                setError(null)
              }}
              onSubmit={() => void handleSave()}
              step={isImperial(settings.units) ? 0.5 : 0.1}
              decimals={1}
              restoreOnEmpty
              accessibilityLabel="Weight"
              placeholder={isImperial(settings.units) ? "165.4" : "75.2"}
              unit={isImperial(settings.units) ? "lb" : "kg"}
              style={{ flex: 1 }}
            />
          </Box>

          <Text style={styles.label}>Note</Text>
          <TextInput
            value={note}
            onChangeText={(text) => {
              noteTouched.current = true
              setNote(text)
              setError(null)
            }}
            placeholder="Morning fasted, post-workout"
            placeholderTextColor={colors.textMuted}
            maxLength={120}
            accessibilityLabel="Note"
            style={styles.noteInput}
          />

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

          {bmi !== null ? (
            <Box
              className="mt-3 flex-row items-center justify-between rounded-none border px-4 py-3"
              style={{
                borderWidth: borders.width,
                borderColor: colors.border,
                borderRadius: radii.none,
                backgroundColor: `${accent}1A`,
                elevation: 0,
              }}
            >
              <Box>
                <Text
                  size="xs"
                  bold
                  className="font-tabular"
                  style={{
                    fontFamily: fonts.mono,
                    fontVariant: ["tabular-nums"],
                    color: colors.text,
                  }}
                >
                  BMI {bmi}
                </Text>
              </Box>
              <Text
                size="xs"
                bold
                style={{
                  color: accent,
                  fontFamily: fonts.mono,
                  fontVariant: ["tabular-nums"],
                  textTransform: "uppercase",
                  letterSpacing: 0.4,
                }}
              >
                {bmi < 18.5
                  ? "Underweight"
                  : bmi < 25
                    ? "Normal weight"
                    : bmi < 30
                      ? "Overweight"
                      : "Obese"}
              </Text>
            </Box>
          ) : null}
        </ScrollView>
      </View>

      <DatePickerModal
        visible={pickerOpen}
        dateKey={dateKey}
        onSelect={(key) => {
          setWeightText("")
          setNote("")
          setDateKey(key)
          setError(null)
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
          accessibilityLabel="Dismiss weight dialog"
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
            left={<Fab tone="surface" icon="x" onPress={onClose} accessibilityLabel="Cancel" />}
            right={
              <Fab
                icon="check"
                onPress={handleSave}
                disabled={saving}
                accessibilityLabel="Log weight"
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
      marginTop: spacing.md,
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
    noteInput: {
      ...plateShadow(colors),
      minHeight: 44,
      backgroundColor: colors.surface,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      paddingHorizontal: spacing.md,
      paddingVertical: 10,
      color: colors.text,
      fontFamily: fonts.mono,
      fontSize: 14,
      elevation: 0,
    },
    pressed: {
      opacity: 0.7,
    },
  })
