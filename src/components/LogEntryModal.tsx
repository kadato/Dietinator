import { useState, type ReactNode } from "react"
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
import { Fab } from "@/components/Fab"
import { FabCluster } from "@/components/FabCluster"
import { createModalShellStyles, MODAL_FAB_SPACE } from "@/components/modal-shell"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { useKeyboardInset } from "@/hooks/useKeyboardVisible"
import { usePressedState } from "@/hooks/usePressedState"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { formatDisplayDate, toDateKey } from "@/utils/date"
import { spacing, fonts, type ColorPalette, borders, radii } from "@/theme"
import { Box } from "@ui/box"
import { Text } from "@ui/text"

export function createLogEntryStyles(colors: ColorPalette) {
  return {
    dialog: {
      width: "100%" as const,
      maxWidth: 420,
      maxHeight: "100%" as const,
      borderRadius: radii.none,
      elevation: 0,
      flexShrink: 1,
    },
    label: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: "700" as const,
      fontFamily: fonts.mono,
      fontVariant: ["tabular-nums"] as ["tabular-nums"],
      textTransform: "uppercase" as const,
      letterSpacing: 0.4,
      marginBottom: spacing.xs,
    },
    dateRow: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      backgroundColor: colors.surface,
      borderRadius: radii.none,
      padding: spacing.md,
      borderWidth: borders.width,
      borderColor: colors.border,
      elevation: 0,
    },
    pressed: { opacity: 0.7 },
  }
}

export function useLogModalDate(
  visible: boolean,
  initialDateKey: string | undefined,
  reset: () => void,
) {
  const [dateKey, setDateKey] = useState(initialDateKey ?? toDateKey())
  const [wasVisible, setWasVisible] = useState(false)
  if (visible !== wasVisible) {
    setWasVisible(visible)
    setDateKey(initialDateKey ?? toDateKey())
    reset()
  }
  return { dateKey, setDateKey }
}

type FabAction = {
  icon: keyof typeof Feather.glyphMap
  onPress: () => void
  disabled?: boolean
  accessibilityLabel: string
}

type LogEntryModalProps = {
  visible: boolean
  onClose: () => void
  dismissLabel: string
  headerIcon: keyof typeof Feather.glyphMap
  headerTitle: string
  accent: string
  dateKey: string
  dateAccessibilityLabel: string
  onDateChange: (dateKey: string) => void
  contentPaddingBottom?: number
  testID?: string
  closeAccessibilityLabel: string
  rightFab: FabAction
  children: ReactNode
}

export function LogEntryModal({
  visible,
  onClose,
  dismissLabel,
  headerIcon,
  headerTitle,
  accent,
  dateKey,
  dateAccessibilityLabel,
  onDateChange,
  contentPaddingBottom = 16,
  testID,
  closeAccessibilityLabel,
  rightFab,
  children,
}: LogEntryModalProps) {
  const { colors } = useTheme()
  const styles = useThemedStyles(createLogEntryStyles)
  const shell = createModalShellStyles(colors)
  const { isMedium } = useLayout()
  const insets = useSafeAreaInsets()
  const { inset: keyboardInset, isKeyboardVisible, onRootLayout } = useKeyboardInset()
  const datePress = usePressedState()
  const [pickerOpen, setPickerOpen] = useState(false)

  if (!visible && pickerOpen) setPickerOpen(false)

  // Keep the dialog and actions above the software keyboard using the shared
  // edge-to-edge inset hook (handles Android 15 full-height windows, older
  // adjustResize windows, iOS keyboard height, and web visualViewport).
  const safeBottom = insets.bottom
  const keyboardLift = isKeyboardVisible ? keyboardInset : 0
  const bottomSpace =
    (isKeyboardVisible ? keyboardLift : safeBottom) + (isMedium ? spacing.xl : MODAL_FAB_SPACE)
  const fabBottom = (isKeyboardVisible ? keyboardLift : safeBottom) + 16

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
      <View style={shell.backdrop} onLayout={onRootLayout}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={dismissLabel}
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
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={0}
        >
          <View testID={testID} style={[shell.dialogBox, styles.dialog]}>
            <ModalHeader
              icon={headerIcon}
              accent={accent}
              title={headerTitle}
              subtitle={formatDisplayDate(dateKey)}
            />
            <ScrollView
              style={{ flexGrow: 0, flexShrink: 1 }}
              contentContainerStyle={{
                paddingHorizontal: 20,
                paddingTop: 12,
                paddingBottom: contentPaddingBottom,
              }}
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
                accessibilityLabel={dateAccessibilityLabel}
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
              {children}
            </ScrollView>
          </View>

          <DatePickerModal
            visible={pickerOpen}
            dateKey={dateKey}
            onSelect={onDateChange}
            onClose={() => setPickerOpen(false)}
          />

          <FabCluster
            bottomOffset={fabBottom}
            left={
              <Fab
                tone="surface"
                icon="x"
                onPress={onClose}
                accessibilityLabel={closeAccessibilityLabel}
              />
            }
            right={
              <Fab
                icon={rightFab.icon}
                onPress={rightFab.onPress}
                disabled={rightFab.disabled}
                accessibilityLabel={rightFab.accessibilityLabel}
              />
            }
          />
        </KeyboardAvoidingView>
      </View>
    </Modal>
  )
}

export function LogEntryError({ error }: { error: string | null }) {
  const { colors } = useTheme()
  if (!error) return null
  return (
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
  )
}
