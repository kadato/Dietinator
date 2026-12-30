import { useEffect, useState } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { Feather } from "@expo/vector-icons"
import { EmptyState } from "@/components/EmptyState"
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
import { addWaterEntry, deleteWaterEntry, getWaterEntriesForDate } from "@/db/water"
import type { WaterEntry } from "@/types"
import { formatWaterAmount } from "@/utils/units"
import { formatTimeHM } from "@/utils/format"
import { getErrorMessage } from "@/utils/error-message"
import { withAlpha } from "@/utils/color"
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
  const [customMl, setCustomMl] = useState("")
  const [entries, setEntries] = useState<WaterEntry[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastRemoved, setLastRemoved] = useState<WaterEntry | null>(null)

  const { dateKey, setDateKey } = useLogModalDate(visible, initialDateKey, () => {
    setCustomMl("")
    setError(null)
    setLastRemoved(null)
  })

  const totalMl = entries.reduce((sum, entry) => sum + entry.amount_ml, 0)
  const goalMl = settings.water_goal_ml > 0 ? settings.water_goal_ml : 0
  const progress = goalMl > 0 ? Math.min(totalMl / goalMl, 1) : 0
  const accent = colors.water ?? colors.primary

  useEffect(() => {
    if (!visible) return
    let cancelled = false
    getWaterEntriesForDate(dateKey)
      .then((items) => {
        if (!cancelled) setEntries(items)
      })
      .catch((error) => {
        if (cancelled) return
        setEntries([])
        setError(getErrorMessage(error, "Could not load water for this day."))
      })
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

  return (
    <LogEntryModal
      visible={visible}
      onClose={onClose}
      dismissLabel="Dismiss water dialog"
      headerIcon="droplet"
      headerTitle="Log water"
      accent={accent}
      dateKey={dateKey}
      dateAccessibilityLabel="Choose water date"
      onDateChange={(key) => {
        setDateKey(key)
        setError(null)
        setLastRemoved(null)
      }}
      contentPaddingBottom={24}
      closeAccessibilityLabel="Close water modal"
      rightFab={{
        icon: "check",
        onPress: () => handleAdd(Number(customMl) || 0),
        disabled: saving || !(Number(customMl) > 0),
        accessibilityLabel: "Log custom water amount",
      }}
    >
      <Box
        className="my-3 items-center rounded-none border px-4 py-3"
        style={{
          borderWidth: borders.width,
          borderColor: colors.border,
          borderRadius: radii.none,
          backgroundColor: withAlpha(accent, 0.1),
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
          {goalMl > 0 ? `of ${formatWaterAmount(goalMl, settings.units)} goal` : "logged this day"}
        </Text>
        <Text
          size="2xs"
          className="mt-0.5 font-mono"
          style={{ color: colors.textMuted, fontFamily: fonts.mono }}
        >
          Drinks only · food supplies the rest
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

      <Text style={[styles.label, { marginTop: spacing.sm }]}>Quick add</Text>
      <Box className="mb-3 flex-row flex-wrap gap-2">
        {QUICK_AMOUNTS.map((amount) => (
          <Pressable
            key={amount}
            onPress={() => handleAdd(amount)}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel={`Add ${formatWaterAmount(amount, settings.units)} of water`}
            className="min-w-[76px] flex-1 items-center rounded-none border px-2 py-2.5 active:bg-background-100"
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
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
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

      <Text style={[styles.label, { marginTop: spacing.sm }]}>Custom amount</Text>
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

      <LogEntryError error={error} />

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
        <EmptyState
          icon="droplet"
          iconColor={colors.water ?? colors.primary}
          title="No water yet."
          variant="compact"
          className="flex-1 justify-center py-10"
        />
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
                      backgroundColor: withAlpha(colors.danger, 0.08),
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
    </LogEntryModal>
  )
}

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    ...createLogEntryStyles(colors),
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
