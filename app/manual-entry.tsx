import { useEffect, useMemo, useRef, useState } from "react"
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  type TextInput,
} from "react-native"
import { Stack, useLocalSearchParams, useNavigation, useRouter } from "expo-router"
import { Feather } from "@expo/vector-icons"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { logManualEntry } from "@/services/diary"
import { useToast } from "@/context/ToastContext"
import { useThemedStyles } from "@/hooks/useThemedStyles"
import { useTheme } from "@/hooks/useTheme"
import { useLayout } from "@/hooks/useLayout"
import { useSafeBack } from "@/hooks/useSafeBack"
import { useEscapeToClose } from "@/hooks/useEscapeToClose"
import { useKeyboardHeight } from "@/hooks/useKeyboardVisible"
import { routeParam } from "@/utils/route"
import { toDateKey } from "@/utils/date"
import { MEAL_ICONS } from "@/utils/meals"
import { ModalContainer } from "@/components/ModalContainer"
import { NumberStepper } from "@/components/NumberStepper"
import { Fab } from "@/components/Fab"
import { FabCluster } from "@/components/FabCluster"
import { confirmAction } from "@/utils/confirm"
import type { MealType } from "@/types"
import { spacing, fonts, type ColorPalette, borders, radii } from "@/theme"
import { Box } from "@ui/box"
import { Text } from "@ui/text"
import { Input, InputField } from "@ui/input"

function MacroInput({
  icon,
  accent,
  label,
  value,
  onChange,
  onSubmit,
  placeholder = "0",
}: {
  icon: keyof typeof Feather.glyphMap
  accent: string
  label: string
  value: string
  onChange: (value: string) => void
  onSubmit?: () => void
  placeholder?: string
}) {
  const { colors } = useTheme()
  const { width } = useLayout()
  const narrow = width < 360
  return (
    <Box
      className={`${narrow ? "flex-col items-stretch gap-2 px-3 py-2.5" : "flex-row items-center justify-between gap-2 px-3 py-2.5"} rounded-none border`}
      style={{
        borderWidth: borders.width,
        borderColor: colors.border,
        borderRadius: radii.none,
        backgroundColor: colors.surface,
      }}
    >
      <Box className="min-w-0 flex-1 flex-row items-center gap-2">
        <Box
          className={`${narrow ? "h-7 w-7" : "h-8 w-8"} shrink-0 items-center justify-center rounded-none border`}
          style={{
            backgroundColor: `${accent}18`,
            borderColor: colors.border,
            borderWidth: borders.width,
            borderRadius: radii.none,
          }}
        >
          <Feather name={icon} size={narrow ? 14 : 15} color={accent} />
        </Box>
        <Text
          size="xs"
          bold
          numberOfLines={1}
          className="min-w-0 flex-1"
          style={{
            backgroundColor: colors.surface,
            color: colors.text,
            fontFamily: fonts.mono,
            textTransform: "uppercase",
            letterSpacing: 0.4,
          }}
        >
          {label}
        </Text>
      </Box>
      <NumberStepper
        value={value}
        onChangeText={onChange}
        onSubmit={onSubmit}
        step={1}
        min={0}
        size="sm"
        inputWidth={narrow ? undefined : 64}
        style={narrow ? { width: "100%" } : undefined}
        placeholder={placeholder}
        accessibilityLabel={label}
      />
    </Box>
  )
}

export default function ManualEntryScreen() {
  const router = useRouter()
  const navigation = useNavigation()
  const safeBack = useSafeBack()
  useEscapeToClose(true, safeBack)
  const params = useLocalSearchParams<{ meal?: string; date?: string; quickAdd?: string }>()
  const mealType = (routeParam(params.meal) ?? "lunch") as MealType
  const date = routeParam(params.date) ?? toDateKey()
  const isQuickAdd = routeParam(params.quickAdd) === "1"
  const { showError, showWarning } = useToast()
  const { colors } = useTheme()
  const styles = useThemedStyles(createStyles)
  const insets = useSafeAreaInsets()
  const { keyboardHeight } = useKeyboardHeight({ enabled: Platform.OS === "web" })
  const kcalInputRef = useRef<TextInput>(null)
  const [name, setName] = useState("")
  const [kcal, setKcal] = useState("")
  const [protein, setProtein] = useState("")
  const [carbs, setCarbs] = useState("")
  const [fat, setFat] = useState("")
  const [note, setNote] = useState("")
  const [saving, setSaving] = useState(false)
  // Synchronous save flag. setSaving re-renders async, so the beforeRemove
  // guard below can still see stale isDirty when handleSave navigates.
  // The ref updates sync and keeps the save navigation from triggering
  // the discard prompt.
  const savingRef = useRef(false)

  const isDirty =
    !saving &&
    (name.trim() !== "" ||
      kcal.trim() !== "" ||
      protein.trim() !== "" ||
      carbs.trim() !== "" ||
      fat.trim() !== "" ||
      note.trim() !== "")

  // Disable the iOS sheet swipe only while there is something to lose. A
  // memoized object keeps the option update off every render.
  const gestureOptions = useMemo(() => ({ gestureEnabled: !isDirty }), [isDirty])

  // Edge swipe and hardware back discard typed input.
  // If input remains unsaved, confirm before you leave.
  // The beforeRemove listener already covers both the Android back press and
  // the in-app back button, so a second BackHandler prompt would ask twice.
  useEffect(() => {
    const unsub = navigation.addListener("beforeRemove", (e) => {
      if (savingRef.current || !isDirty) return
      e.preventDefault()
      confirmAction({
        title: "Discard entry?",
        message: "This entry has unsaved values. Discard them and go back?",
        confirmLabel: "Discard",
        onConfirm: () => navigation.dispatch(e.data.action),
      })
    })
    return unsub
  }, [navigation, isDirty])

  const handleSave = async () => {
    if (savingRef.current || saving) return
    const kcalValue = Number(kcal)
    if (isQuickAdd) {
      if (!kcalValue || kcalValue <= 0) {
        showWarning("Enter calories for the quick add.", "Missing calories")
        return
      }
    } else if (!name.trim() || !kcalValue || kcalValue <= 0) {
      showWarning("Enter a name and calories.", "Missing fields")
      return
    }
    savingRef.current = true
    setSaving(true)
    try {
      await logManualEntry({
        date,
        mealType,
        name: name.trim() || "Quick add",
        kcal: Math.round(kcalValue),
        protein: Math.round(Number(protein) || 0),
        carbs: Math.round(Number(carbs) || 0),
        fat: Math.round(Number(fat) || 0),
        note: note.trim() || undefined,
      })
      router.dismissAll()
    } catch (error) {
      savingRef.current = false
      showError(error, "Could not save entry.")
    } finally {
      setSaving(false)
    }
  }

  const TOP_OFFSET = 110
  const safeBottom = insets.bottom
  // Only web needs this manual lift. Native screens shrink through
  // `KeyboardAvoidingView`, so a window that already resized for the IME is
  // not lifted twice.
  const webKeyboardLift = Platform.OS === "web" && keyboardHeight > 0 ? keyboardHeight : 0
  const fabBottomOffset = safeBottom + 16 + webKeyboardLift

  return (
    <KeyboardAvoidingView
      style={[styles.container, webKeyboardLift > 0 ? { paddingBottom: webKeyboardLift } : null]}
      behavior={Platform.OS === "web" ? undefined : "height"}
      keyboardVerticalOffset={0}
    >
      {/* iOS dismisses a modal sheet with a downward swipe before JS sees a
          beforeRemove event, which would drop unsaved values silently. Disable
          that native gesture while dirty so the back key prompts instead. */}
      <Stack.Screen options={gestureOptions} />
      <ModalContainer maxWidth={520} outerClassName="justify-end" topOffset={TOP_OFFSET}>
        <Box className="flex-row items-center gap-3 px-4 pb-2 pt-3">
          <Box
            className="h-10 w-10 items-center justify-center rounded-none border"
            style={{
              backgroundColor: `${colors.primary}18`,
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
            }}
          >
            <Feather
              name={isQuickAdd ? "zap" : MEAL_ICONS[mealType] || "edit-3"}
              size={18}
              color={colors.primary}
            />
          </Box>
          <Box>
            <Text
              size="xl"
              bold
              className="uppercase tracking-widest"
              style={{ color: colors.text, fontFamily: fonts.mono, letterSpacing: 0.04 }}
            >
              {isQuickAdd ? "Quick Add" : "New Food"}
            </Text>
          </Box>
        </Box>
        <ScrollView
          className="shrink grow-0"
          contentContainerStyle={{
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.sm,
            paddingBottom: 112,
          }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.label}>{isQuickAdd ? "Name (optional)" : "Name"}</Text>
          <Input
            size="md"
            variant="outline"
            className="mb-3 rounded-none border"
            style={{
              backgroundColor: colors.surface,
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
            }}
          >
            <InputField
              value={name}
              onChangeText={setName}
              placeholder={isQuickAdd ? "Birthday cake" : "Homemade soup"}
              accessibilityLabel={isQuickAdd ? "Food name (optional)" : "Food name"}
              returnKeyType="next"
              enterKeyHint="next"
              blurOnSubmit={false}
              onSubmitEditing={() => kcalInputRef.current?.focus()}
              maxFontSizeMultiplier={2}
              style={{ fontFamily: fonts.mono }}
            />
          </Input>

          <Text style={styles.label}>Calories</Text>
          <NumberStepper
            inputRef={kcalInputRef}
            value={kcal}
            onChangeText={setKcal}
            onSubmit={() => void handleSave()}
            step={10}
            min={0}
            restoreOnEmpty
            accessibilityLabel="Calories"
            unit="kcal"
            placeholder="0"
            style={{ marginBottom: spacing.md }}
          />

          <Box className="gap-2">
            <MacroInput
              icon="zap"
              accent={colors.breakfast}
              label="Protein (g)"
              value={protein}
              onChange={setProtein}
              onSubmit={() => void handleSave()}
            />
            <MacroInput
              icon="box"
              accent={colors.lunch}
              label="Carbs (g)"
              value={carbs}
              onChange={setCarbs}
              onSubmit={() => void handleSave()}
            />
            <MacroInput
              icon="droplet"
              accent={colors.dinner}
              label="Fat (g)"
              value={fat}
              onChange={setFat}
              onSubmit={() => void handleSave()}
            />
          </Box>

          <Text style={styles.label}>Note (optional)</Text>
          <Input
            size="md"
            variant="outline"
            className="mb-3 h-auto min-h-[76px] items-stretch rounded-none border"
            style={{
              backgroundColor: colors.surface,
              borderWidth: borders.width,
              borderColor: colors.border,
              borderRadius: radii.none,
            }}
          >
            <InputField
              value={note}
              onChangeText={setNote}
              placeholder="Lunch with Ana"
              accessibilityLabel="Entry note"
              multiline
              numberOfLines={2}
              maxLength={280}
              maxFontSizeMultiplier={2}
              style={{
                fontFamily: fonts.mono,
                minHeight: 74,
                paddingTop: 10,
                paddingBottom: 10,
                textAlignVertical: "top",
              }}
            />
          </Input>
        </ScrollView>
      </ModalContainer>

      <FabCluster
        bottomOffset={fabBottomOffset}
        insetX={16}
        left={
          <Fab icon="arrow-left" tone="surface" onPress={safeBack} accessibilityLabel="Go back" />
        }
        right={
          <Fab
            icon="check"
            onPress={handleSave}
            disabled={saving}
            accessibilityLabel="Add to diary"
          />
        }
      />
    </KeyboardAvoidingView>
  )
}

const createStyles = (colors: ColorPalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    label: {
      color: colors.textMuted,
      fontSize: 11,
      fontWeight: "700",
      fontFamily: fonts.mono,
      textTransform: "uppercase",
      letterSpacing: 0.08,
      marginBottom: spacing.xs,
      marginTop: spacing.md,
    },
  })
