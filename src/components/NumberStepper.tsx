import { useCallback, useEffect, useRef, useState } from "react"
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInput as RNTextInput,
  type ViewStyle,
} from "react-native"
import { Feather } from "@expo/vector-icons"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { useTheme } from "@/hooks/useTheme"
import { usePressedState } from "@/hooks/usePressedState"
import { spacing, fonts, type ColorPalette, borders, radii, plateShadow } from "@/theme"
import { mixColors } from "@/utils/color"
import { formatNumber } from "@/utils/format"

type NumberStepperProps = {
  value: string
  onChangeText: (text: string) => void
  step?: number
  decimals?: number
  min?: number
  size?: "md" | "sm"
  inputWidth?: number
  /** Unit shown inside the input box (for example "g" or "kcal"), so the
      plus and minus keys stay at the container edges. */
  unit?: string
  accessibilityLabel: string
  /** Restore the pre-focus value when the field is blurred empty. Turn this on for required inputs. */
  restoreOnEmpty?: boolean
  placeholder?: string
  onSubmit?: () => void
  onFocus?: () => void
  onBlur?: () => void
  inputRef?: React.RefObject<RNTextInput | null>
  style?: StyleProp<ViewStyle>
}

export function NumberStepper({
  value,
  onChangeText,
  step = 1,
  decimals = 0,
  min = 0,
  size = "md",
  inputWidth,
  unit,
  accessibilityLabel,
  restoreOnEmpty = false,
  placeholder,
  onSubmit,
  onFocus,
  onBlur,
  inputRef,
  style,
}: NumberStepperProps) {
  const { colors } = useTheme()
  const styles = useThemedStyles(createStyles)
  const sm = size === "sm"
  const minusPress = usePressedState()
  const plusPress = usePressedState()

  const parsed = Number(value)
  const current = Number.isFinite(parsed) ? parsed : 0
  const minusDisabled = current <= min

  const valueRef = useRef(value)
  useEffect(() => {
    valueRef.current = value
  }, [value])

  const [ghost, setGhost] = useState("")
  const [isFocused, setIsFocused] = useState(false)
  // Explicit selection replaces `selectTextOnFocus`. On Android the native
  // flag selects the text on the next layout pass. That pass can land after
  // the first keystroke, so the next key replaces the digit the user typed.
  // Setting the range on focus only is predictable on every platform.
  const [selection, setSelection] = useState<{ start: number; end: number } | undefined>(undefined)

  const handleFocus = useCallback(() => {
    setIsFocused(true)
    setGhost(value)
    setSelection(value.length > 0 ? { start: 0, end: value.length } : undefined)
    onFocus?.()
  }, [onFocus, value])

  const handleBlur = useCallback(() => {
    setIsFocused(false)
    setSelection(undefined)
    if (restoreOnEmpty && value === "" && ghost !== "") {
      onChangeText(ghost)
    }
    setGhost("")
    onBlur?.()
  }, [ghost, onBlur, onChangeText, restoreOnEmpty, value])

  const repeatTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const repeatTickRef = useRef(0)
  const stopRepeat = useCallback(() => {
    if (repeatTimer.current) {
      clearTimeout(repeatTimer.current)
      repeatTimer.current = null
    }
    repeatTickRef.current = 0
  }, [])

  const stepBy = useCallback(
    (direction: 1 | -1, fromRepeat = false) => {
      setSelection(undefined)
      const source = fromRepeat ? valueRef.current : value
      const parsedCurrent = Number(source !== "" ? source : ghost)
      const base = Number.isFinite(parsedCurrent) ? parsedCurrent : 0
      const next = Math.max(min, base + direction * step)
      const formatted = Number.isFinite(next) ? formatNumber(next, decimals) : ""
      if (fromRepeat) {
        valueRef.current = formatted
      }
      onChangeText(formatted)
      if (direction === -1 && next <= min) {
        stopRepeat()
      }
    },
    [decimals, ghost, min, onChangeText, step, stopRepeat, value],
  )

  const handleTextChange = useCallback(
    (text: string) => {
      setSelection(undefined)
      const normalized = text.replace(",", ".")
      if (!/^\d*\.?\d*$/.test(normalized)) {
        return
      }
      // Do not clamp here. Clamping on every keystroke turns the first digit
      // of "2000" into the minimum (500), so typing a goal is impossible.
      // The step buttons enforce `min`. Forms validate the final value.
      valueRef.current = normalized
      onChangeText(normalized)
    },
    [onChangeText],
  )

  const startRepeat = useCallback(
    (direction: 1 | -1) => {
      stopRepeat()
      valueRef.current = value
      const tick = () => {
        repeatTickRef.current += 1
        stepBy(direction, true)
        const delay = repeatTickRef.current < 4 ? 180 : repeatTickRef.current < 10 ? 110 : 65
        repeatTimer.current = setTimeout(tick, delay)
      }
      repeatTimer.current = setTimeout(tick, 180)
    },
    [stepBy, stopRepeat, value],
  )
  useEffect(() => stopRepeat, [stopRepeat])

  const textField = (
    <TextInput
      ref={inputRef}
      style={[
        unit ? styles.inputInner : styles.input,
        sm && (unit ? styles.inputInnerSm : styles.inputSm),
        unit
          ? inputWidth != null
            ? styles.inputInnerFlex
            : { width: 64 }
          : inputWidth != null
            ? { width: inputWidth }
            : null,
        !unit && isFocused ? styles.inputFocused : null,
      ]}
      keyboardType={Platform.OS === "ios" ? "numbers-and-punctuation" : "decimal-pad"}
      enterKeyHint="done"
      value={value}
      onChangeText={handleTextChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      selection={selection}
      placeholder={placeholder}
      placeholderTextColor={colors.textMuted}
      returnKeyType="done"
      blurOnSubmit={true}
      onSubmitEditing={onSubmit}
      accessibilityLabel={accessibilityLabel}
    />
  )

  return (
    <View
      style={[styles.row, sm && styles.rowSm, style]}
      accessibilityRole="adjustable"
      accessibilityLabel={`${accessibilityLabel} stepper`}
      accessibilityValue={{ text: unit ? `${value || "0"} ${unit}` : value || "0" }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "increment") stepBy(1)
        else if (event.nativeEvent.actionName === "decrement") stepBy(-1)
      }}
    >
      <Pressable
        testID="stepper-minus"
        onPress={() => stepBy(-1)}
        onLongPress={() => startRepeat(-1)}
        onPressIn={minusPress.onPressIn}
        onPressOut={() => {
          minusPress.onPressOut()
          stopRepeat()
        }}
        disabled={minusDisabled}
        hitSlop={sm ? 8 : 4}
        style={[
          styles.btn,
          minusDisabled && styles.btnDisabled,
          minusPress.pressed && !minusDisabled && styles.btnPressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`Decrease ${accessibilityLabel}`}
      >
        <Feather
          name="minus"
          size={sm ? 16 : 18}
          color={minusDisabled ? colors.textMuted : colors.text}
        />
      </Pressable>
      {unit ? (
        <View
          style={[
            styles.inputWrap,
            inputWidth != null ? { width: inputWidth } : styles.inputWrapFlex,
            isFocused && styles.inputWrapFocused,
          ]}
        >
          {textField}
          <Text style={styles.unitSuffix}>{unit}</Text>
        </View>
      ) : (
        textField
      )}
      <Pressable
        testID="stepper-plus"
        onPress={() => stepBy(1)}
        onLongPress={() => startRepeat(1)}
        onPressIn={plusPress.onPressIn}
        onPressOut={() => {
          plusPress.onPressOut()
          stopRepeat()
        }}
        hitSlop={sm ? 8 : 4}
        style={[styles.btn, plusPress.pressed && styles.btnPressed]}
        accessibilityRole="button"
        accessibilityLabel={`Increase ${accessibilityLabel}`}
      >
        <Feather name="plus" size={sm ? 16 : 18} color={colors.text} />
      </Pressable>
    </View>
  )
}

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      justifyContent: "space-between",
      width: "100%",
    },
    rowSm: { gap: 6, justifyContent: "flex-end", width: "auto", flexShrink: 0 },
    btn: {
      width: 44,
      height: 44,
      flexShrink: 0,
      borderRadius: radii.none,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceAlt,
      borderWidth: borders.width,
      borderColor: colors.border,
      ...plateShadow(colors),
      elevation: 0,
    },
    btnDisabled: { opacity: 0.4 },
    btnPressed: { opacity: 0.7 },
    input: {
      flexGrow: 1,
      flexShrink: 1,
      minWidth: 0,
      height: 44,
      backgroundColor: colors.surface,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      paddingVertical: 0,
      paddingHorizontal: spacing.md,
      color: colors.text,
      fontSize: 17,
      fontWeight: "700",
      textAlign: "center",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      textTransform: "uppercase",
      letterSpacing: 0.4,
      ...plateShadow(colors),
      elevation: 0,
    },
    inputSm: {
      flexGrow: 0,
      flexShrink: 0,
      width: 68,
      minWidth: 56,
      paddingHorizontal: spacing.xs,
      fontSize: 14,
    },
    inputFocused: {
      borderColor: colors.primary,
      // Opaque blend: a translucent tint here composites over this field's
      // own plate shadow and the focused field turns navy.
      backgroundColor: mixColors(colors.surface, colors.primary, 0.05),
    },
    inputWrap: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      height: 44,
      minWidth: 0,
      backgroundColor: colors.surface,
      borderRadius: radii.none,
      borderWidth: borders.width,
      borderColor: colors.border,
      ...plateShadow(colors),
      elevation: 0,
    },
    inputWrapFlex: {
      flexGrow: 1,
      flexShrink: 1,
    },
    inputWrapFocused: {
      borderColor: colors.primary,
      backgroundColor: mixColors(colors.surface, colors.primary, 0.05),
    },
    inputInner: {
      flexShrink: 0,
      minWidth: 0,
      height: "100%",
      backgroundColor: "transparent",
      paddingVertical: 0,
      paddingHorizontal: 0,
      color: colors.text,
      fontSize: 17,
      fontWeight: "700",
      textAlign: "right",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
      letterSpacing: 0.4,
      boxShadow: "none",
      elevation: 0,
    },
    inputInnerSm: {
      fontSize: 14,
    },
    inputInnerFlex: {
      flexGrow: 1,
      flexShrink: 1,
    },
    unitSuffix: {
      flexShrink: 0,
      paddingLeft: 6,
      paddingRight: spacing.sm,
      color: colors.textMuted,
      fontSize: 14,
      fontWeight: "700",
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"],
    },
  })
