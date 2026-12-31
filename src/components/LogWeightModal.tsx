import { useEffect, useRef, useState } from "react"
import { StyleSheet, TextInput } from "react-native"
import { NumberStepper } from "@/components/NumberStepper"
import {
  LogEntryError,
  LogEntryModal,
  createLogEntryStyles,
  useLogModalDate,
} from "@/components/LogEntryModal"
import { useApp } from "@/context/AppContext"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { useTheme } from "@/hooks/useTheme"
import { getWeightEntries, getWeightEntryForDate, saveWeightEntry } from "@/db/weight"
import { getErrorMessage } from "@/utils/error-message"
import { shiftDateKey } from "@/utils/date"
import { classifyDailyFluctuation, computeEwmaWeightTrend } from "@/utils/weight-goal"
import { isImperial, parseWeightInput, weightFromKg } from "@/utils/units"
import { roundTenth } from "@/utils/format"
import { withAlpha } from "@/utils/color"
import { computeBmi } from "@/utils/bmi"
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
  const value = weightFromKg(kg, units)
  return isImperial(units) ? String(roundTenth(value)) : String(value)
}

export function LogWeightModal({ visible, initialDateKey, onClose, onSaved }: Props) {
  useEscapeToClose(visible, onClose)
  const { settings } = useApp()
  const styles = useThemedStyles(createStyles)
  const { colors } = useTheme()
  const [weightText, setWeightText] = useState("")
  const [note, setNote] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [latestTrendKg, setLatestTrendKg] = useState<number | null>(null)
  // The stored weight loads asynchronously. Once the user types, that late
  // result must not overwrite the first digit they entered.
  const weightTouched = useRef(false)
  const noteTouched = useRef(false)

  const { dateKey, setDateKey } = useLogModalDate(visible, initialDateKey, () => {
    setWeightText("")
    setNote("")
    setError(null)
  })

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
        const fromDate = shiftDateKey(dateKey, -60)
        const [existing, recentEntries] = await Promise.all([
          getWeightEntryForDate(dateKey),
          getWeightEntries(fromDate),
        ])
        if (cancelled) return
        if (!weightTouched.current) {
          setWeightText(existing ? weightToDisplay(existing.weight_kg, settings.units) : "")
        }
        if (!noteTouched.current) {
          setNote(existing?.note ?? "")
        }
        const series = computeEwmaWeightTrend(
          recentEntries.filter((e) => e.date <= dateKey),
          0.1,
        )
        setLatestTrendKg(series.length > 0 ? series[series.length - 1].trend_kg : null)
      } catch {
        if (!cancelled && !weightTouched.current) setWeightText("")
        if (!cancelled && !noteTouched.current) setNote("")
        if (!cancelled) setLatestTrendKg(null)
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
  const bmi = currentWeightKg !== null ? computeBmi(currentWeightKg, settings.height_cm) : null
  const fluctuation =
    currentWeightKg !== null && latestTrendKg !== null
      ? classifyDailyFluctuation(currentWeightKg, latestTrendKg)
      : null

  return (
    <LogEntryModal
      visible={visible}
      onClose={onClose}
      dismissLabel="Dismiss weight dialog"
      headerIcon="activity"
      headerTitle="Log weight"
      accent={accent}
      dateKey={dateKey}
      dateAccessibilityLabel="Choose date"
      onDateChange={(key) => {
        if (key === dateKey) {
          setError(null)
          return
        }
        setWeightText("")
        setNote("")
        setDateKey(key)
        setError(null)
      }}
      contentPaddingBottom={16}
      testID="log-weight-dialog"
      closeAccessibilityLabel="Cancel"
      rightFab={{
        icon: "check",
        onPress: handleSave,
        disabled: saving,
        accessibilityLabel: "Log weight",
      }}
    >
      <Text style={[styles.label, { marginTop: spacing.md }]}>Weight</Text>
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

      <Text style={[styles.label, { marginTop: spacing.md }]}>Note</Text>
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

      <LogEntryError error={error} />

      {bmi !== null ? (
        <Box
          className="mt-3 flex-row items-center justify-between rounded-none border px-4 py-3"
          style={{
            borderWidth: borders.width,
            borderColor: colors.border,
            borderRadius: radii.none,
            backgroundColor: withAlpha(accent, 0.1),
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

      <Text
        size="xs"
        className="mt-3 font-mono"
        style={{
          color: fluctuation && !fluctuation.withinNormal ? colors.warning : colors.textMuted,
          fontFamily: fonts.mono,
          lineHeight: 17,
        }}
      >
        {fluctuation
          ? `${fluctuation.deltaKg >= 0 ? "+" : ""}${roundTenth(weightFromKg(fluctuation.deltaKg, settings.units))} ${isImperial(settings.units) ? "lb" : "kg"} vs trend. ${fluctuation.message}`
          : "Daily readings fluctuate around ±0.75% from water, sodium, glycogen, and food weight. Use your multi-week trend in Stats to track real change."}
      </Text>
    </LogEntryModal>
  )
}

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    ...createLogEntryStyles(colors),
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
  })
